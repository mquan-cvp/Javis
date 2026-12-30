/**
 * WAVE 1 (S01–S10 | 200 cases): Đa hình độc lập & Tách mệnh đề "và" [LỖ HỔNG #1]
 */
import {describe, expect, it} from 'vitest';
import {
  applyVoiceGeometryStep,
  parseMultiGeometry,
  splitIndependentFigures,
} from '../../utils/geoMulti';
import {parseGeometryProblem} from '../../utils/geometryProblem';
import {assertNonOverlappingBoxes, findMeasure} from './_helpers';

// ============================================================================
// S01 (20 cases): 2 tam giác rời trong 1 câu (mọi tổ hợp thường/vuông/cân/đều)
// ============================================================================
describe('S01 — 2 tam giác rời trong 1 câu (20 cases)', () => {
  const cases: [string, string, string[], string[]][] = [
    ['S01-01', 'Cho tam giác ABC và tam giác HGK', ['A', 'B', 'C'], ['H', 'G', 'K']],
    ['S01-02', 'Vẽ tam giác ABC và tam giác DEF', ['A', 'B', 'C'], ['D', 'E', 'F']],
    ['S01-03', 'Cho tam giác ABC vuông tại A và tam giác MNP vuông tại M', ['A', 'B', 'C'], ['M', 'N', 'P']],
    ['S01-04', 'Cho tam giác ABC cân tại A và tam giác DEF cân tại D', ['A', 'B', 'C'], ['D', 'E', 'F']],
    ['S01-05', 'Cho tam giác đều ABC và tam giác đều HGK', ['A', 'B', 'C'], ['H', 'G', 'K']],
    ['S01-06', 'Cho tam giác ABC vuông cân tại A và tam giác PQR đều', ['A', 'B', 'C'], ['P', 'Q', 'R']],
    ['S01-07', 'Vẽ tam giác MNP cùng với tam giác XYZ', ['M', 'N', 'P'], ['X', 'Y', 'Z']],
    ['S01-08', 'Dựng tam giác IJK với tam giác UVW', ['I', 'J', 'K'], ['U', 'V', 'W']],
    ['S01-09', 'Cho tam giác tù ABC và tam giác nhọn DEF', ['A', 'B', 'C'], ['D', 'E', 'F']],
    ['S01-10', 'Cho tam giác ABC vuông tại B và tam giác KLM cân tại K', ['A', 'B', 'C'], ['K', 'L', 'M']],
    ['S01-11', 'Cho tam giác EFG và tam giác RST vuông tại R', ['E', 'F', 'G'], ['R', 'S', 'T']],
    ['S01-12', 'Cho tam giác ABC có AB = 5 cm và tam giác HGK có HG = 4 cm', ['A', 'B', 'C'], ['H', 'G', 'K']],
    ['S01-13', 'Cho tam giác ABC có đường cao AH và tam giác DEF có trung tuyến DM', ['A', 'B', 'C', 'H'], ['D', 'E', 'F', 'M']],
    ['S01-14', 'Vẽ tam giác PQR cân tại Q cùng với tam giác LMN đều', ['P', 'Q', 'R'], ['L', 'M', 'N']],
    ['S01-15', 'Cho tam giác ABC vuông tại C và tam giác HGK vuông tại K', ['A', 'B', 'C'], ['H', 'G', 'K']],
    ['S01-16', 'Cho tam giác DEF có DE = 6 cm và tam giác MNP có MN = 30 mm', ['D', 'E', 'F'], ['M', 'N', 'P']],
    ['S01-17', 'Cho tam giác ABC cân tại B và tam giác UVW vuông tại U', ['A', 'B', 'C'], ['U', 'V', 'W']],
    ['S01-18', 'Vẽ tam giác GHI và tam giác JKL đều cạnh 4 cm', ['G', 'H', 'I'], ['J', 'K', 'L']],
    ['S01-19', 'Cho tam giác ABC có M là trung điểm AB và tam giác DEF có N là trung điểm DE', ['A', 'B', 'C', 'M'], ['D', 'E', 'F', 'N']],
    ['S01-20', 'Cho tam giác XYZ vuông tại Y cùng với tam giác ABC đều cạnh 3 cm', ['X', 'Y', 'Z'], ['A', 'B', 'C']],
  ];
  for (const [id, text, p1, p2] of cases) {
    it(`${id}: ${text}`, () => {
      const res = parseMultiGeometry(text);
      expect(res.figures).toHaveLength(2);
      for (const p of p1) expect(res.figures[0].scene.pts[p]).toBeDefined();
      for (const p of p2) expect(res.figures[1].scene.pts[p]).toBeDefined();
      assertNonOverlappingBoxes(res.figures);
    });
  }
});

