# BiteLens

Scan a packaged food label, look up additives and log a portion in a food diary.

**[Try the scanner](https://bitelenss.vercel.app/scan)** · [Search additives](https://bitelenss.vercel.app/additives) · [Download Android test.3](https://bitelenss.vercel.app/downloads/bitelens.apk) · [CI results](https://github.com/anuraag45/BiteLens/actions/workflows/verify.yml)

<p>
  <img src="docs/screenshots/barcode.png" width="31%" alt="Sample barcode result showing how each ingredient affects the score">
  <img src="docs/screenshots/additives.png" width="31%" alt="Looking up INS 330 in the additive directory">
  <img src="docs/screenshots/diary.png" width="31%" alt="Food diary with one sample portion and daily totals">
</p>

Try **Barcode** with `8901491101837`. Open the score breakdown and look up **330** in the additive directory. Both steps work without an account. The screenshots show the mobile website with sample data and a simulated diary account. Scores are experimental.

## Team and contributions

BiteLens began as a [four-person project at Indus University](about.html). Anuraag Sharma ([@anuraag45](https://github.com/anuraag45)) submitted these merged changes:

- [Scoring and regression tests, PR #1](https://github.com/anuraag45/BiteLens/pull/1) — required complete scoring inputs and fixed the parser so “120 days” no longer counts as INS 120.
- [Account controls, PR #5](https://github.com/anuraag45/BiteLens/pull/5) — added account export and deletion and limited which error codes reach clients.

## Android builds

BiteLens Preview installs alongside test.2. Sign in again to access synced records. Pending entries stay in the previous app, so sync them there before uninstalling it.

| Version | Availability |
| --- | --- |
| 3.0.0-test.2 | [Previous build and source](https://github.com/anuraag45/BiteLens/tree/49da2728cb7eaa7da18157426b41dd8a8412eeed). Supports barcode and manual entry. |
| 3.0.0-test.3 | [Signed APK](public/downloads/bitelens.apk) · [Build guide](phone-test/README.md). Photo analysis requires a configured server. Physical device testing is pending. |

Use sample data. Account recovery is unavailable. There are no verified active-user or retention figures.

## Development

Run `npm ci` and `npm run dev` with Node 24 for the web scanner. The local diary also needs the Go API. See the [setup and architecture guide](DEVELOPMENT.md), [browser and API checks](.github/workflows/verify.yml) and [photo evaluation](phone-test/tests/RESULTS.md).
