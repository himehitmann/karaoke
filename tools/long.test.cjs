'use strict';
// HIME_LONG=1 node --test tools/long.test.cjs
// Ce banc charge le multiplexeur, le mixeur et la chronologie de studio.js.
// Des mires remplacent le dessin Canvas. FFmpeg remplace les encodeurs WebCodecs.
// Les fichiers de contrôle sont temporaires. Prérequis : Node 20+, FFmpeg avec libx264 et ffprobe.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {spawn,execFileSync}=require('node:child_process');
const {once}=require('node:events');
const fps=30,rate=48000,w=160,h=90,seconds=600;
const us=(ticks,scale)=>Math.round(ticks*1e6/scale);
function loadStudio(){
  const source=fs.readFileSync(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'),'utf8');
  function section(a,b){
    const from=source.indexOf(a),to=source.indexOf(b,from+a.length);
    assert.ok(from>=0&&to>from,a+' ou '+b+' introuvable');
    return source.slice(from,to);
  }
  const code=[
    section('const clamp =','const uid ='),
    section('function makeTimeline(','function cueIndex('),
    section('function playbackFileId(','function assetURL('),
    section('function mixer(seq)','async function waitForEncoder('),
    section('/* Fragmented ISO BMFF writer','let exportPlan =')
  ].join('\n');
  // Un espace isolé pour le script de multiplexage. Le décodage local renvoie le signal témoin.
  return Function('globalThis','files','decodeBlob',code+
    '\nreturn {makeTimeline,atTime,mixer,Muxer:globalThis.HimeMP4.Muxer};')({},new Map([[0,203],[1,204],[2,203]]),async duration=>{
    const pcm=new Float32Array(duration*rate);
    for(let second=0;second<duration;second++)for(let j=0;j<rate*.06;j++)
      pcm[second*rate+rate/5+j]=.55*Math.cos(2*Math.PI*880*j/rate)*Math.min(1,j/30,(rate*.06-j)/30);
    return {length:pcm.length,numberOfChannels:1,getChannelData:()=>pcm};
  });
}
function inspect(file,detail){
  return JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries',detail,'-of','json',file],{maxBuffer:24e6}));
}
async function encode(file,args,feed){
  const child=spawn('ffmpeg',['-v','error','-xerror',...args,file],{stdio:['pipe','ignore','pipe']});
  let error='';child.stderr.on('data',d=>error+=d);
  const closed=once(child,'close');child.stdin.on('error',()=>{});
  try{
    await feed(async buf=>{if(!child.stdin.write(buf))await once(child.stdin,'drain')});
    child.stdin.end();assert.equal((await closed)[0],0,error);
  }finally{if(child.exitCode===null)child.kill()}
}
function chunks(file,kind){
  const {packets,streams}=inspect(file,'stream=time_base:packet=pts,duration,flags,size,pos');
  const bytes=fs.readFileSync(file),[num,scale]=streams[0].time_base.split('/').map(Number);
  assert.equal(num,1);
  let metadata;
  if(kind==='video'){
    const index=bytes.lastIndexOf(Buffer.from('avcC'));
    assert.ok(index>=4);const length=bytes.readUInt32BE(index-4);
    metadata={decoderConfig:{description:bytes.subarray(index+4,index-4+length)}};
  }
  return packets.map(({pts,duration,flags,size,pos},i)=>({
    kind,metadata:i===0?metadata:undefined,
    chunk:{timestamp:us(pts,scale),duration:us(duration,scale),type:flags.includes('K')?'key':'delta',
      byteLength:+size,copyTo(dst){dst.set(bytes.subarray(+pos,+pos+ +size))}}
  }));
}
function decode(file,args,maxBuffer){
  return execFileSync('ffmpeg',['-v','error','-xerror','-i',file,...args,'pipe:1'],{maxBuffer});
}
test('Export long · 10 min à 30 i/s · mixage, multiplexage MP4 et synchronisation au décodage',
 {skip:process.env.HIME_LONG!=='1'?'Activer avec HIME_LONG=1':false,timeout:180000},async t=>{
  const dir=fs.mkdtempSync(path.resolve('.hime-long-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const voice=path.join(dir,'son.m4a'),movie=path.join(dir,'mire.mp4'),output=path.join(dir,'studio.mp4');
  const {makeTimeline,atTime,mixer,Muxer}=loadStudio();
  const tracks=[203,204,203].map((duration,fileId)=>({duration,fileId}));
  const seq=makeTimeline(tracks,{transition:'fade',fade:5});
  assert.equal(seq.duration,seconds);assert.deepEqual(seq.parts.map(p=>p.start),[0,198,397]);
  const mix=mixer(seq);
  // Un éclair de deux images et un son de 60 ms sont prévus à 200 ms de chaque seconde.
  await encode(movie,['-f','rawvideo','-pix_fmt','gray','-s',w+'x'+h,'-r',String(fps),'-i','pipe:0',
      '-c:v','libx264','-preset','ultrafast','-threads','2','-pix_fmt','yuv420p','-bf','0','-g','30','-sc_threshold','0'],async write=>{
    const batch=Buffer.alloc(w*h*fps);
    for(let second=0;second<seconds;second++){
      for(let j=0;j<fps;j++){
        const {now,prev,blend}=atTime(second+j/fps,seq);
        const level=30+40*(now.index-(prev?1-blend:0));
        batch.fill(j===6||j===7 ?230:Math.round(level),w*h*j,w*h*(j+1));
      }
      await write(Buffer.from(batch));
    }
  });
  await encode(voice,['-f','f32le','-ar',String(rate),'-ac','1','-i','pipe:0',
      '-c:a','aac','-b:a','96k','-ac','2'],async write=>{
    for(let s=0;s<seconds;s++){
      const stereo=await mix(s*rate,rate);
      await write(Buffer.from(stereo.buffer,stereo.byteOffset,rate*4));
    }
  });
  const all=[...chunks(movie,'video'),...chunks(voice,'audio')].sort((a,b)=>a.chunk.timestamp-b.chunk.timestamp);
  const fd=fs.openSync(output,'w');
  try{
    const mux=new Muxer({width:w,height:h,fps,duration:seconds,sampleRate:rate,channels:2,
      audioCodec:'aac',videoCodec:'avc',write:bytes=>fs.writeFileSync(fd,bytes)});
    let count=0;
    for(const {kind,chunk,metadata} of all){
      if(kind==='video')mux.addVideo(chunk,metadata);else mux.addAudio(chunk,metadata);
      if(++count%80===0)await mux.drain();
    }
    await mux.finalize();
  }finally{fs.closeSync(fd)}
  const {streams,packets}=inspect(output,'stream=duration,codec_type,codec_name,start_time,width,height,avg_frame_rate,index,channels,sample_rate:packet=stream_index,pts_time,duration_time');
  const video=streams.find(x=>x.codec_type==='video'),audio=streams.find(x=>x.codec_type==='audio');
  t.diagnostic(JSON.stringify({video,audio,bytes:fs.statSync(output).size}));
  assert.deepEqual([video.codec_name,video.width,video.height,video.avg_frame_rate],['h264',w,h,'30/1']);
  assert.deepEqual([audio.codec_name,audio.channels,+audio.sample_rate],['aac',2,rate]);
  for(const s of streams)assert.ok(Math.abs(+s.duration-seconds)<1/fps);
  const frames=packets.filter(p=>p.stream_index===video.index);
  assert.equal(frames.length,seconds*fps);
  let maxPts=0;
  for(let i=0;i<frames.length;i++)maxPts=Math.max(maxPts,Math.abs(+frames[i].pts_time-i/fps));
  assert.ok(maxPts<=.000001,'Horloge vidéo irrégulière');
  const pixels=decode(output,['-an','-vf','scale=2:2','-vsync','0','-pix_fmt','gray','-f','rawvideo'],1e6);
  assert.equal(pixels.length,seconds*fps*4);
  const sampleRate=12000;
  const pcm=decode(output,['-vn','-ar',String(sampleRate),'-ac','1','-f','s16le'],16e6);
  assert.ok(Math.abs(pcm.length/2/sampleRate-seconds)<1/fps);
  const points=[0,197,198,200,202,203,300,396,397,399,401,402,599],report=[],delay=[];
  for(let s=0;s<seconds;s++){
    const level=pixels[4*fps*s],expected=30+40*Math.min(1,Math.max(0,(s-198)/5))+40*Math.min(1,Math.max(0,(s-397)/5));
    assert.ok(Math.abs(level-expected)<6,'Mire incorrecte à '+s+' s, valeur '+level);
    const flashes=[];
    for(let j=0;j<fps;j++)if(pixels[(s*fps+j)*4]>190)flashes.push(j);
    assert.deepEqual(flashes,[6,7]);
    let first=-1;
    for(let j=0;j<sampleRate;j++)if(Math.abs(pcm.readInt16LE(2*(s*sampleRate+j)))>3500){first=j;break}
    assert.ok(first>=0,'Pas de son à '+s+' s');
    const diffMs=1e3*(first/sampleRate-flashes[0]/fps);delay.push(diffMs);
    if(points.includes(s))report.push({s,level,diffMs:+diffMs.toFixed(3)});
  }
  const driftMs=Math.max(...delay)-Math.min(...delay),maxMs=Math.max(...delay.map(Math.abs));
  t.diagnostic(JSON.stringify({frames:frames.length,decodedSeconds:pcm.length/2/sampleRate,markers:delay.length,
    maxPtsUs:+(maxPts*1e6).toFixed(3),maxMs:+maxMs.toFixed(3),driftMs:+driftMs.toFixed(3),report}));
  assert.ok(maxMs<1000/fps&&driftMs<1000/fps,'Décalage supérieur à une image');
});
