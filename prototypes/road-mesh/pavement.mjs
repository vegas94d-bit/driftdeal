import * as T from 'three';
import {texture,randomStream} from './hillside.mjs';

export function paving(kind){
  const rand=randomStream(75);
  const road=kind==='road',gravel=kind==='gravel';
  const map=texture(road?1024:512,road?2048:512,(c,w,h)=>{
    const image=c.createImageData(w,h);
    for(let i=0;i<w*h;i++){
      const x=i%w,y=Math.floor(i/w),u=x/w,v=y/h;
      const cloud=Math.sin(38*u+Math.sin(25*v))*Math.sin(31*v)+.55*Math.cos(88*u+63*v);
      const n=(rand()+rand()-1)*(road?39:gravel?78:45)+cloud*(road?4:11);
      const edge=Math.abs(2*u-1);
      const base=road?72+edge**12*26:gravel?91-34*edge**14:93;
      const value=base+n;
      image.data.set(road?[value,value+2,value+5,255]:gravel?
        [value+6,value-3,value-17,255]:[value-4,value,value-15,255],i*4);
    }
    c.putImageData(image,0,0);
    if(!road){
      for(let i=0;i<13000;i++){
        c.fillStyle=i%2?'#30281a47':'#ece4b63d';
        c.fillRect(rand()*w,rand()*h,rand()*4,rand()*3);
      }
      return;
    }
    for(const lane of [.145,.355,.645,.855]){
      for(let i=0;i<90;i++){
        const x=lane*w+(rand()+rand()-1)*49;
        c.strokeStyle='rgba(20,18,24,'+rand()*.05+')';
        c.lineWidth=rand()*6+.6;
        c.beginPath();c.moveTo(x,0);
        c.bezierCurveTo(x-17,h*.32,x+25,h*.62,x,h);c.stroke();
      }
    }
    // A faded pair of crossed tyre paths. Both fade out before the tile seam.
    for(const lane of [.28,.46]){
      for(let j=0;j<20;j++){
        const x=lane*w+(rand()-.5)*24;
        c.strokeStyle='#1919200a';c.lineWidth=rand()*6;
        c.beginPath();c.moveTo(x-105,360+j*21);
        c.bezierCurveTo(x-65,1010,x+164,1310,x+120,1610+j*14);c.stroke();
      }
    }
    for(let i=0;i<3100;i++){
      const x=rand()*w,y=rand()*h;
      c.strokeStyle='#24212933';c.lineWidth=.9;
      c.beginPath();c.moveTo(x,y);c.lineTo(x+2,y+rand()*12);c.stroke();
    }
    for(const x of [28,w-43,w/2-8]){
      const middle=x===w/2-8;
      c.fillStyle=middle?'#e7d2a6':'#dbdbce';
      for(let y=0;y<h;y+=2){
        if(middle && y%(h/4)>202)continue;
        c.globalAlpha=.74+rand()*.25;
        c.fillRect(x+rand()*2,y,14+rand()*2,2);
      }
      c.globalAlpha=1;c.fillStyle='#41404275';
      for(let i=0;i<2300;i++)c.fillRect(x+rand()*16,rand()*h,rand()*3,rand()*5);
    }
  });
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.anisotropy=8;
  if(road)map.repeat.y=.25;
  return map;
}

export function railSection(){
  const profile=new T.Shape();
  profile.moveTo(-.135,-.065);
  for(const [y,z] of [[-.08,.018],[0,-.045],[.08,.018],[.135,-.065],[.135,-.038],
    [.08,.057],[0,-.006],[-.08,.057],[-.135,-.038]])profile.lineTo(y,z);
  profile.closePath();
  return new T.ExtrudeGeometry(profile,{depth:1,bevelEnabled:false})
    .translate(0,0,-.5).rotateX(Math.PI/2).rotateZ(Math.PI/2);
}

