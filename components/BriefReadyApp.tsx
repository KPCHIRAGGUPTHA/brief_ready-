"use client";

import { useEffect, useMemo, useReducer, useRef, useState, type KeyboardEvent } from "react";
import type { Mark } from "@/lib/highlight";
import {
  briefMarkdown,
  changeLine,
  changesMarkdown,
  checklistMarkdown,
  fullMarkdown,
  questionsMarkdown,
  reviewMarkdown,
} from "@/lib/markdown";
import { SAMPLES } from "@/lib/samples";
import { DECISION_IDS, ReviewSchema, type Review } from "@/lib/schema";
import { derive, emptyOverrides, groupVague, reducer, type Action, type Overrides } from "@/lib/state";
import { changeRequestDraft } from "@/lib/changeRequest";
import { offlineReview } from "@/lib/offline";
import { lockBrief, rulesOnlyScope, ScopeResultSchema } from "@/lib/scope";
import { carryOverrides, diffReviews, mergeVersion } from "@/lib/reply";
import { combine, MAX_REPLIES, MAX_SOURCE_CHARS, MAX_TOTAL_CHARS } from "@/lib/sources";
import * as storage from "@/lib/storage";
import { CopyButton } from "./CopyButton";
import { ThemeToggle } from "./ThemeToggle";
import { AlertTriangle, Download, Info, Shield, Spinner } from "./Icons";
import { OriginalPanel, type Span } from "./OriginalPanel";
import { BriefTab, ChecklistTab, QuestionsTab } from "./OutputTabs";
import { ReviewTab } from "./ReviewTab";
import { ScopeTab } from "./ScopeTab";

const MAX = 5000;
const TABS = [
  { id: "review", label: "Review" },
  { id: "brief", label: "Brief" },
  { id: "checklist", label: "Checklist" },
  { id: "questions", label: "Client questions" },
  { id: "scope", label: "Scope check" },
] as const;
type TabId = (typeof TABS)[number]["id"];

type LoadAction = Action | { type: "load"; overrides: Overrides };
const rootReducer = (o: Overrides, a: LoadAction): Overrides => (a.type === "load" ? a.overrides : reducer(o, a));

const DEGRADED_MESSAGE: Record<NonNullable<Review["degradedReason"]>, string> = {
  no_key: "The AI step is not configured on this server, so this is a rules-only review.",
  error: "The AI step failed, so this is a rules-only review.",
  timeout: "The AI step took longer than 15 seconds, so this is a rules-only review.",
  offline: "Offline mode is on: this review was made in your browser, nothing was sent anywhere and no AI was used.",
};

