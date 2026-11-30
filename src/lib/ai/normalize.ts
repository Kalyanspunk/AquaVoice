import { z } from "zod";

import type { PondChoice } from "./contracts";
import { shiftDay } from "@/lib/farm/dates";
import { expenseCategories, measurementKeys } from "@/lib/farm/schemas";

const digits = "౦౧౨౩౪౫౬౭౮౯";
export const fold = (value: string) => value.normalize("NFKC").toLowerCase()
  .replace(/[౦-౯]/g, (digit) => String(digits.indexOf(digit))).trim().replace(/\s+/g, " ");

const english = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
  "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const telugu = ["సున్నా", "ఒకటి", "రెండు", "మూడు", "నాలుగు", "ఐదు", "ఆరు", "ఏడు", "ఎనిమిది", "తొమ్మిది", "పది",
  "పదకొండు", "పన్నెండు", "పదమూడు", "పద్నాలుగు", "పదిహేను", "పదహారు", "పదిహేడు", "పద్దెనిమిది", "పంతొమ్మిది"];
const numberWords = new Map<string, number>([
  ...english.map((word, i): [string, number] => [word, i]),
  ...telugu.map((word, i): [string, number] => [word, i]),
  ...["twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"].map((word, i): [string, number] => [word, 20 + i * 10]),
  ...["ఇరవై", "ముప్పై", "నలభై", "యాభై", "అరవై", "డెబ్బై", "ఎనభై", "తొంభై"].map((word, i): [string, number] => [word, 20 + i * 10]),
  ["a", 1], ["an", 1], ["ఒక", 1], ["okka", 1], ["okati", 1], ["rendu", 2], ["moodu", 3], ["nalugu", 4], ["aidu", 5],
  ["aaru", 6], ["edu", 7], ["enimidi", 8], ["tommidi", 9], ["padi", 10], ["iravai", 20], ["muppai", 30], ["nalabhai", 40],
  // Mixed speech can come back as English number words written in Telugu script.
  ["జీరో", 0], ["వన్", 1], ["టూ", 2], ["త్రీ", 3], ["ఫోర్", 4], ["ఫైవ్", 5], ["సిక్స్", 6], ["సెవెన్", 7], ["ఎయిట్", 8], ["నైన్", 9],
  ["టెన్", 10], ["ఎలెవన్", 11], ["ట్వెల్వ్", 12], ["థర్టీన్", 13], ["ఫోర్టీన్", 14], ["ఫిఫ్టీన్", 15],
  ["సిక్స్టీన్", 16], ["సెవెంటీన్", 17], ["ఎయిటీన్", 18], ["నైన్టీన్", 19],
  ["ట్వంటీ", 20], ["ట్వంటి", 20], ["ట్వెంటీ", 20], ["ట్వెంటి", 20], ["థర్టీ", 30], ["ఫార్టీ", 40], ["ఫోర్టీ", 40], ["ఫిఫ్టీ", 50],
  ["సిక్స్టీ", 60], ["సెవెంటీ", 70], ["ఎయిటీ", 80], ["నైన్టీ", 90],
]);
const scales = new Map([
  ["hundred", 100], ["hundreds", 100], ["వంద", 100], ["వందల", 100], ["వందలు", 100], ["vanda", 100],
  ["thousand", 1_000], ["thousands", 1_000], ["వెయ్యి", 1_000], ["వేయి", 1_000], ["వేల", 1_000], ["వేలు", 1_000], ["veyi", 1_000],
  ["lakh", 100_000], ["lakhs", 100_000], ["lac", 100_000], ["లక్ష", 100_000], ["లక్షలు", 100_000], ["లక్షల", 100_000], ["laksha", 100_000],
  ["million", 1_000_000], ["crore", 10_000_000], ["కోటి", 10_000_000],
]);

function digitsOnly(text: string): number | undefined {
  if (/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.\d+)?$/.test(text)) return Number(text.replaceAll(",", ""));
  if (/^\.\d+$/.test(text)) return Number(text);
}

function wholeWords(text: string): number | undefined {
  const direct = digitsOnly(text);
  if (direct !== undefined) return direct;
  const tokens = text.replaceAll("-", " ").split(/\s+/).filter((word) => word !== "and" && word !== "మరియు");
  if (!tokens.length) return;
  let total = 0;
  let group = 0;
  let previous: number | undefined;
  let lastScale = Infinity;
  let usedHundred = false;
  for (const token of tokens) {
    const scale = scales.get(token);
    if (scale) {
      if (scale >= lastScale || (scale === 100 && usedHundred)) return;
      if (scale === 100) {
        group = (group || 1) * 100;
        usedHundred = true;
      } else {
        total += (group || 1) * scale;
        group = 0;
        lastScale = scale;
        usedHundred = false;
      }
      previous = undefined;
      continue;
    }
    const value = numberWords.get(token) ?? digitsOnly(token);
    if (value === undefined || !Number.isInteger(value)) return;
    // Consecutive cardinals may form a tens phrase, but "five fifty" is ambiguous.
    if (previous !== undefined && !(previous >= 20 && previous < 100 && previous % 10 === 0 && value > 0 && value < 10)) return;
    group += value;
    previous = value;
  }
  return total + group;
}

