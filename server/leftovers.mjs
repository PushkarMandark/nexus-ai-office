/**
 * Stops the programs that agents leave running.
 *
 * An agent's CLI starts dev servers, build daemons and emulators in process groups of their own, so they
 * outlive the run, a stopped run and even Nexus itself, at gigabytes each. Every CLI is therefore started
 * with the id of its run in the environment. Children inherit it, which is how they are found again.
 *
 * - Run stopped or timed out: its programs stop at once.
 * - Run finished: they stay for a while, since a dev server is what the founder wants to look at. They stop
 *   after GRACE_MS; while colleagues still work on the project, only once they have also been idle that long.
 * - Nexus closes, or starts after a crash: everything it had started stops.
 *
 * Installed desktop apps (Docker Desktop, a browser) are left alone: they belong to the person, not to a run.
 * Windows cannot show another process's environment, so there only the CLI's own process tree is stopped.
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';

const SUPPORTED = process.platform !== 'win32';
const MINUTES = process.env.NEXUS_LEFTOVER_MINUTES;
const GRACE_MS = MINUTES === 'off' ? Infinity : Number(MINUTES || 30) * 60 * 1000;
const TICK_MS = Math.min(60000, Math.max(250, GRACE_MS / 4));
const IDLE_CPU = 0.02; // share of one core; an unused dev server stays well below this
const DESKTOP_APP = /^(?:\/System)?\/Applications\/[^/]+\.app\/Contents\/MacOS\/|^\/Users\/[^/]+\/Applications\/[^/]+\.app\/Contents\/MacOS\//;

/** @type {Map<string, { projectId: string, agentId: string, endedAt: number, usedAt: number, cpu: number, at: number }>} */
const finished = new Map();
let timer = null;
let ticking = false;
let projectBusy = () => false;
let onStopped = () => {};

/** Environment that marks everything a run starts. */
export const runTags = (runId) => ({ NEXUS_RUN_ID: runId, NEXUS_OFFICE_PID: String(process.pid) });

/** "1-02:03:04", "02:03:04" or "03:04.56" in seconds. */
export function cpuSeconds(time) {
  const [clock, days = '0'] = time.split('-').reverse();
  return clock.split(':').reduce((sum, part) => sum * 60 + Number(part), 0) + Number(days) * 86400;
}

function environOf(pid) {
  try {
    return fs.readFileSync(`/proc/${pid}/environ`, 'utf8').replace(/\0/g, ' ');
  } catch {
    return '';
  }
}

/** All processes. The environment is only searched for our two marks; it is never kept or logged. */
function scan() {
  const mac = process.platform === 'darwin';
  return new Promise((resolve) => {
    execFile('ps', [mac ? '-axwwE' : '-axww', '-o', 'pid=,ppid=,pgid=,time=,command='], { maxBuffer: 128 * 1024 * 1024 }, (err, stdout) => {
      const table = new Map();
      if (err) console.warn('[nexus] could not list processes:', err.code || 'ps failed');
      for (const line of err ? [] : stdout.split('\n')) {
        const m = line.match(/^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/);
        if (!m) continue;
        const env = mac ? m[5] : environOf(m[1]);
        table.set(Number(m[1]), {
          pid: Number(m[1]),
          ppid: Number(m[2]),
          pgid: Number(m[3]),
          cpu: cpuSeconds(m[4]),
          desktop: DESKTOP_APP.test(m[5]),
          run: env.match(/(?:^|\s)NEXUS_RUN_ID=(\S+)/)?.[1] || null,
          office: Number(env.match(/(?:^|\s)NEXUS_OFFICE_PID=(\d+)/)?.[1]) || null,
        });
      }
      resolve(table);
    });
  });
}

/**
 * The marked processes with their descendants and process groups: some programs (Next.js, npm) overwrite their
 * own environment when they set a title. Never includes this process, its ancestors or `keep`.
 */
export function collect(table, match, keep = () => false, self = process.pid) {
  const own = new Set();
  for (let p = table.get(self); p && !own.has(p.pid); p = table.get(p.ppid)) own.add(p.pid);
  const ownGroup = table.get(self)?.pgid;
  const spared = (p) => {
    // Up to Nexus and no further: the terminal or editor that Nexus was started from is a desktop app too.
    for (let q = p, i = 0; q && !own.has(q.pid) && i < 64; q = table.get(q.ppid), i++) if (q.desktop) return true;
    return false;
  };
  const allowed = [...table.values()].filter((p) => p.pid > 1 && !own.has(p.pid) && !keep(p) && !spared(p));
  const found = new Set(allowed.filter(match).map((p) => p.pid));
  const groups = new Set();
  for (let size = -1; size !== found.size; ) {
    size = found.size;
    for (const pid of found) if (table.get(pid).pgid !== ownGroup) groups.add(table.get(pid).pgid);
    for (const p of allowed) if (found.has(p.ppid) || groups.has(p.pgid)) found.add(p.pid);
  }
  return [...found].map((pid) => table.get(pid));
}

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
};
const signal = (pid, name) => {
  try {
    process.kill(pid, name);
  } catch {
    /* already gone */
  }
};

