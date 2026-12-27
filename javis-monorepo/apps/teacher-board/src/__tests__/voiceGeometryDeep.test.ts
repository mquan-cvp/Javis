import {describe, expect, it} from 'vitest';
import {parseGeometryProblem, parseRichestGeometry, type GeoScene} from '../utils/geometryProblem';
import {layoutGeo} from '../utils/geoTools';
import type {V3} from '../utils/solids';

// ------------------------------------------------------------------ Math & invariant helpers
const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot3 = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len3 = (v: V3): number => Math.hypot(v[0], v[1], v[2]);
const dist3 = (a: V3, b: V3): number => len3(sub3(a, b));
const mid3 = (a: V3, b: V3): V3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];

/** |cos(angle(u, v))| — approaches 0 when u ⊥ v, approaches 1 when u ∥ v. */
const absCos = (u: V3, v: V3): number => {
  const lu = len3(u);
  const lv = len3(v);
  if (lu < 1e-9 || lv < 1e-9) return NaN;
  return Math.abs(dot3(u, v)) / (lu * lv);
};

/** Perpendicular distance from point P to infinite line AB. */
const distPointToLine = (p: V3, a: V3, b: V3): number => {
  const ab = sub3(b, a);
  const lab = len3(ab);
  if (lab < 1e-9) return NaN;
  const ap = sub3(p, a);
  const cx = ap[1] * ab[2] - ap[2] * ab[1];
  const cy = ap[2] * ab[0] - ap[0] * ab[2];
  const cz = ap[0] * ab[1] - ap[1] * ab[0];
  return Math.hypot(cx, cy, cz) / lab;
};

const assertAllFinite = (scene: GeoScene) => {
  for (const [name, p] of Object.entries(scene.pts)) {
    expect(Number.isFinite(p[0]), `${name}.x finite`).toBe(true);
    expect(Number.isFinite(p[1]), `${name}.y finite`).toBe(true);
    expect(Number.isFinite(p[2]), `${name}.z finite`).toBe(true);
  }
  for (const c of scene.circles ?? []) {
    expect(Number.isFinite(c.center[0]), `circle ${c.label} cx finite`).toBe(true);
    expect(Number.isFinite(c.center[1]), `circle ${c.label} cy finite`).toBe(true);
    expect(Number.isFinite(c.center[2]), `circle ${c.label} cz finite`).toBe(true);
    expect(Number.isFinite(c.r) && c.r > 1e-4, `circle ${c.label} r > 0`).toBe(true);
  }
};

const assertDistinct = (scene: GeoScene, names: string[], minDist = 1e-2) => {
  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
      const a = scene.pts[names[i]];
      const b = scene.pts[names[j]];
      expect(a, `point ${names[i]} exists`).toBeDefined();
      expect(b, `point ${names[j]} exists`).toBeDefined();
      expect(dist3(a, b), `dist(${names[i]}, ${names[j]}) > ${minDist}`).toBeGreaterThan(minDist);
    }
  }
};

const hasSegment = (scene: GeoScene, a: string, b: string): boolean => {
  const match = (p: string, q: string) => (p === a && q === b) || (p === b && q === a);
  return scene.edges.some(([p, q]) => match(p, q)) || scene.aux.some(([p, q]) => match(p, q));
};

/**
 * Simulates the exact multi-turn chaining logic of `tryVoiceGeometry` in SmartboardCanvas.tsx:
 * - If `parseRichestGeometry([text])` parses as a standalone scene, it starts/replaces the current figure.
 * - Otherwise, it chains `${current.src}; ${text}` and accepts it if the scene grew.
 */
function simulateVoiceChain(utterances: string[]): {
  current: {scene: GeoScene; src: string} | null;
  steps: {text: string; accepted: boolean; scene: GeoScene | null}[];
} {
  let current: {scene: GeoScene; src: string} | null = null;
  const steps: {text: string; accepted: boolean; scene: GeoScene | null}[] = [];

  for (const text of utterances) {
    const direct = parseRichestGeometry([text]);
    if (direct) {
      current = direct;
      steps.push({text, accepted: true, scene: current.scene});
      continue;
    }
    if (current) {
      const prev = current.scene;
      const combined: string = `${current.src}; ${text}`;
      const merged = parseRichestGeometry([combined]);
      if (merged) {
        const grew =
          Object.keys(merged.scene.pts).length > Object.keys(prev.pts).length ||
          merged.scene.edges.length > prev.edges.length ||
          merged.scene.aux.length > prev.aux.length ||
          merged.scene.parts.length > prev.parts.length ||
          (merged.scene.circles?.length ?? 0) > (prev.circles?.length ?? 0);
        if (grew) {
          current = {scene: merged.scene, src: combined};
          steps.push({text, accepted: true, scene: current.scene});
          continue;
        }
      }
    }
    steps.push({text, accepted: false, scene: current?.scene ?? null});
  }
  return {current, steps};
}

