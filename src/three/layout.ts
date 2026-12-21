import type { AgentDef } from '../types';

export const OFFICE = {
  cols: [-10.8, -5.4, 0, 5.4, 10.8],
  backZ: -4.05,
  frontZ: 3.85,
  extraRowStep: 5.75,
  floorW: 30.8,
  floorBack: -9.6,
  floorFront: 8.6,
  floorD: 18.2,
  floorCenterZ: -0.5,
  /** Center-front break corner bay: when there are no extra rows, the floor gets an L-shaped wing. */
  breakFront: 12.9,
  breakXMin: -3.5,
  breakXMax: 3.3,
  backWallZ: -9.6,
  wallHeight: 6.3,
  cubicleW: 4.72,
  cubicleD: 4.5,
};

export const CHAR_LOCAL = { x: -0.52, z: -0.4 };

export const OVERVIEW_CAMERA = { pos: [13, 26, 37] as const, target: [0.4, 1.15, -0.7] as const, fov: 30 };

/** How many extra rows (beyond the built-in 2 rows / 10 desks) a floor needs. */
export function extraRowsForTeam(teamCount: number): number {
  return Math.max(0, Math.ceil(Math.max(10, teamCount) / OFFICE.cols.length) - 2);
}

/** Extra rows actually occupied by the given agents (works when someone is fired). */
export function extraRowsForAgents(agents: Array<Pick<AgentDef, 'row'>>): number {
  let maxRow = 1;
  for (const a of agents) maxRow = Math.max(maxRow, a.row ?? 0);
  return Math.max(0, maxRow - 1);
}

/** World Z of a cubicle row. Rows 0-1 are the built-in floor; custom employees fill rows 2+. */
export function rowZ(row: number): number {
  if (row <= 0) return OFFICE.backZ;
  if (row === 1) return OFFICE.frontZ;
  return OFFICE.frontZ + (row - 1) * OFFICE.extraRowStep;
}

export function officeMetrics(teamCount: number) {
  const extraRows = extraRowsForTeam(teamCount);
  const floorD = OFFICE.floorD + extraRows * OFFICE.extraRowStep;
  const floorCenterZ = OFFICE.floorCenterZ + extraRows * (OFFICE.extraRowStep / 2);
  const floorFront = floorCenterZ + floorD / 2;
  const bayDepth = Math.max(0, OFFICE.breakFront - floorFront);
  return {
    extraRows,
    rows: 2 + extraRows,
    floorD,
    floorCenterZ,
    floorFront,
    floorBack: floorCenterZ - floorD / 2,
    /** L-shaped break bay only needed while the rectangular floor stops before the break corner. */
    bay: bayDepth > 0,
    bayDepth,
    bayW: OFFICE.breakXMax - OFFICE.breakXMin,
    bayX: (OFFICE.breakXMax + OFFICE.breakXMin) / 2,
  };
}

/** Overview camera: pulls back and centers on the floor as extra employee rows are added. */
export function overviewGoalFor(extraRows: number) {
  const scale = 1 + extraRows * 0.1;
  const target = {
    x: 0.4,
    y: 1.15,
    z: -0.7 + extraRows * 2.34,
  };
  return {
    pos: [target.x + 12.6 * scale, target.y + 24.85 * scale, target.z + 37.7 * scale] as [number, number, number],
    target: [target.x, target.y, target.z] as [number, number, number],
  };
}

export function deskPosition(agent: Pick<AgentDef, 'row' | 'col'>) {
  const col = Math.max(0, Math.min(OFFICE.cols.length - 1, agent.col ?? 0));
  return {
    x: OFFICE.cols[col],
    z: rowZ(agent.row ?? 0),
  };
}

export function agentWorldPosition(agent: Pick<AgentDef, 'row' | 'col'>) {
  const desk = deskPosition(agent);
  return { x: desk.x + CHAR_LOCAL.x, y: 0, z: desk.z + CHAR_LOCAL.z };
}

/* ==========================================================================
   Break corner — idle agents walk over for water, tea, lunch or a quick nap.
   Everything here is pure front-end simulation: zero model tokens.
   ========================================================================== */

export type BreakKind = 'water' | 'tea' | 'lunch' | 'nap';
export type BreakPose = 'stand' | 'sit' | 'nap';

export type BreakSpot = {
  id: string;
  kind: BreakKind;
  x: number;
  z: number;
  rot: number;
  pose: BreakPose;
  /** Short place name used in walk phrases ("heading to the water cooler"). */
  place: string;
  /** Away line shown on the desk box. */
  awayText: string;
  /** Bubble text while enjoying the break. */
  bubble: string;
  emoji: string;
};

