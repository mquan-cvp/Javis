/**
 * Cầu nối: giọng nói → thanh trượt của cảnh đang mở (SceneLab), không đi qua props nhiều tầng.
 *
 * - `publish(id, params)` ghi giá trị đang chờ cho bài `id` và báo người nghe NGAY LẬP TỨC (đồng bộ);
 * - `animate(id, cmd)` gửi lệnh chuyển động mượt 60fps (giá trị đích, độ lệch tương đối `deltas`, hoặc ý định định tính
 *   `targets`: `'closer' | 'farther' | 'center' | 'increase' | 'decrease' | 'min' | 'max' | 'flip' | 'reset'`) để mô hình
 *   trượt tự nhiên như có người đang trực tiếp kéo trên hình;
 * - cảnh vừa mở xong nhận NGAY giá trị/chuyển động đang chờ;
 * - `reset()` xóa giá trị chờ: gọi khi bắt đầu một lần nghe mới hoặc khi thầy cô đóng mô hình.
 */
type Params = Record<string, number>;
type Listener = (p: Params) => void;

export type RelativeOp =
  | 'closer'
  | 'farther'
  | 'center'
  | 'oscillate'
  | 'stop'
  | 'increase'
  | 'decrease'
  | 'min'
  | 'max'
  | 'flip'
  | 'reset';

export interface VoiceMotionCommand {
  /** Giá trị tuyệt đối muốn trượt mượt tới */
  params?: Record<string, number>;
  /** Độ dịch tương đối cộng thêm vào giá trị hiện tại (vd `{ x: 5 }`) */
  deltas?: Record<string, number>;
  /** Ý định tương đối tính từ giá trị hiện tại & hình học mô hình (vd `{ x: 'closer' }`) */
  targets?: Record<string, RelativeOp>;
  /** Độ lớn bước tùy chọn cho `targets` (vd tiến gần thêm 4 cm) */
  amounts?: Record<string, number>;
  /** Thời gian trượt mượt (ms, mặc định 1100 ms; 0 = đổi tức thì) */
  durationMs?: number;
}

type MotionListener = (cmd: VoiceMotionCommand) => void;

const pending = new Map<string, Params>();
const listeners = new Map<string, Set<Listener>>();
const pendingMotions = new Map<string, VoiceMotionCommand[]>();
const motionListeners = new Map<string, Set<MotionListener>>();

export const voiceParamBus = {
  publish(id: string, params: Params) {
    if (!Object.keys(params).length) return;
    pending.set(id, {...(pending.get(id) ?? {}), ...params});
    listeners.get(id)?.forEach((fn) => fn(params));
  },
  /** Gửi lệnh trượt mượt (tuyệt đối, tương đối `deltas`, hoặc định tính `targets`) tới mô hình `id`. */
  animate(id: string, cmd: VoiceMotionCommand) {
    const hasContent =
      (cmd.params && Object.keys(cmd.params).length > 0) ||
      (cmd.deltas && Object.keys(cmd.deltas).length > 0) ||
      (cmd.targets && Object.keys(cmd.targets).length > 0);
    if (!hasContent) return;
    const set = motionListeners.get(id);
    if (set && set.size > 0) {
      set.forEach((fn) => fn(cmd));
    } else {
      const q = pendingMotions.get(id) ?? [];
      q.push(cmd);
      pendingMotions.set(id, q.slice(-6));
    }
  },
  /** trả hàm hủy đăng ký; nhận ngay giá trị đang chờ nếu có */
  subscribe(id: string, fn: Listener): () => void {
    const set = listeners.get(id) ?? new Set<Listener>();
    set.add(fn);
    listeners.set(id, set);
    const p = pending.get(id);
    if (p) fn({...p});
    return () => {
      set.delete(fn);
      if (!set.size) listeners.delete(id);
    };
  },
  /** đăng ký nhận lệnh chuyển động mượt 60fps; xả ngay các lệnh đang chờ (nếu vừa mở mô hình) */
  subscribeMotion(id: string, fn: MotionListener): () => void {
    const set = motionListeners.get(id) ?? new Set<MotionListener>();
    set.add(fn);
    motionListeners.set(id, set);
    const queued = pendingMotions.get(id);
    if (queued && queued.length > 0) {
      pendingMotions.delete(id);
      for (const cmd of queued) fn(cmd);
    }
    return () => {
      set.delete(fn);
      if (!set.size) motionListeners.delete(id);
    };
  },
  reset(id?: string) {
    if (id) {
      pending.delete(id);
      pendingMotions.delete(id);
    } else {
      pending.clear();
      pendingMotions.clear();
    }
  },
};