// Cosmetic aprons lie outside the start and finish. The indexed driving strips stay intact.
export function approach(ribbon,material,finish=false){
  const i=finish?ribbon.leftEdge.length-1:0,j=finish?i-1:1;
  const a=ribbon.leftEdge[i],b=ribbon.rightEdge[i];
  const positions=[],uv=[];
  for(const [p,q,u] of [[a,ribbon.leftEdge[j],0],[b,ribbon.rightEdge[j],1]]){
    const t=(finish?15:6)/Math.hypot(p.x-q.x,p.z-q.z);
    positions.push(p.x,p.y,p.z,p.x+(p.x-q.x)*t,p.y+(p.y-q.y)*t+(finish?.5:-.32),p.z+(p.z-q.z)*t);
    const v=ribbon.uvs[i*4+1];
    uv.push(u,v,u,v+(finish?15/8:-.75));
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex([0,2,1,1,2,3]);geo.computeVertexNormals();
  const mesh=new T.Mesh(geo,material);
  mesh.receiveShadow=true;
  return mesh;
}

export function locationBoards(group,stations,height){
  const end=stations.at(-1),prev=stations.at(-2);
  const rise=(end.y-prev.y)/(end.distance-prev.distance);
  const stripes=texture(512,64,c=>{
    c.fillStyle='#efe6d6';c.fillRect(0,0,512,64);
    c.fillStyle='#b12219';
    for(let i=-1;i<9;i++){
      c.beginPath();c.moveTo(i*64,64);c.lineTo(i*64+32,64);
      c.lineTo(i*64+64,0);c.lineTo(i*64+32,0);c.fill();
    }
  });
  const stop=new T.Mesh(new T.BoxGeometry(end.roadW,.48,.12),new T.MeshStandardMaterial({map:stripes}));
  stop.geometry.addEventListener('dispose',()=>stripes.dispose());
  stop.rotation.set(0,Math.atan2(-end.tx,-end.tz),-end.bank,'YXZ');
  stop.position.set(end.x+end.tx*10,end.y+10*rise+1.23,end.z+end.tz*10);
  for(const s of [-1,1]){
    const foot=new T.Mesh(new T.BoxGeometry(.14,1.35,.14),new T.MeshStandardMaterial({color:0x393e42}));
    foot.position.set(s*end.roadW*.39,-.56,-.14);
    stop.add(foot);
  }
  group.add(stop);
  for(const [distance,label] of [[35,'Б. АХУН'],[stations.at(-1).distance-12,'ФИНИШ']]){
    const s=stations.find(p=>p.distance>=distance);
    if(!s || distance<20)continue;
    const d=s.shoulderW*.5+2.35;
    const x=s.x-s.sx*d,z=s.z-s.sz*d;
    if(stations.some(p=>Math.hypot(p.x-x,p.z-z)<p.shoulderW*.5+1.5))continue;
    const y=height(x,z);
    const map=texture(512,160,c=>{
      c.fillStyle='#174e7a';c.fillRect(0,0,512,160);
      c.strokeStyle='#f8eed5';c.lineWidth=6;c.strokeRect(7,7,498,146);
      c.fillStyle='#f8eed5';c.font='bold 83px Arial';c.fillText(label,31,110);
      c.fill(new Path2D('M434 120V68H410L446 30L482 68H458V120Z'));
    });
    const sign=new T.Mesh(new T.PlaneGeometry(2.55,.8),new T.MeshBasicMaterial({map}));
    sign.geometry.addEventListener('dispose',()=>map.dispose());
    sign.position.set(x,y+2.12,z);
    sign.rotation.y=Math.atan2(-s.tx,-s.tz);
    const pole=new T.Mesh(new T.CylinderGeometry(.055,.058,2.38,8),new T.MeshStandardMaterial({color:0x9ca7a5}));
    pole.position.set(x+s.tx*.07,y+1.05,z+s.tz*.07);
    group.add(sign,pole);
  }
}
