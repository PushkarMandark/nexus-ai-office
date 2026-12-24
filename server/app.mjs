import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { detectProviders } from './cli.mjs';
import { configureCatalog, getCatalog } from './catalog-service.mjs';
import { resolveProjectAsset, scanProjectFrames } from './frames.mjs';
import {
  HttpError,
  addEmployee,
  addGameTeam,
  agentOf,
  createProject,
  deleteProject,
  fireEmployee,
  getAllChats,
  getProject,
  getStoragePaths,
  initProjectStore,
  listProjects,
  projectSummary,
  resetAgentSession,
  saveFeedbackScreenshot,
  saveProject,
  teamOf,
  updateAgentConfig,
  updateOfficeCli,
  updateProjectMeta,
  getStoragePaths as paths,
} from './projects.mjs';
import { controlGoal, forgetGoal, getGoal, onGoalMeasured, onRunFinished, pumpGoal, reopenGoal, startGoal } from './goals.mjs';
import { dropQueue, holdQueueAfter, pumpQueues, removeQueued, resumeQueue, runOrQueue } from './queue.mjs';
import { ISSUE_TYPES } from '../shared/game-studio.js';
import { saveReference } from './references.mjs';
import { acceptAsIs, gateActive, holdForCheck, onGateMoved, pumpChecks, setLevel } from './quality.mjs';
import { buildApprovalContinuation, clearApproval, findApproval, putSecret } from './approvals.mjs';
import { cleanMarks, issueMessage } from './studio.mjs';
import { startLeftovers, stopAllLeftovers } from './leftovers.mjs';
import { checkReviewUrl, reviewTargets } from './review-check.mjs';
import { forgetPerformance, performanceView, settleMonths, skipReview, submitFeedback } from './performance.mjs';
import {
  clearRelaysForProject,
  emitPerformance,
  emitToProject,
  getActiveRun,
  getActiveRunsForProject,
  getWorkingCount,
  initRunManager,
  onBeforeReport,
  onEveryRunFinished,
  shutdownAllRuns,
  startAgentRun,
  startHandoff,
  startTeamTask,
  stopAgentRun,
  stopRunsForProject,
} from './runs.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(__dirname, '..');

function createSseHub() {
  /** @type {Map<string, Set<import('node:http').ServerResponse>>} */
  const clients = new Map();

  function subscribe(projectId, req, res) {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    let set = clients.get(projectId);
    if (!set) {
      set = new Set();
      clients.set(projectId, set);
    }
    set.add(res);
    res.write(`data: ${JSON.stringify({ type: 'hello', activeRuns: getActiveRunsForProject(projectId) })}\n\n`);
    req.on('close', () => {
      const s = clients.get(projectId);
      if (!s) return;
      s.delete(res);
      if (s.size === 0) clients.delete(projectId);
    });
  }

  function broadcast(projectId, event) {
    const set = clients.get(projectId);
    if (!set || set.size === 0) return;
    const payload = `data: ${JSON.stringify(event)}\n\n`;
    for (const res of set) {
      try {
        res.write(payload);
      } catch {
        set.delete(res);
      }
    }
  }

  function closeProject(projectId) {
    const set = clients.get(projectId);
    if (!set) return;
    for (const res of set) {
      try {
        res.end();
      } catch {
        /* ignore */
      }
    }
    clients.delete(projectId);
  }

  function closeAll() {
    for (const projectId of [...clients.keys()]) closeProject(projectId);
  }

  const heartbeat = setInterval(() => {
    for (const set of clients.values()) {
      for (const res of set) {
        try {
          res.write(': ping\n\n');
        } catch {
          /* ignore */
        }
      }
    }
  }, 20000);
  heartbeat.unref?.();

  return { subscribe, broadcast, closeProject, closeAll, heartbeat };
}

/** Send a task back. Its run id is fixed up front, so that the report finds it even when it has to queue first. */
function startRework(project, agentId, message) {
  const runId = `run_${crypto.randomBytes(5).toString('hex')}`;
  runOrQueue(project, agentId, { runId, message, kind: 'rework' }, { first: true });
  return runId;
}

function openFolderNative(folder) {
  let command;
  let args;
  if (process.platform === 'win32') {
    command = 'explorer.exe';
    args = [folder];
  } else if (process.platform === 'darwin') {
    command = 'open';
    args = [folder];
  } else {
    command = 'xdg-open';
    args = [folder];
  }
  const child = spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: false });
  child.on('error', () => {});
  child.unref();
}