// ============================================================================
// S02 (20 cases): 3–4 hình độc lập trong 1 câu
// ============================================================================
describe('S02 — 3 đến 4 hình độc lập trong 1 câu (20 cases)', () => {
  const cases: [string, string, number][] = [
    ['S02-01', 'Cho tam giác ABC, tam giác DEF và đường tròn tâm O bán kính 3 cm', 3],
    ['S02-02', 'Vẽ tam giác ABC, hình vuông MNPQ và đường tròn tâm O bán kính 2 cm', 3],
    ['S02-03', 'Cho hình vuông ABCD, hình chữ nhật EFGH và hình thoi MNPQ', 3],
    ['S02-04', 'Cho tam giác ABC, tam giác HGK, hình vuông MNPQ và đường tròn tâm O bán kính 3 cm', 4],
    ['S02-05', 'Vẽ đường tròn tâm O bán kính 3 cm, đường tròn tâm I bán kính 2 cm và tam giác ABC', 3],
    ['S02-06', 'Cho hình bình hành ABCD, hình thang EFGH và tam giác MNP', 3],
    ['S02-07', 'Cho tam giác vuông ABC tại A, hình chữ nhật MNPQ và đường tròn tâm O bán kính 4 cm', 3],
    ['S02-08', 'Vẽ tam giác đều ABC, tam giác cân DEF tại D và tam giác vuông GHI tại G', 3],
    ['S02-09', 'Cho hình vuông ABCD cạnh 4 cm, hình chữ nhật EFGH có EF = 5 cm và đường tròn tâm O bán kính 2 cm', 3],
    ['S02-10', 'Cho tam giác ABC, hình thang vuông DEFG, hình bình hành MNPQ và đường tròn tâm I bán kính 3 cm', 4],
    ['S02-11', 'Vẽ đường tròn tâm O bán kính 2 cm, tam giác ABC và hình vuông MNPQ', 3],
    ['S02-12', 'Cho tam giác ABC, hình thoi DEFG và đường tròn tâm O bán kính 30 mm', 3],
    ['S02-13', 'Cho hình chữ nhật ABCD, tam giác EFG đều và hình thang cân MNPQ', 3],
    ['S02-14', 'Vẽ tam giác ABC, tam giác DEF, tam giác GHI và tam giác KLM', 4],
    ['S02-15', 'Cho hình vuông ABCD, đường tròn tâm O bán kính 3 cm và đường tròn tâm K bán kính 2 cm', 3],
    ['S02-16', 'Cho tam giác ABC có AB = 4 cm, hình vuông DEFG cạnh 3 cm và đường tròn tâm O bán kính 2 cm', 3],
    ['S02-17', 'Vẽ hình bình hành ABCD, hình thoi EFGH, hình vuông MNPQ và tam giác RST', 4],
    ['S02-18', 'Cho tam giác ABC vuông tại A, đường tròn tâm O bán kính 3 cm và hình thang MNPQ', 3],
    ['S02-19', 'Cho hình thang vuông ABCD, tam giác EFG cân tại E và đường tròn tâm I bán kính 25 mm', 3],
    ['S02-20', 'Vẽ tam giác ABC, hình chữ nhật DEFG cùng với đường tròn tâm O bán kính 3 cm', 3],
  ];
  for (const [id, text, count] of cases) {
    it(`${id}: ${text}`, () => {
      const res = parseMultiGeometry(text);
      expect(res.figures).toHaveLength(count);
      assertNonOverlappingBoxes(res.figures);
    });
  }
});

