# Antigravity Engineering Workflow

End-to-end workflow combining Matt Pocock's engineering skills, Antigravity subagents, quality skills (Vercel, SOLID, Ponytail, Web Guidelines), Alibaba Open Code Review (delegation mode), and GitHub PRs.

## 1. Antigravity Skill & Path Translation

Matt Pocock skills originate from Claude Code conventions. In Antigravity, apply these mappings automatically:

- `"Call the Skill tool with <name>"` → read `.agents/skills/<name>/SKILL.md` with `read_file` (falling back to `~/.gemini/config/skills/<name>/SKILL.md` or `~/.gemini/config/plugins/*/skills/<name>/SKILL.md` if not in the workspace).
- Interview & alignment rounds (`/grill-with-docs`, `/grilling`, `/to-tickets` breakdown, or open requirements) → **always call `ask_question`** so the user can select options in Antigravity's native UI component (recommended option first, prefixed with `(Recommended)`). Fall back to plain text only if `ask_question` fails.
- Subagent delegation (`codebase-researcher`, `backend-builder`, `frontend-builder`, `test-verifier`) → use `invoke_subagent` (`Workspace="inherit"` for read-only tasks, `Workspace="share"` or `"branch"` when editing files concurrently).
- **Tracker path override**: this repo stores specs and tickets under `.scratch/<feature-slug>/` (see `docs/agents/issue-tracker.md`), **not** `docs/specs/` or `docs/tickets/`. Always state the real `.scratch/` paths in subagent briefs so global agents look in the right place.

## 2. Entry Modes (Always Enforced)

- **Mode A — Full Flow (`/grill-with-docs` → `/to-spec` → `/to-tickets` → `/implement` or `/implement-spec`)**: default for multi-session, complex features, or any feature planning request (route planning through `.scratch/<feature-slug>/` instead of `docs/plans/`).
- **Mode B — Direct Feature Request (user asks in plain text without `/` commands)**:
  1. Do **not** implement a full multi-layer feature solo in the main agent.
  2. First dispatch `codebase-researcher` (`invoke_subagent`) to inspect affected files, and align open product/UX/scope choices via `ask_question` (running `/grill-with-docs` → `.scratch/<feature-slug>/` if the scope spans multiple screens/flows). Wait for confirmation before editing.
  3. Follow Steps 3–7 below (feature branch, mandatory subagent delegation, per-ticket commits, `./.agents/scripts/verify.sh`, Alibaba OCR, `/pr`, `/retro`).

## 3. Main Flow (`idea → ship`)

1. **Discover & Align (`/grill-with-docs`)**
   - Run `/grill-with-docs` to resolve requirements and update `GLOSSARY.md` and `docs/adr/` lazily (per `docs/agents/domain.md`).
   - Dispatch `codebase-researcher` (`invoke_subagent`) in read-only mode to map dependencies and blast radius before locking design decisions.
   - *(Optional detour)* Use `/handoff` + `/prototype` for design questions that need runnable code.
2. **Spec & Tickets (`/to-spec` → `/to-tickets`)**
   - Run `/to-spec` to write `.scratch/<feature-slug>/spec.md`.
   - Run `/to-tickets` to split the spec into tracer-bullet tickets under `.scratch/<feature-slug>/issues/<NN>-<slug>.md` with `Blocked by:` edges.
3. **Implement (`/implement` or `/implement-spec` or Direct Mode Step 2)**
   - **Isolated worktree per feature** (keeps the root checkout clean on `master`):
     - Create `.worktrees/<feature-slug>` on branch `feat/<feature-slug>`: `git worktree add .worktrees/<feature-slug> -b feat/<feature-slug>` (if already on `feat/<feature-slug>` in an active branch, work there instead of duplicating).
     - Copy `.env` (`cp .env .worktrees/<feature-slug>/.env`) and install linked deps inside the worktree (`pnpm --dir .worktrees/<feature-slug> install --frozen-lockfile --prefer-offline`).
     - Run all edits, checks, and commits inside `.worktrees/<feature-slug>`.
   - **Delegate by layer** via `invoke_subagent` (pointing subagents to `.worktrees/<feature-slug>`, `.scratch/` spec/ticket paths or task brief, `docs/agents/architecture.md`, and mandatory `read_file` skill paths):
     - `backend-builder` (Drizzle `src/db/`, `src/features/*/server/`, auth, Stripe, Inngest, API routes): must read `.agents/skills/tdd/SKILL.md`, `.agents/skills/codebase-design/SKILL.md`, `~/.gemini/config/skills/solid/SKILL.md`, and `~/.gemini/config/plugins/ponytail/skills/ponytail/SKILL.md`.
     - `frontend-builder` (`src/app/`, `src/features/*/{components,hooks}/`, Tailwind/shadcn): must read `.agents/skills/vercel-react-best-practices/SKILL.md`, `.agents/skills/vercel-composition-patterns/SKILL.md`, `.agents/skills/web-design-guidelines/SKILL.md`, `~/.gemini/config/skills/shadcn/SKILL.md`, and `~/.gemini/config/plugins/modern-web-guidance-plugin/skills/modern-web-guidance/SKILL.md`.
     - `test-verifier`: verify ticket acceptance criteria and run verification scripts inside the feature worktree.
   - **Test Pyramid** (follow `.agents/skills/tdd/SKILL.md` — test at seams, no horizontal slicing):
     - **Unit (`src/**/*.test.ts`, Vitest `node`)**: domain rules, Zod schemas, pure helpers.
     - **Integration (`src/**/*.test.ts` + `src/**/*.test.tsx`)**: Drizzle + ephemeral PostgreSQL (`docker-compose.test.yml` on port `5437`, `tmpfs` RAM) managed automatically by Vitest `globalSetup`/`teardown` via `src/test-utils/test-postgres-lifecycle.ts` and `createTestDb()` (`src/test-utils/postgres-db.ts`), Next.js Route Handlers at HTTP boundaries, and Client Components/hooks (`jsdom` + Testing Library). Note: `async` Server Components are covered in E2E, not Vitest. Use `crypto.randomUUID()` + targeted `WHERE` deletes in DB tests; start the persistent dev Postgres (`docker-compose.yml`, port `5436`) with `pnpm db:up`. Run DB/E2E test suites one worktree at a time since `postgres-test` binds port `5437`.
     - **E2E (`e2e/<feature>.spec.ts`, Playwright + `e2e/helpers/e2e-harness.ts`)**: spins up and tears down `docker-compose.test.yml` via `e2e/global-setup.ts` automatically; covers critical user journeys, auth, async RSCs, and desktop/mobile layout checks (`pnpm test:e2e` / `./.agents/scripts/verify.sh --e2e`).
   - **Commit per completed ticket/task**: keep commits small and bisectable on `feat/<feature-slug>`. Commit the spec/tickets/domain docs first (`docs(<slug>): add spec and tickets`), then commit each ticket as soon as its verification passes (`feat(<slug>): <ticket-summary>`) before starting or integrating the next wave — never batch 40–80+ files across multiple tickets into one mega-commit.
   - **Protected config files**: edits to files matched by `.agents/scripts/guard_protected_files.py` (`next.config.ts`, `eslint.config.mjs`, `vitest.config.mts`, `playwright.config.ts`, `drizzle.config.ts`, `tsconfig.json`) require interactive `force_ask` approval — apply those edits from the foreground coordinator rather than inside background subagents so the approval prompt does not time out.
   - During TDD/ticket loops, run `./.agents/scripts/verify.sh --quick` inside `.worktrees/<feature-slug>` for fast feedback (Shadcn + TypeScript + ESLint + Vitest).
   - For independent tickets in parallel, note that `Workspace="share"` branches from the root checkout (`master`), not `.worktrees/<feature-slug>`; either give parallel writers disjoint file ownership inside `.worktrees/<feature-slug>` (`Workspace="inherit"`) and commit each completed ticket's scoped files sequentially as it finishes, or merge `Workspace="share"` branches onto `feat/<feature-slug>` one ticket at a time.
