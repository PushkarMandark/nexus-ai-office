/**
 * Nothing creative is "done" because its maker says so.
 *
 *   task finished ──► Nexus measures the files ──► a second specialist looks at them ──► report to the founder
 *                            │ faults                      │ faults
 *                            └──────► back to the maker ◄──┘            (at most MAX_ROUNDS corrections)
 *
 * Measuring runs outside the agents, with the same tools they have, so a result cannot be talked into being
 * good. What numbers cannot judge (does it look right, is it what was asked) goes to a colleague who did not
 * make it. A measured fault that survives a correction unchanged may be intended; then the colleague decides,
 * instead of sending the maker round in circles. The founder's report waits until all this is over.
 *
 * The state lives in the agent's entry in project.json, so it survives a restart.
 */
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { GAME_TEMPLATES } from '../shared/game-studio.js';
import { recordFinishedRun } from './performance.mjs';
import { HttpError, agentOf, saveProject, teamOf } from './projects.mjs';
import { runOrQueue } from './queue.mjs';
import { reviewTargets } from './review-check.mjs';
import { emitPerformance, emitToProject, getActiveRun, stopAgentRun } from './runs.mjs';
import { TOOLS_DIR, reviewGuide, studioSkills, studioTools } from './studio.mjs';

export const LEVELS = ['full', 'measure', 'off'];
const MAX_ROUNDS = Math.max(0, Number(process.env.NEXUS_GATE_ROUNDS ?? 3));
const TOOL_MS = 200000;
const CHECKED_KINDS = new Set(['task', 'team', 'handoff', 'visual', 'rework', 'relay', 'approval']);
const SKIP_DIRS = /^(node_modules|dist|build|out|release|coverage|vendor|references?|test-results|playwright-report|textures|materials|frames|Library|Temp|Intermediate|DerivedDataCache|__pycache__)$/;

const KINDS = {
  model: /\.(glb|gltf|fbx|blend)$/i,
  video: /\.(mp4|mov|webm|m4v)$/i,
  sound: /\.(wav|mp3|m4a|ogg|flac)$/i,
  ui: /\.(html?|css|scss|tsx|jsx|vue|svelte)$/i,
  image: /\.(png|jpe?g|webp|svg)$/i,
};
/** Who looks at what, best suited first. */
const REVIEWERS = {
  model: ['jd-technical-artist', 'jd-3d-artist', 'jd-character-artist', 'jd-environment-artist', 'jd-game-animator', 'jd-game-director', 'game-designer', 'designer'],
  video: ['jd-game-director', 'jd-cinematics-artist', 'jd-video-editor', 'jd-motion-designer', 'composer', 'designer'],
  sound: ['composer', 'jd-music-composer', 'jd-sound-designer'],
  effect: ['jd-vfx-artist', 'jd-fx-td', 'jd-technical-artist', 'game-designer', 'designer'],
  ui: ['designer', 'jd-game-ui-artist', 'jd-ux-researcher', 'jd-graphic-designer', 'frontend', 'qa'],
  image: ['designer', 'jd-graphic-designer', 'jd-game-ui-artist', 'jd-texture-artist'],
};
/** What the second pair of eyes looks for. */
const CRITERIA = {
  model: 'Meshes: proportions and outline against the request or reference, clean shading without dents or stretched textures, joints that bend without collapsing, sensible detail for its size on screen. Animation: weight, timing, feet that do not slide, a loop without a jump. World: scale, composition, paths that make sense, nothing floating or sunk.',
  video: 'Story and order of the shots, pace, cuts on movement, framing, readable titles that stay long enough, colour that matches from shot to shot, sound that fits the picture, a clean start and end.',
  sound: 'You cannot hear. Judge what can be read: the score (motif, harmony, variation, dynamics), length, loop, loudness, stems, and whether style and tempo fit the request. Say plainly that the founder still has to listen.',
  effect: 'Shape and layers, timing (build-up, impact, fading), brightness against light and dark backgrounds, no hard edges or square borders, a loop without a jump.',
  ui: 'Clear order of importance, one obvious main action per screen, consistent spacing, type sizes and colours, alignment, states for empty, loading, error, hover, focus and disabled, phone and desktop, wording a newcomer understands, keyboard use.',
  image: 'Composition, legibility, the right format and size, no artefacts, and a fit with the rest of the project.',
};

