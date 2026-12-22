import { useMemo } from 'react';
import * as THREE from 'three';
import type { ThreeElements } from '@react-three/fiber';

function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type PlantProps = {
  position: [number, number, number];
  scale?: number;
  variant?: 'tall' | 'bushy' | 'compact';
  potColor?: string;
  seed?: number;
  rotation?: number;
};

/** One arched, pointed leaf along +x with a fold down the midrib; everything green reuses it. */
const leafGeometry = (() => {
  const g = new THREE.PlaneGeometry(1, 1, 10, 4);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getX(i) + 0.5;
    const across = p.getZ(i) * 2;
    const half = 0.5 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.72)), 0.8);
    p.setXYZ(i, t, 0.42 * t * (1 - t) - 0.26 * t * t + Math.abs(across) * half * 0.3, across * half);
  }
  g.computeVertexNormals();
  return g;
})();

const GREENS = ['#2f8f5b', '#3aa56a', '#26764c', '#4bb377', '#1f6a44'];

/** Low-poly floor plant built from simple primitives — cheap, charming and shadow-friendly. */
export function Plant({ position, scale = 1, variant = 'tall', potColor = '#d8cfc0', seed = 1, rotation = 0 }: PlantProps) {
  const leaves = useMemo(() => {
    const rand = seeded(seed * 97 + 13);
    const count = variant === 'tall' ? 17 : variant === 'bushy' ? 15 : 11;
    const baseY = variant === 'tall' ? 1.55 : variant === 'bushy' ? 0.72 : 0.55;
    const spreadY = variant === 'tall' ? 1.05 : variant === 'bushy' ? 0.95 : 0.55;
    return Array.from({ length: count }, (_, i) => {
      const angle = i * 2.4 + (rand() - 0.5) * 0.5;
      const y = baseY + (i / count) * spreadY + rand() * 0.14;
      const len = (variant === 'compact' ? 0.62 : 0.85) + rand() * 0.42;
      return {
        angle,
        y,
        len,
        rise: (rand() - 0.35) * 0.28,
        tilt: 0.25 + rand() * 0.45,
        color: GREENS[Math.floor(rand() * GREENS.length)],
        stemColor: GREENS[3 + Math.floor(rand() * 2)],
      };
    });
  }, [seed, variant]);

  const trunkTop = variant === 'tall' ? 2.15 : 1.15;
  return (
    <group position={position} scale={scale} rotation={[0, rotation, 0]}>
      {/* Pot */}
      <mesh position={[0, 0.26, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.33, 0.23, 0.52, 28]} />
        <meshStandardMaterial color={potColor} roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.52, 0]} castShadow>
        <cylinderGeometry args={[0.36, 0.35, 0.08, 28]} />
        <meshStandardMaterial color={potColor} roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.555, 0]}>
        <cylinderGeometry args={[0.29, 0.29, 0.02, 10]} />
        <meshStandardMaterial color="#3a2a1f" roughness={1} />
      </mesh>

      {variant === 'tall' && (
        <>
          <mesh position={[0.02, 1.35, 0]} castShadow>
            <cylinderGeometry args={[0.045, 0.065, 1.7, 7]} />
            <meshStandardMaterial color="#6b4a2f" roughness={0.9} flatShading />
          </mesh>
          <mesh position={[-0.06, 1.7, 0.04]} rotation={[0.1, 0, 0.16]} castShadow>
            <cylinderGeometry args={[0.03, 0.045, 1.2, 6]} />
            <meshStandardMaterial color="#6b4a2f" roughness={0.9} flatShading />
          </mesh>
        </>
      )}
      {variant !== 'tall' && (
        <mesh position={[0, trunkTop * 0.55 + 0.5, 0]} castShadow>
          <cylinderGeometry args={[0.05, 0.075, trunkTop * 0.85, 7]} />
          <meshStandardMaterial color="#5d7f4a" roughness={0.9} flatShading />
        </mesh>
      )}

      {leaves.map((leaf, i) => (
        <group key={i} position={[0, leaf.y, 0]} rotation={[0, leaf.angle, 0]}>
          {/* Petiole */}
          <mesh position={[leaf.len * 0.32, 0.03, 0]} rotation={[0, 0, Math.PI / 2 - 0.22]}>
            <cylinderGeometry args={[0.018, 0.024, leaf.len * 0.62, 5]} />
            <meshStandardMaterial color={leaf.stemColor} roughness={0.9} flatShading />
          </mesh>
          {/* Leaf blade */}
          <mesh
            geometry={leafGeometry}
            position={[leaf.len * 0.3, 0.06, 0]}
            rotation={[0, 0, leaf.tilt + leaf.rise]}
            scale={[leaf.len, leaf.len, leaf.len * 0.5]}
            castShadow
          >
            <meshStandardMaterial color={leaf.color} roughness={0.55} side={THREE.DoubleSide} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Tiny succulent for desks. */
export function DeskPlant({
  position,
  scale = 1,
  pot = '#efe6d8',
  leaf = '#3f9b67',
}: {
  position: [number, number, number];
  scale?: number;
  pot?: string;
  leaf?: string;
}) {
  return (
    <group position={position} scale={scale}>
      <mesh position={[0, 0.08, 0]} castShadow>
        <cylinderGeometry args={[0.105, 0.08, 0.16, 8]} />
        <meshStandardMaterial color={pot} roughness={0.7} flatShading />
      </mesh>
      <mesh position={[0, 0.165, 0]}>
        <cylinderGeometry args={[0.088, 0.088, 0.02, 8]} />
        <meshStandardMaterial color="#3f2f24" roughness={1} />
      </mesh>
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const a = (i / 6) * Math.PI * 2;
        return (
          <mesh
            key={i}
            position={[Math.cos(a) * 0.07, 0.235 + (i % 2) * 0.035, Math.sin(a) * 0.07]}
            rotation={[Math.sin(a) * 0.75, 0, -Math.cos(a) * 0.75]}
            scale={[0.075, 0.17, 0.055]}
            castShadow
          >
            <icosahedronGeometry args={[0.5, 0]} />
            <meshStandardMaterial color={i % 2 ? leaf : '#55b37c'} roughness={0.75} flatShading />
          </mesh>
        );
      })}
    </group>
  );
}

/** Small decorative book stack. */
export function Books({
  position,
  colors = ['#d9774f', '#1f6f78', '#f1e6d4'],
  rotation = 0,
}: {
  position: [number, number, number];
  colors?: string[];
  rotation?: number;
}) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      {colors.map((c, i) => (
        <mesh key={i} position={[(i % 2) * 0.025, 0.035 + i * 0.062, 0]} rotation={[0, (i % 2 ? -0.12 : 0.08), 0]} castShadow>
          <boxGeometry args={[0.42 - (i % 2) * 0.05, 0.055, 0.3 - (i % 3) * 0.025]} />
          <meshStandardMaterial color={c} roughness={0.8} />
        </mesh>
      ))}
    </group>
  );
}

/** Tiny helper for generic props. */
export function Noop(_props: ThreeElements['group']) {
  return null;
}
