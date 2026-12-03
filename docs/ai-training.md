# AI giá thuê xe: Kaggle → ZIP → FastAPI

## Kiến trúc dễ hiểu

React gửi yêu cầu tới .NET. .NET lấy dữ liệu xe/lịch bận và gọi FastAPI:

- **Giá:** Gradient Boosting dự đoán hệ số; giá/ngày = giá niêm yết × hệ số, giới hạn và làm tròn theo luật hiện có. .NET chốt giá, override, phụ phí, giảm giá và booking.
- **Chat:** Gemini API viết câu tư vấn từ danh mục xe được lọc. Không fine-tune chatbot, không dùng Grok. Gemini lỗi hoặc đề xuất ID xe ngoài danh sách ứng viên → dùng câu trả lời theo luật.
- **Dự phòng:** thiếu/hỏng model → FastAPI dùng luật giá. AI service lỗi → .NET dùng giá niêm yết. Không tự huấn luyện trong build/khởi động.

Nhóm tự xây dựng dữ liệu, đặc trưng, quy trình huấn luyện/đánh giá và tích hợp; thuật toán Gradient Boosting do scikit-learn cung cấp. Đây là huấn luyện từ đầu, không phải tự cài đặt thuật toán hay fine-tuning một pretrained model.

## 1. Chạy notebook trên Kaggle

1. Import `ai-service/notebooks/train_price_kaggle.ipynb` vào Kaggle Notebook.
2. Bật Internet, chọn Accelerator **None**. Notebook dùng Python 3.11/3.12 và CPU; GPU T4, cuDNN, FP16 không cần thiết.
3. Run All. Mã nguồn và bộ sinh 30.000 mẫu đã nhúng trong notebook, không cần dataset ngoài hay API key.
4. Tải `price-model-output/car-rental-price-model.zip` trong Output hoặc liên kết cuối notebook.

Notebook dùng môi trường riêng với scikit-learn 1.5.2, NumPy 2.1.3, SciPy 1.14.1, joblib 1.4.2, psutil 6.1.1. Nếu đổi đặc trưng/quy tắc/mã huấn luyện, chạy `python ai-service/build_kaggle_notebook.py` để tạo lại notebook trước khi tải lên.

**Dữ liệu:** giả lập năm 2025–2027, giá theo phân khúc, ngày thuê, mùa, nhu cầu; nhãn là luật giá cộng nhiễu. 13 đặc trưng dùng cùng mã lúc huấn luyện và dự đoán. Không có dữ liệu cá nhân. Không coi dữ liệu này là giá thị trường thật.

**Đánh giá:** chia 70/15/15, seed 42. Chọn cấu hình Gradient Boosting bằng MAE đồng/ngày trên validation; không chọn bằng test. RF và giá niêm yết là đối chứng. MAE/RMSE tiền tính từng mẫu, R² tính cho hệ số. R² và trường `confidence` hiện có không phải xác suất đúng. `factors` giải thích theo luật, không phải đóng góp chính xác của từng đặc trưng trong model.

ZIP gồm đúng năm file: `price_model.joblib`, `metadata.json`, `evaluation.json`, `training_config.json`, `README.txt`. Báo cáo có sai số, cấu hình validation, độ quan trọng đặc trưng, p95 dự đoán CPU, dung lượng model và RSS tiến trình lúc đo (không phải bộ nhớ cả stack).

## 2. Chuẩn bị local và nhập ZIP

Từ gốc repo, PowerShell:

```powershell
python -m venv ai-service/.venv
ai-service/.venv/Scripts/python.exe -X utf8 -m pip install -r ai-service/requirements-dev.txt
ai-service/.venv/Scripts/python.exe -X utf8 ai-service/import_price_model.py "C:/duong-dan/car-rental-price-model.zip"
```

Chỉ nhập ZIP do nhóm tự tạo: joblib có thể thực thi mã khi nạp, script này không phải sandbox cho file tải từ nguồn lạ. Script kiểm tra file, kích thước, phiên bản thư viện, schema và hash mã đặc trưng/quy tắc trước khi nạp. Không cần gửi ZIP lên API công khai.

