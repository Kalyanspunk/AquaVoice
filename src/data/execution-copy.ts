import type { ExecutionError } from "@/lib/commands/contracts";

const en = {
  execute: "Saving activity…", status: "Checking save status…", undo: "Undoing activity…",
  confirmed: "Activity confirmed", saved: "Activity saved", already_saved: "Activity already saved",
  ready: "The draft is confirmed and ready to save.", undone: "Activity undone.", removed: "This activity was removed.",
  retry: "Retry save", check: "Check status", another: "Record another activity", view: "View activity",
  undoAction: "Undo", undoTitle: "Undo this activity?", undoBody: "This removes the voice entry from your farm ledger. The command keeps a receipt of the reversal.",
  voice: "Voice", description: "Description",
  errors: {
    invalid: "The request could not be read. Try again.",
    authentication: "Your session ended. Sign in to continue.",
    forbidden: "This activity is unavailable in your account.",
    configuration: "Voice saving needs database setup. Your confirmed draft is available for retry until it expires.",
    expired: "This draft expired. Record the activity again.",
    stale: "This draft changed. Record and review a new draft.",
    unconfirmed: "This revision needs confirmation. Record and review a new draft.",
    invalid_activity: "The confirmed details could not be saved. Check the pond, date, and values in a new draft.",
    busy: "The draft is being updated. Try again in a moment.",
    rate_limited: "Too many requests. Wait a moment and check the status.",
    timeout: "The connection timed out before the app could verify the result. Check the status before retrying.",
    network: "The connection interrupted the request. Check the status before retrying.",
    offline: "This attempt could not reach the server. Reconnect and check the status.",
    undo_unavailable: "Undo is available for five minutes on the latest unchanged voice entry.",
  } satisfies Record<ExecutionError | "offline", string>,
};

const te: typeof en = {
  execute: "నమోదు దాస్తున్నాం…", status: "నమోదు స్థితిని చూస్తున్నాం…", undo: "నమోదును వెనక్కి తీసుకుంటున్నాం…",
  confirmed: "నమోదును నిర్ధారించారు", saved: "నమోదు దాచాం", already_saved: "నమోదు ఇప్పటికే దాచాం",
  ready: "నమోదును నిర్ధారించారు. దాచడానికి సిద్ధంగా ఉంది.", undone: "నమోదును వెనక్కి తీసుకున్నాం.", removed: "ఈ నమోదును తొలగించారు.",
  retry: "మళ్లీ దాచండి", check: "స్థితిని చూడండి", another: "మరో పని రికార్డ్ చేయండి", view: "నమోదు చూడండి",
  undoAction: "వెనక్కి తీసుకోండి", undoTitle: "ఈ నమోదును వెనక్కి తీసుకోవాలా?",
  undoBody: "ఈ నమోదు మీ సాగు లెక్కల నుంచి తొలగుతుంది. వెనక్కి తీసుకున్న వివరాలు ఉంటాయి.",
  voice: "మాటల ద్వారా", description: "వివరణ",
  errors: {
    invalid: "అభ్యర్థన చదవలేకపోయాం. మళ్లీ ప్రయత్నించండి.",
    authentication: "సైన్ ఇన్ గడువు ముగిసింది. మళ్లీ సైన్ ఇన్ చేయండి.",
    forbidden: "ఈ నమోదు మీ ఖాతాలో అందుబాటులో లేదు.",
    configuration: "మాటల ద్వారా దాచడానికి డేటాబేస్ సిద్ధం చేయాలి. గడువు ముగిసేలోపు మళ్లీ ప్రయత్నించవచ్చు.",
    expired: "ఈ నమోదు గడువు ముగిసింది. పని మళ్లీ రికార్డ్ చేయండి.",
    stale: "ఈ నమోదు మారింది. కొత్తగా రికార్డ్ చేసి సరిచూడండి.",
    unconfirmed: "ఈ మార్పు నిర్ధారణ కావాలి. కొత్తగా రికార్డ్ చేసి సరిచూడండి.",
    invalid_activity: "వివరాలు దాచలేకపోయాం. కొత్త నమోదులో చెరువు, తేదీ, విలువలను సరిచూడండి.",
    busy: "నమోదు మారుతోంది. కాసేపటి తర్వాత ప్రయత్నించండి.",
    rate_limited: "ఎక్కువ అభ్యర్థనలు వచ్చాయి. కాసేపు ఆగి స్థితిని చూడండి.",
    timeout: "ఫలితాన్ని సరిచూసేలోపు సమయం మించింది. మళ్లీ ప్రయత్నించే ముందు స్థితిని చూడండి.",
    network: "కనెక్షన్ తెగింది. మళ్లీ ప్రయత్నించే ముందు స్థితిని చూడండి.",
    offline: "ఈ ప్రయత్నం సర్వర్‌కు చేరలేదు. కనెక్షన్ వచ్చాక స్థితిని చూడండి.",
    undo_unavailable: "చివరిగా మాటల ద్వారా దాచిన నమోదులో మార్పులు చేయకపోతే ఐదు నిమిషాల్లో వెనక్కి తీసుకోవచ్చు.",
  },
};

export const executionCopy = { en, te };
