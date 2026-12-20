/**
 * Finds proper crossings between two X/Z polylines using a spatial hash.
 * When only one line is supplied, non-adjacent segments of that line are compared.
 */
export function findPolylineIntersections(lineA,lineB=lineA,{cellSize=null,ignoreAdjacent=1,maxResults=1000}={}) {
  if(!Array.isArray(lineA)||!Array.isArray(lineB)||lineA.length<2||lineB.length<2)
    throw new TypeError("intersection inputs must be polylines with at least two points");
  const sameLine=lineA===lineB;
  const valid=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.z);
  if(!lineA.every(valid)||!lineB.every(valid)) throw new TypeError("polyline coordinates must be finite");
  const segmentsA=lineA.length-1,segmentsB=lineB.length-1;
  const lengths=[];
  for(const line of sameLine?[lineA]:[lineA,lineB])
    for(let i=0;i<line.length-1;i++) lengths.push(Math.hypot(line[i+1].x-line[i].x,line[i+1].z-line[i].z));
  const avg=lengths.reduce((a,b)=>a+b,0)/Math.max(1,lengths.length);
  const cell=Math.max(1,Number.isFinite(cellSize)&&cellSize>0?cellSize:avg*4);
  const buckets=new Map();
  const key=(x,z)=>x+","+z;
  const bounds=(a,b)=>({
    minX:Math.floor(Math.min(a.x,b.x)/cell),maxX:Math.floor(Math.max(a.x,b.x)/cell),
    minZ:Math.floor(Math.min(a.z,b.z)/cell),maxZ:Math.floor(Math.max(a.z,b.z)/cell)
  });
  const cellsFor=(a,b)=>{
    const q=bounds(a,b),out=[];
    for(let x=q.minX;x<=q.maxX;x++)for(let z=q.minZ;z<=q.maxZ;z++)out.push(key(x,z));
    return out;
  };
  for(let j=0;j<segmentsB;j++){
    const a=lineB[j],b=lineB[j+1];
    for(const k of cellsFor(a,b)){
      if(!buckets.has(k))buckets.set(k,[]);
      buckets.get(k).push(j);
    }
  }
  const results=[],seen=new Set();
  for(let i=0;i<segmentsA&&results.length<maxResults;i++){
    const a=lineA[i],b=lineA[i+1],candidates=new Set();
    for(const k of cellsFor(a,b))for(const j of buckets.get(k)||[])candidates.add(j);
    for(const j of candidates){
      if(sameLine&&(j<=i||Math.abs(j-i)<=ignoreAdjacent))continue;
      const c=lineB[j],d=lineB[j+1];
      const minAx=Math.min(a.x,b.x),maxAx=Math.max(a.x,b.x),minAz=Math.min(a.z,b.z),maxAz=Math.max(a.z,b.z);
      if(maxAx<Math.min(c.x,d.x)-1e-8||minAx>Math.max(c.x,d.x)+1e-8||
         maxAz<Math.min(c.z,d.z)-1e-8||minAz>Math.max(c.z,d.z)+1e-8)continue;
      const denominator=(b.x-a.x)*(d.z-c.z)-(b.z-a.z)*(d.x-c.x);
      if(Math.abs(denominator)<1e-9)continue;
      const t=((c.x-a.x)*(d.z-c.z)-(c.z-a.z)*(d.x-c.x))/denominator;
      const u=((c.x-a.x)*(b.z-a.z)-(c.z-a.z)*(b.x-a.x))/denominator;
      if(t < -1e-5||t > 1+1e-5||u < -1e-5||u > 1+1e-5)continue;
      const pair=i+":"+j;
      if(seen.has(pair))continue;
      seen.add(pair);
      results.push({segmentA:i,segmentB:j,x:a.x+t*(b.x-a.x),z:a.z+t*(b.z-a.z)});
      if(results.length>=maxResults)break;
    }
  }
  return results;
}

/**
 * Driftdeal road ribbon generator — engine-agnostic geometry core.
 * curve: getPointAt(u), getTangentAt(u); sampleHeight(x,z): terrain elevation.
 */
