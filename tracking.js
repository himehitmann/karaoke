"use strict";
// Local point tracker on small, equally sized RGBA frames. Start a separate
// state at the user's keyframe for each direction of travel.
const HimeTrack=(()=>{
  const {min,max,round,abs,sqrt}=Math;
  const clamp=(n,lo=0,hi=1)=>max(lo,min(hi,n));
  const unit=n=>Number.isFinite(n)?clamp(n):.5;
  const result=s=>({x:s.x,y:s.y,confidence:s.confidence});
  function readable(f){
    return f && Number.isInteger(f.width) && Number.isInteger(f.height) &&
      min(f.width,f.height)>=7 && f.data?.length>=f.width*f.height*4
  }
  // Prefer luma. An isoluminant object or a transparent animation can have
  // a much clearer outline in an opponent colour channel or in alpha.
  function unpack(frame,plane,channel){
    const d=frame.data;
    for(let i=0,k=0;i<plane.length;i++,k+=4){
      const r=d[k],g=d[k+1],b=d[k+2],a=d[k+3];
      plane[i]=channel===3?a:(a/255)*(channel===1?r-g:channel===2?b-g:.299*r+.587*g+.114*b)
    }
  }

  // A sparse pass scans every possible displacement (including odd pixel
  // shifts). Re-score distinct peaks with the full, centre-weighted patch.
  function pattern(s,step){
    const offsets=[],weights=[],r=s.radius;
    let total=0;
    for(let j=0;j<=2*r;j+=step)for(let i=0;i<=2*r;i+=step){
      const x=min(2*r,i+(j/step)%step)-r,y=min(2*r,j+(i/step)%step)-r;
      const weight=1+3*(1-abs(x)/(r+1))*(1-abs(y)/(r+1));
      offsets.push(y*s.w+x);weights.push(weight);total+=weight
    }
    return {offsets:Int32Array.from(offsets),weights:Float32Array.from(weights),total,
      ref:new Float32Array(offsets.length),mix:new Float32Array(offsets.length)}
  }
  function learn(p,plane,at,initial){
    const {offsets,weights,total,ref,mix}=p;
    let mean=0,energy=0;
    for(let i=0;i<offsets.length;i++)mean+=plane[at+offsets[i]]*weights[i];
    mean/=total;
    for(let i=0;i<offsets.length;i++)energy+=weights[i]*(plane[at+offsets[i]]-mean)**2;
    const norm=sqrt(energy)||1;
    if(initial)p.floor=total*clamp(.17*sqrt(energy/total),2,11)**2;
    for(let i=0;i<offsets.length;i++){
      const v=weights[i]*(plane[at+offsets[i]]-mean)/norm;
      // The reference never changes. Retain at least 45% of it even after
      // a long sequence of successful updates.
      if(initial)mix[i]=ref[i]=v;
      else mix[i]=.8*mix[i]+.09*ref[i]+.11*v
    }
    return sqrt(energy/total)
  }
  function correlation(p,plane,at,original=false){
    const {offsets,weights,total}=p,model=original?p.ref:p.mix;
    let sum=0,square=0,dot=0;
    for(let i=0;i<offsets.length;i++){
      const v=plane[at+offsets[i]],wv=weights[i]*v;
      sum+=wv;square+=wv*v;dot+=model[i]*v
    }
    const variance=square-sum*sum/total;
    return variance<p.floor?-1:dot/sqrt(variance)
  }
  // Resample the initial detail, never a previous approximation. All models
  // share the patch geometry so a zoom costs nothing during the coarse scan.
  function scaledPatches(s){
    const {w,h,cx,cy,plane,radius:r,full}=s,at=r*w+r;
    const buffer=new Float32Array(2*at+1),models=[full];
    for(const scale of [.86,1.14,.72,1.31]){
      for(let j=-r;j<=r;j++){
        const y=clamp(cy+j/scale,0,h-1),row=Math.floor(y)*w,next=min(row+w,(h-1)*w),fy=y%1;
        for(let i=-r;i<=r;i++){
          const x=clamp(cx+i/scale,0,w-1),a=Math.floor(x),b=min(w-1,a+1),fx=x-a;
          const top=plane[row+a]+fx*(plane[row+b]-plane[row+a]);
          const bottom=plane[next+a]+fx*(plane[next+b]-plane[next+a]);
          buffer[at+j*w+i]=top+fy*(bottom-top)
        }
      }
      const make=base=>{
        const ref=new Float32Array(base.offsets.length);
        const p={...base,ref,mix:ref};
        return learn(p,buffer,at,true)>=3?p:null
      };
      const p=make(full);
      if(p){p.coarse=make(s.coarse)||p;models.push(p)}
    }
    return models
  }
  function create(frame,x,y){
    const s={x:unit(x),y:unit(y),confidence:0,lost:0,vx:0,vy:0};
    if(!readable(frame))return s;
    const {width:w,height:h}=frame,side=min(w,h);
    s.w=w;s.h=h;s.plane=new Float32Array(w*h);
    s.seedX=s.x;s.seedY=s.y;
    const base=clamp(round(side/17),3,9);
    // Expand only if the clicked area lacks structure, e.g. a flat fill
    // inside a drawing. Keep the point's offset when close to an edge.
    for(const scale of [1,1.6,2.4]){
      const r=s.radius=min(round(base*scale),Math.floor((side-1)/2));
      s.cx=s.originX=clamp(round(s.x*w),r,w-1-r);
      s.cy=s.originY=clamp(round(s.y*h),r,h-1-r);
      const at=s.cy*w+s.cx,full=pattern(s,1);
      let strength=0;
      for(let channel=0;channel<4;channel++){
        unpack(frame,s.plane,channel);
        const score=learn(full,s.plane,at,true)*(channel?.72:1);
        if(score>strength){s.channel=channel;strength=score}
        if(!channel && strength>=12)break
      }
      if(strength<4)continue;
      unpack(frame,s.plane,s.channel);
      learn(full,s.plane,at,true);
      const sparse=pattern(s,max(2,round((2*r+1)/9)));
      s.coarse=learn(sparse,s.plane,at,true)>=3?sparse:full;
      s.full=full;s.previous=s.plane.slice();s.ranks=new Float32Array(w*h);
      s.models=scaledPatches(s);
      s.confidence=1;break
    }
    return s
  }

  // Compare a sparse scene grid against the last trusted view. Test both
  // a stationary background and a camera pan. Correlation tolerates fades.
  function sameShot(s,dx,dy){
    const {w,h,plane,previous}=s,step=max(2,round(min(w,h)/17));
    let n=0,aa=0,bb=0,ab=0,a=0,b=0,error=0;
    for(let y=max(0,-dy);y<h-max(dy,0);y+=step)
      for(let x=max(0,-dx);x<w-max(dx,0);x+=step){
        const i=y*w+x,u=previous[i],v=plane[i+dy*w+dx];
        n++;a+=u;b+=v;aa+=u*u;bb+=v*v;ab+=u*v;error+=abs(u-v)
      }
    if(!n)return false;
    if(error<31*n)return true;
    const energy=sqrt(max(0,n*aa-a*a)*max(0,n*bb-b*b));
    return energy>0 && n*ab-a*b>.32*energy
  }
  function miss(s){
    s.lost++;s.vx*=.68;s.vy*=.68;s.confidence=0;
    return result(s)
  }
  function search(s,px,py,span,range){
    const {w,h,plane,ranks,full,radius:r,models}=s,coarse=s.active||s.coarse;
    const left=max(r,round(px)-span),right=min(w-1-r,round(px)+span);
    const top=max(r,round(py)-span),bottom=min(h-1-r,round(py)+span);
    const penalty=(x,y)=>.12*sqrt((x-px)**2+(y-py)**2)/range;
    for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
      const at=y*w+x;
      ranks[at]=correlation(coarse,plane,at)-penalty(x,y)
    }
    let best=null,runner=-1;
    for(let peak=0;peak<4;peak++){
      let high=.28,bx,by;
      for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
        const rank=ranks[y*w+x];
        if(rank>high){high=rank;bx=x;by=y}
      }
      if(bx===undefined)break;
      const gap=max(4,round(r*.8));
      for(let y=max(top,by-gap);y<=min(bottom,by+gap);y++)
        ranks.fill(-1,y*w+max(left,bx-gap),y*w+min(right,bx+gap)+1);
      let candidate=null;
      for(let y=max(top,by-2);y<=min(bottom,by+2);y++)
        for(let x=max(left,bx-2);x<=min(right,bx+2);x++){
          const at=y*w+x,cost=penalty(x,y);
          let score=correlation(full,plane,at),rank=score-cost;
          if(!candidate || rank>candidate.rank)candidate={x,y,score,rank,model:full};
          if(score>.94 || candidate.rank>.98)continue;
          // A changed scale must match the initial pattern closely enough
          // to rule out accidental similarities. Prefer the normal size.
          for(let k=1;k<models.length;k++){
            score=correlation(models[k],plane,at);rank=score-cost-.018;
            if(score>.73 && rank>candidate.rank)candidate={x,y,score,rank,model:models[k]}
          }
        }
      if(!best || candidate.rank>best.rank){
        if(best)runner=max(runner,best.rank);
        best=candidate
      }else runner=max(runner,candidate.rank)
    }
    if(best)best.lead=best.rank-runner;
    return best
  }
  function follow(s,frame){
    if(!s?.full)return s?result(s):{x:.5,y:.5,confidence:0};
    // At 10 samples per second, prolonged loss must not silently acquire a
    // similar detail from the next scene. Keep the last reliable position.
    if(s.lost>=7)return result(s);
    const {w,h,plane,coarse,full,cx,cy,radius:r}=s;
    if(!readable(frame) || frame.width!==w || frame.height!==h)return miss(s);
    unpack(frame,plane,s.channel);
    if(!s.lost){
      let n=0;
      while(n<plane.length && plane[n]===s.previous[n])n++;
      if(n===plane.length){s.vx=s.vy=0;return result(s)}
    }
    const range=max(8,round(max(w,h)*(.17+.034*min(s.lost,4))));
    const px=cx+s.vx,py=cy+s.vy;
    const near=min(10,range);
    let best=s.lost?null:search(s,px,py,near,range);
    // Most shots move smoothly. Expand only on ambiguous, large or sudden
    // moves. Keep the same distance penalty regardless of search size.
    if(!best||best.score<.84||best.lead<.07||max(abs(best.x-px),abs(best.y-py))>=near-1)
      best=search(s,px,py,range,range);
    if(!best || best.score<(s.lost?.76:.62))return miss(s);
    const {x,y,score,model,lead}=best,dx=x-cx,dy=y-cy,at=y*w+x;
    const reference=correlation(model,plane,at,true);
    if(reference<(s.lost?.68:.47) || (lead<.025 && (x-px)**2+(y-py)**2>5) ||
       (!sameShot(s,0,0) && !sameShot(s,dx,dy)))return miss(s);
    // A three-point parabola reduces pixel stepping. Flat peaks and exact
    // matches stay at their integer location to avoid slow stationary drift.
    function refine(stride){
      if(score>.997)return 0;
      const a=correlation(model,plane,at-stride),b=correlation(model,plane,at+stride);
      const curvature=2*score-a-b;
      return curvature>.01?clamp((b-a)/(2*curvature),-.5,.5):0
    }
    const fx=x>r && x<w-r-1?refine(1):0,fy=y>r && y<h-r-1?refine(w):0;
    s.x=clamp(s.seedX+(x+fx-s.originX)/w);s.y=clamp(s.seedY+(y+fy-s.originY)/h);
    s.confidence=clamp((score-.57)/.36)*clamp(lead/.1,.2,1);
    s.active=model.coarse;
    if(model===full && s.confidence>.65 && reference>.72){
      learn(full,plane,at,false);
      if(coarse!==full)learn(coarse,plane,at,false)
    }
    const gap=s.lost+1;
    s.vx=.32*s.vx+.68*dx/gap;s.vy=.32*s.vy+.68*dy/gap;
    s.cx=x;s.cy=y;s.lost=0;s.previous.set(plane);
    return result(s)
  }

  // Shape-preserving Hermite interpolation in real frame time. At turns
  // and tracking losses the tangent goes to zero instead of overshooting.
  function sample(path,time){
    if(!path?.length)return null;
    const confidence=p=>clamp(p.confidence??1);
    const point=p=>({x:unit(p.x),y:unit(p.y),confidence:confidence(p)});
    let lo=0,hi=path.length-1;
    if(!Number.isFinite(time) || time<=path[0].t)return point(path[0]);
    if(time>=path[hi].t)return point(path[hi]);
    while(hi-lo>1){
      const mid=(lo+hi)>>1;
      if(path[mid].t<=time)lo=mid;else hi=mid
    }
    const a=path[lo],b=path[hi],dt=b.t-a.t,u=(time-a.t)/dt;
    function curve(k){
      const slope=(b[k]-a[k])/dt;
      if(!slope)return unit(a[k]);
      function tangent(p,q){
        if(!confidence(p))return 0;
        if(!q)return slope;
        if(!confidence(q) || p.t===q.t)return 0;
        const other=(q[k]-p[k])/(q.t-p.t);
        return slope*other>0?2*other*slope/(other+slope):0
      }
      const start=tangent(a,path[lo-1]),end=tangent(b,path[hi+1]);
      return unit(a[k]+(b[k]-a[k])*u*u*(3-2*u)+dt*u*(1-u)*((1-u)*start-u*end))
    }
    return {x:curve("x"),y:curve("y"),confidence:confidence(a)*(1-u)+confidence(b)*u}
  }
  return {create,follow,sample}
})();
