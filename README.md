# Apex Racing

An arcade racer for the browser, built with three.js and Vite. It has 13 tracks with bridges, jumps, big elevation changes and route splits. You can race solo or two-player split-screen.

## Play

```bash
npm install
npm run dev        # http://localhost:5173
```

`npm run build` produces a single self-contained `dist/index.html` that you can open straight from disk.

## Controls

| Action | Keyboard | Gamepad |
| --- | --- | --- |
| Throttle / brake | W S or ↑ ↓ | RT / LT |
| Steer | A D or ← → | Left stick |
| Drift | Space | A |
| Nitro | Shift | X or RB |
| Use item | E | B or LB |
| Camera / look back | C / B | Y |
| Reset to track | R | Back |
| Pause | Esc | Start |

In split-screen, player 1 drives with WASD (Space drifts, Left Shift is nitro, E uses an item). Player 2 drives with the arrow keys (Right Shift drifts, Right Ctrl is nitro, Enter uses an item), or both players can use gamepads. Touch controls appear automatically on phones and tablets.

## Modes

- **Career**: five cups, from Rookie to Legend.
- **Quick Race**, **Elimination** and **Power-ups**.
- **Time Trial**, against your own ghost.
- **Drift Attack**.
- **Split Screen**, for two players.
- **Garage**: ten cars, upgrades and custom paint.

New to the game? Run the tutorial lap from **Settings**.

## Tracks

Every route split is a real choice. One side might have a jump, boost pads, a drift zone or a gravel shortcut, and the other side something different. Both sides take about the same time if you drive them well. Crossing layouts such as Sky Highway and Triple Knot pass over themselves on bridges.

## Project layout

```
src/
  main.js       app loop, renderer, state
  menu.js       front-end screens and the garage showroom
  race.js       race logic, cameras, modes
  vehicle.js    car physics (grip, drift, slopes, jumps, landings)
  ai.js         rival drivers and route choice
  track.js      spline tracks, elevation, splits, kickers
  world.js      3D scenery, bridges, track surfaces
  hud.js        in-race HUD and radar minimap
  mapdraw.js    2D track maps (cards, preview, minimap)
  config.js     cars, tracks, cups, tuning
tools/
  validate-tracks.mjs   checks layouts: overlaps, bridge clearance, corner radii
  fork-zones.mjs        lists straights where a route split fits
```

Run `node tools/validate-tracks.mjs` after you edit a track in `config.js`.

## Credits

The fonts are Barlow and Barlow Condensed (SIL Open Font License, see `src/fonts/OFL-LICENSE.txt`). Everything else is procedural.
