import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AGENTS, AGENT_MAP, FRAME_GUIDE, defaultAgentsState } from '../shared/catalog.js';
import { AVATAR_PRESETS, GENDERS, MAX_TEAM, buildCustomAgent } from '../shared/employees.js';
import { gameTemplate } from '../shared/game-studio.js';
import { gateProtocolText, resolveGates } from '../shared/gates.js';
import { hireTemplate, projectType, workflowMarkdown } from '../shared/project-types.js';
import { getCatalogModels, getModelById } from './catalog-service.mjs';

export class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

/** The CLI an office runs on until somebody chooses another one. */
const DEFAULT_OFFICE_CLI = 'claude';
/** The model everybody starts on per CLI, when the installed CLI offers it. */
const DEFAULT_MODEL = { claude: 'claude:claude-opus-5-6' };

const state = {
  appRoot: null,
  storageDir: null,
  registryFile: null,
  workspacesDir: null,
  registry: { version: 1, projects: [] },
  cache: new Map(),
};

function normalizeFolderInput(folder) {
  let f = String(folder ?? '').trim();
  if (!f) throw new HttpError(400, 'Please provide a folder path for the project.');
  if (f === '~' || f.startsWith('~/') || f.startsWith('~\\')) {
    f = path.join(os.homedir(), f.slice(1));
  }
  if (process.platform === 'win32') {
    const withoutDrive = f.replace(/^[A-Za-z]:/, '');
    if (/[<>"|?*\u0000-\u001f]/.test(withoutDrive)) {
      throw new HttpError(400, 'That folder path contains characters Windows does not allow.');
    }
  }
  if (!path.isAbsolute(f)) f = path.resolve(path.dirname(state.workspacesDir), f);
  return path.resolve(f);
}

function projectFile(folder) {
  return path.join(folder, '.nexus', 'project.json');
}

function chatDir(folder) {
  return path.join(folder, '.nexus', 'chats');
}

function chatFile(folder, agentId) {
  return path.join(chatDir(folder), `${agentId}.json`);
}

/** Active team on a project's floor: non-fired built-in specialists + custom employees. */
export function teamOf(project) {
  const fired = new Set(Array.isArray(project?.firedBaseAgents) ? project.firedBaseAgents : []);
  const base = AGENTS.filter((a) => !fired.has(a.id));
  const custom = Array.isArray(project?.customAgents) ? project.customAgents : [];
  return [...base, ...custom];
}

export function agentOf(project, agentId) {
  return teamOf(project).find((a) => a.id === agentId) || null;
}

function customStateDefault(agent) {
  return {
    modelId: agent.defaultModel || 'codex:gpt-5.6-terra',
    effort: agent.defaultEffort || 'medium',
    status: 'idle',
    lastRunStatus: null,
    lastMessage: 'Ready when you are.',
    lastThought: null,
    lastThoughtAt: null,
    lastRunAt: null,
    sessions: {},
  };
}

/** The model everyone lands on when the office switches to a CLI: the chosen default, else its recommended one, else the first. */
function defaultModelForCli(cli) {
  const list = getCatalogModels().models.filter((m) => m.provider === cli);
  return list.find((m) => m.id === DEFAULT_MODEL[cli]) || list.find((m) => m.recommended) || list[0] || null;
}

/**
 * Keep one team member on the office CLI. Somebody already on it keeps their model and effort;
 * anybody else moves to the CLI's default. Sessions are stored per CLI, so none are lost.
 */
function alignToOfficeCli(agentState, cli, pick = defaultModelForCli(cli)) {
  if (!cli || !pick || getModelById(agentState.modelId)?.provider === cli) return;
  agentState.modelId = pick.id;
  agentState.effort = pick.defaultEffort;
}

function sanitizeCustomAgents(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set([...AGENTS.map((a) => a.id)]);
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const id = String(item.id || '').trim();
    const name = String(item.name || '').trim();
    const role = String(item.role || '').trim();
    if (!id || !name || !role || seen.has(id) || !item.appearance) continue;
    seen.add(id);
    out.push({
      ...item,
      id,
      name,
      firstName: item.firstName || name.split(' ')[0] || name,
      role,
      shortRole: item.shortRole || role.slice(0, 20),
      tagline: item.tagline || `Brings ${role} craft to the floor.`,
      color: item.color || item.appearance.accent || '#ffb066',
      skills: Array.isArray(item.skills) ? item.skills : [],
      quickPrompts: Array.isArray(item.quickPrompts) ? item.quickPrompts : [`Own your ${role} responsibilities on this project.`],
      pipeline: Array.isArray(item.pipeline) ? item.pipeline : [],
      gates:
        Array.isArray(item.gates) && item.gates.length >= 3
          ? item.gates
          : resolveGates({
              id,
              role,
              skills: Array.isArray(item.skills) ? item.skills : [],
              tasks: Array.isArray(item.tasks) ? item.tasks : [],
              jdTemplateId: item.jdTemplateId || null,
              custom: true,
            }),
      github: Array.isArray(item.github) ? item.github : [],
      tasks: Array.isArray(item.tasks) ? item.tasks : [],
      summary: item.summary || '',
      jdTemplateId: item.jdTemplateId || null,
      defaultModel: item.defaultModel || 'codex:gpt-5.6-terra',
      defaultEffort: item.defaultEffort || 'medium',
      custom: true,
      row: Number.isFinite(item.row) ? item.row : 2,
      col: Number.isFinite(item.col) ? item.col : 0,
    });
  }
  return out;
}

