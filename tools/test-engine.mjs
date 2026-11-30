// SENJA DUEL — engine tests (Node, no browser needed).
// Run: node tools/test-engine.mjs
// Exit 0 = all pass, exit 1 = any failure. Every check is an assertion
// against the real engine (createMatch / stepMatch / runSim).

import { createMatch, stepMatch, runSim, serializeState, isBlocking, aiInput, resolveHitEvent, startMove, spawnProjectile, resetMatch, resetRound, prepareFighterTick } from '../game/src/engine.js';
import { FIGHTERS, LADDER, TRIALS } from '../game/src/fighters.js';
import { MAX_HP, MAX_METER, GROUND_Y, damageAtCombo, MOVE_DEFS } from '../game/src/config.js';
import { collapseComboMoves, loadSave, saveSave, defaultSave } from '../game/src/progression.js';
import { finishFight, checkTrials, update } from '../game/src/main.js';
import { createInput } from '../game/src/input.js';
import { createUI } from '../game/src/ui.js';
import { poseFor } from '../game/src/render.js';

let passed = 0;
let failed = 0;
function check(name, cond, detail = '') {
  if (cond) {
    passed += 1;
    console.log(`PASS ${name}`);
  } else {
    failed += 1;
    console.log(`FAIL ${name} ${detail}`);
  }
}
function introDone(match) {
  for (let i = 0; i < 95; i += 1) stepMatch(match, {}, {});
  return match.phase === 'fight';
}

// 1. Data sanity: 2 fighters, 12 moves each, 8 ladder fights, 12 trials.
check('fighters: 2 fighters', Object.keys(FIGHTERS).length === 2);
check(
  'fighters: 12 moves each',
  Object.keys(FIGHTERS.raka.moves).length === 12 &&
    Object.keys(FIGHTERS.kirana.moves).length === 12,
);
check('ladder: 8 fights', LADDER.length === 8);
check('trials: 12 trials', TRIALS.length === 12);
check(
  'ladder difficulties rise 1..8',
  LADDER.every((f, i) => f.difficulty === i + 1),
);

// 2. Match starts in intro, reaches fight after ~90 ticks.
{
  const m = createMatch({ mode: 'versus', seed: 7 });
  check('match starts intro', m.phase === 'intro');
  check('intro ends in fight', introDone(m));
  check('hp full at start', m.p1.hp === MAX_HP && m.p2.hp === MAX_HP);
  check('timer ~60s after intro', m.timer <= 60 * 60 && m.timer > 3500, `timer=${m.timer}`);
}

// 3. Walking closes distance; a close jab hits for exactly 40.
{
  const m = createMatch({ mode: 'versus', seed: 7 });
  introDone(m);
  for (let i = 0; i < 56; i += 1) stepMatch(m, { right: true }, {});
  const gap = Math.abs(m.p2.x - m.p1.x);
  check('walk closes gap', gap < 160, `gap=${gap}`);
  const hpBefore = m.p2.hp;
  stepMatch(m, { lightPressed: true, light: true }, {});
  for (let i = 0; i < 10; i += 1) stepMatch(m, {}, {});
  check('jab hits for 40', m.p2.hp === hpBefore - 40, `hp ${hpBefore} -> ${m.p2.hp}`);
  check('combo counts', m.p1.combo >= 1, `combo=${m.p1.combo}`);
}

// 4. Blocking negates a strike to chip damage (10% = 4 on a jab).
// The guard starts one tick BEFORE the jab, so it is 7 frames old at
// impact — outside the 6-frame counter window (see test 47 for the
// boundary: a guard begun on the jab tick itself counters).
{
  const m = createMatch({ mode: 'versus', seed: 7 });
  introDone(m);
  for (let i = 0; i < 56; i += 1) stepMatch(m, { right: true }, {});
  const hpBefore = m.p2.hp;
  stepMatch(m, {}, { down: true });
  stepMatch(m, { lightPressed: true, light: true }, { down: true });
  for (let i = 0; i < 10; i += 1) stepMatch(m, { right: true }, { down: true });
  check('block chips 4', m.p2.hp === hpBefore - 4, `hp ${hpBefore} -> ${m.p2.hp}`);
}

// 5. A guard started within 6 frames reflects (Tangkis Balik, 1.5x = 60).
{
  const m = createMatch({ mode: 'versus', seed: 7 });
  introDone(m);
  for (let i = 0; i < 58; i += 1) stepMatch(m, { right: true }, {});
  const hpBefore = m.p1.hp;
  // P1 jabs (active at moveFrame 6-8). P2 starts guarding 5 ticks later,
  // so the guard is 1-3 frames old when the jab lands -> Tangkis Balik.
  stepMatch(m, { lightPressed: true, light: true }, {});
  for (let i = 0; i < 5; i += 1) stepMatch(m, {}, {});
  for (let i = 0; i < 5; i += 1) stepMatch(m, {}, { right: true });
  const reflected = hpBefore - m.p1.hp;
  check('counter reflects 60', reflected === 60, `reflected=${reflected}`);
}

// 6. Projectile travels and hits (70 damage, fireball).
{
  const m = createMatch({ mode: 'versus', seed: 7 });
  introDone(m);
  stepMatch(m, { specialPressed: true, special: true }, {});
  for (let i = 0; i < 200; i += 1) stepMatch(m, {}, {});
  check('fireball hits for 70', m.p2.hp === MAX_HP - 70, `p2 hp=${m.p2.hp}`);
  check('no projectiles left', m.projectiles.length === 0);
}

// 7. Launcher launches; a juggle hit keeps the foe airborne.
{
  const m = createMatch({ mode: 'versus', seed: 7 });
  introDone(m);
  for (let i = 0; i < 56; i += 1) stepMatch(m, { right: true }, {});
  stepMatch(m, { down: true, heavyPressed: true, heavy: true }, {});
  for (let i = 0; i < 16; i += 1) stepMatch(m, {}, {});
  check('launcher launches', m.p2.state === 'launched' || !m.p2.onGround,
    `state=${m.p2.state} onGround=${m.p2.onGround}`);
  check('launcher damage 90', m.p2.hp === MAX_HP - 90, `hp=${m.p2.hp}`);
}

// 8. Super needs 200 meter, spends it, and freezes the fight.
{
  const m = createMatch({ mode: 'versus', seed: 7 });
  introDone(m);
  m.p1.meter = 150;
  stepMatch(m, { superPressed: true }, {});
  check('super refused under 200 meter', m.p1.currentMove === null || m.p1.currentMove.id !== 'super');
  // The refused press stays buffered for 8 frames; let it expire before
  // granting meter, or the stale press would fire the super by itself.
  for (let i = 0; i < 10; i += 1) stepMatch(m, {}, {});
  m.p1.meter = 250;
  for (let i = 0; i < 50; i += 1) stepMatch(m, { right: true }, {});
  stepMatch(m, { superPressed: true }, {});
  check('super starts at 200+ meter', m.p1.currentMove?.id === 'super', `move=${m.p1.currentMove?.id}`);
  check('super spends 200 meter', m.p1.meter === 50, `meter=${m.p1.meter}`);
  check('super freezes', m.freeze > 0, `freeze=${m.freeze}`);
}

