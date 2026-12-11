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

## A9 — dconf/GSettings harness rules (standing, 2026-12-10; amended 2026-12-11)

1. **One-shot writers must call the *static* `Gio.Settings.sync()` before
   exit** (there is no per-instance `.sync()`) — a short-lived process can
   silently lose writes (observed sprint-003 S7: both string keys lost while
   the int64 landed; observed again sprint-004 S12, research §6).
2. `DCONF_PROFILE` is resolved **per client**, and D-Bus-activated services
   inherit the daemon's environment — set the profile **outside**
   `dbus-run-session` (sprint-003 S9 gotcha). The env value must be a
   **profile file path** (content `user-db:NAME`) with `XDG_CONFIG_HOME`
   redirected — `DCONF_PROFILE=user-db:NAME` alone silently falls back to the
   null configuration (sprint-004 S12; research §6).
3. A throwaway profile's `enabled-extensions` key grows the distro default
   extension set when the headless shell starts — the "unchanged" check must
   compare the **real** key (sprint-003 S8).
4. When the harness must see the user's tokens, use the **real** dconf plus a
   snapshot/restore guard; never copy tokens into a second db (the
   one-place-on-disk rule — sprint-003 S7).
5. **`dconf watch`/`dconf trace` is NOT a valid write-order instrument**
   (sprint-004 S7, 2026-12-11): dconf batches fast writes and emits
   notifications in the daemon's own order — a three-key token write arrived
   reordered (both persist and wipe). The db order is the writer's, but a
   watcher cannot see it. Assert **set equality** with `dconf watch` at most;
   write-order contracts (e.g. "access token lands last") must be proven with
   a `Gio.Settings` API-level recording shim (the S7 method) or the mock
   suite. A first S7 harness attempt asserting dconf order failed on exactly
   this and was replaced by the shim.

## A10 — Status-row reflow: 18em width cap + no `x_expand` on the wrapped hint (ratified 2026-12-11)

The hint's CSS `max-width` cap is **18em (216 px)**, not the sprint-004 plan's
28em. The plan number was an unmeasured estimate and cannot satisfy the plan's
own width-equality criterion on this theme (1em = 12 px; 28em = 336 px vs the
popup's 233 px natural width in an error state — the 28em variant widened the
menu 233 → 324 px, the sprint-002 symptom; at 18em the longest hint wraps to 2
line boxes and the menu width delta is **0.00 px**). The width-equality
acceptance criterion is the arbiter; the cap value is its consequence. (S5
measurements; CSS comment keeps the rationale.)

Second half of the record — the S11 line-4 fix: the hint label must be created
**without `x_expand`**. In a horizontal menu row an expanding child is asked
for its height at the *expanded* row width, so a capped wrapping label got a
one-line height request and Pango `ellipsize: END` truncated it
(`216 × 17`, ellipsized) instead of wrapping; without expansion the height
request happens at the capped natural width (`216 × 34` = 2 line boxes, full
text, popup width unchanged; verified live + fresh-process A/B, sprint-004
S11 addendum; research §3 has the platform fact). `ellipsize` stays `END` as
graceful degradation; a fixed `min-height` was rejected (clips longer hints).

## A11 — 401→refresh→retry: structural bound, not a flag (ratified 2026-12-11)

A usage 401 from the `oauth` source triggers **exactly one** forced refresh
(`getValidAccessToken({forceRefresh: true})`, single-flight preserved) and
**one** re-fetch; pasted keys never refresh. The plan's "per-fetch `retried`
flag" wording is superseded: the shipped code is straight-line — no loop, one
`if`, one retry call site (`RETRY-SITES-OK`, `NO-LOOP-OK` harness greps) — so
the bound is visible in the source and there is no flag to reset. The retry's
own 401 renders the existing `Sign-in expired or invalid` /
`Sign in again in Preferences` pair verbatim; the forced rotation's
`changed::oauth-access-token` is filtered by the A7 self-write guard (no
`auth-expired → none` flip — S8 settle assertions). (sprint-004 S8.)

## A12 — Backoff semantics (ratified 2026-12-11)

`backoffDelayMs(base, failCount) = min(base × 2^max(0, failCount-1), 30 min)`,
re-arming the poll as a one-shot per tick. Ratified semantics, including the
two flagged nuances of the plan wording ("consecutive non-`ok` fetches"):

- The **first** failure keeps the base cadence; growth starts at the second
  consecutive failure (default 5-min interval hits the 30-min cap at 4
  failures, the 60 s floor at 6). Any `ok` resets to base — including
  shortening an already-armed long wait.
- Only **transport failures and 429/5xx** grow the streak; terminal,
  user-action states (`none` / `auth-expired` / `entitlement` / `bad-payload`)
  **reset** it to 0 — backing off on them would only delay the user's fix,
  and the rows already carry the remedy. This deliberately deviates from the
  plan's literal "every non-`ok` counts".
