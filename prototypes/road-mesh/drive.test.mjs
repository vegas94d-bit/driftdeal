import test from 'node:test';
import assert from 'node:assert/strict';
import {makeRun,chaseView,poseWheel} from './drive.mjs';
import {spec} from './sedan.mjs';
import {makeSurface} from './contact.mjs';
import {buildRoadRibbon} from './road-ribbon.mjs';

test('chase view shows the car at rest and gives more room in drift',()=>{
  const start=chaseView(0,0,16/9);
  const l=chaseView(20,-.61,16/9),r=chaseView(20,.61,16/9);
  assert.equal(l.yaw,-r.yaw);
  assert.ok(l.distance>start.distance && l.fov>start.fov);
  assert.ok(chaseView(20,.61,1).distance>r.distance);
  for(const speed of [0,8,16,32,55]){
    for(const slip of [0,.45,1.4]){
      for(const aspect of [16/9,4/3,9/16]){
        const {height,distance,yaw,fov,aimHeight,lookAhead}=chaseView(speed,slip,aspect);
        const pitch=Math.atan2(height-aimHeight,distance+lookAhead);
        const tangent=Math.tan(fov*Math.PI/360);
        for(const x of [-2.48,2.31])for(const z of [-.93,.93]){
          const d=distance+x*Math.cos(yaw)+z*Math.sin(yaw);
          const depth=d*Math.cos(pitch)+height*Math.sin(pitch);
          assert.ok(Math.abs(height*Math.cos(pitch)-d*Math.sin(pitch))<depth*tangent);
          assert.ok(Math.abs(z*Math.cos(yaw)-x*Math.sin(yaw))<depth*tangent*aspect);
        }
      }
    }
  }
});

test('C33 steering, signed travel, locked rear and road offsets are independent',()=>{
  const car={steer:.42,spin:[3,-2,0,1]};
  for(let i=0;i<4;i++){
    const rim={rotation:{}},radius=.336;
    const hub={userData:{rim,radius},position:{},rotation:{set(x,y,z){Object.assign(this,{x,y,z});}}};
    poseWheel(hub,i,car,-.012);
    assert.equal(hub.rotation.y,i<2?-.42:0);
    assert.equal(hub.rotation.z,0);
    assert.ok(Math.abs(rim.rotation.z*radius-car.spin[i]*spec.radius)<1e-10);
    assert.equal(hub.position.y,radius-.012);
  }
});

function fixture(){
  const curve={
    getPointAt:u=>({x:u*80,y:4*u,z:0}),
    getTangentAt:()=>({x:1,z:0})
  };
  const {stations,road,shoulder}=buildRoadRibbon({curve,segments:80,roadWidth:8,
    shoulderWidth:11,bankAt:()=>Math.atan(.06),sampleHeight:()=>0});
  function layer(mesh,kind,mu){
    return {...mesh,kind,mu,normals:mesh.positions.map((_,i)=>[-.05,1,.06][i%3])};
  }
  const surface=makeSurface([layer(road,'road',1),layer(shoulder,'gravel',.66)]);
  return {surface,run:makeRun(stations,surface)};
}

test('actual ribbon triangles change grip at both verges and preserve bank and rise',()=>{
  const {surface:{sample}}=fixture();
  const a=sample(16.2,-3),b=sample(16.2,3);
  assert.ok(Math.abs(a.y-b.y-.36)<1e-5);
  assert.ok(Math.abs(sample(36.2,3).y-b.y-1)<1e-5);
  assert.ok(a.nx<0 && a.nz>0);
  assert.equal(a.mu,1);
  assert.equal(sample(10,4.2).mu,.66);
  assert.equal(sample(10,-4.2).kind,'gravel');
  assert.equal(sample(10,6),null);
});

test('spawn waits for throttle, checkpoints survive a void and restart clears progress',()=>{
  const {run}=fixture();
  for(let i=0;i<600;i++)run.tick({});
  assert.equal(run.state.progress,3);
  for(let i=0;i<540;i++)run.tick({gas:1});
  assert.ok(run.state.progress>24);
  run.state.car.z=10;
  run.tick({});
  assert.equal(run.state.resets,1);
  assert.ok(run.state.progress>20);
  assert.equal(run.state.car.vx,0);
  run.reset(true);
  assert.equal(run.state.progress,3);
  assert.equal(run.state.resets,0);
});

test('finish freezes inside the final road face and permits replay',()=>{
  const {run,surface}=fixture();
  // Keep the synthetic asphalt going under the front contact beyond the finish.
  const sample=surface.sample;
  surface.sample=(x,z)=>sample(Math.min(80,x),z);
  for(let i=0;i<1100;i++)run.tick({gas:1});
  const {finished,progress,car}=run.state;
  assert.ok(finished);
  assert.equal(progress,80);
  assert.equal(sample(car.x,car.z).kind,'road');
  run.reset(true);
  assert.equal(run.state.finished,false);
});

test('S holds the brakes uphill until released, then reverses and W restores drive',()=>{
  const {run}=fixture();
  const hold=(input,n)=>{for(let i=0;i<n;i++)run.tick(input);};
  hold({gas:1},360);
  hold({back:1},420);
  const stopped=run.state.progress;
  assert.ok(stopped>15);
  assert.equal(run.state.car.vx,0);
  assert.equal(run.state.car.reverse,false);
  hold({},12);
  hold({back:1},180);
  assert.ok(run.state.car.reverse && run.state.car.vx<-2);
  assert.ok(run.state.progress<stopped-2);
  hold({gas:1},240);
  assert.ok(!run.state.car.reverse && run.state.car.vx>2);
  assert.equal(run.state.resets,0);
});

test('S starts in reverse from rest and reset disarms a held key',()=>{
  const {run}=fixture();
  for(let i=0;i<60;i++)run.tick({back:1});
  assert.ok(run.state.car.reverse && run.state.car.vx<-.8);
  run.reset();
  run.tick({back:1});
  assert.equal(run.state.car.reverse,false);
  assert.equal(run.state.car.vx,0);
});
