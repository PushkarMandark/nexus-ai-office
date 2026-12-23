import { RoundedBox } from '@react-three/drei';
import { Books, Plant } from './Decor';
import { OFFICE, officeMetrics } from './layout';
import { StaticBatch } from './StaticBatch';
import { FestoonLights, FrontZones, OfficeZones } from './Zones';
import {
  makeCoffeeNeonTexture,
  makeNeonTexture,
  makeNightWindowTexture,
  makeRugTexture,
  makeSlatTexture,
  softShadowTexture,
  makeWindowTexture,
  makeWoodFloorTexture,
  useOwnTexture,
} from './textures';

function WindowUnit({ x, texture, night = false, nightTexture }: { x: number; texture: ReturnType<typeof makeWindowTexture>; night?: boolean; nightTexture?: ReturnType<typeof makeNightWindowTexture> }) {
  return (
    <group position={[x, 0, OFFICE.backWallZ + 0.15]}>
      {/* City view: daylight or night skyline when the lights are off */}
      <mesh position={[0, 3.32, 0.02]}>
        <planeGeometry args={[5.6, 3.82]} />
        <meshBasicMaterial map={night && nightTexture ? nightTexture : texture} toneMapped={false} color={night ? '#c9d6ff' : '#ffffff'} />
      </mesh>
      {/* Frame */}
      <mesh position={[-2.88, 3.32, 0.07]} castShadow>
        <boxGeometry args={[0.15, 4.12, 0.2]} />
        <meshStandardMaterial color="#e3dcd0" roughness={0.55} />
      </mesh>
      <mesh position={[2.88, 3.32, 0.07]} castShadow>
        <boxGeometry args={[0.15, 4.12, 0.2]} />
        <meshStandardMaterial color="#e3dcd0" roughness={0.55} />
      </mesh>
      <mesh position={[0, 5.32, 0.07]} castShadow>
        <boxGeometry args={[5.9, 0.15, 0.2]} />
        <meshStandardMaterial color="#e3dcd0" roughness={0.55} />
      </mesh>
      <mesh position={[0, 1.32, 0.07]} castShadow>
        <boxGeometry args={[5.9, 0.15, 0.2]} />
        <meshStandardMaterial color="#e3dcd0" roughness={0.55} />
      </mesh>
      {/* Mullions */}
      {[-0.95, 0.95].map((mx) => (
        <mesh key={mx} position={[mx, 3.32, 0.08]}>
          <boxGeometry args={[0.07, 3.9, 0.13]} />
          <meshStandardMaterial color="#8a979f" roughness={0.5} metalness={0.25} />
        </mesh>
      ))}
      <mesh position={[0, 4.05, 0.08]}>
        <boxGeometry args={[5.68, 0.065, 0.13]} />
        <meshStandardMaterial color="#8a979f" roughness={0.5} metalness={0.25} />
      </mesh>
      {/* Light oak sill */}
      <mesh position={[0, 1.21, 0.16]} castShadow receiveShadow>
        <boxGeometry args={[6.12, 0.09, 0.38]} />
        <meshStandardMaterial color="#d9b483" roughness={0.55} />
      </mesh>
      {/* Curtain / sheer panel on one side */}
      <mesh position={[2.44, 3.28, 0.135]}>
        <boxGeometry args={[0.42, 3.72, 0.03]} />
        <meshStandardMaterial color="#fbf7ef" roughness={0.95} transparent opacity={0.86} />
      </mesh>
      <mesh position={[-2.44, 3.28, 0.135]}>
        <boxGeometry args={[0.42, 3.72, 0.03]} />
        <meshStandardMaterial color="#fbf7ef" roughness={0.95} transparent opacity={0.86} />
      </mesh>
    </group>
  );
}

