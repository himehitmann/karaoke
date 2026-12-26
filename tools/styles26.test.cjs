'use strict';
const fs=require('node:fs'),path=require('node:path'),test=require('node:test'),assert=require('node:assert/strict');
const file=process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js');
const src=fs.readFileSync(file,'utf8'),html=fs.readFileSync(path.join(path.dirname(file),'index.html'),'utf8');
function part(a,b){
  const first=src.indexOf(a),last=src.indexOf(b,first+a.length);
  assert.ok(first>=0 && last>first,a+' / '+b);return src.slice(first,last)
}
function studio(storage=new Map()){
  const nodes={};
  for(const [tag] of html.matchAll(/<input\b[^>]*>|<select\b[^>]*>[\s\S]*?<\/select>/g)){
    const attrs=Object.fromEntries([...tag.split('>')[0].matchAll(/(\w+)="([^"]*)"/g)].map(([,k,v])=>[k,v]));
    if(!attrs.id)continue;
    if(tag.startsWith('<select')){
      attrs.type='select-one';attrs.options=Array.from(tag.matchAll(/<option value="([^"]*)"/g),([,value])=>({value}))
    }
    nodes[attrs.id]=attrs
  }
  const $=id=>nodes[id]??={};
  $('stylePreset').replaceChildren=function(...items){this.value=items[0]?.value||''};
  return Function('$','storage',[
    part('const clamp =','const uid ='),part('const themes =','const himeExample ='),
    part('const himeAutoProfiles=','function himeHasEdit('),part('function himeApplyPace(','function himeLookUI('),
    part('function himePersonalStyle(','function himeLookBindings('),part('function applyPresentation(','function himeDiscLayout('),
    `const localStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)};
    const Option=class {constructor(text,value){this.text=text;this.value=value}};
    const project={settings:{...defaults},tracks:[{clipMode:"4",manualCuts:[2,5],clipLocks:[{t:0,length:1}],lyrics:"SECRET",clips:[{id:"A"}]},{clipMode:"8"}]};
    const selected=()=>project.tracks[0],updateUI=()=>{},stopPlay=()=>{},dirty=()=>{},notify=()=>{};
    let dialog,himeUndo=null,exporting=false,himePending=false,importing=false;
    const askDialog=(title,text,label,value,fn)=>dialog={title,fn};
    himePersonalBindings();
    return {$,project,style:himePersonalStyle,dialog:()=>dialog,undo:()=>{restorePresentation(project.settings,himeUndo);himeRestorePace(himeUndo)}}`
  ].join('\n'))($,storage)
}
test('Styles verticaux · 22 vignettes distinctes, sélection et filtres de cadence',()=>{
  const controls={},$=id=>controls[id]??={},styles=fs.readFileSync(path.join(path.dirname(file),'studio.css'),'utf8');
  const grid=[],picked=[];
  $('lookGrid').append=b=>{controls[b.id]=b;grid.push(b)};
  const document={createElement:()=>({setAttribute(k,v){this[k]=v},append(...nodes){this.nodes=nodes}})};
  const api=Function('$','document','picked',[
    part('const himeQuickChanges=','function himeApplyPace('),
    part('function himeLookBindings()', 'function himeBounds('),
    'const himePersonalBindings=()=>{},himeChooseStyle=id=>picked.push(id);',
    'himeLookBindings();return {himeLooks,himePresets}'
  ].join('\n'))($,document,picked);
  const ids=Object.keys(api.himeLooks);
  assert.equal(ids.length,22);assert.equal(grid.length,22);
  assert.match(html,/id="lookCount"[^>]*>22 styles</);
  for(const [pace,count] of [['line',8],['flow',7],['rise',7],['',22]]){
    $('lookFilter').value=pace;$('lookFilter').onchange();
    assert.equal($('lookCount').textContent,count+' styles');
    assert.equal(grid.filter(b=>!b.hidden).length,count);
    for(const id of ids)assert.equal($('look-'+id).hidden,!!pace && api.himeLooks[id].pace!==pace)
  }
  for(const id of ids){
    const b=$('look-'+id),s=api.himePresets[id],look=api.himeLooks[id];
    assert.ok(styles.includes('#look-'+id+' span'),id);
    assert.equal(b.nodes[0]['aria-hidden'],'true');assert.equal(b.nodes[1].textContent,look.title);
    assert.equal(b.nodes[2].textContent,look.note);b.onclick();
    if(s.lyricMotion==='scroll')assert.equal(s.templateAccent,s.fxAccent)
  }
  assert.deepEqual(picked,ids);
  assert.equal(new Set(ids.map(id=>JSON.stringify(api.himePresets[id]))).size,22)
});
test('Mes styles · deux projets et deux titres, cadence sans médias, retour en arrière après retouche',()=>{
  const storage=new Map(),a=studio(storage);
  Object.assign(a.project.settings,{signText:'SECRET',templateArtist:'SECRET',templateTagline:'SECRET',thumbTitle:'SECRET',
    title:'SECRET',voiceRefs:['SECRET'],signImageId:'SECRET',format:'tall',cutBpm:125,fade:7,playbackSpeed:1.5,
    pulseAmount:8,pulseMode:'major',font:'mono',grade:'iris',cutFx:'whip',lyricMotion:'ink',fxInk:'#e3cdda',particleKind:'sparkle'});
  a.project.tracks[0].clipMode='amv';
  a.$('saveStylePreset').onclick();a.dialog().fn('Crépuscule');
  const raw=[...storage.values()][0];
  assert.doesNotMatch(raw,/SECRET|format|cutBpm|playbackSpeed|manualCuts|clipLocks|signText|signImage|"fade":/);
  const b=studio(storage),before=structuredClone(b.project);
  b.$('styleDetails').open=true;b.$('styleDetails').ontoggle();
  assert.equal(b.$('stylePreset').value,'Crépuscule');
  b.$('applyStylePreset').onclick();
  for(const k of ['font','grade','cutFx','lyricMotion','fxInk','pulseMode','pulseAmount','particleKind'])assert.equal(b.project.settings[k],a.project.settings[k],k);
  assert.equal(b.project.settings.format,'wide');assert.deepEqual(b.project.tracks.map(t=>t.clipMode),['amv','amv']);
  b.project.settings.grade='honey';b.project.tracks[1].clipMode='strong';b.undo();
  before.settings.grade='honey';before.tracks[1].clipMode='strong';
  assert.deepEqual(b.project,before);
  b.$('deleteStylePreset').onclick();assert.ok(storage.size);b.dialog().fn();assert.equal(b.$('styleModels').hidden,true);
  assert.deepEqual(b.project,before)
});
test('Mes styles · aucune clé de projet injectée, valeurs invalides écartées et plages bornées',()=>{
  const a=studio();
  const model=a.style({signText:'indésirable',clipMode:'4',grade:'constructor',theme:'__proto__',font:'unknown',
    lyricMotion:['ink'],fxAccent:'javascript:',pulseAmount:200,cutPower:-20,shakeOn:'yes',layout:'full',barsOn:false},'constructor');
  assert.deepEqual(model,{pace:null,patch:{layout:'full',pulseAmount:12,cutPower:0,barsOn:false}})
});
test('Mes styles · confirmation de remplacement, stockage non disponible et respect d’une bibliothèque illisible',async()=>{
  const storage=new Map(),a=studio(storage);
  const save=()=>{a.$('saveStylePreset').onclick();a.dialog().fn('Nuit')};
  save();const [key]=storage.keys(),initial=storage.get(key);a.project.settings.grade='honey';
  save();await Promise.resolve();assert.equal(storage.get(key),initial);assert.match(a.dialog().title,/Remplacer/);
  a.dialog().fn();assert.notEqual(storage.get(key),initial);
  storage.set(key,'corrompu');save();assert.equal(storage.get(key),'corrompu');
  assert.match(a.$('stylePresetHint').textContent,/indisponibles/);
  storage.clear();storage.set=()=>{throw new DOMException('quota','QuotaExceededError')};save();
  assert.match(a.$('stylePresetHint').textContent,/insuffisant/)
})
