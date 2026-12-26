# Javis — Kiến Trúc & Hướng Dẫn Sử Dụng Pipeline M1 → M7

> **Phạm vi:** Toàn bộ mã nguồn nằm cục bộ tại `D:\Javis\javis-monorepo` (Javis Smart Board) và `D:\Javis\whiteboard\index.html` (Bảng trắng mô phỏng khung hồng ngoại M1). Không chỉnh sửa hay đồng bộ ngược lên repo `dinhmanhcvp/EdTech`.

---

## 1. Kiến trúc tổng thể (M1 → M7)

Hệ thống tách biệt rõ phần **nhập liệu hồng ngoại / bảng trắng (M1)** với **lõi xử lý cử chỉ & AI STEM (M2–M6)** và **giao diện gợi ý thụ động (M7)** để sau này khi có khung hồng ngoại thật, chỉ cần thay nguồn đẩy sự kiện M1 mà giữ nguyên toàn bộ M2–M7.

```mermaid
flowchart LR
    W["M1: Whiteboard HTML<br/>(hoặc Khung IR thật)"] -->|"WS /ws/whiteboard-sync<br/>(x, y, t, p) & erase"| WS["FastAPI Sync Hub"]
    WS -->|"stroke_end"| M2["M2: Circle Gesture<br/>(One Euro + RDP)"]
    M2 -->|"circle / semi-closed"| M3["M3: Homography &<br/>Vector ROI Extract"]
    M3 -->|"is_empty_region=true"| KEEP["Giữ nguyên nét mực<br/>trên bảng Javis"]
    M3 -->|"gesture_detected<br/>(xóa nét khoanh)"| TB["Javis Teacher Board<br/>OCR / Solid / Blueprint"]
    TB -->|"POST /api/v1/javis/pipeline/evaluate"| M4["M4: Content Classify<br/>(10 loại + khử nhập nhằng P)"]
    M4 --> M5A["M5-1: Pedagogical<br/>Suitability Filter"]
    M5A --> M5B["M5-2: STEM Matching<br/>(20 MVP + 225 Preset + SymPy)"]
    M5B --> M6["M6: Intent FSM<br/>(4 hành động, Cooldown 25s)"]
    M6 -->|"SHOW_BADGE"| M7["M7: Passive Badge UI<br/>(Ngoài ROI, 12s tự ẩn)"]
    M7 -->|"1 chạm Xác nhận"| SIM["Mở SimulationWidget"]
    M7 -->|"Bỏ qua / Hết giờ"| FB["POST /api/v1/javis/pipeline/feedback"]
    FB --> M6
```

### Nguyên tắc lõi (Bắt buộc)
1. **Passive Badge — Không bao giờ tự mở mô hình:** M6 chỉ trả ra đúng 4 hành động (`SHOW_BADGE`, `NO_SUGGESTION`, `WAIT_FOR_MORE_INFORMATION`, `CANCEL_SUGGESTION`). Mô hình chỉ mở khi giáo viên chạm xác nhận trên Badge (M7).
2. **Không làm bẩn bài giảng:** Khi khoanh quanh nội dung đã viết (`is_empty_region = false`), nét khoanh tự biến mất khỏi bảng Javis. Nếu khoanh vào vùng trống (`is_empty_region = true`), hệ thống giữ nguyên nét khoanh như nét vẽ hình tròn bình thường.
3. **Kháng nhiễu sư phạm:** Phép tính đơn giản (`2 + 3 = 5`, `2x + 4 = 0`) hoặc chữ thường (`Bài tập về nhà`) bị chặn ở M5-1 (`NOT_SUITABLE`), không hiện Badge.

---

## 2. Bản đồ tệp mã nguồn theo từng Module

