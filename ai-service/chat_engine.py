"""
Chatbot tư vấn chọn xe.

Dữ liệu đầu vào do .NET gửi: danh mục xe đang cho thuê (thông số, giá, điểm đánh giá) và các
khoảng ngày đã kín lịch của từng xe. Không có dữ liệu cá nhân của khách.

Hai tầng:
1. Bộ phân tích luật (luôn chạy): đọc nhu cầu trong câu hỏi tiếng Việt (số chỗ, ngân sách, loại xe,
   hộp số, nhiên liệu, hãng, ngày thuê), lọc xe còn trống và xếp hạng.
2. Gemini (khi có GEMINI_API_KEY): nhận nhu cầu đã phân tích + danh sách ứng viên để viết câu trả lời
   tự nhiên. Gemini lỗi/hết thời gian thì trả câu trả lời của tầng 1.

Chatbot chỉ tư vấn, không tự đặt hay xác nhận đơn.
"""
from __future__ import annotations

import json
import logging
import os
import re
import unicodedata
from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Any, Optional

import httpx

log = logging.getLogger("ai-service.chat")

GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
GEMINI_TIMEOUT_SECONDS = float(os.getenv("GEMINI_TIMEOUT_SECONDS", "12"))
MAX_SUGGESTIONS = 3

CAR_TYPES = {1: "Sedan", 2: "SUV", 3: "Hatchback", 4: "MPV", 5: "Bán tải", 6: "Hạng sang"}
TRANSMISSIONS = {1: "Số sàn", 2: "Số tự động"}
FUELS = {1: "Xăng", 2: "Dầu", 3: "Điện", 4: "Hybrid"}

# Nội dung chính sách phải khớp CancellationPolicy.cs và luồng VNPay phía .NET.
FAQ = {
    "cancel": (
        "Chính sách hủy đơn và hoàn tiền:\n"
        "• Đơn chưa được xác nhận: hủy miễn phí, hoàn 100% số đã trả.\n"
        "• Hủy trước giờ nhận xe từ 7 ngày trở lên: hoàn 100%.\n"
        "• Từ 3 đến dưới 7 ngày: hoàn 70%.\n"
        "• Từ 24 giờ đến dưới 3 ngày: hoàn 50%.\n"
        "• Dưới 24 giờ: không hoàn tiền thuê.\n"
        "Bạn hủy trong mục Lịch sử thuê; hệ thống hiện trước số tiền được hoàn trước khi bạn xác nhận."
    ),
    "payment": (
        "Bạn có thể thanh toán online qua VNPay (thẻ ATM nội địa, thẻ quốc tế, QR) sau khi đơn được xác nhận: "
        "vào Lịch sử thuê → Thanh toán → Thanh toán qua VNPay. Bạn cũng có thể trả tiền mặt/chuyển khoản tại quầy."
    ),
    "documents": (
        "Khi nhận xe bạn cần CCCD và bằng lái xe còn hạn đến ngày trả xe. "
        "Bạn có thể tải ảnh giấy tờ lên trong trang Hồ sơ để nhân viên duyệt trước."
    ),
    "deposit": (
        "Một số xe yêu cầu tiền cọc bảo đảm khi nhận xe (ghi trong thông tin xe). "
        "Tiền cọc được hoàn lại sau khi trả xe, trừ các khoản phát sinh nếu có."
    ),
}


# ---------------------------------------------------------------------------
# Tiện ích chuẩn hóa tiếng Việt
# ---------------------------------------------------------------------------

def strip_accents(text: str) -> str:
    text = text.replace("đ", "d").replace("Đ", "D")
    return "".join(c for c in unicodedata.normalize("NFD", text) if unicodedata.category(c) != "Mn")


def norm(text: str) -> str:
    return re.sub(r"\s+", " ", strip_accents(text).lower()).strip()


# ---------------------------------------------------------------------------
# Phân tích nhu cầu
# ---------------------------------------------------------------------------

