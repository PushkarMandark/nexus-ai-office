import crypto from 'node:crypto';
import readline from 'node:readline';
import { FRAME_GUIDE, PROVIDERS, SHARED_RULES } from '../shared/catalog.js';
import { GATE_VERSION, gateProtocolText, parseApprovalBlock } from '../shared/gates.js';
import { membersFor, projectType } from '../shared/project-types.js';
import { attachApproval, detectRawPrompt, takeSecret } from './approvals.mjs';
import { getModelById } from './catalog-service.mjs';
import { findCli, killProcessTree, providerStatus, spawnAgentCli } from './cli.mjs';
import { runEnded, runTags } from './leftovers.mjs';
import { performanceView, pipDirective, recordFinishedRun } from './performance.mjs';
import {
  HttpError,
  agentOf,
  appendChat,
  getDocsSnapshot,
  getProject,
  getWorkspaceSnapshot,
  readChats,
  saveProject,
  teamOf,
  touchProject,
} from './projects.mjs';
import {
  compact,
  doneThought,
  initialThought,
  makeThought,
  previewText,
  relativeLabel,
  summarizeCommand,
} from './thoughts.mjs';
import { studioGuide, studioGuideKey } from './studio.mjs';

// A run is stopped when its CLI has gone silent, not when it has merely taken long: real builds and
// test suites pass 20 minutes easily, and every output line resets the silence clock. The overall
// limit is only a backstop against an agent that loops for ever.
const IDLE_TIMEOUT_MS = Number(process.env.NEXUS_IDLE_TIMEOUT_MS || 30 * 60 * 1000);
const RUN_TIMEOUT_MS = Number(process.env.NEXUS_RUN_TIMEOUT_MS || 4 * 60 * 60 * 1000);
const WATCHDOG_TICK_MS = Math.min(15000, Math.max(200, IDLE_TIMEOUT_MS / 4), RUN_TIMEOUT_MS / 4);
const MAX_CONCURRENCY = Math.max(1, Number(process.env.NEXUS_MAX_CONCURRENCY || 5));
const SESSION_RE = /^[A-Za-z0-9_-]{8,90}$/;

// Agent-to-agent relay budgets — deliberately small so teams collaborate without burning tokens.
const RELAY_TASK_BUDGET = Math.max(0, Number(process.env.NEXUS_RELAY_MAX_RUNS ?? 4));
const RELAY_TASK_DEPTH = Math.max(0, Number(process.env.NEXUS_RELAY_MAX_DEPTH ?? 3));
const RELAY_HANDOFF_BUDGET = Math.max(0, Number(process.env.NEXUS_RELAY_HANDOFF_RUNS ?? 3));
const RELAY_HANDOFF_DEPTH = 3;
const RELAY_TEAM_BUDGET = Math.max(1, Number(process.env.NEXUS_RELAY_TEAM_RUNS ?? 8));
const RELAY_TEAM_DEPTH = 4;
const MAX_RELAYS_PER_MESSAGE = 3;
const MAX_RUNS_PER_AGENT = 2;
const FRAME_ROLES = new Set(['frontend', 'designer', 'game-designer', 'composer']);

/** @type {Map<string, any>} */
const activeRuns = new Map();
let broadcastFn = () => {};
let maxConcurrencyOverride = MAX_CONCURRENCY;

// Relay orchestration state (in-memory; queues survive busy agents, not app restarts).
/** @type {Map<string, { id: string, projectId: string, budget: number, maxDepth: number, counts: Record<string, number>, createdAt: number }>} */
const relayTrees = new Map();
/** @type {Array<any>} */
const relayQueue = [];
let relayProcessing = false;
const RELAY_BLOCK_RE = /\[\[\s*nexus-relay\s*\]\]([\s\S]*?)\[\[\s*\/\s*nexus-relay\s*\]\]/gi;

export function initRunManager({ broadcast, maxConcurrency } = {}) {
  if (typeof broadcast === 'function') broadcastFn = broadcast;
  if (maxConcurrency) maxConcurrencyOverride = Math.max(1, Number(maxConcurrency));
}

function emit(projectId, event) {
  try {
    broadcastFn(projectId, event);
  } catch (err) {
    console.warn('[nexus] broadcast failed:', err.message);
  }
}

export const emitToProject = (projectId, event) => emit(projectId, event);

/** Goals and task queues follow every finished run; the app registers here so that this module need not know it. */
let runFinished = () => {};
export const onEveryRunFinished = (fn) => {
  runFinished = fn;
};

/** The quality check may keep a report back until the result is good; it registers here for the same reason. */
let holdReport = () => false;
export const onBeforeReport = (fn) => {
  holdReport = fn;
};

export function emitPerformance(project) {
  emit(project.id, { type: 'performance', performance: performanceView(project) });
}

function keyFor(projectId, agentId) {
  return `${projectId}:${agentId}`;
}

function newId(prefix) {
  return `${prefix}_${crypto.randomBytes(5).toString('hex')}`;
}

export function getActiveRun(projectId, agentId) {
  return activeRuns.get(keyFor(projectId, agentId)) || null;
}

export function publicRun(run) {
  const tree = run.relay ? relayTrees.get(run.relay.rootTaskId) : null;
  return {
    runId: run.runId,
    agentId: run.agentId,
    text: run.text,
    thought: run.thought,
    steps: run.steps.slice(-80),
    startedAt: run.startedAt,
    modelId: run.modelId,
    effort: run.effort,
    modelLabel: run.model.label,
    provider: run.model.provider,
    userMessageId: run.userMessageId,
    kind: run.kind || 'task',
    taskLabel: run.taskLabel || '',
    fromAgentName: run.fromAgentName || null,
    goalStep: run.goal?.step || null,
    relayDepth: run.relay?.depth ?? 0,
    relayBudgetRemaining: tree ? tree.budget : 0,
  };
}

export function getActiveRunsForProject(projectId) {
  const runs = [];
  for (const run of activeRuns.values()) {
    if (run.projectId === projectId) runs.push(publicRun(run));
  }
  return runs;
}

export function getWorkingCount(projectId) {
  let n = 0;
  for (const run of activeRuns.values()) if (run.projectId === projectId) n++;
  return n;
}

export function getGlobalWorkingCount() {
  return activeRuns.size;
}

/* ------------------------------------------------------------------ */
/* Prompt building — done once per CLI session to keep tokens lean.   */
/* ------------------------------------------------------------------ */

/** One paragraph on the stages of this kind of project and which of them are this person's. */
function workflowNote(project, agent) {
  const kind = projectType(project.type);
  if (!kind) return [];
  const mine = kind.stages.filter((s) => membersFor(s.owners, [agent]).length).map((s) => `${s.name} (proof: ${s.proof})`);
  return [
    `PROJECT WORKFLOW (${kind.label}; full text in .nexus/workflow.md): ${kind.stages.map((s) => s.name).join(' → ')}.\n${
      mine.length ? `Your stages: ${mine.join('; ')}.` : 'You own no stage; you help when a stage owner asks.'
    } Deliver the proof your stage asks for, and do not start the work of a later stage.`,
  ];
}

function buildRoleBrief(project, agent) {
  const teamDirectory = teamOf(project).map((a) => `- ${a.id}: ${a.role} (${a.name})${a.custom ? ' [custom employee]' : ''}`).join('\n');
  const pipeline = (agent.pipeline || []).map((step, i) => `${i + 1}. ${step}`).join('\n');
  const sources = (agent.github || []).map((g) => `- ${g.repo} — ${g.why}`).join('\n');
  const studio = studioGuide(agent);
  const frameSection = [FRAME_ROLES.has(agent.id) || studio ? FRAME_GUIDE : '', studio].filter(Boolean).map((s) => `\n\n${s}`).join('');
  return [
    `You are ${agent.name}, the ${agent.role} at Nexus AI Office.`,
    `Workspace folder: ${project.folder}`,
    SHARED_RULES,
    `TEAM DIRECTORY (valid relay ids):\n${teamDirectory}`,
    ...workflowNote(project, agent),
    `YOUR ROLE CHARTER:\n${agent.charter}`,
    `YOUR ELITE PIPELINE (quality gates — follow them in order, adapting depth to the task):\n${pipeline}`,
    gateProtocolText(agent),
    `CURATED GITHUB SOURCES (world-class references — study and borrow proven patterns, adapt to this project, never copy blindly):\n${sources}\nYour local playbook copy: .nexus/playbooks/${agent.id}.md`,
  ].join('\n\n') + frameSection;
}

