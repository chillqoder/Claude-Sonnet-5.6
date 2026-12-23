# DEEPWAKE feature audit

Audit date: 2026-12-23. Candidate: the game in this folder (`index.html`), inspected against `game.md`.

## How it was checked

- `npm test`: 67 of 67 checks pass (Node.js 24.14.0), running the real modules in `src/`.
- Browser: Chromium 159 on macOS (Apple M1), driven by Playwright. Real key events; emulated touch including multi-touch; viewports 1280×720, 390×844, 360×640, 844×390 and 667×375. Long routes were played through `window.DEEPWAKE` by the input-only bot in `tests/bot.js`.
- **Not checked:** a human first playthrough, listening to the audio, Safari, Firefox, physical phones.

Status words: `Working`, `Partial`, `Missing`, `Broken` describe the state **when found**. "Verified" describes the final build.

## A. Observed defects and gaps

| Feature or defect | Current state and evidence | Player benefit | Priority | Decision | Acceptance check | Final status |
| --- | --- | --- | --- | --- | --- | --- |
| Final ascent lift | Broken: the lift platform was not solid, so the full route could not finish | The run can be completed | P0 | Implement (`src/sim/physics.js`) | Required route reaches `complete` | Fixed; verified in `tests/route.test.js` and in the browser |
| Cells carried out of their chamber | Partial: a cell could be taken past a gap that cannot be crossed while carrying; only a retry recovered it | No hidden stuck state | P0 | Implement a cell tether (`updateCellTethers` in `src/sim/objects.js`, `home` bounds in `level.js`) | A cell carried or placed outside its chamber returns to its cradle; all its sockets lie inside | Fixed; verified in `objects.test.js`, `level.test.js` and in the browser |
| Knockback near ledges | Broken: a hit could push ILO into the cooling channel | Damage never turns into an unfair fall | P0 | Implement (`knockbackSafe` in `src/sim/abilities.js`) | A hit at a ledge leaves ILO on it | Fixed; verified in `abilities.test.js` |
| Retry button during cinematics | Broken: did nothing when the game was paused in a relay or lift sequence | No dead controls | P1 | Disable it unless play was paused (`src/ui/ui.js`) | Button is disabled when paused mid-cinematic | Fixed; verified in the browser |
| `Space` with a HUD button focused | Broken: could press the button instead of jumping | No accidental pause or mute | P1 | Implement (`src/input.js`) | `Space` jumps, the button is not pressed | Fixed; verified in the browser |
| Carrying restrictions not visible | Partial: dash and pulse did not look unavailable, and narrow screens hid ability costs | Restrictions and shield energy are readable | P1 | Implement ability indicators (`index.html`, `ui.js`, `styles.css`) | Dash and Pulse are struck through while carrying; shown on all sizes | Fixed; verified in screenshots |
| Cell lifting animation | Missing: the carry pose appeared without a lift | Pickup reads clearly | P1 | Implement (`src/render/ilo.js`) | ILO crouches and rises with the cell | Fixed; verified in a screenshot |
| Underground light in the ending | Partial: light did not recede and dawn light was not warm | The ending pays off the climb | P1 | Implement (`src/render/view.js`) | Lamps fade during the ride; warm light at the surface | Fixed; verified in screenshots |
| Surface scene | Broken: blown-out white rectangles; sky visible underground | Daylight appears only after escape | P1 | Implement (`src/render/backdrop.js`) | No sky underground, clean dawn | Fixed; verified in screenshots |
| Drone readability | Partial: nearly invisible, stun state too subtle | Threat and vulnerability are readable | P1 | Brighter model, lens glow, stun markers (`machines-view.js`) | Drone and stun are visible from the gameplay camera | Fixed; verified in screenshots |
| Narrow portrait HUD | Broken: Sound and Pause overlapped the resonance panel | Controls stay reachable | P1 | Three-row layout (`styles.css`) | No overlapping HUD elements | Fixed; verified by element bounds |
| Archive card on phones | Broken: covered Sound and Pause in landscape, covered ILO in portrait, text clipped | Reading never hides play or controls | P1 | Reposition and resize (`styles.css`) | No overlap with HUD or buttons at four phone sizes | Fixed; verified by element bounds and screenshots |
| Carry indicator on short screens | Broken: overlapped HUD panels | Legible HUD | P2 | Move between the touch button groups | No overlap at 844×390 and 667×375 | Fixed; verified by element bounds |
| Title screen hid ILO | Partial: the menu panel covered the character | The title shows the workshop scene | P2 | Move and compact the panel | ILO visible on desktop, portrait and 360×640 | Fixed; verified in screenshots |
| Toast and results on small screens | Partial: a toast covered ILO at 360 px; results covered ILO in short landscape | Feedback does not hide the character | P2 | Reposition (`styles.css`, `index.html`) | ILO stays visible | Fixed; verified in screenshots |
| Signs behind walls and the press | Partial: text was cut off by geometry | Teaching text is readable | P2 | Move and shrink (`level.js`, `props.js`) | Signs unobstructed | Fixed; verified in screenshots |
| Foundry rust pattern | Partial: a repeating checkerboard read as noise | Calmer surfaces, clearer edges | P2 | Clustered patches (`terrain.js`) | No periodic pattern | Fixed; verified in screenshots |
| Disabled drone after recovery | Broken: replayed its fall after every retry | Restored world looks consistent | P2 | Restore it already grounded (`world.js`) | Disabled drone stays down | Fixed; checked in code, not re-observed on screen |

