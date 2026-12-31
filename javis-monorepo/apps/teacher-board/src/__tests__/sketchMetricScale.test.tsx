import React from 'react';
import {afterEach, beforeEach, describe, it, expect, vi} from 'vitest';
import {act, cleanup, render} from '@testing-library/react';
import type {Point, Stroke} from '../utils/lassoGeometry';
import {renderScene, type GeoScene} from '../utils/geometryProblem';
import {layoutGeo} from '../utils/geoTools';
import {InlineShape} from '../components/canvas/InlineShape';
import {SmartboardCanvas} from '../components/canvas/SmartboardCanvas';
import {beautifyGeometryStrokes} from '../utils/beautifyGeometry';
import * as inkConvert from '../utils/inkConvert';
import {
  analyzeSketchWithDimensions,
  applySketchLengthUpdateToScene,
  collectSketchWithNearbyLabels,
  groupLooseLabelStrokes,
  parseSketchLengthText,
  resolveScaledSketchFromInk,
  solveScaledFromVisionAnalysis,
  solveScaledSketchGeometry,
} from '../utils/sketchMetricScale';

// ---- Helpers tạo nét vẽ phác tượng trưng giống thầy cô vẽ tay trên Bảng trắng ----

function lineStroke(id: string, a: Point, b: Point, steps = 16): Stroke {
  const pts: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    pts.push({x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t});
  }
  return {id, points: pts, color: '#111827', width: 3};
}

function polygonStrokes(prefix: string, verts: Point[]): Stroke[] {
  return verts.map((v, i) => lineStroke(`${prefix}-e${i}`, v, verts[(i + 1) % verts.length]));
}

function circleSketchStroke(id: string, cx: number, cy: number, r: number, n = 48): Stroke {
  const pts: Point[] = [];
  for (let i = 0; i <= n; i++) {
    const ang = (2 * Math.PI * i) / n;
    pts.push({x: cx + Math.cos(ang) * r, y: cy + Math.sin(ang) * r});
  }
  return {id, points: pts, color: '#111827', width: 3};
}

/** Tạo cụm 3 nét chữ nhỏ đại diện cho một nhãn độ dài viết tay tại tâm (cx, cy). */
function labelBlobStrokes(prefix: string, cx: number, cy: number): Stroke[] {
  return [
    lineStroke(`${prefix}-c0`, {x: cx - 18, y: cy - 8}, {x: cx - 10, y: cy + 8}, 6),
    lineStroke(`${prefix}-c1`, {x: cx - 2, y: cy - 6}, {x: cx + 6, y: cy + 8}, 6),
    lineStroke(`${prefix}-c2`, {x: cx + 10, y: cy - 7}, {x: cx + 20, y: cy + 7}, 6),
  ];
}

/** Đo độ dài pixel thực tế của từng cạnh trên hình đã chiếu ra màn hình (`layoutGeo`). */
function measureRenderedEdgesPx(scene: GeoScene, origin: Point = {x: 400, y: 200}): Map<string, number> {
  const lay = layoutGeo(scene, scene.parts.length - 1, origin);
  const out = new Map<string, number>();
  const names = lay.sketch.names ?? [];
  const verts = lay.sketch.verts;
  const ptOf = (nm: string) => {
    const i = names.indexOf(nm);
    return i >= 0 ? verts[i] : null;
  };
  for (const [a, b] of scene.edges) {
    const pa = ptOf(a);
    const pb = ptOf(b);
    if (pa && pb) {
      const d = Math.hypot(pb.x - pa.x, pb.y - pa.y);
      out.set(`${a}${b}`, d);
      out.set(`${b}${a}`, d);
    }
  }
  return out;
}

function renderedVertex(scene: GeoScene, name: string, origin: Point = {x: 400, y: 200}): Point {
  const lay = layoutGeo(scene, scene.parts.length - 1, origin);
  const i = lay.sketch.names?.indexOf(name) ?? -1;
  expect(i).toBeGreaterThanOrEqual(0);
  return {x: lay.ax + lay.sketch.verts[i].x, y: lay.ay + lay.sketch.verts[i].y};
}

function dotUnit(a: Point, b: Point, c: Point): number {
  const u = {x: a.x - b.x, y: a.y - b.y};
  const v = {x: c.x - b.x, y: c.y - b.y};
  return (u.x * v.x + u.y * v.y) / (Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y));
}

function crossUnit(a: Point, b: Point, c: Point, d: Point): number {
  const u = {x: b.x - a.x, y: b.y - a.y};
  const v = {x: d.x - c.x, y: d.y - c.y};
  return Math.abs(u.x * v.y - u.y * v.x) / (Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y));
}

// =========================================================================
// NHÓM 1: PARSER NHÃN ĐỘ DÀI VIẾT TAY (7 ĐƠN VỊ HỆ MÉT + SỬA LỖI OCR)
// =========================================================================
describe('Nhóm 1 — Parser nhãn độ dài viết tay (mm, cm, dm, m, dam, hm, km + OCR)', () => {
  it('1.01: đọc chính xác đầy đủ 7 đơn vị đo độ dài hệ mét và quy đổi valueCm', () => {
    const cases: [string, number, string][] = [
      ['2 mm', 0.2, 'cm'],
      ['20 mm', 2, 'cm'],
      ['5 cm', 5, 'cm'],
      ['2,5 cm', 2.5, 'cm'],
      ['0,5 dm', 5, 'cm'],
      ['1.5 m', 150, 'cm'],
      ['4 dam', 4000, 'dam'],
      ['3 hm', 30000, 'hm'],
      ['2,5 km', 250000, 'km'],
    ];
    for (const [raw, expectedCm, expectedDisp] of cases) {
      const p = parseSketchLengthText(raw);
      expect(p, raw).not.toBeNull();
      expect(p!.valueCm).toBeCloseTo(expectedCm, 4);
      expect(p!.displayUnit).toBe(expectedDisp);
    }
  });

  it('1.02: chịu lỗi OCR chữ viết tay phổ biến (crn, rnm, krn, hrn, darn, S->5, l->1, O->0)', () => {
    expect(parseSketchLengthText('5crn')?.valueCm).toBeCloseTo(5, 4);
    expect(parseSketchLengthText('20rnm')?.valueCm).toBeCloseTo(2, 4);
    expect(parseSketchLengthText('Scm')?.valueCm).toBeCloseTo(5, 4);
    expect(parseSketchLengthText('l0cm')?.valueCm).toBeCloseTo(10, 4);
    expect(parseSketchLengthText('O,5 km')?.valueCm).toBeCloseTo(50000, 4);
    expect(parseSketchLengthText('3krn')?.displayUnit).toBe('km');
    expect(parseSketchLengthText('4hrn')?.valueCm).toBeCloseTo(40000, 4);
    expect(parseSketchLengthText('2darn')?.valueCm).toBeCloseTo(2000, 4);
    expect(parseSketchLengthText('5drn')?.valueCm).toBeCloseTo(50, 4);
  });

  it('1.03: nhận diện tiền tố vai trò R=, d=, AB=, và tiếng Việt viết tắt/đầy đủ', () => {
    const r = parseSketchLengthText('R = 3 cm');
    expect(r?.role).toBe('radius');
    expect(r?.valueCm).toBeCloseTo(3, 4);

    const d = parseSketchLengthText('d = 80 mm');
    expect(d?.role).toBe('diameter');
    expect(d?.valueCm).toBeCloseTo(8, 4);

    const seg = parseSketchLengthText('AB = 6,5 cm');
    expect(seg?.namedSegment).toEqual(['A', 'B']);
    expect(seg?.valueCm).toBeCloseTo(6.5, 4);

    expect(parseSketchLengthText('2 ki lô mét')?.valueCm).toBeCloseTo(200000, 4);
    expect(parseSketchLengthText('15 mi li mét')?.valueCm).toBeCloseTo(1.5, 4);
  });

  it('1.05: hỗ trợ số dương trần không kèm đơn vị (3, 4, 5, 2,5) khi bật allowUnitless và hiển thị gọn không tự thêm cm', () => {
    for (const [raw, val] of [
      ['3', 3],
      ['4', 4],
      ['5', 5],
      ['2,5', 2.5],
      ['4.2', 4.2],
    ] as const) {
      expect(parseSketchLengthText(raw)).toBeNull();
      const p = parseSketchLengthText(raw, {allowUnitless: true});
      expect(p).not.toBeNull();
      expect(p!.valueCm).toBeCloseTo(val, 4);
      expect(p!.displayUnit).toBe('');
    }
    expect(parseSketchLengthText('A', {allowUnitless: true})).toBeNull();
    expect(parseSketchLengthText('B', {allowUnitless: true})).toBeNull();
    expect(parseSketchLengthText('C', {allowUnitless: true})).toBeNull();
  });

  it('1.04: từ chối dữ liệu không phải độ dài hoặc giá trị <= 0', () => {
    for (const bad of ['', 'O', 'A', 'B', '0 cm', '-5 cm', 'y = 2x + 1', 'tam giác ABC', '90°']) {
      expect(parseSketchLengthText(bad), bad).toBeNull();
    }
  });
});

