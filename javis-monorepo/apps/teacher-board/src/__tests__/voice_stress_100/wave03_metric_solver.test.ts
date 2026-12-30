import {describe, expect, it} from 'vitest';
import {parseGeometryProblem} from '../../utils/geometryProblem';
import {applyVoiceGeometryStep, DEFAULT_BOARD_BOUNDS, parseMultiGeometry} from '../../utils/geoMulti';
import {
  assertFiniteScene,
  assertNonOverlappingBoxes,
  distPx,
  distPxLayout,
  dotPx,
  findMeasure,
  pxPoint,
} from './_helpers';

describe('S21 — Tam giác biết 2 cạnh đúng tỉ lệ pixel (20 cases)', () => {
  const cases: [string, string, [string, string], [string, string], number][] = [
    ['S21-01', 'Cho tam giác ABC có AB = 5 cm, AC = 2 cm', ['A', 'C'], ['A', 'B'], 0.4],
    ['S21-02', 'Cho tam giác ABC có AB = 5 cm, AC = 2 mm', ['A', 'C'], ['A', 'B'], 0.04],
    ['S21-03', 'Cho tam giác ABC có AB = 6 cm, AC = 3 cm', ['A', 'C'], ['A', 'B'], 0.5],
    ['S21-04', 'Cho tam giác ABC có AB = 8 cm, AC = 20 mm', ['A', 'C'], ['A', 'B'], 0.25],
    ['S21-05', 'Cho tam giác ABC có AB = 1 dm, AC = 5 cm', ['A', 'C'], ['A', 'B'], 0.5],
    ['S21-06', 'Cho tam giác ABC có AB = 10 cm, AC = 15 mm', ['A', 'C'], ['A', 'B'], 0.15],
    ['S21-07', 'Cho tam giác DEF có DE = 4 cm, DF = 6 cm', ['D', 'F'], ['D', 'E'], 1.5],
    ['S21-08', 'Cho tam giác HGK có HG = 50 mm, HK = 25 mm', ['H', 'K'], ['H', 'G'], 0.5],
    ['S21-09', 'Cho tam giác MNP có MN = 0,8 dm, MP = 40 mm', ['M', 'P'], ['M', 'N'], 0.5],
    ['S21-10', 'Cho tam giác PQR có PQ = 12 cm, PR = 3 cm', ['P', 'R'], ['P', 'Q'], 0.25],
    ['S21-11', 'Cho tam giác ABC có AB = 4 cm, BC = 6 cm', ['B', 'C'], ['A', 'B'], 1.5],
    ['S21-12', 'Cho tam giác ABC có AB = 5 cm, BC = 25 mm', ['B', 'C'], ['A', 'B'], 0.5],
    ['S21-13', 'Cho tam giác ABC có AC = 4 cm, BC = 8 cm', ['B', 'C'], ['A', 'C'], 2.0],
    ['S21-14', 'Cho tam giác ABC có AB = 1 m, AC = 2 dm', ['A', 'C'], ['A', 'B'], 0.2],
    ['S21-15', 'Cho tam giác XYZ có XY = 9 cm, XZ = 30 mm', ['X', 'Z'], ['X', 'Y'], 1 / 3],
    ['S21-16', 'Cho tam giác ABC có AB = 7 cm, AC = 3,5 cm', ['A', 'C'], ['A', 'B'], 0.5],
    ['S21-17', 'Cho tam giác ABC có AB = 5 cm, AC = 5 mm', ['A', 'C'], ['A', 'B'], 0.1],
    ['S21-18', 'Cho tam giác IJK có IJ = 60 mm, IK = 45 mm', ['I', 'K'], ['I', 'J'], 0.75],
    ['S21-19', 'Cho tam giác EFG có EF = 1,2 dm, EG = 6 cm', ['E', 'G'], ['E', 'F'], 0.5],
    ['S21-20', 'Cho tam giác ABC có AB = 4 cm, AC = 12 mm', ['A', 'C'], ['A', 'B'], 0.3],
  ];

  for (const [id, text, numSeg, denSeg, expectedRatio] of cases) {
    it(`${id}: ${text} (ratio=${expectedRatio.toFixed(3)})`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      assertFiniteScene(r.scene!);
      const d1 = distPx(r.scene!, numSeg[0], numSeg[1]);
      const d2 = distPx(r.scene!, denSeg[0], denSeg[1]);
      expect(d1 / d2).toBeCloseTo(expectedRatio, 2);
    });
  }
});

