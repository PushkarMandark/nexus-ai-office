/**
 * Goal mode: the whole office works as one team until the founder's goal is reached.
 *
 *   lead plans ──► teammates work in parallel ──► lead reviews ──► … ──► a teammate verifies ──► reached
 *        ▲                                            │                        │ not yet
 *        └────────────────────────────────────────────┴────────────────────────┘
 *
 * The lead alone decides who does what, and answers in a small JSON block this module reads. The lead
 * cannot declare victory: somebody else has to check every criterion in the workspace first.
 *
 * Work goes on without the founder, and so does the bill. It therefore pauses and asks when it stops
 * making progress (STALL_ROUNDS), when the lead needs an answer, when the lead's runs keep failing,
 * or after MAX_ROUNDS; "Continue" carries on from the same place.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { checkTask, membersFor, nextStage, projectType, workflowText } from '../shared/project-types.js';
import { HttpError, agentOf, teamOf } from './projects.mjs';
import { measuredFaults } from './quality.mjs';
import { recordFinishedRun } from './performance.mjs';
import { emitPerformance, emitToProject, getActiveRun, startAgentRun, stopAgentRun } from './runs.mjs';

const MAX_ROUNDS = Math.max(1, Number(process.env.NEXUS_GOAL_MAX_ROUNDS || 25));
const STALL_ROUNDS = 4;
const MAX_TASKS_PER_ROUND = 12;
const RETRY_MS = (process.env.NEXUS_GOAL_RETRY_MS || '60000,300000,900000').split(',').map(Number);
const BLOCK_RE = /\[\[nexus-goal\]\]([\s\S]*?)(?:\[\[\/nexus-goal\]\]|$)/g;

const goals = new Map(); // project id → goal or null
const retryTimers = new Map();
const fileOf = (project) => path.join(project.folder, '.nexus', 'goal.json');
const clip = (text, max) => (text.length > max ? `${text.slice(0, max)}\n…[clipped, see the workspace for the rest]` : text);

/* ------------------------------------ storage ------------------------------------ */

export function getGoal(project) {
  if (!goals.has(project.id)) {
    let goal = null;
    try {
      goal = JSON.parse(fs.readFileSync(fileOf(project), 'utf8'));
    } catch {
      /* no goal yet */
    }
    if (goal) {
      // Nothing survives a restart mid-run: hand interrupted work out again.
      goal.leadRunId = null;
      for (const t of goal.tasks) if (t.status === 'running') Object.assign(t, { status: 'queued', runId: null });
    }
    goals.set(project.id, goal);
  }
  return goals.get(project.id);
}

function commit(project, goal) {
  goals.set(project.id, goal);
  const file = fileOf(project);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(goal, null, 2), 'utf8');
  fs.renameSync(`${file}.tmp`, file);
  emitToProject(project.id, { type: 'goal', goal });
}

export function forgetGoal(projectId) {
  clearTimeout(retryTimers.get(projectId));
  retryTimers.delete(projectId);
  goals.delete(projectId);
}

const log = (goal, text) => {
  goal.log.push({ ts: new Date().toISOString(), text });
  if (goal.log.length > 200) goal.log.splice(0, goal.log.length - 200);
};

/* ------------------------------------ prompts ------------------------------------ */

const LEAD_FORMAT = `End your reply with exactly one block in this format (valid JSON):
[[nexus-goal]]
{"status": "continue", "summary": "one or two sentences for the founder",
 "criteria": [{"text": "a checkable result", "met": false}],
 "tasks": [{"to": "teammate-id", "task": "self-contained instruction: what to do, which files, what done looks like"}]}
[[/nexus-goal]]
status is "continue" (give tasks), "reached" (every criterion is met; no tasks) or "blocked" (only the founder can decide something; add "question").`;

const LEAD_RULES = `You lead the whole office on this goal until it is reached. The office is one team:
- Everybody whose skills help gets a task each round. Tasks of one round run at the same time in the same folder, so give people different files; put work that depends on other work in a later round.
- Set 3 to 8 criteria that somebody else can check in the workspace. Keep their wording from round to round. Mark one as met only when you have seen the proof, not because a teammate says so.
- Look at the real files and run the real checks before you judge. If something failed, change the approach instead of repeating it.
- Do not use [[nexus-relay]] and do not ask the founder unless you truly cannot go on.`;

