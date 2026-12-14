#!/usr/bin/env node
// PostToolUse(Bash): remember when a validation command (typecheck / lint / test) last ran.
import { readInput, saveState } from './lib.mjs';

const input = readInput();
const cmd = String(input.tool_input?.command ?? '');
if (/\b(typecheck|lint|vitest|tsc\s+--noEmit|eslint|test:e2e|playwright\s+test)\b|\bpnpm\b[^;&|]*\btest\b/.test(cmd)) {
  saveState(input.session_id, { lastValidationAt: Date.now(), lastValidationCmd: cmd.slice(0, 200) });
}
process.exit(0);
