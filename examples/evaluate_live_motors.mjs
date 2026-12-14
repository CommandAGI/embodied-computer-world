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
const failures=[];
const presets=subset.length ? subset : [...WORKPLACE_PRESETS,...Object.keys(FLAGSHIPS),'logistics-hall'];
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
        // Exercise the public motor settings path with identical weights in
        // both trials. Never mutate the checkpoint between runs.
        agent.motor.programMotor({strength:edited?1:0});
        // Keep the head threshold relative to each worker's starting floor.
        // The dock yard is 1.2 m below the dispatch slab.
        const [x,y]=session.liveBodies.get(id).root.bind.p;
        const yard=engine.bodies.get('yard')?.spec;
        const ground=yard && Math.abs(x-yard.at[0])<yard.shape.hx && Math.abs(y-yard.at[1])<yard.shape.hy ? 'yard':'floor';
        const support=engine.bodies.get(ground)?.spec;
        const floorZ=ground==='yard'?support.at[2]+support.shape.hz:0;
        stats[id]={ground,floorZ,minHeadM:Infinity,maxHeadSpeed:0,meanFootN:0,maxPressureKPa:0,
          maxSeatN:0,loadedSeatTicks:0,maxIndentMm:0,meanTrackerMm:0,walkingTicks:0,
          lowestHeadTick:null,nonFloorN:0,strongestContact:null,actions:{},upperSpeedSq:0,upperSamples:0,displacementM:0};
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
          const z=head.translation().z-s.floorZ;
          if(!Number.isFinite(z))throw Error('Non-finite head position '+id);
          if(z<s.minHeadM){s.minHeadM=z;s.lowestHeadTick=i;}
          for(const w of t.contactWrenches){
            if(w.other!==s.ground && w.forceN>s.nonFloorN){
              s.nonFloorN=w.forceN;
              s.strongestContact={body:w.body,other:w.other,tick:i};
            }
          }
          if(live.control.reach){
            const reach=s.reach??={samples:0,peakForceN:0,sideSwitches:0};
            reach.samples++;
            if(reach.side && reach.side!==live.control.gesture)reach.sideSwitches++;
            reach.side=live.control.gesture;
            reach.peakForceN=Math.max(reach.peakForceN,live.control.reach.contactN);
            reach.centreDistanceM=live.control.reach.centreDistanceM;
          }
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
      // These workplace goals are standing, sitting and walking. A head
      // below 60 cm indicates a collapse worth inspecting even if the
      // transition itself was entirely physical and passed causality.
      const collapsed=Object.keys(stats).filter(id=>stats[id].minHeadM<.60);
      const record={preset,edited,ticks:Number(ticks),causal,unattributed,integrity:session.physicalIntegrity.ok,collapsed,stats};
      if(!causal||unattributed||!record.integrity||collapsed.length)
        failures.push({preset,edited,causal,unattributed,integrity:record.integrity,collapsed});
      fs.writeSync(output,JSON.stringify(record,(_,v)=>typeof v==='number'?Number(v.toFixed(5)):v)+'\n');
      console.log(preset,edited,causal,unattributed,Math.min(...Object.values(stats).map(s=>s.minHeadM)));
    }finally{await session.close();}
  }
}finally{fs.closeSync(output);}
if(failures.length)throw Error('Inspect workplace rollouts '+JSON.stringify(failures));
