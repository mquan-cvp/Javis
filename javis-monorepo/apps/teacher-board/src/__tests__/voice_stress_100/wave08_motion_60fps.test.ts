import React, {useRef} from 'react';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {act, cleanup, render} from '@testing-library/react';
import {parseRelativeVoiceMotion} from '../../utils/voice/voiceMotion';
import {voiceParamBus, type RelativeOp} from '../../utils/voice/voiceParamBus';
import {resolveMotionTarget, snapToControl, useVoiceParams, type VoiceControlRange} from '../../utils/voice/useVoiceParams';
import {controlsOf} from '../../utils/voice/speechGeneric';
import {interpretSpeech} from '../../utils/voice/speechModels';
import {convert} from '../../utils/voice/units';

const EM_X: VoiceControlRange = {key: 'x', min: -18, max: 18, step: 0.5, value: -14};
const FLUID_H: VoiceControlRange = {key: 'h', min: 0, max: 10, step: 0.5, value: 2};

describe('S71 — Lệnh tương đối closer / farther / center cho lõi sắt & mô phỏng (20 cases)', () => {
  const cases: [string, string, string | undefined, string, RelativeOp][] = [
    ['S71-01', 'cuộn sắt tiến gần hơn đến với cuộn dây', undefined, 'PHYS_ELECTROMAGNET', 'closer'],
    ['S71-02', 'đẩy cục sắt vô', undefined, 'PHYS_ELECTROMAGNET', 'closer'],
    ['S71-03', 'cục sắt đẩy vô', undefined, 'PHYS_ELECTROMAGNET', 'closer'],
    ['S71-04', 'đưa lõi sắt lại gần cuộn dây', undefined, 'PHYS_ELECTROMAGNET', 'closer'],
    ['S71-05', 'nhích lõi sắt vào một chút', undefined, 'PHYS_ELECTROMAGNET', 'closer'],
    ['S71-06', 'lõi sắt tiến gần thêm 4 cm', undefined, 'PHYS_ELECTROMAGNET', 'closer'],
    ['S71-07', 'kéo lõi sắt ra xa cuộn dây', undefined, 'PHYS_ELECTROMAGNET', 'farther'],
    ['S71-08', 'cục sắt lùi ra xa', undefined, 'PHYS_ELECTROMAGNET', 'farther'],
    ['S71-09', 'rút lõi sắt ra ngoài', undefined, 'PHYS_ELECTROMAGNET', 'farther'],
    ['S71-10', 'kéo thanh sắt ra xa thêm 5 cm', undefined, 'PHYS_ELECTROMAGNET', 'farther'],
    ['S71-11', 'đẩy lõi sắt vào chính giữa cuộn dây', undefined, 'PHYS_ELECTROMAGNET', 'center'],
    ['S71-12', 'đưa lõi sắt vào tâm ống dây', undefined, 'PHYS_ELECTROMAGNET', 'center'],
    ['S71-13', 'cho lõi sắt vào hết trong cuộn dây', undefined, 'PHYS_ELECTROMAGNET', 'center'],
    ['S71-14', 'tiến gần hơn nữa', 'PHYS_ELECTROMAGNET', 'PHYS_ELECTROMAGNET', 'closer'],
    ['S71-15', 'lùi ra xa hơn', 'PHYS_ELECTROMAGNET', 'PHYS_ELECTROMAGNET', 'farther'],
    ['S71-16', 'đẩy vào trong', 'PHYS_ELECTROMAGNET', 'PHYS_ELECTROMAGNET', 'center'],
    ['S71-17', 'đưa vào giữa', 'PHYS_ELECTROMAGNET', 'PHYS_ELECTROMAGNET', 'center'],
    ['S71-18', 'rút lõi sắt ra ngoài hẳn', undefined, 'PHYS_ELECTROMAGNET', 'reset'],
    ['S71-19', 'thanh sắt xích lại gần ống dây', undefined, 'PHYS_ELECTROMAGNET', 'closer'],
    ['S71-20', 'đẩy cục sắt ra xa khỏi cuộn dây', undefined, 'PHYS_ELECTROMAGNET', 'farther'],
  ];

  for (const [id, text, openId, expTid, expOp] of cases) {
    it(`${id}: "${text}" -> ${expTid} (${expOp})`, () => {
      const res = parseRelativeVoiceMotion(text, openId);
      expect(res).not.toBeNull();
      expect(res!.templateId).toBe(expTid);
      expect(res!.command.targets?.x).toBe(expOp);
      if (expOp === 'closer') {
        const next = resolveMotionTarget(EM_X, -14, -14, 'closer', res!.command.amounts?.x);
        expect(Math.abs(next)).toBeLessThan(14);
      } else if (expOp === 'farther') {
        const next = resolveMotionTarget(EM_X, -6, -14, 'farther', res!.command.amounts?.x);
        expect(Math.abs(next)).toBeGreaterThan(6);
      } else if (expOp === 'center') {
        expect(resolveMotionTarget(EM_X, -14, -14, 'center')).toBe(0);
      }
    });
  }
});

