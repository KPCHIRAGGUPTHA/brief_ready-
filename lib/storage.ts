/**
 * Browser-only persistence of the user's edits. Nothing is sent to a server.
 * Keyed by a hash of the request so each request keeps its own edits.
 * Every access is wrapped: private mode, quota errors or disabled storage
 * must never break the core flow.
 */
import type { Change } from "./reply";
import type { Review } from "./schema";
import type { Locked, ScopeResult } from "./scope";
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

/** One version in the reply loop: v1 = the request alone, v2 = + reply 1, … */
export interface Version {
  replies: string[];
  review: Review;
  overrides: Overrides;
  /** What changed against the previous version (empty for v1). */
  changes: Change[];
  /** Brief fields whose user edit was replaced by the client's answer. */
  replaced: string[];
  savedAt: number;
}

/** Scope-creep guard: the brief locked as agreed, and the last message checked against it. */
export interface ScopeState {
  locked: Locked;
  /** The client replies the locked brief was built from (sent so the server can re-check every point). */
  replies: string[];
  message: string;
  checkedMessage: string;
  result: ScopeResult | null;
  /** null = follow the generated change-request message. */
  draft: string | null;
}

export interface Saved {
  text: string;
  /** The version on screen (kept at the top level so older saves still load). */
  review: Review;
  overrides: Overrides;
  savedAt: number;
  /** All versions, oldest first; absent in saves from before the reply loop. */
  versions?: Version[];
  cur?: number;
  scope?: ScopeState | null;
}

/** Versions of a save, migrating saves from before the reply loop to a single v1. */
export function versionsOf(saved: Saved): { versions: Version[]; cur: number } {
  if (saved.versions?.length) {
    const cur = Math.min(Math.max(saved.cur ?? saved.versions.length - 1, 0), saved.versions.length - 1);
    return { versions: saved.versions, cur };
  }
  return {
    versions: [{ replies: [], review: saved.review, overrides: saved.overrides, changes: [], replaced: [], savedAt: saved.savedAt }],
    cur: 0,
  };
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

/*
 * "A review is open in this tab": kept in sessionStorage, which survives a
 * refresh but not a new tab or visit. A refresh reopens the review; a new
 * visit starts at the input box and offers to continue instead.
 */
const OPEN = "briefready:v1:open";

export function markOpen(open: boolean): void {
  try {
    if (open) sessionStorage.setItem(OPEN, "1");
    else sessionStorage.removeItem(OPEN);
  } catch {
    /* ignore */
  }
}

export function wasOpen(): boolean {
  try {
    return sessionStorage.getItem(OPEN) === "1";
  } catch {
    return false;
  }
}

/* Offline mode preference (rules only, nothing leaves the browser). */
const OFFLINE = "briefready:v1:offline";

export function loadOffline(): boolean {
  try {
    return localStorage.getItem(OFFLINE) === "1";
  } catch {
    return false;
  }
}

export function saveOffline(on: boolean): void {
  try {
    if (on) localStorage.setItem(OFFLINE, "1");
    else localStorage.removeItem(OFFLINE);
  } catch {
    /* ignore */
  }
}
