/**
 * Draws furniture in a handful of draw calls instead of thousands.
 *
 * The office is modelled from many small primitives, which reads well in code but cost one draw
 * call each (plus one per shadow pass). This wrapper lets the children mount as usual, then bakes
 * every opaque standard-material mesh into merged meshes — plain colours become vertex colours — and
 * hides the originals. Originals stay in the tree so that clicks still land on them.
 *
 * Only wrap things that never move and never change colour. Pass a new `revision` to bake again.
 */
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

function batchKey(mesh: THREE.Mesh): string | null {
  const m = mesh.material as THREE.MeshStandardMaterial;
  if (Array.isArray(mesh.material) || !m.isMeshStandardMaterial || m.transparent) return null;
  if (m.normalMap || m.roughnessMap || m.emissiveMap) return null;
  const glow = m.emissiveIntensity > 0 && m.emissive.getHex() ? `${m.emissive.getHexString()}@${m.emissiveIntensity}` : '-';
  return [
    m.map ? m.map.uuid : 'plain',
    m.bumpMap ? m.bumpMap.uuid : '-',
    m.roughness.toFixed(1),
    m.metalness.toFixed(1),
    m.side,
    m.flatShading,
    m.toneMapped,
    glow,
    mesh.castShadow,
    mesh.receiveShadow,
  ].join('|');
}

function bake(mesh: THREE.Mesh, toRoot: THREE.Matrix4): THREE.BufferGeometry {
  const src = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) g.setAttribute(name, src.getAttribute(name));
  g.applyMatrix4(toRoot);
  const { color } = mesh.material as THREE.MeshStandardMaterial;
  const n = g.getAttribute('position').count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) color.toArray(colors, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

export function StaticBatch({ children, revision = 0 }: { children: ReactNode; revision?: string | number }) {
  const ref = useRef<THREE.Group>(null);

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return undefined;
    root.updateWorldMatrix(true, true);
    const inverse = root.matrixWorld.clone().invert();
    const groups = new Map<string, THREE.Mesh[]>();
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry.getAttribute('uv') || !mesh.geometry.getAttribute('normal')) return;
      const key = batchKey(mesh);
      if (!key) return;
      const list = groups.get(key);
      if (list) list.push(mesh);
      else groups.set(key, [mesh]);
    });

    const hidden: THREE.Mesh[] = [];
    const merged: THREE.Mesh[] = [];
    for (const list of groups.values()) {
      if (list.length < 2) continue;
      const parts = list.map((mesh) => bake(mesh, new THREE.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld)));
      const geometry = mergeGeometries(parts);
      parts.forEach((p) => p.dispose());
      if (!geometry) continue;
      const material = (list[0].material as THREE.MeshStandardMaterial).clone();
      material.color.set('#ffffff');
      material.vertexColors = true;
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = list[0].castShadow;
      mesh.receiveShadow = list[0].receiveShadow;
      mesh.raycast = () => {};
      merged.push(mesh);
      for (const m of list) {
        m.visible = false;
        hidden.push(m);
      }
    }
    if (merged.length) root.add(...merged);

    // Nothing in here moves by itself, so its thousands of matrices need work only when the whole
    // group has been moved (a head that turns, a desk that changes place), not on every frame.
    root.updateMatrixWorld(true);
    const seen = root.matrixWorld.clone();
    const updateAll = THREE.Object3D.prototype.updateMatrixWorld;
    root.updateMatrixWorld = function updateIfMoved() {
      const { parent } = root;
      if (root.matrixAutoUpdate) root.updateMatrix();
      if (parent) root.matrixWorld.multiplyMatrices(parent.matrixWorld, root.matrix);
      if (seen.equals(root.matrixWorld)) return;
      seen.copy(root.matrixWorld);
      updateAll.call(root, true);
    };
    return () => {
      delete (root as Partial<THREE.Group>).updateMatrixWorld;
      for (const m of hidden) m.visible = true;
      for (const m of merged) {
        root.remove(m);
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
    };
  }, [revision]);

  return <group ref={ref}>{children}</group>;
}
