import test from "node:test";
import assert from "node:assert/strict";
import {alignRouteToTerrain} from "./terrain-analysis.mjs";

function rampRoute(offset=0,noise=()=>0){
  return Array.from({length:11},(_,i)=>({x:i*1000,z:0,y:10+.065*i*1000+offset+noise(i)}));
}
test("matching DEM and GPX produce one 6.5% grade, not a doubled profile",()=>{
  const result=alignRouteToTerrain(rampRoute(),x=>10+.065*x);
  assert.ok(result.points.every((p,i)=>Math.abs(p.y-(10+.065*i*1000))<1e-8));
  assert.ok(Math.abs(result.diagnostics.maxAbsGradePercent-6.5)<1e-8);
});
test("a constant +500m GPX datum shift is removed by median alignment",()=>{
  const result=alignRouteToTerrain(rampRoute(500),x=>10+.065*x);
  assert.ok(result.points.every((p,i)=>Math.abs(p.y-(10+.065*i*1000))<1e-8));
  assert.equal(result.diagnostics.datumOffsetMedian,-500);
  assert.ok(Math.abs(result.diagnostics.maxAbsGradePercent-6.5)<1e-8);
});
test("local trend filter limits 4m GPX noise to bounded grade variation",()=>{
  const noise=[0,4,-4,4,-4,4,-4,4,-4,4,0];
  const result=alignRouteToTerrain(rampRoute(0,i=>noise[i]),x=>10+.065*x);
  const grades=result.points.slice(1).map((p,i)=>(p.y-result.points[i].y)/1000*100);
  assert.ok(grades.every(g=>g>=5.5&&g<=7.5),String(grades));
  assert.ok(Math.abs(result.diagnostics.maxAbsGradePercent-6.5)<1);
});
test("incomplete GPX elevations fall back entirely to DEM",()=>{
  const result=alignRouteToTerrain([{x:0,z:0,y:12},{x:10,z:0,y:null},{x:20,z:0,y:15}],x=>50+x*.5);
  assert.deepEqual(result.points.map(p=>p.y),[50,55,60]);
  assert.equal(result.diagnostics.usedGpxElevationProfile,false);
});
test("reports road-ground offset and warns above threshold",()=>{
  const result=alignRouteToTerrain([{x:0,z:0,y:0},{x:10,z:0,y:20},{x:20,z:0,y:40}],()=>0,{maxRoadTerrainOffsetWarning:15});
  assert.equal(result.diagnostics.maxAbsRoadTerrainOffset,20);
  assert.equal(result.diagnostics.roadTerrainOffsetWarning,true);
});
test("rejects invalid terrain samples and duplicate route points",()=>{
  assert.throws(()=>alignRouteToTerrain([{x:0,z:0,y:1},{x:1,z:0,y:2}],()=>NaN),/non-finite elevation/);
  assert.throws(()=>alignRouteToTerrain([{x:0,z:0,y:1},{x:0,z:0,y:2}],()=>10),/duplicate/);
});
