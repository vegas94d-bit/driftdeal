import test from 'node:test';
import assert from 'node:assert/strict';
import {makeRun} from './drive.mjs';
import {lotSurface,start,poles,wear,elevation} from './parking-ground.mjs';
import {spawn} from './sedan.mjs';

const ground=lotSurface({attributes:{
  position:{array:[-84,0,-63,84,0,-63,-84,0,63,84,0,63]},
  normal:{array:[0,1,0,0,1,0,0,1,0,0,1,0]}
},index:{array:[0,2,1,1,2,3]}});

test('worn asphalt reduces grip locally and the central aisle stays flat',()=>{
  assert.equal(ground.sample(start.x,start.z).mu,1);
  assert.equal(ground.sample(0,0).mu,1);
  assert.equal(ground.sample(-32,9).mu,.85);
  assert.equal(ground.sample(34,-17).mu,.85);
  assert.equal(elevation(0,0),0);
  assert.ok(elevation(38,17)>.3 && elevation(-36,-19)<-.2);
  for(let x=-80;x<=80;x++)for(let z=-60;z<=60;z++){
    assert.ok(wear(x,z)>=0 && wear(x,z)<=1);
    assert.ok(Math.abs(elevation(x+1,z)-elevation(x,z))<.06);
    assert.ok(Math.abs(elevation(x,z+1)-elevation(x,z))<.06);
  }
});

test('each lamp base stops an incoming car and allows it to reverse away',()=>{
  for(const [x,z] of poles){
    const c=spawn({x:x-2.5,z});
    c.vx=12;
    assert.ok(ground.collide(c));
    assert.ok(c.vx<0 && c.x<x-2.6);
    c.x-=.4;
    assert.equal(ground.collide(c),false);
  }
});

test('free drive crosses the lot without a checkpoint reset and stops at the curb',()=>{
  const run=makeRun([{...start,distance:0}],ground);
  for(let i=0;i<1000;i++)run.tick({gas:1});
  const {car,hits,resets,finished}=run.state;
  assert.ok(car.z<-55 && car.z>-60 && hits>0);
  assert.equal(resets,0);
  assert.equal(finished,false);
  run.reset();
  assert.equal(run.state.car.z,start.z);
  assert.equal(run.state.car.vz,0);
});