export function spokenNumber(input?: string): number | undefined {
  if (!input) return;
  const text = fold(input);
  if (text.startsWith("-") || /^(minus|negative|మైనస్)\s/.test(text)) return;
  if (/^(?:(?:a|one)\s+)?half$|^(అర|సగం|ara|sagam)$/.test(text)) return 0.5;
  if (/^(ఒకటిన్నర|ఒకటింన్నర|okatinnara)$/.test(text)) return 1.5;
  const halves = /^(.*?)\s*(?:\band\s+(?:a\s+)?half\b|\bplus\s+(?:a\s+)?half\b|న్నర|unnara)$/.exec(text);
  if (halves?.[1]) {
    const stem = halves[1].trim();
    const whole = wholeWords(stem) ?? wholeWords(stem + "ు") ?? wholeWords(stem + "ి");
    if (whole !== undefined) return whole + 0.5;
  }
  const decimal = /^(.+?)\s+(?:point|పాయింట్|బిందువు)\s+(.+)$/.exec(text);
  if (decimal) {
    const whole = wholeWords(decimal[1]);
    const values = decimal[2].split(" ").map((word) => digitsOnly(word) ?? numberWords.get(word));
    const digitString = values.every((value) => value !== undefined && value >= 0 && value <= 9 && Number.isInteger(value))
      ? values.join("") : /^\d+$/.test(decimal[2]) ? decimal[2] : String(wholeWords(decimal[2]) ?? "");
    if (whole !== undefined && /^\d{1,6}$/.test(digitString)) return Number(whole + "." + digitString);
    return;
  }
  return wholeWords(text);
}

const unitNames = new Map<string, string>(Object.entries({
  kg: "kg", kgs: "kg", kilo: "kg", kilos: "kg", kilogram: "kg", kilograms: "kg", కిలో: "kg", కిలోలు: "kg", కిలోల: "kg", kilolu: "kg",
  కేజీ: "kg", కేజీలు: "kg", కేజీల: "kg", కేజి: "kg", కేజిలు: "kg", కెజి: "kg", "కే జీ": "kg", "కె జి": "kg",
  g: "g", gm: "g", gms: "g", gram: "g", grams: "g", గ్రాము: "g", గ్రాములు: "g", గ్రాముల: "g",
  l: "L", litre: "L", liter: "L", litres: "L", liters: "L", లీటర్: "L", లీటర్లు: "L", లీటరు: "L", లీటర్ల: "L",
  ml: "mL", milliliter: "mL", milliliters: "mL", millilitre: "mL", millilitres: "mL", మిల్లీలీటర్లు: "mL",
  inr: "INR", rs: "INR", "rs.": "INR", "₹": "INR", rupee: "INR", rupees: "INR", రూపాయి: "INR", రూపాయలు: "INR", రూపాయలకు: "INR",
  "mg/l": "mg/L", "mg per l": "mg/L", "mg per litre": "mg/L", "mg per liter": "mg/L",
  "milligrams per litre": "mg/L", "milligrams per liter": "mg/L", "మిల్లీగ్రాములు లీటరుకు": "mg/L",
  ppt: "ppt", "parts per thousand": "ppt", పీపీటీ: "ppt",
  c: "°C", "°c": "°C", celsius: "°C", degree: "°C", degrees: "°C", "degrees celsius": "°C", డిగ్రీలు: "°C",
  shrimp: "shrimp", రొయ్యలు: "shrimp", count: "shrimp",
  packet: "packet", packets: "packet", ప్యాకెట్లు: "packet", dose: "dose", doses: "dose",
}));
export const normalizeUnit = (input?: string) => input && unitNames.get(fold(input).replace(/\s*\/\s*/g, "/"));

export function splitQuantity(input?: string) {
  if (!input) return;
  const text = fold(input).replace(/[.!?।]+$/u, "");
  for (const separator of text.matchAll(/ +|(?<=\d)(?=\p{L})/gu)) {
    const quantity = text.slice(0, separator.index);
    const unit = text.slice(separator.index + separator[0].length);
    if (normalizeUnit(unit) && spokenNumber(quantity) !== undefined) return { quantity, unit };
  }
}