@dataclass
class Criteria:
    min_seats: Optional[int] = None
    max_price: Optional[float] = None
    car_type: Optional[int] = None
    transmission: Optional[int] = None
    fuel_type: Optional[int] = None
    brand: Optional[str] = None
    start: Optional[date] = None
    end: Optional[date] = None
    intents: list[str] = field(default_factory=list)

    def has_car_criteria(self) -> bool:
        return any(v is not None for v in (
            self.min_seats, self.max_price, self.car_type, self.transmission, self.fuel_type, self.brand, self.start))

    def describe(self) -> list[str]:
        parts = []
        if self.car_type:
            parts.append(f"loại {CAR_TYPES[self.car_type]}")
        if self.min_seats:
            parts.append(f"từ {self.min_seats} chỗ")
        if self.max_price:
            parts.append(f"giá đến {format_vnd(self.max_price)}/ngày")
        if self.transmission:
            parts.append(TRANSMISSIONS[self.transmission].lower())
        if self.fuel_type:
            parts.append(f"chạy {FUELS[self.fuel_type].lower()}")
        if self.brand:
            parts.append(f"hãng {self.brand}")
        if self.start and self.end:
            parts.append(f"trống từ {self.start:%d/%m/%Y} đến {self.end:%d/%m/%Y}")
        return parts


def format_vnd(value: float) -> str:
    return f"{int(round(value)):,}".replace(",", ".") + " đ"


_TYPE_KEYWORDS = [
    (6, ["hang sang", "sang trong", "luxury", "cao cap", "xe sang"]),
    (5, ["ban tai", "pickup", "pick up", "pick-up"]),
    (4, ["mpv", "xe gia dinh 7"]),
    (2, ["suv", "gam cao"]),
    (3, ["hatchback", "xe nho", "co nho"]),
    (1, ["sedan"]),
]


def _parse_money(amount: str, unit: str) -> float:
    value = float(amount.replace(",", "."))
    unit = unit.strip()
    if unit in ("k", "nghin", "ngan", "n"):
        return value * 1_000
    if unit in ("tr", "trieu", "cu", "m"):
        return value * 1_000_000
    return value


def _parse_date(day: str, month: str, year: Optional[str], today: date) -> Optional[date]:
    try:
        y = int(year) if year else today.year
        if y < 100:
            y += 2000
        d = date(y, int(month), int(day))
        if not year and d < today:
            d = date(y + 1, int(month), int(day))
        return d
    except ValueError:
        return None


def parse_criteria(message: str, brands: list[str], today: date) -> Criteria:
    text = norm(message)
    c = Criteria()

    # Số chỗ / số người
    m = re.search(r"(\d{1,2})\s*(cho|ghe|nguoi|nguoi lon|thanh vien)\b", text)
    if m:
        c.min_seats = int(m.group(1))
    elif "gia dinh" in text or "ca nha" in text:
        c.min_seats = 7

    # Ngân sách: "dưới 800k", "tầm 1 triệu", "tối đa 900.000"
    money = re.search(
        r"(duoi|toi da|khong qua|max|tam|khoang|re hon|<=?|budget|ngan sach)?\s*"
        r"(\d+(?:[.,]\d+)?)\s*(k|nghin|ngan|tr|trieu|cu)\b", text)
    if money:
        c.max_price = _parse_money(money.group(2), money.group(3))
        if money.group(1) in ("tam", "khoang"):
            c.max_price *= 1.15  # "tầm 800k" cho phép vượt nhẹ
    else:
        big = re.search(r"\b(\d{1,3}(?:[.,]\d{3})+|\d{6,8})\s*(d|dong|vnd)?\b", text)
        if big:
            c.max_price = float(re.sub(r"[.,]", "", big.group(1)))
    if c.max_price is None and re.search(r"\b(re|gia re|tiet kiem|binh dan)\b", text):
        c.max_price = 700_000

    # Loại xe
    for car_type, words in _TYPE_KEYWORDS:
        if any(w in text for w in words):
            c.car_type = car_type
            break

    # Hộp số, nhiên liệu
    if re.search(r"\b(so tu dong|tu dong|at)\b", text):
        c.transmission = 2
    elif re.search(r"\b(so san|mt)\b", text):
        c.transmission = 1
    if re.search(r"\b(xe dien|chay dien|dong co dien|o ?to dien|ev)\b", text):
        c.fuel_type = 3
    elif "hybrid" in text:
        c.fuel_type = 4
    elif re.search(r"\b(may dau|diesel|chay dau)\b", text):
        c.fuel_type = 2
    elif re.search(r"\b(chay xang|may xang)\b", text):
        c.fuel_type = 1

    # Hãng xe: lấy từ danh mục thực tế
    for brand in sorted(brands, key=len, reverse=True):
        if brand and re.search(rf"\b{re.escape(norm(brand))}\b", text):
            c.brand = brand
            break

    # Ngày thuê: "25/12", "25/12/2026", "từ 25/12 đến 28/12", "25/12 thuê 3 ngày", "ngày mai"
    dates = [
        d for d in (_parse_date(a, b, y, today) for a, b, y in re.findall(r"\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b", text))
        if d is not None
    ]
    if not dates:
        if "ngay mai" in text:
            dates = [today + timedelta(days=1)]
        elif "hom nay" in text:
            dates = [today]
        elif "cuoi tuan" in text:
            saturday = today + timedelta(days=(5 - today.weekday()) % 7 or 7)
            dates = [saturday, saturday + timedelta(days=2)]
    days = re.search(r"(\d{1,2})\s*ngay\b", text)
    if dates:
        c.start = dates[0]
        if len(dates) >= 2 and dates[1] > dates[0]:
            c.end = dates[1]
        else:
            c.end = c.start + timedelta(days=int(days.group(1)) if days else 1)

    # Câu hỏi chính sách
    if re.search(r"\b(huy|hoan tien|hoan lai)\b", text):
        c.intents.append("cancel")
    if re.search(r"\b(thanh toan|vnpay|tra tien|chuyen khoan)\b", text):
        c.intents.append("payment")
    if re.search(r"\b(giay to|bang lai|cccd|can mang)\b", text):
        c.intents.append("documents")
    if re.search(r"\b(dat coc|tien coc)\b", text):
        c.intents.append("deposit")
    return c


