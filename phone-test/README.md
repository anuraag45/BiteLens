# BiteLens Android diary · 3.0.0-test.3

This directory contains the Android WebView client and its Vercel API. Keep the existing private Blob store and hostname when upgrading. The previous test.2 APK can still call its original routes. Health Connect and scheduled reminders belong to the Expo prototype.

## Scan Meal

Use the centre camera tab. Fit the plate and a familiar object in good light. Choose a JPEG, PNG or WebP, or capture from the live camera. Preview the frame before sending it. If the image is blurred, unsupported or contains no food, try another image or log manually. Failed analysis supplies no fallback nutrition.

Review each dish. Serving units are starting estimates. A roti defaults to 35 g, katori 150 g, bowl 250 g, cup 240 g and spoon 5 g. Pieces use the estimated item weight when available. Change grams per unit for your utensil and food density. Edit ingredients to account for oil, ghee, gravy and water. The cooking method is a note. Changing the note alone never adds hidden fat. Editing ingredients resets the portion to their total weight. Add a missing dish or remove a wrong suggestion.

Camera estimates are uncertain. Confidence is a model judgement without statistical calibration. Indian thalis, Gujarati, Punjabi, South Indian, street and hostel meals are covered in the recognition instructions. The small evaluation does not establish accuracy for these groups. Always check the recipe and portion.