export const isTotalPrice = (basis?: string) => !!basis &&
  /^(?:total(?: amount| price)?|in total|altogether|for|మొత్తం|మొత్తానికి|mottam|grand total)$/u.test(fold(basis));

const dateWords = new Map([
  ["today", 0], ["ఈరోజు", 0], ["ఈ రోజు", 0], ["iroju", 0], ["ee roju", 0], ["eroju", 0],
  ["yesterday", -1], ["నిన్న", -1], ["ninna", -1],
  ["day before yesterday", -2], ["మొన్న", -2], ["monna", -2],
]);
const months = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

export function dateEvidence(input: string) {
  const pattern = /(?<![\p{L}\p{M}\p{N}])(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{4}|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{4}|day before yesterday|today|yesterday|tomorrow|(?:this|last|next) (?:week|month)|(?:on|last|next) (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|ee roju|iroju|eroju|ninna|monna|ee week|ee varam|last varam|ee month|ee nela|last nela|ఈ\s?రోజు|నిన్న|మొన్న|రేపు|ఈ\s?వారం|గత\s?వారం|ఈ\s?నెల|గత\s?నెల)(?![\p{L}\p{M}\p{N}])/gu;
  return [...new Set(fold(input).match(pattern) ?? [])];
}

export function resolveDay(input: string, today: string) {
  const text = fold(input);
  const offset = dateWords.get(text);
  if (offset !== undefined) return shiftDay(today, offset);
  const numeric = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(text);
  const named = /^(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]+)\s+(\d{4})$/.exec(text);
  let date = text;
  if (numeric && (Number(numeric[1]) > 12 || numeric[1] === numeric[2])) {
    date = numeric[3] + "-" + numeric[2].padStart(2, "0") + "-" + numeric[1].padStart(2, "0");
  } else if (named) {
    const month = months.findIndex((value) => value === named[2] || value.slice(0, 3) === named[2]);
    if (month < 0) return;
    date = named[3] + "-" + String(month + 1).padStart(2, "0") + "-" + named[1].padStart(2, "0");
  }
  if (date >= "1900-01-01" && date <= today && z.iso.date().safeParse(date).success) return date;
}

export function resolveRange(input: string, today: string) {
  const text = fold(input).replace(/\s+వరకు$/u, "");
  const weekday = new Date(today + "T00:00:00Z").getUTCDay();
  const monday = shiftDay(today, -((weekday + 6) % 7));
  if (/^(this week|ఈ వారం|ఈవారం|ee week|ee varam)$/.test(text)) return { from: monday, to: today };
  if (/^(last week|గత వారం|గతవారం|last varam)$/.test(text)) return { from: shiftDay(monday, -7), to: shiftDay(monday, -1) };
  if (/^(this month|ఈ నెల|ఈనెల|ee month|ee nela)$/.test(text)) return { from: today.slice(0, 7) + "-01", to: today };
  if (/^(last month|గత నెల|గతనెల|last nela)$/.test(text)) {
    const end = shiftDay(today.slice(0, 7) + "-01", -1);
    return { from: end.slice(0, 7) + "-01", to: end };
  }
  const span = /^(?:from\s+)?(.+?)\s+(?:to|through|నుంచి)\s+(.+)$/.exec(text);
  if (span) {
    const from = resolveDay(span[1], today);
    const to = resolveDay(span[2], today);
    if (from && to && from <= to) return { from, to };
    return;
  }
  const day = resolveDay(text, today);
  if (day) return { from: day, to: day };
}

const daytime = /^(?:morning|afternoon|evening|night|ఉదయం|పొద్దున|మధ్యాహ్నం|సాయంత్రం|రాత్రి)$/u;

function clockText(input: string) {
  return fold(input)
    .replace(/^(?:(?:today|yesterday|this|last)\s+|ఈ\s*రోజు\s*|నిన్న\s*)/u, "")
    .replace(/^(?:at|in the)\s+/u, "")
    .replace(/[ap]\.?\s*m\.?/gu, part => part.replace(/[.\s]/g, ""))
    .replace(/[.!?।]+$/u, "");
}

export function hasOnlyTimeOfDay(input: string, today: string) {
  return daytime.test(clockText(input)) || Boolean(resolveDay(input, today));
}

