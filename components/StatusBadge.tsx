import type { Status } from "@/lib/schema";
import { AlertTriangle, CheckCircle, CircleDashed } from "./Icons";

/** Status is always shown as icon + text, never colour alone. */
export const STATUS_META: Record<Status, { label: string; cls: string; Icon: typeof CheckCircle }> = {
  confirmed: { label: "Confirmed", cls: "bg-emerald-50 text-emerald-800 ring-emerald-600/30", Icon: CheckCircle },
  unclear: { label: "Unclear", cls: "bg-amber-50 text-amber-900 ring-amber-600/30", Icon: AlertTriangle },
  missing: { label: "Missing", cls: "bg-rose-50 text-rose-800 ring-rose-600/30", Icon: CircleDashed },
};

export function StatusBadge({ status }: { status: Status }) {
  const { label, cls, Icon } = STATUS_META[status];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${cls}`}>
      <Icon width={13} height={13} />
      {label}
    </span>
  );
}
