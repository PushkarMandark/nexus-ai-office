import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { POOL, appraise, forgetPerformance, performanceView, pipDirective, ratingFor, recordFinishedRun, settleMonths, skipReview, submitFeedback } from '../server/performance.mjs';

const YES = { asked: true, correct: true, complete: true };
const NO = { ...YES, correct: false };
let n = 0;
const office = () => ({ id: `p${++n}`, folder: fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-perf-')) });
const finish = (p, agentId, over = {}) =>
  recordFinishedRun(p, { runId: 'r1', agentId, kind: 'task', task: 'Build it', ...over }, { status: over.status || 'done', content: over.content || 'Built', ts: new Date().toISOString(), durationMs: 5 });
const waiting = (p) => performanceView(p).waiting;
const never = () => assert.fail('must not start a rework');
const rate = (p, agentId, quality, now, reworks = 0) => {
  finish(p, agentId);
  const { id } = waiting(p).at(-1);
  for (let i = 0; i < reworks; i++) {
    submitFeedback(p, id, { checks: NO, comment: 'Totals are wrong' }, { startRework: () => 'fix', now });
    finish(p, agentId, { runId: 'fix', kind: 'rework' });
  }
  submitFeedback(p, id, { checks: YES, quality }, { startRework: never, now });
};

test('rating drops with every rework and never below 1', () => {
  assert.equal(ratingFor('outstanding', 0), 5);
  assert.equal(ratingFor('great', 1), 3.75);
  assert.equal(ratingFor('good', 9), 1);
});

test('ten different scores follow the 10/20/40/20/10 curve and use the whole pool', () => {
  const rows = appraise(Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`a${i}`, [5 - i * 0.3]])));
  assert.deepEqual(rows.map((r) => r.band), ['outstanding', 'exceeds', 'exceeds', 'meets', 'meets', 'meets', 'meets', 'below', 'below', 'unsatisfactory']);
  assert.equal(rows.reduce((a, r) => a + r.bonus, 0), POOL);
  assert.equal(rows.at(-1).bonus, 0);
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i - 1].bonus > rows[i].bonus);
});

test('equal scores share band and money; one person or nobody also works', () => {
  const rows = appraise({ a: [4], b: [4], c: [4] });
  assert.ok(rows.every((r) => r.band === 'meets'));
  assert.equal(rows.reduce((a, r) => a + r.bonus, 0), POOL);
  assert.deepEqual(appraise({ a: [5] }).map((r) => [r.band, r.bonus]), [['meets', POOL]]);
  assert.deepEqual(appraise({}), []);
});

test('two people: the better one earns more', () => {
  const [a, b] = appraise({ x: [3.2], y: [4.8] });
  assert.equal(a.agentId, 'y');
  assert.ok(a.bonus > b.bonus);
});

test('only successful work given by the founder is reported', () => {
  const p = office();
  assert.equal(finish(p, 'qa', { status: 'error' }), false);
  assert.equal(finish(p, 'qa', { status: 'stopped' }), false);
  assert.equal(finish(p, 'qa', { kind: 'relay' }), false);
  assert.equal(finish(p, 'qa'), true);
  assert.equal(waiting(p).length, 1);
});

test('no rating until everything is correct; rework keeps the review open', () => {
  const p = office();
  finish(p, 'qa');
  const { id } = waiting(p)[0];
  const opts = { startRework: () => 'r2' };
  assert.throws(() => submitFeedback(p, id, { checks: { asked: true }, quality: 'good' }, opts), /Answer/);
  assert.throws(() => submitFeedback(p, id, { checks: YES }, opts), /how good/);
  assert.throws(() => submitFeedback(p, id, { checks: YES, quality: 'toString' }, opts), /how good/);
  assert.throws(() => submitFeedback(p, id, { checks: NO, comment: '' }, opts), /wrong/);
  assert.throws(() => submitFeedback(p, id, { checks: NO, comment: 'Fix' }, { startRework: () => { throw new Error('busy'); } }), /busy/);
  assert.equal(waiting(p)[0].rounds.length, 0, 'a rework that could not start changes nothing');

  submitFeedback(p, id, { checks: NO, comment: 'Totals are wrong' }, { startRework: (agent, msg) => { assert.equal(agent, 'qa'); assert.match(msg, /Totals are wrong/); return 'r2'; } });
  assert.equal(waiting(p)[0].status, 'rework');
  assert.equal(performanceView(p).current.length, 0);
  assert.throws(() => submitFeedback(p, id, { checks: YES, quality: 'good' }, opts), /reworked/);
  finish(p, 'qa', { runId: 'r2', kind: 'rework', content: 'Fixed' });
  assert.equal(waiting(p).length, 1);
  assert.equal(waiting(p)[0].report, 'Fixed');
  submitFeedback(p, id, { checks: YES, quality: 'great' }, opts);
  assert.equal(performanceView(p).current[0].score, 3.75);
  assert.throws(() => submitFeedback(p, id, { checks: YES, quality: 'good' }, opts), /already/);
});

