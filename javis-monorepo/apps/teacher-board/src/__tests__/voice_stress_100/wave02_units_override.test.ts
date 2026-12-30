/**
 * WAVE 2 (S11–S20 | 200 cases): Đơn vị đo (mm/cm/dm/m), STT dị bản & Ghi đè nối tiếp [LỖ HỔNG #2]
 */
import {describe, expect, it} from 'vitest';
import {
  convertLengthToCm,
  formatCmLabel,
  parseGeometryProblem,
} from '../../utils/geometryProblem';
import {applyVoiceGeometryStep} from '../../utils/geoMulti';
import {findMeasure} from './_helpers';

// ============================================================================
// S11 (20 cases): Chuẩn hóa mọi biến thể mm → valueCm = v / 10
// ============================================================================
describe('S11 — Chuẩn hóa mọi biến thể mm → cm (20 cases)', () => {
  const cases: [string, string, number][] = [
    ['S11-01', 'Cho tam giác ABC có AB = 5 cm, AC = 2 mm', 0.2],
    ['S11-02', 'Cho tam giác ABC có AB = 5 cm, AC bằng 15 mi li mét', 1.5],
    ['S11-03', 'Cho tam giác ABC có AB = 5 cm, AC dài 20 mili mét', 2],
    ['S11-04', 'Cho tam giác ABC có AB = 5 cm, AC bằng 25 milimet', 2.5],
    ['S11-05', 'Cho tam giác ABC có AB = 5 cm, AC dài 30 mi-li-mét', 3],
    ['S11-06', 'Cho tam giác ABC có AB = 5 cm, AC bằng 12 mi li met', 1.2],
    ['S11-07', 'Cho tam giác ABC có AB = 5 cm, AC dài 8 mili met', 0.8],
    ['S11-08', 'Cho tam giác ABC có AB = 5 cm, AC = 5mm', 0.5],
    ['S11-09', 'Cho tam giác ABC có AB = 5 cm, AC bằng 45 mm', 4.5],
    ['S11-10', 'Cho tam giác ABC có AB = 5 cm, AC dài 100 mm', 10],
    ['S11-11', 'Cho tam giác ABC có AB = 5 cm, AC bằng 3,5 mm', 0.35],
    ['S11-12', 'Cho tam giác ABC có AB = 5 cm, AC bằng 12.5 mm', 1.25],
    ['S11-13', 'Cho tam giác ABC có AB = 5 cm, AC có độ dài 18 mi li mét', 1.8],
    ['S11-14', 'Cho tam giác ABC có AB = 5 cm, AC có độ dài là 22 milimet', 2.2],
    ['S11-15', 'Cho tam giác ABC có AB = 5 cm, AC dài hai mi li mét', 0.2],
    ['S11-16', 'Cho tam giác ABC có AB = 5 cm, AC dài năm mili mét', 0.5],
    ['S11-17', 'Cho tam giác ABC có AB = 5 cm, AC bằng mười lăm mi li mét', 1.5],
    ['S11-18', 'Cho tam giác ABC có AB = 5 cm, AC bằng hai mươi mi-li-mét', 2],
    ['S11-19', 'Cho tam giác ABC có AB = 5 cm, AC bằng 1 mm', 0.1],
    ['S11-20', 'Cho tam giác ABC có AB = 5 cm, AC dài 35 mi li met', 3.5],
  ];
  for (const [id, text, exp] of cases) {
    it(`${id}: ${text}`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      const m = findMeasure(r.scene!, 'A', 'C');
      expect(m?.valueCm).toBeCloseTo(exp, 3);
      expect(m?.unit).toBe('cm');
    });
  }
});