// ============================================================================
// S03 (20 cases): Vẽ thêm hình mới qua nhiều câu nối tiếp không xóa hình cũ
// ============================================================================
describe('S03 — Vẽ thêm hình mới nối tiếp không xóa hình cũ (20 cases)', () => {
  const cases: [string, string[], number][] = [
    ['S03-01', ['Cho tam giác ABC', 'Vẽ thêm tam giác HGK'], 2],
    ['S03-02', ['Cho tam giác ABC', 'Vẽ thêm đường tròn tâm O bán kính 3 cm'], 2],
    ['S03-03', ['Cho hình vuông ABCD', 'Vẽ thêm hình chữ nhật MNPQ'], 2],
    ['S03-04', ['Cho tam giác ABC', 'Thêm đường tròn tâm O bán kính 2 cm', 'Vẽ thêm hình vuông MNPQ'], 3],
    ['S03-05', ['Cho đường tròn tâm O bán kính 3 cm', 'Vẽ thêm tam giác ABC vuông tại A'], 2],
    ['S03-06', ['Cho hình bình hành ABCD', 'Vẽ thêm hình thoi EFGH'], 2],
    ['S03-07', ['Cho tam giác ABC có AB = 5 cm', 'Vẽ thêm tam giác HGK có HG = 4 cm'], 2],
    ['S03-08', ['Cho hình chữ nhật ABCD có AB = 6 cm, BC = 4 cm', 'Thêm đường tròn tâm O bán kính 2 cm'], 2],
    ['S03-09', ['Cho tam giác đều ABC', 'Vẽ thêm hình thang cân DEFG'], 2],
    ['S03-10', ['Cho tam giác ABC', 'Vẽ thêm tam giác DEF', 'Vẽ thêm tam giác GHI'], 3],
    ['S03-11', ['Cho hình thoi ABCD', 'Vẽ thêm đường tròn tâm O bán kính 30 mm'], 2],
    ['S03-12', ['Cho tam giác ABC và tam giác HGK', 'Vẽ thêm đường tròn tâm O bán kính 3 cm'], 3],
    ['S03-13', ['Cho hình thang vuông ABCD', 'Thêm tam giác EFG vuông tại E'], 2],
    ['S03-14', ['Cho đường tròn tâm O bán kính 4 cm', 'Vẽ thêm đường tròn tâm I bán kính 2 cm'], 2],
    ['S03-15', ['Cho hình vuông ABCD cạnh 4 cm', 'Vẽ thêm tam giác đều EFG cạnh 3 cm'], 2],
    ['S03-16', ['Cho tam giác ABC cân tại A', 'Kèm theo hình vuông MNPQ'], 2],
    ['S03-17', ['Cho tứ giác ABCD', 'Vẽ thêm tam giác MNP'], 2],
    ['S03-18', ['Cho hình chữ nhật ABCD', 'Vẽ thêm hình bình hành MNPQ', 'Thêm đường tròn tâm O bán kính 2 cm'], 3],
    ['S03-19', ['Cho tam giác ABC vuông tại B', 'Vẽ thêm hình thang MNPQ'], 2],
    ['S03-20', ['Cho đường tròn tâm O bán kính 3 cm', 'Thêm hình vuông ABCD cạnh 4 cm', 'Vẽ thêm tam giác EFG'], 3],
  ];
  for (const [id, steps, expectedCount] of cases) {
    it(`${id}: ${steps.join(' -> ')}`, () => {
      let state = applyVoiceGeometryStep([], steps[0]);
      for (let i = 1; i < steps.length; i++) {
        state = applyVoiceGeometryStep(state.figures, steps[i]);
        expect(state.handled).toBe(true);
      }
      expect(state.figures).toHaveLength(expectedCount);
      assertNonOverlappingBoxes(state.figures);
    });
  }
});

// ============================================================================
// S04 (20 cases): Bẫy chữ "và" nội bộ 1 hình — CẤM tách nhầm thành 2 hình
// ============================================================================
describe('S04 — Bẫy chữ "và" nội bộ 1 hình (CẤM tách nhầm) (20 cases)', () => {
  const cases: [string, string][] = [
    ['S04-01', 'Cho hình thang ABCD, gọi giao của BD và AC là E'],
    ['S04-02', 'Cho tam giác ABC, gọi D là trung điểm AB, nối C và D'],
    ['S04-03', 'Cho tam giác ABC có AB = 5 cm và AC = 2 cm'],
    ['S04-04', 'Cho tam giác ABC nội tiếp đường tròn (O)'],
    ['S04-05', 'Cho tam giác ABC và đường tròn ngoại tiếp tam giác ABC'],
    ['S04-06', 'Cho tam giác ABC và đường tròn nội tiếp tam giác ABC'],
    ['S04-07', 'Cho tam giác ABC và đường tròn đường kính AB'],
    ['S04-08', 'Cho hình thang vuông ABCD vuông tại A và D'],
    ['S04-09', 'Cho hình chữ nhật ABCD có AB dài 6 cm và AD dài 4 cm'],
    ['S04-10', 'Cho tam giác ABC có M là trung điểm AB và N là trung điểm AC'],
    ['S04-11', 'Cho đường tròn tâm O bán kính 3 cm, lấy hai điểm A và B thuộc đường tròn (O)'],
    ['S04-12', 'Cho đường tròn tâm O bán kính 3 cm, từ A kẻ hai tiếp tuyến AB và AC tới đường tròn (O)'],
    ['S04-13', 'Cho hình bình hành ABCD, gọi O là giao điểm của AC và BD'],
    ['S04-14', 'Cho tam giác ABC có đường cao AH và trung tuyến AM'],
    ['S04-15', 'Cho hình chóp S.ABCD có đáy là hình vuông và SA vuông góc với đáy'],
    ['S04-16', 'Cho tam giác ABC, kẻ đường cao BD và CE cắt nhau tại H'],
    ['S04-17', 'Cho hình thoi ABCD có AC = 6 cm và BD = 4 cm'],
    ['S04-18', 'Cho tam giác ABC có AB = 3 cm, AC = 4 cm và BC = 5 cm'],
    ['S04-19', 'Cho hình hộp chữ nhật ABCD.A\'B\'C\'D\' có AB = 4 cm và AD = 3 cm'],
    ['S04-20', 'Cho tam giác ABC, gọi M và N lần lượt là trung điểm của AB và AC'],
  ];
  for (const [id, text] of cases) {
    it(`${id}: ${text}`, () => {
      expect(splitIndependentFigures(text)).toHaveLength(1);
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
    });
  }
});

