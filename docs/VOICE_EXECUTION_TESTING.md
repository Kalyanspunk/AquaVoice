# Voice execution testing

Use an isolated Supabase project or dedicated test accounts. Apply the migrations, configure the project execution secret, and sign in to a test farm containing Pond 2. Use HTTPS or localhost for microphone access. Record the initial dashboard feed total and activity count.

## Manual acceptance

| Scenario | Expected result |
| --- | --- |
| Say “Pond 2 lo 25 kg feed vesanu.” | The real transcript appears. The draft shows Pond 2, 25 kg and the farm-local date. Dashboard and history totals stay at their baseline while the draft awaits confirmation. |
| Speak “Avunu save cheyyi.” | Saving feedback appears, then **Activity saved** after database readback. The card shows Pond 2, 25 kg, the date and Voice source. |
| Follow **View activity**. | History opens the exact persisted activity in its detail dialog. |
| Open Home, Pond 2 and Reports. | Today's feed total increases by 25 kg and activity count increases by one. The pond timeline and feed reports show the same row. |
| Reload and sign in from another browser as the same test farmer. | The exact activity is still present. |
| Sign in as a different farmer and open the saved link. | The other workspace displays only its own activity data. |
| Prepare 25 kg, say “25 kaadu 35 kg,” then separately confirm. | The revised 35 kg draft is shown. Exactly one 35 kg activity is saved. |
| Say a combined correction and confirmation in one utterance. | Review the revised preview, or clarify if the interpretation is ambiguous. A separate confirmation is required. |
| Cancel a pending draft, then repeat or replay an older confirmation. | The ledger stays unchanged. |
| Tap twice, repeat spoken confirmation, or resend the same execute reference concurrently. | One activity. Subsequent successful retries return the same ID. |
| Intentionally record a separate 25 kg feeding. | A second entry with its own ID and occurrence time when specified. |
| Interrupt the save response or refresh during a save. | AquaVoice checks the same reference. A committed entry is recovered as **Activity already saved**. A verified ready draft can be retried with its original save request. |
| Confirm while offline. | A connection message shows. Reconnect and check status before retrying. |
| Record pH 7.8 and DO 0 without salinity. | One water-quality entry stores pH and zero DO. The salinity is missing. |
| Record a morning water reading after an afternoon reading has been saved. | With both times specified, the afternoon measurement remains the latest. Both remain in trends. |
| Record feed at 8:30 a.m. on a date within a crop cycle. | The feed detail and occurrence time agree in Asia/Kolkata. The activity links to the matching crop cycle. |
| Save a farm-level diesel expense or sale. | The amount appears in the farm totals and history without a pond association. |
| State a sale price per kilogram. | The assistant asks for total revenue before confirmation. |
| Record a mortality count, an already-used treatment, and a note as separate commands. | Only the fields provided by the farmer appear. Each confirmed activity has the correct subtype and pond scope. |
| Choose Undo, cancel the dialog, then confirm Undo within five minutes. | Cancel leaves the entry intact. Confirm removes it from the ledger and updates the screens. A retry returns the same undone status. |
| Try Undo after editing the saved activity, after a newer voice write, or after five minutes. | Undo is blocked. Regular History editing and deletion remain available. |
| Delete a voice activity from History and retry the original save. | The API reports removal and the original command ID cannot recreate it. |
| Enter Demo Mode and confirm a sample. | The demo uses browser storage and no account save endpoint. |

## Automated verification

- `npm test` exercises the execution route, cross-origin checks, strict references, validation, timeouts and occurrence ordering.
- `npm run test:db` runs the migrations in an isolated PostgreSQL instance. It covers all seven activity types, ownership, forgery, expiry, revision, rollback, two submissions, duplicate recovery, editing, deletion, and guarded Undo.
- `npm run test:e2e` uses Microsoft Edge or Chromium, a simulated microphone, and isolated Auth and provider fixtures to exercise correction, spoken save, lost-response recovery, activity details, dashboard, pond, Reports, refresh and Undo. Existing tests cover demo separation.

## Hosted test record

The automated suites use isolated PostgreSQL or browser fixtures. Hosted acceptance requires the migration and matching Vault secret, a physical microphone, and two dedicated Auth accounts. Run the manual cases against that environment to verify real transcription, the persisted activity ID and cross-account isolation.
