// SENJA DUEL — combat engine.
//
// DOM-free, fixed 60 Hz tick, deterministic: the only randomness comes from
// a seeded mulberry32 generator stored on the match. Coordinates use the
// fighter's feet as the origin (x = horizontal, y = height above ground
// subtracted from GROUND_Y — y IS the feet position, feet rest at
// GROUND_Y). A fighter faces its foe automatically while idle or walking.
//
// Input objects (one per player per tick) may carry held directions
// (left/right/up/down), held buttons (light/heavy/special) and rising-edge
// flags (lightPressed/heavyPressed/specialPressed/superPressed/
// throwPressed/counterPressed/dashLeft/dashRight/reset/continuePressed/
// retryPressed). The engine never reads the clock or the DOM.

import {
  CANVAS_W,
  GROUND_Y,
  TICK_HZ,
  ROUND_TIME,
  MAX_HP,
  MAX_METER,
  SUPER_COST,
  GRAVITY,
  DASH_SPEED,
  DASH_FRAMES,
  CHIP_RATE,
  COUNTER_MULT,
  COUNTER_WINDOW,
  JUGGLE_LIMIT,
  HITSTOP,
  BLOCKSTUN,
  HITSTUN,
  METER_GAIN,
  ROUND_WINS_TO_WIN,
  TIMER_SUDDEN_DEATH,
  INTRO_FRAMES,
  SUDDEN_DEATH_INTRO_FRAMES,
  KO_FRAMES,
  ROUND_END_FRAMES,
  moveTotalFrames,
  damageAtCombo,
  INPUT_BUFFER_FRAMES,
} from './config.js';

import { FIGHTERS, LADDER, TRIALS } from './fighters.js';

/**
 * Preserve a completed combo before clearing its live record.
 *
 * Another impact can start a new combo later in this same tick, so the
 * application cannot reliably detect completion from combo === 0 alone.
 */
function clearCombo(match, fighter) {
  if (fighter.combo > 0) {
    emitEvent(match, 'combo-end', {
      attacker: fighter === match.p1 ? 'p1' : 'p2',
      comboMoves: [...fighter.comboMoves],
      comboDamage: fighter.comboDamage,
    });
  }

  fighter.combo = 0;
  fighter.comboDamage = 0;
  fighter.comboMoves = [];
}

function queueCombatCommand(fighter, raw = {}) {
  const flags = [
    'lightPressed',
    'heavyPressed',
    'specialPressed',
    'superPressed',
    'throwPressed',
  ];

  if (!flags.some((key) => raw[key] === true)) return;

  const command = {
    down: raw.down === true || raw.downPressed === true,
  };

  for (const key of flags) command[key] = raw[key] === true;

  fighter.buffer = {
    frames: INPUT_BUFFER_FRAMES,
    input: command,
  };
}

function beginJump(match, fighter) {
  fighter.vy = FIGHTERS[fighter.id].jumpV;
  fighter.onGround = false;
  fighter.jumpBuffer = 6;
  fighter._jumpCut = false;
  fighter.dashTime = 0;
  setFighterState(fighter, 'jump');

  emitEvent(match, 'jump', {
    attacker: fighter === match.p1 ? 'p1' : 'p2',
    x: fighter.x,
    y: fighter.y,
  });
}

function cancelTier(move) {
  if (move.kind === 'super') return 4;
  if (move.button === 'light') return 1;
  if (move.button === 'heavy') return 2;
  return 3;
}

/** Half-width of a fighter's body for push-apart collision. */
const BODY_HALF_WIDTH = 26;
/** Floor margin: fighters cannot leave the stage. */
const FLOOR_MARGIN = 32;
/** Frames a knocked-down fighter stays on the floor. */
const DOWN_FRAMES = 42;
/** Launch velocity of a launcher hit. */
const LAUNCH_VY = -9.5;
/** Upward pop of a juggle hit on an airborne foe. */
const JUGGLE_VY = -4.5;
/** States in which a fighter cannot start a new action. */
const LOCKED_STATES = new Set(['hit', 'blockstun', 'launched', 'down', 'ko']);

/** Seeded RNG (mulberry32) with inspectable state. */
export function mulberry32(seed = 1337) {
  let state = Number(seed) >>> 0;
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  random.state = () => state;
  random.setState = (next) => {
    state = Number(next) >>> 0;
  };
  return random;
}

/** Clamp a number into [minimum, maximum]. */
export function clamp(value, minimum, maximum) {
  return value < minimum ? minimum : value > maximum ? maximum : value;
}

/** Fresh progression profile (arcade wins, medals, trials, bests). */
export function createProgression(saved = {}) {
  return {
    ladderWins: saved.ladderWins ?? 0,
    medals: [...(saved.medals ?? [])],
    trialsPassed: [...(saved.trialsPassed ?? [])],
    bestCombo: saved.bestCombo ?? 0,
    bestScore: saved.bestScore ?? 0,
    totalMatches: saved.totalMatches ?? 0,
    totalWins: saved.totalWins ?? 0,
  };
}

/** Fresh fighter state at position x, facing 1 (right) or -1 (left). */
export function createFighterState(fighterId, x, facing) {
  const def = FIGHTERS[fighterId];
  if (!def) throw new RangeError(`Unknown fighter: ${fighterId}`);
  return {
    id: fighterId,
    x,
    y: GROUND_Y,
    vx: 0,
    vy: 0,
    facing,
    hp: MAX_HP,
    meter: 0,
    state: 'idle',
    stateFrame: 0,
    currentMove: null,
    moveFrame: 0,
    moveInstance: 0,
    roundsWon: 0,
    combo: 0,
    comboDamage: 0,
    comboMoves: [],
    juggleCount: 0,
    blocking: false,
    onGround: true,
    palette: 0,
    hitBy: new Set(),
    counterFrames: 0,
    guardTimer: 0,
    _wasBlocking: false,
    dashTime: 0,
    dashDir: 0,
    jumpBuffer: 0,
    // True once an early up-release has cut this jump's rise.
    _jumpCut: false,
    buffer: null,
    lastAdvantage: 0,
    superHitsLanded: 0,
  };
}