describe('S72 — Chuyển động lặp oscillate & dừng stop (20 cases)', () => {
  const oscPhrases: [string, string][] = [
    ['S72-01', 'cục sắt đẩy vô đẩy ra'],
    ['S72-02', 'đẩy lõi sắt vào rồi rút ra'],
    ['S72-03', 'đưa lõi sắt vào ra liên tục'],
    ['S72-04', 'kéo ra kéo vào lõi sắt'],
    ['S72-05', 'cho lõi sắt qua lại trong ống dây'],
    ['S72-06', 'lõi sắt tiến lùi liên tục'],
    ['S72-07', 'đẩy qua đẩy lại cuộn sắt'],
    ['S72-08', 'đưa vào rút ra liên tục'],
    ['S72-09', 'kéo lõi sắt ra rồi đẩy vào'],
    ['S72-10', 'cục sắt ra vào liên tục'],
    ['S72-11', 'đẩy vô đẩy ra'],
    ['S72-12', 'đưa vào đưa ra'],
  ];

  for (const [id, text] of oscPhrases) {
    it(`${id}: "${text}" -> oscillate`, () => {
      const res = parseRelativeVoiceMotion(text, 'PHYS_ELECTROMAGNET');
      expect(res).not.toBeNull();
      expect(res!.templateId).toBe('PHYS_ELECTROMAGNET');
      expect(res!.command.targets?.x).toBe('oscillate');
    });
  }

  const stopPhrases: [string, string][] = [
    ['S72-13', 'dừng lại'],
    ['S72-14', 'ngừng lại'],
    ['S72-15', 'ngừng đẩy lõi sắt'],
    ['S72-16', 'dừng đẩy'],
    ['S72-17', 'thôi đẩy lõi sắt'],
    ['S72-18', 'dừng chuyển động'],
    ['S72-19', 'cục sắt dừng lại'],
    ['S72-20', 'lõi sắt ngừng lại'],
  ];

  for (const [id, text] of stopPhrases) {
    it(`${id}: "${text}" -> stop`, () => {
      const res = parseRelativeVoiceMotion(text, 'PHYS_ELECTROMAGNET');
      expect(res).not.toBeNull();
      expect(res!.command.targets?.x).toBe('stop');
      expect(res!.command.durationMs).toBe(0);
    });
  }
});