// ============================================================================
// S05 (20 cases): Câu hỗn hợp phức tạp có "và" cả bên trong lẫn giữa các hình
// ============================================================================
describe('S05 — Câu hỗn hợp phức tạp nhiều mệnh đề & nhiều hình (20 cases)', () => {
  const cases: [string, string, number][] = [
    ['S05-01', 'Cho tam giác ABC có AB = 5 cm và AC = 3 cm, và tam giác HGK có HG = 4 cm', 2],
    ['S05-02', 'Cho tam giác ABC có M là trung điểm AB và nối C và M, và tam giác DEF vuông tại D', 2],
    ['S05-03', 'Cho hình chữ nhật ABCD có AB = 6 cm và BC = 3 cm, và đường tròn tâm O bán kính 2 cm', 2],
    ['S05-04', 'Cho hình thang vuông ABCD vuông tại A và D, và tam giác MNP đều cạnh 4 cm', 2],
    ['S05-05', 'Cho tam giác ABC có AB = 3 cm và AC = 4 cm, cùng với hình vuông MNPQ cạnh 3 cm', 2],
    ['S05-06', 'Cho hình bình hành ABCD có O là giao của AC và BD, và tam giác EFG cân tại E', 2],
    ['S05-07', 'Cho tam giác ABC vuông tại A có AB = 3 cm và AC = 4 cm, và tam giác DEF có DE = 5 cm và DF = 3 cm', 2],
    ['S05-08', 'Cho hình vuông ABCD có M là trung điểm AB và N là trung điểm CD, và đường tròn tâm O bán kính 3 cm', 2],
    ['S05-09', 'Cho tam giác ABC có đường cao AH và trung tuyến AM, và tam giác PQR vuông tại P', 2],
    ['S05-10', 'Cho đường tròn tâm O bán kính 3 cm, và hình chữ nhật ABCD có AB = 5 cm và AD = 3 cm', 2],
    ['S05-11', 'Cho tam giác ABC có AB = 4 cm và BC = 5 cm, và tam giác HGK có HG = 6 cm và HK = 4 cm', 2],
    ['S05-12', 'Cho hình thang ABCD có giao của AC và BD là I, và tam giác MNP có MN = 4 cm', 2],
    ['S05-13', 'Cho tam giác đều ABC cạnh 4 cm, và hình chữ nhật DEFG có DE = 5 cm và DG = 3 cm', 2],
    ['S05-14', 'Cho hình thoi ABCD có O là giao điểm AC và BD, cùng với đường tròn tâm I bán kính 25 mm', 2],
    ['S05-15', 'Cho tam giác ABC có D là trung điểm BC và nối A và D, và tam giác HGK đều', 2],
    ['S05-16', 'Cho hình vuông ABCD cạnh 4 cm, tam giác EFG có EF = 5 cm và EG = 3 cm, và đường tròn tâm O bán kính 2 cm', 3],
    ['S05-17', 'Cho tam giác ABC có AB = 5 cm và AC = 20 mm, và tam giác DEF có DE = 4 cm và DF = 30 mm', 2],
    ['S05-18', 'Cho hình chữ nhật ABCD có AB = 6 cm và AD = 30 mm, và hình vuông MNPQ cạnh 0,4 dm', 2],
    ['S05-19', 'Cho tam giác ABC cân tại A có AB = 5 cm, và đường tròn tâm O đường kính 60 mm', 2],
    ['S05-20', 'Cho tam giác ABC vuông tại A có AB = 3 cm và AC = 4 cm, cùng với tam giác HGK vuông tại H có HG = 6 cm và HK = 8 cm', 2],
  ];
  for (const [id, text, n] of cases) {
    it(`${id}: ${text}`, () => {
      const res = parseMultiGeometry(text);
      expect(res.figures).toHaveLength(n);
      assertNonOverlappingBoxes(res.figures);
    });
  }
});

