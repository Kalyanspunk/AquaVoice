import { activitySchema } from "@/lib/farm/schemas";
import type { Activity, ApplicationPreferences, VoiceCommand } from "@/types/farm";

type Sample = { id: VoiceCommand; text: string; language: "en" | "te"; style: ApplicationPreferences["voiceStyle"] };

export const sampleCommands: Sample[] = [
  { id: "feed", text: "Pond 2 lo 25 kg feed vesanu.", language: "en", style: "mixed" },
  { id: "feed-telugu", text: "ఈరోజు రెండో చెరువులో 25 కిలోల ఫీడ్ వేశాను.", language: "te", style: "telugu" },
  { id: "ph", text: "Pond 1 pH 7.8 undi.", language: "en", style: "mixed" },
  { id: "diesel", text: "Today diesel expense 1500 rupees.", language: "en", style: "english" },
  { id: "mortality", text: "Pond 3 lo 10 shrimp mortality.", language: "en", style: "mixed" },
  { id: "feed-total", text: "Ee roju entha feed vesanu?", language: "en", style: "mixed" },
  { id: "missing-pond", text: "ఈ రోజు 12 కిలోల మేత వేశాను.", language: "te", style: "telugu" },
  { id: "transcription-error", text: "Pond 1 received 8 kg of feed.", language: "en", style: "english" },
  { id: "medicine", text: "I used pond probiotic in Pond 2 today.", language: "en", style: "english" },
  { id: "sales", text: "I sold 35 kilos for 14,000 rupees.", language: "en", style: "english" },
  { id: "note", text: "మూడో చెరువులో ఏరేటర్ బెల్టు చూశాను.", language: "te", style: "telugu" },
];

type CommandInput = {
  id: string;
  date: string;
  createdAt: string;
  ponds: string[];
  chosenPond?: string;
  retry?: boolean;
};
export type DemoResult =
  | { kind: "record"; record: Activity }
  | { kind: "clarify" }
  | { kind: "query" }
  | { kind: "error"; reason: "transcription" | "no-ponds" | "invalid-record" };

export function handleDemoCommand(command: VoiceCommand, { id, date, createdAt, ponds, chosenPond, retry }: CommandInput): DemoResult {
  if (command === "feed-total") return { kind: "query" };
  if (command === "transcription-error" && !retry) return { kind: "error", reason: "transcription" };

  const samplePonds: Partial<Record<VoiceCommand, string>> = {
    feed: "pond-2", "feed-telugu": "pond-2", ph: "pond-1", mortality: "pond-3", "transcription-error": "pond-1",
    medicine: "pond-2", note: "pond-3",
  };
  const pondId = chosenPond ?? samplePonds[command];
  const farmWide = command === "diesel" || command === "sales";
  if (!farmWide && !ponds.length) return { kind: "error", reason: "no-ponds" };
  if (!farmWide && (!pondId || !ponds.includes(pondId))) return { kind: "clarify" };
  const base = { id, date, createdAt, notes: "", pondId: farmWide ? null : pondId };
  const fields = {
    feed: { type: "feed", kg: 25 },
    "feed-telugu": { type: "feed", kg: 25 },
    ph: { type: "water", ph: 7.8 },
    diesel: { type: "expense", inr: 1500, category: "fuel" },
    mortality: { type: "mortality", count: 10 },
    medicine: { type: "medicine", product: "Pond probiotic", dose: "" },
    sales: { type: "sales", inr: 14_000, kg: 35 },
    note: { type: "note", notes: "మూడో చెరువులో ఏరేటర్ బెల్టు చూశాను." },
    "missing-pond": { type: "feed", kg: 12 },
    "transcription-error": { type: "feed", kg: 8 },
  };
  const parsed = activitySchema.safeParse({ ...base, ...fields[command] });
  return parsed.success ? { kind: "record", record: parsed.data } : { kind: "error", reason: "invalid-record" };
}