describe('S73 — Điều khiển params, deltas, targets tổng quát (20 cases)', () => {
  it('S73-01: đảo chiều dòng điện -> I: flip', () => {
    const r = parseRelativeVoiceMotion('đảo chiều dòng điện', 'PHYS_ELECTROMAGNET');
    expect(r?.command.targets?.I).toBe('flip');
  });
  it('S73-02: tắt dòng điện -> params I: 0', () => {
    const r = parseRelativeVoiceMotion('tắt dòng điện', 'PHYS_ELECTROMAGNET');
    expect(r?.command.params?.I).toBe(0);
  });
  it('S73-03: tăng cường độ dòng điện -> I: increase', () => {
    const r = parseRelativeVoiceMotion('tăng dòng điện lên', 'PHYS_ELECTROMAGNET');
    expect(r?.command.targets?.I).toBe('increase');
  });
  it('S73-04: giảm dòng điện -> I: decrease', () => {
    const r = parseRelativeVoiceMotion('giảm dòng điện xuống', 'PHYS_ELECTROMAGNET');
    expect(r?.command.targets?.I).toBe('decrease');
  });
  it('S73-05: tăng số vòng dây -> N: increase', () => {
    const r = parseRelativeVoiceMotion('tăng số vòng dây lên', 'PHYS_ELECTROMAGNET');
    expect(r?.command.targets?.N).toBe('increase');
  });
  it('S73-06: giảm số vòng dây -> N: decrease', () => {
    const r = parseRelativeVoiceMotion('giảm số vòng dây xuống', 'PHYS_ELECTROMAGNET');
    expect(r?.command.targets?.N).toBe('decrease');
  });
  it('S73-07: trượt sang phải 5 cm -> deltas x: +5', () => {
    const r = parseRelativeVoiceMotion('trượt lõi sắt sang phải 5 cm', 'PHYS_ELECTROMAGNET');
    expect(r?.command.deltas?.x).toBe(5);
  });
  it('S73-08: trượt sang trái 4 cm -> deltas x: -4', () => {
    const r = parseRelativeVoiceMotion('trượt lõi sắt sang trái 4 cm', 'PHYS_ELECTROMAGNET');
    expect(r?.command.deltas?.x).toBe(-4);
  });
  it('S73-09: đặt lại nam châm điện -> x, I, N reset', () => {
    const r = parseRelativeVoiceMotion('đặt lại nam châm điện về mặc định', 'PHYS_ELECTROMAGNET');
    expect(r?.command.targets).toEqual({x: 'reset', I: 'reset', N: 'reset'});
  });
  it('S73-10: tăng độ sâu trên PHYS_FLUID_PRESSURE -> h: increase', () => {
    const r = parseRelativeVoiceMotion('tăng độ sâu lên', 'PHYS_FLUID_PRESSURE');
    expect(r?.command.targets?.h).toBe('increase');
  });
  it('S73-11: giảm độ sâu -> h: decrease', () => {
    const r = parseRelativeVoiceMotion('giảm độ sâu xuống', 'PHYS_FLUID_PRESSURE');
    expect(r?.command.targets?.h).toBe('decrease');
  });
  it('S73-12: độ sâu tối đa -> h: max', () => {
    const r = parseRelativeVoiceMotion('cho độ sâu tối đa', 'PHYS_FLUID_PRESSURE');
    expect(r?.command.targets?.h).toBe('max');
  });
  it('S73-13: độ sâu tối thiểu -> h: min', () => {
    const r = parseRelativeVoiceMotion('cho độ sâu tối thiểu', 'PHYS_FLUID_PRESSURE');
    expect(r?.command.targets?.h).toBe('min');
  });
  it('S73-14: đặt lại tham số trên PHYS_FLUID_PRESSURE -> all reset', () => {
    const r = parseRelativeVoiceMotion('đặt lại tham số', 'PHYS_FLUID_PRESSURE');
    expect(r?.command.targets?.h).toBe('reset');
  });
  it('S73-15: resolveMotionTarget flip đối xứng từ -4 -> +4', () => {
    expect(resolveMotionTarget({key: 'I', min: -10, max: 10, step: 0.5}, -4, 4, 'flip')).toBe(4);
  });
  it('S73-16: resolveMotionTarget flip từ 0 dùng defaultValue', () => {
    expect(resolveMotionTarget({key: 'I', min: -10, max: 10, step: 0.5}, 0, 5, 'flip')).toBe(5);
  });
  it('S73-17: resolveMotionTarget increase trên FLUID_H tăng đúng bước', () => {
    expect(resolveMotionTarget(FLUID_H, 2, 2, 'increase')).toBeGreaterThan(2);
  });
  it('S73-18: resolveMotionTarget decrease trên FLUID_H giảm đúng bước', () => {
    expect(resolveMotionTarget(FLUID_H, 5, 2, 'decrease')).toBeLessThan(5);
  });
  it('S73-19: resolveMotionTarget reset trả về defaultValue', () => {
    expect(resolveMotionTarget(FLUID_H, 9, 2.5, 'reset')).toBe(2.5);
  });
  it('S73-20: resolveMotionTarget center trên thang không đối xứng trả về trung điểm', () => {
    expect(resolveMotionTarget(FLUID_H, 1, 2, 'center')).toBe(5);
  });
});