// ============================================================================
// S06 (20 cases): Định tuyến cập nhật đúng hình mục tiêu ở câu sau
// ============================================================================
describe('S06 — Định tuyến cập nhật đúng hình mục tiêu ở câu sau (20 cases)', () => {
  const cases: [string, string, string, string, [string, string, number]][] = [
    ['S06-01', 'Cho tam giác ABC và tam giác HGK', 'HG bằng 40 mm', 'H', ['H', 'G', 4]],
    ['S06-02', 'Cho tam giác ABC và tam giác HGK', 'AB bằng 5 cm', 'A', ['A', 'B', 5]],
    ['S06-03', 'Cho tam giác ABC và tam giác HGK', 'HK bằng 3 cm', 'H', ['H', 'K', 3]],
    ['S06-04', 'Cho tam giác ABC và tam giác HGK', 'AC bằng 20 mm', 'A', ['A', 'C', 2]],
    ['S06-05', 'Cho hình vuông ABCD và hình chữ nhật MNPQ', 'MN bằng 6 cm', 'M', ['M', 'N', 6]],
    ['S06-06', 'Cho hình vuông ABCD và hình chữ nhật MNPQ', 'AB bằng 4 cm', 'A', ['A', 'B', 4]],
    ['S06-07', 'Cho hình vuông ABCD và hình chữ nhật MNPQ', 'NP bằng 30 mm', 'M', ['N', 'P', 3]],
    ['S06-08', 'Cho tam giác ABC và tam giác DEF', 'DE dài 5 cm', 'D', ['D', 'E', 5]],
    ['S06-09', 'Cho tam giác ABC và tam giác DEF', 'BC dài 6 cm', 'A', ['B', 'C', 6]],
    ['S06-10', 'Cho tam giác ABC và tam giác DEF', 'DF dài 0,4 dm', 'D', ['D', 'F', 4]],
    ['S06-11', 'Cho hình bình hành ABCD và hình chữ nhật EFGH', 'EF bằng 7 cm', 'E', ['E', 'F', 7]],
    ['S06-12', 'Cho hình bình hành ABCD và hình chữ nhật EFGH', 'AD bằng 3 cm', 'A', ['A', 'D', 3]],
    ['S06-13', 'Cho tam giác ABC, tam giác DEF và tam giác HGK', 'HG bằng 5 cm', 'H', ['H', 'G', 5]],
    ['S06-14', 'Cho tam giác ABC, tam giác DEF và tam giác HGK', 'EF bằng 4 cm', 'D', ['E', 'F', 4]],
    ['S06-15', 'Cho tam giác ABC, tam giác DEF và tam giác HGK', 'AB bằng 6 cm', 'A', ['A', 'B', 6]],
    ['S06-16', 'Cho tam giác ABC và đường tròn tâm O bán kính 3 cm', 'AB bằng 5 cm', 'A', ['A', 'B', 5]],
    ['S06-17', 'Cho tam giác ABC có AB = 5 cm và tam giác HGK có HG = 4 cm', 'GK bằng 30 mm', 'H', ['G', 'K', 3]],
    ['S06-18', 'Cho tam giác ABC có AB = 5 cm và tam giác HGK có HG = 4 cm', 'AC bằng 2 mm', 'A', ['A', 'C', 0.2]],
    ['S06-19', 'Cho hình thang ABCD và tam giác MNP', 'MN bằng 5 cm', 'M', ['M', 'N', 5]],
    ['S06-20', 'Cho tam giác PQR và tam giác XYZ', 'XY bằng 45 mm', 'X', ['X', 'Y', 4.5]],
  ];
  for (const [id, init, follow, targetPt, [a, b, expectedCm]] of cases) {
    it(`${id}: "${init}" -> "${follow}"`, () => {
      const s1 = applyVoiceGeometryStep([], init);
      const origCount = s1.figures.length;
      expect(origCount).toBeGreaterThanOrEqual(2);
      const s2 = applyVoiceGeometryStep(s1.figures, follow);
      expect(s2.handled).toBe(true);
      expect(s2.figures).toHaveLength(origCount);
      const target = s2.figures.find((f) => Boolean(f.scene.pts[targetPt]));
      expect(target).toBeDefined();
      const m = findMeasure(target!.scene, a, b);
      expect(m?.valueCm).toBeCloseTo(expectedCm, 2);
      assertNonOverlappingBoxes(s2.figures);
    });
  }
});

