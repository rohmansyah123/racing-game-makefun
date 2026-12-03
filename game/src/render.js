// Drawing: a pre-rendered track layer (grass, asphalt, kerbs, start line,
// trees), then the moving parts each frame — skid marks, dust, the cars —
// and the interface: lap, speed, times, position, minimap, countdown,
// menu and results. The interface is kept at the edges so the road stays clear.
import { CAR, RACE, VIEW } from './config.js';
import { formatTime, PHASE, positionOf, standings } from './race.js';
import { createRandom } from './random.js';

export const SCREEN = {
  MENU: 'menu',
  COUNTDOWN: 'countdown',
  PLAY: 'play',
  PAUSED: 'paused',
  RESULTS: 'results',
};

const GRASS_A = '#3f8f3a';
const GRASS_B = '#377f33';
const ASPHALT = '#3a3d44';
const EDGE = '#f2f2e8';

/** A rounded rectangle path, for car bodies and buttons. */
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function createRenderer(canvas, track) {
  const ctx = canvas.getContext('2d');
  canvas.width = VIEW.width;
  canvas.height = VIEW.height;
  const ground = paintGround(track);
  const skids = [];
  const dust = [];
  let lastLapShown = 0;

  /** The static world, painted once to an offscreen canvas. */
  function paintGround(track) {
    const layer = document.createElement('canvas');
    layer.width = VIEW.width;
    layer.height = VIEW.height;
    const g = layer.getContext('2d');
    const random = createRandom(20261203);

    // Grass with a soft sunset tint at the edges.
    const sky = g.createRadialGradient(640, 400, 100, 640, 400, 900);
    sky.addColorStop(0, GRASS_A);
    sky.addColorStop(1, '#2c6e2b');
    g.fillStyle = sky;
    g.fillRect(0, 0, VIEW.width, VIEW.height);
    for (let i = 0; i < 2600; i += 1) {
      g.fillStyle = random.next() < 0.5 ? GRASS_B : '#479a41';
      g.globalAlpha = 0.25 + random.next() * 0.3;
      const x = random.next() * VIEW.width;
      const y = random.next() * VIEW.height;
      g.fillRect(x, y, 3, 3);
    }
    g.globalAlpha = 1;

    // Trees and bushes, kept clear of the asphalt.
    for (let i = 0; i < 46; i += 1) {
      const x = 30 + random.next() * (VIEW.width - 60);
      const y = 30 + random.next() * (VIEW.height - 60);
      const near = track.nearest(x, y);
      if (near.distance < track.halfWidth + 46) continue;
      const r = 10 + random.next() * 14;
      g.fillStyle = 'rgba(0,0,0,0.18)';
      g.beginPath();
      g.ellipse(x + 4, y + 5, r, r * 0.7, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = random.next() < 0.5 ? '#2b6b2f' : '#35853a';
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#4caf50';
      g.beginPath();
      g.arc(x - r * 0.3, y - r * 0.3, r * 0.55, 0, Math.PI * 2);
      g.fill();
    }

    // Asphalt: a thick stroke along the centre line, then its edges.
    strokePath(g, track, (track.halfWidth + 7) * 2, '#23262b');
    strokePath(g, track, track.halfWidth * 2, ASPHALT);
    strokePath(g, track, (track.halfWidth - 3) * 2, EDGE);
    strokePath(g, track, (track.halfWidth - 6) * 2, ASPHALT);
    // Centre dashes.
    g.strokeStyle = '#e8c33c';
    g.setLineDash([22, 26]);
    strokePath(g, track, 3, '#e8c33c');
    g.setLineDash([]);
    // Red and white kerbs on the sharp corners only.
    for (let i = 0; i < track.count; i += 6) {
      const turn = Math.abs(track.curvatureAt(i, 6));
      if (turn < 0.55) continue;
      const red = Math.floor(i / 6) % 2 === 0;
      const [x, y] = track.samples[i];
      const [nx, ny] = track.normal[i];
      g.strokeStyle = red ? '#d23b2e' : '#f5f2e8';
      g.lineWidth = 7;
      g.beginPath();
      g.moveTo(x + nx * (track.halfWidth - 2), y + ny * (track.halfWidth - 2));
      g.lineTo(x + nx * (track.halfWidth + 4), y + ny * (track.halfWidth + 4));
      g.stroke();
    }
    // Chequered start/finish line across the road at sample 0.
    const [sx, sy] = track.samples[0];
    const [snx, sny] = track.normal[0];
    const [stx, sty] = track.tangent[0];
    const rows = 2;
    const cols = 8;
    const cell = (track.halfWidth * 2) / cols;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const black = (r + c) % 2 === 0;
        g.fillStyle = black ? '#141414' : '#ffffff';
        const along = (r - rows / 2) * 7;
        const across = -track.halfWidth + c * cell;
        const cx = sx + stx * along + snx * across;
        const cy = sy + sty * along + sny * across;
        g.save();
        g.translate(cx, cy);
        g.rotate(Math.atan2(sty, stx));
        g.fillRect(-3.5, 0, 7, cell + 1);
        g.restore();
      }
    }
    return layer;
  }

  /** Stroke the centre line as a closed path at the given line width. */
  function strokePath(g, track, width, color) {
    g.beginPath();
    g.moveTo(track.samples[0][0], track.samples[0][1]);
    for (let i = 1; i < track.count; i += 1) g.lineTo(track.samples[i][0], track.samples[i][1]);
    g.closePath();
    g.strokeStyle = color;
    g.lineWidth = width;
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.stroke();
  }

  function drawCar(car) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    // Soft shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(2, 3, CAR.length / 2 + 2, CAR.width / 2 + 2, 0, 0, Math.PI * 2);
    ctx.fill();
    // Body.
    ctx.fillStyle = car.color;
    roundRect(ctx, -CAR.length / 2, -CAR.width / 2, CAR.length, CAR.width, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Nose stripe and windshield.
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(CAR.length / 2 - 7, -CAR.width / 2 + 3, 4, CAR.width - 6);
    ctx.fillStyle = '#1c2733';
    roundRect(ctx, -2, -CAR.width / 2 + 3, 11, CAR.width - 6, 3);
    ctx.fill();
    // Roof and rear window.
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    roundRect(ctx, -CAR.length / 2 + 5, -CAR.width / 2 + 4, 8, CAR.width - 8, 3);
    ctx.fill();
    // Number on the roof, readable from above.
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(car.number), -CAR.length / 2 + 15, 0);
    // Headlights.
    ctx.fillStyle = '#ffe9a8';
    ctx.fillRect(CAR.length / 2 - 2, -CAR.width / 2 + 1, 2, 4);
    ctx.fillRect(CAR.length / 2 - 2, CAR.width / 2 - 5, 2, 4);
    ctx.restore();
    // Player marker: a small chevron above the player's car.
    if (car.isPlayer) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(car.x, car.y - 30);
      ctx.lineTo(car.x - 7, car.y - 40);
      ctx.lineTo(car.x + 7, car.y - 40);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawHud(race, bestMs) {
    const player = race.player;
    const lap = Math.min(player.lap + 1, RACE.laps);
    ctx.save();
    // Top bar.
    ctx.fillStyle = 'rgba(10,14,20,0.72)';
    roundRect(ctx, 12, 12, 360, 64, 10);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText(`LAP ${lap}/${RACE.laps}`, 28, 40);
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillStyle = '#ffd166';
    ctx.fillText(`P${positionOf(race, player)} / ${race.cars.length}`, 28, 64);
    ctx.fillStyle = '#ffffff';
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillText(`Lap ${formatTime(race.time * 1000 - race.lapStartTime)}`, 150, 40);
    ctx.fillStyle = '#9fd8ff';
    ctx.fillText(`Best ${formatTime(bestMs)}`, 150, 64);

    // Speed readout, big and bottom-left, off the road.
    const kmh = Math.round(Math.abs(player.speed) * 0.42);
    ctx.fillStyle = 'rgba(10,14,20,0.72)';
    roundRect(ctx, 12, VIEW.height - 92, 210, 80, 10);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.fillText(String(kmh), 28, VIEW.height - 34);
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillStyle = '#ffd166';
    ctx.fillText('km/h', 118, VIEW.height - 34);
    ctx.fillStyle = player.offRoad ? '#ff8a7a' : '#9fd8ff';
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText(player.offRoad ? 'OFF TRACK — SLOW' : 'EMBER LOOP', 28, VIEW.height - 20);

    // Minimap, bottom-right.
    const mapW = 190;
    const mapH = 118;
    const mapX = VIEW.width - mapW - 12;
    const mapY = VIEW.height - mapH - 12;
    ctx.fillStyle = 'rgba(10,14,20,0.72)';
    roundRect(ctx, mapX, mapY, mapW, mapH, 10);
    ctx.fill();
    const scale = Math.min((mapW - 24) / VIEW.width, (mapH - 24) / VIEW.height);
    const ox = mapX + 12 + (mapW - 24 - VIEW.width * scale) / 2;
    const oy = mapY + 12 + (mapH - 24 - VIEW.height * scale) / 2;
    ctx.strokeStyle = '#8a8f98';
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let i = 0; i < track.count; i += 1) {
      const px = ox + track.samples[i][0] * scale;
      const py = oy + track.samples[i][1] * scale;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
    for (const car of race.cars) {
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.arc(ox + car.x * scale, oy + car.y * scale, car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      if (car.isPlayer) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawCountdown(race) {
    const shown = race.countdownShown;
    const text = shown > 0 ? String(shown) : 'GO!';
    const scale = shown > 0 ? 1 + (race.countdown % 1) * 0.15 : 1.4;
    ctx.save();
    ctx.translate(VIEW.width / 2, VIEW.height / 2 - 40);
    ctx.scale(scale, scale);
    ctx.font = 'bold 110px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 10;
    ctx.strokeStyle = 'rgba(0,0,0,0.65)';
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = shown > 0 ? '#ffd166' : '#7bc043';
    ctx.fillText(text, 0, 0);
    ctx.restore();
    ctx.save();
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('Hold W / ↑ to launch — brake early for the hairpin', VIEW.width / 2, VIEW.height / 2 + 60);
    ctx.restore();
  }

  function drawMenu(race, bestMs) {
    ctx.save();
    ctx.fillStyle = 'rgba(8,10,16,0.55)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd166';
    ctx.font = 'bold 84px system-ui, sans-serif';
    ctx.fillText('SUNSET SPRINT', VIEW.width / 2, 210);
    ctx.fillStyle = '#ffffff';
    ctx.font = '26px system-ui, sans-serif';
    ctx.fillText('Ember Loop · 3 laps · 4 cars · one hairpin that bites', VIEW.width / 2, 262);
    ctx.font = '19px system-ui, sans-serif';
    ctx.fillStyle = '#dfe6ee';
    ctx.fillText('W / ↑ accelerate · S / ↓ brake & reverse · A D / ← → steer · P pause · M mute', VIEW.width / 2, 320);
    if (bestMs > 0) {
      ctx.fillStyle = '#9fd8ff';
      ctx.fillText(`Your best lap: ${formatTime(bestMs)}`, VIEW.width / 2, 352);
    }
    // Start button.
    const bx = VIEW.width / 2 - 130;
    const by = 400;
    ctx.fillStyle = '#ff5a3c';
    roundRect(ctx, bx, by, 260, 64, 12);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 28px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('START RACE', VIEW.width / 2, by + 33);
    ctx.textBaseline = 'alphabetic';
    ctx.restore();
    return { x: bx, y: by, w: 260, h: 64 };
  }

  function drawResults(race) {
    const order = standings(race);
    ctx.save();
    ctx.fillStyle = 'rgba(8,10,16,0.72)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd166';
    ctx.font = 'bold 56px system-ui, sans-serif';
    const playerPlace = order.indexOf(race.player) + 1;
    ctx.fillText(playerPlace === 1 ? 'YOU WIN THE SPRINT!' : `FINISHED P${playerPlace}`, VIEW.width / 2, 130);
    ctx.font = '20px system-ui, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('Ember Loop · 3 laps', VIEW.width / 2, 168);
    const tableX = VIEW.width / 2 - 260;
    let y = 230;
    ctx.textAlign = 'left';
    for (let i = 0; i < order.length; i += 1) {
      const car = order[i];
      const time = car.finished ? formatTime(car.finishTime * 1000) : 'DNF';
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.03)';
      roundRect(ctx, tableX, y - 28, 520, 44, 8);
      ctx.fill();
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.arc(tableX + 30, y - 6, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.fillText(`${i + 1}.  ${car.name}  #${car.number}`, tableX + 52, y);
      ctx.textAlign = 'right';
      ctx.fillText(time, tableX + 500, y);
      ctx.textAlign = 'left';
      y += 56;
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = '#9fd8ff';
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillText(`Best lap ${formatTime(race.bestLapMs)}   ·   Last lap ${formatTime(race.lastLapMs)}`, VIEW.width / 2, y + 8);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText('Press R or click to race again', VIEW.width / 2, y + 52);
    ctx.restore();
  }

  function drawPaused() {
    ctx.save();
    ctx.fillStyle = 'rgba(8,10,16,0.6)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 56px system-ui, sans-serif';
    ctx.fillText('PAUSED', VIEW.width / 2, VIEW.height / 2 - 10);
    ctx.font = '20px system-ui, sans-serif';
    ctx.fillText('Press P or click to continue', VIEW.width / 2, VIEW.height / 2 + 34);
    ctx.restore();
  }

  return {
    startButton: null,
    /** Paint one frame. `screen` is one of SCREEN; `flash` is a transient centre message. */
    draw(race, screen, bestMs, flash) {
      ctx.drawImage(ground, 0, 0);
      // Skid marks left by drifting cars, fading over a few seconds.
      for (let i = skids.length - 1; i >= 0; i -= 1) {
        const mark = skids[i];
        mark.life -= 1 / 60;
        if (mark.life <= 0) {
          skids.splice(i, 1);
          continue;
        }
        ctx.strokeStyle = `rgba(20,20,20,${Math.min(0.55, mark.life * 0.3)})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(mark.x1, mark.y1);
        ctx.lineTo(mark.x2, mark.y2);
        ctx.stroke();
      }
      // Dust puffs.
      for (let i = dust.length - 1; i >= 0; i -= 1) {
        const puff = dust[i];
        puff.life -= 1 / 60;
        puff.x += puff.vx / 60;
        puff.y += puff.vy / 60;
        puff.r += 0.5;
        if (puff.life <= 0) {
          dust.splice(i, 1);
          continue;
        }
        ctx.fillStyle = `rgba(190,170,130,${puff.life * 0.35})`;
        ctx.beginPath();
        ctx.arc(puff.x, puff.y, puff.r, 0, Math.PI * 2);
        ctx.fill();
      }
      // Record fresh marks and dust from this frame's car states.
      for (const car of race.cars) {
        const rearX = car.x - Math.cos(car.angle) * (CAR.length / 2 - 2);
        const rearY = car.y - Math.sin(car.angle) * (CAR.length / 2 - 2);
        const sideX = -Math.sin(car.angle);
        const sideY = Math.cos(car.angle);
        if (car.skidding) {
          for (const s of [-6, 6]) {
            skids.push({
              x1: rearX + sideX * s, y1: rearY + sideY * s,
              x2: rearX + sideX * s - car.vx * 0.03, y2: rearY + sideY * s - car.vy * 0.03,
              life: 3.5,
            });
          }
        }
        if (car.offRoad && Math.abs(car.speed) > 60) {
          dust.push({ x: rearX, y: rearY, vx: -car.vx * 0.2, vy: -car.vy * 0.2, r: 4, life: 0.7 });
        }
      }
      if (skids.length > 900) skids.splice(0, skids.length - 900);
      if (dust.length > 200) dust.splice(0, dust.length - 200);

      for (const car of race.cars) drawCar(car);

      if (screen === SCREEN.PLAY || screen === SCREEN.COUNTDOWN || screen === SCREEN.PAUSED) {
        drawHud(race, bestMs);
      }
      if (flash && race.time < race.messageUntil && (screen === SCREEN.PLAY || screen === SCREEN.COUNTDOWN)) {
        ctx.save();
        ctx.font = 'bold 44px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 8;
        ctx.strokeStyle = 'rgba(0,0,0,0.6)';
        ctx.strokeText(flash, VIEW.width / 2, 170);
        ctx.fillStyle = '#ffd166';
        ctx.fillText(flash, VIEW.width / 2, 170);
        ctx.restore();
      }
      if (screen === SCREEN.COUNTDOWN) drawCountdown(race);
      else if (screen === SCREEN.MENU) this.startButton = drawMenu(race, bestMs);
      else if (screen === SCREEN.RESULTS) drawResults(race);
      else if (screen === SCREEN.PAUSED) drawPaused();
      if (race.player && race.player.lap + 1 !== lastLapShown && race.phase === PHASE.RACING) {
        lastLapShown = race.player.lap + 1;
      }
    },
  };
}
