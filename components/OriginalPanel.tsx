"use client";

import { useEffect, useMemo, useRef } from "react";
import { segments, type Mark, type Segment as HlSegment } from "@/lib/highlight";
import type { Segment } from "@/lib/sources";

export interface Span {
  start: number;
  end: number;
}

/** Highlight segments clipped to one message body. */
function clip(segs: HlSegment[], start: number, end: number): HlSegment[] {
  return segs
    .filter((s) => s.end > start && s.start < end)
    .map((s) => {
      const a = Math.max(s.start, start);
      const b = Math.min(s.end, end);
      return { ...s, start: a, end: b, text: s.text.slice(a - s.start, b - s.start) };
    });
}

export function OriginalPanel({
  text,
  marks,
  active,
  sections,
}: {
  text: string;
  marks: Mark[];
  active: Span | null;
  /** Request + client replies (the reply loop). One section = the request alone. */
  sections?: Segment[];
}) {
  const segs = useMemo(() => segments(text, marks, active), [text, marks, active]);
  const activeRef = useRef<HTMLElement | null>(null);
  const firstActiveStart = segs.find((s) => s.active)?.start;
  const parts = sections && sections.length > 1 ? sections : null;

  useEffect(() => {
    if (active) activeRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [active]);

  const render = (list: HlSegment[]) =>
    list.map((s) => {
      if (!s.tone && !s.active) return <span key={s.start}>{s.text}</span>;
      return (
        <mark
          key={s.start}
          ref={s.start === firstActiveStart ? activeRef : undefined}
          className={`${s.tone ? `hl-${s.tone}` : "hl-plain"} ${s.active ? "hl-active" : ""}`}
        >
          {s.text}
        </mark>
      );
    });

  return (
    <section aria-labelledby="original-heading" className="card beam flex flex-col" style={{ "--beam-delay": "-3.5s" } as React.CSSProperties}>
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 px-4 py-3">
        <h2 id="original-heading" className="text-sm font-semibold text-slate-900">
          {parts ? `Original request and ${parts.length - 1} client repl${parts.length > 2 ? "ies" : "y"}` : "Original request"}
        </h2>
        <p className="flex flex-wrap gap-3 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1">
            <mark className="hl-confirmed px-1">abc</mark> exact quote of a Confirmed point
          </span>
          <span className="inline-flex items-center gap-1">
            <mark className="hl-unclear px-1">abc</mark> vague or needs confirmation
          </span>
        </p>
      </div>
      <div className="max-h-[70vh] overflow-auto px-4 py-3 text-[15px] leading-7 break-words text-slate-800">
        {parts ? (
          parts.map((p) => (
            <div key={p.id} className="mb-4 last:mb-0">
              <h3 className="mb-1 text-xs font-semibold tracking-wide text-indigo-700 uppercase">{p.label}</h3>
              <div className="whitespace-pre-wrap">{render(clip(segs, p.start, p.end))}</div>
            </div>
          ))
        ) : (
          <div className="whitespace-pre-wrap">{render(segs)}</div>
        )}
      </div>
    </section>
  );
}
