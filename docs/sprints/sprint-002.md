# Sprint 002 — M2: Data: API client + live bars

| Field | Value |
|---|---|
| Milestone | M2 (ROADMAP.md) |
| Sprint | 002 (builds on accepted sprint 001) |
| Owner | `sprint-planner` (plan) / `coder` (execution) |
| Created | 2026-12-10 |
| Status | ✅ done — accepted 2026-12-10 (planner verdict PASS) |
| Verification verdict | **PASS** — all four ROADMAP M2 acceptance bullets have fresh S8 evidence (a) live bars == a fresh reference `/usage` fetch byte-for-byte + exact per-bar render asserts, (b) live 401 + legacy-key probe show the exact "Key expired or invalid" state, (c) redaction-safe scans: 0 key-material hits across journal / evidence / repo, (d) 6 timer-armed toggles prove sources gone via `find_source_by_id` + 70 s orphan watch clean. Non-blocking caveats: entitlement state is fixture/seam-covered only (unreachable live), live request budget ~33 vs the ~15–25 estimate, interactive click checks remain with the user. |

## Goal

When this sprint is done, the popup's three bars show **live** OpenCode Go
usage (remaining % = `100 - percent`, status color, reset countdown) fetched
over Soup 3 from `GET https://opencode.ai/inference/go/v1/usage` with a key
resolved by priority (GSettings → `auth.json` → local service → legacy
`account.json`), error states (no key / 401 / 403 / network / bad payload) are
visible in the popup without crashes or key leakage, and a GSettings-driven
poll timer (default 300 s, floor 60 s) plus refresh-on-popup-open keep the
data fresh — with everything (timer, in-flight request, signals) torn down
cleanly on `disable()`.

## Context

### Sources of truth

- `ROADMAP.md` → M2 scope + acceptance paragraph (authoritative).
- `docs/research/opencode-api.md` — endpoint, response/error shapes, key
  sources, UX mapping (verified 2026-12-09). **One correction, verified
  2026-12-10, see "Machine facts" below: the local service record lives in
  the XDG *state* dir, not `~/.config/opencode/service.json`.**
- `docs/research/gnome-shell.md` — §4 Soup 3 recipe, §5 GSettings, §6 dev
  loop (headless fresh-process harness is the JS loop on this machine),
  §7 packaging, §8 gotchas (13: Soup timeout defaults to forever).
- `docs/sprints/sprint-001.md` — M1 evidence and findings (S1–S8 feedback +
  planner verdict). Everything M1 verified stays true; the popup row
  structure, headless harness pattern and redaction rules below are taken
  from there.
- `README.md` — project map; `extension/lib/` is the planned home of the api
  client / key resolver / formatter.

### API contract (from `docs/research/opencode-api.md`, verified live)

```
GET https://opencode.ai/inference/go/v1/usage
Authorization: Bearer <api-key>
```

HTTP 200 body:

```json
{
  "usage": {
    "rolling":  { "status": "ok", "percent": 30,  "resetsAt": "2026-11-21T15:00:00.000Z" },
    "weekly":   { "status": "rate-limited", "percent": 100, "resetsAt": "2026-11-23T00:00:00.000Z" },
    "monthly":  { "status": "ok", "percent": 50,  "resetsAt": "2026-12-01T00:00:00.000Z" }
  }
}
```

- `percent` is **used** (0–100); bars show **remaining** = `100 - percent`
  (clamp to 0–100). `status` ∈ `ok` | `rate-limited`. `resetsAt` is ISO 8601
  (before the 5-hour window starts it reads 5 h from now — treat uniformly as
  a countdown, research "open questions").
- Errors:

| HTTP | Body | Meaning | UI state |
|---|---|---|---|
| 401 | `{"error":{"type":"authentication_error","code":"api_key_expired",...}}` | invalid or expired key | `auth-expired` ("Key expired or invalid") |
| 403 | `{"type":"error","error":{"type":"EntitlementError","message":"OpenCode Go subscription required."}}` | key valid, no Go subscription | `entitlement` |

**User-Agent finding (verified live 2026-12-10):** Cloudflare in front of
`opencode.ai` returns `403 text/plain "error code: 1010"` (bot-signature
block) to `Python-urllib/*` UAs. `libsoup/3.6.4`, a descriptive UA and
`curl/8.6.0` all pass with HTTP 200. ⇒ the client must set an **explicit**
`User-Agent: opencode-limits/0.1 (gnome-shell-extension)` (verified passing —
do not rely on libsoup's default), and a `403` with a non-JSON `error code:
1010` body must classify as `http-error`, never as `entitlement`. A live 403
EntitlementError is **not reachable** on this machine (every stored key is
either Go-valid or blocked at CF / expired at 401) — the entitlement state is
verified via fixtures + the render seam (see S5).

### Key resolver — sources, exact shapes (all machine-verified 2026-12-10, read-only)

Priority (ROADMAP M2). First hit wins; return `{key, source}` with
`source` ∈ `'settings' | 'auth-json' | 'service' | 'account-json' | 'none'`.
Never log/echo the key or the service password; key files are read-only.

1. **GSettings `api-key`** (non-empty string) → source `settings`.
2. **Auto-detect `auth.json`** —
   `${GLib.get_user_data_dir()}/opencode/auth.json` (on this machine
   `~/.local/share/opencode/auth.json`):

   ```json
   {
     "openrouter":   { "type": "key", "key": "<73 chars>" },
     "opencode-go":  { "type": "key", "key": "<51 chars>" },
     "cloud_ru":     { "type": "key", "key": "<81 chars>" }
   }
   ```

   Take `.["opencode-go"].key` if it is a non-empty string; ignore all other
   integrations. → source `auth-json`.
3. **Local service** —
   `${GLib.get_user_state_dir()}/opencode/service.json` (on this machine
   `~/.local/state/opencode/service.json`; **not** `~/.config/opencode/
   service.json` — the research doc's path claim is outdated, see Machine
   facts). Record shape (verified live):

   ```json
   { "id": "<str>", "version": "<str>", "url": "http://127.0.0.1:<dynamic-port>",
     "pid": 12345, "password": "<43 chars>" }
   ```

   Then `GET <url>/api/credential` authenticated with **HTTP Basic**
   `opencode:<password>` (username literal `opencode`; this is what the
   OpenCode CLI's own embedded client does — verified in the CLI binary and
   live). Response (verified live 2026-12-10):

   ```json
   { "data": [
     { "id": "<str>", "integrationID": "opencode-go", "label": "API key",
       "active": true, "value": { "type": "key", "key": "<51 chars, == auth.json key>" } }
   ] }
   ```

   Selection rule: the entry with `integrationID === 'opencode-go' &&
   active === true && value.type === 'key'` → `value.key`. Live store shows 5
   entries incl. two `cloud_ru` entries (same integrationID, different
   `active`) and an `opencode` entry with `value.type: 'oauth'` and an **empty**
   key — the rule must skip those. → source `service`. Requests here go to
   `127.0.0.1` only (AGENTS: external requests only to the documented
   `opencode.ai` endpoints; the local service is a documented key source).
   Timeout ~2 s; on any failure fall through to the next source.
4. **Legacy `account.json`** —
   `${GLib.get_user_data_dir()}/opencode/account.json`:

   ```json
   { "version": 1,
     "accounts": { "<id>": { "id": "<str>", "serviceID": "opencode-go",
                             "description": "<str>",
                             "credential": { "type": "key", "key": "<67 chars>" } } },
     "active": { "openrouter": "<id>", "opencode-go": "<id>" } }
   ```

   Take `accounts[ active["opencode-go"] ].credential.key`. → source
   `account-json` (**tagged legacy**). Verified stale: its key returns
   `401 api_key_expired`. On a 401 resolved from this source the popup hint
   must say the legacy key expired (ROADMAP: "key expired" hint on 401).
5. Nothing found → `{key: null, source: 'none'}`.

Malformed JSON / missing files / wrong types ⇒ that source is skipped
silently (no throw, no log of file contents).

**Gated by `key-auto-detect` (new GSettings key, see below):** when false,
sources 2–4 are skipped entirely (only the manual key applies).

### Machine facts verified 2026-12-10 by `sprint-planner` (to be merged into `docs/research/opencode-api.md` by the planner)

1. The local service record is `~/.local/state/opencode/service.json`
   (XDG state dir; matches the OpenCode CLI's own discovery code: state dir
   + `/opencode/service.json`), shaped `{id, version, url, pid, password}`,
   with `url = http://127.0.0.1:<dynamic port>` (observed listening; port
   changes per service start). Auth = Basic `opencode:<password>`.
   `GET /api/credential` verified HTTP 200 with the shape above.
2. `~/.config/opencode/service.json` exists but contains
   `{remoteAccepted, password, remote: {route}}` — remote-tunnel config,
   **no port**; it cannot be used to find the local service. The research
   doc's "port + password from `~/.config/opencode/service.json`" claim is
   outdated for CLI 2.4.4 and must be corrected (planner-owned doc).
3. CF 1010 UA blocking (see API contract above).
4. `gjs -m` can `import gi://Soup` (use `gi://Soup?version=3.0` to silence
   the multi-version warning) and `gi://Gio` — so `extension/lib/*.js` is
   unit-testable **outside any shell** with plain gjs (the fast loop).

### GSettings (schema from sprint 001 S1 — do not rename existing keys)

- `api-key` (`s`, default `''`) — manual override, priority 1.
- `polling-interval` (`i`, default `300`, range 60–3600) — poll period in
  seconds; the timer clamps to ≥ 60 regardless (AGENTS networking rule).
- **NEW (S5, for planner ratification):** `key-auto-detect` (`b`, default
  `true`) — allows sources 2–4 of the resolver. Needed to make the
  "no key configured" state reachable in tests without touching the user's
  real key files (which are strictly read-only), and it is genuine user
  control (manual-key-only mode). M4 may expose it in prefs.

### Soup 3 recipe (`docs/research/gnome-shell.md` §4, gotcha 13)

```js
import Soup from 'gi://Soup';   // shell process already runs Soup 3
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

Gio._promisify(Soup.Session.prototype, 'send_and_read_async', 'send_and_read_finish');
this._soup = new Soup.Session({timeout: 30});        // seconds; 0 = hang risk
this._cancellable = new Gio.Cancellable();

const msg = Soup.Message.new('GET', url);
msg.request_headers.append('Authorization', `Bearer ${key}`);
msg.request_headers.append('User-Agent', 'opencode-limits/0.1 (gnome-shell-extension)');
const bytes = await this._soup.send_and_read_async(msg, GLib.PRIORITY_DEFAULT, this._cancellable);
const text = new TextDecoder().decode(bytes.get_data());
```

- One session per extension lifetime: create in `enable()`, `destroy()`
  (`session.abort()`) + `cancellable.cancel()` in `disable()`.
- **Never** log the `Authorization`/`Basic` header, the key, or the service
  password. Log lines may contain status codes and error `code`/`type` only.
- Transport errors surface as thrown `GLib.Error`: `Gio.IOErrorEnum.CANCELLED`
  (disable-time; swallow, render nothing) vs everything else
  (→ `network-error`).

### Popup state model (built on M1's row structure — sprint-001 S5)

Keep the 3 menu-stacked bar rows (ornament + title `St.Label` + track `St.Bin`
+ fill `St.Bin` + suffix `St.Label`) and the "Preferences" action. Changes:

- Row gains one more child: countdown `St.Label`, text
  `resets in ${formatCountdown(resetsAt)}`.
- Suffix label becomes `${remaining}% left` with remaining =
  `clamp(100 - percent, 0, 100)`.
- Fill gains a status modifier class:
  `opencode-limits-status-ok` (`#3584e4`) or
  `opencode-limits-status-limited` (`#c01c28`) — hex/rgba literals only
  (S5 finding C: `-st-accent-color`/`alpha(@theme_*,…)` are not safely
  portable to 45; M4 owns the themed upgrade).
- A **status row** (`PopupMenu.PopupBaseMenuItem({reactive: false})` with
  `St.Label` primary + `St.Label` hint, classes
  `opencode-limits-status-row` / `-error` / `-hint`) is inserted **above**
  the bar rows whenever the state is not plain `ok`. Exact strings (binary
  acceptance — do not reword):

  | State | Primary label | Hint label |
  |---|---|---|
  | `none` | `No API key configured` | `Set an API key in Preferences` |
  | `auth-expired` (any source) | `Key expired or invalid` | `Create a new key in the OpenCode Console` |
  | `auth-expired` + source `account-json` | `Key expired or invalid` | `Legacy OpenCode login key expired — create a new key` |
  | `entitlement` | `OpenCode Go subscription required` | `` (empty) |
  | `network-error` (no cached data) | `Network error` | `Will retry automatically` |
  | `network-error` (cached data shown) | `Network error` | `Showing last data` |
  | `http-error` | `Service error` | `HTTP ${code}` |
  | `bad-payload` | `Unexpected server response` | `` (empty) |

- Data rule: on any error state, **keep last-known bars if a previous fetch
  succeeded** (countdown keeps rendering; `Showing last data` hint), else
  zero the bars (fills `width: 0em`, suffix `0% left` is wrong — use `–`).
  Simpler binary form: *keep-or-zero*, never partial.
- Render methods must be seams callable without a network:
  `_renderUsage(model)` and `_renderError(kind, source)` on the extension;
  debug handles on the indicator (S1 precedent `this._indicator._barFills`):
  keep it, and add `this._indicator._lastModel`, `._lastFetchAt`,
  `._fetchCount`, `._pollInterval`, `._state` (`{kind, source}`). Eval can
  drive `_renderError('entitlement')` etc. and read the handles (Eval code
  cannot contain `import`; it can only call/inspect handles).

### Pure formatting contract (for `tests/usage-test.js`, fixed clock)

`formatCountdown(isoString, nowMs)` with `now = 2026-12-10T12:00:00Z`:

| resetsAt | output |
|---|---|
| `2026-12-10T14:15:00Z` | `2h 15m` |
| `2026-12-10T12:45:00Z` | `45m` |
| `2026-12-10T12:00:30Z` | `<1m` |
| `2026-12-10T11:59:00Z` (past) | `now` |
| `2026-12-13T10:00:00Z` | `2d 22h` |
| missing / unparseable | `unknown` |

`remainingPercent(p)`: `30→70`, `100→0`, `0→100`, `150→0` (clamp), `-5→100`
(clamp).

`classifyResponse(status, bodyText)`:

| Input | kind |
|---|---|
| 200 + valid usage JSON | `ok` |
| 200 + unparseable/other JSON | `bad-payload` |
| 401 (+ any body) | `auth-expired` (keep `errorCode` if `error.code` readable) |
| 403 + JSON `error.type === 'EntitlementError'` | `entitlement` |
| 403 + text `error code: 1010` (or any non-entitlement body) | `http-error` |
| 429 / other 4xx / 5xx | `http-error` |
| transport throw, not cancelled | `network-error` (via `classifyTransportError`) |
| `Gio.IOErrorEnum.CANCELLED` | `cancelled` (render nothing) |

### Dev loop (sprint-001 S3/S8 reality — research §6 already updated)

- **lib/ + tests (S1–S3): plain `gjs -m tests/<x>-test.js` — no shell at
  all.** This is the fastest loop of the project; iterate there first.
- **extension.js / lib JS used by the shell (S4–S6): headless
  fresh-process harness per JS edit** (ESM cache: disable/enable never
  re-reads JS — gotcha 1):

  ```bash
  dbus-run-session gnome-shell --headless --no-x11 --virtual-monitor 1920x1080 \
    --wayland --unsafe-mode
  # inside that throwaway session (user session untouched):
  ./scripts/reload.sh            # or: gnome-extensions enable <uuid>
  gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell \
    --method org.gnome.Shell.Extensions.GetExtensionErrors "['opencode-limits@malyshevio.github.io']"
  # accept both ([],) and (@as [],) — gdbus marshals empty as (@as [],) here
  ```

  Eval (needs `--unsafe-mode`): `org.gnome.Shell.Eval` — `Main` resolves
  there; `items[i].activate(null)` (pass `null`, S4 finding B); the extension
  state object is reachable via `Main.extensionManager.lookup('<uuid>').stateObj`
  (S8 leak sweep used this route). Screenshots of the virtual monitor via
  `org.gnome.Shell.Screenshot` (S2 precedent). Harness scripts live in
  `/tmp/opencode/` (S2 precedent — never in `scripts/`).
- CSS-only tweaks → `./scripts/reload.sh` (disable→enable re-reads
  stylesheet). Prefs → just reopen the window (fresh service process).
- `./scripts/devkit.sh` exits 1 on this machine **by design** (S3: no nested
  window possible on plain GNOME 50+ builds) — do not treat it as a blocker.
- Politeness budget for live API calls: ~15–25 one-shot requests for the
  whole sprint. Keep `polling-interval` at `3600` in harness runs and drive
  refreshes manually (popup open / Eval `_refresh()`), except the single S6
  timer test which uses 60 s once. Never run a loop of live requests.

### Secrets & redaction rule (AGENTS + sprint-001 practice, tightened)

- Real key material (`auth.json`, `account.json`, `service.json` values) is
  read **in memory only** — never echoed, never on a command line (argv is
  world-readable via `ps` and lands in shell history), never copied to
  `/tmp`, never written outside GSettings.
- Test values that MAY appear in logs/evidence: dummy literals like
  `dummy-invalid-key-m2` (safe by construction).
- Usage numbers (`percent`, `resetsAt`, statuses) are **not** secrets and may
  be recorded in evidence (research verification log does).
- Log-hygiene check for real key material must itself be redaction-safe:

  ```bash
  python3 - <<'EOF'
  # reads the key values in memory, greps logs, prints COUNTS ONLY
  # (pattern built from the file contents; nothing secret is ever printed)
  EOF
  ```

  plus the literal grep for `dummy-invalid-key-m2` (expect 0 hits in journal
  outside `gsettings-raw:`-marked CLI echoes).

### Packaging (sprint-001 S7 + orchestrator decision for M2)

- `scripts/pack.sh` ships `lib/` via `--extra-source=lib` **only when
  `extension/lib/` is non-empty** (S7 finding C ratified). Once M2 fills
  `lib/`, the gate flips on automatically and the zip audit whitelist allows
  `lib/*` only then. `./scripts/pack.sh` must pass its audit — that is the
  packaging acceptance for M2.
