<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Agent skills

### Issue tracker

Issues and specs are tracked as local markdown files under `.scratch/`. See `docs/agents/issue-tracker.md`.

### Domain docs

Single-context layout (`GLOSSARY.md` and `docs/adr/` at the repo root). See `docs/agents/domain.md`.

### Architecture & boundaries

Vertical features under `src/features/<feature>/` (Next.js 16 App Router, RSC + DAL + Server Actions + Drizzle). See `docs/agents/architecture.md`.

### Antigravity workflow & subagents

Follow `docs/agents/workflow.md` on **every** multi-file feature — both via `/grill-with-docs` → `/to-spec` → `/to-tickets` → `/implement`/`/implement-spec` **and** on planning or direct free-form feature requests:

- **Plan & align in `.scratch/`**: dispatch `codebase-researcher` first, then run `/grill-with-docs` → `/to-spec` → `/to-tickets` under `.scratch/<feature-slug>/` (never `docs/plans/`, `docs/specs/`, or `docs/tickets/`). Use `ask_question` for every interview and ticket-review round so choices render in Antigravity's interactive UI; fall back to plain text only if `ask_question` fails.
- **Mandatory subagents & per-ticket commits**: delegate implementation to `backend-builder`, `frontend-builder`, and `test-verifier` inside `.worktrees/<slug>`, passing `.scratch/` and required `.agents/skills/<name>/SKILL.md` paths, and commit each completed ticket separately on `feat/<slug>` once verified.

### Verification & code review

Run `./.agents/scripts/verify.sh` (`--quick` during TDD; `--e2e` for UI/auth/route changes). Protected config/scripts and sensitive commits are guarded via `.agents/hooks.json` (edit protected config files from the foreground coordinator so approval prompts don't time out in background subagents). Work in `.worktrees/<slug>` on `feat/<slug>`, commit per ticket, push, and open `/pr` (`gh pr create`) first; then dispatch an **independent, unbiased review subagent** (fresh context, 100% `reviewable_files` coverage via `ocr delegate preview` / `rule`), fix `Critical`/`High` findings, re-verify, and push updates to the PR before merge + `/retro`.
