#!/usr/bin/env node
// PreToolUse(Bash): deny destructive commands and secret reads; ask for risky-but-legitimate ones.
import { decide, isSandboxTemp, readInput } from './lib.mjs';

const input = readInput();
const raw = String(input.tool_input?.command ?? '');

// Drop heredoc bodies and quoted strings so text inside commit messages or scripts doesn't match.
const stripped = raw
  .replace(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n\s*\2\s*(\n|$)/g, ' ')
  .replace(/'[^']*'/g, "''")
  .replace(/"(?:\\.|[^"\\])*"/g, '""');

// One entry per simple command, with leading `VAR=x` assignments, `sudo`, `command`, `env` removed.
const segments = stripped
  .split(/&&|\|\||[;|\n]|\$\(|`/)
  .map((s) => s.trim().replace(/^(\(|\{)\s*/, '').replace(/^((\w+=\S*)\s+|sudo\s+|command\s+|env\s+)+/, ''))
  .filter(Boolean);

const deny = (why) => decide('deny', `Blocked by project hook: ${why}. Ask the user to run it themselves if it is really needed.`);
const ask = (why) => decide('ask', `Project hook: ${why} — confirm before running.`);

const SECRET_ARG = /(^|[\s/=<>])\.env(\.(?!example\b|sample\b|template\b)[\w.-]+)?(?=$|[\s;|&)>])/;
const SECRET_FILE = /(^|[\s/])([\w.-]+\.(pem|key|p12|pfx)|id_(rsa|ed25519|ecdsa)|\.npmrc|\.netrc|\.pgpass)(?=$|[\s;|&)])/;

const asks = [];
for (const seg of segments) {
  const words = seg.split(/\s+/);
  const cmd = words[0].split('/').pop();
  const sub = words.slice(1).join(' ');

  // ---- deny: destructive ----
  if (cmd === 'rm' && /(^|\s)-\w*[rR]\w*/.test(sub) && /(^|\s)(-\w*f\w*|--force)/.test(sub)) {
    const targets = words.slice(1).filter((w) => !w.startsWith('-'));
    if (!targets.length || !targets.every((t) => isSandboxTemp(t))) deny('recursive force delete (rm -rf)');
  }
  if (cmd === 'git') {
    if (/^reset\b.*--hard/.test(sub)) deny('git reset --hard discards work');
    if (/^clean\b.*(-\w*f|--force)/.test(sub)) deny('git clean -f deletes untracked files');
    if (/^push\b.*(\s-f\b|--force|--mirror|\s\+\S)/.test(sub)) deny('force push rewrites remote history');
    if (/^(filter-branch|filter-repo)\b/.test(sub)) deny('history rewrite');
    if (/^update-ref\s+-d\b/.test(sub) || /^reflog\s+(expire|delete)\b/.test(sub)) deny('history rewrite');
  }
  if (cmd === 'find' && /\s-delete\b/.test(sub)) deny('find -delete');
  if (/^(mkfs|dd)$/.test(cmd)) deny(`${cmd} can destroy disks`);

  // ---- deny: secrets ----
  if (cmd !== 'node' && cmd !== 'pnpm' && cmd !== 'tsx' && (SECRET_ARG.test(seg) || SECRET_FILE.test(seg))) deny('reading or copying a secret file (.env, keys, credentials); use .env.example');
  if (/^(printenv|env)$/.test(cmd) && !sub) deny('dumping the environment can print secrets');

  // ---- ask: risky but legitimate ----
  if (cmd === 'git') {
    if (/^commit\b/.test(sub)) asks.push(/--amend/.test(sub) ? 'git commit --amend rewrites the last commit' : 'git commit');
    else if (/^push\b/.test(sub)) asks.push('git push');
    else if (/^add\s+(-A|--all|\.(\s|$)|-u\b)/.test(sub)) asks.push('bulk git add — stage only the files of this change');
    else if (/^(rebase|merge|cherry-pick|revert|tag)\b/.test(sub)) asks.push(`git ${words[1]}`);
    else if (/^(checkout|restore)\b.*(\s--\s|\s\.(\s|$)|--staged|--worktree)/.test(sub)) asks.push('discarding working-tree changes');
    else if (/^stash\s+(drop|clear|pop)\b/.test(sub) || /^branch\s+-D\b/.test(sub)) asks.push(`git ${words.slice(1, 3).join(' ')}`);
  }
  if (cmd === 'rm' || cmd === 'rmdir' || cmd === 'unlink' || cmd === 'trash') asks.push('file deletion');
  if (/^(pnpm|npm|yarn|bun)$/.test(cmd)) {
    if (/^(add|install|i|remove|rm|uninstall|update|up|upgrade|dedupe|link|unlink)\b/.test(sub) || /(^|\s)--filter\s+\S+\s+(add|remove|update|up)\b/.test(sub)) asks.push('dependency change');
    else if (/(^|\s)(build|dev|start|deploy|infra:up|infra:down)(\s|$)/.test(sub) || /^run\s+(build|dev|start|deploy)\b/.test(sub)) asks.push('build/dev/deploy command');
    else if (/(^|\s)db:(migrate|seed\S*)(\s|$)/.test(sub)) asks.push('database change (migrate/seed)');
  }
  if (cmd === 'npx' || cmd === 'pnpx' || (cmd === 'pnpm' && /^dlx\b/.test(sub))) asks.push('downloads and runs a package');
  if (cmd === 'turbo' && /\b(build|dev)\b/.test(sub)) asks.push('build/dev command');
  if (cmd === 'next' && /^(build|dev|start)\b/.test(sub)) asks.push('build/dev command');
  if (cmd === 'docker' || cmd === 'docker-compose') asks.push('docker command');
  if (cmd === 'gh' && /^(pr\s+(create|merge|close)|release|repo\s+(delete|edit))\b/.test(sub)) asks.push(`gh ${words.slice(1, 3).join(' ')}`);
  if (/^(curl|wget)$/.test(cmd) && /(\s-o\s|\s-O\b|\|\s*(sh|bash))/.test(seg)) asks.push('downloading a file');
}

if (asks.length) ask([...new Set(asks)].join('; '));
process.exit(0);
