/**
 * Bộ kiểm thử chuyên sâu HÌNH HỌC KHÔNG GIAN 3D BẰNG GIỌNG NÓI (10 bộ × 20 câu = 200 ca).
 * Bao phủ đề dài, khó, nhiều mệnh đề nối tiếp, số đo tiếng Việt, giao tuyến, thiết diện,
 * nhiễu STT tiếng Việt VÀ tiêu chí độ dễ nhìn cho học sinh (kích thước chiếu, nét đứt khuất 3D,
 * tách đỉnh không chồng chéo, vị trí nhãn rõ ràng).
 */
import {describe, expect, it} from 'vitest';
import {parseRichestGeometry, type GeoScene} from '../utils/geometryProblem';
import {layoutGeo} from '../utils/geoTools';
import {defaultLabelOffset} from '../utils/geoLabels';

type V3 = [number, number, number];
const dist3 = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const mid3 = (a: V3, b: V3): V3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
const dot3 = (u: V3, v: V3) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

interface CheckOpts {
  pts?: string[];
  aux?: [string, string][];
  lengths?: [string, string, number][];
  midpoints?: [string, string, string][];
  perps?: [[string, string], [string, string]][];
  expectHidden?: boolean;
  expectSection?: boolean;
  minMeasures?: number;
  allowMinVertDist?: number;
}

function assertReadable3D(
  input: string | string[],
  opts: CheckOpts = {},
): GeoScene {
  const combined = Array.isArray(input) ? input.join('; ') : input;
  const parsed = parseRichestGeometry([combined]);
  expect(parsed, `Không phân tích được đề 3D: "${combined}"`).not.toBeNull();
  const sc = parsed!.scene;

  expect(sc.dim, `Phải là hình không gian 3D cho: "${combined}"`).toBe(3);

  // 1. Mọi tọa độ 3D phải hữu hạn
  for (const [k, v] of Object.entries(sc.pts)) {
    expect(Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2]), `Tọa độ 3D không hữu hạn tại ${k}`).toBe(true);
  }

  // 2. Đủ các điểm yêu cầu
  for (const name of opts.pts ?? []) {
    expect(sc.pts[name], `Thiếu điểm ${name} trong: "${combined}" (có: ${Object.keys(sc.pts).join(',')})`).toBeDefined();
  }

  // 3. Kiểm tra đoạn phụ (aux hoặc edges)
  const hasSeg = (a: string, b: string) =>
    sc.edges.some(([u, v]) => (u === a && v === b) || (u === b && v === a)) ||
    sc.aux.some(([u, v]) => (u === a && v === b) || (u === b && v === a));
  for (const [a, b] of opts.aux ?? []) {
    expect(hasSeg(a, b), `Thiếu đoạn nối ${a}${b} trong: "${combined}"`).toBe(true);
  }

  // 4. Kiểm tra độ dài 3D
  for (const [a, b, expectedLen] of opts.lengths ?? []) {
    expect(sc.pts[a] && sc.pts[b], `Thiếu điểm để đo ${a}${b}`).toBeTruthy();
    expect(Math.abs(dist3(sc.pts[a], sc.pts[b]) - expectedLen), `Độ dài ${a}${b} sai trong "${combined}"`).toBeLessThan(0.15);
  }

  // 5. Kiểm tra trung điểm 3D
  for (const [m, a, b] of opts.midpoints ?? []) {
    expect(sc.pts[m] && sc.pts[a] && sc.pts[b]).toBeTruthy();
    expect(dist3(sc.pts[m], mid3(sc.pts[a], sc.pts[b])), `${m} không phải trung điểm ${a}${b}`).toBeLessThan(1e-2);
  }

  // 6. Kiểm tra vuông góc 3D
  for (const [[a, b], [c, d]] of opts.perps ?? []) {
    const u = sub3(sc.pts[b], sc.pts[a]);
    const v = sub3(sc.pts[d], sc.pts[c]);
    const denom = Math.max(1e-6, Math.hypot(...u) * Math.hypot(...v));
    expect(Math.abs(dot3(u, v)) / denom, `${a}${b} không vuông góc ${c}${d}`).toBeLessThan(0.05);
  }

  // 7. Thiết diện & số đo ghim
  if (opts.expectSection) {
    expect(sc.sections?.length ?? 0, `Thiếu thiết diện trong: "${combined}"`).toBeGreaterThan(0);
  }
  if (opts.minMeasures) {
    expect(sc.measures?.length ?? 0, `Thiếu nhãn độ dài ghim trên cạnh cho: "${combined}"`).toBeGreaterThanOrEqual(opts.minMeasures);
  }

  // 8. Tiêu chí DỄ NHÌN CHO HỌC SINH qua layoutGeo (khung hình, nét đứt khuất, không chồng đỉnh/nhãn)
  const L = layoutGeo(sc, sc.parts.length - 1, {x: 440, y: 140});
  expect(L.w, `Khung hình quá nhỏ/quá lớn (w=${L.w}) cho "${combined}"`).toBeGreaterThanOrEqual(110);
  expect(L.w, `Khung hình quá rộng (w=${L.w}) cho "${combined}"`).toBeLessThanOrEqual(980);
  expect(L.h, `Khung hình quá thấp (h=${L.h}) cho "${combined}"`).toBeGreaterThanOrEqual(100);
  expect(L.h, `Khung hình quá cao (h=${L.h}) cho "${combined}"`).toBeLessThanOrEqual(760);

  const sk = L.sketch;
  for (const p of sk.verts) {
    expect(Number.isFinite(p.x) && Number.isFinite(p.y), 'Đỉnh chiếu 2D bị NaN/Infinity').toBe(true);
  }

  // Nét khuất (đứt nét) giúp học sinh phân biệt chiều sâu 3D
  if (opts.expectHidden !== false) {
    const hasDashed = sk.edges.some((e) => e.hidden) || (sk.curves ?? []).some((c) => c.dashed);
    expect(hasDashed, `Thiếu nét đứt cạnh khuất 3D cho: "${combined}"`).toBe(true);
  }

  // Kiểm tra các đỉnh có tên không bị chồng khít nhau trên màn hình & nhãn chữ không đè nhau
  const minVertDist = opts.allowMinVertDist ?? 10;
  const labelPositions: {name: string; x: number; y: number}[] = [];
  const namedIdx: number[] = [];
  for (let i = 0; i < sk.verts.length; i++) {
    const lbl = sk.labels[i];
    if (!lbl) continue;
    namedIdx.push(i);
    const off = defaultLabelOffset(sk.verts, sk.edges, i, sk.curves ?? []);
    expect(Number.isFinite(off.x) && Number.isFinite(off.y), `Offset nhãn ${lbl} không hữu hạn`).toBe(true);
    labelPositions.push({name: lbl, x: sk.verts[i].x + off.x, y: sk.verts[i].y + off.y});
  }
  for (let i = 0; i < namedIdx.length; i++) {
    for (let j = i + 1; j < namedIdx.length; j++) {
      const a = sk.verts[namedIdx[i]];
      const b = sk.verts[namedIdx[j]];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      expect(d, `Hai đỉnh ${sk.labels[namedIdx[i]]} và ${sk.labels[namedIdx[j]]} bị chồng khít (${d.toFixed(1)}px) trong "${combined}"`).toBeGreaterThanOrEqual(minVertDist);
    }
  }
  for (let i = 0; i < labelPositions.length; i++) {
    for (let j = i + 1; j < labelPositions.length; j++) {
      const d = Math.hypot(labelPositions[i].x - labelPositions[j].x, labelPositions[i].y - labelPositions[j].y);
      expect(d, `Nhãn ${labelPositions[i].name} và ${labelPositions[j].name} đè lên nhau (${d.toFixed(1)}px)`).toBeGreaterThanOrEqual(6);
    }
  }

  return sc;
}

