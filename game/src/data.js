// SKY ATLAS — world data tables.
// Every number on the title screen comes from these tables:
// 12 routes, 120 ring targets, 5 aircraft, 8 airfields, 6 weathers,
// 10 missions, 14 achievements, 36 traffic callsigns, 24 landmarks.

export const WORLD = {
  name: 'SKY ATLAS',
  tagline: '12 Routes · 120 Targets · 5 Aircraft · 8 Airfields',
  sizeMeters: 24000,          // the atlas is a 24 km square of coast, plain and ridge
  seaLevel: 0,
  ceilingMeters: 3200,
  gravity: 9.81,
  airDensitySeaLevel: 1.225,
};

// ---------------------------------------------------------------- airfields
// x/z in metres from the south-west corner, heading = runway direction (deg),
// length in metres, surface drives braking and bounce behaviour.
export const AIRFIELDS = [
  { id: 'KSA', name: 'Saltmarsh Intl',   x: 4200,  z: 3600,  heading: 90,  length: 2400, width: 60, elev: 12,  surface: 'asphalt', tower: 'Saltmarsh Tower',  freq: '118.10', fuel: true,  lights: true,  region: 'south coast' },
  { id: 'KBR', name: 'Bramble Field',    x: 9800,  z: 2800,  heading: 45,  length: 1500, width: 45, elev: 86,  surface: 'asphalt', tower: 'Bramble Traffic',   freq: '122.80', fuel: true,  lights: false, region: 'river plain' },
  { id: 'KHD', name: 'Highdrift Strip',  x: 15600, z: 5200,  heading: 130, length: 1200, width: 40, elev: 640, surface: 'gravel',  tower: 'Highdrift Radio',   freq: '123.50', fuel: false, lights: false, region: 'east foothills' },
  { id: 'KLM', name: 'Lumen City',       x: 11800, z: 11200, heading: 0,   length: 2800, width: 75, elev: 145, surface: 'concrete',tower: 'Lumen Approach',    freq: '119.35', fuel: true,  lights: true,  region: 'central basin' },
  { id: 'KWH', name: 'Westhaven',        x: 3000,  z: 12800, heading: 170, length: 1900, width: 55, elev: 28,  surface: 'asphalt', tower: 'Westhaven Tower',   freq: '118.70', fuel: true,  lights: true,  region: 'west shore' },
  { id: 'KPN', name: 'Pinecrest',        x: 7200,  z: 17800, heading: 75,  length: 1350, width: 42, elev: 520, surface: 'grass',   tower: 'Pinecrest Traffic', freq: '122.20', fuel: false, lights: false, region: 'north pines' },
  { id: 'KSK', name: 'Skerry Island',    x: 19800, z: 16400, heading: 215, length: 1600, width: 48, elev: 9,   surface: 'asphalt', tower: 'Skerry Tower',      freq: '118.25', fuel: true,  lights: true,  region: 'north-east isles' },
  { id: 'KVA', name: 'Vantage Peak',     x: 14200, z: 20800, heading: 300, length: 1100, width: 38, elev: 1180,surface: 'gravel',  tower: 'Vantage Radio',     freq: '123.05', fuel: false, lights: false, region: 'the high ridge' },
];

