/* Each project already has its own IndexedDB database. Only generated sound
   goes here. Never copy checkpoints into the media catalog or .hime exports. */
(()=>{
"use strict";
const prefix="speech:1:";
const range=(ref="")=>{
  const start=prefix+(ref?encodeURIComponent(ref)+":":"");
  return IDBKeyRange.bound(start,start+"\uffff");
};
const fingerprints=new WeakMap();
async function digest(bytes){
  const buf=await crypto.subtle.digest("SHA-256",bytes);
  return Array.from(new Uint8Array(buf),n=>n.toString(16).padStart(2,"0")).join("");
}
async function key(settings,ref="",blob){
  // The actual recording matters, even when restoring the same reference ID.
  if(ref&&!fingerprints.has(blob)){
    fingerprints.set(blob,blob.arrayBuffer().then(digest));
  }
  const bytes=new TextEncoder().encode(JSON.stringify([settings,ref?await fingerprints.get(blob):""]));
  return prefix+encodeURIComponent(ref)+":"+await digest(bytes);
}
function transaction(db,mode,action){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction("project",mode);
    tx.onabort=()=>reject(tx.error||Error("Stockage interrompu."));
    const request=action(tx.objectStore("project"));
    tx.oncomplete=()=>resolve(request.result);
  });
}
async function load(db,id,original){
  const item=await transaction(db,"readonly",store=>store.get(id));
  const valid=file=>file instanceof Blob&&file.size>0&&file.size%4===0;
  if(valid(item?.wet) && (original?valid(item.dry):!item.dry))return item;
}
const count=db=>transaction(db,"readonly",store=>store.count(range()));
const put=(db,id,sample)=>transaction(db,"readwrite",store=>store.put(sample,id));
const clear=(db,ref)=>transaction(db,"readwrite",store=>store.delete(range(ref)));
globalThis.HimeSpeechCache=Object.freeze({key,count,load,put,clear});
})();
