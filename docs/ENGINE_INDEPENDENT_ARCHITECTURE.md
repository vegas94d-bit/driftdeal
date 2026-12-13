# Engine-Independent Architecture Blueprint

**Status:** proposal for discussion; no production code refactor has been performed.
**Purpose:** prepare Driftdeal to evolve beyond the current browser/Canvas prototype without treating JavaScript or a particular game engine as a permanent architectural commitment.

## 1. Guiding principle

Separate game rules and simulation from the technology used to display and run them.

The current browser build remains the playable runtime reference, while `_sim.js` is the canonical standalone vehicle-physics model for development and parameter work. These are different roles and must not be conflated. This document does not select Godot, Unity, Unreal, or another engine. It also does not require an immediate rewrite or a line-by-line port of the current JavaScript.

The goal is to preserve validated behaviour and design knowledge, not necessarily the current source-code structure.

## 2. Proposed system boundaries

### A. Vehicle simulation (engine-independent core)

Owns:
- vehicle motion state: position, orientation, linear velocity, yaw rate and steering state;
- normalized driver commands;
- vehicle parameters and tire-force calculations;
- fixed-step integration;
- derived telemetry such as longitudinal/lateral speed, total speed and slip angle.

Must not depend on:
- Canvas, DOM, browser events or localStorage;
- a specific game engine's scene, node, component or physics APIs;
- rendering, camera, particles, HUD or audio.

Inputs:
- previous simulation state;
- normalized control command;
- fixed simulation time step;
- vehicle configuration;
- optional surface/contact information supplied by the world layer.

Outputs:
- next vehicle state;
- telemetry;
- simulation events where useful (for example, a state threshold crossed).

The first implementation may remain JavaScript. Engine independence is a boundary and contract, not a demand to rewrite the math in another language today.

### B. World and track

Owns:
- road geometry and surface regions;
- track progress and nearest-road queries;
- road-edge and barrier collision queries;
- surface properties such as grip and rolling resistance;
- spawn points and recovery locations.

The vehicle simulation should not know how a touge road is drawn. It should receive only the contact/surface data it needs. The world layer should not directly manipulate HUD elements or score totals.

### C. Gameplay rules

Owns:
- drift qualification and scoring;
- score bank, multiplier and penalties;
- run lifecycle: ready, active, completed or failed;
- restart and result rules;
- local records as a persistence concern behind a small interface.

Gameplay rules consume simulation telemetry and world events. They should not read DOM elements or draw graphics.

### D. Presentation

Owns:
- vehicle and environment rendering;
- camera behaviour;
- tire marks, smoke, dust and collision feedback;
- HUD, menus and result screen;
- audio and visual effects.

Presentation reads state and events. It should not be the source of truth for vehicle position, collision results or score calculations.

### E. Platform adapter

The current browser adapter owns:
- keyboard and future touch/gamepad input;
- requestAnimationFrame and browser lifecycle;
- Canvas rendering and DOM HUD;
- browser storage.

A future engine adapter would replace these platform-specific responsibilities with the target engine's input, update loop, rendering, UI and persistence facilities. The gameplay and simulation contracts should remain recognizably the same.

## 3. Proposed data contracts

These are conceptual contracts, not final TypeScript definitions or a request to implement them immediately.

### Driver command

A single normalized command per simulation step:

- throttle: 0..1
- brake: 0..1
- steering: -1..1
- handbrake: 0..1

The current keyboard booleans can be translated into this shape by the input adapter. This leaves room for analog controllers and touch controls without changing the vehicle model's public interface.

### Vehicle state

The authoritative state should contain the minimum data required to continue the simulation:
- world position;
- vehicle heading;
- world-space velocity;
- yaw angular velocity;
- steering state.

Derived values such as speed, longitudinal/lateral velocity and slip angle should either be calculated consistently from that state or updated in one clearly defined place. Avoid multiple competing sources of truth.

### Vehicle telemetry

A read-only snapshot for gameplay, HUD, effects and debugging:
- speed and longitudinal/lateral speed;
- slip angle;
- steering angle;
- on-road/off-road state;
- contact/collision information when available.

Telemetry is observation, not a second mutable vehicle state.

### Simulation events

Events may describe meaningful occurrences:
- collision/contact;
- entering or leaving the road;
- drift started or ended;
- vehicle reset.

Events should describe what happened, not directly trigger DOM animation or sound. Presentation can react to them.

## 4. Time-step policy

Vehicle simulation should use a fixed time step, independent of rendering frame rate.

The current browser loop already uses a nominal 1/120-second step and four internal tire-model substeps. That behaviour is part of the current baseline and should not be casually changed during extraction.

The platform adapter accumulates real elapsed time and calls the simulation with fixed steps. Rendering may run at a different rate and interpolate between the previous and current simulation states if needed.

The current loop caps catch-up work at eight steps and discards the remaining accumulator when the cap is reached. This is a known design choice to inspect during runtime testing; it is not yet established as a user-visible defect. Any future time-step changes require repeatable comparison tests.

