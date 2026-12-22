// Original instrumental and geometric backgrounds for the reusable, isolated test project.
// Run from the repository root with Node 22+, @napi-rs/canvas and FFmpeg.
'use strict';
const fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process'),{createCanvas}=require('@napi-rs/canvas');
const pack=[],assets=[],root=path.join(__dirname,'..');
function add(id,name,type,bytes){assets.push({id,name,type,size:bytes.length});pack.push(bytes)}
function encode(bytes,input,output){
  return execFileSync('ffmpeg',['-hide_banner','-loglevel','error',...input,'-i','pipe:0',...output,'pipe:1'],{input:bytes,maxBuffer:64000000})
}
function music(i){
  const sr=44100,b=Buffer.alloc(12*sr*2),chords=[0,5,3,7,5,3],tunes=[[0,7,12,15,7,12,3,10],[3,15,12,7,10,7,3,0],[12,10,7,5,3,7,5,0]];
  const tau=Math.PI*2;
  for(let n=0;n<sr*12;n++){
    const t=n/sr,bar=t%2,beat=t%.5,step=t%.25,bass=55*2**((chords[Math.floor(t/2)]+[0,3,-2][i])/12);
    const f=bass*4*2**(tunes[i][Math.floor(bar*4)]/12);
    const pluck=(Math.sin(tau*f*step)+.22*Math.sin(tau*2.002*f*step))*Math.exp(-step*17)*(1-Math.exp(-step*660));
    const pad=(Math.sin(tau*bass*2*bar)+Math.sin(tau*bass*3*bar)+.4*Math.sin(tau*bass*4.77*bar))*Math.sin(Math.PI*bar*.5);
    const kick=Math.sin(tau*(49*beat+2.6*(1-Math.exp(-50*beat))))*Math.exp(-14*beat)*(bar<.5?.6:.36);
    const hat=Math.sin(8901*n*n%23)*Math.exp(-step*70)*(beat>.249?.10:.03);
    const a=kick+hat+.094*pad+.19*pluck+.14*Math.sin(tau*bass*beat)*Math.sin(beat*tau);
    b.writeInt16LE(Math.round(27000*Math.tanh(a)*Math.min(1,(12-t)*3)),n*2)
  }
  return encode(b,['-f','s16le','-ar','44100','-ac','1'],['-c:a','libmp3lame','-b:a','112k','-f','mp3'])
}
function visual(i){
  const w=360,h=640,cv=createCanvas(w,h),c=cv.getContext('2d'),frames=[];
  const [night,light,ink]=[['#261640','#f97567','#ffd999'],['#072840','#16b4ac','#b9fff6'],['#181634','#7661d7','#f7a4fd'],['#4a1f2c','#ee9352','#ffe6ab']][i];
  const tau=Math.PI*2;
  for(let k=0;k<60;k++){
    const t=tau*k/60,g=c.createLinearGradient(0,0,0,h);
    g.addColorStop(0,night);g.addColorStop(.52,light);g.addColorStop(1,night);c.fillStyle=g;c.fillRect(0,0,w,h);
    for(let n=0;n<52;n++){
      c.globalAlpha=.32+.3*Math.sin(t+n);c.fillStyle=ink;
      c.beginPath();c.arc((n*71.2)%w,18+(n*137.9)%280,.7+n%3*.25,0,tau);c.fill()
    }
    c.globalAlpha=1;
    const cx=w/2+Math.cos(t+i)*12,cy=255+12*Math.sin(t);
    const glow=c.createRadialGradient(cx,cy,30,cx,cy,180);
    glow.addColorStop(0,ink+'cd');glow.addColorStop(1,ink+'00');c.fillStyle=glow;c.fillRect(0,0,w,h);
    c.fillStyle=ink;c.beginPath();c.arc(cx,cy,50+i*3,0,tau);c.fill();
    c.strokeStyle=ink;
    for(let ring=0;ring<5;ring++){
      c.globalAlpha=.48-ring*.06;c.beginPath();
      c.ellipse(cx,cy,85+ring*19,72-ring*8,i*.7+.25*Math.sin(t+ring*.18),0,tau);c.stroke()
    }
    for(let row=0;row<8;row++){
      c.beginPath();c.moveTo(0,h);
      for(let x=0;x<=w;x+=3){
        const y=303+row*34+Math.sin(.013*x+t+row*.89+i)*29+Math.sin(.033*x+row*1.7+t+i*3)*12;
        c.lineTo(x,y)
      }
      c.lineTo(w,h);c.closePath();c.fillStyle=night;c.globalAlpha=.26+row*.085;c.fill();c.globalAlpha=.55;c.stroke()
    }
    c.globalAlpha=1;frames.push(Buffer.from(cv.data()))
  }
  return encode(Buffer.concat(frames),['-f','rawvideo','-pix_fmt','rgba','-s','360x640','-r','24'],['-an','-vcodec','libx264','-threads','2','-crf','22','-g','12','-pix_fmt','yuv420p','-bf','0','-movflags','frag_keyframe+empty_moov+default_base_moof','-f','mp4'])
}
const videos=['Aurore','Lagune','Nuit','Ambre'].map((name,i)=>({name:name+'.mp4',data:visual(i)}));
const tracks=['À l’aube','Pleine mer','Retour à quai'].map((title,i)=>{
  const id='instrumental-'+i,fileName=title+'.mp3';
  add(id,fileName,'audio/mpeg',music(i));
  const clips=[[0,1,2,3],[1,2,0],[3,2,0]][i].map(j=>{
    const v=videos[j],id='plan-'+i+'-'+j;
    add(id,v.name,'video/mp4',v.data);
    return {id,name:v.name,duration:2.5,kind:'video',start:0,end:2.5}
  });
  const lines=[['La ville dort encore','Un trait de lumière','Et la mer se lève'],['On laisse le port derrière nous','Le vent tourne','Tout devient bleu'],['Les quais s’allument','Le jour glisse sur l’eau','Jusqu’à demain']][i];
  return {id,fileId:id,fileName,title,artist:'Hime Studio',duration:12,lyrics:lines.join('\n'),cues:lines.map((text,j)=>({t:j*3.25+.35,e:3.25*(j+1),text})),cueKind:'timed',cueMode:'manual',clips,clipsOn:true,clipMode:'4',cutBpm:120}
});
const project={v:2,title:'Les heures bleues',tracks,selected:tracks[0].id,images:[],settings:{
  layout:'caption-film',format:'tall',resolution:1080,fps:30,transition:'fade',fade:2,
  font:'sans',karaokeOn:false,lyricMotion:'fade',discOn:false,backVeil:14,showTemplateProgress:false,
  templateInk:'#fffaf7',pulseMode:'strong',pulseAmount:4
}};
const bytes=Buffer.from(JSON.stringify({version:2,project,assets})),head=Buffer.alloc(12);
head.write('HIMEPK02');head.writeUInt32LE(bytes.length,8);
const file=Buffer.concat([head,bytes,...pack]);
fs.mkdirSync(path.join(root,'exemples'),{recursive:true});
fs.writeFileSync(path.join(root,'exemples','Les-heures-bleues.hime'),file);
console.log('32 s · 3 pistes · 4 clips ·',file.length,'octets');
