'use strict';
// Run with node --test tools/translation23.test.cjs, from the project root.
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'),'utf8');
const part=(start,end)=>{
  const left=src.indexOf(start),right=src.indexOf(end,left+start.length);
  assert.ok(left>=0 && right>left,start+' / '+end);
  return src.slice(left,right)
};
const core=part('const himeTranslationDrafts=','function himeStamp(');
const sample=()=>({
  id:'a',fileId:'A',duration:12,title:'Port de nuit',lyrics:'Onde\nVent\nLumière',
  cues:[{t:.5,text:'Onde',e:2.5},{t:2.6,text:''},{t:5,text:'Vent'},{t:9,text:'Lumière'}],
  wordCues:[[{text:'onde',t:.5,e:2.5}]]
});
function editor(){
  let current=sample(),saves=0,draws=0;
  const ui={};const $=id=>ui[id]??={value:''};
  const api=Function('$','selected','dirty','previewFrame',core+`
    himeTranslationBind();
    return {get:himeTranslation,paint:himeTranslationDraw,refresh:himeTranslationUI}
  `)($,()=>current,()=>saves++,()=>draws++);
  api.refresh(current);
  return {api,$,get track(){return current},counts:()=>[saves,draws],
    pick(t){current=t;api.refresh(t)},
    paste(text){$('himeTranslationText').value=text;$('himeTranslationText').oninput()},
    apply(){ $('himeTranslationApply').onclick() },
    remove(){ $('himeTranslationRemove').onclick() }
  }
}
test('Deuxième ligne · nombre vérifié, silences exclus, blanc volontaire et retrait',()=>{
  const e=editor(),tr=e.track,source=structuredClone(tr);
  e.paste('Wave\nWind');
  assert.match(e.$('himeTranslationStatus').textContent,/2 \/ 3/);
  assert.equal(e.$('himeTranslationApply').disabled,true);
  e.apply();assert.equal(tr.translation,undefined);
  e.paste('Wave\r\n\r\n光\r\n');
  assert.equal(e.$('himeTranslationApply').disabled,false);e.apply();
  assert.deepEqual(tr.cues.map((_,i)=>e.api.get(tr,i)),['Wave','','','光']);
  assert.equal(e.$('himeTranslationApply').disabled,true);
  e.paste('A\nB\nC\nD');e.apply();
  assert.equal(e.api.get(tr,0),'Wave');
  e.remove();assert.equal(e.api.get(tr,0),'');
  assert.deepEqual(e.counts(),[2,2]);assert.deepEqual(tr,source);
  assert.equal(e.$('himeTranslationText').value,'')
});
test('Deuxième ligne · brouillons et validations distincts par piste, changement de texte et recalage',()=>{
  const e=editor(),a=e.track,b=sample();b.id='b';
  e.paste('Wave\nWind\nLight');e.apply();e.pick(b);
  assert.equal(e.$('himeTranslationText').value,'');
  e.paste('Onda\nVento');e.pick(a);
  assert.equal(e.$('himeTranslationText').value,'Wave\nWind\nLight');
  a.cues[0].t=1.5;assert.equal(e.api.get(a,0),'Wave');
  a.cues[2].text='Vent du nord';e.api.refresh(a);
  assert.equal(e.api.get(a,0),'');assert.equal(e.api.get(a,2),'');
  assert.match(e.$('himeTranslationStatus').textContent,/masquée/);
  e.paste('Wave\nNorth wind\nLight');e.apply();
  assert.equal(e.api.get(a,2),'North wind');
  e.pick(b);assert.equal(e.$('himeTranslationText').value,'Onda\nVento');
  assert.equal(e.api.get(b,0),'')
});
test('Film sous-titré · traduction dans la zone sûre, même fondu, pas de ligne pendant un silence',()=>{
  const ctx=vm.createContext({});
  const draw=vm.runInContext([
    part('const clamp = (v,','const uid ='),
    part('function cueIndex(','function parseStamp('),
    part('function smoothStep(value)','const discLabels'),
    part('const lineCache =','function drawLyrics('),
    part('function sungTokens(','function lyricLanguage('),
    part('function drawFilmForeground(','let galleryKey'),
    part('function himeBounds(','function applyPresentation('),core,
    'drawFilmForeground'
  ].join('\n;\n'),ctx);
  const tr=sample();
  tr.translation={source:['Onde','Vent','Lumière'],lines:['波','風','النور']};
  const style={templateAccent:'#ffd11f',font:'sans',textSize:120,lyricMotion:'fade',capPlace:'low',lyricsOn:true,karaokeOn:true};
  const state={globalAlpha:.8};const saves=[],text=[];
  const c={...state,measureText:s=>({width:s.length*16}),strokeText(){},
    save(){saves.push({...this})},restore(){Object.assign(this,saves.pop())},
    clip(){},beginPath(){},rect(){},fillText(value,x,y,width){text.push({value,x,y,width,alpha:this.globalAlpha,dir:this.direction})}};
  for(const [w,h,bottom,right] of [[720,1280,.23,.14],[1280,720,.08,.06],[720,720,.08,.06]]){
    text.length=0;draw(c,w,h,tr,.4,style,false);
    assert.ok(!text.some(r=>r.value==="Onde"||r.value==="波"));
    text.length=0;draw(c,w,h,tr,.6,style,false);
    const orig=text.find(r=>r.value==='Onde'),second=text.find(r=>r.value==='波');
    assert.ok(second.y>orig.y && second.y<h*(1-bottom));
    assert.ok(second.x===orig.x && second.x+second.width/2<w*(1-right));
    assert.ok(second.alpha>0 && second.alpha<.8);
    assert.ok(Math.abs(second.alpha/orig.alpha-.94)<1e-5);
    assert.equal(c.globalAlpha,.8);assert.equal(saves.length,0);
    text.length=0;draw(c,w,h,tr,3.8,style,false);assert.equal(text.some(r=>tr.translation.lines.includes(r.value)),false);
    text.length=0;draw(c,w,h,tr,10,style,false);
    assert.equal(text.find(r=>r.value==='النور').dir,'rtl');
    text.length=0;draw(c,w,h,tr,10,{...style,lyricsOn:false},false);
    assert.equal(text.some(r=>tr.translation.lines.includes(r.value)),false)
  }
});
test('Projet .hime · la traduction et le chant restaurés restent indépendants',async()=>{
  const tr=sample();
  tr.translation={source:['Onde','Vent','Lumière'],lines:['波','風','光']};
  const api=vm.createContext({crypto:require('node:crypto').webcrypto,File,Blob,TextDecoder,TextEncoder,URLSearchParams,location:{search:''},setTimeout,clearTimeout,console,
    particleKinds:['none'],particleColors:{},cleanMotion:()=>null,validMotionPoints:()=>[],tr});
  vm.runInContext([
    part('const clamp =','const tick ='),part('const themes =','const artURL'),
    part('// EXPRESS-BEGIN','// EXPRESS-END'),part('const studioLayouts=','function drawFilmForeground('),
    part('function normalize(p)','function downloadBlob('),part('function neededIds(','function releaseUnusedMedia('),
    part('async function readProject(','// Positions use playlist time'),
    'Object.assign(project,{title:"Nuit",selected:"a",savedAt:1,tracks:[tr]});files.set("A",new File(["abc"],"Source.wav"));'
  ].join('\n;\n'),api);
  const loaded=await api.readProject(api.projectBlob()),song=loaded.p.tracks[0];
  assert.equal(api.himeTranslation(song,3),'光');assert.equal(song.lyrics,tr.lyrics);
  assert.equal(song.wordCues[0][0].e,2.5);assert.equal(await loaded.blobs.get('A').text(),'abc')
});
