/**
 * Bộ kiểm thử chuyên sâu (34 ca):
 * 1. Đa hình học độc lập (multi-figure parsing, bố cục không chồng lấn 110–980 × 100–760 px, cập nhật đúng hình)
 * 2. Chuẩn hóa & quy đổi đơn vị (mm/cm/dm/m → cm) và ghi đè số đo nối tiếp
 * 3. Bộ giải tọa độ đúng tỉ lệ pixel thật (Metric Geometry Solver) & kiểm tra bất đẳng thức tam giác
 */
import {describe, expect, it} from 'vitest';
import {
  convertLengthToCm,
  formatCmLabel,
  parseGeometryProblem,
  type GeoScene,
} from '../utils/geometryProblem';
import {
  applyVoiceGeometryStep,
  boxesOverlap,
  DEFAULT_BOARD_BOUNDS,
  parseMultiGeometry,
  splitIndependentFigures,
  type BoardGeoFigure,
} from '../utils/geoMulti';
import {layoutGeo} from '../utils/geoTools';

function pxPoint(scene: GeoScene, name: string): {x: number; y: number} {
  const L = layoutGeo(scene, scene.parts.length - 1, {x: 440, y: 140});
  const idx = L.sketch.names?.indexOf(name) ?? -1;
  expect(idx, `Không tìm thấy đỉnh ${name} trong sketch`).toBeGreaterThanOrEqual(0);
  return L.sketch.verts[idx];
}

function distPx(scene: GeoScene, a: string, b: string): number {
  const pa = pxPoint(scene, a);
  const pb = pxPoint(scene, b);
  return Math.hypot(pa.x - pb.x, pa.y - pb.y);
}

function dotPx(scene: GeoScene, a: string, b: string, c: string, d: string): number {
  const pa = pxPoint(scene, a);
  const pb = pxPoint(scene, b);
  const pc = pxPoint(scene, c);
  const pd = pxPoint(scene, d);
  const ux = pb.x - pa.x;
  const uy = pb.y - pa.y;
  const vx = pd.x - pc.x;
  const vy = pd.y - pc.y;
  const denom = Math.max(1e-9, Math.hypot(ux, uy) * Math.hypot(vx, vy));
  return (ux * vx + uy * vy) / denom;
}

function assertNonOverlappingInBounds(figures: BoardGeoFigure[]): void {
  for (const f of figures) {
    expect(f.box.x0).toBeGreaterThanOrEqual(DEFAULT_BOARD_BOUNDS.x0 - 2);
    expect(f.box.x1).toBeLessThanOrEqual(DEFAULT_BOARD_BOUNDS.x1 + 2);
    expect(f.box.y0).toBeGreaterThanOrEqual(DEFAULT_BOARD_BOUNDS.y0 - 2);
    expect(f.box.y1).toBeLessThanOrEqual(DEFAULT_BOARD_BOUNDS.y1 + 2);
  }
  for (let i = 0; i < figures.length; i++) {
    for (let j = i + 1; j < figures.length; j++) {
      expect(
        boxesOverlap(figures[i].box, figures[j].box, 0),
        `Hình ${figures[i].scene.title} và ${figures[j].scene.title} bị chồng lên nhau`,
      ).toBe(false);
    }
  }
}

