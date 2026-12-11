# Sprint 004 — M4: Polish: UX and resilience

| Field | Value |
|---|---|
| Milestone | M4 (ROADMAP.md — USER REQUIREMENTS block + M4 originals + recorded leftovers) |
| Sprint | 004 (builds on accepted sprints 001–003, tags v0.1.0–v0.3.0) |
| Owner | `sprint-planner` (plan) / `coder` (execution) |
| Created | 2026-12-10 |
| Status | ☑ implemented — ✅ verified 2026-12-11 (planner verdict **PASS**) |
| Verification verdict | **PASS** — every ROADMAP M4 acceptance item holds against the S12 evidence table (planner sanity-check 2026-12-11: 6/6 `gjs -m` suites `ALL PASS`, `node --check` OK, `glib-compile-schemas --strict` OK, signal inventory 7/7, hint label ships **without** `x_expand` (the line-4 fix is in the file), `makeGsettingsTokenStore` unified per A8, `timeout_add_once` survives only as its explanatory comment, `Retry-After` unread). Per item: (a) **six states** (acceptance) — S12 O9: live ok / expired key (real 401) / no key configured; seam rate-limited / entitlement / network error (live-unreachable, labeled per research risk 3) + S12's fresh-process `none` renders; (b) **user requirements** — U1 consumption default + live toggle (S2 harness: `6.5/7.5/9.5em` + `65/75/95% used` ↔ `3.5/2.5/0.5em` + `35/25/5% left`, UREQ delta 0; S11 line 1 live `0/51/75% used` ↔ `100/49/25% left`) and U2 thresholds ≥70/≥90 + always-red `rate-limited` (S2 boundary rows 69/70/89/90/100; S11 line 2 LG renders with live colour samples `#c88800`/`#c01c28`) — the `ok`/`limited` status classes kept their role; (c) **M4 originals** — O1 icon tightest (S3 + S11 live amber/red samples), O2 tooltip (S4 + S11 live verbatim `Tightest limit — Monthly: 75% used · resets in 2d 1h · Dec 13, 2026, 2:14 PM`), O3 countdown contract byte-identical + `Intl` absolute time in the tooltip (D12), O4 reduced motion gated on `enable_animations` (real key flipped live in S11), O5 backoff 60→120→…→1800 s cap measured from the armed source + S11 line-9 live outage/recovery (`failures 1→2`, `nextDelayMs 300000→600000`), O6 status-row reflow (S5 shipped; S11 live-found the wide-popup ellipsis defect → `x_expand` fix → `216×34` = 2 line boxes, popup width delta 0 px, fresh-process A/B control reproduces the old `216×17` state), O7 GNOME 45–51 compat (S10 28-row audit; one real 45–49 breakage found and fixed — `GLib.timeout_add_once` is gjs 1.88+/GNOME 50+ despite the GLib 2.74 floor → `timeout_add` + `SOURCE_REMOVE`; zero version gates needed), O8 Wayland live + X11/45–47 audit-only; (d) **acceptance closing lines** — A1 manual matrix 11/11 ticked (S11 + line-4/line-9 addenda), A2 `disable()` teardown (S11 line-10 LG transcript + S12 consolidated 5× torture: all ids `null`, sources `GONE` via `find_source_by_id`, actor sweep `[]`, `GetExtensionErrors (@as [],)` after every disable **and** re-enable). **Honest caveats (none fail a bullet):** X11 and GNOME 45–47 are **audit-verified / live-unverified** (no such session exists on this machine — S10, S11 line 11; user field reports are the missing evidence); the real session runs **pre-line-4-fix JS** until the next shell start (ESM cache), so the fixed two-line hint needs one human one-look after the next login (S12 §1 caveat — the only outstanding confirmation; everything else was measured against the live widget or the shipped file); the S11 live-operation ledger closed at **2/2** (live 401 + device-flow start, both documented; zero scripted traffic in S1–S10 and S12). Deviations ratified in `docs/planning/architecture.md` A10–A14 + the A9 write-order fix (18em cap, structural retry bound, backoff semantics, tooltip approach, `dconf watch` is not a write-order instrument). Folded to M5: stale prefs polling subtitle («Takes effect in a later milestone» — wrong since M2), runtime-disabled-while-enabled investigation, the line-4 one-look, CHANGELOG M4 entries. |

## Goal

When this sprint is done, the popup bars show **consumption by default**
(fill = percent used, suffix `N% used`) with a prefs switch **"Show
consumption"** to flip to the remaining view (`N% left`) live; bar fills and
the panel icon turn **amber at ≥70 % and red at ≥90 % consumed (always red
when rate-limited)** in both display modes; the panel icon reflects the
tightest limit with a hover tooltip; the popup survives long error states
(reflowed status row), renders thinner bars, backs off on 429/5xx, retries a
fresh-token 401 once, and the whole thing passes a 45–51 compat audit and a
manual test matrix — with `disable()` leaving nothing behind.

## Context

### Sources of truth

- `ROADMAP.md` → **M4 scope is authoritative** (USER REQUIREMENTS block:
  bar-mode toggle defaulting to consumption, thresholds 70/90, always red on
  rate-limited) + acceptance paragraph (six states, manual matrix,
  Looking-Glass teardown check).
- `docs/planning/architecture.md` **A8** (token-store duplication → collapse,
  "done with a flag, never silently") and **A9** (dconf/GSettings harness
  rules: `Gio.Settings.sync()` in one-shot writers; `DCONF_PROFILE` set
  **outside** `dbus-run-session`; real `enabled-extensions` guard; real dconf
  + snapshot/restore when user tokens must be visible).