// ============================================================================
// TEST 1 (20 câu): HÌNH CHÓP TỨ GIÁC S.ABCD (đáy vuông, chữ nhật, thoi, bình hành, thang vuông)
// ============================================================================
describe('Test 1 — Hình chóp tứ giác S.ABCD đa dạng đáy & cạnh bên vuông góc đáy (20 câu)', () => {
  const cases: [string, string, CheckOpts][] = [
    ['1.01', 'Cho hình chóp S.ABCD có đáy ABCD là hình vuông cạnh 4 cm, SA vuông góc với đáy và SA dài 5 cm', {pts: ['S', 'A', 'B', 'C', 'D'], lengths: [['A', 'B', 4], ['S', 'A', 5]], perps: [[['S', 'A'], ['A', 'B']], [['S', 'A'], ['A', 'D']]], minMeasures: 1}],
    ['1.02', 'Cho hình chóp S.ABCD có đáy ABCD là hình vuông cạnh 3 cm, SA vuông góc với mặt phẳng đáy, gọi M là trung điểm của SB và N là trung điểm của SD, nối M và N', {pts: ['S', 'A', 'B', 'C', 'D', 'M', 'N'], midpoints: [['M', 'S', 'B'], ['N', 'S', 'D']], aux: [['M', 'N']]}],
    ['1.03', 'Cho hình chóp S.ABCD có đáy ABCD là hình chữ nhật có AB dài 6 cm, AD dài 4 cm, SA vuông góc với đáy và SA dài 5 cm', {pts: ['S', 'A', 'B', 'C', 'D'], lengths: [['A', 'B', 6], ['A', 'D', 4], ['S', 'A', 5]], minMeasures: 3}],
    ['1.04', 'Cho hình chóp S.ABCD có đáy ABCD là hình chữ nhật, SA vuông góc với đáy, gọi O là giao điểm của AC và BD, kẻ đường cao AH của tam giác SAB', {pts: ['S', 'A', 'B', 'C', 'D', 'O', 'H'], midpoints: [['O', 'A', 'C']], aux: [['A', 'H']]}],
    ['1.05', 'Cho hình chóp S.ABCD có đáy là hình bình hành tâm O, SA vuông góc với đáy, gọi M là trung điểm SC, nối O và M', {pts: ['S', 'A', 'B', 'C', 'D', 'O', 'M'], midpoints: [['M', 'S', 'C']], aux: [['O', 'M']]}],
    ['1.06', 'Cho hình chóp S.ABCD có đáy ABCD là hình thoi tâm O, SA vuông góc với đáy, gọi E là trung điểm của SA và F là trung điểm của BC, nối E và F', {pts: ['S', 'A', 'B', 'C', 'D', 'O', 'E', 'F'], midpoints: [['E', 'S', 'A'], ['F', 'B', 'C']], aux: [['E', 'F']]}],
    ['1.07', 'Cho hình chóp S.ABCD có đáy ABCD là hình thang vuông tại A và D, SA vuông góc với đáy, gọi M là trung điểm của SC, nối A và M', {pts: ['S', 'A', 'B', 'C', 'D', 'M'], midpoints: [['M', 'S', 'C']], aux: [['A', 'M']]}],
    ['1.08', 'Cho hình chóp S.ABCD có đáy ABCD là hình vuông cạnh a, SA vuông góc với đáy và SA = a√2, gọi H là hình chiếu của A lên SB, K là hình chiếu của A lên SD', {pts: ['S', 'A', 'B', 'C', 'D', 'H', 'K'], aux: [['A', 'H'], ['A', 'K']]}],
    ['1.09', 'Cho hình chóp S.ABCD có đáy là hình vuông tâm O, SA vuông góc với đáy, gọi I là trung điểm của SC, nối I và O, nối I và A', {pts: ['S', 'A', 'B', 'C', 'D', 'O', 'I'], midpoints: [['I', 'S', 'C']], aux: [['I', 'O'], ['I', 'A']]}],
    ['1.10', 'Cho hình chóp S.ABCD có đáy là hình chữ nhật tâm O có AB dài 5 cm, BC dài 3 cm, SA vuông góc với đáy, SA dài 4 cm, gọi M là trung điểm CD', {pts: ['S', 'A', 'B', 'C', 'D', 'O', 'M'], midpoints: [['M', 'C', 'D']]}],
    ['1.11', 'Cho hình chóp S.ABCD có đáy là hình vuông, SB vuông góc với đáy, gọi M là trung điểm của SA và N là trung điểm của SC, nối M và N', {pts: ['S', 'A', 'B', 'C', 'D', 'M', 'N'], perps: [[['S', 'B'], ['B', 'A']]], midpoints: [['M', 'S', 'A'], ['N', 'S', 'C']], aux: [['M', 'N']]}],
    ['1.12', 'Cho hình chóp S.ABCD có đáy là hình vuông, SD vuông góc với đáy, gọi P là trung điểm của SA, Q là trung điểm của BC, nối P và Q', {pts: ['S', 'A', 'B', 'C', 'D', 'P', 'Q'], perps: [[['S', 'D'], ['D', 'A']]], midpoints: [['P', 'S', 'A'], ['Q', 'B', 'C']], aux: [['P', 'Q']]}],
    ['1.13', 'Cho hình chóp S.ABCD có đáy là hình bình hành, gọi M là trung điểm SA, N là trung điểm SB, P là trung điểm SC, nối M và N, nối N và P', {pts: ['S', 'A', 'B', 'C', 'D', 'M', 'N', 'P'], midpoints: [['M', 'S', 'A'], ['N', 'S', 'B'], ['P', 'S', 'C']], aux: [['M', 'N'], ['N', 'P']]}],
    ['1.14', 'Cho hình chóp S.ABCD có đáy ABCD là hình vuông cạnh 4 cm, SA vuông góc với đáy, SA dài 6 cm, gọi G là trọng tâm tam giác SAB, nối G và C', {pts: ['S', 'A', 'B', 'C', 'D', 'G'], aux: [['G', 'C']]}],
    ['1.15', 'Cho hình chóp S.ABCD có đáy ABCD là hình thang có đáy lớn AB, SA vuông góc với đáy, gọi M là trung điểm của SB, nối M và D', {pts: ['S', 'A', 'B', 'C', 'D', 'M'], midpoints: [['M', 'S', 'B']], aux: [['M', 'D']]}],
    ['1.16', 'Cho hình chóp S.ABCD có đáy là hình chữ nhật, SA vuông góc với đáy, gọi H là hình chiếu vuông góc của A lên SC, nối B và H, nối D và H', {pts: ['S', 'A', 'B', 'C', 'D', 'H'], aux: [['A', 'H'], ['B', 'H'], ['D', 'H']]}],
    ['1.17', 'Cho hình chóp S.ABCD có đáy là hình vuông cạnh ba xăng ti mét, SA vuông góc với đáy và SA dài bốn xăng ti mét, gọi M là trung điểm của AD, nối S và M', {pts: ['S', 'A', 'B', 'C', 'D', 'M'], lengths: [['A', 'B', 3], ['S', 'A', 4]], midpoints: [['M', 'A', 'D']], aux: [['S', 'M']]}],
    ['1.18', 'Cho hình chóp S.ABCD có đáy là hình thoi, SA vuông góc với đáy, gọi M là trung điểm của AB, N là trung điểm của AD, nối M và N, nối S và M', {pts: ['S', 'A', 'B', 'C', 'D', 'M', 'N'], midpoints: [['M', 'A', 'B'], ['N', 'A', 'D']], aux: [['M', 'N'], ['S', 'M']]}],
    ['1.19', 'Cho hình chóp S.ABCD có đáy ABCD là hình vuông, SA vuông góc với đáy, lấy điểm M thuộc cạnh SB sao cho SM = 2 MB, nối A và M, nối C và M', {pts: ['S', 'A', 'B', 'C', 'D', 'M'], aux: [['A', 'M'], ['C', 'M']]}],
    ['1.20', 'Cho hình chóp S.ABCD có đáy là hình vuông cạnh 4 cm, SA vuông góc với đáy, SA dài 4 cm, gọi O là giao điểm của AC và BD, H là hình chiếu của A lên SO', {pts: ['S', 'A', 'B', 'C', 'D', 'O', 'H'], aux: [['A', 'H']]}],
  ];
  for (const [id, text, opts] of cases) {
    it(`${id}: ${text.slice(0, 65)}`, () => { assertReadable3D(text, opts); });
  }
});

