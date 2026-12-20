// SKY ATLAS — flight model.
// A readable arcade-physics hybrid: lift from speed and angle of attack,
// thrust from throttle, drag from configuration, stall that drops the nose,
// ground effect, crosswind, gusts and a landing judgement with grades.

import { WORLD } from './data.js';
import { terrainHeight, runwayRelative, headingDifference } from './world.js';

export const KT = 0.514444; // knots to metres per second

export function newFlightState(aircraft, field, weather) {
  const rad = field.heading * Math.PI / 180;
  return {
    aircraft,
    weather,
    // Position: start on the threshold, lined up, brakes on.
    x: field.x - Math.sin(rad) * (field.length / 2 - 90),
    z: field.z - Math.cos(rad) * (field.length / 2 - 90),
    alt: field.elev + 1.6,
    heading: field.heading,
    pitch: 0,          // degrees, nose up positive
    roll: 0,           // degrees, right bank positive
    speedKt: 0,
    verticalMs: 0,
    throttle: 0,       // 0..1
    flaps: 0,          // 0, 1, 2 stages
    gearDown: true,
    brakes: true,
    onGround: true,
    airborne: false,   // has left the ground at least once this sortie
    fuelL: aircraft.fuelL,
    damage: 0,         // 0..100
    stalled: false,
    timeSec: 0,
    distanceM: 0,
    maxAltM: field.elev,
    ringsThreaded: 0,
    ringBonusPoints: 0,
    threadedRings: new Set(),
    nextRingId: null,
    missionComplete: false,
    liveScore: 0,
    crashAt: 0,
    landings: [],
    events: [],        // {type, text, at} for HUD toasts and scoring
    crashed: false,
    crashReason: '',
    finished: false,
    gustPhase: Math.random() * 100,
    propAngle: 0,
  };
}

function pushEvent(state, type, text) {
  state.events.push({ type, text, at: state.timeSec });
  if (state.events.length > 40) state.events.shift();
}

// Wind vector in metres per second, blowing FROM weather.windFrom.
export function windVector(weather, timeSec, turbulenceSeed) {
  const gust = weather.gustKt * Math.max(0, Math.sin(timeSec * 0.7 + turbulenceSeed)) *
    (0.5 + 0.5 * Math.sin(timeSec * 0.23 + turbulenceSeed * 2));
  const speedKt = weather.windKt + gust;
  const fromRad = weather.windFrom * Math.PI / 180;
  return {
    x: -Math.sin(fromRad) * speedKt * KT,
    z: -Math.cos(fromRad) * speedKt * KT,
    speedKt,
  };
}

export function crosswindKt(weather, runwayHeading) {
  const diff = headingDifference(weather.windFrom, runwayHeading) * Math.PI / 180;
  return Math.abs(Math.sin(diff)) * weather.windKt;
}

