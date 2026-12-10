# Sprint 003 — M3: "Sign in with OpenCode" (OAuth)

| Field | Value |
|---|---|
| Milestone | M3 (ROADMAP.md) |
| Sprint | 003 (builds on accepted sprints 001 + 002) |
| Owner | `sprint-planner` (plan) / `coder` (execution) |
| Created | 2026-12-10 |
| Revised | 2026-12-10 — post-S1 re-scope: `authorization_code`/PKCE/loopback is dead (the Console consent page rejects probe-registered clients); the mechanism is the Console **device flow** (`/console/auth/device/*`, fixed public client `opencode-cli`). S2–S8 re-scoped accordingly; S1 kept as history. |
| Amended | 2026-12-10 — post-S4 feedback (scope gap): the prefs "OpenCode account" UI described in the Context was owned by no task while S7's manual acceptance depends on it; task **S9** added (ordered after S5, before S7). S1–S8 IDs deliberately **not** renumbered so recorded feedback stays valid. |
| Status | ☑ implemented — ✅ verified 2026-12-10 (planner verdict **PASS**) |
| Verification verdict | **PASS** — all four ROADMAP M3 acceptance bullets hold against the S8 evidence table (quality-checked; browser-bound evidence legitimately references S7's real-UI run): (a) clean profile (`api-key=''` + `key-auto-detect=false`, premise probed `source=none`) → real device-flow sign-in alone → `{kind:'ok', source:'oauth'}`, bars `100/49/25 % left` == a fresh reference `/usage` fetch with the session Bearer (200, exact match; `s7-a-clean-profile.json` + `s7-a-popup.png`); (b) forced expiry → real refresh grant, **`rotated=yes`** (both tokens, twice), `expires_in≈2592001 s` (30 days), bars intact (`s7-b-forced-refresh.json`) + fixture-layer rotation/single-flight proofs (S3/S6: 2 callers → 1 POST); (c) real-UI Sign out → 3 keys `''`/`''`/`int64 0` in **both** `gsettings` and raw `dconf`, re-verified fresh offline in S8 (`c-acceptance-fresh.txt`, `final-state.txt`); (d) `TOTAL-TOKEN-LEAK-HITS=0` (9 in-memory patterns) over journal + evidence + repo (S8 fresh sweep, `s8-leakcheck.log`; S7 pre/post scans also 0) and zero logging statements in `prefs.js` + all `lib/*.js`. **Honest caveats (none fail a bullet):** the waiting-row prefs UX (`Waiting for browser…` / `Approval code: %s`) is model/source-proven only — never captured on screen (S7 note 5); revocation's server-side effect is unobservable and its body shape unverified — the wipe is unconditional by design (A5); the real desktop session runs pre-S6 JS until one re-login, so the acceptance bars were measured in the headless fresh-process shell on **real** dconf (real shell, real settings — not fixture-only); S7's ≤6 live line overran to **14** (two events: human sign-out before the objective legs; two coder script bugs — dconf-flush writer + `reference.js` missing `await`) and the sprint total is **24** (S1 10 + S7 14 + S8 0) against the plan's documented cap **20** (= S1 ≤10 + S7 ≤6 + S8 ≤4; post-S1 line "≲10" → 14) — i.e. +4/20% over plan, well below sprint-002's ≈33; the "≈24 vs ~28" reading only holds against 28 = 10+14+S8's unspent 4, which is not a documented budget line. Deviations **ratified** (records in `docs/planning/architecture.md`): S1 device-flow mechanism swap (A1), S2 deadline rule + S3 `timeoutMs` seam & revoke-hint order (A7/A4), S4 first-poll-through-`nextPollStep` + `openUrl`-before-`onWaiting` (A7), S5 credential normalizer (A7), S6 inline store + self-write filter incl. the expired-row no-op consequence (A7), S9 store duplication → M4 (A8), S7 real-dconf+guard over a separate profile (A9.4), `Gio.Settings.sync()` for one-shot writers (A9.1) and the DCONF_PROFILE-per-client gotcha (A9.2). |

## Goal

When this sprint is done, the user can click **"Sign in with OpenCode…"** in
prefs, approve the sign-in once in the browser (Console **device flow**), and
the popup's three bars work from the OAuth session alone (no pasted key, no
local OpenCode install needed); the access token is refreshed automatically
when it expires (single-flight, rotation-aware), and **Sign out** attempts
token revocation best-effort and **unconditionally** wipes every token from
GSettings — with zero token material in logs.

## Context

### Sources of truth

- `ROADMAP.md` → M3 scope + acceptance paragraph (**authoritative**, quoted
  in the acceptance sweep S8).
- `docs/research/opencode-api.md` — §"OAuth: Sign in with OpenCode"
  (discovery document, endpoints) and §"Authentication: where keys come
  from" (the key-source chain this sprint extends). **Caveat (S1):** the
  research's authorization_code/PKCE/loopback flow is **superseded** by the
  device-flow contract below (planner folds S1 into the research doc later);
  the research's "session access token works as Bearer on `/usage`" live
  verification (2026-12-09) remains valid and is re-confirmed in S7.
- `docs/research/gnome-shell.md` — §4 Soup 3 recipe, §5 GSettings, §6 dev
  loop + **harness hazards** (shared-dconf hazard; `find_source_by_id()`
  Eval observability; Eval double-encoding gotchas), §7 packaging (the
  symlink-emptying install danger), §8 gotchas.
- `docs/sprints/sprint-001.md` (planner verdict) + `docs/sprints/sprint-002.md`
  (S1–S8 feedback + verdict). Evidence this plan builds on:
  - **S7 packer incident**: `gnome-extensions install --force` over the dev
    **symlink** EMPTIES the repo's `extension/` — always `rm -f <extdir>`
    first, restore with `./scripts/install-dev.sh` (research §7).
  - **S8 shared-dconf hazard**: a throwaway session's `gnome-extensions
    disable/enable` can write the user's real `org.gnome.shell
    enabled-extensions` key — **every harness run in this sprint must
    snapshot/restore that key** (or run under a separate dconf profile).
  - **S3-of-002 Soup.ServerMessage gotcha**: the request handler receives a
    `Soup.ServerMessage` (`get_request_headers()` / `set_status()` /
    `pause()`); a handler that returns without `pause()` is finalized
    immediately. The S3/S4 **fixture servers** (loopback) MUST follow the
    proven fixture pattern (`/tmp/opencode/s3` server code is the reference
    shape); the production flow has **no listener** (device flow, S1).
  - **S5-of-002 seam precedent**: test-only URL injection via Eval
    (`stateObj` fields) is an accepted way to point the client/manager at
    loopback fixture servers with no production code changes.
  - **S6-of-002 note (g)**: settings writes from a harness poke the real
    session's extension (reactive one-shot fetches) — expect them, keep them
    one-shot, restore settings at exit.
- `extension/lib/{usage,keys,client}.js` and `extension/extension.js` —
  shipped M2 code: `resolveKey()` chain + `SOURCES` tags, `UsageClient`
  (`fetchUsage`/`fetchJson`/`destroy`), `_refresh()`/`_renderUsage`/
  `_renderError` seams, `stateObj` debug mirrors (`_lastFetchAt` is the
  extension field, not the indicator mirror — S4/S6-of-002 notes).

### Sign-in mechanism — Console device flow (S1-verified 2026-12-10; authoritative for S2–S9)

**This supersedes the original plan's authorization_code/PKCE/loopback
contract.** S1 proved the Console consent page structurally rejects
probe-registered RFC 7591 clients (`This authorization link is incomplete…`,
twice) and that the CLI's real sign-in is a device flow on custom Console
endpoints. The S1 probe plan further below is kept as **executed history**
(its filled table is in "Coder feedback → S1"). There is **no PKCE, no
loopback listener, no redirect URI, no RFC 7591 registration** — a fixed
**public** client id `opencode-cli` (constant `OAUTH_CLIENT_ID` in
`lib/oauth.js`; `client_id` is not a secret).

**Endpoints:**

| Purpose | Endpoint | Request body |
|---|---|---|
| Device code request | `POST https://opencode.ai/console/auth/device/code` | JSON |
| Token (device grant + refresh grant) | `POST https://opencode.ai/console/auth/device/token` | JSON |
| Revocation (best-effort only) | `POST https://opencode.ai/console/auth/oauth/revoke` (discovery doc) | JSON (shape unverified) |
| Usage (Bearer) | `GET https://opencode.ai/inference/go/v1/usage` | — |

All POSTs are JSON (`Content-Type: application/json`) with the explicit
`User-Agent` (CF 1010 rule — sprint-002 finding; S1's 10 requests never
triggered CF with a descriptive UA).

**Sequence (what S2–S4 implement):**

1. `POST /console/auth/device/code` with
   `{client_id:"opencode-cli", supports_org_scope:true}` → `200`
   `{device_code (len 40), user_code (len 9), verification_uri,
   verification_uri_complete, expires_in:600, interval:5}`.
   `verification_uri*` may be **server-relative** — resolve against
   `https://opencode.ai/console/` per RFC 3986 (absolute-path reference
   resolves against the base's origin, relative-path against the base
   directory); an absolute URI passes through unchanged.
2. The human approves at `verification_uri_complete` (opened in the
   browser); `user_code` is displayed as the manual fallback.
3. Poll `POST /console/auth/device/token` with
   `{grant_type:"urn:ietf:params:oauth:grant-type:device_code",
   device_code, client_id:"opencode-cli"}` every `interval` seconds (first
   poll after one `interval`, never faster):
   - `400` + `authorization_pending` → keep waiting;
   - `400` + `slow_down` → add **5 s** to the interval (persists for the
     rest of the flow);
   - `200` → done: `{access_token, refresh_token, expires_in, org_id?}`;
   - any other error (`invalid_grant`, `expired_token`, …) → terminal
     failure.
   Error bodies have the shape `{_tag, error, error_description}`
   (live-observed). The poll loop's deadline is the device code's
   `expires_in` (600 s) — at the deadline the flow resolves `Sign-in timed
   out`. `org_id` is ignored in M3 (no org UI).
4. Refresh: `POST /console/auth/device/token` with
   `{grant_type:"refresh_token", refresh_token, client_id:"opencode-cli"}`
   → same success schema; **rotation-aware persist** (persist the returned
   `refresh_token` every time it is present, keep the old one otherwise);
   `invalid_grant`/`expired_token` ⇒ signed out.
5. The access token is the **Bearer on `/usage`** (live-verified
   2026-12-09 with a CLI `st_…` session token; re-confirmed in S7).
6. Sign-out: revocation is **best-effort** at the discovery
   `revocation_endpoint`; the local wipe is **unconditional** (decision 5).

**Verification status of the contract rows (be honest in code comments):**

| Claim | Status |
|---|---|
| device/code + device/token error shapes, `expires_in=600`, `interval=5`, server-relative verification URIs | **live-observed** (S1 probes 8–10) |
| success token schema `{access_token, refresh_token, expires_in, org_id?}`, `refresh_token` required, rotation on refresh | **source-verified only** (official CLI `sst/opencode` HEAD ≈ v2.5.1) — S7 records the live answer (`rotated=yes/no`) |
| `authorization_pending` / `slow_down` semantics | **source-verified only** (RFC 8628-standard semantics; no live pending session was observed) |
| revocation call semantics + body shape | **unverified** — the CLI never calls the endpoint; this plan sends a best-effort JSON `{token, token_type_hint}` and tolerates any outcome |

### Design decisions (this plan resolves the open constraints)

**1. Token storage — three typed GSettings keys (not a JSON blob).** (The
original plan's fourth key `oauth-client-id` is **dropped**: S1 proved the
client id is a fixed **public** constant — `OAUTH_CLIENT_ID = 'opencode-cli'`
in `lib/oauth.js`, injectable via the seams for tests. A writable GSettings
key for a constant invites drift and adds a key with no purpose. If M4 ever
needs a configurable client id, the key comes back then.)

| Key | Type | Default | Meaning |
|---|---|---|---|
| `oauth-access-token` | `s` | `''` | **secret**; written LAST (commit marker) |
| `oauth-refresh-token` | `s` | `''` | **secret** |
| `oauth-expires-at` | `x` (int64) | `0` | epoch **seconds** UTC; `0` = no expiry info |

Justification: (a) matches the existing single-purpose `api-key` convention;
(b) schema types validate the shapes; (c) wipe is trivially per-key and
auditable ("no tokens on disk" = three `gsettings` reads are `''`/`0`);
(d) `changed::oauth-access-token` is exactly the one cross-process trigger
the shell needs — write it last so a reader never sees a half-updated
session, and the multi-key write is safe (a torn window is ms-scale and
every reader re-reads on the change signal). A JSON-string key would need
custom parse/serialize in two processes and hides types for no gain.
**Flagged deviation:** dconf is plaintext — same accepted convention as the
existing `api-key` (AGENTS: secrets never leave GSettings). libsecret would
violate "never write them outside GSettings"; it is out of scope and noted as
a possible post-1.0 hardening.

**2. Flow host — the prefs process** (revised post-S1: **no listener**).
The device-code request, the browser launch
(`Gio.AppInfo.launch_default_for_uri`), and the poll loop are UI-session
work; the shell process must stay minimal (EGO) and never block. Prefs
writes the tokens to GSettings (task S9); the extension reacts via `changed::` signals
(already the M2 pattern). If the user closes the prefs dialog mid-flow, the
`SignInFlow` is cancelled (poll timers torn down) and the process exits →
the pending device code simply expires server-side (600 s TTL), no tokens
are written. (The `Soup.ServerMessage.pause()` gotcha of sprint-002 S3 now
applies only to the S3/S4 loopback **fixture** servers, not to production
code.)