const jobs = new Set(); // measurements running in this process
let lane = Promise.resolve(); // one at a time: rendering is heavy
let afterwards = () => {};
/** Called when a check has ended or needs somebody to work, so that waiting work can start. */
export const onGateMoved = (fn) => {
  afterwards = fn;
};

/* ------------------------------------ measuring ------------------------------------ */

function runTool(cmd, args, env = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let out = '';
    const keep = (d) => {
      out = (out + d).slice(-2e6);
    };
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    if (child.pid) {
      try {
        os.setPriority(child.pid, 5); // never in the way of the founder's own work
      } catch {
        /* not allowed here */
      }
    }
    const timer = setTimeout(() => child.kill('SIGKILL'), TOOL_MS);
    child.on('error', () => (clearTimeout(timer), resolve(null)));
    child.on('close', () => {
      clearTimeout(timer);
      const line = out.match(/^NEXUS3D (\{.*\})$/m)?.[1] || out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1);
      try {
        resolve(JSON.parse(line));
      } catch {
        resolve(null);
      }
    });
  });
}

/** A file that has not changed since the last round need not be measured again. A page can: its styles live elsewhere. */
const known = new Map();
async function measureOnce(project, f) {
  if (f.kind === 'ui') return measureFile(project, f);
  const hash = crypto.createHash('sha1').update(f.kind);
  for await (const part of fs.createReadStream(path.join(project.folder, f.file))) hash.update(part);
  const key = hash.digest('hex');
  if (!known.has(key)) {
    const result = await measureFile(project, f);
    if (result.note) return result; // could not be measured: try again next time
    if (known.size > 500) known.clear();
    known.set(key, result);
  }
  return structuredClone(known.get(key));
}

async function measureFile(project, { kind, file }) {
  const t = studioTools();
  const abs = /^https?:/.test(file) ? file : path.join(project.folder, file);
  const node = (tool, ...args) => runTool(process.execPath, [path.join(TOOLS_DIR, tool), ...args], { ELECTRON_RUN_AS_NODE: '1', NEXUS_FFMPEG: t.ffmpeg || 'ffmpeg', NEXUS_FFPROBE: t.ffprobe || 'ffprobe' });
  const verdict = (r, facts) => (r ? (r.ok ? { problems: r.problems || [], facts } : { problems: [`It could not be checked: ${r.error}`] }) : { problems: [], note: 'The measurement did not finish.' });
  if (kind === 'model') {
    // Mesh gate: fast structural validation (glTF rules, topology, normals, UVs, budgets, rig, loop seams, LODs).
    const problems = [];
    const facts = [];
    const mesh = await node('nexus-mesh-check.mjs', abs);
    if (!mesh) return { problems: [], note: 'The mesh check did not finish.' };
    if (mesh.error) problems.push(`Mesh gate could not read the file: ${mesh.error}`);
    else {
      problems.push(...(mesh.problems || []));
      if (mesh.facts) facts.push(mesh.facts);
    }
    if (!t.blender) {
      facts.push('Blender deep-inspect skipped (not installed)');
      return { problems, facts: facts.join(' · ') };
    }
    const blender = (...args) => runTool(t.blender, ['-b', '--factory-startup', '--python-exit-code', '1', '--python', path.join(TOOLS_DIR, 'nexus3d.py'), '--', ...args]);
    const seen = await blender('inspect', abs);
    if (seen?.ok) {
      facts.push(`Blender: ${seen.triangles} triangles, ${seen.size_m?.join(' × ')} m, ${seen.bones} bones, clips: ${seen.clips?.join(', ') || 'none'}`);
      // Broken pieces fly apart on purpose, so tearing is only a fault in things with a skeleton of their own.
      if (seen.bones && seen.clips?.some((c) => !/shatter|break|destroy/i.test(c))) {
        const motion = await blender('motion', abs);
        if (motion?.ok) problems.push(...motion.problems.filter((p) => !/^(shatter|break|destroy)/i.test(p)));
      }
    } else if (seen && !seen.ok) {
      problems.push(`Blender could not inspect the model: ${seen.error || 'unknown error'}`);
    }
    return { problems, facts: facts.join(' · ') };
  }
  if (kind === 'video' || kind === 'sound') {
    if (!t.ffmpeg || !t.ffprobe) return { problems: [], note: 'FFmpeg is not installed.' };
    const r = await node('nexus-video.mjs', 'check', abs);
    return verdict(r, r?.ok ? `${Math.round(r.seconds * 10) / 10} s${r.width ? `, ${r.width}×${r.height}, ${r.fps} fps` : ''}, ${r.loudness_lufs ?? 'no'} LUFS` : '');
  }
  if (kind === 'effect') return { problems: JSON.parse(fs.readFileSync(abs, 'utf8')).problems || [] };
  if (kind === 'ui') {
    const shots = path.join('.nexus', 'checks', crypto.createHash('sha1').update(file).digest('hex').slice(0, 8));
    const r = await node('nexus-ui.mjs', 'check', abs, '--root', project.folder, '--out', path.join(project.folder, shots));
    if (r && !r.ok && /No Chrome|could not start/.test(r.error)) return { problems: [], note: r.error };
    return { ...verdict(r), ...(r?.screens?.length ? { facts: `pictures of phone, tablet and desktop in ${shots.split(path.sep).join('/')}/` } : {}) };
  }
  return { problems: [] };
}