function readJson(file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return fallback;
  }
}

function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
}

function saveRegistry() {
  writeJson(state.registryFile, state.registry);
}

/** Merge missing/old fields and repair stale "working" state after a restart. */
function normalizeProject(raw, folder) {
  const now = new Date().toISOString();
  const customAgents = sanitizeCustomAgents(raw.customAgents);
  // Custom desks live on extra rows and wrap around the center break corner: cols 1, 3, 0, 4
  // (0-based, i.e. seats 2, 4, 1, 5). Column 2 stays open for the break corner on every row.
  const CUSTOM_COLS = [1, 3, 0, 4];
  customAgents.forEach((a, i) => {
    a.row = 2 + Math.floor(i / 4);
    a.col = CUSTOM_COLS[i % 4];
  });
  const firedBaseAgents = Array.isArray(raw.firedBaseAgents)
    ? [...new Set(raw.firedBaseAgents.filter((id) => typeof id === 'string' && AGENT_MAP[id]))]
    : [];
  const firedCustomAgents = Array.isArray(raw.firedCustomAgents) ? raw.firedCustomAgents.filter((x) => x && x.agent) : [];
  const firedSet = new Set(firedBaseAgents);
  const project = {
    version: 1,
    id: raw.id || `prj_${crypto.randomBytes(4).toString('hex')}`,
    name: String(raw.name || 'Untitled project').slice(0, 80),
    description: String(raw.description || ''),
    folder: folder || raw.folder,
    createdAt: raw.createdAt || now,
    updatedAt: raw.updatedAt || now,
    customAgents,
    firedBaseAgents,
    firedCustomAgents,
    // The one CLI the whole office runs on.
    cli: typeof raw.cli === 'string' && raw.cli ? raw.cli : DEFAULT_OFFICE_CLI,
    // The kind of project (shared/project-types.js): its team and its stages. null: the core ten, no fixed stages.
    type: projectType(raw.type) ? raw.type : null,
    agents: {},
  };
  const defaults = defaultAgentsState();
  for (const agent of [...AGENTS.filter((a) => !firedSet.has(a.id)), ...customAgents]) {
    const stored = raw.agents?.[agent.id] || {};
    const def = defaults[agent.id] || customStateDefault(agent);
    const storedModel = getModelById(stored.modelId);
    const fallbackModel = getModelById(def.modelId) || storedModel;
    const modelId = storedModel ? storedModel.id : fallbackModel ? fallbackModel.id : def.modelId;
    const effort = fallbackModel || storedModel
      ? (storedModel || fallbackModel).efforts.includes(stored.effort)
        ? stored.effort
        : (storedModel || fallbackModel).efforts.includes(def.effort)
          ? def.effort
          : (storedModel || fallbackModel).defaultEffort
      : 'medium';
    const status = stored.status === 'working' ? 'idle' : stored.status === 'error' ? 'error' : 'idle';
    project.agents[agent.id] = {
      ...def,
      ...stored,
      modelId,
      effort,
      status,
      sessions: stored.sessions && typeof stored.sessions === 'object' ? stored.sessions : {},
      lastMessage:
        stored.status === 'working'
          ? 'Previous run was interrupted — send a new task when ready.'
          : stored.lastMessage === 'Ready for the first brief.'
            ? def.lastMessage
            : stored.lastMessage || def.lastMessage,
      lastRunStatus: stored.status === 'working' ? null : stored.lastRunStatus || null,
      approval: stored.approval && stored.approval.status === 'pending' ? stored.approval : null,
    };
    alignToOfficeCli(project.agents[agent.id], project.cli);
  }
  return project;
}

