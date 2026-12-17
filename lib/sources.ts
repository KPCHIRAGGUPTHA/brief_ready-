/**
 * Client reply loop: the original request plus the client's later replies.
 *
 * They are joined into ONE text with a visible header before each reply, so
 * every existing offset, highlight and storage key keeps working (the request
 * always comes first, so its offsets never move). Each part is a *segment*;
 * a quote is only accepted if it lies entirely inside one segment's body
 * (never across a header or two messages), and replies are searched newest
 * first so the latest answer wins.
 */
import { locateQuote, normalise, type Located, type Normalised } from "./verify";

export const MAX_REPLIES = 4;
export const MAX_SOURCE_CHARS = 5000;
export const MAX_TOTAL_CHARS = 15000;

export interface Segment {
  /** "request", "reply-1", "reply-2"… */
  id: string;
  label: string;
  /** Body offsets in the combined text (the header is outside). */
  start: number;
  end: number;
}

export const replyHeader = (n: number) => `\n\n[Client reply ${n}]\n`;

export function combine(request: string, replies: string[] = []): { text: string; segments: Segment[] } {
  let text = request;
  const segments: Segment[] = [{ id: "request", label: "Original request", start: 0, end: request.length }];
  replies.forEach((r, i) => {
    text += replyHeader(i + 1);
    const start = text.length;
    text += r;
    segments.push({ id: `reply-${i + 1}`, label: `Client reply ${i + 1}`, start, end: text.length });
  });
  return { text, segments };
}

/** The segment whose body fully contains [start, end), or null (e.g. a span that crosses a header). */
export function segmentAt(segments: Segment[], start: number, end: number): Segment | null {
  return segments.find((s) => s.start <= start && end <= s.end) ?? null;
}

export type SourcedLocated = Located & { source: string };

/** Per-segment normalised copies, built once and reused for every quote. */
export function segmentCaches(text: string, segments: Segment[]): Map<string, Normalised> {
  return new Map(segments.map((s) => [s.id, normalise(text.slice(s.start, s.end))]));
}

/** locateQuote inside each segment body, newest reply first. Offsets are in the combined text. */
export function locateInSegments(
  text: string,
  segments: Segment[],
  quote: string | undefined,
  caches = segmentCaches(text, segments),
): SourcedLocated | null {
  for (const s of [...segments].reverse()) {
    const body = text.slice(s.start, s.end);
    const loc = locateQuote(body, quote, caches.get(s.id));
    if (loc) return { start: s.start + loc.start, end: s.start + loc.end, quote: loc.quote, source: s.id };
  }
  return null;
}
