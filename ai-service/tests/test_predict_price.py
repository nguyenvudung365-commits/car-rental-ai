import time
from datetime import date

import pytest
from fastapi.testclient import TestClient

from main import app
from pricing_features import is_public_holiday, is_tet, season_profile
from pricing_model import pricing_model

BASE = {"car_type": 1, "seats": 5, "car_age_years": 2, "base_price_per_day": 700_000}


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    # Independent of ignored local artifacts; application startup never trains.
    import json
    import joblib
    import pricing_model as runtime
    from sklearn.ensemble import GradientBoostingRegressor
    from train_model import generate_dataset
    root = tmp_path_factory.mktemp("pricing-runtime")
    X, y = generate_dataset(6000)
    model = GradientBoostingRegressor(n_estimators=400, max_depth=4,
                                     learning_rate=0.05, random_state=42).fit(X, y)
    joblib.dump(model, root / "price_model.joblib")
    (root / "metadata.json").write_text(json.dumps({"model_name": "gradient_boosting_v1"}), encoding="utf-8")
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(runtime, "MODEL_DIR", root)
        with TestClient(app) as c:
            yield c
    pricing_model.unload()


def test_health_reports_model(client):
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["model_loaded"] is True


def test_predict_returns_model_price(client):
    r = client.post("/predict-price", json={**BASE, "rental_days": 3, "start_date": "2026-11-10"})
    assert r.status_code == 200
    body = r.json()
    assert body["model_used"] in ("gradient_boosting_v1", "random_forest_v1")
    assert 0 < body["confidence"] <= 1
    # Giá theo ngày, cùng bậc với giá niêm yết, làm tròn nghìn
    assert 0.75 * 700_000 <= body["predicted_price_per_day"] <= 1.6 * 700_000
    assert body["predicted_price_per_day"] % 1000 == 0


def test_old_request_without_new_fields_still_works(client):
    r = client.post("/predict-price", json=BASE)
    assert r.status_code == 200


@pytest.mark.parametrize("bad", [
    {**BASE, "car_type": 9},
    {**BASE, "base_price_per_day": -1},
    {**BASE, "seats": 0},
    {**BASE, "demand_ratio": 1.5},
    {**BASE, "start_date": "not-a-date"},
    {"seats": 5},
])
def test_invalid_input_rejected(client, bad):
    assert client.post("/predict-price", json=bad).status_code == 422


def price(client, **kw):
    r = client.post("/predict-price", json={**BASE, **kw})
    assert r.status_code == 200
    return r.json()


def test_tet_is_more_expensive_than_low_season(client):
    tet = price(client, start_date="2027-02-04", rental_days=3, demand_ratio=0.6)
    low = price(client, start_date="2026-10-13", rental_days=3, demand_ratio=0.6)
    assert tet["predicted_price_per_day"] > low["predicted_price_per_day"] * 1.15
    assert tet["season"] == "Tết Nguyên Đán"


def test_high_demand_costs_more(client):
    low = price(client, start_date="2026-11-10", rental_days=2, demand_ratio=0.1)
    high = price(client, start_date="2026-11-10", rental_days=2, demand_ratio=0.95)
    assert high["predicted_price_per_day"] > low["predicted_price_per_day"]
    assert high["demand_level"] == "Rất cao"


def test_long_rental_gets_discount(client):
    short = price(client, start_date="2026-11-10", rental_days=1, demand_ratio=0.3)
    long_ = price(client, start_date="2026-11-10", rental_days=14, demand_ratio=0.3)
    assert long_["predicted_price_per_day"] < short["predicted_price_per_day"]


def test_out_of_training_range_still_returns_bounded_price(client):
    body = price(client, start_date="2027-02-04", rental_days=365,
                 base_price_per_day=5_000_000, car_age_years=50, demand_ratio=1)
    assert 0.7 * 5_000_000 <= body["predicted_price_per_day"] <= 1.7 * 5_000_000
    assert body["model_used"] == "gradient_boosting_v1"


def test_fallback_when_model_not_loaded(client):
    pricing_model.unload()
    try:
        body = price(client, start_date="2026-11-10", rental_days=3)
        assert body["model_used"] == "rule_based_v1"
        assert body["predicted_price_per_day"] > 0
        assert client.get("/health").json()["model_loaded"] is False
    finally:
        assert pricing_model.load(auto_train=False)


def test_inference_is_fast(client):
    # .NET chờ tối đa 2 giây mỗi lần gọi; một lần dự đoán phải nhanh hơn nhiều.
    t0 = time.perf_counter()
    for _ in range(20):
        price(client, start_date="2026-12-24", rental_days=3)
    assert (time.perf_counter() - t0) / 20 < 0.2


def test_season_calendar():
    assert is_tet(date(2026, 2, 17)) and is_tet(date(2026, 2, 10)) and not is_tet(date(2026, 3, 1))
    assert is_tet(date(2027, 1, 31))  # 6 ngày trước Tết 2027 (06/02)
    assert is_public_holiday(date(2026, 4, 30)) and is_public_holiday(date(2026, 9, 2))
    assert not is_public_holiday(date(2026, 3, 15))
    p = season_profile(date(2026, 11, 21), 2)  # Thứ Bảy + Chủ nhật
    assert p.weekend_share == 1.0
