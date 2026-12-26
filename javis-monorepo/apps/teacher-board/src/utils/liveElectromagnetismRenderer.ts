import {
  computeLiveInsertionRatio,
  type LivePhysicalEntity,
  type LivePhysicsInteractionMessage,
} from './livePhysicsTypes';

export interface ElectromagnetismState {
  coreCenter: { x: number; y: number } | null;
  coreSize: { w: number; h: number };
  coreVisible: boolean;
  coreIsVirtual: boolean;
  insertionRatio: number;
  magneticFluxChange: number;
  galvoNeedle: number;
  galvoVel: number;
  fieldPhase: number;
  currentPhase: number;
  targetInsertionRatio: number;
  targetFluxChange: number;
  targetCoreCenter: { x: number; y: number } | null;
  lastStreamAt: number;
}

const DOMAIN_ROWS = 3;
const DOMAIN_COLS = 6;

const DOMAIN_SEED_ANGLES: number[] = Array.from({ length: DOMAIN_ROWS * DOMAIN_COLS }, (_, idx) => {
  const s = Math.sin(idx * 12.9898 + 78.233) * 43758.5453;
  const frac = s - Math.floor(s);
  return (frac * 2 - 1) * Math.PI;
});

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function lerpAngle(from: number, to: number, t: number): number {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return from + diff * t;
}

export function createElectromagnetismState(): ElectromagnetismState {
  return {
    coreCenter: null,
    coreSize: { w: 0.14, h: 0.055 },
    coreVisible: false,
    coreIsVirtual: false,
    insertionRatio: 0,
    magneticFluxChange: 0,
    galvoNeedle: 0,
    galvoVel: 0,
    fieldPhase: 0,
    currentPhase: 0,
    targetInsertionRatio: 0,
    targetFluxChange: 0,
    targetCoreCenter: null,
    lastStreamAt: 0,
  };
}

export function applyPhysicsStreamToEMState(
  state: ElectromagnetismState,
  msg: LivePhysicsInteractionMessage,
  nowMs: number
): void {
  state.lastStreamAt = nowMs;
  if (msg.isVirtual) {
    if (msg.isActive) {
      state.coreVisible = true;
      state.coreIsVirtual = true;
      state.targetCoreCenter = { ...msg.position };
      if (msg.virtualSize) state.coreSize = { ...msg.virtualSize };
      if (!state.coreCenter) state.coreCenter = { ...msg.position };
      state.targetInsertionRatio = clamp(msg.insertionRatio, 0, 1);
      state.targetFluxChange = clamp(msg.magneticFluxChange, -1.5, 1.5);
    } else {
      state.coreVisible = false;
      state.coreIsVirtual = false;
      state.targetCoreCenter = null;
      state.targetInsertionRatio = 0;
      state.targetFluxChange = 0;
    }
  } else {
    state.coreVisible = true;
    state.coreIsVirtual = false;
    state.targetCoreCenter = { ...msg.position };
    if (!state.coreCenter) state.coreCenter = { ...msg.position };
    state.targetInsertionRatio = clamp(msg.insertionRatio, 0, 1);
    state.targetFluxChange = msg.isActive ? clamp(msg.magneticFluxChange, -1.5, 1.5) : 0;
  }
}

