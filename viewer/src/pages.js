import { ic } from './icons.js';
import { cut, esc, human, plural } from './text.js';
import { KEYATTR, SEV, layerInfo, relPhrase } from './vocabulary.js';
import { D, E, byId, checkLine, checkedReq, chip, hazards, href, icon, inc, kids, ofKind, out, presentLayers, reqs, roots, top, viewKey } from './model.js';
import { LEVELS, firstAttr, intended, interfaces, levels, regulatory, users } from './chrome.js';
import { BOOK, WHERE, chGo, viewFigure, viewSection } from './book.js';
import { dot, sectionBody } from './docs.js';

/* ---------- pages ---------- */
export function empty(){return `<div class="empty"><div class="eyebrow">MEMO Viewer</div><h1>No model loaded</h1>
 <p class="lede">Export a MEMO model with <code>node viewer/export.mjs &lt;model-folder&gt;</code>, then reload this page, or open an exported file with the folder button above.</p>
 <label class="cta">Open an exported model<input type="file" id="file2" accept=".js,.json" hidden></label></div>`}

// page header shared by the overview and the level pages: breadcrumb, jump to level, title, level stepper
function levelHead(at,eyebrow,title,lede){
 const lv=levels();
 const steps=LEVELS.map(([t,h],i)=>lv[i].length?`<button class="step${i===at?' on':''}${i<at?' done':''}" data-go="${i===0?'overview':h}" aria-current="${i===at}"><i></i><span>${t}</span></button>`:'').join('');
 return `<div class="pagebar"><div class="crumbs"><button data-go="overview" aria-label="Overview">${ic('home')}</button>›<button data-go="overview">${esc(D.name)}</button>›<span>${esc(at<0?eyebrow:LEVELS[at][0]==='System'?'System overview':LEVELS[at][0])}</span></div>
 <label class="jump"><span>Jump to level</span><select id="jump" aria-label="Jump to level"><option value="">Jump to level</option>${LEVELS.map(([t,h],i)=>lv[i].length?`<option value="${i===0?'overview':h}">${t} (${lv[i].length})</option>`:'').join('')}<option value="interfaces">Interfaces (${interfaces().length})</option>${reqs().length?`<option value="layer-requirements">Requirements (${reqs().length})</option>`:''}</select></label></div>
 <div class="hero"><div><div class="eyebrow">${esc(eyebrow)}</div><h1>${esc(title)}</h1>${lede?`<p class="lede">${esc(lede)}</p>`:''}</div>${at>=0&&lv[1].length?`<div class="stepper" role="navigation" aria-label="Levels">${steps}</div>`:''}</div>`;
}

function figure(){
 const p=D.picture,[,l1]=levels();
 if(p&&p.src)return `<figure class="pic"><div class="picin"><img src="${esc(p.src)}" alt="Picture of ${esc(D.name)}">${(p.callouts||[]).map(c=>{const e=byId.get(c.element);return e?`<span class="lead" style="left:${+c.x}%;top:${+c.y}%"></span><button class="callout" style="left:${+c.x}%;top:${+c.y}%" data-go="${href(e)}">${esc(e.name)}</button>`:''}).join('')}</div></figure>`;
 // no picture: draw the system and its subsystems
 const t=top();if(!t)return '';
 return `<figure class="gen" aria-label="${esc(t.name)} and its parts"><button class="gsys" data-go="${href(t)}">${ic(icon(t))}<b>${esc(t.name)}</b></button>
  ${l1.length?`<div class="gbus"></div><div class="gparts">${l1.slice(0,8).map(s=>`<button class="gpart" data-go="${href(s)}">${ic(icon(s))}<b>${esc(s.name)}</b>${kids.has(s.id)?`<span>${plural(kids.get(s.id).length,'part')}</span>`:''}</button>`).join('')}</div>`:''}</figure>`;
}

