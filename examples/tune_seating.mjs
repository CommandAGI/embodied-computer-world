// Optimize a seat transfer on a rigid bench. No constraints on the pelvis.
// node examples/tune_seating.mjs generations results.json [deadline UTC]
import RAPIER from '@dimforge/rapier3d-compat';
import fs from 'node:fs';
import { SimEngine } from '../core/packages/runtime/adapters/sim-engine.js';
import { loadLocalCommandAGIDevice } from '../sim_host/device_loader.mjs';
import { seatReference } from '../core/packages/domain/world/live-body.js';
await RAPIER.init();
const dev=loadLocalCommandAGIDevice('human-avatar')?.definition;
if (!dev) throw Error('Set ECW_COMMANDAGI_DEVICES_DIR to a catalog containing human-avatar');
const defaults={bend:.45,tuck:0,delay:0,hip:.34,knee:.32,ankle:.22,spine:.60,lead:.8,extend:2.4};
const limits=[[.25,.55],[-.05,.39],[-.11,.23],[.06,.48],[.14,.56],[.02,.41],[.18,.6],[.50,1.18],[1.45,2.55]];
const train=[[1.72,.24],[1.60,.23],[1.82,.25]];
const heldOut=[[1.65,.245,.45],[1.76,.225,.47],[1.78,.245,.46,500],[1.69,.26,.46,240,'feminine']];
function trial(params,[height,dist,h=.46,hz=240,bodyType='masculine']){
  const engine=new SimEngine({
    name:'seat-trial',hz,record_hz:60,iterations:16,balance:'joints',gravity:[0,0,-9.81],
    bodies:[{id:'floor',type:'fixed',shape:{type:'box',hx:15,hy:5,hz:.05},at:[0,0,-.05],friction:.95},
      {id:'chair-1',type:'fixed',shape:{type:'box',hx:.23,hy:.25,hz:h/2},at:[-dist*height,0,h/2],friction:.75}],
    robots:[{id:'subject',device:dev.id,at:[0,0,0],yaw:0,look:{height_m:height,body:bodyType}}]
  },{rapier:RAPIER,devices:{[dev.id]:dev}});
  const body=part=>engine.bodies.get('subject-'+part).rb;
  const pelvis=body('pelvis'),head=body('head');
  let minHead=2,maxN=0,meanN=0,n=0,fell=false,peakSpeed=0,peakDrop=0,stable=0;
  try {
    for(let i=0;i<hz*8.7;i++){
      const t=i/hz;
      if(i%(hz/20)===0){
        const q=seatReference({},(t-.5)/2.2,t-4,params);
        const set={};
        for(const [name,v] of Object.entries(q)){
          const key='subject-'+name.replaceAll('_','-');
          const [lo,hi]=engine.motorOf(key).spec.limits;
          set[key]={target:Math.min(hi,Math.max(lo,v))};
        }
        engine.apply({verb:'motors',set});
      }
      engine.step();
      let seatN=0;
      for(const s of ['thigh-l','thigh-r','pelvis'])engine.forEachBodyContact('subject-'+s,(b,p,n,j)=>{
        if(b.id==='chair-1')seatN+=n[2]*j*hz;
      });
      maxN=Math.max(maxN,seatN);
      if(t>=3&&t<4){meanN+=seatN;n++;}
      const hp=head.translation(),p=pelvis.translation(),v=head.linvel();
      minHead=Math.min(minHead,hp.z);
      peakDrop=Math.max(peakDrop,-pelvis.linvel().z);
      peakSpeed=Math.max(peakSpeed,Math.hypot(v.x,v.y,v.z));
      if(t>=8)stable=Math.max(stable,Math.hypot(v.x,v.y,v.z));
      if(hp.z<.53 || p.z<.39){fell=true;break;}
    }
    meanN/=Math.max(1,n);
    const end=pelvis.translation().z;
    const success=!fell && end>.47*height && meanN>280 && stable<.3;
    const loss=(success?0:50)+Math.min(6,maxN/1400)+Math.max(0,.57*height-minHead)*9+
      peakDrop*2+peakSpeed*.35+Math.min(1,stable)+Math.max(0,350-meanN)/100;
    return {height,dist,h,hz,bodyType,minHead,peakSpeed,peakDrop,maxN,meanN,end,stable,success,loss};
  }finally{engine.dispose();}
}
function score(params,cases){
  const trials=cases.map(c=>trial(params,c));
  const losses=trials.map(t=>t.loss);
  return {params,trials,loss:losses.reduce((s,v)=>s+v,0)/trials.length+.4*Math.max(...losses)};
}
const [generations='0',file,deadline]=process.argv.slice(2);
const stop=deadline?Date.parse(deadline):Infinity;
let seed=6022;
const rand=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
const baseline=score(defaults,train);
let best=baseline;
const history=[];
function save(result){
  if(file){
    fs.writeFileSync(file+'.tmp',JSON.stringify(result,null,2)+'\n');
    fs.renameSync(file+'.tmp',file);
  }
}
console.log('Baseline',baseline.loss);
for(let generation=1;generation<=Number(generations)&&Date.now()<stop;generation++){
  const params={...best.params};
  const index=Math.floor(rand()*limits.length);
  const radius=.015+.35*Math.exp(-(generation%90)/30);
  Object.keys(params).forEach((k,i)=>{
    if(i!==index && rand()>.26)return;
    const [lo,hi]=limits[i];
    params[k]=Math.max(lo,Math.min(hi,params[k]+(rand()*2-1)*(hi-lo)*radius));
  });
  const candidate=score(params,train);
  if(candidate.loss<best.loss){
    best=candidate;
    history.push({generation,params,loss:best.loss});
    console.log(generation,best.loss,best.trials.map(t=>Math.round(t.maxN)));
  }
  if(candidate===best || generation%10===0)save({generation,baseline,best,history});
}
const report={baseline,best,history,heldOutBefore:score(defaults,heldOut),heldOutAfter:score(best.params,heldOut)};
save(report);
console.log('Held out',report.heldOutBefore.loss,report.heldOutAfter.loss,report.heldOutAfter.trials.map(t=>t.success));
