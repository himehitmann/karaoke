'use strict';
// Exercise the production listeners, routing, file queue and lyric matching.
// Device decoding, rendering and the media metadata reader are isolated.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'),'utf8');
function part(a,b){
  const first=src.indexOf(a),last=src.indexOf(b,first+a.length);
  assert.ok(first>=0 && last>first,a+' / '+b);return src.slice(first,last)
}
function studio(probe=async()=>{}){
  const nodes=new Map();
  function $(id){
    if(!nodes.has(id))nodes.set(id,{value:'cover',classList:{add(){},remove(){}},
      addEventListener(type,fn){this['on'+type]=fn}});
    return nodes.get(id)
  }
  const api=Function('$','probe',`
    const document=$('doc'),notes=[],notify=m=>notes.push(m),edges=[],himeListEdge=e=>edges.push(e);
    const files=new Map(),dirtyBlobs=new Set(),himeExample='atelier',practiceItems=new Map();
    const empty=()=>({tracks:[],images:[]});
    let project=empty(),exporting=false,himePending=false,importing=false,counter=0;
    const uid=()=>String(++counter),trackRecord=()=>({id:uid(),fileId:uid(),lyrics:''});
    const selected=()=>project.tracks.find(t=>t.id===project.selected),selectTrack=id=>project.selected=id;
    const audioTags=async()=>({}),readMedia=async f=>{await probe(f);return 12};
    const noop=()=>{},queueProjectLyrics=noop,probeExport=noop,dirty=noop,updateUI=noop,rebuildTimeline=noop,tick=noop;
    const parseLyrics=text=>({kind:'timed'}),storeText=(tr,text)=>tr.lyrics=text;
    async function himeAddClips(input){
      if(himePending)return;
      const tr=selected();himePending=true;
      for(const f of input){await probe(f);(tr.clips??=[]).push(f.name)}
      himePending=false;
    }
    ${part('const audioPattern =','function readMedia(')}
    ${part('let importChain =','let dragged =')}
    ${part('function bindDrops(','const decodeContexts')}
    ${part('bindDrops("audioDrop",','$("imageKind").onchange')}
    ${part('async function himeMixedDrop(','async function himeAddClips(')}
    ${part('  for(const node of [$("screen"),$("clipDrop"),$("videoDrop"),$("editSources"),$("quickBar")]){','\n}\n// EXPRESS-END')}
    return {get project(){return project},reset(){project=empty()},busy(){return importing},notes,edges,files,practiceItems,
      setExport(value){exporting=value}}
  `)($,probe);
  api.drop=async(id,list,extra={})=>{
    const e={type:'drop',dataTransfer:{items:[],types:['Files'],files:list,...extra},defaultPrevented:false,
      preventDefault(){this.defaultPrevented=true},stopPropagation(){this.stopped=true}};
    const first=id==='doc'?null:$(id).ondrop?.(e);
    const second=e.stopped?null:$('doc').ondrop(e);
    await Promise.all([first,second]);return e
  };
  api.$=$;return api
}
const file=(name,type='')=>new File(['[00:02.30]Le port'],name,{type});
const batch=k=>[file(k+'.mp4'),file(k+'.lrc'),file(k+'.mp3'),file(k+'.png')];
test('Hors cible et dans les cinq zones mixtes, le même lot est associé une seule fois',async()=>{
  for(const id of ['doc','screen','quickBar','clipDrop','videoDrop','editSources']){
    const s=studio(),event=await s.drop(id,batch('vague'));
    assert.equal(event.defaultPrevented,true);
    const {tracks,images}=s.project;
    assert.equal(tracks.length,1,id);assert.equal(images.length,1,id);
    assert.deepEqual(tracks[0].clips,['vague.mp4']);assert.equal(tracks[0].backId,images[0].id);
    assert.equal(tracks[0].lyrics,'[00:02.30]Le port')
  }
});
test('Les zones Sons et Images conservent leurs filtres sans seconde lecture à la remontée',async()=>{
  const s=studio();
  await s.drop('audioDrop',[file('a.mp4','video/mp4'),file('a.jpg')]);
  await s.drop('imageDrop',[file('b.mp3'),file('b.jpg')]);
  assert.deepEqual(s.project.tracks.map(t=>t.fileName),['a.mp4']);
  assert.deepEqual(s.project.images.map(i=>[i.name,i.kind]),[['b.jpg','cover']]);
  assert.equal(s.project.tracks[0].backId,undefined);
  await s.$('doc').ondrop({defaultPrevented:true,dataTransfer:{types:['Files'],files:batch('ignored')}});
  assert.equal(s.project.tracks.length,1)
});
test('Réorganisation interne et texte restent hors de l’importateur',async()=>{
  const s=studio();
  for(const value of ['application/x-hime-item','text/plain']){
    const e=await s.drop('doc',[],{types:[value]});assert.equal(e.defaultPrevented,false)
  }
  assert.equal(s.edges.length,2);assert.equal(s.notes.length,0)
});
test('Les enregistrements audio WebM et MP4 restent des sons et les paroles en attente sont retrouvées',async()=>{
  const s=studio();await s.drop('doc',[file('nuit.lrc')]);
  await s.drop('doc',[file('nuit.webm','audio/webm'),file('jour.mp4','audio/mp4'),file('plan.mp4','video/mp4')]);
  assert.deepEqual(s.project.tracks.map(t=>t.fileName),['nuit.webm','jour.mp4']);
  assert.equal(s.project.tracks[0].lyrics,'[00:02.30]Le port');
  assert.deepEqual(s.project.tracks[0].clips,['plan.mp4'])
});
test('Dossier en plusieurs lectures, ordre numérique et fichier indépendant sans entrée de répertoire',async()=>{
  const s=studio(),entry=name=>({isFile:true,name,file:ok=>ok(file(name))});
  const folder={isDirectory:true,createReader(){const batches=[[entry('10.mp3')],[entry('2.mp3')],[]];
    return {readEntries:ok=>ok(batches.shift())}}};
  await s.drop('doc',[],{items:[{webkitGetAsEntry:()=>folder},{getAsFile:()=>file('fin.mp3')}]});
  assert.deepEqual(s.project.tracks.map(t=>t.fileName),['2.mp3','10.mp3','fin.mp3'])
});
test('Dépôts rapprochés, clips lents et répétition du même lot d’essai, chaque fond et vidéo reste sur sa piste',async()=>{
  const s=studio(()=>new Promise(r=>setImmediate(r)));
  s.practiceItems.set('pack',batch('a'));
  const opts={types:['application/x-hime-sample'],getData:()=>'pack'};
  await Promise.all([s.drop('screen',[],opts),s.drop('quickBar',batch('b')),s.drop('clipDrop',[],opts)]);
  const {tracks,images}=s.project;
  assert.deepEqual(tracks.map(t=>t.clips),[['a.mp4'],['b.mp4'],['a.mp4']]);
  assert.deepEqual(tracks.map(t=>t.backId),images.map(i=>i.id))
});
test('Un changement de projet pendant la lecture du dossier ou du son ne pollue pas la nouvelle playlist',async()=>{
  const s=studio(()=>s.reset());
  await s.drop('audioDrop',[file('piste.mp3')]);
  assert.equal(s.project.tracks.length,0);assert.equal(s.files.size,0);assert.equal(s.busy(),false);
  const a=studio(),pending=a.drop('screen',batch('abandonné'));a.reset();await pending;
  assert.equal(a.project.tracks.length,0);assert.equal(a.files.size,0)
});
test('Export actif, dossier vide ou fichier inconnu, message explicite puis prochain dépôt accepté',async()=>{
  const s=studio();s.setExport(true);await s.drop('doc',batch('export'));s.setExport(false);
  await s.drop('doc',[]);await s.drop('doc',[file('fichier.inconnu')]);
  assert.equal(s.notes.length,3);assert.equal(s.files.size,0);
  await s.drop('doc',[file('bon.wav')]);assert.equal(s.files.size,1)
});
