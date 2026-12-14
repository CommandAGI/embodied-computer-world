// Compare single-foot forces with published group means (PMC5312453,
// Table 2 and methods). This is a simulation benchmark, not a clinical model.
// node examples/force_plate.mjs output.json [tune_walking.json] [number of bodies]
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import RAPIER from '@dimforge/rapier3d-compat';
import {SimEngine} from '../core/packages/runtime/adapters/sim-engine.js';
import {loadLocalCommandAGIDevice} from '../sim_host/device_loader.mjs';

const references=[
    {speed:1.21,early:1.08,late:1.10},
    {speed:1.34,early:1.11,late:1.11},
    {speed:1.48,early:1.12,late:1.12},
];
const mean=xs=>xs.length?xs.reduce((s,x)=>s+x,0)/xs.length:null;

await RAPIER.init();
const dev=loadLocalCommandAGIDevice('human-avatar')?.definition;
if(!dev)throw Error('Missing human-avatar device');

// Forward and backward passes through a two-pole Butterworth low pass.
// Ignore startup and truncated stances at the endpoints.
function lowpass(signal,hz){
    const a=Math.tan(Math.PI*50/hz);
    const scale=1/(1+Math.SQRT2*a+a*a);
    const b=scale*a*a,p=2*(a*a-1)*scale,q=(1-Math.SQRT2*a+a*a)*scale;
    function filter(x){
        const y=new Float64Array(x.length);
        y[0]=x[0];y[1]=x[1];
        for(let i=2;i<x.length;i++)y[i]=b*(x[i]+2*x[i-1]+x[i-2])-p*y[i-1]-q*y[i-2];
        return y;
    }
    return filter(filter(signal).reverse()).reverse();
}

export function trial(index,speed,gait,hz=1000,seconds=7){
    const height_m=1.75+.09*Math.SQRT2*Math.cos(2*Math.PI*index/10);
    const look={body:index%2?'feminine':'masculine',height_m,weight:.42+.1*Math.sin(index),muscle:.53};
    const engine=new SimEngine({
        name:'force-plate',gravity:[0,0,-9.81],hz,iterations:16,record_hz:50,balance:'joints',
        bodies:[{id:'floor',type:'fixed',shape:{type:'box',hx:18,hy:4,hz:.05},at:[0,0,-.05],friction:.91}],
        robots:[{id:'subject',device:dev.id,at:[0,0,0],yaw:0,look}],
    },{rapier:RAPIER,devices:{[dev.id]:dev}});
    try{
        engine.gaitParameters=gait;
        const pelvis=engine.bodies.get('subject-pelvis').rb;
        let mass=0;
        for(const b of engine.bodies.values())if(b.spec.unit==='subject')mass+=b.rb.mass();
        const force=new Float64Array(hz*seconds);
        let fell=false,origin=0,requested=0,x=0;
        for(let i=0;i<force.length;i++){
            if(i%Math.round(hz/50)===0){
                const target=speed*Math.min(1,Math.max(0,(i/hz-.3)/1.2));
                requested=Math.max(0,Math.min(1.95,requested+.046*(target-pelvis.linvel().x)));
                engine.apply({verb:'assist',body:'subject-pelvis',heading:0,vx:requested});
            }
            engine.step();
            const p=pelvis.translation();
            if(p.z<.38*height_m || Math.abs(p.y)>3.5){fell=true; break;}
            if(i===hz*(seconds-4)-1)origin=p.x;
            x=p.x;
            engine.forEachBodyContact('subject-foot-l',(b,point,normal,impulse)=>{
                if(b.id==='floor')force[i]+=impulse*normal[2]*hz/(mass*9.81);
            });
        }
        const measured=fell?null:(x-origin)/4;
        const matched=!fell && Math.abs(measured-speed)<.025*speed;
        const filtered=lowpass(force,hz),steps=[];
        let start=-1;
        const gap=Math.round(hz*.024);
        if(!fell)for(let i=hz*(seconds-4);i<force.length-25;i++){
            if(filtered[i]>.04 && filtered[i-1]<=.04 && start<0)start=i;
            if(start<0 || filtered[i]>.04)continue;
            let j=i;
            while(j<i+gap && filtered[j]<=.04)j++;
            if(j<i+gap)continue;
            const mid=Math.floor((start+i)/2);
            if(i-start>=.25*hz && i-start<1.35*hz)steps.push({
                seconds:(i-start)/hz,early:Math.max(...filtered.subarray(start,mid)),
                late:Math.max(...filtered.subarray(mid,i)),
            });
            start=-1;
        }
        return {index,height_m,mass,speed,measured,fell,matched,steps};
    }finally{engine.dispose();}
}

if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url){
const [file,model,count='10']=process.argv.slice(2);
const params=model ? JSON.parse(fs.readFileSync(model)).best.params : null;
const report={
    source:'https://pmc.ncbi.nlm.nih.gov/articles/PMC5312453/',table:2,referenceUnits:'m/s and body weights',
    method:'Synthetic adults, 1 kHz rigid contact. 50 Hz zero-phase low pass. Maxima in first and second halves of complete left stances. Means equally weighted by subject, speed tolerance 2.5%.',
    limitations:'Half-stance maxima approximate the two peaks and may not be distinct. Published group means only. No individual motion capture or matched shoe model.',
    results:{},
};
for(const [mode,gait] of Object.entries(params?{original:null,candidate:params}:{original:null})){
    report.results[mode]=[];
    for(const reference of references){
        const trials=[];
        for(let j=0;j<Number(count);j++){
            const t=trial(j,reference.speed,gait);
            trials.push(t);
            console.log(mode,j,reference.speed,t.measured,t.fell,t.steps.length);
        }
        const ok=trials.filter(t=>t.matched&&t.steps.length);
        const aggregate=key=>mean(ok.map(t=>mean(t.steps.map(s=>s[key]))));
        const early=aggregate('early'),late=aggregate('late');
        const summary={subjects:trials.length,falls:trials.filter(t=>t.fell).length,accepted:ok.length,early,late,
            earlyBias:early===null?null:early-reference.early,lateBias:late===null?null:late-reference.late};
        report.results[mode].push({reference,gait,summary,trials});
        fs.writeFileSync(file,JSON.stringify(report,(_,v)=>typeof v==='number'?Number(v.toFixed(6)):v,2)+'\n');
    }
}
}
