/** The game studio: hiring the team, what each craft is told, marking issues, references and the Frames window's list. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after, before } from 'node:test';
import { GAME_TEMPLATES, ISSUE_TYPES, REFERENCE_JOBS, agentsForIssue, gameTemplate } from '../shared/game-studio.js';
import { JD_TEMPLATES } from '../shared/jd-templates.js';
import { cleanMarks, issueMessage, studioGuide, studioSkills } from '../server/studio.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-studio-'));
// Writes what it was asked into the workspace and answers.
const STUB = `#!/usr/bin/env node
const fs=require('fs');const a=process.argv.slice(2);const out=o=>console.log(JSON.stringify(o));
if(a[0]==='--version'){console.log('codex 0');process.exit()} if(a[0]==='login'){console.log('Logged in');process.exit()} if(a[0]!=='exec')process.exit(1);
let t='';process.stdin.on('data',d=>t+=d).on('end',()=>{fs.appendFileSync('asked.txt',t+'\\n=====\\n');
 out({type:'thread.started',thread_id:'t'.repeat(12)});out({type:'item.completed',item:{id:'m',type:'agent_message',text:'Done'}});out({type:'turn.completed',usage:{}});});
`;
let server;
let folder;
let at;
const call = async (p, body, method) => {
  const res = await fetch(`${server.url}/api${p}`, { method: method || (body ? 'POST' : 'GET'), headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  return { status: res.status, ...(await res.json()) };
};
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

before(async () => {
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'codex'), STUB, { mode: 0o755 });
  process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;
  const { startNexusServer } = await import('../server/app.mjs');
  server = await startNexusServer({ storageDir: path.join(dir, 'storage'), port: 0 });
  folder = path.join(dir, 'game');
  fs.mkdirSync(path.join(folder, 'game/export/Hero'), { recursive: true });
  const { project } = await call('/projects', { name: 'Game', description: 'x', folder });
  at = `/projects/${project.id}`;
  await call(at, { cli: 'codex' }, 'PATCH');
});
after(async () => {
  await server?.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('every game role is complete and is told how its own tools work', () => {
  const people = new Set();
  for (const t of GAME_TEMPLATES) {
    assert.ok(JD_TEMPLATES.includes(t), t.id);
    assert.ok(t.person && t.summary && t.responsibilities.length >= 4 && t.skills.length >= 4 && t.github.length, t.id);
    assert.ok(t.github.every((g) => /^[\w.-]+\/[\w.-]+$/.test(g.repo) && g.why), t.id);
    assert.ok(!people.has(t.person), t.person);
    people.add(t.person);
    const agent = { custom: true, jdTemplateId: t.id };
    const known = studioSkills(agent);
    assert.ok(t.studio.every((s) => known[s]), `${t.id} asks for a tool guide that does not exist: ${t.studio}`);
    assert.match(studioGuide(agent), /GAME TEAM/);
  }
  assert.match(studioGuide({ custom: true, jdTemplateId: 'jd-clip-to-game' }), /study <clip>/);
  assert.match(studioGuide({ id: 'composer' }), /MUSIC AND SOUND/);
  assert.equal(studioGuide({ id: 'backend' }), '');
  assert.equal(studioGuide({ custom: true, role: 'Accountant', skills: ['Tax'] }), '');
});

test('issues and references find the right specialist', () => {
  const team = GAME_TEMPLATES.map((t) => ({ id: t.person, jdTemplateId: t.id }));
  assert.equal(agentsForIssue('rig', team)[0].agent.jdTemplateId, 'jd-rigger');
  assert.equal(agentsForIssue('animation', team)[0].agent.jdTemplateId, 'jd-game-animator');
  assert.equal(agentsForIssue('world', team)[0].agent.jdTemplateId, 'jd-level-designer');
  assert.equal(agentsForIssue('game', team)[0].agent.jdTemplateId, 'jd-clip-to-game');
  const ids = [...ISSUE_TYPES, ...REFERENCE_JOBS].map((x) => x.id);
  assert.equal(new Set(ids).size, ids.length);
  const known = new Set([...JD_TEMPLATES.map((t) => t.id), 'composer', 'designer', 'game-designer']);
  for (const x of [...ISSUE_TYPES, ...REFERENCE_JOBS]) for (const id of x.who) assert.ok(known.has(id), id);
  for (const j of REFERENCE_JOBS) assert.ok(j.who.some(gameTemplate), `${j.id}: nobody can be hired for this`);
  for (const t of ISSUE_TYPES) assert.ok(!issueMessage({ agent: { id: 'qa' }, file: 'a.glb', title: 'A', type: t.id, marks: [], description: 'x' }).includes('undefined'), t.id);
});

test('marks from the browser are reduced to known fields', () => {
  const [m, empty] = cleanMarks([{ part: 'a'.repeat(500), at: [1, '2', 3.14159], time: 'x', evil: 1, spot: [0.5, 0.25] }, null]);
  assert.deepEqual([m.part.length, m.at, m.time, m.spot, 'evil' in m], [80, [1, 2, 3.142], null, [50, 25], false]);
  assert.deepEqual([empty.at, empty.frame], [null, null]);
  assert.equal(cleanMarks('no').length, 0);
});

test('a whole team is hired at once, and an issue reaches the specialist with place and picture', async () => {
  assert.equal((await call(`${at}/employees/team`, { templateIds: ['jd-rigger', 'nonsense'] })).status, 400);
  const team = GAME_TEMPLATES.map((t) => t.id);
  const hired = await call(`${at}/employees/team`, { templateIds: team });
  assert.equal(hired.status, 201);
  assert.equal(hired.agents.length, team.length);
  assert.equal(new Set(hired.project.customAgents.map((a) => `${a.row}:${a.col}`)).size, team.length, 'everybody has a desk of their own');
  assert.equal((await call(`${at}/employees/team`, { templateIds: ['jd-rigger'] })).status, 400);

  const rigger = hired.agents.find((a) => a.jdTemplateId === 'jd-rigger').id;
  const issue = { agentId: rigger, type: 'rig', file: 'game/export/Hero/Hero.glb', description: 'The elbow collapses', marks: [{ part: 'Hero', bone: 'lowerarm_l', at: [0.4, 0, 1.2], clip: 'walk', time: 0.5 }], screenshotDataUrl: PNG };
  assert.equal((await call(`${at}/studio-issue`, issue)).status, 404, 'the file must exist');
  fs.writeFileSync(path.join(folder, issue.file), 'x');
  assert.equal((await call(`${at}/studio-issue`, { ...issue, file: '../../secret.glb' })).status, 404);
  assert.equal((await call(`${at}/studio-issue`, { ...issue, type: 'other' })).status, 400);
  assert.equal((await call(`${at}/studio-issue`, issue)).status, 202);
  const asked = path.join(folder, 'asked.txt');
  for (let i = 0; i < 200 && !fs.existsSync(asked); i++) await new Promise((r) => setTimeout(r, 50));
  const text = fs.readFileSync(asked, 'utf8');
  for (const part of ['The elbow collapses', 'lowerarm_l', 'x 0.4, y 0, z 1.2 m', 'clip "walk"', 'at 0.5 s', 'game/export/Hero/Hero.glb', '.nexus/feedback/fb-', 'GAME TEAM']) assert.ok(text.includes(part), part);
});

test('references are copied into the project, safely named, never overwriting', async () => {
  const add = async (name, body, type = 'application/octet-stream') => {
    const res = await fetch(`${server.url}/api${at}/references?name=${encodeURIComponent(name)}`, { method: 'POST', headers: { 'content-type': type }, body });
    return { status: res.status, ...(await res.json()) };
  };
  assert.equal((await add('clip.mp4', 'one')).file, 'references/clip.mp4');
  assert.equal((await add('clip.mp4', 'two')).file, 'references/clip-2.mp4');
  assert.equal(fs.readFileSync(path.join(folder, 'references/clip.mp4'), 'utf8'), 'one');
  assert.equal((await add('../../../up.png', 'x')).file, 'references/up.png');
  assert.equal((await add('run.sh', 'x')).status, 400);
  assert.equal((await add('a.mp4', 'x', 'text/plain')).status, 415);
  assert.equal((await add('empty.mp4', '')).status, 400);
  assert.ok(!fs.readdirSync(path.join(folder, 'references')).some((f) => f.endsWith('.part')));
});

test('the Frames window lists models, videos and sound, without engine copies and stems', async () => {
  for (const f of ['game/export/Hero/Hero_LOD1.fbx', 'game/export/Hero/Hero_Collision.fbx', 'audio/theme.wav', 'audio/theme_stems/bass.wav', 'src/notify.wav', 'video/cut.mp4']) {
    fs.mkdirSync(path.dirname(path.join(folder, f)), { recursive: true });
    fs.writeFileSync(path.join(folder, f), 'x');
  }
  const { sequences } = await call(`${at}/frames`);
  assert.deepEqual(sequences.filter((s) => s.model).map((s) => s.model.name), ['Hero.glb']);
  assert.deepEqual(sequences.filter((s) => s.video?.audio).map((s) => s.video.name), ['theme.wav']);
  assert.deepEqual(sequences.filter((s) => s.video && !s.video.audio).map((s) => s.video.name).sort(), ['clip-2.mp4', 'clip.mp4', 'cut.mp4']);
});
