'use strict';
// Exercise real event handlers with a deterministic paint queue. The limits
// are counts, not timings, so a busy CI runner does not affect the results.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'),'utf8');
function part(first,next){
  const a=src.indexOf(first),b=src.indexOf(next,a+1);
  assert.ok(a>=0&&b>a,first);
  return src.slice(a,b)
}
function studio(){
  const nodes=new Map(),frames=[],painted=[],project={settings:{}};
  const action=name=>(s)=>painted.push([name,s]);
  const $=id=>{
    if(!nodes.has(id))nodes.set(id,{
      type:'range',addEventListener(key,fn){this[key]=fn},
      enter(value){
        this.value=String(value);this.valueAsNumber=Number(value);
        (this.input||this.change)({target:this})
      }
    });
    return nodes.get(id)
  };
  for(const id of ['templateArtist','thumbTitle','signText'])$(id).type='text';
  for(const id of ['fxInk','fxAccent','fxLine','signColor','discColor','tintColor'])$(id).type='color';
  for(const id of ['particleKind','signKind','lyricMotion','discStyle'])$(id).type='select-one';
  const env={
    $,project,requestAnimationFrame:fn=>frames.push(fn),document:{querySelectorAll:()=>[]},
    dirty(){},previewFrame:action('preview'),refreshVisualEditor:action('editor'),
    refreshGallery:action('gallery'),drawThumbnailPreview:()=>action('thumb')(project.settings),
    himeStyleState:action('presets'),refreshLyricPalette:action('palette'),updateSettings:action('all'),
    karaokeColor:()=>"#00bbbb"
  };
  Function(...Object.keys(env),[
    part('const visualRanges=', 'function cleanVisualSettings('),
    part('const pendingInspector=', '  $("templateColorsReset").onclick='),
    '}\nbindVisualEditor();',
    part('const particleRanges =','for (const [key, th] of Object.entries(themes))')
  ].join('\n'))(...Object.values(env));
  return {$,frames,painted,project,paint:()=>frames.splice(0).forEach(fn=>fn())}
}
test('Réglages · la dernière valeur est enregistrée immédiatement, même avant le dessin',()=>{
  const {$,project,frames,painted,paint}=studio();
  for(let i=1;i<=80;i++){
    $('fxSize').enter(i+40);
    $('signAlpha').enter(i);
    $('signText').enter('Marque '+i);
    $('particleSize').enter(i);
    $('glowPower').enter(i)
  }
  assert.equal(project.settings.fxSize,120);
  assert.equal(project.settings.signText,'Marque 80');
  assert.equal($('signOn').checked,true);
  assert.equal($('glowOn').checked,true);
  assert.equal($('glowValue').value,'80 %');
  assert.equal($('alphaValue').value,'80 %');
  assert.equal($('particleSizeValue').value,'80 %');
  assert.equal($('fxSizeValue').value,'120 %');
  assert.equal(frames.length,1);
  paint();
  assert.deepEqual(painted.filter(([name])=>name!=='preview'),[['presets',project.settings]]);
  $('particleKind').enter('dust');
  assert.equal(painted.at(-2)[0],'all','A structural change still refreshes linked controls')
});
test('Couleurs · un seul dessin de chaque aperçu par image et aucun état périmé après annulation',()=>{
  const {$,project,frames,paint,painted}=studio();
  project.settings.lyricMotion='negative';
  $('tintColor').value='#343434';
  for(let i=0;i<35;i++){
    $('fxInk').enter('#ff0000');$('fxAccent').enter('#00ff00');
    $('tintAmount').enter(i);$('backBlur').enter(i%24)
  }
  assert.equal(project.settings.fxLine,'#00bbbb');
  assert.equal(project.settings.fxNegativeAuto,false);
  assert.equal($('fxNegativeAuto').checked,false);
  assert.equal(project.settings.tintColor,'#343434');
  assert.equal($('tintEnabled').checked,true);
  assert.equal($('tintAmountValue').value,'34 %');
  assert.equal(frames.length,1);
  project.settings={tintAmount:0};
  paint();
  const work=painted.filter(([name])=>name!=='preview');
  assert.deepEqual(work.map(([name])=>name).sort(),['gallery','palette','presets']);
  assert.ok(work.every(([,s])=>s===project.settings));
  $('tintAmount').enter(0);
  assert.equal($('tintEnabled').checked,false);
  assert.equal(frames.length,1)
});
test('Miniature · la saisie ne redessine pas la vidéo et quitter le panneau annule le dessin restant',()=>{
  const {$,project,painted,paint}=studio();
  for(let i=0;i<25;i++){$('thumbX').enter(i);$('thumbTitle').enter('Piste '+i)}
  assert.equal(project.settings.thumbTitle,'Piste 24');
  assert.equal($('thumbXValue').value,'24 %');
  paint();
  assert.deepEqual(painted,[['thumb',project.settings]]);
  $('thumbX').enter(50);
  $('panel-thumbnail').hidden=true;
  paint();
  assert.equal(painted.length,1)
});
test('Animations · seules les vignettes visibles sont dessinées, y compris en pause',()=>{
  const nodes={},draws=[],watched=[],modes=['fade','type','stack','duet'];
  const el=()=>({
    dataset:{},children:[],append(...items){this.children.push(...items);this.firstChild=this.children[0]},
    setAttribute(id,v){this[id]=v},getAttribute(id){return this[id]},
    addEventListener(id,fn){this[id]=fn},scrollIntoView(){},focus(){},
    getBoundingClientRect(){return {top:this.top,bottom:this.bottom}}
  });
  const $=id=>nodes[id]??=el();
  let callback;
  class Observer{
    constructor(fn){callback=fn}
    observe(canvas){watched.push(canvas)}
    disconnect(){watched.length=0}
  }
  $('lyricMotion').options=modes.map(value=>({value}));
  Object.assign($('inspectorScroll'),{top:511,clientHeight:327,scrollTop:839});
  $('lyricNav').offsetHeight=44;
  $('lyricsLookPanel').top=620;
  Object.assign($('motionPicker'),{top:772,bottom:1126});
  const env={
    $,el,document:{createElement:el},window:{matchMedia:()=>({matches:true})},IntersectionObserver:Observer,
    selected:()=>null,motionSample:{},motionNames:{},cancelAnimationFrame(){},playing:false,
    drawMotionSample:(_,id)=>draws.push(id)
  };
  Function(...Object.keys(env),part('function bindMotionPicker()','function updateSettings()')+'\nbindMotionPicker()')(...Object.values(env));
  $('openMotions').onclick();
  assert.equal($('inspectorScroll').scrollTop,1048,'Sur écran court, les filtres prennent la première place');
  assert.equal(watched.length,modes.length);
  assert.deepEqual(draws,[]);
  callback([{target:watched[1],isIntersecting:true}]);
  $('motionPicker').repaint();
  assert.deepEqual(draws,['type','type']);
  callback([{target:watched[1],isIntersecting:false},{target:watched[2],isIntersecting:true}]);
  $('motionPicker').repaint();
  assert.deepEqual(draws,['type','type','stack','stack']);
  $('motionClose').onclick();
  $('motionPicker').repaint();
  assert.equal(draws.length,4)
});
test('Titre · renommer le deuxième morceau conserve sa ligne et sa sélection dans les deux médiathèques',()=>{
  const tr={id:'b',title:'Avant'},project={tracks:[{id:'a',title:'Premier'},tr]};
  const label={},number={setAttribute(k,v){this[k]=v}};
  const main={querySelector:()=>label,setAttribute(k,v){this[k]=v}};
  const row={querySelector:selector=>selector==='.media-main'?main:number};
  const mediaRowState=new WeakMap(),nodes={},$=id=>nodes[id]??={};
  $('tracks').children=[{},row];
  mediaRowState.set($('tracks'),[{}, {item:tr,row,title:'Avant'}]);
  for(const id of ['videoTarget','imageTarget'])$(id).options=[{value:'a'},{value:'b'}];
  const button={dataset:{id:'b'}};
  $('sequence').children=[{},button];
  const lineup={speed:1.25,parts:[{},{track:tr,index:1,start:75}]};
  const noop=()=>{};
  const env={$,project,lineup,mediaRowState,selected:()=>tr,timeLabel:t=>String(t),
    himeSelectionNote:noop,previewFrame:noop,dirty:noop,drawMediaList:assert.fail,drawSequence:assert.fail};
  Function(...Object.keys(env),part('$("trackTitle").oninput =','$("trackArtist").oninput ='))(...Object.values(env));
  for(const value of ['Une étoile','Un été']){
    $('trackTitle').oninput({target:{value}});
    assert.equal(tr.title,value);
    assert.equal(label.textContent,value);
    assert.equal(main['aria-label'],'Sélectionner '+value);
    assert.equal(number['aria-label'],'Changer la position de '+value);
    assert.equal(mediaRowState.get($('tracks'))[1].title,value);
    assert.equal(button.textContent,'02  '+value);
    assert.equal(button.title,value+' · 60');
    assert.equal($('videoTarget').options[1].textContent,value);
    assert.equal($('imageTarget').options[1].textContent,'2. '+value);
    assert.equal($('imageTarget').options[0].textContent,undefined)
  }
});
