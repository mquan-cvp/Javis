import {describe, expect, it} from 'vitest';
import {parseGeometryProblem} from '../../utils/geometryProblem';
import {applyVoiceGeometryStep, DEFAULT_BOARD_BOUNDS} from '../../utils/geoMulti';
import {
  assertFiniteScene,
  assertNonOverlappingBoxes,
  assertReadableLayout,
  distPx,
  dotPx,
  findMeasure,
  pxPoint,
} from './_helpers';

function pointToLineDist(
  p: {x: number; y: number},
  a: {x: number; y: number},
  b: {x: number; y: number},
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L = Math.hypot(dx, dy) || 1;
  return Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) / L;
}

describe('S41 — Đường cao & trực tâm H (nhọn, vuông, tù) (20 cases)', () => {
  const altCases: [string, string, [string, string, string, string]][] = [
    ['S41-01', 'Cho tam giác ABC, kẻ đường cao AH', ['A', 'H', 'B', 'C']],
    ['S41-02', 'Cho tam giác ABC, kẻ đường cao BH', ['B', 'H', 'A', 'C']],
    ['S41-03', 'Cho tam giác ABC, kẻ đường cao CH', ['C', 'H', 'A', 'B']],
    ['S41-04', 'Cho tam giác ABC vuông tại A, kẻ đường cao AH', ['A', 'H', 'B', 'C']],
    ['S41-05', 'Cho tam giác ABC vuông tại B, kẻ đường cao BH', ['B', 'H', 'A', 'C']],
    ['S41-06', 'Cho tam giác ABC vuông tại C, kẻ đường cao CH', ['C', 'H', 'A', 'B']],
    ['S41-07', 'Cho tam giác ABC cân tại A, kẻ đường cao AH', ['A', 'H', 'B', 'C']],
    ['S41-08', 'Cho tam giác ABC đều, kẻ đường cao AH', ['A', 'H', 'B', 'C']],
    ['S41-09', 'Cho tam giác tù ABC tù tại A, kẻ đường cao AH', ['A', 'H', 'B', 'C']],
    ['S41-10', 'Cho tam giác tù ABC tù tại B, kẻ đường cao AH', ['A', 'H', 'B', 'C']],
    ['S41-11', 'Cho tam giác DEF, kẻ đường cao DK', ['D', 'K', 'E', 'F']],
    ['S41-12', 'Cho tam giác MNP vuông tại M, kẻ đường cao MH', ['M', 'H', 'N', 'P']],
    ['S41-13', 'Cho tam giác HGK có HG = 5 cm, HK = 4 cm, kẻ đường cao HI', ['H', 'I', 'G', 'K']],
    ['S41-14', 'Cho tam giác ABC có AB = 6 cm, AC = 8 cm, BC = 10 cm, kẻ đường cao AH', ['A', 'H', 'B', 'C']],
  ];

  for (const [id, text, [p1, p2, b1, b2]] of altCases) {
    it(`${id}: "${text}" có ${p1}${p2} ⊥ ${b1}${b2}`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      assertFiniteScene(r.scene!);
      expect(Math.abs(dotPx(r.scene!, p1, p2, b1, b2))).toBeLessThan(1e-2);
    });
  }

  const orthoCases: [string, string, [string, string, string], string][] = [
    ['S41-15', 'Cho tam giác ABC, H là trực tâm tam giác ABC', ['A', 'B', 'C'], 'H'],
    ['S41-16', 'Cho tam giác ABC, kẻ đường cao AD và BE cắt nhau tại H', ['A', 'B', 'C'], 'H'],
    ['S41-17', 'Cho tam giác DEF, H là trực tâm tam giác DEF', ['D', 'E', 'F'], 'H'],
    ['S41-18', 'Cho tam giác ABC tù tại A, H là trực tâm tam giác ABC', ['A', 'B', 'C'], 'H'],
    ['S41-19', 'Cho tam giác ABC có AB = 5 cm, AC = 6 cm, BC = 7 cm, H là trực tâm tam giác ABC', ['A', 'B', 'C'], 'H'],
    ['S41-20', 'Cho tam giác MNP, kẻ đường cao MD và NE cắt nhau tại H', ['M', 'N', 'P'], 'H'],
  ];

  for (const [id, text, [A, B, C], H] of orthoCases) {
    it(`${id}: trực tâm ${H} thỏa ${A}${H} ⊥ ${B}${C} và ${B}${H} ⊥ ${A}${C}`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      assertFiniteScene(r.scene!);
      expect(r.scene!.pts[H]).toBeDefined();
      expect(Math.abs(dotPx(r.scene!, A, H, B, C))).toBeLessThan(1e-2);
      expect(Math.abs(dotPx(r.scene!, B, H, A, C))).toBeLessThan(1e-2);
    });
  }
});