describe('S22 — Bắt buộc dịch chuyển tọa độ đỉnh thật khi ghi đè số đo (20 cases)', () => {
  const cases: [string, string, string, string, string, string, number, number][] = [
    ['S22-01', 'Cho tam giác ABC có AB = 5 cm, AC = 2 cm', 'AC bằng 2 mm', 'A', 'C', 'B', 0.04, 10],
    ['S22-02', 'Cho tam giác ABC có AB = 5 cm, AC = 2 cm', 'AC bằng 4 cm', 'A', 'C', 'B', 0.8, 0.5],
    ['S22-03', 'Cho tam giác ABC có AB = 6 cm, AC = 3 cm', 'AC bằng 6 mm', 'A', 'C', 'B', 0.1, 5],
    ['S22-04', 'Cho tam giác ABC có AB = 8 cm, AC = 4 cm', 'AC = 8 mm', 'A', 'C', 'B', 0.1, 5],
    ['S22-05', 'Cho tam giác ABC có AB = 10 cm, AC = 5 cm', 'AC bằng 10 mm', 'A', 'C', 'B', 0.1, 5],
    ['S22-06', 'Cho tam giác ABC có AB = 5 cm, AC = 1 cm', 'AC bằng 4 cm', 'A', 'C', 'B', 0.8, 0.25],
    ['S22-07', 'Cho tam giác ABC có AB = 5 cm, AC = 4 cm', 'đổi AC thành 10 mm', 'A', 'C', 'B', 0.2, 4],
    ['S22-08', 'Cho tam giác ABC có AB = 6 cm, AC = 2 cm', 'sửa lại AC thành 6 cm', 'A', 'C', 'B', 1.0, 1 / 3],
    ['S22-09', 'Cho tam giác DEF có DE = 5 cm, DF = 2 cm', 'DF bằng 2 mm', 'D', 'F', 'E', 0.04, 10],
    ['S22-10', 'Cho tam giác HGK có HG = 4 cm, HK = 2 cm', 'HK = 4 mm', 'H', 'K', 'G', 0.1, 5],
    ['S22-11', 'Cho tam giác ABC có AB = 5 cm, AC = 3 cm', 'AC = 15 mm', 'A', 'C', 'B', 0.3, 2],
    ['S22-12', 'Cho tam giác ABC có AB = 10 cm, AC = 5 cm', 'AC = 25 mm', 'A', 'C', 'B', 0.25, 2],
    ['S22-13', 'Cho tam giác ABC có AB = 6 cm, AC = 3 cm', 'AC = 0,6 dm', 'A', 'C', 'B', 1.0, 0.5],
    ['S22-14', 'Cho tam giác ABC có AB = 5 cm, AC = 2 cm', 'CA bằng 5 mm', 'A', 'C', 'B', 0.1, 4],
    ['S22-15', 'Cho tam giác MNP có MN = 8 cm, MP = 4 cm', 'MP bằng 8 mm', 'M', 'P', 'N', 0.1, 5],
    ['S22-16', 'Cho tam giác ABC có AB = 5 cm, AC = 2 cm', 'AC bằng 0,5 dm', 'A', 'C', 'B', 1.0, 0.4],
    ['S22-17', 'Cho tam giác ABC có AB = 4 cm, AC = 2 cm', 'AC bằng 4 mm', 'A', 'C', 'B', 0.1, 5],
    ['S22-18', 'Cho tam giác ABC có AB = 10 cm, AC = 8 cm', 'AC bằng 20 mm', 'A', 'C', 'B', 0.2, 4],
    ['S22-19', 'Cho tam giác PQR có PQ = 6 cm, PR = 4 cm', 'PR bằng 6 mm', 'P', 'R', 'Q', 0.1, 20 / 3],
    ['S22-20', 'Cho tam giác ABC vuông tại A có AB = 5 cm, AC = 4 cm', 'AC bằng 5 mm', 'A', 'C', 'B', 0.1, 8],
  ];

  for (const [id, first, second, A, C, B, newRatio, shrinkFactor] of cases) {
    it(`${id}: ${first} -> ${second}`, () => {
      const s1 = applyVoiceGeometryStep([], first);
      expect(s1.handled).toBe(true);
      const beforeScene = s1.figures[0].scene;
      const ratioBefore = distPx(beforeScene, A, C) / distPx(beforeScene, A, B);
      const aBefore = pxPoint(beforeScene, A);
      const cBefore = pxPoint(beforeScene, C);

      const s2 = applyVoiceGeometryStep(s1.figures, second);
      expect(s2.handled).toBe(true);
      const afterScene = s2.figures[0].scene;
      const ratioAfter = distPx(afterScene, A, C) / distPx(afterScene, A, B);
      const aAfter = pxPoint(afterScene, A);
      const cAfter = pxPoint(afterScene, C);

      expect(ratioAfter).toBeCloseTo(newRatio, 2);
      expect(ratioBefore / ratioAfter).toBeCloseTo(shrinkFactor, 1);
      // Đo độ dịch chuyển thực của vector AC theo pixel (bất biến với phép tịnh tiến khung padding trên-trái)
      const vecShift = Math.hypot(
        (cAfter.x - aAfter.x) - (cBefore.x - aBefore.x),
        (cAfter.y - aAfter.y) - (cBefore.y - aBefore.y),
      );
      expect(vecShift).toBeGreaterThan(5);
    });
  }
});

