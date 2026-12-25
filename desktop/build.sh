#!/bin/bash
# Build ForkLearn.app (macOS, this machine's architecture) with Electron.
set -euo pipefail
cd "$(dirname "$0")/.."
npm run build
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
stage="$work/app"
mkdir -p "$stage/web"
# Every top-level .js file is runtime code (renderer.mjs is the build input and stays out).
cp ./*.js "$stage/"
cp desktop/main.js "$stage/main.js"
cp web/{index.html,theme-usage.js,render.js,app.js,core.js,style.css,github-markdown.css,study-lib.js,office-view.js,study.js,study.css} "$stage/web/"
cp -R web/demo "$stage/web/"
version="$(node -p "require('./package.json').version||'1.0.0'")"
cat > "$stage/package.json" <<JSON
{"name":"forklearn","productName":"ForkLearn","version":"$version","main":"main.js","private":true}
JSON
# Every module the runtime requires must be in the bundle.
node -e '
const fs=require("fs"),path=require("path"),dir=process.argv[1]
for(const f of fs.readdirSync(dir).filter(f=>f.endsWith(".js")))
  for(const [,m] of fs.readFileSync(path.join(dir,f),"utf8").matchAll(/require\(["'"'"']\.\/([^"'"'"']+)["'"'"']\)/g))
    if(!fs.existsSync(path.join(dir,/\.(?:js|json)$/.test(m)?m:m+".js"))) {console.error("缺少运行时文件 "+m+"（"+f+" 引用）");process.exit(1)}
' "$stage"
icons="$work/ForkLearn.iconset"
mkdir -p "$icons"
swift -module-cache-path "${TMPDIR:-/tmp}/forklearn-swift-cache" desktop/icon.swift "$icons"
iconutil -c icns "$icons" -o "$work/ForkLearn.icns"
# Reuse only a cached archive that matches the installed Electron checksums.
archive="electron-v$(node -p "require('electron/package.json').version")-darwin-$(node -p process.arch).zip"
digest=$(node -p "require('./node_modules/electron/checksums.json')[process.argv[1]]" "$archive")
set --
for zip in "$HOME/Library/Caches/electron/"*/"$archive"; do
  if [[ -f "$zip" ]] && [[ "$(shasum -a 256 "$zip" | cut -d' ' -f1)" == "$digest" ]]; then
    set -- "--electron-zip-dir=$(dirname "$zip")"
    break
  fi
done
node_modules/.bin/electron-packager "$@" "$stage" ForkLearn --platform=darwin --arch="$(node -p process.arch)" \
  --icon="$work/ForkLearn.icns" --app-bundle-id=local.forklearn.desktop --app-version="$version" \
  --protocol=forklearn --protocol-name=ForkLearn \
  --app-category-type=public.app-category.education --electron-version="$(node -p "require('electron/package.json').version")" --out="$work/out" --no-asar --overwrite --quiet
arch="$(node -p process.arch)"
dest="$work/out/ForkLearn-darwin-$arch/ForkLearn.app/Contents/Resources/app"
deps="$dest/node_modules"
mkdir -p "$deps/onnxruntime-node/bin/napi-v6/darwin" "$deps/pdfjs-dist/build" "$deps/katex/dist/fonts"
cp -R models "$dest/"
cp -R node_modules/{ppu-ocv,ppu-paddle-ocr,@napi-rs,@techstark,onnxruntime-common} "$deps/"
cp -R node_modules/onnxruntime-node/{dist,package.json} "$deps/onnxruntime-node/"
cp -R "node_modules/onnxruntime-node/bin/napi-v6/darwin/$arch" "$deps/onnxruntime-node/bin/napi-v6/darwin/"
cp -R node_modules/pdfjs-dist/{cmaps,iccs,standard_fonts,wasm,LICENSE} "$deps/pdfjs-dist/"
cp node_modules/pdfjs-dist/build/{pdf.mjs,pdf.worker.min.mjs} "$deps/pdfjs-dist/build/"
cp node_modules/katex/dist/katex.min.css "$deps/katex/dist/"
cp node_modules/katex/dist/fonts/*.woff2 "$deps/katex/dist/fonts/"
# API keys run directly via the built-in 3-protocol HTTP/SSE engine (direct-llm.js),
# so no third-party CLI binary needs to be bundled inside the desktop app.
# Installed outside Documents, Desktop and Downloads: macOS asks before an app (and the processes it
# starts) reads those folders, and with an ad-hoc signature it asks again after every build. A read that
# waits on that question stalls OCR and model requests until someone answers it.
target="${FORKLEARN_APP_DIR:-$HOME/Applications}"
mkdir -p "$target"
built="$work/out/ForkLearn-darwin-$arch/ForkLearn.app"
xattr -cr "$built"
codesign --force --deep --sign - "$built"
codesign --verify --deep --strict "$built"
rm -rf "$target/ForkLearn.app"
mv "$built" "$target/ForkLearn.app"
# Register ForkLearn.app with LaunchServices and bind forklearn:// explicitly to local.forklearn.desktop
# so clicking forklearn://import links always launches the packaged app instead of dev Electron.app.
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$target/ForkLearn.app" >/dev/null 2>&1 || true
swift -e 'import Foundation; import CoreServices; LSSetDefaultHandlerForURLScheme("forklearn" as CFString, "local.forklearn.desktop" as CFString)' >/dev/null 2>&1 || true
# An older copy inside the project would still prompt when opened, so it is removed.
rm -rf ForkLearn.app
echo "ForkLearn.app 已安装到 $target/ForkLearn.app"
