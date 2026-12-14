# Agent instructions

Project rules live in `CLAUDE.md` and `.claude/rules/`; follow them. This file is the single source for
the Graphify workflow (Claude Code reads it through `CLAUDE.md`; Codex and other agents read it directly).

## Graphify

The repository has a Graphify code graph at `graphify-out/` (`graph.json`, `GRAPH_REPORT.md`, `graph.html`).
It covers the TypeScript apps and packages, the SQL migrations and the docs; it is git-ignored and rebuilt
locally from the code with tree-sitter (no LLM, nothing leaves the machine).

### Rules

- **Start of every repository task:** query the graph for the relevant files, symbols and dependencies before
  running broad searches or making edits. Then verify the relevant findings in the source files themselves
  (read the lines the graph points to) before relying on them.
- **End of every repository task, including read-only tasks:** run `graphify update .` from the repository root
  before sending the final response. (In Claude Code the Stop hook also runs it in the background.)
- **Missing graph:** if `graphify-out/graph.json` does not exist, build it with `graphify update .` before
  proceeding.
- **Failures:** if a query or update fails, report the error and state whether the graph is current (when it was
  last rebuilt relative to your changes).
- Give these rules to every subagent that explores or changes code.

### Which command

| Need | Command |
|---|---|
| Where a symbol is defined | `graphify def NAME` |
| Who calls it / what it calls (`--depth 3` for callers of callers) | `graphify callers NAME` · `graphify callees NAME` |
| How two things connect | `graphify chain FROM TO` · `graphify path "A" "B"` |
| Who imports a file / what a file declares | `graphify importers FILE` · `graphify outline FILE` |
| Tests that cover a symbol | `graphify tests NAME` |
| One concept and its neighbours | `graphify explain "X"` |
| A broad question across files | `graphify query "<question>"` (raise `--budget` when it says TRUNCATED) |
| A Markdown section without opening the file | `graphify section "<heading>"` |

`callers` already cross-checks with ripgrep; read raw files only for the lines these commands point to. Read
`graphify-out/GRAPH_REPORT.md` only for broad architecture review.

### Setup (once per machine)

```bash
pipx install 'graphifyy[sql]==0.9.130'   # official package is graphifyy (double y); [sql] adds the migrations
graphify update .                        # first build, ~5 s
```

- Keep this version across the team: the graph format carries a schema version. To upgrade, change the pin here
  in the same commit.
- The Claude Code integration (skill in `.claude/skills/graphify/`, hooks through `.claude/hooks/graphify.sh`) is
  committed; the hooks do nothing on a machine without Graphify, so installing it is recommended, not required.
- Do not run `graphify claude install` again without reviewing its diff: it rewrites the hooks in
  `.claude/settings.json` and appends its own section to `CLAUDE.md`.
- Community names in the report come from `graphify label .`, which sends community summaries to an LLM
  (`--backend=claude-cli` uses the local Claude CLI); everything else is local.
