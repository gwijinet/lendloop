#!/usr/bin/env bash
# LendLoop development setup. Run locally as the n8n owner, never on a shared host.
set -euo pipefail
umask 077
cd "$HOME/Downloads/lendloop-cloud"
export NVM_DIR="$HOME/.nvm"
if [ -s "$NVM_DIR/nvm.sh" ]; then
  set +u
  . "$NVM_DIR/nvm.sh"
  nvm use 24 >/dev/null
  set -u
fi
CFG="$HOME/.config/lendloop/n8n.env"
test -f "$CFG"
test -x node_modules/.bin/convex
grep -Fxq 'NEXT_PUBLIC_CONVEX_URL=https://joyous-crocodile-907.eu-west-1.convex.cloud' .env.local || {
  echo "Stop: check the selected LendLoop development deployment."; exit 1;
}
compose() { docker compose --env-file "$CFG" "$@"; }
DIR=$(mktemp -d "$HOME/.config/lendloop/setup.XXXXXXXX")
GW_PID=""
TUN_PID=""
LOG="$HOME/.config/lendloop/tunnel-$(date +%Y%m%d-%H%M%S)-$.log"
PHASE="initial checks"
cleanup() {
  status=$?
  if [ "$status" -ne 0 ]; then
    echo "Setup stopped during: $PHASE (exit $status)" >&2
    if [ -f "$LOG" ]; then
      echo "Tunnel diagnostics: $LOG" >&2
      tail -n 30 "$LOG" >&2 || true
    fi
    if [ -s "$DIR/gateway.log" ]; then tail -n 10 "$DIR/gateway.log" >&2 || true; fi
  fi
  if [ -n "$TUN_PID" ]; then kill "$TUN_PID" 2>/dev/null || true; fi
  if [ -n "$GW_PID" ]; then kill "$GW_PID" 2>/dev/null || true; fi
  rm -rf -- "$DIR"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
compose up -d
for i in $(seq 1 60); do
  if curl -fsS http://127.0.0.1:5678/healthz/readiness >/dev/null 2>&1; then break; fi
  sleep 1
done
curl -fsS http://127.0.0.1:5678/healthz/readiness >/dev/null
if [ "${1:-}" != "--connect-only" ]; then
  echo "Checking existing workflows..."
  REMOTE="/tmp/lendloop-export-$$.json"
  if compose exec -T n8n n8n export:workflow --all --output="$REMOTE" >"$DIR/export.log" 2>&1; then
    compose exec -T n8n cat "$REMOTE" >"$DIR/existing.json"
    compose exec -T n8n rm -f "$REMOTE"
  elif grep -qi 'no workflows found' "$DIR/export.log"; then
    printf '[]' >"$DIR/existing.json"
  else
    echo "Workflow export failed; no workflows changed."; exit 1
  fi
  BACKUP="$HOME/.config/lendloop/workflows-$(date +%Y%m%d-%H%M%S)-$$.json"
  cp "$DIR/existing.json" "$BACKUP"
  python3 - "$DIR" <<'PY'
import json, pathlib, sys
d=pathlib.Path(sys.argv[1])
existing=json.loads((d/'existing.json').read_text())
flows=[]
ids=['LLCloudFailure001','LLCloudRequest001','LLCloudOverdue001']
for i,f in enumerate(['errors','notifications','overdue']):
    w=json.loads(pathlib.Path('automation',f+'.json').read_text())
    if any(x.get('name')==w['name'] or x.get('id')==ids[i] for x in existing):
        sys.exit('Existing LendLoop workflow detected. Preserved; use --connect-only if all three are already published.')
    w['id']=ids[i]
    if i: w['settings']['errorWorkflow']=ids[0]
    flows.append(w)
(d/'flows.json').write_text(json.dumps(flows))
PY
  REMOTE="/tmp/lendloop-import-$$.json"
  compose exec -T n8n sh -c 'umask 077; cat > "$1"' sh "$REMOTE" <"$DIR/flows.json"
  compose exec -T n8n n8n import:workflow --input="$REMOTE"
  compose exec -T n8n rm -f "$REMOTE"
  for id in LLCloudFailure001 LLCloudRequest001 LLCloudOverdue001; do
    compose exec -T n8n n8n publish:workflow --id="$id"
  done
  compose restart n8n
  for i in $(seq 1 60); do
    if curl -fsS http://127.0.0.1:5678/healthz/readiness >/dev/null 2>&1; then break; fi
    sleep 1
  done
  curl -fsS http://127.0.0.1:5678/healthz/readiness >/dev/null
  echo "Workflow import and publish completed. Previous workflow export: $BACKUP"
fi
python3 - "$CFG" "$DIR" <<'PY'
import pathlib,sys,re
cfg=pathlib.Path(sys.argv[1])
secret=next((x.split('=',1)[1] for x in cfg.read_text().splitlines() if x.startswith('LOOP_SECRET=')), '')
if not re.fullmatch(r'[a-f0-9]{64}',secret):
    sys.exit('Invalid or missing locally generated LOOP_SECRET')
(pathlib.Path(sys.argv[2])/'convex.env').write_text('LOOP_SECRET='+secret+'\n')
PY
PHASE="Convex shared secret"
# A reconnect preserves the already configured secret. Initial setup uses the local generated key.
if [ "${1:-}" != "--connect-only" ]; then
  ./node_modules/.bin/convex env set --deployment joyous-crocodile-907 --from-file "$DIR/convex.env" >/dev/null
fi
PHASE="local gateway"
cat >"$DIR/gateway.py" <<'PY'
import sys, pathlib, json, time, hmac, hashlib, urllib.request, urllib.error
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
secret=pathlib.Path(sys.argv[1]).read_text().strip().split('=',1)[1].encode()
path='/webhook/lendloop-events'
class Gate(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def log_message(self, *args): pass
    def setup(self):
        super().setup()
        self.connection.settimeout(8)
    def reply(self, status):
        self.send_response(status)
        self.send_header('Content-Length','0')
        self.send_header('Cache-Control','no-store')
        self.send_header('X-LendLoop-Gateway','restricted-v1')
        self.send_header('Connection','close')
        self.end_headers()
        self.close_connection=True
        print(f'{self.command} {status}',file=sys.stderr,flush=True)
    def do_GET(self): self.reply(404)
    def do_HEAD(self): self.reply(404)
    def do_POST(self):
        if self.path != path: return self.reply(404)
        if self.headers.get('Transfer-Encoding'): return self.reply(400)
        try:
            length=int(self.headers.get('Content-Length','0'))
            if not 0 < length <= 4096: return self.reply(400)
            body=self.rfile.read(length)
            data=json.loads(body)
            ts,payload,mac=data['ts'],data['payload'],data['mac']
            assert type(ts) is int and abs(time.time()*1000-ts)<=300000
            assert isinstance(payload,str) and isinstance(mac,str)
            expected=hmac.new(secret,f'notify.{ts}.{payload}'.encode(),hashlib.sha256).hexdigest()
            if not hmac.compare_digest(expected,mac): return self.reply(401)
        except Exception: return self.reply(401)
        req=urllib.request.Request('http://127.0.0.1:5678'+path,data=body,headers={'Content-Type':'application/json'},method='POST')
        try:
            with urllib.request.urlopen(req,timeout=25) as response:
                self.reply(200 if 200<=response.status<300 else 502)
        except Exception: self.reply(502)
ThreadingHTTPServer(('127.0.0.1',5680),Gate).serve_forever()
PY
python3 "$DIR/gateway.py" "$DIR/convex.env" >"$DIR/gateway.log" 2>&1 &
GW_PID=$!
sleep 1
kill -0 "$GW_PID"
test "$(curl -sS -o /dev/null -w '%{http_code}' http://127.0.0.1:5680/)" = 404
test "$(curl -sS -o /dev/null -w '%{http_code}' -H 'Content-Type: application/json' -d '{}' http://127.0.0.1:5680/webhook/lendloop-events)" = 401
echo "PASS: gateway blocks editor and unsigned requests."
if [ "${2:-}" = "--ngrok" ]; then
  PHASE="ngrok tunnel startup"
  command -v ngrok >/dev/null || { echo "Install ngrok first."; exit 1; }
  read -rp "Paste your assigned ngrok HTTPS development domain: " URL
  if ! [[ "$URL" =~ ^https://[a-z0-9-]+\.ngrok-free\.(app|dev)/?$ ]]; then
    echo "Use your assigned HTTPS ngrok-free.app or ngrok-free.dev domain."; exit 1
  fi
  URL="${URL%/}"
  echo "Starting ngrok restricted gateway; diagnostics: $LOG"
  ngrok http http://127.0.0.1:5680 --url="$URL" --inspect=false --log=stdout >"$LOG" 2>&1 &
  TUN_PID=$!
  sleep 3
  kill -0 "$TUN_PID" || { echo "ngrok exited. Check your local authentication and assigned domain."; exit 1; }
else
PHASE="Cloudflare tunnel startup"
echo "Starting Cloudflare using HTTP/2 over TCP; diagnostics: $LOG"
cloudflared tunnel --protocol http2 --url http://127.0.0.1:5680 >"$LOG" 2>&1 &
TUN_PID=$!
URL=""
for i in $(seq 1 90); do
  kill -0 "$TUN_PID" || { echo "Tunnel exited."; exit 1; }
  URL=$(grep -Eo 'https://[a-z0-9]+(-[a-z0-9]+)+\.trycloudflare\.com' "$LOG" | head -n 1 || true)
  if [ -n "$URL" ]; then break; fi
  sleep 1
done
if [ -z "$URL" ]; then echo "No temporary tunnel URL was received." >&2; exit 1; fi
fi
PHASE="public gateway probes"
echo "Tunnel URL received: $URL"
OK=0
probe() {
  local label="$1" target="$2" code rc=0 provider
  shift 2
  local -a common=(-H ngrok-skip-browser-warning:1 --noproxy '*' --http1.1 --connect-timeout 8 --max-time 12 -sS -D "$DIR/$label.headers" -o "$DIR/$label.body" -w '%{http_code}')
  code=$(curl "${common[@]}" "$@" "$target" 2>"$DIR/$label.curl") || rc=$?
  if [ "$rc" = 6 ]; then
    # Public DNS-over-HTTPS, scoped to these probes only; TLS checks stay enabled.
    for provider in cloudflare google; do
      local -a doh
      if [ "$provider" = cloudflare ]; then
        doh=(--doh-url https://cloudflare-dns.com/dns-query --resolve cloudflare-dns.com:443:1.1.1.1)
      else
        doh=(--doh-url https://dns.google/dns-query --resolve dns.google:443:8.8.8.8)
      fi
      rc=0
      code=$(curl "${common[@]}" "${doh[@]}" "$@" "$target" 2>"$DIR/$label.curl") || rc=$?
      if [ "$rc" = 0 ]; then
        echo "$label: resolved using $provider DNS-over-HTTPS" >&2
        break
      fi
    done
  fi
  if [ "$rc" = 0 ] && grep -qi '^X-LendLoop-Gateway: restricted-v1' "$DIR/$label.headers" 2>/dev/null; then
    printf '%s gateway' "$code"
  else
    printf '%s no-gateway' "${code:-000}"
  fi
}
for i in $(seq 1 8); do
  kill -0 "$TUN_PID" || { echo "Tunnel exited."; exit 1; }
  ROOT=$(probe editor "$URL/")
  HOOK=$(probe webhook "$URL/webhook/lendloop-events" -H 'Content-Type: application/json' -d '{}')
  echo "Public probe $i: editor=$ROOT; webhook=$HOOK"
  if [ "$ROOT" = "404 gateway" ] && [ "$HOOK" = "401 gateway" ]; then OK=1; break; fi
  sleep 3
done
if [ "$OK" != 1 ]; then
  for label in editor webhook; do
    echo "---- $label diagnostics ----" >&2
    cat "$DIR/$label.curl" >&2 || true
    grep -Ei '^(HTTP/|server:|cf-ray:|cf-mitigated:|x-lendloop-gateway:|content-type:)' "$DIR/$label.headers" >&2 || true
    python3 - "$DIR/$label.body" <<'PY'
import pathlib, re, sys
p=pathlib.Path(sys.argv[1])
if p.exists():
    s=p.read_bytes()[:8192].decode(errors='replace')
    m=re.search(r'<title[^>]*>(.*?)</title>',s,re.I|re.S)
    if m: print('Response title:',re.sub(r'\s+',' ',m.group(1))[:200])
    else: print('Response length:',p.stat().st_size)
PY
  done
  echo "Public gateway probes failed; Convex webhook was not changed." >&2
  exit 1
fi
PHASE="Convex webhook registration"
./node_modules/.bin/convex env set --deployment joyous-crocodile-907 N8N_NOTIFY_URL "$URL/webhook/lendloop-events" >/dev/null
echo "PASS: public gateway rejects editor access and unsigned callbacks."
echo "Configured development Convex webhook: $URL/webhook/lendloop-events"
echo "Keep this terminal open. Create a NEW test request or retry a failed delivery from All loans."
echo "Stopping this script closes the tunnel. To reconnect with ngrok, use --connect-only --ngrok."
PHASE="active tunnel"
wait "$TUN_PID"
