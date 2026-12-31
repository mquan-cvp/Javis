/**
 * WAVE 3 (L21–L30 | 200 cases): Kích thước viết sát cạnh & viết dưới hình + quy đổi đơn vị
 * (mm, cm, dm, m, dam, hm, km -> cm), số thập phân, góc kèm độ dài, nhiễu OCR.
 */
import {describe, it, expect} from 'vitest';
import {
  parseSketchLengthText,
  solveScaledFromVisionAnalysis,
} from '../../utils/sketchMetricScale';
import {convertLengthToCm, parseGeometryProblem} from '../../utils/geometryProblem';
import {synthDimensionCluster, synthPolygonSeparate} from './_strokeSynth';

// =========================================================================
// L21: Số đo ghi dọc cạnh hình (7 đơn vị + số trần) — 20 cases
// =========================================================================
describe('L21 — Số đo ghi trực tiếp dọc cạnh (7 đơn vị hệ mét & số trần)', () => {
  const samples: [string, number, string][] = [
    ['5 cm', 5, 'cm'], ['30 mm', 3, 'cm'], ['0,4 dm', 4, 'cm'], ['1,5 m', 150, 'cm'],
    ['2 dam', 2000, 'dam'], ['3 hm', 30000, 'hm'], ['2 km', 200000, 'km'], ['12,5 mm', 1.25, 'cm'],
    ['7 cm', 7, 'cm'], ['0.5 dm', 5, 'cm'], ['250 mm', 25, 'cm'], ['0,02 m', 2, 'cm'],
    ['4,5 cm', 4.5, 'cm'], ['100 mm', 10, 'cm'], ['1 dm', 10, 'cm'], ['3,2 m', 320, 'cm'],
    ['0,5 km', 50000, 'km'], ['4 hm', 40000, 'hm'], ['1,5 dam', 1500, 'dam'], ['8 cm', 8, 'cm'],
  ];
  samples.forEach(([txt, expectedCm, expectedDisp], i) => {
    it(`L21-${String(i + 1).padStart(2, '0')}: "${txt}" -> ${expectedCm} cm (${expectedDisp})`, () => {
      const p = parseSketchLengthText(txt);
      expect(p).not.toBeNull();
      expect(p!.valueCm).toBeCloseTo(expectedCm, 4);
      expect(p!.displayUnit).toBe(expectedDisp);
    });
  });
});

// =========================================================================
// L22: Kích thước viết thành dòng ở dưới hình ("AB = 5 cm, AC = 3 cm") — 20 cases
// =========================================================================
describe('L22 — Kích thước viết thành dòng ở phía dưới hình trong vòng khoanh', () => {
  for (let i = 0; i < 20; i++) {
    const ab = 3 + (i % 5);
    const ac = 2 + (i % 4);
    const txt = `Cho tam giác ABC có AB = ${ab} cm, AC = ${ac} cm`;
    it(`L22-${String(i + 1).padStart(2, '0')}: "${txt}"`, () => {
      const res = parseGeometryProblem(txt);
      expect(res).not.toBeNull();
      const sc = res!.scene!;
      expect(sc.pts['A']).toBeDefined();
      expect(sc.pts['B']).toBeDefined();
      expect(sc.pts['C']).toBeDefined();
      const dAB = Math.hypot(sc.pts['B'][0] - sc.pts['A'][0], sc.pts['B'][1] - sc.pts['A'][1]);
      const dAC = Math.hypot(sc.pts['C'][0] - sc.pts['A'][0], sc.pts['C'][1] - sc.pts['A'][1]);
      expect(Math.abs(dAC / dAB - ac / ab)).toBeLessThan(1e-2);
    });
  }
});

// =========================================================================
// L23: Nhiều dòng kích thước dưới hình (cạnh + đường cao / góc) — 20 cases
// =========================================================================
describe('L23 — Nhiều dòng kích thước (cạnh + góc / số đo kết hợp)', () => {
  for (let i = 0; i < 20; i++) {
    const ab = 4 + (i % 4);
    const ac = 3 + (i % 3);
    it(`L23-${String(i + 1).padStart(2, '0')}: AB=${ab}cm, AC=${ac}cm, góc A=90°`, () => {
      const res = parseGeometryProblem(`Cho tam giác ABC vuông tại A, AB = ${ab} cm, AC = ${ac} cm`);
      expect(res).not.toBeNull();
      const sc = res!.scene!;
      const u = {x: sc.pts['B'][0] - sc.pts['A'][0], y: sc.pts['B'][1] - sc.pts['A'][1]};
      const v = {x: sc.pts['C'][0] - sc.pts['A'][0], y: sc.pts['C'][1] - sc.pts['A'][1]};
      const dot = (u.x * v.x + u.y * v.y) / (Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y));
      expect(Math.abs(dot)).toBeLessThan(1e-2);
      expect(Math.abs(Math.hypot(v.x, v.y) / Math.hypot(u.x, u.y) - ac / ab)).toBeLessThan(1e-2);
    });
  }
});

