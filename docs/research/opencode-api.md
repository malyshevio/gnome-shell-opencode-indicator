# Research: OpenCode usage API (Phase 1) ✅

**Status:** verified 2026-12-09 (docs + live HTTP checks); machine-verified
corrections 2026-12-10 (local service record path/auth, Cloudflare User-Agent
front-end behavior); OAuth section rewritten 2026-12-10 after sprint-003
live-verified the device-flow contract (and disproved the
authorization_code+PKCE path).
**Goal:** the extension needs three usage limits — 5-hour (rolling), weekly,
monthly — for an OpenCode Go subscription, to render as progress bars.

## Endpoint

```
GET https://opencode.ai/inference/go/v1/usage
Authorization: Bearer <api-key>
```

- Official docs: <https://opencode.ai/docs/go#usage>
- Legacy alias `https://opencode.ai/zen/go/v1/usage` responds identically
  (verified live 2026-12-09: same status/error shape on both). **Use the
  documented `/inference/go/v1/usage` path.**

### Response (HTTP 200)

```json
{
  "usage": {
    "rolling":  { "status": "ok", "percent": 30,  "resetsAt": "2026-11-21T15:00:00.000Z" },
    "weekly":   { "status": "rate-limited", "percent": 100, "resetsAt": "2026-11-23T00:00:00.000Z" },
    "monthly":  { "status": "ok", "percent": 50,  "resetsAt": "2026-12-01T00:00:00.000Z" }
  }
}
```

| Field | Meaning |
|---|---|
| `status` | `ok`, or `rate-limited` once the limit is used up |
| `percent` | **used**, whole number 0–100. Display remaining = `100 - percent` |
| `resetsAt` | ISO 8601 reset time. Before the 5-hour window starts, `rolling` resets 5 hours from now |

### Errors

| HTTP | Body | Meaning |
|---|---|---|
| 401 | `{"error":{"type":"authentication_error","code":"api_key_expired",...}}` | invalid or expired key (verified live) |
| 403 | `{"type":"error","error":{"type":"EntitlementError","message":"OpenCode Go subscription required."}}` | key valid but not covered by a Go subscription |

**Cloudflare front-end behavior (verified on the dev machine, 2026-12-10):**
requests carrying `Python-urllib*` User-Agents are rejected by Cloudflare in
front of `opencode.ai` with `403` and a plain-text body `error code: 1010`
(bot-signature block). This is **not** the API's EntitlementError and must
never be classified as an entitlement problem — a 403 with a non-JSON
`error code: 1010` body is a plain HTTP error. `libsoup/…` User-Agents,
descriptive User-Agents and `curl` pass with HTTP 200. The extension's
client must therefore send an explicit descriptive `User-Agent` (e.g.
`opencode-limits/0.1 (gnome-shell-extension)`); do not rely on libsoup's
default.

## Limit semantics

Source: <https://opencode.ai/docs/go#usage-limits>

- **5-hour (rolling):** 20% of monthly allowance. Window starts at first use of
  the allowance and lasts five hours.
- **Weekly:** 50% of monthly allowance. Resets Monday 00:00 UTC.
- **Monthly:** resets when a new paid period starts.

## Authentication: where keys come from

- A **personal API key** or **service-account key** from OpenCode Console:
  <https://opencode.ai/console/account#api-keys>. Same key works for
  `/inference` and `/usage`.
- **Keys expire.** An expired key returns `401 api_key_expired`; signing in
  again does **not** renew it — a new key must be created in the Console
  (error message verified live, 2026-12-09).
