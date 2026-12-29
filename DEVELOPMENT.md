# BiteLens development guide

The Android diary uses a WebView. [Phone.tsx](phone-test/client/Phone.tsx) is the checkout source for the next build. Its authenticated [Node API](phone-test/api/diary.js) stores private account records in Vercel Blob. The web companion reaches this service through `api/session.js`. The Expo and Go projects are separate prototypes.

## Which client calls which backend?

| Client or artifact | Data path | Scope |
|---|---|---|
| Repository APK | Android WebView → Node diary service → private Blob records | Diary, barcode, manual meals, recipes, targets and tracking. The embedded bundle predates Scan Meal. |
| WebView checkout | [Client build](phone-test/client/build.mjs) → [Node routes](phone-test/api/diary.js) | Adds [photo review](phone-test/client/MealScan.jsx) with server-side provider calls. Requires a compatible API. |
| Browser on Vercel | [Diary](js/diary.js) → [rewrite](vercel.json) → [session proxy](api/session.js) → Node | Proxy allows specific authentication, account, diary and tracker routes. Package OCR and barcode tools run through the browser code. No meal-photo route in this proxy. |
| Browser via Vite | Same browser code → [local proxy](vite.config.js) → Go | Local API and local data. Running Vite does not test the Vercel proxy. |
| Expo prototype | [Mobile API client](mobile/src/api/diary.ts) → configured API URL, Go in the setup below | Separate runtime with native integrations. Its reminders, Health Connect and pending additions are outside the WebView APK. |

**Consolidation proposal.** Use the WebView and Node diary as the reference for the shipped flow. Specify the diary, authentication and export contract, run both backends against the same fixtures and verify migration and rollback on disposable accounts before considering a cutover. The prototypes remain separate.

## Android diary

The APK checked into `public/downloads/bitelens.apk` is 3.0.0-test.2. It supports barcode lookup, manual meals, recipes, targets, check-ins and trends. It lacks meal photos. Use sample data while testing. There is no account recovery.

This checkout targets **3.0.0-test.3**. It adds **Scan Meal** in the bottom bar. Choose a photo or capture a plate, review it and tap **Analyse meal**. Correct each portion and check the ingredient weights, especially oils, ghee, gravy and shared sides. Confirm uncertain dishes before saving. One combined entry appears on the selected diary date. Barcode lookup remains on **Diary → Barcode** and manual entry on **Add → Manual**.

The photo workflow needs the updated API and a Gemini free-tier project. See the [real-photo evaluation](phone-test/tests/RESULTS.md). Physical Android behaviour and nutrient accuracy still need verification. See the [Android build, deployment, privacy and testing guide](phone-test/README.md). Neither the APK in downloads nor the hosted API updates automatically from a local build.

## Expo and Go development

The remaining instructions apply to the separate development targets. The Ollama settings below have no effect on the distributed Android app.

## Try a meal

1. Create an account with an email address and a password of at least 12 characters and at most 72 UTF-8 bytes.
2. Tap **Scan**, enter `8901491101837` and select **Find product**. The bundled example has 558 kcal per 100 g.
3. Change the portion to 25 g. Confirm the label and meal category. The preview should read **139.5 kcal**.
4. Save, then try **Repeat** or **Edit**. Changing the entry replaces it. Repeating creates another meal.
5. Open **Trends** for the last seven days. Select **More** to set energy and protein targets, schedule a reminder or open the earlier label tools.

## Expo and browser features

| Workflow | Expo with Go | Browser (API depends on hosting) |
| --- | --- | --- |
| Diary | Register, sign in, navigate dates, add, edit, remove and repeat meals | Same core account and diary operations |
| Package labels | Camera or typed barcode against the bundled catalog | Camera, typed code, local catalog, Open Food Facts fallback, label OCR and comparison |
| Food search | 28 editable examples including thepla, khaman, rajma and poha | Same list with suggestions while typing |
| Recipes | Combine ingredients, specify final cooked weight and save, edit or delete | Search saved recipes and log a portion |
| Meal photos | Camera or gallery, optional model and manual review | Package text OCR only |
| Tracking | Daily energy, macros, targets, weekly energy bars, weight history, water and steps | Daily totals, saved targets and seven-day energy bars |
| Device features | Daily reminder, Android Health Connect step import and encrypted pending additions | Browser-local scan history and legacy calculators |