function Sofa({
  position,
  rotation = 0,
  bodyColor,
  pillows,
  throwColor,
}: {
  position: [number, number, number];
  rotation?: number;
  bodyColor: string;
  pillows: string[];
  throwColor?: string;
}) {
  const legPositions: [number, number][] = [
    [-1.02, -0.3],
    [1.02, -0.3],
    [-1.02, 0.3],
    [1.02, 0.3],
  ];
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <RoundedBox args={[2.36, 0.28, 0.86]} radius={0.12} smoothness={3} position={[0, 0.28, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={bodyColor} roughness={0.92} />
      </RoundedBox>
      <RoundedBox args={[1.04, 0.17, 0.68]} radius={0.1} smoothness={3} position={[-0.54, 0.49, 0.07]} castShadow receiveShadow>
        <meshStandardMaterial color={bodyColor} roughness={0.94} />
      </RoundedBox>
      <RoundedBox args={[1.04, 0.17, 0.68]} radius={0.1} smoothness={3} position={[0.54, 0.49, 0.07]} castShadow receiveShadow>
        <meshStandardMaterial color={bodyColor} roughness={0.94} />
      </RoundedBox>
      <RoundedBox args={[2.36, 0.64, 0.24]} radius={0.12} smoothness={3} position={[0, 0.72, -0.36]} rotation={[-0.1, 0, 0]} castShadow>
        <meshStandardMaterial color={bodyColor} roughness={0.92} />
      </RoundedBox>
      {[-1.12, 1.12].map((x) => (
        <RoundedBox key={x} args={[0.24, 0.5, 0.84]} radius={0.1} smoothness={3} position={[x, 0.48, 0.01]} castShadow>
          <meshStandardMaterial color={bodyColor} roughness={0.92} />
        </RoundedBox>
      ))}
      {legPositions.map(([lx, lz], i) => (
        <mesh key={i} position={[lx, 0.075, lz]} castShadow>
          <cylinderGeometry args={[0.035, 0.025, 0.15, 7]} />
          <meshStandardMaterial color="#b78d62" roughness={0.55} />
        </mesh>
      ))}
      <RoundedBox args={[0.44, 0.42, 0.15]} radius={0.12} smoothness={3} position={[-0.58, 0.78, -0.08]} rotation={[-0.28, 0.15, 0.2]} castShadow>
        <meshStandardMaterial color={pillows[0]} roughness={0.88} />
      </RoundedBox>
      <RoundedBox args={[0.4, 0.38, 0.14]} radius={0.11} smoothness={3} position={[0.58, 0.77, -0.1]} rotation={[-0.25, -0.18, -0.16]} castShadow>
        <meshStandardMaterial color={pillows[1]} roughness={0.88} />
      </RoundedBox>
      {throwColor && (
        <RoundedBox args={[0.3, 0.08, 0.78]} radius={0.04} smoothness={3} position={[1.12, 0.75, 0.02]} rotation={[0, 0, 0.06]} castShadow>
          <meshStandardMaterial color={throwColor} roughness={0.9} />
        </RoundedBox>
      )}
    </group>
  );
}

function CoffeeTable() {
  return (
    <group position={[0, 0, -0.32]}>
      <mesh position={[0, 0.44, 0]} scale={[1.16, 1, 0.66]} castShadow receiveShadow>
        <cylinderGeometry args={[0.82, 0.82, 0.085, 28]} />
        <meshStandardMaterial color="#d7b07d" roughness={0.48} />
      </mesh>
      <mesh position={[0, 0.2, 0]} castShadow>
        <cylinderGeometry args={[0.17, 0.26, 0.4, 14]} />
        <meshStandardMaterial color="#f3efe7" roughness={0.45} />
      </mesh>
      <mesh position={[0, 0.035, 0]} castShadow>
        <cylinderGeometry args={[0.34, 0.36, 0.05, 18]} />
        <meshStandardMaterial color="#c7a06f" roughness={0.5} />
      </mesh>
      {/* Tray with coffee-table books */}
      <mesh position={[-0.28, 0.492, 0.04]} castShadow>
        <cylinderGeometry args={[0.3, 0.3, 0.025, 18]} />
        <meshStandardMaterial color="#c9ad86" roughness={0.65} />
      </mesh>
      <Books position={[-0.28, 0.505, 0.04]} colors={['#f2eadc', '#2b7d80', '#d9855d']} rotation={0.35} />
      {/* Little vase + sprig */}
      <mesh position={[0.34, 0.57, -0.04]} castShadow>
        <cylinderGeometry args={[0.075, 0.1, 0.22, 10]} />
        <meshStandardMaterial color="#f8f3ea" roughness={0.35} />
      </mesh>
      <mesh position={[0.34, 0.76, -0.04]} rotation={[0.2, 0, 0.25]}>
        <cylinderGeometry args={[0.014, 0.018, 0.34, 5]} />
        <meshStandardMaterial color="#3a8a5c" roughness={0.8} />
      </mesh>
      <mesh position={[0.41, 0.86, -0.02]} rotation={[0.4, 0.3, 0.9]} scale={[0.12, 0.28, 0.06]}>
        <icosahedronGeometry args={[0.5, 1]} />
        <meshStandardMaterial color="#4aa771" roughness={0.8} flatShading />
      </mesh>
      <mesh position={[0.29, 0.88, -0.06]} rotation={[0.3, -0.4, -0.7]} scale={[0.1, 0.24, 0.055]}>
        <icosahedronGeometry args={[0.5, 1]} />
        <meshStandardMaterial color="#3a9464" roughness={0.8} flatShading />
      </mesh>
    </group>
  );
}

function FloorLamp({ on = true }: { on?: boolean }) {
  return (
    <group position={[4.25, 0, -1.62]}>
      <mesh position={[0, 0.05, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.25, 0.29, 0.1, 18]} />
        <meshStandardMaterial color="#e8e3da" roughness={0.5} metalness={0.2} />
      </mesh>
      <mesh position={[0, 1.68, 0]} castShadow>
        <cylinderGeometry args={[0.026, 0.032, 3.3, 8]} />
        <meshStandardMaterial color="#c59a5c" roughness={0.32} metalness={0.65} />
      </mesh>
      <mesh position={[-0.52, 3.32, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.024, 0.028, 1.08, 8]} />
        <meshStandardMaterial color="#c59a5c" roughness={0.32} metalness={0.65} />
      </mesh>
      <mesh position={[-1.04, 3.16, 0]} castShadow>
        <coneGeometry args={[0.34, 0.34, 22, 1, true]} />
        <meshStandardMaterial color="#f6ead7" emissive="#ffdca8" emissiveIntensity={0.35} roughness={0.7} side={2} />
      </mesh>
      <mesh position={[-1.04, 3.06, 0]}>
        <sphereGeometry args={[0.1, 12, 10]} />
        {on ? (
          <meshStandardMaterial color="#fff5e2" emissive="#ffe8c0" emissiveIntensity={2.2} toneMapped={false} />
        ) : (
          <meshStandardMaterial color="#1a2233" roughness={0.5} />
        )}
      </mesh>
      {on && <pointLight position={[-1.04, 2.86, 0]} color="#ffd6a4" intensity={9} distance={6.5} decay={2} />}
    </group>
  );
}

function CoffeeBar({ dim = false }: { dim?: boolean }) {
  const slatClone = useOwnTexture(() => {
    const t = makeSlatTexture();
    t.repeat.set(0.86, 1);
    t.needsUpdate = true;
    return t;
  }, []);
  const sign = useOwnTexture(() => makeCoffeeNeonTexture(), []);
  return (
    <group position={[-13.68, 0, 7.32]}>
      {/* Riser panel behind the bar */}
      <mesh position={[0, 1.22, -0.36]} castShadow receiveShadow>
        <boxGeometry args={[2.62, 2.36, 0.12]} />
        <meshStandardMaterial map={slatClone} roughness={0.62} />
      </mesh>
      <mesh position={[0, 2.43, -0.36]} castShadow>
        <boxGeometry args={[2.72, 0.09, 0.2]} />
        <meshStandardMaterial color="#f8f5ef" roughness={0.6} />
      </mesh>
      {/* Counter cabinet */}
      <RoundedBox args={[2.62, 0.86, 0.72]} radius={0.06} smoothness={3} position={[0, 0.47, 0.02]} castShadow receiveShadow>
        <meshStandardMaterial color="#d9b684" roughness={0.66} />
      </RoundedBox>
      <RoundedBox args={[2.74, 0.09, 0.82]} radius={0.04} smoothness={3} position={[0, 0.94, 0.04]} castShadow receiveShadow>
        <meshStandardMaterial color="#fbf9f5" roughness={0.3} />
      </RoundedBox>
      {/* Door seams + brass knobs */}
      {[-0.66, 0.66].map((x) => (
        <mesh key={x} position={[x, 0.48, 0.388]}>
          <boxGeometry args={[1.15, 0.64, 0.012]} />
          <meshStandardMaterial color="#e8c898" roughness={0.6} />
        </mesh>
      ))}
      <mesh position={[0, 0.48, 0.392]}>
        <boxGeometry args={[0.022, 0.7, 0.012]} />
        <meshStandardMaterial color="#9c7446" roughness={0.6} />
      </mesh>
      {[-0.16, 0.16].map((x) => (
        <mesh key={x} position={[x, 0.58, 0.41]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.032, 0.032, 0.04, 12]} />
          <meshStandardMaterial color="#c79a5a" roughness={0.28} metalness={0.75} />
        </mesh>
      ))}
      {/* Shelf with mugs */}
      <mesh position={[0, 1.36, -0.2]} castShadow>
        <boxGeometry args={[1.9, 0.055, 0.24]} />
        <meshStandardMaterial color="#d9b482" roughness={0.55} />
      </mesh>
      {[-0.62, -0.38, 0.5, 0.74].map((x, i) => (
        <group key={x} position={[x, 1.45, -0.19]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.06, 0.05, 0.13, 10]} />
            <meshStandardMaterial color={['#fbf4e8', '#d9855d', '#fbf4e8', '#4b9a9c'][i]} roughness={0.55} />
          </mesh>
          <mesh position={[0.07, 0, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.038, 0.014, 6, 12, Math.PI]} />
            <meshStandardMaterial color={['#fbf4e8', '#d9855d', '#fbf4e8', '#4b9a9c'][i]} roughness={0.55} />
          </mesh>
        </group>
      ))}
      {/* Printed sign */}
      <mesh position={[0, 2.0, -0.293]}>
        <planeGeometry args={[2.0, 0.625]} />
        <meshBasicMaterial map={sign} transparent toneMapped={false} depthWrite={false} color={dim ? '#2c3550' : '#ffffff'} />
      </mesh>
      {/* Espresso machine */}
      <group position={[-0.62, 1.0, 0.06]}>
        <RoundedBox args={[0.5, 0.44, 0.4]} radius={0.05} smoothness={3} position={[0, 0.23, 0]} castShadow>
          <meshStandardMaterial color="#26323c" roughness={0.34} metalness={0.5} />
        </RoundedBox>
        <RoundedBox args={[0.54, 0.055, 0.44]} radius={0.03} smoothness={3} position={[0, 0.47, 0]} castShadow>
          <meshStandardMaterial color="#dfe4e8" roughness={0.24} metalness={0.8} />
        </RoundedBox>
        <mesh position={[0, 0.08, 0.22]} castShadow>
          <boxGeometry args={[0.44, 0.055, 0.16]} />
          <meshStandardMaterial color="#b7c0c7" roughness={0.3} metalness={0.75} />
        </mesh>
        <mesh position={[0.13, 0.33, 0.24]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.03, 0.035, 0.2, 10]} />
          <meshStandardMaterial color="#141b21" roughness={0.4} metalness={0.4} />
        </mesh>
        <mesh position={[-0.14, 0.36, 0.205]}>
          <sphereGeometry args={[0.025, 10, 8]} />
          <meshStandardMaterial color="#ff6b5b" emissive="#ff5a45" emissiveIntensity={2.5} toneMapped={false} />
        </mesh>
        <mesh position={[-0.17, 0.5, 0]}>
          <cylinderGeometry args={[0.055, 0.045, 0.1, 10]} />
          <meshStandardMaterial color="#f6eee2" roughness={0.5} />
        </mesh>
        <mesh position={[0.08, 0.5, 0.04]}>
          <cylinderGeometry args={[0.05, 0.04, 0.09, 10]} />
          <meshStandardMaterial color="#d9855d" roughness={0.5} />
        </mesh>
      </group>
      {/* Pastries */}
      <group position={[0.34, 1.0, 0.12]}>
        <mesh position={[0, 0.02, 0]} castShadow>
          <cylinderGeometry args={[0.17, 0.15, 0.03, 20]} />
          <meshStandardMaterial color="#fbf7ef" roughness={0.3} />
        </mesh>
        {[-0.08, 0.01, 0.09].map((x, i) => (
          <mesh key={x} position={[x, 0.08, (i - 1) * 0.02]} castShadow>
            <sphereGeometry args={[0.055, 10, 8]} />
            <meshStandardMaterial color={['#d9a15b', '#c9824b', '#e3b16c'][i]} roughness={0.75} />
          </mesh>
        ))}
      </group>
      <Plant position={[0.98, 1.0, 0.02]} scale={0.82} variant="compact" potColor="#f4eee4" seed={8} />
      {/* Cup stack */}
      <group position={[0.35, 1.0, -0.22]}>
        {[0, 1, 2].map((i) => (
          <mesh key={i} position={[0, 0.055 + i * 0.045, 0]} castShadow>
            <cylinderGeometry args={[0.06, 0.048, 0.11, 10]} />
            <meshStandardMaterial color="#fbf5ea" roughness={0.55} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

function SideTable() {
  return (
    <group position={[11.95, 0, 7.45]}>
      <mesh position={[0, 0.52, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.38, 0.38, 0.055, 22]} />
        <meshStandardMaterial color="#d9b482" roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.26, 0]} castShadow>
        <cylinderGeometry args={[0.035, 0.045, 0.5, 8]} />
        <meshStandardMaterial color="#f3efe7" roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.02, 0]} castShadow>
        <cylinderGeometry args={[0.24, 0.26, 0.04, 20]} />
        <meshStandardMaterial color="#d9b482" roughness={0.5} />
      </mesh>
      <Books position={[-0.03, 0.55, 0]} colors={['#f2eadc', '#d9855d', '#2b7d80']} rotation={-0.4} />
      <mesh position={[0.2, 0.61, 0.14]} castShadow>
        <cylinderGeometry args={[0.055, 0.045, 0.11, 10]} />
        <meshStandardMaterial color="#fbf5ea" roughness={0.5} />
      </mesh>
    </group>
  );
}