export function stepElectromagnetismState(
  state: ElectromagnetismState,
  entities: LivePhysicalEntity[],
  dt: number,
  nowMs: number
): void {
  const coil = entities.find((e) => e.type === 'COIL');
  const realCore = entities.find((e) => e.type === 'IRON_CORE');

  if (!state.coreIsVirtual) {
    if (realCore) {
      state.coreVisible = true;
      state.coreSize = { w: realCore.bounds.w, h: realCore.bounds.h };
      if (!state.targetCoreCenter) state.targetCoreCenter = { ...realCore.center };
      if (!state.coreCenter) state.coreCenter = { ...realCore.center };
      if (nowMs - state.lastStreamAt > 120) {
        state.targetCoreCenter = { ...realCore.center };
        state.targetInsertionRatio = coil ? computeLiveInsertionRatio(realCore.bounds, coil.bounds) : 0;
        state.targetFluxChange = 0;
      }
    } else {
      state.coreVisible = false;
      state.targetCoreCenter = null;
      state.coreCenter = null;
      state.targetInsertionRatio = 0;
      state.targetFluxChange = 0;
    }
  } else if (nowMs - state.lastStreamAt > 600) {
    state.coreVisible = false;
    state.coreIsVirtual = false;
    state.targetInsertionRatio = 0;
    state.targetFluxChange = 0;
  }

  const kPos = 1 - Math.exp(-dt * 24);
  const kVal = 1 - Math.exp(-dt * 14);

  if (state.coreCenter && state.targetCoreCenter) {
    state.coreCenter.x = lerp(state.coreCenter.x, state.targetCoreCenter.x, kPos);
    state.coreCenter.y = lerp(state.coreCenter.y, state.targetCoreCenter.y, kPos);
  }
  state.insertionRatio = lerp(state.insertionRatio, state.targetInsertionRatio, kVal);
  state.magneticFluxChange = lerp(state.magneticFluxChange, state.targetFluxChange, kVal);
  if (Math.abs(state.magneticFluxChange) < 0.004) state.magneticFluxChange = 0;

  const targetDeflection = clamp(state.magneticFluxChange * 0.95, -1, 1);
  const accel = (targetDeflection - state.galvoNeedle) * 140 - state.galvoVel * 16;
  state.galvoVel += accel * dt;
  state.galvoNeedle = clamp(state.galvoNeedle + state.galvoVel * dt, -1.08, 1.08);
  if (Math.abs(targetDeflection) < 0.01 && Math.abs(state.galvoNeedle) < 0.005 && Math.abs(state.galvoVel) < 0.01) {
    state.galvoNeedle = 0;
    state.galvoVel = 0;
  }

  state.fieldPhase = (state.fieldPhase + dt * (0.28 + state.insertionRatio * 0.55)) % 1;
  if (Math.abs(state.magneticFluxChange) > 0.05) {
    state.currentPhase = (state.currentPhase + dt * state.magneticFluxChange * 1.45) % 1;
    if (state.currentPhase < 0) state.currentPhase += 1;
  }
}

