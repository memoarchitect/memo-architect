import { ic } from './icons.js';
import { cut, esc, human, plural } from './text.js';
import { CONNECT, REL, SEV } from './vocabulary.js';
import { byId, checkedReq, href, inc, kids, out } from './model.js';
import { steps } from './pages.js';
import { BOOK, STEPOF, WHERE, chGo, kindTitle, listWords, names, rels, uniq, viewFigure } from './book.js';

/* ---------- docs: one page per section, written out from the model ---------- */
export const link=e=>`<a class="xl" href="#${href(e)}">${esc(e.name)}</a>`;
export const links=a=>listWords(uniq(a).map(link));
const cap=s=>s.replace(/^./,c=>c.toUpperCase());
export const dot=s=>/[.!?]$/.test(s)?s:s+'.';
const adm=(kind,title,body)=>`<div class="adm ${kind}"><p class="admt">${esc(title)}</p><p>${body}</p></div>`;

// the sentences that say how an element relates to the rest of the model
function relProse(e,skip=/^$/){
 const g=new Map(),other=new Map();
 const add=(m,k,x)=>{if(!x||x===e)return;(m.get(k)||m.set(k,[]).get(k)).push(x)};
 for(const r of out.get(e.id)||[]){if(/succession|composes/.test(r.kind)||skip.test(r.kind))continue;const x=byId.get(r.target);if(CONNECT.test(r.kind)||r.kind==='flow')add(g,'connects to',x);else if(REL[r.kind])add(g,REL[r.kind][2],x);else add(other,human(r.kind),x)}
 for(const r of inc.get(e.id)||[]){if(/succession|composes/.test(r.kind)||skip.test(r.kind))continue;let x=byId.get(r.source);
  // a step of a flow that performs this element: say which flow it runs in
  if(r.kind==='subsets'&&x&&STEPOF.test(byId.get(x.owner)?.kind||'')){add(g,'runs as a step in',byId.get(x.owner));continue}
  if(CONNECT.test(r.kind)||r.kind==='flow')add(g,'connects to',x);else if(REL[r.kind])add(g,REL[r.kind][3],x);else add(other,human(r.kind)+' (from)',x)}
 const s=[...g].map(([v,a])=>`It ${v} ${links(a)}.`);
 return {text:s.join(' '),other};
}
const SKIPATTR=/^(behaviorKind|actionType|responsibility|shortDescription|systemBoundaryDescription|description|status|lifecycleState|sourceFolder|taskGoal|preCondition|postCondition)$/;
const NOTATION=/^(notation|obligation|earsPattern|conditionClause|systemResponse|triggerClause|featureClause|stateClause|usageType)$/;
function factsTable(e,re){const txt=(e.text||'').toLowerCase();const a=Object.entries(e.attrs||{}).filter(([k,v])=>!SKIPATTR.test(k)&&!NOTATION.test(k)&&(!re||re.test(k))&&String(v).length<220&&!(String(v).length>12&&txt.includes(String(v).toLowerCase().replace(/\.$/,''))));
 return a.length?`<table class="facts-t"><tbody>${a.slice(0,10).map(([k,v])=>`<tr><th>${esc(human(k))}</th><td>${esc(/^[a-z]+[A-Z]|^[a-z]+$/.test(v)&&!/\s/.test(v)?human(v):v)}</td></tr>`).join('')}</tbody></table>`:''}

// one element written out: heading, what it is, what it is made of, how it relates, its facts
function edoc(e,o={}){
 const ch=o.noKids?[]:kids.get(e.id)||[];const rp=relProse(e,o.skip);
 const sev=Object.entries(e.attrs||{}).find(([k])=>/^severity$/i.test(k));
 const lead=e.text&&e.text!==e.name?dot(e.text):`${e.name} is ${/^[aeiou]/i.test(human(e.kind))?'an':'a'} ${human(e.kind).toLowerCase()}.`;
 const warn=[];
 if(e.kind==='RiskControlMeasure'&&!rels(e,'out',/verifiedBy/).length)warn.push(adm('warn','No check traced','No verification case traces to this control yet.'));
 if(/requirement/i.test(e.kind+e.construct)&&e.layer==='requirements'&&e.kind!=='Need'&&!checkedReq(e))warn.push(adm('note','Not yet checked','No verification case traces to this requirement yet.'));
 return `${o.noHead?'':`<h2 id="x-${e.key}">${esc(e.name)}${e.ref?`<span class="ref">${esc(e.ref)}</span>`:''}${sev?`<span class="tag ${SEV(sev[1])}">${esc(human(sev[1]))}</span>`:''}</h2>`}
 <p>${esc(lead)}${ch.length?` It is made of ${links(ch.slice(0,12))}${ch.length>12?` and ${ch.length-12} more`:''}.`:''} ${rp.text}</p>
 ${warn.join('')}${o.noFacts?'':factsTable(e,o.facts)}
 ${rp.other.size?`<p class="also">${[...rp.other].map(([k,a])=>`<span><i>${esc(k)}</i> ${links(a)}</span>`).join('')}</p>`:''}`;
}