// ================================================================== GROUP 1: Basic shapes & Vietnamese variants
describe('Group 1 — Basic shapes & Vietnamese variants', () => {
  it('1.1 Tam giác thường ABC', () => {
    const res = parseRichestGeometry(['Cho tam giác ABC']);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    expect(Object.keys(sc.pts).sort()).toEqual(['A', 'B', 'C']);
    assertDistinct(sc, ['A', 'B', 'C']);
    expect(hasSegment(sc, 'A', 'B')).toBe(true);
    expect(hasSegment(sc, 'B', 'C')).toBe(true);
    expect(hasSegment(sc, 'C', 'A')).toBe(true);
  });

  it('1.2 Tam giác vuông tại A', () => {
    const res = parseRichestGeometry(['Cho tam giác ABC vuông tại A']);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    assertDistinct(sc, ['A', 'B', 'C']);
    expect(absCos(sub3(sc.pts.B, sc.pts.A), sub3(sc.pts.C, sc.pts.A))).toBeLessThan(1e-2);
  });

  it('1.3 Tam giác cân tại A', () => {
    const res = parseRichestGeometry(['Cho tam giác ABC cân tại A']);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    assertDistinct(sc, ['A', 'B', 'C']);
    expect(Math.abs(dist3(sc.pts.A, sc.pts.B) - dist3(sc.pts.A, sc.pts.C))).toBeLessThan(1e-2);
  });

  it('1.4 Tam giác đều ABC', () => {
    const res = parseRichestGeometry(['Cho tam giác ABC đều']);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    assertDistinct(sc, ['A', 'B', 'C']);
    const ab = dist3(sc.pts.A, sc.pts.B);
    const bc = dist3(sc.pts.B, sc.pts.C);
    const ca = dist3(sc.pts.C, sc.pts.A);
    expect(Math.abs(ab - bc)).toBeLessThan(1e-2);
    expect(Math.abs(bc - ca)).toBeLessThan(1e-2);
  });

  it('1.5 Hình thang vuông ABCD vuông tại A và D', () => {
    const res = parseRichestGeometry(['Cho hình thang vuông ABCD vuông tại A và D']);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    assertDistinct(sc, ['A', 'B', 'C', 'D']);
    // AB ∥ CD and AD ⊥ AB
    expect(absCos(sub3(sc.pts.B, sc.pts.A), sub3(sc.pts.C, sc.pts.D))).toBeGreaterThan(1 - 1e-2);
    expect(absCos(sub3(sc.pts.D, sc.pts.A), sub3(sc.pts.B, sc.pts.A))).toBeLessThan(1e-2);
  });

  it('1.6 Hình thang cân ABCD đáy lớn CD', () => {
    const res = parseRichestGeometry(['Cho hình thang cân ABCD đáy lớn CD']);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    assertDistinct(sc, ['A', 'B', 'C', 'D']);
    expect(absCos(sub3(sc.pts.B, sc.pts.A), sub3(sc.pts.C, sc.pts.D))).toBeGreaterThan(1 - 1e-2);
    expect(Math.abs(dist3(sc.pts.A, sc.pts.D) - dist3(sc.pts.B, sc.pts.C))).toBeLessThan(1e-2);
  });

  it('1.7 Hình bình hành ABCD', () => {
    const res = parseRichestGeometry(['Cho hình bình hành ABCD']);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    assertDistinct(sc, ['A', 'B', 'C', 'D']);
    expect(absCos(sub3(sc.pts.B, sc.pts.A), sub3(sc.pts.C, sc.pts.D))).toBeGreaterThan(1 - 1e-2);
    expect(absCos(sub3(sc.pts.D, sc.pts.A), sub3(sc.pts.C, sc.pts.B))).toBeGreaterThan(1 - 1e-2);
    expect(Math.abs(dist3(sc.pts.A, sc.pts.B) - dist3(sc.pts.C, sc.pts.D))).toBeLessThan(1e-2);
  });

  it('1.8 Hình thoi ABCD', () => {
    const res = parseRichestGeometry(['Cho hình thoi ABCD']);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    assertDistinct(sc, ['A', 'B', 'C', 'D']);
    const ab = dist3(sc.pts.A, sc.pts.B);
    expect(Math.abs(dist3(sc.pts.B, sc.pts.C) - ab)).toBeLessThan(1e-2);
    expect(Math.abs(dist3(sc.pts.C, sc.pts.D) - ab)).toBeLessThan(1e-2);
    expect(Math.abs(dist3(sc.pts.D, sc.pts.A) - ab)).toBeLessThan(1e-2);
    expect(absCos(sub3(sc.pts.C, sc.pts.A), sub3(sc.pts.D, sc.pts.B))).toBeLessThan(1e-2);
  });

  it('1.9 Hình chữ nhật ABCD', () => {
    const res = parseRichestGeometry(['Cho hình chữ nhật ABCD']);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    assertDistinct(sc, ['A', 'B', 'C', 'D']);
    expect(absCos(sub3(sc.pts.B, sc.pts.A), sub3(sc.pts.D, sc.pts.A))).toBeLessThan(1e-2);
    expect(absCos(sub3(sc.pts.C, sc.pts.B), sub3(sc.pts.A, sc.pts.B))).toBeLessThan(1e-2);
    expect(Math.abs(dist3(sc.pts.A, sc.pts.B) - dist3(sc.pts.C, sc.pts.D))).toBeLessThan(1e-2);
  });

  it('1.10 Hình vuông ABCD', () => {
    const res = parseRichestGeometry(['Cho hình vuông ABCD']);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    assertDistinct(sc, ['A', 'B', 'C', 'D']);
    const ab = dist3(sc.pts.A, sc.pts.B);
    expect(Math.abs(dist3(sc.pts.B, sc.pts.C) - ab)).toBeLessThan(1e-2);
    expect(absCos(sub3(sc.pts.B, sc.pts.A), sub3(sc.pts.D, sc.pts.A))).toBeLessThan(1e-2);
  });

  it('1.11 Đường tròn tâm O bán kính R', () => {
    const res = parseRichestGeometry(['Cho đường tròn tâm O bán kính R']);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    expect(sc.pts.O).toBeDefined();
    expect(sc.circles?.length ?? 0).toBeGreaterThanOrEqual(1);
    expect(dist3(sc.circles![0].center, sc.pts.O)).toBeLessThan(1e-2);
  });

  it('1.12 Hình tròn tâm O bán kính 3 (khẩu ngữ "hình tròn")', () => {
    const res = parseRichestGeometry(['Cho hình tròn tâm O bán kính 3']);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    expect(sc.pts.O).toBeDefined();
    expect(sc.circles?.length ?? 0).toBeGreaterThanOrEqual(1);
    expect(dist3(sc.circles![0].center, sc.pts.O)).toBeLessThan(1e-2);
  });

  it('1.13 Tứ giác ABCD', () => {
    const res = parseRichestGeometry(['Cho tứ giác ABCD']);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    expect(Object.keys(sc.pts).sort()).toEqual(['A', 'B', 'C', 'D']);
    assertDistinct(sc, ['A', 'B', 'C', 'D']);
  });
});

