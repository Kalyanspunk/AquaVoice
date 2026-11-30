import { accountActivitySchema } from "@/lib/farm/schemas";
import type { Activity } from "@/types/farm";
import { defaultReportRange } from "@/lib/queries/range";
import type { ActivityPreview, CommandDraft, CommandQuestion, EntityFields, EntityKey, PondChoice, PreparedQuery } from "./contracts";
import { fold, hasOnlyTimeOfDay, isTotalPrice, normalizeCategory, normalizeMeasurement, normalizeUnit, resolveDay, resolvePond, resolveRange, resolveTime, spokenNumber } from "./normalize";

export const activityFields = {
  feed: ["pond", "date", "time", "quantity", "unit", "feed_type"],
  water_quality: ["pond", "date", "time", "measurement", "ph", "oxygen", "oxygen_unit", "temperature", "temperature_unit", "salinity", "salinity_unit", "ammonia", "ammonia_unit"],
  expense: ["pond", "date", "amount", "currency", "category", "description"],
  mortality: ["pond", "date", "count", "reason"],
  medicine: ["pond", "date", "product", "quantity", "unit", "purpose"],
  sale: ["pond", "date", "quantity", "unit", "amount", "currency", "price_basis", "buyer"],
  note: ["pond", "date", "note"],
} as const satisfies Record<Extract<CommandDraft, { kind: "activity" }>["type"], readonly EntityKey[]>;

export function allowedFields(draft: CommandDraft): readonly EntityKey[] {
  if (draft.kind === "activity") return activityFields[draft.type];
  if (draft.type === "expense_total") return ["pond", "date_range", "category", "expense_scope"];
  if (draft.type === "feed_total") return ["pond", "date_range", "compare_range"];
  if (draft.type === "pond_comparison") return ["pond", "other_pond", "date_range", "measurement"];
  if (draft.type === "latest_water_reading" || draft.type === "water_quality_history") return ["pond", "date_range", "measurement"];
  return ["pond", "date_range"];
}

type Ready = { preview: ActivityPreview } | { query: PreparedQuery };
type Checked = Ready | { question: CommandQuestion };
type Context = { ponds: PondChoice[]; today: string; now: Date };

function missing(field: CommandQuestion["field"]): { question: CommandQuestion } {
  return { question: { code: "missing", field } };
}
function invalid(field: CommandQuestion["field"]): { question: CommandQuestion } {
  return { question: { code: "invalid", field } };
}
function pondRequired(draft: CommandDraft) {
  return draft.kind === "activity" ? ["feed", "water_quality", "mortality", "medicine"].includes(draft.type)
    : ["latest_water_reading", "water_quality_history", "pond_summary", "pond_comparison"].includes(draft.type);
}

