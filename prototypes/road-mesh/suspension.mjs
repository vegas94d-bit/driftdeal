// Small angles: positive pitch lifts the nose, positive roll lifts the right side.
// Travel is relative to static ride height. Massless hubs follow the road to droop.
const rad=Math.PI/180;
const clip=(x,l)=>Math.max(-l,Math.min(l,x));

export function rack(c,stick,slip,speed,dt,front,progressive){
  const turn=stick*(progressive ? .88+.12*Math.abs(stick) : .68+.32*Math.abs(stick));
  const catchUp=Math.min(1,Math.max(0,stick*slip/.32));
  const deep=Math.min(1,Math.max(0,1-speed/5,(stick*slip-.24)/.42));
  const lock=(.57+(58*rad-.57)*deep)/(1+.075*speed*(1-catchUp));
  // Limited self-alignment towards front contact velocity when the stick is released.
  const trail=clip(slip+c.rate*front/Math.max(3,speed),.52);
  const assist=c.reverse?0:trail*.07*Math.min(1,speed/6)*(1-Math.abs(stick));
  const rate=!stick?2.9:progressive?1.85+1.05*catchUp:1.7+1.5*catchUp;
  return c.steer+clip(turn*lock+assist-c.steer,rate*dt);
}

export function suspension(c,wheels,spec,dt,gravity,grip){
  const {mass,front,rear,track,height}=spec;
  const base=front+rear,weight=mass*gravity;
  const road=c.contacts.map(p=>p.y??0);
  if(!c.body){
    const [fl,fr,rl,rr]=road;
    c.body={y:((fl+fr)*rear+(rl+rr)*front)/(2*base),
      pitch:(fl+fr-rl-rr)/(2*base),roll:(fr+rr-fl-rl)/(2*track),
      vy:0,vp:0,vr:0,road,travel:[],angles:[],camber:[],grip:[]};
  }
  const b=c.body;
  let lift=-weight,pitch=mass*height*c.ax,roll=mass*height*c.az;
  const inner=Math.abs(c.steer);
  const outer=Math.atan2(Math.sin(inner),Math.cos(inner)+track/base*Math.sin(inner));
  for(let i=0;i<4;i++){
    const {x,z}=wheels[i],side=Math.sign(z),leading=i<2;
    const rest=weight*(leading?rear:front)/(2*base);
    const stroke=leading ? .05 : .055;
    const delta=road[i]-b.y-x*b.pitch-z*b.roll;
    const velocity=clip((road[i]-b.road[i])/dt,1.8)-b.vy-x*b.vp-z*b.vr;
    const stiffness=grip?(leading?69000:59000):(leading?80000:48000);
    const spring=stiffness*delta+180000*Math.max(0,delta-stroke);
    const damper=(leading?4800:4100)*velocity;
    const load=delta < -stroke?0:Math.max(0,rest+spring+damper);
    c.loads[i]=load;
    lift+=load;
    pitch+=load*x;
    roll+=load*z;
    b.travel[i]=clip(delta,stroke);
    // 20% of the difference from parallel steering to geometric Ackermann.
    const correction=side*c.steer<0 ? .2*Math.sign(c.steer)*(inner-outer) : 0;
    const angle=leading?c.steer-correction:0;
    b.angles[i]=angle;
    const camber=-side*((leading?3.5:1.5)*rad+.26*b.travel[i])+7*rad*Math.sin(angle);
    b.camber[i]=camber;
    const roadRoll=leading?(road[1]-road[0])/track:(road[3]-road[2])/track;
    const tilt=camber+(roadRoll-b.roll)*Math.cos(angle)+b.pitch*Math.sin(angle);
    b.grip[i]=Math.max(.82,1-.045*(load/rest-1)-1.4*tilt*tilt);
  }
  b.road=road;
  b.vy+=dt*lift/mass;
  b.vp+=dt*pitch/2350;
  b.vr+=dt*roll/625;
  b.y+=dt*b.vy;
  b.pitch+=dt*b.vp;
  b.roll+=dt*b.vr;
}