// ================================================================== GROUP 2: Multi-turn sequential construction
describe('Group 2 — Multi-turn sequential construction', () => {
  it('2.1 Chuỗi 5 câu tam giác vuông → đường cao → trung điểm → trung trực → đường tròn đường kính AH', () => {
    const {current, steps} = simulateVoiceChain([
      'Cho tam giác ABC vuông tại A',
      'Kẻ đường cao AH',
      'Gọi M là trung điểm BC',
      'Kẻ đường trung trực của BC cắt AC tại D',
      'Vẽ đường tròn đường kính AH',
    ]);
    expect(steps.every((s) => s.accepted)).toBe(true);
    expect(current).not.toBeNull();
    const sc = current!.scene;
    assertAllFinite(sc);
    for (const n of ['A', 'B', 'C', 'H', 'M', 'D']) {
      expect(sc.pts[n], `point ${n} present`).toBeDefined();
    }
    // Right angle at A & altitude AH ⊥ BC
    expect(absCos(sub3(sc.pts.B, sc.pts.A), sub3(sc.pts.C, sc.pts.A))).toBeLessThan(1e-2);
    expect(absCos(sub3(sc.pts.H, sc.pts.A), sub3(sc.pts.C, sc.pts.B))).toBeLessThan(1e-2);
    expect(distPointToLine(sc.pts.H, sc.pts.B, sc.pts.C)).toBeLessThan(1e-2);
    // M is midpoint of BC
    expect(dist3(sc.pts.M, mid3(sc.pts.B, sc.pts.C))).toBeLessThan(1e-2);
    // D lies on AC and DB = DC (on perpendicular bisector of BC)
    expect(distPointToLine(sc.pts.D, sc.pts.A, sc.pts.C)).toBeLessThan(1e-2);
    expect(Math.abs(dist3(sc.pts.D, sc.pts.B) - dist3(sc.pts.D, sc.pts.C))).toBeLessThan(1e-2);
    // Circle with diameter AH
    const ahMid = mid3(sc.pts.A, sc.pts.H);
    const ahR = dist3(sc.pts.A, sc.pts.H) / 2;
    const hasDiamCircle = (sc.circles ?? []).some(
      (c) => dist3(c.center, ahMid) < 1e-2 && Math.abs(c.r - ahR) < 1e-2
    );
    expect(hasDiamCircle).toBe(true);
  });

  it('2.2 Chuỗi 4 câu trung tuyến & trọng tâm G', () => {
    const {current, steps} = simulateVoiceChain([
      'Cho tam giác ABC',
      'Gọi M là trung điểm của BC',
      'Gọi N là trung điểm của AC',
      'Gọi G là giao điểm của AM và BN',
    ]);
    expect(steps.every((s) => s.accepted)).toBe(true);
    const sc = current!.scene;
    assertAllFinite(sc);
    expect(dist3(sc.pts.M, mid3(sc.pts.B, sc.pts.C))).toBeLessThan(1e-2);
    expect(dist3(sc.pts.N, mid3(sc.pts.A, sc.pts.C))).toBeLessThan(1e-2);
    const centroid: V3 = [
      (sc.pts.A[0] + sc.pts.B[0] + sc.pts.C[0]) / 3,
      (sc.pts.A[1] + sc.pts.B[1] + sc.pts.C[1]) / 3,
      (sc.pts.A[2] + sc.pts.B[2] + sc.pts.C[2]) / 3,
    ];
    expect(sc.pts.G).toBeDefined();
    expect(dist3(sc.pts.G, centroid)).toBeLessThan(1e-2);
  });

  it('2.3 Chuỗi 4 câu đường tròn → điểm ngoài → tiếp tuyến → nối OA', () => {
    const {current, steps} = simulateVoiceChain([
      'Cho đường tròn tâm O bán kính R',
      'Lấy điểm A nằm ngoài đường tròn (O)',
      'Kẻ tiếp tuyến AB với đường tròn (O) tại tiếp điểm B',
      'Nối OA',
    ]);
    expect(steps.every((s) => s.accepted)).toBe(true);
    const sc = current!.scene;
    assertAllFinite(sc);
    expect(sc.pts.O).toBeDefined();
    expect(sc.pts.A).toBeDefined();
    expect(sc.pts.B).toBeDefined();
    const circ = sc.circles![0];
    expect(Math.abs(dist3(sc.pts.B, circ.center) - circ.r)).toBeLessThan(1e-2);
    expect(absCos(sub3(sc.pts.B, sc.pts.O), sub3(sc.pts.A, sc.pts.B))).toBeLessThan(1e-2);
    expect(hasSegment(sc, 'O', 'A')).toBe(true);
  });

  it('2.4 Chuỗi 3 câu hình vuông → tâm O → trung điểm M của AB', () => {
    const {current, steps} = simulateVoiceChain([
      'Cho hình vuông ABCD',
      'Gọi O là giao điểm của AC và BD',
      'Gọi M là trung điểm của AB',
    ]);
    expect(steps.every((s) => s.accepted)).toBe(true);
    const sc = current!.scene;
    assertAllFinite(sc);
    expect(sc.pts.O).toBeDefined();
    expect(sc.pts.M).toBeDefined();
    expect(dist3(sc.pts.O, mid3(sc.pts.A, sc.pts.C))).toBeLessThan(1e-2);
    expect(dist3(sc.pts.M, mid3(sc.pts.A, sc.pts.B))).toBeLessThan(1e-2);
  });

  it('2.5 Chuỗi 3 câu hình chữ nhật → đường cao BH ⊥ AC → trung điểm I của BH', () => {
    const {current, steps} = simulateVoiceChain([
      'Cho hình chữ nhật ABCD',
      'Kẻ BH vuông góc với AC tại H',
      'Gọi I là trung điểm của BH',
    ]);
    expect(steps.every((s) => s.accepted)).toBe(true);
    const sc = current!.scene;
    assertAllFinite(sc);
    expect(sc.pts.H).toBeDefined();
    expect(sc.pts.I).toBeDefined();
    expect(distPointToLine(sc.pts.H, sc.pts.A, sc.pts.C)).toBeLessThan(1e-2);
    expect(absCos(sub3(sc.pts.H, sc.pts.B), sub3(sc.pts.C, sc.pts.A))).toBeLessThan(1e-2);
    expect(dist3(sc.pts.I, mid3(sc.pts.B, sc.pts.H))).toBeLessThan(1e-2);
  });

  it('2.6 Bắt đầu hình cơ bản mới sẽ thay thế sạch hình cũ', () => {
    const {current, steps} = simulateVoiceChain([
      'Cho tam giác ABC vuông tại A',
      'Kẻ đường cao AH',
      'Cho hình thoi MNPQ',
    ]);
    expect(steps.every((s) => s.accepted)).toBe(true);
    const sc = current!.scene;
    assertAllFinite(sc);
    expect(Object.keys(sc.pts).sort()).toEqual(['M', 'N', 'P', 'Q']);
    expect(sc.pts.A).toBeUndefined();
    expect(sc.pts.H).toBeUndefined();
  });
});