function leadMessage(project, goal) {
  const team = teamOf(project).map((a) => `- ${a.id}: ${a.name}, ${a.role}${a.id === goal.leadId ? ' (you)' : ''}`).join('\n');
  const parts = [`# Team goal\n${goal.text}`, LEAD_RULES, `# Team (use these ids)\n${team}`];
  const kind = projectType(project.type);
  if (kind) parts.push(workflowText(kind, teamOf(project), goal.stage));
  if (goal.stageNote) parts.push(goal.stageNote);
  if (goal.criteria.length) parts.push(`# Criteria so far\n${goal.criteria.map((c) => `- [${c.met ? 'x' : ' '}] ${c.text}`).join('\n')}`);
  const last = goal.tasks.filter((t) => t.round === goal.round);
  if (last.length) {
    parts.push(
      `# Results of round ${goal.round}\n${last
        .map((t) => `## ${agentOf(project, t.to)?.name || t.to}: ${t.status === 'done' ? 'finished' : 'FAILED'}\nTask: ${clip(t.task, 400)}\nResult: ${clip(t.result || '', 2500)}`)
        .join('\n\n')}`
    );
  }
  if (goal.verdict) parts.push(`# An independent check says the goal is not reached yet\n${clip(goal.verdict, 4000)}`);
  if (goal.guidance.length) parts.push(`# From the founder\n${goal.guidance.slice(-8).map((g) => `- ${g}`).join('\n')}`);
  if (goal.badReply) parts.push('Your previous reply had no readable [[nexus-goal]] block. Please include it this time.');
  parts.push(goal.criteria.length ? 'Review where the team stands, then decide the next round.' : 'Look at the workspace, set the criteria, then plan the first round.', LEAD_FORMAT);
  return parts.join('\n\n');
}

const verifyMessage = (goal) => `# Independent check of a team goal
The team says this goal is reached. You did not lead it, and your job is to find out whether that is true.

Goal:
${goal.text}
${goal.guidance.length ? `\nAdded by the founder:\n${goal.guidance.map((g) => `- ${g}`).join('\n')}\n` : ''}
Criteria:
${goal.criteria.map((c) => `- ${c.text}`).join('\n')}

Check each criterion yourself in the workspace: open the files, run the build, the tests or the app. Look at pictures, stills or previews of everything visual; Nexus measures the files itself afterwards. Do not fix anything and do not trust summaries. Also say so if the criteria are met but the goal itself is not.

End your reply with exactly one block (valid JSON):
[[nexus-goal]]
{"status": "reached", "summary": "what you checked", "criteria": [{"text": "same wording as above", "met": true}]}
[[/nexus-goal]]
Use "continue" instead of "reached" if anything is missing, and explain what in the summary.`;

export function parseGoalBlock(text) {
  const blocks = [...String(text).matchAll(BLOCK_RE)];
  if (!blocks.length) return null;
  const raw = blocks.at(-1)[1];
  let data;
  try {
    data = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
  } catch {
    return null;
  }
  if (!['continue', 'reached', 'blocked'].includes(data?.status)) return null;
  const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
  return {
    status: data.status,
    summary: String(data.summary || '').trim().slice(0, 1200),
    question: String(data.question || '').trim().slice(0, 1200),
    stage: String(data.stage || '').trim().slice(0, 40),
    criteria: list(data.criteria)
      .map((c) => ({ text: String(c.text || '').trim().slice(0, 300), met: c.met === true }))
      .filter((c) => c.text)
      .slice(0, 12),
    tasks: list(data.tasks)
      .map((t) => ({ to: String(t.to || '').trim(), task: String(t.task || '').trim().slice(0, 6000) }))
      .filter((t) => t.task)
      .slice(0, MAX_TASKS_PER_ROUND),
  };
}

/* ------------------------------------- engine ------------------------------------- */

function pause(goal, reason) {
  goal.status = 'paused';
  goal.pausedReason = reason;
  log(goal, `Paused: ${reason}`);
}

/** Start whatever can start now. Safe to call at any time; busy agents and lanes are simply tried again later. */
export function pumpGoal(project) {
  const goal = getGoal(project);
  if (!goal || goal.status !== 'active' || retryTimers.has(project.id)) return;
  if (goal.phase === 'measure') return measureGoal(project, goal);
  let changed = false;

  const start = (agentId, message, step, display) => {
    if (getActiveRun(project.id, agentId)) return null; // busy with something else; its finish pumps again
    try {
      return startAgentRun(project, agentId, { message, display, kind: 'goal', goal: { id: goal.id, step } }).run.runId;
    } catch (err) {
      if (err.status === 409 || err.status === 429) return null; // no free lane right now
      throw err;
    }
  };

  try {
    if (goal.phase === 'work') {
      for (const t of goal.tasks.filter((x) => x.status === 'queued')) {
        const agent = agentOf(project, t.to);
        if (!agent) {
          Object.assign(t, { status: 'failed', result: 'This person is not on the team.' });
          changed = true;
          continue;
        }
        const runId = start(t.to, `# Your part of the team goal\nGoal: ${clip(goal.text, 1500)}\n\n${t.task}\n\nTeammates are working in the same folder at the same time, so stay within your part. Do not use [[nexus-relay]]. Check your result, then report briefly what you changed, how you checked it, and what is still open.`, t.id, t.task);
        if (runId) {
          Object.assign(t, { status: 'running', runId });
          if (!goal.contributors.includes(t.to)) goal.contributors.push(t.to);
          changed = true;
        }
      }
      if (!goal.tasks.some((t) => t.status === 'queued' || t.status === 'running')) {
        goal.phase = 'lead';
        changed = true;
      }
    }
    if (goal.phase !== 'work' && !goal.leadRunId) {
      if (!agentOf(project, goal.leadId)) goal.leadId = teamOf(project)[0]?.id;
      if (goal.phase === 'verify') {
        const team = teamOf(project).filter((a) => a.id !== goal.leadId);
        const checker = membersFor([projectType(project.type)?.checker], team)[0] || team.find((a) => a.id === 'qa') || team[0];
        goal.checkerId = checker?.id || goal.leadId;
        goal.leadRunId = start(goal.checkerId, verifyMessage(goal), 'verify', `Check whether this goal is really reached:\n\n${goal.text}`);
      } else {
        goal.leadRunId = start(goal.leadId, leadMessage(project, goal), 'lead', goal.round ? `Review round ${goal.round} of the team goal and decide what is next.` : `Plan the first round for this team goal:\n\n${goal.text}`);
      }
      changed ||= Boolean(goal.leadRunId);
    }
  } catch (err) {
    pause(goal, err.message);
    changed = true;
  }
  if (changed) commit(project, goal);
}

function onLeadReply(project, goal, reply) {
  const metBefore = goal.criteria.filter((c) => c.met).length;
  goal.fails = 0;
  goal.badReply = false;
  goal.verdict = null;
  goal.summary = reply.summary || goal.summary;
  if (reply.criteria.length) goal.criteria = reply.criteria;
  log(goal, goal.summary);
  const kind = projectType(project.type);
  const left = kind?.stages.find((s) => s.id === goal.stage) || null;
  if (kind) {
    // The lead says which stage the round belongs to; the order of the stages is not the lead's to change.
    const { stage, skipped } = nextStage(kind, goal.stage, reply.stage || goal.stage);
    goal.stageNote = skipped ? `You named the stage "${reply.stage}", but "${stage.id}" comes first and has no proof yet. The team is in "${stage.id}".` : null;
    if (stage.id !== goal.stage) log(goal, `Stage: ${stage.name}`);
    goal.stage = stage.id;
  }
  if (reply.status === 'blocked') return pause(goal, reply.question || reply.summary || 'The lead needs a decision from you.');
  const allMet = reply.status === 'reached' && goal.criteria.length > 0 && goal.criteria.every((c) => c.met);
  // Testers look at a stage once the team has left it, and at the stage the team stands in before the goal counts as reached.
  const checks = [];
  if (kind) {
    const order = (s) => kind.stages.indexOf(s);
    const now = kind.stages.find((s) => s.id === goal.stage);
    goal.checked = (goal.checked || []).filter((id) => id !== now.id || order(now) >= order(left)); // repaired stages are checked again
    const due = [...(left && order(now) > order(left) ? [left] : []), ...(allMet ? [now] : [])];
    for (const s of due) {
      const who = goal.checked.includes(s.id) ? [] : membersFor(s.checkers || [], teamOf(project));
      if (!who.length) continue;
      goal.checked.push(s.id);
      checks.push(...who.map((a) => ({ to: a.id, task: checkTask(s, a) })));
      log(goal, `Check of ${s.name}: ${who.map((a) => a.firstName).join(', ')}`);
    }
  }
  if (allMet && !checks.length) {
    goal.phase = 'verify';
    return undefined;
  }
  if (!reply.tasks.length && !checks.length) {
    goal.badReply = true;
    return countFailure(project, goal, 'The lead gave the team nothing to do.');
  }
  goal.stalled = goal.criteria.filter((c) => c.met).length > metBefore ? 0 : goal.stalled + 1;
  goal.round += 1;
  goal.roundsLeft -= 1;
  goal.tasks.push(...[...(allMet ? [] : reply.tasks), ...checks].map((t) => ({ id: `t_${crypto.randomBytes(4).toString('hex')}`, ...t, round: goal.round, status: 'queued', runId: null, result: '' })));
  goal.phase = 'work';
  if (goal.stalled > STALL_ROUNDS) return pause(goal, `No further criterion was met in the last ${STALL_ROUNDS} rounds. Add guidance or continue.`);
  if (goal.roundsLeft < 0) return pause(goal, `The team has worked ${goal.round - 1} rounds. Continue if you want them to go on.`);
  return undefined;
}

/** The lead or the checker failed: try again later (rate limits, a dropped connection), then ask. */
function countFailure(project, goal, why) {
  goal.fails += 1;
  const wait = RETRY_MS[goal.fails - 1];
  if (wait === undefined) {
    goal.fails = 0;
    pause(goal, why);
    return;
  }
  log(goal, `${why} Trying again.`);
  // An unreadable reply can be asked for again at once.
  const timer = setTimeout(() => {
    retryTimers.delete(project.id);
    pumpGoal(project);
  }, goal.badReply ? 0 : wait);
  timer.unref?.();
  retryTimers.set(project.id, timer);
}

/**
 * The checker is content. Before the founder hears "reached", Nexus measures everything the team has made; faults go
 * back to the lead like an unfavourable check. Faults that were reported before and are still there were left on purpose.
 */
const measuring = new Set();
function measureGoal(project, goal) {
  if (measuring.has(goal.id)) return;
  measuring.add(goal.id);
  measuredFaults(project, Date.parse(goal.startedAt))
    .catch(() => [])
    .then((faults) => {
      measuring.delete(goal.id);
      if (getGoal(project) !== goal || goal.phase !== 'measure' || goal.status !== 'active') return;
      const known = new Set(goal.knownFaults || []);
      const plain = (f) => f.replace(/[\d.]+/g, '#');
      const fresh = faults.filter((f) => !known.has(plain(f)));
      if (fresh.length) {
        goal.knownFaults = [...known, ...fresh.map(plain)].slice(-300);
        goal.verdict = `Nexus measured the finished files and found faults. Have each corrected by the right specialist; if one is intended, say why in your summary.\n${fresh.slice(0, 30).map((f) => `- ${f}`).join('\n')}`;
        goal.phase = 'lead';
        log(goal, `Nexus measured the files: ${fresh.length} fault${fresh.length === 1 ? '' : 's'} to correct first.`);
      } else reached(project, goal, { content: goal.checkReport || '' });
      commit(project, goal);
      afterMeasuring();
    });
}
let afterMeasuring = () => {};
export const onGoalMeasured = (fn) => {
  afterMeasuring = fn;
};

function reached(project, goal, message) {
  goal.status = 'reached';
  goal.reachedAt = new Date().toISOString();
  log(goal, 'Goal reached and checked.');
  const lines = goal.criteria.map((c) => `- ✓ ${c.text}`).join('\n');
  const checker = agentOf(project, goal.checkerId)?.firstName || 'A teammate';
  recordFinishedRun(
    project,
    { runId: goal.id, agentId: goal.leadId, kind: 'goal', task: goal.text, team: [...new Set([goal.leadId, ...goal.contributors])] },
    {
      status: 'done',
      ts: goal.reachedAt,
      durationMs: Date.now() - Date.parse(goal.startedAt),
      content: `## Goal reached after ${goal.round} round${goal.round === 1 ? '' : 's'}\n\n${goal.summary}\n\n${lines}\n\n### ${checker}’s check\n\n${message.content}`,
    }
  );
  emitPerformance(project);
}

/** Called for every finished run in the office, also those that have nothing to do with a goal. The caller pumps. */
export function onRunFinished(project, run, message, rawContent) {
  const goal = getGoal(project);
  if (goal && run.goal?.id === goal.id) {
    const task = goal.tasks.find((t) => t.runId === run.runId);
    const done = message.status === 'done';
    if (task) {
      Object.assign(task, { status: done ? 'done' : 'failed', runId: null, result: clip(message.content, 6000) });
      commit(project, goal);
    } else if (goal.leadRunId === run.runId) {
      goal.leadRunId = null;
      if (goal.status === 'active') {
        const reply = done ? parseGoalBlock(rawContent) : null;
        const who = agentOf(project, run.agentId)?.firstName || 'The lead';
        if (message.status === 'stopped') pause(goal, `You stopped ${who}.`);
        else if (!reply) {
          goal.badReply = done;
          countFailure(project, goal, done ? `${who}'s reply could not be read.` : `${who}'s run failed.`);
        } else if (goal.phase === 'verify') {
          goal.fails = 0;
          goal.badReply = false;
          if (reply.status === 'reached' && reply.criteria.every((c) => c.met)) {
            goal.phase = 'measure';
            goal.checkReport = message.content;
          }
          else {
            goal.verdict = message.content;
            const open = new Set(reply.criteria.filter((c) => !c.met).map((c) => c.text));
            for (const c of goal.criteria) if (open.has(c.text)) c.met = false;
            goal.phase = 'lead';
            log(goal, `${who} checked: not reached yet. ${reply.summary}`);
          }
        } else onLeadReply(project, goal, reply);
      }
      commit(project, goal);
    }
  }
}

/* ----------------------------------- founder's controls ----------------------------------- */

export function startGoal(project, { text, leadAgentId }) {
  const current = getGoal(project);
  if (current && (current.status === 'active' || current.status === 'paused')) {
    throw new HttpError(409, 'The team already has a goal. Stop it before you give a new one.');
  }
  const goalText = String(text ?? '').trim();
  if (goalText.length < 8) throw new HttpError(400, 'Describe the goal: what should be true when the team is finished?');
  if (goalText.length > 8000) throw new HttpError(400, 'Keep the goal under 8,000 characters.');
  const kind = projectType(project.type);
  const lead = agentOf(project, leadAgentId) || (kind && membersFor([kind.lead], teamOf(project))[0]) || agentOf(project, 'pm') || teamOf(project)[0];
  if (!lead) throw new HttpError(409, 'There is nobody on the team.');
  forgetGoal(project.id);
  const goal = {
    id: `goal_${crypto.randomBytes(5).toString('hex')}`,
    text: goalText,
    leadId: lead.id,
    checkerId: null,
    // Where the team stands in the stages of this kind of project; null when it has none.
    stage: kind ? kind.stages[0].id : null,
    stageNote: null,
    status: 'active',
    phase: 'lead',
    pausedReason: null,
    startedAt: new Date().toISOString(),
    reachedAt: null,
    round: 0,
    roundsLeft: MAX_ROUNDS,
    stalled: 0,
    fails: 0,
    badReply: false,
    leadRunId: null,
    summary: '',
    verdict: null,
    criteria: [],
    tasks: [],
    guidance: [],
    contributors: [],
    log: [],
  };
  log(goal, 'Goal given to the team.');
  if (kind) log(goal, `Stage: ${kind.stages[0].name}`);
  commit(project, goal);
  pumpGoal(project);
  return getGoal(project);
}

function resume(project, goal, note) {
  if (note) {
    goal.guidance.push(note);
    log(goal, `You: ${note}`);
  }
  Object.assign(goal, { status: 'active', pausedReason: null, stalled: 0, fails: 0, roundsLeft: Math.max(goal.roundsLeft, 0) || MAX_ROUNDS });
}

export function controlGoal(project, { action, note }) {
  const goal = getGoal(project);
  const text = String(note ?? '').trim().slice(0, 4000);
  if (!goal || !['active', 'paused'].includes(goal.status)) throw new HttpError(409, 'There is no goal under way.');
  if (action === 'note') {
    if (!text) throw new HttpError(400, 'Write your guidance first.');
    goal.guidance.push(text);
    log(goal, `You: ${text}`);
  } else if (action === 'pause') {
    if (goal.status === 'active') pause(goal, 'You paused the team. Runs already under way finish.');
  } else if (action === 'resume') {
    resume(project, goal, text);
  } else if (action === 'stop') {
    goal.status = 'stopped';
    log(goal, 'You stopped the goal.');
  } else throw new HttpError(400, 'Unknown action.');
  clearTimeout(retryTimers.get(project.id));
  retryTimers.delete(project.id);
  commit(project, goal);
  if (action === 'stop') {
    for (const a of teamOf(project)) if (getActiveRun(project.id, a.id)?.goal?.id === goal.id) stopAgentRun(project.id, a.id);
  }
  pumpGoal(project);
  return getGoal(project);
}

/** Feedback on a reached goal said "not correct": the same goal goes on, with that feedback. Returns its id. */
export function reopenGoal(project, goalId, comment) {
  const goal = getGoal(project);
  if (goal?.id !== goalId) throw new HttpError(409, 'The team has moved on to another goal, so this one can’t be sent back.');
  if (goal.status === 'reached') {
    goal.phase = 'lead';
    for (const c of goal.criteria) c.met = false;
  }
  resume(project, goal, comment);
  commit(project, goal);
  setImmediate(() => pumpGoal(project));
  return goal.id;
}
