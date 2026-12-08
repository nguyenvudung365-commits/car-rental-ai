"""
Luật giá động theo mùa và nhu cầu.

Hai vai trò:
1. Sinh nhãn cho dataset mô phỏng (train_model.py cộng thêm nhiễu rồi cho mô hình học lại).
2. Dự phòng khi chưa nạp được mô hình (model_used = "rule_based_v1").

Kết quả là HỆ SỐ nhân với giá niêm yết, không phải số tiền. .NET vẫn ưu tiên OverridePrice
và chặn giá cuối trong [400.000, 1.500.000] đ/ngày.
"""
from __future__ import annotations

from dataclasses import dataclass, field

from pricing_features import SeasonProfile

MIN_MULTIPLIER = 0.75
MAX_MULTIPLIER = 1.60

CAR_TYPE_NAMES = {1: "Sedan", 2: "SUV", 3: "Hatchback", 4: "MPV", 5: "Bán tải", 6: "Hạng sang"}


@dataclass
class PricingBreakdown:
    multiplier: float
    factors: list[str] = field(default_factory=list)


def _add(factors: list[str], label: str, delta: float) -> float:
    if abs(delta) >= 0.005:
        factors.append(f"{label} {delta * 100:+.0f}%")
    return delta


def demand_label(demand_ratio: float) -> str:
    if demand_ratio >= 0.75:
        return "Rất cao"
    if demand_ratio >= 0.5:
        return "Cao"
    if demand_ratio >= 0.2:
        return "Bình thường"
    return "Thấp"


def rule_multiplier(
    car_type: int,
    car_age_years: int,
    rental_days: int,
    lead_days: int,
    demand_ratio: float,
    season: SeasonProfile,
) -> PricingBreakdown:
    f: list[str] = []
    m = 1.0

    # Mùa vụ
    m += _add(f, "Cuối tuần", 0.10 * season.weekend_share)
    m += _add(f, "Dịp lễ", 0.18 * season.holiday_share)
    m += _add(f, "Tết Nguyên Đán", 0.35 * season.tet_share)
    m += _add(f, "Mùa hè", 0.08 * season.summer_share)
    m += _add(f, "Thấp điểm", -0.06 * season.low_share)

    # Xe gia đình/xe gầm cao được thuê nhiều hơn vào dịp lễ
    peak = season.holiday_share + season.tet_share
    if car_type == 4:
        m += _add(f, "MPV dịp lễ", 0.06 * peak)
    elif car_type == 2:
        m += _add(f, "SUV dịp lễ", 0.03 * peak)

    # Nhu cầu: tỉ lệ xe cùng loại đã kín lịch trong khoảng thuê
    if demand_ratio > 0.5:
        m += _add(f, "Nhu cầu cao", 0.30 * (demand_ratio - 0.5))
    elif demand_ratio < 0.2:
        m += _add(f, "Nhu cầu thấp", -0.05)

    # Đặt sát ngày khi nhu cầu cao, hoặc đặt sớm
    if lead_days <= 2 and demand_ratio >= 0.5:
        m += _add(f, "Đặt sát ngày", 0.04)
    elif lead_days >= 30:
        m += _add(f, "Đặt sớm", -0.03)

    # Thuê dài ngày
    if rental_days >= 14:
        m += _add(f, "Thuê từ 14 ngày", -0.12)
    elif rental_days >= 7:
        m += _add(f, "Thuê từ 7 ngày", -0.08)
    elif rental_days >= 3:
        m += _add(f, "Thuê từ 3 ngày", -0.03)

    # Xe cũ
    m += _add(f, "Tuổi xe", -min(0.08, 0.015 * max(0, car_age_years - 3)))

    m = max(MIN_MULTIPLIER, min(MAX_MULTIPLIER, m))
    return PricingBreakdown(m, f)


def round_price(value: float) -> float:
    """Làm tròn đến 1.000 đ."""
    return float(round(value / 1000.0) * 1000)