// ============================================================================
// S12 (20 cases): Chuẩn hóa dm & m → *10, *100 sang cm
// ============================================================================
describe('S12 — Chuẩn hóa dm và m sang cm (20 cases)', () => {
  const cases: [string, string, number][] = [
    ['S12-01', 'Cho tam giác ABC có AB = 0,5 dm, AC = 3 cm', 5],
    ['S12-02', 'Cho tam giác ABC có AB = 1 dm, AC = 5 cm', 10],
    ['S12-03', 'Cho tam giác ABC có AB dài 0,4 đề xi mét, AC = 3 cm', 4],
    ['S12-04', 'Cho tam giác ABC có AB dài 0,6 đề-xi-mét, AC = 3 cm', 6],
    ['S12-05', 'Cho tam giác ABC có AB bằng 0,8 deximet, AC = 4 cm', 8],
    ['S12-06', 'Cho tam giác ABC có AB dài 1,2 de xi met, AC = 5 cm', 12],
    ['S12-07', 'Cho tam giác ABC có AB = 1 m, AC = 50 cm', 100],
    ['S12-08', 'Cho tam giác ABC có AB dài 2 mét, AC = 80 cm', 200],
    ['S12-09', 'Cho tam giác ABC có AB bằng 1,5 met, AC = 60 cm', 150],
    ['S12-10', 'Cho tam giác ABC có AB = 0,25 m, AC = 10 cm', 25],
    ['S12-11', 'Cho tam giác ABC có AB = 0.05 m, AC = 3 cm', 5],
    ['S12-12', 'Cho tam giác ABC có AB dài hai đề xi mét, AC = 10 cm', 20],
    ['S12-13', 'Cho tam giác ABC có AB dài một mét, AC = 40 cm', 100],
    ['S12-14', 'Cho tam giác ABC có AB = 0,3dm, AC = 2 cm', 3],
    ['S12-15', 'Cho tam giác ABC có AB = 0,08m, AC = 5 cm', 8],
    ['S12-16', 'Cho tam giác ABC có AB dài 2,5 dm, AC = 10 cm', 25],
    ['S12-17', 'Cho tam giác ABC có AB bằng 0,75 đề xi mét, AC = 4 cm', 7.5],
    ['S12-18', 'Cho tam giác ABC có AB bằng 0,12 mét, AC = 5 cm', 12],
    ['S12-19', 'Cho tam giác ABC có AB dài ba đề xi mét, AC = 15 cm', 30],
    ['S12-20', 'Cho tam giác ABC có AB dài 0,2 m, AC = 10 cm', 20],
  ];
  for (const [id, text, exp] of cases) {
    it(`${id}: ${text}`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      const m = findMeasure(r.scene!, 'A', 'B');
      expect(m?.valueCm).toBeCloseTo(exp, 3);
      expect(m?.unit).toBe('cm');
    });
  }
});

// ============================================================================
// S13 (20 cases): Chống xung đột đơn vị `m` (mét) với tên đỉnh `M`
// ============================================================================
describe('S13 — Chống xung đột đơn vị m với tên đỉnh M (20 cases)', () => {
  const cases: [string, string, [string, string, number], string[]][] = [
    ['S13-01', 'Cho tam giác MNP có MN = 1 m, MP = 50 cm', ['M', 'N', 100], ['M', 'N', 'P']],
    ['S13-02', 'Cho tam giác ABC có AB = 2 m, gọi M là trung điểm BC', ['A', 'B', 200], ['A', 'B', 'C', 'M']],
    ['S13-03', 'Cho tam giác ABM có AB = 30 mm, AM = 4 cm', ['A', 'B', 3], ['A', 'B', 'M']],
    ['S13-04', 'Cho tam giác ABM có AM = 2 m, BM = 150 cm', ['A', 'M', 200], ['A', 'B', 'M']],
    ['S13-05', 'Cho tam giác MNP vuông tại M có MN = 30 mm, MP = 4 cm', ['M', 'N', 3], ['M', 'N', 'P']],
    ['S13-06', 'Cho hình chữ nhật MNPQ có MN = 1 m, MQ = 50 cm', ['M', 'N', 100], ['M', 'N', 'P', 'Q']],
    ['S13-07', 'Cho tam giác ABC có AB = 5 cm, gọi M là trung điểm AB, AC = 30 mm', ['A', 'C', 3], ['A', 'B', 'C', 'M']],
    ['S13-08', 'Cho tam giác MAC có MA = 40 mm, MC = 3 cm', ['M', 'A', 4], ['M', 'A', 'C']],
    ['S13-09', 'Cho tam giác ABC có AB = 1 mét, gọi M là trung điểm AC, nối B và M', ['A', 'B', 100], ['A', 'B', 'C', 'M']],
    ['S13-10', 'Cho hình vuông MNPQ có MN = 0,5 dm', ['M', 'N', 5], ['M', 'N', 'P', 'Q']],
    ['S13-11', 'Cho tam giác BMA có BM = 30 mm, BA = 5 cm', ['B', 'M', 3], ['B', 'M', 'A']],
    ['S13-12', 'Cho tam giác MHK có MH = 1 m, MK = 80 cm', ['M', 'H', 100], ['M', 'H', 'K']],
    ['S13-13', 'Cho tam giác ABC có AB = 4 cm, AC = 3 cm, gọi M là trung điểm BC', ['A', 'B', 4], ['A', 'B', 'C', 'M']],
    ['S13-14', 'Cho tam giác CDM có CD = 60 mm, CM = 5 cm', ['C', 'D', 6], ['C', 'D', 'M']],
    ['S13-15', 'Cho tam giác ABC có AB = 0,5 m, gọi M là hình chiếu của A lên BC', ['A', 'B', 50], ['A', 'B', 'C', 'M']],
    ['S13-16', 'Cho hình bình hành AMNP có AM = 2 dm, AP = 10 cm', ['A', 'M', 20], ['A', 'M', 'N', 'P']],
    ['S13-17', 'Cho tam giác MNP đều có MN = 40 mm', ['M', 'N', 4], ['M', 'N', 'P']],
    ['S13-18', 'Cho tam giác ABC có BC = 2 mét, gọi M là trọng tâm tam giác ABC', ['B', 'C', 200], ['A', 'B', 'C', 'M']],
    ['S13-19', 'Cho tam giác AMB cân tại M có MA = 5 cm, AB = 60 mm', ['A', 'B', 6], ['A', 'M', 'B']],
    ['S13-20', 'Cho hình chữ nhật ABCD có AB = 1 m, BC = 50 cm, gọi M là trung điểm AB', ['A', 'B', 100], ['A', 'B', 'C', 'D', 'M']],
  ];
  for (const [id, text, [a, b, exp], pts] of cases) {
    it(`${id}: ${text}`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      for (const p of pts) expect(r.scene!.pts[p]).toBeDefined();
      const m = findMeasure(r.scene!, a, b);
      expect(m?.valueCm).toBeCloseTo(exp, 2);
    });
  }
});

