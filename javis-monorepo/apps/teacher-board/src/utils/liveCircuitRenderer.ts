import type { LivePhysicalEntity } from './livePhysicsTypes';

export type CircuitStatus = 'NO_BATTERY' | 'OPEN' | 'CLOSED' | 'SHORT_CIRCUIT';

export interface WireLink {
  id: string;
  fromId: string;
  toId: string;
  p0: { x: number; y: number };
  p1: { x: number; y: number };
  active: boolean;
}

export interface CircuitSolution {
  status: CircuitStatus;
  voltage: number;
  equivalentResistance: number;
  current: number;
  bulbPower: Record<string, number>;
  bulbCurrent: Record<string, number>;
  activeEntityIds: Set<string>;
  links: WireLink[];
}

export interface CircuitAnimState {
  chargePhase: number;
  switchAngles: Map<string, number>;
  bulbGlows: Map<string, number>;
  blinkPhase: number;
}

const DEFAULT_VOLTAGE = 12;
const DEFAULT_RESISTOR_OHMS = 6;
const DEFAULT_BULB_OHMS = 6;

export function createCircuitAnimState(): CircuitAnimState {
  return {
    chargePhase: 0,
    switchAngles: new Map(),
    bulbGlows: new Map(),
    blinkPhase: 0,
  };
}

function getComponentTerminals(ent: LivePhysicalEntity): [{ x: number; y: number }, { x: number; y: number }] {
  const cx = ent.center.x;
  const cy = ent.center.y;
  const horizontal = ent.properties.orientation !== 'vertical';
  const spanX = Math.max(0.048, ent.bounds.w * 0.55);
  const spanY = Math.max(0.055, ent.bounds.h * 0.55);
  if (horizontal) {
    return [
      { x: cx - spanX, y: cy },
      { x: cx + spanX, y: cy },
    ];
  }
  return [
    { x: cx, y: cy - spanY },
    { x: cx, y: cy + spanY },
  ];
}

function resistanceOf(ent: LivePhysicalEntity): number {
  if (ent.type === 'RESISTOR') return Number(ent.properties.resistance ?? DEFAULT_RESISTOR_OHMS);
  if (ent.type === 'BULB') return Number(ent.properties.resistance ?? DEFAULT_BULB_OHMS);
  if (ent.type === 'SWITCH') return ent.properties.isClosed ? 0 : Infinity;
  return 0;
}

