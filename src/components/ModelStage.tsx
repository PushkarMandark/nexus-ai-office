/**
 * Turns a GLB or FBX around in Frame Studio: orbit, bones, wireframe, faults and every animation clip.
 * Worlds can be walked through at eye height, and any place can be marked for an agent to repair. Loaded
 * only when a model is opened, and drawn only when something moves, so it costs nothing otherwise.
 */
import { useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { ContactShadows, OrbitControls } from '@react-three/drei';
import { AlertCircle, Bone, Box as BoxIcon, Footprints, Grid3x3, LoaderCircle, Pause, Play, RotateCw, ScanSearch } from 'lucide-react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { IssueMark, ModelTextureSet } from '../types';

type Loaded = {
  root: THREE.Object3D;
  clips: THREE.AnimationClip[];
  mixer: THREE.AnimationMixer;
  /** Brings any model, whatever its unit, to about two units tall standing on the floor. */
  fit: { scale: number; position: THREE.Vector3; height: number };
  /** Metres in one of the file's own units. */
  metres: number;
  facts: { triangles: number; bones: number; materials: number; size: THREE.Vector3 };
};

type LoadedTextureSet = {
  prefix: string;
  key: string;
  albedo?: THREE.Texture;
  normal?: THREE.Texture;
  ao?: THREE.Texture;
  /** Packed roughness (G) + metalness (B) built from a URP MetallicSmoothness map (R=metal, A=smooth). */
  packed?: THREE.Texture;
  emissive?: THREE.Texture;
};

const normalizeKey = (v: unknown) => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const CLAY_COLORS = ['#a89786', '#8f9aa6', '#b08d74', '#7f9488', '#9b8aa6', '#b09a8a'];
function clayColor(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return CLAY_COLORS[h % CLAY_COLORS.length];
}

function loadImageElement(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load texture'));
    img.src = url;
  });
}