// ============================================================================
// S07 (20 cases): Tên đỉnh dễ đụng độ giữa 2 hình (A'B'C', O/O', H của HGK vs AH)
// ============================================================================
describe("S07 — Tên đỉnh dễ đụng độ giữa 2 hình (A'B'C', O/O', H vs AH) (20 cases)", () => {
  it('S07-01: Tam giác ABC và tam giác HGK, kẻ đường cao AD của ABC rồi trung điểm M của HG', () => {
    let s = applyVoiceGeometryStep([], 'Cho tam giác ABC và tam giác HGK');
    s = applyVoiceGeometryStep(s.figures, 'Kẻ đường cao AD');
    s = applyVoiceGeometryStep(s.figures, 'Gọi M là trung điểm HG');
    expect(s.figures).toHaveLength(2);
    const f1 = s.figures.find((f) => Boolean(f.scene.pts.A))!;
    const f2 = s.figures.find((f) => Boolean(f.scene.pts.H && f.scene.pts.G))!;
    expect(f1.scene.pts.D).toBeDefined();
    expect(f2.scene.pts.M).toBeDefined();
    expect(f1.scene.pts.M).toBeUndefined();
  });

  const pairs: [string, string, string, string][] = [
    ['S07-02', 'Cho đường tròn tâm O bán kính 3 cm và đường tròn tâm I bán kính 2 cm', 'O', 'I'],
    ['S07-03', 'Cho tam giác ABC và tam giác HGK', 'A', 'H'],
    ['S07-04', 'Cho tam giác ABC và hình vuông MNPQ', 'B', 'M'],
    ['S07-05', 'Cho tam giác DEF và đường tròn tâm O bán kính 3 cm', 'D', 'O'],
    ['S07-06', 'Cho hình vuông ABCD và hình thoi MNPQ', 'A', 'M'],
    ['S07-07', 'Cho tam giác PQR và tam giác STU', 'P', 'S'],
    ['S07-08', 'Cho hình chữ nhật ABCD và đường tròn tâm I bán kính 4 cm', 'A', 'I'],
    ['S07-09', 'Cho tam giác KLM và hình bình hành EFGH', 'K', 'E'],
    ['S07-10', 'Cho tam giác UVW và đường tròn tâm O bán kính 25 mm', 'U', 'O'],
    ['S07-11', 'Cho hình thang ABCD và hình chữ nhật EFGH', 'A', 'E'],
    ['S07-12', 'Cho tam giác ABC và đường tròn tâm K bán kính 3 cm', 'A', 'K'],
    ['S07-13', 'Cho đường tròn tâm P bán kính 2 cm và tam giác XYZ', 'P', 'X'],
    ['S07-14', 'Cho hình thoi ABCD và tam giác GHK', 'A', 'G'],
    ['S07-15', 'Cho tam giác MNP và hình vuông QRST', 'M', 'Q'],
    ['S07-16', 'Cho hình bình hành ABCD và đường tròn tâm O bán kính 3 cm', 'A', 'O'],
    ['S07-17', 'Cho tam giác ABC vuông tại A và tam giác DEF vuông tại D', 'A', 'D'],
    ['S07-18', 'Cho tam giác HGK cân tại H và đường tròn tâm O bán kính 2 cm', 'H', 'O'],
    ['S07-19', 'Cho hình vuông EFGH và tam giác IJK đều', 'E', 'I'],
    ['S07-20', 'Cho tam giác ABC và tam giác RST đều cạnh 4 cm', 'A', 'R'],
  ];
  for (const [id, text, k1, k2] of pairs) {
    it(`${id}: ${text}`, () => {
      const res = parseMultiGeometry(text);
      expect(res.figures).toHaveLength(2);
      expect(res.figures[0].scene.pts[k1]).toBeDefined();
      expect(res.figures[1].scene.pts[k2]).toBeDefined();
      assertNonOverlappingBoxes(res.figures);
    });
  }
});

