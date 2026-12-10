# AGENTS.md — gnome-shell-opencode-indicator

Instructions for AI agents working in this repository. This file is the source of
truth for workflow, conventions, and constraints.

## Project

A GNOME Shell extension that shows **OpenCode Go usage limits** in the top panel:

- A panel indicator; on click it opens a popup with **three progress bars** —
  remaining 5-hour (rolling), weekly, and monthly limit — with status and reset
  countdown, visually close to the OpenCode Console dashboard.
- A preferences window (GTK4/libadwaita): API key entry, auto-detection of the
  key from a local OpenCode installation, polling interval, display options.
- Targets **GNOME Shell 45–51** (ESM/GJS), Wayland and X11, UI in English.

## Current phase

**Phase 3 — implementation.** Research is complete and signed off; see
`ROADMAP.md` for milestones. Phase order:

1. Research the OpenCode platform/API — ✅ `docs/research/opencode-api.md`
2. Research GNOME Shell extension capabilities — ✅ `docs/research/gnome-shell.md`
3. Implementation sprints — ⏭️ next, via the workflow below (`/sprint`)

## Workflow

Three roles run as subagents (`.opencode/agents/`), orchestrated by the primary
agent. Run one full cycle with the `/sprint` command, or invoke roles manually.

| Role | Agent | Owns (writes) | Reads |
|---|---|---|---|
| Planner | `planner` | `ROADMAP.md`, `docs/planning/**`, `docs/research/**` | everything |
| Sprint planner | `sprint-planner` | `docs/sprints/**` | everything |
| Coder | `coder` | `extension/**`, `scripts/**`, `tests/**` | everything |

### Cycle

1. **Plan** — `planner` turns research and user goals into `ROADMAP.md`
   milestones, each with acceptance criteria.
2. **Sprint plan** — `sprint-planner` converts the next milestone into
   `docs/sprints/sprint-NNN.md`: ordered tasks with target files, acceptance
   criteria, verification steps, and risks.
3. **Implement** — `coder` executes tasks in order and marks them done in the
   sprint file.
4. **Verify** — `planner` checks deliverables against acceptance criteria,
   records the verdict in the sprint file, updates `ROADMAP.md`.

### Rules

- Subagents get full context from the orchestrator: goal, task IDs, file paths.
- Scope changes never happen silently: the coder files issues back to planning
  instead of editing `ROADMAP.md` or a sprint plan.
- The orchestrator raises blocking questions to the human immediately —
  never guess product decisions.
- Research docs are updated when reality contradicts them; mark unverified
  claims as **unverified**.

## Conventions

- Plain JavaScript ESM for GJS. **No build step, no bundler.** `./scripts/pack.sh`
  must produce an audited, installable zip at any time (it ships
  `extension/lib/` via `--extra-source`; plain `gnome-extensions pack extension/`
  omits `lib/` since M2 and is not sufficient).
- GNOME Shell ESM imports (`gi://…`, `resource:///org/gnome/shell/…`);
  `extension.js` default-exports a class extending `Extension`; `prefs.js`
  default-exports `ExtensionPreferences`.
- Support GNOME Shell **45–51**: no API newer than 45 without a version gate,
  and check `docs/research/gnome-shell.md` for per-version notes.
- UI strings in English, structured so gettext can be added later.
- Secrets: never log or print API keys, never write them outside GSettings;
  redact keys in diagnostics and bug reports.
- Networking: requests only to `opencode.ai` endpoints listed in
  `docs/research/opencode-api.md`; timeouts on every request; no polling more
  often than once per minute (default: 5 minutes).

## Development loop — minimize session restarts

Prefer, in order (verified commands live in `docs/research/gnome-shell.md` and
`scripts/`):

1. Extension reload via `scripts/reload.sh` (disable/enable).
2. Nested shell session for changes that break the shell.
3. Full session re-login only as a last resort.

Logs: see the "Dev loop" section of `docs/research/gnome-shell.md`.

## Definition of done

- Acceptance criteria of the task are met and verified as the sprint plan says.
- Works on GNOME Shell 45–51 on Wayland and X11 (or the task states which
  versions it touches).
- No API key material in logs, screenshots, or committed files.
- Sprint file checkboxes and status are up to date.

## Versioning & commits

- **Semantic Versioning** ([semver.org](https://semver.org)): `vMAJOR.MINOR.PATCH`
  git tags on `main`. Pre-1.0, the milestone drives `MINOR` (M1 → `v0.1.0`).
  `v1.0.0` = first public release. `CHANGELOG.md` (Keep a Changelog format) is
  updated with every user-visible change; EGO's integer `version` is separate.
- **Conventional Commits** ([conventionalcommits.org](https://www.conventionalcommits.org/)):
  `type(scope): summary` — types: `feat`, `fix`, `docs`, `refactor`, `test`,
  `chore`, `build`, `ci`. Scope = area (`schema`, `indicator`, `prefs`, `api`,
  `scripts`, `research`, `sprint`). Imperative mood, ≤ 72-char subject; body
  explains *why* when it isn't obvious.
- Commit per completed, verified unit of work (usually one sprint task = one
  commit). Never commit secrets, test data, or build artifacts
  (`dist/`, `*.compiled` are gitignored).
- Tag `vX.Y.Z` only at milestone acceptance (planner verdict pass).

## Source of truth

| Document | Content |
|---|---|
| `docs/research/opencode-api.md` | API contract, auth, key sources — verified |
| `docs/research/gnome-shell.md` | Platform facts, dev loop, gotchas — verified |
| `ROADMAP.md` | Milestones and acceptance criteria |
| `docs/sprints/` | Active sprint plans and verdicts |
| `docs/planning/architecture.md` | Architecture decisions |

Verified research beats assumptions; assumptions must be labeled.
