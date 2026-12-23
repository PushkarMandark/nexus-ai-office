import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import {
  makeArcadeMarqueeTexture,
  makeArcadeScreenTexture,
  glowTexture,
  makeRoundRugTexture,
  makeStickyLabelTexture,
  makeTvGameTexture,
  useOwnTexture,
} from './textures';
import { useStill } from './motion';

/**
 * Front-right game lounge (moves forward with extra desk rows): a glowing TV on a media stand
 * running a colorful platformer and a neon arcade cabinet with a pixel-art space shooter.
 * Idle agents stand in front of the screens with controllers/joystick (BreakWalker pose "game").
 * Positions match layout.ts: game-tv = (4.65, 8.18 + 5.75·rows), game-arcade = (7.1, 8.18 + 5.75·rows).
 */
export function GameLounge({ lightsOff = false, extraRows = 0 }: { lightsOff?: boolean; extraRows?: number }) {
  const tvTex = useOwnTexture(() => makeTvGameTexture(), []);
  const arcadeTex = useOwnTexture(() => makeArcadeScreenTexture(), []);
  const marqueeTex = useOwnTexture(() => makeArcadeMarqueeTexture(), []);
  const signTex = useOwnTexture(() => makeStickyLabelTexture('GAME LOUNGE', '#0b1220', '#7dd3fc'), []);
  const glowTex = glowTexture();
  const rugTex = useOwnTexture(() => makeRoundRugTexture('#38bdf8', '#f0e6d6'), []);
  const tvGlowRef = useRef<THREE.MeshBasicMaterial>(null);
  const arcadeGlowRef = useRef<THREE.MeshBasicMaterial>(null);
  const tvLightRef = useRef<THREE.PointLight>(null);
  const arcadeLightRef = useRef<THREE.PointLight>(null);

  const still = useStill();
  useFrame((state) => {
    const t = still ? 0 : state.clock.elapsedTime;
    const flicker = 0.86 + Math.sin(t * 7.3) * 0.06 + Math.sin(t * 17.1) * 0.035;
    if (tvGlowRef.current) tvGlowRef.current.opacity = (lightsOff ? 0.5 : 0.15) * flicker;
    if (arcadeGlowRef.current) arcadeGlowRef.current.opacity = (lightsOff ? 0.46 : 0.14) * flicker;
    if (tvLightRef.current) tvLightRef.current.intensity = (lightsOff ? 5.6 : 0.9) * flicker;
    if (arcadeLightRef.current) arcadeLightRef.current.intensity = (lightsOff ? 4.8 : 0.8) * flicker;
  });

  return (
    <group position={[6.15, 0, 7.5 + extraRows * 5.75]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-0.25, 0.013, 0.48]} scale={[2.15, 0.66, 1]}>
        <circleGeometry args={[1, 44]} />
        <meshStandardMaterial map={rugTex} roughness={0.97} />
      </mesh>

      {/* ---------- TV on a low media stand (local x -1.5) ---------- */}
      <group position={[-1.5, 0, 0]}>
        <RoundedBox args={[1.92, 0.44, 0.48]} radius={0.05} smoothness={3} position={[0, 0.26, -0.04]} castShadow receiveShadow>
          <meshStandardMaterial color="#2a3440" roughness={0.45} metalness={0.25} />
        </RoundedBox>
        {[-0.48, 0.48].map((x) => (
          <mesh key={x} position={[x, 0.05, -0.04]} castShadow>
            <boxGeometry args={[0.07, 0.1, 0.4]} />
            <meshStandardMaterial color="#1a222b" roughness={0.5} />
          </mesh>
        ))}
        <mesh position={[0, 0.27, 0.215]}>
          <boxGeometry args={[0.74, 0.035, 0.02]} />
          <meshStandardMaterial color="#e879f9" emissive="#e879f9" emissiveIntensity={1.4} toneMapped={false} />
        </mesh>
        {/* Console, controllers and game cases */}
        <RoundedBox args={[0.42, 0.075, 0.3]} radius={0.03} smoothness={2} position={[-0.55, 0.5, -0.02]} castShadow>
          <meshStandardMaterial color="#f8fafc" roughness={0.4} />
        </RoundedBox>
        <mesh position={[-0.55, 0.54, -0.02]}>
          <boxGeometry args={[0.3, 0.02, 0.2]} />
          <meshStandardMaterial color="#38bdf8" emissive="#38bdf8" emissiveIntensity={1.2} toneMapped={false} />
        </mesh>
        {[[0.2, 0.5, 0.04, '#f472b6'], [0.42, 0.48, 0.02, '#38bdf8'], [0.64, 0.49, 0.05, '#facc15']].map(([x, y, z, c], i) => (
          <mesh key={i} position={[Number(x), Number(y), Number(z)]} rotation={[0, -0.2 + i * 0.18, 0]}>
            <boxGeometry args={[0.15, 0.24, 0.11]} />
            <meshStandardMaterial color={String(c)} roughness={0.5} />
          </mesh>
        ))}
        {/* TV stand + frame + screen */}
        <mesh position={[0, 0.57, -0.04]} castShadow>
          <cylinderGeometry args={[0.16, 0.2, 0.04, 18]} />
          <meshStandardMaterial color="#111827" roughness={0.4} metalness={0.3} />
        </mesh>
        <mesh position={[0, 0.68, -0.06]} castShadow>
          <boxGeometry args={[0.1, 0.2, 0.06]} />
          <meshStandardMaterial color="#111827" roughness={0.4} metalness={0.3} />
        </mesh>
        <group position={[0, 1.22, -0.02]}>
          <RoundedBox args={[1.7, 0.98, 0.085]} radius={0.045} smoothness={3} castShadow>
            <meshStandardMaterial color="#0f172a" roughness={0.35} metalness={0.3} />
          </RoundedBox>
          <mesh position={[0, 0, 0.045]}>
            <planeGeometry args={[1.58, 0.86]} />
            <meshBasicMaterial map={tvTex} toneMapped={false} />
          </mesh>
          {/* Additive glow halo in front of the screen */}
          <mesh position={[0, 0, 0.09]}>
            <planeGeometry args={[2.3, 1.4]} />
            <meshBasicMaterial ref={tvGlowRef} map={glowTex} color="#7dd3fc" transparent opacity={0.15} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
          </mesh>
        </group>
        <mesh position={[0, 1.78, -0.03]}>
          <planeGeometry args={[1.16, 0.24]} />
          <meshBasicMaterial map={signTex} toneMapped={false} />
        </mesh>
        <pointLight ref={tvLightRef} position={[0, 1.15, 0.52]} color="#5cc8ff" intensity={0.9} distance={4.2} decay={2} />
      </group>

      {/* ---------- Arcade cabinet (local x +0.95) ---------- */}
      <group position={[0.95, 0, 0.0]}>
        <RoundedBox args={[0.95, 0.94, 0.58]} radius={0.045} smoothness={3} position={[0, 0.47, 0]} castShadow receiveShadow>
          <meshStandardMaterial color="#3b1a63" roughness={0.42} metalness={0.2} />
        </RoundedBox>
        <RoundedBox args={[0.95, 1.0, 0.4]} radius={0.04} smoothness={3} position={[0, 1.42, -0.09]} castShadow>
          <meshStandardMaterial color="#4c1d95" roughness={0.4} metalness={0.2} />
        </RoundedBox>
        {/* Neon edge trims */}
        {[-0.44, 0.44].map((x) => (
          <mesh key={x} position={[x, 1.42, -0.08]}>
            <boxGeometry args={[0.03, 0.94, 0.41]} />
            <meshStandardMaterial color="#f472b6" emissive="#f472b6" emissiveIntensity={1.8} toneMapped={false} />
          </mesh>
        ))}
        {/* Marquee */}
        <mesh position={[0, 1.84, 0.075]}>
          <planeGeometry args={[0.88, 0.22]} />
          <meshBasicMaterial map={marqueeTex} toneMapped={false} />
        </mesh>
        {/* Screen */}
        <mesh position={[0, 1.38, 0.118]}>
          <boxGeometry args={[0.8, 0.6, 0.03]} />
          <meshStandardMaterial color="#0b1020" roughness={0.3} metalness={0.2} />
        </mesh>
        <mesh position={[0, 1.38, 0.14]}>
          <planeGeometry args={[0.7, 0.5]} />
          <meshBasicMaterial map={arcadeTex} toneMapped={false} />
        </mesh>
        <mesh position={[0, 1.38, 0.17]}>
          <planeGeometry args={[1.25, 0.95]} />
          <meshBasicMaterial ref={arcadeGlowRef} map={glowTex} color="#ff6ad5" transparent opacity={0.14} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
        </mesh>
        {/* Control deck */}
        <RoundedBox args={[0.9, 0.12, 0.42]} radius={0.04} smoothness={2} position={[0, 1.0, 0.2]} rotation={[0.16, 0, 0]} castShadow>
          <meshStandardMaterial color="#1e1b4b" roughness={0.45} metalness={0.2} />
        </RoundedBox>
        {/* Joystick */}
        <group position={[-0.22, 1.07, 0.22]}>
          <mesh position={[0, 0.04, 0]} castShadow>
            <cylinderGeometry args={[0.022, 0.03, 0.15, 10]} />
            <meshStandardMaterial color="#cbd5e1" roughness={0.3} metalness={0.6} />
          </mesh>
          <mesh position={[0, 0.13, 0]} castShadow>
            <sphereGeometry args={[0.062, 14, 10]} />
            <meshStandardMaterial color="#ef4444" roughness={0.35} />
          </mesh>
        </group>
        {/* Buttons */}
        {[[0.08, 0.24, '#facc15'], [0.21, 0.22, '#38bdf8'], [0.19, 0.31, '#4ade80'], [0.32, 0.27, '#f472b6']].map(([x, z, c], i) => (
          <mesh key={i} position={[Number(x), 1.085, Number(z)]} rotation={[-Math.PI / 2 + 0.16, 0, 0]}>
            <cylinderGeometry args={[0.042, 0.045, 0.03, 14]} />
            <meshStandardMaterial color={String(c)} emissive={String(c)} emissiveIntensity={0.8} toneMapped={false} roughness={0.4} />
          </mesh>
        ))}
        {/* Coin door */}
        <mesh position={[0, 0.44, 0.293]}>
          <boxGeometry args={[0.5, 0.34, 0.025]} />
          <meshStandardMaterial color="#160f2e" roughness={0.5} />
        </mesh>
        {[-0.12, 0.12].map((x) => (
          <mesh key={x} position={[x, 0.5, 0.31]}>
            <boxGeometry args={[0.07, 0.11, 0.012]} />
            <meshStandardMaterial color="#fbbf24" emissive="#fbbf24" emissiveIntensity={1.5} toneMapped={false} />
          </mesh>
        ))}
        <mesh position={[0, 0.33, 0.31]}>
          <boxGeometry args={[0.32, 0.05, 0.015]} />
          <meshStandardMaterial color="#f472b6" emissive="#f472b6" emissiveIntensity={1.2} toneMapped={false} />
        </mesh>
        <pointLight ref={arcadeLightRef} position={[0, 1.3, 0.68]} color="#ff62d2" intensity={0.8} distance={4} decay={2} />
      </group>
    </group>
  );
}
