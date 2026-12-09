# Research: GNOME Shell extension platform (Phase 2) ✅

**Status:** verified 2026-12-09 via gjs.guide, gnome-shell 51.1 sources, GNOME
Discourse, and shipping extensions. Unverified claims are marked.
**Target:** GNOME Shell 45–51 (dev machine: 51.1, Wayland, gjs 1.90.1),
GTK4/libadwaita prefs, Extension Manager installed.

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
| 49 | `--nested` removed → `--devkit`; `Meta.Rectangle`→`Mtk`; ClickAction→gestures; `gnome-extensions upload` | dev loop |
| 50 | X11 sessions removed (no `Alt+F2 r` restart); `GLib.timeout_add_once()` | dev loop |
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
| `prefs.js` | ✅ | prefs run in the `org.gnome.Shell.Extensions` D-Bus service which exits ~2 s after the dialog closes; reopening re-imports |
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

**What DOES work (our dev loop, in order of preference):**

1. **Devkit nested shell** (GNOME 49+; 45–48 used `--nested`):

   ```bash
   export G_MESSAGES_DEBUG=all SHELL_DEBUG=all
   dbus-run-session gnome-shell --devkit --wayland    # package: mutter-devkit / mutter-dev-bin
   # inside the nested desktop:
   gnome-extensions enable opencode-limits@malyshevio.github.io
   ```

   After each JS edit: close the nested shell window and re-run. No logout of
   the real session needed. Point it at the work tree:
   `export GNOME_SHELL_EXTENSIONS_PATH=/path/to/worktree`.
   QoL wrapper that propagates the Wayland socket for D-Bus-activated apps:
   [Discourse 28850](https://discourse.gnome.org/t/process-for-iterating-developing-an-extension-on-wayland/28850).

2. **Extension Reloader** (community tool, dev machine only):
   <https://codeberg.org/som/ExtensionReloader> (ESM port for 45–49:
   <https://github.com/Pol-Valentin/gnome-extension-reloader>). It copies the
   extension dir to /tmp under a **new UUID** and loads that — genuine
   in-session JS reload on Wayland. EGO reviews such "extension reloaders"
   case-by-case, so it is a development tool, never a dependency.

3. Prefs and stylesheet iteration needs no restart at all (see table).

**First discovery caveat:** a newly installed extension is only discovered at
shell startup (unverified on live 51 whether `gnome-extensions install` now
hot-discovers — assume it doesn't). Plan one new-shell-process per fresh
install; afterwards enable/disable is instant.

### Logging & debugging

```bash
journalctl -f -o cat /usr/bin/gnome-shell      # extension.js logs
journalctl -f -o cat /usr/bin/gjs              # prefs.js logs
# filtered:
journalctl --user -f -o cat /usr/bin/gnome-shell | grep opencode-limits
```

- Use `this.getLogger()` (Shell 48+) so lines carry the extension name. Keep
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

Headless/CI (bonus): `gnome-shell-test-tool --extension pkg.zip tests/test.js`
(Shell 50+); smoke-test pattern via `gnome-shell --headless --no-x11
--virtual-monitor 1920x1080 --wayland --unsafe-mode` inside `dbus-run-session`.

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

1. disable/enable never re-reads JS (ESM cache) — design the loop around
   devkit/reloader.
2. Fresh installs are discovered at shell startup only.
3. `disable()` must be synchronous in 51 and clean everything.
4. No `Alt+F2 r`, no X11 restart, `--nested` → `--devkit`.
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

## 9. Unverified / open

- Whether GNOME 51 `gnome-extensions install` hot-discovers extensions
  (assume: no).
- Exact `--devkit` flag syntax variations across distros (gjs.guide shows
  `dbus-run-session gnome-shell --devkit --wayland`; needs a live check on the
  dev machine).
- Soup version pinning inside the shell process (practice says 3.0; no
  explicit doc guarantee).
- Extension Manager "reload": no such feature found in its docs.
