"use client";

import type { Dispatch, ReactNode } from "react";
import { DECISION_IDS, DECISION_LABELS, type DecisionId, type Status, type VagueTerm } from "@/lib/schema";
import { sourceLabel } from "@/lib/reply";
import { groupVague, vagueKey, type Action, type Derived } from "@/lib/state";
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
  /** Keys ("decision:<id>", "item:<id>") changed by the client's latest reply. */
  changed?: Set<string>;
  version?: number;
}

function RelabelSelect({ value, onChange, label }: { value: Status; onChange: (s: Status) => void; label: string }) {
  return (
    <label className="ml-auto shrink-0 sm:order-last">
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

function DismissButton({ v, dispatch }: { v: VagueTerm; dispatch: Dispatch<Action> }) {
  return (
    <button
      type="button"
      className="btn-ghost shrink-0"
      onClick={() => dispatch({ type: "dismiss", key: vagueKey(v) })}
      aria-label={`Dismiss flag for "${v.term}"`}
      title="Not vague here: dismiss this flag"
    >
      <X /> Dismiss
    </button>
  );
}

/** A vague-wording flag shown inside the Unclear row whose quote contains it. */
function VagueFlag({ v, dispatch }: { v: VagueTerm; dispatch: Dispatch<Action> }) {
  return (
    <div className="mt-2 flex flex-wrap items-start gap-x-2 gap-y-1 rounded-md border border-amber-200 bg-amber-50/40 px-2 py-1.5">
      <p className="min-w-0 flex-1 text-xs text-slate-700">
        <span className="font-medium text-slate-900">Vague wording “{v.term}”</span>{" "}
        <span className="text-slate-600">· {CATEGORY_LABEL[v.category]} (ISO 29148).</span> {v.reason}
      </p>
      <DismissButton v={v} dispatch={dispatch} />
    </div>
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
  control,
  children,
  className = "border-slate-200 bg-white hover:border-slate-300",
  source,
  changedIn,
}: {
  status: Status;
  title: ReactNode;
  quote?: string;
  reason?: string;
  userSet?: boolean;
  span?: Span;
  setActive: (s: Span | null) => void;
  control: ReactNode;
  children?: ReactNode;
  className?: string;
  /** Which message the quote is from (only shown for client replies). */
  source?: string;
  /** Version number in which the client's reply changed this row. */
  changedIn?: number;
}) {
  const hasSpan = span && span.start < span.end;
  return (
    <li
      tabIndex={hasSpan ? 0 : -1}
      onMouseEnter={() => hasSpan && setActive(span)}
      onMouseLeave={() => setActive(null)}
      onFocus={() => hasSpan && setActive(span)}
      onBlur={() => setActive(null)}
      className={`group rounded-lg border p-3 outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${className}`}
    >
      {/* Phone: badge and control on one line, text full width below. sm+: one row. */}
      <div className="flex flex-wrap items-start gap-2 sm:flex-nowrap">
        <StatusBadge status={status} />
        {control}
        <div className="min-w-0 basis-full sm:flex-1 sm:basis-auto">
          <p className="text-sm font-medium break-words text-slate-900">
            {title}
            {userSet && <span className="ml-2 text-xs font-normal text-indigo-700">(label set by you)</span>}
            {changedIn && (
              <span className="ml-2 inline-block rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-800 ring-1 ring-indigo-600/30 ring-inset">
                Changed in v{changedIn}
              </span>
            )}
          </p>
          {quote && (
            <p className="mt-1 text-sm text-slate-700">
              <span className="quote-chip">“{quote}”</span>
              {source && source !== "request" && <span className="ml-1 text-xs text-slate-600">from {sourceLabel(source)}</span>}
            </p>
          )}
          {reason && <p className="mt-1 text-xs text-slate-600">{reason}</p>}
          {children}
        </div>
      </div>
    </li>
  );
}

export function ReviewTab({ view, dispatch, setActive, summary, dismissedCount, changed, version }: Props) {
  const changedIn = (key: string) => (changed?.has(key) ? version : undefined);
  const groups: Status[] = ["confirmed", "unclear", "missing"];
  const { byRow, standalone } = groupVague(view);
  const flags = (key: string) => byRow[key]?.map((v) => <VagueFlag key={vagueKey(v)} v={v} dispatch={dispatch} />);
  return (
    <div className="space-y-6">
      {summary && (
        <p className="text-sm text-slate-700">
          <span className="font-medium text-slate-900">AI summary: </span>
          {summary}
          <span className="ml-1 text-xs text-slate-500">
            (not evidence: only the quoted points below count as Confirmed)
          </span>
        </p>
      )}
      {groups.map((status) => {
        const items = view.items.filter((i) => i.status === status);
        const decisions = DECISION_IDS.filter((id) => view.decisions[id].status === status);
        const vague = status === "unclear" ? standalone : [];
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
                    source={i.source}
                    changedIn={changedIn(`item:${i.id}`)}
                    span={i.start !== undefined && i.end !== undefined ? { start: i.start, end: i.end } : undefined}
                    setActive={setActive}
                    control={
                      <RelabelSelect
                        value={i.status}
                        label={i.text}
                        onChange={(s) => dispatch({ type: "relabelItem", id: i.id, status: s })}
                      />
                    }
                  >
                    {flags(`item:${i.id}`)}
                  </Row>
                ))}
                {decisions.map((id: DecisionId) => {
                  const d = view.decisions[id];
                  const title = `Decision: ${DECISION_LABELS[id]}`;
                  return (
                    <Row
                      key={id}
                      status={d.status}
                      title={title}
                      quote={d.quote}
                      reason={d.note}
                      userSet={d.userSet}
                      source={d.source}
                      changedIn={changedIn(`decision:${id}`)}
                      span={d.start !== undefined && d.end !== undefined ? { start: d.start, end: d.end } : undefined}
                      setActive={setActive}
                      control={
                        <RelabelSelect
                          value={d.status}
                          label={title}
                          onChange={(s) => dispatch({ type: "relabelDecision", id, status: s })}
                        />
                      }
                    >
                      {flags(`decision:${id}`)}
                    </Row>
                  );
                })}
                {vague.map((v) => (
                  <Row
                    key={vagueKey(v)}
                    status="unclear"
                    title={
                      <>
                        Vague wording <span className="quote-chip">“{v.term}”</span>
                        <span className="ml-2 text-xs font-normal text-slate-600">
                          {CATEGORY_LABEL[v.category]} (ISO 29148)
                        </span>
                      </>
                    }
                    reason={v.reason}
                    span={v}
                    setActive={setActive}
                    control={<span className="ml-auto sm:order-last"><DismissButton v={v} dispatch={dispatch} /></span>}
                    className="border-amber-200 bg-amber-50/40"
                  />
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