export function initProjectStore({ appRoot, storageDir }) {
  state.appRoot = appRoot;
  state.storageDir = storageDir;
  state.registryFile = path.join(storageDir, 'registry.json');
  state.workspacesDir = path.join(storageDir, 'workspaces');
  state.cache.clear();
  fs.mkdirSync(state.workspacesDir, { recursive: true });

  const firstRun = !fs.existsSync(state.registryFile);
  let rawRegistry = { version: 1, projects: [] };
  if (!firstRun) {
    const parsed = readJson(state.registryFile, null);
    if (parsed && Array.isArray(parsed.projects)) rawRegistry = parsed;
  }

  // Deduplicate by folder/id while loading.
  const seen = new Set();
  state.registry = { version: 1, projects: [] };
  for (const entry of rawRegistry.projects) {
    if (!entry || !entry.folder) continue;
    const folder = path.resolve(entry.folder);
    const raw = readJson(projectFile(folder), null);
    if (!raw) continue;
    const project = normalizeProject(raw, folder);
    if (seen.has(project.id)) continue;
    seen.add(project.id);
    state.cache.set(project.id, project);
    state.registry.projects.push({ id: project.id, folder });
    // Persist normalized project + refresh local playbooks so future loads are clean.
    try {
      writeJson(projectFile(folder), project);
    } catch {
      /* read-only folder — keep in memory */
    }
    ensurePlaybooks(project);
  }
  saveRegistry();

  if (firstRun) {
    try {
      createProject({
        name: 'Lumen — AI Habit Coach',
        description:
          'Lumen is a calm, friendly AI habit coach that turns big goals into tiny daily rituals. Users pick a goal, get a personalized 30-day plan, check in with a 20-second voice or text journal, and watch streaks, mood and energy trends. The MVP needs a polished responsive web app, a secure local API, a guarded AI coaching loop, and a delightful, award-worthy interface that feels supportive rather than gamified. Lumen is completely free for everyone — no pricing, subscriptions, paywalls, accounts, sign-in or login screens, and no payment wall.',
        folder: path.join(state.workspacesDir, 'lumen-habit-coach'),
      });
    } catch (err) {
      console.warn('[nexus] Could not create starter project:', err.message);
    }
  }
}

export function getStoragePaths() {
  return {
    appRoot: state.appRoot,
    storageDir: state.storageDir,
    registryFile: state.registryFile,
    workspacesDir: state.workspacesDir,
  };
}

export function listProjects() {
  const items = [];
  for (const entry of state.registry.projects) {
    const project = state.cache.get(entry.id);
    if (!project) continue;
    items.push(projectSummary(project));
  }
  items.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  return items;
}

export function projectSummary(project, extra = {}) {
  return {
    id: project.id,
    name: project.name,
    description: project.description,
    folder: project.folder,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    ...extra,
  };
}

export function getProject(id) {
  const project = state.cache.get(id);
  if (!project) throw new HttpError(404, 'Project not found. It may have been removed from Nexus.');
  return project;
}

export function saveProject(project) {
  const file = projectFile(project.folder);
  try {
    writeJson(file, project);
  } catch (err) {
    throw new HttpError(500, `Could not save project to ${project.folder}: ${err.message}`);
  }
}

export function touchProject(project) {
  project.updatedAt = new Date().toISOString();
}

function supportsFrameVisuals(agent) {
  if (['frontend', 'designer', 'game-designer', 'composer'].includes(agent.id)) return true;
  return Boolean(agent.custom && /(design|frontend|ui|ux|game|video|film|animat|motion|creative|music|art)/i.test(`${agent.role} ${(agent.skills || []).join(' ')}`));
}

function githubLine(g) {
  if (g.repo) return `- [${g.repo}](https://github.com/${g.repo}) — ${g.why}`;
  return `- ${g.label || 'Prompt / library'}: ${g.why}`;
}

function playbookMarkdown(agent) {
  const lines = [
    `# ${agent.name} — ${agent.role} · Elite Playbook`,
    '',
    `> ${agent.tagline}`,
    '',
    '## Role charter',
    '',
    agent.charter,
    '',
    '## Elite pipeline (quality gates)',
    '',
    ...(agent.pipeline || []).map((step) => `- ${step}`),
    '',
    '## Gated delivery protocol (check → proof → revalidate)',
    '',
    gateProtocolText(agent),
    '',
    agent.custom ? '## Founder-provided GitHub skills, libraries & prompts' : '## Curated GitHub sources',
    '',
    'Study these sources for proven patterns, checklists and implementation ideas. Borrow what fits, adapt it to this project, and respect each project license.',
    '',
    ...(agent.github || []).map(githubLine),
    '',
    '## Core skills',
    '',
    ...(agent.skills || []).map((s) => `- ${s}`),
    '',
  ];
  if (supportsFrameVisuals(agent)) {
    lines.push('## Frame-by-frame visualization', '', FRAME_GUIDE, '');
  }
  lines.push('## Team relay', '', 'Use the `[[nexus-relay]]` protocol from your task brief to collaborate with teammates. Keep handoffs concrete, purposeful and inside this workspace.', '');
  return lines.join('\n');
}

