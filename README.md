# Game Jam

A three.js web game for the Xsolla Game Jam (28–29 Nov 2026), built with Vite.

## Run it

```sh
npm install
npm run dev        # http://localhost:5173, reloads as you edit
```

## Build and package for GamePix

```sh
npm run zip        # builds into dist/ and writes game.zip
```

`game.zip` has `index.html` at the root and forward-slash paths, which GamePix requires.
The script checks both and fails if either is wrong.

## Layout

| Path | What it is |
|---|---|
| `index.html` | Page shell: HUD, start/game-over overlay, pause banner |
| `src/main.js` | Scene, game state, loop, pause/resume |
| `src/input.js` | Keyboard (WASD/arrows) and touch/mouse drag |
| `src/gamepix.js` | Guarded GamePix SDK wrapper (no-op without the SDK) |
| `src/style.css` | HUD and overlay styles |
| `public/` | Static assets (images, sounds, models), copied as-is into the build |
| `scripts/zip.mjs` | Packs `dist/` into `game.zip` and verifies it |

## Pause, resume and focus

The game pauses when the tab is hidden or the window loses focus. It resumes on focus or a click/tap.
Arrow keys and space don't scroll the page that embeds the game.
Put any audio mute/unmute in `setPaused()` in `src/main.js`.

## GamePix SDK

`src/gamepix.js` calls the SDK only if `window.GamePix` exists. The method names in it haven't been
checked against the GamePix docs yet. Before you add the SDK `<script>` tag to `index.html`,
confirm the names against the GamePix SDK docs linked in the participant guide. Until then,
set `sdkIntegration: false` when publishing.

## Never commit keys

The jam AI key must stay out of this repo and out of anything that runs in the browser.
