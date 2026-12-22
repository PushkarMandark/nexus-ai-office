/**
 * Every agent's own list of tasks still to do.
 *
 * The founder can keep handing out work while somebody is busy or all desk lanes are taken: it is
 * queued and starts by itself. The list lives in the agent's state in project.json, so it survives
 * a restart. After a task that failed or was stopped it waits for the founder, because the next task
 * often builds on the last one, and one rate limit should not burn through the whole list.
 */
import crypto from 'node:crypto';
import { HttpError, agentOf, saveProject, teamOf } from './projects.mjs';
import { gateActive, gateStepLost } from './quality.mjs';
import { recordFinishedRun } from './performance.mjs';
import { emitPerformance, emitToProject, getActiveRun, startAgentRun } from './runs.mjs';

const MAX_QUEUE = 20;
const isBusy = (err) => err.status === 409 || err.status === 429;

function stateOf(project, agentId) {
  const state = agentOf(project, agentId) && project.agents[agentId];
  if (!state) throw new HttpError(404, 'Unknown team member.');
  return state;
}

function commit(project, agentId) {
  const { queue = [], queueHeld = null } = project.agents[agentId];
  saveProject(project);
  emitToProject(project.id, { type: 'queue', agentId, queue, queueHeld });
}

/**
 * Start a run now, or put it in the agent's queue. `first` is for corrections of the last result,
 * which must not wait behind new work. Answers like startAgentRun, or with { queued, agentId }.
 */
export function runOrQueue(project, agentId, params, { first = false } = {}) {
  const state = stateOf(project, agentId);
  // New work also waits while the last result is still being checked: a correction builds on it.
  const waiting = (state.queue?.length && !state.queueHeld) || gateActive(state);
  if (!getActiveRun(project.id, agentId) && (first || !waiting)) {
    try {
      const started = startAgentRun(project, agentId, params);
      if (state.queueHeld && !params.gate) {
        state.queueHeld = null;
        commit(project, agentId);
      }
      return started;
    } catch (err) {
      if (!isBusy(err)) throw err;
    }
  }
  const text = String(params.message ?? '').trim();
  if (!text) throw new HttpError(400, 'Write a task for your teammate first.');
  if (text.length > 24000) throw new HttpError(400, 'That task is too long (24,000 characters max).');
  const queue = (state.queue ||= []);
  if (queue.length >= MAX_QUEUE) throw new HttpError(409, `${agentOf(project, agentId).firstName} already has ${MAX_QUEUE} tasks waiting.`);
  const item = { id: `q_${crypto.randomBytes(5).toString('hex')}`, ts: new Date().toISOString(), params: { ...params, message: text } };
  if (first) queue.unshift(item);
  else queue.push(item);
  commit(project, agentId);
  return { queued: item, agentId };
}

/** Start whatever can start now, the longest-waiting task first. */
export function pumpQueues(projects) {
  const next = projects
    .flatMap((project) => teamOf(project).map((agent) => ({ project, agentId: agent.id, state: project.agents[agent.id] })))
    .filter(({ project, agentId, state }) => {
      const head = state?.queue?.[0];
      const pendingApproval = state?.approval?.status === 'pending';
      // Steps of a quality check and approval continuations go ahead; everything else waits for the
      // founder, an approval answer or the end of a check.
      return (
        head &&
        (head.params.gate || head.params.kind === 'approval' || (!state.queueHeld && !gateActive(state) && !pendingApproval)) &&
        !getActiveRun(project.id, agentId)
      );
    })
    .sort((a, b) => a.state.queue[0].ts.localeCompare(b.state.queue[0].ts));
  for (const { project, agentId, state } of next) {
    const item = state.queue.shift();
    try {
      startAgentRun(project, agentId, item.params);
    } catch (err) {
      if (item.params.gate && !isBusy(err)) {
        gateStepLost(project, item.params, err.message);
        commit(project, agentId);
        continue;
      }
      state.queue.unshift(item);
      if (isBusy(err)) continue;
      state.queueHeld = err.message;
    }
    commit(project, agentId);
  }
}

export function holdQueueAfter(project, run, message) {
  const state = project.agents[run.agentId];
  if (!state) return;
  if (state.approval?.status === 'pending' && run.kind !== 'approval' && state.queue?.length) {
    state.queueHeld = 'Waiting for your approval.';
    commit(project, run.agentId);
    return;
  }
  if (run.goal || run.gate?.role === 'review' || message.status === 'done' || !state.queue?.length) return;
  if (run.kind === 'approval') return;
  state.queueHeld = message.status === 'stopped' ? 'You stopped the last task.' : 'The last task failed.';
  commit(project, run.agentId);
}

export function resumeQueue(project, agentId) {
  stateOf(project, agentId).queueHeld = null;
  commit(project, agentId);
}

/** A correction that will not happen gives its report back to the founder. */
function dropped(project, agentId, item) {
  if (item.params.gate) gateStepLost(project, item.params, 'The next step of the check was removed.');
  if (item.params.kind !== 'rework') return;
  const message = { status: 'stopped', ts: new Date().toISOString(), content: '' };
  if (recordFinishedRun(project, { runId: item.params.runId, agentId, kind: 'rework' }, message)) emitPerformance(project);
}

export function removeQueued(project, agentId, itemId) {
  const state = stateOf(project, agentId);
  const index = (state.queue || []).findIndex((q) => q.id === itemId);
  if (index < 0) throw new HttpError(404, 'That task has already started or was removed.');
  const [item] = state.queue.splice(index, 1);
  if (!state.queue.length) state.queueHeld = null;
  commit(project, agentId);
  dropped(project, agentId, item);
}

/** Somebody left: what they still had to do goes with them. */
export function dropQueue(project, agentId, queue) {
  for (const item of queue) dropped(project, agentId, item);
}
