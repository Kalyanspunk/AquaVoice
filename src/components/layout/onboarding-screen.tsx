"use client";

import { Check, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { BrandMark } from "@/components/layout/brand-mark";
import { ExploreDemoButton } from "@/components/layout/farm-shell";
import { blankFarm, blankPond, FarmFields, PondFields, validateFarm, validatePond, type FarmDraft } from "@/components/ponds/farm-fields";
import { Button } from "@/components/ui/button";
import { ErrorState, PageHeader, Panel } from "@/components/ui/screen";
import { LanguageSwitcher } from "@/components/voice/language-switcher";
import { useAppCopy } from "@/hooks/use-app-copy";
import { useFarmDay } from "@/hooks/use-farm-day";
import { newId } from "@/lib/farm/data";
import { switchWorkspace, useFarmRepository, useFarmStore } from "@/lib/farm/store";
import { authCopy } from "@/data/auth-copy";
import type { Pond } from "@/types/farm";

export function OnboardingScreen() {
  const { t, language, selectLanguage, mode, farmHref } = useAppCopy();
  const { data, ready, issue, draft, requestPending, readFailed, reload } = useFarmStore();
  const repository = useFarmRepository();
  const router = useRouter();
  const today = useFarmDay();
  const [step, setStep] = useState(draft ? 3 : 1);
  const [farm, setFarm] = useState<FarmDraft>(draft ? {
    farmerName: draft.profile.name, farmName: draft.farm.name, location: draft.farm.location,
    phone: draft.profile.phone, district: draft.farm.district, state: draft.farm.state,
  } : blankFarm);
  const [pond, setPond] = useState(blankPond);
  const [ponds, setPonds] = useState<Pond[]>(draft?.ponds ?? []);
  const [farmErrors, setFarmErrors] = useState({});
  const [pondErrors, setPondErrors] = useState({});
  const [saveError, setSaveError] = useState(false);
  const [added, setAdded] = useState(false);
  const steps = [t.onboarding.language, t.onboarding.farm, t.onboarding.ponds];

  function preparePond() {
    const validated = validatePond(pond, today);
    if (!validated.ok) {
      setPondErrors(validated.errors);
      return null;
    }
    return { ...validated.pond, id: newId() };
  }

  async function saveDraft(nextPonds: Pond[]) {
    if (mode === "local") return true;
    const result = validateFarm(farm);
    if (!result.ok) { setFarmErrors(result.errors); setStep(2); return false; }
    const saved = await repository.saveDraft({ profile: result.profile, farm: result.farm, ponds: nextPonds });
    setSaveError(!saved);
    return saved;
  }

  async function finish(skip: boolean) {
    const draft = validateFarm(farm);
    if (!draft.ok) {
      setFarmErrors(draft.errors);
      setStep(2);
      return;
    }
    const selected = [...ponds];
    if (!skip && (ponds.length === 0 || Object.values(pond).some(Boolean))) {
      const next = preparePond();
      if (!next) return;
      selected.push(next);
    }
    if (await repository.onboard({ profile: draft.profile, farm: draft.farm, ponds: selected, activities: [] }, language)) {
      router.push(farmHref("/dashboard"));
    } else {
      setSaveError(true);
    }
  }

  return (
    <main className="mx-auto min-h-dvh max-w-2xl space-y-5 px-4 py-5 sm:px-6 sm:py-9">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/" aria-label={t.common.home}><BrandMark /></Link>
        <Button variant="ghost" size="sm" asChild><Link href="/">{t.common.welcome}</Link></Button>
      </header>
      <PageHeader title={t.onboarding.heading} />
      {issue && <ErrorState>{mode === "account" ? (issue === "configuration" ? authCopy[language].databaseSetup :
        readFailed ? authCopy[language].loadError : issue === "refresh" ? authCopy[language].refresh : authCopy[language].actionError) :
        issue === "invalid" ? t.common.badStorage : t.common.noStorage}</ErrorState>}
      {readFailed ? <Button disabled={requestPending} onClick={() => void reload?.()}>{t.common.retry}</Button> :
        !ready ? <p role="status">{t.common.loading}</p> : data.personal ? (
        <Panel className="space-y-3">
          <p>{t.onboarding.continueExisting}</p>
          <Button onClick={() => { if (mode === "local") switchWorkspace("personal"); router.push(farmHref("/dashboard")); }}>{t.common.dashboard}</Button>
        </Panel>
      ) : (
        <Panel>
          <ol aria-label={t.onboarding.step} className="mb-5 grid grid-cols-3 gap-2">
            {steps.map((name, index) => (
              <li className="min-w-0 space-y-1" key={name} aria-current={step === index + 1 ? "step" : undefined}>
                <div className={`h-1.5 rounded-full ${step >= index + 1 ? "bg-primary" : "bg-wash"}`} />
                <span className="sr-only">{name}</span>
              </li>
            ))}
          </ol>
          <p className="text-sm font-bold text-primary-dark">{t.onboarding.step} {step}/3</p>
          <h2 className="mt-2 text-2xl font-extrabold">{steps[step - 1]}</h2>
          <p className="my-3 text-muted">{[t.onboarding.languageHint, t.onboarding.farmHint, t.onboarding.pondHint][step - 1]}</p>
          {saveError && <ErrorState>{t.common.saveError}</ErrorState>}
          {step === 1 && <div className="grid justify-items-start gap-5">
            <LanguageSwitcher {...{ language }} onChange={selectLanguage} label={t.common.language} />
            <Button disabled={requestPending} onClick={() => setStep(2)}>{t.common.next}</Button>
          </div>}
          {step === 2 && <form noValidate className="space-y-5" onSubmit={async (event) => {
            event.preventDefault();
            const validated = validateFarm(farm);
            if (validated.ok) { if (await saveDraft(ponds)) setStep(3); }
            else setFarmErrors(validated.errors);
          }}>
            <FarmFields draft={farm} errors={farmErrors} onChange={setFarm} />
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" onClick={() => setStep(1)}>{t.common.back}</Button>
              <Button type="submit" disabled={requestPending} aria-busy={requestPending}>{t.common.next}</Button>
            </div>
          </form>}
          {step === 3 && <form noValidate className="space-y-4" onSubmit={(event) => { event.preventDefault(); void finish(false); }}>
            {ponds.length > 0 && <div>
              <h3 className="font-bold">{t.onboarding.added}</h3>
              <ul className="mt-2 space-y-1">{ponds.map((item) => <li className="flex items-center justify-between gap-2 rounded-lg bg-background px-2" key={item.id}>
                <span className="min-w-0 break-words">{item.name}</span>
                <Button size="icon" variant="ghost" type="button" disabled={requestPending} aria-label={`${t.onboarding.remove}: ${item.name}`} onClick={async () => {
                  const remaining = ponds.filter(({ id }) => id !== item.id);
                  if (await saveDraft(remaining)) setPonds(remaining);
                }}><X aria-hidden="true" className="size-4" /></Button>
              </li>)}</ul>
            </div>}
            {added && <p className="flex items-center gap-1 text-sm text-primary-dark" role="status"><Check aria-hidden="true" className="size-4" />{t.onboarding.addedNotice}</p>}
            <PondFields draft={pond} errors={pondErrors} today={today} onChange={(draft) => { setPond(draft); setAdded(false); }} />
            <Button type="button" variant="secondary" disabled={requestPending} onClick={async () => {
              const next = preparePond();
              if (!next) return;
              const updated = [...ponds, next];
              if (await saveDraft(updated)) { setPonds(updated); setPond(blankPond); setPondErrors({}); setAdded(true); }
            }}>{t.onboarding.addAnother}</Button>
            <div className="flex flex-wrap gap-2 border-t border-line pt-4">
              <Button type="button" variant="ghost" onClick={() => setStep(2)}>{t.common.back}</Button>
              {!ponds.length && <Button type="button" variant="secondary" disabled={requestPending} onClick={() => void finish(true)}>{t.common.skip}</Button>}
              <Button type="submit" disabled={requestPending} aria-busy={requestPending}>{t.common.finish}</Button>
            </div>
          </form>}
        </Panel>
      )}
      {mode === "local" && <Panel className="space-y-3">
        <p className="text-muted">{t.onboarding.demoHint}</p>
        <ExploreDemoButton />
      </Panel>}
    </main>
  );
}
