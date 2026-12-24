// Minimal glTF/GLB reader + FK helpers used by the asset tools.
import fs from 'fs'; import path from 'path';
const CT={5120:Int8Array,5121:Uint8Array,5122:Int16Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array};
const NC={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16};
export function load(f){
  const b=fs.readFileSync(f); let j,bin=[];
  if(b.readUInt32LE(0)===0x46546C67){const l=b.readUInt32LE(12);j=JSON.parse(b.subarray(20,20+l));bin=[b.subarray(20+l+8)];}
  else{j=JSON.parse(b);bin=j.buffers.map(x=>fs.readFileSync(path.join(path.dirname(f),decodeURIComponent(x.uri))));}
  const acc=i=>{const a=j.accessors[i],bv=j.bufferViews[a.bufferView],T=CT[a.componentType],n=NC[a.type];
    const buf=bin[bv.buffer||0];const off=buf.byteOffset+(bv.byteOffset||0)+(a.byteOffset||0);const st=bv.byteStride||n*T.BYTES_PER_ELEMENT;
    const out=new Float64Array(a.count*n);const dv=new DataView(buf.buffer);
    const g={5120:'getInt8',5121:'getUint8',5122:'getInt16',5123:'getUint16',5125:'getUint32',5126:'getFloat32'}[a.componentType];
    const nm=a.normalized?{5120:127,5121:255,5122:32767,5123:65535}[a.componentType]:1;
    for(let k=0;k<a.count;k++)for(let c=0;c<n;c++)out[k*n+c]=dv[g](off+k*st+c*T.BYTES_PER_ELEMENT,true)/nm;return out;};
  return {j,acc};
}
export const qmul=(a,b)=>[a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];
export const qrot=(q,v)=>{const[x,y,z,w]=q,[a,b,c]=v;const tx=2*(y*c-z*b),ty=2*(z*a-x*c),tz=2*(x*b-y*a);return[a+w*tx+y*tz-z*ty,b+w*ty+z*tx-x*tz,c+w*tz+x*ty-y*tx];};
export const qslerp=(a,b,t)=>{let d=a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3],s=1;if(d<0){d=-d;s=-1}let x,y;if(d>0.9995){x=1-t;y=t*s}else{const o=Math.acos(d),si=Math.sin(o);x=Math.sin((1-t)*o)/si;y=s*Math.sin(t*o)/si}const r=[0,1,2,3].map(i=>x*a[i]+y*b[i]);const l=Math.hypot(...r);return r.map(v=>v/l)};
export function skeleton(g){ // -> {names,parent,rest:[{t,r}]} in parent-first order
  const {j}=g;const par=new Array(j.nodes.length).fill(-1);j.nodes.forEach((n,i)=>(n.children||[]).forEach(c=>par[c]=i));
  const js=new Set(j.skins[0].joints);const order=[];const visit=i=>{if(js.has(i))order.push(i);(j.nodes[i].children||[]).forEach(visit)};
  j.nodes.forEach((n,i)=>{if(par[i]<0)visit(i)});
  const idx=new Map(order.map((n,i)=>[n,i]));
  return {order,names:order.map(i=>j.nodes[i].name),parent:order.map(i=>idx.has(par[i])?idx.get(par[i]):-1),
    rest:order.map(i=>({t:j.nodes[i].translation||[0,0,0],r:j.nodes[i].rotation||[0,0,0,1],s:j.nodes[i].scale||[1,1,1]})),
    armature:order.map(i=>par[i]).filter(p=>p>=0&&!js.has(p)).map(p=>j.nodes[p])[0]};
}
export function fk(sk,T,R){const P=[],Q=[];for(let i=0;i<sk.names.length;i++){const p=sk.parent[i];if(p<0){P[i]=T[i];Q[i]=R[i]}else{const v=qrot(Q[p],T[i]);P[i]=[P[p][0]+v[0],P[p][1]+v[1],P[p][2]+v[2]];Q[i]=qmul(Q[p],R[i])}}return{P,Q}}
