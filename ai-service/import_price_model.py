"""Import only your own trusted training ZIP. Never unpickle untrusted downloads."""
import argparse
import json
import tempfile
import time
import uuid
import zipfile
from pathlib import Path

import joblib
import numpy as np

from model_bundle import BUNDLE_FILES, activate, active_directory, load_release
from train_model import generate_dataset
from training_pipeline import score

MODEL_ROOT = Path(__file__).parent / "models"


def import_bundle(archive, root=MODEL_ROOT):
    root = Path(root)
    # No extractall: reject duplicate names, paths and oversized archives before loading.
    with tempfile.TemporaryDirectory() as temp:
        staging = Path(temp)
        with zipfile.ZipFile(archive) as z:
            members = z.infolist()
            if len(members) != len(BUNDLE_FILES) or {m.filename for m in members} != BUNDLE_FILES:
                raise ValueError("ZIP must contain exactly the five bundle files at its root")
            if sum(m.file_size for m in members) > 50 * 1024 * 1024:
                raise ValueError("ZIP exceeds 50 MiB uncompressed")
            for member in members:
                (staging / member.filename).write_bytes(z.read(member))
        candidate, _ = load_release(staging)
        for name in ("evaluation.json", "training_config.json"):
            if not isinstance(json.loads((staging / name).read_text(encoding="utf-8")), dict):
                raise ValueError(f"Invalid {name}")
        # Independent audit seed avoids overlap with the old model's seed-42 training set.
        X, y = generate_dataset(5000, seed=1042)
        pred = candidate.predict(X)
        if not np.isfinite(pred).all() or np.any(pred <= 0):
            raise ValueError("Non-finite/non-positive predictions")
        candidate_score = score(y, pred, X[:, 4])
        current = active_directory(root)
        previous_score = None
        if (current / "price_model.joblib").exists():
            if (root / "CURRENT").exists():
                previous, _ = load_release(current)
            else:
                previous = joblib.load(current / "price_model.joblib")
            previous_score = score(y, previous.predict(X), X[:, 4])
            if candidate_score["mae_vnd"] > previous_score["mae_vnd"]:
                raise ValueError(f"Candidate MAE {candidate_score['mae_vnd']:.2f} exceeds current {previous_score['mae_vnd']:.2f}; kept current model")
        timings = []
        for row in X[:100]:
            start = time.perf_counter()
            candidate.predict([row])
            timings.append((time.perf_counter() - start) * 1000)
        p95 = float(np.percentile(timings, 95))
        if p95 >= 200:
            raise ValueError(f"CPU prediction p95 {p95:.1f} ms exceeds 200 ms budget")
        name = uuid.uuid4().hex
        destination = root / "releases" / name
        destination.mkdir(parents=True)
        for filename in BUNDLE_FILES:
            (destination / filename).write_bytes((staging / filename).read_bytes())
        audit = {"audit_seed": 1042, "audit_samples": len(y), "candidate": candidate_score,
                 "previous": previous_score, "predict_p95_ms": p95,
                 "previous_release": current.name if current != root else "legacy"}
        (destination / "import_audit.json").write_text(json.dumps(audit, indent=2), encoding="utf-8")
        activate(root, name)
        return name, audit


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", nargs="?", type=Path)
    parser.add_argument("--rollback", help="Existing release ID, or 'legacy'")
    args = parser.parse_args()
    if bool(args.archive) == bool(args.rollback):
        parser.error("Supply either archive or --rollback")
    if args.rollback:
        if args.rollback == "legacy":
            # Check legacy is usable before removing the pointer.
            model = joblib.load(MODEL_ROOT / "price_model.joblib")
            X, _ = generate_dataset(10, seed=1042)
            if not np.isfinite(model.predict(X)).all():
                raise ValueError("Legacy model is invalid")
            (MODEL_ROOT / "CURRENT").unlink(missing_ok=True)
        else:
            activate(MODEL_ROOT, args.rollback)
        print("Rollback complete. Restart AI service.")
    else:
        release, audit = import_bundle(args.archive)
        print(json.dumps({"release": release, **audit}, indent=2))
        print("Import complete. Restart AI service (rebuild image if using Docker).")