/** Files that changed since `since` and that somebody will look at, listen to or play. */
export function findDeliverables(project, since) {
  const found = [];
  let entries = 0;
  const walk = (rel, depth) => {
    let items;
    try {
      items = fs.readdirSync(path.join(project.folder, rel), { withFileTypes: true });
    } catch {
      return;
    }
    for (const d of items) {
      if (++entries > 40000) return;
      if (d.name.startsWith('.')) continue;
      const file = rel ? `${rel}/${d.name}` : d.name;
      if (d.isDirectory()) {
        if (depth < 9 && !SKIP_DIRS.test(d.name)) walk(file, depth + 1);
        continue;
      }
      if (!d.isFile()) continue;
      let kind = Object.keys(KINDS).find((k) => KINDS[k].test(d.name));
      const effect = !kind && d.name.endsWith('.json');
      if (!kind && !effect) continue;
      if (/_(LOD\d+|Collision|Terrain)\.|\.(preview|poster|test|spec|stories)\./.test(d.name) || /_stems$/.test(rel)) continue;
      const stat = fs.statSync(path.join(project.folder, file), { throwIfNoEntry: false });
      if (!stat || stat.mtimeMs < since) continue;
      if (effect) {
        if (stat.size > 20000 || !fs.readFileSync(path.join(project.folder, file), 'utf8').includes('"nexus": "vfx"')) continue;
        kind = 'effect';
      }
      found.push({ kind, file, at: stat.mtimeMs });
    }
  };
  walk('', 0);
  const has = (re) => found.some((f) => re.test(f.file));
  // The same model often lies there for Blender, the browser, Unity and Unreal: the GLB speaks for all of them.
  const useful = found.filter((f) => f.kind !== 'model' || /\.gl(b|tf)$/i.test(f.file) || (!has(/\.gl(b|tf)$/i) && (/\.fbx$/i.test(f.file) || !has(/\.fbx$/i))));
  // The sheet of an effect and its frames belong to the effect.
  const effects = useful.filter((f) => f.kind === 'effect').map((f) => path.posix.dirname(f.file));
  return useful.filter((f) => f.kind !== 'image' || !effects.includes(path.posix.dirname(f.file))).sort((a, b) => b.at - a.at);
}

/** Measures at most a few files of each kind, the newest first. */
async function measure(project, files) {
  const picked = [];
  for (const [kind, limit] of [['ui', 4], ['model', 5], ['video', 3], ['effect', 6], ['sound', 6]]) {
    let mine = files.filter((f) => f.kind === kind);
    if (kind === 'ui' && mine.length) {
      const pages = mine.filter((f) => /\.html?$/i.test(f.file) && !/(^|\/)index\.html$/.test(f.file));
      const app = mine.some((f) => !/\.html?$/i.test(f.file)) ? (await reviewTargets(project).catch(() => [])).find((x) => x.running) : null;
      const index = mine.filter((f) => /(^|\/)index\.html$/.test(f.file) && !fs.existsSync(path.join(project.folder, path.dirname(f.file), 'package.json')));
      mine = [...(app ? [{ kind, file: app.url }] : []), ...index, ...pages];
      if (!mine.length) picked.push({ kind, file: files.find((f) => f.kind === 'ui').file, problems: [], note: 'The app is not running, so its screens could not be measured.' });
    }
    picked.push(...mine.slice(0, limit));
  }
  const results = [];
  for (const f of picked) {
    if (f.problems) results.push(f);
    else {
      const job = lane.then(() => measureOnce(project, f)).catch((err) => ({ problems: [], note: `Not measured: ${err.message}` }));
      lane = job.then(() => {});
      results.push({ kind: f.kind, file: f.file, ...(await job) });
    }
  }
  return results.map((r) => ({ ...r, problems: r.problems.map((p) => String(p).slice(0, 400)).slice(0, 12) }));
}

