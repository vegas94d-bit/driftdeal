import {makeSurface} from './contact.mjs';
import {spawn,step,telemetry,fixedClock,spec,wheels} from './sedan.mjs';

export function makeRun(stations, surface) {
  const end=stations.at(-1),start=stations.findIndex(s=>s.distance>=2.4);
  let backHeld=false;
  let car,checkpoint,progress,finished,hits,resets,parked;
  function reset(restart=false){
    if(restart){
      checkpoint=Math.max(0,Math.min(start,stations.length-2));
      hits=resets=0;
    }else resets++;
    car=spawn(stations[checkpoint]);
    progress=stations[checkpoint].distance;
    finished=false;
    parked=true;
  }
  reset(true);
  function tick(input){
    if(finished)return;
    // Only a fresh S press near rest selects reverse. Holding the brake stays a brake.
    const back=Boolean(input.back);
    const stopped=Math.hypot(car.vx,car.vz)<.35;
    let reverse=car.reverse;
    if(input.gas && stopped)reverse=false;
    else if(back && !backHeld && !input.gas && stopped)reverse=true;
    backHeld=back;
    if(input.gas || reverse)parked=false;
    if(parked)return;
    const oldX=car.x,oldZ=car.z;
    const braking=reverse?input.gas:back;
    const pedals={...input,reverse,gas:reverse?Number(back):input.gas,
      brake:braking?1:input.brake};
    if(!step(car,pedals,surface.sample))return reset();
    if(surface.collide(car))hits++;
    const p=surface.sample(car.x,car.z);
    if(!p||p.ny<.7)return reset();
    const along=(car.x-end.x)*end.tx+(car.z-end.z)*end.tz;
    const across=(car.x-end.x)*end.sx+(car.z-end.z)*end.sz;
    if(along>=0 && Math.abs(across)<end.roadW/2 && progress>end.distance-6){
      // Stop at the crossing, just inside the last pair of rendered triangles.
      const before=(oldX-end.x)*end.tx+(oldZ-end.z)*end.tz;
      const t=Math.max(0,Math.min(1,(-.01-before)/(along-before||1)));
      car.x=oldX+t*(car.x-oldX);
      car.z=oldZ+t*(car.z-oldZ);
      finished=true;
      progress=end.distance;
      return;
    }
    let nearest=Infinity,index=0;
    for(let i=0;i<stations.length;i++){
      const s=stations[i],d=(car.x-s.x)**2+(car.z-s.z)**2;
      if(d<nearest){nearest=d;index=i;}
    }
    const s=stations[index];
    const lateral=(car.x-s.x)*s.sx+(car.z-s.z)*s.sz;
    if(Math.abs(lateral)>10 || nearest>144)return reset();
    progress=s.distance+(car.x-s.x)*s.tx+(car.z-s.z)*s.tz;
    if(p.kind==='road' && Math.abs(lateral)<1.9 && Math.abs(telemetry(car).slip)<.15 &&
       Math.cos(car.yaw)*s.tx+Math.sin(car.yaw)*s.tz>.93 &&
       s.distance>stations[checkpoint].distance+20 && s.distance<end.distance-12)checkpoint=index;
  }
  return {reset,tick,get state(){return {car,progress,finished,hits,resets};}};
}

function sedan(T){
  const root=new T.Group();
  function box(x,y,z,l,h,w,color){
    const part=new T.Mesh(new T.BoxGeometry(l,h,w),new T.MeshStandardMaterial({color}));
    part.position.set(x,y,z);
    part.receiveShadow=true;
    root.add(part);
  }
  box(0,.61,0,4.52,.62,1.76,0x537186);
  box(-.15,1.13,0,2.38,.49,1.55,0x1e303c);
  box(-.18,1.4,0,2.22,.08,1.59,0x638497);
  box(-2.28,.45,0,.09,.16,1.78,0x22272b);
  for(const z of [-.57,.57]){
    box(-2.27,.77,z,.04,.16,.53,0xe33125);
    box(2.27,.74,z,.04,.18,.51,0xffecc4);
  }
  const tyres=wheels.map(({x,z})=>{
    const hub=new T.Group();
    hub.position.set(x,spec.radius,z);
    const tyre=new T.Mesh(new T.CylinderGeometry(spec.radius,spec.radius,.28,20),
      new T.MeshStandardMaterial({color:0x16181a}));
    tyre.rotation.x=Math.PI/2;
    const spoke=new T.Mesh(new T.BoxGeometry(.38,.07,.29),new T.MeshStandardMaterial({color:0xb8bec3}));
    hub.add(tyre,spoke);
    root.add(hub);
    return hub;
  });
  return {root,tyres};
}

