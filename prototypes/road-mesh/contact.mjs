// XZ broad phase shared by rendered triangles and guardrail spans.
const cell=v=>Math.floor(v/6);
function insert(grid, item, xs, zs) {
  for(let i=cell(Math.min(...xs));i<=cell(Math.max(...xs));i++)
    for(let j=cell(Math.min(...zs));j<=cell(Math.max(...zs));j++){
      const key=i+','+j;
      if(!grid.has(key))grid.set(key,[]);
      grid.get(key).push(item);
    }
}
const lookup=(grid,x,z)=>grid.get(cell(x)+','+cell(z))??[];

export function makeSurface(layers,runs=[]) {
  const tiles=new Map(),walls=new Map();
  for(const layer of layers){
    const {positions:p,indices}=layer;
    for(let i=0;i<indices.length;i+=3){
      const a=3*indices[i],b=3*indices[i+1],c=3*indices[i+2];
      const bx=p[b]-p[a],bz=p[b+2]-p[a+2],cx=p[c]-p[a],cz=p[c+2]-p[a+2];
      const det=bx*cz-bz*cx;
      if(Math.abs(det)<1e-10)continue;
      insert(tiles,{layer,a,b,c,bx,bz,cx,cz,det,index:i/3},
        [p[a],p[b],p[c]],[p[a+2],p[b+2],p[c+2]]);
    }
  }
  for(const {points} of runs)for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i];
    insert(walls,{a,b},[a.x-1,a.x+1,b.x-1,b.x+1],[a.z-1,a.z+1,b.z-1,b.z+1]);
  }

  function sample(x,z) {
    let hit=null;
    for(const t of lookup(tiles,x,z)){
      const {layer,a,b,c,bx,bz,cx,cz,det,index}=t;
      const {positions:p,normals:n,kind,mu}=layer;
      const dx=x-p[a],dz=z-p[a+2];
      const u=(dx*cz-dz*cx)/det,v=(dz*bx-dx*bz)/det,w=1-u-v;
      if(Math.min(u,v,w)<-1e-7)continue;
      const mix=(arr,k)=>w*arr[a+k]+u*arr[b+k]+v*arr[c+k];
      const y=mix(p,1);
      if(hit && hit.y>=y)continue;
      const nx=mix(n,0),ny=mix(n,1),nz=mix(n,2);
      const scale=(ny<0?-1:1)/Math.hypot(nx,ny,nz);
      hit={y,nx:nx*scale,ny:ny*scale,nz:nz*scale,kind,mu,index};
    }
    return hit;
  }

  function collide(car) {
    let impact=false;
    for(const offset of [-1.22,0,1.22]){
      const x=car.x+offset*Math.cos(car.yaw),z=car.z+offset*Math.sin(car.yaw);
      for(const {a,b} of lookup(walls,x,z)){
        const dx=b.x-a.x,dz=b.z-a.z;
        const t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz||1)));
        const ex=x-a.x-t*dx,ez=z-a.z-t*dz,d=Math.hypot(ex,ez);
        if(d>=.99||d<1e-8)continue;
        const nx=ex/d,nz=ez/d;
        car.x+=nx*(.99-d);
        car.z+=nz*(.99-d);
        const vn=nx*car.vx+nz*car.vz;
        if(vn<0){
          car.vx-=1.08*vn*nx;
          car.vz-=1.08*vn*nz;
          car.rate*=.65;
          impact=true;
        }
        break;
      }
    }
    return impact;
  }
  return {sample,collide};
}
