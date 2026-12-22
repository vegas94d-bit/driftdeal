import * as T from 'three';

export function randomStream(seed){
  return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
}
export function texture(w,h,draw){
  const c=document.createElement('canvas');
  c.width=w;c.height=h;
  draw(c.getContext('2d'),w,h);
  const map=new T.CanvasTexture(c);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  return map;
}

// Paint each tree once. The intersecting cutouts share a solid central trunk.
function treeMap(type){
  const rand=randomStream(63+type*547);
  return texture(512,768,c=>{
    const clusters=[];
    c.lineCap='round';
    function branch(x,y,angle,len,width,depth){
      const nx=x+Math.sin(angle)*len,ny=y-Math.cos(angle)*len;
      c.strokeStyle=depth>2?'#383328':'#443e2a';
      c.lineWidth=width;
      c.beginPath();c.moveTo(x,y);c.lineTo(nx,ny);c.stroke();
      if(depth===0){
        clusters.push([nx,ny,20+rand()*22]);
        return;
      }
      for(const sign of [-1,1]){
        const direction=angle*.68+sign*(.16+rand()*.63);
        branch(nx,ny,direction,len*(.60+rand()*.23),width*.65,depth-1);
      }
    }
    branch(256,768,0,246,19,0);
    clusters.length=0;
    for(let i=0;i<18;i++){
      const side=i%2?1:-1,k=i/18;
      branch(256,565-k*304,side*(.42+rand()*.9)*(1-k*.7),
        (64+rand()*29)*(type===1?.79:1),9-k*5,4);
    }
    clusters.sort((a,b)=>b[1]-a[1]);
    for(const [x,y,size] of clusters){
      const light=rand()*18+Math.max(0,420-y)*.036;
      for(let j=0;j<90;j++){
        const a=rand()*Math.PI*2,r=Math.sqrt(rand())*size;
        const dx=r*Math.cos(a),dy=r*Math.sin(a)*.76;
        const v=light+rand()*18-14*dy/size;
        c.fillStyle='rgb('+(15+v*.98)+','+(32+v)+','+(24+v*.59)+')';
        c.beginPath();
        c.ellipse(x+dx,y+dy,1+rand()*6,1+rand()*3,a,0,Math.PI*2);
        c.fill();
      }
    }
  });
}

