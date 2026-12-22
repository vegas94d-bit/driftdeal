// Run only against an isolated headless Chrome with a blank tab on port 9391.
import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const [file,mode='smoke']=process.argv.slice(2);
const url=pathToFileURL(file);
const tabs=await (await fetch('http://127.0.0.1:9391/json/list')).json();
const page=tabs.find(p=>p.type==='page' && (p.url==='about:blank'||p.url===url.href));
assert.ok(page,'Open an isolated blank tab');
const ws=new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r=>ws.onopen=r);
let id=0;
const pending=new Map(),errors=[];
ws.onmessage=e=>{
  const m=JSON.parse(e.data);
  if(m.id){pending.get(m.id)(m.result);pending.delete(m.id);}
  if(m.method==='Runtime.exceptionThrown'){
    const description=m.params.exceptionDetails.exception?.description?.slice(0,350);
    errors.push(description);
    console.error(description);
  }
};
const call=(method,params={})=>new Promise(r=>{pending.set(++id,r);ws.send(JSON.stringify({id,method,params}));});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function ev(expression){
  const res=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
  if(res.exceptionDetails)throw Error(res.result.description.slice(0,350));
  return res.result.value;
}
async function shot(name){
  const {data}=await call('Page.captureScreenshot',{format:'jpeg',quality:92});
  writeFileSync(new URL(file.split(/[\\/]/).at(-1).replace('.html','-')+name+'.jpg',url),Buffer.from(data,'base64'));
}
async function key(code,pressed){
  await call('Input.dispatchKeyEvent',{type:pressed?'keyDown':'keyUp',code});
}
const pose=()=>ev('JSON.parse(document.getElementById("telemetry").dataset.pose)');
try{
  await call('Runtime.enable');
  await call('Page.enable');
  await call('Network.enable');
  await call('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  await call('Page.addScriptToEvaluateOnNewDocument',{source:'('+meter.toString()+')()'});
  await call('Page.navigate',{url:url.href});
  await wait(1200);
  for(let i=0;i<60&&!await ev('!!document.querySelector("#telemetry")?.dataset.pose');i++)await wait(250);
  console.log(await ev('document.querySelector("#error").innerText'));
  console.log(await ev(`(()=>{
    const c=document.querySelector('canvas'),gl=c.getContext('webgl2');
    return [c.width,c.height,gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)];
  })()`));
  await ev('window.renderSamples=[]');
  if(mode==='smoke'){
    await shot('start');
    await key('KeyW',true);
    await wait(3400);
    await key('KeyW',false);
    const moving=await pose();
    console.log('accelerating',moving);
    assert.ok(moving.speed>7);
    await key('KeyS',true);
    await wait(2100);
    console.log('braking',await pose());
    assert.ok((await pose()).speed<.1);
    const stopped=await pose();
    assert.equal(stopped.reverse,false);
    await key('KeyS',false);
    await wait(120);
    await key('KeyS',true);
    await wait(1700);
    const reverse=await pose();
    console.log('reverse',reverse);
    assert.ok(reverse.reverse && reverse.progress<stopped.progress-2 && reverse.resets===0);
    await shot('reverse');
    await key('KeyS',false);
    await key('KeyW',true);
    await wait(2100);
    const afterBraking=await pose();
    await wait(900);
    await key('KeyW',false);
    const forward=await pose();
    console.log('forward',forward);
    assert.ok(!afterBraking.reverse && forward.progress>afterBraking.progress && forward.progress>reverse.progress && forward.resets===0);
    for(const code of ['KeyC','KeyR','KeyH']){
      await key(code,true);await key(code,false);
    }
    await wait(400);
    assert.ok(await ev('document.querySelector("#telemetry").hidden'));
    await shot('cockpit');
    await ev('document.getElementById("leave").click();document.getElementById("play").click()');
    await wait(1300);
    const auto=await ev('document.getElementById("chainage").innerText');
    console.log('auto',auto);
    assert.ok(parseInt(auto)>0);
    await ev('document.getElementById("mode").click();document.getElementById("wheel").click()');
    await wait(300);
    assert.ok((await pose()).progress<5);
  }else{
    // Test driver reads the exported line and telemetry. Its only control is key events.
    await ev(`(async()=>{
      let blob;
      const save=URL.createObjectURL,click=HTMLAnchorElement.prototype.click;
      URL.createObjectURL=b=>{blob=b;return save(b)};
      HTMLAnchorElement.prototype.click=()=>{};
      document.getElementById('exportRoad').click();
      URL.createObjectURL=save;
      HTMLAnchorElement.prototype.click=click;
      window.line=JSON.parse(await blob.text()).stations;
    })()`);
    await ev('('+pilot.toString()+')('+JSON.stringify(mode)+')');
    const apex=await ev('line.reduce((a,b)=>Math.abs(a.bankRadians)>Math.abs(b.bankRadians)?a:b).distance');
    console.log('banked bend',apex);
    let shots=0;
    for(let i=0;i<1400;i++){
      await wait(mode==='slide'?90:100);
      const p=await pose();
      if(i%150===0)console.log('metres',p.progress.toFixed(1),p.speed.toFixed(1));
      if(mode==='slide' && p.progress>17){
        console.log('slide',p.progress.toFixed(1),Math.round(57*p.slip),p.kind);
        if(Math.abs(p.slip)>.22 && !shots++)await shot('slide');
      }
      if(mode==='route' && p.progress>[182,425,728].concat(apex-6).sort((a,b)=>a-b)[shots])await shot('corner'+(++shots));
      if(p.finished||await ev('window.done'))break;
    }
    const metrics=await ev('window.metrics'),end=await pose();
    console.log(metrics,end);
    assert.equal(end.resets,0);
    assert.equal(end.hits,0);
    assert.equal(end.kind,'road');
    if(mode==='slide'){
      assert.ok(metrics.peakSlip>12 && Math.abs(end.slip)<.05);
      assert.equal(metrics.offRoad,0);
    }
    if(mode==='route'){
      await shot('finish');
      assert.ok((await pose()).finished);
      await key('KeyR',true);await key('KeyR',false);
      await wait(400);
      assert.ok((await pose()).progress<5);
    }
  }
  const stats=await ev(`(()=>{
    const f=renderSamples.filter(a=>a[1]>0);
    const mean=i=>f.reduce((s,a)=>s+a[i],0)/f.length;
    return {frames:f.length,fps:1000/mean(0),ms:mean(0),p95:f.map(a=>a[0]).sort((a,b)=>a-b)[Math.floor(f.length*.95)],calls:mean(1),triangles:mean(2)};
  })()`);
  console.log('render',stats);
  assert.ok(stats.frames>10);
  assert.deepEqual(errors,[]);
}finally{
  await call('Page.navigate',{url:'about:blank'});
  ws.close();
}

function pilot(mode){
  const pressed=new Set();
  function input(code,want){
    if(want===pressed.has(code))return;
    if(want)pressed.add(code);else pressed.delete(code);
    window.dispatchEvent(new KeyboardEvent(want?'keydown':'keyup',{code}));
  }
  const metrics=window.metrics={peakSlip:0,peakSpeed:0,frames:0,offRoad:0,maxDeviation:0};
  const start=performance.now();
  function control(){
    const t=(performance.now()-start)/1000;
    const p=JSON.parse(document.getElementById('telemetry').dataset.pose);
    const near=line.reduce((a,b)=>Math.abs(a.distance-p.progress)<Math.abs(b.distance-p.progress)?a:b);
    const target=line.find(s=>s.distance>p.progress+Math.max(7,p.speed*.83))||line.at(-1);
    const angle=Math.atan2(target.z-p.z,target.x-p.x)-p.yaw;
    const err=Math.atan2(Math.sin(angle),Math.cos(angle));
    let delta=.61*err-.074*p.rate-p.steer;
    let gas=p.speed<11.6,hand=false;
    if(mode==='slide'){
      gas=t<3.48;
      hand=t>3.19&&t<3.47;
      if(t<4.18)delta=t<3?0:t<3.54?-1:1;
    }
    input('KeyW',gas);
    input('KeyA',delta<-.018);
    input('KeyD',delta>.018);
    input('Space',hand);
    metrics.peakSlip=Math.max(metrics.peakSlip,Math.abs(p.slip)*180/Math.PI);
    metrics.peakSpeed=Math.max(metrics.peakSpeed,p.speed*3.6);
    metrics.maxDeviation=Math.max(metrics.maxDeviation,Math.hypot(near.x-p.x,near.z-p.z));
    metrics.frames++;
    metrics.seconds=t;
    if(p.kind!=='road')metrics.offRoad++;
    if(p.finished||p.resets||mode==='slide'&&t>6){
      for(const code of pressed)input(code,false);
      window.done=true;
    }else requestAnimationFrame(control);
  }
  control();
}

// Include shadow passes, and multiply indexed and array counts by instance count.
function meter(){
  let calls=0,triangles=0,previous;
  window.renderSamples=[];
  const proto=WebGL2RenderingContext.prototype;
  for(const name of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']){
    const draw=proto[name];
    proto[name]=function(...args){
      calls++;
      if(args[0]===4)triangles+=args[name.includes('Arrays')?2:1]*(name.endsWith('Instanced')?args.at(-1):1)/3;
      return draw.apply(this,args);
    };
  }
  function frame(t){
    if(previous)window.renderSamples.push([t-previous,calls,triangles]);
    previous=t;
    calls=triangles=0;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
