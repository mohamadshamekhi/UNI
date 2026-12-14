#!/usr/bin/env node
// PostToolUse(Edit|Write|MultiEdit): lint only the file just edited, and remember that source changed.
// There is no formatter in this repo and no linter for apps/api, so only web/backoffice files are linted.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { isInside, isSourceFile, readInput, repoRoot, saveState } from './lib.mjs';

const input = readInput();
const path = input.tool_input?.file_path;
const root = repoRoot(input);
if (!path || !isInside(path, root)) process.exit(0);

const rel = relative(root, path);
if (isSourceFile(rel)) saveState(input.session_id, { lastEditAt: Date.now(), lastEditFile: rel });

const app = rel.match(/^apps\/(web|backoffice)\/(.+\.(ts|tsx|js|jsx|mjs))$/);
if (!app) process.exit(0);
const appDir = join(root, 'apps', app[1]);
const eslint = join(appDir, 'node_modules', '.bin', 'eslint');
if (!existsSync(eslint)) process.exit(0);

const r = spawnSync(eslint, ['--no-warn-ignored', '--max-warnings', '0', app[2]], { cwd: appDir, encoding: 'utf8', timeout: 60_000 });
if (r.status === 0 || r.error) process.exit(0);
// exit 2: stderr is shown to Claude so it fixes the file it just wrote
process.stderr.write(`eslint found problems in ${rel}:\n${(r.stdout || r.stderr).trim().slice(0, 4000)}\n`);
process.exit(2);
