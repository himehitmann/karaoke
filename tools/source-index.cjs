"use strict";
// Build the optional owner's private lookup. Never place the workspace,
// the access key or a media file under the public studio repository.
// Usage: node tools/source-index.cjs OWNER/REPO PRIVATE_FOLDER [DRAFT_TAG] < ACCESS_KEY
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const [repo,dir,draft]=process.argv.slice(2);
const secret=fs.readFileSync(0,"utf8").trim();
const root=path.join(__dirname,".."),target=path.join(root,"video-link.js");
const js=fs.readFileSync(target,"utf8"),sha=v=>crypto.createHash("sha256").update(v).digest();
if(!/^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/.test(repo)||!dir||!/^[-\w]{43}$/.test(secret)||
    !js.includes('const installation="'+sha(sha(secret)).toString("hex")+'"'))throw Error("Check repository and access key");
if(draft&&!/^untagged-[a-f0-9]+$/.test(draft))throw Error("Invalid private release tag");
const sources=[];
for(const name of fs.readdirSync(dir).sort()){
  const id=/^TikTok-(\d{10,24})\.mp4$/.exec(name)?.[1];
  if(!id)continue;
  const source=fs.readFileSync(path.join(dir,name)),token=sha("tiktok/"+id).toString("hex");
  function entry(file,copy){
    return {token,id,size:file.length,hash:sha(file).toString("hex"),copy}
  }
  const item=entry(source,false);
  const backup=path.join(dir,"TikTok-"+id+".hime");
  if(fs.existsSync(backup)){
    const packed=fs.readFileSync(backup);
    if(packed.toString("ascii",0,8)!=="HIMEPK02")throw Error("Invalid project");
    const start=12+packed.readUInt32LE(8),assets=JSON.parse(packed.toString("utf8",12,start)).assets;
    if(assets?.length!==1||assets[0].size!==packed.length-start)throw Error("Expected one video per backup");
    const media=packed.subarray(start);
    if(!media.equals(source))sources.push(entry(media,true));
    item.project=true
  }
  sources.push(item)
}
// The public client gets only an authenticated, opaque index. The studio
// receives no video URL from an external API and no GitHub credentials.
const iv=crypto.randomBytes(12);
const cipher=crypto.createCipheriv("aes-256-gcm",sha("hime-index-v1/"+secret),iv);
const blob=Buffer.concat([iv,cipher.update(JSON.stringify({repo,sources,draft})),cipher.final(),cipher.getAuthTag()]).toString("base64");
if(!sources.length||!/const archiveData="[^"]*";/.test(js))throw Error("Missing archive");
fs.writeFileSync(target,js.replace(/const archiveData="[^"]*";/,'const archiveData="'+blob+'";'));
console.log("Indexed",sources.length,"verified local files")
