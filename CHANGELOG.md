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

### Added

- GSettings schema `org.gnome.shell.extensions.opencode-limits`
  (`api-key`, `polling-interval`) — sprint 001, task S1.
- Project planning: `AGENTS.md` (workflow: planner / sprint-planner / coder),
  `README.md` (goals, project map), `ROADMAP.md` (milestones M1–M5).
- Verified research: `docs/research/opencode-api.md` (usage API, auth sources,
  OAuth discovery), `docs/research/gnome-shell.md` (GNOME Shell 45–51 platform
  facts, dev loop, gotchas).
- OpenCode workflow: `.opencode/agents/{planner,sprint-planner,coder}.md`,
  `.opencode/commands/sprint.md`.
- Sprint plan `docs/sprints/sprint-001.md` (M1 scaffold).
