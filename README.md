# Apex Racing

An arcade racer for the browser, built with three.js and Vite. It has 19 tracks: thirteen invented ones with bridges, jumps, big elevation changes and route splits, and, at the end of the list in gold, six Grand Prix circuits (Parco Veloce, Ardennes Ring, Ise Eight, Old Airfield, Riviera Streets, Eifel Forest), modelled on real circuits but renamed. You can race solo or two-player split-screen.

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
- **Quick Race**, **Pure** and **Power-ups**. Pure is the classic mode: only steering, gas and brake. There is no nitro, no drifting, no items and no jump ramps, and the pit rules still apply when wear is on.
- **Power-ups**: the item boxes hold missiles, shields, oil, turbos, jumps, repairs, and (with wear on) refuels and fresh tyres. What you get depends on what you need.
- **Time Trial**, against your own ghost.
- **Drift Attack**.
- **Split Screen**, for two players.
- **Career**: five cups. Each cup has its own stock team car (Rookie: Hot Hatch, Pro: GT Silver, Expert: Rally Legend, Elite: Muscle V8, Legend: Formula Z). The Legend Cup is ten races: five invented circuits, then the five Grand Prix circuits. You cannot swap or upgrade it for that cup, and nobody else in the field drives it.
- **Daily Event**: one challenge per day (track, mode, weather, sometimes a lent car) with a goal. Reaching it pays credits and XP, and The car is fixed (everybody drives the same stock car). A 60-day rota starts on 15 Dec 2026 and then repeats; only the gold days (every fourth day) also give a skin, a car or tracks; finishing on consecutive days builds a streak of up to +50% credits. Events can be raced on tracks you have not unlocked yet (`src/events.js`).
- **Skins**: three per car (livery, pro kit with side skirts and wheels, elite with metallic flake and underglow), bought with credits in the Garage. They follow your body and stripe colours, other players see them online, and they never change how the car drives.
- **Tyres and hull**: with wear on you choose soft, medium or hard tyres (keys 1-2-3 or the chips on the HUD); a stop fits your last pick. Tyres wear per kilometre (soft fastest). The hull scales with track length and slowly repairs itself while you drive clean.
- **Online SKILL mode**: every car gets identical stats chosen by the host with sliders (50-100%: speed, acceleration, grip, aero, drift, toughness). Looks stay your own. Records do not count. Guests can click any lobby setting to send a suggestion to the host. The host can also switch on XL for Grand Prix tracks.
- **Rivals never give up.** A bot that falls behind gets a catch-up boost that grows with the gap, then pushes on your tail and passes when you slip. Harder modes chase harder.
- **Bots scale to the best car in the room.** Easy, Normal and Hard rivals get the stats of the strongest car (upgrades included) and differ only in how well they drive; Insane adds 4-9% on top.
- **Garage**: fourteen cars, five upgrades per car (engine, tyres, nitro, armour, aero kit) and custom paint. The bodies are procedural; the Hot Hatch, Retro Coupe, Bubble Bug, Volt Roadster, Apex One and Dakar Classic are built from smooth lofted cross-sections (`src/carLofts.js`), the rest from extruded silhouettes.
- **Online**: private lobbies for up to six players plus up to 8 bots, on every track. The host can remove players.

Races use at most 8 bots (BOT 1 … BOT 8).

## Progress

- **Levels** (1–50): every race gives XP. The Apex One is free at level 30, and anyone already past level 30 gets it automatically. Each level pays credits, and some levels unlock cars, upgrade steps or the custom paint mixer. Click the **LV** chip at the top to see what every level unlocks and how much XP is left.
- **World leaderboards**: every board is topped up to ten rows with computer rivals, always tagged **AI**. The server rejects lap times under 70% of each track's reference lap (`minLap` in `firestore.rules`, from `REF_LAP` in `src/fakeboard.js`). Your best lap on each track, from any mode, is posted to the world leaderboard. Drift Attack has its own board for the best single-lap score. In Time Trial your hull is repaired every lap, but your nitro is not refilled.
- **Wear** (Quick Race option and the cups from the Pro Cup up): a full tank lasts 3.5 laps on every track. Run dry and the engine dies: the car rolls to a stop, waits 2 seconds, then continues with a three-quarter tank. Tyres keep full grip down to 30% and then lose it. Driving through the pit boxes (in every mode) keeps you at the 80 km/h pit limit, repairs the hull and fills the tank, adds a quarter of nitro, and fits new tyres only if yours are below 40%.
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

Every route split is a real choice. One side might have a jump, boost pads, a drift zone or a gravel shortcut, and the other side something different. Both sides take about the same time if you drive them well. Crossing layouts such as Sky Highway, Triple Knot and Ise Eight pass over themselves on bridges.

The six **Grand Prix circuits** (also in an **XL** version, 2.5 times longer, about 19 km a lap; XL records stay on your device) open when you finish in the top three of the Expert Cup. Their layouts come from OpenStreetMap data (via [bacinger/f1-circuits](https://github.com/bacinger/f1-circuits), MIT; © OpenStreetMap contributors, ODbL) and their heights from the Copernicus 90 m terrain model (through open-meteo.com). They are drawn at 2.2 times the size of the other tracks (about 7.5 km a lap, so Grand Prix races in a cup are capped at 3 laps), widened and smoothed for an arcade car by `tools/make-gp-tracks.mjs`, which writes `src/gpTracks.js`. Ise Eight keeps its figure-eight crossover. The circuits carry invented names so the game uses no circuit trademarks; their ids in the code (`monza`, `spa`, `suzuka`, `silverstone`, `monaco`, `nurburg`) stay the same so saves and leaderboards keep working.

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
  gpTracks.js   generated Grand Prix circuit control points
  carModels.js  procedural cars
  carLofts.js   lofted car bodies (hatch, coupe, bug, roadster, supercar, classic 911)
  items.js      power-up boxes and items
tools/
  validate-tracks.mjs   checks layouts: overlaps, bridge clearance, corner radii
  fork-zones.mjs        lists straights where a route split fits
  make-gp-tracks.mjs    rebuilds src/gpTracks.js from OpenStreetMap + terrain data (needs network)
```

Run `node tools/validate-tracks.mjs` after you edit a track in `config.js`.

## Credits

The in-game **Settings → Privacy & credits** page (`public/privacy.html`) holds the privacy policy and the full credits.

The fonts are Barlow and Barlow Condensed (SIL Open Font License, see `src/fonts/OFL-LICENSE.txt`). Everything else is procedural.

## On a phone

Zoom is disabled (pinch, double-tap and the page-zoom keys). Settings has a Fullscreen button wherever the browser supports it (Android, iPad, desktop), and the title screen offers one on touch devices. iPhone Safari has no fullscreen API, so there the button explains how to add the game to the Home Screen, which opens it without the address bar, in landscape.
