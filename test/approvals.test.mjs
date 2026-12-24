/**
 * Approval flow integration test against a real Nexus server with a stand-in OpenCode CLI:
 * agent asks ([[nexus-approval]]) -> approval stored -> approve with a one-time secret ->
 * continuation run receives NEXUS_APPROVAL_SECRET via env only (never in prompt/files) ->
 * deny continuation runs without any secret env.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after, before } from 'node:test';

const isWin = process.platform === 'win32';
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-appr-'));
const SECRET = 'unit-secret-42';

const STUB = `#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
const args = process.argv.slice(2);
if (args.includes('--version')) { console.log('opencode 9.9.9-stub'); process.exit(0); }
if (args[0] === 'auth') { console.log('ollama-cloud stored'); process.exit(0); }
if (args[0] === 'models') { console.log('ollama-cloud/deepseek-v4.1-flash:1214'); process.exit(0); }
let prompt = '';
process.stdin.on('data', (d) => (prompt += d)).on('end', () => {
  let text = 'Stub reply.';
  if (prompt.includes('ASK-SECRET-PROTOCOL')) {
    text = 'I need the secret.\\n[[nexus-approval]]\\n{"kind":"password","title":"Stub password","prompt":"Enter the unit secret","why":"integration test"}\\n[[/nexus-approval]]';
  } else if (prompt.includes('APPROVED your request')) {
    fs.writeFileSync(path.join(process.cwd(), 'secret-proof.json'), JSON.stringify({
      envMatches: process.env.NEXUS_APPROVAL_SECRET === '${SECRET}',
      promptHasSecret: prompt.includes('${SECRET}'),
      mentionsEnv: prompt.includes('NEXUS_APPROVAL_SECRET'),
    }));
    text = 'Continued with the approved secret.';
  } else if (prompt.includes('DENIED your request')) {
    fs.writeFileSync(path.join(process.cwd(), 'deny-proof.json'), JSON.stringify({ denied: true, envPresent: Boolean(process.env.NEXUS_APPROVAL_SECRET) }));
    text = 'Denied; using a safe alternative.';
  } else if (prompt.includes('ASK-APPROVAL-PROTOCOL')) {
    text = 'Please approve the deploy.\\n[[nexus-approval]]\\n{"kind":"approval","title":"Deploy approval","prompt":"Allow deploy?","why":"integration test"}\\n[[/nexus-approval]]';
  }
  console.log(JSON.stringify({ type: 'text', sessionID: 'ses_stub_approval_01', part: { type: 'text', text } }));
});
`;

let server;
const call = async (p, body, method) => {
  const res = await fetch(`${server.url}/api${p}`, {
    method: method || (body ? 'POST' : 'GET'),
    headers: { 'content-type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* ignore */
  }
  return { status: res.status, body: json };
};
const until = async (check, ms = 15000) => {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    last = await check();
    if (last?.done) return last;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('timed out: ' + JSON.stringify(last));
};

