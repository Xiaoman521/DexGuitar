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

## Host your own project

1. In [Firebase](https://console.firebase.google.com/), register a web app and create the default Cloud Firestore database in Native mode. Check [plan limits](https://firebase.google.com/docs/firestore/quotas) before inviting others.
2. In **Authentication → Sign-in method**, enable email/password. To enable Google, set an OAuth support email. For GitHub, create a [GitHub OAuth App](https://github.com/settings/applications/new), use the callback URL shown by Firebase, and enter its client ID and secret in Firebase Authentication only. See the [official Firebase GitHub setup](https://firebase.google.com/docs/auth/web/github-auth).
3. For popup sign-in, confirm the intended hosting domain under **Authentication → Settings → Authorized domains**. The official project only authorizes its two Firebase hosting domains. Use email/password for local CPU sessions. To try real OAuth in a separate development project, authorize `127.0.0.1` there and add `"localOAuth": true` to the local config. Prefer the emulators for routine tests.
4. Copy the public web configuration fields `apiKey`, `authDomain`, `projectId` and `appId` into `.state/firebase.json` for local Studio. Never place service account keys, passwords or OAuth client secrets in a client config. The default local launcher reads the official project configuration from Firebase Hosting if that file is absent.
5. Update the source link, support information and privacy notice for your instance. Review `firestore.rules` and run the isolation tests before deploying. The Firebase CLI command below replaces hosting files and rules in the selected project.

```sh
npm ci
npm run build
npx --yes firebase-tools@15.39.0 login
npx --yes firebase-tools@15.39.0 deploy --only firestore:rules,hosting --project YOUR_PROJECT_ID
```

Firebase Hosting provides `/__/firebase/init.json`. A separate static host needs the public config bundled with `DEXGUITAR_WEB_CONFIG=.state/firebase.json npm run build`. Serve the resulting `dist` directory over HTTPS with `.wasm` served as application/wasm and `.mjs` as JavaScript. Configure available auth providers on the target project before announcing a deployment.

## Local CPU service

Run `./Studio.command` from the repository root. The local Studio server binds to 127.0.0.1, checks the request host and origin, and verifies Firebase ID tokens with the project before invoking MuJoCo. Keep the CLI worker on its own loopback port. The optional private Cloud Run worker has a separate Google IAM access boundary. Never expose a development worker or emulator directly to the internet.
