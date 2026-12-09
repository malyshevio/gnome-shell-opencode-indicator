---
description: Run one full workflow sprint cycle (sprint plan → implement → verify) for the OpenCode limits extension
agent: build
---

Run one complete sprint cycle for this repository, following `AGENTS.md`:

1. **Orient** — read `ROADMAP.md` and the newest file in `docs/sprints/` to
   find current state and what is next. Read `docs/research/*.md` for the
   facts the work depends on.
2. **Sprint plan** — use the `sprint-planner` subagent to create (or continue)
   `docs/sprints/sprint-NNN.md` for the next unfinished milestone. Pass the
   milestone ID, its acceptance criteria from `ROADMAP.md`, and the relevant
   research file paths in the prompt.
3. **Implement** — for each task in order, use the `coder` subagent with the
   task ID and its verification step. Collect each report: verified results,
   blockers, scope issues. Do not start a dependent task before its
   dependency is verified.
4. **Verify** — use the `planner` subagent to check deliverables against the
   milestone's acceptance criteria and record the verdict in the sprint file;
   update `ROADMAP.md` status.
5. **Report** — summarize to the user: what was done, what was verified and
   how, blockers, and the next milestone. Ask the human about any product
   decision that blocked progress — never guess.

If research is missing for a task, stop and run the planning step first. If
`$ARGUMENTS` names a milestone or task ID, restrict the cycle to it.
