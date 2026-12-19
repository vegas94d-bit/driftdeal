/**
 * Minimal, dependency-free GPX and regular-grid DEM ingestion.
 * Coordinates are converted to a local metric frame (x east, z south).
 */
const EARTH_RADIUS_M = 6371008.8;
const rad = d => d * Math.PI / 180;

export function parseGpx(xml) {
  if (typeof xml !== "string" || !xml.trim()) throw new TypeError("GPX XML text is required");
  const points = [];
  const tagPattern = /<(?:trkpt|rtept)\b([^>]*)>([\s\S]*?)<\/(?:trkpt|rtept)\s*>/gi;
  let match;
  while ((match = tagPattern.exec(xml))) {
    const attrs = match[1];
    const lat = Number((attrs.match(/\blat\s*=\s*["']([^"']+)["']/i)||[])[1]);
    const lon = Number((attrs.match(/\blon\s*=\s*["']([^"']+)["']/i)||[])[1]);
    const eleMatch = match[2].match(/<ele\b[^>]*>\s*([^<]+)\s*<\/ele>/i);
    const ele = eleMatch ? Number(eleMatch[1]) : null;
    if (!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)
      throw new Error("GPX contains invalid latitude/longitude");
    points.push({lat,lon,elevation:Number.isFinite(ele)?ele:null});
  }
  if (points.length < 2) throw new Error("GPX must contain at least two track or route points");
  return points;
}


function geoJsonCoordinateToPoint(coordinate) {
  if(!Array.isArray(coordinate)||coordinate.length<2)
    throw new TypeError("GeoJSON coordinates must contain longitude and latitude");
  const lon=Number(coordinate[0]),lat=Number(coordinate[1]);
  const elevation=coordinate.length>2&&Number.isFinite(Number(coordinate[2]))?Number(coordinate[2]):null;
  if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)
    throw new Error("GeoJSON contains invalid latitude/longitude");
  return {lat,lon,elevation};
}

/**
 * Parses a GeoJSON LineString, MultiLineString or FeatureCollection.
 * Multiple line fragments must form one connected route; disconnected features
 * are rejected rather than silently joined in an arbitrary order.
 */
export function parseGeoJsonRoute(input) {
  if(!input||typeof input!=="object") throw new TypeError("GeoJSON object is required");
  const geometries=[];
  const collect=value=>{
    if(!value)return;
    if(value.type==="FeatureCollection"){
      if(!Array.isArray(value.features))throw new TypeError("FeatureCollection.features must be an array");
      value.features.forEach(feature=>collect(feature?.geometry));
    } else if(value.type==="Feature") collect(value.geometry);
    else if(value.type==="GeometryCollection"){
      if(!Array.isArray(value.geometries))throw new TypeError("GeometryCollection.geometries must be an array");
      value.geometries.forEach(collect);
    } else if(value.type==="LineString") geometries.push(value.coordinates);
    else if(value.type==="MultiLineString"){
      if(!Array.isArray(value.coordinates))throw new TypeError("MultiLineString.coordinates must be an array");
      geometries.push(...value.coordinates);
    } else throw new TypeError("GeoJSON route must contain LineString or MultiLineString geometry");
  };
  collect(input);
  let lines=geometries.map(line=>{
    if(!Array.isArray(line)||line.length<2)throw new TypeError("each GeoJSON line must contain at least two coordinates");
    return line.map(geoJsonCoordinateToPoint);
  });
  if(!lines.length)throw new Error("GeoJSON contains no route lines");
  const same=(a,b)=>Math.abs(a.lon-b.lon)<1e-8&&Math.abs(a.lat-b.lat)<1e-8;
  const route=lines.shift();
  while(lines.length){
    let joined=false;
    for(let i=0;i<lines.length&&!joined;i++){
      const line=lines[i],first=line[0],last=line[line.length-1];
      if(same(route[route.length-1],first)){
        route.push(...line.slice(1));joined=true;
      } else if(same(route[route.length-1],last)){
        route.push(...line.slice(0,-1).reverse());joined=true;
      } else if(same(route[0],last)){
        route.unshift(...line.slice(0,-1));joined=true;
      } else if(same(route[0],first)){
        route.unshift(...line.slice(1).reverse());joined=true;
      }
      if(joined)lines.splice(i,1);
    }
    if(!joined)throw new Error("GeoJSON contains disconnected route fragments; select one continuous road");
  }
  return route;
}

