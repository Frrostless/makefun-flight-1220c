// SKY ATLAS — renderer.
// A chase camera over a projected heightfield: terrain quads sorted far to
// near, runways with markings and edge lights, ring targets as hoops in the
// sky, props (trees, houses, turbines, towers), traffic aircraft, clouds,
// and the player's own aeroplane drawn as a built machine, not a triangle.

import { AIRFIELDS, LANDMARKS, RINGS } from './data.js';
import { terrainHeight, surfaceColor, propsInCell, runwayFrame } from './world.js';

export function makeCamera(state, width, height) {
  const headingRad = state.heading * Math.PI / 180;
  const back = state.onGround ? 46 : 58;
  const up = state.onGround ? 13 : 17;
  return {
    x: state.x - Math.sin(headingRad) * back,
    z: state.z - Math.cos(headingRad) * back,
    alt: state.alt + up,
    heading: state.heading,
    pitch: state.pitch * 0.55 - 4,
    roll: state.roll * 0.72,
    width,
    height,
    focal: height * 0.92,
  };
}

// Project a world point into screen space. Returns null behind the camera.
export function project(cam, x, z, alt) {
  const dx = x - cam.x;
  const dz = z - cam.z;
  const dy = alt - cam.alt;
  const hRad = cam.heading * Math.PI / 180;
  const sinH = Math.sin(hRad);
  const cosH = Math.cos(hRad);
  // Camera space: forward, right, up.
  const forward = dx * sinH + dz * cosH;
  const right = dx * cosH - dz * sinH;
  if (forward < 6) return null;
  const pRad = cam.pitch * Math.PI / 180;
  const up2 = dy * Math.cos(pRad) + forward * Math.sin(pRad);
  const fwd2 = forward * Math.cos(pRad) - dy * Math.sin(pRad);
  if (fwd2 < 6) return null;
  let sx = cam.width / 2 + (right / fwd2) * cam.focal;
  let sy = cam.height / 2 - (up2 / fwd2) * cam.focal;
  // Roll the whole frame around the centre.
  const rRad = -cam.roll * Math.PI / 180;
  const cx = sx - cam.width / 2;
  const cy = sy - cam.height / 2;
  sx = cam.width / 2 + cx * Math.cos(rRad) - cy * Math.sin(rRad);
  sy = cam.height / 2 + cx * Math.sin(rRad) + cy * Math.cos(rRad);
  return { x: sx, y: sy, depth: fwd2, scale: cam.focal / fwd2 };
}

