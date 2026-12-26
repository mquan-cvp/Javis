# Tổng Hợp Dự Án Javis Vision Board — Những Gì Đã Làm & Hiện Có

> **Cập nhật:** 24/12/2026  
> **Thư mục dự án cục bộ:** `D:\Javis\` *(tách biệt hoàn toàn khỏi `D:\EdTech` và không chỉnh sửa / đẩy code lên GitHub `dinhmanhcvp/EdTech`)*  
> **Lưu ý bảo mật:** Tài liệu này không chứa API key hay thông tin bí mật cá nhân.

---

## 1. Tóm tắt ngắn gọn
Hệ thống **Javis** đã được xây dựng thành một luồng hoạt động trọn vẹn từ **viết tay trên bảng trắng mô phỏng (M1)** → **đồng bộ thời gian thực qua WebSocket** → **phát hiện cử chỉ khoanh tròn (M2–M3)** → **nhận diện chữ viết tay tiếng Việt & công thức STEM bằng AI cục bộ + Gemini Vision (M4)** → **lọc tính phù hợp sư phạm & đối khớp mô hình (M5–M6)** → **tự động mở mô hình trực quan trên Bảng thông minh Javis (M7)**.

Vì chưa có khung hồng ngoại (IR Frame) vật lý, hệ thống hiện dùng **trang web Bảng trắng tối giản** (`D:\Javis\whiteboard\index.html`) làm đầu vào mô phỏng khung hồng ngoại để kiểm chứng toàn bộ phần mềm trước.

---

## 2. Những gì đã làm được (theo từng phần)

### A. Tách dự án & đổi thương hiệu độc lập
* Sao chép toàn bộ nền tảng thành dự án riêng **`D:\Javis\javis-monorepo`** (không gắn `.git` gốc).
* Đổi toàn bộ định danh từ `Socratic` sang **`Javis`** cục bộ.
* Chuyển toàn bộ bảng trắng mô phỏng sang ổ D tại **`D:\Javis\whiteboard\index.html`**.
* Cài đặt đầy đủ `node_modules` (`npm install` — 362 gói) và kiểm tra TypeScript `tsc --noEmit` đạt **0 lỗi**.

### B. Bảng trắng mô phỏng khung hồng ngoại (M1) — `D:\Javis\whiteboard\index.html`
* Giao diện tối giản, tập trung đúng nhu cầu mô phỏng bảng thật:
  * **Bút viết** mượt theo nét chạm/chuột/bút cảm ứng (có hỗ trợ lực nhấn `pressure` và gắn mốc thời gian `t` theo ms cho từng điểm).
  * **4 chức năng xóa riêng biệt** (đồng bộ 2 chiều sang Javis):
    1. **Tẩy nhỏ** (`14px`) — có vòng tròn preview kích thước đầu tẩy.
    2. **Tẩy to** (`52px`) — xóa nhanh vùng rộng, có vòng tròn preview lớn.
    3. **Xóa vùng** — kéo khung chữ nhật nét đứt để xóa mọi nét nằm trong vùng chọn.
    4. **Xóa hết** — 1 chạm xóa sạch toàn bộ bảng trắng, nét chữ và mô hình đang mở trên Javis.
  * **Chấm trạng thái kết nối:** Xanh lá = đã nối WebSocket tới Javis; nháy xanh lam = Javis đã nhận cử chỉ khoanh tròn (`gesture_ack`).
* Hỗ trợ **chạy đa máy trong cùng mạng Wi-Fi/LAN**: copy mỗi file `index.html` sang máy khác, file đã trỏ sẵn về `ws://192.168.1.15:8000` (hoặc truyền `?server=ws://<IP>:8000` / `?server=wss://...` qua tunnel).

