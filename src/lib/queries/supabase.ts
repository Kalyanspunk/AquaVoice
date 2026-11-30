import "server-only";

import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { accountActivitySchema, measurementKeys } from "@/lib/farm/schemas";
import { ReportFailure, type ReportQuery } from "./contracts";

const farmRow = z.object({ id: z.uuid(), name: z.string().min(1).max(100) });
const pondRows = z.array(z.object({ id: z.uuid(), name: z.string().min(1).max(80), status: z.string() })).max(200);
const cropRows = z.array(z.object({ pond_id: z.uuid() }));
const activities = z.array(z.object({ payload: accountActivitySchema }));
const pageSize = 400;
const maxRecords = 4_000;
const summaryTypes = ["feed", "expense", "mortality", "sales", "water", "note", "medicine"];

function activityTypes(query: ReportQuery) {
  switch (query.type) {
    case "feed_total": case "feed_by_pond": return ["feed"];
    case "expense_total": case "expense_by_category": return ["expense"];
    case "mortality_total": return ["mortality"];
    case "sales_total": return ["sales"];
    case "latest_water_reading": case "water_quality_history": return ["water"];
    case "pond_comparison": return [query.measurement ? "water" : "feed"];
    default: return summaryTypes;
  }
}

export async function getReportSession(signal: AbortSignal) {
  const client = await createSupabaseServerClient();
  if (!client) return null;
  const { data, error } = await client.auth.getClaims();
  signal.throwIfAborted();
  if ((error?.status ?? 0) >= 500 || error?.status === 0) throw new ReportFailure("network");
  const account = z.uuid().safeParse(data?.claims.sub);
  if (error || !account.success || data?.claims.is_anonymous === true) return null;
  const farmResult = await client.from("farms").select("id,name").eq("owner_id", account.data).abortSignal(signal).maybeSingle();
  if (farmResult.error) throw new ReportFailure("network");
  if (!farmResult.data) throw new ReportFailure("forbidden");
  const farm = farmRow.parse(farmResult.data);
  const [pondResult, cropResult] = await Promise.all([
    client.from("ponds").select("id,name,status").eq("farm_id", farm.id).limit(201).abortSignal(signal),
    client.from("crop_cycles").select("pond_id").eq("status", "active").limit(201).abortSignal(signal),
  ]);
  if (pondResult.error || cropResult.error) throw new ReportFailure("network");
  if (pondResult.data.length > 200) throw new ReportFailure("too_broad");
  const active = new Set(cropRows.parse(cropResult.data).map(p => p.pond_id));
  const ponds = pondRows.parse(pondResult.data).map(p => ({ id: p.id, name: p.name, active: p.status !== "closed" && active.has(p.id) }));

  return { accountId: account.data, farm, ponds,
    async read(query: ReportQuery, bounds: { start: string; end: string } | undefined, readSignal: AbortSignal) {
      function rows() {
        let select = client!.from("aq_activity_records").select("payload").eq("farm_id", farm.id)
          .in("payload->>type", activityTypes(query));
        if (query.type === "pond_comparison") select = select.in("payload->>pondId", [query.pondId, query.otherPondId]);
        else if (query.pondId) select = select.eq("payload->>pondId", query.pondId);
        if (query.type === "expense_total" && query.category) select = select.eq("payload->>category", query.category);
        if (query.type === "expense_total" && query.farmOnly) select = select.is("payload->>pondId", null);
        if (query.type === "water_quality_history" && query.measurement) select = select.not("payload->>" + query.measurement, "is", null);
        if (bounds) select = select.gte("occurred_at", bounds.start).lt("occurred_at", bounds.end);
        return select.order("occurred_at", { ascending: false }).order("created_at", { ascending: false }).order("id", { ascending: false });
      }
      if (query.type === "latest_water_reading") {
        const readings = await Promise.all((query.measurement ? [query.measurement] : measurementKeys).map(async field => {
          const results = await rows().not("payload->>" + field, "is", null).limit(1).abortSignal(readSignal);
          if (results.error) throw new ReportFailure("network");
          return activities.parse(results.data).map(row => row.payload);
        }));
        return Array.from(new Map(readings.flat().map(entry => [entry.id, entry])).values());
      }
      if (query.type === "pond_comparison" && query.measurement) {
        const field = "payload->>" + query.measurement;
        const readings = await Promise.all([query.pondId, query.otherPondId].map(async pondId => {
          const result = await rows().eq("payload->>pondId", pondId).not(field, "is", null).limit(1).abortSignal(readSignal);
          if (result.error) throw new ReportFailure("network");
          return activities.parse(result.data).map(row => row.payload);
        }));
        return readings.flat();
      }
      const found: z.infer<typeof accountActivitySchema>[] = [];
      for (let offset = 0; offset <= maxRecords; offset += pageSize) {
        const result = await rows().range(offset, offset + pageSize - 1).abortSignal(readSignal);
        if (result.error) throw new ReportFailure("network");
        for (const row of activities.parse(result.data)) found.push(row.payload);
        if (found.length > maxRecords) throw new ReportFailure("too_broad");
        if (result.data.length < pageSize) return found;
      }
      return found;
    },
  };
}
