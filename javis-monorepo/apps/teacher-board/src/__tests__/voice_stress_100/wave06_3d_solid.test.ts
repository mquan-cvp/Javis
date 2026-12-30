import {describe, expect, it} from 'vitest';
import {parseGeometryProblem} from '../../utils/geometryProblem';
import {applyVoiceGeometryStep, DEFAULT_BOARD_BOUNDS} from '../../utils/geoMulti';
import {layoutGeo} from '../../utils/geoTools';
import {
  assertFiniteScene,
  assertNonOverlappingBoxes,
  assertReadableLayout,
  dist3D,
  dot3D,
  findMeasure,
} from './_helpers';

describe('S51 — Hình chóp tam giác/tứ giác & đọc rời chữ cái (20 cases)', () => {
  const cases: [string, string, string[]][] = [
    ['S51-01', 'Cho hình chóp S.ABCD có đáy là hình vuông', ['S', 'A', 'B', 'C', 'D']],
    ['S51-02', 'Cho hình chóp s a b c d có đáy là hình vuông', ['S', 'A', 'B', 'C', 'D']],
    ['S51-03', 'Cho hình chóp S.ABCD có đáy là hình chữ nhật', ['S', 'A', 'B', 'C', 'D']],
    ['S51-04', 'Cho hình chóp S.ABCD có đáy là hình thoi', ['S', 'A', 'B', 'C', 'D']],
    ['S51-05', 'Cho hình chóp S.ABCD có đáy là hình bình hành', ['S', 'A', 'B', 'C', 'D']],
    ['S51-06', 'Cho hình chóp S.ABCD có đáy là hình thang vuông tại A và D', ['S', 'A', 'B', 'C', 'D']],
    ['S51-07', 'Cho hình chóp S.ABCD có đáy là hình thang cân', ['S', 'A', 'B', 'C', 'D']],
    ['S51-08', 'Cho hình chóp S.ABC có đáy là tam giác đều', ['S', 'A', 'B', 'C']],
    ['S51-09', 'Cho hình chóp s a b c có đáy là tam giác vuông tại A', ['S', 'A', 'B', 'C']],
    ['S51-10', 'Cho tứ diện S.ABC', ['S', 'A', 'B', 'C']],
    ['S51-11', 'Cho tứ diện ABCD', ['A', 'B', 'C', 'D']],
    ['S51-12', 'Cho tứ diện đều S.ABC cạnh 4 cm', ['S', 'A', 'B', 'C']],
    ['S51-13', 'Cho hình chóp S.MNPQ có đáy là hình vuông', ['S', 'M', 'N', 'P', 'Q']],
    ['S51-14', 'Cho hình chóp S.EFGH có đáy là hình chữ nhật', ['S', 'E', 'F', 'G', 'H']],
    ['S51-15', 'Cho hình chóp S.DEF có đáy là tam giác cân tại D', ['S', 'D', 'E', 'F']],
    ['S51-16', 'Cho hình chóp S.MNP có đáy là tam giác vuông tại M', ['S', 'M', 'N', 'P']],
    ['S51-17', 'Cho hình chóp S.ABCD có đáy là hình thang có AB song song CD', ['S', 'A', 'B', 'C', 'D']],
    ['S51-18', 'Cho tứ diện s a b c có đáy là tam giác đều', ['S', 'A', 'B', 'C']],
    ['S51-19', 'Cho hình chóp P.ABCD có đáy là hình vuông', ['P', 'A', 'B', 'C', 'D']],
    ['S51-20', 'Cho hình chóp S.ABCD đáy hình chữ nhật ABCD', ['S', 'A', 'B', 'C', 'D']],
  ];

  for (const [id, text, mustPts] of cases) {
    it(`${id}: "${text}" dựng đúng khối 3D đủ đỉnh`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      expect(r.scene!.dim).toBe(3);
      assertFiniteScene(r.scene!);
      for (const p of mustPts) expect(r.scene!.pts[p]).toBeDefined();
    });
  }
});

