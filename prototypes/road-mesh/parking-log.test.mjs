import test from 'node:test';
import assert from 'node:assert/strict';
import {makeLog} from './parking-log.mjs';
import {step,spawn,lotTunes,r16} from './sedan.mjs';

test('215/50 R16 swap keeps the gear, tread speed and both CSV events between samples',async()=>{
  const c=spawn({x:0,z:0}),log=makeLog();
  c.vx=10;
  const input={tune:lotTunes.C,gas:.1};
  function run(tyre){
    step(c,{...input,tyre},()=>({y:0,ny:1,nx:0,nz:0,mu:1}));
    log.sample({car:c,hits:0},input,'C',true);
  }
  assert.ok(Math.abs(r16.radius-.3107)<1e-8);
  run(undefined);
  const gear=c.box.gear,omega=c.rearOmega[0];
  run(r16);
  assert.ok(Math.abs(c.rearOmega[0]*r16.radius-omega*.315)<.15);
  assert.equal(c.box.gear,gear);
  run(undefined);
  const rows=(await log.blob().text()).trim().split('\n');
  assert.deepEqual(rows.map(row=>row.split(',').at(-1)),['tyre','v0.11','215/50R16','v0.11']);
});

test('CSV samples at 20 Hz and retains short events across profiles and resets',async()=>{
  const log=makeLog();
  const state={car:spawn({x:0,z:0}),hits:0};
  const input={gas:.45,back:0,steer:.25,hand:false,tune:lotTunes.B};
  function tick(profile){
    input.tune=lotTunes[profile];
    step(state.car,input,()=>({y:0,ny:1,nx:0,nz:0,mu:1}));
    log.sample(state,input,profile,true);
  }
  for(let i=0;i<120;i++)tick('B');
  assert.equal(log.seconds,1);
  assert.equal((await log.blob().text()).trim().split('\n').length,21);
  tick('B');
  log.mark();
  tick('C');
  input.hand=true;
  tick('C');
  input.hand=false;
  state.hits++;
  tick('A');
  state.car=spawn({x:0,z:0});
  tick('A');
  const [header,...data]=(await log.blob().text()).trimEnd().split('\n').map(line=>line.split(','));
  assert.ok(data.every(row=>row.length===header.length));
  const rows=data.map(row=>Object.fromEntries(header.map((k,i)=>[k,row[i]])));
  assert.equal(rows.at(-4).marker,'1');
  assert.equal(rows.at(-4).profile,'C');
  assert.equal(rows.at(-4).gas_input,'0.45');
  assert.ok(+rows.at(-4).load_N_rl>0);
  assert.equal(rows.at(-3).handbrake,'1');
  assert.equal(rows.at(-2).hits,'1');
  assert.ok(Number.isFinite(parseFloat(rows.at(-2).travel_mm_fl)));
  assert.equal(rows.at(-2).gear,'1');
  assert.ok(+rows.at(-2).rpm>=650);
  for(const id of ['fl','fr','rl','rr']){
    for(const field of ['usage','lateral_N','longitudinal_N','slip_angle_deg'])
      assert.ok(Number.isFinite(parseFloat(rows[18][field+'_'+id])));
  }
  assert.equal(rows.at(-1).reset,'1');
});
