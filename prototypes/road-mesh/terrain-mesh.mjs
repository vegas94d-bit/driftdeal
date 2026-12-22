import { gradeTerrainCorridor } from "./terrain-grading.mjs";

/**
 * Builds an indexed terrain mesh from a regular DEM tile and grades its
 * elevations against the road corridor. The DEM grid is the authoritative
 * topology: vertices and triangle connectivity are preserved, only Y changes.
 *
 * elevations are row-major (z first): index = row * columns + column.
 * refineFactor bilinearly densifies the DEM before grading so road shoulders
 * are not limited to the source DEM's coarse vertex spacing.
 */
export function buildGradedTerrainMesh({
  originX, originZ, columns, rows, spacingX, spacingZ,
  elevations, stations, foundationHalfWidth = null, refineFactor = 1,
  maxDistance = 60, flatMargin = 0.7, roadDatumOffset = 0.19,
  fillSlope = 0.67, cutSlope = 1
}) {
  if (![originX, originZ, spacingX, spacingZ].every(Number.isFinite))
    throw new TypeError("grid origin and spacing must be finite");
  if (!(spacingX > 0) || !(spacingZ > 0))
    throw new RangeError("grid spacing must be positive");
  if (!Number.isInteger(columns) || columns < 2 || !Number.isInteger(rows) || rows < 2)
    throw new RangeError("grid columns and rows must be integers >= 2");
  if (!Array.isArray(elevations) && !ArrayBuffer.isView(elevations))
    throw new TypeError("elevations must be an array or typed array");
  if (!Number.isInteger(refineFactor) || refineFactor < 1 || refineFactor > 16)
    throw new RangeError("refineFactor must be an integer from 1 to 16");
  if (elevations.length !== columns * rows)
    throw new RangeError("elevation count must equal columns * rows");
  for (let i = 0; i < elevations.length; i++)
    if (!Number.isFinite(elevations[i])) throw new TypeError("non-finite DEM elevation at index " + i);

  const sourceColumns = columns, sourceRows = rows;
  const sourceSpacingX = spacingX, sourceSpacingZ = spacingZ;
  columns = (sourceColumns - 1) * refineFactor + 1;
  rows = (sourceRows - 1) * refineFactor + 1;
  spacingX = sourceSpacingX / refineFactor;
  spacingZ = sourceSpacingZ / refineFactor;
  const sourceSamples = new Array(columns * rows);
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const gx = column / refineFactor, gz = row / refineFactor;
      const x0 = Math.floor(gx), z0 = Math.floor(gz);
      const x1 = Math.min(sourceColumns - 1, x0 + 1), z1 = Math.min(sourceRows - 1, z0 + 1);
      const tx = gx - x0, tz = gz - z0;
      const h00 = elevations[z0 * sourceColumns + x0];
      const h10 = elevations[z0 * sourceColumns + x1];
      const h01 = elevations[z1 * sourceColumns + x0];
      const h11 = elevations[z1 * sourceColumns + x1];
      const top = h00 + (h10 - h00) * tx;
      const bottom = h01 + (h11 - h01) * tx;
      sourceSamples[row * columns + column] = {
        x: originX + column * spacingX,
        z: originZ + row * spacingZ,
        y: top + (bottom - top) * tz
      };
    }
  }

  const grading = gradeTerrainCorridor({
    samples: sourceSamples, stations, foundationHalfWidth, maxDistance,
    flatMargin, roadDatumOffset, fillSlope, cutSlope
  });

  const positions = new Float32Array(sourceSamples.length * 3);
  for (let i = 0; i < grading.samples.length; i++) {
    const p = grading.samples[i], offset = i * 3;
    positions[offset] = p.x;
    positions[offset + 1] = p.y;
    positions[offset + 2] = p.z;
  }

  // Grid faces are wound so their geometric normals point toward +Y.
  const indices = new Uint32Array((columns - 1) * (rows - 1) * 6);
  let cursor = 0;
  for (let row = 0; row < rows - 1; row++) {
    for (let column = 0; column < columns - 1; column++) {
      const a = row * columns + column, b = a + 1;
      const c = a + columns, d = c + 1;
      indices[cursor++] = a; indices[cursor++] = c; indices[cursor++] = b;
      indices[cursor++] = b; indices[cursor++] = c; indices[cursor++] = d;
    }
  }

  const bounds = {
    minX: originX, maxX: originX + (columns - 1) * spacingX,
    minZ: originZ, maxZ: originZ + (rows - 1) * spacingZ,
    minY: Infinity, maxY: -Infinity
  };
  for (let i = 1; i < positions.length; i += 3) {
    bounds.minY = Math.min(bounds.minY, positions[i]);
    bounds.maxY = Math.max(bounds.maxY, positions[i]);
  }

  return {
    positions, indices, columns, rows, bounds,
    grading: grading.diagnostics,
    diagnostics: {
      vertexCount: sourceSamples.length, triangleCount: indices.length / 3,
      gridSpacingX: spacingX, gridSpacingZ: spacingZ, refineFactor,
      sourceColumns, sourceRows, topologyPreserved: true,
      finite: [...positions].every(Number.isFinite)
    }
  };
}