describe('S52 — Hình chóp cạnh bên vuông góc đáy & số đo mm/cm/dm đúng tỉ lệ 3D (20 cases)', () => {
  const cases: [string, string, string, string, string, number | null][] = [
    ['S52-01', 'Cho hình chóp S.ABCD có đáy là hình vuông cạnh 4 cm, SA vuông góc với đáy, SA = 6 cm', 'S', 'A', 'B', 1.5],
    ['S52-02', 'Cho hình chóp S.ABCD có đáy là hình vuông cạnh 40 mm, SA vuông góc với đáy, SA = 60 mm', 'S', 'A', 'B', 1.5],
    ['S52-03', 'Cho hình chóp S.ABCD có đáy là hình vuông cạnh 0,4 dm, SA vuông góc với đáy, SA = 0,8 dm', 'S', 'A', 'B', 2.0],
    ['S52-04', 'Cho hình chóp S.ABCD có đáy là hình chữ nhật có AB = 6 cm, AD = 4 cm, SA vuông góc với đáy, SA = 3 cm', 'S', 'A', 'B', 0.5],
    ['S52-05', 'Cho hình chóp S.ABCD có đáy là hình chữ nhật có AB = 60 mm, AD = 40 mm, SA vuông góc với đáy, SA = 0,6 dm', 'S', 'A', 'B', 1.0],
    ['S52-06', 'Cho hình chóp S.ABC có đáy là tam giác vuông tại A, AB = 3 cm, AC = 4 cm, SA vuông góc với đáy, SA = 6 cm', 'S', 'A', 'B', 2.0],
    ['S52-07', 'Cho hình chóp S.ABC có đáy là tam giác vuông tại A, AB = 30 mm, AC = 40 mm, SA vuông góc với đáy, SA = 0,5 dm', 'S', 'A', 'B', 5 / 3],
    ['S52-08', 'Cho hình chóp S.ABC có đáy là tam giác đều cạnh 4 cm, SA vuông góc với đáy, SA = 40 mm', 'S', 'A', 'B', 1.0],
    ['S52-09', 'Cho hình chóp S.ABCD có đáy là hình thoi cạnh 5 cm, SA vuông góc với đáy, SA = 5 cm', 'S', 'A', 'B', 1.0],
    ['S52-10', 'Cho hình chóp S.ABCD có đáy là hình thang vuông tại A và D, AB = 3 cm, CD = 6 cm, AD = 4 cm, SA vuông góc với đáy, SA = 6 cm', 'S', 'A', 'B', 2.0],
    ['S52-11', 'Cho hình chóp S.ABCD có đáy là hình vuông cạnh 5 cm, SA ⊥ (ABCD), SA = 50 mm', 'S', 'A', 'B', 1.0],
    ['S52-12', 'Cho hình chóp S.ABC có đáy là tam giác vuông tại B, AB = 4 cm, BC = 3 cm, SA vuông góc với đáy, SA = 4 cm', 'S', 'A', 'B', 1.0],
    ['S52-13', 'Cho hình chóp S.ABCD có đáy là hình chữ nhật có AB = 80 mm, AD = 4 cm, SA vuông góc với đáy, SA = 4 cm', 'S', 'A', 'B', 0.5],
    ['S52-14', 'Cho tứ diện S.ABC có SA vuông góc với mặt phẳng (ABC), AB = 4 cm, AC = 4 cm, SA = 8 cm', 'S', 'A', 'B', 2.0],
    ['S52-15', 'Cho hình chóp S.MNPQ có đáy là hình vuông cạnh 4 cm, SM vuông góc với đáy, SM = 6 cm', 'S', 'M', 'N', 1.5],
    ['S52-16', 'Cho hình chóp S.ABCD có đáy là hình bình hành có AB = 5 cm, AD = 3 cm, SA vuông góc với đáy, SA = 5 cm', 'S', 'A', 'B', 1.0],
    ['S52-17', 'Cho hình chóp S.ABCD có đáy là hình vuông cạnh 0,5 dm, SA vuông góc với đáy, SA = 1 dm', 'S', 'A', 'B', 2.0],
    ['S52-18', 'Cho hình chóp S.ABC có SA, SB, SC đôi một vuông góc, SA = 3 cm, SB = 4 cm, SC = 5 cm', 'S', 'A', 'B', null],
    ['S52-19', 'Cho hình chóp S.ABCD có đáy là hình chữ nhật có AB = 0,8 dm, AD = 0,6 dm, SA vuông góc với đáy, SA = 0,4 dm', 'S', 'A', 'B', 0.5],
    ['S52-20', 'Cho hình chóp S.ABC có đáy ABC đều cạnh 60 mm, SA vuông góc với đáy, SA = 0,3 dm', 'S', 'A', 'B', 0.5],
  ];

  for (const [id, text, S, A, B, expRatio] of cases) {
    it(`${id}: "${text}"`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      expect(r.scene!.dim).toBe(3);
      assertFiniteScene(r.scene!);
      if (expRatio !== null) {
        expect(Math.abs(dot3D(r.scene!, S, A, A, B))).toBeLessThan(1e-2);
        expect(dist3D(r.scene!, S, A) / dist3D(r.scene!, A, B)).toBeCloseTo(expRatio, 1);
      } else {
        expect(Math.abs(dot3D(r.scene!, S, A, S, B))).toBeLessThan(1e-2);
      }
    });
  }
});