export function solveCircuit(entities: LivePhysicalEntity[]): CircuitSolution {
  const components = entities.filter(
    (e) => e.type === 'BATTERY' || e.type === 'BULB' || e.type === 'SWITCH' || e.type === 'RESISTOR'
  );
  const wires = entities.filter((e) => e.type === 'WIRE');
  const battery = components.find((e) => e.type === 'BATTERY');

  const empty: CircuitSolution = {
    status: 'NO_BATTERY',
    voltage: 0,
    equivalentResistance: Infinity,
    current: 0,
    bulbPower: {},
    bulbCurrent: {},
    activeEntityIds: new Set(),
    links: [],
  };
  if (components.length === 0) return empty;

  const edgePairs: { id: string; a: string; b: string }[] = [];
  const pairSet = new Set<string>();
  const addEdge = (id: string, a: string, b: string) => {
    if (a === b) return;
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (pairSet.has(key)) return;
    pairSet.add(key);
    edgePairs.push({ id, a, b });
  };

  const compMap = new Map<string, LivePhysicalEntity>(components.map((c) => [c.id, c]));
  for (const w of wires) {
    const fromId = String(w.properties.fromId || '');
    const toId = String(w.properties.toId || '');
    if (compMap.has(fromId) && compMap.has(toId)) addEdge(w.id, fromId, toId);
  }

  const shouldAutoLoop = wires.length === 0 && components.length >= 2;
  if (shouldAutoLoop) {
    const cx = components.reduce((s, c) => s + c.center.x, 0) / components.length;
    const cy = components.reduce((s, c) => s + c.center.y, 0) / components.length;
    const sorted = components
      .slice()
      .sort((a, b) => Math.atan2(a.center.y - cy, a.center.x - cx) - Math.atan2(b.center.y - cy, b.center.x - cx));
    for (let i = 0; i < sorted.length; i++) {
      addEdge(`auto-wire-${i}`, sorted[i].id, sorted[(i + 1) % sorted.length].id);
    }
  }

  const buildLinks = (activeIds: Set<string>, isLive: boolean): WireLink[] => {
    const usedTermCount = new Map<string, [number, number]>();
    return edgePairs.map((ep) => {
      const entA = compMap.get(ep.a)!;
      const entB = compMap.get(ep.b)!;
      const tA = getComponentTerminals(entA);
      const tB = getComponentTerminals(entB);
      const uA = usedTermCount.get(ep.a) ?? [0, 0];
      const uB = usedTermCount.get(ep.b) ?? [0, 0];

      let bestScore = Infinity;
      let bestIa = 0;
      let bestIb = 0;
      for (let ia = 0; ia < 2; ia++) {
        for (let ib = 0; ib < 2; ib++) {
          const d = Math.hypot(tA[ia].x - tB[ib].x, tA[ia].y - tB[ib].y);
          const penalty = uA[ia] * 0.14 + uB[ib] * 0.14;
          if (d + penalty < bestScore) {
            bestScore = d + penalty;
            bestIa = ia;
            bestIb = ib;
          }
        }
      }
      uA[bestIa] += 1;
      uB[bestIb] += 1;
      usedTermCount.set(ep.a, uA);
      usedTermCount.set(ep.b, uB);

      return {
        id: ep.id,
        fromId: ep.a,
        toId: ep.b,
        p0: tA[bestIa],
        p1: tB[bestIb],
        active: isLive && activeIds.has(ep.a) && activeIds.has(ep.b),
      };
    });
  };

  if (!battery) return { ...empty, links: buildLinks(new Set(), false) };
  const voltage = Number(battery.properties.voltage ?? DEFAULT_VOLTAGE);

  const adj = new Map<string, string[]>();
  for (const c of components) adj.set(c.id, []);
  for (const ep of edgePairs) {
    adj.get(ep.a)?.push(ep.b);
    adj.get(ep.b)?.push(ep.a);
  }

  const closedCycles: string[][] = [];
  const batNeighbors = adj.get(battery.id) ?? [];

  if (components.length === 2 && batNeighbors.length >= 1) {
    const other = compMap.get(batNeighbors[0]);
    if (other && (shouldAutoLoop || wires.length >= 2) && Number.isFinite(resistanceOf(other))) {
      closedCycles.push([battery.id, other.id]);
    }
  } else {
    const dfs = (curr: string, path: string[], visited: Set<string>) => {
      for (const nxt of adj.get(curr) ?? []) {
        if (nxt === battery.id && path.length >= 3) {
          const inner = path.slice(1);
          if (inner.join(',') <= inner.slice().reverse().join(',')) {
            closedCycles.push(path.slice());
          }
          continue;
        }
        if (visited.has(nxt)) continue;
        const nxtEnt = compMap.get(nxt);
        if (!nxtEnt || !Number.isFinite(resistanceOf(nxtEnt))) continue;
        visited.add(nxt);
        path.push(nxt);
        dfs(nxt, path, visited);
        path.pop();
        visited.delete(nxt);
      }
    };
    dfs(battery.id, [battery.id], new Set([battery.id]));
  }

  if (closedCycles.length === 0) {
    return {
      status: 'OPEN',
      voltage,
      equivalentResistance: Infinity,
      current: 0,
      bulbPower: {},
      bulbCurrent: {},
      activeEntityIds: new Set(),
      links: buildLinks(new Set(), false),
    };
  }

  const activeEntityIds = new Set<string>();
  const cycleResistances: { cycle: string[]; r: number }[] = [];
  for (const cycle of closedCycles) {
    let rSum = 0;
    for (const id of cycle) {
      activeEntityIds.add(id);
      const ent = compMap.get(id);
      if (ent) rSum += resistanceOf(ent);
    }
    cycleResistances.push({ cycle, r: rSum });
  }

  if (cycleResistances.some((cr) => cr.r < 0.01)) {
    return {
      status: 'SHORT_CIRCUIT',
      voltage,
      equivalentResistance: 0,
      current: 99.9,
      bulbPower: {},
      bulbCurrent: {},
      activeEntityIds,
      links: buildLinks(activeEntityIds, true),
    };
  }

  const invReq = cycleResistances.reduce((acc, cr) => acc + 1 / cr.r, 0);
  const equivalentResistance = invReq > 0 ? 1 / invReq : Infinity;
  const totalCurrent = voltage / equivalentResistance;

  const bulbCurrent: Record<string, number> = {};
  const bulbPower: Record<string, number> = {};
  for (const cr of cycleResistances) {
    const branchI = voltage / cr.r;
    for (const id of cr.cycle) {
      const ent = compMap.get(id);
      if (ent && ent.type === 'BULB') bulbCurrent[id] = (bulbCurrent[id] ?? 0) + branchI;
    }
  }
  for (const [id, iVal] of Object.entries(bulbCurrent)) {
    const ent = compMap.get(id);
    const rBulb = ent ? resistanceOf(ent) : DEFAULT_BULB_OHMS;
    bulbPower[id] = iVal * iVal * rBulb;
  }

  return {
    status: 'CLOSED',
    voltage,
    equivalentResistance,
    current: totalCurrent,
    bulbPower,
    bulbCurrent,
    activeEntityIds,
    links: buildLinks(activeEntityIds, true),
  };
}