// ============================================================================
// S14 (20 cases): Số thập phân, phân số & số đọc bằng chữ tiếng Việt
// ============================================================================
describe('S14 — Số thập phân, "rưỡi", "nửa" & số đọc bằng chữ tiếng Việt (20 cases)', () => {
  const cases: [string, string, number][] = [
    ['S14-01', 'Cho tam giác ABC có AB = 5 cm, AC dài hai phẩy năm mi li mét', 0.25],
    ['S14-02', 'Cho tam giác ABC có AB = 5 cm, AC dài ba xăng ti mét rưỡi', 3.5],
    ['S14-03', 'Cho tam giác ABC có AB = 5 cm, AC dài nửa đề xi mét', 5],
    ['S14-04', 'Cho tam giác ABC có AB = 5 cm, AC = 0,25 dm', 2.5],
    ['S14-05', 'Cho tam giác ABC có AB = 5 cm, AC = 1.5 cm', 1.5],
    ['S14-06', 'Cho tam giác ABC có AB = 5 cm, AC dài nửa xăng ti mét', 0.5],
    ['S14-07', 'Cho tam giác ABC có AB = 5 cm, AC dài hai xăng ti mét rưỡi', 2.5],
    ['S14-08', 'Cho tam giác ABC có AB = 5 cm, AC dài một đề xi mét rưỡi', 15],
    ['S14-09', 'Cho tam giác ABC có AB = 5 cm, AC dài bốn phẩy năm cm', 4.5],
    ['S14-10', 'Cho tam giác ABC có AB = 5 cm, AC bằng không phẩy năm dm', 5],
    ['S14-11', 'Cho tam giác ABC có AB = 5 cm, AC bằng không phẩy hai cm', 0.2],
    ['S14-12', 'Cho tam giác ABC có AB = 5 cm, AC dài một phẩy hai cm', 1.2],
    ['S14-13', 'Cho tam giác ABC có AB = 5 cm, AC dài ba phẩy năm mm', 0.35],
    ['S14-14', 'Cho tam giác ABC có AB = 5 cm, AC dài nửa mét', 50],
    ['S14-15', 'Cho tam giác ABC có AB = 5 cm, AC dài một mét rưỡi', 150],
    ['S14-16', 'Cho tam giác ABC có AB = 5 cm, AC dài bốn mi li mét rưỡi', 0.45],
    ['S14-17', 'Cho tam giác ABC có AB = 5 cm, AC bằng hai mươi lăm mm', 2.5],
    ['S14-18', 'Cho tam giác ABC có AB = 5 cm, AC bằng mười hai mm', 1.2],
    ['S14-19', 'Cho tam giác ABC có AB = 5 cm, AC bằng 0,75 cm', 0.75],
    ['S14-20', 'Cho tam giác ABC có AB = 5 cm, AC bằng ba chấm hai cm', 3.2],
  ];
  for (const [id, text, exp] of cases) {
    it(`${id}: ${text}`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      const m = findMeasure(r.scene!, 'A', 'C');
      expect(m?.valueCm).toBeCloseTo(exp, 3);
    });
  }
});