function employeeOnboardingMarkdown(agent) {
  const lines = [
    `# ${agent.name} — ${agent.role}`,
    '',
    `> ${agent.tagline}`,
    '',
    '## Profile',
    '',
    `- Age: ${agent.age ?? '—'}`,
    `- Gender: ${agent.gender || '—'}`,
    `- Avatar: ${agent.avatarId || 'custom'}`,
    `- Dress color: ${agent.appearance?.dressColor || agent.appearance?.outfit || '—'}`,
    `- Accent: ${agent.color}`,
    `- Cubicle: row ${(agent.row ?? 0) + 1}, column ${(agent.col ?? 0) + 1}`,
    `- JD template: ${agent.jdTemplateId || 'created from scratch'}`,
    '',
    '## Job Description summary',
    '',
    agent.summary || agent.tagline,
    '',
    '## Skills',
    '',
    ...(agent.skills || []).map((s) => `- ${s}`),
    '',
    '## Tasks & responsibilities',
    '',
    ...(agent.tasks || []).map((t) => `- ${t}`),
    '',
    '## GitHub skills, libraries & prompts',
    '',
    ...((agent.github || []).length ? agent.github.map(githubLine) : ['- None provided yet.']),
    '',
    '## Prompt charter',
    '',
    agent.charter,
    '',
    'Local elite playbook: `.nexus/playbooks/' + agent.id + '.md`',
    '',
  ];
  return lines.join('\n');
}

/** Write/refresh the local elite playbooks inside the project's .nexus folder. */
export function ensurePlaybooks(project) {
  const dir = path.join(project.folder, '.nexus', 'playbooks');
  try {
    fs.mkdirSync(dir, { recursive: true });
    for (const agent of teamOf(project)) {
      const file = path.join(dir, `${agent.id}.md`);
      const body = playbookMarkdown(agent);
      let current = null;
      try {
        current = fs.readFileSync(file, 'utf8');
      } catch {
        current = null;
      }
      if (current !== body) fs.writeFileSync(file, body, 'utf8');
      if (agent.custom) {
        const teamDir = path.join(project.folder, 'docs', 'team');
        fs.mkdirSync(teamDir, { recursive: true });
        const docFile = path.join(teamDir, `${agent.id}.md`);
        const docBody = employeeOnboardingMarkdown(agent);
        let docCurrent = null;
        try {
          docCurrent = fs.readFileSync(docFile, 'utf8');
        } catch {
          docCurrent = null;
        }
        if (docCurrent !== docBody) fs.writeFileSync(docFile, docBody, 'utf8');
      }
    }
  } catch {
    /* best-effort; project folder might be read-only */
  }
}

export function buildReadme(project) {
  const rows = AGENTS.map((a) => `| ${a.role} | ${a.name} | ${a.tagline} |`).join('\n');
  return `# ${project.name}

> ${project.description || 'A new project workspace.'}

This folder is the shared workspace for **${project.name}**, run by ten AI specialists in Nexus AI Office.
Agents read and write files here directly. Nexus stores its own state in \`.nexus/\`.

## Your AI team

| Role | Specialist | What they own |
| --- | --- | --- |
${rows}

## How to work with the team

Open Nexus, click a desk and give that specialist a clear task. They save their work here, so you can open the folder in your own editor at any time. Handoffs and durable notes belong in \`docs/\`.
`;
}

/** The stages of this kind of project, with the people who own them now, for the founder to read. */
export function writeWorkflow(project) {
  const kind = projectType(project.type);
  if (!kind) return;
  try {
    fs.writeFileSync(path.join(project.folder, '.nexus', 'workflow.md'), workflowMarkdown(kind, teamOf(project)), 'utf8');
  } catch {
    /* the stages still reach the team through the goal */
  }
}

