import test from "node:test";
import assert from "node:assert/strict";
import { extractRouteSegment, buildGameplaySegment } from "./segment-package.mjs";

const straight = Array.from({ length: 11 }, (_, i) => ({
  x: i * 10, z: 0, y: i * 2, width: 7
}));

test("extracts exact endpoints and maximum station spacing", () => {
  const result = extractRouteSegment(straight, { from: 15, to: 85, spacing: 20 });
  assert.equal(result.points[0].sourceDistance, 15);
  assert.equal(result.points.at(-1).sourceDistance, 85);
  assert.deepEqual(result.points.map(p => p.sourceDistance), [15, 35, 55, 75, 85]);
  assert.equal(result.diagnostics.exactStart, true);
  assert.equal(result.diagnostics.exactEnd, true);
  assert.equal(result.diagnostics.maximumActualSpacing, 20);
});

test("interpolates height and width in the local metric frame", () => {
  const result = extractRouteSegment(straight, { from: 12.5, to: 17.5, spacing: 5 });
  assert.deepEqual(result.points.map(p => [p.x, p.y, p.width]), [
    [12.5, 2.5, 7], [17.5, 3.5, 7]
  ]);
});

test("retains original segment index and interpolation parameter", () => {
  const result = extractRouteSegment(straight, { from: 15, to: 25, spacing: 5 });
  assert.equal(result.points[0].sourceSegmentIndex, 1);
  assert.equal(result.points[0].sourceT, 0.5);
  assert.equal(result.points.at(-1).sourceSegmentIndex, 2);
  assert.equal(result.points.at(-1).sourceT, 0.5);
});

test("builds gameplay edits in segment-local chainage and preserves global provenance", () => {
  const result = buildGameplaySegment(straight, {
    from: 20, to: 80, spacing: 10,
    edits: [{ from: 10, to: 30, blendIn: 10, blendOut: 10, width: 9, lateralOffset: 1 }]
  });
  assert.deepEqual(result.points.map(p => p.sourceDistance), [20, 30, 40, 50, 60, 70, 80]);
  assert.deepEqual(result.points.map(p => p.segmentDistance), [0, 10, 20, 30, 40, 50, 60]);
  assert.equal(result.points[2].width, 9);
  assert.equal(result.diagnostics.sourcePreserved, true);
});

test("does not mutate the source route", () => {
  const source = structuredClone(straight);
  const before = structuredClone(source);
  buildGameplaySegment(source, {
    from: 10, to: 90, spacing: 10,
    edits: [{ from: 20, to: 40, lateralOffset: 2, width: 8 }]
  });
  assert.deepEqual(source, before);
});

test("rejects invalid chainage, spacing and malformed source routes", () => {
  assert.throws(() => extractRouteSegment(straight, { from: -1, to: 10 }), RangeError);
  assert.throws(() => extractRouteSegment(straight, { from: 10, to: 10 }), RangeError);
  assert.throws(() => extractRouteSegment(straight, { from: 10, to: 101 }), RangeError);
  assert.throws(() => extractRouteSegment(straight, { from: 10, to: 20, spacing: 0 }), RangeError);
  assert.throws(() => extractRouteSegment([{x:0,z:0},{x:0,z:0}], {from:0,to:1}), /duplicate/);
});

test("densifies short gameplay segments to at least three analysis stations", () => {
  const result = buildGameplaySegment(straight, { from: 20, to: 24, spacing: 10 });
  assert.ok(result.points.length >= 3);
  assert.equal(result.diagnostics.exactStart, true);
  assert.equal(result.diagnostics.exactEnd, true);
});

test("supports a route without elevation while keeping output finite", () => {
  const points = [{x:0,z:0},{x:10,z:0},{x:20,z:0}];
  const result = extractRouteSegment(points, {from:2,to:18,spacing:4});
  assert.ok(result.points.every(p => p.y === null));
  assert.ok(result.points.every(p => Number.isFinite(p.x) && Number.isFinite(p.z)));
});

test("distance smoothing suppresses spikes without moving anchors or source chainage",()=>{
  const points=Array.from({length:41},(_,i)=>({x:i*4,y:i===20?8:0,z:i===20?5:0}));
  const snapshot=structuredClone(points);
  const options={from:8,to:152,spacing:4};
  const raw=buildGameplaySegment(points,options).points;
  const game=buildGameplaySegment(points,{...options,smooth:true}).points;
  assert.deepEqual(points,snapshot);
  assert.deepEqual(game.map(p=>p.sourceDistance),raw.map(p=>p.sourceDistance));
  for(const key of ['x','y','z']){
    assert.equal(game[0][key],raw[0][key]);
    assert.equal(game.at(-1)[key],raw.at(-1)[key]);
  }
  assert.ok(Math.max(...game.map(p=>p.y))<3);
  assert.ok(Math.max(...game.map(p=>p.z))<2);
});
