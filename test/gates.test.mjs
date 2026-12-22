// Gated pipelines, mesh gate and approval protocol unit tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AGENTS, SHARED_RULES } from '../shared/catalog.js';
import { JD_TEMPLATES } from '../shared/jd-templates.js';
import { AGENT_GATES, FAMILY_GATES, GATE_LOOP, GATE_VERSION, MESH_CHECKS, gateProtocolText, inferGateFamily, parseApprovalBlock, resolveGates } from '../shared/gates.js';
import { buildApprovalContinuation, clearApproval, createApproval, detectRawPrompt, findApproval, putSecret, takeSecret } from '../server/approvals.mjs';
import { checkMeshFile } from '../tools/nexus-mesh-check.mjs';

function buildGlb(json, bin) {
  const jsonBuf = Buffer.from(JSON.stringify(json), 'utf8');
  const padJson = (4 - (jsonBuf.length % 4)) % 4;
  const jsonChunk = Buffer.concat([jsonBuf, Buffer.alloc(padJson, 0x20)]);
  const padBin = (4 - (bin.length % 4)) % 4;
  const binChunk = Buffer.concat([bin, Buffer.alloc(padBin, 0)]);
  const total = 12 + 8 + jsonChunk.length + 8 + binChunk.length;
  const out = Buffer.alloc(total);
  out.write('glTF', 0, 'ascii');
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(total, 8);
  out.writeUInt32LE(jsonChunk.length, 12);
  out.write('JSON', 16, 'ascii');
  jsonChunk.copy(out, 20);
  const o2 = 20 + jsonChunk.length;
  out.writeUInt32LE(binChunk.length, o2);
  out.write('BIN\0', o2 + 4, 'ascii');
  binChunk.copy(out, o2 + 8);
  return out;
}

function makeGlb({ idx = [0, 1, 2], omitNormal = false, omitUv = false, textured = true, scale = 1 } = {}) {
  const pos = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0].map((v) => v * scale));
  const nor = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
  const uv = new Float32Array([0, 0, 1, 0, 0, 1]);
  const idxArr = new Uint16Array(idx);
  const parts = [Buffer.from(pos.buffer), Buffer.from(nor.buffer), Buffer.from(uv.buffer), Buffer.from(idxArr.buffer)];
  const offs = [0, 36, 72, 96];
  const bin = Buffer.concat(parts);
  const attributes = { POSITION: 0 };
  if (!omitNormal) attributes.NORMAL = 1;
  if (!omitUv) attributes.TEXCOORD_0 = 2;
  const json = {
    asset: { version: '2.0' },
    buffers: [{ byteLength: bin.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 36 },
      { buffer: 0, byteOffset: 36, byteLength: 36 },
      { buffer: 0, byteOffset: 72, byteLength: 24 },
      { buffer: 0, byteOffset: offs[3], byteLength: idxArr.byteLength },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [scale, scale, 0] },
      { bufferView: 1, componentType: 5126, count: 3, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count: 3, type: 'VEC2' },
      { bufferView: 3, componentType: 5123, count: idx.length, type: 'SCALAR' },
    ],
    meshes: [{ name: 'tri', primitives: [{ attributes, indices: 3, ...(textured ? { material: 0 } : {}) }] }],
    ...(textured ? { materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }] } : {}),
  };
  return buildGlb(json, bin);
}

test('catalog: 10 built-in specialists + 65 hiring templates, every role has gated pipelines', () => {
  assert.equal(AGENTS.length, 10);
  assert.equal(JD_TEMPLATES.length, 65);
  for (const a of AGENTS) {
    const gates = resolveGates(a);
    assert.ok(gates.length >= 7, `${a.id} has ${gates.length} gates`);
    assert.ok(a.pipeline.length >= 7, `${a.id} pipeline has ${a.pipeline.length} steps`);
    assert.ok(a.pipeline.some((p) => /Gate /.test(p)), `${a.id} pipeline references gates`);
    assert.ok(a.gates.length === gates.length);
  }
  assert.ok(AGENT_GATES['game-designer'].some((g) => /Mesh gate/i.test(g.name)));
  assert.ok(gateProtocolText(AGENTS.find((a) => a.id === 'game-designer')).includes('MESH VALIDATION RULES'));
  assert.ok(gateProtocolText(AGENTS.find((a) => a.id === 'devops')).includes('POST-DEPLOY VERIFICATION GATE'));
  assert.ok(SHARED_RULES.includes(GATE_LOOP.slice(0, 80)));
  assert.ok(SHARED_RULES.includes('nexus-approval'));
  assert.equal(GATE_VERSION, 4);
  assert.ok(MESH_CHECKS.length >= 8);
});

test('JD templates resolve to sensible gate families incl. 3D mesh gate', () => {
  for (const t of JD_TEMPLATES) {
    const gates = resolveGates({ custom: true, role: t.role, skills: t.skills, jdTemplateId: t.id });
    assert.ok(gates.length >= 4, `${t.id} has only ${gates.length} gates`);
  }
  assert.equal(inferGateFamily({ custom: true, role: 'Backend Developer', skills: ['System design'], jdTemplateId: 'jd-backend' }), 'backend');
  assert.equal(inferGateFamily({ custom: true, role: '3D Artist', skills: ['Blender'], jdTemplateId: 'jd-3d-artist' }), 'creative3d');
  assert.equal(inferGateFamily({ custom: true, role: 'Rigger', skills: [], jdTemplateId: 'jd-rigger' }), 'creative3d');
  assert.equal(inferGateFamily({ custom: true, role: 'Game QA', skills: [], jdTemplateId: 'jd-game-qa' }), 'qa');
  assert.equal(inferGateFamily({ custom: true, role: 'Unity Developer', skills: [], jdTemplateId: 'jd-unity-developer' }), 'game');
  const artist = resolveGates({ custom: true, role: '3D Artist', skills: ['Blender'], jdTemplateId: 'jd-3d-artist' });
  assert.ok(artist.some((g) => /mesh gate/i.test(g.name)));
  assert.equal(FAMILY_GATES.creative3d.some((g) => g.id === 'M2'), true);
  assert.ok(artist.some((g) => /360° turntable/i.test(g.check + g.proof)));
});

