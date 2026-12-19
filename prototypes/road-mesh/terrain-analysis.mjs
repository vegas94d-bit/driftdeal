/**
 * Aligns GPX road elevations to a DEM using one robust vertical datum offset.
 * Complete GPX profiles retain their shape; the median(DEM-GPX) offset prevents
 * terrain slope from being added to the road profile a second time.
 * Incomplete GPX profiles fall back entirely to DEM.
 */
export function alignRouteToTerrain(points, sampleTerrain, {maxRoadTerrainOffsetWarning=15, smoothWindow=3}={}) {
  if(!Array.isArray(points)||points.length<2) throw new TypeError("route must contain at least two points");
  if(typeof sampleTerrain!=="function") throw new TypeError("sampleTerrain must be a function");
  if(!Number.isFinite(maxRoadTerrainOffsetWarning)||maxRoadTerrainOffsetWarning<0) throw new RangeError("maxRoadTerrainOffsetWarning must be non-negative");
  if(!Number.isInteger(smoothWindow)||smoothWindow<1||smoothWindow%2===0) throw new RangeError("smoothWindow must be a positive odd integer");
  for(let i=0;i<points.length;i++){
    if(!Number.isFinite(points[i].x)||!Number.isFinite(points[i].z)) throw new Error("route point "+i+" has invalid x/z");
    if(points[i].y!==null&&points[i].y!==undefined&&!Number.isFinite(points[i].y)) throw new Error("route point "+i+" has invalid GPX elevation");
  }
  const terrain=points.map((p,i)=>{
    const y=sampleTerrain(p.x,p.z);
    if(!Number.isFinite(y)) throw new Error("terrain returned non-finite elevation at route point "+i);
    return y;
  });
  const useGpxProfile=points.every(p=>Number.isFinite(p.y));
  const datumOffsets=useGpxProfile?points.map((p,i)=>terrain[i]-p.y):[];
  const sorted=[...datumOffsets].sort((a,b)=>a-b);
  const median=sorted.length?(sorted.length%2?sorted[(sorted.length-1)/2]:(sorted[sorted.length/2-1]+sorted[sorted.length/2])/2):0;
  const rawProfile=useGpxProfile?points.map(p=>p.y+median):terrain;
  const profile=rawProfile.map((v,i)=>{
    if(!useGpxProfile||smoothWindow===1)return v;
    const radius=Math.floor(smoothWindow/2),window=rawProfile.slice(Math.max(0,i-radius),Math.min(rawProfile.length,i+radius+1)).sort((a,b)=>a-b);
    const mid=Math.floor(window.length/2);
    return window.length%2?window[mid]:(window[mid-1]+window[mid])/2;
  });
  const aligned=[];let minTerrain=Infinity,maxTerrain=-Infinity,elevationGain=0,elevationLoss=0,maxAbsGrade=0,maxAbsProfileOffset=0,maxAbsRoadTerrainOffset=0,totalDistance=0,previous=null;
  for(let i=0;i<points.length;i++){
    const p=points[i],terrainY=terrain[i],y=profile[i],profileOffset=y-terrainY;
    minTerrain=Math.min(minTerrain,terrainY);maxTerrain=Math.max(maxTerrain,terrainY);
    maxAbsProfileOffset=Math.max(maxAbsProfileOffset,Math.abs(profileOffset));
    maxAbsRoadTerrainOffset=Math.max(maxAbsRoadTerrainOffset,Math.abs(profileOffset));
    if(previous){
      const distance=Math.hypot(p.x-previous.x,p.z-previous.z);
      if(distance<1e-6)throw new Error("route contains duplicate consecutive points");
      const rise=y-previous.y,grade=rise/distance;
      maxAbsGrade=Math.max(maxAbsGrade,Math.abs(grade));
      if(rise>0)elevationGain+=rise;else elevationLoss-=rise;
      totalDistance+=distance;
    }
    aligned.push({...p,y,terrainY,profileOffset,distance:totalDistance});
    previous={x:p.x,z:p.z,y};
  }
  return {points:aligned,diagnostics:{pointCount:aligned.length,totalDistance,minTerrainElevation:minTerrain,maxTerrainElevation:maxTerrain,terrainRelief:maxTerrain-minTerrain,elevationGain,elevationLoss,maxAbsGradePercent:maxAbsGrade*100,maxAbsGpxProfileOffset:maxAbsProfileOffset,datumOffsetMedian:median,maxAbsRoadTerrainOffset,roadTerrainOffsetWarningThreshold:maxRoadTerrainOffsetWarning,roadTerrainOffsetWarning:maxAbsRoadTerrainOffset>maxRoadTerrainOffsetWarning,usedGpxElevationProfile:useGpxProfile,smoothWindow:useGpxProfile?smoothWindow:0}};
}
