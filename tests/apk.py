"""Check download metadata and the APK's embedded WebView against the CI build."""
import sys
from hashlib import sha256
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile

apk = Path("public/downloads/bitelens.apk")
page = Path("download.html").read_text(encoding="utf8")
manifest = ElementTree.parse("phone-test/android/AndroidManifest.xml").getroot()
version = manifest.attrib["{http://schemas.android.com/apk/res/android}versionName"]
if len(sys.argv) > 1:
    package = Path(sys.argv[1]).read_text(encoding="utf8").splitlines()[0]
    assert f"versionName='{version}'" in package, package
    assert f"name='{manifest.attrib['package']}'" in package, package
assert version in page, "Download page version differs from the manifest"
assert sha256(apk.read_bytes()).hexdigest() in page, "Stale APK checksum"
assert f"{apk.stat().st_size:,} bytes" in page, "Stale APK size"
with ZipFile(apk) as archive:
    for asset in Path("phone-test/client/assets").iterdir():
        if asset.is_file():
            embedded = archive.read("assets/" + asset.name)
            assert embedded.replace(b"\r\n", b"\n") == asset.read_bytes().replace(b"\r\n", b"\n"), asset
print("Verified download metadata and WebView assets for", version)
