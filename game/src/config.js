// SENJA DUEL — configuration and frame data.
//
// Fixed simulation: 1280 x 720 canvas, ground at y = 600, 60 ticks/second.
// A move's frames are startup (no hitbox yet) + active (hitbox live) +
// recovery (vulnerable, cannot act). Damage, ranges and stun values below
// are the single source of truth: fighters.js only overrides names and
// per-fighter numbers on top of these templates.

/** Logical canvas width. */
export const CANVAS_W = 1280;
/** Logical canvas height. */
export const CANVAS_H = 720;
/** Floor position in logical pixels (fighters' feet rest here). */
export const GROUND_Y = 600;
/** Fixed simulation frequency. */
export const TICK_HZ = 60;
/** Normal round duration in seconds, excluding freezes. */
export const ROUND_TIME = 60;
/** Starting and maximum fighter health. */
export const MAX_HP = 1000;
/** Maximum stored meter. */
export const MAX_METER = 300;
/** Meter consumed when a super begins. */
export const SUPER_COST = 200;
/** Default walking speed; fighter definitions override this. */
export const WALK_SPEED = 4.2;
/** Default upward jump velocity; fighter definitions override this. */
export const JUMP_V = -13.5;
/** Downward acceleration per simulation tick. */
export const GRAVITY = 0.65;
/** Horizontal speed during a dash. */
export const DASH_SPEED = 11.5;
/** Duration of a movement dash, in ticks. */
export const DASH_FRAMES = 12;
/** Maximum gap between directional presses for a double-tap dash. */
export const DOUBLE_TAP_FRAMES = 12;
/** Fraction of strike damage inflicted through a successful block. */
export const CHIP_RATE = 0.1;
/** Damage multiplier for counter hits and reflected attacks. */
export const COUNTER_MULT = 1.5;
/** Ticks after beginning a guard in which a counter can trigger. */
export const COUNTER_WINDOW = 6;
/** Extra airborne hits allowed after a grounded launcher. */
export const JUGGLE_LIMIT = 3;
/** Damage multiplier applied once per combo hit beyond the third. */
export const COMBO_SCALE = 0.9;
/** Combo-scaling floor: a hit never deals less than 25% of its base. */
export const COMBO_SCALE_FLOOR = 0.25;
/** Round victories needed to win a match. */
export const ROUND_WINS_TO_WIN = 2;
/** Number of arcade opponents. */
export const LADDER_FIGHTS = 8;
/** Number of combo trials in the dojo. */
export const TRIALS_COUNT = 12;
/** Sudden-death duration in seconds (both fighters start at 1 HP). */
export const TIMER_SUDDEN_DEATH = 15;
/** Normal round introduction duration, in ticks. */
export const INTRO_FRAMES = 90;
/** Sudden-death introduction duration, in ticks. */
export const SUDDEN_DEATH_INTRO_FRAMES = 45;
/** Duration of the KO slow-motion phase, in real ticks. */
export const KO_FRAMES = 90;
/** Duration of the result pose before advancing rounds. */
export const ROUND_END_FRAMES = 90;
/** Freeze at the start of a super, in ticks. */
export const SUPER_FREEZE_FRAMES = 30;
/** Ticks for which an attack press stays buffered. */
export const INPUT_BUFFER_FRAMES = 8;

/** Impact freeze lengths, by move strength. */
export const HITSTOP = Object.freeze({
  light: 6,
  heavy: 9,
  special: 8,
  throw: 10,
  super: 10,
  counter: 10,
});

/** Blockstun durations. Throws and counters cannot be blocked. */
export const BLOCKSTUN = Object.freeze({
  light: 10,
  heavy: 16,
  special: 17,
  throw: 0,
  super: 22,
  counter: 0,
});

/** Hitstun durations. */
export const HITSTUN = Object.freeze({
  light: 15,
  heavy: 23,
  special: 24,
  throw: 30,
  super: 25,
  counter: 30,
});