describe('S23 — Tam giác biết 3 cạnh giải bằng định lý Cosin (20 cases)', () => {
  const cases: [string, string, [string, string, string], [number, number, number], string | null][] = [
    ['S23-01', 'Cho tam giác ABC có AB = 3 cm, AC = 4 cm, BC = 5 cm', ['A', 'B', 'C'], [3, 4, 5], 'A'],
    ['S23-02', 'Cho tam giác ABC có AB = 30 mm, AC = 4 cm, BC = 0,5 dm', ['A', 'B', 'C'], [3, 4, 5], 'A'],
    ['S23-03', 'Cho tam giác ABC có AB = 5 cm, AC = 12 cm, BC = 13 cm', ['A', 'B', 'C'], [5, 12, 13], 'A'],
    ['S23-04', 'Cho tam giác ABC có AB = 6 cm, AC = 8 cm, BC = 10 cm', ['A', 'B', 'C'], [6, 8, 10], 'A'],
    ['S23-05', 'Cho tam giác ABC có AB = 5 cm, AC = 6 cm, BC = 7 cm', ['A', 'B', 'C'], [5, 6, 7], null],
    ['S23-06', 'Cho tam giác ABC có AB = 4 cm, AC = 5 cm, BC = 6 cm', ['A', 'B', 'C'], [4, 5, 6], null],
    ['S23-07', 'Cho tam giác ABC có AB = 7 cm, AC = 8 cm, BC = 9 cm', ['A', 'B', 'C'], [7, 8, 9], null],
    ['S23-08', 'Cho tam giác ABC có AB = 8 cm, AC = 15 cm, BC = 17 cm', ['A', 'B', 'C'], [8, 15, 17], 'A'],
    ['S23-09', 'Cho tam giác DEF có DE = 5 cm, DF = 5 cm, EF = 6 cm', ['D', 'E', 'F'], [5, 5, 6], null],
    ['S23-10', 'Cho tam giác HGK có HG = 5 cm, HK = 5 cm, GK = 5 cm', ['H', 'G', 'K'], [5, 5, 5], null],
    ['S23-11', 'Cho tam giác MNP có MN = 5 cm, MP = 4 cm, NP = 3 cm', ['M', 'N', 'P'], [5, 4, 3], 'P'],
    ['S23-12', 'Cho tam giác PQR có PQ = 4 cm, PR = 5 cm, QR = 3 cm', ['P', 'Q', 'R'], [4, 5, 3], 'Q'],
    ['S23-13', 'Cho tam giác ABC có AB = 90 mm, AC = 12 cm, BC = 1,5 dm', ['A', 'B', 'C'], [9, 12, 15], 'A'],
    ['S23-14', 'Cho tam giác ABC có AB = 4 cm, AC = 6 cm, BC = 8 cm', ['A', 'B', 'C'], [4, 6, 8], null],
    ['S23-15', 'Cho tam giác ABC có AB = 3 cm, AC = 7 cm, BC = 8 cm', ['A', 'B', 'C'], [3, 7, 8], null],
    ['S23-16', 'Cho tam giác ABC có AB = 10 cm, AC = 10 cm, BC = 12 cm', ['A', 'B', 'C'], [10, 10, 12], null],
    ['S23-17', 'Cho tam giác ABC có AB = 6 cm, AC = 7 cm, BC = 8 cm', ['A', 'B', 'C'], [6, 7, 8], null],
    ['S23-18', 'Cho tam giác ABC có AB = 15 mm, AC = 20 mm, BC = 25 mm', ['A', 'B', 'C'], [1.5, 2, 2.5], 'A'],
    ['S23-19', 'Cho tam giác ABC có AB = 5 cm, AC = 8 cm, BC = 10 cm', ['A', 'B', 'C'], [5, 8, 10], null],
    ['S23-20', 'Cho tam giác ABC có AB = 0,6 dm, AC = 0,8 dm, BC = 0,1 m', ['A', 'B', 'C'], [6, 8, 10], 'A'],
  ];

  for (const [id, text, [A, B, C], [ab, ac, bc], rightAt] of cases) {
    it(`${id}: ${text}`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      assertFiniteScene(r.scene!);
      const dAB = distPx(r.scene!, A, B);
      const dAC = distPx(r.scene!, A, C);
      const dBC = distPx(r.scene!, B, C);
      expect(dAC / dAB).toBeCloseTo(ac / ab, 2);
      expect(dBC / dAB).toBeCloseTo(bc / ab, 2);
      if (rightAt === A) expect(Math.abs(dotPx(r.scene!, A, B, A, C))).toBeLessThan(1e-2);
      if (rightAt === B) expect(Math.abs(dotPx(r.scene!, B, A, B, C))).toBeLessThan(1e-2);
      if (rightAt === C) expect(Math.abs(dotPx(r.scene!, C, A, C, B))).toBeLessThan(1e-2);
    });
  }
});

describe('S24 — Chặn hình vô lý vi phạm bất đẳng thức tam giác & số đo <= 0 (20 cases)', () => {
  const directInvalid: [string, string][] = [
    ['S24-01', 'Cho tam giác ABC có AB = 5 cm, AC = 2 mm, BC = 1 cm'],
    ['S24-02', 'Cho tam giác ABC có AB = 3 cm, AC = 4 cm, BC = 7 cm'],
    ['S24-03', 'Cho tam giác ABC có AB = 1 cm, AC = 1 cm, BC = 5 cm'],
    ['S24-04', 'Cho tam giác ABC có AB = 10 cm, AC = 2 cm, BC = 3 cm'],
    ['S24-05', 'Cho tam giác ABC có AB = 20 mm, AC = 30 mm, BC = 5 cm'],
    ['S24-06', 'Cho tam giác ABC có AB = 0 cm, AC = 4 cm'],
    ['S24-07', 'Cho tam giác ABC có AB = -3 cm, AC = 4 cm'],
    ['S24-08', 'Cho tam giác ABC vuông tại A có AB = 5 cm, BC = 4 cm'],
    ['S24-09', 'Cho tam giác ABC vuông tại A có AC = 6 cm, BC = 6 cm'],
    ['S24-10', 'Cho tam giác ABC cân tại A có AB = 3 cm, BC = 6 cm'],
    ['S24-11', 'Cho tam giác ABC cân tại A có AC = 2 cm, BC = 5 cm'],
    ['S24-12', 'Cho tam giác ABC có AB = 0,1 dm, AC = 0,1 dm, BC = 5 cm'],
    ['S24-13', 'Cho tam giác ABC có AB = -5 mm, AC = 3 cm'],
    ['S24-14', 'Cho tam giác ABC có AB = 2 cm, AC = 0 mm'],
  ];

  for (const [id, text] of directInvalid) {
    it(`${id}: từ chối trực tiếp "${text}"`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).toBeNull();
      expect(r.ignored.length).toBeGreaterThan(0);
    });
  }

  const followInvalid: [string, string, string][] = [
    ['S24-15', 'Cho tam giác ABC có AB = 5 cm, AC = 4 cm, BC = 3 cm', 'AC bằng 2 mm'],
    ['S24-16', 'Cho tam giác ABC có AB = 6 cm, AC = 5 cm, BC = 4 cm', 'BC bằng 15 cm'],
    ['S24-17', 'Cho tam giác ABC có AB = 5 cm, AC = 4 cm, BC = 6 cm', 'AB bằng 0 cm'],
    ['S24-18', 'Cho tam giác ABC có AB = 5 cm, AC = 4 cm, BC = 6 cm', 'AC = -2 cm'],
    ['S24-19', 'Cho tam giác ABC vuông tại A có AB = 3 cm, AC = 4 cm', 'BC bằng 2 cm'],
    ['S24-20', 'Cho tam giác ABC cân tại A có AB = 5 cm, BC = 6 cm', 'BC bằng 12 cm'],
  ];

  for (const [id, init, bad] of followInvalid) {
    it(`${id}: giữ hình hợp lệ khi câu nối tiếp vô lý "${bad}"`, () => {
      const s1 = applyVoiceGeometryStep([], init);
      expect(s1.handled).toBe(true);
      const prevMeasures = JSON.stringify(s1.figures[0].scene.measures ?? []);
      const s2 = applyVoiceGeometryStep(s1.figures, bad);
      expect(s2.error).toBeDefined();
      expect(s2.upsert).toHaveLength(0);
      expect(JSON.stringify(s2.figures[0].scene.measures ?? [])).toBe(prevMeasures);
    });
  }
});