describe('S74 — Kẹp biên min/max & bước thanh trượt (không vượt biên, không NaN) (20 cases)', () => {
  const clampCases: [string, VoiceControlRange, number, number][] = [
    ['S74-01', EM_X, 99999, 18],
    ['S74-02', EM_X, -99999, -18],
    ['S74-03', EM_X, 18.4, 18],
    ['S74-04', EM_X, -18.4, -18],
    ['S74-05', EM_X, 3.24, 3],
    ['S74-06', EM_X, 3.26, 3.5],
    ['S74-07', FLUID_H, 500, 10],
    ['S74-08', FLUID_H, -500, 0],
    ['S74-09', FLUID_H, 4.74, 4.5],
    ['S74-10', FLUID_H, 4.76, 5],
    ['S74-11', {key: 'rhoO', min: 100, max: 3000, step: 50}, 99999, 3000],
    ['S74-12', {key: 'rhoO', min: 100, max: 3000, step: 50}, -100, 100],
    ['S74-13', {key: 'U', min: 0, max: 24, step: 1}, 1000, 24],
    ['S74-14', {key: 'U', min: 0, max: 24, step: 1}, -20, 0],
    ['S74-15', {key: 'R', min: 1, max: 100, step: 1}, 0, 1],
    ['S74-16', {key: 'k', min: 10, max: 200, step: 5}, 123, 125],
    ['S74-17', {key: 'm', min: 0.1, max: 5, step: 0.1}, 2.34, 2.3],
    ['S74-18', {key: 'g', min: 1, max: 20, step: 0.5}, 9.81, 10],
    ['S74-19', {key: 'theta', min: 5, max: 85, step: 1}, 180, 85],
    ['S74-20', {key: 'theta', min: 5, max: 85, step: 1}, -45, 5],
  ];

  for (const [id, ctl, raw, expected] of clampCases) {
    it(`${id}: snapToControl(${ctl.key}, ${raw}) === ${expected}`, () => {
      const out = snapToControl(ctl, raw);
      expect(Number.isFinite(out)).toBe(true);
      expect(out).toBeGreaterThanOrEqual(ctl.min);
      expect(out).toBeLessThanOrEqual(ctl.max);
      expect(out).toBeCloseTo(expected, 4);
    });
  }
});

describe('S75 — Preemption cắt ngang animation 60fps mượt không giật lùi (20 cases)', () => {
  afterEach(() => {
    cleanup();
    voiceParamBus.reset();
    vi.restoreAllMocks();
  });

  for (let i = 1; i <= 20; i++) {
    const id = `S75-${String(i).padStart(2, '0')}`;
    const startVal = -14 + (i % 5);
    const target1 = 10;
    const target2 = -12 + (i % 4);
    it(`${id}: cắt ngang lệnh trượt tới ${target1} bằng lệnh mới tới ${target2}`, () => {
      let now = 1000;
      let nextFrameId = 1;
      const frames = new Map<number, FrameRequestCallback>();
      const cancelled: number[] = [];

      vi.spyOn(performance, 'now').mockImplementation(() => now);
      vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
        const fid = nextFrameId++;
        frames.set(fid, cb);
        return fid;
      });
      vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((fid) => {
        cancelled.push(fid);
        frames.delete(fid);
      });

      const state = {x: startVal};
      const controls: VoiceControlRange[] = [EM_X];
      const Harness: React.FC = () => {
        useVoiceParams(
          'PHYS_ELECTROMAGNET',
          controls,
          (k, v) => {
            if (k === 'x') state.x = v;
          },
          {
            getCurrent: () => ({...state}),
            getDefaults: () => ({x: -14}),
          },
        );
        return null;
      };

      render(React.createElement(Harness));

      // Bắn lệnh 1: trượt tới target1 trong 1000ms
      act(() => {
        voiceParamBus.animate('PHYS_ELECTROMAGNET', {params: {x: target1}, durationMs: 1000});
      });
      expect(frames.size).toBe(1);

      // Chạy nửa đường (500ms)
      now = 1500;
      const firstBatch = [...frames.entries()];
      frames.clear();
      act(() => {
        for (const [, cb] of firstBatch) cb(now);
      });
      const midVal = state.x;
      expect(midVal).toBeGreaterThan(startVal);

      // Bắn lệnh 2 cắt ngang giữa chừng -> phải cancel RAF cũ
      const cancelBefore = cancelled.length;
      act(() => {
        voiceParamBus.animate('PHYS_ELECTROMAGNET', {params: {x: target2}, durationMs: 1000});
      });
      expect(cancelled.length).toBeGreaterThan(cancelBefore);

      // Hoàn tất lệnh 2 (t = 2600ms)
      now = 2600;
      const secondBatch = [...frames.entries()];
      frames.clear();
      act(() => {
        for (const [, cb] of secondBatch) cb(now);
      });
      expect(state.x).toBeCloseTo(target2, 1);
    });
  }
});