export function overview(){
 const t=top(),iu=intended(),[,l1,l2]=levels(),us=users();
 const purpose=iu?.attrs?.clinicalBenefit||t?.text||'';
 const glance=[
  ['target','Purpose',purpose],
  ['users','Primary users',us.map(u=>u.name).join(', ')],
  ['gear','Key parts',l1.map(s=>s.name).join(', ')],
  ['shield','Intended use',iu?(iu.attrs.indication||iu.text||iu.name):''],
  ['file','Classification',firstAttr(/regulatoryClassification/i)||top()?.attrs?.safetyClass||'']].filter(g=>g[2]);

 const deeper=[['System','overview','box',1],['Subsystems','level-1','layers',l1.length],['Components','level-2','cpu',l2.length],['Interfaces','interfaces','link',interfaces().length],['Requirements','layer-requirements','clip',reqs().length]].filter(d=>d[3]);
 const next=BOOK.length?[chGo(BOOK[0]),`Start reading: Chapter 1, ${BOOK[0].title}`]:l1.length?['level-1','Next: Explore subsystems']:['level-1','Next: Explore the model'];
 return `${levelHead(0,'System overview',D.name,iu?.attrs?.shortDescription||iu?.text||t?.text||'')}
 <div class="ovgrid">${figure()}
  ${glance.length?`<section class="glance"><h2>At a glance</h2>${glance.map(([i,k,v])=>`<div class="gl"><span class="gi">${ic(i)}</span><div><b>${esc(k)}</b><p>${esc(cut(v,140))}</p></div></div>`).join('')}</section>`:''}</div>
 ${BOOK.length?`<div class="sec"><h2>Read it as a book</h2><div class="vps book4">${BOOK.map(c=>`<button class="vp" data-go="${chGo(c)}"><span class="vpn">${c.n}</span><div><b>${esc(c.title)}</b><span>${esc(c.q)}</span></div>${ic('chev','i ch')}</button>`).join('')}</div></div>`:''}
 ${booksList()}
 <div class="sec"><h2>Next: dive deeper</h2><div class="deeper">${deeper.map(([t,h,i],k)=>`<button class="dd${k===0?' on':''}" data-go="${h}">${ic(i)}<b>${t}</b>${ic('chev','i ch')}</button>`).join('')}</div></div>
 <div class="nextbar"><p class="note">Exported ${esc(D.generatedAt.slice(0,10))} · ${checkLine()} · read only</p><button class="cta" data-go="${next[0]}">${next[1]} ${ic('arrow')}</button></div>`;
}

export function levelPage(n){
 const lv=levels(),items=lv[n]||[];
 if(n===0)return overview();
 const parentOf=e=>byId.get(e.owner);
 const inside=e=>(kids.get(e.id)||[]).map(c=>c.name).join(', ');
 const card=e=>`<button class="card" data-go="${href(e)}">${ic(icon(e))}<div><b>${esc(e.name)}</b><span>${esc(cut(e.text,110)||cut(inside(e),110)||human(e.kind))}</span>${kids.has(e.id)?`<span style="margin-top:6px">${plural(kids.get(e.id).length,'part')}</span>`:''}</div></button>`;
 const body=n===1?`<div class="cards sec">${items.map(card).join('')}</div>`
  :lv[1].map(s=>{const c=kids.get(s.id)||[];return c.length?`<div class="sec"><h2><button class="link" data-go="${href(s)}">${esc(s.name)}</button> <span class="note">${c.length}</span></h2><div class="cards">${c.map(card).join('')}</div></div>`:''}).join('');
 const nx=n===1&&lv[2].length?['level-2','Next: Explore components']:['interfaces','Next: See the interfaces'];
 return `${levelHead(n,LEVELS[n][0],n===1?`${plural(items.length,'subsystem')}`:`${plural(items.length,'component')}`,n===1?`The main parts of ${top().name}. Pick one to see what it is made of and how it connects.`:`Every component, grouped by the subsystem it belongs to.`)}
 ${body}<div class="nextbar"><span></span><button class="cta" data-go="${nx[0]}">${nx[1]} ${ic('arrow')}</button></div>`;
}

