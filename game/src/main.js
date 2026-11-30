// SENJA DUEL — boot, game loop and screen state machine.
//
// Owns the canvas, the fixed 60 Hz loop, menus, pause, arcade progression,
// dojo trial checks, particles and sound triggers. The combat itself lives
// in engine.js; the drawing in render.js; this file only wires them together.

import { CANVAS_W, CANVAS_H } from './config.js';
import { LADDER, TRIALS } from './fighters.js';
import { createMatch, stepMatch, resetMatch, resetRound } from './engine.js';
import { drawFrame } from './render.js';
import {
  createUI, menuUp, menuDown, menuSelect, setScreen, updateUI,
  buildResults,
} from './ui.js';
import { createInput, attachInput, pollInputs, consumeClick } from './input.js';
import { createAudio, initAudio, resumeAudio, playSound } from './audio.js';
import {
  loadSave, saveSave, awardLadderWin, awardTrial, collapseComboMoves,
} from './progression.js';
import { shotState } from './shots.js';

/** Fresh fx state (particles, shake, flash, announcements). */
function createFx() {
  return { shake: 0, flash: 0, sparks: [], dust: [], announcements: [] };
}

/** Add a hit spark at (x, y). */
function addSpark(fx, x, y, n = 1) {
  for (let i = 0; i < n; i += 1) {
    fx.sparks.push({
      x: x + (Math.random() - 0.5) * 24,
      y: y + (Math.random() - 0.5) * 24,
      life: 14, maxLife: 14, seed: Math.random() * 6,
    });
  }
}

/** Add a dust puff at (x, y). */
function addDust(fx, x, y) {
  fx.dust.push({ x, y, life: 22, maxLife: 22, scale: 1 });
}

/** Map match events to particles, sounds and completed-combo awards. */
function handleEvents(game, match) {
  const { fx, audio } = game;
  for (const e of match.events) {
    switch (e.type) {
      case 'hit':
        addSpark(fx, e.x ?? 640, e.y ?? 480, e.damage >= 80 ? 2 : 1);
        fx.shake = Math.max(fx.shake, e.damage >= 80 ? 5 : 3);
        playSound(audio, e.damage >= 80 ? 'hit-heavy' : 'hit-light');
        break;
      case 'super-hit':
        addSpark(fx, e.x ?? 640, e.y ?? 480, 3);
        fx.shake = Math.max(fx.shake, 7);
        playSound(audio, 'hit-heavy');
        break;
      case 'block':
        addSpark(fx, e.x ?? 640, e.y ?? 480, 1);
        playSound(audio, 'block');
        break;
      case 'counter':
        addSpark(fx, e.x ?? 640, e.y ?? 480, 3);
        fx.shake = Math.max(fx.shake, 6);
        fx.announcements.push({ text: 'TANGKIS BALIK!', sub: '', framesLeft: 60 });
        playSound(audio, 'counter');
        break;
      case 'throw':
        fx.shake = Math.max(fx.shake, 6);
        playSound(audio, 'hit-heavy');
        break;
      case 'super':
        fx.flash = 16;
        fx.shake = Math.max(fx.shake, 8);
        fx.announcements.push({ text: e.name ?? 'SUPER!', sub: '', framesLeft: 70 });
        playSound(audio, 'super');
        break;
      case 'projectile':
        playSound(audio, 'whoosh');
        break;
      case 'clash':
        addSpark(fx, e.x ?? 640, e.y ?? 480, 2);
        playSound(audio, 'block');
        break;
      case 'jump':
        addDust(fx, e.x ?? 640, 600);
        playSound(audio, 'jump');
        break;
      case 'ko':
        fx.flash = 22;
        fx.shake = 10;
        playSound(audio, 'ko');
        break;
      case 'round':
        playSound(audio, 'round');
        break;
      case 'matchEnd':
        playSound(audio, 'win');
        break;
      case 'combo-end':
        if (
          match.mode === 'training' &&
          e.attacker === 'p1'
        ) {
          checkTrials(
            game,
            e.comboMoves,
            e.comboDamage,
          );

          // The event contains the final combo, including the last hit.
          // Discard any older snapshot so update() cannot evaluate an
          // incomplete prefix after the round reset.
          game.trialSnapshot = [];
          game.trialDamage = 0;
        }
        break;
      default:
        break;
    }
  }
}

