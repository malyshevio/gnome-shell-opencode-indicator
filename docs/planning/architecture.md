# Architecture decisions — gnome-shell-opencode-indicator

*Owner: `planner`. Decision records with rationale; sprint files remain the
execution record and `docs/research/` the fact base. Each record cites the
evidence that produced it. Created 2026-12-10 at the M3 verification.*

## A1 — Sign-in mechanism: Console device flow, not authorization_code + PKCE (ratified 2026-12-10)

The sign-in is the OpenCode CLI's **device flow** on custom Console endpoints
(`POST /console/auth/device/code` + poll `POST /console/auth/device/token`),
fixed **public** client id `opencode-cli`. The originally planned
authorization_code + PKCE + loopback flow is structurally rejected by the
Console consent screen (sprint-003 S1: `This authorization link is
incomplete…`, twice). **Inference (labeled):** the consent UI is the
Console-app consent screen, which expects Console-registered apps with
scopes. Consequences: no listener, no redirect URI, no PKCE, no RFC 7591
registration in production. Contract: `docs/research/opencode-api.md`
(live-verified end to end in sprint-003 S7).

## A2 — Token storage: three typed GSettings keys (ratified 2026-12-10)

`oauth-access-token` (secret, **written last** as commit marker),
`oauth-refresh-token` (secret), `oauth-expires-at` (`x`, epoch seconds; `0` =
no expiry info). Matches the single-purpose `api-key` convention; wipe is
trivially per-key and auditable; `changed::oauth-access-token` is the one
cross-process trigger. dconf plaintext is accepted (same convention as
`api-key`; AGENTS forbids writing secrets outside GSettings, so libsecret is
out and stays a post-1.0 hardening candidate).

## A3 — Resolver priority: settings → oauth → auto-detect chain (ratified 2026-12-10)

The OAuth session sits above auto-detect and below the explicit settings key,
and is **not** gated by `key-auto-detect` (sign-in is an explicit user action).
A session error propagates as `{key: null, source: 'oauth', errorKind}` and
never falls through to auto-detect — an existing session is authoritative;
silently switching identity behind the user's back is the dangerous direction.
(sprint-003 S5; popup renders `Sign-in expired or invalid` / `Sign in again in
Preferences`.)

## A4 — Refresh: single-flight TokenManager, rotation-aware (ratified 2026-12-10)

60 s expiry skew; rotation-aware persist (returned `refresh_token` wins,
else keep); `invalid_grant`/`expired_token` ⇒ wipe + `auth-expired`;
transport/5xx/malformed/`pending`-on-refresh ⇒ `network-error`, tokens kept.
Ratified deviations: the `timeoutMs` seam (default 15 s per token POST —
AGENTS requires a timeout on every request, and the seam makes timeout paths
testable) and the revoke-hint order **refresh token first, then access**
(refresh revocation should cascade; the second call covers servers that do
not). (sprint-003 S3; live rotation confirmed in S7.)

## A5 — Sign-out: best-effort revoke, unconditional wipe (ratified 2026-12-10)

`revokeAndWipe()` POSTs the discovery `revocation_endpoint` best-effort
(body shape **unverified** — the CLI never calls it; any outcome tolerated)
and then wipes all three keys **unconditionally**. The M3 acceptance "no
tokens on disk" is carried by the wipe alone; revocation is optional
hardening whose server-side effect is unobservable from a client.

## A6 — Flow host: the prefs process (ratified 2026-12-10)

Device-code request, browser launch (`Gio.AppInfo.launch_default_for_uri`)
and the poll loop live in the prefs process — hot per open, never blocking the
shell (EGO minimalism). Closing prefs cancels the flow; the pending device
code expires server-side (600 s TTL), nothing is written. Production code has
no listener; the shell only reacts to `changed::` signals.

## A7 — Implementation-shape deviations ratified (2026-12-10)

- **S2 poll deadline rule:** never sleep past `expires_in`; a reached deadline
  is terminal even if a zero wait would "fit"; `ok`/terminal errors resolve
  before the deadline check (a token at the buzzer wins).
- **S4:** the first poll goes through `nextPollStep` as a synthetic pending —
  a device code with `expires_in` shorter than one interval fails `timeout`
  with zero polls instead of sleeping past its own deadline; `openUrl` runs
  *before* `onWaiting` so the payload's `launchFailed` is accurate.
- **S5 `normalizeOauthCredential`:** accepts both the `{key}` contract shape
  and the TokenManager result shape (`{kind:…}`) — a `{key}`-only consumer
  would have silently fallen through to auto-detect. Unrecognized non-null
  shapes **throw** (programming error, like a missing seam).
- **S6 inline store + self-write filter:** the `changed::oauth-access-token`
  handler drops signals whose stored value equals the last resolution's
  (the manager's own post-refresh/wipe writes would otherwise re-trigger a
  fetch — proven flip `auth-expired` → `none` without the filter). Known
  consequence: an external sign-out while the popup already shows the
  sign-in-expired row is a no-op (both states say "sign in again") — M4 UX
  item, accepted for M3.
- **S9 prefs UI:** two per-state suffix buttons (not one label-switching
  button); `accountUiModel` takes a `running` flag (the button must be
  insensitive from click, before `onWaiting` arrives); no sign-out
  confirmation dialog (wipe is unconditional by design, re-sign-in is cheap;
  a dialog would add strings outside the plan).

## A8 — Token-store duplication → unify in M4 (deferred 2026-12-10)

`extension.js` ships an inline `makeSettingsTokenStore` (S6, landed first);
`lib/oauth.js` owns the shared `makeGsettingsTokenStore` (S9, byte-identical
behaviour: expiry → refresh → access **last** on set; refresh → expiry →
access **last** on clear). Collapsing `extension.js` onto the shared factory
is a one-line import swap plus the S6 harness re-run — M4 item, done with a
flag (never silently).

## A9 — dconf/GSettings harness rules (standing, 2026-12-10)

1. **One-shot writers must call `Gio.Settings.sync()` before exit** — a
   short-lived process can silently lose writes (observed sprint-003 S7:
   both string keys lost while the int64 landed).
2. `DCONF_PROFILE` is resolved **per client**, and D-Bus-activated services
   inherit the daemon's environment — set the profile **outside**
   `dbus-run-session` (sprint-003 S9 gotcha).
3. A throwaway profile's `enabled-extensions` key grows the distro default
   extension set when the headless shell starts — the "unchanged" check must
   compare the **real** key (sprint-003 S8).
4. When the harness must see the user's tokens, use the **real** dconf plus a
   snapshot/restore guard; never copy tokens into a second db (the
   one-place-on-disk rule — sprint-003 S7).