export function prepareDraft(draft: CommandDraft, context: Context): Checked {
  const { fields } = draft;
  const { ponds, now } = context;
  const today = draft.referenceDay;
  let pond: PondChoice | null = ponds.find(({ id }) => id === draft.activePondId) ?? null;
  if (fields.pond && draft.kind === "query" && /^(?:whole farm|entire farm|మొత్తం సాగు)$/u.test(fold(fields.pond))) {
    pond = null;
  } else if (fields.pond) {
    const matches = resolvePond(fields.pond, ponds);
    if (matches.length !== 1) return {
      question: { code: matches.length ? "ambiguousPond" : "unknownPond", field: "pond", ponds: (matches.length ? matches : ponds).slice(0, 200) },
    };
    pond = matches[0];
  }
  if (!pond && pondRequired(draft)) return { question: { code: "missing", field: "pond", ponds: ponds.slice(0, 200) } };

  if (draft.kind === "query") {
    const range = fields.date_range ? resolveRange(fields.date_range, today) : defaultReportRange(draft.type, today);
    if (fields.date_range && !range) return invalid("date_range");
    const measurement = fields.measurement && normalizeMeasurement(fields.measurement);
    if (fields.measurement && !measurement) return invalid("measurement");
    if (!range && draft.type !== "latest_water_reading" && !(draft.type === "pond_comparison" && measurement)) return missing("date_range");
    const compareRange = fields.compare_range ? resolveRange(fields.compare_range, today) : undefined;
    if (fields.compare_range && !compareRange) return invalid("compare_range");
    let otherPond: PondChoice | undefined;
    if (draft.type === "pond_comparison") {
      const options = ponds.filter(item => item.id !== pond?.id);
      const matches = fields.other_pond ? resolvePond(fields.other_pond, options) : [];
      if (matches.length !== 1) return { question: { code: !fields.other_pond ? "missing" : matches.length ? "ambiguousPond" : "unknownPond",
        field: "other_pond", ponds: (matches.length ? matches : options).slice(0, 200) } };
      otherPond = matches[0];
    }
    const category = fields.category && normalizeCategory(fields.category);
    if (fields.category && !category) return invalid("category");
    const farmOnly = fields.expense_scope && /^(?:farm[- ]level(?: only)?|సాగు మొత్తానికి(?: మాత్రమే)?)$/u.test(fold(fields.expense_scope));
    if (fields.expense_scope && (!farmOnly || fields.pond)) return invalid("expense_scope");
    if (farmOnly) pond = null;
    return { query: { type: draft.type, pond, ...(otherPond ? { otherPond } : {}), ...(compareRange ? { compareRange } : {}),
      ...(farmOnly ? { farmOnly: true } : {}),
      from: range ? range.from : null, to: range ? range.to : null,
      measurement: measurement || undefined, category: category || undefined } };
  }

  const date = fields.date ? resolveDay(fields.date, today) : today;
  if (!date) return invalid("date");
  const time = fields.time ? resolveTime(fields.time) : undefined;
  if (fields.time && !time && !hasOnlyTimeOfDay(fields.time, today)) return invalid("time");
  const base = { id: draft.id, pondId: pond?.id ?? null, date, createdAt: now.toISOString(), source: "voice", notes: "" };
  let values: object;
  const quantity = spokenNumber(fields.quantity);
  const unit = normalizeUnit(fields.unit);
  const kg = unit === "g" && quantity !== undefined ? quantity / 1_000 : quantity;
  const amount = spokenNumber(fields.amount);
  const currency = normalizeUnit(fields.currency);

  switch (draft.type) {
    case "feed":
    case "sale": {
      if (!fields.quantity) return missing("quantity");
      if (kg === undefined || kg <= 0 || kg > 100_000) return invalid("quantity");
      if (!fields.unit) return missing("unit");
      if (unit !== "kg" && unit !== "g") return invalid("unit");
      if (draft.type === "feed") values = { type: "feed", kg, feedType: fields.feed_type, feedingTime: time };
      else {
        if (!fields.amount || !isTotalPrice(fields.price_basis)) return missing("price_basis");
        if (amount === undefined || amount <= 0 || amount > 10_000_000) return invalid("amount");
        if (fields.currency && currency !== "INR") return invalid("currency");
        values = { type: "sales", kg, inr: amount, buyer: fields.buyer };
      }
      break;
    }
    case "expense": {
      if (!fields.amount) return missing("amount");
      if (amount === undefined || amount <= 0 || amount > 10_000_000) return invalid("amount");
      if (fields.currency && currency !== "INR") return invalid("currency");
      if (!fields.category) return missing("category");
      const category = normalizeCategory(fields.category);
      if (!category) return invalid("category");
      values = { type: "expense", inr: amount, category, description: fields.description };
      break;
    }
    case "mortality": {
      if (!fields.count) return missing("count");
      const count = spokenNumber(fields.count);
      if (count === undefined || !Number.isInteger(count) || count > 10_000_000) return invalid("count");
      values = { type: "mortality", count, suspectedReason: fields.reason };
      break;
    }
    case "medicine":
      if (!fields.product) return missing("product");
      if (!fields.quantity) return missing("quantity");
      if (quantity === undefined || quantity <= 0 || quantity > 100_000) return invalid("quantity");
      if (!fields.unit) return missing("unit");
      if (!unit || !["kg", "g", "L", "mL", "packet", "dose"].includes(unit)) return invalid("unit");
      values = { type: "medicine", product: fields.product, quantity, unit, dose: "", purpose: fields.purpose };
      break;
    case "water_quality": {
      const limits = { ph: [14, ""], oxygen: [50, "mg/L"], temperature: [60, "°C"], salinity: [100, "ppt"], ammonia: [50, "mg/L"] } as const;
      const readings: Partial<Record<keyof typeof limits, number>> = {};
      for (const key of Object.keys(limits) as (keyof typeof limits)[]) {
        if (!fields[key]) continue;
        const [max, expected] = limits[key];
        const value = spokenNumber(fields[key]);
        if (value === undefined || value > max) return invalid(key);
        if (key !== "ph") {
          const unitKey = (key + "_unit") as "oxygen_unit" | "temperature_unit" | "salinity_unit" | "ammonia_unit";
          if (fields[unitKey] && normalizeUnit(fields[unitKey]) !== expected) return invalid(unitKey);
        }
        readings[key] = value;
      }
      if (!Object.keys(readings).length) return missing((fields.measurement && normalizeMeasurement(fields.measurement)) || "water");
      values = { type: "water", ...readings };
      break;
    }
    case "note":
      if (!fields.note) return missing("note");
      values = { type: "note", notes: fields.note };
      break;
  }

  const parsed = accountActivitySchema.safeParse({ ...base, ...values });
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    const keys = { kg: "quantity", inr: "amount", feedType: "feed_type", suspectedReason: "reason", notes: "note" } as const;
    if (typeof field === "string") {
      if (Object.hasOwn(keys, field)) return invalid(keys[field as keyof typeof keys]);
      if (allowedFields(draft).includes(field as EntityKey)) return invalid(field as EntityKey);
    }
    return { question: { code: "unclear" } };
  }
  return { preview: { activity: parsed.data, pond, time, dateDefaulted: !fields.date } };
}

export function editedFields(activity: Activity, context: Context, dateDefaulted: boolean, previousTime?: string): EntityFields | undefined {
  const pond = activity.pondId ? context.ponds.find(({ id }) => id === activity.pondId) : undefined;
  if ((activity.pondId && !pond) || !resolveDay(activity.date, context.today)) return;
  const base: EntityFields = { date: dateDefaulted ? undefined : activity.date };
  const text = (value?: number) => value === undefined ? undefined : String(value);
  switch (activity.type) {
    case "feed": return { ...base, time: activity.feedingTime, quantity: text(activity.kg), unit: "kg", feed_type: activity.feedType };
    case "water": return { ...base, time: previousTime, ph: text(activity.ph), oxygen: text(activity.oxygen),
      temperature: text(activity.temperature), salinity: text(activity.salinity), ammonia: text(activity.ammonia) };
    case "expense": return { ...base, amount: text(activity.inr), currency: "INR", category: activity.category, description: activity.description };
    case "mortality": return { ...base, count: text(activity.count), reason: activity.suspectedReason };
    case "medicine": return { ...base, product: activity.product, quantity: text(activity.quantity), unit: activity.unit, purpose: activity.purpose };
    case "sales": return { ...base, quantity: text(activity.kg), unit: "kg", amount: text(activity.inr), currency: "INR", price_basis: "total", buyer: activity.buyer };
    case "note": return { ...base, note: activity.notes };
  }
}
