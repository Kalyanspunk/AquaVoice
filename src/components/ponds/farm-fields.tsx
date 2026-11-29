"use client";

import { Field, SelectField } from "@/components/ui/form-fields";
import { useAppCopy } from "@/hooks/use-app-copy";
import { authCopy } from "@/data/auth-copy";
import { farmSchema, pondDetailsSchema, profileSchema, speciesValues } from "@/lib/farm/schemas";
import type { Pond } from "@/types/farm";

export type FarmDraft = { farmerName: string; farmName: string; location: string; phone?: string; district?: string; state?: string };
export type PondDraft = { name: string; acres: string; species: string; stockedOn: string; initialStock?: string };
type Errors<T> = Partial<Record<keyof T, string>>;

export const blankFarm: FarmDraft = { farmerName: "", farmName: "", location: "" };
export const blankPond: PondDraft = { name: "", acres: "", species: "", stockedOn: "" };

export function pondDraft(pond: Pond): PondDraft {
  return {
    name: pond.name, acres: pond.acres?.toString() ?? "",
    species: pond.crop.species ?? "", stockedOn: pond.crop.stockedOn ?? "", initialStock: pond.crop.initialStock?.toString(),
  };
}

export function validateFarm(draft: FarmDraft) {
  const profile = profileSchema.safeParse({ name: draft.farmerName, phone: draft.phone });
  const farm = farmSchema.safeParse({ name: draft.farmName, location: draft.location, district: draft.district, state: draft.state });
  if (profile.success && farm.success) return { ok: true as const, profile: profile.data, farm: farm.data };
  const errors: Errors<FarmDraft> = {};
  if (!profile.success) profile.error.issues.forEach(({ path }) => {
    if (path[0] === "phone") errors.phone = "locationInvalid";
    else errors.farmerName = "nameRequired";
  });
  if (!farm.success) {
    farm.error.issues.forEach((issue) => {
      if (issue.path[0] === "location") errors.location = "locationInvalid";
      if (issue.path[0] === "name") errors.farmName = "nameRequired";
      if (issue.path[0] === "district" || issue.path[0] === "state") errors[issue.path[0]] = "locationInvalid";
    });
  }
  return { ok: false as const, errors };
}

export function validatePond(draft: PondDraft, today: string) {
  const result = pondDetailsSchema.safeParse({
    name: draft.name, acres: draft.acres === "" ? undefined : Number(draft.acres),
    crop: { species: draft.species || undefined, stockedOn: draft.stockedOn || undefined,
      initialStock: draft.initialStock ? Number(draft.initialStock) : undefined },
  });
  const errors: Errors<PondDraft> = {};
  if (!result.success) {
    result.error.issues.forEach(({ path }) => {
      if (path[0] === "name") errors.name = "nameRequired";
      if (path[0] === "acres") errors.acres = "areaInvalid";
      if (path[1] === "stockedOn") errors.stockedOn = "dateInvalid";
      if (path[1] === "species") errors.species = "selectSpecies";
      if (path[1] === "initialStock") errors.initialStock = "stockInvalid";
    });
    return { ok: false as const, errors };
  }
  if (result.data.crop.stockedOn && result.data.crop.stockedOn > today) {
    return { ok: false as const, errors: { stockedOn: "dateFuture" } as Errors<PondDraft> };
  }
  return { ok: true as const, pond: result.data };
}

function fieldMessage(message: string | undefined, labels: Record<string, string>) {
  return message ? labels[message] : undefined;
}

export function FarmFields({ draft, errors, onChange }: {
  draft: FarmDraft; errors: Errors<FarmDraft>; onChange: (draft: FarmDraft) => void;
}) {
  const { t, mode, language } = useAppCopy();
  const copy = authCopy[language];
  return (
    <div className="grid gap-4">
      <Field label={t.onboarding.farmerName} autoComplete="name" required maxLength={80} value={draft.farmerName} error={fieldMessage(errors.farmerName, t.onboarding)} onChange={(event) => onChange({ ...draft, farmerName: event.target.value })} />
      <Field label={t.onboarding.farmName} autoComplete="organization" required maxLength={80} value={draft.farmName} error={fieldMessage(errors.farmName, t.onboarding)} onChange={(event) => onChange({ ...draft, farmName: event.target.value })} />
      <Field label={t.onboarding.location} autoComplete="address-level2" maxLength={100} value={draft.location} optional={t.common.optional} error={fieldMessage(errors.location, t.onboarding)} onChange={(event) => onChange({ ...draft, location: event.target.value })} />
      {mode === "account" && <>
        <Field label={copy.phone} type="tel" autoComplete="tel" maxLength={30} value={draft.phone ?? ""} optional={t.common.optional} error={fieldMessage(errors.phone, t.onboarding)} onChange={(event) => onChange({ ...draft, phone: event.target.value })} />
        <Field label={copy.district} maxLength={100} value={draft.district ?? ""} optional={t.common.optional} error={fieldMessage(errors.district, t.onboarding)} onChange={(event) => onChange({ ...draft, district: event.target.value })} />
        <Field label={copy.state} autoComplete="address-level1" maxLength={100} value={draft.state ?? ""} optional={t.common.optional} error={fieldMessage(errors.state, t.onboarding)} onChange={(event) => onChange({ ...draft, state: event.target.value })} />
      </>}
    </div>
  );
}

export function PondFields({ draft, errors, today, onChange }: {
  draft: PondDraft; errors: Errors<PondDraft>; today: string; onChange: (draft: PondDraft) => void;
}) {
  const { t, mode, language } = useAppCopy();
  const field = (key: keyof PondDraft) => ({
    value: draft[key] ?? "",
    error: fieldMessage(errors[key], t.onboarding),
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => onChange({ ...draft, [key]: event.target.value }),
  });
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label={t.onboarding.pondName} required maxLength={80} {...field("name")} />
      <Field label={t.onboarding.pondArea} optional={t.common.optional} type="number" step="any" min="0" inputMode="decimal" {...field("acres")} />
      <SelectField label={t.onboarding.species} optional={t.common.optional} {...field("species")}>
        <option value="">{t.onboarding.selectSpecies}</option>
        {speciesValues.map((value) => <option key={value} value={value}>{t.species[value]}</option>)}
      </SelectField>
      <Field label={t.onboarding.stockingDate} optional={t.common.optional} type="date" max={today} {...field("stockedOn")} />
      {mode === "account" && <Field label={authCopy[language].initialStock} optional={t.common.optional} type="number" min="1" step="1" inputMode="numeric" {...field("initialStock")} />}
    </div>
  );
}
