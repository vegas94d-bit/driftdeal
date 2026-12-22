import test from "node:test";
import assert from "node:assert/strict";
import {gradeTerrainCorridor,createCorridorTerrainSamples} from "./terrain-grading.mjs";

const straight=[{x:0,z:0,y:10,roadW:6.5,shoulderW:8},{x:10,z:0,y:10,roadW:6.5,shoulderW:8},{x:20,z:0,y:10,roadW:6.5,shoulderW:8}];

test("grades a synthetic cross-slope to the road foundation and keeps edge gap below 0.5m",()=>{
  const slope=Math.tan(25*Math.PI/180),samples=[];
  for(const x of [0,5,10,15,20])for(const z of [-8,-3.25,0,3.25,8])samples.push({x,z,y:50+slope*z});
  const result=gradeTerrainCorridor({samples,stations:straight.map(s=>({...s,y:50})),foundationHalfWidth:3.25});
  for(const s of result.samples.filter(p=>Math.abs(p.z)<=3.25+1e-8))assert.ok(Math.abs(s.y-49.81)<1e-7);
  for(const s of result.samples.filter(p=>Math.abs(Math.abs(p.z)-3.25)<1e-8))assert.ok(0.40<=50.22-s.y&&50.22-s.y<=0.42);
  assert.ok(result.diagnostics.maxCut>0);
  assert.ok(result.diagnostics.maxFill>0);
});

test("resolves both legs of a tight hairpin with conflicting height bounds",()=>{
  const hairpin=[
    {x:-10,z:-5,y:10,roadW:6.5},{x:0,z:-5,y:10},{x:10,z:-5,y:10},
    {x:10,z:5,y:15},{x:0,z:5,y:15},{x:-10,z:5,y:15}
  ];
  const result=gradeTerrainCorridor({samples:[{x:0,z:0,y:0}],stations:hairpin,foundationHalfWidth:3.25});
  assert.equal(result.samples[0].nearestRoadLegCount,2);
  assert.equal(result.diagnostics.conflictCount,1);
  assert.ok(result.samples[0].y<15&&result.samples[0].y>10);
});

test("reports maximum cut and fill in metres",()=>{
  const result=gradeTerrainCorridor({
    samples:[{x:5,z:0,y:20},{x:5,z:10,y:0}],
    stations:[{x:0,z:0,y:10,shoulderW:8},{x:10,z:0,y:10,shoulderW:8}],
    foundationHalfWidth:3.25
  });
  assert.ok(result.diagnostics.maxCut>0);
  assert.ok(result.diagnostics.maxFill>0);
  assert.equal(typeof result.diagnostics.maxCut,"number");
  assert.equal(typeof result.diagnostics.maxFill,"number");
});

test("generates dense corridor vertices at edges and 8–60m offsets",()=>{
  const points=createCorridorTerrainSamples(straight,{alongStep:4});
  assert.ok(points.some(p=>p.lateral===3.25));
  for(const d of [8,16,24,36,60])assert.ok(points.some(p=>Math.abs(p.lateral)===d));
  assert.ok(points.length>straight.length*10);
});

test("station lookup crosses negative grid boundaries and respects the distance limit",()=>{
  const stations=straight.map(p=>({...p,x:p.x-11,z:-.1}));
  const {samples}=gradeTerrainCorridor({stations,maxDistance:10,samples:[
    {x:0,z:.1,y:0},{x:-11,z:-10.1,y:30},{x:-11,z:-10.2,y:30}
  ]});
  assert.deepEqual(samples.map(p=>p.constrained),[true,true,false]);
  assert.equal(samples[0].y,9.81);
});