describe('S25 — Tam giác đặc biệt có số đo (vuông, cân, đều) (20 cases)', () => {
  const rightCases: [string, string, [string, string, string], number, number][] = [
    ['S25-01', 'Cho tam giác ABC vuông tại A có AB = 30 mm, AC = 4 cm', ['A', 'B', 'C'], 3, 4],
    ['S25-02', 'Cho tam giác ABC vuông tại A có AB = 5 cm, AC = 12 cm', ['A', 'B', 'C'], 5, 12],
    ['S25-03', 'Cho tam giác ABC vuông tại A có AB = 60 mm, AC = 0,8 dm', ['A', 'B', 'C'], 6, 8],
    ['S25-04', 'Cho tam giác ABC vuông tại B có BA = 3 cm, BC = 4 cm', ['B', 'A', 'C'], 3, 4],
    ['S25-05', 'Cho tam giác ABC vuông tại C có CA = 5 cm, CB = 12 cm', ['C', 'A', 'B'], 5, 12],
    ['S25-06', 'Cho tam giác DEF vuông tại D có DE = 4 cm, DF = 4 cm', ['D', 'E', 'F'], 4, 4],
    ['S25-07', 'Cho tam giác ABC vuông tại A có AB = 8 cm, AC = 15 cm', ['A', 'B', 'C'], 8, 15],
    ['S25-08', 'Cho tam giác ABC vuông cân tại A có AB = 5 cm', ['A', 'B', 'C'], 5, 5],
    ['S25-09', 'Cho tam giác ABC vuông tại A có AB = 3 cm, BC = 5 cm', ['A', 'B', 'C'], 3, 4],
    ['S25-10', 'Cho tam giác ABC vuông tại A có AC = 40 mm, BC = 50 mm', ['A', 'B', 'C'], 3, 4],
  ];

  for (const [id, text, [V, P1, P2], l1, l2] of rightCases) {
    it(`${id}: ${text}`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      expect(Math.abs(dotPx(r.scene!, V, P1, V, P2))).toBeLessThan(1e-2);
      const d1 = distPx(r.scene!, V, P1);
      const d2 = distPx(r.scene!, V, P2);
      const hyp = distPx(r.scene!, P1, P2);
      expect(d2 / d1).toBeCloseTo(l2 / l1, 2);
      expect(hyp / d1).toBeCloseTo(Math.hypot(l1, l2) / l1, 2);
    });
  }

  const isoCases: [string, string, [string, string, string], number, number][] = [
    ['S25-11', 'Cho tam giác ABC cân tại A có AB = 5 cm, BC = 6 cm', ['A', 'B', 'C'], 5, 6],
    ['S25-12', 'Cho tam giác ABC cân tại A có AC = 50 mm, BC = 8 cm', ['A', 'B', 'C'], 5, 8],
    ['S25-13', 'Cho tam giác ABC cân tại B có BA = 6 cm, AC = 4 cm', ['B', 'A', 'C'], 6, 4],
    ['S25-14', 'Cho tam giác DEF cân tại D có DE = 0,5 dm, EF = 60 mm', ['D', 'E', 'F'], 5, 6],
    ['S25-15', 'Cho tam giác ABC cân tại A có AB = 4 cm', ['A', 'B', 'C'], 4, 0],
  ];

  for (const [id, text, [apex, b1, b2], side, base] of isoCases) {
    it(`${id}: ${text}`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      const d1 = distPx(r.scene!, apex, b1);
      const d2 = distPx(r.scene!, apex, b2);
      expect(d1 / d2).toBeCloseTo(1, 2);
      if (base > 0) {
        expect(distPx(r.scene!, b1, b2) / d1).toBeCloseTo(base / side, 2);
      }
    });
  }

  const eqCases: [string, string, [string, string, string]][] = [
    ['S25-16', 'Cho tam giác đều ABC cạnh 4 cm', ['A', 'B', 'C']],
    ['S25-17', 'Cho tam giác đều DEF cạnh 35 mm', ['D', 'E', 'F']],
    ['S25-18', 'Cho tam giác đều HGK cạnh 0,5 dm', ['H', 'G', 'K']],
    ['S25-19', 'Cho tam giác đều MNP có MN = 6 cm', ['M', 'N', 'P']],
    ['S25-20', 'Cho tam giác ABC đều cạnh 2,5 cm', ['A', 'B', 'C']],
  ];

  for (const [id, text, [A, B, C]] of eqCases) {
    it(`${id}: ${text}`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      const dAB = distPx(r.scene!, A, B);
      const dBC = distPx(r.scene!, B, C);
      const dCA = distPx(r.scene!, C, A);
      expect(dBC / dAB).toBeCloseTo(1, 2);
      expect(dCA / dAB).toBeCloseTo(1, 2);
    });
  }
});