export function createProject({ name, description = '', folder, type = null }) {
  const kind = type ? projectType(String(type)) : null;
  if (type && !kind) throw new HttpError(400, 'That kind of project is not known.');
  const cleanName = String(name ?? '').trim();
  if (cleanName.length < 2) throw new HttpError(400, 'Project name needs at least 2 characters.');
  if (cleanName.length > 80) throw new HttpError(400, 'Project name must be 80 characters or fewer.');
  const cleanDesc = String(description ?? '').trim();
  if (cleanDesc.length > 6000) throw new HttpError(400, 'Description must be 6,000 characters or fewer.');

  const resolved = normalizeFolderInput(folder);
  if (fs.existsSync(projectFile(resolved))) {
    throw new HttpError(409, 'A Nexus project already exists in that folder. Pick another folder or open it from the registry.');
  }
  let hadFiles = false;
  try {
    if (fs.existsSync(resolved) && !fs.statSync(resolved).isDirectory()) {
      throw new HttpError(400, 'That path points to a file. Choose a folder instead.');
    }
    hadFiles = fs.existsSync(resolved) && fs.readdirSync(resolved).length > 0;
    fs.mkdirSync(resolved, { recursive: true });
    fs.mkdirSync(path.join(resolved, '.nexus', 'chats'), { recursive: true });
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(400, `Could not create the workspace folder: ${err.message}`);
  }

  const now = new Date().toISOString();
  const project = {
    version: 1,
    id: `prj_${crypto.randomBytes(4).toString('hex')}`,
    name: cleanName,
    description: cleanDesc,
    folder: resolved,
    createdAt: now,
    updatedAt: now,
    customAgents: [],
    // A kind of project seats only the built-in specialists it needs; the others never sat here.
    firedBaseAgents: kind ? AGENTS.filter((a) => !kind.core.includes(a.id)).map((a) => a.id) : [],
    firedCustomAgents: [],
    cli: DEFAULT_OFFICE_CLI,
    type: kind ? kind.id : null,
    agents: defaultAgentsState(),
  };
  for (const id of project.firedBaseAgents) delete project.agents[id];
  for (const agentState of Object.values(project.agents)) alignToOfficeCli(agentState, project.cli);

  const readme = path.join(resolved, 'README.md');
  // A folder that already holds a project keeps its own README.
  if (!hadFiles && !fs.existsSync(readme)) {
    try {
      fs.writeFileSync(readme, buildReadme(project), 'utf8');
    } catch {
      /* workspace may already have files; README is a nice-to-have */
    }
  }

  saveProject(project);
  state.cache.set(project.id, project);
  state.registry.projects.push({ id: project.id, folder: resolved });
  saveRegistry();
  ensurePlaybooks(project);
  if (kind) {
    kind.hires.forEach((hire, i) => {
      const t = hireTemplate(hire);
      addEmployee(project, {
        name: t.person,
        role: t.role,
        age: 31 + ((i * 5) % 17),
        avatarId: t.suggestedAvatar,
        dressColor: t.suggestedDress,
        summary: t.summary,
        experience: t.experience,
        jdTemplateId: t.id,
        skillsText: t.skills.join('\n'),
        tasksText: t.responsibilities.join('\n'),
        githubText: t.github.map((g) => `${g.repo} — ${g.why}`).join('\n'),
      });
    });
    writeWorkflow(project);
  }
  return project;
}

export function deleteProject(id) {
  const project = getProject(id);
  state.cache.delete(id);
  state.registry.projects = state.registry.projects.filter((p) => p.id !== id);
  saveRegistry();
  return project;
}

export function updateProjectMeta(project, { name, description }) {
  if (name !== undefined) {
    const clean = String(name).trim();
    if (clean.length < 2) throw new HttpError(400, 'Project name needs at least 2 characters.');
    if (clean.length > 80) throw new HttpError(400, 'Project name must be 80 characters or fewer.');
    project.name = clean;
  }
  if (description !== undefined) {
    const clean = String(description).trim();
    if (clean.length > 6000) throw new HttpError(400, 'Description must be 6,000 characters or fewer.');
    project.description = clean;
  }
  touchProject(project);
  saveProject(project);
  return project;
}

/** Switch the whole office to one CLI. Runs already in progress finish on the model they started with. */
export function updateOfficeCli(project, cli) {
  const pick = defaultModelForCli(cli);
  if (!pick) {
    throw new HttpError(400, 'No models are available for that CLI. Refresh the catalog or check your installation.');
  }
  project.cli = pick.provider;
  for (const agentState of Object.values(project.agents)) alignToOfficeCli(agentState, project.cli, pick);
  touchProject(project);
  saveProject(project);
  return project;
}

