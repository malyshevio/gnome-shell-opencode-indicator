# OpenCode Limits — GNOME Shell extension

A GNOME Shell panel extension that shows your **OpenCode Go usage limits** —
5-hour (rolling), weekly, and monthly — at a glance. Clicking the panel icon
opens a popup with three progress bars modeled on the OpenCode Console
dashboard, each with its status and reset countdown.

> Status: **implemented — milestones M1–M4 accepted, M5 (release readiness) in
> progress.** Supported targets: GNOME Shell 45–51, UI in English. Live-tested
> on GNOME Shell 51 (Wayland); see the platform note in [Notes](#notes).

## Goals

1. **Panel indicator** — always visible status icon for OpenCode Go usage; the
   icon follows the tightest limit's warning/critical colour.
2. **Popup on click** — three progress bars (5-hour / weekly / monthly), each
   with `ok` / `rate-limited` status and a reset countdown, visually close to
   the OpenCode Console. Bars show **consumption** by default (`N% used`, fill
   = percent used); the "Show consumption" switch flips them to the remaining
   view (`N% left`).
3. **Preferences window** (GTK4/libadwaita):
   - **"Sign in with OpenCode…"** — the OpenCode CLI's browser device flow: the
     Console page approves a one-time code and the extension keeps the session
     refreshed; no manual key needed;
   - API key entry (`Adw.PasswordEntryRow`, stored in GSettings) as an explicit
     override;
   - **auto-detection** of the key from a local OpenCode installation
     (`auth.json` → the local service's credential store → legacy
     `account.json`);
   - polling interval (default 5 min, floor 1 min) and display options.
4. **Reliable data source** — the official usage endpoint
   `GET https://opencode.ai/inference/go/v1/usage` (Bearer key), polled with
   timeouts and exponential backoff. See
   [docs/research/opencode-api.md](docs/research/opencode-api.md).
5. **Fast development loop** — minimal session restarts: a nested shell for JS
   changes, reload/disable-enable for prefs, stylesheet and settings edits. See
   [docs/research/gnome-shell.md](docs/research/gnome-shell.md).

### Non-goals

- Zen **balance** and the "Use balance" toggle — no public API exists
  (console-only), so they cannot be shown.
- Models list, chat, or anything beyond the three usage meters.

## Install

The extension UUID is `opencode-limits@malyshevio.github.io` in every path.

**First install only:** a freshly installed extension is discovered when the
shell starts. Log out and back in once (or reboot) after installing; afterwards
the extension is known to the session and can be disabled/enabled at will.

### 1. extensions.gnome.org / Extension Manager (GUI)

Once the extension is published, open its page on
<https://extensions.gnome.org>, or find it in **Extension Manager**, and turn
it on there. Extension Manager can also enable, disable and remove the
extension from its *Installed* page.

Extension Manager does not currently install local zip files; to try an
unpublished build, use the command line below.

### 2. Command line, from the zip

```bash
gnome-extensions install --force dist/opencode-limits@malyshevio.github.io.shell-extension.zip
gnome-extensions enable opencode-limits@malyshevio.github.io
```

`dist/` only exists after a build — see *From a git checkout* below, or use the
release zip you downloaded.

> **Development symlink warning:** if
> `~/.local/share/gnome-shell/extensions/opencode-limits@malyshevio.github.io`
> is a symlink into a git checkout, remove it **before** installing a zip —
> the installer empties the symlink target (your checkout!) before replacing
> the link:
>
> ```bash
> rm -f ~/.local/share/gnome-shell/extensions/opencode-limits@malyshevio.github.io
> ```

### 3. From a git checkout (development)

```bash
git clone https://github.com/malyshevio/gnome-shell-opencode-indicator
cd gnome-shell-opencode-indicator
./scripts/install-dev.sh
gnome-extensions enable opencode-limits@malyshevio.github.io
```

`install-dev.sh` symlinks this checkout into
`~/.local/share/gnome-shell/extensions/` and compiles the GSettings schema in
place, so edits are live after a reload. Then log out and back in once for
first discovery.

To build a distributable zip instead, run `./scripts/pack.sh` (it ships `lib/`
and audits the archive). Never use plain `gnome-extensions pack extension/`: it
omits `lib/` and the resulting zip cannot load.

## Settings reference

Settings live in GSettings (schema id
`org.gnome.shell.extensions.opencode-limits`, path
`/org/gnome/shell/extensions/opencode-limits/`). All seven keys:

| Key | Type | Default | Preferences UI | Meaning |
|---|---|---|---|---|
| `api-key` | string | empty | *API key* → **API key** | Manually pasted personal API key. Overrides every other source. |
| `polling-interval` | int, 60–3600 | `300` | *Polling* → **Polling interval (seconds)** | Poll cadence in seconds. Changes apply immediately. |
| `key-auto-detect` | boolean | `true` | *API key* → **Auto-detect API key** | Allows the local-installation key sources. Does not affect a manual key or a signed-in session. |
| `show-consumption` | boolean | `true` | *Display* → **Show consumption** | On: bars fill by percent used and show `N% used`. Off: bars fill by remaining percent and show `N% left`. |
| `oauth-access-token` | string | empty | — (internal) | Access token of the signed-in session. Written last on sign-in. |
| `oauth-refresh-token` | string | empty | — (internal) | Refresh token of the signed-in session; its presence is what "signed in" means. |
| `oauth-expires-at` | int64 | `0` | — (internal) | Access-token expiry as epoch seconds (UTC); `0` = unknown. |

The three `oauth-*` keys are **internal session storage** written by the
sign-in flow. Do not edit them by hand — use the Preferences window.

Normal users only need the Preferences groups, which map to the keys as
follows:

| Group | Rows | Keys |
|---|---|---|
| **OpenCode account** | account state, *Sign in with OpenCode…*, *Sign out* | `oauth-*` |
| **API key** | *API key* password entry, *Auto-detect API key* switch | `api-key`, `key-auto-detect` |
| **Polling** | *Polling interval (seconds)* | `polling-interval` |
| **Display** | *Show consumption* | `show-consumption` |

Inspect the schema from a terminal (`--schemadir` is needed because extension
schemas are not in GLib's default search path):

```bash
SCHEMA_DIR="$HOME/.local/share/gnome-shell/extensions/opencode-limits@malyshevio.github.io/schemas"
gsettings --schemadir "$SCHEMA_DIR" list-keys org.gnome.shell.extensions.opencode-limits
gsettings --schemadir "$SCHEMA_DIR" get org.gnome.shell.extensions.opencode-limits polling-interval
```

The extension stores keys and session tokens only in GSettings (plain dconf),
reads the auto-detected key sources read-only, and never writes them to the
journal. `api-key` and the `oauth-*` values are secrets: do not paste them into
bug reports, logs or screenshots.

## Authentication

The extension can obtain a key three ways.

### 1. Manual API key (explicit override)

Create a personal or service-account key in the OpenCode Console
(<https://opencode.ai/console/account#api-keys>), then paste it into
**Preferences → API key**. It wins over every other source, including a
signed-in session.

### 2. Sign in with OpenCode (no key to paste)

**Preferences → OpenCode account → Sign in with OpenCode…** starts the same
browser approval flow the OpenCode CLI uses (a **device flow**, not a redirect
to a local listener): the browser opens the Console approval page, the
Preferences window shows the one-time code, and the extension polls until you
approve (the code expires after about 10 minutes; closing Preferences cancels
the attempt and stores nothing).

On approval the extension stores the session and refreshes it automatically
(let the access token expire and it is renewed with the refresh token, without
asking you). **Sign out** revokes the session on a best-effort basis and always
wipes the local tokens.

### 3. Auto-detect from a local OpenCode installation

With **Auto-detect API key** on (the default), the extension looks, in order,
at:

1. `~/.local/share/opencode/auth.json` → the `opencode-go` entry;
2. the local OpenCode service: its record is
   `~/.local/state/opencode/service.json`, whose URL serves
   `GET /api/credential` (HTTP Basic, like the CLI's own client);
3. `~/.local/share/opencode/account.json` (legacy, may be stale).

These files are read-only inputs; the extension never modifies them. If no
local OpenCode installation exists, this source simply finds nothing.

### Which one wins

**Manual key → signed-in session → auto-detected key.**

A signed-in session is authoritative: if the session is invalid the popup says
so and asks you to sign in again — it does not silently fall back to a
different key. The *Auto-detect API key* switch gates only the third step.

API keys expire and cannot be renewed by signing in: create a new key in the
Console. Session tokens are refreshed automatically; if a session is rejected,
sign in again.

## Troubleshooting

### The extension is not listed after installing

Fresh installs are discovered only when the shell starts. Log out and back in
once, then check that the shell knows the extension and enable it:

```bash
gnome-extensions list | grep opencode-limits
gnome-extensions enable opencode-limits@malyshevio.github.io
```

### The indicator disappears while the screen is locked

This is GNOME Shell behaviour, not an extension failure. GNOME Shell 48 and
newer suspends extensions while the lock screen is active — including the
screen shield that comes up after the screen has been idle for a while, even
when password locking is turned off — and re-enables them on unlock. While the
shield is up, `gnome-extensions info opencode-limits@malyshevio.github.io`
still lists the extension as enabled, the extension's settings are untouched
and no error is recorded; the indicator is simply not running. It comes back by
itself on the first input after unlock.

If it does not come back, re-enable it and check the log:

```bash
gnome-extensions disable opencode-limits@malyshevio.github.io
gnome-extensions enable opencode-limits@malyshevio.github.io
journalctl -f -o cat /usr/bin/gnome-shell | grep -E 'opencode|JS ERROR'
```

(From a git checkout, `./scripts/reload.sh` does the same disable/enable.)

### "No API key configured"

No usable key was found. Paste a key in **Preferences → API key**, sign in via
**OpenCode account**, or — if you have a local OpenCode installation — make sure
**Auto-detect API key** is on. The popup's hint points at the same remedy.

### "Key expired or invalid"

The key was rejected by OpenCode (HTTP 401, `api_key_expired`). Keys cannot be
renewed: create a new one in the Console
(<https://opencode.ai/console/account#api-keys>) and paste it in Preferences.
Signing in does not renew a pasted key. For an auto-detected key, update the
local OpenCode installation or paste a key instead.

### "Sign-in expired or invalid"

The signed-in session was rejected and cannot be refreshed. Open **Preferences →
OpenCode account** and use *Sign in with OpenCode…* again; sign out first if the
row does not return to *Not signed in*.

### "OpenCode Go subscription required"

The key is valid but is not covered by an OpenCode Go plan (or the plan lapsed)
— see <https://opencode.ai/docs/go>.

### "Network error" — offline and backoff

The request failed or timed out. Polling continues automatically: the first
failure keeps the normal interval, each further consecutive failure doubles the
delay, up to a 30-minute ceiling, and a success resets it. Opening the popup
requests a refresh at most once a minute, so a click is never a poll loop. The
popup keeps the last known bars and says *Showing last data* when it has a
cached answer. No action is needed.

"Service error" means the server answered with an HTTP error; "Unexpected
server response" means the payload could not be parsed — both retry on the same
backoff schedule.

### Logs

The extension logs only its own enable/disable lines; no key or token material
is ever written. Watch the shell log (and the preferences process) with:

```bash
journalctl -f -o cat /usr/bin/gnome-shell
journalctl -f -o cat /usr/bin/gjs
```

Filter for this extension with
`grep -E 'opencode|JS ERROR'`. Redact any key material before sharing a log.

### Reset settings

A single key can be read or reset the same way (this resets the polling
interval to its default of 5 minutes; substitute any key from the table):

```bash
SCHEMA_DIR="$HOME/.local/share/gnome-shell/extensions/opencode-limits@malyshevio.github.io/schemas"
gsettings --schemadir "$SCHEMA_DIR" reset org.gnome.shell.extensions.opencode-limits polling-interval
```

Do not reset `api-key` or the `oauth-*` keys unless you want to erase the stored
credentials — see [Uninstall](#uninstall) for erasing everything.

## Uninstall

1. **(Optional) Erase the stored credentials and settings** while the extension
   is still installed, because the schema ships inside the extension directory:

   ```bash
   SCHEMA_DIR="$HOME/.local/share/gnome-shell/extensions/opencode-limits@malyshevio.github.io/schemas"
   gsettings --schemadir "$SCHEMA_DIR" reset-recursively org.gnome.shell.extensions.opencode-limits
   ```

   If the extension is already gone, reset the same dconf path without a schema:

   ```bash
   dconf reset -f /org/gnome/shell/extensions/opencode-limits/
   ```

2. **Disable and uninstall:**

   ```bash
   gnome-extensions disable opencode-limits@malyshevio.github.io
   gnome-extensions uninstall opencode-limits@malyshevio.github.io
   ```

   The same is available from **Extension Manager** (*Installed* page →
   uninstall). If the extension was installed by hand, removing its directory
   has the same effect:

   ```bash
   rm -rf ~/.local/share/gnome-shell/extensions/opencode-limits@malyshevio.github.io
   ```

## Project map

```
gnome-shell-opencode-indicator/
├── AGENTS.md                  # agent workflow & conventions (source of truth)
├── README.md                  # user docs + project overview ← you are here
├── ROADMAP.md                 # milestones & acceptance criteria (planner-owned)
├── CHANGELOG.md               # user-visible changes (Keep a Changelog)
├── LICENSE                    # full GNU GPL v3 text (GPL-3.0-or-later)
├── docs/
│   ├── research/
│   │   ├── opencode-api.md    # usage API contract, auth, key sources (verified)
│   │   └── gnome-shell.md     # platform facts, dev loop, gotchas (verified)
│   ├── planning/
│   │   └── architecture.md    # architecture decisions A1–A14 (planner-owned)
│   └── sprints/
│       └── sprint-NNN.md      # sprint plans & verdicts (sprint-planner-owned)
├── extension/                 # GNOME Shell extension source (pack root)
│   ├── metadata.json          # uuid, shell-version 45–51, settings-schema
│   ├── extension.js           # indicator + popup + polling (no Gtk/Adw!)
│   ├── prefs.js               # preferences window (no St/Clutter!)
│   ├── stylesheet.css         # bar, status, icon and tooltip styles
│   ├── lib/
│   │   ├── client.js          # Soup 3 client: usage + token requests, timeouts
│   │   ├── keys.js            # key resolver: settings → session → auto-detect
│   │   ├── oauth.js           # token store, refresh/rotation, revoke-and-wipe
│   │   ├── signin.js          # device-flow sign-in + account row model
│   │   └── usage.js           # parsing, backoff, bar/countdown/tooltip text
│   └── schemas/               # GSettings schema (7 keys)
├── scripts/                   # dev loop helpers
│   ├── install-dev.sh         # symlink the checkout + compile schemas
│   ├── reload.sh              # disable/enable + GetExtensionErrors check
│   ├── devkit.sh              # nested shell session for JS changes
│   └── pack.sh                # audited zip (ships lib/ + LICENSE) — the packaging path
├── tests/                     # gjs -m suites + key-resolver fixtures (never shipped)
│   ├── usage-test.js          # bars, countdown, hints, backoff, tooltip
│   ├── keys-test.js           # resolver chain over fixtures
│   ├── oauth-test.js          # token store + refresh/rotation rules
│   ├── oauth-manager-test.js  # shell-side token manager
│   ├── signin-test.js         # device flow over mock HTTP
│   ├── prefs-account-test.js  # account row model/strings
│   ├── client-live-test.js    # live smoke test (needs a real key; not in CI)
│   └── fixtures/keys/         # auth.json / account.json / service.json stubs
└── .opencode/
    ├── agents/                # workflow roles
    │   ├── planner.md         # research, ROADMAP.md, verification
    │   ├── sprint-planner.md  # roadmap milestone → docs/sprints/sprint-NNN.md
    │   └── coder.md           # implements sprint tasks
    └── commands/
        └── sprint.md          # /sprint — one full workflow cycle
```

### Ownership at a glance

| Area | Owner | Notes |
|---|---|---|
| `ROADMAP.md`, `docs/research/**`, `docs/planning/**` | planner | research-backed, verified claims only |
| `docs/sprints/**` | sprint-planner | ordered tasks + acceptance criteria |
| `extension/**`, `scripts/**`, `tests/**` | coder | GNOME 45–51 ESM/GJS, no build step |

## How it works

```
auth source ──► extension ──► GET opencode.ai/inference/go/v1/usage
 (manual key,  ────────────► { usage: { rolling, weekly, monthly } }
  sign-in session,           ──► popup: 3 bars (used % by default;
  auto-detected key)             switchable to remaining %), status colour,
                                 reset countdown
```

- `percent` from the API is **used** (0–100). With **Show consumption** on
  (default) the bars fill by percent used and show `N% used`; off, they fill by
  the remaining percentage and show `N% left`.
- Bar colour: amber from 70 % used, red from 90 % used; a `rate-limited`
  window is always red. The panel icon follows the tightest window.
- `rolling` = 5-hour window (20 % of the monthly allowance, starts at first
  use), `weekly` (50 %, resets Monday 00:00 UTC), `monthly` (resets with the
  paid period).

## Development

No build step: plain GJS ESM. `./scripts/pack.sh` produces the installable zip
(it ships `lib/` and audits the contents; plain `gnome-extensions pack
extension/` omits `lib/` and produces a zip that cannot load — don't use it).
The loop that minimizes session restarts (all verified):

1. **CSS / prefs / settings changes** — no restart: re-enable the extension
   (`scripts/reload.sh`) or just reopen the Preferences window.
2. **JS changes** — `scripts/devkit.sh`: nested shell in a window
   (`dbus-run-session gnome-shell --devkit --wayland` on GNOME 49+;
   `--nested` on 45–48), enable the extension there, close and re-run the
   nested shell after edits. Your real session never restarts.
3. Optional in-session JS reload on the dev machine: community
   *Extension Reloader* (new-UUID copy trick, see research doc).
4. Full session re-login: last resort only (first-time extension discovery
   needs one).

Logs: `journalctl -f -o cat /usr/bin/gnome-shell` (and `… /usr/bin/gjs` for
prefs). Details and gotchas:
[docs/research/gnome-shell.md](docs/research/gnome-shell.md).

### Quickstart

```bash
./scripts/install-dev.sh     # symlink + compile schemas
./scripts/reload.sh          # disable/enable (styles, prefs, settings)
./scripts/devkit.sh          # JS changes: nested shell with a fresh ESM cache
```

## Roadmap

See [ROADMAP.md](ROADMAP.md) for milestones and acceptance criteria.
Workflow (planner → sprint-planner → coder → verify) is described in
[AGENTS.md](AGENTS.md) and runs via the `/sprint` OpenCode command.

| Phase | State |
|---|---|
| 1. OpenCode platform/API research | ✅ `docs/research/opencode-api.md` |
| 2. GNOME Shell platform research | ✅ `docs/research/gnome-shell.md` |
| 3. Implementation sprints | ✅ M1–M4 accepted · 🚧 M5 release readiness |

## AI assistance

This extension was developed with AI assistance; the author understands and
can justify every line of it. The code is small and conventional (7 ESM
modules, no build step, no generated code). Every non-obvious decision has
an evidence-backed record in [`docs/planning/architecture.md`](docs/planning/architecture.md)
and the per-task logs under `docs/sprints/`, and the behavior is covered by
548 offline test assertions plus a manual test matrix (see the sprint
records). Ask the author anything.

## License

GPL-3.0-or-later — see [LICENSE](LICENSE) for the full GNU GPL v3 text.
"Or later" is expressed by the SPDX headers in the source files.

Copyright (C) 2026 Ilya Malyshev.

## Notes

- **Published** on [extensions.gnome.org](https://extensions.gnome.org/extension/12256/opencode-limits/)
  as "OpenCode Limits" (`opencode-limits@malyshevio.github.io`).
- **Compatibility:** live-tested on GNOME Shell 51 (Wayland). GNOME Shell
  45–47 and X11 are compatibility-audited against the APIs but not
  live-verified — field reports are welcome.
- **Privacy:** requests go only to `opencode.ai`; the auto-detect key source
  may query the local OpenCode service at `127.0.0.1`. No telemetry, no
  clipboard access, and no key or token material in logs.