### How values are calculated

Each diary entry stores the values from its original label plus the weight those values describe. The calculation is `label amount × grams eaten / label grams`. A missing macro stays unknown. A dash in a daily macro total means at least one entry lacks that value.

Recipes sum the contributions from each ingredient and divide by the final cooked weight. Weigh the batch after cooking and include oil. Saved diary entries keep their own values when the recipe changes. The bundled foods are illustrative estimates. Brand, cooking method and portion size can change the result. Review package values and photo suggestions before saving. Processing scores are experimental and cannot establish allergy safety.

## Local setup on Windows

Install Node 24, Go 1.25 and Git. For native Android development install JDK 17 and Android Studio with an SDK and emulator. Run the commands from the extracted project root in separate PowerShell terminals.

### 1. Start the API

```powershell
Set-Location backend
$env:JWT_SECRET = node -p "require('crypto').randomBytes(48).toString('hex')"
$env:DATABASE_URL = "diary-local.db"
go run ./cmd/api
```

A new signing secret ends previous sessions. Keep one stable secret outside source control for ongoing use. Local SQLite is for development. PostgreSQL connection failures stop startup. Check the database connection with `Invoke-RestMethod http://127.0.0.1:8080/readyz`.

### 2. Run Expo on Android

```powershell
Set-Location mobile
npm ci
$env:EXPO_PUBLIC_API_URL = "http://10.0.2.2:8080"
npx expo run:android
```

The address above is the Android emulator route to your development computer. A real phone needs a reachable HTTPS API origin, without a trailing `/api/v1`. A debug build may require HTTPS depending on device network policy. Release builds require HTTPS. Rebuild after changing native plugins. Use a development build for Health Connect. Expo Go lacks that native module.

The Android configuration sets minimum SDK 26. Step import requires a compatible Health Connect installation, user permission and a connected source of step records. Import reads the selected day once. The user reviews the count before saving it. No direct smartwatch pairing or continuous background sync is included. Reminders use device time and require notification permission.

### 3. Run the optional web companion