/** For team goals: every fault that can be measured in what the team has made. */
export async function measuredFaults(project, since) {
  if (levelOf(project) === 'off') return [];
  const results = await measure(project, findDeliverables(project, since));
  return results.flatMap((r) => r.problems.map((p) => `${r.file}: ${p}`));
}

/* ------------------------------------ the loop ------------------------------------ */

export const levelOf = (project) => (LEVELS.includes(project.quality) ? project.quality : 'full');

export function setLevel(project, level) {
  if (!LEVELS.includes(level)) throw new HttpError(400, 'Choose how results are checked.');
  project.quality = level;
  saveProject(project);
}

export const gateActive = (state) => state?.gate?.status === 'active';

function commit(project, gate) {
  if (project.agents[gate.agentId]) saveProject(project);
  emitToProject(project.id, { type: 'gate', agentId: gate.agentId, gate: { ...gate, report: undefined } });
}

const mentioned = (run, message) => {
  const text = `${message.content}\n${JSON.stringify(run.steps || [])}`.toLowerCase();
  return (f) => text.includes(path.posix.basename(f.file).toLowerCase());
};

function madeBy(project, run, message) {
  const files = findDeliverables(project, run.startedAt - 1500);
  const shared = teamOf(project).some((a) => a.id !== run.agentId && (getActiveRun(project.id, a.id) || Date.parse(project.agents[a.id]?.lastRunAt || 0) > run.startedAt));
  // While others work in the same folder, only what this person talks about is certainly theirs.
  const mine = shared ? files.filter(mentioned(run, message)) : files;
  const agent = agentOf(project, run.agentId);
  const artist = agent.id === 'designer' || Object.values(studioSkills(agent)).some(Boolean);
  // A tester's screenshots are evidence, not artwork.
  return mine.filter((f) => f.kind !== 'image' || artist).slice(0, 60);
}

/**
 * A run ended. True when its report has to wait for the check. Runs of the check itself end up here too.
 */
export function holdForCheck(project, run, message) {
  if (run.gate) {
    onGateRun(project, run, message);
    return true;
  }
  // Waiting for the founder's approval in the secure terminal: the quality check starts after the continuation run.
  if (run.approvalRequest || project.agents[run.agentId]?.approval?.status === 'pending') return false;
  if (message.status !== 'done' || run.goal || !CHECKED_KINDS.has(run.kind) || levelOf(project) === 'off') return false;
  const state = project.agents[run.agentId];
  const files = madeBy(project, run, message);
  if (!files.length) return false;
  const old = gateActive(state) ? state.gate : null;
  if (old && old.root === run.relay?.rootTaskId) {
    // A teammate's answer came in and the lead went on with the same task: check the newer state.
    old.files = merge(old.files, files);
    old.report = message.content.slice(0, 16000);
    goMeasure(project, old);
    return true;
  }
  if (old) finish(project, old, 'open', 'A newer task began before the check was over.');
  state.gate = {
    id: `gate_${crypto.randomBytes(5).toString('hex')}`,
    agentId: run.agentId,
    status: 'active',
    phase: 'measuring',
    step: 0,
    round: 0,
    maxRounds: MAX_ROUNDS,
    root: run.relay?.rootTaskId || run.runId,
    task: String(run.task || '').slice(0, 8000),
    origin: { runId: run.runId, agentId: run.agentId, kind: run.kind, task: String(run.task || '').slice(0, 4000), durationMs: message.durationMs || 0 },
    startedAt: Date.now(),
    files: files.map(({ kind, file }) => ({ kind, file })),
    report: message.content.slice(0, 16000),
    measured: [],
    issues: [],
    scores: [],
    lastFaults: '',
  };
  goMeasure(project, state.gate);
  return true;
}

