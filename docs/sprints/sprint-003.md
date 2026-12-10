# Sprint 003 — M3: "Sign in with OpenCode" (OAuth)

| Field | Value |
|---|---|
| Milestone | M3 (ROADMAP.md) |
| Sprint | 003 (builds on accepted sprints 001 + 002) |
| Owner | `sprint-planner` (plan) / `coder` (execution) |
| Created | 2026-12-10 |
| Status | 🚧 planned |
| Verification verdict | — (planner fills at cycle end) |

## Goal

When this sprint is done, the user can click **"Sign in with OpenCode…"** in
prefs, complete a browser sign-in once, and the popup's three bars work from
the OAuth session alone (no pasted key, no local OpenCode install needed);
the access token is refreshed automatically when it expires (single-flight,
rotation-aware), and **Sign out** revokes the tokens at the Console AS and
wipes every token from GSettings — with zero token material in logs.

## Context

### Sources of truth

- `ROADMAP.md` → M3 scope + acceptance paragraph (**authoritative**, quoted
  in the acceptance sweep S8).
- `docs/research/opencode-api.md` — §"OAuth: Sign in with OpenCode"
  (discovery document, endpoints, PKCE S256, "session access token works as
  Bearer on `/usage`" live verification 2026-12-09) and §"Authentication:
  where keys come from" (the key-source chain this sprint extends).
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
    immediately. The loopback redirect listener MUST follow the proven
    fixture pattern (`/tmp/opencode/s3` server code is the reference shape).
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

### OAuth contract (from `docs/research/opencode-api.md`, verified 2026-12-09)

**Discovery document:** `GET https://opencode.ai/console/.well-known/oauth-authorization-server`

| Field | Value |
|---|---|
| issuer | `https://opencode.ai/console` |
| authorization_endpoint | `https://opencode.ai/console/oauth/authorize` |
| token_endpoint | `https://opencode.ai/console/auth/oauth/token` |
| registration_endpoint | `https://opencode.ai/console/auth/oauth/register` (RFC 7591) |
| revocation_endpoint | `https://opencode.ai/console/auth/oauth/revoke` |
| grant_types | `authorization_code`, `refresh_token`, `urn:ietf:params:oauth:grant-type:token-exchange` |
| code_challenge_methods | `S256` (PKCE required) |
| token_endpoint_auth_methods | `none` (public client) |

**Verified live (2026-12-09):** the CLI's OAuth session access token
(`st_…`) returns HTTP 200 with real usage data from
`GET https://opencode.ai/inference/go/v1/usage` — *undocumented* behavior;
the `oc_sk_` key path stays the stable fallback (the resolver chain keeps it
below OAuth).

**Flow** (public client, authorization code + PKCE S256, loopback redirect):
register (or skip if unregistered public clients are accepted) → PKCE
verifier/challenge → open browser at `authorization_endpoint` with redirect
`http://127.0.0.1:<port>/callback` (tiny Soup listener) → exchange the code
at `token_endpoint` (form-encoded, `client_id` per S1 findings) → store
access + refresh tokens → use the **access token as Bearer on `/usage`**.

Request shapes this plan assumes (form-encoded POST, `Content-Type:
application/x-www-form-urlencoded`, explicit `User-Agent` — CF 1010 rule,
sprint-002 finding):

```
token exchange:   grant_type=authorization_code&code=…&redirect_uri=…&code_verifier=…[&client_id=…]
refresh:          grant_type=refresh_token&refresh_token=…[&client_id=…]
revocation:       token=…&token_type_hint=refresh_token|access_token[&client_id=…]
registration:     JSON {client_name, redirect_uris, grant_types, response_types,
                        token_endpoint_auth_method: "none"}
```

Authorize URL: `authorization_endpoint?response_type=code&client_id=…&
redirect_uri=…&code_challenge=…&code_challenge_method=S256&state=…` (no
`scope` param unless S1 findings demand one).

### Design decisions (this plan resolves the open constraints)

**1. Token storage — four typed GSettings keys (not a JSON blob).**

| Key | Type | Default | Meaning |
|---|---|---|---|
| `oauth-access-token` | `s` | `''` | **secret**; written LAST (commit marker) |
| `oauth-refresh-token` | `s` | `''` | **secret** |
| `oauth-expires-at` | `x` (int64) | `0` | epoch **seconds** UTC; `0` = no expiry info |
| `oauth-client-id` | `s` | `''` | public identifier, **not** a secret |

Justification: (a) matches the existing single-purpose `api-key` convention;
(b) schema types validate the shapes; (c) wipe is trivially per-key and
auditable ("no tokens on disk" = four `gsettings` reads are `''`/`0`);
(d) `changed::oauth-access-token` is exactly the one cross-process trigger
the shell needs — write it last so a reader never sees a half-updated
session, and the multi-key write is safe (a torn window is ms-scale and
every reader re-reads on the change signal). A JSON-string key would need
custom parse/serialize in two processes and hides types for no gain.
**Flagged deviation:** dconf is plaintext — same accepted convention as the
existing `api-key` (AGENTS: secrets never leave GSettings). libsecret would
violate "never write them outside GSettings"; it is out of scope and noted as
a possible post-1.0 hardening.

**2. Flow host — the prefs process** (separate gjs service, exits ~2 s after
the dialog closes — research §6). Rationale: the loopback listener and the
browser launch (`Gio.AppInfo.launch_default_for_uri`) are UI-session work;
the shell process must stay minimal (EGO) and never block. Prefs writes the
tokens to GSettings; the extension reacts via `changed::` signals (already
the M2 pattern). If the user closes the prefs dialog mid-flow, the process
(and listener) die → the browser redirect fails harmlessly, no tokens are
written. **The `Soup.ServerMessage.pause()` gotcha applies to the loopback
handler** (sprint-002 S3): follow the proven fixture-server pattern exactly.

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

**4. Token refresh — seam choice: `lib/client.js` gains `postForm`, and a new
`lib/oauth.js` owns a `TokenManager`** (not `keys.js`: the resolver stays a
pure priority chain with injected reads; refresh needs HTTP + writes + a
single-flight guard — mixing that into `resolveKey` would break its
zero-IO-at-step-2 testability).

- `UsageClient.postForm(url, fields, {timeoutMs, cancellable})` →
  `{status, bodyText}` — generic form-encoded POST, same explicit
  `User-Agent`, same 30 s timeout, same destroy/cancel semantics as `_get`.
  (All target URLs are the documented `opencode.ai` endpoints — AGENTS
  networking rule satisfied.)
- `extension/lib/oauth.js` — pure helpers + `TokenManager` class with
  injected seams (`getTokens()`, `setTokens()`, `clearTokens()`, `postForm`,
  `now()`, endpoints), same injection style as `keys.js` so `gjs -m` tests
  run it with fixtures:
  - `getValidAccessToken()` → `{kind:'ok', token} | {kind:'auth-expired'} |
    {kind:'network-error'} | {kind:'none'}`. **Single-flight:** concurrent
    calls share one in-flight refresh promise. Refresh when
    `nowSec >= expiresAt - 60` (60 s skew) or `expiresAt === 0` with a
    refresh token present and no access token.
  - Refresh response handling: persist `expiresAt = now + expires_in`
    (absent `expires_in` → `expiresAt = now + 600`, conservative — S1
    decision table refines); **rotation-aware:** persist the returned
    `refresh_token` when present, keep the old one otherwise.
  - Refresh failure: `invalid_grant`/`invalid_client` → `clearTokens()`
    (wipe all four keys) + `{kind:'auth-expired'}`; any transport/5xx
    failure → `{kind:'network-error'}`, tokens kept.
  - `revokeAndWipe()` — POST revocation for the **refresh** token
    (`token_type_hint=refresh_token`) then the **access** token
    (`token_type_hint=access_token`) (RFC 7009 semantics; revoking the
    refresh token should cascade, the second call covers servers that don't);
    tolerate ANY status (RFC 7009 says 200 even for invalid tokens) and
    **wipe all four keys regardless of revocation outcome** (ROADMAP:
    "revocation/logout leaves no tokens on disk").
- `extension.js` passes `getOauthCredential: () =>
  this._tokenManager.getValidAccessToken()` into `resolveKey` as step 2, and
  connects `changed::oauth-access-token` → one guarded `_refresh()`
  (settings-change policy of S6-of-002: bypass the 60 s throttle, respect the
  `_inFlight` guard — this also makes the manager's own post-refresh write
  harmless: the signal arrives while the fetch is in flight and is dropped).

**5. Sign-out** lives in prefs (M3 scope): a button that calls
`revokeAndWipe()`; the wipe is unconditional (see above); the extension
reacts to the emptied `oauth-access-token` and re-resolves (auto-detect or
`none` state).

**6. Where each unknown is probed** — see the S1 decision table below; the
plan's defaults are defensive so S2–S6 code is written before probe results
land and only the decision-table constants change.

### S1 probe plan & decision table (small, polite, documented)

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
(`s`), `oauth-expires-at` (`x`, default `0`), `oauth-client-id` (`s`).
English summary/description each ("OAuth session … never written to logs"
wording for the two secrets). Recompile with `glib-compile-schemas --strict`
(symlinked checkout: manual compile — research §5/§8).

### Prefs UI (exact strings)

New group "OpenCode account" above the "API key" group (portable widgets —
`Adw.ButtonRow` is libadwaita ≥ 1.6 and GNOME 45 ships 1.4, so use
`Adw.ActionRow` + suffix `Gtk.Button`):

- State row title: `OpenCode account`, subtitle `Not signed in` /
  `Signed in` (derived from `oauth-refresh-token !== ''`; no account label —
  the discovery document has no userinfo endpoint, so **no `oauth-account`
  key**: identity display is out of M3 scope, recorded here as the
  justification).
- Button label `Sign in with OpenCode…` (idle/signed-out) → while the flow
  runs: `Waiting for browser…` and the button is insensitive (flow timeout
  300 s, then back to idle with a `Sign-in timed out` subtitle).
- Button label `Sign out` when signed in → `revokeAndWipe()` (unconditional
  wipe) → subtitle `Not signed in`.
- Sign-in errors surface as the subtitle (`Sign-in failed` /
  `Sign-in timed out`) — no token or error-body echo.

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
- Test-only URL injection via Eval (`stateObj._tokenManager` endpoint fields,
  `stateObj._client` base URL) is the accepted fixture-server seam — no
  production changes for testability.
- Comment-aware async-disable check (sprint-001 verdict wording):
  `grep -nE 'async[[:space:]]+disable' extension/extension.js | grep -vE '^[0-9]+:[[:space:]]*//'` →
  must print nothing.

### Secrets & redaction rule (extends sprint-002 — now for tokens)

- Token values (`oauth-access-token`, `oauth-refresh-token`, any
  `client_secret`) are read **in memory only**: never logged, never echoed,
  never on a command line, never copied to `/tmp` or into evidence files.
  Live tokens exist in exactly one place on disk — GSettings/dconf, by the
  same convention as `api-key` (AGENTS).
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

### Politeness budget (ROADMAP: ~10 per acceptance sweep, count regressions)

| Phase | Live one-shot budget (no loops ever) |
|---|---|
| S1 probes (incl. the manual loop + any re-run) | ≤ 10 |
| S7 real sign-in + forced refresh + sign-out session | ≤ 8 |
| S8 acceptance sweep (incl. regression re-runs) | ≤ 10 |
| Sprint total | ≲ 28 |

Everything else (S2–S6, fixture servers, harness with Eval-injected loopback
URLs) makes **zero** `opencode.ai` traffic.

## Tasks

Checkbox convention: the coder marks `- [x]` when done and appends any
blocker to "Coder feedback" at the bottom. Acceptance criteria are binary.
Each task = one commit (Conventional Commits; suggested scopes:
`feat(oauth)`, `feat(keys)`, `feat(prefs)`, `feat(indicator)`, `test`).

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

### S2 — `lib/oauth.js`: pure core (PKCE, URLs, parsers, predicates)

**Target files:** `extension/lib/oauth.js`, `tests/oauth-test.js`

**Implementation notes:**

1. `extension/lib/oauth.js` — ESM. Pure logic; the **only** introspection
   import is `gi://GLib` (SHA-256 via
   `GLib.compute_checksum_for_string(GLib.ChecksumType.SHA256, …)`,
   base64 via `GLib.base64_encode`, randomness via
   `GLib.uuid_string_random()` / `GLib.random_int` — hand-rolled crypto is
   forbidden; document this deviation from the zero-introspection style of
   `usage.js`/`keys.js` in a one-line comment). Exports:
   - `generatePkce()` → `{verifier, challenge}` — verifier: 43–128 chars
     from the RFC 7636 unreserved set; challenge =
     base64url(SHA256(verifier)) without `=`.
   - `generateState()` → random opaque string.
   - `buildAuthorizationUrl({authorizationEndpoint, clientId, redirectUri,
     challenge, state})` → URL string with `response_type=code`,
     `code_challenge_method=S256` (param order irrelevant; tests parse the
     query).
   - `parseRedirectQuery(query, expectedState)` → `{kind:'code', code} |
     {kind:'error', error} | {kind:'invalid'}` — state mismatch ⇒
     `invalid` (possible CSRF — abort the flow, never consume the code).
   - `parseTokenResponse(status, bodyText, nowSec)` →
     `{kind:'ok', accessToken, refreshToken|null, expiresAt, tokenType}` |
     `{kind:'error', error}` per the Context decision table
     (`expires_in` → `now + expires_in`; absent → `now + 600`; missing
     `access_token` ⇒ error).
   - `needsRefresh({accessToken, refreshToken, expiresAt}, nowSec)` →
     boolean: true when there is a refresh token and (no access token, or
     `nowSec >= expiresAt - 60`).
   - `buildRevocationBody(token, hint, clientId)` → the form fields object
     (`clientId` optional per S1).
   - `buildTokenRequest` / `buildRefreshRequest` / `buildRegistrationBody`
     — field objects for `postForm` (small, but keeps ALL protocol shape in
     one auditable module).
2. `tests/oauth-test.js` — `gjs -m`, `print()` (stdout — S3-of-002 style),
   failures accumulate and throw at the end. Cases:
   - **RFC 7636 Appendix B vector:** verifier
     `dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk` → challenge
     `E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM` (byte-exact).
   - verifier charset/length properties on 50 generated pairs (unreserved
     set only, 43–128 chars, challenges differ per call).
   - `parseRedirectQuery`: happy code, `error=` param, wrong state, missing
     code, empty query.
   - `parseTokenResponse`: full response with `expires_in` 3600 →
     `expiresAt = now+3600`; without `expires_in` → `now+600`; with/without
     `refresh_token`; non-200 error bodies (`invalid_grant`,
     `invalid_client`, junk) → `{kind:'error'}`; missing `access_token`.
   - `needsRefresh` boundary table: fresh (no), at `expiresAt-61` (no), at
     `expiresAt-60` (yes), expired (yes), no access token + refresh token
     (yes), no tokens at all (no), `expiresAt 0` with both tokens (no).
   - URL/body builders: query/fields contain exactly the expected
     parameter names (order-independent).
   - Zero output from the module itself: grep for `console|log(|print(`.
3. No network, no GSettings in this module (stores and `postForm` are
   injected in S3).

**Acceptance criteria:**

- [ ] `gjs -m tests/oauth-test.js` exits 0 printing `ALL PASS`, including the
      byte-exact RFC 7636 vector and every `needsRefresh` boundary row.
- [ ] `oauth.js` has exactly the sanctioned `gi://GLib` import and zero
      logging statements (greps).
- [ ] `./scripts/pack.sh` still passes its audit (new `lib/oauth.js` ships
      — dynamic tree-vs-zip check).

**Verification (runnable):**

```bash
cd /home/god/github.com/malyshevio/gnome-shell-opencode-indicator
gjs -m tests/oauth-test.js && echo OAUTH-TEST-OK
grep -nE "gi://" extension/lib/oauth.js          # expect exactly one line: gi://GLib
grep -nE "console\.|\.log\(|print\(" extension/lib/oauth.js && echo 'FAIL: logging' || echo NO-LOG-OK
./scripts/pack.sh | tail -3
```

**Dev loop:** `gjs -m` only — no shell.

---

### S3 — `TokenManager`: single-flight refresh + revocation + fixture tests

**Target files:** `extension/lib/oauth.js` (TokenManager class),
`extension/lib/client.js` (`postForm`), `tests/oauth-manager-test.js`

**Implementation notes:**

1. `UsageClient.postForm(url, fields, {timeoutMs, cancellable})` →
   `{status, bodyText}`: POST with
   `Content-Type: application/x-www-form-urlencoded` + the explicit
   `User-Agent`; same per-request cancellable/timeout plumbing as `_get`
   (S3-of-002 note c); `destroy()` semantics unchanged. Nothing about the
   request may be logged (module has no logging at all).
2. `TokenManager` (in `lib/oauth.js`) — constructor takes injected seams:
   `{getTokens, setTokens, clearTokens, postForm, nowSec, tokenEndpoint,
   clientId?}` where `getTokens()` → `{accessToken, refreshToken, expiresAt}`
   and `setTokens(partial)` persists (extension: GSettings, access token
   written last). Methods:
   - `getValidAccessToken()` → the four result kinds of Context decision 4.
     Single-flight: while a refresh is in flight, further calls await the
     same promise. Uses `needsRefresh` + `buildRefreshRequest` +
     `parseTokenResponse`; rotation-aware persist; `invalid_grant`/
     `invalid_client` ⇒ `clearTokens()` + `auth-expired`; transport/5xx ⇒
     `network-error` (tokens kept).
   - `revokeAndWipe()` → revokes refresh then access token (bodies via
     `buildRevocationBody`, `postForm`, **any** result tolerated) and calls
     `clearTokens()` **unconditionally**; resolves when done (never throws).
3. `tests/oauth-manager-test.js` — `gjs -m` with a **local**
   `Soup.Server` fixture token endpoint on `127.0.0.1` (the S3-of-002
   `pause()`-correct pattern; dummy tokens only —
   `dummy-access-token-m3`, `dummy-refresh-token-m3`):
   - happy refresh: expired tokens → one POST (fixture log `REQ=1`),
     new access token stored, `expiresAt` advanced, result `ok`.
   - rotation: fixture returns a new `refresh_token` → `setTokens` received
     it; fixture returns **no** `refresh_token` → old one kept.
   - `invalid_grant` → `clearTokens()` called, result `auth-expired`.
   - 500 / transport refusal (`127.0.0.1:1`) → `network-error`,
     `clearTokens()` NOT called.
   - **single-flight:** two concurrent `getValidAccessToken()` with an
     expired session against a slow fixture (paused message) → exactly one
     fixture request, both callers get the same result.
   - `revokeAndWipe()`: exactly 2 POSTs (refresh-hint then access-hint,
     order asserted via fixture log), `clearTokens()` called even when the
     fixture answers 500 or the server is down.
   - not-expired token → zero requests, `ok` with the stored token.
   - print `PASS <name>` lines + `ALL PASS`; dummy literals only in output.

**Acceptance criteria:**

- [ ] `gjs -m tests/oauth-manager-test.js` exits 0, `ALL PASS`, covering
      every bullet above (fixture request counts asserted).
- [ ] Single-flight proven by fixture request count (2 callers → 1 POST).
- [ ] `clearTokens()` is called on `invalid_grant` and after every
      `revokeAndWipe()` (asserted), and NOT on network errors.
- [ ] `client.js` + `oauth.js` still contain zero logging statements (grep).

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

### S4 — `lib/signin.js`: sign-in flow (loopback listener + exchange) + tests

**Target files:** `extension/lib/signin.js`, `tests/signin-test.js`

**Implementation notes:**

1. `extension/lib/signin.js` — `SignInFlow` class, injected seams
   (`openUrl`, `postForm`, `tokenEndpoint`, `registrationEndpoint?`,
   `clientId?`, `nowSec`, `timeoutMs = 300000`) so the whole flow is testable
   without a browser or the real AS:
   - `run()` → `{kind:'ok', tokens} | {kind:'error', error} |
     {kind:'timeout'} | {kind:'cancelled'}`.
   - Bind a `Soup.Server` to `127.0.0.1:0` (ephemeral port) with a
     `/callback` handler in the **proven `pause()` style** (sprint-002 S3
     gotcha: the handler receives a `Soup.ServerMessage`; return without
     `pause()` and it is finalized immediately). Handler: `pause()` →
     `parseRedirectQuery` against the pending state → respond 200 with a
     tiny "You can close this window" HTML page (or 400 on mismatch) →
     `unpause()` → resolve the pending promise; wrong paths get 404 and the
     flow keeps waiting. State mismatch ⇒ abort the flow (`error`), never
     exchange the code.
   - `redirectUri = http://127.0.0.1:<port>/callback`; PKCE + state from
     `lib/oauth.js`; open the authorize URL via `openUrl(uri)`
     (production: `Gio.AppInfo.launch_default_for_uri`; throws ⇒
     `{kind:'error', error:'launch-failed'}`).
   - On callback code: exchange via `postForm(tokenEndpoint,
     buildTokenRequest(...))` + `parseTokenResponse` → `{kind:'ok', tokens}`.
     If S1 says registration is mandatory and no `clientId` is configured:
     `postForm(registrationEndpoint, buildRegistrationBody(...))` first
     (HTTP 201 JSON → `client_id` field; response handling reports field
     names in tests, values only into `setTokens`-adjacent storage).
   - Timeout: one `GLib.timeout_add` (300 s) → `run()` resolves `timeout`,
     server torn down. **Every path tears the server and removes the timer**
     (pair `timeout_add`/`source_remove` — the S6-of-002 audit style). The
     class never logs (zero output statements).
2. `tests/signin-test.js` — `gjs -m`, fully offline (fixture token endpoint +
   fixture registration endpoint as local `Soup.Server`s; `openUrl` seam
   replaced by a fake that immediately issues the `/callback` GET against the
   real listener with a code or an error):
   - happy path → `ok` with tokens from the fixture (dummy literals), and the
     token POST carried `code_verifier` matching the challenge (fixture
     recomputes SHA-256 and asserts the match — end-to-end PKCE proof).
   - `error=` redirect, wrong-state redirect (flow aborts, **no** token POST
     in the fixture log), 404 noise before the callback does not break the
     flow.
   - exchange error (`invalid_grant`) → `{kind:'error'}`.
   - timeout path (2 s timeout fixture) → `timeout`, server port freed
     (re-bind succeeds), no pending sources.
   - registration path (fixture returns 201 + `client_id`) → `client_id`
     surfaced; registration 4xx → `{kind:'error'}`.
   - the callback response is a 200 HTML page (asserted by the fake browser),
     covering the `pause()`/`unpause()` handler end-to-end.

**Acceptance criteria:**

- [ ] `gjs -m tests/signin-test.js` exits 0, `ALL PASS`, including the
      PKCE verifier-match proof and the wrong-state-aborts case (fixture log
      shows **0** token POSTs in that case).
- [ ] Listener teardown is proven on every path (re-bind of the same port
      after each case, or server-disposed assertion) — no orphan `Soup.Server`.
      Runtime check where possible: timer sources paired
      (`find_source_by_id` under bare gjs works too).
- [ ] Zero logging statements in `signin.js` (grep).

**Verification (runnable):**

```bash
cd /home/god/github.com/malyshevio/gnome-shell-opencode-indicator
gjs -m tests/signin-test.js && echo SIGNIN-TEST-OK
grep -nE "console\.|\.log\(|print\(" extension/lib/signin.js && echo 'FAIL: logging' || echo NO-LOG-OK
```

**Dev loop:** `gjs -m` only — no shell, no browser (the `openUrl` seam makes
the flow headless; the real browser run is S7).

---

### S5 — Schema keys + resolver OAuth source

**Target files:**
`extension/schemas/org.gnome.shell.extensions.opencode-limits.gschema.xml`,
`extension/lib/keys.js`, `tests/keys-test.js`

**Implementation notes:**

1. Schema: add the four keys of Context "GSettings schema additions"
   (`oauth-access-token` `s`, `oauth-refresh-token` `s`, `oauth-expires-at`
   `x` default `0`, `oauth-client-id` `s`). Recompile
   `glib-compile-schemas --strict`. Do not rename existing keys.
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

- [ ] `glib-compile-schemas --strict` exits 0 and all four new keys read
      back their defaults via `gsettings` (`''`, `''`, `0`, `''`).
- [ ] `gjs -m tests/keys-test.js` exits 0 `ALL PASS` — all sprint-002
      assertions still green **plus** every new bullet.
- [ ] `keys.js` remains zero-logging and `gi://`-free (greps).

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
   setTokens, clearTokens, postForm: (url, fields, opts) =>
   this._client.postForm(url, fields, opts), nowSec: () =>
   Math.floor(Date.now()/1000), tokenEndpoint: TOKEN_ENDPOINT,
   clientId: settings.get_string('oauth-client-id') || undefined})` with
   GSettings store seams (read all keys; `setTokens` writes
   `oauth-expires-at`/`oauth-refresh-token` first and `oauth-access-token`
   **last**; `clearTokens` sets `''`/`''`/`0`/`''` — note: `oauth-client-id`
   is wiped too on sign-out; on refresh it is untouched).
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
   (`_tokenEndpoint`) and the client base URL already injectable — so the
   harness can run the whole chain against loopback fixtures.

**Acceptance criteria:**

- [ ] Harness, fixture token endpoint + fixture `/usage` (both loopback,
      dummy tokens): with `oauth-refresh-token` set and `oauth-expires-at`
      in the past, enable → exactly **1** token-POST **then** 1 usage-GET
      (fixture logs `TREQ=1 UREQ=1`), popup `_state.kind === 'ok'`,
      `_state.source === 'oauth'`, bars rendered from the fixture usage.
- [ ] Same setup with a non-expired token → **0** token-POSTs
      (`TREQ=0 UREQ=1`).
- [ ] Fixture token endpoint answers `invalid_grant` → popup shows the
      exact `Sign-in expired or invalid` / `Sign in again in Preferences`
      strings (Eval'd status-row labels, string comparison), the four oauth
      keys are wiped (`gsettings` reads `''`/`''`/`0`/`''`), `_state.kind
      === 'auth-expired'`.
- [ ] Single-flight end-to-end: two `_refresh()` calls while the fixture
      token POST is paused → one `TREQ`, one `UREQ`.
- [ ] `changed::oauth-access-token` wired: Eval-write a token via gsettings
      → `_fetchCount` +1 (guarded); signal disconnected after disable
      (inventory grep pairs every `connect`/`disconnect`, incl. the new one).
- [ ] Clean teardown: 5× enable→disable with tokens present → after every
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

### S7 — Manual-in-the-loop: real sign-in, forced refresh, sign-out, clean-profile proof

**Target files:** none in the repo (evidence + "Coder feedback");
manual-in-the-loop in the **real session** + one assisting harness run.

**Implementation notes:**

1. **Clean-profile setup** (the ROADMAP acceptance (a) condition, simulated
   without uninstalling the local OpenCode — the auto-detect gate does it):
   `api-key = ''`, `key-auto-detect = false`. Verify beforehand via the
   resolver that no source fires (`none` state in the popup).
2. **Real sign-in (human):** open prefs (`gnome-extensions prefs`) →
   "Sign in with OpenCode…" → browser opens → approve → prefs shows
   `Signed in`. Then:
   - Objective evidence (harness, throwaway shell — tokens flow via dconf,
     so the throwaway extension resolves them too): popup `_state.kind
     === 'ok'`, `_state.source === 'oauth'`, three bars == a fresh reference
     `/usage` fetch (the S8-of-002 §A compare pattern; percents are not
     secrets). **This is ROADMAP acceptance (a)**.
3. **Forced refresh (robot, ≤ 3 requests):** `gsettings … set …
   oauth-expires-at <now-100>` → next refresh triggers a real
   `refresh_token` POST → `/usage` again with the rotated access token →
   popup `ok`. Record `refreshed=yes`, `rotated=yes/no` (in-memory compare),
   `expires_in` value — **never token values**. **This is acceptance (b).**
4. **Sign-out (human):** prefs "Sign out" → assert: revocation POSTs hit the
   server (server-side effect is not directly observable; the wipe is) and
   the four keys read `''`/`''`/`0`/`''` via `gsettings` **and**
   `dconf read` (acceptance (c) core), popup falls back to the `none`/
   auto-detect state after the change signal. Then re-enable auto-detect
   (`key-auto-detect = true`, `api-key = ''`) to leave the machine in its
   normal state.
5. **Optional re-sign-in** at the human's choice if they want to keep using
   the extension via OAuth afterwards (~2 requests; note it in the
   transcript) — otherwise the machine ends the sprint signed out.
6. Redaction sweep over the whole transcript + journal: token patterns built
   in memory from the dconf values **before the wipe** (capture them in the
   python process only), counts only — must be 0 everywhere (acceptance (d)
   evidence).

**Acceptance criteria:**

- [ ] With `api-key=''` + `key-auto-detect=false`, the browser sign-in alone
      yields `ok` bars with `_state.source === 'oauth'` and the reference
      compare matches (ROADMAP acceptance (a)).
- [ ] Forced expiry → automatic refresh → `ok` again without any user
      action; `rotated` answer recorded (acceptance (b)).
- [ ] After Sign out: all four oauth keys empty in both `gsettings` and
      `dconf` (acceptance (c)).
- [ ] Zero token-material hits in journal + evidence (acceptance (d)
      evidence for the verdict).

**Verification (runnable):** the human checklist + harness Eval commands of
S6; the compare script is the S8-of-002 `reference.js` pattern pointed at
the oauth Bearer. Every step's output lands in `/tmp/opencode/m3-s7/`.

**Dev loop:** real session for the browser steps (prefs is hot — window
reopen re-imports); harness for the objective reads. ~6–8 live requests.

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
     `gsettings get` ×4 + `dconf read` ×4 are empty; a repo+`/tmp`+journal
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
4. Test-data reset: the four oauth keys at their pre-sprint values (empty
   unless the human re-signed in at S7 step 5), `api-key ''`,
   `key-auto-detect true`, `polling-interval 300`, dev symlink intact, repo
   tree clean (harness/evidence in `/tmp/opencode/m3-s8/`).
5. Paste the four-bullet evidence table into "Coder feedback" for the
   planner's verdict (S8-of-sprint-002 format).

**Acceptance criteria:**

- [ ] All four ROADMAP M3 acceptance bullets have recorded passing evidence
      in one table (browser-bound evidence may reference the S7 run — say so
      explicitly).
- [ ] 5× armed toggle torture: no leftovers, no errors, no orphan sources;
      settings-storm collapses to ≤ 1 fetch.
- [ ] Redaction-safe token-leak counts are 0 across journal + evidence +
      repo for the whole sprint window.
- [ ] Test values reset; checkboxes S1–S8 all marked (or blockers listed).

**Verification (runnable):** the commands of notes 1–4 (sub-checks reuse
S6's Eval snippets and S7's compare script); final summary pasted into
"Coder feedback".

---

## Dev loop (per task)

| Task | Files touched | Reload path |
|---|---|---|
| S1 | — (probe scripts in `/tmp/opencode/m3-s1/`) | `gjs -m` scripts; manual browser click for probe B |
| S2 | `lib/oauth.js`, `tests/` | `gjs -m tests/oauth-test.js` — no shell |
| S3 | `lib/oauth.js`, `lib/client.js`, `tests/` | `gjs -m tests/oauth-manager-test.js` — no shell (loopback fixtures) |
| S4 | `lib/signin.js`, `tests/` | `gjs -m tests/signin-test.js` — no shell (loopback fixtures, fake browser) |
| S5 | schema, `lib/keys.js`, `tests/` | `gjs -m` + `glib-compile-schemas` — no shell |
| S6 | `extension.js` (+ maybe `lib/usage.js` hint string) | **Headless fresh-process harness per JS edit** (dconf snapshot/restore wrapper) |
| S7 | — | Real session (prefs hot; browser manual) + one assisting harness run |
| S8 | — | One consolidating harness run (dconf-safe) + read-only `journalctl` |

Log watching throughout (real session, read-only):
`journalctl -f -o cat /usr/bin/gnome-shell | grep -E 'opencode|JS ERROR'`
(plus `… /usr/bin/gjs` for prefs noise).

## Risks / open questions

1. **AS behavior unknowns (S1 resolves; defaults are defensive):**
   unregistered public clients may be rejected (`invalid_client`) → dynamic
   registration becomes mandatory (default fallback: **per-sign-in
   registration** with the exact dynamic-port `redirect_uri`, storing
   `client_id`; costs 1 request per sign-in). If the AS requires exact
   redirect-port matching and rejects per-flow registration → blocker to
   planner. If the token response lacks `refresh_token`, acceptance (b) is
   at risk → blocker to planner (try `scope` variants only with planner
   sign-off).
2. **`client_secret` in a registration response** for a public client would
   be odd; if issued **and** required at the token endpoint (contradicting
   `token_endpoint_auth_methods: none`) → blocker to planner before anything
   is stored (AGENTS secrets rule; a 5th GSettings key would be needed).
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
   dialog mid-sign-in (browser redirect fails harmlessly). Accepted UX;
   the timeout (300 s) and the `Waiting for browser…` state are the
   mitigation. If the `org.gnome.Shell.Extensions` service's ~2 s exit rule
   ever bites earlier than the dialog close (unexpected), the flow must move
   to a `Gio.Subprocess`-free redesign — flag to planner, don't improvise.
7. **Browser launch from the prefs service** (`Gio.AppInfo.launch_default_for_uri`)
   is unverified in a throwaway/headless session — expected to work in the
   real session only; S7 is the proof. Failure mode is a `launch-failed`
   subtitle, not a crash.
8. **CF 1010 on the token/registration/revocation endpoints** (same
   Cloudflare front-end): `postForm` MUST send the explicit User-Agent; if
   probes hit `error code: 1010`, report to planner (UA policy change is a
   planner/orchestrator decision — never rotate UAs silently).
9. **dconf plaintext tokens** (flagged deviation, design decision 1):
   consistent with the existing `api-key` convention and AGENTS; libsecret
   hardening is post-1.0 and would be a planner-led deviation.
10. **Human-bound checks** (S1 probe B, S7): the real browser flow cannot be
    automated; pre-agreed per sprint-001/002 precedent. If the human is
    unavailable during the cycle, S7/S8 browser-bound bullets block the
    verdict on acceptance (a)/(b)/(c) — say so, don't substitute fixture
    evidence for them silently.
11. **Politeness:** S1 ≤ 10, S7 ≤ 8, S8 ≤ 10 live one-shots (regression
    re-runs counted in — sprint-002 overran by re-running; cut optional
    re-runs first, never run a loop of live requests).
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