/** Meter awards. A move's meterGain is an extra award on landing a hit. */
export const METER_GAIN = Object.freeze({
  onHitDealt: 10,
  onHitTaken: 6,
  onBlock: 4,
  onWhiff: 1,
});

/** Palette unlock thresholds (ladder wins OR trial medals). */
export const PALETTE_UNLOCKS = Object.freeze({
  default: Object.freeze({ wins: 0, medals: 0 }),
  batikEmas: Object.freeze({ wins: 2, medals: 3 }),
  lautMalam: Object.freeze({ wins: 4, medals: 6 }),
  apiPelita: Object.freeze({ wins: 8, medals: 12 }),
});

/**
 * Build one complete move definition from the shared defaults.
 * Fields: id, name, kind, button, stance, startup, active, recovery,
 * damage, range, pushback, hitstun, blockstun, meterGain, knockdown,
 * launches, projectileSpeed, hitstop, dive, hits, hitFrames, hitDamages,
 * cinematicFrames, reflectMultiplier.
 */
export function makeMoveTemplate(id, overrides = {}) {
  const definition = {
    id,
    name: '',
    kind: 'strike',
    button: 'light',
    stance: 'stand',
    startup: 6,
    active: 3,
    recovery: 11,
    damage: 40,
    range: 82,
    pushback: 14,
    hitstun: HITSTUN.light,
    blockstun: BLOCKSTUN.light,
    meterGain: 6,
    knockdown: false,
    launches: false,
    projectileSpeed: null,
    hitstop: HITSTOP.light,
    dive: false,
    hits: 1,
    hitFrames: null,
    hitDamages: null,
    cinematicFrames: 0,
    reflectMultiplier: null,
    ...overrides,
  };
  if (definition.hitFrames) {
    definition.hitFrames = Object.freeze([...definition.hitFrames]);
  }
  if (definition.hitDamages) {
    definition.hitDamages = Object.freeze([...definition.hitDamages]);
  }
  return Object.freeze(definition);
}

/**
 * The twelve canonical move IDs shared by both fighters. Startup occupies
 * [0, startup); active occupies [startup, startup + active).
 */
