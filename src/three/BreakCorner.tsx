import { useMemo, useRef, useState, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import type { AgentDef } from '../types';
import { Hair, Headphones } from './Character';
import {
  BREAK_FURNITURE,
  samplePath,
  type BreakSpot,
  type Path2DData,
} from './layout';
import {
  makeRugTexture,
  makeSoftShadowTexture,
  makeStickyLabelTexture,
  makeVendingTexture,
} from './textures';

export type BreakState = {
  key: number;
  agent: AgentDef;
  spot: BreakSpot;
  startAt: number;
  walkMs: number;
  stayMs: number;
  returnMs: number;
  path: Path2DData;
  backPath: Path2DData;
};

/* ==========================================================================
   Furniture — water cooler, tea vending machine, lunch table, nap beanbag.
   ========================================================================== */

function ShadowBlob({ w, d, opacity = 0.4 }: { w: number; d: number; opacity?: number }) {
  const tex = useMemo(() => makeSoftShadowTexture(), []);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.019, 0.05]}>
      <planeGeometry args={[w, d]} />
      <meshBasicMaterial map={tex} transparent opacity={opacity} depthWrite={false} />
    </mesh>
  );
}

function WaterCooler({ position }: { position: [number, number, number] }) {
  const label = useMemo(() => makeStickyLabelTexture('WATER', '#e0f2fe', '#0369a1'), []);
  const bubbleRef = useRef<THREE.Mesh>(null);
  useFrame((state) => {
    const b = bubbleRef.current;
    if (!b) return;
    const p = (state.clock.elapsedTime * 0.34) % 1;
    b.position.y = 1.34 + p * 0.42;
    b.scale.setScalar(0.6 + Math.sin(p * Math.PI) * 0.5);
  });
  return (
    <group position={position}>
      <ShadowBlob w={1.35} d={1.25} />
      {/* Base cabinet */}
      <RoundedBox args={[0.62, 0.98, 0.56]} radius={0.07} smoothness={3} position={[0, 0.53, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#f5f7f8" roughness={0.42} metalness={0.08} />
      </RoundedBox>
      <mesh position={[0, 0.05, 0]}>
        <boxGeometry args={[0.56, 0.1, 0.5]} />
        <meshStandardMaterial color="#c9d4db" roughness={0.6} />
      </mesh>
      <RoundedBox args={[0.67, 0.075, 0.61]} radius={0.03} smoothness={2} position={[0, 1.035, 0]} castShadow>
        <meshStandardMaterial color="#e2e8ec" roughness={0.35} metalness={0.15} />
      </RoundedBox>
      {/* Front inset panel + label */}
      <mesh position={[0, 0.62, 0.283]}>
        <planeGeometry args={[0.48, 0.58]} />
        <meshStandardMaterial color="#eaf1f5" roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.78, 0.288]}>
        <planeGeometry args={[0.36, 0.135]} />
        <meshBasicMaterial map={label} toneMapped={false} />
      </mesh>
      {/* Taps (cold + hot) */}
      {[
        { x: -0.095, c: '#38bdf8' },
        { x: 0.095, c: '#fb7185' },
      ].map(({ x, c }) => (
        <group key={x} position={[x, 0.56, 0.3]}>
          <mesh position={[0, 0.06, 0]} castShadow>
            <boxGeometry args={[0.055, 0.085, 0.035]} />
            <meshStandardMaterial color="#cbd5dc" roughness={0.4} metalness={0.3} />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.03]} castShadow>
            <cylinderGeometry args={[0.025, 0.03, 0.075, 9]} />
            <meshStandardMaterial color={c} roughness={0.4} />
          </mesh>
        </group>
      ))}
      {/* Drip tray */}
      <RoundedBox args={[0.36, 0.035, 0.15]} radius={0.02} smoothness={2} position={[0, 0.42, 0.31]} castShadow>
        <meshStandardMaterial color="#cbd5dc" roughness={0.4} metalness={0.25} />
      </RoundedBox>
      {/* Bottle collar */}
      <mesh position={[0, 1.115, -0.03]} castShadow>
        <cylinderGeometry args={[0.225, 0.25, 0.11, 20]} />
        <meshStandardMaterial color="#e2e8ec" roughness={0.35} metalness={0.2} />
      </mesh>
      {/* Inverted water bottle */}
      <mesh position={[0, 1.47, -0.03]} castShadow>
        <cylinderGeometry args={[0.215, 0.215, 0.6, 22]} />
        <meshStandardMaterial color="#5cc8f2" roughness={0.12} metalness={0.05} transparent opacity={0.82} />
      </mesh>
      <mesh position={[0, 1.17, -0.03]}>
        <cylinderGeometry args={[0.1, 0.195, 0.14, 18]} />
        <meshStandardMaterial color="#7dd3fc" roughness={0.15} transparent opacity={0.86} />
      </mesh>
      <mesh position={[0, 1.77, -0.03]} scale={[1, 0.5, 1]}>
        <sphereGeometry args={[0.215, 20, 12]} />
        <meshStandardMaterial color="#7dd3fc" roughness={0.14} transparent opacity={0.8} />
      </mesh>
      <mesh position={[-0.125, 1.5, 0.075]}>
        <boxGeometry args={[0.035, 0.42, 0.02]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.42} />
      </mesh>
      {/* Water line + rising bubble */}
      <mesh position={[0, 1.38, -0.03]}>
        <cylinderGeometry args={[0.19, 0.19, 0.02, 20]} />
        <meshBasicMaterial color="#e0f7ff" transparent opacity={0.55} />
      </mesh>
      <mesh ref={bubbleRef} position={[0.05, 1.4, 0.14]}>
        <sphereGeometry args={[0.032, 8, 6]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.75} />
      </mesh>
    </group>
  );
}

