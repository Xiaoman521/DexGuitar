# Run your own Studio

## Local development with test accounts

Use Node.js 22+, Python 3.12 and Java 21+. The emulator suite is locked to a demo project and loopback ports.

```sh
npm ci
npm run build
core/ops/setup.sh
npx --yes firebase-tools@15.39.0 emulators:start --project demo-dexguitar --only auth,firestore
```

From a second terminal, run the rule tests and open Studio.

```sh
node tests/firestore.mjs
core/.venv/bin/python tools/studio.py --emulators --port 8766 --open
```

For the in-browser Python planner, append `--browser-only`. The Google and GitHub buttons use the Auth Emulator's mock identities when emulation is enabled. Avoid real credentials in test mode.

## Browser backing tracks

The first build retrieves a versioned separation graph from the official Studio site and caches it in `.state/`. Subsequent builds check that file against the expected SHA-256 digest. Keep the `runtime/` directory in the deployed site, including its versioned audio runtime and model. Only starting a separation in the browser loads these files. Separation runs on the device. Saving a private lesson or adding a missing track triggers audio sync. The model is provided separately for non-commercial use.

Deploy the Firestore rules before the new Studio build. The browser stores the selected backing and guitar as two 96 kbit/s stereo Opus streams. The first playable private section holds both hashes and the shared sample count, encoder delay, byte length and grid. Each stream uses up to four 912,000-byte chunks under `backing` or `guitar`. The backing commits first so an interrupted guitar upload can resume independently. The account owner can read individual chunks. Listings fetch only the manifest. The audio transaction also updates `users/{uid}/limits/audio`. Deleting the lesson removes the chunks and releases their reservation atomically. Withdrawing a community post leaves the private tracks intact.

The original movie stays out of both transactions. Older lessons can import a matching Studio WAV or offline HTML. A matching video can also supply a missing guitar after local extraction. A failed upload leaves the lesson usable and offers retry. Run the emulator test with `--multi --backing --reload` or `--late-backing` to exercise fresh-session playback.

## Host your own project

