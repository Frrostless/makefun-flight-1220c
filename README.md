# SKY ATLAS — 12 Routes · 120 Targets · 5 Aircraft · 8 Airfields

[![make.fun · best-flight-game-20261220-1200](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/Frrostless/makefun-flight-1220c/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/Frrostless/makefun-flight-1220c/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)

[![Play offline](https://img.shields.io/badge/play-offline%20in%20browser-2ea44f)](#how-to-play)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![No build step](https://img.shields.io/badge/build-none%20·%20static%20files-orange)](#layout)

A complete flight game that runs from static files in a desktop browser —
no network, no build step, no dependencies. Take off from one of
**8 airfields**, thread **120 ring targets** across a 24 km atlas of coast,
river plain, pine hills and a high ridge, fly **12 named routes** and
**10 missions** in **6 weathers**, and land it like you mean it. Five
aircraft from the forgiving Sparrow trainer to the twin-engine Albatross
freighter unlock as your career points grow.

![Ring chase over Lumen City](screenshots/1-ring-chase.jpg)

## How to play

Open `game/index.html` in desktop Chrome (or serve `game/` with any static
server). Pick an aircraft, a mission and a weather in the hangar, then fly:

| Control | Action |
| --- | --- |
| `W`/`S` or `↑`/`↓` | pitch — pull back (`S`/`↓`) to climb, like a real stick |
| `A`/`D` or `←`/`→` | roll |
| `Q` / `E` | rudder (steer on the ground) |
| `Shift` / `Ctrl` | throttle up / down |
| `F` | flaps (up → take-off → landing) |
| `G` | landing gear (retractable types) |
| `B` | parking brake |
| `Space` | wheel brakes |
| mouse drag | steer (drag down to climb) |
| `P` | pause · `Enter` finish after landing · `R` fly again |

Release the brake, throttle up, rotate past stall speed, climb away.
Thread rings for points — chains inside 26 seconds pay extra. Watch fuel,
crosswind and sink rate: landings are graded from *greased* to *crash*,
and the debrief breaks down every point. Career points, 14 achievements
and fields visited persist between sorties.

## The atlas

- **8 airfields** — Saltmarsh Intl, Bramble Field, Highdrift Strip,
  Lumen City, Westhaven, Pinecrest, Skerry Island, Vantage Peak — each
  with its own runway length, surface (asphalt, concrete, gravel, grass),
  elevation, tower frequency, fuel and lighting.
- **120 ring targets** — 15 per airfield in departure, cruise and
  approach arcs, each with its own altitude and points value.
- **12 routes** from the Saltmarsh Shuttle to the Eight Fields Grand,
  with par times and bonuses.
- **5 aircraft** — Sparrow S-2, Kestrel K-4, Albatross A-9, Viper V-1,
  Condor C-7 — distinct stall speeds, climb, fuel burn and agility.
- **6 weathers** — clear morning, sea breeze, grey overcast, amber dusk,
  cold front, starlit night — wind, gusts, visibility and turbulence
  all feed the flight model.
- **10 missions**, 24 named landmarks, 36 traffic callsigns on the radio,
  and a moving map with every field and ring.

The flight model rewards throttle and turn discipline: lift from speed
and angle of attack, stall that drops the nose, ground effect on final,
crosswind and gust response, gear/flap drag, fuel burn, and a landing
judgement that reads sink rate, centreline and heading error.

## Layout

```
game/index.html      entry page (opens and plays, no network)
game/src/data.js     world tables: airfields, aircraft, routes, rings,
                     weathers, missions, landmarks, traffic, achievements
game/src/world.js    deterministic terrain heightfield and surfaces
game/src/flight.js   flight model, stall, landing judgement, scoring
game/src/render.js   chase camera, terrain, runways, rings, aircraft
game/src/hud.js      tapes, compass, attitude ball, gauges, moving map
game/src/main.js     hangar, missions, input, audio, career, debrief
main.ts              hand-in program: copies game/ + screenshots/ to
                     /output and writes dossier.json (kit library)
vendor/              makefun-game.ts from the competition kit, unchanged
screenshots/         real renders of the game (cover first)
```

`?shot=1..4` on the game URL stages deterministic scenes (hangar, ring
chase, final approach, night arrival) — that is how the screenshots in
this repository were taken, straight from the game's own code.

## License

MIT — see [LICENSE](LICENSE).
