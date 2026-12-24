import test from 'node:test';
import assert from 'node:assert/strict';
import {torque} from './gearbox.mjs';
import {lotTunes,spawn,step,telemetry} from './sedan.mjs';
import {gamepadReader} from './parking-controls.mjs';
const flat=()=>({nx:0,ny:1,nz:0,mu:1,y:0});
const car=()=>spawn({x:0,z:0});
const tick=(c,shift=0,tune=lotTunes.C)=>step(c,{gas:1,shift,tune},flat);

test('stock crankshaft peaks and fuel cut',()=>{
  let power=0,moment=0;
  for(let n=650;n<=7500;n++){
    power=Math.max(power,torque(n)*n*Math.PI/30);
    moment=Math.max(moment,torque(n));
  }
  assert.equal(moment,torque(3200));
  assert.ok(Math.abs(moment-264.78)<.01);
  assert.ok(Math.abs(power/735.49875-215)<.001);
  assert.ok(Math.abs(torque(6400)*6400*Math.PI/30-power)<.01);
  assert.equal(torque(7400),0);
});
test('shoulders shift once, circle alone marks',()=>{
  const read=gamepadReader(),buttons=Array.from({length:17},()=>({value:0}));
  const pad={index:0,buttons,axes:[0],mapping:'standard',connected:true};
  for(const [key,shift] of [[5,1],[4,-1],[1,0]]){
    buttons[key].value=1;
    const event=read([pad]);
    assert.equal(event.shift,shift);
    assert.equal(event.mark,key===1);
    const held=read([pad]);
    assert.equal(held.shift,0);
    assert.equal(held.mark,false);
    buttons[key].value=0;
    read([pad]);
  }
});
test('upshift interrupts torque and reduces RPM, unsafe downshift is blocked',()=>{
  const c=car();
  c.vx=12;
  tick(c);
  const old=c.box.rpm;
  tick(c,1);
  assert.equal(c.box.gear,2);
  assert.equal(c.box.force,0);
  assert.ok(c.box.rpm<old);
  for(let i=0;i<30;i++)tick(c);
  assert.ok(c.box.force>0);
  c.rearOmega=[65,65];
  tick(c,-1);
  assert.equal(c.box.gear,2);
  assert.ok(c.box.blocked>0);
  c.rearOmega=[30,30];
  tick(c,-1);
  assert.equal(c.box.gear,1);
});
test('a fast second press waits for the clutch instead of disappearing',()=>{
  const c=car();
  tick(c,1);
  tick(c,1);
  assert.equal(c.box.gear,2);
  for(let i=0;i<30;i++)tick(c);
  assert.equal(c.box.gear,3);
});
test('all five gears survive profile switches, reverse remains available',()=>{
  const c=car();
  for(let i=0;i<5;i++){
    tick(c,1);
    for(let j=0;j<25;j++)tick(c,0,lotTunes.A);
  }
  assert.equal(c.box.gear,5);
  assert.ok(telemetry(c).speed>0);
  const r=car();
  for(let j=0;j<120;j++)step(r,{reverse:true,gas:.6,tune:lotTunes.B},flat);
  assert.ok(r.vx<0 && r.reverse);
});
test('grip and simcade reduce the turn radius for the same partial stick input',()=>{
  const rates=Object.values(lotTunes).map(tune=>{
    const c=car();
    c.vx=40/3.6;
    for(let i=0;i<120;i++)step(c,{steer:.4,gas:.1,tune},flat);
    assert.ok(c.usage.every(v=>v>=0&&v<=1.00001));
    assert.ok(c.sideN[0]>0 && c.slipAngles[0]>0);
    return c.rate;
  });
  assert.ok(rates[2]>rates[1] && rates[1]>rates[0]);
});
