// Render continuous 20 Hz motion and the matching 24 kHz binaural stream.
// node scripts/film/render.mjs path/to/trace output_dir shot [width] [spp] [frames]
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import RAPIER from '@dimforge/rapier3d-compat';
import {CommandAGISimSession} from '../../sim_host/commandagi_sim_host.mjs';
import {capture} from './capture.mjs';

const shots={
  conversation:['social_coworking','social_cam',4,48],
  seat:['office-2026',{at:[-5.86,3.65,1.50],look_at:[-3.94,2.39,.91],fov_deg:46},2,76],
  aisle:['office-2026',{at:[-5.20,.03,1.47],look_at:[-6.57,-1.84,1.12],fov_deg:53},52,52],
  office:['office-1970s','hall_cam',3,32],
  lift:['warehouse',{at:[-3.99,-4.12,1.42],look_at:[-5.75,-1.19,.85],fov_deg:43},4,48],
  warehouse:['warehouse','hall_cam',4,32],
  fulfilment:['fulfilment-center','hall_cam',4,32],
  datacenter:['datacenter-hotswap','hall_cam',3,32],
  piano:['piano_conservatory','overview_cam',4,32],
  clinic:['wet_lab_clinic','overview_cam',4,32],
  exam:['written_exam_hall','overview_cam',4,32],
  electronics:['electronics_workbench','overview_cam',4,32],
};
const [binary,dir,name,widthText='800',sppText='16',limit]=process.argv.slice(2);
if(!Object.hasOwn(shots,name))throw Error('Choose '+Object.keys(shots).join(', '));
const [preset,camera,warm,frames]=shots[name];
const width=Number(widthText),height=width*9/16,spp=Number(sppText),n=Number(limit??frames);
if(![width,height,spp,n].every(v=>Number.isInteger(v)&&v>0)||height%2)throw Error('Invalid dimensions or samples');
const folder=path.resolve(dir,name);
fs.mkdirSync(folder,{recursive:true});
const file=ext=>path.join(folder,name+'.'+ext);
const video=file('mp4');
if(fs.existsSync(video))throw Error('Already rendered '+video);
const session=new CommandAGISimSession();
await RAPIER.init();
const timeline=[];
const audio=fs.openSync(file('f32'),'w');
const pad=i=>String(i).padStart(5,'0')+'.ppm';
const ffmpeg=(...args)=>execFileSync('ffmpeg',['-loglevel','error','-y',...args],{cwd:folder});
try{
  await session.init({env_preset:preset,headless:true,include_humans:true,seed:872,audio_rate:24000,control_hz:20});
  if(!session.physicalIntegrity.ok || !session.liveBodies.size)throw Error('Invalid scene '+preset+' '+session.liveBodies.size+' people, violations '+JSON.stringify(session.physicalIntegrity.violations.slice(0,5)));
  let time=session.engine.t;
  for(let i=-warm;i<n;i++){
    const frame=await session.step({action:[],skip_render:true,
      ...(name==='lift' && i>=0 ? {lift_target_m:.65} : {})});
    const r=frame.causality_report;
    if(!r.ok || Object.keys(r.unattributed).length)throw Error('Unattributed activity at step '+i);
    if(Math.abs(session.engine.t-time-.05)>.0001)throw Error('Unexpected control interval');
    time=session.engine.t;
    if(i<0)continue;
    const block=session.audioBlock;
    if(block.length!==2400||!block.every(Number.isFinite))throw Error('Bad audio');
    const stereo=new Float32Array(block.length);
    for(let j=0;j<1200;j++){stereo[2*j]=block[j];stereo[2*j+1]=block[j+1200];}
    fs.writeFileSync(audio,stereo);
    const pose=capture(session,file('bin'),camera);
    const people={};
    for(const [id,b] of session.liveBodies){
      const p=b.root.rb.translation();
      people[id]={pelvis:[p.x,p.y,p.z],movement:b.control,footN:b.telemetry.supportN,
        seatN:b.telemetry.seatN,seatTravelMm:b.telemetry.seatTravelMm,intent:session.organicRuntime.agents.get(id).mind.lastIntention.action};
    }
    timeline.push({i,...pose,lift:frame.domain_telemetry?.lift,causality_ok:r.ok,unattributed:r.unattributed,people});
    execFileSync(path.resolve(binary),[file('bin'),path.join(folder,pad(i)),width,height,spp,5,7].map(String));
    console.log(new Date().toISOString(),name,i+1,n,pose.triangles);
    if(i%10===0 || i===n-1)
      fs.writeFileSync(file('json'),JSON.stringify({preset,width,height,spp,fps:20,audioHz:24000,timeline},null,2));
  }
}finally{
  fs.closeSync(audio);
  await session.close();
}
ffmpeg('-framerate','20','-i','%05d.ppm','-f','f32le','-ar','24000','-ac','2','-i',file('f32'),
  '-c:v','libx264','-pix_fmt','yuv420p','-crf','15','-preset','medium','-c:a','aac','-b:a','128k',
  '-movflags','+faststart',file('tmp.mp4'));
fs.renameSync(file('tmp.mp4'),video);
for(const i of new Set([0,Math.floor(n/2),n-1]))ffmpeg('-i',pad(i),pad(i).replace('ppm','png'));
for(let i=0;i<n;i++)fs.unlinkSync(path.join(folder,pad(i)));
fs.unlinkSync(file('bin'));
fs.unlinkSync(file('f32'));