describe('S42 — Trung tuyến & trọng tâm G (dist(A,G)/dist(A,M) = 2/3) (20 cases)', () => {
  const cases: [string, string, [string, string, string], string, string][] = [
    ['S42-01', 'Cho tam giác ABC, M là trung điểm BC, G là trọng tâm tam giác ABC', ['A', 'B', 'C'], 'M', 'G'],
    ['S42-02', 'Cho tam giác ABC vuông tại A, M là trung điểm BC, G là trọng tâm tam giác ABC', ['A', 'B', 'C'], 'M', 'G'],
    ['S42-03', 'Cho tam giác ABC cân tại A, M là trung điểm BC, G là trọng tâm tam giác ABC', ['A', 'B', 'C'], 'M', 'G'],
    ['S42-04', 'Cho tam giác ABC đều, M là trung điểm BC, G là trọng tâm tam giác ABC', ['A', 'B', 'C'], 'M', 'G'],
    ['S42-05', 'Cho tam giác tù ABC tù tại A, M là trung điểm BC, G là trọng tâm tam giác ABC', ['A', 'B', 'C'], 'M', 'G'],
    ['S42-06', 'Cho tam giác DEF, M là trung điểm EF, G là trọng tâm tam giác DEF', ['D', 'E', 'F'], 'M', 'G'],
    ['S42-07', 'Cho tam giác MNP, I là trung điểm NP, G là trọng tâm tam giác MNP', ['M', 'N', 'P'], 'I', 'G'],
    ['S42-08', 'Cho tam giác PQR, K là trung điểm QR, G là trọng tâm tam giác PQR', ['P', 'Q', 'R'], 'K', 'G'],
    ['S42-09', 'Cho tam giác ABC có AB = 5 cm, AC = 6 cm, BC = 7 cm, M là trung điểm BC, G là trọng tâm tam giác ABC', ['A', 'B', 'C'], 'M', 'G'],
    ['S42-10', 'Cho tam giác ABC có AB = 30 mm, AC = 4 cm, BC = 0,5 dm, M là trung điểm BC, G là trọng tâm tam giác ABC', ['A', 'B', 'C'], 'M', 'G'],
    ['S42-11', 'Cho tam giác ABC, kẻ trung tuyến AM và trung tuyến BN cắt nhau tại G', ['A', 'B', 'C'], 'M', 'G'],
    ['S42-12', 'Cho tam giác ABC, M là trung điểm BC, N là trung điểm AC, G là giao điểm của AM và BN', ['A', 'B', 'C'], 'M', 'G'],
    ['S42-13', 'Cho tam giác DEF, M là trung điểm EF, N là trung điểm DF, G là giao điểm của DM và EN', ['D', 'E', 'F'], 'M', 'G'],
    ['S42-14', 'Cho tam giác ABC có AB = 8 cm, AC = 5 cm, M là trung điểm BC, G là trọng tâm tam giác ABC', ['A', 'B', 'C'], 'M', 'G'],
    ['S42-15', 'Cho tam giác HGK, I là trung điểm GK, T là trọng tâm tam giác HGK', ['H', 'G', 'K'], 'I', 'T'],
    ['S42-16', 'Cho tam giác XYZ, M là trung điểm YZ, G là trọng tâm tam giác XYZ', ['X', 'Y', 'Z'], 'M', 'G'],
    ['S42-17', 'Cho tam giác IJK, M là trung điểm JK, G là trọng tâm tam giác IJK', ['I', 'J', 'K'], 'M', 'G'],
    ['S42-18', 'Cho tam giác ABC vuông cân tại A, M là trung điểm BC, G là trọng tâm tam giác ABC', ['A', 'B', 'C'], 'M', 'G'],
    ['S42-19', 'Cho tam giác ABC có AB = 4 cm, AC = 4 cm, BC = 6 cm, M là trung điểm BC, G là trọng tâm tam giác ABC', ['A', 'B', 'C'], 'M', 'G'],
    ['S42-20', 'Cho tam giác EFG, M là trung điểm FG, O là trọng tâm tam giác EFG', ['E', 'F', 'G'], 'M', 'O'],
  ];

  for (const [id, text, [A, B, C], M, G] of cases) {
    it(`${id}: trọng tâm ${G} thỏa AG/AM = 2/3 và M là trung điểm ${B}${C}`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      assertFiniteScene(r.scene!);
      const pB = pxPoint(r.scene!, B);
      const pC = pxPoint(r.scene!, C);
      const pM = pxPoint(r.scene!, M);
      expect(Math.hypot(pM.x - (pB.x + pC.x) / 2, pM.y - (pB.y + pC.y) / 2)).toBeLessThan(1e-2);
      expect(distPx(r.scene!, A, G) / distPx(r.scene!, A, M)).toBeCloseTo(2 / 3, 2);
    });
  }
});

describe('S43 — Phân giác trong/ngoài & tâm nội tiếp I (20 cases)', () => {
  const bisCases: [string, string, [string, string, string], string][] = [
    ['S43-01', 'Cho tam giác ABC, kẻ phân giác AD', ['A', 'B', 'C'], 'D'],
    ['S43-02', 'Cho tam giác ABC có AB = 6 cm, AC = 4 cm, kẻ phân giác AD', ['A', 'B', 'C'], 'D'],
    ['S43-03', 'Cho tam giác ABC có AB = 3 cm, AC = 4 cm, BC = 5 cm, kẻ phân giác AD', ['A', 'B', 'C'], 'D'],
    ['S43-04', 'Cho tam giác ABC vuông tại A, kẻ phân giác AD', ['A', 'B', 'C'], 'D'],
    ['S43-05', 'Cho tam giác ABC cân tại A, kẻ phân giác AD', ['A', 'B', 'C'], 'D'],
    ['S43-06', 'Cho tam giác DEF, kẻ phân giác DM', ['D', 'E', 'F'], 'M'],
    ['S43-07', 'Cho tam giác MNP có MN = 5 cm, MP = 3 cm, kẻ phân giác MK', ['M', 'N', 'P'], 'K'],
    ['S43-08', 'Cho tam giác ABC, kẻ đường phân giác BE', ['B', 'A', 'C'], 'E'],
    ['S43-09', 'Cho tam giác ABC, kẻ đường phân giác CF', ['C', 'A', 'B'], 'F'],
    ['S43-10', 'Cho tam giác HGK có HG = 40 mm, HK = 60 mm, kẻ phân giác HI', ['H', 'G', 'K'], 'I'],
  ];

  for (const [id, text, [V, P1, P2], D] of bisCases) {
    it(`${id}: phân giác ${V}${D} thỏa DB/DC = VB/VC`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      assertFiniteScene(r.scene!);
      const r1 = distPx(r.scene!, D, P1) / distPx(r.scene!, D, P2);
      const r2 = distPx(r.scene!, V, P1) / distPx(r.scene!, V, P2);
      expect(r1).toBeCloseTo(r2, 2);
    });
  }

  const incenterCases: [string, string, [string, string, string], string][] = [
    ['S43-11', 'Cho tam giác ABC, I là tâm đường tròn nội tiếp tam giác ABC', ['A', 'B', 'C'], 'I'],
    ['S43-12', 'Cho tam giác ABC vuông tại A, I là tâm đường tròn nội tiếp tam giác ABC', ['A', 'B', 'C'], 'I'],
    ['S43-13', 'Cho tam giác ABC cân tại A, I là tâm đường tròn nội tiếp tam giác ABC', ['A', 'B', 'C'], 'I'],
    ['S43-14', 'Cho tam giác ABC đều, I là tâm đường tròn nội tiếp tam giác ABC', ['A', 'B', 'C'], 'I'],
    ['S43-15', 'Cho tam giác ABC có AB = 5 cm, AC = 6 cm, BC = 7 cm, I là tâm đường tròn nội tiếp tam giác ABC', ['A', 'B', 'C'], 'I'],
    ['S43-16', 'Cho tam giác ABC có AB = 3 cm, AC = 4 cm, BC = 5 cm, I là tâm đường tròn nội tiếp tam giác ABC', ['A', 'B', 'C'], 'I'],
    ['S43-17', 'Cho tam giác DEF, I là tâm đường tròn nội tiếp tam giác DEF', ['D', 'E', 'F'], 'I'],
    ['S43-18', 'Cho tam giác ABC, O\' là tâm đường tròn nội tiếp tam giác ABC', ['A', 'B', 'C'], "O'"],
    ['S43-19', 'Cho tam giác MNP, K là tâm đường tròn nội tiếp tam giác MNP', ['M', 'N', 'P'], 'K'],
    ['S43-20', 'Cho tam giác ABC, vẽ đường tròn nội tiếp tâm I', ['A', 'B', 'C'], 'I'],
  ];

  for (const [id, text, [A, B, C], I] of incenterCases) {
    it(`${id}: tâm nội tiếp ${I} cách đều 3 cạnh ${A}${B}${C}`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      assertFiniteScene(r.scene!);
      const pA = pxPoint(r.scene!, A);
      const pB = pxPoint(r.scene!, B);
      const pC = pxPoint(r.scene!, C);
      const pI = pxPoint(r.scene!, I);
      const d1 = pointToLineDist(pI, pA, pB);
      const d2 = pointToLineDist(pI, pB, pC);
      const d3 = pointToLineDist(pI, pC, pA);
      expect(d1 / d2).toBeCloseTo(1, 2);
      expect(d1 / d3).toBeCloseTo(1, 2);
    });
  }
});

