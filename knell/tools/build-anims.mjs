// Bakes CC0 humanoid clips (Quaternius UAL + Mesh2Motion) into one compact binary:
// 30fps int16 quaternions, pelvis translation, foot contacts and root motion derived from the planted foot.
// usage: node tools/build-anims.mjs <mesh2motion-app/static/assets/human> <ranger.gltf> <out dir>
import fs from 'fs'; import path from 'path';
import {load,skeleton,fk,qslerp,qrot,qmul} from './glb.mjs';
import {loadAny} from './glbload.mjs';
const [src,ranger,out]=process.argv.slice(2);
const CLIPS=JSON.parse(fs.readFileSync(new URL('./clips.json',import.meta.url)));
const FPS=30;
const base=skeleton(await loadAny(path.join(src,'skeleton.glb')));
const rs=skeleton(load(ranger));
const drop=n=>/leaf/.test(n);
const names=base.names.filter(n=>!drop(n));
const bi=names.map(n=>base.names.indexOf(n));
const rn=n=>rs.names.indexOf(n==='head'?'Head':n);
const parent=names.map((n,i)=>{const p=base.parent[bi[i]];return p<0?-1:names.indexOf(base.names[p])});
const rest=names.map(n=>rs.rest[rn(n)]);
const sk={names,parent,rest};
const I=n=>names.indexOf(n);
const legR=(()=>{const f=(s,h)=>{const w=fk(s,s.rest.map(x=>x.t),s.rest.map(x=>x.r));return w.P[s.names.indexOf('pelvis')][1]};return f(sk)/f(base)})();
const meta={fps:FPS,bones:names,parent,restT:rest.map(r=>r.t.map(v=>+v.toFixed(6))),restR:rest.map(r=>r.r.map(v=>+v.toFixed(6))),clips:{}};
const chunks=[];let off=0;const push=ta=>{const b=Buffer.from(ta.buffer,ta.byteOffset,ta.byteLength);const o=off;chunks.push(b);off+=b.length;const pad=(4-off%4)%4;if(pad){chunks.push(Buffer.alloc(pad));off+=pad}return o};
const smooth=(a,k)=>{const n=a.length,o=a.slice();for(let i=0;i<n;i++){let s=0,w=0;for(let d=-k;d<=k;d++){const j=i+d;if(j<0||j>=n)continue;const ww=k+1-Math.abs(d);s+=a[j]*ww;w+=ww}o[i]=s/w}return o};
for(const [id,c] of Object.entries(CLIPS)){
  const g=await loadAny(path.join(src,'animations',c.file+'.glb'));const a=g.j.animations[0];
  const tr={};let dur=0;for(const ch of a.channels){const nn=g.j.nodes[ch.target.node].name;const s=a.samplers[ch.sampler];const t=g.acc(s.input),v=g.acc(s.output);dur=Math.max(dur,t[t.length-1]);(tr[nn]??={})[ch.target.path]={t,v,step:s.interpolation==='STEP'};}
  const samp=(k,t,n)=>{const T=k.t;let i=0;while(i<T.length-2&&T[i+1]<=t)i++;const t0=T[i],t1=T[Math.min(i+1,T.length-1)];let u=t1>t0?Math.min(1,Math.max(0,(t-t0)/(t1-t0))):0;if(k.step)u=0;const A=[...k.v.slice(i*n,i*n+n)],j=Math.min(i+1,T.length-1),B=[...k.v.slice(j*n,j*n+n)];return n===4?qslerp(A,B,u):A.map((x,q)=>x+(B[q]-x)*u)};
  const N=Math.max(2,Math.round(dur*FPS)+1);
  const rot=new Int16Array(N*names.length*4),pel=new Float32Array(N*3),root=[],feet={l:[],r:[]};
  for(let f=0;f<N;f++){const t=Math.min(dur,f/FPS);
    const T=rest.map(r=>r.t),R=names.map((n,i)=>{const k=tr[n]?.rotation;return k?samp(k,t,4):base.rest[bi[i]].r});
    const rt=tr.root?.translation?samp(tr.root.translation,t,3):[0,0,0];const pt=tr.pelvis?.translation?samp(tr.pelvis.translation,t,3):base.rest[base.names.indexOf('pelvis')].t;
    const rr=tr.root?.rotation?samp(tr.root.rotation,t,4):[0,0,0,1];
    // pelvis is stored in armature space with root yaw folded in; root itself stays identity.
    const p=pt.map(v=>v*legR);root.push([rt[0]*legR,rt[1]*legR,rt[2]*legR]);
    const pw=qrot(rr,p);const pq=qmul(rr,R[I('pelvis')]);R[I('root')]=[0,0,0,1];R[I('pelvis')]=pq;pel.set([pw[0],pw[1]+rt[1]*legR,pw[2]],f*3);
    R.forEach((q,i)=>{for(let k=0;k<4;k++)rot[(f*names.length+i)*4+k]=Math.round(q[k]*32767)});
    T[I('pelvis')]=[pw[0],pw[1]+rt[1]*legR,pw[2]];
    const w=fk(sk,T,R);for(const s of['l','r']){const b=w.P[I('ball_'+s)],an=w.P[I('foot_'+s)];feet[s].push({b,an})}
  }
  // contacts from ball/ankle height and planar speed
  const h=s=>feet[s].map(x=>Math.min(x.b[1],x.an[1]-0.071));
  const H={l:h('l'),r:h('r')};const minH=Math.min(...H.l,...H.r);
  const cw={l:[],r:[]};for(const s of['l','r'])for(let f=0;f<N;f++)cw[s].push(Math.exp(-Math.max(0,H[s][f]-minH-0.012)/0.018));
  const rmx=new Array(N).fill(0),rmz=new Array(N).fill(0);
  const rootMoves=Math.max(...root.map(r=>Math.hypot(r[0]-root[0][0],r[2]-root[0][2])))>0.05;
  let vx=new Array(N).fill(null),vz=new Array(N).fill(null);
  for(let f=0;f<N;f++){let sx=0,sz=0,sw=0;const f0=Math.max(0,f-1),f1=Math.min(N-1,f+1);
    for(const s of['l','r']){const w=Math.min(cw[s][f0],cw[s][f],cw[s][f1])**2;const a0=feet[s][f0],a1=feet[s][f1];
      // follow whichever of ball / heel is lower
      const heel=a0.an[1]-0.071<a0.b[1]-0.01;const p0=heel?a0.an:a0.b,p1=heel?a1.an:a1.b;
      const dt=(f1-f0)/FPS;let dx=(p1[0]-p0[0])/dt,dz=(p1[2]-p0[2])/dt;if(rootMoves){dx+=(root[f1][0]-root[f0][0])/dt;dz+=(root[f1][2]-root[f0][2])/dt}
      sx+=-dx*w;sz+=-dz*w;sw+=w}
    if(sw>0.12){vx[f]=sx/sw;vz[f]=sz/sw}}
  const fill=a=>{const idx=a.map((v,i)=>v===null?-1:i).filter(i=>i>=0);if(!idx.length)return a.map(()=>0);return a.map((v,i)=>{if(v!==null)return v;const p=[...idx].reverse().find(k=>k<i),n=idx.find(k=>k>i);if(p===undefined)return a[n];if(n===undefined)return a[p];return a[p]+(a[n]-a[p])*(i-p)/(n-p)})};
  vx=smooth(fill(vx),1);vz=smooth(fill(vz),1);
  if(c.noRm){vx.fill(0);vz.fill(0)}
  for(let f=1;f<N;f++){rmx[f]=rmx[f-1]+(vx[f]+vx[f-1])/2/FPS;rmz[f]=rmz[f-1]+(vz[f]+vz[f-1])/2/FPS}
  if(rootMoves&&!c.derive){for(let f=0;f<N;f++){rmx[f]=root[f][0]-root[0][0];rmz[f]=root[f][2]-root[0][2]}}
  // loops: constant-velocity root motion avoids surging; the foot lock absorbs the remainder
  const rm=new Float32Array(N*2);for(let f=0;f<N;f++){rm[f*2]=rmx[f];rm[f*2+1]=rmz[f]}
  const con=new Uint8Array(N);for(let f=0;f<N;f++)con[f]=(cw.l[f]>0.45?1:0)|(cw.r[f]>0.45?2:0);
  // phase origin: first frame where the left foot lands
  let ph=0;for(let f=0;f<N-1;f++){const p=(f-1+N-1)%(N-1);if((con[f]&1)&&!(con[p]&1)){ph=f/(N-1);break}}
  const d=N>1?(N-1)/FPS:0;const spd=Math.hypot(rmx[N-1],rmz[N-1])/d;
  meta.clips[id]={n:N,dur:+d.toFixed(4),loop:!!c.loop,rot:push(rot),pel:push(pel),rm:push(rm),con:push(con),phase:+ph.toFixed(3),speed:+spd.toFixed(3),rmEnd:[+rmx[N-1].toFixed(3),+rmz[N-1].toFixed(3)],minH:+minH.toFixed(3),authoredRm:rootMoves};
}
fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'anims.bin'),Buffer.concat(chunks));fs.writeFileSync(path.join(out,'anims.json'),JSON.stringify(meta));
console.log('clips',Object.keys(meta.clips).length,'bytes',off);
for(const [k,c] of Object.entries(meta.clips))console.log(k.padEnd(22),'dur',c.dur.toFixed(2),'spd',c.speed.toFixed(2),'rm',c.rmEnd.join(','),'ph',c.phase,'minH',c.minH,c.authoredRm?'ROOT':'');