function hazardDoc(h){
 const chain=e=>{const seen=new Set(),res=[];let front=[e];for(let d=0;d<4;d++){const nx=[];for(const f of front)for(const x of rels(f,'out',/tracesRisk|causes|leadsTo|resultsIn/)){if(!seen.has(x.id)&&x!==e){seen.add(x.id);res.push(x);nx.push(x)}}front=nx}return res};
 const c=rels(h,'in',/tracesRisk|causes/),l=chain(h),m=rels(h,'in',/mitigates|reduces/),sev=Object.entries(h.attrs).find(([k])=>/severity/i.test(k))?.[1];
 const ctl=m.map(x=>{const v=rels(x,'out',/verifiedBy/);return `<li>${link(x)}${v.length?`, checked by ${links(v)}`:', <span class="tag md">no check traced yet</span>'}${x.text?`: ${esc(x.text.replace(/\.$/,''))}`:''}.</li>`}).join('');
 return `<h2 id="x-${h.key}">${esc(h.name)}${h.ref?`<span class="ref">${esc(h.ref)}</span>`:''}${sev?`<span class="tag ${SEV(sev)}">${esc(human(sev))}</span>`:''}</h2>
 <p>${h.text?esc(dot(h.text))+' ':''}${sev?`It is rated <b>${esc(human(sev).toLowerCase())}</b>. `:''}${c.length?`It can be caused by ${links(c)}. `:''}${l.length?`It can lead to ${listWords(l.map(link))}.`:''}</p>
 ${m.length?`<p>${m.length===1?'One risk control reduces it':`${cap(plural(m.length,'risk control'))} reduce it`}:</p><ul>${ctl}</ul>`:adm('danger','No control traced','No risk control reduces this hazard in the model yet.')}`;
}
function stepsDoc(s){const st=steps(s);return `<h2 id="x-${s.key}">${esc(s.name)}${s.attrs.scenarioKind?`<span class="tag ${s.attrs.scenarioKind==='nominal'?'lo':'md'}">${esc(human(s.attrs.scenarioKind))}</span>`:''}</h2>
 ${s.text?`<p>${esc(dot(s.text))}</p>`:''}${s.attrs.preCondition?`<p><b>Starts when</b> ${esc(s.attrs.preCondition.replace(/^./,c=>c.toLowerCase()))}</p>`:''}
 ${st.length?`<ol class="steps">${st.map(a=>`<li id="x-${a.key}"><a class="xl" href="#${href(a)}"><b>${esc(a.name)}</b></a>${a.attrs.taskGoal||a.text?`. ${esc(dot(a.attrs.taskGoal||a.text))}`:''}${(()=>{const p=rels(a,'out',/performs/);return p.length?` <span class="note">Performs ${links(p)}.</span>`:''})()}</li>`).join('')}</ol>`:'<p class="note">No steps are modelled.</p>'}
 ${s.attrs.postCondition?`<p><b>Ends with</b> ${esc(s.attrs.postCondition.replace(/^./,c=>c.toLowerCase()))}</p>`:''}`}

// what a section's page says, from what the section holds
export function sectionBody(c,s){
 if(!s.els.length)return s.draw();
 // A drawing lists what another page already writes out, and writes out only the rest.
 const here=c.sections.indexOf(s),isElsewhere=e=>{const w=WHERE.get(e.id);return w&&!(w[0]===c&&w[1]===here)};
 if(s.view?.diagram&&s.els.some(isElsewhere)){const by={};for(const e of s.els.filter(isElsewhere))(by[e.kind]=by[e.kind]||[]).push(e);
  const rest=s.els.filter(e=>!isElsewhere(e));
  return `<h2 id="in-view">In this view</h2><table class="tbl"><tbody>${Object.entries(by).map(([k,a])=>`<tr><th style="width:30%">${esc(kindTitle(k))}</th><td>${links(a)}</td></tr>`).join('')}</tbody></table>${rest.length?sectionBody0(c,{...s,els:rest}):''}`}
 return sectionBody0(c,s);
}
function sectionBody0(c,s){
 const e0=s.els[0];
 if(s.els.every(e=>e.kind==='Hazard'))return s.els.map(hazardDoc).join('');
 if(e0.kind==='OperationalWorkflow')return `${edoc(e0,{noHead:true,noKids:true,noFacts:true})}${(kids.get(e0.id)||[]).map(stepsDoc).join('')}`;
 if(s.els.every(e=>e.kind==='FunctionalFlow'))return s.els.map(f=>`${stepsDoc(f)}${(()=>{const p=relProse(f).text;return p?`<p>${p}</p>`:''})()}`).join('');
 if(e0.kind==='IntendedUse')return s.els.map(x=>`<h2 id="x-${x.key}">${esc(x.name)}${x.ref?`<span class="ref">${esc(x.ref)}</span>`:''}</h2><p>${esc(dot(x.text||x.attrs.shortDescription||''))}</p>${factsTable(x,/indication|contraindication|patientPopulation|clinicalBenefit|operationalContext|regulatoryClassification|successCriteria/)}`).join('');
 // a page about one thing and its parts: the thing is the introduction, its parts are the headings
 if(s.title===e0.name||s.one){const items=s.els.slice(1).filter(x=>x.owner===e0.id);return `${edoc(e0,{noHead:true,noKids:!items.length})}${items.map(x=>edoc(x)).join('')}`}
 return s.els.map(x=>edoc(x)).join('');
}
function sectionSummary(s){
 if(!s.els.length)return '';const ks=uniq(s.els.map(e=>e.kind));
 if(s.title===s.els[0].name||s.one)return '';
 return ks.length===1?`This page describes ${s.els.length===1?'one':s.els.length} ${(s.els.length===1?human(ks[0]):kindTitle(ks[0])).toLowerCase()}${s.els.length<=6?`: ${names(s.els)}`:''}.`:`This page describes ${s.els.length} items.`;
}

