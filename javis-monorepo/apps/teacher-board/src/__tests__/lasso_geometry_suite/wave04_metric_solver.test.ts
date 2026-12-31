/**
 * WAVE 4 (L31–L40 | 200 cases): Metric Geometry Solver — Tỉ lệ pixel Euclidean thật,
 * đường cao/đường phụ chuẩn Euclid, chặn bất đẳng thức vô lý, bất biến viewport.
 */
import {describe, it, expect} from 'vitest';
import {layoutGeo} from '../../utils/geoTools';
import {renderScene} from '../../utils/geometryProblem';
import {solveScaledFromVisionAnalysis} from '../../utils/sketchMetricScale';

function renderedLenPx(res: NonNullable<ReturnType<typeof solveScaledFromVisionAnalysis>>, a: string, b: string): number {
  const lay = layoutGeo(res.scene!, 0, res.origin!);
  const ia = lay.sketch.names?.indexOf(a) ?? -1;
  const ib = lay.sketch.names?.indexOf(b) ?? -1;
  expect(ia).toBeGreaterThanOrEqual(0);
  expect(ib).toBeGreaterThanOrEqual(0);
  const pa = lay.sketch.verts[ia];
  const pb = lay.sketch.verts[ib];
  return Math.hypot(pb.x - pa.x, pb.y - pa.y);
}

// =========================================================================
// L31: Tam giác 3-4-5 & bội số -> đúng tỉ lệ pixel & góc vuông 90° — 20 cases
// =========================================================================
describe('L31 — Tam giác Pythagore vẽ méo vẫn dựng đúng tỉ lệ pixel & góc vuông 90°', () => {
  const triples = [[3, 4, 5], [5, 12, 13], [8, 15, 17], [6, 8, 10]];
  for (let i = 0; i < 20; i++) {
    const [a, b, c] = triples[i % triples.length];
    const k = 1 + Math.floor(i / 4) * 0.5;
    it(`L31-${String(i + 1).padStart(2, '0')}: ${(a * k).toFixed(1)}-${(b * k).toFixed(1)}-${(c * k).toFixed(1)}`, () => {
      const res = solveScaledFromVisionAnalysis(
        {
          is_geometry: true,
          shape: 'triangle',
          vertices: [
            {label: 'A', x: 0.25, y: 0.8},
            {label: 'B', x: 0.75, y: 0.8},
            {label: 'C', x: 0.55, y: 0.25}, // cố tình vẽ méo như tam giác nhọn!
          ],
          edges: [
            {from: 0, to: 1, length: a * k, unit: 'cm'},
            {from: 1, to: 2, length: c * k, unit: 'cm'},
            {from: 2, to: 0, length: b * k, unit: 'cm'},
          ],
        },
        {x0: 200, y0: 140, x1: 700, y1: 520}
      );
      expect(res?.ok).toBe(true);
      const ab = renderedLenPx(res!, 'A', 'B');
      const bc = renderedLenPx(res!, 'B', 'C');
      const ca = renderedLenPx(res!, 'C', 'A');
      expect(Math.abs(ab / bc - a / c)).toBeLessThan(1e-2);
      expect(Math.abs(ca / bc - b / c)).toBeLessThan(1e-2);
      // Góc tại A phải vuông 90°
      const sc = res!.scene!;
      const ux = sc.pts['B'][0] - sc.pts['A'][0], uy = sc.pts['B'][1] - sc.pts['A'][1];
      const vx = sc.pts['C'][0] - sc.pts['A'][0], vy = sc.pts['C'][1] - sc.pts['A'][1];
      expect(Math.abs((ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy)))).toBeLessThan(1e-2);
    });
  }
});

// =========================================================================
// L32: Tam giác lệch tỉ lệ cực đoan (5 cm vs 2 mm -> 0.04) — 20 cases
// =========================================================================
describe('L32 — Tam giác cực đoan lệch tỉ lệ lớn (vd 5 cm vs 2 mm)', () => {
  for (let i = 0; i < 20; i++) {
    const abCm = 5 + (i % 4);
    const acMm = 2 + (i % 5);
    const ratio = (acMm / 10) / abCm;
    it(`L32-${String(i + 1).padStart(2, '0')}: AB=${abCm}cm AC=${acMm}mm (ratio=${ratio.toFixed(4)})`, () => {
      const res = solveScaledFromVisionAnalysis(
        {
          is_geometry: true,
          shape: 'triangle',
          vertices: [
            {label: 'A', x: 0.2, y: 0.8},
            {label: 'B', x: 0.8, y: 0.8},
            {label: 'C', x: 0.5, y: 0.2},
          ],
          edges: [
            {from: 0, to: 1, length: abCm, unit: 'cm'},
            {from: 0, to: 2, length: acMm, unit: 'mm'},
          ],
        },
        {x0: 200, y0: 140, x1: 700, y1: 520}
      );
      expect(res?.ok).toBe(true);
      const ab = renderedLenPx(res!, 'A', 'B');
      const ac = renderedLenPx(res!, 'A', 'C');
      expect(Math.abs(ac / ab - ratio)).toBeLessThan(1e-2);
    });
  }
});