// 9. Throw lands point-blank for 110 and knocks down.
{
  const m = createMatch({ mode: 'versus', seed: 7 });
  introDone(m);
  for (let i = 0; i < 60; i += 1) stepMatch(m, { right: true }, {});
  stepMatch(m, { throwPressed: true }, {});
  for (let i = 0; i < 10; i += 1) stepMatch(m, {}, {});
  check('throw hits for 110', m.p2.hp === MAX_HP - 110, `hp=${m.p2.hp}`);
  check('throw knocks down', m.p2.state === 'down', `state=${m.p2.state}`);
}

// 10. KO ends the round; two rounds end the match.
{
  const m = createMatch({ mode: 'versus', seed: 7 });
  introDone(m);
  for (let i = 0; i < 56; i += 1) stepMatch(m, { right: true }, {});
  m.p2.hp = 30;
  stepMatch(m, { lightPressed: true, light: true }, {});
  for (let i = 0; i < 10; i += 1) stepMatch(m, {}, {});
  check('KO enters ko phase', m.phase === 'ko', `phase=${m.phase}`);
  check('round winner p1', m.roundWinner === 'p1');
  for (let i = 0; i < 200; i += 1) stepMatch(m, {}, {});
  check('round 2 starts', m.round === 2 && m.phase === 'intro', `round=${m.round} phase=${m.phase}`);
  check('roundsWon counted', m.p1.roundsWon === 1);
}

// 11. Timeout: higher HP wins the round.
{
  const m = createMatch({ mode: 'versus', seed: 7 });
  introDone(m);
  m.p1.hp = 800;
  m.p2.hp = 500;
  m.timer = 5;
  for (let i = 0; i < 10; i += 1) stepMatch(m, {}, {});
  check('timeout decides by HP', m.roundWinner === 'p1', `winner=${m.roundWinner}`);
}

// 12. Equal HP at timeout -> sudden death (both at 1 HP).
{
  const m = createMatch({ mode: 'versus', seed: 7 });
  introDone(m);
  m.p1.hp = 400;
  m.p2.hp = 400;
  m.timer = 5;
  for (let i = 0; i < 10; i += 1) stepMatch(m, {}, {});
  check('draw goes sudden death', m.suddenDeath === true, `sd=${m.suddenDeath}`);
  check('sudden death hp 1', m.p1.hp === 1 && m.p2.hp === 1);
}

// 13. Determinism: same seed + same inputs = identical snapshots.
{
  const run = () => {
    const m = createMatch({ mode: 'arcade', seed: 42, difficulty: 4 });
    const inputs = Array.from({ length: 500 }, (_, i) => ({
      ...(i % 90 < 30 ? { right: true } : {}),
      ...(i % 90 === 40 ? { lightPressed: true } : {}),
    }));
    for (let i = 0; i < 500; i += 1) stepMatch(m, inputs[i], null);
    return JSON.stringify(serializeState(m));
  };
  check('deterministic sim', run() === run());
}

// 14. Arcade AI fights: after 900 ticks at difficulty 5, P1 takes damage.
{
  const m = createMatch({ mode: 'arcade', seed: 11, difficulty: 5 });
  for (let i = 0; i < 900; i += 1) stepMatch(m, {}, null);
  check('CPU deals damage', m.p1.hp < MAX_HP, `p1 hp=${m.p1.hp}`);
  check('CPU still alive', m.p2.hp > 0, `p2 hp=${m.p2.hp}`);
}

// 15. runSim helper steps N ticks.
{
  const m = createMatch({ mode: 'versus', seed: 7 });
  runSim(m, [], [], 200);
  check('runSim advances ticks', m.tick === 200, `tick=${m.tick}`);
}

// 16. J4 finding 1: a block breaks the attacker's combo (next hit full dmg).
{
  const m = createMatch({ mode: 'versus', seed: 7 });
  introDone(m);
  for (let i = 0; i < 56; i += 1) stepMatch(m, { right: true }, {});
  stepMatch(m, { lightPressed: true, light: true }, {}); // jab 1 lands
  for (let i = 0; i < 12; i += 1) stepMatch(m, {}, {});
  check('combo 1 after first jab', m.p1.combo === 1, `combo=${m.p1.combo}`);
  // Let jab 1 finish (total ~21f) and P2 recover, then walk back in
  // (jab 1's pushback left a 119px gap, just past jab range).
  for (let i = 0; i < 25; i += 1) stepMatch(m, {}, {});
  for (let i = 0; i < 10; i += 1) stepMatch(m, { right: true }, {});
  // P2 holds away the whole jab so the block registers on active frames.
  // The guard starts one tick BEFORE the jab (holding down, no movement),
  // so it is 7 frames old at impact — outside the counter window.
  stepMatch(m, {}, { down: true });
  stepMatch(m, { lightPressed: true, light: true }, { right: true });
  for (let i = 0; i < 12; i += 1) stepMatch(m, {}, { right: true });
  check('blocked jab deals chip only', m.p2.hp === 960 - 4, `p2 hp=${m.p2.hp}`);
  check('combo reset by block', m.p1.combo === 0, `combo=${m.p1.combo}`);
  // Walk back in and land a fresh jab: it must deal full 40, not scaled.
  for (let i = 0; i < 30; i += 1) stepMatch(m, {}, {});
  for (let i = 0; i < 10; i += 1) stepMatch(m, { right: true }, {});
  const hpBefore = m.p2.hp;
  stepMatch(m, { lightPressed: true, light: true }, {});
  for (let i = 0; i < 12; i += 1) stepMatch(m, {}, {});
  check('hit after block is full damage', hpBefore - m.p2.hp === 40, `dmg=${hpBefore - m.p2.hp}`);
}

// 17. J4 finding 1b: combo ends when the defender recovers from hitstun.
{
  const m = createMatch({ mode: 'versus', seed: 7 });
  introDone(m);
  for (let i = 0; i < 56; i += 1) stepMatch(m, { right: true }, {});
  stepMatch(m, { lightPressed: true, light: true }, {});
  for (let i = 0; i < 12; i += 1) stepMatch(m, {}, {});
  check('combo 1 after jab', m.p1.combo === 1, `combo=${m.p1.combo}`);
  for (let i = 0; i < 60; i += 1) stepMatch(m, {}, {});
  check('combo reset after defender recovery', m.p1.combo === 0, `combo=${m.p1.combo}`);
}

