/**
 * Gameplay-oriented roadside infrastructure placement.
 * Guardrails are placed on outside bends and exposed drops.
 */
function distance(a,b){return Math.hypot(b.x-a.x,b.z-a.z);}
function cross(a,b){return a.x*b.z-a.z*b.x;}

export function buildRoadsideInfrastructure({
  stations,sampleHeight,guardrailOffset=1.15,postSpacing=2.5,beamHeight=0.72,
  bendRadius=155,terrainDrop=2.2,exposureProbe=5,minSegmentLength=8
}){
  if(!Array.isArray(stations)||stations.length<3)throw new TypeError("stations must contain at least three road samples");
  if(typeof sampleHeight!=="function")throw new TypeError("sampleHeight must be a function");
  for(const [name,value] of Object.entries({guardrailOffset,postSpacing,beamHeight,bendRadius,terrainDrop,exposureProbe,minSegmentLength}))
    if(!Number.isFinite(value)||value<=0)throw new RangeError(name+" must be finite and positive");
  for(const p of stations)if(!p||![p.x,p.y,p.z,p.sx,p.sz,p.tx,p.tz,p.shoulderW,p.distance].every(Number.isFinite)||p.shoulderW<=0)
    throw new TypeError("stations must contain finite road frame, height, distance and shoulder width");

  const candidates=[];let outerBendSamples=0,exposedSamples=0;
  for(let i=1;i<stations.length-1;i++){
    const a=stations[i-1],s=stations[i],b=stations[i+1];
    const ds=distance(a,s)+distance(s,b);if(ds<1e-6)continue;
    const turn=cross({x:a.tx,z:a.tz},{x:b.tx,z:b.tz});
    const angle=Math.atan2(turn,a.tx*b.tx+a.tz*b.tz),curvature=angle/ds;
    const radius=Math.abs(curvature)>1e-7?1/Math.abs(curvature):Infinity;
    const outerSide=curvature>0?1:curvature<0?-1:0;
    for(const side of [-1,1]){
      const lateral=side*(s.shoulderW*0.5+guardrailOffset),x=s.x+s.sx*lateral,z=s.z+s.sz*lateral;
      const edgeHeight=sampleHeight(x,z);
      const outsideHeight=sampleHeight(x+s.sx*side*exposureProbe,z+s.sz*side*exposureProbe);
      if(!Number.isFinite(edgeHeight)||!Number.isFinite(outsideHeight))throw new Error("terrain sampler returned non-finite infrastructure height");
      const drop=edgeHeight-outsideHeight,outerBend=side===outerSide&&radius<=bendRadius,exposed=drop>=terrainDrop;
      if(outerBend)outerBendSamples++;if(exposed)exposedSamples++;
      const base=s.y+Math.tan(s.bank??0)*lateral;
      if(outerBend||exposed)candidates.push({x,y:base+beamHeight,z,postY:base+0.45,side,distance:s.distance,radius:Number.isFinite(radius)?radius:null,drop,reason:outerBend&&exposed?"outer-bend+drop":outerBend?"outer-bend":"terrain-drop"});
    }
  }

  const runs=[];
  for(const side of [-1,1]){
    let current=[];
    for(const p of candidates.filter(v=>v.side===side).sort((a,b)=>a.distance-b.distance)){
      const previous=current[current.length-1];
      if(previous&&distance(previous,p)<=Math.max(postSpacing*2.2,minSegmentLength))current.push(p);
      else{if(current.length>=2&&distance(current[0],current[current.length-1])>=minSegmentLength)runs.push(current);current=[p];}
    }
    if(current.length>=2&&distance(current[0],current[current.length-1])>=minSegmentLength)runs.push(current);
  }
  const sampledRuns=runs.map((run,runId)=>{
    const length=run.reduce((sum,p,i)=>i?sum+distance(run[i-1],p):0,0),count=Math.max(2,Math.ceil(length/postSpacing)+1);
    const points=[];
    for(let i=0;i<count;i++){
      const target=length*i/(count-1);let walked=0,segment=1;
      while(segment<run.length-1&&walked+distance(run[segment-1],run[segment])<target){walked+=distance(run[segment-1],run[segment]);segment++;}
      const a=run[segment-1],b=run[segment],span=distance(a,b),t=span>1e-8?Math.max(0,Math.min(1,(target-walked)/span)):0;
      const x=a.x+(b.x-a.x)*t,z=a.z+(b.z-a.z)*t,y=a.y+(b.y-a.y)*t,dx=b.x-a.x,dz=b.z-a.z,dl=Math.hypot(dx,dz)||1;
      points.push({x,y,z,postY:y-beamHeight+0.45,tx:dx/dl,tz:dz/dl,side:a.side,runId});
    }
    return {side:run[0].side,points};
  });
  const rails=sampledRuns.flatMap(run=>run.points);
  return {rails,runs:sampledRuns,diagnostics:{candidateCount:candidates.length,railSampleCount:rails.length,runCount:runs.length,outerBendSamples,exposedSamples,postSpacing,bendRadius,terrainDrop}};
}

// Only mark sustained sharp outer bends. A drop alone gives no direction cue.
export function bendMarkers(runs) {
  const markers=[];
  for(const {points,side} of runs){
    let last=null;
    for(let i=2;i<points.length-2;i++){
      const a=points[i-2],b=points[i+2],p=points[i];
      const turn=Math.atan2(a.tx*b.tz-a.tz*b.tx,a.tx*b.tx+a.tz*b.tz);
      if(turn*side<=distance(a,b)/75 || (last && distance(last,p)<12))continue;
      markers.push(p);
      last=p;
    }
  }
  return markers;
}