## B. Required features

All rows below are **Working** in the final build.

| Feature or defect | Current state and evidence | Player benefit | Priority | Decision | Acceptance check | Final status |
| --- | --- | --- | --- | --- | --- | --- |
| Running and jumping | Real keys: top speed 6.5, held jump 2.64, tap 1.37 units | Precise, predictable control | P1 | Keep (`src/sim/player.js`) | Acceleration, braking, coyote time, buffer, ceiling, no double jump | Verified in `movement.test.js` and the browser |
| Wall slide and wall jump | 7 / 12.5 launch, 100 ms steering lock, grip walls only | Vertical routes | P1 | Keep | No grounded slide; shaft climbable only by wall jumps; none while carrying | Verified in `movement.test.js` |
| Dash | 0.16 s, 0.45 s cooldown, one per airtime, swept collision | Gap crossing and attack | P1 | Keep | Refresh on landing and wall jump; breaks cracked seams; harmful against active machines | Verified in `abilities.test.js`, `enemies.test.js` |
| Echo pulse | Cost 35, radius 6, line of sight; blocked arcs are drawn amber | Reading the room | P1 | Keep (`abilities.js`, `effects.js`) | One response per target; walls block; thin seams transmit | Verified in `abilities.test.js` and screenshots |
| Shield, integrity, hazards | 50 energy absorbs a hit; otherwise one segment; immunity | Forgiving but readable damage | P1 | Keep | One outcome per hit; water, falls and crush bypass the shield | Verified in `abilities.test.js`, `objects.test.js` |
| Cells and sockets | Priority: socket, loose cell, filled socket, other | Clear puzzle handling | P1 | Keep (`objects.js`) | One owner per cell, safe placement, no duplication | Verified in `objects.test.js` |
| Three puzzles | Workshop shutter, reservoir crossing, foundry counterweight | Observation leads to progress | P1 | Keep (`level.js`) | All three solved with ordinary input; latch survives cell removal | Verified by the route checks and in the browser |
| Skitter, drone, sentinel | Distinct models, telegraphs and state machines | Encounters solved by timing and position | P1 | Keep (`enemies.js`) | Telegraph, locked aim, stun safety, disable window, bolt cleanup | Verified in `enemies.test.js` |
| Platforms, vents, press | Deterministic paths and phases, boarding pauses | Fair timed traversal | P1 | Keep (`machines.js`) | Carry without jump boost; shutters never close through ILO; crush recovers | Verified in `objects.test.js` and the route checks |
| Stations and recovery | Snapshot restore; one recovery per shutdown | Low-cost retries | P1 | Keep (`world.js`) | Relays and finds kept, later changes rolled back, clock not rewound | Verified in `objects.test.js` and the browser |
| Archives and caches | Three archives, four caches, pause-menu reader | A reason to explore | P1 | Keep | All reachable with ordinary movement; kept across recovery | Verified by the exploration route in Node and browser |
| Relays, final lift, ending | Conduits, camera look, staged ascent, results | Visible progress and payoff | P1 | Keep | Lift needs A, B and C inside the boarding area; one result; clock stops | Verified in `objects.test.js` and the browser |
| Records | Versioned, validated; in-memory fallback | Replay goals | P1 | Keep (`records.js`) | Completion-only; full-archive rule; tie-break; corrupt data ignored | Verified in `records.test.js` and the browser |
| Keyboard and touch | Fresh presses; inputs released on transitions | No stuck or double actions | P1 | Keep (`input.js`) | Multi-touch move and jump; pause, blur and hidden tab release input | Verified in `input.test.js` and the browser |
| HUD and overlays | All listed states and fields, English only | Status at a glance | P1 | Keep (`ui.js`) | Desktop, portrait, landscape; tall panels scroll | Verified in screenshots |
| Audio | Regional arrangements and effects, one owner | Atmosphere and telegraph cues | P1 | Keep (`audio.js`) | Starts after a gesture; mute; suspends on pause; bounded voices | State verified in the browser; **not listened to** |
| Lifecycle and performance | 10 restarts and 20 retries: scene objects, geometries, textures and DOM unchanged | Stable long sessions | P1 | Keep | No accumulation | Verified; 77–108 draw calls, 70–95k triangles, median frame interval 10 ms in the test browser |
| Offline and failure handling | 62 requests, all to the local server | Runs anywhere; audio or storage never block play | P1 | Keep | No WebGL: message; no storage or audio: still completable or playable | Verified in the browser |

