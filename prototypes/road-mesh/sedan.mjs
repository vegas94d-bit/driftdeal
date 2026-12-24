import {rack as assistedRack,suspension} from './suspension.mjs';
import {transmission} from './gearbox.mjs';
// SI units. Heading 0 = +X, positive yaw turns right toward +Z.
export const DT=1/120;
export const spec={mass:1390,inertia:2850,front:1.26,rear:1.41,track:1.51,
  height:.51,radius:.315,wheelInertia:1.6,drive:6250,reverseForce:3700,brakes:13100};
const {mass,inertia,front,rear,track,height}=spec;
// Geometric radius as rolling approximation. Grip and stiffness are test settings.
export const r16={name:'215/50R16',width:.215,rim:.2032,radius:.2032+.215*.50,
  grip:.96,stiffness:.90};
// Equal straight-line torque. Only the lot supplies a tune, the road keeps v0.8.
const baseline={coupling:16,bias:250,reserve:.36,damping:.67};
export const tunes={
  A:{coupling:20,bias:400,reserve:.36,damping:.65},
  B:{coupling:32,bias:720,reserve:.34,damping:.62},
  C:{coupling:48,bias:1050,reserve:.31,damping:.59}
};
const lotBase={...tunes.C,suspension:true,assisted:true,rb20:true};
const grip={...lotBase,grip:true};
export const lotTunes={
  A:lotBase,
  B:grip,
  C:{...grip,progressive:true,reserve:.41,coupling:58,bias:1280}
};
const base=front+rear,g=9.81;
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const follow=(a,b,speed)=>a+clamp(b-a,-speed*DT,speed*DT);
export const wheels=[front,-rear].flatMap(x=>[-track/2,track/2].map(z=>({x,z})));

export function spawn({x,z,tx=1,tz=0}) {
  return {x,z,yaw:Math.atan2(tz,tx),vx:0,vz:0,rate:0,steer:0,gas:0,brake:0,
    reverse:false,lock:0,ax:0,az:0,spin:[0,0,0,0],rearOmega:[],rearSlip:[0,0],
    loads:[],usage:[],contacts:[],slipAngles:[],sideN:[],pushN:[]};
}

// Solve I*dω/dt = (drive - brake - Fx)*radius in tread speed units.
// Implicit tyre stiffness keeps the contact stable even near a stop.
function rearForce(c,j,v,capacity,brake,rolling,bias,tune){
  const radius=c.tyre?.radius??spec.radius;
  const tread=(c.rearOmega[j]??v/radius)*radius;
  const gain=DT*radius*radius/spec.wheelInertia;
  // Taper at high tread speed so an unloaded wheel cannot spin up indefinitely.
  const drive=c.box?c.box.force:c.reverse
    ? -spec.reverseForce*clamp((6+tread)/2,-1,1)
    : driveForce(tread);
  const throttle=tune.progressive&&!c.reverse ? c.gas*(.75+.25*c.gas) : c.gas;
  const free=tread+gain*(drive*.5+(drive?bias:0))*throttle*(1-c.lock);
  if(c.box)brake+=c.box.drag*.5*(1-c.lock);
  const ref=Math.max(2,Math.abs(v));
  const k=capacity*(tune.progressive?12:10)*(c.tyre?.stiffness??1)/ref;
  // Brake torque can hold a stopped wheel, but cannot turn it backwards.
  const hold=free/gain-clamp(-k*v,-capacity,capacity);
  const available=free-gain*clamp(hold,-brake-rolling,brake+rolling);
  const force=clamp(k*(available-v)/(1+k*gain),-capacity,capacity);
  const next=available-gain*force;
  c.rearOmega[j]=next/radius;
  c.rearSlip[j]=(next-v)/ref;
  return force;
}

export function driveForce(tread){
  const force=spec.drive*Math.min(1,21/Math.max(1,tread));
  return force*clamp((72-tread)/8,0,1);
}

export function telemetry(c) {
  const speed=Math.hypot(c.vx,c.vz);
  const a=Math.cos(c.yaw),b=Math.sin(c.yaw);
  return {speed,slip:speed<.6?0:Math.atan2(c.vz*a-c.vx*b,Math.abs(c.vx*a+c.vz*b))};
}

