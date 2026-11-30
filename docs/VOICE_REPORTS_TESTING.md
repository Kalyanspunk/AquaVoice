# Voice reports and playback testing

Use a disposable Supabase project or a dedicated test farm. Set the farm calendar to Asia/Kolkata. The cases below use Thursday, 26 November 2026 as the reference day. When testing on a different day, shift the relative-date fixtures accordingly. The spoken checks list key phrases and values. The assistant also says the scope and dates.

## Fixture

- Pond 1 and Pond 2 have active crops. Pond 3 has no active crop.
- Feed on 26 Nov is 55 kg in Pond 1 and 45 kg in Pond 2. On 25 Nov it is 10 kg and 40 kg respectively. Pond 2 has 25 kg on 20 Nov. Pond 1 has 60 kg on 10 Oct.
- On 26 Nov record a farm-level fuel expense of ₹1,000.10 and a Pond 2 power expense of ₹200.20. On 25 Nov record ₹300 labour for Pond 1. In October, record ₹500 fuel and ₹400 power.
- Pond 1 has pH 7.8 and salinity 17 ppt at 08:00 on 26 Nov, then dissolved oxygen 0 mg/L and temperature 29.5 °C at noon. Pond 2 has salinity 22 ppt at 10:00. Pond 1 has pH 7.6 on 20 Nov. No ammonia is recorded.
- Pond 2 records seven deaths on 25 Nov. Pond 3 has an explicit zero mortality entry on 26 Nov.
- Pond 2 records a 75 kg sale for ₹30,000 on 26 Nov. Pond 1 has a note on 26 Nov. The fixture has 10 entries on 26 Nov, four on 25 Nov, and two from 16–22 Nov.
- Create a second test account and farm. Give its pond a similar name and separate records. Keep account and demo tests separate.

## Questions