/**
 * Fresh match. opts: {p1Id, p2Id, mode ('versus'|'arcade'|'training'),
 * seed, fightIndex, difficulty, dummyState ('idle'|'block'|'jump'|'cpu'),
 * p1Palette, p2Palette}.
 */
export function createMatch(opts = {}) {
  const p1Id = opts.p1Id ?? 'raka';
  const p2Id = opts.p2Id ?? 'kirana';
  const match = {
    p1: createFighterState(p1Id, 470, 1),
    p2: createFighterState(p2Id, 810, -1),
    round: 1,
    timer: ROUND_TIME * TICK_HZ,
    phase: 'intro',
    phaseFrame: 0,
    winner: null,
    roundWinner: null,
    events: [],
    projectiles: [],
    seed: opts.seed ?? 7,
    rng: mulberry32(opts.seed ?? 7),
    mode: opts.mode ?? 'versus',
    tick: 0,
    fightIndex: opts.fightIndex ?? 0,
    difficulty: opts.difficulty ?? 4,
    dummyState: opts.dummyState ?? 'idle',
    hitstop: 0,
    freeze: 0,
    suddenDeath: false,
    maxCombo: { p1: 0, p2: 0 },
    totalDamage: { p1: 0, p2: 0 },
    ladderWins: 0,
    startTick: 0,
    frameData: { p1: null, p2: null },
    progression: createProgression(opts.saved ?? {}),
    _prevReset1: false,
    _moveSerial: 0,
    _aiClock: 0,
    _aiPlan: null,
  };
  if (opts.p1Palette) match.p1.palette = opts.p1Palette;
  if (opts.p2Palette) match.p2.palette = opts.p2Palette;
  return match;
}

/** Push one event onto the match's per-tick event list. */
export function emitEvent(match, type, details = {}) {
  match.events.push({ type, tick: match.tick, ...details });
}

/** Switch a fighter to a new state, resetting its state clock. */
export function setFighterState(fighter, state) {
  fighter.state = state;
  fighter.stateFrame = 0;
  if (state !== 'attack' && state !== 'throw' && state !== 'super') {
    fighter.currentMove = null;
    fighter.moveFrame = 0;
  }
}

/** Reset both fighters to the start of a round (positions, HP, timer). */
export function resetRound(match) {
  for (const [fighter, x, facing] of [
    [match.p1, 470, 1],
    [match.p2, 810, -1],
  ]) {
    const keep = {
      roundsWon: fighter.roundsWon,
      palette: fighter.palette,
      meter: fighter.meter,
    };
    const fresh = createFighterState(fighter.id, x, facing);

    // Restarting sudden death must preserve its first-hit-wins health.
    if (match.suddenDeath) fresh.hp = 1;

    Object.assign(fighter, fresh, keep);
  }
  match.projectiles = [];
  match.timer = (match.suddenDeath ? TIMER_SUDDEN_DEATH : ROUND_TIME) * TICK_HZ;
  match.phase = 'intro';
  match.phaseFrame = 0;
  match.roundWinner = null;
  match.hitstop = 0;
  match.freeze = 0;
}

/** Reset the whole match to round 1 (used for rematch / retry). */
export function resetMatch(match) {
  match.p1.roundsWon = 0;
  match.p2.roundsWon = 0;
  match.p1.meter = 0;
  match.p2.meter = 0;
  match.round = 1;
  match.winner = null;
  match.suddenDeath = false;
  match.maxCombo = { p1: 0, p2: 0 };
  match.totalDamage = { p1: 0, p2: 0 };
  match.startTick = match.tick;
  resetRound(match);
}

/** Axis-aligned hurtbox of a fighter (feet origin, body above feet). */
export function hurtboxFor(fighter) {
  const crouched =
    fighter.state === 'crouch' || fighter.state === 'block' ||
    (fighter.currentMove && fighter.currentMove.stance === 'crouch');
  const height = fighter.state === 'down' ? 26 : crouched ? 92 : 132;
  const width = fighter.state === 'down' ? 96 : 52;
  return {
    x: fighter.x - width / 2,
    y: fighter.y - height,
    w: width,
    h: height,
  };
}

/** Axis-aligned hitbox of a fighter's current active move, or null. */
export function hitboxFor(fighter) {
  const move = fighter.currentMove;

  if (
    !move ||
    !['attack', 'throw', 'super'].includes(fighter.state) ||
    move.kind === 'projectile'
  ) {
    return null;
  }

  if (
    fighter.moveFrame < move.startup ||
    fighter.moveFrame >= move.startup + move.active
  ) {
    return null;
  }

  const height =
    move.kind === 'low' ? 44 :
    move.kind === 'launcher' ? 150 :
    70;

  return {
    x: fighter.facing === 1
      ? fighter.x + 10
      : fighter.x - 10 - move.range,
    y: move.kind === 'low'
      ? fighter.y - 44
      : fighter.y - 128,
    w: move.range,
    h: height,
  };
}


/** True when two axis-aligned rects overlap. */
export function rectanglesOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/** True when the fighter may start a new action this tick. */
export function canAct(fighter) {
  return (
    !LOCKED_STATES.has(fighter.state) &&
    fighter.state !== 'attack' &&
    fighter.state !== 'throw' &&
    fighter.state !== 'super' &&
    fighter.state !== 'counter'
  );
}

/**
 * Pick the move for a pressed button, given stance. Returns the move def
 * or null. Super/throw/counter are chosen by their dedicated flags first.
 */
export function moveForCommand(fighter, input) {
  const def = FIGHTERS[fighter.id];
  if (input.superPressed && fighter.meter >= SUPER_COST && fighter.onGround) {
    return def.moves.super;
  }
  if (input.throwPressed && fighter.onGround) return def.moves.throw;
  const button = input.lightPressed
    ? 'light'
    : input.heavyPressed
      ? 'heavy'
      : input.specialPressed
        ? 'special'
        : null;
  if (!button) return null;
  if (!fighter.onGround) {
    return button === 'light'
      ? def.moves.lightAir
      : button === 'heavy'
        ? def.moves.heavyAir
        : def.moves.specialAir;
  }
  if (input.down) {
    return button === 'light'
      ? def.moves.lightCrouch
      : button === 'heavy'
        ? def.moves.heavyCrouch
        : def.moves.specialCrouch;
  }
  return button === 'light'
    ? def.moves.lightStand
    : button === 'heavy'
      ? def.moves.heavyStand
      : def.moves.specialStand;
}