export function interfacesPage(){
 const it=interfaces(),lv=levels(),sub=new Map();
 for(const s of lv[1]){const walk=e=>{sub.set(e.id,s);(kids.get(e.id)||[]).forEach(walk)};walk(s)}
 const groups={};for(const r of it){const a=byId.get(r.source),b=byId.get(r.target);const k=sub.get(a.id)&&sub.get(b.id)&&sub.get(a.id)!==sub.get(b.id)?'Between subsystems':'Inside a subsystem';(groups[k]=groups[k]||[]).push([r,a,b])}
 return `${levelHead(-1,'Interfaces',plural(it.length,'interface'),'What connects to what. Each row reads from the sender to the receiver.')}
 ${Object.entries(groups).sort().map(([k,a])=>`<div class="sec"><h2>${k} <span class="note">${a.length}</span></h2><div class="list">${a.map(([r,x,y])=>`<div class="li ifc"><div class="t"><b>${esc(human(r.name||'')||human(r.kind))}</b><div class="chips">${chip(x)}${ic('arrow')}${chip(y)}</div></div></div>`).join('')}</div></div>`).join('')||'<p class="note sec">No interfaces are modelled.</p>'}`;
}

// order a scenario's steps by its "first … then …" successions
export function steps(s){const c=kids.get(s.id)||[];const ids=new Set(c.map(x=>x.id)),nx=new Map(),hasIn=new Set();
 for(const x of c)for(const r of out.get(x.id)||[])if(r.kind==='succession'&&ids.has(r.target)){nx.set(x.id,r.target);hasIn.add(r.target)}
 let cur=c.find(x=>!hasIn.has(x.id)),res=[],seen=new Set();while(cur&&!seen.has(cur.id)){res.push(cur);seen.add(cur.id);cur=byId.get(nx.get(cur.id))}
 return res.concat(c.filter(x=>!seen.has(x.id)))}

export function clinical(){
 const iu=intended(),us=users(),wf=E.filter(e=>e.kind==='OperationalWorkflow'),uc=ofKind('OperationalUseCase');
 const facts=iu?[['Indication','indication'],['Patients','patientPopulation'],['Benefit','clinicalBenefit'],['Where','operationalContext'],['Not for','contraindication']].filter(([,k])=>iu.attrs[k]):[];
 return `${levelHead(-1,'Viewpoint · Clinical','Clinical use','Who uses it, for what, and how a procedure runs.')}
 ${iu?`<section class="panel sec"><h3>${ic('shield')}Intended use</h3><p style="font-size:17px">${esc(iu.text||iu.name)}</p><div class="facts">${facts.map(([t,k])=>`<div class="fact"><span>${t}</span><b>${esc(iu.attrs[k])}</b></div>`).join('')}</div></section>`:''}
 ${us.length?`<div class="sec"><h2>Who uses it</h2><div class="chips">${us.map(chip).join('')}</div></div>`:''}
 ${uc.length?`<div class="sec"><h2>What they do with it</h2><div class="list">${uc.map(u=>`<button class="li" data-go="${href(u)}">${ic('users')}<div class="t"><b>${esc(u.name)}</b><span>${esc(u.attrs.useCaseStatement||u.attrs.goalStatement||u.text||'')}</span></div>${ic('chev')}</button>`).join('')}</div></div>`:''}
 ${wf.map(w=>`<div class="sec"><h2>${esc(w.name)}</h2>${(kids.get(w.id)||[]).map(s=>{const st=steps(s);return `<section class="flowcard"><div class="fh"><b>${esc(s.name)}</b>${s.attrs.scenarioKind?`<span class="tag ${s.attrs.scenarioKind==='nominal'?'lo':'md'}">${esc(human(s.attrs.scenarioKind))}</span>`:''}</div>${s.attrs.preCondition?`<p class="note">Starts when: ${esc(s.attrs.preCondition)}</p>`:''}
  <ol class="flow">${st.map((a,i)=>`<li><button data-go="${href(a)}"><span class="num">${i+1}</span><b>${esc(a.name)}</b>${a.attrs.taskGoal?`<span>${esc(a.attrs.taskGoal)}</span>`:''}</button></li>`).join('')}</ol>${s.attrs.postCondition?`<p class="note">Ends with: ${esc(s.attrs.postCondition)}</p>`:''}</section>`}).join('')||'<p class="note">No steps are modelled.</p>'}</div>`).join('')}`;
}

