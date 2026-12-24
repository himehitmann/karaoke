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
      try{localStorage.setItem(index+id,"1")}catch{}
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
      const store=db.transaction("project").objectStore("project");
      let [row,thumb]=await Promise.all([reqResult(store.get("summary")),reqResult(store.get("preview"))]);
      if(!row){
        const p=await reqResult(db.transaction("project").objectStore("project").get("current"));
        if(p?.tracks)row=summary(p)
      }
      const base=finite(row?.savedAt);
      if(newer(draft,row))row=summary(draft.p);
      return row?{id,...row,thumb,base}:null
    }finally{db.close()}
  }
  async function list(){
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
    const keys=[...ids].filter(known),rows=[];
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
  return {acquire,list,remove,pending,summary,idFrom,newer}
})();
