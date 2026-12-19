/**
 * Aligns a GPX route profile to the DEM terrain datum and reports vertical diagnostics.
 * DEM is authoritative for absolute ground elevation. GPX elevations, when complete,
 * are applied as a relative road-profile correction from the first route point.
 */
export function alignRouteToTerrain(points, sampleTerrain) {
  if(!Array.isArray(points)||points.length<2) throw new TypeError("route must contain at least two points");
  if(typeof sampleTerrain!=="function") throw new TypeError("sampleTerrain must be a function");
  for(let i=0;i<points.length;i++){
    if(!Number.isFinite(points[i].x)||!Number.isFinite(points[i].z))
      throw new Error("route point "+i+" has invalid x/z");
    if(points[i].y!==null&&points[i].y!==undefined&&!Number.isFinite(points[i].y))
      throw new Error("route point "+i+" has invalid GPX elevation");
  }

  const useGpxProfile=points.every(p=>Number.isFinite(p.y));
  const gpxOrigin=useGpxProfile?points[0].y:null;
  const aligned=[];
  let minTerrain=Infinity,maxTerrain=-Infinity;
  let elevationGain=0,elevationLoss=0,maxAbsGrade=0,maxAbsProfileOffset=0,totalDistance=0;
  let previous=null;
  for(let i=0;i<points.length;i++){
    const p=points[i],terrainY=sampleTerrain(p.x,p.z);
    if(!Number.isFinite(terrainY)) throw new Error("terrain returned non-finite elevation at route point "+i);
    const profileOffset=useGpxProfile?p.y-gpxOrigin:0;
    const y=terrainY+profileOffset;
    minTerrain=Math.min(minTerrain,terrainY);
    maxTerrain=Math.max(maxTerrain,terrainY);
    maxAbsProfileOffset=Math.max(maxAbsProfileOffset,Math.abs(profileOffset));
    if(previous){
      const distance=Math.hypot(p.x-previous.x,p.z-previous.z);
      if(distance<1e-6) throw new Error("route contains duplicate consecutive points");
      const rise=y-previous.y;
      const grade=rise/distance;
      maxAbsGrade=Math.max(maxAbsGrade,Math.abs(grade));
      if(rise>0)elevationGain+=rise;else elevationLoss-=rise;
      totalDistance+=distance;
    }
    aligned.push({...p,y,terrainY,profileOffset,distance:totalDistance});
    previous={x:p.x,z:p.z,y};
  }
  return {
    points:aligned,
    diagnostics:{
      pointCount:aligned.length,
      totalDistance,
      minTerrainElevation:minTerrain,
      maxTerrainElevation:maxTerrain,
      terrainRelief:maxTerrain-minTerrain,
      elevationGain,
      elevationLoss,
      maxAbsGradePercent:maxAbsGrade*100,
      maxAbsGpxProfileOffset:maxAbsProfileOffset,
      usedGpxElevationProfile:useGpxProfile
    }
  };
}