4. **Verify Checks & Quality Gates**
   - Run `./.agents/scripts/verify.sh` inside `.worktrees/<feature-slug>` (or `./.agents/scripts/verify.sh --e2e` whenever UI, auth, or routes changed).
   - **Frontend/UI changes**: audit modified UI files with `.agents/skills/web-design-guidelines/SKILL.md` (and `~/.gemini/config/skills/impeccable/SKILL.md`, `~/.gemini/config/skills/ux-heuristics/SKILL.md`, or Chrome DevTools `a11y-debugging` when building or polishing new screens).
   - **Large logic / architecture changes**: run `~/.gemini/config/plugins/ponytail/skills/ponytail-review/SKILL.md` to strip speculative abstractions or over-engineering before code review.
   - **Guardrails (`.agents/hooks.json`)**: `pre-commit.sh` blocks committing/staging `.env`/keys/secrets, and `guard_protected_files.py` gates edits to config/scripts or destructive git commands.
5. **Push & Open PR (`/pr` + `gh`)**
   - Ensure every completed ticket and doc update is committed cleanly per ticket on `feat/<feature-slug>` inside `.worktrees/<feature-slug>` (never on `master`), push (`git push -u origin feat/<feature-slug>`), and open the PR with `gh pr create` structured via `.agents/skills/pr/SKILL.md` (linking `.scratch/<feature-slug>/spec.md`) so CI runs and the diff is frozen for review.
6. **Unbiased 100%-Coverage Code Review & Fix Loop (OCR Delegation)**
   - Dispatch a **fresh, independent review subagent** (never the implementer subagent, and never the main coordinator skimming a subset of files) with a clean context window and **zero implementation bias** — pass only the repo/branch pointers, `.scratch/<feature-slug>/spec.md`, `docs/agents/architecture.md`, and `GLOSSARY.md`, without implementer rationalizations or leading prompts.
   - Follow `.agents/skills/open-code-review-delegate/SKILL.md` using the Antigravity model subscription (no OCR API key required):
     - Preview: `ocr delegate preview --from master --repo .worktrees/<feature-slug> --format json`
     - Rules: `ocr delegate rule --from master --format json <all reviewable paths...>`
     - Inspect **100% of `reviewable_files` diffs** with `git --no-pager` (every previewed file ends as `reviewed`, or `skipped` with a concrete reason), optionally paired with `.agents/skills/code-review/SKILL.md` (Spec vs Standards).
   - Fix all `Critical` and `High` findings (and worthwhile `Medium` issues) in a fresh implementer subagent, re-run `./.agents/scripts/verify.sh` (`--e2e` if applicable), commit, and `git push` the fixes to the open PR.
7. **Merge, Worktree Cleanup & Closeout (`/retro`)**
   - After the PR is merged (or ready), remove the worktree cleanly from the repo root: `git worktree remove .worktrees/<feature-slug>`.
   - Run `/retro` before clearing context to turn recurring friction into deterministic checks or `AGENTS.md` / `docs/agents/` updates.

## 4. Standalone Upkeep & Debugging

- **Hard bugs / regressions**: follow `.agents/skills/diagnosing-bugs/SKILL.md` (tight red feedback loop → isolate → fix → regression test).
- **Periodic architecture health**: run `/improve-codebase-architecture` (`.agents/skills/improve-codebase-architecture/SKILL.md`) periodically to surface deepening opportunities.
