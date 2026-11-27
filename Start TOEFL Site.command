#!/bin/bash
# Double-click to launch the TOEFL Study Hub in Firefox.
# Keep this Terminal window open while studying; close it (or press Ctrl+C) to stop the server.

cd "$(dirname "$0")" || exit 1

PORT=8765
while lsof -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1; do PORT=$((PORT+1)); done
URL="http://localhost:$PORT/index.html"

# Serve with "Cache-Control: no-store" so Firefox never saves a cached copy of the site.
python3 - "$PORT" >/dev/null 2>&1 <<'PY' &
import sys, http.server
class NoStore(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, max-age=0")
        super().end_headers()
    def log_message(self, *args):
        pass
http.server.ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), NoStore).serve_forever()
PY
SERVER_PID=$!
trap 'kill $SERVER_PID 2>/dev/null; exit 0' INT TERM EXIT

# wait until the server answers (max ~5s)
for _ in $(seq 1 25); do
  curl -s -o /dev/null "$URL" && break
  sleep 0.2
done

if [ -d "/Applications/Firefox.app" ] || [ -d "$HOME/Applications/Firefox.app" ]; then
  open -a Firefox "$URL"
else
  echo "Firefox not found, opening in your default browser."
  open "$URL"
fi

echo ""
echo "  TOEFL Study Hub is running at: $URL"
echo "  Grammar study page: http://localhost:$PORT/grammar.html"
echo "  Close this window or press Ctrl+C to stop the server."
echo ""
wait $SERVER_PID