describe('S26 — Tứ giác đúng tỉ lệ thật (chữ nhật, vuông, thoi, bình hành, thang) (20 cases)', () => {
  const cases: [string, string, [string, string], [string, string], number, boolean][] = [
    ['S26-01', 'Cho hình chữ nhật ABCD có AB = 6 cm, BC = 30 mm', ['B', 'C'], ['A', 'B'], 0.5, true],
    ['S26-02', 'Cho hình chữ nhật ABCD có AB = 8 cm, AD = 4 cm', ['A', 'D'], ['A', 'B'], 0.5, true],
    ['S26-03', 'Cho hình chữ nhật MNPQ có MN = 10 cm, NP = 25 mm', ['N', 'P'], ['M', 'N'], 0.25, true],
    ['S26-04', 'Cho hình chữ nhật ABCD có AB = 0,6 dm, BC = 40 mm', ['B', 'C'], ['A', 'B'], 4 / 6, true],
    ['S26-05', 'Cho hình chữ nhật EFGH có EF = 5 cm, EH = 50 mm', ['E', 'H'], ['E', 'F'], 1.0, true],
    ['S26-06', 'Cho hình vuông ABCD cạnh 45 mm', ['B', 'C'], ['A', 'B'], 1.0, true],
    ['S26-07', 'Cho hình vuông MNPQ có MN = 0,5 dm', ['N', 'P'], ['M', 'N'], 1.0, true],
    ['S26-08', 'Cho hình vuông EFGH cạnh 6 cm', ['E', 'H'], ['E', 'F'], 1.0, true],
    ['S26-09', 'Cho hình thoi ABCD cạnh 5 cm', ['B', 'C'], ['A', 'B'], 1.0, false],
    ['S26-10', 'Cho hình thoi MNPQ có MN = 40 mm', ['M', 'Q'], ['M', 'N'], 1.0, false],
    ['S26-11', 'Cho hình bình hành ABCD có AB = 6 cm, AD = 3 cm', ['A', 'D'], ['A', 'B'], 0.5, false],
    ['S26-12', 'Cho hình bình hành ABCD có AB = 80 mm, BC = 4 cm', ['B', 'C'], ['A', 'B'], 0.5, false],
    ['S26-13', 'Cho hình bình hành MNPQ có MN = 1 dm, MQ = 50 mm', ['M', 'Q'], ['M', 'N'], 0.5, false],
    ['S26-14', 'Cho hình thang vuông ABCD vuông tại A và D có AB = 3 cm, CD = 6 cm, AD = 4 cm', ['A', 'B'], ['C', 'D'], 0.5, true],
    ['S26-15', 'Cho hình thang vuông ABCD vuông tại A và D có AB = 20 mm, CD = 4 cm, AD = 3 cm', ['A', 'B'], ['C', 'D'], 0.5, true],
    ['S26-16', 'Cho hình thang cân ABCD có AB = 4 cm, CD = 8 cm', ['A', 'B'], ['C', 'D'], 0.5, false],
    ['S26-17', 'Cho hình thang ABCD có AB = 30 mm, CD = 60 mm', ['A', 'B'], ['C', 'D'], 0.5, false],
    ['S26-18', 'Cho hình chữ nhật ABCD có CD = 9 cm, AD = 30 mm', ['A', 'D'], ['C', 'D'], 1 / 3, true],
    ['S26-19', 'Cho hình chữ nhật ABCD có AB = 12 cm, BC = 3 cm', ['B', 'C'], ['A', 'B'], 0.25, true],
    ['S26-20', 'Cho hình vuông ABCD có AB = 3 cm, AC = 4,2426 cm', ['B', 'C'], ['A', 'B'], 1.0, true],
  ];

  for (const [id, text, s1, s2, ratio, checkPerp] of cases) {
    it(`${id}: ${text}`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      assertFiniteScene(r.scene!);
      const d1 = distPx(r.scene!, s1[0], s1[1]);
      const d2 = distPx(r.scene!, s2[0], s2[1]);
      expect(d1 / d2).toBeCloseTo(ratio, 2);
      if (checkPerp) {
        const A = r.scene!.order[0];
        const B = r.scene!.order[1];
        const D = r.scene!.order[3];
        expect(Math.abs(dotPx(r.scene!, A, B, A, D))).toBeLessThan(1e-2);
      }
    });
  }
});

describe('S27 — Đường tròn & dây cung đúng tỉ lệ thật, chặn dây cung > 2R (20 cases)', () => {
  const validCircles: [string, string, number][] = [
    ['S27-01', 'Cho đường tròn tâm O bán kính 30 mm', 3],
    ['S27-02', 'Cho đường tròn tâm O bán kính 5 cm', 5],
    ['S27-03', 'Cho đường tròn tâm O đường kính 0,8 dm', 4],
    ['S27-04', 'Cho đường tròn tâm O bán kính 0,5 dm', 5],
    ['S27-05', 'Cho đường tròn tâm O bán kính 25 mm', 2.5],
    ['S27-06', 'Cho đường tròn tâm O đường kính 60 mm', 3],
    ['S27-07', 'Cho đường tròn tâm O bán kính 5 cm, dây cung AB = 6 cm', 5],
    ['S27-08', 'Cho đường tròn tâm O bán kính 50 mm, dây AB = 8 cm', 5],
    ['S27-09', 'Cho đường tròn tâm O bán kính 3 cm, dây cung AB = 40 mm', 3],
    ['S27-10', 'Cho đường tròn tâm O bán kính 4 cm, dây AB = 8 cm', 4],
    ['S27-11', 'Cho đường tròn tâm O bán kính 1 dm, dây AB = 10 cm', 10],
    ['S27-12', 'Cho đường tròn tâm O bán kính 6 cm, dây MN = 60 mm', 6],
  ];

  for (const [id, text, expR] of validCircles) {
    it(`${id}: ${text}`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      expect(r.scene!.circles?.length ?? 0).toBeGreaterThanOrEqual(1);
      expect(r.scene!.circles![0].r).toBeCloseTo(expR, 2);
      // Nếu có dây cung AB/MN, điểm đầu mút phải nằm trên đường tròn
      for (const [p1, p2] of [['A', 'B'], ['M', 'N']]) {
        if (r.scene!.pts[p1] && r.scene!.pts[p2] && r.scene!.pts['O']) {
          const r1 = Math.hypot(
            r.scene!.pts[p1][0] - r.scene!.pts['O'][0],
            r.scene!.pts[p1][1] - r.scene!.pts['O'][1],
          );
          const r2 = Math.hypot(
            r.scene!.pts[p2][0] - r.scene!.pts['O'][0],
            r.scene!.pts[p2][1] - r.scene!.pts['O'][1],
          );
          expect(Math.abs(r1 - expR)).toBeLessThan(1e-2);
          expect(Math.abs(r2 - expR)).toBeLessThan(1e-2);
        }
      }
    });
  }

  const invalidChords: [string, string][] = [
    ['S27-13', 'Cho đường tròn tâm O bán kính 3 cm, dây cung AB = 7 cm'],
    ['S27-14', 'Cho đường tròn tâm O bán kính 30 mm, dây AB = 8 cm'],
    ['S27-15', 'Cho đường tròn tâm O bán kính 2 cm, dây cung AB = 50 mm'],
    ['S27-16', 'Cho đường tròn tâm O bán kính 4 cm, dây MN = 1 dm'],
    ['S27-17', 'Cho đường tròn tâm O đường kính 6 cm, dây AB = 8 cm'],
    ['S27-18', 'Cho đường tròn tâm O bán kính 50 mm, dây AB = 12 cm'],
    ['S27-19', 'Cho đường tròn tâm O bán kính 0,2 dm, dây CD = 5 cm'],
    ['S27-20', 'Cho đường tròn tâm O bán kính 3 cm, dây EF = 90 mm'],
  ];

  for (const [id, text] of invalidChords) {
    it(`${id}: từ chối dây cung > 2R "${text}"`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).toBeNull();
      expect(r.ignored.join(' ')).toMatch(/vượt quá đường kính/i);
    });
  }
});