export function updateAgentConfig(project, agentId, { modelId, effort }) {
  if (!agentOf(project, agentId)) throw new HttpError(404, 'Unknown team member.');
  const agentState = project.agents[agentId];
  if (!agentState) throw new HttpError(404, 'Unknown team member.');
  const nextModelId = modelId !== undefined ? modelId : agentState.modelId;
  const model = getModelById(nextModelId, { refreshIfMissing: true });
  if (!model) {
    throw new HttpError(400, 'That model is not available in the current CLI catalog. Refresh the catalog and try again.');
  }
  if (project.cli && model.provider !== project.cli) {
    throw new HttpError(400, 'The whole office runs on one CLI. Switch the CLI first, then choose one of its models.');
  }
  let nextEffort = effort !== undefined ? effort : agentState.effort;
  if (!model.efforts.includes(nextEffort)) {
    if (effort !== undefined && modelId === undefined) {
      throw new HttpError(400, `${model.label} does not support "${nextEffort}" reasoning effort.`);
    }
    nextEffort = effort !== undefined && model.efforts.includes(effort) ? effort : model.defaultEffort;
  }
  agentState.modelId = model.id;
  agentState.effort = nextEffort;
  touchProject(project);
  saveProject(project);
  return agentState;
}

export function resetAgentSession(project, agentId) {
  if (!agentOf(project, agentId)) throw new HttpError(404, 'Unknown team member.');
  const agentState = project.agents[agentId];
  if (!agentState) throw new HttpError(404, 'Unknown team member.');
  const hadSession = Object.keys(agentState.sessions || {}).length > 0;
  agentState.sessions = {};
  saveProject(project);
  return { agent: agentState, reset: hadSession };
}

