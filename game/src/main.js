// SKY ATLAS — game shell.
// Screens: hangar (aircraft, mission, weather, route board), flying,
// debrief. Keyboard and mouse flight, synthesized engine and radio audio,
// a persistent career (points, unlocked aircraft, achievements, fields
// visited), ring threading with chain bonuses, and a screenshot autopilot
// (?shot=1..4) that stages the game for its own cover renders.

import {
  WORLD, AIRFIELDS, AIRCRAFT, ROUTES, RINGS, WEATHERS, MISSIONS,
  ACHIEVEMENTS, TRAFFIC, RADIO,
  airfieldById, aircraftById, weatherById, missionById,
} from './data.js';
import { newFlightState, stepFlight, scoreSortie, clamp } from './flight.js';
import { drawScene, trafficPositions } from './render.js';
import { drawHud, formatClock } from './hud.js';
import { terrainHeight } from './world.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
let viewW = 1280;
let viewH = 720;

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  canvas.width = Math.round(viewW * dpr);
  canvas.height = Math.round(viewH * dpr);
  canvas.style.width = viewW + 'px';
  canvas.style.height = viewH + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

// ------------------------------------------------------------------ career
const CAREER_KEY = 'sky-atlas-career-v1';
function loadCareer() {
  try {
    const raw = localStorage.getItem(CAREER_KEY);
    if (raw) return JSON.parse(raw);
  } catch (err) { /* private mode: fly without a logbook */ }
  return {
    points: 0, sorties: 0, rings: 0, landings: 0,
    fieldsVisited: [], achievements: [], bestScore: 0,
  };
}
const career = loadCareer();
function saveCareer() {
  try { localStorage.setItem(CAREER_KEY, JSON.stringify(career)); } catch (err) { /* ignore */ }
}
function awardAchievement(id, state) {
  if (career.achievements.includes(id)) return;
  career.achievements.push(id);
  const ach = ACHIEVEMENTS.find((a) => a.id === id);
  if (ach && state) {
    state.events.push({ type: 'info', text: `Achievement: ${ach.name} (+${ach.points})`, at: state.timeSec });
    career.points += ach.points;
  }
  saveCareer();
}

// ------------------------------------------------------------------ audio
let audioCtx = null;
let engineOsc = null;
let engineGain = null;
let windGain = null;
function ensureAudio() {
  if (audioCtx) return;
  try {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    engineOsc = audioCtx.createOscillator();
    engineOsc.type = 'sawtooth';
    const engineFilter = audioCtx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineGain = audioCtx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter).connect(engineGain).connect(audioCtx.destination);
    engineOsc.start();
    // Wind: filtered noise whose level follows airspeed.
    const noiseLen = audioCtx.sampleRate * 2;
    const buffer = audioCtx.createBuffer(1, noiseLen, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) data[i] = Math.random() * 2 - 1;
    const noise = audioCtx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const windFilter = audioCtx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 900;
    windGain = audioCtx.createGain();
    windGain.gain.value = 0;
    noise.connect(windFilter).connect(windGain).connect(audioCtx.destination);
    noise.start();
  } catch (err) {
    audioCtx = null; // silent skies are still flyable
  }
}
function updateAudio(state) {
  if (!audioCtx || !engineOsc) return;
  const rpm = 52 + state.throttle * 118 + state.speedKt * 0.12;
  engineOsc.frequency.setTargetAtTime(rpm, audioCtx.currentTime, 0.08);
  engineGain.gain.setTargetAtTime(
    state.crashed ? 0 : 0.015 + state.throttle * 0.05, audioCtx.currentTime, 0.1);
  windGain.gain.setTargetAtTime(
    Math.min(0.06, state.speedKt / 2600), audioCtx.currentTime, 0.15);
}
function chime(freq, dur = 0.16, gain = 0.06) {
  if (!audioCtx) return;
  const osc = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  osc.type = 'sine';
  osc.frequency.value = freq;
  g.gain.setValueAtTime(gain, audioCtx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur);
  osc.connect(g).connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + dur);
}

// ------------------------------------------------------------------ input
const keys = new Set();
let mouseSteer = null; // {x, y} in -1..1 while the pointer is held
window.addEventListener('keydown', (event) => {
  if (event.repeat) return;
  keys.add(event.code);
  handleKeyPress(event.code);
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
    event.preventDefault();
  }
});
window.addEventListener('keyup', (event) => keys.delete(event.code));
canvas.addEventListener('pointerdown', (event) => {
  ensureAudio();
  mouseSteer = { x: 0, y: 0, startX: event.clientX, startY: event.clientY };
  handleClick(event.clientX, event.clientY);
});
window.addEventListener('pointermove', (event) => {
  if (!mouseSteer) return;
  mouseSteer.x = clamp((event.clientX - mouseSteer.startX) / 190, -1, 1);
  mouseSteer.y = clamp((event.clientY - mouseSteer.startY) / 170, -1, 1);
});
window.addEventListener('pointerup', () => { mouseSteer = null; });