const merge = (a, b) => [...b.map(({ kind, file }) => ({ kind, file })), ...a.filter((x) => !b.some((y) => y.file === x.file))].slice(0, 60);
const current = (project, gate) => project.agents[gate.agentId]?.gate === gate && gate.status === 'active';

function goMeasure(project, gate) {
  gate.phase = 'measuring';
  const step = ++gate.step;
  commit(project, gate);
  jobs.add(gate.id);
  const files = gate.files.filter((f) => fs.existsSync(path.join(project.folder, f.file)));
  measure(project, files)
    .catch(() => [])
    .then((measured) => {
      if (gate.step === step) jobs.delete(gate.id);
      if (!current(project, gate) || gate.step !== step) return;
      gate.measured = measured;
      const faults = measured.flatMap((m) => m.problems.map((p) => ({ what: p, where: m.file, measured: true })));
      const signature = faults.map((f) => `${f.where}|${f.what.replace(/[\d.]+/g, '#')}`).sort().join('\n');
      const contested = signature && signature === gate.lastFaults;
      gate.lastFaults = signature;
      if (faults.length && !contested) goFix(project, gate, faults);
      else if (levelOf(project) === 'full') goReview(project, gate);
      else finish(project, gate, faults.length ? 'open' : 'passed', faults.length ? 'The same measured faults are still there after a correction.' : '', faults);
    });
}

const listIssues = (issues) => issues.map((i, n) => `${n + 1}. ${i.where ? `${i.where}: ` : ''}${i.what}${i.fix ? `\n   Suggested: ${i.fix}` : ''}`).join('\n');

function hand(project, gate, agentId, role, params) {
  try {
    runOrQueue(project, agentId, { kind: 'gate', gate: { id: gate.id, agentId: gate.agentId, role, step: gate.step }, ...params }, { first: true });
    commit(project, gate);
  } catch (err) {
    finish(project, gate, 'open', err.message);
  }
}

function goFix(project, gate, issues, from = null) {
  gate.issues = issues;
  if (gate.round >= gate.maxRounds) return finish(project, gate, 'open', `Still open after ${gate.round} correction${gate.round === 1 ? '' : 's'}.`, issues);
  gate.round += 1;
  gate.phase = 'fixing';
  gate.step += 1;
  const list = listIssues(issues);
  return hand(project, gate, gate.agentId, 'fix', {
    display: `Check ${gate.round} of ${gate.maxRounds}${from ? ` by ${from.firstName}` : ''}: ${issues.length} point${issues.length === 1 ? '' : 's'} to correct\n\n${list}`,
    from: from ? { agentId: from.id, name: from.name, role: from.role } : null,
    message: `Your result is not accepted yet. ${from ? `${from.name} (${from.role}) looked at it` : 'Nexus measured the finished files'} and found:

${list}

Original task:
${gate.task}

Correct these points in the files themselves, starting with the cause rather than the symptom, and do not damage what was good. If the same approach has failed before, choose another one. Then run the check yourself and look at the result (pictures, stills, preview) before you answer. If a point is intended or impossible, leave it and say exactly why: a colleague will decide. Reply with what you changed for each point and the full list of finished files.`,
  });
}

function pickReviewer(project, gate) {
  // In mixed work the part people look at most decides who judges it.
  const kinds = ['ui', 'model', 'video', 'effect', 'sound', 'image'].filter((k) => gate.files.some((f) => f.kind === k));
  const wanted = kinds.flatMap((k) => REVIEWERS[k]);
  const crafts = new Set(GAME_TEMPLATES.map((t) => t.id));
  const maker = agentOf(project, gate.agentId);
  const rank = (a) => {
    const own = wanted.indexOf(a.jdTemplateId || a.id);
    if (own >= 0) return own;
    if (crafts.has(maker?.jdTemplateId) && crafts.has(a.jdTemplateId)) return 50;
    return { designer: 60, qa: 61, pm: 70 }[a.id] ?? 80;
  };
  const free = (a) => (getActiveRun(project.id, a.id) || project.agents[a.id]?.queueHeld ? 8 : 0);
  return teamOf(project)
    .filter((a) => a.id !== gate.agentId && project.agents[a.id])
    .sort((a, b) => rank(a) + free(a) - rank(b) - free(b))[0];
}

