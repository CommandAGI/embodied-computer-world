// Paired rollouts of identical scenes with/without the trained task vectors.
// Usage: node examples/evaluate_live_motors.mjs results.jsonl [ticks] [presets...]
import fs from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import { CommandAGISimSession } from '../sim_host/commandagi_sim_host.mjs';
import { WORKPLACE_PRESETS } from '../core/packages/domain/world/workplace-suite.js';
import { FLAGSHIPS } from '../core/packages/domain/world/flagship.js';

const [file,ticks='200',...subset]=process.argv.slice(2);
if(!file || !(Number(ticks)>0))throw Error('Expected results.jsonl [ticks] [presets...]');
await RAPIER.init();
const output=fs.openSync(file,'wx');
const presets=subset.length ? subset : [...WORKPLACE_PRESETS,...Object.keys(FLAGSHIPS)];
try{
  for(const preset of presets)for(const edited of [false,true]){
    const session=new CommandAGISimSession();
    try{
      await session.init({headless:true,include_humans:true,env_preset:preset,audio_rate:24000,seed:872});
      const stats={};
      let causal=true,unattributed=0;
      const {engine,organicRuntime}=session;
      if(!session.liveBodies.size || engine.scene.balance!=='joints')throw Error('Expected joint-driven people');
      for(const [id,agent] of organicRuntime.agents){
        const policy=agent.motor.policyWeights;
        if(!policy?.deltas)throw Error('Missing motor edits');
        if(!edited)policy.deltas=null;
        stats[id]={minHeadM:Infinity,maxHeadSpeed:0,meanFootN:0,maxPressureKPa:0,
          maxSeatN:0,loadedSeatTicks:0,maxIndentMm:0,meanTrackerMm:0,walkingTicks:0,
          actions:{},upperSpeedSq:0,upperSamples:0,displacementM:0};
      }
      for(let i=0;i<Number(ticks);i++){
        const result=await session.step({skip_render:true,action:[]});
        causal&&=Boolean(result.causality_report?.ok);
        unattributed+=Object.keys(result.causality_report?.unattributed??{}).length;
        for(const [id,live] of session.liveBodies){
          const s=stats[id],a=organicRuntime.agents.get(id),t=live.telemetry;
          if(a.motor.pelvisAssist)throw Error('Unexpected pelvis assist');
          const head=engine.bodies.get(id+'-head').rb;
          const v=head.linvel(),p=live.root.rb.translation();
          s.minHeadM=Math.min(s.minHeadM,head.translation().z);
          s.maxHeadSpeed=Math.max(s.maxHeadSpeed,Math.hypot(v.x,v.y,v.z));
          s.meanFootN+=t.supportN/Number(ticks);
          s.maxSeatN=Math.max(s.maxSeatN,t.seatN);
          s.loadedSeatTicks+=Number(t.seatN>50);
          s.maxPressureKPa=Math.max(s.maxPressureKPa,t.maxPressureKPa);
          s.maxIndentMm=Math.max(s.maxIndentMm,t.maxIndentMm);
          s.meanTrackerMm+=(live.control.trackerResidualMm??0)/Number(ticks);
          s.walkingTicks+=Number(live.control.walking);
          const action=a.mind.lastIntention.action;
          s.actions[action]=(s.actions[action]??0)+1;
          s.displacementM=Math.hypot(p.x-live.root.bind.p[0],p.y-live.root.bind.p[1]);
          for(const {name,at} of live.joints){
            if(!/^(neck|spine|elbow|shoulder|wrist)/.test(name))continue;
            const q=live.q[name];
            if(!Number.isFinite(q))throw Error('Non-finite '+id+' joint '+at);
            if(s.last?.[name]!==undefined){
              s.upperSpeedSq+=((q-s.last[name])/t.dt)**2;
              s.upperSamples++;
            }
          }
          s.last=live.q;
        }
      }
      for(const s of Object.values(stats)){
        s.rmsUpperRadPerSec=Math.sqrt(s.upperSpeedSq/Math.max(1,s.upperSamples));
        delete s.last;delete s.upperSpeedSq;delete s.upperSamples;
      }
      const record={preset,edited,ticks:Number(ticks),causal,unattributed,integrity:session.physicalIntegrity.ok,stats};
      fs.writeSync(output,JSON.stringify(record,(_,v)=>typeof v==='number'?Number(v.toFixed(5)):v)+'\n');
      console.log(preset,edited,causal,unattributed,Math.min(...Object.values(stats).map(s=>s.minHeadM)));
    }finally{await session.close();}
  }
}finally{fs.closeSync(output);}
