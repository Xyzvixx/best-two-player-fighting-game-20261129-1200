// SENJA DUEL — progression save (localStorage, in-memory fallback).
//
// Tracks arcade wins, medals, passed trials, unlocked palettes, best combo
// and best score. Never throws: if localStorage is unavailable (private
// mode, file:// restrictions), the save lives in memory for the session.

/** localStorage key for the save file. */
export function saveKey() {
  return 'senja-duel-save-v1';
}

/** Fresh default save. */
export function defaultSave() {
  return {
    ladderWins: 0,
    ladderBest: 0,
    medals: [],
    trialsPassed: [],
    palettesUnlocked: { raka: [0], kirana: [0] },
    totalMatches: 0,
    totalWins: 0,
    bestCombo: 0,
    bestScore: 0,
  };
}

/** In-memory fallback when localStorage is unavailable. */
let memorySave = null;

let storageUnavailable = false;

function normalizeSave(value) {
  const next = defaultSave();

  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value)
  ) {
    return next;
  }

  for (const key of [
    'ladderWins',
    'ladderBest',
    'totalMatches',
    'totalWins',
    'bestCombo',
    'bestScore',
  ]) {
    if (typeof value[key] === 'number' && Number.isFinite(value[key])) {
      next[key] = Math.max(
        0,
        Math.min(Number.MAX_SAFE_INTEGER, Math.floor(value[key])),
      );
    }
  }

  next.ladderWins = Math.min(8, next.ladderWins);
  next.ladderBest = Math.min(8, next.ladderBest);

  if (Array.isArray(value.medals)) {
    next.medals = [...new Set(
      value.medals.filter((medal) => typeof medal === 'string'),
    )];
  }

  if (Array.isArray(value.trialsPassed)) {
    next.trialsPassed = [...new Set(
      value.trialsPassed.filter(
        (id) =>
          typeof id === 'string' &&
          /^(raka|kirana)-0[1-6]$/.test(id),
      ),
    )];
  }

  for (const fighterId of ['raka', 'kirana']) {
    const stored = value.palettesUnlocked?.[fighterId];

    if (Array.isArray(stored)) {
      next.palettesUnlocked[fighterId] = [...new Set([
        0,
        ...stored.filter(
          (index) =>
            Number.isInteger(index) &&
            index >= 0 &&
            index <= 3,
        ),
      ])].sort((a, b) => a - b);
    }
  }

  return refreshPaletteUnlocks(next);
}

/** Load the save (defaults when nothing is stored yet). */
export function loadSave() {
  if (storageUnavailable) {
    return normalizeSave(memorySave);
  }

  let raw;

  try {
    raw = window.localStorage.getItem(saveKey());
  } catch {
    storageUnavailable = true;
    return normalizeSave(memorySave);
  }

  let value = null;

  try {
    value = raw ? JSON.parse(raw) : null;
  } catch {
    // Corrupt JSON does not mean storage itself is unavailable.
    value = null;
  }

  memorySave = normalizeSave(value);
  return normalizeSave(memorySave);
}



/** Persist the save. */
export function saveSave(save) {
  memorySave = normalizeSave(save);

  if (storageUnavailable) return;

  try {
    window.localStorage.setItem(
      saveKey(),
      JSON.stringify(memorySave),
    );
  } catch {
    // Preserve the newest profile if reads or writes are unavailable.
    storageUnavailable = true;
  }
}



/** Record an arcade fight win: medal + ladder progress + palette checks. */
export function awardLadderWin(save, fightIndex) {
  const next = { ...save, medals: [...save.medals] };
  next.ladderWins = Math.max(next.ladderWins, fightIndex + 1);
  next.ladderBest = Math.max(next.ladderBest, fightIndex + 1);
  const medal = `Tangga ${fightIndex + 1}`;
  if (!next.medals.includes(medal)) next.medals.push(medal);
  next.totalWins += 1;
  refreshPaletteUnlocks(next);
  return next;
}

/** Record a passed combo trial: its medal + palette checks. */
export function awardTrial(save, trialId, rewardMedal) {
  const next = {
    ...save,
    medals: [...save.medals],
    trialsPassed: [...save.trialsPassed],
  };
  if (!next.trialsPassed.includes(trialId)) next.trialsPassed.push(trialId);
  if (rewardMedal && !next.medals.includes(rewardMedal)) {
    next.medals.push(rewardMedal);
  }
  refreshPaletteUnlocks(next);
  return next;
}

/**
 * Collapse consecutive duplicate move ids in a recorded combo. A multi-hit
 * super records one entry per hit (e.g. ['super','super','super']), but
 * trial sequences name the super once — without collapsing, every trial
 * containing a super is unpassable (J4r3 Hole B). No authored trial
 * repeats a move consecutively, so collapsing is lossless here.
 */
export function collapseComboMoves(moves) {
  return moves.filter((m, i) => i === 0 || m !== moves[i - 1]);
}

/** Unlock a palette for a fighter when its thresholds are met. */
export function unlockPalette(save, fighterId, paletteIndex) {
  const next = {
    ...save,
    palettesUnlocked: {
      raka: [...save.palettesUnlocked.raka],
      kirana: [...save.palettesUnlocked.kirana],
    },
  };
  const list = next.palettesUnlocked[fighterId];
  if (list && !list.includes(paletteIndex)) list.push(paletteIndex);
  return next;
}

/**
 * Recompute palette unlocks from ladder wins / trial medals. Palette i
 * unlocks at 2*i ladder wins OR 3*i trial medals (palette 0 is free).
 */
export function refreshPaletteUnlocks(save) {
  const thresholds = [
    { wins: 0, medals: 0 },
    { wins: 2, medals: 3 },
    { wins: 4, medals: 6 },
    { wins: 8, medals: 12 },
  ];
  for (const fighterId of ['raka', 'kirana']) {
    thresholds.forEach((t, i) => {
      if (
        save.ladderWins >= t.wins ||
        save.trialsPassed.length >= t.medals
      ) {
        if (!save.palettesUnlocked[fighterId].includes(i)) {
          save.palettesUnlocked[fighterId].push(i);
        }
      }
    });
  }
  return save;
}