// ================================================================== GROUP 3: Detailed geometric constraints
describe('Group 3 — Detailed geometric constraints', () => {
  it('3.1 Phân giác trong AD của góc A', () => {
    const res = parseRichestGeometry(['Cho tam giác ABC, kẻ đường phân giác AD của góc A']);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    expect(sc.pts.D).toBeDefined();
    expect(distPointToLine(sc.pts.D, sc.pts.B, sc.pts.C)).toBeLessThan(1e-2);
    // Angle bisector theorem: BD / DC = AB / AC
    const ratioSides = dist3(sc.pts.A, sc.pts.B) / dist3(sc.pts.A, sc.pts.C);
    const ratioSegs = dist3(sc.pts.B, sc.pts.D) / dist3(sc.pts.D, sc.pts.C);
    expect(Math.abs(ratioSides - ratioSegs)).toBeLessThan(2e-2);
  });

  it('3.2 Đường trung tuyến AM', () => {
    const res = parseRichestGeometry(['Cho tam giác ABC, kẻ đường trung tuyến AM']);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    expect(sc.pts.M).toBeDefined();
    expect(dist3(sc.pts.M, mid3(sc.pts.B, sc.pts.C))).toBeLessThan(1e-2);
    expect(hasSegment(sc, 'A', 'M')).toBe(true);
  });

  it('3.3 Đường cao AH vuông góc với BC', () => {
    const res = parseRichestGeometry(['Cho tam giác ABC, kẻ đường cao AH vuông góc với BC']);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    expect(sc.pts.H).toBeDefined();
    expect(distPointToLine(sc.pts.H, sc.pts.B, sc.pts.C)).toBeLessThan(1e-2);
    expect(absCos(sub3(sc.pts.H, sc.pts.A), sub3(sc.pts.C, sc.pts.B))).toBeLessThan(1e-2);
  });

  it('3.4 Đường thẳng song song: qua M kẻ đường thẳng song song BC cắt AC tại N', () => {
    const res = parseRichestGeometry([
      'Cho tam giác ABC, gọi M là trung điểm AB, qua M kẻ đường thẳng song song với BC cắt AC tại N',
    ]);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    expect(sc.pts.M).toBeDefined();
    expect(sc.pts.N).toBeDefined();
    expect(distPointToLine(sc.pts.N, sc.pts.A, sc.pts.C)).toBeLessThan(1e-2);
    expect(absCos(sub3(sc.pts.N, sc.pts.M), sub3(sc.pts.C, sc.pts.B))).toBeGreaterThan(1 - 1e-2);
    expect(dist3(sc.pts.N, mid3(sc.pts.A, sc.pts.C))).toBeLessThan(1e-2);
  });

  it('3.5 Đường thẳng vuông góc tại điểm cho trước: qua M kẻ vuông góc BC cắt AC tại D', () => {
    const res = parseRichestGeometry([
      'Cho tam giác ABC, gọi M là trung điểm BC, qua M kẻ đường thẳng vuông góc với BC cắt AC tại D',
    ]);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    expect(sc.pts.M).toBeDefined();
    expect(sc.pts.D).toBeDefined();
    expect(distPointToLine(sc.pts.D, sc.pts.A, sc.pts.C)).toBeLessThan(1e-2);
    expect(absCos(sub3(sc.pts.D, sc.pts.M), sub3(sc.pts.C, sc.pts.B))).toBeLessThan(1e-2);
  });

  it('3.6 Hai tiếp tuyến MA, MB từ điểm M nằm ngoài đường tròn (O)', () => {
    const res = parseRichestGeometry([
      'Cho đường tròn tâm O bán kính R, từ điểm M nằm ngoài đường tròn kẻ hai tiếp tuyến MA, MB với đường tròn',
    ]);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    expect(sc.pts.M).toBeDefined();
    expect(sc.pts.A).toBeDefined();
    expect(sc.pts.B).toBeDefined();
    const c = sc.circles![0];
    expect(Math.abs(dist3(sc.pts.A, c.center) - c.r)).toBeLessThan(1e-2);
    expect(Math.abs(dist3(sc.pts.B, c.center) - c.r)).toBeLessThan(1e-2);
    expect(absCos(sub3(sc.pts.A, sc.pts.O), sub3(sc.pts.M, sc.pts.A))).toBeLessThan(1e-2);
    expect(absCos(sub3(sc.pts.B, sc.pts.O), sub3(sc.pts.M, sc.pts.B))).toBeLessThan(1e-2);
    expect(Math.abs(dist3(sc.pts.M, sc.pts.A) - dist3(sc.pts.M, sc.pts.B))).toBeLessThan(1e-2);
  });

  it('3.7 Giao điểm 2 đường chéo AC và BD của hình thang', () => {
    const res = parseRichestGeometry([
      'Cho hình thang ABCD đáy lớn CD, gọi I là giao điểm của AC và BD',
    ]);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    expect(sc.pts.I).toBeDefined();
    expect(distPointToLine(sc.pts.I, sc.pts.A, sc.pts.C)).toBeLessThan(1e-2);
    expect(distPointToLine(sc.pts.I, sc.pts.B, sc.pts.D)).toBeLessThan(1e-2);
  });

  it('3.8 Đường tròn ngoại tiếp tam giác ABC', () => {
    const res = parseRichestGeometry(['Cho tam giác ABC, vẽ đường tròn ngoại tiếp tam giác ABC']);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    expect(sc.circles?.length ?? 0).toBeGreaterThanOrEqual(1);
    const c = sc.circles![0];
    expect(Math.abs(dist3(sc.pts.A, c.center) - c.r)).toBeLessThan(1e-2);
    expect(Math.abs(dist3(sc.pts.B, c.center) - c.r)).toBeLessThan(1e-2);
    expect(Math.abs(dist3(sc.pts.C, c.center) - c.r)).toBeLessThan(1e-2);
  });

  it('3.9 Đường tròn nội tiếp tam giác ABC', () => {
    const res = parseRichestGeometry(['Cho tam giác ABC, vẽ đường tròn nội tiếp tam giác ABC']);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    expect(sc.circles?.length ?? 0).toBeGreaterThanOrEqual(1);
    const c = sc.circles![0];
    expect(Math.abs(distPointToLine(c.center, sc.pts.A, sc.pts.B) - c.r)).toBeLessThan(1e-2);
    expect(Math.abs(distPointToLine(c.center, sc.pts.B, sc.pts.C) - c.r)).toBeLessThan(1e-2);
    expect(Math.abs(distPointToLine(c.center, sc.pts.C, sc.pts.A) - c.r)).toBeLessThan(1e-2);
  });

  it('3.10 Chia tỉ lệ đoạn thẳng: M thuộc AB sao cho AM = 2MB', () => {
    const res = parseRichestGeometry(['Cho tam giác ABC, lấy điểm M thuộc AB sao cho AM = 2MB']);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    expect(sc.pts.M).toBeDefined();
    expect(distPointToLine(sc.pts.M, sc.pts.A, sc.pts.B)).toBeLessThan(1e-2);
    const ratio = dist3(sc.pts.A, sc.pts.M) / dist3(sc.pts.M, sc.pts.B);
    expect(Math.abs(ratio - 2)).toBeLessThan(2e-2);
  });
});