// ============================================================================
// S15 (20 cases): Ghi đè nối tiếp nhiều lần trên cùng 1 cạnh
// ============================================================================
describe('S15 — Ghi đè nối tiếp nhiều lần trên cùng 1 cạnh (20 cases)', () => {
  const chains: [string, string[], number][] = [
    ['S15-01', ['Cho tam giác ABC có AB = 5 cm, AC = 2 cm', 'AC bằng 2 mm'], 0.2],
    ['S15-02', ['Cho tam giác ABC có AB = 5 cm, AC = 2 cm', 'AC bằng 2 mm', 'AC bằng 0,5 dm'], 5],
    ['S15-03', ['Cho tam giác ABC có AB = 5 cm, AC = 2 cm', 'AC bằng 2 mm', 'AC bằng 0,5 dm', 'AC bằng 30 mm'], 3],
    ['S15-04', ['Cho tam giác ABC có AB = 5 cm, AC = 4 cm', 'AC dài 15 mi li mét'], 1.5],
    ['S15-05', ['Cho tam giác ABC có AB = 5 cm, AC = 1 cm', 'AC dài 1 dm'], 10],
    ['S15-06', ['Cho tam giác ABC có AB = 5 cm, AC = 3 cm', 'AC = 0,4 cm'], 0.4],
    ['S15-07', ['Cho tam giác ABC có AB = 5 cm, AC = 3 cm', 'AC = 5 mm', 'AC = 25 mm'], 2.5],
    ['S15-08', ['Cho tam giác ABC có AB = 6 cm, AC = 4 cm', 'AC bằng một đề xi mét'], 10],
    ['S15-09', ['Cho tam giác ABC có AB = 6 cm, AC = 4 cm', 'AC dài ba xăng ti mét rưỡi'], 3.5],
    ['S15-10', ['Cho tam giác ABC có AB = 6 cm, AC = 4 cm', 'AC dài nửa đề xi mét'], 5],
    ['S15-11', ['Cho tam giác ABC vuông tại A có AB = 3 cm, AC = 4 cm', 'AC bằng 60 mm'], 6],
    ['S15-12', ['Cho tam giác ABC vuông tại A có AB = 3 cm, AC = 4 cm', 'AC bằng 2 mm'], 0.2],
    ['S15-13', ['Cho tam giác ABC có AB = 5 cm, AC = 2 cm', 'AC bằng 10 mm', 'AC bằng 40 mm'], 4],
    ['S15-14', ['Cho tam giác ABC có AB = 5 cm, AC = 2 cm', 'AC dài 0,1 m'], 10],
    ['S15-15', ['Cho tam giác ABC có AB = 5 cm, AC = 2 cm', 'AC dài 8 mi-li-mét'], 0.8],
    ['S15-16', ['Cho tam giác ABC có AB = 5 cm, AC = 2 cm', 'AC = 3 cm', 'AC = 2 mm'], 0.2],
    ['S15-17', ['Cho tam giác ABC có AB = 5 cm, AC = 2 cm', 'AC = 0,2 dm', 'AC = 0,8 dm'], 8],
    ['S15-18', ['Cho tam giác ABC có AB = 5 cm, AC = 2 cm', 'AC dài năm mi li mét'], 0.5],
    ['S15-19', ['Cho tam giác ABC có AB = 5 cm, AC = 2 cm', 'AC bằng 1,2 cm', 'AC bằng 12 mm', 'AC bằng 35 mm'], 3.5],
    ['S15-20', ['Cho tam giác ABC có AB = 5 cm, AC = 2 cm', 'AC bằng 20 mili met', 'AC bằng 2 mm'], 0.2],
  ];
  for (const [id, steps, exp] of chains) {
    it(`${id}: ${steps.join(' -> ')}`, () => {
      let s = applyVoiceGeometryStep([], steps[0]);
      for (let i = 1; i < steps.length; i++) {
        s = applyVoiceGeometryStep(s.figures, steps[i]);
        expect(s.handled).toBe(true);
      }
      const acMeasures = (s.figures[0].scene.measures ?? []).filter((m) => m.pts.slice().sort().join('') === 'AC');
      expect(acMeasures).toHaveLength(1);
      expect(acMeasures[0].valueCm).toBeCloseTo(exp, 3);
    });
  }
});

