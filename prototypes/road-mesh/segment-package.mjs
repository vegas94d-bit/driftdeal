/**
 * Deterministic chainage-based extraction for gameplay-sized route segments.
 *
 * Input points are already in a local metric frame (x/z metres, optional y).
 * The reference route is never mutated. Output stations retain provenance
 * against the original route and include exact requested endpoints.
 */
import { analyzeTrackFlow, applyGameplayEdits } from "./track-gameplay.mjs";

function validateRoute(points) {
  if (!Array.isArray(points) || points.length < 2)
    throw new TypeError("at least two route points are required");
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z) ||
        (p.y !== undefined && p.y !== null && !Number.isFinite(p.y)))
      throw new TypeError("route point " + i + " must have finite x/z and optional finite y");
    if (i && Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z) < 1e-5)
      throw new RangeError("route contains duplicate adjacent points at index " + i);
  }
}

function distancesFor(points) {
  const distances = [0];
  for (let i = 1; i < points.length; i++)
    distances.push(distances[i - 1] + Math.hypot(
      points[i].x - points[i - 1].x, points[i].z - points[i - 1].z
    ));
  return distances;
}

function interpolatePoint(a, b, t) {
  const point = {
    x: a.x + (b.x - a.x) * t,
    z: a.z + (b.z - a.z) * t
  };
  point.y = Number.isFinite(a.y) && Number.isFinite(b.y)
    ? a.y + (b.y - a.y) * t : null;
  if (Number.isFinite(a.width) && Number.isFinite(b.width))
    point.width = a.width + (b.width - a.width) * t;
  else if (Number.isFinite(a.width))
    point.width = a.width;
  else if (Number.isFinite(b.width))
    point.width = b.width;
  return point;
}

/**
 * Extracts [from,to] chainage and resamples at a maximum spacing.
 * Distances are measured in the input route's local XY plane.
 */
export function extractRouteSegment(points, {
  from,
  to,
  spacing = 5
} = {}) {
  validateRoute(points);
  if (!Number.isFinite(from) || !Number.isFinite(to) || from < 0 || to <= from)
    throw new RangeError("from/to must define a positive in-route distance range");
  if (!Number.isFinite(spacing) || spacing <= 0)
    throw new RangeError("spacing must be a positive finite distance");

  const distances = distancesFor(points);
  const routeLength = distances[distances.length - 1];
  if (to > routeLength + 1e-7)
    throw new RangeError("segment end exceeds route length");

  const stations = [from];
  for (let d = from + spacing; d < to - 1e-7; d += spacing)
    stations.push(d);
  stations.push(to);

  const output = [];
  let segmentIndex = 0;
  for (const distance of stations) {
    while (segmentIndex < distances.length - 2 &&
           distances[segmentIndex + 1] < distance - 1e-9)
      segmentIndex++;
    const span = distances[segmentIndex + 1] - distances[segmentIndex];
    const t = Math.max(0, Math.min(1, (distance - distances[segmentIndex]) / span));
    output.push({
      ...interpolatePoint(points[segmentIndex], points[segmentIndex + 1], t),
      sourceDistance: distance,
      sourceSegmentIndex: segmentIndex,
      sourceT: t
    });
  }

  return {
    points: output,
    diagnostics: {
      sourceRouteLength: routeLength,
      from,
      to,
      segmentLength: to - from,
      stationCount: output.length,
      requestedSpacing: spacing,
      maximumActualSpacing: Math.max(...output.slice(1).map((p, i) =>
        p.sourceDistance - output[i].sourceDistance
      )),
      exactStart: Math.abs(output[0].sourceDistance - from) < 1e-8,
      exactEnd: Math.abs(output[output.length - 1].sourceDistance - to) < 1e-8
    }
  };
}

/**
 * Builds an isolated gameplay segment. Edits use segment-local distances;
 * each output point also retains global source chainage and source provenance.
 */
export function buildGameplaySegment(points, {
  from,
  to,
  spacing = 5,
  smooth = false,
  edits = [],
  analysisOptions = {}
} = {}) {
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from)
    throw new RangeError("from/to must define a positive in-route distance range");
  // The flow analyzer requires at least three stations. Tighten spacing for
  // very short segments rather than returning an unusable two-point package.
  const effectiveSpacing = Math.min(spacing, (to - from) / 2);
  const extracted = extractRouteSegment(points, { from, to, spacing: effectiveSpacing });
  const edited = applyGameplayEdits(smooth ? smoothProfile(extracted.points) : extracted.points, edits);
  const output = edited.points.map((point, outputIndex) => ({
    ...point,
    segmentDistance: point.sourceDistance,
    sourceDistance: extracted.points[outputIndex].sourceDistance
  }));
  return {
    points: output,
    analysis: analyzeTrackFlow(output, analysisOptions),
    diagnostics: {
      ...extracted.diagnostics,
      editedPointCount: edited.diagnostics.editedPointCount,
      maxLateralChangePerMeter: edited.diagnostics.maxLateralChangePerMeter,
      maxWidthChangePerMeter: edited.diagnostics.maxWidthChangePerMeter,
      maxElevationChangePerMeter: edited.diagnostics.maxElevationChangePerMeter,
      sourcePreserved: edited.diagnostics.sourcePreserved
    }
  };
}

// Shrink the symmetric window near endpoints to keep both anchors fixed.
function smoothProfile(points) {
  const d = distancesFor(points);
  return points.map((p, i) => {
    function average(key, radius) {
      const span = Math.min(radius, d[i], d.at(-1) - d[i]);
      if (!span || p[key] == null) return p[key];
      let total = 0, weight = 0;
      function accumulate(j) {
        if (points[j][key] == null) return;
        const w = 1 + Math.cos(Math.PI * (d[j] - d[i]) / span);
        total += points[j][key] * w;
        weight += w;
      }
      for (let j = i; j >= 0 && d[i] - d[j] <= span; j--) accumulate(j);
      for (let j = i+1; j < points.length && d[j] - d[i] <= span; j++) accumulate(j);
      return total / weight;
    }
    return {...p, x:average('x',28), z:average('z',28), y:average('y',48)};
  });
}
