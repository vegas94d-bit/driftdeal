import {makeSurface} from './contact.mjs';

export const start={x:-12.5,z:38,tx:.12,tz:-1};
export const poles=[[-56,-35],[-20,-35],[20,-35],[56,-35],
  [-48,0],[48,0],[-56,35],[-20,35],[20,35],[56,35]];
export const bounds=[[-80,-60],[80,-60],[80,60],[-80,60],[-80,-60]];
const sq=x=>x*x;
const patch=(x,z,a,b)=>Math.max(0,1-sq(x/a)-sq(z/b))**2;

export function elevation(x,z){
  return .34*patch(x-38,z-17,14,10)-.24*patch(x+36,z+19,13,9)
    +.19*patch(x+52,z-31,10,7)+.15*patch(x-4,z+31,19,6);
}

// The same worn patches drive asphalt colour, cracks and each tyre's grip.
export function wear(x,z){
  const u=x+1.6*Math.sin(z*.6)+.55*Math.cos(x*2+z);
  const v=z+1.8*Math.sin(x*.45)+.4*Math.sin(z*1.7-x);
  return Math.min(1,1.35*patch(u+32,v-9,24,21)+1.15*patch(u-34,v+17,28,15)
    +.88*patch(u-7,v-22,13,10)+.9*patch(u+56,v+35,20,13)
    +.7*patch(u-59,v-36,15,12));
}

export const grip=(x,z)=>1-.25*wear(x,z);

export function lotSurface(geometry){
  const runs=[bounds,...poles.map(([x,z])=>Array.from({length:9},(_,i)=>
    [x+.48*Math.cos(i*Math.PI/4),z+.48*Math.sin(i*Math.PI/4)]))]
    .map(ring=>({points:ring.map(([x,z])=>({x,z}))}));
  const {sample,collide}=makeSurface([{positions:geometry.attributes.position.array,
    normals:geometry.attributes.normal.array,indices:geometry.index.array,kind:'road',mu:1}],runs);
  return {collide,sample(x,z){
    const p=sample(x,z);
    if(p)p.mu=grip(x,z);
    return p;
  }};
}
