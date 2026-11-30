"use client";

import Link from "next/link";
import { useState } from "react";

import { SignOutForm } from "@/components/auth/sign-out-form";
import { ExploreDemoButton } from "@/components/layout/farm-shell";
import { FarmFields, validateFarm, type FarmDraft } from "@/components/ponds/farm-fields";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { SelectField } from "@/components/ui/form-fields";
import { ErrorState, PageHeader, Panel, SectionHeading } from "@/components/ui/screen";
import { LanguageSwitcher } from "@/components/voice/language-switcher";
import { VoiceSettings } from "@/components/voice/voice-settings";
import { browserVoice, type VoiceAvailability } from "@/lib/speech/tts-contracts";
import { useAppCopy } from "@/hooks/use-app-copy";
import { preferencesSchema, voiceStyles } from "@/lib/farm/schemas";
import { resetDemo, switchWorkspace, updatePreferences, useFarmRepository, useFarmStore } from "@/lib/farm/store";
import { authCopy } from "@/data/auth-copy";
import type { Workspace } from "@/types/farm";

function ProfileForm({ workspace }: { workspace: Workspace }) {
  const { t } = useAppCopy();
  const repository = useFarmRepository();
  const { requestPending } = useFarmStore();
  const [draft, setDraft] = useState<FarmDraft>({
    farmerName: workspace.profile.name, farmName: workspace.farm.name, location: workspace.farm.location,
    phone: workspace.profile.phone ?? "", district: workspace.farm.district ?? "", state: workspace.farm.state ?? "",
  });
  const [errors, setErrors] = useState({});
  const [notice, setNotice] = useState<"saved" | "failed" | null>(null);
  return (
    <form noValidate className="grid gap-3" onSubmit={async (event) => {
      event.preventDefault();
      const validated = validateFarm(draft);
      if (!validated.ok) { setErrors(validated.errors); setNotice(null); return; }
      setErrors({});
      const success = await repository.saveProfile(validated.profile, validated.farm);
      setNotice(success ? "saved" : "failed");
    }}>
      <FarmFields draft={draft} errors={errors} onChange={(value) => { setDraft(value); setNotice(null); }} />
      {notice === "saved" && <p role="status" className="font-semibold text-primary-dark">{t.settings.profileSaved}</p>}
      {notice === "failed" && <ErrorState>{t.common.saveError}</ErrorState>}
      <Button className="justify-self-start" type="submit" disabled={requestPending} aria-busy={requestPending}>{t.common.save}</Button>
    </form>
  );
}

export function SettingsScreen({ voice = browserVoice }: { voice?: VoiceAvailability } = {}) {
  const { t, language, selectLanguage, mode, farmHref } = useAppCopy();
  const { data, workspace } = useFarmStore();
  const copy = authCopy[language];
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetDone, setResetDone] = useState(false);
  return (
    <>
      <PageHeader title={t.settings.title} description={t.settings.intro} />
      <div className="grid min-w-0 gap-4 xl:grid-cols-2">
        <Panel>
          <SectionHeading>{t.settings.profile}</SectionHeading>
          {workspace && data.active ? <ProfileForm
            key={`${data.active}-${resetDone}`}
            workspace={workspace} />
            : <Button asChild><Link href={farmHref("/onboarding")}>{t.common.setup}</Link></Button>}
        </Panel>
        <div className="grid content-start gap-4">
          <Panel>
            <SectionHeading>{t.settings.language}</SectionHeading>
            <LanguageSwitcher {...{ language }} onChange={selectLanguage} label={t.common.language} />
          </Panel>
          <VoiceSettings availability={voice} />
          {mode === "local" && <Panel className="space-y-3">
            <SectionHeading>{t.settings.voice}</SectionHeading>
            <SelectField label={t.settings.voiceStyle} value={data.preferences.voiceStyle} onChange={(event) => {
              const parsed = preferencesSchema.shape.voiceStyle.safeParse(event.target.value);
              if (parsed.success) updatePreferences({ voiceStyle: parsed.data });
            }}>
              {voiceStyles.map((style) => <option key={style} value={style}>{t.styles[style]}</option>)}
            </SelectField>
            <p className="text-sm text-muted">{t.settings.voiceHelp}</p>
          </Panel>}
        </div>
        <Panel className="space-y-3">
          <SectionHeading>{t.settings.workspaces}</SectionHeading>
          <p className="text-sm font-medium text-muted">{t.common.workspace} · {mode === "account" ? copy.account : data.active === "demo" ? t.common.demo : data.active === "personal" ? t.common.localFarm : t.common.missing}</p>
          <div className="flex flex-wrap gap-2">
            {mode === "account" && <SignOutForm />}
            {data.personal && data.active !== "personal" && <Button variant="secondary" onClick={() => switchWorkspace("personal")}>{t.settings.openFarm}</Button>}
            {!data.personal && mode === "local" && <Button variant="secondary" asChild><Link href="/onboarding">{t.common.setup}</Link></Button>}
            {data.demo && data.active !== "demo" && <Button variant="secondary" onClick={() => switchWorkspace("demo")}>{t.settings.openDemo}</Button>}
            {!data.demo && <ExploreDemoButton />}
            {data.demo && <Button className="text-red-800 hover:bg-red-50" variant="ghost" onClick={() => { setResetDone(false); setConfirmReset(true); }}>{t.settings.reset}</Button>}
          </div>
          {resetDone && <p role="status" className="font-bold text-primary-dark">{t.settings.resetDone}</p>}
        </Panel>
        <Panel className="space-y-3">
          <SectionHeading>{t.settings.info}</SectionHeading>
          <p className="font-semibold">{mode === "account" ? copy.phaseThree : t.settings.phase}</p>
          <h3 className="font-bold">{t.settings.privacy}</h3>
          <p className="leading-relaxed text-muted">{mode === "account" ? copy.privatePrivacy : t.settings.privacyText}</p>
        </Panel>
      </div>
      {confirmReset && <ConfirmDialog title={t.settings.resetTitle} description={t.settings.resetBody} confirmLabel={t.settings.reset}
        onClose={() => setConfirmReset(false)} onConfirm={() => { resetDemo(); setConfirmReset(false); setResetDone(true); }} />}
    </>
  );
}
