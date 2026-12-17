"use client";

import { useMemo } from "react";
import { segments, type Mark } from "@/lib/highlight";
import { DECISION_LABELS } from "@/lib/schema";
import { KIND_LABEL, type Locked, type ScopeKind, type ScopeResult } from "@/lib/scope";
import { CopyButton } from "./CopyButton";
import { AlertTriangle, CheckCircle, CircleDashed, Info, Shield, Spinner } from "./Icons";

const MAX = 5000;

/** Kind is always shown as icon + text, never colour alone. */
const KIND_META: Record<ScopeKind, { cls: string; Icon: typeof CheckCircle }> = {
  in_scope: { cls: "bg-emerald-50 text-emerald-800 ring-emerald-600/30", Icon: CheckCircle },
  new_scope: { cls: "bg-rose-50 text-rose-800 ring-rose-600/30", Icon: CircleDashed },
  conflict: { cls: "bg-rose-50 text-rose-800 ring-rose-600/30", Icon: AlertTriangle },
  clarifies: { cls: "bg-slate-50 text-slate-800 ring-slate-600/30", Icon: Info },
  review: { cls: "bg-amber-50 text-amber-900 ring-amber-600/30", Icon: AlertTriangle },
};
const ORDER: ScopeKind[] = ["new_scope", "conflict", "review", "clarifies", "in_scope"];

const DEGRADED: Record<NonNullable<ScopeResult["degradedReason"]>, string> = {
  no_key: "The AI step is not configured on this server.",
  error: "The AI step failed.",
  timeout: "The AI step took longer than 15 seconds.",
  offline: "Offline mode is on: nothing was sent anywhere.",
};

interface Props {
  locked: Locked;
  message: string;
  setMessage: (s: string) => void;
  result: ScopeResult | null;
  checkedMessage: string;
  onCheck: () => void;
  loading: boolean;
  elapsed: number;
  draft: string;
  setDraft: (s: string) => void;
  draftEdited: boolean;
  resetDraft: () => void;
  onUnlock: () => void;
  offline: boolean;
  /** A sample later message, when the request is one of the samples. */
  sampleMessage?: string;
}