// ------------------------------------------------------------------ screens
const screen = {
  mode: 'hangar', // hangar | flying | debrief | paused
  aircraftId: 'sparrow',
  missionId: 'M01',
  weatherId: null, // null = mission weather
  freeFlight: false,
  tab: 'missions',
  flight: null,
  mission: null,
  debrief: null,
  radioTimer: 0,
  radioLine: '',
  chain: 0,
  chainTimer: 0,
  shotMode: 0,
};

function selectedWeather() {
  if (screen.weatherId) return weatherById(screen.weatherId);
  return weatherById(missionById(screen.missionId).weather);
}

function startSortie() {
  ensureAudio();
  const aircraft = aircraftById(screen.aircraftId);
  const mission = screen.freeFlight ? null : missionById(screen.missionId);
  const field = airfieldById(mission ? mission.field : 'KSA');
  const state = newFlightState(aircraft, field, selectedWeather());
  state.threadedRings = new Set();
  state.ringBonusPoints = 0;
  state.missionComplete = false;
  state.liveScore = 0;
  state.nextRingId = nearestRingId(state);
  state.events.push({
    type: 'info',
    text: `${field.tower} ${field.freq}: ${aircraft.name}, runway ${Math.round(field.heading / 10)}${field.heading % 10 ? '' : ''}, cleared for take-off.`,
    at: 0,
  });
  screen.flight = state;
  screen.mission = mission;
  screen.mode = 'flying';
  screen.chain = 0;
  screen.radioTimer = 6;
  career.sorties += 1;
  saveCareer();
}

function nearestRingId(state) {
  let best = null;
  let bestDist = Infinity;
  for (const ring of RINGS) {
    if (state.threadedRings.has(ring.id)) continue;
    const d = Math.hypot(ring.x - state.x, ring.z - state.z, ring.alt - state.alt);
    if (d < bestDist) {
      bestDist = d;
      best = ring.id;
    }
  }
  return best;
}

function endSortie(reason) {
  const state = screen.flight;
  const mission = screen.mission;
  // Mission completion: rings met and a survivable landing at the target.
  if (mission) {
    const landedRight = state.landings.some(
      (l) => l.fieldId === mission.landAt && l.grade !== 'crash');
    state.missionComplete = landedRight && state.ringsThreaded >= mission.rings;
  }
  const score = scoreSortie(state, mission);
  career.points += score.total;
  career.rings += state.ringsThreaded;
  career.landings += state.landings.filter((l) => l.grade !== 'crash').length;
  career.bestScore = Math.max(career.bestScore, score.total);
  for (const landing of state.landings) {
    if (landing.fieldId && !career.fieldsVisited.includes(landing.fieldId)) {
      career.fieldsVisited.push(landing.fieldId);
    }
  }
  if (career.fieldsVisited.length >= 8) awardAchievement('A12', null);
  if (career.rings >= 100) awardAchievement('A13', null);
  if (score.total >= 10000) awardAchievement('A14', null);
  if (state.missionComplete && mission && state.timeSec <= mission.parMin * 60) {
    awardAchievement('A11', null);
  }
  saveCareer();
  screen.debrief = { state, mission, score, reason };
  screen.mode = 'debrief';
}

// ------------------------------------------------------------------ controls
function readControls(dt) {
  const pitchKeys = (keys.has('ArrowDown') || keys.has('KeyS') ? 1 : 0) -
    (keys.has('ArrowUp') || keys.has('KeyW') ? 1 : 0);
  const rollKeys = (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0) -
    (keys.has('ArrowLeft') || keys.has('KeyA') ? 1 : 0);
  const rudder = (keys.has('KeyE') ? 1 : 0) - (keys.has('KeyQ') ? 1 : 0);
  let throttleDelta = 0;
  if (keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('Equal')) throttleDelta += dt * 0.55;
  if (keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('Minus')) throttleDelta -= dt * 0.55;
  return {
    // Pull back (Down/S or drag down) raises the nose, like a real stick.
    pitch: clamp(pitchKeys + (mouseSteer ? mouseSteer.y : 0), -1, 1),
    roll: clamp(rollKeys + (mouseSteer ? mouseSteer.x : 0), -1, 1),
    rudder,
    throttleDelta,
    brake: keys.has('Space'),
  };
}