function VendingMachine({ position }: { position: [number, number, number] }) {
  const sign = useMemo(() => makeVendingTexture(), []);
  const shadow = useMemo(() => makeSoftShadowTexture(), []);
  const rows = [
    ['#f97316', '#fbbf24', '#38bdf8', '#f472b6'],
    ['#34d399', '#f87171', '#facc15', '#a78bfa'],
    ['#fb7185', '#22d3ee', '#f59e0b', '#4ade80'],
  ];
  const blinkRef = useRef<THREE.Mesh>(null);
  useFrame((state) => {
    const b = blinkRef.current;
    if (b) {
      const m = b.material as THREE.MeshStandardMaterial;
      m.emissiveIntensity = 1.1 + Math.sin(state.clock.elapsedTime * 3.2) * 0.5;
    }
  });
  return (
    <group position={position}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.019, 0.12]}>
        <planeGeometry args={[1.75, 1.6]} />
        <meshBasicMaterial map={shadow} transparent opacity={0.42} depthWrite={false} />
      </mesh>
      {/* Body */}
      <RoundedBox args={[1.3, 2.1, 0.82]} radius={0.09} smoothness={3} position={[0, 1.07, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#14515b" roughness={0.42} metalness={0.25} />
      </RoundedBox>
      <RoundedBox args={[1.35, 0.12, 0.87]} radius={0.05} smoothness={2} position={[0, 2.13, 0]} castShadow>
        <meshStandardMaterial color="#0d3b44" roughness={0.4} metalness={0.3} />
      </RoundedBox>
      {[-0.5, 0.5].map((x) => (
        <mesh key={x} position={[x, 0.05, 0.26]} castShadow>
          <boxGeometry args={[0.14, 0.1, 0.16]} />
          <meshStandardMaterial color="#0b2c33" roughness={0.5} />
        </mesh>
      ))}
      {/* Illuminated sign */}
      <mesh position={[0, 1.945, 0.414]}>
        <planeGeometry args={[1.16, 0.22]} />
        <meshBasicMaterial map={sign} toneMapped={false} />
      </mesh>
      {/* Glass display window */}
      <RoundedBox args={[0.72, 1.3, 0.03]} radius={0.04} smoothness={2} position={[-0.22, 1.17, 0.405]}>
        <meshStandardMaterial color="#0b2c33" roughness={0.25} metalness={0.3} />
      </RoundedBox>
      <mesh position={[-0.22, 1.17, 0.423]}>
        <planeGeometry args={[0.64, 1.22]} />
        <meshStandardMaterial color="#dff8f4" emissive="#b8f3ea" emissiveIntensity={0.35} roughness={0.2} />
      </mesh>
      {rows.map((row, r) => (
        <group key={r} position={[-0.22, 1.61 - r * 0.4, 0]}>
          <mesh position={[0, -0.135, 0.429]}>
            <boxGeometry args={[0.62, 0.024, 0.02]} />
            <meshStandardMaterial color="#8fd0ca" roughness={0.3} metalness={0.3} />
          </mesh>
          {row.map((c, i) => (
            <group key={i} position={[-0.225 + i * 0.15, 0, 0.445]}>
              <mesh castShadow>
                <cylinderGeometry args={[0.045, 0.045, 0.16, 12]} />
                <meshStandardMaterial color={c} roughness={0.35} emissive={c} emissiveIntensity={0.18} />
              </mesh>
              <mesh position={[0, 0.082, 0]}>
                <cylinderGeometry args={[0.036, 0.042, 0.015, 12]} />
                <meshStandardMaterial color="#f8fafc" roughness={0.4} metalness={0.3} />
              </mesh>
            </group>
          ))}
        </group>
      ))}
      {/* Payment panel */}
      <RoundedBox args={[0.36, 1.26, 0.03]} radius={0.04} smoothness={2} position={[0.42, 1.17, 0.405]}>
        <meshStandardMaterial color="#0e3a43" roughness={0.35} metalness={0.2} />
      </RoundedBox>
      <mesh position={[0.42, 1.6, 0.425]}>
        <planeGeometry args={[0.26, 0.17]} />
        <meshStandardMaterial color="#062126" emissive="#5eead4" emissiveIntensity={0.55} roughness={0.2} />
      </mesh>
      {[0, 1, 2].map((r) =>
        [0, 1, 2].map((c) => (
          <mesh key={`${r}-${c}`} position={[0.35 + c * 0.07, 1.38 - r * 0.08, 0.428]}>
            <boxGeometry args={[0.045, 0.045, 0.015]} />
            <meshStandardMaterial
              color={(r + c) % 2 === 0 ? '#5eead4' : '#fbbf24'}
              emissive={(r + c) % 2 === 0 ? '#5eead4' : '#fbbf24'}
              emissiveIntensity={1.15}
              toneMapped={false}
            />
          </mesh>
        ))
      )}
      <mesh position={[0.42, 0.9, 0.426]}>
        <boxGeometry args={[0.21, 0.035, 0.02]} />
        <meshStandardMaterial color="#031418" roughness={0.4} />
      </mesh>
      <mesh ref={blinkRef} position={[0.42, 0.78, 0.425]}>
        <sphereGeometry args={[0.022, 10, 8]} />
        <meshStandardMaterial color="#5eead4" emissive="#5eead4" emissiveIntensity={1.3} toneMapped={false} />
      </mesh>
      {/* Dispensing flap */}
      <RoundedBox args={[0.8, 0.3, 0.05]} radius={0.03} smoothness={2} position={[-0.06, 0.37, 0.405]}>
        <meshStandardMaterial color="#0a262c" roughness={0.5} />
      </RoundedBox>
      <mesh position={[-0.06, 0.37, 0.435]}>
        <planeGeometry args={[0.72, 0.22]} />
        <meshStandardMaterial color="#06191d" roughness={0.6} />
      </mesh>
    </group>
  );
}

