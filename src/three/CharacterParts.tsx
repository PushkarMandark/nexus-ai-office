/**
 * Body parts shared by the two character rigs: the specialist seated at a desk (Character) and the
 * one walking to the break corner (BreakWalker). Both must look like the same person, so the face,
 * torso, hands and shoes live here once. Geometries are module-level and shared by everybody.
 */
import type { ReactNode, Ref } from 'react';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AgentDef } from '../types';
import { Hair, Headphones } from './Character';
import { StaticBatch } from './StaticBatch';

type Look = AgentDef['appearance'];

const smallSphere = new THREE.SphereGeometry(1, 14, 10);

type Placement = { at?: [number, number, number]; turn?: [number, number, number]; size?: [number, number, number] | number };

/** Bake a transform into a geometry so that many small parts can share one mesh (one draw call). */
function place(g: THREE.BufferGeometry, { at = [0, 0, 0], turn = [0, 0, 0], size = 1 }: Placement) {
  const scale = typeof size === 'number' ? new THREE.Vector3(size, size, size) : new THREE.Vector3(...size);
  return g.applyMatrix4(
    new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), scale)
  );
}
const ball = (p: Placement, w = 16, h = 12) => place(new THREE.SphereGeometry(1, w, h), p);
/** Build something for the left (-1) and right (+1) side and merge both. */
const pair = (make: (s: 1 | -1) => THREE.BufferGeometry | THREE.BufferGeometry[]) =>
  mergeGeometries(([-1, 1] as const).flatMap((s) => make(s)));

/* ---------- Head: one sculpted skin mesh (skull, cheeks, chin, ears, nose) ---------- */
const headGeometry = (() => {
  const skull = new THREE.SphereGeometry(1, 40, 30);
  const p = skull.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const low = Math.max(0, -y);
    const front = Math.max(0, z);
    p.setXYZ(
      i,
      x * 0.322 * (1 - 0.2 * low * low + 0.05 * Math.exp(-((y + 0.25) ** 2) * 14)),
      y * 0.33 - low * low * 0.022,
      z * 0.32 * (1 - 0.1 * low * low * (1 - front)) + front * low * low * 0.02
    );
  }
  skull.computeVertexNormals();
  return mergeGeometries([
    skull,
    ...([-1, 1] as const).map((s) => ball({ at: [s * 0.32, -0.02, 0], size: [0.042, 0.078, 0.058] })),
    ball({ at: [0, -0.045, 0.326], size: [0.035, 0.03, 0.034] }),
    ball({ at: [0, -0.012, 0.312], size: [0.019, 0.05, 0.022] }),
  ]);
})();
const innerEarGeometry = pair((s) => ball({ at: [s * 0.342, -0.02, 0.018], size: [0.024, 0.048, 0.034] }, 12, 8));
const eyeAt = (s: number, dx: number, dy: number, dz: number): [number, number, number] => [
  s * 0.118 + dx * Math.cos(0.2) + dz * Math.sin(s * 0.2),
  0.018 + dy,
  0.284 + dz * Math.cos(0.2),
];
const eyeTurn = (s: number, z = 0): [number, number, number] => [0, s * 0.2, z];
const eyeWhiteGeometry = pair((s) => ball({ at: eyeAt(s, 0, 0, 0), turn: eyeTurn(s), size: [0.058, 0.066, 0.03] }));
const irisGeometry = pair((s) => ball({ at: eyeAt(s, -s * 0.006, -0.002, 0.019), turn: eyeTurn(s), size: [0.043, 0.053, 0.0165] }));
const pupilGeometry = pair((s) => ball({ at: eyeAt(s, -s * 0.006, -0.002, 0.029), turn: eyeTurn(s), size: [0.026, 0.034, 0.01] }));
const glintGeometry = pair((s) => [
  ball({ at: eyeAt(s, 0.012, 0.02, 0.037), size: 0.0125 }, 8, 6),
  ball({ at: eyeAt(s, -0.018, -0.02, 0.036), size: 0.006 }, 8, 6),
]);
const lidArc = Math.PI * 0.84;
const lid = (s: number, w: number) =>
  place(new THREE.TorusGeometry(0.058, w, 6, 18, lidArc), { at: eyeAt(s, 0, 0.002, 0.014), turn: eyeTurn(s, Math.PI * 0.08), size: [1, 1.14, 1] });
