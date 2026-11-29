import { ChevronDown } from "lucide-react";
import { useId, type ReactNode } from "react";

import { cn } from "@/lib/utils";

const control = "min-h-11 w-full min-w-0 rounded-xl border border-line bg-white px-3 py-2 text-base text-ink outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/30 aria-invalid:border-error";

type FieldShell = { label: string; error?: string; optional?: string; className?: string };

function FieldLabel({ id, label, optional, className, children, error }: FieldShell & { id: string; children: ReactNode }) {
  return (
    <div className={cn("grid min-w-0 content-start gap-1.5", className)}>
      <label htmlFor={id} className="text-sm font-semibold leading-relaxed">
        {label}{optional && <span className="ml-1 font-normal text-muted">· {optional}</span>}
      </label>
      {children}
      {error && <p id={`${id}-error`} className="text-sm text-red-800">{error}</p>}
    </div>
  );
}

export function Field({ label, optional, error, className, ...input }: FieldShell & Omit<React.ComponentProps<"input">, "className">) {
  const id = useId();
  return <FieldLabel {...{ id, label, optional, error, className }}>
    <input {...input} id={id} className={control} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined} />
  </FieldLabel>;
}

export function SelectField({ label, optional, error, className, children, ...select }: FieldShell & Omit<React.ComponentProps<"select">, "className">) {
  const id = useId();
  return <FieldLabel {...{ id, label, optional, error, className }}>
    <div className="relative min-w-0">
      <select {...select} id={id} className={cn(control, "appearance-none truncate pr-9")} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined}>{children}</select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
    </div>
  </FieldLabel>;
}

export function TextField({ label, optional, error, className, ...input }: FieldShell & Omit<React.ComponentProps<"textarea">, "className">) {
  const id = useId();
  return <FieldLabel {...{ id, label, optional, error, className }}>
    <textarea {...input} id={id} className={cn(control, "resize-y")} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined} />
  </FieldLabel>;
}
