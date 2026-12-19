import test from "node:test";
import assert from "node:assert/strict";
import { buildRoadRibbon } from "./road-ribbon.mjs";

function straightCurve(length = 100, y = 10) {
  return {
    getPointAt(u) { return { x: u * length, y, z: 0 }; },
    getTangentAt() { return { x: 1, y: 0, z: 0 }; }
  };
}

test("builds separate road and shoulder meshes with expected topology", () => {
  const result = buildRoadRibbon({
    curve: straightCurve(),
    sampleHeight: () => 0,
    segments: 10,
    roadWidth: 10,
    shoulderWidth: 16,
    clearance: 0.2
  });
  assert.equal(result.road.positions.length, 11 * 2 * 3);
  assert.equal(result.shoulder.positions.length, 11 * 2 * 3);
  assert.equal(result.road.indices.length, 10 * 6);
  assert.equal(result.diagnostics.stationCount, 11);
  assert.equal(result.diagnostics.finite, true);
  assert.equal(result.road.positions[1], 10.2);
});

test("supports variable width and bank profiles", () => {
  const result = buildRoadRibbon({
    curve: straightCurve(),
    sampleHeight: (x, z) => z * 0.1,
    segments: 4,
    roadWidthAt: u => 8 + u * 4,
    shoulderWidthAt: u => 14 + u * 4,
    bankAt: () => 0.5,
    maxBankRadians: 0.1
  });
  assert.equal(result.diagnostics.minRoadWidth, 8);
  assert.equal(result.diagnostics.maxRoadWidth, 12);
  assert.ok(result.diagnostics.maxAbsBankRadians <= 0.1000001);
  assert.equal(result.diagnostics.finite, true);
});

test("rejects invalid input and degenerate horizontal tangents", () => {
  assert.throws(() => buildRoadRibbon({
    curve: straightCurve(), sampleHeight: () => 0, segments: 1
  }), /segments/);
  assert.throws(() => buildRoadRibbon({
    curve: straightCurve(), sampleHeight: () => 0, roadWidth: 12, shoulderWidth: 8
  }), /widths/);
  assert.throws(() => buildRoadRibbon({
    curve: {
      getPointAt: () => ({ x: 0, y: 0, z: 0 }),
      getTangentAt: () => ({ x: 0, y: 1, z: 0 })
    },
    sampleHeight: () => 0,
    segments: 2
  }), /degenerate horizontal tangent/);
});

test("follows terrain cross-slope while preserving centerline elevation", () => {
  const result = buildRoadRibbon({
    curve: straightCurve(20, 50),
    sampleHeight: (x, z) => z * 0.25,
    segments: 2,
    roadWidth: 8,
    shoulderWidth: 12,
    clearance: 0.15
  });
  // For a +X tangent the left edge is at negative Z and the right edge at positive Z.
  const leftY = result.road.positions[1];
  const rightY = result.road.positions[4];
  assert.ok(leftY < 50.15);
  assert.ok(rightY > 50.15);
});
