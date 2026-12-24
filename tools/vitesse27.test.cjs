'use strict';
// Measured operations, not wall-clock targets. The project and bytes are real.
// The timers, IndexedDB request boundaries and list DOM are local fixtures.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),read=name=>fs.readFileSync(path.join(root,name),'utf8');
const src=read('studio.js');
function part(a,b){
  const i=src.indexOf(a),j=src.indexOf(b,i+a.length);
  assert.ok(i>=0 && j>i,a+' / '+b);return src.slice(i,j)
}
function run(code,env){
  return Function(...Object.keys(env),'"use strict";\n'+code)(...Object.values(env))
}
test('Décodage · mono, stéréo, opposition de phase et trame impaire, résultat identique par blocs',async()=>{
  const left=Float32Array.from({length:524315},(_,i)=>Math.sin(i*.012));
  const half=a=>Float32Array.from({length:a.length>>1},(_,i)=>(a[2*i]+a[2*i+1])*.5);
  for(const right of [null,left.map((s,i)=>s*.25+Math.cos(i*.007)),left.map(s=>-s)]){
    let runs=0,yields=0,now=0;
    const decodeBlob=async()=>{runs++;return {numberOfChannels:right?2:1,getChannelData:i=>i?right:left}};
    const get=run('let pcmCache=null;'+part('async function pcmFor(','// Speech models stretch')+';return pcmFor',{
      files:new Map([['media',{}]]),decodeBlob,performance:{now:()=>now+=9},
      globalThis:{scheduler:{yield:async()=>yields++}}
    });
    const a=await get({fileId:'media'});
    const stereo=right && right[1]!==-left[1],side=stereo?left.map((s,i)=>(s-right[i])*.5):null;
    const mid=stereo?left.map((s,i)=>(s+right[i])*.5):left;
    assert.deepEqual(a.speech,mid);assert.deepEqual(a.pcm,half(mid));
    assert.deepEqual(a.speechSide,side);assert.deepEqual(a.side,side && half(side));
    assert.ok(yields>=2);assert.equal(await get({fileId:'media'}),a);assert.equal(runs,1)
  }
});
test('Démarrage · sons à la demande, préchargement versionné et autonomie de la page intégrée',async()=>{
  const html=read('index.html'),single=read('Hime-Lyrics-Studio.html'),samples=read('exemples/sons-demo.json');
  const inline=single.match(/<script id="demoSounds" type="application\/json">([\s\S]*?)<\/script>/)[1];
  assert.equal(inline,samples);
  assert.ok(!src.includes(JSON.parse(samples).tracks[0]) && single.includes(src));
  const script=html.match(/<script src="([^"]*studio\.js\?v=[a-f0-9]+)"/)[1];
  assert.ok(html.includes('href="'+script+'" as="script"'));
  assert.doesNotMatch(single,/<link rel="preload"[^>]+studio\.js/);
  const entry=JSON.parse(read('offline-assets.json')).files.find(f=>f.path==='exemples/sons-demo.json');
  assert.equal(entry.bytes,Buffer.byteLength(samples));
  let requests=0;
  const loader=fromFile=>run(part('function makeWavDemo(','// Store portable')+';return demoSounds',{
    document:{getElementById:()=>fromFile?{textContent:inline}:null},
    fetch:async()=>{if(++requests===1)throw Error('interruption');return new Response(samples)}
  });
  const local=loader(true),online=loader(false);
  assert.deepEqual(await local(),JSON.parse(samples));assert.equal(requests,0);
  await assert.rejects(online,/interruption/);
  const [a,b]=await Promise.all([online(),online()]);
  assert.equal(a,b);assert.equal(requests,2);assert.deepEqual(a,await local())
});
function saveFixture(){
  let now=1000,serial=0,writes=0,record=null,journal=null;
  const timers=new Map(),project={tracks:[{fileId:'a',cues:Array.from({length:2000},(_,i)=>({t:i,text:'Phrase '+i}))}],images:[],settings:{}};
  const items={get:()=>record,put:s=>record=s},db={transaction:()=>({objectStore:()=>items})};
  const api=run(part('function dirty()','async function loadStored()')+
    ';return {dirty,saveOnExit,flushSave,done:()=>saveQueue}',{
    loading:false,playing:false,project,saveVersion:0,lastStamp:0,firstEditAt:0,saveTimer:0,saveQueue:Promise.resolve(),
    currentProjectStore:{base:0},journalVersion:-1,queuedVersion:-1,durableVersion:0,clearMediaOnSave:false,storageLabel:()=>{},dirtyBlobs:new Set(),
    HimeProjects:{summary:p=>({title:p.title})},journalKey:'test',localStorage:{setItem:(_,s)=>{writes++;journal=s},getItem:()=>journal,removeItem:()=>journal=null},
    Date:{now:()=>now},setTimeout:(fn,ms)=>{timers.set(++serial,{fn,ms});return serial},clearTimeout:id=>timers.delete(id),
    files:new Map([['a',1]]),neededIds:()=>['a'],dbOpen:Promise.resolve(db),finite:n=>Number(n)||0,reqResult:async r=>r,txDone:async()=>{}
  });
  return {...api,project,timers,advance:ms=>now+=ms,writes:()=>writes,record:()=>record,journal:()=>JSON.parse(journal),other:s=>journal=s}
}
test('Sauvegarde · 120 déplacements, une seule transaction et reprise immédiate à la fermeture',async()=>{
  const f=saveFixture();
  for(let i=1;i<=120;i++){f.project.playhead=i;f.dirty();f.advance(4)}
  assert.equal(f.writes(),0);assert.equal(f.timers.size,1);
  f.saveOnExit();f.saveOnExit();
  assert.equal(f.writes(),1);assert.equal(f.timers.size,0);
  assert.equal(f.journal().p.playhead,120);assert.deepEqual(f.journal().media,['a']);
  await f.done();assert.equal(f.record().playhead,120);assert.equal(f.journal(),null)
});
test('Sauvegarde · mouvement continu plafonné, dernière valeur préservée et reprise concurrente intacte',async()=>{
  const f=saveFixture();
  f.project.settings.alpha=1;f.dirty();f.advance(610);
  f.project.settings.alpha=2;f.dirty();assert.equal([...f.timers.values()][0].ms,40);
  f.advance(41);f.dirty();assert.equal(f.writes(),1);
  f.project.settings.alpha=3;f.dirty();
  assert.equal(f.journal().p.settings.alpha,2);
  await f.done();assert.equal(f.record().settings.alpha,2);
  [...f.timers.values()][0].fn();f.other('{"p":{"savedAt":5000}}');
  await f.done();assert.equal(f.record().settings.alpha,3);assert.equal(f.journal().p.savedAt,5000)
});
test('Médias · 9 fragments vérifiés en 3 lectures, relecture des octets et détection de troncature',async()=>{
  const records=new Map(),store={put:(data,key)=>records.set(key,data),get:k=>records.get(k),delete:k=>records.delete(k)};
  const db={transaction:()=>({objectStore:()=>store})};
  const api=run(part('const mediaEncoding =','function mediaNames(')+';return {mediaChunkSize,stageMedia,storedFile}',{
    uid:()=>'fixed',reqResult:async r=>r,txDone:async()=>{}
  });
  const bytes=new Uint8Array(8*api.mediaChunkSize+31);
  for(let i=0;i<bytes.length;i++)bytes[i]=i%251;
  const file=new File([bytes],'test.mp4',{type:'video/mp4'});
  let reads=0;
  const info=await api.stageMedia(db,{size:file.size,type:file.type,name:file.name,slice:(a,b)=>{reads++;return file.slice(a,b)}});
  assert.equal(info.count,9);assert.equal(reads,3);
  const restored=await api.storedFile(db,info,file.name);
  assert.equal(restored.name,file.name);assert.equal(restored.type,file.type);
  assert.deepEqual(new Uint8Array(await restored.arrayBuffer()),bytes);
  records.delete(info.prefix+'1');assert.equal(await api.storedFile(db,info,file.name),null);
  await assert.rejects(api.stageMedia(db,{size:100,slice:()=>file.slice(0,20)}),/incomplète/)
});
test('Réouverture · trois fichiers simultanés au maximum, ordre préservé malgré une erreur',async()=>{
  let busy=0,peak=0;
  const restore=run(part('async function restoreStoredMedia(','function normalize(p)')+';return restoreStoredMedia',{
    storedFile:async(_,v,name)=>{
      busy++;peak=Math.max(peak,busy);
      await new Promise(resolve=>setTimeout(resolve,v===0?8:1));busy--;
      if(v===2)throw Error('illisible');return name
    }
  });
  const entries=Array.from({length:14},(_,i)=>['id'+i,i]);
  const result=await restore(null,entries,new Map([['id0','premier']]));
  assert.equal(peak,3);assert.equal(result.get('id0'),'premier');
  assert.deepEqual([...result.keys()],entries.filter(e=>e[1]!==2).map(e=>e[0]))
});
test('Médiathèque · 100 titres, navigation sans recréer les lignes, doublons, ordre et vignettes actualisés',()=>{
  let nodes=0;
  function el(tag,css,textContent){
    nodes++;
    const classes=new Set();
    return {tag,css,textContent,children:[],dataset:{},
      classList:{add:k=>classes.add(k),toggle:(k,on)=>on?classes.add(k):classes.delete(k),contains:k=>classes.has(k)},
      setAttribute(k,v){this[k]=v},append(...children){this.children.push(...children)},
      replaceChildren(frag){this.children=frag.children;for(const row of this.children)row.parent=this},
      replaceWith(row){const list=this.parent.children;list[list.indexOf(this)]=row;row.parent=this.parent}}
  }
  const tracks=Array.from({length:100},(_,i)=>({id:i,fileId:i,title:'Chanson '+i,fileName:i+'.mp3',duration:30,cues:[]}));
  const project={tracks,selected:1,settings:{},images:[{id:'p',kind:'cover',name:'Pochette'}]};
  const files=new Map(tracks.map(t=>[t.id,{size:31}]));
  const controls={},$=id=>controls[id]??=el('div');
  const noop=()=>{};
  const draw=run(part('function himeRepeats(','// Keep internal drags')+
      part('const mediaRowState=','function nativeFile(')+';return drawMediaList',{
    project,files,el,$,document:{createDocumentFragment:()=>({children:[],append(row){this.children.push(row)}})},
    himeBindGrip:noop,icon:el,iconButton:el,assetURL:id=>id,coverThumbURL:'base',timeLabel:String,
    playbackFileId:t=>t.fileId,selected:()=>tracks.find(t=>t.id===project.selected)
  });
  $('imageKind').value='cover';draw('audio');draw('image');
  const rows=$('tracks').children,before=rows.slice(),count=nodes;
  const thumb=i=>rows[i].children[2].children[0];
  assert.equal(thumb(9).tag,'span');
  assert.equal(thumb(9).src,undefined);
  project.selected=9;tracks[9].coverId='p';tracks[2].fileName=tracks[1].fileName;
  draw('audio');draw('image');
  assert.ok(rows[1].classList.contains('possible-repeat'));
  assert.ok(!rows[1].classList.contains('selected') && rows[9].classList.contains('selected'));
  assert.ok($('images').children[0].classList.contains('selected'));
  assert.equal(thumb(9).tag,'img');
  assert.equal(thumb(9).src,'p');
  assert.notEqual(rows[9],before[9]);assert.equal(rows[1],before[1]);assert.ok(nodes>count);
  const updated=nodes;
  for(let i=10;i<60;i++){project.selected=i;draw('audio');draw('image')}
  assert.equal(nodes,updated);
  tracks.reverse();draw('audio');assert.equal(rows[0].dataset.id,99);
  tracks.pop();draw('audio');assert.equal($('tracks').children.length,99)
});