describe('S44 — Trung trực & tâm ngoại tiếp O (OA = OB = OC) (20 cases)', () => {
  const circumCases: [string, string, [string, string, string], string][] = [
    ['S44-01', 'Cho tam giác ABC, O là tâm đường tròn ngoại tiếp tam giác ABC', ['A', 'B', 'C'], 'O'],
    ['S44-02', 'Cho tam giác ABC vuông tại A, O là tâm đường tròn ngoại tiếp tam giác ABC', ['A', 'B', 'C'], 'O'],
    ['S44-03', 'Cho tam giác ABC cân tại A, O là tâm đường tròn ngoại tiếp tam giác ABC', ['A', 'B', 'C'], 'O'],
    ['S44-04', 'Cho tam giác ABC đều, O là tâm đường tròn ngoại tiếp tam giác ABC', ['A', 'B', 'C'], 'O'],
    ['S44-05', 'Cho tam giác tù ABC tù tại A, O là tâm đường tròn ngoại tiếp tam giác ABC', ['A', 'B', 'C'], 'O'],
    ['S44-06', 'Cho tam giác ABC có AB = 5 cm, AC = 6 cm, BC = 7 cm, O là tâm đường tròn ngoại tiếp tam giác ABC', ['A', 'B', 'C'], 'O'],
    ['S44-07', 'Cho tam giác DEF, O là tâm đường tròn ngoại tiếp tam giác DEF', ['D', 'E', 'F'], 'O'],
    ['S44-08', 'Cho tam giác MNP, I là tâm đường tròn ngoại tiếp tam giác MNP', ['M', 'N', 'P'], 'I'],
    ['S44-09', 'Cho tam giác PQR, O là tâm đường tròn ngoại tiếp tam giác PQR', ['P', 'Q', 'R'], 'O'],
    ['S44-10', 'Cho tam giác ABC, vẽ đường tròn ngoại tiếp tâm O', ['A', 'B', 'C'], 'O'],
    ['S44-11', 'Cho tam giác HGK có HG = 4 cm, HK = 5 cm, O là tâm đường tròn ngoại tiếp tam giác HGK', ['H', 'G', 'K'], 'O'],
    ['S44-12', 'Cho tam giác ABC có AB = 30 mm, AC = 4 cm, BC = 0,5 dm, O là tâm đường tròn ngoại tiếp tam giác ABC', ['A', 'B', 'C'], 'O'],
  ];

  for (const [id, text, [A, B, C], O] of circumCases) {
    it(`${id}: tâm ngoại tiếp ${O} thỏa OA = OB = OC`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      assertFiniteScene(r.scene!);
      const oa = distPx(r.scene!, O, A);
      const ob = distPx(r.scene!, O, B);
      const oc = distPx(r.scene!, O, C);
      expect(oa / ob).toBeCloseTo(1, 2);
      expect(oa / oc).toBeCloseTo(1, 2);
    });
  }

  const perpBisCases: [string, string, [string, string], string][] = [
    ['S44-13', 'Cho tam giác ABC, kẻ đường trung trực của AB cắt AC tại D', ['A', 'B'], 'D'],
    ['S44-14', 'Cho tam giác ABC, kẻ đường trung trực của BC cắt AB tại E', ['B', 'C'], 'E'],
    ['S44-15', 'Cho tam giác ABC, kẻ đường trung trực của AC cắt BC tại F', ['A', 'C'], 'F'],
    ['S44-16', 'Cho tam giác ABC vuông tại A, đường trung trực của AB cắt BC tại M', ['A', 'B'], 'M'],
    ['S44-17', 'Cho tam giác DEF, đường trung trực của DE cắt DF tại K', ['D', 'E'], 'K'],
    ['S44-18', 'Cho tam giác ABC có AB = 6 cm, AC = 5 cm, đường trung trực của AB cắt AC tại D', ['A', 'B'], 'D'],
    ['S44-19', 'Cho tam giác MNP, kẻ đường trung trực của MN cắt MP tại K', ['M', 'N'], 'K'],
    ['S44-20', 'Cho tam giác ABC cân tại A, đường trung trực của AC cắt AB tại E', ['A', 'C'], 'E'],
  ];

  for (const [id, text, [A, B], D] of perpBisCases) {
    it(`${id}: điểm ${D} trên trung trực ${A}${B} thỏa DA = DB`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      assertFiniteScene(r.scene!);
      expect(distPx(r.scene!, D, A) / distPx(r.scene!, D, B)).toBeCloseTo(1, 2);
    });
  }
});