function LunchTable({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      <ShadowBlob w={2.2} d={2.0} />
      {/* Pedestal table */}
      <mesh position={[0, 0.785, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.67, 0.67, 0.065, 34]} />
        <meshStandardMaterial color="#d9b07a" roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.745, 0]}>
        <cylinderGeometry args={[0.6, 0.6, 0.03, 34]} />
        <meshStandardMaterial color="#bf9361" roughness={0.55} />
      </mesh>
      <mesh position={[0, 0.38, 0]} castShadow>
        <cylinderGeometry args={[0.06, 0.085, 0.7, 12]} />
        <meshStandardMaterial color="#f1f2f3" roughness={0.4} metalness={0.25} />
      </mesh>
      <mesh position={[0, 0.04, 0]} castShadow>
        <cylinderGeometry args={[0.3, 0.34, 0.06, 20]} />
        <meshStandardMaterial color="#e6e9eb" roughness={0.45} metalness={0.25} />
      </mesh>
      {/* Stool where the lunching agent sits (right side, facing the table) */}
      <group position={[1.03, 0, 0]}>
        <mesh position={[0, 0.6, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.27, 0.25, 0.085, 20]} />
          <meshStandardMaterial color="#d9855d" roughness={0.72} />
        </mesh>
        <mesh position={[0, 0.3, 0]} castShadow>
          <cylinderGeometry args={[0.035, 0.045, 0.56, 8]} />
          <meshStandardMaterial color="#f1f2f3" roughness={0.4} metalness={0.3} />
        </mesh>
        <mesh position={[0, 0.03, 0]} castShadow>
          <cylinderGeometry args={[0.19, 0.22, 0.045, 16]} />
          <meshStandardMaterial color="#d5dadd" roughness={0.4} metalness={0.3} />
        </mesh>
      </group>
      {/* Plate with sandwich */}
      <group position={[-0.2, 0.82, 0.17]}>
        <mesh castShadow>
          <cylinderGeometry args={[0.17, 0.14, 0.025, 22]} />
          <meshStandardMaterial color="#fbfaf6" roughness={0.35} />
        </mesh>
        <group position={[0, 0.05, 0]} rotation={[0, 0.55, 0]}>
          <RoundedBox args={[0.22, 0.035, 0.2]} radius={0.015} smoothness={2} castShadow>
            <meshStandardMaterial color="#e8c07d" roughness={0.75} />
          </RoundedBox>
          <mesh position={[0, 0.03, 0]}>
            <boxGeometry args={[0.2, 0.03, 0.18]} />
            <meshStandardMaterial color="#65a30d" roughness={0.7} />
          </mesh>
          <mesh position={[0.02, 0.03, 0.02]}>
            <boxGeometry args={[0.15, 0.034, 0.14]} />
            <meshStandardMaterial color="#ef4444" roughness={0.65} />
          </mesh>
          <RoundedBox args={[0.22, 0.035, 0.2]} radius={0.015} smoothness={2} position={[0, 0.06, 0]} castShadow>
            <meshStandardMaterial color="#edc988" roughness={0.75} />
          </RoundedBox>
        </group>
      </group>
      {/* Fruit bowl plate */}
      <group position={[0.2, 0.82, -0.22]}>
        <mesh castShadow>
          <cylinderGeometry args={[0.17, 0.13, 0.03, 22]} />
          <meshStandardMaterial color="#fbfaf6" roughness={0.35} />
        </mesh>
        {[
          ['#f97316', -0.06, 0.05, 0.06],
          ['#ef4444', 0.04, 0.04, 0.055],
          ['#84cc16', 0.0, -0.05, 0.06],
          ['#facc15', 0.07, -0.04, 0.05],
        ].map(([c, x, z, r], i) => (
          <mesh key={i} position={[Number(x), 0.07, Number(z)]} castShadow>
            <sphereGeometry args={[Number(r), 12, 9]} />
            <meshStandardMaterial color={String(c)} roughness={0.6} />
          </mesh>
        ))}
      </group>
      {/* Drinks */}
      {[
        [-0.42, 0.28, '#fbbf24'],
        [0.38, 0.26, '#fb923c'],
      ].map(([x, z, c], i) => (
        <group key={i} position={[Number(x), 0.82, Number(z)]}>
          <mesh position={[0, 0.08, 0]} castShadow>
            <cylinderGeometry args={[0.052, 0.042, 0.16, 12]} />
            <meshStandardMaterial color={String(c)} roughness={0.25} transparent opacity={0.86} />
          </mesh>
          <mesh position={[0, 0.15, 0]}>
            <cylinderGeometry args={[0.04, 0.04, 0.02, 12]} />
            <meshStandardMaterial color="#fff7ed" roughness={0.3} transparent opacity={0.8} />
          </mesh>
        </group>
      ))}
      {/* Napkin holder + tiny vase */}
      <mesh position={[0, 0.835, 0.44]} rotation={[0, 0.3, 0]} castShadow>
        <boxGeometry args={[0.16, 0.06, 0.12]} />
        <meshStandardMaterial color="#f4f1ea" roughness={0.7} />
      </mesh>
      <group position={[-0.04, 0.82, -0.42]}>
        <mesh position={[0, 0.09, 0]} castShadow>
          <cylinderGeometry args={[0.055, 0.075, 0.18, 12]} />
          <meshStandardMaterial color="#fbf7ef" roughness={0.35} />
        </mesh>
        <mesh position={[0.02, 0.26, 0]} rotation={[0.2, 0, 0.25]}>
          <cylinderGeometry args={[0.012, 0.015, 0.2, 5]} />
          <meshStandardMaterial color="#3a8a5c" roughness={0.8} />
        </mesh>
        <mesh position={[0.06, 0.34, 0.02]} scale={[0.1, 0.08, 0.1]}>
          <icosahedronGeometry args={[0.5, 1]} />
          <meshStandardMaterial color="#f472b6" roughness={0.7} flatShading />
        </mesh>
        <mesh position={[-0.04, 0.32, -0.02]} scale={[0.09, 0.075, 0.09]}>
          <icosahedronGeometry args={[0.5, 1]} />
          <meshStandardMaterial color="#fbbf24" roughness={0.7} flatShading />
        </mesh>
      </group>
    </group>
  );
}