function crossed(w,h){
  const vertices=[],uv=[];
  for(const a of [0,Math.PI/3,2*Math.PI/3]){
    for(const [u,v] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]){
      const x=(u-.5)*w;
      vertices.push(Math.cos(a)*x,v*h,Math.sin(a)*x);
      uv.push(u,v);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.computeVertexNormals();
  return geo;
}

const maps=[0,1,2].map(treeMap);
const grasses=texture(256,128,c=>{
  const rand=randomStream(312);
  for(let i=0;i<530;i++){
    const x=rand()*256,y=117-rand()**2*104*Math.sin(Math.PI*x/256);
    c.strokeStyle=['#5f632f','#86824c','#373e22','#444e30'][i%4];
    c.beginPath();c.moveTo(128+(x-128)*.64,128);c.quadraticCurveTo(x,y+20,x+rand()*58-29,y);
    c.lineWidth=rand()*3+.6;c.stroke();
  }
});
export function plant(group,placements,stations,height){
  // Keep the decorative run-out beyond both stop lines clear as well.
  const ends=[stations[0],stations.at(-1)];
  function clear(x,z,extra){
    return ends.every((p,i)=>{
      const dx=x-p.x,dz=z-p.z;
      const along=(dx*p.tx+dz*p.tz)*(i?1:-1);
      return along<0 || along>(i?15:6)+extra || Math.abs(dx*p.sx+dz*p.sz)>p.shoulderW*.5+extra;
    });
  }
  placements=placements.filter(t=>clear(t.x,t.z,4));
  const rand=randomStream(921),dummy=new T.Object3D();
  function batch(geometry,map,list,shadow){
    if(!list.length)return;
    const material=map?new T.MeshBasicMaterial({map,side:T.DoubleSide,alphaTest:.42,alphaToCoverage:true})
      :new T.MeshLambertMaterial({color:0x423930});
    const mesh=new T.InstancedMesh(geometry,material,list.length);
    list.forEach(({x,y,z,rotation,w,h,tint},i)=>{
      dummy.position.set(x,y,z);
      dummy.rotation.y=rotation;
      dummy.scale.set(w,h,w);
      dummy.updateMatrix();
      mesh.setMatrixAt(i,dummy.matrix);
      if(tint)mesh.setColorAt(i,tint);
    });
    mesh.castShadow=shadow;
    mesh.receiveShadow=!map;
    group.add(mesh);
  }
  const trees=placements.map(t=>({...t,y:t.y-.45,w:t.scale*(.83+rand()*.48),
    h:t.scale*(.86+rand()*.45),tint:new T.Color().setRGB(.76+rand()*.52,.79+rand()*.34,.68+rand()*.48)}));
  batch(new T.CylinderGeometry(.11,.245,6,6).translate(0,2.7,0),null,trees,true);
  maps.forEach((map,i)=>batch(crossed(i===1?8:10,13+i*1.35),map,trees.filter((_,k)=>k%3===i),true));
  const scrub=[],grass=[],edge=[];
  // Avoid the entire foundation, including neighbouring legs of a hairpin.
  for(const s of stations){
    for(const side of [-1,1])for(let i=0;i<3;i++){
      const bush=i===2;
      if(rand()<(bush?.41:.16))continue;
      const d=(s.shoulderW*.5+(bush?4+rand()*5:.9+rand()*2.2))*side;
      const x=s.x+s.sx*d,z=s.z+s.sz*d;
      if(stations.some(p=>Math.hypot(p.x-x,p.z-z)<p.shoulderW*.5+(bush?2:.72)))continue;
      if(!clear(x,z,bush?1.9:.8))continue;
      const y=height(x,z);
      (bush?scrub:grass).push({x,y:y-(bush?.46:.08),z,rotation:rand()*Math.PI,
        w:.53+rand()*.7,h:.48+rand()*.85});
    }
  }
  const shrubs=texture(512,320,c=>c.drawImage(maps[2].image,0,40,512,448,0,0,512,320));
  const shrubBatch=crossed(3.2,2.4);
  shrubBatch.addEventListener('dispose',()=>shrubs.dispose());
  batch(shrubBatch,shrubs,scrub,false);
  batch(crossed(1.45,.49),grasses,grass,false);
  // Fill the lower canopy within the existing planting band, including the downhill side.
  for(const tree of placements){
    if(stations.some(p=>Math.hypot(p.x-tree.x,p.z-tree.z)<27))continue;
    edge.push({...tree,tint:null,w:1+rand()*.65,h:1+rand(),y:tree.y-2.1});
  }
  batch(crossed(8,6),maps[2],edge,false);
}

// Camera-centred panorama only. No added ground, tree colliders or DEM samples.
export function panorama(scene){
  const map=texture(4096,1024,(c,w,h)=>{
    const rand=randomStream(12),sky=c.createLinearGradient(0,0,0,590);
    sky.addColorStop(0,'#506778');sky.addColorStop(.58,'#afbbc1');
    sky.addColorStop(.88,'#f8d3ad');sky.addColorStop(1,'#eed0a8');
    c.fillStyle=sky;c.fillRect(0,0,w,h);
    for(let i=0;i<680;i++){
      const x=rand()*w,y=rand()*450;
      c.fillStyle=i%2?'#59617a10':'#fff7e810';
      const rx=20+rand()*310,ry=3+rand()*21;
      for(const offset of [-w,0,w]){
        c.beginPath();c.ellipse(x+offset,y,rx,ry,.015,0,Math.PI*2);c.fill();
      }
    }
    ['#b7a89c','#9b9391','#7f8587','#53676a','#33484b','#223735'].forEach((color,k)=>{
      c.fillStyle=color;c.beginPath();c.moveTo(0,h);
      for(let x=0;x<=w;x++){
        const a=2*Math.PI*x/w;
        const y=441+34*k+24*Math.sin(5*a+k)+14*Math.cos(11*a-k)+6*Math.sin(29*a+3*k)+
          4*Math.sin(59*a)+rand()*(2+k*1.5);
        c.lineTo(x,y);
      }
      c.lineTo(w,h);c.fill();
    });
  });
  const sky=new T.Mesh(new T.CylinderGeometry(1800,1800,3400,96,1,true),
    new T.MeshBasicMaterial({map,side:T.BackSide,fog:false,depthWrite:false}));
  sky.renderOrder=-10;
  sky.visible=false;
  scene.add(sky);
  // A low-cost reflection source for clearcoat and tinted windows.
  const reflections=texture(512,256,(c,w,h)=>{
    c.drawImage(map.image,0,0,w,h);
    c.fillStyle='#ffe2ad';
    c.fillRect(0,104,w,15);
  });
  reflections.mapping=T.EquirectangularReflectionMapping;
  scene.environment=reflections;
  scene.environmentIntensity=.78;
  return sky;
}