/** URP packs metalness in R and smoothness in A; Three reads roughness from G and metalness from B. */
async function packMetallicSmoothness(url: string): Promise<THREE.Texture | null> {
  const img = await loadImageElement(url);
  const w0 = img.naturalWidth || 1;
  const h0 = img.naturalHeight || 1;
  const scale = Math.min(1, 1024 / Math.max(w0, h0));
  const w = Math.max(1, Math.round(w0 * scale));
  const h = Math.max(1, Math.round(h0 * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, w, h);
  const pixels = ctx.getImageData(0, 0, w, h);
  const d = pixels.data;
  for (let i = 0; i < d.length; i += 4) {
    const metal = d[i];
    const smooth = d[i + 3];
    d[i] = 255;
    d[i + 1] = 255 - smooth;
    d[i + 2] = metal;
    d[i + 3] = 255;
  }
  ctx.putImageData(pixels, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

async function loadTextureSets(sets: ModelTextureSet[]): Promise<LoadedTextureSet[]> {
  const loader = new THREE.TextureLoader();
  const loadOne = async (url: string | undefined, srgb: boolean) => {
    if (!url) return undefined;
    try {
      const tex = await loader.loadAsync(url);
      tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = 4;
      return tex;
    } catch {
      return undefined;
    }
  };
  return Promise.all(
    sets.map(async (set) => {
      const [albedo, normal, ao, emissive, roughness, metallic, packed] = await Promise.all([
        loadOne(set.albedo, true),
        loadOne(set.normal, false),
        loadOne(set.ao, false),
        loadOne(set.emissive, true),
        loadOne(set.roughness, false),
        loadOne(set.metallic, false),
        set.metallicSmoothness ? packMetallicSmoothness(set.metallicSmoothness).catch(() => null) : Promise.resolve(null),
      ]);
      return {
        prefix: set.prefix || '',
        key: normalizeKey(set.prefix || ''),
        albedo,
        normal,
        ao,
        emissive,
        packed: packed || undefined,
        ...(roughness ? { roughness } : {}),
        ...(metallic ? { metallic } : {}),
      } as LoadedTextureSet;
    })
  );
}

function pickTextureSet(sets: LoadedTextureSet[], mesh: THREE.Mesh, material: THREE.Material) {
  if (!sets.length) return null;
  const matName = normalizeKey(material.name);
  if (matName) {
    const byMaterial = sets.find((set) => set.key && (matName.includes(set.key) || set.key.includes(matName)));
    if (byMaterial) return byMaterial;
  }
  const meshNames = [mesh.name, mesh.parent?.name].filter(Boolean).map(normalizeKey).filter(Boolean);
  for (const set of sets) {
    if (!set.key) continue;
    if (meshNames.some((n) => n.includes(set.key) || set.key.includes(n))) return set;
  }
  return sets.find((s) => s.albedo) || sets[0];
}

/**
 * FBX materials point at textures on the artist's old machine, so they arrive black or untextured here.
 * Build clean PBR materials from the texture set found next to the file, and give a rig-only mesh a
 * readable clay colour instead of an all-black silhouette.
 */
function dressFbxMaterials(root: THREE.Object3D, sets: LoadedTextureSet[]) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const wasArray = Array.isArray(mesh.material);
    const oldMats = [mesh.material].flat();
    const next = oldMats.map((oldMat) => {
      const old = oldMat as THREE.MeshPhongMaterial;
      const set = pickTextureSet(sets, mesh, oldMat);
      const oldMap = old.map && old.map.image ? old.map : null;
      const oldNormal = old.normalMap && old.normalMap.image ? old.normalMap : null;
      const map = set?.albedo || oldMap;
      const color = new THREE.Color();
      if (map) color.set('#ffffff');
      else {
        const lum = old.color ? old.color.r * 0.299 + old.color.g * 0.587 + old.color.b * 0.114 : 0;
        if (old.color && lum > 0.035) color.copy(old.color);
        else color.set(clayColor(`${old.name || ''} ${mesh.name || ''}`));
      }
      const mat = new THREE.MeshStandardMaterial({
        name: old.name || mesh.name || '',
        color,
        map,
        normalMap: set?.normal || oldNormal,
        aoMap: set?.ao || null,
        roughnessMap: set?.packed || null,
        metalnessMap: set?.packed || null,
        roughness: set?.packed ? 1 : 0.62,
        metalness: set?.packed ? 1 : 0.06,
        // FBXLoader often leaves emissive at white with no emissive map to match, which washes the whole model out.
        emissive: set?.emissive ? new THREE.Color('#ffffff') : old.emissiveMap ? (old.emissive instanceof THREE.Color ? old.emissive.clone() : new THREE.Color('#000000')) : new THREE.Color(0x000000),
        emissiveMap: set?.emissive || old.emissiveMap || null,
        aoMapIntensity: 0.85,
        envMapIntensity: 0.9,
        side: old.side ?? THREE.FrontSide,
        transparent: old.transparent ?? false,
        opacity: old.opacity ?? 1,
        alphaTest: old.alphaTest ?? 0,
        depthWrite: old.depthWrite ?? true,
      });
      if (mat.aoMap) {
        const uv = mesh.geometry?.attributes?.uv;
        if (uv && !mesh.geometry.attributes.uv1) mesh.geometry.setAttribute('uv1', uv);
      }
      old.dispose();
      return mat;
    });
    mesh.material = wasArray ? next : next[0];
  });
}

async function load(src: string, name: string, textures?: ModelTextureSet[]): Promise<Loaded> {
  const fbx = /\.fbx$/i.test(name);
  let root: THREE.Object3D;
  let clips: THREE.AnimationClip[];
  if (fbx) {
    root = await new FBXLoader().loadAsync(src);
    clips = root.animations;
    const textureSets = await loadTextureSets(textures || []);
    dressFbxMaterials(root, textureSets);
  } else {
    const gltf = await new GLTFLoader().loadAsync(src);
    root = gltf.scene;
    clips = gltf.animations;
  }
  let triangles = 0;
  const bones = new Set<THREE.Object3D>();
  const materials = new Set<THREE.Material>();
  root.traverse((o) => {
    if ((o as THREE.Bone).isBone) bones.add(o);
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (/^UCX_/i.test(mesh.name) || /_LOD[1-9]$/i.test(mesh.name)) {
      mesh.visible = false; // collision shapes and reduced copies would lie on top of the model
      return;
    }
    // A posed limb leaves the box measured at rest and would vanish at the edge of the view.
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) mesh.frustumCulled = false;
    triangles += (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3;
    for (const m of [mesh.material].flat()) materials.add(m);
  });
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  root.traverseVisible((o) => {
    if ((o as THREE.Mesh).isMesh) box.expandByObject(o);
  });
  if (box.isEmpty()) throw new Error('This file has no visible mesh.');
  const size = box.getSize(new THREE.Vector3());
  const centre = box.getCenter(new THREE.Vector3());
  const scale = 2 / Math.max(size.x, size.y, size.z, 1e-9);
  const metres = fbx ? Number(root.userData.unitScaleFactor ?? 1) / 100 : 1;
  return {
    root,
    clips: clips.filter((c) => c.duration > 0),
    mixer: new THREE.AnimationMixer(root),
    metres,
    fit: { scale, position: new THREE.Vector3(-centre.x, -box.min.y, -centre.z).multiplyScalar(scale), height: size.y * scale },
    facts: { triangles: Math.round(triangles), bones: bones.size, materials: materials.size, size: size.multiplyScalar(metres) },
  };
}