// ============================================================================
// TEST 2 (20 câu): HÌNH CHÓP ĐỀU S.ABCD & S.ABC (tâm đáy O, đường cao SO, trung điểm, góc)
// ============================================================================
describe('Test 2 — Hình chóp đều S.ABCD và S.ABC (20 câu)', () => {
  const cases: [string, string, CheckOpts][] = [
    ['2.01', 'Cho hình chóp đều S.ABCD có đáy là hình vuông cạnh 4 cm, gọi O là tâm của đáy, nối S và O', {pts: ['S', 'A', 'B', 'C', 'D', 'O'], aux: [['S', 'O']]}],
    ['2.02', 'Cho hình chóp tứ giác đều S.ABCD có cạnh đáy bằng 4 cm, cạnh bên bằng 5 cm, gọi O là giao điểm của AC và BD, nối S và O', {pts: ['S', 'A', 'B', 'C', 'D', 'O'], aux: [['S', 'O']]}],
    ['2.03', 'Cho hình chóp đều S.ABCD tâm đáy O, gọi M là trung điểm của CD, nối O và M, nối S và M', {pts: ['S', 'A', 'B', 'C', 'D', 'O', 'M'], midpoints: [['M', 'C', 'D']], aux: [['O', 'M'], ['S', 'M']]}],
    ['2.04', 'Cho hình chóp đều S.ABCD có O là giao điểm của AC và BD, gọi I là trung điểm của AB, kẻ OH vuông góc với SI tại H', {pts: ['S', 'A', 'B', 'C', 'D', 'O', 'I', 'H'], midpoints: [['I', 'A', 'B']]}],
    ['2.05', 'Cho hình chóp tam giác đều S.ABC có cạnh đáy bằng 4 cm, gọi G là trọng tâm tam giác ABC, nối S và G', {pts: ['S', 'A', 'B', 'C', 'G'], aux: [['S', 'G']]}],
    ['2.06', 'Cho hình chóp tam giác đều S.ABC, gọi M là trung điểm của BC, gọi G là trọng tâm tam giác ABC, nối S và M, nối A và M', {pts: ['S', 'A', 'B', 'C', 'M', 'G'], midpoints: [['M', 'B', 'C']], aux: [['S', 'M'], ['A', 'M']]}],
    ['2.07', 'Cho hình chóp đều S.ABCD, gọi M là trung điểm của SA, N là trung điểm của SB, P là trung điểm của SC, Q là trung điểm của SD, nối M và N, nối P và Q', {pts: ['S', 'A', 'B', 'C', 'D', 'M', 'N', 'P', 'Q'], midpoints: [['M', 'S', 'A'], ['N', 'S', 'B'], ['P', 'S', 'C'], ['Q', 'S', 'D']], aux: [['M', 'N'], ['P', 'Q']]}],
    ['2.08', 'Cho hình chóp đều S.ABCD có cạnh đáy bằng 6 cm, gọi O là giao điểm của AC và BD, gọi E là trung điểm của SO, nối A và E, nối C và E', {pts: ['S', 'A', 'B', 'C', 'D', 'O', 'E'], midpoints: [['E', 'S', 'O']], aux: [['A', 'E'], ['C', 'E']]}],
    ['2.09', 'Cho hình chóp tam giác đều S.ABC có cạnh đáy ba xăng ti mét, gọi M là trung điểm SA, N là trung điểm SB, nối M và N', {pts: ['S', 'A', 'B', 'C', 'M', 'N'], midpoints: [['M', 'S', 'A'], ['N', 'S', 'B']], aux: [['M', 'N']]}],
    ['2.10', 'Cho hình chóp đều S.ABCD có cạnh đáy bằng a, cạnh bên bằng a√2, gọi M là trung điểm của BC, nối S và M', {pts: ['S', 'A', 'B', 'C', 'D', 'M'], midpoints: [['M', 'B', 'C']], aux: [['S', 'M']]}],
    ['2.11', 'Cho hình chóp đều S.ABCD có O là giao điểm của AC và BD, gọi K là trung điểm của SC, nối O và K', {pts: ['S', 'A', 'B', 'C', 'D', 'O', 'K'], midpoints: [['K', 'S', 'C']], aux: [['O', 'K']]}],
    ['2.12', 'Cho hình chóp tam giác đều S.ABC, gọi H là trung điểm của AC, K là trung điểm của AB, nối H và K, nối S và H', {pts: ['S', 'A', 'B', 'C', 'H', 'K'], midpoints: [['H', 'A', 'C'], ['K', 'A', 'B']], aux: [['H', 'K'], ['S', 'H']]}],
    ['2.13', 'Cho hình chóp đều S.ABCD, gọi M là trung điểm của AD, N là trung điểm của BC, nối M và N, nối S và M, nối S và N', {pts: ['S', 'A', 'B', 'C', 'D', 'M', 'N'], midpoints: [['M', 'A', 'D'], ['N', 'B', 'C']], aux: [['M', 'N'], ['S', 'M'], ['S', 'N']]}],
    ['2.14', 'Cho hình chóp đều S.ABCD có tâm đáy O, lấy điểm M trên cạnh SC sao cho SM = 2 MC, nối O và M', {pts: ['S', 'A', 'B', 'C', 'D', 'O', 'M'], aux: [['O', 'M']]}],
    ['2.15', 'Cho hình chóp tam giác đều S.ABC, gọi G là trọng tâm tam giác ABC, gọi E là trung điểm của SG, nối A và E', {pts: ['S', 'A', 'B', 'C', 'G', 'E'], midpoints: [['E', 'S', 'G']], aux: [['A', 'E']]}],
    ['2.16', 'Cho hình chóp đều S.ABCD có cạnh đáy 5 cm, gọi O là giao điểm của AC và BD, H là hình chiếu của O lên SB', {pts: ['S', 'A', 'B', 'C', 'D', 'O', 'H'], aux: [['O', 'H']]}],
    ['2.17', 'Cho hình chóp tam giác đều S.ABC có cạnh đáy bằng 4 cm, gọi D là trung điểm của BC, H là hình chiếu của A lên SD', {pts: ['S', 'A', 'B', 'C', 'D', 'H'], midpoints: [['D', 'B', 'C']], aux: [['A', 'H']]}],
    ['2.18', 'Cho hình chóp đều S.ABCD, gọi G là trọng tâm tam giác SCD, nối A và G', {pts: ['S', 'A', 'B', 'C', 'D', 'G'], aux: [['A', 'G']]}],
    ['2.19', 'Cho hình chóp tam giác đều S.ABC, gọi I là trọng tâm tam giác SBC, nối A và I', {pts: ['S', 'A', 'B', 'C', 'I'], aux: [['A', 'I']]}],
    ['2.20', 'Cho hình chóp đều S.ABCD có cạnh đáy bốn xăng ti mét, gọi O là giao điểm của AC và BD, M là trung điểm của CD, nối S và O, nối O và M, nối S và M', {pts: ['S', 'A', 'B', 'C', 'D', 'O', 'M'], midpoints: [['M', 'C', 'D']], aux: [['S', 'O'], ['O', 'M'], ['S', 'M']]}],
  ];
  for (const [id, text, opts] of cases) {
    it(`${id}: ${text.slice(0, 65)}`, () => { assertReadable3D(text, opts); });
  }
});

// ============================================================================
// TEST 3 (20 câu): TỨ DIỆN S.ABC / ABCD (thường, đều, vuông đôi một, trọng tâm, tỉ lệ)
// ============================================================================
describe('Test 3 — Tứ diện S.ABC và ABCD (thường, đều, vuông) (20 câu)', () => {
  const cases: [string, string, CheckOpts][] = [
    ['3.01', 'Cho tứ diện S.ABC có SA vuông góc với đáy ABC, tam giác ABC vuông tại B, gọi H là hình chiếu của A lên SB', {pts: ['S', 'A', 'B', 'C', 'H'], aux: [['A', 'H']]}],
    ['3.02', 'Cho tứ diện đều ABCD có cạnh bằng 4 cm, gọi M là trung điểm của CD, nối A và M, nối B và M', {pts: ['A', 'B', 'C', 'D', 'M'], midpoints: [['M', 'C', 'D']], aux: [['A', 'M'], ['B', 'M']]}],
    ['3.03', 'Cho tứ diện ABCD, gọi M là trung điểm của AB, N là trung điểm của CD, nối M và N', {pts: ['A', 'B', 'C', 'D', 'M', 'N'], midpoints: [['M', 'A', 'B'], ['N', 'C', 'D']], aux: [['M', 'N']]}],
    ['3.04', 'Cho tứ diện ABCD, gọi G là trọng tâm tam giác BCD, nối A và G', {pts: ['A', 'B', 'C', 'D', 'G'], aux: [['A', 'G']]}],
    ['3.05', 'Cho tứ diện ABCD, gọi M là trung điểm của AC, N là trung điểm của BD, gọi I là trung điểm của MN, nối M và N', {pts: ['A', 'B', 'C', 'D', 'M', 'N', 'I'], midpoints: [['M', 'A', 'C'], ['N', 'B', 'D'], ['I', 'M', 'N']], aux: [['M', 'N']]}],
    ['3.06', 'Cho tứ diện S.ABC có đáy ABC là tam giác vuông cân tại A, SA vuông góc với đáy, SA dài 4 cm, AB dài 3 cm', {pts: ['S', 'A', 'B', 'C'], lengths: [['S', 'A', 4], ['A', 'B', 3]], perps: [[['S', 'A'], ['A', 'B']], [['S', 'A'], ['A', 'C']]]}],
    ['3.07', 'Cho tứ diện S.ABC có SA vuông góc với đáy, tam giác ABC đều cạnh 4 cm, SA dài 5 cm, gọi M là trung điểm BC, nối S và M, nối A và M', {pts: ['S', 'A', 'B', 'C', 'M'], midpoints: [['M', 'B', 'C']], aux: [['S', 'M'], ['A', 'M']]}],
    ['3.08', 'Cho tứ diện ABCD, gọi P là trung điểm AB, Q là trung điểm BC, R là trung điểm CD, S là trung điểm DA, nối P và Q, nối Q và R', {pts: ['A', 'B', 'C', 'D', 'P', 'Q', 'R', 'S'], midpoints: [['P', 'A', 'B'], ['Q', 'B', 'C'], ['R', 'C', 'D'], ['S', 'D', 'A']], aux: [['P', 'Q'], ['Q', 'R']]}],
    ['3.09', 'Cho tứ diện S.ABC có SA, SB, SC đôi một vuông góc, SA dài 3 cm, SB dài 4 cm, SC dài 5 cm', {pts: ['S', 'A', 'B', 'C'], lengths: [['S', 'A', 3], ['S', 'B', 4], ['S', 'C', 5]], perps: [[['S', 'A'], ['S', 'B']], [['S', 'B'], ['S', 'C']], [['S', 'C'], ['S', 'A']]]}],
    ['3.10', 'Cho tứ diện ABCD có AB, AC, AD đôi một vuông góc, AB dài 3 cm, AC dài 4 cm, AD dài 6 cm, gọi M là trung điểm BC, nối A và M, nối D và M', {pts: ['A', 'B', 'C', 'D', 'M'], midpoints: [['M', 'B', 'C']], aux: [['A', 'M'], ['D', 'M']]}],
    ['3.11', 'Cho tứ diện S.ABC, lấy điểm M thuộc cạnh SA sao cho SM = 2 MA, lấy điểm N là trung điểm của BC, nối M và N', {pts: ['S', 'A', 'B', 'C', 'M', 'N'], midpoints: [['N', 'B', 'C']], aux: [['M', 'N']]}],
    ['3.12', 'Cho tứ diện S.ABC có SA vuông góc với đáy, gọi H là hình chiếu của A lên BC, gọi K là hình chiếu của A lên SH', {pts: ['S', 'A', 'B', 'C', 'H', 'K'], aux: [['A', 'H'], ['A', 'K']]}],
    ['3.13', 'Cho tứ diện đều ABCD cạnh a, gọi G là trọng tâm tam giác BCD, gọi M là trung điểm của AG, nối B và M', {pts: ['A', 'B', 'C', 'D', 'G', 'M'], midpoints: [['M', 'A', 'G']], aux: [['B', 'M']]}],
    ['3.14', 'Cho tứ diện S.ABC có tam giác ABC vuông tại C, SA vuông góc với đáy, gọi H là hình chiếu của A lên SC, nối B và H', {pts: ['S', 'A', 'B', 'C', 'H'], aux: [['A', 'H'], ['B', 'H']]}],
    ['3.15', 'Cho tứ diện ABCD, gọi E là trung điểm của AB, F là trung điểm của AC, G là trung điểm của AD, nối E và F, nối F và G, nối E và G', {pts: ['A', 'B', 'C', 'D', 'E', 'F', 'G'], midpoints: [['E', 'A', 'B'], ['F', 'A', 'C'], ['G', 'A', 'D']], aux: [['E', 'F'], ['F', 'G'], ['E', 'G']]}],
    ['3.16', 'Cho tứ diện S.ABC có đáy ABC là tam giác vuông tại A có AB dài 3 cm, AC dài 4 cm, SA vuông góc với đáy và SA dài 5 cm', {pts: ['S', 'A', 'B', 'C'], lengths: [['A', 'B', 3], ['A', 'C', 4], ['S', 'A', 5]], minMeasures: 3}],
    ['3.17', 'Cho tứ diện S.ABC, gọi G1 là trọng tâm tam giác SAB, G2 là trọng tâm tam giác SBC, nối G1 và G2', {pts: ['S', 'A', 'B', 'C']}],
    ['3.18', 'Cho tứ diện ABCD, gọi M là trung điểm của AD, N là trung điểm của BC, gọi K là trung điểm của AC, nối M và K, nối N và K', {pts: ['A', 'B', 'C', 'D', 'M', 'N', 'K'], midpoints: [['M', 'A', 'D'], ['N', 'B', 'C'], ['K', 'A', 'C']], aux: [['M', 'K'], ['N', 'K']]}],
    ['3.19', 'Cho tứ diện S.ABC có SA vuông góc với đáy, SB dài 5 cm, AB dài 3 cm, gọi M là trung điểm của SB, nối A và M, nối C và M', {pts: ['S', 'A', 'B', 'C', 'M'], midpoints: [['M', 'S', 'B']], aux: [['A', 'M'], ['C', 'M']]}],
    ['3.20', 'Cho tứ diện đều ABCD cạnh năm xăng ti mét, gọi M là trung điểm AB, N là trung điểm CD, nối M và N, nối A và N', {pts: ['A', 'B', 'C', 'D', 'M', 'N'], midpoints: [['M', 'A', 'B'], ['N', 'C', 'D']], aux: [['M', 'N'], ['A', 'N']]}],
  ];
  for (const [id, text, opts] of cases) {
    it(`${id}: ${text.slice(0, 65)}`, () => { assertReadable3D(text, opts); });
  }
});