describe('S76 — Quy đổi đơn vị trong tham số mô phỏng vật lý (20 cases)', () => {
  const unitConvCases: [string, number, string, string, number][] = [
    ['S76-01', 20, 'mm', 'm', 0.02],
    ['S76-02', 50, 'cm', 'm', 0.5],
    ['S76-03', 5, 'dm', 'm', 0.5],
    ['S76-04', 150, 'cm', 'm', 1.5],
    ['S76-05', 200, 'mm', 'cm', 20],
    ['S76-06', 500, 'g', 'kg', 0.5],
    ['S76-07', 2500, 'g', 'kg', 2.5],
    ['S76-08', 2, 'km', 'm', 2000],
    ['S76-09', 500, 'mA', 'A', 0.5],
    ['S76-10', 2, 'kV', 'V', 2000],
    ['S76-11', 100, 'mm', 'm', 0.1],
    ['S76-12', 80, 'cm', 'm', 0.8],
  ];

  for (const [id, val, fromU, toU, expected] of unitConvCases) {
    it(`${id}: convert(${val}, ${fromU}, ${toU}) === ${expected}`, () => {
      expect(convert(val, fromU, toU)).toBeCloseTo(expected, 4);
    });
  }

  const speechUnitCases: [string, string, string, string, number][] = [
    ['S76-13', 'đòn bẩy bên trái 80 cm vật 10 kg', 'PHYS_MOMENT_LEVER', 'd1', 0.8],
    ['S76-14', 'đòn bẩy bên phải 150 cm vật 20 kg', 'PHYS_MOMENT_LEVER', 'd2', 1.5],
    ['S76-15', 'lực đẩy ác-si-mét, tăng độ sâu lên 300 cm', 'PHYS_FLUID_PRESSURE', 'h', 3],
    ['S76-16', 'lực đẩy ác-si-mét, độ sâu 50 dm', 'PHYS_FLUID_PRESSURE', 'h', 5],
    ['S76-17', 'lực đẩy ác-si-mét, độ sâu 2 mét', 'PHYS_FLUID_PRESSURE', 'h', 2],
    ['S76-18', 'đòn bẩy bên trái 500 mm vật 5 kg', 'PHYS_MOMENT_LEVER', 'd1', 0.5],
    ['S76-19', 'đòn bẩy bên trái 2 m vật 5000 g', 'PHYS_MOMENT_LEVER', 'm1', 5],
    ['S76-20', 'lực đẩy ác-si-mét, độ sâu 4000 mm', 'PHYS_FLUID_PRESSURE', 'h', 4],
  ];

  for (const [id, text, tid, key, expected] of speechUnitCases) {
    it(`${id}: "${text}" -> ${key} = ${expected}`, () => {
      const r = interpretSpeech(text, tid);
      expect(r).not.toBeNull();
      expect(r!.params[key]).toBeCloseTo(expected, 2);
    });
  }
});

