import { appCopy, pondName } from "@/data/app-copy";
import { commandCopy } from "@/data/command-copy";
import { executionCopy } from "@/data/execution-copy";
import { dateLabel } from "@/lib/farm/dates";
import { activitySummary } from "@/lib/farm/presentation";
import type { SpeechTexts } from "@/lib/speech/tts-contracts";
import type { Activity } from "@/types/farm";
import type { WelcomeLanguage } from "@/types/localization";
import type { CommandQuestion, CommandView } from "./contracts";

type Copy = (typeof commandCopy)["en"];

export function commandQuestionText(question: CommandQuestion, copy: Copy) {
  switch (question.code) {
    case "replace": return copy.replace;
    case "confirm": return copy.confirmPrompt;
    case "unclear": return copy.unclear;
    case "ambiguousActivity": return copy.ambiguousActivity;
    case "multipleActivities": return copy.multipleActivities;
    case "unknownPond": return copy.pondUnknown;
    case "ambiguousPond": return copy.pondAmbiguous;
    case "missing":
    case "invalid":
      if (!question.field) return copy.unclear;
      if (question.field === "pond") return copy.pondMissing;
      if (question.field === "other_pond") return copy.otherPondMissing;
      if (question.field === "price_basis") return copy.price;
      if (question.code === "invalid" && question.field === "quantity") return copy.invalidQuantity;
      if (question.code === "invalid" && question.field === "time") return copy.invalidTime;
      return question.code === "missing" ? copy.needs(copy.fields[question.field]) : copy.invalidField(copy.fields[question.field]);
  }
}

function activityLine(activity: Activity, pond: { id: string; name: string } | null, language: WelcomeLanguage) {
  const t = appCopy[language];
  const name = pond ? pondName(pond, language) : activity.pondId ? "" : t.common.farmWide;
  return [name, dateLabel(activity.date, language), t.types[activity.type], activitySummary(activity, language)].filter(Boolean).join(", ");
}

export function commandSpeech(view: CommandView | null): SpeechTexts | undefined {
  if (!view || view.query || view.status === "confirmed") return;
  function speak(language: WelcomeLanguage) {
    const copy = commandCopy[language];
    const notice = view?.notice && view.notice !== "unknown" ? copy[view.notice] + " " : "";
    const preview = view?.preview && view.status === "awaiting_confirmation";
    if (preview && view.preview) {
      const line = activityLine(view.preview.activity, view.preview.pond, language);
      return notice + line + ". " + (language === "te" ? "నమోదు చేయాలా?" : "Shall I save it?");
    }
    return (notice + (view?.question ? commandQuestionText(view.question, copy) : "")).trim();
  }
  const en = speak("en"), te = speak("te");
  return en && te ? { en, te } : undefined;
}

export function savedSpeech(activity: Activity, pond: { id: string; name: string } | null,
  state: "saved" | "already_saved"): SpeechTexts {
  return {
    en: executionCopy.en[state] + ". " + activityLine(activity, pond, "en") + ".",
    te: executionCopy.te[state] + ". " + activityLine(activity, pond, "te") + ".",
  };
}
