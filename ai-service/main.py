"""
Car Rental AI Service - FastAPI
Endpoints: /health, /predict-price, /chat
Owner: TV C - Nguyễn Minh Năng

- /predict-price: mô hình Gradient Boosting học hệ số giá theo mùa vụ và nhu cầu (xem train_model.py).
  Không nạp được mô hình thì dùng luật giá động (model_used = "rule_based_v1").
- /chat: tư vấn chọn xe từ danh mục và lịch trống do .NET gửi sang; dùng Gemini khi có GEMINI_API_KEY.
"""
from __future__ import annotations

import logging
import os
from contextlib import asynccontextmanager
from datetime import date
from typing import Optional

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, Field

import chat_engine
from pricing_model import pricing_model

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO").upper())
log = logging.getLogger("ai-service")


@asynccontextmanager
async def lifespan(_: FastAPI):
    pricing_model.load()
    yield


app = FastAPI(title="Car Rental AI Service", version="2.0.0", lifespan=lifespan)

# CORS cho .NET API
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5001", "http://api:5001"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Định giá
# ---------------------------------------------------------------------------

class PredictPriceRequest(BaseModel):
    car_type: int = Field(ge=1, le=6, description="1 Sedan, 2 SUV, 3 Hatchback, 4 MPV, 5 Pickup, 6 Luxury")
    seats: int = Field(ge=1, le=16)
    car_age_years: int = Field(ge=0, le=50)
    base_price_per_day: float = Field(gt=0, le=1_000_000_000)
    rental_days: int = Field(default=1, ge=1, le=365)
    start_date: Optional[date] = None
    # Tỉ lệ xe cùng loại đã kín lịch trong khoảng thuê (0..1), .NET tính từ booking thật.
    demand_ratio: Optional[float] = Field(default=None, ge=0, le=1)


class PredictPriceResponse(BaseModel):
    model_config = ConfigDict(protected_namespaces=())  # cho phép tên trường model_used

    predicted_price_per_day: float
    confidence: float
    model_used: str
    # Các trường giải thích (tùy chọn, .NET chỉ đọc predicted_price_per_day)
    multiplier: float = 1.0
    season: str = ""
    demand_level: str = ""
    factors: list[str] = []


@app.get("/health")
def health():
    """Health check endpoint"""
    return {
        "status": "ok",
        "service": "ai-service",
        "model_loaded": pricing_model.loaded,
        "model": pricing_model.name,
        "gemini_configured": bool(chat_engine.gemini_key()),
    }


@app.get("/model-info")
def model_info():
    """Thông tin mô hình đang dùng: thuật toán, đặc trưng, sai số trên tập kiểm tra."""
    return {"loaded": pricing_model.loaded, "model": pricing_model.name, "metadata": pricing_model.metadata}


@app.post("/predict-price", response_model=PredictPriceResponse)
def predict_price(req: PredictPriceRequest, request: Request):
    """Dự đoán giá thuê MỖI NGÀY (không phải tổng tiền). Override và tổng tiền do .NET quyết định."""
    quote = pricing_model.predict(
        car_type=req.car_type,
        car_age_years=req.car_age_years,
        seats=req.seats,
        base_price_per_day=req.base_price_per_day,
        rental_days=req.rental_days,
        start_date=req.start_date,
        demand_ratio=req.demand_ratio,
    )
    log.info("predict-price cid=%s type=%s days=%s demand=%s -> %s (%s)",
             request.headers.get("X-Correlation-Id", "-"), req.car_type, req.rental_days,
             req.demand_ratio, quote.predicted_price_per_day, quote.model_used)
    return PredictPriceResponse(**quote.__dict__)


# ---------------------------------------------------------------------------
# Chatbot
# ---------------------------------------------------------------------------

class BusyRange(BaseModel):
    start: str
    end: str


class CatalogCar(BaseModel):
    id: int
    name: str
    brand: str = ""
    car_type: Optional[int] = None
    seats: int = 0
    transmission: Optional[int] = None
    fuel_type: Optional[int] = None
    price_per_day: float = 0
    rating: Optional[float] = None
    review_count: int = 0
    busy: list[BusyRange] = []


class ChatTurn(BaseModel):
    role: str
    content: str = Field(max_length=2000)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=1000)
    correlation_id: Optional[str] = None
    history: list[ChatTurn] = Field(default_factory=list, max_length=20)
    cars: list[CatalogCar] = Field(default_factory=list, max_length=200)
    today: Optional[date] = None


class ChatResponse(BaseModel):
    reply: str
    correlation_id: Optional[str] = None
    suggested_car_ids: list[int] = []
    source: str = "rule_based"


@app.post("/chat", response_model=ChatResponse)
async def chat(req: ChatRequest, request: Request):
    """Tư vấn chọn xe. Không cần Gemini vẫn trả lời được (bộ phân tích theo luật)."""
    cid = req.correlation_id or request.headers.get("X-Correlation-Id")
    result = await chat_engine.answer(
        req.message,
        [t.model_dump() for t in req.history],
        [c.model_dump() for c in req.cars],
        today=req.today,
    )
    log.info("chat cid=%s source=%s suggested=%s", cid or "-", result["source"], result["suggested_car_ids"])
    return ChatResponse(correlation_id=cid, **result)


if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("PORT", 5002))
    uvicorn.run(app, host="0.0.0.0", port=port)
