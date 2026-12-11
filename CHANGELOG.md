# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and the project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Versioning policy

- `MAJOR.MINOR.PATCH`, tagged as `vX.Y.Z` on `main`.
- Pre-1.0 development: the milestone number drives `MINOR`
  (M1 → `v0.1.0`, M2 → `v0.2.0`, …); `PATCH` is for fixes inside a milestone.
- `v1.0.0` is the first public release (milestone M5 / EGO publication).
- Note: `extensions.gnome.org` assigns its own integer `version` to uploads;
  the git tag is the project's source-of-truth version.

## [Unreleased]

(nothing yet)

## [1.0.0] - 2026-12-11

First public release (M5 — release readiness). Five milestones of a GNOME
Shell extension showing OpenCode Go usage limits (5-hour, weekly, monthly).

### Added

- GPL-3.0-or-later `LICENSE` and SPDX headers on all shipped source files.
- Complete user documentation in `README.md`: installation (EGO / CLI zip /
  git checkout), settings reference, three authentication options
  (manual API key, local OpenCode auto-detect, "Sign in with OpenCode"
  device flow), troubleshooting (incl. the by-design lock-screen behavior),
  uninstall.
- "AI assistance" disclosure section in the README for EGO reviewers.
- Release packaging: `scripts/pack.sh` ships `LICENSE` + `lib/` in the zip
  and audits the contents (fails loudly on missing/unexpected entries).

### Changed

- Settings texts corrected: polling interval "changes take effect
  immediately", auto-detect subtitle matches the real key-resolution chain.

### Verified

- 31/31 EGO review-guideline checklist rows with evidence; fresh-profile
  install smoke in a network-isolated environment; real-session manual
  test matrix (5/5 final checks); 548 offline test assertions across six
  suites.

## [0.4.0] - 2026-12-11

Fourth milestone (M4 — polish): user-facing display options, threshold
colors and resilience hardening.

### Added

- **Consumption display mode** (default): bars fill to the percent used with
  `N% used` suffixes; a "Show consumption" prefs switch flips live to the
  remaining view (`N% left`) without any network request.
- **Threshold colors**: bar fills turn amber at ≥70% and red at ≥90%
  consumed (always red when rate-limited) in both display modes.
- Panel icon reflects the tightest limit (amber/red), with a hand-rolled
  hover tooltip showing the tightest window, countdown and locale-safe
  absolute reset time; respects reduced-motion settings.
- Failure backoff: poll interval doubles per consecutive failure (up to
  30 min) and recovers instantly; offline shows `Network error` /
  `Showing last data` with cached bars.
- One automatic retry after a forced token refresh on a 401 (OAuth session
  only; never loops).

### Changed

- Bar tracks are now genuinely thin (0.6em) instead of stretching to the
  row height.
- Status-error hint wraps onto its own row at an 18em cap — the popup width
  no longer grows and no text is lost (`x_expand` height-request fix).
- Token store unified in `lib/oauth.js` (`makeGsettingsTokenStore`).
- Prefs gains a "Display" settings group.

### Fixed

- `GLib.timeout_add_once` replaced with the portable `GLib.timeout_add` —
  the tooltip would have thrown on GNOME 45–49 (gjs < 1.88).

### Known limitations

- X11 and GNOME 45–47 are audit-verified but live-unverified.
- The line-wrap fix takes effect in the running session at the next shell
  start.
- Prefs still says the polling interval "takes effect in a later milestone"
  (stale text, fixed in M5).

## [0.3.0] - 2026-12-10

Third milestone (M3 — "Sign in with OpenCode"): one-click OAuth sign-in
without any manual API key, using the same device flow as the OpenCode CLI.

### Added

- `lib/oauth.js` — pure device-flow core (request builders, poll state
  machine with `authorization_pending`/`slow_down`/deadline handling,
  token response classification) and `TokenManager` (refresh-before-use
  with 60 s skew, single-flight, rotation-aware refresh tokens, failure
  mapping, revoke-and-wipe).
- `lib/signin.js` — `SignInFlow`: device-code request, verification URI +
  approval-code hand-off to the user, polling with backoff and deadline,
  full cancel/teardown; account-UI state model for prefs.
- Prefs "OpenCode account" group: state row (waiting / signed-in /
  failed / timed out), **Sign in with OpenCode…** and **Sign out**
  buttons; tokens persisted in GSettings with commit-last write order.
