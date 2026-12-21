import fs from 'node:fs';
import path from 'node:path';
import {
  AGENTS,
  EFFORTS,
  MODELS as STATIC_MODELS,
  MODEL_MAP as STATIC_MODEL_MAP,
  PROVIDERS,
} from '../shared/catalog.js';
import { detectProviders, findCli, runCliSync } from './cli.mjs';

const TTL_MS = Math.max(5000, Number(process.env.NEXUS_CATALOG_TTL_MS || 90000));
const MODELS_DEV_TTL_MS = Math.max(60000, Number(process.env.NEXUS_MODELS_DEV_TTL_MS || 30 * 60 * 1000));
const CLAUDE_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const CODEX_SKIP = new Set(['codex-auto-review']);
const EFFORT_ORDER = ['default', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'none'];
const EFFORT_DEFAULT_PREF = ['medium', 'high', 'low', 'minimal', 'xhigh', 'max', 'none'];

let cache = { at: 0, models: [], sources: {}, providers: [] };
let seedModels = [];
let catalogDir = null;
let claudeScanCache = { key: '', ids: null };
let modelsDev = { at: 0, data: null };

/** Configure disk persistence for the live catalog (models snapshot + models.dev metadata). */
export function configureCatalog({ storageDir } = {}) {
  if (!storageDir) return;
  catalogDir = path.join(storageDir, 'catalog');
  try {
    const seedRaw = JSON.parse(fs.readFileSync(path.join(catalogDir, 'models.json'), 'utf8'));
    if (seedRaw && Array.isArray(seedRaw.models)) seedModels = seedRaw.models;
  } catch {
    seedModels = [];
  }
  try {
    const md = JSON.parse(fs.readFileSync(path.join(catalogDir, 'models-dev.json'), 'utf8'));
    if (md && typeof md === 'object') modelsDev = { at: Number(md.fetchedAt) || 0, data: md.data || null };
  } catch {
    /* first run / no cache yet */
  }
}

function persistCatalog(models) {
  if (!catalogDir) return;
  try {
    fs.mkdirSync(catalogDir, { recursive: true });
    fs.writeFileSync(path.join(catalogDir, 'models.json'), JSON.stringify({ models, updatedAt: Date.now() }, null, 2), 'utf8');
  } catch {
    /* cache is best-effort */
  }
}

function persistModelsDev() {
  if (!catalogDir) return;
  try {
    fs.mkdirSync(catalogDir, { recursive: true });
    fs.writeFileSync(path.join(catalogDir, 'models-dev.json'), JSON.stringify({ fetchedAt: modelsDev.at, data: modelsDev.data }), 'utf8');
  } catch {
    /* ignore */
  }
}

/** Fetch model metadata (reasoning effort values, names, descriptions) from models.dev. */
async function loadModelsDev(force = false) {
  const now = Date.now();
  if (!force && modelsDev.data && now - modelsDev.at < MODELS_DEV_TTL_MS) return false;
  try {
    const res = await fetch('https://models.dev/api.json', { signal: AbortSignal.timeout(7000) });
    if (!res.ok) return false;
    const raw = await res.json();
    const trimmed = {};
    for (const pid of ['ollama-cloud', 'opencode']) {
      const provider = raw?.[pid];
      if (!provider || !provider.models) continue;
      const models = {};
      for (const [id, m] of Object.entries(provider.models)) {
        models[id] = {
          name: m?.name || id,
          description: m?.description || '',
          reasoning: Boolean(m?.reasoning),
          reasoning_options: Array.isArray(m?.reasoning_options) ? m.reasoning_options : [],
        };
      }
      trimmed[pid] = { id: pid, name: provider.name || pid, models };
    }
    if (trimmed['ollama-cloud'] || trimmed.opencode) {
      modelsDev = { at: Date.now(), data: trimmed };
      persistModelsDev();
      return true;
    }
  } catch {
    /* offline — keep cached or fallback metadata */
  }
  return false;
}

/** Convert models.dev reasoning options into Nexus effort ids. */
function effortInfoFromMeta(meta) {
  const effortOpt = (meta?.reasoning_options || []).find((o) => o && o.type === 'effort' && Array.isArray(o.values) && o.values.length);
  if (!effortOpt) return { efforts: ['default'], defaultEffort: 'default' };
  const values = [...new Set(effortOpt.values.map(String))];
  const ordered = EFFORT_ORDER.filter((e) => e === 'default' || values.includes(e));
  for (const v of values) if (!ordered.includes(v)) ordered.push(v);
  const def = EFFORT_DEFAULT_PREF.find((e) => values.includes(e)) || values[0];
  return { efforts: ordered, defaultEffort: def };
}