// ---------------------------------------------------------------- aircraft
// stall/cruise/max in knots, climb in m/s, fuel in litres, burn in L/min at
// full throttle, agility scales roll and pitch response, gear = fixed|retract.
export const AIRCRAFT = [
  { id: 'sparrow',  name: 'Sparrow S-2',   role: 'trainer',      stallKt: 48,  cruiseKt: 105, maxKt: 138, climbMs: 4.6,  fuelL: 140, burnLpm: 1.1, agility: 1.00, gear: 'fixed',   seats: 2,  price: 0,     color: '#e8b13c', trim: '#274156', blurb: 'Forgiving wings, honest stall. Where every atlas pilot starts.' },
  { id: 'kestrel',  name: 'Kestrel K-4',   role: 'tourer',       stallKt: 55,  cruiseKt: 132, maxKt: 168, climbMs: 5.8,  fuelL: 210, burnLpm: 1.5, agility: 0.92, gear: 'fixed',   seats: 4,  price: 400,   color: '#3f7fbf', trim: '#f2f4f6', blurb: 'Four seats and a long leg. The route-runner of the basin.' },
  { id: 'albatross',name: 'Albatross A-9', role: 'cargo twin',   stallKt: 68,  cruiseKt: 158, maxKt: 196, climbMs: 6.4,  fuelL: 480, burnLpm: 2.9, agility: 0.72, gear: 'retract', seats: 9,  price: 1200,  color: '#cfd6dd', trim: '#b8452e', blurb: 'Twin engines, freight door, patience required on final.' },
  { id: 'viper',    name: 'Viper V-1',     role: 'sport',        stallKt: 72,  cruiseKt: 205, maxKt: 262, climbMs: 11.5, fuelL: 160, burnLpm: 2.6, agility: 1.45, gear: 'retract', seats: 1,  price: 2600,  color: '#c93b3b', trim: '#1d1f24', blurb: 'A dart with a propeller. Rings fear it; runways respect it.' },
  { id: 'condor',   name: 'Condor C-7',    role: 'bush plane',   stallKt: 38,  cruiseKt: 92,  maxKt: 121, climbMs: 5.2,  fuelL: 260, burnLpm: 1.3, agility: 0.85, gear: 'fixed',   seats: 6,  price: 1800,  color: '#4d7c4d', trim: '#e8e3d0', blurb: 'Tundra tyres and a wing that refuses to quit at 38 knots.' },
];

// ---------------------------------------------------------------- routes
// A route is an ordered chain of airfields; flying it end to end inside the
// par time with every ring threaded pays the listed bonus.
export const ROUTES = [
  { id: 'R01', name: 'Saltmarsh Shuttle',   legs: ['KSA', 'KBR'],          parMin: 9,  bonus: 300,  difficulty: 1 },
  { id: 'R02', name: 'River Run',           legs: ['KBR', 'KLM'],          parMin: 11, bonus: 420,  difficulty: 1 },
  { id: 'R03', name: 'Coast to City',       legs: ['KWH', 'KLM'],          parMin: 12, bonus: 480,  difficulty: 2 },
  { id: 'R04', name: 'Foothill Post',       legs: ['KLM', 'KHD'],          parMin: 10, bonus: 520,  difficulty: 2 },
  { id: 'R05', name: 'Pine Mail',           legs: ['KLM', 'KPN'],          parMin: 10, bonus: 540,  difficulty: 2 },
  { id: 'R06', name: 'Island Ferry',        legs: ['KHD', 'KSK'],          parMin: 13, bonus: 760,  difficulty: 3 },
  { id: 'R07', name: 'Ridge Crossing',      legs: ['KPN', 'KVA'],          parMin: 12, bonus: 820,  difficulty: 3 },
  { id: 'R08', name: 'The Long Diagonal',   legs: ['KSA', 'KLM', 'KSK'],   parMin: 22, bonus: 1400, difficulty: 3 },
  { id: 'R09', name: 'Western Circuit',     legs: ['KWH', 'KPN', 'KLM'],   parMin: 21, bonus: 1350, difficulty: 3 },
  { id: 'R10', name: 'High Atlas Loop',     legs: ['KLM', 'KVA', 'KSK'],   parMin: 24, bonus: 1800, difficulty: 4 },
  { id: 'R11', name: 'Eight Fields Grand',  legs: ['KSA', 'KBR', 'KHD', 'KSK', 'KVA', 'KPN', 'KWH', 'KLM'], parMin: 55, bonus: 5000, difficulty: 5 },
  { id: 'R12', name: 'Dawn Patrol',         legs: ['KBR', 'KWH', 'KSA'],   parMin: 20, bonus: 1250, difficulty: 3 },
];

