// Local portrait animation. The two 24×24 face detectors use separate
// cascade tables for photographs and drawings. No image leaves the browser.
const HimePortrait=(()=>{
  "use strict";
  const bound=(x,a,b)=>Math.max(a,Math.min(x,b));
  const size=img=>[img.naturalWidth||img.width,img.naturalHeight||img.height];
  const canvas=(w,h)=>{const a=document.createElement("canvas");a.width=w;a.height=h;return a};
  function* scan(img){
    const [W,H]=size(img),base=Math.min(1,400/Math.max(W,H));
    const s=canvas(1,1),c=s.getContext("2d",{willReadFrequently:true}),groups=[];
    // Compare the eight outer cell sums clockwise, starting at top left.
    function test(ii,p,stages){
      for(const rows of stages){
        let sum=0;
        for(let i=1;i<rows.length;i++){
          const [k,x,y,row]=rows[i],a=p+k,b=a+y,d=b+y,e=d+y;
          const q=ii[b+x]-ii[b+2*x]-ii[d+x]+ii[d+2*x];
          const mask=(ii[a]-ii[a+x]-ii[b]+ii[b+x]>=q?128:0)|
            (ii[a+x]-ii[a+2*x]-ii[b+x]+ii[b+2*x]>=q?64:0)|
            (ii[a+2*x]-ii[a+3*x]-ii[b+2*x]+ii[b+3*x]>=q?32:0)|
            (ii[b+2*x]-ii[b+3*x]-ii[d+2*x]+ii[d+3*x]>=q?16:0)|
            (ii[d+2*x]-ii[d+3*x]-ii[e+2*x]+ii[e+3*x]>=q?8:0)|
            (ii[d+x]-ii[d+2*x]-ii[e+x]+ii[e+2*x]>=q?4:0)|
            (ii[d]-ii[d+x]-ii[e]+ii[e+x]>=q?2:0)|
            (ii[b]-ii[b+x]-ii[d]+ii[d+x]>=q?1:0);
          sum+=row[4+(mask>>5)]&(1<<(mask&31))?row[12]:row[13]
        }
        if(sum<rows[0]-1e-6)return false
      }
      return true
    }
    for(let k=base;Math.min(W,H)*k>=24;k/=1.12){
      yield;
      const w=Math.round(W*k),h=Math.round(H*k),stride=w+1;
      s.width=w;s.height=h;c.drawImage(img,0,0,w,h);
      const rgba=c.getImageData(0,0,w,h).data,ii=new Int32Array(stride*(h+1));
      for(let y=0;y<h;y++){
        let total=0;
        for(let x=0;x<w;x++){
          const i=4*(y*w+x),p=(y+1)*stride+x+1;
          total+=(rgba[i]*77+rgba[i+1]*150+rgba[i+2]*29+128)>>8;
          ii[p]=total+ii[p-stride]
        }
      }
      for(const [kind,cascade] of HimeFaceData.entries()){
        const stages=cascade.map(([threshold,...rows])=>[threshold,...rows.map(row=>[row[0]+stride*row[1],row[2],stride*row[3],row])]);
        const step=w*h>45000?2:1;
        for(let y=0;y<=h-24;y+=step)for(let x=0;x<=w-24;x+=step){
          if(!test(ii,y*stride+x,stages))continue;
          const cx=(x+12)/w,cy=(y+12)/h,dx=24/w,dy=24/h;
          const group=groups.find(g=>kind===g.kind&&Math.abs(g.cx-cx)<dx*.22&&Math.abs(g.cy-cy)<dy*.22&&Math.abs(g.dx-dx)<dx*.33);
          if(!group)groups.push({cx,cy,dx,dy,kind,n:1});
          else{
            group.n++;
            for(const [key,val] of Object.entries({cx,cy,dx,dy}))group[key]+=(val-group[key])/group.n
          }
        }
      }
    }
    const score=g=>Math.sqrt(g.n)*g.dx**.55*(1-.38*Math.abs(g.cx-.5));
    return groups.filter(g=>g.n>=3).sort((a,b)=>score(b)-score(a))
  }

  // Refine the eye pair and lip seam from the pixels within the detection,
  // rather than assuming fixed coordinates relative to the face rectangle.
  function features(img,box){
    const [W,H]=size(img),s=canvas(128,128),c=s.getContext("2d");
    const {cx,cy,dx,dy,kind}=box;
    c.drawImage(img,(cx-dx/2)*W,(cy-dy/2)*H,dx*W,dy*H,0,0,128,128);
    const rgba=c.getImageData(0,0,128,128).data;
    const tone=(x,y)=>{const p=4*(128*y+x);return .3*rgba[p]+.58*rgba[p+1]+.12*rgba[p+2]};
    function feature(mx,my,lip){
      let best=-Infinity,tx=mx,ty=my;
      const rx=lip?14:11,ry=lip?3:6;
      for(let y=my-12;y<=my+12;y++)for(let x=mx-12;x<=mx+12;x++){
        let total=0;
        for(let u=x-rx;u<=x+rx;u+=2){
          const ref=(tone(u,y-ry-4)+tone(u,y+ry+4))/2;
          for(let v=y-ry;v<=y+ry;v+=2){
            const i=4*(128*v+u);
            const red=lip?(rgba[i]-rgba[i+1])*.34:0;
            total+=(ref-tone(u,v)+red)*(1-.48*Math.abs(u-x)/rx)
          }
        }
        total/=(rx+1)*(ry+1);
        total-=.14*(x-mx)**2+.13*(y-my)**2;
        if(total>best){best=total;tx=x;ty=y}
      }
      return {x:cx+dx*(tx/128-.5),y:cy+dy*((ty+(lip&&!kind?1:0))/128-.5)}
    }
    const l=feature(39,kind?53:50,false),r=feature(89,kind?53:50,false),m=feature(64,kind?84:94,true);
    return {l,r,m,kind:kind?"drawing":"photo"}
  }
  async function detect(img,cancel=()=>false){
    async function run(image){
      const iter=scan(image);
      let step;
      do{
        if(cancel())return [];
        await new Promise(resolve=>setTimeout(resolve,0));
        step=iter.next()
      }while(!step.done);
      return step.value
    }
    const candidates=await run(img);
    // A wide crop may exclude the top of the hair or the chin. If the
    // regular scan is uncertain, try a neutral border at reduced scale.
    if(!cancel()&&(!candidates.length||candidates[0].n<8)){
      const [w,h]=size(img),scale=Math.min(1,360/Math.max(w,h));
      const W=Math.round(w*scale),H=Math.round(h*scale),pad=Math.round(Math.max(W,H)*.22);
      const expanded=canvas(W+2*pad,H+2*pad),ctx=expanded.getContext("2d");
      ctx.fillStyle="#888";ctx.fillRect(0,0,expanded.width,expanded.height);
      ctx.drawImage(img,pad,pad,W,H);
      for(const b of await run(expanded)){
        if(b.n<5)continue;
        const rect={...b,cx:(b.cx*expanded.width-pad)/W,cy:(b.cy*expanded.height-pad)/H,dx:b.dx*expanded.width/W,dy:b.dy*expanded.height/H};
        if(rect.cx>.05&&rect.cx<.95&&rect.cy>.05&&rect.cy<.95)candidates.push(rect)
      }
      candidates.sort((a,b)=>b.n*b.dx-a.n*a.dx)
    }
    const found=[];
    for(const box of candidates){
      const f=features(img,box);
      if(f.m.y<=Math.max(f.l.y,f.r.y)||!valid({...f,image:""}))continue;
      if(found.some(p=>Math.hypot(p.l.x-f.l.x,p.l.y-f.l.y)<(f.r.x-f.l.x)*.5))continue;
      found.push(f)
    }
    return found
  }
  function valid(p){
    if(!p||typeof p.image!=="string"||!["l","r","m"].every(k=>["x","y"].every(a=>
      Number.isFinite(p[k]?.[a])&&p[k][a]>=0&&p[k][a]<=1)))return null;
    if(p.r.x-p.l.x<.012 || p.m.y<Math.min(p.l.y,p.r.y))return null;
    const point=k=>({x:p[k].x,y:p[k].y});
    return {image:p.image,l:point("l"),r:point("r"),m:point("m"),
      amount:Number.isFinite(p.amount)?bound(p.amount,0,130):75,
      kind:p.kind==="drawing"?"drawing":"photo",enabled:p.enabled!==false,
      eyes:p.eyes!==false,hair:p.hair!==false,mouth:p.mouth!==false}
  }
  const fade=x=>{x=bound(x,0,1);return x*x*(3-2*x)};
  // A full close followed by a slower opening. Quasi-periodic spacing is
  // a pure function of song time so scrubbing never resets the eyelids.
  function blink(t){
    const moment=t%14.6;
    let close=0;
    for(const start of [1.32,5.06,5.43,9.25,12.41]){
      const x=moment-start;
      if(x>0&&x<.24)close=Math.max(close,fade(x/.078)*fade((.24-x)/.134))
    }
    return close
  }
  const cache=new WeakMap(),outputs=new WeakSet();
  function rig(img,p){
    const [W,H]=size(img),scale=Math.min(1,2560/Math.max(W,H));
    const w=Math.round(W*scale),h=Math.round(H*scale);
    const vx=(p.r.x-p.l.x)*w,vy=(p.r.y-p.l.y)*h,span=Math.hypot(vx,vy);
    if(!(span>=5))return null;
    const cx=(p.l.x+p.r.x)*w/2,cy=(p.l.y+p.r.y)*h/2,angle=Math.atan2(vy,vx);
    const u=Math.min(250,Math.max(28,Math.round(span))),n=4*u,ox=2*u,oy=Math.round(1.48*u);
    const layer=canvas(n,n),cl=layer.getContext("2d",{willReadFrequently:true});
    cl.translate(ox,oy);cl.scale(u/span,u/span);cl.rotate(-angle);cl.translate(-cx,-cy);cl.drawImage(img,0,0,w,h);cl.resetTransform();
    const source=cl.getImageData(0,0,n,n),pixels=source.data;
    const work=cl.createImageData(n,n),buf=work.data;
    const output=canvas(w,h),out=output.getContext("2d");
    outputs.add(output);
    const dx=p.m.x*w-cx,dy=p.m.y*h-cy;
    const mx=ox+u*(vx*dx+vy*dy)/(span*span),my=oy+u*(vx*dy-vy*dx)/(span*span);
    // Estimate a local colour model on the crown and each temple. Smooth
    // membership before motion, retaining skin, features and distant scenery.
    const weight=new Float32Array(n*n);
    const at=(x,y)=>(Math.round(oy+y*u)*n+Math.round(ox+x*u))*4;
    for(const side of [-1,1]){
      const samples=[at(side*.53,-1.02),at(side*.93,-.42),at(side*1.01,.05)];
      const cheek=at(side*.42,.38);
      for(let y=1;y<n-1;y++){
        const dy=(y-oy)/u;
        for(let j=0;j<ox;j++){
          const x=side<0?ox-j-1:ox+j,dx=j/u,i=y*n+x,b=i*4;
          const away=fade((dx-.77+.16*dy)/.29)*fade((1.94-dx)/.53);
          const edge=away*fade((dy+1.09)/1.18)*fade((2.44-dy)/.93);
          if(edge<.002||!pixels[b+3])continue;
          const dist=k=>Math.abs(pixels[b]-pixels[k])+Math.abs(pixels[b+1]-pixels[k+1])+Math.abs(pixels[b+2]-pixels[k+2]);
          const diff=Math.min(dist(samples[0]),dist(samples[1]),dist(samples[2])),skin=dist(cheek);
          weight[i]=edge*fade((skin-diff+44)/75)*fade((245-diff)/185)
        }
      }
    }
    const smooth=new Float32Array(n*n),rad=Math.max(2,Math.round(u*.063));
    for(let i=0;i<n;i++){
      let total=0;
      for(let j=-rad;j<n;j++){
        if(j+rad<n)total+=weight[i*n+j+rad];
        if(j>rad)total-=weight[i*n+j-rad-1];
        if(j>=0)smooth[i*n+j]=total/(rad*2+1)
      }
    }
    for(let i=0;i<n;i++){
      let total=0;
      for(let j=-rad;j<n;j++){
        if(j+rad<n)total+=smooth[(j+rad)*n+i];
        if(j>rad)total-=smooth[(j-rad-1)*n+i];
        if(j>=0){
          // Feathering the hair mask must not slide the lashes with a lock.
          const eyes=fade((Math.abs(i-ox)/u-.84)/.14)+fade((Math.abs(j-oy)/u-.24)/.28);
          weight[j*n+i]=total/(rad*2+1)*Math.min(1,eyes)
        }
      }
    }
    function vertical(x,y,sy,shade=1){
      sy=bound(sy,0,n-1.001);
      const f=sy%1,k=((sy|0)*n+x)*4,o=(y*n+x)*4;
      for(let i=0;i<3;i++)buf[o+i]=(pixels[k+i]+(pixels[k+4*n+i]-pixels[k+i])*f)*shade
    }
    function eyelid(x,amount){
      const large=p.kind==="drawing",rx=u*(large?.34:.28),ry=u*(large?.224:.128);
      for(let i=Math.ceil(x-rx);i<x+rx;i++){
        const dx=(i-x)/rx,fall=fade((1-dx*dx)*2.1);
        const mid=oy+ry*(.10+.26*(1-dx*dx))*amount;
        const full=ry*fall,open=full*(1-amount*.985);
        if(full<.1)continue;
        // Move upper and lower lids toward a curved lash line. Compress
        // the exposed iris, stretching only the strips of skin above/below it.
        const outer=ry*(large?1.14:1.62);
        for(let j=Math.ceil(oy-outer);j<=oy+outer;j++){
          const d=j-mid,sgn=d<0?-1:1,dist=Math.abs(d);
          // Map the remaining skin monotonically up to the fixed eyebrow
          // boundary. A pure translation would double the eyebrow at closure.
          const extent=outer-(mid-oy)*sgn;
          const sourceY=dist<open?oy+d*full/open:
            oy+sgn*(full+(dist-open)*(outer-full)/Math.max(.01,extent-open));
          const mix=fade(fall*2);
          const shade=1-.62*amount*fall*fade(1-dist/Math.max(1.5,u*.021));
          vertical(i,j,j+(sourceY-j)*mix,shade)
        }
      }
    }
    function lips(amount){
      const rx=u*(p.kind==="drawing"?.235:.37),ry=u*.235;
      for(let x=Math.max(0,Math.ceil(mx-rx));x<Math.min(n,mx+rx);x++){
        const width=fade(1-((x-mx)/rx)**2),drop=width*amount*u*.072;
        for(let y=Math.max(0,Math.ceil(my-ry));y<Math.min(n,my+ry);y++){
          const d=y-my;
          const shade=1-.64*amount*width*fade((drop*.65-Math.abs(d-.35*drop))/Math.max(.5,u*.014));
          vertical(x,y,y-drop*fade(1-Math.abs(d)/ry)*(fade((d+u*.026)/(drop+u*.04))-.23),shade)
        }
      }
    }
    function wind(t,amount){
      for(let y=1;y<n-1;y++){
        const v=(y-oy)/u,phase=t*1.74-v*1.65;
        const left=u*amount*(.049*Math.sin(phase)+.017*Math.sin(phase*1.89+.83));
        const right=u*amount*(.042*Math.sin(phase-.85)+.02*Math.sin(phase*1.61));
        for(let x=1;x<n-1;x++){
          const k=y*n+x;
          if(weight[k]<.001)continue;
          const gx=bound(x-weight[k]*(x<ox?left:right),0,n-1.001);
          const off=4*(y*n+(gx|0)),f=gx%1,d=k*4;
          for(let i=0;i<4;i++)buf[d+i]=pixels[off+i]+(pixels[off+i+4]-pixels[off+i])*f
        }
      }
    }
    // Preserve original pixels outside the feathered patch. Clipped
    // source bounds, including transparent PNGs, remain transparent.
    const rim=canvas(n,n),g=rim.getContext("2d");
    g.fillStyle="#fff";g.fillRect(0,0,n,n);
    g.globalCompositeOperation="destination-in";
    for(const horizontal of [false,true]){
      const grad=g.createLinearGradient(0,0,horizontal?n:0,horizontal?0:n);
      grad.addColorStop(0,"#0000");grad.addColorStop(.04,"#000");grad.addColorStop(.96,"#000");grad.addColorStop(1,"#0000");
      g.fillStyle=grad;g.fillRect(0,0,n,n)
    }
    const face=()=>{out.translate(cx,cy);out.rotate(angle);out.scale(span/u,span/u);out.translate(-ox,-oy)};
    return function(t,a,talk){
      const close=p.eyes?blink(t)*Math.min(1,a*1.36):0;
      if(!p.hair&&!close&&!(p.mouth&&talk))return img;
      buf.set(pixels);
      if(p.hair)wind(t,a);
      if(close){eyelid(ox-u/2,close);eyelid(ox+u/2,close)}
      if(p.mouth&&talk)lips(talk*a);
      cl.putImageData(work,0,0);
      cl.save();cl.resetTransform();cl.globalCompositeOperation="destination-in";cl.drawImage(rim,0,0);cl.restore();
      out.clearRect(0,0,w,h);out.drawImage(img,0,0,w,h);
      out.save();face();out.globalCompositeOperation="destination-out";out.drawImage(rim,0,0);
      out.globalCompositeOperation="lighter";out.drawImage(layer,0,0);out.restore();
      return output
    }
  }
  function render(img,p,t,talk=0,calm=false){
    if(!img||!p?.enabled||!p.amount||!p.hair&&!p.eyes&&!p.mouth)return img;
    let item=cache.get(img);
    const key=[p.l.x,p.l.y,p.r.x,p.r.y,p.m.x,p.m.y,p.kind].join("/");
    if(!item||item.p!==p||item.key!==key){
      item={key,p,draw:rig(img,p)};cache.set(img,item)
    }
    const state=[t,p.amount,calm,talk,p.eyes,p.hair,p.mouth].join("/");
    if(item.state!==state){
      item.result=item.draw?.(t,p.amount/100*(calm?.45:1),bound(talk,0,1))||img;
      item.state=state
    }
    return item.result
  }
  return {detect,valid,render,blink,animated:img=>outputs.has(img)}
})();
