import asyncio
import json
from datetime import date

import httpx
import pytest
from fastapi.testclient import TestClient

import chat_engine
from chat_engine import parse_criteria, rule_based_reply
from main import app

TODAY = date(2026, 11, 20)

CARS = [
    {"id": 1, "name": "Kia Morning", "brand": "Kia", "car_type": 3, "seats": 4, "transmission": 2, "fuel_type": 1,
     "price_per_day": 450_000, "rating": 4.2, "review_count": 5, "busy": []},
    {"id": 2, "name": "Mitsubishi Xpander", "brand": "Mitsubishi", "car_type": 4, "seats": 7, "transmission": 2,
     "fuel_type": 1, "price_per_day": 850_000, "rating": 4.8, "review_count": 12,
     "busy": [{"start": "2026-12-24", "end": "2026-12-27"}]},
    {"id": 3, "name": "Kia Carnival", "brand": "Kia", "car_type": 4, "seats": 7, "transmission": 2, "fuel_type": 2,
     "price_per_day": 1_400_000, "rating": 4.5, "review_count": 3, "busy": []},
    {"id": 4, "name": "VinFast VF e34", "brand": "VinFast", "car_type": 2, "seats": 5, "transmission": 2,
     "fuel_type": 3, "price_per_day": 900_000, "rating": None, "review_count": 0, "busy": []},
    {"id": 5, "name": "Toyota Vios", "brand": "Toyota", "car_type": 1, "seats": 5, "transmission": 1,
     "fuel_type": 1, "price_per_day": 600_000, "rating": 4.0, "review_count": 2, "busy": []},
]
BRANDS = ["Kia", "Mitsubishi", "VinFast", "Toyota"]


@pytest.fixture(autouse=True)
def no_gemini(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)


def test_parse_seats_budget_dates():
    c = parse_criteria("Gia đình 7 người đi Đà Lạt từ 25/12 đến 28/12, dưới 1 triệu/ngày", BRANDS, TODAY)
    assert c.min_seats == 7
    assert c.max_price == 1_000_000
    assert (c.start, c.end) == (date(2026, 12, 25), date(2026, 12, 28))


def test_parse_type_transmission_fuel_brand():
    c = parse_criteria("Cho mình xe SUV số tự động chạy điện hãng vinfast", BRANDS, TODAY)
    assert (c.car_type, c.transmission, c.fuel_type, c.brand) == (2, 2, 3, "VinFast")


def test_parse_budget_in_k_and_days():
    c = parse_criteria("xe tầm 500k thuê 3 ngày từ 1/12", BRANDS, TODAY)
    assert c.max_price == pytest.approx(575_000)
    assert (c.start, c.end) == (date(2026, 12, 1), date(2026, 12, 4))


def test_phone_word_is_not_electric():
    assert parse_criteria("số điện thoại cửa hàng là gì", BRANDS, TODAY).fuel_type is None


def test_recommend_respects_availability():
    reply, ids, _ = rule_based_reply("Cần xe 7 chỗ từ 24/12 đến 26/12 dưới 1 triệu", CARS, TODAY)
    # Xpander kín lịch; Carnival 1,4tr vượt cả ngân sách nới thêm 25% (1,25tr) → không còn xe phù hợp
    assert ids == []
    assert "Rất tiếc" in reply


def test_recommend_ranks_by_rating():
    _, ids, _ = rule_based_reply("xe 7 chỗ", CARS, TODAY)
    assert ids[:2] == [2, 3]


def test_relaxes_brand_when_no_exact_match():
    reply, ids, _ = rule_based_reply("xe Toyota 7 chỗ", CARS, TODAY)
    assert ids and all(CARS[i - 1]["seats"] >= 7 for i in ids)
    assert "nới" in reply


def test_policy_question():
    reply, ids, _ = rule_based_reply("Hủy đơn có được hoàn tiền không?", CARS, TODAY)
    assert "hoàn 100%" in reply and ids == []


def test_greeting_suggests_top_cars():
    reply, ids, _ = rule_based_reply("xin chào", CARS, TODAY)
    assert len(ids) == 3 and "gợi ý" in reply


def test_chat_endpoint_without_gemini():
    with TestClient(app) as client:
        r = client.post("/chat", json={"message": "xe 7 chỗ", "cars": CARS, "today": "2026-11-20"},
                        headers={"X-Correlation-Id": "abc"})
    assert r.status_code == 200
    body = r.json()
    assert body["source"] == "rule_based"
    assert body["correlation_id"] == "abc"
    assert body["suggested_car_ids"][:1] == [2]


def test_chat_rejects_empty_message():
    with TestClient(app) as client:
        assert client.post("/chat", json={"message": ""}).status_code == 422


def _mock_client(handler):
    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


def test_gemini_answer_is_used_and_ids_validated(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    seen = {}

    def handler(request: httpx.Request):
        seen["key"] = request.headers.get("x-goog-api-key")
        seen["body"] = json.loads(request.content)
        text = json.dumps({"reply": "Bạn nên chọn Xpander.", "car_ids": [2]})
        return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": text}]}}]})

    async def run():
        async with _mock_client(handler) as client:
            return await chat_engine.answer("xe 7 chỗ", [], CARS, TODAY, client)

    result = asyncio.run(run())
    assert result == {"reply": "Bạn nên chọn Xpander.", "suggested_car_ids": [2], "source": "gemini"}
    assert seen["key"] == "test-key"
    assert "key=" not in str(seen)  # key không nằm trên URL
    assert "Mitsubishi Xpander" in seen["body"]["systemInstruction"]["parts"][0]["text"]


def test_gemini_error_falls_back_to_rules(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")

    async def run():
        async with _mock_client(lambda r: httpx.Response(500)) as client:
            return await chat_engine.answer("xe 7 chỗ", [], CARS, TODAY, client)

    result = asyncio.run(run())
    assert result["source"] == "rule_based" and result["suggested_car_ids"][:1] == [2]


@pytest.mark.parametrize("ids", [[999], [1], [2], [True]])
def test_gemini_invalid_or_busy_recommendation_rejects_entire_reply(monkeypatch, ids):
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    def handler(request):
        text = json.dumps({"reply": "Unsafe recommendation", "car_ids": ids})
        return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": text}]}}]})
    async def run():
        async with _mock_client(handler) as client:
            return await chat_engine.answer("xe 7 chỗ từ 24/12 đến 26/12", [], CARS, TODAY, client)
    result = asyncio.run(run())
    assert result["source"] == "rule_based"
    assert result["reply"] != "Unsafe recommendation"
    assert result["suggested_car_ids"] == [3]