**3. Resolver priority** (ROADMAP: "OAuth session as a source above
auto-detect, below the explicit settings `api-key`"):

```
1. settings api-key            → source 'settings'
2. OAuth session               → source 'oauth'      ← NEW (NOT gated by key-auto-detect:
                                                        sign-in is explicit user action)
3. auth.json (auto-detect)     → source 'auth-json'
4. local service               → source 'service'
5. legacy account.json         → source 'account-json'
6. none
```

An existing OAuth session is **authoritative** between 1 and 3: on refresh
failure the resolver must NOT silently fall through to auto-detect (that
would switch identity behind the user's back) — it returns
`{key: null, source: 'oauth', errorKind}` and the popup renders the
sign-in-expired state. `errorKind` ∈ `auth-expired` | `network-error`
(refresh `invalid_grant` → `auth-expired`; transport failure →
`network-error`, tokens kept for retry).

New exact popup strings (binary — do not reword; added to the sprint-002 S5
state table):

| State | Primary label | Hint label |
|---|---|---|
| `auth-expired` + source `oauth` | `Sign-in expired or invalid` | `Sign in again in Preferences` |

All other rows keep their sprint-002 strings verbatim.

**4. Token refresh — seam choice: `lib/client.js` gains `postJson`, and a new
`lib/oauth.js` owns a `TokenManager`** (not `keys.js`: the resolver stays a
pure priority chain with injected reads; refresh needs HTTP + writes + a
single-flight guard — mixing that into `resolveKey` would break its
zero-IO-at-step-2 testability).

- `UsageClient.postJson(url, bodyObj, {timeoutMs, cancellable})` →
  `{status, bodyText}` — JSON POST (`Content-Type: application/json`), same
  explicit `User-Agent`, same 30 s timeout, same destroy/cancel semantics as
  `_get`. (The original plan's `postForm` is **retired**: every request this
  sprint sends is JSON — see the device-flow contract. All target URLs are
  `opencode.ai` endpoints of that contract — AGENTS networking rule
  satisfied.)
- `extension/lib/oauth.js` — pure protocol helpers + `TokenManager` class
  with injected seams (`getTokens()`, `setTokens()`, `clearTokens()`,
  `postJson`, `now()`, `deviceTokenEndpoint`, `revocationEndpoint`,
  `clientId = OAUTH_CLIENT_ID`), same injection style as `keys.js` so
  `gjs -m` tests run it with fixtures:
  - `getValidAccessToken()` → `{kind:'ok', token} | {kind:'auth-expired'} |
    {kind:'network-error'} | {kind:'none'}`. **Single-flight:** concurrent
    calls share one in-flight refresh promise. Refresh when
    `nowSec >= expiresAt - 60` (60 s skew) or `expiresAt === 0` with a
    refresh token present and no access token.
  - Refresh: `buildRefreshRequest` → `postJson(deviceTokenEndpoint, …)` →
    classifier of the contract. Persist `expiresAt = now + expires_in`
    (absent `expires_in` → `expiresAt = now + 600`); **rotation-aware:**
    persist the returned `refresh_token` whenever present, keep the old one
    otherwise.
  - Refresh failure: `invalid_grant`/`expired_token` → `clearTokens()`
    (wipe all three keys) + `{kind:'auth-expired'}`; any transport/5xx/
    malformed/otherwise-unexpected answer (incl. `pending`/`slow_down` —
    nonsense on a refresh grant) → `{kind:'network-error'}`, tokens kept.
  - `revokeAndWipe()` — **best-effort** POST revocation for the **refresh**
    token then the **access** token (`{token, token_type_hint}` JSON;
    revocation body shape is **unverified** — the CLI never calls the
    endpoint; revoking the refresh token should cascade, the second call
    covers servers that don't); tolerate ANY status/outcome and **wipe all
    three keys unconditionally** (ROADMAP: "revocation/logout leaves no
    tokens on disk").
- `extension.js` passes `getOauthCredential: () =>
  this._tokenManager.getValidAccessToken()` into `resolveKey` as step 2, and
  connects `changed::oauth-access-token` → one guarded `_refresh()`
  (settings-change policy of S6-of-002: bypass the 60 s throttle, respect the
  `_inFlight` guard — this also makes the manager's own post-refresh write
  harmless: the signal arrives while the fetch is in flight and is dropped).

**5. Sign-out** lives in prefs (M3 scope, task S9): its `Sign out` button calls
`revokeAndWipe()` — revocation is **best-effort** (S1: the CLI itself never
calls `revocation_endpoint`; its live semantics are unverified) and the wipe
is **unconditional** (see above); the extension reacts to the emptied
`oauth-access-token` and re-resolves (auto-detect or `none` state).

**6. Where each unknown is probed** — S1 is done (2026-12-10): its filled
decision table and the observed device-flow sequence under "Coder feedback →
S1" are authoritative for the mechanism; the probe plan below is kept as
executed history. S7 closes the contract table's remaining "source-verified/
unverified" rows (rotation, `expires_in`, `/usage` re-confirmation) within
the request budget.

### S1 probe plan & decision table (small, polite, documented)

> **Status: executed 2026-12-10** (S1 done) — kept verbatim as history; the
> filled table is in "Coder feedback → S1". Implementation shapes follow the
> device-flow contract above, not these probe-era assumptions.

Throwaway PKCE pair + localhost redirect. **Probes report HTTP status codes
and response field NAMES only — never a token value.** `client_id` may be
recorded (not a secret); a `client_secret`, if ever issued, is reported as
`client_secret: present` and NEVER stored/printed (blocker → planner).
Live budget for S1: **≤ 10 one-shot requests**, no loops.

| Probe (request) | Observed | Decision |
|---|---|---|
| GET discovery (1) | fields | constants confirmed / corrected here |
| POST registration_endpoint (1) | 201 + `client_id`? `client_secret`? | registration works → use per-sign-in registration **only if required** |
| POST token_endpoint, bogus code, **with** `client_id` (1) | `invalid_grant` vs `invalid_client` | `invalid_grant` ⇒ unregistered public clients accepted (skip registration entirely — simplest path); `invalid_client` ⇒ registration mandatory |
| POST token_endpoint, bogus code, **without** `client_id` (1) | accepted-ish error vs `invalid_request` | whether `client_id` must be sent at all |
| **Manual, human at browser (≤ 5):** full PKCE loop — authorize + code exchange (report `token_type`, `expires_in` **value**, presence of `refresh_token`/`scope` field names) → one refresh grant (report `refreshed ok`, `refresh_token` **rotation: yes/no** via in-memory compare) → revocation POST (status) → GET `/usage` with the access token (status only) | per column | fills the remaining rows |
| refresh response has `refresh_token`? | yes/no | rotation-aware persist (default: yes-aware) |
| `expires_in` present? | value | `expiresAt = now + expires_in`; absent → `now + 600` |
| no `refresh_token` in auth-code response | yes/no | if yes: refresh impossible → **blocker to planner** (acceptance (b) at risk; retry with `scope` hint) |
| `/usage` with fresh access token | 200/401 | re-confirms the research verification through our own stack |
| redirect with a **dynamic** port vs registered port (only if registration is required and exact-match suspected) | authorize error? | port-variance support per RFC 8252; if exact-match-only → **per-sign-in registration** with the flow's exact `redirect_uri` (default fallback, robust) |

### GSettings schema additions (exact — do not rename existing keys)

Existing: `api-key` (`s`), `polling-interval` (`i`), `key-auto-detect` (`b`).
New (see Design decision 1): `oauth-access-token` (`s`), `oauth-refresh-token`
(`s`), `oauth-expires-at` (`x`, default `0`). **No `oauth-client-id` key** —
the client id is the constant `OAUTH_CLIENT_ID = 'opencode-cli'` in
`lib/oauth.js`.
English summary/description each ("OAuth session … never written to logs"
wording for the two secrets). Recompile with `glib-compile-schemas --strict`
(symlinked checkout: manual compile — research §5/§8).

### Prefs UI (exact strings)

> **Owner: task S9** (added 2026-12-10 after the S4 scope-gap feedback — S1–S8
> originally owned none of this UI; S7's manual acceptance depends on it).

New group "OpenCode account" above the "API key" group (portable widgets —
`Adw.ButtonRow` is libadwaita ≥ 1.6 and GNOME 45 ships 1.4, so use
`Adw.ActionRow` + suffix `Gtk.Button`):

- State row title: `OpenCode account`, subtitle `Not signed in` /
  `Signed in` (derived from `oauth-refresh-token !== ''`; no account label —
  identity display is out of M3 scope (the CLI reads `GET /api/user` for
  metadata — unverified, not needed for the bars), so **no `oauth-account`
  key**: recorded here as the justification).
- Button label `Sign in with OpenCode…` (idle/signed-out) → while the flow
  runs the button is insensitive and the row shows:

  | State | Subtitle | Hint |
  |---|---|---|
  | flow waiting, browser opened | `Waiting for browser…` | `Approval code: %s` (`%s` = `user_code`) |
  | flow waiting, browser launch failed | `Waiting for approval…` | `%s (code %s)` (`%s` = `verification_uri_complete`, `user_code`) |

  The flow keeps polling in both rows; its deadline is the device code's
  `expires_in` (600 s) — on expiry the row returns to idle with the
  `Sign-in timed out` subtitle.
- Button label `Sign out` when signed in → `revokeAndWipe()` (best-effort
  revoke, unconditional wipe) → subtitle `Not signed in`.
- Sign-in errors surface as the subtitle (`Sign-in failed` /
  `Sign-in timed out`) — no token, `device_code`, or error-body echo.

### Dev loop (research §6 — the sprint-002 reality)

- **Pure modules + fixture servers (most tasks): `gjs -m tests/<x>-test.js`**
  — no shell at all (fastest loop; gjs imports `gi://Soup?version=3.0`,
  `gi://GLib`, `gi://Gio` — verified sprint-002 S1–S3).
- **`prefs.js` + `lib/signin.js` UI wiring: reopen the prefs window** (fresh
  service process per open — hot, no restart). Browser-in-the-loop steps are
  manual (S1 manual probe, S7).
- **`extension.js` + shell-used `lib/`: headless fresh-process harness**
  per JS edit (ESM cache — gotcha 1):

  ```bash
  dbus-run-session gnome-shell --headless --no-x11 --virtual-monitor 1920x1080 \
    --wayland --unsafe-mode
  ```

- **MANDATORY harness hygiene (S8-of-002 shared-dconf hazard):** every
  throwaway-session harness script (in `/tmp/opencode/m3-s*/`, never in
  `scripts/`) wraps the run with
  `SNAP=$(dconf read /org/gnome/shell/enabled-extensions)` … restore at exit
  (`dconf write … "$SNAP"`), plus restoring this schema's keys to their
  pre-run values. Never assume `dbus-run-session` isolates dconf — it does
  not. (Separate dconf profile is an acceptable alternative if the wrapper
  proves fiddly — record which was used.)
- Eval facts to reuse (research §6 hazards): string results are
  double-encoded (`(true, '"ALIVE"')`); gdbus eats `\u`/`\x` escapes (build
  with `String.fromCharCode(92)`, `/tmp/opencode/s5/eval-*.js` reusable);
  `find_source_by_id()` **is** observable in Eval (use it for teardown
  checks); Screenshot D-Bus signature is `Screenshot(b, b, s)`.
- Test-only URL injection via Eval (`stateObj._tokenManager` endpoint fields
  (`_deviceTokenEndpoint`, `_revocationEndpoint`), `stateObj._client` base
  URL) is the accepted fixture-server seam — no production changes for
  testability.
- Comment-aware async-disable check (sprint-001 verdict wording):
  `grep -nE 'async[[:space:]]+disable' extension/extension.js | grep -vE '^[0-9]+:[[:space:]]*//'` →
  must print nothing.

### Secrets & redaction rule (extends sprint-002 — now for tokens)

- Token values (`oauth-access-token`, `oauth-refresh-token`, any
  `client_secret`) are read **in memory only**: never logged, never echoed,
  never on a command line, never copied to `/tmp` or into evidence files.
  `device_code` is credential material (the grant bearer) — same treatment;
  `user_code` is display material (shown to the human by design) and is
  safe in transcripts. Live tokens exist in exactly one place on disk —
  GSettings/dconf, by the same convention as `api-key` (AGENTS).
- Probe/test transcripts may contain: HTTP status codes, OAuth error codes
  (`invalid_grant` …), response **field names**, `expires_in` **value**,
  booleans like `rotated=yes`, and **lengths** (`keylen=51` precedent).
- Redaction-safe leak scan (python, patterns built **in memory** from the
  current dconf token values + the S1 throwaway tokens, counts only) over
  journal + all evidence + repo must be 0. Dummy literals
  (`dummy-access-token-m3`, `dummy-refresh-token-m3`) are safe by
  construction and get their own 0-hit grep.
- **No token material in logs** is a ROADMAP acceptance bullet — the
  extension and prefs must contain **zero** `console`/`.log(`/`print()`
  statements in token paths (the M2 grep standard extends to `lib/oauth.js`,
  `lib/signin.js`, and the new `prefs.js` flow code).

### Packaging (sprint-002 S7 facts — do not regress)

- `./scripts/pack.sh` is the supported path; its **dynamic tree-vs-zip
  audit** auto-covers new `lib/*.js` files (`lib/oauth.js`,
  `lib/signin.js` must appear in the zip; nothing from `tests/`).
- Packer danger: installing a zip over the dev **symlink** empties the
  repo's `extension/` — `rm -f <extdir>` first, restore via
  `./scripts/install-dev.sh` (which refuses to clobber a real dir).

### Politeness budget (ROADMAP: ~10 per acceptance sweep; S1 closed at 10/10)

Counting unit: one **live operation** = one logical exchange. The RFC 8628
poll loop is the single sanctioned bounded sequence — one sign-in counts as
**one** operation (device/code request + its bounded poll loop + the token
success), with `interval ≥ 5 s` spacing and the `expires_in` deadline.
Never run live requests in any other loop.

| Phase | Live operations (budget) |
|---|---|
| S1 probes | ≤ 10 — **spent 10/10** (ledger in "Coder feedback → S1"); closed |
| S7 real sign-in + forced refresh + `/usage` re-confirmation + sign-out (± optional re-sign-in) | ≤ 6 |
| S8 acceptance sweep (incl. regression re-runs) | ≤ 4 |
| **Everything after S1 — sprint total** | **≲ 10** |

Everything else (S2–S6, fixture servers, harness with Eval-injected loopback
URLs) makes **zero** `opencode.ai` traffic.

## Tasks

Checkbox convention: the coder marks `- [x]` when done and appends any
blocker to "Coder feedback" at the bottom. Acceptance criteria are binary.
Each task = one commit (Conventional Commits; suggested scopes:
`feat(oauth)`, `feat(keys)`, `feat(prefs)`, `feat(indicator)`, `test`).

Execution order (dependencies, post-S4 amendment): S5 first (S9 and S6 need
the schema keys), then S6 and S9 in either order (independent of each other),
then S7 (needs both S6 and S9), then S8. Task IDs are **not** in execution
order at the tail — S9 is the next free number, kept un-renumbered so the
recorded S1–S4 feedback stays valid; its section sits between S6 and S7.

---

### S1 — OAuth unknowns: live probes + decision-table report

**Target files:** none in the repo (probe scripts live in
`/tmp/opencode/m3-s1/`; results go to "Coder feedback"). Manual-in-the-loop.

**Implementation notes:**

1. Probe script A (automated, `gjs -m`, ≤ 4 requests, explicit User-Agent on
   every request — CF 1010 rule):
   - GET the discovery document → confirm the endpoint constants of this
     plan's Context table (report any drift as a blocker).
   - POST `registration_endpoint` with the JSON registration body from the
     Context → report **status code + response field names** (+ `client_id`
     value allowed; `client_secret: present/absent` only).
   - POST `token_endpoint` with `grant_type=authorization_code`, a bogus
     code, a throwaway PKCE pair, redirect `http://127.0.0.1:<port>/callback`,
     **with** `client_id` (the registered one, or a placeholder if
     unregistered) → report status + OAuth `error` code.
   - Same POST **without** `client_id` → report status + error code.
2. Probe script B (manual-in-the-loop, ≤ 5 requests): the real
   sign-in flow as a throwaway — starts a loopback Soup listener
   (S3-of-002 `pause()` pattern), prints the authorization URL for the human
   to open, waits for the redirect (5 min timeout), exchanges the code and
   then: one `refresh_token` grant (in-memory compare → `rotated=yes/no`),
   one revocation POST (status), one `GET /usage` with the access token
   (status only). **Output rules:** status codes, error codes, field names,
   `expires_in` value, lengths and booleans ONLY — never a token value
   (redaction-safe count over the transcript must be 0).
3. Append the filled decision table to "Coder feedback" (one line per probe
   row of the Context table) so the planner can fold findings into
   `docs/research/opencode-api.md` (planner-owned) and S2's constants.
4. Human checklist (the orchestrator runs script B with the human at the
   browser, logged into the Console):
   - [ ] Run `/tmp/opencode/m3-s1/probe-b.js`, open the printed URL, approve.
         **FAILED twice (2026-12-10)** — the Console consent page answers
         `This authorization link is incomplete. Start the sign-in again from
         the application.` for a fully-formed request (all PKCE params, exact
         registered `redirect_uri`, with and without `scope=usage`). Manual
         browser attempts stopped at orchestrator instruction.
   - [ ] Confirm the script exits 0 printing `PROBE-B-DONE` with the field
         report and no token values.
         **Unreachable** — no authorization code was ever issued. The
         authorization_code path is superseded by the CLI's device flow; see
         "Coder feedback → S1".

**Acceptance criteria:**

- [x] Every row of the S1 decision table has an observed answer recorded in
      "Coder feedback" (live-observed, or source-verified from the official
      CLI where no live request was affordable — each row says which).
- [x] Total live requests ≤ 10, all one-shot, counted in the feedback
      (10 exactly: 4 + 1 + 1 + 1 + 3; ledger in "Coder feedback → S1").
- [x] Redaction-safe count of token values in the probe transcripts = 0
      (`python3 leakcheck.py probe-*.out` → `TOTAL-TOKEN-LEAK-HITS=0`,
      structural patterns + in-memory GSettings literals, counts only).
- [x] The `client_id`/`client_secret` handling decision is recorded; no
      `client_secret` was ever issued (both registrations), so the
      "client_secret required" blocker path was not triggered. `client_id`
      handling: the working flow needs none at all (fixed public
      `opencode-cli`); an RFC 7591 registration succeeds but its client is
      unusable at the Console consent page.

**Verification (runnable):**

```bash
cd /tmp/opencode/m3-s1 && gjs -m probe-a.js | tee probe-a.out   # statuses + names only
# probe-b is run by the human/orchestrator:
gjs -m probe-b.js | tee probe-b.out
python3 leakcheck.py probe-a.out probe-b.out   # patterns in memory, prints COUNTS
```

**Dev loop:** `gjs -m` scripts in `/tmp/opencode/m3-s1/` only — no shell, no
repo changes.

---

### S2 — `lib/oauth.js`: pure device-flow core (builders, parsers, poll state machine)

**Target files:** `extension/lib/oauth.js`, `tests/oauth-test.js`

**Implementation notes:**

1. `extension/lib/oauth.js` — ESM, **pure**: zero `gi://` imports (the
   original PKCE plan needed `gi://GLib` for SHA-256/base64 — the device
   flow needs no crypto, so the module matches the zero-introspection style
   of `usage.js`/`keys.js`). All protocol shape lives here, auditable in one
   place. Exports (constants per the device-flow contract; injectable
   overrides live on the S3/S4 seams):
   - `OAUTH_CLIENT_ID = 'opencode-cli'`, `DEVICE_CODE_URL`,
     `DEVICE_TOKEN_URL`, `REVOCATION_URL`, `CONSOLE_BASE`.
   - `buildDeviceCodeRequest()` → `{client_id: OAUTH_CLIENT_ID,
     supports_org_scope: true}`.
   - `parseDeviceCodeResponse(status, bodyText, nowSec)` →
     `{kind:'ok', deviceCode, userCode, verificationUri,
     verificationUriComplete, expiresAt, intervalSec}` |
     `{kind:'error', error}` — `expiresAt = nowSec + expires_in` (absent →
     `nowSec + 600`); `intervalSec = interval` (absent → 5); missing
     `device_code`/`user_code`/`verification_uri_complete` ⇒ error.
   - `resolveVerificationUri(uri)` → absolute URL: absolute
     (`scheme:`) passes through; leading `/` resolves against
     `https://opencode.ai` (base origin); otherwise against
     `https://opencode.ai/console/` — RFC 3986 semantics for the observed
     server-relative shapes.
   - `buildDevicePollRequest(deviceCode)` → `{grant_type:
     'urn:ietf:params:oauth:grant-type:device_code', device_code,
     client_id: OAUTH_CLIENT_ID}`.
   - `buildRefreshRequest(refreshToken)` → `{grant_type: 'refresh_token',
     refresh_token, client_id: OAUTH_CLIENT_ID}`.
   - `buildRevocationBody(token, hint)` → `{token, token_type_hint: hint}`
     (body shape **unverified** — best-effort, see contract).
   - `classifyTokenResponse(status, bodyText, nowSec)` →
     `{kind:'ok', tokens:{accessToken, refreshToken|null, expiresAt,
     orgId?}} | {kind:'pending'} | {kind:'slow_down'} |
     {kind:'error', error}` — 200 + `access_token` ⇒ ok
     (`expiresAt = nowSec + expires_in`, absent → `nowSec + 600`;
     `refresh_token` absent → `null`); 400 `authorization_pending` ⇒
     pending; 400 `slow_down` ⇒ slow_down; `invalid_grant`,
     `expired_token`, anything else, malformed bodies ⇒ error
     (`{_tag, error, error_description}` shape). `pending`/`slow_down` only
     occur on the device grant; the S3 refresh caller treats them as errors
     (defensive).
   - `nextPollStep({deadlineAt, intervalSec}, classification, nowSec)` →
     `{action:'wait', forSec} | {action:'done', tokens} |
     {action:'fail', error}` — pure poll-loop state machine: pending ⇒
     `wait` for `intervalSec` (fail `expired` when `nowSec + forSec >
     deadlineAt` — never sleep past the deadline); slow_down ⇒ `wait` for
     `intervalSec + 5` **and** the raised interval persists for subsequent
     steps (RFC 8628); ok ⇒ `done`; error ⇒ `fail`.
   - `needsRefresh({accessToken, refreshToken, expiresAt}, nowSec)` →
     boolean: true when there is a refresh token and (no access token, or
     `nowSec >= expiresAt - 60`) — 60 s skew, unchanged.
2. `tests/oauth-test.js` — `gjs -m`, `print()` (stdout — S3-of-002 style),
   failures accumulate and throw at the end. Fixtures use the **S1
   live-observed shapes** (device/code 200; `{_tag, error,
   error_description}` errors) and the source-verified token schema
   `{access_token, refresh_token, expires_in, org_id?}`. Cases:
   - `parseDeviceCodeResponse`: S1 shape (server-relative URIs,
     `expires_in=600`, `interval=5`) → ok with `expiresAt = now+600`,
     `intervalSec=5`; absent `expires_in`/`interval` → 600/5 fallbacks;
     missing `device_code`/`user_code`/`verification_uri_complete` → error;
     non-200 → error.
   - `resolveVerificationUri`: `device?code=X` →
     `https://opencode.ai/console/device?code=X`; `/console/device?code=X`
     → `https://opencode.ai/console/device?code=X`; absolute passthrough.
   - `classifyTokenResponse`: `authorization_pending` body → pending;
     `slow_down` → slow_down; success schema with `expires_in: 3600` →
     `expiresAt = now+3600` and `refresh_token` present; success without
     `refresh_token` → `refreshToken: null`; success without `expires_in` →
     `now+600`; `invalid_grant`/`expired_token`/junk body/200 missing
     `access_token` → error with the error code preserved.
   - `nextPollStep` table: pending → `wait 5`; slow_down → `wait 10` and
     the **next** pending wait is 10 (raised interval persists); ok →
     `done`; terminal error → `fail`; pending near the deadline where
     `nowSec + forSec > deadlineAt` → `fail 'expired'` (never sleeps past
     the deadline).
   - `needsRefresh` boundary table: fresh (no), at `expiresAt-61` (no), at
     `expiresAt-60` (yes), expired (yes), no access token + refresh token
     (yes), no tokens at all (no), `expiresAt 0` with both tokens (no).
   - Body builders: exact JSON key sets (order-independent):
     `buildDeviceCodeRequest`, `buildDevicePollRequest`,
     `buildRefreshRequest`, `buildRevocationBody`.
   - Zero output from the module itself: grep for `console|log(|print(`;
     zero `gi://` imports.
3. No network, no GSettings, no timers in this module (stores, `postJson`
   and the timer are injected in S3/S4).

**Acceptance criteria:**

- [x] `gjs -m tests/oauth-test.js` exits 0 printing `ALL PASS`, including
      every `nextPollStep` table row and every `needsRefresh` boundary row.
- [x] `oauth.js` has zero `gi://` imports and zero logging statements
      (greps).
- [x] `./scripts/pack.sh` still passes its audit (new `lib/oauth.js` ships
      — dynamic tree-vs-zip check).

**Verification (runnable):**

```bash
cd /home/god/github.com/malyshevio/gnome-shell-opencode-indicator
gjs -m tests/oauth-test.js && echo OAUTH-TEST-OK
grep -nE "gi://" extension/lib/oauth.js && echo 'FAIL: introspection' || echo PURE-OK
grep -nE "console\.|\.log\(|print\(" extension/lib/oauth.js && echo 'FAIL: logging' || echo NO-LOG-OK
./scripts/pack.sh | tail -3
```

**Dev loop:** `gjs -m` only — no shell.

---

### S3 — `TokenManager`: single-flight refresh + best-effort revocation + fixture tests

**Target files:** `extension/lib/oauth.js` (TokenManager class),
`extension/lib/client.js` (`postJson`), `tests/oauth-manager-test.js`

**Implementation notes:**

1. `UsageClient.postJson(url, bodyObj, {timeoutMs, cancellable})` →
   `{status, bodyText}`: POST with `Content-Type: application/json` (body
   `JSON.stringify(bodyObj)`) + the explicit `User-Agent`; same per-request
   cancellable/timeout plumbing as `_get` (S3-of-002 note c); `destroy()`
   semantics unchanged. Nothing about the request may be logged (module has
   no logging at all). (`postForm` is retired — all traffic is JSON.)
2. `TokenManager` (in `lib/oauth.js`) — constructor takes injected seams:
   `{getTokens, setTokens, clearTokens, postJson, nowSec, deviceTokenEndpoint,
   revocationEndpoint, clientId = OAUTH_CLIENT_ID}` where `getTokens()` →
   `{accessToken, refreshToken, expiresAt}` and `setTokens(partial)`
   persists (extension: GSettings, access token written last). Methods:
   - `getValidAccessToken()` → the four result kinds of Context decision 4.
     Single-flight: while a refresh is in flight, further calls await the
     same promise. Uses `needsRefresh` + `buildRefreshRequest` +
     `classifyTokenResponse`; rotation-aware persist; `invalid_grant`/
     `expired_token` ⇒ `clearTokens()` + `auth-expired`; transport/5xx/
     malformed/`pending`/`slow_down`-on-refresh ⇒ `network-error` (tokens
     kept).
   - `revokeAndWipe()` → **best-effort**: two POSTs to
     `revocationEndpoint` (refresh-hint then access-hint, bodies via
     `buildRevocationBody`, `postJson`; the body shape is **unverified** —
     the CLI never calls this endpoint), **any** result tolerated (status
     or transport failure), then `clearTokens()` **unconditionally**;
     resolves when done (never throws).
3. `tests/oauth-manager-test.js` — `gjs -m` with a **local**
   `Soup.Server` fixture token endpoint on `127.0.0.1` (the S3-of-002
   `pause()`-correct pattern; dummy tokens only —
   `dummy-access-token-m3`, `dummy-refresh-token-m3`; success/error bodies
   in the S1/source-verified shapes):
   - happy refresh: expired tokens → one POST (fixture log `REQ=1`),
     request JSON has `grant_type=refresh_token`, `client_id: 'opencode-cli'`
     and `Content-Type: application/json` + `User-Agent` headers; new access
     token stored, `expiresAt` advanced, result `ok`.
   - rotation: fixture returns a new `refresh_token` → `setTokens` received
     it; fixture returns **no** `refresh_token` → old one kept.
   - `invalid_grant` (S1 error shape `{_tag, error, error_description}`) →
     `clearTokens()` called, result `auth-expired`.
   - 500 / transport refusal (`127.0.0.1:1`) / malformed body →
     `network-error`, `clearTokens()` NOT called.
   - **single-flight:** two concurrent `getValidAccessToken()` with an
     expired session against a slow fixture (paused message) → exactly one
     fixture request, both callers get the same result.
   - `revokeAndWipe()`: exactly 2 POSTs (refresh-hint then access-hint,
     order asserted via fixture log), `clearTokens()` called even when the
     fixture answers 500 or the server is down.
   - not-expired token → zero requests, `ok` with the stored token.
   - print `PASS <name>` lines + `ALL PASS`; dummy literals only in output.

**Acceptance criteria:**

- [x] `gjs -m tests/oauth-manager-test.js` exits 0, `ALL PASS`, covering
      every bullet above (fixture request counts asserted).
- [x] Single-flight proven by fixture request count (2 callers → 1 POST).
- [x] `clearTokens()` is called on `invalid_grant` and after every
      `revokeAndWipe()` (asserted), and NOT on network errors.
- [x] `client.js` + `oauth.js` still contain zero logging statements (grep).

**Verification (runnable):**

```bash
cd /home/god/github.com/malyshevio/gnome-shell-opencode-indicator
gjs -m tests/oauth-manager-test.js && echo MANAGER-TEST-OK
grep -nE "console\.|\.log\(|print\(" extension/lib/client.js extension/lib/oauth.js && echo 'FAIL: logging' || echo NO-LOG-OK
grep -c 'dummy-access-token-m3' /tmp/opencode/m3-s3/*.log   # expect 0 outside test stdout
```

**Dev loop:** `gjs -m` only; fixture server is loopback (zero external
traffic).

---

### S4 — `lib/signin.js`: device-flow sign-in (no listener) + tests

**Target files:** `extension/lib/signin.js`, `tests/signin-test.js`

**Implementation notes:**

1. `extension/lib/signin.js` — `SignInFlow` class, injected seams
   (`openUrl`, `postJson`, `nowSec`, `setTimer`/`clearTimer`,
   `deviceCodeEndpoint`, `deviceTokenEndpoint`, `onWaiting?`) so the whole
   flow is testable without a browser or the real AS:
   - `run()` → `{kind:'ok', tokens} | {kind:'error', error} |
     {kind:'timeout'} | {kind:'cancelled'}`; `cancel()` aborts (user closes
     prefs / extension disable).
   - Step 1: `postJson(deviceCodeEndpoint, buildDeviceCodeRequest())` →
     `parseDeviceCodeResponse`; error → `{kind:'error', error}`.
   - Step 2: hand the human the result — call
     `onWaiting({verificationUriComplete: resolveVerificationUri(…),
     userCode, launchFailed})` and open the browser via
     `openUrl(resolvedUri)` (production:
     `Gio.AppInfo.launch_default_for_uri`). **A launch failure does NOT
     abort the flow** — it sets `launchFailed: true` in the `onWaiting`
     payload (prefs shows the manual-approval strings) and the flow keeps
     polling; the human can always approve manually via `user_code`.
   - Step 3: poll loop driven by `nextPollStep` (S2) — `setTimer` waits
     `intervalSec` (first poll after one `interval`, never faster), then
     `postJson(deviceTokenEndpoint, buildDevicePollRequest(deviceCode))` →
     `classifyTokenResponse` → `nextPollStep`; `slow_down` raises the
     interval by 5 s; deadline = the device code's `expiresAt` (`expires_in`
     ≈ 600 s) → `{kind:'timeout'}` (the S2 state machine never sleeps past
     it); terminal error → `{kind:'error', error}`.
   - **Every path tears down**: `clearTimer` on the pending timer, abort any
     in-flight request via a `Cancellable`, and no source survives
     `run()`'s resolution (pair `setTimer`/`clearTimer` — the S6-of-002
     audit style). The class never logs (zero output statements).
2. `tests/signin-test.js` — `gjs -m`, fully offline: loopback `Soup.Server`
   fixtures for `deviceCodeEndpoint`/`deviceTokenEndpoint` (S3-of-002
   `pause()` pattern; scripted per-request responses in the S1 shapes), a
   **fake timer seam** (manual advance — asserts wait durations exactly, no
   real 5 s sleeps), and a fake `openUrl`:
   - happy path: fixture answers pending, pending, slow_down, ok →
     `{kind:'ok', tokens}` with the fixture's dummy literals; poll waits
     asserted as 5, 5, 10 (slow_down raises and persists); fixture request
     JSON keys asserted (`grant_type`, `device_code`, `client_id`).
   - `openUrl` receives the **resolved absolute** URI for a server-relative
     `verification_uri_complete` (fixture value) — end-to-end resolution
     proof; `onWaiting` payload carries `userCode`.
   - device/code 4xx/5xx → `{kind:'error'}`; terminal `invalid_grant` on a
     poll → `{kind:'error'}`, **no further polls** (fixture log).
   - deadline: fixture `expires_in: 2` + always-pending polls →
     `{kind:'timeout'}` at the deadline (fake clock), no further polls.
   - `cancel()` mid-wait → `{kind:'cancelled'}`, zero further polls, fake
     timer queue empty (teardown proof).
   - `openUrl` throws → flow continues (`launchFailed: true` delivered via
     `onWaiting`), and a later ok poll still resolves `{kind:'ok'}`.
   - print `PASS <name>` lines + `ALL PASS`; dummy literals only in output.

**Acceptance criteria:**

- [x] `gjs -m tests/signin-test.js` exits 0, `ALL PASS`, including the
      wait-duration assertion (5/5/10 s), the deadline case, and the cancel
      teardown case (zero polls and zero pending timers after each
      resolution).
- [x] No `Soup.Server`/listener exists in `signin.js` (grep for
      `Soup.Server` in production files prints nothing) — the only sockets
      are the S3/S4 test fixtures.
- [x] Zero logging statements in `signin.js` (grep).

**Verification (runnable):**

```bash
cd /home/god/github.com/malyshevio/gnome-shell-opencode-indicator
gjs -m tests/signin-test.js && echo SIGNIN-TEST-OK
grep -nE "console\.|\.log\(|print\(" extension/lib/signin.js && echo 'FAIL: logging' || echo NO-LOG-OK
grep -n "Soup.Server" extension/lib/signin.js && echo 'FAIL: listener' || echo NO-LISTENER-OK
```

**Dev loop:** `gjs -m` only — no shell, no browser (the `openUrl` seam makes
the flow headless; the real browser run is S7).

---

### S5 — Schema keys + resolver OAuth source

**Target files:**
`extension/schemas/org.gnome.shell.extensions.opencode-limits.gschema.xml`,
`extension/lib/keys.js`, `tests/keys-test.js`

**Implementation notes:**

1. Schema: add the three keys of Context "GSettings schema additions"
   (`oauth-access-token` `s`, `oauth-refresh-token` `s`, `oauth-expires-at`
   `x` default `0`). **No `oauth-client-id` key** — the client id is the
   constant `OAUTH_CLIENT_ID` in `lib/oauth.js` (design decision 1).
   Recompile `glib-compile-schemas --strict`. Do not rename existing keys.
2. `lib/keys.js` — insert step 2 (before the `key-auto-detect` gate):
   - New optional injection `getOauthCredential` —
     `async () => ({key} | {error: 'auth-expired'|'network-error'} | null)`.
     `SOURCES.OAUTH = 'oauth'`.
   - `{key}` → return `{key, source: 'oauth'}` (chain stops — do NOT touch
     auto-detect sources).
   - `{error: kind}` → return `{key: null, source: 'oauth', errorKind: kind}`
     (**propagate, never fall through** — design decision 3).
   - `null`/undefined → continue the existing chain unchanged
     (`key-auto-detect` still gates only sources 3–5).
   - Missing `getOauthCredential` injection (older callers) behaves as
     `null` — the existing `keys-test.js` suites must keep passing unmodified
     except where they enumerate `SOURCES`.
3. `tests/keys-test.js` — extend (keep all existing assertions):
   - priority: oauth beats `auth-json`/`service`/`account-json`; settings
     beats oauth; oauth works with `key-auto-detect=false`.
   - `{error:'auth-expired'}` / `{error:'network-error'}` → returned with
     `errorKind`, zero file reads / fetches after step 2 (the existing
     "chain untouched" counting seams).
   - `null` credential → the exact pre-existing chain results.
   - `SOURCES.OAUTH === 'oauth'`.

**Acceptance criteria:**

- [x] `glib-compile-schemas --strict` exits 0 and all three new keys read
      back their defaults via `gsettings` (`''`, `''`, `0`).
- [x] `gjs -m tests/keys-test.js` exits 0 `ALL PASS` — all sprint-002
      assertions still green **plus** every new bullet.
- [x] `keys.js` remains zero-logging and `gi://`-free (greps).

**Verification (runnable):**

```bash
cd /home/god/github.com/malyshevio/gnome-shell-opencode-indicator
glib-compile-schemas --strict extension/schemas/ && echo SCHEMA-OK
GSETTINGS_SCHEMA_DIR=$PWD/extension/schemas gsettings get org.gnome.shell.extensions.opencode-limits oauth-expires-at   # → uint64 0 / int64 0
gjs -m tests/keys-test.js && echo KEYS-TEST-OK
grep -nE "console\.|\.log\(|gi://" extension/lib/keys.js && echo 'FAIL' || echo PURE-OK
```

**Dev loop:** `gjs -m` + schema recompile (`./scripts/install-dev.sh` for
the symlinked checkout) — no shell restart.

---

### S6 — Shell wiring: refresh-before-fetch, oauth signals, sign-in-expired state

**Target files:** `extension/extension.js` (only)

**Implementation notes:**

1. `enable()`: build `this._tokenManager = new TokenManager({getTokens,
   setTokens, clearTokens, postJson: (url, body, opts) =>
   this._client.postJson(url, body, opts), nowSec: () =>
   Math.floor(Date.now()/1000), deviceTokenEndpoint: DEVICE_TOKEN_URL,
   revocationEndpoint: REVOCATION_URL})` (client id is the module constant
   `OAUTH_CLIENT_ID` — no settings read) with GSettings store seams (read
   the three keys; `setTokens` writes `oauth-expires-at`/
   `oauth-refresh-token` first and `oauth-access-token` **last**;
   `clearTokens` sets `''`/`''`/`0`). If S9 has landed first, reuse its
   `makeGsettingsTokenStore` from `lib/oauth.js` instead of an inline store
   (record which); never block on S9 — an inline store is fine.
2. `_refresh()`: pass `getOauthCredential: () =>
   this._tokenManager.getValidAccessToken()` into `resolveKey`; map the
   resolver result as today plus: `errorKind` present →
   `_renderError(errorKind === 'network-error' ? 'network-error' :
   'auth-expired', 'oauth')` (the `auth-expired`+`oauth` row renders the new
   exact strings of Context decision 3 — extend the local `STATUS_LABELS` map
   and `usage.statusHint` caller with the new variant; `statusHint` itself is
   in `lib/usage.js` — if the hint string must live there, that file may
   change too, keep it pure).
3. New signal `changed::oauth-access-token` → the same guarded refresh as
   `changed::api-key` (S6-of-002 policy: bypass 60 s throttle, respect
   `_inFlight` — this also drops the manager's own post-refresh write's
   signal while the fetch is in flight). Disconnect it in `disable()` (add to
   the signal inventory).
4. `disable()` stays **synchronous** (comment-aware grep form from Context);
   the TokenManager needs no teardown (it holds no sources — the flow's
   server/timer are prefs-side), but null it and make sure no `await`
   continuation touches actors after disable (liveness-token pattern).
5. Test-only seams for the harness (S5-of-002 precedent, no production
   logic): mutable endpoint fields on `stateObj._tokenManager`
   (`_deviceTokenEndpoint`, `_revocationEndpoint`) and the client base URL
   already injectable — so the harness can run the whole chain against
   loopback fixtures.

**Acceptance criteria:**

- [x] Harness, fixture token endpoint + fixture `/usage` (both loopback,
      dummy tokens): with `oauth-refresh-token` set and `oauth-expires-at`
      in the past, enable → exactly **1** token-POST **then** 1 usage-GET
      (fixture logs `TREQ=1 UREQ=1`), popup `_state.kind === 'ok'`,
      `_state.source === 'oauth'`, bars rendered from the fixture usage.
- [x] Same setup with a non-expired token → **0** token-POSTs
      (`TREQ=0 UREQ=1`).
- [x] Fixture token endpoint answers `invalid_grant` → popup shows the
      exact `Sign-in expired or invalid` / `Sign in again in Preferences`
      strings (Eval'd status-row labels, string comparison), the three oauth
      keys are wiped (`gsettings` reads `''`/`''`/`0`), `_state.kind
      === 'auth-expired'`.
- [x] Single-flight end-to-end: two `_refresh()` calls while the fixture
      token POST is paused → one `TREQ`, one `UREQ`.
- [x] `changed::oauth-access-token` wired: Eval-write a token via gsettings
      → `_fetchCount` +1 (guarded); signal disconnected after disable
      (inventory grep pairs every `connect`/`disconnect`, incl. the new one).
- [x] Clean teardown: 5× enable→disable with tokens present → after every
      disable `GetExtensionErrors` `(@as [],)`, `find_source_by_id` shows
      the timer gone (S8-of-002 technique), zero `JS ERROR`, comment-aware
      `async disable` grep prints nothing.

**Verification (runnable):** headless fresh-process harness in
`/tmp/opencode/m3-s6/` (**with the mandatory dconf snapshot/restore
wrapper**); Eval snippets per the S4/S6-of-002 patterns:

```bash
# inside the throwaway session (fixture servers started by the driver):
gsettings --schemadir … set … oauth-refresh-token 'dummy-refresh-token-m3'
gsettings --schemadir … set … oauth-expires-at 1          # epoch past
gsettings --schemadir … set … oauth-access-token 'dummy-access-token-m3'   # commit last
./scripts/reload.sh   # or gnome-extensions enable <uuid>
gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell \
  --method org.gnome.Shell.Eval "const i = Main.panel.statusArea['opencode-limits@malyshevio.github.io'];
    JSON.stringify([i._state, i._fetchCount, i._statusPrimary.text, i._statusHint.text])"
grep -nE 'timeout_add|source_remove|\.connect\(' extension/extension.js   # inventory: pair each
grep -nE 'async[[:space:]]+disable' extension/extension.js | grep -vE '^[0-9]+:[[:space:]]*//' && echo 'FAIL' || echo SYNC-DISABLE-OK
# dconf restore + settings reset run automatically by the wrapper
```

**Dev loop:** headless fresh-process harness per JS edit (ESM cache). Dummy
token literals only in GSettings during these tests; wiped by the wrapper.

---

### S9 — Prefs "OpenCode account" UI: sign-in host, token persistence, sign-out

> Scope-gap fix (S4 feedback): the Context's prefs account UI was owned by no
> task in S1–S8 while S7's manual acceptance assumes it exists. Ordered
> **after S5** (the three `oauth-*` schema keys must exist — hard dependency)
> and **before S7**; independent of S6 (either order). Task IDs S1–S8 are
> deliberately not renumbered so the recorded feedback stays valid; this is
> the next free number.

**Target files:** `extension/prefs.js` (main). `extension/lib/signin.js` +
`extension/lib/oauth.js` — small pure touch-ups only where wiring/testability
demands (notes 5–6); `SignInFlow`/`TokenManager` behavior and public surfaces
stay exactly as S3/S4 shipped. `tests/prefs-account-test.js` (new).

**Implementation notes:**

1. **Group + state row** — exactly the Context "Prefs UI (exact strings)"
   table: new group titled `OpenCode account`, added to the page **above**
   the `API key` group; one `Adw.ActionRow` (title `OpenCode account`,
   subtitle per the table) with a suffix box holding the buttons — portable
   widgets only (`Adw.ActionRow` + suffix `Gtk.Button`; no `Adw.ButtonRow`,
   libadwaita ≥ 1.6). No group description — no string is specified for one;
   do not invent strings.
2. **Buttons** (labels exact; `…` = U+2026):
   - `Sign in with OpenCode…` — visible when signed out, **insensitive while
     the flow runs**. Click → `SignInFlow` (S4): inject `postJson` from a
     `UsageClient` (`lib/client.js`) and `onWaiting`; everything else is S4's
     production defaults.
   - `Sign out` — visible when signed in. Click → `TokenManager.revokeAndWipe()`
     (S3) with the same `postJson` and the GSettings store of note 5. **No
     confirmation dialog** — the plan specifies none (decision 5 is a direct
     revoke-then-wipe; see S9 risk 3).
   Only one button is visible at a time (each plan-listed label appears
   exactly in its specified state).
3. **State row mapping** — the exact six rows (binary; ellipsis and `%s`
   substitutions exact):

   | Phase | Subtitle | Hint | Buttons |
   |---|---|---|---|
   | signed out (idle) | `Not signed in` | (empty) | `Sign in with OpenCode…` visible + sensitive |
   | flow running, browser opened | `Waiting for browser…` | `Approval code: %s` (`%s` = `user_code`) | sign-in visible, **insensitive** |
   | flow running, launch failed | `Waiting for approval…` | `%s (code %s)` (resolved `verification_uri_complete`, `user_code`) | sign-in visible, **insensitive** |
   | signed in | `Signed in` | (empty) | `Sign out` visible |
   | flow failed | `Sign-in failed` | (empty) | back to signed-out buttons |
   | flow timed out | `Sign-in timed out` | (empty) | back to signed-out buttons |

   The error subtitles persist until the next button click. A `cancelled`
   result (window closing) updates nothing — the window is going away.
   Waiting payloads come from `onWaiting({verificationUriComplete, userCode,
   launchFailed})` (S4; the URI is already resolved). `user_code` and
   `verification_uri_complete` are display material (secrets rule);
   token values and `device_code` appear nowhere. `org_id` is ignored in M3 —
   **no account label** (Context: identity display is out of M3 scope, no
   `oauth-account` key); the signed-in row is exactly `Signed in`.
4. **Persistence on `run()` → `{kind:'ok', tokens}`** — write the S5 keys via
   the store seam with the **commit-last order** (design decision 1):
   `oauth-expires-at` (`x`, epoch **seconds**) and `oauth-refresh-token`
   first, `oauth-access-token` **last**. `error`/`timeout`/`cancelled` write
   nothing. **Hard dependency: S5 checked first** — the schema keys must
   exist and compile. After the write the row flips to `Signed in`.
5. **GSettings store seam** — `makeGsettingsTokenStore(settings)` in
   `extension/lib/oauth.js` beside `TokenManager` (pure JS, zero `gi://`;
   duck-typed `get_string`/`set_string`/`get_int64`/`set_int64` so a mock is
   trivial): `getTokens()` → `{accessToken, refreshToken, expiresAt}`,
   `setTokens(partial)` with the commit-last order, `clearTokens()` =
   `''`/`''`/`0`. S6 needs the identical seam for the shell-side manager —
   if S9 lands first S6 reuses it; if S6 already shipped an inline store,
   leave it (no retroactive refactor without a flag).
6. **Pure UI model for testability** — plain `gjs -m` **cannot** import
   `prefs.js` (verified 2026-12-10: its `ExtensionPreferences` base
   `resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js` resolves
   only inside the prefs process → `IMPORT-FAIL`). So the note-3 mapping
   lives as a small pure export in `extension/lib/signin.js` beside the flow
   (e.g. `accountUiModel(state)` → `{subtitle, hint, signInVisible,
   signInSensitive, signOutVisible}`). Touch-up boundary: notes 5–6 are the
   ONLY permitted `lib/` changes; if anything more seems needed — stop and
   flag to planner instead of expanding.
7. **Prefs wiring** (`prefs.js`, keep it thin GTK glue): build the flow on
   click; `run()`'s result drives the row per note 3. Also connect
   `changed::oauth-refresh-token` → re-derive the row (so a shell-side wipe
   on `invalid_grant` (S6) or an external sign-out flips it back to
   `Not signed in`); disconnect it on close (signal inventory pairing).
8. **Cancel/teardown on window close** — on the window's `close-request`:
   `flow.cancel()` if a flow is running (S4 tears down timers/cancellable —
   the pending device code expires server-side, risk 6) and
   `client.destroy()`; disconnect the `changed::` handler. No `await` in the
   handler; the process may exit right after.
9. **Security** — zero `console`/`.log(`/`print(` in `prefs.js` and the
   touched `lib/` files (M2 grep standard extends here); never display or
   log token values or `device_code`; display-safe only: `user_code`,
   `verification_uri_complete`, the strings above, HTTP/OAuth error codes.
   Dummy literals only in tests/harness (`dummy-access-token-m3`,
   `dummy-refresh-token-m3`) — never real tokens (they live in the real
   dconf; the harness must not copy them into evidence).

**Acceptance criteria:**

- [x] `gjs -m tests/prefs-account-test.js` exits 0 with `ALL PASS`, asserting
      by exact string equality all six rows of note 3 (including `…` and the
      `%s` substitutions), the button flags per phase (sign-in insensitive
      while running, model-level), the commit-last persistence order via a
      mock store (`oauth-expires-at`, `oauth-refresh-token`,
      `oauth-access-token`), zero writes on `error`/`timeout`/`cancelled`,
      and sign-out = exactly 2 ordered revocation POSTs (loopback fixture,
      refresh-hint then access-hint) then an unconditional wipe `''`/`''`/`0`
      even when the fixture answers 500.
- [x] Existing suites pass unmodified-green (`signin`, `oauth`,
      `oauth-manager`, `keys`, `usage` → `ALL PASS`) — the `lib/` touch-ups
      are purely additive.
- [x] Headless prefs run (throwaway session, mandatory dconf snapshot/restore
      wrapper): `s9-prefs-signed-out.png` shows group `OpenCode account`
      above `API key`, subtitle `Not signed in`, and the `Sign in with
      OpenCode…` button; after writing dummy tokens (refresh token +
      `oauth-expires-at`, access token **last**) a reopened prefs shows
      `Signed in` + `Sign out` in `s9-prefs-signed-in.png`; `prefs-exit=0`
      in both runs.
- [x] Source self-check inside `tests/prefs-account-test.js` over the
      `prefs.js` source: `close-request` handler connected and calling
      `cancel()`/`destroy()`; `changed::oauth-refresh-token` connected and
      disconnected; every note-3 string literal present; zero logging
      statements.
- [x] Zero token material in logs/evidence: the redaction-safe count over the
      throwaway-session journal + harness logs is 0; the dummy-literal grep
      over the journal is 0 (literals appear only in test stdout); no real
      token value is read into any evidence file.
- [x] `./scripts/pack.sh` green — audit passes with the touched `lib/*.js` in
      the zip and nothing from `tests/`.
- [x] Zero `opencode.ai` traffic in this task (loopback fixtures only) — no
      live-budget line (budget table unchanged).

**Verification (runnable):**

```bash
cd /home/god/github.com/malyshevio/gnome-shell-opencode-indicator
gjs -m tests/prefs-account-test.js && echo PREFS-ACCOUNT-TEST-OK
gjs -m tests/signin-test.js && gjs -m tests/oauth-test.js && gjs -m tests/oauth-manager-test.js \
  && gjs -m tests/keys-test.js && gjs -m tests/usage-test.js   # all ALL PASS
grep -nE "console\.|\.log\(|print\(" extension/prefs.js extension/lib/signin.js extension/lib/oauth.js \
  && echo 'FAIL: logging' || echo NO-LOG-OK
./scripts/pack.sh | tail -3
```

Headless prefs (harness in `/tmp/opencode/m3-s9/`; **dconf snapshot/restore
wrapper mandatory** — S8-of-002 hazard; pattern = sprint-002 S5-verification
item (7) prefs screenshot + S6 harness hygiene):

```bash
# inside the throwaway session:
gnome-extensions prefs opencode-limits@malyshevio.github.io & sleep 3
gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell \
  --method org.gnome.Shell.Screenshot false false /tmp/opencode/m3-s9/s9-prefs-signed-out.png
# close prefs; dummy tokens (access token LAST), reopen prefs:
gsettings --schemadir … set … oauth-refresh-token 'dummy-refresh-token-m3'
gsettings --schemadir … set … oauth-expires-at 1
gsettings --schemadir … set … oauth-access-token 'dummy-access-token-m3'
# → screenshot s9-prefs-signed-in.png; close → prefs-exit=0
# wrapper wipes the three keys + restores /org/gnome/shell/enabled-extensions at exit
```

**Dev loop:** `gjs -m tests/prefs-account-test.js` for the model/store/flow
wiring (loopback fixtures, fastest — no shell); `prefs.js` UI iterations =
reopen the prefs window (fresh service process per open — hot, no restart),
or the headless `gnome-extensions prefs` run above for screenshots; no shell
restart at any point.

**Risks / open questions (S9-specific):**

1. **Dynamic flow UI is not clickable headlessly** — there is no Eval into
   the prefs process (S6's Eval seams are shell-only) and an
   endpoint-override hook in `prefs.js` is rejected for the same drift/EGO
   reasons as `oauth-client-id` (design decision 1). The waiting rows,
   mid-flow button sensitivity and close-mid-flow are therefore proven at
   the model + S4-flow layer (fixtures) and by source self-check; the real
   browser rows stay S7's acceptance (risks 6/7/10 unchanged).
2. **Two buttons, not one switching button** — the plan's Context wording
   ("Button label X (idle/signed-out) … Button label `Sign out` when signed
   in") is ambiguous; S9 pins two suffix buttons with per-state visibility so
   every listed label appears exactly in its specified state. If one
   label-switching button is preferred, it is a small change — decide before
   S7, not during it.
3. **No confirmation before Sign out** — the plan specifies none; the wipe is
   unconditional by design (decision 5) and re-sign-in is cheap. A confirm
   dialog would introduce strings not in the plan → planner/product decision
   if wanted.
4. **No account label in M3** — `org_id`/email display would need new keys +
   strings; the Context explicitly scopes identity display out (no
   `oauth-account` key) and M3 ignores `org_id`. The signed-in row is exactly
   `Signed in`; identity display is an M4+ planner decision.

---

### S7 — Manual-in-the-loop: real device-flow sign-in, forced refresh, sign-out, clean-profile proof

**Target files:** none in the repo (evidence + "Coder feedback");
manual-in-the-loop in the **real session** + one assisting harness run.

**Depends on:** S6 (shell bars wired) **and** S9 (the prefs "OpenCode account"
UI) — both must be checked first; the buttons S7 clicks are S9's.

**Implementation notes:**

1. **Clean-profile setup** (the ROADMAP acceptance (a) condition, simulated
   without uninstalling the local OpenCode — the auto-detect gate does it):
   `api-key = ''`, `key-auto-detect = false`. Verify beforehand via the
   resolver that no source fires (`none` state in the popup).
2. **Real sign-in (human):** open prefs (`gnome-extensions prefs`) →
   "Sign in with OpenCode…" (the S9 button) → the browser opens at `verification_uri_complete`
   (device approval page; `user_code` shown in prefs as the fallback) →
   approve → within one poll `interval` prefs shows `Signed in`. Then:
   - Objective evidence (harness, throwaway shell — tokens flow via dconf,
     so the throwaway extension resolves them too): popup `_state.kind
     === 'ok'`, `_state.source === 'oauth'`, three bars == a fresh reference
     `/usage` fetch with the OAuth Bearer (the S8-of-002 §A compare pattern;
     percents are not secrets). **This is ROADMAP acceptance (a)** and the
     S1 pending row's live re-confirmation of `/usage`.
3. **Forced refresh (robot, ≤ 2 live operations):** `gsettings … set …
   oauth-expires-at <now-100>` → the next `_refresh()` performs a real
   `refresh_token` grant at `/console/auth/device/token` → `/usage` again
   with the rotated access token → popup `ok`. Record `refreshed=yes`,
   `rotated=yes/no` (in-memory compare of the refresh token before/after),
   `expires_in` value — **never token values**. **This is acceptance (b)**
   and settles the contract table's "rotation — source-verified only" row.
4. **Sign-out (human):** prefs "Sign out" (the S9 button) → assert: the best-effort
   revocation POSTs fire (server-side effect is not observable — note that
   in the transcript) and the three keys read `''`/`''`/`0` via `gsettings`
   **and** `dconf read` (acceptance (c) core), popup falls back to the
   `none`/auto-detect state after the change signal. Then re-enable
   auto-detect (`key-auto-detect = true`, `api-key = ''`) to leave the
   machine in its normal state.
5. **Optional re-sign-in** at the human's choice if they want to keep using
   the extension via OAuth afterwards (≈ 1 operation; note it in the
   transcript) — otherwise the machine ends the sprint signed out.
6. Redaction sweep over the whole transcript + journal: token patterns built
   in memory from the dconf values **before the wipe** (capture them in the
   python process only), counts only — must be 0 everywhere (acceptance (d)
   evidence). `device_code` values count as credential material; `user_code`
   values are display material (allowed).

**Acceptance criteria:**

- [x] With `api-key=''` + `key-auto-detect=false`, the browser device-flow
      sign-in alone yields `ok` bars with `_state.source === 'oauth'` and
      the reference compare matches (ROADMAP acceptance (a)).
- [x] Forced expiry → automatic refresh → `ok` again without any user
      action; `rotated` answer recorded (acceptance (b)).
- [x] After Sign out: all three oauth keys empty in both `gsettings` and
      `dconf` (acceptance (c)).
- [x] Zero token-material hits in journal + evidence (acceptance (d)
      evidence for the verdict).

**Verification (runnable):** the human checklist + harness Eval commands of
S6; the compare script is the S8-of-002 `reference.js` pattern pointed at
the oauth Bearer. Every step's output lands in `/tmp/opencode/m3-s7/`.

**Dev loop:** real session for the browser steps (prefs is hot — window
reopen re-imports); harness for the objective reads. ≤ 6 live operations
(budget table).

---

### S8 — M3 acceptance sweep + hygiene + dconf-safe torture

**Target files:** none (verification + this file's checkboxes; the coder
reports, the planner records the verdict).

**Implementation notes:**

1. Walk the ROADMAP M3 acceptance paragraph bullet by bullet with fresh
   evidence (one consolidating harness run **plus** the S7 manual evidence
   for the browser-bound bullets — mark clearly which is which):
   - **(a) clean profile sign-in alone → three bars** — S7 step 2 evidence
     (or a fresh manual run if the human is available); harness-verified
     `source === 'oauth'` + bar compare.
   - **(b) refresh keeps working after `expires`** — S7 step 3 evidence
     (`refreshed=yes`); plus the S3/S6 fixture proofs of rotation and
     single-flight.
   - **(c) revocation/logout leaves no tokens on disk** — after sign-out:
     `gsettings get` ×3 + `dconf read` ×3 are empty; a repo+`/tmp`+journal
     scan finds no token-material file content (the in-memory pattern
     count); `tests/fixtures/` and evidence contain only dummy literals.
   - **(d) no token material in logs** — the redaction-safe count over
     `journalctl` (gnome-shell + gjs) for the whole sprint window = 0;
     `Authorization`/`Bearer`/`rt_`/`st_` marker greps = 0 in logs; the
     code grep: zero `console`/`.log(`/`print(` in `lib/oauth.js`,
     `lib/signin.js`, `lib/keys.js`, `lib/client.js`, and the prefs flow.
2. Torture (harness, **dconf snapshot/restore wrapper mandatory**):
   enable→disable ×5 with oauth tokens present (timer armed) → per toggle:
   `GetExtensionErrors` `(@as [],)`, timer source `find_source_by_id` →
   gone, no `opencode-limits*` actors, signal inventory paired, no
   `JS ERROR`; the `changed::oauth-access-token` storm case (write 3 keys
   rapidly) collapses to ≤ 1 fetch (`_inFlight` guard).
3. Packaging: `./scripts/pack.sh` → audit green with `lib/oauth.js` +
   `lib/signin.js` in the zip (dynamic check), nothing from `tests/`. If an
   install smoke runs: **unlink the dev symlink first** (S7-of-002 incident),
   restore with `./scripts/install-dev.sh`.
4. Test-data reset: the three oauth keys at their pre-sprint values (empty
   unless the human re-signed in at S7 step 5), `api-key ''`,
   `key-auto-detect true`, `polling-interval 300`, dev symlink intact, repo
   tree clean (harness/evidence in `/tmp/opencode/m3-s8/`).
5. Paste the four-bullet evidence table into "Coder feedback" for the
   planner's verdict (S8-of-sprint-002 format).

**Acceptance criteria:**

- [x] All four ROADMAP M3 acceptance bullets have recorded passing evidence
      in one table (browser-bound evidence may reference the S7 run — say so
      explicitly).
- [x] 5× armed toggle torture: no leftovers, no errors, no orphan sources;
      settings-storm collapses to ≤ 1 fetch.
- [x] Redaction-safe token-leak counts are 0 across journal + evidence +
      repo for the whole sprint window.
- [x] Test values reset; checkboxes S1–S9 all marked (or blockers listed).

**Verification (runnable):** the commands of notes 1–4 (sub-checks reuse
S6's Eval snippets and S7's compare script); final summary pasted into
"Coder feedback".

---

## Dev loop (per task)

| Task | Files touched | Reload path |
|---|---|---|
| S1 | — (probe scripts in `/tmp/opencode/m3-s1/`) | ✅ done (history) — `gjs -m` scripts; manual browser click for probe B |
| S2 | `lib/oauth.js`, `tests/` | `gjs -m tests/oauth-test.js` — no shell |
| S3 | `lib/oauth.js`, `lib/client.js`, `tests/` | `gjs -m tests/oauth-manager-test.js` — no shell (loopback fixtures) |
| S4 | `lib/signin.js`, `tests/` | `gjs -m tests/signin-test.js` — no shell (loopback fixtures, fake timer + `openUrl` seams) |
| S5 | schema, `lib/keys.js`, `tests/` | `gjs -m` + `glib-compile-schemas` — no shell |
| S6 | `extension.js` (+ maybe `lib/usage.js` hint string) | **Headless fresh-process harness per JS edit** (dconf snapshot/restore wrapper) |
| S9 | `prefs.js`, `lib/signin.js`/`lib/oauth.js` touch-ups, `tests/` | `gjs -m tests/prefs-account-test.js` (loopback fixtures, no shell) + reopen prefs window / headless `gnome-extensions prefs` + Screenshot for the static states |
| S7 | — | Real session (prefs hot; browser manual) + one assisting harness run |
| S8 | — | One consolidating harness run (dconf-safe) + read-only `journalctl` |

Log watching throughout (real session, read-only):
`journalctl -f -o cat /usr/bin/gnome-shell | grep -E 'opencode|JS ERROR'`
(plus `… /usr/bin/gjs` for prefs noise).

## Risks / open questions

1. **Device-flow residues** (S1 closed the big unknowns; these remain):
   revocation call semantics + body shape are **unverified** (the CLI never
   calls `revocation_endpoint`) — the plan sends a best-effort JSON
   `{token, token_type_hint}` and tolerates any outcome, so a wrong shape
   cannot break acceptance (c) (the wipe is unconditional), only the
   best-effort hardening; refresh rotation and the success-token schema are
   **source-verified only** — S7 records `rotated=yes/no` live within
   budget. (The original plan's registration / `client_secret` /
   redirect-port risks are **retired** — S1 blocker verdicts: moot / not
   triggered / consent page rejects probe-registered clients structurally.)
2. **`supports_org_scope: true` follows the CLI** (S1); `org_id?` in the
   token response is ignored in M3 (no org UI). If the API later requires
   an org header or scopes per call, that surfaces as `auth-expired`/4xx —
   flag to planner (M4+ scope), don't improvise headers.
3. **Access token on `/usage` is verified but undocumented** (research) —
   the `oc_sk_` key chain remains the fallback (resolver keeps all M2
   sources below OAuth). If the AS revokes session tokens' `/usage` access
   in the future, the extension degrades to key sources — not breakage.
4. **401-on-`/usage` with a token that looks fresh** (server-side
   revocation, clock skew) currently renders `Sign-in expired or invalid`
   without a forced-refresh retry — a one-shot 401→refresh→retry is
   **deferred to M4** (noted, not silently dropped).
5. **Shared-dconf double edge:** oauth keys live in the user's real dconf, so
   harness runs and the real session see the same tokens (by design —
   that is the product). Consequences to manage: harness token writes poke
   the real session's extension (S6-of-002 note g: expect one-shot reactive
   fetches), and the S8 wipe of `org.gnome.shell enabled-extensions` risk
   applies to **every** throwaway session — the snapshot/restore wrapper is
   mandatory, not optional.
6. **Prefs process lifetime:** the flow dies if the user closes the prefs
   dialog mid-sign-in — `cancel()` tears the poll timers down and the
   pending device code expires harmlessly server-side (600 s TTL), no
   tokens written. Accepted UX; the `expires_in` deadline (600 s) and the
   `Waiting for browser…`/`Waiting for approval…` states are the
   mitigation. If the `org.gnome.Shell.Extensions` service's ~2 s exit rule
   ever bites earlier than the dialog close (unexpected), the flow must move
   to a `Gio.Subprocess`-free redesign — flag to planner, don't improvise.
7. **Browser launch from the prefs service** (`Gio.AppInfo.launch_default_for_uri`)
   is unverified in a throwaway/headless session — expected to work in the
   real session only; S7 is the proof. Failure mode is not a crash: the
   flow keeps polling with `launchFailed: true`, and the human approves
   manually via the shown `verification_uri_complete` + `user_code`.
8. **CF 1010 on the device/revocation endpoints** (same Cloudflare
   front-end): `postJson` MUST send the explicit User-Agent; S1's 10
   requests (including both `/auth/device/*` endpoints) never triggered CF
   with a descriptive UA — keep it that way. If `error code: 1010` ever
   appears, report to planner (UA policy change is a planner/orchestrator
   decision — never rotate UAs silently).
9. **dconf plaintext tokens** (flagged deviation, design decision 1):
   consistent with the existing `api-key` convention and AGENTS; libsecret
   hardening is post-1.0 and would be a planner-led deviation.
10. **Human-bound checks** (S1 probe B, S7): the real browser flow cannot be
    automated; pre-agreed per sprint-001/002 precedent. If the human is
    unavailable during the cycle, S7/S8 browser-bound bullets block the
    verdict on acceptance (a)/(b)/(c) — say so, don't substitute fixture
    evidence for them silently.
11. **Politeness:** S1 is closed at 10/10. The remaining sprint has **≲ 10
    live operations** (S7 ≤ 6, S8 ≤ 4; budget table above); the RFC 8628
    poll loop is the single sanctioned bounded sequence (≥ 5 s spacing,
    `expires_in` deadline) and counts as one operation. Regression re-runs
    count in — sprint-002 overran by re-running; cut optional re-runs
    first, never run any other loop of live requests.
12. **`tests/` never ships** — pack root is `extension/`; the dynamic audit
    covers `lib/oauth.js`/`lib/signin.js` automatically. Dummy token
    literals in tests/fixtures are safe by construction.
13. **EGO minimalism** — the OAuth code is the most review-sensitive part of
    the project: keep every file small, "why"-comments only, zero prompt
    artifacts (M5 review risk).
14. **`usage.js` touch in S6** (new `statusHint` variant for the `oauth`
    source) keeps the module pure — if the hint string can live in
    `extension.js`'s `STATUS_LABELS` area instead, prefer that (fewer pure-
    module changes); decide at implementation and record it.
15. **Server-relative verification URI resolution** (`resolveVerificationUri`):
     S1 observed server-relative shapes only. The resolver passes absolute
     URIs through and handles origin-relative + console-relative forms (RFC
     3986); an empty/unparseable value is rejected in
     `parseDeviceCodeResponse` → `Sign-in failed` subtitle, not a crash. If
     a new URI shape ever appears, fix the resolver — flag to planner.

## Coder feedback / blockers (coder fills during execution)

### S1 — OAuth unknowns: live probes + decision table (2026-12-10)

**Headline.** The plan's `authorization_code` + PKCE + loopback flow **does not
work against the Console**: the consent page rejects every probe-built link
(`This authorization link is incomplete. Start the sign-in again from the
application.`, twice — plain and with `scope=usage`). The CLI's real sign-in is
a **device flow** on custom Console endpoints with a fixed public client id
(`opencode-cli`), *not* the discovery-document `authorization_code` grant.
Registration works and issues no secret; the working flow needs no
registration at all. CF 1010 was never triggered with a descriptive
`User-Agent`.

Probe scripts (outside the repo, nothing here is shipped):
`/tmp/opencode/m3-s1/{probe-a.js,probe-b.js,probe-c.js,fixture-as.js,leakcheck.py}`
with transcripts `probe-a.out`, `probe-b.out`, `probe-b-retry.out`,
`probe-b-dry.out` (loopback rehearsal), `probe-c.out`, `leakcheck.out`.

**Live-request ledger — 10 / 10, all one-shot, zero loops:**

| # | Request | Result |
|---|---|---|
| 1 | `GET /.well-known/oauth-authorization-server` | 200 |
| 2 | `POST registration_endpoint` (RFC 7591, public client) | 201, no secret |
| 3 | `POST token_endpoint` bogus code **+** `client_id` | 400 `invalid_grant` |
| 4 | `POST token_endpoint` bogus code **no** `client_id` | 400, empty body |
| 5 | `POST registration_endpoint` (probe B, exact redirect_uri) | 201, no secret |
| 6 | `GET /console/oauth/authorize` page (HTML, diagnose) | 200, client-rendered |
| 7 | `GET /console/assets/index-DpB-UGoa.js` (string table) | 200 |
| 8 | `POST /auth/device/code` `{client_id:"opencode-cli",supports_org_scope:true}` | **200** |
| 9 | `POST /auth/device/token` device grant, bogus `device_code` | 400 `invalid_grant` |
| 10 | `POST /auth/device/token` refresh grant, bogus token | 400 `invalid_grant` |

The two browser navigations (authorize attempts) were the human's browser, not
counted as our requests; they spent 0 API calls because no code was ever
issued. Budget is now exhausted — no further live probes in S1.

**Filled decision table** (each row says whether it is live-observed or
source-verified; source = official CLI at `sst/opencode` HEAD ≈ v2.5.1,
`packages/core/src/plugin/provider/opencode.ts`):

| Probe (request) | Observed | Decision |
|---|---|---|
| GET discovery (1) | 200. Fields: `issuer`, `authorization_endpoint`, `token_endpoint`, `registration_endpoint`, `revocation_endpoint`, `response_types_supported=[code]`, `response_modes_supported`, `grant_types_supported=[authorization_code, refresh_token, urn:ietf:params:oauth:grant-type:token-exchange]`, `code_challenge_methods_supported=[S256]`, `token_endpoint_auth_methods_supported=[none]`, `revocation_endpoint_auth_methods_supported`, `authorization_response_iss_parameter_supported`. **No `scopes_supported`, no device grant, no `device_authorization_endpoint`.** | Endpoint constants of the plan confirmed, no drift. The document is incomplete w.r.t. the real CLI flow. |
| POST registration_endpoint (1) | 201. Fields: `client_id`, `client_id_issued_at`, `client_name`, `grant_types`, `redirect_uris`, `response_types`, `token_endpoint_auth_method`. `client_id` = `oac_…`, len 30, opaque (not a UUID). **`client_secret`: absent** (both registrations). Echoed `token_endpoint_auth_method=none`. | Registration works, no secret, so no "client_secret required" path. But **not needed**: the working flow uses the fixed public `opencode-cli`. |
| POST token_endpoint, bogus code, **with** `client_id` (1) | 400 `invalid_grant` (`error_description`: "Unknown or already used authorization code"; extra `_tag` field). | Registered public client is accepted at the AS token endpoint; the error is about the code, not the client (`invalid_client` never seen). |
| POST token_endpoint, bogus code, **without** `client_id` (1) | 400 with an **empty body** (no JSON, no `error` code). | `client_id` must be sent for a structured error; omission is not an "accepted public client" signal. |
| Manual PKCE loop, human at browser | Consent page: `This authorization link is incomplete…` **twice** — (a) `response_type, client_id, redirect_uri, code_challenge, code_challenge_method=S256, state`, exact registered redirect URI; (b) same + `scope=usage`. | **Unreachable: the Console consent page rejects probe-registered clients structurally.** Cause evidence (labeled inference): the consent UI is the Console-app consent screen — its bundle ships messages `oauth.error.invalidClient` / `invalidScope` / `oauth.incomplete` and console-scoped permissions (`scope.keys`, `scope.usage`, `scope.billing`, …), i.e. it expects a Console-registered **app** with scopes, not a bare RFC 7591 client. |
| **Device flow:** `POST /auth/device/code` (1) | **200**. Fields: `device_code` (len 40), `user_code` (len 9), `verification_uri`, `verification_uri_complete`, `expires_in=600`, `interval=5`. Verification URLs are **server-relative** (the CLI resolves them against `https://opencode.ai/console/`). | The supported sign-in for our use case: JSON body `{client_id:"opencode-cli", supports_org_scope:true}`, no redirect URI, no listener, no registration. |
| **Device poll:** `POST /auth/device/token`, `grant_type=urn:ietf:params:oauth:grant-type:device_code` (1) | 400 `invalid_grant` for an unknown `device_code`; body fields `_tag`, `error`, `error_description`. | Pending approval is signalled by `error=authorization_pending` and throttling by `error=slow_down` (source); anything else (`invalid_grant`, `expired_token`, …) is terminal → sign-in failed. |
| **Refresh grant:** `POST /auth/device/token`, `grant_type=refresh_token` (1) | 400 `invalid_grant` for a bogus token; same `_tag`/`error`/`error_description` shape. | Refresh lives at `/console/auth/device/token`, **not** the discovery `token_endpoint`; `invalid_grant` ⇒ `auth-expired` (matches the plan's mapping). |
| refresh response has `refresh_token`? | Not live (no approved session; budget). Source: token schema is `{access_token, refresh_token, expires_in, org_id?}` — `refresh_token` is **required**, and the CLI stores `token.refresh_token` on every refresh. | Rotation-aware persist (plan default) is correct: persist the returned refresh token when present, keep the old one otherwise. |
| `expires_in` present? | Not live. Source: required in the token schema; device code carries `expires_in=600` too. | `expiresAt = now + expires_in`; keep the 600 s fallback for an absent value. |
| no `refresh_token` in response | Not reachable (authorization_code path unusable). | n/a — the "refresh impossible" blocker path is retired with that flow. |
| `/usage` with a fresh access token | Not re-run in S1 (budget exhausted after the mechanism change). Prior live verification 2026-12-09 with a CLI `st_…` session token: HTTP 200. | Keep OAuth Bearer on `/usage`; the live re-confirmation moves to S7. |
| dynamic port vs registered port | Moot — the device flow has no `redirect_uri` and no port. | **Per-sign-in registration and loopback-port matching are not needed.** |

**Mechanism as implemented by the CLI (what M3 should mirror):**

1. `POST https://opencode.ai/console/auth/device/code`, JSON
   `{client_id:"opencode-cli", supports_org_scope:true}` →
   `{device_code, user_code, verification_uri, verification_uri_complete,
   expires_in, interval}`.
2. Open `verification_uri_complete` (resolve relative against
   `https://opencode.ai/console/`) in the browser; show `user_code` as a
   fallback.
3. Poll `POST https://opencode.ai/console/auth/device/token`, JSON
   `{grant_type:"urn:ietf:params:oauth:grant-type:device_code",
   device_code, client_id:"opencode-cli"}` every `interval` s (5 s):
   `authorization_pending` → keep waiting, `slow_down` → +5 s, token → done.
4. Token: `{access_token, refresh_token, expires_in, org_id?}`; the CLI then
   reads `GET /api/user` and `GET /api/orgs` (Bearer) for metadata.
5. Refresh: same endpoint,
   `{grant_type:"refresh_token", refresh_token, client_id:"opencode-cli"}`;
   400 + `invalid_grant` ⇒ signed out (local credential removal only).
6. **Sign-out:** the CLI only deletes the local credential — it never calls
   `revocation_endpoint`. M3's revoke-then-wipe stays viable but is optional
   hardening; its live status semantics remain unobserved.

**Blocker verdicts**

| Pre-declared blocker | Verdict |
|---|---|
| `refresh_token` missing | **Not triggered** (contract guarantees it; unobserved live). |
| `client_secret` required | **Not triggered** — no secret ever issued; device flow authenticates with `client_id` only. |
| Port matching / redirect_uri | **Moot** — no redirect in the working flow. |
| CF 1010 on token endpoints | **Not triggered** on any of the 10 requests (descriptive `User-Agent`). |
| Authorization_code + PKCE usable | **Triggered (new)** — rejected by the Console consent page twice; the discovery document's `authorization_code` grant is not usable by third-party loopback clients. |

**Scope note for the planner (not applied — the plan is not rewritten).**
M3's design decisions 1 (storage keys), 3 (resolver priority), 5 (sign-out) and
6 (where unknowns are probed) survive. What changes is the sign-in plumbing:
design decision 2 (flow host = prefs, loopback listener) and the S2/S3/S4
protocol shapes. Concretely: no `Soup.Server` listener, no `redirect_uri`, no
PKCE verifier/state, no registration, no `parseRedirectQuery`; instead a
device-code request, a poll loop with `interval`/`slow_down` handling in
prefs (not the shell), and `TokenManager` pointed at
`https://opencode.ai/console/auth/device/token` with JSON bodies. The
`oauth-*` GSettings keys stay as designed (`oauth-client-id` becomes either
unused or holds the constant `opencode-cli`). `lib/client.js` needs a JSON
POST (`postJson`) rather than `postForm`. Estimated effort is the sprint
planner's call; S1 does not implement any of it.

**Pending manual step: none for S1.** The device flow's human approval is an
M3/S7 step (open `verification_uri_complete`, approve in the browser) and
needs no probe secret retained here — the probe's device code expired with its
600 s TTL and was never written to disk (only lengths were printed).

### S2 — `lib/oauth.js`: pure device-flow core (2026-12-10)

**Status: done.** `extension/lib/oauth.js` (zero `gi://`, zero I/O, zero
timers, zero output) + `tests/oauth-test.js` (67 assertions, `gjs -m`).
No network, no GSettings, no shell; nothing in the repo outside those two files
changed.

**Module surface** (all exported; comments cite the contract/verification
status inline):

- Constants: `OAUTH_CLIENT_ID='opencode-cli'`, `CONSOLE_BASE`,
  `DEVICE_CODE_URL`, `DEVICE_TOKEN_URL`, `REVOCATION_URL` (`…/console/auth/
  oauth/revoke`, shape unverified), `TOKEN_HINT_REFRESH`/`TOKEN_HINT_ACCESS`
  (RFC 7009 strings for S3's revocation bodies).
- Builders: `buildDeviceCodeRequest()`, `buildDevicePollRequest(deviceCode)`
  (grant type `urn:ietf:params:oauth:grant-type:device_code`),
  `buildRefreshRequest(refreshToken)`, `buildRevocationBody(token, hint)`.
- Parsers: `parseDeviceCodeResponse(status, bodyText, nowSec)` (deadline
  `now+expires_in`, absent → `+600`; `interval` absent → 5; requires
  `device_code`, `user_code` and a resolvable `verification_uri_complete`;
  `verificationUri` falls back to the complete URI when the plain field is
  absent), `resolveVerificationUri`, `classifyTokenResponse(status, bodyText,
  nowSec)`.
- State: `nextPollStep({deadlineAt, intervalSec}, classification, nowSec)`,
  `needsRefresh(tokens, nowSec)`.

**Implementation decisions worth the planner's eye** (all inside the S2 brief,
none expand scope):

1. Error results are **short machine codes only** — the OAuth `error` value
   when the body has one, else `http-<status>` / `invalid_response`. No body
   text, `error_description`, `_tag` or credential value is ever echoed
   (asserted: `device-code-error-no-credential-echo`,
   `classify-error-no-token-echo`).
2. `pending`/`slow_down` are recognised **only on HTTP 400** (the plan's
   wording, RFC 8628); the same body on another status is a plain error that
   preserves the code (`classify-pending-requires-400`).
3. `nextPollStep`'s `wait` result echoes `deadlineAt` + the raised
   `intervalSec`, so S4 persists slow_down by rebuilding its state from the
   result (`poll-slow-down-interval-persists`). Deadline rule implemented as
   the plan's `nowSec + forSec > deadlineAt` **plus** `nowSec >= deadlineAt`
   (a reached deadline is terminal even if a zero interval would "fit"); a
   wake-up landing exactly on the deadline is still scheduled and the *next*
   step fails (`poll-wait-at-exact-deadline-boundary`,
   `poll-step-after-boundary-expires`). `ok`/terminal-error resolve before the
   deadline check (a token that arrives at the buzzer still wins).
4. `needsRefresh`: `expiresAt === 0` means "no expiry info" — a stored access
   token is used as is; only a missing access token triggers a refresh then
   (plan's design decision 4 / the S2 test table row).
5. `resolveVerificationUri` also handles the protocol-relative shape
   (`//host/…` → `https:…`); empty/unparseable → `null`, which
   `parseDeviceCodeResponse` turns into `invalid_response` (risk 15: no crash).

**Verification (all run in the repo root, 2026-12-10):**

```text
$ gjs -m tests/oauth-test.js          → exit 0, 67 × PASS, ALL PASS
$ grep -nE "gi://" extension/lib/oauth.js               → no match  (PURE-OK)
$ grep -nE "console\.|\.log\(|print\(" extension/lib/oauth.js → no match (NO-LOG-OK)
$ ./scripts/pack.sh | tail -3         → "OK: zip audit passed (5 required
                                        entries present, nothing unexpected)";
                                        unzip listing has lib/{client,keys,usage,oauth}.js,
                                        nothing from tests/
```

Passing case groups (names in the suite): constants (`constants-client-id`,
`constants-endpoints`, `constants-token-hints`); builders
(`build-device-code-request`, `build-device-poll-request`,
`build-refresh-request`, `build-revocation-body-{refresh,access}-hint`);
URI resolution (`resolve-{relative-path,absolute-path,absolute-uri-passthrough,
external-absolute-passthrough,protocol-relative,empty-null,missing-null}`);
device-code parsing (`device-code-s1-shape` incl. `expiresAt=now+600`/
`intervalSec=5` and server-relative URIs, `-expires-interval-fallbacks`,
`-absolute-uris`, `-missing-{device-code,user-code,complete-uri}`,
`-empty-complete-uri`, `-malformed-json`, `-non-200-{error-code,no-body}`,
`-error-no-credential-echo`); token classification (`classify-pending`,
`-slow-down`, `-ok-with-rotation-schema`, `-ok-without-refresh-token`,
`-ok-without-expires-in`, `-invalid-grant`, `-expired-token`,
`-refresh-grant-bogus-token`, `-pending-requires-400`, `-junk-body`,
`-200-missing-access-token`, `-200-non-string-access-token`, `-500-empty`,
`-error-no-token-echo`); poll machine (`poll-pending-waits-interval`,
`-slow-down-adds-5s`, `-slow-down-interval-persists`, `-ok-done`,
`-terminal-error-fails`, `-pending-near-deadline-expires`,
`-deadline-reached-expires`, `-past-deadline-expires`,
`-slow-down-near-deadline-expires`, `-wait-at-exact-deadline-boundary`,
`-step-after-boundary-expires`, `-ok-wins-over-deadline`,
`-error-wins-over-deadline`, `-unknown-classification-fails`); refresh skew
(`refresh-fresh`, `-at-skew-minus-1s`, `-at-skew-boundary`, `-expired`,
`-no-access-token`, `-no-tokens`, `-no-args`, `-expires-at-zero-keeps-token`,
`-expires-at-zero-no-access`, `-without-refresh-token`); module purity
(`purity-source-loaded`, `-no-gi-imports`, `-no-logging`, self-checked by
reading the module source).

**Regression:** `gjs -m tests/usage-test.js` → ALL PASS;
`gjs -m tests/keys-test.js` → ALL PASS. `tests/client-live-test.js` was **not
run** — it makes live `opencode.ai` `/usage` requests unconditionally and the
sprint politeness budget has no S2 line for it (S1 closed at 10/10); it imports
only `client.js`/`usage.js`/`keys.js`, none of which changed. Its syntax was
checked out-of-tree (`node --check` on a copy) to rule out a packaging-time
surprise. If the planner wants it re-run, that is one live operation from the
S7/S8 budget.

**Notes / surprises for planning (none blocking):**

- GJS 1.90 has no global `URL` constructor, so the suite's purity self-check
  walks `import.meta.url` with `Gio.File` instead. Test-only; the module itself
  stays `gi://`-free.
- Fixtures use only obviously fake literals (`dummy-device-code-m3`,
  `dummy-user-code` display value, `dummy-access-token-m3`,
  `dummy-refresh-token-m3`, `dummy-refresh-token-m3-rotated`); no real key,
  token or body content is read or printed.
- No changes to `client.js` in this task — `postJson` is S3.

### S3 — `TokenManager` + `postJson` + loopback fixture suite (2026-12-10)

**Status: done.** `extension/lib/oauth.js` gains `TokenManager` (still zero
`gi://`, zero I/O of its own, zero timers, zero output); `extension/lib/client.js`
gains `postJson`; `tests/oauth-manager-test.js` is new (87 assertions, `gjs -m`,
loopback `Soup.Server` AS fixture). Nothing else changed — `extension.js` is
untouched (S6 wires the manager), no schema/packaging edits were needed.

**Module surface added:**

- `UsageClient.postJson(url, bodyObj, {timeoutMs, cancellable})` →
  `{status, bodyText}`. The old private `_get` became a shared `_request(method,
  url, {headers, bodyText, contentType, timeoutMs, cancellable})`; `fetchUsage`
  and `fetchJson` use it with `GET`, `postJson` sends `JSON.stringify(bodyObj)`
  as `Content-Type: application/json` via `set_request_body_from_bytes`
  (libsoup ≥ 3.0). Same explicit descriptive `User-Agent`
  (`opencode-limits/0.1 (gnome-shell-extension)`), same per-request
  cancellable/timeout linking, same `destroy()` semantics (a destroyed client
  rejects `postJson`). No `postForm` ever existed in the tree — nothing to
  remove.
- `TokenManager` (exported from `lib/oauth.js`), constructor
  `{getTokens, setTokens, clearTokens, postJson, nowSec, deviceTokenEndpoint,
  revocationEndpoint, clientId = OAUTH_CLIENT_ID, timeoutMs = 15000}`. Seam
  field names match S6's planned test injection points
  (`_deviceTokenEndpoint`, `_revocationEndpoint`).
  - `getValidAccessToken()` → `{kind:'ok', token}` | `{kind:'auth-expired'}` |
    `{kind:'network-error'}` | `{kind:'none'}`. Refresh decision is S2's
    `needsRefresh` (60 s skew, `expiresAt 0` = no expiry info). **Single-flight:**
    `_refreshPromise` is assigned before the first `await`, so a second caller
    that arrives while the refresh is in flight awaits the same promise instead
    of spending the (possibly rotating) refresh token twice.
  - Persist: `{accessToken, refreshToken, expiresAt}` via `setTokens`; a
    returned `refresh_token` wins, otherwise the stored one is kept (rotation-
    aware). `expiresAt` is classified against the **post-response** clock so a
    slow exchange does not shorten the token; absent/0 `expires_in` → `now+600`
    (S2 rule, unchanged).
  - Failure mapping: refresh `invalid_grant`/`expired_token` → `clearTokens()` +
    `auth-expired`; transport throw/timeout, any non-2xx, malformed body, plain
    errors, and `pending`/`slow_down` on a refresh → `network-error` with the
    tokens **kept** (design decision 4).
  - `revokeAndWipe()`: refresh-hint POST then access-hint POST (bodies from
    `buildRevocationBody`, `clientId` applied to the refresh grant body by
    override so the module constant stays authoritative), each individually
    wrapped so any status/failure/timeout is tolerated; the wipe
    (`clearTokens()`) runs **unconditionally** afterwards. Rejections are
    impossible except from a broken storage seam (documented in the class).
  - `DEFAULT_TOKEN_TIMEOUT_MS = 15000` (new module constant) is passed to every
    POST: a token exchange is a small JSON round trip on the resolver's path,
    so it should not wait out the session-wide 30 s timeout.

**Why an extra `timeoutMs` seam:** it is the only deviation from the plan's
constructor list, added so the "revocation times out" case is provable in the
suite (~240 ms with `timeoutMs: 120`) instead of 2×30 s. Production default is
15 s; S6's factory takes the default.

**Tests** (`tests/oauth-manager-test.js`, 87 × `PASS`, `ALL PASS`): happy
refresh (one POST; body exactly `grant_type`/`refresh_token`/`client_id`;
`Content-Type: application/json`; descriptive UA; **no `Authorization` header**;
rotation persisted plus `expiresAt = now+3600`; one `setTokens` write);
no-rotation (old refresh token kept, `expiresAt = now+1800`);
`invalid_grant`/`expired_token` → `auth-expired` + exactly one `clearTokens`,
no write, no token/description echo in the result; 500 / malformed body /
`authorization_pending` / `slow_down` / connection refusal
(`http://127.0.0.1:1`) → `network-error`, zero wipes, tokens untouched;
single-flight via a paused fixture response (2 callers → 1 fixture request,
both get `ok`, one write); not-expired and `expiresAt 0` sessions → zero
requests; empty session → `none`; access-token-missing-but-refresh-present →
refresh; sign-out → exactly 2 ordered POSTs (refresh-hint then access-hint,
bodies asserted), one wipe, tokens empty; sign-out with 500, with the endpoint
down, and with a hanging endpoint (per-request timeout) → no throw, one wipe
each; destroyed-client `postJson` rejects and sends nothing; module purity
self-check (no `console`/`.log(`/`print(` in `client.js` + `oauth.js`).

**Verification (repo root, 2026-12-10):**

```text
$ gjs -m tests/oauth-manager-test.js        → exit 0, 87 × PASS, ALL PASS
$ gjs -m tests/oauth-test.js                → ALL PASS (67)
$ gjs -m tests/usage-test.js                → ALL PASS
$ gjs -m tests/keys-test.js                 → ALL PASS
$ node --check extension/lib/client.js      → exit 0
$ node --check extension/lib/oauth.js       → exit 0
$ grep -nE "console\.|\.log\(|print\(" extension/lib/{client,oauth}.js
                                            → no match (NO-LOG-OK)
$ grep -nE "gi://" extension/lib/oauth.js   → no match (PURE-OK)
$ ./scripts/pack.sh                         → "OK: zip audit passed"; zip has
                                              lib/{client,keys,usage,oauth}.js,
                                              nothing from tests/
```

`tests/client-live-test.js` was **not** run (live `opencode.ai` traffic; no S3
budget line; it imports `client.js`, whose `fetchUsage`/`fetchJson` signatures
are unchanged, and the suite's syntax was checked out-of-tree in S2). Zero
`opencode.ai` requests were made in this task — fixture servers are loopback.

**Notes / surprises for planning (none blocking):**

- The token POSTs carry **no** `Authorization` header (the grant body is the
  credential); asserted in the suite so nobody "helpfully" adds the Bearer token
  to a token exchange later.
- `setTokens` receives the full triple; the "access token written last" commit
  ordering stays S6's job (the manager cannot see key ordering).
- `TokenManager` never logs and its error results are short kinds only — the
  S3 leak scan over the suite output is 0 dummy-literal hits (the suite prints
  case names only).
- `device_code` plays no role in S3 (device grant is S4); the manager only ever
  sends refresh and revocation bodies.
- Fixture pattern reused from S3-of-002: paused `ServerMessage` + explicit
  `unpause` after `set_response` — verified again in this environment
  (libsoup 3 / GJS 1.90.2). Held messages whose client request timed out are
  dropped without answering (the connection is already gone); the suite exits
  cleanly.

### S4 — `lib/signin.js`: device-flow sign-in (2026-12-10)

**Status: done.** Two new files and nothing else: `extension/lib/signin.js`
(`SignInFlow`, 286 lines incl. comments) and `tests/signin-test.js` (97
assertions, `gjs -m`, three consecutive green runs). `prefs.js`,
`extension.js`, the schema and the existing `lib/` modules are untouched — the
S4 brief is the flow module only.

**Surface (as planned):**

- Constructor seams: `postJson`, `openUrl`, `nowSec`, `setTimer`/`clearTimer`,
  `deviceCodeEndpoint`, `deviceTokenEndpoint`, `onWaiting` (+ `timeoutMs`;
  see below). Defaults are the production values, so prefs only has to inject
  `postJson` + `onWaiting`: the default `openUrl` is
  `Gio.AppInfo.launch_default_for_uri`, the default timers are one-shot
  `GLib.timeout_add_seconds`.
- `run()` → `{kind:'ok', tokens}` | `{kind:'error', error}` |
  `{kind:'timeout'}` | `{kind:'cancelled'}` (it never rejects for protocol
  failures). Sequence: `buildDeviceCodeRequest` → POST → `parseDeviceCodeResponse`
  → `openUrl(verificationUriComplete)` → `onWaiting({verificationUriComplete,
  userCode, launchFailed})` → poll via `buildDevicePollRequest` /
  `classifyTokenResponse` / `nextPollStep`.
- `cancel()` → stops the pending poll timer, cancels the flow's
  `Gio.Cancellable` (created per run, passed to every POST), lets `run()`
  resolve `cancelled`. Every exit path runs one `_teardown()` (timer removed,
  wait resolver dropped, cancellable cancelled, `_running = false`).

**Decisions worth the planner's eye** (inside the brief, none expanded):

1. `timeoutMs` (default 15000) is the only seam added beyond the plan's list:
   every device-code/poll POST carries an explicit per-request timeout (AGENTS
   networking rule; same rationale as S3's token timeout), and it makes a
   hanging endpoint testable instead of waiting out libsoup's 30 s.
2. **The first poll also goes through `nextPollStep`** (as a synthetic
   `{kind:'pending'}` answer) instead of a raw `setTimer(intervalSec)`, so the
   deadline rule covers the first wait too. Consequence: a device code whose
   `expires_in` is shorter than one `interval` now fails `timeout` with **zero
   polls** instead of sleeping past its own deadline (`deadline-short-ttl-*`
   cases). The plan only pinned the later waits; this closes the same hole one
   step earlier.
3. Wait durations: the happy path's fake-timer schedule is **5, 5, 5, 10** (one
   interval before the first poll, then the state machine's waits) and the
   **gaps between polls** are 5, 5, 10 — the plan's wording. Both are asserted
   (`happy-waits`, `happy-poll-gaps`), as is the slow_down interval persisting
   into the last wait.
4. `openUrl` is attempted *before* `onWaiting` so the payload reports an
   accurate `launchFailed` (a launch attempt is milliseconds). A synchronous
   throw and a rejected promise both count as a failed launch; polling
   continues and a later ok poll still resolves `ok` (`open-url-failure-*`).
   This is the prefs "manual approval" row of the Context table.
5. `cancel()` is a no-op unless `run()` is in progress (so a prefs close after
   the flow finished is harmless and the same instance can run again later);
   `run()` rejects a concurrent second call. No public state beyond that.
6. Result values stay short machine codes (`invalid_grant`, `expired_token`,
   `invalid_response`, `http-<status>`, `network-error`); the poll deadline's
   `expired` maps to `{kind:'timeout'}`. No body text, `error_description` or
   credential is ever echoed — asserted in three case groups, and the module
   has zero output statements.
7. `signin.js` imports `Gio` + `GLib` (default browser launch + timer) and the
   protocol helpers from `./oauth.js`. It imports no `Soup` and starts no
   listener — checked by grep **and** by the suite reading its own module
   source (`purity-signin-no-listener`, `purity-signin-no-server-hooks`).

**Tests** (`tests/signin-test.js`, 97 × `PASS`, `ALL PASS`): loopback
`Soup.Server` fixtures for device/code and device/token (scripted per request,
`pause()`-held answers for the in-flight-cancel case), fake clock + fake timer
queue (no real interval sleeps), recorded `openUrl`/`onWaiting`/`postJson` opts,
and one driver that fires each scheduled interval and yields to the loopback
round trip. Case groups:

- `happy-*` — pending, pending, slow_down, ok: 1 device-code POST + 4 polls;
  exact request bodies (device code `{client_id, supports_org_scope}`, polls
  `{grant_type: urn:…:device_code, device_code, client_id}`), JSON content
  type, descriptive UA, every request carrying cancellable + timeout;
  `openUrl` receives the **resolved absolute** URI for the fixture's
  server-relative `verification_uri_complete`; one `onWaiting` payload with
  `userCode` + `launchFailed:false`; tokens
  `{accessToken, refreshToken, expiresAt: start+25+3600}`.
- `open-url-failure-*` — `openUrl` throws: `launchFailed:true` delivered, the
  URI is still reported, polling continues and resolves `ok`.
- `device-code-{http-500,error-body,missing-user-code}-*` — `http-500`,
  `invalid_client`, `invalid_response`: no poll, no timer, no browser, no
  `onWaiting`, no credential/description echo.
- `device-code-transport-*` — connection refused → `network-error`, zero
  fixture requests.
- `poll-{invalid-grant,expired-token}-*` — terminal error after exactly one
  poll, no further polls 40 ms later, no echo.
- `deadline-*` — `expires_in: 2, interval: 1`, always pending → `timeout`,
  waits `[1,1]`, **elapsed exactly 2 s** (never past the deadline), 2 polls;
  and `expires_in: 2, interval: 5` → `timeout` with **0 polls** (decision 2).
- `cancel-wait-*` — cancel while the second interval is pending: `cancelled`,
  1 poll, timer queue empty, `_timerId` null, `_running` false, `cancel()`
  idempotent, no poll afterwards.
- `cancel-inflight-*` — cancel while a poll answer is held by the fixture:
  `cancelled`, the flow's `Gio.Cancellable` is cancelled, the held message is
  never answered (the request was in flight when cancel landed), timer queue
  empty, no further polls.
- `purity-signin-*` — module source: no logging, no `Soup`, no
  handler/listen/pause hooks.

**Verification (repo root, 2026-12-10):**

```text
$ gjs -m tests/signin-test.js              → exit 0, 97 × PASS, ALL PASS
                                             (3 consecutive runs, identical)
$ gjs -m tests/oauth-test.js               → ALL PASS (67)
$ gjs -m tests/oauth-manager-test.js       → ALL PASS (87)
$ gjs -m tests/usage-test.js               → ALL PASS
$ gjs -m tests/keys-test.js                → ALL PASS
$ node --check extension/lib/signin.js     → exit 0
$ node --check tests/signin-test.js        → exit 0
$ grep -nE "console\.|\.log\(|print\(" extension/lib/signin.js → no match
$ grep -n "Soup" extension/lib/signin.js   → no match
$ ./scripts/pack.sh                        → "OK: zip audit passed"; zip has
                                              lib/{client,keys,oauth,signin,usage}.js,
                                              nothing from tests/
```

**Zero `opencode.ai` traffic:** every case injects loopback endpoints (or
`127.0.0.1:1` for the transport case) and the suite always injects `openUrl`;
the only `opencode.ai` strings in the test file are expected-value assertions
for the resolved verification URI, never request URLs.

**Scope question for the sprint planner (not implemented — no silent scope
expansion).** The Context describes the prefs "OpenCode account" UI (state row,
`Sign in with OpenCode…` / `Sign out`, the four exact subtitle/hint strings,
`Waiting for browser…` vs `Waiting for approval…`) and fixes the flow host as
the prefs process, but **no task in S1–S8 owns it**: S5 is schema + resolver,
S6 is shell wiring, and S7 assumes the button already exists. Unassigned
pieces: (a) the prefs group + exact strings, (b) persisting `run()`'s `tokens`
into the three GSettings keys (access token written last), (c) wiring
`TokenManager.revokeAndWipe()` to the Sign out button, (d) calling
`cancel()` when the prefs window closes. S4 shipped only the flow module as
briefed; the estimate/ordering decision is yours, and risks 6/7 (prefs process
lifetime, headless browser launch) stay unverified until S7 either way.

> **Planner status marker (2026-12-10): resolved — task S9 added below
> (between S6 and S7); it owns (a)–(d). Ordered after S5, before S7. Task IDs
> S1–S8 were deliberately not renumbered so this recorded feedback stays
> valid; nothing above is rewritten.**

**Notes / surprises (none blocking):**

- The suite reads `flow._cancellable` / `flow._timerId` / `flow._running` for
  its teardown and abort proofs — private-field reads are test-only, the
  production surface is `run()` + `cancel()`.
- GJS exits 0 on the cancelled-mid-POST case with a `paused` fixture message
  still held; the suite drops it explicitly (answering a dead connection is
  pointless) — same libsoup behaviour S3 recorded.
- `tests/client-live-test.js` was **not** run (live traffic, no S4 budget
  line); it does not import `signin.js`.
- No prefs/schema edits were made, so nothing else could have regressed; the
  packaging audit auto-covered `lib/signin.js` as the plan predicted.

### S5 — Schema keys + resolver OAuth source (2026-12-10)

**Status: done.** Three files changed: `extension/schemas/…gschema.xml` (three
new keys), `extension/lib/keys.js` (`SOURCES.OAUTH` + step 2 + credential
normalizer), `tests/keys-test.js` (+26 assertions). **`extension/lib/oauth.js`
was not touched**: per the S9 preamble's touch-up boundary, S9 owns
`makeGsettingsTokenStore` (S9 note 5) — nothing in this task needed it.

**Schema** (`glib-compile-schemas --strict` exit 0):

| Key | Type | Default | Notes |
|---|---|---|---|
| `oauth-access-token` | `s` | `''` | summary/description say "stored only in GSettings, never written to logs", and that it is written last on sign-in |
| `oauth-refresh-token` | `s` | `''` | same secret wording |
| `oauth-expires-at` | `x` (int64) | `0` | epoch seconds, `0` = no expiry info |

No `oauth-client-id` (constant `OAUTH_CLIENT_ID` stays in `lib/oauth.js`); no
existing key renamed. `key-auto-detect`'s description gained "…and an OpenCode
session created by signing in", because the toggle no longer governs the whole
chain.

**Resolver** (`resolveKey`), exact semantics as implemented:

1. `api-key` settings value → `{key, source:'settings'}` (unchanged, and the
   credential getter is not even called — asserted).
2. **OAuth session** → `{key, source:'oauth'}`; on a session error →
   `{key:null, source:'oauth', errorKind}` and **stop** (never fall through —
   design decision 3). This step runs **before** the `key-auto-detect` gate, so
   the toggle cannot disable it; it also runs before the `readFile`/`fetchJson`
   required-seam checks, so a resolved session performs zero file reads and zero
   requests (asserted with the existing counting seams).
3. `key-auto-detect === false` → `{key:null, source:'none'}` (unchanged; the
   gate now covers sources 3–5 only).
4–6. auth.json → local service → legacy account.json → none (unchanged).

`getOauthCredential` is optional; **missing** → treated as `null` (pre-S5
callers keep the old chain, existing 39 assertions untouched). `null` →
continue. A **throwing** getter also behaves as `null` (TokenManager never
throws; a broken seam must not take every fallback down).

**One compatibility decision worth the planner's eye (inside keys.js, no
scope expansion).** The S5 contract specifies `{key}` | `{error: kind}` | `null`,
while S6 note 2 plans to inject `TokenManager.getValidAccessToken()` **unchanged**
(`{kind:'ok', token}` | `{kind:'auth-expired'}` | `{kind:'network-error'}` |
`{kind:'none'}`). Passing the manager result to a `{key}`-only consumer would
have silently landed in the auto-detect chain (the dangerous direction). The
normalizer therefore accepts **both** shapes, so S6 can inject the manager call
exactly as planned; both are tested. Deliberate small behaviours, all documented
in the file: `{key:''}` = signed out (chain continues, same convention as
`api-key`); an unrecognized non-null result **throws** (programming error, like
a missing seam) rather than silently falling back.

**For S6 (integration note, not a change here):** `_refresh()` destructures
`{key, source}`; with a session error `key` is `null`, so S6 must test
`errorKind` **before** the existing `key === null` → `_renderError('none', …)`
branch, or the new state silently renders as the generic `none` row instead of
`Sign-in expired or invalid`.

**Tests** (`tests/keys-test.js`, now 65 assertions = 39 pre-existing + 26 new,
`gjs -m`, `ALL PASS`). New cases: `sources-oauth-tag`; oauth beats auth-json /
service / account-json with zero file reads and zero fetches; the settings key
beats oauth with the getter untouched; oauth works with `key-auto-detect=false`
and no file reads; `auth-expired` / `network-error` propagate with `errorKind`
and a zero-read/zero-fetch proof (also with auto-detect off); `null`, missing
injection and a throwing getter all reproduce the pre-existing chain;
TokenManager shapes (`ok`/`none`/`auth-expired`/`network-error`) map as above;
`{key:''}` falls through; an unrecognized result throws. Fixtures are dummy
literals only; no key/token value is printed (the existing source+keylen printer
is unchanged).

**Verification (repo root, 2026-12-10):**

```text
$ glib-compile-schemas --strict extension/schemas/        → exit 0 (SCHEMA-OK)
$ gsettings round-trip (dconf snapshot/restore wrapper)    → defaults ''/''/int64 0;
    strings set/get/reset OK on both secret keys;
    oauth-expires-at: 1893456000 → int64 1893456000,
    9223372036854775807 → int64 9223372036854775807, -1, 0 all exact;
    reset → defaults; wrapper restored dconf (all three keys unset again)
$ gjs -m tests/keys-test.js            → exit 0, 65 × PASS, ALL PASS
$ gjs -m tests/usage-test.js           → ALL PASS (44)
$ gjs -m tests/oauth-test.js           → ALL PASS (67)
$ gjs -m tests/oauth-manager-test.js   → ALL PASS (87)
$ gjs -m tests/signin-test.js          → ALL PASS (97)
$ grep -nE "console\.|\.log\(|print\(|gi://" extension/lib/keys.js → no match (PURE-OK)
$ ./scripts/pack.sh                    → "OK: zip audit passed"; zip has
                                         the schema XML + all five lib/*.js,
                                         nothing from tests/
```

`tests/client-live-test.js` was **not** run (live traffic; no S5 budget line).
**Zero `opencode.ai` traffic in this task** — every case uses file fixtures or
stub seams; the loopback/`opencode.ai` URLs never appear in a request path here.

**Notes / surprises (none blocking):**

- `gsettings get` prints the int64 key as `int64 0` (not `uint64 0`) — the
  sprint's verification comment allowed both; the schema type is `x` as planned.
- The schema's compiled file is regenerated by `pack.sh` each run and stays
  gitignored, as before.
- Nothing connects `changed::oauth-*` yet (S6) and `extension.js` does not pass
  `getOauthCredential` yet, so step 2 is inert in the shipped shell until S6 —
  no behavioural change can regress M2 today.

### S6 — Shell wiring: refresh-before-fetch, oauth signal, sign-in-expired row (2026-12-10)

**Status: done.** `extension/extension.js` is the only changed file (`lib/`
untouched — `usage.js` stayed pure per risk 14's preferred option, and the
inline GSettings store is used because S9's `makeGsettingsTokenStore` does not
exist yet). `stylesheet.css` needed no change: the new state reuses the
existing status-row classes. Harness: `/tmp/opencode/m3-s6/`,
**3 consecutive green runs** (`harness-run1/2/3.log`; run 3 is the clean
evidence copy). 171 assertions, 0 failures, torture delta 0.

**What the shell now does**

1. `enable()` builds `this._tokenManager = new TokenManager({...store,
   postJson: client.postJson, nowSec, deviceTokenEndpoint: DEVICE_TOKEN_URL,
   revocationEndpoint: REVOCATION_URL})` — client id stays the module constant,
   no settings read. The store is `makeSettingsTokenStore(settings)` **inline
   in `extension.js`** (S9 note 5 says S9 owns the shared version in
   `lib/oauth.js`; it is not there yet — S6 must not block on S9). It reads the
   three typed keys (missing keys read as an empty session) and writes with the
   commit-marker order: `oauth-expires-at`, `oauth-refresh-token`,
   `oauth-access-token` **last**.
2. `_refresh()` injects `getOauthCredential: () => tokenManager ?
   tokenManager.getValidAccessToken() : null` and — per the S5 integration
   note — tests `errorKind` **before** the `key === null` branch:
   `_renderError(errorKind === 'network-error' ? 'network-error' :
   'auth-expired', source)`. Refresh-before-fetch is thus the manager's
   (single-flight, rotation-aware) and the popup never silently falls through
   to auto-detect after a session failure.
3. New row strings live in `extension.js` beside `STATUS_LABELS`
   (`OAUTH_STATUS_LABELS` / `OAUTH_STATUS_HINTS`, keyed by kind and applied only
   when `source === 'oauth'`): `auth-expired` → `Sign-in expired or invalid` /
   `Sign in again in Preferences`. Every other OAuth-source error keeps the
   sprint-002 strings verbatim; `usage.statusHint` is untouched. The pair also
   covers a `/usage` 401 with a session (risk 4's row) — same kind/source key.
4. `changed::oauth-access-token` → `_onOauthTokenChanged()`: same guarded
   refresh as `changed::api-key` (bypasses the 60 s throttle, respects
   `_inFlight`) **plus** a self-write filter. This is the one addition beyond
   the plan's wording and it is needed: the manager persists a rotated token
   and wipes an invalid session *itself*, and those writes emit the signal
   after the fetch that produced them (the invalid_grant path has no later
   fetch to absorb it), so the plan's "the signal arrives while the fetch is in
   flight and is dropped" only holds for the success path. The handler therefore
   also drops a signal whose stored access-token value equals the value the
   last resolution ended with (`_oauthTokenSnapshot`, captured in `_refresh`'s
   `finally`, length-only exposed to the harness). Without it one harness run
   proved the popup flip `auth-expired` → `none` right after the wipe.
   Consequence worth recording: an **external sign-out while the popup already
   shows the sign-in-expired row is a no-op** (both states say "sign in
   again"); sign-out from any other state re-resolves normally (verified).
5. `disable()` stays synchronous: the new handler is disconnected (inventory:
   5 connects / 5 disconnects — 4 settings + menu), `_tokenManager`,
   `_tokenStore` and `_oauthTokenSnapshot` are dropped, `client.destroy()`
   aborts a refresh on the wire, and `_refresh`'s liveness token drops any late
   continuation (the store keeps its own Settings reference, so a refresh that
   was already in flight may still persist its rotated tokens — deliberate:
   dropping them would lose a rotated refresh token).
6. Test seams are unchanged production code: `stateObj._tokenManager.
   _deviceTokenEndpoint` / `._revocationEndpoint` and `stateObj._client.
   _baseUrl` (S5-of-002 precedent).

**Verification (repo root, 2026-12-10; `harness-run3.log`)**

```text
$ node --check extension/extension.js                 → EXT-SYNTAX-OK
$ glib-compile-schemas --strict extension/schemas/    → SCHEMA-OK
$ comment-aware async-disable grep                     → SYNC-DISABLE-OK
$ signal inventory: connects=5 disconnects=5           (timeout_add_seconds /
                                                         source_remove paired)
$ logging inventory: logging-statements=2              (only the uuid
                                                         enabled/disabled lines;
                                                         NO-CREDENTIAL-LOGGING-OK)
$ gjs -m tests/{usage,keys,oauth,oauth-manager,signin}-test.js → ALL PASS each
$ ./scripts/pack.sh                                   → "OK: zip audit passed";
                                                        zip has all five lib/*.js
                                                        + extension.js,
                                                        nothing from tests/
```

Harness phases (inside one throwaway `dbus-run-session` headless shell, **3
runs, identical**):

| Phase | Assertion set | Result |
|---|---|---|
| 0/A | enable with no session + auto-detect off → `none`/`none`, both labels, timer + oauth handler armed, **TREQ=0 UREQ=0** | 10 PASS |
| B | seams point at `127.0.0.1:<fixture>` | 2 PASS |
| C (crit. 1) | expired session → **TREQ delta 1 → UREQ delta 1**, `ok`/`oauth`, fixture bars (`90/80/70% left`, `9/8/7em`), rotated access **and** refresh token persisted, expires-at advanced | 10 PASS |
| D (crit. 2) | non-expired token → **TREQ delta 0, UREQ delta 1**, `ok`/`oauth` | 5 PASS |
| E (crit. 3) | `invalid_grant` → `auth-expired`/`oauth`, primary `Sign-in expired or invalid`, hint `Sign in again in Preferences` (exact compare), row+hint visible, TREQ delta 1 / UREQ delta 0, three keys `''`/`''`/`0`, and **2 s later still `auth-expired`** (self-write filter) | 12 PASS |
| F | new session → bars again (TREQ 1/UREQ 1); external sign-out (refresh→expires→access) → `none`/`none` + sprint-002 labels, **0 token POSTs, 0 usage GETs** | 10 PASS |
| G (crit. 5) | `changed::oauth-access-token` write → fetchCount **exactly +1** after a 2 s settle, UREQ +1, TREQ +0 | 5 PASS |
| H (crit. 4) | paused token POST + two `_refresh()` + two concurrent `getValidAccessToken()` → **TREQ 1, UREQ 1**, mid-flight TREQ already 1, both callers `ok` with one shared rotated token | 6 PASS |
| I (crit. 6) | 5× enable→disable with tokens present: per iteration indicator present, `ok`/`oauth`, timer armed; after disable indicator gone, timerId + all 5 handler ids null, client/cancellable/settings/indicator/tokenManager/tokenStore null, snapshot length 0, actor sweep `[]`, `find_source_by_id` → **GONE**, `GetExtensionErrors` `(@as [],)` | 105 PASS |
| J | shell log: **0 `JS ERROR`**, 0 dummy-token literals; fixture totals TREQ=4 UREQ=10 RREQ=0; **0 `opencode.ai` strings in shell.log** | — |

Leak scan: `LEAKCOUNT patterns=4 hits=0` (real auth.json/account.json/service
patterns built in memory, counts only) over shell, fixture, all evidence
JSON/raw/txt; dummy-literal greps in `shell.log`, `fixture.log` and the journal
since run start → 0/0/0.

**dconf hazard rule (S8-of-002) — which mechanism was used.** The harness runs
under a **separate dconf profile** (`DCONF_PROFILE=$OUT/dconf-profile` →
`user-db:m3s6`, db `~/.config/dconf/m3s6`, removed after the run), so the
throwaway session's `gnome-extensions enable/disable` and all oauth-key writes
never reach the user's real dconf. The wrapper additionally snapshots the real
`/org/gnome/shell/enabled-extensions` plus the six extension keys and restores
any drift on exit: **real enabled-extensions UNCHANGED**, `oauth-*` all empty,
`api-key ''`, `key-auto-detect true`, `polling-interval 300`. The real
session's extension was therefore never poked (no reactive one-shot fetches).
Trade-off recorded: the isolated profile means the throwaway session reads the
real **schema defaults** for `org.gnome.shell`, which is all this harness needs.

**Zero live traffic.** Every request went to the loopback fixture: each
lifetime starts with a wiped session (the first refresh resolves `none` before
any network), and the fixture URLs are injected immediately after each enable
before any token is written. TREQ=4 / UREQ=10 / RREQ=0 all hit
`127.0.0.1:<fixture port>`; `grep -c 'opencode\.ai' shell.log` → 0.

**Notes / decisions for planning (none blocking)**

1. **S9 must unify the store (and match the write order).** `lib/oauth.js` has
   no `makeGsettingsTokenStore` yet, so `extension.js` ships the inline
   `makeSettingsTokenStore`. When S9 adds the shared one it should be
   behaviourally identical: `getTokens()` reads the three keys (missing key =
   empty), `setTokens` writes expiry → refresh → access **last**, and
   `clearTokens` clears refresh → expiry → access **last** (the access token is
   the single `changed::` trigger in both directions; clearing it first would
   let a reader see the old access token beside an already-empty refresh token
   and re-spend that refresh token). S6 can then drop the inline copy.
2. **Self-write filter (point 4 above)** is the one behavioural addition beyond
   the plan text, with the failing case recorded. If the sprint planner prefers
   a different rule (e.g. reacting to external sign-out even in the expired
   state), it is a two-line change in `_onOauthTokenChanged`, but then the
   `invalid_grant` acceptance needs a different guard.
3. **`usage.js` untouched** (risk 14): the OAuth strings live in `extension.js`
   next to the other row labels, so the pure module keeps one string table.
4. **The real session still runs the pre-S6 JS (ESM cache).** `./scripts/
   reload.sh` cannot pick up `extension.js` and this build has no
   nested/devkit shell (research §6), so **S7 needs one re-login before its
   manual steps** (or `gnome-extensions` re-enable in a fresh shell process).
   This is not a new hazard, just the ordering constraint for S7/S8.
5. `_oauthTokenSnapshot` is cleared on disable and only ever compared, never
   logged/printed; the harness mirrors its **length** only (`oauthSnapshotLen`).
6. Harness mirrors added to the (out-of-repo) `eval-state.js`:
   `oauthTokenChangedId`, `tokenManagerNull`, `tokenStoreNull`,
   `oauthSnapshotLen`, `clientBase`, `tokenEndpoint`.

**Manual checks left for the human (S7/S8, real session after one re-login)**

- Sign in via prefs (S9 UI) → popup bars appear with `source === 'oauth'`.
- Force `oauth-expires-at` into the past → next refresh keeps the bars (no user
  action).
- Sign out in prefs → popup returns to `No API key configured`
  (`key-auto-detect` on) or `none`.
- Kill the session server-side (or corrupt the refresh token) → popup shows
  `Sign-in expired or invalid` / `Sign in again in Preferences`.


### S9 — Prefs "OpenCode account" UI: sign-in host, token persistence, sign-out (2026-12-10)

**Status: done.** Three shipped files changed plus one new suite: `extension/prefs.js`
(account group + flow/store/sign-out wiring), `extension/lib/signin.js`
(`ACCOUNT_STRINGS`, `ACCOUNT_PHASE`, `accountUiModel` — the note-6 pure mapping),
`extension/lib/oauth.js` (`makeGsettingsTokenStore` — note 5), and
`tests/prefs-account-test.js` (new, **105 assertions**). No schema, stylesheet,
script or packaging change was needed. **`extension/extension.js` was NOT
touched**: S6's inline `makeSettingsTokenStore` stays there per this task's note 5
("if S6 already shipped an inline store, leave it — no retroactive refactor
without a flag"); see note 1 below. The S6 harness therefore needed no re-run
(its acceptance is unaffected by this task).

**What the user sees (exact strings, binary).** New group `OpenCode account`
above `API key`; one `Adw.ActionRow` titled `OpenCode account` with two suffix
`Gtk.Button`s (no `Adw.ButtonRow` — libadwaita 1.4 is the GNOME 45 floor).
Signed out → subtitle `Not signed in`, button `Sign in with OpenCode…`; signed
in → `Signed in`, button `Sign out` (only one button visible at a time). While
the flow runs the sign-in button is insensitive and the row shows
`Waiting for browser…` + `Approval code: <user_code>`, or `Waiting for approval…`
+ `<verification_uri_complete> (code <user_code>)` when the browser launch failed.
A failure leaves `Sign-in failed` / `Sign-in timed out` until the next click; a
`cancelled` result updates nothing. The hint is rendered as the row subtitle's
second line (`Adw.ActionRow` has a single subtitle slot) — no new string was
invented. The signed-in state is derived from `oauth-refresh-token !== ''`, as
the plan specifies (no account label, no `oauth-account` key).

**Wiring.** `SignInFlow` is built on click with only `postJson` (a `UsageClient`)
and `onWaiting` injected — the production browser launch and timers stay S4's.
On `{kind:'ok'}` `makeGsettingsTokenStore(settings).setTokens(result.tokens)` is
the only write (expiry → refresh → access **last**); `error`/`timeout`/
`cancelled` write nothing. `Sign out` calls `TokenManager.revokeAndWipe()` with
the same client and store (two best-effort revocation POSTs, refresh hint then
access hint, then the unconditional wipe; no confirmation dialog — risk 3).
`changed::oauth-refresh-token` re-derives the idle row (external sign-out /
shell-side wipe). `close-request` is synchronous: `flow.cancel()`,
`settings.disconnect(refreshChangedId)`, `client.destroy()`, then `return false`.

**Decisions inside the brief (no scope expansion, flagged for the planner):**

1. **Inline store kept** (`extension.js` untouched). `lib/oauth.js` now owns
   `makeGsettingsTokenStore` with **byte-identical behaviour** to S6's inline copy
   (reads of a missing key = empty session; `setTokens` expiry → refresh →
   access last; `clearTokens` refresh → expiry → access last) and is used by
   prefs. The duplication is now real: **collapsing `extension.js` onto the
   shared factory is a one-line import swap plus the S6 harness re-run** — a
   planner call (S8 hygiene or M4), not done silently here.
2. **`accountUiModel({phase, running, …})`** — one argument beyond the note-6
   sketch. The plan requires the sign-in button insensitive *while the flow
   runs*, but `onWaiting` only arrives after the device-code exchange; without
   `running` the button would be clickable during that request. The six rows
   themselves are unchanged (`running` only lowers `signInSensitive` and keeps
   the idle text).
3. **String ownership** — `ACCOUNT_STRINGS` in `lib/signin.js` is the single
   source; `prefs.js` applies it (titles/labels) and `accountUiModel` returns the
   six row strings. The acceptance's "note-3 literals present" self-check
   therefore asserts each literal across `prefs.js` + `lib/signin.js`, and
   additionally that all six row strings live in the model file.
4. **Sign-out UX details** — the `Sign out` button is insensitive while the two
   revocation POSTs are outstanding (no plan string needed; the row keeps
   `Signed in` until the wipe lands, then flips via the change signal or the
   promise). Failures are swallowed: the wipe is unconditional.

**Harness gotcha found (matters for S8).** dconf resolves the profile **per
client**, and D-Bus-activated services inherit the **daemon's** environment, not
the client's. `dbus-run-session -- env DCONF_PROFILE=… bash inner.sh` (the S6
form) leaves the prefs service without the profile: it then reads the **real**
user db while `gsettings` (which has the env) writes the isolated one — observed
here as seeded tokens invisible to the dialog (first screenshot pair showed
`Not signed in` twice). Correct form, used by this task's harness:
`env DCONF_PROFILE=… dbus-run-session -- bash inner.sh`. The S6 harness itself is
unaffected in practice (shell + gsettings + extension all ran inside the
env-inheriting inner bash), but any future harness that inspects a
D-Bus-activated service must use the corrected form. The broken attempt wrote
only the isolated db — the real dconf was never written (guard: real `oauth-*`
keys still unset, `enabled-extensions` UNCHANGED).

**Verification (repo root, 2026-12-10; harness `/tmp/opencode/m3-s9/`,
`final-run.log`, one clean run after the last edit):**

```text
$ gjs -m tests/prefs-account-test.js             → exit 0, 105 × PASS, ALL PASS
$ gjs -m tests/{usage,keys,oauth,oauth-manager,signin}-test.js
                                                 → ALL PASS each (unmodified)
$ node --check extension/{prefs,lib/signin,lib/oauth}.js, tests/prefs-account-test.js
                                                 → exit 0 each
$ grep -nE "console\.|\.log\(|print\(" extension/prefs.js \
      extension/lib/signin.js extension/lib/oauth.js → no match (NO-LOG-OK)
$ grep -nE "gi://" extension/lib/oauth.js        → no match (PURE-OAUTH-OK)
$ glib-compile-schemas --strict extension/schemas/ → SCHEMA-OK
$ ./scripts/pack.sh                              → "OK: zip audit passed";
                                                    zip has prefs.js +
                                                    lib/{oauth,signin}.js,
                                                    nothing from tests/
```

The suite covers: the exact string table and all six rows by string equality
(including U+2026 and both `%s` substitutions), the `running` sensitivity case,
`null`/unknown-phase fallbacks, the transition walk (subtitle + hint sequences),
one-button-at-a-time on every row; the store's read/write order (set: expiry →
refresh → access; clear: refresh → expiry → access) with a mock `Gio.Settings`,
missing/non-finite/fractional values and a stale-schema mock; the sign-in happy
path through a loopback fixture + fake timer (one device-code POST, two polls,
exact persisted order and values, waiting payload, resolved URI, no credentials
in the row model); error and timeout results writing **nothing**; cancel
mid-wait (`cancelled`, no writes, no pending timer, no further polls); sign-out
= exactly two ordered revocation POSTs (JSON + explicit UA, bodies asserted)
then the wipe, including a 500 answer and an endpoint that is down; and the
`prefs.js` source self-check (close-request → `cancel()`/`destroy()`,
`changed::oauth-refresh-token` connect + disconnect, `SignInFlow`/`onWaiting`/
`postJson`/`makeGsettingsTokenStore`/`store.setTokens(result.tokens)`/
`revokeAndWipe`/`accountUiModel`, suffix buttons and no `new Adw.ButtonRow`,
no shell-side imports, no `device_code`, no token identifiers, no
`JSON.stringify`, zero logging, every exact literal).

**Headless prefs screenshots** (throwaway `dbus-run-session`, isolated dconf
profile `user-db:m3s9`, real-dconf snapshot/restore guard active, extension
**never enabled** → zero `opencode.ai` traffic):

| Evidence | Result |
|---|---|
| `s9-prefs-signed-out.png` (2010284 B, 1920×1080) | group `OpenCode account` above `API key`, subtitle `Not signed in`, button `Sign in with OpenCode…`, no `Sign out`; `prefs-exit=0` |
| `s9-prefs-signed-in-live.png` (2008053 B) | dummy tokens written (refresh → expiry → access last) while the window is open → the **same** process flips to `Signed in` + `Sign out` (live proof of the `changed::oauth-refresh-token` handler) |
| `s9-prefs-signed-in.png` (2008086 B) | service killed (PID 497724 → none) and reopened (PID 498491): fresh process reads the store → `Signed in` + `Sign out`; `prefs-exit=0` |
| isolated settings readback | refresh-token len 25, `oauth-expires-at int64 1`, access-token len 24 (shapes only) |
| real dconf | `enabled-extensions` UNCHANGED; `oauth-*` unset after the run |
| shell log | `opencode.ai` lines 0, `JS ERROR` 0, dummy literals 0 |

Leak scan: `TOTAL-SENSITIVE-HITS=0` (dummy token literals, `Bearer`, `st_`/`rt_`,
JSON token keys) over inner/shell/prefs logs and all suite outputs; dummy
literals in the journal since run start = 0; no real token value was ever read
into an evidence file (the harness never reads the real session's tokens).

**Notes / manual checks left for the human (S7, real session):** the waiting
rows and close-mid-flow cannot be clicked headlessly (risk 1) — they are proven
at the model + S4-flow layer and by the source check. Still to see live in S7:
the browser opening at `verification_uri_complete` with `Approval code:` shown,
the manual-approval row when the launch fails (risk 7), the real `Signed in`
flip after approval, and `Sign out` emptying both `gsettings` and `dconf`.
`tests/client-live-test.js` was **not** run (live traffic; no S9 budget line).

### S7 — Manual-in-the-loop: real device-flow sign-in, forced refresh, sign-out, clean-profile proof (2026-12-10)

**Status: done — all four acceptance legs evidenced, none PENDING-HUMAN.**
Interactive path: **real prefs UI first** (human: `Sign in with OpenCode…` →
browser approval → `Sign out`), then — because the sign-out landed *before*
the objective harness ran — **one scripted production `SignInFlow` fallback**
(`/tmp/opencode/m3-s7/fallback-signin.js`, same module the prefs button uses,
`postJson` = real `UsageClient`, `openUrl` = `gio open`) whose session the
harness measured. Every step's transcript and JSON is in `/tmp/opencode/m3-s7/`.

**Evidence index:** `snapshot-before.txt` / `guard-before.txt` /
`guard-after.txt`; `human-instruction-{1,2,3}.txt`; `signin-poll.log`,
`signin-poll2.log`, `fallback-flow2.log`; `s7-harness.log` (+`run2-console.log`),
`s7-a-clean-profile.json`, `s7-b-forced-refresh.json`, `reference.out`,
`rotated.txt`, `s7-a-popup.png`, `s7-b-popup.png`; `ui-signout-evidence.txt`,
`ui-signout-final-evidence.txt`, `signout-poll.log`; `leakcheck-pre.log`,
`leakcheck-post.log`, `clean-profile-probe.out`, `pack.log`.

**(a) clean profile → `ok` bars with `source === 'oauth'` — PASS.**
`api-key ''` + `key-auto-detect=false` asserted inside the run; a fresh
headless shell (`dbus-run-session`, `--unsafe-mode`, **real dconf**) loaded the
extension from the already-enabled list; `_state = {kind:'ok',
source:'oauth'}`, `fetchCount 1`, bars `100 / 49 / 25 % left`, fills
`10em / 4.9em / 2.5em`, countdowns `4h 18m / 3d 8h / 2d 17h`, no error row.
ONE reference `/usage` with the session Bearer:
`REF status=200 rolling=100 weekly=49 monthly=25` → **exact match, zero
drift**. Visual: `s7-a-popup.png` (three bars in the popup).
Clean-profile premise (post-wipe, no network): `clean-profile-probe.out` →
`source=none key=null reads=0 fetches=0`.

**(b) forced expiry → refresh → `ok` again — PASS.** `oauth-expires-at` set to
`now-100` in the real settings, then one `_refresh()` (the same path the poll
timer and the settings handler take): real refresh grant at
`/console/auth/device/token`, **`rotated=yes`** (and `access-rotated=yes`),
`expires-in≈2592001 s`, `fetchCount 1→2`, state `ok`/`oauth`, bars intact
(`s7-b-forced-refresh.json`, `s7-b-popup.png`, `rotated.txt`). **Contract rows
settled live:** refresh rotation **yes**; token TTL **2 592 000 s (30 days)** —
the 600 s fallback stays defensive only.

**(c) Sign out → no tokens on disk — PASS, real UI path.** Two independent
observations of the S9 `Sign out` button (the second is the final one):
`gsettings` → `''` / `''` / `int64 0`; `dconf read` raw → `''` / `''` /
`int64 0` (`ui-signout-evidence.txt`, `ui-signout-final-evidence.txt`,
wipe observed 20 s after the click). The two best-effort revocation POSTs fire
from `revokeAndWipe()`; their server-side effect is **not observable** (the
class swallows status by design) and cannot affect the acceptance — the wipe is
unconditional.

**(d) Redaction sweep — PASS.** `TOTAL-TOKEN-LEAK-HITS=0` over the
gnome-shell+gjs journal (since 2026-12-10 00:00), all `/tmp/opencode/m3-*`
evidence and the git-tracked repo. Patterns built **in memory** from the live
dconf token values (`pre` mode) plus structural shapes (`Bearer …`, `st_…`,
`rt_…`) that also cover the first session's now-wiped tokens; counts only.
Fixture literals: journal **0**, evidence 44, repo 25 (test sources / suite
stdout — dummy literals by construction).

**Live-operation ledger — spent 14 against the ≤ 6 line (overrun; cause below).**

| # | Operation | Note |
|---|---|---|
| 1 | UI sign-in (prefs button) — device code + poll loop + token | approved 15:15:59Z |
| 2 | UI sign-out (prefs button) — 2 revocation POSTs | ~15:17Z (human did it early) |
| 3 | fallback attempt — device/code only | flow died before its first poll |
| 4 | fallback sign-in #2 (production `SignInFlow`) | persisted, then lost to the flush bug (note 3) |
| 5 | harness run 1 — startup `/usage` | (a) bars |
| 6 | harness run 1 — reference `/usage` | request aborted at process exit (script bug) |
| 7 | harness run 1 — refresh grant | rotated=yes |
| 8 | harness run 1 — post-refresh `/usage` | ok |
| 9 | fallback sign-in #3 (production `SignInFlow`, `Gio.Settings.sync()` fix) | |
| 10 | harness run 2 — startup `/usage` | (a) bars (evidence) |
| 11 | harness run 2 — reference `/usage` | 200, exact bar match |
| 12 | harness run 2 — refresh grant | rotated=yes |
| 13 | harness run 2 — post-refresh `/usage` | fetchCount 2 |
| 14 | UI sign-out (prefs button) — 2 revocation POSTs | 15:26:55Z |

Cause: (i) the human completed sign-out before the objective legs ran → +1
sign-in and +1 sign-out; (ii) two bugs on my side — a short-lived writer that
exited before dconf flushed (note 3) and a `reference.js` without top-level
`await` — costing a third sign-in, one orphaned device code and one aborted
request. With the fixed harness the plan's sequence is exactly 6
(sign-in 1, `/usage` 1, reference 1, refresh 1, post-refresh `/usage` 1,
sign-out 1). **Recommendation: S8 spends ZERO live requests** — all four legs
have evidence; S8's torture/hygiene/packaging work is local.

**Final state (verified):** `oauth-*` empty in `gsettings` **and** `dconf`
(`''`/`''`/`int64 0`); `api-key ''`; `key-auto-detect true`;
`polling-interval 300`; real `enabled-extensions` **byte-identical** to the
pre-run snapshot (654 B, `real-enabled-before.txt` ≡ `real-enabled-now.txt`);
prefs window closed by the human; harness shell log **0 JS ERROR**, 0 token
shapes; `./scripts/pack.sh` audit green (5 entries, `lib/*.js` + `prefs.js`,
nothing from `tests/`); code grep: zero `console`/`.log(`/`print(` in
`prefs.js`, `lib/{oauth,signin,client,keys}.js`.

**Notes / decisions for planning (none blocking):**

1. **The real session still runs pre-S6 JS** (ESM cache; shell started 10:34,
   S6 landed 19:39 — S6 note 4 confirmed). So the real popup shows no OAuth
   bars until one re-login; (a)/(b) therefore use the headless fresh-process
   harness, which *is* a real shell process reading the real session. S8 must
   use the same route (or the planner decides a single re-login before the
   verdict — not done here: no re-login was needed for the acceptance).
2. **dconf mechanism used: the REAL user db, no separate `DCONF_PROFILE`.**
   The S9 gotcha (profile env must be outside `dbus-run-session`) applies
   *when a profile is used*; here a separate profile could not see the tokens,
   and copying token values into a second db would violate the "one place on
   disk" rule. The harness calls **no** `gnome-extensions enable/disable` (the
   UUID is already in the real enabled list, so a fresh shell auto-loads it),
   and the guard snapshots/restores `enabled-extensions` + the non-oauth keys
   anyway: **unchanged**.
3. **New hazard found — dconf writes can be lost at process exit.** A
   one-shot process that calls `set_string` and exits immediately lost both
   string writes while the int64 landed (session "ok", tokens `''`), i.e. a
   silent half-persist. `Gio.Settings.sync()` before exit fixes it (verified
   by read-back: 39/39/expires). The prefs flow is unaffected (long-lived
   process), but **any S8 one-shot writer must sync**.
4. **Live contract facts:** refresh rotation = **yes** (both tokens rotated on
   each of two refreshes); `expires_in` = **2 592 000 s / 30 days**; `/usage`
   with a real device-flow access token = **HTTP 200** (closes S1's pending
   `/usage` row). Revocation status remains unobservable/unverified — as
   designed, the wipe never depends on it.
5. **Waiting-row UX still model-level:** the fallback ran outside prefs, so
   the browser-open row (`Waiting for browser…` + `Approval code:`) was only
   partially observed live (the human's prefs session did open the browser and
   the row flipped to `Signed in`; the exact hint line was not captured on
   screen). Close-mid-flow remains S9's model proof (S9 risk 1) — unchanged,
   nothing in S7 contradicted it.

### S8 — M3 acceptance sweep + hygiene + dconf-safe torture (2026-12-10)

**Status: done — evidence only, no code change. Zero live `opencode.ai`
requests** (S7's recommendation): all four acceptance legs reuse S7's live run;
the S8 harness talked only to a loopback fixture (6 requests) and the final
sweep was read-only/offline. Evidence in `/tmp/opencode/m3-s8/`
(`s8-harness.log`, `s8-results.txt`, `s8-tort-*.{json,raw}`,
`s8-storm.json`, `s8-errors-{1..5}.txt`, `s8-tort-*-timer.raw`, `reg-*.out`,
`pack.log`, `c-acceptance-fresh.txt`, `final-state.txt`, `s8-leakcheck.log`,
`real-enabled-before/after.txt`).

**Harness discipline.** One throwaway headless shell
(`dbus-run-session gnome-shell --headless --no-x11 --wayland --unsafe-mode`)
under an **isolated dconf profile** written as `user-db:m3s8`, using the
S9-corrected form **`env DCONF_PROFILE=… dbus-run-session -- bash inner.sh`**
(the profile env outside the session, so D-Bus-activated services inherit it).
The mandatory real-dconf guard snapshotted/restored `enabled-extensions` + the
six extension keys; **real `enabled-extensions` stayed byte-identical
(654 B)** and the isolated db was removed at exit (`~/.config/dconf/` back to
just `user`). Fixture AS + fixture `/usage` are loopback; the headless shell log
has **0** `opencode.ai` strings.

#### ROADMAP M3 acceptance — four bullets

| # | ROADMAP bullet | Verdict | Evidence |
|---|---|---|---|
| (a) | Clean profile, no local install, no pasted key → sign-in alone gets all three bars working | **PASS** | S7 live run (`s7-a-clean-profile.json`): `api-key ''` + `key-auto-detect=false` asserted in-run; state `{kind:'ok', source:'oauth'}`; bars `100 / 49 / 25 % left`, fills `10em / 4.9em / 2.5em`; ONE reference `/usage` with the session Bearer → `REF status=200 rolling=100 weekly=49 monthly=25`, exact match; `s7-a-popup.png`; clean-profile premise `clean-profile-probe.out` → `source=none key=null reads=0 fetches=0`. **Browser-bound: S7's manual approval; not re-run in S8 (by design).** |
| (b) | Refresh keeps it working after `expires` | **PASS** | S7 live run (`s7-b-forced-refresh.json`, `rotated.txt`): `oauth-expires-at` forced to `now-100` → real refresh grant at `/console/auth/device/token`, **`rotated=yes`** (+`access-rotated=yes`), `expires_in≈2592001 s (30 days)`, state back to `ok`/`oauth`, `fetchCount 1→2`, bars intact. Fixture-layer rotation + single-flight already proven in S3/S6 (2 concurrent callers → 1 token POST). |
| (c) | Revocation/logout leaves no tokens on disk | **PASS** | S7 real-UI Sign out (`ui-signout-final-evidence.txt`): `gsettings` `''`/`''`/`int64 0` **and** raw `dconf read` `''`/`''`/`int64 0` (best-effort revocation is unobservable by design; the wipe is unconditional). **Fresh offline re-verification in S8** (`c-acceptance-fresh.txt` at 15:31Z and `final-state.txt` at 15:35Z): all three keys empty in both `gsettings` and raw dconf. Redaction scan finds no token-material file content (0 REAL hits below). |
| (d) | No token material in logs | **PASS** | Fresh S8 sweep (`s8-leakcheck.log`, patterns built in memory: current dconf values — empty now — + `Bearer`/`st_`/`rt_`/`oc_sk_`/device-code JSON shapes + dummy literals): journal **858 865 chars → REAL 0**, evidence **13 325 762 chars → REAL 0**, repo **666 141 chars → REAL 0**, **`TOTAL-TOKEN-LEAK-HITS=0`** (9 patterns). S7's `leakcheck-post.log` already recorded `TOTAL-TOKEN-LEAK-HITS=0`. Fixture literals appear only in test sources/suite stdout (evidence 65, repo 25 — dummy by construction). Code: zero `console`/`.log(`/`print(` in `prefs.js` + all `lib/*.js`. |

#### Offline regression sweep (all green)

| Check | Result |
|---|---|
| `gjs -m tests/{usage,keys,oauth,oauth-manager,signin,prefs-account}-test.js` | exit 0 each, `ALL PASS`; 67 / 87 / 97 / 105 assertions for oauth / manager / signin / prefs-account (usage + keys print `ALL PASS` via Gjs console) |
| `node --check` on `extension/extension.js`, `extension/prefs.js`, `extension/lib/*.js` | 7/7 OK |
| `glib-compile-schemas --strict extension/schemas/` | `SCHEMA-OK` |
| comment-aware `async disable` grep | prints nothing (`SYNC-DISABLE-OK`) |
| logging grep over `prefs.js` + `lib/*.js` | no match (`NO-LOG-OK`) |
| `./scripts/pack.sh` | audit green: 5 required entries; zip has `extension.js`, `prefs.js`, `metadata.json`, schema XML, stylesheet and `lib/{client,keys,oauth,signin,usage}.js`; **nothing from `tests/`** |

#### Teardown torture + settings storm (loopback only)

5× enable → armed timer → disable with a live oauth session, plus one storm
phase: **126 PASS / 0 FAIL**, `HARNESS-FAILS=0`.

| Assertion per iteration | Result (all 5) |
|---|---|
| enabled: indicator present, `ok`/`oauth`, `fetchCount 1`, timer armed, oauth handler connected | PASS |
| disabled: indicator gone; `timerId`, `settingsChangedId`, `apiKeyChangedId`, `autoDetectChangedId`, `oauthTokenChangedId`, `menuOpenId` all `null`; client/cancellable/settings/indicator/tokenManager/tokenStore `null`; snapshot length 0; actor sweep `[]` | PASS |
| `find_source_by_id(timerId) === null` (source actually removed, not just nulled) | **GONE** — PASS |
| `GetExtensionErrors` → `(@as [],)` | PASS — `s8-errors-{1..5}.txt` |

Storm: expired session + three rapid oauth-key writes plus three more access-token
writes while the token POST was paused → **`fetchCount 1` (≤1), `TREQ delta 1`,
`UREQ delta 1`**, rotated access+refresh persisted (`s8-storm.json`) — the
`_inFlight` guard collapses the signal storm.

Hygiene: **0 `JS ERROR`** in the shell log, 0 dummy literals in the shell log,
0 `opencode.ai` strings. Fixture totals `TREQ=1 UREQ=6 RREQ=0` — all loopback.
The isolated profile's `enabled-extensions` is auto-populated with four distro
default extensions by the brand-new shell (harness artifact, not ours); our UUID
is absent after the final disable, and the **real** key is the byte-identical
check that matters.

#### Final state (verified after the harness)

`oauth-access-token '' / oauth-refresh-token '' / oauth-expires-at int64 0` in
both `gsettings` and raw dconf; `api-key ''`; `key-auto-detect true`;
`polling-interval 300`; real `enabled-extensions` unchanged (654 B); dev symlink
`opencode-limits@… → …/gnome-shell-opencode-indicator/extension` intact
(`extension.js` readable through it); repo tree has no evidence/harness strays
(only the gitignored `dist/` zip and `extension/schemas/gschemas.compiled`).

**Live-operation ledger for S8: 0.** Sprint 003 total: S1 10 (closed) + S7 14
(overrun, recorded there) + S8 0 = 24; no live request was needed to complete
the sweep.

**Notes for planning (none blocking):**

1. The real desktop session still runs pre-S6 JS (S6 note 4 / S7 note 1), so
   the live popup shows OAuth bars only after one re-login. S8 used the same
   fresh-process headless route as S7 — that process *is* a real shell reading
   the real settings, so the acceptance evidence is not fixture-only. The
   optional user click checks (M4/user) remain open and are not part of M3.
2. Fresh-profile artifact worth remembering: a throwaway dconf profile's
   `enabled-extensions` grows the distro's default extension set when the
   headless shell starts. Future harnesses must compare the **real** key for
   the "unchanged" requirement, not the isolated one.
3. No new sprint-003 risks surfaced. The S9 gotcha (profile env must sit
   outside `dbus-run-session`) and the S7 dconf-flush hazard (`Gio.Settings
   .sync()` in one-shot writers) were both respected; no one-shot writer was
   used in S8.
