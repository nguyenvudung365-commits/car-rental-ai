"""
Huấn luyện mô hình dự đoán giá thuê theo ngày.

Cách sinh dataset mô phỏng (ghi vào báo cáo):
- 30.000 đơn thuê giả lập, ngày nhận xe rải đều 2025-01-01 → 2027-12-31.
- Loại xe, số chỗ, giá niêm yết theo phân khúc thị trường thuê xe tự lái VN (bảng SEGMENTS).
- Tuổi xe 0–12 năm; số ngày thuê lệch về đơn ngắn (1–21 ngày); đặt trước 0–90 ngày.
- Nhu cầu (tỉ lệ xe cùng loại đã kín lịch) ~ Beta(2, 3), tăng thêm vào cuối tuần, lễ, Tết.
- Nhãn = hệ số giá theo luật pricing_rules.rule_multiplier + nhiễu Gauss σ = 0,02
  (mô phỏng chênh lệch giá thực tế giữa các lần cho thuê).
- Mô hình học HỆ SỐ (giá dự đoán / giá niêm yết), nên áp được cho xe có giá niêm yết bất kỳ.

Chia 70/15/15, chọn cấu hình Gradient Boosting bằng validation; test chỉ dùng báo cáo.

Chạy: python train_model.py (xuất artifacts/car-rental-price-model.zip; không đổi model đang chạy)
"""
from __future__ import annotations

import random
from datetime import date, timedelta
from pathlib import Path

import numpy as np

from pricing_features import FEATURE_NAMES, build_features, season_profile
from pricing_rules import rule_multiplier

SEED = 42
N_SAMPLES = 30_000

# car_type: (các lựa chọn số chỗ, giá niêm yết min, max)
SEGMENTS = {
    1: ([5], 500_000, 900_000),          # Sedan
    2: ([5, 7], 800_000, 1_400_000),     # SUV
    3: ([4, 5], 400_000, 650_000),       # Hatchback
    4: ([7], 700_000, 1_200_000),        # MPV
    5: ([5], 700_000, 1_000_000),        # Pickup
    6: ([5], 1_500_000, 3_000_000),      # Luxury
}


def generate_dataset(n: int = N_SAMPLES, seed: int = SEED) -> tuple[np.ndarray, np.ndarray]:
    rng = np.random.default_rng(seed)
    py = random.Random(seed)
    start_min = date(2025, 1, 1)
    span = (date(2027, 12, 31) - start_min).days
    rows, labels = [], []
    for _ in range(n):
        car_type = py.randint(1, 6)
        seats_opts, pmin, pmax = SEGMENTS[car_type]
        seats = py.choice(seats_opts)
        base = round(rng.uniform(pmin, pmax) / 10_000) * 10_000
        age = int(rng.integers(0, 13))
        rental_days = int(min(21, rng.geometric(0.28)))  # geometric bắt đầu từ 1
        lead = int(min(90, rng.geometric(0.06)))
        start = start_min + timedelta(days=int(rng.integers(0, span)))
        today = start - timedelta(days=lead)

        season = season_profile(start, rental_days)
        demand = float(rng.beta(2, 3))
        demand += 0.15 * season.weekend_share + 0.25 * season.holiday_share + 0.35 * season.tet_share
        demand = float(min(1.0, demand))

        mult = rule_multiplier(car_type, age, rental_days, lead, demand, season).multiplier
        mult = float(np.clip(mult + rng.normal(0, 0.02), 0.7, 1.7))

        rows.append(build_features(car_type, age, seats, rental_days, base, start, today, demand))
        labels.append(mult)
    return np.asarray(rows, dtype=float), np.asarray(labels, dtype=float)


def train(output_dir=None, n_samples=N_SAMPLES) -> dict:
    # Import trễ để notebook dùng cùng bộ sinh dữ liệu với ứng dụng.
    from training_pipeline import train_bundle
    return train_bundle(output_dir, n_samples)


if __name__ == "__main__":
    import sys
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")  # console Windows mặc định cp1252
    import argparse
    parser = argparse.ArgumentParser(description="Train on CPU and export ZIP; no active model changes")
    parser.add_argument("--output-dir", type=Path)
    parser.add_argument("--samples", type=int, default=N_SAMPLES)
    args = parser.parse_args()
    if args.samples < 100:
        parser.error("--samples must be at least 100")
    train(args.output_dir, args.samples)