function prettifyModelName(name) {
  const [base, tag] = name.split(':');
  let out = base
    .replace(/[-_]+/g, ' ')
    .replace(/\b(v)(\d)/gi, '$1$2')
    .split(' ')
    .map((w) => {
      const lower = w.toLowerCase();
      if (lower === 'gpt') return 'GPT';
      if (lower === 'deepseek') return 'DeepSeek';
      if (lower === 'oss') return 'OSS';
      if (lower === 'glm') return 'GLM';
      if (lower === 'vl') return 'VL';
      if (lower === 'ai') return 'AI';
      if (lower === 'free') return 'Free';
      if (/^\d/.test(w) || /^v\d/i.test(w)) return w.toUpperCase();
      return w ? w[0].toUpperCase() + w.slice(1) : w;
    })
    .join(' ')
    .trim();
  out = out.replace(/^Big Pickle$/i, 'Big Pickle');
  if (tag) out += ` (${tag.toUpperCase().length <= 4 ? tag.toUpperCase() : tag})`;
  return out;
}

/* ----------------------------- Codex (OpenAI) ----------------------------- */

const CODEX_ORDER = ['gpt-5.6-terra', 'gpt-6-luna', 'gpt-5.6-luna', 'gpt-reserve'];
const CODEX_TAGS = {
  'gpt-5.6-terra': 'Frontier',
  'gpt-6-luna': 'Next-gen',
  'gpt-5.6-luna': 'Fast',
  'gpt-reserve': 'Fallback',
};

function staticCodex() {
  return STATIC_MODELS.filter((m) => m.provider === 'codex').map((m) => ({ ...m, group: 'OpenAI' }));
}

function discoverCodexModels() {
  const staticList = staticCodex();
  const curated = Object.fromEntries(staticList.map((m) => [m.modelArg, m]));
  let discovered = null;
  try {
    const res = runCliSync('codex', ['debug', 'models'], { timeout: 25000 });
    const raw = res.ok ? res.stdout || '' : '';
    if (raw.includes('"models"')) {
      const parsed = JSON.parse(raw.slice(raw.indexOf('{')));
      if (Array.isArray(parsed.models)) discovered = parsed.models;
    }
  } catch {
    discovered = null;
  }
  if (!discovered || !discovered.length) {
    return { models: staticList, source: 'fallback' };
  }

  const bySlug = new Map();
  for (const raw of discovered) {
    const slug = String(raw?.slug || raw?.id || '').trim();
    if (!slug || CODEX_SKIP.has(slug)) continue;
    const levels = Array.isArray(raw.supported_reasoning_levels)
      ? raw.supported_reasoning_levels.map((l) => (typeof l === 'string' ? l : l?.effort)).filter((e) => typeof e === 'string' && e)
      : [];
    const known = curated[slug];
    const efforts = levels.length ? [...new Set(levels)] : known?.efforts || ['low', 'medium', 'high', 'xhigh', 'max'];
    const def = raw.default_reasoning_level && efforts.includes(raw.default_reasoning_level) ? raw.default_reasoning_level : known?.defaultEffort || 'medium';
    bySlug.set(slug, {
      id: `codex:${slug}`,
      provider: 'codex',
      modelArg: slug,
      label: known?.label || raw.display_name || slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      family: known?.family || 'GPT',
      tag: known?.tag || CODEX_TAGS[slug] || (raw.visibility === 'list' ? 'Current' : 'Codex'),
      description: known?.description || raw.description || `Available through Codex CLI (${slug}).`,
      efforts,
      defaultEffort: def,
      group: 'OpenAI',
      recommended: slug === 'gpt-5.6-terra',
    });
  }
  if (bySlug.size === 0) return { models: staticList, source: 'fallback' };

  // Preserve curated order first, then append any newly discovered models.
  const ordered = [];
  const used = new Set();
  for (const slug of CODEX_ORDER) {
    if (bySlug.has(slug)) {
      ordered.push(bySlug.get(slug));
      used.add(slug);
    }
  }
  for (const slug of bySlug.keys()) {
    if (!used.has(slug)) ordered.push(bySlug.get(slug));
  }
  // Keep static presets available even if the live catalog drops one mid-session.
  for (const m of staticList) {
    if (!ordered.some((x) => x.id === m.id)) ordered.push(m);
  }
  if (ordered.length && !ordered.some((m) => m.recommended)) ordered[0].recommended = true;
  return { models: ordered, source: 'cli' };
}

