# OpenCode Limits — GNOME Shell extension

A GNOME Shell panel extension that shows your **OpenCode Go usage limits** —
5-hour (rolling), weekly, and monthly — at a glance, with a popup of three
progress bars modeled on the OpenCode Console dashboard.

> Status: **research complete, implementation starting.** Supported targets:
> GNOME Shell 45–51 (Wayland + X11), UI in English.

## Goals

1. **Panel indicator** — always visible status icon for OpenCode Go usage.
2. **Popup on click** — three progress bars with **remaining** limit
   (5-hour / weekly / monthly), each with `ok` / `rate-limited` status and a
   reset countdown, visually close to the OpenCode Console.
3. **Preferences window** (GTK4/libadwaita):
   - **"Sign in with OpenCode…"** — OAuth 2.0 (PKCE) via the browser, like the
     OpenCode CLI does; no manual key needed (roadmap M3);
   - API key entry (`Adw.PasswordEntryRow`, stored in GSettings) as an
     explicit override;
   - **auto-detection** of the key from a local OpenCode installation
     (`~/.local/share/opencode/auth.json` → service credential store, verified
     live);
   - polling interval (default 5 min, floor 1 min) and display options.
4. **Reliable data source** — the official usage endpoint
   `GET https://opencode.ai/inference/go/v1/usage` (Bearer key), polled with
   timeouts and backoff. See [docs/research/opencode-api.md](docs/research/opencode-api.md).
5. **Fast development loop** — minimal session restarts: devkit nested shell
   for JS changes, hot reload for prefs and stylesheet. See
   [docs/research/gnome-shell.md](docs/research/gnome-shell.md).

### Non-goals

- Zen **balance** and the "Use balance" toggle — no public API exists
  (console-only), so they cannot be shown.
- Models list, chat, or anything beyond the three usage meters.

## Project map

```
gnome-shell-opencode-indicator/
├── AGENTS.md                  # agent workflow & conventions (source of truth)
├── README.md                  # goals, project map, quickstart ← you are here
├── ROADMAP.md                 # milestones & acceptance criteria (planner-owned)
├── docs/
│   ├── research/
│   │   ├── opencode-api.md    # Phase 1 ✅: usage API contract, auth, key sources
│   │   └── gnome-shell.md     # Phase 2 ✅: platform facts, dev loop, gotchas
│   ├── planning/
│   │   └── architecture.md    # architecture decisions (planner-owned)
│   └── sprints/
│       └── sprint-NNN.md      # sprint plans & verdicts (sprint-planner-owned)
├── extension/                 # GNOME Shell extension source (pack root)
│   ├── metadata.json          # uuid, shell-version 45–51, settings-schema
│   ├── extension.js           # indicator + popup + polling (no Gtk/Adw!)
│   ├── prefs.js               # preferences window (no St/Clutter!)
│   ├── stylesheet.css         # progress bars, indicator styles
│   ├── lib/                   # api client, key resolver, bar widget, formatter
│   └── schemas/               # GSettings schema (api-key, interval, display)
├── scripts/                   # dev loop helpers
│   ├── install-dev.sh         # link/compile schemas into ~/.local/share/…
│   ├── reload.sh              # disable/enable (+ checks) — fastest path
│   ├── devkit.sh              # nested shell session for JS changes
│   └── pack.sh                # gnome-extensions pack with --extra-source
└── .opencode/
    ├── agents/                # workflow roles
    │   ├── planner.md         # research, ROADMAP.md, verification
    │   ├── sprint-planner.md  # roadmap milestone → docs/sprints/sprint-NNN.md
    │   └── coder.md           # implements sprint tasks in extension/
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
 (OAuth session, ────────────► { usage: { rolling, weekly, monthly } }
  settings key, or           ──► popup: 3 progress bars (remaining %),
  local auth.json)              status color, reset countdown
```

- `percent` from the API is **used** (0–100); bars show **remaining**
  (`100 - percent`), like the console.
- `rolling` = 5-hour window (20% of monthly allowance, starts at first use),
  `weekly` (50%, resets Monday 00:00 UTC), `monthly` (resets with the paid
  period).

## Development

No build step: plain GJS ESM. `./scripts/pack.sh` produces the installable
zip (it ships `lib/` and audits the contents; plain
`gnome-extensions pack extension/` omits `lib/` since M2 — don't use it). The loop that minimizes session restarts (all verified):

1. **CSS / prefs / settings changes** — no restart: re-enable the extension
   (`scripts/reload.sh`) or just reopen the prefs window.
2. **JS changes** — `scripts/devkit.sh`: nested shell in a window
   (`dbus-run-session gnome-shell --devkit --wayland` on GNOME 49+;
   `--nested` on 45–48), enable the extension there, close and re-run the
   nested shell after edits. Your real session never restarts.
3. Optional in-session JS reload on the dev machine: community
   *Extension Reloader* (new-UUID copy trick, see research doc).
4. Full session re-login: last resort only (first-time extension discovery
   needs one).

Logs: `journalctl -f -o cat /usr/bin/gnome-shell` (and `… /usr/bin/gjs` for
prefs). Details and gotchas: [docs/research/gnome-shell.md](docs/research/gnome-shell.md).

### Quickstart (once implemented)

```bash
./scripts/install-dev.sh     # symlink + compile schemas
./scripts/reload.sh          # or: ./scripts/devkit.sh for JS changes
gnome-extensions enable opencode-limits@malyshevio.github.io
```

## Roadmap

See [ROADMAP.md](ROADMAP.md) for milestones and acceptance criteria.
Workflow (planner → sprint-planner → coder → verify) is described in
[AGENTS.md](AGENTS.md) and runs via the `/sprint` OpenCode command.

| Phase | State |
|---|---|
| 1. OpenCode platform/API research | ✅ `docs/research/opencode-api.md` |
| 2. GNOME Shell platform research | ✅ `docs/research/gnome-shell.md` |
| 3. Implementation sprints | ⬜ M1 scaffold → M2 data → M3 OAuth sign-in → M4 polish → M5 release |

## Notes

- **UUID/name** (`opencode-limits@malyshevio.github.io`, "OpenCode Limits")
  are provisional until publication.
- **Authorization works three ways** (see `docs/research/opencode-api.md`):
  reuse the local OpenCode login (`auth.json` / service store — verified),
  "Sign in with OpenCode" OAuth via the browser (like the CLI), or a manually
  pasted personal API key from
  <https://opencode.ai/console/account#api-keys>. Keys can expire (they cannot
  be renewed — create a new one). Tokens and keys never leave your machine
  except for requests to `opencode.ai`, and are never logged.
- License: planned GPL-3.0-or-later (EGO requirement).