function dispose(root: THREE.Object3D) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    for (const m of [mesh.material].flat()) {
      for (const v of Object.values(m)) if ((v as THREE.Texture | null)?.isTexture) (v as THREE.Texture).dispose();
      m.dispose();
    }
  });
}

function StudioLight() {
  const { gl, scene, invalidate } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const map = pmrem.fromScene(room, 0.04).texture;
    scene.environment = map;
    scene.environmentIntensity = 0.55;
    invalidate();
    return () => {
      scene.environment = null;
      map.dispose();
      room.dispose();
      pmrem.dispose();
    };
  }, [gl, scene, invalidate]);
  return null;
}

function Clock({ mixer, playing, onTime }: { mixer: THREE.AnimationMixer; playing: boolean; onTime: () => void }) {
  useFrame((_, delta) => {
    if (!playing) return;
    mixer.update(Math.min(delta, 0.1));
    onTime();
  });
  return null;
}

/** The bone that moves the clicked triangle most. */
function boneAt(mesh: THREE.SkinnedMesh, vertex: number): THREE.Object3D | null {
  const index = mesh.geometry.attributes.skinIndex;
  const weight = mesh.geometry.attributes.skinWeight;
  if (!mesh.isSkinnedMesh || !index || !weight) return null;
  let best = 0;
  for (let i = 1; i < 4; i++) if (weight.getComponent(vertex, i) > weight.getComponent(vertex, best)) best = i;
  return mesh.skeleton.bones[index.getComponent(vertex, best)] || null;
}

/** A mark sits on the bone or part it was placed on and moves along with it. */
export type Pin = IssueMark & { key: number; anchor: THREE.Object3D; local: THREE.Vector3 };

function numberTexture(n: number) {
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const g = c.getContext('2d')!;
  g.beginPath();
  g.arc(48, 48, 40, 0, Math.PI * 2);
  g.fillStyle = '#ff5d5d';
  g.fill();
  g.lineWidth = 7;
  g.strokeStyle = '#fff';
  g.stroke();
  g.fillStyle = '#fff';
  g.font = 'bold 50px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(n), 48, 51);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function PinSprite({ pin, n }: { pin: Pin; n: number }) {
  const ref = useRef<THREE.Sprite>(null);
  const map = useMemo(() => numberTexture(n), [n]);
  useEffect(() => () => map.dispose(), [map]);
  useFrame(({ camera }) => {
    const s = ref.current;
    if (!s) return;
    pin.anchor.localToWorld(s.position.copy(pin.local));
    s.scale.setScalar(0.055 * s.position.distanceTo(camera.position));
  });
  return (
    <sprite ref={ref} renderOrder={10}>
      <spriteMaterial map={map} depthTest={false} depthWrite={false} toneMapped={false} />
    </sprite>
  );
}

const KEYS: Record<string, [number, number]> = { w: [0, 1], arrowup: [0, 1], s: [0, -1], arrowdown: [0, -1], a: [-1, 0], arrowleft: [-1, 0], d: [1, 0], arrowright: [1, 0] };
const EYE = 1.65;

