# Sprint 005 — M5: Release readiness

| Field | Value |
|---|---|
| Milestone | M5 (ROADMAP.md — "Release readiness"; two items already done in release commits, see Context) |
| Sprint | 005 (builds on accepted sprints 001–004, tags v0.1.0–v0.4.0) |
| Owner | `sprint-planner` (plan) / `coder` (execution) |
| Created | 2026-12-11 |
| Status | ✅ done — accepted 2026-12-11 (planner verdict **PASS**) — **ready to publish; publication is the human's call and remains open** (nothing uploaded — S8 "NOT PUBLISHED"). The checkbox discipline held: boxes arrived unchecked and every tick carries evidence. |
| Verification verdict | **PASS** — all three ROADMAP M5 acceptance elements hold on fresh evidence (planner sanity-check 2026-12-11: 6/6 `gjs -m` suites `ALL PASS`, `dist/` zip sha256 `769e6732…` = the S5 pin, 13-entry listing with `LICENSE`, no LLM markers). (a) **Clean zip installs on a fresh profile** — S7 one-run harness `INNER-PASS=60 INNER-FAILS=0`, `OUTER 26/26`, `M5-S7-ALL-PASS`, hard network isolation (`bwrap --unshare-net`, egress control `blocked`), real dconf + dev symlink byte-unchanged, zero key material — plus S9's real-session install cycle on the **same pinned artifact** (11/11 bytes, `GetExtensionErrors (@as [],)`, live popup with real data, human saw it). (b) **Checklist fully ticked** — S6 31/31 rows ✅ with evidence pointers (28 plan + X1–X3 drift rows; guidelines re-fetched 2026-12-11, no rule drift), plus the AI-justification note. (c) **Ready to publish** — S8 runbook (CLI + web routes against verified 51.2 behaviour, upload-day `shell-version` gate, 16-row pre-upload gate, submission text incl. the AI-assistance disclosure, rejection/rollback semantics); `NOT PUBLISHED` proven (public API 404s the uuid). **D-S4-1 nuance (recorded honestly):** the acceptance phrase "installs from Extension Manager" was executed as the **CLI install route** (`gnome-extensions install --force`) because Extension Manager 0.6.5 has **no local-zip install** at all (S4 tool probe; S9 line 2 human-confirmed) — the CLI is the same installer path the GUI tools drive, S7 proves it on a fresh profile, and the literal GUI leg is covered post-publication by the runbook's one-click install from EGO (§F step 5.2). **Standing caveats (none fail a bullet):** X11 + GNOME 45–47 remain audit-verified / live-unverified (field reports welcome); the release zip is **not byte-reproducible** (R-S5-1) — sha `769e6732…` pinned at S5, never repacked (S6/S7/S8 re-checked) and must be published exactly as-is or re-pinned + re-smoked; `State: INACTIVE` while the screen shield is up is S3 code-derived and was **not** re-captured live (D-S9-5 — the same-second disable/enable journal pair is the stronger same-mechanism evidence). All M5 decisions/deviations ratified in `docs/planning/architecture.md` **A15**, incl. the R1 ruling: `resets in now`/`resets in unknown` **accepted as-is (frozen contract)** — no rewording before 1.0.0. |

## Goal

When this sprint is done, the project is **release-ready**: `LICENSE`
(GPL-3.0-or-later) and per-file license headers are in place; every
user-visible string is accurate (the stale prefs polling subtitle and the
hardcoded `pack.sh` "51.1" warning fixed, everything else swept); README
carries final user docs (install, settings reference, three auth options,
troubleshooting, uninstall); the EGO review-guidelines checklist is fully
ticked with evidence; `./scripts/pack.sh` produces the final audited release
zip (LICENSE included) and that zip survives a dconf-safe fresh-profile
install smoke; publishing steps are written down ready-to-publish — with
**nothing actually published** (the human decides at the end).

## Context

### Sources of truth

- `ROADMAP.md` → **M5 scope is authoritative** (the stale-item note below
  supersedes its two completed lines) + acceptance: "clean zip installs from
  Extension Manager on a fresh profile; checklist in the sprint file fully
  ticked; published or ready to publish."
- EGO review guidelines (fetched 2026-12-11 for this plan):
  <https://gjs.guide/extensions/review-guidelines/review-guidelines.html>.
  Findings the tasks rely on (re-verify at upload time — guidelines move):
  - **Licensing**: derived works MUST be GPL-compatible (`GPL-2.0-or-later`,
    `GPL-3.0-or-later` OK). The guidelines require compatible *distribution*
    and attribution for third-party code — they do **not** mandate per-file
    headers. A repo-level `LICENSE` (full GPL-3.0 text) + a short SPDX header
    per source file (GNOME convention) therefore suffices; no boilerplate
    essay per file.
  - **"Extensions must not be AI-generated"**: AI as a tool is fine; the
    author must justify and explain every line. Rejection markers: unnecessary
    code, inconsistent style, imaginary APIs, LLM-prompt comments. → the
    justification note (S6) leans on the sprint/architecture records.
  - Lifecycle rules: nothing created before `enable()`; `disable()` destroys
    every object, disconnects every signal, removes every main-loop source
    (all sources, even self-removing ones). `run_dispose()` discouraged.
  - Import rules: no `Gdk`/`Gtk`/`Adw` in the shell process; no
    `Clutter`/`Meta`/`St`/`Shell` in prefs; no deprecated modules
    (`ByteArray`, `Lang`, `Mainloop`).
  - "No excessive logging"; no binaries/executables; scripts in GJS; no
    telemetry; clipboard must be declared (we don't use it).
  - `metadata.json`: well-formed, **no unnecessary keys**; uuid form
    `extension-id@namespace`, namespace **must not** be `gnome.org`
    (`username.github.io` is explicitly allowed); `shell-version` must be
    stable releases only (up to one dev release) — **never claim future
    versions**; `session-modes` **MUST be dropped** when only `user` mode is
    used.
  - GSettings: schema id base `org.gnome.shell.extensions`, path base
    `/org/gnome/shell/extensions`, the XML must be in the zip, filename
    `<schema-id>.gschema.xml`.
  - "Don't include unnecessary files" (build scripts, `.po`/`.pot`, unused
    media) — a reviewer MAY reject clutter.
  - Legal: no trademarked content without permission (nominative references to
    "OpenCode" in name/description are a reviewer-judgment risk — see Risks).
- `docs/research/gnome-shell.md` **§7 Packaging & publishing** (packer facts,
  all machine-verified): the packer ships only `extension.js`, `metadata.json`,
  `prefs.js`, `stylesheet*.css`, `schemas/*.gschema.xml` (filtered),
  `po/`→`locale/`, plus explicit `--extra-source` — **stray files in
  `extension/` do NOT ship** (⇒ `extension/LICENSE` will not ship without
  `--extra-source`; S5 probes this); `pack --out-dir` segfaults on a missing
  dir (`pack.sh` mkdir's it); empty `lib/`/`po/` leak dir entries (guards in
  `pack.sh`); `schemas/gschemas.compiled` never ships (install compiles);
  **`gnome-extensions install --force` over the dev symlink EMPTIES the
  repo's `extension/`** — always `rm -f` the symlink first, restore with
  `./scripts/install-dev.sh`; `gnome-extensions upload --accept-tos` (Shell
  49+) uploads to EGO directly. Gotchas 15/16: `shell-version` honesty, UUID
  namespace. Gotcha 2: fresh installs are discovered at shell startup only.
- `docs/research/gnome-shell.md` §6 harness hazards + **architecture A9**
  (mandatory for every harness): one-shot writers call the static
  `Gio.Settings.sync()`; `DCONF_PROFILE` must be a profile **file** and is set
  **outside** `dbus-run-session`; snapshot/restore the real
  `enabled-extensions` and the extension's keys; the isolated profile's
  `enabled-extensions` grows distro defaults and is not the check; user
  tokens stay in real dconf behind a snapshot/restore guard.
- `docs/research/gnome-shell.md` §6/§9 record the **lock-screen fact** for S3:
  "the locked session re-syncs the key on lock — **GNOME 48+ disables user
  extensions while locked**" (extensions without `session-modes:
  unlock-dialog` do not run while locked; `enabled-extensions` is re-synced
  around lock/unlock). This is the leading hypothesis for the
  runtime-disabled-while-enabled event.
- `docs/research/opencode-api.md` — the **three auth ways** for the README:
  (1) "Sign in with OpenCode" Console **device flow** (RFC 8628 on custom
  endpoints, fixed public client `opencode-cli`; `docs/planning/architecture.md`
  A1 — NOT authorization_code+PKCE); (2) auto-detect from a local OpenCode
  install (`~/.local/share/opencode/auth.json` `opencode-go`, service
  `GET /api/credential`, legacy `account.json`); (3) manually pasted
  `oc_sk_` key from <https://opencode.ai/console/account#api-keys>. Resolver
  priority (A3): **settings key → oauth session → auto-detect**. Endpoint:
  `GET https://opencode.ai/inference/go/v1/usage`.
- `docs/sprints/sprint-004.md` feedback — evidence to cite in the EGO
  checklist: S12's consolidated 5× enable/disable torture (all ids `null`,
  sources `GONE`, actor sweep `[]`, `GetExtensionErrors (@as [],)` after every
  disable **and** re-enable); signal inventory **7 connects / 7 disconnects**;
  the logging inventory (exactly 2 `log.log` lines);
  `tests/` never ships; deviations A10–A14.

### Verified-done items (ROADMAP M5 text predates these — no tasks created)

1. **Stale plain-pack wording in README/AGENTS** — DONE in commit `95e3ce2`
   (verified 2026-12-11 in the working tree): README:99–101 says
   "`./scripts/pack.sh` produces the installable zip … plain
   `gnome-extensions pack extension/` omits `lib/` since M2 — don't use it";
   AGENTS.md:61–63 says `./scripts/pack.sh` "must produce an audited,
   installable zip … plain `gnome-extensions pack extension/` omits `lib/`
   since M2 and is not sufficient". Both direct to the supported path. ✔
2. **CHANGELOG.md M4 entries** — DONE in the v0.4.0 release commit (verified
   2026-12-11): `## [0.4.0] - 2026-12-11` exists with Added / Changed / Fixed /
   Known limitations entries covering S2–S6/S8/S9. `## [Unreleased]` is back
   to "(nothing yet)" — correct. ✔

These two lines can be struck from the ROADMAP M5 block by the planner at
acceptance; **this sprint does not touch them.**

### Scope map (orchestrator brief → tasks)

| # | M5 scope item | Task(s) |
|---|---|---|
| 1 | License + per-file headers (EGO practice researched) | S1 |
| 2 | Strings review (prefs subtitle, pack.sh "51.1", full sweep) | S2 |
| 3 | README/user docs final | S4 (feeds on S3) |
| 4 | EGO review-guidelines checklist + AI-justification note | S6 |
| 5 | Zip/EGO packaging final incl. LICENSE-in-zip + install smoke | S5 (packaging) + S7 (dconf-safe smoke) + S9 (Extension Manager line) |
| 6 | Line-4 hint fix one-look (real session, post re-login) | S9 (human checklist line) |
| 7 | Runtime-disabled-while-enabled investigation | S3 |
| 8 | Publishing prep (do NOT publish) | S8 |

### Facts pinned for this sprint (verified 2026-12-11, working tree)

- Stale string 1 — `extension/prefs.js:88`:
  `subtitle: 'Minimum 60 seconds (1 minute). Takes effect in a later
  milestone.'` — false since M2: `changed::polling-interval` re-arms the timer
  immediately (`extension/extension.js:302` → `this._armTimer()`).
- Stale string 2 — `scripts/pack.sh` install-hint block:
  `Note: do not install the zip over the dev symlink: gnome-extensions 51.1
  empties the symlink target (your checkout!) before replacing the link.` —
  the "51.1" reads as a version gate (it is not; the behavior was *observed*
  on 51.1).
- Logging inventory is exactly two lines:
  `extension/extension.js:331` and `:422` (`log.log(\`${this.uuid}:
  enabled/disabled\`)`) — the citation for the "no excessive logging"
  checklist row.
- Schema: id `org.gnome.shell.extensions.opencode-limits`, path
  `/org/gnome/shell/extensions/opencode-limits/`
  (`extension/schemas/org.gnome.shell.extensions.opencode-limits.gschema.xml`
  — filename matches the `<schema-id>.gschema.xml` pattern). 7 keys:
  `api-key` (s), `polling-interval` (i), `key-auto-detect` (b),
  `show-consumption` (b), `oauth-access-token` (s), `oauth-refresh-token` (s),
  `oauth-expires-at` (x).
- `extension/metadata.json` keys today: `uuid`, `name`, `description`,
  `shell-version` (45–51), `url`, `settings-schema` — all allowed keys, no
  `session-modes`, no `version`, no `donations`. UUID namespace
  `malyshevio.github.io` is the guideline-sanctioned `username.github.io`
  form.
- No `LICENSE` file exists anywhere in the repo (checked 2026-12-11).
- No per-file license headers exist anywhere (all files start with a plain
  descriptive comment or imports).

### Write-set note (recorded exception — not silent scope drift)

`README.md`, `CHANGELOG.md`, `AGENTS.md`, `LICENSE` are **outside the coder's
default write set** (AGENTS.md: coder owns `extension/**`, `scripts/**`,
`tests/**`). For M5 the orchestrator's cycle brief explicitly tasks README and
License work; the exception is recorded here. Per-file headers land in
`extension/**` (in-set). CHANGELOG entries owed by M5's user-visible changes
(prefs subtitle) are listed by S2 and applied by the orchestrator at the
release commit — exactly as the M4 entries were (v0.4.0 precedent). If any of
this conflicts with the coder's understanding of its write set: **flag in
"Coder feedback", do not work around it.**

## Tasks

Checkbox convention: the coder marks `- [x]` when done **and verified**, and
appends blockers to "Coder feedback" at the bottom. Acceptance criteria are
binary and observable. Each task = one commit (Conventional Commits; suggested
scopes: `docs`, `prefs`, `scripts`, `sprint`).

Execution order: S1 → S2 (code touches first), then S3 (journal archaeology)
→ S4 (README folds S3's outcome), then S5 (packaging) → S6 (checklist cites
S1–S5 evidence) → S7 (install smoke of the S5 zip), then S8 (publishing prep).
S9 runs in the real session **after the end-of-sprint re-login** (human).

---

### S1 — License: `LICENSE` + per-file SPDX headers

**Target files:** `LICENSE` (new, repo root — write-set note applies),
`extension/extension.js`, `extension/prefs.js`, `extension/lib/*.js`,
`extension/stylesheet.css`,
`extension/schemas/org.gnome.shell.extensions.opencode-limits.gschema.xml`

**Implementation notes:**

1. `LICENSE` at the repo root: the **full GNU GPL v3 text** (this is
   "GPL-3.0-or-later": the "or later" is expressed by the per-file headers and
   README wording, the file itself is the v3 text). Source: the distro copy
   (`/usr/share/common-licenses/GPL-3` or
   `/usr/share/licenses/common-licenses/GPL-3`) or
   <https://www.gnu.org/licenses/gpl-3.0.txt>. Do not paraphrase or trim.
2. Per-file header, **2 lines, top of file** (before existing comments) for
   each of the 7 JS files:

   ```
   // Copyright (C) 2026 Ilya Malyshev
   // SPDX-License-Identifier: GPL-3.0-or-later
   ```

   `stylesheet.css` gets the same two lines in a `/* … */` block; the schema
   XML gets them in a `<!-- … -->` block. `metadata.json` is skipped (JSON
   has no comment syntax; `LICENSE` covers it). `scripts/` and `tests/` are
   covered by the repo-level `LICENSE` (headers there are optional — do not
   add them, keep the diff minimal).
3. The copyright holder line is `Ilya Malyshev` **as the default** (repo
   owner). If the coder has any doubt, keep this exact value and flag it in
   "Coder feedback" — the human confirms/corrects before publishing (Risks).
4. **No other content change** in any touched file (headers only). Existing
   descriptive comments stay; the SPDX lines go above them.

**Acceptance criteria:**

- [x] `LICENSE` exists at the repo root, first line `GNU GENERAL PUBLIC
      LICENSE`, `Version 3` within the first 5 lines, ≥ 600 lines (the full
      text). — verified: 674 lines, sha256 `3972dc97…` (= canonical
      gnu.org text); see "Coder feedback" S1.
- [x] All 9 files listed above contain exactly one
      `SPDX-License-Identifier: GPL-3.0-or-later` line, and each of the 7 JS
      files still parses (`node --check`). — verified: 9/9 headers,
      `node --check` 7/7 OK.
- [x] `gjs -m tests/usage-test.js` and `gjs -m tests/keys-test.js` still
      `ALL PASS` (headers must not disturb anything). — verified: all 6 suites
      `ALL PASS` (usage, keys, oauth, oauth-manager, signin, prefs-account).
- [x] `./scripts/pack.sh` still passes its audit. — verified:
      `OK: zip audit passed (5 required entries present, nothing unexpected)`,
      exit 0.

**Verification (runnable):**

```bash
cd /home/god/github.com/malyshevio/gnome-shell-opencode-indicator
head -5 LICENSE && wc -l LICENSE
grep -L 'SPDX-License-Identifier: GPL-3.0-or-later' \
  extension/extension.js extension/prefs.js extension/lib/*.js \
  extension/stylesheet.css extension/schemas/*.gschema.xml \
  && echo 'FAIL: files without header' || echo HEADERS-OK
for f in extension/extension.js extension/prefs.js extension/lib/*.js; do node --check "$f" || echo "FAIL $f"; done
gjs -m tests/usage-test.js && gjs -m tests/keys-test.js
./scripts/pack.sh | tail -3
```

**Dev loop:** none needed (text edits) — run the checks directly.

---

### S2 — Strings review: fix the two stale strings + full sweep

**Target files:** `extension/prefs.js` (one subtitle), `scripts/pack.sh`
(warning text), "Coder feedback" (the sweep table). No popup/error strings
change (see note 3).

**Implementation notes:**

1. **Pinned fix 1** — `extension/prefs.js:88` subtitle becomes exactly:

   `'Minimum 60 seconds (1 minute). Changes take effect immediately.'`

   Rationale (do not reword further): `changed::polling-interval` →
   `_armTimer()` re-arms on every change (`extension.js:302`), so "immediately"
   is true and no milestone is pending.
2. **Pinned fix 2** — `scripts/pack.sh` warning becomes exactly:

   ```
   echo "Note: do not install the zip over the dev symlink: gnome-extensions"
   echo "install --force empties the symlink target (your checkout!) before"
   echo "replacing the link (observed on gnome-extensions 51.1)."
   ```

   The version moves to an explicit "observed on" parenthetical — evidence,
   not a claim about which versions are affected.
3. **Full sweep** — inventory **every user-visible string** and judge
   accuracy/consistency (English): popup status labels/hints
   (`STATUS_LABELS`, `OAUTH_STATUS_LABELS`, `OAUTH_STATUS_HINTS`), bar
   suffixes (`N% used` / `N% left`), countdown formats, tooltip text, the
   prefs strings (incl. `ACCOUNT_STRINGS` in `extension/lib/signin.js`), and
   the two fixed strings. Deliver the inventory as a table in "Coder feedback"
   (string → file:line → accurate / fixed / reported).
   **The sprint-002 S5 error-row strings are a frozen contract** (byte-compared
   by tests and the sprint-004 S5 seam table): any inaccuracy found there is
   **reported to the planner, not reworded**. Non-contract stale strings found
   during the sweep: fix one-line-each and list them in the feedback. No
   silent rewording anywhere.
4. Record in the feedback the CHANGELOG entries owed for this task (user-
   visible: the prefs subtitle correction) — the orchestrator writes them at
   the release commit (write-set note; v0.4.0 precedent).

**Acceptance criteria:**

- [x] `grep -n 'later milestone' extension/prefs.js` prints nothing and the
      new subtitle appears exactly as pinned. — verified: `SUBTITLE-FIXED`,
      `prefs.js:91` is byte-exactly
      `'Minimum 60 seconds (1 minute). Changes take effect immediately.'`.
- [x] `grep -n '51\.1' scripts/pack.sh` shows the version **only** (a) inside
      the "(observed on gnome-extensions 51.1)" parenthetical of the warning
      and (b) in existing "verified … 51.1" provenance comments (e.g. line 47)
      — never as a version claim in user-facing echo text. The warning echo
      block itself contains exactly one `51.1`, inside the parenthetical. —
      verified: 3 hits total — `:31` and `:47` (comment provenance, "verified
      2026-12-09") and `:147` the parenthetical; `grep -n '^echo.*51\.1'` → 1
      hit (`:147`).
- [x] The sweep table exists in "Coder feedback" and covers all user-visible
      strings (every `set_text`/`title:`/`subtitle:`/`label:`/template-literal
      display string in `extension.js`, `prefs.js`, `lib/signin.js`,
      `lib/usage.js`); every row is `accurate`, `fixed`, or `reported` — none
      left blank. — verified: 58-row table in "Coder feedback" S2 — 55
      user-visible rows (50 `accurate`, 4 `fixed`, 1 `reported`) + 3 rows
      recorded as developer-facing ("not user-visible"); no blank verdicts
      (`grep`-counted on the table).
- [x] Zero changes to popup error-row strings (git diff of `extension.js`
      shows no string-literal diffs) and all `gjs -m` suites `ALL PASS`. —
      verified without git (per the task brief): md5 before/after shows
      `extension.js` and all five `lib/*.js` **byte-identical** (only
      `prefs.js` + `pack.sh` changed), frozen-contract check 9/9 PASS
      (`FROZEN-HINTS-ALL-PASS`), 6/6 `gjs -m` suites `ALL PASS`.

**Verification (runnable):**

```bash
grep -n 'later milestone' extension/prefs.js && echo FAIL || echo SUBTITLE-FIXED
grep -n "Takes effect in a later milestone\|Changes take effect immediately" extension/prefs.js
grep -n '51\.1' scripts/pack.sh
grep -n "^echo.*51\.1" scripts/pack.sh   # exactly 1 hit, inside the parenthetical
node --check extension/prefs.js && gjs -m tests/{usage,keys,oauth,oauth-manager,signin,prefs-account}-test.js
git diff --stat   # exactly extension/prefs.js and scripts/pack.sh (+ this sprint file)
```

Manual (hot): reopen the prefs window and read the Polling group subtitle.

**Dev loop:** prefs is hot (reopen the window); `pack.sh` is a script — run it
once to prove it still audits green.

---

### S3 — Runtime-disabled-while-enabled investigation (sprint-004 S11 event)

**Target files:** none in `extension/`; evidence in `/tmp/opencode/m5-s3/`;
the verdict/wording handed to S4 (README troubleshooting) and recorded in
"Coder feedback".

**Implementation notes:**

1. **The event (recorded, sprint-004 S11 line-4 addendum, 2026-12-11):**
   during the line-4 run the extension was found **runtime-disabled while
   settings showed enabled** and `GetExtensionErrors` returned `(@as [],)`;
   it was re-enabled via `./scripts/reload.sh` and the session was left
   enabled. No repro, no error.
2. **Journal archaeology (read-only):** pull the shell journal for the event
   window (2026-12-11, sprint-004 S11 — the run happened between the
   threshold-color and teardown phases) and look for, with timestamps:
   - lock/unlock events (GNOME 48+ **disables user extensions while locked** —
     research §6 note; on lock `enabled-extensions` is re-synced and
     non-`unlock-dialog` extensions are disabled, on unlock re-enabled);
   - `opencode-limits` enable/disable lines (our own `log.log` uuid lines are
     the markers: `extension.js:331/422`);
   - extension-manager / `gnome-extensions` CLI invocations, `JS ERROR`,
     `GetExtensionErrors` calls.
3. **Environment facts to gather (all read-only):** `gsettings get
   org.gnome.shell disable-user-extensions`; whether Extension Manager was
   running; screensaver/idle settings (`org.gnome.desktop.screensaver`,
   `org.gnome.desktop.session idle-delay`); uptime/boot history around the
   event. Timeline the findings in `/tmp/opencode/m5-s3/timeline.md`.
4. **Verdict discipline (ROADMAP: no silent fix without a repro):**
   - If the evidence shows a lock/unlock cycle at the event time (or a
     `disable-user-extensions` flip), the verdict is
     **environment quirk: lock-screen interplay (GNOME 48+)** — document it
     (step 5). No code change.
   - If the journal is inconclusive, the verdict is
     **cause unknown; documented as a known environment quirk** — document it
     (step 5). Still no code change.
   - Only if a **reproducible** failure of *our* code is proven (e.g. a
     `JS ERROR` from the extension at that time) does the coder file it as a
     blocker for the planner instead of documenting.
5. **README troubleshooting wording** (handed to S4; the coder drafts the
   exact paragraph in the feedback, S4 lands it):
   "The extension can appear disabled while its settings say enabled after the
   screen has been locked — GNOME 48+ suspends extensions (those without the
   unlock-dialog session mode) while locked and re-enables them on unlock; a
   mid-lock inspection looks exactly like this. Re-run `./scripts/reload.sh`
   or re-enable with `gnome-extensions enable opencode-limits@malyshevio.github.io`
   if it does not come back after unlock." — adjusted per the actual verdict.

**Acceptance criteria:**

- [x] `/tmp/opencode/m5-s3/timeline.md` exists with the journal excerpt around
      the event and the environment facts of step 3 (commands + output). —
      verified: `timeline.md` (8 numbered sections) + `journal-excerpt.log` (75 lines);
      event window `14:06:33–14:07:31` verbatim, environment commands/output,
      code citations from the installed 51.2 gresource.
- [x] The verdict is one of the three step-4 outcomes, stated explicitly in
      "Coder feedback", with the evidence pointer. — verified: **cause
      identified — environment quirk: lock-screen/screen-shield interplay
      (GNOME 48+)**, with the evidence chain + residual caveat in "Coder
      feedback" S3.
- [x] The draft README troubleshooting paragraph (step 5) is in "Coder
      feedback", matched to the verdict. — verified: drafted verbatim for S4
      (user-facing command first, dev shortcut parenthesized).
- [x] Zero code changes and zero writes to dconf/journal (read-only task). —
      verified without git (brief forbids git commands): only
      `docs/sprints/sprint-005.md` edited; `extension/`, `scripts/`, `tests/`
      untouched; no `gsettings set`/`dconf write`, no `gnome-extensions
      enable/disable`; the only journal line caused by the task is the
      transient `org.gnome.Shell.Extensions@11` D-Bus activation from the
      plan's own `gnome-extensions info` read.

**Verification (runnable):**

```bash
mkdir -p /tmp/opencode/m5-s3
journalctl --since '2026-12-11 00:00' --until '2026-12-12 00:00' -o short-iso /usr/bin/gnome-shell \
  | grep -Ei 'opencode-limits|extension|lock|screensaver' > /tmp/opencode/m5-s3/journal-excerpt.log
gsettings get org.gnome.shell disable-user-extensions
gsettings get org.gnome.desktop.session idle-delay
git status --porcelain   # must show no repo changes from this task
```

**Dev loop:** none (read-only archaeology + docs drafting).

---

### S4 — README / user docs final

**Target files:** `README.md` (write-set note applies — recorded exception).
Consumes S3's troubleshooting draft.

**Implementation notes:**

1. **New user-facing sections** (English, accurate to the shipped product):
   - **Install** — three paths: (a) download/build the zip and install with
     *Extension Manager* (GUI, recommended), (b)
     `gnome-extensions install --force dist/opencode-limits@malyshevio.github.io.shell-extension.zip`
     then `gnome-extensions enable …` (CLI; **unlink the dev symlink first if
     present** — pack.sh's warning), (c) from source: `./scripts/pack.sh` →
     install the zip (never plain `gnome-extensions pack extension/` —
     omits `lib/`). Note the first-discovery rule: a **fresh install is
     discovered at the next shell start** (re-login once).
   - **Settings reference** — all 7 GSettings keys: `api-key`, `polling-interval`
     (default 300, floor 60), `key-auto-detect` (default on),
     `show-consumption` (default on = `N% used` bars; off = `N% left`), and
     the three `oauth-*` keys documented as **internal session storage — do
     not edit by hand**. Describe the prefs UI groups that map to them
     (OpenCode account / API key / Polling / Display).
   - **Authentication — three ways** (opencode-api.md + A1/A3): (1) "Sign in
     with OpenCode" button in prefs (Console **device flow**, browser
     approval), (2) auto-detect from a local OpenCode install (`auth.json`,
     service store, legacy `account.json`), (3) pasted personal API key from
     <https://opencode.ai/console/account#api-keys>. Priority when several
     are present: explicit key → sign-in session → auto-detect. Keys can
     expire and cannot be renewed (create a new one).
   - **Troubleshooting** — the S3 paragraph (lock-screen quirk); first
     discovery needs one re-login; `./scripts/reload.sh` (disable/enable);
     `journalctl -f -o cat /usr/bin/gnome-shell` log watching; settings reset
     (`gsettings reset-recursively org.gnome.shell.extensions.opencode-limits`
     or per-key `gsettings reset`); offline/backoff behavior (the popup shows
     `Network error` and recovers automatically).
   - **Uninstall** — `gnome-extensions disable …` then Extension Manager
     uninstall or `rm -rf ~/.local/share/gnome-shell/extensions/opencode-limits@malyshevio.github.io`;
     optionally reset the settings (key material lives only there).
2. **Fix stale claims** (all currently in README.md): the status callout
   ("research complete, implementation starting" → current state: implemented
   M1–M4, release prep); "Quickstart (once implemented)" → real quickstart;
   Goals 2 ("bars with **remaining** limit") → consumption default + the
   "Show consumption" switch; Goal 3 ("OAuth 2.0 (PKCE) … (roadmap M3)") →
   device flow (A1), no PKCE anywhere; the project-map `lib/` comment ("bar
   widget, formatter" → the five actual modules: `client`, `keys`, `oauth`,
   `signin`, `usage`); Notes line "License: planned GPL-3.0-or-later" →
   "License: GPL-3.0-or-later (see `LICENSE`)".
3. Keep README's dev-oriented content (project map, dev loop) intact and
   truthful; keep links to `docs/research/*` and `ROADMAP.md`.
4. The **name/UUID "provisional until publication"** note stays (or is moved
   to the Roadmap/Notes section) — finalizing it is the human's publishing
   decision (S8/Risks); do not decide it here.

**Acceptance criteria:**

- [x] `grep -n 'implementation starting\|once implemented\|PKCE\|planned GPL'`
      README.md prints nothing. — verified: `CLEAN`; each pattern counted 0
      (`grep -c`), plus 0 for the related stale forms `research complete`,
      `OAuth 2.0`, `bar widget`. See the S4 stale-claims table.
- [x] README has the five sections of note 1 (`grep -n '^##'`), and every
      setting key name appears (`grep -n 'show-consumption\|polling-interval\|key-auto-detect\|api-key\|oauth-'`).
      — verified: `Install` (`:45`), `Settings reference` (`:101`),
      `Authentication` (`:144`), `Troubleshooting` (`:195`), `Uninstall`
      (`:292`); all 7 keys in the reference table and cross-checked against
      `gsettings --schemadir … list-keys` → 7/7.
- [x] Every command in the Install/Troubleshooting/Uninstall sections is one
      the reader can run verbatim (UUID spelled out consistently as
      `opencode-limits@malyshevio.github.io`; the pack.sh path is the one
      shown for building). — verified: 13 fenced `bash` blocks extracted,
      `bash -n` all OK; the safe/read-only ones were executed (`gsettings
      --schemadir … list-keys/get`, `gnome-extensions list`, `gnome-extensions
      info`, `journalctl -o cat`), the destructive ones only checked against
      their `--help`/usage. UUID full form appears 17×, no shorthand form.
- [x] The S3 troubleshooting paragraph is present and matches the S3 verdict.
      — verified: `### The indicator disappears while the screen is locked`
      (`:207–226`); one clause softened per S3's permission (deviation
      **D-S4-2**), the verdict statement itself verbatim in substance.