/** Add a founder-designed custom employee: new AgentDef + cubicle slot + playbook + onboarding doc. */
export function addEmployee(project, input) {
  if (!Array.isArray(project.customAgents)) project.customAgents = [];
  const team = teamOf(project);
  if (team.length >= MAX_TEAM) throw new HttpError(400, `The office floor is full (${MAX_TEAM} specialists max).`);
  const name = String(input?.name ?? '').trim();
  const role = String(input?.role ?? '').trim();
  if (name.length < 2) throw new HttpError(400, 'Employee name needs at least 2 characters.');
  if (name.length > 60) throw new HttpError(400, 'Employee name must be 60 characters or fewer.');
  if (role.length < 2) throw new HttpError(400, 'Give this employee a role or job title.');
  if (role.length > 60) throw new HttpError(400, 'Role must be 60 characters or fewer.');
  const age = Number(input?.age);
  if (!Number.isFinite(age) || age < 16 || age > 90) throw new HttpError(400, 'Age must be between 16 and 90.');
  const gender = String(input?.gender || 'Prefer not to say');
  if (!GENDERS.includes(gender)) throw new HttpError(400, 'Choose a valid gender option.');
  const avatarId = String(input?.avatarId || '');
  if (!AVATAR_PRESETS.some((p) => p.id === avatarId)) throw new HttpError(400, 'Choose an avatar for the new employee.');
  const dressColor = String(input?.dressColor || '');
  if (dressColor && !/^#[0-9a-fA-F]{6}$/.test(dressColor)) throw new HttpError(400, 'Dress color must be a hex color like #0f766e.');

  const agent = buildCustomAgent(
    {
      name,
      role,
      age,
      gender,
      avatarId,
      dressColor,
      summary: input?.summary || '',
      experience: input?.experience || '',
      jdTemplateId: input?.jdTemplateId || null,
      skillsText: input?.skillsText || input?.skills || '',
      tasksText: input?.tasksText || input?.tasks || '',
      githubText: input?.githubText || input?.github || '',
    },
    team.map((a) => a.id)
  );
  // Slot custom employees into extra rows (4 desks per row, seat order 2, 4, 1, 5). Column 2
  // stays open on every extra row for the center-front break corner (water cooler, tea vending
  // machine, lunch table, nap beanbag).
  const CUSTOM_COLS = [1, 3, 0, 4];
  const usedSlots = new Set(project.customAgents.map((a) => `${a.row}:${a.col}`));
  let slotRow = 2;
  let slotCol = 1;
  search: for (let r = 2; r <= 8; r++) {
    for (const c of CUSTOM_COLS) {
      if (!usedSlots.has(`${r}:${c}`)) {
        slotRow = r;
        slotCol = c;
        break search;
      }
    }
  }
  agent.row = slotRow;
  agent.col = slotCol;

  const defaultModel = getModelById(agent.defaultModel) || getModelById('codex:gpt-5.6-terra');
  if (defaultModel) {
    agent.defaultModel = defaultModel.id;
    agent.defaultEffort = defaultModel.efforts.includes(agent.defaultEffort) ? agent.defaultEffort : defaultModel.defaultEffort;
  }

  project.customAgents.push(agent);
  project.agents[agent.id] = {
    ...customStateDefault(agent),
    lastMessage: `${agent.firstName} just joined the floor — say hello or give a first task.`,
  };
  alignToOfficeCli(project.agents[agent.id], project.cli);
  touchProject(project);
  ensurePlaybooks(project);
  writeWorkflow(project);
  saveProject(project);
  return { agent, state: project.agents[agent.id] };
}

/** Hire several game specialists at once. All or nothing, and nobody who is already on the floor twice. */
export function addGameTeam(project, templateIds) {
  const here = new Set(teamOf(project).map((a) => a.jdTemplateId));
  const templates = [...new Set(Array.isArray(templateIds) ? templateIds : [])].filter((id) => !here.has(id)).map(gameTemplate);
  if (templates.includes(null)) throw new HttpError(400, 'That is not a game team role.');
  if (!templates.length) throw new HttpError(400, 'Choose at least one specialist who is not on the team yet.');
  const free = MAX_TEAM - teamOf(project).length;
  if (templates.length > free) throw new HttpError(400, `There are ${free} free desks, but you chose ${templates.length} specialists.`);
  return templates.map(
    (t, i) =>
      addEmployee(project, {
        name: t.person,
        role: t.role,
        age: 27 + ((i * 7) % 24),
        avatarId: t.suggestedAvatar,
        dressColor: t.suggestedDress,
        summary: t.summary,
        jdTemplateId: t.id,
        skillsText: t.skills.join('\n'),
        tasksText: t.responsibilities.join('\n'),
        githubText: t.github.map((g) => `${g.repo} — ${g.why}`).join('\n'),
      }).agent
  );
}

/**
 * Let an employee go. Removes them from the active floor, archives their profile,
 * state and chat transcript under .nexus/fired/, and keeps all workspace files.
 */
export function fireEmployee(project, agentId) {
  const agent = agentOf(project, agentId);
  if (!agent) throw new HttpError(404, 'That employee is not on the active floor.');
  if (!Array.isArray(project.firedBaseAgents)) project.firedBaseAgents = [];
  if (!Array.isArray(project.firedCustomAgents)) project.firedCustomAgents = [];
  const wasBase = Boolean(AGENT_MAP[agentId]);
  const state = project.agents?.[agentId] || null;
  const firedAt = new Date().toISOString();

  if (wasBase) {
    if (!project.firedBaseAgents.includes(agentId)) project.firedBaseAgents.push(agentId);
  } else {
    project.customAgents = (project.customAgents || []).filter((a) => a.id !== agentId);
    project.firedCustomAgents.push({ agent, firedAt, state });
  }
  if (project.agents) delete project.agents[agentId];

  try {
    const dir = path.join(project.folder, '.nexus', 'fired');
    fs.mkdirSync(dir, { recursive: true });
    writeJson(path.join(dir, `${agentId}.json`), {
      agent,
      state,
      chat: readChats(project, agentId),
      firedAt,
      wasBase,
    });
  } catch {
    /* archive is best-effort */
  }

  touchProject(project);
  ensurePlaybooks(project);
  writeWorkflow(project);
  saveProject(project);
  return { agent, state, wasBase, firedAt };
}

function sanitizeMessageList(list) {
  if (!Array.isArray(list)) return [];
  return list.filter((m) => m && typeof m === 'object' && (m.role === 'user' || m.role === 'assistant'));
}

export function readChats(project, agentId) {
  const data = readJson(chatFile(project.folder, agentId), []);
  return sanitizeMessageList(data);
}

export function getAllChats(project) {
  const chats = {};
  for (const agent of teamOf(project)) {
    chats[agent.id] = readChats(project, agent.id);
  }
  return chats;
}

export function appendChat(project, agentId, message) {
  const file = chatFile(project.folder, agentId);
  const list = readChats(project, agentId);
  list.push(message);
  const trimmed = list.length > 240 ? list.slice(-240) : list;
  try {
    writeJson(file, trimmed);
  } catch (err) {
    console.warn('[nexus] Could not persist chat:', err.message);
  }
  return message;
}

export function getWorkspaceSnapshot(project) {
  const skip = new Set(['.nexus', 'node_modules', '.git', 'dist', 'build', '.next', 'coverage']);
  const top = [];
  try {
    for (const entry of fs.readdirSync(project.folder, { withFileTypes: true })) {
      if (skip.has(entry.name)) continue;
      top.push(entry.isDirectory() ? `${entry.name}/` : entry.name);
      if (top.length >= 26) break;
    }
  } catch {
    /* ignore */
  }
  return top;
}

/** Guess local app URLs for the visual UI review window from package.json, configs and docs. */
export function detectReviewTargets(project) {
  const found = [];
  const add = (url) => {
    try {
      const u = new URL(url);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return;
      const clean = `${u.protocol}//${u.host}`;
      if (!found.includes(clean)) found.push(clean);
    } catch {
      /* ignore */
    }
  };
  // The web app is often one folder down (web/, client/, apps…).
  const folders = [project.folder];
  try {
    for (const entry of fs.readdirSync(project.folder, { withFileTypes: true })) {
      if (entry.isDirectory() && !/^(\.|node_modules$)/.test(entry.name)) folders.push(path.join(project.folder, entry.name));
    }
  } catch {
    /* ignore */
  }
  for (const folder of folders) {
    const pkg = readJson(path.join(folder, 'package.json'), null);
    if (!pkg?.scripts || typeof pkg.scripts !== 'object') continue;
    const devScripts = Object.entries(pkg.scripts)
      .filter(([name, cmd]) => /(dev|start|serve|preview)/i.test(name) && typeof cmd === 'string')
      .map(([, cmd]) => cmd)
      .join(' ');
    const portMatch = [...devScripts.matchAll(/(?:--port(?:=|\s+)|-p\s+)(\d{2,5})/g)].map((m) => m[1]);
    for (const p of portMatch) add(`http://localhost:${p}`);
    if (/vite/i.test(devScripts)) add('http://localhost:5173');
    if (/next\s+dev|react-scripts\s+start|nuxt/i.test(devScripts)) add('http://localhost:3000');
    if (/ng\s+serve/i.test(devScripts)) add('http://localhost:4200');
    if (/astro\s+dev/i.test(devScripts)) add('http://localhost:4321');
    if (/webpack/i.test(devScripts)) add('http://localhost:8080');
  }
  try {
    for (const name of fs.readdirSync(project.folder)) {
      if (!/^(vite|next|astro|nuxt|svelte|remix)\.config\.[cm]?[jt]s$/i.test(name)) continue;
      const text = fs.readFileSync(path.join(project.folder, name), 'utf8');
      for (const m of text.matchAll(/port\s*:\s*(\d{2,5})/g)) add(`http://localhost:${m[1]}`);
    }
  } catch {
    /* ignore */
  }
  const readIf = (rel) => {
    try {
      return fs.readFileSync(path.join(project.folder, rel), 'utf8');
    } catch {
      return '';
    }
  };
  const scanText = [readIf('README.md'), readIf('docs/frontend/README.md'), readIf('docs/frontend/first-ui-notes.md'), readIf('.env.example')].join('\n');
  for (const m of scanText.matchAll(/https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0)(?::\d{2,5})?/gi)) add(m[0].replace('0.0.0.0', 'localhost'));
  for (const fallback of ['http://localhost:5173', 'http://localhost:3000', 'http://localhost:8080']) add(fallback);
  return found.slice(0, 8);
}

