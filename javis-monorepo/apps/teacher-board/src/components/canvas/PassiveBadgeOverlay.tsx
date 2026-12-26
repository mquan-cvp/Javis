'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Sparkles, X, Layers } from 'lucide-react';

export interface JavisMatchedModel {
  model_id: string;
  title: string;
  subject: string;
  render_type: string;
  template_id: string;
  match_confidence: number;
  match_tier: string;
  extracted_params?: Record<string, unknown>;
  expression?: string | null;
}

export interface JavisM6DecisionEvent {
  trace_id: string;
  suggestion_id: string;
  gesture_id: string;
  decision: 'SHOW_BADGE' | 'NO_SUGGESTION' | 'WAIT_FOR_MORE_INFORMATION' | 'CANCEL_SUGGESTION';
  fsm_state: string;
  reason: string;
  roi_bbox: { x0: number; y0: number; x1: number; y1: number };
  content_category: string;
  suitability_label: string;
  extracted_label?: string;
  candidates: JavisMatchedModel[];
  auto_dismiss_ms?: number;
  latency_breakdown_ms?: Record<string, number>;
  total_latency_ms?: number;
  timestamp: number;
}

const SUBJECT_BADGE_STYLE: Record<string, { label: string; color: string }> = {
  MATH: { label: 'Toán', color: 'bg-blue-100 text-blue-800 border-blue-200' },
  PHYSICS: { label: 'Vật lý', color: 'bg-amber-100 text-amber-800 border-amber-200' },
  CHEMISTRY: { label: 'Hóa học', color: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  BIOLOGY: { label: 'Sinh học', color: 'bg-teal-100 text-teal-800 border-teal-200' },
  TECHNOLOGY: { label: 'Công nghệ', color: 'bg-purple-100 text-purple-800 border-purple-200' },
  GENERAL: { label: 'STEM', color: 'bg-slate-100 text-slate-800 border-slate-200' },
};

/**
 * Smart Placement (PROMPT 08):
 * Places the Passive Badge strictly outside the circled ROI (prefers right -> below -> above -> left),
 * clamped inside the 1200x675 board viewport so it never covers handwritten ink or clips off-screen.
 */
export function computeBadgePosition(roiNorm: { x0: number; y0: number; x1: number; y1: number }, badgeW = 290, badgeH = 108) {
  const bx0 = roiNorm.x0 * 1200;
  const by0 = roiNorm.y0 * 675;
  const bx1 = roiNorm.x1 * 1200;
  const by1 = roiNorm.y1 * 675;
  const gap = 16;
  const marginX = 16;
  const topSafe = 86;
  const botSafe = 660;

  // 1. Prefer right of ROI
  if (bx1 + gap + badgeW <= 1200 - marginX) {
    return {
      x: bx1 + gap,
      y: Math.max(topSafe, Math.min(botSafe - badgeH, by0)),
    };
  }
  // 2. Try below ROI
  if (by1 + gap + badgeH <= botSafe) {
    return {
      x: Math.max(marginX, Math.min(1200 - marginX - badgeW, bx0)),
      y: by1 + gap,
    };
  }
  // 3. Try above ROI
  if (by0 - gap - badgeH >= topSafe) {
    return {
      x: Math.max(marginX, Math.min(1200 - marginX - badgeW, bx0)),
      y: by0 - gap - badgeH,
    };
  }
  // 4. Fallback: left of ROI, clamped
  return {
    x: Math.max(marginX, Math.min(1200 - marginX - badgeW, bx0 - gap - badgeW)),
    y: Math.max(topSafe, Math.min(botSafe - badgeH, by0)),
  };
}

interface PassiveBadgeOverlayProps {
  event: JavisM6DecisionEvent;
  boardScale: number;
  onConfirm: (model: JavisMatchedModel) => void;
  onDismiss: () => void;
  onExpire: () => void;
}

export const PassiveBadgeOverlay: React.FC<PassiveBadgeOverlayProps> = ({
  event,
  boardScale,
  onConfirm,
  onDismiss,
  onExpire,
}) => {
  const timeoutMs = event.auto_dismiss_ms || 12000;
  const [remainingPct, setRemainingPct] = useState(100);

  useEffect(() => {
    const start = Date.now();
    const tick = setInterval(() => {
      const elapsed = Date.now() - start;
      const pct = Math.max(0, 100 - (elapsed / timeoutMs) * 100);
      setRemainingPct(pct);
      if (elapsed >= timeoutMs) {
        clearInterval(tick);
        onExpire();
      }
    }, 100);
    return () => clearInterval(tick);
  }, [event.suggestion_id, timeoutMs, onExpire]);

  const primary = event.candidates[0];
  const secondary = event.candidates[1];
  const badgeH = secondary ? 132 : 88;
  const pos = useMemo(() => computeBadgePosition(event.roi_bbox, 300, badgeH), [event.roi_bbox, badgeH]);

  if (!primary) return null;

  const subStyle = SUBJECT_BADGE_STYLE[primary.subject] || SUBJECT_BADGE_STYLE.GENERAL;
  const roiLeftPct = (event.roi_bbox.x0 * 100).toFixed(2);
  const roiTopPx = event.roi_bbox.y0 * 675 * (boardScale || 1);
  const roiWidthPct = (Math.max(0.04, event.roi_bbox.x1 - event.roi_bbox.x0) * 100).toFixed(2);
  const roiHeightPx = Math.max(24, (event.roi_bbox.y1 - event.roi_bbox.y0) * 675 * (boardScale || 1));

  return (
    <>
      {/* Subtle dashed highlight around the circled ROI (never covers ink) */}
      <div
        data-testid="javis-roi-highlight"
        className="pointer-events-none absolute z-20 rounded-2xl border-2 border-dashed border-sky-400/80 bg-sky-400/5 transition-opacity duration-300"
        style={{
          left: `${roiLeftPct}%`,
          top: `${roiTopPx}px`,
          width: `${roiWidthPct}%`,
          height: `${roiHeightPx}px`,
        }}
      />

      {/* Non-intrusive Passive Badge (Touch target >= 48px, 1-tap open, auto-dismiss) */}
      <div
        data-testid="javis-passive-badge"
        role="region"
        aria-label="Gợi ý trực quan STEM từ Javis"
        className="pointer-events-auto absolute z-30 w-[300px] overflow-hidden rounded-2xl border border-sky-200/90 bg-white/95 shadow-[0_14px_34px_-12px_rgba(15,23,42,0.35)] backdrop-blur-md animate-in fade-in zoom-in-95 duration-200"
        style={{
          left: `${(pos.x / 1200) * 100}%`,
          top: `${pos.y * (boardScale || 1)}px`,
        }}
      >
        <div className="flex items-stretch">
          <button
            type="button"
            data-testid="javis-badge-open-primary"
            onClick={() => onConfirm(primary)}
            className="flex min-h-[56px] flex-1 items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-sky-50 active:bg-sky-100"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-600 text-white shadow-sm">
              <Sparkles className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5">
                <span className={`inline-block rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${subStyle.color}`}>
                  {subStyle.label}
                </span>
                {event.extracted_label && (
                  <span className="truncate font-mono text-[11px] text-slate-500">
                    {event.extracted_label.replace(/\\text\{([^}]*)\}/g, '$1')}
                  </span>
                )}
              </span>
              <span className="mt-0.5 block truncate text-[13px] font-bold text-slate-900">
                {primary.title}
              </span>
              <span className="block text-[11px] text-sky-700 font-medium">
                Chạm để mở mô hình
              </span>
            </span>
          </button>

          <button
            type="button"
            data-testid="javis-badge-dismiss"
            onClick={onDismiss}
            aria-label="Bỏ qua gợi ý"
            title="Bỏ qua (không nhắc lại trong 25 giây)"
            className="flex min-w-[48px] items-center justify-center border-l border-slate-100 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Optional Top-2 candidate compact button */}
        {secondary && (
          <button
            type="button"
            data-testid="javis-badge-open-secondary"
            onClick={() => onConfirm(secondary)}
            className="flex min-h-[44px] w-full items-center gap-2 border-t border-slate-100 bg-slate-50/80 px-3.5 py-2 text-left text-xs font-semibold text-slate-700 transition-colors hover:bg-sky-50 hover:text-sky-800"
          >
            <Layers className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span className="truncate">Hoặc mở: {secondary.title}</span>
          </button>
        )}

        {/* Subtle auto-dismiss countdown progress bar */}
        <div className="h-1 w-full bg-slate-100">
          <div
            className="h-full bg-sky-500 transition-[width] duration-100 ease-linear"
            style={{ width: `${remainingPct}%` }}
          />
        </div>
      </div>
    </>
  );
};