export function createDrive(T,scene,camera,light){
  const {root,tyres}=sedan(T);
  root.visible=false;
  scene.add(root);
  const keys=new Set(),hud=document.getElementById('telemetry'),status=document.getElementById('race');
  let active=false,inside=false,run,surface,advance,last,fps=0,total;
  const down=code=>Number(keys.has(code));
  addEventListener('keydown',e=>{
    if(!active)return;
    if(['Space','KeyW','KeyS','KeyA','KeyD','KeyR','KeyC','KeyH'].includes(e.code))e.preventDefault();
    if(e.repeat)return;
    keys.add(e.code);
    if(e.code==='KeyR')run.reset(run.state.finished||e.shiftKey);
    if(e.code==='KeyC')inside=!inside;
    if(e.code==='KeyH')hud.hidden=!hud.hidden;
  });
  addEventListener('keyup',e=>keys.delete(e.code));
  addEventListener('blur',()=>keys.clear());

  function enter(stations,road,shoulder,terrain,runs){
    const layers=[[road,'road',1],[shoulder,'gravel',.66],[terrain,'ground',.44]]
      .map(([mesh,kind,mu])=>({kind,mu,positions:mesh.geometry.attributes.position.array,
        normals:mesh.geometry.attributes.normal.array,indices:mesh.geometry.index.array}));
    surface=makeSurface(layers,runs);
    run=makeRun(stations,surface);
    total=stations.at(-1).distance;
    active=true;
    last=performance.now();
    advance=fixedClock(()=>run.tick({gas:down('KeyW'),back:down('KeyS'),
      steer:down('KeyD')-down('KeyA'),hand:down('Space')}));
    document.body.classList.add('racing');
    frame(last);
  }
  function exit(){
    active=false;
    root.visible=false;
    keys.clear();
    document.body.classList.remove('racing');
  }
  function frame(time){
    if(!active||!Number.isFinite(time))return;
    const dt=(time-last)/1000;
    last=time;
    if(dt>0)fps=fps?fps*.92+.08/dt:1/dt;
    advance(dt);
    const {car:c,progress,finished,hits,resets}=run.state;
    const {speed,slip}=telemetry(c);
    const p=surface.sample(c.x,c.z);
    const up=new T.Vector3(p.nx,p.ny,p.nz);
    const forward=new T.Vector3(Math.cos(c.yaw),0,Math.sin(c.yaw));
    forward.y=-forward.dot(up)/up.y;
    forward.normalize();
    const right=new T.Vector3().crossVectors(forward,up);
    root.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(forward,up,right));
    root.position.set(c.x,p.y,c.z);
    root.visible=!inside;
    tyres.forEach((wheel,i)=>{
      wheel.rotation.set(0,i<2?-c.steer:0,-c.spin[i],'YXZ');
      const {x,z}=wheels[i];
      const q=root.localToWorld(new T.Vector3(x,0,z));
      const contact=surface.sample(q.x,q.z);
      wheel.position.y=spec.radius+(contact?contact.y-q.y:0);
    });
    camera.position.copy(root.position).addScaledVector(forward,inside?.32:-6.6)
      .addScaledVector(up,inside?1.22:3.05);
    if(inside)camera.position.addScaledVector(right,-.34);
    const target=root.position.clone().addScaledVector(forward,inside?18:9).addScaledVector(up,.77);
    camera.up.copy(up);
    camera.lookAt(target);
    if(light.target.position.distanceTo(target)>12){
      light.target.position.copy(target);
      light.position.copy(target).add(new T.Vector3(-85,64,36));
      light.shadow.needsUpdate=true;
    }
    const deg=n=>(n*180/Math.PI).toFixed(1);
    const pct=n=>Math.round(100*n)+'%';
    status.innerText=finished?'Финиш · R — повтор':(c.reverse?'R · ':'D · ')+Math.round(speed*3.6)+' км/ч   ·   '+Math.round(progress)+' / '+Math.round(total)+' м';
    hud.innerText=[
      'Занос '+deg(slip)+'°    Рыскание '+deg(c.rate)+'°/с',
      'Газ '+pct(c.gas)+'    Тормоз '+pct(c.brake),
      'Руль '+deg(c.steer)+'°    Ручник '+pct(c.lock),
      ({road:'Асфальт',gravel:'Обочина',ground:'Грунт'})[p.kind]+'    μ '+p.mu.toFixed(2)+'    '+Math.round(fps)+' FPS',
      'Контакты '+hits+'    Возвраты '+resets
    ].join('\n');
    hud.dataset.pose=JSON.stringify({x:c.x,z:c.z,yaw:c.yaw,rate:c.rate,steer:c.steer,
      reverse:c.reverse,speed,slip,progress,finished,hits,resets,fps,kind:p.kind,y:p.y});
  }
  return {enter,exit,frame,get active(){return active;}};
}