export function OfficeRoom({ extraRows = 0, lightsOff = false }: { extraRows?: number; lightsOff?: boolean }) {
  const metrics = officeMetrics(10 + extraRows * 5);
  const nightWindowTex = useOwnTexture(() => makeNightWindowTexture(), []);
  const woodTex = useOwnTexture(() => {
    const t = makeWoodFloorTexture();
    t.repeat.set(2.6, 3.7 + extraRows * 1.12);
    t.needsUpdate = true;
    return t;
  }, [extraRows]);
  const bayWoodTex = useOwnTexture(() => {
    if (!metrics.bay) return null;
    const t = makeWoodFloorTexture();
    t.repeat.set(2.6 * (metrics.bayW / OFFICE.floorW), 3.7 * (metrics.bayDepth / OFFICE.floorD));
    t.needsUpdate = true;
    return t;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metrics.bay, metrics.bayW, metrics.bayDepth]);
  const rugTex = useOwnTexture(() => makeRugTexture(), []);
  const slatTex = useOwnTexture(() => makeSlatTexture(), []);
  const windowTex = useOwnTexture(() => makeWindowTexture(), []);
  const signTex = useOwnTexture(() => makeNeonTexture(), []);
  const groundTex = softShadowTexture();

  return (
    <StaticBatch revision={`${extraRows}:${lightsOff ? 'n' : 'd'}`}>
      {/* Soft grounding halo beneath the floating base */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0.4, -0.84, metrics.floorCenterZ + 0.2]}>
        <planeGeometry args={[44, 31 + extraRows * 6.6]} />
        <meshBasicMaterial map={groundTex} transparent opacity={0.62} depthWrite={false} />
      </mesh>

      {/* Floating architectural base — grows toward the camera as employees are added */}
      <RoundedBox args={[31.8, 0.6, metrics.floorD + 0.9]} radius={0.18} smoothness={4} position={[0, -0.31, metrics.floorCenterZ - 0.05]} receiveShadow>
        <meshStandardMaterial color="#f1ede6" roughness={0.86} />
      </RoundedBox>
      <RoundedBox args={[31.2, 0.2, metrics.floorD + 0.3]} radius={0.12} smoothness={3} position={[0, -0.71, metrics.floorCenterZ - 0.05]}>
        <meshStandardMaterial color="#d5cec3" roughness={0.9} />
      </RoundedBox>
      {/* L-shaped front-left wing for the break corner (only while the main floor ends early) */}
      {metrics.bay && (
        <>
          <RoundedBox
            args={[metrics.bayW + 1.0, 0.6, metrics.bayDepth + 0.85]}
            radius={0.18}
            smoothness={4}
            position={[metrics.bayX, -0.314, metrics.floorFront + metrics.bayDepth / 2 + 0.025]}
            receiveShadow
          >
            <meshStandardMaterial color="#f1ede6" roughness={0.86} />
          </RoundedBox>
          <RoundedBox
            args={[metrics.bayW + 0.5, 0.2, metrics.bayDepth + 0.6]}
            radius={0.12}
            smoothness={3}
            position={[metrics.bayX, -0.714, metrics.floorFront + metrics.bayDepth / 2 + 0.0]}
          >
            <meshStandardMaterial color="#d5cec3" roughness={0.9} />
          </RoundedBox>
        </>
      )}
      {/* Thin terracotta inlay line along the front edge */}
      {metrics.bay ? (
        <>
          <mesh position={[(OFFICE.breakXMax + 15.3) / 2, -0.13, metrics.floorFront + 0.45]}>
            <boxGeometry args={[15.3 - OFFICE.breakXMax, 0.035, 0.03]} />
            <meshStandardMaterial color="#d9855d" roughness={0.6} />
          </mesh>
          <mesh position={[(OFFICE.breakXMin + 0.1 + OFFICE.breakXMax) / 2, -0.13, OFFICE.breakFront + 0.45]}>
            <boxGeometry args={[OFFICE.breakXMax - OFFICE.breakXMin - 0.1, 0.035, 0.03]} />
            <meshStandardMaterial color="#d9855d" roughness={0.6} />
          </mesh>
        </>
      ) : (
        <mesh position={[0, -0.13, metrics.floorFront + 0.45]}>
          <boxGeometry args={[30.6, 0.035, 0.03]} />
          <meshStandardMaterial color="#d9855d" roughness={0.6} />
        </mesh>
      )}

      {/* Pale oak floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, metrics.floorCenterZ]} receiveShadow>
        <planeGeometry args={[OFFICE.floorW, metrics.floorD]} />
        <meshStandardMaterial map={woodTex} color="#f3dfc3" roughness={0.62} metalness={0.02} />
      </mesh>
      {metrics.bay && bayWoodTex && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[metrics.bayX, 0.004, metrics.floorFront + metrics.bayDepth / 2]} receiveShadow>
          <planeGeometry args={[metrics.bayW, metrics.bayDepth]} />
          <meshStandardMaterial map={bayWoodTex} color="#f3dfc3" roughness={0.62} metalness={0.02} />
        </mesh>
      )}

      {/* ---------------- White cutaway shell ---------------- */}
      <mesh position={[0, 3.0, OFFICE.backWallZ - 0.02]} castShadow receiveShadow>
        <boxGeometry args={[OFFICE.floorW, 6.0, 0.28]} />
        <meshStandardMaterial color="#f6f3ed" roughness={0.9} />
      </mesh>
      <mesh position={[0, 6.03, OFFICE.backWallZ - 0.02]} castShadow>
        <boxGeometry args={[OFFICE.floorW + 0.14, 0.1, 0.42]} />
        <meshStandardMaterial color="#ebe5db" roughness={0.82} />
      </mesh>
      {/* Left and right return walls (cut away toward the camera) */}
      <mesh position={[-15.26, 2.75, -7.05]} castShadow receiveShadow>
        <boxGeometry args={[0.26, 5.5, 5.1]} />
        <meshStandardMaterial color="#f4f1eb" roughness={0.9} />
      </mesh>
      <mesh position={[-15.26, 5.52, -7.05]} castShadow>
        <boxGeometry args={[0.34, 0.09, 5.2]} />
        <meshStandardMaterial color="#ebe5db" roughness={0.82} />
      </mesh>
      <mesh position={[15.26, 2.6, -7.35]} castShadow receiveShadow>
        <boxGeometry args={[0.26, 5.2, 4.5]} />
        <meshStandardMaterial color="#f4f1eb" roughness={0.9} />
      </mesh>
      <mesh position={[15.26, 5.22, -7.35]} castShadow>
        <boxGeometry args={[0.34, 0.09, 4.6]} />
        <meshStandardMaterial color="#ebe5db" roughness={0.82} />
      </mesh>
      {/* White skirting along the back wall */}
      <mesh position={[0, 0.11, OFFICE.backWallZ + 0.14]}>
        <boxGeometry args={[OFFICE.floorW, 0.22, 0.06]} />
        <meshStandardMaterial color="#e4ded4" roughness={0.8} />
      </mesh>

      {/* Oak slat feature wall */}
      <mesh position={[0, 3.07, OFFICE.backWallZ + 0.135]} receiveShadow>
        <planeGeometry args={[13.6, 4.7]} />
        <meshStandardMaterial map={slatTex} roughness={0.62} />
      </mesh>
      {/* Feature wall trim */}
      {[-6.84, 6.84].map((x) => (
        <mesh key={x} position={[x, 3.07, OFFICE.backWallZ + 0.17]} castShadow>
          <boxGeometry args={[0.14, 4.82, 0.22]} />
          <meshStandardMaterial color="#f9f6f1" roughness={0.72} />
        </mesh>
      ))}
      <mesh position={[0, 5.46, OFFICE.backWallZ + 0.17]} castShadow>
        <boxGeometry args={[13.84, 0.16, 0.24]} />
        <meshStandardMaterial color="#f9f6f1" roughness={0.72} />
      </mesh>
      <mesh position={[0, 0.7, OFFICE.backWallZ + 0.18]} castShadow receiveShadow>
        <boxGeometry args={[13.84, 0.12, 0.28]} />
        <meshStandardMaterial color="#d9b483" roughness={0.55} />
      </mesh>
      {/* Wall sign */}
      <mesh position={[0, 3.9, OFFICE.backWallZ + 0.185]}>
        <planeGeometry args={[6.86, 2.28]} />
        <meshBasicMaterial map={signTex} transparent toneMapped={false} depthWrite={false} color={lightsOff ? '#2b3550' : '#ffffff'} />
      </mesh>
      {/* Subtle wall wash on slats (off at night) */}
      {!lightsOff && <pointLight position={[0, 4.3, -8.3]} color="#ffe6c7" intensity={9} distance={9} decay={2} />}

      {/* Daylight / night city windows */}
      <WindowUnit x={-11.55} texture={windowTex} night={lightsOff} nightTexture={nightWindowTex} />
      <WindowUnit x={11.55} texture={windowTex} night={lightsOff} nightTexture={nightWindowTex} />

      {/* ---------------- Central lounge ---------------- */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.014, -0.35]} receiveShadow>
        <planeGeometry args={[10.8, 3.34]} />
        <meshStandardMaterial map={rugTex} roughness={0.97} />
      </mesh>
      <Sofa position={[-2.62, 0, -0.35]} rotation={Math.PI / 2} bodyColor="#f3ede4" pillows={['#d9855d', '#2b7d80']} throwColor="#2b7d80" />
      <Sofa position={[2.62, 0, -0.35]} rotation={-Math.PI / 2} bodyColor="#efe7dc" pillows={['#e2b04a', '#d9855d']} throwColor="#d9855d" />
      <CoffeeTable />
      <FloorLamp on={!lightsOff} />
      <Plant position={[-4.52, 0, -1.5]} scale={0.95} variant="bushy" potColor="#f1e9dc" seed={5} />
      <Plant position={[4.55, 0, 0.72]} scale={0.7} variant="compact" potColor="#d89b76" seed={12} />

      {/* ---------------- Back corners ---------------- */}
      <Plant position={[-14.1, 0, -8.35]} scale={1.18} variant="tall" potColor="#ece4d8" seed={3} rotation={0.5} />
      <Plant position={[14.1, 0, -8.35]} scale={1.12} variant="tall" potColor="#e3d5c2" seed={7} rotation={1.7} />

      <OfficeZones off={lightsOff} />

      {/* ---------------- Front edge (moves forward with every extra row) ---------------- */}
      <group position={[0, 0, metrics.floorFront - OFFICE.floorFront]}>
        <CoffeeBar dim={lightsOff} />
        <SideTable />
        <FrontZones off={lightsOff} />
        <Plant position={[14.4, 0, 7.75]} scale={0.95} variant="tall" potColor="#f0e8dc" seed={9} rotation={2.4} />
      </group>
      {metrics.bay && <FestoonLights off={lightsOff} />}
    </StaticBatch>
  );
}
