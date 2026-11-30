"use client";

import { SelectField } from "@/components/ui/form-fields";
import { Panel, SectionHeading } from "@/components/ui/screen";
import { AssistantAudio } from "./assistant-audio";
import { ttsCopy } from "@/data/tts-copy";
import { useAppCopy } from "@/hooks/use-app-copy";
import { useAssistantPlayback } from "@/hooks/use-assistant-playback";
import { useVoicePreferences } from "@/hooks/use-voice-preferences";
import { voicePhrases, voiceSpeakers, speakerSchema, type VoiceAvailability } from "@/lib/speech/tts-contracts";
import type { VoiceResponse } from "@/lib/speech/playback";

const test: VoiceResponse = { id: "test", texts: voicePhrases.test, phrase: "test", manualOnly: true };

export function VoiceSettings({ availability }: { availability: VoiceAvailability }) {
  const { language } = useAppCopy();
  const copy = ttsCopy[language];
  const { preferences, update } = useVoicePreferences(availability);
  const playback = useAssistantPlayback(test, availability, language);
  return <Panel className="grid gap-3">
    <SectionHeading>{copy.title}</SectionHeading>
    <label className="flex min-h-11 items-center gap-3">
      <input type="checkbox" checked={preferences.enabled} onChange={e => update({ enabled: e.target.checked })} />{copy.enabled}
    </label>
    <label className="flex min-h-11 items-center gap-3">
      <input type="checkbox" checked={preferences.autoplay} disabled={!preferences.enabled} onChange={e => update({ autoplay: e.target.checked })} />{copy.auto}
    </label>
    <SelectField label={copy.language} value={preferences.language} onChange={e => {
      const value = e.target.value;
      if (value === "interface" || value === "en" || value === "te") update({ language: value });
    }}>
      <option value="interface">{copy.same}</option><option value="en">English</option><option value="te">తెలుగు</option>
    </SelectField>
    <SelectField label={copy.speed} value={preferences.speed} onChange={e => {
      const value = e.target.value;
      if (value === "0.8" || value === "1" || value === "1.2") update({ speed: value });
    }}>
      <option value="0.8">0.8×</option><option value="1">1×</option><option value="1.2">1.2×</option>
    </SelectField>
    {availability.provider === "sarvam" && <>
      <label className="flex min-h-11 items-center gap-3">
        <input type="checkbox" checked={preferences.onDevice} onChange={e => update({ onDevice: e.target.checked })} />{copy.device}
      </label>
      <SelectField label={copy.speaker} value={preferences.speaker} disabled={preferences.onDevice} onChange={e => {
        const choice = speakerSchema.safeParse(e.target.value);
        if (choice.success) update({ speaker: choice.data });
      }}>{voiceSpeakers.map(name => <option key={name} value={name}>{name}</option>)}</SelectField>
    </>}
    <p className="text-sm text-muted">{copy.disclosure} {availability.provider === "sarvam" && copy.cloud}</p>
    <AssistantAudio compact source={test} playback={playback} playLabel={copy.test} />
  </Panel>;
}