describe('S77 — Chống bẫy đồng âm số trong motion (20 cases)', () => {
  const cases: [string, string, string, string, RelativeOp][] = [
    ['S77-01', 'tăng độ sâu thêm một chút', 'PHYS_FLUID_PRESSURE', 'h', 'increase'],
    ['S77-02', 'tăng độ sâu hơn nữa', 'PHYS_FLUID_PRESSURE', 'h', 'increase'],
    ['S77-03', 'nhấn chìm sâu hơn', 'PHYS_FLUID_PRESSURE', 'h', 'increase'],
    ['S77-04', 'cho vật xuống sâu một ít', 'PHYS_FLUID_PRESSURE', 'h', 'increase'],
    ['S77-05', 'giảm độ sâu xuống một chút', 'PHYS_FLUID_PRESSURE', 'h', 'decrease'],
    ['S77-06', 'độ sâu kịch đáy', 'PHYS_FLUID_PRESSURE', 'h', 'max'],
    ['S77-07', 'độ sâu sát mặt thoáng', 'PHYS_FLUID_PRESSURE', 'h', 'min'],
    ['S77-08', 'đưa độ sâu lên sâu nhất', 'PHYS_FLUID_PRESSURE', 'h', 'max'],
    ['S77-09', 'đặt lại từ đầu', 'PHYS_FLUID_PRESSURE', 'h', 'reset'],
    ['S77-10', 'đẩy cục sắt tiến gần thêm một chút', 'PHYS_ELECTROMAGNET', 'x', 'closer'],
    ['S77-11', 'đưa lõi sắt gần hơn một tí', 'PHYS_ELECTROMAGNET', 'x', 'closer'],
    ['S77-12', 'kéo lõi sắt ra xa một ít', 'PHYS_ELECTROMAGNET', 'x', 'farther'],
    ['S77-13', 'lùi cục sắt ra xa một chút', 'PHYS_ELECTROMAGNET', 'x', 'farther'],
    ['S77-14', 'tăng độ sâu lên một tí', 'PHYS_FLUID_PRESSURE', 'h', 'increase'],
    ['S77-15', 'giảm độ sâu bớt một ít', 'PHYS_FLUID_PRESSURE', 'h', 'decrease'],
    ['S77-16', 'nhích lõi sắt vào một tí', 'PHYS_ELECTROMAGNET', 'x', 'closer'],
    ['S77-17', 'kéo ra xa hơn một chút', 'PHYS_ELECTROMAGNET', 'x', 'farther'],
    ['S77-18', 'chìm sâu thêm một chút', 'PHYS_FLUID_PRESSURE', 'h', 'increase'],
    ['S77-19', 'nổi lên một chút', 'PHYS_FLUID_PRESSURE', 'h', 'decrease'],
    ['S77-20', 'về mặc định từ đầu', 'PHYS_ELECTROMAGNET', 'x', 'reset'],
  ];

  for (const [id, text, tid, key, expOp] of cases) {
    it(`${id}: "${text}" -> ${key}:${expOp} (không có amount=6/1 giả)`, () => {
      const r = parseRelativeVoiceMotion(text, tid);
      expect(r).not.toBeNull();
      expect(r!.command.targets?.[key]).toBe(expOp);
      expect(r!.command.amounts?.[key]).toBeUndefined();
    });
  }
});

