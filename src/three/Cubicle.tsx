import { memo, useMemo, type RefObject, useCallback } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import type { ActiveRun, AgentDef, AgentRuntime } from '../types';
import { deskPosition } from './layout';
import { Character } from './Character';
import { Books, DeskPlant } from './Decor';
import { ApprovalCloud, DeskLabel, ThoughtCloud } from './Overlays';
import { StaticBatch } from './StaticBatch';
import {
  glowTexture,
  keyboardTexture,
  makeMiniTerminalTexture,
  makePinboardTexture,
  makeScreenTexture,
  softShadowTexture,
  useOwnTexture,
} from './textures';

const WOOD_TOP = '#d6ad77';
const WOOD_EDGE = '#bf9361';
const WHITE_METAL = '#f1f2f3';
const PANEL = '#f3f0ea';

function DeskLamp({ color }: { color: string }) {
  return (
    <group position={[-1.63, 1.065, 0.42]}>
      <mesh position={[0, 0.013, 0]} castShadow>
        <cylinderGeometry args={[0.1, 0.12, 0.026, 16]} />
        <meshStandardMaterial color="#eef0f2" roughness={0.4} metalness={0.25} />
      </mesh>
      <mesh position={[0.045, 0.25, 0]} rotation={[0, 0, -0.22]} castShadow>
        <cylinderGeometry args={[0.017, 0.02, 0.46, 8]} />
        <meshStandardMaterial color="#e7eaec" roughness={0.35} metalness={0.45} />
      </mesh>
      <mesh position={[0.1, 0.485, 0]}>
        <sphereGeometry args={[0.036, 10, 8]} />
        <meshStandardMaterial color="#d7dde1" roughness={0.35} metalness={0.45} />
      </mesh>
      <mesh position={[0.3, 0.56, 0.02]} rotation={[0, 0, -1.1]} castShadow>
        <cylinderGeometry args={[0.016, 0.018, 0.46, 8]} />
        <meshStandardMaterial color="#e7eaec" roughness={0.35} metalness={0.45} />
      </mesh>
      <group position={[0.5, 0.64, 0.04]} rotation={[0.15, 0.2, -0.5]}>
        <mesh castShadow>
          <coneGeometry args={[0.135, 0.16, 18, 1, true]} />
          <meshStandardMaterial color={color} roughness={0.5} side={2} />
        </mesh>
        <mesh position={[0, -0.035, 0]}>
          <sphereGeometry args={[0.045, 10, 8]} />
          <meshStandardMaterial color="#fff3dc" emissive="#ffe0a8" emissiveIntensity={1.8} toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}

function DeskMug({ color }: { color: string }) {
  return (
    <group position={[0.16, 1.065, 0.29]}>
      <mesh position={[0, 0.065, 0]} castShadow>
        <cylinderGeometry args={[0.066, 0.056, 0.13, 12]} />
        <meshStandardMaterial color={color} roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.131, 0]}>
        <cylinderGeometry args={[0.052, 0.052, 0.006, 12]} />
        <meshStandardMaterial color="#3b2a1e" roughness={0.8} />
      </mesh>
      <mesh position={[0.078, 0.07, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <torusGeometry args={[0.04, 0.015, 6, 14, Math.PI]} />
        <meshStandardMaterial color={color} roughness={0.5} />
      </mesh>
    </group>
  );
}

function Notebook({ accent }: { accent: string }) {
  return (
    <group position={[0.62, 1.065, 0.97]} rotation={[0, -0.1, 0]}>
      <RoundedBox args={[0.38, 0.03, 0.27]} radius={0.012} smoothness={2} position={[0, 0.016, 0]} castShadow>
        <meshStandardMaterial color="#fbf8f1" roughness={0.7} />
      </RoundedBox>
      <mesh position={[-0.185, 0.017, 0]}>
        <boxGeometry args={[0.025, 0.034, 0.27]} />
        <meshStandardMaterial color={accent} roughness={0.6} />
      </mesh>
      <mesh position={[0.02, 0.035, 0.02]} rotation={[0, 0.5, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.011, 0.011, 0.24, 6]} />
        <meshStandardMaterial color="#d9855d" roughness={0.5} />
      </mesh>
    </group>
  );
}

function RoleProps({ agent }: { agent: AgentDef }) {
  const a = agent.appearance;
  const accent = a.accent;
  const miniTerminalTex = useOwnTexture(() => makeMiniTerminalTexture('#f43f5e'), []);

  switch (agent.id) {
    case 'backend':
      return (
        <group position={[-1.22, 1.065, 0.3]}>
          <mesh position={[0, 0.105, 0]} scale={[1.1, 0.9, 0.82]} castShadow>
            <sphereGeometry args={[0.115, 12, 9]} />
            <meshStandardMaterial color="#f7c948" roughness={0.65} />
          </mesh>
          <mesh position={[0.065, 0.235, 0.025]} castShadow>
            <sphereGeometry args={[0.078, 12, 9]} />
            <meshStandardMaterial color="#f9d25a" roughness={0.65} />
          </mesh>
          <mesh position={[0.07, 0.225, 0.11]} rotation={[Math.PI / 2, 0, 0]}>
            <coneGeometry args={[0.038, 0.07, 8]} />
            <meshStandardMaterial color="#ef8b2c" roughness={0.6} />
          </mesh>
          {[-0.02, 0.035].map((x, i) => (
            <mesh key={i} position={[0.07 + x * 0.9, 0.26, 0.098]}>
              <sphereGeometry args={[0.012, 6, 5]} />
              <meshStandardMaterial color="#1d2228" roughness={0.3} />
            </mesh>
          ))}
        </group>
      );
    case 'frontend':
      return (
        <group position={[-1.24, 1.065, 0.32]}>
          <RoundedBox args={[0.17, 0.17, 0.17]} radius={0.035} smoothness={2} position={[-0.09, 0.09, 0]} rotation={[0, 0.35, 0]} castShadow>
            <meshStandardMaterial color="#38bdf8" roughness={0.5} />
          </RoundedBox>
          <RoundedBox args={[0.15, 0.15, 0.15]} radius={0.032} smoothness={2} position={[0.105, 0.08, 0.06]} rotation={[0, -0.3, 0]} castShadow>
            <meshStandardMaterial color="#f472b6" roughness={0.5} />
          </RoundedBox>
          <RoundedBox args={[0.13, 0.13, 0.13]} radius={0.03} smoothness={2} position={[-0.04, 0.235, 0.02]} rotation={[0, 0.5, 0]} castShadow>
            <meshStandardMaterial color="#fbbf24" roughness={0.5} />
          </RoundedBox>
        </group>
      );
    case 'designer':
      return (
        <group position={[-1.24, 1.065, 0.32]}>
          <RoundedBox args={[0.42, 0.026, 0.3]} radius={0.015} smoothness={2} position={[-0.02, 0.015, 0.02]} rotation={[0, 0.14, 0]} castShadow>
            <meshStandardMaterial color="#fcfaf6" roughness={0.65} />
          </RoundedBox>
          {['#f472b6', '#38bdf8', '#fbbf24', '#a78bfa', '#34d399'].map((c, i) => (
            <mesh key={c} position={[-0.17 + i * 0.075, 0.036, 0.01 - i * 0.012]} rotation={[0, 0.14, 0]}>
              <boxGeometry args={[0.06, 0.008, 0.2]} />
              <meshStandardMaterial color={c} roughness={0.55} />
            </mesh>
          ))}
        </group>
      );
    case 'qa':
      return (
        <group position={[-1.22, 1.065, 0.33]} rotation={[0, 0.16, 0]}>
          <RoundedBox args={[0.35, 0.03, 0.44]} radius={0.025} smoothness={2} position={[0, 0.02, 0]} castShadow>
            <meshStandardMaterial color="#c99c64" roughness={0.6} />
          </RoundedBox>
          <mesh position={[0, 0.043, 0.02]}>
            <boxGeometry args={[0.29, 0.012, 0.36]} />
            <meshStandardMaterial color="#fcfaf5" roughness={0.7} />
          </mesh>
          <mesh position={[-0.02, 0.09, -0.17]}>
            <boxGeometry args={[0.13, 0.035, 0.045]} />
            <meshStandardMaterial color="#aab3ba" roughness={0.35} metalness={0.5} />
          </mesh>
          {[
            ['#34d399', -0.11],
            ['#34d399', -0.03],
            ['#fb7185', 0.05],
          ].map(([c, z], i) => (
            <group key={i} position={[-0.095, 0.052, Number(z)]}>
              <mesh>
                <boxGeometry args={[0.045, 0.008, 0.045]} />
                <meshStandardMaterial color={String(c)} roughness={0.5} />
              </mesh>
              <mesh position={[0.11, 0.002, 0]}>
                <boxGeometry args={[0.11, 0.006, 0.022]} />
                <meshStandardMaterial color="#9ca7b0" roughness={0.7} />
              </mesh>
            </group>
          ))}
        </group>
      );
    case 'pm':
      return (
        <group position={[-1.24, 1.065, 0.31]} rotation={[0, 0.14, 0]}>
          <RoundedBox args={[0.3, 0.022, 0.36]} radius={0.02} smoothness={2} position={[-0.04, 0.011, 0]} castShadow>
            <meshStandardMaterial color="#d8c3a1" roughness={0.65} />
          </RoundedBox>
          <group position={[0.02, 0.08, 0]} rotation={[-0.28, 0, 0]}>
            <RoundedBox args={[0.34, 0.26, 0.028]} radius={0.02} smoothness={2} castShadow>
              <meshStandardMaterial color="#fcfaf6" roughness={0.62} />
            </RoundedBox>
            <mesh position={[0, 0.095, 0.017]}>
              <boxGeometry args={[0.28, 0.045, 0.008]} />
              <meshStandardMaterial color={accent} roughness={0.5} />
            </mesh>
            {[0, 1, 2].map((i) => (
              <mesh key={i} position={[0, 0.025 - i * 0.05, 0.017]}>
                <boxGeometry args={[0.24 - i * 0.035, 0.022, 0.008]} />
                <meshStandardMaterial color={i === 0 ? '#aab3ba' : '#cfd5d9'} roughness={0.7} />
              </mesh>
            ))}
            {[-0.08, 0, 0.08].map((x) => (
              <mesh key={x} position={[x, 0.135, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.016, 0.016, 0.05, 8]} />
                <meshStandardMaterial color="#6c7882" roughness={0.35} metalness={0.55} />
              </mesh>
            ))}
          </group>
        </group>
      );
    case 'devops':
      return (
        <group position={[-1.26, 1.065, 0.31]}>
          {[0, 1, 2].map((i) => (
            <RoundedBox
              key={i}
              args={[0.34, 0.115, 0.3]}
              radius={0.025}
              smoothness={2}
              position={[i * 0.01, 0.062 + i * 0.126, 0]}
              castShadow
            >
              <meshStandardMaterial color={i === 1 ? '#34424f' : '#28343f'} roughness={0.45} metalness={0.35} />
            </RoundedBox>
          ))}
          {[0, 1, 2].map((i) => (
            <group key={i} position={[-0.09 + i * 0.01, 0.075 + i * 0.126, 0.154]}>
              <mesh>
                <sphereGeometry args={[0.016, 8, 6]} />
                <meshStandardMaterial color="#34d399" emissive="#34d399" emissiveIntensity={2.2} toneMapped={false} />
              </mesh>
              <mesh position={[0.06, 0, 0]}>
                <sphereGeometry args={[0.013, 8, 6]} />
                <meshStandardMaterial color={i === 2 ? '#fbbf24' : '#34d399'} emissive={i === 2 ? '#fbbf24' : '#34d399'} emissiveIntensity={1.8} toneMapped={false} />
              </mesh>
              <mesh position={[0.15, 0, 0]}>
                <boxGeometry args={[0.075, 0.016, 0.01]} />
                <meshStandardMaterial color="#65727e" roughness={0.5} />
              </mesh>
            </group>
          ))}
        </group>
      );
    case 'business-po':
      return (
        <group position={[-1.24, 1.065, 0.33]}>
          <Books position={[-0.03, 0.0, 0.02]} colors={['#f2eadc', '#a3e635', '#2b7d80']} rotation={0.12} />
          <group position={[0.17, 0.1, -0.02]} rotation={[-0.18, -0.2, 0]}>
            <RoundedBox args={[0.24, 0.21, 0.024]} radius={0.018} smoothness={2} castShadow>
              <meshStandardMaterial color="#fcfaf5" roughness={0.6} />
            </RoundedBox>
            {[0.055, 0.09, 0.135].map((h, i) => (
              <mesh key={i} position={[-0.065 + i * 0.06, -0.075 + h / 2, 0.016]}>
                <boxGeometry args={[0.04, h, 0.008]} />
                <meshStandardMaterial color={['#a3e635', '#2b7d80', '#d9855d'][i]} roughness={0.5} />
              </mesh>
            ))}
          </group>
        </group>
      );
    case 'whitehat':
      return (
        <>
          <group position={[-1.22, 1.065, 0.31]}>
            <mesh position={[0, 0.118, 0]} castShadow>
              <cylinderGeometry args={[0.064, 0.06, 0.235, 12]} />
              <meshStandardMaterial color="#e2474d" roughness={0.32} metalness={0.45} />
            </mesh>
            <mesh position={[0, 0.238, 0]}>
              <cylinderGeometry args={[0.058, 0.064, 0.012, 12]} />
              <meshStandardMaterial color="#cfd6dc" roughness={0.25} metalness={0.8} />
            </mesh>
            <mesh position={[0, 0.13, 0.061]}>
              <boxGeometry args={[0.035, 0.11, 0.006]} />
              <meshStandardMaterial color="#f8c6c8" roughness={0.5} />
            </mesh>
          </group>
          {/* Vertical side monitor */}
          <group position={[0.64, 0, 0.63]} rotation={[0, Math.PI, 0]}>
            <mesh position={[0, 1.08, 0]} castShadow>
              <cylinderGeometry args={[0.11, 0.13, 0.024, 14]} />
              <meshStandardMaterial color="#e3e5e7" roughness={0.4} metalness={0.3} />
            </mesh>
            <mesh position={[0, 1.25, 0]} castShadow>
              <boxGeometry args={[0.05, 0.32, 0.045]} />
              <meshStandardMaterial color="#cfd4d8" roughness={0.4} metalness={0.4} />
            </mesh>
            <group position={[0, 1.66, 0.01]} rotation={[-0.03, 0, 0]}>
              <RoundedBox args={[0.44, 0.76, 0.05]} radius={0.03} smoothness={3} castShadow>
                <meshStandardMaterial color="#1f2932" roughness={0.35} metalness={0.2} />
              </RoundedBox>
              <mesh position={[0, 0, 0.028]}>
                <planeGeometry args={[0.385, 0.68]} />
                <meshBasicMaterial map={miniTerminalTex} toneMapped={false} />
              </mesh>
            </group>
          </group>
        </>
      );
    case 'game-designer':
      return (
        <group position={[-1.24, 1.065, 0.31]}>
          <group position={[-0.07, 0.145, 0.02]}>
            <mesh castShadow>
              <icosahedronGeometry args={[0.145, 0]} />
              <meshStandardMaterial color={accent} roughness={0.42} flatShading />
            </mesh>
            <mesh scale={1.015}>
              <icosahedronGeometry args={[0.145, 0]} />
              <meshBasicMaterial color="#0b3b3a" wireframe />
            </mesh>
          </group>
          <group position={[0.17, 0.0, 0.0]}>
            <mesh position={[0, 0.045, 0]} castShadow>
              <cylinderGeometry args={[0.075, 0.06, 0.09, 8]} />
              <meshStandardMaterial color="#e8dfd2" roughness={0.7} flatShading />
            </mesh>
            <mesh position={[0, 0.13, 0]} castShadow>
              <cylinderGeometry args={[0.025, 0.03, 0.1, 6]} />
              <meshStandardMaterial color="#7a5539" roughness={0.85} />
            </mesh>
            <mesh position={[0, 0.24, 0]} castShadow>
              <coneGeometry args={[0.115, 0.18, 7]} />
              <meshStandardMaterial color="#2f8f5b" roughness={0.8} flatShading />
            </mesh>
            <mesh position={[0, 0.345, 0]} castShadow>
              <coneGeometry args={[0.085, 0.15, 7]} />
              <meshStandardMaterial color="#3aa56a" roughness={0.8} flatShading />
            </mesh>
          </group>
        </group>
      );
    case 'composer':
      return (
        <group position={[-1.24, 1.065, 0.32]} rotation={[0, 0.16, 0]}>
          <RoundedBox args={[0.42, 0.045, 0.32]} radius={0.03} smoothness={3} position={[0, 0.023, 0]} castShadow>
            <meshStandardMaterial color="#25313c" roughness={0.42} metalness={0.2} />
          </RoundedBox>
          {['#e879f9', '#fbbf24', '#38bdf8', '#34d399', '#a78bfa', '#fb7185'].map((c, i) => (
            <RoundedBox
              key={c}
              args={[0.095, 0.022, 0.095]}
              radius={0.018}
              smoothness={2}
              position={[-0.125 + (i % 3) * 0.125, 0.056, -0.06 + Math.floor(i / 3) * 0.12]}
              castShadow
            >
              <meshStandardMaterial color={c} emissive={c} emissiveIntensity={0.25} roughness={0.45} />
            </RoundedBox>
          ))}
        </group>
      );
    default:
      return null;
  }
}

type CubicleProps = {
  agent: AgentDef;
  agentState: AgentRuntime;
  run?: ActiveRun;
  selected: boolean;
  fired?: boolean;
  away?: boolean;
  awayLabel?: string | null;
  focusMode: boolean;
  showOverlays: boolean;
  lightsOff?: boolean;
  portal: RefObject<HTMLElement | null>;
  onSelect: (agentId: string) => void;
  onOpenApproval?: (agentId: string) => void;
};

function CubicleComponent({
  agent,
  agentState,
  run,
  selected,
  fired = false,
  away = false,
  awayLabel = null,
  focusMode,
  showOverlays,
  lightsOff = false,
  portal,
  onSelect,
  onOpenApproval,
}: CubicleProps) {
  const pos = deskPosition(agent);
  const a = agent.appearance;
  const screenTex = useOwnTexture(() => makeScreenTexture(agent.id, a.accent), [agent.id, a.accent]);
  const boardTex = useOwnTexture(() => makePinboardTexture(a.accent), [a.accent]);
  const keyboardTex = keyboardTexture();
  const contactTex = softShadowTexture();
  const glowTex = glowTexture();

  const approval = agentState.approval?.status === 'pending' ? agentState.approval : null;
  const working = !fired && !away && !approval && (Boolean(run) || agentState.status === 'working');
  const runThought = run?.thought ?? (agentState.status === 'working' ? agentState.lastThought : null);
  const statusLine = fired
    ? 'Let go — packing my desk…'
    : approval
      ? `Needs your approval · ${approval.title}`
      : away
        ? `Away · ${awayLabel || 'on a break'}`
        : working
          ? runThought?.text || 'In focus — working…'
          : agentState.lastMessage || 'Ready for a new brief.';
  const waiting = agentState.queue?.length || 0;
  // Stable handlers: a new one counts as a change of the 3D scene and has the whole office redrawn.
  const select = useCallback(() => onSelect(agent.id), [onSelect, agent.id]);
  const clickDesk = useCallback(
    (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      select();
    },
    [select]
  );
  const rugColor = useMemo(() => `#${new THREE.Color('#efe6d6').lerp(new THREE.Color(a.accent), 0.34).getHexString()}`, [a.accent]);

  return (
    <group position={[pos.x, 0, pos.z]} onClick={clickDesk}>
      {/* Soft contact shadow grounds the furniture on the pale oak floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.022, 0.12]}>
        <planeGeometry args={[4.75, 4.3]} />
        <meshBasicMaterial map={contactTex} transparent opacity={0.42} depthWrite={false} />
      </mesh>

      <StaticBatch>
      {/* Personal rug in the specialist's colour */}
      <RoundedBox args={[3.95, 0.02, 2.7]} radius={0.01} smoothness={1} position={[-0.1, 0.006, -0.42]} receiveShadow>
        <meshStandardMaterial color={rugColor} roughness={0.97} />
      </RoundedBox>
      <RoundedBox args={[3.6, 0.02, 2.36]} radius={0.01} smoothness={1} position={[-0.1, 0.0085, -0.42]} receiveShadow>
        <meshStandardMaterial color="#f3ecdf" roughness={0.97} />
      </RoundedBox>
      {/* ---------- Cubicle partitions ---------- */}
      <mesh position={[0, 0.88, -2.02]} castShadow receiveShadow>
        <boxGeometry args={[4.48, 1.76, 0.12]} />
        <meshStandardMaterial color={PANEL} roughness={0.93} />
      </mesh>
      <mesh position={[0, 1.78, -2.02]} castShadow>
        <boxGeometry args={[4.56, 0.07, 0.17]} />
        <meshStandardMaterial color={WOOD_TOP} roughness={0.55} />
      </mesh>
      {[-2.22, 2.22].map((x) => (
        <group key={x}>
          <mesh position={[x, 0.88, -2.02]} castShadow>
            <boxGeometry args={[0.07, 1.76, 0.17]} />
            <meshStandardMaterial color={WOOD_TOP} roughness={0.55} />
          </mesh>
          {/* Wing panel only near the back partition, leaving a real side doorway to walk out */}
          <mesh position={[x, 0.66, -1.44]} castShadow receiveShadow>
            <boxGeometry args={[0.09, 1.32, 1.16]} />
            <meshStandardMaterial color={PANEL} roughness={0.93} />
          </mesh>
          <mesh position={[x, 1.35, -1.44]} castShadow>
            <boxGeometry args={[0.14, 0.055, 1.22]} />
            <meshStandardMaterial color={WOOD_TOP} roughness={0.55} />
          </mesh>
          <mesh position={[x, 0.04, -1.44]}>
            <boxGeometry args={[0.11, 0.08, 1.16]} />
            <meshStandardMaterial color="#e3ded5" roughness={0.85} />
          </mesh>
        </group>
      ))}

      {/* Pinboard on the back partition */}
      <mesh position={[0.92, 1.3, -1.958]}>
        <boxGeometry args={[1.35, 0.86, 0.024]} />
        <meshStandardMaterial color="#d8b381" roughness={0.58} />
      </mesh>
      <mesh position={[0.92, 1.3, -1.943]}>
        <planeGeometry args={[1.25, 0.76]} />
        <meshStandardMaterial map={boardTex} roughness={0.85} />
      </mesh>
      {/* Sticky notes */}
      <mesh position={[-1.32, 1.38, -1.955]} rotation={[0, 0, 0.06]}>
        <planeGeometry args={[0.2, 0.2]} />
        <meshStandardMaterial color={a.accent} roughness={0.82} />
      </mesh>
      <mesh position={[-1.06, 1.1, -1.955]} rotation={[0, 0, -0.05]}>
        <planeGeometry args={[0.18, 0.18]} />
        <meshStandardMaterial color="#f7e2a1" roughness={0.85} />
      </mesh>

      {/* ---------- Desk ---------- */}
      <RoundedBox args={[3.82, 0.085, 1.27]} radius={0.045} smoothness={3} position={[0, 1.02, 0.68]} castShadow receiveShadow>
        <meshStandardMaterial color={WOOD_TOP} roughness={0.5} />
      </RoundedBox>
      {/* Thin front edge detail */}
      <mesh position={[0, 0.985, 1.308]}>
        <boxGeometry args={[3.76, 0.03, 0.025]} />
        <meshStandardMaterial color={WOOD_EDGE} roughness={0.55} />
      </mesh>
      {/* White metal legs */}
      {[
        [-1.66, 0.2],
        [-1.66, 1.16],
        [1.66, 0.2],
        [1.66, 1.16],
      ].map(([x, z], i) => (
        <mesh key={i} position={[x, 0.5, z]} castShadow>
          <boxGeometry args={[0.075, 1.0, 0.075]} />
          <meshStandardMaterial color={WHITE_METAL} roughness={0.45} metalness={0.2} />
        </mesh>
      ))}
      <mesh position={[0, 0.12, 0.2]} castShadow>
        <boxGeometry args={[3.3, 0.055, 0.07]} />
        <meshStandardMaterial color={WHITE_METAL} roughness={0.45} metalness={0.2} />
      </mesh>
      <mesh position={[0, 0.86, 0.2]}>
        <boxGeometry args={[3.32, 0.07, 0.055]} />
        <meshStandardMaterial color={WHITE_METAL} roughness={0.45} metalness={0.2} />
      </mesh>
      <mesh position={[0, 0.88, 1.16]}>
        <boxGeometry args={[3.32, 0.07, 0.055]} />
        <meshStandardMaterial color={WHITE_METAL} roughness={0.45} metalness={0.2} />
      </mesh>
      {/* Modesty panel (left portion) */}
      <mesh position={[-0.46, 0.76, 1.195]} castShadow receiveShadow>
        <boxGeometry args={[2.52, 0.36, 0.035]} />
        <meshStandardMaterial color="#f4f1eb" roughness={0.78} />
      </mesh>
      {/* Drawer pedestal on the right */}
      <RoundedBox args={[0.62, 0.58, 0.62]} radius={0.04} smoothness={2} position={[1.38, 0.67, 0.76]} castShadow>
        <meshStandardMaterial color="#f6f4ef" roughness={0.65} />
      </RoundedBox>
      {[0.84, 0.54].map((y) => (
        <group key={y}>
          <RoundedBox args={[0.56, 0.24, 0.03]} radius={0.025} smoothness={2} position={[1.38, y, 1.078]} castShadow>
            <meshStandardMaterial color="#fbfaf7" roughness={0.6} />
          </RoundedBox>
          <mesh position={[1.38, y + 0.04, 1.1]}>
            <boxGeometry args={[0.16, 0.025, 0.025]} />
            <meshStandardMaterial color="#b7aa97" roughness={0.45} metalness={0.25} />
          </mesh>
        </group>
      ))}
      {/* PC tower under desk */}
      <RoundedBox args={[0.23, 0.48, 0.45]} radius={0.035} smoothness={2} position={[-1.46, 0.3, 0.76]} castShadow>
        <meshStandardMaterial color="#2a3641" roughness={0.42} metalness={0.3} />
      </RoundedBox>
      <mesh position={[-1.46, 0.33, 0.99]}>
        <boxGeometry args={[0.022, 0.28, 0.02]} />
        <meshStandardMaterial color={a.accent} emissive={a.accent} emissiveIntensity={1.5} toneMapped={false} />
      </mesh>

      {/* ---------- Desktop items ---------- */}
      {/* Desk mat */}
      <RoundedBox args={[1.74, 0.014, 0.82]} radius={0.06} smoothness={2} position={[-0.5, 1.068, 0.48]} receiveShadow>
        <meshStandardMaterial color="#e5dfd4" roughness={0.92} />
      </RoundedBox>
      {/* Keyboard */}
      <group position={[-0.52, 1.086, 0.53]} rotation={[0, 0, 0]}>
        <RoundedBox args={[0.8, 0.036, 0.26]} radius={0.032} smoothness={2} castShadow>
          <meshStandardMaterial color="#2b3742" roughness={0.55} />
        </RoundedBox>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.019, 0]}>
          <planeGeometry args={[0.74, 0.22]} />
          <meshBasicMaterial map={keyboardTex} toneMapped={false} />
        </mesh>
      </group>
      {/* Mouse */}
      <RoundedBox args={[0.105, 0.04, 0.17]} radius={0.045} smoothness={3} position={[0.08, 1.09, 0.57]} rotation={[0, -0.12, 0]} castShadow>
        <meshStandardMaterial color="#f4f2ed" roughness={0.45} />
      </RoundedBox>

      {/* Monitor — centered directly in front of the specialist, screen facing them */}
      <group position={[-0.52, 0, 0.84]} rotation={[0, Math.PI, 0]}>
        <mesh position={[0, 1.074, 0.02]} castShadow>
          <cylinderGeometry args={[0.16, 0.185, 0.024, 18]} />
          <meshStandardMaterial color="#e8e8e6" roughness={0.35} metalness={0.35} />
        </mesh>
        <mesh position={[0, 1.25, -0.015]} castShadow>
          <boxGeometry args={[0.055, 0.33, 0.05]} />
          <meshStandardMaterial color="#d4d8db" roughness={0.35} metalness={0.4} />
        </mesh>
        <group position={[0, 1.66, 0.0]} rotation={[-0.04, 0, 0]}>
          <RoundedBox args={[1.2, 0.735, 0.055]} radius={0.035} smoothness={3} castShadow>
            <meshStandardMaterial color="#1f2932" roughness={0.32} metalness={0.25} />
          </RoundedBox>
          {/* Screen faces the specialist (local +z → world -z after the 180° turn) */}
          <mesh position={[0, 0.004, 0.031]}>
            <planeGeometry args={[1.11, 0.64]} />
            <meshBasicMaterial map={screenTex} toneMapped={false} />
          </mesh>
          <mesh position={[0, 0.342, 0.032]}>
            <sphereGeometry args={[0.012, 8, 6]} />
            <meshStandardMaterial color="#0a1016" roughness={0.3} />
          </mesh>
          <mesh position={[0, -0.386, 0.032]}>
            <boxGeometry args={[0.34, 0.018, 0.018]} />
            <meshStandardMaterial color={a.accent} emissive={a.accent} emissiveIntensity={1.7} toneMapped={false} />
          </mesh>
          {/* Styled monitor back (visible from the camera) */}
          <RoundedBox args={[0.48, 0.22, 0.024]} radius={0.07} smoothness={2} position={[0, -0.03, -0.037]}>
            <meshStandardMaterial color="#2a3743" roughness={0.42} metalness={0.25} />
          </RoundedBox>
          <mesh position={[0, 0.06, -0.052]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.085, 0.085, 0.018, 6]} />
            <meshStandardMaterial color={a.accent} emissive={a.accent} emissiveIntensity={1.1} roughness={0.45} toneMapped={false} />
          </mesh>
          <mesh position={[0, -0.385, -0.033]}>
            <boxGeometry args={[0.34, 0.018, 0.014]} />
            <meshStandardMaterial color={a.accent} emissive={a.accent} emissiveIntensity={1.6} toneMapped={false} />
          </mesh>
        </group>
      </group>

      {/* Accessories */}
      <DeskLamp color={a.accent} />
      <DeskMug color={a.accent} />
      <Notebook accent={a.accent} />
      <DeskPlant position={[1.68, 1.064, 0.99]} scale={0.95} pot="#f4eee4" />
      <RoleProps agent={agent} />
      </StaticBatch>

      {/* ---------- Lights off: only the monitors glow ---------- */}
      {lightsOff && !fired && (
        <group>
          <pointLight position={[-0.52, 1.58, 0.26]} color={a.accent} intensity={5.4} distance={4.4} decay={2} />
          <mesh position={[-0.52, 1.66, 0.95]}>
            <planeGeometry args={[2.0, 1.45]} />
            <meshBasicMaterial map={glowTex} color={a.accent} transparent opacity={0.5} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
          </mesh>
        </group>
      )}

      {/* ---------- The specialist ---------- */}
      <Character agent={agent} working={working} selected={selected} fired={fired} away={away} onSelect={select} />

      {/* ---------- Overlays: desk text box + thought cloud ---------- */}
      {showOverlays && (
        <>
          <DeskLabel
            agent={agent}
            active={selected}
            dimmed={focusMode && !selected}
            working={working}
            fired={fired}
            away={away}
            approval={Boolean(approval)}
            statusLine={waiting ? `+${waiting} queued · ${statusLine}` : statusLine}
            portal={portal}
            onClick={select}
          />
          <ThoughtCloud
            agent={agent}
            working={working}
            runThought={runThought}
            lastThought={agentState.lastThought}
            portal={portal}
            onClick={select}
          />
        </>
      )}
      {approval && (
        <ApprovalCloud
          agent={agent}
          approval={approval}
          portal={portal}
          onOpen={() => onOpenApproval?.(agent.id)}
          onSelect={select}
        />
      )}
    </group>
  );
}

/**
 * Cubicles are expensive (lots of meshes), so skip re-rendering while the agent is
 * only streaming answer text — the 3D office only cares about status + thought step.
 */
export const Cubicle = memo(
  CubicleComponent,
  (prev, next) =>
    prev.agent === next.agent &&
    prev.agentState === next.agentState &&
    prev.run?.runId === next.run?.runId &&
    prev.run?.thought?.ts === next.run?.thought?.ts &&
    prev.selected === next.selected &&
    prev.fired === next.fired &&
    prev.away === next.away &&
    prev.awayLabel === next.awayLabel &&
    prev.focusMode === next.focusMode &&
    prev.showOverlays === next.showOverlays &&
    prev.lightsOff === next.lightsOff &&
    prev.portal === next.portal &&
    prev.onSelect === next.onSelect &&
    prev.onOpenApproval === next.onOpenApproval
);