/** Begin a move: set state, frame clock, instance id, meter cost, freeze. */
export function startMove(match, fighter, move) {
  match._moveSerial += 1;
  fighter.currentMove = move;
  fighter.moveFrame = 0;
  fighter.moveInstance = match._moveSerial;
  fighter.hitBy = new Set();
  fighter.superHitsLanded = 0;
  fighter._confirmedInstance = null;
  fighter.dashTime = 0;

  if (fighter.onGround) fighter.vx = 0;

  if (move.kind === 'super') {
    fighter.meter = Math.max(0, fighter.meter - SUPER_COST);
    fighter.state = 'super';
    match.freeze = Math.max(
      match.freeze,
      move.cinematicFrames || 30,
    );

    emitEvent(match, 'super', {
      attacker: fighter === match.p1 ? 'p1' : 'p2',
      moveId: move.id,
      name: move.name,
      x: fighter.x,
      y: fighter.y - 90,
    });
  } else {
    fighter.state = move.kind === 'throw' ? 'throw' : 'attack';
  }

  fighter.stateFrame = 0;
}


/** End a move and return the fighter to idle (or air) state. */
export function finishMove(match, fighter) {
  const wasAir = !fighter.onGround;
  fighter.currentMove = null;
  fighter.moveFrame = 0;
  fighter.state = wasAir ? 'jump' : 'idle';
  fighter.stateFrame = 0;
  fighter.vx = 0;
}

/** Interrupt a fighter (hit, block, launch): clear its move. */
export function interruptFighter(fighter) {
  fighter.currentMove = null;
  fighter.moveFrame = 0;
  fighter.dashTime = 0;
  fighter.vx = 0;
}

/**
 * Is the defender blocking this strike? Holding away from the foe blocks
 * mid/high strikes; holding down blocks low strikes (and mids while
 * crouching). Airborne and attacking fighters cannot block.
 */
export function isBlocking(match, defender, attacker, move) {
  if (!defender.onGround) return false;

  if (
    LOCKED_STATES.has(defender.state) &&
    defender.state !== 'blockstun'
  ) {
    return false;
  }

  if (
    ['attack', 'throw', 'super', 'counter'].includes(defender.state)
  ) {
    return false;
  }

  const away = defender.facing === 1
    ? defender._holdLeft
    : defender._holdRight;

  const down = defender._holdDown;

  return Boolean(move.kind === 'low' ? down : away || down);
}


/**
 * True when this impact is a NON-final hit of a multi-hit super. Such
 * hits must not knock the defender down (see resolveHitEvent): a 'down'
 * defender refuses all later impacts, so the super would stop after 1 hit.
 */
function isMidSuperHit(move, opts) {
  if (move.kind !== 'super' || !move.hits || move.hits <= 1) return false;
  return (opts.hitIndex ?? 0) < move.hits - 1;
}

/**
 * Resolve one impact of an attacker's move on a defender. Handles counters
 * (reflect), blocks (chip), hits (damage, stun, knockdown, launch, juggle),
 * meter, pushback, hitstop and combo bookkeeping. Returns 'counter' |
 * 'block' | 'hit' | 'none'.
 */