// ============================================================================
// S16 (20 cases): Ghi đè đảo thứ tự tên đỉnh (AB ↔ BA, AC ↔ CA) không trùng nhãn
// ============================================================================
describe('S16 — Ghi đè đảo thứ tự tên đỉnh không trùng nhãn (20 cases)', () => {
  const cases: [string, string, string, string, string, number][] = [
    ['S16-01', 'Cho tam giác ABC có AB = 5 cm, AC = 2 cm', 'BA bằng 20 mm', 'A', 'B', 2],
    ['S16-02', 'Cho tam giác ABC có AB = 5 cm, AC = 2 cm', 'CA bằng 2 mm', 'A', 'C', 0.2],
    ['S16-03', 'Cho tam giác ABC có AB = 5 cm, AC = 2 cm', 'BA = 8 cm', 'A', 'B', 8],
    ['S16-04', 'Cho tam giác ABC có AB = 5 cm, AC = 2 cm', 'CA dài 35 mm', 'A', 'C', 3.5],
    ['S16-05', 'Cho tam giác ABC có AB = 5 cm, BC = 4 cm', 'CB bằng 30 mm', 'B', 'C', 3],
    ['S16-06', 'Cho hình chữ nhật ABCD có AB = 6 cm, BC = 3 cm', 'BA bằng 8 cm', 'A', 'B', 8],
    ['S16-07', 'Cho hình chữ nhật ABCD có AB = 6 cm, BC = 3 cm', 'CB bằng 20 mm', 'B', 'C', 2],
    ['S16-08', 'Cho hình chữ nhật ABCD có AB = 6 cm, AD = 3 cm', 'DA bằng 40 mm', 'A', 'D', 4],
    ['S16-09', 'Cho hình bình hành ABCD có AB = 6 cm, AD = 4 cm', 'BA bằng 50 mm', 'A', 'B', 5],
    ['S16-10', 'Cho hình bình hành ABCD có AB = 6 cm, AD = 4 cm', 'DA bằng 25 mm', 'A', 'D', 2.5],
    ['S16-11', 'Cho tam giác DEF có DE = 5 cm, DF = 3 cm', 'ED bằng 40 mm', 'D', 'E', 4],
    ['S16-12', 'Cho tam giác DEF có DE = 5 cm, DF = 3 cm', 'FD bằng 15 mm', 'D', 'F', 1.5],
    ['S16-13', 'Cho tam giác HGK có HG = 4 cm, HK = 3 cm', 'GH bằng 60 mm', 'H', 'G', 6],
    ['S16-14', 'Cho tam giác HGK có HG = 4 cm, HK = 3 cm', 'KH bằng 20 mm', 'H', 'K', 2],
    ['S16-15', 'Cho tam giác MNP có MN = 5 cm, MP = 4 cm', 'NM bằng 30 mm', 'M', 'N', 3],
    ['S16-16', 'Cho tam giác MNP có MN = 5 cm, MP = 4 cm', 'PM bằng 2 mm', 'M', 'P', 0.2],
    ['S16-17', 'Cho tam giác ABC vuông tại A có AB = 3 cm, AC = 4 cm', 'BA bằng 6 cm', 'A', 'B', 6],
    ['S16-18', 'Cho tam giác ABC vuông tại A có AB = 3 cm, AC = 4 cm', 'CA bằng 80 mm', 'A', 'C', 8],
    ['S16-19', 'Cho tam giác PQR có PQ = 5 cm, PR = 3 cm', 'QP bằng 0,7 dm', 'P', 'Q', 7],
    ['S16-20', 'Cho tam giác PQR có PQ = 5 cm, PR = 3 cm', 'RP bằng 45 mm', 'P', 'R', 4.5],
  ];
  for (const [id, init, follow, a, b, exp] of cases) {
    it(`${id}: "${init}" -> "${follow}"`, () => {
      const s1 = applyVoiceGeometryStep([], init);
      const s2 = applyVoiceGeometryStep(s1.figures, follow);
      expect(s2.handled).toBe(true);
      const k = [a, b].sort().join('');
      const matched = (s2.figures[0].scene.measures ?? []).filter((m) => m.pts.slice().sort().join('') === k);
      expect(matched).toHaveLength(1);
      expect(matched[0].valueCm).toBeCloseTo(exp, 3);
    });
  }
});

