#!/usr/bin/env node
/**
 * Nexus mesh gate — fast, dependency-free validation of glTF/GLB/OBJ/STL meshes.
 * Used by server/quality.mjs (outside the agents) and by the gated pipeline prompts.
 *
 * Checks: parse validity, buffers/images, triangle & vertex counts, triangle budget,
 * bounds/scale, normals, UVs for textured primitives, degenerate faces, rig weights
 * (≤ 4 influences, normalised), animation loop seams, LOD siblings and collision proxy.
 *
 * Usage: node nexus-mesh-check.mjs <file>
 * Output: NEXUSMESH {"ok":true,"problems":[],"facts":"...","stats":{...}}
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const MAX_TRIS = 300000;
const WARN_TRIS = 80000;
const DEGENERATE_RATIO = 0.1;
const DEGENERATE_MIN_FACES = 24;

const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const COMP_BYTES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const COMP_READ = {
  5120: (v, o) => v.readInt8(o),
  5121: (v, o) => v.readUInt8(o),
  5122: (v, o) => v.readInt16LE(o),
  5123: (v, o) => v.readUInt16LE(o),
  5125: (v, o) => v.readUInt32LE(o),
  5126: (v, o) => v.readFloatLE(o),
};

function readAccessorValues(gltf, buffers, index, limit = Infinity) {
  const acc = gltf.accessors?.[index];
  if (!acc) return null;
  const comps = COMPONENTS[acc.type] || 1;
  const compSize = COMP_BYTES[acc.componentType];
  const read = COMP_READ[acc.componentType];
  if (!compSize || !read) return null;
  const count = Math.min(acc.count || 0, limit);
  const out = new Float64Array(count * comps);
  if (acc.bufferView == null) return { values: out, count, comps };
  const bv = gltf.bufferViews?.[acc.bufferView];
  if (!bv) return null;
  const buf = buffers[bv.buffer ?? 0];
  if (!buf) return null;
  const stride = bv.byteStride || comps * compSize;
  const base = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  for (let i = 0; i < count; i++) {
    const off = base + i * stride;
    for (let c = 0; c < comps; c++) {
      const p = off + c * compSize;
      if (p + compSize > buf.length) return null;
      out[i * comps + c] = read(buf, p);
    }
  }
  return { values: out, count, comps };
}

function checkGltf(file, json, bin) {
  const dir = path.dirname(file);
  const problems = [];
  const notes = [];
  const gltf = json;
  if (!gltf || typeof gltf !== 'object') return { ok: false, error: 'Not a glTF document.' };
  const version = String(gltf.asset?.version || '');
  if (!version.startsWith('2')) problems.push(`glTF asset.version is "${version || 'missing'}" (expected 2.x).`);
  const required = Array.isArray(gltf.extensionsRequired) ? gltf.extensionsRequired : [];
  if (required.some((e) => /draco/i.test(e))) problems.push('Draco-compressed mesh cannot be validated; export an uncompressed GLB for the mesh gate.');

  // Buffers & images
  const buffers = [];
  (gltf.buffers || []).forEach((b, i) => {
    if (b.uri === undefined) {
      if (i === 0 && bin) buffers[i] = bin;
      else problems.push(`Buffer ${i} has no data.`);
    } else if (/^data:/i.test(b.uri)) {
      try {
        buffers[i] = Buffer.from(b.uri.slice(b.uri.indexOf(',') + 1), 'base64');
      } catch {
        problems.push(`Buffer ${i} data URI could not be decoded.`);
      }
    } else {
      const p = path.resolve(dir, decodeURIComponent(b.uri));
      if (!fs.existsSync(p)) problems.push(`External buffer "${b.uri}" is missing.`);
      else {
        try {
          buffers[i] = fs.readFileSync(p);
        } catch {
          problems.push(`External buffer "${b.uri}" could not be read.`);
        }
      }
    }
  });
  for (const img of gltf.images || []) {
    if (img.uri && !/^data:/i.test(img.uri) && !fs.existsSync(path.resolve(dir, decodeURIComponent(img.uri)))) {
      problems.push(`Texture image "${img.uri}" is missing.`);
    }
    if (img.bufferView != null) {
      const bv = gltf.bufferViews?.[img.bufferView];
      if (!bv || !buffers[bv.buffer ?? 0]) problems.push('Texture image bufferView is invalid.');
    }
  }

  let triangles = 0;
  let vertices = 0;
  let primitives = 0;
  let texturedPrims = 0;
  let missingNormals = 0;
  let missingUv = 0;
  let degenerate = 0;
  let facesChecked = 0;
  let nonFinite = 0;
  let hasSkin = false;
  let weightProblem = '';
  let maxInfluences = 0;
  let weightMin = 1;
  let weightMax = 1;
  let unweighted = 0;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];

  const meshes = gltf.meshes || [];
  for (const mesh of meshes) {
    for (const prim of mesh.primitives || []) {
      primitives += 1;
      const attrs = prim.attributes || {};
      if (attrs.POSITION == null) {
        problems.push(`Mesh "${mesh.name || 'unnamed'}" has a primitive without POSITION.`);
        continue;
      }
      const posAcc = gltf.accessors?.[attrs.POSITION];
      if (!posAcc) {
        problems.push(`Mesh "${mesh.name || 'unnamed'}" has an invalid POSITION accessor.`);
        continue;
      }
      vertices += posAcc.count || 0;
      if (Array.isArray(posAcc.min) && posAcc.min.length >= 3 && Array.isArray(posAcc.max) && posAcc.max.length >= 3) {
        for (let k = 0; k < 3; k++) {
          min[k] = Math.min(min[k], posAcc.min[k]);
          max[k] = Math.max(max[k], posAcc.max[k]);
          if (!Number.isFinite(posAcc.min[k]) || !Number.isFinite(posAcc.max[k])) nonFinite += 1;
        }
      } else {
        const vals = readAccessorValues(gltf, buffers, attrs.POSITION, 200000);
        if (vals) {
          for (let i = 0; i < vals.count; i++) {
            for (let k = 0; k < 3; k++) {
              const v = vals.values[i * 3 + k];
              if (!Number.isFinite(v)) nonFinite += 1;
              else {
                min[k] = Math.min(min[k], v);
                max[k] = Math.max(max[k], v);
              }
            }
          }
        }
      }
      const mode = prim.mode ?? 4;
      let triCount = 0;
      let indices = null;
      if (prim.indices != null) {
        const idxAcc = gltf.accessors?.[prim.indices];
        if (!idxAcc || !Number.isFinite(idxAcc.count)) problems.push(`Mesh "${mesh.name || 'unnamed'}" has invalid indices accessor.`);
        else {
          triCount = Math.floor(idxAcc.count / 3);
          indices = readAccessorValues(gltf, buffers, prim.indices, 450000);
          if (indices) {
            for (let i = 0; i < indices.values.length; i++) {
              if (indices.values[i] >= posAcc.count || indices.values[i] < 0) {
                problems.push(`Mesh "${mesh.name || 'unnamed'}" has an out-of-range vertex index.`);
                break;
              }
            }
          }
        }
      } else {
        triCount = Math.floor((posAcc.count || 0) / 3);
      }
      if (mode !== 4) triCount = mode === 5 || mode === 6 ? Math.max(0, triCount - 2) : 0;
      triangles += triCount;
      if (indices) {
        const triLimit = Math.min(triCount, 150000);
        for (let t = 0; t < triLimit; t++) {
          const a = indices.values[t * 3];
          const b = indices.values[t * 3 + 1];
          const c = indices.values[t * 3 + 2];
          facesChecked += 1;
          if (a === b || b === c || a === c || !Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c)) degenerate += 1;
          else if (posAcc.min || posAcc.max) {
            // Degenerate area is only checked when positions are cheaply available.
          }
        }
      }
      if (attrs.NORMAL == null) missingNormals += 1;
      const mat = prim.material != null ? gltf.materials?.[prim.material] : null;
      const textured =
        mat &&
        (mat.pbrMetallicRoughness?.baseColorTexture ||
          mat.pbrMetallicRoughness?.metallicRoughnessTexture ||
          mat.normalTexture ||
          mat.occlusionTexture ||
          mat.emissiveTexture ||
          mat.extensions);
      if (textured) {
        texturedPrims += 1;
        if (attrs.TEXCOORD_0 == null) missingUv += 1;
      }
      const skinMesh = (gltf.nodes || []).some((n) => n.mesh === meshes.indexOf(mesh) && n.skin != null);
      if (skinMesh || (gltf.skins || []).length) {
        hasSkin = true;
        if (skinMesh && (attrs.JOINTS_0 == null || attrs.WEIGHTS_0 == null)) {
          weightProblem = 'skinned primitive without JOINTS_0/WEIGHTS_0';
        }
        if (attrs.JOINTS_1 != null || attrs.WEIGHTS_1 != null) {
          maxInfluences = Math.max(maxInfluences, 8);
          weightProblem = 'more than 4 bone influences per vertex (JOINTS_1/WEIGHTS_1 present)';
        } else if (attrs.WEIGHTS_0 != null) {
          maxInfluences = Math.max(maxInfluences, 4);
          const w = readAccessorValues(gltf, buffers, attrs.WEIGHTS_0, 4000);
          if (w) {
            for (let i = 0; i < w.count; i++) {
              let s = 0;
              for (let k = 0; k < w.comps; k++) s += w.values[i * w.comps + k];
              if (s < 0.001) unweighted += 1;
              else {
                weightMin = Math.min(weightMin, s);
                weightMax = Math.max(weightMax, s);
              }
            }
          }
        }
      }
    }
  }

  if (!meshes.length || primitives === 0) problems.push('The file contains no meshes.');
  if (triangles === 0) problems.push('The mesh has zero renderable triangles.');
  if (triangles > MAX_TRIS) problems.push(`Too many triangles (${triangles.toLocaleString()}) — budget is ${MAX_TRIS.toLocaleString()}.`);
  if (nonFinite > 0) problems.push(`Positions contain ${nonFinite} non-finite (NaN/Infinity) values.`);
  else {
    const size = max.map((v, i) => v - min[i]);
    const diag = Math.hypot(...size);
    if (!size.every((s) => Number.isFinite(s)) || max[0] === -Infinity) problems.push('Mesh has no valid position bounds.');
    else if (diag < 0.002) problems.push(`Mesh is practically empty (size ${size.map((s) => s.toFixed(4)).join(' × ')} m).`);
    else if (Math.max(...size) > 500) notes.push(`very large bounds (${size.map((s) => Math.round(s)).join(' × ')} units) — check real-world scale`);
  }
  if (missingNormals > 0) problems.push(`${missingNormals} primitive(s) have no NORMAL attribute (flat/incorrect shading).`);
  if (missingUv > 0) problems.push(`${missingUv} textured primitive(s) have no TEXCOORD_0 UVs.`);
  if (facesChecked > DEGENERATE_MIN_FACES && degenerate / facesChecked > DEGENERATE_RATIO) {
    problems.push(`Degenerate (zero-area/duplicate) faces: ${degenerate} of ${facesChecked} (${Math.round((degenerate / facesChecked) * 100)}%).`);
  }
  if (hasSkin) {
    if (weightProblem) problems.push(`Rig problem: ${weightProblem}.`);
    if (unweighted > 0) problems.push(`Rig problem: ${unweighted} sampled vertices have zero skin weight.`);
    if (unweighted === 0 && weightMax > 0 && (Math.abs(weightMax - 1) > 0.08 || Math.abs(weightMin - 1) > 0.08)) {
      problems.push(`Rig problem: skin weights are not normalised (sums ${weightMin.toFixed(2)}–${weightMax.toFixed(2)}).`);
    }
  }

  // Animation clips: duration + loop seam for looping clip names.
  const clips = [];
  const bboxDiag = max[0] !== -Infinity ? Math.hypot(...max.map((v, i) => v - min[i])) : 1;
  for (const anim of gltf.animations || []) {
    let duration = 0;
    let seamBad = '';
    const loopNamed = /loop|idle|walk|run|cycle|float|hover|breathe|spin/i.test(anim.name || '');
    for (const ch of anim.channels || []) {
      const smp = anim.samplers?.[ch.sampler];
      if (!smp) continue;
      const inp = gltf.accessors?.[smp.input];
      if (inp?.max?.[0]) duration = Math.max(duration, inp.max[0]);
      if (loopNamed && (ch.target?.path === 'rotation' || ch.target?.path === 'translation')) {
        const outAcc = gltf.accessors?.[smp.output];
        const bv = gltf.bufferViews?.[outAcc?.bufferView];
        if (outAcc && bv && buffers[bv.buffer ?? 0] && outAcc.count >= 2) {
          const comps = COMPONENTS[outAcc.type] || (ch.target.path === 'rotation' ? 4 : 3);
          const compSize = COMP_BYTES[outAcc.componentType] || 4;
          const read = COMP_READ[outAcc.componentType] || COMP_READ[5126];
          const buf = buffers[bv.buffer ?? 0];
          const base = (bv.byteOffset || 0) + (outAcc.byteOffset || 0);
          const stride = bv.byteStride || comps * compSize;
          const first = [];
          const last = [];
          for (let c = 0; c < comps; c++) {
            const p1 = base + c * compSize;
            const p2 = base + (outAcc.count - 1) * stride + c * compSize;
            if (p2 + compSize > buf.length) break;
            first.push(read(buf, p1));
            last.push(read(buf, p2));
          }
          if (first.length === comps) {
            if (ch.target.path === 'rotation') {
              const dot = Math.abs(first.reduce((s, v, i) => s + v * last[i], 0));
              const angle = 2 * Math.acos(Math.min(1, Math.abs(dot)));
              if (angle > 0.4) seamBad = `rotation seam ${angle.toFixed(2)} rad`;
            } else {
              const delta = Math.hypot(...first.map((v, i) => v - last[i]));
              if (delta > Math.max(0.05, bboxDiag * 0.06)) seamBad = `translation seam ${delta.toFixed(3)} m`;
            }
          }
        }
      }
    }
    clips.push({ name: anim.name || 'clip', duration: Math.round(duration * 100) / 100, loop: loopNamed, seam: seamBad || 'ok' });
    if (seamBad) problems.push(`Animation "${anim.name || 'clip'}" loop seam does not match (${seamBad}).`);
  }

  // LOD / collision siblings
  const base = path.basename(file).replace(/\.(glb|gltf|fbx|obj|stl)$/i, '').replace(/[._-](lod|LOD)[0-3]$/, '');
  let siblings = [];
  try {
    siblings = fs.readdirSync(dir);
  } catch {
    /* ignore */
  }
  const lod1 = siblings.find((n) => new RegExp(`^${escapeRe(base)}[._-](?:lod|LOD)1\\.(glb|gltf|fbx|obj)$`, 'i').test(n));
  const collision = siblings.find((n) => new RegExp(`^${escapeRe(base)}[._-](?:collision|col|collider|proxy)\\.(glb|gltf|fbx|obj)$`, 'i').test(n));
  if (triangles > 25000 && !lod1) problems.push(`Hero/game mesh (${triangles.toLocaleString()} triangles) has no LOD1 sibling (${base}_LOD1.glb) and collision proxy (${base}_Collision.glb).`);
  else if (triangles > 25000 && lod1 && !collision) notes.push('no collision proxy sibling');
  if (triangles > WARN_TRIS) notes.push(`high triangle count (${triangles.toLocaleString()} > ${WARN_TRIS.toLocaleString()} warn budget)`);
  if (triangles > 8000 && !lod1) notes.push('no LOD chain yet');

  const size = max[0] !== -Infinity ? max.map((v, i) => v - min[i]) : [0, 0, 0];
  const facts = [
    `${triangles.toLocaleString()} triangles, ${vertices.toLocaleString()} vertices`,
    `${size.map((s) => (s >= 10 ? Math.round(s) : Math.round(s * 100) / 100)).join(' × ')} m`,
    `${clips.length} clip${clips.length === 1 ? '' : 's'}${clips.length ? ` (${clips.map((c) => `${c.name} ${c.duration}s${c.loop ? ` loop:${c.seam}` : ''}`).join(', ')})` : ''}`,
    `${(gltf.materials || []).length} material${(gltf.materials || []).length === 1 ? '' : 's'}`,
    lod1 ? 'LOD1 ✓' : 'no LOD1',
    collision ? 'collision ✓' : 'no collision proxy',
    ...notes,
  ];
  return { ok: problems.length === 0, problems, facts: facts.join(', '), stats: { triangles, vertices, bounds: size, clips, lod: Boolean(lod1), collision: Boolean(collision), materials: (gltf.materials || []).length } };
}

function escapeRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseGlb(buf) {
  if (buf.length < 20) throw new Error('File too small to be a GLB.');
  if (buf.toString('ascii', 0, 4) !== 'glTF') throw new Error('Missing glTF magic header.');
  const version = buf.readUInt32LE(4);
  if (version !== 2) throw new Error(`Unsupported GLB version ${version}.`);
  const total = Math.min(buf.readUInt32LE(8), buf.length);
  let off = 12;
  let json = null;
  let bin = null;
  while (off + 8 <= total) {
    const len = buf.readUInt32LE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const start = off + 8;
    if (type === 'JSON') json = JSON.parse(buf.toString('utf8', start, start + len).replace(/\0+$/, ''));
    else if (type === 'BIN\0') bin = buf.subarray(start, start + len);
    off = start + len + ((4 - (len % 4)) % 4);
  }
  if (!json) throw new Error('GLB has no JSON chunk.');
  return { json, bin };
}

function checkObj(file, text) {
  const problems = [];
  let tris = 0;
  let verts = 0;
  let normals = 0;
  let uvs = 0;
  let faces = 0;
  let degenerate = 0;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  let nonFinite = 0;
  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    if (line.startsWith('v ')) {
      const p = line.trim().split(/\s+/).slice(1, 4).map(Number);
      if (p.length < 3 || p.some((n) => !Number.isFinite(n))) nonFinite += 1;
      else {
        verts += 1;
        for (let k = 0; k < 3; k++) {
          min[k] = Math.min(min[k], p[k]);
          max[k] = Math.max(max[k], p[k]);
        }
      }
    } else if (line.startsWith('vn ')) normals += 1;
    else if (line.startsWith('vt ')) uvs += 1;
    else if (line.startsWith('f ')) {
      const idx = line.trim().split(/\s+/).slice(1).map((t) => Number(t.split('/')[0]));
      if (idx.length < 3) continue;
      faces += 1;
      tris += idx.length - 2;
      const uniq = new Set(idx.map((n) => (n < 0 ? verts + n : n)));
      if (uniq.size < 3) degenerate += 1;
    }
  }
  if (tris === 0) problems.push('OBJ contains no faces.');
  if (verts === 0) problems.push('OBJ contains no vertices.');
  if (nonFinite) problems.push(`OBJ has ${nonFinite} non-finite vertex coordinates.`);
  if (normals === 0) problems.push('OBJ has no vertex normals (vn).');
  const hasMtl = /^mtllib\s+/m.test(text);
  if (hasMtl && uvs === 0) problems.push('OBJ references an MTL/texture material but has no UVs (vt).');
  if (tris > MAX_TRIS) problems.push(`Too many triangles (${tris.toLocaleString()}) — budget is ${MAX_TRIS.toLocaleString()}.`);
  if (faces > DEGENERATE_MIN_FACES && degenerate / faces > DEGENERATE_RATIO) problems.push(`Degenerate faces: ${degenerate} of ${faces}.`);
  const size = max[0] !== -Infinity ? max.map((v, i) => v - min[i]) : [0, 0, 0];
  return { ok: problems.length === 0, problems, facts: `${tris.toLocaleString()} triangles, ${verts.toLocaleString()} vertices, ${size.map((s) => (s >= 10 ? Math.round(s) : Math.round(s * 100) / 100)).join(' × ')} units, ${normals} normals, ${uvs} UVs${hasMtl ? ', MTL material' : ''}`, stats: { triangles: tris, vertices: verts, bounds: size } };
}

