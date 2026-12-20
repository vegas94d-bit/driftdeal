/**
 * Gameplay-oriented roadside infrastructure placement.
 * Guardrails are placed on the outside of meaningful bends and where terrain
 * falls away from the shoulder. This returns deterministic placement data only.
 */
function distance(a,b){return Math.hypot(b.x-a.x,b.z-a.z);}
function cross(a,b){return a.x*b.z-a.z*b.x;}

export function buildRoadsideInfrastructure({
  stations,
  sampleHeight,
  guardrailOffset = 1.15,
  postSpacing = 2.5,
  beamHeight = 0.72,
  bendRadius = 155,
  terrainDrop = 2.2,
  exposureProbe = 5,
  minSegmentLength = 8
}){
  if(!Array.isArray(stations)||stations.length<3)
    throw new TypeError("stations must contain at least three road samples");
  if(typeof sampleHeight!=="function")throw new TypeError("sampleHeight must be a function");
  for(const [name,value] of Object.entries({guardrailOffset,postSpacing,beamHeight,bendRadius,terrainDrop,exposureProbe,minSegmentLength}))
    if(!Number.isFinite(value)||value<=0)throw new RangeError(name+" must be finite and positive");
  for(const p of stations){
    if(!p||![p.x,p.y,p.z,p.sx,p.sz,p.tx,p.tz,p.shoulderW].every(Number.isFinite)||p.shoulderW<=0)
      throw new TypeError("stations must contain finite road frame, height and shoulder width");
  }

  const candidates=[];
  let outerBendSamples=0, exposedSamples=0;
  for(let i=1;i<stations.length-1;i++){
    const a=stations[i-1],s=stations[i],b=stations[i+1];
    const ds=(distance(a,s)+distance(s,b))*0.5;
    if(ds<1e-6)continue;
    const turn=cross({x:a.tx,z:a.tz},{x:b.tx,z:b.tz});
    const angle=Math.atan2(turn,a.tx*b.tx+a.tz*b.tz);
    const curvature=angle/ds;
    const radius=Math.abs(curvature)>1e-7?1/Math.abs(curvature):Infinity;
    const outerSide=curvature>0?1:curvature<0?-1:0;
    for(const side of [-1,1]){
      const lateral=side*(s.shoulderW*0.5+guardrailOffset);
      const x=s.x+s.sx*lateral,z=s.z+s.sz*lateral;
      const outwardX=s.sx*side,outwardZ=s.sz*side;
      const outsideHeight=sampleHeight(x+outwardX*exposureProbe,z+outwardZ*exposureProbe);
      const edgeHeight=sampleHeight(x,z);
      if(!Number.isFinite(outsideHeight)||!Number.isFinite(edgeHeight))
        throw new Error("terrain sampler returned non-finite infrastructure height");
      const drop=edgeHeight-outsideHeight;
      const outerBend=side===outerSide&&radius<=bendRadius;
      const exposed=drop>=terrainDrop;
      if(outerBend)outerBendSamples++;
      if(exposed)exposedSamples++;
      if(!outerBend&&!exposed)continue;
      candidates.push({
        x,y:s.y+beamHeight,z,
        postY:s.y+0.45,
        tx:s.tx,tz:s.tz,
        side, distance:s.distance,
        radius:Number.isFinite(radius)?radius:null,
        drop,
        reason:outerBend&&exposed?"outer-bend+drop":outerBend?"outer-bend":"terrain-drop"
      });
    }
  }

  // Convert adjacent qualifying samples into short, stable rail runs. A gap
  // terminates a run; no artificial bridge is drawn across missing samples.
  const runs=[];
  let current=[];
  for(const p of candidates){
    const previous=current[current.length-1];
    if(previous&&previous.side===p.side&&distance(previous,p)<=Math.max(postSpacing*2.2,minSegmentLength)){
      current.push(p);
    }else{
      if(current.length>=2&&distance(current[0],current[current.length-1])>=minSegmentLength)runs.push(current);
      current=[p];
    }
  }
  if(current.length>=2&&distance(current[0],current[current.length-1])>=minSegmentLength)runs.push(current);

  const rails=[];
  for(const run of runs){
    const length=run.reduce((sum,p,i)=>i?sum+distance(run[i-1],p):0,0);
    const count=Math.max(2,Math.ceil(length/postSpacing)+1);
    for(let i=0;i<count;i++){
      const target=length*i/(count-1);
      let walked=0,segment=1;
      while(segment<run.length-1&&walked+distance(run[segment-1],run[segment])<target){
        walked+=distance(run[segment-1],run[segment]);segment++;
      }
      const a=run[segment-1],b=run[segment],span=distance(a,b);
      const t=span>1e-8?Math.max(0,Math.min(1,(target-walked)/span)):0;
      const x=a.x+(b.x-a.x)*t,z=a.z+(b.z-a.z)*t,y=a.y+(b.y-a.y)*t;
      const dx=b.x-a.x,dz=b.z-a.z,dl=Math.hypot(dx,dz)||1;
      rails.push({
        x,y,z,postY:y-beamHeight+0.45,
        tx:dx/dl,tz:dz/dl,
        side:a.side,runIndex:rails.length?undefined:0
      });
    }
  }
  return {
    rails,
    diagnostics:{
      candidateCount:candidates.length,
      railSampleCount:rails.length,
      runCount:runs.length,
      outerBendSamples,
      exposedSamples,
      postSpacing,
      bendRadius,
      terrainDrop
    }
  };
}