describe('S45 — Tiếp tuyến từ điểm ngoài đường tròn (MA = MB, MA ⊥ OA) (20 cases)', () => {
  const cases: [string, string, string, string, string, string][] = [
    ['S45-01', 'Cho đường tròn tâm O bán kính 3 cm, từ điểm M nằm ngoài đường tròn kẻ hai tiếp tuyến MA, MB tới đường tròn', 'O', 'M', 'A', 'B'],
    ['S45-02', 'Cho đường tròn (O; 4 cm), từ điểm M nằm ngoài (O) kẻ hai tiếp tuyến MA, MB đến đường tròn', 'O', 'M', 'A', 'B'],
    ['S45-03', 'Cho đường tròn tâm O bán kính 50 mm, từ M nằm ngoài đường tròn kẻ tiếp tuyến MA, MB với đường tròn', 'O', 'M', 'A', 'B'],
    ['S45-04', 'Cho đường tròn tâm O, từ điểm S ngoài đường tròn kẻ hai tiếp tuyến SA, SB tới đường tròn', 'O', 'S', 'A', 'B'],
    ['S45-05', 'Cho đường tròn tâm I bán kính 3 cm, từ M nằm ngoài đường tròn kẻ hai tiếp tuyến MA, MB tới đường tròn', 'I', 'M', 'A', 'B'],
    ['S45-06', 'Cho đường tròn tâm O bán kính 3 cm, điểm P nằm ngoài đường tròn, kẻ tiếp tuyến PA, PB tới (O)', 'O', 'P', 'A', 'B'],
    ['S45-07', 'Cho đường tròn (O), từ A nằm ngoài (O) kẻ hai tiếp tuyến AB, AC đến (O)', 'O', 'A', 'B', 'C'],
    ['S45-08', 'Cho đường tròn tâm O bán kính 4 cm, từ K ngoài đường tròn kẻ hai tiếp tuyến KM, KN tới đường tròn', 'O', 'K', 'M', 'N'],
    ['S45-09', 'Cho đường tròn tâm O bán kính 0,5 dm, từ M nằm ngoài đường tròn kẻ hai tiếp tuyến MA, MB của đường tròn', 'O', 'M', 'A', 'B'],
    ['S45-10', 'Cho đường tròn tâm O bán kính 3 cm, điểm M nằm ngoài (O), vẽ hai tiếp tuyến MA và MB tới (O)', 'O', 'M', 'A', 'B'],
    ['S45-11', 'Cho đường tròn tâm O, M nằm ngoài đường tròn, kẻ tiếp tuyến MA, MB với (O)', 'O', 'M', 'A', 'B'],
    ['S45-12', 'Cho đường tròn tâm O bán kính 25 mm, từ M ngoài đường tròn kẻ hai tiếp tuyến MC, MD tới (O)', 'O', 'M', 'C', 'D'],
    ['S45-13', 'Cho đường tròn (O; 3 cm), điểm E nằm ngoài (O), kẻ hai tiếp tuyến EA, EB đến (O)', 'O', 'E', 'A', 'B'],
    ['S45-14', 'Cho đường tròn tâm O bán kính 6 cm, từ M nằm ngoài đường tròn kẻ hai tiếp tuyến MP, MQ tới đường tròn', 'O', 'M', 'P', 'Q'],
    ['S45-15', 'Cho đường tròn tâm O, từ điểm D nằm ngoài đường tròn kẻ hai tiếp tuyến DE, DF tới đường tròn', 'O', 'D', 'E', 'F'],
    ['S45-16', 'Cho đường tròn tâm O bán kính 4 cm, từ M ngoài (O) kẻ hai tiếp tuyến MA, MB (A, B là các tiếp điểm)', 'O', 'M', 'A', 'B'],
    ['S45-17', 'Cho đường tròn tâm O bán kính 3 cm, từ điểm H nằm ngoài đường tròn kẻ tiếp tuyến HA, HB tới đường tròn', 'O', 'H', 'A', 'B'],
    ['S45-18', 'Cho đường tròn (O; 5 cm), từ N nằm ngoài (O) kẻ hai tiếp tuyến NA, NB đến (O)', 'O', 'N', 'A', 'B'],
    ['S45-19', 'Cho đường tròn tâm O bán kính 30 mm, từ T nằm ngoài đường tròn kẻ hai tiếp tuyến TA, TB tới (O)', 'O', 'T', 'A', 'B'],
    ['S45-20', 'Cho đường tròn tâm O, từ Q ngoài đường tròn kẻ hai tiếp tuyến QA, QB tới đường tròn', 'O', 'Q', 'A', 'B'],
  ];

  for (const [id, text, O, M, A, B] of cases) {
    it(`${id}: tiếp tuyến ${M}${A} = ${M}${B} và ${M}${A} ⊥ ${O}${A}`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      assertFiniteScene(r.scene!);
      expect(distPx(r.scene!, M, A) / distPx(r.scene!, M, B)).toBeCloseTo(1, 2);
      expect(Math.abs(dotPx(r.scene!, M, A, O, A))).toBeLessThan(1e-2);
      expect(Math.abs(dotPx(r.scene!, M, B, O, B))).toBeLessThan(1e-2);
    });
  }
});

