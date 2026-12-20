#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."

arch="arm64"
test_mode=0
adhoc_mode=0
notarize_mode=0
while [ "$#" -gt 0 ]; do
  case "$1" in
    --arch) arch="$2"; shift 2 ;;
    --arch=*) arch="${1#*=}"; shift ;;
    --test) test_mode=1; adhoc_mode=1; shift ;;
    --adhoc) adhoc_mode=1; shift ;;
    --notarize) notarize_mode=1; shift ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
done

case "$arch" in
  arm64|x86_64) ;;
  *) echo "Unsupported architecture: $arch (expected arm64 or x86_64)" >&2; exit 2 ;;
esac

if [ "$arch" = "arm64" ]; then
  runtime_tar="out/Runtime-arm64-mlx.tar.gz"
  app_out="out/DexGuitar.app"
else
  runtime_tar="out/Runtime-x86_64.tar.gz"
  app_out="out/DexGuitar-x86_64.app"
fi
dmg_out="out/DexGuitar-macOS-${arch}.dmg"

if [ ! -f "$runtime_tar" ]; then desktop/macos/runtime.sh --arch "$arch"; fi
npm run build
stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT

version="$(node -p 'require("./package.json").version')"
build_number="$(node -p 'const [a=0,b=0,c=0]=require("./package.json").version.split(".").map(Number); a*10000+b*100+c')"
name=DexGuitar
options=()
if [ "$test_mode" -eq 1 ]; then
  name=DexGuitarTest
  app_out="out/DexGuitarTest.app"
  options=(-D STUDIO_TEST)
fi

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
macos_sdk="${DG_MACOS_SDK:-}"
if [ -z "$macos_sdk" ]; then
  if [ -d "/Library/Developer/CommandLineTools/SDKs/MacOSX26.5.sdk" ]; then
    macos_sdk="/Library/Developer/CommandLineTools/SDKs/MacOSX26.5.sdk"
  else
    macos_sdk="$(xcrun --show-sdk-path)"
  fi
fi
sdk_version="$(python3 -c 'import json, sys; print(json.load(open(sys.argv[1]))["Version"])' "$macos_sdk/SDKSettings.json" 2>/dev/null || xcrun --sdk "$macos_sdk" --show-sdk-version)"
echo "Compiling ($arch) with SDK: $macos_sdk (version $sdk_version)"
mkdir -p "$app/MacOS" "$res/"{tools,core/engine,out} "$stage/Main.iconset"
SDKROOT="$macos_sdk" swiftc -O -sdk "$macos_sdk" -target "${arch}-apple-macosx14.0" -Xlinker -platform_version -Xlinker macos -Xlinker 14.0 -Xlinker "$sdk_version" ${options[@]+"${options[@]}"} desktop/macos/Studio.swift desktop/macos/Updates.swift desktop/macos/BrowserLogin.swift -o "$app/MacOS/$name"
SDKROOT="$macos_sdk" swiftc -O -suppress-warnings -sdk "$macos_sdk" -target "${arch}-apple-macosx14.0" -Xlinker -platform_version -Xlinker macos -Xlinker 14.0 -Xlinker "$sdk_version" desktop/macos/Inspect.swift -o "$res/out/inspect"
swift desktop/macos/Icon.swift "$stage/Main.iconset"
iconutil -c icns "$stage/Main.iconset" -o "$res/DexGuitar.icns"
tar -C "$res" -xzf "$runtime_tar"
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
<key>UIDesignRequiresCompatibility</key><true/>
<key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict></plist>
EOF
plutil -lint "$app/Info.plist"

if [ -n "$sign_identity" ]; then
  echo "Signing ($arch) with: $sign_identity"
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
  hdiutil create -quiet -ov -fs HFS+ -format UDZO -volname DexGuitar -srcfolder "$stage/install" "$dmg_out"
  hdiutil verify "$dmg_out" | tail -1
  if [ -n "$sign_identity" ]; then
    codesign --force --timestamp --sign "$sign_identity" "$dmg_out"
    codesign --verify --verbose=2 "$dmg_out"
  fi
fi

rm -rf "$app_out"
mv "$bundle" "$app_out"

if [ "$name" = DexGuitar ] && [ -n "$sign_identity" ] && [ -n "$notary_profile" ]; then
  echo "Submitting $dmg_out for Apple notarization (profile: $notary_profile)..."
  xcrun notarytool submit "$dmg_out" --keychain-profile "$notary_profile" --wait
  xcrun stapler staple "$dmg_out"
  xcrun stapler validate "$dmg_out"
  xcrun stapler staple "$app_out"
  xcrun stapler validate "$app_out"
  spctl --assess --type open --context context:primary-signature --verbose=2 "$dmg_out"
  spctl --assess --type execute --verbose=2 "$app_out"
fi

echo "Built $app_out ($arch)"