/** Walk with WASD or the arrows, look around by dragging. The view stays at eye height above the ground. */
function Walk({ loaded }: { loaded: Loaded }) {
  const { camera, gl, scene, invalidate } = useThree();
  const down = useRef(new Set<string>());
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const unit = loaded.fit.scale / loaded.metres; // one metre in the preview
    const before = { position: cam.position.clone(), quaternion: cam.quaternion.clone(), near: cam.near, far: cam.far, fov: cam.fov };
    const start = loaded.root.userData.nexus_start as number[] | undefined;
    if (start?.length === 3) {
      cam.position.set(start[0], start[2], -start[1]).divideScalar(loaded.metres).multiplyScalar(loaded.fit.scale).add(loaded.fit.position);
      cam.position.y += EYE * unit;
    } else cam.position.set(0, loaded.fit.height + EYE * unit, 0);
    cam.rotation.set(0, 0, 0, 'YXZ');
    cam.near = 0.08 * unit;
    cam.far = 20;
    cam.fov = 62;
    cam.updateProjectionMatrix();
    scene.background = new THREE.Color('#8fb4d2');
    scene.fog = new THREE.Fog('#8fb4d2', loaded.fit.scale / loaded.metres * 25, Math.max(2.2, loaded.fit.scale / loaded.metres * 90));
    invalidate();
    const el = gl.domElement;
    const keys = down.current;
    const typing = (e: KeyboardEvent) => ['INPUT', 'SELECT', 'TEXTAREA'].includes((e.target as HTMLElement | null)?.tagName || '');
    const onDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (typing(e) || (!KEYS[k] && k !== 'shift')) return;
      keys.add(k);
      invalidate();
    };
    const onUp = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
    const onBlur = () => keys.clear();
    const onMove = (e: PointerEvent) => {
      if (!(e.buttons & 1)) return;
      cam.rotation.y += e.movementX * 0.004;
      cam.rotation.x = Math.max(-1.4, Math.min(1.4, cam.rotation.x + e.movementY * 0.004));
      invalidate();
    };
    window.addEventListener('keydown', onDown, true);
    window.addEventListener('keyup', onUp, true);
    window.addEventListener('blur', onBlur);
    el.addEventListener('pointermove', onMove);
    return () => {
      window.removeEventListener('keydown', onDown, true);
      window.removeEventListener('keyup', onUp, true);
      window.removeEventListener('blur', onBlur);
      el.removeEventListener('pointermove', onMove);
      keys.clear();
      scene.background = null;
      scene.fog = null;
      cam.position.copy(before.position);
      cam.quaternion.copy(before.quaternion);
      Object.assign(cam, { near: before.near, far: before.far, fov: before.fov });
      cam.updateProjectionMatrix();
      invalidate();
    };
  }, [camera, gl, scene, invalidate, loaded]);

  const ray = useMemo(() => new THREE.Raycaster(), []);
  useFrame((_, delta) => {
    const keys = down.current;
    const [x, z] = [...keys].reduce(([a, b], k) => [a + (KEYS[k]?.[0] || 0), b + (KEYS[k]?.[1] || 0)], [0, 0]);
    if (!x && !z) return;
    const unit = loaded.fit.scale / loaded.metres;
    const step = Math.min(delta, 0.05) * unit * (keys.has('shift') ? 9 : 3.2);
    const move = new THREE.Vector3(x, 0, -z).normalize().applyAxisAngle(THREE.Object3D.DEFAULT_UP, camera.rotation.y);
    camera.position.addScaledVector(move, step);
    // Look for ground from just above the head, so a roof overhead does not count and steps can be climbed.
    ray.set(camera.position.clone().addScaledVector(THREE.Object3D.DEFAULT_UP, -EYE * 0.45 * unit), new THREE.Vector3(0, -1, 0));
    const ground = ray.intersectObject(loaded.root, true).find((h) => h.object.visible);
    if (ground) camera.position.y += (ground.point.y + EYE * unit - camera.position.y) * Math.min(1, delta * 12);
    invalidate();
  });
  return null;
}

/** The view as a PNG, marks included. The buffer is only valid right after drawing. */
function Capture({ into }: { into: MutableRefObject<(() => string | null) | null> }) {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    into.current = () => {
      gl.render(scene, camera);
      return gl.domElement.toDataURL('image/png');
    };
    return () => {
      into.current = null;
    };
  }, [gl, scene, camera, into]);
  return null;
}