/** Ask first, force later. Looks again before forcing, so that a reused process id is never hit. */
async function stop(match, keep, patienceMs, table) {
  const targets = collect(table || (await scan()), match, keep);
  if (!targets.length) return 0;
  for (const p of targets) signal(p.pid, 'SIGTERM');
  const end = Date.now() + patienceMs;
  while (Date.now() < end && targets.some((p) => alive(p.pid))) await new Promise((r) => setTimeout(r, 100));
  if (targets.some((p) => alive(p.pid))) {
    const asked = new Map(targets.map((p) => [p.pid, p]));
    for (const p of (await scan()).values()) {
      const before = asked.get(p.pid);
      if (before && before.pgid === p.pgid && before.run === p.run && p.cpu >= before.cpu) signal(p.pid, 'SIGKILL');
    }
  }
  return targets.length;
}

const ofRun = (runId) => (p) => p.run === runId;
/** Work of another run that is still going on is never touched. */
const activeElsewhere = (runId) => (p) => p.run !== null && p.run !== runId && p.office === process.pid && !finished.has(p.run);

async function tick() {
  if (ticking) return;
  ticking = true;
  try {
    const table = await scan();
    if (!table.size) return; // ps failed: try again next time
    for (const [runId, run] of finished) {
      const programs = collect(table, ofRun(runId), activeElsewhere(runId));
      if (!programs.length) {
        finished.delete(runId);
        continue;
      }
      const now = Date.now();
      const cpu = programs.reduce((sum, p) => sum + p.cpu, 0);
      if (cpu - run.cpu > ((now - run.at) / 1000) * IDLE_CPU) run.usedAt = now;
      Object.assign(run, { cpu, at: now });
      if (now - run.endedAt < GRACE_MS || (projectBusy(run.projectId) && now - run.usedAt < GRACE_MS)) continue;
      const count = await stop(ofRun(runId), activeElsewhere(runId), 8000, table);
      finished.delete(runId);
      console.log(`[nexus] stopped ${count} program(s) left running by ${runId}`);
      onStopped(run.projectId, { type: 'leftovers:stopped', agentId: run.agentId, count });
    }
  } catch (err) {
    console.warn('[nexus] could not check for leftover programs:', err.message);
  } finally {
    ticking = false;
    if (!finished.size) {
      clearInterval(timer);
      timer = null;
    }
  }
}

/** Called for every run that ends. `now` when it was stopped rather than finished. */
export function runEnded(run, { now = false } = {}) {
  if (!SUPPORTED || !run.child) return;
  if (now) {
    // Its CLI gets the same signal from killProcessTree; this reaches what the CLI had put in the background.
    stop(ofRun(run.runId), activeElsewhere(run.runId), 3000).catch((err) => console.warn('[nexus] could not stop leftovers:', err.message));
    return;
  }
  if (GRACE_MS === Infinity) return;
  const at = Date.now();
  finished.set(run.runId, { projectId: run.projectId, agentId: run.agentId, endedAt: at, usedAt: at, cpu: 0, at });
  if (!timer) {
    timer = setInterval(tick, TICK_MS);
    timer.unref();
  }
}

/** `busy` tells whether anybody still works on a project; `stopped` lets the window say what happened. */
export function startLeftovers({ busy, stopped }) {
  projectBusy = busy;
  onStopped = stopped;
  if (!SUPPORTED) return;
  // A Nexus that crashed or was killed could not clean up: its agents would go on working with nobody listening.
  stop((p) => p.run !== null && p.office !== null && p.office !== process.pid && !alive(p.office), undefined, 5000)
    .then((n) => n && console.log(`[nexus] stopped ${n} program(s) left over from an earlier session`))
    .catch((err) => console.warn('[nexus] could not stop earlier leftovers:', err.message));
}

/** Nexus is closing: stop everything this session started. */
export async function stopAllLeftovers() {
  clearInterval(timer);
  timer = null;
  finished.clear();
  if (SUPPORTED) await stop((p) => p.run !== null && p.office === process.pid, undefined, 2500);
}
