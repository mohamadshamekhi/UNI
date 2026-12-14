#!/usr/bin/env node
// PreToolUse(Read|Edit|Write|MultiEdit|NotebookEdit): no secret files; no edits outside this repo
// (except the sandbox temp dir and Claude's own project memory under ~/.claude/projects).
import { decide, isClaudeProjectData, isInside, isSandboxTemp, isSecretPath, readInput, repoRoot } from './lib.mjs';

const input = readInput();
const tool = input.tool_name;
const path = input.tool_input?.file_path ?? input.tool_input?.notebook_path;
if (!path) process.exit(0);

if (isSecretPath(path)) decide('deny', `Blocked by project hook: ${path} is a secret file. Use the matching .env.example / documentation instead.`);

if (tool !== 'Read') {
  const root = repoRoot(input);
  if (!isInside(path, root) && !isSandboxTemp(path) && !isClaudeProjectData(path)) {
    decide('deny', `Blocked by project hook: ${path} is outside this repository (${root}). Only this repo, the sandbox temp dir and Claude's project memory may be edited; write a message for the other team instead.`);
  }
}
process.exit(0);