/* ----------------------------- Claude (Anthropic) ----------------------------- */

const CLAUDE_FAMILIES = ['opus', 'fable', 'sonnet', 'haiku'];
const CLAUDE_FAMILY_RANK = { opus: 0, fable: 1, sonnet: 2, haiku: 3 };
const CLAUDE_META = {
  opus: { tag: 'Flagship', description: 'Anthropic’s most capable model for architecture, hard bugs and deep reasoning.', defaultEffort: 'high' },
  fable: { tag: 'Creative', description: 'Expressive writing, design thinking, storyboards and direction.', defaultEffort: 'medium' },
  sonnet: { tag: 'Balanced', description: 'Balanced speed and intelligence for everyday engineering.', defaultEffort: 'medium' },
  haiku: { tag: 'Fast', description: 'Fast, lightweight model for quick edits and checks.', defaultEffort: 'low' },
};

function claudeLabelFromId(id) {
  const m = /^claude-(opus|sonnet|haiku|fable)-(\d+)(?:-(\d+))?$/.exec(id);
  if (!m) return id;
  const family = m[1][0].toUpperCase() + m[1].slice(1);
  const version = m[3] ? `${m[2]}.${m[3]}` : m[2];
  return `Claude ${family} ${version}`;
}

function claudeModelFromId(id) {
  const m = /^claude-(opus|sonnet|haiku|fable)-(\d+)(?:-(\d+))?$/.exec(id);
  if (!m) return null;
  const familyKey = m[1];
  const meta = CLAUDE_META[familyKey];
  const major = Number(m[2]);
  const minor = m[3] ? Number(m[3]) : 0;
  return {
    id: `claude:${id}`,
    provider: 'claude',
    modelArg: id,
    label: claudeLabelFromId(id),
    family: 'Claude 5',
    tag: meta.tag,
    description: meta.description,
    efforts: [...CLAUDE_EFFORTS],
    defaultEffort: meta.defaultEffort,
    group: 'Anthropic',
    recommended: false,
    _familyRank: CLAUDE_FAMILY_RANK[familyKey] ?? 9,
    _major: major,
    _minor: minor,
  };
}

function sortClaudeModels(list) {
  return list.sort((a, b) => {
    if (a._familyRank !== b._familyRank) return a._familyRank - b._familyRank;
    if (a._major !== b._major) return b._major - a._major;
    if (a._minor !== b._minor) return b._minor - a._minor;
    return a.modelArg.localeCompare(b.modelArg);
  });
}

