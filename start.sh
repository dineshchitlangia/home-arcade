#!/usr/bin/env bash
# Home Arcade launcher (Mac / Linux). Starts a tiny local web server and opens Chrome full-screen.
cd "$(dirname "$0")"
PORT=8765
URL="http://localhost:$PORT/index.html"
python3 -m http.server "$PORT" >/dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null' EXIT
sleep 1
FLAGS=(--kiosk --autoplay-policy=no-user-gesture-required --use-fake-ui-for-media-stream --user-data-dir="$HOME/.home-arcade-chrome" --no-first-run)
for b in "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" google-chrome google-chrome-stable chromium chromium-browser; do
  if [ -x "$b" ] || command -v "$b" >/dev/null 2>&1; then "$b" "${FLAGS[@]}" "$URL"; exit; fi
done
echo "Chrome not found. Open $URL in Chrome or Edge. Press Ctrl+C to stop."
wait $SERVER
