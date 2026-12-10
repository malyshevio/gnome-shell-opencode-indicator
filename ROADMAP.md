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
| 3 | Implementation | 🚧 in progress | M1 ✅ (`docs/sprints/sprint-001.md`), M2 ✅ (`docs/sprints/sprint-002.md`), M3 ✅ (`docs/sprints/sprint-003.md`) — M4 next |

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

**Status:** ✅ done — accepted 2026-12-10 (planner verdict PASS).
Evidence: `docs/sprints/sprint-002.md` (S1–S8 feedback + S8 acceptance
table + "Planner verdict" section). Standing caveats (see Risks): entitlement
state is fixture/seam-covered only (live 403 unreachable), live request budget
overran the estimate, interactive click checks remain with the user.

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

### M3 — "Sign in with OpenCode" (device flow) — ✅ done

**Status:** ✅ done — accepted 2026-12-10 (planner verdict PASS).
Evidence: `docs/sprints/sprint-003.md` (S1–S9 feedback, S8 acceptance table +
verdict line). Standing caveats (see Risks): the waiting-row prefs UX is
model/source-proven only (never captured on screen); revocation's server-side
effect is unobservable (wipe is unconditional by design); the live desktop
popup shows OAuth bars only after one re-login (acceptance evidence is the
headless fresh-process shell on real dconf); the S7 live-request line
overran (14 vs ≤ 6).

- Sign-in is the Console **device flow** — `POST
  https://opencode.ai/console/auth/device/code` + poll `POST …/device/token`,
  fixed public client `opencode-cli` (contract: `docs/research/opencode-api.md`).
  The originally planned authorization_code + PKCE + loopback flow is
  structurally rejected by the Console consent screen (sprint-003 S1; decision
  record `docs/planning/architecture.md` A1) — no listener, no redirect URI,
  no registration.
- Prefs: "Sign in with OpenCode…" button → browser → approval → tokens stored
  (three GSettings keys, access token written last) with automatic
  single-flight, rotation-aware refresh (live-confirmed: rotation yes, TTL
  ≈ 30 days); access token used as Bearer on `/usage` (live-verified).
- Sign-out: best-effort revocation via `revocation_endpoint` (semantics
  unverified — the CLI never calls it) + **unconditional** local token wipe.
- Key resolver gains the OAuth session as source `oauth` — above auto-detect,
  below the explicit settings key; a session error never silently falls
  through to auto-detect (popup shows `Sign-in expired or invalid` /
  `Sign in again in Preferences`).

**Acceptance:** on a clean profile with no local OpenCode install and no
pasted key, the sign-in flow alone gets all three bars working; refresh keeps
it working after `expires`; revocation/logout leaves no tokens on disk; no
token material in logs.

### M4 — Polish: UX and resilience

**User requirements (2026-12-10, decisions recorded):**

- **Bar mode toggle** in prefs: bars show **consumption** by default (fill =
  percent used, suffix like `30% used`), switchable to the current remaining
  view (`70% left`); applies to bars and suffixes live.
- **Threshold colors**: bar fill turns **yellow at ≥70% consumed** and
  **red at ≥90% consumed** (and always red when `status: rate-limited`);
  between thresholds the normal accent color. (The `ok`/`limited` status
  classes stay for their existing role.) — ⏭️ next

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

- OAuth session tokens on `/usage` are live-verified twice (2026-12-09 CLI
  token, 2026-12-10 device-flow token) but **undocumented** → keep the
  `oc_sk_` key path as the stable fallback; if the AS ever revokes session
  access the extension degrades to key sources (unchanged risk).
- ~~Unregistered public OAuth clients at `token_endpoint`~~ — resolved
  2026-12-10 (sprint-003 S1): moot — the working sign-in is the device flow
  with the fixed public `opencode-cli` client; RFC 7591 registration works
  but its clients are rejected by the Console consent screen.
- M4 item (sprint-003 S9 note 1): token-store duplication — `extension.js`
  ships an inline `makeSettingsTokenStore` while `lib/oauth.js` owns the
  shared `makeGsettingsTokenStore` (byte-identical behaviour). Collapse onto
  the shared factory (one-line import swap + S6 harness re-run); see
  `docs/planning/architecture.md` A8.
- M4 item (sprint-003 S6 note 2): the `changed::oauth-access-token`
  self-write filter makes an external sign-out while the popup shows the
  `Sign-in expired or invalid` row a no-op (both states say "sign in again") —
  accepted for M3, revisit if the UX should react (architecture A7).
- M4 item (sprint-003 risk 4): a 401 on `/usage` with a fresh-looking session
  token renders `Sign-in expired or invalid` without a one-shot
  401→refresh→retry — add the retry in M4.