// ================================================================== GROUP 4: Vietnamese STT noise & mispronunciations
describe('Group 4 — Vietnamese STT noise & mispronunciations', () => {
  it('4.1 "tam giác ABC zông tại a" (STT nhầm vuông → zông)', () => {
    const res = parseRichestGeometry(['Cho tam giác ABC zông tại a']);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    assertDistinct(sc, ['A', 'B', 'C']);
    expect(absCos(sub3(sc.pts.B, sc.pts.A), sub3(sc.pts.C, sc.pts.A))).toBeLessThan(1e-2);
  });

  it('4.2 "chung điểm" (STT nhầm trung điểm → chung điểm)', () => {
    const res = parseRichestGeometry(['Cho tam giác ABC, gọi M là chung điểm BC']);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    expect(sc.pts.M).toBeDefined();
    expect(dist3(sc.pts.M, mid3(sc.pts.B, sc.pts.C))).toBeLessThan(1e-2);
  });

  it('4.3 "đường kao" (STT nhầm đường cao → đường kao)', () => {
    const res = parseRichestGeometry(['Cho tam giác ABC, kẻ đường kao AH']);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    expect(sc.pts.H).toBeDefined();
    expect(distPointToLine(sc.pts.H, sc.pts.B, sc.pts.C)).toBeLessThan(1e-2);
    expect(absCos(sub3(sc.pts.H, sc.pts.A), sub3(sc.pts.C, sc.pts.B))).toBeLessThan(1e-2);
  });

  it('4.4 "tiếp tiến" (STT nhầm tiếp tuyến → tiếp tiến)', () => {
    const res = parseRichestGeometry([
      'Cho đường tròn tâm O bán kính R, từ A nằm ngoài đường tròn kẻ tiếp tiến AB với đường tròn',
    ]);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    expect(sc.pts.A).toBeDefined();
    expect(sc.pts.B).toBeDefined();
    const c = sc.circles![0];
    expect(Math.abs(dist3(sc.pts.B, c.center) - c.r)).toBeLessThan(1e-2);
    expect(absCos(sub3(sc.pts.B, sc.pts.O), sub3(sc.pts.A, sc.pts.B))).toBeLessThan(1e-2);
  });

  it('4.5 "song xong" (STT nhầm song song → song xong)', () => {
    const res = parseRichestGeometry([
      'Cho tam giác ABC, M là trung điểm AB, qua M kẻ đường thẳng song xong BC cắt AC tại N',
    ]);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    expect(sc.pts.N).toBeDefined();
    expect(absCos(sub3(sc.pts.N, sc.pts.M), sub3(sc.pts.C, sc.pts.B))).toBeGreaterThan(1 - 1e-2);
  });

  it('4.6 "bán kinh" (STT thiếu dấu bán kính → bán kinh)', () => {
    const res = parseRichestGeometry(['Cho đường tròn tâm O bán kinh 4']);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    expect(sc.pts.O).toBeDefined();
    expect(sc.circles?.length ?? 0).toBeGreaterThanOrEqual(1);
  });

  it('4.7 "hình bình hanh" (STT thiếu dấu hình bình hành → hình bình hanh)', () => {
    const res = parseRichestGeometry(['Cho hình bình hanh ABCD']);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    assertDistinct(sc, ['A', 'B', 'C', 'D']);
    expect(absCos(sub3(sc.pts.B, sc.pts.A), sub3(sc.pts.C, sc.pts.D))).toBeGreaterThan(1 - 1e-2);
    expect(absCos(sub3(sc.pts.D, sc.pts.A), sub3(sc.pts.C, sc.pts.B))).toBeGreaterThan(1 - 1e-2);
  });

  it('4.8 "cắt b c tại hát" (STT tách chữ cái + đọc tên chữ H là "hát")', () => {
    const res = parseRichestGeometry(['Cho tam giác ABC, kẻ đường cao từ A cắt b c tại hát']);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    expect(sc.pts.H).toBeDefined();
    expect(distPointToLine(sc.pts.H, sc.pts.B, sc.pts.C)).toBeLessThan(1e-2);
    expect(absCos(sub3(sc.pts.H, sc.pts.A), sub3(sc.pts.C, sc.pts.B))).toBeLessThan(1e-2);
  });

  it('4.9 Đánh vần tách chữ cái thường: "tam giác a b c vuông tại a"', () => {
    const res = parseRichestGeometry(['tam giác a b c vuông tại a']);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    assertDistinct(sc, ['A', 'B', 'C']);
    expect(absCos(sub3(sc.pts.B, sc.pts.A), sub3(sc.pts.C, sc.pts.A))).toBeLessThan(1e-2);
  });

  it('4.10 Viết thường không dấu: "tam giac abc vuong tai a"', () => {
    const res = parseRichestGeometry(['tam giac abc vuong tai a']);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    assertDistinct(sc, ['A', 'B', 'C']);
    expect(absCos(sub3(sc.pts.B, sc.pts.A), sub3(sc.pts.C, sc.pts.A))).toBeLessThan(1e-2);
  });

  it('4.11 Tiếng đệm & câu nói tự nhiên của giáo viên ("thầy ơi ... đi", "à ừm ... nhé")', () => {
    const cRes = parseRichestGeometry(['thầy ơi cho hình tròn tâm O bán kính 3 đi']);
    expect(cRes).not.toBeNull();
    assertAllFinite(cRes!.scene);
    expect(cRes!.scene.pts.O).toBeDefined();
    expect(cRes!.scene.circles?.length ?? 0).toBeGreaterThanOrEqual(1);

    const {current, steps} = simulateVoiceChain([
      'Cho tam giác ABC vuông tại A',
      'à ừm thầy vẽ thêm đường cao AH nhé',
    ]);
    expect(steps[1].accepted).toBe(true);
    const sc = current!.scene;
    assertAllFinite(sc);
    expect(sc.pts.H).toBeDefined();
    expect(absCos(sub3(sc.pts.H, sc.pts.A), sub3(sc.pts.C, sc.pts.B))).toBeLessThan(1e-2);
  });
});