describe('S53 — Hình chóp đều, tâm đáy O, chiều cao SO vuông góc đáy (20 cases)', () => {
  const cases: [string, string, string, string[]][] = [
    ['S53-01', 'Cho hình chóp tứ giác đều S.ABCD có tâm đáy O', 'O', ['A', 'B', 'C', 'D']],
    ['S53-02', 'Cho hình chóp tứ giác đều S.ABCD cạnh đáy 4 cm, O là tâm đáy', 'O', ['A', 'B', 'C', 'D']],
    ['S53-03', 'Cho hình chóp tứ giác đều S.ABCD cạnh đáy 40 mm, cạnh bên 6 cm, O là tâm đáy', 'O', ['A', 'B', 'C', 'D']],
    ['S53-04', 'Cho hình chóp đều S.ABCD có O là giao điểm AC và BD', 'O', ['A', 'B', 'C', 'D']],
    ['S53-05', 'Cho hình chóp tam giác đều S.ABC có O là tâm đáy', 'O', ['A', 'B', 'C']],
    ['S53-06', 'Cho hình chóp tam giác đều S.ABC cạnh đáy 6 cm, O là trọng tâm tam giác ABC', 'O', ['A', 'B', 'C']],
    ['S53-07', 'Cho hình chóp đều S.ABC cạnh đáy 40 mm, cạnh bên 5 cm, G là trọng tâm đáy ABC', 'G', ['A', 'B', 'C']],
    ['S53-08', 'Cho hình chóp tứ giác đều S.MNPQ có tâm đáy O', 'O', ['M', 'N', 'P', 'Q']],
    ['S53-09', 'Cho hình chóp tứ giác đều S.ABCD có SO = 5 cm, AB = 4 cm, O là giao điểm của AC và BD', 'O', ['A', 'B', 'C', 'D']],
    ['S53-10', 'Cho hình chóp tứ giác đều S.ABCD, gọi O là giao điểm của AC và BD, kẻ SO', 'O', ['A', 'B', 'C', 'D']],
    ['S53-11', 'Cho hình chóp tam giác đều S.DEF có O là trọng tâm tam giác DEF', 'O', ['D', 'E', 'F']],
    ['S53-12', 'Cho hình chóp tứ giác đều S.ABCD cạnh đáy 0,4 dm, O là giao điểm AC và BD', 'O', ['A', 'B', 'C', 'D']],
    ['S53-13', 'Cho hình chóp đều S.ABCD có O là tâm hình vuông ABCD', 'O', ['A', 'B', 'C', 'D']],
    ['S53-14', 'Cho hình chóp tam giác đều S.MNP có G là trọng tâm tam giác MNP', 'G', ['M', 'N', 'P']],
    ['S53-15', 'Cho hình chóp tứ giác đều S.EFGH có O là giao điểm của EG và FH', 'O', ['E', 'F', 'G', 'H']],
    ['S53-16', 'Cho hình chóp tứ giác đều S.ABCD cạnh đáy 5 cm, chiều cao SO = 6 cm, O là giao điểm AC và BD', 'O', ['A', 'B', 'C', 'D']],
    ['S53-17', 'Cho hình chóp tứ giác đều S.ABCD, O là tâm đáy, M là trung điểm CD', 'O', ['A', 'B', 'C', 'D']],
    ['S53-18', 'Cho hình chóp tam giác đều S.ABC cạnh đáy 50 mm, O là tâm đáy ABC', 'O', ['A', 'B', 'C']],
    ['S53-19', 'Cho hình chóp đều S.ABCD có AB = 6 cm, O là giao điểm AC và BD', 'O', ['A', 'B', 'C', 'D']],
    ['S53-20', 'Cho hình chóp đều S.ABC có AB = 6 cm, O là trọng tâm tam giác ABC', 'O', ['A', 'B', 'C']],
  ];

  for (const [id, text, O, base] of cases) {
    it(`${id}: tâm đáy ${O} cách đều đỉnh đáy và S${O} ⊥ đáy`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      expect(r.scene!.dim).toBe(3);
      assertFiniteScene(r.scene!);
      expect(r.scene!.pts[O]).toBeDefined();
      const d0 = dist3D(r.scene!, O, base[0]);
      for (let i = 1; i < base.length; i++) {
        expect(dist3D(r.scene!, O, base[i]) / d0).toBeCloseTo(1, 2);
      }
      expect(Math.abs(dot3D(r.scene!, 'S', O, O, base[0]))).toBeLessThan(1e-2);
    });
  }
});

