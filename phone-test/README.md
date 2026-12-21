# BiteLens phone test 3.0.0-test.2

This is the source for BiteLens-Test-3.0.2.apk. It runs the mobile diary components in an Android WebView. The main Expo project and Go API in the parent directory are separate. This test uses a dedicated Node API on Vercel and a private Vercel Blob store. Use sample data only. No account recovery or production data guarantees are provided. Meals, recipes, goals and check-ins are stored remotely until removed. This build does not implement native Health Connect, meal reminders or AI meal photos.

The public API health page is https://bitelens-phone-test.vercel.app/healthz. The application files load from the APK. The WebView uses the test API. Android handles a separate numeric product lookup using Open Food Facts. The local session and pending meal additions use Android Keystore. The package is com.bitelens.phonetest, separate from com.bitelens.app. The APK requires Android 8 or newer and a current Android System WebView.

## Rebuild

From the top-level repository run npm ci, then cd phone-test/client, npm ci and node build.mjs. This compiles phone-test/client/Phone.tsx with shared mobile data and API modules. Android compilation uses JDK 21, Android SDK platform 35, Android build tools 35.0.0, Bash and zip.

Run bash phone-test/android/build.sh from the repository root with ANDROID_HOME, KEYSTORE (absolute path), STOREPASS and OUTPUT (absolute APK filename) set in your private environment. The key alias is bitelens-test. Signing secrets are excluded from the archive. An APK signed with a different key requires removing this test app before reinstalling. Sync pending meals before removing the app.

To deploy the test API separately use only phone-test/api, phone-test/package.json and phone-test/vercel.json. Use a private Blob store connected to that project. Keep BLOB_READ_WRITE_TOKEN server-side. Update the hostname in DiaryActivity.java and client/build.mjs together when using a different deployment.

The production README refers to the main Expo and Go sources. The test APK does not run the PostgreSQL service or the older APK in public/downloads.

## Scanner update

Install over the previous BiteLens Test build. Both have the same package and certificate. Android runs a separate camera activity with focus and light controls. ZXing Core 3.5.3 decodes frames on the device. A typed or scanned code is validated, then matched against the account’s saved labels and included examples. Unknown codes go to [Open Food Facts](https://world.openfoodfacts.org/) for lookup. Product data is contributed by the community under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). Always check the package. Unknown and incomplete products support manual entry. Logging a scanned food saves its label to encrypted device storage for this account. Clearing app storage removes these local matches.

The build script checks the dependency digest. ZXING may point to a local copy of the JAR. To run the decoder tests from phone-test/android, use the following commands with ZXING set to the full JAR path.

```sh
mkdir -p /tmp/reader-test
javac -cp "$ZXING" -d /tmp/reader-test BarcodeReader.java ReaderTest.java
java -cp /tmp/reader-test:"$ZXING" com.bitelens.phonetest.ReaderTest
```

Run python phone-test/ui_test.py from the repository root after building the client, with Python Playwright and Chromium. This test uses simulated permissions, API responses and storage. The Java decoder test uses generated barcode frames. Neither test exercises a physical camera.
