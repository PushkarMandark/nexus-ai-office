import path from 'node:path';

/** Trim and collapse whitespace so thought clouds stay compact and readable. */
export function compact(text, max = 64) {
  let s = String(text ?? '')
    .replace(/[`*_>#]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return '';
  // Keep the first sentence if it is short enough; otherwise clip gracefully.
  const stop = s.search(/[.!?](\s|$)/);
  if (stop > 12 && stop < max) s = s.slice(0, stop + 1);
  if (s.length > max) s = `${s.slice(0, max - 1).trimEnd()}…`;
  return s;
}

export function makeThought(kind, text, extra = {}) {
  return { kind, text: compact(text, 68), ts: Date.now(), ...extra };
}

const INITIAL_THOUGHTS = {
  backend: 'Opening the brief — mapping the system…',
  frontend: 'Visualizing the interface — checking specs…',
  designer: 'Mixing references and color directions…',
  qa: 'Sharpening the test plan — looking for edge cases…',
  pm: 'Reading the room — framing the problem…',
  devops: 'Checking the pipeline and environment…',
  'business-po': 'Translating business goals into clear rules…',
  whitehat: 'Mapping the attack surface — looking for gaps…',
  'game-designer': 'Blocking out the world and asset pipeline…',
  composer: 'Tuning the theme — setting the tone…',
};

export function initialThought(agentId) {
  return makeThought('think', INITIAL_THOUGHTS[agentId] || 'Opening the brief and planning the work…');
}

export function doneThought(status, finalText) {
  if (status === 'error') return makeThought('error', 'Hit a snag — details are in the chat.');
  if (status === 'stopped') return makeThought('done', 'Paused — stopped by you.');
  const first = previewText(finalText, 42);
  if (first) return makeThought('done', `Done ✓ — ${first}`);
  return makeThought('done', 'All done ✓ — handing it back to you.');
}

/** Turn raw project paths into short workspace-relative labels. */
export function relativeLabel(projectFolder, rawPath) {
  if (!rawPath) return 'file';
  let rel = rawPath;
  try {
    if (path.isAbsolute(rawPath)) {
      const r = path.relative(projectFolder, rawPath);
      rel = r && !r.startsWith('..') && !path.isAbsolute(r) ? r : path.basename(rawPath);
    }
  } catch {
    rel = path.basename(String(rawPath));
  }
  rel = String(rel).replace(/\\/g, '/');
  if (rel.length > 34) {
    const parts = rel.split('/');
    rel = parts.length > 1 ? `…/${parts.slice(-2).join('/')}` : `…${rel.slice(-32)}`;
  }
  return rel;
}

/** Summarize a shell command without leaking huge command lines into the thought cloud. */
export function summarizeCommand(raw) {
  let cmd = String(raw || '').trim();
  // Unwrap powershell/cmd/bash wrappers like: "powershell.exe" -Command "npm test"
  cmd = cmd
    .replace(/^"?[^"]*(?:powershell|pwsh|cmd|bash|sh)(?:\.exe)?"?\s+(?:-Command|-c|\/c)\s+/i, '')
    .replace(/^"|"$/g, '')
    .trim();
  const c = cmd.toLowerCase();
  if (/(npm|pnpm|yarn)\s+(run\s+)?test|jest|vitest|pytest|playwright\s+test|cypress|mocha/.test(c)) return { label: 'Running the tests', done: 'Tests passed ✓ — moving to the next step', fail: 'Tests failed — investigating' };
  if (/(npm|pnpm|yarn)\s+(install|i|add)\b|pip\s+install|poetry\s+add/.test(c)) return { label: 'Installing dependencies', done: 'Dependencies installed ✓ — moving on', fail: 'Install failed — checking the error' };
  if (/(npm|pnpm|yarn)\s+(run\s+)?build|vite\s+build|tsc\b|webpack|next\s+build/.test(c)) return { label: 'Building the app', done: 'Build passed ✓ — moving on', fail: 'Build failed — fixing it' };
  if (/tsc\b|eslint|prettier|ruff|mypy|lint/.test(c)) return { label: 'Checking code quality', done: 'Checks passed ✓ — moving on', fail: 'Checks found issues — fixing them' };
  if (/git\s+(status|diff|log)/.test(c)) return { label: 'Reviewing recent changes', done: 'Changes reviewed ✓ — moving on', fail: 'Git check hit a snag' };
  if (/git\b/.test(c)) return { label: 'Updating version control', done: 'Repository updated ✓ — moving on', fail: 'Version control hit a snag' };
  if (/curl|wget|invoke-webrequest|fetch\(/i.test(c)) return { label: 'Probing an endpoint', done: 'Response received ✓ — moving on', fail: 'Request failed — checking why' };
  if (/mkdir|copy|cp\s|move|mv\s|dir\b|ls\b|get-childitem/.test(c)) return { label: 'Organizing workspace files', done: 'Workspace updated ✓ — moving on', fail: 'File step hit a snag' };
  if (/python|py\s|node\s|npx\s/.test(c)) return { label: 'Running a script', done: 'Script finished ✓ — moving on', fail: 'Script failed — checking the output' };
  const short = compact(cmd.replace(/^["']|["']$/g, ''), 40);
  return { label: `Running \`${short}\``, done: 'Command finished ✓ — moving on', fail: 'Command failed — checking the error' };
}

/** One-line label for a desk card, derived from the assistant's Markdown without extra tokens. */
export function previewText(markdown, max = 105) {
  const lines = String(markdown || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/^\s{0,3}(#{1,6}\s+|[-*+]\s+|\d+\.\s+|>\s+)/, '')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/[`*_~|]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter((line) => line && !/^[-—–=]{3,}$/.test(line) && !/^table of contents$/i.test(line));
  let line = lines[0] || '';
  if (line.length < 18 && lines[1]) line = `${line} — ${lines[1]}`;
  if (line.length > max) line = `${line.slice(0, max - 1).trimEnd()}…`;
  return line;
}
