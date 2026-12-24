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
    const back=Number(input.back||0);
    const stopped=Math.hypot(car.vx,car.vz)<.35;
    let reverse=car.reverse;
    if(input.gas && stopped)reverse=false;
    else if(back && !backHeld && !input.gas && stopped)reverse=true;
    backHeld=Boolean(back);
    if(input.gas || reverse)parked=false;
    if(parked){
      // The level lot permits steering and inspecting the new suspension before launch.
      if(input.tune?.suspension)step(car,{...input,brake:0},surface.sample);
      else if(car.body){car.body=null;car.steer=0;car.loads=[];}
      return;
    }
    const oldX=car.x,oldZ=car.z;
    const braking=reverse?input.gas:back;
    const pedals={...input,reverse,gas:reverse?back:input.gas,
      brake:braking||input.brake};
    if(!step(car,pedals,surface.sample))return reset();
    if(surface.collide(car))hits++;
    const p=surface.sample(car.x,car.z);
    if(!p||p.ny<.7)return reset();
    // A single spawn point is a free-drive area without a route or finish.
    if(stations.length===1)return;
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

// Follow a fraction of the velocity heading so the outside rear quarter
// stays visible through a drift. Leave extra room on narrower screens.
export function chaseView(speed,slip,aspect){
  const pace=Math.min(1,speed/32);
  const yaw=Math.max(-.55,Math.min(.55,slip*.74))*Math.min(1,speed/6);
  const fov=48+pace*5;
  const distance=5.72+.58*pace+.46*Math.abs(yaw)+
    Math.max(0,1.55/Math.max(.45,aspect)-1)*2.65;
  return {yaw,fov,distance,height:1.75+.42*pace,aimHeight:.46,lookAhead:2.4};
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

// C33 v0.6 has one mesh per wheel. Keep the tread shoulder and resize the
// rim and sidewall separately in the mesh's local XY plane, without touching the GLB.
function fitTyre(data,tyre){
  const {rim}=data;
  if(!tyre){
    if(data.stockGeometry)rim.geometry=data.stockGeometry;
    return;
  }
  if(!data.smallGeometry){
    data.stockGeometry=rim.geometry;
    const geometry=data.smallGeometry=rim.geometry.clone();
    const p=geometry.attributes.position;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),r=Math.hypot(x,y);
      const k=r<=.251?tyre.rim/.251:
        (tyre.rim+(r-.251)*(tyre.radius-tyre.rim)/(.330118-.251))/r;
      p.setXYZ(i,x*k,y*k,p.getZ(i)*tyre.width/.24511);
    }
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
  }
  rim.geometry=data.smallGeometry;
}

export function poseWheel(wheel,i,car,roadOffset){
  const {rim,radius}=wheel.userData;
  const b=car.body;
  const steer=b?-b.angles[i]:i<2?-car.steer:0;
  if(rim){
    // The C33 pivot already carries camber before its 180-degree model rotation.
    const authored=-Math.sign(wheels[i].z)*.112;
    wheel.rotation.set(b?b.camber[i]-authored:0,steer,0,'YXZ');
    // Local +Z points left after the model's half-turn. Preserve authored camber.
    fitTyre(wheel.userData,car.tyre);
    const data=wheel.userData;
    const scale=car.tyre?1:spec.radius/radius;
    if(data.car!==car){
      data.car=car;
      data.phase=0;
    }else if(data.scale!==scale){
      data.phase+=data.lastSpin*(data.scale-scale);
    }
    data.lastSpin=car.spin[i];
    data.scale=scale;
    rim.rotation.z=car.spin[i]*scale+data.phase;
  }else{
    const camber=-Math.sign(wheels[i].z)*(i<2?.064:.052);
    wheel.rotation.set(b?b.camber[i]:camber,steer,-car.spin[i],'YXZ');
  }
  wheel.position.y=(car.tyre?.radius??radius??(spec.radius+.005))+roadOffset;
}

