import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import type { AgentDef } from '../types';
import { CHAR_LOCAL } from './layout';

type CharacterProps = {
  agent: AgentDef;
  working: boolean;
  selected: boolean;
  fired?: boolean;
  away?: boolean;
  onSelect: () => void;
};

const UPPER_X = -1.0;
const ELBOW_X = -0.52;
const ARM_Z = 0.15;
const HEAD_Y = 1.03;

export function Hair({ style, color }: { style: string; color: string }) {
  const mat = <meshStandardMaterial color={color} roughness={0.82} flatShading />;
  const baseCap = (
    <mesh position={[0, 0.055, -0.025]} rotation={[-0.15, 0, 0]} castShadow>
      <sphereGeometry args={[0.352, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56]} />
      {mat}
    </mesh>
  );
  const backVolume = (
    <mesh position={[0, 0.015, -0.085]} scale={[1.02, 0.96, 0.86]} castShadow>
      <sphereGeometry args={[0.345, 12, 9]} />
      {mat}
    </mesh>
  );

  switch (style) {
    case 'fade':
      return (
        <group>
          <mesh position={[0, 0.08, -0.02]} rotation={[-0.14, 0, 0]} castShadow>
            <sphereGeometry args={[0.342, 12, 9, 0, Math.PI * 2, 0, Math.PI * 0.47]} />
            {mat}
          </mesh>
          <mesh position={[0, 0.245, 0.02]} scale={[0.86, 0.34, 0.9]} castShadow>
            <icosahedronGeometry args={[0.34, 1]} />
            {mat}
          </mesh>
        </group>
      );
    case 'sidepart':
      return (
        <group>
          {baseCap}
          {backVolume}
          <mesh position={[-0.07, 0.255, 0.185]} rotation={[0.12, 0.1, 0.22]} scale={[0.38, 0.16, 0.25]} castShadow>
            <icosahedronGeometry args={[0.5, 1]} />
            {mat}
          </mesh>
          <RoundedBox args={[0.085, 0.2, 0.14]} radius={0.035} smoothness={2} position={[-0.305, 0.04, 0.07]} castShadow>
            {mat}
          </RoundedBox>
        </group>
      );
    case 'sleek':
      return (
        <group>
          {baseCap}
          {backVolume}
          <mesh position={[0.06, 0.245, 0.17]} rotation={[0.15, -0.1, -0.2]} scale={[0.4, 0.14, 0.24]} castShadow>
            <icosahedronGeometry args={[0.5, 1]} />
            {mat}
          </mesh>
          <RoundedBox args={[0.07, 0.17, 0.16]} radius={0.03} smoothness={2} position={[0.305, 0.03, 0.05]} castShadow>
            {mat}
          </RoundedBox>
        </group>
      );
    case 'wavy':
      return (
        <group>
          {baseCap}
          {backVolume}
          {/* Shoulder-length wavy locks */}
          <mesh position={[-0.275, -0.12, 0.02]} scale={[0.17, 0.4, 0.27]} castShadow>
            <icosahedronGeometry args={[0.5, 1]} />
            {mat}
          </mesh>
          <mesh position={[0.275, -0.12, 0.02]} scale={[0.17, 0.4, 0.27]} castShadow>
            <icosahedronGeometry args={[0.5, 1]} />
            {mat}
          </mesh>
          <mesh position={[-0.3, -0.34, -0.04]} scale={[0.16, 0.22, 0.22]} castShadow>
            <icosahedronGeometry args={[0.5, 1]} />
            {mat}
          </mesh>
          <mesh position={[0.3, -0.34, -0.04]} scale={[0.16, 0.22, 0.22]} castShadow>
            <icosahedronGeometry args={[0.5, 1]} />
            {mat}
          </mesh>
          {/* Side-swept fringe */}
          <mesh position={[-0.03, 0.23, 0.2]} rotation={[0.1, 0.05, 0.3]} scale={[0.38, 0.18, 0.23]} castShadow>
            <icosahedronGeometry args={[0.5, 1]} />
            {mat}
          </mesh>
        </group>
      );
    case 'bob':
      return (
        <group>
          {baseCap}
          {backVolume}
          <mesh position={[-0.285, -0.08, 0.0]} scale={[0.16, 0.36, 0.27]} castShadow>
            <icosahedronGeometry args={[0.5, 1]} />
            {mat}
          </mesh>
          <mesh position={[0.285, -0.08, 0.0]} scale={[0.16, 0.36, 0.27]} castShadow>
            <icosahedronGeometry args={[0.5, 1]} />
            {mat}
          </mesh>
          {/* Blunt bangs */}
          <mesh position={[-0.13, 0.2, 0.235]} scale={[0.2, 0.145, 0.15]} castShadow>
            <icosahedronGeometry args={[0.5, 1]} />
            {mat}
          </mesh>
          <mesh position={[0.08, 0.205, 0.24]} scale={[0.22, 0.14, 0.15]} castShadow>
            <icosahedronGeometry args={[0.5, 1]} />
            {mat}
          </mesh>
          <mesh position={[0.24, 0.19, 0.19]} rotation={[0, 0, -0.35]} scale={[0.14, 0.17, 0.15]} castShadow>
            <icosahedronGeometry args={[0.5, 1]} />
            {mat}
          </mesh>
        </group>
      );
    case 'braid':
      return (
        <group>
          {baseCap}
          {backVolume}
          <mesh position={[-0.02, 0.23, 0.2]} rotation={[0.12, 0, 0.28]} scale={[0.38, 0.16, 0.22]} castShadow>
            <icosahedronGeometry args={[0.5, 1]} />
            {mat}
          </mesh>
          {/* Chunky braid resting over her right shoulder */}
          {[0, 1, 2, 3, 4].map((i) => (
            <mesh
              key={i}
              position={[0.285 + i * 0.022, -0.2 - i * 0.155, 0.14 + i * 0.012]}
              scale={[0.105 - i * 0.008, 0.125 - i * 0.006, 0.1 - i * 0.008]}
              castShadow
            >
              <icosahedronGeometry args={[1, 1]} />
              {mat}
            </mesh>
          ))}
          <mesh position={[0.378, -0.8, 0.19]} rotation={[0, 0, 0.3]}>
            <cylinderGeometry args={[0.045, 0.045, 0.055, 8]} />
            <meshStandardMaterial color="#fb7185" roughness={0.6} />
          </mesh>
        </group>
      );
    case 'bun':
      return (
        <group>
          {baseCap}
          {backVolume}
          <mesh position={[0.03, 0.31, -0.16]} castShadow>
            <icosahedronGeometry args={[0.155, 1]} />
            {mat}
          </mesh>
          <mesh position={[0.02, 0.275, -0.15]} rotation={[0.3, 0, 0]}>
            <torusGeometry args={[0.105, 0.028, 6, 14]} />
            {mat}
          </mesh>
          <mesh position={[-0.02, 0.235, 0.19]} rotation={[0.12, 0, 0.22]} scale={[0.37, 0.14, 0.21]} castShadow>
            <icosahedronGeometry args={[0.5, 1]} />
            {mat}
          </mesh>
        </group>
      );
    case 'curly':
    case 'shortcurl':
    case 'curlybig': {
      const puffs =
        style === 'curlybig'
          ? [
              [0, 0.34, -0.04, 0.16],
              [-0.24, 0.3, -0.02, 0.145],
              [0.24, 0.3, -0.02, 0.145],
              [-0.33, 0.14, -0.05, 0.14],
              [0.33, 0.14, -0.05, 0.14],
              [-0.28, 0.17, 0.17, 0.125],
              [0.26, 0.19, 0.18, 0.13],
              [-0.2, 0.3, 0.14, 0.125],
              [0.16, 0.33, 0.14, 0.12],
              [0, 0.22, 0.25, 0.11],
              [-0.3, -0.02, -0.16, 0.15],
              [0.3, -0.02, -0.16, 0.15],
            ]
          : style === 'curly'
            ? [
                [0, 0.33, -0.04, 0.155],
                [-0.24, 0.27, -0.03, 0.14],
                [0.24, 0.27, -0.03, 0.14],
                [-0.32, 0.12, -0.04, 0.13],
                [0.32, 0.12, -0.04, 0.13],
                [-0.24, 0.2, 0.16, 0.12],
                [0.23, 0.22, 0.17, 0.125],
                [-0.12, 0.29, 0.17, 0.12],
                [0.08, 0.31, 0.17, 0.115],
              ]
            : [
                [0, 0.31, -0.02, 0.14],
                [-0.2, 0.27, 0.02, 0.125],
                [0.2, 0.27, 0.02, 0.125],
                [-0.24, 0.19, 0.14, 0.11],
                [0.22, 0.2, 0.15, 0.11],
              ];
      return (
        <group>
          {baseCap}
          {backVolume}
          {puffs.map(([x, y, z, r], i) => (
            <mesh key={i} position={[x, y, z]} castShadow>
              <icosahedronGeometry args={[r, 1]} />
              {mat}
            </mesh>
          ))}
        </group>
      );
    }
    default:
      return (
        <group>
          {baseCap}
          {backVolume}
        </group>
      );
  }
}

