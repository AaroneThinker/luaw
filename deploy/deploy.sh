#!/usr/bin/env bash
# Puts a version of LUAW live on this server. Run it as the luaw user:
#
#   /srv/luaw/app/deploy/deploy.sh            # the latest main
#   /srv/luaw/app/deploy/deploy.sh v1.2.0     # a tag or commit
#
# It builds the API and web app, applies new database migrations, restarts
# the API and publishes the web files. The first set-up is in README.md.
set -euo pipefail

REF="${1:-origin/main}"
ROOT=/srv/luaw
APP="$ROOT/app"
WEB="$ROOT/web"
HEALTH=http://127.0.0.1:3000/api/v1/health

step() { printf '\n== %s\n' "$*"; }

if [ "$(id -un)" != luaw ]; then
  echo "Run this as the luaw user: sudo -iu luaw $0 $*" >&2
  exit 1
fi

cd "$APP"
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "The checkout in $APP has local changes; deploy refuses to overwrite them." >&2
  exit 1
fi

step "Fetching $REF"
git fetch --tags --prune origin
git checkout --quiet --detach "$REF"
echo "Now at $(git log -1 --format='%h %s')"

step "Building the API"
cd "$APP/backend"
npm ci --no-audit --no-fund
npm run build

step "Applying database migrations"
# Back up first: a migration can't be undone by deploying an older version.
"$APP/deploy/backup.sh"
npm run db:deploy

step "Building the web app"
cd "$APP/web"
npm ci --no-audit --no-fund
npm run build

step "Restarting the API"
pm2 startOrReload "$APP/deploy/ecosystem.config.cjs" --update-env
pm2 save >/dev/null
for i in $(seq 1 30); do
  if curl -fsS "$HEALTH" >/dev/null 2>&1; then
    echo "API is up."
    break
  fi
  if [ "$i" = 30 ]; then
    echo "The API didn't come up. See: pm2 logs luaw-api --lines 50" >&2
    exit 1
  fi
  sleep 1
done

step "Publishing the web app"
mkdir -p "$WEB/assets"
# New files first, the page that names them last, so a visitor never gets
# a page whose files aren't there yet. Older files stay: a tab still open
# on the previous version can finish opening its pages.
cp -a "$APP/web/dist/assets/." "$WEB/assets/"
find "$APP/web/dist" -maxdepth 1 -type f ! -name index.html -exec cp -a {} "$WEB/" \;
cp "$APP/web/dist/index.html" "$WEB/index.html.new"
mv -f "$WEB/index.html.new" "$WEB/index.html"
# Files from versions more than 30 days old.
find "$WEB/assets" -type f -mtime +30 -delete

step "Done: $(git -C "$APP" log -1 --format='%h %s')"
