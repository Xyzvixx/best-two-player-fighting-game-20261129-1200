[![make.fun bounty](https://make.fun/badge/best-two-player-fighting-game-20261129-1200.svg)](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200)
[![rank](https://make.fun/badge/best-two-player-fighting-game-20261129-1200/Xyzvixx/best-two-player-fighting-game-20261129-1200/rank.svg)](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200)
[![reward](https://make.fun/badge/best-two-player-fighting-game-20261129-1200/Xyzvixx/best-two-player-fighting-game-20261129-1200/reward.svg)](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200)

# SENJA DUEL — 12 Moves, 4 Ranges, 3 Rounds, 8-Fight Ladder, 12 Combo Trials

[![make.fun](https://img.shields.io/badge/make.fun-best--two--player--fighting--game--20261129--1200-orange)](https://make.fun/c/best-two-player-fighting-game-20261129-1200)
[![Node](https://img.shields.io/badge/Node-22-brightgreen)](https://nodejs.org)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

A complete, original two-player fighting game that plays offline in a desktop
browser from static files — no network requests, no libraries, no build step.
Two fighters duel on a dusk night-market rooftop ("Atap Pasar Senja") under
paper lanterns: **RAKA** (pencak silat) vs **KIRANA** (fan dance).

## What is in the game

- **12 moves per fighter across 4 ranges** — point-blank throw, close jab/cross,
  mid sweep/launcher/dash-strike, long projectile — each with real frame data
  (startup / active / recovery), hitstun, blockstun, chip damage, counter-hit
  x1.5, knockdowns and juggles.
- **Meter + super arts** — meter builds on hits and blocks; at 200+ meter,
  Light+Heavy unleashes the fighter's super (RAKA "AMUK SENJA", 3 hits, 260
  damage; KIRANA "BADAI KELOPAK", 5 hits, 240 damage) with a cinematic freeze.
- **Best-of-3 rounds, 60-second timer**, sudden death on a draw (both fighters
  at 1 HP, first hit wins), KO slow-motion, round-win lantern pips.
- **Arcade ladder — 8 fights** against CPU opponents of rising difficulty
  (1–8), each with its own arena name, palette and intro line; ranks S/A/B/C
  and medals for clears.
- **Dojo — 12 combo trials** with target damage and medal rewards, plus a
  training dummy (idle / block / jump / CPU) and a live frame-data panel.
- **4 unlockable palettes per fighter** (Batik Emas, Laut Malam, Api Pelita),
  earned by ladder wins and trial medals; progress saved in localStorage.
- **Synthesized sound** (WebAudio, no audio files): hits, blocks, whooshes,
  KO boom, super shimmer, round gong.
- **Deterministic engine** — seeded RNG, fixed 60 Hz tick, DOM-free core
  (`game/src/engine.js`) unit-tested in Node; screenshot poses are scripted
  states of the real game (`?shot=cover|clash|super|results`).

## Controls

| | Player 1 | Player 2 |
|---|---|---|
| Move | A / D (double-tap = dash) | ← / → |
| Jump | W | ↑ |
| Block / crouch | S (hold) | ↓ (hold) |
| Light | F | , |
| Heavy | G | . |
| Special | H | / |
| Super (meter ≥ 200) | F+G together | ,+. together |
| Throw (point-blank) | F+H together | ,+/ together |
| Pause | P | P |
| Confirm / back | Enter / Esc | Enter / Esc |

Mouse works in the menus. Training: T cycles the dummy, R resets the round.

## Play it

```sh
node serve.ts        # then open http://localhost:8080
```

Or open `game/index.html` directly from the files (module scripts need a
server for the ES-module imports in some browsers — `node serve.ts` is the
supported route).

## Hand in (make.fun)

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` copies `game/` and `screenshots/` to the output directory and
writes `dossier.json` with the vendored `vendor/makefun-game.ts` library.

## Files

- `game/index.html` — page shell (all UI is drawn in-canvas)
- `game/src/config.js` — constants + shared frame-data tables
- `game/src/fighters.js` — fighters, palettes, ladder, trials, ranks
- `game/src/engine.js` — DOM-free combat engine (60 Hz, seeded RNG)
- `game/src/render.js` — canvas drawing: arena, fighters, HUD, particles
- `game/src/ui.js` — menus, results, grades, scores
- `game/src/input.js` — keyboard + mouse, dash, buffered combos
- `game/src/audio.js` — WebAudio synth SFX
- `game/src/progression.js` — localStorage save, medals, unlocks
- `game/src/shots.js` — deterministic screenshot poses
- `game/src/main.js` — boot, game loop, screen state machine
- `main.ts` — entry program (copies game + screenshots, writes dossier)
- `screenshots/` — 4 real renders of the game's own code (1280×720)

## License

MIT — see [LICENSE](LICENSE). All art, sound and names are original.
