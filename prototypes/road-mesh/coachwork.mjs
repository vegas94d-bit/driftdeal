import * as T from 'three';
import {spec,wheels} from './sedan.mjs';

// The drive controller retains ownership of all transforms and hub pivots.
export function dressSedan(root){
  const hubs=root.children.filter(o=>o.isGroup);
  if(hubs.length!==4 || hubs.some((h,i)=>h.position.x!==wheels[i].x || h.position.z!==wheels[i].z))
    throw Error('Unexpected wheel layout');
  for(const part of [...root.children,...hubs.flatMap(h=>h.children)]){
    if(!part.isMesh)continue;
    part.removeFromParent();
    part.geometry.dispose();
    part.material.dispose();
  }
  const metal=(color,roughness=.38,metalness=.35)=>new T.MeshStandardMaterial({color,roughness,metalness});
  const paint=metal(0x254557,.24,.68),glass=metal(0x16293b,.17,.62);
  paint.envMapIntensity=1.55;
  glass.envMapIntensity=1.7;
  const dark=metal(0x101419,.54,.15),steel=metal(0x9ca5a6,.29,.62),rubber=metal(0x151619,.92,0);
  const lamp=color=>new T.MeshBasicMaterial({color});
  const red=lamp(0xfa2824),amber=lamp(0xf88732),white=lamp(0xffebc4);
  function put(g,m,x=0,y=0,z=0,parent=root){
    const part=new T.Mesh(g,m);
    part.position.set(x,y,z);
    part.receiveShadow=true;
    parent.add(part);
    return part;
  }
  const box=(x,y,z,l,h,w,m,parent)=>put(new T.BoxGeometry(l,h,w),m,x,y,z,parent);
  // Stack tapered, chamfered sections. Separate normals retain the shoulder creases.
  function shell(rows,m,arches=false){
    const vertices=[],faces=[];
    const loops=rows.map(([y,back,nose,w,r])=>[
      [back,y,-w+r],[back+r,y,-w],[nose-r,y,-w],[nose,y,-w+r],
      [nose,y,w-r],[nose-r,y,w],[back+r,y,w],[back,y,w-r]]);
    const quad=(a,b,c,d)=>vertices.push(...a,...b,...c,...a,...c,...d);
    for(let i=1;i<loops.length;i++)for(let j=0;j<8;j++){
      const a=loops[i-1],b=loops[i],k=(j+1)%8;
      if(!arches || (j!==1 && j!==5)){
        quad(a[j],b[j],b[k],a[k]);
        continue;
      }
      const clip=(v,u)=>{
        const x=v[j][0]+u*(v[k][0]-v[j][0]);
        const d=Math.min(Math.abs(x+spec.rear),Math.abs(x-spec.front));
        const cut=d<.343?.31+Math.sqrt(.343**2-d*d):0;
        return [x,Math.min(b[j][1],Math.max(v[j][1],cut)),v[j][2]];
      };
      for(let n=0;n<128;n++)quad(clip(a,n/128),clip(b,n/128),clip(b,(n+1)/128),clip(a,(n+1)/128));
    }
    const lid=loops.at(-1);
    for(let i=1;i<7;i++)faces.push(...lid[0],...lid[i+1],...lid[i]);
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(vertices.concat(faces),3));
    g.computeVertexNormals();
    put(g,m);
  }
  shell([[.16,-2.16,2.14,.795,.12],[.28,-2.26,2.26,.875,.12],
    [.47,-2.26,2.26,.88,.09],[.53,-2.21,2.2,.875,.1],
    [.82,-2.2,2.18,.87,.12],[.91,-2.13,2.04,.81,.13]],paint,true);
  shell([[.91,-1.62,1.36,.806,.1],[1.32,-.96,.68,.683,.115]],glass);
  shell([[1.32,-.96,.68,.69,.115],[1.37,-.86,.57,.65,.14]],paint);
  for(const sign of [-1,1]){
    box(-.075,.54,sign*.877,2.05,.039,.018,dark);
    box(-.12,.85,sign*.853,3.88,.014,.025,steel);
    box(-.2,1.115,sign*.746,.076,.435,.031,dark).rotation.x=-sign*.29;
    for(const [x,angle] of [[-1.185,1],[.93,-1]]){
      const post=box(x,1.115,sign*.744,x<0?.16:.068,.79,.045,paint);
      post.rotation.set(-sign*.29,0,-angle,'XYZ');
    }
    for(const x of [-1.04,.01])box(x,.782,sign*.871,.16,.026,.018,steel);
    box(.82,.99,sign*.938,.17,.104,.21,paint);
    box(.73,.992,sign*.945,.012,.075,.15,glass);
    box(2.197,.693,sign*.534,.045,.155,.458,white);
    box(2.19,.695,sign*.797,.035,.15,.077,amber);
  }
  box(2.196,.684,0,.03,.18,.578,dark);
  box(-2.252,.384,0,.032,.048,1.58,dark);
  box(-2.136,.934,0,.164,.042,1.60,paint);
  box(-2.187,.964,0,.067,.028,1.55,dark);
  box(-2.222,.83,0,.01,.014,1.5,steel);
  // Rear window heating grid follows the glass rake.
  for(let i=1;i<=9;i++){
    const t=i/10;
    box(-1.624+.66*t,.91+.41*t,0,.004,.004,1.29-.21*t,dark);
  }
  box(-2.21,.704,0,.032,.228,1.55,dark);
  box(-2.232,.714,0,.015,.152,1.46,metal(0x580911));
  for(const s of [-1,1]){
    for(const y of [.681,.747])box(-2.246,y,s*.525,.019,.042,.387,red);
    box(-2.25,.714,s*.749,.018,.116,.048,amber);
    box(-2.25,.712,s*.291,.016,.083,.045,white);
    box(-2.254,.258,s*.622,.04,.034,.164,red);
  }
  const badge=document.createElement('canvas');
  badge.width=256;badge.height=64;
  const ink=badge.getContext('2d');
  ink.fillStyle='#451119';ink.fillRect(0,0,256,64);
  ink.fillStyle='#e3c9b8';ink.font='bold 34px sans-serif';ink.fillText('D R I F T D E A L',4,43);
  const badgeMap=new T.CanvasTexture(badge);
  badgeMap.colorSpace=T.SRGBColorSpace;
  box(-2.247,.705,0,.013,.105,.43,new T.MeshBasicMaterial({map:badgeMap}));
  const plate=document.createElement('canvas');
  plate.width=384;plate.height=108;
  const ctx=plate.getContext('2d');
  ctx.fillStyle='#e2ddc9';ctx.fillRect(0,0,384,108);
  ctx.fillStyle='#14191b';ctx.font='bold 86px monospace';ctx.fillText('DD· 033',9,86);
  const map=new T.CanvasTexture(plate);
  map.colorSpace=T.SRGBColorSpace;
  box(-2.269,.48,0,.024,.138,.495,new T.MeshBasicMaterial({map}));
  for(const z of [.48,.576]){
    put(new T.CylinderGeometry(.047,.047,.22,14),steel,-2.2,.185,z).rotation.z=Math.PI/2;
    put(new T.CircleGeometry(.039,14),dark,-2.312,.185,z).rotation.y=-Math.PI/2;
  }
  hubs.forEach((hub,i)=>{
    const s=Math.sign(wheels[i].z);
    const cylinder=(r,w,m,z=0)=>put(new T.CylinderGeometry(r,r,w,32),m,0,0,z,hub).rotation.x=Math.PI/2;
    cylinder(spec.radius,.28,rubber);
    cylinder(.222,.278,steel);
    cylinder(.198,.283,dark);
    cylinder(.06,.301,steel);
    for(let k=0;k<5;k++)box(0,0,s*.146,.398,.033,.014,steel,hub).rotation.z=k*Math.PI/5;
    put(new T.TorusGeometry(.343,.028,5,32,Math.PI),dark,wheels[i].x,.31,s*.875);

  });
  const mask=document.createElement('canvas');
  mask.width=mask.height=128;
  const pen=mask.getContext('2d'),fade=pen.createRadialGradient(64,64,16,64,64,64);
  fade.addColorStop(0,'#000e');fade.addColorStop(.6,'#0009');fade.addColorStop(1,'#0000');
  pen.fillStyle=fade;pen.fillRect(0,0,128,128);
  const shadow=put(new T.PlaneGeometry(6.7,2.86),new T.MeshBasicMaterial({
    map:new T.CanvasTexture(mask),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1
  }),0,.038,0);
  shadow.rotation.x=-Math.PI/2;
  for(const node of [root,...hubs])batchParts(node);
  installC33(root,hubs,shadow).catch(error=>console.warn('Using fallback sedan',error));
}

