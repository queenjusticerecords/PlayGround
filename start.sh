#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJECT_DIR"
PORT="${PORT:-3000}"
export PORT

if [[ -f package.json ]]; then
  if [[ -f package-lock.json ]]; then
    /usr/bin/time -p npm ci --no-audit --no-fund
  else
    /usr/bin/time -p npm install --no-audit --no-fund
  fi
  if /usr/bin/time -p node -e 'const p=require("./package.json"); process.exit(p.scripts?.build ? 0 : 1)'; then
    /usr/bin/time -p npm run build
  fi
fi

if [[ -f dist/index.html ]]; then
  STATIC_DIR="$PROJECT_DIR/dist"
elif [[ -f index.html ]]; then
  STATIC_DIR="$PROJECT_DIR"
else
  echo "No built static site found. Add a root index.html or a build that creates dist/index.html." >&2
  exit 1
fi

WEB_DIR="${OPENCODE_WEB_DIR:-/home/runner/work/_temp/omgithub-web}"
/usr/bin/time -p mkdir -p "$WEB_DIR"
PROJECT_DIR="$PROJECT_DIR" STATIC_DIR="$STATIC_DIR" WEB_DIR="$WEB_DIR" /usr/bin/time -p node -e '
const fs = require("node:fs");
const path = require("node:path");
const project = path.resolve(process.env.PROJECT_DIR);
const directory = path.resolve(process.env.STATIC_DIR);
const target = path.join(process.env.WEB_DIR, "deployment-output.json");
if (!directory.startsWith(project + path.sep) || !fs.existsSync(path.join(directory, "index.html"))) {
  throw new Error("Static output must be an index.html directory inside PROJECT_DIR.");
}
fs.writeFileSync(target, JSON.stringify({ project, directory }));
'

PROJECT_DIR="$PROJECT_DIR" STATIC_DIR="$STATIC_DIR" PORT="$PORT" /usr/bin/time -p node "$PROJECT_DIR/serve-static.mjs"
