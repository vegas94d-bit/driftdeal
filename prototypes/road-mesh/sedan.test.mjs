import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn,step,telemetry,fixedClock,spec,DT} from './sedan.mjs';
import {makeSurface} from './contact.mjs';

const flat=()=>({nx:0,ny:1,nz:0,mu:1,kind:'road'});
const car=()=>spawn({x:0,z:0});
function run(c,n,input={},sample=flat){
  for(let i=0;i<n;i++)assert.ok(step(c,input,sample));
  return telemetry(c);
}

test('straight acceleration loads rear wheels, braking loads front and stops',()=>{
  const c=car();
  assert.ok(run(c,360,{gas:1}).speed>11);
  assert.equal(c.z,0);
  assert.ok(c.loads[2]>c.loads[0]);
  run(c,40,{brake:1});
  assert.ok(c.loads[0]>c.loads[2]);
  assert.equal(run(c,300,{brake:1}).speed,0);
  assert.equal(c.yaw,0);
});

test('mirrored steering produces mirrored yaw and transfers load to the outside',()=>{
  for(const steer of [-1,1]){
    const c=car();
    c.vx=14;
    run(c,48,{steer});
    assert.ok(c.rate*steer>0);
    assert.ok((c.loads[0]-c.loads[1])*steer>0);
    assert.ok(Math.abs(c.steer)<.32);
  }
});

test('flat coast never generates kinetic energy under steering or braking',()=>{
  const c=car();
  c.vx=25;
  const energy=()=>spec.mass*(c.vx**2+c.vz**2)+spec.inertia*c.rate**2;
  for(let i=0;i<1800;i++){
    const before=energy();
    step(c,{steer:Math.sin(i/80),hand:i%100<10,brake:i>1100?1:0},flat);
    assert.ok(energy()<=before+1e-7);
  }
});

test('handbrake duration controls angle without excessive rotation at 58 km/h',()=>{
  function turn(ticks){
    const c=car();
    c.vx=16;
    let peak=0;
    for(let i=0;i<240;i++){
      const {slip}=run(c,1,{gas:1,steer:i<48?-1:i<80?1:0,hand:i<ticks});
      peak=Math.max(peak,Math.abs(slip));
    }
    return {peak,yaw:Math.abs(c.yaw)};
  }
  const normal=turn(0),tap=turn(24),pull=turn(60);
  assert.ok(normal.peak<tap.peak && tap.peak<pull.peak);
  assert.ok(tap.peak<.16 && pull.peak>.21 && pull.yaw<.75);
});

test('handbrake initiates slip, countersteer catches it and rear grip ramps back',()=>{
  const c=car();
  run(c,300,{gas:1});
  run(c,40,{gas:1,steer:1});
  run(c,45,{gas:1,steer:1,hand:true});
  assert.equal(c.lock,1);
  run(c,20,{gas:1,steer:1});
  assert.ok(c.lock>.5 && c.lock<.7);
  run(c,10,{gas:1,steer:-.6});
  assert.ok(run(c,20,{steer:-.6}).slip<-.30);
  assert.ok(run(c,30,{steer:-.6}).slip>-.25);
  assert.equal(c.lock,0);
  assert.ok(Math.abs(run(c,180).slip)<.01);
});

test('rear wheels spin independently on split grip and reconverge on lift',()=>{
  const c=car();
  c.vx=10;
  const split=(x,z)=>({...flat(),mu:z<0?.55:1});
  run(c,48,{gas:1},split);
  assert.ok(c.rearSlip[0]>.25 && c.rearSlip[1]<.15);
  assert.ok(c.rearOmega[0]>c.rearOmega[1] && c.spin[2]>c.spin[3]);
  const before=c.rearOmega[0],angle=c.spin[2];
  run(c,1);
  assert.ok(c.rearOmega[0]>before*.8);
  assert.ok(Math.abs(c.spin[2]-angle-c.rearOmega[0]*DT)<1e-10);
  run(c,90);
  assert.ok(c.rearSlip.every(v=>Math.abs(v)<.02));
});

test('brake holds the rear wheels still, release rolls them forward without reversing',()=>{
  const c=car();
  c.vx=14;
  run(c,45,{hand:true});
  assert.ok(c.vx>10 && c.rearOmega.every(w=>Math.abs(w)<1e-8));
  assert.ok(c.rearSlip.every(s=>Math.abs(s+1)<1e-8));
  run(c,80);
  assert.ok(c.rearOmega.every(w=>w>0));
  assert.ok(c.rearSlip.every(s=>Math.abs(s)<.01));
});

test('throttle sustains more of an 18 degree slide than coasting at 40 km/h',()=>{
  function slide(gas){
    const c=car();
    c.vx=40/3.6;
    c.yaw=Math.PI/10;
    c.rate=.65;
    return -run(c,120,{gas}).slip*180/Math.PI;
  }
  const powered=slide(1);
  assert.ok(powered>6 && powered<18 && powered>slide(0)+4);
});

