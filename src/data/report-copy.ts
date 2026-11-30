import type { ReportError, ReportQuery, ReportRow } from "@/lib/queries/contracts";

const en = {
  titles: {
    feed_total: "Recorded feed", feed_by_pond: "Feed by pond", expense_total: "Recorded expenses", expense_by_category: "Expenses by category",
    latest_water_reading: "Latest water measurements", water_quality_history: "Water quality history", mortality_total: "Recorded mortality",
    sales_total: "Recorded sales", pond_summary: "Pond summary", activity_history: "Activity history", farm_summary: "Farm summary",
    pond_comparison: "Pond comparison", daily_summary: "Daily summary", weekly_summary: "Weekly summary", monthly_summary: "Monthly summary",
  } satisfies Record<ReportQuery["type"], string>,
  groups: { days: "By date", ponds: "By pond", categories: "By category", water: "Water measurements", entries: "Recorded entries" },
  labels: { feed: "Recorded feed", expenses: "Recorded expenses", sales: "Recorded revenue", quantity: "Recorded sales quantity",
    mortality: "Recorded shrimp mortality", net: "Recorded revenue minus recorded expenses", price: "Average recorded sale price",
    active: "Currently active ponds", count: "Activities recorded", delta: "Difference from comparison period", farm: "Farm-level only" },
  units: { kg: "kg", inr: "rupees", inr_per_kg: "rupees per kilogram", count: "", ph: "", mg_l: "mg/L", celsius: "°C", ppt: "ppt" },
  spokenUnits: { kg: "kilograms", inr: "rupees", inr_per_kg: "rupees per kilogram", count: "", ph: "", mg_l: "milligrams per litre", celsius: "degrees Celsius", ppt: "parts per thousand" },
  rank: { highest: "Highest recorded", lowest: "Lowest recorded", both: "Tied highest and lowest" },
  scope: "Whole farm", latest: "Latest available", noData: "No relevant records were entered", unavailable: "Not recorded",
  question: "Your question", allCategories: "All expense categories", count: (n: string) => n + " matching records",
  loading: "Reading farm records…", view: "View full report", more: "Next page", previous: "Previous page", retry: "Retry report",
  noRecords: (scope: string, range: string) => scope + ", " + range + ". No relevant records were entered.",
  errors: { invalid: "I could not read that report request.", forbidden: "That farm or pond is unavailable in your account.",
    authentication: "Sign in again to view your farm report.", date_range: "Choose past dates within a range of up to 180 days.",
    too_broad: "There are too many records for one report. Choose a smaller date range or one pond.",
    limited: "Please wait a moment before asking for another report.", network: "The farm report could not be loaded. Try again.", timeout: "The report took too long. Try again." } satisfies Record<ReportError, string>,
};
const te: typeof en = {
  titles: {
    feed_total: "నమోదైన మేత", feed_by_pond: "చెరువుల వారీగా మేత", expense_total: "నమోదైన ఖర్చులు", expense_by_category: "వర్గాల వారీగా ఖర్చులు",
    latest_water_reading: "తాజా నీటి కొలతలు", water_quality_history: "నీటి నాణ్యత చరిత్ర", mortality_total: "నమోదైన మరణాలు",
    sales_total: "నమోదైన అమ్మకాలు", pond_summary: "చెరువు సారాంశం", activity_history: "పనుల చరిత్ర", farm_summary: "సాగు సారాంశం",
    pond_comparison: "చెరువుల పోలిక", daily_summary: "రోజువారీ సారాంశం", weekly_summary: "వారపు సారాంశం", monthly_summary: "నెలవారీ సారాంశం",
  },
  groups: { days: "తేదీల వారీగా", ponds: "చెరువుల వారీగా", categories: "వర్గాల వారీగా", water: "నీటి కొలతలు", entries: "నమోదైన పనులు" },
  labels: { feed: "నమోదైన మేత", expenses: "నమోదైన ఖర్చులు", sales: "నమోదైన ఆదాయం", quantity: "అమ్మిన పరిమాణం",
    mortality: "నమోదైన రొయ్యల మరణాలు", net: "నమోదైన ఆదాయం నుంచి నమోదైన ఖర్చులు తీసేయగా", price: "సగటు అమ్మకం ధర",
    active: "ప్రస్తుతం సాగులో ఉన్న చెరువులు", count: "నమోదైన పనులు", delta: "పోల్చిన కాలానికి తేడా", farm: "సాగు మొత్తానికి మాత్రమే" },
  units: { kg: "కిలోలు", inr: "రూపాయలు", inr_per_kg: "రూపాయలు ప్రతి కిలోకు", count: "", ph: "", mg_l: "మి.గ్రా./లీ.", celsius: "°C", ppt: "పీపీటీ" },
  spokenUnits: { kg: "కిలోలు", inr: "రూపాయలు", inr_per_kg: "రూపాయలు ప్రతి కిలోకు", count: "", ph: "", mg_l: "మిల్లీగ్రాములు ప్రతి లీటరుకు", celsius: "డిగ్రీల సెల్సియస్", ppt: "వెయ్యికి భాగాలు" },
  rank: { highest: "అత్యధిక నమోదు", lowest: "అత్యల్ప నమోదు", both: "అత్యధికం, అత్యల్పం సమానం" },
  scope: "మొత్తం సాగు", latest: "తాజాగా నమోదైనవి", noData: "సంబంధిత వివరాలు నమోదు కాలేదు", unavailable: "నమోదు కాలేదు",
  question: "మీ ప్రశ్న", allCategories: "అన్ని ఖర్చు వర్గాలు", count: (n) => "సరిపోలిన నమోదులు " + n,
  loading: "సాగు వివరాలు చూస్తున్నాం…", view: "పూర్తి నివేదిక చూడండి", more: "తర్వాతి పేజీ", previous: "ముందు పేజీ", retry: "నివేదిక మళ్లీ చూడండి",
  noRecords: (scope, range) => scope + ", " + range + ". సంబంధిత వివరాలు నమోదు కాలేదు.",
  errors: { invalid: "నివేదిక అభ్యర్థన అర్థం కాలేదు.", forbidden: "ఆ సాగు లేదా చెరువు మీ ఖాతాలో అందుబాటులో లేదు.",
    authentication: "నివేదిక కోసం మళ్లీ సైన్ ఇన్ చేయండి.", date_range: "గత తేదీల్లో 180 రోజులకు మించని పరిధిని ఎంచుకోండి.",
    too_broad: "నమోదులు ఎక్కువగా ఉన్నాయి. తక్కువ తేదీలను లేదా ఒక చెరువును ఎంచుకోండి.",
    limited: "మరో నివేదిక అడిగే ముందు కొద్దిసేపు ఆగండి.", network: "నివేదిక తెరవలేకపోయాం. మళ్లీ ప్రయత్నించండి.", timeout: "నివేదికకు సమయం మించింది. మళ్లీ ప్రయత్నించండి." },
};
export const reportCopy = { en, te };
export type ReportUnit = NonNullable<ReportRow["unit"]>;