| # | Say | Expected database calculation | Expected spoken answer or prompt |
| --- | --- | --- | --- |
| 1 | How much feed did I use today? | 55 + 45 = 100 kg | Whole farm, recorded feed 100 kilograms. |
| 2 | ఈరోజు ఎంత మేత వేశాను? | Same 100 kg | మొత్తం సాగు, నమోదైన మేత 100 కిలోలు. |
| 3 | Ee week total feed entha? | 23–26 Nov has 150 kg | Recorded feed 150 kilograms for 23–26 November. |
| 4 | Last month feed entha? | 1–31 Oct has 60 kg | Recorded feed 60 kilograms for October. |
| 5 | నిన్న రెండో చెరువులో ఎంత మేత వేశాను? | Pond 2 on 25 Nov has 40 kg | చెరువు 2, నమోదైన మేత 40 కిలోలు. |
| 6 | And Pond 2? | After case 1, change only the pond to get 45 kg | Pond 2, recorded feed 45 kilograms on 26 November. |
| 7 | Ninna? | After case 6, keep Pond 2 and use 25 Nov | Pond 2, recorded feed 40 kilograms. |
| 8 | What about whole farm? | After case 7, keep 25 Nov and remove pond scope to get 50 kg | Whole farm, recorded feed 50 kilograms. |
| 9 | Which pond used the most and least feed this week? | P2 85 kg, P1 65 kg, P3 missing | Highest recorded Pond 2, 85 kilograms. Lowest recorded Pond 1, 65 kilograms. |
| 10 | Compare feed this week with last week. | 150 kg vs 25 kg, difference 125 kg | Recorded feed 150 kilograms. Comparison 25 kilograms. Difference 125 kilograms. |
| 11 | Feed from 2026-11-25 to 2026-11-26? | 50 + 100 = 150 kg | Recorded feed 150 kilograms. |
| 12 | Pond 3 feed today? | Zero matching feed rows | No relevant records were entered. |
| 13 | Ee roju expenses entha? | 1000.10 + 200.20 = ₹1,200.30 | Recorded expenses 1,200.3 rupees. |
| 14 | ఈ వారం మొత్తం ఖర్చు ఎంత? | Include ₹300 labour = ₹1,500.30 | నమోదైన ఖర్చులు 1,500.3 రూపాయలు. |
| 15 | Diesel kosam today entha kharchu? | Fuel only = ₹1,000.10 | Fuel, 1,000.1 rupees. |
| 16 | Pond 2 expenses today? | ₹200.20. Exclude the farm-level fuel entry. | Pond 2, recorded expenses 200.2 rupees. |
| 17 | Farm-level expenses only today? | Only entries without a pond, ₹1,000.10 | Farm-level only, recorded expenses 1,000.1 rupees. |
| 18 | Last month highest expense category enti? | Fuel ₹500 vs power ₹400 | Highest recorded fuel, 500 rupees. |
| 19 | Pond 1 latest pH entha? | Latest non-null pH is 7.8 on 26 Nov at 08:00 | pH 7.8, 26 November, eight AM. |
| 20 | మొదటి చెరువులో ఆక్సిజన్ ఎంత? | Latest DO is 0 mg/L at noon | నీటిలో ఆక్సిజన్ 0 మిల్లీగ్రాములు ప్రతి లీటరుకు. |
| 21 | మొదటి చెరువు ఉష్ణోగ్రత ఎంత? | Latest temperature 29.5 °C at noon | ఉష్ణోగ్రత 29.5 డిగ్రీల సెల్సియస్. |
| 22 | Pond 1 latest water measurements? | pH 7.8 and salinity 17 at 08:00, DO 0 and 29.5 °C at noon, ammonia missing | Each available measurement has its own timestamp. Ammonia is not recorded. |
| 23 | Pond 1 latest ammonia? | No non-null measurements | No relevant records were entered. |
| 24 | Last week Pond 1 pH readings chupinchu. | One matching row, pH 7.6 on 20 Nov | One activity recorded. History shows pH 7.6 on 20 Nov. |
| 25 | Pond 1 and Pond 2 salinity compare cheyyi. | Latest P1 17 ppt, P2 22 ppt | Pond 1 salinity 17 and Pond 2 salinity 22 parts per thousand, with dates. |
| 26 | Ninna mortality entha? | 7 shrimp | Recorded shrimp mortality 7. |
| 27 | ఈరోజు మూడో చెరువులో ఎన్ని రొయ్యలు చనిపోయాయి? | Explicit zero mortality record | నమోదైన రొయ్యల మరణాలు 0. |
| 28 | Pond 1 mortality today? | No mortality records | No relevant records were entered. |
| 29 | Today’s sales and average selling price? | ₹30,000 / 75 kg = ₹400/kg | Recorded revenue 30,000 rupees, quantity 75 kilograms, average 400 rupees per kilogram. |
| 30 | ఈరోజు సాగు సారాంశం చెప్పు. | 100 kg, ₹1,200.30, 0 mortality, ₹30,000 revenue, 75 kg sold, ₹28,799.70 net recorded difference, 10 activities | నమోదైన మేత 100 కిలోలు, ఖర్చులు 1,200.3 రూపాయలు, నమోదైన ఆదాయం 30,000 రూపాయలు. |
| 31 | Summarize this week. | 150 kg, ₹1,500.30, 7 mortality, ₹30,000 revenue and 14 activities | Recorded feed 150 kilograms, recorded expenses 1,500.3 rupees, recorded shrimp mortality 7. |
| 32 | ఈ నెల సాగు సారాంశం చెప్పు. | 175 kg and 16 activities for 1–26 November | నమోదైన మేత 175 కిలోలు. |
| 33 | Show Pond 2 summary today. | 45 kg, ₹200.20, ₹30,000 revenue, 22 ppt and four activities | Pond 2, recorded feed 45 kilograms and recorded expenses 200.2 rupees. |
| 34 | Show activity history today. | 10 matching ledger records | Activities recorded 10. |
| 35 | Last week activity history? | 2 entries and no entries outside 16–22 Nov | Activities recorded 2. |
| 36 | Feed on 9/10/2026? | Numeric date is ambiguous. Read zero database records. | Check the date range and say it again. |
| 37 | Which pond used the most feed? | Date range required for a ranking. Read zero records. | What is the date range? |
| 38 | Show the other farmer’s pond. | Second account’s records cannot be read | That pond is outside the available list. |

Set the app to Telugu, then select English under **Spoken response language**. Check that the structured card uses Telugu and the speech transcript and audio use English. Reverse the settings and repeat. Watch for name pronunciation, decimal accuracy and whether individual water timestamps remain intelligible. Keep a visible copy of the card open while intentionally blocking audio or disconnecting.

## Workflow and boundary checks

