// SKY ATLAS — terrain model.
// A deterministic heightfield: coast in the west and south, a river plain,
// a central basin, pine hills in the north and a high ridge in the north-east.
// The renderer samples it; the flight model collides with it; the map shades it.

import { AIRFIELDS, LANDMARKS, WORLD } from './data.js';

const SIZE = WORLD.sizeMeters;

// Small deterministic hash so the atlas never changes between loads.
function hash2(ix, iz) {
  let h = (ix * 374761393 + iz * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

function smoothNoise(x, z, cell) {
  const ix = Math.floor(x / cell);
  const iz = Math.floor(z / cell);
  const fx = x / cell - ix;
  const fz = z / cell - iz;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

function fbm(x, z) {
  let v = 0;
  let amp = 0.55;
  let cell = 5200;
  for (let octave = 0; octave < 5; octave++) {
    v += amp * smoothNoise(x, z, cell);
    amp *= 0.52;
    cell *= 0.47;
  }
  return v; // roughly 0..1.15
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0, edge1, v) {
  const t = clamp01((v - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

// Distance from a point to a segment, for the river and the ridge spine.
function segmentDistance(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  let t = len2 === 0 ? 0 : ((px - ax) * dx + (pz - az) * dz) / len2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const cx = ax + dx * t;
  const cz = az + dz * t;
  return Math.hypot(px - cx, pz - cz);
}

// The Bramble river: three segments from the ridge to the south coast.
const RIVER = [
  [14600, 17200, 11800, 11800],
  [11800, 11800, 10400, 4200],
  [10400, 4200, 8600, 600],
];

// The Long Ridge spine, south-west to north-east.
const RIDGE = [
  [12400, 15600, 15200, 18800],
  [15200, 18800, 18800, 20600],
  [18800, 20600, 20600, 23200],
];

function baseHeight(x, z) {
  const u = x / SIZE;
  const v = z / SIZE;
  // Continental shelf: sea west of x=1800 and south of z=900, rising inland.
  const coast = smoothstep(900, 5200, x) * smoothstep(300, 3600, z);
  const northRise = smoothstep(0.45, 1.0, v) * 620;
  const eastRise = smoothstep(0.55, 1.0, u) * 480;
  let h = -22 + coast * (86 + northRise + eastRise);
  // Rolling ground everywhere on land.
  h += (fbm(x, z) - 0.52) * 300 * coast;
  h += (fbm(x + 9000, z - 4000) - 0.5) * 90 * coast;
  // Ridge: a raised spine with steep flanks.
  let ridgeDist = Infinity;
  for (const seg of RIDGE) {
    ridgeDist = Math.min(ridgeDist, segmentDistance(x, z, seg[0], seg[1], seg[2], seg[3]));
  }
  const ridgeLift = Math.exp(-(ridgeDist * ridgeDist) / (2 * 2100 * 2100));
  h += ridgeLift * 980 * coast;
  // Named peaks add their own cones.
  for (const mark of LANDMARKS) {
    if (mark.kind !== 'peak') continue;
    const d = Math.hypot(x - mark.x, z - mark.z);
    h += Math.exp(-(d * d) / (2 * 1500 * 1500)) * mark.height * 0.62;
  }
  // Mirror Lake basin: flatten and dip below the water table.
  const lakeD = Math.hypot(x - 8600, z - 9400);
  const lakeMix = smoothstep(2100, 900, lakeD);
  h = h * (1 - lakeMix) + 38 * lakeMix;
  // River carves a shallow valley and drops to water level at its bed.
  let riverDist = Infinity;
  for (const seg of RIVER) {
    riverDist = Math.min(riverDist, segmentDistance(x, z, seg[0], seg[1], seg[2], seg[3]));
  }
  const valley = Math.exp(-(riverDist * riverDist) / (2 * 650 * 650));
  h -= valley * Math.max(0, h - 30) * 0.72;
  // Skerry and the north-east isles: raise the sea floor around them.
  const skerryD = Math.hypot(x - 19800, z - 16400);
  h += smoothstep(3400, 1200, skerryD) * 90;
  const ternD = Math.hypot(x - 22600, z - 11800);
  h += smoothstep(1600, 500, ternD) * 55;
  return h;
}

// Airfields sit on graded plateaus: blend the terrain to field elevation
// inside a generous apron so take-offs and landings are always fair.
function gradedHeight(x, z) {
  let h = baseHeight(x, z);
  for (const field of AIRFIELDS) {
    const d = Math.hypot(x - field.x, z - field.z);
    const apron = field.length * 0.95 + 700;
    if (d < apron) {
      const t = smoothstep(apron, apron * 0.42, d);
      h = h * (1 - t) + field.elev * t;
    }
  }
  return h;
}

const heightCache = new Map();
export function terrainHeight(x, z) {
  const key = (Math.round(x / 40) << 16) ^ Math.round(z / 40);
  let h = heightCache.get(key);
  if (h === undefined) {
    h = gradedHeight(x, z);
    if (heightCache.size > 60000) heightCache.clear();
    heightCache.set(key, h);
  }
  return h;
}

export function isWater(x, z) {
  return terrainHeight(x, z) < 1.5;
}

// Surface classification drives ground colour and landing-roll friction.
export function surfaceAt(x, z) {
  const h = terrainHeight(x, z);
  if (h < 1.5) return 'water';
  if (h < 9) return 'sand';
  if (h > 1050) return 'snow';
  if (h > 720) return 'rock';
  const lakeD = Math.hypot(x - 8600, z - 9400);
  if (lakeD < 1250 && h < 60) return 'water';
  const pine = smoothstep(15000, 19000, z) * smoothstep(4200, 7000, x) * (1 - smoothstep(11000, 14000, x));
  if (pine > 0.45) return 'pine';
  const fields = smoothstep(5200, 6800, x) * (1 - smoothstep(9000, 10600, x)) *
    smoothstep(4200, 5600, z) * (1 - smoothstep(7600, 9200, z));
  if (fields > 0.5) return 'fields';
  if (h > 430) return 'moor';
  return 'grass';
}

const SURFACE_COLORS = {
  water: [38, 96, 140],
  sand: [216, 196, 150],
  grass: [96, 148, 74],
  fields: [168, 156, 84],
  pine: [52, 96, 62],
  moor: [128, 124, 88],
  rock: [122, 114, 108],
  snow: [238, 242, 246],
};

export function surfaceColor(x, z, shade) {
  const base = SURFACE_COLORS[surfaceAt(x, z)] || SURFACE_COLORS.grass;
  const s = Math.max(0.25, Math.min(1.25, shade));
  return `rgb(${Math.round(base[0] * s)},${Math.round(base[1] * s)},${Math.round(base[2] * s)})`;
}

// Trees, houses and turbines: deterministic scatter, queried by the renderer
// for the cells near the aircraft. Each prop is stable across frames.
export function propsInCell(cx, cz) {
  const props = [];
  const cellSize = 400;
  const rngState = { s: (cx * 2654435761 ^ cz * 40503) >>> 0 };
  const rand = () => {
    rngState.s = (Math.imul(rngState.s, 1664525) + 1013904223) >>> 0;
    return rngState.s / 4294967296;
  };
  const count = 7;
  for (let i = 0; i < count; i++) {
    const x = cx * cellSize + rand() * cellSize;
    const z = cz * cellSize + rand() * cellSize;
    const surface = surfaceAt(x, z);
    if (surface === 'water' || surface === 'sand' || surface === 'snow') continue;
    // Keep runways and aprons clear.
    let blocked = false;
    for (const field of AIRFIELDS) {
      if (Math.hypot(x - field.x, z - field.z) < field.length * 0.72 + 260) blocked = true;
    }
    if (blocked) continue;
    let kind = 'tree';
    if (surface === 'pine') kind = 'pine';
    else if (surface === 'fields') kind = rand() < 0.3 ? 'barn' : 'tree';
    else if (surface === 'rock' || surface === 'moor') kind = 'rock';
    // Lumen City and Harbour Town get buildings instead of trees.
    const cityD = Math.hypot(x - 12400, z - 10400);
    const townD = Math.hypot(x - 3600, z - 11200);
    if (cityD < 1500) kind = 'tower';
    else if (townD < 900) kind = 'house';
    const farmD = Math.hypot(x - 5200, z - 8200);
    if (farmD < 1100 && rand() < 0.4) kind = 'turbine';
    props.push({
      kind, x, z,
      h: terrainHeight(x, z),
      scale: 0.75 + rand() * 0.9,
      rot: rand() * Math.PI * 2,
      seed: rand(),
    });
  }
  return props;
}

// Runway geometry helpers shared by flight, render and scoring.
export function runwayFrame(field) {
  const rad = field.heading * Math.PI / 180;
  return {
    // Unit vector along the runway in the direction of the heading.
    alongX: Math.sin(rad),
    alongZ: Math.cos(rad),
    // Unit vector to the right of the heading.
    rightX: Math.cos(rad),
    rightZ: -Math.sin(rad),
  };
}

// Where is a point relative to a runway? along: metres from threshold
// (negative before it), across: metres right of centreline.
export function runwayRelative(field, x, z) {
  const f = runwayFrame(field);
  const dx = x - field.x;
  const dz = z - field.z;
  return {
    along: dx * f.alongX + dz * f.alongZ + field.length / 2,
    across: dx * f.rightX + dz * f.rightZ,
  };
}

export function nearestAirfield(x, z) {
  let best = AIRFIELDS[0];
  let bestDist = Infinity;
  for (const field of AIRFIELDS) {
    const d = Math.hypot(x - field.x, z - field.z);
    if (d < bestDist) {
      bestDist = d;
      best = field;
    }
  }
  return { field: best, distance: bestDist };
}

// Bearing from one point to another, degrees clockwise from north.
export function bearingTo(x0, z0, x1, z1) {
  const deg = Math.atan2(x1 - x0, z1 - z0) * 180 / Math.PI;
  return (deg + 360) % 360;
}

export function headingDifference(a, b) {
  let d = (a - b) % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}
