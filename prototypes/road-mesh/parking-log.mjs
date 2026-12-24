import {DT,telemetry} from './sedan.mjs';

const header='sim_s,profile,pad_connected,reset,hits,marker,gas_input,brake_reverse_input,steer_input,handbrake,gas,brake,reverse,x_m,z_m,speed_kmh,yaw_deg,slip_deg,yaw_rate_deg_s,steer_deg,front_left_deg,front_right_deg,pitch_deg,roll_deg,rear_slip_l,rear_slip_r,'+
  ['load_N','travel_mm','mu','slip_angle_deg','lateral_N','longitudinal_N','usage'].flatMap(key=>
    ['fl','fr','rl','rr'].map(id=>key+'_'+id)).join(',')+
  ',gear,rpm,shift_request,shifting,downshift_blocked,boost_fraction,wheel_rpm_rl,wheel_rpm_rr,tyre';
const deg=x=>x*180/Math.PI;
const round=x=>Number.isFinite(x)?Math.round(x*10000)/10000:'';

export function makeLog(){
  const rows=[header+'\n'];
  let tick=0,lastCar,lastHits=0,lastProfile,marker=0,pending=false,lastHand=false,lastGear,lastTyre;
  return {
    mark(){pending=true;},
    get markers(){return marker;},
    get seconds(){return Math.floor(tick*DT);},
    blob(){return new Blob(rows,{type:'text/csv;charset=utf-8'});},
    sample({car:c,hits},input,profile,connected){
      const reset=!!lastCar && lastCar!==c;
      const hand=!!input.hand;
      const gear=c.reverse?-1:c.box?.gear;
      const event=reset || pending || hits!==lastHits || profile!==lastProfile || hand!==lastHand ||
        input.shift || gear!==lastGear || c.tyre!==lastTyre;
      if(tick++%6 && !event)return;
      const {speed,slip}=telemetry(c),b=c.body;
      const row=[tick*DT,profile,+!!connected,+reset,hits,pending?++marker:0,
        input.gas,input.back,input.steer,+hand,c.gas,c.brake,+c.reverse,
        c.x,c.z,speed*3.6,deg(c.yaw),deg(slip),deg(c.rate),deg(c.steer),
        deg(b?.angles[0]??c.steer),deg(b?.angles[1]??c.steer),deg(b?.pitch),deg(b?.roll),
        ...c.rearSlip];
      for(let i=0;i<4;i++)row.push(c.loads[i]);
      for(let i=0;i<4;i++)row.push(b?.travel[i]*1000);
      for(let i=0;i<4;i++)row.push(c.contacts[i]?.mu);
      for(const field of [c.slipAngles.map(deg),c.sideN,c.pushN,c.usage]){
        for(let i=0;i<4;i++)row.push(field[i]);
      }
      row.push(gear,c.box?.rpm,input.shift||0,+!!c.box?.shift,+!!c.box?.blocked,c.box?.boost);
      row.push(c.rearOmega[0]*30/Math.PI,c.rearOmega[1]*30/Math.PI);
      row.push(c.tyre?.name??'v0.11');
      rows.push(row.map(v=>typeof v==='string'?v:round(v)).join(',')+'\n');
      pending=false;
      lastCar=c;
      lastGear=gear;
      lastTyre=c.tyre;
      lastHits=hits;
      lastProfile=profile;
      lastHand=hand;
    }
  };
}

export function parkingLog(record,mark,save){
  let log,previous='',url,armed=true;
  function refresh(){
    if(!log)return;
    const time=log.seconds;
    const label='■ Стоп и скачать · '+Math.floor(time/60)+':'+String(time%60).padStart(2,'0');
    if(label!==previous)record.textContent=previous=label;
    const text='Метка '+log.markers+' · ○ / F';
    if(mark.textContent!==text)mark.textContent=text;
  }
  function toggle(){
    armed=false;
    if(!log){
      log=makeLog();
      previous='';
      mark.hidden=false;
      record.setAttribute('aria-pressed','true');
      refresh();
    }else{
      if(url)URL.revokeObjectURL(url);
      url=URL.createObjectURL(log.blob());
      save.href=url;
      save.download='Luna24-v011-'+new Date().toISOString().replaceAll(':','-')+'.csv';
      save.hidden=false;
      log=null;
      mark.hidden=true;
      record.textContent='● Записать заезд · L';
      record.setAttribute('aria-pressed','false');
      save.click();
    }
  }
  record.onclick=()=>{toggle();record.blur();};
  mark.onclick=()=>{log?.mark();mark.blur();};
  addEventListener('keydown',e=>{
    if(e.repeat||e.ctrlKey||e.altKey||e.metaKey)return;
    if(e.code==='KeyL')toggle();
    if(armed && (e.code==='KeyW'||e.code==='KeyS'))toggle();
    if(e.code==='KeyF')log?.mark();
  });
  addEventListener('beforeunload',e=>{
    if(log){e.preventDefault();e.returnValue=true;}
  });
  return pad=>{
    if(armed && (pad.gas||pad.back))toggle();
    if(!log)return null;
    if(pad.mark)log.mark();
    refresh();
    return log;
  };
}