// ---------------------------------------------------------------- ring targets
// 120 rings: 15 around each airfield in three arcs (departure, cruise,
// approach). Generated deterministically from the airfield table so the
// atlas is identical on every load; each ring carries its own par altitude.
function buildRings() {
  const rings = [];
  let n = 0;
  for (const field of AIRFIELDS) {
    const base = field.heading * Math.PI / 180;
    for (let arc = 0; arc < 3; arc++) {
      for (let i = 0; i < 5; i++) {
        n += 1;
        const along = 900 + arc * 2100 + i * 620;
        const side = Math.sin((i + arc * 2) * 1.15) * (420 + arc * 260);
        const x = field.x + Math.sin(base) * along + Math.cos(base) * side;
        const z = field.z + Math.cos(base) * along - Math.sin(base) * side;
        const alt = field.elev + 180 + arc * 320 + (i % 3) * 90;
        rings.push({
          id: 'T' + String(n).padStart(3, '0'),
          home: field.id,
          arc: ['departure', 'cruise', 'approach'][arc],
          x: Math.round(x), z: Math.round(z), alt: Math.round(alt),
          radius: arc === 1 ? 55 : 42,
          points: 50 + arc * 40 + (i === 4 ? 60 : 0),
          heading: field.heading,
        });
      }
    }
  }
  return rings;
}
export const RINGS = buildRings(); // exactly 120

// ---------------------------------------------------------------- weather
export const WEATHERS = [
  { id: 'clear',   name: 'Clear morning',  windKt: 4,  windFrom: 270, gustKt: 2,  visibilityKm: 40, cloudBaseM: 2600, turbulence: 0.05, sky: ['#7ec3ee', '#dff2fd'], sun: 0.95 },
  { id: 'breeze',  name: 'Sea breeze',     windKt: 12, windFrom: 225, gustKt: 6,  visibilityKm: 32, cloudBaseM: 1900, turbulence: 0.18, sky: ['#6fb2e4', '#e6f3fb'], sun: 0.9 },
  { id: 'overcast',name: 'Grey overcast',  windKt: 9,  windFrom: 180, gustKt: 5,  visibilityKm: 18, cloudBaseM: 950,  turbulence: 0.22, sky: ['#8fa5b5', '#d7dee3'], sun: 0.45 },
  { id: 'dusk',    name: 'Amber dusk',     windKt: 6,  windFrom: 300, gustKt: 3,  visibilityKm: 26, cloudBaseM: 2200, turbulence: 0.1,  sky: ['#e8975a', '#f7d9ae'], sun: 0.6 },
  { id: 'front',   name: 'Cold front',     windKt: 22, windFrom: 315, gustKt: 14, visibilityKm: 12, cloudBaseM: 750,  turbulence: 0.55, sky: ['#5f7688', '#c3ced6'], sun: 0.3 },
  { id: 'night',   name: 'Starlit night',  windKt: 5,  windFrom: 90,  gustKt: 2,  visibilityKm: 30, cloudBaseM: 3000, turbulence: 0.06, sky: ['#0d1b33', '#27406b'], sun: 0.12 },
];

// ---------------------------------------------------------------- missions
export const MISSIONS = [
  { id: 'M01', name: 'First Solo',        brief: 'Take off from Saltmarsh, thread 3 departure rings, land back at Saltmarsh.', field: 'KSA', rings: 3,  landAt: 'KSA', parMin: 8,  reward: 250,  weather: 'clear' },
  { id: 'M02', name: 'River Post',        brief: 'Carry the mail Bramble to Lumen City. 5 rings on the way, full stop at Lumen.', field: 'KBR', rings: 5,  landAt: 'KLM', parMin: 12, reward: 480,  weather: 'breeze' },
  { id: 'M03', name: 'Gravel and Grit',   brief: 'Put a tourer down on Highdrift gravel. Short strip, honest crosswind.', field: 'KLM', rings: 4,  landAt: 'KHD', parMin: 11, reward: 620,  weather: 'breeze' },
  { id: 'M04', name: 'Dusk Arrival',      brief: 'Westhaven at amber dusk: 6 rings, then land into the last of the light.', field: 'KWH', rings: 6,  landAt: 'KWH', parMin: 12, reward: 700,  weather: 'dusk' },
  { id: 'M05', name: 'Pinecrest Short',   brief: 'Grass strip among the pines. Slow approach or go around — your call.', field: 'KPN', rings: 4,  landAt: 'KPN', parMin: 10, reward: 680,  weather: 'clear' },
  { id: 'M06', name: 'Island Hop',        brief: 'Over open water to Skerry Island. Watch the fuel gauge, not the view.', field: 'KHD', rings: 6,  landAt: 'KSK', parMin: 15, reward: 950,  weather: 'overcast' },
  { id: 'M07', name: 'Ridge Runner',      brief: 'Climb to Vantage Peak at 1,180 m. Thin air, long float, short gravel.', field: 'KPN', rings: 5,  landAt: 'KVA', parMin: 14, reward: 1100, weather: 'breeze' },
  { id: 'M08', name: 'Front Passage',     brief: 'A cold front is crossing the basin. 8 rings in the bumps, land at Lumen.', field: 'KSA', rings: 8,  landAt: 'KLM', parMin: 16, reward: 1400, weather: 'front' },
  { id: 'M09', name: 'Night Freight',     brief: 'Starlit night, lit runways only. Saltmarsh to Lumen with 6 rings.', field: 'KSA', rings: 6,  landAt: 'KLM', parMin: 15, reward: 1300, weather: 'night' },
  { id: 'M10', name: 'Atlas Grand Tour',  brief: 'The whole atlas in one sortie: 15 rings, three landings, one fuel plan.', field: 'KSA', rings: 15, landAt: 'KLM', parMin: 40, reward: 3000, weather: 'clear' },
];