export function Headphones({ color, accent }: { color: string; accent: string }) {
  return (
    <group>
      <mesh position={[0, 0.03, 0]} castShadow>
        <torusGeometry args={[0.375, 0.042, 8, 26, Math.PI]} />
        <meshStandardMaterial color={color} roughness={0.45} metalness={0.2} />
      </mesh>
      {[-0.36, 0.36].map((x) => (
        <group key={x} position={[x, 0.01, 0]}>
          <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.116, 0.116, 0.1, 14]} />
            <meshStandardMaterial color={color} roughness={0.45} metalness={0.2} />
          </mesh>
          <mesh position={[x > 0 ? 0.052 : -0.052, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <torusGeometry args={[0.078, 0.018, 6, 18]} />
            <meshStandardMaterial color={accent} roughness={0.4} metalness={0.25} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

export function Character({ agent, working, selected, fired = false, away = false, onSelect }: CharacterProps) {
  const a = agent.appearance;
  const phase = useMemo(() => (agent.row * 5 + agent.col) * 0.83 + 0.4, [agent.row, agent.col]);

  const avatarRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const leftElbowRef = useRef<THREE.Group>(null);
  const rightElbowRef = useRef<THREE.Group>(null);
  const eyesRef = useRef<THREE.Group>(null);
  const tearsRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);

  const skinShade = useMemo(() => {
    const c = new THREE.Color(a.skin);
    c.multiplyScalar(0.86);
    return `#${c.getHexString()}`;
  }, [a.skin]);

  const headphoneColor = a.headphonesColor || '#2b3742';

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    const speed = 11.5;

    // When the agent walks off on an idle break, hide the seated figure but keep the empty chair.
    if (avatarRef.current) avatarRef.current.visible = !away;
    if (ringRef.current) ringRef.current.visible = !away;

    // Fired: hands up to the face, sobbing shoulders, closed eyes and streaming tears.
    if (fired) {
      const sob = Math.sin(t * 10 + phase);
      const sob2 = Math.sin(t * 13 + phase * 1.7);
      if (leftArmRef.current) {
        leftArmRef.current.rotation.x = -1.45 + sob * 0.035;
        leftArmRef.current.rotation.z = 0.11;
      }
      if (rightArmRef.current) {
        rightArmRef.current.rotation.x = -1.45 - sob * 0.035;
        rightArmRef.current.rotation.z = -0.11;
      }
      if (leftElbowRef.current) leftElbowRef.current.rotation.x = -1.98 + sob2 * 0.07;
      if (rightElbowRef.current) rightElbowRef.current.rotation.x = -1.98 - sob2 * 0.07;
      if (bodyRef.current) {
        bodyRef.current.position.y = 0.82 + Math.abs(Math.sin(t * 5 + phase)) * 0.02;
        bodyRef.current.rotation.x = 0.14 + Math.sin(t * 5 + phase) * 0.028;
      }
      if (headRef.current) {
        headRef.current.rotation.x = 0.27 + Math.sin(t * 6 + phase) * 0.045;
        headRef.current.rotation.y = 0;
        headRef.current.rotation.z = Math.sin(t * 2.1 + phase) * 0.07;
        headRef.current.position.y = HEAD_Y + Math.sin(t * 5 + phase) * 0.008;
      }
      if (eyesRef.current) eyesRef.current.scale.y = 0.12;
      if (tearsRef.current) {
        tearsRef.current.visible = true;
        tearsRef.current.children.forEach((child, i) => {
          const p = (t * 1.35 + i * 0.27 + phase * 0.08) % 1;
          child.position.y = -0.02 - p * 0.46;
          child.position.z = 0.315 + p * 0.04;
          const sc = 0.75 + Math.sin(p * Math.PI) * 0.55;
          child.scale.setScalar(sc);
          (child as THREE.Mesh).visible = true;
        });
      }
      if (ringRef.current) ringRef.current.scale.setScalar(selected ? 1 : 0.01);
      return;
    }
    if (tearsRef.current) tearsRef.current.visible = false;

    // Typing arms
    if (leftArmRef.current) {
      leftArmRef.current.rotation.x = UPPER_X + (working ? Math.sin(t * speed + phase) * 0.04 : 0);
      leftArmRef.current.rotation.z = ARM_Z;
    }
    if (rightArmRef.current) {
      rightArmRef.current.rotation.x = UPPER_X - (working ? Math.sin(t * speed + phase) * 0.04 : 0);
      rightArmRef.current.rotation.z = -ARM_Z;
    }
    if (leftElbowRef.current) {
      leftElbowRef.current.rotation.x = ELBOW_X + (working ? Math.sin(t * speed + 1.35 + phase) * 0.09 : Math.sin(t * 1.1 + phase) * 0.012);
    }
    if (rightElbowRef.current) {
      rightElbowRef.current.rotation.x = ELBOW_X + (working ? Math.sin(t * speed + 1.35 + phase + Math.PI) * 0.09 : Math.sin(t * 1.1 + phase + 0.7) * 0.012);
    }

    // Torso breathing / leaning into the keyboard
    if (bodyRef.current) {
      bodyRef.current.position.y = 0.82 + (working ? Math.abs(Math.sin(t * speed * 0.5 + phase)) * 0.008 : Math.sin(t * 1.4 + phase) * 0.006);
      bodyRef.current.rotation.x = THREE.MathUtils.lerp(bodyRef.current.rotation.x, working ? 0.055 : selected ? 0.0 : 0.025, Math.min(1, delta * 4));
    }

    // Head motion + blinking
    if (headRef.current) {
      if (working) {
        headRef.current.rotation.x = 0.065 + Math.sin(t * 5.2 + phase) * 0.028;
        headRef.current.rotation.y = Math.sin(t * 1.25 + phase) * 0.045;
        headRef.current.position.y = HEAD_Y + Math.sin(t * speed * 0.5 + phase) * 0.007;
      } else {
        headRef.current.rotation.x = Math.sin(t * 1.05 + phase) * 0.018;
        headRef.current.rotation.y = Math.sin(t * 0.52 + phase) * 0.17 + (selected ? 0.14 : 0.02);
        headRef.current.position.y = HEAD_Y + Math.sin(t * 1.4 + phase) * 0.006;
      }
    }
    if (eyesRef.current) {
      const cycle = (t * 0.7 + phase) % 3.8;
      const blink = working ? 1 : cycle > 3.62 ? 0.12 : 1;
      eyesRef.current.scale.y = THREE.MathUtils.lerp(eyesRef.current.scale.y, blink, 0.55);
    }
    if (ringRef.current) {
      const pulse = 1 + Math.sin(t * 3.2) * 0.045;
      ringRef.current.scale.setScalar(selected ? pulse : 0.01);
      ringRef.current.rotation.z = t * 0.35;
    }
  });

  return (
    <group position={[CHAR_LOCAL.x, 0, CHAR_LOCAL.z]} onClick={(e) => { e.stopPropagation(); onSelect(); }}>
      {/* Selection ring */}
      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.026, 0.05]} scale={selected ? 1 : 0.01}>
        <ringGeometry args={[0.74, 0.845, 44]} />
        <meshBasicMaterial color={a.accent} transparent opacity={0.95} toneMapped={false} />
      </mesh>

      {/* ---------- Office chair ---------- */}
      <group position={[0, 0, 0.03]}>
        <mesh position={[0, 0.25, 0]} castShadow>
          <cylinderGeometry args={[0.055, 0.065, 0.38, 10]} />
          <meshStandardMaterial color="#2d3943" roughness={0.45} metalness={0.35} />
        </mesh>
        {[0, 1, 2, 3, 4].map((i) => (
          <group key={i} rotation={[0, (i / 5) * Math.PI * 2 + 0.3, 0]}>
            <mesh position={[0, 0.075, 0.19]} castShadow>
              <boxGeometry args={[0.055, 0.04, 0.36]} />
              <meshStandardMaterial color="#303c46" roughness={0.5} metalness={0.25} />
            </mesh>
            <mesh position={[0, 0.035, 0.365]} castShadow>
              <sphereGeometry args={[0.045, 8, 6]} />
              <meshStandardMaterial color="#1f2830" roughness={0.6} />
            </mesh>
          </group>
        ))}
        <RoundedBox args={[0.82, 0.12, 0.74]} radius={0.1} smoothness={3} position={[0, 0.58, 0]} castShadow receiveShadow>
          <meshStandardMaterial color="#e7e2d9" roughness={0.9} />
        </RoundedBox>
        <RoundedBox args={[0.74, 0.86, 0.125]} radius={0.14} smoothness={3} position={[0, 1.14, -0.4]} rotation={[-0.09, 0, 0]} castShadow>
          <meshStandardMaterial color="#ede8e0" roughness={0.88} />
        </RoundedBox>
        <mesh position={[0, 1.52, -0.455]} rotation={[-0.09, 0, 0]} castShadow>
          <boxGeometry args={[0.72, 0.085, 0.16]} />
          <meshStandardMaterial color={a.accent} roughness={0.55} />
        </mesh>
        {/* Armrests */}
        {[-0.46, 0.46].map((x) => (
          <group key={x} position={[x, 0, 0.02]}>
            <mesh position={[0, 0.77, -0.05]} castShadow>
              <boxGeometry args={[0.065, 0.28, 0.065]} />
              <meshStandardMaterial color="#cfd4d8" roughness={0.5} metalness={0.2} />
            </mesh>
            <RoundedBox args={[0.095, 0.055, 0.44]} radius={0.04} smoothness={2} position={[0, 0.925, 0.04]} castShadow>
              <meshStandardMaterial color="#3a4650" roughness={0.7} />
            </RoundedBox>
          </group>
        ))}
      </group>

      <group ref={avatarRef} visible={!away}>
      {/* ---------- Legs & pelvis (static on seat) ---------- */}
      <RoundedBox args={[0.6, 0.24, 0.48]} radius={0.1} smoothness={3} position={[0, 0.75, 0.0]} castShadow>
        <meshStandardMaterial color={a.pants} roughness={0.86} />
      </RoundedBox>
      {[-0.17, 0.17].map((x) => (
        <group key={x}>
          <RoundedBox args={[0.23, 0.2, 0.56]} radius={0.09} smoothness={3} position={[x, 0.7, 0.26]} rotation={[0.06, 0, 0]} castShadow>
            <meshStandardMaterial color={a.pants} roughness={0.86} />
          </RoundedBox>
          <mesh position={[x, 0.36, 0.52]} castShadow>
            <cylinderGeometry args={[0.092, 0.078, 0.56, 8]} />
            <meshStandardMaterial color={a.pants} roughness={0.88} />
          </mesh>
          <RoundedBox args={[0.19, 0.11, 0.33]} radius={0.05} smoothness={2} position={[x, 0.085, 0.63]} castShadow>
            <meshStandardMaterial color="#f1ede6" roughness={0.7} />
          </RoundedBox>
        </group>
      ))}

      {/* ---------- Upper body (pivots at waist) ---------- */}
      <group ref={bodyRef} position={[0, 0.82, -0.02]}>
        {/* Torso */}
        <RoundedBox args={[0.7, 0.72, 0.44]} radius={0.18} smoothness={4} position={[0, 0.36, 0]} castShadow>
          <meshStandardMaterial color={a.outfit} roughness={0.84} />
        </RoundedBox>
        {/* Outfit details */}
        {a.hoodie ? (
          <>
            <RoundedBox args={[0.44, 0.18, 0.24]} radius={0.085} smoothness={3} position={[0, 0.67, -0.19]} castShadow>
              <meshStandardMaterial color={a.outfitAlt} roughness={0.86} />
            </RoundedBox>
            <RoundedBox args={[0.3, 0.16, 0.04]} radius={0.03} smoothness={2} position={[0, 0.2, 0.215]}>
              <meshStandardMaterial color={a.outfitAlt} roughness={0.88} />
            </RoundedBox>
            {[-0.07, 0.07].map((x) => (
              <mesh key={x} position={[x, 0.5, 0.228]} rotation={[0, 0, x > 0 ? -0.12 : 0.12]}>
                <cylinderGeometry args={[0.012, 0.012, 0.24, 5]} />
                <meshStandardMaterial color="#f5efe4" roughness={0.7} />
              </mesh>
            ))}
          </>
        ) : (
          <RoundedBox args={[0.26, 0.07, 0.3]} radius={0.035} smoothness={2} position={[0, 0.69, 0.01]} castShadow>
            <meshStandardMaterial color={a.outfitAlt} roughness={0.8} />
          </RoundedBox>
        )}
        {/* Button placket */}
        {!a.hoodie && (
          <mesh position={[0, 0.44, 0.222]}>
            <boxGeometry args={[0.032, 0.38, 0.02]} />
            <meshStandardMaterial color={a.outfitAlt} roughness={0.8} />
          </mesh>
        )}
        {/* Lanyard + badge */}
        {a.lanyard && (
          <group>
            {[-0.11, 0.11].map((x) => (
              <mesh key={x} position={[x * 0.82, 0.58, 0.228]} rotation={[0, 0, x > 0 ? -0.1 : 0.1]}>
                <boxGeometry args={[0.026, 0.3, 0.015]} />
                <meshStandardMaterial color={a.accent} roughness={0.55} />
              </mesh>
            ))}
            <RoundedBox args={[0.13, 0.16, 0.024]} radius={0.02} smoothness={2} position={[0, 0.4, 0.233]}>
              <meshStandardMaterial color="#fbf8f2" roughness={0.5} />
            </RoundedBox>
            <mesh position={[0, 0.4, 0.247]}>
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

        {/* ---------- Head ---------- */}
        <group ref={headRef} position={[0, HEAD_Y, 0.055]}>
          {/* Head */}
          <mesh castShadow>
            <icosahedronGeometry args={[0.325, 2]} />
            <meshStandardMaterial color={a.skin} roughness={0.78} flatShading />
          </mesh>
          {/* Ears */}
          {[-0.325, 0.325].map((x) => (
            <mesh key={x} position={[x, -0.015, 0.0]} scale={[0.5, 1, 0.82]}>
              <sphereGeometry args={[0.085, 8, 6]} />
              <meshStandardMaterial color={skinShade} roughness={0.82} flatShading />
            </mesh>
          ))}

          {/* Eyes (blink via group scale) */}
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
          {/* Tears (animated when fired) */}
          {fired && (
            <group ref={tearsRef}>
              {[-0.115, 0.115, -0.1, 0.1].map((x, i) => (
                <mesh key={i} position={[x, -0.02, 0.315]} scale={0.8}>
                  <sphereGeometry args={[0.032, 8, 6]} />
                  <meshStandardMaterial
                    color="#8fd8ff"
                    emissive="#6cc7ff"
                    emissiveIntensity={0.9}
                    roughness={0.2}
                    metalness={0.1}
                    transparent
                    opacity={0.92}
                    toneMapped={false}
                  />
                </mesh>
              ))}
            </group>
          )}
          {/* Eyebrows */}
          {[-0.118, 0.118].map((x) => (
            <mesh key={x} position={[x, 0.132, 0.288]} rotation={[0, 0, x > 0 ? -0.1 : 0.1]}>
              <boxGeometry args={[0.095, 0.024, 0.025]} />
              <meshStandardMaterial color={a.hair} roughness={0.85} />
            </mesh>
          ))}
          {/* Nose */}
          <mesh position={[0, -0.035, 0.327]} rotation={[Math.PI / 2, 0, 0]} scale={[0.8, 1, 0.75]} castShadow>
            <coneGeometry args={[0.052, 0.115, 4]} />
            <meshStandardMaterial color={skinShade} roughness={0.8} flatShading />
          </mesh>
          {/* Mouth */}
          <mesh position={[0, -0.142, 0.302]} scale={[1, 0.4, 0.5]}>
            <sphereGeometry args={[0.086, 12, 8]} />
            <meshStandardMaterial color="#7d4039" roughness={0.65} />
          </mesh>

          {/* Glasses */}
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

          {/* Beard */}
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

          {/* Hair */}
          <Hair style={a.hairStyle} color={a.hair} />

          {/* Cap */}
          {a.cap && (
            <group rotation={[-0.06, 0, 0]}>
              <mesh position={[0, 0.255, 0.01]} castShadow>
                <cylinderGeometry args={[0.29, 0.335, 0.16, 14]} />
                <meshStandardMaterial color={a.outfitAlt} roughness={0.82} flatShading />
              </mesh>
              <mesh position={[0, 0.335, 0.0]} castShadow>
                <sphereGeometry args={[0.295, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.42]} />
                <meshStandardMaterial color={a.outfitAlt} roughness={0.82} flatShading />
              </mesh>
              <RoundedBox args={[0.5, 0.045, 0.3]} radius={0.06} smoothness={2} position={[0, 0.195, 0.3]} castShadow>
                <meshStandardMaterial color={a.outfitAlt} roughness={0.84} />
              </RoundedBox>
              <mesh position={[0, 0.425, 0]}>
                <sphereGeometry args={[0.035, 8, 6]} />
                <meshStandardMaterial color={a.accent} roughness={0.5} />
              </mesh>
            </group>
          )}

          {/* Headphones */}
          {a.headphones && <Headphones color={headphoneColor} accent={a.accent} />}
        </group>

        {/* ---------- Arms ---------- */}
        {/* Left arm (character's right on screen? +x is character's left, irrelevant) */}
        <group ref={leftArmRef} position={[-0.43, 0.61, 0.02]} rotation={[UPPER_X, 0, ARM_Z]}>
          <mesh position={[0, -0.21, 0]} castShadow>
            <cylinderGeometry args={[0.1, 0.115, 0.44, 9]} />
            <meshStandardMaterial color={a.outfit} roughness={0.84} />
          </mesh>
          <mesh position={[0, -0.42, 0]}>
            <sphereGeometry args={[0.102, 9, 7]} />
            <meshStandardMaterial color={a.outfitAlt} roughness={0.84} />
          </mesh>
          <group ref={leftElbowRef} position={[0, -0.42, 0]} rotation={[ELBOW_X, 0, 0]}>
            <mesh position={[0, -0.25, 0]} castShadow>
              <cylinderGeometry args={[0.08, 0.098, 0.5, 9]} />
              <meshStandardMaterial color={a.outfitAlt} roughness={0.84} />
            </mesh>
            <mesh position={[0, -0.49, 0]}>
              <cylinderGeometry args={[0.072, 0.072, 0.055, 8]} />
              <meshStandardMaterial color="#f6f1e8" roughness={0.7} />
            </mesh>
            <mesh position={[0, -0.55, 0]} scale={[0.95, 0.58, 1.12]} castShadow>
              <icosahedronGeometry args={[0.105, 1]} />
              <meshStandardMaterial color={a.skin} roughness={0.78} flatShading />
            </mesh>
          </group>
        </group>
        <group ref={rightArmRef} position={[0.43, 0.61, 0.02]} rotation={[UPPER_X, 0, -ARM_Z]}>
          <mesh position={[0, -0.21, 0]} castShadow>
            <cylinderGeometry args={[0.1, 0.115, 0.44, 9]} />
            <meshStandardMaterial color={a.outfit} roughness={0.84} />
          </mesh>
          <mesh position={[0, -0.42, 0]}>
            <sphereGeometry args={[0.102, 9, 7]} />
            <meshStandardMaterial color={a.outfitAlt} roughness={0.84} />
          </mesh>
          <group ref={rightElbowRef} position={[0, -0.42, 0]} rotation={[ELBOW_X, 0, 0]}>
            <mesh position={[0, -0.25, 0]} castShadow>
              <cylinderGeometry args={[0.08, 0.098, 0.5, 9]} />
              <meshStandardMaterial color={a.outfitAlt} roughness={0.84} />
            </mesh>
            <mesh position={[0, -0.49, 0]}>
              <cylinderGeometry args={[0.072, 0.072, 0.055, 8]} />
              <meshStandardMaterial color="#f6f1e8" roughness={0.7} />
            </mesh>
            <mesh position={[0, -0.55, 0]} scale={[0.95, 0.58, 1.12]} castShadow>
              <icosahedronGeometry args={[0.105, 1]} />
              <meshStandardMaterial color={a.skin} roughness={0.78} flatShading />
            </mesh>
          </group>
        </group>
      </group>
      </group>
    </group>
  );
}