The 64 ingredient records in [usda.json](lib/usda.json) come from [USDA FoodData Central](https://fdc.nal.usda.gov/), [SR Legacy April 2018 CSV](https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_csv_2018-04.zip), public domain [CC0](https://creativecommons.org/publicdomain/zero/1.0/). Each row contains the FDC ID, source description and per-100 g energy, protein, carbohydrate, fat and fibre (nutrients 1008, 1003, 1005, 1004, 1079). Read the descriptions under ingredients for substitutions such as queso fresco for paneer and canola for oil. Each nutrient is the weighted recipe mean multiplied by served grams divided by 100. The separate manual food examples remain illustrative.

**Save to diary** stores one aggregate meal with a stable UUID, total weight and nutrient totals. Diary edits and repeats operate on that aggregate. Confirmed recipes are encrypted on this phone with Android Keystore under an account-specific key. Matching dish names offer explicit reuse. Clearing app data removes local recipes and unsynced entries. Sync first. Offline additions use the existing encrypted queue and **Sync now**. Analysis requires connectivity.

## Deploy the API

Use Node 24 and the existing Vercel phone project. Stage `api/`, `lib/`, `package.json`, `package-lock.json` and `vercel.json` together. Exclude the APK, client, tests and signing materials. Use a Linux install with optional native Sharp dependencies and allow at least 25 seconds for the function. Set server secrets only in project settings.

| Variable | Purpose |
| --- | --- |
| BLOB_READ_WRITE_TOKEN | Existing private account store. Changing stores hides previous accounts. |
| GEMINI_API_KEY | Sensitive production variable for Gemini Developer API on a free project. |
| GEMINI_RPM, GEMINI_RPD | Optional lower project caps. Defaults are 5 calls/minute and 20 calls/rolling day. |

Use a free project without linked billing. Keep this key out of local client files, bundles, Git, command arguments and logs. Use a secure environment or secret manager for tests. A new Vercel deployment is needed after changing its environment. The only provider is Google Gemini 3.5 Flash-Lite. Model availability and [actual project quotas](https://ai.google.dev/gemini-api/docs/rate-limits) can change. A model name cannot enforce billing tier. Google may use [free-tier submissions](https://ai.google.dev/gemini-api/docs/pricing) for product improvement. Use consented images without identifying details.

The app resizes to at most 896 px on the long edge. The API decodes and re-encodes a metadata-free JPEG at quality 76 and requests medium media resolution. BiteLens stores no photos. Budget reservations use conditional writes to private Blob shared across workers. Every upstream attempt counts, including one permitted retry on 502/503. A Gemini 429 sets a shared cooldown using retry guidance and returns Retry-After. The app offers manual entry without switching providers or inventing values.

POST `/api/v1/photo` with the existing bearer session, X-Diary-Owner header and a JSON image field containing base64 JPEG. Results contain status and dishes. The API checks ingredient IDs, weights and structure, then computes nutrients. Per-account conditional writes reserve up to three scans per rolling minute and twelve per rolling day. Provider errors consume reservations. Each reservation allows one extra request for HTTP 502/503 within an 18-second shared deadline. Output is limited to 3072 tokens. Monitor new account abuse separately. Logs contain model, outcome and duration. Check `/healthz` for storage configuration and run a signed-in scan to verify provider access.

## Verification

From the repository root run `npm ci`. In this directory run `npm ci` and `node --test tests/meal.test.js`. Then run `npm ci` and `node build.mjs` in client. Return to the root and run `python phone-test/ui_test.py` with Playwright and Chromium. Browser tests use simulated media, storage and API replies. The server suite exercises both provider protocols with test fixtures and conditional storage in memory.

For a live evaluation run `node tests/benchmark.mjs /path/to/labels.json` here. This sends the labelled JPEGs directly to Gemini and uses project quota outside the diary ledger. Keep consented photos and labels outside the repository. This is an example manifest format, with illustrative weights.

```json
[
  {"file":"thali.jpg","status":"ok","dishes":[{"names":["roti","chapati"],"grams":70},{"names":["dal","dal tadka"],"grams":140}]},
  {"file":"desk.jpg","status":"nonfood"},
  {"file":"blur.jpg","status":"blur"}
]
```

Use weighed portions, optional independently calculated total `kcal`, regional aliases and multiple lighting conditions. Report failures separately. The script measures status accuracy, one-to-one dish precision and recall, matched portion and meal absolute errors, median and p95 latency and average tokens. The direct evaluation script uses exact aliases. See [the real-photo evaluation](tests/RESULTS.md) for separate checks of visible components, timeouts and limits.

## Build and sign

From the top-level repository run npm ci, then cd phone-test/client, npm ci and node build.mjs. This compiles phone-test/client/Phone.tsx with shared mobile data and API modules. Android compilation uses JDK 21, Android SDK platform 35, Android build tools 35.0.0, Bash and zip.

Run bash phone-test/android/build.sh from the repository root with ANDROID_HOME, KEYSTORE (absolute path), STOREPASS and OUTPUT (absolute APK filename) set in your private environment. The key alias is bitelens-test. Signing secrets are excluded from the archive. An APK signed with a different key requires removing this test app before reinstalling. Sync pending meals before removing the app.

BiteLens Preview installs alongside test.2. Sign in again to access synced records. Pending entries stay in the previous app, so sync them there before uninstalling it.

Verify the installed certificate before distribution. The previous test.2 APK uses com.bitelens.phonetest, version code 30002 and SHA-256 certificate fingerprint 7f87b31dba9477dc1a725a5b34279a9e36ef48f1907c4fd75d2b03f0f5095f9b. Test.3 uses com.bitelens.preview, version code 30003 and SHA-256 certificate fingerprint a02dec281abb0f812c33493dde033c653b9531d2231a275b23708f13c39fb80a. Never substitute the debug key. Test upgrades, camera permission denial, gallery URI access, offline replay and account switching on Android 8 or newer with a current WebView.

## Barcode scanner

Android runs a separate camera activity with focus and light controls. ZXing Core 3.5.3 decodes frames on the device. A typed or scanned code is validated, then matched against the account’s saved labels and included examples. Unknown codes go to [Open Food Facts](https://world.openfoodfacts.org/) for lookup. Product data is contributed by the community under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). Always check the package. Unknown and incomplete products support manual entry. Logging a scanned food saves its label to encrypted device storage for this account. Clearing app storage removes these local matches.

The build script checks the dependency digest. ZXING may point to a local copy of the JAR. To run the decoder tests from phone-test/android, use the following commands with ZXING set to the full JAR path.

```sh
mkdir -p /tmp/reader-test
javac -cp "$ZXING" -d /tmp/reader-test BarcodeReader.java ReaderTest.java
java -cp /tmp/reader-test:"$ZXING" com.bitelens.phonetest.ReaderTest
```

## Deployment source

The bitelens-phone-test project deploys this directory from the master branch. Verify the API using /healthz. The parent website deploys separately from the same repository.