test('fixed steps agree at 30, 60 and 144 frames per second',()=>{
  function drive(fps){
    const c=car();
    let ticks=0;
    const frame=fixedClock(()=>step(c,{gas:1,steer:++ticks>200?.3:0},flat));
    for(let i=0;i<fps*4;i++)frame(1/fps);
    assert.equal(ticks,480);
    return c;
  }
  assert.deepEqual(drive(30),drive(144));
  assert.deepEqual(drive(60),drive(144));
});

test('uphill and lateral bank project gravity down the surface',()=>{
  const c=car();
  step(c,{},()=>({...flat(),nx:-.1,nz:.08,ny:Math.sqrt(1-.0164)}));
  assert.ok(c.vx<0 && c.vz>0);
  assert.ok(Math.abs(c.vx/c.vz+1.25)<1e-8);
});

test('mixed grip stress keeps each wheel within its friction circle',()=>{
  const c=car();
  for(let i=0;i<25000;i++){
    step(c,{gas:1,steer:Math.sin(i/83),hand:i%470<42,brake:i%733<25?1:0},
      (x,z)=>({...flat(),mu:Math.cos(z)>.2?.47:1}));
    assert.ok(c.usage.every(v=>v>=0&&v<=1.000001));
    assert.ok(c.rearOmega.every(Number.isFinite) && c.rearSlip.every(Number.isFinite));
    assert.ok(Math.hypot(c.vx,c.vz)<70 && Math.abs(c.rate)<8);
    assert.ok(Number.isFinite(c.x+c.z+c.yaw));
  }
});

test('highest triangle wins, normals interpolate, clipped void stays empty',()=>{
  const layer={positions:[0,0,0, 0,1,4, 4,0,0],indices:[0,1,2],normals:[0,1,0, 0,.8,-.6, 0,1,0]};
  const {sample}=makeSurface([{...layer,kind:'road',mu:1},
    {...layer,kind:'ground',mu:.5,positions:[0,-1,0,0,-1,8,8,-1,0]}]);
  const p=sample(1,2);
  assert.equal(p.y,.5);
  assert.equal(p.kind,'road');
  assert.ok(Math.abs(p.nz/p.ny+1/3)<1e-9);
  assert.equal(sample(4,2).mu,.5);
  assert.equal(sample(5,5),null);
});

test('barrier contact dissipates inward velocity without locking tangential travel',()=>{
  const {collide}=makeSurface([],[{points:[{x:-5,z:1},{x:5,z:1}]}]);
  const c={...car(),vx:7,vz:3,z:.2};
  assert.ok(collide(c));
  assert.ok(c.vz<0 && c.vz>-3 && c.z<.02);
  assert.ok(Math.abs(c.vx-7)<1e-10);
});

test('at 65 km/h a brief pull is recoverable and a longer slide needs countersteer',()=>{
  function attempt(counter,pull,recovery){
    const c=car();
    c.vx=18;
    run(c,36,{steer:1,gas:.55});
    run(c,pull,{steer:1,gas:.55,hand:true});
    run(c,10,{steer:1,gas:.55});
    const held=run(c,48,{steer:counter,gas:.55});
    const caught=run(c,recovery,{steer:counter,gas:.55});
    return [held.slip,caught.slip];
  }
  const [short,exit]=attempt(-1,26,36);
  assert.ok(short<-.25 && Math.abs(exit)<.15);
  assert.ok(Math.abs(attempt(0,26,36)[1])<.6);
  const [held,caught]=attempt(-1,40,48);
  assert.ok(held<-.4 && caught>-.3);
  assert.ok(attempt(0,40,48)[1]<-.7);
});

test('binary controls sustain a powered slide for 1.5 s then unwind on flat asphalt',()=>{
  const c=car();
  c.vx=15;
  for(let i=0;i<500;i++){
    // Feedback belongs to this test driver only. The car gets ordinary key states.
    const error=telemetry(c).slip+(i<330?.5:0);
    const delta=1.55*error-.33*c.rate-c.steer;
    const steer=i<83?1:Math.abs(delta)<.02?0:Math.sign(delta);
    step(c,{gas:i<330?1:0,steer,hand:i>=32&&i<77},flat);
    if(i>=120 && i<300){
      const {speed,slip}=telemetry(c);
      assert.ok(slip<-.40 && slip>-.57 && speed>7);
      assert.ok(c.steer<0 && c.lock===0);
    }
  }
  assert.ok(Math.abs(telemetry(c).slip)<.01 && Math.abs(c.rate)<.02);
});

test('reverse drives rearward on level ground with limited speed and reversed steering',()=>{
  const c=car();
  run(c,720,{reverse:true,gas:1});
  assert.ok(c.vx<-5 && c.vx>-6.1);
  assert.ok(c.spin.every(v=>v<0));
  run(c,30,{reverse:true,gas:1,steer:1});
  assert.ok(c.rate<0);
});
