import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const html=readFileSync(new URL("./index.html",import.meta.url),"utf8");
const modules=[...html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)];
test("viewer has one module script and valid JavaScript syntax",()=>{
  assert.equal(modules.length,1,"expected one inline module script");
  const check=spawnSync(process.execPath,["--check","--input-type=module"],{input:modules[0][1],encoding:"utf8"});
  assert.equal(check.status,0,check.stderr||check.stdout);
});

test("viewer references existing local modules and controls",()=>{
  for(const name of ["road-ribbon.mjs","route-import.mjs","terrain-analysis.mjs"])
    assert.ok(html.includes("./"+name),"missing module reference "+name);
  for(const id of ["roadWidth","shoulderWidth","segments","terrainToggle","shoulderToggle","wireToggle","topToggle","resetView","gpxFile","demFile","exportRoad","routeStatus","stats"])
    assert.ok(html.includes('id="'+id+'"'),"missing UI control "+id);
});

test("terrain group is initialized before its first build and DEM coverage is checked",()=>{
  const declaration=html.indexOf("const terrainGroup");
  const firstBuild=html.indexOf("buildTerrain();",declaration);
  assert.ok(declaration>=0&&firstBuild>declaration,"terrain group must exist before initial terrain build");
  assert.ok(html.includes("assertDemCoverage(importedLocalRoute,parsed)"),"DEM must cover the imported route");
  assert.ok(html.includes("createGridHeightSampler(parsed,{outside:'throw'})"),"DEM extrapolation outside source coverage must be rejected");
  assert.ok(html.includes("alignRouteToTerrain(importedLocalRoute,terrainHeight)"),"GPX road profile must be aligned to the DEM datum");
  assert.ok(html.includes("parseGeoJsonRoute(parsed)"),"viewer must accept GeoJSON route files");
  assert.ok(html.includes("parseOverpassRoute(parsed)"),"viewer must accept Overpass OSM JSON route files");
  assert.ok(html.includes("geojson|json"),"viewer must detect GeoJSON file extensions");
  assert.ok(html.includes("if(!demData) buildTerrain()"),"synthetic terrain should expand to imported route bounds");
});

test("viewer can extract and display an isolated chainage-bounded gameplay segment",()=>{
  assert.ok(html.includes("./segment-package.mjs"),"viewer must use the tested segment package");
  for(const id of ["segmentFrom","segmentTo","applySegment","showFullRoute","segmentStatus"])
    assert.ok(html.includes('id="'+id+'"'),"missing gameplay segment control "+id);
  assert.ok(html.includes("buildGameplaySegment(alignedRoutePoints,{from,to,spacing:4,smooth:true})"),
    "segment view must use chainage extraction and fixed resampling");
  assert.ok(html.includes("showGameplaySegment();"),"imported routes must open the selected playable segment");
  assert.ok(html.includes("Исходный маршрут не изменён"),"viewer must expose source-preservation status");
  assert.ok(html.includes("function showWholeRoute()"),"viewer must retain a whole-route inspection mode");
});

test("viewer builds a cropped graded DEM terrain mesh around the active road",()=>{
  assert.ok(html.includes("./terrain-mesh.mjs"),"viewer must import the tested terrain mesh builder");
  assert.ok(html.includes("buildGradedTerrainMesh({"),"viewer must build terrain through the corridor grading module");
  assert.ok(html.includes("foundationHalfWidth:Math.max(...stations.map(s=>s.shoulderW/2))"),
    "grading foundation must follow the actual road base width");
  assert.ok(html.includes("const margin = 65"),"terrain tile must be cropped around the active segment");
  assert.ok(html.includes("demData.values[(row0+row)*demData.width+col0+column]"),
    "cropped DEM must preserve source row-major indexing");
  assert.ok(html.includes("if(demData) buildGradedTerrain();"),
    "both segment and whole-route rebuilds must regenerate graded terrain");
  assert.ok(html.includes("meshData.grading.maxCut")&&html.includes("meshData.grading.maxFill"),
    "viewer must expose cut/fill diagnostics");
});

test("viewer builds and toggles a deterministic instanced forest around the active road",()=>{
  assert.ok(html.includes("./scene-dressing.mjs"),"viewer must import the terrain-aware forest placement module");
  assert.ok(html.includes("buildForestPlacements({"),"viewer must use deterministic forest placements");
  assert.ok(html.includes("new THREE.InstancedMesh"),"forest rendering must use instancing rather than one mesh per tree");
  assert.ok(html.includes("roadClearance: 9"),"forest must preserve a recovery margin around the road base");
  assert.ok(html.includes("maxSlope: 0.95"),"forest must reject steep terrain candidates");
  assert.ok(html.includes('id="forestToggle"')&&html.includes('id="forestStatus"'),
    "viewer must expose forest visibility and placement diagnostics");
  assert.ok(html.includes("rebuildForest();"),"forest must rebuild with route and road-width changes");
});


test("viewer renders gameplay-aware guardrails with instanced posts and beams",()=>{
  assert.ok(html.includes("./roadside-infrastructure.mjs"),"viewer must import the guardrail placement core");
  assert.ok(html.includes("function rebuildGuardrails()"),"viewer must rebuild roadside infrastructure with the active route");
  assert.ok(html.includes("new THREE.InstancedMesh(geometry, material, postItems.length)"),"posts must be instanced");
  assert.ok(html.includes("new THREE.InstancedMesh(geometry, material, beamItems.length)"),"beam segments must be instanced");
  assert.ok(html.includes("for (const run of result.runs)"),"beams must be generated per run to avoid bridging gaps");
  assert.ok(html.includes('id="guardrailToggle"')&&html.includes('id="guardrailStatus"'),"viewer must expose guardrail visibility and diagnostics");
  assert.ok(html.includes("rebuildGuardrails();"),"guardrails must rebuild when road geometry changes");
});


test("guardrail posts adapt to local terrain height instead of floating above exposed drops",()=>{
  assert.ok(html.includes("const groundY = surfaceHeight(p.x, p.z)"),"post base must sample the local terrain");
  assert.ok(html.includes("const postHeight = Math.max(0.35, p.y - groundY + 0.12)"),"post height must bridge from terrain to rail level");
  assert.ok(html.includes("dummy.scale.set(1, postHeight / 0.9, 1)"),"post instance scale must use computed terrain clearance");
});

test("viewer grades before placement and aligns beams in three dimensions",()=>{
  assert.match(html,/if\(demData\) buildGradedTerrain\(\);\s+rebuildForest\(\);\s+rebuildGuardrails\(\);/);
  assert.equal(html.match(/sampleHeight: surfaceHeight/g)?.length,2);
  assert.ok(html.includes('minimumGap(ribbons.road,surfaceHeight)'));
  assert.ok(html.includes("Math.hypot(dx, dy, dz)"));
  assert.ok(html.includes("beam.yaw, beam.pitch, 'YXZ'"));
  assert.ok(html.includes('id="driver"'));
});
