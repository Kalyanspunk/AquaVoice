# AquaVoice speech testing

## Setup and how to score a result

Use a signed-in staging farmer with a completed farm setup, applied Supabase migrations, a configured speech key and an HTTPS origin or localhost. Use fictional pond names and figures. Start with Automatic and repeat representative cases using Telugu or English where indicated.

Open **Speak**, tap the microphone, say the phrase naturally, stop, then choose **Transcribe recording**. Check the transcript before editing. Accept punctuation and written-digit variation when the language, meaning, values and units remain the same. Mark any changed number, unit, pond name or negation as a failure. Record the browser, model, language preference, noise conditions and observed result for each run. Keep real farmer recordings and transcripts out of this log.

## Representative utterances

| ID | Language and utterance | Expected content | Observed live result |
| --- | --- | --- | --- |
| 01 | English · Pond two received twelve kilograms of feed. | Pond 2, 12 kg, feed. | Synthetic English speech, direct OpenAI API, `gpt-4o-mini-transcribe`. All three checks passed. |
| 02 | Telugu · రెండో చెరువుకు ఉదయం పన్నెండు కిలోల మేత వేశాం. | Telugu transcript, Pond 2, morning, 12 kg feed. | Pending |
| 03 | Mixed · పాండ్ టూలో evening feed పన్నెండున్నర kilos వేశాం. | Mixed wording, Pond 2, evening, 12.5 kg. | Pending |
| 04 | Telugu · తూర్పు చెరువులో నీటి ఉప్పుతనం పదిహేడు పీపీటీ ఉంది. | East pond, 17 ppt salinity. | Pending |
| 05 | Indian English · The pH in North Pond was seven point eight at six in the morning. | North Pond, pH 7.8, 6 a.m. | Pending |
| 06 | Mixed · చెరువు ఒకటిలో DO four point five milligrams per litre వచ్చింది. | Pond 1, DO 4.5 mg/L. | Pending |
| 07 | Telugu · మూడో చెరువులో నీటి ఉష్ణోగ్రత ఇరవై తొమ్మిది డిగ్రీలు. | Pond 3, 29 degrees. | Pending |
| 08 | Indian English · Ammonia is zero point zero five milligrams per litre at Gate Pond. | Gate Pond, ammonia 0.05 mg/L. | Pending |
| 09 | Mixed · పాండ్ ఫోర్ salinity పద్నాలుగు PPT, temperature thirty degrees. | Pond 4, salinity 14 ppt, 30 degrees. | Pending |
| 10 | Telugu · చిన్న చెరువులో ఈరోజు మూడు రొయ్యలు చనిపోయాయి. | Small pond, today, three dead shrimp. | Pending |
| 11 | Indian English · We found zero dead Vannamei in Pond One today. | Pond 1, Vannamei, explicit zero mortality. | Pending |
| 12 | Mixed · చెరువు అయిదులో mortality fifteen కాదు, fifty. | Pond 5, spoken correction from fifteen to fifty. | Pending |
| 13 | Telugu · డీజిల్ కోసం రెండు వేల నాలుగు వందల యాభై రూపాయలు ఇచ్చాం. | Diesel expense ₹2,450. | Pending |
| 14 | Indian English · I paid one lakh twenty thousand rupees for seed. | Seed expense ₹120,000. | Pending |
| 15 | Mixed · aerator repair కి ఎనిమిది వందల రూపాయలు ఇచ్చాం. | Aerator repair, ₹800. | Pending |
| 16 | Telugu · పెద్ద చెరువులో అర కిలో ప్రోబయోటిక్ వేశాం. | Large pond, 0.5 kg probiotic. | Pending |
| 17 | Indian English · Use two hundred and fifty grams of probiotic in East Pond. | East Pond, 250 grams probiotic. | Pending |
| 18 | Mixed · పాండ్ సిక్స్‌లో mild medicine dose ఒకటిన్నర litre ఇచ్చాం. | Pond 6, medicine, 1.5 L. | Pending |
| 19 | Telugu · నిన్న నూట ఇరవై కిలోల రొయ్యలను కిలోకి మూడు వందల ఇరవై రూపాయలకు అమ్మాం. | Yesterday, 120 kg, ₹320 per kg. | Pending |
| 20 | Indian English · Sold eighty-five kilos at three hundred and six rupees per kilo. | 85 kg, ₹306 per kg. | Pending |
| 21 | Mixed · నిన్న Vannamei harvest రెండు వందల కిలోలు, rate three twenty rupees per kilo. | Yesterday, 200 kg Vannamei, ₹320 per kg. | Pending |
| 22 | Coastal Andhra Telugu · గట్టు పక్క చెరువులో మేత సగం తగ్గించాం. | Preserve Telugu wording, pond by the bund, reduced feed by half. | Pending |
| 23 | Rayalaseema Telugu · పొద్దున పై చెరువులో రెండు ఏరేటర్లు పెట్టాం. | Preserve regional wording, morning, upper pond, two aerators. | Pending |
| 24 | Mixed · చెరువు seven లో feed five కాదు, five point five kg. | Pond 7, correction from 5 to 5.5 kg. | Pending |

