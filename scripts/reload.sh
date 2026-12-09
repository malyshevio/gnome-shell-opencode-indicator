#!/usr/bin/env bash
# reload.sh — fastest dev-loop path: disable + enable the extension in the
# running session and report GetExtensionErrors.
#
# Use for stylesheet.css / prefs.js / GSettings changes ONLY: extension.js and
# other JS are cached (ESM) and are NOT re-read here — use ./scripts/devkit.sh
# for JS edits. Never echoes secrets (it never reads settings values).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
UUID="opencode-limits@malyshevio.github.io"

die() {
    echo "FAIL: $*" >&2
    exit 1
}

command -v gnome-extensions >/dev/null || die "gnome-extensions not found in PATH"
command -v gdbus >/dev/null || die "gdbus not found in PATH"

# First-discovery caveat: the extension must already be known to this session.
if ! gnome-extensions info "$UUID" >/dev/null 2>&1; then
    die "extension $UUID is not discovered in this session.
  A fresh extension is discovered at shell startup: run ./scripts/devkit.sh
  (fresh nested shell process) or re-login once, then re-run this script."
fi

# disable is only meaningful when currently enabled; enable is idempotent.
if gnome-extensions list --enabled 2>/dev/null | grep -qx "$UUID"; then
    gnome-extensions disable "$UUID" || die "gnome-extensions disable failed"
    echo "OK: disabled"
else
    echo "note: extension was not enabled; skipping disable"
fi

gnome-extensions enable "$UUID" || die "gnome-extensions enable failed"
echo "OK: enabled"

if ! ERRS=$(gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell \
        --method org.gnome.Shell.Extensions.GetExtensionErrors "['$UUID']"); then
    die "GetExtensionErrors D-Bus call failed (is GNOME Shell running on this session bus?)"
fi
echo "GetExtensionErrors: $ERRS"

# gdbus prints an empty error list as '([],)' or '(@as [],)' depending on
# how the variant type is rendered; accept both.
if ! printf '%s' "$ERRS" | grep -Eq '^[[:space:]]*\([[:space:]]*(@as[[:space:]]+)?\[\][[:space:]]*,[[:space:]]*\)[[:space:]]*$'; then
    die "extension reports errors (see above).
  If you changed extension.js: JS is not reloaded here (ESM cache) —
  use ./scripts/devkit.sh (fresh shell process) instead."
fi

echo "OK: reload done (stylesheet/prefs/settings hot path)."
