"""Regenerate the self-contained notebook after changing training/features/rules."""
import json
from pathlib import Path

ROOT = Path(__file__).parent
SOURCES = ("pricing_features.py", "pricing_rules.py", "model_bundle.py", "train_model.py", "training_pipeline.py")


def build():
    cells = []
    def markdown(text):
        cells.append({"cell_type": "markdown", "metadata": {}, "source": text.splitlines(True)})
    def code(text):
        cells.append({"cell_type": "code", "metadata": {}, "execution_count": None,
                      "outputs": [], "source": text.splitlines(True)})
    markdown("# Car Rental AI — huấn luyện Gradient Boosting\n\n"
             "Import notebook vào Kaggle, bật **Internet**, chọn **Accelerator: None**, rồi Run All. "
             "Không cần GPU/FP16. Dùng Python 3.11 hoặc 3.12. Không cần tải dataset hoặc repo.\n\n"
             "Nhóm huấn luyện từ đầu bằng scikit-learn, không phải fine-tuning. "
             "30.000 mẫu được sinh từ luật giá + nhiễu; kết quả không chứng minh độ chính xác giá thị trường.")
    markdown("## 1. Môi trường riêng\nCài đúng phiên bản như dịch vụ để ZIP nạp được trên máy local/VPS; không thay thư viện của kernel Kaggle.")
    code('''from pathlib import Path
import os, subprocess, sys, venv
WORK = Path("/kaggle/working") if Path("/kaggle/working").exists() else Path.cwd() / "kaggle-run"
WORK.mkdir(parents=True, exist_ok=True)
ENV = WORK / "training-env"
venv.EnvBuilder(with_pip=True).create(ENV)
PYTHON = ENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
subprocess.run([str(PYTHON), "-m", "pip", "install", "scikit-learn==1.5.2", "numpy==2.1.3",
                "joblib==1.4.2", "scipy==1.14.1", "psutil==6.1.1"], check=True)
''')
    markdown("## 2. Mã nguồn của dự án\nCell này chứa sẵn bộ sinh dữ liệu, đặc trưng và huấn luyện. "
             "Giá dự đoán = giá niêm yết × hệ số mô hình học được. Không cần API key.")
    sources = {name: (ROOT / name).read_text(encoding="utf-8") for name in SOURCES}
    code("SOURCES = " + repr(sources) + '\nSOURCE_DIR = WORK / "source"\nSOURCE_DIR.mkdir(exist_ok=True)\n'
         'for name, content in SOURCES.items():\n    (SOURCE_DIR / name).write_text(content, encoding="utf-8")\n')
    markdown("## 3. Huấn luyện và đánh giá\n"
             "Chia 70% train, 15% validation, 15% test. Chọn cấu hình Gradient Boosting bằng MAE tiền trên validation. "
             "So sánh RF và giá niêm yết trên test sau khi chọn; không chọn lại bằng test. "
             "Notebook chỉ xuất ứng viên; script nhập ZIP sẽ kiểm tra với mô hình đang dùng.")
    code('''OUTPUT = WORK / "price-model-output"
subprocess.run([str(PYTHON), str(SOURCE_DIR / "train_model.py"), "--output-dir", str(OUTPUT), "--samples", "30000"], check=True)
''')
    markdown("## 4. Đọc kết quả và tải ZIP\nMAE/RMSE càng thấp càng tốt; R² không phải xác suất dự đoán đúng. "
             "RAM là RSS tiến trình huấn luyện tại thời điểm đo, không phải RAM cả website. "
             "Tải ZIP qua liên kết dưới hoặc mục Output. Giữ nguyên ZIP, không sửa metadata.")
    code('''import json
from IPython.display import display, FileLink
report = json.loads((OUTPUT / "evaluation.json").read_text(encoding="utf-8"))
print(json.dumps(report, ensure_ascii=False, indent=2))
display(FileLink(str(OUTPUT / "car-rental-price-model.zip")))
''')
    markdown("## 5. Nạp về dự án\n"
             "Chỉ nạp ZIP do chính bạn tạo. Tại gốc repo, dùng Python của môi trường AI:\n\n"
             "```powershell\nai-service/.venv/Scripts/python.exe ai-service/import_price_model.py <duong-dan-ZIP>\n```\n"
             "Nếu ứng viên kém hơn, bản cũ được giữ lại. Nếu thành công, khởi động lại AI; với Docker, build lại service ai. "
             "Xem docs/ai-training.md để hoàn tác và kiểm tra /health, /model-info.")
    notebook = {"cells": cells, "metadata": {"kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"},
                "language_info": {"name": "python", "version": "3.11"}}, "nbformat": 4, "nbformat_minor": 5}
    for index, cell in enumerate(cells):
        cell["id"] = f"car-rental-{index}"
    target = ROOT / "notebooks" / "train_price_kaggle.ipynb"
    target.parent.mkdir(exist_ok=True)
    target.write_text(json.dumps(notebook, ensure_ascii=False, indent=1), encoding="utf-8")
    return target


if __name__ == "__main__":
    print(build())