describe('S78 — Cập nhật đồng thời nhiều tham số trong 1 câu (20 cases)', () => {
  const cases: [string, string, string, Record<string, number>][] = [
    ['S78-01', 'Lực đẩy ác-si-mét, khối lượng riêng vật 800, chất lỏng 1000', 'PHYS_FLUID_PRESSURE', {rhoO: 800, rho: 1000}],
    ['S78-02', 'Lực đẩy ác-si-mét, khối lượng riêng vật 600, chất lỏng 1200', 'PHYS_FLUID_PRESSURE', {rhoO: 600, rho: 1200}],
    ['S78-03', 'Lực đẩy ác-si-mét, khối lượng riêng vật 900, độ sâu 4 mét', 'PHYS_FLUID_PRESSURE', {rhoO: 900, h: 4}],
    ['S78-04', 'Lực đẩy ác-si-mét, chất lỏng 1000, độ sâu 5 mét', 'PHYS_FLUID_PRESSURE', {rho: 1000, h: 5}],
    ['S78-05', 'Đòn bẩy bên trái 2 m 10 kg, bên phải 4 m 5 kg', 'PHYS_MOMENT_LEVER', {d1: 2, m1: 10, d2: 4, m2: 5}],
    ['S78-06', 'Đòn bẩy bên trái 1 m 20 kg, bên phải 2 m 10 kg', 'PHYS_MOMENT_LEVER', {d1: 1, m1: 20, d2: 2, m2: 10}],
    ['S78-07', 'Đòn bẩy vật A 15 kg cách 1,5 m, vật B 30 kg cách 0,75 m', 'PHYS_MOMENT_LEVER', {m1: 15, d1: 1.5, m2: 30, d2: 0.75}],
    ['S78-08', 'Đòn bẩy bên trái 80 cm 25 kg, bên phải 100 cm 20 kg', 'PHYS_MOMENT_LEVER', {d1: 0.8, m1: 25, d2: 1, m2: 20}],
    ['S78-09', 'Đòn bẩy vật thứ nhất 10 kg 2 m, vật thứ hai 20 kg 1 m', 'PHYS_MOMENT_LEVER', {m1: 10, d1: 2, m2: 20, d2: 1}],
    ['S78-10', 'Đòn bẩy bên phải 3 m 12 kg, bên trái 1,5 m 24 kg', 'PHYS_MOMENT_LEVER', {d2: 3, m2: 12, d1: 1.5, m1: 24}],
    ['S78-11', 'Lực đẩy ác-si-mét, khối lượng riêng vật 700, chất lỏng 1000, độ sâu 3 mét', 'PHYS_FLUID_PRESSURE', {rhoO: 700, rho: 1000, h: 3}],
    ['S78-12', 'Lực đẩy ác-si-mét, khối lượng riêng vật 1500, chất lỏng 1000', 'PHYS_FLUID_PRESSURE', {rhoO: 1500, rho: 1000}],
    ['S78-13', 'Đòn bẩy bên trái 50 cm 40 kg, bên phải 2 m 10 kg', 'PHYS_MOMENT_LEVER', {d1: 0.5, m1: 40, d2: 2, m2: 10}],
    ['S78-14', 'Đòn bẩy bên trái 1,2 m 5 kg, bên phải 0,6 m 10 kg', 'PHYS_MOMENT_LEVER', {d1: 1.2, m1: 5, d2: 0.6, m2: 10}],
    ['S78-15', 'Đòn bẩy hai vật 10 kg và 20 kg, cánh tay đòn 2 m và 1 m', 'PHYS_MOMENT_LEVER', {m1: 10, m2: 20, d1: 2, d2: 1}],
    ['S78-16', 'Lực đẩy ác-si-mét, khối lượng riêng vật 500, chất lỏng 800, độ sâu 2 mét', 'PHYS_FLUID_PRESSURE', {rhoO: 500, rho: 800, h: 2}],
    ['S78-17', 'Lực đẩy ác-si-mét, khối lượng riêng vật 1200, chất lỏng 1000, độ sâu 6 mét', 'PHYS_FLUID_PRESSURE', {rhoO: 1200, rho: 1000, h: 6}],
    ['S78-18', 'Đòn bẩy bên trái 2,5 m 8 kg, bên phải 1 m 20 kg', 'PHYS_MOMENT_LEVER', {d1: 2.5, m1: 8, d2: 1, m2: 20}],
    ['S78-19', 'Đòn bẩy bên trái 3 m 6 kg, bên phải 1,5 m 12 kg', 'PHYS_MOMENT_LEVER', {d1: 3, m1: 6, d2: 1.5, m2: 12}],
    ['S78-20', 'Lực đẩy ác-si-mét, khối lượng riêng vật 400, chất lỏng 1000, độ sâu 1 mét', 'PHYS_FLUID_PRESSURE', {rhoO: 400, rho: 1000, h: 1}],
  ];

  for (const [id, text, tid, expParams] of cases) {
    it(`${id}: "${text}"`, () => {
      const r = interpretSpeech(text, tid);
      expect(r).not.toBeNull();
      expect(r!.templateId).toBe(tid);
      for (const [k, v] of Object.entries(expParams)) {
        expect(r!.params[k]).toBeCloseTo(v, 2);
      }
    });
  }
});

