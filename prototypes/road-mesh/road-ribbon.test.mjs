import test from "node:test";
import assert from "node:assert/strict";
import { buildRoadRibbon, findPolylineIntersections } from "./road-ribbon.mjs";

function straightCurve(length=100,y=10) {
  return {
    getPointAt(u){return {x:u*length,y,z:0};},
    getTangentAt(){return {x:1,y:0,z:0};}
  };
}

test("builds separate road and shoulder meshes with stable topology",()=>{
  const r=buildRoadRibbon({curve:straightCurve(),sampleHeight:()=>0,segments:10,roadWidth:10,shoulderWidth:16});
  assert.equal(r.road.positions.length,11*2*3);
  assert.equal(r.shoulder.positions.length,11*2*3);
  assert.equal(r.road.indices.length,10*6);
  const p=r.road.positions;
  const ux=p[6]-p[0],uy=p[7]-p[1],uz=p[8]-p[2];
  const vx=p[3]-p[0],vy=p[4]-p[1],vz=p[5]-p[2];
  const normalY=uz*vx-ux*vz;
  assert.ok(normalY>0,"road triangle winding must face upward");
  assert.equal(r.diagnostics.stationCount,11);
  assert.equal(r.diagnostics.routeLength,100);
  assert.equal(r.diagnostics.finite,true);
  assert.ok(Math.abs(r.road.positions[1]-10.22)<1e-5);
  assert.ok(r.road.positions[1]>r.shoulder.positions[1]);
});

test("supports variable widths, height offsets and clamped bank profiles",()=>{
  const r=buildRoadRibbon({
    curve:straightCurve(),sampleHeight:(x,z)=>z*.1,segments:4,
    roadWidthAt:u=>8+u*4,shoulderWidthAt:u=>14+u*4,
    bankAt:()=>.5,maxBankRadians:.1,heightOffsetAt:u=>u*2
  });
  assert.equal(r.diagnostics.minRoadWidth,8);
  assert.equal(r.diagnostics.maxRoadWidth,12);
  assert.ok(r.diagnostics.maxAbsBankRadians<=.1000001);
  assert.ok(r.stations[4].y-r.stations[0].y>1.9);
  assert.equal(r.diagnostics.finite,true);
});

test("rejects invalid input and degenerate tangents",()=>{
  assert.throws(()=>buildRoadRibbon({curve:straightCurve(),sampleHeight:()=>0,segments:1}),/segments/);
  assert.throws(()=>buildRoadRibbon({curve:straightCurve(),sampleHeight:()=>0,roadWidth:12,shoulderWidth:8}),/widths/);
  assert.throws(()=>buildRoadRibbon({curve:straightCurve(),sampleHeight:()=>0,roadClearance:.1,shoulderClearance:.2}),/roadClearance/);
  assert.throws(()=>buildRoadRibbon({
    curve:{getPointAt:()=>({x:0,y:0,z:0}),getTangentAt:()=>({x:0,y:1,z:0})},
    sampleHeight:()=>0,segments:2
  }),/degenerate horizontal tangent/);
});

test("road cross-section ignores a 25-degree terrain slope and follows only bankAt",()=>{
  const slope=Math.tan(25*Math.PI/180);
  const r=buildRoadRibbon({
    curve:straightCurve(20,50),sampleHeight:(x,z)=>z*slope,
    segments:2,roadWidth:6.5,shoulderWidth:12,roadClearance:.2,shoulderClearance:.1,
    bankAt:()=>0,maxBankRadians:.14
  });
  const leftY=r.road.positions[1],rightY=r.road.positions[4];
  assert.ok(Math.abs(leftY-rightY)<1e-6,"unbanked road must remain level across its width");
  assert.ok(Math.abs(leftY-50.2)<1e-5);
  const banked=buildRoadRibbon({
    curve:straightCurve(20,50),sampleHeight:(x,z)=>z*slope,
    segments:2,roadWidth:6.5,shoulderWidth:12,roadClearance:.2,
    bankAt:()=>.5,maxBankRadians:.1
  });
  assert.ok(Math.abs(banked.diagnostics.maxAbsBankRadians-.1)<1e-9);
  assert.ok(Math.abs((banked.road.positions[4]-banked.road.positions[1])-Math.tan(.1)*6.5)<1e-5);
});

test("estimates curvature radius for a circular route",()=>{
  const radius=50;
  const circle={
    getPointAt(u){const a=u*Math.PI*2;return {x:Math.cos(a)*radius,y:5,z:Math.sin(a)*radius};},
    getTangentAt(u){const a=u*Math.PI*2;return {x:-Math.sin(a),y:0,z:Math.cos(a)};}
  };
  const r=buildRoadRibbon({curve:circle,sampleHeight:()=>0,segments:240,roadWidth:10,shoulderWidth:16});
  assert.ok(Math.abs(r.diagnostics.minEstimatedRadius-radius)<1.5);
  assert.ok(r.diagnostics.routeLength>300);
});

test("rejects non-finite terrain samples and invalid width profiles",()=>{
  assert.throws(()=>buildRoadRibbon({curve:straightCurve(),sampleHeight:()=>NaN,segments:3}),/non-finite center elevation/);
  assert.throws(()=>buildRoadRibbon({
    curve:straightCurve(),sampleHeight:()=>0,segments:3,
    roadWidthAt:u=>u>0.3&&u<0.7?0:10,shoulderWidth:16
  }),/width profiles/);
});

test("detects non-adjacent centerline self-intersections",()=>{
  const points=[[-10,-10],[10,10],[-10,10],[10,-10]];
  const crossing={
    getPointAt(u){
      const scaled=Math.min(2.999999,u*3),i=Math.floor(scaled),t=scaled-i;
      const a=points[i],b=points[i+1];
      return {x:a[0]+(b[0]-a[0])*t,y:0,z:a[1]+(b[1]-a[1])*t};
    },
    getTangentAt(u){
      const i=Math.min(2,Math.floor(Math.min(.999999,u)*3));
      const a=points[i],b=points[i+1];
      return {x:b[0]-a[0],y:0,z:b[1]-a[1]};
    }
  };
  const r=buildRoadRibbon({curve:crossing,sampleHeight:()=>0,segments:90,roadWidth:2,shoulderWidth:4});
  assert.ok(r.diagnostics.selfIntersectionCount>0);
});

test("finds crossings between independent offset boundaries",()=>{
  const a=[{x:-10,z:-10},{x:10,z:10}];
  const b=[{x:-10,z:10},{x:10,z:-10}];
  const hits=findPolylineIntersections(a,b);
  assert.equal(hits.length,1);
  assert.ok(Math.abs(hits[0].x)<1e-9);
  assert.ok(Math.abs(hits[0].z)<1e-9);
});

test("reports road grade and elevation gain/loss",()=>{
  const r=buildRoadRibbon({
    curve:straightCurve(100,0),sampleHeight:()=>0,segments:10,
    heightOffsetAt:u=>u<.5?u*20:10-(u-.5)*10
  });
  assert.ok(Math.abs(r.diagnostics.maxAbsGradePercent-20)<1e-6);
  assert.ok(r.diagnostics.elevationGain>0);
  assert.ok(r.diagnostics.elevationLoss>0);
});