describe('S28 — Giải lại toàn bộ yếu tố phụ thuộc sau khi đổi số đo (20 cases)', () => {
  it('S28-01: trung điểm M của AC cập nhật theo tọa độ mới khi AC: 4 cm -> 10 mm', () => {
    const s1 = applyVoiceGeometryStep([], 'Cho tam giác ABC có AB = 5 cm, AC = 4 cm, gọi M là trung điểm AC');
    const s2 = applyVoiceGeometryStep(s1.figures, 'AC bằng 10 mm');
    expect(s2.handled).toBe(true);
    const sc = s2.figures[0].scene;
    const pA = pxPoint(sc, 'A');
    const pC = pxPoint(sc, 'C');
    const pM = pxPoint(sc, 'M');
    expect(Math.hypot(pM.x - (pA.x + pC.x) / 2, pM.y - (pA.y + pC.y) / 2)).toBeLessThan(1e-2);
  });

  it('S28-02: đường cao AH giữ vuông góc BC sau khi đổi AC: 3 cm -> 6 cm', () => {
    const s1 = applyVoiceGeometryStep([], 'Cho tam giác ABC có AB = 5 cm, AC = 3 cm, kẻ đường cao AH');
    const s2 = applyVoiceGeometryStep(s1.figures, 'AC bằng 6 cm');
    expect(s2.handled).toBe(true);
    expect(Math.abs(dotPx(s2.figures[0].scene, 'A', 'H', 'B', 'C'))).toBeLessThan(1e-2);
  });

  it('S28-03: đường cao BH giữ vuông góc AC sau khi đổi AC: 4 cm -> 20 mm', () => {
    const s1 = applyVoiceGeometryStep([], 'Cho tam giác ABC có AB = 5 cm, AC = 4 cm, kẻ đường cao BH');
    const s2 = applyVoiceGeometryStep(s1.figures, 'AC bằng 20 mm');
    expect(s2.handled).toBe(true);
    expect(Math.abs(dotPx(s2.figures[0].scene, 'B', 'H', 'A', 'C'))).toBeLessThan(1e-2);
  });

  it('S28-04: trung điểm M của BC cập nhật đúng sau khi đổi AB = 5 cm -> 8 cm', () => {
    const s1 = applyVoiceGeometryStep([], 'Cho tam giác ABC có AB = 5 cm, AC = 4 cm, gọi M là trung điểm BC');
    const s2 = applyVoiceGeometryStep(s1.figures, 'AB = 8 cm');
    const sc = s2.figures[0].scene;
    const pB = pxPoint(sc, 'B');
    const pC = pxPoint(sc, 'C');
    const pM = pxPoint(sc, 'M');
    expect(Math.hypot(pM.x - (pB.x + pC.x) / 2, pM.y - (pB.y + pC.y) / 2)).toBeLessThan(1e-2);
  });

  it('S28-05: phân giác trong AD nằm trên BC và thỏa DB/DC = AB/AC sau khi đổi AC: 4 cm -> 2 cm', () => {
    const s1 = applyVoiceGeometryStep([], 'Cho tam giác ABC có AB = 6 cm, AC = 4 cm, kẻ phân giác AD');
    const s2 = applyVoiceGeometryStep(s1.figures, 'AC = 2 cm');
    const sc = s2.figures[0].scene;
    const db = distPx(sc, 'D', 'B');
    const dc = distPx(sc, 'D', 'C');
    expect(db / dc).toBeCloseTo(6 / 2, 1);
  });

  it('S28-06: tâm đường tròn ngoại tiếp O giữ OA = OB = OC sau khi đổi AC: 4 cm -> 25 mm', () => {
    const s1 = applyVoiceGeometryStep([], 'Cho tam giác ABC có AB = 5 cm, AC = 4 cm, gọi O là tâm đường tròn ngoại tiếp tam giác ABC');
    const s2 = applyVoiceGeometryStep(s1.figures, 'AC bằng 25 mm');
    const sc = s2.figures[0].scene;
    const oa = distPx(sc, 'O', 'A');
    const ob = distPx(sc, 'O', 'B');
    const oc = distPx(sc, 'O', 'C');
    expect(oa / ob).toBeCloseTo(1, 2);
    expect(oa / oc).toBeCloseTo(1, 2);
  });

  it('S28-07: giao điểm 2 trung tuyến BM và CN giữ AG/AM = 2/3 sau khi đổi AC', () => {
    const s1 = applyVoiceGeometryStep([], 'Cho tam giác ABC có AB = 5 cm, AC = 4 cm, M là trung điểm BC, N là trung điểm AC, G là trọng tâm tam giác ABC');
    const s2 = applyVoiceGeometryStep(s1.figures, 'AC bằng 20 mm');
    const sc = s2.figures[0].scene;
    expect(distPx(sc, 'A', 'G') / distPx(sc, 'A', 'M')).toBeCloseTo(2 / 3, 2);
  });

  it('S28-08: giao điểm 2 đường chéo AC và BD của hình chữ nhật cập nhật đúng sau đổi BC', () => {
    const s1 = applyVoiceGeometryStep([], 'Cho hình chữ nhật ABCD có AB = 6 cm, BC = 4 cm, O là giao điểm của AC và BD');
    const s2 = applyVoiceGeometryStep(s1.figures, 'BC bằng 20 mm');
    const sc = s2.figures[0].scene;
    expect(distPx(sc, 'O', 'A') / distPx(sc, 'O', 'C')).toBeCloseTo(1, 2);
    expect(distPx(sc, 'B', 'C') / distPx(sc, 'A', 'B')).toBeCloseTo(2 / 6, 2);
  });

  const extraDepCases: [string, string, string, string, string, string][] = [
    ['S28-09', 'Cho tam giác ABC có AB = 6 cm, AC = 4 cm, M là trung điểm AB', 'AB = 30 mm', 'M', 'A', 'B'],
    ['S28-10', 'Cho tam giác ABC có AB = 6 cm, AC = 4 cm, N là trung điểm AC', 'AC = 12 mm', 'N', 'A', 'C'],
    ['S28-11', 'Cho tam giác DEF có DE = 5 cm, DF = 4 cm, M là trung điểm DF', 'DF = 10 mm', 'M', 'D', 'F'],
    ['S28-12', 'Cho tam giác HGK có HG = 8 cm, HK = 4 cm, I là trung điểm HK', 'HK = 16 mm', 'I', 'H', 'K'],
    ['S28-13', 'Cho hình chữ nhật ABCD có AB = 8 cm, BC = 4 cm, M là trung điểm BC', 'BC = 20 mm', 'M', 'B', 'C'],
    ['S28-14', 'Cho hình bình hành ABCD có AB = 6 cm, AD = 4 cm, M là trung điểm AD', 'AD = 15 mm', 'M', 'A', 'D'],
    ['S28-15', 'Cho tam giác ABC vuông tại A có AB = 3 cm, AC = 4 cm, M là trung điểm BC', 'AC = 6 cm', 'M', 'B', 'C'],
    ['S28-16', 'Cho tam giác ABC vuông tại A có AB = 4 cm, AC = 3 cm, M là trung điểm AC', 'AC = 8 mm', 'M', 'A', 'C'],
    ['S28-17', 'Cho tam giác MNP có MN = 5 cm, MP = 4 cm, K là trung điểm MP', 'MP = 10 mm', 'K', 'M', 'P'],
    ['S28-18', 'Cho tam giác PQR có PQ = 6 cm, PR = 3 cm, I là trung điểm QR', 'PR = 12 mm', 'I', 'Q', 'R'],
    ['S28-19', 'Cho tam giác ABC có AB = 10 cm, AC = 6 cm, M là trung điểm AC', 'AC = 15 mm', 'M', 'A', 'C'],
    ['S28-20', 'Cho tam giác ABC có AB = 5 cm, AC = 2 cm, D là trung điểm AC', 'AC = 0,4 dm', 'D', 'A', 'C'],
  ];

  for (const [id, init, upd, mid, p1, p2] of extraDepCases) {
    it(`${id}: trung điểm ${mid} của ${p1}${p2} khớp sau "${upd}"`, () => {
      const s1 = applyVoiceGeometryStep([], init);
      const s2 = applyVoiceGeometryStep(s1.figures, upd);
      expect(s2.handled).toBe(true);
      const sc = s2.figures[0].scene;
      const a = pxPoint(sc, p1);
      const b = pxPoint(sc, p2);
      const m = pxPoint(sc, mid);
      expect(Math.hypot(m.x - (a.x + b.x) / 2, m.y - (a.y + b.y) / 2)).toBeLessThan(1e-2);
    });
  }
});

