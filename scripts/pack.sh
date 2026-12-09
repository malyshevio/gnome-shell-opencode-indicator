#!/usr/bin/env bash
# pack.sh — pack extension/ into a distributable zip and audit the archive.
#
# Produces dist/<uuid>.shell-extension.zip and fails loudly if the zip is
# missing a required file or contains anything unexpected. Never echoes
# secrets (it never reads settings values).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(dirname "$SCRIPT_DIR")"
UUID="opencode-limits@malyshevio.github.io"
EXT_DIR="$REPO_ROOT/extension"
OUT_DIR="$REPO_ROOT/dist"
SCHEMA_XML="schemas/org.gnome.shell.extensions.opencode-limits.gschema.xml"
ZIP="$OUT_DIR/$UUID.shell-extension.zip"

die() {
    echo "FAIL: $*" >&2
    exit 1
}

command -v gnome-extensions >/dev/null || die "gnome-extensions not found in PATH"
command -v glib-compile-schemas >/dev/null || die "glib-compile-schemas not found in PATH"
command -v unzip >/dev/null || die "unzip not found in PATH"
[ -f "$EXT_DIR/metadata.json" ] || die "no metadata.json in $EXT_DIR (wrong repo root?)"
[ -d "$EXT_DIR/schemas" ] || die "no schemas/ dir in $EXT_DIR"

# Keep the checkout's schema compiled so the dev symlink (install-dev.sh) has
# a usable gschemas.compiled. The compiled file is not shipped in the zip:
# gnome-extensions pack omits it and gnome-extensions install compiles it at
# install time (verified 2026-12-09, GNOME 51.1).
glib-compile-schemas --strict "$EXT_DIR/schemas" || die "glib-compile-schemas failed"
echo "OK: checkout schema compiled ($EXT_DIR/schemas/gschemas.compiled)"

# lib/ ships only when it has content: an empty --extra-source=lib would leak
# a bare lib/ directory entry into the zip (and M2 will fill lib/ with code).
LIB_SHIPPED=0
PACK_ARGS=(--force --out-dir="$OUT_DIR")
if [ -d "$EXT_DIR/lib" ] && [ -n "$(find "$EXT_DIR/lib" -type f -print -quit)" ]; then
    PACK_ARGS+=(--extra-source=lib)
    LIB_SHIPPED=1
fi

# gnome-extensions pack segfaults (exit 139) when --out-dir does not exist
# (verified 2026-12-09, gnome-extensions 51.1) — create it up front.
mkdir -p "$OUT_DIR" || die "cannot create $OUT_DIR"

gnome-extensions pack "${PACK_ARGS[@]}" "$EXT_DIR" || die "gnome-extensions pack failed"
[ -f "$ZIP" ] || die "pack produced no zip at $ZIP"
echo "OK: packed $ZIP"

# --- zip audit -------------------------------------------------------------
LISTING="$(unzip -Z1 "$ZIP")" || die "cannot list $ZIP"

REQUIRED=(
    "metadata.json"
    "extension.js"
    "prefs.js"
    "stylesheet.css"
    "$SCHEMA_XML"
)

missing=""
for entry in "${REQUIRED[@]}"; do
    grep -qxF "$entry" <<< "$LISTING" || missing="$missing
  - $entry"
done

unexpected=""
while IFS= read -r entry; do
    case "$entry" in
        */) # directory entries
            case "$entry" in
                schemas/|po/|locale/) ;;
                lib/) [ "$LIB_SHIPPED" = 1 ] || unexpected="$unexpected
  - $entry (empty lib/ must not ship)" ;;
                *) unexpected="$unexpected
  - $entry" ;;
            esac
            ;;
        metadata.json|extension.js|prefs.js|"$SCHEMA_XML"|\
        stylesheet.css|stylesheet-dark.css|stylesheet-light.css|\
        schemas/gschemas.compiled) ;;
        po/*|locale/*) ;;
        lib/*) [ "$LIB_SHIPPED" = 1 ] || unexpected="$unexpected
  - $entry (empty lib/ must not ship)" ;;
        *) unexpected="$unexpected
  - $entry" ;;
    esac
done <<< "$LISTING"

if [ -n "$missing" ]; then
    echo "zip contents:"
    echo "$LISTING"
    die "zip audit: missing required entries:$missing"
fi
if [ -n "$unexpected" ]; then
    echo "zip contents:"
    echo "$LISTING"
    die "zip audit: unexpected entries (docs/, scripts/, editor droppings and other junk must not ship):$unexpected"
fi

if grep -qxF 'schemas/gschemas.compiled' <<< "$LISTING"; then
    echo "note: schemas/gschemas.compiled is present in the zip (optional)"
else
    echo "note: schemas/gschemas.compiled is not in the zip (optional: install auto-compiles it)"
fi
if [ "$LIB_SHIPPED" = 1 ]; then
    echo "note: lib/ shipped via --extra-source=lib"
else
    echo "note: lib/ not shipped (extension/lib/ absent or empty)"
fi
echo "OK: zip audit passed (${#REQUIRED[@]} required entries present, nothing unexpected)"

echo ""
echo "Zip: $ZIP"
echo "Install it with:"
echo "  gnome-extensions install --force --print-uuid $ZIP"
echo "  gnome-extensions enable $UUID"
echo "Note: installing the zip replaces the dev symlink; restore it with"
echo "  ./scripts/install-dev.sh"