// =========================================================================
// NHÓM 2: TÁCH KHUNG HÌNH PHÁC & GHÉP NHÃN ĐỘ DÀI VÀO ĐÚNG CẠNH
// =========================================================================
describe('Nhóm 2 — Tách khung hình phác và ghép cụm nhãn chữ vào đúng cạnh', () => {
  it('2.01: tam giác phác đều + 2 nhãn (dưới đáy và bên trái) tách thành 2 cụm gắn đúng 2 cạnh khác nhau', () => {
    // Tam giác phác tượng trưng gần đều (cạnh ~220 px)
    const tri = polygonStrokes('wb-tri', [
      {x: 350, y: 420},
      {x: 570, y: 420},
      {x: 460, y: 230},
    ]);
    const bottomLabel = labelBlobStrokes('wb-lbl-bot', 460, 452); // dưới cạnh đáy
    const leftLabel = labelBlobStrokes('wb-lbl-left', 368, 315); // bên cạnh trái
    const analyzed = analyzeSketchWithDimensions([...tri, ...bottomLabel, ...leftLabel]);

    expect(analyzed).not.toBeNull();
    expect(analyzed!.vertsBoard.length).toBe(3);
    expect(analyzed!.labelClusters.length).toBe(2);
    const edgesAssigned = new Set(analyzed!.labelClusters.map((c) => c.edgeIndex));
    expect(edgesAssigned.size).toBe(2);
  });

  it('2.02: hình chữ nhật phác gần vuông + 2 nhãn (đáy & cạnh phải) gán đúng 2 cạnh kề nhau', () => {
    // Vẽ tay gần vuông (200×195 px)
    const sq = polygonStrokes('wb-rect', [
      {x: 360, y: 400},
      {x: 560, y: 400},
      {x: 560, y: 205},
      {x: 360, y: 205},
    ]);
    const botLbl = labelBlobStrokes('wb-bot', 460, 432);
    const rightLbl = labelBlobStrokes('wb-right', 598, 302);
    const analyzed = analyzeSketchWithDimensions([...sq, ...botLbl, ...rightLbl]);

    expect(analyzed).not.toBeNull();
    expect(analyzed!.vertsBoard.length).toBe(4);
    expect(analyzed!.labelClusters.length).toBe(2);
    const [e0, e1] = analyzed!.labelClusters.map((c) => c.edgeIndex).sort((a, b) => a - b);
    expect(e0).not.toBe(e1);
    // 2 cạnh kề nhau trên tứ giác có khoảng cách chỉ số mod 4 bằng 1 hoặc 3
    expect((e1 - e0) % 2).toBe(1);
  });

  it('2.03: hình trơn không có nhãn chữ bên cạnh trả null (nhường lại cho beautifyGeometryStrokes)', () => {
    const triOnly = polygonStrokes('wb-plain', [
      {x: 350, y: 420},
      {x: 570, y: 420},
      {x: 460, y: 230},
    ]);
    expect(analyzeSketchWithDimensions(triOnly)).toBeNull();
  });

  it('2.04: collectSketchWithNearbyLabels chỉ gom hình gần nét mới nhất, không nuốt nét cũ ở xa', () => {
    const farOld = lineStroke('wb-old', {x: 40, y: 40}, {x: 110, y: 40});
    const rect = polygonStrokes('wb-r', [
      {x: 500, y: 400},
      {x: 700, y: 400},
      {x: 700, y: 220},
      {x: 500, y: 220},
    ]);
    const lbl = labelBlobStrokes('wb-l', 600, 432);
    const collected = collectSketchWithNearbyLabels([farOld, ...rect, ...lbl]);
    expect(collected.some((s) => s.id === 'wb-old')).toBe(false);
    expect(collected.length).toBe(rect.length + lbl.length);
  });

  it('2.05: đường tròn vẽ phác + nhãn dưới đường tròn nhận đúng family circle', () => {
    const circ = circleSketchStroke('wb-circ', 500, 300, 95);
    const lbl = labelBlobStrokes('wb-r-lbl', 500, 425);
    const analyzed = analyzeSketchWithDimensions([circ, ...lbl]);
    expect(analyzed).not.toBeNull();
    expect(analyzed!.family).toBe('circle');
    expect(analyzed!.labelClusters.length).toBe(1);
  });
});