describe('S29 — Tỉ lệ chung pixel/cm giữa nhiều hình có số đo cùng lúc (20 cases)', () => {
  const cases: [string, string, [string, string], [string, string], number][] = [
    ['S29-01', 'Cho tam giác ABC có AB = 5 cm và tam giác HGK có HG = 10 cm', ['H', 'G'], ['A', 'B'], 2.0],
    ['S29-02', 'Cho tam giác ABC có AB = 4 cm và tam giác DEF có DE = 8 cm', ['D', 'E'], ['A', 'B'], 2.0],
    ['S29-03', 'Cho tam giác ABC có AB = 6 cm và tam giác HGK có HG = 30 mm', ['H', 'G'], ['A', 'B'], 0.5],
    ['S29-04', 'Cho hình vuông ABCD cạnh 4 cm và hình vuông MNPQ cạnh 8 cm', ['M', 'N'], ['A', 'B'], 2.0],
    ['S29-05', 'Cho hình vuông ABCD cạnh 6 cm và hình chữ nhật EFGH có EF = 30 mm, EH = 2 cm', ['E', 'F'], ['A', 'B'], 0.5],
    ['S29-06', 'Cho tam giác đều ABC cạnh 3 cm và tam giác đều DEF cạnh 6 cm', ['D', 'E'], ['A', 'B'], 2.0],
    ['S29-07', 'Cho tam giác ABC có AB = 50 mm và tam giác MNP có MN = 0,1 m', ['M', 'N'], ['A', 'B'], 2.0],
    ['S29-08', 'Cho tam giác ABC có AB = 1 dm và tam giác HGK có HG = 5 cm', ['H', 'G'], ['A', 'B'], 0.5],
    ['S29-09', 'Cho hình chữ nhật ABCD có AB = 6 cm, BC = 3 cm và hình vuông MNPQ cạnh 3 cm', ['M', 'N'], ['A', 'B'], 0.5],
    ['S29-10', 'Cho tam giác ABC vuông tại A có AB = 3 cm, AC = 4 cm và tam giác DEF vuông tại D có DE = 6 cm, DF = 8 cm', ['D', 'E'], ['A', 'B'], 2.0],
    ['S29-11', 'Cho tam giác ABC có AB = 5 cm và hình vuông MNPQ cạnh 50 mm', ['M', 'N'], ['A', 'B'], 1.0],
    ['S29-12', 'Cho tam giác ABC có AB = 4 cm và tam giác HGK có HG = 6 cm', ['H', 'G'], ['A', 'B'], 1.5],
    ['S29-13', 'Cho tam giác ABC có AB = 8 cm và tam giác DEF có DE = 20 mm', ['D', 'E'], ['A', 'B'], 0.25],
    ['S29-14', 'Cho hình vuông ABCD cạnh 30 mm và hình vuông EFGH cạnh 60 mm', ['E', 'F'], ['A', 'B'], 2.0],
    ['S29-15', 'Cho tam giác đều ABC cạnh 0,4 dm và tam giác đều MNP cạnh 8 cm', ['M', 'N'], ['A', 'B'], 2.0],
    ['S29-16', 'Cho hình chữ nhật ABCD có AB = 4 cm, BC = 2 cm và hình chữ nhật MNPQ có MN = 8 cm, NP = 4 cm', ['M', 'N'], ['A', 'B'], 2.0],
    ['S29-17', 'Cho tam giác ABC có AB = 3 cm và tam giác PQR có PQ = 9 cm', ['P', 'Q'], ['A', 'B'], 3.0],
    ['S29-18', 'Cho hình bình hành ABCD có AB = 5 cm, AD = 3 cm và hình bình hành MNPQ có MN = 10 cm, MQ = 6 cm', ['M', 'N'], ['A', 'B'], 2.0],
    ['S29-19', 'Cho tam giác ABC có AB = 2,5 cm và tam giác HGK có HG = 5 cm', ['H', 'G'], ['A', 'B'], 2.0],
    ['S29-20', 'Cho tam giác ABC có AB = 5 cm và tam giác DEF có DE = 0,5 dm', ['D', 'E'], ['A', 'B'], 1.0],
  ];

  for (const [id, text, seg2, seg1, ratio] of cases) {
    it(`${id}: ${text}`, () => {
      const res = parseMultiGeometry(text);
      expect(res.figures).toHaveLength(2);
      assertNonOverlappingBoxes(res.figures);
      const d1 = distPxLayout(res.figures[0].layout, seg1[0], seg1[1]);
      const d2 = distPxLayout(res.figures[1].layout, seg2[0], seg2[1]);
      expect(d2 / d1).toBeCloseTo(ratio, 2);
    });
  }
});