function buildManhattanPath(p0: { x: number; y: number }, p1: { x: number; y: number }): { x: number; y: number }[] {
  if (Math.abs(p1.x - p0.x) < 4 || Math.abs(p1.y - p0.y) < 4) return [p0, p1];
  const midX = (p0.x + p1.x) / 2;
  return [p0, { x: midX, y: p0.y }, { x: midX, y: p1.y }, p1];
}

function samplePolyline(pts: { x: number; y: number }[], t: number): { x: number; y: number } {
  let total = 0;
  const lens: number[] = [];
  for (let i = 1; i < pts.length; i++) {
    const l = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    lens.push(l);
    total += l;
  }
  if (total < 1e-6) return pts[0];
  let target = t * total;
  for (let i = 0; i < lens.length; i++) {
    if (target <= lens[i] || i === lens.length - 1) {
      const u = lens[i] > 1e-6 ? target / lens[i] : 0;
      return {
        x: pts[i].x + (pts[i + 1].x - pts[i].x) * u,
        y: pts[i].y + (pts[i + 1].y - pts[i].y) * u,
      };
    }
    target -= lens[i];
  }
  return pts[pts.length - 1];
}

export function renderCircuitScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  entities: LivePhysicalEntity[],
  anim: CircuitAnimState,
  dt: number
): boolean {
  const circuitComponents = entities.filter(
    (e) => e.type === 'BATTERY' || e.type === 'BULB' || e.type === 'SWITCH' || e.type === 'RESISTOR'
  );
  if (circuitComponents.length === 0) return false;

  const sol = solveCircuit(entities);
  anim.blinkPhase = (anim.blinkPhase + dt * 5.5) % (Math.PI * 2);
  if (sol.status === 'CLOSED') {
    anim.chargePhase = (anim.chargePhase + dt * Math.min(1.8, 0.22 + sol.current * 0.22)) % 1;
  } else if (sol.status === 'SHORT_CIRCUIT') {
    anim.chargePhase = (anim.chargePhase + dt * 2.4) % 1;
  }

  const kSmooth = 1 - Math.exp(-dt * 16);
  for (const c of circuitComponents) {
    if (c.type === 'SWITCH') {
      const target = c.properties.isClosed ? 0 : 1;
      anim.switchAngles.set(c.id, (anim.switchAngles.get(c.id) ?? target) + (target - (anim.switchAngles.get(c.id) ?? target)) * kSmooth);
    } else if (c.type === 'BULB') {
      const targetP = sol.bulbPower[c.id] ?? 0;
      const prev = anim.bulbGlows.get(c.id) ?? 0;
      anim.bulbGlows.set(c.id, prev + (targetP - prev) * kSmooth);
    }
  }

  const isShort = sol.status === 'SHORT_CIRCUIT';
  const shortFlash = 0.5 + 0.5 * Math.sin(anim.blinkPhase);

  for (const link of sol.links) {
    const pts = buildManhattanPath(
      { x: link.p0.x * w, y: link.p0.y * h },
      { x: link.p1.x * w, y: link.p1.y * h }
    );
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (isShort && link.active) {
      ctx.strokeStyle = `rgba(220, 38, 38, ${(0.6 + shortFlash * 0.4).toFixed(3)})`;
      ctx.shadowColor = 'rgba(220, 38, 38, 0.45)';
      ctx.shadowBlur = 10 * shortFlash;
      ctx.lineWidth = 4.2;
    } else if (link.active && sol.status === 'CLOSED') {
      ctx.strokeStyle = '#0284c7';
      ctx.shadowColor = 'rgba(2, 132, 199, 0.35)';
      ctx.shadowBlur = 6;
      ctx.lineWidth = 3.2;
    } else {
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 2.8;
    }

    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.fillStyle = isShort && link.active ? '#dc2626' : link.active ? '#0369a1' : '#475569';
    for (const end of [pts[0], pts[pts.length - 1]]) {
      ctx.beginPath();
      ctx.arc(end.x, end.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    if (link.active && (sol.status === 'CLOSED' || isShort)) {
      for (let i = 0; i < 4; i++) {
        const pos = samplePolyline(pts, (anim.chargePhase + i * 0.25) % 1);
        ctx.fillStyle = isShort ? '#ef4444' : '#f59e0b';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, isShort ? 4.6 : 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  for (const comp of circuitComponents) {
    const cx = comp.center.x * w;
    const cy = comp.center.y * h;
    const horizontal = comp.properties.orientation !== 'vertical';
    if (comp.type === 'BATTERY') {
      drawBatterySymbol(ctx, cx, cy, horizontal, sol.voltage, comp.properties.positiveSide !== 'right');
    } else if (comp.type === 'BULB') {
      drawBulbSymbol(ctx, cx, cy, anim.bulbGlows.get(comp.id) ?? 0, Number(comp.properties.resistance ?? DEFAULT_BULB_OHMS), sol.bulbCurrent[comp.id] ?? 0);
    } else if (comp.type === 'SWITCH') {
      drawSwitchSymbol(ctx, cx, cy, horizontal, anim.switchAngles.get(comp.id) ?? (comp.properties.isClosed ? 0 : 1), Boolean(comp.properties.isClosed));
    } else if (comp.type === 'RESISTOR') {
      const active = sol.status === 'CLOSED' && sol.activeEntityIds.has(comp.id);
      drawResistorSymbol(ctx, cx, cy, horizontal, Number(comp.properties.resistance ?? DEFAULT_RESISTOR_OHMS), active ? sol.current : 0);
    }
  }

  drawCircuitTelemetry(ctx, w, sol, shortFlash);
  return true;
}

function drawBatterySymbol(ctx: CanvasRenderingContext2D, cx: number, cy: number, horizontal: boolean, voltage: number, posFirst: boolean): void {
  ctx.save();
  ctx.translate(cx, cy);
  if (!horizontal) ctx.rotate(Math.PI / 2);
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-46, 0);
  ctx.lineTo(-9, 0);
  ctx.moveTo(9, 0);
  ctx.lineTo(46, 0);
  ctx.stroke();

  const posX = posFirst ? -9 : 9;
  const negX = posFirst ? 9 : -9;
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(posX, -26);
  ctx.lineTo(posX, 26);
  ctx.stroke();

  ctx.strokeStyle = '#2563eb';
  ctx.lineWidth = 6.5;
  ctx.beginPath();
  ctx.moveTo(negX, -14);
  ctx.lineTo(negX, 14);
  ctx.stroke();

  ctx.font = '800 13px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#dc2626';
  ctx.fillText('+', posX + (posFirst ? -14 : 14), -18);
  ctx.fillStyle = '#2563eb';
  ctx.fillText('−', negX + (posFirst ? 14 : -14), -18);
  ctx.restore();
  drawComponentTag(ctx, cx, cy + 40, `U = ${voltage}V`, '#0f172a', '#cbd5e1');
}

function drawBulbSymbol(ctx: CanvasRenderingContext2D, cx: number, cy: number, power: number, resistance: number, current: number): void {
  const brightness = Math.min(1, Math.pow(Math.max(0, power) / 24, 0.55));
  const r = 27;
  ctx.save();
  ctx.translate(cx, cy);

  if (brightness > 0.02) {
    const glowR = r + 32 + brightness * 95;
    const radGrad = ctx.createRadialGradient(0, 0, r * 0.25, 0, 0, glowR);
    radGrad.addColorStop(0, `rgba(254, 240, 138, ${(0.88 * brightness).toFixed(3)})`);
    radGrad.addColorStop(0.32, `rgba(250, 204, 21, ${(0.52 * brightness).toFixed(3)})`);
    radGrad.addColorStop(0.68, `rgba(245, 158, 11, ${(0.18 * brightness).toFixed(3)})`);
    radGrad.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = radGrad;
    ctx.beginPath();
    ctx.arc(0, 0, glowR, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-46, 0);
  ctx.lineTo(-r, 0);
  ctx.moveTo(r, 0);
  ctx.lineTo(46, 0);
  ctx.stroke();

  ctx.fillStyle = brightness > 0.04 ? `rgba(254, 240, 138, ${(0.55 + brightness * 0.42).toFixed(3)})` : '#ffffff';
  ctx.strokeStyle = brightness > 0.04 ? '#d97706' : '#475569';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const d = r * 0.68;
  ctx.strokeStyle = brightness > 0.04 ? '#b45309' : '#64748b';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-d, -d);
  ctx.lineTo(d, d);
  ctx.moveTo(d, -d);
  ctx.lineTo(-d, d);
  ctx.stroke();
  ctx.restore();

  const label = power > 0.05 ? `R=${resistance}Ω · P=${power.toFixed(1)}W · I=${current.toFixed(1)}A` : `Đèn · R=${resistance}Ω (Tắt)`;
  drawComponentTag(ctx, cx, cy + 42, label, power > 0.05 ? '#b45309' : '#475569', power > 0.05 ? '#f59e0b' : '#cbd5e1');
}

function drawSwitchSymbol(ctx: CanvasRenderingContext2D, cx: number, cy: number, horizontal: boolean, openRatio: number, isClosed: boolean): void {
  ctx.save();
  ctx.translate(cx, cy);
  if (!horizontal) ctx.rotate(Math.PI / 2);
  ctx.strokeStyle = isClosed ? '#0284c7' : '#64748b';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-46, 0);
  ctx.lineTo(-22, 0);
  ctx.moveTo(22, 0);
  ctx.lineTo(46, 0);
  ctx.stroke();

  ctx.save();
  ctx.translate(-22, 0);
  ctx.rotate(-openRatio * ((34 * Math.PI) / 180));
  ctx.strokeStyle = isClosed ? '#059669' : '#334155';
  ctx.lineWidth = 3.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(44, 0);
  ctx.stroke();
  ctx.restore();

  for (const px of [-22, 22]) {
    ctx.fillStyle = isClosed ? '#10b981' : '#f59e0b';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px, 0, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  drawComponentTag(ctx, cx, cy + 34, isClosed ? 'Khóa K: ĐÓNG' : 'Khóa K: MỞ', isClosed ? '#047857' : '#b45309', isClosed ? '#6ee7b7' : '#fcd34d');
}

function drawResistorSymbol(ctx: CanvasRenderingContext2D, cx: number, cy: number, horizontal: boolean, resistance: number, current: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  if (!horizontal) ctx.rotate(Math.PI / 2);
  ctx.strokeStyle = current > 0 ? '#0284c7' : '#64748b';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-50, 0);
  ctx.lineTo(-32, 0);
  ctx.moveTo(32, 0);
  ctx.lineTo(50, 0);
  ctx.stroke();

  ctx.strokeStyle = current > 0 ? '#ea580c' : '#334155';
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-32, 0);
  for (let i = 0; i < 6; i++) {
    ctx.lineTo(-32 + ((i + 0.5) / 6) * 64, i % 2 === 0 ? -13 : 13);
  }
  ctx.lineTo(32, 0);
  ctx.stroke();
  ctx.restore();

  const label = current > 0 ? `R = ${resistance}Ω · U_R = ${(current * resistance).toFixed(1)}V` : `R = ${resistance}Ω`;
  drawComponentTag(ctx, cx, cy + 32, label, current > 0 ? '#c2410c' : '#334155', current > 0 ? '#fdba74' : '#cbd5e1');
}

function drawComponentTag(ctx: CanvasRenderingContext2D, cx: number, cy: number, text: string, textColor: string, borderColor: string): void {
  ctx.save();
  ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  const boxW = ctx.measureText(text).width + 16;
  const boxH = 22;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1.2;
  ctx.shadowColor = 'rgba(15, 23, 42, 0.08)';
  ctx.shadowBlur = 6;
  ctx.beginPath();
  ctx.roundRect(cx - boxW / 2, cy - boxH / 2, boxW, boxH, 7);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.stroke();
  ctx.fillStyle = textColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, cy + 0.5);
  ctx.restore();
}

function drawCircuitTelemetry(ctx: CanvasRenderingContext2D, w: number, sol: CircuitSolution, shortFlash: number): void {
  const cardW = 248;
  const cardH = 108;
  const x = 20;
  const y = 64;

  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.strokeStyle =
    sol.status === 'SHORT_CIRCUIT'
      ? `rgba(220, 38, 38, ${(0.55 + shortFlash * 0.45).toFixed(3)})`
      : sol.status === 'CLOSED'
        ? 'rgba(2, 132, 199, 0.6)'
        : 'rgba(203, 213, 225, 0.95)';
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
  ctx.fillText('JAVIS 2D · MẠCH ĐIỆN OHM', x + 14, y + 12);

  ctx.fillStyle = sol.status === 'SHORT_CIRCUIT' ? '#dc2626' : '#0f172a';
  ctx.font = '700 22px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(sol.status === 'SHORT_CIRCUIT' ? 'I → ∞ A' : `I = ${sol.current.toFixed(2)} A`, x + 14, y + 29);

  const reqText = Number.isFinite(sol.equivalentResistance) ? `${sol.equivalentResistance.toFixed(1)}Ω` : '∞';
  ctx.fillStyle = '#475569';
  ctx.font = '500 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(`U = ${sol.voltage}V   R_tđ = ${reqText}`, x + 14, y + 59);

  const statusLabel =
    sol.status === 'SHORT_CIRCUIT'
      ? 'Cảnh báo: Ngắn mạch!'
      : sol.status === 'CLOSED'
        ? 'Mạch kín — Đang có dòng điện'
        : sol.status === 'OPEN'
          ? 'Mạch hở — Không có dòng điện'
          : 'Chưa có nguồn điện (U)';
  const statusColor = sol.status === 'SHORT_CIRCUIT' ? '#dc2626' : sol.status === 'CLOSED' ? '#059669' : '#475569';
  ctx.fillStyle = statusColor;
  ctx.beginPath();
  ctx.arc(x + 20, y + 87, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = '600 12px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(statusLabel, x + 31, y + 81);
  ctx.restore();

  if (sol.status === 'SHORT_CIRCUIT') {
    const bw = 270;
    const bh = 42;
    const bx = (w - bw) / 2;
    const by = 66;
    ctx.save();
    ctx.fillStyle = `rgba(254, 226, 226, ${(0.88 + shortFlash * 0.12).toFixed(3)})`;
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 2;
    ctx.shadowColor = 'rgba(220, 38, 38, 0.3)';
    ctx.shadowBlur = 12 * shortFlash;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 12);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.stroke();
    ctx.fillStyle = '#991b1b';
    ctx.font = '800 14px ui-sans-serif, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⚠ Cảnh báo: Ngắn mạch!', bx + bw / 2, by + bh / 2);
    ctx.restore();
  }
}