async function installC33(root,hubs,shadow){
  const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
  const loader=new GLTFLoader();
  const embedded=document.getElementById('c33-glb');
  const {scene}=embedded
    ? await loader.parseAsync(Uint8Array.from(atob(embedded.textContent),c=>c.charCodeAt(0)).buffer,'')
    : await loader.loadAsync(new URL('./assets/cars/c33-midnight/v06/C33_Midnight_v06.glb',import.meta.url).href);
  const body=scene.getObjectByName('Body');
  const pivots=['FL','FR','RL','RR'].map(id=>{
    const pivot=scene.getObjectByName('Wheel_'+id);
    const rim=pivot?.getObjectByName('RimTyre_'+id);
    if(!rim?.isMesh || !rim.material.map)throw Error('Missing C33 wheel or atlas: '+id);
    return {pivot,rim};
  });
  if(!body?.isMesh || !body.material.map || !body.material.metalnessMap || !body.material.emissiveMap)
    throw Error('Incomplete C33 body or PBR atlas');
  body.material.envMap=hillsideReflections();
  body.material.map.anisotropy=4;
  body.receiveShadow=true;
  // The GLB faces -X and is centered between axles. Physics uses +X and the mass center.
  body.rotation.y=Math.PI;
  body.position.x=(spec.front-spec.rear)/2;
  // Swap only after decoding all five meshes. Keep the contact shadow and steering hubs.
  for(const parent of [root,...hubs]){
    for(const child of [...parent.children]){
      if(!child.isMesh || child===shadow)continue;
      child.removeFromParent();
      child.geometry.dispose();
      child.material.map?.dispose();
      child.material.dispose();
    }
  }
  root.add(body);
  pivots.forEach(({pivot,rim},i)=>{
    const hub=hubs[i];
    hub.position.set(wheels[i].x,pivot.position.y,-pivot.position.z);
    hub.userData.rim=rim;
    hub.userData.radius=pivot.position.y;
    pivot.position.set(0,0,0);
    pivot.rotateOnWorldAxis(new T.Vector3(0,1,0),Math.PI);
    rim.receiveShadow=true;
    hub.add(pivot);
  });
}