export function ScopeTab(p: Props) {
  const { locked, result } = p;
  const byId = useMemo(() => new Map(locked.points.map((x) => [x.id, x])), [locked]);
  const marks: Mark[] = useMemo(
    () => (result?.asks ?? []).map((a) => ({ start: a.start, end: a.end, tone: a.kind === "in_scope" ? "confirmed" : "unclear" })),
    [result],
  );
  const segs = useMemo(() => segments(p.checkedMessage, marks), [p.checkedMessage, marks]);
  const flagged = (result?.asks ?? []).filter((a) => a.kind !== "in_scope" && a.kind !== "clarifies").length;

  return (
    <div className="space-y-5">
      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800">
        <p className="flex items-start gap-2">
          <Shield className="mt-0.5 shrink-0" />
          <span>
            <strong>Brief v{locked.version} locked as agreed</strong> on{" "}
            {new Date(locked.lockedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}:{" "}
            {locked.points.length} agreed point{locked.points.length === 1 ? "" : "s"}, each resting on the client&apos;s exact
            words.
            {locked.open.length > 0 && (
              <> Still open (not part of the agreement): {locked.open.map((id) => DECISION_LABELS[id]).join(", ")}.</>
            )}{" "}
            <button type="button" className="btn-link" onClick={p.onUnlock}>
              Unlock
            </button>
          </span>
        </p>
      </div>

      <div>
        <label htmlFor="scope-message" className="block text-sm font-medium text-slate-900">
          Paste a later message from the client
        </label>
        <p id="scope-help" className="mt-1 text-xs text-slate-600">
          Each request in it is checked against the locked brief. In scope needs a matching agreed point, with both
          quotes checked in code; anything it can&apos;t prove is treated as not agreed.
        </p>
        <textarea
          id="scope-message"
          value={p.message}
          maxLength={MAX}
          onChange={(e) => p.setMessage(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) p.onCheck();
          }}
          rows={4}
          placeholder="e.g. Can you also add a blog? And we now need it by 5 January instead."
          aria-describedby="scope-help scope-count"
          className="field mt-2 w-full resize-y text-[15px] leading-6 text-slate-900"
        />
        {p.sampleMessage && p.message.trim() !== p.sampleMessage && (
          <button type="button" className="btn-link mt-1 text-sm" onClick={() => p.setMessage(p.sampleMessage!)}>
            Use a sample client message
          </button>
        )}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <p id="scope-count" className={`text-xs ${p.message.length >= MAX ? "text-rose-700" : "text-slate-500"}`}>
            {p.message.length.toLocaleString()} / {MAX.toLocaleString()} characters{p.offline && " · Offline: rules only"}
          </p>
          <button type="button" className="btn-primary" onClick={p.onCheck} disabled={p.loading}>
            {p.loading ? (
              <>
                <Spinner /> Checking…
              </>
            ) : (
              "Check against the brief"
            )}
          </button>
        </div>
        {p.loading && (
          <p className="mt-2 text-sm text-slate-600">
            <span role="status">Comparing each request with the agreed points and checking every quote.</span>{" "}
            <span aria-hidden="true">{p.elapsed} s</span>
          </p>
        )}
      </div>

      {result && (
        <section aria-labelledby="scope-result-heading" className="space-y-4">
          <h3 id="scope-result-heading" className="text-sm font-semibold text-slate-900" tabIndex={-1}>
            {result.asks.length
              ? `${result.asks.length} request${result.asks.length > 1 ? "s" : ""} found, ${flagged} to raise with the client`
              : "No requests found in this message."}
          </h3>
          {result.degraded && result.degradedReason && (
            <p className="banner border-amber-300 bg-amber-50 text-amber-900" role="status">
              <AlertTriangle className="mt-0.5 shrink-0" />
              <span>
                <strong>Rules-only check.</strong> {DEGRADED[result.degradedReason]} Sentences that look like requests are listed
                for you to check; nothing is marked In scope without the AI and the quote check.
              </span>
            </p>
          )}
          {!!result.stats.demoted && (
            <p className="banner border-slate-200 bg-slate-50 text-slate-800">
              <Shield className="mt-0.5 shrink-0" />
              <span>
                The verifier moved {result.stats.demoted} AI claim{result.stats.demoted > 1 ? "s" : ""} to New scope because it
                didn&apos;t match the agreed point it cited.
              </span>
            </p>
          )}

          {p.checkedMessage && (
            <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[15px] leading-7 whitespace-pre-wrap break-words text-slate-800">
              <p className="mb-1 text-xs font-semibold tracking-wide text-indigo-700 uppercase">Client&apos;s message</p>
              {segs.map((s) => (s.tone ? <mark key={s.start} className={`hl-${s.tone}`}>{s.text}</mark> : <span key={s.start}>{s.text}</span>))}
            </div>
          )}

          {ORDER.map((kind) => {
            const asks = result.asks.filter((a) => a.kind === kind);
            if (!asks.length) return null;
            const { Icon, cls } = KIND_META[kind];
            return (
              <div key={kind}>
                <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Icon /> {KIND_LABEL[kind]} <span className="font-normal text-slate-500">({asks.length})</span>
                </h4>
                <ul className="space-y-2">
                  {asks.map((a) => {
                    const pt = a.pointId ? byId.get(a.pointId) : undefined;
                    return (
                      <li key={`${a.start}:${a.end}`} className="rounded-lg border border-slate-200 bg-white p-3">
                        <div className="flex flex-wrap items-start gap-2">
                          <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${cls}`}>
                            <Icon width={13} height={13} /> {KIND_LABEL[kind]}
                          </span>
                          <div className="min-w-0 flex-1 text-sm">
                            <p className="text-slate-900">
                              <span className="text-xs text-slate-600">Client now: </span>
                              <span className="quote-chip">“{a.quote}”</span>
                            </p>
                            {pt && (
                              <p className="mt-1 text-slate-800">
                                <span className="text-xs text-slate-600">Agreed ({pt.label}): </span>
                                <span className="quote-chip">“{pt.quote}”</span>
                              </p>
                            )}
                            <p className="mt-1 text-xs text-slate-600">{a.note}</p>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}

          {p.draft && (
            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="change-request" className="text-sm font-semibold text-slate-900">
                  Change-request message (edit, then copy and send)
                </label>
                <CopyButton getText={() => p.draft} label="Copy message" />
              </div>
              <textarea
                id="change-request"
                value={p.draft}
                onChange={(e) => p.setDraft(e.target.value)}
                rows={Math.min(18, p.draft.split("\n").length + 1)}
                className="field w-full resize-y text-sm leading-6 text-slate-900"
              />
              {p.draftEdited && (
                <button type="button" className="btn-link mt-1" onClick={p.resetDraft}>
                  Reset to the generated message
                </button>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