// ---------------------------------------------------------------- landmarks
// Named terrain features the renderer plants and the map labels.
export const LANDMARKS = [
  { name: 'Cinder Cone',      x: 16800, z: 9800,  kind: 'peak',   height: 1420 },
  { name: 'Mirror Lake',      x: 8600,  z: 9400,  kind: 'lake',   height: 0 },
  { name: 'The Salt Flats',   x: 5600,  z: 1500,  kind: 'flat',   height: 4 },
  { name: 'Gull Rocks',       x: 21400, z: 14200, kind: 'islet',  height: 60 },
  { name: 'Harbour Town',     x: 3600,  z: 11200, kind: 'town',   height: 0 },
  { name: 'Lumen Spires',     x: 12400, z: 10400, kind: 'city',   height: 0 },
  { name: 'Pine Sea',         x: 6400,  z: 19600, kind: 'forest', height: 0 },
  { name: 'The Long Ridge',   x: 15200, z: 18800, kind: 'ridge',  height: 1250 },
  { name: 'Bramble Bend',     x: 10400, z: 4200,  kind: 'river',  height: 0 },
  { name: 'Widow Peak',       x: 18800, z: 20600, kind: 'peak',   height: 1680 },
  { name: 'Causeway',         x: 18600, z: 15200, kind: 'flat',   height: 6 },
  { name: 'Old Lighthouse',   x: 1800,  z: 9200,  kind: 'tower',  height: 45 },
  { name: 'Wind Farm',        x: 5200,  z: 8200,  kind: 'turbines', height: 80 },
  { name: 'Quarry Steps',     x: 13800, z: 7600,  kind: 'quarry', height: 220 },
  { name: 'Ferry Crossing',   x: 2200,  z: 16400, kind: 'flat',   height: 2 },
  { name: 'Echo Valley',      x: 11200, z: 16800, kind: 'valley', height: 380 },
  { name: 'Saffron Fields',   x: 7600,  z: 6200,  kind: 'fields', height: 0 },
  { name: 'The Narrows',      x: 20400, z: 18800, kind: 'channel',height: 0 },
  { name: 'Beacon Hill',      x: 9400,  z: 14200, kind: 'hill',   height: 460 },
  { name: 'Tern Colony',      x: 22600, z: 11800, kind: 'islet',  height: 25 },
  { name: 'Iron Bridge',      x: 11800, z: 5400,  kind: 'bridge', height: 60 },
  { name: 'Cloudcap',         x: 12800, z: 22400, kind: 'peak',   height: 1900 },
  { name: 'Mudflat Maze',     x: 2400,  z: 2200,  kind: 'flat',   height: 3 },
  { name: 'Observatory',      x: 16200, z: 22200, kind: 'tower',  height: 1320 },
];