// ============================================================================
// NHÓM 1 — ĐA HÌNH ĐỘC LẬP, BỐ CỤC KHÔNG CHỒNG LẤN & CẬP NHẬT ĐÚNG HÌNH (10 ca)
// ============================================================================
describe('Nhóm 1 — Đa hình độc lập & cập nhật nối tiếp đúng mục tiêu (10 ca)', () => {
  it('1.01: "Cho tam giác ABC và tam giác HGK" → dựng đủ 2 tam giác, không chồng bounding box', () => {
    const res = parseMultiGeometry('Cho tam giác ABC và tam giác HGK');
    expect(res.figures).toHaveLength(2);
    expect(Object.keys(res.figures[0].scene.pts)).toEqual(expect.arrayContaining(['A', 'B', 'C']));
    expect(Object.keys(res.figures[1].scene.pts)).toEqual(expect.arrayContaining(['H', 'G', 'K']));
    assertNonOverlappingInBounds(res.figures);
  });

  it('1.02: "Vẽ tam giác ABC và đường tròn tâm O bán kính 3 cm" → đủ tam giác + đường tròn R = 3 cm', () => {
    const res = parseMultiGeometry('Vẽ tam giác ABC và đường tròn tâm O bán kính 3 cm');
    expect(res.figures).toHaveLength(2);
    expect(res.figures[0].scene.pts.A).toBeDefined();
    expect(res.figures[1].scene.pts.O).toBeDefined();
    expect(res.figures[1].scene.circles?.[0]?.r).toBeCloseTo(3, 3);
    assertNonOverlappingInBounds(res.figures);
  });

  it('1.03: "Cho hình vuông ABCD và hình chữ nhật MNPQ" → dựng đủ 2 tứ giác cạnh nhau', () => {
    const res = parseMultiGeometry('Cho hình vuông ABCD và hình chữ nhật MNPQ');
    expect(res.figures).toHaveLength(2);
    expect(Object.keys(res.figures[0].scene.pts)).toEqual(expect.arrayContaining(['A', 'B', 'C', 'D']));
    expect(Object.keys(res.figures[1].scene.pts)).toEqual(expect.arrayContaining(['M', 'N', 'P', 'Q']));
    assertNonOverlappingInBounds(res.figures);
  });

  it('1.04: "Cho tam giác ABC cùng với đường tròn tâm O bán kính 40 mm" → tách đúng và đổi 40 mm = 4 cm', () => {
    const res = parseMultiGeometry('Cho tam giác ABC cùng với đường tròn tâm O bán kính 40 mm');
    expect(res.figures).toHaveLength(2);
    expect(res.figures[1].scene.circles?.[0]?.r).toBeCloseTo(4, 3);
    assertNonOverlappingInBounds(res.figures);
  });

  it('1.05: Không tách nhầm các cụm "và" nội bộ 1 hình ("giao của BD và AC", "nối C và D", "AB = 5 cm và AC = 2 cm")', () => {
    expect(splitIndependentFigures('Cho hình thang ABCD, gọi giao của BD và AC là E')).toHaveLength(1);
    expect(splitIndependentFigures('Cho tam giác ABC, gọi D là trung điểm AB, nối C và D')).toHaveLength(1);
    expect(splitIndependentFigures('Cho tam giác ABC có AB = 5 cm và AC = 2 cm')).toHaveLength(1);
  });

  it('1.06: Không tách nhầm đường tròn gắn với đỉnh của tam giác ("tam giác ABC nội tiếp đường tròn (O)", "đường tròn đường kính AB")', () => {
    expect(splitIndependentFigures('Cho tam giác ABC nội tiếp đường tròn (O)')).toHaveLength(1);
    expect(splitIndependentFigures('Cho tam giác ABC và đường tròn đường kính AB')).toHaveLength(1);
  });

  it('1.07: Cập nhật nối tiếp "AB bằng 5 cm" chỉ cập nhật tam giác ABC và giữ nguyên tam giác HGK', () => {
    const s1 = applyVoiceGeometryStep([], 'Cho tam giác ABC và tam giác HGK');
    expect(s1.figures).toHaveLength(2);

    const s2 = applyVoiceGeometryStep(s1.figures, 'AB bằng 5 cm');
    expect(s2.handled).toBe(true);
    expect(s2.figures).toHaveLength(2);
    const triABC = s2.figures.find((f) => Boolean(f.scene.pts.A && f.scene.pts.B));
    const triHGK = s2.figures.find((f) => Boolean(f.scene.pts.H && f.scene.pts.G));
    expect(triABC).toBeDefined();
    expect(triHGK).toBeDefined();
    expect(triABC!.scene.measures?.some((m) => m.valueCm === 5)).toBe(true);
    assertNonOverlappingInBounds(s2.figures);
  });

  it('1.08: Cập nhật lần lượt "AB bằng 5 cm" rồi "HG bằng 4 cm" giữ nguyên cả 2 hình với số đo riêng', () => {
    const s1 = applyVoiceGeometryStep([], 'Cho tam giác ABC và tam giác HGK');
    const s2 = applyVoiceGeometryStep(s1.figures, 'AB bằng 5 cm');
    const s3 = applyVoiceGeometryStep(s2.figures, 'HG bằng 4 cm');

    expect(s3.figures).toHaveLength(2);
    const triABC = s3.figures.find((f) => Boolean(f.scene.pts.A))!;
    const triHGK = s3.figures.find((f) => Boolean(f.scene.pts.H))!;
    expect(triABC.scene.measures?.find((m) => m.pts.join('') === 'AB')?.valueCm).toBeCloseTo(5, 3);
    expect(triHGK.scene.measures?.find((m) => m.pts.join('') === 'HG')?.valueCm).toBeCloseTo(4, 3);
    assertNonOverlappingInBounds(s3.figures);
  });

  it('1.09: Dựng yếu tố phụ "Gọi M là trung điểm của HG" chỉ thêm điểm M vào tam giác HGK', () => {
    const s1 = applyVoiceGeometryStep([], 'Cho tam giác ABC và tam giác HGK');
    const s2 = applyVoiceGeometryStep(s1.figures, 'Gọi M là trung điểm của HG');
    expect(s2.figures).toHaveLength(2);
    const triABC = s2.figures.find((f) => Boolean(f.scene.pts.A))!;
    const triHGK = s2.figures.find((f) => Boolean(f.scene.pts.H))!;
    expect(triABC.scene.pts.M).toBeUndefined();
    expect(triHGK.scene.pts.M).toBeDefined();
  });

  it('1.10: Lệnh "Vẽ thêm đường tròn tâm O bán kính 3 cm" giữ nguyên tam giác ABC đang có trên bảng', () => {
    const s1 = applyVoiceGeometryStep([], 'Cho tam giác ABC có AB = 5 cm');
    const s2 = applyVoiceGeometryStep(s1.figures, 'Vẽ thêm đường tròn tâm O bán kính 3 cm');
    expect(s2.figures).toHaveLength(2);
    expect(s2.figures.some((f) => Boolean(f.scene.pts.A))).toBe(true);
    expect(s2.figures.some((f) => Boolean(f.scene.pts.O))).toBe(true);
    assertNonOverlappingInBounds(s2.figures);
  });
});

