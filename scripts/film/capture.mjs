// Capture a frame of a live session for the offline CPU path tracer.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import RAPIER from '@dimforge/rapier3d-compat';
import { CommandAGISimSession } from '../../sim_host/commandagi_sim_host.mjs';
import { resolveCamera } from '../../sim_host/workstation_renderer.mjs';
import { MONITOR } from '../../sim_host/keyboard_layout.mjs';
import { transformMesh } from '../../core/packages/domain/world/parametric-cad.js';
import { sceneMeshes } from '../../core/packages/domain/world/scene-render.js';
import { framePoser, poseSkinned } from '../../core/packages/domain/world/sim-mesh.js';

const linear = x => x <= .04045 ? x/12.92 : ((x+.055)/1.055)**2.4;
function material(mesh,theme){
  const id=mesh.id?.split(':')[1] ?? mesh.name ?? '';
  const mat=mesh.material??{};
  if(mesh.monitorUV)return [0,0,0,.19,0,10,1];
  let kind=0,rough=.58,metal=0;
  if (mat.surface==='concrete')kind=3;
  else if (id.startsWith('hall-cell-glass'))kind=13;
  else if (id==='floor') kind=/warehouse|factory|datacenter|wet_lab/.test(theme)?3:1;
  else if (/wall|baseboard/.test(id)) kind=8;
  else if (mat.surface==='wood' || (/desk|trestle|table/.test(id) && (mat.metalness??0)<.35)) kind=2;
  else if (/^outfit|mousepad|carpet/.test(id)||mat.surface==='cloth') kind=4;
  else if ((mat.metalness??mat.metallic??0)>.45) kind=5;
  else if(id==='skin') {kind=6;rough=.57;}
  else if(id.startsWith('hair:')) kind=7;
  else if(id==='brows' && mesh.uvs) kind=11;
  else if(id==='eyes') {kind=12;rough=.13;}
  let emission=[0,0,0];
  if(mat.emissive){
    emission=mat.emissive.map(x=>linear(x)*(mat.emissiveIntensity??1));
    if((id==='arch-room' && mat.roughness===.10) || id.startsWith('hall-window-glass'))kind=9;
  }
  return [...emission,kind===12?rough:mat.roughness??rough,mat.metalness??mat.metallic??metal,kind,mat.opacity??1];
}

// UV coordinates occupy the vertex color field only for the live monitor.
// Its actual body transformation includes wobble from desk impacts.
export function monitorQuad(pose,spec={}){
  const w=spec?.width??MONITOR.screenWidth,h=spec?.height??MONITOR.screenHeight;
  const y=-((spec?.depth??MONITOR.depth)/2+.0018);
  const corners=[[0,0],[0,1],[1,1],[0,0],[1,1],[1,0]];
  const mesh=transformMesh({
    positions:corners.flatMap(([u,v])=>[(u-.5)*w,y,(.5-v)*h]),
    normals:corners.flatMap(()=>[0,-1,0]),
  },{at:pose.p,rot:pose.q});
  return {positions:mesh.positions.map(v=>v*1000),normals:mesh.normals,
    monitorUV:corners.flatMap(([u,v])=>[u,v,0])};
}

