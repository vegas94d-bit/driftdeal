import test from "node:test";
import assert from "node:assert/strict";
import { analyzeTrackFlow, applyGameplayEdits } from "./track-gameplay.mjs";

function arc(radius, start, end, count = 31, y = 0) {
  return Array.from({ length: count }, (_, i) => {
    const angle = start + (end - start) * i / (count - 1);
    return { x: radius * Math.cos(angle), z: radius * Math.sin(angle), y };
  });
}
function joined(...parts) {
  return parts.reduce((all, part) => all.length ? all.concat(part.slice(1)) : part.slice(), []);
}

test("classifies a straight as straight and reports its length", () => {
  const points = Array.from({ length: 11 }, (_, i) => ({ x: i * 10, z: 0, y: i }));
  const result = analyzeTrackFlow(points);
  assert.ok(result.stations.every(s => s.type === "straight"));
  assert.equal(result.diagnostics.routeLength, 100);
  assert.equal(result.sections.length, 0);
});

test("detects left and right corner direction", () => {
  const left = analyzeTrackFlow(arc(50, 0, Math.PI / 2));
  const right = analyzeTrackFlow(arc(50, 0, -Math.PI / 2));
  assert.ok(left.stations.some(s => s.direction === "right"));
  assert.ok(right.stations.some(s => s.direction === "left"));
  assert.equal(left.sections[0].direction, "right");
  assert.equal(right.sections[0].direction, "left");
});

test("separates corner character using game-design radius thresholds", () => {
  const tight = analyzeTrackFlow(arc(18, 0, Math.PI / 2));
  const flowing = analyzeTrackFlow(arc(100, 0, Math.PI / 2));
  assert.equal(tight.sections[0].character, "hairpin-candidate");
  assert.equal(flowing.sections[0].character, "flowing");
});

test("reports route grade and preserves station ordering", () => {
  const points = Array.from({ length: 11 }, (_, i) => ({ x: i * 10, z: 0, y: i * 2 }));
  const result = analyzeTrackFlow(points);
  assert.ok(Math.abs(result.diagnostics.maxAbsGradePercent - 20) < 1e-8);
  assert.deepEqual(result.stations.map(s => s.index), points.map((_, i) => i));
});

test("applies width, lateral and elevation edits only within distance range", () => {
  const points = Array.from({ length: 11 }, (_, i) => ({ x: i * 10, z: 0, y: 5 }));
  const result = applyGameplayEdits(points, [{ from: 20, to: 50, lateralOffset: 2, elevationOffset: 1, width: 9 }]);
  assert.equal(result.diagnostics.editedPointCount, 4);
  assert.deepEqual(result.points.slice(2, 6).map(p => p.width), [9, 9, 9, 9]);
  assert.ok(result.points.slice(2, 6).every(p => Math.abs(p.z + 2) < 1e-8));
  assert.ok(result.points.slice(2, 6).every(p => p.y === 6));
  assert.equal(result.points[1].width, 6.5);
});

test("edits are non-destructive and retain source provenance", () => {
  const points = [{ x: 0, z: 0, y: 1 }, { x: 10, z: 0, y: 1 }, { x: 20, z: 0, y: 1 }];
  const before = structuredClone(points);
  const result = applyGameplayEdits(points, [{ from: 0, to: 20, lateralOffset: 1 }]);
  assert.deepEqual(points, before);
  assert.equal(result.diagnostics.sourcePreserved, true);
  assert.deepEqual(result.points.map(p => p.sourceIndex), [0, 1, 2]);
  assert.deepEqual(result.points.map(p => p.sourceDistance), [0, 10, 20]);
});

test("later matching edits override earlier values deterministically", () => {
  const points = [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 20, z: 0 }];
  const result = applyGameplayEdits(points, [
    { from: 0, to: 20, width: 7 },
    { from: 10, to: 10, width: 10 }
  ]);
  assert.deepEqual(result.points.map(p => p.width), [7, 10, 7]);
});

test("rejects malformed routes, edit ranges and unsafe road widths", () => {
  assert.throws(() => analyzeTrackFlow([{ x: 0, z: 0 }, { x: 1, z: 0 }]), /three route points/);
  assert.throws(() => analyzeTrackFlow([{ x: 0, z: 0 }, { x: 0, z: 0 }, { x: 1, z: 0 }]), /duplicate/);
  const points = [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 20, z: 0 }];
  assert.throws(() => applyGameplayEdits(points, [{ from: 5, to: 2, width: 8 }]), /distance range/);
  assert.throws(() => applyGameplayEdits(points, [{ from: 0, to: 20, width: 22 }]), /3.5m and 18m/);
});

test("smooth edit envelopes ease in and out without a step at the range edges", () => {
  const points = Array.from({ length: 11 }, (_, i) => ({ x: i * 10, z: 0, y: 0 }));
  const result = applyGameplayEdits(points, [{
    from: 30, to: 60, blendIn: 20, blendOut: 20,
    lateralOffset: 2, elevationOffset: 1, width: 10
  }]);
  const widths = result.points.map(p => p.width);
  assert.equal(widths[1], 6.5);
  assert.ok(widths[2] > 6.5 && widths[2] < 10);
  assert.equal(widths[3], 10);
  assert.equal(widths[6], 10);
  assert.ok(widths[7] > 6.5 && widths[7] < 10);
  assert.equal(widths[8], 6.5);
  assert.equal(result.points[1].gameplayOffset.lateral, 0);
  assert.equal(result.points[3].gameplayOffset.lateral, 2);
  assert.ok(result.diagnostics.maxWidthChangePerMeter < 0.2);
  assert.ok(result.diagnostics.maxLateralChangePerMeter < 0.2);
});

test("smooth envelopes compose deterministically and retain source data", () => {
  const points = Array.from({ length: 17 }, (_, i) => ({ x: i * 5, z: 0, y: 2, width: 7 }));
  const before = structuredClone(points);
  const result = applyGameplayEdits(points, [
    { from: 20, to: 50, blendIn: 10, blendOut: 10, width: 9, lateralOffset: 1 },
    { from: 45, to: 60, blendIn: 10, blendOut: 10, width: 11, lateralOffset: -0.5 }
  ]);
  assert.deepEqual(points, before);
  assert.equal(result.diagnostics.sourcePreserved, true);
  assert.ok(result.points[9].width > 9 && result.points[9].width < 11);
  assert.ok(result.points.every(p => Number.isFinite(p.gameplayOffset.lateral)));
});

test("rejects negative smooth blend distances", () => {
  const points = [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 20, z: 0 }];
  assert.throws(() => applyGameplayEdits(points, [
    { from: 0, to: 20, blendIn: -1, lateralOffset: 1 }
  ]), /blendIn and blendOut/);
});