// ============================================================================
// NHÓM 2 — CHUẨN HÓA ĐƠN VỊ (mm/cm/dm/m → cm) & GHI ĐÈ NỐI TIẾP (11 ca)
// ============================================================================
describe('Nhóm 2 — Quy đổi đơn vị (mm/dm/m → cm) & ghi đè nối tiếp (11 ca)', () => {
  it('2.01: Hàm convertLengthToCm & formatCmLabel quy đổi chuẩn', () => {
    expect(convertLengthToCm(2, 'mm')).toBeCloseTo(0.2, 6);
    expect(convertLengthToCm(15, 'mm')).toBeCloseTo(1.5, 6);
    expect(convertLengthToCm(0.5, 'dm')).toBeCloseTo(5, 6);
    expect(convertLengthToCm(1, 'm')).toBeCloseTo(100, 6);
    expect(formatCmLabel(0.2)).toBe('0,2 cm');
    expect(formatCmLabel(1.5)).toBe('1,5 cm');
    expect(formatCmLabel(100)).toBe('100 cm');
  });

  it('2.02: "AB dài 5 cm, AC bằng 2 mm" → AC = 0.2 cm, nhãn "0,2 cm"', () => {
    const r = parseGeometryProblem('Cho tam giác ABC có AB dài 5 cm, AC bằng 2 mm');
    expect(r.scene).not.toBeNull();
    const acM = r.scene!.measures?.find((m) => m.pts.slice().sort().join('') === 'AC');
    expect(acM?.valueCm).toBeCloseTo(0.2, 4);
    expect(acM?.unit).toBe('cm');
    expect(formatCmLabel(acM!.valueCm!)).toBe('0,2 cm');
  });

  it('2.03: Biến thể STT "15 mi li mét" → 1.5 cm', () => {
    const r = parseGeometryProblem('Cho tam giác ABC có AB dài 5 cm, AC dài 15 mi li mét');
    expect(r.scene).not.toBeNull();
    const acM = r.scene!.measures?.find((m) => m.pts.slice().sort().join('') === 'AC');
    expect(acM?.valueCm).toBeCloseTo(1.5, 4);
    expect(formatCmLabel(acM!.valueCm!)).toBe('1,5 cm');
  });

  it('2.04: Biến thể STT "mili mét", "milimet", "mi-li-mét", "mi li met", "mili met"', () => {
    const variants = [
      'Cho tam giác ABC có AB dài 5 cm, AC bằng 20 mili mét',
      'Cho tam giác ABC có AB dài 5 cm, AC bằng 20 milimet',
      'Cho tam giác ABC có AB dài 5 cm, AC bằng 20 mi-li-mét',
      'Cho tam giác ABC có AB dài 5 cm, AC bằng 20 mi li met',
      'Cho tam giác ABC có AB dài 5 cm, AC bằng 20 mili met',
    ];
    for (const v of variants) {
      const r = parseGeometryProblem(v);
      expect(r.scene, `Thất bại với: ${v}`).not.toBeNull();
      const acM = r.scene!.measures?.find((m) => m.pts.slice().sort().join('') === 'AC');
      expect(acM?.valueCm, `Sai quy đổi với: ${v}`).toBeCloseTo(2, 4);
    }
  });

  it('2.05: Biến thể STT dm ("0,5 dm", "đề xi mét", "đề-xi-mét", "deximet", "de xi met") → 5 cm', () => {
    const variants = [
      'Cho tam giác ABC có AB bằng 0,5 dm, AC bằng 3 cm',
      'Cho tam giác ABC có AB bằng 0,5 đề xi mét, AC bằng 3 cm',
      'Cho tam giác ABC có AB bằng 0,5 đề-xi-mét, AC bằng 3 cm',
      'Cho tam giác ABC có AB bằng 0,5 deximet, AC bằng 3 cm',
      'Cho tam giác ABC có AB bằng 0,5 de xi met, AC bằng 3 cm',
    ];
    for (const v of variants) {
      const r = parseGeometryProblem(v);
      expect(r.scene, `Thất bại với: ${v}`).not.toBeNull();
      const abM = r.scene!.measures?.find((m) => m.pts.slice().sort().join('') === 'AB');
      expect(abM?.valueCm, `Sai quy đổi dm với: ${v}`).toBeCloseTo(5, 4);
    }
  });

  it('2.06: Biến thể STT cm ("xăng ti mét", "xăng-ti-mét", "centimet", "xen ti mét") → 4 cm', () => {
    const variants = [
      'Cho tam giác ABC có AB dài 4 xăng ti mét, AC dài 3 cm',
      'Cho tam giác ABC có AB dài 4 xăng-ti-mét, AC dài 3 cm',
      'Cho tam giác ABC có AB dài 4 centimet, AC dài 3 cm',
      'Cho tam giác ABC có AB dài 4 xen ti mét, AC dài 3 cm',
    ];
    for (const v of variants) {
      const r = parseGeometryProblem(v);
      expect(r.scene).not.toBeNull();
      const abM = r.scene!.measures?.find((m) => m.pts.slice().sort().join('') === 'AB');
      expect(abM?.valueCm).toBeCloseTo(4, 4);
    }
  });

  it('2.07: Đơn vị mét ("1 m", "1 mét", "1 met") → 100 cm', () => {
    for (const u of ['1 m', '1 mét', '1 met']) {
      const r = parseGeometryProblem(`Cho tam giác ABC có AB dài ${u}, AC dài 50 cm`);
      expect(r.scene).not.toBeNull();
      const abM = r.scene!.measures?.find((m) => m.pts.slice().sort().join('') === 'AB');
      expect(abM?.valueCm).toBeCloseTo(100, 4);
      expect(formatCmLabel(abM!.valueCm!)).toBe('100 cm');
    }
  });

  it('2.08: Không nhầm đơn vị "m" với điểm "M" viết hoa ("AB dài 2 mét, gọi M là trung điểm AB")', () => {
    const r = parseGeometryProblem('Cho tam giác ABC có AB dài 2 mét, gọi M là trung điểm của AB');
    expect(r.scene).not.toBeNull();
    expect(r.scene!.pts.M).toBeDefined();
    const abM = r.scene!.measures?.find((m) => m.pts.slice().sort().join('') === 'AB');
    expect(abM?.valueCm).toBeCloseTo(200, 4);
  });

  it('2.09: Ghi đè số đo nối tiếp "AC bằng 2 cm" → "AC bằng 2 mm" cập nhật ngay thành 0,2 cm', () => {
    const s1 = applyVoiceGeometryStep([], 'Cho tam giác ABC có AB bằng 5 cm, AC bằng 2 cm');
    expect(s1.figures).toHaveLength(1);
    const ac1 = s1.figures[0].scene.measures?.find((m) => m.pts.slice().sort().join('') === 'AC');
    expect(ac1?.valueCm).toBeCloseTo(2, 4);

    const s2 = applyVoiceGeometryStep(s1.figures, 'AC bằng 2 mm');
    expect(s2.handled).toBe(true);
    expect(s2.figures).toHaveLength(1);
    const acMeasures = s2.figures[0].scene.measures?.filter((m) => m.pts.slice().sort().join('') === 'AC') ?? [];
    expect(acMeasures).toHaveLength(1);
    expect(acMeasures[0].valueCm).toBeCloseTo(0.2, 4);
    expect(formatCmLabel(acMeasures[0].valueCm!)).toBe('0,2 cm');
  });

  it('2.10: Ghi đè nối tiếp bằng số đọc tiếng Việt ("AC dài năm mi li mét" → 0,5 cm)', () => {
    const s1 = applyVoiceGeometryStep([], 'Cho tam giác ABC có AB bằng 4 cm, AC bằng 3 cm');
    const s2 = applyVoiceGeometryStep(s1.figures, 'AC dài năm mi li mét');
    expect(s2.handled).toBe(true);
    const acM = s2.figures[0].scene.measures?.find((m) => m.pts.slice().sort().join('') === 'AC');
    expect(acM?.valueCm).toBeCloseTo(0.5, 4);
    expect(formatCmLabel(acM!.valueCm!)).toBe('0,5 cm');
  });

  it('2.11: Ghi đè bán kính đường tròn từ 3 cm sang 50 mm → bán kính 5 cm', () => {
    const s1 = applyVoiceGeometryStep([], 'Cho đường tròn tâm O bán kính 3 cm');
    expect(s1.figures[0].scene.circles?.[0]?.r).toBeCloseTo(3, 3);
    const s2 = applyVoiceGeometryStep(s1.figures, 'bán kính 50 mm');
    expect(s2.handled).toBe(true);
    expect(s2.figures[0].scene.circles?.[0]?.r).toBeCloseTo(5, 3);
  });
});