export function filmScene(session,camera='social_cam',options={}){
  const {engine,bodyLooks,skinnedLooks,robotLooks,cache}=session;
  const frame=engine.frame(),{layout,scene,devices}=engine;
  const {poseOf,clothAt,faceOf}=framePoser(layout,frame);
  const view=typeof camera==='string'?resolveCamera({cameraName:camera,engine,frame,robot:session.built.robot,
    realG1:session.realG1,cameraPresets:session.cameraPresets}).cameraM:camera;
  const skip=new Set((skinnedLooks??[]).flatMap(s=>s.slots));
  const looks={};
  for(const r of scene.robots??[])if(robotLooks?.has(r.id))looks[r.device]=robotLooks.get(r.id);
  const meshes=sceneMeshes({scene,layout,frame,devices,bodyLooks,looks,cache})
    .filter(m=>!skip.has(m.id?.split(':')[1]) && !m.lines);
  const people=[];
  for(const skin of skinnedLooks??[]) {
    if(!skin.meshes.some(m=>m.name.startsWith('outfit:'))) throw Error('Film capture requires dressed avatars');
    const posed=poseSkinned(skin,poseOf,clothAt,faceOf);
    const body=posed.find(m=>m.name==='skin');
    const visual=session.liveBodies.get(skin.unit)?.visual;
    if(body && visual)body.liveState=visual.tissueStateWelded;
    people.push({id:skin.unit,parts:posed});
  }
  const screen=session.hasComputer && session.screenRgb && poseOf('monitor');
  if(screen){
    if(!(session.screenW>0 && session.screenH>0) ||
        session.screenRgb.length!==session.screenW*session.screenH*3)throw Error('Bad RGB screen');
    meshes.push(monitorQuad(screen,session.monitorSpec));
  }
  const side=engine.bodies.get('side-wall-r')?.spec.at[0]??2.24;
  const night=['datacenter','creative_studio','trading'].includes(session.envTheme);
  const hall=engine.bodies.has('hall-ceiling-1')||engine.bodies.has('hall-ceiling')||engine.bodies.has('hall-wall-n');
  const windowLights=[];
  for(const [id,{spec:b}] of engine.bodies){
    if(!id.startsWith('hall-window-glass'))continue;
    const faceX=b.shape.hx<b.shape.hy;
    windowLights.push([b.at[0]-(faceX ? .09 : 0),b.at[1]-(faceX?0:.09),b.at[2],
      faceX?0:b.shape.hx*2,faceX?b.shape.hy*2:0,0, 0,0,b.shape.hz*2, 4.9,5.5,6.6]);
  }
  const ceiling=engine.bodies.get('hall-ceiling-1')?.spec??engine.bodies.get('hall-ceiling')?.spec;
  const z=Math.min(4.9,ceiling ? ceiling.at[2]-ceiling.shape.hz-.21 : 4.8);
  const highBays=[];
  for(const [id,{spec:b}] of engine.bodies){
    if(!id.startsWith('high-bay-'))continue;
    const [x,y,height]=b.at;
    highBays.push([x,y,height-b.shape.hz-.002,2*b.shape.hx-.04,0,0,0,2*b.shape.hy-.04,0,20.8,22.4,24]);
  }
  const lights=options.lights??(highBays.length ? highBays : hall ? [
    ...windowLights,
    ...(engine.bodies.has('hall-wall-n') ? [
      [-5.2,-2.8,4.1, 2.8,0,0, 0,1.3,0, 10.5,11.2,12],
      [-8.2,1.5,3.1, 0,2.6,0, 0,0,1.6, 4.3,5.3,7.1],
    ]:[]),
    ...(engine.bodies.has('hall-column-0-n') ? [-1,1].flatMap(side=>
      [-3,-1,1,3].map(i=>[i*15,side*15,9.1, 28,0,0, 0,28,0, 1.1,1.17,1.24])) : []),
    ...[-1,1].flatMap(i=>[-1,1].map(j=>[i*(night ? .5 : 2.65),j*2,z,
      night ? .5 : 2,0,0,0,night?1.6:1,0,...(night?[12,13,16]:[6.8,6.4,5.9])])),
  ] : [
    [0,.45,2.414, 1.38,0,0, 0,.072,0, 23,21,18],
    [-1.55,-1.10,2.98, 1.5,0,0, 0,.55,0, 7.3,7,6.8],
    ...(night?[[1.12,-.44,2.91, 1.32,0,0, 0,.62,0, 8.3,9.2,12],
      [0,-1.82,1.71,1.7,0,0,0,0,.8,1.5,1.9,2.6]]:
      [[side-.105,.35,1.50, 0,2.04,0, 0,0,1.7, 4.9,5.8,7.4]]),
  ]);
  return {meshes,people,view,lights,screen,windowLights};
}