// A single local radiance map for the car only. Avoid six scene renders
// per frame on the mountain and keep the self-contained demo offline.
function hillsideReflections(){
  const width=512,height=256,data=new Uint8Array(width*height*4);
  for(let x=0;x<width;x++){
    const a=2*Math.PI*x/width;
    const ridge=133+13*Math.cos(a*4)+7*Math.sin(a*9)+5*Math.cos(a*51)+3*Math.sin(a*110);
    for(let y=0;y<height;y++){
      const t=(y-128)/128;
      const haze=Math.max(0,1-Math.abs(t)*1.8);
      const warm=Math.max(0,Math.cos(a-.72))**18*haze;
      const glint=Math.max(0,Math.cos(a-.72))**140*Math.exp(-((y-162)**2)/16);
      const intensity=y<109?.19+.08*haze:y<ridge?.09+.04*Math.cos(a*38):.56+.34*haze;
      const k=(y*width+x)*4;
      data[k]=Math.min(255,176*intensity+90*warm+160*glint);
      data[k+1]=Math.min(255,208*intensity+46*warm+142*glint);
      data[k+2]=Math.min(255,250*intensity+80*glint);
      data[k+3]=255;
    }
  }
  const map=new T.DataTexture(data,width,height);
  map.mapping=T.EquirectangularReflectionMapping;
  map.colorSpace=T.SRGBColorSpace;
  map.magFilter=map.minFilter=T.LinearFilter;
  map.needsUpdate=true;
  return map;
}

// Only combine siblings. The controller must still rotate each hub independently.
function batchParts(parent){
  const groups=new Map();
  for(const part of parent.children){
    if(!part.isMesh || part.material.map)continue;
    if(!groups.has(part.material))groups.set(part.material,[]);
    groups.get(part.material).push(part);
  }
  for(const [material,parts] of groups){
    if(parts.length<2)continue;
    const pos=[],norm=[];
    for(const part of parts){
      part.updateMatrix();
      const geometry=part.geometry.index?part.geometry.toNonIndexed():part.geometry;
      geometry.applyMatrix4(part.matrix);
      pos.push(...geometry.attributes.position.array);
      norm.push(...geometry.attributes.normal.array);
      part.removeFromParent();
      part.geometry.dispose();
    }
    const combined=new T.BufferGeometry();
    combined.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    combined.setAttribute('normal',new T.Float32BufferAttribute(norm,3));
    const mesh=new T.Mesh(combined,material);
    mesh.receiveShadow=true;
    parent.add(mesh);
  }
}
