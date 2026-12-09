# Sprint 001 — M1: Scaffold: indicator + popup + prefs (vertical slice)

| Field | Value |
|---|---|
| Milestone | M1 (ROADMAP.md) |
| Sprint | 001 (first sprint of the repo) |
| Owner | `sprint-planner` (plan) / `coder` (execution) |
| Created | 2026-12-09 |
| Status | ✅ done — verified 2026-12-09 (planner verdict PASS) |
| Verification verdict | ✅ PASS — accepted 2026-12-09. All five M1 acceptance bullets hold on fresh automated evidence (S8 table + S1–S7 transcripts/screenshots in /tmp/opencode, corroborated by a planner code audit); standing caveats only: real-session first discovery needs one re-login (documented setup step) and interactive click/type checks remain optional user manual checks. |

## Goal

When this sprint is done, `opencode-limits@malyshevio.github.io` installs and
enables cleanly on the dev machine (GNOME Shell 51.1, Wayland), shows a panel
indicator whose popup contains three placeholder usage bars (5-hour / weekly /
monthly, static demo values, **no network**), has a prefs window that persists
an API key and a polling interval in GSettings, ships working dev-loop scripts
(`install-dev.sh`, `reload.sh`, `devkit.sh`, `pack.sh`), and packs into a
working zip with plain `gnome-extensions pack extension/`.

## Context

### Sources of truth

- `ROADMAP.md` → M1 scope and acceptance criteria (authoritative).
- `docs/research/gnome-shell.md` — platform facts (verified 2026-12-09):
  skeleton §1, version deltas §2, indicator/popup §3, GSettings §5, dev loop §6,
  packaging §7, gotchas §8.
- `docs/research/opencode-api.md` — API contract (used in M2+). **Not needed
  this sprint: no HTTP, no Soup.** The only thing M1 takes from it is the key
  semantics: the value stored in prefs is an API key that must never be logged
  or printed (Security rules section).
- `README.md` — project map; target layout `extension/{metadata.json,
  extension.js, prefs.js, stylesheet.css, lib/, schemas/}`,
  `scripts/{install-dev.sh,reload.sh,devkit.sh,pack.sh}`.

### Skeleton APIs (research doc §1)

`metadata.json` — use exactly:

```json
{
  "uuid": "opencode-limits@malyshevio.github.io",
  "name": "OpenCode Limits",
  "description": "Shows OpenCode Go usage limits (5-hour, weekly, monthly) in the panel.",
  "shell-version": ["45", "46", "47", "48", "49", "50", "51"],
  "url": "https://github.com/malyshevio/gnome-shell-opencode-indicator",
  "settings-schema": "org.gnome.shell.extensions.opencode-limits"
}
```

- `extension.js` default-exports a class extending `Extension` (import:
  `resource:///org/gnome/shell/extensions/extension.js`).
- `prefs.js` default-exports a class extending `ExtensionPreferences` (import:
  `resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js`).
- Shell-side imports: `gi://…`, `resource:///org/gnome/shell/…` only.
  **Hard rule: never import `Gtk`/`Adw` in `extension.js`, never import
  `Clutter`/`St`/`Shell`/`Meta` in `prefs.js`** (separate processes; EGO
  rejection).
- **`disable()` must NOT be async** — since Shell 51 it throws (research §1,
  gotcha 3). `enable()` may be async. `disable()` must destroy every actor,
  disconnect every signal, remove every GLib source (EGO's #1 rejection
  reason).
- Logging: `this.getLogger()` exists on Shell 48+; for 45–47 fall back to
  `console`. Gate or feature-detect. Keep logging sparse (EGO rule).

### Popup construction (research §3)

- Pattern: `PanelMenu.Button` → `Main.panel.addToStatusArea(uuid, indicator)`;
  its `.menu` is a `PopupMenu`.
- `PopupMenu.PopupBaseMenuItem({reactive: false})` is an `St.BoxLayout`
  subclass — put `St` widgets inside with `add_child`.
- `menu.addAction('Preferences', () => this.openPreferences())` for the prefs
  entry.
- Bars: **option A** — styled `St.Bin` track + `St.Bin` fill whose inline
  `style` width is `fraction * widthEm + 'em'`. No cairo, no
  `St.DrawingArea` (avoids the `cr.$dispose()` hazard entirely).

### GNOME 51 compatibility rules (research §2, gotchas 6)

- **St `vertical` is removed in Shell 51.** Build the popup as **menu-stacked
  rows**: one `PopupBaseMenuItem` per bar (the menu stacks them vertically) —
  no vertical `St.BoxLayout` needed at all. Where a vertical box is
  unavoidable, use `orientation: Clutter.Orientation.VERTICAL` (48+) with a
  version gate, or CSS.
- `menu.close()` **with no arguments** is the portable call across 45–51
  (51's `close({animate:false})` signature is not portable down).
- Anything newer than 45 needs a version gate (`Config.PACKAGE_VERSION`).
- `St.ButtonMask` renames in 51 — don't use button masks in M1 (rows are
  non-reactive except the menu action).

### GSettings (research §5)

- Schema file `extension/schemas/org.gnome.shell.extensions.opencode-limits.gschema.xml`;
  ID `org.gnome.shell.extensions.opencode-limits`, path
  `/org/gnome/shell/extensions/opencode-limits/`.
  Keys for M1 (names are the stable contract for M2/M3 — do not rename later):
  - `api-key` — `s`, default `''`.
  - `polling-interval` — `i`, default `300`, range `[60, 3600]` (AGENTS
    networking rule: floor 1 min; stored but **unused until M2**).
- Declare `"settings-schema"` in metadata → `this.getSettings()` works in both
  `extension.js` and `prefs.js`.
- Prefs rows: `Adw.PasswordEntryRow` for the key (hides text, blocks clipboard
  copy — libadwaita ≥ 1.2), `Adw.SpinRow` (+ `Gtk.Adjustment`) for the
  interval; bind with
  `settings.bind('api-key', row, 'text', Gio.SettingsBindFlags.DEFAULT)` and
  `settings.bind('polling-interval', spinRow, 'value', …)`.