```powershell
npm ci
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Open [the diary](http://127.0.0.1:5173/diary.html) or [the scanner](http://127.0.0.1:5173/scan.html). Vite forwards `/api` to port 8080. Camera access requires a secure context or localhost. A production web host must forward `/api/` to the Go service on the same origin. The static Vite build alone cannot provide account sync.

### 4. Optional meal recognition

Configure the following **on the API server** before startup. Supply an actual installed multimodal model and an Ollama-compatible generate endpoint.

```powershell
$env:VISION_URL = "http://127.0.0.1:11434/api/generate"
$env:VISION_MODEL = "your-installed-vision-model"
```

The phone requests confirmation before uploading a resized JPEG. The API forwards it to the configured endpoint with a 20-second timeout. The model returns food names and estimated grams. Select a suggestion to review it. Unmatched names require manual nutrient entry. The API stores no photo in its database. Review the model provider's data handling separately. Without configuration the endpoint returns 503 and manual logging remains available. Only a mock model response was tested here.

## Accounts, privacy and offline behavior

- The API uses bcrypt and 24-hour signed sessions. Successful server logout revokes that session. After offline sign-out the remote token can remain valid until expiry. Existing tokens from the previous build require a fresh login.
- The mobile app stores session data and up to 30 pending new meals in Expo SecureStore. New meals sync in order on refresh, reopening the diary after app resume or a subsequent save. Pull down to retry. Local pending entries remain associated with the same account after sign-out. Uninstalling the app risks losing unsynced meals.
- Previously loaded meals can remain visible in memory while offline. History retrieval, edits, deletions, recipe changes and settings require a connection. No background sync daemon is included.
- The web uses an HttpOnly session cookie. API requests bypass the service worker. Legacy scan history, favourites and calculator preferences are device-local and may be visible to others who share the device. Sign out and clear device history when sharing a phone.
- The server derives ownership from the authenticated session. The diary and tracker also require the matching `X-Diary-Owner` header to catch stale account views. Retrying a meal PUT with the same UUID updates one row. Concurrent edits use the last successful write.

## API and operations

| Route | Use |
| --- | --- |
| `GET /healthz`, `GET /readyz` | Process health and database readiness |
| `POST /api/v1/auth/register`, `/login`, `/logout` | Account and session lifecycle |
| `GET /api/v1/auth/me` | Current profile |
| `GET /api/v1/diary?day=YYYY-MM-DD` | Diary for a local calendar date. Add `&recent=1` for the last 30 meals |
| `PUT` or `DELETE /api/v1/diary/{uuid}` | Save or remove a meal |
| `GET /api/v1/tracker?end=YYYY-MM-DD` | Seven days of totals, check-ins, targets and recipes |
| `PUT` or `DELETE /api/v1/tracker/{key}` | Use `goals`, a date or a recipe UUID |
| `POST /api/v1/photo` | Reviewable candidates from a base64 JPEG |

### Staging with Docker Compose

Create an ignored root `.env` containing independent random hexadecimal `POSTGRES_PASSWORD` and `JWT_SECRET` values and an exact HTTPS `ALLOWED_ORIGINS` value. Generate each secret independently with the Node command above. Never place secrets in Expo public variables. Set `TRUSTED_PROXIES` only to the addresses of controlled reverse proxies that overwrite forwarded client headers.

```sh
docker compose config --quiet
docker compose up --build -d
docker compose ps
curl --fail http://127.0.0.1:8080/readyz
sh ops/backup.sh
# Substitute the file printed by backup.sh
sh ops/restore-check.sh backups/bitelens-YYYYMMDDTHHMMSSZ.dump
```

Compose starts PostgreSQL 17 on a private network, runs a separate GORM migration task, then starts the unprivileged API on loopback. The supplied database URL disables TLS inside that local network. Use verified TLS for external database connections. Run the shell scripts from Linux or WSL. The restore check creates and drops a separate verification database. Store encrypted backups off-host and monitor retention and recovery time.

The API limits request size, sets HTTP timeouts, caps the database pool and logs route, status and elapsed time. Rate limits are local to each API process. Collect these logs centrally and alert on readiness failures, high latency and increases in 5xx responses.

## Verification

```powershell
npm test
npm run build
Set-Location mobile
npm run typecheck
node --test food.test.mjs
npx expo export --platform android
Set-Location ../backend
go test ./...
go test -race ./...
```

The Go race detector needs a compatible C toolchain. For integration tests use a disposable database and running API. These tests create accounts. The browser test also needs Vite, Python Playwright and Chromium.

```powershell
# From the project root
$env:TEST_API = "http://127.0.0.1:8080"
python tests/production_smoke.py
node --test mobile/diary.test.cjs
python -m pip install playwright==1.66.1
python -m playwright install chromium
python tests/diary_e2e.py
# After npm run build and the client build in phone-test/README.md
python tests/website.py
python phone-test/ui_test.py
```

The PostgreSQL smoke test exercises 32 concurrent retries, account isolation, recipe storage, check-ins, validation and token revocation. The React component test uses the real API and substitutes device storage, camera and other native services. The web test exercises the scanner at 390 px. The CI definition lives in `.github/workflows/verify.yml`.

## Before a public release

- Build and sign a fresh APK or AAB. Test on physical Android devices, including small screens, large fonts, denied permissions, camera rotation, notification delivery, secure storage persistence, Health Connect and the permission rationale screen.
- Validate the actual photo model and food dataset. Review privacy disclosures, account deletion and export, age handling and any parental-consent flow. Implement email verification and account recovery before onboarding public users. Google sign-in remains disabled.
- Run the Docker stack, backup and restore rehearsal, sustained load tests and deployment rollback in staging. Review migrations against a production-sized copy and add versioned rollback procedures. Validate proxy settings, distributed throttling, monitoring and alert delivery.
- A JavaScript export and Android prebuild do not establish that a signed application works on hardware. No production deployment or store submission is included.