// 18. J4 finding 2: variable jump height — early release cuts the rise.
{
  const apex = (holdTicks) => {
    const m = createMatch({ mode: 'versus', seed: 7 });
    introDone(m);
    let minY = Infinity;
    for (let i = 0; i < 60; i += 1) {
      stepMatch(m, i < holdTicks ? { up: true } : {}, {});
      minY = Math.min(minY, m.p1.y);
    }
    return minY;
  };
  const full = apex(40);
  const cut = apex(1);
  check('early release jumps lower', cut > full, `full apex y=${full} cut apex y=${cut}`);
  check('held jump still leaves ground', full < 500, `full apex y=${full}`);
}

// 19. J4r2b: jump cut must NOT touch a launched (juggled) fighter —
// the defender's up input must not change the launch arc. (Up is only
// fed AFTER the launcher connects, so the defender cannot jump away
// from it first — that would measure the wrong thing.)
{
  const apex = (p2Up) => {
    const m = createMatch({ mode: 'versus', seed: 7 });
    introDone(m);
    for (let i = 0; i < 56; i += 1) stepMatch(m, { right: true }, {});
    // Crouch heavy = launcher (Tendangan Langit).
    stepMatch(m, { down: true, heavyPressed: true, heavy: true }, {});
    // 15 ticks: launcher startup + active, P2 gets launched.
    for (let i = 0; i < 15; i += 1) stepMatch(m, {}, {});
    let minY = Infinity;
    for (let i = 0; i < 40; i += 1) {
      stepMatch(m, {}, p2Up ? { up: true } : {});
      minY = Math.min(minY, m.p2.y);
    }
    return minY;
  };
  const released = apex(false);
  const held = apex(true);
  check('launch arc ignores defender up input', released === held, `released apex y=${released} held apex y=${held}`);
  check('launcher actually launches', released < 590, `apex y=${released}`);
}

// 20. J4r3 Hole A: mutual KO in sudden death -> draw, match continues.
{
  const m = createMatch({ mode: 'versus', seed: 7 });
  introDone(m);
  for (let i = 0; i < 56; i += 1) stepMatch(m, { right: true }, {});
  m.suddenDeath = true;
  m.p1.hp = 1;
  m.p2.hp = 1;
  m.timer = 60 * 60;
  // Same-tick trade: Kirana's jab starts up 1f faster (5f vs 6f), so P2
  // presses 1 tick later — both jabs go active on the same tick and both
  // impacts resolve before the KO check.
  stepMatch(m, { lightPressed: true, light: true }, {});
  stepMatch(m, {}, { lightPressed: true, light: true });
  for (let i = 0; i < 30; i += 1) stepMatch(m, {}, {});
  check('mutual KO in sudden death is a draw', m.roundWinner === 'draw', `winner=${m.roundWinner}`);
  check('draw gives nobody a round', m.p1.roundsWon === 0 && m.p2.roundsWon === 0);
  // Step through KO slow-mo (90f) + round-end beat (90f) -> round 2.
  for (let i = 0; i < 200; i += 1) stepMatch(m, {}, {});
  check('drawn round advances to round 2', m.round === 2, `round=${m.round}`);
  check('round 2 restores full HP', m.p1.hp === MAX_HP && m.p2.hp === MAX_HP, `hp=${m.p1.hp}/${m.p2.hp}`);
  check('sudden death cleared for round 2', m.suddenDeath === false);
}

// 21. J4r3 Hole B: all 12 combo trials are achievable with LIVE scaling
// (first 3 hits full, then 0.9^n, floor 25%; supers unscaled per hit)
// and the recorded move list collapses to the authored sequence.
{
  let bad = [];
  for (const trial of TRIALS) {
    const def = FIGHTERS[trial.fighter];
    let combo = 0;
    let dmg = 0;
    const recorded = [];
    for (const moveId of trial.sequence) {
      const move = def.moves[moveId];
      if (move.kind === 'super' && move.hitDamages) {
        for (const hd of move.hitDamages) {
          dmg += hd; // supers bypass damageAtCombo (engine resolveHitEvent)
          combo += 1;
          recorded.push(moveId);
        }
      } else {
        dmg += damageAtCombo(move, combo);
        combo += 1;
        recorded.push(moveId);
      }
    }
    const collapsed = collapseComboMoves(recorded);
    const seqOk = collapsed.length === trial.sequence.length &&
      collapsed.every((x, i) => x === trial.sequence[i]);
    if (!seqOk) bad.push(`${trial.id}: collapsed ${collapsed} != ${trial.sequence}`);
    if (dmg < trial.targetDamage) bad.push(`${trial.id}: scaled dmg ${dmg} < target ${trial.targetDamage}`);
  }
  check('all 12 trials achievable with live scaling', bad.length === 0, bad.join(' | '));
}

// 22. J4r3 super fix: a multi-hit super must land ALL its hits — the
// template's knockdown applies only to the final hit now.
{
  for (const [fighter, hits, total] of [['raka', 3, 260], ['kirana', 5, 240]]) {
    const m = createMatch({ mode: 'training', seed: 7, p1Id: fighter });
    introDone(m);
    for (let i = 0; i < 56; i += 1) stepMatch(m, { right: true }, {});
    m.p1.meter = 250;
    stepMatch(m, { superPressed: true, super: true }, {});
    let maxCombo = 0;
    let maxDmg = 0;
    for (let i = 0; i < 120; i += 1) {
      stepMatch(m, {}, {});
      maxCombo = Math.max(maxCombo, m.p1.combo);
      maxDmg = Math.max(maxDmg, m.p1.comboDamage);
    }
    check(`${fighter} super lands all ${hits} hits`, maxCombo === hits, `combo=${maxCombo}`);
    check(`${fighter} super deals full ${total} dmg`, maxDmg === total, `dmg=${maxDmg}`);
    check(`${fighter} super ends with foe down`, m.p2.state === 'down' || m.p2.state === 'idle', `p2=${m.p2.state}`);
  }
}

// 23. J2r1 fix 1: a light that CONFIRMS cancels into heavy (light -> heavy).
{
  const m = createMatch({ mode: 'versus', seed: 7 });
  introDone(m);
  for (let i = 0; i < 56; i += 1) stepMatch(m, { right: true }, {});
  const hpBefore = m.p2.hp;
  stepMatch(m, { lightPressed: true, light: true }, {});
  for (let i = 0; i < 7; i += 1) stepMatch(m, {}, {}); // jab lands, hitstop
  stepMatch(m, { heavyPressed: true, heavy: true }, {}); // cancel into heavy
  let maxCombo = 0;
  for (let i = 0; i < 40; i += 1) {
    stepMatch(m, {}, {});
    maxCombo = Math.max(maxCombo, m.p1.combo);
  }
  check('light cancels into heavy on confirmed hit', maxCombo === 2, `combo=${maxCombo}`);
  check('cancel combo deals 40 + 70', hpBefore - m.p2.hp === 110, `dmg=${hpBefore - m.p2.hp}`);
}