Script kiểm tra ứng viên và bản đang dùng trên cùng 5.000 mẫu kiểm toán, seed 1042 khác seed huấn luyện cũ. Chỉ kích hoạt khi MAE tiền không tăng và p95 dự đoán đơn dưới 200 ms. Tập kiểm toán là cổng triển khai, không được dùng để dò cấu hình; kết quả test độc lập trong ZIP vẫn phải giữ nguyên.

Mô hình mới nằm trong `models/releases/<id>`, file `models/CURRENT` trỏ đến bản đang chọn. Chỉ đổi con trỏ sau khi mọi bước thành công; bản cũ không bị xóa. Trước lần nhập đầu tiên, layout `models/price_model.joblib` và `metadata.json` cũ vẫn dùng được. ZIP không tương thích hoặc kém hơn bị từ chối, bản hiện tại giữ nguyên.

## 3. Khởi động và kiểm tra

Local:

```powershell
ai-service/.venv/Scripts/python.exe -X utf8 ai-service/main.py
```

Sau khi nhập ZIP, khởi động lại tiến trình để nạp bản mới. Kiểm tra `http://localhost:5002/health` (`model_loaded=true`) và `/model-info`. API `/predict-price` và `/chat` giữ nguyên contract.

Docker: nhập ZIP ở máy build trước, rồi chạy `docker compose up -d --build ai`. Docker copy thư mục models, không huấn luyện. Giữ phiên bản thư viện trong image khớp bundle. Clone mới chưa có model vẫn chạy được theo luật dự phòng; muốn dùng ML cần nhập artifact.

Gemini: cấu hình `GEMINI_API_KEY` và `GEMINI_MODEL` qua environment/.env riêng của Compose; không đưa key vào notebook/frontend. Kiểm tra câu hỏi chọn xe, xe kín lịch, Gemini lỗi và thiếu key. Với local Python, truyền các biến này vào môi trường tiến trình.

Hoàn tác về release trước (ID có trong `import_audit.json`), rồi khởi động lại/build lại:

```powershell
ai-service/.venv/Scripts/python.exe ai-service/import_price_model.py --rollback <release-id>
# Nếu bản trước là layout cũ:
ai-service/.venv/Scripts/python.exe ai-service/import_price_model.py --rollback legacy
```

## 4. Huấn luyện tại máy và kiểm thử

```powershell
ai-service/.venv/Scripts/python.exe -X utf8 ai-service/train_model.py
Set-Location ai-service
.venv/Scripts/python.exe -m pytest -q
```

Lệnh huấn luyện xuất `ai-service/artifacts/car-rental-price-model.zip`, không thay model đang chạy. Chỉ nhập sau khi xem báo cáo. Đo lại thời gian và RAM trên VPS thực; số đo laptop/Kaggle không bảo đảm hiệu năng của cả React/.NET/SQL Server/MinIO trên cùng máy.

## Kết quả kiểm tra local ngày 03/12/2026

- 44 test Python đạt: giá, dự phòng, nhập/hoàn tác ZIP, từ chối artifact lỗi/kém hơn và Gemini mock.
- Đã chạy mã huấn luyện nhúng trong notebook tại local với 30.000 mẫu; nạp lại giữ nguyên dự đoán. Chưa chạy trực tiếp trên tài khoản Kaggle.
- Test độc lập của ứng viên: MAE 17.410 đồng/ngày, RMSE 25.111 đồng/ngày, R² hệ số 0,9731. Đây là dữ liệu giả lập.
- Model khoảng 304 KB; p95 dự đoán đơn local khoảng 0,45 ms. RSS tiến trình kiểm tra API khoảng 137 MiB, không đại diện cho toàn bộ stack.
- Tập kiểm toán triển khai: ứng viên MAE 17.778, bản hiện tại 17.600 đồng/ngày. Bộ nhập đã từ chối thay thế; mô hình hiện tại được giữ nguyên. Không tối ưu tiếp dựa trên tập kiểm toán này.
- Docker Linux build thành công, nạp ZIP tạo trên Windows vào thư mục thử riêng và gọi `/health`, `/predict-price`, `/chat` dự phòng thành công, p95 khoảng 0,34 ms. Không gọi Gemini thật và chưa benchmark trên VPS.