/** Converts the engine-agnostic mesh to a Three.js BufferGeometry. */
export function toThreeTerrainGeometry(THREE, mesh) {
  if (!THREE?.BufferGeometry || !THREE?.BufferAttribute)
    throw new TypeError("THREE must provide BufferGeometry and BufferAttribute");
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(mesh.positions, 3));
  geometry.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

// Match the b-c diagonal used by the index buffer, including the last row/column.
export function terrainSampler({positions, columns, rows, bounds, diagnostics}) {
  return (x,z) => {
    const gx=(x-bounds.minX)/diagnostics.gridSpacingX;
    const gz=(z-bounds.minZ)/diagnostics.gridSpacingZ;
    if (gx < -1e-7 || gz < -1e-7 || gx > columns-1+1e-7 || gz > rows-1+1e-7)
      throw new RangeError("outside graded terrain");
    const i=Math.max(0,Math.min(columns-2,Math.floor(gx)));
    const j=Math.max(0,Math.min(rows-2,Math.floor(gz)));
    const u=gx-i,v=gz-j,k=3*(j*columns+i)+1;
    const a=positions[k],b=positions[k+3],c=positions[k+3*columns],d=positions[k+3*columns+3];
    return u+v<=1 ? a+(b-a)*u+(c-a)*v : d+(c-d)*(1-u)+(b-d)*(1-v);
  };
}

export function minimumGap(strip, height) {
  let gap=Infinity;
  for (let i=0;i<strip.leftEdge.length;i++) {
    const a=strip.leftEdge[i], b=strip.rightEdge[i];
    for(let j=0;j<=16;j++){
      const t=j/16;
      gap=Math.min(gap,a.y+(b.y-a.y)*t-height(a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t));
    }
  }
  return gap;
}

// Keep a cell only when all four corners fit inside one station's disc.
// Convexity then guarantees the entire face lies inside the corridor.
export function corridorIndices(mesh,stations,radius=50) {
  const {columns,rows,bounds,diagnostics,indices}=mesh;
  const dx=diagnostics.gridSpacingX,dz=diagnostics.gridSpacingZ;
  const keep=new Uint8Array((columns-1)*(rows-1));
  for(const p of stations){
    const x=p.x-bounds.minX,z=p.z-bounds.minZ;
    const first=Math.max(0,Math.ceil((z-radius)/dz));
    const last=Math.min(rows-2,Math.floor((z+radius)/dz)-1);
    for(let j=first;j<=last;j++){
      const farZ=Math.max(Math.abs(j*dz-z),Math.abs((j+1)*dz-z));
      const span=Math.sqrt(Math.max(0,radius**2-farZ**2));
      const lo=Math.max(0,Math.ceil((x-span)/dx));
      const hi=Math.min(columns-1,Math.floor((x+span)/dx));
      if(hi>lo)keep.fill(1,j*(columns-1)+lo,j*(columns-1)+hi);
    }
  }
  return indices.filter((_,i)=>keep[Math.floor(i/6)]);
}