// 24. J2r1 fix 1b: a WHIFFED move cannot cancel — the buffered press dies.
{
  const m = createMatch({ mode: 'versus', seed: 7 });
  introDone(m);
  // No walk-in: the jab whiffs from spawn distance.
  stepMatch(m, { lightPressed: true, light: true }, {});
  for (let i = 0; i < 8; i += 1) stepMatch(m, {}, {}); // jab in recovery
  stepMatch(m, { heavyPressed: true, heavy: true }, {}); // buffered, unconfirmed
  for (let i = 0; i < 30; i += 1) stepMatch(m, {}, {});
  check('whiffed jab never becomes a heavy', m.p1.currentMove === null && m.p1.combo === 0,
    `move=${m.p1.currentMove?.id} combo=${m.p1.combo}`);
  check('whiffed sequence deals no damage', m.p2.hp === MAX_HP, `p2 hp=${m.p2.hp}`);
}

// 25. J2r1 fix 3: a dash strike (crouch special) displaces forward.
{
  const m = createMatch({ mode: 'training', seed: 7 });
  introDone(m);
  m.p2.x = 1100; // dummy far away: no contact, pure displacement
  const x0 = m.p1.x;
  stepMatch(m, { down: true, specialPressed: true, special: true }, null);
  let maxX = x0;
  for (let i = 0; i < 40; i += 1) {
    stepMatch(m, {}, null);
    maxX = Math.max(maxX, m.p1.x);
  }
  check('dash strike displaces forward', maxX - x0 > 80, `dx=${Math.round(maxX - x0)}`);
}

// 26. J2r1 fix 4: a super whiffs out of range (no cross-stage hit).
{
  const m = createMatch({ mode: 'training', seed: 7 });
  introDone(m);
  m.p1.meter = 250;
  stepMatch(m, { superPressed: true, super: true }, null);
  for (let i = 0; i < 120; i += 1) stepMatch(m, {}, null);
  check('super whiffs out of range', m.p2.hp === MAX_HP, `p2 hp=${m.p2.hp}`);
  check('whiffed super still spends meter', m.p1.meter === 50, `meter=${m.p1.meter}`);
}

// 27. J2r1 fix 5: guard holds during blockstun, fails during hitstun.
{
  const m = createMatch({ mode: 'versus', seed: 7 });
  introDone(m);
  // P2 faces left (toward P1), so "away" is holding right.
  m.p2._holdRight = true;
  m.p2._holdDown = false;
  m.p2.state = 'blockstun';
  check('guard holds during blockstun',
    isBlocking(m, m.p2, m.p1, FIGHTERS.raka.moves.lightStand) === true);
  m.p2.state = 'hit';
  check('guard fails during hitstun',
    isBlocking(m, m.p2, m.p1, FIGHTERS.raka.moves.lightStand) === false);
  m.p2.state = 'idle';
  check('guard holds while idle',
    isBlocking(m, m.p2, m.p1, FIGHTERS.raka.moves.lightStand) === true);
}

// 28. J2r1 fix 1c: launcher jump-cancels into an air juggle (raka-04 route).
{
  const m = createMatch({ mode: 'versus', seed: 7 });
  introDone(m);
  for (let i = 0; i < 56; i += 1) stepMatch(m, { right: true }, {});
  stepMatch(m, { down: true, heavyPressed: true, heavy: true }, {});
  for (let i = 0; i < 14; i += 1) stepMatch(m, {}, {}); // launcher lands
  check('launcher launches (juggle setup)', m.p2.state === 'launched' || !m.p2.onGround,
    `state=${m.p2.state}`);
  // Hold up until the jump-cancel fires (p1 leaves the ground).
  for (let i = 0; i < 30 && m.p1.onGround; i += 1) stepMatch(m, { up: true }, {});
  check('launcher jump-cancels', !m.p1.onGround, `p1 onGround=${m.p1.onGround}`);
  stepMatch(m, { lightPressed: true, light: true }, {}); // air light juggle
  let maxCombo = 0;
  for (let i = 0; i < 40; i += 1) {
    stepMatch(m, {}, {});
    maxCombo = Math.max(maxCombo, m.p1.combo);
  }
  check('air light juggles the launched foe', maxCombo >= 2, `combo=${maxCombo}`);
}

// 29. J2r1 fix 8: AI pressed flags fire once per plan, not every tick.
{
  const m = createMatch({ mode: 'arcade', seed: 11, difficulty: 5 });
  introDone(m);
  m.p2.x = m.p1.x + 80; // point-blank: the CPU plan wants to attack
  let pressedTicks = 0;
  const N = 60;
  for (let i = 0; i < N; i += 1) {
    const inp = aiInput(m, m.p2, m.p1, 5);
    if (inp.lightPressed || inp.heavyPressed || inp.specialPressed || inp.superPressed ||
        inp.throwPressed || inp.counterPressed || inp.dashLeft || inp.dashRight) {
      pressedTicks += 1;
    }
  }
  check('AI attack presses fire once per plan, not every tick',
    pressedTicks > 0 && pressedTicks < N / 2, `pressedTicks=${pressedTicks}/${N}`);
}

// 30. J2r1 fix 10: a corrupt save normalizes to defaults instead of crashing.
{
  const store = {
    'senja-duel-save-v1': JSON.stringify({
      trialsPassed: null,
      palettesUnlocked: { raka: 'nope', kirana: [0, 1] },
      bestCombo: 'oops',
      ladderWins: 99,
    }),
  };
  globalThis.window = {
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
    },
  };
  const save = loadSave();
  check('corrupt save normalizes to defaults',
    Array.isArray(save.trialsPassed) && save.trialsPassed.length === 0 &&
    Array.isArray(save.palettesUnlocked.raka) && save.palettesUnlocked.raka[0] === 0 &&
    save.bestCombo === 0,
    `save=${JSON.stringify(save)}`);
  check('corrupt ladderWins clamps to 8', save.ladderWins === 8, `ladderWins=${save.ladderWins}`);
  const roundTripped = loadSave();
  check('normalized save persists in memory', roundTripped.trialsPassed.length === 0);
  delete globalThis.window;
}

// 31. J2r2 fix A: a projectile hit confirms its move, so special -> super
// can cancel during the originating recovery.
{
  const m = createMatch({ mode: 'versus', seed: 7 });
  introDone(m);
  for (let i = 0; i < 56; i += 1) stepMatch(m, { right: true }, {});
  m.p1.meter = 250;
  stepMatch(m, { specialPressed: true, special: true }, {}); // fireball
  let confirmed = false;
  for (let i = 0; i < 40 && !confirmed; i += 1) {
    stepMatch(m, {}, {});
    confirmed = m.p1._confirmedInstance === m.p1.moveInstance && m.p1.moveInstance != null;
  }
  check('projectile hit confirms the special', confirmed, `confirmed=${confirmed}`);
  // Still inside the special's recovery: press super -> must cancel now,
  // not after the special finishes. The press lands during the projectile's
  // 8-tick hitstop, so the cancel fires only once hitstop clears (~8 ticks
  // later); without the confirm the 8-frame buffer would expire first and
  // the super would never start from this press.
  stepMatch(m, { superPressed: true, super: true }, {});
  let cancelled = false;
  for (let i = 0; i < 15 && !cancelled; i += 1) {
    stepMatch(m, {}, {});
    cancelled = m.p1.currentMove?.id === 'super';
  }
  check('projectile confirm cancels into super', cancelled,
    `move=${m.p1.currentMove?.id}`);
}

