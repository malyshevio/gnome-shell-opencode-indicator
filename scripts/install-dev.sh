#!/usr/bin/env bash
# install-dev.sh — link the checkout's extension/ into the GNOME Shell
# extensions dir and compile the GSettings schema in place.
#
# Idempotent: safe to run repeatedly. Never echoes secrets (it never reads
# any settings values).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(dirname "$SCRIPT_DIR")"
UUID="opencode-limits@malyshevio.github.io"
EXT_DIR="$REPO_ROOT/extension"
EXT_HOME="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions"
LINK="$EXT_HOME/$UUID"

die() {
    echo "FAIL: $*" >&2
    exit 1
}

[ -f "$EXT_DIR/metadata.json" ] || die "no metadata.json in $EXT_DIR (wrong repo root?)"
[ -d "$EXT_DIR/schemas" ] || die "no schemas/ dir in $EXT_DIR"
command -v glib-compile-schemas >/dev/null || die "glib-compile-schemas not found in PATH"

mkdir -p "$EXT_HOME" || die "cannot create $EXT_HOME"

# Replace an existing symlink; refuse to clobber a real directory.
if [ -e "$LINK" ] && [ ! -L "$LINK" ]; then
    die "$LINK exists and is not a symlink; refusing to overwrite it"
fi
ln -sfn "$EXT_DIR" "$LINK" || die "cannot create symlink $LINK"
[ -L "$LINK" ] || die "symlink $LINK is missing after ln"
echo "OK: $LINK -> $EXT_DIR"

# Symlinked checkout gotcha: schemas are not compiled automatically.
glib-compile-schemas --strict "$EXT_DIR/schemas" || die "glib-compile-schemas failed"
[ -f "$EXT_DIR/schemas/gschemas.compiled" ] || die "gschemas.compiled was not produced"
echo "OK: schemas compiled ($EXT_DIR/schemas/gschemas.compiled)"

echo "Done. First discovery: a fresh extension is discovered at shell startup."
echo "Enable it with:  gnome-extensions enable $UUID"
echo "If that says the extension does not exist, run ./scripts/devkit.sh"
echo "(a fresh nested shell process discovers it) or re-login once."