export function resolveHitEvent(match, attacker, defender, move, opts = {}) {
  const aSlot = attacker === match.p1 ? 'p1' : 'p2';
  const dSlot = defender === match.p1 ? 'p1' : 'p2';
  const instanceKey = `${move.id}:${attacker.moveInstance}:${opts.hitIndex ?? 0}`;
  if (defender.hitBy.has(instanceKey)) return 'none';
  if (defender.state === 'ko' || defender.state === 'down') return 'none';
  // Juggle limit reached: the airborne foe cannot be hit again by this combo.
  if (defender.state === 'launched' && defender.juggleCount >= JUGGLE_LIMIT) {
    return 'none';
  }
  defender.hitBy.add(instanceKey);

  // Counter stance: a guard started within the last COUNTER_WINDOW ticks
  // reflects the strike back at 1.5x ("Tangkis Balik"). The defender must
  // be in a blocking posture (see isBlocking) — a mistimed guard just blocks.
  if (
    move.kind !== 'throw' &&
    move.kind !== 'super' &&
    (defender.guardTimer ?? 99) <= COUNTER_WINDOW &&
    isBlocking(match, defender, attacker, move)
  ) {
    const reflected = Math.max(1, Math.floor(move.damage * COUNTER_MULT));
    attacker.hp = Math.max(0, attacker.hp - reflected);
    clearCombo(match, attacker);
    interruptFighter(attacker);
    setFighterState(attacker, 'hit');
    attacker.stateFrame = 0;
    attacker._stun = HITSTUN.counter;
    match.totalDamage[dSlot] += reflected;
    match.hitstop = Math.max(match.hitstop, HITSTOP.counter);
    emitEvent(match, 'counter', {
      attacker: dSlot, defender: aSlot, moveId: move.id,
      damage: reflected, x: defender.x, y: defender.y - 90,
    });
    return 'counter';
  }

  // Block: chip damage, blockstun, small pushback, meter for both.
  // Throws and supers cannot be blocked.
  if (move.kind !== 'throw' && move.kind !== 'super' &&
      isBlocking(match, defender, attacker, move)) {
    const chip = Math.max(1, Math.floor(move.damage * CHIP_RATE));
    defender.hp = Math.max(1, defender.hp - chip);
    interruptFighter(defender);
    setFighterState(defender, 'blockstun');
    defender._stun = move.blockstun;
    defender.x += attacker.facing * move.pushback * 0.6;
    defender.x = clamp(defender.x, FLOOR_MARGIN, CANVAS_W - FLOOR_MARGIN);
    attacker.meter = clamp(attacker.meter + METER_GAIN.onBlock, 0, MAX_METER);
    defender.meter = clamp(defender.meter + METER_GAIN.onBlock, 0, MAX_METER);
    attacker.lastAdvantage = -(move.blockstun - (moveTotalFrames(move) - move.startup - move.active));
    // A block breaks the attacker's combo: the next landed hit starts a
    // fresh combo at full damage (J4 finding 1).
    clearCombo(match, attacker);
    emitEvent(match, 'block', {
      attacker: aSlot, defender: dSlot, moveId: move.id,
      damage: chip, x: defender.x, y: defender.y - 90,
    });
    return 'block';
  }

  // Clean hit.
  let damage;
  if (move.kind === 'super' && move.hitDamages) {
    damage = move.hitDamages[opts.hitIndex ?? 0] ?? move.hitDamages[0];
    attacker.superHitsLanded += 1;
  } else {
    damage = damageAtCombo(move, attacker.combo);
  }
  defender.hp = Math.max(0, defender.hp - damage);
  attacker.combo += 1;
  attacker.comboDamage += damage;
  attacker.comboMoves.push(move.id);
  match.maxCombo[aSlot] = Math.max(match.maxCombo[aSlot], attacker.combo);
  match.totalDamage[aSlot] += damage;
  attacker.meter = clamp(
    attacker.meter + move.meterGain + METER_GAIN.onHitDealt, 0, MAX_METER,
  );
  defender.meter = clamp(defender.meter + METER_GAIN.onHitTaken, 0, MAX_METER);
  const push = move.pushback * (defender.state === 'launched' ? 0.4 : 1);
  defender.x += attacker.facing * push;
  defender.x = clamp(defender.x, FLOOR_MARGIN, CANVAS_W - FLOOR_MARGIN);
  match.hitstop = Math.max(match.hitstop, move.hitstop);
  attacker.lastAdvantage = move.hitstun - (moveTotalFrames(move) - move.startup - move.active);

  if (move.kind === 'throw') {
    interruptFighter(defender);
    setFighterState(defender, 'down');
    defender._stun = DOWN_FRAMES;
    defender.y = GROUND_Y;
    // The throw places the victim on the floor; clear airborne physics.
    defender.onGround = true;
    defender.vy = 0;
    emitEvent(match, 'throw', {
      attacker: aSlot, defender: dSlot, moveId: move.id,
      damage, x: defender.x, y: defender.y - 90,
    });
    return 'hit';
  }
  if (move.launches && defender.onGround) {
    interruptFighter(defender);
    setFighterState(defender, 'launched');
    defender.vy = LAUNCH_VY;
    defender.onGround = false;
    // The grounded launcher does not consume an additional airborne hit.
    defender.juggleCount = 0;
    defender._stun = move.hitstun;
  } else if (defender.state === 'launched') {
    defender.juggleCount += 1;
    defender.vy = JUGGLE_VY;
    defender._stun = move.hitstun;
    setFighterState(defender, 'launched');
  } else if (move.knockdown && !isMidSuperHit(move, opts)) {
    // A multi-hit super knocks down only on its FINAL hit: an earlier
    // hit knocking the defender 'down' would make resolveHitEvent refuse
    // the remaining hits (defender.state === 'down' returns 'none'), so
    // the super would deal 1 hit instead of its advertised 3-5 (J4r3).
    interruptFighter(defender);
    setFighterState(defender, 'down');
    defender._stun = DOWN_FRAMES;
  } else {
    interruptFighter(defender);
    setFighterState(defender, 'hit');
    defender._stun = move.hitstun;
  }
  emitEvent(match, move.kind === 'super' ? 'super-hit' : 'hit', {
    attacker: aSlot, defender: dSlot, moveId: move.id,
    damage, combo: attacker.combo, x: defender.x, y: defender.y - 90,
  });
  return 'hit';
}

/** Spawn a projectile when a projectile move reaches its active frame. */
export function spawnProjectile(match, fighter) {
  const move = fighter.currentMove;
  if (!move || move.kind !== 'projectile') return;

  match._moveSerial += 1;

  match.projectiles.push({
    id: match._moveSerial,
    sourceInstance: fighter.moveInstance,
    x: fighter.x + fighter.facing * 62,
    y: fighter.y - 108,
    vx: fighter.facing * (move.projectileSpeed ?? 9),
    owner: fighter === match.p1 ? 'p1' : 'p2',
    moveId: move.id,
    damage: move.damage,
    move,
    alive: true,
  });

  emitEvent(match, 'projectile', {
    attacker: fighter === match.p1 ? 'p1' : 'p2',
    moveId: move.id,
    x: fighter.x + fighter.facing * 62,
    y: fighter.y - 108,
  });
}


/** Update projectiles: travel, clash with each other, hit the foe. */
export function updateProjectiles(match) {
  for (const proj of match.projectiles) {
    if (!proj.alive) continue;

    proj.x += proj.vx;

    if (proj.x < -40 || proj.x > CANVAS_W + 40) {
      proj.alive = false;
      continue;
    }

    const foe = proj.owner === 'p1' ? match.p2 : match.p1;
    const rect = {
      x: proj.x - 16,
      y: proj.y - 16,
      w: 32,
      h: 32,
    };

    if (rectanglesOverlap(rect, hurtboxFor(foe))) {
      proj.alive = false;

      const attacker = proj.owner === 'p1'
        ? match.p1
        : match.p2;

      // Projectile identity deduplicates impacts independently of
      // whichever move its owner is currently performing.
      const savedInstance = attacker.moveInstance;
      let result;

      try {
        attacker.moveInstance = proj.id;
        result = resolveHitEvent(
          match,
          attacker,
          foe,
          proj.move,
        );
      } finally {
        attacker.moveInstance = savedInstance;
      }

      // Confirm only this projectile's originating activation.
      // An old projectile must not confirm a later identical move.
      if (
        result === 'hit' &&
        attacker.currentMove === proj.move &&
        attacker.moveInstance === proj.sourceInstance
      ) {
        attacker._confirmedInstance = proj.sourceInstance;
      }
    }
  }

  // Opposing projectiles cancel each other out.
  const live = match.projectiles.filter((p) => p.alive);

  for (let i = 0; i < live.length; i += 1) {
    for (let j = i + 1; j < live.length; j += 1) {
      if (live[i].owner === live[j].owner) continue;

      if (
        Math.abs(live[i].x - live[j].x) < 28 &&
        Math.abs(live[i].y - live[j].y) < 28
      ) {
        live[i].alive = false;
        live[j].alive = false;

        emitEvent(match, 'clash', {
          x: (live[i].x + live[j].x) / 2,
          y: live[i].y,
        });
      }
    }
  }

  match.projectiles = match.projectiles.filter((p) => p.alive);
}