/** Decay fx state by one frame. */
function tickFx(fx) {
  fx.shake *= 0.86;
  if (fx.shake < 0.3) fx.shake = 0;
  if (fx.flash > 0) fx.flash -= 1;
  for (const s of fx.sparks) s.life -= 1;
  fx.sparks = fx.sparks.filter((s) => s.life > 0);
  for (const d of fx.dust) d.life -= 1;
  fx.dust = fx.dust.filter((d) => d.life > 0);
  for (const a of fx.announcements) a.framesLeft -= 1;
  fx.announcements = fx.announcements.filter((a) => a.framesLeft > 0);
}

/** Check a finished combo against the dojo trials; award any that pass. */
function checkTrials(
  game,
  comboMoves,
  comboDamage,
  showAnnouncement = true,
) {
  const fighterId = game.match?.p1.id;
  if (!fighterId) return [];

  game.save = loadSave();

  const moves = collapseComboMoves(comboMoves);
  const awarded = [];

  for (const trial of TRIALS) {
    if (trial.fighter !== fighterId) continue;
    if (game.save.trialsPassed.includes(trial.id)) continue;
    if (moves.length !== trial.sequence.length) continue;

    const same = trial.sequence.every(
      (moveId, index) => moves[index] === moveId,
    );

    if (!same || comboDamage < trial.targetDamage) continue;

    game.save = awardTrial(
      game.save,
      trial.id,
      trial.rewardMedal,
    );

    awarded.push(trial);

    if (showAnnouncement) {
      game.fx.announcements.push({
        text: `UJI LULUS: ${trial.name}`,
        sub: `Medali: ${trial.rewardMedal}`,
        framesLeft: 120,
      });
    }
  }

  game.ui.trialsPassed = [...game.save.trialsPassed];

  if (awarded.length > 0) {
    saveSave(game.save);
  }

  return awarded;
}



/** Start a fight match for the chosen mode. */
function startFight(game, mode) {
  const { ui } = game;

  const opts = {
    mode,
    seed: (Math.random() * 1e9) | 0,
    p1Id: ui.selP1,
    p2Id: mode === 'versus' ? ui.selP2 : undefined,
    p1Palette: ui.palP1,
    p2Palette: mode === 'versus' ? ui.palP2 : undefined,
  };

  if (mode === 'arcade') {
    const fight = LADDER[game.ladderIndex];

    opts.p2Id = fight.fighter;
    opts.p2Palette = [
      'default',
      'batikEmas',
      'lautMalam',
      'apiPelita',
    ].indexOf(fight.palette);

    opts.fightIndex = game.ladderIndex;
    opts.difficulty = fight.difficulty;
  }

  if (mode === 'training') {
    opts.p2Id = ui.selP1 === 'raka' ? 'kirana' : 'raka';
    opts.dummyState = 'idle';
  }

  game.match = createMatch(opts);
  game.fx = createFx();
  game.resultsShown = false;
  game.resultsTimer = 0;
  game.trialSnapshot = [];
  game.trialDamage = 0;

  ui.showHints = true;
  ui.trialsPassed = [...game.save.trialsPassed];

  setScreen(ui, mode);
}


/** Finish a match: results screen, save updates, ladder awards. */
function finishFight(game) {
  const { match } = game;
  const newMedals = [];

  // The winning fighter retains its combo through matchEnd.
  // Evaluate that final snapshot before saving or leaving combat.
  if (
    match.mode === 'training' &&
    game.trialSnapshot.length > 0
  ) {
    const awarded = checkTrials(
      game,
      game.trialSnapshot,
      game.trialDamage,
      false,
    );

    for (const trial of awarded) {
      if (
        trial.rewardMedal &&
        !newMedals.includes(trial.rewardMedal)
      ) {
        newMedals.push(trial.rewardMedal);
      }
    }

    game.trialSnapshot = [];
    game.trialDamage = 0;
  }

  // Includes any trial just awarded and sequential saves from other tabs.
  const save = loadSave();

  let next = {
    ...save,
    totalMatches: save.totalMatches + 1,
    bestCombo: Math.max(save.bestCombo, match.maxCombo.p1),
  };

  if (match.winner === 'p1') {
    if (match.mode === 'arcade') {
      next = awardLadderWin(next, match.fightIndex);

      for (const medal of next.medals) {
        if (!save.medals.includes(medal)) {
          newMedals.push(medal);
        }
      }

      if (match.fightIndex < LADDER.length - 1) {
        game.ladderIndex = match.fightIndex + 1;
      }
    } else {
      next.totalWins += 1;
    }
  }

  const results = buildResults(match, next, newMedals);
  next.bestScore = Math.max(next.bestScore, results.score);

  game.save = next;
  saveSave(next);

  game.ui.results = results;
  setScreen(game.ui, 'results');

  game.resultsShown = true;
  game.resultsTimer = 0;
}



