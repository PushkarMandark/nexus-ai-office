/** Programs that agents leave running, with real processes and a stand-in Codex CLI. */
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after, before } from 'node:test';

const skip = process.platform === 'win32' && 'needs process environments';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-leftovers-'));
// Leaves a "dev server" behind in a process group of its own, as Claude Code's background commands do.
const STUB = `#!/usr/bin/env node
const fs=require('fs');const a=process.argv.slice(2);const out=o=>console.log(JSON.stringify(o));
if(a[0]==='--version'){console.log('codex 0');process.exit()} if(a[0]==='login'){console.log('Logged in');process.exit()} if(a[0]!=='exec')process.exit(1);
let t='';process.stdin.on('data',d=>t+=d).on('end',()=>{
 const task=t.split('# Your task').pop();
 const stubborn=/STUBBORN/.test(task)?"process.on('SIGTERM',()=>{});":'';
 const c=require('child_process').spawn(process.execPath,['-e',stubborn+'setInterval(()=>{},1000)'],{detached:true,stdio:'ignore'});c.unref();
 fs.writeFileSync('server.pid',String(c.pid));
 if(/HANG/.test(task))return setInterval(()=>{},1000);
 out({type:'thread.started',thread_id:'t'.repeat(12)});out({type:'item.completed',item:{id:'m',type:'agent_message',text:'Done'}});out({type:'turn.completed',usage:{}});
});
`;
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const until = async (ok, what, ms = 20000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 60))) {
    const value = await ok();
    if (value) return value;
  }
  throw new Error(`timed out: ${what}`);
};
let server;
let lib;
let orphan;
const call = async (p, body) => {
  const res = await fetch(`${server.url}/api${p}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  return res.json();
};
const office = async () => {
  const folder = fs.mkdtempSync(path.join(dir, 'office-'));
  const { project } = await call('/projects', { name: 'Office', description: 'x', folder });
  const at = `/projects/${project.id}`;
  await fetch(`${server.url}/api${at}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: '{"cli":"codex"}' });
  const file = path.join(folder, 'server.pid');
  return {
    at,
    start: async (message, agent = 'backend') => {
      fs.rmSync(file, { force: true });
      const { run } = await call(`${at}/agents/${agent}/run`, { message });
      assert.ok(run, 'the run started');
      return until(() => fs.existsSync(file) && Number(fs.readFileSync(file, 'utf8')), 'the dev server');
    },
    quiet: () => until(async () => !(await call(at)).activeRuns.length, 'the run to end'),
  };
};

before(async () => {
  if (skip) return;
  fs.mkdirSync(path.join(dir, 'bin'));
  fs.writeFileSync(path.join(dir, 'bin', 'codex'), STUB, { mode: 0o755 });
  process.env.PATH = `${path.join(dir, 'bin')}${path.delimiter}${process.env.PATH}`;
  process.env.NEXUS_LEFTOVER_MINUTES = '0.05'; // three seconds
  // What a crashed Nexus leaves: an agent marked with the process id of an office that is gone.
  const gone = spawnSync(process.execPath, ['-e', '']).pid;
  orphan = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { detached: true, stdio: 'ignore', env: { ...process.env, NEXUS_RUN_ID: 'run_old', NEXUS_OFFICE_PID: String(gone) } });
  await new Promise((r) => setTimeout(r, 200));
  lib = await import('../server/leftovers.mjs');
  const { startNexusServer } = await import('../server/app.mjs');
  server = await startNexusServer({ storageDir: path.join(dir, 'store'), port: 0 });
});
after(async () => {
  orphan?.kill('SIGKILL');
  await server?.close();
});

test('programs of an earlier Nexus that died are stopped at start', { skip }, async () => {
  await until(() => orphan.exitCode !== null || orphan.signalCode, 'the orphan to stop');
});

test('a dev server survives its run for a while, then stops', { skip }, async () => {
  const o = await office();
  const pid = await o.start('serve');
  await o.quiet();
  assert.ok(alive(pid), 'still there to look at');
  await until(() => !alive(pid), 'the dev server to stop');
});

test('stopping a run stops what it had started, even when that ignores the polite signal', { skip }, async () => {
  const o = await office();
  const pid = await o.start('HANG STUBBORN');
  await call(`${o.at}/agents/backend/stop`, {});
  await until(() => !alive(pid), 'the dev server to stop', 12000);
});

test('a running agent keeps its own programs while those of others are cleared', { skip }, async () => {
  const o = await office();
  const mine = await o.start('HANG');
  const other = await o.start('serve', 'frontend');
  await until(() => !alive(other), 'the finished run to be cleared');
  assert.ok(alive(mine));
  await call(`${o.at}/agents/backend/stop`, {});
  await until(() => !alive(mine), 'the stopped run to be cleared', 12000);
});

test('closing Nexus stops everything', { skip }, async () => {
  const o = await office();
  const busy = await o.start('HANG');
  await server.close();
  server = null;
  assert.ok(!alive(busy));
});

test('which processes belong to a run', { skip }, async () => {
  const rows = [
    // pid, ppid, pgid, run, desktop
    [10, 1, 10, null, true], // the terminal app that Nexus was started from
    [11, 10, 11, null], // Nexus
    [12, 11, 12, 'a'], // agent
    [13, 12, 13, null], // child that hid its environment
    [20, 1, 20, null], // npm, retitled
    [21, 20, 20, 'a'], // its dev server
    [22, 21, 20, null], // next-server, retitled
    [30, 1, 30, 'a', true], // Docker Desktop, opened by the agent
    [31, 30, 31, 'a'],
    [40, 11, 40, 'b'], // another agent
    [50, 1, 50, null], // somebody else's
    [60, 10, 11, 'a'], // marked, but in Nexus's own group
  ];
  const table = new Map(rows.map(([pid, ppid, pgid, run, desktop = false]) => [pid, { pid, ppid, pgid, run, desktop }]));
  const pids = lib.collect(table, (p) => p.run === 'a', (p) => p.run === 'b', 11).map((p) => p.pid);
  assert.deepEqual(pids.sort((a, b) => a - b), [12, 13, 20, 21, 22, 60]);
});

test('CPU times', { skip }, () => {
  assert.equal(lib.cpuSeconds('1:02.50'), 62.5);
  assert.equal(lib.cpuSeconds('01:00:01'), 3601);
  assert.equal(lib.cpuSeconds('1-00:00:01'), 86401);
});