// ================================================================== GROUP 5: Mathematical & Display Invariants
describe('Group 5 — Mathematical & Display Invariants', () => {
  it('5.1 Toàn bộ tọa độ đỉnh và bán kính đường tròn hữu hạn (không NaN/Infinity)', () => {
    const prompts = [
      'Cho tam giác ABC vuông tại A, kẻ đường cao AH, vẽ đường tròn ngoại tiếp tam giác ABC',
      'Cho hình thang cân ABCD đáy lớn CD, gọi I là giao điểm AC và BD',
      'Cho đường tròn tâm O bán kính R, từ M nằm ngoài đường tròn kẻ tiếp tuyến MA, MB',
      'Cho hình chóp S.ABCD có đáy là hình vuông, SA vuông góc với đáy',
    ];
    for (const p of prompts) {
      const res = parseRichestGeometry([p]);
      expect(res, p).not.toBeNull();
      assertAllFinite(res!.scene);
    }
  });

  it('5.2 Bất biến vuông góc: |dot(u, v)| / (|u||v|) < 1e-2 cho góc vuông và đường cao', () => {
    const res = parseRichestGeometry(['Cho tam giác ABC vuông tại A, kẻ đường cao AH']);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    expect(absCos(sub3(sc.pts.B, sc.pts.A), sub3(sc.pts.C, sc.pts.A))).toBeLessThan(1e-2);
    expect(absCos(sub3(sc.pts.H, sc.pts.A), sub3(sc.pts.C, sc.pts.B))).toBeLessThan(1e-2);
  });

  it('5.3 Bất biến trung điểm chính xác (< 1e-2) cho cả 3 cạnh tam giác', () => {
    const res = parseRichestGeometry([
      'Cho tam giác ABC, gọi M là trung điểm BC, N là trung điểm AC, P là trung điểm AB',
    ]);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    expect(dist3(sc.pts.M, mid3(sc.pts.B, sc.pts.C))).toBeLessThan(1e-2);
    expect(dist3(sc.pts.N, mid3(sc.pts.A, sc.pts.C))).toBeLessThan(1e-2);
    expect(dist3(sc.pts.P, mid3(sc.pts.A, sc.pts.B))).toBeLessThan(1e-2);
  });

  it('5.4 Bất biến điểm thuộc đường tròn: |dist(P, O) - R| < 1e-2', () => {
    const res = parseRichestGeometry([
      'Cho đường tròn tâm O bán kính R, lấy hai điểm A và B thuộc đường tròn (O)',
    ]);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    const c = sc.circles![0];
    expect(sc.pts.A).toBeDefined();
    expect(sc.pts.B).toBeDefined();
    expect(Math.abs(dist3(sc.pts.A, c.center) - c.r)).toBeLessThan(1e-2);
    expect(Math.abs(dist3(sc.pts.B, c.center) - c.r)).toBeLessThan(1e-2);
    expect(dist3(sc.pts.A, sc.pts.B)).toBeGreaterThan(1e-2);
  });

  it('5.5 Bất biến khung chiếu layoutGeo hữu hạn, hợp lý và đỉnh phân biệt không chập nhau', () => {
    const res = parseRichestGeometry([
      'Cho tam giác ABC vuông tại A; kẻ đường cao AH; gọi M là trung điểm BC',
    ]);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertDistinct(sc, ['A', 'B', 'C', 'H', 'M']);
    const layout = layoutGeo(sc, sc.parts.length - 1, {x: 440, y: 140});
    expect(Number.isFinite(layout.ax)).toBe(true);
    expect(Number.isFinite(layout.ay)).toBe(true);
    expect(Number.isFinite(layout.w) && layout.w > 20 && layout.w < 3000).toBe(true);
    expect(Number.isFinite(layout.h) && layout.h > 20 && layout.h < 3000).toBe(true);
    for (const v of layout.sketch.verts) {
      expect(Number.isFinite(v.x) && Number.isFinite(v.y)).toBe(true);
    }
  });

  it('5.6 Không tự bịa thêm đỉnh không được yêu cầu', () => {
    const tri = parseRichestGeometry(['Cho tam giác ABC']);
    expect(tri).not.toBeNull();
    expect(Object.keys(tri!.scene.pts).sort()).toEqual(['A', 'B', 'C']);

    const circ = parseRichestGeometry(['Cho hình tròn tâm O bán kính R']);
    expect(circ).not.toBeNull();
    expect(Object.keys(circ!.scene.pts)).toEqual(['O']);
  });
});