function buildFreshPrompt(project, agent, message) {
  const docs = getDocsSnapshot(project);
  const top = getWorkspaceSnapshot(project);
  const updates = [];
  for (const other of teamOf(project)) {
    if (other.id === agent.id) continue;
    const msgs = readChats(project, other.id);
    for (let i = msgs.length - 1; i >= 0; i--) {
      const m = msgs[i];
      if (m.role === 'assistant' && m.status === 'done' && m.content) {
        updates.push(`- ${other.name} (${other.role}): ${compact(m.content, 230)}`);
        break;
      }
    }
  }
  const sections = [
    buildRoleBrief(project, agent),
    `# Project brief\nName: ${project.name}\nBusiness goal: ${project.description || 'No description provided yet — ask the Business PO or Product Manager to define it.'}\nWorkspace folder: ${project.folder}`,
  ];
  if (docs.length) sections.push(`# Existing docs (read what is relevant)\n${docs.map((d) => `- ${d}`).join('\n')}`);
  if (top.length) sections.push(`# Workspace files (top level)\n${top.join(', ')}`);
  if (updates.length) sections.push(`# Latest teammate updates (short previews — read their files for detail)\n${updates.join('\n')}`);
  sections.push(`# Your task\n${message}`);
  return sections.join('\n\n');
}

/* ------------------------------------------------------------------ */
/* Thought steps — derived only from CLI events. Zero extra tokens.    */
/* ------------------------------------------------------------------ */

