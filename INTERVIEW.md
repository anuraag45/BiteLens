# BiteLens interview practice

1. Which client talks to which backend when a meal is saved?

   Read `js/diary.js`, `vite.config.js`, `vercel.json`, `api/session.js`, `mobile/src/api/diary.ts`.

2. How can the APK differ from this checkout?

   Read `phone-test/android/AndroidManifest.xml`, `phone-test/client/Phone.tsx`, `phone-test/client/build.mjs`.

3. What does the photo quota count on a provider failure?

   Read `phone-test/lib/photo.js`, `phone-test/tests/meal.test.js`.

4. Which concurrent diary edits are rejected?

   Read `phone-test/api/diary.js`, `phone-test/tests/meal.test.js`, `backend/cmd/api/diary_test.go`.

5. Which behaviors must stay consistent before consolidating storage?

   Read `tests/production_smoke.py`, `mobile/diary.test.cjs`, `phone-test/api/diary.js`.