// ============================================================================
// NHÓM 3 — BẤT BIẾN TỈ LỆ PIXEL THẬT & BỘ GIẢI TỌA ĐỘ METRIC (13 ca)
// ============================================================================
describe('Nhóm 3 — Bộ giải tọa độ đúng tỉ lệ hình học pixel thật (13 ca)', () => {
  it('3.01: Tam giác AB = 5 cm, AC = 2 cm → |distPx(A,C) / distPx(A,B) - 0.4| < 1e-2', () => {
    const r = parseGeometryProblem('Cho tam giác ABC có AB bằng 5 cm, AC bằng 2 cm');
    expect(r.scene).not.toBeNull();
    const ratio = distPx(r.scene!, 'A', 'C') / distPx(r.scene!, 'A', 'B');
    expect(Math.abs(ratio - 0.4)).toBeLessThan(1e-2);
  });

  it('3.02: Cập nhật nối tiếp AC = 2 mm (0,2 cm) → |distPx(A,C) / distPx(A,B) - 0.04| < 1e-2 và đỉnh C dịch sát về A', () => {
    const s1 = applyVoiceGeometryStep([], 'Cho tam giác ABC có AB bằng 5 cm, AC bằng 2 cm');
    const dAC1 = distPx(s1.figures[0].scene, 'A', 'C');

    const s2 = applyVoiceGeometryStep(s1.figures, 'AC bằng 2 mm');
    expect(s2.handled).toBe(true);
    const sc2 = s2.figures[0].scene;
    const dAC2 = distPx(sc2, 'A', 'C');
    const dAB2 = distPx(sc2, 'A', 'B');
    expect(Math.abs(dAC2 / dAB2 - 0.04)).toBeLessThan(1e-2);
    expect(dAC2).toBeLessThan(dAC1 * 0.25);
  });

  it('3.03: Tam giác 3 cm, 4 cm, 5 cm → đúng tỉ lệ pixel 3:4:5 và góc vuông |dot(AB, AC)| < 1e-2', () => {
    const r = parseGeometryProblem('Cho tam giác ABC có AB = 3 cm, AC = 4 cm, BC = 5 cm');
    expect(r.scene).not.toBeNull();
    const sc = r.scene!;
    const dAB = distPx(sc, 'A', 'B');
    const dAC = distPx(sc, 'A', 'C');
    const dBC = distPx(sc, 'B', 'C');
    expect(Math.abs(dAC / dAB - 4 / 3)).toBeLessThan(1e-2);
    expect(Math.abs(dBC / dAB - 5 / 3)).toBeLessThan(1e-2);
    expect(Math.abs(dotPx(sc, 'A', 'B', 'A', 'C'))).toBeLessThan(1e-2);
  });

  it('3.04: Tam giác thường biết 3 cạnh (7 cm, 5 cm, 6 cm) giải chính xác bằng định lý Cosin', () => {
    const r = parseGeometryProblem('Cho tam giác ABC có AB = 7 cm, AC = 5 cm, BC = 6 cm');
    expect(r.scene).not.toBeNull();
    const sc = r.scene!;
    const dAB = distPx(sc, 'A', 'B');
    expect(Math.abs(distPx(sc, 'A', 'C') / dAB - 5 / 7)).toBeLessThan(1e-2);
    expect(Math.abs(distPx(sc, 'B', 'C') / dAB - 6 / 7)).toBeLessThan(1e-2);
  });

  it('3.05: Tam giác vô lý AB = 5 cm, AC = 2 mm, BC = 1 cm → từ chối dựng và trả lỗi bất đẳng thức tam giác', () => {
    const r = parseGeometryProblem('Cho tam giác ABC có AB = 5 cm, AC = 2 mm, BC = 1 cm');
    expect(r.scene).toBeNull();
    expect(r.ignored.some((msg) => /bất đẳng thức tam giác/i.test(msg))).toBe(true);
  });

  it('3.06: Cập nhật nối tiếp vi phạm bất đẳng thức tam giác → giữ nguyên hình hợp lệ cũ và trả lỗi', () => {
    const s1 = applyVoiceGeometryStep([], 'Cho tam giác ABC có AB = 5 cm, AC = 2 mm');
    const prevScene = s1.figures[0].scene;
    const s2 = applyVoiceGeometryStep(s1.figures, 'BC bằng 1 cm');
    expect(s2.handled).toBe(true);
    expect(s2.error).toMatch(/bất đẳng thức tam giác/i);
    // Giữ nguyên trạng thái hợp lệ trước đó, không dán số đo BC = 1 cm vô lý
    expect(s2.figures[0].scene).toBe(prevScene);
    expect(s2.figures[0].scene.measures?.some((m) => m.pts.slice().sort().join('') === 'BC')).toBe(false);
  });

  it('3.07: Tam giác suy biến AB = 5 cm, AC = 2 cm, BC = 3 cm (2 + 3 = 5) → từ chối dựng', () => {
    const r = parseGeometryProblem('Cho tam giác ABC có AB = 5 cm, AC = 2 cm, BC = 3 cm');
    expect(r.scene).toBeNull();
    expect(r.ignored.some((msg) => /bất đẳng thức tam giác/i.test(msg))).toBe(true);
  });

  it('3.08: Tam giác vuông có cạnh huyền nhỏ hơn cạnh góc vuông → từ chối dựng', () => {
    const r = parseGeometryProblem('Cho tam giác ABC vuông tại A có AB = 5 cm, BC = 3 cm');
    expect(r.scene).toBeNull();
    expect(r.ignored.some((msg) => /cạnh huyền/i.test(msg))).toBe(true);
  });

  it('3.09: Hình chữ nhật AB = 6 cm, BC = 30 mm → |distPx(B,C)/distPx(A,B) - 0.5| < 1e-2 và góc vuông', () => {
    const r = parseGeometryProblem('Cho hình chữ nhật ABCD có AB = 6 cm, BC = 30 mm');
    expect(r.scene).not.toBeNull();
    const sc = r.scene!;
    const ratio = distPx(sc, 'B', 'C') / distPx(sc, 'A', 'B');
    expect(Math.abs(ratio - 0.5)).toBeLessThan(1e-2);
    expect(Math.abs(dotPx(sc, 'A', 'B', 'B', 'C'))).toBeLessThan(1e-2);
  });

  it('3.10: Hình vuông ABCD cạnh 0,4 dm → 4 cạnh bằng nhau tuyệt đối (tỉ lệ 1:1)', () => {
    const r = parseGeometryProblem('Cho hình vuông ABCD cạnh 0,4 dm');
    expect(r.scene).not.toBeNull();
    const sc = r.scene!;
    expect(Math.abs(distPx(sc, 'B', 'C') / distPx(sc, 'A', 'B') - 1)).toBeLessThan(1e-2);
    expect(Math.abs(distPx(sc, 'C', 'D') / distPx(sc, 'A', 'B') - 1)).toBeLessThan(1e-2);
    expect(Math.abs(dotPx(sc, 'A', 'B', 'A', 'D'))).toBeLessThan(1e-2);
  });

  it('3.11: Hình bình hành ABCD có AB = 8 cm, AD = 40 mm → |distPx(A,D)/distPx(A,B) - 0.5| < 1e-2', () => {
    const r = parseGeometryProblem('Cho hình bình hành ABCD có AB = 8 cm, AD = 40 mm');
    expect(r.scene).not.toBeNull();
    const sc = r.scene!;
    expect(Math.abs(distPx(sc, 'A', 'D') / distPx(sc, 'A', 'B') - 0.5)).toBeLessThan(1e-2);
  });

  it('3.12: Điểm phụ (trung điểm M của AC & đường cao CH) tự tính lại chính xác sau khi đổi AC từ 2 cm sang 2 mm', () => {
    const s1 = applyVoiceGeometryStep([], 'Cho tam giác ABC có AB = 5 cm, AC = 2 cm, gọi M là trung điểm AC, kẻ đường cao CH');
    const s2 = applyVoiceGeometryStep(s1.figures, 'AC bằng 2 mm');
    expect(s2.handled).toBe(true);
    const sc = s2.figures[0].scene;
    const dAC = distPx(sc, 'A', 'C');
    const dAB = distPx(sc, 'A', 'B');
    const dAM = distPx(sc, 'A', 'M');
    expect(Math.abs(dAC / dAB - 0.04)).toBeLessThan(1e-2);
    expect(Math.abs(dAM / dAC - 0.5)).toBeLessThan(1e-2);
    expect(Math.abs(dotPx(sc, 'C', 'H', 'A', 'B'))).toBeLessThan(1e-2);
  });

  it('3.13: Đường tròn quy đổi đường kính 80 mm → R = 4 cm và bán kính 0,5 dm → R = 5 cm', () => {
    const c1 = parseGeometryProblem('Cho đường tròn tâm O đường kính 80 mm');
    expect(c1.scene?.circles?.[0]?.r).toBeCloseTo(4, 3);
    const c2 = parseGeometryProblem('Cho đường tròn tâm O bán kính 0,5 dm');
    expect(c2.scene?.circles?.[0]?.r).toBeCloseTo(5, 3);
  });
});


