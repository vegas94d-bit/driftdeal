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

  function segmentIntersection(a,b,c,d) {
    const cross=(p,q,r)=>(q.x-p.x)*(r.z-p.z)-(q.z-p.z)*(r.x-p.x);
    const denominator=(b.x-a.x)*(d.z-c.z)-(b.z-a.z)*(d.x-c.x);
    if(Math.abs(denominator)<1e-9) return null;
    const t=((c.x-a.x)*(d.z-c.z)-(c.z-a.z)*(d.x-c.x))/denominator;
    const u=((c.x-a.x)*(b.z-a.z)-(c.z-a.z)*(b.x-a.x))/denominator;
    if(t<=1e-5||t>=1-1e-5||u<=1e-5||u>=1-1e-5) return null;
    return {x:a.x+t*(b.x-a.x),z:a.z+t*(b.z-a.z)};
  }
  const selfIntersections=[];
  for(let i=0;i<stations.length-1;i++){
    for(let j=i+2;j<stations.length-1;j++){
      if(i===0&&j===stations.length-2) continue;
      const hit=segmentIntersection(stations[i],stations[i+1],stations[j],stations[j+1]);
      if(hit) selfIntersections.push({segmentA:i,segmentB:j,...hit});
    }
  }

  function buildStrip(widthSelector, clearance) {
    const positions = [], uvs = [], indices = [], leftEdge = [], rightEdge = [];
    let minTerrainClearance = Infinity, maxTerrainClearance = -Infinity;
    for (let i = 0; i <= segments; i++) {
      const s = stations[i], half = widthSelector(s) * 0.5;
      const vertex = lateral => {
        const x = s.x + s.sx * lateral, z = s.z + s.sz * lateral;
        const terrain = sampleHeight(x, z);
        if (!Number.isFinite(terrain)) throw new Error("sampleHeight returned non-finite edge elevation at station " + i);
        const y = s.y + (terrain - s.terrainAtCenter) + Math.tan(s.bank) * lateral + clearance;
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
        indices.push(n,n+1,n+2,n+1,n+3,n+2);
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
  const diagnostics = {
    stationCount: stations.length, roadVertexCount: road.positions.length / 3,
    shoulderVertexCount: shoulder.positions.length / 3,
    routeLength: cumulativeDistance, minStationSpacing: minSpacing,
    maxStationSpacing: maxSpacing, minEstimatedRadius: minRadius,
    minRoadWidth, maxRoadWidth, minShoulderWidth, maxShoulderWidth,
    maxAbsBankRadians, selfIntersectionCount:selfIntersections.length, selfIntersections:selfIntersections.slice(0,20),\n    roadMinTerrainClearance: road.minTerrainClearance,
    shoulderMinTerrainClearance: shoulder.minTerrainClearance,
    finite: [...road.positions,...shoulder.positions].every(Number.isFinite)
  };
  if (!diagnostics.finite) throw new Error("generated geometry contains non-finite coordinates");
  return { road, shoulder, stations, diagnostics, selfIntersections };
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
