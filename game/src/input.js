// SENJA DUEL — keyboard + mouse input.
//
// Maps keys to per-player input objects (held directions/buttons plus
// rising-edge pressed flags). Handles double-tap dashes, simultaneous
// button combos (super = light+heavy, throw = light+special) and menu keys.
// The engine never touches the DOM; only attachInput does.

/** Player 1 key map (left hand). */
export const P1_KEYS = Object.freeze({
  left: 'KeyA',
  right: 'KeyD',
  up: 'KeyW',
  down: 'KeyS',
  light: 'KeyF',
  heavy: 'KeyG',
  special: 'KeyH',
});

/** Player 2 key map (right hand). */
export const P2_KEYS = Object.freeze({
  left: 'ArrowLeft',
  right: 'ArrowRight',
  up: 'ArrowUp',
  down: 'ArrowDown',
  light: 'Comma',
  heavy: 'Period',
  special: 'Slash',
});

/** Frames within which two button presses count as "together". */
const COMBO_WINDOW = 4;

/** Fresh input state. */
export function createInput() {
  return {
    keys: new Set(),
    // Codes pressed since the last poll (survives fast down+up taps that
    // land between two 60 Hz polls — edge detection reads this, not the
    // live key set).
    pressedQueue: new Set(),
    mouse: { x: 0, y: 0, clicked: false, clickedX: 0, clickedY: 0 },
    anyKey: false,
    pausePressed: false,
    confirmPressed: false,
    backPressed: false,
    resetPressed: false,
    dummyPressed: false,
    // Double-tap dash tracking: last press tick per direction per player.
    lastTap: { p1: { left: -999, right: -999 }, p2: { left: -999, right: -999 } },
    // Button-press tick stamps for together-combos.
    pressTick: {
      p1: { light: -999, heavy: -999, special: -999 },
      p2: { light: -999, heavy: -999, special: -999 },
    },
    tick: 0,
    detach: null,
  };
}

/**
 * Attach DOM listeners to the window/canvas. Returns a detach function.
 * Must be called from a user-gesture-friendly context; never throws when
 * the DOM is absent (returns a no-op detach).
 */