export function regulatoryPage(){
 const cls=firstAttr(/regulatoryClassification/i),std=[...new Set(E.flatMap(e=>Object.entries(e.attrs||{}).filter(([k])=>/standardReference|regulationReference|electricalStandard/i.test(k)).map(([,v])=>v)))].filter(v=>!/\//.test(v));
 const r=regulatory();
 return `${levelHead(-1,'Viewpoint · Regulatory','Regulatory & standards','How the device is classified, the standards the model cites, and its records.')}
 ${cls?`<section class="panel sec"><h3>${ic('file')}Classification</h3><p style="font-size:17px">${esc(cls)}</p></section>`:''}
 ${std.length?`<div class="sec"><h2>Standards cited</h2><div class="chips">${std.map(s=>`<span class="chip">${esc(s)}</span>`).join('')}</div></div>`:''}
 ${r.length?`<div class="sec"><h2>Records</h2><div class="list">${r.map(e=>row(e,false)).join('')}</div></div>`:''}`;
}

export function explore(){
 const r=roots();
 return `<div class="eyebrow">Explore</div><h1>Structure</h1><p class="lede">The top-level parts of the model. Pick one to see what it does, what it is made of and how it relates to the rest.</p>
 <div class="cards sec">${r.map(e=>`<button class="card" data-go="${href(e)}">${ic(icon(e))}<div><b>${esc(e.name)}</b><span>${esc(cut(e.text)||human(e.kind))}</span>${kids.has(e.id)?`<span style="margin-top:6px">${plural(kids.get(e.id).length,'part')}</span>`:''}</div></button>`).join('')}</div>`;
}

function crumbs(e){const a=[];let p=e;while(p){a.unshift(p);p=byId.get(p.owner)}
 return `<div class="crumbs"><button data-go="layer-${esc(e.layer)}">${esc(layerInfo(e.layer).t)}</button>›${a.map((x,i)=>i<a.length-1?`<button data-go="${href(x)}">${esc(x.name)}</button>›`:`<span>${esc(x.name)}</span>`).join(' ')}</div>`}

export function element(e){
 if(!e)return explore();
 const groups=new Map();
 const addG=(phrase,other)=>{if(!groups.has(phrase))groups.set(phrase,new Set());groups.get(phrase).add(other)};
 for(const r of out.get(e.id)||[])addG(relPhrase(r.kind,true),byId.get(r.target));
 for(const r of inc.get(e.id)||[])addG(relPhrase(r.kind,false),byId.get(r.source));
 const ch=kids.get(e.id)||[];
 const attrs=Object.entries(e.attrs||{});
 const key=attrs.filter(([k])=>KEYATTR.test(k)&&k!=='responsibility').slice(0,8);
 const sev=attrs.find(([k])=>/severity/i.test(k));
 const parent=byId.get(e.owner);
 return `${crumbs(e)}<div class="eyebrow">${esc(human(e.kind))}${e.ref?` · ${esc(e.ref)}`:''}</div><h1>${esc(e.name)}</h1>
 ${e.text?`<p class="lede">${esc(e.text)}</p>`:''}
 ${key.length?`<div class="facts">${key.map(([k,v])=>`<div class="fact"><span>${esc(human(k))}</span><b>${/severity/i.test(k)?`<span class="tag ${SEV(v)}">${esc(human(v))}</span>`:esc(cut(human(v),120))}</b></div>`).join('')}</div>`:''}
 <div class="grid2"><div class="col">
  ${ch.length?`<section><h2 style="margin:4px 0 12px">Made of</h2><div class="cards">${ch.map(c=>`<button class="card" data-go="${href(c)}">${ic(icon(c))}<div><b>${esc(c.name)}</b><span>${esc(cut(c.text,90)||human(c.kind))}</span></div></button>`).join('')}</div></section>`:''}
  ${groups.size?`<section class="panel"><h3>${ic('net')}How it relates</h3>${[...groups].map(([ph,set])=>`<div class="rel"><span>${esc(ph)}</span><div class="chips">${[...set].map(chip).join('')}</div></div>`).join('')}</section>`:''}
  ${!ch.length&&!groups.size?`<p class="note" style="margin-top:6px">Nothing is inside this element and nothing in the model relates to it yet.</p>`:''}
 </div><div class="col">
  ${WHERE.has(e.id)?(([c,i])=>`<section class="panel"><h3>${ic('book')}Read about it in</h3><button class="chip" data-go="${chGo(c,i)}-x${e.key}">${ic(c.icon)}${c.n}.${i+1} ${esc(c.sections[i].title)}</button><p class="note" style="margin-top:8px">Chapter ${c.n}: ${esc(c.title)}</p></section>`)(WHERE.get(e.id)):''}
  ${parent?`<section class="panel"><h3>${ic('layers')}Part of</h3><div class="chips">${chip(parent)}</div>${(kids.get(parent.id)||[]).length>1?`<p class="note" style="margin-top:10px">Alongside: ${(kids.get(parent.id)).filter(x=>x!==e).slice(0,8).map(x=>esc(x.name)).join(', ')}</p>`:''}</section>`:''}
  <section class="panel"><h3>${ic(layerInfo(e.layer).i)}${esc(layerInfo(e.layer).t)}</h3><p class="note">${esc(layerInfo(e.layer).s)}. ${plural(E.filter(x=>x.layer===e.layer).length,'element')} in this layer.</p><div style="margin-top:10px"><button class="ghost" data-go="layer-${esc(e.layer)}">See the layer ${ic('arrow')}</button></div></section>
  ${D.views.filter(v=>v.elements.includes(e.id)).length?`<section class="panel"><h3>${ic('grid')}Shown in</h3><div class="chips">${D.views.map(v=>v.elements.includes(e.id)?`<button class="chip" data-go="view-${viewKey(v)}">${ic('grid')}${esc(human(v.name))}</button>`:'').join('')}</div></section>`:''}
 </div></div>
 <details class="eng"><summary>Engineering details</summary><dl><dt>Element</dt><dd>${esc(e.id)}</dd><dt>Kind</dt><dd>${esc(e.kind)} (${esc(e.construct)}${e.def?' definition':''})</dd><dt>Source file</dt><dd>${esc(e.file)}</dd>${attrs.map(([k,v])=>`<dt>${esc(human(k))}</dt><dd>${esc(v)}</dd>`).join('')}</dl></details>`;
}

const row=(e,hide)=>`<button class="li" data-go="${href(e)}" data-q="${esc((e.name+' '+e.ref+' '+(e.text||'')).toLowerCase())}"${hide?' hidden data-extra':''}>${ic(icon(e))}<div class="t"><b>${esc(e.name)}${e.ref?`<span class="ref">${esc(e.ref)}</span>`:''}</b>${e.text?`<span>${esc(cut(e.text,150))}</span>`:''}</div>${ic('chev')}</button>`;
export function layer(k){
 const els=E.filter(e=>e.layer===k),L=layerInfo(k),by={};
 for(const e of els)(by[e.kind]=by[e.kind]||[]).push(e);
 const groups=Object.entries(by).sort((a,b)=>b[1].length-a[1].length);
 return `<div class="eyebrow">Layer</div><h1>${esc(L.t)}</h1><p class="lede">${esc(L.s)}. ${plural(els.length,'element')} of ${plural(groups.length,'kind')}.</p>
 ${els.length>12?`<label class="filter">${ic('search')}<input id="lfilter" placeholder="Filter ${esc(L.t.toLowerCase())}" autocomplete="off" aria-label="Filter this layer"></label>`:''}
 ${groups.length>1?`<div class="chips" style="margin-top:14px">${groups.map(([kd,a])=>`<a class="chip" href="#layer-${esc(k)}" data-jump="k-${esc(kd)}">${esc(human(kd))} <span class="note">${a.length}</span></a>`).join('')}</div>`:''}
 <div id="lgroups">${groups.map(([kd,a])=>`<div class="sec lg" id="k-${esc(kd)}"><h2>${esc(human(kd))} <span class="note">${a.length}</span></h2><div class="list">${a.map((e,i)=>row(e,i>=10)).join('')}</div>${a.length>10?`<button class="ghost more" data-showall>Show all ${a.length}</button>`:''}</div>`).join('')}</div>
 <p class="note" id="lnone" hidden style="margin-top:20px">Nothing in this layer matches.</p>`;
}

export function viewsPage(){
 const vp=new Map((D.viewpoints||[]).map(v=>[v.id,v]));const by={};
 D.views.forEach((v,i)=>(by[v.viewpoint||'']=by[v.viewpoint||'']||[]).push([v,i]));
 return `<div class="eyebrow">Viewpoints</div><h1>Look at the model one way at a time</h1><p class="lede">Each layer answers one question. The model's own views each select what one review needs.</p>
 <div class="sec"><h2>By layer</h2><div class="cards">${presentLayers().map(([k,n])=>`<button class="card" data-go="layer-${esc(k)}">${ic(layerInfo(k).i)}<div><b>${esc(layerInfo(k).t)}</b><span>${esc(layerInfo(k).s)} · ${n}</span></div></button>`).join('')}
  ${hazards().length?`<button class="card" data-go="risks">${ic('shield')}<div><b>Risk chains</b><span>From cause to harm, with the controls</span></div></button>`:''}
  ${reqs().length?`<button class="card" data-go="checks">${ic('check')}<div><b>Verification coverage</b><span>Which requirements have a check</span></div></button>`:''}</div></div>
 ${D.views.length?`<div class="sec"><h2>The model's views</h2>${Object.entries(by).map(([p,a])=>`<h3 style="margin:18px 0 10px">${esc(human(vp.get(p)?.name||p||'Other views').replace(/ viewpoint$/i,''))}</h3><div class="list">${a.map(([v,i])=>`<button class="li" data-go="view-${viewKey(v)}">${ic('grid')}<div class="t"><b>${esc(human(v.name))}</b><span>${esc(v.description||human(v.diagramKind||v.kind)+' view')} · ${plural(v.elements.length,'element')}</span></div>${ic('chev')}</button>`).join('')}</div>`).join('')}</div>`:'<p class="note sec">This model defines no views of its own.</p>'}`;
}

// What an old link meets when the model no longer has what it names.
export const missing=what=>`<div class="eyebrow">Not in this model</div><h1>${what} isn’t here</h1><p class="lede">It may have been removed or given a new ID since the link was made, or it belongs to another model.</p><div class="chips"><button class="chip" data-go="contents">${ic('book')}Contents</button><button class="chip" data-go="overview">${ic('home')}Overview</button></div>`;
/* the project's own books: each page shows one view the author chose, in the author's order */
const bookPages=b=>b.chapters.flatMap(c=>{const p=(D.viewpoints||[]).find(x=>x.id===c.viewpoint);
 return c.views.map(ref=>({chapter:human(p?.name||c.viewpoint).replace(/ viewpoint$/i,''),intro:p?.purpose||p?.description||'',view:D.views.find(v=>v.ref===ref)})).filter(x=>x.view)});
export const booksList=()=>D.books?.length?`<div class="sec"><h2>Books by the project</h2><div class="list">${D.books.map(b=>{const n=bookPages(b).length;return `<button class="li" data-go="book-${esc(b.id)}">${ic('book')}<div class="t"><b>${esc(b.title)}</b><span>${plural(b.chapters.length,'chapter')} · ${plural(n,'view')}</span></div>${ic('chev')}</button>`}).join('')}</div></div>`:'';
export function authoredBook(r){
 const b=(D.books||[]).find(x=>r==='book-'+x.id||(r.startsWith('book-'+x.id+'.')&&/^\d+$/.test(r.slice(x.id.length+6))));if(!b)return missing('That book');
 const ps=bookPages(b),at=r==='book-'+b.id?0:+r.slice(b.id.length+6),go=i=>`book-${esc(b.id)}${i?'.'+i:''}`,x=ps[at-1];
 const step=(i,cls,label)=>`<button${cls} data-go="${go(i)}"><span class="note">${label}</span><b>${esc(i?human(ps[i-1].view.name):b.title)}</b></button>`;
 const nav=`<nav class="pn">${at?step(at-1,'','← Previous'):'<span></span>'}${at<ps.length?step(at+1,' class="nx"','Next →'):''}</nav>`;
 const crumb=`<div class="crumbs"><button data-go="contents">Contents</button>›${at?`<button data-go="${go(0)}">${esc(b.title)}</button>›<span>${esc(x?.chapter||'')}</span>`:`<span>${esc(b.title)}</span>`}</div>`;
 if(at&&!x)return missing('That page');
 if(!at){let n=0;const by=new Map();for(const p of ps){n++;(by.get(p.chapter)||by.set(p.chapter,{intro:p.intro,a:[]}).get(p.chapter)).a.push([p,n])}
  const extra=(t,s)=>s?`<h2>${t}</h2>${s.split(/\n{2,}/).map(q=>`<p>${esc(q.replace(/\*\*|\[|\]\([^)]*\)/g,''))}</p>`).join('')}`:'';
  return `<div class="docwrap"><article class="doc">${crumb}<div class="eyebrow">Book</div><h1>${esc(b.title)}</h1>${[...by].map(([t,{intro,a}])=>`<h2>${esc(t)}</h2>${intro?`<p>${esc(dot(intro))}</p>`:''}<div class="pagelist">${a.map(([p,i])=>`<a href="#${go(i)}"><span class="secno">${i}</span><div><b>${esc(human(p.view.name))}</b><span>${esc(cut(p.view.description||'',150))}</span></div></a>`).join('')}</div>`).join('')}${extra('Glossary',b.glossary)}${extra('References',b.references)}${nav}</article></div>`}
 const s=viewSection(x.view),c={sections:[s]};
 return `<div class="docwrap"><article class="doc">${crumb}<div class="eyebrow">${esc(x.chapter)} · ${at} of ${ps.length}</div><h1>${esc(human(x.view.name))}</h1>${x.view.description?`<p class="lede">${esc(dot(x.view.description))}</p>`:''}${x.view.diagram?viewFigure(x.view):x.view.doc?`<p>${esc(dot(x.view.doc))}</p>`:''}${s?sectionBody(c,s):'<p class="note">This view selects no elements.</p>'}${nav}</article></div>`;
}
export function view(k){
 const v=D.views.find(x=>viewKey(x)===k);if(!v)return missing('That view');
 const els=v.elements.map(id=>byId.get(id)).filter(Boolean),by={};
 for(const e of els)(by[e.kind]=by[e.kind]||[]).push(e);
 return `<div class="crumbs"><button data-go="views">Viewpoints</button>›<span>${esc(human(v.name))}</span></div><div class="eyebrow">${esc(human(v.diagramKind||v.kind))} view</div><h1>${esc(human(v.name))}</h1>${v.description?`<p class="lede">${esc(v.description)}</p>`:''}
 ${v.diagram?viewFigure(v):v.doc?`<p>${esc(dot(v.doc))}</p>`:''}
 ${Object.entries(by).map(([k,a])=>`<div class="sec"><h2>${esc(human(k))} <span class="note">${a.length}</span></h2><div class="chips">${a.map(chip).join('')}</div></div>`).join('')||'<p class="note sec">This view selects no elements.</p>'}`;
}