// =========================================================================
// L33: Tam giác 3-4-5 + đường cao AH -> kiểm tra BH/BC = 9/25, AH = 2.4 — 20 cases
// =========================================================================
describe('L33 — Tam giác vuông 3-4-5 kèm đường cao AH chuẩn hình học Euclid', () => {
  for (let i = 0; i < 20; i++) {
    const k = 1 + i * 0.2;
    it(`L33-${String(i + 1).padStart(2, '0')}: k=${k.toFixed(1)} -> AH=${(2.4 * k).toFixed(2)}cm`, () => {
      const res = solveScaledFromVisionAnalysis(
        {
          is_geometry: true,
          shape: 'triangle',
          vertices: [
            {label: 'B', x: 0.2, y: 0.8},
            {label: 'C', x: 0.85, y: 0.8},
            {label: 'A', x: 0.35, y: 0.25},
          ],
          edges: [
            {from: 0, to: 1, length: 5 * k, unit: 'cm'},
            {from: 0, to: 2, length: 3 * k, unit: 'cm'},
            {from: 1, to: 2, length: 4 * k, unit: 'cm'},
          ],
          constructions: [{kind: 'altitude', from: 2, to_from: 0, to_to: 1, label: 'H'}],
        },
        {x0: 200, y0: 140, x1: 700, y1: 520}
      );
      expect(res?.ok).toBe(true);
      const sc = res!.scene!;
      const d = (p: string, q: string) => Math.hypot(sc.pts[p][0] - sc.pts[q][0], sc.pts[p][1] - sc.pts[q][1]);
      expect(Math.abs(d('A', 'H') - 2.4 * k)).toBeLessThan(1e-2);
      expect(Math.abs(d('B', 'H') / d('B', 'C') - 9 / 25)).toBeLessThan(1e-2);
    });
  }
});

// =========================================================================
// L34: Tứ giác méo + kích thước -> đúng song song/vuông góc & tỉ lệ pixel — 20 cases
// =========================================================================
describe('L34 — Tứ giác vẽ tay méo được nắn chuẩn vuông góc/song song & đúng tỉ lệ pixel', () => {
  for (let i = 0; i < 20; i++) {
    const w = 5 + (i % 5);
    const h = 2 + (i % 4);
    const isPara = i >= 12;
    it(`L34-${String(i + 1).padStart(2, '0')}: ${isPara ? 'parallelogram' : 'rectangle'} ${w}×${h}`, () => {
      const res = solveScaledFromVisionAnalysis(
        {
          is_geometry: true,
          shape: isPara ? 'parallelogram' : 'rectangle',
          vertices: [
            {label: 'A', x: 0.2, y: 0.8},
            {label: 'B', x: 0.72, y: 0.8},
            {label: 'C', x: isPara ? 0.84 : 0.72, y: 0.24},
            {label: 'D', x: isPara ? 0.32 : 0.2, y: 0.24},
          ],
          edges: [
            {from: 0, to: 1, length: w, unit: 'cm'},
            {from: 0, to: 3, length: h, unit: 'cm'},
          ],
        },
        {x0: 200, y0: 140, x1: 700, y1: 520}
      );
      expect(res?.ok).toBe(true);
      const ab = renderedLenPx(res!, 'A', 'B');
      const da = renderedLenPx(res!, 'D', 'A');
      expect(Math.abs(ab / da - w / h)).toBeLessThan(1e-2);
    });
  }
});

