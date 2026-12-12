# Apex Racing

An arcade racer for the browser, built with three.js and Vite. It has 13 tracks with bridges, jumps, big elevation changes and route splits. You can race solo or two-player split-screen.

## Play

```bash
npm install
npm run dev        # http://localhost:5173
```

`npm run build` produces `dist/index.html` plus the soundtrack in `dist/music/` (copied from `public/music/`). Serve the folder rather than opening the file from disk, or the music won't play.

## Controls

| Action | Keyboard | Gamepad |
| --- | --- | --- |
| Throttle / brake | W S or ↑ ↓ | RT / LT |
| Steer | A D or ← → | Left stick |
| Drift | Space | A |
| Nitro | Shift | X or RB |
| Use item | E | B or LB |
| Camera / look back | C / B | Y / R3 |
| Full track map | M | L3 (left stick click) |
| Reset to track | R | Back |
| Pause | Esc | Start |

In split-screen (side by side), player 1 drives with WASD (Space drifts, Left Shift is nitro, E uses an item, F opens the map). Player 2 drives with the arrow keys (Right Shift drifts, Right Ctrl is nitro, Enter uses an item, M opens the map), or both players can use gamepads. Touch controls appear automatically on phones and tablets, with a 🗺 button for the map.

On the main menu, the number keys 1–9 open the numbered entries directly.

The full map never pauses the race: your own car brakes to a stop while it is open, so open it on a straight. Finished players can open it to watch the others.

## Modes

- **Career**: five cups, from Rookie to Legend.
- **Quick Race**, **Elimination** and **Power-ups**.
- **Time Trial**, against your own ghost.
- **Drift Attack**.
- **Split Screen**, for two players.
- **Garage**: fourteen cars, five upgrades per car (engine, tyres, nitro, armour, aero kit) and custom paint.
- **Online**: private lobbies for up to six players plus up to 8 bots, on every track. The host can remove players.

Races use at most 8 bots (BOT 1 … BOT 8).

## Progress

- **Levels** (1–50): every race gives XP. The Apex One is free at level 30, and anyone already past level 30 gets it automatically. Each level pays credits, and some levels unlock cars, upgrade steps or the custom paint mixer. Click the **LV** chip at the top to see what every level unlocks and how much XP is left.
- **World leaderboards**: your best lap on each track, from any mode, is posted to the world leaderboard. Drift Attack has its own board for the best single-lap score. In Time Trial your hull is repaired every lap, but your nitro is not refilled.
- **Wear** (Quick Race option): a full tank lasts about 6 km. Run dry and the engine dies: the car rolls to a stop, waits 2 seconds, then continues with enough fuel for another 4.5 km. Worn tyres grip less and steer more slowly. Driving through the pit boxes (in every mode) keeps you at the 80 km/h pit limit and brings hull, fuel and tyres back to full, plus a quarter of nitro per stop.
- **Google sign-in** (Settings) keeps levels, cars, upgrades, credits, records, ghosts and used codes on every device. Settings stay on each device.
- **Codes**: Settings → Redeem code. Each code works once per account; Reset progress frees the codes again. Owner codes add an owner/normal-player switch in Settings that keeps the same account and name.

- **Missions** (from level 5): every level adds five missions, on the **Missions** tab of the level screen. Each one pays 12% of the XP that level needs, so all five give 60%. Missions you haven't finished stay open alongside the new ones. Players who were already past level 5 when missions arrived start at their current level.
- **Badges**: every achievement unlocks a round badge, plus two more at levels 40 and 50. Wear up to three from Records → Achievements. They show beside your name in online lobbies and in the menu bar.
- **Your name**: the first two changes are free, then each costs ₵2,500. Resetting progress doesn't free them again.

All progress from before the public release (December 2026) was wiped once.

New to the game? Run the tutorial lap from **Settings**.

## Music

The soundtrack was made by Noah (`public/music/menu.mp3` for the menus, `public/music/race.mp3` in races).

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
