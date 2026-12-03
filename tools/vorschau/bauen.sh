#!/bin/sh
# Vorschau der Web-App mit erfundenen Daten (ohne Login/Server) und Bildschirmfotos per Brave.
# Aufruf aus dem Projektordner: sh tools/vorschau/bauen.sh <Arbeitsordner>
# Danach: cd <Arbeitsordner> && python3 cdp.py schritte.txt   (Schritte: go/wait/js/shot/dark/light, siehe cdp.py)
set -e
W="$1"; R="$(cd "$(dirname "$0")/../.." && pwd)"; T="$R/tools/vorschau"
mkdir -p "$W/logic"
node "$T/tr.cjs" "$R/server/supabase/functions/_shared/logic" "$W/logic"   # TS → JS (TypeScript aus VS Code)
cp "$T/gen.mjs" "$T/cdp.py" "$W/"; (cd "$W" && node gen.mjs > mock.json)
rm -rf "$W/site"; cp -r "$R/web" "$W/site"; rm -f "$W/site/sw.js"
{ printf 'window.MOCK = '; cat "$W/mock.json"; printf ';\n'; cat "$T/mock.js"; } > "$W/site/mock.js"
sed -i 's|<link rel="stylesheet" href="style.css">|<link rel="stylesheet" href="style.css">\n  <script src="mock.js"></script>|' "$W/site/index.html"
sed -i 's|navigator.serviceWorker.register|void|' "$W/site/app.js"
(cd "$W/site" && python3 -m http.server 8090 --bind 127.0.0.1 >/dev/null 2>&1 &)
(brave-browser --headless=new --remote-debugging-port=9333 --user-data-dir="$W/bp" --no-first-run about:blank >/dev/null 2>&1 &)
sleep 4; echo "Vorschau: http://127.0.0.1:8090  ·  Browser-Steuerung: Port 9333"