/** Persist an annotated UI review screenshot into .nexus/feedback/ inside the project. */
export function saveFeedbackScreenshot(project, dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl);
  if (!m) throw new HttpError(400, 'Feedback screenshot must be a PNG data URL.');
  let buffer;
  try {
    buffer = Buffer.from(m[1], 'base64');
  } catch {
    throw new HttpError(400, 'Could not decode the feedback screenshot.');
  }
  if (!buffer.length || buffer.length > 16 * 1024 * 1024) throw new HttpError(400, 'Feedback screenshot is empty or too large (16 MB max).');
  const feedbackId = `fb-${crypto.randomBytes(4).toString('hex')}`;
  const dir = path.join(project.folder, '.nexus', 'feedback');
  fs.mkdirSync(dir, { recursive: true });
  const absPath = path.join(dir, `${feedbackId}.png`);
  fs.writeFileSync(absPath, buffer);
  const relPath = path.posix.join('.nexus', 'feedback', `${feedbackId}.png`);
  return { feedbackId, absPath, relPath };
}

export function getDocsSnapshot(project) {
  const docs = [];
  const walk = (dir, depth) => {
    if (docs.length >= 20 || depth > 2) return;
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (docs.length >= 20) return;
      if (entry.name.startsWith('.')) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full, depth + 1);
      else if (/\.(md|markdown|txt)$/i.test(entry.name)) {
        docs.push(path.relative(project.folder, full).replace(/\\/g, '/'));
      }
    }
  };
  walk(project.folder, 0);
  return docs;
}