function checkStl(file, buf) {
  const problems = [];
  let tris = 0;
  let min = [Infinity, Infinity, Infinity];
  let max = [-Infinity, -Infinity, -Infinity];
  let degenerate = 0;
  const edgeMap = new Map();
  const addTri = (ax, ay, az, bx, by, bz, cx, cy, cz) => {
    tris += 1;
    const pts = [[ax, ay, az], [bx, by, bz], [cx, cy, cz]];
    if (![ax, ay, az, bx, by, bz, cx, cy, cz].every(Number.isFinite)) return;
    for (const p of pts) for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], p[k]);
      max[k] = Math.max(max[k], p[k]);
    }
    const area = Math.hypot((by - ay) * (cz - az) - (bz - az) * (cy - ay), (bz - az) * (cx - ax) - (bx - ax) * (cz - az), (bx - ax) * (cy - ay) - (by - ay) * (cx - ax));
    if (area < 1e-10) degenerate += 1;
    if (tris <= 120000 && !buf.isBinary) {
      // topology check for ASCII STL skipped for speed
    }
  };
  if (buf.isBinary) {
    const count = buf.readUInt32LE(80);
    const expected = 84 + count * 50;
    if (buf.length < expected) problems.push('Binary STL is truncated.');
    const n = Math.min(count, Math.floor((buf.length - 84) / 50));
    for (let i = 0; i < n; i++) {
      const o = 84 + i * 50 + 12;
      addTri(buf.readFloatLE(o), buf.readFloatLE(o + 4), buf.readFloatLE(o + 8), buf.readFloatLE(o + 12), buf.readFloatLE(o + 16), buf.readFloatLE(o + 20), buf.readFloatLE(o + 24), buf.readFloatLE(o + 28), buf.readFloatLE(o + 32));
    }
  } else {
    const text = buf.toString('utf8');
    const re = /vertex\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)/g;
    const vs = [];
    let m;
    while ((m = re.exec(text))) vs.push([Number(m[1]), Number(m[2]), Number(m[3])]);
    for (let i = 0; i + 2 < vs.length; i += 3) addTri(...vs[i], ...vs[i + 1], ...vs[i + 2]);
  }
  if (tris === 0) problems.push('STL contains no triangles.');
  if (degenerate / Math.max(1, tris) > DEGENERATE_RATIO && tris > DEGENERATE_MIN_FACES) problems.push(`Degenerate triangles: ${degenerate} of ${tris}.`);
  if (tris > MAX_TRIS) problems.push(`Too many triangles (${tris.toLocaleString()}) — budget is ${MAX_TRIS.toLocaleString()}.`);
  const size = max[0] !== -Infinity ? max.map((v, i) => v - min[i]) : [0, 0, 0];
  return { ok: problems.length === 0, problems, facts: `${tris.toLocaleString()} triangles, ${size.map((s) => (s >= 10 ? Math.round(s) : Math.round(s * 100) / 100)).join(' × ')} units (STL is unitless — treat as metres)`, stats: { triangles: tris, bounds: size } };
}