// ============================================================================
// S17 (20 cases): Trộn 3–4 đơn vị khác nhau trong cùng 1 câu
// ============================================================================
describe('S17 — Trộn nhiều đơn vị khác nhau trong cùng 1 câu (20 cases)', () => {
  const cases: [string, string, [string, string, number][]][] = [
    ['S17-01', 'Cho tam giác ABC có AB = 5 cm, AC = 30 mm, BC = 0,4 dm', [['A', 'B', 5], ['A', 'C', 3], ['B', 'C', 4]]],
    ['S17-02', 'Cho tam giác ABC có AB = 60 mm, AC = 0,8 dm, BC = 10 cm', [['A', 'B', 6], ['A', 'C', 8], ['B', 'C', 10]]],
    ['S17-03', 'Cho tam giác ABC có AB = 1 m, AC = 8 dm, BC = 60 cm', [['A', 'B', 100], ['A', 'C', 80], ['B', 'C', 60]]],
    ['S17-04', 'Cho tam giác ABC có AB = 5 cm, AC = 20 mm', [['A', 'B', 5], ['A', 'C', 2]]],
    ['S17-05', 'Cho tam giác ABC có AB = 0,5 dm, AC = 40 mm', [['A', 'B', 5], ['A', 'C', 4]]],
    ['S17-06', 'Cho tam giác ABC có AB = 0,1 m, AC = 6 cm, BC = 80 mm', [['A', 'B', 10], ['A', 'C', 6], ['B', 'C', 8]]],
    ['S17-07', 'Cho hình chữ nhật ABCD có AB = 0,6 dm, BC = 30 mm', [['A', 'B', 6], ['B', 'C', 3]]],
    ['S17-08', 'Cho hình chữ nhật ABCD có AB = 1 m, AD = 5 dm', [['A', 'B', 100], ['A', 'D', 50]]],
    ['S17-09', 'Cho hình bình hành ABCD có AB = 80 mm, AD = 0,5 dm', [['A', 'B', 8], ['A', 'D', 5]]],
    ['S17-10', 'Cho tam giác ABC vuông tại A có AB = 30 mm, AC = 0,4 dm', [['A', 'B', 3], ['A', 'C', 4]]],
    ['S17-11', 'Cho tam giác ABC có AB = 7 cm, AC = 50 mm, BC = 0,6 dm', [['A', 'B', 7], ['A', 'C', 5], ['B', 'C', 6]]],
    ['S17-12', 'Cho tam giác DEF có DE = 0,5 m, DF = 4 dm, EF = 30 cm', [['D', 'E', 50], ['D', 'F', 40], ['E', 'F', 30]]],
    ['S17-13', 'Cho hình thang vuông ABCD vuông tại A và D có AB = 0,6 dm, CD = 30 mm, AD = 4 cm', [['A', 'B', 6], ['C', 'D', 3], ['A', 'D', 4]]],
    ['S17-14', 'Cho tam giác HGK có HG = 40 mm, HK = 5 cm, GK = 0,6 dm', [['H', 'G', 4], ['H', 'K', 5], ['G', 'K', 6]]],
    ['S17-15', 'Cho hình chữ nhật MNPQ có MN = 120 mm, MQ = 0,6 dm', [['M', 'N', 12], ['M', 'Q', 6]]],
    ['S17-16', 'Cho tam giác ABC có AB = 0,05 m, AC = 30 mm, BC = 4 cm', [['A', 'B', 5], ['A', 'C', 3], ['B', 'C', 4]]],
    ['S17-17', 'Cho tam giác PQR có PQ = 100 mm, PR = 0,8 dm, QR = 6 cm', [['P', 'Q', 10], ['P', 'R', 8], ['Q', 'R', 6]]],
    ['S17-18', 'Cho hình bình hành EFGH có EF = 0,1 m, EH = 50 mm', [['E', 'F', 10], ['E', 'H', 5]]],
    ['S17-19', 'Cho tam giác ABC có AB = 5 cm, AC = 2 mm', [['A', 'B', 5], ['A', 'C', 0.2]]],
    ['S17-20', 'Cho hình hộp chữ nhật ABCD.A\'B\'C\'D\' có AB = 60 mm, AD = 0,4 dm, AA\' = 5 cm', [['A', 'B', 6], ['A', 'D', 4], ['A', "A'", 5]]],
  ];
  for (const [id, text, checks] of cases) {
    it(`${id}: ${text}`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      for (const [a, b, exp] of checks) {
        const m = findMeasure(r.scene!, a, b);
        expect(m?.valueCm).toBeCloseTo(exp, 3);
      }
    });
  }
});