## 5. Current code mapped to the proposed boundaries

| Current code | Proposed responsibility | Portability concern |
| --- | --- | --- |
| `PHYS`, `tireForce`, `substep`, `stepPhysics` | Vehicle simulation | Currently reads and mutates global `car` and `input`; track state and gameplay effects are mixed into `stepPhysics` |
| `TRACK`, `buildTrack`, `locate`, `distToTrack`, `drawWalls` | World/track | Geometry queries and Canvas drawing coexist in the same file |
| `updateScoring`, `bankDrift`, `burnBank` | Gameplay rules | Uses global game state and presentation helpers |
| `drawCar`, `drawParticles`, `drawSkids`, `render`, `updateCamera` | Presentation | Canvas-specific implementation; should be replaced, not ported as game rules |
| `syncInput`, keyboard listeners | Platform/input adapter | Keyboard events are coupled to the browser |
| `loop`, `requestAnimationFrame`, `resize` | Platform/runtime adapter | Browser lifecycle and render scheduling |
| `localStorage` record handling | Persistence adapter | Replaceable with engine save data or another storage provider |

## 6. Findings and cautions from the current repository

1. **The main build is highly coupled.** The main game is a self-contained HTML file with global mutable objects and functions. Extraction should happen in small, testable steps, not as a wholesale rewrite.
2. **Physics and track collision are currently combined.** `stepPhysics` advances the vehicle, queries track position, applies off-road effects and resolves barrier contact. A future boundary should pass contact/surface results between world and simulation explicitly.
3. **The main game and helper scripts are not interchangeable.** `_track.js` mirrors the current main-game vehicle parameters and adds a test driver/track scenario. `_sim.js` is a separate parameter-scan experiment with different defaults and some different assumptions. Do not treat its output as proof of the main build's current behaviour.
4. **Visual feedback is not gameplay authority.** Smoke, tire marks, camera shake and HUD should react to simulation/gameplay data, not determine it.
5. **The current car is not yet the Laurel C33 implementation.** The selected Nissan Laurel C33 remains the first-slice visual target; this architecture document does not change that scope.
6. **The Planck experiment remains separate.** It is not the source of truth for the current vehicle model and is not selected as the future physics foundation.

## 7. Safe extraction sequence

Do this only after the user can run the project locally and the current baseline can be checked.

### Step 1 — Establish a baseline
- Run the browser build and record the current behaviour.
- Run the existing helper scenarios and verify which script/version each result represents.
- Record physics parameters and repeatable manoeuvre outcomes.
- Keep a known-good commit.

### Step 2 — Define and test the vehicle interface
- Introduce explicit input, state, configuration and telemetry objects.
- Make the vehicle step function operate on supplied data rather than hidden globals.
- Keep the existing equations and parameter values unchanged.
- Compare old and extracted implementations under identical scripted inputs.

### Step 3 — Separate world queries
- Move track geometry and road/contact queries behind a small world interface.
- Keep collision response behaviour unchanged initially.
- Test on-road, off-road and barrier-contact cases.

### Step 4 — Separate gameplay rules
- Make scoring consume telemetry and gameplay events.
- Keep existing scoring rules and local record behaviour unchanged.
- Test bank, multiplier, off-road loss, collision loss and restart.

### Step 5 — Keep browser presentation as an adapter
- Continue rendering the same state through Canvas.
- Confirm that the game still behaves like the baseline.
- Only after this separation should an engine migration spike be considered.

At each step, preserve a working build and compare against the previous baseline. If equivalence cannot be demonstrated, stop and diagnose before proceeding.

## 8. Portability test suite to preserve

The same deterministic input sequences should be runnable against any future implementation:

- straight acceleration and coast;
- braking and reverse;
- steady left and right turns;
- steering-and-throttle drift initiation;
- sustained drift and countersteer;
- handbrake initiation;
- S-turn transition;
- off-road entry and recovery;
- barrier contact;
- reset to spawn state.

Compare more than final position. Capture speed, heading, yaw rate, slip angle, drift duration, collisions and score consequences over time. Exact bit-for-bit equality may not be realistic across engines or floating-point implementations; define acceptable tolerances after a baseline has been measured.

## 9. Decisions deliberately left open

- Future engine: not selected.
- Future implementation language: not selected.
- Whether to retain a custom vehicle model or use an engine physics foundation for some systems: not decided.
- Whether the first vertical slice remains browser-first throughout or later moves to a native build: not decided.
- Exact module/file structure: not decided until the first extraction step is ready.

## 10. Immediate next action

No production code changes are required while the user is away from the development laptop. The next useful repository task is to create a compact physics parity checklist for `index.html`, `_sim.js` and `_track.js`, because their overlapping but non-identical implementations can otherwise produce misleading test conclusions.

**Scope guard:** this blueprint is preparation for portability. It does not authorize changing the current physics, replacing Canvas, adopting Planck, selecting an engine, or starting a 3D rewrite.
