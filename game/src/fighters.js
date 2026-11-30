// SENJA DUEL — fighters, palettes, arcade ladder, combo trials, ranks.
//
// Two fighters share the same twelve-move structure (see config.js) with
// different names, numbers and flavour: RAKA is slower and harder-hitting,
// KIRANA is faster with quicker startups. Every number here is real data
// the engine reads — nothing is decoration.

import { MOVE_DEFS, PALETTE_UNLOCKS, SUPER_FREEZE_FRAMES } from './config.js';

/** Merge fighter-specific names and numbers into the twelve shared moves. */
export function buildFighterMoves(overrides) {
  return Object.freeze(
    Object.fromEntries(
      Object.entries(MOVE_DEFS).map(([id, template]) => {
        const move = { ...template, ...overrides[id], id };
        if (move.hitFrames) {
          move.hitFrames = Object.freeze([...move.hitFrames]);
        }
        if (move.hitDamages) {
          move.hitDamages = Object.freeze([...move.hitDamages]);
        }
        return [id, Object.freeze(move)];
      }),
    ),
  );
}

/** The two playable fighters. IDs are lowercase and stable in save data. */
export const FIGHTERS = Object.freeze({
  raka: Object.freeze({
    id: 'raka',
    name: 'RAKA',
    title: 'Si Harimau Senja',
    style: 'Pencak silat',
    color: '#e8491d',
    walkSpeed: 4.2,
    jumpV: -13.5,
    moves: buildFighterMoves({
      lightStand: { name: 'Sikut Kilat', damage: 40 },
      lightCrouch: { name: 'Sapuan Daun', damage: 80 },
      lightAir: { name: 'Tendangan Layang', damage: 55 },
      heavyStand: { name: 'Pukulan Senja', damage: 70 },
      heavyCrouch: { name: 'Tendangan Langit', damage: 90 },
      heavyAir: { name: 'Hantaman Langit', damage: 85 },
      specialStand: {
        name: 'Api Senja',
        damage: 70,
        projectileSpeed: 9,
      },
      specialCrouch: { name: 'Serbuan Harimau', damage: 60, range: 170 },
      specialAir: { name: 'Terjun Harimau', damage: 80 },
      throw: { name: 'Bantingan Harimau', damage: 110 },
      super: {
        name: 'AMUK SENJA',
        damage: 260,
        hits: 3,
        hitFrames: [0, 10, 20],
        hitDamages: [87, 87, 86],
        cinematicFrames: SUPER_FREEZE_FRAMES,
      },
      counter: { name: 'Tangkis Balik', reflectMultiplier: 1.5 },
    }),
  }),
  kirana: Object.freeze({
    id: 'kirana',
    name: 'KIRANA',
    title: 'Penari Kipas Senja',
    style: 'Fan dance',
    color: '#1fb6c9',
    walkSpeed: 4.6,
    jumpV: -13,
    moves: buildFighterMoves({
      lightStand: { name: 'Kipas Kilat', damage: 35, startup: 5, recovery: 10, range: 86 },
      lightCrouch: { name: 'Pusaran Daun', damage: 75, startup: 8, recovery: 16, range: 114 },
      lightAir: { name: 'Sayap Merpati', damage: 50, startup: 5, recovery: 9, range: 96 },
      heavyStand: { name: 'Tebasan Sutra', damage: 65, startup: 10, recovery: 18, range: 121 },
      heavyCrouch: { name: 'Angkat Teratai', damage: 85, startup: 11, recovery: 20, range: 111 },
      heavyAir: { name: 'Hujan Kelopak', damage: 80, startup: 8, recovery: 16, range: 114 },
      specialStand: {
        name: 'Gelombang Kipas',
        damage: 65,
        startup: 13,
        recovery: 21,
        projectileSpeed: 10,
      },
      specialCrouch: { name: 'Terbang Merpati', damage: 55, startup: 8, recovery: 17, range: 180 },
      specialAir: { name: 'Terjun Kelopak', damage: 75, startup: 7, recovery: 18, range: 98 },
      throw: { name: 'Putaran Sutra', damage: 100, startup: 4, recovery: 22 },
      super: {
        name: 'BADAI KELOPAK',
        damage: 240,
        startup: 7,
        active: 24,
        recovery: 26,
        range: 230,
        hits: 5,
        hitFrames: [0, 5, 10, 15, 20],
        hitDamages: [48, 48, 48, 48, 48],
        cinematicFrames: SUPER_FREEZE_FRAMES,
      },
      counter: { name: 'Tangkis Balik', reflectMultiplier: 1.5 },
    }),
  }),
});

/** Build one palette with its unlock thresholds. */
export function makePalette(id, name, body, trim) {
  return Object.freeze({
    id,
    name,
    body,
    trim,
    unlockWins: PALETTE_UNLOCKS[id].wins,
    unlockMedals: PALETTE_UNLOCKS[id].medals,
  });
}

/** Four palettes per fighter, default available from the start. */
export const PALETTES = Object.freeze({
  raka: Object.freeze([
    makePalette('default', 'Default', '#e8491d', '#ffc36a'),
    makePalette('batikEmas', 'Batik Emas', '#6a3021', '#f5c451'),
    makePalette('lautMalam', 'Laut Malam', '#173d68', '#69c9e7'),
    makePalette('apiPelita', 'Api Pelita', '#aa2649', '#ffe2a2'),
  ]),
  kirana: Object.freeze([
    makePalette('default', 'Default', '#1fb6c9', '#b7f4ef'),
    makePalette('batikEmas', 'Batik Emas', '#216a62', '#f5c451'),
    makePalette('lautMalam', 'Laut Malam', '#242c65', '#8acbed'),
    makePalette('apiPelita', 'Api Pelita', '#b04f26', '#ffe2a2'),
  ]),
});

