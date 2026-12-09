# ROADMAP — gnome-shell-opencode-indicator

*Owner: `planner`. Sprint plans in `docs/sprints/` are owned by
`sprint-planner`. Updated at each verification step.*

## Product goal

A GNOME Shell (45–51) panel extension showing OpenCode Go usage limits
(5-hour / weekly / monthly) as remaining-usage progress bars in a popup, with
prefs for the API key (manual + auto-detect) — see `README.md` for the full
goal list.

## Phase status

| # | Phase | State | Evidence |
|---|---|---|---|
| 1 | Research: OpenCode API | ✅ done | `docs/research/opencode-api.md` (verified 2026-12-09) |
| 2 | Research: GNOME Shell platform | ✅ done | `docs/research/gnome-shell.md` (verified 2026-12-09) |
| 3 | Implementation | ⬜ next | sprints below |

## Milestones (Phase 3)

### M1 — Scaffold: indicator + popup + prefs (vertical slice)

- Extension skeleton loads on GNOME 45–51: metadata, `extension.js`,
  `prefs.js`, schema, stylesheet.
- Panel indicator opens a popup with three placeholder bars.
- Prefs window stores an API key in GSettings (`Adw.PasswordEntryRow`).
- Dev-loop scripts: `install-dev.sh`, `reload.sh`, `devkit.sh`, `pack.sh`.

**Acceptance:** extension installs and enables without errors on the dev
machine (GNOME 51.1); popup shows 3 bars; key saved in prefs persists;
`gnome-extensions pack extension/` produces a working zip; reload path needs
no session restart for CSS/prefs changes and no logout for JS changes
(devkit).

### M2 — Data: API client + live bars

- Soup 3 client for `GET https://opencode.ai/inference/go/v1/usage` with
  Bearer key, timeouts, cancellation on disable.
- Key resolver priority: GSettings key → auto-detect
  `~/.local/share/opencode/auth.json` (`opencode-go`) → service
  `GET /api/credential` → legacy `account.json` (with "key expired" hint on
  401). See `docs/research/opencode-api.md`.
- Bars show remaining % (`100 - percent`), status color, reset countdown;
  401/403/error states visible in the popup (no crash, no key leakage).
- Poll timer (default 5 min, floor 1 min), refresh on popup open.

**Acceptance:** with a valid key, all three bars match the Console values;
expired key shows a clear "key expired/invalid" state; `journalctl` shows no
key material; polling stops cleanly on disable (no orphan sources).

### M3 — "Sign in with OpenCode" (OAuth)

- Native OAuth 2.0 (authorization code + PKCE S256, loopback redirect via a
  tiny Soup listener) against the discovered Console AS; dynamic client
  registration if required. Discovery metadata and flow: see
  `docs/research/opencode-api.md`.
- Prefs: "Sign in with OpenCode…" button → browser → done; tokens stored with
  refresh handling; access token used as Bearer on `/usage` (verified).
- Sign-out = revocation via `revocation_endpoint` + token wipe.
- Key resolver gains the OAuth session as a source above auto-detect.

**Acceptance:** on a clean profile with no local OpenCode install and no
pasted key, the sign-in flow alone gets all three bars working; refresh keeps
it working after `expires`; revocation/logout leaves no tokens on disk; no
token material in logs.

### M4 — Polish: UX and resilience

- Indicator icon reflects the tightest limit (e.g. turns warning-colored when
  `rate-limited`); tooltips.
- Countdown formatting, locale-safe times, reduced-motion respected.
- Backoff on HTTP 429/5xx; graceful offline state.
- GNOME 45–51 compat pass (version gates where needed) and Wayland + X11
  check.

**Acceptance:** states covered — ok / rate-limited / expired key / no
subscription / network error / no key configured; manual test matrix in the
sprint file checked on the dev machine; `disable()` leaves no sources,
signals, or actors (verified in Looking Glass).

### M5 — Release readiness

- `scripts/pack.sh` produces the EGO zip; zip contents audited
  (`--extra-source` completeness).
- README/user docs final; license header (GPL-3.0-or-later); strings review;
  EGO review-guidelines checklist (incl. clean `disable()`, no excessive
  logging, AI-assisted code fully understood and justified).
- Optional: `gnome-extensions upload` submission.

**Acceptance:** clean zip installs from Extension Manager on a fresh profile;
checklist in the sprint file fully ticked; published or ready to publish.

## Risks / open items

- OAuth acceptance of session tokens on `/usage` is verified but undocumented
  → keep the `oc_sk_` key path as the stable fallback (M3 risk).
- Unregistered public OAuth clients at `token_endpoint`: unverified — dynamic
  registration may be mandatory (M3 risk).
- `--devkit` flag behavior needs a live check on the dev machine (unverified
  per research doc).
- First extension discovery requires one new shell process (devkit covers it).
- EGO "not AI-generated" policy: keep code minimal and review every line
  before submission.
