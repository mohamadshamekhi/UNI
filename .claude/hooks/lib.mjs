// Shared helpers for the project's Claude Code hooks. Node built-ins only (no dependencies).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';

export function readInput() {
  try {
    return JSON.parse(readFileSync(0, 'utf8') || '{}');
  } catch {
    return {};
  }
}

export const repoRoot = (input) => resolve(process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd());

const within = (p, dir) => p === dir || p.startsWith(dir.endsWith(sep) ? dir : dir + sep);

/** Temp dirs Claude may write to: the session scratchpad and the OS temp dir. */
export function isSandboxTemp(p) {
  const abs = resolve(p);
  return ['/tmp/claude-', '/private/tmp/claude-'].some((d) => abs.startsWith(d)) || within(abs, resolve(tmpdir()));
}

/** Claude's own per-project memory and plans for this repo live under ~/.claude/projects. */
export function isClaudeProjectData(p) {
  return within(resolve(p), join(homedir(), '.claude', 'projects'));
}

export const isInside = (p, dir) => within(resolve(dir, p), resolve(dir));

/** Real secret files; `.env.example` and friends stay readable. */
export function isSecretPath(p) {
  const name = p.split(/[\\/]/).pop() ?? '';
  if (/^\.env(\..+)?$/.test(name)) return !/\.(example|sample|template)$/.test(name);
  if (/\.(pem|key|p12|pfx|keystore|jks)$/i.test(name)) return true;
  if (/^id_(rsa|ed25519|ecdsa|dsa)(\.pub)?$/.test(name)) return !name.endsWith('.pub');
  if (/^(credentials|secrets?|service-account)[\w.-]*\.json$/i.test(name)) return true;
  if (name === '.npmrc' || name === '.netrc' || name === '.pgpass') return true;
  return false;
}

/** Source files whose change calls for typecheck/lint/test. */
export const isSourceFile = (rel) => /^(apps|packages|e2e)\//.test(rel) && /\.(ts|tsx|mts|mjs|js|sql|css)$/.test(rel) && !/(^|\/)(node_modules|dist|\.next)\//.test(rel);

// Per-session state (last source edit, last validation, last reminder) kept outside the repo.
const stateDir = join(tmpdir(), 'uni-claude-hooks');
const stateFile = (session) => join(stateDir, `${String(session || 'default').replace(/[^\w-]/g, '_')}.json`);

export function loadState(session) {
  try {
    return JSON.parse(readFileSync(stateFile(session), 'utf8'));
  } catch {
    return {};
  }
}

export function saveState(session, patch) {
  mkdirSync(stateDir, { recursive: true });
  const next = { ...loadState(session), ...patch };
  writeFileSync(stateFile(session), JSON.stringify(next));
  return next;
}

/** PreToolUse decision; `allow` is never returned so the normal permission rules still apply. */
export function decide(decision, reason) {
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: decision, permissionDecisionReason: reason } }));
  process.exit(0);
}