function handleKeyPress(code) {
  if (screen.mode === 'hangar') {
    if (code === 'Enter') startSortie();
    if (code === 'Tab') {
      screen.tab = screen.tab === 'missions' ? 'routes' : 'missions';
    }
    const num = Number(code.replace('Digit', ''));
    if (num >= 1 && num <= 5 && code.startsWith('Digit')) {
      const ac = AIRCRAFT[num - 1];
      if (career.points >= ac.price || ac.price === 0) screen.aircraftId = ac.id;
    }
    return;
  }
  if (screen.mode === 'debrief') {
    if (code === 'Enter' || code === 'KeyR') startSortie();
    if (code === 'Escape' || code === 'KeyH') screen.mode = 'hangar';
    return;
  }
  if (screen.mode === 'paused') {
    if (code === 'KeyP' || code === 'Escape') screen.mode = 'flying';
    if (code === 'KeyH') screen.mode = 'hangar';
    return;
  }
  // Flying.
  const state = screen.flight;
  if (!state) return;
  if (code === 'KeyP' || code === 'Escape') screen.mode = 'paused';
  if (code === 'KeyG' && state.aircraft.gear === 'retract') {
    state.gearDown = !state.gearDown;
    state.events.push({
      type: 'info', text: state.gearDown ? 'Gear down, three greens.' : 'Gear up.',
      at: state.timeSec,
    });
    chime(state.gearDown ? 660 : 440);
  }
  if (code === 'KeyF') {
    state.flaps = (state.flaps + 1) % 3;
    state.events.push({
      type: 'info', text: `Flaps ${['up', 'take-off', 'landing'][state.flaps]}.`,
      at: state.timeSec,
    });
  }
  if (code === 'KeyB') {
    state.brakes = !state.brakes;
    state.events.push({
      type: 'info', text: state.brakes ? 'Parking brake set.' : 'Parking brake released.',
      at: state.timeSec,
    });
  }
  if (code === 'KeyR' && state.crashed) startSortie();
  if (code === 'KeyH' && state.crashed) screen.mode = 'hangar';
  if (code === 'Enter' && state.onGround && state.airborne && state.speedKt < 3) {
    endSortie('Parked and shut down.');
  }
}

// Click targets registered each frame by the hangar/debrief painters.
let clickTargets = [];
function handleClick(x, y) {
  for (const target of clickTargets) {
    if (x >= target.x && x <= target.x + target.w &&
        y >= target.y && y <= target.y + target.h) {
      target.action();
      return;
    }
  }
}

// ------------------------------------------------------------------ flying update
function updateFlying(dt) {
  const state = screen.flight;
  const controls = readControls(dt);
  const prevAlt = state.alt;
  const prevGround = state.onGround;
  stepFlight(state, controls, dt);
  if (prevGround && !state.onGround) awardAchievement('A01', state);
  if (state.alt > 2500) awardAchievement('A07', state);
  if (state.ringsThreaded >= 10) awardAchievement('A03', state);

  // Ring threading: pass within the hoop radius of the centre.
  if (!state.onGround && !state.crashed) {
    for (const ring of RINGS) {
      if (state.threadedRings.has(ring.id)) continue;
      const d = Math.hypot(ring.x - state.x, ring.z - state.z, ring.alt - state.alt);
      if (d < ring.radius * 0.92) {
        state.threadedRings.add(ring.id);
        state.ringsThreaded += 1;
        screen.chain = screen.chainTimer > 0 ? screen.chain + 1 : 1;
        screen.chainTimer = 26;
        const chainBonus = (screen.chain - 1) * 25;
        state.ringBonusPoints += ring.points - 100 + chainBonus;
        state.events.push({
          type: 'info',
          text: `Ring ${ring.id} threaded (+${ring.points + chainBonus})${screen.chain > 1 ? ` · chain x${screen.chain}` : ''}`,
          at: state.timeSec,
        });
        chime(880 + screen.chain * 60, 0.18, 0.07);
        awardAchievement('A02', state);
        state.nextRingId = nearestRingId(state);
      }
    }
  }
  screen.chainTimer = Math.max(0, screen.chainTimer - dt);
  if (screen.chainTimer === 0) screen.chain = 0;

  // Landing achievements and the finish prompt.
  const lastLanding = state.landings[state.landings.length - 1];
  if (lastLanding && !lastLanding.credited) {
    lastLanding.credited = true;
    if (lastLanding.grade === 'greased') awardAchievement('A04', state);
    if (lastLanding.alongM !== null && lastLanding.fieldId) {
      const field = airfieldById(lastLanding.fieldId);
      if (lastLanding.alongM < field.length / 2) awardAchievement('A05', state);
    }
    if (lastLanding.crosswindKt >= 12 && lastLanding.grade !== 'crash') {
      awardAchievement('A06', state);
    }
    if (lastLanding.fuelLeftL < 8 && lastLanding.grade !== 'crash') {
      awardAchievement('A08', state);
    }
    if (state.weather.id === 'night' && lastLanding.grade !== 'crash') {
      awardAchievement('A09', state);
    }
    if (state.weather.id === 'front' && lastLanding.grade !== 'crash') {
      awardAchievement('A10', state);
    }
    if (lastLanding.grade !== 'crash') {
      state.events.push({
        type: 'info',
        text: 'Brake to a stop and press Enter to finish, or roll on for more rings.',
        at: state.timeSec,
      });
    }
  }

  // Radio chatter by phase.
  screen.radioTimer -= dt;
  if (screen.radioTimer <= 0) {
    screen.radioTimer = 17 + Math.random() * 14;
    const phase = state.onGround
      ? (state.airborne ? 'landed' : 'ground')
      : state.alt - terrainHeight(state.x, state.z) < 320
        ? (state.verticalMs < 0 ? 'approach' : 'climb')
        : 'cruise';
    const lines = RADIO[phase];
    const callsign = TRAFFIC[Math.floor(Math.random() * TRAFFIC.length)];
    screen.radioLine = `${callsign} · ${lines[Math.floor(Math.random() * lines.length)]}`;
  }

  state.liveScore = scoreSortie(state, screen.mission).total;
  updateAudio(state);
  if (state.crashed && state.timeSec > (state.crashAt || Infinity)) {
    // handled below
  }
  if (state.crashed && !state.crashAt) state.crashAt = state.timeSec;
  if (state.crashed && state.timeSec - state.crashAt > 3.2) {
    endSortie(state.crashReason);
  }
  void prevAlt;
}

