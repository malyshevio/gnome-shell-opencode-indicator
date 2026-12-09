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
| 3 | Implementation | 🚧 in progress | M1 ✅ done — `docs/sprints/sprint-001.md`; M2 next |

## Milestones (Phase 3)

### M1 — Scaffold: indicator + popup + prefs (vertical slice)

**Status:** ✅ done — accepted 2026-12-09 (planner verdict PASS).
Evidence: `docs/sprints/sprint-001.md` (S1–S8 evidence + S8 acceptance
table + "Planner verdict" section).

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
- Dev loop (resolved 2026-12-09, kept for the record): `--devkit`/`--nested`
  are rejected on the dev machine's Solus 51.1 build and GNOME 50+ plain
  builds cannot run a nested window at all — the **headless fresh-process
  harness** is the sanctioned JS loop (research `docs/research/gnome-shell.md`
  §6/§9); windowed nested shells remain available on 45–48 / `HAVE_DEVKIT`
  builds.
- First discovery in the **real session** needs one re-login (no
  hot-discovery on GNOME 51, verified — `reload.sh` prints the hint and
  exits 1 until then). Headless/nested fresh processes discover immediately.
- User interactive manual checks pending (optional, everything else is
  automated): real click / `Esc` / outside-click popup flow, literal typing
  in prefs, copy-block — checklists in `docs/sprints/sprint-001.md` (S4–S6
  "Manual checks"), run in the real session after the first re-login.
- Installing a zip **replaces** the dev symlink with a real directory;
  `install-dev.sh` deliberately refuses to clobber a non-symlink, so restore
  needs `rm -rf <extdir>` first (or a future `--replace-zip-install` flag).
  One-line doc note for `install-dev.sh`/`pack.sh` still wanted (S8 note).
- M4 item (S5 finding B): bar height equals the menu-row content height —
  CSS `height` is only a floor (rows stretch children). Visually thinner
  bars need row padding or a non-row layout.
- M4 item (S5 finding C): theme-accent styling — `-st-accent-color` /
  `st-*()` color functions are verified on St 51.1 but parse-unverified on
  45–46; a version-gated upgrade needs a JS-selected stylesheet or
  JS-injected style. Until then the safe 45–51 form is rgba/hex literals.
- i18n later (S7 finding D): the packer msgfmt-compiles `po/` → `locale/`
  and leaks an empty `locale/` entry when `po/` has no `.po`; the zip audit
  whitelist already allows `po/*`/`locale/*` so this won't false-alarm.
- Packer quirks on the dev machine (S7 findings, research §7): segfault on a
  missing `--out-dir`, empty-`lib/` dir-entry leak, install-time schema
  compile — `scripts/pack.sh`'s `mkdir -p` + non-empty-`lib/` gate + audit
  are the guards; keep them when touching packaging (M5).
- Process note (S2 self-conflict, closed): the plan's verbatim
  `grep -n 'async disable'` check self-matches the mandated comment — the
  comment-aware grep is the standard check; `sprint-planner` to reword the
  plan snippet next cycle.
- EGO "not AI-generated" policy: keep code minimal and review every line
  before submission.