describe('S46 — Hai đường tròn (O và O\', "O phẩy" -> O\', ngoại tiếp + nội tiếp) (20 cases)', () => {
  const cases: [string, string, string[]][] = [
    ['S46-01', 'Cho tam giác ABC, O là tâm đường tròn ngoại tiếp tam giác ABC, O phẩy là tâm đường tròn nội tiếp tam giác ABC', ['O', "O'"]],
    ['S46-02', 'Cho tam giác ABC, O là tâm đường tròn ngoại tiếp tam giác ABC, O\' là tâm đường tròn nội tiếp tam giác ABC', ['O', "O'"]],
    ['S46-03', 'Cho hai đường tròn tâm O và O phẩy cắt nhau tại A và B', ['O', "O'", 'A', 'B']],
    ['S46-04', 'Cho hai đường tròn (O) và (O\') cắt nhau tại A và B', ['O', "O'", 'A', 'B']],
    ['S46-05', 'Cho hai đường tròn (O; 4 cm) và (O\'; 3 cm) cắt nhau tại A và B', ['O', "O'", 'A', 'B']],
    ['S46-06', 'Cho hai đường tròn (O) và (O\') tiếp xúc ngoài tại A', ['O', "O'", 'A']],
    ['S46-07', 'Cho hai đường tròn (O) và (O\') tiếp xúc trong tại A', ['O', "O'", 'A']],
    ['S46-08', 'Cho hai đường tròn tâm O và tâm I cắt nhau tại M và N', ['O', 'I', 'M', 'N']],
    ['S46-09', 'Cho hai đường tròn (O; 5 cm) và (O\'; 3 cm) tiếp xúc ngoài tại T', ['O', "O'", 'T']],
    ['S46-10', 'Cho hai đường tròn (O; 5 cm) và (O\'; 2 cm) tiếp xúc trong tại T', ['O', "O'", 'T']],
    ['S46-11', 'Cho đường tròn tâm O bán kính 3 cm và đường tròn tâm O phẩy bán kính 2 cm', ['O', "O'"]],
    ['S46-12', 'Cho đường tròn tâm O bán kính 40 mm và đường tròn tâm O\' bán kính 30 mm', ['O', "O'"]],
    ['S46-13', 'Cho tam giác DEF, O là tâm đường tròn ngoại tiếp tam giác DEF, O phẩy là tâm đường tròn nội tiếp tam giác DEF', ['O', "O'"]],
    ['S46-14', 'Cho hai đường tròn (O) và (O phẩy) cắt nhau tại C và D', ['O', "O'", 'C', 'D']],
    ['S46-15', 'Cho hai đường tròn (I) và (K) cắt nhau tại A và B', ['I', 'K', 'A', 'B']],
    ['S46-16', 'Cho hai đường tròn (O; 4 cm) và (O\'; 3 cm) cắt nhau tại A và B, nối A và B', ['O', "O'", 'A', 'B']],
    ['S46-17', 'Cho hai đường tròn (O) và (O\') tiếp xúc ngoài tại M', ['O', "O'", 'M']],
    ['S46-18', 'Cho hai đường tròn (O; 6 cm) và (O\'; 2 cm) tiếp xúc trong tại K', ['O', "O'", 'K']],
    ['S46-19', 'Cho tam giác ABC vuông tại A, O là tâm đường tròn ngoại tiếp tam giác ABC, O\' là tâm đường tròn nội tiếp tam giác ABC', ['O', "O'"]],
    ['S46-20', 'Cho hai đường tròn tâm O và ô phẩy cắt nhau tại P và Q', ['O', "O'", 'P', 'Q']],
  ];

  for (const [id, text, mustPts] of cases) {
    it(`${id}: "${text}"`, () => {
      const s = applyVoiceGeometryStep([], text);
      expect(s.handled).toBe(true);
      expect(s.figures.length).toBeGreaterThanOrEqual(1);
      const allPts = new Set(
        s.figures.flatMap((f) => [...Object.keys(f.scene.pts), ...Object.values(f.scene.merged).flat()]),
      );
      for (const p of mustPts) expect(allPts.has(p)).toBe(true);
      for (const f of s.figures) assertFiniteScene(f.scene);
    });
  }
});

describe('S47 — Giao điểm phức tạp (2 đường thẳng, đường thẳng & đường tròn, song song không NaN) (20 cases)', () => {
  const interCases: [string, string, string][] = [
    ['S47-01', 'Cho hình vuông ABCD, gọi giao của BD và AC là E', 'E'],
    ['S47-02', 'Cho hình chữ nhật ABCD, BD và AC cắt nhau tại E', 'E'],
    ['S47-03', 'Cho hình bình hành ABCD, gọi O là giao điểm của AC và BD', 'O'],
    ['S47-04', 'Cho hình thoi ABCD, AC giao BD tại I', 'I'],
    ['S47-05', 'Cho tam giác ABC, M là trung điểm BC, N là trung điểm AC, gọi giao của AM và BN là G', 'G'],
    ['S47-06', 'Cho tam giác ABC, kẻ đường cao AD và BE cắt nhau tại H', 'H'],
    ['S47-07', 'Cho tam giác ABC, D là trung điểm AB, E là trung điểm AC, gọi giao của BE và CD là G', 'G'],
    ['S47-08', 'Cho hình thang ABCD, gọi O là giao điểm của AC và BD', 'O'],
    ['S47-09', 'Cho hình thang vuông ABCD vuông tại A và D, gọi giao của AC và BD là O', 'O'],
    ['S47-10', 'Cho tam giác ABC, kẻ đường cao AH, M là trung điểm AB, N là trung điểm AC, gọi giao của AH và MN là I', 'I'],
    ['S47-11', 'Cho hình chữ nhật ABCD có AB = 6 cm, BC = 4 cm, gọi giao của AC và BD là O', 'O'],
    ['S47-12', 'Cho đường tròn tâm O đường kính AB, lấy điểm C trên đường tròn, gọi M là trung điểm AC, OM cắt tiếp tuyến tại A ở D', 'M'],
    ['S47-13', 'Cho tam giác ABC, kẻ trung tuyến AM, đường thẳng qua B song song AC cắt AM tại D', 'D'],
    ['S47-14', 'Cho tam giác ABC vuông tại A, M là trung điểm BC, đường thẳng qua M song song AB cắt AC tại N', 'N'],
    ['S47-15', 'Cho tam giác ABC, đường thẳng qua A song song BC, đường thẳng qua C song song AB cắt nhau tại D', 'D'],
    ['S47-16', 'Cho hình bình hành ABCD, M là trung điểm AB, gọi giao của CM và BD là I', 'I'],
    ['S47-17', 'Cho hình vuông ABCD, M là trung điểm BC, gọi giao của AM và BD là E', 'E'],
    ['S47-18', 'Cho tam giác ABC, kẻ phân giác AD, trung tuyến BM cắt nhau tại K', 'K'],
  ];

  for (const [id, text, pt] of interCases) {
    it(`${id}: giao điểm ${pt} trong "${text}"`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      assertFiniteScene(r.scene!);
      expect(r.scene!.pts[pt]).toBeDefined();
    });
  }

  // Hai đường song song cố tình yêu cầu giao điểm → KHÔNG được sinh NaN/Infinity
  it('S47-19: 2 cạnh song song AB và CD trong hình bình hành không sinh NaN khi đòi giao điểm', () => {
    const r = parseGeometryProblem('Cho hình bình hành ABCD, gọi E là giao điểm của AB và CD');
    expect(r.scene).not.toBeNull();
    assertFiniteScene(r.scene!);
  });
  it('S47-20: 2 cạnh song song AD và BC trong hình chữ nhật không sinh NaN khi đòi giao điểm', () => {
    const r = parseGeometryProblem('Cho hình chữ nhật ABCD, gọi F là giao điểm của AD và BC');
    expect(r.scene).not.toBeNull();
    assertFiniteScene(r.scene!);
  });
});

