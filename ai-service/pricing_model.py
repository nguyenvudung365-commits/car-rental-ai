"""
Nạp mô hình định giá và dự đoán giá theo ngày.

- Khi khởi động: nạp release được chọn bởi models/CURRENT, hoặc layout cũ.
- Không tự huấn luyện khi build/khởi động; nhập ZIP trước khi triển khai.
- Nếu không nạp được mô hình: dùng luật giá động (rule_based_v1) để .NET vẫn nhận được giá hợp lý.
"""
from __future__ import annotations

import json
import logging
import threading
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Any

from pricing_features import build_features, season_profile
from model_bundle import active_directory, load_release
from pricing_rules import MAX_MULTIPLIER, MIN_MULTIPLIER, demand_label, round_price, rule_multiplier

log = logging.getLogger("ai-service.pricing")

MODEL_DIR = Path(__file__).resolve().parent / "models"

DEFAULT_DEMAND = 0.35


@dataclass
class PriceQuote:
    predicted_price_per_day: float
    confidence: float
    model_used: str
    multiplier: float
    season: str
    demand_level: str
    factors: list[str]


class PricingModel:
    def __init__(self) -> None:
        self._model: Any = None
        self._meta: dict = {}
        self._lock = threading.Lock()

    @property
    def loaded(self) -> bool:
        return self._model is not None

    @property
    def name(self) -> str:
        return self._meta.get("model_name", "rule_based_v1") if self.loaded else "rule_based_v1"

    @property
    def metadata(self) -> dict:
        return dict(self._meta)

    def load(self, auto_train: bool | None = None) -> bool:
        """Nạp mô hình từ đĩa. Trả về False (và dùng luật dự phòng) nếu không nạp được."""
        # auto_train retained for compatibility with callers; training is now explicit.
        with self._lock:
            try:
                directory = active_directory(MODEL_DIR)
                if (MODEL_DIR / "CURRENT").exists():
                    model, metadata = load_release(directory)
                else:
                    import joblib
                    model = joblib.load(directory / "price_model.joblib")
                    metadata = json.loads((directory / "metadata.json").read_text(encoding="utf-8"))
                self._model, self._meta = model, metadata
                log.info("Đã nạp mô hình %s", self.name)
                return True
            except Exception:  # noqa: BLE001 - bất kỳ lỗi nào cũng chuyển sang luật dự phòng
                log.exception("Không nạp được mô hình định giá, dùng luật dự phòng")
                self._model = None
                self._meta = {}
                return False

    def unload(self) -> None:
        """Dùng trong test để kiểm tra nhánh dự phòng."""
        with self._lock:
            self._model = None
            self._meta = {}

    def predict(
        self,
        car_type: int,
        car_age_years: int,
        seats: int,
        base_price_per_day: float,
        rental_days: int = 1,
        start_date: date | None = None,
        demand_ratio: float | None = None,
        today: date | None = None,
    ) -> PriceQuote:
        today = today or date.today()
        start = start_date or today
        demand = DEFAULT_DEMAND if demand_ratio is None else float(demand_ratio)
        season = season_profile(start, rental_days)
        lead_days = max(0, (start - today).days)
        rules = rule_multiplier(car_type, car_age_years, rental_days, lead_days, demand, season)

        model = self._model
        if model is None:
            multiplier, confidence, used = rules.multiplier, 0.5, "rule_based_v1"
        else:
            row = build_features(car_type, car_age_years, seats, rental_days, base_price_per_day, start, today, demand)
            multiplier = float(model.predict([row])[0])
            confidence = self._confidence(base_price_per_day, rental_days)
            used = self.name

        multiplier = max(MIN_MULTIPLIER, min(MAX_MULTIPLIER, multiplier))
        return PriceQuote(
            predicted_price_per_day=round_price(base_price_per_day * multiplier),
            confidence=round(confidence, 3),
            model_used=used,
            multiplier=round(multiplier, 4),
            season=season.label,
            demand_level=demand_label(demand),
            factors=rules.factors,
        )

    def _confidence(self, base_price: float, rental_days: int) -> float:
        """R² trên tập kiểm tra, giảm khi đầu vào nằm ngoài khoảng dữ liệu huấn luyện."""
        metrics = self._meta.get("metrics", {}).get(self.name, {})
        conf = float(metrics.get("r2", 0.8))
        lo, hi = self._meta.get("base_price_range", [0, float("inf")])
        if not lo <= base_price <= hi:
            conf *= 0.6
        dlo, dhi = self._meta.get("rental_days_range", [0, float("inf")])
        if not dlo <= rental_days <= dhi:
            conf *= 0.8
        return max(0.0, min(1.0, conf))


pricing_model = PricingModel()