export function createDrive(T,scene,camera,light){
  const {root,tyres}=sedan(T);
  root.visible=false;
  scene.add(root);
  const keys=new Set(),hud=document.getElementById('telemetry'),status=document.getElementById('race');
  let active=false,inside=false,run,surface,advance,last,fps=0,total,orbit=0;
  const down=code=>Number(keys.has(code));
  let pad=null,pendingShift=0;
  addEventListener('keydown',e=>{
    if(!active)return;
    if(['Space','KeyW','KeyS','KeyA','KeyD','KeyR','KeyC','KeyH'].includes(e.code))e.preventDefault();
    if(e.repeat)return;
    keys.add(e.code);
    if(pad?.tune?.rb20 && !e.ctrlKey && !e.altKey){
      if(e.code==='KeyE')pendingShift=1;
      if(e.code==='KeyQ')pendingShift=-1;
    }
    if(e.code==='KeyR')run.reset(run.state.finished||e.shiftKey);
    if(e.code==='KeyC')inside=!inside;
    if(e.code==='KeyH')hud.hidden=!hud.hidden;
  });
  addEventListener('keyup',e=>keys.delete(e.code));
  addEventListener('blur',()=>{keys.clear();pendingShift=0;});

  function enter(stations,road,shoulder,terrain,runs){
    const layers=[[road,'road',1],[shoulder,'gravel',.66],[terrain,'ground',.44]]
      .map(([mesh,kind,mu])=>({kind,mu,positions:mesh.geometry.attributes.position.array,
        normals:mesh.geometry.attributes.normal.array,indices:mesh.geometry.index.array}));
    start(stations,makeSurface(layers,runs));
  }
  function start(stations,ground){
    surface=ground;
    run=makeRun(stations,surface);
    orbit=0;
    total=stations.at(-1).distance;
    active=true;
    last=performance.now();
    advance=fixedClock(()=>{
      const input={gas:down('KeyW')||pad?.gas||0,back:down('KeyS')||pad?.back||0,
        steer:(down('KeyD')-down('KeyA'))||pad?.steer||0,hand:down('Space')||pad?.hand,
        shift:pendingShift,tune:pad?.tune,tyre:pad?.tyre};
      pendingShift=0;
      run.tick(input);
      pad?.log?.sample(run.state,input,pad.profile,pad.connected);
    });
    document.body.classList.add('racing');
    frame(last);
  }
  function exit(){
    active=false;
    root.visible=false;
    keys.clear();
    document.body.classList.remove('racing');
  }
  function frame(time,controls=null){
    if(!active||!Number.isFinite(time))return;
    pad=controls;
    if(pad?.shift)pendingShift=pad.shift;
    if(pad?.reset)run.reset(true);
    if(pad?.camera)inside=!inside;
    if(pad?.hud)hud.hidden=!hud.hidden;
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
    const view=chaseView(speed,slip,camera.aspect);
    orbit+=(view.yaw-orbit)*(1-Math.exp(-7*Math.max(0,dt)));
    const heading=inside?forward:forward.clone().multiplyScalar(Math.cos(orbit)).addScaledVector(right,Math.sin(orbit));
    const fov=inside?68:view.fov;
    if(Math.abs(camera.fov-fov)>.01){
      camera.fov=fov;
      camera.updateProjectionMatrix();
    }
    camera.position.copy(root.position).addScaledVector(heading,inside?.32:-view.distance)
      .addScaledVector(up,inside?1.22:view.height);
    if(inside)camera.position.addScaledVector(right,-.34);
    const target=root.position.clone().addScaledVector(heading,inside?18:view.lookAhead).addScaledVector(up,inside?.77:view.aimHeight);
    camera.up.copy(up);
    camera.lookAt(target);
    // Keep the chase camera and contact shadow on the road frame.
    const b=c.body;
    const shadow=root.children.find(child=>child.geometry?.type==='PlaneGeometry');
    if(b){
      const roadRotation=root.quaternion.clone();
      root.rotation.set(-b.roll,-c.yaw,b.pitch,'YZX');
      const drop=c.tyre ? .330118-c.tyre.radius : 0;
      root.position.y=b.y-drop;
      if(shadow){
        shadow.quaternion.copy(root.quaternion).invert().multiply(roadRotation);
        shadow.rotateX(-Math.PI/2);
        shadow.position.y=p.y-root.position.y+.038;
      }
    }else if(shadow){
      shadow.rotation.set(-Math.PI/2,0,0);
      shadow.position.y=.038;
    }
    tyres.forEach((wheel,i)=>{
      const {x,z}=wheel.position;
      const q=root.localToWorld(new T.Vector3(x,0,z));
      const contact=surface.sample(q.x,q.z);
      const offset=contact?contact.y-q.y-(b?b.y-root.position.y:0):0;
      const stroke=i<2 ? .05 : .055;
      poseWheel(wheel,i,c,b?Math.max(-stroke,Math.min(stroke,offset)):offset);
    });
    if(light.target.position.distanceTo(target)>12){
      light.target.position.copy(target);
      light.position.copy(target).add(new T.Vector3(-85,64,36));
      light.shadow.needsUpdate=true;
    }
    const deg=n=>(n*180/Math.PI).toFixed(1);
    const pct=n=>Math.round(100*n)+'%';
    const distance=total?'   ·   '+Math.round(progress)+' / '+Math.round(total)+' м':'';
    const gear=c.reverse?'R':c.box?.gear??'D';
    status.innerText=finished?'Финиш · R — повтор':gear+' · '+Math.round(speed*3.6)+' км/ч'+distance;
    hud.innerText=[
      'Занос '+deg(slip)+'°    Рыскание '+deg(c.rate)+'°/с',
      'Газ '+pct(c.gas)+'    Тормоз '+pct(c.brake),
      'Руль '+deg(c.steer)+'°    Ручник '+pct(c.lock),
      'Скольжение ЗЛ '+pct(c.rearSlip[0])+'   ЗП '+pct(c.rearSlip[1]),
      ...(c.box?['Увод °  '+c.slipAngles.map(deg).join('  '),
        'Боковая Н  '+c.sideN.map(Math.round).join('  '),
        'Сцепление  '+c.usage.map(pct).join('  ')]:[]),
      ...(b?['ПЛ / ПП '+b.angles.slice(0,2).map(deg).join('° / ')+'°',
        'Ход П / З, мм  '+b.travel.map(v=>Math.round(1000*v)).join('  '),
        'Нагрузка, Н  '+c.loads.map(Math.round).join('  ')]:[]),
      ({road:'Асфальт',gravel:'Обочина',ground:'Грунт'})[p.kind]+'    μ '+p.mu.toFixed(2)+'    '+Math.round(fps)+' FPS',
      'Контакты '+hits+'    Возвраты '+resets
    ].join('\n');
    hud.dataset.pose=JSON.stringify({x:c.x,z:c.z,yaw:c.yaw,rate:c.rate,steer:c.steer,
      reverse:c.reverse,speed,slip,rearSlip:c.rearSlip,progress,finished,hits,resets,fps,kind:p.kind,y:p.y,
      travel:b?.travel,angles:b?.angles,loads:c.loads,pitch:b?.pitch,roll:b?.roll,
      gear,rpm:c.box?.rpm});
  }
  return {enter,enterFree:(point,ground)=>start([{...point,distance:0}],ground),exit,frame,
    get car(){return run?.state.car;},get active(){return active;}};
}