### C. Lõi Pipeline AI & Cử chỉ M2 → M6 — `D:\Javis\javis-monorepo\services\ai-engine\javis_pipeline\`
| Module | Tệp | Chức năng đã hoàn thiện |
|---|---|---|
| **Data Contracts** | `schemas.py` | Schema đóng băng M1→M7, gắn `trace_id`, `roi_image_base64`, `latency_breakdown_ms`. |
| **M2 (Cử chỉ)** | `m2_gesture.py` | Lọc nhiễu **One Euro Filter** + rút gọn nét **RDP** + nhận diện vòng khoanh tròn/bán khép kín. Tự loại bỏ chữ `O`/`0` nhỏ, số `8`, nét gạch chân, vệt tẩy. |
| **M3 (Tách ROI)** | `m3_extract.py` | Hỗ trợ biến đổi **Homography** (mặc định Identity) + tách vector nét bên trong vùng khoanh + nhận diện vùng trống (`is_empty_region`). |
| **M4 (Phân loại)** | `m4_classify.py` | Phân loại **10 nhóm nội dung** STEM/văn bản + khử nhập nhằng ký hiệu liên môn (`P = U·I` Vật lý vs `P(x)` Toán vs `P + O2` Hóa) bằng regex ranh giới từ. |
| **M5-1 (Sư phạm)** | `m5_suitability.py` | Đánh giá độ phù hợp trực quan hóa (`SUITABLE`, `BORDERLINE`, `NOT_SUITABLE`, `UNCERTAIN`). Chặn văn bản hành chính (`Bài tập về nhà`), phép tính đơn giản (`2 + 3 = 5`, `2x + 4 = 0`). |
| **M5-2 (Đối khớp)** | `m5_matching.py` | **20 mô hình STEM MVP** (Toán, Lý, Hóa, Sinh) + **8 mô hình tương tác lõi mở rộng** (`PHYS_PROJECTILE`, `PHYS_PENDULUM`, `PHYS_INCLINED`, `PHYS_RLC_PHASOR`, `PHYS_RIPPLE_TANK`, `BIO_PHOTOSYNTHESIS`, `CHEM_BALANCE_SCALE`, `CHEM_EQUILIBRIUM_TITRATION`) + tìm kiếm mở rộng trong **225 preset** (`data/preset_catalog.json`) + kiểm tra tương đương đại số **SymPy** (`F = ma` ↔ `a = F/m`) + trích hệ số hàm số (`y = 2x^2 - 3x + 1` → `a=2, b=-3, c=1`). |
| **M6 (Quyết định FSM)** | `m6_decision.py` | Máy trạng thái hữu hạn 4 hành động (`SHOW_BADGE`, `NO_SUGGESTION`, `WAIT_FOR_MORE_INFORMATION`, `CANCEL_SUGGESTION`), cooldown 25s sau bỏ qua, chống lặp nhanh (<0.8s), tự hủy khi xóa vùng ROI. |
| **Điều phối & OCR** | `pipeline.py` | Kết nối **Gemini Vision OCR** (`gemini-3.1-flash-lite` qua `routers/recognize_ink.py`) chạy nền trên luồng riêng (`asyncio.to_thread`) để đọc chữ viết tay tiếng Việt khi bộ đọc toán cục bộ không đủ tự tin. |

### D. WebSocket & REST API đã mở
* `WS /ws/whiteboard-sync?role=writer|board&channel=default` (`routers/whiteboard_sync_ws.py`)
  * Đồng bộ các sự kiện: `stroke_start`, `stroke_move`, `stroke_end`, `erase`, `erase_region`, `clear_board`.
  * Tự chạy M2 + M3 ngay khi `stroke_end` và phát `gesture_detected` sang Javis / `gesture_ack` về bảng trắng.
  * Tự hủy gợi ý (`m6_decision: CANCEL_SUGGESTION`) khi giáo viên xóa vùng đang gợi ý.
* `POST /api/v1/javis/pipeline/evaluate` — Đánh giá vùng khoanh (tự fallback Gemini Vision nếu cần) → M4 → M5 → M6.
* `POST /api/v1/javis/pipeline/feedback` — Ghi nhận phản hồi tương tác (`CONFIRMED`, `DISMISSED`, `EXPIRED`, `CANCELLED`).
* `GET /api/v1/javis/pipeline/registry` — Trả danh sách 20 mô hình STEM MVP cốt lõi.
* `POST /api/v1/canvas/recognize-ink` — Nhận diện chữ viết tay tiếng Việt & công thức bằng Gemini Vision.

