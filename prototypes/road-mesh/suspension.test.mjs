import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn,step,lotTunes,tunes,spec,telemetry,driveForce} from './sedan.mjs';
import {makeRun} from './drive.mjs';

const flat=()=>({y:0,nx:0,ny:1,nz:0,mu:1});
const start={x:0,z:0,distance:0};
const {A,B,C}=lotTunes;
function drive(c,tune,n,input={},sample=flat){
  for(let i=0;i<n;i++)assert.ok(step(c,{tune,...input},sample));
}

test('all lot profiles peak at 230 metric hp and leave the old curve intact',()=>{
  for(const tune of [A,B,C]){
    let peak=0;
    for(let v=0;v<=75;v+=.25)peak=Math.max(peak,v*driveForce(v,tune));
    assert.ok(Math.abs(peak-169164.7125)<.01);
  }
  assert.equal(driveForce(21,tunes.C),6250);
});
test('A retains Aggressive chassis settings without suspension',()=>{
  assert.deepEqual(A,{...tunes.C,power:A.power});
  const c=spawn(start);
  drive(c,A,240,{gas:1,steer:.3});
  assert.equal(c.body,null);
});
test('four springs support the static mass on the flat and on a plane',()=>{
  for(const slope of [0,.03]){
    const c=spawn(start);
    drive(c,B,240,{},(x,z)=>({...flat(),y:slope*(x-z)}));
    assert.ok(Math.abs(c.loads.reduce((a,b)=>a+b)-spec.mass*9.81)<.01);
    assert.ok(c.body.travel.every(t=>Math.abs(t)<1e-6));
    assert.ok(Math.abs(c.body.pitch-slope)<1e-6);
  }
});
test('5 cm step compresses each corner independently, then settles',()=>{
  for(let i=0;i<4;i++){
    const c=spawn(start);
    drive(c,B,1);
    const before=[...c.loads];
    drive(c,B,1,{},(x,z)=>({...flat(),y:(x<0?2:0)+(z>0?1:0)===i ? .05 : 0}));
    assert.ok(c.loads[i]>before[i]+1000);
    assert.equal(c.body.travel[i],.05);
    assert.ok(c.loads.every((v,j)=>j===i || Math.abs(v-before[j])<.001));
    drive(c,B,360);
    assert.ok(c.body.travel.every(t=>Math.abs(t)<1e-5));
  }
});
test('droop removes tyre force and stays finite when both rear wheels lose contact',()=>{
  const c=spawn(start);
  drive(c,B,1);
  drive(c,B,1,{gas:1},x=>({...flat(),y:x<0?-.12:0}));
  assert.deepEqual(c.loads.slice(2),[0,0]);
  assert.deepEqual(c.usage.slice(2),[0,0]);
  assert.ok(c.rearOmega.every(v=>Number.isFinite(v)&&v>0));
  drive(c,B,300);
  assert.ok(c.loads.every(v=>v>0));
});
test('squat, dive and roll follow the applied force',()=>{
  const c=spawn(start);
  drive(c,B,300,{gas:1});
  assert.ok(c.body.pitch>0 && c.body.travel[2]>0);
  drive(c,B,60,{brake:1});
  assert.ok(c.body.pitch<0 && c.body.travel[0]>0);
  drive(c,B,90,{gas:.4,steer:.7});
  assert.ok(c.body.roll>0 && c.loads[0]>c.loads[1] && c.loads[2]>c.loads[3]);
});
test('C turns the inside wheel to 58 degrees with symmetric Ackermann geometry',()=>{
  for(const sign of [-1,1]){
    const run=makeRun([start],{sample:flat,collide:()=>false});
    for(let i=0;i<120;i++)run.tick({steer:sign,tune:C});
    const {angles,camber}=run.state.car.body;
    const inside=sign>0?1:0;
    assert.ok(Math.abs(angles[inside]*180/Math.PI-58*sign)<1e-5);
    assert.ok(Math.abs(angles[1-inside])<Math.abs(angles[inside]));
    assert.equal(angles[2],0);
    assert.ok(Math.abs(camber[2]*180/Math.PI-1.5)<1e-6);
  }
});
test('switches preserve drive, B and C share suspension state',()=>{
  const c=spawn(start);
  drive(c,A,240,{gas:1});
  drive(c,B,1,{gas:1});
  const body=c.body;
  drive(c,C,1,{gas:1});
  assert.equal(c.body,body);
  drive(c,A,1,{gas:1});
  assert.ok(telemetry(c).speed>7 && c.x>6 && !c.body);
});
test('alternating steer, braking and rough roads stay bounded at 120 Hz',()=>{
  const c=spawn(start);
  for(let i=0;i<3600;i++){
    const t=i/120;
    drive(c,t<15?B:C,1,{gas:.8,steer:.8*Math.sin(3*t),brake:i%300<25?.5:0},
      (x,z)=>({...flat(),y:.035*Math.sin(x*1.6)*Math.cos(z)}));
    assert.ok(c.usage.every(v=>v>=0 && v<=1.000001));
    assert.ok(c.loads.every(f=>f>=0 && f<30000));
    assert.ok(Math.abs(c.body.roll)<.2 && Math.abs(c.body.pitch)<.2);
  }
});
