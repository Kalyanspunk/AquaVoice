import { allowsAppOrigin } from "@/lib/http/origin";
import { jsonBody, withinSignal } from "@/lib/http/body";
import { rollingLimit } from "@/lib/http/limits";
import { reportRequestSchema, reportSchema, ReportFailure, type FarmReport, type ReportError, type ReportQuery } from "./contracts";
import { queryBounds } from "./range";
import { buildReport } from "./report";

type QuerySession = {
  accountId: string;
  farm: { id: string; name: string };
  ponds: { id: string; name: string; active: boolean }[];
  read(query: ReportQuery, bounds: ReturnType<typeof queryBounds>["first"], signal: AbortSignal): Promise<Parameters<typeof buildReport>[1]["records"]>;
};
const statuses: Record<ReportError, number> = { invalid: 400, forbidden: 403, authentication: 401, date_range: 422, too_broad: 422,
  limited: 429, network: 503, timeout: 504 };
const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };
const fail = (code: ReportError) => Response.json({ ok: false, code }, { status: statuses[code], headers });
const defaultLimit = rollingLimit(24, 60_000);

export function createReportHandler(deps: {
  getSession(signal: AbortSignal): Promise<QuerySession | null>;
  origin?: () => string | null;
  voiceTicket?: (accountId: string, speech: FarmReport["speech"]) => string | undefined;
  now?: () => Date;
  limit?: (id: string) => boolean;
  timeoutMs?: number;
}) {
  return async (request: Request) => {
    if (!allowsAppOrigin(request, deps.origin?.())) return fail("forbidden");
    const started = performance.now();
    const deadline = AbortSignal.timeout(deps.timeoutMs ?? 10_000);
    const signal = AbortSignal.any([deadline, request.signal]);
    try {
      const session = await withinSignal(deps.getSession(signal), signal);
      if (!session) return fail("authentication");
      if (!(deps.limit ?? defaultLimit)(session.accountId)) return fail("limited");
      const input = reportRequestSchema.safeParse(await jsonBody(request, 2400, signal));
      if (!input.success) return fail("invalid");
      const { query, farmId, language } = input.data;
      const another = query.type === "pond_comparison" ? query.otherPondId : undefined;
      if ((farmId && farmId !== session.farm.id) || [query.pondId, another].some(id => id && !session.ponds.some(p => p.id === id))) return fail("forbidden");
      if (another && query.pondId === another) return fail("invalid");
      if (query.type === "expense_total" && query.farmOnly && query.pondId) return fail("invalid");
      const { first, second } = queryBounds(query, deps.now?.() ?? new Date());
      const [records, comparison] = await withinSignal(Promise.all([session.read(query, first, signal),
        second ? session.read(query, second, signal) : Promise.resolve(undefined)]), signal);
      const report = reportSchema.parse(buildReport(query, { farm: session.farm.name, ponds: session.ponds, records, comparison }, language));
      return Response.json({ ok: true, report, voiceTicket: deps.voiceTicket?.(session.accountId, report.speech),
        elapsedMs: Math.round(performance.now() - started) }, { headers });
    } catch (error) {
      if (deadline.aborted) return fail("timeout");
      return fail(error instanceof ReportFailure ? error.code : "network");
    }
  };
}
