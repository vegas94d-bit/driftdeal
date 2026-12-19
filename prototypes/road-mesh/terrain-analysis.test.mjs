import test from "node:test";
import assert from "node:assert/strict";
import {alignRouteToTerrain} from "./terrain-analysis.mjs";

test("uses DEM as absolute datum and preserves GPX elevation changes as relative road profile",()=>{
  const route=[
    {x:0,z:0,y:500},
    {x:10,z:0,y:502},
    {x:20,z:0,y:506}
  ];
  const result=alignRouteToTerrain(route,(x,z)=>100+x*.1);
  assert.deepEqual(result.points.map(p=>p.y),[100,102.1,106.2]);
  assert.deepEqual(result.points.map(p=>p.terrainY),[100,101,102]);
  assert.equal(result.diagnostics.usedGpxElevationProfile,true);
  assert.ok(Math.abs(result.diagnostics.elevationGain-6.2)<1e-9);
  assert.ok(Math.abs(result.diagnostics.maxAbsGradePercent-41)<1e-9);
});

test("falls back to DEM-only profile when GPX elevations are incomplete",()=>{
  const result=alignRouteToTerrain([
    {x:0,z:0,y:12},{x:10,z:0,y:null},{x:20,z:0,y:15}
  ],(x)=>50+x*.5);
  assert.deepEqual(result.points.map(p=>p.y),[50,55,60]);
  assert.equal(result.diagnostics.usedGpxElevationProfile,false);
  assert.equal(result.diagnostics.maxAbsGpxProfileOffset,0);
});

test("rejects invalid terrain samples and duplicate route points",()=>{
  assert.throws(()=>alignRouteToTerrain([{x:0,z:0,y:1},{x:1,z:0,y:2}],()=>NaN),/non-finite elevation/);
  assert.throws(()=>alignRouteToTerrain([{x:0,z:0,y:1},{x:0,z:0,y:2}],()=>10),/duplicate/);
});