describe('S54 — Lăng trụ đứng/xiên & biến thể phát âm "lăng chu", "A phẩy" (20 cases)', () => {
  const cases: [string, string, string[]][] = [
    ['S54-01', "Cho hình lăng trụ đứng ABC.A'B'C'", ['A', 'B', 'C', "A'", "B'", "C'"]],
    ['S54-02', 'Cho hình lăng chu đứng ABC.A phẩy B phẩy C phẩy', ['A', 'B', 'C', "A'", "B'", "C'"]],
    ['S54-03', "Cho hình lăng trụ tam giác đều ABC.A'B'C' cạnh đáy 4 cm", ['A', 'B', 'C', "A'", "B'", "C'"]],
    ['S54-04', "Cho hình lăng trụ đứng ABC.A'B'C' có đáy ABC vuông tại A, AB = 3 cm, AC = 4 cm, AA' = 5 cm", ['A', 'B', 'C', "A'", "B'", "C'"]],
    ['S54-05', "Cho hình lăng trụ đứng ABC.A'B'C' có đáy ABC vuông tại A, AB = 30 mm, AC = 40 mm, AA' = 0,5 dm", ['A', 'B', 'C', "A'", "B'", "C'"]],
    ['S54-06', "Cho hình lăng trụ đứng ABCD.A'B'C'D' có đáy là hình vuông", ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'"]],
    ['S54-07', "Cho hình lăng trụ đứng ABCD.A'B'C'D' có đáy là hình thoi", ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'"]],
    ['S54-08', "Cho hình lăng trụ ABC.A'B'C'", ['A', 'B', 'C', "A'", "B'", "C'"]],
    ['S54-09', "Cho hình lăng trụ đứng DEF.D'E'F'", ['D', 'E', 'F', "D'", "E'", "F'"]],
    ['S54-10', "Cho hình lăng trụ đứng MNP.M'N'P'", ['M', 'N', 'P', "M'", "N'", "P'"]],
    ['S54-11', "Cho lăng trụ đứng ABC.A'B'C' có đáy cân tại A", ['A', 'B', 'C', "A'", "B'", "C'"]],
    ['S54-12', "Cho lăng trụ đều ABC.A'B'C' cạnh đáy 50 mm", ['A', 'B', 'C', "A'", "B'", "C'"]],
    ['S54-13', "Cho hình lăng chu đứng ABCD.A'B'C'D' đáy hình chữ nhật", ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'"]],
    ['S54-14', 'Cho hình lăng trụ đứng A B C chấm A phẩy B phẩy C phẩy', ['A', 'B', 'C', "A'", "B'", "C'"]],
    ['S54-15', "Cho hình lăng trụ đứng ABC.A'B'C' có M là trung điểm BC", ['A', 'B', 'C', "A'", "B'", "C'", 'M']],
    ['S54-16', "Cho hình lăng trụ đứng ABC.A'B'C' có M là trung điểm BB'", ['A', 'B', 'C', "A'", "B'", "C'", 'M']],
    ['S54-17', "Cho hình lăng trụ đứng ABCD.A'B'C'D' đáy hình thang vuông tại A và D", ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'"]],
    ['S54-18', "Cho hình lăng trụ đứng ABC.A'B'C' có AA' = 6 cm, AB = 4 cm", ['A', 'B', 'C', "A'", "B'", "C'"]],
    ['S54-19', "Cho lăng trụ tam giác đều ABC.A'B'C' có AB = 40 mm, AA' = 60 mm", ['A', 'B', 'C', "A'", "B'", "C'"]],
    ['S54-20', "Cho hình lăng trụ đứng ABC.A'B'C' có đáy vuông cân tại A", ['A', 'B', 'C', "A'", "B'", "C'"]],
  ];

  for (const [id, text, mustPts] of cases) {
    it(`${id}: "${text}"`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      expect(r.scene!.dim).toBe(3);
      assertFiniteScene(r.scene!);
      for (const p of mustPts) expect(r.scene!.pts[p]).toBeDefined();
    });
  }
});

describe('S55 — Hình hộp chữ nhật & lập phương với 3 kích thước khác đơn vị (20 cases)', () => {
  const cases: [string, string, [number, number, number]][] = [
    ['S55-01', "Cho hình hộp chữ nhật ABCD.A'B'C'D' có AB = 40 mm, AD = 3 cm, AA' = 0,5 dm", [4, 3, 5]],
    ['S55-02', "Cho hình hộp chữ nhật ABCD.A'B'C'D' có AB = 6 cm, AD = 4 cm, AA' = 5 cm", [6, 4, 5]],
    ['S55-03', "Cho hình hộp chữ nhật ABCD.A'B'C'D' có AB = 60 mm, AD = 40 mm, AA' = 80 mm", [6, 4, 8]],
    ['S55-04', "Cho hình hộp chữ nhật ABCD.A'B'C'D' có AB = 0,6 dm, AD = 0,3 dm, AA' = 0,4 dm", [6, 3, 4]],
    ['S55-05', "Cho hình hộp chữ nhật ABCD.A'B'C'D' có AB = 8 cm, AD = 40 mm, AA' = 0,6 dm", [8, 4, 6]],
    ['S55-06', "Cho hình hộp chữ nhật ABCD.A'B'C'D' có AB = 1 dm, AD = 5 cm, AA' = 50 mm", [10, 5, 5]],
    ['S55-07', "Cho hình lập phương ABCD.A'B'C'D' cạnh 4 cm", [4, 4, 4]],
    ['S55-08', "Cho hình lập phương ABCD.A'B'C'D' cạnh 50 mm", [5, 5, 5]],
    ['S55-09', "Cho hình lập phương ABCD.A'B'C'D' cạnh 0,6 dm", [6, 6, 6]],
    ['S55-10', "Cho hình lập phương ABCD.A'B'C'D' có AB = 30 mm", [3, 3, 3]],
    ['S55-11', "Cho hình hộp chữ nhật ABCD.A'B'C'D' có AB = 5 cm, AD = 25 mm, AA' = 0,5 dm", [5, 2.5, 5]],
    ['S55-12', "Cho hình hộp chữ nhật ABCD.A'B'C'D' có AB = 120 mm, AD = 6 cm, AA' = 0,4 dm", [12, 6, 4]],
    ['S55-13', "Cho hình hộp chữ nhật ABCD.A'B'C'D' có AB = 4 cm, AD = 40 mm, AA' = 8 cm", [4, 4, 8]],
    ['S55-14', "Cho hình lập phương MNPQ.M'N'P'Q' cạnh 4 cm", [4, 4, 4]],
    ['S55-15', "Cho hình hộp chữ nhật ABCD.A'B'C'D' có AB = 0,5 dm, AD = 0,5 dm, AA' = 10 cm", [5, 5, 10]],
    ['S55-16', "Cho hình hộp chữ nhật ABCD.A'B'C'D' có AB = 3 cm, AD = 4 cm, AA' = 6 cm", [3, 4, 6]],
    ['S55-17', "Cho hình lập phương ABCD.A'B'C'D' cạnh 3,5 cm", [3.5, 3.5, 3.5]],
    ['S55-18', "Cho hình hộp chữ nhật ABCD.A'B'C'D' có AB = 0,1 m, AD = 5 cm, AA' = 40 mm", [10, 5, 4]],
    ['S55-19', "Cho hình hộp chữ nhật ABCD.A'B'C'D' có AB = 50 mm, AD = 50 mm, AA' = 25 mm", [5, 5, 2.5]],
    ['S55-20', "Cho hình lập phương ABCD.A'B'C'D' cạnh 1 dm", [10, 10, 10]],
  ];

  for (const [id, text, [w, d, h]] of cases) {
    it(`${id}: tỉ lệ 3D ${w}:${d}:${h} và 3 góc vuông tại đỉnh gốc`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      expect(r.scene!.dim).toBe(3);
      assertFiniteScene(r.scene!);
      const baseVerts = r.scene!.order.filter((n) => !n.endsWith("'"));
      const A = baseVerts[0];
      const B = baseVerts[1];
      const D = baseVerts[3];
      const Ap = `${A}'`;
      expect(Math.abs(dot3D(r.scene!, A, B, A, D))).toBeLessThan(1e-2);
      expect(Math.abs(dot3D(r.scene!, A, B, A, Ap))).toBeLessThan(1e-2);
      expect(Math.abs(dot3D(r.scene!, A, D, A, Ap))).toBeLessThan(1e-2);
      const dAB = dist3D(r.scene!, A, B);
      const dAD = dist3D(r.scene!, A, D);
      const dAA = dist3D(r.scene!, A, Ap);
      expect(dAD / dAB).toBeCloseTo(d / w, 1);
      expect(dAA / dAB).toBeCloseTo(h / w, 1);
    });
  }
});

describe('S56 — Hình trụ, hình nón, mặt cầu (quy đổi đơn vị về cm) (20 cases)', () => {
  const cases: [string, string][] = [
    ['S56-01', 'Cho hình trụ có bán kính đáy 3 cm, chiều cao 5 cm'],
    ['S56-02', 'Cho hình trụ có bán kính đáy 30 mm, chiều cao 0,5 dm'],
    ['S56-03', 'Cho hình trụ có đường kính đáy 6 cm, chiều cao 8 cm'],
    ['S56-04', 'Cho hình trụ có bán kính đáy 0,4 dm, chiều cao 60 mm'],
    ['S56-05', 'Cho hình trụ tâm O và O\' có bán kính đáy 3 cm, chiều cao 5 cm'],
    ['S56-06', 'Cho hình nón có bán kính đáy 3 cm, chiều cao 4 cm'],
    ['S56-07', 'Cho hình nón có bán kính đáy 30 mm, chiều cao 40 mm'],
    ['S56-08', 'Cho hình nón đỉnh S, tâm đáy O, bán kính đáy 3 cm, chiều cao 4 cm'],
    ['S56-09', 'Cho hình nón có đường kính đáy 6 cm, chiều cao 4 cm'],
    ['S56-10', 'Cho hình nón có bán kính đáy 0,3 dm, chiều cao 0,4 dm'],
    ['S56-11', 'Cho mặt cầu tâm O bán kính 4 cm'],
    ['S56-12', 'Cho hình cầu tâm O bán kính 40 mm'],
    ['S56-13', 'Cho mặt cầu tâm I bán kính 0,5 dm'],
    ['S56-14', 'Cho hình cầu tâm O đường kính 8 cm'],
    ['S56-15', 'Cho mặt cầu tâm O bán kính 35 mm'],
    ['S56-16', 'Cho hình trụ có bán kính đáy 25 mm, chiều cao 6 cm'],
    ['S56-17', 'Cho hình nón có bán kính đáy 4 cm, chiều cao 60 mm'],
    ['S56-18', 'Cho mặt cầu tâm O bán kính 5 cm'],
    ['S56-19', 'Cho hình trụ có chiều cao 10 cm, bán kính đáy 4 cm'],
    ['S56-20', 'Cho hình nón có chiều cao 50 mm, bán kính đáy 30 mm'],
  ];

  for (const [id, text] of cases) {
    it(`${id}: "${text}"`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      expect(r.scene!.dim).toBe(3);
      assertFiniteScene(r.scene!);
      expect((r.scene!.circles?.length ?? 0)).toBeGreaterThanOrEqual(1);
    });
  }
});

describe('S57 — Nét đứt cạnh khuất 3D chính xác (20 cases)', () => {
  const cases: [string, string][] = [
    ['S57-01', 'Cho hình chóp S.ABCD có đáy là hình vuông'],
    ['S57-02', 'Cho hình chóp S.ABCD có đáy là hình chữ nhật, SA vuông góc với đáy'],
    ['S57-03', 'Cho hình chóp S.ABCD có đáy là hình thoi'],
    ['S57-04', 'Cho hình chóp S.ABCD có đáy là hình bình hành'],
    ['S57-05', 'Cho hình chóp S.ABCD có đáy là hình thang vuông tại A và D'],
    ['S57-06', 'Cho hình chóp tứ giác đều S.ABCD'],
    ['S57-07', 'Cho hình chóp S.ABC có đáy là tam giác đều'],
    ['S57-08', 'Cho tứ diện S.ABC'],
    ['S57-09', 'Cho tứ diện đều ABCD'],
    ['S57-10', "Cho hình lăng trụ đứng ABC.A'B'C'"],
    ['S57-11', "Cho hình lăng trụ đứng ABCD.A'B'C'D' đáy hình vuông"],
    ['S57-12', "Cho hình hộp chữ nhật ABCD.A'B'C'D'"],
    ['S57-13', "Cho hình lập phương ABCD.A'B'C'D'"],
    ['S57-14', 'Cho hình trụ có bán kính đáy 3 cm, chiều cao 5 cm'],
    ['S57-15', 'Cho hình nón có bán kính đáy 3 cm, chiều cao 4 cm'],
    ['S57-16', 'Cho mặt cầu tâm O bán kính 4 cm'],
    ['S57-17', 'Cho hình chóp S.ABCD có đáy là hình vuông, SA vuông góc với đáy, O là giao điểm AC và BD'],
    ['S57-18', 'Cho hình chóp S.ABC có SA vuông góc với đáy, M là trung điểm BC'],
    ['S57-19', "Cho hình hộp chữ nhật ABCD.A'B'C'D' có AB = 6 cm, AD = 4 cm, AA' = 5 cm"],
    ['S57-20', "Cho hình lăng trụ tam giác đều ABC.A'B'C' cạnh đáy 4 cm"],
  ];

  for (const [id, text] of cases) {
    it(`${id}: "${text}" có cạnh khuất nét đứt`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      const L = layoutGeo(r.scene!, r.scene!.parts.length - 1, {x: 420, y: 150});
      const hasDashed = L.sketch.edges.some((e) => e.hidden) || (L.sketch.curves ?? []).some((c) => c.dashed);
      expect(hasDashed).toBe(true);
    });
  }
});

