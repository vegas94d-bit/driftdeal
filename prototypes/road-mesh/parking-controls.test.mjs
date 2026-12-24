import test from 'node:test';
import assert from 'node:assert/strict';
import {gamepadReader,soundLevels} from './parking-controls.mjs';
import {spawn,step,telemetry,tunes} from './sedan.mjs';
import {makeRun} from './drive.mjs';

const flat=()=>({nx:0,ny:1,nz:0,mu:1});
const start={x:0,z:0,distance:0};
test('standard pad has analog pedals, dead zone and one change per press',()=>{
  const read=gamepadReader();
  const buttons=Array.from({length:17},()=>({value:0}));
  const pad={index:1,connected:true,mapping:'standard',axes:[.08],buttons};
  buttons[6].value=.37;
  buttons[7].value=.62;
  buttons[15].value=1;
  const first=read([null,pad]);
  assert.equal(first.gas,.62);
  assert.equal(first.back,.37);
  assert.equal(first.steer,0);
  assert.equal(first.change,1);
  pad.axes[0]=-.545;
  const next=read([pad]);
  assert.equal(next.change,0);
  assert.ok(Math.abs(next.steer+.5)<1e-6);
  assert.deepEqual(read([]),{});
  assert.equal(read([pad]).change,1);
  pad.mapping='';
  assert.deepEqual(read([pad]),{});
});
test('partial pedal pressure reaches throttle, brake and reverse',()=>{
  const run=makeRun([start],{sample:flat,collide:()=>false});
  for(let i=0;i<100;i++)run.tick({gas:.4});
  assert.equal(run.state.car.gas,.4);
  for(let i=0;i<10;i++)run.tick({back:.35});
  assert.equal(run.state.car.brake,.35);
  run.reset(true);
  run.tick({});
  for(let i=0;i<20;i++)run.tick({back:.4});
  assert.equal(run.state.car.gas,.4);
  assert.ok(run.state.car.reverse && run.state.car.vx<0);
});
test('A, B, C preserve straight acceleration and progressively sustain slip',()=>{
  const speeds=[],angles=[];
  for(const tune of [undefined,tunes.A,tunes.B,tunes.C]){
    const straight=spawn(start),slide=spawn(start);
    Object.assign(slide,{vx:40/3.6,yaw:Math.PI/10,rate:.65});
    for(let i=0;i<360;i++)step(straight,{gas:1,tune},flat);
    for(let i=0;i<120;i++)step(slide,{gas:1,tune},flat);
    speeds.push(straight.vx);
    angles.push(-telemetry(slide).slip);
  }
  assert.ok(speeds.every(v=>v>10 && Math.abs(v-speeds[0])<1e-6));
  assert.ok(angles.every((a,i)=>!i || a>angles[i-1]));
});
test('tyres are silent at rest and respond to wheelspin',()=>{
  const car=spawn(start),idle=soundLevels(car);
  assert.equal(idle.skid,0);
  Object.assign(car,{vx:12,gas:.6,rearOmega:[65,65],rearSlip:[.7,.7]});
  const rev=soundLevels(car);
  assert.ok(rev.pitch>idle.pitch && rev.motor>idle.motor && rev.skid>0);
});
