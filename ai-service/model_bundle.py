"""Versioned, immutable model releases; CURRENT is replaced only after validation."""
import hashlib
import json
import os
import re
import uuid
from pathlib import Path

import joblib
import numpy as np
import sklearn
import scipy

from pricing_features import FEATURE_NAMES

BUNDLE_FILES = {"price_model.joblib", "metadata.json", "evaluation.json", "training_config.json", "README.txt"}


def runtime_versions():
    return {"scikit-learn": sklearn.__version__, "numpy": np.__version__,
            "joblib": joblib.__version__, "scipy": scipy.__version__}


def feature_digest():
    root = Path(__file__).parent
    # Normalized newlines keep Windows and Kaggle compatible.
    source = "\n".join((root / n).read_text(encoding="utf-8") for n in ("pricing_features.py", "pricing_rules.py"))
    return hashlib.sha256(source.encode("utf-8")).hexdigest()


def active_directory(root):
    root = Path(root)
    pointer = root / "CURRENT"
    if not pointer.exists():
        return root  # legacy layout
    name = pointer.read_text(encoding="utf-8").strip()
    if not re.fullmatch(r"[a-f0-9]{32}", name):
        raise ValueError("Invalid CURRENT release")
    return root / "releases" / name


def validate_metadata(meta):
    if meta.get("bundle_version") != 1 or meta.get("model_name") != "gradient_boosting_v1":
        raise ValueError("Unsupported bundle/model")
    if meta.get("features") != FEATURE_NAMES or meta.get("feature_digest") != feature_digest():
        raise ValueError("Feature schema/source mismatch; regenerate notebook and retrain")
    if meta.get("versions") != runtime_versions():
        raise ValueError(f"Library version mismatch; expected {runtime_versions()}")
    if meta.get("target") != "multiplier = price_per_day / base_price_per_day":
        raise ValueError("Target mismatch")
    for key in ("base_price_range", "rental_days_range"):
        values = meta.get(key, [])
        if len(values) != 2 or not np.isfinite(values).all() or not 0 < values[0] <= values[1]:
            raise ValueError(f"Invalid {key}")
    if not np.isfinite(meta["metrics"][meta["model_name"]]["r2"]):
        raise ValueError("Invalid metrics")


def load_release(directory):
    directory = Path(directory)
    meta = json.loads((directory / "metadata.json").read_text(encoding="utf-8"))
    validate_metadata(meta)
    # Trusted local training artifacts only: joblib is executable serialization.
    model = joblib.load(directory / "price_model.joblib")
    from sklearn.ensemble import GradientBoostingRegressor
    if not isinstance(model, GradientBoostingRegressor) or model.n_features_in_ != len(FEATURE_NAMES):
        raise ValueError("Unexpected estimator or feature count")
    return model, meta


def activate(root, name):
    root = Path(root)
    if not re.fullmatch(r"[a-f0-9]{32}", name):
        raise ValueError("Invalid release ID")
    load_release(root / "releases" / name)
    tmp = root / (".CURRENT-" + uuid.uuid4().hex)
    try:
        tmp.write_text(name + "\n", encoding="utf-8")
        os.replace(tmp, root / "CURRENT")
    finally:
        tmp.unlink(missing_ok=True)