// 32. J2r2 fix B: loadSave re-reads storage, so a newer profile written by
// another tab is not overwritten by this tab's stale cache.
{
  const store = { 'senja-duel-save-v1': JSON.stringify(defaultSave()) };
  globalThis.window = {
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
    },
  };
  const first = loadSave();
  saveSave({ ...first, totalWins: 5 });
  // Another tab writes a newer profile directly to storage.
  store['senja-duel-save-v1'] = JSON.stringify({
    ...defaultSave(), totalWins: 9, medals: ['Tangga 5'],
  });
  const fresh = loadSave();
  check('loadSave re-reads storage (two-tab freshness)',
    fresh.totalWins === 9 && fresh.medals.includes('Tangga 5'),
    `wins=${fresh.totalWins} medals=${JSON.stringify(fresh.medals)}`);
  delete globalThis.window;
}

// 33. J2r2 fix C: a trial completed on the match-winning KO is evaluated by
// finishFight's flush before results are saved (no resetRound clears it).
{
  const store = { 'senja-duel-save-v1': JSON.stringify(defaultSave()) };
  globalThis.window = {
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
    },
  };
  const m = createMatch({ mode: 'training', seed: 7 });
  introDone(m);
  // Deciding KO: p1 wins round 2 with a live combo completing raka-01
  // (single light jab, 40 dmg). The combo is never cleared before matchEnd.
  m.winner = 'p1';
  m.phase = 'matchEnd';
  m.p1.roundsWon = 2;
  m.p2.roundsWon = 0;
  m.maxCombo = { p1: 1, p2: 0 };
  m.totalDamage = { p1: 40, p2: 0 };
  m.timer = 3000;
  m.fightIndex = 0;
  m.p1.hp = 800;
  m.p2.hp = 0;
  m.p1.combo = 1;
  m.p1.comboMoves = ['lightStand'];
  m.p1.comboDamage = 40;
  const game = {
    match: m,
    save: loadSave(),
    fx: { announcements: [] },
    ui: {},
    ladderIndex: 0,
    trialSnapshot: ['lightStand'],
    trialDamage: 40,
    resultsShown: false,
    resultsTimer: 0,
  };
  finishFight(game);
  check('deciding-KO trial is awarded before results',
    game.save.trialsPassed.includes('raka-01'),
    `trials=${JSON.stringify(game.save.trialsPassed)}`);
  check('deciding-KO trial medal reaches the results screen',
    game.ui.results && game.ui.results.medalsEarned.includes('Cakar Perunggu'),
    `medals=${JSON.stringify(game.ui.results?.medalsEarned)}`);
  const stored = JSON.parse(store['senja-duel-save-v1']);
  check('deciding-KO trial persists to storage',
    stored.trialsPassed.includes('raka-01'),
    `stored=${JSON.stringify(stored.trialsPassed)}`);
  check('deciding-KO flush adds no combat announcement',
    game.fx.announcements.length === 0, `ann=${game.fx.announcements.length}`);
  delete globalThis.window;
}

// 34. J2r2 fix B (fallback): when storage throws, loadSave/saveSave fall
// back to the in-memory profile instead of crashing.
{
  globalThis.window = {
    localStorage: {
      getItem: () => { throw new Error('denied'); },
      setItem: () => { throw new Error('denied'); },
    },
  };
  const fallback = loadSave();
  check('storage failure falls back to memory save',
    Array.isArray(fallback.trialsPassed) && typeof fallback.bestCombo === 'number',
    `save=${JSON.stringify(fallback)}`);
  saveSave({ ...fallback, totalWins: 3 });
  const again = loadSave();
  check('memory profile survives storage failure', again.totalWins === 3,
    `wins=${again.totalWins}`);
  delete globalThis.window;
}

// 35. J2r3 fix D1: dojo reset during sudden death keeps 1 HP (first hit
// still wins) and restarts the 15 s timer.
{
  const m = createMatch({ mode: 'training', seed: 7 });
  introDone(m);
  m.suddenDeath = true;
  m.p1.hp = 1;
  m.p2.hp = 1;
  m.timer = 100;
  stepMatch(m, { reset: true }, null);
  check('dojo reset in sudden death keeps 1 HP',
    m.p1.hp === 1 && m.p2.hp === 1, `hp=${m.p1.hp}/${m.p2.hp}`);
  check('dojo reset in sudden death restarts the 15s timer',
    m.timer === 15 * 60, `timer=${m.timer}`);
  check('dojo reset in sudden death keeps the flag', m.suddenDeath === true);
}

// 36. J2r3 fix D2: throwing a rising opponent grounds it completely.
{
  const m = createMatch({ mode: 'versus', seed: 7 });
  introDone(m);
  for (let i = 0; i < 56; i += 1) stepMatch(m, { right: true }, {});
  // Put p2 just off the ground, still rising (mid-jump).
  m.p2.y = GROUND_Y - 10;
  m.p2.vy = -8;
  m.p2.onGround = false;
  m.p2.state = 'jump';
  m.p2.stateFrame = 0;
  const result = resolveHitEvent(m, m.p1, m.p2, FIGHTERS.raka.moves.throw);
  check('throw hits a rising opponent', result === 'hit', `result=${result}`);
  check('thrown victim is down', m.p2.state === 'down', `state=${m.p2.state}`);
  check('thrown victim is grounded', m.p2.onGround === true && m.p2.y === GROUND_Y,
    `onGround=${m.p2.onGround} y=${m.p2.y}`);
  check('thrown victim vertical velocity cleared', m.p2.vy === 0, `vy=${m.p2.vy}`);
  // Integration must not lift the victim back into the air.
  for (let i = 0; i < 10; i += 1) stepMatch(m, {}, {});
  check('thrown victim stays on the floor', m.p2.y === GROUND_Y && m.p2.onGround === true,
    `y=${m.p2.y} onGround=${m.p2.onGround}`);
}

// 37. J2r3 fix D3: a knocked-down fighter renders lying low and wide,
// not standing upright.
{
  const down = {
    id: 'raka', x: 600, y: GROUND_Y, facing: 1,
    state: 'down', stateFrame: 0, currentMove: null,
  };
  const pose = poseFor(down, 0);
  check('knockdown pose lies low',
    pose.head[1] > GROUND_Y - 30 && pose.hip[1] > GROUND_Y - 20,
    `head y=${pose.head[1]} hip y=${pose.hip[1]}`);
  check('knockdown pose is wide',
    Math.abs(pose.head[0] - pose.backFoot[0]) > 50,
    `head x=${pose.head[0]} backFoot x=${pose.backFoot[0]}`);
  const idlePose = poseFor({ ...down, state: 'idle' }, 0);
  check('knockdown pose differs from standing',
    idlePose.head[1] < GROUND_Y - 100, `idle head y=${idlePose.head[1]}`);
}