export function capture(session,file,camera='social_cam',options={}){
  const {engine}=session;
  const {meshes,people,view,lights,screen,windowLights}=filmScene(session,camera,options);
  const monitor=screen ? meshes.pop() : null;
  for(const p of people)meshes.push(...p.parts);
  if(monitor)meshes.push(monitor);
  const fd=fs.openSync(file,'w');
  const floats=a=>fs.writeFileSync(fd,Float32Array.from(a));
  const count=n=>fs.writeFileSync(fd,Uint32Array.of(n));
  try{
    floats([...view.at,...view.look_at,view.fov_deg??46,options.aperture??.002,options.exposure??(windowLights.length ? .78 : 1.05)]);
    count(lights.length);
    for(const light of lights)floats(light);
    const n=meshes.reduce((s,m)=>s+m.positions.length/9,0);
    if(!Number.isInteger(n)) throw Error('Expected triangle soup');
    count(n);
    for(const m of meshes){
      const buf=new Float32Array(34*m.positions.length/9);
      const props=material(m,session.envTheme);
      const rgb=(m.color??[.54,.56,.59]).map(linear);
      let o=0;
      for(let i=0;i<m.positions.length;i+=9) {
        for(let j=i;j<i+9;j++)buf[o++]=m.positions[j]*.001;
        for(let j=i;j<i+9;j++)buf[o++]=m.normals?.[j]??0;
        if(props[5]===11){
          // The brow material uses UVs and stores hair tint in the otherwise
          // unused emission slot, retaining the fixed triangle stride.
          for(let k=i/3;k<i/3+3;k++){
            buf[o++]=m.uvs[2*k];buf[o++]=m.uvs[2*k+1];buf[o++]=0;
          }
          for(let k=0;k<3;k++)props[k]=linear(m.colors[i+k]);
        }else if(props[5]===6 && m.opticalChannels){
          let rough=0;
          for(let j=i;j<i+9;j+=3){
            const a=4*j/3,b=4*m.weld.v2w[j/3],opt=m.opticalChannels;
            const pressure=Math.max(0,Math.min(1,m.liveState?.[b]??0));
            const nail=m.nailMaskWelded?.[b/4]??0;
            const tone=1-.09*opt[a+3];
            const blush=(opt[a+2]-.32)*.14;
            buf[o++]=linear(Math.min(1,m.colors[j]*tone*(1+blush+.03*pressure)));
            buf[o++]=linear(Math.min(1,m.colors[j+1]*tone*(1+.13*pressure-.4*blush)));
            buf[o++]=linear(Math.min(1,m.colors[j+2]*tone*(1+.09*pressure-.3*blush)));
            rough+=.38+.32*opt[a+1]-.13*nail;
          }
          props[3]=Math.max(.24,Math.min(.82,rough/3));
        }else{
          for(let j=i;j<i+9;j++)buf[o++]=m.monitorUV?.[j]??(m.colors?linear(m.colors[j]):rgb[j%3]);
        }
        buf.set(props,o);o+=7;
      }
      fs.writeFileSync(fd,buf);
    }
    if(screen){
      count(session.screenW);
      count(session.screenH);
      fs.writeFileSync(fd,session.screenRgb);
    }
    return {triangles:n,view,time:engine.t,liveFramebuffer:Boolean(screen)};
  }finally{fs.closeSync(fd);}
}

if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const [out,preset='social_coworking',camera='social_cam',steps='10']=process.argv.slice(2);
  if(!out)throw Error('Usage: node scripts/film/capture.mjs file.bin [preset] [camera or JSON] [steps]');
  await RAPIER.init();
  const session=new CommandAGISimSession();
  try {
    await session.init({env_preset:preset,include_humans:true,headless:true,audio_rate:24000});
    for(let i=0;i<Number(steps);i++)await session.step({action:[],skip_render:true});
    console.log(capture(session,out,camera.startsWith('{')?JSON.parse(camera):camera));
  } finally {await session.close();}
}
