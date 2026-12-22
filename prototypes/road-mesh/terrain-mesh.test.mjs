import test from "node:test";
import assert from "node:assert/strict";
import { corridorIndices, terrainSampler, minimumGap, buildGradedTerrainMesh, toThreeTerrainGeometry } from "./terrain-mesh.mjs";

const stations = [
  { x: 0, z: 0, y: 10, roadW: 6.5, shoulderW: 8 },
  { x: 4, z: 0, y: 10, roadW: 6.5, shoulderW: 8 },
  { x: 8, z: 0, y: 10, roadW: 6.5, shoulderW: 8 }
];

function grid(overrides = {}) {
  return buildGradedTerrainMesh({
    originX: 0, originZ: -8, columns: 5, rows: 5,
    spacingX: 2, spacingZ: 4,
    elevations: Array(25).fill(20), stations,
    foundationHalfWidth: 3.25, ...overrides
  });
}

test("builds an indexed DEM terrain mesh and grades its corridor vertices", () => {
  const mesh = grid();
  assert.equal(mesh.positions.length / 3, 25);
  assert.equal(mesh.indices.length / 3, 32);
  assert.equal(mesh.diagnostics.vertexCount, 25);
  assert.equal(mesh.diagnostics.triangleCount, 32);
  assert.equal(mesh.diagnostics.topologyPreserved, true);
  assert.ok(mesh.grading.changedSampleCount > 0);
  assert.ok(mesh.diagnostics.finite);
  assert.ok(mesh.bounds.minY < 20);
});

test("refines the DEM grid with bilinear heights before grading", () => {
  const mesh = grid({
    originX: 0, originZ: 0, columns: 2, rows: 2,
    spacingX: 4, spacingZ: 4, elevations: [0, 4, 8, 12],
    stations: [{ x: 0, z: 0, y: 0 }, { x: 4, z: 0, y: 4 }],
    refineFactor: 2, maxDistance: 0.01
  });
  assert.equal(mesh.columns, 3);
  assert.equal(mesh.rows, 3);
  assert.equal(mesh.diagnostics.gridSpacingX, 2);
  assert.equal(mesh.positions[(1 * 3 + 1) * 3 + 1], 6);
});

test("preserves DEM vertices outside the road corridor", () => {
  const mesh = grid({ maxDistance: 3 });
  const farIndex = 4 * 5 + 4;
  assert.equal(mesh.positions[farIndex * 3 + 1], 20);
});

test("emits upward-facing grid triangles", () => {
  const mesh = grid();
  const [a, b, c] = mesh.indices.slice(0, 3);
  const ax = mesh.positions[a * 3], az = mesh.positions[a * 3 + 2];
  const bx = mesh.positions[b * 3], bz = mesh.positions[b * 3 + 2];
  const cx = mesh.positions[c * 3], cz = mesh.positions[c * 3 + 2];
  const normalY = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
  assert.ok(normalY > 0, "triangle normal must point upward");
});

test("does not mutate source DEM elevations or route stations", () => {
  const elevations = Array(25).fill(20);
  const inputStations = stations.map(s => ({ ...s }));
  grid({ elevations, stations: inputStations });
  assert.ok(elevations.every(y => y === 20));
  assert.deepEqual(inputStations, stations);
});

test("rejects malformed grid dimensions and non-finite elevations", () => {
  assert.throws(() => grid({ columns: 1 }), /columns and rows/);
  const elevations = Array(25).fill(20); elevations[3] = NaN;
  assert.throws(() => grid({ elevations }), /non-finite DEM elevation/);
});

test("creates a Three.js geometry with normals and bounds", () => {
  const calls = [];
  class BufferGeometry {
    setAttribute(name, value) { calls.push(["attribute", name, value]); }
    setIndex(value) { calls.push(["index", value]); }
    computeVertexNormals() { calls.push(["normals"]); }
    computeBoundingBox() { calls.push(["box"]); }
    computeBoundingSphere() { calls.push(["sphere"]); }
  }
  class BufferAttribute { constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; } }
  const geometry = toThreeTerrainGeometry({ BufferGeometry, BufferAttribute }, grid());
  assert.ok(geometry instanceof BufferGeometry);
  assert.deepEqual(calls.map(c => c[0]), ["attribute", "index", "normals", "box", "sphere"]);
});

test("clearance uses the actual terrain triangles and samples between edges",()=>{
  const height=terrainSampler(buildGradedTerrainMesh({
    originX:-1,originZ:-1,columns:2,rows:2,spacingX:2,spacingZ:2,
    elevations:[0,4,4,0],stations:[{x:100,z:0,y:0},{x:101,z:0,y:0}],foundationHalfWidth:4
  }));
  assert.equal(height(0,0),4);
  assert.equal(height(.5,.5),2);
  assert.equal(height(1,1),0);
  assert.throws(()=>height(2,0),/outside/);
  assert.equal(minimumGap({leftEdge:[{x:-1,z:-1,y:3}],rightEdge:[{x:1,z:1,y:3}]},height),-1);
});

test("50 m corridor excludes bounding box corners and caps the route ends",()=>{
  const stations=[{x:0,z:0,y:0},{x:0,z:40,y:0},{x:40,z:40,y:0}];
  const mesh=buildGradedTerrainMesh({originX:-60,originZ:-60,columns:33,rows:33,
    spacingX:5,spacingZ:5,elevations:Array(1089).fill(0),stations,foundationHalfWidth:5});
  const indices=corridorIndices(mesh,stations);
  assert.ok(indices.length>0 && indices.length<mesh.indices.length);
  for(const i of indices)assert.ok(stations.some(p=>Math.hypot(
    mesh.positions[3*i]-p.x,mesh.positions[3*i+2]-p.z)<=50));
});