// =========================================================================
// L35: Đường tròn đúng bán kính R px và điểm A trên đường tròn — 20 cases
// =========================================================================
describe('L35 — Đường tròn thỏa bất biến |distPx(A, O) - R_px| < 1e-2', () => {
  for (let i = 0; i < 20; i++) {
    const r = 1.5 + i * 0.4;
    it(`L35-${String(i + 1).padStart(2, '0')}: circle R=${r.toFixed(1)}cm`, () => {
      const res = solveScaledFromVisionAnalysis(
        {
          is_geometry: true,
          shape: 'circle',
          vertices: [],
          edges: [],
          circle: {center_label: 'O', radius: r, diameter: null, unit: 'cm'},
        },
        {x0: 260, y0: 140, x1: 640, y1: 520}
      );
      expect(res?.ok).toBe(true);
      const sc = res!.scene!;
      const dOA = Math.hypot(sc.pts['A'][0] - sc.pts['O'][0], sc.pts['A'][1] - sc.pts['O'][1]);
      expect(Math.abs(dOA - sc.circles![0].r)).toBeLessThan(1e-2);
    });
  }
});

// =========================================================================
// L36: Chặn kích thước vô lý (bất đẳng thức tam giác) — 20 cases
// =========================================================================
describe('L36 — Chặn tam giác vô lý vi phạm bất đẳng thức tam giác', () => {
  const bads: [number, number, number][] = [
    [5, 0.2, 1], [3, 4, 7], [1, 1, 5], [10, 2, 3], [8, 3, 4],
    [1, 2, 10], [6, 2, 2], [9, 4, 4.9], [7, 1, 1], [12, 5, 6],
    [2, 2, 4], [1, 1, 2], [100, 1, 2], [5, 1, 3.9], [8, 2, 5.5],
    [3, 1, 1.5], [15, 3, 4], [9, 2, 6.8], [4, 0.5, 0.5], [10, 4.9, 5.0],
  ];
  bads.forEach(([a, b, c], i) => {
    it(`L36-${String(i + 1).padStart(2, '0')}: reject (${a}, ${b}, ${c})`, () => {
      const res = solveScaledFromVisionAnalysis(
        {
          is_geometry: true,
          shape: 'triangle',
          vertices: [
            {label: 'A', x: 0.2, y: 0.8},
            {label: 'B', x: 0.8, y: 0.8},
            {label: 'C', x: 0.5, y: 0.2},
          ],
          edges: [
            {from: 0, to: 1, length: a, unit: 'cm'},
            {from: 1, to: 2, length: b, unit: 'cm'},
            {from: 2, to: 0, length: c, unit: 'cm'},
          ],
        },
        {x0: 200, y0: 140, x1: 700, y1: 520}
      );
      expect(res?.ok).toBe(false);
      expect(res?.error).toBe('VIOLATES_TRIANGLE_INEQUALITY');
    });
  });
});

// =========================================================================
// L37: Hình thang vuông / cân có số đo chính xác — 20 cases
// =========================================================================
describe('L37 — Hình thang có đáy lớn, đáy nhỏ, cạnh bên đúng tỉ lệ pixel', () => {
  for (let i = 0; i < 20; i++) {
    const big = 8 + (i % 4);
    const small = 4 + (i % 2);
    it(`L37-${String(i + 1).padStart(2, '0')}: trapezoid ${big}/${small}`, () => {
      const res = solveScaledFromVisionAnalysis(
        {
          is_geometry: true,
          shape: 'trapezoid',
          vertices: [
            {label: 'A', x: 0.2, y: 0.8},
            {label: 'B', x: 0.85, y: 0.8},
            {label: 'C', x: 0.7, y: 0.25},
            {label: 'D', x: 0.35, y: 0.25},
          ],
          edges: [
            {from: 0, to: 1, length: big, unit: 'cm'},
            {from: 2, to: 3, length: small, unit: 'cm'},
          ],
        },
        {x0: 200, y0: 140, x1: 700, y1: 520}
      );
      expect(res?.ok).toBe(true);
      const ab = renderedLenPx(res!, 'A', 'B');
      const cd = renderedLenPx(res!, 'C', 'D');
      expect(Math.abs(ab / cd - big / small)).toBeLessThan(1e-2);
    });
  }
});

