'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict'),test=require('node:test');
const {createCanvas,GlobalFonts}=require('@napi-rs/canvas');
const root=path.join(__dirname,'..'),read=name=>fs.readFileSync(path.join(root,name),'utf8');
const src=read('studio.js'),html=read('index.html');
function part(first,next){
  const a=src.indexOf(first),b=src.indexOf(next,a+1);
  assert.ok(a>=0 && b>a,first);return src.slice(a,b)
}
test('Six onglets, miniature sous Projet et animations intégrées au panneau Paroles',()=>{
  assert.deepEqual([...html.matchAll(/data-panel="(\w+)"/g)].map(m=>m[1]),['style','lyrics','clips','framing','looks','signature']);
  assert.ok(html.indexOf('id="projectMenu"')<html.indexOf('id="editThumbnail"') && html.indexOf('id="editThumbnail"')<html.indexOf('id="projectMenu"')+500);
  assert.match(html,/<div hidden id="motionPicker" role="region"/);
  assert.doesNotMatch(part('function bindMotionPicker()','function updateSettings()'),/showModal|\.close\(/);
  const tabs=[...html.matchAll(/data-family="(\w+)"/g)].map(m=>m[1]);
  assert.deepEqual(tabs,['all','new','clean','beat','light'])
});
test('Les polices locales sont réellement distinctes et disponibles hors connexion',()=>{
  const portable=read('Hime-Lyrics-Studio.html'),css=read('studio.css');
  assert.ok(portable.includes('const HimeEnhance=') && portable.indexOf('const HimeEnhance=')<portable.indexOf('function coverDraw('));
  assert.doesNotMatch(portable,/src="\.\/(enhancement|studio)\.js|url\("\.\/type\//);
  const font=Function(part('const studioFaces=','function wrapped(')+part('function signatureFont(','function signaturePose(')+'return signatureFont')();
  const set=new Set(),c=createCanvas(540,74),g=c.getContext('2d');
  for(const [key,file] of Object.entries({caveat:'caveat',manrope:'manrope',bebas:'bebas-neue',bodoni:'bodoni-moda',barlow:'barlow-condensed'})){
    const bytes=fs.readFileSync(path.join(root,'type',file+'.ttf'));
    assert.ok(css.includes('./type/'+file+'.ttf'));
    assert.ok(portable.includes('data:font/ttf;base64,'+bytes.toString('base64')));
    assert.ok(GlobalFonts.register(bytes,font(key,36).split('"')[1]));
    g.clearRect(0,0,540,74);g.font=font(key,36);g.fillText('À côté de la scène',6,52);
    set.add(c.toBuffer('image/png').toString('base64'))
  }
  assert.equal(set.size,5)
});
test('Comparer ne change ni le cadrage ni le rendu exporté, le flou volontaire est conservé',()=>{
  const run=Function(`
    let compareSource=false,mediaPass=null,paintTint=null,exporting=false,motionExact=false;
    const project={selected:1},defaultArt={},defaultFrame={x:0,y:0},tintFrom=()=>null;
    const dimensions=()=>[2160,3840],calls=[],draws=[],report={textContent:''};
    const $=id=>id==='enhanceReport'?report:{hidden:false,value:'back'};
    const original={width:400,height:200},corrected={width:1280,height:640};
    const HimeEnhance={enhance(...args){calls.push(args.slice(2));return corrected},describe(img){return img.width+' px'}};
    const canDraw=()=>true,imagePlacement=(iw,ih)=>({width:iw,height:ih,travelX:0,travelY:0});
    const ctx={save(){},restore(){},clip(){},beginPath(){},rect(){},drawImage(img,...args){draws.push([img.width,...args])}};
    ${part('function coverDraw(','function sleeveRect(')}
    ${part('function softenTemplateColors(','function drawSceneBody(')}
    function drawSceneBody(ctx,canvas,track,t,s){coverDraw(ctx,original,0,0,400,200,defaultFrame,.5,.5,1,original)}
    return (compare,out,exact,blur,photos=false)=>{
      calls.length=draws.length=0;compareSource=compare;exporting=out;motionExact=exact;
      drawScene(ctx,{width:360,height:640},{id:1,photoEdit:{enabled:photos}},0,{enhanceMode:"detail",enhanceAmount:70,backBlur:blur});
      return {args:calls[0],draw:draws[0],message:report.textContent,mediaPass}
    }
  `)();
  const after=run(false,false,false,0),before=run(true,false,false,0),exact=run(true,true,true,0),record=run(true,true,false,0);
  assert.deepEqual(after.args,[3840,true,640,true,0]);assert.equal(before.args,undefined);
  assert.deepEqual(exact.args,[640,false,640,false,0]);assert.deepEqual(record.args,[640,false,640,true,0]);
  assert.deepEqual(after.draw.slice(1),before.draw.slice(1));assert.equal(after.draw[0],1280);assert.equal(before.draw[0],400);
  const photo=run(false,false,false,12,true);
  assert.deepEqual(photo.args,after.args);assert.doesNotMatch(photo.message,/Flou conservé/);
  const blur=run(false,false,false,12);
  assert.equal(blur.args,undefined);assert.equal(blur.mediaPass,null);assert.match(blur.message,/Fond · 400 px · Flou conservé/)
});