/** Push fighters apart when their bodies overlap on the ground. */
/** Separate grounded bodies while keeping the pair inside the stage. */
export function resolveBodyCollision(match) {
  const a = match.p1;
  const b = match.p2;
  if (!a.onGround || !b.onGround) return;
  const minGap = BODY_HALF_WIDTH * 2;
  const aIsLeft = a.x <= b.x;
  const left = aIsLeft ? a : b;
  const right = aIsLeft ? b : a;
  if (right.x - left.x >= minGap) return;
  const midpoint = (left.x + right.x) / 2;
  // Constrain the separated pair together. At a wall, the fighter with
  // available space receives all remaining separation.
  const leftX = clamp(
    midpoint - minGap / 2,
    FLOOR_MARGIN,
    CANVAS_W - FLOOR_MARGIN - minGap,
  );
  left.x = leftX;
  right.x = leftX + minGap;
}

/**
 * One fighter's decision + action for this tick.
 *
 * Reads held directions and pressed edges, updates movement, starts moves,
 * and advances the move clock. Melee contact collection belongs to
 * stepMatch, after BOTH fighters have completed this preparation phase.
 */
export function prepareFighterTick(match, fighter, foe, input) {
  const raw = input ?? {};
  const towardFoe = foe.x >= fighter.x ? 1 : -1;

  queueCombatCommand(fighter, raw);

  if (fighter.buffer) {
    if (fighter.buffer.frames <= 0) fighter.buffer = null;
    else fighter.buffer.frames -= 1;
  }

  fighter._holdLeft = raw.left === true;
  fighter._holdRight = raw.right === true;
  fighter._holdDown = raw.down === true;
  fighter._holdingAway =
    (fighter.facing === 1 && fighter._holdLeft) ||
    (fighter.facing === -1 && fighter._holdRight);

  try {
    fighter.stateFrame += 1;
    fighter.jumpBuffer = Math.max(0, (fighter.jumpBuffer ?? 0) - 1);

    if (fighter.counterFrames > 0) fighter.counterFrames -= 1;

    if (fighter.state === 'hit' || fighter.state === 'blockstun') {
      fighter._stun = (fighter._stun ?? 0) - 1;

      if (fighter._stun <= 0) {
        setFighterState(fighter, 'idle');
        clearCombo(match, fighter);
        clearCombo(match, foe);
      }

      return;
    }

    if (fighter.state === 'down') {
      fighter._stun = (fighter._stun ?? 0) - 1;

      if (fighter._stun <= 0) {
        setFighterState(fighter, 'idle');
        clearCombo(match, foe);
      }

      return;
    }

    if (fighter.state === 'launched') {
      fighter._stun = (fighter._stun ?? 0) - 1;
      return;
    }

    if (fighter.state === 'ko' || fighter.state === 'win') return;

    if (
      fighter.state === 'jump' &&
      !fighter.onGround &&
      fighter.vy < 0 &&
      raw.up !== true &&
      !fighter._jumpCut
    ) {
      fighter.vy *= 0.5;
      fighter._jumpCut = true;
    }

    const requested = fighter.buffer
      ? moveForCommand(fighter, fighter.buffer.input)
      : null;

    if (fighter.currentMove) {
      const activeMove = fighter.currentMove;
      const confirmed =
        fighter._confirmedInstance === fighter.moveInstance;

      // Confirmed launchers can jump-cancel into the authored air routes.
      if (
        confirmed &&
        activeMove.launches &&
        fighter.onGround &&
        (raw.up === true || raw.upPressed === true)
      ) {
        beginJump(match, fighter);
        return;
      }

      // input.js recognizes chords up to four polls apart. Upgrade the
      // initial normal before its first active frame instead of losing
      // the second button to the busy-move return.
      const chordUpgrade =
        requested &&
        fighter.onGround &&
        fighter.moveFrame < activeMove.startup &&
        fighter.moveFrame <= 4 &&
        (
          (
            requested.kind === 'super' &&
            activeMove.kind !== 'throw' &&
            ['light', 'heavy'].includes(activeMove.button)
          ) ||
          (
            requested.kind === 'throw' &&
            activeMove.kind !== 'super' &&
            activeMove.kind !== 'throw' &&
            ['light', 'special'].includes(activeMove.button)
          )
        );

      const confirmedCancel =
        requested &&
        confirmed &&
        activeMove.kind !== 'throw' &&
        activeMove.kind !== 'super' &&
        requested.kind !== 'throw' &&
        cancelTier(requested) > cancelTier(activeMove);

      if (chordUpgrade || confirmedCancel) {
        fighter.buffer = null;
        startMove(match, fighter, requested);
        return;
      }

      fighter.moveFrame += 1;
      const move = fighter.currentMove;

      if (move.kind === 'dash') {
        const active =
          fighter.moveFrame >= move.startup &&
          fighter.moveFrame < move.startup + move.active;

        fighter.vx = active ? fighter.facing * DASH_SPEED : 0;

        if (fighter.onGround && active) {
          fighter.x = clamp(
            fighter.x + fighter.vx,
            FLOOR_MARGIN,
            CANVAS_W - FLOOR_MARGIN,
          );
        }
      }

      if (
        move.kind === 'projectile' &&
        fighter.moveFrame === move.startup
      ) {
        spawnProjectile(match, fighter);
      }

      // Do not sample the foe's hurtbox here. The other fighter may not
      // have moved or selected its stance yet. stepMatch gathers contacts
      // from a common post-preparation snapshot.

      if (move.dive && !fighter.onGround) {
        fighter.vy = Math.min(fighter.vy + 0.4, 7);
      }

      if (fighter.moveFrame >= moveTotalFrames(move)) {
        finishMove(match, fighter);
      }

      return;
    }

    if (
      fighter.onGround &&
      (raw.up === true || raw.upPressed === true) &&
      fighter.jumpBuffer <= 0
    ) {
      beginJump(match, fighter);
      return;
    }

    if (
      fighter.onGround &&
      (raw.dashLeft === true || raw.dashRight === true)
    ) {
      fighter.dashDir = raw.dashLeft === true ? -1 : 1;
      fighter.dashTime = DASH_FRAMES;
      fighter.vx = fighter.dashDir * DASH_SPEED;
      setFighterState(fighter, 'walk');
      return;
    }

    if (fighter.dashTime > 0) {
      fighter.dashTime -= 1;
      fighter.vx = fighter.dashDir * DASH_SPEED;
      fighter.x = clamp(
        fighter.x + fighter.vx,
        FLOOR_MARGIN,
        CANVAS_W - FLOOR_MARGIN,
      );

      if (fighter.dashTime <= 0) fighter.vx = 0;
      return;
    }

    if (fighter.onGround && raw.down === true) {
      if (fighter.state !== 'crouch') {
        setFighterState(fighter, 'crouch');
      }

      fighter.blocking = true;
      fighter.vx = 0;

      if (requested && canAct(fighter)) {
        fighter.buffer = null;
        startMove(match, fighter, requested);
      }

      return;
    }

    fighter.blocking = fighter._holdingAway;
    const def = FIGHTERS[fighter.id];

    if (raw.left === true || raw.right === true) {
      const direction = raw.left === true ? -1 : 1;
      fighter.vx =
        direction * def.walkSpeed * (fighter.onGround ? 1 : 0.7);

      if (fighter.onGround) {
        fighter.x = clamp(
          fighter.x + fighter.vx,
          FLOOR_MARGIN,
          CANVAS_W - FLOOR_MARGIN,
        );

        if (fighter.state !== 'walk') {
          setFighterState(fighter, 'walk');
        }
      }
    } else {
      fighter.vx = 0;

      if (
        fighter.onGround &&
        fighter.state !== 'jump' &&
        fighter.state !== 'idle'
      ) {
        setFighterState(fighter, 'idle');
      }
    }

    if (fighter.onGround) fighter.facing = towardFoe;

    if (requested && canAct(fighter)) {
      fighter.buffer = null;
      startMove(match, fighter, requested);
    }
  } finally {
    // Use the same final facing that isBlocking reads during impacts.
    // Every preparation path, including early returns, updates once.
    fighter._holdingAway =
      (fighter.facing === 1 && fighter._holdLeft) ||
      (fighter.facing === -1 && fighter._holdRight);

    const blockingNow = fighter._holdingAway || fighter._holdDown;

    // Store elapsed frames since guard began: 0 on its starting tick.
    // An impact six ticks later therefore sees guardTimer === 6.
    if (!blockingNow) {
      fighter.guardTimer = 99;
    } else if (!fighter._wasBlocking) {
      fighter.guardTimer = 0;
    } else {
      fighter.guardTimer += 1;
    }
    fighter._wasBlocking = blockingNow;
  }
}