/**
 * Parses an Overpass API JSON response containing OSM ways with `out geom`.
 * Only highway ways are selected when highway-tagged ways are present.
 * Fragments must form one unambiguous continuous chain; branches are rejected.
 */
export function parseOverpassRoute(input) {
  if(!input||typeof input!=="object"||!Array.isArray(input.elements))
    throw new TypeError("Overpass JSON must contain an elements array");
  const elements=input.elements;
  const nodes=new Map(elements.filter(e=>e?.type==="node"&&Number.isFinite(e.lat)&&Number.isFinite(e.lon))
    .map(n=>[n.id,{lat:n.lat,lon:n.lon,elevation:null}]));
  let ways=elements.filter(e=>e?.type==="way");
  if(!ways.length) throw new Error("Overpass JSON contains no way elements");
  const highwayWays=ways.filter(w=>typeof w.tags?.highway==="string");
  if(highwayWays.length) ways=highwayWays;
  const lines=ways.map(way=>{
    let geometry=Array.isArray(way.geometry)
      ? way.geometry.map(p=>({lat:Number(p.lat),lon:Number(p.lon),elevation:null}))
      : Array.isArray(way.nodes) ? way.nodes.map(id=>nodes.get(id)) : null;
    if(!geometry||geometry.length<2||geometry.some(p=>!p||!Number.isFinite(p.lat)||!Number.isFinite(p.lon)))
      throw new Error("OSM way "+way.id+" has no complete geometry; request Overpass out geom or include its nodes");
    return geometry.map(p=>geoJsonCoordinateToPoint([p.lon,p.lat]));
  });
  const same=(a,b)=>Math.abs(a.lon-b.lon)<1e-8&&Math.abs(a.lat-b.lat)<1e-8;
  const route=lines.shift();
  while(lines.length){
    const matches=[];
    for(let i=0;i<lines.length;i++){
      const line=lines[i];
      if(same(route[route.length-1],line[0])) matches.push({i,points:line.slice(1),side:"end"});
      if(same(route[route.length-1],line[line.length-1])) matches.push({i,points:line.slice(0,-1).reverse(),side:"end"});
      if(same(route[0],line[line.length-1])) matches.push({i,points:line.slice(0,-1),side:"start"});
      if(same(route[0],line[0])) matches.push({i,points:line.slice(1).reverse(),side:"start"});
    }
    if(matches.length===0) throw new Error("Overpass data contains disconnected road ways; select one continuous road");
    if(matches.length>1) throw new Error("Overpass road ways form a branch or ambiguous junction; export a single selected route");
    const match=matches[0];
    if(match.side==="end") route.push(...match.points); else route.unshift(...match.points);
    lines.splice(match.i,1);
  }
  return route;
}

export function projectGpxToLocal(points, origin = null) {
  if (!Array.isArray(points)||points.length<2) throw new TypeError("at least two geographic points are required");
  for(let i=0;i<points.length;i++){
    const p=points[i];
    if(!Number.isFinite(p.lat)||!Number.isFinite(p.lon)||Math.abs(p.lat)>90||Math.abs(p.lon)>180)
      throw new Error("geographic point "+i+" has invalid latitude/longitude");
  }
  const base = origin || {lat:points[0].lat,lon:points[0].lon};
  if(!Number.isFinite(base.lat)||!Number.isFinite(base.lon)||Math.abs(base.lat)>90||Math.abs(base.lon)>180)
    throw new Error("projection origin has invalid latitude/longitude");
  const cosLat = Math.cos(rad(base.lat));
  return points.map(p=>({
    x: EARTH_RADIUS_M * rad(p.lon-base.lon) * cosLat,
    z: -EARTH_RADIUS_M * rad(p.lat-base.lat),
    y: p.elevation,
    lat:p.lat,lon:p.lon
  }));
}