## C. Selected improvements (design proposals, not defects)

| Feature or defect | Current state and evidence | Player benefit | Priority | Decision | Acceptance check | Final status |
| --- | --- | --- | --- | --- | --- | --- |
| Teach the shield in the world | The rule was only implied by the HUD | Energy becomes an understood choice | P2 | Add one line to the pulse sign | Visible from the gameplay camera | Implemented; verified in screenshots |
| Keep room for telegraph sounds | Music and effects shared one limit of 28 voices | Warnings are not dropped in busy moments | P2 | Cap music at 20 voices | With 20 voices active, effects can still start | Implemented; verified in the browser |

## D. Deferred

| Feature or defect | Current state and evidence | Player benefit | Priority | Decision | Acceptance check | Final status |
| --- | --- | --- | --- | --- | --- | --- |
| First-play duration of 8–12 minutes | Partial, unverified: the bot needs 1:54 (required route) and 2:23 (everything); no human timing exists | Matches the intended pacing | P2 | Defer until playtests; more content without them risks reliability | Timed first runs by new players | Open |
| Gamepad and key remapping | Missing; not requested | Comfort and accessibility | Future | Defer | — | Not implemented |
| Saving a run between sessions | Not planned: the brief defines checkpoints as in-session | Longer breaks | Future | Defer | — | Not implemented |
| More enemy types, regions or bosses | Outside this expedition | Replay variety | Future | Defer | — | Not implemented |

## Tuning and deviations

The movement, ability and energy starting values in the brief are used unchanged. Chosen or added values (`src/config.js`):

- Jump release: after 85 ms, letting go caps upward speed at 4.5, giving a 1.37-unit tap and a 2.64-unit held jump.
- Wall jump grace of 80 ms after leaving a wall (added forgiveness).
- Dash exit speed 6.5.
- Knockback 6 × 6 units per second for 0.18 s; the horizontal part is dropped next to ledges and channels.
- Sentinel cycle: closed 1.6 s, warning 1.0 s, beam 0.9 s, venting 2.0 s.
- Vents: dormant 1.5 s, warning 0.7 s, active 1.1 s. Press: up 2.0, warning 0.8, drop 0.22, down 0.5, rise 1.4 s.
- Cell tether to the puzzle chamber (new rule).
