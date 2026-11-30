// SENJA DUEL — canvas rendering.
//
// Everything is drawn in code: dusk sky, market skyline, paper lanterns,
// wooden rooftop floor with batik trim, two procedural fighters, particles,
// HUD and every screen (title, select, how-to, results, pause). No external
// assets, no network. drawFrame is the only export the game loop needs.

import { CANVAS_W, CANVAS_H, GROUND_Y, MAX_HP, MAX_METER, SUPER_COST } from './config.js';
import { FIGHTERS, PALETTES, LADDER, TRIALS } from './fighters.js';
import { moveTotalFrames } from './config.js';

const CREAM = '#fff3d6';
const GOLD = '#f5c451';
const INK = '#241534';
const TEAL = '#1fb6c9';
const RED = '#e8491d';
const CHARACTER_SCALE = 1;

/** Polyline path through points (closed when asked). */
function path(ctx, points, close = true) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i][0], points[i][1]);
  if (close) ctx.closePath();
}

/** Filled (and optionally stroked) polygon. */
function polygon(ctx, points, fill, stroke = null, width = 1) {
  path(ctx, points);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

/** Polyline stroke. */
function line(ctx, points, color, width = 2) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i][0], points[i][1]);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
}

/** Filled (and optionally stroked) ellipse. */
function ellipse(ctx, x, y, rx, ry, fill, stroke = null, width = 1) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

