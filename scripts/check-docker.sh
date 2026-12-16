#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
# Use an isolated project and throwaway keys, independent of the app's .env.
random_hex() { node -p "require('node:crypto').randomBytes(32).toString('hex')"; }
project="llcheck$(random_hex | cut -c1-14)"
export LOOP_SECRET="$(random_hex)" N8N_ENCRYPTION_KEY="$(random_hex)" CONVEX_SITE_URL=http://127.0.0.1:34611
compose() { docker compose --env-file /dev/null -p "$project" -f compose.yaml "$@"; }
compose config --quiet
echo "PASS Compose validation"
if [ "${1:-}" = "--validate" ]; then exit 0; fi
docker info >/dev/null
trap 'compose down --volumes' EXIT
compose run --rm --no-deps -T --entrypoint /bin/sh \
  -v "$PWD/scripts:/check/scripts:ro" -v "$PWD/automation:/check/automation:ro" \
  n8n -c 'export N8N_BIN="$(command -v n8n)"; exec node /check/scripts/container-check.mjs'