| Module | Vai trò | Tệp mã nguồn |
|---|---|---|
| **M1** | Nhập liệu nét vẽ `(x, y, t, p)`, tẩy, truyền WS qua LAN | `D:\Javis\whiteboard\index.html` |
| **Contracts** | Schema đóng băng M1→M7, `trace_id`, latency breakdown | `D:\Javis\javis-monorepo\services\ai-engine\javis_pipeline\schemas.py` |
| **M2** | Lọc nhiễu One Euro + RDP + phát hiện khoanh tròn/bán khép kín (<20ms) | `D:\Javis\javis-monorepo\services\ai-engine\javis_pipeline\m2_gesture.py` |
| **M3** | Biến đổi Homography (mặc định Identity) + tách nét trong ROI | `D:\Javis\javis-monorepo\services\ai-engine\javis_pipeline\m3_extract.py` |
| **M4** | Phân loại 10 nhóm nội dung + khử nhập nhằng ký hiệu (`P` Toán/Lý/Hóa) | `D:\Javis\javis-monorepo\services\ai-engine\javis_pipeline\m4_classify.py` |
| **M5-1** | Đánh giá tính phù hợp trực quan hóa (`SUITABLE`/`BORDERLINE`/`NOT_SUITABLE`/`UNCERTAIN`) | `D:\Javis\javis-monorepo\services\ai-engine\javis_pipeline\m5_suitability.py` |
| **M5-2** | Đối khớp 20 mô hình MVP + 225 preset catalog + SymPy AST + trích tham số | `D:\Javis\javis-monorepo\services\ai-engine\javis_pipeline\m5_matching.py` |
| **M6** | Máy trạng thái FSM quyết định ý định, cooldown 25s, hủy khi xóa | `D:\Javis\javis-monorepo\services\ai-engine\javis_pipeline\m6_decision.py` |
| **Orchestrator** | Ghép M4 → M5 → M6, đo thời gian từng bước | `D:\Javis\javis-monorepo\services\ai-engine\javis_pipeline\pipeline.py` |
| **WS Relay** | WebSocket `/ws/whiteboard-sync` lưu nét, chạy M2+M3, phát `gesture_detected` & `CANCEL_SUGGESTION` | `D:\Javis\javis-monorepo\services\ai-engine\routers\whiteboard_sync_ws.py` |
| **REST API** | `/api/v1/javis/pipeline/evaluate`, `/feedback`, `/registry` | `D:\Javis\javis-monorepo\services\ai-engine\routers\javis_pipeline_api.py` |
| **M7 UI** | Passive Badge đặt ngoài ROI, vùng chạm ≥48px, Top-2 gợi ý, đếm ngược 12s | `D:\Javis\javis-monorepo\apps\teacher-board\src\components\canvas\PassiveBadgeOverlay.tsx` |
| **Tích hợp M7** | Nhận `gesture_detected`, chạy OCR cục bộ, gọi evaluate, mở `SimulationWidget` | `D:\Javis\javis-monorepo\apps\teacher-board\src\components\canvas\SmartboardCanvas.tsx` |
| **Kiểm thử** | 11 bộ test tự động bao phủ M1→M6 + 15 kịch bản FSM + WS E2E | `D:\Javis\javis-monorepo\services\ai-engine\tests\test_javis_pipeline_m1_m7.py` |

---

## 3. API & Giao thức dữ liệu

### 3.1. WebSocket `WS /ws/whiteboard-sync?role=writer|board&channel=default`
- **Writer → Server:**
  - `stroke_start`: `{ type, strokeId, color, width, x, y, t, p }` (tọa độ chuẩn hóa `0..1`, `t` tính bằng ms)
  - `stroke_move`: `{ type, strokeId, x, y, t, p }`
  - `stroke_end`: `{ type, strokeId }` → Server chạy **M2** rồi **M3**.
  - `erase`: `{ type, x, y, radius }` → Server xóa nét dính vùng tẩy và gọi **M6** `on_erase` (phát `CANCEL_SUGGESTION` nếu đang có Badge trùng ROI).
  - `clear`: `{ type }` → Xóa toàn bộ nét trên kênh.
- **Server → Board:**
  - Chuyển tiếp các sự kiện vẽ/xóa để hiển thị thời gian thực.
  - Khi phát hiện cử chỉ khoanh có nội dung bên trong: gửi `gesture_detected` (kèm `trace_id`, `gesture_id`, `circle_stroke_id`, `polygon`, `roi_bbox`, `enclosed_stroke_ids`, `is_empty_region`, `m2_ms`, `m3_ms`).
  - Khi người dùng xóa vùng đang có Badge: gửi `m6_decision` với `decision: "CANCEL_SUGGESTION"`.
- **Server → Writer:**
  - Gửi `gesture_ack` để chấm trạng thái góc trên bảng trắng nháy xanh lam xác nhận đã nhận cử chỉ khoanh.

### 3.2. REST API Pipeline
- `POST /api/v1/javis/pipeline/evaluate` — Nhận `roi_bbox`, `extracted_text`, `extracted_latex`, `gesture_confidence`, `is_empty_region` → chạy M4 → M5-1 → M5-2 → M6 → trả về quyết định (`SHOW_BADGE` / `NO_SUGGESTION` / `WAIT_FOR_MORE_INFORMATION` / `CANCEL_SUGGESTION`) kèm Top-2 `candidates` và `latency_breakdown_ms`.
- `POST /api/v1/javis/pipeline/feedback` — Nhận phản hồi từ M7 (`CONFIRMED`, `DISMISSED`, `EXPIRED`) để M6 cập nhật FSM & bật cooldown 25s nếu giáo viên bấm bỏ qua.
- `GET /api/v1/javis/pipeline/registry` — Trả danh sách 20 mô hình STEM MVP đã đăng ký và map sẵn sang `template_id` của Javis.

---

## 4. Kết quả đo kiểm thực tế vs Mục tiêu KPI

> **Lưu ý trung thực về số liệu:** Cột **"Đo thực tế (Automated Test)"** là kết quả đo trực tiếp từ bộ kiểm thử tự động trên máy cục bộ (dữ liệu mô phỏng + biểu thức thật). Cột **"Thực nghiệm lớp học"** chưa thực hiện vì chưa có khung hồng ngoại vật lý và tiết dạy thực tế.