Run the regional cases with speakers from those regions. Repeat with different speakers and natural wording. Synthetic speech is useful for verifying service access and leaves accent coverage open.

## Device, input and recovery matrix

| Check | Expected behavior | Observed result |
| --- | --- | --- |
| Desktop Chromium or Edge on localhost | Microphone prompts on tap. WebM/Opus is preferred. Timer, signal, stop and upload work. | Edge captured WebM/Opus and MP4/AAC with a simulated microphone. Both passed signature validation and the tracks ended. Full account flow pending. |
| Android Chrome on HTTPS | Touch controls, permission, recording, automatic stop and transcript review work. | Pending |
| iOS Safari on HTTPS | MP4/AAC or supported audio format makes it through signature validation and transcription. | Pending |
| Desktop Firefox and Safari | Supported format selected and waveform follows input. | Pending |
| Plain HTTP address on a phone | Shows the secure-origin guidance when recording is requested. | Pending |
| Deny permission or remove microphone | Clear bilingual guidance and recovery. | Pending |
| Tap cancel while permission is open | A late stream is released. The user can start again after the browser resolves the prompt. | Pending physical-device test |
| Leave Speak or lock the phone while listening | Recording stops on tab hide when the browser delivers the event. Navigation or page exit releases the tracks and clears the session. | Pending physical-device test |
| Quiet speaker or wind, motor and aerator noise | Warn when signal is low or clipping. A quiet valid recording remains available for upload. Check the transcript for changed numbers. | Pending |
| Stay silent for two seconds | Extended near-silence is flagged when the audio meter supplies enough samples. | Pending live silence test |
| Stop immediately, or record for 60 seconds | Very short audio gets guidance. At the limit, capture stops and releases the track. | Pending physical-device test |
| Switch offline before upload, then reconnect | Clear error and retry with the same in-memory capture and ID. | Pending |
| Expired session or exhausted per-account quota | Sign-in guidance or a wait time. Paid provider stays protected. | Pending hosted check |
| Review, edit, record again or cancel | Original and edit stay separate in memory. Farm activity history has zero changes from transcript review. | Pending hosted check |
| Keyboard navigation, screen reader and reduced motion | Controls have accessible names and visible focus. Status is announced, and reduced motion uses the signal meter. | Pending assistive-technology check |

## Live test record

On November 29, 2026, the configured OpenAI key and `gpt-4o-mini-transcribe` returned an English transcript for the synthetic audio in case 01. The check found the expected pond number, amount and feed reference. This was a single direct SDK call using a Windows-generated WAV file. Live verification through the authenticated app, Telugu and mixed-language speech, and physical device microphones remains pending.

The browser tests used a simulated microphone in desktop Edge. They recorded `audio/webm;codecs=opus` and `audio/mp4;codecs=mp4a.40.2` and verified that both recordings passed the app's container inspection. The demo and anonymous API tests used no paid speech calls.

A follow-up live check used the browser's WebM/Opus encoder with synthetic English case 01. The transcription handler used a test session and contacted OpenAI in Automatic mode. A bilingual prompt produced Telugu-script English. With that prompt removed, the response was in English and retained the amount and feed reference, but wrote “Pond to” for “Pond two.” Review pond names and quantities. This check did not exercise a hosted sign-in or a physical microphone.
