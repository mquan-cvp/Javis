import {useEffect, useRef, type MutableRefObject} from 'react';
import {voiceParamBus, type RelativeOp, type VoiceMotionCommand} from './voiceParamBus';

export interface VoiceControlRange {
  key: string;
  min: number;
  max: number;
  step: number;
  value?: number;
}

export interface VoiceMotionOptions {
  /** Đọc giá trị hiện tại đang hiển thị của mô hình */
  getCurrent: () => Record<string, number>;
  /** Giá trị mặc định ban đầu (dùng cho lệnh `reset` hoặc chọn chiều kéo ra từ tâm 0) */
  getDefaults?: () => Record<string, number>;
  /** Hàm đặt giá trị mượt ở các khung hình trung gian (không cần làm tròn theo `step`); mặc định dùng `set` */
  setSmooth?: (key: string, v: number) => void;
  /** Nhận hàm hủy animation khi người dùng tự chạm tay / kéo chuột */
  cancelRef?: MutableRefObject<((key?: string) => void) | null>;
}

/** kẹp vào thang và làm tròn theo bước của thanh trượt cùng khóa (như khi kéo tay) */
export const snapToControl = (c: VoiceControlRange, v: number): number =>
  Number(Math.min(c.max, Math.max(c.min, Math.round((v - c.min) / c.step) * c.step + c.min)).toFixed(6));

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/**
 * Quy đổi lệnh định tính (`closer`, `farther`, `center`, `increase`, `decrease`, `min`, `max`, `flip`, `reset`)
 * thành giá trị đích trên thanh trượt dựa vào giá trị hiện tại và hình học mô hình.
 */
export function resolveMotionTarget(
  control: VoiceControlRange,
  current: number,
  defaultValue: number,
  op: RelativeOp,
  customAmount?: number,
): number {
  const span = Math.max(control.step, control.max - control.min);
  const symmetric = control.min < 0 && control.max > 0;
  const naturalStep = (fraction: number) => {
    if (typeof customAmount === 'number' && Number.isFinite(customAmount) && customAmount > 0) {
      return customAmount;
    }
    const raw = span * fraction;
    return Math.max(control.step, Math.round(raw / control.step) * control.step);
  };

  switch (op) {
    case 'min':
      return control.min;
    case 'max':
      return control.max;
    case 'reset':
      return snapToControl(control, defaultValue);
    case 'center':
      return snapToControl(control, symmetric ? 0 : (control.min + control.max) / 2);
    case 'flip': {
      if (symmetric) {
        if (Math.abs(current) < control.step) {
          const fallback = Math.abs(defaultValue) >= control.step ? defaultValue : naturalStep(0.2);
          return snapToControl(control, fallback);
        }
        return snapToControl(control, -current);
      }
      return snapToControl(control, control.max - (current - control.min));
    }
    case 'closer': {
      if (symmetric) {
        // Mô hình đối xứng quanh tâm 0 (vd: lõi sắt nam châm điện x ∈ [-18, 18], tâm cuộn dây ở x = 0)
        const step = naturalStep(1 / 6); // ~6 cm trên thang 36 cm
        if (current < 0) return snapToControl(control, Math.min(0, current + step));
        if (current > 0) return snapToControl(control, Math.max(0, current - step));
        return 0;
      }
      // Thang 1 chiều (vd khoảng cách d): tiến gần = giảm về min
      return snapToControl(control, current - naturalStep(0.2));
    }
    case 'farther': {
      if (symmetric) {
        const step = naturalStep(1 / 6);
        if (current < 0) return snapToControl(control, current - step);
        if (current > 0) return snapToControl(control, current + step);
        // Đang đúng tâm 0: kéo về phía xuất phát mặc định (nam châm điện là bên trái -14)
        const dir = defaultValue > 0 ? 1 : -1;
        return snapToControl(control, dir * step);
      }
      return snapToControl(control, current + naturalStep(0.2));
    }
    case 'increase':
      return snapToControl(control, current + naturalStep(0.2));
    case 'decrease':
      return snapToControl(control, current - naturalStep(0.2));
    case 'oscillate':
    case 'stop':
      return snapToControl(control, current);
  }
}

