#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
if [[ "$(uname -m)" != arm64 ]]; then echo 'Build on Apple Silicon.'; exit 1; fi

test_mode=0
adhoc_mode=0
notarize_mode=0
for arg in "$@"; do
  case "$arg" in
    --test) test_mode=1; adhoc_mode=1 ;;
    --adhoc) adhoc_mode=1 ;;
    --notarize) notarize_mode=1 ;;
    *) echo "Unknown option: $arg" >&2; exit 2 ;;
  esac
done

if [ ! -f out/Runtime-arm64-mlx.tar.gz ]; then desktop/macos/runtime.sh; fi
npm run build
stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT

version="$(node -p 'require("./package.json").version')"
build_number="$(node -p 'const [a=0,b=0,c=0]=require("./package.json").version.split(".").map(Number); a*10000+b*100+c')"
name=DexGuitar
options=()
if [ "$test_mode" -eq 1 ]; then name=DexGuitarTest; options=(-D STUDIO_TEST); fi

sign_identity="${DG_SIGN_IDENTITY:-}"
if [ "$adhoc_mode" -eq 0 ] && [ -z "$sign_identity" ]; then
  matches="$(security find-identity -v -p codesigning 2>/dev/null | sed -n 's/.*"\(Developer ID Application: [^"]*\)".*/\1/p' || true)"
  count="$(printf '%s\n' "$matches" | sed '/^$/d' | wc -l | tr -d ' ')"
  if [ "$count" -eq 1 ]; then
    sign_identity="$matches"
  elif [ "$count" -gt 1 ]; then
    echo "Multiple Developer ID Application certificates found. Set DG_SIGN_IDENTITY explicitly:" >&2
    printf '  %s\n' "$matches" >&2
    exit 1
  fi
fi

if [ "$notarize_mode" -eq 1 ] && [ -z "$sign_identity" ]; then
  echo "Notarization requires a Developer ID Application certificate in Keychain (or DG_SIGN_IDENTITY)." >&2
  exit 1
fi

notary_profile="${DG_NOTARY_PROFILE:-}"
if [ "$notarize_mode" -eq 1 ] && [ -z "$notary_profile" ]; then
  notary_profile="dexguitar-notary"
fi

bundle="$stage/install/$name.app"
app="$bundle/Contents"
res="$app/Resources"
entitlements="desktop/macos/entitlements.plist"
mkdir -p "$app/MacOS" "$res/"{tools,core/engine,out} "$stage/Main.iconset"
swiftc -O -target arm64-apple-macosx14.0 ${options[@]+"${options[@]}"} desktop/macos/Studio.swift desktop/macos/Updates.swift desktop/macos/BrowserLogin.swift -o "$app/MacOS/$name"
swiftc -O -suppress-warnings -target arm64-apple-macosx14.0 desktop/macos/Inspect.swift -o "$res/out/inspect"
swift desktop/macos/Icon.swift "$stage/Main.iconset"
iconutil -c icns "$stage/Main.iconset" -o "$res/DexGuitar.icns"
tar -C "$res" -xzf out/Runtime-arm64-mlx.tar.gz
cp -R dist "$res/"
cp LICENSE THIRD_PARTY.md PRIVACY.md "$res/"
cp core/practice.json core/{service,lesson,planner,inspection,backing}.py "$res/core/"
cp core/engine/{fit,model,bake,replay_data,right_hand}.py "$res/core/engine/"
cp -R core/engine/shadow_hand "$res/core/engine/"
cp tools/{studio,astra}.py "$res/tools/"
rm -f "$res/dist/config.json"
find "$res" -name .DS_Store -delete
cat > "$app/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>$name</string>
<key>CFBundleIdentifier</key><string>com.dexguitar.$name</string>
<key>CFBundleName</key><string>$name</string>
<key>CFBundleDisplayName</key><string>$name</string>
<key>CFBundleIconFile</key><string>DexGuitar.icns</string>
<key>CFBundleVersion</key><string>$build_number</string>
<key>CFBundleShortVersionString</key><string>$version</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>LSMinimumSystemVersion</key><string>14.0</string>
<key>NSHighResolutionCapable</key><true/>
<key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict></plist>
EOF
plutil -lint "$app/Info.plist"

if [ -n "$sign_identity" ]; then
  echo "Signing with: $sign_identity"
  # Sign all embedded Mach-O libraries and helper executables inside-out with Hardened Runtime.
  python3 - "$res" <<'PY' | while IFS= read -r -d '' bin; do
import os, sys
from pathlib import Path
MAGICS = {b"\xcf\xfa\xed\xfe", b"\xfe\xed\xfa\xcf", b"\xce\xfa\xed\xfe", b"\xfe\xed\xfa\xce", b"\xca\xfe\xba\xbe", b"\xbe\xba\xfe\xca"}
root = Path(sys.argv[1])
bins = []
for dirpath, _, filenames in os.walk(root):
    for fn in filenames:
        p = Path(dirpath) / fn
        if p.is_symlink() or not p.is_file():
            continue
        try:
            with p.open("rb") as f:
                head = f.read(4)
        except OSError:
            continue
        if head in MAGICS:
            bins.append(p)
# Sign libraries before executables so nested dependencies are already sealed.
bins.sort(key=lambda p: (0 if p.suffix in (".dylib", ".so") else 1, str(p)))
for p in bins:
    sys.stdout.buffer.write(str(p).encode("utf-8") + b"\0")
PY
    chmod u+w "$bin"
    if [[ "$bin" == */Python/bin/python* ]]; then
      codesign --force --options runtime --timestamp --entitlements "$entitlements" --sign "$sign_identity" "$bin"
    else
      codesign --force --options runtime --timestamp --sign "$sign_identity" "$bin"
    fi
  done
  codesign --force --options runtime --timestamp --entitlements "$entitlements" --sign "$sign_identity" "$bundle"
  codesign --verify --deep --strict --verbose=2 "$bundle"
else
  echo "No Developer ID Application certificate found; using ad-hoc signature."
  codesign --force --sign - --timestamp=none "$bundle"
  codesign --verify --strict "$bundle"
fi

if [ "$name" = DexGuitar ]; then
  ln -s /Applications "$stage/install/Applications"
  hdiutil create -quiet -ov -fs HFS+ -format UDZO -volname DexGuitar -srcfolder "$stage/install" out/DexGuitar-macOS-arm64.dmg
  hdiutil verify out/DexGuitar-macOS-arm64.dmg | tail -1
  if [ -n "$sign_identity" ]; then
    codesign --force --timestamp --sign "$sign_identity" out/DexGuitar-macOS-arm64.dmg
    codesign --verify --verbose=2 out/DexGuitar-macOS-arm64.dmg
  fi
fi

rm -rf "out/$name.app"
mv "$bundle" "out/$name.app"

if [ "$name" = DexGuitar ] && [ -n "$sign_identity" ] && [ -n "$notary_profile" ]; then
  echo "Submitting out/DexGuitar-macOS-arm64.dmg for Apple notarization (profile: $notary_profile)..."
  xcrun notarytool submit out/DexGuitar-macOS-arm64.dmg --keychain-profile "$notary_profile" --wait
  xcrun stapler staple out/DexGuitar-macOS-arm64.dmg
  xcrun stapler validate out/DexGuitar-macOS-arm64.dmg
  xcrun stapler staple "out/$name.app"
  xcrun stapler validate "out/$name.app"
  spctl --assess --type open --context context:primary-signature --verbose=2 out/DexGuitar-macOS-arm64.dmg
  spctl --assess --type execute --verbose=2 "out/$name.app"
fi

echo "Built out/$name.app"