describe('S79 — Phối hợp lệnh giọng nói + kéo tay cancelRef không khóa state (20 cases)', () => {
  afterEach(() => {
    cleanup();
    voiceParamBus.reset();
    vi.restoreAllMocks();
  });

  for (let i = 1; i <= 20; i++) {
    const id = `S79-${String(i).padStart(2, '0')}`;
    const manualDragVal = -10 + (i % 15);
    const voiceAfterVal = 12 - (i % 10);
    it(`${id}: kéo tay tới ${manualDragVal} hủy animation cũ, sau đó giọng nói đặt ${voiceAfterVal} vẫn chạy`, () => {
      let nextFid = 1;
      const frames = new Map<number, FrameRequestCallback>();
      const cancelled: number[] = [];
      vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
        const fid = nextFid++;
        frames.set(fid, cb);
        return fid;
      });
      vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((fid) => {
        cancelled.push(fid);
        frames.delete(fid);
      });

      const state = {x: -14};
      const cancelHolder: {current: ((k?: string) => void) | null} = {current: null};
      const Harness: React.FC = () => {
        useVoiceParams(
          'PHYS_ELECTROMAGNET',
          [EM_X],
          (k, v) => {
            if (k === 'x') state.x = v;
          },
          {
            getCurrent: () => ({...state}),
            getDefaults: () => ({x: -14}),
            cancelRef: cancelHolder,
          },
        );
        return null;
      };

      render(React.createElement(Harness));
      // 1) Bật oscillate bằng giọng nói
      act(() => {
        voiceParamBus.animate('PHYS_ELECTROMAGNET', {targets: {x: 'oscillate'}, durationMs: 6000});
      });
      expect(frames.size).toBe(1);

      // 2) Giáo viên chạm kéo tay (PHYSICS_INTERACTION_STREAM) -> gọi cancelRef & cập nhật trực tiếp
      act(() => {
        cancelHolder.current?.('x');
        state.x = manualDragVal;
      });
      expect(frames.size).toBe(0);
      expect(cancelled.length).toBeGreaterThanOrEqual(1);
      expect(state.x).toBe(manualDragVal);

      // 3) Giọng nói tiếp tục đặt giá trị mới -> không bị khóa state
      act(() => {
        voiceParamBus.publish('PHYS_ELECTROMAGNET', {x: voiceAfterVal});
      });
      expect(state.x).toBe(snapToControl(EM_X, voiceAfterVal));
    });
  }
});

describe('S80 — Dọn sạch animation oscillate & hàng đợi khi unmount / reset / đổi mô hình (20 cases)', () => {
  afterEach(() => {
    cleanup();
    voiceParamBus.reset();
    vi.restoreAllMocks();
  });

  const presetIds = [
    'PHYS_ELECTROMAGNET',
    'PHYS_FLUID_PRESSURE',
    'PHYS_MOMENT_LEVER',
    'PHYS_NEWTON_LAWS',
    'PHYS_SPRING_HOOKE',
    'PHYS_DC_CIRCUIT',
    'PHYS_FARADAY',
    'PHYS_YOUNG_INTERFERENCE',
    'PHYS_LAB_PENDULUM_G',
    'CHEM_KINETICS',
  ];

  for (let i = 0; i < 20; i++) {
    const id = `S80-${String(i + 1).padStart(2, '0')}`;
    const tid = presetIds[i % presetIds.length];
    it(`${id}: dọn sạch RAF & pendingMotions cho ${tid} khi unmount/reset`, () => {
      let nextFid = 1;
      const frames = new Map<number, FrameRequestCallback>();
      vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
        const fid = nextFid++;
        frames.set(fid, cb);
        return fid;
      });
      vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((fid) => {
        frames.delete(fid);
      });

      const ctls = controlsOf(tid);
      const firstCtl = ctls[0] ?? EM_X;
      const state: Record<string, number> = {[firstCtl.key]: firstCtl.min};

      const Harness: React.FC = () => {
        useVoiceParams(
          tid,
          ctls.length ? ctls : [EM_X],
          (k, v) => {
            state[k] = v;
          },
          {
            getCurrent: () => ({...state}),
            getDefaults: () => ({[firstCtl.key]: firstCtl.min}),
          },
        );
        return null;
      };

      const {unmount} = render(React.createElement(Harness));
      act(() => {
        voiceParamBus.animate(tid, {targets: {[firstCtl.key]: 'oscillate'}, durationMs: 6000});
      });
      expect(frames.size).toBe(1);

      // Unmount mô hình (đổi sang mô hình khác) → toàn bộ RAF phải bị hủy sạch
      unmount();
      expect(frames.size).toBe(0);

      // Queue rồi reset() → subscriber mới không nhận lệnh cũ
      voiceParamBus.animate(tid, {targets: {[firstCtl.key]: 'max'}, durationMs: 500});
      voiceParamBus.reset(tid);
      const spy = vi.fn();
      const unsub = voiceParamBus.subscribeMotion(tid, spy);
      expect(spy).not.toHaveBeenCalled();
      unsub();
    });
  }
});