test('approval block parsing hides the block and sanitises fields', () => {
  const raw =
    'I need the staging DB password before I can run migrations.\n\n[[nexus-approval]]\n{"kind":"password","title":"Staging DB password","prompt":"Enter the password for the staging database","why":"to run migrations"}\n[[/nexus-approval]]';
  const parsed = parseApprovalBlock(raw);
  assert.ok(parsed);
  assert.equal(parsed.clean, 'I need the staging DB password before I can run migrations.');
  assert.equal(parsed.approval.kind, 'password');
  assert.equal(parsed.approval.title, 'Staging DB password');
  assert.equal(parsed.approval.prompt, 'Enter the password for the staging database');
  assert.equal(parseApprovalBlock('No approval needed here.'), null);
  assert.equal(parseApprovalBlock('[[nexus-approval]]not json[[/nexus-approval]]'), null);
  const fallback = parseApprovalBlock('[[nexus-approval]]{"kind":"weird","title":"Deploy?","prompt":"Run deploy?"}[[/nexus-approval]]');
  assert.equal(fallback.approval.kind, 'approval');
});

test('approval vault is single-use and continuation prompts never contain the secret', () => {
  const run = { runId: 'run_test', agentId: 'frontend' };
  const approval = createApproval(run, { kind: 'password', title: 'DB password', prompt: 'Enter password', why: 'migrations' });
  const project = { id: 'p1', agents: { frontend: { approval: null, queue: [] } } };
  project.agents.frontend.approval = approval;
  assert.ok(findApproval(project, approval.id));
  putSecret(approval.id, 's3cr3t-one-time');
  const cont = buildApprovalContinuation(approval, 'approve', true);
  assert.ok(cont.message.includes('NEXUS_APPROVAL_SECRET'));
  assert.ok(!cont.message.includes('s3cr3t-one-time'));
  assert.ok(!cont.display.includes('s3cr3t-one-time'));
  assert.equal(takeSecret(approval.id), 's3cr3t-one-time');
  assert.equal(takeSecret(approval.id), null);
  const denied = buildApprovalContinuation(approval, 'deny', false);
  assert.ok(/DENIED/.test(denied.message));
  clearApproval(project.agents.frontend);
  assert.equal(findApproval(project, approval.id), null);
});

test('raw CLI prompt detection catches password and y/N prompts but ignores normal logs', () => {
  assert.equal(detectRawPrompt('Password:')?.kind, 'password');
  assert.equal(detectRawPrompt('Enter passphrase for key id_ed25519: ')?.kind, 'password');
  assert.equal(detectRawPrompt('Do you want to proceed? [y/N]')?.kind, 'approval');
  assert.equal(detectRawPrompt('Compiling 42 files... done'), null);
  assert.equal(detectRawPrompt('[info] server started on port 3000'), null);
});

test('mesh gate: valid GLB passes; missing normals/UVs, degenerate faces and tiny bounds fail', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-mesh-'));
  try {
    fs.writeFileSync(path.join(dir, 'clean.glb'), makeGlb());
    const clean = checkMeshFile(path.join(dir, 'clean.glb'));
    assert.equal(clean.ok, true, JSON.stringify(clean.problems));
    assert.match(clean.facts, /1 triangles/);

    fs.writeFileSync(path.join(dir, 'broken.glb'), makeGlb({ omitNormal: true, omitUv: true }));
    const broken = checkMeshFile(path.join(dir, 'broken.glb'));
    assert.equal(broken.ok, false);
    assert.ok(broken.problems.some((p) => /NORMAL/.test(p)));
    assert.ok(broken.problems.some((p) => /UVs/.test(p)));

    fs.writeFileSync(path.join(dir, 'degenerate.glb'), makeGlb({ idx: Array(90).fill(0) }));
    const degen = checkMeshFile(path.join(dir, 'degenerate.glb'));
    assert.equal(degen.ok, false);
    assert.ok(degen.problems.some((p) => /Degenerate/i.test(p)));

    fs.writeFileSync(path.join(dir, 'tiny.glb'), makeGlb({ scale: 0.0001 }));
    const tiny = checkMeshFile(path.join(dir, 'tiny.glb'));
    assert.equal(tiny.ok, false);
    assert.ok(tiny.problems.some((p) => /practically empty/i.test(p)));

    // OBJ valid & OBJ missing normals
    fs.writeFileSync(path.join(dir, 'tri.obj'), 'v 0 0 0\nv 1 0 0\nv 0 1 0\nvn 0 0 1\nf 1//1 2//1 3//1\n');
    assert.equal(checkMeshFile(path.join(dir, 'tri.obj')).ok, true);
    fs.writeFileSync(path.join(dir, 'tri-no-normals.obj'), 'v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n');
    assert.equal(checkMeshFile(path.join(dir, 'tri-no-normals.obj')).ok, false);

    // Binary STL with one triangle
    const stl = Buffer.alloc(84 + 50);
    stl.writeUInt32LE(1, 80);
    const vals = [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0];
    vals.forEach((v, i) => stl.writeFloatLE(v, 84 + i * 4));
    fs.writeFileSync(path.join(dir, 'tri.stl'), stl);
    const stlRes = checkMeshFile(path.join(dir, 'tri.stl'));
    assert.equal(stlRes.ok, true, JSON.stringify(stlRes.problems));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