export function attachInput(input, canvas) {
  if (typeof window === 'undefined' || !window.addEventListener) {
    return () => {};
  }
  const gameKeys = new Set([
    ...Object.values(P1_KEYS),
    ...Object.values(P2_KEYS),
    'KeyP', 'Enter', 'Escape', 'KeyR', 'KeyT', 'Space',
  ]);
  const onKeyDown = (e) => {
    if (gameKeys.has(e.code)) e.preventDefault();
    if (e.repeat) return;
    input.keys.add(e.code);
    input.pressedQueue.add(e.code);
    input.anyKey = true;
    if (e.code === 'KeyP') input.pausePressed = true;
    if (e.code === 'Enter' || e.code === 'Space') input.confirmPressed = true;
    if (e.code === 'Escape') input.backPressed = true;
    if (e.code === 'KeyR') input.resetPressed = true;
    if (e.code === 'KeyT') input.dummyPressed = true;
  };
  const onKeyUp = (e) => {
    input.keys.delete(e.code);
  };
  const onMouseMove = (e) => {
    const rect = canvas?.getBoundingClientRect?.() ?? { left: 0, top: 0, width: 1280, height: 720 };
    input.mouse.x = ((e.clientX - rect.left) / rect.width) * 1280;
    input.mouse.y = ((e.clientY - rect.top) / rect.height) * 720;
  };
  const onMouseDown = (e) => {
    onMouseMove(e);
    input.mouse.clicked = true;
    input.mouse.clickedX = input.mouse.x;
    input.mouse.clickedY = input.mouse.y;
  };
  const onBlur = () => {
    input.keys.clear();
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mousedown', onMouseDown);
  window.addEventListener('blur', onBlur);
  const detach = () => {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('mousemove', onMouseMove);
    window.removeEventListener('mousedown', onMouseDown);
    window.removeEventListener('blur', onBlur);
  };
  input.detach = detach;
  return detach;
}

/** Rising edge: the key went down since the last poll. */
function pressed(input, code) {
  return input.pressedQueue.has(code);
}

/**
 * Build one player's input object for this tick from the key set.
 * Records press ticks (for together-combos) and double-tap dashes.
 */
function playerInput(input, keyMap, slot) {
  const out = {
    left: input.keys.has(keyMap.left),
    right: input.keys.has(keyMap.right),
    up: input.keys.has(keyMap.up),
    down: input.keys.has(keyMap.down),
    light: input.keys.has(keyMap.light),
    heavy: input.keys.has(keyMap.heavy),
    special: input.keys.has(keyMap.special),
    lightPressed: pressed(input, keyMap.light),
    heavyPressed: pressed(input, keyMap.heavy),
    specialPressed: pressed(input, keyMap.special),
    leftPressed: pressed(input, keyMap.left),
    rightPressed: pressed(input, keyMap.right),
    upPressed: pressed(input, keyMap.up),
    downPressed: pressed(input, keyMap.down),
    superPressed: false,
    throwPressed: false,
    counterPressed: false,
    dashLeft: false,
    dashRight: false,
  };
  // Stamp fresh presses.
  for (const btn of ['light', 'heavy', 'special']) {
    if (out[`${btn}Pressed`]) input.pressTick[slot][btn] = input.tick;
  }
  // Together-combos: light+heavy within 4 ticks = super; light+special = throw.
  const pt = input.pressTick[slot];
  if (
    out.lightPressed &&
    Math.abs(input.tick - pt.heavy) <= COMBO_WINDOW &&
    pt.heavy >= 0
  ) {
    out.superPressed = true;
  }
  if (
    out.heavyPressed &&
    Math.abs(input.tick - pt.light) <= COMBO_WINDOW &&
    pt.light >= 0
  ) {
    out.superPressed = true;
  }
  if (
    out.lightPressed &&
    Math.abs(input.tick - pt.special) <= COMBO_WINDOW &&
    pt.special >= 0
  ) {
    out.throwPressed = true;
  }
  if (
    out.specialPressed &&
    Math.abs(input.tick - pt.light) <= COMBO_WINDOW &&
    pt.light >= 0
  ) {
    out.throwPressed = true;
  }
  // Double-tap dash: a direction pressed again within 12 ticks.
  for (const dir of ['left', 'right']) {
    if (pressed(input, keyMap[dir])) {
      if (input.tick - input.lastTap[slot][dir] <= 12) {
        out[dir === 'left' ? 'dashLeft' : 'dashRight'] = true;
      }
      input.lastTap[slot][dir] = input.tick;
    }
  }
  return out;
}

/**
 * Poll both players' inputs for one tick. Advances the internal tick and
 * snapshots the key set for edge detection. Menu edge flags (pause /
 * confirm / back / reset / dummy) are consumed here: reading them clears
 * them, so each key press fires exactly once.
 */
export function pollInputs(input) {
  input.tick += 1;
  const p1 = playerInput(input, P1_KEYS, 'p1');
  const p2 = playerInput(input, P2_KEYS, 'p2');
  const menu = {
    pause: input.pausePressed,
    confirm: input.confirmPressed,
    back: input.backPressed,
    reset: input.resetPressed,
    dummy: input.dummyPressed,
  };
  input.pausePressed = false;
  input.confirmPressed = false;
  input.backPressed = false;
  input.resetPressed = false;
  input.dummyPressed = false;
  input.pressedQueue.clear();
  return { p1, p2, menu };
}

/** Return and clear the pending mouse click (canvas coordinates). */
export function consumeClick(input) {
  if (!input.mouse.clicked) return null;
  input.mouse.clicked = false;
  return { x: input.mouse.clickedX, y: input.mouse.clickedY };
}