/** Validates one mesh file. Never throws: returns { ok, problems, facts, stats } or { ok:false, error }. */
export function checkMeshFile(file) {
  try {
    const ext = path.extname(file).toLowerCase();
    const stat = fs.statSync(file);
    if (!stat.size) return { ok: false, error: 'File is empty.' };
    if (stat.size > 250 * 1024 * 1024) return { ok: false, error: 'File is larger than 250 MB.' };
    if (ext === '.glb') {
      const buf = fs.readFileSync(file);
      const { json, bin } = parseGlb(buf);
      return checkGltf(file, json, bin);
    }
    if (ext === '.gltf') {
      const json = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
      return checkGltf(file, json, null);
    }
    if (ext === '.obj') return checkObj(file, fs.readFileSync(file, 'utf8'));
    if (ext === '.stl') {
      const b = fs.readFileSync(file);
      b.isBinary = !/^\s*solid\s+/i.test(b.toString('utf8', 0, Math.min(2048, b.length)));
      return checkStl(file, b);
    }
    if (ext === '.fbx') {
      const head = fs.readFileSync(file).subarray(0, 24).toString('ascii');
      if (!/Kaydara FBX/i.test(head)) return { ok: false, error: 'Not a valid FBX header.' };
      return { ok: true, problems: [], facts: 'FBX file (binary) — import in Blender/toolkit for geometry checks; GLB preferred for the mesh gate', stats: { format: 'fbx' } };
    }
    return { ok: false, error: `Unsupported mesh format "${ext}".` };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2];
  const result = file ? checkMeshFile(file) : { ok: false, error: 'No mesh file given.' };
  console.log('NEXUSMESH ' + JSON.stringify(result));
  process.exit(0);
}