// =========================================================================
// NHÓM 3: METRIC GEOMETRY SOLVER — ĐO TRỰC TIẾP TỈ LỆ PIXEL EUCLIDEAN THẬT
// =========================================================================
describe('Nhóm 3 — Metric Solver dựng hình ĐÚNG TỈ LỆ THẬT từ hình phác tượng trưng', () => {
  it('3.01: tam giác phác đều (tay vẽ 1:1:1) ghi đáy 6 cm & cạnh trái 2 cm -> pixel ratio = 2/6 ± 0.01', () => {
    const tri = polygonStrokes('wb-tri', [
      {x: 350, y: 420},
      {x: 570, y: 420},
      {x: 460, y: 230},
    ]);
    const botLbl = labelBlobStrokes('wb-bot', 460, 450);
    const leftLbl = labelBlobStrokes('wb-left', 370, 315);
    const analyzed = analyzeSketchWithDimensions([...tri, ...botLbl, ...leftLbl])!;

    const botCluster = analyzed.labelClusters.find((c) => c.center.y > 430)!;
    const leftCluster = analyzed.labelClusters.find((c) => c.center.y < 360)!;

    const solved = solveScaledSketchGeometry(analyzed, [
      {edgeIndex: botCluster.edgeIndex, parsed: parseSketchLengthText('6 cm')!},
      {edgeIndex: leftCluster.edgeIndex, parsed: parseSketchLengthText('2 cm')!},
    ]);

    expect(solved.ok).toBe(true);
    const edgesPx = measureRenderedEdgesPx(solved.scene!, solved.origin!);
    const basePx = edgesPx.get('AB')!;
    const leftPx = edgesPx.get('CA')!;
    expect(Math.abs(leftPx / basePx - 2 / 6)).toBeLessThan(1e-2);
    // Đỉnh C phải vẫn nằm phía trên đáy AB (y nhỏ hơn trong hệ tọa độ màn hình)
    const A = renderedVertex(solved.scene!, 'A', solved.origin!);
    const C = renderedVertex(solved.scene!, 'C', solved.origin!);
    expect(C.y).toBeLessThan(A.y);
  });

  it('3.02: tam giác phác đều ghi 3 cạnh 30 mm, 4 cm, 0,5 dm -> đúng tỉ lệ 3:4:5 và góc vuông 90°', () => {
    const tri = polygonStrokes('wb-tri345', [
      {x: 350, y: 430},
      {x: 570, y: 430},
      {x: 460, y: 240},
    ]);
    const botLbl = labelBlobStrokes('wb-b', 460, 460); // 0,5 dm = 5 cm (cạnh huyền)
    const leftLbl = labelBlobStrokes('wb-l', 368, 325); // 30 mm = 3 cm
    const rightLbl = labelBlobStrokes('wb-r', 552, 325); // 4 cm
    const analyzed = analyzeSketchWithDimensions([...tri, ...botLbl, ...leftLbl, ...rightLbl])!;

    const cBot = analyzed.labelClusters.find((c) => c.center.y > 440)!;
    const cLeft = analyzed.labelClusters.find((c) => c.center.x < 420 && c.center.y < 380)!;
    const cRight = analyzed.labelClusters.find((c) => c.center.x > 500 && c.center.y < 380)!;

    const solved = solveScaledSketchGeometry(analyzed, [
      {edgeIndex: cBot.edgeIndex, parsed: parseSketchLengthText('0,5 dm')!},
      {edgeIndex: cLeft.edgeIndex, parsed: parseSketchLengthText('30 mm')!},
      {edgeIndex: cRight.edgeIndex, parsed: parseSketchLengthText('4 cm')!},
    ]);

    expect(solved.ok).toBe(true);
    const edgesPx = measureRenderedEdgesPx(solved.scene!, solved.origin!);
    const ab = edgesPx.get('AB')!; // 5 cm
    const bc = edgesPx.get('BC')!; // 4 cm
    const ca = edgesPx.get('CA')!; // 3 cm
    expect(Math.abs(ca / ab - 0.6)).toBeLessThan(1e-2);
    expect(Math.abs(bc / ab - 0.8)).toBeLessThan(1e-2);

    // Góc tại C phải vuông 90°
    const A = renderedVertex(solved.scene!, 'A', solved.origin!);
    const B = renderedVertex(solved.scene!, 'B', solved.origin!);
    const C = renderedVertex(solved.scene!, 'C', solved.origin!);
    expect(Math.abs(dotUnit(A, C, B))).toBeLessThan(1e-2);
  });

  it('3.03: tam giác trộn đơn vị lớn 300 m, 4 hm, 0,5 km -> đúng tỉ lệ 3:4:5 và giữ nhãn hm/km đẹp', () => {
    const tri = polygonStrokes('wb-trikm', [
      {x: 340, y: 420},
      {x: 560, y: 420},
      {x: 450, y: 230},
    ]);
    const botLbl = labelBlobStrokes('wb-b', 450, 452);
    const leftLbl = labelBlobStrokes('wb-l', 360, 315);
    const rightLbl = labelBlobStrokes('wb-r', 540, 315);
    const analyzed = analyzeSketchWithDimensions([...tri, ...botLbl, ...leftLbl, ...rightLbl])!;

    const cBot = analyzed.labelClusters.find((c) => c.center.y > 435)!;
    const cLeft = analyzed.labelClusters.find((c) => c.center.x < 420 && c.center.y < 380)!;
    const cRight = analyzed.labelClusters.find((c) => c.center.x > 490 && c.center.y < 380)!;

    const solved = solveScaledSketchGeometry(analyzed, [
      {edgeIndex: cBot.edgeIndex, parsed: parseSketchLengthText('0,5 km')!},
      {edgeIndex: cLeft.edgeIndex, parsed: parseSketchLengthText('300 m')!},
      {edgeIndex: cRight.edgeIndex, parsed: parseSketchLengthText('4 hm')!},
    ]);

    expect(solved.ok).toBe(true);
    const edgesPx = measureRenderedEdgesPx(solved.scene!, solved.origin!);
    expect(Math.abs(edgesPx.get('CA')! / edgesPx.get('AB')! - 0.6)).toBeLessThan(1e-2);
    expect(Math.abs(edgesPx.get('BC')! / edgesPx.get('AB')! - 0.8)).toBeLessThan(1e-2);
    const units = (solved.scene!.measures ?? []).map((m) => m.unit);
    expect(units).toContain('km');
    expect(units).toContain('hm');
  });

  it('3.04: tam giác tỉ lệ cực đoan 5 cm vs 2 mm -> pixel ratio đúng 0.04 ± 0.01', () => {
    const tri = polygonStrokes('wb-ext', [
      {x: 340, y: 420},
      {x: 560, y: 420},
      {x: 450, y: 230},
    ]);
    const botLbl = labelBlobStrokes('wb-b', 450, 452);
    const leftLbl = labelBlobStrokes('wb-l', 360, 315);
    const analyzed = analyzeSketchWithDimensions([...tri, ...botLbl, ...leftLbl])!;

    const cBot = analyzed.labelClusters.find((c) => c.center.y > 435)!;
    const cLeft = analyzed.labelClusters.find((c) => c.center.y < 360)!;

    const solved = solveScaledSketchGeometry(analyzed, [
      {edgeIndex: cBot.edgeIndex, parsed: parseSketchLengthText('5 cm')!},
      {edgeIndex: cLeft.edgeIndex, parsed: parseSketchLengthText('2 mm')!},
    ]);

    expect(solved.ok).toBe(true);
    const edgesPx = measureRenderedEdgesPx(solved.scene!, solved.origin!);
    expect(Math.abs(edgesPx.get('CA')! / edgesPx.get('AB')! - 0.04)).toBeLessThan(1e-2);
  });

  it('3.05: chặn tam giác vô lý vi phạm bất đẳng thức tam giác (5 cm, 1 cm, 2 mm)', () => {
    const tri = polygonStrokes('wb-bad', [
      {x: 340, y: 420},
      {x: 560, y: 420},
      {x: 450, y: 230},
    ]);
    const botLbl = labelBlobStrokes('wb-b', 450, 452);
    const leftLbl = labelBlobStrokes('wb-l', 360, 315);
    const rightLbl = labelBlobStrokes('wb-r', 540, 315);
    const analyzed = analyzeSketchWithDimensions([...tri, ...botLbl, ...leftLbl, ...rightLbl])!;

    const cBot = analyzed.labelClusters.find((c) => c.center.y > 435)!;
    const cLeft = analyzed.labelClusters.find((c) => c.center.x < 420 && c.center.y < 380)!;
    const cRight = analyzed.labelClusters.find((c) => c.center.x > 490 && c.center.y < 380)!;

    const solved = solveScaledSketchGeometry(analyzed, [
      {edgeIndex: cBot.edgeIndex, parsed: parseSketchLengthText('5 cm')!},
      {edgeIndex: cLeft.edgeIndex, parsed: parseSketchLengthText('2 mm')!},
      {edgeIndex: cRight.edgeIndex, parsed: parseSketchLengthText('1 cm')!},
    ]);

    expect(solved.ok).toBe(false);
    expect(solved.error).toBe('VIOLATES_TRIANGLE_INEQUALITY');
  });

  it('3.06: hình chữ nhật vẽ tay gần vuông (1.03:1) ghi đáy 8 cm & cạnh bên 2 cm -> dựng lại đúng tỉ lệ 4:1 và 4 góc 90°', () => {
    const nearSquare = polygonStrokes('wb-sq-fake', [
      {x: 360, y: 410},
      {x: 566, y: 410},
      {x: 566, y: 210},
      {x: 360, y: 210},
    ]);
    const botLbl = labelBlobStrokes('wb-b', 463, 442);
    const rightLbl = labelBlobStrokes('wb-r', 602, 310);
    const analyzed = analyzeSketchWithDimensions([...nearSquare, ...botLbl, ...rightLbl])!;

    const cBot = analyzed.labelClusters.find((c) => c.center.y > 425)!;
    const cRight = analyzed.labelClusters.find((c) => c.center.x > 580)!;

    const solved = solveScaledSketchGeometry(analyzed, [
      {edgeIndex: cBot.edgeIndex, parsed: parseSketchLengthText('8 cm')!},
      {edgeIndex: cRight.edgeIndex, parsed: parseSketchLengthText('2 cm')!},
    ]);

    expect(solved.ok).toBe(true);
    expect(solved.scene!.title).toBe('Hình chữ nhật');
    const edgesPx = measureRenderedEdgesPx(solved.scene!, solved.origin!);
    expect(Math.abs(edgesPx.get('AB')! / edgesPx.get('BC')! - 4.0)).toBeLessThan(1e-2);
    const A = renderedVertex(solved.scene!, 'A', solved.origin!);
    const B = renderedVertex(solved.scene!, 'B', solved.origin!);
    const C = renderedVertex(solved.scene!, 'C', solved.origin!);
    expect(Math.abs(dotUnit(A, B, C))).toBeLessThan(1e-2);
  });

  it('3.07: hình chữ nhật vẽ tay dài ngoằng (3:1) ghi đáy 5 cm & cạnh bên 50 mm -> tự co về hình vuông tỉ lệ 1:1', () => {
    const longRect = polygonStrokes('wb-long', [
      {x: 300, y: 380},
      {x: 660, y: 380},
      {x: 660, y: 260},
      {x: 300, y: 260},
    ]);
    const botLbl = labelBlobStrokes('wb-b', 480, 412);
    const rightLbl = labelBlobStrokes('wb-r', 698, 320);
    const analyzed = analyzeSketchWithDimensions([...longRect, ...botLbl, ...rightLbl])!;

    const cBot = analyzed.labelClusters.find((c) => c.center.y > 395)!;
    const cRight = analyzed.labelClusters.find((c) => c.center.x > 675)!;

    const solved = solveScaledSketchGeometry(analyzed, [
      {edgeIndex: cBot.edgeIndex, parsed: parseSketchLengthText('5 cm')!},
      {edgeIndex: cRight.edgeIndex, parsed: parseSketchLengthText('50 mm')!},
    ]);

    expect(solved.ok).toBe(true);
    expect(solved.scene!.title).toBe('Hình vuông');
    const edgesPx = measureRenderedEdgesPx(solved.scene!, solved.origin!);
    expect(Math.abs(edgesPx.get('AB')! / edgesPx.get('BC')! - 1.0)).toBeLessThan(1e-2);
  });

  it('3.08: hình bình hành phác gần thoi ghi đáy 6 cm & cạnh bên 2 cm -> đúng tỉ lệ 3:1 và song song tuyệt đối', () => {
    const para = polygonStrokes('wb-para', [
      {x: 340, y: 410},
      {x: 520, y: 410},
      {x: 590, y: 250},
      {x: 410, y: 250},
    ]);
    const botLbl = labelBlobStrokes('wb-b', 430, 442);
    const leftLbl = labelBlobStrokes('wb-l', 345, 325);
    const analyzed = analyzeSketchWithDimensions([...para, ...botLbl, ...leftLbl])!;

    const cBot = analyzed.labelClusters.find((c) => c.center.y > 425)!;
    const cLeft = analyzed.labelClusters.find((c) => c.center.y < 360)!;

    const solved = solveScaledSketchGeometry(analyzed, [
      {edgeIndex: cBot.edgeIndex, parsed: parseSketchLengthText('6 cm')!},
      {edgeIndex: cLeft.edgeIndex, parsed: parseSketchLengthText('2 cm')!},
    ]);

    expect(solved.ok).toBe(true);
    expect(solved.scene!.title).toBe('Hình bình hành');
    const edgesPx = measureRenderedEdgesPx(solved.scene!, solved.origin!);
    expect(Math.abs(edgesPx.get('AB')! / edgesPx.get('DA')! - 3.0)).toBeLessThan(1e-2);
    const A = renderedVertex(solved.scene!, 'A', solved.origin!);
    const B = renderedVertex(solved.scene!, 'B', solved.origin!);
    const C = renderedVertex(solved.scene!, 'C', solved.origin!);
    const D = renderedVertex(solved.scene!, 'D', solved.origin!);
    expect(crossUnit(A, B, D, C)).toBeLessThan(1e-2);
    expect(crossUnit(A, D, B, C)).toBeLessThan(1e-2);
  });

  it('3.09: hình thang phác đáy trên gần bằng đáy dưới nhưng ghi đáy lớn 9 cm, đáy nhỏ 3 cm -> đúng tỉ lệ 3:1', () => {
    const trap = polygonStrokes('wb-trap', [
      {x: 340, y: 420},
      {x: 580, y: 420},
      {x: 540, y: 260},
      {x: 380, y: 260},
    ]);
    const botLbl = labelBlobStrokes('wb-b', 460, 452);
    const topLbl = labelBlobStrokes('wb-t', 460, 228);
    const analyzed = analyzeSketchWithDimensions([...trap, ...botLbl, ...topLbl])!;

    const cBot = analyzed.labelClusters.find((c) => c.center.y > 430)!;
    const cTop = analyzed.labelClusters.find((c) => c.center.y < 250)!;

    const solved = solveScaledSketchGeometry(analyzed, [
      {edgeIndex: cBot.edgeIndex, parsed: parseSketchLengthText('9 cm')!},
      {edgeIndex: cTop.edgeIndex, parsed: parseSketchLengthText('3 cm')!},
    ]);

    expect(solved.ok).toBe(true);
    const edgesPx = measureRenderedEdgesPx(solved.scene!, solved.origin!);
    expect(Math.abs(edgesPx.get('AB')! / edgesPx.get('CD')! - 3.0)).toBeLessThan(1e-2);
    const A = renderedVertex(solved.scene!, 'A', solved.origin!);
    const B = renderedVertex(solved.scene!, 'B', solved.origin!);
    const C = renderedVertex(solved.scene!, 'C', solved.origin!);
    const D = renderedVertex(solved.scene!, 'D', solved.origin!);
    expect(crossUnit(A, B, D, C)).toBeLessThan(1e-2);
  });

  it('3.10: hình thang vuông ghi đáy lớn 7 cm, đáy nhỏ 3 cm, cạnh bên xiên 5 cm -> chiều cao đúng 3 cm theo Pythagore', () => {
    const rtrap = polygonStrokes('wb-rtrap', [
      {x: 340, y: 420},
      {x: 560, y: 420},
      {x: 490, y: 260},
      {x: 340, y: 260},
    ]);
    const botLbl = labelBlobStrokes('wb-b', 450, 452);
    const topLbl = labelBlobStrokes('wb-t', 415, 228);
    const rightLbl = labelBlobStrokes('wb-r', 562, 335);
    const analyzed = analyzeSketchWithDimensions([...rtrap, ...botLbl, ...topLbl, ...rightLbl])!;

    const cBot = analyzed.labelClusters.find((c) => c.center.y > 430)!;
    const cTop = analyzed.labelClusters.find((c) => c.center.y < 250)!;
    const cRight = analyzed.labelClusters.find((c) => c.center.x > 520)!;

    const solved = solveScaledSketchGeometry(analyzed, [
      {edgeIndex: cBot.edgeIndex, parsed: parseSketchLengthText('7 cm')!},
      {edgeIndex: cTop.edgeIndex, parsed: parseSketchLengthText('3 cm')!},
      {edgeIndex: cRight.edgeIndex, parsed: parseSketchLengthText('5 cm')!},
    ]);

    expect(solved.ok).toBe(true);
    const edgesPx = measureRenderedEdgesPx(solved.scene!, solved.origin!);
    // Đáy 7, cạnh xiên 5, đáy trên 3 -> cạnh vuông góc trái = sqrt(5² - (7-3)²) = 3
    expect(Math.abs(edgesPx.get('DA')! / edgesPx.get('AB')! - 3 / 7)).toBeLessThan(1e-2);
    expect(Math.abs(edgesPx.get('BC')! / edgesPx.get('AB')! - 5 / 7)).toBeLessThan(1e-2);
  });

  it('3.11: chặn hình thang vô lý (cạnh bên ngắn hơn hiệu 2 đáy)', () => {
    const rtrap = polygonStrokes('wb-badtrap', [
      {x: 340, y: 420},
      {x: 560, y: 420},
      {x: 490, y: 260},
      {x: 340, y: 260},
    ]);
    const botLbl = labelBlobStrokes('wb-b', 450, 452);
    const topLbl = labelBlobStrokes('wb-t', 415, 228);
    const rightLbl = labelBlobStrokes('wb-r', 562, 335);
    const analyzed = analyzeSketchWithDimensions([...rtrap, ...botLbl, ...topLbl, ...rightLbl])!;

    const cBot = analyzed.labelClusters.find((c) => c.center.y > 430)!;
    const cTop = analyzed.labelClusters.find((c) => c.center.y < 250)!;
    const cRight = analyzed.labelClusters.find((c) => c.center.x > 520)!;

    const solved = solveScaledSketchGeometry(analyzed, [
      {edgeIndex: cBot.edgeIndex, parsed: parseSketchLengthText('10 cm')!},
      {edgeIndex: cTop.edgeIndex, parsed: parseSketchLengthText('2 cm')!},
      {edgeIndex: cRight.edgeIndex, parsed: parseSketchLengthText('5 cm')!},
    ]);

    expect(solved.ok).toBe(false);
    expect(solved.error).toBe('INVALID_TRAPEZOID_SIDES');
  });

  it('3.12: đường tròn ghi R = 2 km và d = 80 mm dựng chuẩn bán kính & đơn vị hiển thị', () => {
    const circ = circleSketchStroke('wb-c', 500, 300, 90);
    const lbl = labelBlobStrokes('wb-cl', 500, 420);
    const analyzed = analyzeSketchWithDimensions([circ, ...lbl])!;

    const sKm = solveScaledSketchGeometry(analyzed, [
      {edgeIndex: 0, parsed: parseSketchLengthText('R = 2 km')!},
    ]);
    expect(sKm.ok).toBe(true);
    expect(sKm.scene!.circles?.[0].r).toBeCloseTo(200000, 1);
    expect(sKm.scene!.measures?.[0].unit).toBe('km');

    const sDia = solveScaledSketchGeometry(analyzed, [
      {edgeIndex: 0, parsed: parseSketchLengthText('d = 80 mm')!},
    ]);
    expect(sDia.ok).toBe(true);
    expect(sDia.scene!.circles?.[0].r).toBeCloseTo(4, 4);
    expect(sDia.scene!.measures?.[0].valueCm).toBeCloseTo(8, 4);
    expect(sDia.scene!.measures?.[0].unit).toBe('cm');
  });

  it('3.13: KHÔNG tự bịa tên đỉnh A/B/C/D khi giáo viên không viết tên đỉnh & mọi tọa độ nằm gọn trong 1200×675', () => {
    const rect = polygonStrokes('wb-nolbl', [
      {x: 360, y: 400},
      {x: 560, y: 400},
      {x: 560, y: 200},
      {x: 360, y: 200},
    ]);
    const botLbl = labelBlobStrokes('wb-b', 460, 432);
    const rightLbl = labelBlobStrokes('wb-r', 598, 300);
    const analyzed = analyzeSketchWithDimensions([...rect, ...botLbl, ...rightLbl])!;
    const cBot = analyzed.labelClusters.find((c) => c.center.y > 415)!;
    const cRight = analyzed.labelClusters.find((c) => c.center.x > 575)!;

    const solved = solveScaledSketchGeometry(analyzed, [
      {edgeIndex: cBot.edgeIndex, parsed: parseSketchLengthText('10 cm')!},
      {edgeIndex: cRight.edgeIndex, parsed: parseSketchLengthText('2 cm')!},
    ]);

    expect(solved.ok).toBe(true);
    const fig = renderScene(solved.scene!);
    // Toàn bộ tên đỉnh bị ẩn (không bịa A, B, C, D)
    expect(fig.labels.every((l) => l === '')).toBe(true);
    // Nhưng số đo vẫn còn đủ 2 cạnh
    expect(solved.scene!.measures?.length).toBe(2);
    // Toàn bộ đỉnh nằm gọn và hữu hạn trong khung bảng 1200×675
    const lay = layoutGeo(solved.scene!, 0, solved.origin!);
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
});

// =========================================================================
// NHÓM 4: CẬP NHẬT NỐI TIẾP KHI GHI THÊM HOẶC ĐỔI ĐỘ DÀI CẠNH TRÊN BẢNG
// =========================================================================
describe('Nhóm 4 — Cập nhật nối tiếp khi giáo viên viết thêm / sửa độ dài cạnh', () => {
  it('4.01: tam giác đã có đáy 5 cm -> ghi thêm 2 cm cạnh trái -> sửa lại 2 mm -> tọa độ C dịch thật & tỉ lệ 0.04', () => {
    const tri = polygonStrokes('wb-seq', [
      {x: 350, y: 420},
      {x: 570, y: 420},
      {x: 460, y: 230},
    ]);
    const botLbl = labelBlobStrokes('wb-b', 460, 452);
    const analyzed = analyzeSketchWithDimensions([...tri, ...botLbl])!;
    const step1 = solveScaledSketchGeometry(analyzed, [
      {edgeIndex: analyzed.labelClusters[0].edgeIndex, parsed: parseSketchLengthText('5 cm')!},
    ]);
    expect(step1.ok).toBe(true);

    // Bước 2: giáo viên viết thêm "2 cm" cạnh bên trái (giữa A và C của hình hiện tại)
    const A1 = renderedVertex(step1.scene!, 'A', step1.origin!);
    const C1 = renderedVertex(step1.scene!, 'C', step1.origin!);
    const leftMid1 = {x: (A1.x + C1.x) * 0.5 - 24, y: (A1.y + C1.y) * 0.5};
    const step2 = applySketchLengthUpdateToScene(step1.scene!, 0, step1.origin!, leftMid1, '2 cm');
    expect(step2?.ok).toBe(true);
    const px2 = measureRenderedEdgesPx(step2!.scene!, step2!.origin!);
    expect(Math.abs(px2.get('CA')! / px2.get('AB')! - 0.4)).toBeLessThan(1e-2);

    // Bước 3: giáo viên ghi đè cạnh trái thành "2 mm" (= 0,2 cm) -> C phải dịch chuyển mạnh và tỉ lệ còn 0.04
    const A2 = renderedVertex(step2!.scene!, 'A', step2!.origin!);
    const C2 = renderedVertex(step2!.scene!, 'C', step2!.origin!);
    const leftMid2 = {x: (A2.x + C2.x) * 0.5 - 20, y: (A2.y + C2.y) * 0.5};
    const step3 = applySketchLengthUpdateToScene(step2!.scene!, 0, step2!.origin!, leftMid2, '2 mm');
    expect(step3?.ok).toBe(true);
    const px3 = measureRenderedEdgesPx(step3!.scene!, step3!.origin!);
    expect(Math.abs(px3.get('CA')! / px3.get('AB')! - 0.04)).toBeLessThan(1e-2);
    // Kiểm tra khoảng cách CA thực sự co nhỏ đi gần 10 lần
    expect(px3.get('CA')!).toBeLessThan(px2.get('CA')! * 0.25);

    // Bước 4: viết thêm cạnh phải vô lý "1 cm" (5 cm, 0.2 cm, 1 cm) -> bị chặn!
    const B3 = renderedVertex(step3!.scene!, 'B', step3!.origin!);
    const C3 = renderedVertex(step3!.scene!, 'C', step3!.origin!);
    const rightMid3 = {x: (B3.x + C3.x) * 0.5 + 22, y: (B3.y + C3.y) * 0.5};
    const step4 = applySketchLengthUpdateToScene(step3!.scene!, 0, step3!.origin!, rightMid3, '1 cm');
    expect(step4?.ok).toBe(false);
    expect(step4?.error).toBe('VIOLATES_TRIANGLE_INEQUALITY');
  });

  it('4.02: hình vuông 6 cm -> ghi thêm 30 mm ở cạnh bên phải -> tự đổi thành hình chữ nhật tỉ lệ 2:1', () => {
    const sq = polygonStrokes('wb-sq2r', [
      {x: 360, y: 400},
      {x: 560, y: 400},
      {x: 560, y: 200},
      {x: 360, y: 200},
    ]);
    const botLbl = labelBlobStrokes('wb-b', 460, 432);
    const analyzed = analyzeSketchWithDimensions([...sq, ...botLbl])!;
    const step1 = solveScaledSketchGeometry(analyzed, [
      {edgeIndex: analyzed.labelClusters[0].edgeIndex, parsed: parseSketchLengthText('6 cm')!},
    ]);
    expect(step1.ok).toBe(true);
    expect(step1.scene!.title).toBe('Hình vuông');

    const B1 = renderedVertex(step1.scene!, 'B', step1.origin!);
    const C1 = renderedVertex(step1.scene!, 'C', step1.origin!);
    const rightMid = {x: (B1.x + C1.x) * 0.5 + 24, y: (B1.y + C1.y) * 0.5};
    const step2 = applySketchLengthUpdateToScene(step1.scene!, 0, step1.origin!, rightMid, '30 mm');
    expect(step2?.ok).toBe(true);
    expect(step2!.scene!.title).toBe('Hình chữ nhật');
    const px2 = measureRenderedEdgesPx(step2!.scene!, step2!.origin!);
    expect(Math.abs(px2.get('AB')! / px2.get('BC')! - 2.0)).toBeLessThan(1e-2);
  });

  it('4.03: groupLooseLabelStrokes tách chuẩn 2 cụm nhãn viết ở 2 cạnh khác nhau cùng một lúc', () => {
    const l1 = labelBlobStrokes('wb-a', 350, 320);
    const l2 = labelBlobStrokes('wb-b', 560, 320);
    const groups = groupLooseLabelStrokes([...l1, ...l2]);
    expect(groups.length).toBe(2);
  });
});

// =========================================================================
// NHÓM 5: PIPELINE END-TO-END (resolveScaledSketchFromInk + InlineShape SVG)
// =========================================================================
describe('Nhóm 5 — E2E resolveScaledSketchFromInk & render SVG trên InlineShape', () => {
  it('5.01: từ nét vẽ phác tượng trưng + OCR giả lập -> render SVG InlineShape đúng tỉ lệ pixel thật & không bịa tên đỉnh', async () => {
    // Vẽ tay hình chữ nhật gần vuông (1:1) nhưng ghi đáy "6 cm", cạnh phải "2 cm"
    const rect = polygonStrokes('wb-e2e-r', [
      {x: 360, y: 400},
      {x: 560, y: 400},
      {x: 560, y: 200},
      {x: 360, y: 200},
    ]);
    const botLbl = labelBlobStrokes('wb-e2e-bot', 460, 434);
    const rightLbl = labelBlobStrokes('wb-e2e-right', 598, 300);

    const resolved = await resolveScaledSketchFromInk([...rect, ...botLbl, ...rightLbl], async (cluster) => {
      if (cluster.some((s) => s.id.startsWith('wb-e2e-bot'))) return '6 cm';
      if (cluster.some((s) => s.id.startsWith('wb-e2e-right'))) return '2 cm';
      return null;
    });

    expect(resolved).not.toBeNull();
    expect(resolved!.ok).toBe(true);
    expect(resolved!.replaceIds.size).toBe(rect.length + botLbl.length + rightLbl.length);

    const scene = resolved!.scene!;
    const origin = resolved!.origin!;
    const lay = layoutGeo(scene, 0, origin);
    const shapeStroke: Stroke = {
      id: 'geo-test-e2e',
      points: [{x: lay.ax, y: lay.ay}],
      color: '#111827',
      width: 3,
      typeset: {latex: '', text: scene.title, size: 20, w: lay.w, h: lay.h},
      shape: {
        kind: 'solid',
        title: scene.title,
        sketch: lay.sketch,
        geo: {scene, upTo: 0, origin, source: scene.title, fromInk: true},
      },
    };

    const {container} = render(
      <InlineShape
        stroke={shapeStroke}
        boardScale={1}
        picked={false}
        onChange={() => {}}
        onDelete={() => {}}
        onOpenFull={() => {}}
        onMoveStart={() => {}}
        onMove={() => {}}
        onMoveEnd={() => {}}
        onInteractStart={() => {}}
      />
    );

    // Kiểm tra nhãn độ dài hiển thị chính xác trong DOM SVG
    const measureNodes = Array.from(container.querySelectorAll('[data-testid="geo-pinned-measure"]')).map(
      (el) => el.textContent?.trim()
    );
    expect(measureNodes).toContain('6 cm');
    expect(measureNodes).toContain('2 cm');

    // Kiểm tra KHÔNG bịa tên đỉnh A/B/C/D trong SVG
    const allTexts = Array.from(container.querySelectorAll('svg text')).map((el) => el.textContent?.trim());
    for (const invented of ['A', 'B', 'C', 'D']) {
      expect(allTexts).not.toContain(invented);
    }

    // Đo trực tiếp độ dài các đường <line data-testid="edge-visible"> trong DOM SVG: tỉ lệ dài/ngắn phải đúng 3.0 ± 0.01!
    const lineLens = Array.from(container.querySelectorAll('line[data-testid="edge-visible"]')).map((el) => {
      const x1 = Number(el.getAttribute('x1'));
      const y1 = Number(el.getAttribute('y1'));
      const x2 = Number(el.getAttribute('x2'));
      const y2 = Number(el.getAttribute('y2'));
      return Math.hypot(x2 - x1, y2 - y1);
    });
    expect(lineLens.length).toBe(4);
    const maxL = Math.max(...lineLens);
    const minL = Math.min(...lineLens);
    expect(Math.abs(maxL / minL - 3.0)).toBeLessThan(1e-2);
  });
});

// =========================================================================
// NHÓM 6: E2E SMARTBOARDCANVAS QUA WEBSOCKET /ws/whiteboard-sync
// =========================================================================
class FakeWbSocket {
  static instances: FakeWbSocket[] = [];
  static OPEN = 1;
  url: string;
  readyState = FakeWbSocket.OPEN;
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: {data: string}) => void) | null = null;
  onclose: ((ev: unknown) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  constructor(url: string) {
    this.url = url;
    FakeWbSocket.instances.push(this);
  }
  send() {}
  close() {
    this.readyState = 3;
  }
  emit(payload: Record<string, unknown>) {
    this.onmessage?.({data: JSON.stringify(payload)});
  }
}

describe('Nhóm 6 — E2E SmartboardCanvas nhận nét vẽ phác + độ dài cạnh từ Bảng trắng qua WebSocket', () => {
  const origWS = globalThis.WebSocket;

  beforeEach(() => {
    FakeWbSocket.instances = [];
    (globalThis as unknown as {WebSocket: typeof FakeWbSocket}).WebSocket = FakeWbSocket;
    window.history.pushState({}, '', '/?channel=metric-e2e');
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.useRealTimers();
    (globalThis as unknown as {WebSocket: typeof WebSocket}).WebSocket = origWS;
    window.history.pushState({}, '', '/');
  });

  function sendStrokeOverWs(ws: FakeWbSocket, id: string, ptsBoard: Point[]) {
    const first = ptsBoard[0];
    ws.emit({type: 'stroke_start', id, x: first.x / 1200, y: first.y / 675, color: '#111827', width: 3});
    ws.emit({
      type: 'stroke_move',
      id,
      points: ptsBoard.slice(1).map((p) => ({x: p.x / 1200, y: p.y / 675})),
    });
    ws.emit({type: 'stroke_end', id});
  }

  it('6.01: vẽ hình chữ nhật phác gần vuông + viết "8 cm" dưới đáy & "2 cm" cạnh phải -> dừng tay 900ms tự dựng đúng tỉ lệ 4:1, không bịa đỉnh, Action-Only', async () => {
    vi.useFakeTimers();
    vi.spyOn(inkConvert, 'recognizeWithAi').mockImplementation(async (strokes) => {
      const box = inkConvert.bboxOfStrokes(strokes);
      const cy = (box.y0 + box.y1) * 0.5;
      const cx = (box.x0 + box.x1) * 0.5;
      const text = cy > 415 ? '8 cm' : cx > 575 ? '2 cm' : '';
      return text
        ? {engine: 'gemini', confidence: 0.96, ms: 12, lines: [{text, latex: text, confidence: 0.96, alternatives: []}]}
        : null;
    });

    const {container} = render(<SmartboardCanvas />);
    const ws = FakeWbSocket.instances.find((w) => w.url.includes('/ws/whiteboard-sync'));
    expect(ws).toBeDefined();

    // Giáo viên vẽ hình chữ nhật phác gần vuông (206×200 px ~ 1.03:1) trên bảng trắng
    const rectStrokes = polygonStrokes('r1', [
      {x: 360, y: 400},
      {x: 566, y: 400},
      {x: 566, y: 200},
      {x: 360, y: 200},
    ]);
    const botLbl = labelBlobStrokes('lb', 463, 434);
    const rightLbl = labelBlobStrokes('lr', 600, 300);

    await act(async () => {
      for (const st of [...rectStrokes, ...botLbl, ...rightLbl]) {
        sendStrokeOverWs(ws!, st.id, st.points);
      }
      await vi.advanceTimersByTimeAsync(2700);
    });

    // Kiểm tra hình dựng xuất hiện ngay trên SmartboardCanvas
    const shapeEl = container.querySelector('[data-testid="inline-shape"]');
    expect(shapeEl).not.toBeNull();
    expect(shapeEl?.getAttribute('data-title')).toBe('Hình chữ nhật');

    // Nhãn độ dài đúng "8 cm" & "2 cm"
    const measures = Array.from(container.querySelectorAll('[data-testid="geo-pinned-measure"]')).map((el) =>
      el.textContent?.trim()
    );
    expect(measures).toContain('8 cm');
    expect(measures).toContain('2 cm');

    // Đo trực tiếp độ dài pixel thật trong SVG: tỉ lệ dài / ngắn phải đúng 4.0 ± 0.01 (không còn 1.03:1 như phác tay!)
    const lineLens = Array.from(container.querySelectorAll('line[data-testid="edge-visible"]')).map((el) =>
      Math.hypot(
        Number(el.getAttribute('x2')) - Number(el.getAttribute('x1')),
        Number(el.getAttribute('y2')) - Number(el.getAttribute('y1'))
      )
    );
    expect(lineLens.length).toBe(4);
    expect(Math.abs(Math.max(...lineLens) / Math.min(...lineLens) - 4.0)).toBeLessThan(1e-2);

    // Không tự bịa tên đỉnh A/B/C/D
    const svgTexts = Array.from(shapeEl!.querySelectorAll('svg text')).map((el) => el.textContent?.trim());
    for (const invented of ['A', 'B', 'C', 'D']) {
      expect(svgTexts).not.toContain(invented);
    }

    // Tuân thủ Action-Only: không hiện banner AI nhận dạng
    expect(container.textContent).not.toContain('AI đã nhận ra');
  });

  it('6.02: khoanh tròn (gesture_detected) bao quanh tam giác phác đều + nhãn 6 cm & 2 cm -> dựng tam giác đúng tỉ lệ 3:1', async () => {
    vi.spyOn(inkConvert, 'recognizeWithAi').mockImplementation(async (strokes) => {
      const box = inkConvert.bboxOfStrokes(strokes);
      const cy = (box.y0 + box.y1) * 0.5;
      const text = cy > 430 ? '6 cm' : '2 cm';
      return {engine: 'gemini', confidence: 0.96, ms: 10, lines: [{text, latex: text, confidence: 0.96, alternatives: []}]};
    });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({detail: 'offline'}), {status: 503}));

    const {container} = render(<SmartboardCanvas />);
    const ws = FakeWbSocket.instances.find((w) => w.url.includes('/ws/whiteboard-sync'))!;

    const triStrokes = polygonStrokes('t1', [
      {x: 350, y: 420},
      {x: 570, y: 420},
      {x: 460, y: 230},
    ]);
    const botLbl = labelBlobStrokes('tb', 460, 452);
    const leftLbl = labelBlobStrokes('tl', 368, 315);

    await act(async () => {
      for (const st of [...triStrokes, ...botLbl, ...leftLbl]) {
        sendStrokeOverWs(ws, st.id, st.points);
      }
      ws.emit({
        type: 'gesture_detected',
        trace_id: 'tr-metric-1',
        gesture_id: 'g-metric-1',
        remove_stroke_id: 'lasso-1',
        remove_stroke_ids: ['lasso-1'],
        polygon: [
          [260 / 1200, 180 / 675],
          [640 / 1200, 180 / 675],
          [640 / 1200, 510 / 675],
          [260 / 1200, 510 / 675],
        ],
        bbox: {x: 260 / 1200, y: 180 / 675, w: 380 / 1200, h: 330 / 675},
      });
      for (let k = 0; k < 8; k++) await Promise.resolve();
      await new Promise((r) => setTimeout(r, 20));
    });

    const shapeEl = container.querySelector('[data-testid="inline-shape"]');
    expect(shapeEl).not.toBeNull();
    const measures = Array.from(container.querySelectorAll('[data-testid="geo-pinned-measure"]')).map((el) =>
      el.textContent?.trim()
    );
    expect(measures).toContain('6 cm');
    expect(measures).toContain('2 cm');

    const lineLens = Array.from(container.querySelectorAll('line[data-testid="edge-visible"]')).map((el) =>
      Math.hypot(
        Number(el.getAttribute('x2')) - Number(el.getAttribute('x1')),
        Number(el.getAttribute('y2')) - Number(el.getAttribute('y1'))
      )
    );
    expect(lineLens.length).toBe(3);
    // Cạnh dài nhất = 6 cm, cạnh ngắn nhất = 2 cm -> tỉ lệ đúng 3.0 ± 0.01
    expect(Math.abs(Math.max(...lineLens) / Math.min(...lineLens) - 3.0)).toBeLessThan(1e-2);
  });

  it('6.03: vẽ tam giác phác + ghi "5 cm" dưới đáy -> sau đó viết tiếp "2 cm" cạnh trái -> bảng thông minh tự cập nhật tỉ lệ 5:2', async () => {
    vi.useFakeTimers();
    vi.spyOn(inkConvert, 'recognizeWithAi').mockImplementation(async (strokes) => {
      const box = inkConvert.bboxOfStrokes(strokes);
      const cy = (box.y0 + box.y1) * 0.5;
      const text = cy > 410 ? '5 cm' : '2 cm';
      return {engine: 'gemini', confidence: 0.96, ms: 10, lines: [{text, latex: text, confidence: 0.96, alternatives: []}]};
    });

    const {container} = render(<SmartboardCanvas />);
    const ws = FakeWbSocket.instances.find((w) => w.url.includes('/ws/whiteboard-sync'))!;

    // Lượt 1: vẽ tam giác phác đều + ghi "5 cm" dưới cạnh đáy
    const tri = polygonStrokes('t2', [
      {x: 350, y: 420},
      {x: 570, y: 420},
      {x: 460, y: 230},
    ]);
    const botLbl = labelBlobStrokes('t2b', 460, 452);

    await act(async () => {
      for (const st of [...tri, ...botLbl]) {
        sendStrokeOverWs(ws, st.id, st.points);
      }
      await vi.advanceTimersByTimeAsync(2700);
    });

    let measures = Array.from(container.querySelectorAll('[data-testid="geo-pinned-measure"]')).map((el) =>
      el.textContent?.trim()
    );
    expect(measures).toContain('5 cm');

    // Lấy vị trí cạnh trái trên hình vừa dựng để viết thêm "2 cm" ngay sát cạnh trái
    const shapeEl = container.querySelector('[data-testid="inline-shape"]')!;
    const wrapper = shapeEl.firstElementChild as HTMLElement;
    const ox = parseFloat(wrapper.style.left || '0');
    const oy = parseFloat(wrapper.style.top || '0');
    const edges = Array.from(shapeEl.querySelectorAll('line[data-testid="edge-visible"]')).map((el) => ({
      x1: ox + Number(el.getAttribute('x1')),
      y1: oy + Number(el.getAttribute('y1')),
      x2: ox + Number(el.getAttribute('x2')),
      y2: oy + Number(el.getAttribute('y2')),
    }));
    // Cạnh trái có trung điểm x nhỏ nhất
    const leftEdge = edges.sort((a, b) => (a.x1 + a.x2) / 2 - (b.x1 + b.x2) / 2)[0];
    const leftMid = {x: (leftEdge.x1 + leftEdge.x2) / 2 - 22, y: (leftEdge.y1 + leftEdge.y2) / 2};

    // Lượt 2: giáo viên viết thêm "2 cm" bên cạnh trái của hình vừa dựng
    const leftLbl = labelBlobStrokes('t2l', leftMid.x, leftMid.y);
    await act(async () => {
      for (const st of leftLbl) {
        sendStrokeOverWs(ws, st.id, st.points);
      }
      await vi.advanceTimersByTimeAsync(2700);
    });

    measures = Array.from(container.querySelectorAll('[data-testid="geo-pinned-measure"]')).map((el) =>
      el.textContent?.trim()
    );
    expect(measures).toContain('5 cm');
    expect(measures).toContain('2 cm');

    const lineLens = Array.from(container.querySelectorAll('line[data-testid="edge-visible"]')).map((el) =>
      Math.hypot(
        Number(el.getAttribute('x2')) - Number(el.getAttribute('x1')),
        Number(el.getAttribute('y2')) - Number(el.getAttribute('y1'))
      )
    );
    expect(lineLens.length).toBe(3);
    // Tỉ lệ cạnh đáy (5 cm) / cạnh trái (2 cm) đúng 2.5 ± 0.01
    expect(Math.abs(Math.max(...lineLens) / Math.min(...lineLens) - 2.5)).toBeLessThan(1e-2);
  });

  it('6.04: beautifyGeometryStrokes giữ đúng vị trí & kích thước pixel thật (không co tam giác về 0,0)', () => {
    const tri = polygonStrokes('b-tri', [
      {x: 320, y: 420},
      {x: 560, y: 420},
      {x: 320, y: 200},
    ]);
    const res = beautifyGeometryStrokes(tri);
    expect(res).not.toBeNull();
    const pts = res!.strokes[0].points;
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(150);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(150);
    expect(Math.min(...xs)).toBeGreaterThan(200);
    expect(Math.min(...ys)).toBeGreaterThan(100);
  });

  it('6.05: đúng kịch bản ảnh chụp thật — tam giác ABC ghi 3, 4, 5 không kèm đơn vị vẫn dựng tam giác vuông đúng tỉ lệ 3:4:5', async () => {
    const tri = polygonStrokes('real-tri', [
      {x: 350, y: 430},
      {x: 570, y: 430},
      {x: 350, y: 210},
    ]);
    const lbl3 = labelBlobStrokes('real-3', 310, 320); // bên trái (AC)
    const lbl4 = labelBlobStrokes('real-4', 460, 465); // dưới đáy (AB)
    const lbl5 = labelBlobStrokes('real-5', 490, 295); // cạnh huyền (BC)
    const lblA = labelBlobStrokes('real-A', 325, 455); // chữ đỉnh A (không phải số)
    const lblB = labelBlobStrokes('real-B', 600, 450); // chữ đỉnh B
    const lblC = labelBlobStrokes('real-C', 345, 175); // chữ đỉnh C

    const resolved = await resolveScaledSketchFromInk(
      [...tri, ...lbl3, ...lbl4, ...lbl5, ...lblA, ...lblB, ...lblC],
      async (cl) => {
        if (cl.some((s) => s.id.startsWith('real-3'))) return '3';
        if (cl.some((s) => s.id.startsWith('real-4'))) return '4';
        if (cl.some((s) => s.id.startsWith('real-5'))) return '5';
        if (cl.some((s) => s.id.startsWith('real-A'))) return 'A';
        if (cl.some((s) => s.id.startsWith('real-B'))) return 'B';
        if (cl.some((s) => s.id.startsWith('real-C'))) return 'C';
        return null;
      }
    );

    expect(resolved).not.toBeNull();
    expect(resolved!.ok).toBe(true);
    const edgesPx = measureRenderedEdgesPx(resolved!.scene!, resolved!.origin!);
    const lens = [edgesPx.get('AB')!, edgesPx.get('BC')!, edgesPx.get('CA')!].sort((a, b) => a - b);
    expect(Math.abs(lens[0] / lens[2] - 0.6)).toBeLessThan(1e-2);
    expect(Math.abs(lens[1] / lens[2] - 0.8)).toBeLessThan(1e-2);
    expect(resolved!.scene!.title).toBe('Tam giác vuông');
  });

  it('6.06: chữ cái B ở góc đỉnh bị OCR nhầm thành "8" vẫn bị loại bởi bộ lọc vertex -> giữ đúng tam giác vuông 3:4', async () => {
    const tri = polygonStrokes('vtx-tri', [
      {x: 350, y: 430},
      {x: 570, y: 430},
      {x: 350, y: 210},
    ]);
    const lbl3 = labelBlobStrokes('vtx-3', 310, 320); // giữa cạnh trái AC
    const lbl4 = labelBlobStrokes('vtx-4', 460, 465); // giữa cạnh đáy AB
    const lblA = labelBlobStrokes('vtx-A', 325, 455); // góc A
    const lblB = labelBlobStrokes('vtx-B', 595, 455); // góc B (giả lập OCR đọc nhầm thành '8'!)
    const lblC = labelBlobStrokes('vtx-C', 345, 175); // góc C

    const analyzed = analyzeSketchWithDimensions([...tri, ...lbl3, ...lbl4, ...lblA, ...lblB, ...lblC])!;
    const bCluster = analyzed.labelClusters.find((c) => c.strokes.some((s) => s.id.startsWith('vtx-B')))!;
    expect(bCluster.role).toBe('vertex');

    const resolved = await resolveScaledSketchFromInk(
      [...tri, ...lbl3, ...lbl4, ...lblA, ...lblB, ...lblC],
      async (cl) => {
        if (cl.some((s) => s.id.startsWith('vtx-3'))) return '3';
        if (cl.some((s) => s.id.startsWith('vtx-4'))) return '4';
        if (cl.some((s) => s.id.startsWith('vtx-B'))) return '8'; // giả lập lỗi OCR B -> 8!
        return null;
      }
    );

    expect(resolved).not.toBeNull();
    expect(resolved!.ok).toBe(true);
    const edgesPx = measureRenderedEdgesPx(resolved!.scene!, resolved!.origin!);
    const measures = (resolved!.scene!.measures ?? []).map((m) => m.valueCm);
    expect(measures).toContain(3);
    expect(measures).toContain(4);
    expect(measures).not.toContain(8);
    expect(Math.abs(edgesPx.get('CA')! / edgesPx.get('AB')! - 3 / 4)).toBeLessThan(1e-2);
  });

  it('6.07: giữ đúng nhãn đỉnh A, B, C do giáo viên viết (kể cả tên tùy chọn M, N, P), xóa nét chữ tay cũ và không bịa đỉnh chưa viết', async () => {
    const tri = polygonStrokes('lbl-tri', [
      {x: 350, y: 430},
      {x: 570, y: 430},
      {x: 350, y: 210},
    ]);
    const lbl3 = labelBlobStrokes('lbl-3', 310, 320); // cạnh trái
    const lbl4 = labelBlobStrokes('lbl-4', 460, 465); // cạnh đáy
    const lblA = labelBlobStrokes('lbl-A', 325, 455); // góc dưới-trái
    const lblB = labelBlobStrokes('lbl-B', 595, 455); // góc dưới-phải
    const lblC = labelBlobStrokes('lbl-C', 345, 175); // góc trên-trái

    const resolved = await resolveScaledSketchFromInk(
      [...tri, ...lbl3, ...lbl4, ...lblA, ...lblB, ...lblC],
      async (cl) => {
        if (cl.some((s) => s.id.startsWith('lbl-3'))) return '3';
        if (cl.some((s) => s.id.startsWith('lbl-4'))) return '4';
        return null;
      },
      {
        ocrVertexCluster: async (cl) => {
          if (cl.some((s) => s.id.startsWith('lbl-A'))) return 'A';
          if (cl.some((s) => s.id.startsWith('lbl-B'))) return 'B';
          if (cl.some((s) => s.id.startsWith('lbl-C'))) return 'C';
          return null;
        },
      }
    );

    expect(resolved).not.toBeNull();
    expect(resolved!.ok).toBe(true);
    // Cả 3 nét chữ tay A, B, C đã được đưa vào replaceIds để thay bằng chữ in đẹp đúng góc mới
    for (const s of [...lblA, ...lblB, ...lblC]) {
      expect(resolved!.replaceIds.has(s.id)).toBe(true);
    }
    const fig = renderScene(resolved!.scene!);
    expect(fig.labels).toContain('A');
    expect(fig.labels).toContain('B');
    expect(fig.labels).toContain('C');
    // Tỉ lệ vẫn chuẩn 3:4
    const edgesPx = measureRenderedEdgesPx(resolved!.scene!, resolved!.origin!);
    expect(Math.abs(edgesPx.get('CA')! / edgesPx.get('AB')! - 3 / 4)).toBeLessThan(1e-2);
  });

  it('6.08: kiến trúc 1-call Vision — JSON trả về tam giác vuông ABC (3, 4) -> dựng đúng tỉ lệ 3:4, đúng A/B/C và không bịa nhãn', () => {
    const res = solveScaledFromVisionAnalysis(
      {
        is_geometry: true,
        shape: 'triangle_right',
        vertices: [
          {label: 'A', x: 0.2, y: 0.8},
          {label: 'B', x: 0.85, y: 0.78},
          {label: 'C', x: 0.2, y: 0.2},
        ],
        edges: [
          {from: 0, to: 1, length: 4, unit: ''},
          {from: 0, to: 2, length: 3, unit: ''},
          {from: 1, to: 2, length: null, unit: ''},
        ],
        circle: null,
      },
      {x0: 250, y0: 150, x1: 650, y1: 500}
    );

    expect(res).not.toBeNull();
    expect(res!.ok).toBe(true);
    expect(res!.scene!.title).toBe('Tam giác vuông');

    const fig = renderScene(res!.scene!);
    expect(fig.labels).toContain('A');
    expect(fig.labels).toContain('B');
    expect(fig.labels).toContain('C');

    const edgesPx = measureRenderedEdgesPx(res!.scene!, res!.origin!);
    expect(Math.abs(edgesPx.get('CA')! / edgesPx.get('AB')! - 3 / 4)).toBeLessThan(1e-2);

    const measures = (res!.scene!.measures ?? []).map((m) => `${m.valueCm}${m.unit ? ` ${m.unit}` : ''}`);
    expect(measures).toContain('3');
    expect(measures).toContain('4');
  });

  it('6.09: kiến trúc 1-call Vision — hình không có nhãn đỉnh (label: "") không tự bịa A/B/C', () => {
    const res = solveScaledFromVisionAnalysis(
      {
        is_geometry: true,
        shape: 'rectangle',
        vertices: [
          {label: '', x: 0.2, y: 0.8},
          {label: '', x: 0.8, y: 0.8},
          {label: '', x: 0.8, y: 0.2},
          {label: '', x: 0.2, y: 0.2},
        ],
        edges: [
          {from: 0, to: 1, length: 8, unit: 'cm'},
          {from: 1, to: 2, length: 20, unit: 'mm'},
        ],
        circle: null,
      },
      {x0: 300, y0: 180, x1: 620, y1: 460}
    );
    expect(res?.ok).toBe(true);
    const fig = renderScene(res!.scene!);
    expect(fig.labels.every((l) => l === '')).toBe(true);
    const edgesPx = measureRenderedEdgesPx(res!.scene!, res!.origin!);
    expect(Math.abs(edgesPx.get('AB')! / edgesPx.get('BC')! - 4.0)).toBeLessThan(1e-2);
  });

  it('6.10: đúng ảnh chụp thật — tam giác ABC kèm đường cao AH ⊥ BC có nhãn H -> dựng đủ A, B, C, H và AH vuông góc BC', () => {
    const res = solveScaledFromVisionAnalysis(
      {
        is_geometry: true,
        shape: 'triangle',
        vertices: [
          {label: 'B', x: 0.2, y: 0.78},
          {label: 'C', x: 0.82, y: 0.78},
          {label: 'A', x: 0.45, y: 0.2},
        ],
        edges: [
          {from: 0, to: 1, length: null, unit: ''},
          {from: 1, to: 2, length: null, unit: ''},
          {from: 2, to: 0, length: null, unit: ''},
        ],
        constructions: [
          {kind: 'altitude', from: 2, to_from: 0, to_to: 1, label: 'H'},
        ],
        circle: null,
      },
      {x0: 220, y0: 140, x1: 660, y1: 500}
    );

    expect(res?.ok).toBe(true);
    const sc = res!.scene!;
    const fig = renderScene(sc);
    for (const lbl of ['A', 'B', 'C', 'H']) {
      expect(fig.labels).toContain(lbl);
    }
    expect(sc.aux.length).toBe(1);
    const A = sc.pts['A'];
    const B = sc.pts['B'];
    const C = sc.pts['C'];
    const H = sc.pts['H'];
    const u = {x: A[0] - H[0], y: A[1] - H[1]};
    const v = {x: C[0] - B[0], y: C[1] - B[1]};
    const dot = (u.x * v.x + u.y * v.y) / (Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y));
    expect(Math.abs(dot)).toBeLessThan(1e-3);
  });
});

