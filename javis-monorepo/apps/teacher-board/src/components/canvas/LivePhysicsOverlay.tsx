'use client';

import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import type { LivePhysicalEntity, LivePhysicsInteractionMessage } from '../../utils/livePhysicsTypes';
import {
  applyPhysicsStreamToEMState,
  createElectromagnetismState,
  renderElectromagnetismScene,
  stepElectromagnetismState,
  type ElectromagnetismState,
} from '../../utils/liveElectromagnetismRenderer';
import {
  createCircuitAnimState,
  renderCircuitScene,
} from '../../utils/liveCircuitRenderer';

interface LivePhysicsOverlayProps {
  entities: LivePhysicalEntity[];
  physicsStreamRef: React.MutableRefObject<LivePhysicsInteractionMessage | null>;
  physicsSeq: number;
  onClose: () => void;
}

/**
 * High-contrast 2D 60fps Live Physics & Circuit Projection Stage embedded inside Javis Teacher Board.
 * Automatically activates when the teacher draws a Coil, Iron Core, Battery, Bulb, Switch, or Resistor
 * on the synced Whiteboard — rendering crisp scientific 2D models without messy ink clutter.
 */
export const LivePhysicsOverlay: React.FC<LivePhysicsOverlayProps> = ({
  entities,
  physicsStreamRef,
  physicsSeq,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const entitiesRef = useRef<LivePhysicalEntity[]>(entities);
  const emStateRef = useRef<ElectromagnetismState>(createElectromagnetismState());
  const circuitAnimRef = useRef(createCircuitAnimState());

  useEffect(() => {
    entitiesRef.current = entities;
  }, [entities]);

  useEffect(() => {
    const msg = physicsStreamRef.current;
    if (msg) {
      applyPhysicsStreamToEMState(emStateRef.current, msg, performance.now());
    }
  }, [physicsSeq, physicsStreamRef]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let viewW = 1;
    let viewH = 1;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      viewW = Math.max(1, rect.width);
      viewH = Math.max(1, rect.height);
      canvas.width = Math.round(viewW * dpr);
      canvas.height = Math.round(viewH * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    let rafId = 0;
    let lastTime = performance.now();

    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(1 / 240, (now - lastTime) / 1000));
      lastTime = now;

      // Transparent canvas so Javis's light board background and teacher handwriting remain 100% visible
      ctx.clearRect(0, 0, viewW, viewH);

      const list = entitiesRef.current;
      stepElectromagnetismState(emStateRef.current, list, dt, now);
      renderElectromagnetismScene(ctx, viewW, viewH, list, emStateRef.current);
      renderCircuitScene(ctx, viewW, viewH, list, circuitAnimRef.current, dt);

      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  if (entities.length === 0) return null;

  return (
    <div
      data-testid="javis-live-physics-overlay"
      className="pointer-events-none absolute inset-0 z-20 overflow-hidden bg-transparent"
    >
      <canvas ref={canvasRef} className="block h-full w-full" />

      {/* Minimal light-mode top-center pill to close the 2D simulation layer */}
      <div className="pointer-events-auto absolute left-1/2 top-3 z-50 flex -translate-x-1/2 items-center gap-2.5 rounded-full border border-slate-200/90 bg-white/95 px-3.5 py-1.5 text-xs font-semibold text-slate-800 shadow-md backdrop-blur">
        <span className="h-2 w-2 rounded-full bg-sky-500" />
        <span>Javis 2D Trực quan thời gian thực (60fps)</span>
        <button
          type="button"
          onClick={onClose}
          title="Đóng lớp mô phỏng 2D"
          className="ml-1 flex h-6 w-6 items-center justify-center rounded-full bg-slate-100 text-slate-500 transition hover:bg-rose-50 hover:text-rose-600"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};

