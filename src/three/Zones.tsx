/**
 * The places around the desks: meeting corner, table tennis, coffee bar terrace, reading nook,
 * the library wall and the festoon lights over the break corner.
 *
 * Nothing here may stand on a walking route: the front aisle (z ≈ 6.8 for |x| < 8.5), the column
 * gaps (x ≈ ±8.1 and ±2.6) or the break-corner hub. See buildBreakPath in layout.ts.
 */
import { useMemo } from 'react';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { Books, Plant } from './Decor';
import { OFFICE } from './layout';
import { makeKitchenTileTexture, makePosterTexture, makeRoundRugTexture, makeStickyLabelTexture, useOwnTexture } from './textures';

const OAK = '#d6ad77';
const DARK_OAK = '#a87646';
const BRASS = '#c59a5c';
const INK = '#24313c';
type V3 = [number, number, number];

function Box({ at, size, color, turn, rough = 0.6, metal = 0 }: { at: V3; size: V3; color: string; turn?: V3; rough?: number; metal?: number }) {
  return (
    <mesh position={at} rotation={turn} castShadow receiveShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} roughness={rough} metalness={metal} />
    </mesh>
  );
}
function Rod({ at, r, h, color, turn, rough = 0.4, metal = 0.5, r2 = r }: { at: V3; r: number; r2?: number; h: number; color: string; turn?: V3; rough?: number; metal?: number }) {
  return (
    <mesh position={at} rotation={turn} castShadow receiveShadow>
      <cylinderGeometry args={[r, r2, h, 20]} />
      <meshStandardMaterial color={color} roughness={rough} metalness={metal} />
    </mesh>
  );
}
function Glow({ at, r, color = '#ffe2b0', power = 2.2, off = false }: { at: V3; r: number; color?: string; power?: number; off?: boolean }) {
  return (
    <mesh position={at}>
      <sphereGeometry args={[r, 14, 10]} />
      {off ? (
        <meshStandardMaterial color="#1b2436" emissive="#0a1020" emissiveIntensity={0.15} roughness={0.5} />
      ) : (
        <meshStandardMaterial color="#fff6e6" emissive={color} emissiveIntensity={power} toneMapped={false} />
      )}
    </mesh>
  );
}
function RoundRug({ at, size, a, b }: { at: V3; size: [number, number]; a: string; b: string }) {
  const map = useOwnTexture(() => makeRoundRugTexture(a, b), [a, b]);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={at} scale={[size[0], size[1], 1]} receiveShadow>
      <circleGeometry args={[1, 56]} />
      <meshStandardMaterial map={map} roughness={0.97} />
    </mesh>
  );
}

/** Moulded shell chair on four splayed wooden legs, facing +z. */
function ShellChair({ at, turn, color }: { at: V3; turn: number; color: string }) {
  return (
    <group position={at} rotation={[0, turn, 0]}>
      <RoundedBox args={[0.6, 0.09, 0.56]} radius={0.045} smoothness={3} position={[0, 0.55, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={color} roughness={0.7} />
      </RoundedBox>
      <RoundedBox args={[0.58, 0.56, 0.08]} radius={0.04} smoothness={3} position={[0, 0.86, -0.27]} rotation={[-0.16, 0, 0]} castShadow>
        <meshStandardMaterial color={color} roughness={0.7} />
      </RoundedBox>
      {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z], i) => (
        <Rod key={i} at={[x * 0.25, 0.26, z * 0.22]} r={0.024} r2={0.017} h={0.54} color={DARK_OAK} turn={[z * -0.12, 0, x * 0.12]} metal={0} />
      ))}
    </group>
  );
}