// One physics step. controls: {pitch -1..1, roll -1..1, rudder -1..1,
// throttleDelta, brake bool}. dt in seconds, already clamped by caller.
export function stepFlight(state, controls, dt) {
  if (state.crashed || state.finished) return state;
  const ac = state.aircraft;
  const weather = state.weather;
  state.timeSec += dt;
  state.propAngle += dt * (4 + state.throttle * 46);

  // ---- throttle and fuel -------------------------------------------------
  state.throttle = clamp(state.throttle + controls.throttleDelta, 0, 1);
  const burn = ac.burnLpm / 60 * (0.12 + state.throttle * 0.95) * dt;
  state.fuelL = Math.max(0, state.fuelL - burn);
  const engineOn = state.fuelL > 0.01;
  if (!engineOn && state.throttle > 0) {
    state.throttle = 0;
    pushEvent(state, 'warn', 'Fuel exhausted — engine silent. Glide to a field.');
  }

  // ---- attitude ----------------------------------------------------------
  const speedMs = state.speedKt * KT;
  const authority = clamp(speedMs / 26, 0.12, 1) * ac.agility;
  if (!state.onGround) {
    state.roll += controls.roll * 95 * authority * dt;
    state.roll -= state.roll * 0.55 * dt; // spiral stability
    state.roll = clamp(state.roll, -72, 72);
    state.pitch += controls.pitch * 25 * authority * dt;
    state.pitch -= state.pitch * 0.9 * dt; // pitch stability toward trim
    // Beyond ~14 degrees the wing drags hard: energy bleeds, stall nears.
    if (state.pitch > 14) state.speedKt -= (state.pitch - 14) * 0.55 * dt;
    state.pitch = clamp(state.pitch, -38, 34);
  } else {
    state.roll *= Math.max(0, 1 - 6 * dt);
    const rotateSpeed = ac.stallKt * 1.12;
    if (state.speedKt > rotateSpeed && controls.pitch > 0.25) {
      state.pitch = Math.min(11, state.pitch + 26 * dt);
    } else {
      state.pitch = Math.max(0, state.pitch - 30 * dt);
    }
  }

  // ---- heading -----------------------------------------------------------
  const turnRate = state.onGround
    ? controls.rudder * clamp(state.speedKt / 6, 0, 4.2)
    : (Math.tan(state.roll * Math.PI / 180) * WORLD.gravity / Math.max(speedMs, 18)) *
      180 / Math.PI + controls.rudder * 3.2 * authority;
  state.heading = (state.heading + turnRate * dt + 360) % 360;

  // ---- energy: thrust, drag, gravity along the flight path ---------------
  const flapDrag = state.flaps * 0.16;
  const gearDrag = state.gearDown && ac.gear === 'retract' ? 0.09 : 0.03;
  const induced = Math.abs(state.roll) / 90 * 0.22 + Math.max(0, state.pitch) / 90;
  const dragCoef = 0.028 + flapDrag * 0.05 + gearDrag * 0.04 + induced * 0.03;
  const thrustAccel = engineOn ? state.throttle * ac.climbMs * 1.55 : 0;
  const dragAccel = dragCoef * speedMs * speedMs * 0.011;
  const gravityAccel = -Math.sin(state.pitch * Math.PI / 180) * WORLD.gravity * 0.82;
  let accel = thrustAccel - dragAccel + gravityAccel;
  if (state.onGround) {
    const rolling = state.brakes || controls.brake ? 3.4 : 0.55;
    accel -= rolling * Math.sign(state.speedKt || 1);
    if (state.speedKt < 2 && state.throttle < 0.25) accel = Math.min(accel, 0);
  }
  state.speedKt = clamp(state.speedKt + accel / KT * dt, 0, ac.maxKt * 1.18);

  // ---- lift, stall, vertical speed ---------------------------------------
  const stallSpeed = ac.stallKt * (1 - state.flaps * 0.09) *
    (1 + Math.abs(state.roll) / 140);
  const liftRatio = state.onGround ? 0 : (state.speedKt / Math.max(stallSpeed, 1)) ** 2;
  const wasStalled = state.stalled;
  state.stalled = !state.onGround && state.speedKt < stallSpeed * 0.98;
  if (state.stalled && !wasStalled) {
    pushEvent(state, 'warn', 'Stall — nose down, add power, wings level.');
  }
  if (!state.onGround) {
    const climbFromPitch = Math.sin(state.pitch * Math.PI / 180) * speedMs;
    const sinkFromLift = (1 - Math.min(liftRatio, 1.25)) * 9.5;
    const powerClimb = engineOn ? state.throttle * ac.climbMs * 0.34 : 0;
    // Ground effect: extra float inside one wingspan of the surface.
    const ground = terrainHeight(state.x, state.z);
    const agl = state.alt - ground;
    const groundEffect = agl < 14 && state.verticalMs < 0 ? (1 - agl / 14) * 0.9 : 0;
    let targetVertical = climbFromPitch - sinkFromLift + powerClimb + groundEffect;
    if (state.stalled) {
      targetVertical = Math.min(targetVertical, -6.5);
      state.pitch = Math.max(-24, state.pitch - 30 * dt); // nose drops
      state.roll += Math.sin(state.timeSec * 3.1) * 14 * dt; // wing rock
    }
    state.verticalMs += (targetVertical - state.verticalMs) * Math.min(1, dt * 2.6);
  } else {
    state.verticalMs = 0;
  }

  // ---- integrate position --------------------------------------------------
  const headingRad = state.heading * Math.PI / 180;
  const wind = windVector(weather, state.timeSec, state.gustPhase);
  const groundSpeedX = Math.sin(headingRad) * speedMs + (state.onGround ? 0 : wind.x);
  const groundSpeedZ = Math.cos(headingRad) * speedMs + (state.onGround ? 0 : wind.z);
  state.x += groundSpeedX * dt;
  state.z += groundSpeedZ * dt;
  state.distanceM += Math.hypot(groundSpeedX, groundSpeedZ) * dt;
  if (!state.onGround) state.alt += state.verticalMs * dt;
  state.maxAltM = Math.max(state.maxAltM, state.alt);

  // Turbulence nudges attitude, worst in the front and near the ridge.
  if (!state.onGround && weather.turbulence > 0.12) {
    const bump = weather.turbulence * Math.sin(state.timeSec * 5.3 + state.gustPhase * 7);
    state.roll += bump * 9 * dt;
    state.pitch += weather.turbulence * Math.cos(state.timeSec * 4.1) * 5 * dt;
  }

  // ---- ground contact ------------------------------------------------------
  const ground = terrainHeight(state.x, state.z);
  const gearHeight = 1.6;
  if (state.onGround) {
    state.alt = ground + gearHeight;
    // Liftoff: enough speed and a nose-up attitude, or a bump at speed.
    if (state.speedKt > ac.stallKt * 1.14 && state.pitch > 4) {
      state.onGround = false;
      state.airborne = true;
      state.verticalMs = 1.2;
      pushEvent(state, 'info', 'Airborne. Gear, flaps, climb — in that order.');
    }
  } else if (state.alt <= ground + gearHeight) {
    touchDown(state, ground);
  }

  // Ceiling and world edge are soft walls, not cliffs.
  if (state.alt > WORLD.ceilingMeters) {
    state.alt = WORLD.ceilingMeters;
    state.verticalMs = Math.min(state.verticalMs, 0);
  }
  state.x = clamp(state.x, 240, WORLD.sizeMeters - 240);
  state.z = clamp(state.z, 240, WORLD.sizeMeters - 240);
  return state;
}

