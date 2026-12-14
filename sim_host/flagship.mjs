import {loadLocalCommandAGIDevice} from './device_loader.mjs';
import { buildInspection } from './logistics-hall.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { FLAGSHIPS,readFlagship,buildFlagship } from '../core/packages/domain/world/flagship.js';
import { buildWorkplaceEnvironment as compact } from '../core/packages/domain/world/workplace-suite.js';
import { parseGLB } from '../core/packages/domain/world/geometry.js';
import { transformMesh } from '../core/packages/domain/world/parametric-cad.js';

export function resolveLocalProp({asset,at,q,scale,credit},cache=process.env.WORLDSIM_ASSETS){
  if(!cache || !fs.existsSync(cache) || (asset.library==='objaverse' && !credit))return null;
  const root=fs.realpathSync(cache);
  const file=path.join(root,asset.library,asset.path.replace(/\.gltf$/,'.glb'));
  if(!fs.existsSync(file) || !fs.realpathSync(file).startsWith(root+path.sep) || fs.statSync(file).size>32*1024**2)return null;
  const bytes=fs.readFileSync(file);
  const meshes=parseGLB(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length));
  // parseGLB has already changed Y-up to Z-up. Cancel that rotation before
  // applying the recorded glTF placement quaternion.
  const k=Math.SQRT1_2;
  const rot=[k*(q[0]-q[3]),k*(q[1]-q[2]),k*(q[2]+q[1]),k*(q[3]+q[0])];
  const lo=[Infinity,Infinity,Infinity],hi=lo.map(x=>-x);
  const parts=meshes.filter(m=>m.positions?.length&&!m.lines).map(m=>{
    const local=transformMesh(m,{rot,scale:scale*.001});
    local.positions.forEach((v,i)=>{lo[i%3]=Math.min(v,lo[i%3]);hi[i%3]=Math.max(v,hi[i%3]);});
    return {local,color:m.color,material:m.material};
  });
  if(!parts.length)return null;
  const center=lo.map((x,i)=>(x+hi[i])/2);
  for(const p of parts)p.local=transformMesh(p.local,{at:center.map(v=>-v)});
  return {at:at.map((v,i)=>v+center[i]),size:lo.map((v,i)=>Math.max(.001,hi[i]-v)),parts};
}

export function buildWorkplaceEnvironment(opts={}){
  const key=opts.preset;
  if(key==='logistics-hall')return buildInspection(opts,loadLocalCommandAGIDevice('generic-forklift').definition);
  if(!Object.hasOwn(FLAGSHIPS,key))return compact(opts);
  const uri=new URL('../archive/2026-12-14/'+FLAGSHIPS[key][1],import.meta.url);
  return buildFlagship(readFlagship(key,fs.readFileSync(uri,'utf8')),opts,resolveLocalProp,
    id=>id==='forklift-parked' ? loadLocalCommandAGIDevice('generic-forklift')?.definition : null);
}
export const mechanismPreset=name=>name==='logistics-hall'?'warehouse_dispatch':Object.hasOwn(FLAGSHIPS,name)?FLAGSHIPS[name][0]:name;
