# Research: OpenCode usage API (Phase 1) ✅

**Status:** verified 2026-12-09 (docs + live HTTP checks); machine-verified
corrections 2026-12-10 (local service record path/auth, Cloudflare User-Agent
front-end behavior).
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
manual key applies.

**Security rules:** read key files read-only; keep the key in memory or the
user's GSettings only; never log/print it (nor the service password or the
Basic/Authorization header); send the key only to `opencode.ai`; local
service requests go to `127.0.0.1` only (the local service is a documented
key source).

## OAuth: "Sign in with OpenCode" (verified, 2026-12-09)

The CLI/desktop sign-in is standard OAuth 2.0 against the OpenCode Console —
the stored credential record shows `type: "oauth", methodID: "device"` with
refresh/session tokens (`rt_…`/`st_…`) for `server: https://opencode.ai/console`.
The extension can do the same natively; no manual key needed.

**Discovery document:** `GET https://opencode.ai/console/.well-known/oauth-authorization-server`

| Field | Value |
|---|---|
| issuer | `https://opencode.ai/console` |
| authorization_endpoint | `https://opencode.ai/console/oauth/authorize` |
| token_endpoint | `https://opencode.ai/console/auth/oauth/token` |
| registration_endpoint | `https://opencode.ai/console/auth/oauth/register` (dynamic client registration, RFC 7591) |
| grant_types | `authorization_code`, `refresh_token`, `urn:ietf:params:oauth:grant-type:token-exchange` |
| code_challenge_methods | `S256` (PKCE required) |
| token_endpoint_auth_methods | `none` (public client) |
| revocation_endpoint | `https://opencode.ai/console/auth/oauth/revoke` |

**Flow for the extension** (public client, authorization code + PKCE):
register (or skip if unregistered public clients are accepted) → generate
PKCE verifier/challenge → open the browser at `authorization_endpoint` with a
loopback redirect (`http://127.0.0.1:<port>/callback`, tiny Soup listener in
the extension) → exchange the code at `token_endpoint` → store access +
refresh tokens → use the **access token as Bearer on the usage endpoint**.

- **Verified live:** the CLI's OAuth session access token (`st_…`) returns
  HTTP 200 with real usage data from
  `GET https://opencode.ai/inference/go/v1/usage`. Note this is *undocumented*
  behavior (docs say "personal API key"); treat the `oc_sk_` key as the
  stable contract and the session token as a verified enhancement with a
  fallback to key sources.
- The CLI's "device" method likely runs through the `token-exchange` grant
  (no `device_code` grant is advertised). The authorization-code + PKCE +
  loopback path above is fully standard per the metadata.
- Session tokens need `refresh_token` grant handling (the `st_`/`rt_` pair in
  the credential store confirms refresh tokens are issued).
- Keys (`oc_sk_…`) are still created only in the Console web UI ("no API key
  can create or revoke personal API keys") — OAuth cannot mint `oc_sk_` keys
  for us, but it does not need to.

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
- Whether unregistered public OAuth clients are accepted at `token_endpoint`
  (or dynamic registration is mandatory) — check when implementing M3.
- Whether the OAuth access token's acceptance on `/usage` is a stable contract
  — keep the `oc_sk_` key path as the documented fallback.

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