// 38-40. J2r5 fix: melee collision is collected from ONE post-preparation
// snapshot, so P1 and P2 attacks resolve at the same simulation instant.
function setupSnapshotHit(attackingSlot, defenderX = 588) {
  const match = createMatch({
    mode: 'versus',
    p1Id: 'raka',
    p2Id: 'raka',
  });
  match.phase = 'fight';
  match.p1.x = 470;
  match.p2.x = defenderX;
  const attacker = match[attackingSlot];
  const move = FIGHTERS.raka.moves.lightStand;
  startMove(match, attacker, move);
  // prepareFighterTick increments once, reaching the LAST active frame.
  attacker.moveFrame = move.startup + move.active - 2;
  return match;
}

// 38. P2 walks into P1's reach on P1's last active frame: the hit lands.
{
  const m = setupSnapshotHit('p1');
  stepMatch(m, {}, { left: true });
  check('snapshot: P2 walking into P1 last active frame is hit',
    m.p2.hp === MAX_HP - 40, `p2 hp=${m.p2.hp}`);
}

// 39. Mirrored case must produce the same result (slot symmetry).
{
  const m = setupSnapshotHit('p2');
  stepMatch(m, { right: true }, {});
  check('snapshot: P1 walking into P2 last active frame is hit (mirrored)',
    m.p1.hp === MAX_HP - 40, `p1 hp=${m.p1.hp}`);
}

// 40. P2 dashes OUT of P1's reach before the common snapshot: no stale hit.
{
  const m = setupSnapshotHit('p1', 587);
  m.p2.state = 'walk';
  m.p2.dashTime = 1;
  m.p2.dashDir = 1;
  stepMatch(m, {}, {});
  check('snapshot: P2 dashing out of reach takes no stale hit',
    m.p2.hp === MAX_HP, `p2 hp=${m.p2.hp}`);
}

// 41. J2r5 fix: sudden death must not carry stale combat state (timeout path).
{
  const m = createMatch({ mode: 'versus', p1Id: 'raka', p2Id: 'raka', seed: 7 });
  introDone(m);
  m.p1.hp = 500;
  m.p2.hp = 500;
  m.timer = 1;
  // Stale combat state live at the timeout: P1 mid-light, P2 mid-projectile
  // with a projectile in flight and stuck in hit stun.
  startMove(m, m.p1, FIGHTERS.raka.moves.lightStand);
  m.p1.moveFrame = FIGHTERS.raka.moves.lightStand.startup;
  startMove(m, m.p2, FIGHTERS.raka.moves.specialStand);
  spawnProjectile(m, m.p2);
  m.p2.state = 'hit';
  m.p2._stun = 30;
  m.p1.meter = 150;
  m.p1.roundsWon = 1;
  m.p1.palette = 2;
  check('sudden death setup: projectile in flight',
    m.projectiles.length === 1, `n=${m.projectiles.length}`);
  stepMatch(m, {}, {});
  check('sudden death: flag set + intro',
    m.suddenDeath === true && m.phase === 'intro',
    `sudden=${m.suddenDeath} phase=${m.phase}`);
  check('sudden death: both fighters at 1 HP',
    m.p1.hp === 1 && m.p2.hp === 1, `hp=${m.p1.hp}/${m.p2.hp}`);
  check('sudden death: no stale active move',
    m.p1.currentMove === null && m.p2.currentMove === null);
  check('sudden death: fighters idle at spawn',
    m.p1.state === 'idle' && m.p2.state === 'idle' &&
    m.p1.x === 470 && m.p2.x === 810,
    `states=${m.p1.state}/${m.p2.state} x=${m.p1.x}/${m.p2.x}`);
  check('sudden death: projectiles cleared',
    m.projectiles.length === 0, `n=${m.projectiles.length}`);
  check('sudden death: 15 s timer', m.timer === 15 * 60, `timer=${m.timer}`);
  check('sudden death: round wins, meter, palette kept',
    m.p1.roundsWon === 1 && m.p1.meter === 150 && m.p1.palette === 2,
    `won=${m.p1.roundsWon} meter=${m.p1.meter} pal=${m.p1.palette}`);
  // Step through the 45-frame intro + one fight tick: nobody takes a hit.
  for (let i = 0; i < 46; i += 1) stepMatch(m, {}, {});
  check('sudden death: no stale hit decides first-hit-wins',
    m.p1.hp === 1 && m.p2.hp === 1, `hp=${m.p1.hp}/${m.p2.hp}`);
}

// 42. J2r5 fix: mutual KO (not sudden death yet) also starts sudden death fresh.
{
  const m = createMatch({ mode: 'versus', seed: 7 });
  introDone(m);
  for (let i = 0; i < 56; i += 1) stepMatch(m, { right: true }, {});
  m.p1.hp = 10;
  m.p2.hp = 10;
  // Same-tick trade (test 20 pattern): Raka's jab starts 1f slower, so P2
  // (Kirana, 5f) presses 1 tick later — both go active on the same tick.
  stepMatch(m, { lightPressed: true, light: true }, {});
  stepMatch(m, {}, { lightPressed: true, light: true });
  for (let i = 0; i < 30; i += 1) stepMatch(m, {}, {});
  check('mutual KO starts sudden death', m.suddenDeath === true,
    `sudden=${m.suddenDeath}`);
  check('mutual KO sudden death: both at 1 HP',
    m.p1.hp === 1 && m.p2.hp === 1, `hp=${m.p1.hp}/${m.p2.hp}`);
  check('mutual KO sudden death: no stale moves',
    m.p1.currentMove === null && m.p2.currentMove === null);
  check('mutual KO sudden death: fighters at spawn',
    m.p1.x === 470 && m.p2.x === 810, `x=${m.p1.x}/${m.p2.x}`);
}

// 43. J2r6 fix D1: mutual KO emits the completed combos as 'combo-end'
// events before the sudden-death reset erases them (J2's exact trace:
// Raka 35 HP, Kirana 40 HP, 60 px apart, standing lights active together).
{
  const m = createMatch({ mode: 'training', seed: 7 });
  introDone(m);
  m.p1.x = 470;
  m.p2.x = 530;
  m.p1.hp = 35;
  m.p2.hp = 40;
  const p1Move = FIGHTERS.raka.moves.lightStand;
  const p2Move = FIGHTERS.kirana.moves.lightStand;
  startMove(m, m.p1, p1Move);
  startMove(m, m.p2, p2Move);
  m.p1.moveFrame = p1Move.startup + p1Move.active - 2;
  m.p2.moveFrame = p2Move.startup + p2Move.active - 2;
  stepMatch(m, {}, {});
  check('mutual KO starts sudden death', m.suddenDeath === true,
    `sudden=${m.suddenDeath}`);
  check('mutual KO sudden death: both at 1 HP',
    m.p1.hp === 1 && m.p2.hp === 1, `hp=${m.p1.hp}/${m.p2.hp}`);
  const ends = m.events.filter((e) => e.type === 'combo-end');
  const p1End = ends.find((e) => e.attacker === 'p1');
  const p2End = ends.find((e) => e.attacker === 'p2');
  check('mutual KO emits P1 combo-end with the completed combo',
    p1End !== undefined && p1End.comboMoves.join(',') === 'lightStand' &&
    p1End.comboDamage === 40,
    `p1=${JSON.stringify(p1End)}`);
  check('mutual KO emits P2 combo-end with the completed combo',
    p2End !== undefined && p2End.comboMoves.join(',') === 'lightStand' &&
    p2End.comboDamage === 35,
    `p2=${JSON.stringify(p2End)}`);
}

