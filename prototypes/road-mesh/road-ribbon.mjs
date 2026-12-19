/**
 * Driftdeal road ribbon generator.
 * Pure geometry builder: no Three.js dependency.
 *
 * The curve must expose getPointAt(u) and getTangentAt(u), returning
 * objects with x/y/z. sampleHeight(x,z) returns terrain elevation.
 */
export function buildRoadRibbon({
  curve,
  sampleHeight,
  segments = 700,
  roadWidth = 12,
  shoulderWidth = 18,
  roadWidthAt = null,
  shoulderWidthAt = null,
  bankAt = null,
  clearance = 0.18,
  maxBankRadians = 0.14
}) {
  if (!curve || typeof curve.getPointAt !== "function" || typeof curve.getTangentAt !== "function") {
    throw new TypeError("curve must provide getPointAt(u) and getTangentAt(u)");
  }
  if (typeof sampleHeight !== "function") {
    throw new TypeError("sampleHeight(x, z) must be a function");
  }
  if (!Number.isInteger(segments) || segments < 2) {
    throw new RangeError("segments must be an integer >= 2");
  }
  if (!(roadWidth > 0) || !(shoulderWidth >= roadWidth)) {
    throw new RangeError("widths must satisfy shoulderWidth >= roadWidth > 0");
  }

  const stations = [];
  let previousSide = null;
  let previousPoint = null;

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const point = curve.getPointAt(u);
    const tangent = curve.getTangentAt(u);
    const tangentLength = Math.hypot(tangent.x, tangent.z);
    if (!Number.isFinite(tangentLength) || tangentLength < 1e-8) {
      throw new Error("curve has a degenerate horizontal tangent at u=" + u);
    }

    const tx = tangent.x / tangentLength;
    const tz = tangent.z / tangentLength;
    let sx = tz;
    let sz = -tx;

    if (previousSide && sx * previousSide.x + sz * previousSide.z < 0) {
      sx = -sx;
      sz = -sz;
    }
    previousSide = { x: sx, z: sz };

    const terrainAtCenter = sampleHeight(point.x, point.z);
    const centerY = Number.isFinite(point.y) ? point.y : terrainAtCenter;
    const roadW = roadWidthAt ? roadWidthAt(u, point) : roadWidth;
    const shoulderW = shoulderWidthAt ? shoulderWidthAt(u, point) : shoulderWidth;
    if (!(roadW > 0) || !(shoulderW >= roadW)) {
      throw new RangeError("width profile must satisfy shoulderWidth >= roadWidth > 0 at u=" + u);
    }

    let bank = bankAt ? bankAt(u, point, tangent) : 0;
    if (!Number.isFinite(bank)) throw new TypeError("bankAt returned a non-finite value");
    bank = Math.max(-maxBankRadians, Math.min(maxBankRadians, bank));

    stations.push({
      u, x: point.x, y: centerY, z: point.z,
      sx, sz, terrainAtCenter, roadW, shoulderW, bank
    });
    previousPoint = point;
  }

  function buildStrip(widthSelector, sideMin, sideMax) {
    const positions = [];
    const uvs = [];
    const indices = [];
    const leftEdge = [];
    const rightEdge = [];

    for (let i = 0; i <= segments; i++) {
      const s = stations[i];
      const halfWidth = widthSelector(s) * 0.5;
      const lateralA = sideMin * halfWidth;
      const lateralB = sideMax * halfWidth;

      const makeVertex = lateral => {
        const x = s.x + s.sx * lateral;
        const z = s.z + s.sz * lateral;
        const terrainDelta = sampleHeight(x, z) - s.terrainAtCenter;
        const y = s.y + terrainDelta + Math.tan(s.bank) * lateral + clearance;
        return { x, y, z };
      };

      const a = makeVertex(lateralA);
      const b = makeVertex(lateralB);
      positions.push(a.x, a.y, a.z, b.x, b.y, b.z);
      uvs.push(0, s.u * 18, 1, s.u * 18);
      leftEdge.push(a);
      rightEdge.push(b);

      if (i < segments) {
        const v = i * 2;
        indices.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
      }
    }

    return {
      positions: new Float32Array(positions),
      uvs: new Float32Array(uvs),
      indices: new Uint32Array(indices),
      leftEdge,
      rightEdge
    };
  }

  // The full shoulder strip is a base layer; asphalt is an independent overlay.
  const road = buildStrip(s => s.roadW, -1, 1);
  const shoulder = buildStrip(s => s.shoulderW, -1, 1);

  const diagnostics = {
    stationCount: stations.length,
    roadVertexCount: road.positions.length / 3,
    shoulderVertexCount: shoulder.positions.length / 3,
    minRoadWidth: Math.min(...stations.map(s => s.roadW)),
    maxRoadWidth: Math.max(...stations.map(s => s.roadW)),
    minShoulderWidth: Math.min(...stations.map(s => s.shoulderW)),
    maxShoulderWidth: Math.max(...stations.map(s => s.shoulderW)),
    maxAbsBankRadians: Math.max(...stations.map(s => Math.abs(s.bank))),
    finite: [...road.positions, ...shoulder.positions].every(Number.isFinite)
  };

  if (!diagnostics.finite) throw new Error("generated geometry contains non-finite coordinates");

  return { road, shoulder, stations, diagnostics };
}

/**
 * Convert a pure ribbon result into a THREE.BufferGeometry.
 * Kept separate so the generator itself remains engine-agnostic.
 */
export function toThreeGeometry(THREE, ribbon) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(ribbon.positions, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(ribbon.uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(ribbon.indices, 1));
  geometry.computeVertexNormals();
  return geometry;
}
