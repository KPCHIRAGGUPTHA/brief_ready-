"use client";

import type { Dispatch } from "react";
import { createPortal } from "react-dom";
import { BRIEF_FIELDS, TBC } from "@/lib/brief";
import type { Action, Derived } from "@/lib/state";

export function BriefTab({ view, dispatch, version = 1 }: { view: Derived; dispatch: Dispatch<Action>; version?: number }) {
  const edited = BRIEF_FIELDS.some(({ key }) => view.brief[key] !== view.generatedBrief[key]);
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">
        {version > 1 && <strong className="mr-1 text-slate-900">Brief v{version}.</strong>}
        Filled only from Confirmed points. Everything else reads <em>{TBC}</em> until the client answers. All
        fields are editable.
      </p>
      <div className="grid gap-3">
        {BRIEF_FIELDS.map(({ key, label }) => {
          const value = view.brief[key];
          const tbc = value.trim() === TBC;
          const rows = Math.min(8, Math.max(1, value.split("\n").length));
          return (
            <div key={key} className="grid gap-1 sm:grid-cols-[10rem_1fr] sm:items-start sm:gap-3">
              <label htmlFor={`brief-${key}`} className="pt-2 text-sm font-medium text-slate-800">{label}</label>
              <textarea
                id={`brief-${key}`}
                rows={rows}
                value={value}
                onChange={(e) => dispatch({ type: "editBrief", key, value: e.target.value })}
                className={`field resize-y ${tbc ? "italic text-slate-500" : "text-slate-900"}`}
              />
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn-secondary" onClick={() => window.print()}>
          Print / Save as PDF
        </button>
        {edited && (
          <button type="button" className="btn-link" onClick={() => dispatch({ type: "resetBrief" })}>
            Reset brief to the generated version
          </button>
        )}
      </div>
      {typeof document !== "undefined" && createPortal(<PrintBrief view={view} version={version} />, document.body)}
    </div>
  );
}

/**
 * What "Print / Save as PDF" prints: the brief as plain text (textareas get
 * cut off on paper), then the checklist and the client questions. Hidden on
 * screen; in print, everything else on the page is hidden (globals.css).
 */
export function PrintBrief({ view, version }: { view: Derived; version: number }) {
  return (
    <div className="print-only" data-testid="print-brief">
      <h1>Project brief{version > 1 ? ` v${version}` : ""}</h1>
      <p className="print-meta">
        Prepared with BriefReady on {new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.
        Filled only from points the client confirmed in their own words; everything else reads &ldquo;{TBC}&rdquo;.
      </p>
      <dl>
        {BRIEF_FIELDS.map(({ key, label }) => (
          <div key={key} className="print-row">
            <dt>{label}</dt>
            <dd className={view.brief[key].trim() === TBC ? "print-tbc" : undefined}>{view.brief[key]}</dd>
          </div>
        ))}
      </dl>
      {view.checklist.length > 0 && (
        <>
          <h2>Checklist</h2>
          <ul>
            {view.checklist.map((c) => (
              <li key={c.id}>☐ {c.text}</li>
            ))}
          </ul>
        </>
      )}
      {view.questions.length > 0 && (
        <>
          <h2>Questions for the client</h2>
          <ol>
            {view.questions.map((q, i) => (
              <li key={i}>{q}</li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}

export function ChecklistTab({ view, dispatch, ticked }: { view: Derived; dispatch: Dispatch<Action>; ticked: Record<string, boolean> }) {
  if (!view.checklist.length) {
    return (
      <p className="text-sm text-slate-600">
        No confirmed deliverables or features yet. Send the client questions, or relabel a point as Confirmed in
        the Review tab once the client has agreed it.
      </p>
    );
  }
  const done = view.checklist.filter((c) => ticked[c.id]).length;
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">
        Built from Confirmed deliverables and features. {done} of {view.checklist.length} ticked.
      </p>
      <ul className="space-y-2">
        {view.checklist.map((c) => (
          <li key={c.id}>
            <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 bg-white p-3 hover:border-slate-300">
              <input
                type="checkbox"
                className="mt-0.5 size-4 accent-indigo-600"
                checked={!!ticked[c.id]}
                onChange={(e) => dispatch({ type: "tick", id: c.id, value: e.target.checked })}
              />
              <span className={`text-sm ${ticked[c.id] ? "text-slate-500 line-through" : "text-slate-900"}`}>{c.text}</span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function QuestionsTab({ view, dispatch }: { view: Derived; dispatch: Dispatch<Action> }) {
  const qs = view.questions;
  const set = (next: string[]) => dispatch({ type: "setQuestions", questions: next });
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">
        Ordered by delivery risk: deadline, scope, content, definition of done, budget, platform, revisions. Edit
        freely before sending.
      </p>
      {qs.length === 0 && <p className="text-sm text-slate-600">No open questions: every decision is confirmed.</p>}
      <ol className="space-y-2">
        {qs.map((q, i) => (
          <li key={i} className="flex items-start gap-2">
            <span className="w-6 shrink-0 pt-2 text-right text-sm font-medium text-slate-500">{i + 1}.</span>
            <label className="flex-1">
              <span className="sr-only">Question {i + 1}</span>
              <textarea
                rows={2}
                value={q}
                onChange={(e) => set(qs.map((x, j) => (j === i ? e.target.value : x)))}
                className="field w-full resize-y text-slate-900"
              />
            </label>
            <button
              type="button"
              className="btn-ghost mt-1"
              aria-label={`Remove question ${i + 1}`}
              onClick={() => set(qs.filter((_, j) => j !== i))}
            >
              Remove
            </button>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-3">
        <button type="button" className="btn-link" onClick={() => set([...qs, ""])}>
          + Add a question
        </button>
        {view.questionsEdited && (
          <button type="button" className="btn-link" onClick={() => dispatch({ type: "setQuestions", questions: null })}>
            Regenerate from current labels
          </button>
        )}
      </div>
    </div>
  );
}