// 44. J2r6 fix D1: the emitted payload awards raka-01 via checkTrials.
// (Resets the in-memory profile first: test 34 set the sticky
// storageUnavailable flag, so loadSave returns the in-memory profile;
// persistence to storage is already proven by test 33.)
{
  saveSave(defaultSave());
  const game = {
    match: { p1: { id: 'raka' } },
    save: loadSave(),
    fx: { announcements: [] },
    ui: {},
  };
  const awarded = checkTrials(game, ['lightStand'], 40);
  check('combo-end payload awards raka-01',
    awarded.some((t) => t.id === 'raka-01'),
    `awarded=${JSON.stringify(awarded.map((t) => t.id))}`);
  check('combo-end payload records the trial in the save',
    game.save.trialsPassed.includes('raka-01'),
    `trials=${JSON.stringify(game.save.trialsPassed)}`);
  // Negative: damage below the 40 target awards nothing (fresh profile).
  saveSave(defaultSave());
  const game2 = {
    match: { p1: { id: 'raka' } },
    save: loadSave(),
    fx: { announcements: [] },
    ui: {},
  };
  const awarded2 = checkTrials(game2, ['lightStand'], 39);
  check('combo-end payload below target awards nothing',
    awarded2.length === 0, `awarded=${JSON.stringify(awarded2.map((t) => t.id))}`);
}

// 45. J2r6 fix D2: a fighter against the left wall keeps its place and the
// pair is separated to exactly the 52 px minimum (J2's example: 32 / 79.4).
{
  const m = createMatch({ mode: 'versus', seed: 7 });
  introDone(m);
  m.p1.x = 32;
  m.p2.x = 84;
  stepMatch(m, {}, { left: true });
  check('wall: left-wall fighter keeps its place, gap restored to 52',
    m.p1.x === 32 && m.p2.x === 84, `x=${m.p1.x}/${m.p2.x}`);
  check('wall: final gap is exactly the minimum',
    m.p2.x - m.p1.x === 52, `gap=${m.p2.x - m.p1.x}`);
}

// 46. J2r6 fix D2, mirrored: either player at either wall gets the same gap.
{
  // P2 against the left wall, P1 walks into it.
  const m = createMatch({ mode: 'versus', seed: 7 });
  introDone(m);
  m.p2.x = 32;
  m.p1.x = 84;
  stepMatch(m, { left: true }, {});
  check('wall (mirrored): gap restored to 52 with P2 at the wall',
    m.p2.x === 32 && m.p1.x === 84, `x=${m.p1.x}/${m.p2.x}`);
  // P1 against the right wall, P2 walks into it.
  const n = createMatch({ mode: 'versus', seed: 7 });
  introDone(n);
  n.p1.x = 1248;
  n.p2.x = 1196;
  stepMatch(n, {}, { right: true });
  check('wall (right): gap restored to 52 with P1 at the wall',
    n.p1.x === 1248 && n.p2.x === 1196, `x=${n.p1.x}/${n.p2.x}`);
}

// 47. J2r7 fix N1: a guard begun exactly 6 frames before impact counters.
// Raka lightStand is active at moveFrame 6-8, so the impact lands on the
// tick 6 after the jab starts. P2 starts holding down on that same tick:
// guardTimer 0,1,2,3,4,5,6 -> 6 <= COUNTER_WINDOW -> Tangkis Balik (60).
{
  const m = createMatch({ mode: 'versus', seed: 7 });
  introDone(m);
  for (let i = 0; i < 56; i += 1) stepMatch(m, { right: true }, {});
  const hpBefore = m.p1.hp;
  stepMatch(m, { lightPressed: true, light: true }, { down: true });
  for (let i = 0; i < 6; i += 1) stepMatch(m, {}, { down: true });
  const reflected = hpBefore - m.p1.hp;
  check('counter at exactly 6 frames reflects 60',
    reflected === 60, `reflected=${reflected}`);
  check('counter at exactly 6 frames leaves defender unharmed',
    m.p2.hp === MAX_HP, `p2 hp=${m.p2.hp}`);
}

// 48. J2r7 fix N1, boundary the other way: a guard begun 7 frames before
// impact is an ordinary block (chip 4), not a counter.
{
  const m = createMatch({ mode: 'versus', seed: 7 });
  introDone(m);
  for (let i = 0; i < 56; i += 1) stepMatch(m, { right: true }, {});
  const hpBefore = m.p2.hp;
  stepMatch(m, {}, { down: true }); // guard starts one tick before the jab
  stepMatch(m, { lightPressed: true, light: true }, { down: true });
  for (let i = 0; i < 6; i += 1) stepMatch(m, {}, { down: true });
  check('guard at 7 frames blocks for chip 4, no reflect',
    m.p2.hp === hpBefore - 4 && m.p1.hp === MAX_HP,
    `p2 hp=${m.p2.hp} p1 hp=${m.p1.hp}`);
}

// 49. J2r7 fix N2: the grounded launcher does not consume an additional
// airborne hit — three additional juggle hits land, the fourth is rejected.
{
  const m = createMatch({ mode: 'versus', seed: 7 });
  introDone(m);
  const launcher = MOVE_DEFS.heavyCrouch;
  const jab = MOVE_DEFS.lightStand;
  const r0 = resolveHitEvent(m, m.p1, m.p2, launcher);
  check('launcher hits and launches',
    r0 === 'hit' && m.p2.state === 'launched', `r=${r0} state=${m.p2.state}`);
  check('launcher leaves juggleCount 0',
    m.p2.juggleCount === 0, `juggleCount=${m.p2.juggleCount}`);
  const results = [];
  for (let i = 0; i < 4; i += 1) {
    m.p1.moveInstance += 1; // fresh move instance per hit (hitBy dedup)
    results.push(resolveHitEvent(m, m.p1, m.p2, jab));
  }
  check('three additional juggle hits land',
    results[0] === 'hit' && results[1] === 'hit' && results[2] === 'hit',
    `results=${JSON.stringify(results)}`);
  check('fourth additional juggle hit rejected',
    results[3] === 'none', `r4=${results[3]}`);
  check('juggleCount caps at 3',
    m.p2.juggleCount === 3, `juggleCount=${m.p2.juggleCount}`);
}

