import { ic } from './icons.js';
import { esc, human } from './text.js';
import { layerInfo } from './vocabulary.js';
import { D, E, href, icon, roots } from './model.js';
import { MAXD } from './diagram-max.js';

/* search */
export const dlg=document.getElementById('search'),sq=document.getElementById('sq'),sres=document.getElementById('sres');
let sel=0;
function drawS(){if(!D)return;const q=sq.value.toLowerCase().trim();
 const r=(q?E.filter(e=>q.split(/\s+/).every(w=>(e.name+' '+e.kind+' '+e.ref+' '+(e.text||'')).toLowerCase().includes(w))).sort((a,b)=>(b.name.toLowerCase().includes(q))-(a.name.toLowerCase().includes(q))):roots()).slice(0,14);
 sel=Math.min(sel,Math.max(r.length-1,0));
 sres.innerHTML=r.length?r.map((e,i)=>`<button data-go="${href(e)}" class="${i===sel?'sel':''}">${ic(icon(e))}<span><b>${esc(e.name)}</b><small>${esc(human(e.kind))} · ${esc(layerInfo(e.layer).t)}${e.ref?' · '+esc(e.ref):''}</small></span></button>`).join(''):'<p class="note" style="padding:12px">Nothing found.</p>'}
function openS(){if(!D)return;sq.value='';sel=0;drawS();dlg.showModal();sq.focus()}
export function installSearch(){
document.getElementById('openSearch').onclick=openS;
document.getElementById('sclose').onclick=()=>dlg.close();
sq.addEventListener('input',()=>{sel=0;drawS()});
sq.addEventListener('keydown',ev=>{const b=sres.querySelectorAll('button');if(ev.key==='ArrowDown'){sel=Math.min(sel+1,b.length-1);drawS();ev.preventDefault()}if(ev.key==='ArrowUp'){sel=Math.max(sel-1,0);drawS();ev.preventDefault()}if(ev.key==='Enter'&&b[sel])b[sel].click()});
document.addEventListener('keydown',ev=>{if(ev.key==='/'&&!MAXD&&!/INPUT|SELECT/.test(ev.target.tagName)){ev.preventDefault();openS()}});
}
