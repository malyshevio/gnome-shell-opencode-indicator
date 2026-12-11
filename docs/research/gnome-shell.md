# Research: GNOME Shell extension platform (Phase 2) ✅

**Status:** verified 2026-12-09 via gjs.guide, gnome-shell 51.1 sources, GNOME
Discourse, and shipping extensions. Dev-loop facts are additionally
machine-checked in sprint 001 (marked "verified on the dev machine
(2026-12-09)"). Unverified claims are marked.
**Target:** GNOME Shell 45–51 (dev machine: Solus 4.9, GNOME Shell 51.1,
Wayland, gjs 1.90.1), GTK4/libadwaita prefs, Extension Manager installed.

## 1. Extension skeleton (ESM, GNOME 45+)

`metadata.json` (shell-version lists major versions; never claim unreleased
versions; UUID = `name@personal-namespace`, no `gnome.org` namespace):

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

- `extension.js` default-exports a class extending `Extension`;
  `prefs.js` default-exports `ExtensionPreferences`.
  Imports: `gi://…` and `resource:///org/gnome/shell/…` (shell),
  `resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js` (prefs).
- **Hard rule:** never import `Gtk/Adw` in `extension.js`, never import
  `Clutter/St/Shell/Meta` in `prefs.js` (separate processes; EGO rejection).
- `enable()` may be async; **`disable()` must NOT be async** — since Shell 51
  it throws.
- Sources: <https://gjs.guide/extensions/overview/anatomy.html>,
  [creating](https://gjs.guide/extensions/development/creating.html).

## 2. Version deltas 45 → 51 (what affects us)

| Ver | Change | Impact |
|---|---|---|
| 45 | ESM mandatory; `Extension`/`ExtensionPreferences` classes; `this.getSettings()` | baseline |
| 48 | St `vertical` deprecated → `orientation: Clutter.Orientation.*`; `getLogger()` | use `orientation` (but see 51 note) |
| 49 | `--nested` removed → `--devkit` (compile-time optional, `#ifdef HAVE_DEVKIT`); `Meta.Rectangle`→`Mtk`; ClickAction→gestures; `gnome-extensions upload` | dev loop |
| 50 | X11 sessions removed (no `Alt+F2 r` restart); `GLib.timeout_add_once()` — a **gjs introspection** floor, see the note below | dev loop |
| 51 | St `vertical` **removed**; `disable()` async throws; `PopupMenu.open()/close()` take params object (`menu.close({animate:false})`); `St.ButtonMask` renames | code style |

Upgrade guides: [48](https://gjs.guide/extensions/upgrading/gnome-shell-48.html),
[49](https://gjs.guide/extensions/upgrading/gnome-shell-49.html),
[50](https://gjs.guide/extensions/upgrading/gnome-shell-50.html),
[51](https://gjs.guide/extensions/upgrading/gnome-shell-51.html).

**45–51 compat notes for us:**

- Vertical stacking: build popup rows as separate `PopupBaseMenuItem`s (the
  menu stacks them) so no vertical `St.BoxLayout` is needed at all. Where a
  vertical box is unavoidable, gate on shell version or set it via CSS.
- `menu.close()` with no arguments is the portable call across 45–51.
- Anything newer than 45 gets a version gate (`Config.PACKAGE_VERSION`).
- **Check the *gjs* floor for GLib APIs, not the GLib version annotation**
  (sprint-004 S10, 2026-12-11): `GLib.timeout_add_once()` is a
  **gjs 1.88+ / GNOME 50+** API even though the C `g_timeout_add_once()`
  exists since GLib 2.74 — the C function is `introspectable="0"` in the GIR
  and gjs only gained the override in 1.88.0 (`NEWS`: *"`GLib.idle_add_once()`,
  `GLib.timeout_add_once()`, and `GLib.timeout_add_seconds_once()` are now
  introspectable"*; the override is absent from
  `modules/core/overrides/GLib.js` in gjs 1.76.2–1.86.0 and the GLib typelib
  has no such symbol). On GNOME 45–49 an unguarded call throws
  `TypeError: GLib.timeout_add_once is not a function`. Use
  `GLib.timeout_add(...)` + `return GLib.SOURCE_REMOVE` — the exact pattern
  GNOME Shell 45's own `js/ui/screenshot.js` Tooltip uses. A "GLib ≥ 2.74"
  argument is **not** sufficient (S4 note 2 got this wrong and S10 fixed it).

## 3. Panel indicator + popup with progress bars

Pattern: `PanelMenu.Button` → `Main.panel.addToStatusArea(uuid, indicator)`;
its `.menu` is a `PopupMenu`. `PopupMenu.PopupBaseMenuItem({reactive: false})`
is an `St.BoxLayout` subclass — put any `St` widgets inside (`add_child`).
`menu.addAction('Preferences', () => this.openPreferences())`.
([gjs.guide popup menu](https://gjs.guide/extensions/topics/popup-menu.html))

Two verified ways to draw bars (reference: `ArcaEge/day-progress` on EGO):

- **A — styled `St.Bin` track + fill (recommended):** track `St.Bin` with
  `style_class` (CSS border-radius), child fill `St.Bin` whose inline `style`
  width is `fraction * widthEm + 'em'`. Theme-friendly, no cairo.
- **B — `St.DrawingArea` + cairo** (`vfunc_repaint`, `queue_repaint()`):
  for rings/arcs. **Must call `cr.$dispose()`** or the shell leaks/crashes.

**Pango layout trap: `x_expand` defeats `max-width` wrapping** (sprint-004
S5/S11, verified 51.2, 2026-12-11). In a horizontal `St.BoxLayout` menu row a
horizontally expanding child is asked for its preferred **height** at the
*expanded* row width. A `max-width`-capped, `line_wrap`-enabled `St.Label`
created with `x_expand: true` therefore gets a **one-line** height request (the
text fits at the expanded width), and Pango with `ellipsize: END` then
truncates what does not fit at the capped render width — a 52-char hint showed
`…` instead of wrapping. Fix: create the label **without** `x_expand` so the
height request happens at its capped natural width; the row then allocates one
line box per wrapped line (measured with an 18em/216 px cap: `x_expand: true`
→ `216 × 17`, `is_ellipsized() = true`; dropped → `216 × 34` = 2 line boxes,
full text, popup width unchanged). `ellipsize: NONE` alone is **not** a fix
(the extra lines are clipped at the one-line allocation) and a fixed
`min-height` clips longer hints. Same trap class as sprint-001 findings A/B
(row layout allocates; CSS `height`/`max-width` only constrain).

Real-world references: Vitals (`corecoding/Vitals`, shell 45–51, async
polling), `JamieDF/system-tray-monitor` (bars/rings in dropdown popup).

## 4. HTTP: libsoup 3, in-process

Use `gi://Soup` (the shell itself runs Soup 3 since 43) with the async API —
**no curl subprocess** (EGO: external binaries MUST NOT be shipped, scripts
must be GJS):

```js
Gio._promisify(Soup.Session.prototype, 'send_and_read_async', 'send_and_read_finish');
this._soup = new Soup.Session({timeout: 30});   // seconds; default 0 = hang risk
this._cancellable = new Gio.Cancellable();

const msg = Soup.Message.new('GET', url);
msg.request_headers.append('Authorization', `Bearer ${key}`);
const bytes = await this._soup.send_and_read_async(msg, GLib.PRIORITY_DEFAULT, this._cancellable);
```

- Create the session once in `enable()`, `abort()` it in `disable()`; cancel
  the `Gio.Cancellable` there too.
- Decode with `TextDecoder`. Never log the `Authorization` header.

## 5. Settings (GSettings)

- Schema file `schemas/<schema-id>.gschema.xml`; ID starts
  `org.gnome.shell.extensions.`, path starts `/org/gnome/shell/extensions/`.
  Declare `"settings-schema"` in metadata → `this.getSettings()` in both
  extension and prefs.
- Prefs rows: `Adw.PasswordEntryRow` (libadwaita ≥ 1.2 — hides text, blocks
  clipboard copy) for the API key, `Adw.EntryRow`, `Adw.SwitchRow`,
  `Adw.SpinRow`; bind with
  `settings.bind('api-key', row, 'text', Gio.SettingsBindFlags.DEFAULT)`.
- `gnome-extensions pack` compiles/installs schemas automatically. When
  developing from a **symlinked checkout**, run `glib-compile-schemas schemas/`
  manually.

## 6. Dev loop — minimizing session restarts ⚡

The core constraint (verified in gnome-shell 51.1 `extensionSystem.js`):
`await import(extensionJs.get_uri())` — *"Extensions can only be imported
once"*. GJS caches ES modules per URI.

| Change | Hot? | Mechanism |
|---|---|---|
| `stylesheet.css` | ✅ | re-loaded on disable→enable (and `-dark/-light.css` variants auto-reload on scheme change) |
| `prefs.js` | ✅ | prefs run in the `org.gnome.Shell.Extensions` D-Bus service which exits ~2 s after the dialog closes; reopening re-imports (verified on the dev machine, 2026-12-09, 51.1: the service builds the Adw window cleanly; known harmless Gjs/libadwaita `visible-page` introspection warnings can appear in throwaway sessions) |
| GSettings values | ✅ | dconf is cross-process |
| `extension.js` / other JS | ❌ | ESM module cache — needs a new shell process |

**What does NOT work:**

- `gnome-extensions disable/enable` re-runs `enable()/disable()` but does **not**
  re-read JS.
- `org.gnome.Shell.Extensions.ReloadExtension` D-Bus exists but always returns
  `NOT_SUPPORTED` (deprecated stub, verified in `shellDBus.js` 51.1).
- Extension Manager has **no verified reload feature** (unverified claim that
  it does; treat as no). Its disable/enable has the module-cache limitation.
- `Alt+F2 r` restart: gone on Wayland; gone everywhere since GNOME 50 (X11
  sessions removed).
- `dbus-run-session gnome-shell --wayland` is **not** a nested session
  (verified on the dev machine, 2026-12-09): it starts a full display server
  ("as a Wayland display server") and dies with "Failed to take control of the
  session: EBUSY". The plan hypothesis "nested by default per `--display-server`
  help text" is disproven.

**What DOES work — loop matrix (what works where):**

| Environment | JS iteration loop | Interactive click checks |
|---|---|---|
| Plain build without devkit (Solus 4.9 / GNOME 51.1 — verified on the dev machine, 2026-12-09) | **headless fresh-process harness (1)** | real session after re-login (manual) |
| Build with nested support: 45–48 `--nested`, 49+ `--devkit` (`HAVE_DEVKIT`) | windowed nested shell per JS edit (2) | inside the nested desktop |
| Any build — `stylesheet.css`, `prefs.js`, GSettings only | nothing / `scripts/reload.sh` disable→enable (3) | real session |

1. **Headless fresh-process harness — the baseline (verified on the dev
   machine, 2026-12-09).** A throwaway `dbus-run-session` running

   ```bash
   gnome-shell --headless --no-x11 --virtual-monitor 1920x1080 --wayland --unsafe-mode
   # inside that session, drive:
   ./scripts/install-dev.sh    # symlink into ~/.local/share/gnome-shell/extensions/
   ./scripts/reload.sh         # or: gnome-extensions enable <uuid>
   gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell \
     --method org.gnome.Shell.Extensions.GetExtensionErrors "['opencode-limits@malyshevio.github.io']"
   ```

   This gives a **new shell process per JS change with no logout** — the
   substance of the nested-shell loop, with the user's session untouched.
   Trade-off: no clickable window; evidence is the shell log (via
   `getLogger()` lines) plus `org.gnome.Shell.Screenshot` of the virtual
   monitor. Interactive click checks move to the manual/re-login path.

2. **Windowed nested shell — only when the build ships it.** 45–48:
   `gnome-shell --nested`; 49+: `gnome-shell --devkit` — but `--devkit` is
   compile-time optional upstream (`#ifdef HAVE_DEVKIT`) and is **rejected
   ("Unknown option") on the dev machine's Solus build** (verified on the dev
   machine, 2026-12-09); `--nested` was removed upstream in GNOME 49/50. On
   GNOME 50+ plain builds a windowed nested session is not possible at all (an
   upstream report shows the identical EBUSY). Where the flag exists:

   ```bash
   export G_MESSAGES_DEBUG=all SHELL_DEBUG=all
   dbus-run-session gnome-shell --devkit --wayland    # package: mutter-devkit / mutter-dev-bin
   # inside the nested desktop:
   gnome-extensions enable opencode-limits@malyshevio.github.io
   ```

   After each JS edit: close the nested shell window and re-run. No logout of
   the real session needed. Point it at the work tree with the
   `~/.local/share/gnome-shell/extensions/<uuid>` symlink
   (`scripts/install-dev.sh`) — note `GNOME_SHELL_EXTENSIONS_PATH` is a
   **no-op** on this build (verified on the dev machine, 2026-12-09: zero
   references in shell/mutter/gjs; discovery is purely the XDG data-dir
   symlink). QoL wrapper that propagates the Wayland socket for D-Bus-activated
   apps: [Discourse 28850](https://discourse.gnome.org/t/process-for-iterating-developing-an-extension-on-wayland/28850).

3. **`scripts/reload.sh` (disable→enable) and prefs/stylesheet iteration need
   no restart at all** (see table) — but disable/enable never re-reads
   `extension.js`, so this covers CSS/prefs/GSettings only.

4. **Extension Reloader** (community tool, dev machine only):
   <https://codeberg.org/som/ExtensionReloader> (ESM port for 45–49:
   <https://github.com/Pol-Valentin/gnome-extension-reloader>). It copies the
   extension dir to /tmp under a **new UUID** and loads that — genuine
   in-session JS reload on Wayland. EGO reviews such "extension reloaders"
   case-by-case, so it is a development tool, never a dependency.

**Relation to AGENTS.md's dev-loop preference ordering:** `scripts/reload.sh`
stays first — it is the whole loop for `stylesheet.css`/`prefs.js`/GSettings
changes. For JS changes it cannot help (ESM cache), so AGENTS.md's step 2
"nested shell session for changes that break the shell" means the **headless
fresh-process harness (1)** on plain builds and the windowed devkit/nested
shell (2) only on builds that have it. Full session re-login stays the last
resort — and on plain builds it is the only way to get interactive clicks.

**First discovery (verified on the dev machine, 2026-12-09, GNOME 51.1):**
there is **no hot-discovery** — a `~/.local/share/gnome-shell/extensions/<uuid>`
symlink created after session start stays invisible until a new shell process
(no file monitor in the `collectFromDatadirs` scan, and re-creating the symlink
does not make `gnome-extensions list` see it). Plan one new-shell-process per
fresh install; afterwards enable/disable is instant.

### Logging & debugging

```bash
journalctl -f -o cat /usr/bin/gnome-shell      # extension.js logs
journalctl -f -o cat /usr/bin/gjs              # prefs.js logs
# filtered:
journalctl --user -f -o cat /usr/bin/gnome-shell | grep opencode-limits
```

- Use `this.getLogger()` (Shell 48+; verified working on the dev machine's
  51.1 — log lines carry the extension name). Keep
  logging sparse — "excessive logging" is an EGO rejection reason.
- Looking Glass: `Alt+F2` → `lg`. Eval / D-Bus `Eval` requires unsafe mode
  (`global.context.unsafe_mode = true` in lg, or `gnome-shell --unsafe-mode`).
  Eval'd code cannot contain `import`; expose debug handles explicitly
  (e.g. `global.opencodeLimits = this` while debugging).

D-Bus controls (verified interface `org.gnome.Shell.Extensions`, 51.1):

```bash
gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell \
  --method org.gnome.Shell.Extensions.ListExtensions
gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell \
  --method org.gnome.Shell.Extensions.GetExtensionErrors "['opencode-limits@malyshevio.github.io']"
```

Note (verified on the dev machine, 2026-12-09): gdbus marshals an empty errors
array as `(@as [],)`, **not** `([],)` — verification scripts should accept both
forms (as `scripts/reload.sh` does).

Tests (Shell 50+): `gnome-shell-test-tool --extension pkg.zip tests/test.js` is
a separate, still-valid path (**unverified live**); `gnome-shell-test-tool
--devkit` is dead on the dev machine (it forwards to the rejected `--devkit`
flag). The smoke-test pattern is the headless harness in §6 item 1.

**Harness hazards & Eval observability (verified sprint 002 S8 / sprint 004
S7, S11, S12 / sprint 005 S7, S9 — 2026-12-10…11):**

- **Shared-dconf hazard:** a throwaway session's `gnome-extensions
  disable/enable` can write the **user's real** `org.gnome.shell
  enabled-extensions` dconf key (observed: the real session's list was
  modified during a harness sweep; it was only restored because the locked
  session re-syncs the key on lock — GNOME 48+ disables user extensions while
  locked). Future harness plans must **snapshot and restore** the key around
  the run, or run under a separate dconf profile. Never assume a throwaway
  `dbus-run-session` isolates dconf — it does not.
- **Runtime source liveness IS observable in Eval** — supersedes the "runtime
  source enumeration is not observable" claim in sprint-002's plan (S6
  note e): with `--unsafe-mode`,
  `GLib.MainContext.default().find_source_by_id(id)` returns `null` after
  `source_remove(id)` — verified per-toggle in S8's teardown sweep (timer id
  `ALIVE` before disable → `GONE` after). Reuse this in M4's "no sources on
  disable" acceptance instead of static pairing greps alone.
- Eval gotchas that cost harness runs (S8): string results are
  double-encoded (`(true, '"ALIVE"')`), so token greps must expect the
  escaped form; every field a snapshot asserts must be present in the Eval
  payload (a missing field reads as JSON `null` and mimics a product
  failure); exact-string compares through Python `json.dumps` need escaped
  forms (`\u2014`, `\u2013`), not literal glyphs.
- **Eval JSON-encodes a returned string** (sprint-004 S12) — the concrete
  shape of the double-encoding hazard for bulk payloads: a base64 result
  arrives as a JSON string literal; strip the outer quotes before decoding.
- **`DCONF_PROFILE=user-db:NAME` alone is NOT a valid profile form**
  (sprint-004 S11/S12): dconf reports "unable to open named profile … using
  the null configuration" and silently falls back. The working form is an
  absolute **profile file** whose content is `user-db:NAME`, with
  `XDG_CONFIG_HOME` redirected to a throwaway dir, **both exported outside
  `dbus-run-session`** — a pre-existing session `dconf-service` otherwise
  silently writes the real db (reproduced; those writes were lost without a
  flush).
- **One-shot writers flush with the *static* `Gio.Settings.sync()`** — there
  is no per-instance `.sync()`. Without the flush a short-lived writer loses
  writes (sprint-003 S7: string keys lost while the int64 landed; sprint-004
  S12: `enabled-extensions`/`key-auto-detect` lost and the headless shell
  booted the distro-default extension set).
- **Extensions D-Bus object-path gotcha:** the interface
  `org.gnome.Shell.Extensions` is exported at **`/org/gnome/Shell`**, not at
  `/org/gnome/Shell/Extensions` (sprint-004 S12).
- **`dconf watch` is not a valid write-order instrument** (sprint-004 S7):
  dconf batches fast writes and emits notifications in the daemon's own
  order — a three-key token write arrived reordered (both persist and wipe).
  It can assert **set equality** only; write-order contracts need a
  `Gio.Settings` API-level recording shim or the mock suite (architecture
  A9 rule 5).
- **Shared-HOME `install` quirk (sprint-005 S7, 2026-12-11, gnome-extensions
  51.2):** `gnome-extensions install --force` with only `XDG_DATA_HOME`
  redirected (real `HOME`) fails with `Can't recursively copy directory`
  (exit 2) — even for a minimal 1 122-byte fixture extension; it succeeds once
  `HOME` **or** `XDG_CACHE_HOME` is isolated too (`XDG_STATE_HOME` alone is not
  enough). Root cause not established. Harness rule: isolate the whole
  `HOME`/XDG set (or at least `XDG_CACHE_HOME`) together with `XDG_DATA_HOME` —
  also a stricter fresh profile. Full record in §7 (sprint-005 D-S7-1/R-S7-1).
- **Real-session screenshots (sprint-004 S11; amended sprint-005 S9, 2026-12-11):**
  `org.gnome.Shell.Screenshot` D-Bus is caller-restricted on 51 — the
  `DBusSenderChecker` accepts only `org.gnome.SettingsDaemon.MediaKeys` and the
  portal backend, so direct `gdbus` gets `Screenshot is not allowed` — and
  `grim` is unsupported on this compositor. The XDG portal
  (`org.freedesktop.portal.Screenshot`, non-interactive/silent) worked without
  unsafe mode in sprint-004 S11 but is **flaky**: in the sprint-005 S9 session
  it produced no Response signal within 20 s. The reliable route is in-process
  from Eval (unsafe mode): `Shell.Screenshot.screenshot_stage_to_content()` +
  `Shell.Screenshot.composite_to_stream()` (the same C path the PrintScreen
  keybinding uses) → full-stage PNG, then crop. Screenshots via the in-process
  route need unsafe mode; panel/menu interaction likewise
  (`global.context.unsafe_mode = true` via Looking Glass or `--unsafe-mode`).

## 7. Packaging & publishing

```bash
gnome-extensions pack --force --out-dir=dist --extra-source=lib \
  --extra-source=<every non-standard file>
gnome-extensions install --force --print-uuid dist/<uuid>.shell-extension.zip
gnome-extensions enable <uuid>
```

- `pack` includes only `extension.js`, `metadata.json`, `prefs.js`,
  `stylesheet*.css`, `schemas/`, `po/` — **everything else needs
  `--extra-source`** (classic packaging bug; verify zip contents).
- **Packer behavior verified on the dev machine (gnome-extensions 51.1,
  gjs 1.90.1 — sprint 001 / S7, 2026-12-09; **re-verified 2026-12-11 on
  gnome-extensions 51.2 / gjs 1.90.2 (sprint-005 S5/S7) — behaviours below
  unchanged**):**
  - `pack --out-dir=<dir>` **segfaults (exit 139)** when the out-dir does not
    exist (5 observed crashes) — `mkdir -p` it first (`scripts/pack.sh` does).
  - The packer is stricter than the bullet above suggests: it ships
    `stylesheet.css` + `stylesheet-dark.css`/`stylesheet-light.css` and
    filters `schemas/` to `*.gschema.xml` only — stray files in `extension/`
    (`extension.js~`, `schemas/stray.txt`, `stylesheet-junk.css`) do NOT ship.
  - The zip does **not** contain `schemas/gschemas.compiled` even when the
    checkout has one; `gnome-extensions install` compiles schemas at install
    time (verified: the installed dir gains a fresh `gschemas.compiled`) —
    so a 5-entry zip is a working zip.
  - `--extra-source=lib` with an **empty** `lib/` leaks a bare `lib/`
    directory entry into the zip — gate the flag on `lib/` being non-empty.
  - `po/` is msgfmt-compiled into `locale/` in the zip; a `po/` without
    `.po` files leaks an empty `locale/` entry (sibling of the `lib/` leak).
  - **DANGEROUS (verified sprint 002 / S7, 2026-12-10, gnome-extensions 51.1 —
    supersedes the earlier "install replaces the symlink" note):**
    `gnome-extensions install --force` of a zip while the extension dir is a
    dev **symlink** EMPTIES the symlink's target — the repo checkout's
    `extension/` directory (all files deleted) — and only then fails with
    `Can't recursively copy directory` (exit 2). Reproduced in isolation with
    a temp `XDG_DATA_HOME` (9 target files → 0). **Always unlink the dev
    symlink first** (`rm -f ~/.local/share/gnome-shell/extensions/<uuid>`)
    before installing a zip; restore the dev checkout afterwards with
    `./scripts/install-dev.sh` (it deliberately refuses to clobber a real
    directory). A damaged checkout can be restored byte-identically from the
    installed copy or a freshly packed zip.
  - **Zip audit / manifest (verified sprint 002 / S7):** a whitelist can never
    *require* entries, so verify every module ships: every file under
    `extension/lib/` must appear as `lib/<relpath>` in the zip — a dynamic
    tree-vs-zip check (`scripts/pack.sh`; GNU `find -printf`, Linux-only).
    Negative-tested both ways (ship-flag removed; file silently dropped from
    the zip) → loud failure. Plain `gnome-extensions pack extension/` omits
    `lib/` entirely once the extension uses it — `./scripts/pack.sh` is the
    supported path.
- **Nonexistent `--extra-source` is ignored SILENTLY (verified sprint-005 S5
  probe C4, 2026-12-11, gnome-extensions 51.2):** a wrong `--extra-source`
  path packs fine (`pack-exit=0`) with **no warning** and simply no entry —
  and since a whitelist can never *require* entries, the only real guard is a
  **required-entries audit that fails the build** (`scripts/pack.sh`'s
  `REQUIRED` set, negative-tested N2) plus a byte-compare of shipped vs
  canonical files (N4). Proven for the LICENSE route: `--extra-source=../LICENSE`
  ships the repo-root file at the zip root (`..` resolves **relative to the
  source directory**, not the cwd — probe C2; absolute paths also work, C3);
  a stray `extension/LICENSE` is filtered out like any other stray file
  (probe A). Route verified on 51.2 only — 45–48 packers unverified
  (sprint-005 R-S5-2).
- **The zip is NOT byte-reproducible (verified sprint-005 S5, 2026-12-11,
  gnome-extensions 51.2):** the packer stamps the `schemas/` **directory
  entry** mtime at pack time, so every run yields a **different zip sha256**
  with identical per-entry content (four shas over four runs; per-entry sha256
  manifests identical), and entry **order** may differ between runs (`lib/`
  enumeration — sprint-005 S7). Pin the artifact sha at build time and compare
  **sorted per-entry manifests**, never zip bytes. Consequence for releases:
  publish exactly the pinned artifact; any repack (even a metadata typo fix)
  needs a new pin and a fresh install-smoke.
- **`install` into a redirected profile fails on a shared `HOME` (verified
  sprint-005 S7, 2026-12-11, gnome-extensions 51.2):** with only
  `XDG_DATA_HOME` overridden (real `HOME`), `gnome-extensions install --force`
  fails `Can't recursively copy directory` (exit 2) — even for a minimal
  1 122-byte fixture extension; it succeeds once `HOME` **or**
  `XDG_CACHE_HOME` is isolated too (`XDG_STATE_HOME` alone does not help).
  Root cause not established. Harness rule (§6): isolate `HOME` (or at least
  `XDG_CACHE_HOME`) together with `XDG_DATA_HOME` (sprint-005 D-S7-1/R-S7-1).
- **`uninstall` of a *running* extension needs a re-login to come back
  (sprint-005 S9, D-S9-1):** `extensionDownloader.uninstallExtension()` calls
  `Main.extensionManager.unloadExtension()`, which drops the extension object
  from the running shell's map, and `_loadExtensions()` runs only at shell
  start (51.2 `extensionSystem.js`) — so an immediate re-install stays
  invisible until the next shell process. For an in-session replacement, remove
  the installed directory (`rm -rf …/<uuid>`; the README uninstall route) and
  use `install-dev.sh`/`reload.sh`; use the CLI `uninstall` for real removal
  (verified clean in the sprint-005 S7 smoke).
- `gnome-extensions upload --accept-tos` (Shell 49+) uploads to EGO directly.
- EGO review essentials: GPL-compatible license (GPL-3.0-or-later OK);
  **"Extensions must not be AI-generated"** — AI assistance is allowed as a
  tool, but the author must understand and justify every line; minimal,
  consistent code, no LLM-prompt comments; clean `disable()` (destroy every
  actor, disconnect signals, remove every source) is the #1 rejection reason;
  no binaries, no telemetry, no minified code.
  Guidelines: <https://gjs.guide/extensions/review-guidelines/review-guidelines.html>
- i18n (optional later): `"gettext-domain"` in metadata, wrap strings with
  `gettext`, `po/` + `--podir=po`.

## 8. Gotchas checklist

1. disable/enable never re-reads JS (ESM cache) — design the loop around a
   fresh shell process (headless harness baseline; devkit/nested window where
   the build has it).
2. Fresh installs are discovered at shell startup only (verified on the dev
   machine, 2026-12-09, 51.1: no hot-discovery).
3. `disable()` must be synchronous in 51 and clean everything.
4. No `Alt+F2 r`, no X11 restart; `--nested` gone since 49, `--devkit` only on
   `HAVE_DEVKIT` builds — GNOME 50+ plain builds cannot run nested at all.
5. `ReloadExtension` D-Bus is a stub.
6. St `vertical` gone in 51 → `orientation` (but prefer menu-stacked rows).
7. `cr.$dispose()` in every `vfunc_repaint()`.
8. Eval needs unsafe mode; no `import` inside Eval.
9. No Gtk/Adw in shell code and vice versa.
10. `pack` silently omits non-standard files → `--extra-source`.
11. Symlinked dev checkout: compile schemas manually.
12. Prefs hot-reload works, shell JS doesn't — don't confuse when judging
    "did my change take effect".
13. `Soup.Session` timeout defaults to forever — set it; cancel on disable.
14. Keep code minimal and explainable (EGO anti-AI-generated policy).
15. `shell-version` must not claim unreleased versions.
16. UUID namespace must be personal (`@malyshevio.github.io`), never `gnome.org`.
17. `GNOME_SHELL_EXTENSIONS_PATH` is a no-op (verified on the dev machine,
    2026-12-09) — discovery is the `~/.local/share/gnome-shell/extensions/`
    symlink via XDG data dirs only.
18. gdbus renders an empty errors array as `(@as [],)`, not `([],)` — accept
    both in verification scripts.
19. Check the **gjs** floor for GLib APIs, not the GLib version annotation —
    `GLib.timeout_add_once` is GLib 2.74 but gjs 1.88+ (GNOME 50+); use
    `timeout_add` + `SOURCE_REMOVE` (§2 note, sprint-004 S10).
20. `DCONF_PROFILE` must point at a profile **file** (content
    `user-db:NAME`); the env value `user-db:NAME` alone silently falls back
    to the null configuration (§6, sprint-004 S12). One-shot writers flush
    with the **static** `Gio.Settings.sync()`.

## 9. Unverified / open

- Soup version pinning inside the shell process (practice says 3.0; no
  explicit doc guarantee).
- Extension Manager "reload": no such feature found in its docs.
- `gnome-shell-test-tool --extension pkg.zip tests/test.js` (Shell 50+): a
  separate path that has not been run live (the `--devkit` variant of the tool
  is verified dead on the dev machine).
- EGO review turnaround, and how review treats our packaging choices
  (`gnome-extensions upload`, `--extra-source` layout) — untried end-to-end.

Resolved by machine verification (sprint 001, 2026-12-09) — kept for the
record: no hot-discovery on 51 (a post-startup symlink stays invisible);
`--devkit`/`--nested` rejected on the dev machine's build, so the working JS
loop is the headless fresh-process harness; `GNOME_SHELL_EXTENSIONS_PATH` is a
no-op; `dbus-run-session gnome-shell --wayland` is not nested (EBUSY).