/** Rounded-rectangle path. */
function roundedPath(ctx, x, y, w, h, radius = 12) {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Panel: filled rounded rect with a soft border. */
function panel(ctx, x, y, w, h, fill = '#251c35', stroke = '#bb8b60', r = 14) {
  roundedPath(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

/** Text with font shorthand. */
function text(ctx, value, x, y, size = 24, color = CREAM, align = 'left', serif = false, weight = 800) {
  ctx.font = `${weight} ${size}px ${serif ? 'Georgia, "Times New Roman", serif' : 'system-ui, -apple-system, "Segoe UI", sans-serif'}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(String(value), x, y);
}

/** Text shrunk to fit a width (never enlarged). */
function fitText(ctx, value, x, y, size, width, color, align = 'center', serif = false) {
  let s = size;
  ctx.font = `800 ${s}px ${serif ? 'Georgia, serif' : 'system-ui, sans-serif'}`;
  while (s > 10 && ctx.measureText(String(value)).width > width) {
    s -= 2;
    ctx.font = `800 ${s}px ${serif ? 'Georgia, serif' : 'system-ui, sans-serif'}`;
  }
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(String(value), x, y);
}

/** Radial glow dot. */
function glow(ctx, x, y, radius, color, alpha = 1) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

/* ---------------- Backdrop: dusk sky, skyline, lanterns, stalls, floor ---------------- */

/** Low dusk sun with a warm halo. */
function drawSun(ctx, t) {
  const x = 640 + Math.sin(t * 0.002) * 8;
  const y = 268;
  glow(ctx, x, y, 150, 'rgba(255, 150, 60, 0.55)', 0.9);
  ctx.beginPath();
  ctx.arc(x, y, 58, 0, Math.PI * 2);
  ctx.fillStyle = '#ffb347';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y, 44, 0, Math.PI * 2);
  ctx.fillStyle = '#ffd98a';
  ctx.fill();
}

/** Mosque dome + minarets silhouette, drawn at (x, baseline) with scale. */
function drawMosque(ctx, x, baseline, scale, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, baseline - 92 * scale, 46 * scale, Math.PI, 0);
  ctx.fill();
  ctx.fillRect(x - 46 * scale, baseline - 92 * scale, 92 * scale, 92 * scale);
  ctx.fillRect(x - 3 * scale, baseline - 128 * scale, 6 * scale, 40 * scale);
  ctx.beginPath();
  ctx.arc(x, baseline - 128 * scale, 5 * scale, 0, Math.PI * 2);
  ctx.fill();
  for (const dx of [-78, 78]) {
    ctx.fillRect(x + dx * scale - 5 * scale, baseline - 150 * scale, 10 * scale, 150 * scale);
    ctx.beginPath();
    ctx.moveTo(x + dx * scale - 9 * scale, baseline - 150 * scale);
    ctx.lineTo(x + dx * scale, baseline - 172 * scale);
    ctx.lineTo(x + dx * scale + 9 * scale, baseline - 150 * scale);
    ctx.closePath();
    ctx.fill();
  }
}

/** Rooftop skyline layer (0 = far, 1 = near). */
function drawSkyline(ctx, t, layer) {
  const base = layer === 0 ? 470 : 520;
  const color = layer === 0 ? '#3a2350' : '#2a183c';
  const drift = Math.sin(t * 0.001 + layer) * 4;
  ctx.fillStyle = color;
  let x = -20 + drift;
  const heights = layer === 0
    ? [70, 110, 84, 130, 96, 120, 76, 140, 90, 112, 80]
    : [50, 78, 60, 92, 66, 84, 56, 96, 64, 80, 58];
  for (const h of heights) {
    const w = 104;
    ctx.fillRect(x, base - h, w, h + 200);
    // Water tank / antenna details on some roofs.
    if (h > 100) {
      ctx.fillRect(x + 18, base - h - 18, 26, 18);
      ctx.fillRect(x + 70, base - h - 30, 4, 30);
    }
    x += w + 14;
  }
  if (layer === 0) drawMosque(ctx, 1060, base, 0.9, color);
  if (layer === 1) drawMosque(ctx, 220, base, 0.6, color);
}

/** One glowing paper lantern, swaying gently. */
function drawLantern(ctx, x, y, size, color, sway = 0, lit = true) {
  const sx = x + Math.sin(sway) * 4;
  ctx.save();
  ctx.translate(sx, y);
  if (lit) glow(ctx, 0, 0, size * 1.9, color, 0.5);
  ctx.fillStyle = '#3a2a1a';
  ctx.fillRect(-2, -size - 8, 4, 10);
  ctx.beginPath();
  ctx.ellipse(0, 0, size * 0.62, size, 0, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = 'rgba(60,20,10,0.55)';
  ctx.lineWidth = 2;
  for (const dy of [-size * 0.5, 0, size * 0.5]) {
    ctx.beginPath();
    ctx.ellipse(0, dy, size * 0.58, 3, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#3a2a1a';
  ctx.fillRect(-2, size - 2, 4, 8);
  ctx.fillStyle = '#ffd98a';
  ctx.fillRect(-8, size + 6, 16, 4);
  ctx.restore();
}

/** Strings of lanterns across the top of the arena. */
function drawLanterns(ctx, t) {
  const colors = ['#ff5a3c', '#ffb347', '#ff7a6e', '#ffd98a', '#ff5a3c', '#ffb347'];
  ctx.strokeStyle = '#1c1026';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 96);
  ctx.quadraticCurveTo(640, 150, 1280, 96);
  ctx.stroke();
  for (let i = 0; i < 12; i += 1) {
    const x = 60 + i * 106;
    const sag = 96 + Math.sin((x / 1280) * Math.PI) * 42;
    drawLantern(ctx, x, sag + 26, 15, colors[i % colors.length], t * 0.03 + i);
  }
}

/** A market stall: striped awning, crates, fruit piles. */
function drawStall(ctx, x, y, w, awning, fruit) {
  // Legs + counter.
  ctx.fillStyle = '#5a3a22';
  ctx.fillRect(x + 8, y - 66, 10, 66);
  ctx.fillRect(x + w - 18, y - 66, 10, 66);
  ctx.fillRect(x, y - 66, w, 12);
  ctx.fillStyle = '#7a4a2a';
  ctx.fillRect(x - 6, y - 54, w + 12, 54);
  // Striped awning.
  for (let i = 0; i < 6; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? awning : '#fff3d6';
    ctx.fillRect(x - 10 + (i * (w + 20)) / 6, y - 108, (w + 20) / 6, 42);
  }
  ctx.fillStyle = '#3a2412';
  ctx.fillRect(x - 10, y - 66, w + 20, 5);
  // Fruit piles.
  const fruits = [fruit, '#ffb347', '#ff5a3c'];
  for (let i = 0; i < 3; i += 1) {
    ctx.fillStyle = fruits[i % fruits.length];
    for (let j = 0; j < 4; j += 1) {
      ctx.beginPath();
      ctx.arc(x + 24 + i * 52 + j * 9, y - 72 - (j % 2) * 8, 8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** Crates and stalls lining the back of the rooftop. */
function drawStalls(ctx, t) {
  drawStall(ctx, 60, 600, 210, '#c94f43', '#7ec850');
  drawStall(ctx, 1010, 600, 210, '#2a7a8c', '#ff8a3c');
  // Crates.
  ctx.fillStyle = '#8a5a30';
  ctx.fillRect(330, 556, 52, 44);
  ctx.fillRect(392, 568, 44, 32);
  ctx.strokeStyle = '#5a3a22';
  ctx.lineWidth = 2;
  ctx.strokeRect(330, 556, 52, 44);
  ctx.strokeRect(392, 568, 44, 32);
  // A sleepy cat on a crate (tiny, warm detail).
  ctx.fillStyle = '#2a2a33';
  ctx.beginPath();
  ctx.ellipse(356, 552, 16, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(344, 546);
  ctx.lineTo(348, 538);
  ctx.lineTo(352, 546);
  ctx.closePath();
  ctx.fill();
}

/** Batik border strip: repeating diamond + dot motif. */
function drawBatik(ctx, y, height) {
  ctx.fillStyle = '#1c1026';
  ctx.fillRect(0, y, CANVAS_W, height);
  ctx.fillStyle = GOLD;
  for (let x = 12; x < CANVAS_W; x += 42) {
    ctx.save();
    ctx.translate(x, y + height / 2);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-7, -7, 14, 14);
    ctx.restore();
    ctx.beginPath();
    ctx.arc(x + 21, y + height / 2, 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Wooden rooftop floor with plank seams. */
function drawFloor(ctx) {
  const grad = ctx.createLinearGradient(0, GROUND_Y, 0, CANVAS_H);
  grad.addColorStop(0, '#6a4526');
  grad.addColorStop(1, '#3a2412');
  ctx.fillStyle = grad;
  ctx.fillRect(0, GROUND_Y, CANVAS_W, CANVAS_H - GROUND_Y);
  ctx.strokeStyle = 'rgba(20,10,4,0.5)';
  ctx.lineWidth = 2;
  for (let y = GROUND_Y + 18; y < CANVAS_H; y += 22) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(CANVAS_W, y);
    ctx.stroke();
  }
  for (let x = 90; x < CANVAS_W; x += 170) {
    ctx.beginPath();
    ctx.moveTo(x, GROUND_Y);
    ctx.lineTo(x - 24, CANVAS_H);
    ctx.stroke();
  }
  drawBatik(ctx, CANVAS_H - 26, 26);
}

/** Full backdrop, drawn before the fighters. */
function drawBackdrop(ctx, t) {
  const sky = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
  sky.addColorStop(0, '#2a1740');
  sky.addColorStop(0.55, '#7a2d55');
  sky.addColorStop(0.85, '#ff7a2f');
  sky.addColorStop(1, '#ffb347');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, CANVAS_W, GROUND_Y + 2);
  drawSun(ctx, t);
  drawSkyline(ctx, t, 0);
  drawSkyline(ctx, t, 1);
  drawLanterns(ctx, t);
  drawStalls(ctx, t);
  drawFloor(ctx);
}

/* ---------------- Fighters: procedural poses ---------------- */

/** Palette colors for a fighter state (body/trim/skin/hair). */
function fighterColors(fighter) {
  const palette = PALETTES[fighter.id]?.[fighter.palette] ?? PALETTES[fighter.id][0];
  const def = FIGHTERS[fighter.id];
  return {
    body: palette.body,
    trim: palette.trim,
    skin: '#e8b98a',
    hair: fighter.id === 'raka' ? '#241a12' : '#1c2a3a',
    accent: def.color,
    headband: fighter.id === 'raka' ? '#ffd98a' : '#b7f4ef',
  };
}

/** Current move def of a fighter, or null. */
function currentMove(fighter) {
  return fighter.currentMove ?? null;
}

/** Move kind of the fighter's current move ('idle' when none). */
function moveKind(fighter) {
  return fighter.currentMove ? fighter.currentMove.kind : 'idle';
}

/**
 * Joint layout for a fighter, from its state and current move. Returns
 * points in canvas space: hip, shoulder, head, front/back feet and hands,
 * plus lean (degrees) and crouch amount. facing flips the x offsets.
 */
function poseFor(fighter, t) {
  const f = fighter.facing;
  const x = fighter.x;
  const y = fighter.y;

  // Match the low, wide knockdown hurtbox with a lying body pose.
  if (fighter.state === 'down') {
    return {
      hip: [x - f * 12, y - 10],
      shoulder: [x + f * 12, y - 14],
      head: [x + f * 32, y - 16],
      frontFoot: [x - f * 44, y - 3],
      backFoot: [x - f * 35, y - 7],
      frontHand: [x + f * 24, y - 4],
      backHand: [x + f * 6, y - 5],
      lean: 0,
      crouch: 1,
    };
  }

  const bob = fighter.state === 'idle' ? Math.sin(t * 0.09 + fighter.x) * 3 : 0;
  const walkSwing =
    fighter.state === 'walk' ? Math.sin(fighter.stateFrame * 0.4) * 16 : 0;
  const pose = {
    hip: [x, y - 72 + bob * 0.4],
    shoulder: [x, y - 108 + bob],
    head: [x + f * 4, y - 126 + bob],
    frontFoot: [x + f * 14 + walkSwing, y],
    backFoot: [x - f * 16 - walkSwing, y],
    frontHand: [x + f * 26, y - 96 + bob],
    backHand: [x - f * 18, y - 92 + bob],
    lean: 0,
    crouch: 0,
  };
  const move = currentMove(fighter);
  const kind = moveKind(fighter);
  if (fighter.state === 'crouch' || fighter.state === 'block') {
    pose.crouch = 1;
    pose.hip = [x, y - 46];
    pose.shoulder = [x, y - 78];
    pose.head = [x + f * 4, y - 94];
    pose.frontFoot = [x + f * 20, y];
    pose.backFoot = [x - f * 20, y];
  }
  if (fighter.state === 'jump') {
    pose.frontFoot = [x + f * 10, y - 26];
    pose.backFoot = [x - f * 12, y - 18];
    pose.hip = [x, y - 66];
  }
  if (fighter.state === 'block') {
    pose.frontHand = [x + f * 30, y - 100];
    pose.backHand = [x + f * 30, y - 78];
    pose.lean = -6 * f;
  }
  if (fighter.state === 'hit' || fighter.state === 'blockstun') {
    pose.lean = -16 * f;
    pose.frontHand = [x + f * 8, y - 130 + bob];
    pose.backHand = [x - f * 22, y - 110 + bob];
    pose.head = [x - f * 8, y - 126 + bob];
  }
  if (move && fighter.state === 'attack') {
    if (kind === 'strike' && move.button === 'light') {
      // Jab: front arm snaps straight out.
      pose.frontHand = [x + f * 78, y - 104 + bob];
      pose.backHand = [x - f * 10, y - 88 + bob];
      pose.lean = 6 * f;
    } else if (kind === 'strike') {
      // Cross: big twist, fist far out.
      pose.frontHand = [x + f * 92, y - 100 + bob];
      pose.backHand = [x - f * 30, y - 84 + bob];
      pose.lean = 12 * f;
      pose.shoulder = [x + f * 8, y - 108 + bob];
    } else if (kind === 'low') {
      // Sweep: low crouch, back leg extended along the floor.
      pose.crouch = 1;
      pose.hip = [x, y - 46];
      pose.shoulder = [x, y - 76];
      pose.head = [x + f * 6, y - 92];
      pose.backFoot = [x + f * 86, y - 6];
      pose.frontHand = [x + f * 20, y - 60];
      pose.backHand = [x - f * 26, y - 40];
      pose.lean = 10 * f;
    } else if (kind === 'launcher') {
      // Rising knee + uppercut.
      pose.frontFoot = [x + f * 16, y - 52];
      pose.frontHand = [x + f * 30, y - 152 + bob];
      pose.backHand = [x - f * 18, y - 90 + bob];
      pose.lean = -6 * f;
    } else if (kind === 'projectile') {
      // Both palms forward, orb forming between them.
      pose.frontHand = [x + f * 52, y - 104 + bob];
      pose.backHand = [x + f * 52, y - 88 + bob];
      pose.lean = 4 * f;
    } else if (kind === 'dash') {
      // Lunge: body low and forward, arms swept back.
      pose.lean = 18 * f;
      pose.frontFoot = [x + f * 34, y];
      pose.backFoot = [x - f * 30, y];
      pose.frontHand = [x - f * 10, y - 96 + bob];
      pose.backHand = [x - f * 28, y - 84 + bob];
    } else if (kind === 'air') {
      // Air kick: one leg driven toward the foe.
      pose.frontFoot = [x + f * 66, y - 78];
      pose.backFoot = [x - f * 10, y - 30];
      pose.frontHand = [x + f * 20, y - 110 + bob];
      pose.backHand = [x - f * 24, y - 92 + bob];
      pose.lean = 8 * f;
    }
  }
  if (fighter.state === 'throw') {
    pose.frontHand = [x + f * 58, y - 100 + bob];
    pose.backHand = [x + f * 58, y - 82 + bob];
    pose.lean = 8 * f;
  }
  if (fighter.state === 'super') {
    pose.frontHand = [x + f * 16, y - 158 + bob];
    pose.backHand = [x - f * 16, y - 158 + bob];
    pose.lean = -8 * f;
  }
  if (fighter.state === 'win') {
    pose.frontHand = [x + f * 10, y - 168 + Math.sin(t * 0.12) * 4];
    pose.backHand = [x - f * 20, y - 92 + bob];
    pose.lean = -4 * f;
  }
  if (fighter.state === 'ko') {
    pose.crouch = 1;
    pose.hip = [x, y - 30];
    pose.shoulder = [x - f * 6, y - 52];
    pose.head = [x - f * 10, y - 64];
    pose.frontFoot = [x + f * 22, y];
    pose.backFoot = [x - f * 24, y];
    pose.frontHand = [x + f * 12, y - 20];
    pose.backHand = [x - f * 16, y - 16];
  }
  return pose;
}

/** Draw one limb as a thick round-capped line. */
function drawLimb(ctx, points, width, color) {
  line(ctx, points, color, width);
}

/** Draw a fighter's head: face, hair, headband (Raka) or bun + fan (Kirana). */
function drawHead(ctx, fighter, pose, colors) {
  const [hx, hy] = pose.head;
  ctx.beginPath();
  ctx.arc(hx, hy, 15, 0, Math.PI * 2);
  ctx.fillStyle = colors.skin;
  ctx.fill();
  // Hair.
  ctx.beginPath();
  ctx.arc(hx - fighter.facing * 2, hy - 5, 14, Math.PI * 0.95, Math.PI * 2.05);
  ctx.fillStyle = colors.hair;
  ctx.fill();
  if (fighter.id === 'raka') {
    // Headband with trailing tails.
    ctx.fillStyle = colors.headband;
    ctx.fillRect(hx - 15, hy - 9, 30, 5);
    line(ctx, [[hx - 14, hy - 6], [hx - 26, hy + 2]], colors.headband, 3);
    line(ctx, [[hx - 14, hy - 4], [hx - 28, hy + 8]], colors.headband, 3);
  } else {
    // Hair bun + small fan held at the back hand side.
    ctx.beginPath();
    ctx.arc(hx - fighter.facing * 8, hy - 14, 7, 0, Math.PI * 2);
    ctx.fillStyle = colors.hair;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(hx - fighter.facing * 8, hy - 14, 3, 0, Math.PI * 2);
    ctx.fillStyle = colors.trim;
    ctx.fill();
  }
  // Eye.
  ctx.beginPath();
  ctx.arc(hx + fighter.facing * 7, hy - 1, 2, 0, Math.PI * 2);
  ctx.fillStyle = '#241534';
  ctx.fill();
}

/** Super aura: glowing ring + rising embers around the fighter. */
function drawAura(ctx, fighter, colors, t) {
  const cx = fighter.x;
  const cy = fighter.y - 80;
  glow(ctx, cx, cy, 90 + Math.sin(t * 0.15) * 10, colors.accent, 0.45);
  ctx.beginPath();
  ctx.arc(cx, cy, 52 + Math.sin(t * 0.15) * 6, 0, Math.PI * 2);
  ctx.strokeStyle = colors.trim;
  ctx.lineWidth = 3;
  ctx.stroke();
  for (let i = 0; i < 5; i += 1) {
    const a = (t * 0.05 + i * 1.26) % (Math.PI * 2);
    ctx.beginPath();
    ctx.arc(
      cx + Math.cos(a) * 46,
      cy + Math.sin(a) * 46 - ((t * 0.7 + i * 23) % 60),
      3, 0, Math.PI * 2,
    );
    ctx.fillStyle = colors.trim;
    ctx.fill();
  }
}

/** Draw one fighter (procedural vector character). */
function drawFighter(ctx, fighter, t) {
  const colors = fighterColors(fighter);
  const pose = poseFor(fighter, t);
  const whiten = fighter.state === 'hit';
  // Ground shadow.
  const shadowW = fighter.state === 'down' ? 62 : 40;
  ellipse(ctx, fighter.x, GROUND_Y + 10, shadowW, 7, 'rgba(10,5,15,0.45)');

  ctx.save();
  // Launched fighters spin upside-down.
  if (fighter.state === 'launched') {
    ctx.translate(fighter.x, fighter.y - 70);
    ctx.rotate(Math.PI * 0.85);
    ctx.translate(-fighter.x, -(fighter.y - 70));
  }
  if (fighter.state === 'super') drawAura(ctx, fighter, colors, t);

  // Legs.
  drawLimb(ctx, [pose.hip, [(pose.hip[0] + pose.frontFoot[0]) / 2, (pose.hip[1] + pose.frontFoot[1]) / 2 - 4], pose.frontFoot], 11, '#2a1c22');
  drawLimb(ctx, [pose.hip, [(pose.hip[0] + pose.backFoot[0]) / 2, (pose.hip[1] + pose.backFoot[1]) / 2 - 4], pose.backFoot], 11, '#241722');
  // Sash / belt.
  polygon(ctx, [
    [pose.hip[0] - 20, pose.hip[1] - 8],
    [pose.hip[0] + 20, pose.hip[1] - 8],
    [pose.hip[0] + 18, pose.hip[1] + 8],
    [pose.hip[0] - 18, pose.hip[1] + 8],
  ], colors.trim);
  // Torso (leaned by pose).
  const lean = pose.lean;
  polygon(ctx, [
    [pose.hip[0] - 19, pose.hip[1]],
    [pose.hip[0] + 19, pose.hip[1]],
    [pose.shoulder[0] + 17 + lean * 0.4, pose.shoulder[1]],
    [pose.shoulder[0] - 17 + lean * 0.4, pose.shoulder[1]],
  ], colors.body, colors.trim, 2);
  // Chest emblem: a small batik diamond.
  ctx.save();
  ctx.translate((pose.hip[0] + pose.shoulder[0]) / 2 + lean * 0.2, (pose.hip[1] + pose.shoulder[1]) / 2);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = colors.trim;
  ctx.fillRect(-6, -6, 12, 12);
  ctx.restore();
  // Arms (back arm first, then front arm).
  drawLimb(ctx, [pose.shoulder, [(pose.shoulder[0] + pose.backHand[0]) / 2, (pose.shoulder[1] + pose.backHand[1]) / 2], pose.backHand], 9, colors.body);
  drawLimb(ctx, [pose.shoulder, [(pose.shoulder[0] + pose.frontHand[0]) / 2, (pose.shoulder[1] + pose.frontHand[1]) / 2], pose.frontHand], 9, colors.body);
  // Fists.
  ctx.beginPath();
  ctx.arc(pose.frontHand[0], pose.frontHand[1], 8, 0, Math.PI * 2);
  ctx.fillStyle = colors.skin;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(pose.backHand[0], pose.backHand[1], 8, 0, Math.PI * 2);
  ctx.fillStyle = colors.skin;
  ctx.fill();
  // Kirana holds her fan in the front hand.
  if (fighter.id === 'kirana' && fighter.state !== 'down') {
    const [fx2, fy2] = pose.frontHand;
    ctx.save();
    ctx.translate(fx2, fy2);
    ctx.rotate(-0.5 * fighter.facing);
    for (let i = -2; i <= 2; i += 1) {
      line(ctx, [[0, 0], [i * 7, -26 - Math.abs(i) * -2]], colors.trim, 3);
    }
    ctx.beginPath();
    ctx.arc(0, -14, 16, Math.PI, 0);
    ctx.fillStyle = colors.accent;
    ctx.globalAlpha = 0.85;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.restore();
  }
  drawHead(ctx, fighter, pose, colors);
  // Hit flash: white overlay.
  if (whiten) {
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.arc(pose.head[0], pose.head[1], 16, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  // Projectile charge orb at the hands.
  const move = currentMove(fighter);
  if (
    move && move.kind === 'projectile' && fighter.state === 'attack' &&
    fighter.moveFrame >= move.startup - 4
  ) {
    const ox = (pose.frontHand[0] + pose.backHand[0]) / 2;
    const oy = (pose.frontHand[1] + pose.backHand[1]) / 2;
    glow(ctx, ox, oy, 34, colors.accent, 0.9);
    ctx.beginPath();
    ctx.arc(ox, oy, 13, 0, Math.PI * 2);
    ctx.fillStyle = '#fff3d6';
    ctx.fill();
  }
  ctx.restore();
}

/** Draw travelling projectiles (fireball / fan wave). */
function drawProjectiles(ctx, match, t) {
  for (const proj of match.projectiles) {
    if (!proj.alive) continue;
    const owner = proj.owner === 'p1' ? match.p1 : match.p2;
    const colors = fighterColors(owner);
    const wobble = Math.sin(t * 0.3 + proj.x * 0.05) * 4;
    glow(ctx, proj.x, proj.y + wobble, 42, colors.accent, 0.8);
    ctx.beginPath();
    ctx.arc(proj.x, proj.y + wobble, 16, 0, Math.PI * 2);
    ctx.fillStyle = colors.accent;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(proj.x - proj.vx * 0.6, proj.y + wobble, 10, 0, Math.PI * 2);
    ctx.fillStyle = '#fff3d6';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(proj.x - proj.vx * 1.4, proj.y + wobble, 6, 0, Math.PI * 2);
    ctx.fillStyle = colors.trim;
    ctx.fill();
  }
}

/* ---------------- Effects, HUD ---------------- */

/** Dust puff at a position (0-1 progress). */
function drawDust(ctx, x, y, progress, scale = 1, color = '#f3c58b') {
  const r = (6 + progress * 22) * scale;
  ctx.globalAlpha = 0.7 * (1 - progress);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.globalAlpha = 1;
}

/** One hit spark: star burst lines + core. */
function starBurst(ctx, spark, t) {
  const p = 1 - spark.life / spark.maxLife;
  const r = 10 + p * 34;
  ctx.save();
  ctx.translate(spark.x, spark.y);
  ctx.globalAlpha = Math.max(0, 1 - p);
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2 + spark.seed;
    line(ctx, [[0, 0], [Math.cos(a) * r, Math.sin(a) * r]], i % 2 ? '#ffd98a' : '#ffffff', 3);
  }
  ctx.beginPath();
  ctx.arc(0, 0, 8 - p * 4, 0, Math.PI * 2);
  ctx.fillStyle = '#fff3d6';
  ctx.fill();
  ctx.restore();
}

/** Particles and hit sparks from fx. */
function drawEffects(ctx, match, ui, fx, t) {
  if (!fx) return;
  for (const spark of fx.sparks ?? []) starBurst(ctx, spark, t);
  for (const dust of fx.dust ?? []) {
    drawDust(ctx, dust.x, dust.y, 1 - dust.life / dust.maxLife, dust.scale ?? 1);
  }
}

/** One round-win lantern pip. */
function lanternPip(ctx, x, y, won) {
  drawLantern(ctx, x, y, 9, won ? '#ffd98a' : '#5a4a66', 0, won);
}

/** Health + meter block for one fighter. side: 'left' | 'right'. */
function drawHealth(ctx, fighter, side, ui, t) {
  // Ghost bar: drains slowly toward the real HP after a hit.
  if (fighter._ghostHp === undefined) fighter._ghostHp = fighter.hp;
  if (fighter._ghostHp > fighter.hp) {
    fighter._ghostHp = Math.max(fighter.hp, fighter._ghostHp - 1.4);
  } else {
    fighter._ghostHp = fighter.hp;
  }
  const isLeft = side === 'left';
  const x = isLeft ? 36 : CANVAS_W - 36 - 460;
  const y = 30;
  const w = 460;
  const def = FIGHTERS[fighter.id];
  const palette = PALETTES[fighter.id]?.[fighter.palette] ?? PALETTES[fighter.id][0];
  // Name + title.
  text(ctx, def.name, x + (isLeft ? 0 : w), y - 2, 24, CREAM, isLeft ? 'left' : 'right');
  text(ctx, def.title, x + (isLeft ? 0 : w), y + 18, 12, GOLD, isLeft ? 'left' : 'right');
  // Round pips (lanterns).
  for (let i = 0; i < 2; i += 1) {
    lanternPip(ctx, x + (isLeft ? 120 + i * 26 : w - 120 - i * 26), y + 44, fighter.roundsWon > i);
  }
  // Health bar frame.
  const barY = y + 34;
  panel(ctx, x, barY, w, 22, '#1c1026', '#bb8b60', 6);
  const hpFrac = Math.max(0, fighter.hp / MAX_HP);
  const ghostFrac = Math.max(hpFrac, (fighter._ghostHp ?? fighter.hp) / MAX_HP);
  ctx.fillStyle = '#ffb3a0';
  ctx.fillRect(x + 3, barY + 3, (w - 6) * ghostFrac, 16);
  const grad = ctx.createLinearGradient(x, 0, x + w, 0);
  if (isLeft) {
    grad.addColorStop(0, '#ffd23e');
    grad.addColorStop(1, palette.body);
  } else {
    grad.addColorStop(0, palette.body);
    grad.addColorStop(1, '#ffd23e');
  }
  ctx.fillStyle = grad;
  const barW = (w - 6) * hpFrac;
  if (isLeft) ctx.fillRect(x + 3, barY + 3, barW, 16);
  else ctx.fillRect(x + 3 + (w - 6 - barW), barY + 3, barW, 16);
  // Meter bar with 3 segments; glow when super is ready.
  const meterY = barY + 30;
  panel(ctx, x, meterY, w, 12, '#1c1026', '#5a4a66', 6);
  const meterFrac = Math.max(0, fighter.meter / MAX_METER);
  const ready = fighter.meter >= SUPER_COST;
  ctx.fillStyle = ready ? '#7df9ff' : TEAL;
  if (ready && Math.floor(t / 12) % 2 === 0) {
    glow(ctx, x + w / 2, meterY + 6, 60, '#7df9ff', 0.5);
  }
  ctx.fillRect(x + 3, meterY + 3, (w - 6) * meterFrac, 6);
  ctx.strokeStyle = 'rgba(255,243,214,0.6)';
  ctx.lineWidth = 1;
  for (const fx2 of [1 / 3, 2 / 3]) {
    ctx.beginPath();
    ctx.moveTo(x + 3 + (w - 6) * fx2, meterY + 2);
    ctx.lineTo(x + 3 + (w - 6) * fx2, meterY + 10);
    ctx.stroke();
  }
  if (ready) {
    text(ctx, 'SUPER READY', x + (isLeft ? 0 : w), meterY + 24, 13, '#7df9ff', isLeft ? 'left' : 'right');
  }
}

/** Combo counter popup for the attacking side. */
function drawCombo(ctx, fighter, side, ui) {
  if (!fighter || fighter.combo < 2) return;
  const isLeft = side === 'left';
  const x = isLeft ? 60 : CANVAS_W - 60;
  text(ctx, `${fighter.combo} HITS`, x, 190, 40, GOLD, isLeft ? 'left' : 'right');
  text(ctx, `${fighter.comboDamage} DMG`, x, 224, 20, CREAM, isLeft ? 'left' : 'right');
}

/** Full HUD: health, meter, timer, combos, mode line. */
function drawHUD(ctx, match, ui, t) {
  drawHealth(ctx, match.p1, 'left', ui, t);
  drawHealth(ctx, match.p2, 'right', ui, t);
  // Timer circle.
  const cx = CANVAS_W / 2;
  const seconds = Math.max(0, Math.ceil(match.timer / 60));
  const urgent = seconds <= 10 && match.phase === 'fight';
  ctx.beginPath();
  ctx.arc(cx, 52, 30, 0, Math.PI * 2);
  ctx.fillStyle = urgent && Math.floor(t / 10) % 2 === 0 ? '#c92a2a' : '#241534';
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 3;
  ctx.stroke();
  text(ctx, match.suddenDeath ? '!' : String(seconds), cx, 53, 28, CREAM, 'center');
  text(ctx, `RONDE ${match.round}`, cx, 96, 13, GOLD, 'center');
  if (match.suddenDeath) {
    text(ctx, 'SUDDEN DEATH', cx, 116, 13, '#ff5a3c', 'center');
  }
  drawCombo(ctx, match.p1, 'left', ui);
  drawCombo(ctx, match.p2, 'right', ui);
}

/** Training-mode frame-data panel. */
function drawTraining(ctx, match, ui) {
  if (!match.frameData) return;

  panel(
    ctx, 36, 560, 420, 120,
    'rgba(28,16,38,0.92)', '#bb8b60', 10,
  );

  text(ctx, 'DATA FRAME — DOJO', 52, 580, 14, GOLD);

  let y = 604;

  for (const [label, fd] of [
    ['P1', match.frameData.p1],
    ['P2', match.frameData.p2],
  ]) {
    const value = fd
      ? `${label} ${fd.name} ${fd.startup}/${fd.active}/${fd.recovery} f${fd.frame}/${fd.total}`
      : `${label} — idle`;

    fitText(
      ctx, value, 52, y, 15, 388,
      CREAM, 'left',
    );

    y += 22;
  }

  text(
    ctx,
    `Dummy: ${match.dummyState} (T ganti) · R reset`,
    52, 664, 13, '#b7a8c9',
  );

  const passed = new Set(ui.trialsPassed ?? []);
  const trials = TRIALS.filter(
    (trial) => trial.fighter === match.p1.id,
  );

  const inputs = {
    lightStand: 'F',
    heavyStand: 'G',
    specialStand: 'H',
    heavyCrouch: 'S+G',
    lightAir: 'W lalu F',
    super: 'F+G',
  };

  panel(
    ctx, 850, 170, 394, 350,
    'rgba(28,16,38,0.92)', '#bb8b60', 10,
  );

  text(
    ctx,
    `12 UJI KOMBO — ${passed.size}/12 LULUS`,
    866, 190, 14, GOLD,
  );

  text(
    ctx,
    'F ringan · G berat · H spesial',
    866, 211, 12, CREAM,
  );

  text(
    ctx,
    'Cancel setelah hit · Super: meter ≥200',
    866, 230, 12, '#b7a8c9',
  );

  trials.forEach((trial, index) => {
    const rowY = 255 + index * 44;
    const complete = passed.has(trial.id);

    fitText(
      ctx,
      `${complete ? '✓' : index + 1} ${trial.name}`,
      866, rowY, 14, 360,
      complete ? TEAL : CREAM,
      'left',
    );

    const sequence = trial.sequence
      .map((id) => inputs[id] ?? id)
      .join(' → ');

    fitText(
      ctx,
      `${sequence} · ≥${trial.targetDamage} DMG`,
      866, rowY + 18, 12, 360,
      '#b7a8c9', 'left',
    );
  });
}


/** Bottom line naming the mode and the ladder/trial progress. */
function drawModeFooter(ctx, match, ui) {
  const modeName =
    match.mode === 'arcade'
      ? `ARCADE — ${LADDER[match.fightIndex]?.name ?? ''} (${match.fightIndex + 1}/8)`
      : match.mode === 'training'
        ? 'DOJO — LATIHAN'
        : 'VERSUS — 2 PEMAIN';
  text(ctx, modeName, CANVAS_W / 2, CANVAS_H - 40, 14, 'rgba(255,243,214,0.85)', 'center');
}

/* ---------------- Screens: title, select, how-to, results, pause ---------------- */

/** One menu button; returns nothing (hit-testing lives in main.js). */
function menuButton(ctx, x, y, w, h, label, selected, size = 21) {
  panel(
    ctx, x, y, w, h,
    selected ? '#c94f43' : '#251c35',
    selected ? '#ffd98a' : '#bb8b60',
    10,
  );
  text(ctx, label, x + w / 2, y + h / 2 + 1, size, selected ? '#fff3d6' : CREAM, 'center');
}

/** Title screen. */
function drawTitle(ctx, ui, match, t) {
  ctx.fillStyle = 'rgba(20,8,32,0.45)';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  glow(ctx, 640, 220, 260, 'rgba(255,150,60,0.35)', 1);
  fitText(ctx, 'SENJA DUEL', 640, 168, 92, 900, CREAM, 'center', true);
  text(ctx, 'DUEL DUA PEMAIN DI ATAP PASAR SENJA', 640, 224, 20, GOLD, 'center');
  text(ctx, '12 JURUS · 4 JARAK · 3 RONDE · TANGGA 8 LAWAN · 12 UJI KOMBO', 640, 258, 16, '#b7f4ef', 'center');
  const items = ui.menu ?? [];
  const labels = ['VERSUS — 2 PEMAIN', 'ARCADE — TANGGA 8 LAWAN', 'DOJO — 12 UJI KOMBO', 'CARA MAIN'];
  items.forEach((item, i) => {
    menuButton(ctx, 440, 310 + i * 62, 400, 48, labels[i] ?? item, ui.menuIndex === i, 20);
  });
  text(ctx, 'P1: A/D/W/S + F/G/H    ·    P2: Panah + , . /    ·    Klik / Enter pilih', 640, 590, 15, CREAM, 'center');
  text(ctx, 'RAKA (silat) vs KIRANA (kipas) — karya original, tanpa jaringan', 640, 616, 13, '#b7a8c9', 'center');
}

/** Fighter select card. */
function drawSelectCard(ctx, ui, side, x, t) {
  const isP1 = side === 'p1';
  const fighterId = isP1 ? ui.selP1 : ui.selP2;
  const def = FIGHTERS[fighterId];
  const paletteIndex = isP1 ? ui.palP1 : ui.palP2;
  const palette = PALETTES[fighterId][paletteIndex];
  panel(ctx, x, 150, 340, 380, '#251c35', '#bb8b60', 16);
  text(ctx, isP1 ? 'PEMAIN 1' : 'PEMAIN 2', x + 170, 182, 16, GOLD, 'center');
  fitText(ctx, def.name, x + 170, 226, 52, 300, CREAM, 'center', true);
  text(ctx, def.title, x + 170, 262, 16, palette.trim, 'center');
  text(ctx, def.style, x + 170, 286, 14, '#b7a8c9', 'center');
  // Palette swatches.
  PALETTES[fighterId].forEach((p, i) => {
    ctx.beginPath();
    ctx.arc(x + 90 + i * 52, 330, 16, 0, Math.PI * 2);
    ctx.fillStyle = p.body;
    ctx.fill();
    if (i === paletteIndex) {
      ctx.strokeStyle = '#ffd98a';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  });
  text(ctx, `Palet: ${palette.name}`, x + 170, 366, 14, CREAM, 'center');
  // Move list (6 signature moves).
  const moves = ['lightStand', 'heavyStand', 'lightCrouch', 'heavyCrouch', 'specialStand', 'super'];
  let y = 392;
  for (const moveId of moves) {
    const move = def.moves[moveId];
    text(ctx, `${move.name} — ${move.damage} dmg · ${move.startup}f`, x + 170, y, 14, CREAM, 'center');
    y += 20;
  }
  const key = isP1 ? '< A/D > pilih · F ganti palet' : '< ←/→ > pilih · , ganti palet';
  text(ctx, key, x + 170, 516, 13, '#b7a8c9', 'center');
}

/** Fighter select screen. */
function drawSelect(ctx, ui, t) {
  ctx.fillStyle = 'rgba(20,8,32,0.55)';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  text(ctx, 'PILIH PETARUNG', 640, 96, 44, CREAM, 'center', true);
  drawSelectCard(ctx, ui, 'p1', 200, t);
  drawSelectCard(ctx, ui, 'p2', 740, t);
  text(ctx, 'Enter: mulai bertarung · Esc: kembali', 640, 590, 16, GOLD, 'center');
}

/** One how-to row. */
function instructionRow(ctx, x, y, key, title, detail) {
  panel(ctx, x, y - 16, 120, 32, '#3a2350', '#bb8b60', 8);
  text(ctx, key, x + 60, y + 1, 15, GOLD, 'center');
  text(ctx, title, x + 140, y + 1, 17, CREAM);
  text(ctx, detail, x + 380, y + 1, 15, '#b7a8c9');
}

/** How-to screen. */
function drawHowTo(ctx, ui) {
  ctx.fillStyle = 'rgba(20,8,32,0.6)';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  panel(ctx, 140, 70, 1000, 560, '#251c35', '#bb8b60', 16);
  text(ctx, 'CARA MAIN', 640, 116, 40, CREAM, 'center', true);
  const rows = [
    ['A / D', 'P1 gerak', 'ketuk 2x = dash'],
    ['W / S', 'P1 lompat / blok', 'tahan S = blok, tahan bawah = blok low'],
    ['F / G / H', 'P1 ringan / berat / spesial', 'arah + tombol = 9 jurus'],
    ['F+G', 'P1 SUPER', 'meter ≥ 200 — AMUK SENJA / BADAI KELOPAK'],
    ['F+H', 'P1 bantingan', 'jarak dekat, tak bisa diblok'],
    ['← → ↑ ↓', 'P2 gerak', 'ketuk 2x = dash'],
    [',  .  /', 'P2 ringan / berat / spesial', 'sama seperti P1'],
    [', + .', 'P2 SUPER', 'meter ≥ 200'],
    ['P', 'Jeda', 'Esc = kembali'],
  ];
  let y = 168;
  for (const [key, title, detail] of rows) {
    instructionRow(ctx, 200, y, key, title, detail);
    y += 46;
  }
  text(ctx, 'Menang 2 ronde = menang. Blok tepat saat pukulan datang = TANGKIS BALIK (serangan berbalik 1,5x).', 640, 600, 14, GOLD, 'center');
}

/** Results screen: grade, score, medals, progress. */
function drawResults(ctx, ui, match, t) {
  ctx.fillStyle = 'rgba(20,8,32,0.6)';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  const r = ui.results;
  if (!r) return;

  panel(ctx, 340, 90, 600, 500, '#251c35', GOLD, 18);

  const winnerName = r.winnerId
    ? FIGHTERS[r.winnerId].name
    : 'SERI';

  text(
    ctx,
    r.winnerId ? `${winnerName} MENANG!` : 'SERI!',
    640, 140, 44, GOLD, 'center', true,
  );

  if (r.winnerId) {
    text(
      ctx, `${winnerName} WINS!`,
      640, 172, 15, '#b7a8c9', 'center',
    );
  }

  ctx.beginPath();
  ctx.arc(640, 230, 46, 0, Math.PI * 2);
  ctx.fillStyle =
    r.grade === 'S' ? '#ffd23e' :
    r.grade === 'A' ? '#7df9ff' :
    '#c9b8d9';
  ctx.fill();

  text(ctx, r.grade, 640, 232, 52, '#241534', 'center');
  text(ctx, `SKOR ${r.score}`, 640, 300, 26, CREAM, 'center');

  text(
    ctx,
    `Kombo terbesar ${r.maxCombo} · ${r.roundsText}`,
    640, 336, 16, '#b7a8c9', 'center',
  );

  let y = 380;

  for (const medal of r.medalsEarned ?? []) {
    text(ctx, `★ ${medal}`, 640, y, 16, GOLD, 'center');
    y += 26;
  }

  if (r.ladderText) {
    text(ctx, r.ladderText, 640, y + 8, 16, CREAM, 'center');
  }

  if (r.trialsText) {
    text(ctx, r.trialsText, 640, y + 34, 16, CREAM, 'center');
  }

  text(
    ctx,
    'S: ≥5 hit · HP ≥600 · 0 ronde kalah',
    640, y + 60, 13, '#b7a8c9', 'center',
  );

  text(
    ctx,
    'A: ≥4 hit & ≤1 kalah · B: ≥2 hit · lainnya C',
    640, y + 80, 12, '#b7a8c9', 'center',
  );

  text(
    ctx,
    'Enter: main lagi · Esc: menu utama',
    640, 556, 15, GOLD, 'center',
  );
}


/** First-round input toast: special inputs are undiscoverable in-fight
 * (J5 finding 1). Shows for the first 3 seconds of round 1 only, in the
 * live game (ui.showHints); scripted shots never set it. */
function drawHintToast(ctx, match, ui) {
  if (!ui.showHints || match.phase !== 'fight' || match.round !== 1) return;
  if ((match.phaseFrame ?? 999) >= 180) return;
  ctx.fillStyle = 'rgba(20,8,32,0.72)';
  ctx.fillRect(320, 606, 640, 52);
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 1;
  ctx.strokeRect(320, 606, 640, 52);
  text(ctx, 'P1: F/G/H jurus · F+G super · F+H lempar', 640, 624, 14, CREAM, 'center');
  text(ctx, 'P2: , . / jurus · ,+. super · ,+/ lempar — blok ≤6f = Tangkis Balik', 640, 646, 14, GOLD, 'center');
}

/** Pause overlay. */
function drawPause(ctx, ui, match) {
  ctx.fillStyle = 'rgba(20,8,32,0.65)';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  text(ctx, 'JEDA', 640, 300, 64, CREAM, 'center', true);
  text(ctx, 'P / Esc: lanjut · R: ulang ronde (dojo)', 640, 360, 18, GOLD, 'center');
}

/** Big centre announcement from the match phase / fx queue. */
function phaseAnnouncement(match) {
  if (match.phase === 'intro') {
    if (match.suddenDeath) {
      return {
        text: 'SUDDEN DEATH',
        sub: 'Pukulan pertama menang! · First hit wins!',
      };
    }

    return {
      text: `RONDE ${match.round}`,
      sub: match.mode === 'arcade'
        ? LADDER[match.fightIndex]?.intro ?? 'Siap…'
        : 'Siap…',
    };
  }

  if (match.phase === 'ko') {
    return { text: 'K.O.!', sub: '' };
  }

  if (match.phase === 'roundEnd') {
    return {
      text: match.roundWinner === 'draw'
        ? 'SERI!'
        : `${FIGHTERS[match[match.roundWinner].id].name} MENANG RONDE!`,
      sub: '',
    };
  }

  return null;
}


/** Announcements (phase banners + fx queue). */
function drawAnnouncements(ctx, match, ui, fx) {
  const ann = phaseAnnouncement(match);
  if (ann) {
    ctx.save();
    ctx.translate(CANVAS_W / 2, 300);
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 4;
    fitText(ctx, ann.text, 0, 0, 84, 1000, CREAM, 'center', true);
    ctx.restore();
    if (ann.sub) text(ctx, ann.sub, CANVAS_W / 2, 356, 22, GOLD, 'center');
  }
  if (match.phase === 'fight' && match.phaseFrame < 40) {
    fitText(ctx, 'FIGHT!', CANVAS_W / 2, 300, 84, 600, '#ff5a3c', 'center', true);
  }
  for (const a of fx?.announcements ?? []) {
    fitText(ctx, a.text, CANVAS_W / 2, 220, 54, 900, GOLD, 'center', true);
    if (a.sub) text(ctx, a.sub, CANVAS_W / 2, 262, 20, CREAM, 'center');
  }
}

/* ---------------- Main entry: drawFrame ---------------- */

/** Fallback match used when the caller passes no match (never in-game). */
function fallbackMatch() {
  return {
    p1: {
      id: 'raka', x: 470, y: GROUND_Y, facing: 1, hp: MAX_HP, meter: 0,
      state: 'idle', stateFrame: 0, moveFrame: 0, onGround: true, roundsWon: 0,
      combo: 0, comboDamage: 0,
    },
    p2: {
      id: 'kirana', x: 810, y: GROUND_Y, facing: -1, hp: MAX_HP, meter: 0,
      state: 'idle', stateFrame: 0, moveFrame: 0, onGround: true, roundsWon: 0,
      combo: 0, comboDamage: 0,
    },
    timer: 3600, round: 1, phase: 'fight', phaseFrame: 999,
    tick: 0, mode: 'versus', suddenDeath: false, fightIndex: 0,
    frameData: null, events: [], projectiles: [],
  };
}

/**
 * Draw one frame. match: engine match; ui: {screen, menuIndex, selP1,
 * selP2, palP1, palP2, menu, results}; fx: {shake, flash, sparks, dust,
 * announcements}. Screens: title/select/howto/results/pause overlay the
 * fight view; versus/arcade/training draw the fight + HUD.
 */
export function drawFrame(ctx, match, ui, fx) {
  match = match && match.p1 && match.p2 ? match : fallbackMatch();
  ui = ui ?? { screen: 'versus', menuIndex: 0, selP1: 'raka', selP2: 'kirana', palP1: 0, palP2: 0 };
  fx = fx ?? { shake: 0, flash: 0, sparks: [], dust: [], announcements: [] };
  const t = match.tick ?? 0;

  ctx.save();
  // Screen shake.
  if (fx.shake > 0) {
    const mag = fx.shake;
    const dx = Math.sin(t * 1.7) * mag;
    const dy = Math.cos(t * 2.3) * mag * 0.6;
    ctx.translate(dx, dy);
  }

  drawBackdrop(ctx, t);
  // Fighters: the one further back (higher y) draws first; same ground, so
  // draw p2 first, then p1 — p1 is the "home" fighter.
  drawFighter(ctx, match.p2, t);
  drawFighter(ctx, match.p1, t);
  drawProjectiles(ctx, match, t);
  drawEffects(ctx, match, ui, fx, t);
  drawHUD(ctx, match, ui, t);
  if (match.mode === 'training') drawTraining(ctx, match, ui);
  drawModeFooter(ctx, match, ui);
  drawHintToast(ctx, match, ui);
  drawAnnouncements(ctx, match, ui, fx);

  // Screen overlays.
  if (ui.screen === 'title') drawTitle(ctx, ui, match, t);
  else if (ui.screen === 'select') drawSelect(ctx, ui, t);
  else if (ui.screen === 'howto') drawHowTo(ctx, ui);
  else if (ui.screen === 'results') drawResults(ctx, ui, match, t);
  else if (ui.screen === 'pause') drawPause(ctx, ui, match);

  ctx.restore();

  // KO / super flash over everything.
  if (fx.flash > 0) {
    ctx.fillStyle = `rgba(255,243,214,${Math.min(0.55, fx.flash / 20)})`;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  }
}

// Exported for engine tests (tools/test-engine.mjs).
export { poseFor };