// every page in reading order, for previous and next
function pages(){const p=[{go:'overview',t:'Overview'}];for(const c of BOOK){p.push({go:chGo(c),t:c.title,c});c.sections.forEach((s,i)=>p.push({go:chGo(c,i),t:s.title,c}))}p.push({go:'appendix',t:'Appendix'});return p}
function prevNext(go){const p=pages(),i=p.findIndex(x=>x.go===go),a=p[i-1],b=p[i+1];
 return `<nav class="pn">${a?`<button data-go="${a.go}"><span class="note">← Previous</span><b>${esc(a.t)}</b></button>`:'<span></span>'}${b?`<button class="nx" data-go="${b.go}"><span class="note">Next →</span><b>${esc(b.t)}</b></button>`:''}</nav>`}
const docWrap=(go,crumb,html)=>`<div class="docwrap"><article class="doc">${crumb}${html}${prevNext(go)}</article><aside class="otp" aria-label="On this page"></aside></div>`;
const docCrumb=c=>`<div class="crumbs"><button data-go="overview" aria-label="Overview">${ic('home')}</button>›${c?`<button data-go="${chGo(c)}">${c.n}. ${esc(c.title)}</button>`:''}</div>`;

function framing(c){if(!c.stakeholders?.length&&!c.concerns?.length)return '';
 return `<div class="frame42">${c.stakeholders?.length?`<p><b>Written for</b> ${esc(listWords(c.stakeholders.map(x=>x.toLowerCase())))}.</p>`:''}${c.concerns?.length?`<p><b>Concerns it answers</b></p><ul>${c.concerns.map(k=>`<li><b>${esc(k.name)}</b>${k.ref?` <span class="ref">${esc(k.ref)}</span>`:''}${k.text?` ${esc(dot(k.text))}`:''}</li>`).join('')}</ul>`:''}</div>`}
export function chapterIndex(c){
 return docWrap(chGo(c),docCrumb(null),`<div class="eyebrow">Chapter ${c.n}</div><h1>${esc(c.title)}</h1><p class="lede">${esc(dot(c.q))}</p>${framing(c)}<p>${esc(c.lead)}</p>
 <h2 id="pages">In this chapter</h2><div class="pagelist">${c.sections.map((s,i)=>`<a href="#${chGo(c,i)}"><span class="secno">${c.n}.${i+1}</span><div><b>${esc(s.title)}</b><span>${esc(cut(s.lead||sectionSummary(s)||'',150))}</span></div>${s.els.length?`<span class="note">${s.els.length}</span>`:''}</a>`).join('')}</div>`);
}
export function sectionPage(c,i){const s=c.sections[i];if(!s)return chapterIndex(c);
 const figs=[...(s.view?.diagram&&!(s.ctx&&!s.view.diagram.authored)?[s.view]:[]),...(s.views||[])];
 return docWrap(chGo(c,i),docCrumb(c),`<div class="eyebrow">${c.n}.${i+1}</div><h1>${esc(s.title)}</h1>${s.lead?`<p class="lede">${esc(dot(s.lead))}</p>`:''}${figs.map((v,k)=>viewFigure(v,`${c.n}.${i+1}${figs.length>1?'.'+(k+1):''}`)).join('')}${!s.view?.diagram&&s.view?.doc?`<p>${esc(dot(s.view.doc))}</p>`:''}${(()=>{const t=sectionSummary(s);return t?`<p>${esc(t)}</p>`:''})()}${sectionBody(c,s)}`)}

// "On this page": the page's headings, highlighted as you read
export function onThisPage(){const box=document.querySelector('.otp');if(!box)return;const hs=[...document.querySelectorAll('.doc h2[id]')];
 if(hs.length<2){box.innerHTML='';return}
 box.innerHTML=`<p class="otpt">On this page</p><ul>${hs.map(h=>`<li><a href="#" data-to="${h.id}">${esc(h.childNodes[0].textContent)}</a></li>`).join('')}</ul>`;
 spy();}
function spy(){const box=document.querySelector('.otp');if(!box)return;const hs=[...document.querySelectorAll('.doc h2[id]')];let cur=hs[0];for(const h of hs)if(h.getBoundingClientRect().top<140)cur=h;
 box.querySelectorAll('a').forEach(a=>a.classList.toggle('on',cur&&a.dataset.to===cur.id))}
window.addEventListener('scroll',()=>requestAnimationFrame(spy),{passive:true});