export const BREAK_SPOTS: BreakSpot[] = [
  {
    id: 'water',
    kind: 'water',
    x: -1.75,
    z: 10.15,
    rot: Math.PI,
    pose: 'stand',
    place: 'the water cooler',
    awayText: 'water cooler',
    bubble: 'Sipping cold water',
    emoji: '💧',
  },
  {
    id: 'tea',
    kind: 'tea',
    x: 1.05,
    z: 10.25,
    rot: Math.PI,
    pose: 'stand',
    place: 'the vending machine',
    awayText: 'tea from the vending machine',
    bubble: 'Tea from the vending machine',
    emoji: '☕',
  },
  {
    id: 'lunch',
    kind: 'lunch',
    x: -0.42,
    z: 11.65,
    rot: -Math.PI / 2,
    pose: 'sit',
    place: 'the lunch table',
    awayText: 'eating lunch',
    bubble: 'Eating lunch',
    emoji: '🥪',
  },
  {
    id: 'nap',
    kind: 'nap',
    x: 0.9,
    z: 11.68,
    rot: 0.4,
    pose: 'nap',
    place: 'the nap beanbag',
    awayText: 'power nap',
    bubble: 'Taking a power nap',
    emoji: '😴',
  },
];

/**
 * Furniture coordinates for the break corner. It sits in the center-front bay (column 2 on
 * extra rows, or an L-shaped floor wing when there are only the 10 built-in desks), so it stays
 * fully visible in the overview and custom desks wrap around it in columns 0, 1, 3 and 4.
 */
export const BREAK_FURNITURE = {
  rug: { x: -0.2, z: 10.75, w: 5.0, d: 4.2 },
  waterCooler: { x: -1.75, z: 9.18 },
  vending: { x: 1.05, z: 9.26 },
  lunchTable: { x: -1.45, z: 11.65 },
  beanbag: { x: 0.9, z: 11.68, rot: 0.4 },
  hub: { x: -0.5, z: 10.48 },
  aisleZ: 6.82,
};

export type Path2DData = { points: Array<[number, number]>; cum: number[]; total: number };

/** Builds a polyline with cumulative distances so a walker can be sampled at any progress. */
export function makePath2D(points: Array<[number, number]>): Path2DData {
  const cleaned: Array<[number, number]> = [];
  for (const p of points) {
    const last = cleaned[cleaned.length - 1];
    if (!last || Math.hypot(last[0] - p[0], last[1] - p[1]) > 0.08) cleaned.push(p);
  }
  const cum = [0];
  for (let i = 1; i < cleaned.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(cleaned[i][0] - cleaned[i - 1][0], cleaned[i][1] - cleaned[i - 1][1]));
  }
  return { points: cleaned, cum, total: cum[cum.length - 1] || 0 };
}

/** Samples position + facing heading (rotation.y) at normalized progress t in [0, 1]. */
export function samplePath(path: Path2DData, t: number): { x: number; z: number; heading: number } {
  const clamped = Math.max(0, Math.min(1, t));
  const target = clamped * path.total;
  let i = 1;
  while (i < path.points.length - 1 && path.cum[i] < target) i++;
  const a = path.points[i - 1];
  const b = path.points[i] ?? a;
  const seg = (path.cum[i] ?? path.cum[i - 1]) - path.cum[i - 1];
  const f = seg > 0.0001 ? (target - path.cum[i - 1]) / seg : 0;
  return {
    x: a[0] + (b[0] - a[0]) * f,
    z: a[1] + (b[1] - a[1]) * f,
    heading: Math.atan2(b[0] - a[0], b[1] - a[1]),
  };
}

/**
 * Corridor between desk columns. Built-in rows use all five columns; custom rows use columns
 * 0, 1, 3 and 4 so cols 1 and 3 step out sideways into the open center bay around the break corner.
 */
function colGapX(row: number, col: number): number {
  if (col === 0) return -8.12;
  if (col === 1) return row >= 2 ? -2.57 : -8.12;
  if (col === 2) return -2.7;
  if (col === 3) return row >= 2 ? 2.55 : 2.7;
  return 8.1;
}

/**
 * Walk route: slide out of the chair into the nearest column gap, follow it to the aisle
 * behind row 1, walk along that aisle to the break-corner walkway (between the water cooler
 * and vending machine), then step up to the chosen station.
 */
export function buildBreakPath(agent: Pick<AgentDef, 'row' | 'col'>, spot: BreakSpot): Path2DData {
  const row = agent.row ?? 0;
  const col = Math.max(0, Math.min(OFFICE.cols.length - 1, agent.col ?? 0));
  const desk = deskPosition({ row, col });
  const seatX = desk.x + CHAR_LOCAL.x;
  const seatZ = desk.z + CHAR_LOCAL.z;
  const gap = colGapX(row, col);
  const { hub, aisleZ } = BREAK_FURNITURE;
  const pts: Array<[number, number]> = [[seatX, seatZ]];
  if (row === 0 && col === 2) {
    // Middle desk of the back row: use the col 1 gap and step around the left sofa.
    pts.push([gap, seatZ], [gap, -2.15], [-3.55, -2.15], [-3.55, 1.15], [gap, 1.6], [gap, aisleZ]);
  } else {
    pts.push([gap, seatZ], [gap, aisleZ]);
  }
  pts.push([hub.x, aisleZ], [hub.x, hub.z]);
  if (spot.kind === 'water') pts.push([spot.x, 10.42]);
  else if (spot.kind === 'tea') pts.push([spot.x, 10.45]);
  else if (spot.kind === 'lunch') pts.push([spot.x, 10.75]);
  else if (spot.kind === 'nap') pts.push([0.35, 10.92]);
  pts.push([spot.x, spot.z]);
  return makePath2D(pts);
}
