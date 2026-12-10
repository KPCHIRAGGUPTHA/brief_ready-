"use client";

import { useEffect, useMemo, useRef } from "react";
import { segments, type Mark } from "@/lib/highlight";

export interface Span {
  start: number;
  end: number;
}

export function OriginalPanel({ text, marks, active }: { text: string; marks: Mark[]; active: Span | null }) {
  const segs = useMemo(() => segments(text, marks, active), [text, marks, active]);
  const activeRef = useRef<HTMLElement | null>(null);
  const firstActiveStart = segs.find((s) => s.active)?.start;

  useEffect(() => {
    if (active) activeRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [active]);

  return (
    <section aria-labelledby="original-heading" className="card beam flex flex-col" style={{ "--beam-delay": "-3.5s" } as React.CSSProperties}>
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 px-4 py-3">
        <h2 id="original-heading" className="text-sm font-semibold text-slate-900">
          Original request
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
      <div className="max-h-[70vh] overflow-auto px-4 py-3 text-[15px] leading-7 whitespace-pre-wrap break-words text-slate-800">
        {segs.map((s) => {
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
        })}
      </div>
    </section>
  );
}