// ============================================================================
// S08 (20 cases): Bố cục đa hình không chồng lấn & nằm gọn khung 110–980 × 100–760 px
// ============================================================================
describe('S08 — Bố cục đa hình không chồng lấn trong khung 110–980 × 100–760 px (20 cases)', () => {
  const prompts: [string, string][] = [
    ['S08-01', 'Cho tam giác ABC và tam giác HGK'],
    ['S08-02', 'Cho tam giác ABC có AB = 10 cm và tam giác HGK có HG = 5 cm'],
    ['S08-03', 'Cho tam giác ABC có AB = 1 m và tam giác HGK có HG = 50 cm'],
    ['S08-04', 'Cho đường tròn tâm O bán kính 5 cm và đường tròn tâm I bán kính 2 cm'],
    ['S08-05', 'Cho hình vuông ABCD cạnh 6 cm và hình chữ nhật MNPQ có MN = 8 cm, MQ = 4 cm'],
    ['S08-06', 'Cho tam giác ABC, tam giác DEF và tam giác HGK'],
    ['S08-07', 'Cho tam giác ABC, hình vuông DEFG, hình chữ nhật MNPQ và đường tròn tâm O bán kính 3 cm'],
    ['S08-08', 'Cho hình thang vuông ABCD và hình bình hành EFGH'],
    ['S08-09', 'Cho hình thoi ABCD và hình vuông EFGH và tam giác MNP'],
    ['S08-10', 'Cho đường tròn tâm O bán kính 4 cm và tam giác ABC có AB = 6 cm, AC = 4 cm'],
    ['S08-11', 'Cho tam giác ABC có AB = 5 cm, AC = 2 mm và tam giác HGK có HG = 4 cm'],
    ['S08-12', 'Cho hình chữ nhật ABCD có AB = 10 cm, BC = 2 cm và hình vuông EFGH cạnh 4 cm'],
    ['S08-13', 'Cho tam giác đều ABC cạnh 5 cm, tam giác đều DEF cạnh 3 cm và tam giác đều GHI cạnh 2 cm'],
    ['S08-14', 'Cho đường tròn tâm O bán kính 30 mm và đường tròn tâm I đường kính 80 mm'],
    ['S08-15', 'Cho hình thang cân ABCD và tam giác EFG cân tại E'],
    ['S08-16', 'Cho tam giác vuông ABC tại A có AB = 3 cm, AC = 4 cm và hình vuông DEFG cạnh 5 cm'],
    ['S08-17', 'Cho hình bình hành ABCD có AB = 8 cm, AD = 4 cm và tam giác MNP có MN = 6 cm'],
    ['S08-18', 'Cho tam giác ABC, đường tròn tâm O bán kính 3 cm và đường tròn tâm I bán kính 2 cm'],
    ['S08-19', 'Cho hình vuông ABCD cạnh 5 cm, hình thoi EFGH cạnh 4 cm và tam giác MNP'],
    ['S08-20', 'Cho tam giác ABC có AB = 8 cm, AC = 6 cm, BC = 7 cm và hình chữ nhật DEFG có DE = 6 cm, EF = 3 cm'],
  ];
  for (const [id, text] of prompts) {
    it(`${id}: ${text}`, () => {
      const res = parseMultiGeometry(text);
      expect(res.figures.length).toBeGreaterThanOrEqual(2);
      assertNonOverlappingBoxes(res.figures);
    });
  }
});

// ============================================================================
// S09 (20 cases): Xóa cục bộ 1 hình trong nhóm nhiều hình vs xóa sạch cả bảng
// ============================================================================
describe('S09 — Xóa cục bộ 1 hình vs xóa sạch cả bảng (20 cases)', () => {
  const cases: [string, string, string, number, string | null][] = [
    ['S09-01', 'Cho tam giác ABC và tam giác HGK', 'xóa tam giác HGK', 1, 'A'],
    ['S09-02', 'Cho tam giác ABC và tam giác HGK', 'xóa tam giác ABC', 1, 'H'],
    ['S09-03', 'Cho tam giác ABC và đường tròn tâm O bán kính 3 cm', 'xóa đường tròn O', 1, 'A'],
    ['S09-04', 'Cho tam giác ABC và đường tròn tâm O bán kính 3 cm', 'xóa tam giác ABC', 1, 'O'],
    ['S09-05', 'Cho hình vuông ABCD và hình chữ nhật MNPQ', 'xóa hình chữ nhật MNPQ', 1, 'A'],
    ['S09-06', 'Cho hình vuông ABCD và hình chữ nhật MNPQ', 'xóa hình vuông ABCD', 1, 'M'],
    ['S09-07', 'Cho tam giác ABC, tam giác DEF và tam giác HGK', 'xóa tam giác DEF', 2, 'H'],
    ['S09-08', 'Cho tam giác ABC, tam giác DEF và tam giác HGK', 'xóa tam giác HGK', 2, 'A'],
    ['S09-09', 'Cho tam giác ABC và tam giác HGK', 'xóa hết', 0, null],
    ['S09-10', 'Cho tam giác ABC và tam giác HGK', 'xóa toàn bộ', 0, null],
    ['S09-11', 'Cho hình vuông ABCD và đường tròn tâm O bán kính 3 cm', 'xóa cả bảng', 0, null],
    ['S09-12', 'Cho tam giác ABC, hình vuông DEFG và đường tròn tâm O bán kính 2 cm', 'xóa hình vuông DEFG', 2, 'O'],
    ['S09-13', 'Cho tam giác ABC và tam giác DEF', 'bỏ tam giác DEF', 1, 'A'],
    ['S09-14', 'Cho đường tròn tâm O bán kính 3 cm và đường tròn tâm I bán kính 2 cm', 'xóa đường tròn I', 1, 'O'],
    ['S09-15', 'Cho hình bình hành ABCD và hình thoi EFGH', 'bỏ hình thoi EFGH', 1, 'A'],
    ['S09-16', 'Cho hình thang ABCD và tam giác MNP', 'xóa tam giác MNP', 1, 'A'],
    ['S09-17', 'Cho tam giác ABC, tam giác DEF và đường tròn tâm O bán kính 3 cm', 'xóa tất cả', 0, null],
    ['S09-18', 'Cho tam giác ABC và tam giác HGK', 'xóa bảng', 0, null],
    ['S09-19', 'Cho hình chữ nhật ABCD và tam giác EFG', 'xóa hình chữ nhật ABCD', 1, 'E'],
    ['S09-20', 'Cho tam giác ABC và tam giác HGK', 'bỏ hết', 0, null],
  ];
  for (const [id, init, cmd, remain, keepPt] of cases) {
    it(`${id}: "${init}" -> "${cmd}"`, () => {
      const s1 = applyVoiceGeometryStep([], init);
      const s2 = applyVoiceGeometryStep(s1.figures, cmd);
      expect(s2.handled).toBe(true);
      expect(s2.figures).toHaveLength(remain);
      if (keepPt) {
        expect(s2.figures.some((f) => Boolean(f.scene.pts[keepPt]))).toBe(true);
      }
    });
  }
});