function evalCubicBezier(
  p0: { x: number; y: number },
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  p3: { x: number; y: number },
  t: number
): { x: number; y: number; dx: number; dy: number } {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return {
    x: mt2 * mt * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t2 * t * p3.x,
    y: mt2 * mt * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t2 * t * p3.y,
    dx: 3 * mt2 * (p1.x - p0.x) + 6 * mt * t * (p2.x - p1.x) + 3 * t2 * (p3.x - p2.x),
    dy: 3 * mt2 * (p1.y - p0.y) + 6 * mt * t * (p2.y - p1.y) + 3 * t2 * (p3.y - p2.y),
  };
}

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  size: number,
  color: string
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(size, 0);
  ctx.lineTo(-size * 0.75, -size * 0.58);
  ctx.lineTo(-size * 0.35, 0);
  ctx.lineTo(-size * 0.75, size * 0.58);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function renderElectromagnetismScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  entities: LivePhysicalEntity[],
  state: ElectromagnetismState
): boolean {
  const coils = entities.filter((e) => e.type === 'COIL');
  const hasRealCore = entities.some((e) => e.type === 'IRON_CORE');
  if (coils.length === 0 && !hasRealCore) return false;

  const coil = coils[0];
  if (!coil && state.coreVisible && state.coreCenter) {
    const cx = state.coreCenter.x * w;
    const cy = state.coreCenter.y * h;
    const bw = Math.max(110, state.coreSize.w * w);
    const bh = Math.max(46, state.coreSize.h * h);
    drawIronCoreWithDomains(ctx, cx, cy, bw, bh, 0, false);
    return true;
  }
  if (!coil) return false;

  const horizontal = coil.properties.orientation !== 'vertical';
  const turns = Math.max(5, Math.min(9, Number(coil.properties.turns || 6)));
  const coilCx = coil.center.x * w;
  const coilCy = coil.center.y * h;
  const coilLen = Math.max(190, Math.min(w * 0.48, (horizontal ? coil.bounds.w * w : coil.bounds.h * h) * 1.08));
  const coilRad = Math.max(44, Math.min(h * 0.16, (horizontal ? coil.bounds.h * h : coil.bounds.w * w) * 0.54));

  const insertion = clamp(state.insertionRatio, 0, 1);
  const fluxChange = state.magneticFluxChange;
  const hasInducedCurrent = Math.abs(fluxChange) > 0.05;

  ctx.save();
  ctx.translate(coilCx, coilCy);
  if (!horizontal) ctx.rotate(Math.PI / 2);

  const halfL = coilLen / 2;
  const pitch = coilLen / turns;
  const loopRx = Math.max(14, pitch * 0.42);
  const loopRy = coilRad;

  if (state.coreVisible) {
    ctx.save();
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = 'rgba(2, 132, 199, 0.35)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-halfL * 1.85, 0);
    ctx.lineTo(halfL * 1.85, 0);
    ctx.stroke();
    ctx.restore();
  }

  // Layer 1: Back dark copper windings (#92400e)
  drawCoilHalfLayer(ctx, turns, halfL, pitch, loopRx, loopRy, 'back', hasInducedCurrent, fluxChange, state.currentPhase);

  // Layer 2: Iron Core + 3x6 Magnetic Domains (slides INSIDE solenoid!)
  if (state.coreVisible && state.coreCenter) {
    const rawDx = (state.coreCenter.x - coil.center.x) * w;
    const rawDy = (state.coreCenter.y - coil.center.y) * h;
    const localCx = horizontal ? rawDx : rawDy;
    const localCy = horizontal ? rawDy : -rawDx;
    const coreW = Math.max(120, Math.min(coilLen * 0.92, horizontal ? state.coreSize.w * w : state.coreSize.h * h));
    const coreH = Math.max(38, Math.min(loopRy * 1.32, horizontal ? state.coreSize.h * h : state.coreSize.w * w));
    drawIronCoreWithDomains(ctx, localCx, localCy, coreW, coreH, insertion, state.coreIsVirtual);
  }

  // Layer 3: Front metallic gold-copper windings (#f59e0b) over Iron Core
  drawCoilHalfLayer(ctx, turns, halfL, pitch, loopRx, loopRy, 'front', hasInducedCurrent, fluxChange, state.currentPhase);

  // Layer 4: 8 Symmetric Dynamic Bezier Magnetic Field Lines
  drawMagneticFieldLines(ctx, halfL, loopRy, insertion, state.fieldPhase);

  // Layer 5: Pole Badges N (red) & S (blue)
  drawPoleBadge(ctx, halfL + 28, -loopRy - 14, 'N', '#ef4444');
  drawPoleBadge(ctx, -halfL - 28, -loopRy - 14, 'S', '#3b82f6');

  ctx.restore();

  // Layer 6: 2D Analog Galvanometer with connecting copper leads
  const galvoX = clamp(coilCx, 140, w - 140);
  const galvoY = clamp(coilCy + (horizontal ? loopRy + 115 : halfL + 105), 140, h - 86);
  drawGalvanometerWithLeads(
    ctx,
    coilCx,
    coilCy,
    halfL,
    loopRy,
    horizontal,
    galvoX,
    galvoY,
    state.galvoNeedle,
    hasInducedCurrent,
    fluxChange,
    state.currentPhase
  );

  // Layer 7: Telemetry Card
  drawElectromagnetismTelemetry(ctx, w, insertion, fluxChange, hasInducedCurrent);

  return true;
}

