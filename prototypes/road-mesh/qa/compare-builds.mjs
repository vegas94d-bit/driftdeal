// Compare the local offline bundles without writing any route or DEM data.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

function baseline(path){
  const html=readFileSync(path,'utf8').replaceAll('\r','');
  const modules=JSON.parse(html.match(/<script type="importmap">([^]*?)<\/script>/)[1]).imports;
  const relevant={};
  for(const name of ['sedan','contact','drive','road-ribbon','roadside-infrastructure',
    'terrain-mesh','terrain-grading','terrain-analysis','segment-package','route-import','track-gameplay']){
    const key='driftdeal/'+name+'.mjs';
    assert.ok(modules[key],key);
    relevant[key]=Buffer.from(modules[key].split(',')[1],'base64').toString().replaceAll('\r','');
  }
  const inputs=html.match(/id="demo-data">([^]*?)<\/script>/)[1];
  const settings=['buildRoadRibbon','buildGradedTerrainMesh','buildRoadsideInfrastructure',
    'buildGameplaySegment','drive.enter','corridorIndices'].map(name=>{
    const start=html.indexOf(name+'(');
    assert.ok(start>=0,name);
    const marker=html.startsWith(name+'({',start)?'\n    });':');\n';
    const end=html.indexOf(marker,start);
    assert.ok(end>start,name);
    return html.slice(start,end+marker.length);
  });
  for(const id of ['roadWidth','shoulderWidth','segments']){
    const start=html.indexOf('id="'+id+'"');
    assert.ok(start>=0,id);
    settings.push(html.slice(start,html.indexOf('>',start)));
  }
  return {relevant,inputs,settings};
}

const [a,b]=process.argv.slice(2).map(baseline);
assert.ok(a.inputs===b.inputs,'Embedded source data changed');
for(const name of Object.keys(a.relevant))assert.ok(a.relevant[name]===b.relevant[name],name);
assert.deepEqual(a.settings,b.settings);
console.log('Identical inputs, eleven simulation/geometry modules and viewer construction settings');
