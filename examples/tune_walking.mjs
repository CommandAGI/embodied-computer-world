// Reproducible, offline search over the joint-driven gait in SimEngine.
// node examples/tune_walking.mjs [max generations] [output.json] [UTC deadline]
import fs from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import { SimEngine } from '../core/packages/runtime/adapters/sim-engine.js';
import { loadLocalCommandAGIDevice } from '../sim_host/device_loader.mjs';

await RAPIER.init();
const dev = loadLocalCommandAGIDevice('human-avatar')?.definition;
if (!dev) throw Error('Set ECW_COMMANDAGI_DEVICES_DIR to the local catalog containing human-avatar');
const defaults = {period:.38, touchdown:.55, clearance:.052, stride:.58, capture:1, width:.78, lateral:.95, push:.11};
const bounds = [[.33,.56],[.55,.89],[.023,.067],[.31,.87],[.65,1.32],[.55,1.12],[.65,1.4],[.04,.19]];
const target = process.argv[3];
const deadline = process.argv[4] ? Date.parse(process.argv[4]) : Infinity;
const generations = Number(process.argv[2] ?? 0);
let seed=1262;
const rand=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;

function trial(params, [speed,height,friction,impulse=0,hz=240]) {
  const engine = new SimEngine({
    name:'walking-trial', hz, record_hz:60, iterations:16, balance:'joints', gravity:[0,0,-9.81],
    bodies:[{id:'floor',type:'fixed',shape:{type:'box',hx:15,hy:5,hz:.05},at:[0,0,-.05],friction}],
    robots:[{id:'subject',device:dev.id,at:[0,0,0],yaw:0,look:{height_m:height,body:'masculine'}}]
  },{rapier:RAPIER,devices:{[dev.id]:dev}});
  engine.gaitParameters=params;
  const body=part=>engine.bodies.get('subject-'+part).rb;
  const pelvis=body('pelvis'),head=body('head');
  const feet=[body('foot-l'),body('foot-r')];
  let slip=0,bob=0,lateral=0,err=0,peak=0,loaded=0,n=0,steps=0,lastLeg=-1;
  let fell=false;
  try {
    for(let i=0; i<hz*4; i++) {
      const t=i/hz;
      if(i%4===0) engine.apply({verb:'assist',body:'subject-pelvis',heading:0,vx:speed*Math.min(1,Math.max(0,(t-.25)/.6))});
      if(impulse && i===2*hz) pelvis.applyImpulse({x:0,y:impulse,z:0},true);
      engine.step();
      if(i%4!==0 || t<1) continue;
      const h=head.translation(), v=head.linvel(), p=pelvis.translation();
      if(!(h.z>height*.77 && p.z>height*.39)) {fell=true;break;}
      const a=engine.assists[0],loads=engine.legLoads(a,true);
      const leg=loads[0]>loads[1]?0:1;
      const bw=9.81*a.legs.unitMass;
      const scale=hz*16/17/bw;
      if(loads[leg]*scale>.55 && leg!==lastLeg) {steps++;lastLeg=leg;}
      peak=Math.max(peak,(loads[0]+loads[1])*scale);
      for(let j=0;j<2;j++) {
        if(loads[j]*scale<.2)continue;
        const f=feet[j].translation(),u=feet[j].velocityAtPoint({x:f.x,y:f.y,z:0});
        slip+=Math.hypot(u.x,u.y);loaded++;
      }
      bob+=v.z*v.z;
      lateral+=p.y*p.y;
      err+=(v.x-speed)**2;
      n++;
    }
    const avg=x=>Math.sqrt(x/Math.max(1,n));
    const metrics={speed,height,friction,impulse,hz,fell,steps,peak,slip:slip/Math.max(1,loaded),bob:avg(bob),drift:avg(lateral),speedError:avg(err),distance:pelvis.translation().x};
    const loss=fell?100+(3-n*4/hz):metrics.speedError+metrics.slip+metrics.bob*.4+metrics.drift*2+
        .1*Math.max(0,peak-1.7)+.05*Math.abs(steps-6)+Math.abs(metrics.distance/3.45-speed);
    return {...metrics,loss};
  } finally {engine.dispose();}
}
function score(params,cases) {
  const trials=cases.map(c=>trial(params,c));
  const loss=trials.reduce((n,v)=>n+v.loss,0)/trials.length;
  return {params,loss,trials};
}
const train=[[.45,1.67,.95],[.75,1.76,.8],[.95,1.86,.95,4]];
const validation=[[.55,1.63,.83,-3],[.68,1.8,.92,0,500],[.84,1.7,.72,5],[1,1.82,.88]];
const baseline=score(defaults,train);
let best=baseline;
console.log(JSON.stringify({baseline}));
const history=[];
for(let generation=1; generation<=generations && Date.now()<deadline; generation++){
  const radius=.03+.34*Math.exp(-(generation%75)/25);
  const params={...best.params};
  const index=Math.floor(rand()*bounds.length);
  Object.keys(params).forEach((k,i)=>{
    if(i!==index && rand()>.35)return;
    const [lo,hi]=bounds[i];
    params[k]=Math.max(lo,Math.min(hi,params[k]+(rand()*2-1)*(hi-lo)*radius));
  });
  const candidate=score(params,train);
  if(candidate.loss<best.loss){
    best=candidate;
    history.push({generation,params,loss:best.loss});
    console.log(JSON.stringify({generation,best}));
  }
  if(target && (candidate===best || generation%10===0 || generation===generations)){
    fs.writeFileSync(target+'.tmp',JSON.stringify({generation,baseline,best,history},null,2));
    fs.renameSync(target+'.tmp',target);
  }
}
if(target){
  const results={baseline,best,history,heldOutBefore:score(defaults,validation),heldOutAfter:score(best.params,validation)};
  fs.writeFileSync(target,JSON.stringify(results,null,2)+'\n');
  console.log(JSON.stringify(results));
}