describe('S58 — Trung điểm cạnh bên, trọng tâm mặt bên, giao điểm & thiết diện 3D (20 cases)', () => {
  const cases: [string, string, string[]][] = [
    ['S58-01', 'Cho hình chóp S.ABCD có đáy là hình vuông, M là trung điểm SC', ['M']],
    ['S58-02', 'Cho hình chóp S.ABCD có đáy là hình vuông, M là trung điểm SA, N là trung điểm SC', ['M', 'N']],
    ['S58-03', 'Cho hình chóp S.ABCD có đáy là hình vuông, O là giao điểm của AC và BD, M là trung điểm SC', ['O', 'M']],
    ['S58-04', 'Cho hình chóp S.ABCD có đáy là hình chữ nhật, M là trung điểm SB, N là trung điểm SD, nối M và N', ['M', 'N']],
    ['S58-05', 'Cho hình chóp S.ABC, M là trung điểm SA, N là trung điểm SB, P là trung điểm SC', ['M', 'N', 'P']],
    ['S58-06', 'Cho hình chóp S.ABC, G là trọng tâm tam giác SAB', ['G']],
    ['S58-07', 'Cho hình chóp S.ABCD, G là trọng tâm tam giác SBC', ['G']],
    ['S58-08', 'Cho hình chóp S.ABCD có đáy hình vuông, SA vuông góc với đáy, H là hình chiếu của A lên SB', ['H']],
    ['S58-09', 'Cho hình chóp S.ABCD có đáy hình vuông, SA vuông góc với đáy, K là hình chiếu của A lên SD', ['K']],
    ['S58-10', 'Cho tứ diện ABCD, M là trung điểm AB, N là trung điểm CD, nối M và N', ['M', 'N']],
    ['S58-11', "Cho hình lập phương ABCD.A'B'C'D', M là trung điểm AB, N là trung điểm BC", ['M', 'N']],
    ['S58-12', "Cho hình hộp chữ nhật ABCD.A'B'C'D', O là giao điểm của AC và BD", ['O']],
    ['S58-13', "Cho hình lăng trụ đứng ABC.A'B'C', M là trung điểm BC, N là trung điểm B'C'", ['M', 'N']],
    ['S58-14', "Cho hình lăng trụ đứng ABC.A'B'C', I là trung điểm AA'", ['I']],
    ['S58-15', 'Cho hình chóp S.ABCD đáy hình vuông, M là trung điểm AB, N là trung điểm BC, P là trung điểm SD, thiết diện của hình cắt bởi mặt phẳng (MNP)', ['M', 'N', 'P']],
    ['S58-16', 'Cho hình chóp S.ABC, M là trung điểm AB, N là trung điểm AC, P là trung điểm SA, thiết diện của hình cắt bởi mặt phẳng (MNP)', ['M', 'N', 'P']],
    ['S58-17', "Cho hình lập phương ABCD.A'B'C'D', M là trung điểm A'B', N là trung điểm B'C', P là trung điểm DD'", ['M', 'N', 'P']],
    ['S58-18', 'Cho hình chóp S.ABCD đáy hình chữ nhật, M là trung điểm SA, N là trung điểm BC, nối M và N', ['M', 'N']],
    ['S58-19', 'Cho hình chóp S.ABCD có SA vuông góc với đáy, O là giao điểm AC và BD, M là trung điểm SC, nối O và M', ['O', 'M']],
    ['S58-20', 'Cho tứ diện S.ABC có M là trung điểm SA, N là trung điểm BC, nối M và N', ['M', 'N']],
  ];

  for (const [id, text, mustPts] of cases) {
    it(`${id}: "${text}"`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      assertFiniteScene(r.scene!);
      for (const p of mustPts) expect(r.scene!.pts[p]).toBeDefined();
    });
  }
});