export function risks(){
 const hz=hazards();if(!hz.length)return `<h1>No hazards</h1><p class="lede">This model has no hazards yet.</p>`;
 const rel=(id,dir,kinds)=>((dir==='out'?out:inc).get(id)||[]).filter(r=>kinds.test(r.kind)).map(r=>byId.get(dir==='out'?r.target:r.source));
 const chain=e=>{const seen=new Set(),res=[];let front=[e];for(let d=0;d<4;d++){const nx=[];for(const f of front)for(const x of rel(f.id,'out',/tracesRisk|causes|leadsTo|resultsIn/)){if(!seen.has(x.id)&&x!==e){seen.add(x.id);res.push(x);nx.push(x)}}front=nx}return res};
 const sev=e=>Object.entries(e.attrs).find(([k])=>/severity/i.test(k))?.[1]||'';
 return `<div class="eyebrow">Viewpoint · Risk</div><h1>${plural(hz.length,'hazard')}, ${plural(ofKind('RiskControlMeasure').length,'control')}</h1><p class="lede">Each hazard reads from what causes it, to what it can lead to, to how the design reduces it and how that was checked.</p>
 <div class="list sec">${hz.map(h=>{const c=rel(h.id,'in',/tracesRisk|causes/),l=chain(h),m=rel(h.id,'in',/mitigates|reduces/),s=sev(h);
  return `<article class="risk"><div class="top">${s?`<span class="tag ${SEV(s)}">${esc(human(s))}</span>`:''}<h3><button data-go="${href(h)}" style="text-align:left">${esc(h.name)}</button></h3><span class="note">${esc(h.ref)}</span></div>${h.text?`<p class="note" style="font-size:15px">${esc(h.text)}</p>`:''}
  ${c.length?`<div class="rel"><span>Comes from</span><div class="chips">${c.map(chip).join('')}</div></div>`:''}
  ${l.length?`<div class="rel"><span>Can lead to</span><div class="chips">${l.map(chip).join('')}</div></div>`:''}
  ${m.length?`<div class="rel"><span>Reduced by</span><div class="list">${m.map(x=>{const v=rel(x.id,'out',/verifiedBy/);return `<div>${chip(x)}${v.length?` <span class="note">checked by</span> ${v.map(chip).join(' ')}`:` <span class="tag md">no check traced</span>`}</div>`}).join('')}</div></div>`:'<div class="rel"><span>Reduced by</span><div><span class="tag hi">no control traced</span></div></div>'}</article>`}).join('')}</div>`;
}