// ------------------------------------------------------------------ hangar
function rr(x, y, w, h, r = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
function text(str, x, y, size, color, align = 'left', weight = 600) {
  ctx.save();
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
  ctx.restore();
}
function wrap(str, x, y, maxWidth, lineHeight, size, color) {
  const words = str.split(' ');
  let line = '';
  let cy = y;
  for (const word of words) {
    const trial = line ? line + ' ' + word : word;
    ctx.font = `500 ${size}px system-ui, sans-serif`;
    if (ctx.measureText(trial).width > maxWidth && line) {
      text(line, x, cy, size, color);
      line = word;
      cy += lineHeight;
    } else {
      line = trial;
    }
  }
  if (line) text(line, x, cy, size, color);
  return cy;
}

// A living backdrop: the atlas from a slow orbiting chase camera.
function drawHangarBackdrop(timeSec) {
  const demo = screen.backdropState || (() => {
    const state = newFlightState(aircraftById('kestrel'), airfieldById('KLM'),
      weatherById('clear'));
    state.threadedRings = new Set();
    state.nextRingId = 'T052';
    screen.backdropState = state;
    return state;
  })();
  const a = timeSec * 0.016;
  demo.x = 11800 + Math.cos(a) * 5200;
  demo.z = 11200 + Math.sin(a) * 5200;
  demo.alt = 1150 + Math.sin(timeSec * 0.11) * 160;
  demo.heading = ((Math.atan2(-Math.sin(a), Math.cos(a)) * 180 / Math.PI) + 360) % 360;
  demo.speedKt = 132;
  demo.throttle = 0.72;
  demo.roll = 13;
  demo.pitch = 2;
  demo.onGround = false;
  demo.gearDown = false;
  demo.propAngle = timeSec * 34;
  demo.events = [];
  drawScene(ctx, demo, viewW, viewH, timeSec);
  ctx.fillStyle = 'rgba(6,16,28,0.44)';
  ctx.fillRect(0, 0, viewW, viewH);
}

function drawHangar(timeSec) {
  clickTargets = [];
  drawHangarBackdrop(timeSec);
  const cx = viewW / 2;
  text('SKY ATLAS', cx, 74, 54, '#ffffff', 'center', 900);
  text(WORLD.tagline + ' · 6 Weathers · 10 Missions', cx, 104, 17, '#ffcf4d', 'center', 700);
  text('Take off, thread the rings, mind the fuel, land it like you mean it.',
    cx, 130, 15, 'rgba(230,242,255,0.9)', 'center', 500);
  text(`Career ${career.points.toLocaleString()} pts · ${career.sorties} sorties · ` +
    `${career.rings} rings · ${career.achievements.length}/${ACHIEVEMENTS.length} achievements`,
    cx, 154, 13, 'rgba(190,215,240,0.85)', 'center', 600);

  const panelW = Math.min(1180, viewW - 48);
  const panelX = cx - panelW / 2;
  const panelY = 176;
  const panelH = viewH - panelY - 96;
  ctx.fillStyle = 'rgba(8,20,34,0.78)';
  ctx.strokeStyle = 'rgba(140,190,235,0.35)';
  rr(panelX, panelY, panelW, panelH, 16);
  ctx.fill();
  ctx.stroke();

  // Aircraft cards across the top of the panel.
  const cardW = (panelW - 40 - 4 * 10) / 5;
  AIRCRAFT.forEach((ac, i) => {
    const x = panelX + 20 + i * (cardW + 10);
    const y = panelY + 18;
    const selected = screen.aircraftId === ac.id;
    const locked = career.points < ac.price;
    ctx.fillStyle = selected ? 'rgba(255,207,77,0.16)' : 'rgba(255,255,255,0.05)';
    ctx.strokeStyle = selected ? '#ffcf4d' : 'rgba(140,190,235,0.25)';
    ctx.lineWidth = selected ? 2 : 1;
    rr(x, y, cardW, 118, 10);
    ctx.fill();
    ctx.stroke();
    // Mini aeroplane glyph in the aircraft's colours.
    ctx.save();
    ctx.translate(x + cardW / 2, y + 34);
    ctx.fillStyle = ac.color;
    ctx.beginPath();
    ctx.moveTo(-cardW * 0.36, 6);
    ctx.lineTo(-8, -2); ctx.lineTo(8, -2); ctx.lineTo(cardW * 0.36, 6);
    ctx.lineTo(8, 9); ctx.lineTo(-8, 9);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = ac.trim;
    ctx.beginPath();
    ctx.ellipse(0, 0, 9, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    text(ac.name, x + cardW / 2, y + 68, 13.5, locked ? 'rgba(200,215,230,0.55)' : '#ffffff', 'center', 800);
    text(`${ac.role} · stall ${ac.stallKt} · cruise ${ac.cruiseKt} kt`,
      x + cardW / 2, y + 86, 10.5, 'rgba(190,215,240,0.8)', 'center', 600);
    text(locked ? `Unlock at ${ac.price.toLocaleString()} pts` : `key ${i + 1} · ${ac.fuelL} L fuel`,
      x + cardW / 2, y + 104, 10.5, locked ? '#ff9d5c' : '#3ddc74', 'center', 700);
    clickTargets.push({
      x, y, w: cardW, h: 118,
      action: () => { if (!locked) screen.aircraftId = ac.id; },
    });
  });

  // Tabs: missions or the route board.
  const tabY = panelY + 150;
  for (const [id, labelText] of [['missions', 'MISSIONS'], ['routes', '12 ROUTES'], ['fields', '8 AIRFIELDS']]) {
    const x = panelX + 20 + ['missions', 'routes', 'fields'].indexOf(id) * 132;
    const active = screen.tab === id;
    ctx.fillStyle = active ? '#ffcf4d' : 'rgba(255,255,255,0.08)';
    rr(x, tabY, 122, 30, 8);
    ctx.fill();
    text(labelText, x + 61, tabY + 20, 12.5, active ? '#1d2a38' : '#eaf4ff', 'center', 800);
    clickTargets.push({ x, y: tabY, w: 122, h: 30, action: () => { screen.tab = id; } });
  }
  // Weather picker on the right of the tab row.
  text('WEATHER', panelX + panelW - 20, tabY + 20, 11, 'rgba(190,215,240,0.8)', 'right', 700);
  WEATHERS.forEach((w, i) => {
    const x = panelX + panelW - 20 - (WEATHERS.length - i) * 104;
    const active = selectedWeather().id === w.id;
    ctx.fillStyle = active ? 'rgba(61,220,116,0.25)' : 'rgba(255,255,255,0.06)';
    ctx.strokeStyle = active ? '#3ddc74' : 'rgba(140,190,235,0.25)';
    rr(x, tabY + 34, 96, 26, 7);
    ctx.fill();
    ctx.stroke();
    text(w.name, x + 48, tabY + 51, 10.5, '#eaf4ff', 'center', 700);
    clickTargets.push({
      x, y: tabY + 34, w: 96, h: 26,
      action: () => { screen.weatherId = w.id; },
    });
  });

  const listY = tabY + 76;
  const listH = panelY + panelH - listY - 16;
  if (screen.tab === 'missions') drawMissionList(panelX + 20, listY, panelW - 40, listH);
  else if (screen.tab === 'routes') drawRouteBoard(panelX + 20, listY, panelW - 40, listH);
  else drawFieldBoard(panelX + 20, listY, panelW - 40, listH);

  // Fly button and controls line.
  const flyW = 300;
  const flyX = cx - flyW / 2;
  const flyY = viewH - 82;
  ctx.fillStyle = '#ffcf4d';
  rr(flyX, flyY, flyW, 48, 12);
  ctx.fill();
  text(screen.freeFlight ? 'FREE FLIGHT — TAKE OFF' : 'FLY THE MISSION  (Enter)',
    cx, flyY + 31, 17, '#1d2a38', 'center', 900);
  clickTargets.push({ x: flyX, y: flyY, w: flyW, h: 48, action: startSortie });
  const freeX = flyX + flyW + 16;
  ctx.fillStyle = screen.freeFlight ? 'rgba(61,220,116,0.3)' : 'rgba(255,255,255,0.10)';
  rr(freeX, flyY, 150, 48, 12);
  ctx.fill();
  text('Free flight', freeX + 75, flyY + 30, 14, '#eaf4ff', 'center', 800);
  clickTargets.push({
    x: freeX, y: flyY, w: 150, h: 48,
    action: () => { screen.freeFlight = !screen.freeFlight; },
  });
  text('W/S or ↑/↓ pitch (pull back to climb) · A/D roll · Q/E rudder · Shift/Ctrl throttle · ' +
    'F flaps · G gear · B brake · Space wheel brakes · drag mouse to steer · P pause',
    cx, viewH - 14, 12.5, 'rgba(220,236,250,0.85)', 'center', 600);
}

function drawMissionList(x, y, w, h) {
  const colW = (w - 12) / 2;
  const rowH = Math.min(64, h / 5 - 6);
  MISSIONS.forEach((mission, i) => {
    const mx = x + (i % 2) * (colW + 12);
    const my = y + Math.floor(i / 2) * (rowH + 6);
    const selected = screen.missionId === mission.id && !screen.freeFlight;
    ctx.fillStyle = selected ? 'rgba(255,207,77,0.15)' : 'rgba(255,255,255,0.045)';
    ctx.strokeStyle = selected ? '#ffcf4d' : 'rgba(140,190,235,0.18)';
    rr(mx, my, colW, rowH, 9);
    ctx.fill();
    ctx.stroke();
    text(`${mission.id} · ${mission.name}`, mx + 14, my + 22, 14, '#ffffff', 'left', 800);
    text(`${mission.rings} rings · ${mission.field} → ${mission.landAt} · par ${mission.parMin} min · ${mission.reward} pts · ${weatherById(mission.weather).name}`,
      mx + colW - 14, my + 22, 11, '#ffcf4d', 'right', 700);
    wrap(mission.brief, mx + 14, my + 42, colW - 28, 15, 11.5, 'rgba(205,226,245,0.88)');
    clickTargets.push({
      x: mx, y: my, w: colW, h: rowH,
      action: () => {
        screen.missionId = mission.id;
        screen.freeFlight = false;
        screen.weatherId = null;
      },
    });
  });
}

function drawRouteBoard(x, y, w, h) {
  const colW = (w - 24) / 3;
  const rowH = Math.min(74, h / 4 - 8);
  ROUTES.forEach((route, i) => {
    const rx = x + (i % 3) * (colW + 12);
    const ry = y + Math.floor(i / 3) * (rowH + 8);
    ctx.fillStyle = 'rgba(255,255,255,0.045)';
    ctx.strokeStyle = 'rgba(140,190,235,0.18)';
    rr(rx, ry, colW, rowH, 9);
    ctx.fill();
    ctx.stroke();
    text(`${route.id} · ${route.name}`, rx + 12, ry + 22, 13, '#ffffff', 'left', 800);
    text(route.legs.join(' → '), rx + 12, ry + 42, 12, '#9fd0ff', 'left', 700);
    text(`par ${route.parMin} min · bonus ${route.bonus.toLocaleString()} · ${'★'.repeat(route.difficulty)}${'☆'.repeat(5 - route.difficulty)}`,
      rx + 12, ry + 60, 11, 'rgba(205,226,245,0.85)', 'left', 600);
  });
  text('Fly a route leg by leg in free flight: land at each field in order, inside par, for the bonus.',
    x, y + h - 4, 12, 'rgba(190,215,240,0.8)', 'left', 600);
}

function drawFieldBoard(x, y, w, h) {
  const colW = (w - 12) / 2;
  const rowH = Math.min(70, h / 4 - 8);
  AIRFIELDS.forEach((field, i) => {
    const fx = x + (i % 2) * (colW + 12);
    const fy = y + Math.floor(i / 2) * (rowH + 8);
    const visited = career.fieldsVisited.includes(field.id);
    ctx.fillStyle = 'rgba(255,255,255,0.045)';
    ctx.strokeStyle = visited ? 'rgba(61,220,116,0.5)' : 'rgba(140,190,235,0.18)';
    rr(fx, fy, colW, rowH, 9);
    ctx.fill();
    ctx.stroke();
    text(`${field.id} · ${field.name}${visited ? '  ✓' : ''}`, fx + 14, fy + 24, 14, '#ffffff', 'left', 800);
    text(`${field.region} · runway ${String(Math.round(field.heading / 10)).padStart(2, '0')} · ${field.length} m ${field.surface} · elev ${field.elev} m`,
      fx + 14, fy + 44, 11.5, 'rgba(205,226,245,0.88)', 'left', 600);
    text(`${field.tower} ${field.freq} · fuel ${field.fuel ? 'yes' : 'no'} · lights ${field.lights ? 'yes' : 'no'} · 15 rings`,
      fx + 14, fy + 60, 11, 'rgba(160,190,220,0.8)', 'left', 600);
  });
}

// ------------------------------------------------------------------ debrief
function drawDebrief() {
  clickTargets = [];
  const { state, mission, score, reason } = screen.debrief;
  drawScene(ctx, state, viewW, viewH, state.timeSec);
  ctx.fillStyle = 'rgba(6,16,28,0.58)';
  ctx.fillRect(0, 0, viewW, viewH);
  const w = Math.min(680, viewW - 60);
  const x = viewW / 2 - w / 2;
  const y = Math.max(40, viewH / 2 - 300);
  const h = Math.min(600, viewH - y - 40);
  ctx.fillStyle = 'rgba(8,20,34,0.9)';
  ctx.strokeStyle = state.crashed ? 'rgba(255,93,93,0.6)' : 'rgba(255,207,77,0.55)';
  ctx.lineWidth = 1.6;
  rr(x, y, w, h, 16);
  ctx.fill();
  ctx.stroke();
  const title = state.crashed ? 'SORTIE LOST'
    : mission && state.missionComplete ? 'MISSION COMPLETE'
    : mission ? 'MISSION INCOMPLETE' : 'SORTIE COMPLETE';
  text(title, viewW / 2, y + 52, 34,
    state.crashed ? '#ff8a8a' : '#ffcf4d', 'center', 900);
  text(reason || '', viewW / 2, y + 80, 14, 'rgba(220,236,250,0.9)', 'center', 600);
  if (mission) {
    text(`${mission.id} ${mission.name}: rings ${state.ringsThreaded}/${mission.rings}, ` +
      `land at ${mission.landAt} — ${state.missionComplete ? 'done' : 'not yet'}`,
      viewW / 2, y + 106, 13.5, '#9fd0ff', 'center', 700);
  }
  const rows = [
    ['Ring targets', `${state.ringsThreaded} threaded`, score.ringPoints],
    ['Landings', state.landings.map((l) => `${l.fieldName} (${l.grade})`).join(', ') || 'none', score.landingPoints],
    ['Mission reward', mission ? mission.name : 'free flight', score.missionPoints],
    ['Time bonus', `flown ${formatClock(state.timeSec)}`, score.timeBonus],
    ['Fuel remaining', `${Math.round(state.fuelL)} L`, score.fuelBonus],
    ['Damage', `${Math.round(state.damage)}%`, -score.damagePenalty],
  ];
  let ry = y + 146;
  for (const [name, detail, points] of rows) {
    text(name, x + 36, ry, 15, '#ffffff', 'left', 700);
    text(detail, x + 210, ry, 12.5, 'rgba(190,215,240,0.85)', 'left', 600);
    text(`${points >= 0 ? '+' : ''}${points.toLocaleString()}`,
      x + w - 36, ry, 15, points >= 0 ? '#3ddc74' : '#ff8a8a', 'right', 800);
    ry += 32;
  }
  ctx.strokeStyle = 'rgba(140,190,235,0.35)';
  ctx.beginPath();
  ctx.moveTo(x + 36, ry - 14);
  ctx.lineTo(x + w - 36, ry - 14);
  ctx.stroke();
  text('SORTIE SCORE', x + 36, ry + 22, 17, '#ffffff', 'left', 900);
  text(score.total.toLocaleString(), x + w - 36, ry + 24, 26, '#ffcf4d', 'right', 900);
  text(`Career ${career.points.toLocaleString()} pts · best ${career.bestScore.toLocaleString()} · ` +
    `distance ${(state.distanceM / 1000).toFixed(1)} km · max alt ${Math.round(state.maxAltM)} m`,
    viewW / 2, ry + 56, 13, 'rgba(190,215,240,0.9)', 'center', 600);
  const lastLanding = state.landings[state.landings.length - 1];
  if (lastLanding && lastLanding.grade !== 'crash') {
    text(`Last landing: sink ${lastLanding.sinkMs.toFixed(1)} m/s at ${Math.round(lastLanding.speedKt)} kt, ` +
      `${Math.abs(Math.round(lastLanding.acrossM || 0))} m ${((lastLanding.acrossM || 0) >= 0) ? 'right' : 'left'} of centreline`,
      viewW / 2, ry + 80, 12.5, 'rgba(190,215,240,0.8)', 'center', 600);
  }
  const btnY = y + h - 72;
  ctx.fillStyle = '#ffcf4d';
  rr(viewW / 2 - 250, btnY, 240, 46, 11);
  ctx.fill();
  text('FLY AGAIN  (R)', viewW / 2 - 130, btnY + 30, 15, '#1d2a38', 'center', 900);
  clickTargets.push({ x: viewW / 2 - 250, y: btnY, w: 240, h: 46, action: startSortie });
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  rr(viewW / 2 + 10, btnY, 240, 46, 11);
  ctx.fill();
  text('BACK TO HANGAR  (H)', viewW / 2 + 130, btnY + 30, 15, '#eaf4ff', 'center', 800);
  clickTargets.push({
    x: viewW / 2 + 10, y: btnY, w: 240, h: 46,
    action: () => { screen.mode = 'hangar'; },
  });
}

function drawPaused() {
  drawScene(ctx, screen.flight, viewW, viewH, screen.flight.timeSec);
  drawHud(ctx, screen.flight, screen.mission, viewW, viewH,
    screen.flight.timeSec, trafficPositions(screen.flight.timeSec));
  ctx.fillStyle = 'rgba(6,16,28,0.55)';
  ctx.fillRect(0, 0, viewW, viewH);
  text('PAUSED', viewW / 2, viewH / 2 - 30, 44, '#ffffff', 'center', 900);
  text('P resume · H hangar (sortie abandoned)', viewW / 2, viewH / 2 + 8, 15,
    'rgba(220,236,250,0.9)', 'center', 600);
  text('W/S pitch · A/D roll · Q/E rudder · Shift/Ctrl throttle · F flaps · G gear · B brake',
    viewW / 2, viewH / 2 + 38, 13.5, 'rgba(190,215,240,0.85)', 'center', 600);
}

// ------------------------------------------------------------------ shot staging
// ?shot=1..4 stages deterministic scenes so the entry screenshots are real
// renders of this code: hangar, ring chase, final approach, night arrival.
function stageShot(n) {
  screen.shotMode = n;
  if (n === 1) {
    screen.mode = 'hangar';
    return;
  }
  const setups = {
    2: { aircraft: 'kestrel', weather: 'clear', mission: 'M02',
         x: 11740, z: 9300, alt: 560, heading: 4, speed: 128, throttle: 0.78,
         roll: -11, pitch: 3, gear: false, rings: 4 },
    3: { aircraft: 'sparrow', weather: 'breeze', mission: 'M01',
         x: 2050, z: 3600, alt: 235, heading: 90, speed: 74, throttle: 0.34,
         roll: 2, pitch: -3, gear: true, rings: 3, flaps: 2 },
    4: { aircraft: 'albatross', weather: 'night', mission: 'M09',
         x: 11800, z: 8300, alt: 640, heading: 0, speed: 118, throttle: 0.52,
         roll: 6, pitch: 1, gear: true, rings: 6, flaps: 1 },
  };
  const setup = setups[n] || setups[2];
  screen.aircraftId = setup.aircraft;
  screen.missionId = setup.mission;
  screen.weatherId = setup.weather;
  screen.freeFlight = false;
  const mission = missionById(setup.mission);
  const state = newFlightState(aircraftById(setup.aircraft),
    airfieldById(mission.field), weatherById(setup.weather));
  state.x = setup.x;
  state.z = setup.z;
  state.alt = setup.alt;
  state.heading = setup.heading;
  state.speedKt = setup.speed;
  state.throttle = setup.throttle;
  state.roll = setup.roll;
  state.pitch = setup.pitch;
  state.gearDown = setup.gear;
  state.flaps = setup.flaps || 0;
  state.onGround = false;
  state.airborne = true;
  state.brakes = false;
  state.timeSec = 214;
  state.threadedRings = new Set(RINGS.slice(0, setup.rings).map((r) => r.id));
  state.ringsThreaded = setup.rings;
  state.ringBonusPoints = setup.rings * 40;
  state.liveScore = 1240;
  state.nextRingId = nearestRingId(state);
  state.events = [{
    type: 'info',
    text: n === 3 ? 'Saltmarsh Tower: cleared to land, wind 225 at 12.'
      : n === 4 ? 'Lumen Approach: number one, runway lights full bright.'
      : 'Ring threaded (+140) · chain x3',
    at: state.timeSec - 0.6,
  }];
  screen.flight = state;
  screen.mission = mission;
  screen.mode = 'flying';
  screen.radioLine = 'Atlas 204 · Lumen in sight, requesting the visual.';
}

// ------------------------------------------------------------------ main loop
let lastFrame = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  const timeSec = now / 1000;
  if (screen.mode === 'hangar') {
    drawHangar(timeSec);
  } else if (screen.mode === 'flying') {
    if (!screen.shotMode) updateFlying(dt);
    const state = screen.flight;
    drawScene(ctx, state, viewW, viewH, screen.shotMode ? 120 + timeSec * 0.15 : state.timeSec);
    drawHud(ctx, state, screen.mission, viewW, viewH,
      screen.shotMode ? 120 : state.timeSec, trafficPositions(state.timeSec));
    if (screen.radioLine) {
      text(screen.radioLine, viewW / 2, viewH - 22, 12.5,
        'rgba(190,230,255,0.85)', 'center', 600);
    }
    if (state.onGround && !state.airborne) {
      text('Release brakes (B), throttle up (Shift), rotate at ' +
        `${Math.round(state.aircraft.stallKt * 1.15)} kt (pull back: S / ↓)`,
        viewW / 2, viewH * 0.24, 16, '#ffffff', 'center', 800);
    }
  } else if (screen.mode === 'paused') {
    drawPaused();
  } else if (screen.mode === 'debrief') {
    drawDebrief();
  }
  requestAnimationFrame(frame);
}

const shotParam = new URLSearchParams(window.location.search).get('shot');
if (shotParam) stageShot(Number(shotParam) || 1);
requestAnimationFrame(frame);
