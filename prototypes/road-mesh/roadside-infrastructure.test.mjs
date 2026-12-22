import test from "node:test";
import assert from "node:assert/strict";
import { bendMarkers, buildRoadsideInfrastructure } from "./roadside-infrastructure.mjs";

function arcStations(count=41,radius=45){
  return Array.from({length:count},(_,i)=>{
    const a=-0.55+i*1.1/(count-1),x=radius*Math.sin(a),z=radius*(1-Math.cos(a));
    const tx=Math.cos(a),tz=Math.sin(a);
    return {x,y:12,z,tx,tz,sx:tz,sz:-tx,shoulderW:12,distance:i*radius*1.1/(count-1)};
  });
}
function straightStations(count=21){
  return Array.from({length:count},(_,i)=>({x:i*3,y:10,z:0,tx:1,tz:0,sx:0,sz:-1,shoulderW:12,distance:i*3}));
}

test("guardrails follow the outside of a tight bend, not the inside",()=>{
  const result=buildRoadsideInfrastructure({stations:arcStations(),sampleHeight:()=>0});
  assert.ok(result.rails.length>0);
  assert.ok(result.rails.every(p=>p.side===1));
  assert.ok(result.diagnostics.outerBendSamples>0);
  assert.ok(result.diagnostics.runCount>0);
});

test("exposed terrain drop can trigger a rail on a straight section",()=>{
  const result=buildRoadsideInfrastructure({
    stations:straightStations(),
    sampleHeight:(x,z)=>z < -12 ? -4 : 0,
    terrainDrop:2.2
  });
  assert.ok(result.rails.length>0);
  assert.ok(result.rails.every(p=>p.side===1));
  assert.ok(result.diagnostics.exposedSamples>0);
});

test("flat straight road does not receive unnecessary guardrails",()=>{
  const result=buildRoadsideInfrastructure({stations:straightStations(),sampleHeight:()=>0});
  assert.equal(result.rails.length,0);
  assert.equal(result.diagnostics.runCount,0);
});

test("opposite sides are grouped independently into rail runs",()=>{
  const stations=straightStations().map((p,i)=>({...p,tx:Math.cos(i*.03),tz:Math.sin(i*.03),sx:Math.sin(i*.03),sz:-Math.cos(i*.03)}));
  const result=buildRoadsideInfrastructure({stations,sampleHeight:(x,z)=>z < -2 || z > 2 ? -4 : 0,terrainDrop:2});
  assert.ok(result.diagnostics.runCount>=1);
  assert.ok(result.rails.every(p=>p.side===-1||p.side===1));
});

test("invalid station frames and parameters are rejected",()=>{
  assert.throws(()=>buildRoadsideInfrastructure({stations:[],sampleHeight:()=>0}),/at least three/);
  assert.throws(()=>buildRoadsideInfrastructure({stations:straightStations(),sampleHeight:()=>0,postSpacing:0}),/postSpacing/);
  const invalid=straightStations();invalid[3].tx=NaN;
  assert.throws(()=>buildRoadsideInfrastructure({stations:invalid,sampleHeight:()=>0}),/finite/);
});


test("sampled runs preserve explicit boundaries for rendering beams without bridging gaps",()=>{
  const result=buildRoadsideInfrastructure({
    stations:straightStations(),
    sampleHeight:(x,z)=>z < -9 ? -4 : 0,
    terrainDrop:2,
    minSegmentLength:8
  });
  assert.ok(result.runs.length>0,"fixture must produce a real exposed-drop run");
  assert.equal(result.runs.length,result.diagnostics.runCount);
  assert.ok(result.runs.every(run=>run.points.length>=2));
  assert.deepEqual(result.rails,result.runs.flatMap(run=>run.points));
  assert.ok(result.runs.every(run=>run.points.every(p=>p.runId>=0&&p.side===run.side)));
  for(const run of result.runs)
    assert.ok(run.points.slice(1).every((p,i)=>p.runId===run.points[i].runId));
});

test("radius uses the entire tangent span and beam height follows the bank",()=>{
  assert.equal(buildRoadsideInfrastructure({stations:arcStations(101,220),sampleHeight:()=>0}).rails.length,0);
  const stations=arcStations().map(p=>({...p,bank:Math.atan(.08)}));
  const {rails}=buildRoadsideInfrastructure({stations,sampleHeight:()=>0});
  assert.ok(rails.length>0);
  assert.ok(rails.every(p=>Math.abs(p.y-(12+.72+7.15*.08))<1e-6));
});

test("chevrons face sharp outer bends only, with at least twelve metres separation",()=>{
  const {runs}=buildRoadsideInfrastructure({stations:arcStations(),sampleHeight:()=>0});
  const markers=bendMarkers(runs);
  assert.ok(markers.length>=2);
  assert.ok(markers.slice(1).every((p,i)=>Math.hypot(p.x-markers[i].x,p.z-markers[i].z)>=12));
  assert.equal(bendMarkers(runs.map(run=>({...run,side:-run.side}))).length,0);
  assert.equal(bendMarkers([{points:straightStations(),side:1}]).length,0);
});