/** Apply gravity and velocity; handle landings (including launched falls). */
export function integrateFighter(match, fighter, timeScale = 1) {
  if (fighter.onGround) {
    if (fighter.state === 'jump') setFighterState(fighter, 'idle');
    return;
  }
  fighter.vy += GRAVITY * timeScale;
  fighter.y += fighter.vy * timeScale;
  fighter.x = clamp(
    fighter.x + fighter.vx * timeScale, FLOOR_MARGIN, CANVAS_W - FLOOR_MARGIN,
  );
  if (fighter.y >= GROUND_Y) {
    fighter.y = GROUND_Y;
    fighter.vy = 0;
    fighter.onGround = true;
    fighter._jumpCut = false;
    if (fighter.state === 'launched') {
      setFighterState(fighter, 'down');
      fighter._stun = DOWN_FRAMES;
    } else if (fighter.currentMove) {
      finishMove(match, fighter);
    } else if (fighter.state === 'jump') {
      setFighterState(fighter, 'idle');
    }
  }
}

/** Refresh the training-mode frame-data readout for both fighters. */
export function updateFrameData(match) {
  const readout = (fighter) => {
    if (!fighter.currentMove) return null;
    const move = fighter.currentMove;
    return {
      moveId: move.id,
      name: move.name,
      startup: move.startup,
      active: move.active,
      recovery: move.recovery,
      frame: fighter.moveFrame,
      total: moveTotalFrames(move),
      advantage: fighter.lastAdvantage,
    };
  };
  match.frameData = { p1: readout(match.p1), p2: readout(match.p2) };
}

/**
 * CPU opponent input. Difficulty 1-8 scales reaction speed, aggression,
 * block chance and super usage. Decisions refresh every few ticks; between
 * refreshes the plan is held, so the CPU never reacts frame-perfectly.
 */
export function aiInput(
  match,
  me,
  foe,
  difficulty = 4,
  rng = match.rng,
) {
  const d = clamp(Math.round(difficulty), 1, 8);
  match._aiClock -= 1;

  if (match._aiClock > 0 && match._aiPlan) {
    const held = {};

    for (const key of ['left', 'right', 'up', 'down']) {
      if (match._aiPlan[key]) held[key] = true;
    }

    return held;
  }

  match._aiClock = Math.max(4, 24 - d * 2);

  const dist = Math.abs(foe.x - me.x);
  const toward = foe.x > me.x ? 'right' : 'left';
  const away = toward === 'right' ? 'left' : 'right';
  const foeAttacking = foe.currentMove !== null;
  const roll = rng();
  const plan = {};

  if (
    foeAttacking &&
    dist < 260 &&
    rng() < 0.12 + d * 0.06
  ) {
    // Beginning a real guard is how this game performs counters.
    plan[away] = true;
    plan.down = rng() < 0.4;
  } else if (dist > 340) {
    plan[toward] = true;
    if (rng() < 0.1 + d * 0.03) plan.specialPressed = true;
    if (rng() < 0.08 * d) plan.up = true;
  } else if (dist > 130) {
    plan[toward] = true;

    if (rng() < 0.1 + d * 0.04) {
      plan.specialPressed = true;
      plan.down = true;
    }

    if (rng() < 0.06 * d) {
      plan[toward === 'left' ? 'dashLeft' : 'dashRight'] = true;
    }
  } else {
    if (roll < 0.42) plan.lightPressed = true;
    else if (roll < 0.66) plan.heavyPressed = true;
    else if (roll < 0.74 && dist < 70) plan.throwPressed = true;
    else if (roll < 0.82) plan.up = true;
    else plan[away] = true;
  }

  if (
    !plan[away] &&
    me.meter >= SUPER_COST &&
    dist < 240 &&
    rng() < 0.1 + d * 0.06
  ) {
    plan.superPressed = true;
  }

  match._aiPlan = plan;

  // Edges occur only on this decision tick.
  return { ...plan };
}


