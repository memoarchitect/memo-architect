import { ic } from './icons.js';
import { esc, plural } from './text.js';
import { LAYER, LAYERS, layerInfo } from './vocabulary.js';
import { buildBook } from './book.js';
import { showCanvasModel } from './canvas.js';

/* ---------- state ---------- */
export const store={get(k){try{return localStorage.getItem(k)}catch(e){return null}},set(k,v){try{localStorage.setItem(k,v)}catch(e){}}};
export const MODELS=window.MEMO_MODELS||{};
export let D=null,E=[],byId=new Map(),byKey=new Map(),kids=new Map(),out=new Map(),inc=new Map(),open={},thread=[];

export function load(slug){
 D=MODELS[slug]||Object.values(MODELS)[0]||null;thread=[];open={};
 if(!D)return;
 store.set('mv-model',D.slug);
 E=D.elements.filter(e=>e.construct!=='view'&&e.construct!=='viewpoint'&&!/^(ModelMethodBinding|MemoViewpointCategory|MemoViewpoint)$/.test(e.kind)&&e.layer!=='methodology');
 E.forEach(e=>{e.key=e.key||e.id.replace(/[^\w.-]+/g,'.');e.name=nice(e.name)});
 byId=new Map(E.map(e=>[e.id,e]));byKey=new Map(E.map(e=>[e.key,e]));kids=new Map();out=new Map();inc=new Map();
 for(const e of E)if(e.owner&&byId.has(e.owner))(kids.get(e.owner)||kids.set(e.owner,[]).get(e.owner)).push(e);
 for(const r of D.relationships){if(!byId.has(r.source)||!byId.has(r.target))continue;
  (out.get(r.source)||out.set(r.source,[]).get(r.source)).push(r);(inc.get(r.target)||inc.set(r.target,[]).get(r.target)).push(r)}
 computeRoots();buildBook();showCanvasModel(D);
}
// the structure tree: top-level elements that contain others, plus systems; systems first, then by layer
export const isSys=e=>/^(System|SystemOfSystems)$/.test(e.kind);
const LORDER=['logical','implementation','realization','functional','operational'];
const lrank=l=>{const i=LORDER.indexOf(l);return i<0?LORDER.length+LAYERS.findIndex(([k])=>k===l):i};
let ROOTS=[];
export const roots=()=>ROOTS;
function computeRoots(){ROOTS=E.filter(e=>!e.owner&&(kids.has(e.id)||isSys(e))&&!['core','unknown'].includes(e.layer))
 .sort((a,b)=>(isSys(b)&&kids.has(b.id))-(isSys(a)&&kids.has(a.id))||lrank(a.layer)-lrank(b.layer)||(kids.get(b.id)||[]).length-(kids.get(a.id)||[]).length)}
// identifiers such as gpcaDevice or GpcaPumpSystem read as words; names with spaces, acronyms or underscores stay as written
const nice=n=>/\s|_|[A-Z]{2}/.test(n)||!/[a-z][A-Z]/.test(n)?n:n.replace(/([a-z0-9])([A-Z])/g,'$1 $2').toLowerCase().replace(/^./,c=>c.toUpperCase());
export const ofKind=k=>E.filter(e=>e.kind===k);
export const href=e=>`e-${e.key}`;
export const viewKey=v=>String(v.ref||v.id).replace(/[^\w.-]+/g,'.');
export const CHROUTE=/^ch-([a-z]+)(?:-(\d+))?(?:-x([\w.-]+))?$/;
// Exports before memo-viewer/2 always said 0 and 0, so their counts are not shown.
export const checkLine=()=>{const c=D.validation;if(D.format==='memo-viewer/1'||!c)return 'model check: not recorded in this export';
 return `model check: ${plural(c.errors,'error')}, ${plural(c.warnings,'warning')}${c.infos?`, ${plural(c.infos,'note')}`:''}`};
export const revisionLine=()=>D.revision?`Revision ${D.revision.content}${D.revision.commit?` · commit ${D.revision.commit}`:''}`:'';
export const icon=e=>layerInfo(e.layer).i;
export const chip=e=>`<button class="chip" data-go="${href(e)}">${ic(icon(e))}${esc(e.name)}</button>`;
export const presentLayers=()=>{const c={};for(const e of E)c[e.layer]=(c[e.layer]||0)+1;return LAYERS.filter(([k])=>c[k]).map(([k])=>[k,c[k]]).concat(Object.keys(c).filter(k=>!LAYER[k]).map(k=>[k,c[k]]))};
export const top=()=>roots()[0];
export const reqs=()=>E.filter(e=>e.layer==='requirements'&&/requirement/i.test(e.construct+e.kind));
export const checkedReq=r=>(out.get(r.id)||[]).some(x=>x.kind==='verifiedBy')||(inc.get(r.id)||[]).some(x=>/verif|validat/i.test(x.kind));
export const hazards=()=>ofKind('Hazard');