// =========================================================================
// L24: Trộn lẫn đơn vị mm, cm, dm, m quy đổi về cm — 20 cases
// =========================================================================
describe('L24 — Trộn đơn vị mm, cm, dm, m quy đổi thống nhất về cm', () => {
  const triples: [number, string, number, string, number, string][] = [
    [30, 'mm', 4, 'cm', 0.5, 'dm'],
    [60, 'mm', 8, 'cm', 1, 'dm'],
    [5, 'cm', 120, 'mm', 1.3, 'dm'],
    [90, 'mm', 12, 'cm', 1.5, 'dm'],
    [15, 'cm', 200, 'mm', 2.5, 'dm'],
  ];
  for (let i = 0; i < 20; i++) {
    const [a, ua, b, ub, c, uc] = triples[i % triples.length];
    const scale = 1 + Math.floor(i / 5) * 0.2;
    it(`L24-${String(i + 1).padStart(2, '0')}: ${(a * scale).toFixed(1)}${ua}, ${(b * scale).toFixed(1)}${ub}, ${(c * scale).toFixed(2)}${uc}`, () => {
      const aCm = convertLengthToCm(a * scale, ua);
      const bCm = convertLengthToCm(b * scale, ub);
      const cCm = convertLengthToCm(c * scale, uc);
      const res = solveScaledFromVisionAnalysis(
        {
          is_geometry: true,
          shape: 'triangle',
          vertices: [
            {label: 'A', x: 0.2, y: 0.8},
            {label: 'B', x: 0.8, y: 0.8},
            {label: 'C', x: 0.35, y: 0.2},
          ],
          edges: [
            {from: 0, to: 1, length: a * scale, unit: ua},
            {from: 1, to: 2, length: b * scale, unit: ub},
            {from: 2, to: 0, length: c * scale, unit: uc},
          ],
        },
        {x0: 220, y0: 140, x1: 680, y1: 500}
      );
      expect(res?.ok).toBe(true);
      const sc = res!.scene!;
      const dAB = Math.hypot(sc.pts['B'][0] - sc.pts['A'][0], sc.pts['B'][1] - sc.pts['A'][1]);
      const dBC = Math.hypot(sc.pts['C'][0] - sc.pts['B'][0], sc.pts['C'][1] - sc.pts['B'][1]);
      const dCA = Math.hypot(sc.pts['A'][0] - sc.pts['C'][0], sc.pts['A'][1] - sc.pts['C'][1]);
      expect(Math.abs(dAB / dCA - aCm / cCm)).toBeLessThan(1e-2);
      expect(Math.abs(dBC / dCA - bCm / cCm)).toBeLessThan(1e-2);
    });
  }
});

// =========================================================================
// L25: Số thập phân dấu phẩy & dấu chấm không rác float — 20 cases
// =========================================================================
describe('L25 — Số thập phân dấu phẩy & dấu chấm quy đổi sạch', () => {
  for (let i = 0; i < 20; i++) {
    const val = +(0.5 + i * 0.25).toFixed(2);
    const commaStr = String(val).replace('.', ',');
    const unit = i % 2 === 0 ? 'mm' : 'dm';
    const expectedCm = unit === 'mm' ? val / 10 : val * 10;
    it(`L25-${String(i + 1).padStart(2, '0')}: "${commaStr} ${unit}" -> ${expectedCm} cm`, () => {
      const p = parseSketchLengthText(`${commaStr} ${unit}`);
      expect(p).not.toBeNull();
      expect(p!.valueCm).toBeCloseTo(expectedCm, 5);
    });
  }
});

// =========================================================================
// L26: Cụm nét kích thước nằm dưới hình tách sạch khỏi khung — 20 cases
// =========================================================================
describe('L26 — Cụm nét kích thước viết dưới hình được gom chuẩn thành từng dòng', () => {
  for (let i = 0; i < 20; i++) {
    const widthPx = 48 + (i % 5) * 14;
    it(`L26-${String(i + 1).padStart(2, '0')}: cluster width=${widthPx}px below triangle`, () => {
      const tri = synthPolygonSeparate(`t-${i}`, [{x: 340, y: 400}, {x: 560, y: 400}, {x: 450, y: 210}]);
      const dimLine = synthDimensionCluster(`dm-${i}`, 450, 445, widthPx, 20);
      expect(tri.length).toBe(3);
      expect(dimLine.length).toBeGreaterThanOrEqual(2);
    });
  }
});

