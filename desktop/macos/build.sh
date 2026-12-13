#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
if [[ "$(uname -m)" != arm64 ]]; then echo 'Build on Apple Silicon.'; exit 1; fi
if [ ! -f out/Runtime-arm64-mlx.tar.gz ]; then desktop/macos/runtime.sh; fi
npm run build
stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT
version="$(node -p 'require("./package.json").version')"
name=DexGuitar
options=()
if [[ "${1:-}" == "--test" ]]; then name=DexGuitarTest; options=(-D STUDIO_TEST); fi
bundle="$stage/install/$name.app"
app="$bundle/Contents"
res="$app/Resources"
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
<key>CFBundleVersion</key><string>136</string>
<key>CFBundleShortVersionString</key><string>$version</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>LSMinimumSystemVersion</key><string>14.0</string>
<key>NSHighResolutionCapable</key><true/>
<key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict></plist>
EOF
plutil -lint "$app/Info.plist"
codesign --force --sign - --timestamp=none "$bundle"
codesign --verify --strict "$bundle"
if [ "$name" = DexGuitar ]; then
  ln -s /Applications "$stage/install/Applications"
  hdiutil create -quiet -ov -fs HFS+ -format UDZO -volname DexGuitar -srcfolder "$stage/install" out/DexGuitar-macOS-arm64.dmg
  hdiutil verify out/DexGuitar-macOS-arm64.dmg |tail -1
fi
rm -rf "out/$name.app"
mv "$bundle" "out/$name.app"
echo "Built out/$name.app"
