"""CPU training/export shared by the local CLI and standalone Kaggle notebook."""
import json
import platform
import time
import zipfile
from datetime import date
from pathlib import Path

import joblib
import numpy as np
from sklearn.ensemble import GradientBoostingRegressor, RandomForestRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import train_test_split

from model_bundle import BUNDLE_FILES, feature_digest, runtime_versions
from pricing_features import FEATURE_NAMES


def score(y, pred, base):
    """Money errors are calculated per row, not MAE(multiplier) * mean(base)."""
    return {
        "mae_multiplier": float(mean_absolute_error(y, pred)),
        "r2": float(r2_score(y, pred)),
        "mae_vnd": float(mean_absolute_error(y * base, pred * base)),
        "rmse_vnd": float(mean_squared_error(y * base, pred * base) ** 0.5),
    }


def train_bundle(output_dir=None, n_samples=30_000):
    from train_model import SEED, generate_dataset
    t0 = time.perf_counter()
    output = Path(output_dir) if output_dir else Path(__file__).parent / "artifacts"
    output.mkdir(parents=True, exist_ok=True)
    X, y = generate_dataset(n_samples)
    X_dev, X_test, y_dev, y_test = train_test_split(X, y, test_size=0.15, random_state=SEED)
    X_train, X_val, y_train, y_val = train_test_split(
        X_dev, y_dev, test_size=0.15 / 0.85, random_state=SEED)
    configs = [
        {"n_estimators": 400, "max_depth": 4, "learning_rate": 0.05},
        {"n_estimators": 300, "max_depth": 3, "learning_rate": 0.05},
        {"n_estimators": 500, "max_depth": 3, "learning_rate": 0.05},
    ]
    models, validation = [], []
    for params in configs:
        model = GradientBoostingRegressor(**params, subsample=0.8, random_state=SEED)
        model.fit(X_train, y_train)
        metrics = score(y_val, model.predict(X_val), X_val[:, 4])
        models.append(model)
        validation.append({"params": params, **metrics})
        print("Validation:", validation[-1], flush=True)
    best_idx = min(range(len(models)), key=lambda i: validation[i]["mae_vnd"])
    best = models[best_idx]
    rf = RandomForestRegressor(n_estimators=80, min_samples_leaf=25,
                              max_features=0.6, n_jobs=2, random_state=SEED)
    rf.fit(X_train, y_train)
    # Test is not used to select hyperparameters or switch model families.
    metrics = {
        "gradient_boosting_v1": score(y_test, best.predict(X_test), X_test[:, 4]),
        "random_forest_v1": score(y_test, rf.predict(X_test), X_test[:, 4]),
        "base_price": score(y_test, np.ones(len(y_test)), X_test[:, 4]),
    }
    path = output / "price_model.joblib"
    joblib.dump(best, path, compress=3)
    restored = joblib.load(path)
    np.testing.assert_allclose(restored.predict(X_test[:20]), best.predict(X_test[:20]), rtol=0, atol=0)
    timings = []
    for row in X_test[:100]:
        start = time.perf_counter()
        restored.predict([row])
        timings.append((time.perf_counter() - start) * 1000)
    benchmark = {"predict_p95_ms": float(np.percentile(timings, 95)),
                 "model_bytes": path.stat().st_size, "platform": platform.platform()}
    import psutil
    benchmark["process_rss_mb"] = psutil.Process().memory_info().rss / 1024 ** 2
    metadata = {
        "bundle_version": 1, "model_name": "gradient_boosting_v1",
        "trained_at": date.today().isoformat(), "n_samples": n_samples, "seed": SEED,
        "features": FEATURE_NAMES, "feature_digest": feature_digest(),
        "versions": runtime_versions(), "target": "multiplier = price_per_day / base_price_per_day",
        "data_source": "synthetic_rules_with_noise", "metrics": metrics,
        "base_price_range": [float(X_train[:, 4].min()), float(X_train[:, 4].max())],
        "rental_days_range": [float(X_train[:, 3].min()), float(X_train[:, 3].max())],
        "train_seconds": round(time.perf_counter() - t0, 1),
    }
    report = {"warning": "Synthetic data only; not evidence of real market accuracy.",
              "test": metrics, "validation": validation, "benchmark": benchmark,
              "feature_importance": dict(zip(FEATURE_NAMES, best.feature_importances_.tolist()))}
    config = {"seed": SEED, "split": [len(y_train), len(y_val), len(y_test)],
              "selected_params": best.get_params(), "selection_metric": "validation.mae_vnd"}
    for name, data in [("metadata.json", metadata), ("evaluation.json", report), ("training_config.json", config)]:
        (output / name).write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    (output / "README.txt").write_text(
        "Du lieu gia lap. Chi nap ZIP ban tu huan luyen: joblib co the thuc thi ma.\n"
        "Tu goc repo: ai-service/.venv/Scripts/python.exe ai-service/import_price_model.py <zip>\n"
        "Khoi dong lai AI sau khi nhap; xem docs/ai-training.md.\n", encoding="utf-8")
    with zipfile.ZipFile(output / "car-rental-price-model.zip", "w", zipfile.ZIP_DEFLATED) as z:
        for name in sorted(BUNDLE_FILES):
            z.write(output / name, name)
    print(json.dumps(report, ensure_ascii=False, indent=2), flush=True)
    return metadata