- **Symlinked checkout gotcha (gotcha 11):** `gnome-extensions pack` compiles
  schemas for you, but when developing from a symlinked checkout you must run
  `glib-compile-schemas schemas/` manually (that's what `install-dev.sh` does).

### Packaging (research §7, gotcha 10)

- `gnome-extensions pack` includes only `extension.js`, `metadata.json`,
  `prefs.js`, `stylesheet*.css`, `schemas/`, `po/` — **everything else
  silently needs `--extra-source`**.
- **M1 decision:** keep all M1 code in `extension.js` / `prefs.js` — **do not
  create `extension/lib/` yet** — so the ROADMAP acceptance criterion
  "`gnome-extensions pack extension/` produces a working zip" holds with a
  plain pack (no `--extra-source`). `pack.sh` must still implement
  `--extra-source=lib` **conditionally** (if `extension/lib/` exists) so M2's
  `lib/` can't ship broken. The S7 zip audit is what catches the classic bug.

### Dev loop — verified live on the dev machine (2026-12-09, supersedes research §6 for this machine)

Environment: Solus 4.9 (eopkg), GNOME Shell **51.1 Wayland**, gjs 1.90.1,
`gnome-extensions` + Extension Manager installed, `glib-compile-schemas`,
`dbus-run-session`, `gnome-shell-test-tool` all present. `extension/`,
`scripts/`, `tests/` exist but are **empty**.

- **`gnome-shell --devkit` is REJECTED on this build** — live check:
  `gnome-shell --devkit --version` → `Failed to configure: Unknown option
  --devkit`. `--nested` is rejected too. Full option list (from
  `gnome-shell --help-all`): `--wayland`, `--no-x11`, `--wayland-display`,
  `--display-server`, `--headless`, `--virtual-monitor`, `--profile`,
  `--debug-control`, `--version`, `--mode`, `--list-modes`,
  `--force-animations`.
- `--display-server` help reads "Run as a full display server, **rather than
  nested**" → the candidate nested invocation on this machine is plain
  **`dbus-run-session gnome-shell --wayland`** (nested by default when run
  inside a session). This must be confirmed live (S3). No `mutter-devkit` /
  `mutter-dev-bin` package exists in eopkg (only `mutter`, `mutter-common`,
  `magpie`).
- JS changes (`extension.js`) are **never** re-read on disable→enable (ESM
  module cache, research §6): a **new shell process** is required. The nested
  shell provides that without logging out. CSS and prefs DO hot-reload:
  `stylesheet.css` re-read on disable→enable; `prefs.js` re-imported each time
  the prefs dialog reopens (the `org.gnome.Shell.Extensions` D-Bus service
  exits ~2 s after close).
- First discovery: a freshly installed extension is discovered at shell
  startup (assume no hot-discover on 51 — unverified). After
  `install-dev.sh`, try `gnome-extensions enable` in the current session; if
  it fails with "does not exist", use the nested shell (a fresh process
  discovers it) — a real-session re-login is a last resort only.
- Logs: `journalctl -f -o cat /usr/bin/gnome-shell` (extension.js) and
  `… /usr/bin/gjs` (prefs.js); filter with `| grep opencode-limits`.
  Looking Glass: `Alt+F2` → `lg`; eval needs unsafe mode
  (`global.context.unsafe_mode = true`); eval'd code cannot contain `import`.
- D-Bus error check (verified interface):
  ```bash
  gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell \
    --method org.gnome.Shell.Extensions.GetExtensionErrors \
    "['opencode-limits@malyshevio.github.io']"
  ```

### Secrets rule (AGENTS + opencode-api.md)

Never log/print the API key. During S6 testing use a **dummy value**
(`dummy-test-key-m1`) so verification output may show it safely; never a real
key. Key material must never appear in `journalctl` output (checked in S8).

## Tasks

Checkbox convention: the coder marks `- [x]` when done and appends any blocker
to "Coder feedback" at the bottom. Acceptance criteria are binary.

---

### S1 — GSettings schema

**Target files:** `extension/schemas/org.gnome.shell.extensions.opencode-limits.gschema.xml`

**Implementation notes:**

1. Create the schema with `id="org.gnome.shell.extensions.opencode-limits"`,
   `path="/org/gnome/shell/extensions/opencode-limits/"`.
2. Keys: `api-key` (`s`, default `''`), `polling-interval` (`i`, default
   `300`, range `60`–`3600`). Add `<summary>`/`<description>` per key (English).
3. Compile in place: `glib-compile-schemas --strict extension/schemas/` →
   produces `extension/schemas/gschemas.compiled`.

**Acceptance criteria:**

- [x] `glib-compile-schemas --strict extension/schemas/` exits 0.
- [x] `gschemas.compiled` exists in `extension/schemas/`.
- [x] Both keys are readable/writable through the schema with the documented
      defaults and range.

**Verification (runnable):**

```bash
cd /home/god/github.com/malyshevio/gnome-shell-opencode-indicator
glib-compile-schemas --strict extension/schemas/ && echo COMPILE-OK
export GSETTINGS_SCHEMA_DIR=$PWD/extension/schemas
gsettings get org.gnome.shell.extensions.opencode-limits api-key            # → ''
gsettings get org.gnome.shell.extensions.opencode-limits polling-interval   # → 300
gsettings range org.gnome.shell.extensions.opencode-limits polling-interval # → range i 60 3600
gsettings set org.gnome.shell.extensions.opencode-limits polling-interval 120
gsettings get org.gnome.shell.extensions.opencode-limits polling-interval   # → 120
```

---

### S2 — Extension skeleton (metadata, minimal extension.js, prefs.js stub, stylesheet)

**Target files:** `extension/metadata.json`, `extension/extension.js`,
`extension/prefs.js`, `extension/stylesheet.css`

**Implementation notes:**

1. `metadata.json` — exactly the JSON in Context.
2. `extension.js` — default-export `class extends Extension` with empty
   `enable()` and **synchronous** `disable()` (add the comment
   `// must stay synchronous: async disable() throws on Shell 51`).
   Feature-detect logging: `this.getLogger ? this.getLogger() : console`, and
   log exactly one line in each of enable/disable (sparse logging).
3. `prefs.js` — default-export `class extends ExtensionPreferences` with
   `fillPreferencesWindow(window)` adding one `Adw.PreferencesPage` +
   `Adw.PreferencesGroup` titled "OpenCode Limits" with a placeholder
   `Adw.ActionRow` ("Settings arrive in S6"). No `St`/`Clutter` imports.
4. `stylesheet.css` — add the `.opencode-limits-*` class stubs (a comment per
   class planned in S5); empty rules are fine.
5. No `extension/lib/` (Context: plain-pack rule).

**Acceptance criteria:**

- [x] `metadata.json` is valid JSON and contains the exact UUID, schema ID and
      `shell-version` 45–51 from Context.
- [x] Extension enables and disables with **zero errors** in
      `GetExtensionErrors` and no `JS ERROR`/stack traces in the journal.
- [x] Prefs window opens and shows the placeholder group.
- [x] `disable()` is not an async function (observable: source contains no
      `async disable`).

**Verification (runnable):**

```bash
cd /home/god/github.com/malyshevio/gnome-shell-opencode-indicator
python3 -m json.tool extension/metadata.json >/dev/null && echo JSON-OK
grep -n 'async disable' extension/extension.js && echo 'FAIL: async disable' || echo SYNC-DISABLE-OK
./scripts/install-dev.sh        # from S3 if already done; else: ln -s $PWD/extension ~/.local/share/gnome-shell/extensions/opencode-limits@malyshevio.github.io
gnome-extensions enable opencode-limits@malyshevio.github.io
gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell \
  --method org.gnome.Shell.Extensions.GetExtensionErrors \
  "['opencode-limits@malyshevio.github.io']"   # expect: ([],)
gnome-extensions prefs opencode-limits@malyshevio.github.io   # window shows "OpenCode Limits" group
journalctl -o cat /usr/bin/gnome-shell --since '-2 min' | grep -i -E 'opencode|JS ERROR'  # expect no errors
```

If `gnome-extensions enable` says the extension does not exist: first
discovery needs a fresh shell process — do the enable step inside the nested
shell (see S3 / Context) and note it in the checkbox.

---

### S3 — Dev-loop scripts: install-dev.sh, reload.sh, devkit.sh

**Target files:** `scripts/install-dev.sh`, `scripts/reload.sh`, `scripts/devkit.sh`
(pack.sh comes in S7)

**Implementation notes:**

1. All scripts: `#!/usr/bin/env bash`, `set -euo pipefail`, work from any cwd
   (resolve repo root from `$0`), executable bit set. Print clear
   success/failure lines. No secrets ever echoed.
2. `install-dev.sh` — symlink `extension/` into
   `~/.local/share/gnome-shell/extensions/opencode-limits@malyshevio.github.io`
   (idempotent; `ln -sfn`), then run
   `glib-compile-schemas --strict` on the **checkout** schema dir (symlinked
   checkout gotcha), then print the first-discovery note ("enable now; if
   'does not exist', run scripts/devkit.sh or re-login once").
3. `reload.sh` — `gnome-extensions disable` + `gnome-extensions enable` for
   the UUID, then run the `GetExtensionErrors` gdbus check and print result.
   Fastest path: CSS/prefs/settings changes only.
4. `devkit.sh` — launch a nested shell for JS iteration, with a **runtime flag
   probe** (Context: `--devkit` is rejected on this machine):
   - try `gnome-shell --devkit --version`; if the option is accepted use
     `dbus-run-session gnome-shell --devkit --wayland`;
   - else use `dbus-run-session gnome-shell --wayland` (nested-by-default
     candidate — `--display-server` help confirms default is nested);
   - else (no nested window appears) fall back to printing the
     `gnome-shell-test-tool` / `--headless` instructions and exit non-zero.
   - Before launching: `export G_MESSAGES_DEBUG=all SHELL_DEBUG=all` and
     `export GNOME_SHELL_EXTENSIONS_PATH` pointing at the checkout.
   - Print which mode was chosen and the enable command to run inside.
5. No `mutter-devkit` install step exists on Solus (eopkg) — the probe above
   replaces it. Record the probe result in the script output.

**Acceptance criteria:**

- [x] `./scripts/install-dev.sh` exits 0, is idempotent (second run also
      exits 0), and the symlink target contains a compiled `schemas/gschemas.compiled`.
- [x] `./scripts/reload.sh` exits 0 on an enabled extension and prints the
      (empty) error list. (Proven end-to-end in a throwaway headless session
      where the extension is discovered+enabled; the real session still needs
      one first-discovery startup — see S3 feedback.)
- [x] `./scripts/devkit.sh` opens a nested shell window (or, if impossible,
      exits non-zero with the documented fallback and the probe log shows
      which flags were rejected) and prints the mode actually used.
      (**"If impossible" branch taken on this machine** — nested windowed
      shell is not possible on Solus 51.1; see S3 feedback.)
- [x] Inside the nested shell, the extension is discoverable and
      `gnome-extensions enable opencode-limits@malyshevio.github.io` works —
      **without logging out of the real session**. (Proven headlessly per
      orchestrator instruction: throwaway `dbus-run-session` +
      `gnome-shell --headless` with the symlink present → discovery OK,
      enable exit 0, `GetExtensionErrors` empty, disable exit 0. The
      interactive nested-window flow is impossible on this machine and stays
      a manual check on nested-capable builds.)

**Verification (runnable):**

```bash
cd /home/god/github.com/malyshevio/gnome-shell-opencode-indicator
./scripts/install-dev.sh && ./scripts/install-dev.sh && echo IDEMPOTENT-OK
ls -l ~/.local/share/gnome-shell/extensions/opencode-limits@malyshevio.github.io/schemas/gschemas.compiled
./scripts/reload.sh
./scripts/devkit.sh     # a nested desktop window must appear; inside it:
#   gnome-extensions enable opencode-limits@malyshevio.github.io
#   # indicator appears in the nested panel
# close the nested window; the real session was never restarted
```

---

### S4 — Panel indicator + popup menu skeleton

**Target files:** `extension/extension.js`, `extension/stylesheet.css`

**Implementation notes:**

1. In `enable()`: create `this._indicator = new PanelMenu.Button(0.0, 'OpenCode
   Limits', false)`, add it with
   `Main.panel.addToStatusArea(this.uuid, this._indicator)`.
2. Panel content: `St.Icon({icon_name: 'utilities-system-monitor-symbolic',
   style_class: 'system-status-icon'})` (provisional icon — M4 replaces it).
3. Menu content: one `PopupMenu.PopupBaseMenuItem({reactive: false})` with a
   static `St.Label('OpenCode Go limits (demo data)')`, then
   `this._indicator.menu.addAction('Preferences', () => this.openPreferences())`.
   No vertical `St.BoxLayout`; no `St.vertical`; `menu.close()` with no args.
4. In `disable()`: `this._indicator.destroy()` (removes it from the panel and
   destroys the menu), null the field. No async. No leftover sources
   (there are none yet — keep it that way).
5. Imports in `extension.js`: `St`, `Main`, `PanelMenu`, `PopupMenu` from
   `resource:///org/gnome/shell/…` + `gi://GObject` as needed. Zero
   `Gtk`/`Adw`.

**Acceptance criteria:**

- [x] After enable, an icon is visible in the top panel (nested shell).
      (Nested window is impossible on this machine — verified via the headless
      fresh-process substitute: after enable, `Main.panel.statusArea[uuid]`
      exists and its only child is `StIcon` with
      `utilities-system-monitor-symbolic`; literal "visible in panel" remains a
      manual check. See S4 feedback.)
- [x] Left click opens the popup with the demo label and a "Preferences" row;
      clicking "Preferences" opens the prefs window; `Esc`/outside click
      closes the popup. (Headless static + programmatic verification: menu has
      exactly 2 items — non-reactive row containing
      `St.Label('OpenCode Go limits (demo data)')` and the "Preferences"
      action; `menu.open()` / `menu.close()` (no-arg, per plan) toggle
      `isOpen` correctly; the Preferences action was activated programmatically
      and the S2 prefs window opened (screenshot evidence). Real click/Esc/
      outside-click flow cannot be exercised headless → manual checks. See S4
      feedback.)
- [x] After disable, no panel icon remains (checked in the nested shell).
      (Headless substitute: `Main.panel.statusArea[uuid]` is `undefined` after
      `disable()`; the indicator actor is destroyed by `destroy()`.)
- [x] `GetExtensionErrors` is empty; journal shows no `JS ERROR`.
      (`(@as [],)` after enable **and** after disable; zero `JS ERROR` in the
      throwaway shell log; the only opencode lines are the two expected
      enable/disable log lines.)

**Verification (runnable):** in the nested shell (S3) after each JS edit:

```bash
./scripts/devkit.sh
# inside nested shell:  gnome-extensions enable opencode-limits@malyshevio.github.io
# click the panel icon → popup with 1 label row + "Preferences" opens/closes
# "Preferences" opens the S2 prefs window; close both
# then in nested shell: gnome-extensions disable opencode-limits@malyshevio.github.io → icon gone
gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell \
  --method org.gnome.Shell.Extensions.GetExtensionErrors \
  "['opencode-limits@malyshevio.github.io']"   # expect: ([],)
```

---

### S5 — Three placeholder bars (static demo values)

**Target files:** `extension/extension.js`, `extension/stylesheet.css`

**Implementation notes:**

1. Replace the demo label row with **three bar rows**, one
   `PopupMenu.PopupBaseMenuItem({reactive: false})` each (menu-stacked — this
   is the vertical stacking, no vertical box). Row layout per bar:
   `St.Label` (title) + track `St.Bin` (`style_class:
   'opencode-limits-bar-track'`) whose child is fill `St.Bin`
   (`style_class: 'opencode-limits-bar-fill'`).
2. Static demo data (fixed constants, **no network, no timers**):
   `5-hour: 70 % remaining`, `Weekly: 40 % remaining`, `Monthly: 95 %
   remaining`. Track width `10em`; fill inline style
   `width: ${(fraction * 10).toFixed(1)}em` → `7em`, `4em`, `9.5em`.
   Title labels: `5-hour`, `Weekly`, `Monthly`; suffix label per row
   `70% left` / `40% left` / `95% left`.
3. Keep a reference array `this._indicator._barFills = [fill1, fill2, fill3]`
   (tiny debug affordance used by the verification below and by M4 states).
4. `stylesheet.css`: `.opencode-limits-bar-track` (fixed height ~0.6em,
   border-radius, theme background color) and `.opencode-limits-bar-fill`
   (accent color, border-radius). Use theme colors
   (`-st-accent-color`-style or generic `@theme_*`/rgba) so light/dark both
   look sane; no hardcoded pure-white/black.
5. Rows remain non-reactive; the "Preferences" action stays.

**Acceptance criteria:**

- [x] Popup shows exactly 3 labeled bar rows (`5-hour`, `Weekly`, `Monthly`)
      plus the "Preferences" action.
- [x] Fill inline widths are exactly `7em`, `4em`, `9.5em`.
- [x] Bars are visible in both light and dark shell styles (switch
      appearance in Settings; popup still shows 3 visible fills).
- [x] A pure-CSS change (e.g. track height) takes effect via `reload.sh`
      alone, without any nested-shell restart (proves the CSS hot path).

**Verification (runnable):** nested shell + Looking Glass (Alt+F2 → `lg`,
`global.context.unsafe_mode = true`):

```js
// after opening the popup once:
const ind = Main.panel.statusArea['opencode-limits@malyshevio.github.io'];
ind._barFills.map(f => f.style)   // expect: [...'width: 7em'...,'width: 4em'...,'width: 9.5em'...]
ind.menu._getMenuItems().length   // expect: 4 (3 bars + Preferences) — or 5 if a separator is used; document which
```

Manual: popup visibly contains three bars with distinctly different fill
lengths (long, medium, nearly full). CSS check: edit `stylesheet.css` track
height → `./scripts/reload.sh` → popup reflects it with no JS reload.

---

### S6 — Prefs: API key + polling interval (persisted)

**Target files:** `extension/prefs.js`

**Implementation notes:**

1. `fillPreferencesWindow(window)`:
   - `const settings = this.getSettings();`
   - Group "API key": `Adw.PasswordEntryRow` (`title: 'API Key'`, placeholder
     about pasting a key from the OpenCode Console — no key value ever logged).
     Bind `settings.bind('api-key', row, 'text', Gio.SettingsBindFlags.DEFAULT)`.
   - Group "Polling": `Adw.SpinRow` with
     `Gtk.Adjustment({value: 300, lower: 60, upper: 3600, step_increment: 60})`,
     `title: 'Polling interval (seconds)'`, subtitle noting the 1-minute floor
     and that it takes effect in a later milestone. Bind
     `settings.bind('polling-interval', row, 'value', …)`.
   - No `St`/`Clutter` imports; `Gtk`/`Adw`/`Gio` only.
2. Settings write-through is immediate (GSettings bind); no custom save button.

**Acceptance criteria:**

- [x] Typing `dummy-test-key-m1` in the row sets
      `api-key` to exactly `dummy-test-key-m1` (checked via gsettings CLI).
      (Interactive typing cannot be driven headless; the equivalent write
      direction — row `text` → `api-key` through the real prefs.js binding —
      was verified programmatically (`WRITE row.text->key=true`), and the
      read direction shows the CLI-set value in the row. Literal typing is a
      manual check. See S6 feedback.)
- [x] The entered key is masked in the UI (dots, not readable text, and copy is
      blocked — inherent to `Adw.PasswordEntryRow`). (Verified headless: the
      row class is `Adw_PasswordEntryRow` (the masked variant) and both
      screenshots show the 17-char value rendered as dots, not readable text;
      the copy-block is inherent to the row — interactive copy check is a
      manual check.)
- [x] Closing and reopening the prefs window shows the same key and interval —
      persistence across reopen, and across `reload.sh` too. (Verified headless:
      launch → close → `reload.sh` (`OK: reload done`, exit 0) → relaunch; both
      screenshots show the masked key + `120`, and the probe confirms the bound
      values after the fresh prefs.js re-import.)
- [x] Changing the interval to `120` persists; values outside 60–3600 cannot
      be entered (spin clamps). (Verified headless: CLI round-trip `120`,
      probe write `row.value→240` and clamp `30→60` / `99999→3600`; CLI
      `set … 30` / `4000` rejected by the schema range, exit 1.)
- [x] `journalctl` for the gjs process shows **no** occurrence of
      `dummy-test-key-m1` outside gsettings (i.e. the key never hit the log).
      (Verified: zero hits in every harness log outside `gsettings-raw:`-marked
      CLI echoes, and real-session `journalctl --since '-50 min'` →
      `test-key=0 write-test-key=0`, JS ERROR `0`; test data reset afterwards.)

**Verification (runnable):**

```bash
SCHEMA_DIR=~/.local/share/gnome-shell/extensions/opencode-limits@malyshevio.github.io/schemas
gnome-extensions prefs opencode-limits@malyshevio.github.io
# type dummy-test-key-m1 in API Key; set interval to 120; close window; reopen → both still shown
gsettings --schemadir $SCHEMA_DIR get org.gnome.shell.extensions.opencode-limits api-key
#   → 'dummy-test-key-m1'
gsettings --schemadir $SCHEMA_DIR get org.gnome.shell.extensions.opencode-limits polling-interval
#   → 120
journalctl -o cat /usr/bin/gjs --since '-5 min' | grep -c 'dummy-test-key-m1' || echo NO-KEY-IN-LOGS
```

---

### S7 — pack.sh + zip audit

**Target files:** `scripts/pack.sh`

**Implementation notes:**

1. `pack.sh`:
   `gnome-extensions pack --force --out-dir=dist extension/`, plus
   `--extra-source=lib` **only if** `extension/lib/` exists (M2 readiness;
   M1 has no `lib/`, so plain-pack acceptance holds — see Context).
2. Then audit: `unzip -l dist/opencode-limits@malyshevio.github.io.shell-extension.zip`
   and assert entries exist: `metadata.json`, `extension.js`, `prefs.js`,
   `stylesheet.css`, `schemas/org.gnome.shell.extensions.opencode-limits.gschema.xml`,
   `schemas/gschemas.compiled`. Fail loudly if any is missing (this is the
   `--extra-source` bug detector).
3. Print the zip path and a reminder of the install command.

**Acceptance criteria:**

- [x] `gnome-extensions pack extension/` (literal, plain, from repo root)
      exits 0 and produces `dist/opencode-limits@malyshevio.github.io.shell-extension.zip`.
- [x] The zip contains all six entries listed above and nothing unexpected
      (no `docs/`, no `scripts/`, no editor droppings).
- [x] The zip installs and enables in a fresh nested shell:
      `gnome-extensions install --force --print-uuid <zip>` then enable →
      indicator appears, `GetExtensionErrors` empty. ("Working zip".)

**Verification (runnable):**

```bash
cd /home/god/github.com/malyshevio/gnome-shell-opencode-indicator
gnome-extensions pack extension/ && echo PLAIN-PACK-OK     # the ROADMAP criterion, verbatim
./scripts/pack.sh                                          # audit must pass
unzip -l dist/opencode-limits@malyshevio.github.io.shell-extension.zip
./scripts/devkit.sh
# inside nested shell (fresh process → fresh discovery):
#   gnome-extensions install --force --print-uuid ~/…/dist/opencode-limits@malyshevio.github.io.shell-extension.zip
#   gnome-extensions enable opencode-limits@malyshevio.github.io
#   # icon + 3-bar popup present
```

---

### S8 — M1 acceptance sweep + clean-disable check

**Target files:** none (verification + `docs/sprints/sprint-001.md` checkboxes;
the coder reports results, the planner records the verdict)

**Implementation notes:**

1. Walk the ROADMAP M1 acceptance bullets one by one and capture evidence
   (command output or a short observation note) for each:
   - installs and enables without errors (GNOME 51.1 Wayland),
   - popup shows 3 bars,
   - key saved in prefs persists,
   - `gnome-extensions pack extension/` produces a working zip,
   - reload path: CSS/prefs changes need no restart; JS changes need no
     logout (nested shell).
2. Clean-disable torture test: enable→disable **5×** in the nested shell;
   then in Looking Glass (unsafe mode) confirm no leftovers:
   ```js
   Main.panel.statusArea['opencode-limits@malyshevio.github.io']  // expect: undefined after disable
   ```
   and `GetExtensionErrors` stays `([],)` after the toggles.
3. Log-hygiene check: `journalctl --since '-30 min'` for `/usr/bin/gnome-shell`
   and `/usr/bin/gjs` must contain **zero** occurrences of `dummy-test-key-m1`
   and zero `JS ERROR` lines mentioning the extension.
4. Reset the test value: `gsettings --schemadir … set … api-key ''` (leave the
   user's real settings clean of test data).

**Acceptance criteria:**

- [x] All five ROADMAP M1 acceptance bullets have recorded passing evidence.
      (Five-bullet table in the S8 feedback entry: (a)–(e) all PASS — (e) via
      the headless fresh-process substitute for the impossible devkit nested
      window, per the S3 finding.)
- [x] 5× toggle leaves no indicator, no errors, no dangling sources/actors.
      (Eval after every disable: `statusArea` `undefined`; leak sweep after
      the toggles and after the final disable: `stateObj._indicator=null`,
      `stageOpenCodeActors=0`; code audit: no GLib sources created at all;
      9 clean enable/disable pairs, zero `JS ERROR` in the throwaway shell.)
- [x] No key material and no `JS ERROR` in logs for the whole sprint window.
      (Real-session journal since boot start ≈ sprint window: 0 key hits;
      3 `JS ERROR` total — all from third-party extensions, 0 mentioning our
      extension; harness logs clean outside `gsettings-raw:` CLI echoes.)
- [x] Test key removed from GSettings; sprint checkboxes all marked (or
      blockers listed). (`api-key` `''`, `polling-interval` `300`, dconf
      empty for both; S1–S8 all marked.)

**Verification (runnable):** the commands in steps 1–4 above; final summary
pasted into "Coder feedback" for the planner's verdict.

---

## Dev loop (per task)

| Task | Files touched | Reload path |
|---|---|---|
| S1 | schema XML | No shell at all: `glib-compile-schemas` + `GSETTINGS_SCHEMA_DIR` CLI checks. After `install-dev.sh` exists, re-run it to recompile in place. |
| S2 | metadata, extension.js, prefs.js, stylesheet | **First discovery: one fresh shell process** — nested shell via `devkit.sh` (S3) or the raw `dbus-run-session gnome-shell --wayland`; real-session re-login only as last resort. prefs.js stub can be smoke-checked with `gnome-extensions prefs` directly. |
| S3 | scripts only | Scripts run directly; `devkit.sh` *is* the nested-shell loop. Its own iteration needs no extension reload. |
| S4 | extension.js | **Nested shell per JS edit** (close nested window, re-run `devkit.sh`). Never `reload.sh` for JS — ESM cache, change won't be picked up (gotcha 1). |
| S5 | extension.js + stylesheet.css | JS part → nested shell. **CSS-only tweaks → `./scripts/reload.sh`** (disable→enable re-reads `stylesheet.css`) — this is also the S5 acceptance test. |
| S6 | prefs.js | **Hot: just reopen the prefs window** (~2 s service restart re-imports prefs.js). GSettings value changes are live via dconf. No shell restart ever. |
| S7 | scripts only | Run `pack.sh` directly; zip install check runs inside the nested shell (fresh process = fresh discovery). |
| S8 | — | Mixed: nested shell for JS/disable checks, `reload.sh` for CSS evidence, real session never restarts. |

Log watching throughout:
`journalctl -f -o cat /usr/bin/gnome-shell | grep -E 'opencode|JS ERROR'`
(plus `… /usr/bin/gjs` while doing S6).

## Risks / open questions

1. **`--devkit` does not exist on the dev machine (verified 2026-12-09)** —
   `gnome-shell --devkit --version` → "Unknown option --devkit"; `--nested`
   likewise rejected. Research `docs/research/gnome-shell.md` §6 and §9 claim
   `--devkit` for GNOME 49+ (unverified flag syntax there). **This machine's
   nested mode appears to be plain `dbus-run-session gnome-shell --wayland`
   ("nested" is the default per `--display-server` help text).** S3 must
   confirm this live; if no nested window appears at all, S3 falls back to
   `gnome-shell-test-tool` / `--headless` smoke tests and the "no logout for
   JS changes" acceptance becomes **blocked on research** (planner must
   re-verify the dev-loop section and update the research doc — note:
   research docs are planner-owned, the coder must not edit them; file it as
   feedback).
2. **First discovery of a fresh install** may require a shell startup even on
   51 (unverified). Mitigation: nested shell (fresh process) or one-time
   re-login. If the nested shell also fails to discover symlinked extensions,
   S2/S3 are blocked on research.
3. **`mutter-devkit` / `mutter-dev-bin` are not in Solus eopkg** (only
   `mutter`, `mutter-common`, `magpie` installed) — no install step is
   possible; the runtime probe in `devkit.sh` is the mitigation.
4. `gnome-extensions pack` schema handling: believed to compile `schemas/`
   into the zip (`gschemas.compiled`) — S7 asserts this; if the plain pack
   ships without compiled schemas, the zip won't work on install and
   `pack.sh` must gain an explicit `glib-compile-schemas` step (small scope
   change → report back, don't improvise silently).
5. **Styling without `vertical`**: row stacking relies on the menu's own
   layout; if the three-bar row layout needs a horizontal box + fill width in
   `em`, the `em`-based fill width depends on font size — acceptable for M1
   demo bars (M4 can switch to fraction-based allocation if needed).
6. Icon `utilities-system-monitor-symbolic` is **provisional** (M4 owns final
   indicator visuals). Changing it later is cheap (one line + CSS).
7. Schema key names (`api-key`, `polling-interval`) are the M2/M3 contract —
   if S6 finds a reason to rename, stop and report (renames break stored
   settings).
8. EGO "must not be AI-generated" policy: keep every file minimal and
   comment-free of prompt artifacts; each line must be justifiable in review
   (M5 audit, but habits start now).
9. `Adw.PasswordEntryRow` requires libadwaita ≥ 1.2 — present on the dev
   machine (GNOME 51 stack), but if prefs crashes on older stacks later, the
   fallback is `Adw.EntryRow` + visibility toggle (M4 compat pass may cover).

## Coder feedback / blockers (coder fills during execution)

- S1: done. Created
  `extension/schemas/org.gnome.shell.extensions.opencode-limits.gschema.xml`
  (id `org.gnome.shell.extensions.opencode-limits`, path
  `/org/gnome/shell/extensions/opencode-limits/`, keys `api-key` (s, default
  `''`) and `polling-interval` (i, default 300, range 60–3600), English
  summary/description per key). Verification block run verbatim:
  `glib-compile-schemas --strict` → exit 0 (`COMPILE-OK`), `gschemas.compiled`
  present; `gsettings get` → `''` and `300`; `gsettings range` → `range i 60
  3600`; set/get round-trip `120` → `120`. Afterwards the test value was
  cleared with `gsettings reset` (reads `300` again; `dconf read` of the key is
  empty — no test data remains). No blockers. Note: `extension/lib/` already
  exists as an empty directory (pre-existing placeholder, per Context); left
  untouched — S7's plain-pack check should confirm an empty `lib/` doesn't
  affect the zip.
- S2: done. Created `extension/metadata.json` (byte-exact copy of the Context
  JSON — verified programmatically), `extension/extension.js` (default-export
  `class extends Extension`; `enable()` logs one line via
  `this.getLogger ? this.getLogger() : console`; `disable()` is a plain
  synchronous method with the mandated comment and one log line),
  `extension/prefs.js` (default-export `class extends ExtensionPreferences`;
  `fillPreferencesWindow` adds one `Adw.PreferencesPage` + `Adw.PreferencesGroup`
  "OpenCode Limits" with placeholder `Adw.ActionRow` "Settings arrive in S6";
  imports `gi://Adw` + the prefs `ExtensionPreferences` only — no
  St/Clutter/Shell/Meta), `extension/stylesheet.css` (two class stubs
  `.opencode-limits-bar-track` / `.opencode-limits-bar-fill` with an S5 comment
  each). No `lib/` files added (empty `lib/` untouched).
  Verification: `python3 -m json.tool` → JSON-OK; metadata compared against the
  Context JSON → METADATA-EXACT-OK; `glib-compile-schemas --strict` → exit 0;
  plain `gnome-extensions pack --out-dir=/tmp/opencode/pack extension/` →
  exit 0 (PLAIN-PACK-OK, repo kept clean). Runtime verification ran in a
  **throwaway automated headless shell** (dbus-run-session +
  `gnome-shell --headless --no-x11 --virtual-monitor 1920x1080 --wayland
  --unsafe-mode`; the user's session was never touched): fresh process
  discovered the symlinked extension (`DISCOVERY-OK`, state INITIALIZED);
  `gnome-extensions enable` → exit 0; `GetExtensionErrors` → `([],)` after
  enable **and** after disable; `disable` → exit 0; the shell log contains
  exactly the 2 expected lines ("[OpenCode Limits] …: enabled"/"disabled" —
  `getLogger()` works on 51.1) and **zero** `JS ERROR` anywhere. Prefs smoke:
  `gnome-extensions prefs` built the window with no JS ERROR (only known
  Gjs/libadwaita introspection warnings and a throwaway-session a11y
  Gtk-CRITICAL, neither from our code); a screenshot of the headless virtual
  monitor (`org.gnome.Shell.Screenshot`, /tmp/opencode/s2-prefs.png) shows the
  prefs window with the "OpenCode Limits" group and the "Settings arrive in S6"
  row → the visual criterion is verified. Real-session `journalctl` for
  `/usr/bin/gnome-shell` and `/usr/bin/gjs` (last 10 min): no opencode/JS
  ERROR lines. **One plan self-conflict to resolve (planner/sprint-planner):**
  the mandated comment text `// must stay synchronous: async disable() throws
  on Shell 51` literally contains `async disable`, so the plan's verbatim check
  `grep -n 'async disable'` reports FAIL on that comment line. `disable()` is
  genuinely synchronous (comment-aware grep finds no declaration; it runs
  clean on Shell 51.1, where an async disable() throws). Either reword the
  comment or change the check to ignore comments, e.g.
  `grep -nE 'async[[:space:]]+disable' extension/extension.js | grep -vE
  '^[0-9]+:[[:space:]]*//'`. The checkbox is marked done on the substance.
  Notes: (a) verification scripts live in /tmp/opencode (s2-inner.sh,
  s2-nested-test.sh), not in `scripts/` (S3 owns that dir); (b) AGENTS.md now
  has a "Versioning & commits" policy but the workspace is **not a git repo**
  — no commit was made; orchestrator decides when to `git init`. Manual checks
  for the user (all optional — everything was verified headless): in the real
  session after the next re-login, `gnome-extensions enable` +
  `gnome-extensions prefs` should show the same "OpenCode Limits" /
  "Settings arrive in S6" window. No blockers.
- S3: done. Created `scripts/install-dev.sh` (symlinks `extension/` into
  `~/.local/share/gnome-shell/extensions/<uuid>` with `ln -sfn`, refuses to
  clobber a non-symlink target, runs `glib-compile-schemas --strict` on the
  checkout schema dir, prints the first-discovery/enable note),
  `scripts/reload.sh` (discovery check with first-discovery hint, disable only
  if currently enabled + enable, `GetExtensionErrors` gdbus check, clear
  OK/FAIL output, notes that JS is not re-read here), `scripts/devkit.sh`
  (runtime flag probe `--devkit` → `--nested` → `--wayland` via `--version`
  probes with a printed probe log, prints the chosen mode and the enable
  command, exports `G_MESSAGES_DEBUG=all SHELL_DEBUG=all
  GNOME_SHELL_EXTENSIONS_PATH=<checkout>`, launch-watch, documented
  `gnome-shell-test-tool`/`--headless` last-resort fallback). All:
  `#!/usr/bin/env bash`, `set -euo pipefail`, repo root from `$0` (verified
  from foreign cwd), executable bit, no secret material anywhere (the scripts
  never read settings values).
  **Probe results (verified live):** `gnome-shell --devkit --version` →
  REJECTED ("Unknown option --devkit"); `gnome-shell --nested --version` →
  REJECTED ("Unknown option --nested"); `gnome-shell --wayland --version` →
  ACCEPTED (GNOME Shell 51.1) — but the real launch
  `dbus-run-session gnome-shell --wayland` runs as a **full display server**
  ("Running GNOME Shell (using mutter 51.1) as a Wayland display server") and
  dies at startup: "Failed to setup: Failed to take control of the session:
  GDBus.Error:System.Error.EBUSY: Device or resource busy", exit 1.
  **⚠ Plan hypothesis disproven (Risk #1 triggers):** plain
  `dbus-run-session gnome-shell --wayland` is **NOT** nested-by-default on
  this machine despite the `--display-server` help text. Root cause found in
  upstream source + third-party confirmation (GNOME/mutter
  `src/core/meta-context-main.c`: `--devkit` exists only `#ifdef HAVE_DEVKIT`,
  which this Solus build lacks; `--nested` was removed upstream in GNOME
  49/50; GNOME 50+ cannot run nested in a window inside another compositor at
  all — cf. ianepreston/nixos#439 with identical EBUSY findings on 50.2).
  `gnome-shell-test-tool --devkit` is equally dead (it just forwards
  `--devkit` to gnome-shell → "Unknown option"); its `--headless` path works.
  ⇒ **No nested-window dev loop is possible on this machine.** `devkit.sh`
  now takes the acceptance criterion's "if impossible" branch: launch-watch
  detects the immediate death, prints the complete probe log (flags
  used/rejected + `launch probe: … -> FAILED (exit 1: Failed to setup: …)`)
  and the documented fallbacks (`gnome-shell-test-tool --headless
  --extension … tests/test.js`, headless smoke pattern, re-login), exits 1.
  On nested-capable builds (45–48 `--nested`, HAVE_DEVKIT builds `--devkit`)
  the same script launches the windowed nested shell as planned.
  **Planner/sprint-planner actions requested (research docs are yours):**
  (a) update `docs/research/gnome-shell.md` §6/§9 "devkit nested shell" claim
  for this machine (nested window impossible; headless fresh-process loop is
  the working substitute — it *does* satisfy "JS iteration without logout"
  mechanically: fresh process per edit + logs/screenshot, just no clickable
  window); S4–S8 "nested shell per JS edit" rows may need re-scoping to
  "headless shell per JS edit" + Looking Glass/screenshot evidence, and the
  interactive click checks moved to manual/re-login; (b) plan verification
  snippets and acceptance wording say `GetExtensionErrors` → `([],)` but
  gdbus renders the empty list as `(@as [],)` on this machine — `reload.sh`
  accepts both; the S2/S4/S8 snippets should too; (c) `GNOME_SHELL_EXTENSIONS_PATH`
  is a **no-op** on this build (zero references in shell/mutter/gjs binaries
  and gresource JS — discovery is purely `~/.local/share/gnome-shell/extensions`
  via XDG data dirs) — still exported in `devkit.sh` per the plan, harmless.
  **Verification outputs:** (1) `install-dev.sh` ×2 → both exit 0
  (IDEMPOTENT-OK), symlink resolves to `<repo>/extension`, `schemas/gschemas.compiled`
  present through it; cwd-independence checked from `/tmp`. (2) `reload.sh`
  end-to-end in a throwaway `dbus-run-session` + `gnome-shell --headless
  --no-x11 --virtual-monitor 1920x1080 --wayland --unsafe-mode` (user session
  untouched; harness in /tmp/opencode/s3-{inner,test}.sh per S2 precedent):
  `OK: disabled` / `OK: enabled` / `GetExtensionErrors: (@as [],)` / `OK:
  reload done` / `reload.sh exit: 0`; **in the real session it currently
  exits 1 by design** with the first-discovery hint — the symlink was created
  after the session started and GNOME 51 has no hot-discovery (verified: no
  file monitor in `extensionSystem.js` `collectFromDatadirs` scan, and
  re-creating the symlink does not make `gnome-extensions list` see it) —
  one re-login or nested/headless shell is required first, as the plan says.
  (3) `devkit.sh` → probe log + `launch probe: … FAILED (exit 1: Failed to
  setup: Failed to take control of the session: … EBUSY …)` + fallback text,
  exit 1; nothing was left running and **no nested window ever appeared**
  (it dies before mapping a window — the user's screen was not disturbed).
  (4) Headless criterion proof (fresh process = the nested-shell substance):
  DISCOVERY-OK, `gnome-extensions enable` exit 0, `GetExtensionErrors`
  `(@as [],)` after enable and after disable, disable exit 0, zero `JS ERROR`
  in the shell log. `gnome-extensions pack extension/` still exits 0.
  No secrets touched; scripts grep clean of key material.
  **Manual checks for the user:** (a) after the next re-login run
  `./scripts/reload.sh` in the real session — expect `OK: enabled` + empty
  error list (first discovery then works); (b) on a nested-capable machine or
  future build, `./scripts/devkit.sh` should show a desktop window where
  `gnome-extensions enable opencode-limits@malyshevio.github.io` puts the
  (stub) icon in the nested panel. No blockers for S4+ code work — the
  headless loop covers logic verification; only interactive click checks need
  the manual path. Scope unchanged: no pack.sh (S7), no extension/ changes.
- S4: done. Rewrote `extension/extension.js` per the plan: `enable()` builds
  `PanelMenu.Button(0.0, 'OpenCode Limits', false)`, adds
  `St.Icon({icon_name: 'utilities-system-monitor-symbolic', style_class:
  'system-status-icon'})` via `add_child`, one
  `PopupMenu.PopupBaseMenuItem({reactive: false})` with
  `St.Label('OpenCode Go limits (demo data)')`, then
  `menu.addAction('Preferences', () => this.openPreferences())`, then
  `Main.panel.addToStatusArea(this.uuid, this._indicator)`. `disable()` stays
  synchronous (mandated comment kept): `destroy()` + null the field, no
  sources/signals yet. Imports: `gi://St`, `Main`, `PanelMenu`, `PopupMenu`,
  `Extension` only — grep-verified zero `Gtk`/`Adw`, zero `vertical`, zero
  `menu.close` calls (nothing closes the menu in code), no `async disable`
  outside the comment. `stylesheet.css` untouched (no S4 classes needed; S5
  owns the bar styles). No debug handle was needed (see verification note A).
  **Verification (headless fresh-process harness per S3, /tmp/opencode/
  s4-{inner,test}.sh, log /tmp/opencode/s4-shell.log; user session never
  touched):** discovery OK; enable exit 0; `GetExtensionErrors` →
  `(@as [],)` after enable and after disable; disable exit 0; journal of the
  throwaway shell: exactly the 2 expected `[OpenCode Limits] … enabled/disabled`
  lines and **zero `JS ERROR`**. Indicator checks via unsafe-mode
  `org.gnome.Shell.Eval` inside that session (statusArea lookups only — no
  extension code changes): after enable `Main.panel.statusArea[uuid]` present,
  `menu._getMenuItems().length` = **2** (demo row + "Preferences"), demo row
  `reactive === false` and recursively contains `St.Label` with exactly
  'OpenCode Go limits (demo data)', second item label = 'Preferences', panel
  child = `St_Icon` with `utilities-system-monitor-symbolic`; after disable the
  statusArea entry is `undefined`. Popup mechanics: `menu.open()` → `isOpen
  true`, `menu.close()` (no-arg) → `isOpen false` — the plan's no-arg-portable
  claim holds on 51.1. Preferences wiring: the action's `activate(null)` fired
  `openPreferences()` and the prefs window (S2 "OpenCode Limits"/"Settings
  arrive in S6") is visible in a screenshot of the virtual monitor
  (/tmp/opencode/s4-prefs.png). Real-session `journalctl` (gnome-shell + gjs,
  15 min): clean. Plain `gnome-extensions pack extension/` from repo root →
  exit 0 (zip moved to /tmp/opencode/pack/ to keep the tree clean). Harness
  notes for the record: (A) `Main` **is** resolvable inside
  `org.gnome.Shell.Eval` on this build (`typeof Main` → 'object') — no debug
  handle/exposure needed, so `extension.js` ships exactly as verified;
  (B) Eval'd `items[1].activate()` with no args throws
  `Wrong type undefined; boxed type ClutterEvent expected` — pass `null`
  (a real click passes an event; not an extension bug);
  (C) `PopupBaseMenuItem` children on 51 are `[St_Icon, St_Label]` — the menu
  item itself adds an ornament icon before added children (relevant to S5 row
  introspection); (D) gdbus empty list prints `(@as [],)` (as S3 noted);
  (E) 3 × `Gjs-CRITICAL … notify on MetaDisplay` during **shell shutdown**
  appear in the throwaway log — identical noise exists in the S2 baseline log
  with the trivial skeleton (and the user's `tilingshell` extension auto-loads
  in the throwaway session), so it is pre-existing teardown noise, not ours.
  **Manual checks for the user** (interactive flow cannot be driven headless;
  everything above is automated evidence): in a real session after re-login
  (or on a nested-capable build via `./scripts/devkit.sh`): (1) left-click the
  panel icon (monitor glyph) → popup opens with the 'OpenCode Go limits (demo
  data)' row and a 'Preferences' row; (2) click 'Preferences' → the "OpenCode
  Limits" prefs window opens; (3) `Esc` and clicking outside close the popup;
  (4) `gnome-extensions disable opencode-limits@malyshevio.github.io` → icon
  disappears. No blockers; scope unchanged (no S5 bars, no S6 prefs changes,
  no scripts touched).
- S5: done. `extension/extension.js`: replaced the demo label row with three
  menu-stacked bar rows (one `PopupMenu.PopupBaseMenuItem({reactive: false})`
  each — no vertical box), per row `St.Label` title + track `St.Bin`
  (`opencode-limits-bar-track`) wrapping fill `St.Bin`
  (`opencode-limits-bar-fill`) with inline width style + suffix `St.Label`;
  static demo constants (5-hour 0.70 / Weekly 0.40 / Monthly 0.95; no
  network, no timers), titles `5-hour`/`Weekly`/`Monthly`, suffixes
  `70% left`/`40% left`/`95% left`, debug handle
  `this._indicator._barFills = [fill1, fill2, fill3]`, Preferences action
  unchanged, `disable()` still synchronous, imports gain `gi://Clutter`
  (for `Clutter.ActorAlign`; zero `Gtk`/`Adw`, zero `vertical`,
  comment-aware grep: no `async disable` declaration).
  `extension/stylesheet.css`: track (`width: 10em`, `height: 0.6em` — a
  floor, see finding B, `border-radius: 0.3em`,
  `rgba(128,128,128,0.25)`) and fill (`border-radius: 0.3em`, `#3584e4` —
  GNOME accent blue). Fill inline style strings are exactly `width: 7em`,
  `width: 4em`, `width: 9.5em` — note the plan's literal formula
  `…toFixed(1)` produces `7.0em`/`4.0em`; the trailing `.0` is trimmed to
  meet the acceptance strings verbatim (helper `fillWidthStyle`).
  **Verification (headless fresh-process harness per S2–S4; scripts
  /tmp/opencode/s5-{test,inner}.sh, shell log /tmp/opencode/s5-shell.log,
  full output /tmp/opencode/s5-test-output.log; user session untouched).
  Note: `org.gnome.desktop.interface color-scheme` is per-user dconf shared
  with the real session — the harness captured the original value
  (`prefer-dark`) and restored it on exit via trap; the user's desktop was
  only briefly toggled as the S5 verification block requires.**
  (1) `ind._barFills.map(f => f.style)` = `["width: 7em","width: 4em",
  "width: 9.5em"]` (exact strings), `menu._getMenuItems().length` = **4**
  (3 bar rows + Preferences action; no separator). The S4 ornament finding
  does not change the item count: each row's children are
  `[St_Icon (ornament), St_Label (title), St_Bin (track), St_Label
  (suffix)]`, probe output per row:
  `St_Icon|St_Label:5-hour|St_Bin|St_Label:70% left`,
  `St_Icon|St_Label:Weekly|St_Bin|St_Label:40% left`,
  `St_Icon|St_Label:Monthly|St_Bin|St_Label:95% left`; all rows
  `reactive=false`; action label `Preferences`. Allocated geometry after
  `menu.open()`: fillW = 84/48/114 px vs trackW = 120 px (10em @ 12px/em) =
  exactly 0.7/0.4/0.95; `fill.x = 0` (left-anchored, see finding A);
  fillH = trackH = 17 px.
  (2) Light/dark: `color-scheme` switched `default` ↔ `prefer-dark` in the
  throwaway session; theme-node colors track `128,128,128,64` / fill
  `53,132,228,255` in both schemes (deliberate scheme-independent literals,
  see finding C); screenshots /tmp/opencode/s5-light.png (light popup: 3
  blue fills clearly visible, distinct lengths) and /tmp/opencode/s5-dark.png
  (dark popup: same) confirm the criterion.
  (3) CSS hot path: temp change track height `0.6em → 2em` in stylesheet.css
  only (extension.js md5 identical before/after), then literally
  `./scripts/reload.sh` inside the throwaway session → `OK: disabled` /
  `OK: enabled` / `GetExtensionErrors: (@as [],)` / `OK: reload done` /
  exit 0; theme-node track height 7.2 px → 24 px and allocated track height
  17 → 24 px (visibly taller bars in /tmp/opencode/s5-css-hot.png) with fill
  styles unchanged; reverted + reloaded → 7.2 px again (stylesheet md5
  restored).
  (4) `gnome-extensions pack extension/` from repo root → exit 0
  (PLAIN-PACK-OK; zip moved to /tmp/opencode/pack/ to keep the tree clean —
  note for S7: see finding D). `GetExtensionErrors` = `(@as [],)` after
  enable, after both reloads, and after disable; throwaway journal has
  exactly the 6 expected `[OpenCode Limits] … enabled/disabled` lines (3
  enable/disable cycles) and **zero `JS ERROR`**.
  **Findings (planner/M4 relevant):**
  A. `ClutterBinLayout` (St.Bin's layout) centers a non-expanding child at
  its natural size — without explicit alignment the 7em fill rendered
  centered in the 10em track. Fixed with `x_expand: true,
  x_align: Clutter.ActorAlign.START` on the fill (Clutter import in
  extension.js is allowed; only Gtk/Adw are banned there).
  B. `ClutterBoxLayout` (PopupBaseMenuItem rows are St.BoxLayout) stretches
  children to full row height unconditionally (cross-axis): a 0.6em track
  cannot render 0.6em inside a menu row — the effective bar height is the
  row content height (~17 px ≈ label height). CSS `height: 0.6em` is
  therefore a floor and the CSS-test knob; the fill stretches to the track
  (`y_expand: true, y_align: FILL`) so fill height always matches track
  height (progress-bar semantics). If M4 wants visually thinner bars, the
  options are row padding or a non-row layout — planner's call.
  C. Theme-color portability (verified on St 51.1, local typelib parser +
  in-shell "CSS lab" probes in both schemes):
  `alpha(@theme_*, …)` **fails stylesheet parse on GNOME 51** — the whole
  extension aborts (`GNOME Shell-CRITICAL … Error parsing stylesheet …
  errcode:15`) and never enables (the first harness run demonstrated
  exactly this); `@theme_selected_bg_color` / `@theme_fg_color` are
  **undefined on 51** (the compiled gnome-shell-{light,dark}.css contain no
  `@define-color` at all) and resolve to transparent `0,0,0,0`; GNOME 51's
  St instead offers `-st-accent-color` (resolves to the user's accent color —
  orange `237,91,0` in this setup) and `st-transparentize()`/`st-mix()`/
  `st-darken()` (probed working), but their parse behaviour on 45–46 is
  unverified and a parse failure there would break the whole extension.
  ⇒ The only safe single stylesheet covering 45–51 is rgba/hex literals
  (the plan explicitly allows "generic `@theme_*`/rgba"): track
  `rgba(128,128,128,0.25)`, fill `#3584e4` (accent blue, sane on light and
  dark, never pure white/black). A version-gated `-st-accent-color` upgrade
  (true theme accent) is documented for M4 — it cannot be gated inside one
  CSS file; it needs a JS-selected stylesheet or JS-injected style.
  D. Plain `gnome-extensions pack extension/` on this machine ships
  `schemas/*.gschema.xml` but **not** `schemas/gschemas.compiled` even
  though the checkout contains one (zip: metadata.json, extension.js,
  prefs.js, stylesheet.css, schemas/ + XML only). Either
  `gnome-extensions install` compiles schemas at install time (then S7's
  audit expectation needs adjusting) or `pack.sh` needs an explicit
  `glib-compile-schemas` step (Risk #4 branch). Flagged per "report back,
  don't improvise" — S7 decides.
  **Manual checks for the user** (interactive flow cannot be driven
  headless; everything above is automated evidence + screenshots): in a
  real session after re-login (or on a nested-capable build via
  `./scripts/devkit.sh`): (1) left-click the panel icon → popup shows three
  bars with visibly different fill lengths (long / medium / nearly full),
  labels `5-hour`/`Weekly`/`Monthly` with `70% left`/`40% left`/`95% left`,
  plus `Preferences`; (2) switch Appearance light/dark in Settings → popup
  stays readable and all three fills stay visible; (3) `Esc` and outside
  click close the popup; (4) `Preferences` still opens the S2 prefs window.
  No blockers; scope unchanged (no S6 prefs, no scripts, no schema
  changes).
- S6: done. Rewrote `extension/prefs.js` per the plan:
  `fillPreferencesWindow(window)` → `const settings = this.getSettings()`, one
  `Adw.PreferencesPage`, group "API key" (`Adw.PasswordEntryRow`, title
  'API Key', `settings.bind('api-key', row, 'text',
  Gio.SettingsBindFlags.DEFAULT)`) and group "Polling" (`Adw.SpinRow` +
  `Gtk.Adjustment({value: 300, lower: 60, upper: 3600, step_increment: 60})`,
  title 'Polling interval (seconds)', subtitle 'Minimum 60 seconds (1
  minute). Takes effect in a later milestone.',
  `settings.bind('polling-interval', row, 'value', …)`); the S2 placeholder
  ActionRow is replaced; imports `gi://Adw` + `gi://Gtk` + `gi://Gio` + the
  prefs `ExtensionPreferences` only (grep-verified zero St/Clutter/Shell/Meta).
  **Two small deviations for the planner to ratify (no scope change):**
  (A) the plan's "placeholder mentioning pasting a key from the OpenCode
  Console" cannot be a row property — `Adw.PasswordEntryRow`/`Adw.EntryRow`
  have **no `placeholder-text` property** (verified via typelib property
  dump on libadwaita 1.10, /tmp/opencode/s6-probe-props.js; EntryRow has no
  `subtitle` either) — the hint is delivered as the group description
  ('Paste an API key from the OpenCode Console.'), which renders directly
  above the row (visible in both screenshots); (B) `digits: 0` added to the
  SpinRow constructor for deterministic integer rendering (the 1.10 default
  is already 0 — harmless determinism on other stacks).
  **Verification (headless fresh-process harness per S2–S5; scripts
  /tmp/opencode/s6-{test,inner}.sh, real-code probe
  /tmp/opencode/s6-probe-real.js, transcript /tmp/opencode/s6-test-output.log,
  wrapper log /tmp/opencode/s6-wrapper-final.log; user session untouched):**
  (1) GSettings round-trip with the installed schema dir
  (`gsettings --schemadir ~/.local/share/gnome-shell/extensions/<uuid>/schemas`):
  set/get `api-key` → `'dummy-test-key-m1'` (ROUNDTRIP-KEY-OK), set/get
  `polling-interval` `120` → `120` (ROUNDTRIP-INT-OK), `range` → `range i 60
  3600`; out-of-range `set … 30` and `4000` both rejected ("The provided
  value is outside of the valid range", exit 1) with the stored value
  unchanged. (2) Prefs window in the throwaway headless session (real
  `gnome-extensions prefs` after CLI-setting the values): screenshots
  /tmp/opencode/s6-prefs-1.png and /tmp/opencode/s6-prefs-2.png show the
  "API key" group + paste hint + "API Key" row rendering the 17-char value as
  **dots (masked, not readable as text)** (row's inherent reveal-eye button
  present) and the "Polling" SpinRow showing **120** with the mandated
  subtitle; zero `JS ERROR` in the gjs/prefs service output and the shell log
  (only one pre-existing baseline `Gjs-WARNING … NM.Object::client … Falling
  back to slow path` from gnome-shell itself — same noise as the S2/S5
  baseline logs; the S2-known `visible-page` Gjs-WARNING and throwaway a11y
  `Gtk-CRITICAL … atspi.Registry` did not even occur this run).
  (3) Binding introspection of the **real prefs.js** (the probe imports the
  actual extension prefs module the service runs and drives its rows; both
  runs `PROBE-OK`, exit 0): groups/rows match the spec (titles, subtitle,
  `keyRowClass=Adw_PasswordEntryRow`, `digits=0`); read direction
  settings→rows (`apiKeyRowShowsDummy=true`, `intervalRow.value=120`); write
  direction rows→settings (`row.text→key=true`, `row.value→key=240`) — the
  direction typing exercises, with no custom save button (immediate
  write-through); spin clamp (`set 30 → 60`, `set 99999 → 3600`); restore
  re-shows the bound values. Note: `int` schema key ↔ `gdouble` SpinRow
  `value` binding works natively (no mapping needed). Masking introspection
  note: the row's internal `input-interceptor` is created lazily and reads
  `null` even on a mapped window, so masking evidence is the row class (the
  masked `Adw.PasswordEntryRow` variant) + the dot rendering in both
  screenshots. (4) Persistence: launch #1 → close → `./scripts/reload.sh`
  inside the session (`OK: disabled`/`OK: enabled`/`GetExtensionErrors:
  (@as [],)`/`OK: reload done`/exit 0) → launch #2 (fresh service process —
  PID diff printed — re-imports prefs.js): both screenshots show the same
  masked key + 120 → persistence across reopen **and** across reload.sh.
  (5) Log hygiene: zero occurrences of `dummy-test-key-m1` (and of the
  probe's `write-test-m1`) in every log — throwaway shell log, prefs CLI
  logs, probe logs, and the harness transcript outside the explicitly
  `gsettings-raw:`-prefixed gsettings echo lines (`key-hits=0` everywhere);
  real-session `journalctl --since '-50 min'` → `test-key=0
  write-test-key=0`, JS ERROR for /usr/bin/gjs + /usr/bin/gnome-shell → `0`.
  Test data reset afterwards (`''`/`300`, `dconf read` empty for both keys —
  NO test data remains). Plain `gnome-extensions pack extension/` from repo
  root → exit 0 (zip moved to /tmp/opencode/pack/ to keep the tree clean).
  **Harness notes (for the record / M-planning):** (a) in the throwaway
  session the prefs window lands on the throwaway compositor's virtual
  monitor (both screenshots; mutter announces `Using Wayland display name
  'wayland-1'` — the harness detects it from the shell log and passes it to
  the probe) although the `org.gnome.Shell.Extensions` D-Bus service is
  spawned from `…/dbus-1/services/org.gnome.Shell.Extensions.service`
  (`/usr/bin/gjs -m /usr/share/gnome-shell/org.gnome.Shell.Extensions`); the
  exact env plumbing is **unverified** but empirically correct here — the
  real session's `wayland-0` was never touched. (b) A **stale** prefs
  service process from an earlier run was observed once (a naive
  `pgrep | head` picked it as the "current" service; it predates the run and
  died on its own) — the harness now diffs service PIDs before/after each
  launch; no `org.gnome.Shell.Extensions` processes remain after the run.
  (c) For the real-prefs.js probe: `imports.package.init({name:
  'gnome-shell', prefix: '/usr', libdir: '/usr/lib64'})` does **not**
  register `org.gnome.Shell.Extensions.src.gresource` (its `moduledir` is
  `/usr/share/gnome-shell`), but it does provide the `Shew` typelib path
  (`/usr/lib64/gnome-shell/girepository-1.0`) required by
  `extensionsService.js`; working probe = package.init + explicit
  `Gio.Resource.load(...)._register()` (+ `GI_TYPELIB_PATH` as a
  belt-and-suspenders). Constructing GTK widgets without `gtk_init()`
  segfaults gjs, so such probes must run inside a display-ful session (the
  harness). (d) prefs.js hot path re-confirmed: each prefs window open runs
  a fresh service process that re-imports prefs.js — no restart needed for
  S6 iteration.
  **Manual checks for the user** (interactive typing/copy cannot be driven
  headless — everything above is automated evidence): in a real session
  after re-login: (1) `gnome-extensions prefs
  opencode-limits@malyshevio.github.io` → type `dummy-test-key-m1` into the
  "API Key" row — dots must appear as you type and the value must never be
  readable as text (the eye button may peek — inherent to the row);
  (2) set "Polling interval (seconds)" to `120` with the −/+ buttons;
  (3) close the window, then `gsettings --schemadir
  ~/.local/share/gnome-shell/extensions/opencode-limits@malyshevio.github.io/schemas
  get org.gnome.shell.extensions.opencode-limits api-key` →
  `'dummy-test-key-m1'` and `… get … polling-interval` → `120`;
  (4) reopen the prefs window → same dot count and `120` (persistence);
  (5) copy-block: select the masked text in the API Key row, `Ctrl+C`, paste
  into an editor → nothing key-shaped pastes; (6) type `30` into the
  interval field → clamps to ≥ `60` on commit; (7) afterwards remove test
  data: `… reset … api-key` and `… reset … polling-interval`.
  No blockers; scope unchanged (target file `extension/prefs.js` only — no
  extension.js, schema, scripts or metadata changes).
- S7: done. Created `scripts/pack.sh` (executable, `#!/usr/bin/env bash`,
  `set -euo pipefail`, repo root from `$0` — verified from a foreign cwd):
  (1) `glib-compile-schemas --strict extension/schemas/` always (the checkout
  keeps a compiled schema for the dev symlink; the file is NOT shipped — see
  decision below), (2) `gnome-extensions pack --force --out-dir=dist
  extension/` with `--extra-source=lib` **only when `extension/lib/` exists
  AND contains at least one file** (M2 readiness; see finding C for why
  "and non-empty" is load-bearing), (3) zip audit via `unzip -Z1`: 5 required
  entries — `metadata.json`, `extension.js`, `prefs.js`, `stylesheet.css`,
  `schemas/org.gnome.shell.extensions.opencode-limits.gschema.xml` — must be
  present (`FAIL` + zip listing + missing list otherwise), and every entry
  must match the known-good whitelist (the 5 + `schemas/gschemas.compiled` +
  `stylesheet-dark.css`/`stylesheet-light.css` + `po/*`/`locale/*` + `lib/*`
  only when deliberately shipped); anything else (docs/, scripts/, editor
  droppings, empty-`lib/` leaks) fails loudly with the unexpected list,
  (4) summary notes (`gschemas.compiled` present/absent — optional either
  way; `lib/` shipped or not), zip path + install-command reminder +
  "installing the zip replaces the dev symlink, restore with
  ./scripts/install-dev.sh".
  **Decision-tree outcome (Risk #4 / finding D) — BRANCH 1, please ratify:**
  the plain pack zip (verified: 6 zip entries, no `schemas/gschemas.compiled`)
  **installs and enables correctly without compiled schemas**: in the
  throwaway headless shell (`dbus-run-session` + `gnome-shell --headless
  --no-x11 --virtual-monitor 1920x1080 --wayland --unsafe-mode`; user session
  untouched) `gnome-extensions install --force --print-uuid` → exit 0, the
  installed dir contains `schemas/gschemas.compiled` with a fresh timestamp
  although the zip had none (**AUTO-COMPILE-EVIDENCE: install compiles
  schemas at install time**, the orchestrator's branch-1 hypothesis confirmed
  on GNOME 51.1) → fresh-process DISCOVERY-OK, `enable` exit 0,
  `GetExtensionErrors` `(@as [],)`, Eval `OK items=4
  styles=["width: 7em","width: 4em","width: 9.5em"] action=Preferences`,
  disable exit 0, errors still empty, indicator ABSENT, zero `JS ERROR`
  (only the 2 expected `[OpenCode Limits] … enabled/disabled` lines).
  ⇒ Branch 1 in full: audit requires the 5 source entries;
  `schemas/gschemas.compiled` is OPTIONAL (reported if present — plain
  `gnome-extensions pack` deliberately excludes it even when the checkout has
  it, re-confirmed); `pack.sh` still runs `glib-compile-schemas --strict`
  for the dev symlink. The pre-approved branch-3 contingency
  (pre-pack compile + 6-entry assertion) was therefore NOT needed. The
  ROADMAP criterion was verified end-to-end twice: literal
  `gnome-extensions pack extension/` from repo root → exit 0, and BOTH zips
  (the plain one and `pack.sh`'s `dist/` one) install+enable in a fresh
  shell with the checks above. `gnome-extensions install` of a zip indeed
  **replaces** the dev symlink with a real directory (confirmed); after each
  test run the dev symlink was restored via `./scripts/install-dev.sh`
  (`RESTORE-OK` ×2) and the zip-installed dir kept as evidence.
  **New packer findings (planner/research-doc relevant):**
  A. `gnome-extensions pack --out-dir=<dir>` **SEGFAULTS (exit 139)** when
  the out-dir does not exist (gnome-extensions 51.1 / gjs 1.90.1; 5 observed
  crashes across probes) — `pack.sh` `mkdir -p`'s `dist/` first. Worth a
  research-doc note.
  B. This build's packer is stricter than research §7's "stylesheet*.css /
  schemas/" claim: it ships exactly `stylesheet.css` + `stylesheet-dark.css`
  (and presumably `-light`) and filters `schemas/` to `*.gschema.xml` only —
  stray files in `extension/` (e.g. `stylesheet-junk.css`, `schemas/stray.txt`,
  `extension.js~`) do NOT ship. Good news for hygiene; the audit's
  unexpected-detector is defense-in-depth and was proven with deliberately
  broken zips (see verification).
  C. `--extra-source=lib` with an **empty** `lib/` leaks a bare `lib/`
  directory entry into the zip (empty-dir entry). This is exactly the
  "empty `lib/` must not leak" hazard, so `pack.sh` gates `--extra-source=lib`
  on `extension/lib/` being non-empty — a small refinement of the plan's
  "if `extension/lib/` exists" (M2, which will put files in `lib/`, is
  unaffected). Ratify please.
  D. `po/` is compiled into `locale/` in the zip (msgfmt), and a `po/` with
  no `.po` (e.g. only a `.pot`) leaks an empty `locale/` entry — sibling of
  C. The audit whitelist allows `po/*`+`locale/*` so M-i18n won't false-alarm.
  **Verification outputs (evidence in /tmp/opencode/s7/: s7-inner.sh,
  s7-test.sh, s7-test-output.log (decision tree), s7-test-run2.log (dist-zip
  run), v3/v5/v6-out.log (audit failures), v1/v2/v7-pack.log (clean runs),
  installed-dir/ (zip-install evidence incl. auto-compiled schema)):**
  (1) `./scripts/pack.sh` → exit 0, `OK: zip audit passed (5 required entries
  present, nothing unexpected)`; zip at
  `dist/opencode-limits@malyshevio.github.io.shell-extension.zip`; works from
  a foreign cwd. (2) Audit catches a missing entry end-to-end: with
  `extension/prefs.js` temporarily moved away, `pack.sh` exits 1 with the zip
  listing and `FAIL: zip audit: missing required entries: - prefs.js`
  (restored afterwards). (3) Audit catches unexpected entries: zip-injection
  dry-runs through the real audit code (copies in /tmp differing only in a
  pinned REPO_ROOT + one injection line) — a leaked `lib/` entry with
  `LIB_SHIPPED=0` → `FAIL …  - lib/ (empty lib/ must not ship)`, exit 1;
  injected `junk.txt` + `docs/notes.md` → `FAIL …  - junk.txt  - docs/notes.md`,
  exit 1. (4) "Nothing unexpected" in the clean zips: listing is exactly the
  5 required entries (+ empty `schemas/` dir entry); no `docs/`, `scripts/`,
  editor droppings; empty `lib/` does not leak (verified in the zip listing
  and via the packer probe C). (5) Decision tree + working-zip evidence as
  above (run 1 = plain pack zip, run 2 = `pack.sh` dist zip — identical
  results). (6) Real-session `journalctl` (gjs + gnome-shell, 80 min):
  0 `JS ERROR`, 0 key-shaped lines. Repo tree left clean (no stray zips;
  `extension/lib/` still empty; `dist/` zip is the deliverable, gitignored).
  **Two plan-wording nuances (substance done, for the planner):** (i) bullet 1
  says the literal plain pack "produces `dist/<zip>`" — literally it writes
  the zip to the **CWD** (repo root here); `dist/<zip>` is what `pack.sh`
  produces. Both paths verified; suggest rewording the bullet to "exits 0 and
  produces a working zip (`pack.sh` puts it in `dist/`)". (ii) bullet 2's
  "all six entries" is superseded by the branch-1 decision (5 required +
  `gschemas.compiled` optional); the checkbox is marked on the substance.
  The runnable verification block's `./scripts/devkit.sh` line exits 1 on
  this machine by design (S3 finding: nested windows impossible); the fresh-
  process headless harness is the substitute used for the install check.
  **Manual checks for the user** (optional — everything above is automated):
  (a) `./scripts/pack.sh` prints `OK: zip audit passed` and the install
  commands; (b) in a real session after re-login,
  `gnome-extensions install --force --print-uuid
  dist/opencode-limits@malyshevio.github.io.shell-extension.zip` +
  `gnome-extensions enable opencode-limits@malyshevio.github.io` shows the
  indicator with the 3-bar popup (remember: this replaces the dev symlink —
  `./scripts/install-dev.sh` restores it). No blockers; scope unchanged
  (target file `scripts/pack.sh` only — no extension/ or schema changes).
- S8: done. M1 acceptance sweep, clean-disable torture, log hygiene and
  test-data reset executed in the throwaway headless fresh-process harness
  (scripts /tmp/opencode/s8/{s8-test.sh,s8-inner.sh,s8-zip-inner.sh};
  transcripts s8-test-output.log / s8-zip-output.log / s8-wrapper.log, shell
  logs s8-shell.log / s8-zip-shell.log, screenshots s8-popup.png /
  s8-prefs-1.png / s8-prefs-2.png; the user's session was never restarted —
  only read-only `journalctl` queries touched it).
  **Five-bullet ROADMAP M1 acceptance evidence:**

  | # | ROADMAP M1 bullet | Verdict | Evidence (fresh S8 run, consolidating S1–S7) |
  |---|---|---|---|
  | (a) | installs and enables without errors on the dev machine (GNOME 51.1) | **PASS** | Fresh: dev-symlink discovery + `enable` exit 0 in the throwaway GNOME 51.1 Wayland shell, `GetExtensionErrors` `(@as [],)` after every enable; zip install → fresh-process DISCOVERY-OK, `enable` exit 0, errors `(@as [],)` (s8-zip-output.log). S2/S3/S7 agree. Caveat: the real session (also 51.1 Wayland) still needs one re-login for first discovery (S3: no hot-discovery on 51) — a documented setup step, not an enable error. |
  | (b) | popup shows 3 bars | **PASS** | Fresh Eval: `items=4`, fills exactly `["width: 7em","width: 4em","width: 9.5em"]`, rows `5-hour/70% left`, `Weekly/40% left`, `Monthly/95% left` + action `Preferences`, rows non-reactive; screenshot s8-popup.png visually shows the 3 bars with distinct fill lengths + Preferences. Consolidates S5. |
  | (c) | key saved in prefs persists | **PASS** | S6: write-through via the real prefs.js binding (`row.text→api-key`), masked `Adw.PasswordEntryRow`, persistence across reopen + reload.sh (probe + screenshots). Fresh S8 spot-check: CLI-set `'dummy-test-key-m1'` + `120` → prefs shows masked 17-char value + 120 (s8-prefs-1.png) → close → `./scripts/reload.sh` (exit 0, no restart) → reopen shows the same (s8-prefs-2.png); `gsettings-raw:` round-trip after reopen → `'dummy-test-key-m1'`/`120`. Reset afterwards (below). |
  | (d) | `gnome-extensions pack extension/` produces a working zip | **PASS** | Fresh: literal `gnome-extensions pack extension/` exit 0 (zip to CWD; 5 source entries + `schemas/` dir entry, no `gschemas.compiled` — S7 branch 1), `./scripts/pack.sh` → `OK: zip audit passed (5 required entries present, nothing unexpected)`; the plain zip then installed (`install --force --print-uuid` exit 0; installed dir's `schemas/gschemas.compiled` auto-compiled at install), fresh-process DISCOVERY-OK, `enable` exit 0, errors `(@as [],)`, Eval `items=4` + exact styles, clean disable, indicator `undefined`, zero `JS ERROR` (s8-zip-output.log). S7 ran both zips (plain + dist) the same way. |
  | (e) | reload path: CSS/prefs need no restart; JS needs no logout (devkit) | **PASS** (S3 caveat) | CSS, fresh: stylesheet-only edit `0.6em→2em` + `./scripts/reload.sh` (exit 0, no restart) → track height 7.2px→24px with bar styles unchanged; revert + reload → 7.2px; `extension.js` md5 unchanged throughout, `stylesheet.css` md5 restored. Prefs hot: each prefs open spawns a fresh service process (PID diff printed) that re-imports prefs.js — no restart (fresh + S6). JS without logout: fresh-process headless shell picks up JS changes while the real session keeps running (S3/S4 substance); the criterion's literal devkit mechanism is impossible on this machine (S3: `--devkit`/`--nested` rejected on this Solus 51.1 build; GNOME 50+ cannot nest) — the headless fresh-process loop is the substitute and satisfies "no logout". |

  **Clean-disable torture (enable→disable ×5, one throwaway shell):** all 5
  toggles `enable-exit=0 disable-exit=0`; `GetExtensionErrors` `(@as [],)`
  after every enable AND every disable; after every disable Eval reports
  `Main.panel.statusArea['opencode-limits@malyshevio.github.io']` →
  `undefined`. Leak sweep after the toggles and again after the final
  disable: `LEAK statusArea=undefined stateObj._indicator=null
  stageOpenCodeActors=0` (recursive walk of `global.get_stage()` finds no
  actor with an `opencode-limits*` style class). GLib sources: source audit
  `grep -nE 'timeout_add|idle_add|Source\.new|Meta\.later|GLib\.'
  extension/extension.js extension/prefs.js` → **no matches** — the
  extension creates no GLib sources at all, so none can dangle (no runtime
  source-enumeration API is observable in Eval; the audit is the evidence).
  Throwaway shell log across all toggles + sweeps: exactly 18
  `[OpenCode Limits] … enabled/disabled` lines (9 clean pairs, no orphans)
  and **zero `JS ERROR`** (zero `Gjs-CRITICAL` too).
  **Log hygiene (whole sprint window = current boot,
  `journalctl --since '2026-12-09 11:00:00'`):** `dummy-test-key-m1` = 0
  and `write-test-m1` = 0 occurrences in the real journal (all units);
  harness logs (both transcripts, both shell logs, both prefs logs): 0 key
  hits outside `gsettings-raw:`-prefixed CLI echo lines (the allowed
  exception). `JS ERROR` for `/usr/bin/gnome-shell` + `/usr/bin/gjs` in the
  window: 3 lines total, **0 mentioning our extension** — all 3 attributed
  to third-party extensions by their stack traces
  (`custom-hot-corners-extended@G-dH.github.com` "No property vertical on
  StBoxLayout" ×1 — exactly the Shell-51 removal our code avoids;
  `tilingshell@ferrarodomenico.com` `selected[lastWs…]` ×2). Harness
  `JS ERROR` greps are 0 in every log; the hygiene counters show 1–2 only
  because the transcripts' own echo labels contain the literal string
  "JS ERROR" (verified: the grep hits are the label lines themselves).
  **Test-data reset:** `gsettings get` → `api-key` `''`, `polling-interval`
  `300`; `dconf read` of both keys is empty — no test data anywhere. Dev
  symlink restored after the zip test; repo tree clean (no stray zips;
  `dist/` deliverable intact; extension/ files md5-identical to pre-run).
  **S2 plan self-conflict — resolved evidence (for the verdict):** the
  plan's literal `grep -n 'async disable' extension/extension.js` matches
  exactly one line — `67:        // must stay synchronous: async disable()
  throws on Shell 51` — i.e. the plan-mandated comment itself, which is the
  self-conflict. The comment-aware check
  `grep -nE 'async[[:space:]]+disable' extension/extension.js | grep -vE '^[0-9]+:[[:space:]]*//'`
  outputs **nothing** (`SYNC-DISABLE-OK`): `disable()` is a plain
  synchronous method and runs clean on Shell 51.1 (where an async
  `disable()` throws). Planner: close by rewording the comment or the check
  (suggestion from S2 stands).
  **Harness notes:** (i) `gnome-extensions install` of a zip replaces the
  dev symlink with a real dir (S7 finding, re-confirmed); the S8 wrapper's
  restore then hit `install-dev.sh`'s deliberate refusal to clobber a
  non-symlink target (S3 safety valve) — resolved by removing the
  zip-installed dir (evidence already in s8-zip-output.log) and re-running
  `install-dev.sh` (`RESTORE-OK`). Worth a one-line note in the
  install-dev.sh/pack.sh docs: restoring after a zip install needs
  `rm -rf <extdir>` first (or install-dev.sh gains a `--replace-zip-install`
  flag later — planner's call). (ii) Everything ran in throwaway
  `dbus-run-session` + `gnome-shell --headless --no-x11 --virtual-monitor
  1920x1080 --wayland --unsafe-mode` sessions. Manual checks for the user
  remain the interactive ones listed in S4–S6 (real click/Esc flow, literal
  typing, copy-block) — optional; everything above is automated evidence.
  No blockers; scope unchanged (verification only — no extension/, scripts/
  or schema changes).

---

## Planner verdict (2026-12-09)

**Overall: ✅ PASS — M1 accepted.** Per-bullet basis against the ROADMAP M1
acceptance paragraph (evidence quality independently sanity-checked by the
planner: code audit of `extension/` + `scripts/` matches every claim —
synchronous `disable()`, zero GLib sources, zero Gtk/Adw in shell code,
byte-exact metadata, fill widths `7em`/`4em`/`9.5em` reproduced from
`fillWidthStyle`):

| ROADMAP M1 bullet | Verdict | Basis (planner check of the S8 + S1–S7 evidence) |
|---|---|---|
| installs and enables without errors (GNOME 51.1) | ✅ proven | S8 fresh run: dev-symlink + zip paths both discovery-OK, `enable` exit 0, `GetExtensionErrors` `(@as [],)` after every enable (s8-{test,zip}-output.log); S2/S3/S7 agree. Caveat: real-session first discovery needs one re-login (S3: no hot-discovery on 51) — documented setup step, not an enable error. |
| popup shows 3 bars | ✅ proven | Fresh Eval `items=4`, fills exactly `["width: 7em","width: 4em","width: 9.5em"]`, labels `5-hour/70% left`, `Weekly/40% left`, `Monthly/95% left` + `Preferences`; screenshot s8-popup.png; S5 geometry 84/48/114 px vs 120 px track = 0.7/0.4/0.95. |
| key saved in prefs persists | ✅ proven | S6 real-prefs.js binding probe (write `row.text→api-key`, read back), masked `Adw_PasswordEntryRow` (row class + dot-rendering screenshots), persistence across window reopen **and** `reload.sh` (fresh service PID); S8 spot-check repeats it (s8-prefs-{1,2}.png). |
| plain `gnome-extensions pack extension/` produces a working zip | ✅ proven | Literal plain pack exit 0; **both** zips (plain + `pack.sh` `dist/`) install+enable in a fresh shell: errors empty, Eval `items=4` + exact styles, clean disable (s8-zip-output.log; S7 runs 1–2). Schemas auto-compile at install (S7 branch 1). Wording note: plain pack writes the zip to the CWD, `pack.sh` puts it in `dist/`. |
| reload path: CSS/prefs no restart; JS no logout | ✅ proven (S3 caveat) | CSS hot path fresh: stylesheet-only edit + `reload.sh` → 7.2→24 px track, md5 proves JS untouched, revert restores (s5-css-hot.png). Prefs hot: fresh service process per open re-imports prefs.js (PID diff). JS without logout: headless fresh-process loop (the sanctioned substitute — literal devkit nested window is impossible on plain GNOME 50+ builds, S3; research §6/§9 already updated). |

**Ratified deviations/decisions** (all flagged "for planner"):

- **S5 A** — `x_expand/x_align: START` + `y_expand/y_align: FILL` on the fill
  bins: ratified. `ClutterBinLayout` centers non-expanding children; left
  anchoring + fill-height matching is correct progress-bar semantics.
- **S5 B** — CSS `height: 0.6em` is a floor; effective bar height = menu-row
  content height (~17 px): ratified as accepted M1 behavior. Thinner bars
  (row padding or non-row layout) recorded as an **M4** item.
- **S5 C** — theme colors: rgba/hex literals only for 45–51 (`alpha(@theme_*,…)`
  breaks stylesheet parse on 51; `@theme_*` undefined on 51). Version-gated
  `-st-accent-color` upgrade (needs JS-selected stylesheet or injected style)
  deferred to **M4** with the CSS-lab data. Ratified.
- **S6 A** — API-key hint as the group description (no `placeholder-text`
  property on `Adw.PasswordEntryRow` in libadwaita 1.10): ratified.
- **S6 B** — `digits: 0` on the SpinRow: ratified (harmless determinism).
- **S7 A** — packer segfault on missing `--out-dir` → `mkdir -p dist` in
  `pack.sh`: ratified; recorded in `docs/research/gnome-shell.md` §7.
- **S7 B** — packer stricter than research §7 (filters stray files,
  `schemas/` → `*.gschema.xml` only): ratified; research §7 updated.
- **S7 C** — `--extra-source=lib` gated on `lib/` being **non-empty** (empty
  `lib/` leaks a bare dir entry): ratified; M2 unaffected.
- **S7 D** — `po/*`/`locale/*` in the audit whitelist (`po/`→`locale/`
  msgfmt; empty-`locale/` leak is the sibling of C): ratified (i18n-ready).
- **S7 branch 1** — `gnome-extensions install` auto-compiles schemas ⇒
  5-entry audit, `gschemas.compiled` optional-reported: ratified (verified
  end-to-end twice; the pre-approved branch-3 contingency was not needed).
- **S3** — nested window impossible on plain GNOME 50+ builds; headless
  fresh-process harness is the sanctioned dev-loop substitute (satisfies
  "JS changes need no logout" in substance): ratified; research §6/§9 and the
  sprint's dev-loop rows already reflect it.
- **S2 `async disable` grep self-conflict — CLOSED.** The plan-mandated
  comment contains the literal string the plan's verbatim grep checks for;
  the comment-aware grep (`grep -nE 'async[[:space:]]+disable' … | grep -vE
  '^[0-9]+:[[:space:]]*//'`) is clean and `disable()` runs as a plain
  synchronous method on Shell 51.1 (where async throws). The comment stays
  (it carries the load-bearing "why"); the comment-aware grep is the
  standard check. **Recommendation to `sprint-planner`:** reword the plan
  snippet to the comment-aware form in the next cycle's templates.

**Open items moved to ROADMAP "Risks / open items"** (non-blocking): user
interactive manual checks (click/Esc flow, literal typing, copy-block) after
the first re-login; zip-install-replaces-symlink restore note
(`rm -rf <extdir>` before `install-dev.sh`, or a future
`--replace-zip-install` flag); M4 items from S5 B/C; i18n `po/`/`locale/`
leak note; resolved-devkit and discovery risk entries reworded to match
verified reality.