- Plans: Go $10/mo, Go Plus $40/mo, Go Teams $20/member/mo
  (<https://opencode.ai/docs/go>).

### Key sources for the extension (settings design)

Priority order (all file paths verified on the dev machine, 2026-12-09;
service-record details corrected 2026-12-10):

1. **Manual entry** in the prefs window (GSettings `api-key`) — explicit
   override.
2. **OAuth session** created by the extension ("Sign in with OpenCode") — see
   the OAuth section below.
3. **Auto-detect** from a local OpenCode installation (zero config):
   `~/.local/share/opencode/auth.json` → `opencode-go.key` — **live key,
   verified HTTP 200** against `/usage`.
   Then the local background service. Its record lives in
   `~/.local/state/opencode/service.json` (XDG **state** dir, verified on the
   dev machine 2026-12-10) — **not** `~/.config/opencode/service.json`, which
   holds remote-tunnel config (`{remoteAccepted, password, remote}`) with no
   port and cannot locate the local service. Record shape (verified on the
   dev machine, 2026-12-10):

   ```json
   { "id": "<str>", "version": "<str>", "url": "http://127.0.0.1:<dynamic-port>",
     "pid": 12345, "password": "<str>" }
   ```

   Call `GET <url>/api/credential` authenticated with **HTTP Basic**
   `opencode:<password>` (username literal `opencode` — the same scheme the
   OpenCode CLI's own embedded client uses). Response:

   ```json
   { "data": [
     { "id": "<str>", "integrationID": "opencode-go", "label": "API key",
       "active": true, "value": { "type": "key", "key": "<str>" } }
   ] }
   ```

   Select the first entry with `integrationID === "opencode-go" &&
   active === true && value.type === "key"` → `value.key` — authoritative
   store, same key as `auth.json` (verified on the dev machine, 2026-12-10).
   The live store contains distractor entries the rule must skip: duplicate
   integration IDs differing only in `active`, and oauth entries with empty
   keys.
   `~/.local/share/opencode/account.json` is **legacy and stale** (its
   `opencode-go` key returned `401 api_key_expired` while `auth.json` worked)
   — use only as a last resort and surface "key expired" if it 401s.

The auto-detect chain is gated by a GSettings toggle **`key-auto-detect`**
(bool, default `true`) — ratified 2026-12-10 as part of the approved
"manual entry + auto-detect" settings design. When it is off, only the
manual key and the OAuth session apply (the toggle gates the auto-detect
chain only — sprint-003 S5: sign-in is an explicit user action).

**Security rules:** read key files read-only; keep the key in memory or the
user's GSettings only; never log/print it (nor the service password or the
Basic/Authorization header); send the key only to `opencode.ai`; local
service requests go to `127.0.0.1` only (the local service is a documented
key source).

## OAuth: "Sign in with OpenCode" — Console device flow (verified 2026-12-10)

> **This section supersedes the 2026-12-09 authorization_code + PKCE + loopback
> proposal, which does not work** (see "Why not authorization_code + PKCE"
> below). The working sign-in is the OpenCode CLI's **device flow** on custom
> Console endpoints with a fixed public client id. Sprint-003 live-verified the
> contract end to end; probe ledgers and transcripts are in
> `docs/sprints/sprint-003.md` → "Coder feedback" S1/S7.

The CLI/desktop credential record shows `type: "oauth", methodID: "device"`
with refresh/session tokens (`rt_…`/`st_…`) for
`server: https://opencode.ai/console` — the "device" method is a **device
authorization grant** (RFC 8628 shape) on custom endpoints, not one of the
discovery-document grants (the earlier `token-exchange` guess is retired).

### Why not authorization_code + PKCE + loopback (verified 2026-12-10)

The Console consent page rejects every well-formed authorization request built
on an RFC 7591-registered public client — including the exact registered
`redirect_uri` and the full PKCE S256 parameter set, plain and with
`scope=usage` — with a static error page (`This authorization link is
incomplete. Start the sign-in again from the application.`), twice
(sprint-003 S1 probes). **Inference (labeled):** the consent UI is the
Console-app consent screen — its bundle ships `oauth.error.invalidClient` /
`invalidScope` / `oauth.incomplete` messages and console-scoped permissions
(`scope.keys`, `scope.usage`, `scope.billing`, …), i.e. it expects a
Console-registered *app* with scopes, not a bare RFC 7591 client.
Third-party loopback clients cannot obtain authorization codes — do not retry
this path.

### Device flow contract (live-verified 2026-12-10)

All requests are JSON POSTs with an explicit descriptive `User-Agent`
(Cloudflare rule — see the front-end note above). The client id
`opencode-cli` is a fixed **public** constant: no registration, no client
secret, no redirect URI, no PKCE, no local listener.

1. **Device code:** `POST https://opencode.ai/console/auth/device/code`,
   body `{"client_id": "opencode-cli", "supports_org_scope": true}` →
   `200 {device_code, user_code, verification_uri, verification_uri_complete,
   expires_in, interval}`. Live-observed: `device_code` length 40,
   `user_code` length 9, `expires_in: 600`, `interval: 5`. The
   `verification_uri*` values may be **server-relative** — resolve against
   `https://opencode.ai/console/` (RFC 3986: absolute-path reference against
   the base origin, relative-path against the base directory); absolute URIs
   pass through unchanged.
2. **Human approval:** open `verification_uri_complete` in the browser and
   approve; `user_code` is the manual fallback.
3. **Token poll:** `POST https://opencode.ai/console/auth/device/token`, body
   `{"grant_type": "urn:ietf:params:oauth:grant-type:device_code",
   "device_code", "client_id": "opencode-cli"}`, polled every `interval`
   seconds (first poll after one `interval`, never faster):
   - `400` `authorization_pending` → keep waiting;
   - `400` `slow_down` → add 5 s to the interval (persists for the rest of
     the flow, RFC 8628);
   - `200` → `{access_token, refresh_token, expires_in, org_id?}`;
   - anything else (`invalid_grant`, `expired_token`, …) → terminal failure.

   Error bodies have the shape `{_tag, error, error_description}`
   (live-observed). Flow deadline = the device code's `expires_in` (600 s).
   The `authorization_pending` / `slow_down` semantics are source-verified
   (official CLI + RFC 8628) — no live pending session was ever observed.
4. **Refresh:** same endpoint, body `{"grant_type": "refresh_token",
   "refresh_token", "client_id": "opencode-cli"}` → same success schema.
   **Rotation is real (live, 2026-12-10):** both tokens are rotated on every
   refresh — always persist the returned `refresh_token` when present, keep
   the old one otherwise. `expires_in` (live) = **2 592 000 s ≈ 30 days** (the
   600 s fallback for an absent value is defensive only).
   `invalid_grant`/`expired_token` ⇒ session dead (signed out).
5. **Usage:** the access token is the **Bearer on
   `GET /inference/go/v1/usage`** — live-verified 2026-12-10 with a
   device-flow access token (HTTP 200), re-confirming the 2026-12-09 check
   with a CLI `st_…` session token. Still *undocumented* behavior (docs say
   "personal API key") — treat the `oc_sk_` key as the stable contract and
   the session token as a verified enhancement with a fallback to key sources.
6. **Sign-out:** wipe the stored tokens locally. The CLI only deletes the
   local credential — it never calls `revocation_endpoint`. The extension
   makes a **best-effort** revocation first (below) but the wipe is
   **unconditional** and never depends on it.

Keys (`oc_sk_…`) are still created only in the Console web UI — OAuth cannot
mint `oc_sk_` keys, and it does not need to.

### Revocation (best-effort; semantics unverified)

`POST https://opencode.ai/console/auth/oauth/revoke` (the discovery
`revocation_endpoint`) with an RFC 7009-style JSON body
`{"token", "token_type_hint"}` — `refresh_token` hint first (revoking it
should cascade), then `access_token` (covers servers that do not cascade).
**Unverified:** the CLI never calls this endpoint, so neither the body shape
nor the response/status semantics are known, and the server-side effect cannot
be observed from a client. Tolerate any outcome (any status, any body,
transport failure) and wipe locally unconditionally — a wrong shape can only
lose the best-effort hardening, never leave tokens on disk.

### Discovery document (endpoints accurate; the grant list misleads)

`GET https://opencode.ai/console/.well-known/oauth-authorization-server`
(fetched 2026-12-09; endpoints and probes re-checked 2026-12-10):

| Field | Value | Practical status (2026-12-10) |
|---|---|---|
| issuer | `https://opencode.ai/console` | — |
| authorization_endpoint | `https://opencode.ai/console/oauth/authorize` | **unusable for third-party clients** — the consent screen rejects (see above) |
| token_endpoint | `https://opencode.ai/console/auth/oauth/token` | responds, but no grant here is obtainable: `authorization_code` is unreachable (consent rejects), and the working device/refresh grants live at `/console/auth/device/token` |
| registration_endpoint | `https://opencode.ai/console/auth/oauth/register` (RFC 7591) | works (`201`, public `oac_…` id len 30, **no secret**) but its clients are rejected at the consent screen; the working flow registers nothing |
| grant_types | `authorization_code`, `refresh_token`, `urn:ietf:params:oauth:grant-type:token-exchange` | practical status: `authorization_code` unusable; `refresh_token` works but at `/console/auth/device/token`; `token-exchange` untested; the **device grant is not advertised** although it is the CLI's real sign-in |
| code_challenge_methods | `S256` (PKCE) | moot for the device flow |
| token_endpoint_auth_methods | `none` (public client) | consistent with the fixed public `opencode-cli` |
| revocation_endpoint | `https://opencode.ai/console/auth/oauth/revoke` | called best-effort by the extension; semantics unverified (see above) |

## Not available via API

The Zen **balance** and the **"Use balance"** toggle are console-only (browser
session server actions). Confirmed by an exhaustive third-party investigation
(<https://github.com/pistonex/opencode-go-usage/blob/main/docs/RESEARCH.md>).
Out of scope unless OpenCode publishes an endpoint.

## UX mapping (popup)

Like the OpenCode Console dashboard: three progress bars showing **remaining**
percent (`100 - percent`), color by `status` (ok → normal, rate-limited →
warning/error), plus reset countdown from `resetsAt` ("resets in 2h 15m").

## Open questions / assumptions

- Rate limit of the usage endpoint itself is undocumented → poll politely:
  default interval 5 min, hard floor 1 min, back off on HTTP 429.
- Exact `resetsAt` semantics before the rolling window starts: docs say it
  shows 5 hours from now — treat it as "window not started".
- ~~Whether unregistered public OAuth clients are accepted at
  `token_endpoint`~~ — **resolved 2026-12-10** (sprint-003 S1): moot — the
  working sign-in is the device flow with the fixed public `opencode-cli`
  client on `/console/auth/device/*`; RFC 7591 registration works but its
  clients are rejected by the Console consent screen.
- Whether the OAuth access token's acceptance on `/usage` is a stable contract
  — live-verified twice (2026-12-09 CLI `st_…` token, 2026-12-10 device-flow
  token) but undocumented; keep the `oc_sk_` key path as the documented
  fallback.
- Revocation endpoint semantics (body shape, response, effect) — unverified
  (the CLI never calls it); the extension's local wipe never depends on them.

## Verification log

- 2026-12-09 — `curl` both endpoint paths with the legacy `account.json` key:
  `401 api_key_expired` on both → endpoints alive, error shape recorded.
- 2026-12-09 — `curl` with the `auth.json` `opencode-go` key and with the
  service-store key (`GET /api/credential`): **HTTP 200** with real usage
  (`rolling` rate-limited 100%, `weekly` 49%, `monthly` 74%).
- 2026-12-09 — `curl` with the OAuth session access token (`st_…`):
  **HTTP 200**, same usage data → session tokens work as Bearer on `/usage`.
- 2026-12-09 — OAuth discovery document fetched from
  `https://opencode.ai/console/.well-known/oauth-authorization-server`
  (contents recorded above).
- 2026-12-10 — local service record found in
  `~/.local/state/opencode/service.json` (XDG state dir) with shape
  `{id, version, url, pid, password}`; `GET <url>/api/credential` with HTTP
  Basic `opencode:<password>` returned 5 entries (duplicate `cloud_ru`
  integration IDs with differing `active`, an `opencode` oauth entry with an
  empty key, and the `opencode-go` key entry) — the
  `integrationID === "opencode-go" && active && value.type === "key"` rule
  selects the right one. `~/.config/opencode/service.json` exists but holds
  remote-tunnel config without a port → corrects the 2026-12-09 path claim.
- 2026-12-10 — Cloudflare front-end rejects `Python-urllib*` User-Agents
  with `403 text/plain "error code: 1010"` (not an EntitlementError);
  `libsoup/…`, descriptive User-Agents and `curl` pass with HTTP 200 → the
  extension's client must send an explicit descriptive `User-Agent`.
- 2026-12-10 — sprint-003 S1 probes (10 one-shot requests; full ledger in
  `docs/sprints/sprint-003.md` → "Coder feedback" S1): discovery doc fetched
  (fields above; **no** `device_authorization_endpoint`, no
  `scopes_supported`); RFC 7591 registration → `201`, public `oac_…` id (len
  30), **no** `client_secret` (twice); `token_endpoint` bogus-code probes →
  `400 invalid_grant` (with `client_id`) and `400` empty body (without);
  `POST /console/auth/device/code` with `{client_id:"opencode-cli",
  supports_org_scope:true}` → `200` with the device schema (server-relative
  verification URIs, `expires_in=600`, `interval=5`); `POST
  /console/auth/device/token` probes with bogus `device_code`/refresh token →
  `400 invalid_grant` in the `{_tag, error, error_description}` shape; the
  Console consent page rejected both authorization-link attempts (`This
  authorization link is incomplete…`, plain and with `scope=usage`).
- 2026-12-10 — sprint-003 S7 (real device-flow sign-in, human approval in the
  browser; evidence `/tmp/opencode/m3-s7/`): device-flow access token as
  Bearer on `/usage` → **HTTP 200**, popup bars matched a reference fetch
  exactly; forced expiry → real `refresh_token` grant at
  `/console/auth/device/token` succeeded with **rotation of both tokens**
  (`rotated=yes`) and `expires_in = 2 592 001 s (30 days)`; sign-out (prefs
  button) wiped all stored tokens — empty in `gsettings` and raw `dconf`.
  Revocation POSTs fired best-effort; their server-side effect is not
  observable from a client (the wipe does not depend on it).
- 2026-12-10 — dconf hazard (sprint-003 S7): a one-shot process that writes
  GSettings keys and exits immediately can silently lose writes (observed:
  both string keys lost while the int64 landed). **One-shot dconf/GSettings
  writers must call `Gio.Settings.sync()` before exit** (verified fix;
  long-lived processes like the prefs flow are unaffected).