export function checks(){
 const rq=reqs(),ok=rq.filter(checkedReq);if(!rq.length)return `<h1>No requirements</h1>`;
 const by={};for(const r of rq)(by[r.kind]=by[r.kind]||[]).push(r);
 const cases=E.filter(e=>/VerificationCase|ValidationCase|TestCase/.test(e.kind));
 return `<div class="eyebrow">Viewpoint · Verification</div><h1>${ok.length} of ${rq.length} requirements have a check</h1><p class="lede">A requirement counts as checked when a verification case traces to it. ${plural(cases.length,'verification or validation case')} in the model.</p>
 <div class="sec">${Object.entries(by).map(([k,a])=>{const n=a.filter(checkedReq).length;return `<div class="bar"><b>${esc(human(k))}</b><div class="track"><i style="width:${n/a.length*100}%;background:var(--grn)"></i></div><span>${n}/${a.length}</span></div>`}).join('')}</div>
 ${rq.length-ok.length?`<div class="sec"><h2>Not yet checked</h2><div class="list">${rq.filter(r=>!checkedReq(r)).map((e,i)=>row(e,i>=10)).join('')}</div>${rq.length-ok.length>10?`<button class="ghost more" data-showall>Show all ${rq.length-ok.length}</button>`:''}</div>`:''}`;
}
