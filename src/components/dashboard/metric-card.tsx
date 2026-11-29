import type { LucideIcon } from "lucide-react";

export function MetricCard({ label, value, icon: Icon, testId }: {
  label: string; value: string | number; icon: LucideIcon; testId?: string;
}) {
  return (
    <div className="min-w-0 rounded-2xl border border-line bg-white p-3.5 sm:p-5">
      <Icon aria-hidden="true" className="mb-2 size-5 text-primary" />
      <dt className="text-sm font-semibold leading-snug text-muted">{label}</dt>
      <dd className="mt-1 break-words text-lg font-extrabold tabular-nums sm:text-2xl" data-testid={testId}>{value}</dd>
    </div>
  );
}
