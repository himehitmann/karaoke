'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),{getEventListeners}=require('node:events');
const studio=fs.readFileSync(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'),'utf8');
const a=studio.indexOf('const clonePool=[]'),b=studio.indexOf('async function parallelSeparate(',a);
assert.ok(a>=0&&b>a);

// Use real transferable buffers and abort signals, but control the worker's
// completion order and the idle clock. No runtime, models or network.
function fixture(){
  const workers=[],timers=new Map(),progress=[];
  let now=0,id=0;
  const later=(fn,ms)=>{timers.set(++id,{fn,at:now+ms});return id};
  function advance(ms){
    now+=ms;
    for(const [key,timer] of timers)if(timer.at<=now){timers.delete(key);timer.fn()}
  }
  class Worker{
    constructor(){this.jobs=[];workers.push(this)}
    terminate(){this.stopped=true}
    postMessage(data,transfer){
      assert.ok(!this.stopped);
      if(data.fail)throw new RangeError('Besoin de mémoire');
      this.jobs.push(structuredClone(data,{transfer}))
    }
    send(data){this.onmessage({data})}
    success(changed){this.send({type:'result',changed})}
  }
  const env={Worker,navigator:{hardwareConcurrency:8},setTimeout:later,clearTimeout:i=>timers.delete(i),
    location:{protocol:'file:'},cloneWorkerURL:()=>'',voiceAborted:signal=>signal.throwIfAborted()};
  const api=Function(...Object.keys(env),studio.slice(a,b)+';return {poolDispatch,releaseClonePool}')(...Object.values(env));
  const send=(index,controller,inputs={})=>api.poolDispatch(index,inputs,controller.signal,
    text=>progress.push([controller,text]));
  return {send,workers,timers,advance,progress,release:api.releaseClonePool}
}
const clean=(...controllers)=>{
  for(const ctl of controllers)assert.equal(getEventListeners(ctl.signal,'abort').length,0)
};
test('Un moteur lent ne peut pas être interrompu par la veille des deux autres',async()=>{
  const f=fixture(),ctl=new AbortController();
  const pending=[0,1,2].map(i=>f.send(i,ctl));
  f.workers[0].success(10);f.workers[1].success(11);
  assert.equal(f.timers.size,0);
  f.advance(180000);
  assert.ok(f.workers.every(w=>!w.stopped));
  f.workers[2].success(12);
  assert.deepEqual(await Promise.all(pending),[10,11,12]);clean(ctl);
  assert.equal(f.timers.size,1);
  f.advance(89000);
  const next=f.send(1,ctl);f.advance(90000);
  assert.equal(f.timers.size,0);assert.ok(!f.workers[1].stopped);
  f.workers[1].send({type:'result',stems:[42]});assert.deepEqual(await next,[42]);
  f.advance(90000);assert.ok(f.workers.every(w=>w.stopped));clean(ctl)
});
test('Deux demandes simultanées sur un moteur gardent leur résultat, leurs transferts et leur progression',async()=>{
  const f=fixture(),first=new AbortController(),second=new AbortController();
  const one=Float32Array.of(1),two=Float32Array.of(2);
  const p=f.send(0,first,{source:one}),worker=f.workers[0],handler=worker.onmessage;
  const q=f.send(0,second,{source:two});
  assert.equal(one.byteLength,0);assert.equal(two.byteLength,4);assert.equal(worker.jobs.length,1);
  worker.send({type:'progress',text:'a'});worker.success(1);
  assert.equal(await p,1);await Promise.resolve();
  assert.equal(two.byteLength,0);assert.equal(worker.jobs.length,2);
  handler({data:{type:'result',changed:999}});
  worker.send({type:'progress',text:'b'});worker.success(2);
  assert.equal(await q,2);assert.deepEqual(f.progress,[[first,'a'],[second,'b']]);
  clean(first,second)
});
test('Annuler une attente préserve le travail actif, annuler le moteur démarre la suite sur un moteur neuf',async()=>{
  const f=fixture(),first=new AbortController(),skip=new AbortController(),next=new AbortController();
  const p=f.send(2,first),one=f.workers[0],queued=Float32Array.of(3);
  const wait=f.send(2,skip,{source:queued}),q=f.send(2,next);
  skip.abort();await assert.rejects(wait,{name:'AbortError'});
  assert.equal(queued.byteLength,4);assert.ok(!one.stopped);
  first.abort();await assert.rejects(p,{name:'AbortError'});
  assert.ok(one.stopped);assert.equal(one.onmessage,null);assert.equal(f.workers.length,2);
  f.workers[1].success(7);assert.equal(await q,7);clean(first,skip,next)
});
test('Échec mémoire puis libération du groupe · aucune promesse orpheline, reprise possible',async()=>{
  const f=fixture(),ctl=new AbortController();
  const jobs=[f.send(0,ctl),f.send(1,ctl),f.send(1,ctl),f.send(2,ctl,{fail:true})];
  const results=Promise.allSettled(jobs);
  f.release();
  const settled=await results;
  assert.deepEqual(settled.map(r=>r.reason.name),['AbortError','AbortError','AbortError','RangeError']);
  assert.ok(f.workers.every(w=>w.stopped&&!w.onmessage&&!w.onerror&&!w.onmessageerror));
  clean(ctl);assert.equal(f.timers.size,0);
  const retry=f.send(0,ctl);f.workers.at(-1).success(8);
  assert.equal(await retry,8);clean(ctl)
});
test('Un message illisible rejette uniquement la demande active et relance la suivante',async()=>{
  const f=fixture(),ctl=new AbortController(),p=f.send(0,ctl),q=f.send(0,ctl);
  f.workers[0].onmessageerror({message:'Réponse illisible'});
  await assert.rejects(p,/illisible/);
  assert.ok(f.workers[0].stopped);
  f.workers[1].success(42);assert.equal(await q,42);clean(ctl)
});
