import { ic } from './icons.js';
import { esc } from './text.js';
import { CONNECT } from './vocabulary.js';
import { CHROUTE, D, E, MODELS, byId, byKey, hazards, href, icon, kids, ofKind, open, reqs, revisionLine, roots, top } from './model.js';
import { BOOK, chGo } from './book.js';

/* ---------- chrome ---------- */
export function topnav(r){
 const items=[['overview','Overview','home'],['contents','Contents','book'],[levels()[1].length?'level-1':'explore','Explore','layers'],['ask','Ask','chat']];
 const cur=r==='overview'?'overview':r==='ask'?'ask':/^(contents|appendix|ch-|views|view-|layer-|book-)/.test(r)?'contents':(levels()[1].length?'level-1':'explore');
 const nb=items.map(([h,t,i])=>`<button data-go="${h}" aria-current="${cur===h}">${ic(i)}<span>${t}</span></button>`).join('');
 document.getElementById('topnav').innerHTML=nb;document.getElementById('tabbar').innerHTML=nb;
 const sel=document.getElementById('model');
 sel.innerHTML=modelOptions();}
const modelOptions=()=>Object.values(MODELS).map(m=>`<option value="${esc(m.slug)}"${D&&m.slug===D.slug?' selected':''}>${esc(m.name)}</option>`).join('');
/* the system's levels: the top system, its subsystems, their components */
export const levels=()=>{const t=top();if(!t)return[[],[],[]];const l1=kids.get(t.id)||[];const l2=l1.flatMap(s=>kids.get(s.id)||[]);return[[t],l1,l2]};
export const LEVELS=[['System','level-0'],['Subsystems','level-1'],['Components','level-2']];
export const intended=()=>ofKind('IntendedUse')[0];
export const users=()=>ofKind('User');
const workflows=()=>E.filter(e=>/OperationalWorkflow|OperationalUseCase/.test(e.kind));
const vcases=()=>E.filter(e=>/VerificationCase|ValidationCase|TestCase/.test(e.kind));
export const regulatory=()=>E.filter(e=>e.layer==='artifacts'||/Regulat|Standard/.test(e.kind));
export const interfaces=()=>D.relationships.filter(r=>CONNECT.test(r.kind)&&byId.has(r.source)&&byId.has(r.target)&&r.source!==r.target);
export const firstAttr=re=>{for(const e of [intended(),top(),...E].filter(Boolean))for(const[k,v]of Object.entries(e.attrs||{}))if(re.test(k)&&v)return v;return''};
// the viewpoints a reader picks from, each shown only when the model has something for it
const VIEWPOINTS=[
 ['clinical','Clinical','Use, workflow and outcomes','users',()=>workflows().length+users().length+(intended()?1:0)],
 ['functional','Functional','What the system does','flow',()=>E.filter(e=>e.layer==='functional').length],
 ['architecture','Architecture','How it is structured','layers',()=>levels()[1].length],
 ['safety','Safety & risk','Hazards and controls','shield',()=>hazards().length||E.filter(e=>e.layer==='safety_risk').length],
 ['verification','Verification','How it is checked','check',()=>reqs().length+vcases().length],
 ['physical','Hardware & software','What is built','cpu',()=>E.filter(e=>e.layer==='implementation').length],
 ['regulatory','Regulatory & standards','Classification and records','file',()=>regulatory().length+(firstAttr(/regulatoryClassification|standard/i)?1:0)]];
const vpGo=id=>({architecture:'level-1',safety:hazards().length?'risks':'layer-safety_risk',verification:'checks',functional:'layer-functional',physical:'layer-implementation'})[id]||'vp-'+id;

export function side(r){
 if(!D){document.getElementById('side').innerHTML='<p class="note">No model loaded.</p>';return}
 const cur=r.startsWith('e-')?byKey.get(r.slice(2)):null,m=r.match(CHROUTE);
 const twb=(id,has,label)=>has?`<button class="tw" data-tog="${esc(id)}" aria-expanded="${!!open[id]}" aria-label="Expand ${esc(label)}">${ic('chev')}</button>`:'<span class="tw ph"></span>';
 const node=(e,d)=>`<li><div class="row">${twb(e.id,kids.has(e.id),e.name)}<button class="item" data-go="${href(e)}" aria-current="${cur===e}">${ic(icon(e))}<span>${esc(e.name)}</span></button></div>${open[e.id]&&d<6?`<ul class="tree">${(kids.get(e.id)||[]).map(c=>node(c,d+1)).join('')}</ul>`:''}</li>`;
 const lk=(h,t,lead,on)=>`<li><div class="row"><span class="tw ph"></span><button class="item" data-go="${h}" aria-current="${on}">${lead}<span>${esc(t)}</span></button></div></li>`;
 const chap=c=>{const id='ch-'+c.id,here=m&&m[1]===c.id;return `<li><div class="row">${twb(id,true,c.title)}<button class="item" data-go="${chGo(c)}" aria-current="${here&&!m[2]}"><span class="cn">${c.n}</span><span>${esc(c.title)}</span></button></div>${open[id]?`<ul class="tree secs">${c.sections.map((s,i)=>`<li><button class="item sub" data-go="${chGo(c,i)}" aria-current="${here&&+m[2]===i+1}"><span class="sn">${c.n}.${i+1}</span><span>${esc(s.title)}</span></button></li>`).join('')}</ul>`:''}</li>`};
 const t=top();
 document.getElementById('side').innerHTML=`${Object.keys(MODELS).length>1?`<div class="drawerpick"><label class="note" for="model2">Model</label><select id="model2">${modelOptions()}</select></div>`:''}
 <div class="sys">${ic(t?icon(t):'layers')}${esc(D.name)}</div>
 <div class="grp">Contents</div><ul class="tree">
  ${lk('overview','Overview','<span class="cn">0</span>',r==='overview')}
  ${BOOK.map(chap).join('')}
  ${lk('appendix','Appendix','<span class="cn">A</span>',r==='appendix')}
 </ul>
 ${t?`<details class="layers"${open.parts?' open':''}><summary class="grp">Parts</summary><ul class="tree">${roots().map(e=>node(e,0)).join('')}</ul></details>`:''}
 ${D.revision?`<p class="note rev">${esc(revisionLine())}<br>Exported ${esc(D.generatedAt.slice(0,10))} · read only</p>`:''}`;
 const dp=document.querySelector('aside details.layers');if(dp)dp.addEventListener('toggle',ev=>open.parts=ev.target.open);
}

