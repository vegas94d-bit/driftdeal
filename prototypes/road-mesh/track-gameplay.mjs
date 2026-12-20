/**
 * Gameplay-oriented track analysis and non-destructive route edits.
 *
 * The imported route remains the reference. Edits produce a separate route
 * with the same station order and provenance fields, so playable geometry can
 * diverge from geography without silently rewriting source data.
 */

function validatePoints(points) {
  if (!Array.isArray(points) || points.length < 3)
    throw new TypeError("at least three route points are required");
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (!p || ![p.x, p.z].every(Number.isFinite) ||
        (p.y !== null && p.y !== undefined && !Number.isFinite(p.y)))
      throw new TypeError("route point " + i + " must have finite x/z and optional finite y");
    if (i && Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z) < 1e-5)
      throw new RangeError("route contains duplicate adjacent points at index " + i);
  }
}

function cumulativeDistances(points) {
  const distances = [0];
  for (let i = 1; i < points.length; i++)
    distances.push(distances[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z));
  return distances;
}

function curvatureAt(points, index, window) {
  const a = points[Math.max(0, index - window)];
  const b = points[index];
  const c = points[Math.min(points.length - 1, index + window)];
  const ab = Math.hypot(b.x - a.x, b.z - a.z);
  const bc = Math.hypot(c.x - b.x, c.z - b.z);
  const ca = Math.hypot(a.x - c.x, a.z - c.z);
  if (ab < 1e-5 || bc < 1e-5 || ca < 1e-5) return 0;
  const cross = (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
  return 2 * cross / (ab * bc * ca);
}

/**
 * Classifies the route into corner and transition sections. Radius thresholds
 * are game-design defaults, not road-engineering limits.
 */
export function analyzeTrackFlow(points, {
  curvatureWindow = 2,
  straightRadius = 140,
  fastCornerRadius = 75,
  tightCornerRadius = 32,
  minimumSectionLength = 12
} = {}) {
  validatePoints(points);
  if (!Number.isInteger(curvatureWindow) || curvatureWindow < 1)
    throw new RangeError("curvatureWindow must be a positive integer");
  if (!(straightRadius > fastCornerRadius && fastCornerRadius > tightCornerRadius && tightCornerRadius > 0))
    throw new RangeError("radius thresholds must satisfy straight > fast > tight > 0");
  if (!Number.isFinite(minimumSectionLength) || minimumSectionLength < 0)
    throw new RangeError("minimumSectionLength must be non-negative");

  const distances = cumulativeDistances(points);
  const stations = points.map((point, index) => {
    const curvature = curvatureAt(points, index, curvatureWindow);
    const radius = Math.abs(curvature) < 1e-7 ? Infinity : 1 / Math.abs(curvature);
    const direction = curvature > 1e-7 ? "right" : curvature < -1e-7 ? "left" : "straight";
    const previous = points[Math.max(0, index - 1)];
    const next = points[Math.min(points.length - 1, index + 1)];
    const horizontal = Math.hypot(next.x - previous.x, next.z - previous.z);
    const gradePercent = horizontal > 1e-5 && Number.isFinite(previous.y) && Number.isFinite(next.y)
      ? (next.y - previous.y) / horizontal * 100 : 0;
    const type = radius >= straightRadius ? "straight"
      : radius >= fastCornerRadius ? "fast"
      : radius >= tightCornerRadius ? "medium" : "tight";
    return {
      index, distance: distances[index], x: point.x, y: point.y ?? null, z: point.z,
      curvature, radius, direction, type, gradePercent,
      width: Number.isFinite(point.width) ? point.width : 6.5
    };
  });

  // Group adjacent stations by turn direction. Small straight gaps are retained
  // as transitions rather than being merged into a corner.
  const sections = [];
  let active = null;
  for (const station of stations) {
    const isCorner = station.direction !== "straight";
    if (!isCorner) {
      if (active) { sections.push(active); active = null; }
      continue;
    }
    if (!active || active.direction !== station.direction) {
      if (active) sections.push(active);
      active = {
        direction: station.direction, startIndex: station.index, endIndex: station.index,
        startDistance: station.distance, endDistance: station.distance,
        minRadius: station.radius, maxGradePercent: Math.abs(station.gradePercent),
        stationCount: 1, tightCount: station.type === "tight" ? 1 : 0,
        mediumCount: station.type === "medium" ? 1 : 0, fastCount: station.type === "fast" ? 1 : 0
      };
    } else {
      active.endIndex = station.index;
      active.endDistance = station.distance;
      active.minRadius = Math.min(active.minRadius, station.radius);
      active.maxGradePercent = Math.max(active.maxGradePercent, Math.abs(station.gradePercent));
      active.stationCount++;
      active[station.type + "Count"]++;
    }
  }
  if (active) sections.push(active);

  const usableSections = sections.filter(section => section.endDistance - section.startDistance >= minimumSectionLength);
  const cornerCount = usableSections.length;
  const directionChanges = usableSections.slice(1).filter((section, i) => section.direction !== usableSections[i].direction).length;
  return {
    stations,
    sections: usableSections.map((section, index) => ({
      ...section, id: "corner-" + String(index + 1).padStart(2, "0"),
      character: section.minRadius < tightCornerRadius ? "hairpin-candidate"
        : section.minRadius < fastCornerRadius ? "technical"
        : "flowing"
    })),
    diagnostics: {
      routeLength: distances[distances.length - 1],
      stationCount: points.length,
      cornerCount,
      directionChanges,
      minRadius: Math.min(...stations.map(s => s.radius)),
      maxAbsGradePercent: Math.max(...stations.map(s => Math.abs(s.gradePercent))),
      meanWidth: stations.reduce((sum, s) => sum + s.width, 0) / stations.length
    }
  };
}

/**
 * Applies explicit, distance-bounded artistic edits to a copy of the route.
 * Supported edits: lateralOffset (metres), elevationOffset (metres), width
 * (full road width in metres). Edits are ordered; later matching edits win.
 */
function smoothstep01(value) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

function editWeight(distance, edit) {
  const blendIn = edit.blendIn ?? 0;
  const blendOut = edit.blendOut ?? 0;
  if (!Number.isFinite(blendIn) || blendIn < 0 ||
      !Number.isFinite(blendOut) || blendOut < 0)
    throw new RangeError("blendIn and blendOut must be non-negative distances");
  if (distance < edit.from - blendIn || distance > edit.to + blendOut) return 0;
  if (blendIn > 0 && distance < edit.from)
    return smoothstep01((distance - (edit.from - blendIn)) / blendIn);
  if (blendOut > 0 && distance > edit.to)
    return 1 - smoothstep01((distance - edit.to) / blendOut);
  return distance >= edit.from && distance <= edit.to ? 1 : 0;
}

/**
 * Applies ordered, distance-bounded artistic edits to a copy of the route.
 * blendIn/blendOut extend each edit's influence beyond its full-strength
 * [from,to] interval, using smoothstep envelopes to avoid geometry kinks.
 * Later edits blend over earlier values; the source route is never mutated.
 */
export function applyGameplayEdits(points, edits = []) {
  validatePoints(points);
  if (!Array.isArray(edits)) throw new TypeError("edits must be an array");
  const distances = cumulativeDistances(points);
  for (const edit of edits) {
    if (!edit || !Number.isFinite(edit.from) || !Number.isFinite(edit.to) ||
        edit.from < 0 || edit.to < edit.from)
      throw new RangeError("each edit needs a valid from/to distance range");
    if (edit.lateralOffset !== undefined && !Number.isFinite(edit.lateralOffset))
      throw new TypeError("lateralOffset must be finite");
    if (edit.elevationOffset !== undefined && !Number.isFinite(edit.elevationOffset))
      throw new TypeError("elevationOffset must be finite");
    if (edit.width !== undefined &&
        (!Number.isFinite(edit.width) || edit.width < 3.5 || edit.width > 18))
      throw new RangeError("gameplay road width must be between 3.5m and 18m");
    // Validate blend distances even if no station happens to enter the envelope.
    editWeight(edit.from, edit);
  }

  const output = points.map((point, index) => {
    let lateralOffset = 0, elevationOffset = 0;
    let width = Number.isFinite(point.width) ? point.width : 6.5;
    for (const edit of edits) {
      const weight = editWeight(distances[index], edit);
      if (weight <= 0) continue;
      if (edit.lateralOffset !== undefined)
        lateralOffset += edit.lateralOffset * weight;
      if (edit.elevationOffset !== undefined)
        elevationOffset += edit.elevationOffset * weight;
      if (edit.width !== undefined)
        width += (edit.width - width) * weight;
    }
    const before = points[Math.max(0, index - 1)], after = points[Math.min(points.length - 1, index + 1)];
    const length = Math.hypot(after.x - before.x, after.z - before.z) || 1;
    const nx = (after.z - before.z) / length, nz = -(after.x - before.x) / length;
    return {
      ...point,
      x: point.x + nx * lateralOffset,
      y: Number.isFinite(point.y) ? point.y + elevationOffset : point.y,
      z: point.z + nz * lateralOffset,
      width,
      sourceIndex: index,
      sourceDistance: distances[index],
      gameplayOffset: { lateral: lateralOffset, elevation: elevationOffset }
    };
  });

  let maxLateralChangePerMeter = 0, maxWidthChangePerMeter = 0, maxElevationChangePerMeter = 0;
  for (let i = 1; i < output.length; i++) {
    const ds = distances[i] - distances[i - 1];
    maxLateralChangePerMeter = Math.max(maxLateralChangePerMeter,
      Math.abs(output[i].gameplayOffset.lateral - output[i - 1].gameplayOffset.lateral) / ds);
    maxElevationChangePerMeter = Math.max(maxElevationChangePerMeter,
      Math.abs(output[i].gameplayOffset.elevation - output[i - 1].gameplayOffset.elevation) / ds);
    maxWidthChangePerMeter = Math.max(maxWidthChangePerMeter,
      Math.abs(output[i].width - output[i - 1].width) / ds);
  }
  return {
    points: output,
    diagnostics: {
      routeLength: distances[distances.length - 1],
      editedPointCount: output.filter((point, i) =>
        Math.hypot(point.x - points[i].x, point.z - points[i].z) > 1e-8 ||
        point.y !== points[i].y || point.width !== (Number.isFinite(points[i].width) ? points[i].width : 6.5)
      ).length,
      maxLateralChangePerMeter,
      maxWidthChangePerMeter,
      maxElevationChangePerMeter,
      sourcePreserved: points.every((point, i) =>
        point.x === points[i].x && point.z === points[i].z && point.y === points[i].y
      )
    }
  };
}