| Chỉ số | Mục tiêu thiết kế (Target) | Đo thực tế (Automated Test) | Thực nghiệm lớp học (Pilot) |
|---|---|---|---|
| **Bộ test tự động M1–M6 + E2E WS** | 100% pass | **11/11 PASS** (tổng thời gian chạy `755.2 ms`) | Chưa thử nghiệm |
| **Độ trễ M2 (Phát hiện khoanh tròn)** | `< 20 ms` | **Median `0.120 ms` / p95 `0.339 ms`** (30 lần đo) | Chưa đo với khung IR |
| **Độ trễ M4–M6: `y = 2x^2 - 3x + 1`** | `< 600 ms` | **`47.27 ms`** → `SHOW_BADGE` (`MATH_GRAPH`, `a=2, b=-3, c=1`) | Chưa đo |
| **Độ trễ M4–M6: `F = ma`** | `< 600 ms` | **`29.15 ms`** → `SHOW_BADGE` (`PHYS_LAB_NEWTON2`) | Chưa đo |
| **Độ trễ M4–M6: `a = F / m` (SymPy AST)** | `< 600 ms` | **`246.30 ms`** → `SHOW_BADGE` (`PHYS_LAB_NEWTON2`) | Chưa đo |
| **Độ trễ M4–M6: `H2O`** | `< 600 ms` | **`0.78 ms`** → `SHOW_BADGE` (`CHEM_BONDING`) | Chưa đo |
| **Độ trễ M4–M6: `Nguyên phân tế bào`** | `< 600 ms` | **`1.78 ms`** → `SHOW_BADGE` (`BIO_MITOSIS`) | Chưa đo |
| **Khử nhập nhằng `P = U * I`** | Phân đúng Vật lý | **`33.77 ms`** → `SHOW_BADGE` (`PHYS_LAB_EMF_INTERNAL_R`) | Chưa đo |
| **Chặn nhiễu (`2 + 3 = 5`, `Bài tập về nhà`)** | `NO_SUGGESTION` | **Đạt** (`7.47 ms` & `0.77 ms` → `NOT_SUITABLE`) | Chưa đo trên lớp thật |
| **Tỉ lệ báo nhầm (False Positive) thực tế** | `< 3%` | Đạt 0% trên 6 nhóm test tổng hợp | Cần đo với ≥100 lượt viết thật |

---

## 5. Hướng dẫn chạy thử nghiệm

### Bước 1: Chạy Javis AI Engine (Backend M2–M6 + WebSocket M1)
```powershell
cd D:\Javis\javis-monorepo\services\ai-engine
python -m uvicorn main:app --host 0.0.0.0 --port 8000
```

### Bước 2: Chạy Javis Teacher Board (Frontend M7)
*(Nếu lần đầu chạy tại `D:\Javis\javis-monorepo`, cài thư viện trước bằng `npm install`)*
```powershell
cd D:\Javis\javis-monorepo
npm run dev --workspace=teacher-board
```
Mở trình duyệt tại `http://localhost:3001`.

### Bước 3: Mở Bảng Trắng M1 (trên cùng máy hoặc máy khác chung Wi-Fi/LAN)
- Mở trực tiếp tệp `D:\Javis\whiteboard\index.html` trên trình duyệt.
- **Cùng máy:** mặc định nối `ws://localhost:8000/ws/whiteboard-sync`.
- **Máy khác trong cùng mạng LAN:** mở đường dẫn kèm tham số server (IP hiện tại của máy chủ là `192.168.1.15`):
  ```text
  index.html?server=ws://192.168.1.15:8000
  ```
- **Thao tác kiểm tra nhanh:**
  1. Viết công thức (ví dụ `F = ma`, `H2O`, hoặc `y = x^2`) trên bảng trắng → chữ hiện đồng bộ trên bảng Javis.
  2. Khoanh một vòng tròn quanh công thức vừa viết → chấm góc trên bảng trắng nháy xanh lam, nét khoanh biến mất khỏi Javis, và **Passive Badge** hiện ra ngay bên ngoài vùng khoanh.
  3. Chạm vào Badge để mở mô hình trực quan, hoặc bấm `✕` để bỏ qua (kích hoạt cooldown 25s).
  4. Khoanh một vòng tròn ở vùng trống → giữ nguyên nét vẽ như bình thường, không hiện Badge.

---

## 6. Lộ trình nâng cấp sang Khung Hồng Ngoại (IR Frame) vật lý
Khi đã có khung hồng ngoại USB/HID thật:
1. Viết một bridge đọc tọa độ thô `(x_ir, y_ir, t)` từ khung hồng ngoại và thực hiện bước hiệu chuẩn 4 góc để sinh ma trận Homography `3×3` truyền vào `m3_extract.apply_homography`.
2. Gửi đúng định dạng JSON `stroke_start` / `stroke_move` / `stroke_end` / `erase` vào `WS /ws/whiteboard-sync?role=writer`.
3. Toàn bộ chuỗi **M2 → M3 → M4 → M5 → M6 → M7** hoạt động nguyên vẹn không cần viết lại.
