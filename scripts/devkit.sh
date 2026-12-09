#!/usr/bin/env bash
# devkit.sh — launch a nested GNOME Shell in a window for extension JS
# iteration. The nested shell is a fresh process: it re-reads extension.js
# (ESM cache makes disable/enable a no-op for JS) and discovers fresh installs.
# The real session is never restarted.
#
# Nested mode is probed at runtime: --devkit (GNOME 49+ builds that have it),
# then --nested (45-48), then plain --wayland (the --display-server help text
# claims nested is the default). A build where no nested window is possible
# (verified on Solus 51.1: --devkit/--nested unknown, plain --wayland starts a
# full display server and dies on logind seat conflict) makes this script exit
# non-zero with the last-resort fallbacks below.
# Never echoes secrets (it never reads settings values).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(dirname "$SCRIPT_DIR")"
UUID="opencode-limits@malyshevio.github.io"
EXT_LINK="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$UUID"

PROBE_LOG=""

run_probe() {
    local out rc=0
    out=$(gnome-shell "$@" --version 2>&1) || rc=$?
    if [ "$rc" -eq 0 ]; then
        PROBE_LOG+="  gnome-shell $* --version -> ACCEPTED (${out%%$'\n'*})"$'\n'
        return 0
    fi
    PROBE_LOG+="  gnome-shell $* --version -> REJECTED (exit $rc: ${out%%$'\n'*})"$'\n'
    return 1
}

print_fallback() {
    echo "Last-resort fallbacks (no nested window on this build):"
    echo "  1. gnome-shell-test-tool automation (Shell 50+):"
    echo "       gnome-shell-test-tool --headless --extension <zip> tests/test.js"
    echo "     (--devkit there forwards to gnome-shell --devkit and is rejected"
    echo "     on this build; --headless works)"
    echo "  2. headless smoke pattern (fresh shell process, no window at all):"
    echo "       dbus-run-session gnome-shell --headless --no-x11 \\"
    echo "         --virtual-monitor 1920x1080 --wayland --unsafe-mode"
    echo "     (extension discovery, enable/disable, GetExtensionErrors and"
    echo "     org.gnome.Shell.Screenshot all work in it)"
    echo "  3. one real-session re-login (last resort)."
}

echo "=== devkit.sh: probing gnome-shell nested-launch flags"

MODE=""
SHELL_ARGS=()
if run_probe --devkit; then
    MODE="--devkit --wayland"
    SHELL_ARGS=(--devkit --wayland)
elif run_probe --nested; then
    MODE="--nested --wayland"
    SHELL_ARGS=(--nested --wayland)
elif run_probe --wayland; then
    MODE="--wayland (nested by default per --display-server help text)"
    SHELL_ARGS=(--wayland)
fi

printf '%s' "$PROBE_LOG"

if [ -z "$MODE" ]; then
    echo "=== FAIL: $(gnome-shell --version 2>&1 || echo gnome-shell) accepts none of the nested-launch flags."
    print_fallback
    exit 1
fi

echo "=== mode chosen: $MODE"

if [ ! -e "$EXT_LINK" ]; then
    echo "WARN: $EXT_LINK not found — the nested shell will not discover $UUID."
    echo "      Run ./scripts/install-dev.sh first."
fi

# Debug logging inside the nested shell. GNOME_SHELL_EXTENSIONS_PATH is
# exported per the dev-loop plan; discovery actually goes through the
# ~/.local/... symlink (this build's shell never reads the variable).
export G_MESSAGES_DEBUG=all
export SHELL_DEBUG=all
export GNOME_SHELL_EXTENSIONS_PATH="$REPO_ROOT"

LOG=$(mktemp "${TMPDIR:-/tmp}/opencode-devkit-log.XXXXXX")
echo "=== launching: dbus-run-session gnome-shell ${SHELL_ARGS[*]}"
echo "    (full debug log: $LOG)"
echo "Inside the nested shell (fresh process = fresh JS + first discovery):"
echo "  gnome-extensions enable $UUID"
echo "Close the nested window (or Ctrl+C here) to exit."
echo "Re-run this script after every extension.js edit — disable/enable does"
echo "NOT re-read JS (ESM cache)."

rc=0
dbus-run-session gnome-shell "${SHELL_ARGS[@]}" > >(tee "$LOG") 2>&1 &
PID=$!

# A build that cannot nest dies at startup: it starts a full display server
# and loses the logind seat ("Failed to take control of the session: EBUSY").
alive=1
for ((i = 0; i < 12; i++)); do
    if ! kill -0 "$PID" 2>/dev/null; then
        alive=0
        break
    fi
    sleep 0.5
done

if [ "$alive" = 0 ]; then
    wait "$PID" || rc=$?
    sleep 0.5 # let tee flush
    REASON=$(grep -m1 -E 'Failed to setup|ERROR' "$LOG" || true)
    PROBE_LOG+="  launch probe: dbus-run-session gnome-shell ${SHELL_ARGS[*]} -> FAILED (exit $rc${REASON:+: $REASON})"$'\n'
    echo
    echo "=== probe log (complete)"
    printf '%s' "$PROBE_LOG"
    echo "=== FAIL: the nested shell exited at startup (exit $rc) — a nested"
    echo "    GNOME Shell window is not possible on this build (GNOME 50+"
    echo "    removed nested mode; this build also lacks --devkit)."
    print_fallback
    exit 1
fi

echo "=== nested shell is up (a desktop window should be visible on your screen)."
wait "$PID" || rc=$?
if [ "$rc" -eq 0 ]; then
    echo "=== nested shell exited normally."
else
    echo "=== FAIL: nested shell exited with code $rc" >&2
fi
exit "$rc"