export function buildRoadRibbon({
  curve, sampleHeight, segments = 700,
  roadWidth = 12, shoulderWidth = 18,
  roadWidthAt = null, shoulderWidthAt = null,
  bankAt = null, heightOffsetAt = null,
  roadClearance = 0.22, shoulderClearance = 0.12,
  maxBankRadians = 0.14
}) {
  if (!curve || typeof curve.getPointAt !== "function" || typeof curve.getTangentAt !== "function")
    throw new TypeError("curve must provide getPointAt(u) and getTangentAt(u)");
  if (typeof sampleHeight !== "function") throw new TypeError("sampleHeight(x,z) must be a function");
  if (!Number.isInteger(segments) || segments < 2) throw new RangeError("segments must be an integer >= 2");
  if (!(roadWidth > 0) || !(shoulderWidth >= roadWidth)) throw new RangeError("widths must satisfy shoulderWidth >= roadWidth > 0");
  if (!(roadClearance > shoulderClearance) || shoulderClearance < 0)
    throw new RangeError("roadClearance must be greater than non-negative shoulderClearance");
  if (!(maxBankRadians >= 0 && maxBankRadians < Math.PI / 3)) throw new RangeError("maxBankRadians is outside a safe range");

  const stations = [];
  let previousSide = null;
  let previousPoint = null;
  let cumulativeDistance = 0;
  let minSpacing = Infinity, maxSpacing = 0, minRadius = Infinity;

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const point = curve.getPointAt(u);
    const tangent = curve.getTangentAt(u);
    if (![point.x, point.z, tangent.x, tangent.z].every(Number.isFinite))
      throw new Error("curve returned non-finite coordinates at u=" + u);
    const tangentLength = Math.hypot(tangent.x, tangent.z);
    if (tangentLength < 1e-8) throw new Error("curve has a degenerate horizontal tangent at u=" + u);

    const tx = tangent.x / tangentLength, tz = tangent.z / tangentLength;
    let sx = tz, sz = -tx;
    if (previousSide && sx * previousSide.x + sz * previousSide.z < 0) { sx = -sx; sz = -sz; }
    previousSide = { x: sx, z: sz };

    if (previousPoint) {
      const spacing = Math.hypot(point.x - previousPoint.x, point.z - previousPoint.z);
      if (spacing < 1e-7) throw new Error("curve contains duplicate consecutive stations near u=" + u);
      cumulativeDistance += spacing;
      minSpacing = Math.min(minSpacing, spacing);
      maxSpacing = Math.max(maxSpacing, spacing);
      const prevT = previousPoint.tangent;
      const dot = Math.max(-1, Math.min(1, prevT.x * tx + prevT.z * tz));
      const angle = Math.acos(dot);
      if (angle > 1e-6) minRadius = Math.min(minRadius, spacing / angle);
    }

    const terrainAtCenter = sampleHeight(point.x, point.z);
    if (!Number.isFinite(terrainAtCenter)) throw new Error("sampleHeight returned non-finite center elevation at u=" + u);
    const offset = heightOffsetAt ? heightOffsetAt(u, point, cumulativeDistance) : 0;
    if (!Number.isFinite(offset)) throw new TypeError("heightOffsetAt returned a non-finite value");
    const centerY = (Number.isFinite(point.y) ? point.y : terrainAtCenter) + offset;
    const roadW = roadWidthAt ? roadWidthAt(u, point, cumulativeDistance) : roadWidth;
    const shoulderW = shoulderWidthAt ? shoulderWidthAt(u, point, cumulativeDistance) : shoulderWidth;
    if (!Number.isFinite(roadW) || !Number.isFinite(shoulderW) || !(roadW > 0) || !(shoulderW >= roadW))
      throw new RangeError("width profiles must satisfy shoulderWidth >= roadWidth > 0 at u=" + u);

    let bank = bankAt ? bankAt(u, point, tangent, cumulativeDistance) : 0;
    if (!Number.isFinite(bank)) throw new TypeError("bankAt returned a non-finite value");
    bank = Math.max(-maxBankRadians, Math.min(maxBankRadians, bank));

    stations.push({ u, distance: cumulativeDistance, x: point.x, y: centerY, z: point.z,
      sx, sz, tx, tz, terrainAtCenter, roadW, shoulderW, bank });
    previousPoint = { x: point.x, z: point.z, tangent: { x: tx, z: tz } };
  }

  const selfIntersections=findPolylineIntersections(stations);

  function buildStrip(widthSelector, clearance) {
    const positions = [], uvs = [], indices = [], leftEdge = [], rightEdge = [];
    let minTerrainClearance = Infinity, maxTerrainClearance = -Infinity;
    for (let i = 0; i <= segments; i++) {
      const s = stations[i], half = widthSelector(s) * 0.5;
      const vertex = lateral => {
        const x = s.x + s.sx * lateral, z = s.z + s.sz * lateral;
        const terrain = sampleHeight(x, z);
        if (!Number.isFinite(terrain)) throw new Error("sampleHeight returned non-finite edge elevation at station " + i);
        // The road cross-section is controlled only by its own bank profile, never by terrain slope.
        const y = s.y + Math.tan(s.bank) * lateral + clearance;
        const gap = y - terrain;
        minTerrainClearance = Math.min(minTerrainClearance, gap);
        maxTerrainClearance = Math.max(maxTerrainClearance, gap);
        return { x, y, z };
      };
      const left = vertex(-half), right = vertex(half);
      positions.push(left.x,left.y,left.z,right.x,right.y,right.z);
      uvs.push(0,s.distance / 8,1,s.distance / 8);
      leftEdge.push(left); rightEdge.push(right);
      if (i < segments) {
        const n = i * 2;
        indices.push(n,n+2,n+1,n+1,n+2,n+3);
      }
    }
    return {
      positions: new Float32Array(positions),
      uvs: new Float32Array(uvs),
      indices: new Uint32Array(indices),
      leftEdge, rightEdge, minTerrainClearance, maxTerrainClearance
    };
  }

  const road = buildStrip(s => s.roadW, roadClearance);
  const shoulder = buildStrip(s => s.shoulderW, shoulderClearance);
  let minRoadWidth = Infinity, maxRoadWidth = 0, minShoulderWidth = Infinity, maxShoulderWidth = 0;
  let maxAbsBankRadians = 0;
  for (const s of stations) {
    minRoadWidth = Math.min(minRoadWidth,s.roadW); maxRoadWidth = Math.max(maxRoadWidth,s.roadW);
    minShoulderWidth = Math.min(minShoulderWidth,s.shoulderW); maxShoulderWidth = Math.max(maxShoulderWidth,s.shoulderW);
    maxAbsBankRadians = Math.max(maxAbsBankRadians,Math.abs(s.bank));
  }
  const roadLeftCrossings=findPolylineIntersections(road.leftEdge);
  const roadRightCrossings=findPolylineIntersections(road.rightEdge);
  const shoulderLeftCrossings=findPolylineIntersections(shoulder.leftEdge);
  const shoulderRightCrossings=findPolylineIntersections(shoulder.rightEdge);
  const roadFoldCrossings=findPolylineIntersections(road.leftEdge,road.rightEdge);
  const shoulderFoldCrossings=findPolylineIntersections(shoulder.leftEdge,shoulder.rightEdge);
  const offsetIntersections=[
    ...roadLeftCrossings.map(v=>({...v,boundary:"road-left"})),
    ...roadRightCrossings.map(v=>({...v,boundary:"road-right"})),
    ...shoulderLeftCrossings.map(v=>({...v,boundary:"shoulder-left"})),
    ...shoulderRightCrossings.map(v=>({...v,boundary:"shoulder-right"})),
    ...roadFoldCrossings.map(v=>({...v,boundary:"road-cross-edge"})),
    ...shoulderFoldCrossings.map(v=>({...v,boundary:"shoulder-cross-edge"}))
  ];
  let maxAbsGradePercent=0,elevationGain=0,elevationLoss=0;
  for(let i=1;i<stations.length;i++){
    const a=stations[i-1],b=stations[i],dx=Math.hypot(b.x-a.x,b.z-a.z);
    const rise=b.y-a.y,grade=dx>1e-8?rise/dx*100:0;
    maxAbsGradePercent=Math.max(maxAbsGradePercent,Math.abs(grade));
    if(rise>0)elevationGain+=rise;else elevationLoss-=rise;
  }
  const diagnostics = {
    stationCount: stations.length, roadVertexCount: road.positions.length / 3,
    shoulderVertexCount: shoulder.positions.length / 3,
    routeLength: cumulativeDistance, minStationSpacing: minSpacing,
    maxStationSpacing: maxSpacing, minEstimatedRadius: minRadius,
    minRoadWidth, maxRoadWidth, minShoulderWidth, maxShoulderWidth,
    maxAbsBankRadians, maxAbsGradePercent, elevationGain, elevationLoss,
    selfIntersectionCount:selfIntersections.length, selfIntersections:selfIntersections.slice(0,20),
    roadBoundaryIntersectionCount:roadLeftCrossings.length+roadRightCrossings.length,
    shoulderBoundaryIntersectionCount:shoulderLeftCrossings.length+shoulderRightCrossings.length,
    roadFoldIntersectionCount:roadFoldCrossings.length,
    shoulderFoldIntersectionCount:shoulderFoldCrossings.length,
    offsetIntersectionCount:offsetIntersections.length,
    offsetIntersections:offsetIntersections.slice(0,20),
    roadMinTerrainClearance: road.minTerrainClearance,
    shoulderMinTerrainClearance: shoulder.minTerrainClearance,
    finite: [...road.positions,...shoulder.positions].every(Number.isFinite)
  };
  if (!diagnostics.finite) throw new Error("generated geometry contains non-finite coordinates");
  return { road, shoulder, stations, diagnostics, selfIntersections, offsetIntersections };
}

export function toThreeGeometry(THREE, ribbon) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(ribbon.positions,3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(ribbon.uvs,2));
  geometry.setIndex(new THREE.BufferAttribute(ribbon.indices,1));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}
