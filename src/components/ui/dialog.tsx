"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/screen";
import { useAppCopy } from "@/hooks/use-app-copy";

export function Dialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const { t } = useAppCopy();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement;
    const overflow = document.body.style.overflow;
    element?.showModal();
    document.body.style.overflow = "hidden";
    close.current?.focus();
    return () => {
      element?.close();
      document.body.style.overflow = overflow;
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={id}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-auto rounded-2xl border border-line bg-white p-4 text-ink shadow-xl backdrop:bg-ink/45 sm:p-6"
    >
      <header className="mb-4 flex items-center justify-between gap-2">
        <h2 id={id} className="text-xl font-extrabold">{title}</h2>
        <Button ref={close} type="button" variant="ghost" size="icon" aria-label={t.common.close} onClick={onClose}>
          <X aria-hidden="true" className="size-5" />
        </Button>
      </header>
      {children}
    </dialog>
  );
}

export function ConfirmDialog({ title, description, confirmLabel, onConfirm, onClose, pending = false, error }: {
  title: string; description: string; confirmLabel: string; onConfirm: () => void; onClose: () => void; pending?: boolean; error?: string;
}) {
  const { t } = useAppCopy();
  return (
    <Dialog title={title} onClose={() => { if (!pending) onClose(); }}>
      <p className="leading-relaxed text-muted">{description}</p>
      {error && <div className="mt-3"><ErrorState>{error}</ErrorState></div>}
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button variant="secondary" disabled={pending} onClick={onClose}>{t.common.cancel}</Button>
        <Button className="bg-red-700 hover:bg-red-800" disabled={pending} aria-busy={pending} onClick={onConfirm}>{confirmLabel}</Button>
      </div>
    </Dialog>
  );
}