- A **manual popup-open refresh keeps the 60 s throttle, is allowed during
  backoff** (user intent, decision 10), and its failures **also** reshape the
  armed delay (counter and armed source are kept in step) — the alternative
  leaves a stale armed delay after a manual failure.
- `Retry-After` is **never read** (server behaviour unverified — do not
  invent contract). Offline state = the existing `Network error` /
  `Showing last data` rows with the cached bars (no new strings).

(sprint-004 S9; live-confirmed in S11 line 9.)

## A13 — Tooltip: hand-rolled hover label (ratified 2026-12-11)

There is **no tooltip API in St** (`StTooltip` removed in 3.3.90; zero tooltip
symbols in the St 51 typelib), so the tooltip mirrors GNOME Shell's own
`js/ui/screenshot.js` `Tooltip`: one `St.Label` in
`Main.layoutManager.uiGroup`, `notify::hover` → 300 ms one-shot
(**`GLib.timeout_add` + `SOURCE_REMOVE`** — not `timeout_add_once`, a gjs
1.88+/GNOME 50+ API; see research §2) → position from
`get_transformed_extents()`, fade only when
`St.Settings.get().enable_animations`. Per Gnome HIG the tooltip is
**supplementary**: it repeats the popup's numbers only (decision-5 text + the
`Intl.DateTimeFormat` absolute reset time — the "locale-safe times"
deliverable of decision 12 lives here; countdown strings stay byte-identical),
in error states it repeats the status primary label (empty ⇒ no tooltip), and
it hides on menu-open. Teardown: the uiGroup actor is destroyed in
`disable()` (it is not an indicator child) and the pending one-shot is
removed. (sprint-004 S4 + the two flagged safety additions: menu-open guard,
`_tooltipDelayMs` test seam.)

## A14 — M4 implementation-shape deviations ratified (2026-12-11)

Catch-all for the smaller items flagged in sprint-004 feedback; each is
accepted as shipped (most are one-line alternatives if ever preferred):

- **S2 stale-schema guard:** `showConsumptionEnabled(settings)` mirrors the
  existing `autoDetectEnabled` guard (missing key reads as `true`, not
  `false`) so a stale installed schema cannot silently flip the popup to
  remaining mode. Also ratified: `barDisplay` stays literal for >100 %
  reports while `_renderUsage` clamps the **fill width** at the track
  (`Math.min(fillFraction, 1)`) and the suffix stays literal (`120% used`).
- **S2 error-state toggle nuance:** toggling `show-consumption` while an
  error row with cached bars is shown does not re-render those bars (the
  error row is mode-independent; the next ok render picks the mode up) —
  accepted as shipped.
- **S3 icon naming/state:** classes are `opencode-limits-icon-warn` /
  `-crit` (and the fill classes are `-bar-fill-warn` / `-fill-crit`, the
  plan-text inconsistency resolved to the "Exact additions" table); every
  error render returns the icon to the base theme class — icon and tooltip
  agree that the status row carries the error.
- **S6 thinner bars — wrapper route:** the `St.Bin` wrapper shipped (row
  stretch lands on the wrapper; the track keeps its natural CSS height); the
  row-padding fallback was not needed. Measured 0.6em = 7.2 px theme / 7 px
  allocated — the plan's "8–9 px" was an estimate, not a measurement; the
  criterion that holds is ≈0.6em and strictly thinner than the row (17 px
  content / 35 px actor).
- **S10 portability fix:** `GLib.timeout_add_once` → `timeout_add` +
  `SOURCE_REMOVE` (research §2 gjs-floor note) — a breakage fix, not a
  version gate; zero `Config.PACKAGE_VERSION` gates shipped and none needed.
- **S11 stale prefs polling subtitle** («Takes effect in a later milestone» —
  false since M2): one-line string fix, folded to **M5** (prefs strings belong
  to a planned task).
- **S11 runtime-disabled-while-enabled observation:** the extension was found
  disabled at runtime while settings showed enabled and
  `GetExtensionErrors` was empty; re-enabled via `reload.sh`. Cause unknown —
  **open item** for M5 investigation (ROADMAP risks), not a silent fix.
- **S12 disclosure:** one read-only `git status --porcelain` despite the
  no-git convention. Accepted: read-only, no state change, disclosed in
  writing. The no-git rule stands for verification runs; disclose rather than
  conceal if ever needed again.
5. **`dconf watch`/`dconf trace` is NOT a valid write-order instrument**
   (sprint-004 S7, 2026-12-11): dconf batches fast writes and emits
   notifications in the daemon's own order — a three-key token write arrived
   reordered (both persist and wipe). The db order is the writer's, but a
   watcher cannot see it. Assert **set equality** with `dconf watch` at most;
   write-order contracts (e.g. "access token lands last") must be proven with
   a `Gio.Settings` API-level recording shim (the S7 method) or the mock
   suite. A first S7 harness attempt asserting dconf order failed on exactly
   this and was replaced by the shim.