export default function BriefReadyApp() {
  const [text, setText] = useState("");
  const [analyzedText, setAnalyzedText] = useState("");
  const [review, setReview] = useState<Review | null>(null);
  const [overrides, dispatch] = useReducer(rootReducer, undefined, emptyOverrides);
  const [loading, setLoading] = useState(false);
  // Set synchronously, so a fast double click can't start two requests before React re-renders.
  const busy = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [resumable, setResumable] = useState<storage.Saved | null>(null);
  const [undo, setUndo] = useState<Overrides | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [active, setActive] = useState<Span | null>(null);
  const [tab, setTab] = useState<TabId>("review");
  const [offline, setOffline] = useState(false);
  // Reply loop: every version (v1 = request alone, v2 = + reply 1 …) and the one on screen.
  const [versions, setVersions] = useState<storage.Version[]>([]);
  const [cur, setCur] = useState(0);
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyDraft, setReplyDraft] = useState("");
  const replyRef = useRef<HTMLTextAreaElement | null>(null);
  // Scope-creep guard: shown once the brief is locked as agreed.
  const [scope, setScope] = useState<storage.ScopeState | null>(null);
  const visibleTabs = TABS.filter((t) => t.id !== "scope" || scope);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const resultsRef = useRef<HTMLHeadingElement | null>(null);

  function openSaved(saved: storage.Saved, message: string) {
    const { versions: vs, cur: c } = storage.versionsOf(saved);
    setText(saved.text);
    setAnalyzedText(saved.text);
    setVersions(vs);
    setCur(c);
    setReview(vs[c].review);
    dispatch({ type: "load", overrides: { ...emptyOverrides(), ...vs[c].overrides } });
    setScope(saved.scope ?? null);
    if (!saved.scope) setTab((t) => (t === "scope" ? "review" : t));
    setNotice(message);
    setResumable(null);
  }

  // The last review lives in this browser. After a refresh, reopen it; on a new
  // visit, start at the input box and offer to continue it. localStorage only
  // exists after hydration, so this must run in an effect (reading it during
  // render would make server and client HTML differ).
  useEffect(() => {
    const last = storage.loadLast();
    if (!last || !ReviewSchema.safeParse(last.review).success) return;
    if (storage.wasOpen()) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time sync from browser storage
      openSaved(last, "Restored your review and edits after the refresh.");
    } else {
      setResumable(last);
    }
  }, []);

  // Offline preference lives in this browser.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time sync from browser storage
    setOffline(storage.loadOffline());
  }, []);

  function toggleOffline(on: boolean) {
    setOffline(on);
    storage.saveOffline(on);
  }

  // Remember (for this tab only) whether a review is on screen.
  useEffect(() => {
    storage.markOpen(!!review);
  }, [review]);

  // The versions list with the on-screen version's live review and edits written in.
  const liveVersions = useMemo(
    () => versions.map((v, i) => (i === cur && review ? { ...v, review, overrides } : v)),
    [versions, cur, review, overrides],
  );

  // Persist edits locally (never on a server).
  useEffect(() => {
    if (review && analyzedText) {
      storage.save({ text: analyzedText, review, overrides, savedAt: Date.now(), versions: liveVersions, cur, scope });
    }
  }, [review, overrides, analyzedText, liveVersions, cur, scope]);

  const replies = useMemo(() => versions[cur]?.replies ?? [], [versions, cur]);
  const conversation = useMemo(() => combine(analyzedText, replies), [analyzedText, replies]);
  const sample = useMemo(() => SAMPLES.find((x) => x.text.trim() === analyzedText.trim()), [analyzedText]);
  const isLatest = cur === versions.length - 1;
  const changedKeys = useMemo(() => new Set((versions[cur]?.changes ?? []).map((c) => c.key)), [versions, cur]);

  const view = useMemo(() => (review ? derive(review, overrides) : null), [review, overrides]);

  const marks = useMemo<Mark[]>(() => {
    if (!view) return [];
    const m: Mark[] = [];
    for (const i of view.items) {
      if (i.start === undefined || i.end === undefined || i.status === "missing") continue;
      m.push({ start: i.start, end: i.end, tone: i.status === "confirmed" ? "confirmed" : "unclear" });
    }
    for (const id of DECISION_IDS) {
      const d = view.decisions[id];
      if (d.start === undefined || d.end === undefined || d.status === "missing") continue;
      m.push({ start: d.start, end: d.end, tone: d.status === "confirmed" ? "confirmed" : "unclear" });
    }
    for (const v of view.vague) m.push({ start: v.start, end: v.end, tone: "unclear" });
    return m;
  }, [view]);

  function showReview(t: string, r: Review) {
    storage.clear(t);
    setAnalyzedText(t);
    setVersions([{ replies: [], review: r, overrides: emptyOverrides(), changes: [], replaced: [], savedAt: Date.now() }]);
    setCur(0);
    setReplyOpen(false);
    setReplyDraft("");
    setScope(null);
    setReview(r);
    dispatch({ type: "load", overrides: emptyOverrides() });
    setTab("review");
    requestAnimationFrame(() => resultsRef.current?.focus());
  }

  async function analyze(force = false, useOffline = offline) {
    if (busy.current) return; // the same action twice never sends two requests
    const t = (review && force ? analyzedText : text).trim();
    if (!t) {
      setError("Paste a project request first, or pick a sample.");
      return;
    }
    setError(null);
    setNotice(null);
    setUndo(null);
    if (!force) {
      // Saved edits for this request live in this browser; reopening them sends nothing anywhere.
      const saved = storage.load(t);
      // A saved rules-only review is not reused: ask again.
      const reusable = saved && (!saved.review.degraded || (useOffline && saved.review.degradedReason === "offline"));
      if (saved && reusable && ReviewSchema.safeParse(saved.review).success) {
        openSaved(saved, "Restored your saved edits for this request.");
        setTab("review");
        requestAnimationFrame(() => resultsRef.current?.focus());
        return;
      }
    }
    const r = await requestReview(t, [], useOffline);
    if (r) showReview(t, r);
  }

  /** One analysis of the request (+ replies). Shows an error and returns null on failure. */
  async function requestReview(t: string, withReplies: string[], useOffline: boolean): Promise<Review | null> {
    // Rules only, computed here: no fetch, nothing leaves the browser.
    if (useOffline) return offlineReview(t, withReplies);
    busy.current = true;
    setLoading(true);
    setElapsed(0);
    const started = Date.now();
    const tick = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45_000);
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(withReplies.length ? { text: t, replies: withReplies } : { text: t }),
        signal: controller.signal,
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error ?? `The server returned an error (${res.status}).`);
      const parsed = ReviewSchema.safeParse(json);
      if (!parsed.success) throw new Error("The server sent a review in an unexpected format.");
      return parsed.data;
    } catch (e) {
      const err = e as Error;
      setError(
        err.name === "AbortError"
          ? "The analysis took too long. Please try again."
          : err.message.startsWith("Failed to fetch")
            ? "Could not reach the server. Check your connection and try again."
            : err.message,
      );
      return null;
    } finally {
      clearTimeout(timer);
      clearInterval(tick);
      busy.current = false;
      setLoading(false);
    }
  }

  /**
   * Build version base+2 from version base+1 plus `withReplies`, dropping any
   * later versions (used to add a reply on the latest version, or to retry the
   * AI step for the latest reply).
   */
  async function makeVersion(base: number, withReplies: string[], useOffline = offline) {
    if (busy.current) return;
    const prev = liveVersions[base];
    if (!prev) return;
    setError(null);
    setNotice(null);
    setUndo(null);
    const next = await requestReview(analyzedText, withReplies, useOffline);
    if (!next) return;
    const merged = mergeVersion(prev.review, next);
    const changes = diffReviews(derive(prev.review, prev.overrides), merged);
    const { overrides: carried, replaced } = carryOverrides(prev.overrides, merged, changes);
    const v = { replies: withReplies, review: merged, overrides: carried, changes, replaced, savedAt: Date.now() };
    setVersions([...liveVersions.slice(0, base + 1), v]);
    setCur(base + 1);
    setReview(merged);
    dispatch({ type: "load", overrides: carried });
    setReplyDraft("");
    setReplyOpen(false);
    setTab("review");
    setNotice(
      changes.length
        ? `Brief v${base + 2}: the client's reply changed ${changes.length} point${changes.length > 1 ? "s" : ""}. See "What changed" above.`
        : `Brief v${base + 2}: the reply didn't settle any open point. A bare "yes" or "ok" confirms nothing; ask the client to state the detail.`,
    );
    requestAnimationFrame(() => resultsRef.current?.focus());
  }

  function addReply() {
    const draft = replyDraft.trim();
    if (!draft) {
      setError("Paste the client's reply first.");
      return;
    }
    if (replies.length >= MAX_REPLIES) {
      setError(`You can add up to ${MAX_REPLIES} replies to one request. Start a new request for a fresh conversation.`);
      return;
    }
    const total = analyzedText.length + [...replies, draft].reduce((a, r) => a + r.length, 0);
    if (total > MAX_TOTAL_CHARS) {
      setError(`The request and replies together are limited to ${MAX_TOTAL_CHARS.toLocaleString()} characters.`);
      return;
    }
    makeVersion(cur, [...replies, draft]);
  }

  /** Retry the AI step for the version on screen (only offered on the latest version). */
  function retryAi() {
    if (offline) toggleOffline(false);
    if (cur === 0) analyze(true, false);
    else makeVersion(cur - 1, replies, false);
  }

  function lock() {
    if (!view) return;
    const locked = lockBrief(view, cur + 1);
    setScope({ locked, replies, message: "", checkedMessage: "", result: null, draft: null });
    setTab("scope");
    setNotice(
      `Brief v${cur + 1} locked as agreed (${locked.points.length} points). When the client asks for something later, paste their message in "Scope check".`,
    );
  }

  function unlock() {
    setScope(null);
    setTab("review");
    setNotice("Brief unlocked. Lock it again once it is agreed.");
  }

  async function checkScope() {
    if (busy.current || !scope) return;
    const message = scope.message.trim();
    if (!message) {
      setError("Paste the client's new message first.");
      return;
    }
    setError(null);
    const open = scope.locked.open;
    let result = null;
    if (offline) {
      result = rulesOnlyScope(message, { points: scope.locked.points, open }, "offline");
    } else {
      busy.current = true;
      setLoading(true);
      setElapsed(0);
      const started = Date.now();
      const tick = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 45_000);
      try {
        const res = await fetch("/api/scope", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ request: analyzedText, replies: scope.replies, points: scope.locked.points, open, message }),
          signal: controller.signal,
        });
        const json = await res.json().catch(() => null);
        if (!res.ok) throw new Error(json?.error ?? `The server returned an error (${res.status}).`);
        const parsed = ScopeResultSchema.safeParse(json);
        if (!parsed.success) throw new Error("The server sent a scope check in an unexpected format.");
        result = parsed.data;
      } catch (e) {
        const err = e as Error;
        setError(
          err.name === "AbortError"
            ? "The scope check took too long. Please try again."
            : err.message.startsWith("Failed to fetch")
              ? "Could not reach the server. Check your connection, or turn on Offline for a rules-only check."
              : err.message,
        );
      } finally {
        clearTimeout(timer);
        clearInterval(tick);
        busy.current = false;
        setLoading(false);
      }
    }
    if (result) setScope((s) => (s ? { ...s, result, checkedMessage: message, draft: null } : s));
  }

  const scopeDraft = scope?.result
    ? scope.draft ?? changeRequestDraft(scope.result.asks, scope.locked.points, scope.locked.lockedAt)
    : "";

  function switchVersion(i: number) {
    if (i === cur || !liveVersions[i]) return;
    setVersions(liveVersions);
    setCur(i);
    setReview(liveVersions[i].review);
    dispatch({ type: "load", overrides: { ...emptyOverrides(), ...liveVersions[i].overrides } });
    setUndo(null);
    setNotice(null);
    setActive(null);
  }

  function newRequest() {
    setReview(null);
    setScope(null);
    setVersions([]);
    setCur(0);
    setReplyOpen(false);
    setReplyDraft("");
    setNotice(null);
    setError(null);
    setActive(null);
    setUndo(null);
  }

  function clearSaved() {
    setUndo(overrides);
    storage.clear(analyzedText);
    dispatch({ type: "reset" });
    setNotice("Saved edits cleared. Labels, brief, checklist and questions are back to the generated version.");
  }

  function undoClear() {
    if (!undo) return;
    dispatch({ type: "load", overrides: undo });
    setUndo(null);
    setNotice("Your edits are back.");
  }

  function onTabKey(e: KeyboardEvent<HTMLButtonElement>) {
    const idx = visibleTabs.findIndex((t) => t.id === tab);
    let next = idx;
    if (e.key === "ArrowRight") next = (idx + 1) % visibleTabs.length;
    else if (e.key === "ArrowLeft") next = (idx - 1 + visibleTabs.length) % visibleTabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = visibleTabs.length - 1;
    else return;
    e.preventDefault();
    setTab(visibleTabs[next].id);
    tabRefs.current[visibleTabs[next].id]?.focus();
  }

  const copyText = (): string => {
    if (!view) return "";
    switch (tab) {
      case "review":
        return reviewMarkdown(view.items, view.decisions, view.vague);
      case "brief":
        return briefMarkdown(view.brief, cur + 1);
      case "checklist":
        return checklistMarkdown(view.checklist, overrides.ticked);
      case "questions":
        return questionsMarkdown(view.questions);
      case "scope":
        return scopeDraft;
    }
  };

  function downloadMd() {
    if (!view || !review) return;
    const md = fullMarkdown({
      request: analyzedText,
      replies,
      version: cur + 1,
      changes: cur > 0 ? changesMarkdown(liveVersions.slice(0, cur + 1)) : undefined,
      review: reviewMarkdown(view.items, view.decisions, view.vague),
      brief: briefMarkdown(view.brief, cur + 1),
      checklist: checklistMarkdown(view.checklist, overrides.ticked),
      questions: questionsMarkdown(view.questions),
      degraded: review.degraded,
    });
    const url = URL.createObjectURL(new Blob([md], { type: "text/markdown;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "briefready-brief.md";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  const counts = view
    ? {
        confirmed: view.items.filter((i) => i.status === "confirmed").length +
          DECISION_IDS.filter((id) => view.decisions[id].status === "confirmed").length,
        unclear: view.items.filter((i) => i.status === "unclear").length +
          DECISION_IDS.filter((id) => view.decisions[id].status === "unclear").length +
          groupVague(view).standalone.length,
        missing: view.items.filter((i) => i.status === "missing").length +
          DECISION_IDS.filter((id) => view.decisions[id].status === "missing").length,
      }
    : null;

  return (
    <div className="theme-glass mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:py-10">
      <header className="mb-6">
        <div className="flex items-center justify-between gap-4">
          <p data-intro-target className="inline-block text-3xl font-bold tracking-tight text-indigo-700 sm:text-4xl">
            BriefReady
          </p>
          <ThemeToggle />
        </div>
        <h1 className="mt-2 text-2xl font-bold text-slate-900 sm:text-3xl">
          Know exactly what your client said, and what they didn&apos;t.
        </h1>
        <p className="mt-2 max-w-3xl text-slate-600">
          Paste one project request. BriefReady separates <strong>Confirmed</strong> requirements (each backed by an
          exact quote, checked in code) from <strong>Unclear</strong> wording and <strong>Missing</strong> decisions,
          then drafts an editable brief, a checklist and questions for the client.
        </p>
      </header>

      {!review && resumable && (
        <p className="banner mb-4 border-indigo-300 bg-slate-50 text-slate-800">
          <Info className="mt-0.5 shrink-0" />
          <span>
            You have a saved review in this browser from{" "}
            {new Date(resumable.savedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}:{" "}
            <q className="italic">{resumable.text.replace(/\s+/g, " ").slice(0, 70).trim()}
            {resumable.text.length > 70 ? "…" : ""}</q>{" "}
            <button
              type="button"
              className="btn-link"
              onClick={() => openSaved(resumable, "Restored your last review and edits from this browser.")}
            >
              Continue it
            </button>
          </span>
        </p>
      )}

      {!review && (
        <section aria-labelledby="input-heading" className="card beam p-4 sm:p-6">
          <h2 id="input-heading" className="sr-only">Project request</h2>
          <label htmlFor="request" className="block text-sm font-medium text-slate-900">
            Paste one project request (chat message or email)
          </label>
          <textarea
            id="request"
            value={text}
            maxLength={MAX}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) analyze();
            }}
            rows={10}
            placeholder="e.g. Hi, we need a website for our café with an online menu…"
            aria-describedby="request-count request-privacy"
            className="field mt-2 w-full resize-y text-[15px] leading-6 text-slate-900"
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <p id="request-count" className={`text-xs ${text.length >= MAX ? "text-rose-700" : "text-slate-500"}`}>
              {text.length.toLocaleString()} / {MAX.toLocaleString()} characters
            </p>
            <div className="flex flex-wrap items-center gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={offline}
                onChange={(e) => toggleOffline(e.target.checked)}
                aria-describedby="offline-help"
                className="h-4 w-4 accent-indigo-600"
              />
              Offline <span id="offline-help" className="text-xs text-slate-500">(no AI, nothing leaves this browser)</span>
            </label>
            <button type="button" className="btn-primary" onClick={() => analyze()} disabled={loading}>
              {loading ? (
                <>
                  <Spinner /> Analysing…
                </>
              ) : (
                "Analyse request"
              )}
            </button>
            </div>
          </div>
          {loading && (
            <p className="mt-3 text-sm text-slate-600">
              <span role="status">
                Checking wording with rules, then reading the request with the AI and checking every quote.
              </span>{" "}
              <span aria-hidden="true">{elapsed} s</span>
              {elapsed >= 8 && (
                <span className="block text-xs text-slate-500">
                  The AI is busy. If it takes longer than 15 s you get a rules-only review, and you can retry the
                  AI step from there.
                </span>
              )}
            </p>
          )}
          <div className="mt-4">
            <p className="text-sm font-medium text-slate-800">Or try a sample:</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {SAMPLES.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    setText(s.text);
                    setError(null);
                  }}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
          {error && (
            <p role="alert" className="mt-4 flex items-start gap-2 rounded-lg bg-rose-50 p-3 text-sm text-rose-800">
              <AlertTriangle className="mt-0.5 shrink-0" /> {error}
            </p>
          )}
          <p id="request-privacy" className="mt-4 flex items-start gap-2 text-xs text-slate-600">
            <Shield className="mt-0.5 shrink-0" />
            Requests are not stored on our server. The text is sent once to the AI model to analyse it, and your
            edits stay in this browser. Remove names, phone numbers or other personal details you don&apos;t want
            processed.
          </p>
        </section>
      )}

      {review && view && counts && (
        <div>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 ref={resultsRef} tabIndex={-1} className="text-lg font-semibold text-slate-900 outline-none">
              Review: {counts.confirmed} confirmed, {counts.unclear} unclear, {counts.missing} missing
            </h2>
            <div className="flex flex-wrap gap-2">
              {isLatest && replies.length < MAX_REPLIES && (
                <button
                  type="button"
                  className="btn-primary"
                  aria-expanded={replyOpen}
                  aria-controls="reply-box"
                  onClick={() => {
                    setReplyOpen((o) => !o);
                    requestAnimationFrame(() => replyRef.current?.focus());
                  }}
                >
                  Paste client reply
                </button>
              )}
              {!scope && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={lock}
                  title="Save this version as the agreed brief, then check later client messages against it"
                >
                  Lock as agreed
                </button>
              )}
              <button type="button" className="btn-secondary" onClick={newRequest}>
                New request
              </button>
              <button type="button" className="btn-secondary" onClick={clearSaved}>
                Clear saved edits
              </button>
              <button type="button" className="btn-primary" onClick={downloadMd}>
                <Download /> Download .md
              </button>
            </div>
          </div>

          {versions.length > 1 && (
            <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="Brief versions">
              <span className="text-sm text-slate-700">Version:</span>
              {versions.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  aria-pressed={i === cur}
                  onClick={() => switchVersion(i)}
                  className={`rounded-full px-3 py-1 text-sm ring-1 ring-inset ${i === cur ? "bg-indigo-600 font-semibold text-white ring-indigo-600" : "bg-white text-slate-700 ring-slate-300 hover:ring-slate-400"}`}
                >
                  v{i + 1}
                  <span className="sr-only">{i === 0 ? " (the request alone)" : ` (after client reply ${i})`}</span>
                </button>
              ))}
              {!isLatest && (
                <span className="text-xs text-slate-600">
                  Viewing an earlier version. Your edits here are kept for v{cur + 1}.{" "}
                  <button type="button" className="btn-link" onClick={() => switchVersion(versions.length - 1)}>
                    Go to the latest (v{versions.length})
                  </button>
                </span>
              )}
            </div>
          )}

          {replyOpen && isLatest && (
            <section id="reply-box" aria-labelledby="reply-heading" className="card mb-4 p-4">
              <h3 id="reply-heading" className="text-sm font-semibold text-slate-900">
                Paste the client&apos;s reply (makes v{versions.length + 1})
              </h3>
              <p className="mt-1 text-xs text-slate-600">
                BriefReady reads it together with the request. A point becomes Confirmed only if the reply states it, quoted
                word for word; a bare &ldquo;yes&rdquo; or &ldquo;sounds good&rdquo; confirms nothing. Your edits carry over
                unless the reply changes that point. Reply {replies.length + 1} of up to {MAX_REPLIES}.
              </p>
              <label htmlFor="reply" className="sr-only">Client reply</label>
              <textarea
                id="reply"
                ref={replyRef}
                value={replyDraft}
                maxLength={MAX_SOURCE_CHARS}
                onChange={(e) => setReplyDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) addReply();
                  if (e.key === "Escape") setReplyOpen(false);
                }}
                rows={5}
                placeholder="e.g. Launch date is 15 January. Please use WordPress. Two rounds of revisions is fine."
                aria-describedby="reply-count"
                className="field mt-2 w-full resize-y text-[15px] leading-6 text-slate-900"
              />
              {sample?.reply && replyDraft.trim() !== sample.reply && (
                <button type="button" className="btn-link mt-1 text-sm" onClick={() => setReplyDraft(sample.reply!)}>
                  Use the sample client reply
                </button>
              )}
              <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                <p id="reply-count" className={`text-xs ${replyDraft.length >= MAX_SOURCE_CHARS ? "text-rose-700" : "text-slate-500"}`}>
                  {replyDraft.length.toLocaleString()} / {MAX_SOURCE_CHARS.toLocaleString()} characters
                  {offline && " · Offline: rules only"}
                </p>
                <div className="flex gap-2">
                  <button type="button" className="btn-secondary" onClick={() => setReplyOpen(false)}>
                    Cancel
                  </button>
                  <button type="button" className="btn-primary" onClick={addReply} disabled={loading}>
                    {loading ? (
                      <>
                        <Spinner /> Analysing…
                      </>
                    ) : (
                      "Update the brief"
                    )}
                  </button>
                </div>
              </div>
              {loading && (
                <p className="mt-2 text-sm text-slate-600">
                  <span role="status">Reading the request and the reply together, then checking every quote.</span>{" "}
                  <span aria-hidden="true">{elapsed} s</span>
                </p>
              )}
            </section>
          )}

          {cur > 0 && versions[cur] && (
            <section aria-labelledby="changes-heading" className="card mb-4 p-4">
              <h3 id="changes-heading" className="text-sm font-semibold text-slate-900">
                What changed in v{cur + 1} (client reply {cur})
              </h3>
              {versions[cur].changes.length ? (
                <ul className="mt-2 space-y-1 text-sm text-slate-800">
                  {versions[cur].changes.map((c) => (
                    <li key={c.key} className="flex gap-2">
                      <span aria-hidden="true" className="text-indigo-700">•</span>
                      <span>{changeLine(c)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-slate-700">
                  No open point was settled by this reply. A bare &ldquo;yes&rdquo; or &ldquo;ok&rdquo; confirms nothing: ask
                  the client to state the detail.
                </p>
              )}
              {versions[cur].replaced.length > 0 && (
                <p className="mt-2 text-xs text-slate-600">
                  The client&apos;s answer replaced your earlier brief edit for: {versions[cur].replaced.join(", ")}.
                </p>
              )}
            </section>
          )}

          <div className="mb-4 space-y-2">
            <p className="banner border-indigo-300 bg-slate-50 text-slate-800">
              <Info className="mt-0.5 shrink-0" />
              <span>
                <strong>Draft: review before sending.</strong> Confirmed points carry an exact quote from the request
                {replies.length > 0 ? " or a client reply" : ""};
                every other field stays &ldquo;To be confirmed&rdquo; until the client answers.
              </span>
            </p>
            {review.degraded && review.degradedReason && (
              <p className="banner border-amber-300 bg-amber-50 text-amber-900" role="status">
                <AlertTriangle className="mt-0.5 shrink-0" />
                <span>
                  <strong>{review.degradedReason === "offline" ? "Offline review: rules only, nothing Confirmed." : "Rules-only review."}</strong>{" "}
                  {DEGRADED_MESSAGE[review.degradedReason]} Vague wording and
                  decisions were checked by keyword rules; deliverables and features were not extracted.{" "}
                  <button
                    type="button"
                    className="btn-link"
                    onClick={retryAi}
                    disabled={loading || !isLatest}
                  >
                    {loading ? "Retrying…" : review.degradedReason === "offline" ? "Turn offline off and use the AI" : "Try the AI step again"}
                  </button>
                </span>
              </p>
            )}
            {!!review.verifier?.downgraded && (
              <p className="banner border-slate-200 bg-slate-50 text-slate-800">
                <Shield className="mt-0.5 shrink-0" />
                <span>
                  The quote verifier downgraded {review.verifier.downgraded} AI claim
                  {review.verifier.downgraded > 1 ? "s" : ""} because the quote was not found word for word in the
                  request, or rested only on vague wording.
                </span>
              </p>
            )}
            {notice && (
              <p className="banner border-slate-200 bg-white text-slate-700" role="status">
                <Info className="mt-0.5 shrink-0" />
                <span>
                  {notice}{" "}
                  {undo && (
                    <button type="button" className="btn-link" onClick={undoClear}>
                      Undo
                    </button>
                  )}
                  {notice.startsWith("Restored") && (
                    <button type="button" className="btn-link" onClick={() => analyze(true)} disabled={loading}>
                      {loading ? "Analysing…" : "Re-analyse"}
                    </button>
                  )}
                </span>
              </p>
            )}
            {error && (
              <p role="alert" className="banner border-rose-200 bg-rose-50 text-rose-800">
                <AlertTriangle className="mt-0.5 shrink-0" /> {error}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start">
            <div className="lg:sticky lg:top-4">
              <OriginalPanel text={conversation.text} marks={marks} active={active} sections={conversation.segments} />
            </div>

            <section className="card beam" aria-label="Editable draft">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-2 pt-2 sm:px-4">
                <div
                  role="tablist"
                  aria-label="Draft sections"
                  className="-mx-2 flex max-w-full gap-1 overflow-x-auto overflow-y-hidden px-2 sm:mx-0 sm:px-0"
                >
                  {visibleTabs.map((t) => (
                    <button
                      key={t.id}
                      ref={(el) => {
                        tabRefs.current[t.id] = el;
                      }}
                      role="tab"
                      id={`tab-${t.id}`}
                      aria-selected={tab === t.id}
                      aria-controls={`panel-${t.id}`}
                      tabIndex={tab === t.id ? 0 : -1}
                      onClick={() => setTab(t.id)}
                      onKeyDown={onTabKey}
                      className={`tab ${tab === t.id ? "tab-active" : ""}`}
                    >
                      {t.label}
                      {t.id === "questions" && <span className="ml-1 text-xs text-slate-500">({view.questions.length})</span>}
                      {t.id === "checklist" && <span className="ml-1 text-xs text-slate-500">({view.checklist.length})</span>}
                    </button>
                  ))}
                </div>
                <div className="pb-2">
                  {(tab !== "scope" || scopeDraft) && (
                    <CopyButton
                      getText={copyText}
                      label={tab === "scope" ? "Copy message" : `Copy ${TABS.find((t) => t.id === tab)!.label.toLowerCase()}`}
                    />
                  )}
                </div>
              </div>
              <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="p-4">
                {tab === "review" && (
                  <ReviewTab
                    view={view}
                    dispatch={dispatch}
                    setActive={setActive}
                    summary={review.summary}
                    dismissedCount={overrides.dismissed.length}
                    changed={changedKeys}
                    version={cur + 1}
                  />
                )}
                {tab === "brief" && <BriefTab view={view} dispatch={dispatch} version={cur + 1} />}
                {tab === "checklist" && <ChecklistTab view={view} dispatch={dispatch} ticked={overrides.ticked} />}
                {tab === "questions" && <QuestionsTab view={view} dispatch={dispatch} />}
                {tab === "scope" && scope && (
                  <ScopeTab
                    locked={scope.locked}
                    message={scope.message}
                    setMessage={(m) => setScope((s) => (s ? { ...s, message: m } : s))}
                    result={scope.result}
                    checkedMessage={scope.checkedMessage}
                    onCheck={checkScope}
                    loading={loading}
                    elapsed={elapsed}
                    draft={scopeDraft}
                    setDraft={(d) => setScope((s) => (s ? { ...s, draft: d } : s))}
                    draftEdited={scope.draft !== null}
                    resetDraft={() => setScope((s) => (s ? { ...s, draft: null } : s))}
                    sampleMessage={sample?.later}
                    onUnlock={unlock}
                    offline={offline}
                  />
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      <footer className="mt-10 border-t border-slate-200 pt-4 text-xs text-slate-600">
        BriefReady never sends anything to your client: you copy and send. No accounts, no database.
        {review?.model && <> AI model: {review.model}.</>}
      </footer>
    </div>
  );
}