- Waiting-row UX (sprint-003 S7 note 5): the `Waiting for browser…` /
  `Approval code: %s` rows and close-mid-flow are proven at the model + flow
  layer and by source self-check only — **never captured on screen**. Live
  confirmation joins the M4/user manual pass (after the re-login).
- Revocation semantics (sprint-003 S7 note 4): the `revocation_endpoint`
  body shape and effect remain unverified/unobservable (the CLI never calls
  it) — best-effort by design; the token wipe is unconditional and does not
  depend on it.
- Re-login note (sprint-003 S6 note 4 / S7 note 1 / S8 note 1): the real
  desktop session runs pre-M3 JS until one re-login — the live popup shows
  OAuth bars and the sign-in-expired row only after that. M3 acceptance
  evidence comes from the headless fresh-process harness reading the **real**
  settings (real shell, real dconf), not fixture-only.
- dconf hazards (sprint-003 S7 note 3 / S9 gotcha / S8 note 2; architecture
  A9): (i) one-shot GSettings/dconf writers must call `Gio.Settings.sync()`
  before exit — a short-lived writer can silently lose string writes
  (observed); (ii) `DCONF_PROFILE` is resolved **per client** and
  D-Bus-activated services inherit the daemon's env — set the profile
  **outside** `dbus-run-session`; (iii) a throwaway profile's
  `enabled-extensions` grows the distro default set — the "unchanged" check
  must compare the **real** key; (iv) when the harness must see the user's
  tokens, use the real dconf + snapshot/restore guard — copying tokens into a
  second db would break the one-place-on-disk rule.
- Live-request budget (sprint-003): S7 spent **14** live operations against
  its ≤ 6 line (two overrun events: the human signed out before the objective
  legs ran; two coder script bugs — a dconf-flush writer and a
  `reference.js` without top-level `await`). Sprint total **24** (S1 10 + S7
  14 + S8 0) against the plan's documented cap **20** (S1 ≤ 10 + S7 ≤ 6 + S8
  ≤ 4; post-S1 line "≲ 10" → 14): +4 / +20% over plan, though well below
  sprint-002's ≈ 33, and S8 adopted S7's recommendation to spend zero. Future
  plans: order manual steps so a human action cannot precede the objective
  legs, and count the fixed harness sequence (this one was exactly 6) as the
  baseline.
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
  "Manual checks") and `docs/sprints/sprint-002.md` (S6–S8 "Manual checks":
  click-open throttle, polling-interval re-arm, unlink-first zip install,
  post-unlock re-check), run in the real session after the first re-login.
- Packer danger (sprint-002 S7; research §7 updated 2026-12-10):
  `gnome-extensions install --force` over the dev **symlink** EMPTIES the
  symlink's target (the repo's `extension/`) before failing — always unlink
  first (`rm -f <extdir>`) and restore with `./scripts/install-dev.sh`
  afterwards (it refuses to clobber a real directory).
- README + AGENTS "plain `gnome-extensions pack` must work" wording is stale
  (sprint-002 S7): plain `pack extension/` now omits `lib/` and yields a zip
  that cannot load — `./scripts/pack.sh` is the supported path. **The
  orchestrator fixes those two files** at release time (planner-verdict
  follow-up).
- M4 item (S5 finding B): bar height equals the menu-row content height —
  CSS `height` is only a floor (rows stretch children). Visually thinner
  bars need row padding or a non-row layout.
- M4 item (S5 finding C): theme-accent styling — `-st-accent-color` /
  `st-*()` color functions are verified on St 51.1 but parse-unverified on
  45–46; a version-gated upgrade needs a JS-selected stylesheet or
  JS-injected style. Until then the safe 45–51 form is rgba/hex literals.
- M4 item (sprint-002 S5): the status row's primary + hint labels sit on one
  line side by side — long error states widen the popup; wrapping/reflow is
  M4 polish.
- Entitlement state (sprint-002 risk 3): the 403 `EntitlementError` path is
  verified via the research-body fixture + the `_renderError` seam only — a
  live 403 is unreachable on the dev machine (CF 1010 masks non-Go keys).
  If the user ever holds a valid non-Go `oc_sk_` key, run the manual check.
- Politeness budget (sprint-002 S8): the sprint used ≈33 live one-shot
  requests vs the planned ~15–25 (no loops; the acceptance sweep's essential
  set was 5). Future sprint plans: budget ~10 per acceptance sweep and count
  regression re-runs into it.
- Harness hazard (sprint-002 S8, research §6): a throwaway session's
  `gnome-extensions disable/enable` can write the user's real
  `org.gnome.shell enabled-extensions` dconf key — future harness plans must
  snapshot/restore it or run under a separate dconf profile.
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
