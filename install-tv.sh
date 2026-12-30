#!/usr/bin/env bash
# Builds IPTVnator TV with the updater, signs it and installs it on a Samsung TV.
#   ./install-tv.sh <tv-ip> <certificate-profile> <github-user>/<this-repository>
set -eo pipefail
cd "$(dirname "$(readlink -f "$0")")"
HERE="$PWD"
APP="${IPTVNATOR_DIR:-$HOME/iptvnator}"
TIZEN_HOME="${TIZEN_HOME:-$HOME/tizen-studio}"
TV="$1:26101" PROFILE="$2" SLUG="$3"
fail() { echo "ERROR: $*" >&2; exit 1; }

[ -n "$1" ] && [ -n "$2" ] && [[ "$3" =~ ^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$ ]] ||
    fail "Usage: $0 <tv-ip> <certificate-profile> <github-user>/<repository>"
[ -d "$APP/.git" ] || fail "No IPTVnator code in $APP"
export PATH="$PATH:$TIZEN_HOME/tools:$TIZEN_HOME/tools/ide/bin"
command -v tizen >/dev/null || fail "tizen not found. Set TIZEN_HOME to your Tizen Studio folder."
URL="https://raw.githubusercontent.com/$SLUG/tv-updates/"
curl -fsS "${URL}update.json" >/dev/null || fail "No updates at $URL yet. Run the GitHub job first, and make sure the repository is public."

sdb connect "$TV" || true
sdb devices | grep -F "$TV" | grep -qw device || fail "The TV is off or unreachable."

cd "$APP"
# shellcheck disable=SC1091
if [ -s "$HOME/.nvm/nvm.sh" ]; then . "$HOME/.nvm/nvm.sh" --no-use; nvm install; fi
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0 NX_DAEMON=false CI=1
corepack pnpm install --frozen-lockfile
corepack pnpm nx run tv:verify-build

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
cp -r dist/tv-tizen-input "$WORK/app"
node "$HERE/tools/make-shell.mjs" "$WORK/app" "$URL" "$(git log -1 --format=%ct)"
tizen package -t wgt -s "$PROFILE" -- "$WORK/app"
mkdir "$WORK/package"
mv "$WORK"/app/*.wgt "$WORK/package/IPTVnatorTV.wgt" || fail "Signing failed."

# The earlier hourly script would replace this app with one that has no updater.
systemctl --user disable --now iptvnator-tv.timer 2>/dev/null && echo "Turned off the earlier hourly update script." || true

out="$(tizen install -s "$TV" -n IPTVnatorTV.wgt -- "$WORK/package" 2>&1)" || { echo "$out"; fail "Install failed."; }
echo "$out"
grep -qiE 'successfully installed|val\[ok\]' <<<"$out" || fail "The TV did not confirm the install."
echo "Installed. From now on the app updates itself."