const lidGeometry = pair((s) => lid(s, 0.0065));
const lashGeometry = pair((s) => [
  lid(s, 0.0098),
  place(new THREE.ConeGeometry(0.0095, 0.042, 6), { at: eyeAt(s, s * 0.06, 0.036, 0.01), turn: [0, 0, -s * 0.95] }).toNonIndexed(),
].map((g) => (g.index ? g.toNonIndexed() : g)));
const brow = (w: number, tilt: number) =>
  pair((s) => place(new THREE.CapsuleGeometry(w, 0.074, 4, 8), { at: [s * 0.12, 0.124, 0.294], turn: [0, s * 0.3, Math.PI / 2 + s * tilt] }));
const browGeometry = { fine: brow(0.0105, -0.12), full: brow(0.0145, -0.08), sadFine: brow(0.0105, -0.36), sadFull: brow(0.0145, -0.36) };
const cheekGeometry = pair((s) => ball({ at: [s * 0.196, -0.082, 0.249], turn: [0.2, s * 0.68, 0], size: [0.046, 0.029, 0.011] }));

/* ---------- Torso: a soft tapered silhouette instead of a box ---------- */
const torsoGeometry = (() => {
  const profile = new THREE.SplineCurve(
    [
      [0.02, -0.07],
      [0.25, -0.06],
      [0.305, 0.0],
      [0.31, 0.14],
      [0.318, 0.28],
      [0.345, 0.44],
      [0.35, 0.53],
      [0.3, 0.64],
      [0.18, 0.71],
      [0.1, 0.74],
    ].map(([x, y]) => new THREE.Vector2(x, y))
  );
  const g = new THREE.LatheGeometry(profile.getPoints(26), 30);
  g.scale(1, 1, 0.64);
  return g;
})();

/* ---------- Arms: the origin is the shoulder (upper) or the elbow (forearm), pointing down -y ---------- */
const armGeometry = (radii: Array<[number, number]>) =>
  new THREE.LatheGeometry(new THREE.SplineCurve(radii.map(([r, y]) => new THREE.Vector2(r, y))).getPoints(18), 18);
/** Lathe profiles run bottom to top so that the faces point outwards. */
const upperArmGeometry = {
  long: armGeometry([[0.002, -0.5], [0.075, -0.47], [0.096, -0.41], [0.1, -0.28], [0.112, -0.12], [0.116, -0.01], [0.085, 0.075], [0.002, 0.108]]),
  short: armGeometry([[0.002, -0.48], [0.072, -0.455], [0.094, -0.4], [0.098, -0.27], [0.11, -0.12], [0.114, -0.01], [0.083, 0.075], [0.002, 0.106]]),
};
const forearmGeometry = {
  long: armGeometry([[0.06, -0.5], [0.08, -0.495], [0.083, -0.4], [0.096, -0.18], [0.098, -0.04], [0.07, 0.06], [0.002, 0.09]]),
  short: armGeometry([[0.056, -0.36], [0.077, -0.355], [0.081, -0.28], [0.093, -0.13], [0.096, -0.03], [0.068, 0.058], [0.002, 0.088]]),
};
const cuffGeometry = new THREE.CylinderGeometry(0.071, 0.071, 0.05, 18);

export function UpperArm({ a, length = 'long' }: { a: Look; length?: 'long' | 'short' }) {
  return (
    <mesh geometry={upperArmGeometry[length]} castShadow>
      <meshStandardMaterial color={a.outfit} roughness={0.84} />
    </mesh>
  );
}

export function Forearm({ a, side, length = 'long' }: { a: Look; side: 'left' | 'right'; length?: 'long' | 'short' }) {
  const end = length === 'long' ? -0.5 : -0.36;
  return (
    <>
      <mesh geometry={forearmGeometry[length]} castShadow>
        <meshStandardMaterial color={a.outfitAlt} roughness={0.84} />
      </mesh>
      <mesh geometry={cuffGeometry} position={[0, end - 0.004, 0]}>
        <meshStandardMaterial color="#f6f1e8" roughness={0.7} />
      </mesh>
      <mesh geometry={handGeometry[side]} position={[0, end - 0.085, 0]} castShadow>
        <meshStandardMaterial color={a.skin} roughness={0.62} />
      </mesh>
    </>
  );
}