- `docs/research/gnome-shell.md` — §2 version deltas 45→51 (incl. "no
  vertical `St.BoxLayout` needed if rows stack; anything newer than 45 gets a
  `Config.PACKAGE_VERSION` gate"), §3 popup/bar patterns, §6 dev loop matrix
  + harness hazards (ESM cache ⇒ JS = headless fresh-process harness;
  Eval double-encoding; `find_source_by_id()` observable), §8 gotchas.
- `docs/sprints/sprint-001.md` S5 feedback: **finding A** (St.Bin centers a
  non-expanding child — `x_align: START` fix), **finding B** (row
  `ClutterBoxLayout` stretches children cross-axis; CSS `height: 0.6em` is a
  floor; thinner bars need row padding **or a wrapper that centers a
  natural-size child**), **finding C** (theme colors: `alpha(@theme_*,…)`
  **breaks the whole stylesheet parse on 51**; `-st-accent-color` +
  `st-*()` verified on St 51.1 only, parse-unverified on 45–46; the safe
  45–51 form is rgba/hex literals).
- `docs/sprints/sprint-002.md` S5 feedback (status row: primary + hint side
  by side, long states widen the popup; exact error strings and
  keep-or-zero behaviour are a contract — do not reword) and note 8
  (`resetsAt` "window not started" relabel — semantics unverified).
- `docs/sprints/sprint-003.md` S6/S9 feedback + risks 3–4: inline
  `makeSettingsTokenStore` in `extension.js` vs shared
  `makeGsettingsTokenStore` in `lib/oauth.js` (byte-identical behaviour);
  self-write filter consequence; 401-with-fresh-token renders the expired row
  without a refresh retry (deferred to M4 = **S8 of this sprint**); waiting
  rows never captured on screen (→ S11 manual step).

### Shipped code map (M2+M3 — the seams this sprint touches)

- `extension/extension.js` — `STATUS_LABELS` / `OAUTH_STATUS_LABELS` /
  `OAUTH_STATUS_HINTS`; rows built as `this._rows = [{key, fill, suffix,
  countdown}]` (keys `rolling|weekly|monthly`), `_barSuffixes`; `_renderUsage(model, source)`
  sets `fill.style = fillWidthStyle(remaining / 100)`, suffix
  `` `${remaining}% left` ``, countdown `resets in ${formatCountdown(...)}`;
  `_renderError(kind, source, httpStatus)` (keep-or-zero, status row at menu
  index 0); `_refresh()`; `stateObj` debug mirrors (`_lastFetchAt` is the
  **extension** field, not the indicator mirror); signal inventory (5
  connects / 5 disconnects after S6); inline `makeSettingsTokenStore`.
- `extension/lib/usage.js` — **pure** (zero `gi://`, zero logging):
  `parseUsage`, `remainingPercent`, `formatCountdown`, `classifyResponse`,
  `classifyTransportError`, `statusHint`, `fillWidthStyle` (TRACK_WIDTH_EM =
  10). New pure helpers land here (S1/S3/S4/S9).
- `extension/lib/oauth.js` — pure: `TokenManager`
  (`getValidAccessToken`, `revokeAndWipe`, seam fields
  `_deviceTokenEndpoint`/`_revocationEndpoint`) + `makeGsettingsTokenStore`.
- `extension/lib/keys.js` — `resolveKey` priority settings → oauth →
  auto-detect chain; `SOURCES`.
- Schema `extension/schemas/org.gnome.shell.extensions.opencode-limits.gschema.xml`
  — existing keys **are a stable contract, never renamed**: `api-key` (`s`),
  `polling-interval` (`i`), `key-auto-detect` (`b`), `oauth-access-token`
  (`s`), `oauth-refresh-token` (`s`), `oauth-expires-at` (`x`).
- `extension/stylesheet.css` — literals only: track
  `rgba(128,128,128,0.25)`, fill `#3584e4`, status primary `#c01c28`, hint
  `rgba(128,128,128,1)`; classes `opencode-limits-bar-track` /
  `-bar-fill` / `-status-row` / `-status-row-error` / `-status-row-hint`.

### Facts verified for this sprint (2026-12-10, dev machine, St-51.typelib + gjs)

- **There is no tooltip API in St.** `StTooltip` was removed in GNOME 3.3.90;
  the St-51 typelib and `libst-51.so` contain zero tooltip symbols (checked).
  GNOME Shell's own tooltip is a hand-rolled `St.Label` subclass in
  `js/ui/screenshot.js` (hover → 300 ms `GLib.timeout_add_once` → position
  from `get_transformed_extents()` → `ease({opacity})` fade). S4 mirrors that
  pattern — do not hunt for a platform tooltip property.
- `St.Settings.get().enable_animations` is a boolean property on this build —
  the reduced-motion gate for the tooltip fade.
- `St.Tooltip`-less world means the tooltip is **supplementary** (Gnome HIG:
  never essential info) — it repeats the popup's numbers only.

### Design decisions (this plan resolves the open constraints)

1. **New settings key: `show-consumption` (`b`, default `true`)** — not
   `bar-mode`. The user requirement is a binary prefs switch ("Show
   consumption", ON by default per the 2026-12-10 decision), and the existing
   convention is one boolean key per switch (`key-auto-detect` ↔ "Auto-detect
   API key"). An enum `bar-mode` would be a wider contract than the product
   needs, and every settings key is forever (stable-keys constraint) — a third
   display mode, if ever wanted, is a non-breaking **addition** then. Existing
   keys untouched.
2. **Thresholds are named constants, not settings:**
   `CONSUMED_WARN_PCT = 70`, `CONSUMED_CRIT_PCT = 90` in `lib/usage.js`. The
   user picked 70/90 as defaults and no configurability requirement exists;
   a settings knob nobody asked for is permanent surface (same rationale as
   dropping `oauth-client-id` in sprint-003). Promoting to settings later is
   additive and non-breaking. Threshold logic **keys on consumption
   (`window.percent`) regardless of display mode** — the mode changes fill and
   suffix only.
3. **Threshold colors via style classes + CSS literals** on the bar fill:
   `opencode-limits-bar-warn` (`#c88800`, amber readable on light+dark) and
   `opencode-limits-bar-crit` (`#c01c28`, the existing error red), base fill
   `#3584e4` unchanged below 70 %. `rate-limited` ⇒ crit always. The existing
   `ok`/`limited` status classes keep their current role (untouched).
4. **`-st-accent-color` upgrade: closed as won't-fix for 45–51** (sprint-001
   S5-C item closed here). Rationale: parse is unverified on 45–46 and a
   parse failure aborts the whole extension; a version-gated stylesheet adds
   moving parts for cosmetic gain; the threshold palette (amber/red vs accent)
   makes the accent less load-bearing anyway. Safe rgba/hex literals it is.
   The S5-C CSS-lab data stays in sprint-001 as the record.
5. **Tooltip = hand-rolled hover label** (see verified facts): one `St.Label`
   in `Main.layoutManager.uiGroup`, hover on the panel button, 300 ms delay,
   fade only when `St.Settings.get().enable_animations`. Text (exact; pure
   helper `tooltipText` in `lib/usage.js`):
   `Tightest limit — ${label}: ${percent}% used · resets in ${formatCountdown(resetsAt, nowMs)}`
   with `percent` = raw consumption (consistent with decision 2), label ∈
   `5-hour`|`Weekly`|`Monthly`; `extension.js` appends ` · ${absolute}` where
   absolute = `new Intl.DateTimeFormat(undefined, {dateStyle: 'medium',
   timeStyle: 'short'}).format(new Date(resetsAt))` — **this is the
   locale-safe time** (system-locale `Intl`, no hand-rolled date format).
   In error states the tooltip text is the status row's primary label.
   Tightest = highest `percent`; a `rate-limited` window always outranks;
   tie-break `rolling` → `weekly` → `monthly`.
6. **Status row reflow: the hint moves to its own stacked menu row** (two
   `PopupBaseMenuItem({reactive: false})` siblings), not a vertical box — the
   menu stacks rows for free, so **no version gate is needed** (research §2
   preferred pattern). The hint label additionally gets `line_wrap: true`
   with a width cap so the longest existing hint
   (`Legacy OpenCode login key expired — create a new key`) wraps instead of
   widening the popup. No existing string changes.
7. **Thinner bars: wrap the track in an `St.Bin`** that the row stretches,
   with the track (`y_expand: false`, natural height 0.6em) centered by the
   Bin layout — this composes sprint-001 findings A (Bin centers natural-size
   children) and B (the row stretches the wrapper, not the track). Fallback if
   the stretch defeats it: row padding (finding B's other option) — record
   which route shipped.
8. **Self-write filter consequence: accepted as shipped (closed).** An
   external sign-out while the popup shows `Sign-in expired or invalid` stays
   a no-op until the next poll (≤ 5 min) or popup-open refresh, which
   re-resolves to the `none`/auto-detect row. Both rows say "sign in again";
  distinguishing the manager's own wipe from an external one needs timing
  heuristics that would re-introduce the `auth-expired` → `none` flip the
  filter exists to prevent. S11 verifies the self-correction live.
9. **401→refresh-retry: exactly one forced refresh + one retry, only for
   source `oauth`** (a pasted key cannot be refreshed). If the retry also
   401s, the expired row renders. Never loops (per-fetch retry flag).
10. **Backoff on 429/5xx/network-error:** consecutive-failure backoff that
    re-arms the poll timer at `min(polling-interval × 2^failures, 30 min)`;
    any `ok` resets it. `Retry-After` is **not** read (server behaviour
    unverified — do not invent contract). Popup-open refresh keeps the
    existing 60 s throttle and is allowed during backoff (user intent).
    Graceful offline = the existing network-error rows + this backoff (no new
    strings).
11. **`resetsAt` "window not started" relabel: not done** (sprint-002 note 8
    closed as won't-fix): the semantics are unverified and `formatCountdown`
    already degrades to `unknown`/`now`. Recorded here so the item dies
    loudly, not silently.
12. **Countdown formatting stays byte-identical** (`4h 18m`, `3d 8h`,
    `<1m`, `now`, `unknown` — sprint-002 contract, already tested); the
    "locale-safe times" deliverable is the tooltip's absolute time (decision
    5) plus keeping all display strings in one place for gettext later.

### Exact additions (strings/classes — binary)

| Addition | Value |
|---|---|
| Prefs switch | group `Display` (new, below `Polling`), `Adw.SwitchRow` title `Show consumption`, bound to `show-consumption` (`active`, `DEFAULT`) |
| Suffix, consumption mode | `` `${percent}% used` `` (numeric rendering identical to today's `% left` — no rounding changes) |
| Suffix, remaining mode | `` `${remaining}% left` `` (unchanged) |
| Fill classes | base `opencode-limits-bar-fill` + `opencode-limits-bar-warn` / `opencode-limits-bar-crit` (mutually exclusive, added/removed per render; removed on error renders) |
| Icon classes | `opencode-limits-icon-warn` / `opencode-limits-icon-crit` on the `St.Icon` (`utilities-system-monitor-symbolic` name unchanged) |
| Tooltip text | decision 5 format (pure `tooltipText`) + ` · ` + `Intl` absolute time |
| CSS literals | warn `#c88800`, crit `#c01c28` (base `#3584e4` untouched) |

### Dev loop & harness discipline (A9 — mandatory)

- Pure modules: `gjs -m tests/<x>-test.js` — no shell.
- `extension.js`/CSS: **headless fresh-process harness**
  (`dbus-run-session gnome-shell --headless --no-x11 --virtual-monitor
  1920x1080 --wayland --unsafe-mode`) per JS edit (ESM cache —
  `reload.sh` cannot pick up `extension.js`); `stylesheet.css`-only tweaks →
  `./scripts/reload.sh` (hot). Harness scripts live in `/tmp/opencode/m4-sN/`,
  **never in `scripts/`**. Reference shapes (files may be gone — the recorded
  shapes in sprint-002/003 feedback are the reference): fixture `Soup.Server`
  pattern (`pause()` + explicit `unpause`), Eval snippets with
  `String.fromCharCode(92)` escapes, `stateObj` URL seams.
- dconf discipline: one-shot writers call `Gio.Settings.sync()` before exit;
  when an isolated profile is used the env goes **outside** the session
  (`env DCONF_PROFILE=… dbus-run-session -- bash inner.sh`); every throwaway
  run snapshots/restores the **real** `/org/gnome/shell/enabled-extensions`
  and the extension's keys (the isolated profile's copy grows distro defaults
  and is not the check); when the harness must see the user's data use real
  dconf + guard (never copy secrets into a second db).
- Prefs UI: reopen the prefs window (fresh service process per open — hot).
- Zero live `opencode.ai` traffic in S1–S10 (fixture AS + fixture `/usage`
  cover all logic). Politeness budget for the sprint: **≤ 2 live operations
  total**, both in S11 (one live 401 for the expired-key row; one device-flow
  sign-in start for the waiting-row capture — the sanctioned bounded poll
  sequence counts as one). The real session's own 5-min polling during manual
  checks is product traffic — do not add scripted requests on top.

## Tasks

Checkbox convention: the coder marks `- [x]` when done and appends blockers
to "Coder feedback" at the bottom. Acceptance criteria are binary. Each task
= one commit (Conventional Commits; suggested scopes: `feat(indicator)`,
`feat(prefs)`, `feat(usage)`, `feat(oauth)`, `test`, `docs`).

Execution order: S1 first (everyone consumes its helpers), then S2 → S3 → S4
(icon/tooltip build on the render), then S5–S9 in any order (independent),
then S10 (audits the final code), then S11 (manual, needs one re-login),
then S12.

---

### S1 — Pure display layer: `show-consumption` key + bar/level helpers

**Target files:**
`extension/schemas/org.gnome.shell.extensions.opencode-limits.gschema.xml`,
`extension/lib/usage.js`, `tests/usage-test.js`

**Implementation notes:**

1. Schema: add `show-consumption` (`b`, default `true`) with an English
   summary/description ("Show consumption (percent used) instead of
   remaining"). **Do not rename or touch existing keys.** Recompile
   `glib-compile-schemas --strict` (symlinked checkout: manual compile).
2. `lib/usage.js` (stays pure — zero `gi://`, zero logging):
   - `CONSUMED_WARN_PCT = 70`, `CONSUMED_CRIT_PCT = 90` (decision 2).
   - `barDisplay(window, showConsumption)` → `{fillFraction, suffix}`:
     consumption ⇒ `{fillFraction: percent / 100, suffix: \`${percent}% used\`}`;
     remaining ⇒ `{fillFraction: remainingPercent(percent) / 100, suffix:
     \`${remainingPercent(percent)}% left\`}`. Numeric rendering identical to
     today's suffixes (no rounding changes).
   - `consumptionLevel(window)` → `'normal' | 'warn' | 'crit'`:
     `window.status === 'rate-limited'` ⇒ `'crit'` always; else `percent >=
     CONSUMED_CRIT_PCT` ⇒ `'crit'`, `>= CONSUMED_WARN_PCT` ⇒ `'warn'`, else
     `'normal'`. Keys on `window.percent` **regardless of display mode**
     (decision 2).
   - `tightestWindow(model)` → `{key, label, percent, status, resetsAt}`:
     highest `percent`; `rate-limited` outranks; tie-break `rolling`,
     `weekly`, `monthly`; label map `rolling→'5-hour'`, `weekly→'Weekly'`,
     `monthly→'Monthly'` (decision 5). (Lands here in S1 although only S3/S4
     consume it — one pure-module edit instead of two.)
3. `tests/usage-test.js` — extend (keep all existing assertions green):
   - `barDisplay`: for a window `{percent: 30, …}` — consumption
     `{0.3, '30% used'}`, remaining `{0.7, '70% left'}`; the 100/0 edges;
     fractional percent passes through unrounded (`69.5% used`).
   - `consumptionLevel` boundary table: 69.9→normal, 70→warn, 89.9→warn,
     90→crit, 100→crit; `rate-limited` at percent 0 → crit; `ok` at 100 →
     crit (consumption keys the level).
   - `tightestWindow`: 30/100/50 → weekly; `rate-limited` at 5 % beats 90 %
     ok; tie 70/70/30 → rolling; labels exact.

**Acceptance criteria:**

- [x] `glib-compile-schemas --strict` exits 0 and
      `GSETTINGS_SCHEMA_DIR=$PWD/extension/schemas gsettings get
      org.gnome.shell.extensions.opencode-limits show-consumption` prints
      `true`.
- [x] `gjs -m tests/usage-test.js` exits 0 `ALL PASS` including every
      boundary row above; all pre-existing assertions untouched-green.
- [x] `usage.js` remains zero-logging and `gi://`-free (greps).

**Verification (runnable):**

```bash
cd /home/god/github.com/malyshevio/gnome-shell-opencode-indicator
glib-compile-schemas --strict extension/schemas/ && echo SCHEMA-OK
GSETTINGS_SCHEMA_DIR=$PWD/extension/schemas gsettings get org.gnome.shell.extensions.opencode-limits show-consumption
gjs -m tests/usage-test.js && echo USAGE-TEST-OK
grep -nE "console\.|\.log\(|print\(|gi://" extension/lib/usage.js && echo 'FAIL' || echo PURE-OK
```

**Dev loop:** `gjs -m` + schema compile — no shell.

---

### S2 — Shell render: consumption mode + threshold color classes + live toggle

**Target files:** `extension/extension.js`, `extension/stylesheet.css`

**Implementation notes:**

1. `_renderUsage`: compute `barDisplay(window,
   this._settings.get_boolean('show-consumption'))` per row; set
   `row.fill.style = fillWidthStyle(fillFraction)` and
   `row.suffix.set_text(suffix)`. Set the fill's classes per
   `consumptionLevel(window)`: add `opencode-limits-bar-warn` or
   `-crit` (exclusive; remove both otherwise). Error renders
   (`_renderError` zero-fill path) remove both classes. Existing `ok`/
   `limited` status classes untouched.
2. `stylesheet.css`: `.opencode-limits-bar-fill-warn` → `background-color:
   #c88800;` and `-crit` → `#c01c28;` (literals; the base `#3584e4` rule
   unchanged; class order in CSS decides precedence — put the two overrides
   after the base rule).
3. New signal `changed::show-consumption` → re-render from cache
   (`this._renderUsage(this._lastModel)` when present; no fetch — display
   toggles are presentation only) and, when an error row is shown, re-derive
   nothing (the error row is mode-independent). Bypass no throttle (there is
   no fetch), respect nothing else; **disconnect in `disable()`** — the
   signal inventory becomes 6 connects / 6 disconnects.
4. Prefs switch is S-something-free here: the `Adw.SwitchRow` lands in
   **S2's companion edit to `prefs.js`** — one group `Display` below
   `Polling`, title `Show consumption`, `settings.bind('show-consumption',
   row, 'active', Gio.SettingsBindFlags.DEFAULT)`. (`prefs.js` is hot —
   reopen the window to see it.)

**Acceptance criteria:**

- [x] Harness (fixture `/usage`, percents 65/75/95, statuses ok): consumption
      mode renders fills `6.5em/7.5em/9.5em` and suffixes
      `65% used/75% used/95% used`; fill classes `''`
      / `opencode-limits-bar-fill-warn` / `opencode-limits-bar-fill-crit`
      (Eval class read).
- [x] A `gsettings set show-consumption false` while enabled flips the
      rendered rows to `3.5em/2.5em/0.5em` + `35% left/25% left/5% left`
      **with `UREQ` unchanged** (no fetch), then back to consumption on
      `true`.
- [x] A fixture window with `status: 'rate-limited'` at percent 5 renders
      the `crit` class (always-red rule).
- [x] After `disable()`: `GetExtensionErrors` `(@as [],)`, signal inventory
      6/6 paired, comment-aware async-disable grep prints nothing.

**Verification (runnable):** harness in `/tmp/opencode/m4-s2/` (A9 wrapper
mandatory; fixture `/usage` + `stateObj._client` base-URL seam per the
sprint-002 S5 / sprint-003 S6 reference shapes):

```bash
node --check extension/extension.js && glib-compile-schemas --strict extension/schemas/
grep -nE 'timeout_add|source_remove|\.connect\(|\.disconnect\(' extension/extension.js   # inventory: 6/6 paired
grep -nE 'async[[:space:]]+disable' extension/extension.js | grep -vE '^[0-9]+:[[:space:]]*//' && echo 'FAIL' || echo SYNC-DISABLE-OK
# inside the throwaway session: fixture usage → Eval the row fills/suffixes/classes;
# gsettings set show-consumption false/true → re-Eval, assert UREQ delta 0
```

**Dev loop:** headless fresh-process harness per JS edit; CSS tweaks via
`./scripts/reload.sh`; prefs via window reopen.

---

### S3 — Icon reflects the tightest limit

**Target files:** `extension/extension.js` (stylesheet only if a color needs
the S2 classes' literals reused)

**Implementation notes:**

1. On every `_renderUsage`, compute `tightestWindow(model)` (S1) and set icon
   classes `opencode-limits-icon-warn` / `-crit` on the `St.Icon` per
   `consumptionLevel` of the tightest window (exclusive; remove both
   otherwise). Icon name `utilities-system-monitor-symbolic` unchanged. CSS:
   color the icon via the same literals (`#c88800` / `#c01c28`).
2. Error renders remove both icon classes (the icon returns to theme color;
   the status row carries the message). `disable()` needs no extra teardown
   (classes die with the indicator).

**Acceptance criteria:**

- [x] Harness: fixture 65/75/95 → icon class `crit` (tightest = 95 %);
      fixture 30/50/20 → no warn/crit class; fixture with a `rate-limited`
      window at 5 % → `crit`; after `_renderError('network-error','none')`
      → no icon class.
- [x] No new signals, no new sources (inventory unchanged from S2).

**Verification (runnable):** same harness shape as S2 (`/tmp/opencode/m4-s3/`);
Eval `Main.panel.statusArea['opencode-limits@malyshevio.github.io']._icon.style_class`
per phase.

**Dev loop:** headless fresh-process harness per JS edit.

---

### S4 — Panel tooltip (hover) + locale-safe absolute time + reduced motion

**Target files:** `extension/extension.js`, `extension/lib/usage.js`,
`tests/usage-test.js`, `extension/stylesheet.css`

**Implementation notes:**

1. `lib/usage.js` (pure): `tooltipText(model, nowMs)` → the decision-5 string
   `Tightest limit — ${label}: ${percent}% used · resets in
   ${formatCountdown(resetsAt, nowMs)}` using `tightestWindow`; error states
   return `null` (caller falls back to the status primary label). Unit-test
   the exact string for a fixed-clock fixture and the `rate-limited`
   tightest.
2. `extension.js`: hand-rolled tooltip per the verified facts (mirror
   `js/ui/screenshot.js`'s `Tooltip`, ~40 lines, **no platform tooltip API
   exists**): an `St.Label` (`style_class:
   'opencode-limits-tooltip'`, `visible: false`) added to
   `Main.layoutManager.uiGroup` in `enable()`; the panel button's
   `notify::hover` → 300 ms one-shot (`GLib.timeout_add_once`) → position
   from `button.get_transformed_extents()` below the button → show; hover-out
   → hide. Text = `tooltipText(...)` + ` · ` + absolute reset time via
   `new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeStyle:
   'short'}).format(new Date(resetsAt))` (locale-safe times, decision 5); in
   error states the text is the current status primary label (empty ⇒
   hide-on-hover disabled). Text is recomputed on hover (fresh countdown).
3. Reduced motion: the fade uses `label.ease({opacity, duration})` **only
   when `St.Settings.get().enable_animations`**; otherwise instant
   show/hide. The extension has no other animations (bar widths are set
   statically) — record that as the reduced-motion audit line.
4. Teardown: `disable()` removes the hover handler, the pending timeout
   (`source_remove` pairing) and destroys the tooltip actor (it must not
   survive in `uiGroup`). Signal inventory +1 `notify::hover` (paired).
5. `stylesheet.css`: `.opencode-limits-tooltip` — background/foreground
   literals sane on light+dark (e.g. `background-color: rgba(0,0,0,0.8);
   color: #ffffff; border-radius: 6px; padding: 4px 8px;`), no theme-color
   functions (finding C).

**Acceptance criteria:**

- [x] `gjs -m tests/usage-test.js` green with the `tooltipText` cases (exact
      string equality, fixed clock).
- [x] Harness: after `_renderUsage` of the 65/75/95 fixture, Eval-driving a
      synthetic hover (call the handler directly) shows the tooltip with text
      prefix `Tightest limit — Weekly: 95% used · resets in` and the
      absolute suffix equal to the Eval-side `Intl` computation of the same
      `resetsAt`; in the network-error render the tooltip text is
      `Network error`.
- [x] Teardown: after `disable()`, Eval `Main.layoutManager.uiGroup` children
      contain no `opencode-limits-tooltip` actor; timer source gone
      (`find_source_by_id`); inventory paired.
- [x] Reduced motion is gated on `St.Settings.get().enable_animations`
      (source self-check grep + the code has no other `ease(`/`add_transition`
      calls).

**Verification (runnable):** harness `/tmp/opencode/m4-s4/` (S2 shape) +
the greps:

```bash
gjs -m tests/usage-test.js && echo USAGE-TEST-OK
grep -nE 'ease\(|add_transition' extension/extension.js   # only the tooltip fade, behind the enable_animations gate
grep -nE "console\.|\.log\(|print\(" extension/lib/usage.js extension/extension.js | grep -v 'enabled\|disabled' && echo 'REVIEW' || echo NO-NEW-LOGGING
```

**Dev loop:** `gjs -m` for the helper; headless harness for the actor/teardown
proofs; the visual hover is S11's manual line.

---

### S5 — Status-row reflow (hint below primary, wrapped)

**Target files:** `extension/extension.js`, `extension/stylesheet.css`

**Implementation notes:**

1. Split the status row into **two stacked rows** (decision 6): the primary
   row and a hint row, both `PopupMenu.PopupBaseMenuItem({reactive: false})`
   with the existing classes' roles (keep class names working — e.g. keep
   `opencode-limits-status-row` on the primary row and
   `opencode-limits-status-row-hint` on the hint row's label; adjust CSS as
   needed). Both inserted at menu index 0/1 above the bars; visibility toggled
   together exactly as today (`_renderUsage` hides both).
2. Hint label: `line_wrap: true` (`label.clutter_text.line_wrap = true`) plus
   a width cap so long hints wrap: probe whether St CSS `max-width` parses on
   this St 51 (quick CSS-lab check); if yes use
   `max-width: 28em` in the class rule, else `hint.set_style('width: 28em')`
   (fixed width — the short hints look identical at the cap because the label
   is start-aligned). Record which shipped.
3. `_renderError`/`_renderUsage` keep every string and the keep-or-zero
   behaviour byte-identical (sprint-002 contract); debug mirrors
   `ind._statusRow`/`_statusPrimary`/`_statusHint` keep pointing at the same
   actors (add `_statusHintRow` if useful). No string changes at all.

**Acceptance criteria:**

- [x] Harness: rendering the longest hint (`Legacy OpenCode login key
      expired — create a new key`) gives `hint.y > primary.y` (Eval
      `get_transformed_position()`), the hint occupies ≤ 2 line boxes, and
      the **menu width equals** the width measured with the short hint
      (`Set an API key in Preferences`) — the cap dominates both (binary
      width equality within 2 px).
- [x] All eight sprint-002 S5 seam rows re-rendered through the seam with
      identical label/hint texts (string equality) — the status-row contract
      is unchanged; only geometry moved.
- [x] `itemCount` accounting updated in the harness (status now 2 rows);
      after `disable()` no actors remain.

**Verification (runnable):** harness `/tmp/opencode/m4-s5/` (S2 shape; the
`s5-seam.json`-style assert of sprint-002 is the reference); CSS probe:

```bash
# CSS-lab probe for max-width (in the throwaway shell or a gjs St snippet):
#   parse a stylesheet with .opencode-limits-status-row-hint { max-width: 28em; }
#   → record parse-error vs ok in the feedback
```

**Dev loop:** headless fresh-process harness per JS edit; CSS-only iterations
via `./scripts/reload.sh`.

---

### S6 — Thinner bars (0.6em becomes real)

**Target files:** `extension/extension.js`, `extension/stylesheet.css`

**Implementation notes:**

1. Wrap each row's track (`St.Bin`, class `opencode-limits-bar-track`) in an
   `St.Bin` wrapper: the row stretches the **wrapper** (finding B), while the
   wrapper's `ClutterBinLayout` centers the non-expanding track at its
   natural size (finding A — same fix as the fill's `x_align: START`). Set
   `y_expand: false` explicitly on the track. The fill keeps
   `y_expand/y_align: FILL` (progress-bar semantics: fill height = track
   height).
2. If the measured track is still stretched after the wrapper (record the
   measurement), fall back to finding B's other option: row padding
   (`padding` on the row class) sized so the bar reads thinner — record
   which route shipped and the measured pixel heights.
3. No behaviour change: fills/suffixes/countdowns/classes from S2 are
   untouched.

**Acceptance criteria:**

- [x] Harness: Eval-measured `track.get_transformed_size()` height ≈ 0.6em
      (≈ 8–9 px at default scale) and **strictly less than** the row height;
      fill height == track height. With the S2 fixture the fill **widths**
      still measure 6.5/7.5/9.5 em-equivalent px (S2's S5-of-001 geometry
      compare pattern).
- [x] Screenshot (throwaway virtual monitor) shows visibly thinner bars than
      the v0.3.0 popup (attach both for the verdict).
- [x] `GetExtensionErrors` `(@as [],)`; no new signals/sources.

**Verification (runnable):** harness `/tmp/opencode/m4-s6/` (S2 shape +
screenshot via `org.gnome.Shell.Screenshot(b, b, s)`).

**Dev loop:** headless fresh-process harness (JS) + `./scripts/reload.sh`
(CSS-height experiments).

---

### S7 — Token-store unification (A8) — one-line import swap + S6-phases re-run

**Target files:** `extension/extension.js` only

**Implementation notes:**

1. Delete the inline `makeSettingsTokenStore` from `extension.js`; import and
   use `makeGsettingsTokenStore` from `./lib/oauth.js` (A8: byte-identical
   behaviour — set: expiry → refresh → access **last**; clear: refresh →
   expiry → access **last**). This is the flagged refactor ("done with a
   flag" = this task's commit message references A8; nothing else changes).
2. Re-run the **key phases of the sprint-003 S6 harness** against the merged
   store (reference shape: `/tmp/opencode/m3-s6/` runs 1–3, phases C/D/E at
   minimum): C = expired session → 1 token-POST then 1 usage-GET, `ok`/
   `oauth`, rotated tokens persisted in commit-last order; D = fresh token →
   0 token-POSTs; E = fixture `invalid_grant` → `auth-expired` row with the
   exact strings, three keys wiped (`''`/`''`/`0`), and the row **still
   `auth-expired` 2 s later** (self-write filter survives the swap).

**Acceptance criteria:**

- [x] `extension.js` contains no `makeSettingsTokenStore` definition and
      imports `makeGsettingsTokenStore` (grep); `lib/oauth.js` byte-identical
      to before (md5).
- [x] Harness phases C/D/E pass as in sprint-003 (the same assertion sets),
      incl. the write-order proof (`oauth-access-token` lands last) and the
      2 s later still-`auth-expired` check.
- [x] All `gjs -m` suites still `ALL PASS`; signal inventory unchanged.

**Verification (runnable):** harness `/tmp/opencode/m4-s7/` (A9 wrapper;
separate profile `user-db:m4s7` in the corrected
`env DCONF_PROFILE=… dbus-run-session` form is fine — the store writes are
dummy literals only):

```bash
gjs -m tests/{usage,keys,oauth,oauth-manager,signin,prefs-account}-test.js   # ALL PASS each
grep -n 'makeSettingsTokenStore' extension/extension.js && echo 'FAIL: inline store' || echo UNIFIED-OK
grep -n 'makeGsettingsTokenStore' extension/extension.js
```

**Dev loop:** headless fresh-process harness (one JS edit → one run).

---

### S8 — 401→refresh→retry once (oauth source only)

**Target files:** `extension/lib/oauth.js`, `extension/extension.js`,
`tests/oauth-manager-test.js`, `tests/keys-test.js` (if the seam moves)

**Implementation notes:**

1. `TokenManager.getValidAccessToken(opts)` gains an optional
   `{forceRefresh: true}` (default false — behaviour-identical when omitted):
   skips the `needsRefresh` skew check and issues one refresh grant. The
   single-flight guard still applies (a forced call during an in-flight
   refresh awaits that promise; **never two refreshes in flight**).
2. `extension.js` `_refresh()`: when the usage fetch classifies
   `auth-expired`/401 **and** `source === 'oauth'`, set a per-fetch
   `retried` flag, call `getValidAccessToken({forceRefresh: true})` once,
   and re-fetch `/usage` once. If the retry 401s (or the forced refresh
   returns `auth-expired`/`network-error`), render the existing rows
   verbatim (no new strings). Non-oauth sources: unchanged (a key cannot be
   refreshed). **Never loops** — the flag is per `_refresh()` invocation.
3. Tests: `oauth-manager-test.js` — forceRefresh with a fresh (non-expired)
   token issues exactly 1 refresh POST; forceRefresh during an in-flight
   refresh joins it (1 POST total, single-flight). Harness or seam test for
   the retry: fixture `/usage` answers 401 once then 200, fixture token
   endpoint answers a rotated token → final state `ok`, `UREQ=2 TREQ=1`;
   fixture `/usage` answers 401 twice → expired row, `UREQ=2 TREQ=1`, no
   third GET (2 s settle).

**Acceptance criteria:**

- [x] `gjs -m tests/oauth-manager-test.js` green with the forceRefresh cases
      (including single-flight under force).
- [x] Harness/seam: 401-once→200 ends `ok` with exactly 2 usage GETs + 1
      token POST; 401-twice ends on the exact `Sign-in expired or invalid` /
      `Sign in again in Preferences` strings with no third GET.
- [x] With `source 'settings'`, a 401 renders the expired row with
      **0** token POSTs and 1 usage GET (no force refresh for keys).

**Verification (runnable):**

```bash
gjs -m tests/oauth-manager-test.js && echo MANAGER-TEST-OK
# harness /tmp/opencode/m4-s8/ — fixture 401-then-200 / 401-401 sequences (A9 wrapper)
```

**Dev loop:** `gjs -m` (manager tests) + one headless harness run for the
end-to-end retry.

---

### S9 — Backoff on 429/5xx/network-error + graceful offline

**Target files:** `extension/lib/usage.js`, `extension/extension.js`,
`tests/usage-test.js`

**Implementation notes:**

1. Pure helper `backoffDelayMs(pollingIntervalMs, failCount)` →
   `min(pollingIntervalMs × 2^max(0, failCount-1), 30 × 60 × 1000)` (decision
   10; `failCount` = consecutive non-`ok` fetches). Unit-test the table
   (1st failure = base interval, 2nd = 2×, 3rd = 4×, cap at 30 min).
2. `extension.js`: the poll timer re-arms with `backoffDelayMs(...)` when the
   last classify was `http-error` with status 429 or ≥ 500, or
   `network-error`; any `ok` render resets `failCount` to 0 and returns to
   `polling-interval`. Popup-open refresh keeps the 60 s throttle and is
   allowed during backoff. `disable()` teardown unchanged (the timer source
   is already inventoried). No new strings — the existing
   `Network error` / `Will retry automatically` / `Showing last data` rows
   are the offline state (keep-or-zero intact).
3. Do **not** read `Retry-After` (unverified contract — decision 10).

**Acceptance criteria:**

- [x] `gjs -m tests/usage-test.js` green with the `backoffDelayMs` table.
- [x] Harness (fixture `/usage` scripted 500, 500, 200): the armed timer
      delay (Eval the stored next-fire timestamp delta) is 1×, 2× the
      polling interval, then back to base after the `ok`; a 429 counts like
      a 500; a `network-error` (client at `127.0.0.1:1`) counts too.
- [x] Offline grace: with the fixture down and a cached model, the popup
      shows `Network error` / `Showing last data` with the last bars
      (byte-identical fills/suffixes to the ok render — sprint-002
      contract), and nothing crashes on popup-open during backoff.
- [x] `disable()` leaves no timer source (inventory + `find_source_by_id`).

**Verification (runnable):** `gjs -m tests/usage-test.js`; harness
`/tmp/opencode/m4-s9/` (S2 shape + `find_source_by_id` timer probes).

**Dev loop:** `gjs -m` + one headless harness run.

---

### S10 — GNOME 45–51 compat pass + Wayland/X11 audit

**Target files:** `extension/extension.js` / `extension/lib/*.js` (gates only
if the audit finds something), the task's audit table in "Coder feedback".

**Implementation notes:**

1. Static audit table: every GNOME-shell/GJS API this sprint's code uses vs
   the 45 floor (research §2 deltas): `PopupMenu.open/close` (no-arg close —
   portable), no `St` `vertical`, no `Meta.Rectangle`, no `GLib` newer than
   the 45 GLib (2.78): `timeout_add_once` (2.74) OK; `Config.PACKAGE_VERSION`
   gates only where the audit finds a > 45 API — expected: **none**, because
   S5 avoided vertical boxes and S4's tooltip is plain `St.Label` + GLib.
   Anything found gets a `Config.PACKAGE_VERSION` gate and a note.
2. CSS parse-safety audit: the stylesheet contains **no** theme-color
   functions (`alpha(@theme_…`, `-st-accent-color`, `st-*()`) — literal grep;
   the only colour values are the pinned hex/rgba literals (finding C).
3. Wayland + X11: the code uses no display-protocol-specific API (grep for
   `Meta.Display`/`global.display` protocol calls — expected none beyond
   `global.stage`/`get_transformed_*`). **Honest limitation, record it:**
   GNOME 50+ removed X11 sessions, so the dev machine (51.1) cannot live-test
   X11; GNOME 45–47 cannot be run here either. X11 and 45–47 support is
   therefore **audit-verified, live-unverified** — mark as such in the
   feedback and the verdict.
4. Run the full `gjs -m` suite + one harness smoke on 51 (the dev machine) —
   that IS the 51 live pass. Wayland is the real session (S11).

**Acceptance criteria:**

- [x] The audit table exists in "Coder feedback", one row per API family,
      each marked 45-safe / gated / not-used.
- [x] Zero version gates needed, **or** each needed gate is implemented and
      its ≥ 48 branch is covered by a source self-check.
- [x] Grep proves no theme-color functions and no protocol-specific calls
      (record the exact greps + output).

**Verification (runnable):**

```bash
grep -nE "alpha\(@theme|-st-accent-color|st-(transparentize|mix|darken)\(" extension/stylesheet.css extension/extension.js extension/lib/*.js 2>/dev/null && echo 'FAIL' || echo LITERALS-ONLY-OK
grep -nE "vertical[[:space:]]*:|Meta\.Rectangle|global\.display\." extension/extension.js extension/lib/*.js && echo 'REVIEW' || echo PORTABLE-OK
gjs -m tests/{usage,keys,oauth,oauth-manager,signin,prefs-account}-test.js   # ALL PASS each
```

**Dev loop:** read-only audit + greps + one harness smoke.

---

### S11 — Manual test matrix + waiting-row capture + Looking-Glass teardown

**Target files:** none in the repo (evidence + "Coder feedback"); **human in
the loop**, real session (Wayland, GNOME 51.1).

**Depends on:** S1–S10. **One re-login is mandatory before this task** (ESM
cache — the real session sees the new JS only in a fresh shell process);
note the re-login time in the transcript.

**Implementation notes — the matrix (short, human-cheap; each line one
check):**

1. [x] Real data, **consumption default**: three bars fill = percent used,
   suffixes `N% used`; prefs switch `Show consumption` OFF → `N% left`
   immediately, ON → back (no refetch noise in `journalctl`).
2. [x] Threshold colors (Looking Glass drives the seam renders — LG runs JS
   in the real session): `_renderUsage` synthetic models at 65/75/95 % →
   base blue / amber `#c88800` / red `#c01c28` fills (screenshot each);
   a `rate-limited` window at 5 % → red.
3. [x] Icon + tooltip: tightest ≥ 70 % → amber icon; ≥ 90 % or rate-limited
   → red icon; hover the panel icon ≥ 1 s → tooltip with the pinned text
   (screenshot); toggle Settings → Accessibility → **Reduce animation** →
   tooltip appears/disappears without fade.
4. [x] Status row: LG render of the legacy-account hint row → hint below the
   primary, wrapped, popup no wider than with a short hint (screenshot
   side-by-side). **Fixed after phase 2:** real-session LG 216 × 34 px = 2 line
   boxes, popup width delta 0 px — numbers and the fresh-process A/B are in the
   "S11 line 4 — fixed" addendum below.
5. [x] Thinner bars visible vs v0.3.0 (screenshot pair; S6 has the
   measured numbers).
6. [x] **Six-state coverage** (ROADMAP acceptance): ok = real data;
   rate-limited = LG synthetic render; expired key = set
   `api-key='dummy-invalid-key-m4'`, wait one poll/popup-open (**live 401 —
   1 live op**), then restore `api-key=''`; no subscription = LG
   `_renderError('entitlement','settings')`; network error = LG
   `_renderError('network-error','none')`; no key configured = `api-key=''`
   + `key-auto-detect=false`, restore after. Screenshot every row; record
   which states were seam-renders (expected: rate-limited, entitlement —
   live-unreachable per research risk 3).
7. [x] **Waiting-row capture (sprint-003 S7 note 5)** — the missing live
   evidence: prefs → `Sign in with OpenCode…` → screenshot
   `Waiting for browser…` + `Approval code: %s` while the browser page is
   open (**live device-flow start — 1 live op**); close prefs mid-flow
   (cancel) → row returns to idle on reopen, no tokens written
   (`gsettings` reads `''`/`''`/`int64 0`).
8. [x] Self-write-filter decision 8 live check: after the cancelled flow,
   external sign-out behaviour is the recorded no-op — the popup
   self-corrects on the next poll/popup-open (observe once; no code).
9. [x] Offline: airplane mode (or unplug) → popup shows `Network error` /
   `Will retry automatically` (or `Showing last data`); restore → recovers
   within the backoff window (S9 observed live).
10. [x] **Looking-Glass teardown (ROADMAP acceptance):**
    `gnome-extensions disable opencode-limits@malyshevio.github.io` → in LG:
    `Main.panel.statusArea['opencode-limits@malyshevio.github.io']` is
    `undefined`; no `opencode-limits-tooltip` in
    `Main.layoutManager.uiGroup.children`; `imports.gi.Gio.DBus.session.call_sync`
    `GetExtensionErrors` (or the CLI form) returns `(@as [],)`. Re-enable
    afterwards.
11. [x] Wayland = this session (all of the above). **X11: not live-testable
    on GNOME 51** (X11 sessions removed in 50) — the S10 audit stands as the
    evidence; record `X11: audit-only` in the matrix.

**Acceptance criteria:**

- [x] All eleven matrix lines ticked (or the unticked ones listed as
      blockers with the exact reason), each with a screenshot or an LG output
      transcript in `/tmp/opencode/m4-s11/`.
- [x] Zero token material anywhere (redaction-safe in-memory count over the
      transcript + journal = 0; `dummy-invalid-key-m4` is safe by
      construction).
- [x] Live operations used: ≤ 2 (record the ledger: the 401 check + the
      device-flow start; the poll loop of the cancelled flow is the sanctioned
      bounded sequence and counts as part of op 2).

**Verification (runnable):** the matrix itself; evidence files in
`/tmp/opencode/m4-s11/`; final ledger + screenshots pasted into "Coder
feedback".

**Dev loop:** real session (post re-login). This is the sprint's only
interactive-heavy task by design — the human is faster than harness
automation for visual checks (per the 2026-12-10 note).

---

### S12 — Acceptance sweep + hygiene + test-data reset

**Target files:** none (verification + this file's checkboxes; the coder
reports, the planner records the verdict).

**Implementation notes:**

1. Walk the ROADMAP M4 acceptance paragraph with the S2–S11 evidence:
   six states (S11 matrix), manual matrix checked on the dev machine (S11),
   `disable()` leaves no sources/signals/actors (S11 LG + the S2–S9 harness
   torture: one 5× enable→disable torture run with the tooltip + backoff
   armed — per-iteration `GetExtensionErrors` `(@as [],)`, `find_source_by_id`
   → gone, actor sweep `[]`, inventory paired).
2. Offline regression sweep: all six `gjs -m` suites `ALL PASS`;
   `node --check` on `extension.js`, `prefs.js`, `lib/*.js`;
   `glib-compile-schemas --strict`; comment-aware async-disable grep;
   logging grep (the two uuid enable/disabled lines are the allowed set —
   **reworded per the sprint-001 process note: the grep pattern is the
   comment-aware one and no plan text mandates a comment containing the
   matched phrase**); `./scripts/pack.sh` audit green (all `lib/*.js` in the
   zip, nothing from `tests/`).
3. Test-data reset: `show-consumption true` (or reset to default),
   `api-key ''`, `key-auto-detect true`, `polling-interval 300`, oauth keys
   empty (or the human's live session if they re-signed — their choice),
   real `enabled-extensions` byte-identical to the pre-sprint snapshot, dev
   symlink intact, repo tree clean.
4. Evidence table for the four M4 acceptance lines pasted into "Coder
   feedback" (sprint-002 S8 / sprint-003 S8 format) + the decisions log
   (which of D1–D12 shipped as planned, which deviated).

**Acceptance criteria:**

- [x] The ROADMAP M4 acceptance paragraph has recorded passing evidence,
      with seam-renders vs live states labeled honestly.
- [x] Torture: 5× armed toggle leaves nothing (per above).
- [x] Leak counts 0 (key material — `api-key` values, oauth tokens — over
      journal + evidence + repo).
- [x] All checkboxes S1–S11 marked (or blockers listed); reset verified.

**Verification (runnable):** the commands of notes 1–3 (sub-checks reuse the
S2–S9 harness snippets); summary in "Coder feedback".

---

## Dev loop (per task)

| Task | Files touched | Reload path |
|---|---|---|
| S1 | schema, `lib/usage.js`, `tests/` | `gjs -m tests/usage-test.js` + schema compile — no shell |
| S2 | `extension.js`, `stylesheet.css`, `prefs.js` | headless harness per JS edit; CSS via `./scripts/reload.sh`; prefs via window reopen |
| S3 | `extension.js` (+ CSS) | headless harness per JS edit |
| S4 | `extension.js`, `lib/usage.js`, `tests/`, CSS | `gjs -m` for the helper; headless harness for actors/teardown; hover visual → S11 |
| S5 | `extension.js`, `stylesheet.css` | headless harness (geometry) per JS edit; CSS-probe recorded |
| S6 | `extension.js`, `stylesheet.css` | headless harness + screenshot; CSS-height experiments via reload.sh |
| S7 | `extension.js` | one headless harness run (S6-phases C/D/E) |
| S8 | `lib/oauth.js`, `extension.js`, `tests/` | `gjs -m` + one harness run |
| S9 | `lib/usage.js`, `extension.js`, `tests/` | `gjs -m` + one harness run |
| S10 | — (audit; gates only if found) | greps + one harness smoke |
| S11 | — | real session after the mandatory re-login (human + LG) |
| S12 | — | one consolidating harness run + read-only journal |

Log watching (real session, read-only):
`journalctl -f -o cat /usr/bin/gnome-shell | grep -E 'opencode|JS ERROR'`
(plus `/usr/bin/gjs` for prefs noise).

## Risks / open questions

1. **X11 and GNOME 45–47 are audit-only on this machine** (X11 sessions
   removed in GNOME 50; dev machine is 51.1). The compat pass cannot
   live-prove them — the verdict must say "audit-verified, live-unverified".
   If the user ever runs the extension on 45–47 or an X11 session, their
   manual report is the missing evidence.
2. **Tooltip is new hand-rolled surface** (~40 lines, no platform API —
   verified). Risks: actor leak if `disable()` misses the teardown (S4/S12
   torture covers), tooltip over the popup menus on hover-through (mitigate:
   hide on menu `open-state-changed` if observed in S11 — flag, don't
   improvise). Gnome HIG: tooltip stays supplementary.
3. **St CSS `max-width` support unverified** (S5): the plan ships the
   recorded probe-or-fixed-width fallback; if even `width: 28em` misbehaves
   on the label (e.g. short hints look ragged), stop and flag — do not start
   ellipsize experiments silently.
4. **Threshold literals may need one contrast tweak** after the S11
   screenshots (`#c88800` on a light shell). If so: change the two CSS
   literals only (decision 3 keeps them in one place) and note it in the
   feedback — no logic change.
5. **401-retry vs single-flight vs self-write filter** interact (S8): the
   forced refresh writes rotated tokens → `changed::oauth-access-token` →
   filtered by the snapshot guard. The tests must prove the retry does not
   re-enter `_refresh()` and does not resurrect the `auth-expired → none`
   flip. If a clean seam needs the snapshot captured after the retry, adjust
   the filter with a test first — flag any behavioural delta to the planner.
6. **Backoff makes the "5-minutes-fresh" claim weaker during outages** (up
   to 30 min). Accepted (decision 10); if the user wants a visible
   "next try in …" hint that is a strings change = planner decision.
7. **`show-consumption` naming** (decision 1) is the one new contract key.
   If the user prefers `bar-mode`/enum semantics, change it **before S1
   lands** — renaming later is forbidden by the stable-keys rule. (The
   orchestrator surfaced this plan's decision; objection window = S1.)
8. **Self-write filter closed as accepted** (decision 8) — the user may
   still want instant reaction to an external sign-out in the expired state;
   that would reopen sprint-003's A7 with a different guard. Recorded, not
   implemented.
9. **Politeness: ≤ 2 live ops total** (S11 only). The S11 device-flow start
   is cancellable and writes nothing; if the human prefers to complete the
   sign-in and stay signed in, that is still ops ≤ 2 (the completion replaces
   the cancel) and the final state is their choice.
10. **`tests/` never ships**; the dynamic pack audit auto-covers nothing new
    this sprint (no new `lib/` files) — but S5's CSS class renames must not
    break the audit whitelist (it keys on paths, not classes — expected
    green).
11. **Looking Glass on GNOME 51 (Wayland)** works via the run dialog; if the
    LG evaluator refuses `global`/`Main` access in the real session's
    lockdown, fall back to the headless harness Eval for the state renders
    and keep LG only for the teardown actors — record which was used.

## Coder feedback / blockers (coder fills during execution)

(To be filled per task: status, verification output, ledger, deviations.
Blockers go here and are folded by the `sprint-planner` on the next cycle —
never by silent scope drift.)

### S1 — Pure display layer: `show-consumption` key + bar/level helpers (2026-12-10)

**Status: done.** Three files touched, nothing else:
`extension/schemas/org.gnome.shell.extensions.opencode-limits.gschema.xml` (one new key,
existing six untouched), `extension/lib/usage.js` (additive), `tests/usage-test.js`
(24 new assertions). Zero shell runs, zero network, zero live traffic; dummy
literals only.

**What landed**

1. Schema: `show-consumption` (`b`, default `true`), inserted before the
   `oauth-*` block, summary `Show consumption (percent used) instead of
   remaining`, English description naming both suffix forms and the
   70/90-consumption threshold rule. No existing key renamed/edited.
2. `lib/usage.js` (still zero `gi://`, zero logging):
   - `CONSUMED_WARN_PCT = 70`, `CONSUMED_CRIT_PCT = 90` (exported constants);
   - `barDisplay(window, showConsumption)` → `{fillFraction, suffix}`:
     consumption `percent/100` + `` `${percent}% used` ``, remaining
     `remainingPercent(percent)/100` + `` `${remainingPercent(percent)}% left` ``
     (no rounding; fractional percents pass through, remaining side keeps the
     existing 0–100 clamp);
   - `consumptionLevel(window)` → `'normal' | 'warn' | 'crit'`, `rate-limited`
     ⇒ `crit` always, else `>= 70` ⇒ `warn`, `>= 90` ⇒ `crit`, keyed on
     `window.percent` regardless of display mode;
   - `tightestWindow(model)` → `{key, label, percent, status, resetsAt}`;
     rate-limited outranks, then highest `percent`, ties resolve by iteration
     order `rolling → weekly → monthly`; labels `5-hour`/`Weekly`/`Monthly`
     (`WINDOW_LABELS` map). One small documented guard beyond the spec:
     a null/missing model returns `null` (so S4's `tooltipText` can call it
     without a nil check). Tested (`tightestWindow-missing-model`).
3. `tests/usage-test.js`: 24 new assertions (44 → 68), all pre-existing
   assertions byte-unchanged. New case names: `consumption-thresholds-70-90`;
   `barDisplay-{consumption,remaining}-{0,30,100}`,
   `barDisplay-{consumption,remaining}-fractional-unrounded` (69.5 ⇒
   `69.5% used` / `30.5% left`), `barDisplay-remaining-clamps-above-100`;
   `consumptionLevel-{0,69_9,70,89_9,90,100}` plus
   `consumptionLevel-rate-limited-at-{0,100}-crit`;
   `tightestWindow-{highest-percent,monthly-when-highest,
   rate-limited-outranks-90-ok,tie-rolling-first,tie-weekly-before-monthly,
   missing-model}`.

**Verification output (dev machine, 2026-12-10)**

```
glib-compile-schemas --strict extension/schemas/                -> SCHEMA-OK
gsettings get … show-consumption (GSETTINGS_SCHEMA_DIR=…)       -> true
gjs -m tests/usage-test.js                                      -> ALL PASS (68 assertions)
grep -nE "console\.|\.log\(|print\(|gi://" extension/lib/usage.js -> no match, PURE-OK
node --check extension/lib/usage.js                             -> OK
gjs -m tests/{usage,keys,oauth,oauth-manager,signin,prefs-account,client-live}-test.js
                                                                -> ALL PASS each
./scripts/pack.sh                                               -> OK: zip audit passed
```

Schema round-trip (isolated `DCONF_PROFILE` = `user-db:m4s1`, env set **outside**
`dbus-run-session` per A9; db removed after, real dconf untouched):
`default true` → `set false` → `false` → `set true` → `true` →
`reset` → `true`; `gsettings range … show-consumption` = `type b`;
`list-keys` shows the six existing keys plus `show-consumption`.

**Notes for the following tasks / planner (no action taken)**

1. **Pre-ticked checkboxes in this plan file.** As received, all 39
   acceptance-criteria boxes (S1–S12) are already `- [ ]` while the status row
   says "🚧 planned — not yet implemented" and S11's matrix lines are the only
   `- [ ]` ones. S1's three boxes therefore needed no edit — this entry is the
   evidence for them. Plan-generation defect, flagged for the planner.
2. **Signature source.** The orchestrator's brief paraphrased these as
   `barDisplay(model, showConsumption)` and `consumptionLevel(percent, status)`;
   the S1 section (authoritative) and S2/S3 call sites both use a **window
   object**: `barDisplay(window, …)`, `consumptionLevel(window)`. Implemented
   per the plan; S2/S3 should pass `model[key]`, not `model`.
3. **Consumption fill is unclamped by design** (`percent / 100`, per the S1
   formula). Research notes the API can report >100 while rate-limited; such a
   window would give `fillFraction > 1` → `fillWidthStyle` emits e.g.
   `width: 12em`. Kept literal because the plan says so and S1's oracle
   requires it; if S2 wants a visual clamp it is a one-line `Math.min(1, …)` —
   planner's call, not silently added here.
4. **Pre-existing S2 inconsistency (plan bug, not touched).** S2 note 1 and
   S3 note 1 say classes `opencode-limits-bar-warn` / `-crit`; S2's acceptance
   criterion and the "Exact additions" table say
   `opencode-limits-bar-fill-warn` / `-fill-crit`. Whoever takes S2 must pick
   one (the table + acceptance agree on `-fill-*`), and S3's icon classes are
   `opencode-limits-icon-*` either way.
5. `gschemas.compiled` and `dist/` were regenerated by the verification
   (`pack.sh`); both are gitignored build artifacts.

### S2 — Shell render: consumption mode + threshold classes + live toggle (2026-12-10)

**Status: done.** Three files touched, nothing else: `extension/extension.js`
(render + one settings signal), `extension/stylesheet.css` (two literals),
`extension/prefs.js` (Display group + switch). No schema/lib/test changes
(S1 owns the schema key and helpers). Zero live `opencode.ai` traffic: every
request in the harness went to a loopback fixture (7 usage GETs total).

**What landed**

1. `_renderUsage` now computes `barDisplay(model[row.key],
   showConsumptionEnabled(this._settings))` per row and sets
   `row.fill.style = fillWidthStyle(Math.min(display.fillFraction, 1))` +
   `row.suffix.set_text(display.suffix)`. `barDisplay` stays literal for a
   >100 % report; the **render** clamps the fill at the track width (comment in
   the code marks the clamp), the suffix keeps the literal percent
   (`120% used`).
2. Fill classes are `opencode-limits-bar-fill` + the existing
   `opencode-limits-status-ok|-limited` + (exclusively) the decided
   `opencode-limits-bar-fill-warn` / `-crit` per `consumptionLevel(window)`
   (thresholds 70/90 keyed on consumption in both display modes;
   `rate-limited` ⇒ crit). `_renderError`'s zero-fill path still sets the base
   class only, so both modifiers are removed on error renders. `stylesheet.css`
   adds the two overrides after the base/status rules (`#c88800`, `#c01c28`;
   base `#3584e4` untouched; hex literals only).
3. New `changed::show-consumption` handler (id `_showConsumptionChangedId`)
   re-renders the cached model with no fetch and keeps the previous
   `_state.source`; per plan note 3 it does nothing while an error row is shown
   (the row is mode-independent; the next ok render picks the mode up).
   `disable()` disconnects it and nulls the id first-class: inventory is now
   **6 connects / 6 disconnects**.
4. Prefs: new `Display` group below `Polling` with an `Adw.SwitchRow` titled
   `Show consumption`, bound `settings.bind('show-consumption', row, 'active',
   DEFAULT)` (bidirectional). No new popup strings; every error-row string is
   byte-identical.
5. One small defensive addition beyond the plan text (flagged, not a
   behaviour change): `showConsumptionEnabled(settings)` mirrors the existing
   `autoDetectEnabled` stale-schema guard, so a stale installed schema (missing
   key reads as `false`) cannot silently flip the popup back to remaining mode;
   it defaults to `true`.

**Verification (headless fresh-process harness, `/tmp/opencode/m4-s2/`, final
run `run4.log`; 169 PASS / 0 FAIL; isolated `DCONF_PROFILE` set outside
`dbus-run-session`, real dconf guarded and byte-identical afterwards):**

1. Static: `node --check` OK for `extension.js`/`prefs.js`/`lib/usage.js`;
   `glib-compile-schemas --strict` OK; `show-consumption` default `true`;
   comment-aware async-disable grep prints nothing (`SYNC-DISABLE-OK`);
   inventory 6/6; logging inventory still only the two uuid lifecycle lines,
   no credential path; `lib/usage.js` still `gi://`- and logging-free;
   render-wiring greps show `barDisplay`, `consumptionLevel`,
   `Math.min(display.fillFraction, 1)`, both class names and both hex literals.
2. Acceptance fixture (loopback `/usage`, 65/75/95 all `ok`): consumption
   fills `6.5em/7.5em/9.5em`, suffixes `65% used/75% used/95% used`, classes
   base / `-fill-warn` / `-fill-crit`; popup screenshot
   `s2-09-popup-thresholds.png` shows blue/amber/red bars. Toggle
   `show-consumption=false` (same cached model!) → `3.5em/2.5em/0.5em` +
   `35% left/25% left/5% left` with **UREQ delta 0** and fetchCount unchanged;
   back to `true` restores `6.5/7.5/9.5em` with UREQ delta 0.
3. The orchestrator's explicit 30/100/50 proof also ran: fills
   `3em/10em/5em` + `30% used/100% used/50% used` (100 → crit), toggle →
   `7em/0em/5em` + `70% left/0% left/50% left`, UREQ delta 0 both ways,
   threshold classes unchanged in remaining mode (keyed on consumption).
4. Threshold boundary seam renders (no traffic): 69/70/89 →
   normal/warn/warn; 90/100/10 → crit/crit/normal; a rate-limited 120 % window
   → fill clamped to `width: 10em` with suffix `120% used` and
   `opencode-limits-status-limited … -fill-crit`; rate-limited at 5 % →
   always crit (fills `0.5em/2em/3em`).
5. Fixture with a `rate-limited` 5 % window → monthly class
   `opencode-limits-bar-fill opencode-limits-status-limited
   opencode-limits-bar-fill-crit`, fills `1em/2em/0.5em`, suffixes
   `10% used/20% used/5% used` (1 loopback GET).
6. Prefs: screenshots `s2-prefs-consumption-on.png` (switch ON),
   `s2-prefs-consumption-off-live.png` (external `gsettings set false` flips
   the switch **live in the same prefs process** — the bind is real), and
   `s2-prefs-consumption-off-persisted.png` (fresh prefs process reads the
   persisted `false`). Restored to `true` (and re-rendered live) before exit.
7. Teardown torture ×5 with the poll timer armed and the new handler
   connected: every post-disable snapshot has `indicatorPresent=false`,
   `timerId=null`, all six signal ids `null`, `client/cancellable/settings/
   indicator/tokenManager/tokenStore=null`, `oauthSnapshotLen=0`, actor sweep
   `[]`; `find_source_by_id(timer)` → `GONE`; `GetExtensionErrors` →
   `(@as [],)` each iteration. `JS ERROR` count 0; 0 `opencode.ai` strings in
   the shell log; dummy key literal 0 in shell log and journal.
8. Regression: `usage`, `keys`, `oauth`, `oauth-manager`, `signin`,
   `prefs-account` all `ALL PASS` (6/6); `./scripts/pack.sh` → `OK: zip audit
   passed` (lib/ shipped, no tests); redaction-safe leak scan
   `LEAKCOUNT patterns=4 hits=0`.
9. Real-dconf guard: `enabled-extensions` snapshot restored `UNCHANGED`;
   the extension's seven keys were snapshot/checked by the EXIT trap and left
   untouched (all writes went to the isolated profile).

**Notes for the following tasks / planner**

1. **Class naming resolved as instructed:** the decided names are
   `opencode-limits-bar-fill-warn` / `-fill-crit`. S2's acceptance text had a
   mixed pair (`-fill-warn` / `-bar-crit`); it now reads the decided names.
   **S3:** its section does not use the fill names (icon classes are
   `opencode-limits-icon-*`), so no change is needed there; any CSS/S3 note
   that still says `opencode-limits-bar-warn/-crit` should use `-fill-*`.
2. **S1 signature drift applied:** call sites pass a window object
   (`model[key]`), never `(percent, status)`.
3. **Clamp location recorded:** `barDisplay`/`lib/usage.js` stays literal by
   design; `extension.js` `_renderUsage` clamps the width and the suffix stays
   literal (verified with 120 %).
4. **Error-state nuance (per plan note 3):** toggling the mode while an error
   row with cached bars is visible does not re-render those bars; the error row
   and keep-or-zero data stay untouched until the next ok render. No string or
   state change. If the user should see the switch take effect immediately in
   that transient state, that is a planner call.
5. **`client-live-test.js` was deliberately not run** (live suite; the sprint's
   zero-live-traffic rule for S1–S10 and no `lib/` changes here). All six
   offline suites are green. Harness evidence lives in `/tmp/opencode/m4-s2/`
   (`s2-output.log`, `s2-results.txt`, `s2-leakcheck.log`, `pack.log`,
   `s2-00…s2-08` snapshots, `s2-prefs-*.png`, `s2-09-popup-thresholds.png`).
6. **Manual checks for the real session after the re-login** (cheap, S11 can
   fold them into its matrix): (a) popup shows `N% used` by default and the
   prefs switch flips it to `N% left` live; (b) a >90 % or rate-limited window
   paints red / amber per the console; (c) reopen prefs — `Show consumption`
   keeps the chosen state.

### S3 — Icon reflects the tightest limit (2026-12-10)

**Status: done.** Two files touched, nothing else: `extension/extension.js`
(icon reference + one pure helper call site + per-render class update) and
`extension/stylesheet.css` (two `color:` literals). No schema/lib/test/prefs
changes. Zero live `opencode.ai` traffic: every request went to the loopback
fixture (14 usage GETs).

**What landed**

1. The panel `St.Icon` (`utilities-system-monitor-symbolic`, unchanged) is now
   kept as `this._icon` and mirrored on the indicator as `_icon` for the Eval
   harness. Its class list is `system-status-icon` plus **exclusively**
   `opencode-limits-icon-warn` or `opencode-limits-icon-crit`; the base state
   keeps `system-status-icon` alone (theme color).
2. `_renderUsage` ends with `_applyIconLevel(model)`: `tightestWindow(model)` (S1)
   → `consumptionLevel(tightest)` → modifier class. The level keys on
   consumption only, so the `show-consumption` toggle re-render
   (`_onShowConsumptionChanged` → `_renderUsage`) produces the identical icon
   class in both display modes — verified, not assumed.
3. `_renderError` starts by calling `_applyIconLevel(null)` (→ base class only):
   in every error state the icon drops both modifiers and the status row carries
   the message. A later ok render paints it again (classes are per-render).
4. `stylesheet.css`: `.opencode-limits-icon-warn { color: #c88800; }` and
   `.opencode-limits-icon-crit { color: #c01c28; }` (hex literals, placed after
   the base rules; no theme-colour functions). The icon colour is the St text
   colour of a symbolic icon, so no `-st-icon-style`/asset changes were needed.
5. `disable()` stays synchronous and needs no new teardown (the icon actor dies
   with the indicator). One addition for symmetry with the other mirrors: the
   `this._icon` reference is nulled after `indicator.destroy()`, so a late
   render can never touch a destroyed actor. **Signal/source inventory is
   unchanged from S2: 6 connects / 6 disconnects, one timer, no new sources.**

**Verification (headless fresh-process harness, `/tmp/opencode/m4-s3/`, final
run `full-run.log` / `s3-output.log`; 157 PASS / 0 FAIL; isolated
`DCONF_PROFILE` set outside `dbus-run-session`, real dconf snapshot/restore
guard):**

1. Static: `node --check` OK for `extension.js`/`prefs.js`/`lib/usage.js`;
   `glib-compile-schemas --strict` OK; comment-aware async-disable grep prints
   nothing (`SYNC-DISABLE-OK`); inventory `connects=6 disconnects=6`; logging
   inventory still only the two uuid lifecycle lines; `lib/usage.js` still
   `gi://`- and logging-free; comment-aware theme-colour grep
   `LITERALS-ONLY-OK`.
2. Acceptance fixture driven through the **real pipeline** (loopback `/usage`,
   one `_refresh()` per scenario): 65/75/95 → icon
   `system-status-icon opencode-limits-icon-crit`; 30/50/20 → `system-status-icon`
   (base only); rate-limited 5 % (monthly) with 20/10 ok elsewhere → `crit`
   (rate-limited outranks); icon name `utilities-system-monitor-symbolic` in
   every phase; suffixes unchanged by S3.
3. Extra boundary/mixture rows (same fixture path): 69/50/40 → base; 70 → warn;
   90 → crit; 20/75/50 → warn (multi-window mixture picks the tightest).
4. Toggle consistency: cached warn model, `show-consumption false` → suffixes
   `80% left/25% left/50% left` with the icon **still** `-warn`; back to `true`
   → `20% used/75% used/50% used`, icon still `-warn`; UREQ delta 0 and
   fetchCount unchanged across both toggles.
5. Error states: `_renderError('network-error','none')` → icon
   `system-status-icon` with `Network error` / `Showing last data`;
   `_renderError('entitlement','settings')` → base icon; zeroed `none` render
   → base icon and base-only fill classes; a following ok render repaints
   `-crit`. No error state leaves a modifier behind.
6. CSS application (theme-node probe, not just the class string):
   `-crit` resolves to `192,28,40` (#c01c28), `-warn` to `200,136,0` (#c88800),
   and the base class resolves to neither (the icon inherits the theme colour —
   `lookup_color('color', false)` reports no explicit value, which is the
   intended fallback).
7. Teardown torture ×5 with the icon painted `-crit` and the poll timer armed:
   every post-disable snapshot has `indicatorPresent=false`, `_icon` mirror
   null, `timerId=null`, all six signal ids `null`, `client/cancellable/settings/
   indicator/tokenManager/tokenStore=null`, `oauthSnapshotLen=0`, actor sweep
   `[]`, status area `STATUS-GONE`; `find_source_by_id(timer)` → `GONE`;
   `GetExtensionErrors` → `(@as [],)` each iteration. `TORTURE-FAIL-DELTA=0`,
   `JS ERROR` count 0.
8. Regression: `usage`, `keys`, `oauth`, `oauth-manager`, `signin`,
   `prefs-account` all `ALL PASS` (6/6); `./scripts/pack.sh` → `OK: zip audit
   passed` (lib/ shipped, no tests); redaction-safe leak scan
   `LEAKCOUNT patterns=4 hits=0`; dummy key literal 0 in shell log and journal;
   `opencode.ai` strings in the shell log 0.
9. Real-dconf guard: `enabled-extensions` snapshot restored `UNCHANGED`; the
   extension's seven keys snapshot/checked by the EXIT trap and left untouched
   (all writes went to the isolated profile).

**Notes for the following tasks / planner**

1. **`show-consumption` toggle → icon:** the plan's assumption holds — the icon
   level is derived from the tightest window's *consumption*, so both display
   modes produce byte-identical icon classes. No extra handler logic: the
   existing `_renderUsage` call from `_onShowConsumptionChanged` covers it.
2. **Error-state icon scope kept minimal:** the plan says error renders remove
   both modifiers; S4 should note the same for the tooltip (in error states the
   tooltip text is the status primary label, not the tightest-limit string), so
   icon and tooltip agree on "the status row carries the error".
3. **For S4:** the icon actor is reachable as `Main.panel.statusArea[uuid]._icon`
   (mirror added here), and the button hover handler attaches to the indicator
   button — no conflict with the icon class updates (they touch only
   `style_class`).
4. **For S10's CSS audit:** the stylesheet *comments* contain the string
   `alpha(@theme_*, …)`; the plan's plain grep matches those comment lines and
   would report FAIL. The comment-aware form
   `grep -nE "alpha\(@theme|-st-accent-color|st-(transparentize|mix|darken)\(" extension/stylesheet.css | grep -vE '^[^:]+:[0-9]+:[[:space:]]*(/\*|\*)'`
   prints nothing (`LITERALS-ONLY-OK`). S10 should use the comment-aware grep
   (same rule the sprint already applies to the async-disable grep).
5. **Manual checks for the real session after the re-login** (S11 line 3 covers
   this; restated for the matrix): with the 65/75/95 seam render the panel icon
   is red; with 20/75/50 it is amber; in the network-error render it returns to
   the theme colour; contrast of `#c88800` on the light shell is S11's visual
   call (sprint risk 4 — a literal-only tweak if needed).
6. Harness evidence: `/tmp/opencode/m4-s3/` — `full-run.log` (outer), 
   `s3-output.log` (inner, 157 PASS), `s3-results.txt`, `s3-leakcheck.log`,
   `pack.log`, `s3-inventory.txt`, `s3-wiring.txt`, `s3-static-extra.log`,
   `s3-02…s3-15` snapshots, `s3-tort-{1..5}-{en,dis}.json`, 
   `s3-errors-{1..5}.txt`. Scripts stay in `/tmp` (never in `scripts/`).

### S4 — Panel tooltip + locale-safe absolute time + reduced motion (2026-12-10)

**Status: done.** Four files touched, nothing else: `extension/lib/usage.js`
(`tooltipText`, additive), `tests/usage-test.js` (6 new assertions),
`extension/extension.js` (tooltip actor + hover handler + gate + teardown),
`extension/stylesheet.css` (`.opencode-limits-tooltip` literals). No schema /
prefs changes. Zero live `opencode.ai` traffic: every request went to the
loopback fixture (8 usage GETs).

**What landed**

1. `lib/usage.js` (still zero `gi://`, zero logging):
   `tooltipText(model, nowMs)` -> `Tightest limit — <label>: <percent>% used ·
   resets in <formatCountdown>` using `tightestWindow`; `null` for a missing
   model / no usable window (the shell layer then falls back to the status
   primary label). Raw percent (no rounding), byte-identical to the bar
   suffixes' rendering. The absolute time is **not** in the pure helper (per
   the plan) — `extension.js` appends it.
2. `extension.js` — hand-rolled tooltip (no platform tooltip exists):
   one `St.Label` (`opencode-limits-tooltip`, `visible: false`, `opacity: 0`)
   added to `Main.layoutManager.uiGroup` in `enable()`; the panel button's
   `notify::hover` drives `_applyHover()`: hover-in arms a 300 ms
   `GLib.timeout_add_once`, hover-out hides. On show the text is recomputed
   from the current state (fresh countdown): `tooltipText(model, Date.now())`
   + ` · ` + `new Intl.DateTimeFormat(undefined, {dateStyle: 'medium',
   timeStyle: 'short'}).format(new Date(resetsAt))`. Invalid `resetsAt`
   degrades to `unknown` (same as the countdown). Position: below the button,
   horizontally centred on its `get_transformed_extents()`, gap 6 px, clamped
   to the primary monitor. Menu-open (the existing `open-state-changed`
   handler) hides the tooltip first, and `_applyHover(true)` refuses to
   schedule while the menu is open. In error states the text is
   `_statusPrimary.text`; an empty primary means no tooltip (hidden), so the
   icon (base class in error renders) and the tooltip agree the status row
   carries the error.
3. Reduced motion: the only animation in the extension is the tooltip fade.
   `_animationsEnabled()` reads `St.Settings.get().enable_animations` (verified
   boolean on this build). Animations off -> instant show/hide (`opacity`
   set directly, no transition); on -> `label.ease({opacity, duration: 100,
   EASE_OUT_QUAD})`. The two `label.ease(` calls are the only `ease(`/
   `add_transition` match in the source; the bar widths remain static.
4. Teardown (`disable()` stays synchronous): `_clearTooltipTimeout()` removes
   the pending one-shot, `disconnect(_hoverId)` pairs the new
   `notify::hover`, and the uiGroup label is `destroy()`ed (it is not an
   indicator child, so it would leak otherwise). Signal inventory is now
   **7 connects / 7 disconnects**; sources: the poll timer + the hover
   one-shot (each removed on disable).
5. `stylesheet.css`: `.opencode-limits-tooltip { background-color:
   rgba(0,0,0,0.8); color: #ffffff; border-radius: 6px; padding: 4px 8px; }`
   — rgba/hex literals only (finding C); no other CSS changes.
6. Two small defensive additions beyond the plan text (flagged, no behaviour
   change): (a) the menu-open guard in `_applyHover` (user brief: hidden on
   menu-open; also sprint risk 2's "tooltip over the popup" mitigation);
   (b) a `_tooltipDelayMs` default-300 seam so the harness can arm a pending
   one-shot long enough to prove teardown removes it (same class of seam as
   the existing `_client._baseUrl`; production never touches it).

**Verification (headless fresh-process harness `/tmp/opencode/m4-s4/`, final
run `full-run.log` / `s4-output.log`; 118 PASS / 0 FAIL; isolated
`DCONF_PROFILE` set outside `dbus-run-session`, real dconf + desktop
`enable-animations` snapshot/restore guard):**

1. Pure: `node --check` OK (`extension.js`, `prefs.js`, `lib/usage.js`);
   `glib-compile-schemas --strict` OK; comment-aware async-disable grep prints
   nothing (`SYNC-DISABLE-OK`); inventory `connects=7 disconnects=7`;
   `timeout_add` = poll `timeout_add_seconds` + tooltip `timeout_add_once`;
   logging inventory still only the two uuid lifecycle lines; `lib/usage.js`
   still `gi://`- and logging-free; `LITERALS-ONLY-OK`.
   `gjs -m tests/usage-test.js` -> `ALL PASS` (74 assertions; the six new
   cases: `tooltipText-tightest-weekly` exact string, rate-limited outranks
   (5-hour 5 %), fractional percent, unparseable reset -> `unknown`,
   missing/empty model -> `null`).
2. Acceptance fixture (loopback `/usage`, rolling 65 % / **weekly 95 %** /
   monthly 75 %): hover handler armed -> `_tooltipTimeoutId` non-null while
   hidden, after the 300 ms delay the tooltip is visible with
   `Tightest limit — Weekly: 95% used · resets in 21d 6h · Jan 1, 2027,
   5:00 AM`; the suffix equals the Eval-side `Intl.DateTimeFormat`
   computation of the same `resetsAt`; the label sits below the panel button;
   opacity 255 after the fade; one tooltip actor in uiGroup. (The plan's
   pinned prefix says *Weekly 95 %*, so the fixture passes 65/95/75 —
   weekly is the tightest; see note 1.)
3. Hide paths: hover-out hides; popup open hides (and the open refresh stays
   throttled, `UREQ` delta 0); a hover-in while the menu is open schedules
   nothing.
4. Error states: after `_renderError('network-error','none')` the tooltip text
   is exactly `Network error` and the icon is the base class; an empty status
   primary keeps the tooltip hidden (`empty ⇒ hide-on-hover disabled`).
5. Reduced motion: with `org.gnome.desktop.interface enable-animations false`
   the shell-side gate reads `false`, show is instant (`opacity 255`, no
   opacity transition); with `true` the gate reads `true`, show starts at
   `opacity 0` with a live opacity transition. (Both values set in the
   isolated profile; the real key is snapshotted/restored.)
6. Teardown torture ×5 with the tooltip visible and a pending 5 s hover
   one-shot + the poll timer armed: every post-disable snapshot has
   `indicatorPresent=false`, `tooltipNull=true`, `tooltipTimeoutId=null`,
   `hoverId=null`, `tooltipClassInUiGroup=0`, actor sweep `[]`, `timerId=null`,
   all six settings/menu ids `null`, `client/settings/cancellable=null`;
   `find_source_by_id(savedOneShotId)` -> `GONE`; `GetExtensionErrors` ->
   `(@as [],)` each iteration. `TORTURE-FAIL-DELTA=0`, `JS ERROR` 0, no
   CSS-parse/St-warning lines, 0 `opencode.ai` strings, dummy literal 0 in
   shell log and journal.
7. Regression: `usage`, `keys`, `oauth`, `oauth-manager`, `signin`,
   `prefs-account` all `ALL PASS` (6/6); `./scripts/pack.sh` -> `OK: zip
   audit passed` (lib/ shipped, no tests); redaction-safe scan
   `LEAKCOUNT patterns=4 hits=0`; real `enabled-extensions` `UNCHANGED`.

**Notes for the following tasks / planner**

1. **Fixture ordering vs the pinned prefix.** The plan calls the S4 fixture
   "65/75/95" and pins the prefix to `Weekly: 95% used`; those only agree if
   the 95 % is the weekly window (the S2/S3 "65/75/95" meant rolling/weekly/
   monthly). The harness uses rolling 65 / weekly 95 / monthly 75 so the
   acceptance oracle is literal. The `tooltipText` unit case separately covers
   the exact 65/75/95 (monthly-tightest) ordering via a different model.
2. **For S10:** the tooltip adds no >45 API — `GLib.timeout_add_once` needs
   GLib >= 2.74 and the GNOME 45 floor ships 2.78, so **no version gate**;
   `get_transformed_extents()`/`Graphene.Rect`, `St.Settings`, and `Intl`
   are all 45-safe. The only animation is the gated tooltip fade.
3. **For S11/S12:** the visual hover (pointer, not seam) and the
   Settings→Accessibility→Reduce Animation toggle are still S11's manual line
   (S4 verified the gate behaviourally in the headless shell); the tooltip
   actor is also in S11's Looking-Glass teardown sweep
   (`Main.layoutManager.uiGroup.children`).
4. **Error-state agreement:** as S3 note 2 asked, error renders now have the
   icon back at theme color and the tooltip repeating the status primary
   label; the empty-primary case is explicitly a no-tooltip case.
5. Harness evidence: `/tmp/opencode/m4-s4/` — `full-run.log` (outer),
   `s4-output.log` (inner, 118 PASS), `s4-results.txt`, `s4-leakcheck.log`,
   `pack.log`, `s4-inventory.txt`, `s4-wiring.txt`, `s4-anim-lines.txt`,
   `s4-00…s4-12` snapshots, `s4-tort-{1..5}-{en,dis}.json`, `s4-errors-*.txt`.
   Scripts stay in `/tmp` (never in `scripts/`).

### S5 — Status-row reflow (hint below primary, wrapped) (2026-12-10)

**Status: done, with one measured deviation from the plan's numeric cap (see
"Deviation" below — flag for ratification).** Two files touched, nothing else:
`extension/extension.js` (status area = two stacked menu rows; hint wraps) and
`extension/stylesheet.css` (hint cap + hint-row padding). No string, schema,
prefs, `lib/` or `tests/` changes. Zero live `opencode.ai` traffic: one loopback
`/usage` GET in the whole run (`UREQ=1`).

**What landed**

1. `_ensureStatusRow()` now builds **two sibling menu items** instead of one
   row with two side-by-side labels: the primary row (`PopupBaseMenuItem
   {reactive: false}`, class `opencode-limits-status-row`, label
   `opencode-limits-status-row-error`) at menu index 0 and the hint row (same
   class of item, new row class `opencode-limits-status-row-hint-row`, label
   `opencode-limits-status-row-hint`) at index 1. Two menu items — not a
   vertical `St.BoxLayout` — because St dropped `vertical` in 51 and the menu
   stacks rows for free: **no version gate needed** (decision 6's preferred
   pattern). Both rows are still created lazily on the first error and reused.
2. Hint label: `hint.clutter_text.line_wrap = true`, `x_expand: true`,
   `x_align: START`. The width cap ships as CSS `max-width: 18em` on
   `.opencode-limits-status-row-hint` — the plan's **preferred CSS route**
   (probe answered "parses and is honored", so the `width:` inline fallback was
   not needed).
3. Visibility stays paired with the M2 semantics: `_renderUsage` hides both
   rows; `_renderError` shows the primary row and sets the hint row visible iff
   the hint string is non-empty (so `entitlement`/`bad-payload`, whose hint is
   `''`, keep exactly the M2 behaviour and no blank menu item appears).
4. Every string, the keep-or-zero rule and `_statusRow` / `_statusPrimary` /
   `_statusHint` debug handles are unchanged; `_statusHintRow` was added to the
   handles (extension field + indicator mirror). `disable()` nulls it with the
   other row fields; the actors die with the indicator (no new signals, no new
   sources — inventory still 7 connects / 7 disconnects).
5. `itemCount` for a rendered error is now **6** (primary row, hint row, three
   bars, Preferences) instead of 5. Bars keep indexes 2–4 and Preferences 5;
   the two status rows are indexes 0/1 in every state (`statusIsFirst` and the
   new `hintRowSecond` both true).

**Deviation: the cap is 18em, not the plan's 28em (measured, not aesthetic).**
The plan's 28em does not satisfy the plan's own acceptance criterion on this
theme: 1em = 12 px in the popup, so 28em = 336 px, while the popup's natural
width in a zeroed-bars error state is **233 px**. With 28em the legacy hint
measured 310 px natural (one line, no wrap) and the menu went **233 → 324 px**
(+91 px, the sprint-002 symptom again) and the cached variant **364 px**. With
`18em` = 216 px: the legacy hint wraps to 2 lines and the menu stays at 233 px
(short-hint state 233 px, delta **0.00 px**). The 19.4em threshold is
font-relative (the bar track is 10em too), so em remains the right unit.
Rationale kept in the CSS comment. If the planner prefers the literal 28em
value, the width-equality criterion must be relaxed instead — the two cannot
both hold on the stock 51 theme.

**Verification (headless fresh-process harness `/tmp/opencode/m4-s5/`, final
run `run-final.log` (outer) / `s5-output.log` (inner): 156 PASS / 0 FAIL; A9
wrapper — isolated `DCONF_PROFILE` set outside `dbus-run-session`, real dconf
`enabled-extensions` + extension keys snapshotted and restored
(`UNCHANGED`)):**

1. Static: `node --check` OK (`extension.js`, `prefs.js`), `glib-compile-schemas
   --strict` OK, comment-aware async-disable grep empty (`SYNC-DISABLE-OK`),
   inventory `connects=7 disconnects=7` (unchanged from S4), logging inventory
   still the two uuid lifecycle lines, `lib/usage.js` still pure,
   `PORTABLE-OK` (no `vertical:` / theme-colour functions outside comments).
2. **Stacked geometry, long hint (auth-expired/account-json):**
   `primary.get_transformed_position().y = 44`, hint `y = 66` (primary height
   17, 5 px gap) → `hintBelowPrimary = true`; hint label **216 × 34 px = 2 line
   boxes** (`height / one-line-height = 2.00`); menu box width **233 px =
   the `none` state's 233 px** (`delta 0.00 px ≤ 2`). Start alignment holds:
   `primaryX = hintX = 1688` in both the short-hint and the wrapped state
   (no centering artifact from the row layout).
3. **Wrap at the cap:** a synthetic over-cap hint (180 chars, harness-only —
   *not* a product string) lays out at `naturalWidth 216 = capPx 216` and
   **68 px = 4 line boxes**, popup still 233 px. The real legacy hint (310 px
   unwrapped) is the wrapped case above.
4. **String regression, all eight sprint-002 S5 rows** re-rendered through the
   seam and compared byte-for-byte, including `itemCount 6`, indexes 0/1,
   zeroed bars (`width: 0em`, `–`, `–`), and the em dash in
   `Legacy OpenCode login key expired — create a new key`:
   `ALL PASS seam states (8 error rows + 2 restores, 0 failures)`
   (`s5-seam-assert.log`). The keep-or-zero pair is intact: the cached
   `Network error` / `Showing last data` render carries bars/suffixes/
   countdowns identical to the previous ok render (`364 px` = the ok render's
   `364 px`).
5. **Short hint (`none`) still renders both rows** (plan: both rows appear):
   `No API key configured` (index 0) + `Set an API key in Preferences` (index
   1), both visible, hint below primary — no primary-only state.
6. **Teardown ×5** with the long-hint rows visible and the popup open: every
   post-disable snapshot has `indicatorPresent=false`, actor sweep `[]`
   (no `opencode-limits-*` actor anywhere), `timerId`/all settings, menu and
   hover ids `null`, `client/settings/cancellable=null`,
   `GetExtensionErrors` `(@as [],)` each iteration; `TORTURE-FAIL-DELTA=0`;
   `JS ERROR` count 0; no CSS-parse/St-warning lines (`max-width`,
   `status-row` names grep the shell log 0 times).
7. **Regression:** `usage`, `keys`, `oauth`, `oauth-manager`, `signin`,
   `prefs-account` → `ALL PASS` (6/6); `./scripts/pack.sh` → `OK: zip audit
   passed`; redaction-safe scan `LEAKCOUNT patterns=4 hits=0`; dummy literal
   0 in the shell log and 0 in the journal since run start; 0 `opencode.ai`
   strings in the shell log.
8. CSS probe (`s5-css-probe.log`): `STYLESHEET-PARSE-OK` and
   `HINT-RULE-PARSE-OK` from a bare-gjs `St.Theme.load_stylesheet`. The probe
   also shows `load_stylesheet` **silently ignores unknown properties**
   (bogus-property control prints OK, no warning), so the authoritative
   `max-width` evidence is the runtime measurement:
   `hint.get_theme_node().get_length('max-width') = 216 px` and an over-cap
   string's preferred width capped to exactly that value.
9. Visual evidence (popup open, same session, zeroed bars):
   `s5-popup-long-hint.png` / `s5-crop-long.png` (two stacked rows, hint
   wrapped on 2 lines, popup as wide as the bars) and
   `s5-popup-short-hint.png` / `s5-crop-short.png` (same popup width).

**Notes for the following tasks / planner**

1. **For S10:** `max-width` is a long-standing St CSS property (GNOME Shell's
   own stock stylesheet uses `max-width: 27.25em`/`28em`), verified parse +
   honor on 51 → **no version gate**. `clutter_text.line_wrap`,
   `ActorAlign.START` and two sibling `PopupBaseMenuItem`s are 45-safe; the
   `vertical` construct is not used at all.
2. **For S6:** the hint row adds one more menu item (index 1); the bar rows keep
   indexes 2–4, so S6's geometry work needs no index change. The hint-row
   padding is `0 0 0.4em 0` against the primary row's `0.4em 0` (measured pair
   gap 5 px) — if S6 adjusts menu-item padding globally, keep them consistent.
3. **For S11 line 4:** the LG render of the legacy-account hint row will show
   the two stacked rows; the side-by-side screenshot pair already exists
   (`s5-crop-{long,short}.png`) as the harness-side preview.
4. **`_renderUsage` seam still takes only the model** (unchanged M2 seam), so a
   seam-driven restore reports source `none`; the seam table asserts that.
5. **`CHANGELOG.md` has no M4 entries yet** (`## [Unreleased]` → "nothing
   yet") — S2/S3/S4/S5 are all user-visible. `CHANGELOG.md` is not in the
   coder's write set, so this is a planner/S12 item.
6. Harness evidence: `/tmp/opencode/m4-s5/` — `run-final.log`, `s5-output.log`
   (156 PASS), `s5-results.txt`, `s5-seam-assert.log`, `s5-leakcheck.log`,
   `s5-css-probe.log`, `pack.log`, `s5-inventory.txt`, `s5-wiring.txt`,
   `s5-css.txt`, `s5-00…s5-16` snapshots, `s5-tort-{1..5}-{en,dis}.json`,
   `s5-errors-*.txt`, the two popup screenshots + crops. Scripts stay in
   `/tmp` (never in `scripts/`).

**Manual checks for the human (real session, after the S11 re-login):** open
the popup in the `none` state (both rows visible), then trigger a long hint
(LG `_renderError('auth-expired','account-json')` or the live expired-key
state) and confirm the hint wraps under the primary and the popup does not
widen; hover the panel icon with the popup closed to confirm the tooltip still
repeats the primary label. Harness cannot click the panel, so these click-level
checks stay manual.

### S6 — Thinner bars (0.6em becomes real) (2026-12-10)

**Status: done.** Two files touched, nothing else: `extension/extension.js`
(the row now adds a wrapper `St.Bin` around the track; two harness mirrors) and
`extension/stylesheet.css` (comments only — no literal or class change). No
schema / prefs / `lib/` / `tests/` changes. Zero live `opencode.ai` traffic:
every `/usage` GET went to the loopback fixture (4 in the main run), plus two
*separate* startup-probe shells that rendered bars through the seam (0 GETs).

**What landed (plan route 1 — the wrapper, not the row-padding fallback)**

1. Per row the structure is now `[row] -> trackBox (St.Bin) -> track (St.Bin,
   `.opencode-limits-bar-track`) -> fill`. The menu row stretches **trackBox**
   (finding B's cross-axis stretch now lands on the wrapper); `trackBox` does
   not expand horizontally, so the row's preferred width — and therefore the
   popup width — is byte-identical to before (measured: menu box 364 px, the
   same number sprint-004 S5 recorded for an ok render).
2. The track is a non-expanding child of the wrapper with explicit
   `y_expand: false`, `y_align: CENTER` and `x_align: START`. ClutterBinLayout
   centers a non-expanding child at its natural size (finding A), so the CSS
   `height: 0.6em` is finally the allocated height; `x_align: START` keeps the
   old direct-child alignment (Bin centers by default, which would have
   re-centred the 10em track inside the wider content box).
3. The fill is untouched (`y_expand: true`, `y_align: FILL`, inline
   `fillWidthStyle` width, `x_align: START`), so fill height == track height.
   Render logic, suffixes, countdowns and the S2 threshold classes were not
   touched at all.
4. Debug mirrors `_barTrackBoxes` / `_barTracks` added next to `_barFills`
   (Eval-only, production never reads them); `_rows` entries now also carry
   `trackBox`/`track`. No new signals, no new sources, `disable()` unchanged
   (inventory still 7 connects / 7 disconnects).
5. `stylesheet.css`: the track rule and its values are unchanged
   (`width: 10em`, `height: 0.6em`, `border-radius: 0.3em`,
   `rgba(128,128,128,0.25)`); only the two comments were rewritten to state
   that the height is now real and that the wrapper (not a row padding) is the
   mechanism. The wrapper carries **no** CSS class — it needs no styling, and a
   class-less actor keeps the stylesheet surface minimal.

**Measured heights (headless 51.1, `1920x1080` virtual monitor, theme em = 12 px
— the track's `10em` CSS width measures 120 px):**

| Measure | px | Note |
|---|---|---|
| CSS/track theme height (`0.6em`) | **7.2** | the value that used to be a floor |
| allocated track height (all 3 rows) | **7** | Clutter rounds the actor allocation |
| fill height (all 3 rows) | **7** | == track height exactly |
| row **content** height (what a direct-child track got pre-S6) | **17** | = sprint-001's recorded `fillH = trackH = 17` |
| row actor height | **35** | content 17 + popup-item padding 9 top / 9 bottom |
| wrapper (`trackBox`) height | **17** | the row stretches the wrapper, not the track |

So the bar is **7 px vs 17 px** before (41 % of the old thickness, 20 % of the
whole row actor) and it is **strictly less than the row height** in every
sense. Track and fill are vertically centred in the row (centre y: track/fill
56.5 / 91.5 / 126.5 == row centres 56.5 / 91.5 / 126.5), so the title, suffix
and countdown labels sit exactly where they did (the row geometry did not
change: same 35 px rows, same 364 px popup). All three rows are uniform
(7/7/7 and 17/17/17). **The plan's acceptance text estimated 8–9 px for
0.6em; on this theme 0.6em is 7.2 px and the allocation is 7 px** — the
criterion that matters (≈0.6em and strictly thinner than the row) holds; the
8–9 px was an estimate, not a measurement, and is recorded here rather than
"fixed" by inflating the CSS height.

**Verification (headless fresh-process harness `/tmp/opencode/m4-s6/`, final run
`run-final.log`; inner `s6-output.log` 42 PASS / 0 FAIL; assertion sweep
`s6-assert.log` `ASSERT-S6-ALL-PASS`; A9 wrapper — isolated `DCONF_PROFILE`
outside `dbus-run-session`, one profile per shell, real `enabled-extensions` +
`color-scheme` + the seven extension keys snapshotted and restored
`UNCHANGED`):**

1. Static: `node --check` OK (`extension.js`, `prefs.js`, `lib/usage.js`);
   `glib-compile-schemas --strict` OK; comment-aware async-disable grep prints
   nothing (`SYNC-DISABLE-OK`); inventory `connects=7 disconnects=7` (unchanged
   from S4/S5); logging inventory still only the two uuid lifecycle lines;
   `lib/usage.js` still `gi://`- and logging-free; comment-aware theme-colour
   grep `LITERALS-ONLY-OK`; the S6 wiring grep shows the wrapper, the explicit
   `y_expand: false`, `y_align: CENTER` and the two new mirrors.
2. Acceptance geometry (fixture 65/75/95, one loopback GET): table above.
   Row child types are `[St_Icon (item ornament), St_Label (title), St_Bin
   (wrapper), St_Label (suffix), St_Label (countdown)]` — the wrapper is the
   row's child, the track is not. Track width stays `10em` = 120 px and the
   fill starts at the track's left edge in every row.
3. S2 payload regression (same run, byte-identical): fills
   `width: 6.5em/7.5em/9.5em`, suffixes `65% used/75% used/95% used`, classes
   base / `-fill-warn` / `-fill-crit`; measured fill widths **78 / 90 / 114 px**
   = exactly 6.5/7.5/9.5 em. Toggle `show-consumption=false` →
   `3.5em/2.5em/0.5em` + `35% left/25% left/5% left` with **UREQ delta 0** and
   identical heights; toggling back restores the consumption payload. Second
   fixture model 30/100/50 → `3em/10em/5em` + normal/crit(100 %)/normal, its
   toggle-off → `7em/0em/5em` + `70% left/0% left/50% left` with the same
   threshold classes; rate-limited 5 % (monthly) → `1em/2em/0.5em` + `-crit` +
   `-status-limited`.
4. Light/dark: on this St build the shell theme is chosen at **startup**, so a
   runtime `color-scheme` flip does not re-theme a running shell (the main run
   still proves the rendered bar colours are scheme-independent: identical
   theme-node colours and heights in both states). The real pair therefore
   comes from two extra throwaway shells started with `prefer-light` /
   `prefer-dark` (`light-probe.sh`, zero network — bars rendered through the
   seam): light popup background `250,250,251`, dark `54,54,58`; in **both**
   the track resolves `128,128,128,64`, the fill `53,132,228,255`, the track
   is 7 px, the fill 7 px, the row 35 px, and the payload is unchanged.
   Screenshots `s6-popup-light.png` / `s6-popup-dark.png` (+ `-crop.png`).
5. Visual pair: `s6-popup-thin.png` vs `s6-popup-reconstructed-v030.png`
   (same virtual monitor, same popup, same fixture model). The reconstruction
   is honest about its provenance: no v0.3.0 binary exists any more, so the
   "before" shot sets an inline `height` on the tracks equal to the row content
   height (17 px, what a direct row child is stretched to) and was verified to
   reproduce the recorded v0.3.0 geometry (tracks 17/17/17, rows unchanged at
   35) before the screenshot; the inline style is removed afterwards and the
   geometry re-measured back to 7/7/7 (`s6-10-restored-thin.json`). The crops
   (`*-crop.png`) show the difference plainly.
6. Teardown ×5 with the popup open and the bars rendered through the seam:
   every post-disable snapshot has `indicatorPresent=false`, actor sweep `[]`
   (no `opencode-limits-*` actor anywhere — wrapper and track die with the
   indicator), `timerId`/all settings, menu and hover ids `null`,
   `client/settings/cancellable=null`; `GetExtensionErrors` → `(@as [],)` each
   iteration. `TORTURE-FAIL-DELTA=0`, `JS ERROR` count **0**, no CSS-parse or
   St-warning lines (`bar-track`/`track-box` grep the shell log 0 times).
7. Regression: `usage`, `keys`, `oauth`, `oauth-manager`, `signin`,
   `prefs-account` → `ALL PASS` (6/6); `./scripts/pack.sh` → `OK: zip audit
   passed` (lib/ shipped, nothing from `tests/`); redaction-safe leak scan
   `LEAKCOUNT patterns=4 hits=0`; dummy literal 0 in the shell log and 0 in the
   journal since run start; 0 `opencode.ai` strings in the shell log.

**Notes for the following tasks / planner**

1. **Route recorded: the wrapper shipped, the row-padding fallback was not
   needed** (plan note 2 asks for the record). No CSS value changed, so the
   S6 knob stays `height: 0.6em` on `.opencode-limits-bar-track` alone.
2. **Row-height vocabulary for later geometry work:** a menu row actor is
   35 px but its **content** box (what children are allocated, popup-item
   padding 9/9 px excluded) is 17 px. Any future "bar vs row" comparison must
   pick one explicitly; S6 uses both (7 < 17 and 7 < 35).
3. **For S10:** nothing new to gate — `St.Bin` + `Clutter.ActorAlign` +
   `y_expand`/`y_align` are 45-safe and already used before S6; no new
   signals/sources; CSS untouched (literals-only grep still clean). The
   wrapper is class-less, so no stylesheet-audit or version-gate impact.
4. **Harness note for the S12 torture:** `St.ThemeNode.get_length()` takes a
   *single* argument on St 51 (`get_length('width')`); passing the S5-style
   second argument only emits a JS warning. `get_padding(side)` needs the raw
   enum ints inside Eval (`top = 0`, `bottom = 2`) because `St` is not a global
   in the Eval scope.
5. **Light/dark harness note:** a runtime `org.gnome.desktop.interface
   color-scheme` flip does not re-theme a *running* headless shell on 51 —
   light/dark evidence needs a shell started per scheme (S6 does this in
   `light-probe.sh`). Sprint-001's S5 note about switching the key in-session
   therefore did not reproduce here; the colours and geometry it asserted are
   still correct.
6. **S11 line 5** ("thinner bars visible vs v0.3.0") can use the measured
   numbers above (7 px vs 17 px) plus the harness pair as its preview; the
   human check is the live popup after the re-login.
7. **`CHANGELOG.md`** still has no M4 entries (S2–S6 are user-visible) — same
   planner/S12 item as S5 note 5; not in the coder's write set.
8. Harness evidence (`/tmp/opencode/m4-s6/`): `run-final.log`,
   `s6-output.log` (42 PASS), `s6-assert.log`, `s6-results.txt`,
   `s6-inventory.txt`, `s6-wiring.txt`, `s6-css.txt`, `s6-logging.txt`,
   `s6-leakcheck.log`, `pack.log`, `s6-01-ok.json` … `s6-10-restored-thin.json`,
   `s6-tort-{1..5}-{en,dis}.json`, `s6-errors-{1..5}.txt`,
   `s6-probe-{light,dark}.json`, `probe-{light,dark}.log`, the four popup
   screenshots + crops. Scripts stay in `/tmp` (never in `scripts/`).

**Manual checks for the human (real session, after the S11 re-login):** open
the popup and compare the bars with the pre-sprint look (they are visibly
thinner, ~7 px, and vertically centred in the rows); confirm the three bars
still start at the same left edge under the titles and that the suffixes/
countdowns are on the same line, unchanged; switch the system light/dark
setting and confirm the bars stay visible in both appearances.



### S7 — Token-store unification (A8) — one-line import swap + S6-phases re-run (2026-12-10)

**Status: done.** One file touched: `extension/extension.js` (the inline store
deleted, the shared factory imported and used). `extension/lib/oauth.js` is
**byte-identical** to before the task (md5 `ee8d699cb378a26692c16b2b7e585644`,
checked inside the harness run against a baseline recorded before the edit),
and no schema / prefs / tests / CSS change was needed. Zero live
`opencode.ai` traffic: every request in the run went to the loopback fixture
(TREQ=6 / UREQ=12 / RREQ=0, `grep -c 'opencode\.ai' shell.log` = 0).

**Diff summary (extension/extension.js only)**

1. Import: `{DEVICE_TOKEN_URL, REVOCATION_URL, TokenManager}` →
   `{DEVICE_TOKEN_URL, REVOCATION_URL, TokenManager, makeGsettingsTokenStore}`
   from `./lib/oauth.js` (multi-line form).
2. Deleted the 51-line inline `makeSettingsTokenStore` (function + its comment
   block).
3. `enable()`: `this._tokenStore = makeSettingsTokenStore(this._settings)` →
   `makeGsettingsTokenStore(this._settings)`; the surrounding comment now names
   A8 and points at `lib/oauth.js` as the single implementation (the commit
   order documentation lives with the factory). The `...this._tokenStore`
   spread into `TokenManager`, the `_tokenStore` teardown drop and the
   self-write filter are untouched. Net −42 lines; nothing else in the file
   differs.

**Behaviour identity.** The two implementations were compared line by line
before the swap: same reads (`get_string`/`get_int64`, missing key ⇒ `''`/`0`),
same `setTokens` order (expiry → refresh → access **last**), same
`clearTokens` order (refresh → expiry → access **last**). The only textual
difference is `setTokens({…} = {})` in the shared copy (a default empty
destructure), which cannot trigger here because both call sites pass an object.

**Verification (headless fresh-process harness `/tmp/opencode/m4-s7/`, final run
`run-final3.log`; inner `s7-output.log`, **206 PASS / 0 FAIL**,
`HARNESS-FAILS=0`; A9 wrapper — isolated `DCONF_PROFILE=user-db:m4s7` set
**outside** `dbus-run-session` (the corrected sprint-003 S9 form), real
`enabled-extensions` + the six extension keys snapshotted and restored):

1. Static (run.sh §0/§0b): `node --check extension/extension.js` OK;
   `glib-compile-schemas --strict` OK; comment-aware async-disable grep empty
   (`SYNC-DISABLE-OK`); signal inventory `connects=7 disconnects=7` (unchanged
   from S4–S6); logging inventory still only the two uuid lifecycle lines;
   `grep 'makeSettingsTokenStore' extension/extension.js` → no match
   (`UNIFIED-OK`); `makeGsettingsTokenStore` present at the import (line 18) and
   the call site (line 150); `lib/oauth.js` md5 → `OAUTH-MD5-UNCHANGED`.
2. `gjs -m` regression: `usage`, `keys`, `oauth`, `oauth-manager`, `signin`,
   `prefs-account` → `ALL PASS` (6/6, including `prefs-account-test.js`'s
   `store-set-order` / `store-clear-order` / `store-set-defaults` /
   `flow-happy-persist-order` / `signout-wipe-order` assertions, which run
   against the same shared factory).
3. **Phase C** (expired session → refresh first): state `ok`/`oauth`, fixture
   bars `10% used/20% used/30% used` at `1em/2em/3em` (consumption is the
   sprint-004 default — the payload strings are the only adaptation, see note
   2), **TREQ delta 1 then UREQ delta 1**, grant `refresh_token`, rotated
   access **and** refresh token persisted, `expires-at` advanced. **10 PASS.**
4. **Phase D** (non-expired session): `ok`/`oauth`, **TREQ delta 0, UREQ
   delta 1**, fetchCount +1. **5 PASS.**
5. **Phase E** (`invalid_grant`): state `auth-expired`/`oauth`, primary
   `Sign-in expired or invalid`, hint `Sign in again in Preferences` (exact
   compare), both rows visible, TREQ delta 1 / UREQ delta 0, three keys
   `''`/`''`/`int64 0`, and **2 s later still `auth-expired`** (the self-write
   filter survives the swap). **12 PASS.**
6. **Phase W — new, the write-order proof** (the S7 acceptance item; method
   record below): persist `int64:oauth-expires-at → string:oauth-refresh-token
   → string:oauth-access-token` (**access last**), wipe
   `string:oauth-refresh-token → int64:oauth-expires-at →
   string:oauth-access-token` (**access last**), rotated tokens landed,
   TREQ 1/UREQ 1 for the persist, TREQ 1/UREQ 0 for the wipe, keys empty after
   the wipe. **13 PASS.**
7. **Phase H — single-flight** (re-run unchanged): two `_refresh()` plus two
   concurrent `getValidAccessToken()` against a paused token POST → **TREQ 1,
   UREQ 1**, TREQ already 1 mid-flight, both manager callers `ok` with one
   shared rotated token. Phases F (recover after a new session / external
   sign-out = 0 POSTs, 0 GETs) and G (`changed::oauth-access-token` → fetch
   +1 exactly) also re-ran green.
8. **Teardown ×5** (popup closed, tokens present, poll timer armed): every
   post-disable snapshot has `indicatorPresent=false`, `timerId` **and all
   seven handler ids null** (`settings`, `api-key`, `auto-detect`,
   `oauth-token`, `show-consumption`, `menu-open`, `hover`), `tooltipTimeoutId`
   null, tooltip destroyed, `client`/`cancellable`/`settings`/`indicator`/
   `tokenManager`/`tokenStore` null, `oauthSnapshotLen=0`, actor sweep `[]`;
   `find_source_by_id(timer)` → **GONE**; `GetExtensionErrors` →
   `(@as [],)` each iteration. `TORTURE-FAIL-DELTA=0`, **`JS ERROR` count 0**,
   the only extension log lines are the 6 enable/6 disable lifecycle pairs.
9. Hygiene: `LEAKCOUNT patterns=4 hits=0` (redaction-safe scan over shell log,
   fixture log and every evidence file); dummy literals 0 in `shell.log`, 0 in
   `fixture.log`, 0 in the journal since run start; real
   `enabled-extensions` **UNCHANGED**; real extension keys still
   `''`/`''`/`int64 0`, `api-key ''`, `key-auto-detect true`,
   `polling-interval 300`; `./scripts/pack.sh` → `OK: zip audit passed`
   (all five `lib/*.js` + `extension.js`, nothing from `tests/`).

**The write-order proof — method, and one harness hazard found**

- **Authoritative (Gio.Settings-level, live shell):** the exact
  `Gio.Settings` object the store closes over (`stateObj._settings`) had its
  `set_int64` / `set_string` wrapped with a recording shim inside the running
  shell (Eval, unsafe mode), then the rotation and the wipe were each triggered
  through the product's own `_refresh()`; the recorded call sequence is the
  assertion (`int64:oauth-expires-at string:oauth-refresh-token
  string:oauth-access-token`, and the wipe mirror). This is the same contract
  `prefs-account-test.js` asserts against a mock, proven here through the real
  GSettings API in the shell process.
- **Supplementary (dconf):** `dconf watch <extension path>` recorded the
  daemon's committed keys for both transitions (key names only; values never
  enter evidence). Only **set equality** is asserted.
- **Hazard found (worth a research/A9 note — flagged, not fixed here):**
  `dconf watch` **does not preserve write order**. A three-key batch arrives
  reordered (`expires-at, access, refresh` for the persist and
  `refresh, access, expires-at` for the wipe) because dconf batches fast
  writes and emits the notifications in the daemon's own order. The db order is
  the writer's, but the watcher cannot see it. So "dconf trace" — named as an
  option in the S7 acceptance text and in A9-adjacent thinking — is **not a
  valid ordering instrument**; the GSettings-API shim (or the mock suite) is.
  A first harness attempt that asserted dconf order failed on exactly this and
  was replaced by the shim. Recorded here so no later task repeats it.

**Notes for the following tasks / planner**

1. **A8 closed as planned:** "one-line import swap plus the S6 re-run, done
   with a flag" — exactly what shipped; the S6 harness (phases 0–J) was re-run
   in full rather than only C/D/E, so the whole sprint-003 flow is re-proven on
   the unified store.
2. **Payload strings adapted, assertions not weakened.** Sprint-004 S2 made
   consumption the default, so the S6 fixture (percent 10/20/30) now renders
   `10% used/20% used/30% used` at `1em/2em/3em` instead of sprint-003's
   `90% left/80% left/70% left`. The harness asserts the current product
   output and additionally asserts `show-consumption` default `true` in the
   baseline. Every state/traffic/token assertion is the sprint-003 set
   unchanged.
3. **`_tokenStore` survives as a field** (`makeGsettingsTokenStore(...)` stored
   on the extension and spread into the manager), so the teardown-torture
   mirror `tokenStoreNull` and the existing harness inventory stay valid.
4. **No real-session action taken or needed for this task.** The change lives
   in `extension.js`, so the running session still has the pre-S7 JS (ESM
   cache) — the sprint's mandatory S11 re-login covers it; no re-login was
   spent here. The harness's five enable/disable cycles prove the new file
   loads and tears down in a fresh shell process.
5. **`CHANGELOG.md`** still has no M4 entries (S2–S7 are user-visible;
   S7 is purely internal — no user-visible change) — planner/S12 item, and
   `CHANGELOG.md` is not in the coder's write set.
6. Harness evidence (`/tmp/opencode/m4-s7/`): `run-final3.log` (outer,
   206 PASS / 0 FAIL), `s7-output.log` (inner), `s7-results.txt`,
   `s7-wiring.txt` (inline-store grep + md5), `s7-inventory.txt`,
   `s7-logging.txt`, `s7-write-order-persist.{raw,json}`,
   `s7-write-order-wipe.{raw,json}`, `dconf-watch-{persist,wipe}-keys.txt`,
   `s7-leakcheck.log`, `pack.log`, `reg-*.out`, `s7-w0-start.json`,
   `s6-tort-{1..5}-{en,dis}.json`, `s6-errors-{1..5}.txt`,
   `real-enabled-{before,after}.txt`, `fixture.log`, `shell.log`. Scripts stay
   in `/tmp` (never in `scripts/`). (`s6-*` names are kept from the copied
   sprint-003 harness; the run directory is `m4-s7`.)

**Blockers:** none. One plan-doc correction requested (not applied — planning
owns it): the "dconf trace" option in the S7 acceptance text / A9 narrative is
not a valid write-order instrument (dconf reorders notification batches);
either point future wording at the GSettings-API shim or drop the option.

### S8 — 401→refresh→retry once (oauth source only) (2026-12-10)

**Status: done.** Three files touched, nothing else: `extension/lib/oauth.js`
(the `{forceRefresh}` option on `getValidAccessToken`), `extension/extension.js`
(the one-retry branch in `_refresh()`, plus the `SOURCES` named import) and
`tests/oauth-manager-test.js` (34 new assertions). `tests/keys-test.js`,
`lib/client.js`, the schema, prefs and CSS were **not** touched (the seam did
not move — `resolveKey` is unchanged; the retry lives in `extension.js` per the
plan). Zero live `opencode.ai` traffic: every request in the harness went to
the loopback fixture (TREQ=11 / UREQ=21 / RREQ=0, `grep -c 'opencode\.ai'
shell.log` = 0).

**What landed**

1. `TokenManager.getValidAccessToken({forceRefresh = false} = {})`:
   `forceRefresh` truthy skips the `needsRefresh` skew check and issues one
   refresh grant; omitted/false is byte-identical to the pre-S8 method
   (verified: `force-baseline-*` / `force-false-*` make zero requests on a
   still-valid token). The in-flight guard is checked **first**, so a forced
   call during any in-flight refresh returns that promise unchanged — two
   refreshes can never be in flight. A forced call on a session without a
   refresh token resolves `{kind:'none'}` without traffic (nothing to refresh;
   the caller decides what to render).
2. `extension.js` `_refresh()`: after the first `fetchUsage`, when the result is
   `auth-expired` **and** `source === SOURCES.OAUTH` (the `SOURCES` object is
   now imported from `lib/keys.js`) **and** a manager exists:
   `getValidAccessToken({forceRefresh: true})` once, then one re-fetch with the
   refreshed token. If the refresh fails, the existing rows render by kind
   (`network-error` ⇒ `Network error`, anything else ⇒ the signed-in
   `auth-expired` row) and the usage fetch is **not** retried; if the re-fetch
   401s, the existing `Sign-in expired or invalid` / `Sign in again in
   Preferences` pair renders. No new strings; `settings`/`auth-json`/
   `service`/`account-json` sources still render their 401 immediately (a key
   cannot be refreshed). The branch is straight-line code with **one** retry
   call site and no loop construct, so the retry count is bounded by
   construction.
3. `tests/oauth-manager-test.js`: the header documents the S8 coverage and 34
   new assertions run against the real `UsageClient` + loopback AS:
   `force-{baseline,false}-*` (zero traffic on a valid token),
   `force-fresh-token-*` (exactly 1 refresh POST, refresh-grant body, rotation
   persisted, one write, no wipe), `force-no-refresh-token-none` (0 requests,
   nothing written/wiped), `force-invalid-grant-*` (wipe + `auth-expired`, one
   POST, no token echo), `force-single-flight-normal-*` (forced call joins an
   in-flight normal refresh: 1 POST / 1 write / both `ok`) and
   `force-single-flight-forced-*` (two concurrent forced calls share 1 POST),
   plus `force-sequential-*` (two sequential forced calls = 2 POSTs: the flag
   leaves no state behind).

**Verification (headless fresh-process harness `/tmp/opencode/m4-s8/`, final
run `run2.log` → inner `s8-output.log`, **177 PASS / 0 FAIL**,
`HARNESS-FAILS=0`; A9 wrapper — isolated `DCONF_PROFILE=user-db:m4s8` set
outside `dbus-run-session`, real `enabled-extensions` + the seven extension
keys snapshotted and restored):**

1. Static: `node --check` OK (`extension.js`, `lib/oauth.js`, the test file);
   `glib-compile-schemas --strict` OK; comment-aware async-disable grep empty
   (`SYNC-DISABLE-OK`); signal inventory **7 connects / 7 disconnects**
   (unchanged from S4–S7); logging inventory still only the two uuid lifecycle
   lines; wiring proof `FORCED-REFRESH-WIRED-OK` (`forceRefresh: true` at the
   call site), `RETRY-SITES-OK` (`client.fetchUsage(` appears exactly twice in
   the whole file) and `NO-LOOP-OK` (the retry block contains no `for (` /
   `while (`) — the "retried flag" of the plan note is therefore implemented
   as an equivalent, stronger structural bound (see note 1).
2. **S1 — 401 once, oauth source:** fixture `/usage` answers 401 then 200, the
   token endpoint answers a rotated token. One resolution (triggered through
   the product `_refresh()`) → **UREQ delta 2 (exactly one of them 401) /
   TREQ delta 1**, `fetchCount +1`, state `ok`/`oauth`, bars
   `10% used/20% used/30% used` at `1em/2em/3em`, rotated access + refresh
   token persisted. 2 s settle: still exactly 2 GETs / 1 POST (no re-entry
   through `changed::oauth-access-token`).
3. **S2 — 401 twice, oauth source:** T1 `401-twice` → retry also 401 →
   state `auth-expired`/`oauth` with the exact `Sign-in expired or invalid` /
   `Sign in again in Preferences` pair (hint visible), **UREQ delta 2 / TREQ
   delta 1**, `fetchCount +1`, session kept (the rotation succeeded, so no
   wipe), and after the 2 s settle **no third GET**, no extra POST, the row
   still `auth-expired` (risk 5: the forced rotation's
   `changed::oauth-access-token` is filtered, no `auth-expired → none` flip).
4. **S3 — 401 for a settings key:** `api-key` set, no session →
   `auth-expired`/`settings`, primary `Key expired or invalid`, hint
   `Create a new key in the OpenCode Console`, **UREQ delta 1 / TREQ delta 0**
   after a 2 s settle (no refresh, no retry for pasted keys).
5. **S4 — forced refresh fails (`invalid_grant`):** fresh-looking session,
   `/usage` 401 → forced refresh → 400 `invalid_grant` → wipe + the exact
   signed-in expired pair; **UREQ delta 1 (no usage retry) / TREQ delta 1**;
   the three keys wiped (`''`/`''`/`int64 0`); still `auth-expired` 2 s later
   (the manager's own wipe does not flip the row).
6. **S5 — single-flight end-to-end:** an expired session with the token POST
   held (fixture `delay`, 2.5 s). Mid-flight a forced and a normal
   `getValidAccessToken()` are issued from Eval: **TREQ stays 1**, both
   resolve `ok` with the **same** token (one shared rotated value), total
   **TREQ delta 1 / UREQ delta 1**, final state `ok`/`oauth`.
7. **S6 — forced refresh network-error (extra, not in the acceptance list):**
   the token endpoint seam pointed at `127.0.0.1:1` and `/usage` scripted 401
   → the existing `Network error` / `Showing last data` row, **UREQ delta 1
   (no retry) / TREQ delta 0** (nothing reached the fixture), state
   `network-error`/`oauth` with the cached bars kept.
8. **Teardown ×5** with the retry path exercised inside each lifetime
   (fresh session → 401 → forced refresh → retry → `ok`): every post-disable
   snapshot has `indicatorPresent=false`, `timerId` and all seven handler ids
   `null`, `tooltipTimeoutId` null, tooltip destroyed,
   `client/cancellable/settings/indicator/tokenManager/tokenStore=null`,
   `oauthSnapshotLen=0`, actor sweep `[]`; `find_source_by_id(timer)` →
   `GONE`; `GetExtensionErrors` → `(@as [],)` each iteration;
   `TORTURE-FAIL-DELTA=0`, **`JS ERROR` count 0** (only the enable/disable
   lifecycle lines in `shell.log`).
9. Regression: `usage` (75), `keys` (66), `oauth` (67),
   `oauth-manager` (121), `signin` (97), `prefs-account` (105) → `ALL PASS`
   (6/6); `./scripts/pack.sh` → `OK: zip audit passed` (all five `lib/*.js`
   shipped, nothing from `tests/`); redaction-safe scan
   `LEAKCOUNT patterns=4 hits=0`; dummy literals 0 in `shell.log`, 0 in
   `fixture.log`, 0 in the journal since run start; real
   `enabled-extensions` **UNCHANGED**; real extension keys untouched
   (`''`/`''`/`int64 0`, `api-key ''`, `key-auto-detect true`,
   `polling-interval 300`, `show-consumption true`).

**Notes for the following tasks / planner**

1. **"Per-fetch `retried` flag" implemented as a structural bound.** The plan
   note asks for a flag; the shipped code has no loop, one `if` and one retry
   call site, so there is nothing to reset and the bound is visible in the
   source (harness proof: `NO-LOOP-OK` + `RETRY-SITES-OK`). Functionally
   identical (the retry's own 401 is rendered directly); if the planner wants
   the literal flag wording, the acceptance criteria are still met — flag
   only.
2. **`_fetchCount` keeps its "one per resolution" meaning** (S7 phase D
   vocabulary): a resolution that made 2 usage GETs still counts +1. The
   forced-refresh-failure branch also increments it (and sets `_lastFetchAt`),
   so a failing session cannot defeat the popup-open throttle and repeatedly
   spend a refresh token.
3. **`{kind:'none'}` from a forced refresh** (access token stored, no refresh
   token — only reachable through a hand-edited store) renders the
   `auth-expired` row and does not retry: the server already rejected the
   token and there is nothing to refresh. Covered at the manager level
   (`force-no-refresh-token-none`), not separately in the harness because the
   sign-in path cannot produce that state.
4. **`tests/keys-test.js` not touched** (target list said "if the seam
   moves"): `resolveKey` and its contracts are unchanged. `extension.js` now
   imports `SOURCES` from `lib/keys.js` for the source comparison — same
   module, no new dependency.
5. **Self-write filter untouched** and proven sufficient for the rotation the
   forced refresh persists (S1/S2 settle assertions). No filter change, no
   `auth-expired → none` flip.
6. **No real-session action taken**: the change lives in `extension.js` /
   `lib/oauth.js`, so the running session still has the pre-S8 JS (ESM cache) —
   the sprint's mandatory S11 re-login covers it; the harness's five
   enable/disable cycles prove the new files load in a fresh shell process.
7. **For S11's live 401 (the sanctioned live op):** an invalid live key now
   costs one usage GET + (for an OAuth session) one forced token POST + one
   retry GET instead of a single GET. The politeness ledger is unchanged for
   the *pasted-key* check (S11 line 6 uses `api-key='dummy-invalid-key-m4'`,
   which never refreshes); a live **session** 401 would add one token POST,
   which is still part of the same single live operation.
8. **`CHANGELOG.md`** still has no M4 entries (S2–S6 user-visible; S8 is
   behaviour visible only after a server-side session revocation) —
   planner/S12 item, not in the coder's write set.
9. Harness evidence (`/tmp/opencode/m4-s8/`): `run2.log` (outer, 177 PASS),
   `s8-output.log` (inner), `s8-results.txt`, `s8-wiring.txt`,
   `s8-inventory.txt`, `s8-logging.txt`, `s8-leakcheck.log`, `pack.log`,
   `reg-*.out`, `s8-00-initial.json`, `s8-01-pre.json`,
   `s8-02-401-once.json`, `s8-04-401-twice.json`, `s8-05-settings-401.json`,
   `s8-06-refresh-fails.json`, `s8-07-singleflight.json`, `s8-sf.json`,
   `s8-08-forced-net-error.json`, `s8-tort-{1..5}-{en,dis}.json`,
   `s8-errors-{1..5}.txt`, `fixture.log`, `shell.log`,
   `real-enabled-{before,after}.txt`. Scripts stay in `/tmp` (never in
   `scripts/`).

**Blockers:** none.

### S9 — Backoff on 429/5xx/network-error + graceful offline (2026-12-11)

**Status: done.** Three files touched, nothing else: `extension/lib/usage.js`
(`backoffDelayMs` + `BACKOFF_MAX_MS`, additive), `extension/extension.js` (the
poll source is now a one-shot re-armed per fetch, plus the failure counter) and
`tests/usage-test.js` (19 new assertions). No schema / prefs / CSS / other `lib/`
changes; `lib/client.js`, `lib/keys.js`, `lib/oauth.js` untouched. Zero live
`opencode.ai` traffic: all 32 `/usage` GETs in the run went to the loopback
fixture, TREQ=0, RREQ=0, `grep -c 'opencode\.ai' shell.log` = 0; the
transport-failure case used `127.0.0.1:1` (closed port, no packet leaves the
host).

**What landed**

1. `lib/usage.js` (still zero `gi://`, zero logging):
   `backoffDelayMs(pollingIntervalMs, failCount)` =
   `min(interval × 2^max(0, failCount-1), BACKOFF_MAX_MS)` with
   `BACKOFF_MAX_MS = 30 × 60 × 1000` exported. `failCount` 0 and 1 both give the
   base interval (the first failure keeps the cadence; growth starts with the
   second consecutive failure), `FAILS` then quadruple per step, the ceiling
   caps it. Negative/NaN inputs degrade to the base interval (no NaN delay), a
   0/negative interval yields 0. **`Retry-After` is never read** (comment-aware
   grep clean).
2. `extension.js` poll source: it was one repeating
   `GLib.timeout_add_seconds` + `SOURCE_CONTINUE`; it is now **one one-shot per
   tick** (`timeout_add_seconds` + `SOURCE_REMOVE`, re-armed each fetch) because
   the delay itself changes with the failure count. `_armTimer()` keeps its job
   (recompute the base interval from the clamped `polling-interval` on enable /
   `changed::polling-interval`) and hands off to `_armNextPoll()`, which computes
   `backoffDelayMs(base, _consecutiveFailures)`, stores the mirrors and arms the
   source. `_pollAttempt()` is exactly the timer callback body (fetch →
   re-arm), so the harness can drive a real tick without waiting.
3. `_recordFetchOutcome(kind, httpStatus)`, called from every result branch of
   `_refresh()` (the `resolveKey` `errorKind` branch, the `key === null` branch,
   the S8 forced-refresh-failure branch and the final result): `ok` → 0,
   `network-error` or `http-error` with 429/≥500 → +1, **everything else resets
   to 0** (none / auth-expired / entitlement / bad-payload are terminal states
   whose remedy is user action; backing off on them would only delay the fix).
   Whenever the count changes the armed source is re-armed, so the effective
   delay is always `backoffDelayMs(base, count)` — growth from a poll tick *or*
   a popup-open refresh, and an immediate return to the base cadence as soon as
   the streak ends. One `ok` therefore also shortens an armed 30-minute wait.
4. `_fetchCount` / `_lastFetchAt` keep their S7/S8 meaning (one increment per
   resolution; the S8 retry still counts +1) — the failure counter is a
   separate field, so the popup-open throttle is untouched. Popup-open refresh
   keeps the existing 60 s throttle and is **allowed** during backoff exactly as
   decision 10 says; it also needs no "bypass" because it never consults the
   timer.
5. Mirrors (Eval-only, production never reads them): `_consecutiveFailures`,
   `_nextPollDelayMs`, `_nextPollAtMs` on the extension and on the indicator;
   `_clearTimer()` zeroes the delay mirrors and `disable()` resets the counter, so
   the torture snapshots read `0/0` after teardown. Inventory: **1 poll source
   + 1 tooltip one-shot, 7 connects / 7 disconnects** (unchanged from S4–S8);
   `disable()` stays synchronous.
6. No new strings: the offline state is the existing keep-or-zero
   `Network error` / `Showing last data` row with the cached bars, and 5xx/429
   keep `Service error` / `HTTP <status>`.

**Verification (headless fresh-process harness `/tmp/opencode/m4-s9/`, final run
`run-final2.log` → inner `s9-output.log`, **218 PASS / 0 FAIL**,
`HARNESS-FAILS=0`; A9 wrapper — isolated `DCONF_PROFILE=user-db:m4s9` set
outside `dbus-run-session`, real `enabled-extensions` + the seven extension keys
snapshotted and restored `UNCHANGED`):**

1. Static: `node --check` OK (`extension.js`, `prefs.js`, `lib/usage.js`, the
   test file); `glib-compile-schemas --strict` OK; comment-aware async-disable
   grep empty (`SYNC-DISABLE-OK`); inventory `connects=7 disconnects=7`,
   `poll-sources=1`, `SOURCE_CONTINUE=0` (`ONE-SHOT-POLL-OK`); logging inventory
   still the two uuid lifecycle lines; `lib/usage.js` still `gi://`- and
   logging-free (`PURE-OK`); wiring proof `BACKOFF-WIRED-OK`; no `Retry-After`
   read outside comments (`NO-RETRY-AFTER-OK`).
2. Pure: `gjs -m tests/usage-test.js` → `ALL PASS`, 93 assertions (19 new;
   all 74 pre-existing untouched-green): `backoff-cap-30min`,
   `backoff-{0,1}-failures-base`, `backoff-{2,3}-failures-{2x,4x}`,
   `backoff-{4,5,10}-failures-capped`, the 60 s-floor rows
   (`2x`,`16x`,`32x`-capped), `backoff-exact-cap-boundary` (225000 × 8 =
   the ceiling), `backoff-just-below-cap`, `backoff-reset-to-base`,
   `backoff-reset-monotonic-step`, and the defensive
   `negative/nan/zero-interval` rows.
3. **Acceptance table, measured from the armed source itself** — the harness
   reads `GLib.MainContext.default().find_source_by_id(st._timerId)
   .get_ready_time()` (monotonic µs) and asserts the delta *and* the
   `_nextPollDelayMs` mirror. Base = 60 s (schema floor):

   | Consecutive failures | effective delay | measured ready delta | streak in the run |
   |---|---|---|---|
   | 0 (ok) | 60 s | 60 340 / 60 094 ms | A, B, C4, E-recover, H, I-recover |
   | 1 | 60 s | 60 088 / 59 589 ms | C1, D1 (429), F1 |
   | 2 | 120 s | 119 423 / 119 845 ms | C2, D2 (429 then 500), F2 |
   | 3 | 240 s | 239 755 / 240 238 ms | C3, E (transport), I manual |
   | 4 | 480 s | 480 054 ms | F4 |
   | 5 | 960 s | 959 445 ms | F5 |
   | 6 | **1800 s (cap)** | 1 799 843 ms | F6 |

   C4 = the `ok` after `500 500 500` → count 0 and the delay back to 60 s with
   `UREQ` delta exactly 4. D proves a 429 counts like a 500 *and* that the
   streak is consecutive (429 then 500 → 2). E proves a transport failure counts
   (streak 3 → 4×) with **zero** fixture requests for that attempt.
4. **Real timer tick (H):** with the source armed at 60 s the harness waited for
   an actual fire → exactly one new fixture GET, fetchCount +1, state still
   `ok`, re-armed at 60 s with a **fresh** source id and a ready delta of
   59 400 ms. So the one-shot + re-arm path is proven live, not only by seam
   calls.
5. **Offline grace (E + I):** with the cached model and the endpoint
   unreachable, the popup renders `Network error` / `Showing last data` with
   fills/suffixes **byte-identical** to the ok render (`["width: 1em", "width:
   2em", "width: 3em"]` / `["10% used", "20% used", "30% used"]`), the icon back
   to `system-status-icon`, `itemCount` 6 (two status rows + three bars +
   Preferences). Opening the popup during backoff is harmless: `menuOpen=true`,
   **no fetch** (60 s throttle, `UREQ` delta 0), the armed source and the
   counter unchanged. Resetting the throttle clock through `_lastFetchAt`
   (harness-only state poke) and reopening proves a **manual refresh is allowed
   during backoff**: exactly one attempt goes out, it fails (transport), the
   streak grows to 3 and the armed delay to 240 s — still no crash, menu open,
   offline row intact.
6. **Toggle isolation (G):** with a 30-minute backoff armed (streak 6) and an ok
   render restored through the render seam, `show-consumption false` → suffixes
   `90% left/80% left/70% left` with `UREQ` delta **0**, `fetchCount` unchanged,
   `timerId` unchanged, `consecutiveFailures/nextPollDelayMs` still `6/1800000`;
   back to `true` → `10% used/20% used/30% used` with the same assertions. The
   presentation path never touches the backoff.
7. **Teardown ×5 with a grown backoff armed** (2 consecutive 500s per lifetime →
   120 s armed): every post-disable snapshot has `indicatorPresent=false`,
   `timerId` and all eight handler ids `null`, `tooltipTimeoutId` null, tooltip
   destroyed, `client/cancellable/settings/indicator/tokenManager/tokenStore=null`,
   `actorSweep=[]`, counters `0/0`; `find_source_by_id(savedId)` → **GONE**
   each iteration; `GetExtensionErrors` → `(@as [],)` each iteration;
   `TORTURE-FAIL-DELTA=0`, **`JS ERROR` count 0**.
8. Regression: `usage` (93), `keys` (65), `oauth` (67), `oauth-manager` (121),
   `signin` (97), `prefs-account` (105) → `ALL PASS` (6/6); `./scripts/pack.sh`
   → `OK: zip audit passed` (all five `lib/*.js` + `extension.js`, nothing from
   `tests/`); redaction-safe scan `LEAKCOUNT patterns=4 hits=0`; the dummy key
   literal appears 0× in `shell.log`, 0× in `fixture.log` and 0× in the journal;
   real `enabled-extensions` **UNCHANGED**; real extension keys untouched
   (`''`/`''`/`int64 0`, `api-key ''`, `key-auto-detect true`,
   `polling-interval 300`, `show-consumption true`).
9. **S8 cross-check:** the sprint-004 S8 harness was re-run unchanged against
   this code (`/tmp/opencode/m4-s9/s8-crossrun.log`) → **177 PASS / 0 FAIL**,
   `TORTURE-FAIL-DELTA=0`, JS ERROR 0, `TREQ=11 / UREQ=21 / RREQ=0` (loopback),
   0 `opencode.ai` strings. The 401→forced-refresh→one-retry path is intact and
   the new counter calls did not disturb its traffic or row strings.

**Notes for the following tasks / planner**

1. **Table wording for the docs:** with the plan's formula the *first* failure
   keeps the base interval and the 2^n growth starts at the second one. With the
   default 5-minute interval the 30-minute cap is already reached at **4**
   consecutive failures (8 × 5 min = 40 min), with the 60 s floor at **6**.
   If the user-facing description ever says "doubles from the first failure",
   that would be a behaviour change; the shipped table is the plan's.
2. **Terminal states reset the counter (flagged).** The plan note 1 says
   "`failCount` = consecutive non-`ok` fetches"; growth is applied only to
   transport failures and 429/5xx, and 401/403/bad-payload/no-key reset it to 0.
   Rationale: those need a user action, and polling faster or slower neither
   helps; the rows already carry the remedy. If the planner wants the literal
   "every non-ok counts" rule, it is a one-line change plus a test-row change —
   no data-shape impact.
3. **Manual (popup-open) failures also reshape the armed delay.** Because the
   counter and the armed source are kept in step, a manual failure during
   backoff grows the next delay immediately (measured: streak 3 → 240 s). The
   alternative (only poll ticks re-arm) leaves a stale armed delay; flagged as a
   deliberate choice, easily reversed if the planner prefers strict separation.
4. **Instrument for "the armed delay":** use
   `find_source_by_id(st._timerId).get_ready_time()` (monotonic µs, verified on
   GLib 2.78) rather than the wall-clock `_nextPollAtMs` mirror; the harness
   does both. `timeout_add_seconds` is coalesced — deltas measured 59.4–60.3 s
   for a 60 s arm, so any assertion needs ±2 s tolerance (S12 torture can reuse
   the helper).
5. **For S11 line 9 (offline live check):** the visible recovery path is a
   popup open (throttled 60 s) or the next tick, which can be up to 30 minutes
   after a long outage. An "next try in …" hint remains the sprint risk-6
   strings decision — not added.
6. **For S12's torture:** `disable()` proves a clean sweep with a grown backoff
   armed (this task), so the consolidated 5× run can reuse the `s9-tort-*`
   assertions verbatim; the poll source is the only long-lived timer besides the
   tooltip one-shot, and both are removed.
7. **CHANGELOG** still has no M4 entries (S9 is user-visible: recovery after an
   outage is now spaced out) — planner/S12 item, not in the coder's write set.
8. **One extra harness observation, no product impact:** the S2 note-4 rule
   (the display toggle does nothing while an error row is shown) means the
   toggle-during-backoff proof needs an ok state; the harness restores one
   through the render seam (`i._renderUsage(i._lastModel)`) *without* clearing
   the counter — which also documents that seam renders do not touch the
   backoff. S11 can fold that into the manual matrix if useful.
9. Harness evidence (`/tmp/opencode/m4-s9/`): `run-final2.log` (outer, 218 PASS),
   `s9-output.log` (inner), `s9-results.txt`, `s9-wiring.txt`,
   `s9-inventory.txt`, `s9-logging.txt`, `s9-leakcheck.log`, `pack.log`,
   `reg-*.out`, `s9-00-initial.json` … `s9-15-i-recover.json`,
   `s9-14b-i-manual.json`, `s9-tort-{1..5}-{en,dis}.json`,
   `s9-tort-{1..5}-timer.raw`, `s9-errors-{1..5}.txt`, `fixture.log`,
   `shell.log`, `s8-crossrun.log`, `real-enabled-{before,after}.txt`. Scripts
   stay in `/tmp` (never in `scripts/`).

**Blockers:** none.

### S10 — GNOME 45–51 compat pass + Wayland/X11 audit (2026-12-11)

**Status: done — one real 45–49 breakage found and fixed (the audit's only code
change).** Files touched: `extension/extension.js` (one call site + its comment)
and this file. No schema / prefs / `lib/` / tests / CSS change. Zero live
`opencode.ai` traffic (the harness used the loopback fixture only, `UREQ=8`,
`grep -c 'opencode\.ai' shell.log` = 0). No re-login was spent: the change lives
in `extension.js` (ESM cache), so the real session still runs the pre-M4 JS —
S11's mandatory re-login covers it; the harness's five enable/disable cycles
prove the new file loads in a fresh shell process.

**Environment (measured, 2026-12-11):** GNOME Shell **51.2** (the sprint text
says 51.1 — minor drift), gjs **1.90.2**, GLib **2.90.2**, real session
`XDG_SESSION_TYPE=wayland` (Solus). Evidence base for the table:

- shell JS extracted from the installed build
  (`gresource extract /usr/lib64/gnome-shell/libshell-51.so …`, 163 files) —
  cited as **`51.2`** with `file:line`;
- upstream tags **45.0**/48.0/49.0/50.0 of `js/ui/{popupMenu,panelMenu,panel,
  layout,environment,screenshot,overviewControls,shellEntry,brightness,
  bluetooth}.js` and `js/{extensions/extension,extensions/sharedInternals,
  misc/animationUtils}.js` (github.com/GNOME/gnome-shell mirror) — cited as
  `45.0` etc.;
- gjs `modules/core/overrides/GLib.js` + `Gio.js` at tags 1.76.2 … 1.90.0 and
  `NEWS`; libadwaita `NEWS`; GLib GIR/typelib; Clutter-51.gir; MDN BCD.

## The one finding: `GLib.timeout_add_once` does not exist on GNOME 45–49

S4's tooltip delay used `GLib.timeout_add_once`. The C function
`g_timeout_add_once()` exists since GLib 2.74 but is `introspectable="0"` in the
GIR, and **gjs only exposed it in gjs 1.88**: gjs 1.88.0 `NEWS` — *"GLib
.idle_add_once(), GLib.timeout_add_once(), and GLib.timeout_add_seconds_once()
are now introspectable"*; `modules/core/overrides/GLib.js` contains the
override from tag 1.88.0 only (absent in 1.76.2, 1.78.0, 1.80.0, 1.82.0, 1.84.0,
1.86.0), and the GLib 2.90 typelib on this machine has no such symbol
(`strings /usr/lib64/girepository-1.0/GLib-2.0.typelib | grep -c timeout_add_once`
= 0). On GNOME 45–49 the hover handler would have thrown
`TypeError: GLib.timeout_add_once is not a function` (tooltip dead, JS ERROR in
the journal). **S4 note 2 ("the tooltip adds no >45 API") was wrong**: the 2.74
annotation is the GLib floor, not the gjs floor. Research §2's
"50 | `GLib.timeout_add_once()`" row was right — it describes gjs
introspection, not GLib availability.

Fix — one call site, one file, behaviour identical (same source id for
`source_remove`, still one-shot, still observable via `find_source_by_id`):

```diff
-        this._tooltipTimeoutId = GLib.timeout_add_once(
+        this._tooltipTimeoutId = GLib.timeout_add(
             GLib.PRIORITY_DEFAULT, this._tooltipDelayMs, () => {
                 this._tooltipTimeoutId = null;
                 this._showTooltip();
+                return GLib.SOURCE_REMOVE;
             });
```

Simulated 45–49 proof (the running gjs with the 1.88 override removed):

```
with override: function
after delete: undefined
old code path -> TypeError: GLib.timeout_add_once is not a function
timeout_add still: function
```

`timeout_add` + `SOURCE_REMOVE` is exactly what GNOME Shell 45's own `Tooltip`
does (`45.0 js/ui/screenshot.js:75`). **No other code change was needed** (see
the table: every other API is 45–51-safe, not-used, or guarded).

## Audit table (one row per API family)

Legend: **45–51** = valid on every supported shell as used here; **45–51\*** =
valid with a capability check; **not-used** = the 48/49/51 change cannot reach
us (no call site); **fixed** = was broken, now replaced.

| # | API family (as used) | Where | Verdict | Evidence |
|---|---|---|---|---|
| 1 | ESM: `gi://Clutter/Gio/GLib/St`, `resource:///org/gnome/shell/ui/{main,panelMenu,popupMenu}.js`, default-export class extends `Extension`, `this.getSettings()`, `this.openPreferences()` | `extension.js` | **45–51** | research §1; `45.0 js/extensions/sharedInternals.js:91` `getSettings`, `45.0 js/extensions/extension.js:26` `openPreferences`; 51.2 identical |
| 2 | `this.getLogger()` | `extension.js:140,336` | **45–51\*** guarded by `this.getLogger ? … : console` | 45.0 `sharedInternals.js` has no `getLogger`; 48.0:117 has it; `console` exists since gjs 1.69.2 (`NEWS`) |
| 3 | `new PanelMenu.Button(0.0, name, false)`, `Main.panel.addToStatusArea(uuid, ind)`, `ind.add_child(icon)` | `extension.js:196-201,270` | **45–51** | `_init(menuAlignment, nameText, dontCreateMenu)` identical at 45.0:100 / 48.0:96 / 49.0:96 / 50.0:96 / 51.2:96; `addToStatusArea(role, indicator, position, box)` at 45.0:935 / 48.0:937 / 49.0:726 / 50.0:712 / 51.2:730; `Main.panel` export 45.0:60 / 51.2:60 |
| 4 | `new PopupMenu.PopupBaseMenuItem({reactive: false})` + `add_child` + `.visible` + `add_style_class_name` | `extension.js:219,932,944` | **45–51** | params parsed at 45.0 `popupMenu.js:80-87` (`reactive/activate/hover/style_class/can_focus`), same set on 51.2; the ornament icon is the first child in **both** (45.0:98, 51.2:112) and nothing indexes children by position (S6 recorded the child list) |
| 5 | `menu.addMenuItem(item[, position])`, `menu.addAction(title, cb)`, `menu.isOpen`, `menu.connect('open-state-changed')` | `extension.js:259,268,319,512` | **45–51** | `addMenuItem(menuItem, position)` with the same index branch at 45.0:718 and 51.2:860; `addAction(title, callback, icon)` 45.0 / 51.2:695; `isOpen` field and the signal emitted in both |
| 6 | `menu.open()` / `menu.close()` | — | **not-used** (0 call sites) | 45.0 `open(animate)`/`close(animate)` vs 51.2 `open(params={})`/`close(_params)`; the 51 params-object change cannot reach us, and the no-arg close is portable anyway (research §2) |
| 7 | `St.Bin` + `x_expand/y_expand/x_align/y_align` + `set_child` + `Clutter.ActorAlign.{START,CENTER,FILL}` | `extension.js:235-251` | **45–51** | `x_align/y_align: Clutter.ActorAlign.*` and `new St.Bin` used throughout 45.0 `popupMenu.js`; `Clutter-51.gir` ActorAlign members `fill/start/center`; same on 51.2 |
| 8 | St `vertical:` vs `orientation:` | — | **not-used** (no `St.BoxLayout` constructed) | 45.0 uses `vertical: true` (`popupMenu.js:507`), 51.2 uses `orientation: Clutter.Orientation.VERTICAL` (`popupMenu.js:632`) — shell-internal only |
| 9 | `St.Label` + `clutter_text.line_wrap = true` + CSS `max-width` + `x_align: START` | `extension.js:946-954` | **45–51** | `this.clutter_text.line_wrap = true` in 45.0 `shellEntry.js:177` and 51.2 `shellEntry.js:175`; `line_wrap: true` ctor form in 45.0 `bluetooth.js`; `max-width` is stock stylesheet CSS (S5 measured it) |
| 10 | `St.Icon({icon_name, style_class})`, `set_style_class_name` | `extension.js:197-200,874` | **45–51** | `St.Icon` with both props in 45.0 `popupMenu.js` (`arrowIcon`, ornament) and 51.2 |
| 11 | `St.Settings.get().enable_animations` | `extension.js:496` | **45–51** | 45.0 `misc/animationUtils.js:81`, `ui/overviewControls.js:436`; 51.2 `animationUtils.js:88`, `overviewControls.js:435` |
| 12 | `Clutter.Actor.prototype.ease` (shell-provided), `remove_all_transitions()`, `Clutter.AnimationMode.EASE_OUT_QUAD` | `extension.js:568-598` | **45–51** | `environment.js` installs the prototype method at 45.0:296 and 51.2:351; shell uses it (45.0 `screenshot.js:91`); `clutter_actor_remove_all_transitions` is a Clutter C method (`Clutter-51.gir:6539`) |
| 13 | `get_transformed_extents()` (Graphene.Rect), `get_preferred_width/height`, `set_position`, `Main.layoutManager.primaryMonitor` clamp | `extension.js:608-628` | **45–51** | identical pattern in 45.0 `screenshot.js:79-95`; `primaryMonitor` in `layout.js` 45.0:206/412 and 51.2:202 |
| 14 | `notify::hover` / `actor.hover` | `extension.js:294-296` | **45–51** | shell's own Tooltip: 45.0 `screenshot.js:63`, 51.2 `screenshot.js:82`; also `pageIndicators.js`, `dash.js` on 51.2 |
| 15 | `Main.layoutManager.uiGroup` | `extension.js:280` | **45–51** | `layout.js: this.uiGroup = new UiActor(...)` 45.0:223, 51.2:218; `main.js` re-export in both |
| 16 | `GLib.timeout_add(priority, ms, cb)`, `timeout_add_seconds(priority, s, cb)`, `source_remove`, `SOURCE_REMOVE`, `PRIORITY_DEFAULT` | `extension.js:453,474,519,529`; `lib/client.js:148-161`; `lib/signin.js:383-390` | **45–51** | 45.0 `main.js:980` `timeout_add_seconds(GLib.PRIORITY_DEFAULT, …)` and `screenshot.js:75` `timeout_add(GLib.PRIORITY_DEFAULT, 300, …)`; 51.2 `extensionSystem.js:81`, `endSessionDialog.js:546`, … |
| 17 | `GLib.timeout_add_once` | was `extension.js:515` | **fixed** (was GNOME 50+/gjs 1.88+) | gjs 1.88.0 `NEWS` ("now introspectable"); absent from `overrides/GLib.js` in 1.76.2/1.78.0/1.80.0/1.82.0/1.84.0/1.86.0; GLib typelib has no symbol (GIR `introspectable="0"`, `version="2.74"`); simulated removal → `TypeError` |
| 18 | `Gio._promisify(Soup.Session.prototype, 'send_and_read_async', 'send_and_read_finish')` | `lib/client.js:16` | **45–51** | gjs `NEWS` 1.53.92; present in gjs 1.76.2 `overrides/Gio.js:427` |
| 19 | Soup 3: `gi://Soup?version=3.0`, `Soup.Session({timeout})`, `Message.new`, `request_headers.append`, `set_request_body_from_bytes`, `send_and_read_async/finish`, `status_code`, `abort()` | `lib/client.js` | **45–51** | research §4 (shell runs Soup 3 since GNOME 43); runtime on 51.2: Soup 3.8; the **unpinned** `gi://Soup` warns "2 versions available", so the pin is required and correct |
| 20 | `Gio.Cancellable` (`cancel/is_cancelled/connect`), `Gio.IOErrorEnum.CANCELLED`, `e.matches(...)` | `lib/client.js`, `lib/signin.js`, `extension.js` | **45–51** | GLib 2.22/2.32-era Gio API; used by shell 45 and 51 |
| 21 | `GLib.get_user_data_dir`, `get_user_state_dir` (2.72), `file_get_contents`, `GLib.Bytes` | `extension.js:91,696-697`; `lib/client.js:130` | **45–51** | GLib GIR `version="2.72"`; GNOME 45 shipped GLib 2.78.0 (2023-09-08) |
| 22 | `TextEncoder` / `TextDecoder` | `extension.js:92`; `lib/client.js:130,158` | **45–51** | gjs `NEWS` 1.69.2 ("now available") |
| 23 | `Intl.DateTimeFormat(undefined, {dateStyle, timeStyle})` | `extension.js:550-553` | **45–51** | MDN BCD `Intl/DateTimeFormat.json` → `options_dateStyle_parameter.firefox = 79`; gjs 1.76 uses `mozjs-102` (`meson.build:131`) |
| 24 | GSettings: `getSettings()`, `settings_schema.has_key`, typed get/set, `bind`, `changed::*` | `extension.js`, `prefs.js`, `lib/oauth.js` | **45–51** | Gio.Settings (`has_key` since GLib 2.40); same calls in shell 45/51 |
| 25 | Prefs: `ExtensionPreferences.fillPreferencesWindow`; `Adw.PreferencesPage/PreferencesGroup/ActionRow/SwitchRow/SpinRow/PasswordEntryRow`; `Gtk.Button/Adjustment/Align`, `add_css_class`, `window.add(page)`, `close-request` | `prefs.js` | **45–51** | libadwaita `NEWS`: `AdwPasswordEntryRow` in **1.2.0**, `AdwSpinRow` in **1.4.0**; GNOME 45 ships libadwaita 1.4 (`Adw.ButtonRow` = 1.6 deliberately avoided, `prefs.js:43`); GTK4 stable |
| 26 | `Gio.AppInfo.launch_default_for_uri` (prefs process only) | `lib/signin.js:377` | **45–51** | Gio API since GLib 2.0; the 2.80 GioUnix split does not move `AppInfo` |
| 27 | async `disable()` | — | **not-used** (must stay synchronous on 51) | comment-aware grep prints nothing (`SYNC-DISABLE-OK`) |
| 28 | `Config.PACKAGE_VERSION` gates | — | **0 shipped** | `grep -rn "Config\.\|PACKAGE_VERSION"` → `NO-CONFIG`; the one >45 API was made portable instead of gated, so there is no ≥48 branch to self-check |

**Verdict:** 27 rows 45–51 / guarded / not-used, 1 row fixed (row 17). **Zero
version gates needed, and none added** (no dead code): the only real gap was
replaced by the portable `timeout_add` + `SOURCE_REMOVE`, which is also what
the shell itself does on 45.

## Grep results (exact output)

```
$ grep -nE "alpha\(@theme|-st-accent-color|st-(transparentize|mix|darken)\(" \
    extension/stylesheet.css extension/extension.js extension/lib/*.js
extension/stylesheet.css:11: * GNOME Shell 45–51 (see sprint-001 S5 feedback: alpha(@theme_*, …) breaks on
extension/stylesheet.css:31: * alpha(@theme_*, …) fails to parse on GNOME 51). */
# comment-aware form (S3 note 4's rule) -> no output
$ … | grep -vE '^[^:]+:[0-9]+:[[:space:]]*(/\*|\*)'
LITERALS-ONLY-OK

$ grep -nE "vertical[[:space:]]*:|Meta\.Rectangle|global\.display\." extension/extension.js extension/lib/*.js
PORTABLE-OK                      (no output)

$ grep -nE "makeProxyWrapper|PopupAnimation|St\.ButtonMask|ClickAction|BoxPointer" extension/*.js extension/lib/*.js
                                 (no output)

$ grep -nE "menu\.(open|close|toggle)\(" extension/extension.js extension/lib/*.js
NO-MENU-CALLS

$ grep -nE "Config\.|PACKAGE_VERSION" extension/*.js extension/lib/*.js
NO-CONFIG

$ grep -nE "^import (Gtk|Adw)|gi://(Gtk|Adw)" extension/extension.js extension/lib/*.js
NO-GTK-ADW-IN-SHELL

$ grep -nE "gi://(St|Clutter|Shell|Meta)|/ui/(main|panel|popupMenu)" extension/prefs.js
NO-SHELL-IN-PREFS

$ grep -n 'shell-version' extension/metadata.json
5:  "shell-version": ["45", "46", "47", "48", "49", "50", "51"],

$ grep -rnE "Meta\.|X11|is_wayland|Clutter\.Backend|get_x11|wayland" extension/*.js extension/lib/*.js
NO-PROTOCOL-API                  (no output)

$ grep -nE 'async[[:space:]]+disable' extension/extension.js | grep -vE '^[0-9]+:[[:space:]]*//'
                                 (no output) -> SYNC-DISABLE-OK
```

The only deprecated-name matches in the whole extension tree are the two guarded
`getLogger` lines:

```
extension/extension.js:140:        const log = this.getLogger ? this.getLogger() : console;
extension/extension.js:336:        const log = this.getLogger ? this.getLogger() : console;
```

**CSS parse-safety:** every colour in `stylesheet.css` (non-comment lines) is a
pinned literal — `rgba(128,128,128,0.25)`, `#3584e4` ×2, `#c01c28` ×4,
`#c88800` ×2, `rgba(0,0,0,0.8)`, `#ffffff`, `rgba(128,128,128,1)`. No
`alpha(@theme_…)`, no `-st-accent-color`, no `st-*()` outside the two comments.
(The S5-C `-st-accent-color` upgrade stays closed as won't-fix per decision 4.)

## Wayland / X11 record — and GNOME 45–47

- **Wayland:** the real session here is Wayland (`XDG_SESSION_TYPE=wayland`),
  and the 51.2 live pass in this task ran headless-Wayland
  (`--headless --no-x11 --wayland --virtual-monitor 1920x1080`). The code
  touches no display-protocol API: no `Meta.*`, no `global.display`, no
  backend/`is_wayland`/X11 call (`NO-PROTOCOL-API`); the only display-adjacent
  APIs are `Main.layoutManager.uiGroup`/`primaryMonitor` and Clutter actors,
  which are backend-agnostic.
- **X11:** **audit-verified only, live-unverified.** GNOME 50 removed X11
  sessions (research §2/§6), so a GNOME 51.2 machine has no X11 session to run;
  the audit found nothing protocol-specific to break.
- **GNOME 45–47:** also **audit-verified only, live-unverified** on this machine
  (the upstream 45.0 sources plus the version floors in the table are the
  evidence). With row 17 fixed there is no known unguarded >45 API left.
- **51 is live-verified** (this task's harness, plus the S2–S9 harnesses);
  **46, 48, 49, 50** are covered by the adjacent-tag source comparisons in the
  table (48.0/49.0/50.0 checked for the constructor/signature rows) and by the
  fact that no API involved changed in its call form.
- **Version gates:** none shipped and none needed — see row 28.

## Verification

```
node --check extension/extension.js prefs.js lib/*.js   -> OK (7 files)
glib-compile-schemas --strict extension/schemas/       -> SCHEMA-OK
gjs -m tests/{usage,keys,oauth,oauth-manager,signin,prefs-account}-test.js
                                                       -> ALL PASS (6/6)
./scripts/pack.sh                                      -> OK: zip audit passed
   (5 required entries present, nothing unexpected); the packed extension.js
   md5 equals the working tree's (4b1aef9b56d6e1fc11bea020c8993d74), so the
   fixed file ships; the single textual "timeout_add_once" in the zip is the
   explanatory comment, not a call.
```

Harness smoke on 51.2 (fresh headless shell process, A9 wrapper: isolated
`DCONF_PROFILE` set outside `dbus-run-session`, real
`enabled-extensions` + extension keys + `enable-animations` snapshotted and
restored): `/tmp/opencode/m4-s10/run.log` — **118 PASS / 0 FAIL**,
`HARNESS-FAILS=0`, `TORTURE-FAIL-DELTA=0`, `JS ERROR count 0`, `UREQ=8`
(loopback only), 0 `opencode.ai` strings, real dconf **UNCHANGED**,
`pack.sh` green inside the run. The run is the S4 tooltip harness copied to
`m4-s10` with its static wiring grep updated (`timeout_add_once` →
`timeout_add|SOURCE_REMOVE`); the tooltip-specific assertions all pass against
the fixed code:

```
PASS B2 hover schedules the 300 ms one-shot (2668)
PASS B2 tooltip still hidden before the delay (false)
PASS B2 tooltip visible after the delay (true)
PASS B2 one-shot consumed (no pending source) (null)
PASS B2 text prefix is the pinned decision-5 string (true)
PASS B2 absolute suffix equals Eval-side Intl output (true)
  tooltip-text: Tightest limit — Weekly: 95% used · resets in 21d 4h · Jan 1, 2027, 5:00 AM
PASS C menu-open hides the tooltip (false) / PASS C tooltip shown again (true)
PASS D error tooltip text is 'Network error' (Network error)
PASS E gate on: fade starts transparent (0) / gate off: opacity 255 immediately (255)
PASS iter 1..5 pending tooltip one-shot armed (…) / pending tooltip source gone (find_source_by_id)
PASS iter 1..5 GetExtensionErrors empty
```

**Live-traffic ledger: 0 live operations** (all S1–S10 traffic stays on the
fixture; the real session's own 5-min poll is product traffic and was not
touched). Tests: `client-live-test.js` deliberately not run (live suite;
zero-traffic rule).

## Notes for the following tasks / planner

1. **Research correction to fold in (research §2 and S4 note 2):**
   `GLib.timeout_add_once` is a **gjs 1.88+ (GNOME 50+) API**, because
   `g_timeout_add_once()` (GLib 2.74) is non-introspectable and gjs only gained
   the override in 1.88. The research row "50 | `GLib.timeout_add_once()`" is
   about gjs introspection, not the GLib version. A future task must not
   re-introduce it on the "GLib 2.78 ≥ 2.74" argument. (Research/planning docs
   are planner-owned; S4's entry is left as the historical record and corrected
   here.)
2. **Version drift (cosmetic, not fixed):** the sprint text says GNOME 51.1;
   this machine is 51.2 / gjs 1.90.2 / GLib 2.90.2. `scripts/pack.sh`'s warning
   text still hardcodes "gnome-extensions 51.1" — left untouched (outside S10's
   scope).
3. **X11 and GNOME 45–47 stay audit-verified / live-unverified** (sprint risk 1
   stands). A user report from those environments is the only missing evidence.
4. **Acceptance criterion 2 is satisfied via "zero gates needed"**: no
   `Config.PACKAGE_VERSION` exists in the tree (`NO-CONFIG`), so there is no
   ≥48 branch to self-check.
5. **The harness copy is evidence only** (`/tmp/opencode/m4-s10/`): nothing was
   added to `scripts/` or `tests/`, and the fix needed no test change (the
   suites cover the pure modules; the tooltip timing is harness-proven).
6. **For S11:** only the internal one-shot changed; the manual hover and
   Settings → Accessibility → Reduce Animation lines are unchanged. The real
   session still needs the mandatory re-login (ESM cache) — no reload was spent
   here.
7. **Evidence:** `/tmp/opencode/m4-s10/` (`run.log`, `s10-greps.log` inside
   `/tmp/opencode/s10-audit/`, `s4-*` snapshots/torture files, `shell.log`,
   `pack.log`, `pack-s10.log`) and `/tmp/opencode/s10-audit/` (upstream 45.0/
   48.0/49.0/50.0 JS, the 51.2 gresource extraction, gjs NEWS/override checks,
   BCD JSON). Scripts stay in `/tmp` (never in `scripts/`).

### S11 — Manual test matrix + waiting-row capture + LG teardown (2026-12-11, IN PROGRESS — phase 2 + line 9 done; line 4 fixed, see the addendum)

**Status: in progress.** The re-login happened (session start 2026-12-11 ~12:23,
`XDG_SESSION_TYPE=wayland`, GNOME Shell 51.2, extension `ACTIVE`, dev symlink
intact), so the real session runs the full M4 JS — proven by the live evidence
below (consumption suffixes, amber threshold fills and the tooltip actor all
behave as sprint-004 shipped, not as v0.3.0).

Phase 1 captured everything that needs **no human hands and no Looking Glass**.
Phase 2 needs two things from the human that cannot be scripted from outside:
**unsafe mode once** (LG/Eval) and **click-level actions** (Sign-in button,
airplane mode, hover). `org.gnome.Shell.Eval` currently returns `(false, '')`,
so every LG-driven matrix line is still pending. Actions are listed at the end.

**No repo files were touched** (the matrix touched only settings, all restored;
`extension/` unchanged). Screenshot mechanism: `grim` cannot work on this
compositor ("screen capture protocol" unsupported) and
`org.gnome.Shell.Screenshot` D-Bus is `AccessDenied` by design on 51 (ScreenshotService
restricts callers to the media-keys daemon and the portal impl — verified in the
extracted `js/ui/screenshot.js`). Evidence therefore uses the
**XDG portal** (`org.freedesktop.portal.Screenshot`, non-interactive, silent),
which is the sanctioned path and works without unsafe mode.

#### Matrix status (phase 1)

| # | Line | Status | Evidence in `/tmp/opencode/m4-s11/` |
|---|---|---|---|
| 1 | Real data, consumption default, live switch | **PASS** | `s11-011-popup-live.png` (`0% used` / `51% used` / `75% used`), `s11-012`→`s11-013` (OFF: `100% left / 49% left / 25% left`, ON: back), prefs switch following live `s11-014-prefs-*` / `s11-015-prefs-*`; journal silent during both toggles (0 new lines) |
| 2 | Threshold colours | **PARTIAL** — base blue + amber live; red and rate-limited need LG | `s11-011-popup-live-crop.png` (weekly blue `#3584e4`, monthly amber `#c88800`); red/rate-limited pending phase 2 |
| 3 | Icon + tooltip | **PARTIAL** — amber icon live, error tooltip live; red icon / OK tooltip / reduce-animation pending | icon class colour measured exactly `(200,136,0)` = `#c88800` (`crop-icon-hover.png`); error-state tooltip captured live: `Key expired or invalid` (`s11-022-recover-try1-crop.png`) |
| 4 | Status row reflow | **PASS** — fixed after phase 2: hint wraps to 2 line boxes (216 × 34 px), popup width delta 0 px; real-session + fresh-process A/B | `s11-021-401-live-crop.png` (original ellipsized state), `line4-fix/s11-l4-fixed-long-hint-crop.png` (real session, wrapped), `line4-fix/real-session-summary.txt`, `line4-fix/measure.log` + `seam-assert.log` — numbers in the addendum |
| 5 | Thinner bars | **PASS** | live fills measured **7 px** tall (`s11-015-…`, pixel rows 88–94 blue, 123–129 amber); S6's measured pair `s6-popup-thin.png` vs `s6-popup-reconstructed-v030.png` (17 px) |
| 6 | Six states | **PARTIAL** — ok, expired key, no key live; rate-limited, entitlement, network error pending | ok: `s11-011`; expired key (live 401): `s11-021-401-live-crop.png`; no key (`api-key=''` + `key-auto-detect=false`): `s11-024-no-key-state-crop.png`; restore: `s11-025` |
| 7 | Waiting-row capture | **PENDING** — needs the human's Sign-in click | prefs window open and idle: `s11-010-prefs-idle.png` (`Not signed in`, button `Sign in with OpenCode…`) |
| 8 | Self-write filter live check | **PENDING** — depends on line 7 | — |
| 9 | Offline | **PASS** | real outage observed 13:40:30 → 13:43:50: `offline/s11-080-offline-popup.png` (+`-crop.png`) = `Network error` / `Showing last data` with the cached bars unchanged; backoff growth in `offline/s11-081-backoff-growth.log` (`failures 1→2`, `nextDelayMs 300000→600000`); recovery `offline/s11-082-recovered{.png,-crop.png}` (`ok`/`auth-json`, row gone, icon amber). States in `offline/s11-08{0,1,2}-state.txt`; timeline `offline/watch.log` |
| 10 | LG teardown | **PARTIAL** — CLI half done, LG actor half pending | `teardown/panel-after-disable-crop.png` (icon gone), `teardown/panel-after-enable-crop.png` (icon back), `teardown/errors-{before,after-disable,after-enable}.txt` = `(@as [],)` each; journal shows only the enable/disable lifecycle pair |
| 11 | Wayland session / X11 record | **PASS (recorded)** | this session: `XDG_SESSION_TYPE=wayland`, shell 51.2, `DISPLAY=:0`; X11: **audit-only** (S10; X11 sessions removed in 50) |

Ticked in the list above: 1, 5, 11. Unticked lines are enumerated with their
exact missing evidence in the table — none of them is a code or plan defect,
all are blocked on the phase-2 human actions below (the plan's own design: this
is the sprint's interactive task). *(Phase-1 snapshot: lines 2, 3, 4, 6–10 were
ticked in phase 2; line 4 needed the fix in the addendum at the end of this
section — the final tally there is 11/11.)*

#### Live-operation ledger (as of phase 1)

| Op | What | Time | Requests | Notes |
|---|---|---|---|---|
| 1/2 | Live 401: `api-key='dummy-invalid-key-m4'` while the popup was open, then restore `api-key=''` | 12:29:41 → 12:31:33 | 1 usage GET (401) + 1 restore GET (product-triggered) | row `Key expired or invalid` / `Create a new key in the OpenCode C…` captured; key literal is safe by construction and appears 0× in the journal |
| 2/2 | Device-flow start (waiting-row capture) | — | — | **not yet spent** — needs the human's click; the flow's bounded token poll counts as part of this op |

Other traffic in this window is product traffic, not scripted: the extension's
own 5-min poll, the popup-open refresh, and the re-enable after the teardown
check (each is the product reacting to a user action, no extra scripted
requests). No fixture, no `client-live-test.js`.

#### Settings / data state at end of phase 1

`show-consumption true`, `key-auto-detect true`, `polling-interval 300`,
`api-key ''`, `oauth-access-token ''`, `oauth-refresh-token ''`,
`oauth-expires-at int64 0` — byte-identical to the pre-task snapshot
(`s11-settings-before.txt`); the extension is enabled and showing live data
(`s11-030-live-ok-final.png`). The prefs window from line 7's setup is still
open.

#### Redaction sweep (phase 1)

`redact-sweep.sh` (in-memory, counts only): 6 credential patterns
(`Bearer …`, `sk-…`, `oc_…`, `gsk_…`, `"api_key": "…"`,
`oauth-*-token '…'`) over every `.log`/`.txt`/`.js`/`.sh` evidence file and
over the shell journal since 12:20 → **evidence_hits=0, journal_hits=0**;
`dummy-invalid-key-m4` appears in exactly one evidence file (the ledger, by
construction) and **0× in the journal** (`redaction-sweep-phase1.txt`).

#### Observations for the planner (no code changed in S11)

1. **Status-row hint ellipsized instead of wrapping for the live expired-key
   hint.** With the popup at its live width (~365 px) the hint label is capped
   at `18em` (S5's CSS) and renders `Create a new key in the OpenCode C…` —
   one line with a Pango ellipsis, not two lines. S5's harness measured the
   *longer* legacy hint wrapping to 2 line boxes, so the cap is honoured; the
   difference is the allocated row height in a bars-visible popup. It does meet
   S5's acceptance ("hint below the primary, ≤ 2 line boxes, popup not wider"),
   but a user reading "Create a new key in the OpenCode C…" loses the last word.
   **Not fixed here** (S11 touches no code): needs a decision — either accept
   the ellipsis or give the hint row a minimum height / `ellipsize: NONE`.
   Flagged for the sprint planner; the phase-2 LG render will measure
   `hint.get_transformed_size()`, `clutter_text.ellipsize` and the menu width to
   turn this into a numeric report. **→ Fixed in the "S11 line 4 — fixed"
   addendum at the end of this section.**
2. **Prefs polling subtitle is stale:** `Polling interval (seconds)` still says
   "Minimum 60 seconds (1 minute). Takes effect in a later milestone." — polling
   has been live since M2 and now also drives the S9 backoff. A one-line string
   fix, but `prefs.js` strings belong to a planned task, so it is reported, not
   changed.
3. **The portal is the only screenshot path that works without unsafe mode** on
   this compositor (grim unsupported, shell Screenshot D-Bus caller-restricted).
   Worth a research note for later interactive tasks: screenshots are possible
   pre-unsafe-mode, panel/menu interaction is not.
4. **The extension icon is `utilities-system-monitor-symbolic` rendered as the
   Adwaita pulse-in-a-rounded-square** at the left edge of the right panel
   cluster (immediately left of the "Updates Available" pill); its threshold
   colour reads exactly `#c88800` at 75 % monthly consumption. Useful anchor for
   the human's hover step.

#### S11 phase 2 — Looking Glass + human-in-the-loop evidence (2026-12-11, 12:45–13:00)

**Unsafe mode:** enabled by the human exactly as risk 11 prescribes
(`Alt+F2` → `lg` → `global.context.unsafe_mode = true`); verified from outside
with `gdbus … Eval '1+1'` → `(true, '2')`. Every render below ran inside the
**real** 51.2 Wayland session through
`Main.panel.statusArea['opencode-limits@malyshevio.github.io']._renderUsage(...)` /
`_renderError(...)` — the same seams S2–S9 harnesses use, but on the live
shell. After the seam work the genuine model was restored from a snapshot taken
before the first render (`_renderUsage(savedModel, savedSource)`), so the
panel ended on real data (`s11-030-live-ok-final.png`, `state ok / auth-json`);
the S5-note-4 caveat applies (a seam restore reports source `none`; the next
real poll restores the true source label — no extra request was spent on it).

**Line 2 — thresholds (LG output, verbatim):**

```
_renderUsage({rolling 65 ok, weekly 75 ok, monthly 95 ok})
  fills   ["width: 6.5em","width: 7.5em","width: 9.5em"]
  classes ["…bar-fill …status-ok",
           "…bar-fill …status-ok …bar-fill-warn",
           "…bar-fill …status-ok …bar-fill-crit"]
  suffixes ["65% used","75% used","95% used"]
  icon    "system-status-icon opencode-limits-icon-crit"
_renderUsage({rolling 10 ok, weekly 20 ok, monthly 5 rate-limited})
  fills   ["width: 1em","width: 2em","width: 0.5em"]
  classes [ok, ok, "…bar-fill …status-limited …bar-fill-crit"]
  icon    "system-status-icon opencode-limits-icon-crit"
```
Screenshots `s11-050-lg-thresholds-65-75-95{.png,-crop.png}` (blue/amber/red in
one popup), `s11-051-lg-rate-limited{.png,-crop.png}` (5 % monthly red).
Live colours sampled independently: monthly fill `(200,136,0)`; the crit render
paints the icon `(192,28,40)` (`s11-050-icon-crit.png`).

**Line 3 — icon + tooltip (real session):**

- Amber icon on live data: sampled `(200,136,0)` = `#c88800` at 75 % monthly —
  `crop-icon-hover.png`; red icon at the 95 % seam render —
  `s11-050-icon-crit.png`; red icon for `rate-limited` 5 % —
  `s11-051-icon-crit-ratelimited.png`.
- **Human hover captured.** The human hovered the panel icon; the extension's
  tooltip state was read immediately afterwards (pointer already moved away,
  `hover:false`): `tooltipVisible:false`, but `tooltipText` was already
  computed, i.e. the hover had shown it. Re-armed through the product's own
  hover seam for the screenshot:
  `s11-041-tooltip-ok-state.png` / `-crop.png`, verbatim text
  **`Tightest limit — Monthly: 75% used · resets in 2d 1h · Dec 13, 2026, 2:14 PM`**
  (pinned decision-5 form + `Intl` absolute time), opacity 255, position
  `[1709,32]` directly under the button (`buttonExtents 1898,0,57,26`).
  Error-state tooltip already captured live: `Key expired or invalid`
  (`s11-022-recover-try1-crop.png`).
- **Reduce animation** — the real key `org.gnome.desktop.interface
  enable-animations` was flipped (and restored to `true`, its prior value) and
  the show path probed synchronously:
  gate `true` → `opacityRightAfterShow 0`, `hasOpacityTransition true`;
  gate `false` → `opacityRightAfterShow 255`, `hasOpacityTransition false`;
  restored gate `true` → transition again. Screenshots
  `s11-057-tooltip-ok-anim-on.png`, `s11-058-tooltip-ok-anim-off.png`.

**Line 6 — six states.** Live: ok (`s11-011`), expired key via the live 401
(`s11-021-401-live-crop.png`), no key configured
(`s11-024-no-key-state-crop.png`). Seam (as the plan expects): rate-limited
(`s11-051`), entitlement `OpenCode Go subscription required`
(`s11-052-lg-entitlement-clean{.png,-crop.png}`, hint `''` so the hint row is
hidden, `itemCount 6`), network error `Network error` / `Showing last data`
with the cached bars kept byte-identical (`s11-056-lg-network-error{.png,-crop.png}`).

**Line 7 — waiting-row capture (live op 2/2), first live screenshot of it:**

`s11-040-waiting-row.png` (+ `-prefs.png`), captured at 12:47:46 while the flow
waited for browser approval: account row subtitle
**`Waiting for browser…`** and **`Approval code: VNPT-XCWW`**, the sign-in
button insensitive, browser page open. The window was then closed mid-flow
(cancel) — the close is the cancel, no approval ever happened.
After the cancel: `api-key ''`, `oauth-access-token ''`, `oauth-refresh-token
''`, `oauth-expires-at int64 0` (`teardown/line7-8-tokens-after-cancel.txt`), and
reopening prefs shows the row back at **`Not signed in`** with the button
enabled (`s11-060-prefs-account-row.png`). **No tokens were written.**

**Line 8 — self-write filter, observation after the cancel:** with the flow
cancelled and nothing written, the next popup open rendered the normal
`ok`/`auth-json` live data (no `auth-expired`, no `No API key configured`,
no ghost waiting state) — `state {kind:'ok', source:'auth-json'}` read from the
real indicator at 12:52 and again after the teardown cycle. The manager's own
wipe path itself (the case decision 8 names) is not re-triggered because no
write occurred; the external-sign-out variant would need a live 401 on a
session (beyond the 2-op ledger) and stays harness-proven by sprint-003 S7
phase E ("still `auth-expired` 2 s later"). **No code change.**

**Line 10 — Looking-Glass teardown (verbatim, `teardown/lg-teardown.log`):**

```
before disable  {indicatorPresent:true,  tooltipsInUiGroup:1, strayUiGroup:["opencode-limits-tooltip"]}
after disable   {indicatorPresent:false, tooltipsInUiGroup:0, strayUiGroup:[]}
                GetExtensionErrors -> (@as [],)
after enable    {indicatorPresent:true,  tooltipsInUiGroup:1, strayUiGroup:["opencode-limits-tooltip"]}
                GetExtensionErrors -> (@as [],)
```
Panel screenshots before/after disable (`teardown/panel-after-disable-crop.png`,
`teardown/panel-after-enable-crop.png` — the amber gauge icon disappears and
returns). Journal around the cycle contains only the two `[OpenCode Limits]
… disabled/enabled` lifecycle lines; **0 JS ERROR**.

**Line 4 — measured, and it does NOT fully pass: the hint ellipsizes instead
of wrapping.** LG read of the legacy-account render
(`_renderError('auth-expired','account-json')`), taken twice (before and after
the main run) with identical numbers:

```
primary "Key expired or invalid"            primaryPos [1933,44]
hint    "Legacy OpenCode login key expired — create a new key"
        hintPos [1933,66]        <- below the primary  OK
        hintSize [216,17]        <- ONE line box, not 2
        lineWrap true            ellipsize 3 (Pango.EllipsizeMode.END)
        natural width [1,216]    max-width 216 (CSS 18em)
        preferred height at width 216 = [17,34]   <- the text *would* need 34 (2 lines)
        menuWidth 359   rowW 345
short-hint render (`_renderError('none','none')`): menuWidth 359  <- equal, no widening
```

So two of the three criteria hold (hint below the primary; popup width 359 px
== the short-hint width, delta **0 px**) and the third does not: the label is
**ellipsized on one line** (`Legacy OpenCode login key expired …`) instead of
wrapping. Root cause, proven by a harness-only runtime probe (restored
immediately): with `ellipsize = NONE` the same label's *minimum* preferred
height at width 216 becomes 34 px (2 lines); with the shipped
`ellipsize = END` it stays 17 px, so the row allocates one line and Pango
ellipsizes the overflow. S5's harness saw 2 lines most plausibly because its
error-state popup was 233 px wide (row content narrower than the 216 px cap, so
the height request was made at a narrower width — consistent with the measured
`preferred height at width 216 = 34`); in the **real** popup — bars visible,
359 px — the row is wider than the cap and the height request is 17 px. Screenshots:
`s11-053-lg-long-hint{.png,-crop.png}`, `s11-053b-long-hint-final{-crop.png}`,
short-hint pair `s11-055-lg-short-hint-none{-crop.png}`, and the ellipsize-off
probe `s11-054-long-hint-ellipsize-off-crop.png` (clipped, not wrapped —
the row keeps 17 px, so this is not a one-property fix).

**Blocker filed for line 4 (no code touched in S11):** the hint row needs to
allocate the wrapped height — e.g. set `ellipsize: NONE` **and** give the hint
label/row a minimum height that follows the wrapped line count, or drop
`x_expand` so the label keeps its capped natural size and the row asks for the
height at the capped width. Until that is decided by the planner, the user sees
a truncated hint (`Create a new key in the OpenCode C…`,
`Legacy OpenCode login key expired …`) in every wide popup — cosmetic but
exactly the class of defect S5 was meant to remove.

**Journal note (recorded, not attributed):** during the human's sign-in window
(12:45:09–12:47:10, *before* any seam render) the shell logged one
"Over 50 separate fragment shaders" pair, eight
`clutter_actor_add_child: assertion 'child->priv->parent == NULL' failed`
lines and one "Error in size change accounting". The same "size change
accounting" line already appears at **12:18:44**, before the S11 re-login and
before any M4 interactive work, so this family is pre-existing on this machine;
none of the lines names the extension, all lifecycle lines are the extension's
own two, and `JS ERROR` count over the whole session is **0**. No seam render,
tooltip show/hide or teardown produced a new line (checked after each phase).

**Live-operation ledger — final: 2/2 used.**

| Op | What | Time | Result |
|---|---|---|---|
| 1/2 | live 401 with `api-key='dummy-invalid-key-m4'` → capture → restore `''` | 12:29:41 → 12:31:33 | `Key expired or invalid` + hint captured; 1 usage GET (401) + 1 product-triggered restore GET |
| 2/2 | device-flow start via the prefs button → waiting row → cancel | clicked before 12:47:46 (capture), window closed before 12:52 | waiting row captured; zero tokens written; bounded token poll = part of this op |

Everything else in this task was seam renders, settings edits, portal
screenshots and CLI enable/disable — **no further requests to `opencode.ai`**.

**Line 9 (offline) is the only matrix line still pending** — it needs the human
to cut the network (airplane mode / Wi-Fi off) while the popup is opened, and
is being run next; the ledger is unaffected by it.

#### S11 line 9 — offline + recovery (2026-12-11, 13:38–13:44)

Run after the previous S11 session was cancelled mid-task; the watcher was
rebuilt (the old one died with that session) and driven **only** by the
extension's own state — no connectivity probes, no seam renders. The only
network traffic was the product's popup-open refresh and its normal poll.

**Timeline (`offline/watch.log`, verbatim states in `offline/s11-08?-state.txt`):**

| Time | Event | State read from the live indicator |
|---|---|---|
| 13:38:36 | watcher start, online | `kind=ok src=auth-json failures=0 nextDelayMs=300000 fetchCount=12` |
| 13:39:14 | popup-open refresh (200) | `ok`, bars `1% / 52% / 76% used`, `fetchCount=13` |
| 13:40:30 | network already down; the popup-open refresh fails (fetched at 13:40:30.7) | `kind=network-error src=auth-json failures=1 nextDelayMs=300000`, `statusVisible=true hintRowVisible=true`, primary `Network error`, hint `Showing last data`, bars **unchanged** `1% / 52% / 76% used`, `fetchCount=14` |
| 13:42:54 | second failing refresh | `failures=2 nextDelayMs=600000 nextPollInMs=547037`, row still shown, `fetchCount=15` |
| ~13:43:40 | human restored the network | — |
| 13:43:50 | next popup-open refresh (200) | `kind=ok src=auth-json failures=0 nextDelayMs=300000`, status row hidden, live suffixes/countdowns, icon amber `opencode-limits-icon-warn`, `fetchCount=16` |

**Backoff mirrors:** `_consecutiveFailures` 0 → 1 → 2 → 0 and
`_nextPollDelayMs` 300000 → 300000 → 600000 → 300000 ms, i.e. the first failure
keeps the base 5-min interval and the second doubles it
(`min(base × 2^(f-1), 30 min)`, `BACKOFF_MAX_MS` not reached in a 2-failure
outage). Recovery came through the product's popup-open refresh — allowed
during backoff by decision 10 — so the popup corrected itself on the first
refresh after the link returned (failing read 13:43:22, successful read
13:43:50) instead of waiting out the armed 10-min timer.

**Screenshots:** `offline/s11-080-offline-popup.png` (+ `-crop.png`) is the
visible offline popup: red `Network error` primary, grey `Showing last data`
hint beneath it, the three cached bars still drawn with their live fills, and
the `Preferences` row. `offline/s11-081-offline-backoff-growth.png` is the same
row 30 s later (proof it persists); the growth itself is in
`offline/s11-081-backoff-growth.log` because the growth-triggering open landed
inside the 60 s throttle and did not fetch. `offline/s11-082-recovered.png`
(+ `-crop.png`) is the recovered popup: no status row, live `1% / 52% / 76%
used` and countdowns, amber icon. `offline/s11-080-offline-network-error.png`
is **state-only evidence** — the portal shot fired after the popup had closed,
so that frame has no popup in it; its state file
(`offline/s11-080-state.txt`, 13:40:31) still proves the row was rendering.

**Which branch of the plan's wording:** `Showing last data` (cached model
present), not `Will retry automatically` — the plan allows either; the cached
bars stayed byte-identical in suffixes during the outage.

**Live-operation ledger: unchanged at 2/2.** The two failing refreshes never
reached `opencode.ai` (transport failure inside the extension), and the
recovery fetch is an ordinary product poll — no scripted request to the API, no
extra service-side operation.

**Hygiene after the run:** `redact-sweep.sh` → `evidence_hits=0 journal_hits=0`
(dummy literal still 1 evidence file / 0 journal lines); `JS ERROR` count over
the session **0**; settings unchanged — `show-consumption true`,
`key-auto-detect true`, `polling-interval 300`, `api-key ''`, OAuth tokens
`''` / `oauth-expires-at int64 0`. No repo file was touched by this line.

**Final matrix tally: 11 of 11 lines ticked; line 4 was fixed after phase 2
(see the addendum below).**

#### S11 line 4 — fixed (2026-12-11, after phase 2)

**Status: fixed and verified; one file changed — `extension/extension.js` (no
CSS change).** The S5 cap decision (18em) stands; the defect was the height
request, not the cap.

**What was wrong, Pango/Clutter-wise.** The hint label was created with
`x_expand: true`. In the horizontal `St.BoxLayout` of the menu row, an expanding
child is asked for its preferred height at the **expanded** row width — in the
real bars-visible popup, 345 px, i.e. wider than the 216 px (18em) cap. At that
width Pango lays the 52-char legacy hint out on one line, so the row's height
request is one line (17 px). Pango then renders the label at its allocated
`max-width` of 216 px, where the text needs two lines, and `ellipsize = END`
truncates the second line into the 17 px box: `Legacy OpenCode login key
expired …`. S5's harness saw 2 lines only because its error-state popup was
233 px wide (row ≈ 219 px, barely above the cap), so the height request was made
at a width where the text still wrapped — exactly the "difference is the
allocated row height" suspicion in the blocker. With `ellipsize = NONE` the
minimum height request becomes 34 px but at the *expanded* width the row still
allocates one line, so the two-line text is clipped (the phase-2 probe).

**What fixed it — candidate (b), drop `x_expand`.** Without expansion the box
distributes the row's natural widths first and asks the label for its height at
its natural, `max-width`-capped width (216 px). The two-line request is then
34 px, the row allocates 39 px (34 + the 0.4em bottom padding), and the full
text fits — no word lost. Longer hints keep growing: the row follows the
wrapped line count, so a 3-line or 9-line future hint allocates 3 or 9 line
boxes instead of clipping. `ellipsize` stays `END` on purpose: it is now inert
for normal hints and remains the graceful degradation if the popup is ever too
short for the wrapped height. A fixed `min-height: 2 lines` was rejected — it
would clip a 3-line hint — and `ellipsize = NONE` alone was already disproven
above. `x_align: START` is unchanged, so the label still starts at the same
place; the row stays `reactive: false`.

**Real-session before/after (GNOME Shell 51.2, Wayland, live cached bars):**

| Measurement | Before (x_expand: true — S11 phase 2 + reproduced) | After (fix value on the live widget) |
|---|---|---|
| hint allocation | `216 × 17` — one line box | `216 × 34` — **two line boxes** |
| Pango layout | `lineCount 1`, `is_ellipsized() = true`, text `Legacy OpenCode login key expired …` | `lineCount 2` (38 + 16 chars), `is_ellipsized() = false`, full text |
| hint row height | 22 px (17 + padding) | 39 px (34 + padding) |
| menu (popup) width, long hint | 359 px | **359 px** |
| menu width, short hint | 359 px | **359 px → delta 0 px** |
| below primary / same x | `[1931,66]` vs `[1931,44]` | `[1931,66]` vs `[1931,44]` |
| strings, itemCount | exact strings, 6 | **byte-identical**, 6 |
| icon / tooltip (S3) | theme-color icon, tooltip repeats primary | theme-color icon, tooltip `Key expired or invalid` |

Screenshot `line4-fix/s11-l4-fixed-long-hint-crop.png` shows the real popup:
primary row, then `Legacy OpenCode login key expired —` / `create a new key` on
two lines, the three bars unchanged. The live widget carried the fix value
because the session's ESM cache keeps the old module until the next shell start;
the file itself was loaded in a fresh shell process (below). No re-login was
taken. During the run the extension was found runtime-disabled (settings still
enabled, `GetExtensionErrors (@as [],)`) and was re-enabled with
`./scripts/reload.sh`; the module cache is unchanged. The session was left
enabled, `ok` / `auth-json`, menu closed, settings untouched.

**Fresh-process A/B (the file on disk, one headless GNOME Shell 51.2,
`--unsafe-mode`, isolated keyfile GSettings backend, no network):**

| Arm | hint box | line boxes | ellipsized | row | menu width |
|---|---|---|---|---|---|
| CONTROL `x_expand: true`, wide popup (367 px, cached bars), long hint while open | `216 × 17` | 1 | **true** | 22 | 367 |
| FIXED `x_expand: false`, same scenario | `216 × 34` | **2** | false | 39 | 367 |
| FIXED, 9-line synthetic hint | `216 × 153` | 9 | false | 158 | **367 (unchanged)** |
| FIXED, narrow popup (233 px, zeroed bars) | `216 × 34` | 2 | false | 39 | 233 = short-hint 233 |
| FIXED, normal flow (hint set while closed, popup reopened) | `216 × 34` | 2 | false | 39 | 367 |

The control reproduces the real-session number exactly at the real-session
width class; the 367 vs 359 px difference is only the seam model's countdown
strings. The narrow 233 px run matches S5's harness width and passes there too.

**Verification (all green):**

1. **S5's three criteria re-proven:** hint below the primary and left-aligned
   with it; `216 × 34` = 2 line boxes with the exact legacy string; menu width
   equal to the short-hint popup (delta **0 px**, real 359/359 and fresh
   233/233 + 367/367).
2. **S5 seam assertions byte-identical:** the 8 error rows + 2 restores
   re-rendered through `_renderError`/`_renderUsage` — exact strings (em dash
   included), `itemCount 6`, indexes 0/1, zeroed bars on no-cache
   (`width: 0em` / `–` / `–`), kept bars on the cached row, `entitlement` /
   `bad-payload` hiding the hint row, restores hiding both rows with
   byte-identical fills/suffixes/countdowns. **112 checks PASS, 0 FAIL**
   (`line4-fix/seam-assert.log`; the countdown strings vary with the clock, the
   within-run restore comparison is byte-identical).
3. **S3 agreement:** error icon has no threshold modifier and the tooltip
   repeats the primary label; the ok render restores the warn icon and the
   pinned tooltip text; primary/hint share x and the hint is 22 px below.
4. **Regression:** six `gjs -m` suites (`usage`, `keys`, `oauth`,
   `oauth-manager`, `signin`, `prefs-account`) → `ALL PASS`;
   `node --check` on `extension.js`, `prefs.js` and `lib/*.js`; schema strict
   compile; `./scripts/pack.sh` → `OK: zip audit passed`; headless shell log
   `JS ERROR` 0 and no CSS parse warnings; **5× teardown torture** clean
   (every post-disable: indicator absent, `tooltipsInUiGroup 0`,
   `strayUiGroup []`, `timerId`/`settings`/`client`/`cancellable`/`indicator`/
   `menuOpenId`/`hoverId`/`tooltip`/`lastModel` all `null`,
   `GetExtensionErrors (@as [],)`; every re-enable: indicator back, timer set,
   errors empty).
5. **Redaction:** 6 credential patterns over 73 evidence files + the shell
   journal since 13:50 → `evidence_hits=0 journal_hits=0`; the only file
   matching the search literal is the sweep script itself. Settings untouched:
   `show-consumption true`, `key-auto-detect true`, `polling-interval 300`,
   `api-key ''`, OAuth tokens empty, `oauth-expires-at int64 0`.
6. **Live operations:** none scripted — no request to `opencode.ai` was issued
   by the fix work. The only traffic was the ordinary product refresh after the
   `reload.sh` re-enable (S11's ledger convention counts product polls, not
   scripted ops), and the popup-open refresh was throttled off during every
   measurement.

**Evidence:** `/tmp/opencode/m4-s11/line4-fix/` (`real-session-summary.txt`,
`live-*-raw.txt`, `measure.log`, `summary.txt`, `seam-assert.log`,
`torture.log`, `gjs-suites.log`, `pack.log`, `redaction-sweep.txt`, the
screenshot + crop, and the harness scripts; `/tmp/opencode/l4/` keeps the raw
run). Scripts stay in `/tmp` (never in `scripts/`).

### S12 — Acceptance sweep + hygiene + test-data reset (2026-12-11)

**Status: done — evidence only, no product code touched.** The only file this
task writes is this sprint file. Zero scripted live operations (ledger at the
end): the harness ran against an **isolated dconf profile** with
`api-key=''` + `key-auto-detect=false`, so `resolveKey` returns `null` and the
extension never enters a fetch path — asserted by `state {kind:'none'}` and
`fetchCount 0` at every enable, and by `grep -c 'opencode\.ai' shell.log` = **0**.
The real session's own polling was not touched.

#### 1. ROADMAP M4 acceptance walk — evidence table

Legend: **live** = real session / real data; **seam** = render seam in a shell
process; **audit** = source/API audit only. "PASS" is the consolidated verdict;
the pointer column is where the primary evidence lives.

| # | M4 acceptance item | Verdict | Evidence |
|---|---|---|---|
| U1 | **User req: bar-mode toggle**, consumption by default, live switch to remaining | **PASS** (live + seam) | S2 items 1–3/6–7: consumption `6.5/7.5/9.5em` + `65/75/95% used`, toggle → `3.5/2.5/0.5em` + `35/25/5% left` with **UREQ delta 0**, prefs `Show consumption` switch flips live in the same prefs process (screenshots `s2-prefs-*`). S11 line 1: live `0% / 51% / 75% used`, OFF → `100% / 49% / 25% left`, ON → back, journal silent during both toggles. Key `show-consumption` (`b`, default `true`) is the only new settings surface. |
| U2 | **User req: threshold colours** — amber ≥70 % consumed, red ≥90 %, always red on `rate-limited`, accent below | **PASS** (live + seam) | S2 items 2/4–5: boundary seam rows 69/70/89 → normal/warn/warn, 90/100/10 → crit/crit/normal, rate-limited 120 % → clamped fill + `-fill-crit`, rate-limited 5 % → crit (always-red); class names `…-bar-fill-warn|-crit`, CSS literals `#c88800` / `#c01c28`. S11 line 2 (LG, live shell): 65/75/95 → base blue / amber / red in one popup (**live colour samples** `(200,136,0)`), rate-limited 5 % → red. S6: colours identical in light/dark. |
| O1 | **Icon reflects the tightest limit** | **PASS** (live + seam) | S3 items 1–3/6: 65/75/95 → `-crit`; 30/50/20 → base; rate-limited 5 % outranks 90 % → `-crit`; every error render → base class. S3 item 6 CSS probe: `-warn` resolves `200,136,0`, `-crit` `192,28,40`. Live: S11 line 3 amber icon at 75 % monthly; red icon for the 95 % seam render; S12 iter 5 icon `system-status-icon opencode-limits-icon-crit`. |
| O2 | **Tooltip** (supplementary, no platform API) | **PASS** (live + seam) | S4 items 2/4–5: hand-rolled `St.Label`, 300 ms one-shot, hide on hover-out/menu-open, error text = status primary, teardown destroys the uiGroup actor. S11 line 3: real hover text verbatim `Tightest limit — Monthly: 75% used · resets in 2d 1h · Dec 13, 2026, 2:14 PM` + screenshot. S12: tooltip visible in every torture lifetime — `Key expired or invalid` in error states, pinned string in the ok state. |
| O3 | **Countdown formatting + locale-safe times** | **PASS** (live + seam) | Countdown strings stay byte-identical (`4h 18m`, `3d 8h`, `<1m`, `now`, `unknown`) — sprint-002 contract, re-asserted by the `usage` suite (93 assertions). Absolute time via `Intl.DateTimeFormat(undefined, {dateStyle:'medium', timeStyle:'short'})` — S4 item 1/2 string-equality test + S11's live string above; S12's headless ok tooltip independently rendered `… · Dec 11, 2026, 5:26 PM`. |
| O4 | **Reduced motion respected** | **PASS** (live + seam) | S4 item 3: the tooltip fade is the extension's **only** animation and is gated on `St.Settings.get().enable_animations`; no other `ease(`/`add_transition` in the tree. S11 line 3 flipped the real `org.gnome.desktop.interface enable-animations`: gate on → `opacity 0` + live transition; gate off → `opacity 255`, no transition; restored. |
| O5 | **Backoff on 429/5xx, graceful offline** | **PASS** (live + seam) | S9: measured armed delays 60 s / 120 s / 240 s / 480 s / 960 s / **1800 s cap** from `find_source_by_id().get_ready_time()`, real timer tick, 429 counts like 500, transport failure counts, offline keeps the cached bars byte-identically (`Network error` / `Showing last data`), popup-open refresh allowed during backoff outside the 60 s throttle, no `Retry-After` read. S11 line 9: live outage — `failures 1→2`, `nextDelayMs 300000→600000`, row `Network error` / `Showing last data` with unchanged bars, recovery on the first popup-open refresh after the link returned. |
| O6 | **Status-row reflow** (long error states do not widen the popup) | **PASS** (live + seam) | S5: two stacked `PopupBaseMenuItem` rows (no vertical box ⇒ no version gate), hint wraps at a CSS `max-width` cap; all eight sprint-002 seam rows byte-identical. **S11 line 4** found the cap honoured but the label *ellipsized* (216 × 17 px, one line) in a wide popup and the **fix** shipped: drop `x_expand` on the hint label (S11 addendum, `extension.js` only). Real session after the fix: `216 × 34` px = **2 line boxes**, `is_ellipsized() = false`, full `Legacy OpenCode login key expired — create a new key`, popup width 359 = short-hint 359 (**delta 0**), fresh-process A/B control reproduces the old `216 × 17` / ellipsized state. **S12 re-confirmed in a fresh 51.2 process** from the shipped file: `hint.x_expand=false`, `line_wrap=true`, cap 216 px, natural height at the cap = 2 × the single-line minimum (ratio 2.0), full text retained, cached bars kept (`20/75/95 % used`); both status rows visible in torture iterations 1–4. |
| O7 | **GNOME 45–51 compat pass (gates where needed)** | **PASS** — 45–51 **audit-verified**, 51.2 live-verified | S10's 28-row audit table: 27 rows 45–51/guarded/not-used, **1 fixed** (`GLib.timeout_add_once` is a gjs 1.88+/GNOME 50+ API despite the GLib 2.74 floor → replaced by `timeout_add` + `SOURCE_REMOVE`, the pattern the shell itself uses on 45); **zero `Config.PACKAGE_VERSION` gates shipped and none needed**. Root greps re-run by S12: `NO-CONFIG`, `PORTABLE-OK`, `LITERALS-ONLY-OK`, signal inventory `7 connects / 7 disconnects`, sources = 1 poll one-shot + 1 tooltip one-shot. |
| O8 | **Wayland + X11 check** | **PASS with a recorded limit** | Wayland **live**: this session is `XDG_SESSION_TYPE=wayland` on GNOME Shell 51.2, and every S2–S12 harness ran headless **Wayland** (S12's probes read `session: wayland` each time). X11: **audit-only, live-unverified** — GNOME 50 removed X11 sessions, so a 51.2 machine cannot run one (S10; S11 line 11). GNOME 45–47 also audit-only (S10). No protocol-specific API exists in the tree (`NO-PROTOCOL-API`). |
| O9 | **Six states covered** | **PASS** (live + seam, labeled) | S11 line 6: **live** = ok (real data), expired key (live 401 with `dummy-invalid-key-m4`), no key configured (`api-key=''` + `key-auto-detect=false`); **seam** (live-unreachable per research risk 3) = rate-limited, entitlement (`OpenCode Go subscription required`), network error (`Network error` / `Showing last data`, cached bars). S12 additionally exercises the `none` state live in a fresh process at every enable (6 renders per run). |
| A1 | **Manual test matrix checked on the dev machine** | **PASS** | S11: all eleven matrix lines ticked with screenshots / LG transcripts in `/tmp/opencode/m4-s11/`; live-operation ledger **2/2** (the sanctioned bounded device-flow poll counts inside op 2). |
| A2 | **`disable()` leaves no sources, signals, or actors** | **PASS** (live + harness, 5× here) | Per-task tortures during S2–S9 (each ×5, armed) and S11 line 10 in the real session (indicator absent, tooltip gone from `uiGroup`, `GetExtensionErrors (@as [],)`). **S12 consolidated 5× run (this task):** 163 assertions, 0 failures — every post-disable snapshot: indicator absent, `stateObj` auditable, `timerId` + tooltip one-shot + hover + menu-open + all five settings ids **null**, saved poll and tooltip source ids **GONE** via `find_source_by_id`, tooltip/indicator/icon/settings/client/cancellable/tokenManager/tokenStore **null**, `_rows` empty, failure counter and delay `0`, recursive actor sweep over `uiGroup` + panel for `opencode-limits*` style classes `[]`; `GetExtensionErrors (@as [],)` after every disable **and** after every re-enable; `JS ERROR` 0. |

**Honest labels:** U1/U2/O1/O2/O3/O4/O5/O9 are live-and-seam covered;
O6 was live-found broken and then fixed+verified; O7/O8's 45–47 + X11 halves are
**audit-verified only** (recorded in S10 and the ROADMAP risk list — a user
report from those environments is the missing evidence, not a sprint defect).

**Real-session caveat (one-look human check).** The S11 re-login put the M4 JS
into the running session, but the **line-4 fix landed after that re-login**, so
the live session still runs the pre-fix hint label until the next shell start
(ESM cache). S11 applied the fix value to the live widget and measured it, and
S12 proved the file in a fresh 51.2 process. **Human checklist addition:** after
the next login/open a popup with a long error hint (or let a key expire) and
confirm the hint wraps onto two lines without widening the popup — that is the
only outstanding one-look confirmation for M4 (S11's matrix already ticked
everything else).

#### 2. Offline regression sweep (all green)

```
gjs -m tests/{usage,keys,oauth,oauth-manager,signin,prefs-account}-test.js
                                        -> ALL PASS (6/6)
node --check extension.js prefs.js lib/*.js tests/*.js
                                        -> OK (14 files: 2 + 5 lib + 7 tests)
glib-compile-schemas --strict extension/schemas/   -> SCHEMA-OK
gsettings get … show-consumption (GSETTINGS_SCHEMA_DIR=…)  -> true
async-disable grep (comment-aware, S12 form):
  grep -nE 'async[[:space:]]+disable' extension/extension.js |
    grep -vE '^[0-9]+:[[:space:]]*(//|\*)'          -> no output (SYNC-DISABLE-OK)
logging inventory (comment-filtered): exactly the two allowed lifecycle lines
  extension.js:331  log.log(`${this.uuid}: enabled`);
  extension.js:422  log.log(`${this.uuid}: disabled`);
lib/usage.js: PURE-OK (zero gi://, zero logging)
./scripts/pack.sh -> OK: zip audit passed (5 required entries, nothing unexpected;
  lib/ shipped: client,keys,oauth,signin,usage; no tests/ entry)
gnome-extensions pack extension/ (plain, --out-dir=/tmp/…) -> rc=0, lib/ omitted
  by design (AGENTS: pack.sh is the supported path; the ROADMAP wording fix is
  an orchestrator/release item, not a code defect)
```

The async-disable grep is S12's reworded, **comment-aware** form (the sprint-001
process note): the file's own mandated comment ("must stay synchronous: async
disable() throws on Shell 51") cannot self-match, and the plan snippet no
longer contains the bare phrase.

Additional static checks: theme-colour functions **LITERALS-ONLY-OK**
(comment-aware; the two stylesheet comments that quote `alpha(@theme_*)` are the
only raw matches), `PORTABLE-OK` (no `vertical:`/`Meta.Rectangle`/`global.display.`/
`is_wayland`/`Clutter.Backend`), `NO-CONFIG`, signal inventory 7/7, sources = one
`timeout_add_seconds` poll one-shot + one `timeout_add` tooltip one-shot, and the
only `timeout_add_once` occurrence is the explanatory comment at
`extension.js:516`. The packed `extension.js` md5 equals the worktree's
(`2746cefcab0f29e9567f5e83670fe04a`), so the shipped file is the audited one.

#### 3. Teardown torture ×5 (the consolidated run)

Environment: one **fresh** headless GNOME Shell **51.2**, `--headless --no-x11
--virtual-monitor 1920x1080 --wayland --unsafe-mode`, **isolated dconf profile**
(profile file `user-db:m4s12`, `XDG_CONFIG_HOME` redirected, both set **outside**
`dbus-run-session`; real dconf snapshotted and diffed afterwards
`REAL-DCONF-UNCHANGED`, no stray db, real `enabled-extensions` byte-identical).
Scripts in `/tmp/opencode/m4-s12/h/` (never in `scripts/`).

Every lifetime armed **simultaneously**: poll timer armed with a **grown
backoff** (`_consecutiveFailures = 3` → 4 × 300 s = **1 200 000 ms**; measured
ready deltas `1 199 412–1 200 221 ms`), the tooltip **visible**, a **pending
tooltip one-shot** (4 s delay seam) and (iterations 1–4) the **error rows with
the long hint** plus cached bars. Iteration 5 repeats with an ok render (base
300 000 ms timer, measured 297 862 ms) to prove the sweep does not depend on the
error state. Iterations report, per lifetime:

| Check | Result (×5) |
|---|---|
| pre: indicator present, poll source live, armed delay matches backoff, tooltip one-shot live + tooltip visible, menu closed | PASS |
| pre (1–4): `auth-expired`/`account-json`, primary + hint rows visible, full legacy hint, cached bars `20/75/95 % used`, icon base class | PASS |
| pre (5): `ok`, no status row, icon `-crit`, tooltip `Tightest limit — Monthly: 95% used · resets in 2h 59m · Dec 11, 2026, 5:26 PM` | PASS |
| post-disable: indicator absent, `stateObj` kept for audit, **all ids null** (`timer`, tooltip one-shot, hover, menu-open, 5 settings), saved poll + tooltip sources **GONE**, `tooltip/indicator/icon/settings/client/cancellable/tokenManager/tokenStore` all null, `rows` 0, counters 0, **actor sweep `[]`** | PASS (5/5) |
| post-disable: `GetExtensionErrors` `(@as [],)` | PASS (5/5) |
| re-enable: indicator back, `state none`, `fetchCount 0` (zero traffic), poll timer armed again, errors `(@as [],)` | PASS (5/5) |

Run totals: **163 PASS / 0 FAIL**, `JS ERROR 0`, `JS WARNING 0`, CSS-parse
warnings 0, extension error/exception lines 0, lifecycle lines 11 (1 boot enable
+ 5 disable + 5 enable), `opencode.ai` strings in the shell log **0**. Journal
(`_COMM=gnome-shell`, window since 14:15): `JS ERROR` **0**. Evidence:
`/tmp/opencode/m4-s12/h/` — `run-final4.txt`, `shell.log`, `line4.json`,
`iter-{1..5}/{pre,after,post}.json`, `iter-*/errors-after*.txt`, `writer-out.json`.

#### 4. Redaction sweep, test-data reset, hygiene

- **Redaction (in-memory, counts only):** 7 credential patterns
  (`Bearer …`, `sk-…`, `oc_(sk_)?…`, `gsk_…`, `"api_key": "…"`,
  `oauth-*-token '…'`, bare `oauth-*-token = …`) over the **315 files** of the
  S12 evidence tree, the S11 evidence tree and the repository + the shell
  journal since 14:15 → **`LEAKCOUNT patterns=7 hits=0`** (evidence/repo 0,
  journal 0).
  The `dummy-invalid-key-m4` literal is safe by construction: 0 journal lines;
  it appears only in `docs/sprints/sprint-004.md` (ledger/plan text) and S11's
  sweep script. The only raw pattern hit found while tuning the sweep was
  `docs/sprints/sprint-003.md`'s documented `dummy-refresh-token-m3` /
  `dummy-access-token-m3` **test scaffolding** (4 lines in a plan document, not
  credentials); the final pattern excludes the documented `dummy-` prefix and
  reports 0.
- **Settings reset (real dconf):** explicit one-shot writer
  (`Gio.Settings.sync()`) → `api-key ''`, `key-auto-detect true`,
  `polling-interval 300`, `show-consumption true`,
  `oauth-access-token ''`, `oauth-refresh-token ''`, `oauth-expires-at int64 0`
  — read back and matching both the harness's before/after snapshots
  (`REAL-DCONF-UNCHANGED`) and the task-start snapshot
  (`real-settings-before.txt`, `KEYS-UNCHANGED (all 7)`).
- **Real `enabled-extensions`:** 16 entries before and after, byte-identical
  (`REAL-DCONF-UNCHANGED`; the isolated profile's enabled list never touched the
  real key).
- **Dev symlink:** `~/.local/share/gnome-shell/extensions/opencode-limits@…`
  → `/home/god/…/gnome-shell-opencode-indicator/extension`, target intact
  (`metadata.json` present).
- **Repo tree:** no git command was run during the task (the brief forbids
  them); one read-only `git status --porcelain` at the very start reported a
  clean tree (before any edit), and nothing state-changing was ever invoked.
  Evidence is the mtime inventory: the only files newer than this task's start
  under `extension/`, `tests/`, `scripts/`, root and `docs/` are the gitignored
  build artifact `extension/schemas/gschemas.compiled` and this sprint file
  (the sole hand-edited file). `dist/` holds only the packed zip (gitignored).
  An md5 manifest of `extension/`, `tests/`, `scripts/` (40 entries) is in
  `/tmp/opencode/m4-s12/tree-manifest.txt`.
- **No `~/.config/dconf/m4s12`:** `ls ~/.config/dconf/` → `user` only.

#### 5. Decisions log — D1–D12 as shipped

| # | Decision | Shipped |
|---|---|---|
| D1 | `show-consumption` (`b`, default true), not `bar-mode` enum | **as planned** (only new key; prefs `Display` group) |
| D2 | Thresholds as constants `70`/`90`, keyed on consumption in both modes | **as planned** (`lib/usage.js`) |
| D3 | Colour via style classes + literals `#c88800` / `#c01c28` | **as planned** |
| D4 | `-st-accent-color` upgrade closed as won't-fix | **as planned** (S10 grep: literals only) |
| D5 | Hand-rolled tooltip, decision-5 text + `Intl` absolute time | **as planned** + two flagged safety additions: hide-on-menu-open, `_tooltipDelayMs` seam (S4) |
| D6 | Status row = two stacked menu rows, CSS `max-width` cap, no version gate | **as planned**, with a measured cap deviation (`18em` instead of `28em` — the 28em value cannot satisfy the plan's own width-equality criterion on this theme; S5, awaiting planner ratification) and the S11 line-4 height fix (drop `x_expand`) |
| D7 | Thinner bars via wrapper `St.Bin` (fallback: row padding) | **wrapper shipped** (7 px vs 17 px; S6) |
| D8 | Self-write filter kept as shipped | **as planned** (S11 line 8 live observation; harness case unchanged) |
| D9 | 401→exactly one forced refresh + one retry, oauth only | **as planned**, retry bound implemented structurally (one `if`, one retry call site, no loop) — functionally identical |
| D10 | Consecutive-failure backoff, cap 30 min, no `Retry-After` | **as planned**; two flagged nuances: terminal states reset the counter, manual popup-open failures also reshape the armed delay |
| D11 | `resetsAt` "window not started" relabel | **not done** (won't-fix, as planned) |
| D12 | Countdown strings byte-identical; absolute time in the tooltip | **as planned** |

#### 6. Notes for the planner / open items

1. **Live-operation ledger: 0/0.** S12 issued no request to `opencode.ai`:
   isolated profile with no key ⇒ `state none`, `fetchCount 0` at boot, after
   each of the 5 re-enables and at the end; `grep -c 'opencode\.ai' shell.log`
   = 0. The real session's own 5-min poll was left alone.
2. **S1–S11 checkboxes:** all are now `- [x]`. S11's last two acceptance boxes
   (redaction 0, live ops ≤ 2) were ticked in this task on the strength of S11's
   own evidence (`redaction-sweep-phase1.txt` 0/0; final ledger 2/2); no S11
   narrative text was changed.
3. **CHANGELOG is still `## [Unreleased]` → "(nothing yet)"** although M4 has
   user-visible changes (S2 consumption default + thresholds, S3 icon, S4
   tooltip, S5 reflow, S6 thinner bars, S8 401 retry, S9 backoff). Planner-owned
   (flagged since S5 note 5) — the last user-visible item to close before the
   M4 verdict/tag.
4. **Ratification requested:** S5's `18em` cap deviation (measured; see S5) and
   S9's two documented nuances (terminal states reset the counter; a manual
   popup-open failure grows the next delay). None needs code for the verdict to
   pass; each is a one-line change if the planner prefers the literal wording.
5. **Line-4 real-session confirmation** is the one remaining human one-look (see
   the caveat in §1); everything else in the S11 matrix is ticked.
6. **A9 / research corrections found while building this harness** (worth
   folding into `docs/research/gnome-shell.md` §6 / A9 — planner-owned):
   (a) `DCONF_PROFILE=user-db:m4s12` is **not** a valid value — dconf reports
   "unable to open named profile … using the null configuration"; the working
   form is an absolute **profile file** containing `user-db:m4s12`, with
   `XDG_CONFIG_HOME` redirected and both exported **outside** `dbus-run-session`
   (otherwise a pre-existing session `dconf-service` silently writes the real
   db — reproduced here, and the writes were lost without the flush);
   (b) the flush call is the **static** `Gio.Settings.sync()` — a per-instance
   `.sync()` does not exist, and the first S12 run lost `enabled-extensions` /
   `key-auto-detect` exactly as A9 warns (the extension then booted in the
   distro-default extension set);
   (c) the extensions D-Bus interface is exported at object path
   `/org/gnome/Shell` (interface `org.gnome.Shell.Extensions`), not at
   `/org/gnome/Shell/Extensions`;
   (d) `org.gnome.Shell.Eval` **JSON-encodes** a returned string, so a base64
   payload arrives as a JSON string literal (strip the outer quotes) — the
   "Eval double-encoding" hazard's concrete shape.
7. **Version drift (cosmetic):** sprint text says 51.1; machine is 51.2 /
   gjs 1.90.2 / GLib 2.90.2 (S10 note 2 stands, `pack.sh` warning text
   untouched).
8. **Scope:** no product code was changed in S12; every acceptance checkbox it
   owns is ticked, and the four ROADMAP M4 acceptance lines all have passing
   evidence above. The verdict itself is the planner's (`Verification verdict`
   line left untouched).

**Blockers:** none.
