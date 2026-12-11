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
| 3 | Implementation | ✅ done | M1 ✅ (`docs/sprints/sprint-001.md`), M2 ✅ (`docs/sprints/sprint-002.md`), M3 ✅ (`docs/sprints/sprint-003.md`), M4 ✅ (`docs/sprints/sprint-004.md`), M5 ✅ (`docs/sprints/sprint-005.md`) — all milestones accepted 2026-12-11; next: **publication** (human's call — the project is ready-to-publish, see "Release & post-publish") |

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

### M4 — Polish: UX and resilience — ✅ done

**Status:** ✅ done — accepted 2026-12-11 (planner verdict PASS).
Evidence: `docs/sprints/sprint-004.md` (S1–S12 feedback, S11 line-4 fix +
line-9 addenda, S12 acceptance evidence table + `Verification verdict` line).
Standing caveats (see Risks): X11 + GNOME 45–47 are audit-verified /
live-unverified; the real session runs pre-line-4-fix JS until the next shell
start (one human one-look folded to M5); the S11 live-operation ledger closed
at 2/2 (both documented). Shipped deviations are ratified in
`docs/planning/architecture.md` A10–A14 (18em hint cap, structural 401-retry
bound, backoff semantics, tooltip approach, `dconf watch` is not a
write-order instrument).

**User requirements (2026-12-10, decisions recorded):**

- **Bar mode toggle** in prefs: bars show **consumption** by default (fill =
  percent used, suffix like `30% used`), switchable to the current remaining
  view (`70% left`); applies to bars and suffixes live.
- **Threshold colors**: bar fill turns **yellow at ≥70% consumed** and
  **red at ≥90% consumed** (and always red when `status: rate-limited`);
  between thresholds the normal accent color. (The `ok`/`limited` status
  classes stay for their existing role.) — shipped: one `show-consumption`
  (`b`, default `true`) key, thresholds as `lib/usage.js` constants, CSS
  literals `#c88800`/`#c01c28`.

- Indicator icon reflects the tightest limit (e.g. turns warning-colored when
  `rate-limited`); tooltips.
- Countdown formatting, locale-safe times, reduced-motion respected.
- Backoff on HTTP 429/5xx; graceful offline state.
- GNOME 45–51 compat pass (version gates where needed) and Wayland + X11
  check.
- Recorded leftovers shipped with M4: status-row reflow (stacked rows, hint
  wrapped at an 18em cap — long error states no longer widen the popup),
  thinner bars (7 px vs 17 px, `St.Bin` wrapper route), 401→refresh→retry
  once for the `oauth` source, token-store unification (A8). Closed as
  won't-fix: the `-st-accent-color` upgrade (decision 4) and the `resetsAt`
  "window not started" relabel (decision 11).

**Acceptance:** states covered — ok / rate-limited / expired key / no
subscription / network error / no key configured; manual test matrix in the
sprint file checked on the dev machine; `disable()` leaves no sources,
signals, or actors (verified in Looking Glass).

### M5 — Release readiness — ✅ done

**Status:** ✅ done — accepted 2026-12-11 (planner verdict **PASS**) —
**ready to publish; publication itself is the human's call and remains open**
(nothing has been uploaded — `docs/sprints/sprint-005.md` S8 opens with
"NOT PUBLISHED"). Evidence: `docs/sprints/sprint-005.md` (S1–S9 feedback — S7
fresh-profile smoke, S9 real-session human checks, S6 31/31 EGO checklist,
S8 runbook + gate — and the `Verification verdict` line). Acceptance read: the
clean zip installs on a fresh profile via the standard install route (S7's
dconf-isolated 60-assertion smoke + S9's real-session install cycle on the
pinned artifact; the "from Extension Manager" leg was executed as the **CLI
install route** — Extension Manager 0.6.5 has no local-zip install,
D-S4-1/D-S9-3 — and the literal GUI leg is the post-publication one-click
install from EGO, runbook §F step 5.2); the checklist is fully ticked (S6
31/31); ready-to-publish = S8 runbook + pre-upload gate + submission text.

- `scripts/pack.sh` produces the EGO zip; zip contents audited
  (`--extra-source` completeness). ✔ (S5: `LICENSE` ships via
  `--extra-source=../LICENSE`; audit `REQUIRED` = 6 entries; the packer's
  silent nonexistent-`--extra-source` miss is guarded by the audit + a
  byte-compare — probe C4.)
- README/user docs final; license header (GPL-3.0-or-later); strings review
  incl. the **stale prefs polling subtitle** («Takes effect in a later
  milestone» — false since M2; folded from sprint-004 S11 note 2) and the
  cosmetic `pack.sh` warning text hardcoding "51.1" (sprint-004 S10 note 2);
  EGO review-guidelines checklist (incl. clean `disable()`, no excessive
  logging, AI-assisted code fully understood and justified). ✔ (S1/S2/S4/S6;
  S2 sweep = 58 rows + 2 further prefs one-liners; deviations ratified in
  `docs/planning/architecture.md` A15.)
- ~~**fix the stale "plain `gnome-extensions pack` must work" wording in
  README/AGENTS** (sprint-002 S7 — orchestrator's release edit)~~ — done
  pre-sprint in commit `95e3ce2` (sprint-005 Context "verified-done items";
  struck at acceptance 2026-12-11).
- ~~**CHANGELOG.md M4 entries** (still `## [Unreleased]` → "nothing yet" while
  S2–S6/S8/S9 are user-visible; flagged since sprint-004 S5 note 5; Keep a
  Changelog format — release-side).~~ — done in the v0.4.0 release commit
  (sprint-005 Context; struck at acceptance). The **M5** user-visible entries
  (S2 prefs wording, S4 README docs) are owed at the 1.0.0 release commit the
  same way (release & post-publish list).
- **One-look confirmation of the line-4 hint fix in the real session** after
  the next shell start: open a popup with a long error hint (or let a key
  expire) and confirm the hint wraps onto two lines without widening the popup
  (folded from sprint-004 S12; the only outstanding M4 confirmation). ✔ (S9
  line 1: measured `hintLines=2`, menuW 364 = 364 = 364 across states;
  human-confirmed on screen.)
- **Runtime-disabled-while-enabled investigation** (sprint-004 S11 line-4
  work): the extension was found disabled at runtime while settings showed
  enabled and `GetExtensionErrors` was empty; re-enabled via `reload.sh`.
  Cause unknown — investigate or document as a known environment quirk. ✔ (S3:
  **cause identified** — environment quirk, lock-screen/screen-shield
  interplay (GNOME 48+), code-proven on the installed 51.2 gresource with 9
  journal recurrences across two boots and the `loading default theme
  (Adwaita)` discriminator; by design, no code change; documented in README
  Troubleshooting. Confirmed live by S9 line 4's lock/unlock cycle.)
- Optional: `gnome-extensions upload` submission. — prepared, not executed
  (S8 runbook §A/§B + gate; the human decides).

**Field reports welcome:** X11 sessions and GNOME 45–47 remain
audit-verified / live-unverified (sprint-004 S10/S11) — a user report from
those environments is the missing evidence.

**Name/UUID decision (human, 2026-12-11):** keep "OpenCode Limits" /
`opencode-limits@malyshevio.github.io` as-is for publication. If EGO review
objects to the brand, only the display name may change — the UUID is final.

**PUBLISHED (human go, 2026-12-11):** uploaded to
<https://extensions.gnome.org/extension/12256/opencode-limits/> (Version 1,
shell 45–51, status **Unreviewed** — reviewer email to follow). GitHub release
`v1.0.0` carries the pinned artifact (`opencode-limits@…shell-extension.zip`,
sha256 `769e6732…`). Post-publish README flips done (listing link replaces the
provisional note). Remaining post-publish checks: the EGO one-click GUI
install leg after approval, and the review outcome itself.

**Copyright decision (human, 2026-12-11):** `Ilya Malyshev` confirmed as the
copyright holder in `LICENSE` and the 9 SPDX headers (the sprint-005 S1
default, confirmed in S8 §0 / gate row 6).

**Standing caveats (recorded; none fail acceptance):** X11 + GNOME 45–47 are
audit-verified / live-unverified (field reports remain welcome — see Risks);
the release zip is **not byte-reproducible** (R-S5-1) — sha256 `769e6732…` was
pinned at S5 and never repacked (S6/S7/S8 re-checked), so **publish exactly
that artifact** or re-pin + re-smoke; `State: INACTIVE` while the screen
shield is up is S3 code-derived and was **not** re-captured live (D-S9-5).

**Acceptance:** clean zip installs from Extension Manager on a fresh profile;
checklist in the sprint file fully ticked; published or ready to publish. —
**PASS** (first leg via the equivalent CLI install route per D-S4-1; see
Status).

## Release & post-publish (open — human's call; orchestrator executes)

Nothing below blocks M5 acceptance ("ready to publish" is the acceptance
state). Order follows the `docs/sprints/sprint-005.md` S8 §F publish runbook.

1. **Human go/no-go** on publication. Pre-upload gate (S8 §E): rows 1–9 + 15
   ✅, S9 done ✅; still owed at the release commit — the CHANGELOG `1.0.0`
   entry (folding M5's owed bullets: S2 prefs wording, S4 README docs) and the
   `v1.0.0` tag (row 10/11), plus the human's EGO account (row 12).
2. **GitHub release on `v1.0.0`** with the pinned zip **attached** and its
   sha256 `769e6732f761…504760e` in the release notes (`dist/` is gitignored,
   so the tag alone does not carry the uploaded bytes — R-S8-4). **Do not
   repack** after pinning (R-S5-1).
3. **Upload** to EGO (CLI `gnome-extensions upload --accept-tos <zip>` or the
   web route — S8 §A/§B; credentials: never `-p` on a command line) and verify
   (S8 §F step 3: public API 200 + read-back of name/description/
   `shell-version`; record the EGO pk + review URL).
4. **Post-publish doc flips** (orchestrator — `README.md` is outside the
   planner/coder write sets): the "provisional until publication" note →
   published, with the **EGO listing link** (R-S8-2); the README "AI
   assistance" subsection verbatim from S8 §D (R-S8-3 — the durable reviewer
   channel); the `pack.sh` "ships lib/" nit → "ships `lib/` + `LICENSE`"
   (R-S5-3); optional dev-note that `gnome-extensions uninstall` of a *running*
   extension needs a re-login to rediscover (D-S9-1).
5. **Post-publish checks** (S8 §F step 5): live listing read-back (name,
   description, homepage, `shell-version` matrix 45–51), one-click install
   from EGO once — the literal Extension-Manager GUI leg of the M5 acceptance
   (D-S4-1) — then uninstall or keep.
6. **Tracked cosmetic backlog (post-1.0, not scheduled):** the R1 countdown
   composition (`resets in now`/`resets in unknown`) — S2's option (b)
   rewording + two test-expectation updates, via a normal plan (A15 ruling:
   accepted as-is for 1.0.0); optional ESLint config (A-S6-1).

## Risks / open items

- OAuth session tokens on `/usage` are live-verified twice (2026-12-09 CLI
  token, 2026-12-10 device-flow token) but **undocumented** → keep the
  `oc_sk_` key path as the stable fallback; if the AS ever revokes session
  access the extension degrades to key sources (unchanged risk).
- ~~Unregistered public OAuth clients at `token_endpoint`~~ — resolved
  2026-12-10 (sprint-003 S1): moot — the working sign-in is the device flow
  with the fixed public `opencode-cli` client; RFC 7591 registration works
  but its clients are rejected by the Console consent screen.
- ~~Token-store duplication~~ (sprint-003 S9 note 1) — resolved 2026-12-11
  (sprint-004 S7): `extension.js` now imports `makeGsettingsTokenStore` from
  `lib/oauth.js`; A8 closed as planned and the full sprint-003 S6 harness
  (incl. the write-order proof via the `Gio.Settings` shim) re-ran green on
  the unified store.
- ~~Self-write filter consequence~~ (sprint-003 S6 note 2) — closed as
  accepted 2026-12-11 (sprint-004 decision 8 / A14): an external sign-out
  while the popup shows the expired row stays a no-op until the next poll or
  popup-open refresh; S11 line 8's live observation is consistent, and
  distinguishing own-wipe from external-wipe would reintroduce the
  `auth-expired` → `none` flip the filter prevents (A7).
- ~~401-with-fresh-token retry~~ (sprint-003 risk 4) — resolved 2026-12-11
  (sprint-004 S8, architecture A11): one forced refresh + one re-fetch for
  the `oauth` source only, bounded structurally (no loop, one retry call
  site); self-write filter proven sufficient for the rotation writes.
- ~~Waiting-row UX live capture~~ (sprint-003 S7 note 5) — resolved
  2026-12-11 (sprint-004 S11 line 7): first on-screen capture
  (`Waiting for browser…` + `Approval code: …`), close-mid-flow cancels with
  zero tokens written.
- Revocation semantics (sprint-003 S7 note 4): the `revocation_endpoint`
  body shape and effect remain unverified/unobservable (the CLI never calls
  it) — best-effort by design; the token wipe is unconditional and does not
  depend on it.
- Re-login note (updated 2026-12-11): the S11 re-login landed the M4 JS in
  the real session (sprint-003's pre-M3 caveat is closed). ~~Residual: the
  **line-4 hint fix landed after that re-login**, so the real session runs
  pre-fix hint JS (ESM cache) until the next shell start — the one-look
  confirmation is folded to M5.~~ — closed 2026-12-11 (sprint-005 S9 line 1):
  the end-of-sprint re-login landed the fix and the one-look confirmed the
  2-line wrap at unchanged popup width (human on-screen confirmation).
- dconf hazards (architecture A9 — 5 rules since 2026-12-11 — and research
  §6 "Harness hazards"): (i) one-shot writers must call the **static**
  `Gio.Settings.sync()` before exit (no per-instance `.sync()`) — short-lived
  writers silently lose writes (observed twice); (ii) `DCONF_PROFILE` is
  resolved per client and D-Bus-activated services inherit the daemon's env —
  set it **outside** `dbus-run-session`, and the value must be a **profile
  file** (content `user-db:NAME`) with `XDG_CONFIG_HOME` redirected —
  `DCONF_PROFILE=user-db:NAME` alone silently falls back to the null
  configuration (sprint-004 S12); (iii) a throwaway profile's
  `enabled-extensions` grows the distro default set — the "unchanged" check
  must compare the **real** key; (iv) user tokens stay in the real dconf under
  a snapshot/restore guard (one-place-on-disk); (v) `dconf watch` is **not** a
  valid write-order instrument (notifications are reordered) — prove write
  order with a `Gio.Settings` shim (sprint-004 S7).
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
  (Sprint-004's M4 interactive lines are done — S11, 11/11. Sprint-005's S9
  human lines are done — 5/5 incl. two on-screen confirmations.)
- Packer danger (sprint-002 S7; research §7 updated 2026-12-10):
  `gnome-extensions install --force` over the dev **symlink** EMPTIES the
  symlink's target (the repo's `extension/`) before failing — always unlink
  first (`rm -f <extdir>`) and restore with `./scripts/install-dev.sh`
  afterwards (it refuses to clobber a real directory).
- ~~README + AGENTS "plain `gnome-extensions pack` must work" wording is stale~~
  (sprint-002 S7) — resolved pre-sprint in commit `95e3ce2` (verified
  2026-12-11, sprint-005 Context): both files now direct to
  `./scripts/pack.sh` and state that plain `pack extension/` omits `lib/`.
- Release-artifact reproducibility (sprint-005 R-S5-1, open until publish):
  the release zip is **not byte-reproducible** (the packer stamps the
  `schemas/` dir-entry mtime; entry order varies between runs). The published
  bytes must be **exactly** `dist/…shell-extension.zip` sha256
  `769e6732f761…504760e` (pinned at S5, S7-smoke-tested, never repacked) —
  attach it to the GitHub release with its sha (post-publish item 2). Any
  repack (even a one-line metadata edit) invalidates the pin **and** the
  S7/S9 install evidence: re-pin and re-smoke, never repack silently.
- ~~Bar height equals the menu-row content height~~ (S5 finding B) — resolved
  2026-12-11 (sprint-004 S6): the `St.Bin` wrapper route shipped (row stretch
  lands on the wrapper, the track keeps its CSS `height: 0.6em` = 7 px
  allocated vs 17 px before); the row-padding fallback was not needed.
- ~~Theme-accent styling~~ (S5 finding C) — closed as won't-fix 2026-12-11
  (sprint-004 decision 4): parse unverified on 45–46 and a parse failure
  aborts the extension; the safe 45–51 form stays rgba/hex literals.
- ~~Status-row widening~~ (sprint-002 S5) — resolved 2026-12-11 (sprint-004
  S5 + the S11 line-4 fix): stacked rows, hint wrapped at an 18em cap
  (architecture A10), popup width delta 0 px; the real-session one-look closed
  2026-12-11 (sprint-005 S9 line 1, human-confirmed).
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
  plan snippet next cycle. Second plan-snippet defect (sprint-005 S1 D2): a
  `grep -L … && echo FAIL || echo OK` header check has **inverted exit
  semantics on GNU grep ≥ 3.12** (`-L` exits 0 when some file matched) —
  future plans count matches (`grep -l … | wc -l`) instead.
- Plan-generation defect (sprint-004 S1 note 1, ~~open~~): the sprint-004 plan
  arrived with its acceptance boxes **pre-ticked** while the status said
  "planned", so evidence had to justify already-ticked boxes. — resolved
  2026-12-11 by convention: sprint-005 arrived with every box unchecked and
  the rule "a tick means verified with evidence" (sprint-005 Context/risk 10);
  the discipline held through execution.
- ~~Open (sprint-004 S11 line-4 work): the extension was found
  **runtime-disabled while settings showed enabled** (`GetExtensionErrors`
  empty) during the line-4 run and was re-enabled via `reload.sh`; cause
  unknown.~~ — resolved 2026-12-11 (sprint-005 S3): **cause identified —
  environment quirk, lock-screen/screen-shield interplay (GNOME 48+)**, by
  design (extensions without `session-modes: unlock-dialog` are suspended
  while the shield is up and re-enabled on wake). Code-proven on the installed
  51.2 gresource (`screenShield.js` pushes `unlock-dialog`; `extensionSystem`
  re-syncs), 9 journal recurrences across two boots, the `loading default
  theme (Adwaita)` discriminator; no `JS ERROR`, no settings write. Not a
  defect — documented in README Troubleshooting and confirmed live by S9's
  lock/unlock cycle (auto re-enable, no manual step). Residual nuance:
  `State: INACTIVE` while shielded is code-derived, not live-captured
  (sprint-005 D-S9-5).
- X11 + GNOME 45–47 stay audit-verified / live-unverified (sprint-004
  S10/S11 line 11: X11 sessions were removed in GNOME 50 and no 45–47
  install exists here) — M5 field reports from those environments are the
  missing evidence.
- Sprint-004 politeness held at **2/2** live ops (plan ≤ 2; S1–S10 and S12
  spent zero) — the sprint-003 lesson ("order manual steps so a human action
  cannot precede the objective legs") worked; keep that ordering discipline
  in future plans.
- EGO "not AI-generated" policy: keep code minimal and review every line
  before submission. The S6 AI-justification note + the 31-row checklist are
  ready (sprint-005 S6/S8 §D); the disclosure channel is the README "AI
  assistance" subsection (post-publish item 4, R-S8-3) because the EGO review
  comment box is reviewer-only.