function NapBeanbag({ position, rotation }: { position: [number, number, number]; rotation: number }) {
  const shadowTex = useMemo(() => makeSoftShadowTexture(), []);
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.019, 0.02]}>
        <planeGeometry args={[2.1, 2.1]} />
        <meshBasicMaterial map={shadowTex} transparent opacity={0.42} depthWrite={false} />
      </mesh>
      {/* Base cushion */}
      <mesh position={[0, 0.2, 0.06]} scale={[1.0, 0.42, 0.94]} castShadow receiveShadow>
        <sphereGeometry args={[0.84, 26, 18]} />
        <meshStandardMaterial color="#f0b24a" roughness={0.9} />
      </mesh>
      {/* Back rest (head rests here) */}
      <mesh position={[0, 0.52, -0.42]} scale={[0.95, 0.8, 0.5]} rotation={[-0.36, 0, 0]} castShadow>
        <sphereGeometry args={[0.78, 26, 18]} />
        <meshStandardMaterial color="#e39a36" roughness={0.92} />
      </mesh>
      {/* Arm rolls */}
      {[-0.64, 0.64].map((x) => (
        <mesh key={x} position={[x, 0.3, -0.02]} scale={[0.42, 0.5, 0.84]} castShadow>
          <sphereGeometry args={[0.62, 20, 14]} />
          <meshStandardMaterial color="#f4bd5e" roughness={0.9} />
        </mesh>
      ))}
      <mesh position={[0, 0.59, 0.06]}>
        <sphereGeometry args={[0.07, 10, 8]} />
        <meshStandardMaterial color="#d98529" roughness={0.82} />
      </mesh>
      {/* Throw pillow */}
      <RoundedBox args={[0.38, 0.36, 0.14]} radius={0.12} smoothness={3} position={[-0.46, 0.56, -0.24]} rotation={[-0.55, 0.3, 0.2]} castShadow>
        <meshStandardMaterial color="#2b7d80" roughness={0.86} />
      </RoundedBox>
    </group>
  );
}

/** The front-left break corner: rug, water cooler, vending machine, lunch table and nap beanbag. */
export function BreakCorner() {
  const rugTex = useMemo(() => makeRugTexture(), []);
  const f = BREAK_FURNITURE;
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[f.rug.x, 0.012, f.rug.z]} receiveShadow>
        <planeGeometry args={[f.rug.w, f.rug.d]} />
        <meshStandardMaterial map={rugTex} roughness={0.97} />
      </mesh>
      <WaterCooler position={[f.waterCooler.x, 0, f.waterCooler.z]} />
      <VendingMachine position={[f.vending.x, 0, f.vending.z]} />
      <LunchTable position={[f.lunchTable.x, 0, f.lunchTable.z]} />
      <NapBeanbag position={[f.beanbag.x, 0, f.beanbag.z]} rotation={f.beanbag.rot} />
    </group>
  );
}

/* ==========================================================================
   BreakWalker — a standing/walking version of a specialist who leaves the desk
   for water, tea from the vending machine, lunch or a nap, then walks back.
   ========================================================================== */

const HEAD_Y = 1.04;

type WalkerPhase = 'walk' | 'doing' | 'return';

type BreakWalkerProps = {
  item: BreakState;
  showOverlays: boolean;
  portal: RefObject<HTMLElement | null>;
  onFinish: (agentId: string) => void;
  onSelect: (agentId: string) => void;
};

function damp(current: number, target: number, lambda: number, dt: number) {
  return THREE.MathUtils.damp(current, target, lambda, dt);
}

