#!/usr/bin/env bash
# Runs the built app on port 3100 for the length of one command, then stops only that server.
NEXT_TELEMETRY_DISABLED=1 node node_modules/next/dist/bin/next start -p 3100 > "${TMPDIR:-/tmp}/wr-server.txt" 2>&1 &
server=$!
trap 'kill $server 2>/dev/null' EXIT
for _ in $(seq 1 40); do curl -s -o /dev/null -m 3 localhost:3100/api/health && break; sleep 0.5; done
"$@"