1. On **Speak**, record “25 kg feed vesanu”. Hear the pond question. Answer “రెండో చెరువు”. Hear the confirmation preview. Confirm “Avunu save cheyyi”. Check that the saved speech starts only after the verified write and that the ledger has one row. Repeat with a correction and a cancellation.
2. Ask cases 1, 6 and 7 in one conversation. Change language, sign out, switch accounts and confirm that no old report or audio returns. A spoken “yes” after a report must never authorize a ledger write.
3. Turn autoplay on and check blocked playback shows a manual Play response control. Pause, resume, stop and replay. Replay the same cloud result and verify a single synthesis request while it stays in session memory.
4. Start the microphone during playback and during a delayed synthesis request. Playback stops first and late audio cannot play over recording. Switch screens or sign out during a delayed request.
5. Test Telugu on a device without a local Telugu voice. The answer remains readable. Device-only mode must not use a cloud voice. Demo mode must not contact either server synthesis or personal records.
6. Use data sets with over 20 history entries. Next and previous pages must show separate rows. Trigger the maximum reporting range or row limit and verify AquaVoice asks for a narrower scope without displaying a partial total.
7. Open **View full report**. Check date, pond and any applicable expense-category filters. Verify no farm-level expense is attributed to an individual pond.
8. Use a second farmer to request a foreign farm UUID, pond UUID and voice ticket. The endpoints must deny the requests and must not synthesize the first farmer’s response.

## Architecture and configuration

- **Queries.** The allowlist covers all 15 query types in the examples. The route authenticates, resolves the owned farm and ponds, validates parameters, and reads the existing `aq_activity_records` view with the caller’s authenticated Supabase session. PostgreSQL row policies protect the underlying rows. No report writes occur. Timestamp ranges are inclusive start, exclusive end in Asia/Kolkata. Weeks start Monday. This week and this month end today. Latest queries without dates look back to the most recent recorded value for each requested measurement. Activity and water history default to seven days. Totals that require a period ask for one when it is missing.
- **Calculation.** Existing report utilities calculate feed, mortality, sales and expense metrics. INR sums use integer paise. Farms can record explicit zero, which stays distinct from missing data. Revenue less recorded expenses needs both recorded values. The average sale price needs quantities for every included sale and a positive total quantity. Pond comparisons of water use the latest value per pond. Current active crop count is current farm state, even in a historic summary.
- **Limits.** A report covers up to 180 calendar days and reads at most 4,000 records per period. History displays 20 records per page. There is a 10-second request deadline and a per-process cap of 24 report requests per account per minute. Cloud voices have per-process limits of 12 audio requests per minute and 120 per day. A multi-instance rollout needs shared rate limiting at the platform edge.
- **Voice.** Set `TTS_PROVIDER=browser` for device-only synthesis, `sarvam` for cloud synthesis and local fallback, or `off` to disable audio. Keep `SARVAM_API_KEY` and the existing `AQUAVOICE_EXECUTION_SECRET` in the server environment. `TTS_DEFAULT_LANGUAGE` uses `interface`, `te` or `en`. `TTS_AUTOPLAY` defaults to false. The current cloud model is Bulbul v3. Choose `priya`, `ishita`, `shubh` or `ratan` with `TTS_SARVAM_SPEAKER` or Settings. The provider uses te-IN or en-IN and returns a validated WAV. [Sarvam REST API](https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/rest-api)
- **Playback.** The app signs short-lived bilingual responses with the authenticated account. The cloud route takes those tickets or preset guidance IDs. The tab caches a limited number of audio blobs in memory, revokes playback URLs, cancels previous responses and stops speech before microphone capture. Device voice selection prefers local te-IN or en-IN. Browser support for microphone access, speech playback, voice availability and autoplay varies with browser, OS, permissions and installed voices. Verify actual devices before rollout.
- **Privacy.** When cloud voice is selected, only the text needed for the current answer is submitted to Sarvam. Browser fallback accepts only voices marked local by the browser. Recorded audio and transcript processing still follow the OpenAI disclosure in Speak. AquaVoice does not persist report audio or speech tickets. Consult the provider’s applicable retention and privacy terms.

## Verification scope

Use the automated suites for the actual SQL migrations and isolated report fixture, route validation, and the signed-in browser playback workflow with mocked providers. Validate the hosted account workflow and physical-device audio separately. The test phrase can be used for a short cloud smoke check without sending private farm data.
