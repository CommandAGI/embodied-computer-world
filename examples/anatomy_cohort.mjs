// Mechanical sensitivity study on independently drawn adult parametric bodies.
// The distribution is a stress test. These are synthetic samples, not NHANES.
// Usage: node examples/anatomy_cohort.mjs output.jsonl [count]
import fs from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import {loadLocalCommandAGIDevice} from '../sim_host/device_loader.mjs';
import {SimEngine} from '../core/packages/runtime/adapters/sim-engine.js';
import {skinnedLook} from '../core/packages/domain/world/sim-mesh.js';
import {MASS_MUSCLE_COUNT,MASS_MUSCLE_INDEX} from '../core/packages/domain/world/musculoskeletal-mass.js';
import {MUSCLE_COMPARTMENT_INDEX} from '../core/packages/domain/world/anatomical-body.js';
import {LiveBody} from '../core/packages/domain/world/live-body.js';

await RAPIER.init({});
const [file,count='256']=process.argv.slice(2);
const dev=loadLocalCommandAGIDevice('human-avatar');
if(!dev)throw Error('Missing human-avatar catalog');
const output=fs.openSync(file,'wx');
let seed=4527;
const rand=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
const maximum=arr=>arr.reduce((a,b)=>Math.max(a,b),-Infinity);
const min=arr=>arr.reduce((a,b)=>Math.min(a,b),Infinity);
const rms=arr=>Math.sqrt(arr.reduce((s,x)=>s+x*x,0)/arr.length);

function trial(index){
  const look={body:rand()<.5?'feminine':'masculine',height_m:1.53+.40*rand(),weight:.1+.84*rand(),
    muscle:.08+.88*rand(),age_years:20+Math.floor(rand()*56),outfit:'tee_jeans',footwear:'white_trainers',
    liveSoftTissue:true};
  const robot={id:'subject',at:[0,0,0],yaw:0,look,device:dev.definition.id};
  const e=new SimEngine({name:'cohort',gravity:[0,0,-9.81],hz:240,record_hz:60,iterations:16,balance:'joints',
    bodies:[{id:'floor',type:'fixed',at:[0,0,-.05],shape:{type:'box',hx:8,hy:3,hz:.05},friction:.92}],
    robots:[robot]},{rapier:RAPIER,devices:{[robot.device]:dev.definition}});
  try{
    const skin=skinnedLook({...e.people.find(p=>p.id===robot.id),look},dev.glbMeshes,e.scene.bodies);
    const map=skin.tissueMap;
    const solve=()=>skin.createSoftTissueSolver({includeStaticGravitySag:false});
    const poseState={elbow_l:1.15,elbow_r:1.15};
    const state=level=>{
      const activations=new Float64Array(MASS_MUSCLE_COUNT);
      for(const name of ['biceps_brachii_l','brachialis_l'])activations[MASS_MUSCLE_INDEX[name]]=level;
      return {activations,lTilde:new Float64Array(MASS_MUSCLE_COUNT).fill(1)};
    };
    const elbowMm=[0,.25,.5,.75,1].map(level=>{
      const a=solve().solveStep({dt:.025,poseState,muscleState:state(level)});
      let peak=-Infinity;
      for(let i=0;i<map.weldedCount;i++)
        if(map.muscleGroupId[i]===MUSCLE_COMPARTMENT_INDEX.biceps_brachii)peak=Math.max(peak,a.muscleRadialMm[i]);
      return peak;
    });
    // Identical flexion trajectories with and without unilateral activation.
    const passive=solve(),active=solve(),delta=[];
    for(let i=0;i<30;i++){
      const poseState={elbow_l:.2+1.25*Math.sin(i*Math.PI/30)};
      const a=active.solveStep({dt:1/30,poseState,muscleState:state(.8)});
      const b=passive.solveStep({dt:1/30,poseState,muscleState:state(0)});
      delta.push(maximum(a.muscleRadialMm.map((x,k)=>x-b.muscleRadialMm[k])));
    }
    const breath=solve(),ref=solve(),chest=[];
    for(let i=0;i<80;i++){
      const a=breath.solveStep({dt:.05,respiration:{depth:.8,phase:2*Math.PI*i/80}});
      const b=ref.solveStep({dt:.05});
      chest.push(rms(a.dispLocalMm.map((v,j)=>v-b.dispLocalMm[j])));
    }
    const gravity=[];
    for(const angle of [0,Math.PI/2,-Math.PI/2]){
      const solver=solve();
      let result;
      for(let i=0;i<40;i++)result=solver.solveStep({dt:.025,
        poseState:{rootQuat:[0,Math.sin(angle/2),0,Math.cos(angle/2)]},gravityWorld:[0,0,-9.81]});
      gravity.push(Array.from(result.oscillatorDispMm.slice(0,3)));
    }
    const live=new LiveBody(skin,e);
    let mass=0;
    for(const b of e.bodies.values())if(b.spec.unit===robot.id)mass+=b.rb.mass();
    const grf=[],pressures=[],depths=[];
    let minHead=2;
    for(let frame=0;frame<120;frame++){
      const vx=.68*Math.min(1,Math.max(0,(frame-12)/14));
      e.apply({verb:'assist',body:'subject-pelvis',vx,heading:0});
      for(let s=0;s<12;s++){e.step();live.sample();}
      live.measure(e.frame());
      live.solve(state(0),{breath_phase:frame*.0785,breath_depth:.8});
      const {supportN,maxPressureKPa,maxIndentMm}=live.telemetry;
      if(frame>=30){
        grf.push(supportN/(9.81*mass));pressures.push(maxPressureKPa);depths.push(maxIndentMm);
      }
      minHead=Math.min(minHead,e.bodies.get('subject-head').rb.translation().z);
    }
    return {index,look,mass,elbowMm,activePassiveMm:maximum(delta),breathRmsMm:maximum(chest),
      gravity,groundReactionBodyWeights:grf,peakGroundReaction:maximum(grf),minGroundReaction:min(grf),
      meanGroundReaction:grf.reduce((s,x)=>s+x,0)/grf.length,peakContactKPa:maximum(pressures),
      maxIndentMm:maximum(depths),minHeadM:minHead,distanceM:live.root.rb.translation().x};
  }finally{e.dispose();}
}
try{
  for(let i=0;i<Number(count);i++){
    const result=trial(i);
    fs.writeSync(output,JSON.stringify(result,(k,v)=>{
      if(typeof v!=='number')return v;
      if(!Number.isFinite(v))throw Error('Non-finite '+k);
      return Number(v.toFixed(5));
    })+'\n');
    if(i%10===0)console.log(new Date().toISOString(),i,result.meanGroundReaction,result.elbowMm);
  }
}finally{fs.closeSync(output);}
