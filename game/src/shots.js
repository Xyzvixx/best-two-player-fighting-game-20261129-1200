// SENJA DUEL — deterministic screenshot poses.
//
// Each pose builds a real engine match (createMatch + scripted steps or
// direct state assignment through the exported constructors) with a fixed
// seed, then returns {match, ui, fx} ready for render.drawFrame. No clock,
// no randomness beyond the fixed seed — the same shot renders byte-identical
// pixels every run.

import { GROUND_Y, MAX_HP, MAX_METER } from './config.js';
import { createMatch, stepMatch } from './engine.js';
import { createUI, buildResults } from './ui.js';

/** Shared fx shell for a shot. */
function shotFx(overrides = {}) {
  return {
    shake: 0,
    flash: 0,
    sparks: [],
    dust: [],
    announcements: [],
    ...overrides,
  };
}

/** Shared UI shell: fight view (no menu overlay). */
function fightUI() {
  const ui = createUI();
  ui.screen = 'versus';
  return ui;
}

/** Skip the intro so the shot starts in the fight phase. */
function skipIntro(match, ticks = 95) {
  for (let i = 0; i < ticks; i += 1) stepMatch(match, {}, {});
}

/**
 * Cover: round 1, both fighters mid-clash at close range. Raka is in the
 * active frames of "Pukulan Senja", Kirana is blocking with a spark burst
 * at the impact point. Full health, timer 0:52, lanterns lit.
 */
function coverShot() {
  const match = createMatch({ mode: 'versus', seed: 7 });
  skipIntro(match);
  // Close the distance: Raka walks right toward Kirana.
  for (let i = 0; i < 50; i += 1) stepMatch(match, { right: true }, {});
  // Raka heavy (cross) — active frames land while Kirana crouch-blocks.
  for (let i = 0; i < 13; i += 1) {
    stepMatch(
      match,
      i === 0 ? { heavyPressed: true, heavy: true } : {},
      { down: true },
    );
  }
  match.p1.meter = 120;
  match.p2.meter = 90;
  match.timer = 52 * 60;
  const ui = fightUI();
  const fx = shotFx({
    shake: 2,
    sparks: [
      { x: 760, y: 470, life: 6, maxLife: 14, seed: 0.7 },
      { x: 748, y: 486, life: 9, maxLife: 14, seed: 2.1 },
      { x: 772, y: 458, life: 3, maxLife: 14, seed: 4.4 },
    ],
  });
  return { match, ui, fx };
}

/**
 * Clash: round 2, Kirana's "Gelombang Kipas" projectile travels mid-screen
 * while Raka jumps in with an air kick. Combo popup "2 HITS" on Raka's
 * side, Raka's meter at 210 (SUPER READY glow).
 */
function clashShot() {
  const match = createMatch({ mode: 'versus', seed: 7 });
  match.round = 2;
  match.p1.roundsWon = 1;
  skipIntro(match);
  match.p1.hp = 640;
  match.p2.hp = 720;
  match.p1.meter = 210;
  match.p2.meter = 140;
  match.timer = 41 * 60;
  // Kirana fires her projectile; Raka jumps late so the fan wave passes
  // under him, then throws an air kick on the way down. Timings are
  // swept-verified in node: jump at 18, up held to 33 (full height — an
  // early release cuts the jump and the wave clips him), air light at 34.
  // At capture (tick 40) Raka is mid air-kick, unhit, wave at x~478.
  for (let i = 0; i < 40; i += 1) {
    const p1 = i === 18 ? { up: true }
      : i > 18 && i < 34 ? { up: true }
      : i === 34 ? { lightPressed: true, light: true } : {};
    const p2 = i === 0 ? { specialPressed: true, special: true } : {};
    stepMatch(match, p1, p2);
  }
  // Pose detail: the combo popup shows a 2-hit exchange (set directly
  // for this shot; the popup itself is rendered from the real combo fields).
  match.p1.combo = 2;
  match.p1.comboDamage = 130;
  const ui = fightUI();
  const fx = shotFx({
    sparks: [{ x: 700, y: 430, life: 5, maxLife: 14, seed: 1.3 }],
  });
  return { match, ui, fx };
}

/**
 * Super: round 3, Raka unleashes "AMUK SENJA" (super state + aura + flash)
 * while Kirana is launched upside-down. HP 520 vs 180, timer 0:31.
 */
function superShot() {
  const match = createMatch({ mode: 'versus', seed: 7 });
  match.round = 3;
  match.p1.roundsWon = 1;
  match.p2.roundsWon = 1;
  skipIntro(match);
  match.p1.hp = 520;
  match.p2.hp = 180;
  match.p1.meter = 300;
  match.p2.meter = 60;
  match.timer = 31 * 60;
  // Walk Raka in close, then fire the super.
  for (let i = 0; i < 48; i += 1) stepMatch(match, { right: true }, {});
  for (let i = 0; i < 10; i += 1) {
    stepMatch(match, i === 0 ? { superPressed: true } : {}, {});
  }
  // Kirana launched by the super's first hit.
  match.p2.state = 'launched';
  match.p2.vy = -6;
  match.p2.onGround = false;
  match.p2.y = GROUND_Y - 120;
  match.p2.x = 880;
  const ui = fightUI();
  const fx = shotFx({
    flash: 4,
    shake: 5,
    announcements: [{ text: 'AMUK SENJA!', sub: 'Super Raka — 3 hantaman', framesLeft: 90 }],
    sparks: [
      { x: 880, y: 420, life: 4, maxLife: 14, seed: 0.2 },
      { x: 860, y: 460, life: 8, maxLife: 14, seed: 3.1 },
    ],
  });
  return { match, ui, fx };
}

/**
 * S-rank, 2–0 arcade snapshot. Results use the live results builder.
 */
function resultsShot() {
  const match = createMatch({
    mode: 'arcade',
    seed: 7,
    fightIndex: 4,
    p2Palette: 2,
  });

  skipIntro(match);

  match.round = 2;
  match.timer = 31 * 60;
  match.p1.hp = 640;
  match.p2.hp = 0;
  match.p1.roundsWon = 2;
  match.p2.roundsWon = 0;
  match.p1.meter = 120;
  match.p2.meter = 40;
  match.maxCombo = { p1: 6, p2: 2 };
  match.totalDamage = { p1: 2000, p2: 360 };
  match.phase = 'matchEnd';
  match.winner = 'p1';
  match.p1.state = 'win';
  match.p2.state = 'ko';
  match.p2.y = GROUND_Y;

  const ui = fightUI();
  ui.screen = 'results';
  ui.results = buildResults(
    match,
    { trialsPassed: [] },
    ['Tangga 5'],
  );

  return { match, ui, fx: shotFx() };
}


/** Build the {match, ui, fx} for a named shot. */
export function shotState(shotName) {
  switch (shotName) {
    case 'cover':
      return coverShot();
    case 'clash':
      return clashShot();
    case 'super':
      return superShot();
    case 'results':
      return resultsShot();
    default:
      throw new RangeError(`Unknown shot: ${shotName}`);
  }
}

/** Screenshot manifest: file name -> shot name (matches shots.json). */
export const SHOTS = [
  { name: '1-cover.jpg', shot: 'cover' },
  { name: '2-clash.jpg', shot: 'clash' },
  { name: '3-super.jpg', shot: 'super' },
  { name: '4-results.jpg', shot: 'results' },
];