function MeetingCorner({ off = false }: { off?: boolean }) {
  return (
    <group position={[-11.85, 0, -0.5]}>
      <RoundRug at={[0, 0.013, 0]} size={[2.75, 1.62]} a="#1f6f78" b="#f0e6d6" />
      <mesh position={[0, 0.94, 0]} scale={[1.5, 1, 0.72]} castShadow receiveShadow>
        <cylinderGeometry args={[1, 0.97, 0.07, 48]} />
        <meshStandardMaterial color={OAK} roughness={0.42} />
      </mesh>
      {[-0.72, 0.72].map((x) => (
        <group key={x}>
          <Rod at={[x, 0.46, 0]} r={0.07} r2={0.11} h={0.9} color={INK} />
          <Rod at={[x, 0.03, 0]} r={0.34} h={0.04} color={INK} />
        </group>
      ))}
      <ShellChair at={[-0.72, 0, -1.02]} turn={0.1} color="#d9855d" />
      <ShellChair at={[0.72, 0, -1.02]} turn={-0.1} color="#f1ebe0" />
      <ShellChair at={[-0.72, 0, 1.02]} turn={Math.PI - 0.12} color="#f1ebe0" />
      <ShellChair at={[0.72, 0, 1.02]} turn={Math.PI + 0.12} color="#2b7d80" />
      {/* Laptop, notes, water and cups */}
      <Box at={[-0.62, 0.985, 0.2]} size={[0.44, 0.02, 0.3]} color="#c9d0d5" rough={0.3} metal={0.6} />
      <Box at={[-0.62, 1.12, 0.04]} size={[0.44, 0.28, 0.018]} color="#c9d0d5" turn={[-0.24, 0, 0]} rough={0.3} metal={0.6} />
      <mesh position={[-0.62, 1.12, 0.052]} rotation={[-0.24, 0, 0]}>
        <planeGeometry args={[0.4, 0.24]} />
        <meshStandardMaterial color="#0f2a33" emissive="#38bdf8" emissiveIntensity={0.55} />
      </mesh>
      <Box at={[0.5, 0.982, 0.26]} size={[0.24, 0.012, 0.32]} color="#fffdf7" turn={[0, 0.3, 0]} />
      <Box at={[0.82, 0.982, -0.22]} size={[0.24, 0.012, 0.32]} color="#f7e2a1" turn={[0, -0.4, 0]} />
      <Rod at={[0.02, 1.1, -0.06]} r={0.05} r2={0.075} h={0.26} color="#8ed0dd" rough={0.12} metal={0.1} />
      <Rod at={[0.22, 1.02, 0.1]} r={0.045} r2={0.036} h={0.1} color="#fffaf0" metal={0} />
      <Rod at={[-0.18, 1.02, -0.24]} r={0.045} r2={0.036} h={0.1} color="#d9855d" metal={0} />
      {/* Arc lamp reaching over the table */}
      <group position={[-2.55, 0, -0.95]}>
        <Rod at={[0, 0.05, 0]} r={0.3} h={0.09} color="#efe9df" metal={0.1} />
        <mesh position={[1.25, 1.75, 0.42]} rotation={[0, -0.33, 0]} castShadow>
          <torusGeometry args={[1.32, 0.028, 8, 40, Math.PI]} />
          <meshStandardMaterial color={BRASS} roughness={0.3} metalness={0.7} />
        </mesh>
        <Rod at={[0, 0.9, 0]} r={0.028} h={1.72} color={BRASS} metal={0.7} />
        <mesh position={[2.5, 1.72, 0.85]} castShadow>
          <sphereGeometry args={[0.34, 26, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color={INK} roughness={0.4} metalness={0.3} side={THREE.DoubleSide} />
        </mesh>
        <Glow at={[2.5, 1.76, 0.85]} r={0.12} off={off} />
      </group>
    </group>
  );
}

function TableTennis() {
  return (
    <group position={[11.95, 0, -0.45]}>
      <RoundRug at={[0, 0.013, 0]} size={[2.75, 1.62]} a="#d9855d" b="#f4eadb" />
      <Box at={[0, 0.84, 0]} size={[3.1, 0.06, 1.62]} color="#1f6f78" rough={0.45} />
      <Box at={[0, 0.872, 0]} size={[3.1, 0.006, 0.028]} color="#ffffff" />
      {[-0.795, 0.795].map((z) => <Box key={z} at={[0, 0.872, z]} size={[3.1, 0.006, 0.032]} color="#ffffff" />)}
      {[-1.534, 1.534].map((x) => <Box key={x} at={[x, 0.872, 0]} size={[0.032, 0.006, 1.62]} color="#ffffff" />)}
      <Box at={[0, 0.955, 0]} size={[0.014, 0.16, 1.78]} color="#e9f1f2" rough={0.9} />
      <Box at={[0, 1.04, 0]} size={[0.024, 0.02, 1.78]} color="#ffffff" />
      {[[-1.2, -0.56], [1.2, -0.56], [-1.2, 0.56], [1.2, 0.56]].map(([x, z], i) => (
        <Box key={i} at={[x, 0.41, z]} size={[0.07, 0.8, 0.07]} color={OAK} />
      ))}
      <Box at={[0, 0.72, 0]} size={[2.4, 0.06, 0.07]} color={OAK} />
      {[[-0.95, 0.34, '#e2504a', 0.5], [1.0, -0.3, INK, -2.4]].map(([x, z, c, r], i) => (
        <group key={i} position={[x as number, 0.892, z as number]} rotation={[0, r as number, 0]}>
          <Rod at={[0, 0, 0]} r={0.12} h={0.024} color={c as string} metal={0} rough={0.8} />
          <Box at={[0, 0, 0.17]} size={[0.04, 0.026, 0.14]} color={DARK_OAK} />
        </group>
      ))}
      <mesh position={[-0.58, 0.915, 0.1]} castShadow>
        <sphereGeometry args={[0.035, 14, 10]} />
        <meshStandardMaterial color="#ffb547" roughness={0.5} />
      </mesh>
    </group>
  );
}

function Bookcase({ at, turn = 0, w = 2, h = 2.7, seed = 1 }: { at: V3; turn?: number; w?: number; h?: number; seed?: number }) {
  const shelves = Math.max(2, Math.round(h / 0.54));
  const step = (h - 0.12) / shelves;
  const books = useMemo(() => {
    const palette = ['#d9774f', '#1f6f78', '#f1e6d4', '#e2b04a', '#39495a', '#8d5a7b', '#6b9a7a', '#c9543f'];
    let n = seed * 7919;
    const rand = () => ((n = (n * 16807) % 2147483647) % 1000) / 1000;
    const out: Array<{ x: number; y: number; bw: number; bh: number; c: string; lean: number }> = [];
    for (let s = 0; s < shelves; s++) {
      let x = -w / 2 + 0.1;
      const stop = w / 2 - 0.12 - rand() * 0.55;
      while (x < stop) {
        const bw = 0.045 + rand() * 0.05;
        const bh = step * (0.55 + rand() * 0.27);
        out.push({ x: x + bw / 2, y: 0.09 + s * step + bh / 2, bw, bh, c: palette[Math.floor(rand() * palette.length)], lean: rand() > 0.93 ? 0.12 : 0 });
        x += bw + 0.006;
      }
    }
    return out;
  }, [seed, shelves, step, w]);
  return (
    <group position={at} rotation={[0, turn, 0]}>
      <Box at={[0, h / 2, -0.17]} size={[w, h, 0.04]} color="#c99f69" />
      {[-1, 1].map((s) => <Box key={s} at={[(s * w) / 2, h / 2, 0]} size={[0.06, h, 0.38]} color={OAK} />)}
      {Array.from({ length: shelves + 1 }, (_, i) => <Box key={i} at={[0, 0.06 + i * step, 0]} size={[w, 0.05, 0.38]} color={OAK} />)}
      {books.map((b, i) => <Box key={i} at={[b.x, b.y, 0]} size={[b.bw, b.bh, 0.25]} color={b.c} turn={[0, 0, b.lean]} rough={0.8} />)}
    </group>
  );
}

function Trophy({ at, s = 1 }: { at: V3; s?: number }) {
  return (
    <group position={at} scale={s}>
      <Box at={[0, 0.05, 0]} size={[0.18, 0.1, 0.18]} color="#33261c" />
      <Rod at={[0, 0.15, 0]} r={0.02} r2={0.045} h={0.12} color="#e6b84a" metal={0.85} rough={0.22} />
      <Rod at={[0, 0.3, 0]} r={0.11} r2={0.04} h={0.2} color="#e6b84a" metal={0.85} rough={0.22} />
      {[-1, 1].map((k) => (
        <mesh key={k} position={[k * 0.11, 0.31, 0]}>
          <torusGeometry args={[0.05, 0.012, 8, 18]} />
          <meshStandardMaterial color="#e6b84a" roughness={0.22} metalness={0.85} />
        </mesh>
      ))}
    </group>
  );
}

function Poster({ at, turn = 0, size, art }: { at: V3; turn?: number; size: [number, number]; art: number }) {
  const map = useOwnTexture(() => makePosterTexture(art), [art]);
  return (
    <group position={at} rotation={[0, turn, 0]}>
      <Box at={[0, 0, 0]} size={[size[0] + 0.12, size[1] + 0.12, 0.06]} color={OAK} />
      <mesh position={[0, 0, 0.034]}>
        <planeGeometry args={size} />
        <meshStandardMaterial map={map} roughness={0.7} />
      </mesh>
    </group>
  );
}

function BackWall() {
  const z = OFFICE.backWallZ + 0.36;
  return (
    <group>
      <Bookcase at={[-5.55, 0, z]} w={2.3} h={2.75} seed={3} />
      <Bookcase at={[5.55, 0, z]} w={2.3} h={2.75} seed={11} />
      <Plant position={[-5.0, 2.78, z]} scale={0.42} variant="bushy" potColor="#f4eee4" seed={21} />
      <Trophy at={[5.0, 2.78, z]} s={1.25} />
      <Trophy at={[5.55, 2.78, z]} s={0.95} />
      <Trophy at={[6.05, 2.78, z]} s={1.1} />
      <Poster at={[-7.78, 3.75, OFFICE.backWallZ + 0.17]} size={[1.15, 1.55]} art={0} />
      <Poster at={[7.78, 3.75, OFFICE.backWallZ + 0.17]} size={[1.15, 1.55]} art={1} />
      {/* Left return wall gallery */}
      <Poster at={[-15.1, 3.5, -8.1]} turn={Math.PI / 2} size={[1.3, 1.75]} art={2} />
      <Poster at={[-15.1, 3.95, -6.35]} turn={Math.PI / 2} size={[1.05, 0.8]} art={3} />
      <Poster at={[-15.1, 2.9, -6.35]} turn={Math.PI / 2} size={[1.05, 0.8]} art={4} />
      <Poster at={[-15.1, 3.5, -5.1]} turn={Math.PI / 2} size={[0.72, 1.4]} art={5} />
    </group>
  );
}

function Armchair({ at, turn, color, cushion }: { at: V3; turn: number; color: string; cushion: string }) {
  const part = (key: string, size: V3, pos: V3, c: string, rx = 0) => (
    <RoundedBox key={key} args={size} radius={0.09} smoothness={3} position={pos} rotation={[rx, 0, 0]} castShadow receiveShadow>
      <meshStandardMaterial color={c} roughness={0.92} />
    </RoundedBox>
  );
  return (
    <group position={at} rotation={[0, turn, 0]}>
      {part('base', [0.98, 0.26, 0.86], [0, 0.31, 0], color)}
      {part('seat', [0.68, 0.18, 0.68], [0, 0.49, 0.07], color)}
      {part('back', [0.98, 0.84, 0.22], [0, 0.76, -0.36], color, -0.14)}
      {part('armL', [0.2, 0.42, 0.82], [-0.44, 0.55, 0.02], color)}
      {part('armR', [0.2, 0.42, 0.82], [0.44, 0.55, 0.02], color)}
      {part('cushion', [0.44, 0.38, 0.16], [0, 0.76, -0.17], cushion, -0.25)}
      {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z], i) => <Rod key={i} at={[x * 0.38, 0.1, z * 0.32]} r={0.03} r2={0.02} h={0.2} color={DARK_OAK} metal={0} />)}
    </group>
  );
}

