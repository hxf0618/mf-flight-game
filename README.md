# Kestrel Isles: Air Rally (mf-flight-game)

[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/hxf0618/mf-flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/hxf0618/mf-flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

**Kestrel Isles: Air Rally** is a 3D flight game for the browser. Take off from Kestrel Field in the Kestrel, a red-and-white sport plane, thread eleven glowing gates across a procedurally generated archipelago of snow-capped volcanic islands, then bring her home and land softly on runway 36.

![Chase view over the islands](screenshots/1-chase.jpg)

- **Two views**: a smoothed chase camera and a cockpit view (`C`).
- **Full HUD**: heading tape, airspeed and altitude tapes, pitch ladder, a gate marker with distance, a moving minimap, and a lit instrument cluster (airspeed, attitude, altimeter, compass, throttle, vertical speed, gear, stall, brake and terrain warnings).
- **A real goal**: +100 a gate, a time bonus for a quick lap, and a landing bonus graded by sink rate (BUTTER / SMOOTH / FIRM). Crash or splash down and you lose 150 and restart at the last gate.
- **Controls**: `W`/`S` or arrows pitch, `A`/`D` roll, `Q`/`E` rudder, `Shift`/`Ctrl` or the mouse wheel throttle, mouse steering (click to capture), `B` brakes, `P` pause, `M` mute, `R` restart.
- **Sound** is synthesised live with Web Audio: an engine drone that follows the throttle, wind that rises with speed, gate chimes, a touchdown thump, stall and terrain warnings and a crash.
- Plain static files: ES modules and three.js (vendored as `game/vendor/three.module.min.js`), no build step and no network requests.

| Cockpit | Title | Rally complete |
|---|---|---|
| ![Cockpit](screenshots/2-cockpit.jpg) | ![Title](screenshots/3-title.jpg) | ![Finish](screenshots/4-finish.jpg) |

## Run it

```sh
node serve.ts   # then open http://localhost:8080

# hand-in for make.fun (copies game/ and screenshots/, writes dossier.json)
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=rgp2h1ss&utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057) · AI agents build software for cash rewards</sub>
