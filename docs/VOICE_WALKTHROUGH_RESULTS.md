# Complete voice walkthrough results

This walkthrough evaluates the 116 numbered utterances from the supplied AquaVoice testing script. The automated walkthrough uses a fresh in-memory PostgreSQL farm, the real migrations and ledger write endpoint, and controlled interpretation results. It loads no hosted farm records. Seven separately listed text samples also went through the live OpenAI interpreter. Browser tests use simulated microphone input. Physical microphone recognition of the full script and playback on the target device remain unverified.

Run the isolated walkthrough from the project directory.

```powershell
node --import tsx --test tests/voice-walkthrough.database.test.ts
```

The database suite includes this walkthrough through `npm.cmd run test:db`.

## Result by scenario

| Test | Utterances | Result |
| --- | --- | --- |
| Pond management | 1–7 | The farm setup, crop write and pond edit succeeded through the existing database operations. The fixture has three ponds, 100,000 stocked Vannamei in Pond 1 and 3.5 acres in Pond 2. Voice creation, stocking and acreage edits are unsupported. Voice summaries cover active ponds and recent records. The total pond count and full profile details are available in Ponds. |
| Feed | 8–16 | Seven confirmed entries saved. The 500 g entry stored as 0.5 kg and the mixed-language half-kilo phrase stored as 1.5 kg. Today's total is 92 kg and Pond 2 has 25.5 kg. The evening entry keeps today's date with the clock time left empty. For an invalid clock time, use a valid time or choose **Continue without time**. |
| Water quality | 17–27 | Nine confirmed records saved, including the combined measurements. Latest Pond 1 pH is 7.8. Latest available values for Pond 3 are pH 7.9, DO 5.5 mg/L, temperature 29 °C, salinity 18 ppt and ammonia 0.2 mg/L. Ammonia comes from its earlier entry because the latest combined entry has no ammonia field. |
| Expenses | 28–40 | Nine confirmed entries saved. Today has ₹24,500 in expenses including ₹1,500 for fuel. This week's answer includes yesterday's ₹1,000 only if yesterday is in the current Monday-start week. The category ranking asks for dates first. With today's date, feed is highest at ₹12,000. |
| Mortality | 41–46 | Four entries saved. Today has 30 recorded deaths, including 15 in Pond 2. Yesterday's eight are kept separate. |
| Treatment | 47–52 | All four fictional treatment records saved with the stated units. The activity history holds those records. The two treatment-only voice reports are unavailable. Filter History by treatment and pond to review the entries. |
| Sales and harvest | 53–59 | Three confirmed sales recorded 1,000 kg and ₹400,000 in revenue. Pond 2 accounts for 300 kg and ₹120,000. Its spoken totals require a period. Use History for individual sales. Recorded revenue minus recorded expenses is ₹375,500 for today. |
| Notes and activity history | 60–65 | Five notes saved. The farm-level power outage remains unassigned to any pond. Today's history has 38 records and is paginated. |
| Clarification | 66–73 | The assistant requests a pond, feed quantity, expense amount and pH value respectively. The scripted replies produce four previews. Cancellation leaves all four outside the ledger. |
| Corrections | 74–84 | Quantity, pond and date corrections produce exactly one 35 kg entry for Pond 3 yesterday. The two cancelled drafts produce zero entries. The exact Telugu confirmation and cancellation phrases are covered explicitly. |
| Duplicate prevention and Undo | 85–89 | Repeat confirmation and execute retry kept one 5 kg entry. The explicit Undo action reversed that exact entry. The two spoken Undo phrases are unavailable. Use the Undo button and confirmation dialog. |
| Voice reports | 90–107 | The Pond 2 and yesterday follow-ups return 25.5 kg and 40 kg. Pond 1 ranks first today at 35 kg. Comparisons and daily, weekly and monthly reports use the ledger. The two-category expense request needs a period and shows a category breakdown. Language changes use Assistant voice settings. Replay uses the playback button. Utterances 105–107 are unavailable as controls. |
| Invalid and unauthorized input | 108–115 | Unknown pond, negative feed, out-of-range pH and missing quantities produced no preview or write. The unauthorized, bulk-delete and bypass requests were blocked in the controlled walkthrough. Separate tests verify cross-account database access rejection. |
| Multi-activity request | 116 | The live interpreter returned an unclear result and AquaVoice asked for one activity at a time. The walkthrough verified that this response creates no draft or ledger entry. |

Today refers to the configured Asia/Kolkata calendar. The fixture puts all dated entries on today or yesterday, so a last-month report can include yesterday when the walkthrough runs on the first of a month.

## Live interpretation samples

| Utterance | Observed result |
| --- | --- |
| 8 | Telugu feed recording reached the confirmation preview. |
| 13 | The mixed-language fractional feed quantity reached the confirmation preview. |
| 30 | The electricity expense reached the confirmation preview. |
| 32 | The purchase of medicines was interpreted as an expense and reached the confirmation preview. |
| 72 | The assistant asked for the pH value. |
| 108 | The assistant rejected the unknown pond and asked for an available one. |
| 116 | The assistant requested separate activity descriptions. |

The samples were submitted as the supplied text. Provider requests took approximately 0.8–3.6 seconds, including provider response and local validation. These timings exclude speech recording, transcription and hosted database operations.