### E. Giao diện Bảng thông minh Javis (M7) — `apps/teacher-board/`
* **`SmartboardCanvas.tsx`:**
  * Nhận đồng bộ nét viết & cả 4 chế độ xóa từ bảng trắng theo thời gian thực (**giữ nguyên nét viết tay tự nhiên**, đã gỡ bỏ tính năng tự nắn/căn chỉnh chữ theo yêu cầu).
  * Khi khoanh vùng có nội dung: tự xóa nét khoanh tròn khỏi bảng Javis (không làm bẩn bài giảng); nếu khoanh vùng trống thì giữ nguyên nét tròn như bình thường.
  * Hiển thị chip trạng thái nhỏ **"Đang nhận diện vùng khoanh..."** khi Gemini Vision đang đọc chữ viết tay.
  * **Tự động mở thẳng mô hình trực quan ngay sau khi nhận diện xong** (không cần chạm xác nhận trên bảng thông minh), hỗ trợ cả `LEGACY_BLUEPRINTS` lẫn `preset_catalog`.
  * Khi bấm **Xóa hết** trên bảng trắng → tự đóng mô hình và xóa sạch bảng Javis.
* **`PassiveBadgeOverlay.tsx`:** Đã xây dựng sẵn thành phần Passive Badge (tự né ROI, vùng chạm ≥48px, Top-2 gợi ý, đếm ngược 12s) dùng làm dự phòng hoặc bật lại khi cần.

---

## 3. Web Javis hiện đang có những gì?

### Các phân hệ sẵn có trong `D:\Javis\javis-monorepo`
* **Ứng dụng chính (`apps/teacher-board`, cổng `3001`):**
  * Bảng vẽ thông minh đa trang (Bút, Dạ quang, Chữ, Hình học, Tẩy, Hoàn tác/Làm lại, Nền, Zoom, Lớp).
  * Bộ mô phỏng STEM tương tác trực quan (Toán đồ thị/lượng giác/giải tích/Oxyz 3D, Vật lý ném xiên/con lắc/mặt phẳng nghiêng/RLC/bể sóng/khe Young/Newton/Hooke/Ohm/rơi tự do, Hóa học liên kết/nguyên tử/cân bằng/redox/chuẩn độ pH, Sinh học nguyên phân/DNA/tim tuần hoàn/enzyme/neuron/quang hợp — tổng cộng **225 preset** trong `preset_catalog.json`).
  * Các công cụ AI tích hợp sẵn: *Nhận dạng chữ viết tay*, *Ask Board*, *Chấm bài từng bước*, *Ghi chú bài giảng*, *Sinh đề / bài tương tự*, *Lớp học tương tác BYOD*.
  * Luồng mới **Whiteboard M1 → Pipeline M2–M6 → Tự trực quan M7**.
* **AI Engine (`services/ai-engine`, cổng `8000`):** FastAPI chạy cả các engine tính toán xác định (SymPy, cân bằng hóa học), bộ điều phối key pool (Gemini / OpenRouter), WebSocket đồng bộ bảng trắng và API pipeline M1–M7.
* **Các ứng dụng phụ có sẵn trong monorepo:** `apps/student-app` (cổng `3002`), `apps/teacher-console` (cổng `3003`).

---

## 4. Kết quả kiểm thử thực tế (đã chạy trên máy cục bộ)

> **Minh bạch số liệu:** Toàn bộ số liệu dưới đây là **đo kiểm tự động và test trực tiếp trên máy cục bộ** với bảng trắng mô phỏng; chưa đo thực nghiệm lớp học với khung hồng ngoại vật lý.

