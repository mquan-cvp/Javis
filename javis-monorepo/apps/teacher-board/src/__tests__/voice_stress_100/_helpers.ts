import {expect} from 'vitest';
import type {GeoScene} from '../../utils/geometryProblem';
import {boxesOverlap, DEFAULT_BOARD_BOUNDS, type BoardGeoFigure} from '../../utils/geoMulti';
import {layoutGeo, type GeoLayout} from '../../utils/geoTools';
import {defaultLabelOffset} from '../../utils/geoLabels';

export function pxPoint(scene: GeoScene, name: string, origin = {x: 440, y: 140}): {x: number; y: number} {
  const L = layoutGeo(scene, scene.parts.length - 1, origin);
  const idx = L.sketch.names?.indexOf(name) ?? -1;
  expect(idx, `Không tìm thấy đỉnh ${name} trong sketch`).toBeGreaterThanOrEqual(0);
  return L.sketch.verts[idx];
}

export function pxPointFromLayout(L: GeoLayout, name: string): {x: number; y: number} {
  const idx = L.sketch.names?.indexOf(name) ?? -1;
  expect(idx, `Không tìm thấy đỉnh ${name} trong layout`).toBeGreaterThanOrEqual(0);
  return L.sketch.verts[idx];
}

export function distPx(scene: GeoScene, a: string, b: string): number {
  const pa = pxPoint(scene, a);
  const pb = pxPoint(scene, b);
  return Math.hypot(pa.x - pb.x, pa.y - pb.y);
}

export function distPxLayout(L: GeoLayout, a: string, b: string): number {
  const pa = pxPointFromLayout(L, a);
  const pb = pxPointFromLayout(L, b);
  return Math.hypot(pa.x - pb.x, pa.y - pb.y);
}

export function dotPx(scene: GeoScene, a: string, b: string, c: string, d: string): number {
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

export function dist3D(scene: GeoScene, a: string, b: string): number {
  const pa = scene.pts[a];
  const pb = scene.pts[b];
  expect(pa && pb, `Thiếu điểm ${a} hoặc ${b}`).toBeTruthy();
  return Math.hypot(pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]);
}

export function dot3D(scene: GeoScene, a: string, b: string, c: string, d: string): number {
  const pa = scene.pts[a];
  const pb = scene.pts[b];
  const pc = scene.pts[c];
  const pd = scene.pts[d];
  expect(pa && pb && pc && pd, `Thiếu điểm để tính dot3D`).toBeTruthy();
  const u = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]];
  const v = [pd[0] - pc[0], pd[1] - pc[1], pd[2] - pc[2]];
  const denom = Math.max(1e-9, Math.hypot(...u) * Math.hypot(...v));
  return (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / denom;
}

export function assertFiniteScene(scene: GeoScene): void {
  for (const [k, v] of Object.entries(scene.pts)) {
    expect(Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2]), `Tọa độ ${k} không hữu hạn`).toBe(true);
  }
  for (const c of scene.circles ?? []) {
    expect(Number.isFinite(c.r) && c.r > 0, `Bán kính đường tròn không hợp lệ: ${c.r}`).toBe(true);
    expect(c.center.every(Number.isFinite), 'Tâm đường tròn không hữu hạn').toBe(true);
  }
}

export function assertNonOverlappingBoxes(figures: BoardGeoFigure[], bounds = DEFAULT_BOARD_BOUNDS): void {
  for (const f of figures) {
    assertFiniteScene(f.scene);
    expect(f.box.x0, `x0=${f.box.x0} ngoài khung`).toBeGreaterThanOrEqual(bounds.x0 - 2);
    expect(f.box.x1, `x1=${f.box.x1} ngoài khung`).toBeLessThanOrEqual(bounds.x1 + 2);
    expect(f.box.y0, `y0=${f.box.y0} ngoài khung`).toBeGreaterThanOrEqual(bounds.y0 - 2);
    expect(f.box.y1, `y1=${f.box.y1} ngoài khung`).toBeLessThanOrEqual(bounds.y1 + 2);
  }
  for (let i = 0; i < figures.length; i++) {
    for (let j = i + 1; j < figures.length; j++) {
      expect(
        boxesOverlap(figures[i].box, figures[j].box, 0),
        `Hình ${figures[i].scene.title} và ${figures[j].scene.title} bị chồng lấn`,
      ).toBe(false);
    }
  }
}

export function assertReadableLayout(
  scene: GeoScene,
  opts: {minVertDist?: number; minLabelDist?: number; expectHidden?: boolean} = {},
): GeoLayout {
  assertFiniteScene(scene);
  const L = layoutGeo(scene, scene.parts.length - 1, {x: 440, y: 140});
  expect(L.w).toBeGreaterThanOrEqual(60);
  expect(L.w).toBeLessThanOrEqual(980);
  expect(L.h).toBeGreaterThanOrEqual(60);
  expect(L.h).toBeLessThanOrEqual(760);
  const sk = L.sketch;
  for (const p of sk.verts) {
    expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
  }
  if (opts.expectHidden) {
    const hasDashed = sk.edges.some((e) => e.hidden) || (sk.curves ?? []).some((c) => c.dashed);
    expect(hasDashed, `Thiếu nét đứt cạnh khuất 3D cho ${scene.title}`).toBe(true);
  }
  const minV = opts.minVertDist ?? 8;
  const minL = opts.minLabelDist ?? 5;
  const namedIdx: number[] = [];
  const labelPos: {name: string; x: number; y: number}[] = [];
  for (let i = 0; i < sk.verts.length; i++) {
    const lbl = sk.labels[i];
    if (!lbl) continue;
    namedIdx.push(i);
    const off = defaultLabelOffset(sk.verts, sk.edges, i, sk.curves ?? []);
    expect(Number.isFinite(off.x) && Number.isFinite(off.y)).toBe(true);
    labelPos.push({name: lbl, x: sk.verts[i].x + off.x, y: sk.verts[i].y + off.y});
  }
  for (let i = 0; i < namedIdx.length; i++) {
    for (let j = i + 1; j < namedIdx.length; j++) {
      const d = Math.hypot(sk.verts[namedIdx[i]].x - sk.verts[namedIdx[j]].x, sk.verts[namedIdx[i]].y - sk.verts[namedIdx[j]].y);
      expect(d, `Đỉnh ${sk.labels[namedIdx[i]]}-${sk.labels[namedIdx[j]]} quá sát (${d.toFixed(1)}px)`).toBeGreaterThanOrEqual(minV);
    }
  }
  for (let i = 0; i < labelPos.length; i++) {
    for (let j = i + 1; j < labelPos.length; j++) {
      const d = Math.hypot(labelPos[i].x - labelPos[j].x, labelPos[i].y - labelPos[j].y);
      expect(d, `Nhãn ${labelPos[i].name}-${labelPos[j].name} đè nhau (${d.toFixed(1)}px)`).toBeGreaterThanOrEqual(minL);
    }
  }
  return L;
}

export function findMeasure(scene: GeoScene, a: string, b: string) {
  const k = [a, b].sort().join('');
  return (scene.measures ?? []).find((m) => m.kind === 'dist' && m.pts.slice().sort().join('') === k);
}
