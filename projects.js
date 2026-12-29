/* Each project keeps the existing IndexedDB schema and owns its media and
   recovery journal. Importing the same .hime twice is safe even though both
   copies contain the same internal media IDs. */
const HimeProjects=(()=>{
  "use strict";
  const prefix="hime-studio-montage",journal="hime-studio-reprise-v1",index="hime.local-project.";
  const legacy=["main","modele-sky","modele-mint","modele-train","modele-bloom","clip-1","essai",
    "practice-atelier","practice-chant","practice-reprise"];
  const known=id=>legacy.includes(id)||/^projet-[a-zA-Z0-9-]+$/.test(id);
  const suffix=id=>id==="main"?"":"-"+id;
  const key=id=>journal+suffix(id);
  const idFrom=name=>name===""?"main":name.slice(1);
  const unavailable="Le stockage local est indisponible. Vérifie les autorisations du navigateur.";
  const inUse="Ce projet est ouvert dans un autre onglet. Reviens à l’accueil dans cet onglet pour le libérer.";
  // Warm the negative lookup cache with the project list. Only keep keys
  // in memory. The existing per-project fallback entry doubles as a revision
  // so another tab can invalidate it without broadcasting any link or hash.
  const videoKeys=new Map();
  function revision(id){
    try{return localStorage.getItem(index+id)}catch{return null}
  }
  function invalidateLinks(id){
    videoKeys.delete(id);
    try{localStorage.setItem(index+id,uid())}catch{
      // Old fallback entries contain only "1". On a full device an empty
      // marker still lists the project, without trusting a stale revision.
      try{localStorage.setItem(index+id,"")}catch{}
    }
  }
  function pending(id){
    try{
      const data=JSON.parse(localStorage.getItem(key(id)));
      if(Array.isArray(data?.p?.tracks)&&Array.isArray(data.p.images)&&Array.isArray(data.media))return data
    }catch{}
    return null
  }
  function connect(id,create){
    return new Promise((resolve,reject)=>{
      if(!known(id)||!window.indexedDB){reject(Error(unavailable));return}
      const request=indexedDB.open(prefix+suffix(id),1);
      let absent=false;
      request.onupgradeneeded=()=>{
        // Looking for a pre-history project must not create one.
        if(!create){absent=true;request.transaction.abort();return}
        request.result.createObjectStore("project");
        request.result.createObjectStore("media")
      };
      request.onsuccess=()=>{
        const db=request.result;
        db.onversionchange=()=>db.close();
        resolve(db)
      };
      request.onerror=()=>absent?resolve(null):reject(Error(unavailable))
    })
  }
  async function lock(id){
    if(!navigator.locks?.request)return ()=>{};
    return new Promise((resolve,reject)=>{
      navigator.locks.request("hime-editor/"+id,{ifAvailable:true},held=>{
        if(!held){reject(Error(inUse));return}
        return new Promise(release=>resolve(release))
      }).catch(reject)
    })
  }
  async function acquire(id,create=false){
    const release=await lock(id);
    try{
      const db=await connect(id,create||!!pending(id));
      if(!db)throw Error("Projet introuvable sur cet appareil.");
      // Fallback for browsers without indexedDB.databases(). The entry is
      // independent of project titles and doesn't store any media.
      invalidateLinks(id);
      return {id,db,writer:uid(),base:0,journalKey:key(id),close(){db.close();release()}}
    }catch(error){release();throw error}
  }
  function summary(p){
    const tracks=p.tracks||[],images=p.images||[],s=p.settings||{};
    const videos=tracks.reduce((n,t)=>n+(t.clips?.length||0),0);
    return {title:String(p.title||"Projet sans titre"),savedAt:finite(p.savedAt),songs:tracks.length,
      pictures:images.length,videos,format:s.format||"wide",
      first:tracks[0]?.title||images[0]?.name||""}
  }
  // Legacy journals predate revision numbers. A new one must be based on
  // the current commit or on an earlier save from that same editor session.
  function newer(draft,row){
    if(!draft)return false;
    const time=finite(row?.savedAt);
    return (!row||finite(draft.p.savedAt)>time) &&
      (draft.base==null || draft.base===time || !!draft.writer&&draft.writer===row?.writer)
  }
  async function details(id){
    const draft=pending(id);
    const db=await connect(id,false);
    if(!db)return newer(draft,null)?{id,...summary(draft.p)}:null;
    try{
      const store=db.transaction("project").objectStore("project"),rev=revision(id);
      let links;
      if(rev&&videoKeys.get(id)?.rev!==rev&&store.getAllKeys&&window.IDBKeyRange){
        const range=IDBKeyRange.bound("video-source/","video-source/\uffff");
        links=reqResult(store.getAllKeys(range,1024))
      }
      let [row,thumb,keys]=await Promise.all([reqResult(store.get("summary")),reqResult(store.get("preview")),links]);
      if(keys&&keys.length<1024)videoKeys.set(id,{rev,keys:new Set(keys)});
      else if(!rev||keys)videoKeys.delete(id);
      if(!row){
        const p=await reqResult(db.transaction("project").objectStore("project").get("current"));
        if(p?.tracks)row=summary(p)
      }
      const base=finite(row?.savedAt);
      if(newer(draft,row))row=summary(draft.p);
      return row?{id,...row,thumb,base}:null
    }finally{db.close()}
  }
  async function projectIds(){
    if(!window.indexedDB)throw Error(unavailable);
    const ids=new Set();
    let scanned=false;
    try{
      for(const {name} of await indexedDB.databases()){
        if(name?.startsWith(prefix))ids.add(idFrom(name.slice(prefix.length)))
      }
      scanned=true
    }catch{}
    if(!scanned)for(const id of legacy)ids.add(id);
    try{
      for(let i=0;i<localStorage.length;i++){
        const name=localStorage.key(i);
        if(!scanned&&name?.startsWith(index))ids.add(name.slice(index.length));
        if(name?.startsWith(journal))ids.add(idFrom(name.slice(journal.length)))
      }
    }catch{}
    return [...ids].filter(known)
  }
  async function list(){
    const keys=await projectIds(),rows=[];
    let incomplete=false;
    // Never load audio, source pictures or video chunks to show the list.
    for(let i=0;i<keys.length;i+=6){
      const batch=await Promise.allSettled(keys.slice(i,i+6).map(details));
      for(const item of batch){
        if(item.status==="rejected")incomplete=true;
        else if(item.value)rows.push(item.value)
      }
    }
    rows.sort((a,b)=>b.savedAt-a.savedAt||a.title.localeCompare(b.title,"fr"));
    return {rows,incomplete}
  }

  // Only link a confirmed web import to the exact media committed by this
  // editor. The private index is never serialized into a .hime or a journal.
  const videoKey=hash=>"video-source/"+hash;
  const originalKey=hash=>"video-original/"+hash;
  const originalLimit=128*1024**2;
  const validHash=hash=>typeof hash==="string"&&/^[a-f0-9]{64}$/.test(hash);
  const hasClip=(p,id)=>p?.tracks?.some(t=>t.clips?.some(c=>c.id===id&&c.kind==="video"));
  // Imports can release the UI immediately. Only another request for this
  // same link should wait for its pending local save, never unrelated URLs.
  const indexing=new Map();
  function rememberVideo(hash,clipId,meta={}){
    if(!validHash(hash)||!clipId)return Promise.resolve(false);
    const pending=saveVideoLink(hash,clipId,meta);
    indexing.set(hash,pending);
    pending.then(()=>{if(indexing.get(hash)===pending)indexing.delete(hash)});
    return pending
  }
  async function saveVideoLink(hash,clipId,meta){
    try{
      const session=currentProjectStore,file=files.get(clipId);
      if(!session||!file||!hasClip(project,clipId))return false;
      await flushSave();
      const same=()=>session===currentProjectStore&&files.get(clipId)===file&&
        !dirtyBlobs.has(clipId)&&hasClip(project,clipId);
      if(!same())return false;
      const tx=session.db.transaction(["project","media"],"readwrite"),store=tx.objectStore("project");
      const [saved,record]=await Promise.all([reqResult(store.get("current")),
        reqResult(tx.objectStore("media").get(clipId))]);
      const binary=record?.encoding===videoBlobEncoding&&record.blob?.size===file.size;
      if(!same()||!hasClip(saved,clipId)||saved.savedAt!==session.base||
          (!binary&&record?.encoding!==mediaEncoding)||record.size!==file.size||!record.prefix)return false;
      const ref={clipId,prefix:record.prefix,converted:meta.converted===true,combined:meta.combined===true,
        format:typeof meta.format==="string"?meta.format.slice(0,40):"",time:Date.now()};
      store.put(ref,videoKey(hash));
      store.delete(originalKey(hash));
      await txDone(tx);
      invalidateLinks(session.id);
      // Quota pressure must not undo the project save or its usable edit
      // reference. Store a separate optional source only after conversion.
      const source=meta.original;
      if(ref.converted&&!ref.combined&&source instanceof File&&source!==file&&
          source.size>0&&source.size<=originalLimit&&same())try{
        const keep=session.db.transaction(["project","media"],"readwrite"),metaStore=keep.objectStore("project");
        const [latest,media]=await Promise.all([reqResult(metaStore.get(videoKey(hash))),
          reqResult(keep.objectStore("media").get(clipId))]);
        if(same()&&latest?.prefix===ref.prefix&&latest.time===ref.time&&media?.prefix===ref.prefix){
          const blob=source.slice(0,source.size,source.type);
          metaStore.put({prefix:ref.prefix,name:source.name,blob},originalKey(hash));
          metaStore.put({...ref,originalSize:source.size},videoKey(hash));
          await txDone(keep)
        }
      }catch{} // The working copy remains available even if the source cannot be cached.
      return true
    }catch{return false} // A cache miss must never turn a valid import into an error.
  }

  async function sourceRef(id,hash,edit){
    const db=await connect(id,false);
    if(!db)return;
    try{
      const ref=await reqResult(db.transaction("project").objectStore("project").get(videoKey(hash)));
      if(ref?.prefix&&(edit||(!ref.combined&&(!ref.converted||ref.originalSize>0))))return {...ref,id}
    }finally{db.close()}
  }
  async function sourceFile(ref,hash,edit,signal){
    const {id,clipId,prefix}=ref,db=await connect(id,false);
    if(!db)return;
    // The soundtrack can still refer to the asset after its visual clip
    // was removed. Verify the clip itself, including edits not yet flushed.
    async function matching(){
      signal?.throwIfAborted();
      const tx=db.transaction(["project","media"]),store=tx.objectStore("project");
      const [saved,current,record]=await Promise.all([reqResult(store.get("current")),
        reqResult(store.get(videoKey(hash))),reqResult(tx.objectStore("media").get(clipId))]);
      if(current?.prefix!==prefix||current.clipId!==clipId||current.converted!==ref.converted||
         current.combined!==ref.combined||current.originalSize!==ref.originalSize||
         record?.prefix!==prefix||!hasClip(saved,clipId))return;
      if(currentProjectStore?.id===id){
        if(dirtyBlobs.has(clipId)||!hasClip(project,clipId))return
      }else{
        const draft=pending(id);
        if(newer(draft,saved)&&!hasClip(draft.p,clipId))return
      }
      return record
    }
    try{
      const record=await matching();
      if(!record)return;
      if(!edit&&ref.converted){
        signal?.throwIfAborted();
        const source=await reqResult(db.transaction("project").objectStore("project").get(originalKey(hash)));
        if(source?.prefix!==prefix||source.blob?.size!==ref.originalSize||ref.originalSize>originalLimit)return;
        const file=await storedFile(db,source,source.name);
        if(file&&await matching())return {file,format:ref.format,converted:false,combined:false};
        return
      }
      // Check for cancellation between the existing bounded chunk reads.
      const reader={transaction(...args){signal?.throwIfAborted();return db.transaction(...args)}};
      const file=await storedFile(reader,record,record.name);
      if(file&&await matching())return {file,format:ref.format,converted:ref.converted,combined:ref.combined}
    }finally{db.close()}
  }
  async function findVideo(hash,edit,signal){
    signal?.throwIfAborted();
    if(!validHash(hash))return null;
    const pending=indexing.get(hash);
    if(pending){
      if(!signal)await pending;
      else{
        let cancel;
        const aborted=new Promise(resolve=>{cancel=resolve;signal.addEventListener("abort",cancel,{once:true})});
        try{await Promise.race([pending,aborted])}
        finally{signal.removeEventListener("abort",cancel)}
        signal.throwIfAborted()
      }
    }
    const ids=(await projectIds().catch(()=>[])).filter(id=>{
      const hint=videoKeys.get(id);
      return !hint||hint.rev!==revision(id)||hint.keys.has(videoKey(hash))
    }),matches=[];
    // Read only a tiny index entry until an exact digest matches. Never open
    // a project in the editor or load the rest of its media during lookup.
    for(let i=0;i<ids.length;i+=6){
      signal?.throwIfAborted();
      const batch=await Promise.all(ids.slice(i,i+6).map(id=>sourceRef(id,hash,edit).catch(()=>null)));
      matches.push(...batch.filter(Boolean))
    }
    matches.sort((a,b)=>Number(a.combined)-Number(b.combined)||b.time-a.time);
    for(const ref of matches){
      signal?.throwIfAborted();
      const hit=await sourceFile(ref,hash,edit,signal).catch(()=>null);
      signal?.throwIfAborted();
      if(hit)return hit
    }
    signal?.throwIfAborted();
    return null
  }
  async function remove(row){
    const session=await acquire(row.id);
    try{
      // Refuse to discard edits made since the confirmation was displayed.
      const current=await details(row.id);
      if(!current||current.savedAt!==row.savedAt)throw Error("Le projet a changé. Vérifie sa dernière version.");
      const tx=session.db.transaction(["project","media"],"readwrite"),done=txDone(tx);
      const latest=await reqResult(tx.objectStore("project").get("current"));
      if(finite(latest?.savedAt)!==current.base){
        await done;
        throw Error("Le projet a changé. Vérifie sa dernière version.")
      }
      tx.objectStore("media").clear();
      tx.objectStore("project").clear();
      await done;
      videoKeys.delete(row.id);
      try{localStorage.removeItem(key(row.id));localStorage.removeItem(index+row.id)}catch{}
      session.db.close();
      // The records were removed atomically above. No other project ever
      // shares this database, including projects imported from the same file.
      await new Promise(resolve=>{
        const req=indexedDB.deleteDatabase(prefix+suffix(row.id));
        req.onsuccess=req.onblocked=req.onerror=resolve
      })
    }finally{session.close()}
  }
  return {acquire,list,remove,pending,summary,idFrom,newer,rememberVideo,findVideo}
})();
