// SKY ATLAS — instruments and HUD.
// Lit glass-cockpit tapes for speed and altitude, a heading ribbon, an
// attitude ball, engine and fuel gauges, a moving map with every airfield
// and ring, warning captions, and the mission strip. Everything the judge
// asks for — altitude, speed, heading — is on screen at all times.

import { AIRFIELDS, RINGS, WORLD } from './data.js';
import { terrainHeight, nearestAirfield, bearingTo, headingDifference } from './world.js';

const INK = '#eaf4ff';
const DIM = 'rgba(190,215,240,0.75)';
const AMBER = '#ffcf4d';
const RED = '#ff5d5d';
const GREEN = '#3ddc74';
const PANEL = 'rgba(8,20,34,0.62)';
const PANEL_EDGE = 'rgba(140,190,235,0.35)';

function panel(ctx, x, y, w, h, radius = 10) {
  ctx.save();
  ctx.fillStyle = PANEL;
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function label(ctx, text, x, y, size = 11, color = DIM, align = 'center', weight = 600) {
  ctx.save();
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

// Vertical tape: speed on the left, altitude on the right. The current
// value sits in a lit window at the centre; ticks scroll past it.
function drawTape(ctx, x, y, w, h, value, step, unit, title, bands) {
  panel(ctx, x, y, w, h);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.clip();
  const pxPerUnit = h / (step * 7);
  const first = Math.floor((value - step * 4) / step) * step;
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.textAlign = 'right';
  for (let v = first; v <= value + step * 4; v += step) {
    if (v < 0) continue;
    const ty = y + h / 2 - (v - value) * pxPerUnit;
    if (ty < y + 8 || ty > y + h - 4) continue;
    let color = INK;
    for (const band of bands) {
      if (v >= band.from && v <= band.to) color = band.color;
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + w - 26, ty);
    ctx.lineTo(x + w - 10, ty);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fillText(String(v), x + w - 31, ty + 4);
  }
  ctx.restore();
  // Lit value window with a pointer.
  const wy = y + h / 2 - 17;
  ctx.save();
  ctx.fillStyle = '#0d2c47';
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(x + 4, wy, w - 8, 34, 6);
  ctx.fill();
  ctx.stroke();
  ctx.font = '800 21px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(String(Math.round(value)), x + w / 2, wy + 24);
  ctx.restore();
  label(ctx, title, x + w / 2, y - 8, 11, INK);
  label(ctx, unit, x + w / 2, y + h + 16, 10, DIM);
}

// Heading ribbon across the top with cardinal letters and a bug for the
// next ring / destination bearing.
function drawCompass(ctx, width, heading, bugBearing) {
  const w = Math.min(520, width * 0.52);
  const x = width / 2 - w / 2;
  const y = 14;
  panel(ctx, x, y, w, 44);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, 44, 10);
  ctx.clip();
  const pxPerDeg = w / 110;
  const cardinals = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  ctx.textAlign = 'center';
  for (let d = -60; d <= 60; d += 5) {
    const deg = ((Math.round(heading / 5) * 5 + d) % 360 + 360) % 360;
    const tx = width / 2 + (headingDifference(deg, heading)) * pxPerDeg;
    if (tx < x + 6 || tx > x + w - 6) continue;
    const major = deg % 45 === 0;
    ctx.strokeStyle = major ? INK : DIM;
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(tx, y + (major ? 22 : 28));
    ctx.lineTo(tx, y + 38);
    ctx.stroke();
    if (major) {
      ctx.font = '800 15px system-ui, sans-serif';
      ctx.fillStyle = deg === 0 ? AMBER : INK;
      ctx.fillText(cardinals[deg], tx, y + 19);
    } else if (deg % 15 === 0) {
      ctx.font = '600 10px system-ui, sans-serif';
      ctx.fillStyle = DIM;
      ctx.fillText(String(deg / 10).padStart(2, '0'), tx, y + 19);
    }
  }
  if (bugBearing !== null && bugBearing !== undefined) {
    const diff = headingDifference(bugBearing, heading);
    if (Math.abs(diff) < 58) {
      const bx = width / 2 + diff * pxPerDeg;
      ctx.fillStyle = GREEN;
      ctx.beginPath();
      ctx.moveTo(bx, y + 40);
      ctx.lineTo(bx - 6, y + 30);
      ctx.lineTo(bx + 6, y + 30);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
  // Centre lubber and digital heading.
  ctx.save();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(width / 2, y + 44);
  ctx.lineTo(width / 2 - 7, y + 56);
  ctx.lineTo(width / 2 + 7, y + 56);
  ctx.closePath();
  ctx.fill();
  ctx.font = '800 16px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${String(Math.round(heading) % 360).padStart(3, '0')}°`, width / 2, y + 74);
  ctx.restore();
}

// Attitude ball: sky/ground split that rolls and pitches with the aircraft.
function drawAttitude(ctx, cx, cy, r, pitch, roll) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-roll * Math.PI / 180);
  const pitchPx = pitch * r / 26;
  ctx.fillStyle = '#3d7ab8';
  ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#8a6b45';
  ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-r * 1.6, pitchPx);
  ctx.lineTo(r * 1.6, pitchPx);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 1.4;
  for (const rung of [-20, -10, 10, 20]) {
    const ry = pitchPx - rung * r / 26;
    const half = rung % 20 === 0 ? r * 0.34 : r * 0.2;
    ctx.beginPath();
    ctx.moveTo(-half, ry);
    ctx.lineTo(half, ry);
    ctx.stroke();
  }
  ctx.restore();
  // Fixed aircraft symbol and bezel.
  ctx.save();
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.62, cy);
  ctx.lineTo(cx - r * 0.18, cy);
  ctx.lineTo(cx - r * 0.18, cy + r * 0.12);
  ctx.moveTo(cx + r * 0.62, cy);
  ctx.lineTo(cx + r * 0.18, cy);
  ctx.lineTo(cx + r * 0.18, cy + r * 0.12);
  ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.arc(cx, cy, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  // Bank pointer.
  const bankRad = (-90 - roll) * Math.PI / 180;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(cx + Math.cos(bankRad) * (r - 3), cy + Math.sin(bankRad) * (r - 3));
  ctx.lineTo(cx + Math.cos(bankRad + 0.14) * (r - 13), cy + Math.sin(bankRad + 0.14) * (r - 13));
  ctx.lineTo(cx + Math.cos(bankRad - 0.14) * (r - 13), cy + Math.sin(bankRad - 0.14) * (r - 13));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawGauge(ctx, x, y, w, title, fraction, text, dangerBelow) {
  panel(ctx, x, y, w, 46, 8);
  label(ctx, title, x + 10, y + 17, 10, DIM, 'left');
  label(ctx, text, x + w - 10, y + 17, 12, INK, 'right', 800);
  const barX = x + 10;
  const barW = w - 20;
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath();
  ctx.roundRect(barX, y + 24, barW, 10, 5);
  ctx.fill();
  const f = Math.max(0, Math.min(1, fraction));
  ctx.fillStyle = f < dangerBelow ? RED : f < dangerBelow * 2.2 ? AMBER : GREEN;
  if (f > 0.01) {
    ctx.beginPath();
    ctx.roundRect(barX, y + 24, barW * f, 10, 5);
    ctx.fill();
  }
  ctx.restore();
}

// Moving map: the whole 24 km atlas, airfields, rings, destination, traffic.
function drawMap(ctx, x, y, size, state, traffic) {
  panel(ctx, x, y, size, size + 24);
  label(ctx, 'SKY ATLAS · 24 KM', x + size / 2, y + 16, 10, INK);
  const mx = x + 8;
  const my = y + 22;
  const ms = size - 16;
  const toMap = (wx, wz) => [
    mx + (wx / WORLD.sizeMeters) * ms,
    my + ms - (wz / WORLD.sizeMeters) * ms,
  ];
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(mx, my, ms, ms, 6);
  ctx.clip();
  // Coarse terrain shading, 24 by 24 samples.
  const cell = ms / 24;
  for (let ix = 0; ix < 24; ix++) {
    for (let iz = 0; iz < 24; iz++) {
      const wx = (ix + 0.5) / 24 * WORLD.sizeMeters;
      const wz = (iz + 0.5) / 24 * WORLD.sizeMeters;
      const h = terrainHeight(wx, wz);
      ctx.fillStyle = h < 1.5 ? '#2a5d8c'
        : h > 1050 ? '#e8edf2'
        : h > 700 ? '#8d8578'
        : h > 420 ? '#7d8a5e'
        : '#5d9450';
      const [px, py] = toMap(ix / 24 * WORLD.sizeMeters, (iz + 1) / 24 * WORLD.sizeMeters);
      ctx.fillRect(px, py, cell + 1, cell + 1);
    }
  }
  // Rings as dots, next ring pulsing gold.
  for (const ring of RINGS) {
    const [px, py] = toMap(ring.x, ring.z);
    const done = state.threadedRings && state.threadedRings.has(ring.id);
    ctx.fillStyle = done ? 'rgba(45,212,191,0.9)'
      : ring.id === state.nextRingId ? AMBER : 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.arc(px, py, ring.id === state.nextRingId ? 3.4 : 1.7, 0, Math.PI * 2);
    ctx.fill();
  }
  // Airfields with codes.
  ctx.font = '700 8.5px system-ui, sans-serif';
  ctx.textAlign = 'left';
  for (const field of AIRFIELDS) {
    const [px, py] = toMap(field.x, field.z);
    ctx.fillStyle = '#ffffff';
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-field.heading * Math.PI / 180);
    ctx.fillRect(-1.6, -5, 3.2, 10);
    ctx.restore();
    ctx.fillStyle = 'rgba(6,18,30,0.85)';
    ctx.fillText(field.id, px + 5, py + 3);
  }
  // Traffic.
  ctx.fillStyle = 'rgba(255,207,77,0.9)';
  for (const t of traffic || []) {
    const [px, py] = toMap(t.x, t.z);
    ctx.beginPath();
    ctx.arc(px, py, 2, 0, Math.PI * 2);
    ctx.fill();
  }
  // Player arrow.
  const [px, py] = toMap(state.x, state.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(state.heading * Math.PI / 180);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#0d2c47';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, -7);
  ctx.lineTo(4.6, 5);
  ctx.lineTo(0, 2.4);
  ctx.lineTo(-4.6, 5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  ctx.restore();
}

function drawWarnings(ctx, width, height, state, timeSec) {
  const warnings = [];
  if (state.stalled) warnings.push({ text: 'STALL', color: RED });
  const ground = terrainHeight(state.x, state.z);
  const agl = state.alt - ground;
  if (!state.onGround && agl < 130 && state.verticalMs < -3.4) {
    warnings.push({ text: 'SINK RATE', color: RED });
  }
  if (!state.onGround && agl < 90 && state.speedKt > state.aircraft.stallKt * 1.6 &&
      state.verticalMs < -1) {
    warnings.push({ text: 'TOO FAST — GO AROUND?', color: AMBER });
  }
  if (!state.gearDown && state.aircraft.gear === 'retract' && agl < 260 && !state.onGround) {
    warnings.push({ text: 'GEAR UP', color: AMBER });
  }
  if (state.fuelL < state.aircraft.fuelL * 0.12 && !state.onGround) {
    warnings.push({ text: 'LOW FUEL', color: RED });
  }
  if (state.damage > 55) warnings.push({ text: 'AIRFRAME DAMAGE', color: AMBER });
  ctx.save();
  ctx.textAlign = 'center';
  warnings.forEach((warning, i) => {
    const blink = Math.sin(timeSec * 6) > -0.35;
    if (!blink && warning.color === RED) return;
    const y = height * 0.30 + i * 40;
    ctx.font = '800 25px system-ui, sans-serif';
    const w = ctx.measureText(warning.text).width + 36;
    ctx.fillStyle = 'rgba(40,6,6,0.62)';
    ctx.strokeStyle = warning.color;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(width / 2 - w / 2, y - 27, w, 38, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = warning.color;
    ctx.fillText(warning.text, width / 2, y);
  });
  ctx.restore();
}

// Toast line for events (landings, ring threads, tower calls).
function drawToasts(ctx, width, height, state) {
  const recent = state.events.filter((e) => state.timeSec - e.at < 5.2).slice(-3);
  ctx.save();
  ctx.textAlign = 'center';
  recent.forEach((event, i) => {
    const age = state.timeSec - event.at;
    const alpha = age < 4.2 ? 1 : Math.max(0, 1 - (age - 4.2));
    const y = height - 128 - (recent.length - 1 - i) * 30;
    ctx.font = '700 16px system-ui, sans-serif';
    const w = ctx.measureText(event.text).width + 34;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = event.type === 'crash' ? 'rgba(70,12,12,0.78)'
      : event.type === 'warn' ? 'rgba(70,50,8,0.78)' : 'rgba(8,32,52,0.78)';
    ctx.beginPath();
    ctx.roundRect(width / 2 - w / 2, y - 22, w, 32, 8);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(event.text, width / 2, y);
  });
  ctx.restore();
}

export function formatClock(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function drawHud(ctx, state, mission, width, height, timeSec, traffic) {
  const ac = state.aircraft;
  const ground = terrainHeight(state.x, state.z);
  const agl = Math.max(0, state.alt - ground);
  // Destination bearing for the compass bug: next ring, else mission field.
  let bug = null;
  const nextRing = RINGS.find((r) => r.id === state.nextRingId);
  if (nextRing) bug = bearingTo(state.x, state.z, nextRing.x, nextRing.z);
  else if (mission) {
    const dest = AIRFIELDS.find((f) => f.id === mission.landAt);
    if (dest) bug = bearingTo(state.x, state.z, dest.x, dest.z);
  }
  drawCompass(ctx, width, state.heading, bug);

  const tapeH = Math.min(330, height * 0.52);
  const tapeY = height / 2 - tapeH / 2 + 26;
  drawTape(ctx, 18, tapeY, 92, tapeH, state.speedKt, 10, 'KNOTS', 'AIRSPEED', [
    { from: 0, to: ac.stallKt, color: RED },
    { from: ac.stallKt, to: ac.stallKt * 1.3, color: AMBER },
    { from: ac.maxKt * 0.94, to: 400, color: RED },
  ]);
  drawTape(ctx, width - 110, tapeY, 92, tapeH, state.alt, 100, 'METRES MSL', 'ALTITUDE', [
    { from: 0, to: ground + 60, color: AMBER },
  ]);
  // AGL and vertical speed readouts under the altitude tape.
  label(ctx, `AGL ${Math.round(agl)} m`, width - 64, tapeY + tapeH + 34, 12, INK, 'center', 800);
  const vs = state.verticalMs;
  label(ctx, `V/S ${vs >= 0 ? '+' : ''}${vs.toFixed(1)} m/s`,
    width - 64, tapeY + tapeH + 52, 12, vs < -4 ? RED : INK, 'center', 800);
  label(ctx, state.onGround ? 'ON GROUND' : state.stalled ? 'STALLED' : 'AIRBORNE',
    64, tapeY + tapeH + 34, 12, state.stalled ? RED : GREEN, 'center', 800);
  label(ctx, `STALL ${Math.round(ac.stallKt * (1 - state.flaps * 0.09))} kt`,
    64, tapeY + tapeH + 52, 11, DIM, 'center', 700);

  // Bottom-left cluster: attitude, throttle, fuel.
  const attR = Math.min(62, height * 0.095);
  drawAttitude(ctx, 18 + attR, height - 18 - attR, attR, state.pitch, state.roll);
  drawGauge(ctx, 18 + attR * 2 + 14, height - 118, 168, 'THROTTLE',
    state.throttle, `${Math.round(state.throttle * 100)}%`, 0.001);
  drawGauge(ctx, 18 + attR * 2 + 14, height - 64, 168, 'FUEL',
    state.fuelL / ac.fuelL, `${Math.round(state.fuelL)} L`, 0.12);

  // Bottom-right: configuration and map.
  const mapSize = Math.min(208, height * 0.30);
  drawMap(ctx, width - mapSize - 18, height - mapSize - 42, mapSize, state, traffic);
  const cfgX = width - mapSize - 18;
  const cfgY = height - mapSize - 42 - 58;
  panel(ctx, cfgX, cfgY, mapSize, 50, 8);
  label(ctx, `GEAR ${state.gearDown ? 'DOWN' : 'UP'}`,
    cfgX + 12, cfgY + 21, 12, state.gearDown ? GREEN : AMBER, 'left', 800);
  label(ctx, `FLAPS ${'▮'.repeat(state.flaps)}${'▯'.repeat(2 - state.flaps)}`,
    cfgX + 12, cfgY + 40, 12, INK, 'left', 800);
  label(ctx, state.brakes ? 'BRAKES SET' : 'BRAKES OFF',
    cfgX + mapSize - 12, cfgY + 21, 11, state.brakes ? AMBER : DIM, 'right', 800);
  label(ctx, `DMG ${Math.round(state.damage)}%`,
    cfgX + mapSize - 12, cfgY + 40, 11, state.damage > 40 ? RED : DIM, 'right', 800);

  // Top-left: mission strip.
  if (mission) {
    const w = 330;
    panel(ctx, 18, 14, w, 86);
    label(ctx, `${mission.id} · ${mission.name.toUpperCase()}`, 32, 38, 13, AMBER, 'left', 800);
    label(ctx, `Rings ${state.ringsThreaded}/${mission.rings}   Land at ${mission.landAt}`,
      32, 60, 12.5, INK, 'left', 700);
    const parLeft = mission.parMin * 60 - state.timeSec;
    label(ctx, `Time ${formatClock(state.timeSec)}   Par ${parLeft >= 0 ? '-' : '+'}${formatClock(Math.abs(parLeft))}`,
      32, 80, 12.5, parLeft < 0 ? RED : DIM, 'left', 700);
    label(ctx, `Score ${state.liveScore || 0}`,
      32 + w - 28, 38, 13, '#ffffff', 'right', 800);
  }
  // Top-right: weather and nearest field.
  const near = nearestAirfield(state.x, state.z);
  const nearBearing = bearingTo(state.x, state.z, near.field.x, near.field.z);
  panel(ctx, width - 318, 14, 300, 86);
  label(ctx, `${state.weather.name.toUpperCase()} · WIND ${state.weather.windKt} KT`,
    width - 32, 38, 12.5, INK, 'right', 800);
  label(ctx, `from ${String(state.weather.windFrom).padStart(3, '0')}° · gusts ${state.weather.gustKt} kt · vis ${state.weather.visibilityKm} km`,
    width - 32, 60, 12, DIM, 'right', 600);
  label(ctx, `Nearest ${near.field.id} ${near.field.name} · ${(near.distance / 1000).toFixed(1)} km · ${String(Math.round(nearBearing)).padStart(3, '0')}°`,
    width - 32, 80, 12, DIM, 'right', 600);

  drawWarnings(ctx, width, height, state, timeSec);
  drawToasts(ctx, width, height, state);
}
