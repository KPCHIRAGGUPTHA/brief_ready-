"use client";

import { useEffect, useMemo, useReducer, useRef, useState, type KeyboardEvent } from "react";
import type { Mark } from "@/lib/highlight";
import {
  briefMarkdown,
  checklistMarkdown,
  fullMarkdown,
  questionsMarkdown,
  reviewMarkdown,
} from "@/lib/markdown";
import { SAMPLES } from "@/lib/samples";
import { DECISION_IDS, ReviewSchema, type Review } from "@/lib/schema";
import { derive, emptyOverrides, groupVague, reducer, type Action, type Overrides } from "@/lib/state";
import { offlineReview } from "@/lib/offline";
import * as storage from "@/lib/storage";
import { CopyButton } from "./CopyButton";
import { AlertTriangle, Download, Info, Shield, Spinner } from "./Icons";
import { OriginalPanel, type Span } from "./OriginalPanel";
import { BriefTab, ChecklistTab, QuestionsTab } from "./OutputTabs";
import { ReviewTab } from "./ReviewTab";

const MAX = 5000;
const TABS = [
  { id: "review", label: "Review" },
  { id: "brief", label: "Brief" },
  { id: "checklist", label: "Checklist" },
  { id: "questions", label: "Client questions" },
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
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [resumable, setResumable] = useState<storage.Saved | null>(null);
  const [undo, setUndo] = useState<Overrides | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [active, setActive] = useState<Span | null>(null);
  const [tab, setTab] = useState<TabId>("review");
  const [offline, setOffline] = useState(false);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const resultsRef = useRef<HTMLHeadingElement | null>(null);

  function openSaved(saved: storage.Saved, message: string) {
    setText(saved.text);
    setAnalyzedText(saved.text);
    setReview(saved.review);
    dispatch({ type: "load", overrides: { ...emptyOverrides(), ...saved.overrides } });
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

  // Persist edits locally (never on a server).
  useEffect(() => {
    if (review && analyzedText) storage.save({ text: analyzedText, review, overrides, savedAt: Date.now() });
  }, [review, overrides, analyzedText]);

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
    setReview(r);
    dispatch({ type: "load", overrides: emptyOverrides() });
    setTab("review");
    requestAnimationFrame(() => resultsRef.current?.focus());
  }

  async function analyze(force = false, useOffline = offline) {
    if (loading) return; // the same action twice never sends two requests
    const t = (review && force ? analyzedText : text).trim();
    if (!t) {
      setError("Paste a project request first, or pick a sample.");
      return;
    }
    setError(null);
    setNotice(null);
    setUndo(null);
    if (useOffline) {
      // Rules only, computed here: no fetch, nothing leaves the browser.
      showReview(t, offlineReview(t));
      return;
    }
    if (!force) {
      const saved = storage.load(t);
      // A saved rules-only review is not reused: ask the AI again.
      if (saved && !saved.review.degraded && ReviewSchema.safeParse(saved.review).success) {
        setAnalyzedText(t);
        setReview(saved.review);
        dispatch({ type: "load", overrides: { ...emptyOverrides(), ...saved.overrides } });
        setNotice("Restored your saved edits for this request.");
        setTab("review");
        requestAnimationFrame(() => resultsRef.current?.focus());
        return;
      }
    }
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
        body: JSON.stringify({ text: t }),
        signal: controller.signal,
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error ?? `The server returned an error (${res.status}).`);
      const parsed = ReviewSchema.safeParse(json);
      if (!parsed.success) throw new Error("The server sent a review in an unexpected format.");
      showReview(t, parsed.data);
    } catch (e) {
      const err = e as Error;
      setError(
        err.name === "AbortError"
          ? "The analysis took too long. Please try again."
          : err.message.startsWith("Failed to fetch")
            ? "Could not reach the server. Check your connection and try again."
            : err.message,
      );
    } finally {
      clearTimeout(timer);
      clearInterval(tick);
      setLoading(false);
    }
  }

  function newRequest() {
    setReview(null);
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
    const idx = TABS.findIndex((t) => t.id === tab);
    let next = idx;
    if (e.key === "ArrowRight") next = (idx + 1) % TABS.length;
    else if (e.key === "ArrowLeft") next = (idx - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = TABS.length - 1;
    else return;
    e.preventDefault();
    setTab(TABS[next].id);
    tabRefs.current[TABS[next].id]?.focus();
  }

  const copyText = (): string => {
    if (!view) return "";
    switch (tab) {
      case "review":
        return reviewMarkdown(view.items, view.decisions, view.vague);
      case "brief":
        return briefMarkdown(view.brief);
      case "checklist":
        return checklistMarkdown(view.checklist, overrides.ticked);
      case "questions":
        return questionsMarkdown(view.questions);
    }
  };

  function downloadMd() {
    if (!view || !review) return;
    const md = fullMarkdown({
      request: analyzedText,
      review: reviewMarkdown(view.items, view.decisions, view.vague),
      brief: briefMarkdown(view.brief),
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
        <p data-intro-target className="inline-block text-3xl font-bold tracking-tight text-indigo-700 sm:text-4xl">
          BriefReady
        </p>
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

          <div className="mb-4 space-y-2">
            <p className="banner border-indigo-300 bg-slate-50 text-slate-800">
              <Info className="mt-0.5 shrink-0" />
              <span>
                <strong>Draft: review before sending.</strong> Confirmed points carry an exact quote from the request;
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
                    onClick={() => {
                      if (review.degradedReason === "offline") toggleOffline(false);
                      analyze(true, false);
                    }}
                    disabled={loading}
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
              <OriginalPanel text={analyzedText} marks={marks} active={active} />
            </div>

            <section className="card beam" aria-label="Editable draft">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-2 pt-2 sm:px-4">
                <div
                  role="tablist"
                  aria-label="Draft sections"
                  className="-mx-2 flex max-w-full gap-1 overflow-x-auto overflow-y-hidden px-2 sm:mx-0 sm:px-0"
                >
                  {TABS.map((t) => (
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
                  <CopyButton getText={copyText} label={`Copy ${TABS.find((t) => t.id === tab)!.label.toLowerCase()}`} />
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
                  />
                )}
                {tab === "brief" && <BriefTab view={view} dispatch={dispatch} />}
                {tab === "checklist" && <ChecklistTab view={view} dispatch={dispatch} ticked={overrides.ticked} />}
                {tab === "questions" && <QuestionsTab view={view} dispatch={dispatch} />}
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