export function resolveTime(input: string) {
  const text = clockText(input)
    .replace(/\s*(?:గంటలకు|గంటలకి|గంటకి|గంటలు|గంటల|గంటకు|(?<=\d)(?:కు|కి))$/u, "")
    .replace(/^(.+?)\s+(?:in the\s+)?(morning|afternoon|evening)$/u, "$2 $1")
    .replace(/^(morning|afternoon|evening)\s+at\s+/u, "$1 ");
  const twentyFourHour = text.replace(/^(\d):/, "0$1:");
  if (twentyFourHour && z.iso.time().safeParse(twentyFourHour).success) return twentyFourHour;
  const clock = /^(?:(morning|afternoon|evening|ఉదయం|పొద్దున|మధ్యాహ్నం|సాయంత్రం)\s+)?(.+?)(?:[:.](\d{2}))?\s*(am|pm)?$/u.exec(text);
  if (!clock) return;
  const [, period, hourText, minute, marker] = clock;
  if (!period && !marker) return;
  const hour = spokenNumber(hourText);
  if (hour === undefined || !Number.isInteger(hour) || hour < 1 || hour > 12) return;
  const afternoon = /^(?:afternoon|evening|మధ్యాహ్నం|సాయంత్రం)$/u.test(period ?? "");
  if (marker && period && (marker === "pm") !== afternoon) return;
  const evening = marker === "pm" || afternoon;
  const result = String(hour % 12 + (evening ? 12 : 0)).padStart(2, "0") + ":" + (minute ?? "00");
  if (z.iso.time().safeParse(result).success) return result;
}

const ordinals = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];
const teluguOrdinals = ["మొదటి", "రెండో", "మూడో", "నాలుగో", "ఐదో", "ఆరో", "ఏడో", "ఎనిమిదో", "తొమ్మిదో", "పదో"];
function pondKey(reference: string) {
  return fold(reference).replace(/[.?!।]+$/u, "").replace(/చెరువు(?:లోకి|లో|కు|కి|ని|ను)$/u, "చెరువు");
}
function pondNumber(reference: string) {
  const key = pondKey(reference);
  const match = /^(?:pond(?:\s+number)?\s*|p\s*)(.+?)(?:\s+lo)?$|^(.+?)\s+(?:pond|చెరువు|cheruvu)$/u.exec(key);
  const number = match?.[1] ?? match?.[2] ?? key;
  if (number === "రెండవ") return 2;
  const ordinal = Math.max(ordinals.indexOf(number), teluguOrdinals.indexOf(number));
  if (ordinal >= 0) return ordinal + 1;
  const value = spokenNumber(number.replace(/^(?=\d)(\d+)(?:st|nd|rd|th)$/, "$1"));
  if (value !== undefined && Number.isInteger(value) && value > 0) return value;
}

export function resolvePond(reference: string, ponds: PondChoice[]) {
  const key = pondKey(reference);
  const number = pondNumber(reference);
  return ponds.filter((pond) => pondKey(pond.name) === key || (number !== undefined && pondNumber(pond.name) === number));
}

export function pondAliases(pond: PondChoice): string[] {
  const number = pondNumber(pond.name);
  if (number === undefined) return [pond.name];
  const aliases = [pond.name, "P" + number, "Pond " + number];
  if (ordinals[number - 1]) aliases.push(ordinals[number - 1] + " pond", teluguOrdinals[number - 1] + " చెరువు");
  if (number === 2) aliases.push("రెండవ చెరువు");
  return [...new Set(aliases)];
}

const categories: Record<string, (typeof expenseCategories)[number]> = {
  fuel: "fuel", diesel: "fuel", petrol: "fuel", డీజిల్: "fuel", ఇంధనం: "fuel", dizel: "fuel",
  feed: "feed", "feed purchase": "feed", మేత: "feed", ఫీడ్: "feed",
  power: "power", electricity: "power", "electricity bill": "power", కరెంట్: "power", విద్యుత్: "power",
  labour: "labour", labor: "labour", wages: "labour", "labour charges": "labour", "labor charges": "labour", కూలి: "labour", కూలీలు: "labour",
  supplies: "supplies", equipment: "supplies", "aerator repair": "supplies", medicine: "supplies", medicines: "supplies", సామాగ్రి: "supplies",
  other: "other", transport: "other", ఇతర: "other", "ఇతర ఖర్చులు": "other",
};
const measures: Record<string, (typeof measurementKeys)[number]> = {
  ph: "ph", "పీహెచ్": "ph", oxygen: "oxygen", "dissolved oxygen": "oxygen", do: "oxygen", ఆక్సిజన్: "oxygen",
  temperature: "temperature", ఉష్ణోగ్రత: "temperature", salinity: "salinity", ఉప్పుతనం: "salinity", ammonia: "ammonia", అమోనియా: "ammonia",
};
export function normalizeCategory(category: string) {
  const key = fold(category);
  return Object.hasOwn(categories, key) ? categories[key] : undefined;
}
export function normalizeMeasurement(measurement: string) {
  const key = fold(measurement);
  return Object.hasOwn(measures, key) ? measures[key] : undefined;
}
