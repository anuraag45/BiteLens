# BiteLens

A Vite label inspection prototype. With Node 24 run `npm ci`, `npm test`, `npm run build`, then `npm run dev`. Open /scan.html on localhost. Try manual barcode entry, camera scanning or a label image. Compare records in /compare.html.

The browser runs Tesseract.js and html5-qrcode. Camera access needs permission and a secure context. OCR assets may need network access. Barcode queries check a bundled catalog before contacting Open Food Facts without a key. Tests mock lookup failures. If the service fails or a label is incomplete, check the package directly.

Scores are experimental heuristics. Missing nutrient values can affect estimates. No clinical validation, allergy clearance or regulatory endorsement is implied.

Use the local scanner for OCR and barcode testing. The older hosted scanner demonstration can display preset analysis after camera capture. Its results should not be used to verify OCR, and the hosted /scan route is currently unavailable.