describe('S48 — Chia đoạn thẳng theo tỉ lệ & điểm trên tia đối (20 cases)', () => {
  const ratioCases: [string, string, string, string, string, number][] = [
    ['S48-01', 'Cho tam giác ABC, lấy M trên cạnh AB sao cho AM = 2 MB', 'M', 'A', 'B', 2],
    ['S48-02', 'Cho tam giác ABC, lấy M trên cạnh AB sao cho MB = 2 MA', 'M', 'A', 'B', 0.5],
    ['S48-03', 'Cho tam giác ABC, lấy M thuộc cạnh BC sao cho MB = 3 MC', 'M', 'B', 'C', 3],
    ['S48-04', 'Cho tam giác ABC, lấy N thuộc cạnh AC sao cho NA = 2 NC', 'N', 'A', 'C', 2],
    ['S48-05', 'Cho tam giác ABC, lấy D thuộc cạnh AB sao cho AD = 1/3 AB', 'D', 'A', 'B', 0.5],
    ['S48-06', 'Cho tam giác ABC, lấy E thuộc cạnh AC sao cho AE = 2/3 AC', 'E', 'A', 'C', 2],
    ['S48-07', 'Cho tam giác ABC, lấy M trên cạnh BC sao cho BM = 1/4 BC', 'M', 'B', 'C', 1 / 3],
    ['S48-08', 'Cho hình vuông ABCD, lấy M trên cạnh AB sao cho AM = 2 MB', 'M', 'A', 'B', 2],
    ['S48-09', 'Cho hình chữ nhật ABCD, lấy N trên cạnh CD sao cho CN = 2 ND', 'N', 'C', 'D', 2],
    ['S48-10', 'Cho hình bình hành ABCD, lấy M trên cạnh AD sao cho AM = 3 MD', 'M', 'A', 'D', 3],
    ['S48-11', 'Cho tam giác DEF, lấy M thuộc cạnh DE sao cho DM = 2 ME', 'M', 'D', 'E', 2],
    ['S48-12', 'Cho tam giác ABC có AB = 6 cm, lấy M trên cạnh AB sao cho AM = 2 cm', 'M', 'A', 'B', 0.5],
    ['S48-13', 'Cho tam giác ABC có AB = 60 mm, lấy M trên cạnh AB sao cho AM = 20 mm', 'M', 'A', 'B', 0.5],
    ['S48-14', 'Cho tam giác ABC có AC = 8 cm, lấy N trên cạnh AC sao cho AN = 2 cm', 'N', 'A', 'C', 1 / 3],
  ];

  for (const [id, text, M, A, B, expectedRatio] of ratioCases) {
    it(`${id}: "${text}" thỏa dist(${M},${A})/dist(${M},${B}) = ${expectedRatio.toFixed(2)}`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      assertFiniteScene(r.scene!);
      expect(r.scene!.pts[M]).toBeDefined();
      const ma = distPx(r.scene!, M, A);
      const mb = distPx(r.scene!, M, B);
      expect(ma / mb).toBeCloseTo(expectedRatio, 1);
    });
  }

  const rayCases: [string, string, string][] = [
    ['S48-15', 'Cho tam giác ABC, trên tia đối của tia BC lấy điểm D sao cho BD = BC', 'D'],
    ['S48-16', 'Cho tam giác ABC, trên tia đối của tia AB lấy điểm D sao cho AD = AB', 'D'],
    ['S48-17', 'Cho tam giác ABC, trên tia đối của tia CA lấy điểm E sao cho CE = CA', 'E'],
    ['S48-18', 'Cho tam giác ABC có BC = 4 cm, trên tia đối của tia BC lấy điểm D sao cho BD = 30 mm', 'D'],
    ['S48-19', 'Cho tam giác ABC, lấy D thuộc tia đối của tia BA sao cho BD = 2 BA', 'D'],
    ['S48-20', 'Cho hình vuông ABCD, trên tia đối của tia AB lấy điểm E sao cho AE = AB', 'E'],
  ];

  for (const [id, text, D] of rayCases) {
    it(`${id}: điểm ${D} trên tia đối trong "${text}"`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      assertFiniteScene(r.scene!);
      expect(r.scene!.pts[D]).toBeDefined();
    });
  }
});