1. In [Firebase](https://console.firebase.google.com/), register a web app and create the default Cloud Firestore database in Native mode. Check [plan limits](https://firebase.google.com/docs/firestore/quotas) before inviting others.
2. In **Authentication → Sign-in method**, enable email/password. To enable Google, set an OAuth support email. For GitHub, create a [GitHub OAuth App](https://github.com/settings/applications/new), use the callback URL shown by Firebase, and enter its client ID and secret in Firebase Authentication only. See the [official Firebase GitHub setup](https://firebase.google.com/docs/auth/web/github-auth).
3. For popup sign-in, confirm the intended hosting domain under **Authentication → Settings → Authorized domains**. The official project only authorizes its two Firebase hosting domains. The Mac app opens the system browser at the project’s Firebase auth domain. Deploy both mac-login.html and mac-login.js there. If you host a separate project, update the auth domain in desktop/macos/BrowserLogin.swift, studio/app.js and studio/mac-login.js together, and change the configuration URL in tools/studio.py. The standalone local Python host defaults to email/password. To try real OAuth in a separate development project, authorize `127.0.0.1` there and add `"localOAuth": true` to the local config. Prefer the emulators for routine tests.
4. Copy the public web configuration fields `apiKey`, `authDomain`, `projectId` and `appId` into `.state/firebase.json` for local Studio. Never place service account keys, passwords or OAuth client secrets in a client config. The default local launcher reads the official project configuration from Firebase Hosting if that file is absent.
5. Update the source link, support information and privacy notice for your instance. Review `firestore.rules` and run the isolation tests before deploying. The Firebase CLI command below replaces hosting files and rules in the selected project.

```sh
npm ci
npm run build
npx --yes firebase-tools@15.39.0 login
npx --yes firebase-tools@15.39.0 deploy --only firestore:rules,hosting --project YOUR_PROJECT_ID
```

Firebase Hosting provides `/__/firebase/init.json`. A separate static host needs the public config bundled with `DEXGUITAR_WEB_CONFIG=.state/firebase.json npm run build`. Serve the resulting `dist` directory over HTTPS with `.wasm` served as application/wasm and `.mjs` as JavaScript. Configure available auth providers on the target project before announcing a deployment.

### Updating a live site

Build with `npm run build` and deploy Hosting from the repository root. The Firebase predeploy hook stages `out/hosting` from `dist`. Each version gets a separate asset directory. The hook reads the live version catalog and retains replaced versions for eight days from replacement. Keep deployments serial. Rebuild the desired source through the same hook for rollbacks so ongoing sessions keep their resources.

When migrating an existing unversioned site for the first time, set `DG_LEGACY_DIR` to a copy of its last deployed `dist` for the deploy command. This preserves its original worker, runtime and player paths. Subsequent deployments recover retained assets from the previous output, verified local cache or the live site. Missing or mismatched assets stop the deployment. Check `/version.json` and the matching `/versions/<revision>/files.json` after deployment.

Studio checks for new versions on focus and once a minute while visible. It never refreshes a running page automatically. A reload within two hours in the same signed-in tab can restore a locally cached selection, tracks, task and unconfirmed lesson. An interrupted separation starts again. The local Skill must still be available for an unfinished transfer. Run the emulator handoff check below with `--reload` to cover reconnecting and confirming after two reloads.

## Local CPU service

Run `./Studio.command` from the repository root. The local Studio server binds to 127.0.0.1, checks the request host and origin, and verifies Firebase ID tokens with the project before invoking MuJoCo. Keep the CLI worker on its own loopback port. The optional private Cloud Run worker has a separate Google IAM access boundary. Never expose a development worker or emulator directly to the internet.

## Skill return and community storage

For selected videos deploy Studio together with Skill 1.0.1 or later. Keep the Skill installer and the portable package in sync. The video job uses `scripts/handoff.py` on the same computer. A fresh 128-bit job key appears in the local chat draft. It is temporary and must stay private. The draft excludes filenames, paths, account credentials and media. Sending the request starts `studio.py --connect JOB`. The Skill uses a numeric loopback address on a job-derived port in 17000–26999. Permit local network access in the browser. The tab contacts only the server for this job. AES-GCM authenticates requests and responses, binding each reply to its request, route and origin. Only authorized Studio origins can submit the original video in ordered 2 MiB chunks. The browser waits up to 30 minutes for a connection. The worker waits up to 3 minutes for a transfer to start and up to 10 minutes for it to finish.

The Skill reports actual stages with `--job JOB`. Only a final `--deliver` or `--combine` queues the lesson for the browser. The local worker removes the temporary source on completion, cancellation, terminal failure or timeout (up to two hours after receipt). The tab checks the packet and timing before offering to save it. Import the final .dglesson in the same dialog if automatic return fails. The selected backing is aligned by Studio and is excluded from this protocol. No original media goes to Firebase during generation. Test the complete browser path with the Auth and Firestore emulators, `tools/studio.py --browser-only --emulators` and `node tests/handoff.cjs synthetic.mp4`. Add `--multi` for two sections, `--backing` for automatic separation and offline export, or `--late-backing` to hold separation until after the player has opened.

For keywords and older result-only flows, deploy `return.html` alongside Studio. After the user opens or copies a request, the tab advertises a random channel name for up to 30 minutes. The final export with `--offer` listens for five seconds on `127.0.0.1:8769`. If exactly one matching tab announces itself from an allowed origin, the renderer opens that origin's return page in the default browser. Its URL fragment carries a fresh signing key, which the page removes and forwards over a same-origin BroadcastChannel. The fragment stays out of HTTP requests and chat drafts. The waiting tab sends a SHA-256 challenge and checks the response HMAC. Delivery expires after 30 seconds. The tab asks before saving the lesson. No Firebase token or original video is sent to the listener.

Use manual file import if multiple tabs are waiting, the default browser profile differs or local network access is blocked. The older explicit pairing option still accepts a single result for up to three minutes.

For your own domain, replace the allowed origins in `skills/dexguitar/scripts/connector.py` and the installer and policy links in `studio/index.html`. Repackage with `python3 tools/package_skill.py`. Use an explicit HTTPS origin and keep the listener on loopback. Custom sites can use file import without changing the listener.

| Data | Location | Access from Studio |
|---|---|---|
| Score and player parameters | `users/{uid}/lessons/{id}` | Owner |
| Optional research grant | `users/{uid}/grants/{id}` | Owner |
| Ownership, review state and return note | `owners/{id}` | Authors can read their own records and query their own UID in pages of up to 20 |
| Review permission | `reviewers/{uid}` | Verified account can read its own record. No client writes |
| Pending listing and optional cover | `submissions/{id}` | Reviewer or the author of that pending item. Only reviewers can list the queue |
| Search fields | `community/{id}` | Signed-in members |
| Performance and optional excerpt | `performances/{id}` and `clips/{id}` | Reviewer while pending, signed-in members once approved |

Deploy the rules before enabling **My account**. The `/#account` page reads the signed-in author's ownership records and fetches details for eight visible rows at a time. A returned submission uses the private lesson title because the review copy has been deleted. The account page verifies the state and listing timestamp in a transaction before withdrawing or unpublishing. Run `node tests/account.cjs` with Playwright, the local emulators and the browser-only Studio to check the author workflow.

### Set up owner review

1. Deploy the Firestore rules before accepting submissions. Sign into Studio with your verified owner account. Copy the account UID from Firebase Authentication.
2. In the project's Firestore console, create exactly one document at `reviewers/{uid}` for that UID with a boolean field `enabled` set to `true`. Use a trusted administrator account. Never put an admin key in Studio. To revoke permission, delete this one role document. Without a reviewer, submissions stay pending.
3. Sign back in, open **Community → Review submissions** or `/#review` and check the lesson, title, alias, tags, cover and any attached video. Choose **Approve and publish** or **Return for changes**. A decision is bound to the reviewed submission time. Authors can withdraw before the decision, read a private return note or remove an approved post.

Pending listings never enter the public index. The rules deny direct publishing by older clients. Upgrade the web assets and desktop app alongside the rules. Existing published entries remain accessible. Review uses the same stored lesson and video as playback. Rejection and withdrawal delete submitted media. They leave the private library intact. Rejected entries keep the decision and optional note until resubmission or deletion.

The app pages through 12 search records at a time and fetches video on demand. Search uses Firestore array membership for indexed terms, including title words, short Latin prefixes and CJK fragments. It does not rank results by similarity. The official deployment uses Firestore for short compressed clips. Storage, bandwidth and read quotas are shared across accounts. Monitor usage before opening a large community. See the account limits below. This release has no automated moderation or training job.

### Account quotas

The Firestore rules enforce 30 cloud saves and 5 community submissions per account per UTC day. Saving the sections of one song together counts once. A resubmission counts again. Removing data restores capacity and preserves the daily counters. A denied transaction stores none of its lesson sections. A browser running an older Studio build must export any unsaved lesson and open the latest Studio to save it.

Each account has a 64 MiB reservation budget for the private library, compressed stems and submitted copies together. Both stems count by compressed byte length and do not consume another daily save. New private sections reserve 128 KiB (payload up to 124 KiB), 512 KiB (up to 508 KiB), or 1 MiB for larger Unicode payloads. Sections in one save use the largest section's tier. A community submission reserves 2.5 MiB for its listing, performance and optional recording. Legacy private sections reserve 1 MiB, the Firestore document ceiling. The budget measures application reservations. Firestore indexes, operational metadata and reads have separate billing. Local production and offline export do not use the allowance.

For an existing project, run `python3 tools/backfill_quota.py --project YOUR_PROJECT_ID` with an authorized gcloud account. Add `--apply` to count existing records. Deploy matching Studio assets and rules together, then repeat the backfill and dry run to cover writes during rollout. The migration reads document IDs and ownership metadata and preserves daily counters. An account over the limit retains its lessons and can delete items before saving again.


### Private review email

Owners can run [the notifier](../tools/review-mail/Code.gs) in a standalone, private Google Apps Script. It runs without a browser or a running Mac. It never runs in Studio or on a contributor's device. The site and its rules require no mail credentials.

1. Sign into [Apps Script](https://script.google.com/) as the same verified Google account that owns your project and reviews submissions. Create a private standalone project. Do not share it with editors or deploy it as a web app.
2. Paste the source into `Code.gs`. For another deployment change `PROJECT` and verify `REVIEW` points to your own HTTPS Studio. Show the manifest in Project Settings and replace it with [appsscript.json](../tools/review-mail/appsscript.json).
3. Read the scopes before authorizing. The Firestore REST API's `datastore` scope permits writes even though the script only runs a projected read query. Only authorize code you control. MailApp sends to the account that installs the trigger. The code has no inbox-reading scope. Authorize only the reviewer account.
4. Run `installDexGuitar` once and confirm there is one clock trigger for `notifyDexGuitar`. Reinstalling preserves your cursor. Run `stopDexGuitar` to turn off delivery. Remove the script's access from your Google account if withdrawing authorization or changing owners.

Every five minutes the script checks the pending queue, requesting submission timestamps and document names only. One email covers up to 100 new pending entries and links to `/#review`. Previously pending entries are included on first use. Posts withdrawn or reviewed before the next check will not trigger an alert. Resubmissions count again. A successful send advances the cursor. Failed sends and exhausted quotas leave it unchanged for a later check. If sending succeeds but saving the cursor fails, the same batch can arrive twice. Review decisions always stay inside Studio.

At five-minute intervals an empty queue costs about 288 Firestore query reads per day. Check [Firestore pricing](https://firebase.google.com/docs/firestore/pricing), [Apps Script quotas](https://developers.google.com/apps-script/guides/services/quotas) and the Executions tab for failures. The current trigger is independent of Firebase Hosting deployment.
