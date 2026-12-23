# DEEPWAKE

A small maintenance robot, ILO, wakes beneath a collapsed research station. Restore the three resonance relays, reconnect the lift and reach the surface. A voxel platformer in vanilla JavaScript and Three.js, with no build step and no network services.

## Run

The game uses ES modules, so serve the folder over HTTP (opening `index.html` from disk does not work).

```sh
node tools/serve.mjs          # http://127.0.0.1:8000/
node tools/serve.mjs 8765     # another port
python3 -m http.server 8000   # any static server also works
```

Open the address in a browser with WebGL. Verified in Chromium 159; other browsers have not been tested.

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Move | `A` / `D` or `Left` / `Right` | `◀` `▶` |
| Jump (hold for height); jump off a wall | `Space` or `Z` | `JUMP` |
| Dash | `Shift` or `X` | `DASH` |
| Echo pulse | `Q` | `PULSE` |
| Interact: cells, sockets, switches, finds, lift | `E` | `USE` |
| Pause / resume | `P` or `Esc` | Pause button |
| Retry from checkpoint | `R` | Pause menu |
| Confirm, dismiss an archive card | `Enter` | Tap |

Sound, reduced motion and touch controls can be switched on the title and pause screens.

A few rules worth knowing:

- With 50 or more resonance, an ordinary hit is absorbed by the shield and costs no integrity.
- A pulse stuns a machine; dashing into a stunned machine disables it. The wall sentinel can only be pulsed while its armor is open.
- While carrying a power cell you move more slowly and cannot dash, pulse, wall slide or wall jump.

## Checkpoints

- Reboot stations stand at the start, after each relay and before the final ascent. Touching one restores integrity and resonance and saves progress. Activating a relay saves a checkpoint at its station.
- Losing all integrity, falling into deep water or out of a chamber, or being crushed returns you to the last station. `R` does the same on demand. Each counts as one recovery, and the run clock is never rewound.
- A recovery restores relays, socketed cells, switches, broken seams, disabled machines, archives and caches as they were saved. Later changes are undone and loose cells return to their cradles.
- A cell is tethered to its own puzzle chamber. Carried or set down outside it, it returns to its cradle.
- Checkpoints last for the session only. **Restart Expedition** in the pause menu clears the run; records and settings stay.

Records (best time, best full-archive time, fewest recoveries) are saved in `localStorage`. If storage is unavailable, they are kept in memory until the page closes.

## Checks

```sh
npm test    # same as: node --test
```

67 deterministic checks run against the real simulation modules, including the required route and the full exploration route played by a scripted bot that only sends input. Last run with Node.js 24.14.0.

To watch the same bot finish the game in the real page, paste this into the browser console:

```js
const { mainRoute } = await import('/tests/bot.js');
DEEPWAKE.begin();
DEEPWAKE.drive(mainRoute(DEEPWAKE.world, () => {}, { explore: true }));
```

It saves a record like any completed run; `localStorage.removeItem('deepwake.records.v1')` clears it. `window.DEEPWAKE` also offers `snapshot()`, `setManual()` and `step()` for inspection.

## Layout

| Path | Contents |
| --- | --- |
| `index.html`, `src/main.js` | Entry point and fixed-step loop (1/120 s) |
| `src/sim/` | Authoritative simulation and level data, free of DOM and Three.js |
| `src/render/` | Voxel models, terrain, camera, effects |
| `src/audio/`, `src/ui/` | Synthesized audio, HUD and overlays |
| `src/input.js`, `src/records.js` | Input and persistent records |
| `tests/`, `tools/serve.mjs` | Checks, scripted bot, static server |
| `vendor/three/` | Three.js 0.188.0, MIT license, vendored |
| `game.md`, `FEATURE_AUDIT.md` | Design brief and audit |
