/* Two independent public ISO-BMFF tracks -> a seekable, fast-start MP4.
 * Read only the indexes. Media stays in Blob slices, including for large files.
 * No codec, WebCodecs, worker, remote service or playback clock is involved.
 */
(() => {
  "use strict";
  const LIMIT=1024**3, MAX_SAMPLES=1500000, MOVIE_SCALE=10000;
  const fail=()=>{throw Error("Ces pistes MP4 ne peuvent pas être assemblées sans réencodage.")};
  function check(ok){if(!ok)fail()}
  function cancelled(signal){if(signal?.aborted)throw new DOMException("Transfert annulé.","AbortError")}
  const view=a=>new DataView(a.buffer,a.byteOffset,a.byteLength);
  const u32=(a,i)=>view(a).getUint32(i);
  const number=(a,i,wide)=>wide?u32(a,i)*4294967296+u32(a,i+4):u32(a,i);
  function put(a,i,v,wide=false){
    check(v>=0&&Number.isSafeInteger(v)&&(wide||v<4294967296));
    if(wide)view(a).setBigUint64(i,BigInt(v));
    else view(a).setUint32(i,v)
  }
  const type=(a,i)=>String.fromCharCode(...a.subarray(i,i+4));
  const text=s=>Uint8Array.from(s,c=>c.charCodeAt(0));
  function words(values){
    const out=new Uint8Array(values.length*4),d=view(out);
    for(let i=0;i<values.length;i++)d.setUint32(i*4,values[i]);
    return out
  }
  function box(name,...parts){
    const n=parts.reduce((sum,p)=>sum+p.length,8);
    const out=new Uint8Array(n);put(out,0,n);out.set(text(name),4);
    let at=8;
    for(const p of parts){out.set(p,at);at+=p.length}
    return out
  }
  // Body-only subarrays. Bound box counts, sizes and sample counts before
  // allocating arrays from untrusted network metadata.
  function children(a){
    const out=Object.create(null);
    for(let i=0,count=0;i<a.length;){
      const size=u32(a,i),name=type(a,i+4);
      check(++count<=8192&&size>=8&&i+size<=a.length);
      (out[name]??=[]).push(a.subarray(i+8,i+size));i+=size
    }
    return out
  }
  function one(group,name){check(group[name]?.length===1);return group[name][0]}
  async function index(file,signal,readFragments=true){
    const data=[],frags=[];
    let movie,total=0,cached,base;
    for(let at=0,count=0;at<file.size;){
      cancelled(signal);check(++count<=50000&&at+8<=file.size);
      if(!cached||at+16>base+cached.length){
        base=at;cached=new Uint8Array(await file.slice(at,at+4096).arrayBuffer())
      }
      const first=u32(cached,at-base),name=type(cached,at-base+4);
      const start=at+(first===1?16:8);
      const end=first===0?file.size:at+(first===1?number(cached,at-base+8,true):first);
      check(start<=end&&end<=file.size);
      if(name==="mdat")data.push({start,end});
      if(name==="moov"||readFragments&&name==="moof"){
        total+=end-start;check(total<=32*1024**2&&frags.length<=12000);
        const b=end<=base+cached.length?cached.subarray(start-base,end-base):new Uint8Array(await file.slice(start,end).arrayBuffer());
        const item=children(b);
        if(name==="moov"){check(!movie);movie=item}
        else frags.push({at,traf:children(one(item,"traf"))})
      }
      at=end
    }
    cancelled(signal);check(movie&&data.length);
    return {movie,data,frags}
  }
  // Rebuild chunk positions with the actual byte lengths. The payload is
  // never accepted from outside mdat. Look for ~1s interleaves in both tracks.
  function writer(file,data,scale){
    const chunks=[],sc=[];
    let chunk,elapsed=0,region=0;
    function add(at,n,duration){
      check(n>0&&duration>0&&at>=0);
      if(!chunk||chunk.end!==at||elapsed-chunk.time>=scale){
        while(data[region]?.end<=at)region++;
        check(data[region]&&data[region].start<=at&&chunks.length<65536);
        chunk={start:at,end:at,count:0,time:elapsed,file,scale};chunks.push(chunk)
      }
      chunk.end+=n;check(chunk.end<=data[region].end);chunk.count++;elapsed+=duration
    }
    function finish(){
      check(chunks.length>0&&elapsed/scale<86400);
      for(let i=0;i<chunks.length;i++){
        if(chunks[i-1]?.count!==chunks[i].count)sc.push(i+1,chunks[i].count,1)
      }
      const offsets=box("stco",words([0,chunks.length]),new Uint8Array(chunks.length*4));
      chunks.forEach((c,i)=>c.point=pos=>put(offsets,16+i*4,pos));
      return {duration:elapsed,chunks,offsets,mapping:box("stsc",words([0,sc.length/3]),words(sc))}
    }
    return {add,finish}
  }
  function standard(st,add){
    const sz=one(st,"stsz"),stts=one(st,"stts"),sc=one(st,"stsc");
    const count=u32(sz,8),fixed=u32(sz,4);
    const wide=!!st.co64,offsets=one(st,wide?"co64":"stco");
    const groups=u32(sc,4),chunks=u32(offsets,4);
    check(count>0&&count<=MAX_SAMPLES&&chunks<=count&&groups<=chunks&&groups>0&&u32(sc,8)===1);
    let i=0,group=0,left=0,next=8,duration;
    for(let j=1;j<=chunks;j++){
      if(group+1<groups&&u32(sc,8+12*(group+1))===j)group++;
      const amount=u32(sc,12+12*group);
      check(amount>0&&amount<=count-i&&u32(sc,16+12*group)===1);
      let at=number(offsets,8+(j-1)*(wide?8:4),wide);
      for(let k=0;k<amount;k++){
        if(!left){
          left=u32(stts,next);duration=u32(stts,next+4);next+=8;check(left>0)
        }
        const n=fixed||u32(sz,12+i*4);
        add(at,n,duration);at+=n;i++;left--
      }
    }
    check(!left&&i===count&&group+1===groups&&next===stts.length&&next===8+u32(stts,4)*8);
    const tables=["stts","ctts","stss","stsz","sdtp","sgpd","sbgp"].flatMap(name=>(st[name]||[]).map(body=>box(name,body)));
    return {tables,delay:0}
  }
  function runs(name,values,version=0){
    const packed=[];
    for(let i=0,j;i<values.length;i=j){
      for(j=i+1;j<values.length&&values[j]===values[i];j++);
      packed.push(j-i,values[i])
    }
    return box(name,words([version<<24,packed.length/2]),words(packed))
  }
  function fragmented(frags,trex,id,video,add){
    check(u32(trex,4)===id&&u32(trex,8)===1);
    let samples=0;
    for(const {traf} of frags){
      check(traf.trun?.length&&!traf.senc&&!traf.saiz&&!traf.saio);
      for(const run of traf.trun)samples+=u32(run,4)
    }
    check(samples>0&&samples<=MAX_SAMPLES);
    const sizes=new Uint32Array(samples),durations=new Uint32Array(samples);
    const composition=new Int32Array(samples),sync=[];
    let i=0,delay=0,time=0,presentationEnd=0;
    for(const {at,traf} of frags){
      const head=one(traf,"tfhd"),flags=u32(head,0);
      check(u32(head,4)===id);
      let pos=8,base=at;
      if(flags&1){base=number(head,pos,true);pos+=8}
      if(flags&2){check(u32(head,pos)===1);pos+=4}
      const def=(bit,where)=>flags&bit?u32(head,(pos+=4)-4):u32(trex,where);
      const duration=def(8,12),size=def(16,16),sampleFlags=def(32,20);
      if(traf.tfdt){
        const tfdt=one(traf,"tfdt"),start=number(tfdt,4,tfdt[0]===1);
        if(i===0)delay=start;
        check(start===delay+time)
      }
      let offset=base;
      for(const run of traf.trun){
        const bits=u32(run,0),length=u32(run,4);
        let cursor=8;
        const read=()=>u32(run,(cursor+=4)-4);
        if(bits&1)offset=base+(read()|0);
        const first=bits&4?read():sampleFlags;
        for(let j=0;j<length;j++,i++){
          durations[i]=bits&256?read():duration;
          sizes[i]=bits&512?read():size;
          const flags=bits&1024?read():j===0?first:sampleFlags;
          if(bits&2048)composition[i]=read();
          if(video&&!(flags&65536))sync.push(i+1);
          add(offset,sizes[i],durations[i]);offset+=sizes[i];time+=durations[i];
          presentationEnd=Math.max(presentationEnd,time+composition[i])
        }
        check(cursor===run.length)
      }
    }
    const tables=[runs("stts",durations),box("stsz",words([0,0,i]),words(sizes))];
    if(video){check(sync.length);if(sync.length<i)tables.push(box("stss",words([0,sync.length]),words(sync)))}
    if(composition.some(v=>v))tables.push(runs("ctts",composition,composition.some(v=>v<0)?1:0));
    return {tables,delay,presentationEnd}
  }
  // Keep the source edit list, especially AAC encoder delay and B-frame
  // composition offsets. Only durations in movie units need rescaling.
  function edits(trak,scale,movieScale,duration,delay,presentationEnd=duration){
    const ms=n=>Math.round(n*MOVIE_SCALE/scale);
    if(!trak.edts){
      const length=ms(duration)+ms(delay);
      const list=delay?box("edts",box("elst",words([0,2,ms(delay),-1,65536,ms(duration),0,65536]))):new Uint8Array();
      return {length,list}
    }
    check(!delay);
    const elst=one(children(one(trak,"edts")),"elst").slice(),wide=elst[0]===1;
    const count=u32(elst,4),step=wide?20:12;
    check(count>0&&count<1024&&elst.length===8+step*count);
    let length=0;
    for(let i=8;i<elst.length;i+=step){
      const old=number(elst,i,wide);
      let len=Math.round(old*MOVIE_SCALE/movieScale);
      if(!old){
        const skip=number(elst,i+(wide?8:4),wide);
        check(skip<presentationEnd);
        len=ms(presentationEnd-skip)
      }
      put(elst,i,len,wide);length+=len
    }
    return {length,list:box("edts",box("elst",elst))}
  }
  function timing(h){check(h[0]<=1);return h[0]===1?20:12}
  async function track(file,video,signal){
    const {movie,data,frags}=await index(file,signal);
    const mv=one(movie,"mvhd"),movieScale=u32(mv,timing(mv));
    const tr=children(one(movie,"trak")),tk=one(tr,"tkhd"),id=u32(tk,timing(tk));
    const md=children(one(tr,"mdia")),hd=one(md,"mdhd"),scale=u32(hd,timing(hd)),handler=one(md,"hdlr");
    const mi=children(one(md,"minf")),st=children(one(mi,"stbl")),sd=one(st,"stsd");
    check(movieScale&&scale&&type(handler,8)===(video?"vide":"soun")&&u32(sd,4)===1);
    check((video?["avc1","avc3","hvc1","hev1","av01","vp09"]:["mp4a"]).includes(type(sd,12)));
    check(!st.senc&&!st.saio&&!st.saiz&&sd[22]===0&&sd[23]===1);
    const {add,finish}=writer(file,data,scale);
    if(frags.length)check(!u32(one(st,"stsz"),8));
    const {tables,delay,presentationEnd}=frags.length?fragmented(frags,one(children(one(movie,"mvex")),"trex"),id,video,add):standard(st,add);
    const {duration,chunks,offsets,mapping}=finish();
    const {length,list}=edits(tr,scale,movieScale,duration,delay,presentationEnd);
    put(tk,timing(tk),video?1:2);put(tk,timing(tk)+8,length,tk[0]===1);
    put(hd,timing(hd)+4,duration,hd[0]===1);
    const media=video?"vmhd":"smhd";
    const refs=box("dinf",box("dref",words([0,1]),box("url ",words([1]))));
    const build=()=>{
      const table=box("stbl",box("stsd",sd),...tables,mapping,offsets);
      const info=box("minf",box(media,one(mi,media)),refs,table);
      return box("trak",box("tkhd",tk),list,box("mdia",box("mdhd",hd),box("hdlr",handler),info))
    };
    return {mv,length,chunks,build}
  }
  // Check single downloads even when there is no Content-Length. A valid
  // ftyp alone also occurs in truncated responses, images and audio files.
  // A muxed fragment may contain several traf boxes, so only inspect moov.
  window.himeValidateMP4=async(file,signal)=>{
    try{
      const {movie,data}=await index(file,signal,false);
      const video=movie.trak?.find(body=>{
        const track=children(body),media=children(one(track,"mdia"));
        return type(one(media,"hdlr"),8)==="vide"
      });
      check(video&&data.some(d=>d.end>d.start));
      const tk=children(video).tkhd?.[0];
      if(tk?.length>=84){
        const width=u32(tk,tk.length-8)>>>16,height=u32(tk,tk.length-4)>>>16;
        if(width&&height)return width+"x"+height
      }
    }catch{
      cancelled(signal);
      throw Error("Fichier MP4 incomplet ou sans piste vidéo. Aucun fichier enregistré.")
    }
  };
  window.himeJoinVideo=async(videoFile,audioFile,signal,notify=()=>{})=>{
    cancelled(signal);
    if(videoFile.size+audioFile.size>LIMIT)throw Error("Les deux pistes dépassent 1 Gio.");
    notify("Assemblage de la vidéo et du son sur cet appareil, sans réencodage…");
    try{
      const video=await track(videoFile,true,signal),audio=await track(audioFile,false,signal);
      cancelled(signal);
      const mv=video.mv;
      put(mv,timing(mv),MOVIE_SCALE);put(mv,timing(mv)+4,Math.max(video.length,audio.length),mv[0]===1);
      put(mv,mv.length-4,3);
      const ftyp=box("ftyp",text("isom"),words([512]),text("isomiso6mp41"));
      const moov=()=>box("moov",box("mvhd",mv),video.build(),audio.build());
      const chunks=[...video.chunks,...audio.chunks].sort((a,b)=>a.time/a.scale-b.time/b.scale);
      const header=ftyp.length+moov().length;
      let pos=header+8;
      const parts=[];
      for(const c of chunks){
        c.point(pos);pos+=c.end-c.start;check(pos<=LIMIT);
        parts.push(c.file.slice(c.start,c.end))
      }
      cancelled(signal);
      return new File([ftyp,moov(),words([pos-header]),text("mdat"),...parts],videoFile.name,{type:"video/mp4"})
    }catch(error){
      cancelled(signal);
      if(error instanceof RangeError||error instanceof TypeError)fail();
      throw error
    }
  };
})();
