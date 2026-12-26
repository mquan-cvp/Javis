/**
 * Shared 2D Live Physics & Circuit Types for Javis Smart Board + Whiteboard Sync.
 * All coordinates x, y, w, h are normalized to [0..1].
 */

export interface NormalizedBounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface NormalizedVec2 {
  x: number;
  y: number;
}

export type LiveEntityType =
  | 'COIL'
  | 'IRON_CORE'
  | 'BATTERY'
  | 'BULB'
  | 'SWITCH'
  | 'RESISTOR'
  | 'WIRE';

export interface LivePhysicalEntity {
  id: string;
  type: LiveEntityType;
  bounds: NormalizedBounds;
  center: NormalizedVec2;
  properties: Record<string, any>;
}

export interface LivePhysicsInteractionMessage {
  type: 'PHYSICS_INTERACTION_STREAM';
  entityId: string;
  targetId?: string;
  position: { x: number; y: number };
  velocity: { vx: number; vy: number };
  insertionRatio: number;
  magneticFluxChange: number;
  isActive: boolean;
  isVirtual?: boolean;
  virtualSize?: { w: number; h: number };
}

export function computeLiveInsertionRatio(
  coreBounds: NormalizedBounds,
  coilBounds: NormalizedBounds
): number {
  const ix0 = Math.max(coreBounds.x, coilBounds.x);
  const iy0 = Math.max(coreBounds.y, coilBounds.y);
  const ix1 = Math.min(coreBounds.x + coreBounds.w, coilBounds.x + coilBounds.w);
  const iy1 = Math.min(coreBounds.y + coreBounds.h, coilBounds.y + coilBounds.h);
  if (ix1 <= ix0 || iy1 <= iy0) return 0;

  const interArea = (ix1 - ix0) * (iy1 - iy0);
  const coreArea = Math.max(1e-6, coreBounds.w * coreBounds.h);
  const coilArea = Math.max(1e-6, coilBounds.w * coilBounds.h);
  const refArea = Math.min(coreArea, coilArea * 0.85);
  return Math.max(0, Math.min(1, interArea / Math.max(refArea, 1e-6)));
}

