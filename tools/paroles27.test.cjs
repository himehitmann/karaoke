'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict'),test=require('node:test');
const src=fs.readFileSync(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'),'utf8');
function part(a,b){
  const i=src.indexOf(a),j=src.indexOf(b,i+a.length);
  assert.ok(i>=0 && j>i,a+' / '+b);
  return src.slice(i,j)
}
const lyricApi=Function([
  part('const clamp = (v,','const uid ='),
  part('function sungTokens(','function lyricLanguage('),
  part('const karaokeWord =','function karaokeColor('),
  part('const himeTranslationDrafts=','function himeTranslationInput('),
  'return {karaokeReach,karaokeTimes,himeTranslation,himeTranslationValid}'
].join('\n'))();
test('Saisie · une actualisation par frappe, deux reconstructions de la liste à l’ajout et au retrait',()=>{
  const edit=Function([
    part('const clamp = (v,','const uid ='),
    part('function cueIndex(','function trackRecord('),
    part('const karaokeWord =','function karaokeTimes('),
    part('function storeText(','// Lines the decoder'),
    `const tr={lyrics:'',cues:[],duration:30},calls={media:0,lyrics:0,preview:0,sync:0};
    let tapIndex=0;
    const himeDetection=new WeakMap(),himeSyncHold=new WeakSet(),dirty=()=>{},cancelSync=()=>{};
    const drawMediaList=()=>calls.media++,refreshLyrics=()=>calls.lyrics++,previewFrame=()=>calls.preview++;
    const queueLyricSync=()=>calls.sync++;
    return text=>{storeText(tr,text,true,true);return {...calls}}`
  ].join('\n'))();
  for(const text of ['A','Au','Aub','Aube'])edit(text);
  assert.deepEqual(edit('Aube du jour'),{media:1,lyrics:5,preview:5,sync:5});
  assert.deepEqual(edit(''),{media:2,lyrics:6,preview:6,sync:5})
});
test('Surlignage · les 240 images d’une phrase réutilisent les mêmes largeurs sans figer les horaires',t=>{
  const {karaokeReach,karaokeTimes}=lyricApi;
  const text='Voici une ligne de huit mots à chanter',tr={cues:[{text,t:0}]};
  let measurements=0;
  const ctx={font:'16px Arial',measureText(s){measurements++;return {width:s.length*parseFloat(this.font)}}};
  const sample=(c,at)=>karaokeReach(c,text,karaokeTimes(tr,0,0,8),{n:0},at);
  let x=0;
  for(let n=1;n<=240;n++){
    const now=sample(ctx,n/30);
    assert.ok(now>=x);
    x=now
  }
  assert.equal(x,text.length*16);
  t.diagnostic(measurements+' mesures de préfixes sur 240 images');
  assert.equal(measurements,8);
  ctx.font='20px Arial';assert.equal(sample(ctx,8),text.length*20);
  assert.equal(sample({...ctx,font:'12px Arial'},8),text.length*12);
  const row=structuredClone(karaokeTimes(tr,0,0,8));
  tr.wordCues=[row];assert.equal(sample(ctx,1),120);
  row[0].t=1;row[0].e=2;row[1].t=2;
  assert.equal(sample(ctx,1),0);
  row[0].syllables=[{chars:2,at:.5}];assert.equal(sample(ctx,1.5),40);
  delete tr.wordCues;tr.cues[0].text='Un duo';
  assert.deepEqual(karaokeTimes(tr,0,0,8).map(w=>w.t),[0,4]);
  assert.deepEqual(karaokeTimes(tr,0,1,7).map(w=>w.t),[1,4])
});
test('Traduction · indexer 2 000 repères une seule fois, ignorer les silences et masquer les lignes périmées',t=>{
  const {himeTranslation:get,himeTranslationValid:validate}=lyricApi;
  let reads=0;
  const cues=Array.from({length:2000},(_,i)=>({t:i,get text(){reads++;return i%2?'A'+i:''}}));
  const source=cues.filter(c=>c.text).map(c=>c.text);
  const track={cues,translation:{source,lines:source.map(s=>'B'+s.slice(1))}};
  reads=0;
  for(let i=0;i<240;i++)assert.equal(get(track,1999),'B1999');
  t.diagnostic(reads+' lectures de texte pour 240 images sur 2 000 repères');
  assert.ok(reads<4000);
  assert.equal(get(track,1998),'');
  track.translation={source,lines:source.slice()};assert.equal(get(track,1999),'A1999');
  track.cues=cues.slice();track.cues[1]={text:'Révisé',t:1};
  assert.equal(get(track,1999),'');
  track.cues[1].text='A1';assert.equal(validate(track),true);
  assert.equal(get(track,1999),'A1999');
  track.cues[1999]={text:'Fin',t:1999};
  assert.equal(get(track,1999),'');
  assert.equal(get(track,1),'')
});
function editor(n,warning=()=>false){
  const tr={id:'a',duration:n,cues:Array.from({length:n},(_,i)=>({t:i,e:i+(warning(i)?.1:1),text:'Ligne '+(i+1)}))};
  const fields={},create=(tag,cls,textContent)=>({
    tag,cls,textContent,dataset:{},style:{},children:[],
    classList:{add(key){this[key]=true},toggle(key,on){this[key]=on}},
    setAttribute(k,v){this[k]=v},getAttribute(k){return this[k]},
    replaceChildren(){this.children=[]},append(...nodes){this.children.push(...nodes)},
    focus(){fields.focus=this}
  });
  const $=id=>fields[id]??=create(id),document={createDocumentFragment:create};
  const engine=Function('tr','$','el','document',[
    part('const clamp = (v,','const uid ='),
    part('function cueIndex(','function parseStamp('),
    part('function wordRowEnd(','function wordRow('),
    part('function changeCue(','function tapCue('),
    part('function himeMoveWords(','\n}')+'\n}',
    `let tapIndex=0,position=0;
    const project={settings:{}},selected=()=>tr,lyricFxOn=()=>false,iconButton=el,noop=()=>{};
    const fxLines=new WeakMap(),himeSyncHold=new WeakSet(),refreshLyrics=drawCues;
    const rememberLyrics=noop,cancelSync=noop,dirty=noop,previewFrame=noop,localCursor=()=>position;
    return {draw:drawCues,tap:i=>{tapIndex=i;drawCues()},seek:t=>{position=t}}`
  ].join('\n'))(tr,$,create,document);
  engine.draw();
  return {...engine,tr,$,rows:()=>$('cueList').children[0].children}
}
test('Repères · 2 000 lignes, 40 champs au maximum et accès au curseur sans déplacement du son',()=>{
  const {tr,$,rows,seek,tap,draw}=editor(2000);
  assert.equal(rows().length,40);assert.equal($('cuePrevious').disabled,true);
  $('cueNext').onclick();assert.equal($('cuePageStatus').textContent,'41–80 / 2000');
  assert.match($('focus')['aria-label'],/ligne 41 /);
  const input=rows()[5].children[0];
  input.valueAsNumber=45.25;input.onchange();
  assert.equal(tr.cues[45].t,45.25);assert.equal(tr.cues[5].t,5);
  seek(1982.5);$('cueHere').onclick();
  assert.match($('focus')['aria-label'],/ligne 1983 /);assert.equal($('cueNext').disabled,true);
  tap(39);assert.equal($('cuePrevious').disabled,true);
  tap(40);assert.match(rows()[0].cls,/active/);
  tr.id='b';draw();assert.equal($('cuePrevious').disabled,true);
  tr.cues.length=40;draw();assert.equal($('cuePages').hidden,true)
});
test('Repères · les alertes filtrées restent reliées aux bons vers malgré les changements de page',()=>{
  const {tr,$,rows,seek,draw}=editor(121,i=>i%2===0);
  const filter=$('cueReview');
  assert.equal(filter.textContent,'61 lignes à vérifier');
  filter.onclick();$('cueNext').onclick();
  assert.equal(rows().length,21);
  assert.equal(rows()[0].children[0]['aria-describedby'],'cueIssue80');
  const input=rows()[0].children[0];input.valueAsNumber=80.01;input.onchange();
  assert.equal(tr.cues[80].t,80.01);assert.equal(tr.cues[40].t,40);
  seek(3.2);$('cueHere').onclick();
  assert.equal(filter['aria-pressed'],'false');assert.match($('focus')['aria-label'],/ligne 4 /);
  tr.cues.forEach(c=>c.e=c.t+1);
  tr.cues[80].e=81;
  draw();assert.equal(filter.hidden,true);
  tr.wordCues=[[null]];draw();
  assert.ok(rows()[0].classList.flagged)
});