// ================================================================== GROUP 6: Edge cases & Reset
describe('Group 6 — Edge cases & Reset', () => {
  it('6.1 Tham chiếu điểm không tồn tại ("M là trung điểm của XY" trên tam giác ABC) không crash và không sinh NaN', () => {
    const parsed = parseGeometryProblem('Cho tam giác ABC; gọi M là trung điểm của XY');
    expect(parsed.scene).not.toBeNull();
    assertAllFinite(parsed.scene!);
    assertDistinct(parsed.scene!, ['A', 'B', 'C']);
  });

  it('6.2 Lặp lại cùng một mệnh đề đã vẽ ("Kẻ đường cao AH" 2 lần) vẫn ổn định và hữu hạn', () => {
    const res = parseRichestGeometry(['Cho tam giác ABC; kẻ đường cao AH; kẻ đường cao AH']);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    expect(sc.pts.H).toBeDefined();
    expect(absCos(sub3(sc.pts.H, sc.pts.A), sub3(sc.pts.C, sc.pts.B))).toBeLessThan(1e-2);
    const layout = layoutGeo(sc, sc.parts.length - 1, {x: 440, y: 140});
    expect(Number.isFinite(layout.w) && layout.w > 20).toBe(true);
  });

  it('6.3 Câu nối tiếp có từ đệm lịch sự ("bây giờ em lấy D là trung điểm AB nhé")', () => {
    const {current, steps} = simulateVoiceChain([
      'Cho tam giác ABC',
      'bây giờ em lấy D là trung điểm AB nhé',
    ]);
    expect(steps[1].accepted).toBe(true);
    const sc = current!.scene;
    assertAllFinite(sc);
    expect(sc.pts.D).toBeDefined();
    expect(dist3(sc.pts.D, mid3(sc.pts.A, sc.pts.B))).toBeLessThan(1e-2);
  });

  it('6.4 Chuyển sang đề mới ("Cho hình vuông MNPQ") sau khi đang dựng tam giác', () => {
    const {current, steps} = simulateVoiceChain([
      'Cho tam giác ABC vuông tại A',
      'Gọi M là trung điểm BC',
      'Cho hình vuông MNPQ',
    ]);
    expect(steps.every((s) => s.accepted)).toBe(true);
    const sc = current!.scene;
    assertAllFinite(sc);
    expect(Object.keys(sc.pts).sort()).toEqual(['M', 'N', 'P', 'Q']);
    const mn = dist3(sc.pts.M, sc.pts.N);
    expect(Math.abs(dist3(sc.pts.N, sc.pts.P) - mn)).toBeLessThan(1e-2);
    expect(absCos(sub3(sc.pts.N, sc.pts.M), sub3(sc.pts.Q, sc.pts.M))).toBeLessThan(1e-2);
  });

  it('6.5 Câu Toán/Vật lý/Hóa học không phải hình học KHÔNG bị nhận nhầm là hình học', () => {
    const nonGeo = [
      'y = sin(2x)',
      'mở lực đẩy ascimet',
      'đòn bẩy cánh tay đòn 50 cm',
      'Fe + HCl -> FeCl2 + H2',
      'giải phương trình x^2 - 5x + 6 = 0',
    ];
    for (const utt of nonGeo) {
      expect(parseRichestGeometry([utt]), `should not parse as geometry: "${utt}"`).toBeNull();
    }
  });
});