describe('S49 — Song song, vuông góc, hình chiếu vuông góc, đối xứng tâm & trục (20 cases)', () => {
  const cases: [string, string, string, (scene: any) => void][] = [
    ['S49-01', 'Cho tam giác ABC, H là hình chiếu vuông góc của A lên BC', 'H', (sc) => expect(Math.abs(dotPx(sc, 'A', 'H', 'B', 'C'))).toBeLessThan(1e-2)],
    ['S49-02', 'Cho tam giác ABC, K là hình chiếu của B lên AC', 'K', (sc) => expect(Math.abs(dotPx(sc, 'B', 'K', 'A', 'C'))).toBeLessThan(1e-2)],
    ['S49-03', 'Cho tam giác ABC vuông tại A, M là trung điểm BC, H là hình chiếu của M lên AB', 'H', (sc) => expect(Math.abs(dotPx(sc, 'M', 'H', 'A', 'B'))).toBeLessThan(1e-2)],
    ['S49-04', 'Cho tam giác ABC vuông tại A, kẻ đường cao AH, D là hình chiếu của H lên AB', 'D', (sc) => expect(Math.abs(dotPx(sc, 'H', 'D', 'A', 'B'))).toBeLessThan(1e-2)],
    ['S49-05', 'Cho tam giác ABC vuông tại A, kẻ đường cao AH, E là hình chiếu của H lên AC', 'E', (sc) => expect(Math.abs(dotPx(sc, 'H', 'E', 'A', 'C'))).toBeLessThan(1e-2)],
    ['S49-06', 'Cho tam giác ABC, lấy D đối xứng với A qua M với M là trung điểm BC', 'D', (sc) => expect(distPx(sc, 'D', 'M') / distPx(sc, 'A', 'M')).toBeCloseTo(1, 2)],
    ['S49-07', 'Cho tam giác ABC, M là trung điểm BC, lấy D đối xứng với A qua M', 'D', (sc) => expect(distPx(sc, 'D', 'M') / distPx(sc, 'A', 'M')).toBeCloseTo(1, 2)],
    ['S49-08', 'Cho tam giác ABC, lấy E đối xứng với B qua A', 'E', (sc) => expect(distPx(sc, 'E', 'A') / distPx(sc, 'B', 'A')).toBeCloseTo(1, 2)],
    ['S49-09', 'Cho tam giác ABC, lấy F đối xứng với C qua A', 'F', (sc) => expect(distPx(sc, 'F', 'A') / distPx(sc, 'C', 'A')).toBeCloseTo(1, 2)],
    ['S49-10', 'Cho tam giác ABC, lấy D đối xứng với A qua BC', 'D', (sc) => expect(Math.abs(dotPx(sc, 'A', 'D', 'B', 'C'))).toBeLessThan(1e-2)],
    ['S49-11', 'Cho tam giác ABC, lấy E đối xứng với B qua AC', 'E', (sc) => expect(Math.abs(dotPx(sc, 'B', 'E', 'A', 'C'))).toBeLessThan(1e-2)],
    ['S49-12', 'Cho tam giác ABC, lấy F đối xứng với C qua AB', 'F', (sc) => expect(Math.abs(dotPx(sc, 'C', 'F', 'A', 'B'))).toBeLessThan(1e-2)],
    ['S49-13', 'Cho tam giác ABC, M là trung điểm AB, đường thẳng qua M song song BC cắt AC tại N', 'N', (sc) => expect(distPx(sc, 'N', 'A') / distPx(sc, 'N', 'C')).toBeCloseTo(1, 2)],
    ['S49-14', 'Cho tam giác ABC, đường thẳng qua A vuông góc với AB cắt BC tại D', 'D', (sc) => expect(Math.abs(dotPx(sc, 'A', 'D', 'A', 'B'))).toBeLessThan(1e-2)],
    ['S49-15', 'Cho hình chữ nhật ABCD, kẻ AH vuông góc BD', 'H', (sc) => expect(Math.abs(dotPx(sc, 'A', 'H', 'B', 'D'))).toBeLessThan(1e-2)],
    ['S49-16', 'Cho hình vuông ABCD, lấy E đối xứng với A qua B', 'E', (sc) => expect(distPx(sc, 'E', 'B') / distPx(sc, 'A', 'B')).toBeCloseTo(1, 2)],
    ['S49-17', 'Cho hình bình hành ABCD, H là hình chiếu vuông góc của A lên CD', 'H', (sc) => expect(Math.abs(dotPx(sc, 'A', 'H', 'C', 'D'))).toBeLessThan(1e-2)],
    ['S49-18', 'Cho tam giác ABC, lấy M đối xứng với H qua BC với AH là đường cao', 'M', (sc) => expect(Boolean(sc.pts['M'] || Object.values(sc.merged).flat().includes('M'))).toBe(true)],
    ['S49-19', 'Cho tam giác ABC vuông tại A, M là trung điểm AB, đường thẳng qua M song song AC cắt BC tại N', 'N', (sc) => expect(distPx(sc, 'N', 'B') / distPx(sc, 'N', 'C')).toBeCloseTo(1, 2)],
    ['S49-20', 'Cho hình thoi ABCD, H là hình chiếu vuông góc của A lên BC', 'H', (sc) => expect(Math.abs(dotPx(sc, 'A', 'H', 'B', 'C'))).toBeLessThan(1e-2)],
  ];

  for (const [id, text, pt, check] of cases) {
    it(`${id}: "${text}"`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      assertFiniteScene(r.scene!);
      const hasPt = Boolean(r.scene!.pts[pt] || Object.values(r.scene!.merged).flat().includes(pt));
      expect(hasPt).toBe(true);
      check(r.scene!);
    });
  }
});