/** Training dummy behaviour for the given dummyState. */
export function trainingDummyInput(match, suppliedInput = {}) {
  const mode = match.dummyState ?? 'idle';
  if (mode === 'cpu') return aiInput(match, match.p2, match.p1, 2, match.rng);
  if (mode === 'block') {
    const away = match.p2.facing === 1 ? 'left' : 'right';
    return { [away]: true };
  }
  if (mode === 'jump') {
    return match.tick % 90 < 10 ? { up: true } : {};
  }
  return {};
}

/** Start sudden death with fresh combat state and preserved combo results. */
export function startSuddenDeath(match) {
  // The reset must clear live combat state, but progression still needs
  // any combo completed by the trade that caused this transition.
  const endedCombos = [];

  for (const slot of ['p1', 'p2']) {
    const fighter = match[slot];

    if (fighter.combo > 0) {
      endedCombos.push({
        attacker: slot,
        comboMoves: [...fighter.comboMoves],
        comboDamage: fighter.comboDamage,
      });
    }
  }

  match.suddenDeath = true;

  // Preserve wins, palettes and meter; reset fighters to 1 HP and clear
  // moves, stun, projectiles, hitstop and freeze.
  resetRound(match);

  for (const combo of endedCombos) {
    emitEvent(match, 'combo-end', combo);
  }

  emitEvent(match, 'sudden-death', { x: CANVAS_W / 2, y: 300 });
}

/** A round has been decided: enter the KO slow-motion phase. */
export function beginRoundFinish(match, winner, reason) {
  match.roundWinner = winner;
  match.phase = 'ko';
  match.phaseFrame = 0;
  if (winner === 'p1') {
    setFighterState(match.p2, 'ko');
    setFighterState(match.p1, 'win');
  } else if (winner === 'p2') {
    setFighterState(match.p1, 'ko');
    setFighterState(match.p2, 'win');
  } else {
    setFighterState(match.p1, 'ko');
    setFighterState(match.p2, 'ko');
  }
  emitEvent(match, 'ko', {
    winner, reason, x: CANVAS_W / 2, y: 260,
  });
}

/** Decide the match winner and enter the match-end phase. */
export function finishMatch(match) {
  const winner =
    match.p1.roundsWon > match.p2.roundsWon
      ? 'p1'
      : match.p2.roundsWon > match.p1.roundsWon
        ? 'p2'
        : 'draw';
  match.winner = winner;
  match.phase = 'matchEnd';
  match.phaseFrame = 0;
  if (winner === 'p1') setFighterState(match.p1, 'win');
  if (winner === 'p2') setFighterState(match.p2, 'win');
  emitEvent(match, 'matchEnd', { winner });
}

/**
 * Advance exactly one 60 Hz tick and return the same match object.
 *
 * Phases: intro -> fight -> ko (slow-mo) -> roundEnd -> intro (next round)
 * or matchEnd. During hitstop / super freeze, combat frames pause but the
 * phase clock still runs. Training reset (input1.reset rising edge)
 * restarts the round. In arcade mode input2 is null and the CPU drives p2;
 * in training mode the dummy drives p2; in versus mode both inputs are
 * supplied by the players.
 */
