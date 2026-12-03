import json
import zipfile

import joblib
import numpy as np
import pytest
from sklearn.ensemble import GradientBoostingRegressor

import model_bundle
import pricing_model as runtime
from import_price_model import import_bundle
from model_bundle import BUNDLE_FILES, active_directory, feature_digest, runtime_versions
from pricing_features import FEATURE_NAMES
from train_model import generate_dataset
from training_pipeline import score


@pytest.fixture(scope="module")
def bundle_files(tmp_path_factory):
    folder = tmp_path_factory.mktemp("bundle")
    X, y = generate_dataset(1000)
    model = GradientBoostingRegressor(n_estimators=20, random_state=42).fit(X, y)
    joblib.dump(model, folder / "price_model.joblib")
    meta = {"bundle_version": 1, "model_name": "gradient_boosting_v1", "features": FEATURE_NAMES,
            "feature_digest": feature_digest(), "versions": runtime_versions(),
            "target": "multiplier = price_per_day / base_price_per_day",
            "base_price_range": [400000, 3000000], "rental_days_range": [1, 21],
            "metrics": {"gradient_boosting_v1": {"r2": 0.9}}}
    (folder / "metadata.json").write_text(json.dumps(meta), encoding="utf-8")
    for name in ("evaluation.json", "training_config.json"):
        (folder / name).write_text("{}", encoding="utf-8")
    (folder / "README.txt").write_text("Synthetic fixture", encoding="utf-8")
    return {name: (folder / name).read_bytes() for name in BUNDLE_FILES}


def archive(path, files):
    with zipfile.ZipFile(path, "w") as z:
        for name, content in files.items():
            z.writestr(name, content)
    return path


def test_import_roundtrip_and_previous_release_retained(tmp_path, bundle_files, monkeypatch):
    root = tmp_path / "models"
    zip_path = archive(tmp_path / "model.zip", bundle_files)
    first, audit = import_bundle(zip_path, root)
    assert audit["previous"] is None
    second, audit = import_bundle(zip_path, root)
    assert audit["previous_release"] == first
    assert active_directory(root).name == second
    assert (root / "releases" / first / "price_model.joblib").exists()
    monkeypatch.setattr(runtime, "MODEL_DIR", root)
    live = runtime.PricingModel()
    assert live.load()
    quote = live.predict(car_type=1, car_age_years=2, seats=5, rental_days=3, base_price_per_day=700000)
    assert quote.model_used == "gradient_boosting_v1" and quote.predicted_price_per_day > 0
    model_bundle.activate(root, first)
    assert active_directory(root).name == first


@pytest.mark.parametrize("damage", ["missing", "path", "features", "versions", "corrupt"])
def test_rejected_bundle_preserves_current(tmp_path, bundle_files, damage):
    root = tmp_path / "models"
    good = archive(tmp_path / "good.zip", bundle_files)
    import_bundle(good, root)
    before = (root / "CURRENT").read_bytes()
    files = dict(bundle_files)
    if damage == "missing":
        files.pop("metadata.json")
    elif damage == "path":
        files["../escaped.txt"] = b"bad"
    elif damage == "corrupt":
        files["price_model.joblib"] = b"not a model"
    else:
        meta = json.loads(files["metadata.json"])
        meta[damage] = [] if damage == "features" else {}
        files["metadata.json"] = json.dumps(meta).encode()
    with pytest.raises(Exception):
        import_bundle(archive(tmp_path / "bad.zip", files), root)
    assert (root / "CURRENT").read_bytes() == before
    assert not (tmp_path / "escaped.txt").exists()


def test_worse_candidate_does_not_activate(tmp_path, bundle_files):
    root = tmp_path / "models"
    root.mkdir()
    X, y = generate_dataset(5000, seed=1042)
    # Strong fixture makes rejection deterministic; this is not a reported model score.
    incumbent = GradientBoostingRegressor(n_estimators=200, max_depth=4, random_state=1).fit(X, y)
    joblib.dump(incumbent, root / "price_model.joblib")
    before = (root / "price_model.joblib").read_bytes()
    with pytest.raises(ValueError, match="exceeds current"):
        import_bundle(archive(tmp_path / "model.zip", bundle_files), root)
    assert not (root / "CURRENT").exists()
    assert (root / "price_model.joblib").read_bytes() == before


def test_pointer_write_failure_keeps_old_release(tmp_path, bundle_files, monkeypatch):
    root = tmp_path / "models"
    path = archive(tmp_path / "model.zip", bundle_files)
    import_bundle(path, root)
    before = (root / "CURRENT").read_bytes()
    def fail(*args):
        raise OSError("simulated disk failure")
    monkeypatch.setattr(model_bundle.os, "replace", fail)
    with pytest.raises(OSError, match="disk failure"):
        import_bundle(path, root)
    assert (root / "CURRENT").read_bytes() == before


def test_missing_model_falls_back_without_training(tmp_path, monkeypatch):
    monkeypatch.setattr(runtime, "MODEL_DIR", tmp_path)
    live = runtime.PricingModel()
    assert not live.load(auto_train=True)
    assert live.predict(car_type=1, car_age_years=2, seats=5, rental_days=3, base_price_per_day=700000).model_used == "rule_based_v1"
    assert list(tmp_path.iterdir()) == []


def test_money_metric_uses_each_rows_base():
    actual = score(np.array([1., 1.]), np.array([1.1, 1.3]), np.array([100., 1000.]))
    assert actual["mae_vnd"] == pytest.approx(155.)


def test_notebook_embeds_current_sources():
    from pathlib import Path
    from build_kaggle_notebook import ROOT, SOURCES
    nb = json.loads((ROOT / "notebooks/train_price_kaggle.ipynb").read_text(encoding="utf-8"))
    import ast
    embedded_cell = next("".join(c["source"]) for c in nb["cells"] if "".join(c["source"]).startswith("SOURCES ="))
    sources = ast.literal_eval(ast.parse(embedded_cell).body[0].value)
    for name in SOURCES:
        assert sources[name] == (ROOT / name).read_text(encoding="utf-8")
    for cell in nb["cells"]:
        if cell["cell_type"] == "code":
            compile("".join(cell["source"]), "notebook", "exec")