/**
 * Cho một mô hình nhận số do giọng nói đặt:
 * - `publish`: đặt tức thì (đồng bộ), giữ tương thích 100% với luồng dựng đề nhanh;
 * - `animate`: trượt mượt 60fps (cubic ease-in-out) từ giá trị hiện tại sang giá trị đích như có người đang kéo trực tiếp.
 */
export function useVoiceParams(
  id: string,
  controls: VoiceControlRange[] | undefined,
  set: (key: string, v: number) => void,
  motion?: VoiceMotionOptions,
): void {
  const ctl = useRef(controls);
  const setRef = useRef(set);
  const motionRef = useRef(motion);
  ctl.current = controls;
  setRef.current = set;
  motionRef.current = motion;

  useEffect(() => {
    const activeFrames = new Map<string, number>();

    const cancelKey = (key?: string) => {
      if (key) {
        const raf = activeFrames.get(key);
        if (raf !== undefined) {
          cancelAnimationFrame(raf);
          activeFrames.delete(key);
        }
        return;
      }
      for (const raf of activeFrames.values()) cancelAnimationFrame(raf);
      activeFrames.clear();
    };

    if (motionRef.current?.cancelRef) {
      motionRef.current.cancelRef.current = cancelKey;
    }

    const findControl = (rawKey: string): VoiceControlRange | undefined => {
      const list = ctl.current;
      if (!list) return undefined;
      return list.find((q) => q.key === rawKey) ?? list.find((q) => q.key.toLowerCase() === rawKey.toLowerCase());
    };

    const unsubInstant = voiceParamBus.subscribe(id, (vals) => {
      for (const [k, v] of Object.entries(vals)) {
        const c = findControl(k);
        if (ctl.current && !c) continue;
        const resolvedKey = c ? c.key : k;
        cancelKey(resolvedKey);
        setRef.current(resolvedKey, c ? snapToControl(c, v) : v);
      }
    });

    const unsubMotion = voiceParamBus.subscribeMotion(id, (cmd: VoiceMotionCommand) => {
      const currentMap = motionRef.current?.getCurrent?.() ?? {};
      const defaultsMap = motionRef.current?.getDefaults?.() ?? {};
      const smoothSetter = motionRef.current?.setSmooth ?? setRef.current;
      const durationMs = Math.max(0, Math.min(15000, cmd.durationMs ?? 1100));

      const resolvedTargets = new Map<string, {to: number; control?: VoiceControlRange}>();
      const oscillateKeys = new Map<string, {control: VoiceControlRange; defaultVal: number}>();
      const stopKeys = new Set<string>();

      // 1) Absolute targets
      if (cmd.params) {
        for (const [k, rawV] of Object.entries(cmd.params)) {
          if (typeof rawV !== 'number' || !Number.isFinite(rawV)) continue;
          const c = findControl(k);
          if (ctl.current && !c) continue;
          const key = c ? c.key : k;
          resolvedTargets.set(key, {to: c ? snapToControl(c, rawV) : rawV, control: c});
        }
      }

      // 2) Relative numeric deltas
      if (cmd.deltas) {
        for (const [k, delta] of Object.entries(cmd.deltas)) {
          if (typeof delta !== 'number' || !Number.isFinite(delta)) continue;
          const c = findControl(k);
          if (ctl.current && !c) continue;
          const key = c ? c.key : k;
          const cur = typeof currentMap[key] === 'number' ? currentMap[key] : (c?.value ?? c?.min ?? 0);
          const next = cur + delta;
          resolvedTargets.set(key, {to: c ? snapToControl(c, next) : next, control: c});
        }
      }

      // 3) Qualitative / directional targets
      if (cmd.targets) {
        for (const [k, op] of Object.entries(cmd.targets)) {
          const c = findControl(k);
          if (!c) continue;
          const cur = typeof currentMap[c.key] === 'number' ? currentMap[c.key] : (c.value ?? c.min);
          const def = typeof defaultsMap[c.key] === 'number' ? defaultsMap[c.key] : (c.value ?? cur);
          if (op === 'stop') {
            stopKeys.add(c.key);
            continue;
          }
          if (op === 'oscillate') {
            oscillateKeys.set(c.key, {control: c, defaultVal: def});
            continue;
          }
          const amount = cmd.amounts?.[k] ?? cmd.amounts?.[c.key];
          const next = resolveMotionTarget(c, cur, def, op, amount);
          resolvedTargets.set(c.key, {to: next, control: c});
        }
      }

      for (const key of stopKeys) {
        cancelKey(key);
        const c = findControl(key);
        const cur = typeof currentMap[key] === 'number' ? currentMap[key] : c?.value;
        if (typeof cur === 'number' && Number.isFinite(cur)) {
          setRef.current(key, c ? snapToControl(c, cur) : cur);
        }
      }

      for (const [key, {control, defaultVal}] of oscillateKeys) {
        cancelKey(key);
        const from = typeof currentMap[key] === 'number' ? currentMap[key] : (control.value ?? defaultVal);
        const symmetric = control.min < 0 && control.max > 0;
        const inPos = symmetric ? 0 : control.min;
        const outPos = symmetric
          ? (Math.abs(defaultVal) >= control.step ? defaultVal : (from > 0 ? control.max * 0.78 : control.min * 0.78))
          : control.max;
        const mid = (inPos + outPos) / 2;
        const amp = (inPos - outPos) / 2;
        if (Math.abs(amp) < 1e-6 || typeof requestAnimationFrame === 'undefined') {
          setRef.current(key, snapToControl(control, inPos));
          continue;
        }
        const totalMs = Math.max(2400, Math.min(15000, cmd.durationMs ?? 7600));
        const cycleMs = 1900; // ~1.9s cho mỗi nhịp đẩy vào – rút ra mượt như tay kéo
        const normStart = clamp((from - mid) / amp, -1, 1);
        const phase0 = Math.acos(normStart);
        const startTs = performance.now();
        const stepOsc = (now: number) => {
          const elapsed = now - startTs;
          if (elapsed >= totalMs) {
            activeFrames.delete(key);
            const finalVal = mid + amp * Math.cos(phase0 + (2 * Math.PI * totalMs) / cycleMs);
            setRef.current(key, snapToControl(control, finalVal));
            return;
          }
          const val = mid + amp * Math.cos(phase0 + (2 * Math.PI * elapsed) / cycleMs);
          const clamped = clamp(val, control.min, control.max);
          smoothSetter(key, Number(clamped.toFixed(3)));
          activeFrames.set(key, requestAnimationFrame(stepOsc));
        };
        activeFrames.set(key, requestAnimationFrame(stepOsc));
      }

      for (const [key, {to, control}] of resolvedTargets) {
        cancelKey(key);
        const from = typeof currentMap[key] === 'number' ? currentMap[key] : to;
        if (durationMs <= 0 || Math.abs(to - from) < 1e-6 || typeof requestAnimationFrame === 'undefined') {
          setRef.current(key, to);
          continue;
        }
        const startTs = performance.now();
        const stepFrame = (now: number) => {
          const progress = Math.min(1, Math.max(0, (now - startTs) / durationMs));
          if (progress >= 1) {
            activeFrames.delete(key);
            setRef.current(key, to);
            return;
          }
          const eased = easeInOutCubic(progress);
          const val = from + (to - from) * eased;
          const clamped = control ? clamp(val, control.min, control.max) : val;
          smoothSetter(key, Number(clamped.toFixed(3)));
          activeFrames.set(key, requestAnimationFrame(stepFrame));
        };
        activeFrames.set(key, requestAnimationFrame(stepFrame));
      }
    });

    return () => {
      cancelKey();
      if (motionRef.current?.cancelRef && motionRef.current.cancelRef.current === cancelKey) {
        motionRef.current.cancelRef.current = null;
      }
      unsubInstant();
      unsubMotion();
    };
  }, [id]);
}