// ============================================================================
// TEST 4 (20 câu): HÌNH LẬP PHƯƠNG ABCD.A'B'C'D' (đọc dấu phẩy bằng lời, đường chéo, tâm, trung điểm)
// ============================================================================
describe("Test 4 — Hình lập phương ABCD.A'B'C'D' & biến thể đọc lời nói (20 câu)", () => {
  const cases: [string, string, CheckOpts][] = [
    ['4.01', "Cho hình lập phương ABCD.A'B'C'D' cạnh 4 cm", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'"]}],
    ['4.02', "Cho hình lập phương ABCD.A'B'C'D', nối A và C', nối B và D'", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'"], aux: [['A', "C'"], ['B', "D'"]]}],
    ['4.03', "Cho hình lập phương ABCD.A'B'C'D', gọi O là giao điểm của AC và BD, nối O và A', nối O và C'", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'O'], aux: [['O', "A'"], ['O', "C'"]]}],
    ['4.04', "Cho hình lập phương ABCD.A'B'C'D', gọi M là trung điểm của AB, N là trung điểm của BC, nối M và N, nối M và B'", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'M', 'N'], midpoints: [['M', 'A', 'B'], ['N', 'B', 'C']], aux: [['M', 'N'], ['M', "B'"]]}],
    ['4.05', "Cho hình lập phương ABCD.A'B'C'D', gọi I là trung điểm của AA', J là trung điểm của CC', nối I và J", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'I', 'J'], midpoints: [['I', 'A', "A'"], ['J', 'C', "C'"]], aux: [['I', 'J']]}],
    ['4.06', "Cho hình lập phương ABCD.A'B'C'D' cạnh a, gọi M là trung điểm của A'B', N là trung điểm của B'C', nối M và N", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'M', 'N'], midpoints: [['M', "A'", "B'"], ['N', "B'", "C'"]], aux: [['M', 'N']]}],
    ['4.07', "Cho hình lập phương ABCD.A'B'C'D', gọi O là giao điểm của AC và BD, gọi O' là giao điểm của A'C' và B'D', nối O và O'", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'O', "O'"], aux: [['O', "O'"]]}],
    ['4.08', "Cho hình lập phương ABCD.A'B'C'D', nối A' và B, nối B và C', nối A' và C'", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'"], aux: [["A'", 'B'], ['B', "C'"], ["A'", "C'"]]}],
    ['4.09', "Cho hình lập phương ABCD.A'B'C'D', gọi G là trọng tâm tam giác A'BD, nối C' và G", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'G'], aux: [["C'", 'G']]}],
    ['4.10', "Cho hình lập phương ABCD.A'B'C'D', gọi M là trung điểm của CD, N là trung điểm của DD', nối M và N, nối A và M", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'M', 'N'], midpoints: [['M', 'C', 'D'], ['N', 'D', "D'"]], aux: [['M', 'N'], ['A', 'M']]}],
    ['4.11', "Cho hình lập phương ABCD.A'B'C'D' cạnh 5 cm, gọi H là hình chiếu của A lên A'B", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'H'], aux: [['A', 'H']]}],
    ['4.12', "Cho hình lập phương ABCD.A'B'C'D', gọi M là trung điểm của AD, N là trung điểm của A'B', nối M và N", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'M', 'N'], midpoints: [['M', 'A', 'D'], ['N', "A'", "B'"]], aux: [['M', 'N']]}],
    ['4.13', "Cho hình lập phương ABCD.A'B'C'D', gọi E là giao điểm của A'C và AC'", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'E']}],
    ['4.14', "Cho hình lập phương ABCD.A'B'C'D' cạnh ba xăng ti mét, gọi M là trung điểm của BB', nối A và M, nối C và M", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'M'], midpoints: [['M', 'B', "B'"]], aux: [['A', 'M'], ['C', 'M']]}],
    ['4.15', "Cho hình lập phương ABCD.A'B'C'D', gọi P là trung điểm của BC, Q là trung điểm của CD, nối P và Q, nối A' và P", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'P', 'Q'], midpoints: [['P', 'B', 'C'], ['Q', 'C', 'D']], aux: [['P', 'Q'], ["A'", 'P']]}],
    ['4.16', "Cho hình lập phương ABCD.A'B'C'D', lấy điểm M trên cạnh AB sao cho AM = 2 MB, nối C' và M", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'M'], aux: [["C'", 'M']]}],
    ['4.17', "Cho hình lập phương ABCD.A'B'C'D', gọi M là trung điểm của C'D', nối A và M, nối B và M", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'M'], midpoints: [['M', "C'", "D'"]], aux: [['A', 'M'], ['B', 'M']]}],
    ['4.18', "Cho hình lập phương ABCD.A'B'C'D', gọi K là trung điểm của A'D', nối B và K, nối C và K", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'K'], midpoints: [['K', "A'", "D'"]], aux: [['B', 'K'], ['C', 'K']]}],
    ['4.19', "Cho hình lập phương ABCD.A phẩy B phẩy C phẩy D phẩy, gọi M là trung điểm của AB, nối M và C phẩy", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'M'], midpoints: [['M', 'A', 'B']], aux: [['M', "C'"]]}],
    ['4.20', "Cho hình lập phương MNPQ.M'N'P'Q' cạnh 4 cm, gọi I là trung điểm của MN, nối I và P'", {pts: ['M', 'N', 'P', 'Q', "M'", "N'", "P'", "Q'", 'I'], midpoints: [['I', 'M', 'N']], aux: [['I', "P'"]]}],
  ];
  for (const [id, text, opts] of cases) {
    it(`${id}: ${text.slice(0, 65)}`, () => { assertReadable3D(text, opts); });
  }
});