# ---------------------------------------------------------------------------
# Lọc và xếp hạng xe
# ---------------------------------------------------------------------------

def _to_date(value: Any) -> Optional[date]:
    if isinstance(value, date):
        return value
    if isinstance(value, str) and len(value) >= 10:
        try:
            return date.fromisoformat(value[:10])
        except ValueError:
            return None
    return None


def is_available(car: dict, start: Optional[date], end: Optional[date]) -> bool:
    if not start or not end:
        return True
    for busy in car.get("busy", []) or []:
        b_start, b_end = _to_date(busy.get("start")), _to_date(busy.get("end"))
        if b_start and b_end and b_start < end and b_end > start:
            return False
    return True


def _matches(car: dict, c: Criteria, relax: set[str]) -> bool:
    if c.min_seats and car.get("seats", 0) < c.min_seats:
        return False
    if c.max_price and "price" not in relax and car.get("price_per_day", 0) > c.max_price:
        return False
    if c.max_price and "price" in relax and car.get("price_per_day", 0) > c.max_price * 1.25:
        return False
    if c.car_type and "type" not in relax and car.get("car_type") != c.car_type:
        return False
    if c.transmission and "transmission" not in relax and car.get("transmission") not in (None, c.transmission):
        return False
    if c.fuel_type and "fuel" not in relax and car.get("fuel_type") != c.fuel_type:
        return False
    if c.brand and "brand" not in relax and norm(car.get("brand", "")) != norm(c.brand):
        return False
    return is_available(car, c.start, c.end)


def _rank_key(car: dict) -> tuple:
    rating = car.get("rating") or 0
    return (-round(rating, 1), -(car.get("review_count") or 0), car.get("price_per_day", 0))


def recommend(cars: list[dict], c: Criteria) -> tuple[list[dict], list[str]]:
    """Trả về (xe đề xuất, các tiêu chí đã nới lỏng)."""
    relax_steps = [set(), {"brand"}, {"brand", "fuel"}, {"brand", "fuel", "transmission"},
                   {"brand", "fuel", "transmission", "price"}, {"brand", "fuel", "transmission", "price", "type"}]
    for relax in relax_steps:
        found = [car for car in cars if _matches(car, c, relax)]
        if found:
            relaxed = [r for r in relax if getattr(c, {"brand": "brand", "fuel": "fuel_type", "transmission": "transmission",
                                                         "price": "max_price", "type": "car_type"}[r]) is not None]
            return sorted(found, key=_rank_key)[:MAX_SUGGESTIONS], relaxed
    return [], []


# ---------------------------------------------------------------------------
# Soạn câu trả lời
# ---------------------------------------------------------------------------

_RELAX_LABEL = {"brand": "hãng xe", "fuel": "nhiên liệu", "transmission": "hộp số", "price": "ngân sách", "type": "loại xe"}