export function step(c,input,sample){
  const tune=input.tune??baseline;
  const tyre=input.tyre;
  const radius=tyre?.radius??spec.radius;
  if(c.tyre!==tyre){
    // Preserve tread speed on a live tyre swap.
    const ratio=(c.tyre?.radius??spec.radius)/radius;
    c.rearOmega=c.rearOmega.map(w=>w*ratio);
    c.tyre=tyre;
  }
  const co=Math.cos(c.yaw),si=Math.sin(c.yaw);
  const speed=Math.hypot(c.vx,c.vz);
  const steer=clamp(input.steer||0,-1,1);
  // Keep the rack's full range available for catching rear slip at speed.
  const slip=telemetry(c).slip;
  const catchAmount=clamp(steer*slip/.32,0,1);
  // Extra lock only while catching a large slide. Ordinary turns keep the v0.7 rack.
  const rack=.57+.22*clamp((steer*slip-.24)/.36,0,1);
  const limit=rack/(1+.075*speed*(1-catchAmount));
  c.steer=tune.assisted?assistedRack(c,steer,slip,speed,DT,front,tune.progressive):
    follow(c.steer,steer*limit,!steer?2.6:steer*c.steer<0?3:1.55+1.6*catchAmount);
  if(Boolean(input.reverse)!==c.reverse && speed<.35){
    c.reverse=Boolean(input.reverse);
    c.gas=0;
  }
  c.brake=follow(c.brake,clamp(input.brake||0,0,1),6);
  c.gas=follow(c.gas,c.brake>.03?0:clamp(input.gas||0,0,1),4);
  // Full pull in 125 ms. Restore rear grip and drive together over ~360 ms.
  c.lock=follow(c.lock,input.hand?1:0,input.hand?8:2.8);
  if(tune.rb20)transmission(c,input,DT,radius);
  else c.box=null;
  const center=sample(c.x,c.z);
  if(!center)return false;
  const normalG=g*center.ny;
  const frontShare=clamp((rear-height*c.ax/normalG)/base,.22,.78);
  const transfer=clamp(height*c.az/(track*normalG),-.42,.42);
  // Mild limited slip under power. Transfer equal and opposite forces using the previous tick.
  const [left=0,right=0]=c.rearOmega;
  const bias=clamp((right-left)*tune.coupling,-tune.bias,tune.bias);
  for(let i=0;i<4;i++){
    const {x,z}=wheels[i];
    const rx=co*x-si*z,rz=si*x+co*z;
    const contact=sample(c.x+rx,c.z+rz);
    if(!contact)return false;
    c.contacts[i]=contact;
  }
  if(tune.suspension)suspension(c,wheels,spec,DT,normalG,tune.grip);
  else c.body=null;
  let fx=0,fz=0,moment=0;
  for(let i=0;i<4;i++){
    const {x,z}=wheels[i],leading=x>0,contact=c.contacts[i];
    const rx=co*x-si*z,rz=si*x+co*z;
    const angle=c.yaw+(c.body?c.body.angles[i]:leading?c.steer:0);
    const a=Math.cos(angle),b=Math.sin(angle);
    const vx=c.vx-c.rate*rz,vz=c.vz+c.rate*rx;
    const longitudinal=a*vx+b*vz,lateral=a*vz-b*vx;
    const load=c.body?c.loads[i]:mass*normalG*(leading?frontShare:1-frontShare)*(.5-Math.sign(z)*transfer);
    const frontGrip=tune.grip?1.10:1.06;
    const limit=load*contact.mu*(leading?frontGrip:1-.55*c.lock)*(c.body?.grip[i]??1)*(tyre?.grip??1);
    const brake=(spec.brakes*c.brake*(leading?.33:.17)+(leading?0:4200*c.lock))*(spec.radius/radius);
    const rolling=contact.kind==='ground'?320:contact.kind==='gravel'?95:36;
    // Slip velocity regularisation prevents the tyre law becoming singular at rest.
    const compliance=leading?(tune.grip ? .067 : .086):.06;
    const ratio=lateral*(tyre?.stiffness??1)/(.58+Math.abs(longitudinal)*compliance);
    const fade=c.body && leading ? (tune.grip ? .10 : .14)*Math.tanh(Math.max(0,Math.abs(ratio)-1.9)*.6) : 0;
    const corner=Math.tanh(ratio)*(1-fade);
    // Reserve some lateral grip before solving drive force, then enforce the friction circle.
    const push=leading?-(brake+rolling)*Math.tanh(longitudinal/.38):
      rearForce(c,i-2,longitudinal,limit*Math.sqrt(1-tune.reserve*corner*corner),brake,rolling,i===2?bias:-bias,tune);
    const remaining=Math.sqrt(Math.max(0,limit*limit-push*push));
    const side=leading?-corner*limit:clamp(-corner*limit,-remaining,remaining);
    const scale=leading?Math.min(1,limit/Math.max(1e-8,Math.hypot(push,side))):1;
    const wx=(push*a-side*b)*scale,wz=(push*b+side*a)*scale;
    fx+=wx; fz+=wz;
    moment+=rx*wz-rz*wx;
    c.loads[i]=load;
    c.slipAngles[i]=Math.atan2(-lateral,Math.abs(longitudinal));
    c.sideN[i]=side*scale;
    c.pushN[i]=push*scale;
    c.usage[i]=limit?scale*Math.hypot(push,side)/limit:0;
    c.spin[i]+=DT*(leading?longitudinal/radius:c.rearOmega[i-2]);
  }
  // Filter the previous tyre acceleration for quasi-static weight transfer.
  c.ax+=.08*((co*fx+si*fz)/mass-c.ax);
  c.az+=.08*((co*fz-si*fx)/mass-c.az);
  c.vx+=DT*((fx-.48*speed*c.vx)/mass+normalG*center.nx);
  c.vz+=DT*((fz-.48*speed*c.vz)/mass+normalG*center.nz);
  c.rate+=DT*(moment/inertia-tune.damping*c.rate);
  if(speed<.08 && !c.gas && (c.brake>.15||c.lock>.1) && Math.abs(c.rate)<.08)
    c.vx=c.vz=c.rate=0;
  c.x+=DT*c.vx;
  c.z+=DT*c.vz;
  c.yaw+=DT*c.rate;
  return true;
}

export function fixedClock(tick){
  let pending=0;
  return seconds=>{
    pending+=clamp(seconds,0,.25);
    while(pending+1e-12>=DT){tick();pending-=DT;}
  };
}