// ================================================================== GROUP 7: Round 2 Adversarial Regression & Overfitting Checks
describe('Group 7 — Round 2 Adversarial Regression & Overfitting Checks', () => {
  it('7.1 Biến thể STT mới chưa thấy: "phân dác", "bánh kính", và đọc tên chữ cái ("mờ", "bê xê")', () => {
    const bis = parseRichestGeometry(['Cho tam giác ABC, kẻ phân dác trong AD']);
    expect(bis).not.toBeNull();
    assertAllFinite(bis!.scene);
    expect(bis!.scene.pts.D).toBeDefined();
    expect(distPointToLine(bis!.scene.pts.D, bis!.scene.pts.B, bis!.scene.pts.C)).toBeLessThan(1e-2);
    const ratioSides = dist3(bis!.scene.pts.A, bis!.scene.pts.B) / dist3(bis!.scene.pts.A, bis!.scene.pts.C);
    const ratioSegs = dist3(bis!.scene.pts.B, bis!.scene.pts.D) / dist3(bis!.scene.pts.D, bis!.scene.pts.C);
    expect(Math.abs(ratioSides - ratioSegs)).toBeLessThan(2e-2);

    const circ = parseRichestGeometry(['Cho đường tròn tâm O bánh kính 4']);
    expect(circ).not.toBeNull();
    assertAllFinite(circ!.scene);
    expect(circ!.scene.pts.O).toBeDefined();
    expect(circ!.scene.circles?.length ?? 0).toBeGreaterThanOrEqual(1);

    const mid = parseRichestGeometry(['Cho tam giác ABC, gọi mờ là trung điểm bê xê']);
    expect(mid).not.toBeNull();
    assertAllFinite(mid!.scene);
    expect(mid!.scene.pts.M).toBeDefined();
    expect(dist3(mid!.scene.pts.M, mid3(mid!.scene.pts.B, mid!.scene.pts.C))).toBeLessThan(1e-2);
  });

  it('7.2 Chuỗi đường tròn + nhiều điểm trên đường tròn + dây cung + trung điểm → OI ⊥ MN', () => {
    const {current, steps} = simulateVoiceChain([
      'Cho đường tròn tâm O bán kính 4',
      'Trên đường tròn (O) lấy hai điểm M, N',
      'Gọi I là trung điểm của MN',
      'Nối OI',
    ]);
    expect(steps.every((s) => s.accepted)).toBe(true);
    expect(current).not.toBeNull();
    const sc = current!.scene;
    assertAllFinite(sc);
    const c = sc.circles![0];
    expect(sc.pts.M).toBeDefined();
    expect(sc.pts.N).toBeDefined();
    expect(sc.pts.I).toBeDefined();
    expect(Math.abs(dist3(sc.pts.M, c.center) - c.r)).toBeLessThan(1e-2);
    expect(Math.abs(dist3(sc.pts.N, c.center) - c.r)).toBeLessThan(1e-2);
    expect(dist3(sc.pts.M, sc.pts.N)).toBeGreaterThan(1e-2);
    expect(dist3(sc.pts.I, mid3(sc.pts.M, sc.pts.N))).toBeLessThan(1e-2);
    expect(absCos(sub3(sc.pts.I, sc.pts.O), sub3(sc.pts.N, sc.pts.M))).toBeLessThan(1e-2);
    expect(hasSegment(sc, 'O', 'I')).toBe(true);
  });

  it('7.3 Chuỗi tam giác + "Vẽ đường tròn đường kính AH" phải giữ nguyên A, B, C, H và dựng đúng đường tròn', () => {
    const {current, steps} = simulateVoiceChain([
      'Cho tam giác ABC vuông tại A',
      'Kẻ đường cao AH',
      'Vẽ đường tròn đường kính AH',
    ]);
    expect(steps.every((s) => s.accepted)).toBe(true);
    expect(current).not.toBeNull();
    const sc = current!.scene;
    assertAllFinite(sc);
    for (const n of ['A', 'B', 'C', 'H']) {
      expect(sc.pts[n], `point ${n} preserved`).toBeDefined();
    }
    const ahMid = mid3(sc.pts.A, sc.pts.H);
    const ahR = dist3(sc.pts.A, sc.pts.H) / 2;
    const hasDiamCircle = (sc.circles ?? []).some(
      (c) => dist3(c.center, ahMid) < 1e-2 && Math.abs(c.r - ahR) < 1e-2
    );
    expect(hasDiamCircle).toBe(true);
  });

  it('7.4 Chuỗi 3 câu đường tròn → điểm ngoài A → hai tiếp tuyến AB, AC', () => {
    const {current, steps} = simulateVoiceChain([
      'Cho đường tròn tâm O bán kính 3',
      'Lấy điểm A nằm ngoài đường tròn (O)',
      'Kẻ hai tiếp tuyến AB, AC tới đường tròn (O)',
    ]);
    expect(steps.every((s) => s.accepted)).toBe(true);
    expect(current).not.toBeNull();
    const sc = current!.scene;
    assertAllFinite(sc);
    for (const n of ['O', 'A', 'B', 'C']) {
      expect(sc.pts[n], `point ${n} present`).toBeDefined();
    }
    const c = sc.circles![0];
    expect(Math.abs(dist3(sc.pts.B, c.center) - c.r)).toBeLessThan(1e-2);
    expect(Math.abs(dist3(sc.pts.C, c.center) - c.r)).toBeLessThan(1e-2);
    expect(absCos(sub3(sc.pts.B, sc.pts.O), sub3(sc.pts.A, sc.pts.B))).toBeLessThan(1e-2);
    expect(absCos(sub3(sc.pts.C, sc.pts.O), sub3(sc.pts.A, sc.pts.C))).toBeLessThan(1e-2);
    expect(Math.abs(dist3(sc.pts.A, sc.pts.B) - dist3(sc.pts.A, sc.pts.C))).toBeLessThan(1e-2);
  });

  it('7.5 Chặn mảnh quan hệ đứng lẻ không tự bịa hình gốc ("Lấy điểm A nằm ngoài đường tròn (O)", "D là trung điểm của AB")', () => {
    expect(parseRichestGeometry(['Lấy điểm A nằm ngoài đường tròn (O)'])).toBeNull();
    expect(parseRichestGeometry(['D là trung điểm của AB'])).toBeNull();
  });

  it('7.6 Chuỗi nhiều câu kết hợp từ đệm + nhiều lỗi STT liên tiếp', () => {
    const {current, steps} = simulateVoiceChain([
      'à ừm thầy vẽ tam giác a b c zông tại a nhé',
      'bây giờ kẻ đường kao từ a cắt b c tại hát',
      'gọi mờ là chung điểm của b c',
    ]);
    expect(steps.every((s) => s.accepted)).toBe(true);
    expect(current).not.toBeNull();
    const sc = current!.scene;
    assertAllFinite(sc);
    for (const n of ['A', 'B', 'C', 'H', 'M']) {
      expect(sc.pts[n], `point ${n} present`).toBeDefined();
    }
    expect(absCos(sub3(sc.pts.B, sc.pts.A), sub3(sc.pts.C, sc.pts.A))).toBeLessThan(1e-2);
    expect(absCos(sub3(sc.pts.H, sc.pts.A), sub3(sc.pts.C, sc.pts.B))).toBeLessThan(1e-2);
    expect(dist3(sc.pts.M, mid3(sc.pts.B, sc.pts.C))).toBeLessThan(1e-2);
  });

  it('7.7 Hình học không gian 3D bằng giọng nói: hình chóp S.ABCD đáy hình vuông, SA ⊥ đáy', () => {
    const res = parseRichestGeometry(['Cho hình chóp S.ABCD có đáy là hình vuông, SA vuông góc đáy']);
    expect(res).not.toBeNull();
    const sc = res!.scene;
    assertAllFinite(sc);
    expect(sc.dim).toBe(3);
    assertDistinct(sc, ['S', 'A', 'B', 'C', 'D']);
    expect(absCos(sub3(sc.pts.S, sc.pts.A), sub3(sc.pts.B, sc.pts.A))).toBeLessThan(1e-2);
    expect(absCos(sub3(sc.pts.S, sc.pts.A), sub3(sc.pts.D, sc.pts.A))).toBeLessThan(1e-2);
  });
});
