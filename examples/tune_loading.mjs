// Fit loading response against the slow condition only. Keep the normal and
// fast conditions and further anatomies out of the objective entirely.
import fs from 'node:fs';
import {trial} from './force_plate.mjs';

const [file,count='1600',deadline]=process.argv.slice(2);
const end=deadline?Date.parse(deadline):Infinity;
const bounds={period:[.33,.49],stride:[.38,.74],clearance:[.02,.066],push:[.04,.17],
  heel:[-.05,.32],toe:[.02,.34],yieldRad:[0,.35],compliance:[0,.67],bend:[.003,.028],
  reachDown:[0,.042],capture:[.78,1.26]};
const params={period:.38,stride:.58,clearance:.052,push:.11,heel:0,toe:.18,
    yieldRad:0,compliance:0,bend:.011,reachDown:.035,capture:1};
let seed=871;
const rand=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
function score(params){
    const trials=[0,3].map(i=>trial(i,1.21,params,250,6));
    let loss=0;
    for(const {fell,measured,steps} of trials){
        if(fell||steps.length<3){loss+=20;continue;}
        const bias=steps.reduce((s,t)=>s+Math.hypot(t.early-1.08,t.late-1.10),0)/steps.length;
        loss+=bias+4*Math.abs(measured-1.21)+.055*Math.abs(steps.length-4);
    }
    return {params,trials,loss:loss/2};
}
const baseline=score(params);
let best=baseline;
const history=[];
for(let i=0;i<Number(count)&&Date.now()<end;i++){
    const p={...best.params};
    const one=Object.keys(bounds)[Math.floor(rand()*Object.keys(bounds).length)];
    for(const [key,[lo,hi]] of Object.entries(bounds)){
        if(key!==one && rand()>.23)continue;
        const d=(rand()-.5)*(hi-lo)*(.05+.85*Math.exp(-(i%62)/20));
        p[key]=Math.max(lo,Math.min(hi,p[key]+d));
    }
    const attempt=score(p);
    if(attempt.loss<best.loss){
        history.push({i,loss:attempt.loss,params:p});best=attempt;
        console.log(i,best.loss,best.trials.map(t=>[t.measured,t.steps.length]));
    }
    if(i%10===0||best===attempt||i+1===Number(count)){
        fs.writeFileSync(file+'.tmp',JSON.stringify({generation:i+1,baseline,best,history},null,2)+'\n');
        fs.renameSync(file+'.tmp',file);
    }
}