// ============================================================================
// S10 (20 cases): Đa hình chéo loại (đa giác + đường tròn + 3D + 2 đường tròn)
// ============================================================================
describe('S10 — Đa hình chéo loại (đa giác + đường tròn + 3D + 2 đường tròn) (20 cases)', () => {
  const cases: [string, string, number][] = [
    ['S10-01', 'Cho tam giác ABC và đường tròn tâm O bán kính 3 cm', 2],
    ['S10-02', 'Cho đường tròn tâm O bán kính 3 cm và đường tròn tâm I bán kính 2 cm', 2],
    ['S10-03', 'Cho hình vuông ABCD cạnh 4 cm và đường tròn tâm O bán kính 2 cm', 2],
    ['S10-04', 'Cho hình chữ nhật ABCD có AB = 6 cm, BC = 3 cm và đường tròn tâm O bán kính 20 mm', 2],
    ['S10-05', 'Cho hình chóp S.ABCD có đáy là hình vuông và tam giác MNP', 2],
    ['S10-06', 'Cho hình chóp S.ABCD có đáy là hình vuông và đường tròn tâm O bán kính 3 cm', 2],
    ['S10-07', 'Cho hình lập phương ABCD.A\'B\'C\'D\' và tam giác MNP', 2],
    ['S10-08', 'Cho tứ diện S.ABC và đường tròn tâm O bán kính 3 cm', 2],
    ['S10-09', 'Cho hình lăng trụ đứng ABC.A\'B\'C\' và hình vuông MNPQ', 2],
    ['S10-10', 'Cho hình nón có bán kính đáy 3 cm, chiều cao 4 cm và hình vuông ABCD', 2],
    ['S10-11', 'Cho hình trụ có bán kính đáy 3 cm, chiều cao 5 cm và tam giác ABC', 2],
    ['S10-12', 'Cho hình cầu tâm O bán kính 4 cm và tam giác ABC', 2],
    ['S10-13', 'Cho hình thoi ABCD và đường tròn tâm O bán kính 3 cm', 2],
    ['S10-14', 'Cho hình bình hành ABCD và đường tròn tâm I bán kính 25 mm', 2],
    ['S10-15', 'Cho hình thang vuông ABCD và đường tròn tâm O bán kính 3 cm', 2],
    ['S10-16', 'Cho hình thang cân ABCD và đường tròn tâm I bán kính 2 cm', 2],
    ['S10-17', 'Cho tam giác đều ABC cạnh 4 cm và đường tròn tâm O bán kính 2 cm', 2],
    ['S10-18', 'Cho tam giác vuông ABC tại A và đường tròn tâm O đường kính 6 cm', 2],
    ['S10-19', 'Cho đường tròn tâm O bán kính 3 cm, đường tròn tâm I bán kính 2 cm và hình vuông ABCD', 3],
    ['S10-20', 'Cho hình chóp S.ABCD có đáy là hình vuông, SA vuông góc với đáy và hình chữ nhật MNPQ', 2],
  ];
  for (const [id, text, n] of cases) {
    it(`${id}: ${text}`, () => {
      const res = parseMultiGeometry(text);
      expect(res.figures).toHaveLength(n);
      assertNonOverlappingBoxes(res.figures);
    });
  }
});