describe('Nhóm 4 — Đơn vị độ dài lớn (dam, hm, km / cây số) & đúng tỉ lệ pixel thật', () => {
  it('4.01: Cho tam giác ABC có AB = 5 km, AC = 500 m → tỉ lệ pixel AC/AB = 0.1 và đơn vị hiển thị km', () => {
    const r = parseGeometryProblem('Cho tam giác ABC có AB = 5 km, AC = 500 m');
    expect(r.scene).not.toBeNull();
    const dAB = distPx(r.scene!, 'A', 'B');
    const dAC = distPx(r.scene!, 'A', 'C');
    expect(dAC / dAB).toBeCloseTo(0.1, 2);
    const mAB = r.scene!.measures?.find((m) => m.pts.includes('A') && m.pts.includes('B'));
    expect(mAB?.unit).toBe('km');
    expect(mAB?.valueCm).toBe(500000);
  });

  it('4.02: Hỗ trợ phát âm tiếng Việt "ki lô mét", "cây số", "héc tô mét", "đề ca mét"', () => {
    const r1 = parseGeometryProblem('Cho tam giác ABC có AB dài 2 ki lô mét, AC dài 10 héc tô mét');
    expect(r1.scene).not.toBeNull();
    expect(distPx(r1.scene!, 'A', 'C') / distPx(r1.scene!, 'A', 'B')).toBeCloseTo(0.5, 2);

    const r2 = parseGeometryProblem('Cho hình chữ nhật ABCD có AB dài 3 cây số, BC dài 150 đề ca mét');
    expect(r2.scene).not.toBeNull();
    expect(distPx(r2.scene!, 'B', 'C') / distPx(r2.scene!, 'A', 'B')).toBeCloseTo(0.5, 2);
  });

  it('4.03: "nửa ki lô mét" & "2 km rưỡi" và ghi đè nối tiếp km → hm → dam', () => {
    const s1 = applyVoiceGeometryStep([], 'Cho tam giác ABC có AB dài 2 km rưỡi, AC dài nửa ki lô mét');
    expect(s1.handled).toBe(true);
    expect(distPx(s1.figures[0].scene, 'A', 'C') / distPx(s1.figures[0].scene, 'A', 'B')).toBeCloseTo(0.2, 2);

    const s2 = applyVoiceGeometryStep(s1.figures, 'đổi AC thành 500 m');
    expect(s2.handled).toBe(true);
    expect(distPx(s2.figures[0].scene, 'A', 'C') / distPx(s2.figures[0].scene, 'A', 'B')).toBeCloseTo(0.2, 2);

    const s3 = applyVoiceGeometryStep(s2.figures, 'AC bằng 10 hm');
    expect(s3.handled).toBe(true);
    expect(distPx(s3.figures[0].scene, 'A', 'C') / distPx(s3.figures[0].scene, 'A', 'B')).toBeCloseTo(0.4, 2);
  });

  it('4.04: Đường tròn (O; 2 km) & tam giác 3 cạnh hỗn hợp 300 m, 4 hm, 0,5 km vuông tại A', () => {
    const rc = parseGeometryProblem('Cho đường tròn (O; 2 km)');
    expect(rc.scene).not.toBeNull();
    expect(rc.scene!.circles?.[0].r).toBeCloseTo(200000, 1);

    const rt = parseGeometryProblem('Cho tam giác ABC có AB = 300 m, AC = 4 hm, BC = 0,5 km');
    expect(rt.scene).not.toBeNull();
    expect(distPx(rt.scene!, 'A', 'C') / distPx(rt.scene!, 'A', 'B')).toBeCloseTo(4 / 3, 2);
    expect(distPx(rt.scene!, 'B', 'C') / distPx(rt.scene!, 'A', 'B')).toBeCloseTo(5 / 3, 2);
  });
});
