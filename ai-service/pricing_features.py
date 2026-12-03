"""
Đặc trưng cho mô hình định giá: mùa vụ (lễ Tết, cuối tuần, hè), nhu cầu và thời gian đặt trước.

Dùng chung cho script huấn luyện (train_model.py) và lúc dự đoán (pricing_model.py)
để hai bên tính đặc trưng giống hệt nhau.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta

# Mùng 1 Tết Nguyên Đán (dương lịch). Cửa sổ cao điểm: 7 ngày trước đến 6 ngày sau.
TET_DATES = {
    2024: date(2024, 2, 10),
    2025: date(2025, 1, 29),
    2026: date(2026, 2, 17),
    2027: date(2027, 2, 6),
    2028: date(2028, 1, 26),
    2029: date(2029, 2, 13),
    2030: date(2030, 2, 3),
}

# Số ngày tối đa dùng để tính tỉ lệ mùa vụ (đơn dài hơn chỉ xét 30 ngày đầu).
MAX_SEASON_SPAN = 30

FEATURE_NAMES = [
    "car_type",
    "car_age_years",
    "seats",
    "rental_days",
    "base_price_per_day",
    "month",
    "weekend_share",
    "holiday_share",
    "tet_share",
    "summer_share",
    "low_share",
    "lead_days",
    "demand_ratio",
]


def is_tet(d: date) -> bool:
    # Xét Tết của năm hiện tại và năm sau (cửa sổ 7 ngày trước có thể rơi vào cuối tháng 1 năm trước).
    for candidate in (TET_DATES.get(d.year), TET_DATES.get(d.year + 1)):
        if candidate and candidate - timedelta(days=7) <= d <= candidate + timedelta(days=6):
            return True
    return False


def is_public_holiday(d: date) -> bool:
    """Các dịp lễ ngoài Tết Nguyên Đán: Tết dương lịch, 30/4–1/5, 2/9, Giáng sinh."""
    md = (d.month, d.day)
    if md >= (12, 30) or md <= (1, 2):
        return True
    if (4, 27) <= md <= (5, 3):
        return True
    if (8, 30) <= md <= (9, 3):
        return True
    if (12, 22) <= md <= (12, 26):
        return True
    return False


def is_summer(d: date) -> bool:
    return (6, 1) <= (d.month, d.day) <= (8, 15)


def is_low_season(d: date) -> bool:
    """Mùa mưa, ít du lịch: 10/9 đến 30/11 (trừ các ngày lễ đã tính riêng)."""
    return (9, 10) <= (d.month, d.day) <= (11, 30)


@dataclass(frozen=True)
class SeasonProfile:
    weekend_share: float
    holiday_share: float
    tet_share: float
    summer_share: float
    low_share: float

    @property
    def label(self) -> str:
        if self.tet_share > 0:
            return "Tết Nguyên Đán"
        if self.holiday_share > 0:
            return "Dịp lễ"
        if self.summer_share >= 0.5:
            return "Mùa hè"
        if self.low_share >= 0.5:
            return "Thấp điểm"
        if self.weekend_share >= 0.5:
            return "Cuối tuần"
        return "Ngày thường"


def season_profile(start: date, rental_days: int) -> SeasonProfile:
    days = max(1, min(rental_days, MAX_SEASON_SPAN))
    weekend = holiday = tet = summer = low = 0
    for i in range(days):
        d = start + timedelta(days=i)
        if d.weekday() >= 5:
            weekend += 1
        if is_tet(d):
            tet += 1
        elif is_public_holiday(d):
            holiday += 1
        if is_summer(d):
            summer += 1
        if is_low_season(d) and not is_public_holiday(d):
            low += 1
    return SeasonProfile(weekend / days, holiday / days, tet / days, summer / days, low / days)


def build_features(
    car_type: int,
    car_age_years: int,
    seats: int,
    rental_days: int,
    base_price_per_day: float,
    start: date,
    today: date,
    demand_ratio: float,
) -> list[float]:
    """Một dòng đặc trưng theo đúng thứ tự FEATURE_NAMES."""
    profile = season_profile(start, rental_days)
    lead_days = max(0, min((start - today).days, 180))
    return [
        float(car_type),
        float(car_age_years),
        float(seats),
        float(rental_days),
        float(base_price_per_day),
        float(start.month),
        profile.weekend_share,
        profile.holiday_share,
        profile.tet_share,
        profile.summer_share,
        profile.low_share,
        float(lead_days),
        float(demand_ratio),
    ]
