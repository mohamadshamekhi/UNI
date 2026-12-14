# Agent instructions

Project rules live in `CLAUDE.md` and `.claude/rules/`; follow them. This file adds the Graphify workflow.

## Graphify

The repository has a Graphify knowledge graph at `graphify-out/` (`graph.json`, `GRAPH_REPORT.md`, `graph.html`).

- **Start of every repository task:** query the graph for the relevant files, symbols and dependencies before running broad searches or making edits — `graphify query "<question>"` for how a feature spans files; `graphify def NAME`, `graphify callers NAME`, `graphify callees NAME`, `graphify importers FILE` or `graphify outline FILE` for precise lookups; `graphify path "<A>" "<B>"` and `graphify explain "<concept>"` for relationships. Then verify the relevant findings in the source files themselves (read the lines the graph points to) before relying on them.
- **End of every repository task, including read-only tasks:** run `graphify update .` from the repository root before sending the final response. It re-extracts code locally (tree-sitter, no LLM, nothing leaves the machine).
- **Missing graph:** if `graphify-out/graph.json` does not exist, build it first with `graphify update .` before proceeding.
- **Failures:** if a query or update fails, report the error and state whether the graph is current (when it was last rebuilt relative to your changes).
- Give these rules to every subagent that explores or changes code.
- SQL migrations (`apps/api/migrations/*.sql`) are not in the graph unless the SQL extractor (`graphifyy[sql]`) is installed; search them directly.