/** Title-menu mouse hit test: returns the menu index under (x, y) or -1. */
function titleMenuHit(x, y) {
  if (x < 440 || x > 840) return -1;
  for (let i = 0; i < 4; i += 1) {
    if (y >= 310 + i * 62 && y <= 358 + i * 62) return i;
  }
  return -1;
}

/** One fixed-tick update for the current screen. */
function update(game) {
  const { ui, input, match } = game;
  const { p1, p2, menu } = pollInputs(input);
  game.menu = menu;
  updateUI(ui, match, 1);

  // First gesture initialises audio (browsers require a gesture).
  if (menu.confirm || input.anyKey) {
    initAudio(game.audio);
    resumeAudio(game.audio);
    input.anyKey = false;
  }

  const click = consumeClick(input);

  if (ui.screen === 'title') {
    if (menu.confirm) {
      playSound(game.audio, 'select');
      const action = menuSelect(ui);
      if (action === 'howto') setScreen(ui, 'howto');
      else {
        game.mode = action;
        game.ladderIndex = 0;
        setScreen(ui, 'select');
      }
    } else if (p1.upPressed || p2.upPressed) {
      menuUp(ui);
    } else if (p1.downPressed || p2.downPressed) {
      menuDown(ui);
    }
    if (click) {
      const hit = titleMenuHit(click.x, click.y);
      if (hit >= 0) {
        ui.menuIndex = hit;
        playSound(game.audio, 'select');
        const action = menuSelect(ui);
        if (action === 'howto') setScreen(ui, 'howto');
        else {
          game.mode = action;
          game.ladderIndex = 0;
          setScreen(ui, 'select');
        }
      }
    }
    return;
  }

  if (ui.screen === 'howto') {
    if (menu.confirm || menu.back || click) setScreen(ui, 'title');
    return;
  }

  if (ui.screen === 'select') {
    // P1: A/D cycles fighter, F cycles palette (unlocked only).
    if (p1.leftPressed || p1.rightPressed) {
      ui.selP1 = ui.selP1 === 'raka' ? 'kirana' : 'raka';
      playSound(game.audio, 'select');
    }
    if (p1.lightPressed) {
      const unlocked = game.save.palettesUnlocked[ui.selP1];
      ui.palP1 = (ui.palP1 + 1) % 4;
      if (!unlocked.includes(ui.palP1)) ui.palP1 = 0;
    }
    if (p2.leftPressed || p2.rightPressed) {
      ui.selP2 = ui.selP2 === 'raka' ? 'kirana' : 'raka';
      playSound(game.audio, 'select');
    }
    if (p2.lightPressed) {
      const unlocked = game.save.palettesUnlocked[ui.selP2];
      ui.palP2 = (ui.palP2 + 1) % 4;
      if (!unlocked.includes(ui.palP2)) ui.palP2 = 0;
    }
    if (menu.confirm) {
      playSound(game.audio, 'select');
      startFight(game, game.mode);
    }
    if (menu.back) setScreen(ui, 'title');
    return;
  }

  if (ui.screen === 'pause') {
    if (menu.pause || menu.back || menu.confirm) {
      setScreen(ui, ui.prevScreen);
    }
    if (menu.reset && ui.prevScreen === 'training' && match) {
      resetRound(match);
      setScreen(ui, 'training');
    }
    return;
  }

  if (ui.screen === 'results') {
    if (menu.confirm) {
      playSound(game.audio, 'select');
      if (match && match.mode === 'arcade' && match.winner === 'p1' &&
          match.fightIndex < LADDER.length - 1) {
        startFight(game, 'arcade');
      } else if (match) {
        resetMatch(match);
        setScreen(ui, match.mode);
        game.resultsShown = false;
      } else {
        setScreen(ui, 'title');
      }
    }
    if (menu.back) setScreen(ui, 'title');
    return;
  }

  // Fight screens: versus / arcade / training.
  if (!match) return;
  if (menu.pause || menu.back) {
    setScreen(ui, 'pause');
    return;
  }
  if (match.mode === 'training' && menu.dummy) {
    const order = ['idle', 'block', 'jump', 'cpu'];
    const next = order[(order.indexOf(match.dummyState) + 1) % order.length];
    match.dummyState = next;
    game.fx.announcements.push({
      text: `Dummy: ${next}`, sub: '', framesLeft: 60,
    });
  }
  const in1 = { ...p1, reset: menu.reset };
  const in2 = match.mode === 'versus' ? p2 : null;
  stepMatch(match, in1, in2);
  handleEvents(game, match);
  tickFx(game.fx);

  // Dojo trial tracking: snapshot the live combo, evaluate when it ends.
  if (match.mode === 'training') {
    if (match.p1.combo > 0) {
      game.trialSnapshot = [...match.p1.comboMoves];
      game.trialDamage = match.p1.comboDamage;
    } else if (game.trialSnapshot.length > 0) {
      checkTrials(game, game.trialSnapshot, game.trialDamage);
      game.trialSnapshot = [];
      game.trialDamage = 0;
    }
  }

  // Match end: short beat, then the results screen.
  if (match.phase === 'matchEnd' && !game.resultsShown) {
    game.resultsTimer += 1;
    if (game.resultsTimer >= 90) finishFight(game);
  }
}

