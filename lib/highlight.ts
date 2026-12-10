/**
 * Split the original request into plain-text segments for highlighting.
 * Offsets come from the verifier/rules (never from model HTML), and the
 * segments are rendered as React text, so untrusted input is never injected
 * into the DOM. Overlaps resolve as: amber (unclear/vague) over green.
 */
export type Tone = "confirmed" | "unclear";
export interface Mark {
  start: number;
  end: number;
  tone: Tone;
}
export interface Segment {
  text: string;
  start: number;
  end: number;
  tone: Tone | null;
  active: boolean;
}

export function segments(text: string, marks: Mark[], active?: { start: number; end: number } | null): Segment[] {
  const valid = marks.filter((m) => m.start >= 0 && m.end <= text.length && m.start < m.end);
  const cuts = new Set<number>([0, text.length]);
  for (const m of valid) {
    cuts.add(m.start);
    cuts.add(m.end);
  }
  if (active && active.start < active.end) {
    cuts.add(Math.max(0, active.start));
    cuts.add(Math.min(text.length, active.end));
  }
  const points = [...cuts].sort((a, b) => a - b);
  const out: Segment[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const start = points[i];
    const end = points[i + 1];
    if (start === end) continue;
    const covering = valid.filter((m) => m.start <= start && end <= m.end);
    const tone: Tone | null = covering.some((m) => m.tone === "unclear")
      ? "unclear"
      : covering.length
        ? "confirmed"
        : null;
    const isActive = !!active && active.start <= start && end <= active.end;
    const prev = out[out.length - 1];
    if (prev && prev.tone === tone && prev.active === isActive) {
      prev.text += text.slice(start, end);
      prev.end = end;
    } else {
      out.push({ text: text.slice(start, end), start, end, tone, active: isActive });
    }
  }
  return out;
}
