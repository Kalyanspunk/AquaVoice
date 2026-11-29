import type { LucideIcon } from "lucide-react";
import { CircleAlert, Inbox } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export function PageHeader({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="break-words text-[1.8rem] font-extrabold leading-tight text-ink sm:text-4xl">{title}</h1>
        {description && <p className="mt-2 max-w-2xl break-words leading-relaxed text-muted">{description}</p>}
      </div>
      {action}
    </header>
  );
}

export function Panel({ children, className, ...props }: React.ComponentProps<"section">) {
  return <section {...props} className={cn("min-w-0 rounded-2xl border border-line bg-white p-4 sm:p-6", className)}>{children}</section>;
}

export function SectionHeading({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-xl font-extrabold text-ink">{children}</h2>
      {action}
    </div>
  );
}

export function EmptyState({ title, description, icon: Icon = Inbox, action }: {
  title?: string; description: string; icon?: LucideIcon; action?: ReactNode;
}) {
  return (
    <div className="grid justify-items-center gap-2 rounded-xl border border-dashed border-line bg-background px-4 py-7 text-center">
      <Icon className="size-6 text-primary-dark" aria-hidden="true" />
      {title && <p className="font-bold">{title}</p>}
      <p className="max-w-md text-sm leading-relaxed text-muted">{description}</p>
      {action && <div className="mt-2 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

export function ErrorState({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-xl border border-error/20 bg-red-50 px-3 py-2.5 text-sm font-medium text-red-900">
      <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <div>{children}</div>
    </div>
  );
}
