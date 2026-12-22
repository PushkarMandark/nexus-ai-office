/**
 * Performance reviews: task report → founder feedback → rating → monthly appraisal → bonus and PIP.
 *
 * - Every task the founder gave that finishes successfully becomes a report waiting for feedback.
 *   Work that agents relay to each other is not reported separately: it is part of the lead's result.
 * - A team goal is one report: its rating counts for everybody who worked on it.
 * - Feedback is a set of yes/no checks. If any is "no" the task goes back for rework and stays open.
 *   Only when every check is "yes" is a rating worked out: the quality the founder picked, minus
 *   REWORK_COST for every time it had to be sent back.
 * - When a calendar month is over, everybody rated in it is ranked on a bell curve and shares the pool.
 *   Months missed while the app was closed are settled on the next start.
 *
 * The money is play money. Nothing here pays anybody or lets anybody go.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { HttpError, agentOf, teamOf } from './projects.mjs';

export const POOL = 1_000_000;
export const CHECKS = [
  { id: 'asked', label: 'It did what I asked' },
  { id: 'correct', label: 'The result is correct' },
  { id: 'complete', label: 'Nothing is missing' },
];
export const QUALITY = { good: 4, great: 4.5, outstanding: 5 };
const REWORK_COST = 0.75;
const MIN_RATING = 1;
/** Below this monthly average somebody goes on a PIP; they leave it at PIP_EXIT or better. */
export const PIP_BELOW = 3;
export const PIP_EXIT = 3.5;
/** Bell curve: share of the ranked team in each band, best first, and what the band earns. */
export const BANDS = [
  { id: 'outstanding', label: 'Outstanding', upTo: 0.1, multiplier: 2 },
  { id: 'exceeds', label: 'Exceeds', upTo: 0.3, multiplier: 1.5 },
  { id: 'meets', label: 'Meets', upTo: 0.7, multiplier: 1 },
  { id: 'below', label: 'Below', upTo: 0.9, multiplier: 0.5 },
  { id: 'unsatisfactory', label: 'Unsatisfactory', upTo: 1, multiplier: 0 },
];
const REVIEWED_KINDS = new Set(['task', 'team', 'handoff', 'visual', 'rework', 'goal']);

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
/** Calendar month in the founder's own time zone. */
export const monthOf = (date) => {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

/* ---------------------------------- pure rules ---------------------------------- */

export function ratingFor(quality, reworks) {
  return Math.max(MIN_RATING, round2(QUALITY[quality] - REWORK_COST * reworks));
}

/**
 * Rank people by average rating, place them on the curve and split the pool.
 * Equal scores always share a band (their average place decides it), so nobody is pushed to the
 * bottom of the curve for doing exactly as well as everybody else.
 */
export function appraise(ratingsByAgent, pool = POOL) {
  const rows = Object.entries(ratingsByAgent)
    .filter(([, ratings]) => ratings.length)
    .map(([agentId, ratings]) => ({
      agentId,
      tasks: ratings.length,
      score: round2(ratings.reduce((a, b) => a + b, 0) / ratings.length),
    }))
    .sort((a, b) => b.score - a.score || b.tasks - a.tasks || a.agentId.localeCompare(b.agentId));

  for (let i = 0; i < rows.length; ) {
    let j = i;
    while (j < rows.length && rows[j].score === rows[i].score) j += 1;
    const place = (i + j) / 2 / rows.length;
    const band = BANDS.find((b) => place <= b.upTo + 1e-9);
    for (; i < j; i++) rows[i].band = band.id;
  }

  // Whole dollars that add up to the pool exactly: the largest remainders get the leftover dollars.
  const weights = rows.map((r) => r.score * BANDS.find((b) => b.id === r.band).multiplier);
  const total = weights.reduce((a, b) => a + b, 0);
  const exact = weights.map((w) => (total ? (pool * w) / total : 0));
  rows.forEach((r, i) => (r.bonus = Math.floor(exact[i])));
  let left = total ? pool - rows.reduce((a, r) => a + r.bonus, 0) : 0;
  const order = rows.map((_, i) => i).sort((a, b) => (exact[b] % 1) - (exact[a] % 1));
  for (let k = 0; left > 0; k++, left--) rows[order[k % order.length]].bonus += 1;
  return rows;
}

/* ------------------------------------ storage ------------------------------------ */

const cache = new Map();
const fileOf = (project) => path.join(project.folder, '.nexus', 'performance.json');

function load(project) {
  let data = cache.get(project.id);
  if (data) return data;
  const file = fileOf(project);
  let raw = {};
  if (fs.existsSync(file)) {
    try {
      raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (err) {
      // Never let one bad byte silently wipe everybody's history: keep the file aside.
      fs.renameSync(file, `${file}.broken-${Date.now()}`);
      console.warn('[nexus] performance.json was unreadable and has been set aside:', err.message);
    }
  }
  data = {
    version: 1,
    reviews: Array.isArray(raw.reviews) ? raw.reviews : [],
    appraisals: Array.isArray(raw.appraisals) ? raw.appraisals : [],
    pips: raw.pips && typeof raw.pips === 'object' ? raw.pips : {},
  };
  // First read since the app started: a rework that was under way then is not running any more,
  // unless it was still waiting in the agent's queue.
  const queued = (r) => project.agents?.[r.agentId]?.queue?.some((q) => q.params.runId === r.reworkRunId);
  for (const r of data.reviews) {
    if (r.status === 'rework' && r.kind !== 'goal' && !queued(r)) Object.assign(r, { status: 'pending', reworkRunId: null, reworkFailed: true });
  }
  cache.set(project.id, data);
  return data;
}

function save(project, data) {
  const file = fileOf(project);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

/** Called when a project is removed, so that re-adding its folder reads the file again. */
export const forgetPerformance = (projectId) => cache.delete(projectId);

/* ------------------------------------- flow -------------------------------------- */

/** A run ended. Returns true when that changed the performance record. */
export function recordFinishedRun(project, run, message) {
  const data = load(project);
  const rework = data.reviews.find((r) => r.status === 'rework' && r.reworkRunId === run.runId);
  const done = message.status === 'done';
  if (rework) {
    rework.status = 'pending';
    rework.reworkRunId = null;
    rework.finishedAt = message.ts;
    // A rework that failed or was stopped leaves the last good report in place, with a note.
    rework.reworkFailed = !done;
    if (done) {
      rework.report = message.content.slice(0, 20000);
      // A goal's duration already runs from its start.
      rework.durationMs = (rework.kind === 'goal' ? 0 : rework.durationMs) + (message.durationMs || 0);
      if (run.team) rework.team = run.team;
    }
  } else {
    // Single steps of a goal are not reported; the goal is, once it is reached.
    if (!done || run.goal || !REVIEWED_KINDS.has(run.kind)) return false;
    const agent = agentOf(project, run.agentId);
    data.reviews.push({
      id: `rev_${crypto.randomBytes(5).toString('hex')}`,
      agentId: run.agentId,
      name: agent?.name || run.agentId,
      kind: run.kind,
      ...(run.kind === 'goal' ? { goalId: run.runId, team: run.team } : {}),
      task: String(run.task || '').slice(0, 4000),
      report: message.content.slice(0, 20000),
      finishedAt: message.ts,
      durationMs: message.durationMs || 0,
      status: 'pending',
      rounds: [],
    });
  }
  save(project, data);
  return true;
}

function openReview(data, reviewId) {
  const review = data.reviews.find((r) => r.id === reviewId);
  if (!review) throw new HttpError(404, 'That task report no longer exists.');
  if (review.status !== 'pending') {
    throw new HttpError(409, review.status === 'rework' ? 'This task is being reworked. Wait for the new report.' : 'You have already given feedback on this task.');
  }
  return review;
}

/**
 * The founder's verdict. `startRework(agentId, message, review, comment)` starts the correction run and returns its run id; it
 * runs first, so a busy agent or a missing CLI leaves the review untouched.
 */
export function submitFeedback(project, reviewId, body, { startRework, now = new Date() }) {
  const data = load(project);
  const review = openReview(data, reviewId);
  const comment = String(body?.comment ?? '').trim().slice(0, 4000);
  const checks = {};
  for (const c of CHECKS) {
    if (typeof body?.checks?.[c.id] !== 'boolean') throw new HttpError(400, `Answer “${c.label}” first.`);
    checks[c.id] = body.checks[c.id];
  }
  const missed = CHECKS.filter((c) => !checks[c.id]);
  const ts = now.toISOString();

  if (missed.length === 0) {
    if (!Object.hasOwn(QUALITY, body.quality)) throw new HttpError(400, 'Choose how good the work was.');
    review.rounds.push({ ts, checks, comment });
    const reworks = review.rounds.length - 1;
    Object.assign(review, { status: 'rated', quality: body.quality, reworks, rating: ratingFor(body.quality, reworks), ratedAt: ts });
  } else {
    if (comment.length < 3) throw new HttpError(400, 'Say what is wrong so it can be fixed.');
    if (review.kind !== 'goal' && !agentOf(project, review.agentId)) throw new HttpError(409, `${review.name} no longer works here, so this can’t be sent back.`);
    const message = [
      'The founder reviewed your last result and is sending it back for corrections.',
      `Original task:\n${review.task}`,
      `Not satisfied:\n${missed.map((c) => `- ${c.label}: no`).join('\n')}`,
      `Founder's feedback:\n${comment}`,
      'Fix exactly these points in the workspace, check the result, and reply with what you changed.',
    ].join('\n\n');
    review.reworkRunId = startRework(review.agentId, message, review, comment);
    review.rounds.push({ ts, checks, comment });
    review.status = 'rework';
    review.reworkFailed = false;
  }
  save(project, data);
  return review;
}

/** Not worth rating (a question, a test, a cancelled idea). */
export function skipReview(project, reviewId) {
  const data = load(project);
  openReview(data, reviewId).status = 'skipped';
  save(project, data);
}

function ratingsIn(data, month) {
  const by = {};
  for (const r of data.reviews) {
    if (r.status === 'rated' && monthOf(r.ratedAt) === month) {
      for (const id of r.team || [r.agentId]) (by[id] ||= []).push(r.rating);
    }
  }
  return by;
}

const nameOf = (project, data, agentId) =>
  agentOf(project, agentId)?.name || data.reviews.findLast((r) => r.agentId === agentId)?.name || agentId;

/** Settle every finished month that has ratings. Returns true when something was settled. */
export function settleMonths(project, now = new Date()) {
  const data = load(project);
  const current = monthOf(now);
  const settled = new Set(data.appraisals.map((a) => a.month));
  const due = [...new Set(data.reviews.filter((r) => r.status === 'rated').map((r) => monthOf(r.ratedAt)))]
    .filter((m) => m < current && !settled.has(m))
    .sort();
  for (const month of due) {
    const rows = appraise(ratingsIn(data, month)).map((row) => {
      const pip = data.pips[row.agentId];
      let pipEvent = null;
      if (pip) {
        if (row.score >= PIP_EXIT) {
          delete data.pips[row.agentId];
          pipEvent = 'passed';
        } else {
          pip.months += 1;
          pip.score = row.score;
          pipEvent = 'extended';
        }
      } else if (row.score < PIP_BELOW) {
        data.pips[row.agentId] = { since: month, months: 1, score: row.score, goal: PIP_EXIT };
        pipEvent = 'started';
      }
      return { ...row, name: nameOf(project, data, row.agentId), pipEvent };
    });
    data.appraisals.push({ month, settledAt: now.toISOString(), pool: POOL, rows });
  }
  if (due.length) save(project, data);
  return due.length > 0;
}

/** Extra guidance for somebody on a PIP: the founder's own recent corrections. */
export function pipDirective(project, agentId) {
  const data = load(project);
  const pip = data.pips[agentId];
  if (!pip) return null;
  const notes = data.reviews
    .filter((r) => (r.team || [r.agentId]).includes(agentId))
    .flatMap((r) => r.rounds.filter((x) => x.comment && Object.values(x.checks).includes(false)))
    .sort((a, b) => a.ts.localeCompare(b.ts))
    .slice(-5)
    .map((x) => `- ${x.comment.replace(/\s+/g, ' ').slice(0, 300)}`);
  return [
    `You are on a performance improvement plan: last month's average rating was ${pip.score} of 5 and the goal is ${pip.goal}.`,
    notes.length ? `The founder recently had to correct these points. Do not repeat them:\n${notes.join('\n')}` : '',
    'Before you reply, re-read the task, verify the result yourself, and say plainly what you could not verify.',
  ].filter(Boolean).join('\n');
}

/** Everything the console shows. The running month is a projection until it is settled. */
export function performanceView(project, now = new Date()) {
  const data = load(project);
  const month = monthOf(now);
  const active = new Set(teamOf(project).map((a) => a.id));
  return {
    month,
    pool: POOL,
    checks: CHECKS,
    bands: BANDS.map(({ id, label }) => ({ id, label })),
    quality: QUALITY,
    reworkCost: REWORK_COST,
    pipBelow: PIP_BELOW,
    pipExit: PIP_EXIT,
    current: appraise(ratingsIn(data, month)).map((r) => ({ ...r, name: nameOf(project, data, r.agentId) })),
    waiting: data.reviews.filter((r) => r.status === 'pending' || r.status === 'rework'),
    appraisals: [...data.appraisals].reverse(),
    pips: Object.fromEntries(Object.entries(data.pips).filter(([id]) => active.has(id))),
  };
}
