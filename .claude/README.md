# Claude Code setup for this repo

Root instructions: [`CLAUDE.md`](../CLAUDE.md). Everything below lives in `.claude/` and is committed for the team.
Personal overrides go in `.claude/settings.local.json` (not committed).

## Rules — `.claude/rules/` (loaded only for matching paths)

| File | Paths | Covers |
|---|---|---|
| `migrations.md` | `apps/api/migrations/**`, `apps/api/src/database/schema.ts` | forward-only files, RLS block + grants, index time-zone pitfall, schema.ts in step |
| `api.md` | `apps/api/src/**` | module shape, DTO validation, `AppError`, permission + `AclService` scope, transactions, outbox, env |
| `api-tests.md` | `apps/api/test/**` | helpers, `t.flush()`, error body shape, supertest pitfall, allowed + denied cases |
| `frontend.md` | `apps/web/src/**`, `apps/backoffice/src/**`, `packages/shared/src/**` | Next 16 note, BFF `api()`, `QueryView`, `useToast`, RTL/Persian formatting, shared UI kit, explicit request bodies |

## Agents — `.claude/agents/`

| Agent | Responsibility | Edits? | Use when |
|---|---|---|---|
| `tenant-security-reviewer` | tenant isolation (RLS), permission/scope checks, IDOR, data exposure in views, input validation, outbox, secrets | read-only (Read, Grep, Glob) | after API or migration changes, before committing |
| `persian-ui-reviewer` | RTL, Persian digits/dates/money, a11y, states, dark mode, shared-kit reuse, request bodies | read-only (Read, Grep, Glob) | after portal/panel/shared UI changes |

General code review: the built-in `/code-review`.

## Skills — `.claude/skills/`

| Command | Does | Validates with |
|---|---|---|
| `/new-migration` | next numbered SQL migration with RLS + grants, schema.ts, `db:migrate` | `pnpm --filter @uni/api typecheck`, `pnpm --filter @uni/api test` |
| `/api-endpoint` | DTO → permission → service with ACL → view → shared types → test | api typecheck, the feature's vitest file, shared typecheck, security reviewer |
| `/ui-page` | portal/panel page with the shared kit (loads `ui-ux-pro-max`) | app typecheck + lint, preview with demo data, UI reviewer |
| `/debug-api` | reproduce an API bug as a failing vitest case, then fix | the test file, api typecheck, full api suite |

## Hooks — `.claude/hooks/` (Node, no dependencies, plus one sh wrapper for Graphify; wired in `settings.json`)

| Script | Event | Blocks | Asks | Notes |
|---|---|---|---|---|
| `pre-bash.mjs` | PreToolUse · Bash | `rm -rf` (outside the sandbox temp dir), `git reset --hard`, `git clean -f`, force push / `+ref`, `filter-branch`/`filter-repo`, reflog/ref deletion, `find -delete`, `dd`/`mkfs`, reading `.env`/keys/`.npmrc`/`.pgpass`, bare `env`/`printenv` | dependency changes, `npx`/`dlx`, build/dev/start/deploy, `db:migrate`/`db:seed*`, `infra:*`, docker, commit (and `--amend`), push, bulk `git add`, rebase/merge/cherry-pick/revert/tag, discarding changes, stash drop/pop, `branch -D`, file deletion, `gh pr create/merge`, downloads | quoted strings and heredoc bodies are ignored; `node`/`pnpm`/`tsx` may pass `--env-file=.env` |
| `pre-file.mjs` | PreToolUse · Read/Edit/Write/MultiEdit/NotebookEdit | secret files (`.env*` except `.example/.sample/.template`, keys, credentials JSON); edits outside the repo | — | allowed outside the repo: OS/sandbox temp dir, `~/.claude/projects/**` (Claude memory). Reading other repos is allowed |
| `post-edit.mjs` | PostToolUse · Edit/Write/MultiEdit | — | — | ESLint on the one edited file in `apps/web` / `apps/backoffice` (exit 2 → Claude fixes); records the edit time for source files |
| `post-bash.mjs` | PostToolUse · Bash | — | — | records when typecheck/lint/test/vitest/eslint/playwright last ran |
| `stop.mjs` | Stop | — | — | if source changed after the last validation, reminds once per change (`decision: block` once, never while `stop_hook_active`) |
| `graphify.sh` | PreToolUse · Bash/Grep/Read/Glob, SessionStart · compact, Stop | — | — | Graphify (`AGENTS.md`): nudges searches and file reads toward the code graph (`search`/`read`/`compact`) and rebuilds the graph in the background after each turn (`update`). Does nothing when `graphify` is not installed |

State for the Stop reminder lives in `$TMPDIR/uni-claude-hooks/<session>.json`.

## Permissions — `settings.json`

- **Allow (no prompt):** `git status/diff/log/show`; `pnpm typecheck|lint|test`, `pnpm --filter * typecheck|lint|test`, `pnpm --filter @uni/api exec vitest run *`.
- **Ask:** `pnpm add/install/remove/update` (and `--filter * add/remove`), `npm`, `npx`, `pnpm build/dev` (and filtered), `pnpm --filter * db:*`, `pnpm infra:*`, `docker`, `git commit/push/rebase/merge`, `rm`.
- **Deny:** Read/Edit of `.env`, `.env.local`, `.env.*.local`, `.env.production`; Read of `*.pem`, `*.key`; `rm -rf`/`rm -fr`, `git reset --hard`, `git clean -f`, `git push --force`/`-f`, `git filter-branch`.

Hooks add the finer checks the permission syntax can't express (chained commands, `.env` anywhere in a command, paths outside the repo).

## Extending

- **Rule:** add `.claude/rules/<concern>.md` with `paths:` frontmatter; cite a real file or pattern for every rule; keep CLAUDE.md as the index.
- **Agent:** add `.claude/agents/<name>.md` only for a job no existing agent or built-in covers; review agents get `tools: Read, Grep, Glob`.
- **Skill:** add `.claude/skills/<name>/SKILL.md`; check the name doesn't clash with a built-in command (`/review`, `/debug`, `/security-review`, `/code-review`, `/init`, `/simplify`, `/run`…); end with a validation step using scripts from `package.json`.
- **Hook:** add a script in `.claude/hooks/` using `lib.mjs`, wire it in `settings.json`, and test it by piping JSON in, e.g.
  `echo '{"tool_name":"Bash","tool_input":{"command":"git push -f"}}' | node .claude/hooks/pre-bash.mjs`.
- **Permissions:** shared rules here; personal ones in `.claude/settings.local.json`.