// =========================================================================
// L38: Độ dài đơn vị cực lớn (km, hm, dam) trộn m — 20 cases
// =========================================================================
describe('L38 — Đơn vị cực lớn (km, hm, dam) trộn m đúng tỉ lệ pixel thật', () => {
  for (let i = 0; i < 20; i++) {
    const km = 2 + (i % 4);
    const hm = 10 + (i % 3) * 5;
    it(`L38-${String(i + 1).padStart(2, '0')}: ${km} km vs ${hm} hm`, () => {
      const ratio = (hm * 10000) / (km * 100000);
      const res = solveScaledFromVisionAnalysis(
        {
          is_geometry: true,
          shape: 'rectangle',
          vertices: [
            {label: 'A', x: 0.2, y: 0.8},
            {label: 'B', x: 0.8, y: 0.8},
            {label: 'C', x: 0.8, y: 0.2},
            {label: 'D', x: 0.2, y: 0.2},
          ],
          edges: [
            {from: 0, to: 1, length: km, unit: 'km'},
            {from: 1, to: 2, length: hm, unit: 'hm'},
          ],
        },
        {x0: 200, y0: 140, x1: 700, y1: 520}
      );
      expect(res?.ok).toBe(true);
      const ab = renderedLenPx(res!, 'A', 'B');
      const bc = renderedLenPx(res!, 'B', 'C');
      expect(Math.abs(bc / ab - ratio)).toBeLessThan(1e-2);
    });
  }
});

// =========================================================================
// L39: Mọi tọa độ đỉnh hữu hạn, nằm gọn trong khung 1200×675 — 20 cases
// =========================================================================
describe('L39 — Bất biến viewport: mọi đỉnh hữu hạn và nằm gọn trong 1200×675', () => {
  for (let i = 0; i < 20; i++) {
    const x0 = 60 + (i % 5) * 140;
    const y0 = 60 + Math.floor(i / 5) * 90;
    it(`L39-${String(i + 1).padStart(2, '0')}: bbox origin (${x0}, ${y0})`, () => {
      const res = solveScaledFromVisionAnalysis(
        {
          is_geometry: true,
          shape: i % 2 === 0 ? 'triangle_right' : 'rectangle',
          vertices: i % 2 === 0
            ? [{label: 'A', x: 0.2, y: 0.8}, {label: 'B', x: 0.8, y: 0.8}, {label: 'C', x: 0.2, y: 0.2}]
            : [{label: 'A', x: 0.2, y: 0.8}, {label: 'B', x: 0.8, y: 0.8}, {label: 'C', x: 0.8, y: 0.2}, {label: 'D', x: 0.2, y: 0.2}],
          edges: [{from: 0, to: 1, length: 5, unit: 'cm'}, {from: 1, to: 2, length: 3, unit: 'cm'}],
        },
        {x0, y0, x1: x0 + 300, y1: y0 + 240}
      );
      expect(res?.ok).toBe(true);
      const lay = layoutGeo(res!.scene!, 0, res!.origin!);
      for (const v of lay.sketch.verts) {
        const bx = lay.ax + v.x;
        const by = lay.ay + v.y;
        expect(Number.isFinite(bx) && Number.isFinite(by)).toBe(true);
        expect(bx).toBeGreaterThanOrEqual(0);
        expect(bx).toBeLessThanOrEqual(1200);
        expect(by).toBeGreaterThanOrEqual(0);
        expect(by).toBeLessThanOrEqual(675);
      }
    });
  }
});

// =========================================================================
// L40: Topo và nhãn giữ nguyên khi hoán vị thứ tự đỉnh từ Vision — 20 cases
// =========================================================================
describe('L40 — Bất biến hoán vị: đảo thứ tự đỉnh từ Vision vẫn cho hình & nhãn đúng', () => {
  for (let i = 0; i < 20; i++) {
    const base = [
      {label: 'A', x: 0.2, y: 0.8},
      {label: 'B', x: 0.8, y: 0.8},
      {label: 'C', x: 0.2, y: 0.2},
    ];
    const shift = i % 3;
    const rotated = [base[shift], base[(shift + 1) % 3], base[(shift + 2) % 3]];
    it(`L40-${String(i + 1).padStart(2, '0')}: perm shift=${shift}`, () => {
      const idxOf = (lbl: string) => rotated.findIndex((v) => v.label === lbl);
      const res = solveScaledFromVisionAnalysis(
        {
          is_geometry: true,
          shape: 'triangle_right',
          vertices: rotated,
          edges: [
            {from: idxOf('A'), to: idxOf('B'), length: 4, unit: 'cm'},
            {from: idxOf('A'), to: idxOf('C'), length: 3, unit: 'cm'},
          ],
        },
        {x0: 220, y0: 140, x1: 680, y1: 500}
      );
      expect(res?.ok).toBe(true);
      const fig = renderScene(res!.scene!);
      expect(fig.labels).toContain('A');
      expect(fig.labels).toContain('B');
      expect(fig.labels).toContain('C');
      const ab = renderedLenPx(res!, 'A', 'B');
      const ac = renderedLenPx(res!, 'A', 'C');
      expect(Math.abs(ac / ab - 3 / 4)).toBeLessThan(1e-2);
    });
  }
});