// ============================================================================
// S18 (20 cases): Định dạng nhãn chuẩn cm sạch, cấm rác float
// ============================================================================
describe('S18 — Định dạng nhãn chuẩn cm sạch sẽ (20 cases)', () => {
  const cases: [string, number, string, string][] = [
    ['S18-01', 2, 'mm', '0,2 cm'],
    ['S18-02', 3, 'mm', '0,3 cm'],
    ['S18-03', 15, 'mm', '1,5 cm'],
    ['S18-04', 20, 'mm', '2 cm'],
    ['S18-05', 1, 'mm', '0,1 cm'],
    ['S18-06', 25, 'mm', '2,5 cm'],
    ['S18-07', 0.5, 'dm', '5 cm'],
    ['S18-08', 0.25, 'dm', '2,5 cm'],
    ['S18-09', 0.3, 'dm', '3 cm'],
    ['S18-10', 1.2, 'dm', '12 cm'],
    ['S18-11', 1, 'm', '100 cm'],
    ['S18-12', 0.05, 'm', '5 cm'],
    ['S18-13', 0.003, 'm', '0,3 cm'],
    ['S18-14', 0.15, 'm', '15 cm'],
    ['S18-15', 2.5, 'cm', '2,5 cm'],
    ['S18-16', 5, 'cm', '5 cm'],
    ['S18-17', 7, 'mm', '0,7 cm'],
    ['S18-18', 12.5, 'mm', '1,25 cm'],
    ['S18-19', 0.04, 'dm', '0,4 cm'],
    ['S18-20', 0.002, 'm', '0,2 cm'],
  ];
  for (const [id, v, u, expectedLabel] of cases) {
    it(`${id}: ${v} ${u} -> "${expectedLabel}"`, () => {
      const cm = convertLengthToCm(v, u);
      const lbl = formatCmLabel(cm);
      expect(lbl).toBe(expectedLabel);
      expect(lbl).not.toMatch(/00000|99999/);
    });
  }
});

// ============================================================================
// S19 (20 cases): Câu nói cộc/đứt quãng kiểu STT thực tế để cập nhật số đo
// ============================================================================
describe('S19 — Câu nói cộc/tự sửa kiểu STT thực tế (20 cases)', () => {
  const cases: [string, string, number][] = [
    ['S19-01', 'AC bằng 2 mm', 0.2],
    ['S19-02', 'đổi AC thành 2 mi li mét', 0.2],
    ['S19-03', 'sửa lại AC còn 2 mm', 0.2],
    ['S19-04', 'cho AC 2 mm thôi', 0.2],
    ['S19-05', 'chỉnh lại AC thành 15 mm', 1.5],
    ['S19-06', 'sửa AC bằng 30 milimet', 3],
    ['S19-07', 'đổi AC sang 0,4 dm', 4],
    ['S19-08', 'đặt lại AC là 25 mm', 2.5],
    ['S19-09', 'cho cạnh AC 35 mm nhé', 3.5],
    ['S19-10', 'sửa lại cạnh AC còn 10 mm nha', 1],
    ['S19-11', 'AC dài 5 mm thôi', 0.5],
    ['S19-12', 'đổi AC thành ba mi li mét', 0.3],
    ['S19-13', 'sửa AC thành năm mi li mét', 0.5],
    ['S19-14', 'cho AC 4 cm thôi', 4],
    ['S19-15', 'chỉnh AC về 20 mm', 2],
    ['S19-16', 'đổi đoạn AC thành 18 mm', 1.8],
    ['S19-17', 'AC còn 6 mm', 0.6],
    ['S19-18', 'AC thành 12 mm', 1.2],
    ['S19-19', 'sửa lại AC bằng 0,3 dm', 3],
    ['S19-20', 'đổi AC thành hai xăng ti mét rưỡi', 2.5],
  ];
  for (const [id, follow, exp] of cases) {
    it(`${id}: "${follow}" -> ${exp} cm`, () => {
      const s1 = applyVoiceGeometryStep([], 'Cho tam giác ABC có AB = 5 cm, AC = 2 cm');
      const s2 = applyVoiceGeometryStep(s1.figures, follow);
      expect(s2.handled).toBe(true);
      const m = findMeasure(s2.figures[0].scene, 'A', 'C');
      expect(m?.valueCm).toBeCloseTo(exp, 3);
    });
  }
});