function touchDown(state, ground) {
  const ac = state.aircraft;
  const sink = -state.verticalMs;
  const onWater = ground < 1.5;
  // Find the runway under us, if any.
  let runway = null;
  let rel = null;
  for (const field of runwayCandidates(state)) {
    const r = runwayRelative(field, state.x, state.z);
    if (r.along > -160 && r.along < field.length + 160 &&
        Math.abs(r.across) < field.width / 2 + 14) {
      runway = field;
      rel = r;
      break;
    }
  }
  const headingError = runway
    ? Math.min(Math.abs(headingDifference(state.heading, runway.heading)),
               Math.abs(headingDifference(state.heading, runway.heading + 180)))
    : 90;

  let verdict;
  let grade;
  if (onWater) {
    verdict = 'Ditched in the water. The atlas keeps the aeroplane.';
    grade = 'crash';
  } else if (!state.gearDown && ac.gear === 'retract') {
    verdict = 'Belly landing — gear was up. Sparks, pride, paperwork.';
    grade = 'crash';
  } else if (sink > 5.2) {
    verdict = `Hard arrival at ${sink.toFixed(1)} m/s sink. The gear folds.`;
    grade = 'crash';
  } else if (Math.abs(state.roll) > 26) {
    verdict = 'Wingtip strike on touchdown. The cartwheel is brief.';
    grade = 'crash';
  } else if (!runway && state.speedKt > ac.stallKt * 1.5) {
    verdict = 'Off-field at speed. The terrain wins this argument.';
    grade = 'crash';
  } else if (!runway) {
    verdict = 'Off-field landing. Walk away, fly another day.';
    grade = 'rough';
  } else if (headingError > 32) {
    verdict = 'Across the runway, not along it. The fence objects.';
    grade = 'rough';
  } else if (sink <= 0.6 && headingError <= 8 && Math.abs(rel.across) < runway.width / 4) {
    verdict = 'Greased it. The passengers applaud; there are no passengers.';
    grade = 'greased';
  } else if (sink <= 1.6 && headingError <= 16) {
    verdict = 'Firm but fair. A landing to log with pride.';
    grade = 'good';
  } else {
    verdict = 'Down in one piece. The debrief will have notes.';
    grade = 'firm';
  }

  const landing = {
    fieldId: runway ? runway.id : null,
    fieldName: runway ? runway.name : 'off-field',
    sinkMs: sink,
    speedKt: state.speedKt,
    acrossM: rel ? rel.across : null,
    alongM: rel ? rel.along : null,
    headingError,
    crosswindKt: runway ? crosswindKt(state.weather, runway.heading) : 0,
    grade,
    verdict,
    at: state.timeSec,
    fuelLeftL: state.fuelL,
  };
  state.landings.push(landing);
  pushEvent(state, grade === 'crash' ? 'crash' : 'landed', verdict);

  if (grade === 'crash') {
    state.crashed = true;
    state.crashReason = verdict;
    state.damage = 100;
    state.speedKt = 0;
    state.onGround = true;
    state.alt = ground + 1.2;
    return;
  }
  if (grade === 'rough' || grade === 'firm') {
    state.damage = Math.min(100, state.damage + (grade === 'rough' ? 34 : 12));
  }
  state.onGround = true;
  state.alt = ground + 1.6;
  state.verticalMs = 0;
  state.pitch = 0;
  // Touch-and-go is allowed: roll on, or brake to a stop to finish.
}

// Imported lazily through a helper so flight.js stays testable in Node.
import { AIRFIELDS } from './data.js';
function runwayCandidates() {
  return AIRFIELDS;
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// Score a finished sortie. Rings dominate, landings grade the pilot,
// time and fuel reward discipline, damage taxes everything.
export function scoreSortie(state, mission) {
  const ringPoints = state.ringsThreaded * 100 + state.ringBonusPoints;
  const landingPoints = state.landings.reduce((sum, l) => sum + ({
    greased: 600, good: 420, firm: 240, rough: 90, crash: 0,
  }[l.grade] || 0), 0);
  const missionPoints = mission && state.missionComplete ? mission.reward : 0;
  const timeBonus = mission && state.missionComplete
    ? Math.max(0, Math.round((mission.parMin * 60 - state.timeSec) * 2))
    : 0;
  const fuelBonus = state.crashed ? 0 : Math.round(state.fuelL * 1.5);
  const damagePenalty = Math.round(state.damage * 6);
  const total = Math.max(0,
    ringPoints + landingPoints + missionPoints + timeBonus + fuelBonus - damagePenalty);
  return {
    ringPoints, landingPoints, missionPoints, timeBonus, fuelBonus,
    damagePenalty, total,
  };
}
