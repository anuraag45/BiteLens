#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
: "${KEYSTORE:?set KEYSTORE}" "${STOREPASS:?set STOREPASS}" "${ANDROID_HOME:?set ANDROID_HOME}"
export PATH=$ANDROID_HOME/build-tools/35.0.0:$PATH
SDK=$ANDROID_HOME/platforms/android-35/android.jar
B=$(mktemp -d)
mkdir -p "$B/classes"
ZXING=${ZXING:-$B/core.jar}
if [ ! -f "$ZXING" ]; then curl -fsSL https://repo.maven.apache.org/maven2/com/google/zxing/core/3.5.3/core-3.5.3.jar -o "$ZXING"; fi
echo "8d8064c1636fdaef7189dd9055c7d59950a8940a12f2293956446ec3c109fd82  $ZXING" | sha256sum -c -
aapt2 compile --dir res -o "$B/res.zip"
aapt2 link -o "$B/unsigned.apk" -I "$SDK" --manifest AndroidManifest.xml -A ../client/assets "$B/res.zip"
javac --release 8 -cp "$SDK:$ZXING" -d "$B/classes" DiaryActivity.java ScanActivity.java BarcodeReader.java
jar cf "$B/code.jar" -C "$B/classes" .
d8 --lib "$SDK" --min-api 26 --output "$B" "$B/code.jar" "$ZXING"
(cd "$B";zip -q unsigned.apk classes.dex)
zipalign -f 4 "$B/unsigned.apk" "$B/aligned.apk"
apksigner sign --ks "$KEYSTORE" --ks-key-alias bitelens-test --ks-pass env:STOREPASS --out "$B/BiteLens-Test.apk" "$B/aligned.apk"
apksigner verify --verbose --print-certs "$B/BiteLens-Test.apk"
cp "$B/BiteLens-Test.apk" "${OUTPUT:-BiteLens-Test.apk}"