- Resolver chain gained the `oauth` source (below the manual key, above
  auto-detect) with `Sign-in expired or invalid` popup states.
- GSettings keys `oauth-access-token`, `oauth-refresh-token`,
  `oauth-expires-at`; sign-out wipes them unconditionally (best-effort
  revocation call first).

### Changed

- Research docs rewritten around the **proven** sign-in mechanism: the
  standard authorization_code + PKCE + loopback flow is rejected by the
  Console consent screen; the working mechanism is the CLI's device flow
  (`/console/auth/device/code` + `/console/auth/device/token`, public
  client `opencode-cli`). Live-verified: refresh-token rotation, 30-day
  token TTL, session tokens accepted on `/usage`.
- `docs/planning/architecture.md` created with the decision records
  (A1–A9) of the first three milestones.

### Known limitations

- The token store exists in two places (`extension.js` inline copy and
  `lib/oauth.js` `makeGsettingsTokenStore`) — unify in M4.
- Waiting-row UX is verified at the model level only; the revocation
  call's server-side effect is unobservable (wipe is unconditional).

## [0.2.0] - 2026-12-10

Second milestone (M2 — data): the extension now shows live OpenCode Go
usage with error states and automatic polling.

### Added

- `lib/usage.js` — pure usage model: response parsing, remaining-percent,
  reset countdown formatting, response classification (auth expired /
  entitlement / service error / bad payload), status hints.
- `lib/keys.js` — key resolver chain: settings key → `auth.json` → local
  OpenCode service (`~/.local/state/opencode/service.json`, Basic auth) →
  legacy `account.json`, gated by the new `key-auto-detect` setting.
- `lib/client.js` — Soup 3 `UsageClient`: 30 s timeout, descriptive
  User-Agent (Cloudflare-safe), cancellation and idempotent teardown.
- Live popup data: bars show remaining percent, `N% left` suffixes, reset
  countdowns and ok/rate-limited status colors.
- Status row with exact error states (no key, key expired incl. legacy
  hint, subscription required, service error, bad payload, network with/
  without cached data) and a keep-or-zero policy for stale bars.
- Poll timer (`polling-interval`, floor 60 s), 60 s refresh-on-open
  throttle, in-flight guard, full teardown on disable.
- `key-auto-detect` GSettings toggle with an `Adw.SwitchRow` in prefs.
- `pack.sh` lib-manifest audit (every `extension/lib/` file must ship).

### Changed

- Plain `gnome-extensions pack extension/` is no longer sufficient (it
  omits `lib/`); `./scripts/pack.sh` is the supported packaging path.
- Research docs: corrected local service record path/auth, Cloudflare
  User-Agent behavior, dangerous `gnome-extensions install --force` over
  the dev symlink (empties the target — unlink first), harness dconf
  hazard notes.

## [0.1.0] - 2026-12-09

First milestone (M1 — scaffold): a working, packable extension with panel
indicator, popup, placeholder bars and a persisted settings window.

### Added

- Extension skeleton for GNOME Shell 45–51 (`metadata.json`, `extension.js`
  with synchronous `disable()`, `prefs.js`, `stylesheet.css`).
- Panel indicator with popup: three placeholder usage bars (5-hour / weekly /
  monthly, demo values 70/40/95% remaining) and a Preferences action.
- Preferences window (GTK4/libadwaita): masked `Adw.PasswordEntryRow` for the
  API key and `Adw.SpinRow` for the polling interval (60–3600 s), both bound
  to GSettings.
- GSettings schema `org.gnome.shell.extensions.opencode-limits`
  (`api-key`, `polling-interval`).
- Dev-loop scripts: `install-dev.sh`, `reload.sh`, `devkit.sh` (runtime flag
  probe with documented fallbacks), `pack.sh` (zip audit that fails loudly on
  missing/unexpected entries).
- Project planning: `AGENTS.md` (workflow: planner / sprint-planner / coder),
  `README.md` (goals, project map), `ROADMAP.md` (milestones M1–M5).
- Verified research: `docs/research/opencode-api.md` (usage API, auth sources,
  OAuth discovery), `docs/research/gnome-shell.md` (GNOME Shell 45–51 platform
  facts, dev loop, gotchas).
- OpenCode workflow: `.opencode/agents/{planner,sprint-planner,coder}.md`,
  `.opencode/commands/sprint.md`.
- Sprint plan `docs/sprints/sprint-001.md` with per-task evidence and the
  M1 acceptance verdict.