export function resamplePolyline(points, spacing = 3) {
  if (!Array.isArray(points)||points.length<2) throw new TypeError("at least two points are required");
  if (!Number.isFinite(spacing)||!(spacing>0)) throw new RangeError("spacing must be finite and positive");
  for(let i=0;i<points.length;i++){
    const p=points[i];
    if(!Number.isFinite(p.x)||!Number.isFinite(p.z)||(p.y!==null&&p.y!==undefined&&!Number.isFinite(p.y)))
      throw new Error("route point "+i+" has invalid coordinates or elevation");
  }
  const cumulative=[0];
  for(let i=1;i<points.length;i++){
    const d=Math.hypot(points[i].x-points[i-1].x,points[i].z-points[i-1].z);
    if(d<1e-6) throw new Error("input route contains duplicate consecutive points");
    cumulative.push(cumulative[i-1]+d);
  }
  const total=cumulative[cumulative.length-1], out=[];
  const count=Math.max(2,Math.ceil(total/spacing));
  let segment=0;
  for(let i=0;i<=count;i++){
    const d=total*i/count;
    while(segment<cumulative.length-2&&cumulative[segment+1]<d) segment++;
    const span=cumulative[segment+1]-cumulative[segment];
    const t=(d-cumulative[segment])/span;
    const a=points[segment],b=points[segment+1];
    const lerp=(x,y)=>Number.isFinite(x)&&Number.isFinite(y)?x+(y-x)*t:null;
    out.push({x:lerp(a.x,b.x),z:lerp(a.z,b.z),y:lerp(a.y,b.y),distance:d});
  }
  return out;
}

/**
 * DEM JSON schema:
 * {width,height,originX,originZ,spacingX,spacingZ,values:[row-major elevations]}
 * Rows progress in +Z; columns in +X.
 */
export function createGridHeightSampler(dem,{outside="throw"}={}) {
  if(!dem||!Number.isInteger(dem.width)||!Number.isInteger(dem.height)||dem.width<2||dem.height<2)
    throw new TypeError("DEM width and height must be integers >= 2");
  if(!Array.isArray(dem.values)&&!ArrayBuffer.isView(dem.values)) throw new TypeError("DEM values must be an array or typed array");
  if(dem.values.length!==dem.width*dem.height) throw new RangeError("DEM values length does not match dimensions");
  if(!Number.isFinite(dem.originX)||!Number.isFinite(dem.originZ)) throw new RangeError("DEM origin must be finite");
  if(!Number.isFinite(dem.spacingX)||!Number.isFinite(dem.spacingZ)||!(dem.spacingX>0)||!(dem.spacingZ>0)) throw new RangeError("DEM spacing must be finite and positive");
  if(outside!=="clamp"&&outside!=="throw") throw new RangeError("outside must be clamp or throw");

  return (x,z)=>{
    let gx=(x-dem.originX)/dem.spacingX, gz=(z-dem.originZ)/dem.spacingZ;
    if(outside==="throw"&&(gx<0||gz<0||gx>dem.width-1||gz>dem.height-1))
      throw new RangeError("coordinate lies outside DEM coverage");
    gx=Math.max(0,Math.min(dem.width-1,gx));
    gz=Math.max(0,Math.min(dem.height-1,gz));
    const x0=Math.floor(gx),z0=Math.floor(gz);
    const x1=Math.min(dem.width-1,x0+1),z1=Math.min(dem.height-1,z0+1);
    const tx=gx-x0,tz=gz-z0;
    const at=(ix,iz)=>dem.values[iz*dem.width+ix];
    const a=at(x0,z0),b=at(x1,z0),c=at(x0,z1),d=at(x1,z1);
    if(![a,b,c,d].every(Number.isFinite)) throw new Error("DEM contains missing/non-finite elevation samples");
    return (a*(1-tx)+b*tx)*(1-tz)+(c*(1-tx)+d*tx)*tz;
  };
}

export function validateLocalRoute(points) {
  if(!Array.isArray(points)||points.length<2) throw new TypeError("route must contain at least two points");
  for(let i=0;i<points.length;i++){
    const p=points[i];
    if(!Number.isFinite(p.x)||!Number.isFinite(p.z)) throw new Error("route point "+i+" has invalid x/z");
    if(p.y!==null&&p.y!==undefined&&!Number.isFinite(p.y)) throw new Error("route point "+i+" has invalid elevation");
  }
  return {pointCount:points.length};
}
