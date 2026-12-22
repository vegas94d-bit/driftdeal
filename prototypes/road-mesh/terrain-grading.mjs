/**
 * Road-corridor terrain grading. Input samples are existing terrain vertices
 * {x,z,y}; output keeps their XY positions and replaces elevations only.
 * At hairpins, independent distance minima are retained so both road legs
 * constrain the same terrain vertex. When bounds conflict, cut (upper bound)
 * wins, avoiding terrain intruding into the road.
 */
export function gradeTerrainCorridor({samples,stations,foundationHalfWidth=null,flatMargin=0.7,roadDatumOffset=0.19,fillSlope=0.67,cutSlope=1,maxDistance=60}){
  if(!Array.isArray(samples)||!Array.isArray(stations)||stations.length<2)throw new TypeError("samples and at least two road stations are required");
  for(const [name,value] of Object.entries({flatMargin,roadDatumOffset,fillSlope,cutSlope,maxDistance}))if(!Number.isFinite(value)||value<0)throw new RangeError(name+" must be non-negative");
  const valid=s=>s&&[s.x,s.z,s.y].every(Number.isFinite);
  if(!samples.every(valid)||!stations.every(s=>s&&[s.x,s.z,s.y].every(Number.isFinite)))throw new TypeError("terrain samples and stations must have finite x/z/y");
  const halfWidth=foundationHalfWidth??Math.max(...stations.map(s=>(s.shoulderW??s.roadW??0)/2));
  if(!Number.isFinite(halfWidth)||halfWidth<0)throw new RangeError("foundationHalfWidth must be non-negative");
  const flat=halfWidth+flatMargin;
  let maxCut=0,maxFill=0,changed=0,conflictCount=0,constrained=0;
  // Insert in chainage order so adjacent minima are merged exactly as before.
  const cells=new Map(), size=Math.max(1,maxDistance);
  stations.forEach((s,i)=>{
    const x=Math.floor(s.x/size),z=Math.floor(s.z/size);
    for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++){
      const key=(x+dx)+','+(z+dz);
      if(!cells.has(key))cells.set(key,[]);
      cells.get(key).push(i);
    }
  });
  const graded=samples.map(sample=>{
    const key=Math.floor(sample.x/size)+','+Math.floor(sample.z/size);
    const squared=s=>s?(sample.x-s.x)**2+(sample.z-s.z)**2:Infinity;
    const minima=[];
    for(const i of cells.get(key)??[]){
      const d=squared(stations[i]);
      if(d>maxDistance*maxDistance)continue;
      const limit=Math.max(0,Math.sqrt(d)-1e-8)**2;
      if(limit<=squared(stations[i-1])&&limit<=squared(stations[i+1])){
        const segmentCandidates=[];
        for(const j of [i-1,i]){
          if(j<0||j>=stations.length-1)continue;
          const a=stations[j],b=stations[j+1],dx=b.x-a.x,dz=b.z-a.z,len2=dx*dx+dz*dz;
          if(len2<1e-10)continue;
          const t=Math.max(0,Math.min(1,((sample.x-a.x)*dx+(sample.z-a.z)*dz)/len2));
          const px=a.x+t*dx,pz=a.z+t*dz,ex=sample.x-px,ez=sample.z-pz,dist=Math.hypot(ex,ez);
          const tangentLength=Math.sqrt(len2),tx=dx/tangentLength,tz=dz/tangentLength,signedLateral=ex*tz-ez*tx;
          const y=a.y+(b.y-a.y)*t,bank=(a.bank??0)+((b.bank??0)-(a.bank??0))*t;
          segmentCandidates.push({segment:j,dist,signedLateral,surfaceY:y+Math.tan(bank)*signedLateral});
        }
        if(segmentCandidates.length){
          segmentCandidates.sort((a,b)=>a.dist-b.dist);
          const best=segmentCandidates[0];
          if(!minima.length||Math.abs(minima[minima.length-1].station-i)>1)
            minima.push({...best,station:i});
        }
      }
    }
    if(!minima.length)return {...sample,cut:0,fill:0,constrained:false};
    let lower=-Infinity,upper=Infinity;
    for(const c of minima){
      const outside=Math.max(0,c.dist-flat),base=c.surfaceY-roadDatumOffset;
      lower=Math.max(lower,base-outside*fillSlope);
      upper=Math.min(upper,base+outside*cutSlope);
    }
    let y;
    if(lower>upper){conflictCount++;y=upper;}else y=Math.min(Math.max(sample.y,lower),upper);
    const cut=Math.max(0,sample.y-y),fill=Math.max(0,y-sample.y);
    maxCut=Math.max(maxCut,cut);maxFill=Math.max(maxFill,fill);
    if(cut>1e-8||fill>1e-8)changed++;
    constrained++;
    return {...sample,y,cut,fill,constrained:true,nearestRoadLegCount:minima.length};
  });
  return {samples:graded,diagnostics:{sampleCount:samples.length,constrainedSampleCount:constrained,changedSampleCount:changed,conflictCount,maxCut,maxFill,flatHalfWidth:flat,maxDistance}};
}

/**
 * Creates dense terrain vertices along each station and at corridor offsets.
 * Merge these points into the terrain triangulation before grading; a coarse
 * 20–30m DEM alone cannot resolve road edges and nearby cut/fill transitions.
 */
export function createCorridorTerrainSamples(stations,{lateralOffsets=[0,3.25,-3.25,8,-8,16,-16,24,-24,36,-36,60,-60],alongStep=4}={}){
  if(!Array.isArray(stations)||stations.length<2)throw new TypeError("at least two stations are required");
  if(!Number.isFinite(alongStep)||alongStep<=0)throw new RangeError("alongStep must be positive");
  if(!Array.isArray(lateralOffsets)||!lateralOffsets.every(Number.isFinite))throw new TypeError("lateralOffsets must be finite numbers");
  const out=[];
  for(let i=0;i<stations.length-1;i++){
    const a=stations[i],b=stations[i+1],length=Math.hypot(b.x-a.x,b.z-a.z),steps=Math.max(1,Math.ceil(length/alongStep));
    for(let j=0;j<steps;j++){
      const t=j/steps,x=a.x+(b.x-a.x)*t,z=a.z+(b.z-a.z)*t,dx=b.x-a.x,dz=b.z-a.z,n=Math.hypot(dx,dz);
      if(n<1e-8)continue;
      const sx=dz/n,sz=-dx/n;
      for(const lateral of lateralOffsets)out.push({x:x+sx*lateral,z:z+sz*lateral,lateral,segment:i,t});
    }
  }
  const last=stations[stations.length-1],prev=stations[stations.length-2],dx=last.x-prev.x,dz=last.z-prev.z,n=Math.hypot(dx,dz);
  if(n>1e-8)for(const lateral of lateralOffsets)out.push({x:last.x+dz/n*lateral,z:last.z-dx/n*lateral,lateral,segment:stations.length-2,t:1});
  return out;
}