test('a failed or interrupted rework comes back for feedback with the earlier report', () => {
  const p = office();
  finish(p, 'qa');
  const { id } = waiting(p)[0];
  submitFeedback(p, id, { checks: NO, comment: 'Fix it' }, { startRework: () => 'r2' });
  finish(p, 'qa', { runId: 'r2', kind: 'rework', status: 'error', content: 'crash' });
  assert.deepEqual([waiting(p)[0].status, waiting(p)[0].report, waiting(p)[0].reworkFailed], ['pending', 'Built', true]);
  submitFeedback(p, id, { checks: NO, comment: 'Fix it' }, { startRework: () => 'r3' });
  forgetPerformance(p.id); // the app restarts
  assert.equal(waiting(p)[0].status, 'pending');
});

test('skipped tasks are not rated', () => {
  const p = office();
  finish(p, 'qa');
  skipReview(p, waiting(p)[0].id);
  assert.equal(waiting(p).length, 0);
  assert.equal(performanceView(p).current.length, 0);
});

test('months settle once, in order, only when over, and drive the PIP', () => {
  const p = office();
  const [nov, dec, jan, feb] = [new Date(2026, 10, 20), new Date(2026, 11, 31, 23, 59), new Date(2027, 0, 1, 0, 5), new Date(2027, 1, 2)];
  rate(p, 'qa', 'good', nov, 2); // 2.5
  rate(p, 'frontend', 'outstanding', nov);
  assert.equal(settleMonths(p, nov), false);
  assert.equal(settleMonths(p, dec), true);
  assert.equal(settleMonths(p, dec), false);
  let v = performanceView(p, dec);
  assert.deepEqual(v.appraisals.map((a) => a.month), ['2026-11']);
  assert.equal(v.appraisals[0].rows.reduce((a, r) => a + r.bonus, 0), POOL);
  assert.equal(v.pips.qa.score, 2.5);
  assert.equal(v.pips.frontend, undefined);
  assert.match(pipDirective(p, 'qa'), /Totals are wrong/);
  assert.equal(pipDirective(p, 'frontend'), null);

  rate(p, 'qa', 'good', dec, 1); // 3.25: better, but not yet enough to leave
  settleMonths(p, jan);
  assert.equal(performanceView(p, jan).pips.qa.months, 2);
  rate(p, 'qa', 'great', jan);
  settleMonths(p, feb);
  v = performanceView(p, feb);
  assert.equal(v.pips.qa, undefined);
  assert.deepEqual(v.appraisals.map((a) => [a.month, a.rows.find((r) => r.agentId === 'qa').pipEvent]), [['2027-01', 'passed'], ['2026-12', 'extended'], ['2026-11', 'started']]);
});

test('records survive a restart and a damaged file is kept, not overwritten', () => {
  const p = office();
  rate(p, 'qa', 'great', new Date());
  forgetPerformance(p.id);
  assert.equal(performanceView(p).current[0].score, 4.5);
  const dir = path.join(p.folder, '.nexus');
  fs.writeFileSync(path.join(dir, 'performance.json'), '{oops');
  forgetPerformance(p.id);
  assert.equal(performanceView(p).current.length, 0);
  assert.ok(fs.readdirSync(dir).some((f) => f.includes('.broken-')));
});