export const MOVE_DEFS = Object.freeze({
  lightStand: makeMoveTemplate('lightStand'),
  lightCrouch: makeMoveTemplate('lightCrouch', {
    kind: 'low',
    stance: 'crouch',
    startup: 9,
    active: 4,
    recovery: 17,
    damage: 80,
    range: 110,
    pushback: 20,
    hitstun: 23,
    blockstun: 13,
    meterGain: 8,
    knockdown: true,
  }),
  lightAir: makeMoveTemplate('lightAir', {
    kind: 'air',
    stance: 'air',
    startup: 6,
    active: 5,
    recovery: 10,
    damage: 55,
    range: 92,
    pushback: 14,
    hitstun: 18,
    blockstun: 12,
    meterGain: 7,
  }),
  heavyStand: makeMoveTemplate('heavyStand', {
    button: 'heavy',
    startup: 12,
    active: 4,
    recovery: 20,
    damage: 70,
    range: 115,
    pushback: 22,
    hitstun: HITSTUN.heavy,
    blockstun: BLOCKSTUN.heavy,
    meterGain: 10,
    hitstop: HITSTOP.heavy,
  }),
  heavyCrouch: makeMoveTemplate('heavyCrouch', {
    kind: 'launcher',
    button: 'heavy',
    stance: 'crouch',
    startup: 13,
    active: 5,
    recovery: 22,
    damage: 90,
    range: 105,
    pushback: 14,
    hitstun: 28,
    blockstun: 17,
    meterGain: 11,
    launches: true,
    hitstop: HITSTOP.heavy,
  }),
  heavyAir: makeMoveTemplate('heavyAir', {
    kind: 'air',
    button: 'heavy',
    stance: 'air',
    startup: 10,
    active: 5,
    recovery: 18,
    damage: 85,
    range: 108,
    pushback: 22,
    hitstun: 24,
    blockstun: 17,
    meterGain: 10,
    hitstop: HITSTOP.heavy,
  }),
  specialStand: makeMoveTemplate('specialStand', {
    kind: 'projectile',
    button: 'special',
    startup: 15,
    active: 1,
    recovery: 23,
    damage: 70,
    range: 850,
    pushback: 20,
    hitstun: HITSTUN.special,
    blockstun: BLOCKSTUN.special,
    meterGain: 12,
    projectileSpeed: 9,
    hitstop: HITSTOP.special,
  }),
  specialCrouch: makeMoveTemplate('specialCrouch', {
    kind: 'dash',
    button: 'special',
    stance: 'crouch',
    startup: 10,
    active: 8,
    recovery: 19,
    damage: 60,
    range: 170,
    pushback: 28,
    hitstun: 23,
    blockstun: 16,
    meterGain: 12,
    hitstop: HITSTOP.special,
  }),
  specialAir: makeMoveTemplate('specialAir', {
    kind: 'air',
    button: 'special',
    stance: 'air',
    startup: 9,
    active: 8,
    recovery: 20,
    damage: 80,
    range: 92,
    pushback: 24,
    hitstun: 25,
    blockstun: 18,
    meterGain: 12,
    dive: true,
    hitstop: HITSTOP.special,
  }),
  throw: makeMoveTemplate('throw', {
    kind: 'throw',
    button: 'heavy',
    startup: 5,
    active: 2,
    recovery: 24,
    damage: 110,
    range: 58,
    pushback: 32,
    hitstun: HITSTUN.throw,
    blockstun: BLOCKSTUN.throw,
    meterGain: 12,
    knockdown: true,
    hitstop: HITSTOP.throw,
  }),
  super: makeMoveTemplate('super', {
    kind: 'super',
    button: 'special',
    startup: 9,
    active: 25,
    recovery: 30,
    damage: 260,
    range: 220,
    pushback: 12,
    hitstun: HITSTUN.super,
    blockstun: BLOCKSTUN.super,
    meterGain: 0,
    knockdown: true, // supers: only the FINAL hit knocks down (engine isMidSuperHit)
    hitstop: HITSTOP.super,
    hits: 3,
    hitFrames: [0, 10, 20],
    hitDamages: [87, 87, 86],
    cinematicFrames: SUPER_FREEZE_FRAMES,
  }),
  counter: makeMoveTemplate('counter', {
    kind: 'counter',
    button: 'special',
    startup: 0,
    active: COUNTER_WINDOW,
    recovery: 18,
    damage: 0,
    range: 0,
    pushback: 26,
    hitstun: HITSTUN.counter,
    blockstun: BLOCKSTUN.counter,
    meterGain: 8,
    hitstop: HITSTOP.counter,
    reflectMultiplier: COUNTER_MULT,
  }),
});

/** Total frames of a move: startup + active + recovery. */
export function moveTotalFrames(move) {
  return move.startup + move.active + move.recovery;
}

/**
 * Damage for the next hit, given hits already landed in the combo.
 * Hits 1-3 deal full damage; hits 4+ scale by 0.9 each.
 */
export function damageAtCombo(move, comboHits = 0) {
  if (move.damage <= 0) return 0;
  const previousHits = Math.max(0, Math.floor(comboHits));
  // Geometric decay after the first two full-damage hits, floored at 25%
  // so a long combo can still finish a round (without the floor, a
  // 40-hit mash combo deals 1 dmg per hit and the round times out).
  const multiplier = Math.max(
    COMBO_SCALE_FLOOR,
    COMBO_SCALE ** Math.max(0, previousHits - 2),
  );
  return Math.max(1, Math.floor(move.damage * multiplier + 1e-9));
}