before(async () => {
  const bin = path.join(root, 'bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'stub-opencode.mjs'), STUB);
  if (isWin) {
    fs.writeFileSync(path.join(bin, 'opencode.cmd'), `@echo off\r\nnode "%~dp0stub-opencode.mjs" %*\r\n`);
  } else {
    const sh = path.join(bin, 'opencode');
    fs.writeFileSync(sh, `#!/usr/bin/env sh\nexec node "$(dirname "$0")/stub-opencode.mjs" "$@"\n`, { mode: 0o755 });
  }
  process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;
  process.env.NEXUS_MAX_CONCURRENCY = '4';
  const { startNexusServer } = await import('../server/app.mjs');
  server = await startNexusServer({ storageDir: path.join(root, 'store'), port: 0 });
});

after(async () => {
  await server?.close();
  try {
    fs.rmSync(root, { recursive: true, force: true });
  } catch {
    /* Windows may briefly hold a handle */
  }
});

async function newOffice(name) {
  const folder = fs.mkdtempSync(path.join(root, `${name}-`));
  const { project } = (await call('/projects', { name, description: 'x', folder })).body;
  await call(`/projects/${project.id}`, { cli: 'opencode' }, 'PATCH');
  await call(`/projects/${project.id}`, { agent: { id: 'frontend', modelId: 'opencode:ollama-cloud/deepseek-v4.1-flash:1214', effort: 'low' } }, 'PATCH');
  return { pid: project.id, folder };
}

async function waitApproval(pid) {
  return until(async () => {
    const d = (await call(`/projects/${pid}`)).body;
    const approval = d.project.agents.frontend?.approval || null;
    const msgs = d.chats.frontend || [];
    const last = msgs[msgs.length - 1] || null;
    return { done: Boolean(approval && last?.role === 'assistant' && d.activeRuns.length === 0), approval, last, msgs };
  });
}

async function waitQuiet(pid, afterCount = 0) {
  return until(async () => {
    const d = (await call(`/projects/${pid}`)).body;
    const msgs = d.chats.frontend || [];
    const last = msgs[msgs.length - 1] || null;
    const quiet = d.activeRuns.filter((r) => r.agentId === 'frontend').length === 0 && msgs.length > afterCount && last?.role === 'assistant';
    return { done: quiet, last, msgs, project: d.project };
  });
}

test('approval protocol: bubble data stored, approve sends one-time secret via env only, deny sends no secret', async () => {
  const { pid, folder } = await newOffice('Approval Office');
  const first = await call(`/projects/${pid}/agents/frontend/run`, { message: 'ASK-SECRET-PROTOCOL please' });
  assert.equal(first.status, 202);
  const asked = await waitApproval(pid);
  assert.ok(asked.approval);
  assert.equal(asked.approval.kind, 'password');
  assert.equal(asked.approval.title, 'Stub password');
  assert.ok(!String(asked.last.content).includes('nexus-approval'), 'approval block is stripped from chat');
  assert.ok(asked.msgs.some((m) => m.role === 'user' && m.content.includes('ASK-SECRET-PROTOCOL')));

  // Approval while pending blocks other work for the agent.
  const blocked = await call(`/projects/${pid}/agents/frontend/run`, { message: 'another task' });
  assert.ok(blocked.status === 409 || blocked.status === 202);
  if (blocked.status === 202) {
    // It queued: remove it so it does not run after the continuation.
    const q = blocked.body?.queued?.id;
    if (q) await call(`/projects/${pid}/agents/frontend/queue/${q}`, null, 'DELETE');
  }

  const missingSecret = await call(`/projects/${pid}/approvals/${asked.approval.id}/respond`, { decision: 'approve' });
  assert.equal(missingSecret.status, 400, 'password approval without a secret is rejected');

  const beforeCount = asked.msgs.length;
  const approved = await call(`/projects/${pid}/approvals/${asked.approval.id}/respond`, { decision: 'approve', secret: SECRET });
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  assert.equal(approved.body.ok, true);
  const done = await waitQuiet(pid, beforeCount);
  assert.equal(done.last.status, 'done');
  assert.equal(done.last.content.includes('Continued with the approved secret.'), true);
  assert.equal(done.project.agents.frontend.approval, null);
  const approvalMsg = done.msgs.filter((m) => m.kind === 'approval').slice(-1)[0];
  assert.ok(approvalMsg && /secret provided privately/i.test(approvalMsg.content));
  assert.ok(!JSON.stringify(done.msgs).includes(SECRET), 'secret is not in any chat message');

  const proof = JSON.parse(fs.readFileSync(path.join(folder, 'secret-proof.json'), 'utf8'));
  assert.deepEqual(proof, { envMatches: true, promptHasSecret: false, mentionsEnv: true });
  const files = [path.join(folder, '.nexus', 'project.json'), path.join(folder, '.nexus', 'chats', 'frontend.json')];
  for (const f of files) if (fs.existsSync(f)) assert.ok(!fs.readFileSync(f, 'utf8').includes(SECRET), `${path.basename(f)} must not contain the secret`);

  // Deny path: no password field, no secret env, continuation told to use a safe alternative.
  const second = await call(`/projects/${pid}/agents/frontend/run`, { message: 'ASK-APPROVAL-PROTOCOL now' });
  assert.equal(second.status, 202);
  const asked2 = await waitApproval(pid);
  assert.equal(asked2.approval.kind, 'approval');
  const count2 = asked2.msgs.length;
  const denied = await call(`/projects/${pid}/approvals/${asked2.approval.id}/respond`, { decision: 'deny' });
  assert.equal(denied.status, 200);
  const done2 = await waitQuiet(pid, count2);
  assert.match(done2.last.content, /Denied; using a safe alternative/);
  const denyProof = JSON.parse(fs.readFileSync(path.join(folder, 'deny-proof.json'), 'utf8'));
  assert.deepEqual(denyProof, { denied: true, envPresent: false });
  const denyMsg = done2.msgs.filter((m) => m.kind === 'approval').slice(-1)[0];
  assert.match(denyMsg.content, /Denied: Deploy approval/);
  const again = await call(`/projects/${pid}/approvals/${asked2.approval.id}/respond`, { decision: 'approve' });
  assert.equal(again.status, 404, 'a resolved approval cannot be answered twice');
});