| Hạng mục kiểm thử | Kết quả |
|---|---|
| Bộ test tự động `services/ai-engine/tests/test_javis_pipeline_m1_m7.py` | **11/11 PASS** (chạy trong `755.2 ms` ở lần đo đầy đủ) |
| Kiểm tra TypeScript `apps/teacher-board` (`npx tsc --noEmit`) | **0 lỗi** |
| Độ trễ **M2** phát hiện vòng khoanh (30 lần chạy) | Median **`0.120 ms`**, p95 **`0.339 ms`** (mục tiêu `< 20 ms`) |
| Độ trễ M4–M6 (`y = 2x^2 - 3x + 1`) | **`47.27 ms`** → `MATH_GRAPH` (`a=2, b=-3, c=1`) |
| Độ trễ M4–M6 (`F = ma` / `a = F / m`) | **`29.15 ms`** / **`246.30 ms`** (SymPy AST) → `PHYS_LAB_NEWTON2` |
| Độ trễ M4–M6 (`H2O` / `Nguyên phân tế bào`) | **`0.78 ms`** / **`1.78 ms`** → `CHEM_BONDING` / `BIO_MITOSIS` |
| Chặn nhiễu (`2 + 3 = 5` / `Bài tập về nhà`) | **`NO_SUGGESTION`** (`NOT_SUITABLE`) |
| **Test thực tế ảnh chữ viết tay `"ném xiên."` qua Gemini Vision** | Đọc đúng **`"ném xiên."`** (`1806 ms`), tự khớp **`PHYS_PROJECTILE`** (độ tin cậy `0.84`), tổng **`1841 ms`** |
| **Test cấu hình khóa Gemini (`/health`)** | `"gemini_configured": true`, `"gemini_active": 1` (dùng `gemini-3.1-flash-lite`) |

---

## 5. Cách chạy & chia sẻ cho người khác

### Chạy trên máy hiện tại
1. **Cửa sổ PowerShell 1 — AI Engine (cổng `8000`):**
   ```powershell
   cd D:\Javis\javis-monorepo\services\ai-engine
   python -m uvicorn main:app --host 0.0.0.0 --port 8000
   ```
2. **Cửa sổ PowerShell 2 — Teacher Board (cổng `3001`):**
   ```powershell
   cd D:\Javis\javis-monorepo
   npm run dev --workspace=teacher-board
   ```
3. Mở **Javis** tại `http://localhost:3001` và mở **Bảng trắng** tại `D:\Javis\whiteboard\index.html`.

### Chia sẻ cho người khác
* **Dùng chung Wi-Fi/LAN:** gửi file `D:\Javis\whiteboard\index.html` cho người kia mở viết (máy bạn bật sẵn 2 server); người kia có thể xem bảng Javis qua `http://192.168.1.15:3001` (nếu đã mở Firewall cổng `3001`).
* **Gửi mã nguồn tự chạy:** nén `D:\Javis\javis-monorepo` + `D:\Javis\whiteboard` và **loại bỏ**: `services/ai-engine/.env`, `node_modules/`, và `apps/teacher-board/.next/`. Người nhận tự chạy `npm install` và tự tạo `.env` từ `.env.example`.

---

## 6. Việc có thể làm tiếp (chưa triển khai)
* Tích hợp **khung hồng ngoại (IR Frame) vật lý** thật (chỉ cần thay nguồn đẩy dữ liệu M1 vào `WS /ws/whiteboard-sync`, giữ nguyên M2–M7) + hiệu chuẩn 4 góc Homography.
* Đo KPI thực nghiệm trên lớp học (≥100 lượt viết thật) để tính tỉ lệ báo nhầm (False Positive) thực tế.
* Đóng gói file `.zip` sạch kèm script `.bat` chạy 1 chạm hoặc deploy tunnel công khai nếu muốn gửi thử từ xa qua Internet.

---

## 7. Tài liệu liên quan
* Kiến trúc chi tiết & API M1–M7: `D:\Javis\docs\JAVIS_PIPELINE_M1_M7.md`
* Bộ test tự động M1–M7: `D:\Javis\javis-monorepo\services\ai-engine\tests\test_javis_pipeline_m1_m7.py`