// ============================================================================
// TEST 5 (20 câu): HÌNH HỘP CHỮ NHẬT & HÌNH HỘP ABCD.A'B'C'D' (3 kích thước, đường chéo, tâm mặt)
// ============================================================================
describe("Test 5 — Hình hộp chữ nhật & Hình hộp ABCD.A'B'C'D' (20 câu)", () => {
  const cases: [string, string, CheckOpts][] = [
    ['5.01', "Cho hình hộp chữ nhật ABCD.A'B'C'D' có AB dài 6 cm, AD dài 4 cm, AA' dài 5 cm", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'"], lengths: [['A', 'B', 6], ['A', 'D', 4], ['A', "A'", 5]], minMeasures: 3}],
    ['5.02', "Cho hình hộp chữ nhật ABCD.A'B'C'D' có AB dài 4 cm, AD dài 3 cm, AA' dài 5 cm, nối A và C'", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'"], aux: [['A', "C'"]]}],
    ['5.03', "Cho hình hộp chữ nhật ABCD.A'B'C'D', gọi O là giao điểm của AC và BD, nối O và A', nối O và B'", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'O'], aux: [['O', "A'"], ['O', "B'"]]}],
    ['5.04', "Cho hình hộp chữ nhật ABCD.A'B'C'D', gọi M là trung điểm của BB', N là trung điểm của DD', nối M và N", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'M', 'N'], midpoints: [['M', 'B', "B'"], ['N', 'D', "D'"]], aux: [['M', 'N']]}],
    ['5.05', "Cho hình hộp chữ nhật ABCD.A'B'C'D' có AB = 5 cm, BC = 3 cm, CC' = 4 cm, gọi M là trung điểm của CD, nối A' và M", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'M'], midpoints: [['M', 'C', 'D']], aux: [["A'", 'M']]}],
    ['5.06', "Cho hình hộp ABCD.A'B'C'D', gọi M là trung điểm của AB, N là trung điểm của C'D', nối M và N", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'M', 'N'], midpoints: [['M', 'A', 'B'], ['N', "C'", "D'"]], aux: [['M', 'N']]}],
    ['5.07', "Cho hình hộp chữ nhật ABCD.A'B'C'D', gọi I là trung điểm của A'B', J là trung điểm của CD, nối I và J", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'I', 'J'], midpoints: [['I', "A'", "B'"], ['J', 'C', 'D']], aux: [['I', 'J']]}],
    ['5.08', "Cho hình hộp chữ nhật ABCD.A'B'C'D' có AB dài 6 cm, AD dài 3 cm, AA' dài 4 cm, gọi H là hình chiếu của A lên BD", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'H'], aux: [['A', 'H']]}],
    ['5.09', "Cho hình hộp chữ nhật ABCD.A'B'C'D', nối B và D, nối B' và D', nối B và D'", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'"], aux: [['B', 'D'], ["B'", "D'"], ['B', "D'"]]}],
    ['5.10', "Cho hình hộp chữ nhật ABCD.A'B'C'D', gọi E là trung điểm của AD, F là trung điểm của BC, nối E và F, nối E và C'", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'E', 'F'], midpoints: [['E', 'A', 'D'], ['F', 'B', 'C']], aux: [['E', 'F'], ['E', "C'"]]}],
    ['5.11', "Cho hình hộp chữ nhật ABCD.A'B'C'D', gọi O là giao điểm của A'C' và B'D', nối A và O, nối B và O", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'O'], aux: [['A', 'O'], ['B', 'O']]}],
    ['5.12', "Cho hình hộp ABCD.A'B'C'D', gọi G là trọng tâm tam giác BDA', nối C' và G", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'G'], aux: [["C'", 'G']]}],
    ['5.13', "Cho hình hộp chữ nhật ABCD.A'B'C'D' có AB dài bốn cm, AD dài ba cm, AA' dài năm cm", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'"], lengths: [['A', 'B', 4], ['A', 'D', 3], ['A', "A'", 5]]}],
    ['5.14', "Cho hình hộp chữ nhật ABCD.A'B'C'D', gọi M là trung điểm của A'D', N là trung điểm của B'C', nối M và N, nối A và M", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'M', 'N'], midpoints: [['M', "A'", "D'"], ['N', "B'", "C'"]], aux: [['M', 'N'], ['A', 'M']]}],
    ['5.15', "Cho hình hộp chữ nhật ABCD.A'B'C'D', gọi K là giao điểm của AC' và BD'", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'K']}],
    ['5.16', "Cho hình hộp chữ nhật ABCD.A'B'C'D', lấy điểm M trên cạnh AA' sao cho AM = 2 MA', nối M và C", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'M'], aux: [['M', 'C']]}],
    ['5.17', "Cho hình hộp chữ nhật ABCD.A'B'C'D', gọi P là trung điểm của AB, Q là trung điểm của CC', nối P và Q", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'P', 'Q'], midpoints: [['P', 'A', 'B'], ['Q', 'C', "C'"]], aux: [['P', 'Q']]}],
    ['5.18', "Cho hình hộp chữ nhật ABCD.A'B'C'D', gọi H là hình chiếu của A' lên BD, nối A và H", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'H'], aux: [["A'", 'H'], ['A', 'H']]}],
    ['5.19', "Cho hình hộp chữ nhật ABCD.A'B'C'D' có AB = a, AD = 2a, AA' = 3a, gọi M là trung điểm của B'C'", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'M'], midpoints: [['M', "B'", "C'"]]}],
    ['5.20', "Cho hình hộp chữ nhật ABCD.A'B'C'D', gọi M là trung điểm của BC, N là trung điểm của C'D', nối M và N, nối A' và M", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'M', 'N'], midpoints: [['M', 'B', 'C'], ['N', "C'", "D'"]], aux: [['M', 'N'], ["A'", 'M']]}],
  ];
  for (const [id, text, opts] of cases) {
    it(`${id}: ${text.slice(0, 65)}`, () => { assertReadable3D(text, opts); });
  }
});