function pickFolderWindows(startDir) {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') {
      resolve({ path: null, unsupported: true });
      return;
    }
    const script = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Windows.Forms
$d = New-Object System.Windows.Forms.FolderBrowserDialog
$d.Description = 'Choose a workspace folder for your Nexus project'
$d.ShowNewFolderButton = $true
if ($env:NEXUS_START_DIR -and (Test-Path -LiteralPath $env:NEXUS_START_DIR)) { $d.SelectedPath = $env:NEXUS_START_DIR }
$f = New-Object System.Windows.Forms.Form
$f.TopMost = $true
$f.ShowInTaskbar = $false
$f.StartPosition = 'CenterScreen'
$f.Opacity = 0
$f.Show()
$res = $d.ShowDialog($f)
$f.Close()
if ($res -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($d.SelectedPath) }
`;
    let out = '';
    let done = false;
    const child = spawn('powershell.exe', ['-NoProfile', '-STA', '-Command', script], {
      env: { ...process.env, NEXUS_START_DIR: startDir || '' },
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      try {
        child.kill();
      } catch {
        /* ignore */
      }
      resolve({ path: null, timeout: true });
    }, 5 * 60 * 1000);
    child.stdout.on('data', (c) => (out += c.toString('utf8')));
    child.on('error', () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ path: null, error: true });
    });
    child.on('close', () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      const picked = out.trim();
      resolve({ path: picked || null });
    });
  });
}

/**
 * Start the Nexus API + UI server.
 * Electron main calls this in-process; `server/index.mjs` can also run it standalone.
 */
export async function startNexusServer({
  dev = false,
  port = 0,
  host = '127.0.0.1',
  storageDir,
  mode = 'web',
  version = '1.0.0',
} = {}) {
  const pathsInfo = getStoragePaths();
  void pathsInfo;
  const effectiveStorage = storageDir || process.env.NEXUS_STORAGE_DIR || path.join(APP_ROOT, 'data');
  configureCatalog({ storageDir: effectiveStorage });
  initProjectStore({ appRoot: APP_ROOT, storageDir: effectiveStorage });
  const sse = createSseHub();
  initRunManager({ broadcast: sse.broadcast });
  startLeftovers({ busy: (id) => getWorkingCount(id) > 0, stopped: emitToProject });
  // A free lane can serve anybody, so every project gets a look: the founder's own tasks first, then goals.
  const startWaitingWork = () => {
    const projects = [];
    for (const { id } of listProjects()) {
      try {
        projects.push(getProject(id));
      } catch (err) {
        console.warn('[nexus] skipped a project with waiting work:', err.message);
      }
    }
    projects.forEach(pumpChecks);
    pumpQueues(projects);
    projects.forEach(pumpGoal);
  };
  onBeforeReport(holdForCheck);
  onGateMoved(() => setImmediate(startWaitingWork));
  onGoalMeasured(startWaitingWork);
  onEveryRunFinished((project, run, message, rawContent) => {
    onRunFinished(project, run, message, rawContent);
    holdQueueAfter(project, run, message);
    startWaitingWork();
  });

  // Appraisals settle by themselves when a month ends, also while the app stays open.
  const settleAll = () => {
    for (const { id } of listProjects()) {
      try {
        const project = getProject(id);
        if (settleMonths(project)) emitPerformance(project);
      } catch (err) {
        console.warn('[nexus] could not settle appraisals:', err.message);
      }
    }
  };
  settleAll();
  // Work that was waiting when the app closed goes on by itself once the CLIs have been found.
  setTimeout(startWaitingWork, 4000).unref();
  // Goals and queues never wait on a missed event: every few seconds anything that can start is started.
  setInterval(startWaitingWork, 4000).unref();
  setInterval(settleAll, 15 * 60 * 1000).unref();

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '24mb' }));

  // API responses should never be cached by the Chromium HTTP cache.
  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  /* ----------------------------- meta ----------------------------- */
  app.get('/api/health', (req, res) => {
    res.json({ ok: true, name: 'Nexus AI Office', version, mode });
  });

  app.get('/api/config', (req, res) => {
    const p = paths();
    res.json({
      appName: 'Nexus AI Office',
      version,
      mode,
      platform: process.platform,
      sep: path.sep,
      workspaceRoot: p.workspacesDir,
      storageDir: p.storageDir,
      maxConcurrency: Number(process.env.NEXUS_MAX_CONCURRENCY || 5),
    });
  });

  // Live model catalog: auto-discovered from the installed Codex, Claude and OpenCode CLIs.
  app.get('/api/catalog', async (req, res) => {
    const refresh = req.query.refresh === '1' || req.query.refresh === 'true';
    res.json(await getCatalog({ refresh }));
  });

  app.get('/api/providers', async (req, res) => {
    const refresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const catalog = await getCatalog({ refresh });
    res.json({ providers: catalog.providers, updatedAt: catalog.updatedAt });
  });

  /* --------------------------- projects --------------------------- */
  app.get('/api/projects', (req, res) => {
    const projects = listProjects().map((p) => ({ ...p, workingCount: getWorkingCount(p.id) }));
    res.json({ projects });
  });

  app.post('/api/projects', (req, res) => {
    const body = req.body || {};
    const project = createProject({
      name: body.name,
      description: body.description,
      folder: body.folder,
      type: body.type || null,
    });
    res.status(201).json({ project: { ...projectSummary(project), workingCount: 0 } });
  });

  app.get('/api/projects/:id', (req, res) => {
    const project = getProject(req.params.id);
    const activeRuns = getActiveRunsForProject(project.id);
    const activeIds = new Set(activeRuns.map((r) => r.agentId));
    // Keep agent statuses truthful even if a previous process left something behind.
    for (const agent of teamOf(project)) {
      const st = project.agents[agent.id];
      if (!st) continue;
      if (activeIds.has(agent.id)) st.status = 'working';
      else if (st.status === 'working') st.status = 'idle';
    }
    res.json({
      project,
      chats: getAllChats(project),
      activeRuns,
    });
  });

  app.patch('/api/projects/:id', (req, res) => {
    const project = getProject(req.params.id);
    const body = req.body || {};
    let agent = null;
    if (body.agent && body.agent.id) {
      const agentId = body.agent.id;
      if (body.agent.modelId !== undefined || body.agent.effort !== undefined) {
        agent = updateAgentConfig(project, agentId, {
          modelId: body.agent.modelId,
          effort: body.agent.effort,
        });
      }
    } else if (body.cli !== undefined) {
      updateOfficeCli(project, String(body.cli));
    } else if (body.quality !== undefined) {
      setLevel(project, body.quality);
    } else if (body.name !== undefined || body.description !== undefined) {
      updateProjectMeta(project, { name: body.name, description: body.description });
    }
    res.json({
      project: { ...projectSummary(project), workingCount: getWorkingCount(project.id) },
      agent,
      ...(body.cli !== undefined ? { cli: project.cli, agents: project.agents } : {}),
    });
  });

  app.delete('/api/projects/:id', (req, res) => {
    const project = getProject(req.params.id);
    clearRelaysForProject(project.id);
    stopRunsForProject(project.id);
    deleteProject(project.id);
    forgetPerformance(project.id);
    forgetGoal(project.id);
    sse.closeProject(project.id);
    res.json({ ok: true, removedId: project.id, folder: project.folder });
  });

  app.post('/api/projects/:id/employees/team', (req, res) => {
    const project = getProject(req.params.id);
    const agents = addGameTeam(project, req.body?.templateIds);
    res.status(201).json({ project, agents, summary: { ...projectSummary(project), workingCount: getWorkingCount(project.id) } });
  });

  app.post('/api/projects/:id/employees', (req, res) => {
    const project = getProject(req.params.id);
    const result = addEmployee(project, req.body || {});
    res.status(201).json({
      project,
      agent: result.agent,
      state: result.state,
      summary: { ...projectSummary(project), workingCount: getWorkingCount(project.id) },
    });
  });

  app.delete('/api/projects/:id/employees/:agentId', (req, res) => {
    const project = getProject(req.params.id);
    const { agentId } = req.params;
    if (getActiveRun(project.id, agentId)) {
      throw new HttpError(409, 'Stop this employee’s current run before letting them go.');
    }
    // Their last result still gets its report.
    if (gateActive(project.agents[agentId])) acceptAsIs(project, agentId);
    const queue = project.agents[agentId]?.queue || [];
    const result = fireEmployee(project, agentId);
    dropQueue(project, agentId, queue);
    res.json({
      project,
      firedAgent: result.agent,
      wasBase: result.wasBase,
      firedAt: result.firedAt,
      summary: { ...projectSummary(project), workingCount: getWorkingCount(project.id) },
    });
  });

  app.get('/api/projects/:id/review-targets', async (req, res) => {
    res.json({ targets: await reviewTargets(getProject(req.params.id)) });
  });

  app.post('/api/projects/:id/review-check', async (req, res) => {
    await checkReviewUrl(getProject(req.params.id), req.body?.url);
    res.json({ ok: true });
  });

  app.post('/api/projects/:id/frontend-feedback', (req, res) => {
    const project = getProject(req.params.id);
    const body = req.body || {};
    const agentId = String(body.agentId || 'frontend');
    const agent = agentOf(project, agentId);
    if (!agent) throw new HttpError(404, 'Unknown team member.');
    const description = String(body.description || '').trim();
    if (description.length < 3) throw new HttpError(400, 'Describe the UI issue you marked so the agent knows what to fix.');
    if (description.length > 4000) throw new HttpError(400, 'Feedback description must be 4,000 characters or fewer.');
    const url = String(body.url || '').trim();
    if (!/^https?:\/\/[^\s]+$/i.test(url)) throw new HttpError(400, 'Visual feedback needs a valid local app URL (http/https).');
    const rect = body.rect && typeof body.rect === 'object' ? body.rect : null;
    const element = body.element && typeof body.element === 'object' ? body.element : null;
    const context = String(body.context || '').trim().slice(0, 2000);
    const title = String(body.title || '').trim().slice(0, 160);
    const viewport = body.viewport && typeof body.viewport === 'object' ? body.viewport : null;
    const selector = String(body.selector || element?.selector || '').trim().slice(0, 400);

    const rx = rect ? [rect.x, rect.y, rect.width, rect.height].map((v) => Number(v)) : null;
    const hasRect = rx && rx.every((v) => Number.isFinite(v)) && rx[2] > 0 && rx[3] > 0;
    const rectText = hasRect ? `top-left (${Math.round(rx[0])}, ${Math.round(rx[1])}) px, size ${Math.round(rx[2])} × ${Math.round(rx[3])} px` : 'not specified';
    const vpText = viewport && Number.isFinite(Number(viewport.width)) ? `${Math.round(viewport.width)} × ${Math.round(viewport.height)} px` : '';

    const saved = saveFeedbackScreenshot(project, body.screenshotDataUrl);

    const lines = [
      `Visual UI feedback from the founder on the running app at ${url}${title ? ` — page title: "${title}"` : ''}.`,
      context ? `Founder's original note in chat: "${context}"` : '',
      `Issue description (what is wrong / what to change):\n${description}`,
      `Marked region (browser viewport coordinates): ${rectText}${vpText ? ` · viewport ${vpText}` : ''}.`,
    ];
    if (element) {
      const meta = [];
      if (element.tagName) meta.push(`tag: <${String(element.tagName).toLowerCase()}>`);
      if (element.id) meta.push(`id: #${String(element.id).slice(0, 80)}`);
      if (element.className) meta.push(`classes: .${String(element.className).split(/\s+/).filter(Boolean).slice(0, 8).join('.')}`);
      if (element.role || element.ariaLabel) meta.push(`role/aria: ${String(element.role || element.ariaLabel).slice(0, 100)}`);
      if (element.textSnippet) meta.push(`visible text: "${String(element.textSnippet).replace(/\s+/g, ' ').slice(0, 220)}"`);
      if (selector) meta.push(`CSS selector: ${selector}`);
      if (element.outerHTML) meta.push(`HTML snippet:\n${String(element.outerHTML).slice(0, 1200)}`);
      if (meta.length) lines.push(`Selected element under the marked region:\n- ${meta.join('\n- ')}`);
    } else if (selector) {
      lines.push(`CSS selector: ${selector}`);
    }
    lines.push(
      saved
        ? `Annotated screenshot saved in the workspace at: ${saved.absPath} (relative path: ${saved.relPath}). Inspect this screenshot, locate the exact element/component in the frontend code, and fix the visual problem.`
        : 'No annotated screenshot was attached; rely on the URL, selector, coordinates and description above.'
    );
    lines.push(
      'Please: (1) open/inspect the relevant frontend code, (2) reproduce the issue from the marked region and element metadata, (3) fix it cleanly without breaking other UI, (4) verify (restart/build/screenshot/test as appropriate), and (5) reply concisely with what you changed and how the founder can verify it.'
    );

    const extraUserMessage = {
      ...(saved ? { attachments: [{ type: 'image', path: saved.relPath }] } : {}),
      visual: {
        feedbackId: saved?.feedbackId || null,
        url,
        title,
        description,
        context,
        selector,
        tagName: element?.tagName ? String(element.tagName) : '',
        screenshot: saved?.relPath || null,
        rect: hasRect ? { x: rx[0], y: rx[1], width: rx[2], height: rx[3] } : null,
      },
    };
    const result = runOrQueue(project, agentId, {
      message: lines.filter(Boolean).join('\n\n'),
      kind: 'visual',
      extraUserMessage,
    });
    res.status(202).json({ ...result, feedbackId: saved?.feedbackId || null, screenshot: saved?.relPath || null });
  });

  app.post('/api/projects/:id/references', async (req, res) => {
    res.status(201).json(await saveReference(getProject(req.params.id), req.query.name, req));
  });

  // Answer a pending approval from the secure terminal: approve/deny, optionally with a one-time secret
  // (stored only in memory, passed to the continuation run as env NEXUS_APPROVAL_SECRET, never persisted).
  app.post('/api/projects/:id/approvals/:approvalId/respond', (req, res) => {
    const project = getProject(req.params.id);
    const found = findApproval(project, req.params.approvalId);
    if (!found) throw new HttpError(404, 'That approval request is no longer pending.');
    const { agentId, state, approval } = found;
    const agent = agentOf(project, agentId);
    if (!agent) throw new HttpError(404, 'Unknown team member.');
    const decision = req.body?.decision === 'deny' ? 'deny' : 'approve';
    const needsSecret = approval.kind === 'password' || approval.kind === 'secret';
    const rawSecret = typeof req.body?.secret === 'string' ? req.body.secret : '';
    if (decision === 'approve' && needsSecret && !rawSecret.trim()) {
      throw new HttpError(400, 'Enter the password / secret in the secure terminal first.');
    }
    const hasSecret = decision === 'approve' && Boolean(rawSecret);
    const continuation = buildApprovalContinuation(approval, decision, hasSecret);

    // A CLI process still waiting on a raw prompt is stopped; the continuation carries the answer/secret.
    if (getActiveRun(project.id, agentId)) stopAgentRun(project.id, agentId);

    clearApproval(state);
    state.lastMessage = decision === 'deny' ? `Request denied — ${approval.title}` : 'Approved — continuing…';
    if (hasSecret) putSecret(approval.id, rawSecret);
    saveProject(project);
    emitToProject(project.id, { type: 'approval:resolved', agentId, approvalId: approval.id, decision, agent: state });

    const result = runOrQueue(
      project,
      agentId,
      {
        message: continuation.message,
        display: continuation.display,
        kind: 'approval',
        approvalRef: approval.id,
        extraUserMessage: continuation.extraUserMessage,
      },
      { first: true }
    );
    res.json({ ok: true, decision, approvalId: approval.id, result });
  });

  app.post('/api/projects/:id/agents/:agentId/accept', (req, res) => {
    const project = getProject(req.params.id);
    acceptAsIs(project, req.params.agentId);
    res.json({ ok: true });
  });

  // The founder points at a fault in a model, world or video; the agent starts on it at once.
  app.post('/api/projects/:id/studio-issue', (req, res) => {
    const project = getProject(req.params.id);
    const body = req.body || {};
    const agent = agentOf(project, String(body.agentId || ''));
    if (!agent) throw new HttpError(404, 'Choose who should fix this.');
    const type = ISSUE_TYPES.find((t) => t.id === body.type);
    if (!type) throw new HttpError(400, 'Choose what kind of issue this is.');
    const description = String(body.description || '').trim();
    if (description.length < 3) throw new HttpError(400, 'Describe what is wrong so the agent knows what to fix.');
    if (description.length > 4000) throw new HttpError(400, 'The description must be 4,000 characters or fewer.');
    const abs = resolveProjectAsset(project, String(body.file || ''));
    if (!abs) throw new HttpError(404, 'That file is no longer in the project.');
    const file = path.relative(project.folder, abs).split(path.sep).join('/');
    const title = String(body.title || path.basename(file)).replace(/\s+/g, ' ').trim().slice(0, 120);
    const marks = cleanMarks(body.marks);
    const saved = saveFeedbackScreenshot(project, body.screenshotDataUrl);
    const result = runOrQueue(
      project,
      agent.id,
      {
        message: issueMessage({ agent, file, title, type: type.id, marks, description, screenshot: saved?.absPath }),
        kind: 'visual',
        extraUserMessage: {
          ...(saved ? { attachments: [{ type: 'image', path: saved.relPath }] } : {}),
          visual: { feedbackId: saved?.feedbackId || null, url: '', file, issue: type.label, marks, title, description, screenshot: saved?.relPath || null },
        },
      },
      { first: true }
    );
    res.status(202).json(result);
  });

  app.get('/api/projects/:id/frames', (req, res) => {
    const project = getProject(req.params.id);
    res.json({ sequences: scanProjectFrames(project), scannedAt: new Date().toISOString() });
  });

  app.get('/api/projects/:id/asset', (req, res) => {
    const project = getProject(req.params.id);
    const abs = resolveProjectAsset(project, String(req.query.path || ''));
    if (!abs) throw new HttpError(404, 'Frame asset not found.');
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(abs, (err) => {
      if (err && !res.headersSent) res.status(404).end();
    });
  });

  /* ----------------------------- runs ----------------------------- */
  app.post('/api/projects/:id/agents/:agentId/run', (req, res) => {
    const project = getProject(req.params.id);
    const result = runOrQueue(project, req.params.agentId, {
      message: req.body?.message,
      kind: 'task',
    });
    res.status(202).json(result);
  });

  app.post('/api/projects/:id/agents/:agentId/queue/resume', (req, res) => {
    resumeQueue(getProject(req.params.id), req.params.agentId);
    startWaitingWork();
    res.json({ ok: true });
  });

  app.delete('/api/projects/:id/agents/:agentId/queue/:itemId', (req, res) => {
    removeQueued(getProject(req.params.id), req.params.agentId, req.params.itemId);
    res.json({ ok: true });
  });

  app.post('/api/projects/:id/agents/:agentId/stop', (req, res) => {
    const project = getProject(req.params.id);
    if (!agentOf(project, req.params.agentId)) throw new HttpError(404, 'Unknown team member.');
    const stopped = stopAgentRun(project.id, req.params.agentId);
    res.json({ stopped });
  });

  app.post('/api/projects/:id/agents/:agentId/reset-session', (req, res) => {
    const project = getProject(req.params.id);
    if (getActiveRun(project.id, req.params.agentId)) {
      throw new HttpError(409, 'Stop the current run before starting a fresh session.');
    }
    const result = resetAgentSession(project, req.params.agentId);
    res.json(result);
  });

  /* ------------------------- performance -------------------------- */
  app.get('/api/projects/:id/performance', (req, res) => {
    const project = getProject(req.params.id);
    settleMonths(project);
    res.json({ performance: performanceView(project) });
  });

  app.post('/api/projects/:id/reviews/:reviewId', (req, res) => {
    const project = getProject(req.params.id);
    // Close last month first, so that a rating given just after midnight lands in the new one.
    settleMonths(project);
    if (req.body?.skip === true) skipReview(project, req.params.reviewId);
    else {
      submitFeedback(project, req.params.reviewId, req.body, {
        startRework: (agentId, message, review, comment) =>
          review.kind === 'goal'
            ? reopenGoal(project, review.goalId, comment)
            : startRework(project, agentId, message),
      });
    }
    emitPerformance(project);
    res.json({ performance: performanceView(project) });
  });

  /* ------------------------------ goal ----------------------------- */
  app.get('/api/projects/:id/goal', (req, res) => {
    res.json({ goal: getGoal(getProject(req.params.id)) });
  });

  app.post('/api/projects/:id/goal', (req, res) => {
    const project = getProject(req.params.id);
    const body = req.body || {};
    res.json({ goal: body.action ? controlGoal(project, body) : startGoal(project, body) });
  });

  app.post('/api/projects/:id/handoff', (req, res) => {
    const project = getProject(req.params.id);
    const { fromAgentId, toAgentId } = req.body || {};
    const result = startHandoff(project, fromAgentId, toAgentId, runOrQueue);
    res.status(202).json(result);
  });

  app.post('/api/projects/:id/team-task', (req, res) => {
    const project = getProject(req.params.id);
    const { message, leadAgentId } = req.body || {};
    const result = startTeamTask(project, message, leadAgentId || 'pm', runOrQueue);
    res.status(202).json(result);
  });

  app.get('/api/projects/:id/events', (req, res) => {
    getProject(req.params.id);
    sse.subscribe(req.params.id, req, res);
  });

  /* --------------------------- desktop helpers -------------------- */
  app.post('/api/projects/:id/open-folder', (req, res) => {
    const project = getProject(req.params.id);
    openFolderNative(project.folder);
    res.json({ ok: true, folder: project.folder });
  });

  app.post('/api/browse-folder', async (req, res) => {
    const picked = await pickFolderWindows(req.body?.start || '');
    if (picked.unsupported) {
      throw new HttpError(501, 'The native folder picker is only available in the desktop app. Type the folder path instead.');
    }
    res.json(picked);
  });

  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  // JSON error handler: turns HttpError / validation / filesystem failures into friendly messages.
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = Number(err?.status) || (err?.type === 'entity.too.large' ? 413 : err?.type === 'entity.parse.failed' ? 400 : err?.code === 'ENOENT' ? 404 : 500);
    if (err?.type === 'entity.too.large') {
      res.status(413).json({ error: 'The annotated screenshot was too large to upload. Try marking a smaller window or lower display scale.' });
      return;
    }
    if (status >= 500) console.error('[nexus] request error:', err);
    res.status(status).json({ error: err?.message || 'Something went wrong on the local Nexus service.', ...(err?.extra || {}) });
  });

  /* --------------------------- frontend --------------------------- */
  const distDir = path.join(APP_ROOT, 'dist');
  const indexHtml = path.join(distDir, 'index.html');
  const canServeProd = fs.existsSync(indexHtml);
  let vite = null;
  const useDevMiddleware = dev || !canServeProd;

  if (useDevMiddleware) {
    const { createServer: createViteServer } = await import('vite');
    const httpServer = http.createServer(app);
    vite = await createViteServer({
      root: APP_ROOT,
      appType: 'custom',
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
      },
    });
    app.use(vite.middlewares);
    app.use(async (req, res, next) => {
      if (req.method !== 'GET') return next();
      try {
        const template = fs.readFileSync(path.join(APP_ROOT, 'index.html'), 'utf8');
        const html = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end(html);
      } catch (err) {
        vite.ssrFixStacktrace?.(err);
        next(err);
      }
    });
    await new Promise((resolve, reject) => {
      httpServer.once('error', reject);
      httpServer.listen(port, host, () => resolve());
    });
    const address = httpServer.address();
    const actualPort = typeof address === 'object' && address ? address.port : port;
    return {
      url: `http://${host}:${actualPort}`,
      port: actualPort,
      app,
      close: async () => {
        clearInterval(sse.heartbeat);
        sse.closeAll();
        shutdownAllRuns();
        await stopAllLeftovers();
        try {
          await vite.close();
        } catch {
          /* ignore */
        }
        const closed = new Promise((resolve) => httpServer.close(() => resolve()));
        httpServer.closeAllConnections?.();
        await closed;
      },
    };
  }

  // Production: serve the built Vite bundle with a strict CSP.
  app.use(
    express.static(distDir, {
      index: false,
      setHeaders(res, filePath) {
        if (/\.(?:js|css|woff2?|png|svg|jpg|webp)$/i.test(filePath)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
      },
    })
  );
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api/')) return next();
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' blob:; media-src 'self' data: blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
    );
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(indexHtml);
  });

  const httpServer = http.createServer(app);
  await new Promise((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(port, host, () => resolve());
  });
  const address = httpServer.address();
  const actualPort = typeof address === 'object' && address ? address.port : port;
  return {
    url: `http://${host}:${actualPort}`,
    port: actualPort,
    app,
    close: async () => {
      clearInterval(sse.heartbeat);
      sse.closeAll();
      shutdownAllRuns();
      await stopAllLeftovers();
      const closed = new Promise((resolve) => httpServer.close(() => resolve()));
      httpServer.closeAllConnections?.();
      await closed;
    },
  };
}