describe('S50 — Đề hình học THCS/THPT chuỗi 5–7 câu nối tiếp + đa đơn vị & sửa số đo giữa chừng (20 cases)', () => {
  const chains: [string, string[], string[], [string, string, number]?][] = [
    [
      'S50-01',
      ['Cho tam giác ABC vuông tại A có AB = 6 cm, AC = 8 cm', 'kẻ đường cao AH', 'M là trung điểm BC', 'nối A và M', 'AC bằng 60 mm'],
      ['A', 'B', 'C', 'H', 'M'],
      ['A', 'C', 6],
    ],
    [
      'S50-02',
      ['Cho tam giác ABC có AB = 5 cm, AC = 4 cm', 'D là trung điểm AB', 'E là trung điểm AC', 'nối D và E', 'AC bằng 20 mm'],
      ['A', 'B', 'C', 'D', 'E'],
      ['A', 'C', 2],
    ],
    [
      'S50-03',
      ['Cho tam giác ABC vuông tại A', 'kẻ đường cao AH', 'D là hình chiếu của H lên AB', 'E là hình chiếu của H lên AC', 'nối D và E'],
      ['A', 'B', 'C', 'H', 'D', 'E'],
    ],
    [
      'S50-04',
      ['Cho tam giác ABC cân tại A có AB = 5 cm, BC = 6 cm', 'kẻ đường cao AH', 'M là trung điểm AB', 'nối H và M', 'BC bằng 80 mm'],
      ['A', 'B', 'C', 'H', 'M'],
      ['B', 'C', 8],
    ],
    [
      'S50-05',
      ['Cho hình chữ nhật ABCD có AB = 8 cm, BC = 4 cm', 'O là giao điểm của AC và BD', 'M là trung điểm AB', 'nối O và M', 'BC bằng 30 mm'],
      ['A', 'B', 'C', 'D', 'O', 'M'],
      ['B', 'C', 3],
    ],
    [
      'S50-06',
      ['Cho hình vuông ABCD cạnh 5 cm', 'O là giao điểm của AC và BD', 'M là trung điểm BC', 'N là trung điểm CD', 'nối M và N'],
      ['A', 'B', 'C', 'D', 'O', 'M', 'N'],
    ],
    [
      'S50-07',
      ['Cho tam giác ABC có AB = 5 cm, AC = 6 cm, BC = 7 cm', 'O là tâm đường tròn ngoại tiếp tam giác ABC', 'H là trực tâm tam giác ABC', 'G là trọng tâm tam giác ABC', 'nối O và H'],
      ['A', 'B', 'C', 'O', 'H', 'G'],
    ],
    [
      'S50-08',
      ['Cho tam giác ABC', 'kẻ đường cao AH', 'M là trung điểm BC', 'kẻ đường trung trực của AB cắt AC tại D', 'vẽ đường tròn đường kính AH'],
      ['A', 'B', 'C', 'H', 'M', 'D'],
    ],
    [
      'S50-09',
      ['Cho hình bình hành ABCD có AB = 6 cm, AD = 4 cm', 'O là giao điểm của AC và BD', 'M là trung điểm AB', 'N là trung điểm CD', 'AD bằng 30 mm'],
      ['A', 'B', 'C', 'D', 'O', 'M', 'N'],
      ['A', 'D', 3],
    ],
    [
      'S50-10',
      ['Cho đường tròn tâm O bán kính 4 cm', 'M nằm ngoài đường tròn, kẻ hai tiếp tuyến MA, MB tới đường tròn', 'nối O và M', 'nối A và B', 'H là giao điểm của OM và AB'],
      ['O', 'M', 'A', 'B', 'H'],
    ],
    [
      'S50-11',
      ['Cho tam giác ABC có AB = 6 cm, AC = 4 cm', 'kẻ phân giác AD', 'M là trung điểm BC', 'nối D và M', 'AC bằng 30 mm'],
      ['A', 'B', 'C', 'D', 'M'],
      ['A', 'C', 3],
    ],
    [
      'S50-12',
      ['Cho tam giác ABC vuông tại A có AB = 30 mm, AC = 4 cm', 'kẻ đường cao AH', 'I là trung điểm AH', 'nối B và I', 'AC bằng 0,5 dm'],
      ['A', 'B', 'C', 'H', 'I'],
      ['A', 'C', 5],
    ],
    [
      'S50-13',
      ['Cho hình thang vuông ABCD vuông tại A và D có AB = 3 cm, CD = 6 cm, AD = 4 cm', 'M là trung điểm BC', 'kẻ BH vuông góc CD', 'nối A và M', 'AB bằng 40 mm'],
      ['A', 'B', 'C', 'D', 'M', 'H'],
      ['A', 'B', 4],
    ],
    [
      'S50-14',
      ['Cho tam giác DEF có DE = 5 cm, DF = 3 cm', 'kẻ đường cao DH', 'M là trung điểm EF', 'nối D và M', 'DF bằng 40 mm'],
      ['D', 'E', 'F', 'H', 'M'],
      ['D', 'F', 4],
    ],
    [
      'S50-15',
      ['Cho tam giác ABC', 'O là tâm đường tròn ngoại tiếp tam giác ABC', 'O\' là tâm đường tròn nội tiếp tam giác ABC', 'M là trung điểm BC', 'nối O và M'],
      ['A', 'B', 'C', 'O', "O'", 'M'],
    ],
    [
      'S50-16',
      ['Cho tam giác ABC có AB = 5 cm và tam giác HGK có HG = 4 cm', 'AB bằng 6 cm', 'HG bằng 30 mm', 'M là trung điểm AB', 'I là trung điểm HG'],
      ['A', 'B', 'C', 'H', 'G', 'K', 'M', 'I'],
    ],
    [
      'S50-17',
      ['Cho hình thoi ABCD cạnh 5 cm', 'O là giao điểm của AC và BD', 'M là trung điểm AB', 'N là trung điểm BC', 'nối M và N'],
      ['A', 'B', 'C', 'D', 'O', 'M', 'N'],
    ],
    [
      'S50-18',
      ['Cho tam giác ABC đều cạnh 6 cm', 'M là trung điểm BC', 'N là trung điểm CA', 'P là trung điểm AB', 'nối M và N'],
      ['A', 'B', 'C', 'M', 'N', 'P'],
    ],
    [
      'S50-19',
      ['Cho tam giác ABC có AB = 8 cm, AC = 6 cm', 'lấy D đối xứng với B qua A', 'M là trung điểm BC', 'nối D và M', 'AC bằng 40 mm'],
      ['A', 'B', 'C', 'D', 'M'],
      ['A', 'C', 4],
    ],
    [
      'S50-20',
      ['Cho tam giác ABC có AB = 5 cm, AC = 2 cm', 'kẻ đường cao AH', 'D là trung điểm AB', 'nối C và D', 'AC bằng 2 mm'],
      ['A', 'B', 'C', 'H', 'D'],
      ['A', 'C', 0.2],
    ],
  ];

  for (const [id, steps, mustPts, checkM] of chains) {
    it(`${id}: chuỗi ${steps.length} câu nối tiếp`, () => {
      let s = applyVoiceGeometryStep([], steps[0], DEFAULT_BOARD_BOUNDS);
      expect(s.handled).toBe(true);
      for (let i = 1; i < steps.length; i++) {
        s = applyVoiceGeometryStep(s.figures, steps[i], DEFAULT_BOARD_BOUNDS);
        expect(s.handled).toBe(true);
      }
      assertNonOverlappingBoxes(s.figures, DEFAULT_BOARD_BOUNDS);
      const allPts = new Set(
        s.figures.flatMap((f) => [...Object.keys(f.scene.pts), ...Object.values(f.scene.merged).flat()]),
      );
      for (const p of mustPts) expect(allPts.has(p)).toBe(true);
      if (checkM) {
        const m = findMeasure(s.figures[0].scene, checkM[0], checkM[1]);
        expect(m?.valueCm).toBeCloseTo(checkM[2], 2);
      }
      assertReadableLayout(s.figures[0].scene, {minVertDist: 4, minLabelDist: 2});
    });
  }
});