// ============================================================================
// S20 (20 cases): Quy đổi đơn vị cho đường tròn & hình khối
// ============================================================================
describe('S20 — Quy đổi đơn vị cho đường tròn & hình khối (20 cases)', () => {
  const circleCases: [string, string, number][] = [
    ['S20-01', 'Cho đường tròn tâm O bán kính 25 mm', 2.5],
    ['S20-02', 'Cho đường tròn tâm O đường kính 0,8 dm', 4],
    ['S20-03', 'Cho đường tròn tâm O bán kính 0,5 dm', 5],
    ['S20-04', 'Cho đường tròn tâm O đường kính 60 mm', 3],
    ['S20-05', 'Cho đường tròn tâm O bán kính 1 m', 100],
    ['S20-06', 'Cho đường tròn tâm O bán kính 30 mi li mét', 3],
    ['S20-07', 'Cho đường tròn tâm O đường kính 100 milimet', 5],
    ['S20-08', 'Cho đường tròn tâm O bán kính nửa đề xi mét', 5],
    ['S20-09', 'Cho đường tròn tâm O bán kính ba xăng ti mét rưỡi', 3.5],
    ['S20-10', 'Cho đường tròn tâm O đường kính 0,1 m', 5],
  ];
  for (const [id, text, expR] of circleCases) {
    it(`${id}: ${text}`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene?.circles?.[0]?.r).toBeCloseTo(expR, 3);
    });
  }

  const solidCases: [string, string, [string, string, number]][] = [
    ['S20-11', 'Cho hình chóp S.ABCD có đáy là hình vuông cạnh 40 mm, SA vuông góc với đáy, SA dài 50 mm', ['S', 'A', 5]],
    ['S20-12', 'Cho hình chóp S.ABCD có đáy là hình chữ nhật có AB = 60 mm, AD = 40 mm, SA vuông góc với đáy, SA = 0,5 dm', ['S', 'A', 5]],
    ['S20-13', "Cho hình hộp chữ nhật ABCD.A'B'C'D' có AB = 60 mm, AD = 40 mm, AA' = 120 mm", ['A', "A'", 12]],
    ['S20-14', "Cho hình hộp chữ nhật ABCD.A'B'C'D' có AB = 0,6 dm, AD = 0,4 dm, AA' = 0,5 dm", ['A', 'B', 6]],
    ['S20-15', "Cho hình lăng trụ đứng ABC.A'B'C' có đáy ABC vuông tại A, AB = 30 mm, AC = 40 mm, AA' = 0,5 dm", ['A', "A'", 5]],
    ['S20-16', 'Cho tứ diện S.ABC có SA vuông góc với đáy, AB = 30 mm, AC = 40 mm, SA = 50 mm', ['S', 'A', 5]],
    ['S20-17', 'Cho hình chóp S.ABCD có đáy là hình vuông cạnh 0,4 dm, SA vuông góc với đáy và SA = 60 mm', ['S', 'A', 6]],
    ['S20-18', 'Cho hình lập phương ABCD.A\'B\'C\'D\' có AB = 40 mm', ['A', 'B', 4]],
    ['S20-19', 'Cho hình chóp S.ABCD có đáy là hình chữ nhật có AB = 0,8 dm, AD = 50 mm, SA vuông góc với đáy, SA = 70 mm', ['A', 'B', 8]],
    ['S20-20', 'Cho tứ diện S.ABC có SA, SB, SC đôi một vuông góc, SA = 30 mm, SB = 40 mm, SC = 0,5 dm', ['S', 'C', 5]],
  ];
  for (const [id, text, [a, b, expCm]] of solidCases) {
    it(`${id}: ${text}`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      const m = findMeasure(r.scene!, a, b);
      expect(m?.valueCm).toBeCloseTo(expCm, 2);
    });
  }
});