function addThought(run, kind, text) {
  if (run.finished) return;
  const t = makeThought(kind, String(text ?? '').replace(/\[\[\s*nexus-(?:goal|relay|check)[\s\S]*/i, '')); // control blocks are not for people
  if (!t.text) return;
  if (run.thought && run.thought.text === t.text) return;
  run.thought = t;
  run.steps.push(t);
  if (run.steps.length > 160) run.steps.splice(0, run.steps.length - 160);
  emit(run.projectId, { type: 'thought', agentId: run.agentId, runId: run.runId, thought: t });
}

/* ------------------------------------------------------------------ */
/* Streaming helpers                                                   */
/* ------------------------------------------------------------------ */

function appendDelta(run, text) {
  if (run.finished || !text) return;
  const room = 500000 - run.text.length;
  if (room <= 0) return;
  const piece = String(text).slice(0, room);
  run.deltaBuffer += piece;
  if (!run.deltaTimer) {
    run.deltaTimer = setTimeout(() => flushDelta(run), 45);
  }
}

function flushDelta(run) {
  if (run.deltaTimer) {
    clearTimeout(run.deltaTimer);
    run.deltaTimer = null;
  }
  if (!run.deltaBuffer) return;
  const delta = run.deltaBuffer;
  run.deltaBuffer = '';
  run.text += delta;
  if (!run.finished) emit(run.projectId, { type: 'run:delta', agentId: run.agentId, runId: run.runId, delta });
}

/* ------------------------------------------------------------------ */
/* Codex CLI (JSONL) event handling                                    */
/* ------------------------------------------------------------------ */

function normalizeCodexUsage(u) {
  if (!u) return null;
  return {
    inputTokens: Number(u.input_tokens || 0),
    cachedInputTokens: Number(u.cached_input_tokens || 0),
    cacheWriteTokens: Number(u.cache_write_input_tokens || 0),
    outputTokens: Number(u.output_tokens || 0),
    reasoningTokens: Number(u.reasoning_output_tokens || 0),
  };
}

function normalizeClaudeUsage(ev) {
  const u = ev.usage || {};
  return {
    inputTokens: Number(u.input_tokens || 0),
    outputTokens: Number(u.output_tokens || 0),
    cacheReadInputTokens: Number(u.cache_read_input_tokens || 0),
    cacheCreationInputTokens: Number(u.cache_creation_input_tokens || 0),
    costUsd: typeof ev.total_cost_usd === 'number' ? ev.total_cost_usd : null,
  };
}

function handleCodexItem(run, project, item, completed) {
  if (!item || !item.type) return;
  switch (item.type) {
    case 'agent_message': {
      const text = String(item.text || '').trim();
      if (!text) return;
      run.lastAgentMessage = text;
      if (completed) addThought(run, 'note', text);
      break;
    }
    case 'file_change': {
      const changes = Array.isArray(item.changes) ? item.changes : [];
      if (!changes.length) {
        if (completed) addThought(run, 'done', 'Files saved ✓ — moving to the next step');
        else addThought(run, 'write', 'Writing files…');
        return;
      }
      const first = changes[0];
      const rel = relativeLabel(project.folder, first.path);
      const isDelete = first.kind === 'delete';
      const isUpdate = first.kind === 'update';
      if (!completed) {
        if (changes.length > 1) addThought(run, 'write', `${isDelete ? 'Removing' : isUpdate ? 'Updating' : 'Writing'} ${changes.length} files…`);
        else addThought(run, 'write', `${isDelete ? 'Removing' : isUpdate ? 'Updating' : 'Writing'} ${rel}…`);
      } else {
        if (changes.length > 1) addThought(run, 'done', `Saved ${changes.length} files ✓ — moving on`);
        else addThought(run, 'done', `${isDelete ? 'Removed' : 'Saved'} ${rel} ✓ — moving on`);
      }
      break;
    }
    case 'command_execution': {
      const sum = summarizeCommand(item.command || '');
      if (!completed) {
        addThought(run, 'run', `${sum.label}…`);
      } else if (item.exit_code === 0) {
        addThought(run, 'done', sum.done);
      } else {
        addThought(run, 'error', sum.fail);
      }
      break;
    }
    case 'reasoning': {
      if (!completed) {
        if (!run.thought || run.thought.kind !== 'think') addThought(run, 'think', 'Thinking through the next step…');
      }
      break;
    }
    case 'todo_list': {
      const items = Array.isArray(item.items) ? item.items : [];
      if (!items.length) return;
      const done = items.filter((t) => t && t.completed).length;
      const next = items.find((t) => t && !t.completed);
      if (!completed && done === 0 && !run.planThoughtShown) {
        run.planThoughtShown = true;
        addThought(run, 'plan', `Planning ${items.length} steps — starting with ${compact(next?.text || 'the first step', 34)}`);
      } else if (completed) {
        addThought(
          run,
          'plan',
          next ? `Checklist ${done}/${items.length} — next: ${compact(next.text, 36)}` : `Checklist complete (${items.length}/${items.length}) ✓`
        );
      }
      break;
    }
    case 'mcp_tool_call': {
      const tool = item.tool || item.name || [item.server, item.tool].filter(Boolean).join('.') || 'an MCP tool';
      if (!completed) addThought(run, 'search', `Using ${tool}…`);
      else addThought(run, item.status === 'failed' ? 'error' : 'done', item.status === 'failed' ? `${tool} failed — adjusting` : `${tool} finished ✓ — moving on`);
      break;
    }
    case 'web_search': {
      if (!completed) addThought(run, 'search', 'Researching on the web…');
      else addThought(run, 'done', 'Research done ✓ — moving on');
      break;
    }
    case 'error': {
      const msg = item.message || 'The CLI reported an error.';
      run.errorText = msg;
      addThought(run, 'error', 'Hit a snag — checking the error…');
      break;
    }
    default:
      break;
  }
}

function handleCodexEvent(run, project, ev) {
  switch (ev.type) {
    case 'thread.started':
      if (ev.thread_id) run.sessionId = String(ev.thread_id);
      break;
    case 'turn.started':
      break;
    case 'item.started':
      handleCodexItem(run, project, ev.item, false);
      break;
    case 'item.updated':
      break;
    case 'item.completed':
      handleCodexItem(run, project, ev.item, true);
      break;
    case 'turn.completed':
      run.completedNormally = true;
      // Codex also reports harmless notices (unknown config, reconnects) as errors. A turn that completed
      // did not fail; real failures end in turn.failed instead.
      run.errorText = '';
      run.usage = normalizeCodexUsage(ev.usage);
      if (run.lastAgentMessage) run.finalText = run.lastAgentMessage;
      break;
    case 'turn.failed':
      run.errorText = ev.error?.message || ev.message || 'The Codex turn failed.';
      break;
    case 'error':
      run.errorText = ev.message || ev.error?.message || 'Codex reported an error.';
      break;
    default:
      break;
  }
}

/* ------------------------------------------------------------------ */
/* Claude CLI (stream-json) event handling                             */
/* ------------------------------------------------------------------ */

function claudeToolThought(project, block) {
  const name = block.name || 'tool';
  const input = block.input || {};
  const file = input.file_path || input.path || input.notebook_path || '';
  const rel = relativeLabel(project.folder, file);
  switch (name) {
    case 'Write':
      return { kind: 'write', start: `Writing ${rel}…`, done: `Saved ${rel} ✓ — moving on`, fail: `Couldn't write ${rel} — checking why` };
    case 'Edit':
    case 'MultiEdit':
    case 'NotebookEdit':
      return { kind: 'write', start: `Editing ${rel}…`, done: `Updated ${rel} ✓ — moving on`, fail: `Edit failed on ${rel} — adjusting` };
    case 'Read':
      return { kind: 'read', start: `Reading ${rel}…`, done: `Read ${rel} ✓ — moving on`, fail: `Couldn't read ${rel}` };
    case 'Glob':
      return { kind: 'search', start: 'Scanning the workspace files…', done: 'Files scanned ✓ — moving on', fail: 'File scan failed — adjusting' };
    case 'Grep':
      return {
        kind: 'search',
        start: `Searching the code for “${compact(input.pattern || '…', 24)}”…`,
        done: 'Search complete ✓ — moving on',
        fail: 'Search failed — adjusting',
      };
    case 'Bash':
    case 'PowerShell': {
      const sum = summarizeCommand(input.command || '');
      return { kind: 'run', start: `${sum.label}…`, done: sum.done, fail: sum.fail };
    }
    case 'WebFetch':
    case 'WebSearch':
      return { kind: 'search', start: 'Researching on the web…', done: 'Research done ✓ — moving on', fail: 'Web research failed — adjusting' };
    case 'Task':
    case 'Agent':
      return { kind: 'think', start: 'Coordinating a focused sub-task…', done: 'Sub-task finished ✓ — moving on', fail: 'Sub-task hit a snag — adjusting' };
    case 'TodoWrite':
      return { kind: 'plan', start: 'Updating the task checklist…', done: 'Checklist updated ✓ — moving on', fail: 'Checklist update failed' };
    case 'Skill':
      return {
        kind: 'think',
        start: `Using the ${compact(input.skill || input.command || 'skill', 26)} playbook…`,
        done: 'Playbook applied ✓ — moving on',
        fail: 'Playbook step hit a snag — adjusting',
      };
    default: {
      const friendly = name.startsWith('mcp__') ? name.split('__').slice(-2).join(' ') : name;
      return { kind: 'run', start: `Using ${compact(friendly, 28)}…`, done: 'Tool finished ✓ — moving on', fail: 'Tool failed — adjusting' };
    }
  }
}

function handleClaudeToolStart(run, project, block, fromAssistantEvent) {
  const id = block.id || `anon_${block.name}_${(run.anonToolSeq = (run.anonToolSeq || 0) + 1)}`;
  if (run.toolsSeen.has(id)) return;
  run.toolsSeen.add(id);
  const info = claudeToolThought(project, block);
  run.pendingTools.set(id, info);
  run.lastToolId = id;
  addThought(run, info.kind, info.start);
  // fromAssistantEvent is kept for clarity: full assistant events are a fallback for stream blocks.
  void fromAssistantEvent;
}

function handleClaudeToolResult(run, block) {
  const id = block.tool_use_id;
  const info = run.pendingTools.get(id);
  if (info) run.pendingTools.delete(id);
  if (block.is_error) {
    addThought(run, 'error', info?.fail || 'A tool step failed — adjusting');
  } else {
    addThought(run, 'done', info?.done || 'Step complete ✓ — moving on');
  }
}

function handleClaudeStreamEvent(run, project, ev) {
  if (!ev || !ev.type) return;
  if (ev.type === 'content_block_start') {
    const b = ev.content_block;
    if (b?.type === 'tool_use') handleClaudeToolStart(run, project, b, false);
    // Each text block is a message of its own; without a gap they read as one run-on sentence.
    else if (b?.type === 'text' && (run.text || run.deltaBuffer)) appendDelta(run, '\n\n');
  } else if (ev.type === 'content_block_delta') {
    const d = ev.delta;
    if (d?.type === 'text_delta' && typeof d.text === 'string') {
      appendDelta(run, d.text);
    }
  }
}

function handleClaudeEvent(run, project, ev) {
  switch (ev.type) {
    case 'system': {
      if (ev.subtype === 'init' && ev.session_id) run.sessionId = String(ev.session_id);
      break;
    }
    case 'stream_event':
      handleClaudeStreamEvent(run, project, ev.event);
      break;
    case 'assistant': {
      const content = ev.message?.content;
      if (Array.isArray(content)) {
        for (const block of content) {
          if (block?.type === 'tool_use') handleClaudeToolStart(run, project, block, true);
        }
      }
      break;
    }
    case 'user': {
      const content = ev.message?.content;
      if (Array.isArray(content)) {
        for (const block of content) {
          if (block?.type === 'tool_result') handleClaudeToolResult(run, block);
        }
      }
      break;
    }
    case 'result': {
      flushDelta(run);
      run.usage = normalizeClaudeUsage(ev);
      if (ev.session_id) run.sessionId = String(ev.session_id);
      const resultText = typeof ev.result === 'string' ? ev.result.trim() : '';
      if (ev.is_error) {
        run.errorText = resultText || `Claude Code returned an error${ev.subtype ? ` (${ev.subtype})` : ''}.`;
      } else {
        run.completedNormally = true;
        run.finalText = resultText || run.text.trim();
      }
      break;
    }
    default:
      break;
  }
}

/* ------------------------------------------------------------------ */
/* OpenCode CLI (JSON event stream) handling                           */
/* ------------------------------------------------------------------ */

function handleOpenCodeTool(run, project, part) {
  if (!part || part.type !== 'tool') return;
  const tool = String(part.tool || 'tool').toLowerCase();
  const state = part.state || {};
  const input = state.input || {};
  const failed = state.status === 'error';
  const file = input.path || input.filePath || input.file_path || input.file || input.target || '';
  const rel = relativeLabel(project.folder, file);

  let done = 'Step finished ✓ — moving on';
  let fail = 'Tool step failed — adjusting';
  switch (tool) {
    case 'write':
      done = `Saved ${rel} ✓ — moving on`;
      fail = `Couldn't write ${rel} — checking why`;
      break;
    case 'edit':
    case 'patch':
    case 'multiedit':
    case 'apply_patch':
      done = `${rel && rel !== 'file' ? `Updated ${rel}` : 'Applied edits'} ✓ — moving on`;
      fail = `${rel && rel !== 'file' ? `Edit failed on ${rel}` : 'Edit failed'} — adjusting`;
      break;
    case 'read':
      done = `Read ${rel} ✓ — moving on`;
      fail = `Couldn't read ${rel}`;
      break;
    case 'bash':
    case 'shell':
    case 'terminal': {
      const sum = summarizeCommand(input.command || '');
      const code = state.exitCode ?? state.exit_code ?? input.exitCode;
      const bad = failed || (typeof code === 'number' && code !== 0);
      done = sum.done;
      fail = sum.fail;
      addThought(run, bad ? 'error' : 'done', bad ? fail : done);
      return;
    }
    case 'glob':
    case 'list':
    case 'ls':
      done = 'Workspace files scanned ✓ — moving on';
      fail = 'File scan failed — adjusting';
      break;
    case 'grep':
      done = 'Code search complete ✓ — moving on';
      fail = 'Code search failed — adjusting';
      break;
    case 'webfetch':
    case 'websearch':
    case 'web_search':
    case 'fetch':
      done = 'Web research done ✓ — moving on';
      fail = 'Web research failed — adjusting';
      break;
    case 'task':
    case 'agent':
    case 'subagent':
      done = 'Sub-task finished ✓ — moving on';
      fail = 'Sub-task hit a snag — adjusting';
      break;
    case 'todowrite':
    case 'todoread':
      done = 'Checklist updated ✓ — moving on';
      fail = 'Checklist update failed';
      break;
    default: {
      const friendly = tool.replace(/_/g, ' ');
      done = `Used ${compact(friendly, 26)} ✓ — moving on`;
      fail = `${compact(friendly, 26)} failed — adjusting`;
      break;
    }
  }
  addThought(run, failed ? 'error' : 'done', failed ? fail : done);
}

function handleOpenCodeEvent(run, project, ev) {
  if (!ev || !ev.type) return;
  if (ev.sessionID) run.sessionId = String(ev.sessionID);
  switch (ev.type) {
    case 'step_start':
      return;
    case 'tool_use':
      handleOpenCodeTool(run, project, ev.part);
      return;
    case 'step_finish': {
      const part = ev.part || {};
      const t = part.tokens || {};
      const u = run.ocUsage || (run.ocUsage = { inputTokens: 0, outputTokens: 0, cachedInputTokens: 0, reasoningTokens: 0, costUsd: 0 });
      u.inputTokens += Number(t.input || 0);
      u.outputTokens += Number(t.output || 0);
      u.reasoningTokens += Number(t.reasoning || 0);
      u.cachedInputTokens += Number(t.cache?.read || 0);
      if (typeof part.cost === 'number') u.costUsd += part.cost;
      run.usage = { ...u };
      return;
    }
    case 'text': {
      const text = String(ev.part?.text ?? '');
      if (!text.trim()) return;
      run.completedNormally = true;
      run.finalText = text;
      run.lastAgentMessage = text;
      const prefix = run.text && !run.text.endsWith('\n') ? '\n\n' : '';
      appendDelta(run, prefix + text);
      flushDelta(run);
      return;
    }
    case 'reasoning': {
      if (!run.thought || run.thought.kind !== 'think') addThought(run, 'think', 'Thinking through the next step…');
      return;
    }
    case 'error': {
      const msg = ev.error?.message || ev.error?.data?.message || ev.message || 'OpenCode reported an error.';
      run.errorText = String(msg);
      addThought(run, 'error', 'Hit a snag — checking the error…');
      return;
    }
    default:
      return;
  }
}

/* ------------------------------------------------------------------ */
/* Agent-to-agent relay engine                                         */
/* ------------------------------------------------------------------ */

function createRelayTree(projectId, rootTaskId, leadAgentId, budget, maxDepth) {
  if (relayTrees.size > 180) {
    const oldest = relayTrees.keys().next().value;
    if (oldest) relayTrees.delete(oldest);
  }
  const tree = {
    id: rootTaskId,
    projectId,
    budget: Math.max(0, budget),
    maxDepth: Math.max(0, maxDepth),
    counts: { [leadAgentId]: 1 },
    createdAt: Date.now(),
  };
  relayTrees.set(rootTaskId, tree);
  return tree;
}

function reserveRelay(tree, parentDepth, targetId) {
  if (tree.budget <= 0) return { ok: false, reason: 'budget' };
  if (parentDepth + 1 > tree.maxDepth) return { ok: false, reason: 'depth' };
  if ((tree.counts[targetId] || 0) >= MAX_RUNS_PER_AGENT) return { ok: false, reason: 'loop' };
  tree.budget -= 1;
  tree.counts[targetId] = (tree.counts[targetId] || 0) + 1;
  return { ok: true };
}

function clipForRelay(text, max = 4200) {
  const s = String(text || '').trim();
  if (s.length <= max) return s;
  return `${s.slice(0, max)}\n…[output clipped — read the workspace files or ask via relay for the rest]`;
}

function buildRelayUserMessage(item, project) {
  const from = agentOf(project, item.fromAgentId);
  const to = agentOf(project, item.toAgentId);
  if (item.kind === 'reply') {
    return `Reply from ${from.name} (${from.role}) for your earlier request.\n\n${from.firstName}'s result:\n---\n${clipForRelay(item.output)}\n---\n\nReview and integrate this result into your work as ${to.role}, then finish your response.`;
  }
  return `Relay from ${from.name} (${from.role}) → ${to.name} (${to.role})\n\nTask from ${from.firstName}:\n${item.task}\n\n${from.firstName}'s latest output for context:\n---\n${clipForRelay(item.output)}\n---\n\n${
    item.needsReply
      ? `${from.firstName} is waiting for your result — Nexus will return it to them automatically when you finish.`
      : 'This is a one-way handoff — no reply is needed unless you need to relay work onward.'
  }\n\nDo your part now, save real artifacts in the workspace, and finish with a concise summary.`;
}

/** Extract [[nexus-relay]] directives from an agent answer and strip them from visible text. */
function extractRelays(content) {
  const directives = [];
  const clean = String(content || '')
    .replace(RELAY_BLOCK_RE, (_match, body) => {
      let raw = String(body || '').trim();
      raw = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
      try {
        const parsed = JSON.parse(raw);
        const items = Array.isArray(parsed) ? parsed : [parsed];
        for (const d of items) {
          if (!d || typeof d !== 'object') continue;
          const to = String(d.to ?? d.agent ?? d.teammate ?? d.id ?? '').trim().toLowerCase();
          const task = String(d.task ?? d.message ?? d.request ?? d.instruction ?? '').trim();
          if (!to || !task) continue;
          directives.push({
            to,
            task,
            needsReply: Boolean(d.needsReply ?? d.needs_reply ?? d.reply ?? false),
          });
        }
      } catch {
        /* malformed directive — drop the block rather than showing protocol noise */
      }
      return '';
    })
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { cleanContent: clean, directives };
}

/**
 * Plan outgoing relays for a finished run: reserve budget, queue work, auto-route replies.
 * Returns metadata stored on the assistant message so the UI can show who talked to whom.
 */
function planRelaysForRun(run, project, output, directives) {
  const plan = [];
  const relay = run.relay;
  if (!relay) return plan;
  const tree = relayTrees.get(relay.rootTaskId);
  if (!tree) return plan;

  const pushRelay = (entry, item) => {
    plan.push({
      to: entry.to,
      toName: agentOf(project, entry.to)?.name || entry.to,
      task: entry.task.length > 200 ? `${entry.task.slice(0, 199)}…` : entry.task,
      needsReply: Boolean(entry.needsReply),
      status: entry.status || 'skipped',
      ...(entry.reason ? { reason: entry.reason } : {}),
      kind: entry.kind || 'relay',
    });
    if (item) relayQueue.push(item);
  };

  // 1. If this run was itself a request that wants a reply, route its result back first.
  if (relay.replyTo && relay.needsReply) {
    const targetId = relay.replyTo;
    const target = agentOf(project, targetId);
    const taskSummary = `Result returned to ${target?.firstName || targetId} for integration`;
    if (!target) {
      pushRelay({ to: targetId, task: taskSummary, status: 'skipped', reason: 'unknown' }, null);
    } else {
      const check = reserveRelay(tree, relay.depth, targetId);
      if (check.ok) {
        pushRelay(
          { to: targetId, task: taskSummary, status: 'queued', kind: 'reply' },
          {
            projectId: project.id,
            rootTaskId: tree.id,
            fromAgentId: run.agentId,
            toAgentId: targetId,
            kind: 'reply',
            task: taskSummary,
            output,
            depth: relay.depth + 1,
            needsReply: false,
          }
        );
      } else {
        pushRelay({ to: targetId, task: taskSummary, status: 'skipped', reason: check.reason, kind: 'reply' }, null);
      }
    }
  }

  // 2. Directives written by the agent in its final answer.
  const seen = new Set();
  let accepted = 0;
  for (const d of directives || []) {
    const targetId = d.to;
    const target = agentOf(project, targetId);
    const taskText = d.task;
    if (!target) {
      pushRelay({ to: targetId, task: taskText, status: 'skipped', reason: 'unknown' }, null);
      continue;
    }
    if (targetId === run.agentId) {
      pushRelay({ to: targetId, task: taskText, status: 'skipped', reason: 'self' }, null);
      continue;
    }
    const dedupe = `${targetId}:${taskText.slice(0, 70).toLowerCase()}`;
    if (seen.has(dedupe)) {
      pushRelay({ to: targetId, task: taskText, status: 'skipped', reason: 'duplicate' }, null);
      continue;
    }
    seen.add(dedupe);
    if (accepted >= MAX_RELAYS_PER_MESSAGE) {
      pushRelay({ to: targetId, task: taskText, status: 'skipped', reason: 'limit' }, null);
      continue;
    }
    const check = reserveRelay(tree, relay.depth, targetId);
    if (!check.ok) {
      pushRelay({ to: targetId, task: taskText, status: 'skipped', reason: check.reason }, null);
      continue;
    }
    accepted += 1;
    pushRelay(
      { to: targetId, task: taskText, needsReply: d.needsReply, status: 'queued', kind: 'relay' },
      {
        projectId: project.id,
        rootTaskId: tree.id,
        fromAgentId: run.agentId,
        toAgentId: targetId,
        kind: 'relay',
        task: taskText,
        output,
        depth: relay.depth + 1,
        needsReply: d.needsReply,
      }
    );
  }
  return plan;
}

/** Start queued relays whenever a target agent and a work lane are free. */
function processRelayQueue() {
  if (relayProcessing) return;
  relayProcessing = true;
  try {
    let progressed = true;
    while (progressed) {
      progressed = false;
      for (let i = 0; i < relayQueue.length; i++) {
        const item = relayQueue[i];
        let project;
        try {
          project = getProject(item.projectId);
        } catch {
          relayQueue.splice(i, 1);
          i -= 1;
          continue;
        }
        const tree = relayTrees.get(item.rootTaskId);
        if (!tree || !agentOf(project, item.toAgentId) || !agentOf(project, item.fromAgentId)) {
          relayQueue.splice(i, 1);
          i -= 1;
          continue;
        }
        if (activeRuns.size >= maxConcurrencyOverride) return;
        if (activeRuns.has(keyFor(project.id, item.toAgentId))) continue; // target busy — wait for its next finish
        relayQueue.splice(i, 1);
        i -= 1;
        try {
          const from = agentOf(project, item.fromAgentId);
          const to = agentOf(project, item.toAgentId);
          const res = startAgentRun(project, item.toAgentId, {
            message: buildRelayUserMessage(item, project),
            label: item.kind === 'reply' ? `Review ${from.firstName}'s result` : item.task,
            kind: 'relay',
            from: { agentId: from.id, name: from.name, role: from.role, relay: true, reply: item.kind === 'reply' },
            relay: {
              rootTaskId: item.rootTaskId,
              depth: item.depth,
              replyTo: item.kind === 'reply' ? null : item.fromAgentId,
              needsReply: item.kind === 'reply' ? false : Boolean(item.needsReply),
            },
          });
          emit(project.id, {
            type: 'relay:dispatched',
            fromAgentId: item.fromAgentId,
            toAgentId: item.toAgentId,
            kind: item.kind,
            task: compact(item.task || 'Result returned', 64),
            runId: res.run.runId,
            projectUpdatedAt: project.updatedAt,
          });
          progressed = true;
        } catch (err) {
          console.warn('[nexus] relay dispatch failed:', err.message);
          emit(project.id, {
            type: 'relay:failed',
            fromAgentId: item.fromAgentId,
            toAgentId: item.toAgentId,
            error: err.message,
          });
        }
      }
    }
  } finally {
    relayProcessing = false;
  }
}

export function clearRelaysForProject(projectId) {
  for (let i = relayQueue.length - 1; i >= 0; i--) {
    if (relayQueue[i].projectId === projectId) relayQueue.splice(i, 1);
  }
  for (const [id, tree] of relayTrees) {
    if (tree.projectId === projectId) relayTrees.delete(id);
  }
}

/* ------------------------------------------------------------------ */
/* Launching & finalizing                                              */
/* ------------------------------------------------------------------ */

function buildInvocation(model, effort, sessionId) {
  if (model.provider === 'opencode') {
    // OpenCode variants are model-specific. "default" sends no variant suffix so the CLI decides.
    const modelRef = effort && effort !== 'default' ? `${model.modelArg}#${effort}` : model.modelArg;
    const args = ['run', '--auto', '--format', 'json', '-m', modelRef];
    if (sessionId) args.push('--session', sessionId);
    return { cli: 'opencode', args };
  }
  if (model.provider === 'codex') {
    const args = sessionId
      ? [
          'exec',
          'resume',
          sessionId,
          '--json',
          '--skip-git-repo-check',
          '-m',
          model.modelArg,
          '-c',
          `model_reasoning_effort=${effort}`,
          '-c',
          'sandbox_workspace_write.network_access=true',
          '-c',
          'approval_policy=never',
          '-',
        ]
      : [
          'exec',
          '--json',
          '--skip-git-repo-check',
          '-s',
          'workspace-write',
          '-m',
          model.modelArg,
          '-c',
          `model_reasoning_effort=${effort}`,
          '-c',
          'sandbox_workspace_write.network_access=true',
          '-c',
          'approval_policy=never',
          '-',
        ];
    return { cli: 'codex', args };
  }
  // Claude Code
  const args = [
    '-p',
    '--output-format',
    'stream-json',
    '--verbose',
    '--include-partial-messages',
    '--model',
    model.modelArg,
    '--effort',
    effort,
    '--dangerously-skip-permissions',
    '--allow-dangerously-skip-permissions',
  ];
  if (sessionId) args.push('--resume', sessionId);
  return { cli: 'claude', args };
}

/** Raw CLI prompts like "Password:" or "[y/N]" become a pending approval the founder answers securely. */
function noteRawPrompt(run, text) {
  if (run.approvalRawSeen || run.finished) return;
  if (['gate', 'goal'].includes(run.kind)) return;
  const found = detectRawPrompt(text);
  if (!found) return;
  run.approvalRawSeen = found;
  let project;
  try {
    project = getProject(run.projectId);
  } catch {
    return;
  }
  const state = project.agents?.[run.agentId];
  if (!state || state.approval?.status === 'pending') return;
  const approval = attachApproval(project, run, found, 'cli-prompt');
  if (!approval) return;
  state.lastMessage = `Needs your approval — ${approval.title}`;
  try {
    saveProject(project);
  } catch {
    /* ignore persistence hiccup; the in-memory request still works */
  }
  emit(run.projectId, { type: 'approval:requested', agentId: run.agentId, approval, agent: state, live: true });
}

function launchRun(run, project, agent, prompt) {
  if (run.finished) return;
  let invocation;
  try {
    invocation = buildInvocation(run.model, run.effort, run.sessionId);
  } catch (err) {
    run.errorText = err.message;
    finalizeRun(run, project, agent, { code: null, signal: null });
    return;
  }

  // One-time secret entered in the secure terminal: passed only through the child env, never stored.
  const approvalSecret = run.secretRef ? takeSecret(run.secretRef) : null;
  run.secretRef = null;

  let child;
  try {
    child = spawnAgentCli(invocation.cli, invocation.args, {
      cwd: project.folder,
      env: {
        ...process.env,
        NO_COLOR: '1',
        FORCE_COLOR: '0',
        NEXUS_PROJECT_ID: project.id,
        NEXUS_AGENT_ID: run.agentId,
        ...runTags(run.runId),
        ...(approvalSecret ? { NEXUS_APPROVAL_SECRET: approvalSecret } : {}),
      },
      stdio: ['pipe', 'pipe', 'pipe'],
      detached: process.platform !== 'win32',
    });
  } catch (err) {
    run.errorText = err.message;
    finalizeRun(run, project, agent, { code: null, signal: null });
    return;
  }
  run.child = child;

  // Counting ticks instead of comparing clocks keeps a laptop that slept from "timing out" on waking.
  run.timeoutTimer = setInterval(() => {
    if (run.finished) return;
    run.silentMs += WATCHDOG_TICK_MS;
    run.elapsedMs += WATCHDOG_TICK_MS;
    const reason = run.silentMs >= IDLE_TIMEOUT_MS ? 'silent' : run.elapsedMs >= RUN_TIMEOUT_MS ? 'limit' : null;
    if (!reason) return;
    clearInterval(run.timeoutTimer);
    run.timedOut = reason;
    run.stopRequested = true;
    addThought(run, 'error', 'Wrapping up the run…');
    killProcessTree(child);
  }, WATCHDOG_TICK_MS);
  run.timeoutTimer.unref?.();

  child.stdin.on('error', () => {});
  try {
    child.stdin.write(prompt);
    child.stdin.end();
  } catch {
    /* child will emit an error/close event */
  }

  const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
  run.readline = rl;
  rl.on('line', (line) => {
    run.silentMs = 0;
    const trimmed = line.trim();
    if (!trimmed) return;
    if (!trimmed.startsWith('{')) {
      run.rawStdoutTail = `${run.rawStdoutTail}${trimmed}\n`.slice(-4000);
      noteRawPrompt(run, trimmed);
      return;
    }
    let ev;
    try {
      ev = JSON.parse(trimmed);
    } catch {
      run.rawStdoutTail = `${run.rawStdoutTail}${trimmed}\n`.slice(-4000);
      noteRawPrompt(run, trimmed);
      return;
    }
    try {
      if (run.model.provider === 'codex') handleCodexEvent(run, project, ev);
      else if (run.model.provider === 'opencode') handleOpenCodeEvent(run, project, ev);
      else handleClaudeEvent(run, project, ev);
    } catch (err) {
      console.warn('[nexus] event parse error:', err.message);
    }
  });

  child.stderr.on('data', (chunk) => {
    run.silentMs = 0;
    const text = chunk.toString('utf8');
    run.stderrTail = `${run.stderrTail}${text}`.slice(-5000);
    noteRawPrompt(run, text);
  });

  child.on('error', (err) => {
    run.errorText = run.errorText || `Could not start ${PROVIDERS[run.model.provider].name}: ${err.message}`;
    finalizeRun(run, project, agent, { code: null, signal: null });
  });

  child.on('close', (code, signal) => {
    finalizeRun(run, project, agent, { code, signal });
  });
}

function friendlyError(detail, providerId) {
  const provider = PROVIDERS[providerId] || { name: providerId, cli: providerId };
  const lower = String(detail || '').toLowerCase();
  if (providerId === 'claude' && /(oauth_org_not_allowed|subscription|billing|payment|credit|permission_error|403)/.test(lower)) {
    return `Claude Code is signed in, but Anthropic refused this call (billing, plan or organization restriction). Check \`claude auth status\` and your plan billing, or switch this agent to a GPT model in the panel.`;
  }
  if (/(not logged in|please log in|login required|unauthorized|invalid api key|authentication)/.test(lower)) {
    return `The ${provider.name} CLI doesn't seem to be signed in. Run \`${provider.cli} auth\` or \`${provider.cli} login\` in a terminal, then retry.`;
  }
  if (/(no conversation found|session.*not found|could not find session|could not resume)/.test(lower)) {
    return `The saved CLI session could not be resumed. Click **Fresh session** in the panel header and retry — your chat history stays here.`;
  }
  if (providerId === 'opencode' && /(model unavailable|no-route|provider\.no-route|model not found|variant unavailable)/.test(lower)) {
    return 'That OpenCode model or reasoning variant is unavailable right now. Refresh the model catalog, pick another effort/model in the panel, and retry.';
  }
  if (/(rate limit|too many requests|429)/.test(lower)) {
    return 'The model provider is rate-limiting requests right now. Wait a moment, lower the reasoning effort, or switch models.';
  }
  if (/(not recognized|enoent|command not found)/.test(lower)) {
    return `${provider.name} could not be started. Make sure \`${provider.cli}\` is installed and on your PATH, then restart Nexus.`;
  }
  return `${provider.name} exited before finishing this task. The raw error is below.`;
}

function cleanErrorDetail(run, code, signal) {
  const raw = (run.errorText || run.stderrTail.trim() || run.rawStdoutTail.trim() || '').trim();
  if (raw) return raw.slice(-2600);
  if (signal) return `The process was terminated (${signal}).`;
  return `The CLI exited with code ${code ?? 'unknown'} without producing a response.`;
}

function finalizeRun(run, projectArg, agent, { code, signal }) {
  if (run.finished) return;
  run.finished = true;
  if (run.timeoutTimer) clearInterval(run.timeoutTimer);
  if (run.readline) {
    try {
      run.readline.close();
    } catch {
      /* ignore */
    }
  }
  flushDelta(run);
  const key = keyFor(run.projectId, run.agentId);
  const current = activeRuns.get(key);
  if (current && current.runId === run.runId) activeRuns.delete(key);
  runEnded(run, { now: run.stopRequested && !run.completedNormally });

  let project;
  try {
    project = getProject(run.projectId);
  } catch {
    return; // project was removed while running
  }
  const agentState = project.agents[run.agentId];

  let status;
  let content;
  const streamed = (run.finalText || run.text || run.lastAgentMessage || '').trim();
  if (run.timedOut && !run.completedNormally) {
    status = 'error';
    const minutes = Math.round((run.timedOut === 'silent' ? IDLE_TIMEOUT_MS : RUN_TIMEOUT_MS) / 60000);
    const why = run.timedOut === 'silent' ? `gave no sign of life for ${minutes} minutes` : `was still going after ${minutes} minutes`;
    content = `**${agent.firstName}'s run ${why} and was stopped.**\n\n${streamed ? `Progress so far:\n\n${streamed.slice(-1800)}` : 'There was no output before that.'}\n\n${run.sessionId ? `Files already changed are kept. Send **continue** and ${agent.firstName} picks up from here.` : 'Files already changed are kept. Send the task again to retry.'}`;
  } else if (run.stopRequested && !run.completedNormally) {
    status = 'stopped';
    content = `${streamed ? `${streamed}\n\n` : ''}_Stopped by you._`;
  } else if (!run.errorText && (run.completedNormally || streamed) && (run.completedNormally || (code === 0 && streamed))) {
    status = 'done';
    content = streamed || 'Task complete — the agent finished without a written summary. Check the workspace files for changes.';
  } else {
    status = 'error';
    const detail = cleanErrorDetail(run, code, signal);
    const safe = detail.replace(/```/g, '``').replace(/\u0000/g, '');
    content = `**${agent.firstName}'s run hit a snag.**\n\n${friendlyError(detail, run.model.provider)}\n\n\`\`\`text\n${safe}\n\`\`\`\n\n${streamed ? `Partial output before the error:\n\n${streamed.slice(-1600)}\n\n` : ''}You can retry, switch models, or click **Fresh session** to start a clean CLI session.`;
  }

  // The goal block is for the goal engine, not for people.
  const rawContent = content;
  if (run.goal) content = content.replace(/\[\[nexus-goal\]\][\s\S]*?(\[\[\/nexus-goal\]\]|$)/g, '').trim() || 'Decided the next step.';

  // Explicit approval request ([[nexus-approval]]): hidden from chat, shown as a bubble over the agent.
  let approvalReq = null;
  if (status === 'done' && !run.gate) {
    const parsed = parseApprovalBlock(content);
    if (parsed) {
      approvalReq = parsed.approval;
      content = parsed.clean || 'I need your approval in the secure terminal before I can continue.';
    }
  }
  run.approvalRequest = approvalReq;

  // The verdict of a quality check is read by server/quality.mjs.
  run.rawContent = content;
  if (run.gate?.role === 'review') content = content.replace(/\[\[nexus-check\]\][\s\S]*?(\[\[\/nexus-check\]\]|$)/g, '').trim() || 'Finished the second look.';

  // Agent-to-agent relays: parse [[nexus-relay]] directives, strip them from the visible
  // answer, reserve budget and queue teammates. Auto-replies are routed back to requesters.
  let relays = [];
  if (status === 'done') {
    const { cleanContent, directives } = extractRelays(content);
    if (cleanContent) content = cleanContent;
    relays = planRelaysForRun(run, project, content, directives);
  }

  // Persist the CLI session id for future token-lean resumes.
  if (run.sessionId && SESSION_RE.test(run.sessionId)) {
    agentState.sessions = agentState.sessions || {};
    agentState.sessions[run.model.provider] = {
      id: run.sessionId,
      updatedAt: new Date().toISOString(),
      ...(run.studioKey ? { studio: run.studioKey } : {}),
      ...(run.gatesKey ? { gates: run.gatesKey } : {}),
    };
  }

  // Approval request: store on the agent state so the UI shows the secure-terminal bubble over them.
  let freshApproval = null;
  if (approvalReq) freshApproval = attachApproval(project, run, approvalReq, 'protocol');
  const pendingApproval = agentState.approval?.status === 'pending' && agentState.approval.runId === run.runId ? agentState.approval : null;

  const now = Date.now();
  const message = {
    id: newId('msg'),
    role: 'assistant',
    content,
    ts: new Date(now).toISOString(),
    status,
    runId: run.runId,
    modelId: run.modelId,
    modelLabel: run.model.label,
    effort: run.effort,
    provider: run.model.provider,
    durationMs: now - run.startedAt,
    usage: run.usage || null,
    steps: run.steps.slice(-90),
    ...(relays.length ? { relays } : {}),
  };

  agentState.status = status === 'error' ? 'error' : 'idle';
  agentState.lastRunStatus = status;
  agentState.lastRunAt = new Date(now).toISOString();
  agentState.lastMessage = pendingApproval
    ? `Needs your approval — ${pendingApproval.title}`
    : status === 'done'
      ? previewText(content, 105) || 'Task complete — ready for the next brief.'
      : status === 'stopped'
        ? 'Stopped — ready when you are.'
        : 'Run hit a snag — open chat for details.';
  const doneT = pendingApproval ? { kind: 'note', text: `Needs your approval — ${pendingApproval.title}`, ts: now } : doneThought(status, content);
  agentState.lastThought = doneT;
  agentState.lastThoughtAt = doneT.ts;

  touchProject(project);
  try {
    saveProject(project);
  } catch (err) {
    console.warn('[nexus] could not save project after run:', err.message);
  }
  appendChat(project, run.agentId, message);

  emit(run.projectId, {
    type: 'run:done',
    agentId: run.agentId,
    runId: run.runId,
    status,
    message,
    agent: agentState,
    projectUpdatedAt: project.updatedAt,
  });
  if (freshApproval) {
    emit(run.projectId, { type: 'approval:requested', agentId: run.agentId, approval: freshApproval, agent: agentState });
  }

  try {
    // A run waiting for the founder's approval is not a finished task yet: no report until the continuation ends.
    if (!pendingApproval && !run.approvalRequest && !holdReport(project, run, message) && recordFinishedRun(project, run, message)) emitPerformance(project);
  } catch (err) {
    console.warn('[nexus] could not record the task report:', err.message);
  }

  // Founder queues and goals get the freed lane first; queued relays take whatever is left.
  setImmediate(() => {
    try {
      runFinished(project, run, message, rawContent);
    } catch (err) {
      console.warn('[nexus] could not start waiting work:', err.message);
    }
    try {
      processRelayQueue();
    } catch (err) {
      console.warn('[nexus] could not dispatch queued relays:', err.message);
    }
  });
}

/* ------------------------------------------------------------------ */
/* Public run API                                                      */
/* ------------------------------------------------------------------ */

export function startAgentRun(project, agentId, { runId = newId('run'), message, kind = 'task', from = null, relay = null, goal = null, gate = null, display = null, label = null, extraInstruction = null, extraUserMessage = null, approvalRef = null }) {
  const agent = agentOf(project, agentId);
  if (!agent) throw new HttpError(404, 'Unknown team member.');
  const agentState = project.agents[agentId];
  if (!agentState) throw new HttpError(404, 'Unknown team member.');
  if (agentState.approval?.status === 'pending' && kind !== 'approval') {
    throw new HttpError(409, `${agent.firstName} is waiting for your approval. Open the secure terminal on their desk bubble or deny the request first.`);
  }
  const text = String(message ?? '').trim();
  if (!text) throw new HttpError(400, 'Write a task for your teammate first.');
  // Goal steps carry the results of a whole round and are bounded by the goal engine.
  if (text.length > 24000 && !goal) throw new HttpError(400, 'That task is too long (24,000 characters max).');

  const key = keyFor(project.id, agentId);
  if (activeRuns.has(key)) {
    throw new HttpError(409, `${agent.firstName} is already working on something. Wait for it to finish or stop the current run.`);
  }
  const max = maxConcurrencyOverride;
  if (activeRuns.size >= max) {
    throw new HttpError(429, `All ${max} desk lanes are busy right now. Let an agent finish, then try again.`);
  }

  const model = getModelById(agentState.modelId) || getModelById(agent.defaultModel);
  if (!model) {
    throw new HttpError(400, `The selected model for ${agent.firstName} is no longer in the CLI catalog. Refresh the catalog and choose a model again.`);
  }
  const effort = model.efforts.includes(agentState.effort) ? agentState.effort : model.defaultEffort;
  const providerDef = PROVIDERS[model.provider];
  if (!findCli(providerDef.cli)) {
    throw new HttpError(
      503,
      `${providerDef.name} (\`${providerDef.cli}\`) is not installed or not on your PATH. Install it, restart Nexus, or pick another model for ${agent.firstName}.`
    );
  }
  const status = providerStatus(providerDef.id);
  if (status && status.installed && !status.authenticated) {
    throw new HttpError(
      400,
      `${providerDef.name} is not signed in. Run \`${providerDef.cli} auth\` (or \`${providerDef.cli} login\`) in a terminal, then try again or switch models.`
    );
  }

  // Reuse the CLI session for this provider (if any) so role/project context is sent only once.
  let existingSession = agentState.sessions?.[model.provider]?.id || null;
  if (existingSession && !SESSION_RE.test(existingSession)) existingSession = null;
  let prompt = existingSession ? text : buildFreshPrompt(project, agent, text);
  // A running session was briefed earlier: tell it once when its video and 3D programs change.
  const studioKey = studioGuideKey(agent);
  if (existingSession && studioKey && agentState.sessions[model.provider].studio !== studioKey) prompt += `\n\n${studioGuide(agent)}`;
  // Older sessions are upgraded once to the current gated pipeline protocol.
  const gatesKey = String(GATE_VERSION);
  if (existingSession && agentState.sessions[model.provider].gates !== gatesKey) prompt += `\n\n${gateProtocolText(agent)}`;
  const improvement = pipDirective(project, agentId);
  if (improvement) prompt += `\n\n# Performance improvement plan\n${improvement}`;
  if (extraInstruction) prompt += `\n\n# Team lead directive\n${extraInstruction}`;

  let relayMeta;
  if (relay) {
    relayMeta = {
      rootTaskId: relay.rootTaskId,
      depth: Number(relay.depth) || 0,
      replyTo: relay.replyTo || null,
      needsReply: Boolean(relay.needsReply),
    };
    if (!relayTrees.has(relayMeta.rootTaskId)) {
      // Defensive fallback (e.g. queue item from an older state): no further relays.
      createRelayTree(project.id, relayMeta.rootTaskId, agentId, 0, 0);
    }
  } else {
    const [budget, maxDepth] =
      kind === 'goal' || gate?.role === 'review'
        ? [0, 0] // the goal engine hands out the work itself
        : kind === 'team'
        ? [RELAY_TEAM_BUDGET, RELAY_TEAM_DEPTH]
        : kind === 'handoff'
          ? [RELAY_HANDOFF_BUDGET, RELAY_HANDOFF_DEPTH]
          : [RELAY_TASK_BUDGET, RELAY_TASK_DEPTH];
    createRelayTree(project.id, runId, agentId, budget, maxDepth);
    relayMeta = { rootTaskId: runId, depth: 0, replyTo: null, needsReply: false };
  }

  const userMessage = {
    id: newId('msg'),
    role: 'user',
    content: display || text,
    ts: new Date().toISOString(),
    kind,
    ...(from ? { from } : {}),
    ...(extraUserMessage && typeof extraUserMessage === 'object' ? extraUserMessage : {}),
  };
  appendChat(project, agentId, userMessage);

  const startedAt = Date.now();
  const thought = initialThought(agentId);
  const run = {
    runId,
    projectId: project.id,
    agentId,
    userMessageId: userMessage.id,
    kind,
    relay: relayMeta,
    modelId: model.id,
    model,
    effort,
    startedAt,
    sessionId: existingSession,
    studioKey,
    gatesKey,
    secretRef: approvalRef || null,
    approvalRequest: null,
    approvalRawSeen: null,
    resumed: Boolean(existingSession),
    prompt,
    child: null,
    readline: null,
    timeoutTimer: null,
    deltaBuffer: '',
    deltaTimer: null,
    text: '',
    steps: [thought],
    thought,
    lastAgentMessage: '',
    finalText: '',
    errorText: '',
    usage: null,
    completedNormally: false,
    stopRequested: false,
    timedOut: null,
    silentMs: 0,
    elapsedMs: 0,
    task: text,
    taskLabel: compact(String(label || display || text).replace(/\s+/g, ' ').trim(), 180),
    fromAgentName: from?.name || null,
    goal,
    gate,
    finished: false,
    pendingTools: new Map(),
    toolsSeen: new Set(),
    stderrTail: '',
    rawStdoutTail: '',
  };

  agentState.status = 'working';
  agentState.lastRunStatus = 'working';
  agentState.lastThought = thought;
  agentState.lastThoughtAt = thought.ts;
  touchProject(project);
  saveProject(project);

  activeRuns.set(key, run);
  emit(project.id, {
    type: 'run:started',
    agentId,
    userMessage,
    run: publicRun(run),
    projectUpdatedAt: project.updatedAt,
  });
  console.log(
    `[nexus] run ${run.runId} started · ${agent.name} · ${model.label} (${effort})${existingSession ? ' · resumed' : ''}${relay ? ` · relay/${kind} d${relayMeta.depth}` : ''}`
  );

  // Spawn after the HTTP response/SSE event has a chance to leave; still starts immediately.
  setImmediate(() => {
    if (!run.finished) launchRun(run, project, agent, prompt);
  });

  return { run: publicRun(run), userMessage };
}

export function stopAgentRun(projectId, agentId) {
  const run = activeRuns.get(keyFor(projectId, agentId));
  if (!run) return false;
  run.stopRequested = true;
  addThought(run, 'think', 'Stopping the run…');
  if (!run.child) {
    // Stopped in the tiny window before the CLI process was spawned.
    try {
      const project = getProject(projectId);
      finalizeRun(run, project, agentOf(project, agentId) || { firstName: 'Agent', name: 'Agent', role: 'Specialist' }, { code: null, signal: null });
    } catch {
      /* project gone */
    }
    return true;
  }
  killProcessTree(run.child);
  // Safety net in case the OS does not deliver a close event promptly.
  setTimeout(() => {
    if (!run.finished) {
      try {
        const project = getProject(projectId);
        finalizeRun(run, project, agentOf(project, agentId) || { firstName: 'Agent', name: 'Agent', role: 'Specialist' }, { code: null, signal: 'SIGTERM' });
      } catch {
        /* project gone */
      }
    }
  }, 4500).unref?.();
  return true;
}

export function stopRunsForProject(projectId) {
  for (const run of [...activeRuns.values()]) {
    if (run.projectId === projectId) stopAgentRun(projectId, run.agentId);
  }
}

export function shutdownAllRuns() {
  for (const run of [...activeRuns.values()]) {
    run.stopRequested = true;
    run.finished = true;
    if (run.timeoutTimer) clearInterval(run.timeoutTimer);
    if (run.deltaTimer) clearTimeout(run.deltaTimer);
    if (run.child) killProcessTree(run.child);
  }
  activeRuns.clear();
  relayQueue.length = 0;
  relayTrees.clear();
}

/** `start` decides between running now and queueing. */
export function startHandoff(project, fromAgentId, toAgentId, start = startAgentRun) {
  const fromAgent = agentOf(project, fromAgentId);
  const toAgent = agentOf(project, toAgentId);
  if (!fromAgent || !toAgent) throw new HttpError(404, 'Unknown team member.');
  if (fromAgentId === toAgentId) throw new HttpError(400, 'Pick a different teammate for the handoff.');
  const msgs = readChats(project, fromAgentId);
  let last = null;
  for (let i = msgs.length - 1; i >= 0; i--) {
    const m = msgs[i];
    if (m.role === 'assistant' && m.status === 'done' && m.content) {
      last = m;
      break;
    }
  }
  if (!last) {
    throw new HttpError(400, `${fromAgent.firstName} doesn't have a completed result to hand off yet.`);
  }
  const MAX = 5200;
  const output = last.content.length > MAX ? `${last.content.slice(0, MAX)}\n…[output clipped for handoff — read the full files or ${fromAgent.firstName}'s chat for the rest]` : last.content;
  const message = `Handoff from ${fromAgent.name} (${fromAgent.role}) → ${toAgent.name} (${toAgent.role}).\n\nHere is ${fromAgent.firstName}'s latest completed output:\n\n---\n${output}\n---\n\nAs ${toAgent.role}, review this handoff and do your part for the project. Build on anything already in the workspace, produce real artifacts, and report what you changed or recommend next.`;
  return start(project, toAgentId, {
    message,
    kind: 'handoff',
    from: { agentId: fromAgentId, name: fromAgent.name, role: fromAgent.role },
  });
}

/**
 * Team task: a lead agent plans the work, does their own part, and relays concrete
 * assignments to teammates automatically (with a larger but still bounded budget).
 */
export function startTeamTask(project, message, leadAgentId = 'pm', start = startAgentRun) {
  const text = String(message ?? '').trim();
  if (!text) throw new HttpError(400, 'Describe the team task first.');
  const leadId = agentOf(project, leadAgentId) ? leadAgentId : 'pm';
  const extraInstruction = `You are leading a TEAM TASK for the whole office. First decide which teammates genuinely add value for this request — your team directory in the brief lists every specialist on this floor, including custom employees hired by the founder. Do your own part now (think, plan, write docs), then use the [[nexus-relay]] protocol to assign concrete, self-contained tasks to the right specialists — for example: business-po for business rules, designer for visual direction and frame-by-frame UI specs, frontend for interfaces and frame players, backend for APIs/data/security, qa for test plans and verification, devops for delivery, whitehat for security review, game-designer for worlds/meshes/animations, composer for music/dialogue/direction, or any custom specialist whose skills fit. Relay only where it adds real value, set needsReply=true only when you need their result back to integrate, and finish with a concise summary of your part. The office budget allows up to ${RELAY_TEAM_BUDGET} relayed agent runs for this team task.`;
  return start(project, leadId, {
    message: text,
    kind: 'team',
    extraInstruction,
    from: null,
  });
}
