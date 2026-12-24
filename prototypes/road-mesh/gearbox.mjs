// R32 RB20DET 2WD. Factory peaks, interpolated curve, estimated driveline losses.
const ratios=[0,3.321,1.902,1.308,1,.759];
const finalDrive=4.363;
const toRPM=30/Math.PI;
const clip=x=>Math.max(0,Math.min(1,x));

export function torque(rpm){
  const atPeak=215*735.49875*toRPM/6400;
  const max=27*9.80665;
  if(rpm<3200)return max*(.47+.53*clip((rpm-650)/2550));
  if(rpm<6400)return max+(atPeak-max)*(rpm-3200)/3200;
  return atPeak*6400/rpm*clip((7400-rpm)/1000);
}

export function transmission(c,input,dt,radius){
  const omega=c.rearOmega.length?Math.abs((c.rearOmega[0]+c.rearOmega[1])/2):
    Math.abs(c.vx*Math.cos(c.yaw)+c.vz*Math.sin(c.yaw))/radius;
  const rpmAt=gear=>omega*ratios[gear]*finalDrive*toRPM;
  if(!c.box){
    let gear=1;
    while(gear<5 && rpmAt(gear)>6800)gear++;
    c.box={gear,shift:0,blocked:0,rpm:650,force:0,boost:0};
  }
  const box=c.box;
  box.blocked=Math.max(0,box.blocked-dt);
  if(input.shift)box.pending=Math.sign(input.shift);
  if(c.reverse){box.gear=1;box.shift=0;box.pending=0;}
  const next=box.gear+(box.pending||0);
  if(!box.shift)box.pending=0;
  if(!box.shift && next!==box.gear && ratios[next]){
    if(next<box.gear && rpmAt(next)>7200)box.blocked=.55;
    else {
      box.gear=next;
      box.shift=.16;
      box.blocked=0;
    }
  }
  const ratio=(c.reverse?3.382:ratios[box.gear])*finalDrive;
  const shaft=omega*ratio*toRPM;
  // Automatic clutch at launch and cut during a shift, with progressive re-engagement.
  const rpm=Math.max(650+c.gas*1700,shaft);
  const clutch=clip(1-box.shift/.085);
  box.rpm=Math.min(7400,rpm);
  const demand=clip((rpm-1750)/1450)*c.gas*clutch;
  box.boost+=(demand-box.boost)*dt/(demand>box.boost ? .24 : .12);
  const lag=Math.max(0,demand-box.boost);
  box.nm=torque(rpm)*(1-.32*lag);
  box.force=box.nm*ratio*.90/radius*clutch;
  if(c.reverse)box.force=-Math.min(3700,box.force)*clip((6-omega*radius)/2);
  box.drag=clutch*clip((shaft-950)/1200)*(1-c.gas)*13*ratio/radius;
  box.shift=Math.max(0,box.shift-dt);
}