/** Front-right: two armchairs around the side table with a low bookcase behind. */
function ReadingNook() {
  return (
    <group>
      <RoundRug at={[11.85, 0.013, 7.15]} size={[2.35, 1.3]} a="#e2b04a" b="#f6eddd" />
      <Armchair at={[10.65, 0, 7.05]} turn={0.95} color="#2b7d80" cushion="#e2b04a" />
      <Armchair at={[13.1, 0, 7.05]} turn={-0.95} color="#d9855d" cushion="#f4ecdf" />
      <Bookcase at={[11.9, 0, 5.98]} w={1.9} h={1.18} seed={5} />
      <Books position={[11.4, 1.16, 5.98]} colors={['#2b7d80', '#f2eadc', '#d9855d']} rotation={0.2} />
      <Plant position={[12.55, 1.15, 5.98]} scale={0.4} variant="compact" potColor="#d89b76" seed={31} />
    </group>
  );
}

function BarStool({ at }: { at: V3 }) {
  return (
    <group position={at}>
      <Rod at={[0, 0.03, 0]} r={0.2} h={0.03} color={INK} />
      <Rod at={[0, 0.36, 0]} r={0.025} h={0.66} color={INK} />
      <Rod at={[0, 0.72, 0]} r={0.2} r2={0.18} h={0.09} color="#d9855d" metal={0} rough={0.8} />
    </group>
  );
}