- Plain `gnome-extensions pack extension/` will now produce a zip WITHOUT
  `lib/` (broken). Per the orchestrator this is **no longer a requirement**
  for M2; record it in evidence and note that README's "plain pack must work"
  line is stale (README is planner-owned — file as feedback, don't edit).
- Fixtures and tests live in `tests/` (outside the pack root) — nothing from
  `tests/` may end up in the zip.

## Tasks

Checkbox convention: the coder marks `- [x]` when done and appends any
blocker to "Coder feedback" at the bottom. Acceptance criteria are binary.
Each task = one commit (AGENTS: Conventional Commits, suggested scopes:
`feat(api)`, `feat(keys)`, `feat(indicator)`, `feat(scripts)`, `test`).

---

### S1 — `lib/usage.js`: pure usage model, formatting, error classification

**Target files:** `extension/lib/usage.js`, `tests/usage-test.js`

**Implementation notes:**

1. `extension/lib/usage.js` — plain ESM, **no `gi://` imports** (pure JS so
   it runs under bare `gjs -m` and later in the shell). Exports:
   - `parseUsage(json)` → `{rolling, weekly, monthly}`, each
     `{status, percent, resetsAt}`; throws a plain `Error` on wrong shape
     (missing `usage`, missing one of the three keys, non-numeric
     `percent`).
   - `remainingPercent(percent)` → `Math.min(100, Math.max(0, 100 - percent))`.
   - `formatCountdown(isoString, nowMs)` → exact strings per the Context
     table (`2h 15m`, `45m`, `<1m`, `now`, `2d 22h`, `unknown`). Use
     `Date.parse` for the ISO input; compute whole d/h/m from the delta.
   - `classifyResponse(status, bodyText)` → `{kind, httpStatus, errorCode?}`
     per the Context mapping table (403 entitlement only when the JSON body
     carries `error.type === 'EntitlementError'`; the CF `error code: 1010`
     text body ⇒ `http-error`).
   - `classifyTransportError(e)` → `'cancelled'` for
     `e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED)`-style cancel
     errors — but keep this gi-free: accept a `isCancelled` boolean or duck-
     type `e.code === 19`? **Decide simply:** `classifyTransportError(e,
     cancelled)` takes an explicit boolean from the caller; keep the module
     pure.
   - `statusHint(kind, source, httpStatus)` → the exact hint strings from
     the Context table (including the `account-json` legacy variant and the
     cached/no-cached variants for `network-error` — pass `hasCachedData`).
2. `tests/usage-test.js` — `gjs -m tests/usage-test.js`, plain
   `console.log`/`throw` assertions (no test framework):
   - every row of the countdown table (fixed `now`), the
     `remainingPercent` cases, and one classify case per table row
     (fixtures inline as strings; include the exact research 401 body, the
     exact 403 EntitlementError body, the literal `error code: 1010\n`
     body, and a malformed body).
   - `parseUsage` on the research 200 sample returns the three objects with
     `percent` 30/100/50 and status `ok`/`rate-limited`/`ok`; two malformed
     samples throw.
   - print `PASS <name>` per assertion and `ALL PASS` at the end; any
     failure throws (non-zero exit).
   - fixture strings must contain no real key material (they contain none —
     the bodies above are key-free).

**Acceptance criteria:**

- [x] `gjs -m tests/usage-test.js` exits 0 and prints `ALL PASS`.
- [x] The exact-strings tables hold: the 6 countdown outputs, the 5
      remaining-percentage outputs, one classify kind per mapping-table row.
- [x] `usage.js` contains zero `gi://` imports and zero logging of
      body/header content (grep: no `console`/`log` in `usage.js`).

**Verification (runnable):**

```bash
cd /home/god/github.com/malyshevio/gnome-shell-opencode-indicator
gjs -m tests/usage-test.js && echo USAGE-TEST-OK
grep -nE "gi://|console\.|\.log\(" extension/lib/usage.js && echo 'FAIL: impure' || echo PURE-OK
```

**Dev loop:** `gjs -m` only — no shell, no reload.

---

### S2 — `lib/keys.js`: key resolver (priority chain)

**Target files:** `extension/lib/keys.js`, `tests/keys-test.js`,
`tests/fixtures/` (dummy values only)

**Implementation notes:**

1. `extension/lib/keys.js` — ESM. Export
   `async function resolveKey({getSettingsValue, getAutoDetect, dataDir,
   stateDir, fetchJson, timeoutMs})` → `{key, source}` /
   `{key: null, source: 'none'}`. All environment access injected (no
   hidden `GLib` calls) so the pure test can run it with fixture dirs; the
   extension passes real values (`GLib.get_user_data_dir()`,
   `GLib.get_user_state_dir()`, a Soup-backed `fetchJson`, settings getters).
   A `gi://`-free module is preferred; if Gio file reads are used, the
   module still runs under `gjs -m` (Gio is available there — verified) —
   either way keep it testable via injected paths.
2. Chain exactly per Context: `settings` (skip if empty) → if
   `getAutoDetect()`: `auth.json` (`.["opencode-go"].key`) → `service`
   (read `service.json`; `GET <url>/api/credential` with Basic
   `base64('opencode:' + password)`; select
   `integrationID === 'opencode-go' && active === true && value.type === 'key'`)
   → `account.json` (`accounts[active["opencode-go"]].credential.key`) →
   `none`. Source tags exactly: `settings`, `auth-json`, `service`,
   `account-json`, `none`.
3. Robustness: missing file, invalid JSON, wrong types, empty key strings,
   non-200 service response, service timeout (~2 s) ⇒ fall through to the
   next source **silently** (no throw, no content logging). The service call
   receives the caller's `fetchJson` with its own short timeout.
4. `tests/keys-test.js` — fixture dirs under `tests/fixtures/` with **dummy**
   keys (`fixture-key-settings`, `fixture-key-authjson`, `fixture-key-service`,
   `fixture-key-account`, …) and a stub `fetchJson`:
   - priority: with all four present → `settings` wins; without settings →
     `auth-json`; without auth.json → `service`; only account.json →
     `account-json`; nothing → `none`.
   - `key-auto-detect=false` → only `settings`/`none` possible.
   - the 5-entry service fixture (two `cloud_ru`, one `opencode` `oauth`
     entry with empty key, one `openrouter`, one `opencode-go`) selects the
     `opencode-go` active key entry; a fixture where `opencode-go` is
     `active: false` falls through to `account-json`.
   - malformed JSON in each file ⇒ falls through, no throw.
   - account.json fixture with `active["opencode-go"]` pointing at an
     account whose `serviceID` is `opencode-go` resolves the right account;
     an `active` entry pointing at a missing account id falls through.
5. **Live spot-check** (also part of verification, run with `gjs -m`, real
   files read-only): on this machine with `api-key` empty and auto-detect on,
   `resolveKey` returns `source === 'auth-json'` and a key of length 51 —
   assert length only, never print the key.

**Acceptance criteria:**

- [x] `gjs -m tests/keys-test.js` exits 0, `ALL PASS`, covering every bullet
      in note 4.
- [x] Live spot-check passes: `source` is `auth-json` on the dev machine and
      the captured output contains no key substring (redaction-safe count
      check → 0).
- [x] `grep` of `keys.js` + test output shows no logging of `key`,
      `password`, or file contents (no `console`/`.log(` in `keys.js`).

**Verification (runnable):**

```bash
cd /home/god/github.com/malyshevio/gnome-shell-opencode-indicator
gjs -m tests/keys-test.js && echo KEYS-TEST-OK
# live spot-check script: tests/keys-test.js --live (prints only "source=auth-json keylen=51")
gjs -m tests/keys-test.js --live && echo KEYS-LIVE-OK
grep -nE "console\.|\.log\(" extension/lib/keys.js && echo 'FAIL: logging' || echo NO-LOG-OK
```

**Dev loop:** `gjs -m` only. Note the fixture keys are dummies and may
appear in test output; real values never may.

---

### S3 — `lib/client.js`: Soup 3 usage client (+ live checks)

**Target files:** `extension/lib/client.js`, `tests/client-live-test.js`

**Implementation notes:**

1. `extension/lib/client.js` — ESM, `gi://Soup?version=3.0` is fine here
   (bare `gi://Soup` in the shell is already Soup 3; the query form is for
   plain gjs). Export class `UsageClient`:
   - `constructor({baseUrl = 'https://opencode.ai', userAgent =
     'opencode-limits/0.1 (gnome-shell-extension)', timeoutSec = 30})` —
     create the `Soup.Session` **once** here
     (`Gio._promisify(Soup.Session.prototype, 'send_and_read_async',
     'send_and_read_finish')` at module top).
   - `async fetchUsage(key, cancellable)` → `{kind: 'ok', usage}` (via
     `parseUsage`) or `{kind: <error kind>, httpStatus, errorCode}` via
     `classifyResponse` / `classifyTransportError`. Sends
     `GET ${baseUrl}/inference/go/v1/usage` with `Authorization: Bearer …`
     and the explicit `User-Agent` (both appended to
     `msg.request_headers`; the Authorization value must never appear in any
     log or error message).
   - `async fetchJson(url, {headers, timeoutMs, cancellable})` — small
     generic GET returning `{status, bodyText}` for `keys.js`'s local-service
     call (Basic header passed in by the caller).
   - `destroy()` — `this._session.abort()`; safe to call twice.
2. `tests/client-live-test.js` — `gjs -m`, reads real keys **in memory**
   (via `GLib.get_user_data_dir()` paths, never printing them), prints only
   statuses/kinds:
   - **live 200:** `fetchUsage` with the `auth.json` `opencode-go` key →
     `kind === 'ok'`, three usage objects, `percent` values in 0–100
     (print the percents — they are not secrets).
   - **live 401 (expired key):** `fetchUsage` with the legacy
     `account.json` key → `kind === 'auth-expired'`, `errorCode ===
     'api_key_expired'` (print `HTTP 401 code=api_key_expired`, nothing
     else).
   - **network error:** `fetchUsage` against
     `baseUrl = 'http://127.0.0.1:1'` (instant refusal) →
     `kind === 'network-error'`.
   - **cancellation:** start `fetchUsage` against the live endpoint with a
     fresh `Gio.Cancellable`, cancel it immediately → the promise settles
     with `kind === 'cancelled'`, no unhandled rejection, process exits 0.
   - **UA check:** `grep -q 'User-Agent' extension/lib/client.js` from the
     test or a plain grep in verification; the live 200 itself proves the UA
     passes Cloudflare (CF 1010 would fail it).
3. Keep requests strictly to `opencode.ai` (+ the injected base URL for the
   network-error case) and `127.0.0.1` (via `fetchJson`, used by S2).

**Acceptance criteria:**

- [x] `gjs -m tests/client-live-test.js` exits 0 printing all five results
      (`ok` with 3 percents, `auth-expired code=api_key_expired`,
      `network-error`, `cancelled`, and the UA presence check).
- [x] `client.js` contains no logging of the Authorization/Basic header, key,
      or password (grep for `Authorization` in log statements → none; no
      `console`/`.log(` at all).
- [x] The redaction-safe key-leak count over the test output = 0.

**Verification (runnable):**

```bash
cd /home/god/github.com/malyshevio/gnome-shell-opencode-indicator
gjs -m tests/client-live-test.js && echo CLIENT-LIVE-OK
grep -n 'User-Agent' extension/lib/client.js && echo UA-OK
grep -nE "console\.|\.log\(" extension/lib/client.js && echo 'FAIL: logging' || echo NO-LOG-OK
# redaction-safe leak count over the captured test output (python, counts only)
```

**Dev loop:** `gjs -m` only — no shell. Live calls are one-shot (~4
requests total in this task).

---

### S4 — Wire live data into the popup (happy path)

**Target files:** `extension/extension.js`

**Implementation notes:**

1. In `enable()`: create `this._client = new UsageClient(...)`, one shared
   `this._cancellable = new Gio.Cancellable()`; keep M1's indicator/rows but
   render through two seams:
   - `async this._refresh()` — resolve key (`resolveKey` with real dirs,
     `this.getSettings()` getters, `this._client.fetchJson`), then
     `fetchUsage`; on `kind === 'ok'` call `this._renderUsage(model)`, else
     `this._renderError(kind, source)` (S5 fills the error rendering; for
     S4 a minimal `console`-free fallback — the status row may render the
     `none`/`http-error` strings already, it is cheap).
   - `this._renderUsage(model)` — for each of `rolling`→`5-hour`,
     `weekly`→`Weekly`, `monthly`→`Monthly`: fill inline width
     `fillWidthStyle(remainingPercent(percent) / 100)` (keep M1's
     `fillWidthStyle` — note S5's `7em` trimming nuance), suffix label
     `${remaining}% left`, countdown label `resets in
     ${formatCountdown(resetsAt, Date.now())}`, fill style class toggles
     `opencode-limits-status-ok` / `-limited` per `status`.
2. Debug handles on the indicator (kept across disable? no — they die with
   the indicator): `this._indicator._barFills` (keep), `._lastModel`,
   `._lastFetchAt` (ms), `._fetchCount`, `._state = {kind, source}`.
3. `enable()` kicks off `this._refresh()` fire-and-forget with
   `.catch()` that renders `network-error` (never an unhandled rejection);
   after `await`, re-check `this._indicator` is non-null before touching
   actors (disable may have raced).
4. `disable()` (still **synchronous**, comment-aware check below):
   `this._cancellable.cancel()`, `this._client.destroy()`, null both,
   destroy indicator (as M1). No `timeout_add` yet (S6 owns the timer).
5. No `Gtk`/`Adw`; no `vertical`; `menu.close()` stays no-arg.

**Acceptance criteria:**

- [x] In the headless harness with `api-key` empty (auto-detect on), after
      enable + one refresh the Eval'd handles show `._state.kind === 'ok'`,
      `._fetchCount === 1`, and the three fills' inline widths are exactly
      `fillWidthStyle(remaining/100)` for the percents of `._lastModel`
      (compare strings, e.g. `width: 6.4em`), suffix labels read
      `N% left` with `N === 100 - percent`, and each countdown label is
      `resets in …` matching `formatCountdown` for that `resetsAt`.
- [x] Live cross-check within the same harness run: a reference
      `fetchUsage` (in-memory key) seconds apart returns percents that match
      `._lastModel` exactly (on mismatch, re-fetch once and compare again —
      rolling-window drift is the only tolerated cause; record both values
      if it still mismatches and report as blocker).
- [x] `GetExtensionErrors` `(@as [],)`, zero `JS ERROR` in the throwaway
      shell log, and the redaction-safe key-leak count = 0.

**Verification (runnable):** headless fresh-process harness (Context dev
loop), script in `/tmp/opencode/s4/`:

```bash
# inside the throwaway session:
./scripts/reload.sh     # or gnome-extensions enable <uuid>
gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell \
  --method org.gnome.Shell.Eval "const i = Main.panel.statusArea['opencode-limits@malyshevio.github.io'];
    [i._state, i._fetchCount, i._barFills.map(f => f.style),
     i._lastModel].map(x => JSON.stringify(x)).join(' | ')"
gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell \
  --method org.gnome.Shell.Extensions.GetExtensionErrors "['opencode-limits@malyshevio.github.io']"
```

plus a screenshot (`org.gnome.Shell.Screenshot`) showing three bars with
distinct live fill lengths. Usage percents may appear in evidence.

**Dev loop:** headless fresh-process harness per JS edit (`extension.js` +
`lib/` are ESM-cached together — a new shell process reads both). Never
`reload.sh` for JS changes.

---

### S5 — Error & no-key states + status row (+ `key-auto-detect` schema key)

**Target files:** `extension/extension.js`, `extension/stylesheet.css`,
`extension/schemas/org.gnome.shell.extensions.opencode-limits.gschema.xml`

**Implementation notes:**

1. Schema: add `key-auto-detect` (`b`, default `true`, English
   summary/description: "Use API keys auto-detected from a local OpenCode
   installation when no key is set manually"). Recompile
   (`glib-compile-schemas --strict` via `install-dev.sh`). **Deviation to
   ratify:** not in ROADMAP M2's literal scope (rationale in Context — it is
   what makes `none`/no-key testable without touching read-only key files,
   and it is real user control). If the planner rejects, the fallback is
   testing `none` only at the pure level — report, don't silently drop.
2. `this._renderError(kind, source)` implements the exact strings table from
   Context: status row (primary + hint `St.Label`s, inserted above the bar
   rows once and reused — keep a handle to it, create lazily on first error
   and `visible = false` when back to `ok`), and the keep-or-zero data rule
   (last-known bars kept with `Showing last data` hint on
   `network-error`/`http-error` when `._lastModel` exists; zeroed fills
   `width: 0em`, suffix `–`, countdown `–` otherwise).
3. `_renderError('auth-expired', 'account-json')` shows the legacy hint
   string; `_renderError('auth-expired', 'settings')` shows the generic one.
4. Status row CSS: `.opencode-limits-status-row` / `-error` (primary label,
   `#c01c28`) / `-hint` (secondary, dimmed gray `rgba(128,128,128,1)`) —
   literals only (S5 finding C). No new fonts/weights beyond what M1 used.
5. The resolver result's `source` feeds `_renderError`; the client's kinds
   feed it verbatim (`none`, `auth-expired`, `entitlement`, `network-error`,
   `http-error`, `bad-payload`).

**Acceptance criteria:**

- [x] `glib-compile-schemas --strict extension/schemas/` exits 0 and
      `key-auto-detect` reads back `true` via `gsettings` CLI.
- [x] Eval seam test (headless harness): for each of the 7 table states
      (incl. both `auth-expired` hint variants and both `network-error`
      variants), `ind._renderError(kind, source)` renders the exact primary
      and hint label texts (compare strings) and the status row is visible;
      `ind._renderUsage(lastModel)` afterwards hides the status row and
      restores bars.
- [x] Live end-to-end 401: `api-key` = `dummy-invalid-key-m2` (safe literal)
      + auto-detect on → after refresh the popup shows primary
      `Key expired or invalid` (the real 401 flowed through client +
      classify + render; `._state.kind === 'auth-expired'`).
- [x] Live end-to-end no-key: `api-key` = `''`, `key-auto-detect` = `false`
      → primary `No API key configured` and zeroed bars, `._state.kind ===
      'none'`; restoring `key-auto-detect` = `true` returns to `ok` bars
      after a refresh.
- [x] No `JS ERROR`, `GetExtensionErrors` `(@as [],)`, no key material in
      logs (the dummy literal grep: 0 hits in journal outside
      `gsettings-raw:` echoes).

**Verification (runnable):** headless harness, `/tmp/opencode/s5/`:

```bash
# 1) schema
glib-compile-schemas --strict extension/schemas/ && echo SCHEMA-OK
GSETTINGS_SCHEMA_DIR=$PWD/extension/schemas gsettings get org.gnome.shell.extensions.opencode-limits key-auto-detect  # → true
# 2) inside throwaway session, per state:
gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell \
  --method org.gnome.Shell.Eval "const i = Main.panel.statusArea['opencode-limits@malyshevio.github.io'];
    i._renderError('entitlement'); JSON.stringify(i._state)"
#    then read the status-row labels via the row handles (see note 2)
# 3) live 401:  gsettings --schemadir … set … api-key 'dummy-invalid-key-m2'  → enable → refresh → screenshot + Eval
# 4) live none: gsettings … set … api-key '' ; gsettings … set … key-auto-detect false → refresh → Eval
# 5) restore:   api-key '' ; key-auto-detect true ; polling-interval 300
```

Screenshots for the `auth-expired` and `none` states into
`/tmp/opencode/s5/`. Afterwards reset test values (acceptance bullet 5).

**Dev loop:** headless harness per JS edit; the schema change needs
`install-dev.sh` (recompile) before the harness run.

---

### S6 — Poll timer + refresh-on-popup-open + clean disable

**Target files:** `extension/extension.js`

**Implementation notes:**

1. Timer: `this._timerId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT,
   interval, () => { this._refresh().catch(noop); return GLib.SOURCE_CONTINUE; })`
   with `interval = Math.max(60, settings.get_int('polling-interval'))`
   (default 300). Store `this._indicator._pollInterval = interval` for
   introspection.
2. `this._settingsChangedId = settings.connect('changed::polling-interval',
   …)` → `GLib.source_remove(old)`, re-arm with the new clamped interval
   (update `_pollInterval`). Also connect `changed::api-key` and
   `changed::key-auto-detect` → trigger one `_refresh()` (settings edits are
   user-driven; still gate with the same in-flight guard).
3. Refresh-on-open:
   `this._menuOpenId = this._indicator.menu.connect('open-state-changed',
   (menu, open) => { if (open) this._maybeRefresh(); })` where
   `_maybeRefresh()` refreshes only if `Date.now() - this._lastFetchAt >=
   60000` (AGENTS: never more often than once per minute) and no request is
   in flight (`this._inFlight` guard; `_refresh()` sets/clears it).
4. `disable()` (synchronous) now also: `GLib.source_remove(this._timerId)`
   when non-zero → null; `GLib.source_remove(this._settingsChangedId)` for
   every connected settings handler → null; `this._cancellable.cancel()`;
   `this._client.destroy()`; destroy indicator (menu handler dies with the
   menu). The comment-aware async-disable check (standard form):
   `grep -nE 'async[[:space:]]+disable' extension/extension.js | grep -vE '^[0-9]+:[[:space:]]*//'` →
   must print nothing.
5. Every GLib source created must be paired: keep the source ids in
   `this._*` fields and null them on removal (the audit grep is the
   evidence — runtime source enumeration is not observable in Eval, S8).

**Acceptance criteria:**

- [x] After enable, Eval shows `ind._pollInterval === 300` (with default
      settings) and `ind._fetchCount >= 1`; `gsettings … set …
      polling-interval 120` while enabled → Eval shows `_pollInterval === 120`
      within one refresh (re-armed).
- [x] Timer fires: with `polling-interval 60`, waiting ~70 s in the harness
      → `ind._fetchCount >= 2` and `_lastFetchAt` advanced past the enable
      time. (One 60 s-interval live test only — politeness.)
- [x] Refresh-on-open throttle: Eval-verified both directions — open the
      menu within 60 s of the last fetch → `_fetchCount` unchanged; set
      `ind._lastFetchAt = Date.now() - 61000` via Eval, open the menu →
      `_fetchCount` +1. Also: opening twice quickly never runs two requests
      concurrently (`_inFlight` guard observable as `_fetchCount` +1 only).
- [x] Clean disable: after `disable()`, the S8-style leak sweep shows
      `stateObj._indicator === null`; the source-pairing grep
      (`timeout_add`/`source_remove`/`connect` inventory) shows every
      created source/signal has a removal; enable→disable ×5 with the timer
      armed leaves `GetExtensionErrors` `(@as [],)` after every toggle and
      zero `JS ERROR` in the throwaway log; the comment-aware
      `async disable` check prints nothing.

**Verification (runnable):** headless harness, `/tmp/opencode/s6/`:

```bash
# inside throwaway session (polling-interval 60 for the firing test):
./scripts/reload.sh
# Eval handles after each step as in S4; the 70 s wait is plain `sleep 70` in the harness driver
grep -nE 'timeout_add|source_remove|\.connect\(' extension/extension.js   # inventory: pair each
grep -nE 'async[[:space:]]+disable' extension/extension.js | grep -vE '^[0-9]+:[[:space:]]*//' && echo 'FAIL' || echo SYNC-DISABLE-OK
```

**Dev loop:** headless fresh-process harness per JS edit; afterwards restore
`polling-interval 300` (test hygiene).

---

### S7 — Packaging: `lib/` ships, zip audit passes

**Target files:** `scripts/pack.sh` (only if the audit needs adjusting —
expected: no code change, the S7-non-empty-gate flips on by itself)

**Implementation notes:**

1. Run `./scripts/pack.sh` — expect `lib/ shipped via --extra-source=lib`
   and `OK: zip audit passed`. The whitelist already permits `lib/*` when
   shipped (S7 finding C ratified). If the audit rejects `lib/*`, fix the
   whitelist **minimally** and report; if the packer misbehaves, follow the
   S7 decision-tree discipline (report, don't improvise).
2. Verify zip contents: `unzip -Z1 dist/<uuid>.shell-extension.zip` shows
   `lib/usage.js`, `lib/keys.js`, `lib/client.js` and nothing from
   `tests/`, no editor droppings.
3. Install smoke in the throwaway shell (fresh process = fresh discovery):
   `gnome-extensions install --force --print-uuid <zip>` → enable → popup
   renders live bars (auto-detect) → `GetExtensionErrors` `(@as [],)` →
   clean disable. **Note:** this replaces the dev symlink with a real dir —
   restore with `rm -rf <extdir>` + `./scripts/install-dev.sh` (S8 finding;
   `install-dev.sh` deliberately refuses to clobber).
4. Record (evidence only): plain `gnome-extensions pack extension/` now
   produces a zip **without** `lib/` — accepted for M2 (README note for the
   planner).

**Acceptance criteria:**

- [x] `./scripts/pack.sh` exits 0 with `lib/ shipped` and the audit passing.
- [x] The `dist/` zip contains exactly the 5 required entries plus
      `lib/*.js` (3 files) and optional `schemas/gschemas.compiled` —
      nothing unexpected (audit green).
- [x] The zip installs + enables + shows live bars + disables cleanly in the
      throwaway shell; dev symlink restored afterwards (`RESTORE-OK`).

**Verification (runnable):**

```bash
cd /home/god/github.com/malyshevio/gnome-shell-opencode-indicator
./scripts/pack.sh
unzip -Z1 dist/opencode-limits@malyshevio.github.io.shell-extension.zip
# install smoke inside the throwaway session (Context dev loop), then:
ls -l ~/.local/share/gnome-shell/extensions/opencode-limits@malyshevio.github.io  # symlink again
```

**Dev loop:** `pack.sh` runs directly; the smoke runs in the headless
harness. No extension JS changes expected.

---

### S8 — M2 acceptance sweep + log hygiene + torture

**Target files:** none (verification + this file's checkboxes; the coder
reports results, the planner records the verdict)

**Implementation notes:**

1. Walk the ROADMAP M2 acceptance paragraph bullet by bullet with fresh
   evidence (one throwaway harness run consolidating everything):
   - **(a) "with a valid key, all three bars match the Console values"** —
     fresh run: reference `fetchUsage` (in-memory `auth.json` key) → record
     the three percents/statuses/resetsAt (usage numbers are not secrets) →
     enable with `api-key ''` + auto-detect on → Eval the popup (fills,
     suffixes, countdowns, status classes) → assert per bar:
     `fill width === fillWidthStyle((100 - percent)/100)`, suffix
     `=== (100 - percent) + '% left'`, countdown matches
     `formatCountdown(resetsAt)`; status class `ok`/`limited` matches.
     (The Console shows the same `/usage` numbers — research UX mapping.)
   - **(b) "expired key shows a clear key expired/invalid state"** — two
     evidences: (i) live end-to-end with `api-key` = `dummy-invalid-key-m2`
     → popup shows `Key expired or invalid` (screenshot + Eval `_state`); (ii)
     in-memory probe of the legacy `account.json` key through
     `UsageClient.fetchUsage` → `auth-expired` with `errorCode
     api_key_expired` (status + code only in the transcript), matching the
     legacy hint variant rendering (`_renderError('auth-expired',
     'account-json')`).
   - **(c) "journalctl shows no key material"** — the redaction-safe python
     count (patterns built in memory from `auth.json`, `account.json`,
     `service.json` values) over `journalctl --since '<sprint window>'` for
     `/usr/bin/gnome-shell` + `/usr/bin/gjs` **and** over all harness
     transcripts/logs → must be **0** everywhere; plus
     `grep -c dummy-invalid-key-m2` = 0 in journal outside `gsettings-raw:`
     echoes; plus zero `JS ERROR` mentioning the extension.
   - **(d) "polling stops cleanly on disable (no orphan sources)"** —
     enable→disable ×5 with the timer armed; after every disable: leak sweep
     (`stateObj._indicator === null`, no `opencode-limits*` actors on the
     stage), `GetExtensionErrors` `(@as [],)`; source/signal inventory grep
     pairs every `timeout_add`/`connect` with a removal in `disable()`;
     fetch counter frozen (no fetch after disable: the throwaway shell log
     gains no request-related lines after the final disable); zero
     `JS ERROR`.
2. Test-data reset: `api-key ''`, `key-auto-detect true`,
   `polling-interval 300` (gsettings + `dconf read` empty/true/300), dev
   symlink intact, repo tree clean (harness scripts stay in
   `/tmp/opencode/s8/`).
3. Paste the four-bullet evidence table into "Coder feedback" for the
   planner's verdict (S8-of-sprint-001 format).

**Acceptance criteria:**

- [x] All four ROADMAP M2 acceptance bullets have recorded passing evidence
      in one table.
- [x] 5× timer-armed toggle: no leftovers, no errors, no orphan sources
      (per note 1(d)).
- [x] Redaction-safe key-leak counts are 0 across journal + harness logs for
      the whole sprint window; `dummy-invalid-key-m2` count 0 in journal.
- [x] Test values reset; checkboxes S1–S8 all marked (or blockers listed).

**Verification (runnable):** the commands in notes 1–2 (each sub-check has
its runnable form from S4–S6); final summary pasted into "Coder feedback".

---

## Dev loop (per task)

| Task | Files touched | Reload path |
|---|---|---|
| S1 | `lib/usage.js`, `tests/` | `gjs -m tests/usage-test.js` — no shell at all |
| S2 | `lib/keys.js`, `tests/` | `gjs -m tests/keys-test.js` — no shell at all |
| S3 | `lib/client.js`, `tests/` | `gjs -m tests/client-live-test.js` — no shell (live one-shot calls) |
| S4 | `extension.js` (+ uses lib) | **Headless fresh-process harness per JS edit** (ESM cache: new shell process reads `extension.js` + `lib/`) |
| S5 | `extension.js`, `stylesheet.css`, schema | JS → harness per edit; schema → `install-dev.sh` recompile first; pure-CSS tweaks → `./scripts/reload.sh` |
| S6 | `extension.js` | Harness per JS edit; the 70 s timer test is one harness run |
| S7 | `scripts/pack.sh` (maybe) | Run `pack.sh` directly; zip smoke inside the harness |
| S8 | — | Mixed: one consolidating harness run + read-only `journalctl` queries |

Log watching throughout (real session, read-only):
`journalctl -f -o cat /usr/bin/gnome-shell | grep -E 'opencode|JS ERROR'`
(plus `… /usr/bin/gjs` for prefs noise).

## Risks / open questions

1. **`key-auto-detect` schema key is a scope deviation (S5)** — needed to
   test the `none` state without touching read-only key files. Ratify or
   propose an alternative; the coder flags it and proceeds (S1 precedent for
   small deviations).
2. **Service-source path correction** — the code uses
   `~/.local/state/opencode/service.json` (machine-verified) while
   `docs/research/opencode-api.md` still says `~/.config/opencode/service.json`.
   Research docs are planner-owned: the planner must merge the "Machine
   facts" section into the research doc. Until then the code + this plan are
   the source of truth for the path. If a future OpenCode version moves the
   state file again, `resolveKey` falls through gracefully (source `none` /
   `account-json`) — degradation, not breakage.
3. **Live 403 EntitlementError is unreachable here** (CF 1010 masks
   non-Go keys; no valid non-Go `oc_sk_` key available). The `entitlement`
   state is covered by the research-documented body fixture + the
   `_renderError` seam; a real 403 remains a manual check if the user ever
   has a non-Go key. Do **not** classify CF 1010 as entitlement.
4. **Rolling-window drift** during the S4/S8 live comparison (the 5-hour
   `percent` can change between the reference fetch and the popup read):
   retry-once rule; if it still mismatches, record both values and report —
   do not fudge the comparison.
5. **UA/Cloudflare fragility** — if Cloudflare starts blocking our explicit
   UA (or libsoup TLS fingerprint), live tests fail with
   `error code: 1010` bodies. Mitigation: the classifier maps them to
   `http-error` (visible state, no crash); trying alternative UAs is a
   planner/orchestrator decision (never silently rotate UAs).
6. **Async completion after `disable()`** — every `await` continuation must
   re-check `this._indicator` before touching actors and swallow
   `cancelled` errors; a stray update after destroy is the classic crash.
   The S6/S8 torture is the detector.
7. **Timer test duration vs politeness** — the 70 s firing test is the only
   sub-5-minute-interval live polling in the sprint; total live request
   budget stays under ~25 one-shots. If the budget is at risk, cut the S4
   reference fetch (S8's covers acceptance (a)) and note it.
8. **`resetsAt` semantics before the rolling window starts** (research open
   question) — treated uniformly as a countdown; if the value looks like
   "+5 h from first fetch", M4 may relabel it ("window not started").
9. **EGO minimalism** — `lib/` code must stay small, commented only with
   "why", no prompt artifacts; every line must be justifiable (M5 review).
10. **`tests/` must never ship** — pack root is `extension/`; the S7 audit
    guards this. Fixtures contain dummy keys only.
11. **Style knobs deferred to M4** (from S5 findings B/C): bar height floor,
    `-st-accent-color` theming, backoff on 429/5xx, tooltips. Do not pull
    them into M2 tasks.

## Coder feedback / blockers (coder fills during execution)

- S1: done. Created `extension/lib/usage.js` (pure ESM, zero introspection
  imports, zero output) with `parseUsage`, `remainingPercent`,
  `formatCountdown`, `classifyResponse`, `classifyTransportError`,
  `statusHint` (+ `fillWidthStyle`, see note a) and `tests/usage-test.js`
  (44 assertions, fixtures synthetic and key-free). **Verification:**
  (1) `gjs -m tests/usage-test.js` → exit 0, `ALL PASS`; 44 `PASS <name>`
  lines cover the 6 countdown cases (fixed clock `2026-12-10T12:00:00Z` incl.
  missing/unparseable → `unknown`), the 5 `remainingPercent` cases (clamps
  150→0, −5→100), `parseUsage` on the exact research 200 sample (percents
  30/100/50, statuses `ok`/`rate-limited`/`ok`) + 4 throw cases (missing
  `usage`, missing window, non-numeric `percent`, invalid JSON), one kind per
  classify mapping-table row incl. the `classifyTransportError` rows
  (`network-error`, `cancelled`), all 9 status-hint strings from the state
  table (legacy `account-json` variant with em dash, both `network-error`
  variants), and `fillWidthStyle`'s `width: 7em`-style strings. Failure path
  spot-checked: an uncaught throw exits 1.
  (2) Purity grep `grep -nE "gi://|console\.|\.log\("` over `usage.js` → no
  hits (an early draft tripped it via a comment literally spelling `gi://` —
  reworded; the grep is byte-literal over comments too). Error messages never
  echo body content.
  (3) Import smoke: `/tmp/opencode/s1/import-smoke.js` under bare `gjs -m`
  imports the module standalone → `IMPORT-SMOKE-OK exports=7` + one
  behavioral probe per export family (gjs ESM needs `file://` URLs for
  absolute imports). **Notes for the planner (nothing blocking):**
  (a) `fillWidthStyle` is an extra export beyond the plan's S1 export list
  (included per the orchestrator's shared-seam brief for S4/S8): byte-identical
  to M1's helper in `extension.js` (trailing `.0` trimmed → `width: 7em`).
  `extension.js` untouched; S4 may import it and drop the local copy — drop
  the export if unwanted, nothing depends on it yet.
  (b) The "exact research 401 body" fixture is the research doc's elided
  string verbatim (`…"code":"api_key_expired",...}}`), which is not strict
  JSON: used as-is and asserted for kind `auth-expired` only. `errorCode` is
  kept only when the body parses and `error.code` is a string (asserted on a
  complete 401-body fixture → `api_key_expired`) — matches "keep errorCode if
  error.code readable".
  (c) `statusHint` returns the hint string only (plan wording: "the exact hint
  strings"); the state table's primary labels are not exported — S5 will need
  them somewhere (local map in `extension.js`, or a follow-up export if the
  planner prefers).
  (d) `classifyTransportError(e, cancelled)` takes the explicit boolean
  (plan's "decide simply"); `e` rides along for signature symmetry only.
  (e) `formatCountdown` drops zero components outside the tabulated cases
  (`2d`, `2h` for 2d 0h / 2h 0m) — deterministic, flagged for the verdict.
- S2: done. Created `extension/lib/keys.js` (ESM, **zero introspection
  imports** — even purer than the plan's minimum: the file/HTTP IO is behind
  injectable seams `readFile(path) -> string|null` and `fetchJson(url,
  {headers, timeoutMs, cancellable}) -> {status, bodyText}`, so the module runs
  under bare `gjs -m` exactly like `usage.js`; the extension passes a
  GLib-backed `readFile` and `UsageClient.fetchJson` in S4) exporting
  `resolveKey({getSettingsValue, getAutoDetect, dataDir, stateDir, fetchJson,
  timeoutMs, readFile, cancellable})` and `SOURCES` (frozen tag constants) +
  `tests/keys-test.js` (40 assertions) + `tests/fixtures/keys/` (13 fixture
  trees, dummy keys only). **Chain:** settings → `auth.json`
  (`.["opencode-go"].key`) → local service (`stateDir/opencode/service.json`,
  Basic `base64('opencode:'+password)`, first
  `integrationID==='opencode-go' && active===true && value.type==='key'`
  match) → legacy `account.json` (`accounts[active["opencode-go"]].credential.key`,
  source tag `account-json` = the legacy flag `statusHint` keys off — asserted
  in-test via the em-dash hint string) → `none`. **Verification:**
  (1) `gjs -m tests/keys-test.js` → exit 0, `ALL PASS`, 40 `PASS` lines
  covering every note-4 bullet: 5-step priority chain (settings wins with the
  chain provably untouched — 0 file reads / 0 fetches; auth-json; service;
  account-json; missing-files `none`); `key-auto-detect=false` (only
  settings/none possible, chain skipped entirely — 0 reads/fetches) incl. the
  defensive ON default when the getter throws or returns undefined (S5 note
  below); the 5-entry live-shape service fixture (two `cloud_ru` duplicate
  integrationID w/ different `active`, `opencode` oauth entry with empty key,
  `openrouter`, one `opencode-go`) selects the `opencode-go` active key, with
  the Basic header checked against a precomputed fixture constant (value never
  printed) and the URL normalized (`…:43123/` → `…:43123/api/credential`);
  `opencode-go` inactive / empty-key / non-200 / transport-throw / non-JSON
  body / `data`-not-array all fall through to `account-json`; legacy fallback
  resolves `accounts[active["opencode-go"]]` and a dangling active pointer
  falls through to `none`; malformed JSON in each of the three files falls
  through with no throw; wrong-type and empty key strings skip their source;
  missing `readFile`/`fetchJson` injections throw (programming errors, not
  environment state). (2) Live spot-check `gjs -m tests/keys-test.js --live`
  → `source=auth-json keylen=51` + `ALL PASS`, exit 0 (exactly the plan's
  note-5 expectation); scratch-script variant
  `/tmp/opencode/s2/live-smoke.js` (outside the repo, `file://` import per S1
  feedback) → same `source=auth-json keylen=51`, `SMOKE-OK`. Neither prints
  the key. (3) Redaction-safe leak check (python, patterns built in memory
  from real `auth.json`/`account.json`/`service.json` values incl. the base64
  Basic credential, counts only) over the captured fixture/live/scratch
  outputs → 0 hits everywhere (7 patterns). (4)
  `grep -nE "console\.|\.log\("` over `keys.js` → no hits (`NO-LOG-OK`;
  S1-style purity grep incl. `gi://` → `PURE-OK`); S1 regression
  `gjs -m tests/usage-test.js` → `ALL PASS` (note: gjs `console.log` writes
  to **stderr** — harmless, but stream-redirect greps must include `2>&1`).
  **Notes for the planner (nothing blocking):**
  (a) `readFile`/`cancellable`/`SOURCES` are additions to the plan's
  signature. The plan says "a `gi://`-free module is preferred; if Gio file
  reads are used… keep it testable via injected paths" — I took the pure
  route: `readFile` is the small injectable IO seam (the extension wires a
  GLib-backed reader in S4, ~5 lines), so `keys.js` itself has no `gi://`
  imports at all and the fixture test needs no fixture-dir Gio plumbing
  beyond the reader. `timeoutMs` defaults to 2000 (the plan's "~2 s").
  (b) `key-auto-detect` defensive read, S5-relevant: `getAutoDetect()` that
  **throws or returns non-boolean** is treated as ON (`!== false` gate). When
  S5 adds the schema key, the getter can become a plain
  `get_boolean('key-auto-detect')`; until then the extension should pass a
  getter that returns `true` when the schema lacks the key. Note the shape
  matters: GLib's `get_boolean` on a missing key returns `false` — which
  would silently disable auto-detect — so the S4/S5 wrapper must check key
  existence (`settings.settings_schema.has_key('key-auto-detect')`) or
  hardcode `true`, not blindly call `get_boolean`.
  (c) Extra hardening beyond the plan: the service `url` must be a loopback
  `http(s)://127.0.0.1|localhost|[::1](:port)?` URL before any request is
  made (the Basic credential must never leave the machine — a corrupted
  `service.json` could otherwise point the fetch at an external host).
  Covered by `service-nonloopback-refused`/`-no-request` fixtures. Non-loopback
  or unparseable URLs fall through silently.
  (d) Fixture tests never print key values either: assertions report
  `source=…, keylen=N` only (passwords/headers/values withheld even on
  failure — `FAIL … expected source=X keylen=N`). Fixture keys are dummies
  (`fixture-key-*`) but still never echoed. `tests/fixtures/keys/` holds 13
  tiny trees (`full`, `no-auth`, `only-account`, `missing` [synthetic
  nonexistent], `malformed-{auth,service,account}`, `empty-key-auth`,
  `wrong-type-auth`, `account-dangling`, `service-nonloopback`, plus the
  shared valid files); nothing there can end up in the pack (pack root is
  `extension/`).
  (e) In the service-response scan, a matching `opencode-go` entry with an
  empty key is skipped and the scan continues to later entries before falling
  through to the next source (arguably stricter than "first match wins" —
  safe either way, flagged for the verdict).
- S3: done. Created `extension/lib/client.js` (Soup 3 `UsageClient`) and
  `tests/client-live-test.js` (16 assertions + the 5 `RESULT` lines).
  **Surface (per plan):** `new UsageClient({baseUrl, userAgent, timeoutSec})`
  creates one `Soup.Session` (`timeout: 30`) and a client-lifetime
  `Gio.Cancellable`; `fetchUsage(key, cancellable)` → `{kind: 'ok',
  httpStatus, usage}` (via `parseUsage`) or the verbatim `classifyResponse`
  shape `{kind, httpStatus, errorCode?}` or `{kind: 'network-error' |
  'cancelled'}` (via `classifyTransportError`); `fetchJson(url, {headers,
  timeoutMs, cancellable})` → raw `{status, bodyText}` for `keys.js`'s local
  service call; `destroy()` (`session.abort()` + cancel, idempotent). Explicit
  `User-Agent: opencode-limits/0.1 (gnome-shell-extension)` on every request
  (never libsoup's default — CF 1010 rule). **Verification:** (1)
  `gjs -m tests/client-live-test.js` → exit 0, 16 `PASS`, `ALL PASS`, five
  RESULT lines exactly as the acceptance lists them: `200-case: http=200
  kind=ok rolling=0 weekly=49 monthly=74` (live percents, not secrets; the
  resolver gave `source=auth-json keylen=51`), `401-case: http=401
  kind=auth-expired code=api_key_expired` (legacy `account.json` key,
  keylen 67), `network-case: kind=network-error` (injected base URL
  `http://127.0.0.1:1`), `cancel-case: kind=cancelled destroy=no-pending`,
  `ua-check: kind=ok ua=opencode-limits/0.1 (gnome-shell-extension)`.
  (2) Static greps: `grep -n 'User-Agent'` → UA-OK (2 hits),
  `grep -nE "console\.|\.log\("` over `client.js` → no hits (NO-LOG-OK; no
  logging at all, so no Authorization/Basic/key/password can reach a log);
  `usage.js`/`keys.js` purity regression → PURE-OK and both prior suites
  still `ALL PASS`. (3) Redaction-safe leak check (python; 7 secret patterns
  built **in memory** from the real `auth.json`/`account.json`/
  `service.json` `key`/`password` values incl. the derived base64 Basic
  credential; counts only) over the captured test output + `/tmp/opencode/s3/`
  scratch + `client.js` + `client-live-test.js` → **0 everywhere**; the dummy
  literal `dummy-key-client-test` appears 0 times in the output. (4) Packaging
  sanity: `./scripts/pack.sh` → `lib/ shipped via --extra-source=lib` +
  `OK: zip audit passed`, zip lists `lib/{usage,keys,client}.js` and nothing
  from `tests/`; plain `gnome-extensions pack extension/` still exits 0 (zip
  without `lib/` — the accepted M2 behaviour). **Notes for the planner
  (nothing blocking):** (a) Additive result fields beyond the plan's literal
  shape: the `ok` result also carries `httpStatus`, and transport errors are
  `{kind}` only (no `httpStatus` — none exists). (b) Two defensive rules,
  S2's "programming errors throw" precedent: `fetchUsage` with an
  empty/non-string key throws before any IO; after `destroy()`,
  `fetchUsage` returns `{kind: 'cancelled'}` (and `fetchJson` throws) without
  touching the network — this is also what makes "destroy leaves no pending"
  observable and keeps S4's disable-race cheap. (c) Per-request
  `Gio.Cancellable` internally: the caller's cancellable, the client-lifetime
  one (cancelled by `destroy()`) and an optional per-request `timeoutMs`
  (`GLib.timeout_add` + cancel — libsoup3 has no per-message timeout) each
  abort just that request; destroy-time failures classify as `cancelled`
  ("render nothing"). (d) UA check is a local `Soup.Server` echo on
  `127.0.0.1` (ephemeral port) through `fetchJson` — the wire request proves
  the header end-to-end with zero `opencode.ai` traffic (note-3 compliant);
  the live 200 additionally proves Cloudflare accepts the UA. GJS gotcha for
  the harness scripts: the request handler receives a **`Soup.ServerMessage`**
  (`get_request_headers()` / `set_status(code, null)` / `pause()`), not a
  `Soup.Message`, and a handler that returns without `pause()` is finalized
  immediately — that bit the first run's destroy case (see (f)). (e)
  "destroy() leaves no pending" evidence: a `/slow` handler holding a paused
  message; `destroy()` mid-flight → the promise rejects with a genuine
  `Gio.IOErrorEnum.CANCELLED`; post-destroy `fetchUsage` → `cancelled` with
  zero IO; `destroy()` twice OK; process exits 0 promptly. (f) Politeness
  accounting: **two** full test runs during development (run 1 had one
  local-only failure — the unpinned `/slow` message — fixed with `pause()`);
  live `opencode.ai` traffic ≈ 6 one-shots (2× [200, 401] + 2× cancellations
  aborted before a response), no loops — above the "~4" dev-table estimate
  but inside the sprint budget; network-error/UA/destroy cases cost zero
  external requests. (g) Style deviations flagged for ratification: the test
  uses `print()` (stdout) instead of S1/S2's `console.log` (stderr with the
  `Gjs-Console-Message:` prefix) for clean evidence capture, and failures
  accumulate and throw once at the end (so one bad case cannot hide the
  evidence of the other live one-shots) instead of throwing immediately.
  (h) The live-200 `percent` range assertion (plan: values in 0–100) held
  today (0/49/74); if the API ever reports >100 for a rate-limited window
  (usage.js clamps for display), that assertion is the first thing to
  revisit — reported as data-vs-plan drift, not silently loosened. (i) The
  test's resolver injection models "no manual key" (`getSettingsValue: () =>
  ''`, `getAutoDetect: () => true`) with real dirs and a GLib-backed
  `readFile`; the chain stops at `auth.json` so the local-service fetch seam
  stays unexercised live (covered by S2 fixtures + S4 wiring).
- S4: done. `extension/extension.js` now fetches and renders live usage;
  `extension/stylesheet.css` gained the two status-color classes. **Wiring:**
  `enable()` creates one `UsageClient` (Soup session + 30 s timeout inside),
  one shared `Gio.Cancellable`, `this.getSettings()`; the M1 indicator/rows are
  kept (3 × `PopupBaseMenuItem({reactive:false})` with ornament, title, track,
  fill, suffix — each row now carries a fourth child, the countdown
  `St.Label`). `async _refresh()` = `resolveKey` (settings getter → real
  `GLib.get_user_data_dir()`/`get_user_state_dir()`, GLib-backed `readFile`,
  `client.fetchJson` seam, shared cancellable) → `client.fetchUsage` →
  `_renderUsage(model, source)` on `ok`, else `_renderError(kind, source)`;
  the indicator captured at entry is the liveness token (`this._indicator !==
  ind` after every `await`, `cancelled` renders nothing). `_renderUsage` per
  window (`rolling`→`5-hour`, `weekly`→`Weekly`, `monthly`→`Monthly`): fill
  inline `fillWidthStyle(remainingPercent(percent) / 100)` (shared helper, M1
  strings), suffix `${remaining}% left`, countdown `resets in
  ${formatCountdown(resetsAt, Date.now())}`, fill class
  `opencode-limits-bar-fill` + `opencode-limits-status-{ok,limited}` via
  `set_style_class_name`. `_renderError` is the S4-minimal **keep-or-zero**
  seam: with `_lastModel` set the bars stay, otherwise fills become
  `fillWidthStyle(0)` (`width: 0em`), suffix/countdown `–`. `enable()` starts
  `_refresh().catch(() => _renderError('network-error','none'))` (no unhandled
  rejection). `disable()` stays synchronous: cancel cancellable, destroy
  client, null settings/rows/state, destroy indicator. `lib/` untouched;
  imports are relative ESM (`./lib/{usage,keys,client}.js`).
  **Verification (throwaway headless fresh-process harness, run 2 green;
  scripts + logs `/tmp/opencode/s4/`, user session never touched):**
  (1) Live end-to-end with `api-key` empty (auto-detect on; Eval payload
  `s4-eval.raw/json`): `_state = {kind:"ok", source:"auth-json"}`,
  `_fetchCount = 1`, `_lastFetchAt` set, model percents 0/50/75 (statuses
  ok/ok/ok), fills exactly `["width: 10em","width: 5em","width: 2.5em"]`,
  suffixes `["100% left","50% left","25% left"]`, countdowns
  `["resets in 4h 47m","resets in 3d 14h","resets in 2d 23h"]`, classes
  `opencode-limits-bar-fill opencode-limits-status-ok` ×3, rows
  `St_Icon|St_Label:5-hour|St_Bin|St_Label:100% left|St_Label:resets in 4h 47m`
  (same shape for Weekly/Monthly — M1 layout kept, countdown appended),
  `itemCount = 4`, action `Preferences`.
  (2) Static/oracle (`oracle.js`, shared `usage.js` helpers, plain `gjs -m`):
  `ORACLE-ALL-PASS`, 20 `PASS` lines — per bar fill width `===`
  `fillWidthStyle(remaining/100)`, suffix `===` `${remaining}% left`, status
  class, countdown `===` `resets in `+`formatCountdown(resetsAt, now − {0,1,2}
  min)` (staleness window), row shape; plus state/source/fetch-count/item-count
  and the action label. `gjs -m tests/usage-test.js` and
  `gjs -m tests/keys-test.js` regressions still `ALL PASS`.
  (3) Live cross-check in the same run (`reference.js`, in-memory `auth.json`
  key, percents only): popup 0/50/75 vs live 0/50/75 → `REF-MATCH` (no
  retry needed; both statuses ok).
  (4) `GetExtensionErrors` `(@as [],)` while enabled and after disable;
  `statusArea[uuid]` `undefined` after disable; throwaway shell log
  `JS ERROR` count **0** (4 `opencode-limits` lines = 2 enable/disable pairs).
  (5) Redaction-safe leak count (`leakcheck.py`, 4 patterns built in memory
  from `auth.json`/`account.json`/`service.json` values incl. the derived
  Basic credential, counts only) over the harness transcript, shell log, ref
  stderr, Eval payloads and CSS colour probe → `LEAKCOUNT patterns=4 hits=0`.
  (6) CSS-only status-class tweak: temp `.opencode-limits-status-ok`
  `#3584e4 → #00ff00`, literal `./scripts/reload.sh` → `OK: disabled` /
  `OK: enabled` / `(@as [],)` / `OK: reload done` (exit 0), then Eval'd theme
  nodes of all three fills `[0,255,0,255]` with class
  `…opencode-limits-status-ok` (hot reload works; no restart);
  `stylesheet.css` restored and `md5sum -c` OK.
  (7) `./scripts/pack.sh` → `note: lib/ shipped via --extra-source=lib` +
  `OK: zip audit passed (5 required entries present, nothing unexpected)`
  (zip also lists `lib/{usage,keys,client}.js`).
  Screenshot `s4-popup.png` (crop `s4-popup-crop.png`): three bars with
  distinct live fill lengths (full / half / quarter), suffixes and countdowns,
  Preferences action.
  **Notes for the planner (nothing blocking):**
  (a) `_renderError` is deliberately minimal in S4 (keep-or-zero only, no
  status row/strings — S5 owns that and can build on the seam). The
  `none` state already reaches `_renderError('none', source)` when the
  resolver yields no key.
  (b) Debug handles: `ind._barFills` kept, added `ind._barSuffixes` /
  `ind._barCountdowns` (label arrays used by the oracle and useful for S8);
  `_lastModel` / `_lastFetchAt` / `_fetchCount` / `_state` are owned by the
  extension and mirrored onto the indicator by `_syncDebug()` (one source of
  truth; the mirrors die with the indicator — S6's throttle should read
  `this._lastFetchAt` on the extension). Bound seams `ind._renderUsage` /
  `ind._renderError` are exposed because Eval cannot `import`; S5's
  `ind._renderError(kind, source)` calls work.
  (c) Auto-detect getter is schema-tolerant per S2 note (b):
  `settings.settings_schema.has_key('key-auto-detect')` else `true`, so S5's
  new key takes effect with no extension.js change.
  (d) `_fetchCount` counts `/usage` requests only (not the local-service
  credential call, not the no-key path); `_lastFetchAt` is stamped when the
  request settles, including error results — matches S6's "≥ 60 s since last
  fetch" throttle wording.
  (e) Politeness: this task used ≈7 one-shot `opencode.ai` requests total
  (2 harness runs × up to 2 enable-refreshes + 1 standalone reference probe);
  the retry-once rule was not needed.
  (f) Harness gotchas for S5/S8 reuse: `org.gnome.Shell.Eval` JSON-encodes its
  return value, so a string return arrives double-encoded (`extract_payload`
  unwraps layers); the screenshot D-Bus signature on 51.1 is
  `Screenshot(b include_cursor, b flash, s filename)` — three params, not the
  two the S4 verification snippet implies.
  (g) Zero `Gtk`/`Adw`/`vertical` in extension.js, no `menu.close` calls,
  comment-aware `async disable` grep prints nothing (sync disable), no key /
  Authorization / password anywhere in a log path — only the two
  `enabled`/`disabled` lines.
- S5: done. Error/no-key states + status row + the `key-auto-detect` schema
  key. **Code:** (1) schema adds `key-auto-detect` (`b`, default `true`,
  ratified), recompiled with `--strict`; (2) `extension.js`: local
  `STATUS_LABELS` map (exact primary strings), `_renderError(kind, source,
  httpStatus)` now lazily creates/reuses the status row
  (`PopupMenu.PopupBaseMenuItem({reactive:false})` + primary/hint
  `St.Label`s, classes `opencode-limits-status-row`/`-error`/`-hint`,
  inserted at menu position 0 above the bars, `visible = false` on
  `_renderUsage`), composes the hint via `usage.statusHint(kind, source,
  httpStatus, hasCachedData)`, and finalizes keep-or-zero: any error with
  `_lastModel` keeps the last bars (a `network-error` then shows
  `Showing last data`; `http-error` keeps `HTTP <code>`), otherwise fills
  `width: 0em` + suffix/countdown `–`; `_refresh` forwards the client's
  `httpStatus`; seam is `_renderError(kind, source, httpStatus)`; debug
  handles `ind._statusRow/_statusPrimary/_statusHint` added; (3) `prefs.js`:
  `Adw.SwitchRow` "Auto-detect API key" bound to `key-auto-detect`
  (`active`, `DEFAULT`); (4) `stylesheet.css`: status-row padding, primary
  `#c01c28`, hint `rgba(128,128,128,1)` (literals only). **Verification
  (throwaway headless fresh-process harness, `/tmp/opencode/s5/`, final green
  run against the final tree after two harness iterations; user session
  untouched):**
  (1) schema: `glib-compile-schemas --strict` → SCHEMA-OK,
  `gsettings get key-auto-detect` → `true`; round-trip false→true and
  `dconf read` → `true`. (2) Pure regressions: `tests/usage-test.js` and
  `tests/keys-test.js` `ALL PASS`; `keys-test --live` →
  `source=auth-json keylen=51`; new real-dir probe
  (`autodetect-off-live.mjs`, read-only, prints source/keylen only):
  `PASS autodetect-off-real-dirs source=none keylen=0 fetches=0` and
  `PASS autodetect-on-real-dirs source=auth-json keylen=51` — OFF really
  skips auth.json/service/account.json with real dirs. (3) Eval seam test,
  all 8 table rows exact (`s5-seam.json`, asserted by `assert-seam.py`):
  none → `No API key configured` / `Set an API key in Preferences`;
  auth-expired/settings → `Key expired or invalid` / `Create a new key in
  the OpenCode Console`; auth-expired/account-json → same primary /
  `Legacy OpenCode login key expired — create a new key` (em dash exact);
  entitlement → `OpenCode Go subscription required` / empty;
  http-error(403) → `Service error` / `HTTP 403`; bad-payload →
  `Unexpected server response` / empty; network-error no cache →
  `Network error` / `Will retry automatically`; network-error cached (after
  `_renderUsage`) → `Network error` / `Showing last data` with bars,
  suffixes and countdowns byte-identical to the ok render. Every error
  snapshot: row visible at menu index 0 (`statusIsFirst`), itemCount 5,
  zeroed bars (`width: 0em`, `–`, `–`); `_renderUsage(lastModel)` →
  `rowVisible=false` with the previous bars restored (screenshot
  `s5-ok-restored.png`). (4) Live end-to-end 401 with
  `api-key=dummy-invalid-key-m2` + auto-detect on → `_state
  {kind:"auth-expired", source:"settings"}`, primary `Key expired or
  invalid`, generic hint, zeroed bars, `_fetchCount=1` (screenshot
  `s5-auth-expired.png`). (5) Local fixture-server phases (two `gjs`
  Soup servers on 127.0.0.1 ephemeral ports, client base URL injected via
  Eval — test-only, no production change; only the dummy key is on the
  wire): 500 body → `http-error` / `Service error` + `HTTP 500`
  (`s5-http-error.png`); 200 junk body → `bad-payload` / `Unexpected server
  response` + empty hint (`s5-bad-payload.png`); `127.0.0.1:1` →
  `network-error` / `Network error` + `Will retry automatically`
  (`s5-network-error.png`), all with zeroed bars. (6) Live no-key:
  `api-key=''`, `key-auto-detect=false` → `_state {kind:"none",
  source:"none"}`, `_fetchCount=0` (no network at all), primary
  `No API key configured`, hint `Set an API key in Preferences`, zeroed
  bars (screenshot `s5-none.png`); restoring auto-detect true + re-enable →
  `ok`, fetchCount 1, fills `10em/5em/2.5em`, suffixes
  `100%/50%/25% left`, no status row. (7) Prefs: `gnome-extensions prefs`
  opens the window on the nested monitor, `s5-prefs.png` shows the
  "Auto-detect API key" `Adw.SwitchRow` in the ON position (bound to the
  true setting; the bind line is in the static grep) + hint; window closes
  cleanly (`prefs-exit=0`; the a11y-registry warning in its log is the
  headless environment, not the extension). (8) Hygiene:
  `GetExtensionErrors` `(@as [],)` while enabled and after disable,
  `statusArea` `undefined` after disable, shell log `JS ERROR` count 0,
  `opencode-limits` lines 8 (enable/disable pairs + fixture phases),
  redaction-safe leak count `patterns=4 hits=0`, dummy literal in journal
  and harness logs 0; `Gtk|Adw|vertical` in `extension.js` 0, comment-aware
  `async disable` grep empty. (9) Packaging: `./scripts/pack.sh` →
  `OK: zip audit passed`; plain `gnome-extensions pack extension/` exits 0
  (zip without `lib/`, the accepted M2 behaviour). Settings restored:
  `api-key` empty, `key-auto-detect=true`, `polling-interval=300`.
  **Notes for the planner (nothing blocking):** (a) `_renderError` gained
  the optional third argument `httpStatus` (needed for the exact
  `HTTP ${code}` hint); the documented Eval seam remains
  `_renderError(kind, source)` for the rows that need no code, and
  `_renderUsage` stays model-only (so a seam-driven restore records source
  `none`; live renders record `auth-json`). (b) Hidden status row keeps its
  last label text (it is always rewritten before being shown again) — no
  stale text can ever be displayed. (c) For the error row the primary and
  hint sit side by side, so long states widen the popup (readable in the
  screenshots; per-your-note polish/theming stays M4). (d) keep-or-zero is
  global (`_lastModel` ⇒ keep), with `Showing last data` only on
  `network-error` per `statusHint`; `http-error` keeps bars but still shows
  `HTTP <code>` — matches note 2. (e) End-to-end entitlement remains
  unreachable live (research risk 3), verified at the seam + S1
  classification; no attempt to fake a 403 was made. (f) Politeness: 3 live
  `/usage` requests total (initial ok, 401, restored ok); none/http/
  bad-payload/fixture phases made zero `opencode.ai` traffic. (g) Harness
  gotcha for S6/S8: `gdbus` applies backslash escapes to `org.gnome.Shell.Eval`
  arguments, so an Eval payload may not contain `\u`/`\x` literals (the JS
  engine then reports "malformed Unicode character escape sequence"). Build
  escaped JSON with `String.fromCharCode(92)` — `/tmp/opencode/s5/eval-*.js`
  and `unwrap.py` are reusable.
- S6: done. Poll timer + refresh-on-open (60 s throttle + in-flight guard) +
  full synchronous teardown in `extension/extension.js` (only file touched).
  **Code:** (1) constants `REFRESH_THROTTLE_MS = 60000` and
  `MIN_POLL_INTERVAL = 60`; enable() initializes `_pollInterval`,
  `_timerId = null`, the three settings-handler ids, `_menuOpenId`,
  `_inFlight = false`. (2) `_armTimer()` removes the old source first, reads
  `Math.max(60, settings.get_int('polling-interval'))`, mirrors the clamped
  value as `this._pollInterval` + `ind._pollInterval`, and arms
  `GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, interval, () => {
  this._refresh().catch(() => {}); return GLib.SOURCE_CONTINUE; })`.
  (3) signals: `changed::polling-interval` → `_armTimer()`; `changed::api-key`
  and `changed::key-auto-detect` → one `_refresh()` (user-driven, gated only
  by the in-flight guard per plan note 2); menu `open-state-changed` (open) →
  `_maybeRefresh()` which skips when `_inFlight` or
  `Date.now() - this._lastFetchAt < 60000`. (4) `_refresh()` now sets
  `_inFlight = true` before its first await, clears it in a `finally` only
  when the captured indicator is still current (a late continuation from a
  previous enable lifetime cannot clear the new one's flag); everything else
  keeps the S4 liveness-token pattern. (5) `disable()` (still synchronous)
  order: `_clearTimer()` (source_remove + null) → disconnect the three
  settings handlers (null ids) → disconnect the menu handler while the
  emitter is alive (null id) → `cancellable.cancel()` + null →
  `client.destroy()` + null → reset `_inFlight`/`_pollInterval`/rows/state →
  `indicator.destroy()` + null. Every id field is `null` after disable.
  **Verification (throwaway headless fresh-process harness,
  `/tmp/opencode/s6/`, final green run `run-final.log`; user session
  untouched; the earlier run had only harness-assertion spacing fixes,
  never a code change):**
  (1) Static/inventory: `node --check` EXT-SYNTAX-OK,
  `glib-compile-schemas --strict` SCHEMA-OK, `gsettings range` → `60 3600`,
  code clamp present (`Math.max(60, …)`); source/signal inventory
  (`s6-inventory.txt`) pairs 4 × `connect` with 4 × `disconnect` and
  `timeout_add_seconds` with `source_remove`;
  `SYNC-DISABLE-OK` (comment-aware grep), `Gtk|Adw|vertical` 0.
  (2) Timer API probe under bare gjs (`s6-timer-api.log`): ticks at 1 s,
  `source_remove(id)` → true, `TIMER-API-OK`.
  (3) Regressions: `tests/usage-test.js` ALL PASS, `tests/keys-test.js`
  ALL PASS, `keys-test --live` → `source=auth-json keylen=51` ALL PASS
  (`client-live-test.js` not re-run: live suite, `lib/` untouched; the
  client's `fetchUsage` path was exercised end-to-end against the loopback
  fixture instead).
  (4) Default-settings enable (one live `/usage` request, auto-detect):
  `_pollInterval = ind._pollInterval = 300`, `fetchCount 1`,
  `state {kind:"ok", source:"auth-json"}`, fills
  `10em/5em/2.5em`, `timerId` armed (`s6-initial.json`).
  (5) Re-arm while enabled: 60 → `_pollInterval 60` (source id 3144),
  120 → `_pollInterval 120` (id 3343), 60 → id 3770 — different ids each
  time, no accumulation (`s6-arm-60a/120/60b.json`).
  (6) Timer firing (`polling-interval 60`, **loopback fixture only**):
  fetch 2 (settings-change refresh, dummy key, source `settings`, fills
  `9em/8em/7em`, suffixes `90/80/70% left`) → timer tick at **elapsed 60 s**
  → fetch 3; `_lastFetchAt` 1796898125455 → 1796898184272 (+58.8 s);
  `ind._fetchCount` mirror 3; fixture log `REQ=1..` corroborates
  (`s6-fetch2.json`, `s6-timer-fired.json`, `s6-fixture.log`).
  (7) Refresh-on-open: open within the throttle → fetchCount unchanged (3);
  rewind `stateObj._lastFetchAt = Date.now() - 61000` (S4 note b: the
  throttle reads the extension field; `ind._lastFetchAt` is only the mirror)
  → open → +1 (4). In-flight: two concurrent `_refresh()` calls → exactly
  +1 (5); two concurrent `_maybeRefresh()` calls (open path) after another
  rewind → exactly +1 (6); fixture requests == fetchCount − 1 live
  (`s6-open-throttled/refetch.json`, `s6-guard.json`,
  `s6-guard-maybe.json`).
  (8) Teardown torture, timer armed: enable→disable ×5 (with
  `api-key=''`, `key-auto-detect=false` so enables make no network calls),
  after **every** toggle `indicatorPresent=false`, `timerId=null`,
  `settingsChangedId/apiKeyChangedId/autoDetectChangedId/menuOpenId=null`,
  `client/cancellable/settings=null`, `inFlight=false`,
  `GetExtensionErrors (@as [],)` (`s6-tort-{1..5}-{en,dis}.json`,
  `s6-errors-{1..5}.txt`); shell log `JS ERROR` count 0; 12
  `opencode-limits` lines = enable/disable pairs + phases.
  (9) Hygiene: redaction-safe leak count `patterns=4 hits=0`;
  `dummy-key-s6-timer` 0 in the shell log and 0 in the since-start journal;
  settings restored (`api-key` empty, `key-auto-detect=true`,
  `polling-interval=300`).
  (10) Packaging: `./scripts/pack.sh` → `OK: zip audit passed`; plain
  `gnome-extensions pack extension/` still exits 0 (zip without `lib/`, the
  M2-accepted behaviour; `s6-plainpack.log`).
  **Politeness:** 2 live `/usage` requests total across the two S6 harness
  runs (initial default-settings fetch; the 60 s timer test and every
  throttle/guard request went to a `127.0.0.1` fixture — strictly better
  than the allowed one live 70 s test). **Notes for the planner (nothing
  blocking):** (a) the throttle reads `this._lastFetchAt` on the extension
  (S4 note b) and the Eval rewind sets that field on `stateObj` directly
  (then mirrors it), rather than `ind._lastFetchAt` as the S6 acceptance
  bullet literally says — the mirror is only a copy, so rewinding it would
  not affect the throttle; recorded here for the verdict wording.
  (b) Settings-change refreshes bypass the 60 s throttle on purpose (plan
  note 2 says "still gate with the same in-flight guard"): editing the key
  in prefs takes effect immediately unless a fetch is already running; the
  60 s floor remains for the open/burst paths. (c) `_inFlight` is the
  guard for *all* callers, including a direct `_refresh()` (the plan's
  "trigger `_refresh()` twice" test therefore passes at the source).
  (d) Delay/interval changes never trigger a fetch, only a re-arm (plan
  note 2); the timer's `SOURCE_CONTINUE` callback keeps one source per
  lifetime, replaced on every re-arm. (e) After the torture loop the
  extension is left disabled and the final settings are restored; the
  "fetch counter frozen after disable" runtime check is deliberately left to
  S8 (runtime source enumeration is not observable via Eval — S8 note 1(d));
  the S6 evidence is `_timerId=null` plus the pairing inventory.
  (f) A sixth fixture request appears after the guard phase: setting
  `api-key: dummy → ''` in the torture setup fires
  `changed::api-key` while auto-detect is still on, so the resolver grabs the
  real `auth.json` key and hits the loopback fixture once more (in-memory
  only, zero `opencode.ai` traffic, leak count 0) — the intended
  settings-change behaviour, just worth knowing for S8 counting.
  (g) dconf is shared with the real session (the extension is enabled there),
  so the settings-based phases would also have poked the user's shell
  one-shot (not directly observable: no journal lines are emitted for
  refreshes): the dummy-key step should have produced a live 401 there, and
  the restore step a normal live fetch — no loops, and the harness restores
  `api-key`/`key-auto-detect`/`polling-interval` at exit (`api-key` empty,
  true, 300). S8 should expect those two one-shots if it runs the same
  harness; the throwaway-shell counts here are unaffected (the in-process
  extension object is separate).
  **Manual checks for the human (real session):** open the popup twice
  quickly (one refresh, second throttled), change "Polling interval" in
  prefs (timer re-arms without a fetch), and disable/enable from
  Extensions (no errors, no stray timer). Harness cannot click the panel,
  so those click-level checks stay manual.
- S7: done. Packaging for M2. **Code: `scripts/pack.sh` only** (two audit
  additions + output text; `extension/`, `tests/`, README, research untouched).
  (1) The expected no-op held: the S7-non-empty gate flipped on by itself —
  `--extra-source=lib` is applied because `extension/lib/` is non-empty, and
  the existing whitelist already accepts `lib/*`. (2) **Negative-check gap
  found and closed** (the plan did not anticipate it): the required-entry list
  and whitelist can see `lib/*` entries but never *require* them, so a module
  that silently fails to ship would pass the old audit. Added a minimal,
  dynamic tree-vs-zip check: every file under `extension/lib/` must appear as
  `lib/<relpath>` in the zip (gated on the tree, not on `LIB_SHIPPED`, so a
  disabled `--extra-source=lib` also fails). No hardcoded module list, so
  future `lib/` files are covered automatically. (3) Plain-pack behaviour is
  now recorded in the script output itself (a `warning:` line: plain
  `gnome-extensions pack extension/` omits `lib/` and produces a zip that
  cannot load; `./scripts/pack.sh` is the supported path) and the install
  reminder was corrected (see finding A). **Verification (throwaway headless
  fresh-process harness, `/tmp/opencode/s7/`, final green run `run2.log`;
  user session untouched; `HARNESS-FAILS=0`):**
  (1) `./scripts/pack.sh` → exit 0, `note: lib/ shipped via --extra-source=lib`,
  the plain-pack warning, `OK: zip audit passed (5 required entries present,
  nothing unexpected)` (`pack.log`). (2) Zip listing (`zip-listing.txt`,
  `ENTRYCOUNT 10`, `ZIPSET-OK`): `metadata.json`, `extension.js`, `prefs.js`,
  `stylesheet.css`, the schema XML, `schemas/` dir entry, `lib/` dir entry,
  `lib/{usage,keys,client}.js`; `UNEXPECTED none`, `MISSING-LIB none`, no
  `tests/`, no editor droppings, no `gschemas.compiled` (optional; install
  auto-compiles). (3) **Negative checks, both loud** (`neg-flag/`,
  `neg-shim/`): (a) the classic bug — `--extra-source=lib` removed from a
  repo copy's `pack.sh` (patch in `neg-flag/patch.txt`) → exit 1,
  `FAIL: zip audit: lib/ files missing from the zip (…)`; (b) a PATH shim
  that runs the real packer and then silently deletes `lib/keys.js` from the
  zip → exit 1 with `- lib/keys.js` in the failure list. (4) Plain pack
  evidence (`plainpack/`): `gnome-extensions pack --out-dir=… extension/`
  exits 0 but the zip lists 5 source entries + `schemas/` and **no `lib/`** —
  accepted for M2, `PLAIN-PACK-OMITS-LIB`; README's "plain pack must work"
  line is stale (planner-owned, not edited) → planner note (b). (5) **Zip
  install smoke from the installed copy** (`inner.log`, `s7-zip-*.json`,
  `s7-errors-*.txt`, `installed-lib.txt`, screenshot `s7-zip-popup.png`):
  installed `dist/` zip in the throwaway session, started a fresh headless
  shell, `enable` exit 0; Eval shows `dir =
  /home/god/.local/share/gnome-shell/extensions/<uuid>` (a real dir, not the
  symlink — the shell really loaded the installed copy and its `./lib/*.js`
  ESM imports; `installed lib/` = real files identical to the repo modules,
  no symlinks), `state {kind:"ok", source:"auth-json"}`, `fetchCount 1`,
  live percents 0/50/75, fills `10em/5em/2.5em`, suffixes
  `100%/50%/25% left`, countdowns `resets in 4h 8m / 3d 13h / 2d 22h`, item
  count 4, timer armed; `GetExtensionErrors (@as [],)` while enabled; popup
  screenshot shows the three live bars + Preferences; `disable` exit 0 →
  `indicatorPresent=false`, `stateObj._indicator=null`, `timerId=null`,
  errors still `(@as [],)`, shell log `JS ERROR` count 0 (`opencode-limits`
  lines 2 = enable/disable pairs). Dev symlink restored afterwards:
  `RESTORE-OK` + `ls -l` shows the symlink to the checkout. (6) Hygiene:
  redaction-safe leak count `LEAKCOUNT patterns=4 hits=0` over all S7 logs,
  JSON/raw Eval payloads and listings; `journal dummy-s7 count: 0`; pure
  regressions `tests/usage-test.js` and `tests/keys-test.js` both
  `ALL PASS`. Settings left as found (`api-key` empty, `key-auto-detect`
  true, `polling-interval` 300). Live traffic this task: 2 one-shot `/usage`
  requests in the final smoke run (startup auto-enable + explicit enable).
  **Finding A — dangerous install behaviour, read this:** installing a zip
  while the extension dir is the dev **symlink** emptied the symlink's target
  (the repo's `extension/`, all 8 files) and then failed
  (`Can't recursively copy directory`, exit 2) on `gnome-extensions` 51.1.
  This contradicted S7-of-sprint-001's "install replaces the symlink" note and
  the plan's step-3 wording; the first smoke run hit it and the checkout was
  restored **byte-identically** from this task's `dist/` zip (8/8 content
  comparisons `SAME`, `gschemas.compiled` recompiled, symlink restored, repo
  file count 9, real session unaffected: 0 `JS ERROR` since). The failure is
  reproducible in isolation (`/tmp/opencode/s7/xdgtest`, `xdgtest2` with
  `XDG_DATA_HOME` in temp: 9 target files → 0 after install, exit 2, symlink
  gone). Mitigation shipped in `pack.sh` output: **unlink the dev symlink
  (`rm -f <extdir>`) before installing**; the harness now does exactly that
  and the smoke passes. Planner action: merge into
  `docs/research/gnome-shell.md` §7 (the current "install replaces the dev
  symlink; `rm -rf` the dir before restoring" note is unsafe as written) and
  consider a wording fix in sprint-001-style plans. **Notes for the planner
  (nothing blocking):** (a) the audit's new check is dynamic and needs GNU
  `find -printf` (Linux-only repo scripts, like the rest of the harness).
  (b) README packaging/dev wording is stale for M2 (plain pack now yields a
  broken zip; the supported path is `pack.sh`) — planner-owned, recorded
  here only. (c) The zip contains bare `schemas/` and `lib/` directory
  entries in addition to the 10 listed paths; the audit's whitelist allows
  `lib/` only when it is deliberately shipped (S7-C ratified), so
  acceptance bullet 2 reads as "5 required + 3 `lib/*.js` + directory
  entries + optional `gschemas.compiled`". (d) No `extension/`, schema,
  metadata or test changes were needed for M2 packaging; the `lib/` gate and
  whitelist behaved as designed. **Manual checks for the human:**
  `./scripts/pack.sh` prints the plain-pack warning; installing the zip by
  hand must start with `rm -f
  ~/.local/share/gnome-shell/extensions/opencode-limits@malyshevio.github.io`
  (never install over the symlink) and end with `./scripts/install-dev.sh`;
  after that, open the popup once to confirm the live bars from the repo
  copy again (no re-login needed — the symlinked extension is already
  loaded).
- S8: done. M2 acceptance sweep — **evidence only, no product code** (the only
  file changed is this sprint file). Harness `/tmp/opencode/s8/`
  (`run.sh` → `inner.sh` inside one throwaway `dbus-run-session` headless
  shell; user session untouched; scripts never live in `scripts/`).
  **Final green run:** 2026-12-10 15:53:49 +05:00, `HARNESS-FAILS=0`,
  **138 `PASS` lines, 0 `FAIL`**, `opencode-limits` shell-log lines 20
  (= 10 enable/disable pairs), shell-log `JS ERROR` 0. Run 1 had three
  harness-assertion bugs only (see note b) and no product change was needed;
  `s8-output-run1.log` kept.

  **ROADMAP M2 acceptance — one table, four bullets:**

  | # | ROADMAP M2 acceptance bullet | Verdict | Evidence (final run) |
  |---|---|---|---|
  | a | with a valid key, all three bars match the Console values | **PASS** | See A below: popup model == fresh reference `/usage` fetch (the same numbers the Console dashboard shows, per the research UX mapping), and every bar/field == its model. |
  | b | expired key shows a clear "key expired/invalid" state | **PASS** | Cold-start live 401 → `Key expired or invalid` + exact hints, zeroed bars; legacy probe `auth-expired code=api_key_expired`. |
  | c | `journalctl` shows no key material | **PASS** | Redaction-safe scan (4 in-memory patterns, counts only): 0 hits in the full-window journal, in all sprint evidence and in the repo. |
  | d | polling stops cleanly on disable (no orphan sources) | **PASS** | 6 timer-armed toggles + in-flight cancel + 70 s watch: timer source gone from the main context after every disable, no actors, no errors, counters frozen. |

  **A) (a) live bars vs a fresh reference fetch.** Throwaway shell, `api-key
  ''` + auto-detect on → startup `enable()` fetched live: `_state
  {kind:"ok", source:"auth-json"}`, `fetchCount 1`, `itemCount 4` (status row
  hidden, `rowIndex -1`). Model: rolling `percent 1 status ok`
  `resetsAt 2026-12-10T14:41:54Z`, weekly `50/ok/2026-12-14T00:00:00Z`,
  monthly `75/ok/2026-12-13T09:14:42Z`; fills `["width: 9.9em","width: 5em",
  "width: 2.5em"]`, suffixes `["99% left","50% left","25% left"]`,
  countdowns `["resets in 3h 48m","resets in 3d 13h","resets in 2d 22h"]`,
  classes `opencode-limits-status-ok` ×3. Reference fetch 1.8 s later
  (`/tmp/opencode/s8/reference.js`, same resolver chain, in memory):
  **identical** percents/statuses/`resetsAt` for all three windows →
  `COMPARE-SUMMARY drift=0 renderFails=0`, 15 PASS lines (3 reference-match +
  fill/suffix/countdown/class per bar), compare exit 0; the retry-once rule
  was not needed. Opening the popup right after the fetch left `fetchCount`
  at 1 (60 s open throttle holds). Screenshot `s8-a-live.png` (2,153,619
  bytes: three distinct live fills + suffixes/countdowns + Preferences).
  **B) (b) expired key.** Cold start with `api-key dummy-invalid-key-m2`
  (+ auto-detect on): `_state {kind:"auth-expired", source:"settings"}`,
  `fetchCount 1` (the real 401 came from `opencode.ai` through client +
  classify + render), primary `Key expired or invalid`, hint `Create a new key
  in the OpenCode Console`, row visible at menu index 0 (`statusIsFirst`),
  `itemCount 5`, bars zeroed exactly (`["width: 0em"]×3`, `["–"]×3`,
  `["–"]×3`), fill classes without a status modifier; screenshot
  `s8-b-auth-expired.png` (2,145,268 bytes). Same live lifetime, seam-only
  second evidence: `_renderError('auth-expired','account-json')` → primary
  unchanged + hint `Legacy OpenCode login key expired — create a new key`
  (em dash exact), then the live state was restored for the record. The
  legacy-key **live probe** is the client suite's 401 case:
  `RESULT 401-case: http=401 kind=auth-expired code=api_key_expired` (the real
  `account.json` key, read in memory; only key length 67 is ever mentioned).
  **C) (c) key-material hygiene.** Patterns built in memory by
  `leakcheck.py` from the real `auth.json` key, `account.json` legacy key,
  `service.json` password and the derived `Basic` credential (4 patterns,
  counts only):
  (1) `journalctl --since '2026-12-10 00:00:00' -o cat
  _EXE=/usr/bin/gnome-shell` → 476 lines, coverage 2026-12-10T10:29:31 →
  15:43:22 (session start; no earlier shell entries today) → **hits 0**;
  (2) same for `_EXE=/usr/bin/gjs` → 0 lines → **hits 0**;
  (3) every text evidence file of the sprint (`/tmp/opencode/s1…s8`: logs,
  JSON, raw Eval payloads, transcripts) → **hits 0**;
  (4) repo sources/docs (`extension/`, `tests/`, `scripts/`, `docs/`,
  README/ROADMAP/AGENTS/CHANGELOG) → **hits 0**.
  `dummy-invalid-key-m2`: **0** in the full-window journal, **0** in the
  harness evidence. `Authorization`/`Bearer` markers: 0 in the throwaway shell
  log, 0 in the journal extract. `JS ERROR`: 0 in the throwaway shell log, 0
  in the journal, 0 mentioning the extension (the journal's only stack traces
  belong to `appindicatorsupport`, unrelated). Log lines contain only
  `enabled`/`disabled`.
  **D) (d) clean disable.** Before each disable the timer source was armed and
  **alive**; after each disable the exact source id was **not** retrievable
  from the main context (`GLib.MainContext.default().find_source_by_id(id)
  === null`) — runtime source enumeration, stronger than S6's static pairing
  inventory. 6 armed no-key toggles (`polling-interval 60`, auto-detect off,
  no network): ids 5155, 5232, 5299, 5621, 5688, 5755 → `ALIVE` → `GONE`;
  after every toggle `timerId` null, `settingsChangedId`/`apiKeyChangedId`/
  `autoDetectChangedId`/`menuOpenId` null, `_indicator` null,
  `statusArea[uuid]` undefined, `indicatorPresent false`, recursive stage
  sweep of `opencode-limits*` style classes `[]`, `fetchCount 0`, and
  `GetExtensionErrors (@as [],)` — 18 error checks, all empty.
  In-flight cancellation: a second refresh was pointed at a loopback "slow"
  fixture (message paused), the request demonstrably arrived (`REQ=1`), then
  `disable()` ran mid-flight → no errors, `inFlight false`, client/
  cancellable/settings null, timer `GONE`, no actors. Orphan watch: 70 s
  (> the 60 s interval) with the extension disabled → fast fixture 1→1, slow
  fixture 1→1, 0 new `opencode-limits` lines (the one new shell-log line is an
  unrelated `xdg-desktop-portal` secrets warning), indicator still gone.
  Fresh lifetime afterwards: enable → `ok`, `fetchCount 1` (live), timer
  10798 armed, errors empty; disable → timer `GONE`, no actors, errors empty.
  **Regression — all four suites green (`s8-suites.txt`):**
  `tests/usage-test.js` exit 0 `ALL PASS` (44 assertions);
  `tests/keys-test.js` exit 0 `ALL PASS`; `tests/keys-test.js --live` exit 0,
  `source=auth-json keylen=51`, `ALL PASS`; `tests/client-live-test.js` exit 0,
  16 `PASS` + `ALL PASS`, RESULT lines `200-case http=200 kind=ok
  rolling=1 weekly=50 monthly=75`, `401-case http=401 kind=auth-expired
  code=api_key_expired`, `network-case kind=network-error`, `cancel-case
  kind=cancelled destroy=no-pending`, `ua-check kind=ok
  ua=opencode-limits/0.1 (gnome-shell-extension)`. Static: `node --check`
  EXT-SYNTAX-OK, `glib-compile-schemas --strict` SCHEMA-OK, `polling-interval`
  range `60 3600`, code clamp present, SYNC-DISABLE-OK, `Gtk|Adw|vertical` 0,
  logging statements in `extension/lib/` 0, 4 × `connect`/`disconnect` +
  `timeout_add_seconds`/`source_remove` paired.
  **Reset / tree.** `api-key ''` (`dconf ['']`, gsettings `''`),
  `key-auto-detect true`, `polling-interval 300`. `./scripts/install-dev.sh`
  OK → symlink to the checkout, 9 files under `extension/`,
  `schemas/gschemas.compiled` present. Worktree: 48 files, all expected
  sources/docs/fixtures; no `*.zip`/`*.log`/`*~`/`*.swp`/`*.orig`/
  `__pycache__`/`dist` (the S7 `dist/…zip` artifact was removed — it is
  gitignored and `./scripts/pack.sh` regenerates it). Harness scripts and all
  evidence stay in `/tmp/opencode/s8/`. **S7 packer incident** (install over
  the dev symlink empties the checkout): not reachable here — this sweep never
  installs a zip; the symlink was only re-created by `install-dev.sh`, which
  refuses to clobber a real directory (evidence: `SYMLINK-OK`, repo file
  count 9, target intact).
  **Notes for the planner (nothing blocking):**
  (a) **Runtime source enumeration *is* observable in Eval:**
  `find_source_by_id()` works in unsafe-mode Eval (tested), so the plan's
  note 1(d) / S6 note (e) statement that it is "not observable" is outdated —
  worth folding into the research/dev-loop notes and reusing in M4's
  "no sources on disable" acceptance.
  (b) Harness gotchas for future sweeps (all three cost a run here, evidence
  in `s8-output-run1.log`): Eval **double-encodes string results**
  (`(true, '"ALIVE"')`), so a token grep must not expect `'ALIVE'`;
  every field a snapshot asserts must actually be in the Eval payload (a
  missing field reads as JSON `null` and looks like a product failure); and
  exact-string comparisons through Python `json.dumps` need the escaped form
  (`\u2014`, `\u2013`), not the literal glyphs.
  (c) **Shared-dconf hazard, new evidence:** a throwaway session's
  `gnome-extensions disable/enable` *can* write the user's
  `org.gnome.shell enabled-extensions` key (the real session had our uuid
  removed for a few minutes during the sweep). Because the real session was
  **locked** (GNOME 48+ disables user extensions while locked), the shell
  re-synced the key to its configured list; after the sweep the key holds the
  same 16 entries in the same order as the 15:51 read (our uuid last), no
  probe entry remains, and `gnome-extensions info` shows `Enabled: Yes` /
  `State: INACTIVE` (the normal locked-session view; it activates on unlock).
  Recommendation for future plans: snapshot/restore
  `org.gnome.shell enabled-extensions` around harnesses (or run them under a
  separate dconf profile) — S6's torture had the same latent risk.
  (d) The lock also means the sweep produced **zero reactive one-shots in the
  real session** (S6 note g does not apply to this run): the settings changes
  hit an inactive real-session extension, so nothing but the harness talked to
  `opencode.ai`.
  (e) **Politeness accounting:** `opencode.ai` `/usage` one-shots this task =
  run 1: 5 (startup, reference, dummy 401, E enable, F enable) + 1 standalone
  reference probe used to validate `reference.js`; run 2 (final): 5
  (same five; no reference retry); `client-live` (run 1 only) ≈ 2 live + 1
  aborted cancellation. Total ≈ 13 single requests, no loops. Sprint
  cumulative ≈ 20 (S1–S7) + ≈ 13 ≈ 33 vs the plan's "~15–25" estimate —
  flagged for planning; every request is one-shot and the sweep's essential
  set is 5 (startup render, reference, dummy 401, E enable, F enable).
  The rest is the (useful) regression re-run and the failed-run retry.
  (f) `tests/client-live-test.js` is still the only live client suite (no
  fixture-only mode); it ran once, which is what the plan allows — the
  loopback fixtures in this sweep cover the client path for every other
  phase.
  (g) Existing data note (no action): the API currently reports monthly
  `resetsAt` only ≈ 2 d 22 h out (same as S4/S6/S7) with monthly `percent 75`;
  weekly sits at 50; the 5-hour window resets in ≈ 3 h 48 m. All three
  matched the reference fetch byte-for-byte, so no drift question for the
  verdict.
  **Manual checks for the human (real session, after unlocking):** the
  extension comes back automatically (`Enabled: Yes`, currently `INACTIVE`
  because the session is locked); open the popup once to confirm the live
  bars from the repo copy (no re-login needed), and the two S6 click-level
  checks (open twice → one refresh; polling-interval edit → re-arm without a
  fetch) remain manual.

---

## Planner verdict (2026-12-10) — **PASS**

M2 accepted. Per-bullet basis against the ROADMAP acceptance paragraph
(evidence = S8 table + detail sections A–D, final green run
2026-12-10 15:53 +05:00, `HARNESS-FAILS=0`, 138 PASS / 0 FAIL):

| ROADMAP M2 bullet | Verdict | Basis (where proven) |
|---|---|---|
| a. bars match the Console values | PASS | S8 §A: popup model == fresh reference `/usage` fetch 1.8 s later (`COMPARE-SUMMARY drift=0`, 15 PASS) and every fill/suffix/countdown/class == its model via the oracle (S1-tested helpers pin the render functions). "Console values" rests on the verified UX mapping (`docs/research/opencode-api.md` §"UX mapping": the Console dashboard shows the same `/usage` numbers) — no side-by-side Console screenshot was taken; acceptable, noted. |
| b. expired key state | PASS | S8 §B: cold-start live 401 (`dummy-invalid-key-m2`) → exact `Key expired or invalid` strings, zeroed bars, screenshot; legacy probe `401 code=api_key_expired` (client suite `RESULT 401-case`) + legacy hint variant exact. |
| c. no key material in journal | PASS | S8 §C: redaction-safe scan (4 in-memory patterns, counts only) → 0 hits in full-window journal (gnome-shell + gjs), all sprint evidence, and the repo; dummy literal 0; planner's independent repo grep found only doc-format mentions of `oc_sk_`, no values. |
| d. polling stops cleanly on disable | PASS | S8 §D: 6 armed toggles — timer source `ALIVE`→`GONE` per toggle via `GLib.MainContext.default().find_source_by_id()` (runtime enumeration, stronger than the planned static pairing), all ids null, stage sweep empty, 18 × `GetExtensionErrors (@as [],)`, in-flight cancellation mid-request, 70 s orphan watch clean, fresh lifetime healthy. |

**Standing caveats (non-blocking, recorded honestly):**
1. `entitlement` state is fixture + `_renderError` seam covered only — a live
   403 EntitlementError is unreachable on this machine (CF 1010 masks non-Go
   keys), per sprint risk 3, pre-agreed.
2. Live-request politeness budget overran the plan's ~15–25 estimate
   (sprint cumulative ≈ 33 one-shots, no loops; S8 alone ≈ 13, of which the
   essential acceptance set is 5). Overrun cause: regression re-runs + one
   harness-assertion retry. Future sprints: plan ~10 per acceptance sweep and
   count regressions into the budget.
3. Interactive click checks (popup open/throttle, prefs edits) remain with
   the human in the real session — pre-agreed (sprint-001 precedent); harness
   cannot click the panel.

**Deviations/findings ratified:**

- **S4** — debug seams (`_barSuffixes`/`_barCountdowns`, bound
  `_renderUsage`/`_renderError` for Eval) and the minimal keep-or-zero
  `_renderError` seam: ratified (Eval cannot `import`; S5 built on it as
  planned). `_syncDebug()` mirrors with extension-owned fields: ratified;
  future plans must name the extension field (`stateObj._lastFetchAt`) as the
  seam, not the indicator mirror.
- **S5** — `key-auto-detect` schema key (plan risk 1): **ratified** — genuine
  user control (manual-key-only mode), makes the `none` state testable without
  touching read-only key files, already exposed in prefs. Status-row
  single-line layout (long states widen the popup): ratified as shipped;
  **wrapping/reflow moves to M4**.
- **S6** — (a) throttle reads `this._lastFetchAt` on the extension, Eval
  rewind targets `stateObj`: ratified (mirror is a copy; behaviour verified
  both directions); (b) settings-edit refreshes bypass the 60 s throttle by
  design (in-flight guard only): ratified — matches plan note 2, user edits
  must apply immediately; (d) frozen-counter runtime check deferred to S8:
  ratified retroactively — S8 delivered it (70 s watch + fixture counts).
- **S7** — manifest/missing-lib audit gap (plan didn't anticipate that a
  whitelist cannot *require* entries): ratified — the dynamic tree-vs-zip
  check is minimal, list-free, and negative-tested both ways. Plain-pack
  warning in `pack.sh` output + unlink-first install guidance: ratified;
  the underlying packer danger is now in `docs/research/gnome-shell.md` §7.
- **S8** — shared-dconf hazard (`gnome-extensions disable/enable` from a
  throwaway session can write the user's `org.gnome.shell enabled-extensions`
  key): ratified as a standing harness hazard — future harness plans **must**
  snapshot/restore that key or use a separate dconf profile
  (`docs/research/gnome-shell.md` §6). `find_source_by_id()` Eval
  observability: ratified, recorded in research §6 (supersedes the plan's
  "not observable" claim; reuse in M4 acceptance).
- **S1–S3 minor notes** (fillWidthStyle extra export; `formatCountdown`
  zero-component dropping; `statusHint` hint-only export; explicit-boolean
  `classifyTransportError`; `readFile`/`cancellable`/`SOURCES` injections;
  loopback-only service URL enforcement; scan-continues-past-empty-key;
  additive result fields; `print()` in the live test; deferred-throw failure
  accumulation): all ratified — no behaviour deviates from the acceptance
  tables; the hardening additions (loopback enforcement, defensive
  auto-detect-ON) are strictly safer.

**Research consistency:** `docs/research/opencode-api.md` already carries the
service-record path correction (state dir) and the CF 1010 UA finding —
consistent with the shipped code. `docs/research/gnome-shell.md` §7's old
"install replaces the symlink" note was **unsafe as written** and has been
replaced with the dangerous-finding guidance; §6 gained the dconf hazard and
the `find_source_by_id()` fact.

**Follow-ups:** README + AGENTS "plain pack must work" wording is stale
(plain `gnome-extensions pack extension/` now yields a zip without `lib/`) —
planner-owned files fixed by the **orchestrator** at release time (out of this
verdict's scope). Status-row wrapping, themed accent colors, bar height,
tooltips, 429/5xx backoff, `resetsAt` relabeling → M4 (see ROADMAP).
