"use client";

import type { Dispatch } from "react";
import { DECISION_IDS, DECISION_LABELS, type DecisionId, type Status, type VagueTerm } from "@/lib/schema";
import { vagueKey, type Action, type Derived } from "@/lib/state";
import { X } from "./Icons";
import type { Span } from "./OriginalPanel";
import { STATUS_META, StatusBadge } from "./StatusBadge";

const CATEGORY_LABEL: Record<VagueTerm["category"], string> = {
  subjective: "Subjective",
  ambiguous: "Ambiguous adjective",
  time: "Vague time",
  loophole: "Open-ended",
  superlative: "Superlative",
};

interface Props {
  view: Derived;
  dispatch: Dispatch<Action>;
  setActive: (s: Span | null) => void;
  summary: string;
  dismissedCount: number;
}

function RelabelSelect({ value, onChange, label }: { value: Status; onChange: (s: Status) => void; label: string }) {
  return (
    <label className="shrink-0">
      <span className="sr-only">Change label for {label}</span>
      <select
        className="rounded-md border border-slate-300 bg-white px-1.5 py-1 text-xs text-slate-700"
        value={value}
        onChange={(e) => onChange(e.target.value as Status)}
      >
        <option value="confirmed">Confirmed</option>
        <option value="unclear">Unclear</option>
        <option value="missing">Missing</option>
      </select>
    </label>
  );
}

function Row({
  status,
  title,
  quote,
  reason,
  userSet,
  span,
  setActive,
  onRelabel,
}: {
  status: Status;
  title: string;
  quote?: string;
  reason?: string;
  userSet: boolean;
  span?: Span;
  setActive: (s: Span | null) => void;
  onRelabel: (s: Status) => void;
}) {
  const hasSpan = span && span.start < span.end;
  return (
    <li
      tabIndex={hasSpan ? 0 : -1}
      onMouseEnter={() => hasSpan && setActive(span)}
      onMouseLeave={() => setActive(null)}
      onFocus={() => hasSpan && setActive(span)}
      onBlur={() => setActive(null)}
      className="group rounded-lg border border-slate-200 bg-white p-3 outline-none hover:border-slate-300 focus-visible:ring-2 focus-visible:ring-indigo-500"
    >
      <div className="flex items-start gap-2">
        <StatusBadge status={status} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-slate-900">
            {title}
            {userSet && <span className="ml-2 text-xs font-normal text-indigo-700">(label set by you)</span>}
          </p>
          {quote && (
            <p className="mt-1 text-sm text-slate-700">
              <span className="quote-chip">“{quote}”</span>
            </p>
          )}
          {reason && <p className="mt-1 text-xs text-slate-600">{reason}</p>}
        </div>
        <RelabelSelect value={status} onChange={onRelabel} label={title} />
      </div>
    </li>
  );
}

export function ReviewTab({ view, dispatch, setActive, summary, dismissedCount }: Props) {
  const groups: Status[] = ["confirmed", "unclear", "missing"];
  return (
    <div className="space-y-6">
      {summary && (
        <p className="text-sm text-slate-700">
          <span className="font-medium text-slate-900">Summary: </span>
          {summary}
          <span className="ml-1 text-xs text-slate-500">(AI wording; the quotes below are the evidence)</span>
        </p>
      )}
      {groups.map((status) => {
        const items = view.items.filter((i) => i.status === status);
        const decisions = DECISION_IDS.filter((id) => view.decisions[id].status === status);
        const vague = status === "unclear" ? view.vague : [];
        const count = items.length + decisions.length + vague.length;
        const { Icon, label } = STATUS_META[status];
        return (
          <section key={status} aria-labelledby={`grp-${status}`}>
            <h3 id={`grp-${status}`} className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Icon /> {label} <span className="font-normal text-slate-500">({count})</span>
            </h3>
            {count === 0 ? (
              <p className="text-sm text-slate-500">
                {status === "confirmed"
                  ? "Nothing is confirmed by an exact quote yet."
                  : status === "unclear"
                    ? "No unclear wording found."
                    : "No missing decisions."}
              </p>
            ) : (
              <ul className="space-y-2">
                {items.map((i) => (
                  <Row
                    key={i.id}
                    status={i.status}
                    title={i.text}
                    quote={i.quote}
                    reason={i.status === "confirmed" ? undefined : i.reason}
                    userSet={i.userSet}
                    span={i.start !== undefined && i.end !== undefined ? { start: i.start, end: i.end } : undefined}
                    setActive={setActive}
                    onRelabel={(s) => dispatch({ type: "relabelItem", id: i.id, status: s })}
                  />
                ))}
                {decisions.map((id: DecisionId) => {
                  const d = view.decisions[id];
                  return (
                    <Row
                      key={id}
                      status={d.status}
                      title={`Decision: ${DECISION_LABELS[id]}`}
                      quote={d.quote}
                      reason={d.note}
                      userSet={d.userSet}
                      span={d.start !== undefined && d.end !== undefined ? { start: d.start, end: d.end } : undefined}
                      setActive={setActive}
                      onRelabel={(s) => dispatch({ type: "relabelDecision", id, status: s })}
                    />
                  );
                })}
                {vague.map((v) => (
                  <li
                    key={vagueKey(v)}
                    tabIndex={0}
                    onMouseEnter={() => setActive(v)}
                    onMouseLeave={() => setActive(null)}
                    onFocus={() => setActive(v)}
                    onBlur={() => setActive(null)}
                    className="rounded-lg border border-amber-200 bg-amber-50/40 p-3 outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  >
                    <div className="flex items-start gap-2">
                      <StatusBadge status="unclear" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-slate-900">
                          Vague wording <span className="quote-chip">“{v.term}”</span>
                          <span className="ml-2 text-xs font-normal text-slate-600">
                            {CATEGORY_LABEL[v.category]} (ISO 29148)
                          </span>
                        </p>
                        <p className="mt-1 text-xs text-slate-600">{v.reason}</p>
                      </div>
                      <button
                        type="button"
                        className="btn-ghost shrink-0"
                        onClick={() => dispatch({ type: "dismiss", key: vagueKey(v) })}
                        aria-label={`Dismiss flag for "${v.term}"`}
                        title="Not vague here: dismiss this flag"
                      >
                        <X /> Dismiss
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {status === "unclear" && dismissedCount > 0 && (
              <button type="button" className="btn-link mt-2" onClick={() => dispatch({ type: "restoreDismissed" })}>
                Restore {dismissedCount} dismissed flag{dismissedCount > 1 ? "s" : ""}
              </button>
            )}
          </section>
        );
      })}
    </div>
  );
}