// ============================================================================
// TEST 6 (20 câu): HÌNH LĂNG TRỤ ĐỨNG & LĂNG TRỤ ĐỀU ABC.A'B'C' / ABCD.A'B'C'D'
// ============================================================================
describe("Test 6 — Hình lăng trụ đứng & lăng trụ đều ABC.A'B'C' (20 câu)", () => {
  const cases: [string, string, CheckOpts][] = [
    ['6.01', "Cho hình lăng trụ đứng ABC.A'B'C' có đáy ABC là tam giác vuông tại A, AB dài 3 cm, AC dài 4 cm, AA' dài 5 cm", {pts: ['A', 'B', 'C', "A'", "B'", "C'"], lengths: [['A', 'B', 3], ['A', 'C', 4], ['A', "A'", 5]], minMeasures: 3}],
    ['6.02', "Cho hình lăng trụ tam giác đều ABC.A'B'C' có cạnh đáy bằng 4 cm, chiều cao bằng 5 cm", {pts: ['A', 'B', 'C', "A'", "B'", "C'"]}],
    ['6.03', "Cho hình lăng trụ đứng ABC.A'B'C', gọi M là trung điểm của BC, nối A và M, nối A' và M", {pts: ['A', 'B', 'C', "A'", "B'", "C'", 'M'], midpoints: [['M', 'B', 'C']], aux: [['A', 'M'], ["A'", 'M']]}],
    ['6.04', "Cho hình lăng trụ đứng ABC.A'B'C', gọi M là trung điểm của BB', N là trung điểm của CC', nối M và N, nối A và M", {pts: ['A', 'B', 'C', "A'", "B'", "C'", 'M', 'N'], midpoints: [['M', 'B', "B'"], ['N', 'C', "C'"]], aux: [['M', 'N'], ['A', 'M']]}],
    ['6.05', "Cho hình lăng trụ đứng ABC.A'B'C' có đáy ABC là tam giác vuông tại B, gọi H là hình chiếu của B lên AC, nối B' và H", {pts: ['A', 'B', 'C', "A'", "B'", "C'", 'H'], aux: [['B', 'H'], ["B'", 'H']]}],
    ['6.06', "Cho hình lăng trụ đều ABC.A'B'C', gọi I là trung điểm của B'C', nối A và I, nối B và I", {pts: ['A', 'B', 'C', "A'", "B'", "C'", 'I'], midpoints: [['I', "B'", "C'"]], aux: [['A', 'I'], ['B', 'I']]}],
    ['6.07', "Cho hình lăng trụ đứng ABC.A'B'C', nối A' và B, nối A' và C, nối B và C'", {pts: ['A', 'B', 'C', "A'", "B'", "C'"], aux: [["A'", 'B'], ["A'", 'C'], ['B', "C'"]]}],
    ['6.08', "Cho hình lăng trụ đứng ABC.A'B'C', gọi G là trọng tâm tam giác ABC, gọi G' là trọng tâm tam giác A'B'C', nối G và G'", {pts: ['A', 'B', 'C', "A'", "B'", "C'", 'G', "G'"], aux: [['G', "G'"]]}],
    ['6.09', "Cho hình lăng trụ đứng ABC.A'B'C', gọi M là trung điểm của AA', N là trung điểm của BC, nối M và N", {pts: ['A', 'B', 'C', "A'", "B'", "C'", 'M', 'N'], midpoints: [['M', 'A', "A'"], ['N', 'B', 'C']], aux: [['M', 'N']]}],
    ['6.10', "Cho hình lăng trụ đứng ABC.A'B'C' có đáy ABC là tam giác cân tại A, gọi M là trung điểm của BC, H là hình chiếu của A lên A'M", {pts: ['A', 'B', 'C', "A'", "B'", "C'", 'M', 'H'], midpoints: [['M', 'B', 'C']], aux: [['A', 'H']]}],
    ['6.11', "Cho hình lăng trụ đứng ABC.A'B'C', gọi E là giao điểm của AB' và A'B, nối E và C", {pts: ['A', 'B', 'C', "A'", "B'", "C'", 'E'], aux: [['E', 'C']]}],
    ['6.12', "Cho hình lăng trụ đứng ABC.A'B'C', gọi F là giao điểm của BC' và B'C, nối A và F", {pts: ['A', 'B', 'C', "A'", "B'", "C'", 'F'], aux: [['A', 'F']]}],
    ['6.13', "Cho hình lăng trụ đứng ABC.A'B'C', gọi M là trung điểm của A'B', N là trung điểm của A'C', nối M và N, nối B và M", {pts: ['A', 'B', 'C', "A'", "B'", "C'", 'M', 'N'], midpoints: [['M', "A'", "B'"], ['N', "A'", "C'"]], aux: [['M', 'N'], ['B', 'M']]}],
    ['6.14', "Cho hình lăng trụ đứng ABC.A'B'C' có AB dài 3 cm, BC dài 5 cm, AA' dài 6 cm, gọi M là trung điểm của AB", {pts: ['A', 'B', 'C', "A'", "B'", "C'", 'M'], midpoints: [['M', 'A', 'B']]}],
    ['6.15', "Cho hình lăng trụ tam giác đều ABC.A'B'C' cạnh đáy a, AA' = 2a, gọi M là trung điểm của CC', nối A và M, nối B và M", {pts: ['A', 'B', 'C', "A'", "B'", "C'", 'M'], midpoints: [['M', 'C', "C'"]], aux: [['A', 'M'], ['B', 'M']]}],
    ['6.16', "Cho hình lăng trụ đứng ABC.A'B'C', lấy điểm M trên cạnh BB' sao cho BM = 2 MB', nối A và M, nối C và M", {pts: ['A', 'B', 'C', "A'", "B'", "C'", 'M'], aux: [['A', 'M'], ['C', 'M']]}],
    ['6.17', "Cho hình lăng trụ đứng ABCD.A'B'C'D' có đáy là hình thoi, gọi O là giao điểm của AC và BD, nối O và A'", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'O'], aux: [['O', "A'"]]}],
    ['6.18', "Cho hình lăng trụ đứng ABC.A'B'C', gọi P là trung điểm của AC, Q là trung điểm của A'B', nối P và Q", {pts: ['A', 'B', 'C', "A'", "B'", "C'", 'P', 'Q'], midpoints: [['P', 'A', 'C'], ['Q', "A'", "B'"]], aux: [['P', 'Q']]}],
    ['6.19', "Cho hình lăng trụ đứng ABC.A phẩy B phẩy C phẩy có đáy là tam giác vuông tại A, gọi M là trung điểm BC, nối A phẩy và M", {pts: ['A', 'B', 'C', "A'", "B'", "C'", 'M'], midpoints: [['M', 'B', 'C']], aux: [["A'", 'M']]}],
    ['6.20', "Cho hình lăng trụ đứng ABC.A'B'C' có đáy là tam giác đều cạnh bốn xăng ti mét, AA' dài sáu xăng ti mét, gọi M là trung điểm của BC", {pts: ['A', 'B', 'C', "A'", "B'", "C'", 'M'], midpoints: [['M', 'B', 'C']]}],
  ];
  for (const [id, text, opts] of cases) {
    it(`${id}: ${text.slice(0, 65)}`, () => { assertReadable3D(text, opts); });
  }
});

// ============================================================================
// TEST 7 (20 câu): KHỐI TRÒN XOAY 3D (HÌNH NÓN, HÌNH TRỤ, HÌNH CẦU)
// ============================================================================
describe('Test 7 — Khối tròn xoay 3D: Hình nón, Hình trụ, Hình cầu (20 câu)', () => {
  const cases: [string, string, CheckOpts][] = [
    ['7.01', 'Cho hình nón có bán kính đáy bằng 3 cm, chiều cao bằng 4 cm', {expectHidden: true}],
    ['7.02', 'Cho hình nón có bán kính đáy 5 cm, chiều cao 12 cm', {expectHidden: true}],
    ['7.03', 'Cho hình nón đỉnh S, tâm đáy O, bán kính đáy 3 cm, chiều cao 4 cm', {pts: ['S', 'O']}],
    ['7.04', 'Cho hình nón có bán kính đáy ba xăng ti mét và chiều cao bốn xăng ti mét', {expectHidden: true}],
    ['7.05', 'Cho hình nón có đường sinh bằng 5 cm, bán kính đáy bằng 3 cm', {expectHidden: true}],
    ['7.06', 'Cho hình nón có bán kính đáy a, chiều cao a√3', {expectHidden: true}],
    ['7.07', 'Cho khối nón có bán kính đáy 4 cm, chiều cao 6 cm', {expectHidden: true}],
    ['7.08', 'Cho hình trụ có bán kính đáy bằng 3 cm, chiều cao bằng 5 cm', {expectHidden: true}],
    ['7.09', 'Cho hình trụ có bán kính đáy 4 cm, chiều cao 8 cm', {expectHidden: true}],
    ['7.10', 'Cho hình trụ có hai đáy tâm O và O\', bán kính đáy 3 cm, chiều cao 6 cm', {expectHidden: true}],
    ['7.11', 'Cho hình trụ có bán kính đáy bốn xăng ti mét, chiều cao bảy xăng ti mét', {expectHidden: true}],
    ['7.12', 'Cho khối trụ có bán kính đáy 2 cm, chiều cao 5 cm', {expectHidden: true}],
    ['7.13', 'Cho hình trụ có chiều cao bằng 6 cm và bán kính đáy bằng 3 cm', {expectHidden: true}],
    ['7.14', 'Cho hình cầu tâm O bán kính 4 cm', {pts: ['O']}],
    ['7.15', 'Cho mặt cầu tâm O bán kính 5 cm', {pts: ['O']}],
    ['7.16', 'Cho khối cầu tâm O bán kính 3 cm', {pts: ['O']}],
    ['7.17', 'Cho hình cầu tâm I bán kính 6 cm', {pts: ['I']}],
    ['7.18', 'Cho hình cầu tâm O bán kính bốn xăng ti mét', {pts: ['O']}],
    ['7.19', 'Cho hình cầu tâm O đường kính 8 cm', {pts: ['O']}],
    ['7.20', 'Cho hình nón có bán kính đáy hai phẩy năm cm, chiều cao năm cm', {expectHidden: true}],
  ];
  for (const [id, text, opts] of cases) {
    it(`${id}: ${text.slice(0, 65)}`, () => { assertReadable3D(text, opts); });
  }
});