/* ---------- Hand: palm, four fingers and a thumb merged into one mesh (points down -y) ---------- */
function buildHand(side: 1 | -1) {
  const parts: THREE.BufferGeometry[] = [];
  const palm = new THREE.SphereGeometry(1, 12, 10);
  palm.scale(0.074, 0.072, 0.046);
  parts.push(palm);
  const wrist = new THREE.CylinderGeometry(0.043, 0.047, 0.12, 12);
  wrist.translate(0, 0.07, 0);
  parts.push(wrist);
  [-0.048, -0.016, 0.016, 0.048].forEach((x, i) => {
    const finger = new THREE.CapsuleGeometry(0.0175, i === 0 || i === 3 ? 0.04 : 0.056, 3, 7);
    finger.rotateX(0.22);
    finger.translate(x, -0.085, 0.006);
    parts.push(finger);
  });
  const thumb = new THREE.CapsuleGeometry(0.02, 0.045, 3, 7);
  thumb.rotateZ(side * 0.7);
  thumb.translate(side * 0.078, -0.026, 0.014);
  parts.push(thumb);
  return mergeGeometries(parts);
}
const handGeometry = { left: buildHand(1), right: buildHand(-1) };

/** Two-tone sneaker; the origin is the ankle's ground projection. */
export function Shoe({ accent }: { accent: string }) {
  return (
    <group>
      <RoundedBox args={[0.2, 0.05, 0.37]} radius={0.024} smoothness={3} position={[0, -0.035, 0]} castShadow>
        <meshStandardMaterial color="#ffffff" roughness={0.6} />
      </RoundedBox>
      <mesh geometry={smallSphere} position={[0, 0.012, 0.055]} scale={[0.09, 0.062, 0.125]} castShadow>
        <meshStandardMaterial color="#f1ede6" roughness={0.6} />
      </mesh>
      <mesh geometry={smallSphere} position={[0, 0.03, -0.065]} scale={[0.09, 0.085, 0.1]} castShadow>
        <meshStandardMaterial color={accent} roughness={0.6} />
      </mesh>
    </group>
  );
}

export function Torso({ a }: { a: Look }) {
  return (
    <StaticBatch>
      <mesh geometry={torsoGeometry} castShadow>
        <meshStandardMaterial color={a.outfit} roughness={0.84} />
      </mesh>
      {/* Hem band */}
      <mesh position={[0, -0.015, 0]} scale={[1, 1, 0.64]}>
        <cylinderGeometry args={[0.311, 0.3, 0.065, 30, 1, true]} />
        <meshStandardMaterial color={a.outfitAlt} roughness={0.86} />
      </mesh>
      {a.hoodie ? (
        <>
          <mesh position={[0, 0.69, -0.075]} rotation={[1.15, 0, 0]} scale={[1, 0.86, 1.15]} castShadow>
            <torusGeometry args={[0.17, 0.068, 12, 26]} />
            <meshStandardMaterial color={a.outfitAlt} roughness={0.86} />
          </mesh>
          <RoundedBox args={[0.32, 0.17, 0.04]} radius={0.02} smoothness={3} position={[0, 0.19, 0.198]}>
            <meshStandardMaterial color={a.outfitAlt} roughness={0.88} />
          </RoundedBox>
          {[-0.06, 0.06].map((x) => (
            <mesh key={x} position={[x, 0.51, 0.228]} rotation={[0, 0, x > 0 ? -0.1 : 0.1]}>
              <capsuleGeometry args={[0.011, 0.19, 3, 7]} />
              <meshStandardMaterial color="#f5efe4" roughness={0.7} />
            </mesh>
          ))}
        </>
      ) : (
        <>
          <mesh position={[0, 0.715, 0.005]} rotation={[Math.PI / 2 + 0.12, 0, 0]} scale={[1, 0.9, 1]} castShadow>
            <torusGeometry args={[0.13, 0.034, 10, 24]} />
            <meshStandardMaterial color={a.outfitAlt} roughness={0.78} />
          </mesh>
          {[-1, 1].map((s) => (
            <mesh key={s} position={[s * 0.066, 0.648, 0.168]} rotation={[-0.62, 0, s * 0.62]}>
              <boxGeometry args={[0.075, 0.13, 0.02]} />
              <meshStandardMaterial color={a.outfitAlt} roughness={0.78} />
            </mesh>
          ))}
          <mesh position={[0, 0.33, 0.214]}>
            <boxGeometry args={[0.034, 0.44, 0.02]} />
            <meshStandardMaterial color={a.outfitAlt} roughness={0.8} />
          </mesh>
          {[0.2, 0.33, 0.46].map((y) => (
            <mesh key={y} geometry={smallSphere} position={[0, y, 0.226]} scale={0.013}>
              <meshStandardMaterial color="#fbf6ec" roughness={0.35} />
            </mesh>
          ))}
        </>
      )}
      {a.lanyard && (
        <group>
          {[-0.11, 0.11].map((x) => (
            <mesh key={x} position={[x * 0.82, 0.56, 0.218]} rotation={[0, 0, x > 0 ? -0.24 : 0.24]}>
              <boxGeometry args={[0.024, 0.28, 0.014]} />
              <meshStandardMaterial color={a.accent} roughness={0.5} />
            </mesh>
          ))}
          <RoundedBox args={[0.13, 0.16, 0.024]} radius={0.012} smoothness={2} position={[0, 0.37, 0.24]}>
            <meshStandardMaterial color="#fbf8f2" roughness={0.35} />
          </RoundedBox>
          <mesh position={[0, 0.345, 0.254]}>
            <boxGeometry args={[0.085, 0.026, 0.006]} />
            <meshStandardMaterial color={a.accent} roughness={0.5} />
          </mesh>
          <mesh geometry={smallSphere} position={[0, 0.4, 0.253]} scale={[0.024, 0.024, 0.005]}>
            <meshStandardMaterial color={a.skin} roughness={0.6} />
          </mesh>
        </group>
      )}
    </StaticBatch>
  );
}

