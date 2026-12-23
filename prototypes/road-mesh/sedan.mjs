// SI units. Heading 0 = +X, positive yaw turns right toward +Z.
export const DT=1/120;
export const spec={mass:1390,inertia:2850,front:1.26,rear:1.41,track:1.51,
  height:.51,radius:.315,drive:6100,reverseForce:3700,brakes:13100};
const {mass,inertia,front,rear,track,height,radius}=spec;
const base=front+rear,g=9.81;
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const follow=(a,b,speed)=>a+clamp(b-a,-speed*DT,speed*DT);
export const wheels=[front,-rear].flatMap(x=>[-track/2,track/2].map(z=>({x,z})));

export function spawn({x,z,tx=1,tz=0}) {
  return {x,z,yaw:Math.atan2(tz,tx),vx:0,vz:0,rate:0,steer:0,gas:0,brake:0,
    reverse:false,lock:0,ax:0,az:0,spin:[0,0,0,0],loads:[],usage:[],contacts:[]};
}

export function telemetry(c) {
  const speed=Math.hypot(c.vx,c.vz);
  const a=Math.cos(c.yaw),b=Math.sin(c.yaw);
  return {speed,slip:speed<.6?0:Math.atan2(c.vz*a-c.vx*b,Math.abs(c.vx*a+c.vz*b))};
}

export function step(c,input,sample){
  const co=Math.cos(c.yaw),si=Math.sin(c.yaw);
  const speed=Math.hypot(c.vx,c.vz);
  const steer=clamp(input.steer||0,-1,1);
  // Keep the rack's full range available for catching rear slip at speed.
  const slip=telemetry(c).slip;
  const catchAmount=clamp(steer*slip/.32,0,1);
  const limit=.57/(1+.075*speed*(1-catchAmount));
  c.steer=follow(c.steer,steer*limit,!steer?2.6:steer*c.steer<0?3:1.55+catchAmount);
  if(Boolean(input.reverse)!==c.reverse && speed<.35){
    c.reverse=Boolean(input.reverse);
    c.gas=0;
  }
  c.brake=follow(c.brake,clamp(input.brake||0,0,1),6);
  c.gas=follow(c.gas,c.brake>.03?0:clamp(input.gas||0,0,1),4);
  // Full pull in 125 ms. Restore rear grip and drive together over ~360 ms.
  c.lock=follow(c.lock,input.hand?1:0,input.hand?8:2.8);
  const center=sample(c.x,c.z);
  if(!center)return false;
  const normalG=g*center.ny;
  const frontShare=clamp((rear-height*c.ax/normalG)/base,.22,.78);
  const transfer=clamp(height*c.az/(track*normalG),-.42,.42);
  let fx=0,fz=0,moment=0;
  for(let i=0;i<4;i++){
    const {x,z}=wheels[i],leading=x>0;
    const rx=co*x-si*z,rz=si*x+co*z;
    const contact=sample(c.x+rx,c.z+rz);
    if(!contact)return false;
    c.contacts[i]=contact;
    const angle=c.yaw+(leading?c.steer:0);
    const a=Math.cos(angle),b=Math.sin(angle);
    const vx=c.vx-c.rate*rz,vz=c.vz+c.rate*rx;
    const longitudinal=a*vx+b*vz,lateral=a*vz-b*vx;
    const load=mass*normalG*(leading?frontShare:1-frontShare)*(.5-Math.sign(z)*transfer);
    const limit=load*contact.mu*(leading?1.06:1-.45*c.lock);
    const thrust=c.reverse
      ? -spec.reverseForce*clamp((6+longitudinal)/2,-1,1)
      : spec.drive*Math.min(1,21/Math.max(1,speed));
    const drive=leading?0:thrust*.5*c.gas*(1-c.lock);
    const brake=spec.brakes*c.brake*(leading?.33:.17)+(leading?0:4200*c.lock);
    const rolling=contact.kind==='ground'?320:contact.kind==='gravel'?95:36;
    const push=drive-(brake+rolling)*Math.tanh(longitudinal/.38);
    // Slip velocity regularisation prevents the tyre law becoming singular at rest.
    const side=-limit*Math.tanh(lateral/(.58+Math.abs(longitudinal)*(leading?.086:.094)));
    const scale=Math.min(1,limit/Math.max(1e-8,Math.hypot(push,side)));
    const wx=(push*a-side*b)*scale,wz=(push*b+side*a)*scale;
    fx+=wx; fz+=wz;
    moment+=rx*wz-rz*wx;
    c.loads[i]=load;
    c.usage[i]=scale*Math.hypot(push,side)/limit;
    c.spin[i]+=longitudinal*DT/radius*(leading?1:1-c.lock);
  }
  // Filter the previous tyre acceleration for quasi-static weight transfer.
  c.ax+=.08*((co*fx+si*fz)/mass-c.ax);
  c.az+=.08*((co*fz-si*fx)/mass-c.az);
  c.vx+=DT*((fx-.48*speed*c.vx)/mass+normalG*center.nx);
  c.vz+=DT*((fz-.48*speed*c.vz)/mass+normalG*center.nz);
  c.rate+=DT*(moment/inertia-.67*c.rate);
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