// 50. J2r7 fix N3: resetMatch zeroes both meters; resetRound still keeps them.
{
  const m = createMatch({ mode: 'versus', seed: 7 });
  introDone(m);
  m.p1.meter = 230;
  m.p2.meter = 160;
  m.p1.roundsWon = 1;
  m.round = 2;
  resetMatch(m);
  check('rematch zeroes both meters',
    m.p1.meter === 0 && m.p2.meter === 0,
    `meters=${m.p1.meter}/${m.p2.meter}`);
  check('rematch resets round and wins',
    m.round === 1 && m.p1.roundsWon === 0 && m.p2.roundsWon === 0,
    `round=${m.round} wins=${m.p1.roundsWon}/${m.p2.roundsWon}`);
  // Between rounds the meter is still preserved (resetRound untouched).
  const n = createMatch({ mode: 'versus', seed: 7 });
  introDone(n);
  n.p1.meter = 230;
  n.p2.meter = 160;
  resetRound(n);
  check('resetRound still preserves meter',
    n.p1.meter === 230 && n.p2.meter === 160,
    `meters=${n.p1.meter}/${n.p2.meter}`);
}

// 51. J2r8 fix: a cross-up guard counters on its starting tick.
// Raka crossed to Kirana's left while airborne; Kirana still faces right
// from the previous tick. She presses right (away from Raka's new side).
// The guard clock must use the FINAL facing (left after she turns), not
// the stale right-facing: guardTimer 0 -> counter reflects 82 (1.5x55).
{
  const m = createMatch({ mode: 'versus', seed: 7 });
  m.phase = 'fight';
  Object.assign(m.p1, {
    x: 599, y: 590, vx: -2.94, vy: 5, facing: -1,
    onGround: false, state: 'jump',
  });
  Object.assign(m.p2, {
    x: 600, facing: 1, guardTimer: 99, _wasBlocking: false,
  });
  startMove(m, m.p1, FIGHTERS.raka.moves.lightAir);
  m.p1.moveFrame = 5;
  stepMatch(m, {}, { right: true });
  check('cross-up guard turns to face the attacker',
    m.p2.facing === -1, `facing=${m.p2.facing}`);
  check('cross-up guard starts the clock on its first tick',
    m.p2.guardTimer === 0, `guardTimer=${m.p2.guardTimer}`);
  check('cross-up guard counters for 82, defender unharmed',
    m.p1.hp === 918 && m.p2.hp === MAX_HP,
    `p1 hp=${m.p1.hp} p2 hp=${m.p2.hp}`);
  check('cross-up guard emits a counter event',
    m.events.some((e) => e.type === 'counter'));
}

// 52. J2r8 fix, boundary the other way: the cross-up guard gains no extra
// tick — a guard actually begun 7 ticks before impact reads 7 and blocks.
{
  const m = createMatch({ mode: 'versus', seed: 7 });
  m.phase = 'fight';
  Object.assign(m.p1, {
    x: 599, y: 590, vx: -2.94, vy: 5, facing: -1,
    onGround: false, state: 'jump',
  });
  Object.assign(m.p2, {
    x: 600, facing: 1, guardTimer: 99, _wasBlocking: false,
  });
  let clockOk = true;
  for (let age = 0; age <= 7; age += 1) {
    prepareFighterTick(m, m.p2, m.p1, { right: true });
    if (m.p2.guardTimer !== age) clockOk = false;
  }
  check('cross-up guard clock counts 0..7 with no extra tick',
    clockOk, `guardTimer=${m.p2.guardTimer}`);
  const result = resolveHitEvent(
    m, m.p1, m.p2, FIGHTERS.raka.moves.lightAir,
  );
  check('cross-up guard at 7 frames blocks for chip 5, no reflect',
    result === 'block' && m.p2.hp === 995 && m.p1.hp === MAX_HP,
    `result=${result} p2 hp=${m.p2.hp} p1 hp=${m.p1.hp}`);
}

// 53. J2r9 fix N1: a wake-up hit preserves the completed combo —
// the down-recovery clear emits 'combo-end' for the old route before
// the new hit starts a fresh combo in the same tick.
{
  const m = createMatch({ mode: 'training', seed: 7 });
  introDone(m);
  m.p1.x = 470;
  m.p2.x = 530;
  m.p1.combo = 2;
  m.p1.comboMoves = ['heavyCrouch', 'lightAir'];
  m.p1.comboDamage = 145;
  m.p2.state = 'down';
  m.p2._stun = 1;
  startMove(m, m.p1, FIGHTERS.raka.moves.lightStand);
  m.p1.moveFrame = 5;
  stepMatch(m, {}, {});
  const ended = m.events.find((e) =>
    e.type === 'combo-end' &&
    e.attacker === 'p1' &&
    JSON.stringify(e.comboMoves) ===
      JSON.stringify(['heavyCrouch', 'lightAir']) &&
    e.comboDamage === 145,
  );
  check('wake-up recovery emits combo-end for the completed route',
    ended !== undefined, `events=${JSON.stringify(m.events.map((e) => e.type))}`);
  check('wake-up hit starts a fresh one-hit combo',
    m.p1.combo === 1 &&
    JSON.stringify(m.p1.comboMoves) === JSON.stringify(['lightStand']),
    `combo=${m.p1.combo} moves=${JSON.stringify(m.p1.comboMoves)}`);
}

// 54. J2r9 fix N2: paused dojo R calls resetRound (not resetMatch) —
// round 2, a round win and meter survive the paused reset.
{
  const m = createMatch({ mode: 'training', seed: 7 });
  introDone(m);
  m.round = 2;
  m.p1.roundsWon = 1;
  m.p1.meter = 230;
  m.p2.meter = 160;
  m.p1.hp = 500;
  m.p1.x = 700;
  const ui = createUI();
  ui.screen = 'pause';
  ui.prevScreen = 'training';
  const input = createInput();
  input.resetPressed = true;
  const game = {
    ui, input, match: m, audio: null,
    fx: { announcements: [] }, save: loadSave(),
    mode: 'training', ladderIndex: 0,
    resultsShown: false, resultsTimer: 0,
    trialSnapshot: [], trialDamage: 0, menu: {},
  };
  update(game);
  check('paused dojo reset keeps the round number',
    m.round === 2, `round=${m.round}`);
  check('paused dojo reset keeps round wins and meter',
    m.p1.roundsWon === 1 && m.p1.meter === 230 && m.p2.meter === 160,
    `wins=${m.p1.roundsWon} meters=${m.p1.meter}/${m.p2.meter}`);
  check('paused dojo reset restores positions and HP',
    m.p1.x === 470 && m.p2.x === 810 && m.p1.hp === MAX_HP,
    `x=${m.p1.x}/${m.p2.x} hp=${m.p1.hp}`);
  check('paused dojo reset returns to training',
    ui.screen === 'training', `screen=${ui.screen}`);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