// ---------------------------------------------------------------- traffic
// Other pilots sharing the atlas; the radio ticker and the map use these.
export const TRAFFIC = [
  'Atlas 101', 'Atlas 204', 'Kestrel 7', 'Mailbird 3', 'Condor 12', 'Sparrow 44',
  'Viper 2', 'Albatross 9', 'Harbour 5', 'Ridge 18', 'Skerry 6', 'Lumen 30',
  'Bramble 11', 'Pine 8', 'Westhaven 21', 'Vantage 4', 'Saltmarsh 16', 'Gull 27',
  'Tern 13', 'Beacon 19', 'Echo 23', 'Saffron 31', 'Iron 40', 'Cloudcap 52',
  'Mudflat 61', 'Causeway 70', 'Narrows 77', 'Quarry 83', 'Ferry 88', 'Cinder 91',
  'Mirror 95', 'Widow 99', 'Dawn 108', 'Amber 112', 'Front 120', 'Starlit 131',
];

// ---------------------------------------------------------------- achievements
export const ACHIEVEMENTS = [
  { id: 'A01', name: 'Wheels Up',        text: 'Leave the ground for the first time.',            points: 50 },
  { id: 'A02', name: 'Threaded',         text: 'Fly through your first ring target.',             points: 50 },
  { id: 'A03', name: 'Ten Rings',        text: 'Thread 10 rings in one sortie.',                  points: 200 },
  { id: 'A04', name: 'Greased It',       text: 'Land with a sink rate under 0.6 m/s.',            points: 250 },
  { id: 'A05', name: 'Short Field',      text: 'Stop within the first half of any runway.',       points: 200 },
  { id: 'A06', name: 'Crosswind Artist', text: 'Land with 12 kt or more of crosswind component.', points: 300 },
  { id: 'A07', name: 'High Atlas',       text: 'Climb above 2,500 m.',                            points: 200 },
  { id: 'A08', name: 'On Fumes',         text: 'Land with under 8 litres of fuel remaining.',     points: 350 },
  { id: 'A09', name: 'Night Owl',        text: 'Complete a sortie in starlit night weather.',     points: 300 },
  { id: 'A10', name: 'Front Runner',     text: 'Complete a sortie in cold-front weather.',        points: 400 },
  { id: 'A11', name: 'Route Master',     text: 'Finish any route inside its par time.',            points: 400 },
  { id: 'A12', name: 'Grand Tourist',    text: 'Land at all 8 airfields across your career.',     points: 800 },
  { id: 'A13', name: 'Century Club',     text: 'Thread 100 rings across your career.',            points: 1000 },
  { id: 'A14', name: 'Atlas Legend',     text: 'Score 10,000 points in a single sortie.',         points: 1500 },
];

// Radio chatter lines; the ticker picks by phase of flight.
export const RADIO = {
  ground: [
    'Tower: runway clear, wind calm, cleared for take-off.',
    'Ground: taxi via alpha, hold short of the active.',
    'Tower: traffic on final, extend downwind.',
    'Ground: fuel truck is rolling, two minutes.',
  ],
  climb: [
    'Departure: radar contact, climb and maintain three thousand.',
    'Tower: frequency change approved, good day.',
    'Approach: traffic twelve o clock, same altitude, report in sight.',
    'Departure: turn left heading two seven zero, vectors for the rings.',
  ],
  cruise: [
    'Centre: ride reports smooth above the ridge.',
    'Atlas 204: anyone else seeing the front build to the north?',
    'Centre: altimeter two niner niner two, report the lake.',
    'Mailbird 3: Lumen in sight, requesting the visual.',
  ],
  approach: [
    'Tower: cleared to land, wind two two five at one two.',
    'Approach: you are number two behind the Albatross.',
    'Tower: check gear down, runway in sight?',
    'Approach: glidepath intercept in two miles.',
  ],
  landed: [
    'Tower: welcome home, taxi to the apron.',
    'Ground: marshaller in sight, follow the wands.',
    'Tower: nice arrival, that one barely chirped.',
    'Ground: chocks in, shutdown approved.',
  ],
};

export function airfieldById(id) {
  return AIRFIELDS.find((f) => f.id === id) || AIRFIELDS[0];
}
export function aircraftById(id) {
  return AIRCRAFT.find((a) => a.id === id) || AIRCRAFT[0];
}
export function weatherById(id) {
  return WEATHERS.find((w) => w.id === id) || WEATHERS[0];
}
export function missionById(id) {
  return MISSIONS.find((m) => m.id === id) || MISSIONS[0];
}
