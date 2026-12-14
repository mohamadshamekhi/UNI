#!/bin/sh
# Graphify hooks that degrade gracefully: on a machine without Graphify they do nothing.
#   graphify.sh search|read|compact  -> graphify hook-guard <mode> (reads the hook JSON on stdin)
#   graphify.sh update               -> rebuild the code graph in the background (Stop hook)
command -v graphify >/dev/null 2>&1 || exit 0
case "$1" in
  update)
    cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
    # detached so the turn ends without waiting; AST-only, nothing leaves the machine
    nohup graphify update . >/dev/null 2>&1 &
    exit 0
    ;;
  search | read | compact) exec graphify hook-guard "$1" ;;
  *) exit 0 ;;
esac
