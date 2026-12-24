// Loads any GLB/glTF (incl. meshopt-compressed) into the {j,acc} shape used by glb.mjs
import {NodeIO} from '@gltf-transform/core'; import {ALL_EXTENSIONS} from '@gltf-transform/extensions'; import {MeshoptDecoder} from 'meshoptimizer';
await MeshoptDecoder.ready; const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder});
export async function loadAny(f){const d=await io.read(f);const r=d.getRoot();const nodes=r.listNodes();const ni=new Map(nodes.map((n,i)=>[n,i]));const accs=r.listAccessors();const ai=new Map(accs.map((a,i)=>[a,i]));
 const j={nodes:nodes.map(n=>({name:n.getName(),translation:n.getTranslation(),rotation:n.getRotation(),scale:n.getScale(),children:n.listChildren().map(c=>ni.get(c))})),
  skins:r.listSkins().map(s=>({joints:s.listJoints().map(x=>ni.get(x))})),
  animations:r.listAnimations().map(a=>{const ss=a.listSamplers();return{name:a.getName(),samplers:ss.map(s=>({input:ai.get(s.getInput()),output:ai.get(s.getOutput()),interpolation:s.getInterpolation()})),channels:a.listChannels().map(c=>({sampler:ss.indexOf(c.getSampler()),target:{node:ni.get(c.getTargetNode()),path:c.getTargetPath()}}))}})};
 const acc=i=>{const a=accs[i],n=a.getElementSize(),o=new Float64Array(a.getCount()*n),e=[];for(let k=0;k<a.getCount();k++){a.getElement(k,e);for(let c=0;c<n;c++)o[k*n+c]=e[c]}return o};return{j,acc}}
