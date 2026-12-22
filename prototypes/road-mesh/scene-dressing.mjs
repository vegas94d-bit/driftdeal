/**
 * Deterministic, terrain-aware forest placement for the isolated road viewer.
 * Returns data only; rendering and instancing remain in the Three.js adapter.
 */
function hash01(x, z, seed) {
  let n = (Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263) + Math.imul(seed | 0, 1442695041)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function distanceToSegmentXZ(point, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const lengthSq = dx * dx + dz * dz;
  const t = lengthSq > 1e-12
    ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.z - a.z) * dz) / lengthSq))
    : 0;
  return Math.hypot(point.x - (a.x + dx * t), point.z - (a.z + dz * t));
}

export function buildForestPlacements({
  stations,
  sampleHeight,
  bounds = null,
  spacing = 17,
  roadClearance = 8,
  margin = 95,
  maxDistance = Infinity,
  seed = 41,
  density = 0.72,
  maxSlope = 0.9
}) {
  if (!Array.isArray(stations) || stations.length < 2)
    throw new TypeError("stations must contain at least two road samples");
  if (typeof sampleHeight !== "function")
    throw new TypeError("sampleHeight must be a function");
  if (!(spacing >= 4) || !Number.isFinite(spacing))
    throw new RangeError("spacing must be finite and >= 4 m");
  if (!(roadClearance >= 0) || !Number.isFinite(roadClearance))
    throw new RangeError("roadClearance must be finite and non-negative");
  if (!(margin >= 0) || !Number.isFinite(margin))
    throw new RangeError("margin must be finite and non-negative");
  if (!Number.isInteger(seed)) throw new TypeError("seed must be an integer");
  if (!(density > 0 && density <= 1)) throw new RangeError("density must be in (0, 1]");
  if (!(maxSlope > 0 && maxSlope < 3)) throw new RangeError("maxSlope must be in (0, 3)");
  for (const p of stations) {
    if (!p || ![p.x, p.z, p.shoulderW ?? 0].every(Number.isFinite))
      throw new TypeError("road stations must have finite x, z and optional shoulderW");
  }

  const minX = bounds?.minX ?? Math.min(...stations.map(p => p.x)) - margin;
  const maxX = bounds?.maxX ?? Math.max(...stations.map(p => p.x)) + margin;
  const minZ = bounds?.minZ ?? Math.min(...stations.map(p => p.z)) - margin;
  const maxZ = bounds?.maxZ ?? Math.max(...stations.map(p => p.z)) + margin;
  if (![minX, maxX, minZ, maxZ].every(Number.isFinite) || !(maxX > minX && maxZ > minZ))
    throw new RangeError("forest bounds must describe a finite area");

  const placements = [];
  let considered = 0, rejectedRoad = 0, rejectedSlope = 0, rejectedDensity = 0;
  const startX = Math.floor(minX / spacing), endX = Math.ceil(maxX / spacing);
  const startZ = Math.floor(minZ / spacing), endZ = Math.ceil(maxZ / spacing);

  for (let gz = startZ; gz <= endZ; gz++) {
    for (let gx = startX; gx <= endX; gx++) {
      considered++;
      const h = hash01(gx, gz, seed);
      if (h > density) { rejectedDensity++; continue; }
      const x = (gx + 0.18 + hash01(gx, gz, seed + 11) * 0.64) * spacing;
      const z = (gz + 0.18 + hash01(gx, gz, seed + 23) * 0.64) * spacing;
      if (x < minX || x > maxX || z < minZ || z > maxZ) continue;

      if(Number.isFinite(maxDistance) &&
          !stations.some(p=>(x-p.x)**2+(z-p.z)**2<=maxDistance**2)) continue;
      let nearest = Infinity;
      for (let i = 0; i < stations.length - 1; i++) {
        const a = stations[i], b = stations[i + 1];
        const radius = Math.max(a.shoulderW ?? 0, b.shoulderW ?? 0) * 0.5 + roadClearance;
        if (Math.abs(x - (a.x + b.x) * 0.5) > nearest + radius + Math.abs(b.x - a.x) ||
            Math.abs(z - (a.z + b.z) * 0.5) > nearest + radius + Math.abs(b.z - a.z)) continue;
        nearest = Math.min(nearest, distanceToSegmentXZ({ x, z }, a, b) - radius);
      }
      if (nearest <= 0) { rejectedRoad++; continue; }

      const y = sampleHeight(x, z);
      const dx = (sampleHeight(x + 2, z) - sampleHeight(x - 2, z)) / 4;
      const dz = (sampleHeight(x, z + 2) - sampleHeight(x, z - 2)) / 4;
      const slope = Math.hypot(dx, dz);
      if (![y, slope].every(Number.isFinite)) throw new Error("terrain sampler returned non-finite forest data");
      if (slope > maxSlope) { rejectedSlope++; continue; }

      placements.push({
        x, y, z,
        scale: 0.72 + hash01(gx, gz, seed + 37) * 0.82,
        rotation: hash01(gx, gz, seed + 53) * Math.PI * 2,
        tint: 0.82 + hash01(gx, gz, seed + 71) * 0.28,
        slope
      });
    }
  }

  return {
    placements,
    diagnostics: {
      considered,
      placed: placements.length,
      rejectedRoad,
      rejectedSlope,
      rejectedDensity,
      spacing,
      roadClearance,
      seed
    }
  };
}
