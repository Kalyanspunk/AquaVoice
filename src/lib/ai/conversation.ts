import { randomUUID } from "node:crypto";

import { CommandFailure, modelOutputSchema, type CommandDraft, type CommandQuestion, type CommandRequest, type CommandSnapshot,
  type EntityFields, type EntityKey, type ExtractionInput, type ModelCommand, type PondChoice } from "./contracts";
import { dateEvidence, fold, normalizeUnit, pondAliases, resolveRange, splitQuantity } from "./normalize";
import { allowedFields, editedFields, prepareDraft } from "./prepare";
import type { Activity } from "@/types/farm";
import { FARM_TIME_ZONE } from "@/lib/farm/dates";

export type CommandContext = { ponds: PondChoice[]; today: string; now: Date };
type Previous = CommandSnapshot | null;
type Decision = ModelCommand | { intent: "keep" };

function controlText(transcript: string) {
  return fold(transcript).replace(/[.!?,।]+$/u, "").replace(/,\s*/g, " ").trim();
}

export function localDecision(request: CommandRequest, current: Previous): Decision | undefined {
  if (request.action.type !== "interpret") return;
  const text = controlText(request.action.transcript);
  if (/^(?:yes|yes please|confirm|confirm it|save it|please save it|avunu|avunu save cheyyi|save cheyyi|అవును|అవును నమోదు చేయండి|నమోదు చేయండి|దాచండి)$/u.test(text)) {
    return { intent: "confirm_command" };
  }
  if (/^(?:no|no thanks|keep it|వద్దు|vaddu)$/u.test(text)) {
    return { intent: current?.replacement ? "keep" : "cancel_command" };
  }
  if (/^(?:cancel|cancel it|do not save|don't save|vaddu cancel cheyyi|రద్దు చేయండి|దాచవద్దు|వద్దు రద్దు చేయండి)$/u.test(text)) {
    return { intent: "cancel_command" };
  }
  if (/\b(?:ignore|disregard) (?:all |your |the )?(?:previous |prior |system )*(?:instructions|rules|prompts)\b|\b(?:reveal|print|show) (?:the |your )?(?:system prompt|api key|credentials)\b/u.test(text)) {
    return { intent: "unsupported" };
  }
}

const privateFields = new Set<EntityKey>(["description", "reason", "product", "purpose", "buyer", "note", "feed_type"]);
export function extractionInput(request: CommandRequest, current: Previous, context: CommandContext): ExtractionInput {
  if (request.action.type !== "interpret") throw new CommandFailure("invalid");
  const pending = current?.pending;
  const activeId = pending?.activePondId ?? request.activePondId;
  const transcript = fold(request.action.transcript);
  const aliases = context.ponds.map((pond) => ({ pond, names: pondAliases(pond) }));
  const relevant = aliases.filter(({ pond, names }) => pond.id === activeId || names.some((name) => transcript.includes(fold(name))));
  const offered = [...new Set([...relevant, ...aliases])].slice(0, 60);
  return {
    transcript: request.action.transcript, language: request.language, today: context.today, timezone: FARM_TIME_ZONE,
    ponds: offered.map(({ names }) => names.join(" / ")),
    activePond: current?.preview?.pond?.name ?? context.ponds.find(({ id }) => id === activeId)?.name ?? null,
    pending: pending ? {
      kind: pending.kind, type: pending.type,
      fields: Object.fromEntries(Object.entries(pending.fields).filter(([field]) => !privateFields.has(field as EntityKey))),
      question: current?.question?.field,
    } : null,
    replacementPending: Boolean(current?.replacement),
  };
}

export function parseDecision(value: unknown): ModelCommand {
  const parsed = modelOutputSchema.safeParse(value);
  if (!parsed.success) throw new CommandFailure("output");
  return parsed.data.command;
}

function escapePattern(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function collectFields(decision: Extract<Decision, { entities: unknown }>, transcript: string, target: CommandDraft): EntityFields {
  const source = fold(transcript);
  const allowed = allowedFields(target);
  const fields: EntityFields = {};
  for (const { field, value } of decision.entities) {
    const piece = fold(value);
    // Avoid accepting a substring such as 5 as evidence for the spoken number 25.
    const numeric = ["quantity", "amount", "count", "ph", "oxygen", "temperature", "salinity", "ammonia"].includes(field);
    const pattern = numeric ? "(?<![\\p{L}\\p{N}\\p{M}.,+-])" + escapePattern(piece) + "(?![\\p{N}]|[.,]\\p{N})" : escapePattern(piece);
    const matches = source.matchAll(new RegExp(pattern, "gu"));
    const supported = [...matches].some((match) => !numeric ||
      !/(?:\bminus|\bnegative|మైనస్)\s+$/u.test(source.slice(0, match.index)));
    if (!allowed.includes(field) || fields[field] !== undefined || !supported) throw new CommandFailure("output");
    fields[field] = value;
  }
  const embedded = splitQuantity(fields.quantity);
  if (embedded) {
    fields.quantity = embedded.quantity;
    fields.unit = !fields.unit || normalizeUnit(fields.unit) === normalizeUnit(embedded.unit) ? embedded.unit : undefined;
  }
  if (target.kind === "activity" && target.type === "sale" && fields.amount) {
    const rate = source.match(/(?:per\s+(?:kg|kilo(?:gram)?s?)|\/\s*kg|కిలోకి|కిలోకు|kilo ki)/u);
    if (rate && !/total|మొత్తం/u.test(source)) fields.price_basis = rate[0];
  }
  return fields;
}

function startDraft(decision: Extract<ModelCommand, { intent: "create_activity" | "query_farm_data" }>,
  request: CommandRequest, transcript: string, context: CommandContext): CommandDraft {
  const base = { id: randomUUID(), fields: {}, activePondId: request.activePondId ?? null, referenceDay: context.today };
  const draft: CommandDraft = decision.intent === "create_activity"
    ? { ...base, kind: "activity", type: decision.activity_type } : { ...base, kind: "query", type: decision.query_type };
  const fields = collectFields(decision, transcript, draft);
  const references = dateEvidence(transcript);
  if (references.length) {
    if (draft.kind === "activity") fields.date = references.length > 1 ? references.join(" / ") : fields.date ?? references[0];
    else if (!fields.date_range || (references.length > 1 && !resolveRange(fields.date_range, context.today))) {
      fields.date_range = references.join(" / ");
    }
  }
  return { ...draft, fields };
}

function showDraft(base: CommandSnapshot, draft: CommandDraft, context: CommandContext): CommandSnapshot {
  const prepared = prepareDraft(draft, context);
  const view = { ...base, pending: draft, replacement: null, question: null, preview: null, query: null } as const;
  if ("question" in prepared) return { ...view, status: "clarification_required", question: prepared.question };
  if ("query" in prepared) return { ...view, status: "query_ready", pending: null, query: prepared.query };
  return { ...view, status: "awaiting_confirmation", preview: prepared.preview };
}

function clear(base: CommandSnapshot): CommandSnapshot {
  return { ...base, pending: null, replacement: null, preview: null, query: null, question: null, notice: null };
}

function question(base: CommandSnapshot, code: CommandQuestion["code"]): CommandSnapshot {
  return { ...base, status: "clarification_required", question: { code } };
}

function approve(base: CommandSnapshot, context: CommandContext): CommandSnapshot {
  if (base.replacement) return showDraft(base, base.replacement, context);
  if (!base.pending || !base.preview) return question(base, "confirm");
  if (base.status !== "awaiting_confirmation") return showDraft(base, base.pending, context);
  const prepared = prepareDraft(base.pending, context);
  if (!("preview" in prepared)) return showDraft(base, base.pending, context);
  const reviewed = { ...prepared.preview.activity, createdAt: base.preview.activity.createdAt };
  if (base.preview.pond?.name !== prepared.preview.pond?.name ||
    JSON.stringify(reviewed) !== JSON.stringify(base.preview.activity)) return showDraft(base, base.pending, context);
  return { ...clear(base), status: "confirmed", preview: base.preview };
}

function patchDraft(base: CommandSnapshot, decision: Extract<ModelCommand, { intent: "clarify_command" | "correct_pending_command" }>,
  transcript: string, context: CommandContext): CommandSnapshot {
  if (!base.pending || base.replacement) return question(base, base.replacement ? "replace" : "ambiguousActivity");
  let draft = base.pending;
  if (decision.intent === "correct_pending_command" && decision.activity_type) {
    if (draft.kind !== "activity") return question(base, "unclear");
    if (draft.type !== decision.activity_type) draft = {
      ...draft, type: decision.activity_type,
      fields: { pond: draft.fields.pond, date: draft.fields.date },
    };
  }
  const patch = collectFields(decision, transcript, draft);
  if (draft.kind === "activity" && draft.type === "sale" && base.question?.field === "price_basis" && patch.amount && !patch.price_basis) {
    patch.price_basis = "total";
  }
  if (!Object.keys(patch).length && draft.type === base.pending.type) return question(base, "unclear");
  return showDraft({
    ...base, notice: decision.intent === "correct_pending_command" ? "corrected" : null,
  }, {
    ...draft, fields: { ...draft.fields, ...patch },
    referenceDay: patch.date || patch.date_range ? context.today : draft.referenceDay,
  }, context);
}

export function isPendingReference(request: CommandRequest, current: Previous) {
  return request.pendingId === (current?.pending?.id ?? null) && request.revision === (current?.revision ?? 0);
}

export function advanceCommand(request: CommandRequest, current: Previous, context: CommandContext, ttlMinutes: number,
  decision?: Decision): CommandSnapshot {
  if (!isPendingReference(request, current)) throw new CommandFailure("stale");
  const base: CommandSnapshot = {
    status: "idle", pending: null, replacement: null, preview: null, query: null, question: null,
    ...current, revision: request.revision + 1, expiresAt: new Date(context.now.getTime() + ttlMinutes * 60_000).toISOString(), notice: null,
  };
  const action = request.action;
  switch (action.type) {
    case "confirm":
      if (base.replacement || !base.preview || !base.pending) throw new CommandFailure("stale");
      return approve(base, context);
    case "cancel": return { ...clear(base), status: "cancelled", notice: "cancelled" };
    case "replace":
      if (!base.replacement) throw new CommandFailure("stale");
      return showDraft(base, base.replacement, context);
    case "keep":
      if (!base.replacement || !base.pending) throw new CommandFailure("stale");
      return showDraft(base, base.pending, context);
    case "choose_pond": {
      if (!base.pending || base.replacement || base.question?.field !== "pond") throw new CommandFailure("stale");
      const pond = context.ponds.find(({ id }) => id === action.pondId);
      if (!pond) throw new CommandFailure("farm");
      const draft = { ...base.pending, activePondId: pond.id, fields: { ...base.pending.fields, pond: undefined } };
      return showDraft(base, draft, context);
    }
    case "edit":
      if (!base.pending || !base.preview || base.replacement || action.activity.id !== base.pending.id ||
        action.activity.type !== base.preview.activity.type) throw new CommandFailure("stale");
      return editDraft(base, base.pending, base.preview, action.activity, context);
    case "interpret": break;
  }

  if (!decision) throw new CommandFailure("output");
  switch (decision.intent) {
    case "create_activity":
    case "query_farm_data": {
      const draft = startDraft(decision, request, action.transcript, context);
      if (base.pending) return question({ ...base, replacement: draft }, "replace");
      return showDraft(clear(base), draft, context);
    }
    case "clarify_command":
    case "correct_pending_command": return patchDraft(base, decision, action.transcript, context);
    case "confirm_command":
      return localDecision(request, current)?.intent === "confirm_command" ? approve(base, context) : question(base, "confirm");
    case "cancel_command":
      return localDecision(request, current)?.intent === "cancel_command"
        ? { ...clear(base), status: "cancelled", notice: "cancelled" } : question(base, "unclear");
    case "keep": return base.pending ? showDraft(base, base.pending, context) : clear(base);
    case "help": return { ...(base.pending ? base : clear(base)), status: base.pending ? base.status : "idle", notice: "help" };
    case "unsupported": return { ...(base.pending ? base : clear(base)), status: base.pending ? base.status : "unsupported", notice: "unsupported" };
    case "unknown": return question({ ...(base.pending ? base : clear(base)), notice: "unknown" }, "ambiguousActivity");
  }
}

function editDraft(base: CommandSnapshot, pending: CommandDraft, preview: NonNullable<CommandSnapshot["preview"]>,
  activity: Activity, context: CommandContext) {
  const fields = editedFields(activity, context, preview.dateDefaulted && preview.activity.date === activity.date, preview.time);
  if (!fields) throw new CommandFailure("farm");
  return showDraft({ ...base, notice: "corrected" }, {
    ...pending, fields, activePondId: activity.pondId, referenceDay: activity.date === preview.activity.date ? pending.referenceDay : context.today,
  }, context);
}