function BreakWalker({ item, showOverlays, portal, onFinish, onSelect }: BreakWalkerProps) {
  const { agent, spot } = item;
  const a = agent.appearance;
  const phaseOf = useMemo(() => (agent.row * 7 + agent.col * 3) % 6, [agent.row, agent.col]);
  const shadowTex = useMemo(() => makeSoftShadowTexture(), []);

  const rootRef = useRef<THREE.Group>(null);
  const poseRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const eyesRef = useRef<THREE.Group>(null);
  const legLRef = useRef<THREE.Group>(null);
  const legRRef = useRef<THREE.Group>(null);
  const armLRef = useRef<THREE.Group>(null);
  const armRRef = useRef<THREE.Group>(null);
  const foreLRef = useRef<THREE.Group>(null);
  const foreRRef = useRef<THREE.Group>(null);
  const steamRef = useRef<THREE.Group>(null);
  const doneRef = useRef(false);
  const phaseRef = useRef<WalkerPhase>('walk');
  const [phase, setPhase] = useState<WalkerPhase>('walk');

  const skinShade = useMemo(() => {
    const c = new THREE.Color(a.skin);
    c.multiplyScalar(0.86);
    return `#${c.getHexString()}`;
  }, [a.skin]);
  const headphoneColor = a.headphonesColor || '#2b3742';

  useFrame((state, delta) => {
    const now = Date.now();
    const t = state.clock.elapsedTime;
    const ph = phaseOf;
    const elapsed = now - item.startAt;
    const walkEnd = item.walkMs;
    const stayEnd = walkEnd + item.stayMs;
    const total = stayEnd + item.returnMs;

    if (elapsed >= total) {
      if (!doneRef.current) {
        doneRef.current = true;
        onFinish(item.agent.id);
      }
      return;
    }

    let x: number;
    let z: number;
    let targetRot: number;
    let nextPhase: WalkerPhase;
    if (elapsed < walkEnd) {
      nextPhase = 'walk';
      const s = samplePath(item.path, elapsed / item.walkMs);
      x = s.x;
      z = s.z;
      targetRot = s.heading;
    } else if (elapsed < stayEnd) {
      nextPhase = 'doing';
      x = spot.x;
      z = spot.z;
      targetRot = spot.rot;
    } else {
      nextPhase = 'return';
      const s = samplePath(item.backPath, (elapsed - stayEnd) / item.returnMs);
      x = s.x;
      z = s.z;
      targetRot = s.heading;
    }
    if (phaseRef.current !== nextPhase) {
      phaseRef.current = nextPhase;
      setPhase(nextPhase);
    }

    const root = rootRef.current;
    if (root) {
      root.position.x = x;
      root.position.z = z;
      const diff = Math.atan2(Math.sin(targetRot - root.rotation.y), Math.cos(targetRot - root.rotation.y));
      root.rotation.y += diff * Math.min(1, delta * (nextPhase === 'doing' ? 7 : 9));
    }

    const doing = nextPhase === 'doing';
    const walking = !doing;
    const speed = 8.6;
    const cycle = t * speed + ph;
    const bob = Math.abs(Math.sin(cycle)) * 0.035;

    // Defaults: relaxed standing / walking pose.
    let poseY = 0;
    let poseZ = 0;
    let poseRX = 0;
    let bodyRX = 0.025;
    let legLx = walking ? Math.sin(cycle) * 0.56 : 0;
    let legRx = walking ? -Math.sin(cycle) * 0.56 : 0;
    let armLx = walking ? -Math.sin(cycle) * 0.46 : 0.04;
    let armRx = walking ? Math.sin(cycle) * 0.46 : -0.2;
    let armLz = 0.09;
    let armRz = -0.09;
    let foreLx = walking ? -0.3 - Math.max(0, -Math.sin(cycle)) * 0.25 : -0.24;
    let foreRx = walking ? -0.55 - Math.max(0, Math.sin(cycle)) * 0.2 : -0.55;
    let headRX = walking ? 0.02 + Math.sin(cycle) * 0.012 : 0.02;
    let headRY = walking ? Math.sin(t * 0.7 + ph) * 0.12 : 0;
    let headZ = 0;
    let eyeY = 1;
    let bodyY = 0.86 + (walking ? bob : 0);

    const cyc = (t * 0.36 + ph * 0.13) % 1;
    const lift = cyc < 0.32 ? Math.sin((cyc / 0.32) * Math.PI) : 0;

    if (doing) {
      if (spot.pose === 'sit') {
        // Lunch at the table: sitting on the stool, sandwich lifted for a bite now and then.
        poseY = -0.305;
        bodyRX = 0.1;
        legLx = -1.42;
        legRx = -1.42;
        armLx = -0.62;
        foreLx = -0.92;
        armRx = -0.58 - lift * 0.72;
        foreRx = -1.02 - lift * 0.86;
        armLz = 0.13;
        armRz = -0.13;
        headRX = 0.04 - lift * 0.06 + Math.sin(t * 5.2 + ph) * (lift > 0.15 ? 0.025 : 0);
        headRY = Math.sin(t * 0.55 + ph) * 0.14;
        eyeY = Math.sin(t * 0.8 + ph) > 0.965 ? 0.14 : 1;
      } else if (spot.pose === 'nap') {
        // Power nap: lounging back on the beanbag, legs stretched out, eyes closed, slow breathing.
        const breathe = Math.sin(t * 1.25 + ph);
        // The pose group pivots at the feet, so reclining swings the hips back into the backrest;
        // poseZ brings them forward again so the hips rest on the cushion and the head on the backrest.
        poseY = -0.01 + breathe * 0.012;
        poseZ = 0.79;
        poseRX = -0.75 + breathe * 0.01;
        bodyRX = 0;
        legLx = -0.63;
        legRx = -0.5 + Math.sin(t * 0.9 + ph) * 0.02;
        armLx = -0.15;
        armRx = -0.1;
        armLz = -0.38;
        armRz = 0.38;
        foreLx = -0.45;
        foreRx = -0.4;
        headRX = 0.2 + breathe * 0.02;
        headRY = 0.28;
        headZ = Math.sin(t * 0.7 + ph) * 0.05;
        eyeY = 0.09;
      } else {
        // Standing at the water cooler or vending machine, sipping from a cup/mug.
        poseY = Math.sin(t * 0.9 + ph) * 0.008;
        bodyRX = 0.02 + Math.sin(t * 0.8 + ph) * 0.015;
        legLx = 0.02;
        legRx = -0.02;
        armLx = 0.06;
        foreLx = -0.2;
        armRx = -0.24 - lift * 0.9;
        foreRx = -0.42 - lift * 1.58;
        armLz = 0.1;
        armRz = -0.1;
        headRX = 0.03 - lift * 0.1 + Math.sin(t * 0.9 + ph) * 0.015;
        headRY = spot.kind === 'tea' ? Math.sin(t * 0.5 + ph) * 0.1 : Math.sin(t * 0.4 + ph) * 0.05;
        headZ = Math.sin(t * 0.8 + ph) * 0.02;
        eyeY = Math.sin(t * 0.75 + ph) > 0.97 ? 0.14 : 1;
      }
    }

    if (poseRef.current) {
      poseRef.current.position.y = damp(poseRef.current.position.y, poseY, nextPhase === 'walk' || nextPhase === 'return' ? 30 : 7, delta);
      poseRef.current.position.z = damp(poseRef.current.position.z, poseZ, 7, delta);
      poseRef.current.rotation.x = damp(poseRef.current.rotation.x, poseRX, 7, delta);
    }
    if (bodyRef.current) {
      bodyRef.current.position.y = bodyY;
      bodyRef.current.rotation.x = damp(bodyRef.current.rotation.x, bodyRX, 6, delta);
    }
    if (legLRef.current) legLRef.current.rotation.x = damp(legLRef.current.rotation.x, legLx, 22, delta);
    if (legRRef.current) legRRef.current.rotation.x = damp(legRRef.current.rotation.x, legRx, 22, delta);
    if (armLRef.current) {
      armLRef.current.rotation.x = damp(armLRef.current.rotation.x, armLx, 14, delta);
      armLRef.current.rotation.z = damp(armLRef.current.rotation.z, armLz, 10, delta);
    }
    if (armRRef.current) {
      armRRef.current.rotation.x = damp(armRRef.current.rotation.x, armRx, 14, delta);
      armRRef.current.rotation.z = damp(armRRef.current.rotation.z, armRz, 10, delta);
    }
    if (foreLRef.current) foreLRef.current.rotation.x = damp(foreLRef.current.rotation.x, foreLx, 14, delta);
    if (foreRRef.current) foreRRef.current.rotation.x = damp(foreRRef.current.rotation.x, foreRx, 14, delta);
    if (headRef.current) {
      headRef.current.rotation.x = damp(headRef.current.rotation.x, headRX, 8, delta);
      headRef.current.rotation.y = damp(headRef.current.rotation.y, headRY, 8, delta);
      headRef.current.rotation.z = damp(headRef.current.rotation.z, headZ, 8, delta);
      headRef.current.position.y = HEAD_Y + (doing ? Math.sin(t * 1.6 + ph) * 0.005 : Math.sin(cycle * 2) * 0.008);
    }
    if (eyesRef.current) {
      const blink = doing && spot.pose === 'nap' ? 0.09 : eyeY;
      eyesRef.current.scale.y = damp(eyesRef.current.scale.y, blink, 18, delta);
    }
    if (steamRef.current) {
      steamRef.current.children.forEach((child, i) => {
        const p = (t * 0.55 + i / 3) % 1;
        child.position.y = 0.14 + p * 0.3;
        child.position.x = Math.sin(p * 6.3 + i * 2) * 0.03;
        child.scale.setScalar(0.55 + p * 0.9);
        const mat = (child as THREE.Mesh).material as THREE.MeshBasicMaterial;
        mat.opacity = Math.sin(p * Math.PI) * 0.72;
      });
    }
  });

  const bubbleLabel =
    phase === 'doing'
      ? `${agent.firstName} · ${spot.bubble}`
      : phase === 'walk'
        ? `${agent.firstName} · heading to ${spot.place}`
        : `${agent.firstName} · heading back to desk`;

  const start = item.path.points[0] || [spot.x, spot.z];

  return (
    <group
      ref={rootRef}
      position={[start[0], 0, start[1]]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(agent.id);
      }}
    >
      {/* Soft contact shadow */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.024, 0]}>
        <planeGeometry args={[1.35, 1.35]} />
        <meshBasicMaterial map={shadowTex} transparent opacity={0.44} depthWrite={false} />
      </mesh>

      <group ref={poseRef}>
        {/* ---------- Legs ---------- */}
        {[
          { side: -1, ref: legLRef },
          { side: 1, ref: legRRef },
        ].map(({ side, ref }) => (
          <group key={side} ref={ref} position={[side * 0.17, 0.86, 0]}>
            <mesh position={[0, -0.2, 0]} castShadow>
              <cylinderGeometry args={[0.125, 0.105, 0.44, 9]} />
              <meshStandardMaterial color={a.pants} roughness={0.86} />
            </mesh>
            <mesh position={[0, -0.6, 0]} castShadow>
              <cylinderGeometry args={[0.1, 0.088, 0.4, 9]} />
              <meshStandardMaterial color={a.pants} roughness={0.88} />
            </mesh>
            <RoundedBox args={[0.2, 0.115, 0.36]} radius={0.055} smoothness={2} position={[0, -0.8, 0.07]} castShadow>
              <meshStandardMaterial color="#f1ede6" roughness={0.7} />
            </RoundedBox>
          </group>
        ))}

        {/* ---------- Torso + head + arms (pivots at hips) ---------- */}
        <group ref={bodyRef} position={[0, 0.86, 0]}>
          <RoundedBox args={[0.68, 0.72, 0.42]} radius={0.17} smoothness={4} position={[0, 0.36, 0]} castShadow>
            <meshStandardMaterial color={a.outfit} roughness={0.84} />
          </RoundedBox>
          {a.hoodie ? (
            <>
              <RoundedBox args={[0.42, 0.18, 0.24]} radius={0.08} smoothness={3} position={[0, 0.67, -0.18]} castShadow>
                <meshStandardMaterial color={a.outfitAlt} roughness={0.86} />
              </RoundedBox>
              <RoundedBox args={[0.28, 0.15, 0.04]} radius={0.03} smoothness={2} position={[0, 0.2, 0.206]}>
                <meshStandardMaterial color={a.outfitAlt} roughness={0.88} />
              </RoundedBox>
              {[-0.07, 0.07].map((x) => (
                <mesh key={x} position={[x, 0.5, 0.218]} rotation={[0, 0, x > 0 ? -0.12 : 0.12]}>
                  <cylinderGeometry args={[0.012, 0.012, 0.23, 5]} />
                  <meshStandardMaterial color="#f5efe4" roughness={0.7} />
                </mesh>
              ))}
            </>
          ) : (
            <RoundedBox args={[0.25, 0.07, 0.29]} radius={0.035} smoothness={2} position={[0, 0.69, 0.01]} castShadow>
              <meshStandardMaterial color={a.outfitAlt} roughness={0.8} />
            </RoundedBox>
          )}
          {!a.hoodie && (
            <mesh position={[0, 0.44, 0.212]}>
              <boxGeometry args={[0.03, 0.37, 0.02]} />
              <meshStandardMaterial color={a.outfitAlt} roughness={0.8} />
            </mesh>
          )}
          {a.lanyard && (
            <group>
              {[-0.11, 0.11].map((x) => (
                <mesh key={x} position={[x * 0.82, 0.58, 0.218]} rotation={[0, 0, x > 0 ? -0.1 : 0.1]}>
                  <boxGeometry args={[0.026, 0.3, 0.015]} />
                  <meshStandardMaterial color={a.accent} roughness={0.55} />
                </mesh>
              ))}
              <RoundedBox args={[0.13, 0.16, 0.024]} radius={0.02} smoothness={2} position={[0, 0.4, 0.223]}>
                <meshStandardMaterial color="#fbf8f2" roughness={0.5} />
              </RoundedBox>
              <mesh position={[0, 0.4, 0.238]}>
                <boxGeometry args={[0.085, 0.026, 0.008]} />
                <meshStandardMaterial color={a.accent} roughness={0.5} />
              </mesh>
            </group>
          )}

          {/* Neck */}
          <mesh position={[0, 0.77, 0.02]} castShadow>
            <cylinderGeometry args={[0.105, 0.118, 0.17, 10]} />
            <meshStandardMaterial color={skinShade} roughness={0.8} />
          </mesh>

          {/* Head */}
          <group ref={headRef} position={[0, HEAD_Y, 0.035]}>
            <mesh castShadow>
              <icosahedronGeometry args={[0.325, 2]} />
              <meshStandardMaterial color={a.skin} roughness={0.78} flatShading />
            </mesh>
            {[-0.325, 0.325].map((x) => (
              <mesh key={x} position={[x, -0.015, 0]} scale={[0.5, 1, 0.82]}>
                <sphereGeometry args={[0.085, 8, 6]} />
                <meshStandardMaterial color={skinShade} roughness={0.82} flatShading />
              </mesh>
            ))}
            <group ref={eyesRef}>
              {[-0.118, 0.118].map((x) => (
                <group key={x} position={[x, 0.025, 0.287]}>
                  <mesh>
                    <sphereGeometry args={[0.047, 10, 8]} />
                    <meshStandardMaterial color="#1d1b22" roughness={0.22} />
                  </mesh>
                  <mesh position={[0.014, 0.017, 0.036]}>
                    <sphereGeometry args={[0.014, 6, 5]} />
                    <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={0.5} roughness={0.2} />
                  </mesh>
                </group>
              ))}
            </group>
            {[-0.118, 0.118].map((x) => (
              <mesh key={x} position={[x, 0.132, 0.288]} rotation={[0, 0, x > 0 ? -0.1 : 0.1]}>
                <boxGeometry args={[0.095, 0.024, 0.025]} />
                <meshStandardMaterial color={a.hair} roughness={0.85} />
              </mesh>
            ))}
            <mesh position={[0, -0.035, 0.327]} rotation={[Math.PI / 2, 0, 0]} scale={[0.8, 1, 0.75]} castShadow>
              <coneGeometry args={[0.052, 0.115, 4]} />
              <meshStandardMaterial color={skinShade} roughness={0.8} flatShading />
            </mesh>
            <mesh position={[0, -0.142, 0.302]} scale={[1, 0.4, 0.5]}>
              <sphereGeometry args={[0.086, 12, 8]} />
              <meshStandardMaterial color="#7d4039" roughness={0.65} />
            </mesh>
            {a.glasses && (
              <group>
                {[-0.118, 0.118].map((x) => (
                  <mesh key={x} position={[x, 0.025, 0.315]}>
                    <torusGeometry args={[0.086, 0.016, 6, 20]} />
                    <meshStandardMaterial color="#1c242c" roughness={0.4} metalness={0.3} />
                  </mesh>
                ))}
                <mesh position={[0, 0.032, 0.322]}>
                  <boxGeometry args={[0.07, 0.018, 0.018]} />
                  <meshStandardMaterial color="#1c242c" roughness={0.4} metalness={0.3} />
                </mesh>
                {[-0.2, 0.2].map((x) => (
                  <mesh key={x} position={[x, 0.03, 0.2]} rotation={[0, Math.PI / 2, 0]}>
                    <boxGeometry args={[0.03, 0.02, 0.24]} />
                    <meshStandardMaterial color="#1c242c" roughness={0.4} metalness={0.3} />
                  </mesh>
                ))}
              </group>
            )}
            {a.beard && (
              <group>
                <RoundedBox args={[0.3, 0.14, 0.17]} radius={0.06} smoothness={3} position={[0, -0.265, 0.17]} castShadow>
                  <meshStandardMaterial color={a.hair} roughness={0.9} />
                </RoundedBox>
                <mesh position={[0, -0.075, 0.312]}>
                  <boxGeometry args={[0.16, 0.038, 0.035]} />
                  <meshStandardMaterial color={a.hair} roughness={0.9} />
                </mesh>
                {[-0.295, 0.295].map((x) => (
                  <mesh key={x} position={[x, -0.12, 0.1]}>
                    <boxGeometry args={[0.055, 0.26, 0.17]} />
                    <meshStandardMaterial color={a.hair} roughness={0.9} />
                  </mesh>
                ))}
              </group>
            )}
            <Hair style={a.hairStyle} color={a.hair} />
            {a.cap && (
              <group rotation={[-0.06, 0, 0]}>
                <mesh position={[0, 0.255, 0.01]} castShadow>
                  <cylinderGeometry args={[0.29, 0.335, 0.16, 14]} />
                  <meshStandardMaterial color={a.outfitAlt} roughness={0.82} flatShading />
                </mesh>
                <mesh position={[0, 0.335, 0]} castShadow>
                  <sphereGeometry args={[0.295, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.42]} />
                  <meshStandardMaterial color={a.outfitAlt} roughness={0.82} flatShading />
                </mesh>
                <RoundedBox args={[0.5, 0.045, 0.3]} radius={0.06} smoothness={2} position={[0, 0.195, 0.3]} castShadow>
                  <meshStandardMaterial color={a.outfitAlt} roughness={0.84} />
                </RoundedBox>
              </group>
            )}
            {a.headphones && <Headphones color={headphoneColor} accent={a.accent} />}
          </group>

          {/* Left arm */}
          <group ref={armLRef} position={[-0.42, 0.6, 0]} rotation={[0.05, 0, 0.09]}>
            <mesh position={[0, -0.2, 0]} castShadow>
              <cylinderGeometry args={[0.095, 0.11, 0.42, 9]} />
              <meshStandardMaterial color={a.outfit} roughness={0.84} />
            </mesh>
            <mesh position={[0, -0.4, 0]}>
              <sphereGeometry args={[0.1, 9, 7]} />
              <meshStandardMaterial color={a.outfitAlt} roughness={0.84} />
            </mesh>
            <group ref={foreLRef} position={[0, -0.41, 0]} rotation={[-0.24, 0, 0]}>
              <mesh position={[0, -0.19, 0]} castShadow>
                <cylinderGeometry args={[0.078, 0.095, 0.38, 9]} />
                <meshStandardMaterial color={a.outfitAlt} roughness={0.84} />
              </mesh>
              <mesh position={[0, -0.4, 0]} scale={[0.95, 0.58, 1.12]}>
                <icosahedronGeometry args={[0.1, 1]} />
                <meshStandardMaterial color={a.skin} roughness={0.78} flatShading />
              </mesh>
            </group>
          </group>

          {/* Right arm (holds the cup / mug / sandwich) */}
          <group ref={armRRef} position={[0.42, 0.6, 0]} rotation={[-0.2, 0, -0.09]}>
            <mesh position={[0, -0.2, 0]} castShadow>
              <cylinderGeometry args={[0.095, 0.11, 0.42, 9]} />
              <meshStandardMaterial color={a.outfit} roughness={0.84} />
            </mesh>
            <mesh position={[0, -0.4, 0]}>
              <sphereGeometry args={[0.1, 9, 7]} />
              <meshStandardMaterial color={a.outfitAlt} roughness={0.84} />
            </mesh>
            <group ref={foreRRef} position={[0, -0.41, 0]} rotation={[-0.55, 0, 0]}>
              <mesh position={[0, -0.19, 0]} castShadow>
                <cylinderGeometry args={[0.078, 0.095, 0.38, 9]} />
                <meshStandardMaterial color={a.outfitAlt} roughness={0.84} />
              </mesh>
              <mesh position={[0, -0.4, 0]} scale={[0.95, 0.58, 1.12]}>
                <icosahedronGeometry args={[0.1, 1]} />
                <meshStandardMaterial color={a.skin} roughness={0.78} flatShading />
              </mesh>

              {spot.kind === 'water' && (
                <group position={[0, -0.45, 0.09]} rotation={[0.35, 0, 0]}>
                  <mesh castShadow>
                    <cylinderGeometry args={[0.055, 0.042, 0.13, 14]} />
                    <meshStandardMaterial color="#fbfdff" roughness={0.45} />
                  </mesh>
                  <mesh position={[0, 0.068, 0]}>
                    <cylinderGeometry args={[0.045, 0.045, 0.012, 14]} />
                    <meshStandardMaterial color="#7dd3fc" roughness={0.2} />
                  </mesh>
                  <mesh position={[0, -0.02, 0]}>
                    <cylinderGeometry args={[0.052, 0.05, 0.04, 14]} />
                    <meshStandardMaterial color="#38bdf8" roughness={0.45} />
                  </mesh>
                </group>
              )}

              {spot.kind === 'tea' && (
                <group position={[0, -0.46, 0.09]} rotation={[0.25, 0, 0]}>
                  <mesh castShadow>
                    <cylinderGeometry args={[0.07, 0.062, 0.15, 16]} />
                    <meshStandardMaterial color={a.accent} roughness={0.42} />
                  </mesh>
                  <mesh position={[0, 0.076, 0]}>
                    <cylinderGeometry args={[0.058, 0.058, 0.01, 16]} />
                    <meshStandardMaterial color="#5b3a1e" roughness={0.7} />
                  </mesh>
                  <mesh position={[0.09, 0.005, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                    <torusGeometry args={[0.042, 0.014, 6, 14, Math.PI]} />
                    <meshStandardMaterial color={a.accent} roughness={0.42} />
                  </mesh>
                  <group ref={steamRef} position={[0, 0.1, 0]}>
                    {[0, 1, 2].map((i) => (
                      <mesh key={i} position={[0, 0.16 + i * 0.06, 0]}>
                        <sphereGeometry args={[0.028, 8, 6]} />
                        <meshBasicMaterial color="#ffffff" transparent opacity={0.55} depthWrite={false} />
                      </mesh>
                    ))}
                  </group>
                </group>
              )}

              {spot.kind === 'lunch' && (
                <group position={[0, -0.46, 0.11]} rotation={[0.4, 0.25, 0]}>
                  <RoundedBox args={[0.21, 0.04, 0.19]} radius={0.018} smoothness={2} castShadow>
                    <meshStandardMaterial color="#edc988" roughness={0.75} />
                  </RoundedBox>
                  <mesh position={[0, 0.03, 0]}>
                    <boxGeometry args={[0.19, 0.03, 0.17]} />
                    <meshStandardMaterial color="#65a30d" roughness={0.7} />
                  </mesh>
                  <mesh position={[0.015, 0.03, 0.02]}>
                    <boxGeometry args={[0.14, 0.036, 0.13]} />
                    <meshStandardMaterial color="#ef4444" roughness={0.65} />
                  </mesh>
                  <RoundedBox args={[0.21, 0.04, 0.19]} radius={0.018} smoothness={2} position={[0, 0.062, 0]} castShadow>
                    <meshStandardMaterial color="#e8c07d" roughness={0.75} />
                  </RoundedBox>
                </group>
              )}
            </group>
          </group>
        </group>
      </group>

      {showOverlays && (
        <Html
          position={[0, spot.pose === 'nap' && phase === 'doing' ? 2.25 : 2.98, 0]}
          portal={portal as RefObject<HTMLElement>}
          zIndexRange={[17, 10]}
          style={{ pointerEvents: 'none' }}
        >
          <div
            className={`break-bubble break-bubble--${spot.kind}${phase === 'doing' ? ' is-doing' : ''}`}
            style={{ ['--accent' as string]: a.accent }}
            data-kind={spot.kind}
            data-phase={phase}
            data-agent={agent.id}
            aria-label={bubbleLabel}
            title={bubbleLabel}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(agent.id);
            }}
            role="button"
            tabIndex={-1}
          >
            <span className="break-bubble__badge">
              <span className="break-bubble__emoji">{spot.emoji}</span>
            </span>
          </div>
        </Html>
      )}
    </group>
  );
}

export { BreakWalker };