function drawSky(ctx, cam, weather, timeSec) {
  const grad = ctx.createLinearGradient(0, 0, 0, cam.height);
  grad.addColorStop(0, weather.sky[0]);
  grad.addColorStop(0.62, weather.sky[1]);
  grad.addColorStop(1, weather.sky[1]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, cam.width, cam.height);
  // Sun (or moon at night) parked off the left shoulder of the world.
  const sun = project(cam, cam.x + Math.sin(2.4) * 9000, cam.z + Math.cos(2.4) * 9000,
    cam.alt + 2600);
  if (sun) {
    const night = weather.id === 'night';
    ctx.save();
    ctx.globalAlpha = night ? 0.9 : 0.95;
    ctx.fillStyle = night ? '#e9eef7' : '#fff3c4';
    ctx.beginPath();
    ctx.arc(sun.x, sun.y, night ? 17 : 30, 0, Math.PI * 2);
    ctx.fill();
    if (!night) {
      ctx.globalAlpha = 0.28;
      ctx.beginPath();
      ctx.arc(sun.x, sun.y, 58, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  if (weather.id === 'night') drawStars(ctx, cam, timeSec);
}

function drawStars(ctx, cam, timeSec) {
  ctx.save();
  ctx.fillStyle = '#dfe9ff';
  for (let i = 0; i < 160; i++) {
    const seed = (i * 2654435761) >>> 0;
    const sx = (seed % 10000) / 10000 * cam.width;
    const sy = ((seed >> 8) % 10000) / 10000 * cam.height * 0.55;
    const twinkle = 0.45 + 0.55 * Math.abs(Math.sin(timeSec * 1.7 + i));
    ctx.globalAlpha = twinkle;
    ctx.fillRect(sx, sy, 1.6, 1.6);
  }
  ctx.restore();
}

// Terrain: a grid of quads in rings around the camera, coarse far away,
// fine nearby. Painter's algorithm, far cells first.
function drawTerrain(ctx, cam, weather) {
  const rings = [
    { step: 1600, radius: 15000 },
    { step: 800, radius: 8200 },
    { step: 400, radius: 4400 },
    { step: 200, radius: 2300 },
    { step: 110, radius: 1250 },
  ];
  const cells = [];
  const seen = new Set();
  for (const ring of rings) {
    const cx0 = Math.round(cam.x / ring.step);
    const cz0 = Math.round(cam.z / ring.step);
    const span = Math.ceil(ring.radius / ring.step);
    for (let ix = cx0 - span; ix <= cx0 + span; ix++) {
      for (let iz = cz0 - span; iz <= cz0 + span; iz++) {
        const x = ix * ring.step;
        const z = iz * ring.step;
        const dist = Math.hypot(x - cam.x, z - cam.z);
        if (dist > ring.radius) continue;
        const key = `${Math.round(x / 110)},${Math.round(z / 110)}`;
        if (ring.step < 1600 && seen.has(key)) continue;
        if (ring.step === 110) seen.add(key);
        cells.push({ x, z, step: ring.step, dist });
      }
    }
  }
  cells.sort((a, b) => b.dist - a.dist);
  const fogKm = weather.visibilityKm * 1000;
  for (const cell of cells) {
    const s = cell.step;
    const corners = [
      [cell.x, cell.z], [cell.x + s, cell.z],
      [cell.x + s, cell.z + s], [cell.x, cell.z + s],
    ];
    const pts = corners.map(([x, z]) => project(cam, x, z, terrainHeight(x, z)));
    if (pts.some((p) => p === null)) continue;
    const midX = cell.x + s / 2;
    const midZ = cell.z + s / 2;
    const h = terrainHeight(midX, midZ);
    const slope = Math.abs(terrainHeight(midX + s / 2, midZ) - h) / s +
      Math.abs(terrainHeight(midX, midZ + s / 2) - h) / s;
    let shade = 1.02 - slope * 0.9;
    shade *= 0.72 + weather.sun * 0.38;
    ctx.fillStyle = surfaceColor(midX, midZ, shade);
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < 4; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.fill();
    // Haze toward the visibility limit.
    const fog = Math.min(0.82, Math.max(0, (cell.dist / fogKm - 0.24) * 1.15));
    if (fog > 0.02) {
      ctx.fillStyle = weather.id === 'night'
        ? `rgba(13,27,51,${fog})` : `rgba(214,230,240,${fog})`;
      ctx.fill();
    }
  }
}

function drawRunway(ctx, cam, field, weather, timeSec) {
  const f = runwayFrame(field);
  const half = field.length / 2;
  const hw = field.width / 2;
  const corner = (along, across, lift = 0) => project(cam,
    field.x + f.alongX * along + f.rightX * across,
    field.z + f.alongZ * along + f.rightZ * across,
    field.elev + 0.4 + lift);
  const strip = [corner(-half, -hw), corner(half, -hw), corner(half, hw), corner(-half, hw)];
  if (strip.some((p) => p === null)) return;
  const surfaceColors = {
    asphalt: '#3c4147', concrete: '#8d9299', gravel: '#9a8d78', grass: '#5d8a4a',
  };
  ctx.fillStyle = surfaceColors[field.surface] || '#3c4147';
  ctx.beginPath();
  ctx.moveTo(strip[0].x, strip[0].y);
  for (let i = 1; i < 4; i++) ctx.lineTo(strip[i].x, strip[i].y);
  ctx.closePath();
  ctx.fill();
  // Threshold piano keys at both ends.
  ctx.fillStyle = 'rgba(245,247,250,0.92)';
  for (const endSign of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const across = -hw * 0.78 + i * (hw * 1.56 / 5);
      const a = corner(endSign * (half - 26), across - 1.6);
      const b = corner(endSign * (half - 4), across - 1.6);
      const c = corner(endSign * (half - 4), across + 1.6);
      const d = corner(endSign * (half - 26), across + 1.6);
      if (!a || !b || !c || !d) continue;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y);
      ctx.closePath();
      ctx.fill();
    }
  }
  // Centreline dashes.
  ctx.fillStyle = 'rgba(245,247,250,0.85)';
  for (let along = -half + 90; along < half - 90; along += 120) {
    const a = corner(along, -0.9);
    const b = corner(along + 46, -0.9);
    const c = corner(along + 46, 0.9);
    const d = corner(along, 0.9);
    if (!a || !b || !c || !d) continue;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y);
    ctx.closePath();
    ctx.fill();
  }
  // Edge lights: lit fields glow at dusk and night, PAPI boxes beside the
  // threshold show red/white by glidepath.
  const dark = weather.sun < 0.65;
  if (field.lights || dark) {
    for (let along = -half; along <= half; along += 150) {
      for (const side of [-1, 1]) {
        const p = corner(along, side * (hw + 3), 1);
        if (!p) continue;
        const r = Math.max(1.1, p.scale * 1.5);
        ctx.fillStyle = dark ? '#ffd98a' : 'rgba(255,240,200,0.75)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  // Approach light bars leading to both thresholds, sequenced flashers
  // running toward the runway so final approach reads at a glance.
  for (const endSign of [-1, 1]) {
    for (let i = 1; i <= 7; i++) {
      const along = endSign * (half + i * 62);
      const seq = Math.floor(timeSec * 2.2) % 7;
      const lit = dark || i === 7 - seq;
      for (const across of [-7, 0, 7]) {
        const p = corner(along, across, 1.2);
        if (!p) continue;
        ctx.fillStyle = lit ? '#ffffff' : 'rgba(255,255,255,0.35)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1.2, p.scale * 1.7), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // PAPI boxes left of the threshold: two white, two red on glidepath.
    for (let i = 0; i < 4; i++) {
      const p = corner(endSign * (half - 300), -(hw + 12 + i * 7), 1.4);
      if (!p) continue;
      ctx.fillStyle = i < 2 ? '#ffffff' : '#ff4d4d';
      const r = Math.max(1.6, p.scale * 2.2);
      ctx.fillRect(p.x - r, p.y - r * 0.6, r * 2, r * 1.2);
    }
  }
  // Apron, hangars and tower block beside the midpoint.
  const apron = [corner(-150, hw + 8), corner(150, hw + 8),
    corner(150, hw + 130), corner(-150, hw + 130)];
  if (apron.every((p) => p !== null)) {
    ctx.fillStyle = '#6d7278';
    ctx.beginPath();
    ctx.moveTo(apron[0].x, apron[0].y);
    for (let i = 1; i < 4; i++) ctx.lineTo(apron[i].x, apron[i].y);
    ctx.closePath();
    ctx.fill();
  }
  drawBuilding(ctx, cam, field, -70, hw + 74, 54, 34, 13, '#7a4a3a', '#5d382c');
  drawBuilding(ctx, cam, field, 30, hw + 80, 64, 38, 15, '#4a5d6e', '#37485a');
  drawBuilding(ctx, cam, field, 118, hw + 62, 16, 16, 30, '#cfd6dd', '#2e4a5e');
}

function drawBuilding(ctx, cam, field, along, across, w, d, h, wall, roof) {
  const f = runwayFrame(field);
  const base = (da, dc, lift) => project(cam,
    field.x + f.alongX * (along + da) + f.rightX * (across + dc),
    field.z + f.alongZ * (along + da) + f.rightZ * (across + dc),
    field.elev + lift);
  const b0 = base(-w / 2, -d / 2, 0);
  const b1 = base(w / 2, -d / 2, 0);
  const b2 = base(w / 2, d / 2, 0);
  const t0 = base(-w / 2, -d / 2, h);
  const t1 = base(w / 2, -d / 2, h);
  const t2 = base(w / 2, d / 2, h);
  const t3 = base(-w / 2, d / 2, h);
  if (!b0 || !b1 || !b2 || !t0 || !t1 || !t2 || !t3) return;
  ctx.fillStyle = wall;
  ctx.beginPath();
  ctx.moveTo(b0.x, b0.y); ctx.lineTo(b1.x, b1.y); ctx.lineTo(t1.x, t1.y); ctx.lineTo(t0.x, t0.y);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(b1.x, b1.y); ctx.lineTo(b2.x, b2.y); ctx.lineTo(t2.x, t2.y); ctx.lineTo(t1.x, t1.y);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = roof;
  ctx.beginPath();
  ctx.moveTo(t0.x, t0.y); ctx.lineTo(t1.x, t1.y); ctx.lineTo(t2.x, t2.y); ctx.lineTo(t3.x, t3.y);
  ctx.closePath(); ctx.fill();
}

// Ring targets: hoops standing in the sky, gold when next, teal when done,
// pale when still ahead. A beacon pillar helps the eye find them.
function drawRings(ctx, cam, state, timeSec) {
  const sorted = RINGS
    .map((ring) => ({ ring, dist: Math.hypot(ring.x - cam.x, ring.z - cam.z) }))
    .filter((r) => r.dist < 9000)
    .sort((a, b) => b.dist - a.dist);
  for (const { ring } of sorted) {
    const done = state.threadedRings && state.threadedRings.has(ring.id);
    const isNext = state.nextRingId === ring.id;
    const centre = project(cam, ring.x, ring.z, ring.alt);
    if (!centre) continue;
    const radiusPx = ring.radius * centre.scale;
    if (radiusPx < 2.5) continue;
    const pulse = isNext ? 1 + Math.sin(timeSec * 4) * 0.06 : 1;
    ctx.save();
    ctx.lineWidth = Math.max(2, radiusPx * 0.07);
    ctx.strokeStyle = done ? 'rgba(45,212,191,0.55)'
      : isNext ? '#ffcf4d' : 'rgba(240,248,255,0.75)';
    ctx.beginPath();
    ctx.ellipse(centre.x, centre.y, radiusPx * pulse, radiusPx * 0.92 * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = Math.max(1, radiusPx * 0.03);
    ctx.strokeStyle = done ? 'rgba(45,212,191,0.3)' : 'rgba(255,255,255,0.5)';
    ctx.beginPath();
    ctx.ellipse(centre.x, centre.y, radiusPx * 0.8 * pulse, radiusPx * 0.74 * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();
    if (isNext) {
      const ground = project(cam, ring.x, ring.z, terrainHeight(ring.x, ring.z));
      if (ground) {
        ctx.strokeStyle = 'rgba(255,207,77,0.4)';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 8]);
        ctx.beginPath();
        ctx.moveTo(centre.x, centre.y + radiusPx);
        ctx.lineTo(ground.x, ground.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.fillStyle = '#ffcf4d';
      ctx.font = `bold ${Math.max(11, radiusPx * 0.34)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(`${ring.id} · ${ring.points}`, centre.x, centre.y - radiusPx - 8);
    }
    ctx.restore();
  }
}

function drawProps(ctx, cam, weather, timeSec) {
  const cell = 400;
  const cx0 = Math.floor(cam.x / cell);
  const cz0 = Math.floor(cam.z / cell);
  const items = [];
  for (let ix = cx0 - 9; ix <= cx0 + 9; ix++) {
    for (let iz = cz0 - 9; iz <= cz0 + 9; iz++) {
      for (const prop of propsInCell(ix, iz)) {
        const dist = Math.hypot(prop.x - cam.x, prop.z - cam.z);
        if (dist < 3800) items.push({ prop, dist });
      }
    }
  }
  items.sort((a, b) => b.dist - a.dist);
  for (const { prop } of items) drawProp(ctx, cam, prop, weather, timeSec);
}

function drawProp(ctx, cam, prop, weather, timeSec) {
  const base = project(cam, prop.x, prop.z, prop.h);
  if (!base || base.scale < 0.004) return;
  const s = prop.scale;
  const px = (metres) => metres * base.scale;
  ctx.save();
  if (prop.kind === 'pine' || prop.kind === 'tree') {
    const trunkH = px(4 * s);
    const crownH = px((prop.kind === 'pine' ? 15 : 10) * s);
    const crownW = px((prop.kind === 'pine' ? 5.4 : 8.5) * s);
    ctx.fillStyle = '#5a4230';
    ctx.fillRect(base.x - px(0.5), base.y - trunkH, px(1), trunkH);
    ctx.fillStyle = prop.kind === 'pine' ? '#2e5d3a' : '#4a7d3c';
    if (prop.kind === 'pine') {
      ctx.beginPath();
      ctx.moveTo(base.x - crownW / 2, base.y - trunkH);
      ctx.lineTo(base.x, base.y - trunkH - crownH);
      ctx.lineTo(base.x + crownW / 2, base.y - trunkH);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.ellipse(base.x, base.y - trunkH - crownH / 2, crownW / 2, crownH / 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (prop.kind === 'house' || prop.kind === 'barn') {
    const w = px(11 * s);
    const h = px(6 * s);
    ctx.fillStyle = prop.kind === 'barn' ? '#8a4438' : '#d8cfc0';
    ctx.fillRect(base.x - w / 2, base.y - h, w, h);
    ctx.fillStyle = prop.kind === 'barn' ? '#5d2f28' : '#7a4a3a';
    ctx.beginPath();
    ctx.moveTo(base.x - w / 2 - 2, base.y - h);
    ctx.lineTo(base.x, base.y - h - px(4.4 * s));
    ctx.lineTo(base.x + w / 2 + 2, base.y - h);
    ctx.closePath();
    ctx.fill();
    if (weather.sun < 0.65) {
      ctx.fillStyle = '#ffd98a';
      ctx.fillRect(base.x - w / 4, base.y - h * 0.62, px(1.6), px(1.8));
      ctx.fillRect(base.x + w / 6, base.y - h * 0.62, px(1.6), px(1.8));
    }
  } else if (prop.kind === 'tower') {
    const w = px(17 * s);
    const h = px((34 + prop.seed * 46) * s);
    ctx.fillStyle = prop.seed > 0.5 ? '#5e7285' : '#7d8b99';
    ctx.fillRect(base.x - w / 2, base.y - h, w, h);
    ctx.fillStyle = weather.sun < 0.65 ? '#ffd98a' : 'rgba(220,238,250,0.85)';
    const rows = Math.max(2, Math.floor(h / px(7)));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < 3; c++) {
        if ((r * 3 + c + Math.floor(prop.seed * 10)) % 3 === 0) continue;
        ctx.fillRect(base.x - w / 2 + px(2.4) + c * px(4.6),
          base.y - h + px(3) + r * px(7), px(2.6), px(3.4));
      }
    }
  } else if (prop.kind === 'turbine') {
    const towerH = px(62 * s);
    ctx.strokeStyle = '#e8ecef';
    ctx.lineWidth = Math.max(1, px(1.8));
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(base.x, base.y - towerH);
    ctx.stroke();
    const hubY = base.y - towerH;
    const blade = px(27 * s);
    const spin = timeSec * 1.9 + prop.seed * 9;
    ctx.lineWidth = Math.max(1, px(1.1));
    for (let b = 0; b < 3; b++) {
      const a = spin + b * Math.PI * 2 / 3;
      ctx.beginPath();
      ctx.moveTo(base.x, hubY);
      ctx.lineTo(base.x + Math.cos(a) * blade, hubY + Math.sin(a) * blade);
      ctx.stroke();
    }
  } else if (prop.kind === 'rock') {
    const w = px(6 * s);
    const h = px(4.4 * s);
    ctx.fillStyle = '#8b857c';
    ctx.beginPath();
    ctx.moveTo(base.x - w / 2, base.y);
    ctx.lineTo(base.x - w / 6, base.y - h);
    ctx.lineTo(base.x + w / 3, base.y - h * 0.7);
    ctx.lineTo(base.x + w / 2, base.y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

// Clouds: soft billboards at the weather's cloud base, drifting with wind.
function drawClouds(ctx, cam, weather, timeSec) {
  const drift = timeSec * weather.windKt * 0.24;
  ctx.save();
  for (let i = 0; i < 46; i++) {
    const seed = (i * 2246822519) >>> 0;
    const gx = ((seed % 20000) + drift) % 24000;
    const gz = ((seed >> 7) % 20000) + 1200;
    const alt = weather.cloudBaseM + (seed % 420);
    const p = project(cam, gx, gz, alt);
    if (!p || p.depth > weather.visibilityKm * 1000) continue;
    const w = 620 * p.scale;
    if (w < 8) continue;
    const alpha = weather.id === 'night' ? 0.16 : 0.5;
    ctx.fillStyle = weather.id === 'front' || weather.id === 'overcast'
      ? `rgba(150,162,172,${alpha})` : `rgba(255,255,255,${alpha})`;
    for (let puff = 0; puff < 4; puff++) {
      const ox = (puff - 1.5) * w * 0.34;
      const oy = Math.sin(i * 3 + puff) * w * 0.05;
      ctx.beginPath();
      ctx.ellipse(p.x + ox, p.y + oy, w * (0.34 - puff * 0.03), w * 0.13, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

// Landmark labels so the pilot learns the atlas by name.
function drawLandmarkLabels(ctx, cam) {
  ctx.save();
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (const mark of LANDMARKS) {
    const dist = Math.hypot(mark.x - cam.x, mark.z - cam.z);
    if (dist > 9500 || dist < 700) continue;
    const p = project(cam, mark.x, mark.z, terrainHeight(mark.x, mark.z) + 120);
    if (!p) continue;
    ctx.fillStyle = 'rgba(10,24,38,0.55)';
    const w = ctx.measureText(mark.name).width + 12;
    ctx.fillRect(p.x - w / 2, p.y - 10, w, 17);
    ctx.fillStyle = 'rgba(240,248,255,0.92)';
    ctx.fillText(mark.name, p.x, p.y + 2);
  }
  ctx.restore();
}

// The player's aeroplane, chase view: fuselage, wing with dihedral, tail,
// spinning propeller disc, gear legs when down, nav lights blinking.
export function drawAircraft(ctx, state, width, height, timeSec) {
  const ac = state.aircraft;
  const cx = width / 2;
  const cy = height * 0.585 - state.pitch * 2.1;
  const size = Math.min(width, height) * 0.30;
  const rollRad = state.roll * Math.PI / 180;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rollRad * 0.92);
  // Chase view foreshortening: the fuselage runs away from the camera,
  // so its screen length compresses while the wingspan stays full.
  ctx.scale(1, 0.46);
  const wingSpan = size * (ac.id === 'albatross' ? 1.5 : ac.id === 'viper' ? 1.05 : 1.3);
  const bodyLen = size * 0.86;
  // Shadow-side wing then lit wing, with dihedral lift at the tips.
  const dihedral = size * 0.055;
  ctx.fillStyle = shade(ac.color, 0.78);
  wingPath(ctx, -wingSpan / 2, dihedral, wingSpan / 2, dihedral, size);
  ctx.fill();
  ctx.fillStyle = ac.color;
  wingPath(ctx, -wingSpan / 2, dihedral - size * 0.012, wingSpan / 2, dihedral - size * 0.012, size * 0.94);
  ctx.fill();
  // Aileron hinge lines and trim stripes.
  ctx.strokeStyle = ac.trim;
  ctx.lineWidth = Math.max(2, size * 0.014);
  ctx.beginPath();
  ctx.moveTo(-wingSpan / 2 + size * 0.03, -dihedral + size * 0.045);
  ctx.lineTo(-size * 0.09, size * 0.055);
  ctx.moveTo(wingSpan / 2 - size * 0.03, -dihedral + size * 0.045);
  ctx.lineTo(size * 0.09, size * 0.055);
  ctx.stroke();
  // Tailplane and fin.
  const tailY = bodyLen * 0.46;
  ctx.fillStyle = shade(ac.color, 0.85);
  ctx.beginPath();
  ctx.moveTo(-size * 0.30, tailY);
  ctx.lineTo(-size * 0.05, tailY - size * 0.045);
  ctx.lineTo(size * 0.05, tailY - size * 0.045);
  ctx.lineTo(size * 0.30, tailY);
  ctx.lineTo(size * 0.30, tailY + size * 0.035);
  ctx.lineTo(-size * 0.30, tailY + size * 0.035);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = ac.trim;
  ctx.beginPath();
  ctx.moveTo(-size * 0.028, tailY + size * 0.03);
  ctx.lineTo(0, tailY - size * 0.17);
  ctx.lineTo(size * 0.028, tailY + size * 0.03);
  ctx.closePath();
  ctx.fill();
  // Fuselage: tapered body from tail (near camera) to nose.
  const grad = ctx.createLinearGradient(-size * 0.09, 0, size * 0.09, 0);
  grad.addColorStop(0, shade(ac.color, 0.72));
  grad.addColorStop(0.5, shade(ac.color, 1.12));
  grad.addColorStop(1, shade(ac.color, 0.78));
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, -bodyLen / 2);
  ctx.bezierCurveTo(size * 0.085, -bodyLen * 0.30, size * 0.075, bodyLen * 0.18, size * 0.030, tailY);
  ctx.lineTo(-size * 0.030, tailY);
  ctx.bezierCurveTo(-size * 0.075, bodyLen * 0.18, -size * 0.085, -bodyLen * 0.30, 0, -bodyLen / 2);
  ctx.fill();
  // Canopy glass with a sky reflection streak.
  ctx.fillStyle = '#20384c';
  ctx.beginPath();
  ctx.ellipse(0, -bodyLen * 0.13, size * 0.052, bodyLen * 0.17, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(190,225,250,0.75)';
  ctx.beginPath();
  ctx.ellipse(-size * 0.018, -bodyLen * 0.19, size * 0.016, bodyLen * 0.09, -0.25, 0, Math.PI * 2);
  ctx.fill();
  // Engine cowling and exhaust stubs; twins get wing nacelles.
  if (ac.id === 'albatross') {
    for (const side of [-1, 1]) {
      ctx.fillStyle = shade(ac.color, 0.9);
      ctx.beginPath();
      ctx.ellipse(side * wingSpan * 0.27, -size * 0.055, size * 0.045, bodyLen * 0.21, 0, 0, Math.PI * 2);
      ctx.fill();
      drawPropDisc(ctx, side * wingSpan * 0.27, -size * 0.055 - bodyLen * 0.21, size * 0.16, state);
    }
  } else {
    ctx.fillStyle = ac.trim;
    ctx.beginPath();
    ctx.ellipse(0, -bodyLen * 0.44, size * 0.055, bodyLen * 0.075, 0, 0, Math.PI * 2);
    ctx.fill();
    drawPropDisc(ctx, 0, -bodyLen * 0.50, size * 0.21, state);
  }
  // Gear legs and wheels when down.
  if (state.gearDown) {
    ctx.strokeStyle = '#2b2f36';
    ctx.lineWidth = Math.max(2, size * 0.016);
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * size * 0.07, size * 0.05);
      ctx.lineTo(side * size * 0.13, size * 0.17);
      ctx.stroke();
      ctx.fillStyle = '#191c20';
      ctx.beginPath();
      ctx.ellipse(side * size * 0.135, size * 0.185, size * 0.022, size * 0.038, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Navigation lights: red left, green right, white strobe on the tail.
  const blink = Math.sin(timeSec * 5.2) > 0.55;
  ctx.fillStyle = '#ff4d4d';
  ctx.beginPath(); ctx.arc(-wingSpan / 2, -dihedral, Math.max(2.4, size * 0.014), 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#3ddc74';
  ctx.beginPath(); ctx.arc(wingSpan / 2, -dihedral, Math.max(2.4, size * 0.014), 0, Math.PI * 2); ctx.fill();
  if (blink) {
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath(); ctx.arc(0, tailY + size * 0.02, Math.max(2.6, size * 0.016), 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function wingPath(ctx, leftX, tipLift, rightX, tipLiftR, chord) {
  const rootY = chord * 0.055;
  ctx.beginPath();
  ctx.moveTo(leftX, -tipLift);
  ctx.lineTo(-chord * 0.075, -chord * 0.035);
  ctx.lineTo(chord * 0.075, -chord * 0.035);
  ctx.lineTo(rightX, -tipLiftR);
  ctx.lineTo(rightX, -tipLiftR + chord * 0.075);
  ctx.lineTo(chord * 0.075, rootY);
  ctx.lineTo(-chord * 0.075, rootY);
  ctx.lineTo(leftX, -tipLift + chord * 0.075);
  ctx.closePath();
}

function drawPropDisc(ctx, x, y, radius, state) {
  if (state.throttle < 0.02 && state.speedKt < 3) {
    // Parked blade, vertical.
    ctx.strokeStyle = '#22262c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, y - radius);
    ctx.lineTo(x, y + radius);
    ctx.stroke();
    return;
  }
  ctx.save();
  ctx.fillStyle = 'rgba(30,34,40,0.16)';
  ctx.beginPath();
  ctx.ellipse(x, y, radius, radius * 0.92, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(30,34,40,0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(x, y, radius, radius * 0.92, 0, 0, Math.PI * 2);
  ctx.stroke();
  const a = state.propAngle;
  ctx.strokeStyle = 'rgba(24,27,32,0.55)';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(x - Math.cos(a) * radius, y - Math.sin(a) * radius * 0.92);
  ctx.lineTo(x + Math.cos(a) * radius, y + Math.sin(a) * radius * 0.92);
  ctx.stroke();
  ctx.restore();
}

export function shade(hex, factor) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) * factor));
  const g = Math.min(255, Math.round(((n >> 8) & 255) * factor));
  const b = Math.min(255, Math.round((n & 255) * factor));
  return `rgb(${r},${g},${b})`;
}

// Traffic: simple distant aeroplanes on set circuits, drawn as silhouettes
// with strobes so the sky feels shared.
export function trafficPositions(timeSec) {
  const circuits = [
    { cx: 11800, cz: 11200, r: 3400, alt: 950, speed: 0.021, phase: 0.4 },
    { cx: 4200, cz: 3600, r: 2600, alt: 620, speed: -0.026, phase: 2.1 },
    { cx: 19800, cz: 16400, r: 2200, alt: 780, speed: 0.03, phase: 4.0 },
    { cx: 7200, cz: 17800, r: 2400, alt: 1250, speed: -0.019, phase: 1.2 },
    { cx: 14200, cz: 20800, r: 2000, alt: 2100, speed: 0.024, phase: 5.3 },
    { cx: 3000, cz: 12800, r: 2300, alt: 700, speed: 0.028, phase: 3.0 },
  ];
  return circuits.map((c, i) => {
    const a = c.phase + timeSec * c.speed;
    return {
      x: c.cx + Math.cos(a) * c.r,
      z: c.cz + Math.sin(a) * c.r,
      alt: c.alt + Math.sin(timeSec * 0.3 + i) * 40,
      heading: ((Math.atan2(-Math.sin(a) * Math.sign(c.speed),
        Math.cos(a) * Math.sign(c.speed)) * 180 / Math.PI) + 360) % 360,
    };
  });
}

function drawTraffic(ctx, cam, timeSec) {
  for (const t of trafficPositions(timeSec)) {
    const p = project(cam, t.x, t.z, t.alt);
    if (!p || p.depth > 9000) continue;
    const w = Math.max(3, 13 * p.scale);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.fillStyle = 'rgba(32,42,54,0.88)';
    ctx.beginPath();
    ctx.moveTo(-w, 0);
    ctx.lineTo(-w * 0.14, -w * 0.10);
    ctx.lineTo(w * 0.14, -w * 0.10);
    ctx.lineTo(w, 0);
    ctx.lineTo(w * 0.14, w * 0.12);
    ctx.lineTo(-w * 0.14, w * 0.12);
    ctx.closePath();
    ctx.fill();
    if (Math.sin(timeSec * 4.4 + t.x) > 0.6) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(1.4, w * 0.09), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

// Full scene pass.
export function drawScene(ctx, state, width, height, timeSec) {
  const cam = makeCamera(state, width, height);
  drawSky(ctx, cam, state.weather, timeSec);
  drawTerrain(ctx, cam, state.weather);
  for (const field of AIRFIELDS) {
    if (Math.hypot(field.x - cam.x, field.z - cam.z) < 11000) {
      drawRunway(ctx, cam, field, state.weather, timeSec);
    }
  }
  drawProps(ctx, cam, state.weather, timeSec);
  drawRings(ctx, cam, state, timeSec);
  drawTraffic(ctx, cam, timeSec);
  drawLandmarkLabels(ctx, cam);
  drawClouds(ctx, cam, state.weather, timeSec);
  // Ground shadow: a soft ellipse that tightens as you descend.
  const ground = terrainHeight(state.x, state.z);
  const agl = Math.max(0, state.alt - ground);
  const shadow = project(cam, state.x + agl * 0.22, state.z - agl * 0.1, ground + 0.5);
  if (shadow && agl < 900) {
    ctx.save();
    ctx.fillStyle = `rgba(12,20,28,${Math.max(0.05, 0.34 - agl / 2600)})`;
    ctx.beginPath();
    ctx.ellipse(shadow.x, shadow.y, Math.max(6, 15 * shadow.scale),
      Math.max(2.4, 5.4 * shadow.scale), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  drawAircraft(ctx, state, width, height, timeSec);
  return cam;
}