// ============================================================================
// TEST 8 (20 câu): GIAO ĐIỂM ĐƯỜNG - MẶT & GIAO TUYẾN HAI MẶT PHẲNG 3D
// ============================================================================
describe('Test 8 — Giao điểm đường thẳng với mặt phẳng & Giao tuyến 2 mặt phẳng 3D (20 câu)', () => {
  const cases: [string, string, CheckOpts][] = [
    ['8.01', 'Cho hình chóp S.ABCD có đáy là hình bình hành, gọi O là giao điểm của AC và BD, tìm giao tuyến của mặt phẳng (SAC) và mặt phẳng (SBD)', {pts: ['S', 'A', 'B', 'C', 'D', 'O']}],
    ['8.02', 'Cho hình chóp S.ABCD có đáy là hình vuông, gọi M là trung điểm của SA, N là trung điểm của SC, gọi I là giao điểm của MN và (SBD)', {pts: ['S', 'A', 'B', 'C', 'D', 'M', 'N', 'I']}],
    ['8.03', 'Cho hình chóp S.ABCD có đáy là hình vuông, gọi O là giao điểm của AC và BD, gọi M là trung điểm của SC, gọi I là giao điểm của AM và (SBD)', {pts: ['S', 'A', 'B', 'C', 'D', 'O', 'M', 'I']}],
    ['8.04', 'Cho hình chóp S.ABCD có đáy là hình bình hành, gọi M là trung điểm của SB, N là trung điểm của SD, gọi I là giao điểm của SC và mặt phẳng (AMN)', {pts: ['S', 'A', 'B', 'C', 'D', 'M', 'N', 'I']}],
    ['8.05', 'Cho tứ diện S.ABC, gọi M là trung điểm của SA, N là trung điểm của SB, gọi E là giao điểm của AC và mặt phẳng (MBC)', {pts: ['S', 'A', 'B', 'C', 'M', 'N']}],
    ['8.06', 'Cho hình chóp S.ABCD có đáy là hình thang có đáy lớn AB, gọi E là giao điểm của AD và BC, nối S và E', {pts: ['S', 'A', 'B', 'C', 'D', 'E'], aux: [['S', 'E']]}],
    ['8.07', 'Cho hình chóp S.ABCD có đáy là hình thang có đáy lớn AB, gọi O là giao điểm của AC và BD, gọi E là giao điểm của AD và BC, nối S và O, nối S và E', {pts: ['S', 'A', 'B', 'C', 'D', 'O', 'E'], aux: [['S', 'O'], ['S', 'E']]}],
    ['8.08', 'Cho hình chóp S.ABCD có đáy là hình bình hành, lấy điểm M trên cạnh SC sao cho SM = 2 MC, gọi I là giao điểm của AM và (SBD)', {pts: ['S', 'A', 'B', 'C', 'D', 'M', 'I']}],
    ['8.09', 'Cho hình chóp S.ABCD có đáy là hình vuông tâm O, lấy M là trung điểm của SB, gọi K là giao điểm của DM và (SAC)', {pts: ['S', 'A', 'B', 'C', 'D', 'O', 'M', 'K']}],
    ['8.10', 'Cho tứ diện ABCD, gọi M là trung điểm của AB, N là trung điểm của AC, lấy điểm P trên cạnh AD sao cho AP = 2 PD, gọi I là giao điểm của BD và (MNP)', {pts: ['A', 'B', 'C', 'D', 'M', 'N', 'P']}],
    ['8.11', "Cho hình lập phương ABCD.A'B'C'D', gọi M là trung điểm của AA', gọi I là giao điểm của B'M và mặt phẳng (ABCD)", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'M', 'I']}],
    ['8.12', "Cho hình hộp chữ nhật ABCD.A'B'C'D', gọi M là trung điểm của BB', gọi E là giao điểm của A'M và (ABCD)", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'M', 'E']}],
    ['8.13', "Cho hình lăng trụ đứng ABC.A'B'C', gọi M là trung điểm của AA', gọi I là giao điểm của B'M và mặt phẳng (ABC)", {pts: ['A', 'B', 'C', "A'", "B'", "C'", 'M', 'I']}],
    ['8.14', 'Cho hình chóp S.ABCD có đáy là hình bình hành, gọi G là trọng tâm tam giác SBC, gọi K là giao điểm của AG và mặt phẳng (SBD)', {pts: ['S', 'A', 'B', 'C', 'D', 'G', 'K']}],
    ['8.15', 'Cho hình chóp S.ABCD có đáy là hình vuông, gọi M là trung điểm của AB, N là trung điểm của SC, gọi I là giao điểm của AN và (SBD)', {pts: ['S', 'A', 'B', 'C', 'D', 'M', 'N', 'I']}],
    ['8.16', 'Cho hình chóp S.ABCD có đáy là hình thang có đáy lớn AB, gọi giao của AD và BC là E, gọi giao của AC và BD là O, nối S và E', {pts: ['S', 'A', 'B', 'C', 'D', 'E', 'O'], aux: [['S', 'E']]}],
    ['8.17', 'Cho hình chóp S.ABCD có đáy là hình bình hành, gọi M là trung điểm của SD, gọi I là giao điểm của BM và mặt phẳng (SAC)', {pts: ['S', 'A', 'B', 'C', 'D', 'M', 'I']}],
    ['8.18', 'Cho hình chóp S.ABCD có đáy là hình chữ nhật tâm O, gọi M là trung điểm của SA, gọi K là giao điểm của CM và (SBD)', {pts: ['S', 'A', 'B', 'C', 'D', 'O', 'M', 'K']}],
    ['8.19', 'Cho tứ diện S.ABC, gọi M là trung điểm của SB, N là trung điểm của SC, lấy điểm P trên cạnh SA sao cho SP = 2 PA, nối M và N, nối M và P, nối N và P', {pts: ['S', 'A', 'B', 'C', 'M', 'N', 'P'], aux: [['M', 'N'], ['M', 'P'], ['N', 'P']]}],
    ['8.20', 'Cho hình chóp S.ABCD có đáy là hình vuông, SA vuông góc với đáy, gọi O là giao điểm của AC và BD, M là trung điểm của SD, I là giao điểm của BM và (SAC)', {pts: ['S', 'A', 'B', 'C', 'D', 'O', 'M', 'I']}],
  ];
  for (const [id, text, opts] of cases) {
    it(`${id}: ${text.slice(0, 65)}`, () => { assertReadable3D(text, opts); });
  }
});

// ============================================================================
// TEST 9 (20 câu): THIẾT DIỆN 3D & DỰNG HÌNH NỐI TIẾP NHIỀU CÂU NÓI (MULTI-TURN 4-6 LƯỢT)
// ============================================================================
describe('Test 9 — Thiết diện 3D & Chuỗi lời nói nối tiếp nhiều lượt (20 câu)', () => {
  const cases: [string, string[], CheckOpts][] = [
    ['9.01', ['Cho hình chóp S.ABCD có đáy là hình vuông, SA vuông góc với đáy', 'Gọi M là trung điểm của SB', 'Gọi N là trung điểm của SD', 'Tìm thiết diện của hình chóp cắt bởi mặt phẳng (AMN)'], {pts: ['S', 'A', 'B', 'C', 'D', 'M', 'N'], expectSection: true}],
    ['9.02', ['Cho hình chóp S.ABCD có đáy là hình bình hành', 'Gọi M là trung điểm của SA', 'Gọi N là trung điểm của SB', 'Gọi P là trung điểm của SC', 'Vẽ thiết diện mặt phẳng (MNP)'], {pts: ['S', 'A', 'B', 'C', 'D', 'M', 'N', 'P'], expectSection: true}],
    ['9.03', ['Cho tứ diện S.ABC có SA vuông góc với đáy', 'Gọi M là trung điểm của SA', 'Gọi N là trung điểm của SB', 'Gọi P là trung điểm của BC', 'Vẽ thiết diện của mặt phẳng (MNP)'], {pts: ['S', 'A', 'B', 'C', 'M', 'N', 'P'], expectSection: true}],
    ['9.04', ["Cho hình lập phương ABCD.A'B'C'D' cạnh 4 cm", 'Gọi M là trung điểm của AB', 'Gọi N là trung điểm của BC', "Vẽ thiết diện mặt phẳng (MNA')"], {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'M', 'N'], expectSection: true}],
    ['9.05', ["Cho hình hộp chữ nhật ABCD.A'B'C'D'", 'Gọi M là trung điểm của AA\'', 'Gọi N là trung điểm của BB\'', 'Gọi P là trung điểm của CC\'', 'Vẽ thiết diện mặt phẳng (MNP)'], {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'M', 'N', 'P'], expectSection: true}],
    ['9.06', ["Cho hình lăng trụ đứng ABC.A'B'C'", 'Gọi M là trung điểm của AA\'', 'Gọi N là trung điểm của BB\'', 'Vẽ thiết diện mặt phẳng (MNC)'], {pts: ['A', 'B', 'C', "A'", "B'", "C'", 'M', 'N'], expectSection: true}],
    ['9.07', ['Cho hình chóp S.ABCD có đáy là hình vuông cạnh 4 cm, SA vuông góc với đáy', 'SA dài 5 cm', 'Gọi O là giao điểm của AC và BD', 'Gọi M là trung điểm của SC', 'Nối O và M', 'Nối A và M'], {pts: ['S', 'A', 'B', 'C', 'D', 'O', 'M'], lengths: [['A', 'B', 4], ['S', 'A', 5]], aux: [['O', 'M'], ['A', 'M']]}],
    ['9.08', ['Cho hình chóp S.ABCD có đáy là hình chữ nhật', 'AB dài 6 cm, AD dài 4 cm', 'SA vuông góc với đáy và SA dài 5 cm', 'Gọi H là hình chiếu của A lên SB', 'Gọi K là hình chiếu của A lên SD', 'Nối H và K'], {pts: ['S', 'A', 'B', 'C', 'D', 'H', 'K'], lengths: [['A', 'B', 6], ['A', 'D', 4], ['S', 'A', 5]], aux: [['A', 'H'], ['A', 'K'], ['H', 'K']]}],
    ['9.09', ['Cho hình chóp đều S.ABCD có cạnh đáy 4 cm', 'Gọi O là giao điểm của AC và BD', 'Nối S và O', 'Gọi M là trung điểm của CD', 'Nối O và M', 'Nối S và M'], {pts: ['S', 'A', 'B', 'C', 'D', 'O', 'M'], aux: [['S', 'O'], ['O', 'M'], ['S', 'M']]}],
    ['9.10', ['Cho tứ diện S.ABC có đáy ABC vuông tại B', 'SA vuông góc với đáy', 'Gọi H là hình chiếu của A lên SB', 'Gọi K là hình chiếu của A lên SC', 'Nối H và K'], {pts: ['S', 'A', 'B', 'C', 'H', 'K'], aux: [['A', 'H'], ['A', 'K'], ['H', 'K']]}],
    ['9.11', ["Cho hình lập phương ABCD.A'B'C'D'", 'Gọi O là giao điểm của AC và BD', "Gọi O' là giao điểm của A'C' và B'D'", "Nối O và O'", 'Gọi M là trung điểm của AB', "Nối M và O'"], {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'O', "O'", 'M'], aux: [['O', "O'"], ['M', "O'"]]}],
    ['9.12', ["Cho hình lăng trụ đứng ABC.A'B'C'", 'Gọi M là trung điểm của BC', 'Nối A và M', "Nối A' và M", "Gọi H là hình chiếu của A lên A'M"], {pts: ['A', 'B', 'C', "A'", "B'", "C'", 'M', 'H'], aux: [['A', 'M'], ["A'", 'M'], ['A', 'H']]}],
    ['9.13', ['Cho tứ diện ABCD', 'Gọi M là trung điểm của AB', 'Gọi N là trung điểm của BC', 'Gọi P là trung điểm của CD', 'Gọi Q là trung điểm của DA', 'Nối M và N, nối N và P, nối P và Q, nối Q và M'], {pts: ['A', 'B', 'C', 'D', 'M', 'N', 'P', 'Q'], aux: [['M', 'N'], ['N', 'P'], ['P', 'Q'], ['Q', 'M']]}],
    ['9.14', ['Cho hình chóp S.ABCD có đáy là hình thang có đáy lớn AB', 'Gọi O là giao điểm của AC và BD', 'Gọi E là giao điểm của AD và BC', 'Nối S và O', 'Nối S và E'], {pts: ['S', 'A', 'B', 'C', 'D', 'O', 'E'], aux: [['S', 'O'], ['S', 'E']]}],
    ['9.15', ['Cho hình chóp S.ABCD có đáy là hình vuông', 'SA vuông góc với đáy', 'Gọi M là trung điểm của SB', 'Gọi N là trung điểm của SD', 'Gọi I là giao điểm của SC và mặt phẳng (AMN)'], {pts: ['S', 'A', 'B', 'C', 'D', 'M', 'N', 'I']}],
    ['9.16', ['Cho tứ diện đều ABCD cạnh 4 cm', 'Gọi M là trung điểm của CD', 'Nối A và M', 'Nối B và M', 'Gọi G là trọng tâm tam giác BCD', 'Nối A và G'], {pts: ['A', 'B', 'C', 'D', 'M', 'G'], aux: [['A', 'M'], ['B', 'M'], ['A', 'G']]}],
    ['9.17', ["Cho hình hộp chữ nhật ABCD.A'B'C'D'", 'AB dài 6 cm, AD dài 4 cm, AA\' dài 5 cm', 'Gọi M là trung điểm của BB\'', 'Nối A và M', 'Nối C\' và M'], {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'M'], lengths: [['A', 'B', 6], ['A', 'D', 4], ['A', "A'", 5]], aux: [['A', 'M'], ["C'", 'M']]}],
    ['9.18', ['Cho hình chóp tam giác đều S.ABC', 'Gọi M là trung điểm của BC', 'Gọi G là trọng tâm tam giác ABC', 'Nối S và G', 'Nối S và M', 'Nối A và M'], {pts: ['S', 'A', 'B', 'C', 'M', 'G'], aux: [['S', 'G'], ['S', 'M'], ['A', 'M']]}],
    ['9.19', ['Cho hình chóp S.ABCD có đáy là hình bình hành tâm O', 'Gọi M là trung điểm của SA', 'Gọi N là trung điểm của SC', 'Nối M và N', 'Nối O và M', 'Nối O và N'], {pts: ['S', 'A', 'B', 'C', 'D', 'O', 'M', 'N'], aux: [['M', 'N'], ['O', 'M'], ['O', 'N']]}],
    ['9.20', ['Cho hình chóp S.ABCD có đáy là hình vuông, SA vuông góc với đáy', 'Gọi M là trung điểm của AD', 'Gọi N là trung điểm của BC', 'Nối M và N', 'Nối S và M', 'Nối S và N'], {pts: ['S', 'A', 'B', 'C', 'D', 'M', 'N'], aux: [['M', 'N'], ['S', 'M'], ['S', 'N']]}],
  ];
  for (const [id, steps, opts] of cases) {
    it(`${id}: ${steps[0].slice(0, 50)} (${steps.length} lượt)`, () => { assertReadable3D(steps, opts); });
  }
});