describe('S59 — Độ dễ nhìn 3D (khung chiếu, tách đỉnh, tách nhãn, không suy biến thẳng hàng) (20 cases)', () => {
  const cases: [string, string][] = [
    ['S59-01', 'Cho hình chóp S.ABCD có đáy là hình vuông'],
    ['S59-02', 'Cho hình chóp S.ABCD có đáy là hình chữ nhật, SA vuông góc với đáy'],
    ['S59-03', 'Cho hình chóp tứ giác đều S.ABCD'],
    ['S59-04', 'Cho hình chóp S.ABC có đáy là tam giác đều, SA vuông góc với đáy'],
    ['S59-05', 'Cho hình chóp S.ABCD có đáy là hình thang vuông tại A và D, SA vuông góc với đáy'],
    ['S59-06', 'Cho hình chóp S.ABCD có đáy là hình thoi, SA vuông góc với đáy'],
    ['S59-07', 'Cho tứ diện đều S.ABC'],
    ['S59-08', 'Cho tứ diện S.ABC có SA, SB, SC đôi một vuông góc'],
    ['S59-09', "Cho hình lăng trụ đứng ABC.A'B'C'"],
    ['S59-10', "Cho hình lăng trụ tam giác đều ABC.A'B'C'"],
    ['S59-11', "Cho hình lăng trụ đứng ABCD.A'B'C'D' đáy hình vuông"],
    ['S59-12', "Cho hình hộp chữ nhật ABCD.A'B'C'D' có AB = 6 cm, AD = 4 cm, AA' = 5 cm"],
    ['S59-13', "Cho hình lập phương ABCD.A'B'C'D' cạnh 4 cm"],
    ['S59-14', 'Cho hình trụ có bán kính đáy 3 cm, chiều cao 5 cm'],
    ['S59-15', 'Cho hình nón có bán kính đáy 3 cm, chiều cao 4 cm'],
    ['S59-16', 'Cho mặt cầu tâm O bán kính 4 cm'],
    ['S59-17', 'Cho hình chóp S.ABCD đáy hình vuông, SA vuông góc với đáy, O là giao điểm AC và BD, M là trung điểm SC'],
    ['S59-18', "Cho hình lăng trụ đứng ABC.A'B'C' có đáy vuông tại A, M là trung điểm BC"],
    ['S59-19', 'Cho hình chóp S.ABCD đáy hình chữ nhật có AB = 60 mm, AD = 40 mm, SA = 0,5 dm, SA vuông góc với đáy'],
    ['S59-20', "Cho hình hộp chữ nhật ABCD.A'B'C'D' có AB = 50 mm, AD = 3 cm, AA' = 0,4 dm"],
  ];

  for (const [id, text] of cases) {
    it(`${id}: "${text}" dễ nhìn, không suy biến`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      const L = assertReadableLayout(r.scene!, {minVertDist: 8, minLabelDist: 5, expectHidden: true});
      // Bounding box không suy biến phẳng dẹt
      expect(L.w).toBeGreaterThan(80);
      expect(L.h).toBeGreaterThan(80);
    });
  }
});