/** Eight ordered arcade encounters; difficulty rises from 1 to 8. */
export const LADDER = Object.freeze([
  Object.freeze({ name: 'Pelataran Pagi', fighter: 'kirana', palette: 'default', difficulty: 1, intro: 'Ikuti irama langkahku.' }),
  Object.freeze({ name: 'Gerbang Merah', fighter: 'raka', palette: 'default', difficulty: 2, intro: 'Satu langkah berani membuka jalan.' }),
  Object.freeze({ name: 'Pasar Kipas', fighter: 'kirana', palette: 'batikEmas', difficulty: 3, intro: 'Bisakah kau membaca putaran ini?' }),
  Object.freeze({ name: 'Balai Batik', fighter: 'raka', palette: 'batikEmas', difficulty: 4, intro: 'Jaga pijakanmu, jaga hatimu.' }),
  Object.freeze({ name: 'Dermaga Malam', fighter: 'kirana', palette: 'lautMalam', difficulty: 5, intro: 'Gelombang selalu menemukan celah.' }),
  Object.freeze({ name: 'Jembatan Bulan', fighter: 'raka', palette: 'lautMalam', difficulty: 6, intro: 'Harimau menunggu satu kesalahan.' }),
  Object.freeze({ name: 'Taman Pelita', fighter: 'kirana', palette: 'apiPelita', difficulty: 7, intro: 'Tarian terakhir belum dimulai.' }),
  Object.freeze({ name: 'Puncak Senja', fighter: 'raka', palette: 'apiPelita', difficulty: 8, intro: 'Buktikan nyalimu di ujung senja!' }),
]);

/** Build one immutable combo-trial definition. */
export function makeTrial(id, name, fighter, sequence, targetDamage, rewardMedal) {
  return Object.freeze({
    id,
    name,
    fighter,
    sequence: Object.freeze([...sequence]),
    targetDamage,
    rewardMedal,
  });
}

/**
 * Twelve trials: six per fighter. A trial passes when its move sequence
 * lands as one combo dealing at least the target damage. Multi-hit supers
 * count once per activation. Launcher trials chain into an air attack.
 */
export const TRIALS = Object.freeze([
  makeTrial('raka-01', 'Sikut Pertama', 'raka', ['lightStand'], 40, 'Cakar Perunggu'),
  makeTrial('raka-02', 'Dua Langkah Harimau', 'raka', ['lightStand', 'heavyStand'], 110, 'Cakar Perak'),
  makeTrial('raka-03', 'Jejak Api', 'raka', ['lightStand', 'heavyStand', 'specialStand'], 180, 'Cakar Emas'),
  makeTrial('raka-04', 'Menerkam Langit', 'raka', ['heavyCrouch', 'lightAir'], 145, 'Harimau Awan'),
  makeTrial('raka-05', 'Amuk Tiga Hantaman', 'raka', ['super'], 260, 'Mata Senja'),
  makeTrial('raka-06', 'Mahkota Harimau', 'raka', ['lightStand', 'heavyStand', 'super'], 340, 'Raja Senja'),
  makeTrial('kirana-01', 'Kipas Pertama', 'kirana', ['lightStand'], 35, 'Kelopak Perunggu'),
  makeTrial('kirana-02', 'Dua Putaran', 'kirana', ['lightStand', 'heavyStand'], 100, 'Kelopak Perak'),
  makeTrial('kirana-03', 'Gelombang Sutra', 'kirana', ['lightStand', 'heavyStand', 'specialStand'], 165, 'Kelopak Emas'),
  makeTrial('kirana-04', 'Merpati Teratai', 'kirana', ['heavyCrouch', 'lightAir'], 135, 'Sayap Fajar'),
  makeTrial('kirana-05', 'Lima Kelopak Badai', 'kirana', ['super'], 225, 'Pusat Badai'),
  makeTrial('kirana-06', 'Mahkota Penari', 'kirana', ['lightStand', 'heavyStand', 'super'], 290, 'Ratu Senja'),
]);

/**
 * Arcade ranks, best to worst: eight clears within twelve minutes earn S.
 */
export const RANKS = Object.freeze([
  Object.freeze({ id: 'S', minWins: 8, maxSeconds: 720 }),
  Object.freeze({ id: 'A', minWins: 6, maxSeconds: 960 }),
  Object.freeze({ id: 'B', minWins: 4, maxSeconds: 1440 }),
  Object.freeze({ id: 'C', minWins: 0, maxSeconds: Infinity }),
]);

/** Move names indexed by fighter ID, then by move ID. */
export const MOVE_NAMES = Object.freeze(
  Object.fromEntries(
    Object.entries(FIGHTERS).map(([fighterId, fighter]) => [
      fighterId,
      Object.freeze(
        Object.fromEntries(
          Object.entries(fighter.moves).map(([moveId, move]) => [moveId, move.name]),
        ),
      ),
    ]),
  ),
);

/** Resolve a localized move name; reject unknown IDs explicitly. */
export function moveName(fighterId, moveId) {
  const name = MOVE_NAMES[String(fighterId).toLowerCase()]?.[moveId];
  if (name === undefined) {
    throw new RangeError(`Unknown fighter/move: ${fighterId}/${moveId}`);
  }
  return name;
}
