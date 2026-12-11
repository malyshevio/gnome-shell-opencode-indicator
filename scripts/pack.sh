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
LICENSE_SRC="$REPO_ROOT/LICENSE"
[ -f "$LICENSE_SRC" ] || die "no LICENSE at $LICENSE_SRC (the release zip must ship the license)"

# Keep the checkout's schema compiled so the dev symlink (install-dev.sh) has
# a usable gschemas.compiled. The compiled file is not shipped in the zip:
# gnome-extensions pack omits it and gnome-extensions install compiles it at
# install time (verified 2026-12-09, GNOME 51.1).
glib-compile-schemas --strict "$EXT_DIR/schemas" || die "glib-compile-schemas failed"
echo "OK: checkout schema compiled ($EXT_DIR/schemas/gschemas.compiled)"

# lib/ ships only when it has content: an empty --extra-source=lib would leak
# a bare lib/ directory entry into the zip (and M2 will fill lib/ with code).
LIB_SHIPPED=0
LIB_HAS_FILES=0
PACK_ARGS=(--force --out-dir="$OUT_DIR")
if [ -d "$EXT_DIR/lib" ] && [ -n "$(find "$EXT_DIR/lib" -type f -print -quit)" ]; then
    LIB_HAS_FILES=1
    PACK_ARGS+=(--extra-source=lib)
    LIB_SHIPPED=1
fi

# LICENSE ships from the repo root, not from extension/: the packer keeps only
# its fixed set (extension.js, metadata.json, prefs.js, stylesheet*.css,
# schemas/*.gschema.xml) and filters everything else, so a plain
# extension/LICENSE would be ignored silently (probe A, gnome-extensions 51.2,
# 2026-12-11: not in the listing). --extra-source=../LICENSE is resolved
# relative to the source directory and lands at the zip root byte-identically
# (probe C). Probe B (copy under extension/ + --extra-source=LICENSE) also works
# but would make LICENSE a second, drifting copy — canonical text stays at the
# repo root. A nonexistent --extra-source is ignored by the packer (probe C4,
# exit 0, no entry), hence the explicit guard above and the ZIP audit below.
[ ! -e "$EXT_DIR/LICENSE" ] || die "stray $EXT_DIR/LICENSE: the packer filters it, so it would silently not ship; the license lives at the repo root only (shipped via --extra-source)"
PACK_ARGS+=(--extra-source=../LICENSE)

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
    "LICENSE"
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
        LICENSE|schemas/gschemas.compiled) ;;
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

# The packer ignores a nonexistent --extra-source without a word (probe C4), and
# a different-file entry would be equally invisible, so compare the shipped
# license bytes with the canonical repo LICENSE.
if ! cmp -s <(unzip -p "$ZIP" LICENSE) "$LICENSE_SRC"; then
    echo "zip contents:"
    echo "$LISTING"
    die "zip audit: shipped LICENSE is not byte-identical to $LICENSE_SRC (canonical license text lives at the repo root)"
fi

# extension.js imports ./lib/*.js as ES modules, so a lib/ file that does not
# reach the zip only fails at runtime inside the shell. --extra-source=lib is
# the sole shipping path; the required-entry list above cannot see inside it,
# hence this tree-vs-zip check. It keys off the tree (not the pack flag), so a
# disabled --extra-source=lib fails here too. Derived from the tree, not
# hardcoded, so new modules are covered automatically.
if [ "$LIB_HAS_FILES" = 1 ]; then
    lib_missing=""
    while IFS= read -r relpath; do
        grep -qxF "lib/$relpath" <<< "$LISTING" || lib_missing="$lib_missing
  - lib/$relpath"
    done < <(cd "$EXT_DIR/lib" && find . -type f -printf '%P\n' | LC_ALL=C sort)
    if [ -n "$lib_missing" ]; then
        echo "zip contents:"
        echo "$LISTING"
        die "zip audit: lib/ files missing from the zip (--extra-source=lib must ship the whole module tree):$lib_missing"
    fi
fi

if grep -qxF 'schemas/gschemas.compiled' <<< "$LISTING"; then
    echo "note: schemas/gschemas.compiled is present in the zip (optional)"
else
    echo "note: schemas/gschemas.compiled is not in the zip (optional: install auto-compiles it)"
fi
if [ "$LIB_SHIPPED" = 1 ]; then
    echo "note: lib/ shipped via --extra-source=lib"
    echo "warning: plain 'gnome-extensions pack extension/' omits lib/ and"
    echo "         produces a zip that cannot load (ES module imports);"
    echo "         ./scripts/pack.sh is the supported packaging path."
else
    echo "note: lib/ not shipped (extension/lib/ absent or empty)"
fi
echo "note: LICENSE shipped from the repo root via --extra-source=../LICENSE"
echo "OK: zip audit passed (${#REQUIRED[@]} required entries present, nothing unexpected)"

echo ""
echo "Zip: $ZIP"
echo "Install it with:"
echo "  rm -f ~/.local/share/gnome-shell/extensions/$UUID   # unlink the dev symlink FIRST"
echo "  gnome-extensions install --force --print-uuid $ZIP"
echo "  gnome-extensions enable $UUID"
echo "Note: do not install the zip over the dev symlink: gnome-extensions"
echo "install --force empties the symlink target (your checkout!) before"
echo "replacing the link (observed on gnome-extensions 51.1)."
echo "Restore the dev symlink afterwards with:  ./scripts/install-dev.sh"