describe('S30 — Tự co giãn an toàn fit-to-viewport khi biên độ số đo cực lớn (20 cases)', () => {
  const cases: [string, string, [string, string], [string, string], number][] = [
    ['S30-01', 'Cho tam giác ABC có AB = 2 m, AC = 1 m', ['A', 'C'], ['A', 'B'], 0.5],
    ['S30-02', 'Cho tam giác ABC có AB = 2 m, AC = 20 cm', ['A', 'C'], ['A', 'B'], 0.1],
    ['S30-03', 'Cho tam giác ABC có AB = 500 mm, AC = 50 mm', ['A', 'C'], ['A', 'B'], 0.1],
    ['S30-04', 'Cho tam giác ABC có AB = 100 cm, AC = 2 cm', ['A', 'C'], ['A', 'B'], 0.02],
    ['S30-05', 'Cho tam giác ABC có AB = 5 mm, AC = 2 mm', ['A', 'C'], ['A', 'B'], 0.4],
    ['S30-06', 'Cho tam giác ABC có AB = 1 mm, AC = 1 mm', ['A', 'C'], ['A', 'B'], 1.0],
    ['S30-07', 'Cho tam giác ABC có AB = 5 m, AC = 2,5 m', ['A', 'C'], ['A', 'B'], 0.5],
    ['S30-08', 'Cho hình chữ nhật ABCD có AB = 2 m, BC = 50 cm', ['B', 'C'], ['A', 'B'], 0.25],
    ['S30-09', 'Cho hình chữ nhật ABCD có AB = 10 mm, BC = 2 mm', ['B', 'C'], ['A', 'B'], 0.2],
    ['S30-10', 'Cho hình vuông ABCD cạnh 3 m', ['B', 'C'], ['A', 'B'], 1.0],
    ['S30-11', 'Cho hình vuông ABCD cạnh 2 mm', ['B', 'C'], ['A', 'B'], 1.0],
    ['S30-12', 'Cho tam giác ABC có AB = 10 dm, AC = 5 cm', ['A', 'C'], ['A', 'B'], 0.05],
    ['S30-13', 'Cho tam giác ABC vuông tại A có AB = 300 mm, AC = 400 mm', ['A', 'C'], ['A', 'B'], 4 / 3],
    ['S30-14', 'Cho tam giác ABC vuông tại A có AB = 3 m, AC = 4 m', ['A', 'C'], ['A', 'B'], 4 / 3],
    ['S30-15', 'Cho tam giác ABC có AB = 1 m, AC = 2 cm', ['A', 'C'], ['A', 'B'], 0.02],
    ['S30-16', 'Cho tam giác ABC có AB = 20 cm, AC = 4 mm', ['A', 'C'], ['A', 'B'], 0.02],
    ['S30-17', 'Cho tam giác ABC có AB = 50 cm, AC = 25 mm', ['A', 'C'], ['A', 'B'], 0.05],
    ['S30-18', 'Cho tam giác đều ABC cạnh 4 m', ['B', 'C'], ['A', 'B'], 1.0],
    ['S30-19', 'Cho tam giác đều ABC cạnh 4 mm', ['B', 'C'], ['A', 'B'], 1.0],
    ['S30-20', 'Cho tam giác ABC có AB = 10 m, AC = 5 m', ['A', 'C'], ['A', 'B'], 0.5],
  ];

  for (const [id, text, s1, s2, ratio] of cases) {
    it(`${id}: ${text}`, () => {
      const res = parseMultiGeometry(text, DEFAULT_BOARD_BOUNDS);
      expect(res.figures).toHaveLength(1);
      assertNonOverlappingBoxes(res.figures, DEFAULT_BOARD_BOUNDS);
      const d1 = distPxLayout(res.figures[0].layout, s1[0], s1[1]);
      const d2 = distPxLayout(res.figures[0].layout, s2[0], s2[1]);
      expect(d1 / d2).toBeCloseTo(ratio, 2);
      const m = findMeasure(res.figures[0].scene, s2[0], s2[1]);
      expect(m).toBeDefined();
    });
  }
});
