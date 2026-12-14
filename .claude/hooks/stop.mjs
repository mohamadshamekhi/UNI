#!/usr/bin/env node
// Stop: if source files changed after the last validation command, remind once per change.
// Never blocks twice for the same edit and never while a Stop-hook continuation is running.
import { loadState, readInput, saveState } from './lib.mjs';

const input = readInput();
if (input.stop_hook_active) process.exit(0);

const s = loadState(input.session_id);
const edited = s.lastEditAt ?? 0;
if (!edited || edited <= (s.lastValidationAt ?? 0) || s.remindedFor === edited) process.exit(0);

saveState(input.session_id, { remindedFor: edited });
process.stdout.write(
  JSON.stringify({
    decision: 'block',
    reason: `Source files changed (last: ${s.lastEditFile}) after the last typecheck/lint/test in this session. Run the checks for the touched packages (see CLAUDE.md, Definition of done), or tell the user explicitly that the change was not validated and why.`,
  }),
);
process.exit(0);
