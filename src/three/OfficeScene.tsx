import { Suspense, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { AGENTS } from '../agents';
import type { ActiveRun, AgentDef, AgentRuntime, Project } from '../types';
import {
  OFFICE,
  OVERVIEW_CAMERA,
  breakSpotsFor,
  buildBreakPath,
  deskPosition,
  extraRowsForAgents,
  makePath2D,
  overviewGoalFor,
  type BreakKind,
  type BreakSpot,
} from './layout';
import { FramePacer } from './FramePacer';
import { OfficeRoom as Room } from './OfficeRoom';
import { Cubicle } from './Cubicle';
import { BreakCorner as Corner, BreakWalker, type BreakState } from './BreakCorner';
import { GameLounge as Lounge } from './GameLounge';
import { StillContext, useStill } from './motion';

// The room itself never changes while agents report their steps.
const OfficeRoom = memo(Room);
const BreakCorner = memo(Corner);
const GameLounge = memo(Lounge);

export interface FocusRequest {
  agentId: string | null;
  nonce: number;
}

type OfficeSceneProps = {
  project: Project | null;
  ghosts?: Array<{ agent: AgentDef; state: AgentRuntime }>;
  runs: Record<string, ActiveRun>;
  selectedAgentId: string | null;
  focus: FocusRequest;
  showOverlays: boolean;
  autoRotate: boolean;
  lightsOff: boolean;
  /** Animations disabled: everyone stays seated and the office is drawn only when something changes. */
  still: boolean;
  /** Agents who must stay at their desk for an active goal (lead, checker, queued task owners). */
  reservedIds?: string[];
  onSelectAgent: (agentId: string) => void;
  onOpenApproval: (agentId: string) => void;
};

function overviewGoalForRows(extraRows: number) {
  const g = overviewGoalFor(extraRows);
  return { pos: new THREE.Vector3(...g.pos), target: new THREE.Vector3(...g.target) };
}

function goalFor(
  agentId: string | null,
  camera: THREE.Camera,
  size: { width: number; height: number },
  panelWidth: number,
  extraRows: number,
  agentMap: Record<string, AgentDef>
) {
  if (agentId && agentMap[agentId]) {
    const desk = deskPosition(agentMap[agentId]);
    const offset = new THREE.Vector3(9.8, 11.6, 16.2);
    const target = new THREE.Vector3(desk.x, 1.45, desk.z + 0.22);
    // Shift the look-at point toward screen-right so the focused desk sits in the
    // open area left of the agent panel, not underneath it. Computed in world units
    // from the real panel pixel width so it works at any window size.
    const fov = camera instanceof THREE.PerspectiveCamera ? camera.fov : OVERVIEW_CAMERA.fov;
    const visibleHeight = 2 * offset.length() * Math.tan((fov * Math.PI) / 360);
    const pxPerUnit = size.height / Math.max(1, visibleHeight);
    const shiftPx = panelWidth > 0 ? panelWidth / 2 + 16 : 0;
    const screenRight = new THREE.Vector3(0.943, 0, -0.332);
    target.addScaledVector(screenRight, shiftPx / Math.max(1, pxPerUnit));
    return { pos: target.clone().add(offset), target };
  }
  return overviewGoalForRows(extraRows);
}

function easeInOutCubic(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function CameraRig({ focus, extraRows, agentMap }: { focus: FocusRequest; extraRows: number; agentMap: Record<string, AgentDef> }) {
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  const still = useStill();
  const size = useThree((s) => s.size);
  const controls = useThree((s) => s.controls) as unknown as
    | { target: THREE.Vector3; update: () => void; addEventListener: (t: string, fn: () => void) => void; removeEventListener: (t: string, fn: () => void) => void }
    | null;

  const initialized = useRef(false);
  const tween = useRef<{
    t: number;
    dur: number;
    fromPos: THREE.Vector3;
    fromTarget: THREE.Vector3;
    toPos: THREE.Vector3;
    toTarget: THREE.Vector3;
  } | null>(null);

  useEffect(() => {
    if (!controls) return;
    const overview = overviewGoalForRows(extraRows);
    const panelWidth = window.innerWidth <= 940 ? 0 : window.innerWidth <= 1320 ? 412 : 438;
    if (!initialized.current) {
      initialized.current = true;
      camera.position.copy(overview.pos);
      controls.target.copy(overview.target);
      controls.update();
      // If the app asked for focus before controls mounted, honour it now.
      if (focus.agentId) {
        const g = goalFor(focus.agentId, camera, size, panelWidth, extraRows, agentMap);
        camera.position.copy(g.pos);
        controls.target.copy(g.target);
        controls.update();
      }
      return;
    }
    const goal = goalFor(focus.agentId, camera, size, panelWidth, extraRows, agentMap);
    if (still) {
      tween.current = null;
      camera.position.copy(goal.pos);
      controls.target.copy(goal.target);
      controls.update();
      invalidate();
      return;
    }
    tween.current = {
      t: 0,
      dur: focus.agentId ? 0.95 : 0.9,
      fromPos: camera.position.clone(),
      fromTarget: controls.target.clone(),
      toPos: goal.pos,
      toTarget: goal.target,
    };
    const cancel = () => {
      tween.current = null;
    };
    controls.addEventListener('start', cancel);
    return () => controls.removeEventListener('start', cancel);
    // extraRows is included so loading a project with custom employees (or switching
    // floors) re-frames the overview camera automatically.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus.nonce, controls, extraRows]);

  useFrame((_state, delta) => {
    const tw = tween.current;
    if (!tw || !controls) return;
    tw.t = Math.min(1, tw.t + delta / tw.dur);
    const e = easeInOutCubic(tw.t);
    camera.position.lerpVectors(tw.fromPos, tw.toPos, e);
    controls.target.lerpVectors(tw.fromTarget, tw.toTarget, e);
    controls.update();
    if (tw.t >= 1) tween.current = null;
  });

  return null;
}

const BREAK_WALK_SPEED = 1.55; // world units per second
const BREAK_STAY_MIN = 13000;
const BREAK_STAY_RAND = 11000;

type BreakOptions = { stayMs?: number; speed?: number };

function makeBreakItem(agent: AgentDef, spot: BreakSpot, now: number, key: number, opts?: BreakOptions, extraRows = 0): BreakState {
  const path = buildBreakPath(agent, spot, extraRows);
  const backPath = makePath2D([...path.points].reverse() as Array<[number, number]>);
  const speed = opts?.speed && opts.speed > 0 ? opts.speed : BREAK_WALK_SPEED;
  const minWalk = opts?.speed ? 500 : 2200;
  const walkMs = Math.round(Math.max(minWalk, Math.min(17000, (path.total / speed) * 1000)));
  const returnMs = Math.round(Math.max(minWalk, Math.min(17000, (backPath.total / speed) * 1000)));
  const stayMs = Math.round(opts?.stayMs ?? BREAK_STAY_MIN + Math.random() * BREAK_STAY_RAND);
  return { key, agent, spot, startAt: now, walkMs, stayMs, returnMs, path, backPath };
}

const EMPTY_AGENT_STATE = Object.fromEntries(
  AGENTS.map((a) => [
    a.id,
    {
      modelId: a.defaultModel,
      effort: a.defaultEffort,
      status: 'idle',
      lastRunStatus: null,
      lastMessage: 'Ready for the first brief.',
      lastThought: null,
      lastThoughtAt: null,
      lastRunAt: null,
      sessions: {},
    } satisfies AgentRuntime,
  ])
) as Record<string, AgentRuntime>;

export const Lights = memo(function Lights({ lightsOff = false }: { lightsOff?: boolean }) {
  if (lightsOff) {
    // Lights off: no office lighting. Everything is dark except a faint blue moonlight and the
    // glowing monitors / game screens (local point lights attached to each monitor in Cubicle).
    return (
      <>
        <Environment frames={1} resolution={64} environmentIntensity={0.045}>
          <color attach="background" args={['#070b16']} />
          <Lightformer position={[0, 9, 2]} rotation-x={Math.PI / 2} scale={[16, 10, 1]} intensity={0.35} color="#31498f" />
          <Lightformer position={[-9, 3, -4]} rotation-y={Math.PI / 2} scale={[10, 5, 1]} intensity={0.28} color="#263b72" />
        </Environment>
        <ambientLight intensity={0.045} color="#9db2ff" />
        <hemisphereLight args={['#22366c', '#04060b', 0.14]} />
        <directionalLight
          position={[15, 25, 15]}
          intensity={0.2}
          color="#7f9cff"
          castShadow
          shadow-mapSize-width={2048}
          shadow-mapSize-height={2048}
          shadow-camera-left={-22}
          shadow-camera-right={22}
          shadow-camera-top={23}
          shadow-camera-bottom={20}
          shadow-camera-near={1}
          shadow-camera-far={85}
          shadow-bias={-0.00035}
          shadow-normalBias={0.04}
        />
        <directionalLight position={[-16, 12, 8]} intensity={0.04} color="#4b62c4" />
      </>
    );
  }
  return (
    <>
      {/* Soft studio reflections, rendered once from these panels (no image to download) */}
      <Environment frames={1} resolution={128} environmentIntensity={0.3}>
        <color attach="background" args={['#cfd6da']} />
        <Lightformer position={[0, 9, 2]} rotation-x={Math.PI / 2} scale={[16, 10, 1]} intensity={2.2} color="#fff3df" />
        <Lightformer position={[-9, 3, -4]} rotation-y={Math.PI / 2} scale={[10, 5, 1]} intensity={1.7} color="#d9ebff" />
        <Lightformer position={[9, 3, 6]} rotation-y={-Math.PI / 2} scale={[8, 5, 1]} intensity={1.4} color="#ffd9ae" />
        <Lightformer position={[0, -5, 0]} rotation-x={-Math.PI / 2} scale={[20, 20, 1]} intensity={0.5} color="#c9a77c" />
      </Environment>
      <ambientLight intensity={0.2} color="#f6f4f0" />
      <hemisphereLight args={['#e8f3ff', '#c79f74', 0.36]} />
      <directionalLight
        position={[15, 25, 15]}
        intensity={2.95}
        color="#ffe9c8"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-22}
        shadow-camera-right={22}
        shadow-camera-top={23}
        shadow-camera-bottom={-20}
        shadow-camera-near={1}
        shadow-camera-far={85}
        shadow-bias={-0.00035}
        shadow-normalBias={0.04}
      />
      <directionalLight position={[-16, 12, 8]} intensity={0.34} color="#d2e6ff" />
      <directionalLight position={[0, 8, 26]} intensity={0.14} color="#fff4e4" />
    </>
  );
});

/** Animated ping-pong ball: rallies between two players or bounces for solo practice. */
function TableTennisFx({ items }: { items: BreakState[] }) {
  const ballRef = useRef<THREE.Mesh>(null);
  useFrame((state) => {
    const ball = ballRef.current;
    if (!ball) return;
    const now = Date.now();
    const t = state.clock.elapsedTime;
    const doing = items.filter((b) => {
      const e = now - b.startAt;
      return b.spot.kind === 'tt' && e >= b.walkMs && e < b.walkMs + b.stayMs;
    });
    if (!doing.length) {
      ball.visible = false;
      return;
    }
    ball.visible = true;
    const west = doing.some((b) => b.spot.id === 'tt-west');
    const east = doing.some((b) => b.spot.id === 'tt-east');
    const cx = 11.95;
    const cz = -0.45;
    if (west && east) {
      const phase = (t / 0.95) % 2;
      const leg = phase < 1 ? phase : 2 - phase;
      const dir = phase < 1 ? 1 : -1;
      ball.position.set(cx + (leg * 2 - 1) * 1.75, 1.02 + Math.sin(leg * Math.PI) * 0.5, cz + Math.sin(leg * Math.PI * 2) * 0.2 * dir);
    } else {
      const side = west ? -1 : 1;
      const p = (t * 1.1) % 1;
      ball.position.set(cx + side * (1.2 - p * 0.55), 1.0 + Math.abs(Math.sin(p * Math.PI)) * 0.42, cz + Math.sin(p * Math.PI * 2) * 0.26);
    }
  });
  return (
    <mesh ref={ballRef} visible={false} castShadow>
      <sphereGeometry args={[0.075, 12, 10]} />
      <meshStandardMaterial color="#ffb547" emissive="#ff9f1c" emissiveIntensity={0.9} roughness={0.45} />
    </mesh>
  );
}

export function OfficeScene({
  project,
  ghosts = [],
  runs,
  selectedAgentId,
  focus,
  showOverlays,
  autoRotate,
  lightsOff,
  still,
  reservedIds,
  onSelectAgent,
  onOpenApproval,
}: OfficeSceneProps) {
  const ghostList = ghosts || [];
  const baseStates = project?.agents || EMPTY_AGENT_STATE;
  const states = useMemo<Record<string, AgentRuntime>>(() => {
    const map: Record<string, AgentRuntime> = { ...baseStates };
    for (const g of ghostList) map[g.agent.id] = g.state;
    return map;
  }, [baseStates, ghostList]);
  const team = useMemo<AgentDef[]>(() => {
    const fired = new Set(project?.firedBaseAgents || []);
    return [
      ...AGENTS.filter((a) => !fired.has(a.id)),
      ...(project?.customAgents || []),
      ...ghostList.map((g) => g.agent),
    ];
  }, [project?.customAgents, project?.firedBaseAgents, ghostList]);
  const ghostIds = useMemo(() => new Set(ghostList.map((g) => g.agent.id)), [ghostList]);
  const teamMap = useMemo<Record<string, AgentDef>>(() => Object.fromEntries(team.map((a) => [a.id, a])), [team]);
  const extraRows = extraRowsForAgents(team);
  const focusMode = Boolean(selectedAgentId);
  const portalRef = useRef<HTMLDivElement>(null);

  /* ---------- Idle breaks: water, tea from the vending machine, lunch, nap ---------- */
  const projectId = project?.id ?? null;
  const reservedSet = useMemo(() => new Set(reservedIds || []), [reservedIds]);
  const liveRef = useRef({ projectId, team, states, runs, ghostIds, extraRows, reservedSet, still });
  liveRef.current = { projectId, team, states, runs, ghostIds, extraRows, reservedSet, still };
  const breaksRef = useRef<Record<string, BreakState>>({});
  const [breaks, setBreaks] = useState<Record<string, BreakState>>({});
  const nextBreakAtRef = useRef<Record<string, number>>({});
  const autoPausedUntilRef = useRef(0);
  const breakSeqRef = useRef(1);

  const commitBreaks = useCallback((next: Record<string, BreakState>) => {
    breaksRef.current = next;
    setBreaks(next);
  }, []);

  const agentBusy = useCallback((id: string) => {
    const l = liveRef.current;
    return Boolean(
      l.runs[id] ||
        l.states[id]?.status === 'working' ||
        l.ghostIds.has(id) ||
        l.states[id]?.approval?.status === 'pending' ||
        l.reservedSet.has(id)
    );
  }, []);

  const startBreakFor = useCallback(
    (agentId: string, kind?: BreakKind, opts?: BreakOptions): boolean => {
      const l = liveRef.current;
      if (!l.projectId || l.still) return false;
      const agent = l.team.find((a) => a.id === agentId);
      if (!agent || agentBusy(agentId)) return false;
      const current = breaksRef.current;
      if (current[agentId]) return false;
      const occupied = new Set(Object.values(current).map((b) => b.spot.id));
      const options = breakSpotsFor(l.extraRows).filter((s) => !occupied.has(s.id) && (!kind || s.kind === kind));
      if (!options.length) return false;
      const spot = options[Math.floor(Math.random() * options.length)];
      commitBreaks({ ...current, [agentId]: makeBreakItem(agent, spot, Date.now(), breakSeqRef.current++, opts, l.extraRows) });
      return true;
    },
    [agentBusy, commitBreaks]
  );

  const finishBreak = useCallback(
    (agentId: string) => {
      const current = breaksRef.current;
      if (!current[agentId]) return;
      const next = { ...current };
      delete next[agentId];
      commitBreaks(next);
      nextBreakAtRef.current[agentId] = Date.now() + 14000 + Math.random() * 26000;
    },
    [commitBreaks]
  );

  // Reset all break activity when the floor changes or animations are switched.
  useEffect(() => {
    breaksRef.current = {};
    nextBreakAtRef.current = {};
    autoPausedUntilRef.current = 0;
    setBreaks({});
  }, [projectId, still]);

  // Working, fired or removed agents never stay on a break.
  useEffect(() => {
    const current = breaksRef.current;
    let changed = false;
    const next = { ...current };
    for (const id of Object.keys(next)) {
      const agent = teamMap[id];
      if (!agent || ghostIds.has(id) || runs[id] || states[id]?.status === 'working' || states[id]?.approval?.status === 'pending' || reservedSet.has(id)) {
        delete next[id];
        changed = true;
      }
    }
    if (changed) commitBreaks(next);
  }, [teamMap, ghostIds, runs, states, reservedSet, commitBreaks]);

  // Scheduler: idle agents wander off to the break corner every so often (pure UI, zero tokens).
  useEffect(() => {
    if (still) return;
    const tick = () => {
      const l = liveRef.current;
      if (!l.projectId) return;
      const now = Date.now();
      let next = breaksRef.current;
      let changed = false;
      for (const [id, b] of Object.entries(next)) {
        if (now >= b.startAt + b.walkMs + b.stayMs + b.returnMs) {
          if (next === breaksRef.current) next = { ...next };
          delete next[id];
          nextBreakAtRef.current[id] = now + 14000 + Math.random() * 26000;
          changed = true;
        }
      }
      // A debug "clear" pauses automatic breaks for two minutes so demos/tests stay deterministic.
      if (now < autoPausedUntilRef.current) {
        if (changed) commitBreaks(next);
        return;
      }
      const activeIds = new Set(l.team.map((a) => a.id));
      for (const id of Object.keys(nextBreakAtRef.current)) {
        if (!activeIds.has(id)) delete nextBreakAtRef.current[id];
      }
      const spots = breakSpotsFor(l.extraRows);
      l.team.forEach((agent, index) => {
        const st = l.states[agent.id];
        if (next[agent.id] || l.ghostIds.has(agent.id) || l.runs[agent.id] || st?.status === 'working' || st?.approval?.status === 'pending' || l.reservedSet.has(agent.id)) return;
        const due = nextBreakAtRef.current[agent.id];
        if (due == null) {
          // Stagger the first breaks so the office comes alive gradually.
          nextBreakAtRef.current[agent.id] = now + 4200 + (index % 10) * 1400 + Math.random() * 2400;
          return;
        }
        if (now < due) return;
        const occupied = new Set(Object.values(next).map((b) => b.spot.id));
        const options = spots.filter((s) => !occupied.has(s.id));
        if (!options.length) return;
        const spot = options[Math.floor(Math.random() * options.length)];
        if (next === breaksRef.current) next = { ...next };
        next[agent.id] = makeBreakItem(agent, spot, now, breakSeqRef.current++, undefined, l.extraRows);
        changed = true;
      });
      if (changed) commitBreaks(next);
    };
    tick();
    const timer = window.setInterval(tick, 650);
    return () => window.clearInterval(timer);
  }, [commitBreaks, still]);

  // Small test hook: window.dispatchEvent(new CustomEvent('nexus:break', { detail: { agentId, kind } }))
  // forces a break (kind: water | tea | lunch | nap) or clears them with { clear: true }.
  useEffect(() => {
    const onForce = (e: Event) => {
      const detail = ((e as CustomEvent).detail || {}) as {
        agentId?: string;
        kind?: BreakKind;
        clear?: boolean;
        stayMs?: number;
        speed?: number;
      };
      if (detail.clear) {
        breaksRef.current = {};
        nextBreakAtRef.current = {};
        autoPausedUntilRef.current = Date.now() + 120000;
        setBreaks({});
        return;
      }
      const opts: BreakOptions = { stayMs: detail.stayMs, speed: detail.speed };
      const l = liveRef.current;
      if (detail.agentId) {
        startBreakFor(detail.agentId, detail.kind, opts);
        return;
      }
      if (!detail.kind) return;
      const free = l.team.find((a) => !breaksRef.current[a.id] && !agentBusy(a.id));
      if (free) startBreakFor(free.id, detail.kind, opts);
    };
    window.addEventListener('nexus:break', onForce);
    return () => window.removeEventListener('nexus:break', onForce);
  }, [agentBusy, startBreakFor]);

  return (
    <div className={`office-scene${extraRows > 0 ? ' has-extras' : ''}${extraRows > 1 ? ' has-many-rows' : ''}${lightsOff ? ' is-night' : ''}`}>
      <Canvas
        shadows
        frameloop="demand"
        dpr={[1, 1.5]}
        gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
        camera={{ fov: OVERVIEW_CAMERA.fov, near: 0.5, far: 160, position: [...OVERVIEW_CAMERA.pos] }}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.02;
        }}
        aria-label="3D Nexus office with ten AI specialists at their desks"
      >
        <StillContext.Provider value={still}>
        <Suspense fallback={null}>
          <FramePacer active={autoRotate || lightsOff} still={still} />
          <Lights lightsOff={lightsOff} />
          <OfficeRoom extraRows={extraRows} lightsOff={lightsOff} />
          <BreakCorner />
          <GameLounge lightsOff={lightsOff} extraRows={extraRows} />
          {team.map((agent) => {
            const st: AgentRuntime =
              states[agent.id] ||
              EMPTY_AGENT_STATE[agent.id] || {
                modelId: agent.defaultModel,
                effort: agent.defaultEffort,
                status: 'idle',
                lastRunStatus: null,
                lastMessage: 'Ready when you are.',
                lastThought: null,
                lastThoughtAt: null,
                lastRunAt: null,
                sessions: {},
              };
            return (
              <Cubicle
                key={agent.id}
                agent={agent}
                agentState={st}
                run={runs[agent.id]}
                selected={selectedAgentId === agent.id}
                fired={ghostIds.has(agent.id)}
                away={Boolean(breaks[agent.id])}
                awayLabel={breaks[agent.id]?.spot.awayText || null}
                focusMode={focusMode}
                showOverlays={showOverlays}
                lightsOff={lightsOff}
                portal={portalRef}
                onSelect={onSelectAgent}
                onOpenApproval={onOpenApproval}
              />
            );
          })}
          <TableTennisFx items={Object.values(breaks).filter((b) => b.spot.kind === 'tt')} />
          {Object.values(breaks).map((item) => (
            <BreakWalker
              key={`${item.agent.id}-${item.key}`}
              item={item}
              showOverlays={showOverlays}
              portal={portalRef}
              onFinish={finishBreak}
              onSelect={onSelectAgent}
            />
          ))}
          <CameraRig focus={focus} extraRows={extraRows} agentMap={teamMap} />
          <OrbitControls
            makeDefault
            enablePan={false}
            enableDamping
            dampingFactor={0.085}
            rotateSpeed={0.6}
            zoomSpeed={0.85}
            minDistance={8.5}
            maxDistance={95}
            minPolarAngle={0.3}
            maxPolarAngle={1.33}
            minAzimuthAngle={-0.82}
            maxAzimuthAngle={0.98}
            autoRotate={autoRotate && !still}
            autoRotateSpeed={0.55}
          />
        </Suspense>
        </StillContext.Provider>
      </Canvas>
      {/* Stable portal target for desk text boxes + thought clouds (keeps Drei Html labels
          alive across re-renders and layered cleanly below app UI). */}
      <div ref={portalRef} className="office-overlays" />
    </div>
  );
}

export function useOfficeDeskCount() {
  return useMemo(() => OFFICE.cols.length * 2, []);
}