function goReview(project, gate) {
  const reviewer = pickReviewer(project, gate);
  const faults = gate.measured.flatMap((m) => m.problems.map((p) => ({ what: p, where: m.file, measured: true })));
  if (!reviewer) return finish(project, gate, faults.length ? 'open' : 'passed', 'Nobody else is here for a second look.', faults);
  gate.phase = 'reviewing';
  gate.step += 1;
  gate.reviewer = { id: reviewer.id, firstName: reviewer.firstName, name: reviewer.name, role: reviewer.role };
  const maker = agentOf(project, gate.agentId);
  const kinds = [...new Set(gate.files.map((f) => f.kind))];
  const measured = gate.measured.map((m) => `- ${m.file}: ${m.problems.length ? m.problems.join(' ') : m.note || 'no faults measured'}${m.facts ? ` (${m.facts})` : ''}`).join('\n');
  return hand(project, gate, reviewer.id, 'review', {
    display: `Second look at ${maker.firstName}’s result${gate.round ? `, after correction ${gate.round}` : ''}`,
    from: { agentId: maker.id, name: maker.name, role: maker.role },
    message: `# Quality check
${maker.name} (${maker.role}) says this task is done. You did not make it. Find out whether the founder would be happy with it. Change nothing.

Task:
${gate.task}

Finished files:
${gate.files.slice(0, 40).map((f) => `- ${f.file}`).join('\n')}

Measured by Nexus:
${measured || '- nothing to measure'}

What ${maker.firstName} says:
${gate.report.slice(0, 5000)}
${gate.issues.length ? `\nAsked for in the last round (check each one):\n${listIssues(gate.issues)}\n` : ''}
How to judge:
1. Compare with the task word by word: is everything there that was asked for, and is it the right thing?
2. Look at the real result, never only at code or numbers. Make pictures where there are none, and open them. If you cannot see something, say so instead of guessing.
3. ${kinds.map((k) => CRITERIA[k]).join('\n   ')}
4. A measured fault that is still listed was contested or left: decide whether it matters here.
5. Only list what really has to change, at most 8 points, each exact enough to act on. Matters of taste are not faults. If it is good, pass it.
${reviewGuide(kinds)}

End your reply with exactly one block (valid JSON):
[[nexus-check]]
{"verdict": "pass", "score": 8, "looked_at": ["what you opened or rendered"], "issues": [{"what": "what is wrong", "where": "file, part, second or screen", "fix": "how to correct it"}]}
[[/nexus-check]]
"pass" needs a score of 7 or more out of 10 and no open point that the founder would send back; otherwise "fix".`,
  });
}

export function parseCheck(text) {
  const block = [...String(text || '').matchAll(/\[\[nexus-check\]\]([\s\S]*?)(?:\[\[\/nexus-check\]\]|$)/g)].pop()?.[1];
  if (!block) return null;
  try {
    const raw = JSON.parse(block.slice(block.indexOf('{'), block.lastIndexOf('}') + 1));
    const line = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
    const issues = (Array.isArray(raw.issues) ? raw.issues : []).map((i) => ({ what: line(i?.what ?? i, 600), where: line(i?.where, 160), fix: line(i?.fix, 600) })).filter((i) => i.what).slice(0, 8);
    const score = Math.min(10, Math.max(0, Number(raw.score)));
    if (!['pass', 'fix'].includes(raw.verdict) || Number.isNaN(score)) return null;
    // A pass that lists nothing but praise is a pass; a low score is not, whatever the word says.
    return { pass: raw.verdict === 'pass' && score >= 7, score, issues, looked: (Array.isArray(raw.looked_at) ? raw.looked_at : []).map((x) => line(x, 160)).filter(Boolean).slice(0, 12) };
  } catch {
    return null;
  }
}

export const stripCheck = (text) => text.replace(/\[\[nexus-check\]\][\s\S]*?(\[\[\/nexus-check\]\]|$)/g, '').trim();

