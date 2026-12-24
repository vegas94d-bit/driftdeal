// node build-parking.mjs path/to/three Parking.html (Three.js 0.170.0)
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';

const [three,output]=process.argv.slice(2);
if(!output)throw Error('Expected Three.js directory and new HTML filename');
const root=new URL('.',import.meta.url);
const external=file=>readFileSync(resolve(three,file),'utf8');
const local=file=>readFileSync(new URL(file,root),'utf8');
const encode=src=>'data:text/javascript;base64,'+Buffer.from(src).toString('base64');
const imports={
  three:encode(external('build/three.module.js')),
  'three/addons/loaders/GLTFLoader.js':encode(external('examples/jsm/loaders/GLTFLoader.js')
    .replace('../utils/BufferGeometryUtils.js','three/addons/utils/BufferGeometryUtils.js')),
  'three/addons/utils/BufferGeometryUtils.js':encode(external('examples/jsm/utils/BufferGeometryUtils.js'))
};
function bundle(code){
  return code.replace(/(from\s+['"])\.\/([\w-]+\.mjs)/g,(_,prefix,file)=>{
    const name='driftdeal/'+file;
    if(!imports[name])imports[name]=encode(bundle(local(file)));
    return prefix+name;
  });
}
const html=bundle(local('parking.html')).replace(/assets\/audio\/(motor|skid)\.mp3/g,path=>
  'data:audio/mpeg;base64,'+readFileSync(new URL(path,root)).toString('base64'));
const glb=readFileSync(new URL('assets/cars/c33-midnight/v06/C33_Midnight_v06.glb',root));
writeFileSync(output,html.replace(/<script type="importmap">[^]*?<\/script>/,()=>`<!-- Three.js
${external('LICENSE')} -->
<script type="importmap">${JSON.stringify({imports})}</script>
<script type="application/octet-stream" id="c33-glb">${glb.toString('base64')}</script>`),{flag:'wx'});
