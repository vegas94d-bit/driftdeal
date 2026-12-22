import test from "node:test";
import assert from "node:assert/strict";
import { buildForestPlacements } from "./scene-dressing.mjs";

const flat = () => 0;
const road = [
  { x: -50, z: 0, shoulderW: 18 },
  { x: 0, z: 0, shoulderW: 18 },
  { x: 50, z: 0, shoulderW: 18 }
];

test("forest placements are deterministic for the same seed and inputs", () => {
  const a = buildForestPlacements({ stations: road, sampleHeight: flat, bounds: { minX: -100, maxX: 100, minZ: -100, maxZ: 100 }, seed: 9 });
  const b = buildForestPlacements({ stations: road, sampleHeight: flat, bounds: { minX: -100, maxX: 100, minZ: -100, maxZ: 100 }, seed: 9 });
  assert.deepEqual(a, b);
  assert.ok(a.placements.length > 0);
});

test("forest placement preserves a clear corridor around the road and shoulders", () => {
  const result = buildForestPlacements({ stations: road, sampleHeight: flat, bounds: { minX: -100, maxX: 100, minZ: -100, maxZ: 100 }, spacing: 8, roadClearance: 10, density: 1 });
  for (const tree of result.placements) {
    const distance = Math.min(...road.slice(0, -1).map((a, i) => {
      const b = road[i + 1], dx = b.x - a.x, dz = b.z - a.z;
      const t = Math.max(0, Math.min(1, ((tree.x - a.x) * dx + (tree.z - a.z) * dz) / (dx * dx + dz * dz)));
      return Math.hypot(tree.x - (a.x + t * dx), tree.z - (a.z + t * dz));
    }));
    assert.ok(distance >= 19 - 1e-8, "tree intrudes into the road/shoulder safety corridor");
  }
  assert.ok(result.diagnostics.rejectedRoad > 0);
});

test("steep terrain rejects tree candidates", () => {
  const result = buildForestPlacements({
    stations: road,
    sampleHeight: (x) => x * 2,
    bounds: { minX: -100, maxX: 100, minZ: -100, maxZ: 100 },
    density: 1,
    maxSlope: 0.5
  });
  assert.equal(result.placements.length, 0);
  assert.ok(result.diagnostics.rejectedSlope > 0);
});

test("bounds clip the forest to the requested terrain tile", () => {
  const result = buildForestPlacements({
    stations: road, sampleHeight: flat,
    bounds: { minX: -20, maxX: 20, minZ: -30, maxZ: 30 },
    density: 1
  });
  assert.ok(result.placements.every(p => p.x >= -20 && p.x <= 20 && p.z >= -30 && p.z <= 30));
});

test("invalid inputs are rejected", () => {
  assert.throws(() => buildForestPlacements({ stations: [], sampleHeight: flat }), /at least two/);
  assert.throws(() => buildForestPlacements({ stations: road, sampleHeight: flat, spacing: 2 }), /spacing/);
  assert.throws(() => buildForestPlacements({ stations: road, sampleHeight: flat, density: 0 }), /density/);
  assert.throws(() => buildForestPlacements({ stations: road, sampleHeight: flat, seed: 1.5 }), /seed/);
});

test("tree centres leave a canopy allowance inside the corridor",()=>{
  const {placements}=buildForestPlacements({stations:road,sampleHeight:flat,spacing:6,maxDistance:42});
  assert.ok(placements.length>0);
  assert.ok(placements.every(t=>road.some(p=>Math.hypot(p.x-t.x,p.z-t.z)<=42)));
});
