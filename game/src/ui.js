// SENJA DUEL — UI state (menus, results, grades, scores). DOM-free: this
// module owns state only; render.js draws it, main.js drives it.

import { LADDER, TRIALS } from './fighters.js';

/** Fresh UI state. */
export function createUI() {
  return {
    screen: 'title', // title | select | versus | arcade | training | howto | results | pause
    prevScreen: 'title',
    menuIndex: 0,
    menu: ['versus', 'arcade', 'training', 'howto'],
    selP1: 'raka',
    selP2: 'kirana',
    palP1: 0,
    palP2: 0,
    mode: 'versus', // mode chosen from the title menu
    results: null,
    announcements: [],
    // Show the first-round input toast in the live game (never in shots).
    showHints: false,
  };
}

/** Move the menu cursor up (wraps). */
export function menuUp(ui) {
  const n = ui.menu.length;
  ui.menuIndex = (ui.menuIndex - 1 + n) % n;
}

/** Move the menu cursor down (wraps). */
export function menuDown(ui) {
  const n = ui.menu.length;
  ui.menuIndex = (ui.menuIndex + 1) % n;
}

/**
 * Confirm the current menu item. Returns an action string:
 * 'versus' | 'arcade' | 'training' | 'howto' (title menu).
 */
export function menuSelect(ui) {
  return ui.menu[ui.menuIndex];
}

/** Switch screens, remembering where pause came from. */
export function setScreen(ui, screen) {
  if (screen === 'pause') ui.prevScreen = ui.screen;
  ui.screen = screen;
}

/** Queue a centre announcement {text, sub, framesLeft}. */
export function announce(ui, text, sub = '') {
  ui.announcements.push({ text, sub, framesLeft: 90 });
}

/** Tick announcements down; called once per frame by main.js. */
export function updateUI(ui, match, dt) {
  for (const a of ui.announcements) a.framesLeft -= 1;
  ui.announcements = ui.announcements.filter((a) => a.framesLeft > 0);
}

/** Format a frame count as "M:SS". */
export function formatTime(frames) {
  const total = Math.max(0, Math.ceil(frames / 60));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/**
 * Grade a finished match: S needs a 5+ combo and 600+ HP left; A a 4+
 * combo; B a 2+ combo; anything else is C.
 */
export function gradeFor({ maxCombo, hpLeft, roundsLost }) {
  if (maxCombo >= 5 && hpLeft >= 600 && roundsLost === 0) return 'S';
  if (maxCombo >= 4 && roundsLost <= 1) return 'A';
  if (maxCombo >= 2) return 'B';
  return 'C';
}

/** Score: damage dealt + round bonuses + time bonus + combo bonus. */
export function scoreFor({ damageDealt, roundsWon, timeLeftFrames, maxCombo }) {
  return (
    damageDealt +
    500 * roundsWon +
    10 * Math.max(0, Math.ceil(timeLeftFrames / 60)) +
    100 * maxCombo
  );
}

/**
 * Build the results payload for the results screen from a finished match
 * and the save profile. medalsEarned lists new medals this match.
 */
export function buildResults(match, save, newMedals = []) {
  const winnerId =
    match.winner === 'p1'
      ? match.p1.id
      : match.winner === 'p2'
        ? match.p2.id
        : null;
  const playerWon = match.winner === 'p1';
  const maxCombo = match.maxCombo.p1;
  const grade = gradeFor({
    maxCombo,
    hpLeft: match.p1.hp,
    roundsLost: match.p2.roundsWon,
  });
  const score = scoreFor({
    damageDealt: match.totalDamage.p1,
    roundsWon: match.p1.roundsWon,
    timeLeftFrames: match.timer,
    maxCombo,
  });
  const roundsText = `${match.p1.roundsWon}–${match.p2.roundsWon} ronde`;
  const ladderText =
    match.mode === 'arcade'
      ? `Tangga: ${match.fightIndex + (playerWon ? 1 : 0)}/8 lawan dikalahkan`
      : null;
  const trialsText =
    match.mode === 'training'
      ? `Uji kombo lulus: ${save.trialsPassed.length}/12`
      : null;
  return {
    winnerId,
    grade,
    score,
    maxCombo,
    roundsText,
    medalsEarned: newMedals,
    ladderText,
    trialsText,
  };
}

/** Arcade ladder progress line for the HUD footer. */
export function ladderProgressText(match) {
  const fight = LADDER[match.fightIndex];
  return fight ? `${fight.name} — lawan ${match.fightIndex + 1}/8` : '';
}

/** Trial lookup by id. */
export function trialById(id) {
  return TRIALS.find((t) => t.id === id) ?? null;
}
