import {telemetry,spec} from './sedan.mjs';

export function gamepadReader(){
  let previous=[],device;
  return pads=>{
    const pad=Array.from(pads).find(p=>p?.connected && p.mapping==='standard');
    if(device!==pad?.index)previous=[];
    device=pad?.index;
    if(!pad)return {};
    const values=pad.buttons.map(button=>button.value);
    const pressed=i=>values[i]>.5 && !(previous[i]>.5);
    const x=pad.axes[0]||0;
    const input={
      connected:true,steer:Math.abs(x)<=.09?0:Math.sign(x)*(Math.abs(x)-.09)/.91,
      gas:values[7]>.03?values[7]:0,back:values[6]>.03?values[6]:0,
      hand:values[0]>.5,reset:pressed(2),camera:pressed(3),hud:pressed(9),
      change:Number(pressed(15))-Number(pressed(14)),mark:pressed(1),
      shift:Number(pressed(5))-Number(pressed(4))
    };
    previous=values;
    return input;
  };
}

// Manual mode follows the crankshaft. The reference mode retains the original loop.
export function soundLevels(car){
  const {speed,slip}=telemetry(car);
  const tread=Math.abs((car.rearOmega[0]+car.rearOmega[1])*.5*spec.radius)||0;
  const scrub=Math.abs(Math.sin(slip))*speed;
  const spin=Math.max(...car.rearSlip.map(Math.abs))*Math.min(speed,12);
  return {
    pitch:car.box?.rpm ? .49+(car.box.rpm-650)/4500 : .49+Math.min(1.48,tread*.04+car.gas*.23),
    motor:(.13+.29*car.gas+Math.min(.11,speed*.006))*(car.box?.shift>0 ? .6 : 1),
    skid:Math.min(.28,Math.max(0,Math.max(scrub,spin*.48)-1.12)*.058),
    skidPitch:.85+Math.min(.36,speed*.011)
  };
}

export function parkingAudio(button){
  let context,master,motor,skid,enabled=true;
  async function loop(name){
    const src=document.getElementById(name).src;
    const response=await fetch(src);
    if(!response.ok)throw Error('Missing audio: '+name);
    const source=context.createBufferSource(),gain=context.createGain();
    source.buffer=await context.decodeAudioData(await response.arrayBuffer());
    source.loop=true;
    gain.gain.value=0;
    source.connect(gain).connect(master);
    source.start();
    return {gain:gain.gain,rate:source.playbackRate};
  }
  function volume(){
    if(master)master.gain.setTargetAtTime(enabled && !document.hidden ? .75 : 0,context.currentTime,.025);
    button.textContent=enabled?(context?.state==='running'?'Звук вкл.':'Включить звук'):'Звук выкл.';
    button.setAttribute('aria-pressed',String(enabled&&context?.state==='running'));
  }
  function unlock(){
    if(!enabled)return;
    if(!context){
      context=new AudioContext();
      master=context.createGain();
      master.connect(context.destination);
      context.onstatechange=volume;
      Promise.all([loop('motor'),loop('skid')]).then(pair=>[motor,skid]=pair).catch(error=>{
        enabled=false;volume();button.textContent='Ошибка звука';console.warn(error);
      });
    }
    if(context.state!=='running')context.resume().then(volume);
    volume();
  }
  function toggle(){
    if(enabled&&context?.state==='running'){enabled=false;volume();}
    else {enabled=true;unlock();}
  }
  button.onclick=()=>{toggle();button.blur();};
  addEventListener('keydown',e=>{
    if(e.repeat)return;
    if(e.code==='KeyM')toggle();
    else if(e.code!=='Enter')unlock();
  });
  addEventListener('pointerdown',e=>{if(e.target!==button)unlock();});
  document.addEventListener('visibilitychange',volume);
  volume();
  return car=>{
    if(!motor||!enabled)return;
    const s=soundLevels(car),t=context.currentTime;
    motor.rate.setTargetAtTime(s.pitch,t,.07);
    motor.gain.setTargetAtTime(s.motor,t,.045);
    skid.rate.setTargetAtTime(s.skidPitch,t,.06);
    skid.gain.setTargetAtTime(s.skid,t,.035);
  };
}