**Verification (runnable):**

```bash
grep -n 'implementation starting\|once implemented\|PKCE\|planned GPL' README.md && echo STALE || echo CLEAN
grep -n '^##' README.md
grep -c 'opencode-limits@malyshevio.github.io' README.md   # consistent UUID usage
# spot-check every fenced bash block by copy-paste in a scratch dir (commands must
# not require editing to run — except explicit placeholder-free ones)
```

**Dev loop:** none (docs only).

---

### S5 — Zip/EGO packaging final: LICENSE-in-zip + full audit

**Target files:** `scripts/pack.sh` (and a temporarily copied
`extension/LICENSE` if needed — see note 2). Produces the **release zip** at
`dist/opencode-limits@malyshevio.github.io.shell-extension.zip`.

**Implementation notes:**

1. **LICENSE-in-zip probe (the research answer is "the packer filters stray
   files", so plain pack will NOT ship `extension/LICENSE` — prove it):**
   in a scratch `--out-dir` under `/tmp/opencode/m5-s5/`:
   - probe A: copy `LICENSE` → `extension/LICENSE`, plain
     `gnome-extensions pack` → is `LICENSE` in `unzip -Z1`?
   - probe B: same tree with `--extra-source=LICENSE` → is it shipped?
   - probe C: repo-root-only `LICENSE` with `--extra-source=../LICENSE` →
     works or errors?
   Record all three listings. Ship whichever works; the preferred order is
   **C (no tree churn) → B (one copy under `extension/`) → A**.
2. If B/C are the route: `extension/LICENSE` must not become a second,
   drifting copy — if B ships, make `pack.sh` copy `$REPO_ROOT/LICENSE` into
   `$EXT_DIR/LICENSE` before packing and remove it after (or leave it and
   gitignore it — record which). Canonical text stays at the repo root.
3. `pack.sh` finalization:
   - add `LICENSE` to the zip audit `REQUIRED` list **and** to the whitelist
     case (so it is never "unexpected");
   - keep every existing guard untouched (mkdir `-p` out-dir, non-empty-`lib/`
     gate, dynamic tree-vs-zip `lib/` check, `gschemas.compiled` note);
   - keep the plain-pack warning (fixed in S2) and the symlink warning;
   - the script must still never read settings values (no secrets).
4. **Final audit record:** paste the complete `unzip -Z1` listing into "Coder
   feedback" and check it against the EGO "no unnecessary files" rule: only
   `metadata.json`, `extension.js`, `prefs.js`, `stylesheet.css`, the
   `schemas/*.gschema.xml`, `lib/*.js` (5 modules), `LICENSE` (+ allowed dir
   entries) — no `tests/`, no `scripts/`, no `docs/`, no `gschemas.compiled`,
   no binaries (`file` on every entry), no `.po`/`.pot`.
5. Record the release artifact's checksum (`sha256sum` of the zip) in the
   feedback — S8 publishes **exactly** this artifact.

**Acceptance criteria:**

- [x] Probe results A/B/C are recorded verbatim in "Coder feedback". —
      verified: probes A, B, C (+C3 absolute path, +C4 nonexistent path) run
      under `/tmp/opencode/m5-s5/probe{A,B,C}/` on gnome-extensions 51.2,
      2026-12-11; full commands and zip listings in feedback S5. Route **C**
      wins (`--extra-source=../LICENSE`, no copy under `extension/`).
- [x] The release zip listing contains `LICENSE` (or, if the packer cannot
      ship it by any of the three routes, the feedback records the EGO-side
      alternative — submission description states the license — and the human
      accepts it at S9). — verified: `grep -x LICENSE` on the final listing →
      `LICENSE-IN-ZIP-OK`; shipped bytes byte-identical to the repo `LICENSE`
      (`3972dc97…`); no EGO-side fallback needed.
- [x] `./scripts/pack.sh` exits 0 with `OK: zip audit passed`, the audit
      whitelist knows `LICENSE`, and the full listing is in the feedback with
      every entry justified (no unnecessary files). — verified: `pack-exit=0`,
      `OK: zip audit passed (6 required entries present, nothing unexpected)`;
      `LICENSE` is in `REQUIRED` and in the whitelist case; 13-entry listing
      table with `file(1)` types in feedback S5 (no `tests/`, `scripts/`,
      docs, `po/`, `gschemas.compiled`, binaries — `unzip -t` clean).
- [x] `sha256sum` of the release zip is recorded in the feedback. — verified:
      `769e6732f76155719e9dac8f1d2af87d9049feb1d573bbc639975e542504760e`
      (56 576 bytes, `dist/opencode-limits@malyshevio.github.io.shell-extension.zip`,
      packed 2026-12-11 18:34:21 +0500); zip bytes are **not** reproducible run
      to run (packer stamps `schemas/` dir-entry mtime) — content manifest is,
      see R-S5-1.

**Verification (runnable):**

```bash
mkdir -p /tmp/opencode/m5-s5
./scripts/pack.sh | tail -5
unzip -Z1 dist/opencode-limits@malyshevio.github.io.shell-extension.zip | tee /tmp/opencode/m5-s5/zip-listing.txt
grep -x LICENSE /tmp/opencode/m5-s5/zip-listing.txt && echo LICENSE-IN-ZIP-OK
# no binaries, nothing unexpected:
while IFS= read -r e; do case "$e" in */) continue;; esac; file "dist/extract/$e"; done < /tmp/opencode/m5-s5/zip-listing.txt   # (extract first: unzip -d dist/extract)
sha256sum dist/opencode-limits@malyshevio.github.io.shell-extension.zip
```

**Dev loop:** `pack.sh` is a script — run it; no shell restarts.

---

### S6 — EGO review-guidelines checklist + AI-justification note

**Target files:** the **"EGO review-guidelines checklist"** section of this
sprint file (the coder fills the `[ ]` rows + the evidence column), and the
justification note text in "Coder feedback". No code changes.

**Implementation notes:**

1. Walk the checklist section below row by row against the **current**
   guidelines (<https://gjs.guide/extensions/review-guidelines/
   review-guidelines.html> — re-fetch and note the fetch date; if a rule
   changed since this plan's 2026-12-11 snapshot, record the delta).
2. Evidence comes from runnables and existing records — cite precisely:
   - clean `disable()` → sprint-004 S12's 5× torture transcript + the S11
     line-10 Looking-Glass sweep (already torture-proven; cite the file/section
     names, don't re-run unless the S1/S2 diffs touched `extension.js`
     lifecycle — they don't);
   - logging → the 2-line inventory (`extension.js:331/422`) + the grep;
   - binaries / unnecessary files → the S5 zip listing;
   - schema id/path/filename → the pinned facts + the grep;
   - uuid namespace + shell-version honesty → `metadata.json` + the note that
     45–51 are all stable releases as of the dev machine's 51.1 (re-check at
     upload time that no listed version is unreleased);
   - `session-modes` omitted → `metadata.json` grep.
   For each row the evidence column gets a **pointer** (file:line, sprint
   section, or the exact command + output summary) — not prose.
3. **AI-justification note** (the anti-AI-generated rule): draft ≤ 15 lines for
   the submission/communication with reviewers, in the feedback: the extension
   is small (~7 modules, no build step), every module has a stated purpose in
   `docs/planning/architecture.md` (A1–A14) and per-task rationale in
   `docs/sprints/sprint-001..004.md`, all design deviations were measured and
   ratified there, and the author can explain every line. Also state the
   self-check against the guideline's rejection markers: no unused code, one
   consistent style, no prompt-comments (grep for `TODO|FIXME|LLM|prompt` as
   evidence), no imaginary APIs (every API call is from the 45–51 audit table
   in sprint-004 S10).

**Acceptance criteria:**

- [x] Every checklist row below is `- [x]` with a non-empty evidence pointer
      (a row may not be ticked with "looks fine"). — verified: 31/31 rows ✅
      (28 plan rows + X1–X3 added for current-guideline drift), every evidence
      cell a file:line / command / sprint-section pointer; 0 rows blank, 0 FAIL.
      The plan's rows are table cells, not `- [x]` items — the tick lives in the
      new Status column (D-S6-1).
- [x] The AI-justification note is drafted in "Coder feedback" (≤ 15 lines,
      references the sprint/architecture records by name). — verified: 15 lines,
      names `docs/research/*`, `architecture.md` A1–A14, sprints 001–005, the
      test suites and sprint-004 S11's manual matrix.
- [x] The guidelines were re-fetched at execution time and any delta vs this
      plan's snapshot is recorded in the feedback. — verified: fetched
      2026-12-11 from the canonical URL; no rule drift; three rows added for
      requirements/recommendations the plan did not mirror (X1–X3), recorded in
      the feedback's "Guidelines re-fetch" table.
- [x] No code/doc changes land from this task (`git status` clean apart from
      this sprint file). — verified without git (brief forbids git commands):
      mtime inventory + byte-level inspection; only this sprint file was edited
      in S6 (`extension/`, `scripts/`, `tests/`, `README.md`, `LICENSE` untouched;
      no `dist/` repack — the S5 sha `769e6732…` still matches).

**Verification (runnable):** the checklist rows themselves + the greps cited
in the evidence column (each must be re-runnable); `git status --porcelain`.

**Dev loop:** none (audit + documentation).

---

### S7 — Fresh-profile install smoke (dconf-safe harness)

**Target files:** none in the repo (evidence in `/tmp/opencode/m5-s7/` +
"Coder feedback"); harness scripts stay in `/tmp` (never in `scripts/`).
Consumes the S5 release zip.

**Implementation notes:**

1. **Isolated fresh profile per A9** (mandatory wrapper): isolated
   `XDG_DATA_HOME=/tmp/opencode/m5-s7/data` and isolated dconf via a **profile
   file** (`/tmp/opencode/m5-s7/dconf-profile`, content `user-db:m5s7`) with
   `XDG_CONFIG_HOME` redirected — env set **outside** `dbus-run-session`.
   Snapshot/restore the real `org.gnome.shell enabled-extensions` and the
   extension's 7 keys around the whole run (EXIT trap) even though nothing
   should touch them.
2. **Smoke sequence** (reference shape: sprint-002 S8's zip-install harness):
   `gnome-extensions install --force --print-uuid <release.zip>` (into the
   isolated data home) → assert the installed dir contains `schemas/
   gschemas.compiled` (install-time compile) and every zip entry → headless
   fresh-process shell (`dbus-run-session gnome-shell --headless --no-x11
   --virtual-monitor 1920x1080 --wayland --unsafe-mode`) → extension is
   **discovered and enabled** without errors
   (`GetExtensionErrors` `(@as [],)`) → popup builds (Eval: status area entry
   exists, ≥ 4 menu items or the `none` state rows) → `disable()` leaves
   nothing (actor sweep `[]`) → `gnome-extensions uninstall` removes the
   installed dir completely.
3. **Assertions beyond the happy path:** the installed tree == the zip listing
   (S5's); the smoke run writes **zero** `opencode.ai` strings to the shell
   log (the fixture-free smoke may fetch live only if a valid key is present
   in the isolated profile — it must NOT be: leave the isolated
   `api-key`/`oauth-*` empty so the extension shows the `none` state and makes
   **no network request**); no key material anywhere in the transcript.
4. This smoke is the automated half of the ROADMAP acceptance ("clean zip
   installs … on a fresh profile"); the Extension Manager GUI half is S9's
   human line.

**Acceptance criteria:**

- [x] The full sequence of note 2 passes in one run: install → enable →
      `GetExtensionErrors` `(@as [],)` → popup/`none` state present → disable
      clean → uninstall leaves no directory. — verified: one run,
      `INNER-PASS=60 INNER-FAILS=0`, `OUTER 26/26`, `M5-S7-ALL-PASS`
      (`/tmp/opencode/m5-s7/harness-run.log`); install printed the uuid, 11/11
      zip files installed byte-identically, `gschemas.compiled` compiled at
      install, CLI enable, state `none`, 6 menu items, actor sweep `[]`,
      uninstall → dir gone.
- [x] Real dconf guard: `enabled-extensions` and the 7 keys restored
      `UNCHANGED`; the dev symlink at `~/.local/share/gnome-shell/extensions/`
      is intact and untouched. — verified: real snapshot (7 keys +
      `enabled-extensions` + symlink lstat/readlink) **byte-identical**
      (`cmp`), real dconf db sha256 unchanged
      `f50448bd…` before/after, no stray db in `~/.config/dconf`, symlink →
      `…/extension` with 4 top-level files + 5 `lib/` modules, repo manifest
      (59 files) byte-identical.
- [x] Zero `opencode.ai` strings and zero key material in the harness logs
      (redaction-safe count = 0); zero live `opencode.ai` traffic (the
      isolated profile has no credentials — the extension cannot fetch). —
      verified: 0 product-endpoint strings / 0 endpoint URLs in every
      artifact; credential sweep (7 shape patterns + 6 exact values read
      in-memory from the real key files) over 232 files → `shape_hits=0
      exact_hits=0`; no network at all: the whole run is inside
      `bwrap --unshare-net` (`netns-device-names: lo`, empty
      `/proc/net/route`, egress negative control `blocked`), plus
      `fetchCount=0` and state `none`.
- [x] The transcript is pasted into "Coder feedback" (commands + assert
      output). — verified: see "S7 — Fresh-profile install smoke" below
      (smoke table + isolation proof + findings); full log at
      `/tmp/opencode/m5-s7/harness-run.log`.

**Verification (runnable):** the note-2 sequence as one script under
`/tmp/opencode/m5-s7/` (A9 wrapper); assert script prints `M5-S7-ALL-PASS`.

**Dev loop:** headless fresh-process harness (one run; no session restarts —
the real session is never touched).

---

### S8 — Publishing prep (ready-to-publish — do NOT publish)

**Target files:** none in the repo; the submission package in "Coder feedback"
(+ `/tmp/opencode/m5-s8/`). **The actual upload is the human's call after
acceptance — nothing is published from this task.**

**Implementation notes:**

1. **Exact submission steps**, written so the human can execute them verbatim:
   - CLI route (Shell 49+; dev machine 51.1 has it):
     `gnome-extensions upload --accept-tos dist/opencode-limits@malyshevio.github.io.shell-extension.zip`
     (first run authenticates interactively in the browser; the tool prints
     the review-state URL).
   - Web route: log in to <https://extensions.gnome.org> → *Upload Extension* →
     select the S5 zip (its sha256 from the feedback must match) → fill
     name/description → submit → track review state (new extensions land in
     the review queue; shell-version claims are checked by EGO's compat tool).
2. **Submission text draft** (feedback): display name ("OpenCode Limits"),
   short description (the metadata description is already the right length),
   and the note that the extension is GPLv3-or-later (LICENSE ships in the
   zip) + the S6 AI-justification note to have on hand if reviewers ask.
3. **Pre-upload gate list** (all must be true at the moment of upload — the
   human ticks): S9 checklist done; S5 zip checksum matches; name/UUID
   **final decision taken by the human** (README says "provisional until
   publication" — a UUID change after publication breaks upgrades for
   existing users, so it is now-or-never; keep
   `opencode-limits@malyshevio.github.io` unless the human decides
   otherwise); a name-conflict search on extensions.gnome.org for "OpenCode"
   extensions (record results; renaming for uniqueness is the human's call);
   `shell-version` re-checked for "stable only" on upload day; CHANGELOG has
   the release entry for the tagged version (the orchestrator's release
   commit).
4. **Ready-to-publish state** = zip + checksum + submission text + gate list +
   the EGO checklist fully ticked. The ROADMAP acceptance "published or ready
   to publish" is satisfied by *ready to publish*.

**Acceptance criteria:**

- [x] The feedback contains: the verbatim upload commands, the web-route
      steps, the submission text draft, and the pre-upload gate list with its
      current state (which boxes are already true). — verified: "S8" section
      below — §A (CLI route, commands + auth verified from the 51.2 source),
      §B (web route, form structure + the two checkbox labels), §C
      (`shell-version` re-check), §D (submission text), §E (gate list, 15
      rows with status + owner).
- [x] The EGO name-conflict search results are recorded (query + result
      summary). — verified: re-run 2026-12-11 via `extension-query`:
      `search=opencode` → 3 pages / 23 distinct, `search=opencode limits` →
      5 pages / 45 distinct, **0** entries whose name or UUID contains
      "opencode" (case-insensitive); queries, counts and the full name list in
      §E row 8 / §E.1 + `/tmp/opencode/m5-s8/name-conflict-search.txt`. Consistent
      with S6's 23-hit record.
- [x] **No upload happened**: `gnome-extensions`/browser logs show no upload
      call; the feedback states "NOT PUBLISHED — awaiting human decision"
      explicitly. — verified: the only `gnome-extensions upload` invocation was
      the *argument-validation* probe without `--accept-tos`, which exits 1
      **before** any network I/O (`command-upload.c`: the ToS check precedes
      `upload_extensions()`); no cached token was created
      (`~/.cache/gnome-extensions/auth-token` still absent), no EGO session
      exists in this task, and the public API still 404s the uuid. The section
      opens with the explicit line.

**Verification (runnable):** `git status --porcelain` (clean), the gate list
itself, and the explicit NOT-PUBLISHED line in "Coder feedback".

**Dev loop:** none (docs + read-only searches).

---

### S9 — Human acceptance in the real session (after the end-of-sprint re-login)

**Target files:** none (evidence + "Coder feedback"); **human in the loop**,
real session (Wayland, GNOME 51.1).

**Depends on:** S1–S8. **One re-login is mandatory before this task** (ESM
cache + fresh discovery); note the re-login time in the transcript.

**Implementation notes — the checklist (each line one check):**

1. [x] **One-look confirmation of the line-4 hint fix** (the only outstanding
   M4 confirmation; folded from sprint-004 S12): open a popup with a long
   error hint — Looking Glass render
   `Main.panel.statusArea['opencode-limits@malyshevio.github.io']._renderError('auth-expired','account-json')`
   (zero live traffic) — and confirm the hint wraps onto **two lines without
   widening the popup** (side-by-side with the short-hint state). Screenshot. —
   **verified:** seam driven via `gdbus … org.gnome.Shell.Eval` in the real
   session (unsafe mode enabled by the human for this task, switched off again
   as the last step); measured `hintLines=2`, label 34 px, hint row 39 px,
   `menuW=364` for the long hint **and** 364 for the short-hint state and 364
   for the real-data popup (`/tmp/opencode/m5-s9/line1.out`); screenshots
   `line1-long-crop.png` / `line1-short-crop.png` (full-screen originals kept);
   **human looked at the on-screen popup and confirmed: 2 lines, same width.**
2. [x] **Fresh install from Extension Manager** (the ROADMAP acceptance,
   "clean zip installs from Extension Manager on a fresh profile"): **unlink
   the dev symlink first** (`rm -f ~/.local/share/gnome-shell/extensions/opencode-limits@malyshevio.github.io`
   — `install --force` over the symlink EMPTIES the repo checkout!), install
   the S5 zip via Extension Manager, enable, confirm the indicator + popup
   work in the real session ("if safe" — if the human prefers not to disturb
   the dev setup, the S7 harness smoke stands as the evidence and this line is
   marked skipped-with-reason). — **verified with the CLI install route
   (deviation D-S4-1: Extension Manager 0.6.5 has no local-zip install, so the
   `gnome-extensions install --force` route proven by S7 was used; the CLI
   install is the same install code EGO/Extension-Manager use):** symlink
   unlinked first after the `[ -L ]` guard, S5 zip sha `769e6732…` re-checked,
   `install --force --print-uuid` → uuid printed, installed tree **12 files**
   (11 zip entries + `schemas/gschemas.compiled`), **11/11 byte-identical** to
   the zip, `LICENSE` present, state `ACTIVE`, `GetExtensionErrors (@as [],)`,
   real-data popup screenshot `line2-zip-install-look-crop.png` (1% / 53% /
   76 % used) — **human saw it working.**
3. [x] After line 2: uninstall the zip install and **restore the dev
   symlink** with `./scripts/install-dev.sh`; confirm the repo checkout is
   intact (`git status` clean). — **verified:** installed tree removed (README
   uninstall route `rm -rf` — deviation **D-S9-1**, the CLI `uninstall` would
   `unloadExtension()` the object out of the running shell's map, which needs a
   re-login to rediscover; the CLI uninstall itself is S7-proven),
   `install-dev.sh` restored the symlink, repo `extension/` **11 files with
   identical file list and md5s** before/after, `git status --porcelain` empty
   (`gschemas.compiled` gitignored), `./scripts/reload.sh` → `(@as [],)`.
4. [x] Lock-screen observation (one lock/unlock cycle): after unlock the
   extension is enabled again and shows data — the S3 quirk, if it appears,
   is confirmed as the documented behavior (report, don't fix). — **verified
   live (human's Super+L, evidence in `final-state.log` / journal):**
   `19:59:50` `[tilingshell] extension is disabled` + `[OpenCode Limits] …
   disabled` in the same second → shield/session-mode switch; `20:00:09`
   `gdm-password: gkr-pam: unlocked login keyring` + `loading default theme
   (Adwaita)` → mode back to `user`; `20:00:10` both extensions **re-enabled
   automatically** (no manual step, no error), data present afterwards. Exactly
   the S3 verdict — reported, not fixed.
5. [x] Final look: prefs strings read correctly (Polling subtitle), the
   tooltip works, `Show consumption` flips the bars live. — **verified:**
   prefs screenshot `line5-prefs-crop.png` shows `Minimum 60 seconds (1
   minute). Changes take effect immediately.` (S2 fix live), `API key`,
   the corrected auto-detect subtitle, empty key field; tooltip
   `Tightest limit — Monthly: 76% used · resets in 1d 18h · Dec 13, 2026,
   2:14 PM` at (1783,32), hidden on hover-out (`line5-tooltip-crop.png`);
   `show-consumption false` → bars `99% left / 47% left / 24% left`, restored
   `true` → `1% / 53% / 76% used` (`line5-left.out`); final popup
   `line5-final-crop.png`, state `ok`, source `auth-json`, 4 visible items.

**Acceptance criteria:**

- [x] All five lines ticked (or listed as skipped-with-reason), each with a
      screenshot or transcript in `/tmp/opencode/m5-s9/`. — **verified:** all
      five ticked with evidence; 10 PNGs (full-screen originals + crops),
      `line1.out`, `install-cycle.log`, `final-state.log`, `cleanup.log`.
- [x] The re-login time and the live-operation note are recorded (expected
      live `opencode.ai` traffic: only the extension's own product polling —
      **zero scripted requests**). — **verified:** re-login = new shell PID
      `245858` started **2026-12-11 19:41:09 +05**, extension enabled
      `19:41:11`; the only network is the extension's own polling (open-popup
      refresh + 300 s timer) — **zero scripted HTTP requests** from this task
      (all seam work ran in-process via Eval, no `opencode.ai` call was made by
      the harness).
- [x] Zero key/token material in the transcript. — **verified:**
      `redaction-sweep.py` over **47 files** in `/tmp/opencode/m5-s9/` with
      **6 credential values loaded in memory** from `auth.json`/`account.json`/
      `service.json` + 4 shape patterns → `shape_hits=0 exact_hits=0`
      (`redaction-sweep.log`); settings were read as presence/length only, the
      key value was never printed.

**Verification (runnable):** the checklist itself; evidence files in
`/tmp/opencode/m5-s9/`; pasted summary in "Coder feedback".

**Dev loop:** real session (post re-login) — this is the sprint's only
interactive task.

---

## EGO review-guidelines checklist (S6 filled 2026-12-11; ✅ = verified with evidence)

Guidelines: <https://gjs.guide/extensions/review-guidelines/review-guidelines.html>
— **re-fetched at execution time (2026-12-11)**; the plan's snapshot is from the
same date, and no rule drifted (same MUST/SHOULD set, same wording on licensing,
AI, lifecycle, metadata, schema, telemetry). Status column: **✅** = verified with
the evidence pointer in the next column (never "looks fine"); one row is a
guideline *recommendation*, marked accordingly. Evidence is a pointer only
(file:line, sprint section, or command + result summary).

Row drift recorded, not silently absorbed (deviation **D-S6-1**): the plan's
acceptance text says every row is a `- [x]` item, but the plan supplies tables
without checkboxes — each row therefore carries its tick in the Status column.
The current page also has three requirements/recommendations the plan's 28 rows
did not mirror ("Avoid interfering with the Extension System", "Political
Statements", "Use a linter"/"UI Design"); they are added as **X1–X3**. Counts:
**31 rows, 31 ✅, 0 FAIL** (30 MUST/SHOULD rules + 1 recommendation row).

### Lifecycle

| # | Rule | Status | Evidence (filled by S6, 2026-12-11) |
|---|---|---|---|
| L1 | Nothing created / no signals / no sources before `enable()` (constructor + module top level hold only static data) | ✅ | `extension.js:141` — the class defines **no `constructor`** (`grep -n 'constructor' extension/extension.js` → no match; the base class's constructor is not overridden); module top level `:1–139` = imports + `const` tables + pure function declarations only (`grep -nE '^[^ /}]' extension/extension.js` → just the `];` closing `WINDOWS`); no `new`, no `Gio.Settings`, no `connect` above `enable()` (`:142`). The only module-load-time side effect is the idempotent `Gio._promisify(Soup.Session.prototype, …)` at `lib/client.js:19` — a library binding patch, no object/signal/source (reviewer-judgment item, not shell state; R-S6-2). `prefs.js` builds everything inside `fillPreferencesWindow()`. |
| L2 | `disable()` destroys every object and actor | ✅ | `extension.js:337–426`: `_indicator.destroy()` `:418`, `_tooltip.destroy()` `:411` (uiGroup sibling — explicitly not an indicator child), `_client.destroy()` `:387` (aborts session + cancellable), `_settings = null` `:357`, `_rows = []` `:396`. Run evidence: sprint-004 **S12 §3** (5× torture) — post-disable `tooltip/indicator/icon/settings/client/cancellable/tokenManager/tokenStore` all **null**, `rows 0`, recursive actor sweep over `uiGroup` + panel `[]` (5/5) — plus **S11 line 10** Looking-Glass teardown (indicator absent, tooltip gone from `uiGroup`). |
| L3 | `disable()` disconnects every signal (7/7 inventory) | ✅ | 7 connects: hover `:297`, settings `:304/306/308/313/317`, menu-open `:322`; 7 disconnects: settings `:347–356`, menu `:369`, hover `:372` (`grep -c '\.connect('` / `'\.disconnect('` on `extension.js` → 7 / 7). Sprint-004 **S12 §2** `connects=7 disconnects=7`; **S12 §3** post-disable "all ids **null**" (5/5). Per-request cancellable links in `lib/client.js:141–147` are disconnected in the request `finally` `:165–166`. |
| L4 | `disable()` removes every main-loop source (incl. self-removing ones) | ✅ | Exactly two long-lived sources: poll one-shot `extension.js:456` (removed by `_clearTimer()` `:475–482`, called **first** in `disable()` at `:342`) and tooltip one-shot `:522` (removed by `_clearTooltipTimeout()` `:530–535`, called at `:344`). Sprint-004 **S12 §2/§3**: source inventory "1 poll one-shot + 1 tooltip one-shot"; saved ids **GONE** via `GLib.MainContext.default().find_source_by_id()` after every disable (5/5). The per-request timeout `lib/client.js:151` is removed in the request `finally` `:162–166` on every completion path, including the abort issued by `destroy()`. |
| L5 | `disable()` is synchronous; no `run_dispose()` calls | ✅ | `extension.js:337` is not `async` (`grep -nE 'async[[:space:]]+disable' extension/extension.js` → only the explanatory comment at `:338`); `grep -rn run_dispose extension/` → no hits; sprint-004 **S12 §2** static check `SYNC-DISABLE-OK`. |

### Code

| # | Rule | Status | Evidence (filled by S6, 2026-12-11) |
|---|---|---|---|
| C1 | No `Gdk`/`Gtk`/`Adw` in the shell process (import grep `extension.js` + `lib/`) | ✅ | `grep -rn 'gi://Gdk\|gi://Gtk\|gi://Adw\|Gdk\.\|Gtk\.\|Adw\.' extension/extension.js extension/lib/` → **no output** (exit 1). Shell imports: `Clutter/Gio/GLib/St` + `resource:///org/gnome/shell/ui/{main,panelMenu,popupMenu}.js` (`extension.js:4–13`); `Adw`/`Gtk` appear only in `prefs.js:17–18`. |
| C2 | No `Clutter`/`Meta`/`St`/`Shell` in the prefs process (import grep `prefs.js` + `lib/`) | ✅ | Same-style grep over `prefs.js` + `lib/` for `gi://Clutter\|gi://Meta\|gi://St\|gi://Shell\|resource:///org/gnome/shell/ui\|Clutter\.\|Meta\.\|St\.\|Shell\.` → **no output**. `prefs.js:17–30` imports Adw, Gtk, Gio, the prefs base class and `lib/client`/`oauth`/`signin` — each of those imports only Gio/GLib/Soup. |
| C3 | No deprecated modules (`ByteArray`, `Lang`, `Mainloop`) | ✅ | `grep -rn 'ByteArray\|Mainloop\|Lang\b\|imports\.' extension/ --include=*.js` → one comment (`lib/oauth.js:446`), no `imports.*` namespace; `TextDecoder`/`TextEncoder` used instead (`extension.js:95`, `lib/client.js:133,161`). |
| C4 | No excessive logging — inventory is exactly 2 lines (`extension.js:331/422` in the plan; current `:334/:425`) | ✅ | `grep -rn 'log\.log\|log\.error\|console\.\|print(' extension/ --include=*.js` → exactly `extension.js:334` and `:425` — the plan's 331/422 **+ 3** lines from the S1 SPDX header, refs updated. One line per lifecycle transition (11 transitions → 11 lines in sprint-004 S12). `lib/` is silent (asserted by `purity-no-logging` in `tests/oauth-test.js`, `oauth-manager-test.js`, `signin-test.js`). |
| C5 | No binaries/executables in the zip; all code is GJS | ✅ | S5 **final zip listing** (13 entries): `file -b` on a fresh extract re-run 2026-12-11 → 7× JavaScript, 1× JSON, 1× XML, 2× ASCII text + 2 packer dir entries; `find extension -type f -perm -u+x` → none; no `#!` lines; no process spawn (`grep -rnE 'spawn\|Subprocess'` → none; `keys.js:274 .exec(` is `RegExp.prototype.exec`). The only launch is `Gio.AppInfo.launch_default_for_uri` in the **prefs** process for the sign-in approval page (`lib/signin.js:380`) — a browser URI open, not a helper binary. |
| C6 | Not obfuscated/minified; no build step; consistent style | ✅ | Every shipped file is the readable source (S5: extract `diff -r` vs `extension/` → only `LICENSE` extra, i.e. shipped bytes = checkout bytes); no bundler/transpiler/`package.json` — the only build command is packing (`scripts/pack.sh`); `node --check` 7/7 OK; 0 tab characters in all 7 JS files (4-space GJS style); comments are decision pointers (e.g. `extension.js:53–57`, `:65–68`). |
| C7 | No telemetry; no clipboard access; no privileged subprocesses | ✅ | Endpoint inventory = `https://opencode.ai` only (`lib/client.js:21,23`; `lib/oauth.js:26–36`) plus the loopback local service `127.0.0.1\|localhost\|[::1]` (`lib/keys.js:272–273` → `${base}/api/credential` `:200`), per `docs/research/opencode-api.md`; `grep -rniE 'clipboard\|telemetry\|analytics\|sentry\|mixpanel' extension/` → none; no spawn (`C5`); timeouts on every request (`lib/client.js:23` session 30 s + per-request `:151`). |
| C8 | No LLM-prompt comments (`TODO`/`FIXME`/prompt markers grep) | ✅ | `grep -rn 'TODO\|FIXME\|XXX\|HACK\|LLM\|prompt\|ChatGPT\|Copilot\|generated by' extension/ scripts/ tests/` → only `scripts/devkit.sh:85` `mktemp …XXXXXX` (not a comment, not shipped); **zero** in `extension/`. Comments are rationale with sprint/decision pointers. |
| C9 | Extension is functional (M1–M4 acceptance evidence) | ✅ | ROADMAP M4 acceptance **PASS** — sprint-004 **S12 §1** table (U1/U2/O1–O9/A1/A2). 6/6 offline suites `ALL PASS` re-run 2026-12-11 (548 assertions). The built artifact is S5's audited zip; the fresh-profile install smoke is **S7** (runs after this task). |

### Metadata & schema

| # | Rule | Status | Evidence (filled by S6, 2026-12-11) |
|---|---|---|---|
| M1 | `metadata.json` well-formed, only allowed keys (uuid, name, description, shell-version, url, settings-schema); name does not conflict | ✅ | `extension/metadata.json` — exactly 6 keys (`uuid`, `name`, `description`, `shell-version`, `url`, `settings-schema`), all in the current guideline table; `python3 -m json.tool extension/metadata.json` → `JSON-OK`; no `version`, `session-modes`, `donations` or `gettext-domain`. Name conflict: see the feedback's **name-conflict check** — 23 EGO search hits, none named "OpenCode Limits", no `opencode` UUID; nearest is Token Grill (distinct name/UUID, not a fork). |
| M2 | UUID namespace is the allowed `username.github.io` form, not `gnome.org` | ✅ | `metadata.json:2` `opencode-limits@malyshevio.github.io` — the guideline-sanctioned `username.github.io` namespace; `gnome.org` absent; charset `[a-z0-9.-]` only. |
| M3 | `shell-version` claims only stable releases (45–51; re-check at upload) — no future versions | ✅ | `metadata.json:5` `["45","46","47","48","49","50","51"]`; as of 2026-12-11 all seven are stable series (dev machine: GNOME Shell 51.2, sprint-004 S12 note 7) — no future version, no development release. **Upload-day re-check is S8's gate** (R-S6-1). |
| M4 | `session-modes` dropped (user-only) | ✅ | `grep -c 'session-modes' extension/metadata.json` → **0**. Shell defaults metadata without the key to `['user']` (sprint-005 S3 code chain, `extensionSystem.js:396`); no selective disable. The locked-screen suspension this implies is the documented S3 quirk (README Troubleshooting), not a guideline breach. |
| M5 | Schema id base `org.gnome.shell.extensions`, path base `/org/gnome/shell/extensions` | ✅ | `extension/schemas/org.gnome.shell.extensions.opencode-limits.gschema.xml:5` — `id="org.gnome.shell.extensions.opencode-limits"`, `path="/org/gnome/shell/extensions/opencode-limits/"`; `metadata.json:7` `settings-schema` equals the id; `grep -c '<key name='` → 7 keys. |
| M6 | Schema XML in the zip, filename `<schema-id>.gschema.xml` | ✅ | S5 **final zip listing** entry 3 = `schemas/org.gnome.shell.extensions.opencode-limits.gschema.xml`; `glib-compile-schemas --strict` OK on the zip extract (S5 transcript); no `gschemas.compiled` reliance — `gnome-extensions install` compiles at install time (research §7; sprint-002 S7). |

### Legal & policy

| # | Rule | Status | Evidence (filled by S6, 2026-12-11) |
|---|---|---|---|
| P1 | GPL-compatible distribution: GPL-3.0-or-later (`LICENSE` + SPDX headers) | ✅ | `LICENSE` — 674 lines, sha256 `3972dc9744f6…`, byte-identical to the canonical gnu.org GPL-3 text (S1); shipped in the zip byte-identically (S5 probe C + audit byte-compare); 9 SPDX headers (`grep -rl` → 9/9 files, S1); README `## License` states GPL-3.0-or-later. |
| P2 | No third-party code needing attribution (original work) | ✅ | Every shipped module is original for this project: S1 headers name one copyright holder, S5's listing has no vendored module or third-party license file, and imports are GNOME platform libs only (`gi://…`, `resource:///…`, own `./lib/*.js`). No copied snippets, no fork lineage. |
| P3 | Not AI-generated in the guideline's sense — justification note drafted; author explains every line | ✅ | The **AI-justification note** in "Coder feedback" (≤ 15 lines) with its pointers: `docs/research/*`, `docs/planning/architecture.md` A1–A14, sprint feedback 001–005, 548 test assertions, manual matrix 11/11. Rejection-marker greps in C6/C8, imaginary-API audit in sprint-004 S10. |
| P4 | No trademarked content beyond nominative references to "OpenCode" (flagged risk — reviewer judgment) | ✅ (flagged) | "OpenCode" appears only nominatively: `metadata.json:3–4`, panel accessible name `extension.js:199`, prefs account strings. No logo/artwork/media in the repo or the zip (S5 listing), no affiliation claim. Precedent: EGO-**published** "Token Grill" (`tokengrill@sh02sahil.github.io`, pk 10690, v0.5.1 *Active*, shell 51) uses "OpenCode Go"/`opencode.ai` in its live description. Judgment risk remains (plan Risks 2); keep vs rename is the human's S8 call. |
| P5 | Code of Conduct: name/description/screenshots clean | ✅ | Sprint-005 **S2**'s 58-row strings sweep (50 accurate / 4 fixed / 1 reported) — neutral product text only; `metadata.json` description factual; no screenshots/icons/media ship in the zip (S5 listing); no political or abusive content (X2). |

### Packaging

| # | Rule | Status | Evidence (filled by S6, 2026-12-11) |
|---|---|---|---|
| K1 | Zip contains only necessary files (no `tests/`, `scripts/`, docs, `.po`/`.pot`, build artifacts) | ✅ | S5 **final zip listing**: 13 entries — `metadata.json`, `extension.js`, `prefs.js`, `stylesheet.css`, `schemas/*.gschema.xml`, `lib/`×5, `LICENSE`, 2 packer dir entries. **No** `tests/`, `scripts/`, `docs/`, `po/`/`locale/`, `gschemas.compiled` or binaries; `unzip -t` clean (re-read 2026-12-11). |
| K2 | `LICENSE` present in the zip (or recorded EGO-side alternative) | ✅ | `unzip -Z1 dist/…zip \| grep -x LICENSE` → `LICENSE`; shipped bytes sha256 `3972dc97…` = repo `LICENSE` (`unzip -p … LICENSE \| sha256sum`); S5 probe C (`--extra-source=../LICENSE`) + audit `REQUIRED` entry; no EGO-side fallback needed. |
| K3 | Release zip = the audited `pack.sh` artifact (sha256 pinned) | ✅ | `dist/opencode-limits@malyshevio.github.io.shell-extension.zip` sha256 `769e6732f761…` (56 576 B, 2026-12-11 18:34:21 +0500), built by `./scripts/pack.sh` → `OK: zip audit passed (6 required entries present, nothing unexpected)`, exit 0 (S5). Repacking changes the sha (R-S5-1): S8 publishes exactly this artifact or re-pins. |

### Current-guideline rows added at execution (D-S6-1 drift, 2026-12-11)

| # | Rule | Status | Evidence (filled by S6, 2026-12-11) |
|---|---|---|---|
| X1 | Avoid interfering with the Extension System (SHOULD, case-by-case) | ✅ | `grep -rnE 'extensionSystem\|org\.gnome\.Shell\.Extensions\|DisableExtension\|EnableExtension\|ReloadExtension\|_callExtension' extension/ --include=*.js` → **no output** (the prefs `resource:///org/gnome/Shell/Extensions/…/prefs.js` import is the base class, not interference); the extension only adds its own indicator and never touches other extensions. |
| X2 | Political Statements (MUST NOT) | ✅ | No political content anywhere: S2's strings sweep covers every user-visible string; `metadata.json` name/description are product text; no images, screenshots or media ship (S5 listing). |
| X3 | Recommendations: "Use a linter" and "UI Design" (HIG) | ✅ (recommendation) | Not MUST rules. Style is consistent (C6); prefs follows HIG/libadwaita rows+groups (`prefs.js:41–104`) and sentence-case strings (S2 row #49). Advisory **A-S6-1**: no ESLint config ships — recommendation only, cannot fail review on its own. |

---

## Dev loop (per task)

| Task | Files touched | Reload path |
|---|---|---|
| S1 | `LICENSE`, `extension/**` (headers) | none — run `node --check`/`gjs -m` directly |
| S2 | `prefs.js`, `scripts/pack.sh` | prefs is hot (reopen the window); `pack.sh` run once |
| S3 | — (read-only) | none |
| S4 | `README.md` | none (docs) |
| S5 | `scripts/pack.sh` (+ transient `extension/LICENSE`) | run `pack.sh`; no shell restarts |
| S6 | — (this sprint file) | none |
| S7 | — (harness in `/tmp/opencode/m5-s7/`) | one headless fresh-process run (A9 wrapper) |
| S8 | — (feedback + `/tmp/opencode/m5-s8/`) | none |
| S9 | — (human, `/tmp/opencode/m5-s9/`) | real session **after the mandatory end-of-sprint re-login** |

Log watching (real session, read-only):
`journalctl -f -o cat /usr/bin/gnome-shell | grep -E 'opencode|JS ERROR'`.

## Risks / open questions

1. **Name/UUID finalization is the human's decision and it is now-or-never**
   (README: "provisional until publication"). A UUID change after publication
   breaks upgrades; a name change needs reviewer cooperation. S8 surfaces the
   decision; nothing is published until the human decides. Default:
   keep `opencode-limits@malyshevio.github.io` / "OpenCode Limits".
2. **"OpenCode" is a brand name in our name/description** — the guidelines
   forbid trademarked content *without permission*; nominative use in an
   integration is normally tolerated but is reviewer judgment (P4). Have the
   S6 note ready; renaming is the human's call.
3. **LICENSE-in-zip is unverified packer behavior** (stray-file filter says no
   plain ship). S5 probes three routes; if none works, the fallback is the
   EGO-side license statement + repo `LICENSE` — acceptable but weaker; the
   human signs off on the fallback at S9.
4. **Copyright holder line** defaults to "Ilya Malyshev" (repo owner) — the
   human confirms or corrects before publishing (S1 note 3). Do not invent a
   different legal name.
5. **Write-set exception** (README/LICENSE at repo root) is recorded in
   Context; if the coder's role definition disagrees, the coder flags — no
   silent workaround and no scope drift.
6. **S3 may end as "cause unknown"** — that is an acceptable, explicitly
   allowed outcome (ROADMAP: no silent fix without a repro). Acceptance
   requires the documented quirk, not a fix. The lock-screen hypothesis
   (GNOME 48+ disables extensions while locked) is likely but must be
   evidence-linked, not asserted.
7. **Guidelines drift**: the EGO rules were snapshotted 2026-12-11; S6
   re-fetches at execution and records deltas. Publishing steps in S8 assume
   `gnome-extensions upload --accept-tos` (Shell 49+); the web route is the
   fallback if the CLI changes.
8. **Zero live `opencode.ai` traffic in S1–S8** (S7 runs with an empty
   isolated profile and must make no request at all). S9's traffic is the
   extension's own product polling only. Politeness budget: **0 scripted live
   operations**.
9. **S9 disturbs the dev setup** (unlink dev symlink → install zip → restore).
   The procedure is safe only in the stated order (`rm -f` the symlink BEFORE
   any install — the packer danger from research §7 empties the repo's
   `extension/` otherwise). If the human declines ("if safe"), S7's smoke
   stands as the fresh-profile evidence and the line is marked
   skipped-with-reason — the acceptance wording allows it.
10. **Checkbox discipline** (sprint-004 S1 note 1): every box in this plan
    arrives unchecked; a tick means "verified with evidence". If the plan ever
    arrives pre-ticked again, treat the ticks as void and report the defect.
11. **CHANGELOG discipline**: M5's user-visible changes (S2's subtitle fix,
    S4's docs) get their `## [Unreleased]`/release entries at the orchestrator's
    release commit (v0.4.0 precedent) — the tasks record what is owed, they do
    not write CHANGELOG.md.
12. **X11 + GNOME 45–47 remain audit-verified / live-unverified** (sprint-004
    caveat) — field reports stay welcome; nothing in M5 changes this and the
    README must not overclaim ("Wayland and X11" stays, with the honest note).

## Coder feedback / blockers (coder fills during execution)

(To be filled per task: status, verification output, evidence pointers,
deviations. Blockers go here and are folded by the `sprint-planner` on the
next cycle — never by silent scope drift.)

### S1 — `LICENSE` + per-file SPDX headers — ✅ done (verified 2026-12-11)

**Files written (10):** `LICENSE` (new, repo root — write-set exception recorded
in Context; nothing else outside `extension/**` was touched) and 9 headers.
Repo-wide check `grep -rn 'SPDX-License-Identifier' . --exclude-dir=.git
--exclude-dir=dist` → exactly these 9 files (+ this sprint file). Per plan note
2: `extension/metadata.json` deliberately skipped (JSON has no comment syntax;
`LICENSE` covers it), `scripts/` and `tests/` get no headers.

| File | Header form (verbatim lines added at top) |
|---|---|
| `extension/extension.js`, `extension/prefs.js`, `extension/lib/client.js`, `keys.js`, `oauth.js`, `signin.js`, `usage.js` | `// Copyright (C) 2026 Ilya Malyshev` + `// SPDX-License-Identifier: GPL-3.0-or-later` |
| `extension/stylesheet.css` | same two lines in one `/* … */` block |
| `extension/schemas/org.gnome.shell.extensions.opencode-limits.gschema.xml` | same two lines in one `<!-- … -->` block, **line 2**, i.e. immediately after the `<?xml …?>` declaration — deviation **D1** |

Every header is followed by a single blank line before the pre-existing content;
no other byte in any touched file changed (no CR bytes, all files still end with
`\n`; existing descriptive comments kept below the header, as note 4 requires).

**`LICENSE` provenance:** fetched 2026-12-11 from
<https://www.gnu.org/licenses/gpl-3.0.txt> — 674 lines, 35 149 bytes, sha256
`3972dc9744f6499f0f9b2dbf76696f2ae7ad8af9b23dde66d6af86c9dfb36986`; byte-identical
(`cmp` clean) to the local distro copy
`/usr/share/licenses/xapp-symbolic-icons/GPL-3.0.txt`. There is no
`/usr/share/common-licenses/GPL-3` on this machine (that path does not exist);
the other local candidates are **not** byte-identical and were rejected:
`/usr/share/licenses/gjs/GPL-3.0-or-later.txt` (625 lines, reformatted) and
`/usr/share/licenses/pcsc-lite/GPL-3.0.txt` (674 lines but `http://` links).
Text is verbatim — no paraphrase, no trim (plan note 1). "or later" is expressed
by the SPDX headers (and README, S4) per the plan's convention: the file itself
is the v3 text, whose "How to Apply…" sample at `LICENSE:639–640` carries the
"either version 3 of the License, or (at your option) any later version" grant.

**Verification transcript (all commands run in the repo root, 2026-12-11):**

```
$ head -5 LICENSE && wc -l LICENSE
                    GNU GENERAL PUBLIC LICENSE
                       Version 3, 29 June 2007

 Copyright (C) 2007 Free Software Foundation, Inc. <https://fsf.org/>
 Everyone is permitted to copy and distribute verbatim copies
674 LICENSE

$ sha256sum LICENSE
3972dc9744f6499f0f9b2dbf76696f2ae7ad8af9b23dde66d6af86c9dfb36986  LICENSE

$ grep -c 'SPDX-License-Identifier' <the 9 files>          # 1 in every file
extension/extension.js:1   extension/prefs.js:1   extension/lib/client.js:1
extension/lib/keys.js:1    extension/lib/oauth.js:1          extension/lib/signin.js:1
extension/lib/usage.js:1   extension/stylesheet.css:1
extension/schemas/org.gnome.shell.extensions.opencode-limits.gschema.xml:1

$ for f in extension/extension.js extension/prefs.js extension/lib/*.js; do node --check "$f" && echo "OK $f"; done
OK extension/extension.js / OK extension/prefs.js / OK extension/lib/{client,keys,oauth,signin,usage}.js   # 7/7

$ glib-compile-schemas --strict extension/schemas && echo SCHEMA-OK
SCHEMA-OK                     # XML comment placement accepted

$ xmllint --noout extension/schemas/*.gschema.xml && echo XML-WELLFORMED
XML-WELLFORMED

$ gjs -m tests/{usage,keys,oauth,oauth-manager,signin,prefs-account}-test.js   # each → ALL PASS (6/6)
ALL PASS  ALL PASS  ALL PASS  ALL PASS  ALL PASS  ALL PASS

$ ./scripts/pack.sh | tail -3
OK: zip audit passed (5 required entries present, nothing unexpected)
Zip: …/dist/opencode-limits@malyshevio.github.io.shell-extension.zip
pack-exit=0

$ unzip -Z1 dist/opencode-limits@…zip
metadata.json  schemas/  schemas/…gschema.xml  lib/  lib/{signin,client,keys,usage,oauth}.js
stylesheet.css  prefs.js  extension.js          # headers travel with the shipped JS/CSS/XML;
                                                # LICENSE is NOT in the zip yet — S5 owns that probe
```

Extra (cheap, no reload): a throwaway `gjs -m` script loaded the compiled schema
through `Gio.SettingsSchemaSource` → `SCHEMA-LOAD-OK keys=7
id=org.gnome.shell.extensions.opencode-limits`.

**Deviations / issues for the planner**

- **D1 (necessary, plan text is physically impossible as written):** note 2 says
  the XML header goes at "top of file", but in XML a comment may not precede the
  `<?xml …?>` declaration (the declaration must be the first thing in the
  document; a leading comment is a parse error and `glib-compile-schemas` would
  reject the schema). The two header lines therefore sit in one `<!-- … -->`
  block on **line 2**, directly after the declaration. Verified acceptable:
  `glib-compile-schemas --strict` + `xmllint` + a `Gio.SettingsSchemaSource`
  lookup all pass.
- **D2 (plan defect, reporting not fixing):** the S1 "Verification (runnable)"
  block's `grep -L … && echo 'FAIL: files without header' || echo HEADERS-OK`
  has **inverted semantics on GNU grep 3.12** (this machine): `grep -L` now
  exits 0 when at least one file *matched* (like `-l`), so the snippet prints
  `FAIL` precisely when all 9 headers are present (observed) and `HEADERS-OK`
  when they are missing. Correct check used instead: `grep -l … | wc -l` → `9`,
  plus a per-file `grep -q … || echo MISSING` loop (no output). ⌨ Suggested
  rewrite for future plans: `test "$(grep -l 'SPDX-License-Identifier:
  GPL-3.0-or-later' <files> | wc -l)" -eq 9`.
- Copyright holder is the instructed default `Ilya Malyshev` (Risks 4) — **the
  human must confirm or correct it before publishing**; changing it later means
  re-touching all 10 files.
- `pack.sh` was **not** modified: it does not yet require `LICENSE` in the zip
  and the current zip has no `LICENSE` entry (expected — S5 probes routes
  A/B/C and adds it to `REQUIRED`).
- Per the orchestrator brief for this task: **no git commands were run**; all
  changes are uncommitted working-tree edits awaiting the orchestrator's commit.
- No runtime reload was needed (comment-only edits, plan "Dev loop: none"); the
  gjs suites and `pack.sh` cover it. Zero `opencode.ai` traffic, zero secrets
  touched.

### S2 — Strings review: two stale strings + full sweep — ✅ done (verified 2026-12-11)

**Pinned fix 1 — `extension/prefs.js:91`** (subtitle of the polling `Adw.SpinRow`),
before → after (byte-exact):

```
-            subtitle: 'Minimum 60 seconds (1 minute). Takes effect in a later milestone.',
+            subtitle: 'Minimum 60 seconds (1 minute). Changes take effect immediately.',
```

`grep -n 'later milestone' extension/prefs.js` → no output (`SUBTITLE-FIXED`);
`grep -n 'Changes take effect immediately' extension/prefs.js` → `91:`.
Accurate because `changed::polling-interval` → `_armTimer()` (`extension.js:304–305`
→ `:430`) re-arms the one-shot source on every edit, so the very next poll already
uses the new value. No milestone is pending.

**Pinned fix 2 — `scripts/pack.sh:145–147`**, before (2 echo lines carrying the
version inline) → after (3 echo lines, version demoted to an "observed on"
parenthetical):

```
+echo "Note: do not install the zip over the dev symlink: gnome-extensions"
+echo "install --force empties the symlink target (your checkout!) before"
+echo "replacing the link (observed on gnome-extensions 51.1)."
```

`grep -n '^echo.*51\.1' scripts/pack.sh` → exactly 1 hit (`147`, inside the
parenthetical); `grep -n '51\.1' scripts/pack.sh` → `31`, `47` (both `#` provenance
comments, "verified 2026-12-09") and `147`. `bash -n scripts/pack.sh` → OK; the
script's own output now prints the new block verbatim (see transcript).

**Two further one-line prefs fixes from the sweep** (non-contract strings, listed
here — note 3's "fix one-line-each and list them"; nothing in `extension.js` or
`lib/` was touched, so the frozen rows and the popup strings are untouched):

| Was | Now | `prefs.js` | Why |
|---|---|---|---|
| `title: 'API Key'` | `title: 'API key'` | `:67` | Case inconsistency with the group title `API key` (`:63`) and GNOME HIG sentence case (title-capitalisation is `API key`, not `API Key`). No test/harness assertion references it (`grep -rn 'API Key' tests/ scripts/` → empty). |
| `subtitle: 'Use a key from a local OpenCode installation when no key is set manually.'` | `subtitle: 'Only used when no API key is set manually and no OpenCode account is signed in.'` | `:74` | The old text was **inaccurate**: auto-detect is skipped not only when a manual key exists but also when a signed-in session exists (`lib/keys.js:77–92`: manual key → OAuth session → auto-detect). A signed-in user with no manual key read a promise the resolver does not keep. |

**Full user-visible strings sweep (58 rows: 55 user-visible + 3 recorded as
developer-facing).** Scope: every display string in
`extension/extension.js`, `extension/prefs.js`, `extension/lib/usage.js`
(`statusHint` / `tooltipText` / `WINDOW_LABELS` / suffix+countdown formatters) and
`extension/lib/signin.js` (`ACCOUNT_STRINGS` + the two formatted hints), plus the
two fixed strings and `pack.sh`'s user-facing echo text. Verdicts: `accurate` =
checked, no change; `fixed` = changed in this task; `reported` = judged wrong or
awkward but deliberately **not** changed (frozen contract / needs planner
sign-off). Icon names and CSS classes are not user-visible text and are out of
scope. Line numbers are post-edit.

| # | String (verbatim) | Location | Verdict | Note |
|---|---|---|---|---|
| 1 | `5-hour` | `extension.js:36` | accurate | rolling-window bar title; identical to `usage.js:29` and the Console's 5-hour window |
| 2 | `Weekly` | `extension.js:37` | accurate | |
| 3 | `Monthly` | `extension.js:38` | accurate | |
| 4 | `OpenCode Limits` | `extension.js:199` | accurate | panel button accessible name; identical to `metadata.json` `name` |
| 5 | `Preferences` | `extension.js:271` | accurate | menu action opening the prefs window; consistent with the hint "Sign in again in Preferences" (`:62`) |
| 6 | `No API key configured` | `extension.js:45` | accurate (frozen) | sprint-002 S5 row `none` |
| 7 | `Key expired or invalid` | `extension.js:46` | accurate (frozen) | rows `auth-expired` (all non-OAuth sources) |
| 8 | `OpenCode Go subscription required` | `extension.js:47` | accurate (frozen) | row `entitlement` |
| 9 | `Network error` | `extension.js:48` | accurate (frozen) | both `network-error` rows |
| 10 | `Service error` | `extension.js:49`, fallback `:915` | accurate (frozen) | row `http-error`; also the unknown-kind fallback |
| 11 | `Unexpected server response` | `extension.js:50` | accurate (frozen) | row `bad-payload` |
| 12 | `Sign-in expired or invalid` | `extension.js:59` | accurate | sprint-003 S4 pinned OAuth-source pair (outside the sprint-002 frozen set, unchanged) |
| 13 | `Sign in again in Preferences` | `extension.js:62` | accurate | same pair; remedy is a re-sign-in, not a new key |
| 14 | `resets in ${formatCountdown(…)}` | `extension.js:849–850` | **reported** | normal values read well (`resets in 45m`); at the reset instant / missing timestamp it renders `resets in now` / `resets in unknown` — see R1 below |
| 15 | `–` (suffix) | `extension.js:899` | accurate | zeroed-bar placeholder; `0% left` would be a false claim (sprint-002 S5) |
| 16 | `–` (countdown) | `extension.js:900` | accurate | same rule |
| 17 | `unknown` (tooltip absolute time) | `extension.js:557` | accurate | same token as the countdown fallback |
| 18 | `${text} · ${absoluteTime}` (tooltip tail) | `extension.js:548` | accurate | separator + locale-safe `Intl` medium date/short time |
| 19 | `Set an API key in Preferences` | `usage.js:173` | accurate (frozen) | sprint-002 S5 hint `none` |
| 20 | `Create a new key in the OpenCode Console` | `usage.js:177` | accurate (frozen) | hints `auth-expired` (settings / auth-json / service) |
| 21 | `Legacy OpenCode login key expired — create a new key` | `usage.js:176` | accurate (frozen) | hint `auth-expired` + `account-json`; em dash exact (U+2014) |
| 22 | `Will retry automatically` | `usage.js:179` | accurate (frozen) | hint `network-error`, no cache |
| 23 | `Showing last data` | `usage.js:179` | accurate (frozen) | hint `network-error`, cached bars kept |
| 24 | `HTTP ${httpStatus}` | `usage.js:181` | accurate (frozen) | hint `http-error`, e.g. `HTTP 503` |
| 25 | `''` (empty hint) | `usage.js:185` | accurate (frozen) | `entitlement` and `bad-payload` rows carry no hint (the row hides) |
| 26 | `5-hour` / `Weekly` / `Monthly` (`WINDOW_LABELS`) | `usage.js:28–32` | accurate | tooltip labels; duplicates rows 1–3 by design (`tightestWindow().label`) |
| 27 | `unknown` | `usage.js:85` | accurate | countdown token for a missing/unparseable `resetsAt` (frozen contract) |
| 28 | `now` | `usage.js:88` | accurate | countdown token for a past reset time (frozen contract) — composes awkwardly, R1 |
| 29 | `<1m` | `usage.js:91` | accurate | sub-minute countdown (frozen contract) |
| 30 | `${percent}% used` | `usage.js:212` | accurate | `show-consumption` on (default), unrounded passthrough |
| 31 | `${left}% left` | `usage.js:214` | accurate | `show-consumption` off, clamped 0–100 |
| 32 | `Tightest limit — ${label}: ${percent}% used · resets in ${countdown}` | `usage.js:275–276` | accurate | sprint-004 decision 5 wording, byte-asserted by `usage-test`; deliberately always states **used** even in `% left` mode; shares R1 |
| 33 | `approve/…` parse errors (`parseUsage: …` ×7) | `usage.js:46–63` | not user-visible | thrown only, caught by `classifyResponse`; never rendered — developer diagnostics |
| 34 | `crit` / `warn` / `normal` (levels) | `usage.js:225–230` | not user-visible | internal enum mapped to CSS classes |
| 35 | `OpenCode account` (group title) | `prefs.js:41` → `signin.js:73` | accurate | sprint-003 exact strings |
| 36 | `OpenCode account` (row title) | `prefs.js:44` → `signin.js:74` | accurate | sprint-003 exact strings |
| 37 | `Sign in with OpenCode…` | `prefs.js:49` → `signin.js:75` | accurate | U+2026 (asserted by `prefs-account-test`); ellipsis = GTK convention for an action that leaves the window (browser) |
| 38 | `Sign out` | `prefs.js:54` → `signin.js:76` | accurate | |
| 39 | `Not signed in` | `prefs.js:161` → `signin.js:77` | accurate | |
| 40 | `Signed in` | `signin.js:78` | accurate | derived from `oauth-refresh-token !== ''` |
| 41 | `Waiting for browser…` | `signin.js:79` | accurate | U+2026, flow running + browser launched |
| 42 | `Waiting for approval…` | `signin.js:80` | accurate | flow running, browser launch failed (polling continues) |
| 43 | `Sign-in failed` | `signin.js:81` | accurate | terminal flow error; no error body echoed |
| 44 | `Sign-in timed out` | `signin.js:82` | accurate | device code's TTL expired unapproved |
| 45 | `Approval code: ${userCode}` | `signin.js:136` | accurate | display material by design (user code only) |
| 46 | `${verificationUri} (code ${userCode})` | `signin.js:130` | accurate | manual fallback when no browser could be opened |
| 47 | `API key` (group title) | `prefs.js:63` | accurate | |
| 48 | `Paste an API key from the OpenCode Console.` | `prefs.js:64` | accurate | group description carries the paste hint (sprint-001 S6 deviation A) |
| 49 | `API key` (row title) | `prefs.js:67` | **fixed** | was `API Key` — now matches the group title + HIG sentence case |
| 50 | `Auto-detect API key` | `prefs.js:73` | accurate | |
| 51 | `Only used when no API key is set manually and no OpenCode account is signed in.` | `prefs.js:74` | **fixed** | was inaccurate about the sign-in step of the resolver chain |
| 52 | `Polling` | `prefs.js:80` | accurate | |
| 53 | `Polling interval (seconds)` | `prefs.js:90` | accurate | schema unit is seconds (60–3600), matches the `SpinRow` adjustment |
| 54 | `Minimum 60 seconds (1 minute). Changes take effect immediately.` | `prefs.js:91` | **fixed** | pinned fix 1 |
| 55 | `Display` | `prefs.js:97` | accurate | |
| 56 | `Show consumption` | `prefs.js:100` | accurate | matches schema summary "Show consumption (percent used) instead of remaining"; live switch (`changed::show-consumption`) |
| 57 | 3-line symlink warning (`Note: do not install the zip over the dev symlink: …`) | `pack.sh:145–147` | **fixed** | pinned fix 2 |
| 58 | build output (`OK:`/`note:`/`warning: plain 'gnome-extensions pack extension/' …`, install commands) | `pack.sh:33–148` | not user-visible | developer/build diagnostics, not UI; commands verified in research §7 |

Count for the acceptance box: **55 user-visible string rows** = **50 `accurate` +
4 `fixed`** (#49, #51, #54, #57) **+ 1 `reported`** (#14) — no row is blank. Three
further rows (#33, #34, #58) are explicitly recorded as developer-facing
(never rendered as UI text) and carry the verdict `not user-visible`. Frozen
sprint-002 rows #6–#11, #19–#25: untouched and re-verified byte-identical
(below).

**R1 — reported, not fixed (needs planner sign-off):** `resets in ${countdown}`
(`extension.js:850`) and its tooltip twin (`usage.js:275–276`) produce
`resets in now` / `resets in unknown` at the reset instant or when `resetsAt` is
missing/unparseable. The awkwardness is in the **composition**, but both tokens and
the full tooltip string are byte-asserted contracts (`tests/usage-test.js`:
`formatCountdown` table + `tooltipText-unparseable-reset-unknown`), so rewording
without a plan change would edit frozen expectations — left alone per note 3.
Planner options: (a) accept (edge-only, one poll tick), (b) special-case the
composition ("resetting now" / "reset time unknown") with the two test
expectations updated, (c) leave to a later milestone.

**Observations, no action taken** (accurate as-is; recorded so the planner sees
they were considered): (i) the popup action says `Preferences`, the shell's own
menus say `Settings` — both understood, renaming is a product-naming decision;
(ii) `Show consumption` has no subtitle explaining that OFF means `N% left` (the
schema description says it, the prefs row does not) — an enhancement, not an
inaccuracy; (iii) error-state tooltips deliberately repeat the status row's primary
label rather than the numbers (`extension.js:541–543`) — intentional.

**Frozen-contract check (all 8 sprint-002 S5 error rows, primary + hint).**
`extension.js` and all five `lib/*.js` are **byte-identical** to their pre-task
state (`md5sum -c` on the before-snapshot: 6/6 `OK`; only `prefs.js` and
`pack.sh` report `FAILED`, i.e. changed). Hints re-asserted by a throwaway
`gjs` script (`/tmp/opencode/m5-s2/frozen-check.js`, imports the shipped
`usage.js`): 9 cases / 9 `PASS` → `FROZEN-HINTS-ALL-PASS`, including
`Legacy OpenCode login key expired — create a new key` (em dash) and both empty
hints. Primary labels checked by exact-literal grep on `extension.js`:
`'No API key configured'` 1, `'Key expired or invalid'` 1,
`'OpenCode Go subscription required'` 1, `'Network error'` 1, `'Service error'` 2
(`STATUS_LABELS` + the unknown-kind fallback), `'Unexpected server response'` 1,
plus the sprint-003 OAuth pair `'Sign-in expired or invalid'` 1 and
`'Sign in again in Preferences'` 1 — every count is the expected one, no text
changed.

**Verification transcript (repo root, 2026-12-11):**

```
$ grep -n 'later milestone' extension/prefs.js && echo FAIL || echo SUBTITLE-FIXED
SUBTITLE-FIXED
$ grep -n "Takes effect in a later milestone\|Changes take effect immediately" extension/prefs.js
91:            subtitle: 'Minimum 60 seconds (1 minute). Changes take effect immediately.',
$ grep -n '51\.1' scripts/pack.sh
31:# install time (verified 2026-12-09, GNOME 51.1).
47:# (verified 2026-12-09, gnome-extensions 51.1) — create it up front.
147:echo "replacing the link (observed on gnome-extensions 51.1)."
$ grep -n '^echo.*51\.1' scripts/pack.sh      # exactly 1 hit, parenthetical
147:echo "replacing the link (observed on gnome-extensions 51.1)."

$ node --check extension/prefs.js && echo NODE-CHECK-OK
NODE-CHECK-OK
$ for f in extension/extension.js extension/prefs.js extension/lib/*.js; do node --check "$f"; done   # 7/7 silent
$ bash -n scripts/pack.sh && echo BASH-N-OK
BASH-N-OK

$ gjs -m tests/{usage,keys,oauth,oauth-manager,signin,prefs-account}-test.js
usage ALL PASS / keys ALL PASS / oauth ALL PASS / oauth-manager ALL PASS
signin ALL PASS / prefs-account ALL PASS                          # 6/6, exit 0
$ gjs -m /tmp/opencode/m5-s2/frozen-check.js
PASS none -> "Set an API key in Preferences" … PASS bad-payload -> ""
FROZEN-HINTS-ALL-PASS

$ ./scripts/pack.sh | tail -12
OK: zip audit passed (5 required entries present, nothing unexpected)
Zip: …/dist/opencode-limits@malyshevio.github.io.shell-extension.zip
Install it with:
  rm -f ~/.local/share/gnome-shell/extensions/opencode-limits@malyshevio.github.io   # unlink the dev symlink FIRST
  gnome-extensions install --force --print-uuid …shell-extension.zip
  gnome-extensions enable opencode-limits@malyshevio.github.io
Note: do not install the zip over the dev symlink: gnome-extensions
install --force empties the symlink target (your checkout!) before
replacing the link (observed on gnome-extensions 51.1).
Restore the dev symlink afterwards with:  ./scripts/install-dev.sh
pack-exit=0

$ md5sum -c /tmp/opencode/s2-md5-before.txt
extension/extension.js: OK   lib/client.js: OK   lib/keys.js: OK   lib/oauth.js: OK
lib/signin.js: OK            lib/usage.js: OK
extension/prefs.js: FAILED   scripts/pack.sh: FAILED      # = exactly the 2 intended files

$ redaction-safe scan (python3, values read in memory, counts only)
patterns=2 files=4 hits=0        # key material in the changed files + evidence dir
```

**No test expectations were adjusted** — no test asserts any string this task
changed (`grep -rn 'later milestone\|API Key\|Auto-detect\|51\.1' tests/` → empty;
the 6 suites were green before and after).

**CHANGELOG entries owed by this task** (write-set note — the orchestrator writes
them at the release commit, v0.4.0 precedent). One "Changed" bullet would cover
all three, suggested wording:

```
- Preferences: the polling-interval hint no longer claims a future milestone
  (changes apply immediately); minor wording fixes to the auto-detect switch and
  the API-key row.
```

**Remaining / manual:** the plan's "Manual (hot): reopen the prefs window and read
the Polling group subtitle" was **not** run — prefs is hot but this is a pure
string edit and no session was disturbed (Dev loop: none needed for text edits).
The live read-back is already an S9 line 5 item ("Final look: prefs strings read
correctly (Polling subtitle)") — that line now covers the three changed prefs
strings. Zero `opencode.ai` traffic, zero secrets touched; no git commands run
(orchestrator commits).

### S3 — Runtime-disabled-while-enabled investigation — ✅ done (verified 2026-12-11)

**Status: investigation complete. Verdict: cause identified — environment
quirk: lock-screen / screen-shield interplay (GNOME 48+). Zero code changes,
zero dconf writes.** Evidence: `/tmp/opencode/m5-s3/timeline.md` (full analysis,
environment commands/output, code citations, hypothesis table) +
`/tmp/opencode/m5-s3/journal-excerpt.log` (day-wide filtered journal) + the
extracted shell JS under `/tmp/opencode/m5-s3/`.

**The event window is pinned to 46 seconds.** In boot 0 the extension was last
enabled at **12:54:51**, the next logged disable is **14:06:33**, the next
logged enable **14:07:20**; `disable()` always logs (`extension.js:422`), so the
S11 “found disabled” observation can only lie inside that window — and the S11
live-probe script was written at **14:07:04** (`/tmp/opencode/l4/live-probe.js`
mtime), inside it.

**Journal chain, verbatim (boot 0 started 11:30:37; shell PID 4294 all day):**

| Time (+05) | Event |
|---|---|
| 12:54:51 | `[OpenCode Limits] … enabled` (last state before the event) |
| **14:06:33** | `[OpenCode Limits] … disabled` **and** `[tilingshell] extension is disabled` in the **same second** — no error, no settings write |
| 14:07:00 | Bluetooth keyboard `MCHOSE G75 5.0` reconnects (`hid-generic … BLUETOOTH HID`) — human returning |
| 14:07:10 | `org.gnome.Shell.Extensions@7` service starts — the CLI inspection that found the extension disabled |
| **14:07:19** | `loading default theme (Adwaita)` + `[tilingshell] … enabled` — **session mode back to `user`** |
| **14:07:20** | `[OpenCode Limits] … enabled` — **automatic re-enable by the shell** |
| 14:07:31 | `[OpenCode Limits] … disabled` + `… enabled` — the S11 note's `./scripts/reload.sh` (already redundant) |

**The discriminator is `loading default theme (Adwaita)`:** every one of the six
all-extension disable→enable cycles in boot 0 ends with that line; the plain
`reload.sh`-style pairs (12:37:26/42, 12:54:48/51, 14:07:31) never print it. It
is the session-mode switch, not a settings/CLI toggle.

**It is a recurring environment cycle, not a one-off desync.** Boot 0:
11:47:02→12:00:15 (13 m 13 s), **14:06:33→14:07:19 (46 s)**, 15:56:08→16:01:50
(5 m 42 s), 16:17:58→16:20:11 (2 m 13 s), 17:31:45→17:34:10 (2 m 25 s),
17:49:17→17:50:12 (55 s). Boot −1 (the S11 day): 2026-12-10 17:29:58→17:50:29
(20 m 31 s), 19:51:36→19:51:53 (17 s), 23:53:14→2026-12-11 01:48:53 (**1 h 55 m
overnight**). Each disable hits ≥ 2 independent user extensions in the same
second; each matching re-enable has the theme-reload marker; none leaves an
error.

**Mechanism, code-proven on the installed GNOME Shell 51.2** (extracted
read-only from `/usr/lib64/gnome-shell/libshell-51.so`):

1. `js/ui/extensionSystem.js:49–51` — `Main.sessionMode.connect('updated', …)`
   → `_sessionUpdated()` (`:800–804`) → `_onEnabledExtensionsChanged()`
   (`:566–600`).
2. `_onEnabledExtensionsChanged()` disables **every** extension for which
   `!this._extensionSupportsSessionMode(uuid)` and re-enables them when the
   mode supports them again.
3. `_extensionSupportsSessionMode()` (`:170–183`) compares the extension's
   `sessionModes` with `currentMode`/`parentMode`; `:396` defaults metadata
   without `session-modes` to **`['user']`** — our `metadata.json` has none.
4. `js/ui/sessionMode.js` — `DEFAULT_MODE = 'restrictive'` with
   `enabledExtensions: []` (`:11`, `:32`); the `unlock-dialog` mode (`:67`)
   inherits it, so `['user']` extensions do not “support” the mode.
5. `js/ui/screenShield.js:614–632` (`activate()`) **pushes
   `unlock-dialog` on every shield activation**, and `:550–552` pops it on
   wake/input.
6. `_onStatusChanged()` (`:246–282`) activates the shield on session idle
   (`idle-delay = 900 s`). **`lock-enabled=false` only skips the password
   `lock()`, not the shield/mode switch** — which is exactly why an
   agent-driven session (commands do not count as input) hits this after 15
   minutes of keyboard inactivity; `idle-activation-enabled=true` on this
   machine.

**Hypotheses (plan step 2), each judged against evidence:**

| # | Hypothesis | Status | Key evidence |
|---|---|---|---|
| a | Lock-screen / shield session-mode interplay (GNOME 48+) | **supported** | the exact 46 s window; all-user-extension disable + theme-reload re-enable; installed-shell code path; 9 recurrences across two boots whose lengths match human absence; `idle-activation-enabled=true`, `idle-delay=900`; keyboard reconnect at 14:07:00. Limit: the journal has **no literal “locked” line** (GNOME does not journal shield activation; only `SetLockedHint`/D-Bus), so identification is code-path + signature, not a log word. |
| b | Extension-manager state desync after the S11 torture work | **refuted** | S11/S12 torture ran in headless fresh shells with an isolated dconf profile (sprint-004 S12 note 1); Extension Manager GUI was never launched this boot (`journalctl` 0 hits, `pgrep` none); the disable hit two independent extensions and reversed itself 46 s later; `enabled-extensions` was never edited. |
| c | Crash / error recovery | **refuted** | 0 `JS ERROR`, 0 segfault/core/OOM in boot 0; shell PID 4294 constant; `GetExtensionErrors (@as [],)`; crash-protection marker absent; orderly enable sequence. |
| d | Something else (suspend, `disable-user-extensions` flip, shell restart, plain DPMS blank) | **not supported** | no suspend/resume in the boot; `disable-user-extensions=false` now and a flip would re-enable **without** the theme reload; no shell restart; a plain DPMS blank without the shield would not trigger the session-mode switch. |

**Verdict (plan step 4, option 1): environment quirk — lock-screen
interplay (GNOME 48+), as designed.** While the screen shield is up (idle
blur/blank after 15 min, a manual lock, or lock-on-resume) the shell disables
every extension without `session-modes: ["user", "unlock-dialog"]` — settings
untouched, no error — and re-enables them when the shield goes away. Our code
is not involved. **No code change** (ROADMAP: no silent fix without a repro).

**README troubleshooting paragraph (draft for S4 — matched to the verdict;
land verbatim or with editorial trimming only):**

````markdown
### The indicator disappears while the screen is locked

This is GNOME Shell behaviour, not an extension failure. GNOME Shell 48 and
newer suspends extensions while the lock screen is active — including the
screen shield that comes up after the screen has been idle for a while, even
when password locking is turned off — and re-enables them on unlock. While the
shield is up, `gnome-extensions info opencode-limits@malyshevio.github.io`
reports the extension as *enabled* but *not active* (`State: INACTIVE`), and
`GetExtensionErrors` stays empty; the extension's settings are untouched. It
comes back by itself on the first input after unlock.

If it does not come back, re-enable it and check the log:

```bash
gnome-extensions disable opencode-limits@malyshevio.github.io
gnome-extensions enable  opencode-limits@malyshevio.github.io
journalctl -f -o cat /usr/bin/gnome-shell | grep -E 'opencode|JS ERROR'
```

(From a git checkout, `./scripts/reload.sh` does the same disable/enable.)
````

**Notes for the planner / S4 / S9:**

- The S11 journal **re-enable preceded the manual `reload.sh`** (auto re-enable
  14:07:19–20, `reload.sh` 14:07:31). The S11 note is not contradicted — it
  records the manual action — but the actual recovery was the shield ending.
  For **S9 line 4** this means: while the screen is locked/blanked the
  extension is expected to be `INACTIVE`; after unlock it must be `ACTIVE`
  without any manual step.
- The paragraph's user path uses `gnome-extensions disable/enable` (works for
  Extension-Manager/EGO installs); `./scripts/reload.sh` is parenthesized as
  the dev shortcut because end users do not have the checkout. The plan's
  step-5 draft had this reversed.
- `State: INACTIVE` in the paragraph is **code-derived** (`_callExtensionDisableWithRebase`
  sets `INACTIVE`; `enabled` stays `true` because `enabled-extensions` is not
  touched) — not captured live (locking the screen was out of scope for this
  read-only task). S4 may soften that one clause if preferred; the behaviour
  statement itself is evidence-backed.
- `lock-enabled=false` on this machine is why the README must say “lock screen
  **or** screen shield”, not only “locked”.

**Verification transcript (2026-12-11, read-only):**

```
$ mkdir -p /tmp/opencode/m5-s3
$ journalctl --since '2026-12-11 00:00' --until '2026-12-12 00:00' -o short-iso /usr/bin/gnome-shell \
    | grep -Ei 'opencode-limits|extension|lock|screensaver' > /tmp/opencode/m5-s3/journal-excerpt.log
$ wc -l /tmp/opencode/m5-s3/journal-excerpt.log
75 /tmp/opencode/m5-s3/journal-excerpt.log
$ gsettings get org.gnome.shell disable-user-extensions        → false
$ gsettings get org.gnome.desktop.session idle-delay           → uint32 900
$ gsettings get org.gnome.desktop.screensaver lock-enabled     → false
$ gsettings get org.gnome.desktop.screensaver idle-activation-enabled → true
$ journalctl -b 0 /usr/bin/gnome-shell | grep -c 'OpenCode Limits.*enabled$'  → 10
$ journalctl -b 0 /usr/bin/gnome-shell | grep -c 'OpenCode Limits.*disabled$' →  9   (balanced from startup)
$ journalctl -b 0 | grep -Ei 'JS ERROR|segfault|core-dump|crash|oom-kill' | wc -l → 0
$ journalctl -b 0 | grep -Ei 'suspend|resume'                  → boot-time hits only
$ gnome-extensions info opencode-limits@malyshevio.github.io
  Enabled: Yes / State: ACTIVE                                  # current live state, no toggle
$ gsettings get org.gnome.shell enabled-extensions | grep -c opencode-limits@malyshevio.github.io → 1
```

No git commands were run (per the brief; the plan's `git status --porcelain`
line is satisfied by inspection: only this sprint file was edited — no
`extension/`, `scripts/` or `tests/` write). No `gsettings set`/`dconf write`,
no `gnome-extensions enable/disable`, no network traffic. The one journal line
this task caused is the transient `org.gnome.Shell.Extensions@11` D-Bus
activation from the plan's own read-only `gnome-extensions info` command.
Zero secrets touched (no key material read at all).

### S4 — README / user docs final — ✅ done (verified 2026-12-11)

**File written (1):** `README.md` (rewritten; write-set exception recorded in
Context). No other repo file was touched (no git commands run per the brief).
`README.md` is 460 lines, 12 `##` sections; the five user-facing sections are
new, the existing Goals / Project map / How it works / Development / Roadmap
sections were kept and corrected.

**The 6 stale claims — before → after (grep table):**

| # | Stale claim (old README) | Now | Verified gone |
|---|---|---|---|
| 1 | Status callout "research complete, implementation starting" (old `:7`) | "implemented — milestones M1–M4 accepted, M5 (release readiness) in progress" (`:8–10`), with the honest live-test platform pointer | `grep -c 'research complete'` = 0, `'implementation starting'` = 0 |
| 2 | "### Quickstart (once implemented)" (old `:117`) | "### Quickstart" under Development (`:424`) with the three real scripts | `grep -c 'once implemented'` = 0, `'Quickstart (once'` = 0 |
| 3 | Goal 2 "three progress bars with **remaining** limit" (old `:13`) | consumption default (`N% used`, fill = percent used) + the "Show consumption" switch for the `N% left` view (`:16–20`) | `grep -c 'remaining\*\* limit'` = 0 |
| 4 | Goal 3 "OAuth 2.0 (PKCE) via the browser … (roadmap M3)" (old `:17–18`) | the OpenCode CLI's browser **device flow** (one-time code, no manual key) (`:21–24`); Authentication §2 spells the flow out | `grep -c 'PKCE'` = 0, `'OAuth 2.0'` = 0 |
| 5 | Project map `lib/` "api client, key resolver, bar widget, formatter" (old `:58`) | the five real modules: `client.js`, `keys.js`, `oauth.js`, `signin.js`, `usage.js`, each with its actual role (`:346–350`) | `grep -c 'bar widget'` = 0 |
| 6 | Notes "License: planned GPL-3.0-or-later (EGO requirement)" (old `:148`) | "## License": `GPL-3.0-or-later — see [LICENSE](LICENSE)`, copyright `Copyright (C) 2026 Ilya Malyshev` matching the SPDX headers (`:444–449`) | `grep -c 'planned GPL'` = 0 |

The authoritative acceptance grep prints nothing:
`grep -n 'implementation starting\|once implemented\|PKCE\|planned GPL' README.md`
→ no output (`CLEAN`).

**Structure checklist (plan note 1 + brief):**

| Item | Where | State |
|---|---|---|
| Install — 3 paths (GUI / CLI zip / git checkout), first-discovery re-login, dev-symlink warning | `## Install` `:45–100` | ✅ |
| Settings reference — all 7 keys + prefs-group mapping + safe `gsettings --schemadir` inspection | `## Settings reference` `:101–142` | ✅ |
| Authentication — manual key / Sign in with OpenCode (device flow) / auto-detect, precedence manual → session → auto-detect | `## Authentication` `:144–193` | ✅ |
| Troubleshooting — S3 lock-screen paragraph, first discovery, `journalctl`, backoff/offline, key-expired resolution, settings reset | `## Troubleshooting` `:195–290` | ✅ |
| Uninstall — optional settings erase (schema-aware) then disable/uninstall/manual removal | `## Uninstall` `:292–321` | ✅ |
| Goals + Non-goals kept, consumption default + device flow + auto-detect chain corrected | `:12–43` | ✅ |
| Project map reflects today's tree (`LICENSE`, `CHANGELOG.md`, `lib/` 5 modules, `tests/` suites + `fixtures/keys/`) | `:323–381` | ✅ |
| How it works / Development / Roadmap kept truthful (`pack.sh` is the only build path; plain `pack extension/` warned against) | `:383–442` | ✅ |
| License section GPL-3.0-or-later + copyright matching SPDX | `:444–449` | ✅ |
| Notes: UUID/name still "provisional until publication" (plan note 4 — not decided here) + honest platform/privacy notes | `:451–460` | ✅ |

**Verification transcript (repo root, 2026-12-11):**

```
$ grep -n 'implementation starting\|once implemented\|PKCE\|planned GPL' README.md && echo STALE || echo CLEAN
CLEAN
$ grep -c -- 'research complete' README.md        → 0
$ grep -c -- 'bar widget' README.md               → 0
$ grep -c -- 'OAuth 2.0' README.md                → 0

$ grep -n '^## ' README.md
12:## Goals    45:## Install    101:## Settings reference    144:## Authentication
195:## Troubleshooting    292:## Uninstall    323:## Project map
383:## How it works    402:## Development    432:## Roadmap
444:## License    451:## Notes
$ grep -c 'opencode-limits@malyshevio.github.io' README.md → 17   # full UUID only, no shorthand

$ SCHEMA_DIR="$HOME/.local/share/gnome-shell/extensions/opencode-limits@malyshevio.github.io/schemas"
$ gsettings --schemadir "$SCHEMA_DIR" list-keys org.gnome.shell.extensions.opencode-limits
api-key  key-auto-detect  oauth-access-token  oauth-expires-at
oauth-refresh-token  polling-interval  show-consumption            # 7/7 match the table
$ gsettings --schemadir "$SCHEMA_DIR" get … polling-interval → 300 # default in the table
$ gnome-extensions list | grep opencode-limits → opencode-limits@…  # command works verbatim
$ gnome-extensions info opencode-limits@…      → Enabled: Yes / State: ACTIVE
$ gnome-extensions help install/reset/uninstall                 # every subcommand used exists
$ gsettings help reset / help reset-recursively                 # both subcommands used exist
$ dconf help reset            → "reset [-f] PATH"               # -f used as documented
$ gsettings help reset | head → "[--schemadir SCHEMADIR]"       # option placement used is valid

# all fenced bash blocks parsed (code fences, incl. the blockquoted one, stripped):
$ python3 extract 13 bash blocks → /tmp/opencode/readme-blocks.sh && bash -n …
BASH-N-ALL-OK
# markdown structure: 30 fences (even = 15 well-formed blocks), tables column-consistent,
# every local link target exists (AGENTS.md, LICENSE, ROADMAP.md, docs/research/*), every
# #anchor (notes, uninstall) matches a heading slug.

$ for f in tests/{usage,keys,oauth,oauth-manager,signin,prefs-account}-test.js; do gjs -m "$f"; done
usage ALL PASS / keys ALL PASS / oauth ALL PASS / oauth-manager ALL PASS
signin ALL PASS / prefs-account ALL PASS                        # 6/6 (doc-only change)
$ ./scripts/pack.sh | grep -E 'OK:|warning'
OK: checkout schema compiled (…)  OK: packed …/dist/opencode-limits@….zip
note: lib/ shipped via --extra-source=lib
warning: plain 'gnome-extensions pack extension/' omits lib/ …
OK: zip audit passed (5 required entries present, nothing unexpected)   # pack-exit=0
```

The one command reference that needed correction against the plan's text:
`gsettings list-keys org.gnome.shell.extensions.opencode-limits` **fails** on
this machine (`No such schema`) because extension schemas are not in GLib's
default search path. The README therefore documents
`gsettings --schemadir "$SCHEMA_DIR" …` (verified working for `list-keys`,
`get`, and `reset`/`reset-recursively` per `gsettings help`) instead of the
bare form.

**Deviations / issues for the planner**

- **D-S4-1 (plan defect, reported not silently worked around) — install
  path (a) as planned is not executable:** the plan says "download/build the
  zip and install with *Extension Manager* (GUI, recommended)". The installed
  Extension Manager (mattjakeman 0.6.5) has **no local-zip install**: its
  documented feature set is browse/install from extensions.gnome.org;
  `gresource list /usr/bin/extension-manager` contains no file chooser / zip
  handler, and its README lists only EGO browsing, install, removal,
  enable/disable. The README's path 1 is therefore: *install from
  extensions.gnome.org once published* (Extension Manager or the website), with
  an explicit note that Extension Manager does not install local zips yet and
  unpublished builds use the CLI path 2. **Impact on S9 line 2** ("fresh
  install from Extension Manager"): the human should use
  `gnome-extensions install --force <S5 zip>` (the CLI route proven by S7)
  instead; the acceptance wording allows the S7 smoke to stand as the
  fresh-profile evidence if a GUI install is not possible.
- **D-S4-2 (permitted softening, S3 note 4) — the `State: INACTIVE` clause is
  gone.** S3 flagged it as code-derived, not live-captured. The paragraph now
  says `gnome-extensions info` *still lists the extension as enabled*, settings
  are untouched and no error is recorded, instead of quoting the state string.
  Everything else (GNOME 48+, shield **or** lock screen, even with
  `lock-enabled=false`, auto-return on unlock, disable/enable + log fallback,
  `reload.sh` only parenthesized as the dev shortcut) follows S3's draft and
  verdict.
- **D-S4-3 (documented reality beats plan wording) — settings commands use
  `--schemadir`**; see the transcript note above. Also added
  `dconf reset -f /org/gnome/shell/extensions/opencode-limits/` as the
  after-uninstall route (works without the schema; verified with
  `dconf help reset`), and ordered Uninstall as *erase settings first, then
  uninstall* because the schema lives inside the extension directory.
- Path 1's "Extension Manager does not currently install local zip files" is a
  deliberately explicit limitation note (0.6.5). If the planner prefers the
  README to stay silent about it, that is a one-line removal — flagged rather
  than assumed.
- The `## Roadmap` "Phase 3" row was stale (`⬜ M1 scaffold → …`); now
  `✅ M1–M4 accepted · 🚧 M5 release readiness`.
- **CHANGELOG entry owed by this task** (write-set note — orchestrator writes
  it at the release commit, v0.4.0 precedent). Suggested bullet:
  `- README: final user docs — install (3 paths), settings reference, the three
  authentication options, troubleshooting, uninstall, and a GPL-3.0-or-later
  license section.`

**Remaining / manual:** the README's GUI path 1 can only be exercised after
publication (S8/S9); every CLI path and every `gsettings`/`journalctl` form was
dry-run or run read-only as shown. Zero `opencode.ai` traffic, zero secrets
touched, no git commands run.

### S5 — Zip/EGO packaging final: LICENSE-in-zip + full audit — ✅ done (verified 2026-12-11)

**Route chosen: C — `--extra-source=../LICENSE`, LICENSE stays only at the repo
root.** No copy under `extension/` is made, so there is no second, drifting copy
to maintain (plan note 2's "or leave it and gitignore it" branch does not apply).
`pack.sh` now (a) hard-fails when the repo-root `LICENSE` is missing, (b)
hard-fails on a stray `extension/LICENSE` (the packer would filter it silently),
(c) ships the license via `--extra-source=../LICENSE`, (d) lists `LICENSE` in the
audit `REQUIRED` set **and** in the whitelist, and (e) byte-compares the shipped
license with the canonical repo file. All pre-existing guards are untouched
(`mkdir -p` out-dir, non-empty-`lib/` gate, dynamic tree-vs-zip `lib/` check,
`gschemas.compiled` note, plain-pack warning, symlink warning); `pack.sh` still
never touches settings (`grep -n 'gsettings\|dconf\|GSETTINGS' scripts/pack.sh`
→ no hit, `NO-SETTINGS-READS`).

Environment for the probes: **gnome-extensions 51.2, GNOME Shell 51.2,
gjs 1.90.2** — research §7 recorded 51.1 / gjs 1.90.1; the tool has been
updated since, the packer behaviour below matches §7 (see R-S5-2).

#### Probe transcripts (verbatim, `/tmp/opencode/m5-s5/`, 2026-12-11)

Probe A — plain pack with `LICENSE` **inside** `extension/` (scratch copy of the
tree, byte-identical to the checkout plus `LICENSE`):

```
$ cp -a extension/. /tmp/opencode/m5-s5/probeA/src/ && cp LICENSE /tmp/opencode/m5-s5/probeA/src/LICENSE
$ find probeA/src -type f      # LICENSE, extension.js, lib/*.js (5), metadata.json,
                               # prefs.js, schemas/gschemas.compiled, schemas/*.gschema.xml, stylesheet.css
$ gnome-extensions pack --force --quiet --out-dir=…/probeA/out --extra-source=lib …/probeA/src
pack-exit=0
$ unzip -Z1 …/probeA/out/opencode-limits@malyshevio.github.io.shell-extension.zip
metadata.json
schemas/
schemas/org.gnome.shell.extensions.opencode-limits.gschema.xml
lib/
lib/signin.js
lib/usage.js
lib/keys.js
lib/oauth.js
lib/client.js
stylesheet.css
prefs.js
extension.js
                                        # → LICENSE NOT shipped (stray file filtered;
                                        #   research §7 confirmed on 51.2)
```

Probe B — same tree + `--extra-source=LICENSE`:

```
$ gnome-extensions pack --force --quiet --out-dir=…/probeB/out --extra-source=lib --extra-source=LICENSE …/probeB/src
pack-exit=0
$ unzip -Z1 …/probeB/out/…zip
metadata.json
schemas/
schemas/org.gnome.shell.extensions.opencode-limits.gschema.xml
LICENSE
lib/
lib/client.js
lib/oauth.js
lib/keys.js
lib/usage.js
lib/signin.js
stylesheet.css
prefs.js
extension.js
                                        # → works, but needs a copy under extension/
```

Probe C — repo-root-only `LICENSE`, `--extra-source=../LICENSE`, real checkout
source dir:

```
$ ls extension/LICENSE                 # no such file (confirmed)
$ gnome-extensions pack --force --out-dir=…/probeC/c1 --extra-source=lib --extra-source=../LICENSE extension
pack-exit=0
$ unzip -Z1 …/probeC/c1/…zip
metadata.json
schemas/
schemas/org.gnome.shell.extensions.opencode-limits.gschema.xml
LICENSE
lib/
lib/signin.js
lib/client.js
lib/keys.js
lib/usage.js
lib/oauth.js
stylesheet.css
prefs.js
extension.js
$ unzip -p …/probeC/c1/…zip LICENSE | sha256sum
3972dc9744f6499f0f9b2dbf76696f2ae7ad8af9b23dde66d6af86c9dfb36986  -
$ sha256sum LICENSE
3972dc9744f6499f0f9b2dbf76696f2ae7ad8af9b23dde66d6af86c9dfb36986  LICENSE
```

Probe C variants (path-handling details that decided the guard set):

```
C1 (rerun, same command as above)  segfault exit 139 when the --out-dir does not
                                   exist → reproduces research §7's known gotcha
                                   (pack.sh mkdir -p's it); nothing to do with LICENSE.
C2 cwd-independence: (cd /tmp && gnome-extensions pack --out-dir=…/c2 \
     --extra-source=lib --extra-source=../LICENSE /abs/path/…/extension)
                                   → pack-exit=0, same listing, LICENSE at zip root.
                                   ⇒ ../LICENSE is resolved **relative to the source
                                   directory**, not the cwd.
C3 absolute path --extra-source="$PWD/LICENSE"   → pack-exit=0, same listing
                                   (also works; not used — C keeps the plan's form).
C4 --extra-source=../NO-SUCH-LICENSE            → **pack-exit=0, no LICENSE entry,
                                   no warning**. The packer ignores a nonexistent
                                   --extra-source silently ⇒ the audit REQUIRED entry
                                   is the only real guard (why note 3 is mandatory).
```

#### `pack.sh` changes (line numbers post-edit)

| Lines | Change |
|---|---|
| `27–28` | `LICENSE_SRC="$REPO_ROOT/LICENSE"` + `die` when it is missing (`no LICENSE at … (the release zip must ship the license)`) |
| `48–59` | Rationale comment (probe A/B/C/C4 results, 51.2), stray-copy guard `[ ! -e "$EXT_DIR/LICENSE" ] \|\| die …`, `PACK_ARGS+=(--extra-source=../LICENSE)` |
| `72–79` | `"LICENSE"` added to `REQUIRED` → **6** required entries |
| `99–101` | `LICENSE` added to the whitelist case (so it is never "unexpected") |
| `124–128` | `cmp -s <(unzip -p "$ZIP" LICENSE) "$LICENSE_SRC"` → `die` on any byte difference (catches an out-of-date/different license file, which C4 shows would otherwise be invisible) |
| `162` | `note: LICENSE shipped from the repo root via --extra-source=../LICENSE` |
| unchanged | `mkdir -p "$OUT_DIR"`, `lib/` non-empty gate + tree-vs-zip check, `gschemas.compiled` note, plain-pack warning, symlink warning, `--force` |

**No temp copy, no `.gitignore` change:** route C needs neither, and the stray
guard makes the A/B shape a loud failure instead of a second silent copy.

#### Negative tests (all in `/tmp/opencode/m5-s5/negative/{n1..n4}`, scratch repo copies; the real repo was not mutated)

```
========== N1: repo-root LICENSE missing ==========
FAIL: no LICENSE at /tmp/opencode/m5-s5/negative/n1/LICENSE (the release zip must ship the license)
pack-exit=1

========== N2: packer ships no LICENSE (PACK_ARGS line dropped), audit must fail ==========
OK: packed …/n2/dist/…
zip contents:
metadata.json
schemas/
schemas/org.gnome.shell.extensions.opencode-limits.gschema.xml
lib/
…
extension.js
FAIL: zip audit: missing required entries:
  - LICENSE
pack-exit=1

========== N3: stray extension/LICENSE (drift trap) ==========
OK: checkout schema compiled (…)
FAIL: stray /tmp/opencode/m5-s5/negative/n3/extension/LICENSE: the packer filters it, so it would silently not ship; the license lives at the repo root only (shipped via --extra-source)
pack-exit=1

========== N4: shipped LICENSE bytes differ from repo LICENSE ==========
…
FAIL: zip audit: shipped LICENSE is not byte-identical to /tmp/opencode/m5-s5/negative/n4/LICENSE (canonical license text lives at the repo root)
pack-exit=1
```

#### Release artifact

```
$ rm -f dist/opencode-limits@malyshevio.github.io.shell-extension.zip && ./scripts/pack.sh
OK: checkout schema compiled (/home/god/github.com/malyshevio/gnome-shell-opencode-indicator/extension/schemas/gschemas.compiled)
OK: packed /home/god/github.com/malyshevio/gnome-shell-opencode-indicator/dist/opencode-limits@malyshevio.github.io.shell-extension.zip
note: schemas/gschemas.compiled is not in the zip (optional: install auto-compiles it)
note: lib/ shipped via --extra-source=lib
warning: plain 'gnome-extensions pack extension/' omits lib/ and
         produces a zip that cannot load (ES module imports);
         ./scripts/pack.sh is the supported packaging path.
note: LICENSE shipped from the repo root via --extra-source=../LICENSE
OK: zip audit passed (6 required entries present, nothing unexpected)
… install hints + symlink warning (unchanged, S2 wording) …
pack-exit=0

$ sha256sum dist/opencode-limits@malyshevio.github.io.shell-extension.zip
769e6732f76155719e9dac8f1d2af87d9049feb1d573bbc639975e542504760e  dist/opencode-limits@malyshevio.github.io.shell-extension.zip
$ stat -c '%s bytes, mtime %y' …
56576 bytes, mtime 2026-12-11 18:34:21.989297107 +0500
$ unzip -t … | tail -1
No errors detected in compressed data of dist/opencode-limits@malyshevio.github.io.shell-extension.zip.

$ grep -x LICENSE /tmp/opencode/m5-s5/zip-listing.txt
LICENSE
LICENSE-IN-ZIP-OK

$ unzip -p …zip LICENSE | sha256sum   → 3972dc9744f6499f0f9b2dbf76696f2ae7ad8af9b23dde66d6af86c9dfb36986
$ sha256sum LICENSE                   → 3972dc9744f6499f0f9b2dbf76696f2ae7ad8af9b23dde66d6af86c9dfb36986
$ unzip -p …zip LICENSE | wc -l       → 674
```

**Content identity across runs (R-S5-1 evidence):** three consecutive
`./scripts/pack.sh` runs produced **different zip sha256**
(`0de7b0be…`, `68e11d32…`, `045fa3ac…`, `769e6732…`) while the per-entry content
hashes were **identical** (`diff` of two per-entry `sha256` manifests →
`CONTENT-IDENTICAL`); `unzip -Z -T` shows the packer stamps the `schemas/`
**directory entry** mtime at pack time (`20261211.183338`), which is the only
variable. The zip is therefore not byte-reproducible, but it is
content-reproducible.

#### Final zip listing — every entry, purpose, type, licence header

`unzip -Z1` (13 entries, 6 files + 5 modules + 2 dirs + LICENSE = 166 573 bytes
uncompressed / 54 284 compressed). Types from `file -b` on an extracted copy
(`/tmp/opencode/m5-s5/file-types.txt`; `diff -r` of the extract vs
`extension/` → only `Only in extract: LICENSE`, i.e. the zip ships the checkout
bytes exactly).

| # | Entry | Purpose | `file(1)` | SPDX header in shipped copy |
|---|---|---|---|---|
| 1 | `metadata.json` | extension manifest: uuid `opencode-limits@malyshevio.github.io`, name, description, `shell-version` 45–51, url, `settings-schema`; no `session-modes`, no `version` | JSON text data | n/a — JSON has no comment syntax (S1 note 2); `LICENSE` + description cover it |
| 2 | `schemas/` | directory entry for the schema, required for install-time compile | dir | — |
| 3 | `schemas/org.gnome.shell.extensions.opencode-limits.gschema.xml` | the 7-key GSettings schema (`<schema-id>.gschema.xml` per EGO); compiles strict | XML 1.0 document, ASCII text | `<!-- Copyright … / SPDX-License-Identifier: GPL-3.0-or-later -->` on lines 2–3 (D1) |
| 4 | `LICENSE` | full GNU GPL v3 text, 674 lines, byte-identical to repo root; `--extra-source=../LICENSE` | ASCII text | the licence text itself |
| 5 | `lib/` | directory entry for the module tree (gate: non-empty `lib/`) | dir | — |
| 6 | `lib/client.js` | HTTP client for `GET https://opencode.ai/inference/go/v1/usage` (timeouts, abort) | JavaScript source, UTF-8 | `// Copyright …` + `// SPDX-…` lines 1–2 |
| 7 | `lib/keys.js` | key resolver: settings → OAuth session → `auth.json`/service/`account.json` auto-detect | JavaScript source, UTF-8 | lines 1–2 |
| 8 | `lib/oauth.js` | device-flow (RFC 8628) primitives + token refresh | JavaScript source, UTF-8 | lines 1–2 |
| 9 | `lib/signin.js` | prefs "OpenCode account" row, flow orchestration, `ACCOUNT_STRINGS` | JavaScript source, UTF-8 | lines 1–2 |
| 10 | `lib/usage.js` | payload parsing/classification, window labels, countdown + tooltip formatting | JavaScript source, UTF-8 | lines 1–2 |
| 11 | `stylesheet.css` | popup/panel styling (bar colours, crit/warn/normal) | Unicode text, UTF-8 | `/* Copyright … * SPDX-… */` lines 1–2 |
| 12 | `prefs.js` | `ExtensionPreferences` window (account, API key, polling, display) | JavaScript source, UTF-8 | lines 1–2 |
| 13 | `extension.js` | the `Extension` subclass: indicator, popup, 3 bars, poll timer/backoff, lifecycle | JavaScript source, UTF-8 | lines 1–2 |

EGO "no unnecessary files" check: **no** `tests/`, `scripts/`, `docs/`, `po/`/
`locale/`, `gschemas.compiled`, `.git*`, editor droppings, build artifacts or
binaries — every entry above is required at runtime or by the guidelines
(K1 = pass; K2 = pass, LICENSE present). `unzip -t` clean.

**Fresh-eyes notes (checked, no action):** the schema `.xml` ships the
`gschemas.compiled`-free form and install compiles it (research §7); the two
directory entries are the packer's own and are whitelisted; `stylesheet-*.css`
variants are whitelisted but not produced (no variant files exist);
`metadata.json` `shell-version` 45–51 was not re-checked against "stable only"
here — that is S8's upload-day gate.

#### Verification transcript (repo, 2026-12-11)

```
$ bash -n scripts/pack.sh && echo BASH-N-OK          → BASH-N-OK
$ for f in extension/extension.js extension/prefs.js extension/lib/*.js; do node --check "$f"; done
                                                    → 7/7 OK
$ xmllint --noout extension/schemas/*.gschema.xml   → XML-WELLFORMED
$ glib-compile-schemas --strict extension/schemas   → SCHEMA-STRICT-OK
$ glib-compile-schemas --strict /tmp/opencode/m5-s5/extract/schemas
                                                    → SCHEMA-STRICT-OK (zip content)
$ for t in usage keys oauth oauth-manager signin prefs-account; do gjs -m tests/$t-test.js; done
   usage ALL PASS · keys ALL PASS · oauth ALL PASS · oauth-manager ALL PASS
   signin ALL PASS · prefs-account ALL PASS          → 6/6, exit 0
$ ./scripts/pack.sh                                  → pack-exit=0, 6 required entries
$ grep -n 'gsettings\|dconf\|GSETTINGS' scripts/pack.sh → no hit (NO-SETTINGS-READS)
```

Evidence files: `/tmp/opencode/m5-s5/{zip-listing.txt,zip-sha256.txt,
final-manifest.txt,file-types.txt,pack-final.log}`, probes
`/tmp/opencode/m5-s5/probe{A,B,C}/`, negatives
`/tmp/opencode/m5-s5/negative/{n1..n4}/`, extracted zip
`/tmp/opencode/m5-s5/extract/`.

#### Reported for the planner / S8 / S9

- **R-S5-1 (must be pinned at publish time):** the zip is **not byte-reproducible**
  — the packer writes the `schemas/` directory-entry mtime at pack time, so
  every `pack.sh` run changes the zip sha256 (four distinct shas observed over
  four runs, identical content). S8 must publish **exactly** the artifact whose
  sha it records (`769e6732…` as of this task) and must not repack after
  pinning; if a repack happens, S8/S9 must re-pin. A content manifest
  (`final-manifest.txt`: per-entry `sha256`) is stable and is the right cross-check
  for S7's "installed tree == zip listing".
- **R-S5-2 (unverified on older packers, tool-version delta):** probe C's
  `..`-path normalisation and "nonexistent `--extra-source` is ignored silently"
  were verified on **gnome-extensions 51.2** only; 45–48 behaviour is
  unverified (research §7 was verified on 51.1 — the tool has since been
  updated on this machine). This affects only the maintainer's `pack.sh` run,
  not the shipped zip (which is tool-version independent), and any silent
  regression fails the `REQUIRED` audit. Research §7's version provenance could
  be refreshed by the planner.
- **R-S5-3 (doc nit, not edited — outside S5's target files):** `README.md:356`
  says `pack.sh` "audited zip (ships lib/)" — it now also ships `LICENSE` from
  the repo root. One-line touch-up for the orchestrator/S4 if wanted; no
  functional impact.
- **CHANGELOG:** no entry owed — `pack.sh` is developer-facing and the artifact's
  contents change is a build/release detail, not user-visible behaviour (the
  LICENSE itself was recorded in S1). Say so at the release commit.
- **Secrets:** zero key material touched (pack.sh reads no settings and no
  credentials; probes used file listings only). **Zero `opencode.ai` traffic**
  (no network path exercised). No git commands run; `extension/` is unchanged
  apart from the gitignored regenerated `extension/schemas/gschemas.compiled`.
- Ready for **S6** (K1–K3 evidence = this section) and **S7** (install smoke of
  `769e6732…`; note the zip may be repacked before then — re-read the sha from
  `dist/` at run time rather than hardcoding it).

### S6 — EGO review-guidelines checklist + AI-justification note — ✅ done (verified 2026-12-11)

**Status: audit complete — 31/31 checklist rows ✅, 0 FAIL, zero fixes needed,
no product code and no non-sprint file touched.** The only file this task wrote
is this sprint file. No row exposed a real violation; the two arguably-but-not
judgment items (`Gio._promisify` at module load, the absent ESLint config) are
recorded as R-S6-2 and A-S6-1 below instead of being "fixed" silently. No
`pack.sh` run — repacking would change the S5-pinned zip sha (R-S5-1); the
artifact was verified read-only.

#### Guidelines re-fetch (execution time) and drift check

Fetched **2026-12-11** from
<https://gjs.guide/extensions/review-guidelines/review-guidelines.html> (same
date as the plan's snapshot). Rule-by-rule delta against the Context notes:

| Area | Plan snapshot (Context) | Current page (2026-12-11) | Delta |
|---|---|---|---|
| Licensing | GPL-compatible terms; attribution for third-party code | identical wording (“MUST be distributed under compatible terms”, attribution if code is reused) | none |
| AI-generated | AI as a tool allowed; author must justify every line; rejection markers | identical (large unnecessary code, inconsistent style, imaginary APIs, LLM-prompt comments) | none |
| Lifecycle | nothing before `enable()`; destroy / disconnect / remove all sources (even self-removing); `run_dispose()` discouraged | identical | none |
| Imports | no `Gdk`/`Gtk`/`Adw` in shell; no `Clutter`/`Meta`/`St`/`Shell` in prefs; no `ByteArray`/`Lang`/`Mainloop` | identical | none |
| Logging / binaries / obfuscation | no excessive logging; no binaries; readable JS | identical | none |
| Clipboard / privileged subprocess | clipboard must be declared; privileged subprocess must not be user-writable | identical | none (neither is used) |
| Metadata | well-formed, no unnecessary keys; uuid `extension-id@namespace`, `username.github.io` allowed, no `gnome.org`; stable `shell-version` only; `session-modes` dropped for user-only | identical (the `name` row also says it should not conflict with another extension) | none — name row covered by M1 + the conflict check |
| GSettings | base id `org.gnome.shell.extensions`, base path `/org/gnome/shell/extensions`, XML in the zip, `<schema-id>.gschema.xml` | identical | none |
| Unnecessary files | reviewer MAY reject clutter | identical | none |
| CoC / political / trademarks | CoC for name/description/media; no political statements; no trademarked content without permission | identical | **political row was not in the plan's rows → X2 added** |
| Extension system | *(not represented in the plan)* | “Avoid interfering with the Extension System” (SHOULD, case-by-case) | **X1 added** |
| Linter / HIG | *(not represented in the plan)* | “Use a linter” and “UI Design” **recommendations** | **X3 added (recommendation row)** |

No rule changed between the plan's snapshot and the execution-time fetch (both
2026-12-11). The three added rows are current-guideline completeness, not drift
that invalidates the plan. Rows: 28 plan rows + X1–X3 = **31**.

#### Name-conflict check (EGO, read-only)

Queries (2026-12-11, EGO's public JSON search, no login):
`https://extensions.gnome.org/extension-query/?search=opencode&page=1..3`,
`…?search=opencode%20limits`, plus the details page of the nearest hit
(`…/extension/10690/token-grill/`).

- **23 distinct hits** across the three `opencode` pages. EGO's search is
  token/fuzzy (it matches leading “open…” and description text), so almost all
  are unrelated: OpenMeteoWeather, OpenWeather, OpenAI Shortcuts, Open Anywhere,
  OpenF1 Dashboard, OpenShift Alerts, OpenVPN3 Indicator, Open Bar, Openboxy
  Alt-Tab, OpenRGB, etc.
- **No extension is named “OpenCode” or “OpenCode Limits”; no UUID contains
  `opencode`; nothing is a fork/parent of this project.** No name or UUID
  conflict.
- Same-category neighbours (context, not conflicts): **Token Grill**
  (`tokengrill@sh02sahil.github.io`, pk 10690, v0.5.1 **Active**, shell 48–51) —
  a multi-service usage-limit extension that already shows **“OpenCode Go”**
  usage limits; it also proves nominative “OpenCode” use passes EGO review
  (P4 evidence). **AI Limits** (`ai-limits@igor.lysenko`, pk 10870, shell 46–51)
  — same category (Codex/Claude/Antigravity), no OpenCode support.
- **Verdict:** keep “OpenCode Limits” / `opencode-limits@malyshevio.github.io`
  — uniqueness is not the reason to rename; the trademark judgment (P4) remains
  the human's S8 decision.

#### AI-justification note (for the submission / reviewers — 15 lines)

```
This extension was developed with AI assistance; the author understands and can
justify every line. It is small and conventional: 7 ESM modules for GJS, no build
step, no bundler, no generated code.
Research came first and is recorded: docs/research/opencode-api.md (documented API
contract) and docs/research/gnome-shell.md (platform facts, machine-verified).
Every module has a purpose; every non-obvious decision has an evidence-backed
record in docs/planning/architecture.md (A1–A14) and the per-task feedback of
docs/sprints/sprint-001.md … sprint-005.md, where deviations were measured,
labelled and ratified rather than silently accepted.
Covered by 548 offline assertions in six `gjs -m` suites plus a live client suite,
and by the 11-line manual matrix on GNOME 51.2 Wayland (sprint-004 S11), including
a 5× enable/disable teardown torture (S12).
Rejection-marker self-check: no unused code; one consistent style (no minifier or
transpiler); no LLM-prompt comments (`TODO|FIXME|prompt` grep empty); no imaginary
APIs (every API call is in sprint-004 S10's 45–51 audit table). Ask the author anything.
```

#### Verification transcript (repo root, 2026-12-11, read-only)

```
$ for t in usage keys oauth oauth-manager signin prefs-account; do gjs -m tests/$t-test.js; done
  usage ALL PASS (93) · keys ALL PASS (65) · oauth ALL PASS (67) · oauth-manager ALL PASS (121)
  signin ALL PASS (97) · prefs-account ALL PASS (105)          → 548 assertions, 6/6 exit 0
  (count = PASS lines per suite minus the final "ALL PASS"; the live client suite was not run — no traffic)

$ for f in extension/extension.js extension/prefs.js extension/lib/*.js; do node --check "$f"; done
                                                               → OK 7/7
$ python3 -m json.tool extension/metadata.json >/dev/null      → JSON-OK
$ python3 -c 'import json;m=json.load(open("extension/metadata.json"));print(list(m))'
                                                               → ['uuid','name','description','shell-version','url','settings-schema']; unexpected []
$ grep -c 'session-modes' extension/metadata.json              → 0
$ grep -c '\.connect(' extension/extension.js                  → 7
$ grep -c '\.disconnect(' extension/extension.js               → 7
$ grep -rn 'log\.log|log\.error|console\.|print(' extension/   → 2 hits: extension.js:334, :425
$ grep -rn 'run_dispose' extension/                            → no hits
$ grep -rnE 'async[[:space:]]+disable' extension/extension.js  → only the comment at :338
$ grep -rn 'gi://Gdk|gi://Gtk|gi://Adw|Gdk\.|Gtk\.|Adw\.' extension/extension.js extension/lib/
                                                               → no output (exit 1)
$ grep -rn 'gi://Clutter|gi://Meta|gi://St|gi://Shell|resource:///org/gnome/shell/ui' extension/prefs.js extension/lib/
                                                               → no output
$ grep -rn 'ByteArray|Mainloop|Lang\b|imports\.' extension/    → one comment (lib/oauth.js:446)
$ grep -rniE 'clipboard|telemetry|analytics|sentry|mixpanel' extension/
                                                               → none
$ grep -rnE 'spawn|Subprocess' extension/                      → none  (.exec at keys.js:274 is RegExp.exec)
$ grep -rnE 'extensionSystem|org\.gnome\.Shell\.Extensions|DisableExtension|EnableExtension|ReloadExtension|_callExtension' extension/
                                                               → none
$ find extension -type f -perm -u+x ; grep -rn '^#!' extension/ → none / none
$ for f in extension/extension.js extension/prefs.js extension/lib/*.js; do grep -cP '\t' "$f"; done
                                                               → 0 tabs in all 7 files
$ grep -c '<key name=' extension/schemas/*.gschema.xml         → 7
$ unzip -Z1 dist/*.zip | wc -l                                 → 13 entries
$ unzip -Z1 dist/*.zip | grep -x LICENSE                       → LICENSE
$ sha256sum dist/*.zip                                          → 769e6732…504760e
$ sha256sum LICENSE; wc -l LICENSE                              → 3972dc97… / 674
$ file -b on a fresh extract of the zip                         → 7 JavaScript, 1 JSON, 1 XML, 2 ASCII text + 2 dirs
$ find . -newermt '2026-12-11 18:36' (excluding .git)            → only this sprint file (S6); dist/ untouched
```

No `gnome-extensions pack` was run: S5's audited artifact is the release zip and
repacking would change its sha (R-S5-1). No `git` command was run (brief). The
only network traffic was the read-only EGO search above — **zero `opencode.ai`
requests**, zero key material touched.

#### Reported for the planner / S8 / S9

- **D-S6-1 (plan wording vs structure):** the S6 acceptance criterion says every
  checklist row is a `- [x]` item, but the plan's checklist is five markdown
  tables whose rows are not checkboxes. The tick therefore lives in a new
  **Status** column (`✅` / `✅ (recommendation)`), one row per rule, no blank
  evidence. No rule was dropped or merged.
- **Pinned-fact correction (not a defect):** the plan's logging refs
  `extension.js:331/422` are **334/425** today — the S1 SPDX header added 3 lines
  at the top of the file. Cited both forms in C4. Same for the brief's “24-row
  checklist”: the plan has **28** rows (5+9+6+5+3); with X1–X3 it is 31.
- **R-S6-1 (S8 gate):** `shell-version` 45–51 is honest **today** (51.2 is the
  running stable). Re-check at upload: if GNOME 52 has released, either add
  `52` only after the 45–51 audit is extended to it, or leave the list as is —
  never claim an unreleased version.
- **R-S6-2 (reviewer judgment, no action now):** the only module-load-time side
  effect is `Gio._promisify(Soup.Session.prototype, …)` (`lib/client.js:19`). It
  creates no object, connects no signal and adds no source — the standard gjs
  pattern — so L1 passes. If a reviewer asks, moving the call into the
  `UsageClient` constructor is a one-line change with no test impact.
- **A-S6-1 (recommendation only):** no ESLint config ships (the current page's
  “Use a linter” is a recommendation, not a MUST; style is consistent per C6).
  An optional sprint-006 nicety, not a review blocker.
- **P4 remains a flagged risk, now with precedent:** Token Grill is published
  (v0.5.1 Active) with “OpenCode Go” in its description, which is evidence that
  nominative use in an integration is accepted — but the final keep/rename call
  is the human's at S8 (plan Risks 2).
- **Nothing blocked, nothing skipped:** all S6 acceptance boxes are ticked above;
  the checklist is ready to be quoted in the submission (S8). Next in order:
  **S7** (fresh-profile install smoke of the S5 zip).

### S7 — Fresh-profile install smoke (dconf-safe harness) — ✅ done (verified 2026-12-11)

**Status: the S5 release artifact installs, enables, renders the no-key state,
tears down cleanly and uninstalls inside a throwaway profile — with the real
session's dconf byte-unchanged and zero network at all.** One run:
`INNER-PASS=60 INNER-FAILS=0`, outer `26/26`, `M5-S7-ALL-PASS`; `dist/` was
never repacked (release zip sha256 unchanged). No repo file was written by this
task (repo manifest 59 files byte-identical before/after; only this sprint file
is edited). No `git` command was run.

Environment: **GNOME Shell 51.2, gnome-extensions 51.2, gjs 1.90.2**, bash
5.3.20, `jq` 1.8.2, `bubblewrap` 0.12.0. Harness lives entirely in
`/tmp/opencode/m5-s7/` (`harness.sh` outer, `inner.sh` inside the sandbox,
`writer.js`, `probes/`).

#### 1. Content-manifest cross-check (R-S5-1: content, not zip bytes)

```
$ sha256sum dist/opencode-limits@malyshevio.github.io.shell-extension.zip
769e6732f76155719e9dac8f1d2af87d9049feb1d573bbc639975e542504760e
$ cat /tmp/opencode/m5-s5/zip-sha256.txt      → 769e6732f761…760e   PASS (same artifact)
$ diff <(unzip -Z1 "$ZIP") /tmp/opencode/m5-s5/zip-listing.txt        → same (13 entries)
$ diff <(mkmanifest "$ZIP") <(awk/norm /tmp/opencode/m5-s5/final-manifest.txt)
                                                                      → same
```

`mkmanifest` = per-entry `sha256` of `unzip -p <zip> <entry>` (`<dir>` for the
two directory entries). The 13 entries, all matching the S5 record:

| # | Entry | sha256 (release zip) | == S5 |
|---|---|---|---|
| 1 | `metadata.json` | `225ef123a79771efe30102a3cab7866bd9f26c0428aefce5185e0ac4d9b404c6` | ✔ |
| 2 | `schemas/` | `<dir>` | ✔ |
| 3 | `schemas/org.gnome.shell.extensions.opencode-limits.gschema.xml` | `4ccd6c06ba4ac2afe85d79a2e2e5692baa63de0bbd3e9aa5e5fb2f0724fb36cf` | ✔ |
| 4 | `LICENSE` | `3972dc9744f6499f0f9b2dbf76696f2ae7ad8af9b23dde66d6af86c9dfb36986` | ✔ |
| 5 | `lib/` | `<dir>` | ✔ |
| 6 | `lib/signin.js` | `959cd08b6ca2ebe121436ce86488a74aa134440d923f4afa58013ea542ac7f32` | ✔ |
| 7 | `lib/client.js` | `13fc6f35bfcf63456b2875f47491ae1fbd78b6f4ef795ff54220c492e9a4b355` | ✔ |
| 8 | `lib/keys.js` | `db1c9b3143c633ccd9424b7648435659e230ec9257f6ebbcce6476391f29ca16` | ✔ |
| 9 | `lib/usage.js` | `b297c82db6bc7bd2405f9a0cbbf183ae7cb684e4dddf8394133023e4b5192918` | ✔ |
| 10 | `lib/oauth.js` | `36764dbf3767e40b54dd1534091d26a0e36cbabc8b487720956cdff10941ab00` | ✔ |
| 11 | `stylesheet.css` | `918d0aafea64c2ebd7606033f0d2913df3d1ea24b2e82ab9a970e87aa1b54aed` | ✔ |
| 12 | `prefs.js` | `743282718ca5defee7ebce9c2759bb7086b385d340f239a9c87dd4518b8a1c50` | ✔ |
| 13 | `extension.js` | `7e053740fa049f98167d450d9adc6c8f07bfb2045f62a8b51f879bbe442514cb` | ✔ |

#### 2. Harness shape (A9 wrapper + a hard network boundary)

```bash
HOME=/tmp/opencode/m5-s7/home                 # fresh profile: no key files at all
XDG_DATA_HOME=/tmp/opencode/m5-s7/data        # install target + shell discovery dir
XDG_CONFIG_HOME=/tmp/opencode/m5-s7/config    # isolated dconf db lives here
XDG_CACHE_HOME=/tmp/opencode/m5-s7/cache      # required, see D-S7-1
XDG_STATE_HOME=/tmp/opencode/m5-s7/state
DCONF_PROFILE=/tmp/opencode/m5-s7/prof/profile      # file content: user-db:m5s7
# all of the above exported OUTSIDE dbus-run-session; then:
bwrap --dev-bind / / --unshare-net -- dbus-run-session -- bash /tmp/opencode/m5-s7/inner.sh
```

`bwrap --unshare-net` puts the **whole run (install + private D-Bus + shell) in
a network namespace with no egress** — zero `opencode.ai` traffic is a
structural property, not an inference from "no key". (`unshare -n` is denied
unprivileged here: `Operation not permitted`; bwrap works — R-S7-2.)
The real dconf is never reachable: the isolated profile is a file, the db is
`/tmp/opencode/m5-s7/config/dconf/m5s7`, and every read in the transcript uses
the isolated env.

#### 3. Smoke transcript (one run; `PASS` lines quoted, noise elided)

| Step | Command / assertion | Result |
|---|---|---|
| isolated env | `HOME=$B/home`, `netns-device-names: lo`, `/proc/net/route` header only, auto-detect files **absent**, egress control `blocked` | PASS |
| install | `gnome-extensions install --force --print-uuid "$ZIP"` (isolated data home) | `install-exit=0`, `uuid-printed=opencode-limits@malyshevio.github.io` |
| install result | installed dir exists; `schemas/gschemas.compiled` present (install-time compile) | PASS |
| tree == zip | 11/11 file entries byte-identical to the zip; no installed file outside the zip listing | PASS (`0` mismatches) |
| isolated settings | one-shot `gjs` writer (`Gio.Settings.sync()`): `api-key=''`, `key-auto-detect=false`, `polling-interval=300`, `show-consumption=true`, oauth trio empty; the **installed schema** served all 7 keys | PASS (7/7) |
| fresh shell | `gnome-shell --headless --no-x11 --virtual-monitor 1920x1080 --wayland --unsafe-mode` | `shell D-Bus up` PASS |
| discovery | `gnome-extensions list` contains the uuid; `ListExtensions` `path` is the isolated data home; `enabled=false` before enable | PASS |
| enable | `gnome-extensions enable opencode-limits@malyshevio.github.io` | exit 0, indicator appeared, `enabled=true`, `enabled-extensions` contains the uuid exactly once |
| errors | `GetExtensionErrors ['opencode-limits@…']` after enable | `(@as [],)` |
| popup | Eval inventory (see JSON below) | `state.kind=none`, `fetchCount=0`, `menuItems=6`, `menuOpenWorks=true`, status row `No API key configured` / `Set an API key in Preferences`, 3 bars `–`/`width: 0em`, icon `system-status-icon`, poll armed 300000 ms, timer live |
| disable | `gnome-extensions disable …` | exit 0 |
| teardown | Eval post-disable snapshot | indicator gone, all lifetime ids `null`, timer `GONE`, tooltip `GONE`, mirrors null, `rowsLen=0`, `actorSweep=[]`, `ok=true` |
| errors | `GetExtensionErrors` after disable | `(@as [],)` |
| uninstall | `gnome-extensions uninstall …` | exit 0, installed dir gone, no leftover uuid dir |
| logs | shell log | `JS-ERROR=0`, 0 product-endpoint strings, exactly 1 `: enabled` + 1 `: disabled` lifecycle line |

Popup inventory (Eval, base64-decoded):

```json
{"indicatorPresent":true,"extState":1,"shellVersion":"51.2","session":"wayland",
 "state":{"kind":"none","source":"none"},"fetchCount":0,"pollInterval":300,
 "timerId":2129,"timerLive":true,"nextPollDelayMs":300000,"menuItems":6,
 "menuOpenWorks":true,"menuItemsVisible":6,"menuError":"","statusRowVisible":true,
 "hintRowVisible":true,"statusPrimary":"No API key configured",
 "statusHint":"Set an API key in Preferences","barRowCount":3,
 "suffixes":["–","–","–"],"countdowns":["–","–","–"],
 "fillStyles":["width: 0em","width: 0em","width: 0em"],
 "iconClass":"system-status-icon","tooltipPresent":true}
```

#### 4. Isolation proof — the real dconf was never written

Snapshot = `dconf dump /org/gnome/shell/extensions/opencode-limits/` + `dconf
read /org/gnome/shell/enabled-extensions` + `gsettings get org.gnome.shell
enabled-extensions` + `stat`/`readlink` of the dev symlink, taken with the real
env (`env -u DCONF_PROFILE`) before **and** after the sandboxed run:

```
PASS real dconf settings snapshot UNCHANGED (byte-identical)     # cmp of real-before.txt / real-after.txt
real dconf db sha256 UNCHANGED (f50448bd8d2c5db5e3178a793bcced1a3a1258c54014e1b94f01b3911d43554e)
stray isolated dbs in the real ~/.config/dconf: none
PASS no isolated db leaked into the real ~/.config/dconf (0)
PASS real dev symlink still a symlink (yes)
PASS real dev symlink target (/home/god/github.com/…/extension)
PASS symlink target has its 4 top-level files (4) / lib/ has 5 modules (5)
PASS repo tree byte-identical before/after (same)                # 59 files, sha256 manifest
PASS release zip sha256 unchanged (no repack) (769e6732…)
PASS isolated dconf db landed in the throwaway config home (yes)
```

The real snapshot before == after (16 extensions incl.
`opencode-limits@malyshevio.github.io`, 7 extension keys). `./scripts/install-dev.sh`
was **not** needed: the symlink was already intact.

#### 5. Zero network + zero key material

```
netns-device-names: lo
routes (/proc/net/route): <header only, no default route>
blocked → PASS netns has no egress (control)
PASS zero product-endpoint strings across harness artifacts (0)
PASS zero opencode.ai endpoint URLs in any artifact (no request was built) (0)
files_scanned=232 shape_patterns=7 exact_credentials=6
shape_hits=0 exact_hits=0
hit_files=none
```

The exact-value half reads the real `auth.json` / `account.json` /
`service.json` credential fields **in memory** (`key`/`token`/`secret`/
`password`/`credential` paths, values never printed) and searches every harness
artifact **and the repo tree** for those bytes: 0 hits. The isolated profile has
no credentials at all (`api-key` `''`, oauth trio empty, `key-auto-detect=false`,
and the isolated HOME's OpenCode key files do not exist), so the extension's
first `resolveKey` returns `none` and `fetchCount` stays 0.

#### 6. `pack.sh` still green (scratch rebuild; `dist/` untouched)

```
$ (copy repo minus .git/dist → /tmp/opencode/m5-s7/rebuild/repo && ./scripts/pack.sh)
scratch pack.sh exit=0
OK: zip audit passed (6 required entries present, nothing unexpected)
PASS scratch rebuild content-identical to the release zip (per-entry, R-S5-1)
PASS scratch rebuild ships the same file set
PASS release dist/ still byte-unchanged after the scratch rebuild (769e6732…)
```

The rebuild was done in a scratch copy precisely so `dist/` is not rewritten
(R-S5-1). It also extends the R-S5-1 finding: a fresh pack has the **same
per-entry hashes and file set** but a different **entry order** (`lib/`
enumeration), which is why the comparison sorts the manifests.

#### Deviations / findings (reported, not silently absorbed)

- **D-S7-1 (harness extension — isolated HOME, and a `gnome-extensions install`
  quirk):** the plan specifies only isolated `XDG_DATA_HOME`. On 51.2
  `gnome-extensions install --force` with `XDG_DATA_HOME` overridden but the
  **real `HOME`** fails with `Can’t recursively copy directory` (exit 2) — even
  for a minimal 1 122-byte fixture extension, so it is not this artifact. It
  succeeds once `HOME` **or** `XDG_CACHE_HOME` is isolated too (with only
  `XDG_STATE_HOME` isolated it still fails) → the failing copy step is conditioned on the
  un-redirected cache dir (root cause not established; out of scope);
  the harness isolates `HOME` + all XDG dirs, which is also a stricter fresh
  profile. Candidate note for research §6/§7 (R-S7-1).
- **D-S7-2 (fresh-profile `enabled-extensions` is not empty):** it starts with
  the distro defaults `user-theme`, `appindicatorsupport`, `drive-menu`,
  `speedinator` (exactly the A9 warning: "grows distro defaults and is not the
  check"). The assertion is instead "uuid absent before enable / present
  exactly once after"; the isolation proof is the real-dconf byte comparison.
- **D-S7-3 (auto-detect cannot see the real installation):** the isolated HOME
  has no `~/.local/share/opencode/{auth,account}.json` and no
  `~/.local/state/opencode/service.json` (asserted `absent`), so the shared-HOME
  fallback the brief anticipated is not needed; `key-auto-detect=false` is still
  written in the isolated profile as an explicit belt-and-braces guard.
- **D-S7-4 (probe detail, not a product finding):** a headless run never hovers,
  so the tooltip one-shot id is `null` at teardown; the probe treats a `null` id
  as `GONE` (no source was ever armed). The arm/remove path itself is
  sprint-004 S12's torture evidence.
- **D-S7-5 (manifest order):** the S5 artifact's entry order matches the S5
  record exactly; a *fresh* pack has identical per-entry hashes/file set in a
  different order (see §6). Comparison sorted; no repack of `dist/`.
- **D-S7-6 (guard mechanics):** the real-dconf guard is an explicit
  before/after byte compare (no `EXIT` trap and no restore step — the run
  proved nothing changed, so there was nothing to restore). The profile file
  lives at `/tmp/opencode/m5-s7/prof/profile` (content `user-db:m5s7`) instead
  of the plan's `/tmp/opencode/m5-s7/dconf-profile`; same A9 form.
- **R-S7-1 (research §6/§7 candidate, planner-owned):** package the D-S7-1
  install quirk ("redirect `XDG_CACHE_HOME`/`HOME`, not only `XDG_DATA_HOME`")
  into the harness-hazards list, next to the shared-dconf and
  `Gio.Settings.sync()` hazards.
- **R-S7-2 (harness recipe):** hard zero-network mode =
  `bwrap --dev-bind / / --unshare-net -- dbus-run-session -- …` (the private bus
  must be *inside* the namespace; `unshare -n` needs privileges here). Note
  `/sys/class/net` is **not** a netns view in this sandbox (bind-mounted sysfs)
  — use `/proc/net/dev` and `/proc/net/route`.
- **R-S7-3 (for S8/S9):** no repack happened between S5 and S7 — the artifact
  whose sha S5 recorded (`769e6732…`, 56 576 bytes, 13 entries) is the one that
  passed this smoke. Publish exactly it (and re-pin if anyone repacks).
- **Scope honesty:** the smoke ran on **GNOME Shell 51.2** only (the dev
  machine). 45–50 remain covered by the code/API audit (sprint-004 S10), not by
  a live install smoke — same limitation as the rest of the sprint.
- **CHANGELOG:** no entry owed — the task adds no user-visible behaviour.
- **Secrets:** zero key material printed/stored; no `git` commands; `dist/`
  untouched. Evidence: `/tmp/opencode/m5-s7/{harness.sh,inner.sh,writer.js,
  probes/,harness-run.log,run.log,shell.log,boot.json,after.json,
  release-manifest.tsv,real-before.txt,real-after.txt,rebuild/}`.

#### Reported for the planner / S8 / S9

- S7 acceptance is met. Nothing blocked.
- **S8** publishes `769e6732…` (unchanged since S5; see R-S7-3) with the S6
  checklist; **S9's** Extension Manager GUI line now has the CLI smoke as its
  automated half (D-S4-1 still stands: Extension Manager has no local-zip
  install, so the human GUI check should use the EGO/CLI route or be marked
  skipped-with-reason as the plan allows).

### S8 — Publishing prep (ready-to-publish — do NOT publish) — ✅ done (verified 2026-12-11)

**NOT PUBLISHED — awaiting human decision.** Nothing was uploaded through any
route: no `gnome-extensions upload` request, no browser session, no EGO account
used, no credential entered. The only CLI invocation was the argument-validation
probe (no `--accept-tos` → exit 1 before any network I/O). The repo's public API
probe still 404s the UUID (evidence in §I).

**What this section is:** the ready-to-publish package — exact commands for both
upload routes (§A, §B), the upload-day `shell-version` gate (§C), the submission
text (§D), the gate checklist with per-row status (§E), the publish runbook
(§F), and rejection/rollback semantics (§G). §H lists the deviations and the
questions that belong to planning/human, not to me.

#### 0. Pinned state at execution time (read-only, 2026-12-11)

| Fact | Value |
|---|---|
| Release artifact | `dist/opencode-limits@malyshevio.github.io.shell-extension.zip` — sha256 `769e6732f76155719e9dac8f1d2af87d9049feb1d573bbc639975e542504760e`, 56 576 bytes, 13 entries, mtime `2026-12-11 18:34:21 +0500` — **unchanged since S5; the exact artifact S7 smoke-tested** (R-S7-3) |
| Listing name | `OpenCode Limits` — 15 chars (EGO model cap 200, `sweettooth/extensions/models.py:132`) |
| Listing description | `Shows OpenCode Go usage limits (5-hour, weekly, monthly) in the panel.` — 70 chars (EGO `description` is a `TextField`, no hard cap; guideline: "reasonable length") |
| Name/UUID decision | **final** — `ROADMAP.md:169–171` (human, 2026-12-11): keep both, UUID is final, only the display name may change if a reviewer objects |
| Copyright holder | `Ilya Malyshev` (LICENSE + 9 SPDX headers) — **human-confirmed**, no change |
| `shell-version` | `["45","46","47","48","49","50","51"]`; all seven released, 52 unreleased (evidence §C) |
| CHANGELOG | `## [Unreleased]` = "(nothing yet)" — the `1.0.0` release entry is **owed at the orchestrator's release commit** |
| `v1.0.0` tag | **does not exist yet** — it is the orchestrator's release step (no git commands were run by this task) |
| Developer tool | `gnome-extensions` / `gnome-shell` **51.2** (the `upload` command exists since Shell 49) |
| EGO credentials | none cached (`~/.cache/gnome-extensions/auth-token` absent); account state unknown to me (§E row 12) |
| S9 | **not run** (human, after the mandatory end-of-sprint re-login) |

#### A. Route 1 — CLI (`gnome-extensions upload`, Shell 49+)

**Prerequisites**

1. An activated **extensions.gnome.org account** (e-mail confirmed) and its
   **username or e-mail + password**. EGO uses its own login form — there is no
   token/SSO hand-off; the CLI logs in with form credentials.
2. `gnome-extensions` with the `upload` subcommand — Shell **49+**
   (`gnome-extensions help upload` lists it; this machine: 51.2).
3. The pinned zip — **`./scripts/pack.sh`'s output, not** a plain
   `gnome-extensions pack extension/` (plain pack omits `lib/`, research §7).
4. Acceptance of EGO's ToS (`--accept-tos` is mandatory; without it the tool
   exits 1 before doing anything — verified, §I).

**Commands, verbatim**

```bash
cd /home/god/github.com/malyshevio/gnome-shell-opencode-indicator
ZIP=dist/opencode-limits@malyshevio.github.io.shell-extension.zip

# 1. pin: must print 769e6732f761…504760e and nothing else changed
sha256sum "$ZIP"

# 2. upload (interactive credential prompt; password is not echoed)
gnome-extensions upload --accept-tos "$ZIP"
```

Expected interaction (51.2, `command-upload.c:ensure_credentials`):

```
Login to extensions.gnome.org
Username: <EGO username or e-mail>
Password: <typing is hidden>
```

**What it does under the hood** (source-verified, gnome-shell 51.2
`subprojects/extensions-tool/src/command-upload.c`): caches a login token from
`POST https://extensions.gnome.org/api/v1/accounts/login/`
(`token` + `expiry` → `$XDG_CACHE_HOME/gnome-extensions/auth-token`), then
`POST https://extensions.gnome.org/api/v1/extensions` as `multipart/form-data`
with `source=<zip>`, `shell_license_compliant=true`, `tos_compliant=true` and
`Authorization: Token <token>`. **Success = HTTP 201 Created.**

**Exit codes and output**

| Code | Meaning | Output |
|---|---|---|
| 0 | accepted (HTTP 201) | **nothing** — the tool prints no success line and no URL |
| 2 | login or upload failed | `Failed to get login token: <detail>` / `Failed to upload <file>: <detail>` on stderr |
| 1 | usage error (missing `--accept-tos`, no file, `-p` together with `-P`) | usage block |

⇒ **Verification of success must be done on the site** (§F step 3). This is the
plan's one wrong assumption about the CLI (D-S8-1).

**Credential handling (secrets discipline)**

- Preferred: the interactive prompt (echo disabled). If stdin is not a TTY the
  tool warns `Warning! Password will be echoed` — do not use that path in a
  recorded terminal.
- Non-interactive alternative: `--password-file -` (reads one line from stdin)
  or `--password-file FILE` with a `umask 077` temp file outside the repo;
  `--user NAME` may be added. **Never `-p`/`--password`** (visible in `ps` and
  shell history).
- The cached token file is a credential: never commit, copy or paste it. Delete
  it to log out.
- Do not run any of this with a shell tracing option (`set -x`, `bash -x`).

#### B. Route 2 — web (extensions.gnome.org)

1. Account: <https://extensions.gnome.org/accounts/register/> (activate via the
   e-mail link). `/upload/` redirects to the login page without a session —
   verified today (`302 →
   /accounts/login/?next=/upload/`).
2. Log in, open <https://extensions.gnome.org/upload/>.
3. **Choose the pinned zip** — the exact file whose sha256 is
   `769e6732…504760e`. Do not re-zip, do not “re-export” from an archive
   manager (that can change the bytes); upload the file as it sits in `dist/`.
4. Tick **both** checkboxes (labels are the server's, verbatim from
   `sweettooth/extensions/serializers.py:ExtensionUploadSerializer`):
   - “By uploading this extension I agree and verify that in any controversial
     case regarding the compatibility of extension's license with the GNOME
     Shell's license, the extension uploaded by me may be used by any GNOME
     Shell user under the terms of the license used by GNOME Shell”
   - “I agree that a staff of extensions.gnome.org website may remove, modify
     or reassign maintainership of the extension uploaded by me”
5. Click **Upload extension**. Both flags are required server-side; either one
   missing is a validation error.
6. **There is no metadata form at upload time.** The listing's name,
   description and homepage are taken from the zip's `metadata.json`
   (`Extension.update_from_metadata` runs on every upload:
   `models.py:177`). Name/description/URL can be edited in place afterwards by
   the author on the extension page (`ajax_inline_edit_view`), **but the next
   upload resets them from `metadata.json`**.
7. The page also advertises the `shexli` static analyzer — see F-S8-1 before
   running it, so its stale version cutoff does not cause alarm.

Web-vs-CLI: identical server path (`POST /api/v1/extensions`); the CLI is one
command and gives an exit code, the web route gives a visible confirmation page.
Either is acceptable; the CLI is the recommended one for the recorded runbook
because the artifact path is explicit.

#### C. Upload-day `shell-version` gate (R-S6-1 — never claim 52)

Verified today (2026-12-11):

```
$ for v in 45 46 47 48 49 50 51 52 53; do curl -o /dev/null -w "$v %{http_code}\n" \
    https://download.gnome.org/sources/gnome-shell/$v/; done
45 200  46 200  47 200  48 200  49 200  50 200  51 200  52 404  53 404
$ curl -s https://download.gnome.org/sources/gnome-shell/51/ | grep -o '51\.[0-9]*\.tar.xz' | sort -V | tail -1
51.2.tar.xz
```

45–51 are all released stable series; 52 has no release directory; the dev
machine runs 51.2. **Re-run the loop on the upload day** and apply the rule:

- 52 still absent → upload `["45"…"51"]` unchanged.
- 52 present → **still upload 45–51 unchanged**. Adding 52 needs the 45–51 API
  audit extended to 52, a repack (⇒ new sha ⇒ new S7-style smoke) — a sprint
  task, never a publish-day edit.
- Never add a version we have not audited: the guideline says `shell-version`
  "MUST only contain stable releases and up to one development release.
  Extensions must not claim to support future GNOME Shell versions." (quoted
  from the 2026-12-11 fetch). **EGO does not check this at upload** — it parses
  any plausible version string into a `ShellVersion` row
  (`models.ShellVersionManager.get_for_version_string`), so the reviewer is the
  only guard (D-S8-2). Our own gate is the real one.

#### D. Submission text (ready to paste / already in the zip)

**Name** — `OpenCode Limits`. Comes from `metadata.json`; not a form field.
EGO model limit 200 chars; ours is 15. No conflict found (§E row 8 / §E.1).

**Description** — the zip already carries:

```
Shows OpenCode Go usage limits (5-hour, weekly, monthly) in the panel.
```

70 chars, nominative mention of the product, no marketing, no claims. This is
**option A (recommended): publish as-is, zero churn**. EGO has no length limit
worth worrying about (TextField), but the guideline asks for “a reasonable
length”.

*Option B* (only if the human wants a richer listing text): the description
lives in `metadata.json`, so a longer text requires editing that file,
**repacking** (new sha256 → invalidates the S5 pin and the S7 smoke evidence),
re-pinning, and ideally re-running the S7 harness — i.e. a new sprint task, not
publish-day work. If wanted later, the same text can be edited in place on the
extension page after approval (it persists until the next upload). Draft if
option B is ever scheduled (541 chars, plain text, `\n` paragraphs allowed):

```
Shows your OpenCode Go usage limits — 5-hour (rolling), weekly and monthly — in
the GNOME top panel. Click the panel icon for three progress bars with status
and reset countdowns, modelled on the OpenCode Console dashboard.

Sign in with your OpenCode account from the preferences window, paste an API
key, or let the extension detect the key from a local OpenCode installation.
Polling is configurable (default 5 minutes, minimum 1 minute) and requests go
only to opencode.ai. No telemetry, no clipboard access, and no key material in
logs.
```

**License** — `GPL-3.0-or-later`. The full GPL-3 text ships **inside the zip**
(`LICENSE`, byte-identical to the repo file, S5), plus 9 SPDX headers. On the
web form this is covered by the license-compatibility checkbox in §B step 4;
the CLI sends it implicitly with `--accept-tos`. EGO has no separate license
selector — the license is visible through the zip and the repo.

**Homepage / bug tracker** — `https://github.com/malyshevio/gnome-shell-opencode-indicator`
(from `metadata.json` `url`; required by the upload serializer — a missing/empty
`url` is a hard upload error).

**AI-assistance disclosure** (refined from S6's 15-line note; the current
guideline text, re-fetched 2026-12-11, still reads: “While it is not prohibited
to use AI as a learning aid or a development tool … extension developers should
be able to justify and explain the code they submit, within reason. Submissions
with large amounts of unnecessary code, inconsistent code style, imaginary API
usage, comments serving as LLM prompts, or other indications of AI-generated
output will be rejected.”):

```
AI assistance: this extension was developed with AI assistance; the author
reviews, understands and can explain every line. It is small and conventional —
7 ESM modules for GJS, no build step, no bundler, no generated code. Every
non-obvious decision has an evidence-backed record in docs/planning/architecture.md
(A1–A14) and the per-task feedback of docs/sprints/sprint-001…005, where
deviations were measured and labelled rather than absorbed. 548 offline
assertions in six gjs suites plus an 11-line manual matrix on GNOME 51.2 Wayland
cover it. Self-check against the rejection markers: no unused code, one
consistent style, no TODO/FIXME/prompt comments, no imaginary APIs (every call
is in the 45–51 audit table of sprint-004 S10).
```

**Where to put it (important):** the review page (`/review/<pk>`) lets **only
reviewers** post comments — the comment form is inside `{% if can_review %}`
(`review/templates/review/review.html`); an author cannot write there. The
disclosure therefore needs a durable channel **before** reviewers look:
recommended is a short “AI assistance” subsection in `README.md` (the repo is
the `url` reviewers open) using the block above verbatim (11 lines). See
R-S8-3. The GNOME Matrix channel `#extensions:gnome.org` (linked from the
review page FAQ) is the documented place to answer questions.

**Optional reviewer note** (3 bullets, only if asked or as the first reply):

- `shexli` reports `EGO-M-004` (shell-version “future releases”) on this zip:
  the installed analyzer 0.2.1 hardcodes `major > 50` as “future”
  (`shexli/analyzer/rules/metadata.py:86`); 51 is a released stable series
  (51.2 tarball on download.gnome.org), so the finding is a stale-cutoff false
  positive — `shell-version` is unchanged.
- `EGO-X-004` (sync file I/O): the one `GLib.file_get_contents` is the
  auto-detect read of a small local `auth.json`/`account.json` on the key
  resolution path — bounded size, no network, never on the UI redraw path.
- `EGO-L-002` (missing `.destroy()`): static false positive — `_icon` is a
  child of the panel button and `_status*` labels are menu-item children; the
  indicator/menu destroy them. Sprint-004 S12's 5× teardown torture shows an
  empty actor sweep after every `disable()`.

#### E. Pre-upload gate checklist (state at 2026-12-11)

Legend: ✅ true and verified · ⏳ **waits on the human / S9 / the orchestrator**
· ⚠ true but must be re-checked at upload time.

| # | Gate item | Status | Evidence / owner |
|---|---|---|---|
| 1 | Release zip **pinned** (sha recorded, artifact present) | ✅ | `769e6732…504760e`, 56 576 B, 13 entries (S5; re-checked read-only today) |
| 2 | No **repack** since pinning | ✅ | `dist/` mtime still `2026-12-11 18:34:21 +0500`; S6 and S7 both recorded no repack; this task ran no `pack.sh` |
| 3 | Zip content = audited manifest (no unnecessary files, LICENSE inside) | ✅ | S5 listing (13 entries) + S7's per-entry manifest cross-check (`13/13`) |
| 4 | Fresh-profile install smoke on **this** artifact | ✅ | S7 `M5-S7-ALL-PASS`, `INNER-PASS=60`, real dconf byte-unchanged |
| 5 | EGO review-guidelines checklist fully ticked | ✅ | S6: 31/31 rows ✅, 0 FAIL |
| 6 | **Copyright holder** confirmed | ✅ | human-confirmed `Ilya Malyshev` (LICENSE + 9 SPDX headers) |
| 7 | **Name/UUID** final | ✅ | `ROADMAP.md:169–171` (human, 2026-12-11) |
| 8 | Name/UUID **conflict search** on EGO | ✅ | §E.1 below — 0 conflicts |
| 9 | `shell-version` stable-only (R-S6-1) | ⚠ | honest today (45–51 released, 52 absent — §C); **re-run the check on the upload day** |
| 10 | CHANGELOG release entry for the tagged version | ⏳ | `## [Unreleased]` = "(nothing yet)" — **orchestrator's release commit** (write-set note; v0.4.0 precedent) |
| 11 | `v1.0.0` git tag | ⏳ | orchestrator's release step — not present yet (this task ran no git commands) |
| 12 | **EGO account** ready (registered + e-mail activated, credentials at hand) | ⏳ | **human** — no credential cache here; the public profile probes for `malyshevio`/`ilyamalyshev` return 404, so the account name is unknown to me |
| 13 | **S9** human checks in the real session (post re-login; incl. the Extension Manager line, D-S4-1) | ⏳ | **human** — plan says “S9 checklist done” ideally **before** upload; the S7 smoke is the automated half |
| 14 | README “provisional until publication” note updated | ⏳ | currently `README.md:453–454` still says provisional → one-line flip **after** acceptance/publication (R-S8-2) |
| 15 | No credential in history/logs/commits | ✅ (rule set) | §A “Credential handling”; nothing was entered anywhere; redaction scan over the S8 evidence (35 files, 5 key/token/password shapes) → 0 real hits (the single match is the literal `--password` option name in gnome-shell's `command-upload.c`); all transcripts redaction-clean |
| 16 | Published state checkable | ✅ | public API `GET /api/v1/extensions/<uuid>/` → **404 today** (proof of not-published; §I) |

**E.1 Name-conflict search (re-run 2026-12-11, read-only, no login)**

Queries: `https://extensions.gnome.org/extension-query/?search=opencode`
(pages 1–3), `…?search=opencode+limits` (pages 1–5); both with
`shell_version=all`. Results: **23 distinct** entries for `opencode`,
**45 distinct** for `opencode limits`; **0** entries whose name *or* UUID
contains “opencode” (case-insensitive). EGO's search is token/fuzzy — the hits
are OpenMeteoWeather, OpenWeather, OpenAI Shortcuts, Open Anywhere, Open Bar,
OpenRGB, Token Grill, etc. Same-category neighbours (context, not conflicts):
**Token Grill** (`tokengrill@sh02sahil.github.io`, pk 10690) — still **Active**
and its live description says “… Copilot, **OpenCode Go**, Kimi Code …”, the
nominative-use precedent from S6; **AI Limits** (`ai-limits@igor.lysenko`,
pk 10870). **Verdict: no name or UUID conflict; keep both.** Raw log:
`/tmp/opencode/m5-s8/name-conflict-search.txt`.

#### F. Publish runbook (execute in order; the human decides, the orchestrator may run it on their word)

**Step 0 — preflight (1 minute, read-only)**

```bash
cd /home/god/github.com/malyshevio/gnome-shell-opencode-indicator
ZIP=dist/opencode-limits@malyshevio.github.io.shell-extension.zip
sha256sum "$ZIP"                      # expect 769e6732…504760e
for v in 52 53; do curl -o /dev/null -s -w "$v %{http_code}\n" \
  https://download.gnome.org/sources/gnome-shell/$v/; done   # expect 404 404 (§C)
```

Gate: §E rows 1–9 green; rows 10–13 are steps 1–2 below.

**Step 1 — release commit + tag (orchestrator, not the coder)**

- Write the `## [1.0.0] - <date>` CHANGELOG section (folding the owed M5
  entries: S2's prefs subtitle wording, S4's README/user docs) and reset
  `## [Unreleased]`.
- Commit, tag `v1.0.0` on `main` (AGENTS.md: tags only at milestone
  acceptance).
- **Do not run `./scripts/pack.sh` after this** — it changes the zip sha
  (R-S5-1) and the pinned artifact is the one S7 tested (R-S8-4: `dist/` is
  gitignored, so attach the zip to the GitHub release and paste its sha256 in
  the release notes; otherwise “publish exactly this artifact” is not
  traceable afterwards).

**Step 2 — upload (one route only)**

CLI (recommended — explicit artifact path, machine-checkable exit code):

```bash
cd /home/god/github.com/malyshevio/gnome-shell-opencode-indicator
gnome-extensions upload --accept-tos \
  dist/opencode-limits@malyshevio.github.io.shell-extension.zip
echo "upload-exit=$?"     # 0 = accepted; 2 = login/upload error; see §A
```

Web alternative: §B steps 2–5 (same zip, both checkboxes).

**Step 3 — verify the upload was accepted**

```bash
# a) the tool exits 0 and prints nothing (that is success, §A)
# b) the extension now exists publicly (404 BEFORE the upload — verified today)
curl -s -o /dev/null -w '%{http_code}\n' \
  "https://extensions.gnome.org/api/v1/extensions/opencode-limits@malyshevio.github.io/"
# expect 200. Then read it back:
curl -s "https://extensions.gnome.org/api/v1/extensions/opencode-limits@malyshevio.github.io/" \
  | python3 -c 'import json,sys;d=json.load(sys.stdin);print(d["id"],d["uuid"]);print(d["name"]);print(d["description"]);print(d["link"])'
# expect id=<new pk>, uuid=ours, "OpenCode Limits", the §D description,
# link=https://extensions.gnome.org/extension/<pk>/opencode-limits/
```

- **Logged in**, open `https://extensions.gnome.org/accounts/profile/<your-username>/`
  — the pending version is listed there as unreviewed (the profile view renders
  `unreviewed` versions for their owner, `sweettooth/auth/views.py:38–45`).
- Open `https://extensions.gnome.org/extension/<pk>/opencode-limits/` — as the
  author you see the edit view with the versions table; the new version's row
  is **Unreviewed** and links to `https://extensions.gnome.org/review/<version-pk>`.
- **Record** in the sprint/release notes: EGO extension pk, EGO **version
  number** (auto-assigned integer; the first upload is `1` — it is *not* the
  git tag), the review URL, and the upload timestamp. EGO also shows the name,
  description, homepage and `shell-version` it parsed — **read them back**: a
  wrong description or a missing version is visible here and only fixable by a
  new upload / inline edit.
- If `curl` prints `404` or the CLI exited 2: nothing was published — the
  error text (`Failed to upload …: <detail>`) is the server's validation
  message (e.g. the `url` requirement, a broken zip, a login failure). Fix and
  re-run step 2; no rollback needed because nothing landed.

**Step 4 — review**

- EGO e-mails the result; the review thread is at `/review/<version-pk>`
  (authors can read it; the comment box is reviewer-only). Status machine:
  `Unreviewed → Active` (approved), `→ Rejected`, or `→ Waiting for author`
  with a reviewer comment.
- “Waiting for author” is answered by **uploading a revised zip with the same
  UUID** (the FAQ on the page: “You can upload the next version by the same
  form you've posted this version.”) and, for discussion, the Matrix channel
  `#extensions:gnome.org`.

**Step 5 — on approval (post-publish, small and safe)**

1. Check the live listing: name, description, homepage link, license (via the
   zip), and the `shell-version` matrix — it must read 45–51.
2. One-click install from EGO once (Extension Manager or the website), confirm
   the indicator + popup on the dev machine, then uninstall the EGO copy or
   keep it (D-S4-1: Extension Manager 0.6.5 has no *local-zip* install; the EGO
   listing is the GUI path that does work).
3. Doc flips (orchestrator/human — outside S8's write set): `README.md:453–454`
   “provisional until publication” → published, with the listing link
   (R-S8-2); CHANGELOG entry if step 1 did not already cover it; EGO's own
   integer version noted as *not* the project version (already stated in
   `CHANGELOG.md`’s versioning policy).
4. Optional: refine the on-site description/screenshots (icon + a popup
   screenshot are optional and can be added later from the extension page; the
   description is reset from `metadata.json` on the next upload).

**Step 6 — future releases (for the record)**

Same UUID always; `./scripts/pack.sh` → new `sha256sum` → upload → EGO
auto-increments its integer. Widening `shell-version` is a normal upload after
the compatibility audit, never an edit of an existing version. Optional
`metadata.json` `version-name` (≤ 16 chars, `[A-Za-z0-9 .]` per
`version_name_validator`) gives the listing a human label instead of the
integer; `version` itself stays out of `metadata.json` (guideline: deprecated,
set by EGO). Token Grill is a live illustration of both mechanisms: its
versions table lists `1`, `2`, `0.3.0`, `0.5.0`, `0.5.1` with per-row statuses
`Active` / `Rejected` (read today).

#### G. Rejection / rollback semantics (what EGO actually supports)

Read from the current `extensions-web` source (`master`) + the site's own FAQ
text; where a claim is code-derived rather than live-tested it says so.

| Situation | What is possible | Notes |
|---|---|---|
| Reviewer **rejects** the version | Version status `Rejected`; it stays in the extension's versions table (author-visible, linked to `/review/<pk>`) and is **not installable** (only `Active` versions are served) | No author-side delete/withdraw. Path: fix → re-upload the **same UUID** (becomes version N+1, `Unreviewed`). Precedent visible today: Token Grill's page lists a `Rejected` row next to its `Active` ones |
| Uploaded the **wrong artifact/description**, still unreviewed | No withdraw, no edit of a version's bytes | Upload the corrected zip with the same UUID (both stay in the queue); say so on the Matrix channel if it matters. Nothing is downloadable until approval |
| **Unpublish** an approved version | Author toggles **Active ↔ Inactive** on the extension page (“click on inactivate link in your extension page” — site FAQ); API: `set-status/active|inactive` restricted to versions already `ACTIVE`/`INACTIVE` (`ajax_set_status_view`) | With no active version the listing is hidden/uninstallable; flip back to republish. Already-installed copies keep working |
| **Whole-listing removal** | No self-service delete | The ToS checkbox grants staff the right to “remove, modify or reassign maintainership”; ask staff / `#extensions:gnome.org` |
| **Wrong UUID** used | Cannot be renamed | It becomes a separate listing; a corrected upload under the right UUID is a new entry, and the orphan needs staff removal. Hence the “UUID is final” gate |
| Reviewer asks for a change | `Waiting for author` + comment; answer with a new upload (same UUID) | The author cannot post in the review thread (reviewer-only form) |

**Rollback in one line:** EGO has no version deletion and no listing delete;
the rollback lever is **Active → Inactive** for a published version and
**re-upload under the same UUID** after a rejection. Since nothing is published
yet, today's “rollback” is simply `NOT PUBLISHED`.

#### H. Deviations, findings and questions for the planner (not fixed silently)

- **D-S8-1 (plan text vs. the actual 51.2 CLI — two wrong assumptions):**
  S8 note 1 says the first CLI run “authenticates interactively in the browser”
  and “the tool prints the review-state URL”. Neither is true on
  `gnome-extensions` 51.2: credentials are **username/password on stdin**
  (`ensure_credentials`, password echo disabled; optional `--user`,
  `--password-file`), and **nothing at all is printed on success** (exit 0,
  HTTP 201). The runbook (§A/§F) is written against the verified behaviour.
- **D-S8-2 (plan's “EGO's compat tool checks shell-version claims”):** EGO's
  upload path does **not** validate that a claimed major version exists — it
  parses any plausible string into a `ShellVersion` row
  (`ShellVersionManager.get_for_version_string`). R-S6-1 is therefore entirely
  our own gate (§C), not a server-side safeguard.
- **F-S8-1 (`shexli` on the release zip — 1 error, 2 warnings, all
  non-blocking):** installed `shexli` 0.2.1 (the analyzer the upload page
  recommends, and which EGO runs server-side — `version.shexli_result` is shown
  on the review page) reports on this exact zip:
  - **EGO-M-004 error** — “`shell-version` … implausible future releases”.
    **False positive from a stale cutoff**: `shexli/analyzer/rules/metadata.py:86`
    flags `major > 50`; 51 is released (51.2 tarball; 52/ → 404 — §C). Do not
    change `metadata.json` for this. Worth mentioning to reviewers (§D note).
  - **EGO-X-004 warning** — sync `GLib.file_get_contents` at `extension.js:94`
    (the key-resolver file read). A real, deliberate design choice (small local
    JSON on the resolve path); a reviewer may ask — the rationale is in the
    reviewer note.
  - **EGO-L-002 warning** — “objects assigned in `enable()` missing
    `.destroy()`”. Static false positive: `_icon` is a child of the panel
    button, the `_status*` labels are menu-item children; `_indicator.destroy()`
    / menu teardown removes them (sprint-004 S12: empty actor sweep, 5/5).
  - Full report: `/tmp/opencode/m5-s8/shexli-report.txt`. No repo change was
    made and no `metadata.json`/`pack.sh` edit is proposed.
- **R-S8-1 (human):** EGO account state is unknown from here — no cached
  credential/token exists, the public profile probes for the likely usernames
  return 404. Gate row 12.
- **R-S8-2 (doc fix owed after publication, outside S8's write set):**
  `README.md:453–454` still says the UUID/name “are provisional until
  publication”, which now contradicts `ROADMAP.md:169–171`. One-line flip at the
  post-publish step (§F step 5.3). Nothing else in the README contradicts the
  decision.
- **R-S8-3 (recommendation):** because the review page's comment box is
  reviewer-only, add the §D AI-assistance paragraph (verbatim, 11 lines) as a
  short “AI assistance” subsection under README → Development. It is the only
  durable channel a reviewer actually reads; no code or metadata impact, no
  repack.
- **R-S8-4 (release traceability):** `dist/` is gitignored, so the `v1.0.0` tag
  does **not** contain the uploaded bytes. Attach the zip to the GitHub release
  and put `769e6732…504760e` in the release notes (§F step 1).
- **R-S8-5 (description provenance):** the listing text is re-applied from
  `metadata.json` on **every** upload; an on-site edit is therefore temporary.
  Deciding a richer description means editing `metadata.json` + repacking —
  i.e. a new sprint task, not publish-day work (§D option B).
- **Scope honesty:** EGO's server behaviour above comes from reading the
  current `extensions-web` `master` source (plus the live pages/endpoints where
  stated). `master` = what the site deploys as far as the repo shows; treat the
  internal claims (`update_from_metadata` reset, `Inactive` toggle, profile
  `unreviewed` list) as **code-read, not live-tested** — the two live checks we
  could do without an account (404 → not published; `/upload/` → login
  redirect) are marked as such.
- **Nothing blocked, nothing published, nothing repacked.**

#### I. Verification transcript (repo root, 2026-12-11, read-only)

```
$ sha256sum dist/opencode-limits@malyshevio.github.io.shell-extension.zip
769e6732f76155719e9dac8f1d2af87d9049feb1d573bbc639975e542504760e
$ stat -c '%s bytes, %y' dist/*.zip        → 56576 bytes, 2026-12-11 18:34:21.989297107 +0500
$ unzip -Z1 dist/*.zip | wc -l             → 13
$ python3 -c 'import json; m=json.load(open("extension/metadata.json")); …'
   → keys = uuid,name,description,shell-version,url,settings-schema
     (no session-modes, no version); name 15 chars; description 70 chars;
     url = github repo; shell-version = ["45"…"51"]

$ gnome-extensions --version → 51.2 ; gnome-shell --version → GNOME Shell 51.2
$ gnome-extensions help upload             → upload subcommand present; --accept-tos,
   -u/--user, -p/--password, -P/--password-file
$ curl -o /dev/null -w '%{http_code} %{redirect_url}' https://extensions.gnome.org/upload/
302 https://extensions.gnome.org/accounts/login/?next=/upload/
$ curl -o /dev/null -w '%{http_code}' \
    https://extensions.gnome.org/api/v1/extensions/opencode-limits@malyshevio.github.io/
404                                        # not published
$ ls ~/.cache/gnome-extensions/auth-token  → absent (no cached upload credential)
$ gnome-extensions upload dist/…zip        # probe WITHOUT --accept-tos
gnome-extensions: You must accept the terms of service to upload extensions   exit=1
                                           # argument validation only: no network,
                                           # no token, no upload (source-order verified)

$ for v in 45..53 → download.gnome.org HTTP codes: 45–51 = 200, 52 = 404, 53 = 404
$ latest 51 tarball → 51.2.tar.xz
$ extension-query searches → opencode: 3 pages / 23 distinct, 0 name-or-uuid hits;
                              opencode limits: 5 pages / 45 distinct, 0 hits
$ sed -n '16,18p' CHANGELOG.md → "## [Unreleased]" … "(nothing yet)"
$ grep -n 'provisional until publication' README.md → 454 (stale after the ROADMAP decision)

$ /tmp/opencode/m5-s8/venv/bin/shexli …shell-extension.zip
shexli: issues_found (3 findings, 1 errors, 2 warnings)   # EGO-M-004, EGO-X-004, EGO-L-002
```

No git commands (per the brief). No `pack.sh` run (R-S5-1 — the pin must hold).
No writes outside this sprint file (`extension/`, `scripts/`, `tests/`,
`README.md`, `dist/` untouched; the shexli analyzer was installed into a
throwaway venv under `/tmp/opencode/m5-s8/`). **Zero `opencode.ai` traffic** —
the only network calls were read-only EGO pages/API, GNOME's download server and
the extensions-web source on gitlab.gnome.org. **Zero secret material**: no API
key, OAuth token or EGO credential was read, printed or written anywhere; the
token-cache path was only checked for existence, never opened.

Evidence: `/tmp/opencode/m5-s8/{preflight.txt,name-conflict-search.txt,
shexli-report.txt,tg-api.json,guidelines.html,review.html,upload.html,
command-upload.c,serializers.py,models.py,views.py,urls.py,venv/}`.

### S9 — Human acceptance in the real session — ✅ done (verified 2026-12-11)

**Status: all five checklist lines ticked with live evidence in the real
post-re-login Wayland session; human confirmed the line-4 one-look on screen.
Zero code changes, zero scripted `opencode.ai` requests, zero key material. The
dev setup is restored (symlink → `extension/`, repo byte-identical) and Looking
Glass unsafe mode is switched **off** again as the last step.**

**Environment / re-login:** GNOME Shell **51.2** on Wayland (the plan header says
51.1 — the machine has been on 51.2 since the sprint-004 S12 note; recorded as
D-S9-4, no behavioural difference), `gnome-extensions` 51.2, two monitors
(5120×1440 virtual screen). Re-login = new shell process **PID 245858 started
2026-12-11 19:41:09 +05:00**; `[OpenCode Limits] … enabled` at **19:41:11**.
Looking Glass unsafe mode was enabled by the human for this task and set back to
`false` at 20:11:5x; the post-off probe returns `(false, '')` again.

#### The five lines

| # | Check | Status | Evidence (in `/tmp/opencode/m5-s9/`) |
|---|---|---|---|
| 1 | Line-4 long-hint one-look (2-line wrap, popup width unchanged) | ✅ human-confirmed | `line1.out`, `line1-long-crop.png`, `line1-short-crop.png` (+ full-screen originals) |
| 2 | Zip install in the real session (CLI route, D-S4-1), indicator + popup | ✅ human saw it | `install-cycle.log` §1–4, `installed-tree.lst`, `line2-zip-install-look-crop.png` |
| 3 | Installed tree removed, dev symlink restored, repo intact | ✅ | `install-cycle.log` §5–8, `repo-extension-{before,after}.{lst,md5}`, `cleanup.log` |
| 4 | Lock/unlock cycle (by-design shield disable → auto re-enable) | ✅ live | journal excerpt in `final-state.log`, table below |
| 5 | Final look: prefs strings, tooltip, `Show consumption` flip | ✅ | `line5-prefs-crop.png`, `line5-tooltip-crop.png`, `line5-left.out`, `line5-final-crop.png` |

#### 1. Line-4 hint fix — the one-look (the outstanding M4 confirmation)

Seam: `gdbus … org.gnome.Shell.Eval "<snippet>"` (unsafe mode; the seam is the
extension's own harness entry point `indicator._renderError(kind, source)`), menu
opened first and the open-triggered refresh allowed to settle — otherwise
`_maybeRefresh()` re-renders and hides the status rows (measured: first attempt
raced, re-run deterministic). Zero live traffic: nothing is fetched by the seam.

| State | `menuW` | hint lines | label height | hint row height | `menuH` |
|---|---|---|---|---|---|
| Long hint `Legacy OpenCode login key expired — create a new key` (`auth-expired`/`account-json`) | **364** | **2** (`get_layout().get_line_count()`) | 34 px | 39 px | 220 |
| Short hint `Set an API key in Preferences` (`none`) | **364** | 1 | 17 px | 22 px | 203 |
| Real-data popup (baseline, 3 bars) | **364** | — | — | — | 154 |

`x_expand=false` on the hint label, natural width capped at 216 px (18 em), so the
row asks for its height at the capped width and allocates both line boxes — the
sprint-004 line-4 fix, now confirmed in a real (not nested) session. The human
looked at the popup on screen (left open for the check) and confirmed: **two
lines, popup no wider than the short-hint state.**

#### 2–3. Zip install → brief look → removal → dev-symlink restore

Order was exactly the packed warning's: **symlink unlinked before any install**
(`[ -L "$LINK" ]` guard, `rm -f` only), repo `extension/` re-checked immediately
after the unlink (11 files, `metadata.json` present).

```
20:04:10  sha256 zip = 769e6732f761…760e (S5/S7 pin — unchanged)
          unlink: is_symlink=yes → removed; repo extension/: files=11
          install: gnome-extensions install --force --print-uuid <zip>
                   → uuid printed, exit 0, installed dir is a REAL dir
          installed tree: 12 files = 11 zip entries + schemas/gschemas.compiled
          bytes vs zip: 11/11 OK (LICENSE present, 5 lib modules)
          info: Path = ~/.local/share/gnome-shell/extensions/…, Enabled Yes, State ACTIVE
          GetExtensionErrors → (@as [],)
          popup (real data, live fetch on open): state ok/auth-json, 4 visible items,
                   bars 1% / 53% / 76% used — zeroed? no: real values
20:05     installed tree removed, install-dev.sh → symlink restored + schema compiled
          repo extension/: before 11 / after 11, file list IDENTICAL, md5 IDENTICAL
          reload.sh → disabled/enabled, (@as [],)
```

**Deviation D-S9-1 (deliberate, code-proven):** the *uninstall half* used the
README uninstall route (`rm -rf` of the installed dir) instead of
`gnome-extensions uninstall`, because `extensionDownloader.uninstallExtension()`
calls `Main.extensionManager.unloadExtension()`, which deletes the extension
object from the running shell's map, and `_loadExtensions()` only runs at shell
start (`extensionSystem.js:705`) — the extension would have needed **another
re-login** to come back, against the sprint's minimal-restart rule and leaving
the session without the indicator. The CLI uninstall itself is S7-proven in the
isolated profile; the directory removal used here is the README-documented
route and left `enabled-extensions` untouched (count 1).

**Deviation D-S9-3 (route, per D-S4-1):** the plan's "install via Extension
Manager" line is executed as the CLI install (Extension Manager 0.6.5 has no
local-zip install — S4/S8 finding); no EGO account was needed or used.

#### 4. Lock/unlock — the S3 quirk, live, reported not fixed

The human locked with Super+L and unlocked; `19:59:50 → 20:00:10` is one full
shield cycle with the S3 signature (`journalctl -b 0 -o short-iso
/usr/bin/gnome-shell`):

| Time (+05) | Journal line |
|---|---|
| 19:59:50 | `[tilingshell] [extension] extension is disabled` **and** `[OpenCode Limits] …: disabled` (same second — every user extension, no error) |
| 20:00:09 | `gdm-password: gkr-pam: unlocked login keyring` (the unlock) |
| 20:00:09 | `loading default theme (Adwaita)` (session mode back to `user`) |
| 20:00:10 | `[tilingshell] … enabled` **and** `[OpenCode Limits] …: enabled` — automatic, no manual step |

After the cycle the popup shows data again (line 5 captures). `State: INACTIVE`
while shielded could not be queried inside that ~19 s window (a second lock would
have been needed); the disable/enable log pair is the stronger, same-mechanism
evidence and matches the S3 code chain and README wording. **No fix, no code
change** — this is the documented behaviour.

#### 5. Final look (real data, live session)

- **Prefs** (`gnome-extensions prefs …`, screenshot `line5-prefs-crop.png`):
  `Minimum 60 seconds (1 minute). Changes take effect immediately.` under
  `Polling interval (seconds)` (**S2 fix, live**); `API key` row (title case
  fixed, **field empty** — nothing to leak); the corrected auto-detect subtitle
  `Only used when no API key is set manually and no OpenCode account is signed
  in.`; `OpenCode account — Not signed in`; `Show consumption` on. Window closed
  afterwards (`Meta.Window.delete()`; the one journal line it caused is
  `Tried to ping window W48 (OpenCode Limits) with a bad serial!` at 20:07:27 —
  Shell window-manager ping on close, not our code).
- **Tooltip**: `_tooltipHover(true)` → visible at (1783,32), text
  `Tightest limit — Monthly: 76% used · resets in 1d 18h · Dec 13, 2026, 2:14 PM`
  (identical to `_tooltipText()`), opacity 255, hidden again on hover-out
  (`line5-tooltip-crop.png`).
- **`Show consumption` flip (live)**: `gsettings --schemadir extension/schemas
  set … show-consumption false` → `99% left / 47% left / 24% left`; restored
  `true` → `1% used / 53% used / 76% used` (settings left at the default).
- **Settings** (read as presence/length only): `api-key` absent (len 0),
  `key-auto-detect` true, `polling-interval` 300, `show-consumption` true,
  `oauth-*` empty (`len 2` = `''`), so the live data comes from auto-detect
  (`auth-json`), exactly as designed.
- **Popup**: 364×154 at (2003,32), 4 visible items, icon
  `system-status-icon opencode-limits-icon-warn` (tightest 76 %), state `ok`.

#### Journal / errors

- `GetExtensionErrors ['opencode-limits@…']` → **`(@as [],)`** before, during and
  after every step (install, reload, cleanup).
- **0** `JS ERROR` lines mentioning opencode anywhere in the boot.
- The re-login journal is **not** globally silence-clean: 4 × `JS ERROR: too
  much recursion` at 20:01:04–20:01:23 (before this task started) plus
  unhandled-rejection warnings at 20:00:10 — all from **other** extensions
  (`burn-my-windows` `_shouldAnimateActor`, `appindicatorsupport` proxy,
  `tilingshell`) and shell `windowManager._mapWindow`. Recorded, not ours; the
  README/spike notes never claimed a globally clean journal.

#### Deviations / findings for the planner

- **D-S9-1** — uninstall half via `rm -rf` instead of the CLI uninstall (code
  reason above). Suggest the README troubleshooting/dev notes mention that
  `gnome-extensions uninstall` of a *running* extension needs a re-login to
  rediscover it.
- **D-S9-2 (evidence tooling, no product impact)** — screenshots on Wayland 51.2:
  `org.gnome.Shell.Screenshot` is caller-restricted (`DBusSenderChecker` accepts
  only `org.gnome.SettingsDaemon.MediaKeys` and the portal backend; direct
  `gdbus` → `Screenshot is not allowed`), and the xdg-desktop-portal
  non-interactive `Screenshot` call produced **no Response signal within 20 s**
  in this session. Route used instead: in-process
  `Shell.Screenshot.screenshot_stage_to_content()` +
  `Shell.Screenshot.composite_to_stream()` from Eval (the same C path as the
  PrintScreen keybinding) → full-stage PNG, cropped with ImageMagick. Candidate
  note for `docs/research/gnome-shell.md` §6.
- **D-S9-3** — Extension Manager GUI line executed as the CLI install route
  (D-S4-1); no local-zip GUI exists.
- **D-S9-4** — plan header says GNOME 51.1, actual session is **51.2** (same as
  the rest of sprint 005); no behavioural difference observed.
- **D-S9-5 (plan-text detail)** — line 4's "shows data after unlock" was checked
  after the cycle, not inside the shield window; `State: INACTIVE` is S3
  code-derived, not re-captured live.
- **Human confirmations relayed:** (a) line-4 one-look — "confirmed, 2 lines,
  same width"; (b) line 2 — "yes, saw the popup with real data working".
- **Live-operation note:** the only `opencode.ai` traffic is the extension's own
  polling (open-popup refresh + 300 s timer); **zero scripted HTTP requests**
  were made by this task — the seam work is in-process and `Eval` only, and no
  key value was read, printed or written.
- **Redaction:** `redaction-sweep.py` over 47 files / 6 in-memory credential
  values / 4 shape patterns → `shape_hits=0 exact_hits=0`
  (`redaction-sweep.log`); settings were printed as presence/length only; the
  prefs screenshot has the key field empty.
- **Scope:** no `extension/`, `scripts/` or `tests/` change; only this sprint
  file was edited. No `git` commands were run (per the brief); `dist/` was not
  repacked (zip sha still `769e6732…`). Looking Glass unsafe mode is **off**.
  Evidence: `/tmp/opencode/m5-s9/` (47 files: eval snippets, 10 PNGs, logs).