describe('S60 — Chuỗi 5–6 câu dựng 3D nối tiếp + cập nhật chiều cao/đáy giữa bài (20 cases)', () => {
  const chains: [string, string[], string[], [string, string, number]?][] = [
    [
      'S60-01',
      ['Cho hình chóp S.ABCD có đáy là hình vuông cạnh 4 cm, SA vuông góc với đáy, SA = 5 cm', 'O là giao điểm của AC và BD', 'M là trung điểm SC', 'nối O và M', 'SA bằng 80 mm'],
      ['S', 'A', 'B', 'C', 'D', 'O', 'M'],
      ['S', 'A', 8],
    ],
    [
      'S60-02',
      ['Cho hình chóp S.ABCD có đáy là hình chữ nhật có AB = 6 cm, AD = 4 cm, SA vuông góc với đáy, SA = 5 cm', 'M là trung điểm SB', 'N là trung điểm SD', 'nối M và N', 'SA bằng 0,7 dm'],
      ['S', 'A', 'B', 'C', 'D', 'M', 'N'],
      ['S', 'A', 7],
    ],
    [
      'S60-03',
      ['Cho hình chóp S.ABC có đáy là tam giác vuông tại A, AB = 3 cm, AC = 4 cm, SA vuông góc với đáy, SA = 5 cm', 'M là trung điểm BC', 'N là trung điểm SC', 'nối M và N', 'SA bằng 60 mm'],
      ['S', 'A', 'B', 'C', 'M', 'N'],
      ['S', 'A', 6],
    ],
    [
      'S60-04',
      ["Cho hình lập phương ABCD.A'B'C'D' cạnh 4 cm", 'O là giao điểm của AC và BD', 'M là trung điểm AB', 'N là trung điểm BC', 'nối M và N'],
      ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'O', 'M', 'N'],
    ],
    [
      'S60-05',
      ["Cho hình hộp chữ nhật ABCD.A'B'C'D' có AB = 6 cm, AD = 4 cm, AA' = 5 cm", 'O là giao điểm của AC và BD', 'M là trung điểm CD', 'nối O và M', "AA' bằng 80 mm"],
      ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'O', 'M'],
      ['A', "A'", 8],
    ],
    [
      'S60-06',
      ["Cho hình lăng trụ đứng ABC.A'B'C' có đáy vuông tại A, AB = 3 cm, AC = 4 cm, AA' = 5 cm", 'M là trung điểm BC', "N là trung điểm B'C'", 'nối M và N', "AA' bằng 0,6 dm"],
      ['A', 'B', 'C', "A'", "B'", "C'", 'M', 'N'],
      ['A', "A'", 6],
    ],
    [
      'S60-07',
      ['Cho hình chóp tứ giác đều S.ABCD cạnh đáy 4 cm', 'O là giao điểm của AC và BD', 'nối S và O', 'M là trung điểm CD', 'nối O và M'],
      ['S', 'A', 'B', 'C', 'D', 'O', 'M'],
    ],
    [
      'S60-08',
      ['Cho hình chóp S.ABCD có đáy là hình vuông, SA vuông góc với đáy', 'H là hình chiếu của A lên SB', 'K là hình chiếu của A lên SD', 'nối H và K', 'nối A và H'],
      ['S', 'A', 'B', 'C', 'D', 'H', 'K'],
    ],
    [
      'S60-09',
      ['Cho tứ diện ABCD', 'M là trung điểm AB', 'N là trung điểm CD', 'I là trung điểm BC', 'nối M và N'],
      ['A', 'B', 'C', 'D', 'M', 'N', 'I'],
    ],
    [
      'S60-10',
      ['Cho hình chóp S.ABCD có đáy hình thang vuông tại A và D, AB = 3 cm, CD = 6 cm, AD = 4 cm, SA vuông góc với đáy, SA = 5 cm', 'M là trung điểm SC', 'nối A và M', 'SA bằng 40 mm'],
      ['S', 'A', 'B', 'C', 'D', 'M'],
      ['S', 'A', 4],
    ],
    [
      'S60-11',
      ['Cho hình chóp S.ABC có đáy là tam giác đều cạnh 4 cm, SA vuông góc với đáy, SA = 6 cm', 'M là trung điểm BC', 'nối A và M', 'nối S và M', 'SA bằng 50 mm'],
      ['S', 'A', 'B', 'C', 'M'],
      ['S', 'A', 5],
    ],
    [
      'S60-12',
      ['Cho hình chóp S.ABCD có đáy là hình thoi cạnh 5 cm, SA vuông góc với đáy, SA = 5 cm', 'O là giao điểm của AC và BD', 'M là trung điểm SB', 'nối O và M', 'SA bằng 0,7 dm'],
      ['S', 'A', 'B', 'C', 'D', 'O', 'M'],
      ['S', 'A', 7],
    ],
    [
      'S60-13',
      ["Cho hình lăng trụ tam giác đều ABC.A'B'C' cạnh đáy 4 cm, AA' = 5 cm", 'M là trung điểm BC', "nối A' và M", "AA' bằng 60 mm"],
      ['A', 'B', 'C', "A'", "B'", "C'", 'M'],
      ['A', "A'", 6],
    ],
    [
      'S60-14',
      ['Cho hình chóp S.ABCD có đáy hình bình hành, AB = 6 cm, AD = 4 cm, SA vuông góc với đáy, SA = 5 cm', 'O là giao điểm của AC và BD', 'M là trung điểm SA', 'nối O và M', 'SA bằng 60 mm'],
      ['S', 'A', 'B', 'C', 'D', 'O', 'M'],
      ['S', 'A', 6],
    ],
    [
      'S60-15',
      ['Cho tứ diện S.ABC có SA vuông góc với đáy, AB = 4 cm, AC = 4 cm, SA = 5 cm', 'M là trung điểm SB', 'N là trung điểm SC', 'nối M và N', 'SA bằng 0,8 dm'],
      ['S', 'A', 'B', 'C', 'M', 'N'],
      ['S', 'A', 8],
    ],
    [
      'S60-16',
      ['Cho hình chóp S.ABCD có đáy hình vuông cạnh 5 cm, SA vuông góc với đáy, SA = 5 cm', 'M là trung điểm AB', 'N là trung điểm CD', 'nối M và N', 'SA bằng 30 mm'],
      ['S', 'A', 'B', 'C', 'D', 'M', 'N'],
      ['S', 'A', 3],
    ],
    [
      'S60-17',
      ["Cho hình hộp chữ nhật ABCD.A'B'C'D' có AB = 8 cm, AD = 4 cm, AA' = 6 cm", 'M là trung điểm AB', 'N là trung điểm AD', 'nối M và N', 'AD bằng 50 mm'],
      ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'M', 'N'],
      ['A', 'D', 5],
    ],
    [
      'S60-18',
      ['Cho hình chóp S.ABCD có đáy hình chữ nhật có AB = 4 cm, AD = 3 cm, SA vuông góc với đáy, SA = 4 cm', 'O là giao điểm của AC và BD', 'I là trung điểm SO', 'nối A và I', 'SA bằng 0,6 dm'],
      ['S', 'A', 'B', 'C', 'D', 'O', 'I'],
      ['S', 'A', 6],
    ],
    [
      'S60-19',
      ['Cho hình chóp S.ABC có đáy là tam giác vuông cân tại A, AB = 4 cm, SA vuông góc với đáy, SA = 4 cm', 'H là trung điểm BC', 'nối S và H', 'SA bằng 60 mm'],
      ['S', 'A', 'B', 'C', 'H'],
      ['S', 'A', 6],
    ],
    [
      'S60-20',
      ['Cho hình chóp S.ABCD có đáy là hình vuông cạnh 40 mm, SA vuông góc với đáy, SA = 0,5 dm', 'O là giao điểm của AC và BD', 'M là trung điểm SC', 'nối A và M', 'SA bằng 6 cm'],
      ['S', 'A', 'B', 'C', 'D', 'O', 'M'],
      ['S', 'A', 6],
    ],
  ];

  for (const [id, steps, mustPts, checkM] of chains) {
    it(`${id}: chuỗi 3D ${steps.length} câu nối tiếp`, () => {
      let s = applyVoiceGeometryStep([], steps[0], DEFAULT_BOARD_BOUNDS);
      expect(s.handled).toBe(true);
      for (let i = 1; i < steps.length; i++) {
        s = applyVoiceGeometryStep(s.figures, steps[i], DEFAULT_BOARD_BOUNDS);
        expect(s.handled).toBe(true);
      }
      assertNonOverlappingBoxes(s.figures, DEFAULT_BOARD_BOUNDS);
      for (const p of mustPts) expect(s.figures[0].scene.pts[p]).toBeDefined();
      if (checkM) {
        const m = findMeasure(s.figures[0].scene, checkM[0], checkM[1]);
        expect(m?.valueCm).toBeCloseTo(checkM[2], 2);
      }
    });
  }
});
