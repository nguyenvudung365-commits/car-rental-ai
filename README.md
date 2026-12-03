# Car Rental AI — Hệ thống Cho thuê Xe Thông minh

> Tối ưu giá thuê & tư vấn đặt xe bằng AI · Đồ án Chuyên đề tổng hợp .NET + DevOps + AI (10 tuần)

[![.NET 10](https://img.shields.io/badge/.NET-10-512BD4)](https://dotnet.microsoft.com)
[![React](https://img.shields.io/badge/React-Vite-61DAFB)](https://vitejs.dev)
[![FastAPI](https://img.shields.io/badge/FastAPI-Python-009688)](https://fastapi.tiangolo.com)
[![SQL Server](https://img.shields.io/badge/SQL%20Server-2022-CC2927)](https://www.microsoft.com/sql-server)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED)](https://docs.docker.com/compose/)

## Tổng quan

Code hiện tại: khách chọn xe và ngày thuê → React gọi .NET để báo giá/đặt xe → .NET gọi FastAPI rồi tính giá cuối. FastAPI dự đoán giá theo ngày bằng mô hình đã huấn luyện và tư vấn xe theo danh mục hiện có. Nếu gọi định giá lỗi sau timeout/retry, client .NET trả giá niêm yết với `IsFallback = true`; các kiểm tra nghiệp vụ đặt xe vẫn áp dụng.

| Thành phần | Công nghệ | Port |
|---|---|---|
| Backend | .NET 10, Clean Architecture + Modular Monolith | 5001 |
| AI Service | FastAPI, scikit-learn và Gemini (tùy chọn) | 5002 |
| Frontend | React + Vite (phục vụ qua nginx) | 3000 |
| Database | SQL Server 2022 | 1433 |
| Object Storage | MinIO — lưu ảnh xe, chỉ nhận WebP | 9000 (API), 9001 (console) |

## Trạng thái hiện tại

Phạm vi đã chuyển và các bước nghiệm thu còn lại được ghi trong [bàn giao việc của Năng](docs/tong-quan-du-an-cho-nang.md).

| Hạng mục | Trạng thái |
|---|---|
| Auth (đăng ký, đăng nhập JWT, phân quyền Customer/Staff/Admin) | Đã có |
| Quản lý xe (CRUD, lọc, phân trang, upload/chọn ảnh chính/xóa ảnh WebP) | Đã có backend và trang quản trị; URL ảnh/casing UI còn cần đối chiếu |
| Đặt xe, báo giá, lịch đã đặt, xem/xác nhận/hủy | Đã có; create dùng transaction và khóa dòng xe chống trùng đồng thời, chặn hủy đơn đang thuê |
| Gọi AI định giá | Mô hình Gradient Boosting thật (dataset mô phỏng mùa vụ + nhu cầu), .NET gửi tỉ lệ nhu cầu thực tế; client timeout 2s, retry 2, fallback |
| Test .NET | Có test giá, retry, correlation ID, validation/metadata và integration booking/ảnh/quan hệ payment; không chỉ có PricingCalculator |
| Thanh toán, nhận/trả xe, hợp đồng PDF | Đã có API ghi nhận thanh toán, nhận/trả xe và tải hợp đồng |
| Chatbot tư vấn chọn xe | `POST /api/ai/chat` → FastAPI: dùng danh mục xe + lịch trống; Gemini khi có key, không có key vẫn trả lời bằng bộ phân tích luật |
| Đánh giá, yêu thích, xe tương tự, bộ lọc nâng cao | Đã có API + UI (xem `docs/api-contract.md` mục 4j) |
| Hủy đơn + hoàn tiền, thanh toán VNPay | Đã có. VNPay cần `VNPAY_TMN_CODE` và `VNPAY_HASH_SECRET` sandbox |
| Xác minh đăng ký bằng OTP email | Docker local chuyển mã đăng ký vào hộp thư Mailpit trên cổng 8025 |

Nguồn tra cứu: [API theo code](docs/api-contract.md), [kiến trúc](docs/architecture.md), [backlog theo chức năng](docs/jira-backlog-theo-chuc-nang.md). [Kế hoạch tuần](docs/weekly-plan.md) mô tả mục tiêu triển khai, không phải trạng thái hoàn thành.

## Kiến trúc

**Nhãn ngắn:** Clean Architecture, Modular Monolith · **Khung 3 cột:** 1.2 Clean/Onion + 2.4 Client-Server (backend là 2.2 Modular Monolith) + 3.1 Request-Response

```mermaid
flowchart LR
    FE[React + Vite :3000] -->|HTTP JSON + JWT| API[.NET 10 API :5001]
    API -->|EF Core| DB[(SQL Server :1433)]
    API -->|Upload / URL ảnh| MinIO[(MinIO :9000)]
    API -->|HTTP timeout 2s retry 2| AI[FastAPI :5002]
    AI -->|CPU| ML[Gradient Boosting]
    AI -.->|khi có khóa| Gemini[Gemini API]
```

- Code: Clean Architecture 5 project, bên trong Domain/Application chia module Cars / Bookings / Customers.
- Hệ thống: Client-Server — React là client, .NET API và FastAPI là server.
- Tích hợp .NET ↔ AI: Request-Response đồng bộ (HTTP), không dùng queue/broker — xem [docs/decisions.md](docs/decisions.md) (ADR-003).

Chi tiết: [docs/architecture.md](docs/architecture.md)

Huấn luyện AI giá: tải [notebook Kaggle](ai-service/notebooks/train_price_kaggle.ipynb), chạy CPU, tải ZIP và nhập về dự án theo [hướng dẫn](docs/ai-training.md). Docker dùng artifact đã nhập, không tự huấn luyện. Chatbot dùng Gemini API, không fine-tuning và không dùng Grok.

## Công nghệ

| Lớp | Tech | Ghi chú |
|---|---|---|
| Backend | .NET 10, EF Core, JWT | Clean Arch 5 project, Modular Monolith |
| AI | FastAPI, Pydantic, scikit-learn và Gemini | `/health`, `/model-info`, `/predict-price`, `/chat` |
| Frontend | React + Vite | Gọi API qua JWT |
| DB | SQL Server | 6 bảng: Customer, Car, CarImage, Booking, Payment, ReturnRecord |
| Lưu trữ | MinIO | Bucket `car-rental`, ảnh xe định dạng WebP |
| DevOps | Docker Compose, GitHub Actions | CI build và test trên PR; CD dự kiến Railway/Render |

## Cấu trúc repo

```
CarRental.slnx
├── src/CarRental.Domain/           # Module: Cars / Bookings / Customers / Common
├── src/CarRental.Application/      # Module: Cars / Bookings / Customers
├── src/CarRental.Infrastructure/   # EF Core, MinIO, HttpClient gọi AI
├── src/CarRental.API/              # Composition root, Controllers
├── tests/CarRental.Tests/
├── ai-service/                     # FastAPI — service độc lập (Năng)
├── frontend/                       # React + Vite (Việt Anh)
├── docs/
│   ├── api-contract.md
│   ├── architecture.md
│   ├── decisions.md
│   ├── erd.dbml
│   ├── weekly-plan.md
│   └── jira-backlog-theo-chuc-nang.md
├── .github/workflows/ci.yml
├── .env.example
└── docker-compose.yml
```

Quy tắc: Domain không tham chiếu gì. Application chỉ tham chiếu Domain. Mỗi module nghiệp vụ nằm trong folder `Modules/<TênModule>` — chỉ là quy ước đặt folder.

## Phân công

| TV | Họ tên | Vai trò |
|---|---|---|
| A | Nguyễn Vũ Dũng (nhóm trưởng) | Kiến trúc, ERD, API contract, board, review PR |
| B | Đỗ Anh Tuấn | Backend nghiệp vụ (Auth, Car, Booking, Payment, PDF) |
| C | Nguyễn Minh Năng | AI Service FastAPI |
| D | Lê Việt Anh | Frontend React |
| E | Vũ Duy Tiến | Docker Compose, CI/CD, deploy |

## Bắt đầu nhanh

### Chạy demo Docker trên Windows

Mở PowerShell ở thư mục chứa `CarRental.slnx`, khởi động Docker Desktop ở chế độ Linux containers rồi chạy:

```powershell
.\scripts\init-demo-env.ps1
docker compose up -d --build
docker compose ps -a
```

Script tạo `.env` với các khóa ngẫu nhiên khi chưa có tệp. Nếu đã dùng bản cũ, bổ sung `OTP_HASH_KEY` ngẫu nhiên riêng ít nhất 32 ký tự vào `.env` và giữ cấu hình DB hiện có. Ví dụ PowerShell để sinh giá trị mới: `[guid]::NewGuid().ToString('N')`. Container `createbuckets` kết thúc với mã 0 sau khi tạo bucket. Kho ảnh demo dùng image tương thích MinIO của pgsty, cố định bằng digest trong Compose.

1. Mở [trang đăng ký](http://localhost:3000/register). Nhập họ tên, email thử (ví dụ `nang.demo@example.test`), số điện thoại và mật khẩu. Nhấn **Đăng ký**.
2. Mở [hộp thư Mailpit trên máy](http://localhost:8025). Chọn thư **Mã xác minh Car Rental AI** gửi đến đúng địa chỉ vừa nhập. Hộp thư này nhận mã trong Docker, không cần đăng nhập nhà cung cấp.
3. Quay lại trang **Xác minh email**, nhập đủ 6 số và nhấn **Xác minh và đăng nhập**. Kiểm tra trang cá nhân, đăng xuất rồi đăng nhập lại. Nếu cần mã mới, dùng **Gửi lại mã** sau 60 giây. Thư mới nhất có hiệu lực 5 phút.
4. Để thử chatbot hoặc đặt xe trên DB trống, dùng tài khoản quản trị đã seed (xem `SEED_ADMIN_EMAIL` và mật khẩu trên máy), thêm ít nhất một xe sẵn sàng trong trang quản trị. Đăng nhập bằng khách đã xác minh, xem xe, chọn lịch trống và thử báo giá. Mở [health AI](http://localhost:5002/health) để kiểm tra model. Chat có chế độ theo luật khi chưa đặt khóa Gemini. Thanh toán thử qua VNPay cần merchant sandbox và cấu hình IPN riêng.

Mailpit chỉ phục vụ demo trên máy và dùng cấu hình thư riêng của OTP. Môi trường có người dùng thật cần máy chủ gửi thư cho miền của ứng dụng qua các biến `EmailOtp__Smtp__Host`, `Port`, `EnableSsl`, `User`, `Password`, `From` (cùng tiền tố), cùng `EmailOtp__HashKey`. Dừng demo bằng `docker compose stop`; chạy lại bằng `docker compose start`.

Yêu cầu: Docker Desktop. Chạy backend riêng cần thêm .NET 10 SDK.

### Cấu hình dịch vụ thật khi thử local

Docker Compose đọc `.env` và ánh xạ biến cho từng dịch vụ. Để OTP gửi qua Gmail,
đặt `OTP_SMTP_HOST=smtp.gmail.com`, `OTP_SMTP_PORT=587`, `OTP_SMTP_ENABLE_SSL=true`,
`OTP_SMTP_USER` và `OTP_SMTP_FROM` là địa chỉ Gmail gửi thư, `OTP_SMTP_PASSWORD` là App Password.
Khi đó lấy OTP từ hộp thư của người đăng ký, không lấy từ Mailpit. Giữ `OTP_HASH_KEY` riêng ít nhất 32 ký tự.

VNPay dùng `VNPAY_TMN_CODE`, `VNPAY_HASH_SECRET`, `VNPAY_PAY_URL` của sandbox.
Khi thử trên máy, đặt `VNPAY_RETURN_URL=http://localhost:3000/payment/vnpay-return`.
Nếu chưa có IPN công khai, dùng `VNPAY_CONFIRM_ON_RETURN=true` cho sandbox local;
môi trường thật phải để `false` và cấu hình IPN. Không dùng URL trang kết quả của dự án khác.

Chatbot đọc `GEMINI_API_KEY` và `GEMINI_MODEL`; khóa trống hoặc `CHANGE_ME` dùng câu trả lời theo luật.
Các biến `Llm__*`, `LlmDuPhong__*` và Groq chưa được chatbot hỗ trợ.
Chỉ lưu khóa thật trong `.env`, không trong tệp mẫu. Sau khi đổi cấu hình, chạy
`docker compose up -d api ai` để tạo lại container cần thiết; `docker compose restart` không nạp lại biến từ `.env`.

```bash
git clone https://github.com/nguyenvudung365-commits/car-rental-ai.git
cd car-rental-ai

# Tạo file môi trường rồi điền giá trị thật (không commit .env)
cp .env.example .env

# Chạy full stack
docker compose up --build
```

Ở môi trường Development, API tự áp migration khi khởi động nên không cần chạy `dotnet ef` thủ công.

Chạy backend riêng (cần SQL Server đang chạy và `ConnectionStrings__Default` trỏ tới đó):

```bash
dotnet build CarRental.slnx
dotnet run --project src/CarRental.API
```

API không khởi động nếu `Jwt:Key` thiếu, ngắn hơn 32 ký tự, là khóa mẫu hoặc bắt đầu bằng `CHANGE_ME`. Đặt khóa bằng biến môi trường hoặc user-secrets (chỉ dùng chuỗi ngẫu nhiên của riêng bạn):

```bash
export Jwt__Key="<chuỗi ngẫu nhiên >= 32 ký tự>"
# hoặc
dotnet user-secrets set "Jwt:Key" "<chuỗi ngẫu nhiên >= 32 ký tự>" --project src/CarRental.API
```

| Dịch vụ | Địa chỉ |
|---|---|
| Frontend | http://localhost:3000 |
| API health | http://localhost:5001/health |
| OpenAPI JSON (Development) | http://localhost:5001/openapi/v1.json |
| AI Service docs | http://localhost:5002/docs |
| MinIO console | http://localhost:9001 |

### Biến môi trường

Khai báo trong `.env` (không commit). Mẫu đầy đủ ở [.env.example](.env.example).

| Biến | Ý nghĩa |
|---|---|
| `DB_NAME`, `DB_USER`, `DB_PASSWORD` | Kết nối SQL Server |
| `JWT_KEY` | Khóa ký JWT, tối thiểu 32 ký tự; API không khởi động nếu thiếu/ngắn/là khóa mẫu hoặc bắt đầu bằng `CHANGE_ME` |
| `GEMINI_API_KEY` | Khóa Gemini cho chatbot |
| `AI_TIMEOUT_SECONDS`, `AI_RETRY_COUNT` | Timeout và số lần retry khi gọi AI (mặc định 2 và 2) |
| `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`, `MINIO_BUCKET` | Truy cập MinIO |
| `MINIO_PUBLIC_URL` | Compose truyền vào settings; storage hiện trả object key, chưa tự ghép thành URL ảnh |
| `MINIO_HOST_PORT`, `MINIO_CONSOLE_PORT` | Port MinIO trên máy host (mặc định 9000 và 9001) |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_STAFF_EMAIL`, `SEED_STAFF_PASSWORD` | Tạo tài khoản dev khi chưa có email/điện thoại; bỏ qua mật khẩu mẫu hoặc dưới 8 ký tự |

`.env` được Docker Compose nạp để nội suy cấu hình, không được .NET tự đọc khi chạy riêng. Các biến mẫu `DB_HOST`, `DB_PORT`, `AI_SERVICE_URL`, `MINIO_ENDPOINT`, `CORS_ORIGINS`, `LOG_LEVEL` hiện không được Compose/code tiêu thụ trực tiếp; không coi việc đổi chúng là đã đổi cấu hình ứng dụng. CORS .NET đang cố định `http://localhost:3000`; URL AI trong Compose là `http://ai:5002`.

### Lỗi thường gặp

- **Port 9000/9001 đã bị chiếm** (ví dụ container MinIO của dự án khác): đặt `MINIO_HOST_PORT=9100`, `MINIO_CONSOLE_PORT=9101` và `MINIO_PUBLIC_URL=http://localhost:9100` trong `.env`.
- **`npm run build` lỗi segfault trên Node 22.12.0**: build frontend qua Docker (`docker compose build frontend`) hoặc dùng Node 20.
- **Tài khoản Admin/Staff**: đăng ký luôn tạo Customer; khi chạy Development có thể điền biến `SEED_*` ở trên để tạo tài khoản dev (1 = Customer, 2 = Staff, 3 = Admin).

## Tài liệu

- [API Contract](docs/api-contract.md) — endpoint, mã lỗi, ví dụ request/response
- [Architecture](docs/architecture.md) — kiến trúc đã chốt
- [Decisions & Phân rã chức năng](docs/decisions.md) — lịch sử ADR và phạm vi sản phẩm dự kiến
- [ERD](docs/erd.dbml) — 6 bảng
- [Kế hoạch theo tuần](docs/weekly-plan.md) — phân công và tiêu chí nghiệm thu W1–W10
- [Backlog theo chức năng](docs/jira-backlog-theo-chuc-nang.md) — bản backlog chính, trạng thái code local không thay cho nghiệm thu Jira
- [Quy trình Sprint](docs/sprint-backlog-workflow.md) — refinement, review, kiểm thử và nghiệm thu

## Quy tắc giá

```
FinalPricePerDay = COALESCE(OverridePrice, PredictedPrice, Car.BasePricePerDay)
Giới hạn [400.000đ, 1.500.000đ] / ngày
```

Khi hết lượt gọi AI mà không nhận được giá hợp lệ, client trả `BasePricePerDay` trong trường giá dự đoán cùng `IsFallback = true`; booking lưu lại giá này và correlation ID. `OverridePrice` vẫn ưu tiên cao nhất và giá cuối vẫn bị clamp. Timeout là 2 giây mỗi lần, tối đa 3 lần gọi với backoff 200/400 ms, không phải tổng thời gian 2 giây.

Khi mô hình chưa nạp được, FastAPI vẫn trả giá theo luật với `model_used = "rule_based_v1"`. Nếu .NET nhận được giá hợp lệ thì `IsFallback = false`. [Hợp đồng API định giá](docs/api-contract.md#5-net--fastapi).

## Nguồn Tài Liệu

`README.md` giữ hiện trạng tổng quan; `docs/architecture.md` là bản đồ code; `docs/api-contract.md` giữ contract hiện tại; EF migrations giữ schema thực thi; `docs/erd.dbml` minh họa schema; `docs/decisions.md` giữ lịch sử quyết định. Kế hoạch và backlog là công việc dự kiến, không phải bằng chứng đã hoàn thành.

Ngày 26/10/2026 bỏ hai hướng dẫn Jira cũ (`scrum-jira-backlog.md`, `jira-project-management-guide.md`) vì trùng và khác key/lịch của backlog chính. Bỏ DDL viết tay `erd.sql` vì sai tên bảng, enum và quan hệ Payment; dùng EF migrations thay thế, không tạo lại schema độc lập.

## Quy trình Git

`feature/*` từ `develop` → Pull Request → 1 approval → Squash merge. Không push thẳng vào `main` / `develop`.

Không commit `.env`, khóa API hoặc chuỗi kết nối.