def car_line(car: dict) -> str:
    bits = [CAR_TYPES.get(car.get("car_type"), ""), f"{car.get('seats')} chỗ"]
    if car.get("transmission"):
        bits.append(TRANSMISSIONS.get(car["transmission"], "").lower())
    if car.get("fuel_type"):
        bits.append(FUELS.get(car["fuel_type"], "").lower())
    rating = ""
    if car.get("review_count"):
        rating = f" · ★ {car['rating']:.1f} ({car['review_count']} đánh giá)"
    return f"• {car['name']} — {', '.join(b for b in bits if b)} — {format_vnd(car['price_per_day'])}/ngày{rating}"


def rule_based_reply(message: str, cars: list[dict], today: date) -> tuple[str, list[int], Criteria]:
    brands = sorted({car.get("brand", "") for car in cars if car.get("brand")})
    c = parse_criteria(message, brands, today)
    parts: list[str] = [FAQ[i] for i in c.intents]

    if not cars:
        parts.append("Hiện chưa có xe nào sẵn sàng cho thuê. Bạn vui lòng quay lại sau nhé.")
        return "\n\n".join(parts), [], c

    if not c.has_car_criteria():
        if parts:
            return "\n\n".join(parts), [], c
        top = sorted(cars, key=_rank_key)[:MAX_SUGGESTIONS]
        intro = (
            "Chào bạn! Mình có thể gợi ý xe theo số người đi, ngân sách mỗi ngày, loại xe (sedan, SUV, 7 chỗ...), "
            "hộp số và ngày thuê. Ví dụ: \"Gia đình 6 người, đi Đà Lạt 25/12 đến 28/12, dưới 1 triệu/ngày\".\n\n"
            "Một vài xe được đánh giá tốt hiện có:\n" + "\n".join(car_line(car) for car in top)
        )
        return intro, [car["id"] for car in top], c

    picks, relaxed = recommend(cars, c)
    want = ", ".join(c.describe())
    if not picks:
        when = f" trong khoảng {c.start:%d/%m} – {c.end:%d/%m}" if c.start and c.end else ""
        parts.append(f"Rất tiếc, hiện không có xe nào còn trống{when} phù hợp ({want}). "
                     "Bạn thử đổi ngày hoặc nới tiêu chí nhé.")
        return "\n\n".join(parts), [], c

    head = f"Với nhu cầu {want}, mình gợi ý:" if want else "Mình gợi ý:"
    if relaxed:
        head = (f"Không có xe khớp hoàn toàn {want}. Mình đã nới tiêu chí "
                f"{', '.join(_RELAX_LABEL[r] for r in relaxed)} và gợi ý:")
    lines = [head, *[car_line(car) for car in picks]]
    if c.start and c.end:
        lines.append(f"Các xe trên đều còn trống từ {c.start:%d/%m/%Y} đến {c.end:%d/%m/%Y}.")
    lines.append("Giá trên là giá niêm yết; giá chốt có thể thay đổi theo mùa và nhu cầu, bạn xem báo giá chính xác khi chọn ngày đặt.")
    parts.append("\n".join(lines))
    return "\n\n".join(parts), [car["id"] for car in picks], c


# ---------------------------------------------------------------------------
# Gemini
# ---------------------------------------------------------------------------

def gemini_key() -> str:
    key = os.getenv("GEMINI_API_KEY", "").strip()
    return "" if not key or key.upper().startswith("CHANGE_ME") else key


def _compact_car(car: dict) -> dict:
    return {
        "id": car["id"], "ten": car["name"], "loai": CAR_TYPES.get(car.get("car_type")), "so_cho": car.get("seats"),
        "hop_so": TRANSMISSIONS.get(car.get("transmission")), "nhien_lieu": FUELS.get(car.get("fuel_type")),
        "gia_ngay": car.get("price_per_day"), "danh_gia": car.get("rating"), "so_danh_gia": car.get("review_count"),
        "lich_kin": [f"{b.get('start', '')[:10]}→{b.get('end', '')[:10]}" for b in (car.get("busy") or [])][:6],
    }


