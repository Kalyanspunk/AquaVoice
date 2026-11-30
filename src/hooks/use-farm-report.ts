"use client";

import { useEffect, useState } from "react";
import { newId } from "@/lib/farm/data";
import type { PreparedQuery } from "@/lib/ai/contracts";
import { reportQueryFromCommand, reportResponseSchema, type ReportError } from "@/lib/queries/contracts";

export type ReportTurn = { query: PreparedQuery; id: string; conversationId: string; question?: string };

export function useFarmReport(turn: ReportTurn | null, language: "en" | "te") {
  const [paging, setPaging] = useState({ id: "", page: 0, revision: 0 });
  const page = turn?.id === paging.id ? paging.page : 0;
  const id = turn ? [turn.id, language, page, paging.revision].join(":") : "";
  const [view, setView] = useState<{ id: string; result?: Extract<ReturnType<typeof reportResponseSchema.parse>, { ok: true }>; error?: ReportError } | null>(null);
  useEffect(() => {
    if (!turn) return;
    const controller = new AbortController();
    const timeout = AbortSignal.timeout(12_000);
    const signal = AbortSignal.any([controller.signal, timeout]);
    async function read(turn: ReportTurn) {
      const query = reportQueryFromCommand(turn.query, page);
      if (!query) { setView({ id, error: "date_range" }); return; }
      try {
        const response = await fetch("/api/commands/query", {
          method: "POST", signal, cache: "no-store", credentials: "same-origin", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query, conversationId: turn.conversationId, requestId: newId(), language }),
        });
        const outcome = reportResponseSchema.safeParse(await response.json().catch(() => null));
        if (controller.signal.aborted) return;
        if (outcome.success && outcome.data.ok && response.ok) setView({ id, result: outcome.data });
        else setView({ id, error: outcome.success && !outcome.data.ok ? outcome.data.code : "network" });
      } catch {
        if (!controller.signal.aborted) setView({ id, error: timeout.aborted ? "timeout" : "network" });
      }
    }
    const job = window.setTimeout(() => void read(turn), 0);
    return () => { window.clearTimeout(job); controller.abort(); };
  }, [id, language, page, turn]);
  const current = id !== "" && view?.id === id ? view : null;
  return { id, result: current?.result, error: current?.error,
    loading: Boolean(turn && !current), page,
    setPage(next: number) { if (turn && next >= 0 && next <= 199) setPaging(last => ({ id: turn.id, page: next, revision: last.revision + 1 })); } };
}
