# Báo cáo đồ án — Car Rental AI

> **Đề tài:** Hệ thống cho thuê xe thông minh — Tối ưu giá thuê và tư vấn đặt xe bằng AI
> **Môn:** Chuyên đề tổng hợp · **Nhóm 7** · Trường Đại học Xây dựng — Khoa CNTT · 10 tuần
> **Repository:** `nguyenvudung365-commits/car-rental-ai`

Tài liệu này là khung trình bày báo cáo, lấy nội dung từ mã nguồn và các tài liệu trong `docs/`. Chương 2 (Khảo sát) là phần mới bổ sung, gồm khảo sát hệ thống tương tự và khảo sát người dùng.

Quy ước ghi nhãn trong toàn báo cáo:

- **Đã có code**: có controller, service, trang giao diện hoặc cấu hình tương ứng.
- **Đã kiểm tra**: có kết quả lệnh hoặc test cụ thể.
- **Dự kiến**: chưa có mã đủ để nghiệm thu.
- **[Cần điền]**: số liệu khảo sát nhóm phải thu thập thật, không tự đặt ra.

---

## Mục lục

1. [Giới thiệu đề tài](#chương-1--giới-thiệu-đề-tài)
2. [Khảo sát](#chương-2--khảo-sát)
   - 2.1 Mục tiêu và phương pháp khảo sát
   - 2.2 Khảo sát hệ thống tương tự
   - 2.3 Khảo sát người dùng
   - 2.4 Tổng hợp kết quả khảo sát → yêu cầu hệ thống
3. [Phân tích yêu cầu](#chương-3--phân-tích-yêu-cầu)
4. [Thiết kế hệ thống](#chương-4--thiết-kế-hệ-thống)
5. [Mô hình AI](#chương-5--mô-hình-ai)
6. [Triển khai và kiểm thử](#chương-6--triển-khai-và-kiểm-thử)
7. [Kết luận và hướng phát triển](#chương-7--kết-luận-và-hướng-phát-triển)

---

## Chương 1 — Giới thiệu đề tài

### 1.1 Bối cảnh

Thị trường thuê xe tự lái tại Việt Nam tăng mạnh nhờ du lịch nội địa và nhu cầu di chuyển cuối tuần. Phần lớn đơn vị cho thuê nhỏ vẫn quản lý bằng sổ sách, Zalo, Facebook; giá niêm yết cố định, không phản ánh mùa cao điểm, ngày cuối tuần hay thời hạn thuê. Khách phải nhắn tin qua lại nhiều lần mới biết xe còn trống và giá thực tế.

### 1.2 Mục tiêu

1. Xây dựng hệ thống đặt xe trực tuyến: tra cứu xe, xem lịch trống, đặt xe chống trùng lịch, quản lý đơn.
2. Dùng AI dự đoán giá thuê theo ngày (XGBoost / Random Forest) dựa trên loại xe, số chỗ, tuổi xe, mùa, cuối tuần, thời hạn thuê.
3. Chatbot (Gemini) tư vấn chọn xe dựa trên danh mục xe thật.
4. Hệ thống luôn đặt được xe kể cả khi AI lỗi: timeout 2 giây, retry 2 lần, fallback về giá niêm yết, đánh dấu `IsFallback = true`.

### 1.3 Phạm vi

| Trong phạm vi | Ngoài phạm vi |
|---|---|
| Đặt xe tự lái, 1 đơn vị cho thuê (nhiều xe) | Sàn P2P nhiều chủ xe |
| Thanh toán giả lập (cash / transfer / momo) | Tích hợp cổng thanh toán thật |
| Giá trong khoảng 400.000đ – 1.500.000đ/ngày | Định giá theo vị trí giao xe, bảo hiểm |
| Vai trò Customer / Staff / Admin | Ứng dụng di động native |

### 1.4 Thành viên và phân công

| STT | Thành viên | Vai trò |
|---|---|---|
| 1 | Nguyễn Vũ Dũng (nhóm trưởng) | Kiến trúc, ERD, API contract, board, review PR |
| 2 | Đỗ Anh Tuấn | Backend nghiệp vụ (Auth, Car, Booking, Payment, PDF) |
| 3 | Nguyễn Minh Năng | AI Service FastAPI |
| 4 | Lê Việt Anh | Frontend React |
| 5 | Vũ Duy Tiến | Docker Compose, CI/CD, deploy |

---

## Chương 2 — Khảo sát

### 2.1 Mục tiêu và phương pháp khảo sát

**Mục tiêu:**

- Xác định các chức năng mà hệ thống cho thuê xe hiện có đã làm tốt, cần học theo.
- Tìm khoảng trống mà đồ án có thể lấp: định giá linh hoạt, tư vấn chọn xe, minh bạch lịch trống.
- Thu thập nhu cầu và khó khăn thật của người thuê xe và người quản lý cho thuê, làm căn cứ cho danh sách use case ở Chương 3.

**Phương pháp:**

| Đối tượng | Phương pháp | Công cụ | Thời gian |
|---|---|---|---|
| Hệ thống tương tự | Dùng thử trực tiếp (tạo tài khoản, tìm xe, đi tới bước đặt), đọc trang chính sách, ghi chú theo bộ tiêu chí chung | Trình duyệt, app di động, bảng tiêu chí mục 2.2.2 | [Cần điền: ngày] |
| Khách thuê xe | Bảng hỏi trực tuyến | Google Forms | 12/10 – 19/10/2026 (minh họa) |
| Người quản lý / nhân viên cho thuê | Phỏng vấn bán cấu trúc 15–20 phút | Bộ câu hỏi mục 2.3.3 | 14/10 – 18/10/2026 (minh họa) |

---

### 2.2 Khảo sát hệ thống tương tự

#### 2.2.1 Danh sách hệ thống được khảo sát

Chọn hệ thống theo ba nhóm để so sánh được cả mô hình kinh doanh lẫn mức độ ứng dụng công nghệ:

| # | Hệ thống | Nhóm | Lý do chọn |
|---|---|---|---|
| 1 | **Mioto** (mioto.vn) | Nền tảng thuê xe tự lái trong nước | Phổ biến tại VN, trải nghiệm đặt xe trực tuyến hoàn chỉnh |
| 2 | **Chungxe** (chungxe.vn) | Nền tảng / sàn cho thuê xe trong nước | Đa dạng đơn vị cho thuê, có cả xe máy và ô tô |
| 3 | **Turo** (turo.com) | Nền tảng quốc tế (P2P) | Có công cụ gợi ý / tự động điều chỉnh giá cho chủ xe — gần với bài toán AI định giá |
| 4 | **Hãng cho thuê truyền thống** (ví dụ: Avis, Hertz, hoặc một đơn vị cho thuê địa phương) | Doanh nghiệp cho thuê | Quy trình nhận/trả xe, hợp đồng, phí trả chậm chuẩn hóa |
| 5 | **Cửa hàng nhỏ qua Facebook / Zalo** | Kênh không chuyên | Đại diện cho đối tượng người dùng mục tiêu của đồ án |

> Lưu ý khi trình bày: chức năng của từng hệ thống thay đổi theo thời gian. Mỗi ô trong bảng so sánh phải được nhóm kiểm chứng lại tại thời điểm khảo sát, ghi ngày truy cập và chụp màn hình làm minh chứng (đưa vào Phụ lục).

#### 2.2.2 Tiêu chí so sánh

Tiêu chí được chọn bám theo chức năng của đồ án để kết quả khảo sát dẫn thẳng tới yêu cầu:

| Mã | Tiêu chí | Ánh xạ chức năng đồ án |
|---|---|---|
| T1 | Tìm kiếm, lọc xe (loại, giá, số chỗ, hộp số, nhiên liệu) | 6.1 Danh mục / tìm kiếm |
| T2 | Xem lịch trống của xe trước khi đặt | UC05 Xem lịch xe đã đặt |
| T3 | Hiển thị tổng giá trước khi đặt | UC04 Xem giá thuê dự kiến |
| T4 | Giá thay đổi theo mùa / cuối tuần / thời hạn | 5.1 Dự đoán giá (AI) |
| T5 | Tư vấn chọn xe (chat, gợi ý) | 5.2 Chatbot Gemini |
| T6 | Đặt cọc và thanh toán trực tuyến | UC18 Thanh toán |
| T7 | Hợp đồng điện tử | 3.4 Xuất hợp đồng PDF |
| T8 | Quy trình nhận / trả xe, phí trả chậm | UC19, UC20 |
| T9 | Trang quản trị và báo cáo doanh thu | 6.2 Báo cáo doanh thu |
| T10 | Xác minh danh tính (CCCD, GPLX) | 1.1 Đăng ký |

#### 2.2.3 Bảng so sánh

Ký hiệu: ✔ có · ◐ có một phần · ✘ không có · ? chưa kiểm chứng. Các ô dưới đây là **dự đoán ban đầu** để định hướng; nhóm thay bằng kết quả dùng thử thật.

| Tiêu chí | Mioto | Chungxe | Turo | Hãng truyền thống | FB / Zalo | **Car Rental AI** |
|---|---|---|---|---|---|---|
| T1 Tìm kiếm, lọc | ? | ? | ? | ? | ✘ | ✔ Đã có code |
| T2 Lịch trống | ? | ? | ? | ? | ✘ (hỏi qua tin nhắn) | ✔ Đã có code |
| T3 Tổng giá trước khi đặt | ? | ? | ? | ? | ◐ | ✔ Đã có code |
| T4 Giá linh hoạt | ? | ? | ? | ? | ◐ (thủ công) | ◐ Hạ tầng có, model là stub |
| T5 Tư vấn chọn xe | ? | ? | ? | ? | ◐ (người trả lời) | ◐ Chỉ có UI |
| T6 Thanh toán trực tuyến | ? | ? | ? | ? | ◐ (chuyển khoản) | Dự kiến (giả lập) |
| T7 Hợp đồng điện tử | ? | ? | ? | ? | ✘ | Dự kiến |
| T8 Nhận / trả xe, phí trễ | ? | ? | ? | ? | ◐ (thỏa thuận miệng) | Dự kiến |
| T9 Quản trị, báo cáo | — | — | — | ? | ✘ | ◐ Chỉ có UI |
| T10 Xác minh danh tính | ? | ? | ? | ? | ◐ | ◐ Trường CCCD trong bảng Customer |

#### 2.2.4 Mẫu phân tích từng hệ thống

Mỗi hệ thống trình bày theo cùng một khung (≈ ½ trang/hệ thống):

```
### <Tên hệ thống>
- Mô hình: (sàn P2P / doanh nghiệp / cá nhân)
- Đối tượng: ...
- Luồng đặt xe: bước 1 → bước 2 → ... (kèm ảnh chụp màn hình)
- Cách tính giá: (cố định / theo ngày trong tuần / do chủ xe chỉnh / có gợi ý tự động)
- Điểm mạnh: 2–3 ý
- Điểm hạn chế: 2–3 ý
- Bài học cho đồ án: 1–2 ý cụ thể, gắn với tiêu chí T1–T10
```

#### 2.2.5 Kết luận khảo sát hệ thống tương tự

Khung kết luận (nhóm điều chỉnh theo kết quả thật):

- **Học theo:** luồng đặt xe ít bước, hiển thị lịch trống và tổng giá trước khi xác nhận, hợp đồng điện tử.
- **Khoảng trống đồ án nhắm tới:**
  1. Đơn vị cho thuê nhỏ chưa có công cụ định giá theo mùa / cuối tuần → **AI dự đoán giá** kèm giá niêm yết làm sàn an toàn.
  2. Khách không biết chọn xe nào → **chatbot tư vấn** dựa trên danh mục xe thật.
  3. Trùng lịch do quản lý thủ công → **chống trùng lịch ở tầng CSDL** (khóa dòng xe trong transaction, khoảng ngày nửa mở).
- **Không làm (giải thích lý do):** mô hình sàn P2P, bảo hiểm, giao xe tận nơi — vượt phạm vi 10 tuần / 5 người.

---

### 2.3 Khảo sát người dùng

#### 2.3.1 Nhóm người dùng khảo sát

| Nhóm | Ánh xạ tác nhân hệ thống | Cỡ mẫu mục tiêu | Hình thức |
|---|---|---|---|
| Khách thuê xe (đã từng hoặc có ý định thuê xe tự lái) | Customer | ≥ 50 phiếu | Google Forms |
| Chủ / nhân viên đơn vị cho thuê | Staff, Admin | 3–5 người | Phỏng vấn |

Kênh phát phiếu: nhóm sinh viên, hội nhóm du lịch / thuê xe tự lái trên mạng xã hội, người quen. Ghi rõ số phiếu hợp lệ sau khi lọc (bỏ phiếu chưa từng lái xe và không có ý định thuê).

#### 2.3.2 Bảng hỏi khách thuê xe

**Phần A — Thông tin chung**

1. Độ tuổi: < 22 / 22–30 / 31–40 / > 40
2. Bạn đã từng thuê xe tự lái chưa? Chưa / 1–2 lần / ≥ 3 lần
3. Mục đích thuê thường gặp: du lịch / công việc / về quê / sự kiện / khác

**Phần B — Thói quen thuê xe**

4. Bạn thường tìm xe qua kênh nào? (chọn nhiều) Ứng dụng / website chuyên / Facebook, Zalo / người quen / cửa hàng trực tiếp
5. Thời gian thuê thường: 1 ngày / 2–3 ngày / 4–7 ngày / > 7 ngày
6. Loại xe hay thuê: Sedan / SUV / Hatchback / Minivan (7 chỗ) / Bán tải
7. Mức giá chấp nhận được mỗi ngày: < 600k / 600k–900k / 900k–1,2tr / > 1,2tr

**Phần C — Khó khăn hiện tại** (thang Likert 1 = rất không đồng ý … 5 = rất đồng ý)

8. Khó biết xe còn trống vào ngày mình cần.
9. Giá giữa các nơi chênh nhau nhiều, khó biết giá nào hợp lý.
10. Giá ngày lễ / cuối tuần tăng nhưng không được báo rõ trước.
11. Phải nhắn tin qua lại nhiều lần mới chốt được xe.
12. Không biết nên chọn loại xe nào cho chuyến đi.
13. Thủ tục giấy tờ, đặt cọc khi nhận xe mất thời gian.

**Phần D — Mức độ cần thiết của chức năng** (1 = không cần … 5 = rất cần)

14. Xem lịch trống của từng xe.
15. Biết tổng tiền trước khi đặt.
16. Giá tự điều chỉnh theo mùa / cuối tuần / số ngày thuê (có giá niêm yết để so sánh).
17. Chatbot tư vấn chọn xe theo số người, hành trình, ngân sách.
18. Thanh toán cọc trực tuyến.
19. Hợp đồng điện tử (PDF).
20. Xem lại và hủy đơn của mình trên hệ thống.

**Phần E — Mức tin tưởng AI**

21. Bạn có tin giá do AI đề xuất nếu hệ thống hiển thị kèm giá niêm yết? Có / Tùy mức chênh / Không
22. Bạn có sẵn sàng hỏi chatbot thay vì nhắn tin với nhân viên? Có / Chỉ cho câu hỏi đơn giản / Không
23. Góp ý khác (câu hỏi mở).

#### 2.3.3 Câu hỏi phỏng vấn đơn vị cho thuê

1. Đơn vị hiện quản lý bao nhiêu xe? Quản lý lịch xe bằng công cụ gì?
2. Đã từng gặp trùng lịch / đặt chồng đơn chưa? Xử lý ra sao?
3. Giá thuê được quyết định thế nào? Có thay đổi theo mùa, cuối tuần, số ngày thuê không? Ai quyết định?
4. Các bước từ lúc khách hỏi đến lúc giao xe? Bước nào mất thời gian nhất?
5. Quy định đặt cọc, trả xe trễ, hư hỏng xe hiện nay?
6. Có lập hợp đồng không? Giấy hay điện tử?
7. Cần những số liệu báo cáo nào (doanh thu theo tháng, theo xe, tỷ lệ xe được thuê…)?
8. Có sẵn sàng để hệ thống đề xuất giá nếu vẫn được tự sửa giá (OverridePrice)?

#### 2.3.4 Kết quả khảo sát khách thuê xe

> ⚠ **SỐ LIỆU MINH HỌA.** Toàn bộ số liệu trong mục 2.3.4, 2.3.5 do nhóm soạn để minh họa cách trình bày, **chưa phải dữ liệu thu thập thật**. Trước khi nộp phải thay bằng kết quả xuất từ Google Forms và biên bản phỏng vấn thật (Phụ lục B, D).

**Bảng 2.1 — Thông tin mẫu khảo sát**

| Chỉ tiêu | Giá trị |
|---|---|
| Tổng số phiếu thu về | 68 |
| Số phiếu hợp lệ | 60 (loại 8 phiếu: chưa có bằng lái và không có ý định thuê) |
| Thời gian thu thập | 12/10/2026 – 19/10/2026 |
| Số người được phỏng vấn | 4 |

Phần trăm dưới đây tính trên 60 phiếu hợp lệ. Câu chọn nhiều đáp án có tổng phần trăm lớn hơn 100%.

**Phần A — Thông tin chung**

| Độ tuổi (câu 1) | Số phiếu | Tỷ lệ |
|---|---|---|
| Dưới 22 | 18 | 30,0% |
| 22–30 | 27 | 45,0% |
| 31–40 | 11 | 18,3% |
| Trên 40 | 4 | 6,7% |

| Kinh nghiệm thuê xe tự lái (câu 2) | Số phiếu | Tỷ lệ |
|---|---|---|
| Chưa thuê, có ý định thuê | 14 | 23,3% |
| 1–2 lần | 29 | 48,3% |
| Từ 3 lần trở lên | 17 | 28,3% |

| Mục đích thuê (câu 3, chọn nhiều) | Số phiếu | Tỷ lệ |
|---|---|---|
| Du lịch | 46 | 76,7% |
| Về quê | 21 | 35,0% |
| Công việc | 14 | 23,3% |
| Sự kiện (cưới, hội nghị…) | 9 | 15,0% |
| Khác | 3 | 5,0% |

**Nhận xét:** người trả lời chủ yếu 22–30 tuổi (45%), đa số đã từng thuê xe (76,7%) nên phản hồi về khó khăn có cơ sở từ trải nghiệm thật. Du lịch là mục đích chính, phù hợp giả định giá thay đổi theo mùa và cuối tuần.

**Phần B — Thói quen thuê xe**

| Kênh tìm xe (câu 4, chọn nhiều) | Số phiếu | Tỷ lệ |
|---|---|---|
| Facebook, Zalo | 38 | 63,3% |
| Ứng dụng / website chuyên thuê xe | 31 | 51,7% |
| Người quen giới thiệu | 22 | 36,7% |
| Đến cửa hàng trực tiếp | 10 | 16,7% |

| Thời gian thuê thường gặp (câu 5) | Số phiếu | Tỷ lệ |
|---|---|---|
| 1 ngày | 12 | 20,0% |
| 2–3 ngày | 31 | 51,7% |
| 4–7 ngày | 13 | 21,7% |
| Trên 7 ngày | 4 | 6,7% |

| Loại xe hay thuê (câu 6) | Số phiếu | Tỷ lệ |
|---|---|---|
| Minivan 7 chỗ | 19 | 31,7% |
| Sedan | 17 | 28,3% |
| SUV | 13 | 21,7% |
| Hatchback | 8 | 13,3% |
| Bán tải | 3 | 5,0% |

| Mức giá chấp nhận / ngày (câu 7) | Số phiếu | Tỷ lệ |
|---|---|---|
| Dưới 600.000đ | 15 | 25,0% |
| 600.000đ – 900.000đ | 28 | 46,7% |
| 900.000đ – 1.200.000đ | 13 | 21,7% |
| Trên 1.200.000đ | 4 | 6,7% |

**Nhận xét:**

- Facebook / Zalo vẫn là kênh phổ biến nhất (63,3%) — đúng nhóm cửa hàng nhỏ mà đồ án nhắm tới.
- Thuê 2–3 ngày chiếm 51,7%, thường rơi vào cuối tuần → đặc trưng "cuối tuần" và "số ngày thuê" trong mô hình giá là hợp lý.
- 93,3% người trả lời chấp nhận mức dưới 1.200.000đ/ngày, khớp với khoảng chặn giá **[400.000đ, 1.500.000đ]** trong `PricingCalculator`.
- Minivan 7 chỗ và Sedan được thuê nhiều nhất → ưu tiên hai loại này khi tạo dữ liệu mẫu và dataset huấn luyện.

**Phần C — Khó khăn hiện tại (câu 8–13)**

**Bảng 2.2 — Mức độ khó khăn**, thang 1–5, sắp xếp giảm dần theo điểm trung bình.

| Khó khăn | Điểm TB | Số phiếu đồng ý (4–5) | % đồng ý |
|---|---|---|---|
| Khó biết xe còn trống vào ngày cần | 4,12 | 47 | 78,3% |
| Phải nhắn tin qua lại nhiều lần mới chốt xe | 4,05 | 45 | 75,0% |
| Giá lễ / cuối tuần tăng nhưng không báo rõ trước | 3,97 | 43 | 71,7% |
| Giá giữa các nơi chênh nhiều, khó biết giá hợp lý | 3,85 | 41 | 68,3% |
| Thủ tục giấy tờ, đặt cọc mất thời gian | 3,62 | 35 | 58,3% |
| Không biết nên chọn loại xe nào | 3,18 | 23 | 38,3% |

```mermaid
xychart-beta horizontal
    title "Hình 2.1 — Điểm khó khăn trung bình (1–5) — số liệu minh họa"
    x-axis ["Không biết chọn xe", "Thủ tục, đặt cọc", "Giá chênh lệch", "Giá lễ không rõ", "Nhắn tin nhiều lần", "Khó biết xe trống"]
    y-axis "Điểm TB" 1 --> 5
    bar [3.18, 3.62, 3.85, 3.97, 4.05, 4.12]
```

**Nhận xét:** ba khó khăn lớn nhất đều liên quan đến **thông tin lịch trống và giá không minh bạch**. "Không biết chọn xe" có điểm thấp nhất (3,18) — người dùng có kinh nghiệm thường đã biết mình cần xe gì, nên chatbot tư vấn hữu ích chủ yếu cho nhóm chưa từng thuê.

**Phần D — Mức độ cần thiết của chức năng (câu 14–20)**

**Bảng 2.3 — Mức độ cần thiết**, sắp xếp giảm dần → dùng làm thứ tự ưu tiên backlog.

| Xếp hạng | Chức năng | Điểm TB | Use case | Trạng thái hiện tại |
|---|---|---|---|---|
| 1 | Biết tổng tiền trước khi đặt | 4,58 | UC04 | Đã có code |
| 2 | Xem lịch trống của từng xe | 4,47 | UC05 | Đã có code |
| 3 | Xem / hủy đơn của mình | 4,22 | UC07, UC08 | Đã có code |
| 4 | Thanh toán cọc trực tuyến | 3,93 | UC18 | Dự kiến |
| 5 | Hợp đồng điện tử PDF | 3,75 | 3.4 | Dự kiến |
| 6 | Giá tự điều chỉnh theo mùa / cuối tuần / số ngày (AI) | 3,68 | UC04, 5.1 | Một phần |
| 7 | Chatbot tư vấn chọn xe | 3,27 | UC21 | Một phần (chỉ UI) |

```mermaid
xychart-beta horizontal
    title "Hình 2.2 — Mức độ cần thiết của chức năng (1–5) — số liệu minh họa"
    x-axis ["Chatbot", "Giá AI", "Hợp đồng PDF", "Cọc online", "Xem/hủy đơn", "Lịch trống", "Tổng tiền"]
    y-axis "Điểm TB" 1 --> 5
    bar [3.27, 3.68, 3.75, 3.93, 4.22, 4.47, 4.58]
```

**Nhận xét:** ba chức năng xếp đầu đều **đã có code** — nhóm đã ưu tiên đúng phần lõi. Hai chức năng AI xếp cuối nhưng vẫn trên mức trung lập (> 3), cho thấy người dùng quan tâm nhưng xem là tính năng cộng thêm, không thay thế được lịch trống và giá rõ ràng.

**Phần E — Mức tin tưởng AI (câu 21–22)**

| Tin giá AI nếu hiển thị kèm giá niêm yết (câu 21) | Số phiếu | Tỷ lệ |
|---|---|---|
| Có | 19 | 31,7% |
| Tùy mức chênh so với giá niêm yết | 33 | 55,0% |
| Không | 8 | 13,3% |

| Sẵn sàng hỏi chatbot thay vì nhắn tin nhân viên (câu 22) | Số phiếu | Tỷ lệ |
|---|---|---|
| Có | 14 | 23,3% |
| Chỉ cho câu hỏi đơn giản | 35 | 58,3% |
| Không | 11 | 18,3% |

**Nhận xét:**

- 86,7% chấp nhận giá AI (có điều kiện hoặc hoàn toàn) **khi có giá niêm yết để so sánh** → giao diện cần hiển thị song song giá AI và `BasePricePerDay`; mức chênh được chặn bởi khoảng [400.000đ, 1.500.000đ] và nhân viên có thể ghi đè bằng `OverridePrice`.
- 58,3% chỉ dùng chatbot cho câu hỏi đơn giản → chatbot tập trung vào gợi ý xe theo số người / ngân sách / hành trình, không xử lý khiếu nại hay thanh toán (đúng phạm vi ở mục 5.2).

**Câu 23 — Góp ý mở** (gom nhóm từ 21 góp ý):

| Chủ đề | Số lượt nhắc |
|---|---|
| Muốn xem ảnh thật của xe, không phải ảnh mẫu | 7 |
| Muốn biết rõ chính sách hủy và hoàn cọc | 6 |
| Muốn lọc xe theo hộp số (số sàn / số tự động) | 5 |
| Lo ngại phí phát sinh khi trả xe (trễ giờ, vệ sinh, xăng) | 3 |

#### 2.3.5 Kết quả phỏng vấn đơn vị cho thuê

**Bảng 2.4 — Người được phỏng vấn** (ẩn danh)

| Mã | Vai trò | Quy mô | Hình thức |
|---|---|---|---|
| PV1 | Chủ cửa hàng | 6 xe | Gặp trực tiếp |
| PV2 | Chủ cửa hàng | 12 xe | Gọi điện |
| PV3 | Nhân viên điều phối | 12 xe (cùng đơn vị PV2) | Gọi điện |
| PV4 | Quản lý | khoảng 25 xe | Gặp trực tiếp |

**Bảng 2.5 — Tổng hợp câu trả lời**

| Chủ đề | Tổng hợp | Số người đồng thuận |
|---|---|---|
| Quản lý lịch xe | Google Sheets / Excel kết hợp nhóm Zalo; PV4 dùng phần mềm quản lý chung nhưng không có trang đặt xe cho khách | 3/4 dùng bảng tính |
| Trùng lịch | Từng nhận 2 khách cho cùng một xe, phải đổi xe khác hoặc hoàn cọc | 3/4 |
| Cách định giá | Giá niêm yết cố định theo loại xe; tăng 20–40% dịp lễ, Tết; giảm khi thuê dài ngày; quyết định theo kinh nghiệm | 4/4 |
| Bước tốn thời gian nhất | Trả lời tin nhắn hỏi xe trống và báo giá | 3/4 |
| Đặt cọc | Cọc trước 30% hoặc số tiền cố định; khi nhận xe giữ giấy tờ hoặc tài sản đảm bảo | 4/4 |
| Trả xe trễ | Tính theo giờ nếu trễ ít, quá vài giờ tính thêm một ngày | 4/4 |
| Hợp đồng | Hợp đồng giấy, điền tay | 4/4 |
| Báo cáo cần có | Doanh thu theo tháng, doanh thu theo xe, số ngày xe nằm bãi | 4/4 |
| Chấp nhận giá đề xuất từ hệ thống | Đồng ý nếu chỉ là gợi ý và vẫn được tự sửa giá | 4/4 |

**Nhận xét:** phía quản lý xác nhận các vấn đề phía khách (trùng lịch, mất thời gian báo giá). Yêu cầu "vẫn được tự sửa giá" (4/4) củng cố thiết kế `OverridePrice` ưu tiên cao nhất trong công thức `COALESCE(OverridePrice, PredictedPrice, BasePricePerDay)`. Cách tính phí trễ trong thực tế linh hoạt hơn công thức `lateFee = lateDays × finalPricePerDay` hiện tại → ghi nhận là hạn chế, có thể bổ sung tính theo giờ.

---

### 2.4 Tổng hợp kết quả khảo sát → yêu cầu hệ thống

Bảng truy vết: mỗi yêu cầu chỉ ra được nguồn khảo sát (số liệu minh họa theo mục 2.3.4, 2.3.5).

| Mã YC | Yêu cầu | Nguồn | Bằng chứng | Use case | Trạng thái |
|---|---|---|---|---|---|
| YC01 | Hiển thị lịch đã đặt của từng xe | T2, câu 8, 14, PV câu 2 | Khó khăn #1 (4,12; 78,3%); cần thiết #2 (4,47) | UC05 | Đã có code |
| YC02 | Báo tổng giá trước khi đặt | T3, câu 10, 15 | Cần thiết #1 (4,58); giá lễ không rõ 71,7% | UC04 | Đã có code |
| YC03 | Chống đặt trùng lịch | PV câu 2 | 3/4 đơn vị từng bị trùng lịch | UC06 | Đã có code |
| YC04 | Giá đề xuất theo mùa / cuối tuần / số ngày, có giá niêm yết làm sàn | T4, câu 9, 16, 21, PV câu 3 | 86,7% chấp nhận giá AI khi có giá niêm yết; 4/4 đơn vị tăng giá dịp lễ | UC04 | Một phần (model stub) |
| YC05 | Nhân viên được ghi đè giá AI | PV câu 8 | 4/4 chỉ đồng ý nếu được tự sửa giá | `OverridePrice` | Đã có cột dữ liệu |
| YC06 | Chatbot tư vấn chọn xe | T5, câu 12, 17, 22 | Cần thiết 3,27; 58,3% chỉ dùng cho câu hỏi đơn giản | UC21 | Một phần (chỉ UI) |
| YC07 | Thanh toán cọc, nhiều lần thanh toán / đơn | T6, câu 13, 18, PV câu 5 | Cần thiết #4 (3,93); 4/4 đơn vị thu cọc | UC18 | Dự kiến |
| YC08 | Hợp đồng điện tử PDF | T7, câu 19, PV câu 6 | Cần thiết 3,75; 4/4 đơn vị đang dùng hợp đồng giấy | 3.4 | Dự kiến |
| YC09 | Ghi nhận trả xe, tính phí trễ | T8, câu 23, PV câu 5 | 4/4 đơn vị tính phí trễ; 3 góp ý lo phí phát sinh | UC20 | Dự kiến |
| YC10 | Báo cáo doanh thu, tỷ lệ sử dụng xe | T9, PV câu 7 | 4/4 đơn vị cần báo cáo theo tháng và theo xe | UC22 | Dự kiến |
| YC11 | Lọc xe theo hộp số; công khai chính sách hủy, hoàn cọc | Câu 23 | 5 và 6 lượt góp ý | 6.1, UC08 | Dự kiến (bổ sung từ khảo sát) |

**Kết luận chương** (theo số liệu minh họa): khó khăn lớn nhất của người thuê xe là không biết xe còn trống và phải nhắn tin nhiều lần mới có giá (≥ 75% đồng ý). Chức năng được đánh giá cần nhất là biết tổng tiền trước khi đặt và xem lịch trống — cả hai đã có code. Người dùng chấp nhận giá do AI đề xuất nếu được so với giá niêm yết (86,7%), và đơn vị cho thuê chỉ chấp nhận khi vẫn được tự sửa giá. Vì vậy thứ tự ưu tiên tiếp theo là: thanh toán và trả xe (UC18–UC20), sau đó mô hình giá AI hiển thị kèm giá niêm yết, chatbot đặt sau cùng.

---

## Chương 3 — Phân tích yêu cầu

### 3.1 Tác nhân

| Tác nhân | Vai trò hệ thống |
|---|---|
| Người truy cập | Chưa đăng nhập; xem danh mục, chi tiết xe |
| Khách hàng | Customer — đặt xe, xem và hủy đơn của mình |
| Nhân sự quản lý | Staff / Admin — quản lý xe, ảnh, toàn bộ đơn thuê |
| Dịch vụ AI định giá | FastAPI, nằm trong ranh giới hệ thống |
| Gemini | Dịch vụ ngoài, dự kiến (UC21) |

### 3.2 Sơ đồ phân rã chức năng

```mermaid
mindmap
  root((Hệ thống cho<br/>thuê xe))
    1. Quản lý người dùng
      1.1 Đăng ký / Đăng nhập
      1.2 Phân quyền
    2. Quản lý xe
      2.1 CRUD xe
      2.2 Tải ảnh xe
      2.3 Trạng thái xe
    3. Đặt xe và Hợp đồng
      3.1 Tạo booking
      3.2 Kiểm tra trùng lịch
      3.3 Xác nhận / Hủy
      3.4 Xuất hợp đồng PDF
    4. Cho thuê và Trả xe
      4.1 Thanh toán
      4.2 Ghi nhận trả xe
      4.3 Tính phí trả chậm
    5. AI
      5.1 Dự đoán giá thuê
      5.2 Chatbot tư vấn
    6. Hệ thống
      6.1 Danh mục / tìm kiếm
      6.2 Báo cáo doanh thu
```

### 3.3 Danh mục use case

| Mã | Tên use case | Tác nhân | Trạng thái |
|---|---|---|---|
| UC01 | Đăng ký tài khoản | Người truy cập | Đã có code |
| UC02 | Đăng nhập | Người truy cập | Đã có code |
| UC03 | Cập nhật hồ sơ | Người dùng đã đăng nhập | Một phần (có API, chưa UI) |
| UC04 | Xem giá thuê dự kiến | Người dùng đã đăng nhập | Đã có code (model AI stub) |
| UC05 | Xem lịch xe đã được đặt | Người dùng đã đăng nhập | Đã có code |
| UC06 | Đặt xe | Người dùng đã đăng nhập | Đã có code |
| UC07 | Xem đơn thuê của mình | Người dùng đã đăng nhập | Đã có code |
| UC08 | Hủy đơn thuê của mình | Người dùng đã đăng nhập | Đã có code |
| UC09–UC11 | Thêm / sửa / xóa xe | Nhân sự quản lý | Đã có code |
| UC12 | Tải ảnh xe lên (WebP, MinIO) | Nhân sự quản lý | Đã có code |
| UC13 | Đặt ảnh đại diện | Nhân sự quản lý | Một phần (có API, chưa UI) |
| UC14 | Xóa ảnh xe | Nhân sự quản lý | Đã có code |
| UC15 | Tra cứu đơn thuê toàn hệ thống | Nhân sự quản lý | Đã có code |
| UC16 | Xác nhận đơn thuê | Nhân sự quản lý | Đã có code |
| UC17 | Hủy đơn thuê theo quyền quản lý | Nhân sự quản lý | Đã có code |
| UC18 | Thanh toán cọc và phần còn lại | Khách hàng, Nhân sự | Dự kiến |
| UC19 | Nhận xe (giao xe) | Nhân sự quản lý | Dự kiến |
| UC20 | Trả xe và tính phí | Nhân sự quản lý | Dự kiến (chỉ có UI) |
| UC21 | Chatbot tư vấn | Khách hàng, Gemini | Dự kiến (chỉ có UI) |
| UC22 | Báo cáo doanh thu | Admin | Dự kiến (chỉ có UI) |

### 3.4 Đặc tả use case

Đặc tả chi tiết UC01–UC17 và rút gọn UC18–UC22: xem báo cáo tiến độ (mục 4.4, 4.5).

### 3.5 Yêu cầu phi chức năng

- Gọi AI: timeout 2 giây, retry 2 lần, fallback giá niêm yết; lưu `CorrelationId` để truy vết.
- Bảo mật: JWT cho mọi endpoint trừ `/api/auth/*` và tra cứu xe công khai; mật khẩu băm BCrypt.
- Ảnh xe: chỉ nhận WebP ≤ 5 MB, kiểm tra extension, MIME và magic bytes.
- Không lưu bí mật trong mã nguồn (`.env`, GitHub Secrets).

---

## Chương 4 — Thiết kế hệ thống

### 4.1 Kiến trúc

| Tầng | Lựa chọn |
|---|---|
| Tổ chức mã nguồn | Clean Architecture (Domain / Application / Infrastructure / API / Tests) |
| Kiến trúc hệ thống | Client-Server; backend là Modular Monolith (Cars / Bookings / Customers) |
| Tích hợp .NET ↔ AI | Request-Response HTTP đồng bộ, không dùng message queue |

```mermaid
flowchart LR
    FE[React + Vite :3000] -->|HTTP JSON + JWT| API[.NET 10 API :5001]
    API -->|EF Core| DB[(SQL Server :1433)]
    API -->|Upload / URL ảnh| MinIO[(MinIO :9000)]
    API -->|HTTP timeout 2s retry 2| AI[FastAPI :5002]
    AI -->|/predict-price| ML[XGBoost / RF]
    AI -->|/chat| Gemini[Gemini API]
```

Lý do lựa chọn: xem [decisions.md](decisions.md) (ADR-001 → ADR-006).

### 4.2 Thiết kế hành vi

Sơ đồ tuần tự cho: tài khoản (UC01, UC02), xe và ảnh (UC12–UC14), đặt xe và định giá (UC04, UC06), xác nhận / hủy (UC08, UC16, UC17).

### 4.3 Thiết kế cơ sở dữ liệu

6 bảng: `Customer`, `Car`, `CarImage`, `Booking`, `Payment`, `ReturnRecord` — xem [erd.dbml](erd.dbml).

Quan hệ chính: Customer 1–N Booking · Car 1–N Booking · Car 1–N CarImage · Booking 1–N Payment · Booking 1–1 ReturnRecord.

### 4.4 Quy tắc giá

```
FinalPricePerDay = COALESCE(OverridePrice, PredictedPrice, Car.BasePricePerDay)
Giới hạn [400.000đ, 1.500.000đ] / ngày
```

### 4.5 Thiết kế API

Xem [api-contract.md](api-contract.md).

---

## Chương 5 — Mô hình AI

### 5.1 Hiện trạng

- FastAPI có 3 endpoint `/health`, `/predict-price`, `/chat`; `/predict-price` và `/chat` đang là stub.
- Client .NET (`AiPricingClient`) đã có timeout, retry, fallback, correlation id và test.
- Chưa có dataset, script huấn luyện, file mô hình; chưa có số liệu độ chính xác.

### 5.2 Dự kiến

- **Định giá:** hồi quy giá/ngày bằng Random Forest hoặc XGBoost. Đặc trưng: loại xe, số chỗ, tuổi xe, giá gốc, số ngày thuê, ngày bắt đầu (mùa, cuối tuần). Đánh giá MAE, RMSE so với mốc giá gốc.
- **Chatbot:** Gemini, ngữ cảnh lấy từ danh mục xe qua proxy `.NET /api/ai/chat`; chatbot không tự tạo booking hay thanh toán.
- Liên hệ khảo sát: dùng kết quả câu 7, 16, 21 (Chương 2) để chọn khoảng giá hợp lý và cách hiển thị giá AI cạnh giá niêm yết.

---

## Chương 6 — Triển khai và kiểm thử

### 6.1 Triển khai

- Docker Compose: `db`, `minio`, `createbuckets`, `api`, `ai`, `frontend`.
- CI: GitHub Actions `ci.yml` — build và test trên Pull Request.
- Quy trình Git: `feature/*` từ `develop` → PR → 1 approval → squash merge.

### 6.2 Kiểm thử

- xUnit trong `tests/CarRental.Tests`: `PricingCalculatorTests`, test client AI (retry, correlation), test tích hợp đặt xe (2 request đồng thời chỉ 1 thành công), test hủy đơn, quyền sở hữu đơn.
- Chưa có test cho Auth, CRUD xe, `WebpValidator`, frontend.

### 6.3 Minh chứng chạy thực tế

Ảnh chụp giao diện, MinIO console, log Docker Compose, kết quả CI — [Cần bổ sung].

---

## Chương 7 — Kết luận và hướng phát triển

### 7.1 Kết quả đạt được

Đối chiếu với bảng yêu cầu YC01–YC10 (mục 2.4): yêu cầu nào đã đáp ứng, yêu cầu nào một phần, yêu cầu nào chưa.

### 7.2 Hạn chế

- Model AI chưa huấn luyện; dữ liệu .NET gửi 6 trường nhưng FastAPI chỉ nhận 4.
- Thanh toán, nhận / trả xe, hợp đồng PDF, báo cáo chưa có API.
- `WebpValidationException` chưa được ánh xạ sang mã 400.

### 7.3 Hướng phát triển

- Hoàn thiện UC18–UC22.
- Huấn luyện và đánh giá mô hình giá; tích hợp Gemini.
- Mở rộng theo khoảng trống từ khảo sát: giao xe tận nơi, xác minh GPLX, ứng dụng di động.

---

## Phụ lục

- A. Bảng hỏi khảo sát đầy đủ (link Google Forms, ảnh chụp).
- B. Biên bản phỏng vấn đơn vị cho thuê.
- C. Ảnh chụp màn hình các hệ thống tương tự (ghi ngày truy cập).
- D. Dữ liệu thô khảo sát (file CSV xuất từ Google Forms).
