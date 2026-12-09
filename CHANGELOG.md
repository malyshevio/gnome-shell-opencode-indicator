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