function drawCoilHalfLayer(
  ctx: CanvasRenderingContext2D,
  turns: number,
  halfL: number,
  pitch: number,
  rx: number,
  ry: number,
  half: 'back' | 'front',
  hasInducedCurrent: boolean,
  fluxChange: number,
  currentPhase: number
): void {
  const startAngle = half === 'back' ? Math.PI * 0.5 : -Math.PI * 0.5;
  const endAngle = half === 'back' ? Math.PI * 1.5 : Math.PI * 0.5;

  for (let i = 0; i < turns; i++) {
    const cx = -halfL + pitch * (i + 0.5);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.ellipse(cx, 0, rx, ry, 0, startAngle, endAngle, false);

    if (half === 'back') {
      ctx.strokeStyle = '#5c2808';
      ctx.lineWidth = 11;
      ctx.stroke();
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 7.5;
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 12;
      ctx.stroke();
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 8.2;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(254, 243, 199, 0.72)';
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }

    if (hasInducedCurrent) {
      const intensity = clamp(Math.abs(fluxChange) / 0.9, 0.25, 1);
      for (let p = 0; p < 2; p++) {
        const u = (currentPhase + p * 0.5 + i * 0.17) % 1;
        const angle = startAngle + (endAngle - startAngle) * u;
        const px = cx + Math.cos(angle) * rx;
        const py = Math.sin(angle) * ry;
        ctx.save();
        ctx.fillStyle = half === 'front' ? `rgba(2, 132, 199, ${0.95 * intensity})` : `rgba(14, 165, 233, ${0.55 * intensity})`;
        ctx.shadowColor = 'rgba(2, 132, 199, 0.55)';
        ctx.shadowBlur = half === 'front' ? 8 : 4;
        ctx.beginPath();
        ctx.arc(px, py, half === 'front' ? 4.4 : 2.8, 0, Math.PI * 2);
        ctx.fill();
        if (half === 'front') {
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(px, py, 1.7, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }
    ctx.restore();
  }
}

function drawIronCoreWithDomains(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  barW: number,
  barH: number,
  insertion: number,
  isVirtual: boolean
): void {
  const x0 = cx - barW / 2;
  const y0 = cy - barH / 2;
  const radius = Math.min(8, barH * 0.2);

  ctx.save();
  if (isVirtual) ctx.globalAlpha = 0.92;

  const grad = ctx.createLinearGradient(0, y0, 0, y0 + barH);
  grad.addColorStop(0, '#475569');
  grad.addColorStop(0.28, '#cbd5e1');
  grad.addColorStop(0.55, '#94a3b8');
  grad.addColorStop(0.85, '#475569');
  grad.addColorStop(1, '#334155');

  ctx.beginPath();
  ctx.roundRect(x0, y0, barW, barH, radius);
  ctx.fillStyle = grad;
  ctx.fill();

  if (insertion > 0.1) {
    ctx.shadowColor = `rgba(56, 189, 248, ${(insertion * 0.7).toFixed(3)})`;
    ctx.shadowBlur = 16 * insertion;
  }
  ctx.lineWidth = isVirtual ? 1.8 : 2;
  ctx.strokeStyle = insertion > 0.35 ? '#7dd3fc' : '#cbd5e1';
  if (isVirtual) ctx.setLineDash([6, 4]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.shadowBlur = 0;

  const alignFactor = Math.pow(clamp(insertion, 0, 1), 0.75);
  const padX = barW * 0.08;
  const padY = barH * 0.14;
  const cellW = (barW - padX * 2) / DOMAIN_COLS;
  const cellH = (barH - padY * 2) / DOMAIN_ROWS;
  const arrowLen = Math.min(cellW * 0.62, cellH * 0.78, 14);

  for (let r = 0; r < DOMAIN_ROWS; r++) {
    for (let c = 0; c < DOMAIN_COLS; c++) {
      const idx = r * DOMAIN_COLS + c;
      const dx = x0 + padX + (c + 0.5) * cellW;
      const dy = y0 + padY + (r + 0.5) * cellH;
      const angle = lerpAngle(DOMAIN_SEED_ANGLES[idx], 0, alignFactor);

      ctx.save();
      ctx.translate(dx, dy);
      ctx.rotate(angle);
      ctx.strokeStyle = alignFactor > 0.45 ? '#0c4a6e' : '#1e293b';
      ctx.lineWidth = 1.6 + alignFactor * 0.6;
      ctx.beginPath();
      ctx.moveTo(-arrowLen * 0.5, 0);
      ctx.lineTo(arrowLen * 0.45, 0);
      ctx.stroke();

      ctx.fillStyle = alignFactor > 0.45 ? '#0284c7' : '#334155';
      ctx.beginPath();
      ctx.moveTo(arrowLen * 0.58, 0);
      ctx.lineTo(arrowLen * 0.14, -arrowLen * 0.24);
      ctx.lineTo(arrowLen * 0.14, arrowLen * 0.24);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('Fe', x0 + 6, y0 + 4);
  ctx.restore();
}

function drawMagneticFieldLines(
  ctx: CanvasRenderingContext2D,
  halfL: number,
  loopRy: number,
  insertion: number,
  fieldPhase: number
): void {
  const tiers = [0.22, 0.48, 0.74, 1.0];
  const pinch = 1 - insertion * 0.42;
  const lineWidth = 1.35 + insertion * 1.5;
  const alpha = 0.42 + insertion * 0.52;
  const color = insertion > 0.35
    ? `rgba(2, 132, 199, ${alpha.toFixed(3)})`
    : `rgba(14, 116, 144, ${alpha.toFixed(3)})`;
  const arrowColor = insertion > 0.35 ? '#0369a1' : '#0284c7';

  ctx.save();
  ctx.lineWidth = lineWidth;
  ctx.strokeStyle = color;
  if (insertion > 0.25) {
    ctx.shadowColor = 'rgba(2, 132, 199, 0.35)';
    ctx.shadowBlur = 3 + insertion * 6;
  }

  for (const sign of [-1, 1]) {
    for (let ti = 0; ti < tiers.length; ti++) {
      const k = tiers[ti];
      const innerY = sign * loopRy * 0.72 * k * pinch;
      const outerArcY = sign * (loopRy * (1.28 + k * 1.65) * (1 - insertion * 0.14));
      const ctrlX = halfL * (1.58 + k * 0.65);

      const pStart = { x: -halfL * 1.04, y: innerY };
      const pEnd = { x: halfL * 1.04, y: innerY };
      const c1 = { x: ctrlX, y: outerArcY };
      const c2 = { x: -ctrlX, y: outerArcY };

      ctx.beginPath();
      ctx.moveTo(pStart.x, pStart.y);
      ctx.lineTo(pEnd.x, pEnd.y);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(pEnd.x, pEnd.y);
      ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, pStart.x, pStart.y);
      ctx.stroke();

      for (let ai = 0; ai < 2; ai++) {
        const t = (fieldPhase + ai * 0.5 + ti * 0.19) % 1;
        const pt = evalCubicBezier(pEnd, c1, c2, pStart, t);
        drawArrowHead(ctx, pt.x, pt.y, Math.atan2(pt.dy, pt.dx), 4.5 + insertion * 1.8, arrowColor);
      }

      const innerT = (fieldPhase + ti * 0.23) % 1;
      drawArrowHead(ctx, lerp(pStart.x, pEnd.x, innerT), innerY, 0, 4.2 + insertion * 1.5, arrowColor);
    }
  }
  ctx.restore();
}

function drawPoleBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: 'N' | 'S',
  bg: string
): void {
  ctx.save();
  ctx.fillStyle = bg;
  ctx.shadowColor = bg;
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.roundRect(x - 14, y - 14, 28, 28, 8);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 15px ui-sans-serif, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x, y + 0.5);
  ctx.restore();
}

function drawGalvanometerWithLeads(
  ctx: CanvasRenderingContext2D,
  coilCx: number,
  coilCy: number,
  halfL: number,
  loopRy: number,
  horizontal: boolean,
  gx: number,
  gy: number,
  needle: number,
  hasInducedCurrent: boolean,
  fluxChange: number,
  currentPhase: number
): void {
  const r = 44;
  const leftEndX = horizontal ? coilCx - halfL + 8 : coilCx - loopRy;
  const leftEndY = horizontal ? coilCy + loopRy : coilCy - halfL + 8;
  const rightEndX = horizontal ? coilCx + halfL - 8 : coilCx - loopRy;
  const rightEndY = horizontal ? coilCy + loopRy : coilCy + halfL - 8;

  ctx.save();
  ctx.strokeStyle = hasInducedCurrent ? '#fbbf24' : '#b45309';
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(leftEndX, leftEndY);
  ctx.lineTo(leftEndX, gy);
  ctx.lineTo(gx - r - 10, gy);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(rightEndX, rightEndY);
  ctx.lineTo(rightEndX, gy);
  ctx.lineTo(gx + r + 10, gy);
  ctx.stroke();

  if (hasInducedCurrent) {
    const drawDotOnSeg = (ax: number, ay: number, bx: number, by: number, phase: number) => {
      ctx.fillStyle = '#38bdf8';
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(lerp(ax, bx, phase), lerp(ay, by, phase), 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    };
    drawDotOnSeg(leftEndX, leftEndY, leftEndX, gy, fluxChange >= 0 ? currentPhase : 1 - currentPhase);
    drawDotOnSeg(rightEndX, gy, rightEndX, rightEndY, fluxChange >= 0 ? (currentPhase + 0.5) % 1 : 1 - ((currentPhase + 0.5) % 1));
  }
  ctx.restore();

  ctx.save();
  ctx.translate(gx, gy);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = hasInducedCurrent ? '#0284c7' : '#64748b';
  ctx.lineWidth = 2.5;
  ctx.shadowColor = 'rgba(15, 23, 42, 0.14)';
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.stroke();

  const maxAngle = (58 * Math.PI) / 180;
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 8, r * 0.72, -Math.PI / 2 - maxAngle, -Math.PI / 2 + maxAngle);
  ctx.stroke();

  for (let i = -5; i <= 5; i++) {
    const ang = -Math.PI / 2 + (i / 5) * maxAngle;
    const major = i === 0 || Math.abs(i) === 5;
    ctx.strokeStyle = i === 0 ? '#0f172a' : '#64748b';
    ctx.lineWidth = major ? 2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(ang) * r * (major ? 0.58 : 0.64), 8 + Math.sin(ang) * r * (major ? 0.58 : 0.64));
    ctx.lineTo(Math.cos(ang) * r * 0.76, 8 + Math.sin(ang) * r * 0.76);
    ctx.stroke();
  }

  const needleAngle = -Math.PI / 2 + clamp(needle, -1, 1) * maxAngle;
  if (Math.abs(needle) > 0.03) {
    ctx.strokeStyle = needle > 0 ? 'rgba(2, 132, 199, 0.85)' : 'rgba(217, 119, 6, 0.85)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 8, r * 0.72, Math.min(-Math.PI / 2, needleAngle), Math.max(-Math.PI / 2, needleAngle));
    ctx.stroke();
  }

  ctx.fillStyle = '#475569';
  ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('0', 0, -r * 0.45);
  ctx.fillText('-', -r * 0.58, -r * 0.18);
  ctx.fillText('+', r * 0.58, -r * 0.18);
  ctx.fillStyle = '#0f172a';
  ctx.font = '800 13px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText('G', 0, 24);

  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 8);
  ctx.lineTo(Math.cos(needleAngle) * r * 0.7, 8 + Math.sin(needleAngle) * r * 0.7);
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(0, 8, 4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#334155';
  ctx.font = '700 11px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText('Điện kế (G)', 0, r + 14);
  ctx.restore();
}

function drawElectromagnetismTelemetry(
  ctx: CanvasRenderingContext2D,
  w: number,
  insertion: number,
  fluxChange: number,
  hasInducedCurrent: boolean
): void {
  const fieldB = 12.5 + insertion * 172.5;
  const statusText = hasInducedCurrent
    ? 'Đang sinh dòng điện cảm ứng'
    : insertion >= 0.45
      ? 'Lõi sắt từ hóa mạnh'
      : insertion >= 0.12
        ? 'Lõi sắt đang đi vào ống dây'
        : 'Không lõi';
  const statusColor = hasInducedCurrent ? '#0284c7' : insertion >= 0.45 ? '#0d9488' : '#475569';

  const cardW = 232;
  const cardH = 98;
  const x = w - cardW - 14;
  const y = 58;

  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.strokeStyle = hasInducedCurrent ? 'rgba(2, 132, 199, 0.65)' : 'rgba(203, 213, 225, 0.95)';
  ctx.lineWidth = 1.5;
  ctx.shadowColor = 'rgba(15, 23, 42, 0.1)';
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.roundRect(x, y, cardW, cardH, 14);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.stroke();

  ctx.fillStyle = '#64748b';
  ctx.font = '700 10px ui-sans-serif, system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('JAVIS 2D · CẢM ỨNG TỪ & ĐIỆN TỪ', x + 14, y + 12);

  ctx.fillStyle = '#0f172a';
  ctx.font = '700 22px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(`B = ${fieldB.toFixed(1)} mT`, x + 14, y + 29);

  ctx.fillStyle = '#475569';
  ctx.font = '500 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(`Lõi: ${Math.round(insertion * 100)}%   dΦ/dt: ${fluxChange >= 0 ? '+' : ''}${fluxChange.toFixed(2)}`, x + 14, y + 59);

  ctx.fillStyle = statusColor;
  ctx.beginPath();
  ctx.arc(x + 20, y + 87, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = '600 12px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(statusText, x + 31, y + 81);
  ctx.restore();
}