/** A long trough of greenery that marks the edge of the floor. */
function Hedge({ at, w, seed }: { at: V3; w: number; seed: number }) {
  const tufts = useMemo(() => {
    let n = seed * 104729;
    const rand = () => ((n = (n * 16807) % 2147483647) % 1000) / 1000;
    return Array.from({ length: Math.round(w * 6) }, (_, i, all = Math.round(w * 6)) => ({
      x: -w / 2 + 0.14 + (i / (all - 1)) * (w - 0.28),
      z: (rand() - 0.5) * 0.14,
      r: 0.13 + rand() * 0.09,
      y: 0.55 + rand() * 0.1,
      c: ['#2f8f5b', '#3aa56a', '#26764c', '#5cbd84'][Math.floor(rand() * 4)],
      bloom: rand() > 0.74,
    }));
  }, [seed, w]);
  return (
    <group position={at}>
      <RoundedBox args={[w, 0.46, 0.42]} radius={0.05} smoothness={3} position={[0, 0.24, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#efe6d8" roughness={0.8} />
      </RoundedBox>
      {tufts.map((t, i) => (
        <group key={i}>
          <mesh position={[t.x, t.y, t.z]} castShadow>
            <icosahedronGeometry args={[t.r, 1]} />
            <meshStandardMaterial color={t.c} roughness={0.8} flatShading />
          </mesh>
          {t.bloom && (
            <mesh position={[t.x, t.y + t.r * 0.85, t.z + 0.06]}>
              <sphereGeometry args={[0.035, 8, 6]} />
              <meshStandardMaterial color={i % 2 ? '#ffd6c2' : '#ffc857'} roughness={0.6} />
            </mesh>
          )}
        </group>
      ))}
    </group>
  );
}

/** Warm bulbs strung between four posts over the break corner. */
function FestoonLights({ off = false }: { off?: boolean }) {
  const [l, r, back, front] = [OFFICE.breakXMin + 0.25, OFFICE.breakXMax - 0.25, OFFICE.floorFront + 0.35, OFFICE.breakFront - 0.3];
  const top = 3.35;
  const strings: Array<[V3, V3]> = [
    [[l, top, back], [r, top, front]],
    [[r, top, back], [l, top, front]],
    [[l, top, front], [r, top, front]],
  ];
  const wires = useMemo(
    () =>
      strings.map(([a, b]) => {
        const mid = new THREE.Vector3((a[0] + b[0]) / 2, top - 0.95, (a[2] + b[2]) / 2);
        const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(...a), mid, new THREE.Vector3(...b));
        return { tube: new THREE.TubeGeometry(curve, 26, 0.011, 5), bulbs: curve.getSpacedPoints(9).slice(1, -1) };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  return (
    <group>
      {[[l, back], [r, back], [l, front], [r, front]].map(([x, z], i) => (
        <group key={i}>
          <Rod at={[x, top / 2, z]} r={0.035} r2={0.045} h={top} color={DARK_OAK} metal={0} />
          <Rod at={[x, 0.06, z]} r={0.16} r2={0.19} h={0.12} color="#efe6d8" metal={0} />
        </group>
      ))}
      {wires.map((w, i) => (
        <group key={i}>
          <mesh geometry={w.tube}>
            <meshStandardMaterial color={INK} roughness={0.8} />
          </mesh>
          {w.bulbs.map((p, k) => <Glow key={k} at={[p.x, p.y - 0.07, p.z]} r={0.062} color="#ffcf86" power={1.9} off={off} />)}
        </group>
      ))}
    </group>
  );
}

/** Zones between and behind the desks; the same for every size of floor. */
export function OfficeZones({ off = false }: { off?: boolean }) {
  return (
    <>
      <MeetingCorner off={off} />
      <TableTennis />
      <BackWall />
    </>
  );
}

/**
 * Open kitchen along the front-left strip: fridge, counter with sink, hob and red kettle,
 * microwave, toaster, tiled backsplash, shelves with jars and a KITCHEN sign. Agents cook
 * snacks at the counter in the "snack" idle activity (world spot x -8.2, z 8.2 + row shift).
 */
function Kitchen({ off = false }: { off?: boolean }) {
  const tileTex = useOwnTexture(() => {
    const t = makeKitchenTileTexture();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(3.6, 1.35);
    t.needsUpdate = true;
    return t;
  }, []);
  const signTex = useOwnTexture(() => makeStickyLabelTexture('KITCHEN', '#fffbeb', '#b45309'), []);
  const counterX0 = -2.05;
  const counterX1 = 3.42;
  const counterW = counterX1 - counterX0;
  const counterCx = (counterX0 + counterX1) / 2;
  const cabinetDoors = [counterX0 + 0.46, counterX0 + 1.38, counterX0 + 2.3, counterX0 + 3.22, counterX0 + 4.14, counterX0 + 4.95];
  return (
    <group position={[-8.2, 0, 7.56]}>
      <RoundRug at={[0.25, 0.013, 0.62]} size={[1.45, 0.4]} a="#d9855d" b="#f4eadb" />
      {/* Tiled backsplash + top shelf */}
      <mesh position={[counterCx, 1.52, -0.33]}>
        <planeGeometry args={[counterW + 0.1, 1.18]} />
        <meshStandardMaterial map={tileTex} roughness={0.42} />
      </mesh>
      <Box at={[counterCx, 2.12, -0.24]} size={[counterW + 0.14, 0.06, 0.3]} color={OAK} />
      {/* Base cabinets, toe kick, countertop */}
      <Box at={[counterCx, 0.46, -0.02]} size={[counterW, 0.84, 0.54]} color="#f3ede2" rough={0.72} />
      <Box at={[counterCx, 0.045, 0.02]} size={[counterW - 0.06, 0.09, 0.44]} color={INK} rough={0.7} />
      <Box at={[counterCx, 0.905, 0.02]} size={[counterW + 0.08, 0.075, 0.64]} color={OAK} rough={0.42} />
      {cabinetDoors.map((x, i) => (
        <group key={x}>
          <Box at={[x, 0.48, 0.256]} size={[0.84, 0.7, 0.024]} color={i % 2 ? '#ece4d6' : '#f8f3ea'} rough={0.62} />
          <Rod at={[x + 0.28, 0.72, 0.285]} r={0.018} h={0.14} color={BRASS} metal={0.75} rough={0.28} />
        </group>
      ))}
      {[counterX0 + 0.92, counterX0 + 2.76].map((x) => (
        <group key={x}>
          <Box at={[x, 0.77, 0.258]} size={[0.82, 0.155, 0.022]} color="#ece4d6" rough={0.62} />
          <Rod at={[x, 0.77, 0.282]} r={0.016} h={0.18} color={BRASS} metal={0.75} rough={0.28} turn={[0, 0, Math.PI / 2]} />
        </group>
      ))}

      {/* Fridge at the left end */}
      <group position={[-2.96, 0, -0.02]}>
        <RoundedBox args={[0.88, 2.02, 0.62]} radius={0.055} smoothness={3} position={[0, 1.02, 0]} castShadow receiveShadow>
          <meshStandardMaterial color="#dfe5e8" roughness={0.3} metalness={0.55} />
        </RoundedBox>
        <RoundedBox args={[0.82, 0.86, 0.045]} radius={0.03} smoothness={2} position={[0, 1.5, 0.31]} castShadow>
          <meshStandardMaterial color="#e8edf0" roughness={0.28} metalness={0.5} />
        </RoundedBox>
        <RoundedBox args={[0.82, 0.82, 0.045]} radius={0.03} smoothness={2} position={[0, 0.57, 0.31]} castShadow>
          <meshStandardMaterial color="#e8edf0" roughness={0.28} metalness={0.5} />
        </RoundedBox>
        {[1.54, 0.62].map((y) => (
          <Rod key={y} at={[0.34, y, 0.36]} r={0.024} h={0.46} color="#9aa6ae" metal={0.8} rough={0.25} />
        ))}
        {/* Magnets, shopping note and a child's drawing */}
        <Box at={[-0.22, 1.64, 0.338]} size={[0.18, 0.015, 0.14]} color="#fbf7ee" turn={[0, 0, 0.08]} />
        <Box at={[-0.23, 1.62, 0.34]} size={[0.1, 0.012, 0.012]} color="#c2410c" turn={[0, 0, 0.08]} />
        <Box at={[-0.22, 1.58, 0.34]} size={[0.09, 0.012, 0.012]} color="#1d4ed8" turn={[0, 0, 0.08]} />
        <Box at={[0.1, 1.78, 0.338]} size={[0.07, 0.07, 0.02]} color="#f472b6" />
        <Box at={[-0.08, 1.9, 0.338]} size={[0.06, 0.06, 0.02]} color="#fbbf24" />
        <Box at={[0.18, 1.86, 0.338]} size={[0.065, 0.065, 0.02]} color="#34d399" />
        <Box at={[-0.36, 1.88, 0.338]} size={[0.055, 0.055, 0.02]} color="#38bdf8" />
        <Box at={[0.12, 0.92, 0.338]} size={[0.22, 0.3, 0.015]} color="#fffdf7" turn={[0, 0, -0.06]} />
        <Box at={[0.12, 0.98, 0.348]} size={[0.16, 0.04, 0.01]} color="#ef4444" turn={[0, 0, -0.06]} />
        <Box at={[0.12, 0.88, 0.348]} size={[0.16, 0.04, 0.01]} color="#0ea5e9" turn={[0, 0, -0.06]} />
        <Box at={[-0.28, 0.88, 0.338]} size={[0.06, 0.06, 0.02]} color="#f59e0b" />
        {/* Fridge top basket + cereal box */}
        <Box at={[0.12, 2.09, 0]} size={[0.44, 0.16, 0.38]} color="#d9855d" rough={0.8} />
        <Box at={[-0.2, 2.16, 0.02]} size={[0.16, 0.26, 0.08]} color="#facc15" turn={[0, 0, 0.1]} />
      </group>

      {/* Sink + brass faucet */}
      <group position={[-1.12, 0.945, 0.02]}>
        <Box at={[0, 0.005, 0.02]} size={[0.7, 0.02, 0.38]} color="#b9c4ca" rough={0.28} metal={0.65} />
        <Box at={[0, 0.012, 0.02]} size={[0.58, 0.012, 0.27]} color="#7f8d96" rough={0.35} metal={0.55} />
        <Rod at={[0, 0.16, -0.2]} r={0.022} h={0.32} color={BRASS} metal={0.8} rough={0.22} />
        <mesh position={[0, 0.33, -0.08]} rotation={[0, Math.PI / 2, 0]} castShadow>
          <torusGeometry args={[0.125, 0.022, 8, 18, Math.PI]} />
          <meshStandardMaterial color={BRASS} roughness={0.22} metalness={0.8} />
        </mesh>
        <Rod at={[0, 0.27, 0.045]} r={0.018} h={0.1} color={BRASS} metal={0.8} rough={0.22} />
        <Rod at={[0.14, 0.07, -0.21]} r={0.035} h={0.14} color="#84cc16" metal={0} />
        <Rod at={[-0.16, 0.11, -0.22]} r={0.035} r2={0.045} h={0.22} color="#f8fafc" metal={0} rough={0.4} />
      </group>

      {/* Hob, red kettle and a cutting board */}
      <group position={[0.34, 0.945, 0.02]}>
        <Box at={[0, 0.002, 0.01]} size={[0.86, 0.012, 0.44]} color="#111827" rough={0.22} metal={0.35} />
        {[[-0.22, -0.1, 0.09], [0.2, -0.1, 0.07], [-0.22, 0.11, 0.07], [0.2, 0.11, 0.09]].map(([x, z, r], i) => (
          <mesh key={i} position={[x, 0.012, z]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[r - 0.02, r, 22]} />
            <meshStandardMaterial color="#64748b" roughness={0.3} metalness={0.5} />
          </mesh>
        ))}
        <group position={[-0.2, 0.02, -0.1]}>
          <Rod at={[0, 0.12, 0]} r={0.1} r2={0.12} h={0.2} color="#dc2626" rough={0.3} metal={0.2} />
          <mesh position={[0, 0.24, 0]}><sphereGeometry args={[0.095, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshStandardMaterial color="#dc2626" roughness={0.3} metalness={0.2} /></mesh>
          <Box at={[0, 0.33, 0]} size={[0.16, 0.035, 0.04]} color={INK} rough={0.5} />
          <Rod at={[0.13, 0.19, 0.03]} r={0.025} r2={0.035} h={0.16} color="#b91c1c" turn={[0, 0, -0.8]} metal={0.2} />
          <mesh position={[0, 0.37, 0]}><sphereGeometry args={[0.02, 8, 6]} /><meshStandardMaterial color="#f1f5f9" roughness={0.4} /></mesh>
        </group>
      </group>
      <group position={[1.38, 0.955, 0.06]} rotation={[0, 0.25, 0]}>
        <Box at={[0, 0.015, 0]} size={[0.46, 0.03, 0.3]} color={DARK_OAK} rough={0.55} />
        <Box at={[-0.12, 0.065, 0.02]} size={[0.18, 0.07, 0.14]} color="#e8c07d" rough={0.72} />
        <Box at={[-0.12, 0.105, 0.02]} size={[0.14, 0.02, 0.1]} color="#b45309" rough={0.7} />
        <mesh position={[0.12, 0.075, -0.02]}><sphereGeometry args={[0.055, 12, 8]} /><meshStandardMaterial color="#ef4444" roughness={0.55} /></mesh>
        <mesh position={[0.13, 0.11, -0.02]}><sphereGeometry args={[0.018, 8, 6]} /><meshStandardMaterial color="#16a34a" roughness={0.7} /></mesh>
      </group>

      {/* Microwave + toaster + utensil crock */}
      <group position={[2.3, 1.11, -0.04]}>
        <RoundedBox args={[0.86, 0.44, 0.46]} radius={0.04} smoothness={2} castShadow>
          <meshStandardMaterial color="#2f3a42" roughness={0.4} metalness={0.35} />
        </RoundedBox>
        <Box at={[-0.08, 0, 0.236]} size={[0.56, 0.3, 0.015]} color="#0b1217" rough={0.2} metal={0.3} />
        <Box at={[-0.08, 0.01, 0.246]} size={[0.5, 0.24, 0.008]} color="#11262e" rough={0.2} />
        <Box at={[0.33, 0.03, 0.24]} size={[0.045, 0.32, 0.03]} color="#9aa6ae" rough={0.3} metal={0.7} />
        <Rod at={[0.3, 0.14, 0.238]} r={0.025} h={0.035} color="#e2e8f0" rough={0.3} metal={0.4} turn={[Math.PI / 2, 0, 0]} />
        <Box at={[0.33, -0.05, 0.244]} size={[0.08, 0.06, 0.01]} color="#5eead4" rough={0.3} />
      </group>
      <group position={[1.66, 0.955, 0.06]}>
        <RoundedBox args={[0.3, 0.22, 0.2]} radius={0.04} smoothness={2} position={[0, 0.11, 0]} castShadow>
          <meshStandardMaterial color="#cbd5e1" roughness={0.3} metalness={0.65} />
        </RoundedBox>
        <Box at={[-0.05, 0.2, 0]} size={[0.09, 0.025, 0.15]} color="#7a5539" rough={0.7} />
        <Box at={[0.07, 0.2, 0]} size={[0.09, 0.025, 0.15]} color="#7a5539" rough={0.7} />
      </group>
      <group position={[0.96, 0.95, 0.02]}>
        <Rod at={[0, 0.14, 0]} r={0.085} r2={0.07} h={0.28} color="#f1e4cf" rough={0.6} metal={0} />
        <Rod at={[-0.04, 0.38, 0]} r={0.016} h={0.28} color={DARK_OAK} turn={[0, 0, 0.14]} metal={0} />
        <Rod at={[0.03, 0.36, 0.02]} r={0.014} h={0.26} color="#9aa6ae" turn={[0.1, 0, -0.12]} metal={0.6} />
        <Rod at={[0, 0.35, -0.03]} r={0.015} h={0.25} color={DARK_OAK} turn={[-0.12, 0, 0]} metal={0} />
      </group>

      {/* Shelf with jars, bowls and a herb pot */}
      <group position={[2.05, 1.7, -0.16]}>
        <Box at={[0, 0, 0]} size={[2.35, 0.055, 0.26]} color={OAK} rough={0.5} />
        {[-0.95, -0.4, 0.15, 0.68, 0.95].map((x, i) => (
          <group key={x} position={[x, 0.16, 0]}>
            <Rod at={[0, 0, 0]} r={0.07} r2={0.065} h={0.22 + (i % 2) * 0.04} color={['#f8f5ee', '#e9a15b', '#bfd8c8', '#f5d6a0', '#d8b4fe'][i]} rough={0.5} metal={0} />
            <Box at={[0, 0.115 + (i % 2) * 0.02, 0]} size={[0.14, 0.04, 0.14]} color={DARK_OAK} rough={0.6} />
          </group>
        ))}
        <Rod at={[-0.68, 0.08, 0.02]} r={0.085} h={0.07} color="#fbf7ef" rough={0.4} metal={0} />
        <Rod at={[-0.68, 0.14, 0.02]} r={0.085} h={0.05} color="#e2b04a" rough={0.4} metal={0} />
        <Plant position={[0.42, 0.03, 0.02]} scale={0.42} variant="compact" potColor="#d89b76" seed={41} />
      </group>

      {/* Utensil rail, towel and KITCHEN sign */}
      <Box at={[-1.05, 1.38, -0.3]} size={[1.35, 0.035, 0.035]} color={BRASS} rough={0.3} metal={0.8} />
      {[-1.55, -1.2, -0.85, -0.55].map((x, i) => (
        <group key={x} position={[x, 1.28, -0.24]}>
          <Rod at={[0, 0.06, 0]} r={0.016} h={0.22} color="#aab3ba" rough={0.35} metal={0.6} />
          {i % 2 === 0 ? <Box at={[0, -0.08, 0.02]} size={[0.09, 0.14, 0.025]} color="#d7dde2" rough={0.35} metal={0.6} /> : <Rod at={[0, -0.07, 0]} r={0.07} h={0.03} color="#d7dde2" rough={0.35} metal={0.6} turn={[Math.PI / 2, 0, 0]} />}
        </group>
      ))}
      <Box at={[0.95, 0.68, 0.275]} size={[0.26, 0.42, 0.03]} color="#2b7d80" rough={0.9} />
      <Box at={[0.95, 0.88, 0.29]} size={[0.3, 0.05, 0.04]} color="#f1f5f9" rough={0.5} metal={0.2} />
      <mesh position={[2.08, 1.74, -0.31]}>
        <planeGeometry args={[0.86, 0.3]} />
        <meshBasicMaterial map={signTex} toneMapped={false} />
      </mesh>
      {/* Two small brass wall lights over the backsplash */}
      {[0.95, -1.05].map((x) => (
        <group key={x} position={[x, 2.06, -0.28]}>
          <Rod at={[0, 0, 0.06]} r={0.022} h={0.14} color={BRASS} metal={0.8} rough={0.25} turn={[Math.PI / 2, 0, 0]} />
          <mesh position={[0, 0.06, 0.16]}><coneGeometry args={[0.11, 0.12, 16, 1, true]} /><meshStandardMaterial color={BRASS} roughness={0.32} metalness={0.7} side={THREE.DoubleSide} /></mesh>
          <Glow at={[0, 0.015, 0.16]} r={0.05} color="#ffd9a0" power={1.5} off={off} />
        </group>
      ))}
    </group>
  );
}

/** Zones along the front edge. They are modelled for the ten-desk floor; the caller moves them forward for bigger ones. */
export function FrontZones({ off = false }: { off?: boolean }) {
  return (
    <>
      <Kitchen off={off} />
      <ReadingNook />
      <BarStool at={[-14.3, 0, 8.22]} />
      <BarStool at={[-13.1, 0, 8.22]} />
    </>
  );
}

export { FestoonLights };