export function stepMatch(match, input1 = {}, input2 = null) {
  const raw1 = input1 ?? {};

  match.tick += 1;
  match.events = [];
  match.pendingImpacts = [];

  const resetPressed = raw1.reset === true && !match._prevReset1;
  match._prevReset1 = raw1.reset === true;

  if (resetPressed && match.mode === 'training') {
    resetRound(match);
    return match;
  }

  if (match.phase === 'matchEnd') {
    match.phaseFrame += 1;

    if (
      raw1.continuePressed === true &&
      match.mode === 'arcade' &&
      match.fightIndex < LADDER.length - 1 &&
      match.winner === 'p1'
    ) {
      match.fightIndex += 1;
      const next = LADDER[match.fightIndex];

      match.p2 = createFighterState(next.fighter, 810, -1);
      match.p2.palette = PALETTES_INDEX(next.palette);
      match.difficulty = next.difficulty;
      match.round = 1;
      match.p1.roundsWon = 0;
      match.suddenDeath = false;
      match.maxCombo = { p1: 0, p2: 0 };
      match.totalDamage = { p1: 0, p2: 0 };
      resetRound(match);
    }

    if (raw1.retryPressed === true) resetMatch(match);
    return match;
  }

  if (match.phase === 'intro') {
    match.phaseFrame += 1;

    const length = match.suddenDeath
      ? SUDDEN_DEATH_INTRO_FRAMES
      : INTRO_FRAMES;

    if (match.phaseFrame === 1) {
      emitEvent(match, 'round', {
        round: match.round,
        suddenDeath: match.suddenDeath,
        x: CANVAS_W / 2,
        y: 260,
      });
    }

    if (match.phaseFrame >= length) {
      match.phase = 'fight';
      match.phaseFrame = 0;
      emitEvent(match, 'fight', {
        x: CANVAS_W / 2,
        y: 260,
      });
    }

    return match;
  }

  if (match.phase === 'ko') {
    match.phaseFrame += 1;
    integrateFighter(match, match.p1, 0.25);
    integrateFighter(match, match.p2, 0.25);

    if (match.phaseFrame >= KO_FRAMES) {
      match.phase = 'roundEnd';
      match.phaseFrame = 0;

      if (match.roundWinner === 'p1') match.p1.roundsWon += 1;
      if (match.roundWinner === 'p2') match.p2.roundsWon += 1;

      emitEvent(match, 'roundEnd', {
        winner: match.roundWinner,
      });
    }

    return match;
  }

  if (match.phase === 'roundEnd') {
    match.phaseFrame += 1;

    if (match.phaseFrame >= ROUND_END_FRAMES) {
      if (
        match.p1.roundsWon >= ROUND_WINS_TO_WIN ||
        match.p2.roundsWon >= ROUND_WINS_TO_WIN
      ) {
        finishMatch(match);
      } else {
        match.round += 1;
        match.suddenDeath = false;
        resetRound(match);
      }
    }

    return match;
  }

  match.phaseFrame += 1;

  // Capture human commands before returning for impact/cinematic freezes.
  queueCombatCommand(match.p1, raw1);
  if (input2 != null) queueCombatCommand(match.p2, input2);

  if (match.hitstop > 0) {
    match.hitstop -= 1;
    updateFrameData(match);
    return match;
  }

  if (match.freeze > 0) {
    match.freeze -= 1;
    updateFrameData(match);
    return match;
  }

  match.timer -= 1;

  if (match.timer <= 0) {
    if (match.p1.hp === match.p2.hp) {
      if (!match.suddenDeath) startSuddenDeath(match);
      else beginRoundFinish(match, 'draw', 'timeout');
    } else {
      beginRoundFinish(
        match,
        match.p1.hp > match.p2.hp ? 'p1' : 'p2',
        'timeout',
      );
    }

    return match;
  }

  let in2 = input2;

  if (in2 == null) {
    if (match.mode === 'arcade') {
      in2 = aiInput(
        match,
        match.p2,
        match.p1,
        match.difficulty,
        match.rng,
      );
    } else if (match.mode === 'training') {
      in2 = trainingDummyInput(match, raw1);
    } else {
      in2 = {};
    }
  }

  prepareFighterTick(match, match.p1, match.p2, raw1);
  prepareFighterTick(match, match.p2, match.p1, in2);

  // Collect BOTH sides from the same post-preparation snapshot.
  // Do not resolve inside this loop: the first impact may interrupt the
  // other fighter, but an already-eligible simultaneous trade must remain.
  for (const [attacker, defender] of [
    [match.p1, match.p2],
    [match.p2, match.p1],
  ]) {
    const move = attacker.currentMove;
    const hb = hitboxFor(attacker);

    if (!move || !hb) continue;

    let hitIndex = 0;

    if (move.kind === 'super' && move.hitFrames) {
      const relativeFrame = attacker.moveFrame - move.startup;
      hitIndex = move.hitFrames.indexOf(relativeFrame);
      if (hitIndex < 0) continue;
    }

    if (!rectanglesOverlap(hb, hurtboxFor(defender))) continue;

    match.pendingImpacts.push({
      attacker,
      defender,
      move,
      hitIndex,
    });
  }

  for (const impact of match.pendingImpacts) {
    const result = resolveHitEvent(
      match,
      impact.attacker,
      impact.defender,
      impact.move,
      { hitIndex: impact.hitIndex },
    );

    if (
      result === 'hit' &&
      impact.attacker.currentMove === impact.move
    ) {
      impact.attacker._confirmedInstance =
        impact.attacker.moveInstance;
    }
  }

  match.pendingImpacts = [];

  updateProjectiles(match);
  integrateFighter(match, match.p1, 1);
  integrateFighter(match, match.p2, 1);
  resolveBodyCollision(match);
  updateFrameData(match);

  if (match.p1.hp <= 0 || match.p2.hp <= 0) {
    if (match.p1.hp <= 0 && match.p2.hp <= 0) {
      if (!match.suddenDeath) startSuddenDeath(match);
      else beginRoundFinish(match, 'draw', 'double-ko');
    } else {
      beginRoundFinish(
        match,
        match.p1.hp <= 0 ? 'p2' : 'p1',
        'ko',
      );
    }
  }

  return match;
}


/** Palette name -> index helper (used when advancing the arcade ladder). */
function PALETTES_INDEX(name) {
  return ['default', 'batikEmas', 'lautMalam', 'apiPelita'].indexOf(name);
}

/** JSON-safe snapshot of the match (no functions, no RNG state). */
export function serializeState(match) {
  const snapFighter = (f) => ({
    id: f.id,
    x: Math.round(f.x * 100) / 100,
    y: Math.round(f.y * 100) / 100,
    facing: f.facing,
    hp: f.hp,
    meter: f.meter,
    state: f.state,
    stateFrame: f.stateFrame,
    currentMove: f.currentMove ? f.currentMove.id : null,
    moveFrame: f.moveFrame,
    roundsWon: f.roundsWon,
    combo: f.combo,
    comboDamage: f.comboDamage,
    onGround: f.onGround,
    palette: f.palette,
  });
  return {
    tick: match.tick,
    round: match.round,
    timer: match.timer,
    phase: match.phase,
    phaseFrame: match.phaseFrame,
    winner: match.winner,
    roundWinner: match.roundWinner,
    suddenDeath: match.suddenDeath,
    mode: match.mode,
    fightIndex: match.fightIndex,
    p1: snapFighter(match.p1),
    p2: snapFighter(match.p2),
    projectiles: match.projectiles.map((p) => ({
      x: Math.round(p.x),
      y: Math.round(p.y),
      owner: p.owner,
      moveId: p.moveId,
    })),
  };
}

/**
 * Step a match N ticks with scripted inputs. inputsA/inputsB are arrays of
 * input objects (a missing index means "no input"). Returns the match.
 */
export function runSim(match, inputsA, inputsB, ticks) {
  const count = Number.isFinite(ticks) ? Math.max(0, Math.floor(ticks)) : 0;
  for (let index = 0; index < count; index += 1) {
    stepMatch(match, inputsA?.[index] ?? {}, inputsB?.[index] ?? {});
  }
  return match;
}