function resolveClaudeBinary() {
  const cli = findCli('claude');
  if (!cli) return null;
  try {
    if (/\.(exe|bin)$/i.test(cli)) return cli;
    if (/\.(cmd|bat)$/i.test(cli)) {
      const dir = path.dirname(cli);
      const candidates = [
        path.join(dir, 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe'),
        path.join(dir, 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude'),
      ];
      for (const c of candidates) {
        if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
      }
      const text = fs.readFileSync(cli, 'utf8');
      const m = text.match(/"([^"]*claude[^"]*\.(?:exe|bin))"/i) || text.match(/%dp0%\\([^\s"]+)/i);
      if (m) {
        const p = path.resolve(dir, m[1].replace(/%dp0%\\?/gi, ''));
        if (fs.existsSync(p)) return p;
      }
    }
  } catch {
    /* fall through */
  }
  return null;
}

/** Scan the installed native Claude binary for current-generation model ids (cached by mtime). */
function scanClaudeIdsFromBinary(exe) {
  try {
    const stat = fs.statSync(exe);
    if (!stat.isFile() || stat.size < 1024 * 1024 || stat.size > 900 * 1024 * 1024) return null;
    const key = `${exe}:${stat.size}:${stat.mtimeMs}`;
    if (claudeScanCache.key === key) return claudeScanCache.ids;
    const fd = fs.openSync(exe, 'r');
    const chunkSize = 8 * 1024 * 1024;
    const buffer = Buffer.allocUnsafe(chunkSize);
    const found = new Set();
    const re = /claude-(opus|sonnet|haiku|fable)-(\d+)(?:-(\d+))?/g;
    let pos = 0;
    let carry = Buffer.alloc(0);
    while (pos < stat.size) {
      const read = fs.readSync(fd, buffer, 0, Math.min(chunkSize, stat.size - pos), pos);
      if (read <= 0) break;
      pos += read;
      const part = buffer.subarray(0, read);
      const data = carry.length ? Buffer.concat([carry, part]) : part;
      const text = data.toString('latin1');
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(text))) {
        if (Number(m[2]) >= 5) found.add(m[0]);
      }
      carry = Buffer.from(data.subarray(Math.max(0, data.length - 96)));
    }
    fs.closeSync(fd);
    const ids = found.size ? [...found].sort() : null;
    claudeScanCache = { key, ids };
    return ids;
  } catch {
    return null;
  }
}

function discoverClaudeModels() {
  const staticList = STATIC_MODELS.filter((m) => m.provider === 'claude').map((m) => ({ ...m, group: 'Anthropic' }));
  const exe = resolveClaudeBinary();
  const ids = exe ? scanClaudeIdsFromBinary(exe) : null;
  if (!ids || !ids.length) {
    return { models: staticList, source: 'fallback' };
  }
  const fromScan = ids.map(claudeModelFromId).filter(Boolean);
  sortClaudeModels(fromScan);
  // Merge any static presets not found in the binary scan, then dedupe by modelArg.
  const seen = new Set(fromScan.map((m) => m.modelArg));
  for (const m of staticList) {
    if (!seen.has(m.modelArg)) {
      const parsed = claudeModelFromId(m.modelArg);
      if (parsed) fromScan.push(parsed);
    }
  }
  sortClaudeModels(fromScan);
  const clean = fromScan.map(({ _familyRank, _major, _minor, ...m }) => m);
  if (clean.length && !clean.some((m) => m.recommended)) clean[0].recommended = true;
  return { models: clean, source: exe ? 'cli-scan' : 'fallback' };
}

/* ----------------------------- OpenCode (Ollama Cloud + OpenCode) ----------------------------- */

function staticOpenCode() {
  return STATIC_MODELS.filter((m) => m.provider === 'opencode').map((m) => ({
    ...m,
    group: m.modelArg.startsWith('ollama-cloud/') ? 'Ollama Cloud' : 'OpenCode',
    efforts: m.efforts?.length ? [...m.efforts] : ['default'],
    defaultEffort: m.defaultEffort || 'default',
  }));
}

function opencodeModelFromLine(line, curatedMap) {
  const slash = line.indexOf('/');
  if (slash <= 0) return null;
  const upstream = line.slice(0, slash);
  const modelName = line.slice(slash + 1);
  const known = curatedMap[line];
  const group = upstream === 'ollama-cloud' ? 'Ollama Cloud' : upstream === 'opencode' ? 'OpenCode' : upstream[0].toUpperCase() + upstream.slice(1);
  const isFree = /-free$/i.test(modelName) || known?.tag === 'Free' || (upstream === 'opencode' && modelName === 'big-pickle');
  const meta = modelsDev.data?.[upstream]?.models?.[modelName] || null;
  const mdName = meta?.name && meta.name.toLowerCase() !== modelName.toLowerCase() ? meta.name : null;
  const label = known?.label || mdName || prettifyModelName(modelName);
  const info = meta
    ? effortInfoFromMeta(meta)
    : {
        efforts: known?.efforts?.length ? [...known.efforts] : ['default'],
        defaultEffort: known?.defaultEffort && (known.efforts || []).includes(known.defaultEffort) ? known.defaultEffort : known?.efforts?.[0] || 'default',
      };
  const desc = known?.description || (meta?.description ? `${meta.description.slice(0, 170)}${meta.description.length > 170 ? '…' : ''}` : `${label} via ${group} on OpenCode CLI.`);
  return {
    id: `opencode:${line}`,
    provider: 'opencode',
    modelArg: line,
    label,
    family: known?.family || group,
    tag: known?.tag || (isFree ? 'Free' : group === 'Ollama Cloud' ? 'Cloud' : 'Hosted'),
    description: desc,
    efforts: info.efforts,
    defaultEffort: info.defaultEffort,
    group,
    recommended: line === 'ollama-cloud/deepseek-v4.1-flash:1214',
  };
}

const OPENCODE_PRIORITY = [
  'ollama-cloud/deepseek-v4.1-flash:1214',
  'ollama-cloud/kimi-k2.7-code',
  'ollama-cloud/glm-5.3',
  'ollama-cloud/minimax-m3',
  'ollama-cloud/deepseek-v4.1-flash',
  'ollama-cloud/kimi-k3.1-pro',
  'ollama-cloud/glm-5.4',
  'ollama-cloud/deepseek-v4-pro',
  'ollama-cloud/mistral-large-4',
  'ollama-cloud/nemotron-3-ultra',
  'opencode/big-pickle',
];

function discoverOpenCodeModels() {
  const staticList = staticOpenCode();
  const curatedMap = Object.fromEntries(staticList.map((m) => [m.modelArg, m]));
  let lines = null;
  try {
    const res = runCliSync('opencode', ['models'], { timeout: 25000 });
    if (res.ok) {
      lines = (res.stdout || '')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => /^[A-Za-z0-9._-]+\/[A-Za-z0-9._:@-]+$/.test(l));
    }
  } catch {
    lines = null;
  }
  if (!lines || !lines.length) {
    return { models: staticList, source: 'fallback' };
  }
  const dynamic = lines.map((l) => opencodeModelFromLine(l, curatedMap)).filter(Boolean);
  // Curated favourites first, then the rest grouped by upstream provider order.
  const byArg = new Map(dynamic.map((m) => [m.modelArg, m]));
  const ordered = [];
  const used = new Set();
  for (const arg of OPENCODE_PRIORITY) {
    if (byArg.has(arg)) {
      ordered.push(byArg.get(arg));
      used.add(arg);
    }
  }
  for (const m of dynamic) {
    if (!used.has(m.modelArg)) {
      ordered.push(m);
      used.add(m.modelArg);
    }
  }
  // Keep curated presets valid even if the live list is temporarily empty.
  for (const m of staticList) {
    if (!ordered.some((x) => x.id === m.id)) ordered.push(m);
  }
  // Group ordering: Ollama Cloud block, then OpenCode / other upstreams.
  const groupRank = (m) => (m.group === 'Ollama Cloud' ? 0 : m.group === 'OpenCode' ? 1 : 2);
  const head = ordered.filter((m) => OPENCODE_PRIORITY.includes(m.modelArg));
  const tail = ordered.filter((m) => !OPENCODE_PRIORITY.includes(m.modelArg));
  tail.sort((a, b) => groupRank(a) - groupRank(b));
  const final = [...head, ...tail];
  if (final.length && !final.some((m) => m.recommended)) final[0].recommended = true;
  return { models: final, source: 'cli' };
}

/* ----------------------------- Public API ----------------------------- */

/** Synchronously build (or return cached) live model catalog from installed CLIs. */
export function getCatalogModels({ refresh = false } = {}) {
  const now = Date.now();
  if (!refresh && cache.models.length && now - cache.at < TTL_MS) return cache;

  const codex = discoverCodexModels();
  const claude = discoverClaudeModels();
  const opencode = discoverOpenCodeModels();
  const models = [...codex.models, ...claude.models, ...opencode.models];
  cache = {
    at: now,
    models,
    sources: { codex: codex.source, claude: claude.source, opencode: opencode.source },
    providers: detectProviders(refresh),
  };
  seedModels = models;
  persistCatalog(models);
  return cache;
}

export function getModelById(id, { refreshIfMissing = true } = {}) {
  if (!id) return null;
  if (STATIC_MODEL_MAP[id]) {
    const staticModel = STATIC_MODEL_MAP[id];
    // Prefer a live/persisted entry when it has richer effort metadata for the same id.
    const live = cache.models.find((m) => m.id === id) || seedModels.find((m) => m.id === id);
    return live || staticModel;
  }
  let found = cache.models.find((m) => m.id === id) || seedModels.find((m) => m.id === id);
  if (!found) {
    const c = getCatalogModels({ refresh: refreshIfMissing });
    found = c.models.find((m) => m.id === id);
  }
  if (!found && !refreshIfMissing) {
    const c = getCatalogModels();
    found = c.models.find((m) => m.id === id);
  }
  return found || null;
}

/** Async catalog: refreshes models.dev metadata (effort variants, names) before building. */
export async function getCatalog({ refresh = false } = {}) {
  const mdChanged = await loadModelsDev(refresh);
  const c = getCatalogModels({ refresh: refresh || mdChanged });
  return {
    agents: AGENTS,
    models: c.models,
    efforts: EFFORTS,
    providers: c.providers,
    sources: c.sources,
    updatedAt: new Date(c.at).toISOString(),
  };
}

export function invalidateCatalog() {
  cache.at = 0;
}
