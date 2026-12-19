# Track Gameplay Design — Big Akhun vertical slice

## Product rule

The route is a playable interpretation of a recognizable place, not a surveying deliverable. The reference road should evoke the Big Akhun / Streetcar Special mountain-drift environment, but geographic fidelity is subordinate to an enjoyable and readable drive.

The source route is immutable reference data. Widening, lateral adjustment, elevation shaping and corner tuning live in a separate gameplay route layer with explicit distance-bounded edits and provenance back to source stations.

## Priority order

1. **Drift flow:** corner rhythm, transitions, room to initiate and hold a slide, and a satisfying sequence rather than isolated technically accurate bends.
2. **Control and readability:** enough road width for the Nissan Laurel C33, clear sightline into the next meaningful section, understandable road edges and recoverable mistakes.
3. **Playable terrain:** coherent grades, no holes or mesh intersections, usable shoulders, safe pull-offs and staging pockets where the scene needs them.
4. **Place identity:** forested mountain serpentine, characteristic terrain silhouette, roadside barriers, worn asphalt and informal meet-up atmosphere.
5. **Geographic fidelity:** preserve recognizable route shape and landmark relationships where they help the experience; do not preserve a bad corner merely because GPS says so.

## Gameplay geometry language

A road section should be described by more than GPS coordinates: signed curvature and estimated radius; turn direction and sequence; road width and width transitions; grade and elevation change; section length and transition spacing; later, visibility, run-off, roadside hazard and spectator/staging metadata.

A good section sequence should alternate workload: approach / initiation, sustained corner, transition or short breathing section, then another readable challenge. Avoid a chain of unrelated hairpins with no rhythm, but do not force artificial variety if the real location's character is a continuous serpentine.

## Initial analysis defaults

The current gameplay analyzer uses these **classification defaults**, not hard engineering limits:

| Estimated radius | Label |
| --- | --- |
| 140 m and above | straight |
| 75–140 m | fast corner |
| 32–75 m | medium corner |
| below 32 m | tight / hairpin candidate |

The radius is estimated from a local three-point circumcircle over a configurable station window. It is a design aid; sampling density, smoothing and noisy source points affect the result. Thresholds must be tuned against the actual car scale and hands-on driving, not treated as final balance.

The first version reports signed turn direction, radius, grade and contiguous corner sections. It does **not** infer visibility, danger, safe run-off or whether a corner is fun. Those require terrain/scene context and eventually driving tests.

## Gameplay edit layer

The gameplay edit function copies the reference route and applies ordered distance-range edits. Each edit can include `blendIn` and `blendOut` distances; smoothstep envelopes fade its influence in/out around the full-strength `[from,to]` interval. This prevents a hard lateral/height/width step at the edit boundaries. Overlapping lateral/elevation offsets add; width edits blend in order, so later edits can deliberately override earlier ones. Diagnostics report maximum per-metre changes for lateral offset, elevation offset and width. Without blend distances, the default remains a hard-edged edit for backward compatibility.

Supported edit values:

- `lateralOffset`: shift the playable centerline sideways in the local road-normal direction;
- `elevationOffset`: raise/lower the playable route profile;
- `width`: set full road width in a deliberate 3.5–18 m range.

Edits are deterministic; later matching edits override earlier values. Each output station carries sourceIndex and sourceDistance. The original array is not mutated. This makes the reference route auditable and allows artistic changes to be reviewed separately.

Do not apply broad edits to the full 10 km route blindly. First analyze the route, choose a representative playable segment, inspect its geometry and tune only the sections that need it.

## Art direction / atmosphere

The location should feel like an informal mountain drift meet, not a glossy sanctioned race circuit:

- dense but composed mountain forest; reveal the next bend rather than hiding every approach;
- aged asphalt, patchwork, subtle tire marks and believable road-edge wear;
- guardrails, retaining walls, drainage, utility details and sparse roadside clutter;
- pull-offs and small gathering/staging areas placed where terrain allows;
- a few cars and people as scene dressing, with safe separation from the playable line;
- humid air, distance haze and restrained fog; headlights and practical lights should carry the night mood;
- engine, tire, wind and forest ambience should support the drive rather than overwhelm it.

The Nissan Laurel C33 is the first scale and handling reference. Road width, corner flow and sightline decisions should be reviewed from the actual driving camera, not only from a top-down map.

## Acceptance criteria for the first playable segment

- The route is recognizable as a Big Akhun-inspired mountain road, without claiming survey-grade reproduction.
- The player can enter, sustain and exit a drift without arbitrary road-width traps.
- Consecutive corners have intentional rhythm and readable transitions.
- Width changes are gradual unless a deliberate pinch point is part of the challenge.
- No abrupt centerline kinks, self-intersections, terrain holes or road/terrain z-fighting.
- A mistake has a legible and recoverable consequence where practical; roadside hazards are deliberate, not accidental.
- The segment remains enjoyable with placeholder visuals; atmosphere improves it but cannot compensate for poor driving geometry.

## Current implementation boundary

Implemented and unit-tested: geometric flow analysis, non-destructive distance-bounded gameplay edits, and optional smoothstep transition envelopes with per-metre change diagnostics.

Implemented in the isolated prototype: chainage-bounded segment extraction/resampling with exact endpoints, source station provenance, segment-local gameplay edits and flow analysis. Eight new unit tests cover extraction, interpolation, provenance, short segments, non-mutation and validation.\n\nNot yet implemented: terrain-aware visibility, pull-off/staging placement, road-edge hazard scoring, spline smoothing after edits, viewer integration and browser playtesting. The first 900 m Akhun candidate is documented in docs/AKHUN_PLAYABLE_SEGMENT_01.md, but remains unplaytested. The viewer and production game remain unchanged in this milestone.