function onGateRun(project, run, message) {
  const gate = project.agents[run.gate.agentId]?.gate;
  if (!gate || gate.id !== run.gate.id || gate.status !== 'active' || gate.step !== run.gate.step) return;
  const faults = gate.measured.flatMap((m) => m.problems.map((p) => ({ what: p, where: m.file, measured: true })));
  if (run.gate.role === 'fix') {
    if (message.status !== 'done') return void finish(project, gate, 'open', message.status === 'stopped' ? 'You stopped the correction.' : 'The correction failed. The result before it is kept.', gate.issues);
    gate.report = message.content.slice(0, 16000);
    gate.files = merge(gate.files, madeBy(project, run, message));
    return void goMeasure(project, gate);
  }
  const who = gate.reviewer?.firstName || 'The reviewer';
  if (message.status !== 'done') return void finish(project, gate, 'open', message.status === 'stopped' ? 'You stopped the second look.' : `${who} could not finish the second look.`, faults);
  const check = parseCheck(run.rawContent || message.content);
  if (!check) return void finish(project, gate, 'open', `${who}’s answer had no readable verdict.`, faults);
  gate.scores.push(check.score);
  gate.looked = check.looked;
  if (check.pass) return void finish(project, gate, 'passed', '', check.issues);
  if (!check.issues.length) check.issues.push({ what: stripCheck(run.rawContent || message.content).slice(0, 600) || 'Not good enough yet.', where: '', fix: '' });
  return void goFix(project, gate, check.issues, gate.reviewer);
}

function finish(project, gate, status, note = '', issues = []) {
  gate.status = status;
  gate.phase = 'over';
  gate.step += 1;
  gate.note = note;
  gate.issues = issues;
  gate.finishedAt = new Date().toISOString();
  jobs.delete(gate.id);
  const rounds = gate.round ? `after ${gate.round} correction${gate.round === 1 ? '' : 's'}` : 'at the first try';
  const measured = gate.measured.filter((m) => !m.note);
  const missed = gate.measured.filter((m) => m.note).map((m) => `- Not measured: ${m.file}. ${m.note}`);
  const lines = [
    `### ${status === 'passed' ? `Checked and passed ${rounds}` : 'Checked, with open points'}`,
    note,
    measured.length ? `- Measured by Nexus: ${measured.length} file${measured.length === 1 ? '' : 's'}` : '',
    ...missed,
    gate.scores.length ? `- Second look by ${gate.reviewer.name}: ${gate.scores.map((s) => `${s}/10`).join(' → ')}${gate.looked?.length ? ` (looked at: ${gate.looked.join('; ')})` : ''}` : '',
    issues.length ? `\n${status === 'passed' ? 'Small remarks' : 'Still open'}:\n${issues.map((i) => `- ${i.where ? `${i.where}: ` : ''}${i.what}`).join('\n')}` : '',
  ];
  const report = `${gate.report}\n\n${lines.filter(Boolean).join('\n')}`;
  const ts = gate.finishedAt;
  if (recordFinishedRun(project, gate.origin, { status: 'done', ts, durationMs: gate.origin.durationMs + (Date.now() - gate.startedAt), content: report })) emitPerformance(project);
  commit(project, gate);
  afterwards();
}

/* ------------------------------------ founder and restart ------------------------------------ */

/** The founder is content with the result as it is. */
export function acceptAsIs(project, agentId) {
  const gate = project.agents[agentId]?.gate;
  if (!gateActive({ gate })) throw new HttpError(409, 'This check is already over.');
  finish(project, gate, 'open', 'You accepted the result as it is.', gate.issues);
  for (const [id, state] of Object.entries(project.agents)) {
    const before = state.queue?.length;
    if (before) state.queue = state.queue.filter((q) => q.params.gate?.id !== gate.id);
    if (before !== state.queue?.length) emitToProject(project.id, { type: 'queue', agentId: id, queue: state.queue, queueHeld: state.queueHeld || null });
    if (getActiveRun(project.id, id)?.gate?.id === gate.id) stopAgentRun(project.id, id);
  }
  saveProject(project);
}

/** A step of the check will never run: it was removed from a queue, or could not start. */
export function gateStepLost(project, params, why) {
  const gate = project.agents[params.gate.agentId]?.gate;
  if (gate?.id === params.gate.id && gateActive({ gate }) && gate.step === params.gate.step) finish(project, gate, 'open', why, gate.issues);
}

/** After a restart: a check whose measurement or run was lost starts that step again. */
export function pumpChecks(project) {
  for (const state of Object.values(project.agents)) {
    const gate = state.gate;
    if (!gateActive(state) || jobs.has(gate.id)) continue;
    const mine = (g) => g?.id === gate.id && g.step === gate.step;
    const alive = Object.entries(project.agents).some(([id, s]) => s.queue?.some((q) => mine(q.params.gate)) || mine(getActiveRun(project.id, id)?.gate));
    if (!alive) goMeasure(project, gate);
  }
}
