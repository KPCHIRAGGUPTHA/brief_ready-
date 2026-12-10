/**
 * Browser-only persistence of the user's edits. Nothing is sent to a server.
 * Keyed by a hash of the request so each request keeps its own edits.
 * Every access is wrapped: private mode, quota errors or disabled storage
 * must never break the core flow.
 */
import type { Review } from "./schema";
import type { Overrides } from "./state";

const PREFIX = "briefready:v1:";
const LAST = "briefready:v1:last";

/** cyrb53: small, fast, non-cryptographic string hash. */
export function hashText(str: string, seed = 0): string {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

export interface Saved {
  text: string;
  review: Review;
  overrides: Overrides;
  savedAt: number;
}

export function save(entry: Saved): void {
  try {
    const key = PREFIX + hashText(entry.text);
    localStorage.setItem(key, JSON.stringify(entry));
    localStorage.setItem(LAST, key);
  } catch {
    /* storage unavailable or full: edits just won't survive a refresh */
  }
}

export function load(text: string): Saved | null {
  try {
    const raw = localStorage.getItem(PREFIX + hashText(text));
    return raw ? (JSON.parse(raw) as Saved) : null;
  } catch {
    return null;
  }
}

export function loadLast(): Saved | null {
  try {
    const key = localStorage.getItem(LAST);
    const raw = key ? localStorage.getItem(key) : null;
    return raw ? (JSON.parse(raw) as Saved) : null;
  } catch {
    return null;
  }
}

export function clear(text: string): void {
  try {
    const key = PREFIX + hashText(text);
    localStorage.removeItem(key);
    if (localStorage.getItem(LAST) === key) localStorage.removeItem(LAST);
  } catch {
    /* ignore */
  }
}
