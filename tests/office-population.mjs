import assert from 'node:assert/strict';
import test from 'node:test';
import { buildWorkplaceEnvironment } from '../sim_host/flagship.mjs';

for(const [year,n] of Object.entries({'1970s':8,'1980s':9,'1990s':9,'2000s':9,'2010s':8,'2020s':8,'2026':8})){
  const preset='office-'+year;
  test(preset+' instantiates every archived worker as a situated agent',()=>{
    const scene=buildWorkplaceEnvironment({preset,includeHumans:true});
    assert.equal(scene.preset,preset);
    assert.equal(scene.humans.length,n);
    const ids=new Set(scene.humans.map(h=>h.id));
    assert.equal(ids.size,n);
    assert.deepEqual(new Set(scene.humanAgents.map(a=>a.id)),ids);
    for(const a of scene.humanAgents){
      assert.ok(a.goals.length);
      assert.ok(a.goals.every(g=>!g.peerId || ids.has(g.peerId)));
      assert.ok(a.at.every(Number.isFinite));
      assert.ok(!a.routine);
      for(const b of scene.humans)if(a.id!==b.id)
        assert.ok(Math.hypot(a.at[0]-b.at[0],a.at[1]-b.at[1])>=.50,a.id+' overlaps '+b.id);
    }
    const empty=buildWorkplaceEnvironment({preset,includeHumans:false});
    assert.equal(empty.humans.length,0);
    assert.equal(empty.humanAgents.length,0);
  });
}

import RAPIER from '@dimforge/rapier3d-compat';
import { CommandAGISimSession } from '../sim_host/commandagi_sim_host.mjs';

test('each office binds all archived identities to live tissue, MASS and autonomous controls', async()=>{
  await RAPIER.init();
  for(const preset of ['office-1970s','office-1980s','office-1990s','office-2000s','office-2010s','office-2020s','office-2026']){
    const session=new CommandAGISimSession();
    try{
      const scene=buildWorkplaceEnvironment({preset,includeHumans:true});
      const ids=new Set(scene.humans.map(a=>a.id));
      await session.init({env_preset:preset,headless:true,include_humans:true,seed:872,audio_rate:24000,control_hz:20});
      assert.ok(session.physicalIntegrity.ok,preset);
      const result=await session.step({action:[],skip_render:true});
      assert.ok(result.causality_report.ok,preset);
      assert.deepEqual(new Set(session.liveBodies.keys()),ids,preset);
      assert.deepEqual(new Set(session.massCoordinators.keys()),ids,preset);
      assert.deepEqual(new Set(session.organicRuntime.agents.keys()),ids,preset);
      for(const [id,body] of session.liveBodies){
        assert.ok(body.visual.tissueStateWelded.length>0,id);
        assert.ok(body.visual.tissueStateWelded.every(Number.isFinite),id);
        assert.ok(session.organicRuntime.agents.get(id).mind.lastIntention.action,id);
        assert.ok(Number.isFinite(body.telemetry.supportN),id);
        assert.ok(session.skinnedLooks.find(s=>s.unit===id).meshes.some(m=>m.name.startsWith('outfit:')),id);
      }
    }finally{await session.close();}
  }
});

test('the 1970s filing aisle leaves room to pivot between chair and cabinet',()=>{
    const s=buildWorkplaceEnvironment({preset:'office-1970s',includeHumans:true});
    const eli=s.humans.find(h=>h.id==='eli');
    for(const id of ['chair-hall-chair-10','file-cab-1']){
        const b=s.bodies.find(b=>b.id===id);
        const dx=eli.at[0]-b.at[0],dy=eli.at[1]-b.at[1];
        const a=b.rot?2*Math.atan2(b.rot[2],b.rot[3]):0;
        const u=Math.abs(dx*Math.cos(a)+dy*Math.sin(a))-b.shape.hx;
        const v=Math.abs(dy*Math.cos(a)-dx*Math.sin(a))-b.shape.hy;
        assert.ok(Math.hypot(Math.max(u,0),Math.max(v,0))>=.41,id);
    }
});