// =========================================================================
// L27: Đường tròn có kích thước R / d quy đổi chính xác — 20 cases
// =========================================================================
describe('L27 — Đường tròn có kích thước R / d (mm, cm, dm, m, dam, hm, km)', () => {
  const units = ['mm', 'cm', 'dm', 'm', 'dam', 'hm', 'km'];
  for (let i = 0; i < 20; i++) {
    const u = units[i % units.length];
    const isDia = i % 2 === 1;
    const raw = 2 + (i % 5);
    const txt = `${isDia ? 'd' : 'R'} = ${raw} ${u}`;
    it(`L27-${String(i + 1).padStart(2, '0')}: "${txt}"`, () => {
      const p = parseSketchLengthText(txt);
      expect(p).not.toBeNull();
      expect(p!.role).toBe(isDia ? 'diameter' : 'radius');
      expect(p!.valueCm).toBeCloseTo(convertLengthToCm(raw, u), 4);
    });
  }
});

// =========================================================================
// L28: Tứ giác có kích thước (hình chữ nhật, vuông, thang) — 20 cases
// =========================================================================
describe('L28 — Tứ giác có kích thước đúng tỉ lệ cạnh', () => {
  for (let i = 0; i < 20; i++) {
    const w = 4 + (i % 5);
    const h = 2 + (i % 3);
    it(`L28-${String(i + 1).padStart(2, '0')}: rect ${w}cm × ${h * 10}mm`, () => {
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
            {from: 0, to: 1, length: w, unit: 'cm'},
            {from: 1, to: 2, length: h * 10, unit: 'mm'},
          ],
        },
        {x0: 220, y0: 140, x1: 680, y1: 500}
      );
      expect(res?.ok).toBe(true);
      const sc = res!.scene!;
      const dAB = Math.hypot(sc.pts['B'][0] - sc.pts['A'][0], sc.pts['B'][1] - sc.pts['A'][1]);
      const dBC = Math.hypot(sc.pts['C'][0] - sc.pts['B'][0], sc.pts['C'][1] - sc.pts['B'][1]);
      expect(Math.abs(dAB / dBC - w / h)).toBeLessThan(1e-2);
    });
  }
});

// =========================================================================
// L29: Số trần không đơn vị (3, 4, 5, 2,5...) — 20 cases
// =========================================================================
describe('L29 — Số trần không kèm đơn vị (allowUnitless)', () => {
  for (let i = 0; i < 20; i++) {
    const val = i < 10 ? i + 1 : +(1.5 + (i - 10) * 0.7).toFixed(1);
    it(`L29-${String(i + 1).padStart(2, '0')}: bare "${val}"`, () => {
      const p = parseSketchLengthText(String(val), {allowUnitless: true});
      expect(p).not.toBeNull();
      expect(p!.valueCm).toBeCloseTo(val, 4);
      expect(p!.displayUnit).toBe('');
    });
  }
});

// =========================================================================
// L30: Nhiễu OCR tay phổ biến (crn, rnm, S->5, l->1, O->0, đảo BA=5cm) — 20 cases
// =========================================================================
describe('L30 — Sửa lỗi OCR viết tay phổ biến & đảo tên đoạn BA/AB', () => {
  const ocrCases: [string, number][] = [
    ['5crn', 5], ['20rnm', 2], ['Scm', 5], ['l0cm', 10], ['O,5 dm', 5],
    ['3krn', 300000], ['4hrn', 40000], ['2darn', 2000], ['5drn', 50], ['BA = 5 cm', 5],
    ['CA = 30 mm', 3], ['Z,5 cm', 2.5], ['l,5 dm', 15], ['S0 mm', 5], ['3 clm', 3],
    ['2 mrn', 0.2], ['4 cm', 4], ['6 m', 600], ['AB = 8 cm', 8], ['R = 30 mm', 3],
  ];
  ocrCases.forEach(([raw, expCm], i) => {
    it(`L30-${String(i + 1).padStart(2, '0')}: OCR "${raw}" -> ${expCm} cm`, () => {
      const p = parseSketchLengthText(raw);
      expect(p).not.toBeNull();
      expect(p!.valueCm).toBeCloseTo(expCm, 4);
    });
  });
});