// ============================================================================
// TEST 10 (20 câu): NHIỄU STT TIẾNG VIỆT & KIỂM ĐỊNH ĐỘ DỄ NHÌN CHO HỌC SINH
// ============================================================================
describe('Test 10 — Nhiễu STT tiếng Việt 3D & Độ dễ nhìn cho học sinh (20 câu)', () => {
  const cases: [string, string, CheckOpts][] = [
    ['10.01', 'cho hình chóp s a b c d có đáy là hình vuông, s a vuông góc với đáy', {pts: ['S', 'A', 'B', 'C', 'D']}],
    ['10.02', 'cho hình chop S.ABCD có đáy là hình vuông, SA zông góc với đáy, gọi mờ là chung điểm của SB', {pts: ['S', 'A', 'B', 'C', 'D', 'M'], midpoints: [['M', 'S', 'B']]}],
    ['10.03', 'cho tứ diện s a b c có s a vuông góc với đáy a b c, gọi mờ là trung điểm của b c', {pts: ['S', 'A', 'B', 'C', 'M'], midpoints: [['M', 'B', 'C']]}],
    ['10.04', 'à ừm thầy vẽ cho hình chóp S.ABCD có đáy là hình chữ nhật, SA vuông góc với đáy nhé', {pts: ['S', 'A', 'B', 'C', 'D']}],
    ['10.05', 'cho hình chóp S.ABCD có đáy là hình vuông cạnh bốn xăng ti mét, SA vuông góc với đáy và SA dài năm xăng ti mét', {pts: ['S', 'A', 'B', 'C', 'D'], lengths: [['A', 'B', 4], ['S', 'A', 5]], minMeasures: 1}],
    ['10.06', "cho hình lập phương a b c d chấm a phẩy b phẩy c phẩy d phẩy cạnh 4 cm", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'"]}],
    ['10.07', "cho hình lăng chu đứng ABC.A'B'C' có đáy là tam giác vuông tại A, gọi mờ là chung điểm của BC", {pts: ['A', 'B', 'C', "A'", "B'", "C'", 'M'], midpoints: [['M', 'B', 'C']]}],
    ['10.08', 'cho hình nón có bán kinh đáy ba xăng ti mét, chiều cao bốn xăng ti mét', {expectHidden: true}],
    ['10.09', 'cho hình trụ có bán kinh đáy 3 cm, chiều cao 5 cm', {expectHidden: true}],
    ['10.10', 'cho hình cầu tâm ô bán kinh bốn xăng ti mét', {pts: ['O']}],
    ['10.11', 'cho hinh chop S.ABCD co day la hinh vuong, SA vuong goc voi day, M la trung diem SB, noi A va M', {pts: ['S', 'A', 'B', 'C', 'D', 'M'], midpoints: [['M', 'S', 'B']], aux: [['A', 'M']]}],
    ['10.12', "cho hinh lap phuong ABCD.A'B'C'D' canh 4 cm, goi O la giao diem cua AC va BD", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'", 'O']}],
    ['10.13', "cho hinh lang tru dung ABC.A'B'C', goi M la trung diem BC, noi A' va M", {pts: ['A', 'B', 'C', "A'", "B'", "C'", 'M'], midpoints: [['M', 'B', 'C']], aux: [["A'", 'M']]}],
    ['10.14', 'cho tu dien deu ABCD canh 4 cm, goi M la trung diem CD, noi A va M', {pts: ['A', 'B', 'C', 'D', 'M'], midpoints: [['M', 'C', 'D']], aux: [['A', 'M']]}],
    ['10.15', 'cho hình chóp S.ABCD có đáy là hình vuông, SA vuông góc với đáy, gọi giao của AC và BD là ô, nối S và ô', {pts: ['S', 'A', 'B', 'C', 'D', 'O'], aux: [['S', 'O']]}],
    ['10.16', "cho hình hộp chữ nhật ABCD.A'B'C'D' có AB dài sáu xăng ti mét, AD dài bốn xăng ti mét, AA' dài năm xăng ti mét", {pts: ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'"], lengths: [['A', 'B', 6], ['A', 'D', 4], ['A', "A'", 5]]}],
    ['10.17', 'cho hình chóp S.ABCD có đáy là hình bình hành, gọi M là trung điểm của SA, N là trung điểm của SC, nối mờ và nờ', {pts: ['S', 'A', 'B', 'C', 'D', 'M', 'N'], midpoints: [['M', 'S', 'A'], ['N', 'S', 'C']], aux: [['M', 'N']]}],
    ['10.18', 'cho hình chóp đều s a b c d có cạnh đáy bốn cm, gọi ô là giao điểm của a c và b d', {pts: ['S', 'A', 'B', 'C', 'D', 'O']}],
    ['10.19', 'cho tứ diện s a b c có s a vuông góc với đáy, kẻ đường kao AH của tam giác SAB', {pts: ['S', 'A', 'B', 'C', 'H'], aux: [['A', 'H']]}],
    ['10.20', 'cho hình chóp S.ABCD có đáy là hình thang vuông tại A và D, SA vuông góc với đáy, gọi M là trung điểm của SB, N là trung điểm của SC, nối M và N', {pts: ['S', 'A', 'B', 'C', 'D', 'M', 'N'], midpoints: [['M', 'S', 'B'], ['N', 'S', 'C']], aux: [['M', 'N']]}],
  ];
  for (const [id, text, opts] of cases) {
    it(`${id}: ${text.slice(0, 65)}`, () => { assertReadable3D(text, opts); });
  }
});