/**
 * Start the interactive game on a canvas. Returns the game object (with a
 * stop() that cancels the animation frame).
 */
export function startGame(canvas, opts = {}) {
  const ctx = canvas.getContext('2d');
  const game = {
    canvas,
    ctx,
    ui: createUI(),
    input: createInput(),
    audio: createAudio(),
    fx: createFx(),
    save: loadSave(),
    match: null,
    mode: 'versus',
    ladderIndex: 0,
    resultsShown: false,
    resultsTimer: 0,
    trialSnapshot: [],
    trialDamage: 0,
    menu: {},
    stopped: false,
    raf: 0,
  };
  attachInput(game.input, canvas);
  // The canvas element keeps its logical size; CSS scales it.
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;

  let last = 0;
  let acc = 0;
  const frame = (now) => {
    if (game.stopped) return;
    game.raf = requestAnimationFrame(frame);
    if (!last) last = now;
    acc += Math.min(100, now - last);
    last = now;
    while (acc >= 1000 / 60) {
      update(game);
      acc -= 1000 / 60;
    }
    drawFrame(ctx, game.match, game.ui, game.fx);
  };
  game.raf = requestAnimationFrame(frame);

  // Auto-pause when the window loses focus mid-fight.
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('blur', () => {
      if (
        game.ui.screen === 'versus' ||
        game.ui.screen === 'arcade' ||
        game.ui.screen === 'training'
      ) {
        setScreen(game.ui, 'pause');
      }
    });
  }
  game.stop = () => {
    game.stopped = true;
    cancelAnimationFrame(game.raf);
    if (game.input.detach) game.input.detach();
  };
  return game;
}

/** Render one deterministic screenshot pose (?shot=name) and stop. */
export function renderShot(canvas, shotName) {
  const ctx = canvas.getContext('2d');
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const { match, ui, fx } = shotState(shotName);
  drawFrame(ctx, match, ui, fx);
  return { match, ui, fx };
}

// Exported for engine tests (tools/test-engine.mjs) — lets the suite drive
// finishFight/checkTrials without a DOM.
// Exported for engine tests (update drives the pause screen; checkTrials
// and finishFight drive dojo progression without a DOM).
export { checkTrials, finishFight, update };

// Auto-boot when loaded as a module in a page with a #game canvas.
if (typeof document !== 'undefined') {
  const boot = () => {
    const canvas = document.getElementById('game');
    if (!canvas) return;
    const params = new URLSearchParams(window.location.search);
    const shot = params.get('shot');
    if (shot) {
      document.title = `SENJA DUEL — shot ${shot}`;
      renderShot(canvas, shot);
    } else {
      startGame(canvas);
    }
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
}