def build_prompt(message: str, history: list[dict], cars: list[dict], c: Criteria,
                 candidates: list[dict], today: date) -> tuple[str, list[dict]]:
    system = (
        "Bạn là trợ lý tư vấn thuê xe tự lái của Car Rental AI. Luôn trả lời bằng tiếng Việt, thân thiện, ngắn gọn "
        "(tối đa khoảng 120 từ), dùng gạch đầu dòng khi liệt kê xe.\n"
        "Quy tắc bắt buộc:\n"
        "- Chỉ giới thiệu xe có trong DANH_MUC bên dưới, không bịa xe, giá hay khuyến mãi.\n"
        "- Nếu khách nêu ngày thuê, chỉ đề xuất xe không có 'lich_kin' trùng khoảng ngày đó.\n"
        "- Giá trong danh mục là giá niêm yết/ngày; nhắc rằng giá chốt có thể đổi theo mùa và nhu cầu.\n"
        "- Không tự đặt, xác nhận hay hủy đơn; hướng dẫn khách bấm vào xe để đặt.\n"
        "- Không hỏi hay lưu thông tin cá nhân (CCCD, số điện thoại, mật khẩu).\n"
        "- Câu hỏi ngoài chủ đề thuê xe: từ chối lịch sự và quay lại tư vấn xe.\n"
        f"Hôm nay là {today:%d/%m/%Y}.\n\n"
        f"CHINH_SACH:\n{FAQ['cancel']}\n{FAQ['payment']}\n{FAQ['documents']}\n{FAQ['deposit']}\n\n"
        f"NHU_CAU_DA_PHAN_TICH: {json.dumps(c.describe(), ensure_ascii=False)}\n"
        f"UNG_VIEN_PHU_HOP (đã lọc theo nhu cầu và lịch trống): {json.dumps([car['id'] for car in candidates])}\n"
        f"DANH_MUC: {json.dumps([_compact_car(car) for car in candidates[:60]], ensure_ascii=False)}\n\n"
        "Trả về JSON đúng dạng {\"reply\": string, \"car_ids\": [số id các xe bạn đề xuất, tối đa 3]}."
    )
    contents = []
    for turn in history[-6:]:
        role = "model" if turn.get("role") in ("assistant", "ai", "model") else "user"
        text = str(turn.get("content", ""))[:500]
        if text:
            contents.append({"role": role, "parts": [{"text": text}]})
    contents.append({"role": "user", "parts": [{"text": message}]})
    return system, contents


async def ask_gemini(message: str, history: list[dict], cars: list[dict], c: Criteria,
                     candidates: list[dict], today: date, client: Optional[httpx.AsyncClient] = None) -> Optional[tuple[str, list[int]]]:
    key = gemini_key()
    if not key:
        return None
    system, contents = build_prompt(message, history, cars, c, candidates, today)
    body = {
        "systemInstruction": {"parts": [{"text": system}]},
        "contents": contents,
        "generationConfig": {"temperature": 0.4, "maxOutputTokens": 800, "responseMimeType": "application/json"},
    }
    url = GEMINI_URL.format(model=os.getenv("GEMINI_MODEL", "gemini-2.5-flash"))
    own_client = client is None
    client = client or httpx.AsyncClient(timeout=GEMINI_TIMEOUT_SECONDS)
    try:
        # Key gửi qua header (không đặt trên URL để không lộ trong log).
        r = await client.post(url, json=body, headers={"x-goog-api-key": key})
        r.raise_for_status()
        text = r.json()["candidates"][0]["content"]["parts"][0]["text"]
        data = json.loads(text)
        reply = str(data.get("reply", "")).strip()
        valid_ids = {car["id"] for car in candidates[:60]}
        ids = []
        for value in data.get("car_ids", []):
            # Reject the whole reply: filtering cards alone leaves unsafe advice in prose.
            if isinstance(value, bool) or not str(value).isdigit() or int(value) not in valid_ids:
                return None
            if int(value) not in ids:
                ids.append(int(value))
        if not reply:
            return None
        return reply, ids[:MAX_SUGGESTIONS]
    except Exception as ex:  # noqa: BLE001 - lỗi nào cũng chuyển về câu trả lời theo luật
        log.warning("Gemini lỗi, dùng câu trả lời theo luật: %s", type(ex).__name__)
        return None
    finally:
        if own_client:
            await client.aclose()


async def answer(message: str, history: list[dict], cars: list[dict], today: Optional[date] = None,
                 client: Optional[httpx.AsyncClient] = None) -> dict:
    today = today or date.today()
    reply, ids, criteria = rule_based_reply(message, cars, today)
    candidates = [car for car in cars if car["id"] in ids]
    if criteria.has_car_criteria():
        candidates = recommend(cars, criteria)[0] or candidates

    gem = await ask_gemini(message, history, cars, criteria, candidates, today, client)
    if gem:
        return {"reply": gem[0], "suggested_car_ids": gem[1], "source": "gemini"}
    return {"reply": reply, "suggested_car_ids": ids, "source": "rule_based"}