type ModelStageProps = {
  src: string;
  name: string;
  /** PBR textures found beside an FBX file (albedo, normal, AO, metallic/smoothness). */
  textures?: ModelTextureSet[];
  /** Clicks on the model place a mark instead of doing nothing. */
  marking: boolean;
  pins: Pin[];
  onPin: (pin: Omit<Pin, 'key'>) => void;
  capture: MutableRefObject<(() => string | null) | null>;
  /** Tells the window which clip is on screen, for a report without a marked place. */
  moment: MutableRefObject<(() => IssueMark | null) | null>;
  escape: MutableRefObject<(() => boolean) | null>;
  /** A further button at the end of the controls. */
  extra?: ReactNode;
};

export default function ModelStage({ src, name, textures, marking, pins, onPin, capture, moment, escape, extra }: ModelStageProps) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState('');
  const [clipIndex, setClipIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [bones, setBones] = useState(false);
  const [wire, setWire] = useState(false);
  const [spin, setSpin] = useState(false);
  const [faults, setFaults] = useState(false);
  const [walking, setWalking] = useState(false);
  const scrub = useRef<HTMLInputElement>(null);
  const counter = useRef<HTMLSpanElement>(null);
  const invalidate = useRef<() => void>(() => {});
  const texturesRef = useRef(textures);
  texturesRef.current = textures;
  const textureKey = useMemo(
    () => (textures || []).map((t) => `${t.prefix || ''}:${t.albedo || ''}:${t.normal || ''}:${t.ao || ''}:${t.metallicSmoothness || ''}`).join(';'),
    [textures]
  );

  useEffect(() => {
    let gone = false;
    let mine: Loaded | null = null;
    setLoaded(null);
    setError('');
    setClipIndex(0);
    load(src, name, texturesRef.current)
      .then((l) => {
        if (gone) return dispose(l.root);
        mine = l;
        setLoaded(l);
        setPlaying(l.clips.length > 0);
      })
      .catch((err) => {
        if (!gone) setError(err instanceof Error ? err.message : 'The file could not be read.');
      });
    return () => {
      gone = true;
      if (mine) {
        mine.mixer.stopAllAction();
        dispose(mine.root);
      }
    };
  }, [src, name, textureKey]);

  const clip = loaded?.clips[clipIndex];
  const action = useMemo(() => (loaded && clip ? loaded.mixer.clipAction(clip) : null), [loaded, clip]);

  // The clock moves many times a second; writing it straight to the page keeps React out of the loop.
  const showTime = () => {
    if (!action || !clip) return;
    if (scrub.current) scrub.current.value = String(action.time);
    if (counter.current) counter.current.textContent = `${action.time.toFixed(2)} / ${clip.duration.toFixed(2)} s`;
  };

  useEffect(() => {
    if (!action) return;
    action.reset().play();
    showTime();
    return () => {
      action.stop();
    };
  }, [action]);

  useEffect(() => {
    loaded?.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) for (const m of [mesh.material].flat()) (m as THREE.MeshStandardMaterial).wireframe = wire;
    });
    invalidate.current();
  }, [loaded, wire]);

  const skeleton = useMemo(() => {
    if (!loaded?.facts.bones) return null;
    const h = new THREE.SkeletonHelper(loaded.root);
    h.setColors(new THREE.Color('#ffb768'), new THREE.Color('#5eead4'));
    return h;
  }, [loaded]);
  useEffect(() => () => skeleton?.dispose(), [skeleton]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== ' ' || !action) return;
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes((e.target as HTMLElement | null)?.tagName || '')) return;
      e.preventDefault();
      setPlaying((p) => !p);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [action]);

  // The back of every surface in red: it shows through holes and on parts that are inside out.
  useEffect(() => {
    if (!loaded || !faults) return;
    const red = new THREE.MeshBasicMaterial({ color: '#ff2d2d', side: THREE.BackSide, toneMapped: false });
    const added: THREE.Object3D[] = [];
    const single: Array<[THREE.Material, THREE.Side]> = [];
    const meshes: THREE.Mesh[] = [];
    loaded.root.traverseVisible((o) => {
      if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
    });
    for (const mesh of meshes) {
      for (const m of [mesh.material].flat()) {
        if (m.side === THREE.FrontSide) continue;
        single.push([m, m.side]);
        m.side = THREE.FrontSide;
        m.needsUpdate = true;
      }
      const back = mesh.clone(false);
      back.material = red;
      back.raycast = () => {};
      if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) (back as THREE.SkinnedMesh).bind((mesh as THREE.SkinnedMesh).skeleton, (mesh as THREE.SkinnedMesh).bindMatrix);
      mesh.parent?.add(back);
      added.push(back);
    }
    invalidate.current();
    return () => {
      added.forEach((o) => o.removeFromParent());
      single.forEach(([m, side]) => {
        m.side = side;
        m.needsUpdate = true;
      });
      red.dispose();
      invalidate.current();
    };
  }, [loaded, faults]);

  // Nobody hits a moving target; the clip can be started again while marking.
  useEffect(() => {
    if (marking) {
      setPlaying(false);
      setSpin(false);
    }
  }, [marking]);
  useEffect(() => invalidate.current(), [pins]);

  useEffect(() => {
    const clipName = clip?.name.split('|').pop();
    moment.current = () => (action && clipName ? { clip: clipName, time: action.time } : null);
    escape.current = walking
      ? () => {
          setWalking(false);
          return true;
        }
      : null;
    return () => {
      moment.current = null;
      escape.current = null;
    };
  }, [action, clip, walking, moment, escape]);

  const mark = (e: ThreeEvent<MouseEvent>) => {
    if (!marking || !loaded || e.delta > 4) return; // a drag turns the model
    e.stopPropagation();
    const mesh = e.object as THREE.SkinnedMesh;
    const bone = e.face ? boneAt(mesh, e.face.a) : null;
    const anchor = bone || mesh;
    // The file's own name for a part; the loader splits a part with several materials into nameless pieces.
    let part: THREE.Object3D = mesh;
    if (part.parent && part.parent !== loaded.root && (part.parent as THREE.Group).isGroup) part = part.parent;
    const p = loaded.root.parent!.worldToLocal(e.point.clone()).multiplyScalar(loaded.metres);
    const material = [mesh.material].flat()[e.face?.materialIndex ?? 0];
    onPin({
      anchor,
      local: anchor.worldToLocal(e.point.clone()),
      part: part.name || mesh.name,
      material: material?.name || '',
      bone: bone?.name || '',
      at: [p.x, -p.z, p.y],
      ...(moment.current?.() || {}),
    });
  };
  // A posed skin is somewhere else than when its bounds were last measured.
  const freshBounds = () =>
    loaded?.root.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) (o as THREE.SkinnedMesh).boundingSphere = null;
    });

  const facts = loaded?.facts;
  const roomy = Boolean(facts && Math.max(facts.size.x, facts.size.z) > 8);
  const metres = (v: number) => (v >= 0.995 ? `${v.toFixed(2)} m` : `${(v * 100).toFixed(1)} cm`);

  return (
    <>
      <div className={`fs-model${marking ? ' is-marking' : ''}`} onPointerDownCapture={freshBounds}>
        {error ? (
          <div className="fs-empty fs-empty--error">
            <AlertCircle size={24} />
            <h3>This model can’t be opened</h3>
            <p>{error}</p>
          </div>
        ) : !loaded ? (
          <div className="fs-empty">
            <LoaderCircle size={24} className="spin" />
            <h3>Opening {name}…</h3>
          </div>
        ) : (
          <Canvas
            key={src}
            shadows={false}
            dpr={[1, 1.75]}
            frameloop={(playing && action) || spin ? 'always' : 'demand'}
            camera={{ position: [2.1, loaded.fit.height * 0.5 + 0.9, 3.1], fov: 36, near: 0.01, far: 60 }}
            onCreated={(s) => {
              invalidate.current = s.invalidate;
            }}
          >
            <StudioLight />
            <directionalLight position={[3, 5, 4]} intensity={1.8} />
            <directionalLight position={[-4, 3, -3]} intensity={0.7} color="#9cc9ff" />
            <group scale={loaded.fit.scale} position={loaded.fit.position}>
              <primitive object={loaded.root} onClick={mark} />
            </group>
            {skeleton && <primitive object={skeleton} visible={bones} />}
            {pins.map((p, i) => (
              <PinSprite key={p.key} pin={p} n={i + 1} />
            ))}
            <Capture into={capture} />
            {!roomy && <gridHelper args={[8, 32, '#2b4257', '#152433']} position={[0, -0.002, 0]} />}
            {!roomy && <ContactShadows position={[0, 0.001, 0]} scale={5} blur={2.2} opacity={0.55} far={2.2} resolution={256} frames={playing || spin ? Infinity : 1} />}
            {action && <Clock mixer={loaded.mixer} playing={playing} onTime={showTime} />}
            {walking ? <Walk loaded={loaded} /> : <OrbitControls makeDefault target={[0, loaded.fit.height / 2, 0]} autoRotate={spin} autoRotateSpeed={2.4} minDistance={roomy ? 0.05 : 0.4} maxDistance={14} />}
          </Canvas>
        )}
        {walking && <span className="fs-model__hint">W A S D or arrows to walk · Shift to run · drag to look · Esc to leave</span>}
        {facts && (
          <span className="fs-model__facts">
            {facts.triangles.toLocaleString('en-US')} triangles · {facts.materials} material{facts.materials === 1 ? '' : 's'}
            {facts.bones > 0 ? ` · ${facts.bones} bones` : ''} · {metres(facts.size.x)} × {metres(facts.size.y)} × {metres(facts.size.z)}
          </span>
        )}
      </div>

      <div className="fs-controls">
        {action && clip && loaded ? (
          <>
            <button type="button" className="fs-btn fs-btn--play" onClick={() => setPlaying((p) => !p)} title="Play / Pause (Space)" aria-label={playing ? 'Pause' : 'Play'}>
              {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
            </button>
            <select className="fs-clip" value={clipIndex} onChange={(e) => setClipIndex(Number(e.target.value))} aria-label="Animation">
              {loaded.clips.map((c, i) => (
                <option key={i} value={i}>
                  {c.name.split('|').pop()}
                </option>
              ))}
            </select>
            <input
              ref={scrub}
              className="fs-scrub"
              type="range"
              min={0}
              max={clip.duration}
              step={0.01}
              defaultValue={0}
              onChange={(e) => {
                setPlaying(false);
                action.time = Number(e.target.value);
                loaded.mixer.update(0);
                showTime();
                invalidate.current();
              }}
              aria-label="Scrub animation"
            />
            <span className="fs-counter" ref={counter} />
          </>
        ) : (
          <span className="fs-model__still">
            <BoxIcon size={13} /> {loaded ? 'Drag to turn, scroll to zoom.' : name}
          </span>
        )}
        {Boolean(facts?.bones) && (
          <button type="button" className={`fs-toggle${bones ? ' is-on' : ''}`} aria-pressed={bones} onClick={() => setBones((v) => !v)}>
            <Bone size={13} /> Bones
          </button>
        )}
        <button type="button" className={`fs-toggle${wire ? ' is-on' : ''}`} aria-pressed={wire} onClick={() => setWire((v) => !v)}>
          <Grid3x3 size={13} /> Mesh
        </button>
        <button type="button" className={`fs-toggle${faults ? ' is-on' : ''}`} aria-pressed={faults} onClick={() => setFaults((v) => !v)} title="Holes and inside-out surfaces show in red">
          <ScanSearch size={13} /> Faults
        </button>
        {roomy && (
          <button
            type="button"
            className={`fs-toggle${walking ? ' is-on' : ''}`}
            aria-pressed={walking}
            onClick={(e) => {
              e.currentTarget.blur();
              setSpin(false);
              setWalking((v) => !v);
            }}
            title="Walk through this world at eye height"
          >
            <Footprints size={13} /> Walk
          </button>
        )}
        {!walking && (
          <button type="button" className={`fs-toggle${spin ? ' is-on' : ''}`} aria-pressed={spin} onClick={() => setSpin((v) => !v)}>
            <RotateCw size={13} /> Turn
          </button>
        )}
        {extra}
      </div>
    </>
  );
}