const IRIS = ['#4a2f1d', '#35608a', '#3f6b4a', '#5d4021', '#2f2a35'];
const LASH_STYLES = new Set(['wavy', 'bob', 'braid', 'bun', 'curlybig', 'curly']);
const SMILE_ARC = Math.PI * 0.62;

/**
 * The whole head. `eyesRef` is scaled on y by the rigs to blink or sleep; children are extras that
 * belong to one rig only (the tears of a fired specialist).
 */
export function Head({
  a,
  skinShade,
  eyesRef,
  sad = false,
  headphoneColor,
  children,
}: {
  a: Look;
  skinShade: string;
  eyesRef: Ref<THREE.Group>;
  sad?: boolean;
  headphoneColor: string;
  children?: ReactNode;
}) {
  const lashes = LASH_STYLES.has(a.hairStyle) && !a.beard;
  // Same person, same eyes: picked from their own colours rather than at random.
  const iris = IRIS[(parseInt(a.skin.slice(1), 16) + parseInt(a.accent.slice(1), 16)) % IRIS.length];
  const blush = `#${new THREE.Color(a.skin).lerp(new THREE.Color('#e2563f'), 0.42).getHexString()}`;
  const lip = `#${new THREE.Color(a.skin).lerp(new THREE.Color('#8e2f2f'), 0.62).getHexString()}`;
  return (
    <>
      <mesh geometry={headGeometry} castShadow>
        <meshStandardMaterial color={a.skin} roughness={0.62} />
      </mesh>
      <mesh geometry={innerEarGeometry}>
        <meshStandardMaterial color={skinShade} roughness={0.75} />
      </mesh>

      {/* Eyes (blink via group scale) */}
      <group ref={eyesRef}>
        <mesh geometry={eyeWhiteGeometry}>
          <meshStandardMaterial color="#fffdf9" roughness={0.25} />
        </mesh>
        <mesh geometry={irisGeometry}>
          <meshStandardMaterial color={iris} roughness={0.2} />
        </mesh>
        <mesh geometry={pupilGeometry}>
          <meshStandardMaterial color="#120f14" roughness={0.12} />
        </mesh>
        <mesh geometry={glintGeometry}>
          <meshBasicMaterial color="#ffffff" toneMapped={false} />
        </mesh>
        <mesh geometry={lashes ? lashGeometry : lidGeometry}>
          <meshStandardMaterial color="#1d1518" roughness={0.7} />
        </mesh>
      </group>
      {children}

      <StaticBatch revision={sad ? 1 : 0}>
      <mesh geometry={browGeometry[sad ? (lashes ? 'sadFine' : 'sadFull') : lashes ? 'fine' : 'full']}>
        <meshStandardMaterial color={a.hair} roughness={0.8} />
      </mesh>
      <mesh geometry={cheekGeometry}>
        <meshStandardMaterial color={blush} roughness={0.8} transparent opacity={0.5} depthWrite={false} />
      </mesh>
      {/* Mouth: a smile, turned over when things go badly */}
      <mesh
        position={[0, sad ? -0.215 : -0.082, sad ? 0.268 : 0.312]}
        rotation={[0.3, 0, (sad ? Math.PI / 2 : -Math.PI / 2) - SMILE_ARC / 2]}
      >
        <torusGeometry args={[0.077, 0.0125, 8, 20, SMILE_ARC]} />
        <meshStandardMaterial color={lip} roughness={0.5} />
      </mesh>

      {a.glasses && (
        <group>
          {[-0.118, 0.118].map((x) => (
            <group key={x} position={[x, 0.018, 0.336]}>
              <mesh>
                <torusGeometry args={[0.089, 0.0115, 8, 30]} />
                <meshStandardMaterial color="#1c242c" roughness={0.25} metalness={0.45} />
              </mesh>
              <mesh>
                <circleGeometry args={[0.085, 26]} />
                <meshStandardMaterial color="#dff2ff" roughness={0.05} metalness={0.1} transparent opacity={0.16} depthWrite={false} />
              </mesh>
            </group>
          ))}
          <mesh position={[0, 0.03, 0.34]} rotation={[0, 0, Math.PI / 2]}>
            <capsuleGeometry args={[0.009, 0.045, 3, 6]} />
            <meshStandardMaterial color="#1c242c" roughness={0.25} metalness={0.45} />
          </mesh>
          {[-1, 1].map((s) => (
            <mesh key={s} position={[s * 0.268, 0.03, 0.185]} rotation={[0, -s * 0.38, 0]}>
              <boxGeometry args={[0.014, 0.02, 0.33]} />
              <meshStandardMaterial color="#1c242c" roughness={0.25} metalness={0.45} />
            </mesh>
          ))}
        </group>
      )}

      {a.beard && (
        <group>
          <mesh position={[0, -0.13, 0.036]} scale={[1.04, 0.92, 1.05]} rotation={[0.12, 0, 0]} castShadow>
            <sphereGeometry args={[0.25, 26, 12, 0, Math.PI * 2, Math.PI * 0.62, Math.PI * 0.38]} />
            <meshStandardMaterial color={a.hair} roughness={0.85} side={THREE.DoubleSide} />
          </mesh>
          {[-1, 1].map((s) => (
            <group key={s}>
              <mesh geometry={smallSphere} position={[s * 0.262, -0.13, 0.095]} scale={[0.042, 0.14, 0.09]}>
                <meshStandardMaterial color={a.hair} roughness={0.85} />
              </mesh>
              <mesh position={[s * 0.043, -0.098, 0.312]} rotation={[0, s * 0.25, Math.PI / 2 - s * 0.3]}>
                <capsuleGeometry args={[0.0165, 0.052, 4, 8]} />
                <meshStandardMaterial color={a.hair} roughness={0.85} />
              </mesh>
            </group>
          ))}
        </group>
      )}

      <Hair style={a.hairStyle} color={a.hair} />

      {a.cap && (
        <group rotation={[-0.06, 0, 0]}>
          <mesh position={[0, 0.095, -0.01]} castShadow>
            <sphereGeometry args={[0.368, 30, 14, 0, Math.PI * 2, 0, Math.PI * 0.46]} />
            <meshStandardMaterial color={a.outfitAlt} roughness={0.8} />
          </mesh>
          <mesh position={[0, 0.142, 0.33]} rotation={[0.2, 0, 0]} scale={[0.262, 0.022, 0.26]} castShadow>
            <cylinderGeometry args={[1, 1, 1, 28]} />
            <meshStandardMaterial color={a.outfitAlt} roughness={0.8} />
          </mesh>
          <mesh geometry={smallSphere} position={[0, 0.466, -0.01]} scale={0.03}>
            <meshStandardMaterial color={a.accent} roughness={0.5} />
          </mesh>
        </group>
      )}
      {a.headphones && <Headphones color={headphoneColor} accent={a.accent} />}
      </StaticBatch>
    </>
  );
}
