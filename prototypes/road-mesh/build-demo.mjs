// Local preview only. Supply reference data and Three.js 0.170.0 separately.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { resolve,dirname } from 'node:path';

const [gpxPath,demPath,threePath,controlsPath,licensePath,output]=process.argv.slice(2);
if(!output)throw new Error('Expected GPX, DEM JSON, three.module.js, OrbitControls.js, LICENSE and output HTML');
const read=path=>readFileSync(path,'utf8');
const root=new URL('.',import.meta.url);
const local=code=>code.replace(/(from\s+['"])\.\//g,'$1driftdeal/');
const moduleUrl=code=>'data:text/javascript;base64,'+Buffer.from(code).toString('base64');
const addon=name=>read(resolve(dirname(controlsPath),'..',name));
const imports={
  'three/addons/loaders/GLTFLoader.js':moduleUrl(addon('loaders/GLTFLoader.js')
    .replace('../utils/BufferGeometryUtils.js','three/addons/utils/BufferGeometryUtils.js')),
  'three/addons/utils/BufferGeometryUtils.js':moduleUrl(addon('utils/BufferGeometryUtils.js')),
  three:moduleUrl(read(threePath)),
  'three/addons/controls/OrbitControls.js':moduleUrl(read(controlsPath))
};
for(const name of readdirSync(root)){
  if(!name.endsWith('.mjs')||name.endsWith('.test.mjs')||name.startsWith('build-'))continue;
  imports['driftdeal/'+name]=moduleUrl(local(read(new URL(name,root))));
}
const data=JSON.stringify({gpx:read(gpxPath),dem:JSON.parse(read(demPath))}).replaceAll('<','\\u003c');
const html=local(read(new URL('index.html',root)))
  .replace(/<script type="importmap">[^]*?<\/script>/,()=>`<!-- Three.js
${read(licensePath)}
GPX: quaeldich.de 78246_8602. Elevation: AWS Terrain Tiles Skadi N43E039.
-->
<script type="importmap">${JSON.stringify({imports})}</script>
<script type="application/json" id="demo-data">${data}</script>
<script type="application/octet-stream" id="c33-glb">${readFileSync(new URL('assets/cars/c33-midnight/v06/C33_Midnight_v06.glb',root)).toString('base64')}</script>`);
writeFileSync(output,html,{flag:'wx'});
