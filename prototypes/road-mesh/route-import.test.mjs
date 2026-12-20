import test from "node:test";
import assert from "node:assert/strict";
import {parseGpx,parseGeoJsonRoute,parseOverpassRoute,projectGpxToLocal,resamplePolyline,createGridHeightSampler,validateLocalRoute} from "./route-import.mjs";

test("parses GPX track points and optional elevation",()=>{
  const xml='<gpx><trk><trkseg><trkpt lat="43.55" lon="39.78"><ele>120.5</ele></trkpt><trkpt lat="43.551" lon="39.781"></trkpt></trkseg></trk></gpx>';
  const p=parseGpx(xml);
  assert.equal(p.length,2);
  assert.equal(p[0].elevation,120.5);
  assert.equal(p[1].elevation,null);
});

test("projects geographic points to a local metric frame",()=>{
  const p=projectGpxToLocal([{lat:0,lon:0,elevation:10},{lat:0,lon:.001,elevation:12}]);
  assert.ok(p[1].x>110);
  assert.ok(Math.abs(p[1].z)<1e-8);
  assert.equal(p[1].y,12);
});

test("resamples route at near-uniform distances and interpolates elevation",()=>{
  const p=resamplePolyline([{x:0,z:0,y:0},{x:10,z:0,y:10}],3);
  assert.equal(p.length,5);
  assert.equal(p[2].x,5);
  assert.equal(p[2].y,5);
  assert.ok(Math.abs(p[4].distance-10)<1e-9);
});

test("bilinearly samples a regular DEM",()=>{
  const sample=createGridHeightSampler({width:2,height:2,originX:0,originZ:0,spacingX:10,spacingZ:10,values:[0,10,20,30]});
  assert.equal(sample(0,0),0);
  assert.equal(sample(10,10),30);
  assert.equal(sample(5,5),15);
  assert.throws(()=>sample(-1,0),/outside DEM/,"strict bounds are the default");
  assert.equal(createGridHeightSampler({width:2,height:2,originX:0,originZ:0,spacingX:10,spacingZ:10,values:[0,1,2,3]},{outside:"clamp"})(-1,0),0);
  assert.throws(()=>createGridHeightSampler({width:2,height:2,originX:0,originZ:0,spacingX:10,spacingZ:10,values:[0,1,2,3]},{outside:"throw"})(-1,0),/outside DEM/);
});

test("validates local route shape",()=>{
  assert.deepEqual(validateLocalRoute([{x:0,z:0,y:2},{x:1,z:0,y:null}]),{pointCount:2});
  assert.throws(()=>validateLocalRoute([{x:0,z:0},{x:NaN,z:1}]),/invalid x\/z/);
});

test("rejects invalid projection coordinates and infinite resampling spacing",()=>{
  assert.throws(()=>projectGpxToLocal([{lat:NaN,lon:0},{lat:0,lon:1}]),/invalid latitude\/longitude/);
  assert.throws(()=>resamplePolyline([{x:0,z:0},{x:1,z:0}],Infinity),/finite and positive/);
  assert.throws(()=>resamplePolyline([{x:0,z:0},{x:NaN,z:1}],1),/invalid coordinates/);
});

test("parses a GeoJSON LineString into geographic route points",()=>{
  const points=parseGeoJsonRoute({type:"LineString",coordinates:[[39.8,43.5,120],[39.801,43.501,122]]});
  assert.equal(points.length,2);
  assert.equal(points[0].lon,39.8);
  assert.equal(points[1].lat,43.501);
  assert.equal(points[1].elevation,122);
});

test("joins connected GeoJSON fragments even when one fragment is reversed",()=>{
  const route=parseGeoJsonRoute({
    type:"FeatureCollection",
    features:[
      {type:"Feature",properties:{},geometry:{type:"LineString",coordinates:[[39.8,43.5],[39.801,43.501]]}},
      {type:"Feature",properties:{},geometry:{type:"LineString",coordinates:[[39.802,43.502],[39.801,43.501]]}}
    ]
  });
  assert.equal(route.length,3);
  assert.equal(route[2].lon,39.802);
});

test("rejects disconnected GeoJSON road fragments",()=>{
  assert.throws(()=>parseGeoJsonRoute({type:"MultiLineString",coordinates:[
    [[39.8,43.5],[39.801,43.501]],
    [[39.9,43.6],[39.901,43.601]]
  ]}),/disconnected route fragments/);
});


test("parses Overpass ways with out geom and joins reversed road fragments",()=>{
  const route=parseOverpassRoute({elements:[
    {type:"way",id:10,tags:{highway:"secondary"},geometry:[{lat:43.5,lon:39.8},{lat:43.501,lon:39.801}]},
    {type:"way",id:11,tags:{highway:"secondary"},geometry:[{lat:43.502,lon:39.802},{lat:43.501,lon:39.801}]},
    {type:"way",id:12,tags:{building:"yes"},geometry:[{lat:43.6,lon:39.9},{lat:43.601,lon:39.901}]}
  ]});
  assert.equal(route.length,3);
  assert.equal(route[2].lon,39.802);
});

test("reconstructs Overpass way geometry from node references",()=>{
  const route=parseOverpassRoute({elements:[
    {type:"node",id:1,lat:43.5,lon:39.8},
    {type:"node",id:2,lat:43.501,lon:39.801},
    {type:"node",id:3,lat:43.502,lon:39.802},
    {type:"way",id:20,nodes:[1,2],tags:{highway:"tertiary"}},
    {type:"way",id:21,nodes:[3,2],tags:{highway:"tertiary"}}
  ]});
  assert.equal(route.length,3);
  assert.equal(route[2].lat,43.502);
});

test("rejects disconnected and branching Overpass road fragments",()=>{
  assert.throws(()=>parseOverpassRoute({elements:[
    {type:"way",id:1,geometry:[{lat:43.5,lon:39.8},{lat:43.501,lon:39.801}]},
    {type:"way",id:2,geometry:[{lat:43.6,lon:39.9},{lat:43.601,lon:39.901}]}
  ]}),/disconnected road ways/);
  assert.throws(()=>parseOverpassRoute({elements:[
    {type:"way",id:1,geometry:[{lat:43.5,lon:39.8},{lat:43.501,lon:39.801}]},
    {type:"way",id:2,geometry:[{lat:43.501,lon:39.801},{lat:43.502,lon:39.802}]},
    {type:"way",id:3,geometry:[{lat:43.501,lon:39.801},{lat:43.499,lon:39.799}]}
  ]}),/branch or ambiguous junction/);
});
