import { ic } from './icons.js';
import { cut, esc, human, plural } from './text.js';
import { KEYATTR, SEV, layerInfo, relPhrase } from './vocabulary.js';
import { D, E, byId, checkedReq, chip, href, icon, inc, isSys, kids, out, presentLayers, reqs, roots, top, viewKey } from './model.js';
import { firstAttr, interfaces } from './chrome.js';
import { booksList, steps } from './pages.js';
import { dot, link, links } from './docs.js';

/* ---------- the book: every viewpoint is a chapter, built from the model ---------- */
// plain titles for element kinds when they head a section
const KINDTITLE={User:'Users',UseContext:'Where it is used',OperationalEntity:'Things around it',OperationalUseCase:'Use cases',OperationalCapability:'Capabilities',UseError:'Use errors',
 ReasonablyForeseeableMisuse:'Foreseeable misuse',SystemFunction:'Functions',ComponentFunction:'Component functions',FunctionalFlow:'Functional flows',StateMachine:'Modes and states',ModeConfiguration:'Mode settings',
 Contract:'Contracts',TimingConstraint:'Timing limits',BehaviorProperty:'Behaviour properties',InterfaceItem:'Data and signals exchanged',DataInterface:'Data interfaces',PhysicalInterface:'Physical interfaces',
 Need:'Needs',Requirement:'Requirements',SecurityRequirement:'Security requirements',SystemConstant:'System constants',NotificationSpec:'Notifications and alarms',
 Hazard:'Hazards',RiskControlMeasure:'Risk controls',Risk:'Risk estimates',ResidualRisk:'Residual risk',OverallResidualRiskEvaluation:'Overall residual risk',RiskMatrix:'Risk matrix',
 Benefit:'Benefits',SafetyRelatedCharacteristic:'Safety-related characteristics',FMEAWorksheet:'Failure modes and effects',FaultTree:'Fault trees',
 CybersecurityAsset:'Assets to protect',TrustBoundary:'Trust boundaries',Threat:'Threats',Vulnerability:'Vulnerabilities',CyberHazard:'Cyber hazards',CyberRisk:'Cyber risks',CyberMitigation:'Protections',
 VerificationCase:'Verification cases',ValidationCase:'Validation cases',RegulatedDevice:'Regulated device records',MarkdownDocumentSource:'Documents',
 ProcessingNode:'Processors',ActionUsage:'Actions',OperativeScenario:'Scenarios',OperativeAction:'Actions',LogicalInterface:'Logical interfaces',HardwareAssembly:'Hardware assemblies',MemoryDevice:'Memory',RuntimeEnvironment:'Runtime environments',SoftwareDeploymentUnit:'Deployable software'};
export const kindTitle=k=>KINDTITLE[k]||human(k).replace(/([^aeiou])y$/,'$1ies').replace(/([^s])$/,'$1s');
export const rels=(e,dir,re)=>((dir==='out'?out:inc).get(e.id)||[]).filter(r=>re.test(r.kind)).map(r=>byId.get(dir==='out'?r.target:r.source)).filter(Boolean);
export const uniq=a=>[...new Set(a)];
export const listWords=a=>a.length<2?(a[0]||''):a.slice(0,-1).join(', ')+' and '+a[a.length-1];
export const names=a=>listWords(a.map(e=>e.name));

// one element as a book entry: name, ID, its text, key facts, what it is made of and how it relates
function entry(e,o={}){
 const attrs=Object.entries(e.attrs||{});
 const sev=attrs.find(([k])=>/^severity/i.test(k));
 const facts=attrs.filter(([k])=>(o.facts||KEYATTR).test(k)&&!/^severity$|responsibility|status$/i.test(k)).slice(0,5);
 const groups=new Map(),add=(p,x)=>{if(!x||x===e)return;if(!groups.has(p))groups.set(p,new Set());groups.get(p).add(x)};
 for(const r of out.get(e.id)||[])if(!/succession|composes/.test(r.kind))add(relPhrase(r.kind,true),byId.get(r.target));
 for(const r of inc.get(e.id)||[])if(!/succession|composes/.test(r.kind))add(relPhrase(r.kind,false),byId.get(r.source));
 const ch=o.noKids?[]:kids.get(e.id)||[];
 return `<article class="entry" id="x-${e.key}"${o.hide?' hidden data-extra':''}><h3><button data-go="${href(e)}">${esc(e.name)}</button>${e.ref?`<span class="ref">${esc(e.ref)}</span>`:''}${sev?`<span class="tag ${SEV(sev[1])}">${esc(human(sev[1]))}</span>`:''}</h3>
  ${e.text&&e.text!==e.name?`<p>${esc(e.text)}</p>`:''}
  ${facts.length?`<p class="efacts">${facts.map(([k,v])=>`<span><i>${esc(human(k))}</i> ${esc(cut(human(v),140))}</span>`).join('')}</p>`:''}
  ${ch.length?`<div class="erel"><span>Made of</span><div class="chips">${ch.slice(0,12).map(chip).join('')}${ch.length>12?`<span class="note">and ${ch.length-12} more</span>`:''}</div></div>`:''}
  ${[...groups].slice(0,o.maxRel||4).map(([p,s])=>`<div class="erel"><span>${esc(p)}</span><div class="chips">${[...s].slice(0,10).map(chip).join('')}</div></div>`).join('')}</article>`;
}
const entries=(a,o)=>`${a.map((e,i)=>entry(e,{...o,hide:i>=10})).join('')}${a.length>10?`<button class="ghost more" data-showall>Show all ${a.length}</button>`:''}`;

function hazardCard(h){
 const chain=e=>{const seen=new Set(),res=[];let front=[e];for(let d=0;d<4;d++){const nx=[];for(const f of front)for(const x of rels(f,'out',/tracesRisk|causes|leadsTo|resultsIn/)){if(!seen.has(x.id)&&x!==e){seen.add(x.id);res.push(x);nx.push(x)}}front=nx}return res};
 const c=rels(h,'in',/tracesRisk|causes/),l=chain(h),m=rels(h,'in',/mitigates|reduces/),s=Object.entries(h.attrs).find(([k])=>/severity/i.test(k))?.[1]||'';
 return `<article class="risk" id="x-${h.key}"><div class="top">${s?`<span class="tag ${SEV(s)}">${esc(human(s))}</span>`:''}<h3><button data-go="${href(h)}" style="text-align:left">${esc(h.name)}</button></h3><span class="note">${esc(h.ref)}</span></div>${h.text?`<p class="note" style="font-size:15px">${esc(h.text)}</p>`:''}
  ${c.length?`<div class="rel"><span>Comes from</span><div class="chips">${c.map(chip).join('')}</div></div>`:''}
  ${l.length?`<div class="rel"><span>Can lead to</span><div class="chips">${l.map(chip).join('')}</div></div>`:''}
  ${m.length?`<div class="rel"><span>Reduced by</span><div class="list">${m.map(x=>{const v=rels(x,'out',/verifiedBy/);return `<div>${chip(x)}${v.length?` <span class="note">checked by</span> ${v.map(chip).join(' ')}`:` <span class="tag md">no check traced</span>`}</div>`}).join('')}</div></div>`:'<div class="rel"><span>Reduced by</span><div><span class="tag hi">no control traced</span></div></div>'}</article>`;
}
function flowCard(s){const st=steps(s);return `<section class="flowcard" id="x-${s.key}"><div class="fh"><b><button class="link" data-go="${href(s)}">${esc(s.name)}</button></b>${s.attrs.scenarioKind?`<span class="tag ${s.attrs.scenarioKind==='nominal'?'lo':'md'}">${esc(human(s.attrs.scenarioKind))}</span>`:''}</div>${s.attrs.preCondition?`<p class="note">Starts when: ${esc(s.attrs.preCondition)}</p>`:''}
 <ol class="flow">${st.map((a,i)=>`<li><button data-go="${href(a)}"><span class="num">${i+1}</span><b>${esc(a.name)}</b>${a.attrs.taskGoal||a.text?`<span>${esc(a.attrs.taskGoal||a.text)}</span>`:''}</button></li>`).join('')}</ol>${s.attrs.postCondition?`<p class="note">Ends with: ${esc(s.attrs.postCondition)}</p>`:''}</section>`}

// a section: a title, a lead sentence, the elements it covers, and how to draw them
const S=(title,els,lead,draw,refs)=>({title,els,lead,draw:draw||(()=>entries(els)),refs:refs||[]});
const byKindIn=(pool,k)=>pool.filter(e=>e.kind===k);

// an architecture description: each chapter is one viewpoint, in the order a reviewer reads it.
// `has` says which elements a chapter may claim; an element appears in the first chapter that claims it.
const SWKIND=/Software|SOUP|DataInterface|RuntimeEnvironment|DeploymentUnit/;
const inLayer=(...l)=>e=>l.includes(e.layer);
// the roots of a part tree inside a pool, each with every part below it
function trees(pool,take){
 const rs=take(pool.filter(e=>e.layer==='implementation'&&kids.has(e.id)&&!(e.owner&&pool.includes(byId.get(e.owner)))));
 return rs.map(r=>{const all=[];const walk=x=>{(kids.get(x.id)||[]).forEach(c=>{all.push(c);walk(c)})};walk(r);take(all);const c=kids.get(r.id)||[];
  return S(r.name,[r,...all],r.text||`${plural(c.length,'part')}: ${names(c.slice(0,6))}${c.length>6?' and more':''}.`)});
}
// a context diagram: who and what is outside the boundary, and what is inside it
function contextDiagram(t,people,things){
 const box=(a,cls)=>a.map(e=>`<a class="xl ${cls}" href="#${href(e)}">${esc(e.name)}</a>`).join('');
 const l1=kids.get(t.id)||[];
 return `<div class="ctx c${1+!!people.length+!!things.length}" role="img" aria-label="Context diagram of ${esc(t.name)}">
  ${people.length?`<div class="ctxcol"><span class="ctxh">Users</span>${box(people,'ctxp')}</div>`:''}
  <div class="ctxsys"><span class="ctxh">System boundary</span><a class="xl ctxt" href="#${href(t)}">${esc(t.name)}</a>${l1.length?`<div class="ctxin">${box(l1,'ctxs')}</div>`:''}</div>
  ${things.length?`<div class="ctxcol"><span class="ctxh">Around it</span>${box(things,'ctxe')}</div>`:''}</div>`;
}
const CHAPTERS=[
 {id:'context',title:'System context',q:'What the system is, who uses it, where, and what lies outside its boundary',icon:'target',
  has:e=>/^(IntendedUse|User|UseContext|OperationalEntity|Stakeholder|StakeholderConcern|Concern)$/.test(e.kind),
  build(pool,take){const t=top(),iu=take(byKindIn(pool,'IntendedUse')),us=take(pool.filter(e=>/^(User|Stakeholder)$/.test(e.kind))),env=take(byKindIn(pool,'UseContext')),ext=take(byKindIn(pool,'OperationalEntity'));
   const bd=t&&(t.attrs.systemBoundaryDescription||t.attrs.boundaryDescription);
   const lead=[t&&`${t.name}${t.text&&t.text!==t.name?` — ${t.text.replace(/\.$/,'').replace(/^./,c=>c.toLowerCase())}`:''}.`,
    iu[0]&&`It is intended for ${(iu[0].attrs.indication||iu[0].text||iu[0].name).replace(/\.$/,'').replace(/^./,c=>c.toLowerCase())}.`,us.length&&`It is used by ${names(us)}.`].filter(Boolean).join(' ');
   return {lead,sections:[
    t&&S('System boundary',[],bd||`What is inside ${t.name}, and who and what is outside it.`,()=>`${contextDiagram(t,us,[...env,...ext])}
     ${bd?'':t.text?`<p>${esc(dot(t.text))}</p>`:''}${(kids.get(t.id)||[]).length?`<p>Inside the boundary: ${links(kids.get(t.id))}.</p>`:''}${us.length||ext.length?`<p>Outside it: ${links([...us,...ext])}.</p>`:''}
     <p class="note">The parts inside are described in the Logical architecture chapter.</p>`,[t]),
    iu.length&&S('Intended use',iu),
    us.length&&S('Users and stakeholders',us,`${plural(us.length,'kind')} of user.`),
    env.length&&S('Use environment',env,'Where it is used, and the conditions it must work in.'),
    ext.length&&S('External systems and entities',ext,'The people, equipment and systems around it that it works with.')]}}},
 {id:'clinical',title:'Clinical use cases',q:'What people set out to do with it, and how a procedure runs step by step',icon:'users',
  has:inLayer('operational','human-factors','human_factors'),
  build(pool,take){const uc=take(byKindIn(pool,'OperationalUseCase')),cap=take(byKindIn(pool,'OperationalCapability')),wf=take(byKindIn(pool,'OperationalWorkflow'));
   take(pool.filter(e=>/OperativeScenario|OperativeAction|ActionUsage/.test(e.kind)&&e.owner&&byId.has(e.owner)));const ue=take(byKindIn(pool,'UseError'));
   return {lead:[uc.length&&`${plural(uc.length,'use case')}: ${names(uc)}.`,wf.length&&`${plural(wf.length,'workflow')} describe${wf.length===1?'s':''} how the work runs.`].filter(Boolean).join(' '),sections:[
    uc.length&&S('Use cases',uc,'What people set out to do with it.'),
    cap.length&&S('Capabilities',cap,'What it makes possible.'),
    ...wf.map(w=>S(w.name,[w],w.text||`${plural((kids.get(w.id)||[]).length,'scenario')}, step by step.`)),
    ue.length&&S('Use errors',ue,'Mistakes a user could make, found in usability analysis.')]}}},
 {id:'requirements',title:'Requirements',q:'Needs, and the requirements that come from them',icon:'clip',has:inLayer('requirements'),
  build(pool,take){const nd=take(byKindIn(pool,'Need')),rq=take(byKindIn(pool,'Requirement'));
   const byType={};for(const r of rq)(byType[r.attrs.requirementType||'']=byType[r.attrs.requirementType||'']||[]).push(r);
   const typed=Object.entries(byType);
   return {lead:`${plural(nd.length,'need')} and ${plural(rq.length,'requirement')}. ${rq.filter(checkedReq).length} of the requirements have a check.`,sections:[
    nd.length&&S('Needs',nd,'What users and stakeholders need, in their words.'),
    ...typed.map(([t,a])=>S(typed.length>1&&t?`${human(t)} requirements`:'Requirements',a))]}}},
 {id:'functional',title:'Functional view',q:'The functions it performs, the order they run in, and its modes',icon:'flow',has:inLayer('functional'),
  build(pool,take){const fn=take(pool.filter(e=>/SystemFunction|ComponentFunction/.test(e.kind)&&!/SystemFunction|ComponentFunction|FunctionalFlow/.test(byId.get(e.owner)?.kind||''))),
   sub=take(pool.filter(e=>/SystemFunction|ComponentFunction|ActionUsage/.test(e.kind)&&e.owner&&pool.includes(byId.get(e.owner)))),fl=take(byKindIn(pool,'FunctionalFlow')),sm=take(byKindIn(pool,'StateMachine'));
   return {lead:fn.length?`The model names ${plural(fn.length,'top-level function')}${sub.length?`, broken down into ${plural(sub.length,'step')}`:''}.`:'',sections:[
    fn.length&&S('Functions',fn),
    fl.length&&S('Functional flows',fl,'Each flow is the order its functions run in.'),
    ...sm.map(m=>{const st=take(pool.filter(e=>{let p=byId.get(e.owner);while(p){if(p===m)return true;p=byId.get(p.owner)}return false}));return S(m.name,[m,...st],`${plural(st.length,'state')} and the transitions between them.`)})]}}},
 {id:'architecture',title:'Logical architecture',q:'Its subsystems, their components, and the interfaces between them',icon:'layers',
  has:e=>e.layer==='logical'||e.kind==='InterfaceItem',
  build(pool,take){const t=top(),l1=t?kids.get(t.id)||[]:[];if(t)take([t]);
   const secs=l1.map(s=>{const c=take([s,...(kids.get(s.id)||[])]).slice(1);return S(s.name,[s,...c],s.text||(c.length?`${plural(c.length,'component')}: ${names(c)}.`:human(s.kind)))});
   const it=interfaces().filter(r=>byId.get(r.source).layer==='logical');const ind=D.relationships.filter(r=>r.kind==='independentOf'&&byId.has(r.source)&&byId.has(r.target));
   const others=take(pool.filter(e=>!e.owner&&isSys(e)&&e!==t));others.forEach(o=>take(kids.get(o.id)||[]));
   const items=take(byKindIn(pool,'InterfaceItem'));
   return {lead:t?`${t.name} is made of ${plural(l1.length,'subsystem')}: ${names(l1)}.${it.length?` ${plural(it.length,'interface')} connect them.`:''}`:'',sections:[...secs,
    it.length&&S('Interfaces',[],`${plural(it.length,'interface')}, read from sender to receiver.`,()=>`<table class="tbl"><thead><tr><th>Interface</th><th>From</th><th>To</th></tr></thead><tbody>${it.map(r=>`<tr><td>${esc(human(r.name||'')||human(r.kind))}</td><td>${link(byId.get(r.source))}</td><td>${link(byId.get(r.target))}</td></tr>`).join('')}</tbody></table>`),
    items.length&&S('Data and signals exchanged',items,'What flows across the interfaces.'),
    ind.length&&S('Independence',[],'Parts declared independent of each other, so one failure cannot take out both.',()=>`<ul>${ind.map(r=>`<li>${link(byId.get(r.source))} is independent of ${link(byId.get(r.target))}.</li>`).join('')}</ul>`),
    ...others.map(o=>S(o.name,[o],o.text||''))]}}},
 {id:'software',title:'Software architecture',q:'The software items, third-party software, and where the software runs',icon:'gear',
  has:e=>/implementation|realization/.test(e.layer)&&SWKIND.test(e.kind),
  build(pool,take){const secs=trees(pool,take),di=take(byKindIn(pool,'DataInterface')),dep=take(pool.filter(e=>e.layer==='realization'));
   const all=pool,soup=all.filter(e=>/SOUP/.test(e.kind)),cls=uniq(all.map(e=>e.attrs.safetyClass||e.attrs.softwareSafetyClass).filter(Boolean));
   return {lead:[secs.length&&`The software is organised as ${names(secs.map(s=>s.els[0]))}, with ${plural(all.filter(e=>/implementation/.test(e.layer)).length-secs.length,'software item')}.`,
    cls.length&&`Software safety class: ${listWords(cls)}.`,soup.length&&`${plural(soup.length,'item')} ${soup.length===1?'is':'are'} third-party software (SOUP).`].filter(Boolean).join(' '),sections:[...secs,
    soup.length&&S('Third-party software (SOUP)',[],'Software from others, each with the version and the reason it is trusted.',()=>`<table class="tbl"><thead><tr><th>Item</th><th>Version</th><th>Supplier</th></tr></thead><tbody>${soup.map(e=>`<tr><td>${link(e)}</td><td>${esc(e.attrs.version||e.attrs.soupVersion||'—')}</td><td>${esc(e.attrs.manufacturer||e.attrs.supplier||e.attrs.vendor||'—')}</td></tr>`).join('')}</tbody></table>`),
    di.length&&S('Data interfaces',di,'The data the software exchanges.'),
    dep.length&&S('Deployment',dep.filter(e=>!e.owner||!dep.includes(byId.get(e.owner))),'What is deployed, and the runtime it runs on.')]}}},
 {id:'hardware',title:'Hardware architecture',q:'The assemblies, sensors, actuators and electronics that are built',icon:'cpu',
  has:inLayer('implementation','realization'),
  build(pool,take){const secs=trees(pool,take),pi=take(byKindIn(pool,'PhysicalInterface')),cpu=take(pool.filter(e=>e.layer==='realization'));
   const n=k=>pool.filter(e=>k.test(e.kind)).length,cnt=[[/Sensor/,'sensor'],[/Actuator/,'actuator'],[/Electronic/,'electronic component']].map(([k,w])=>n(k)&&plural(n(k),w)).filter(Boolean);
   return {lead:[secs.length&&`The hardware is built as ${names(secs.map(s=>s.els[0]))}.`,cnt.length&&`It includes ${listWords(cnt)}.`].filter(Boolean).join(' '),sections:[...secs,
    pi.length&&S('Physical interfaces',pi,'Connectors, cables and mechanical joins.'),
    cpu.length&&S('Computing hardware',cpu.filter(e=>!e.owner||!cpu.includes(byId.get(e.owner))),'The processors and memory the software runs on.')]}}},
 {id:'safety',title:'Risk management',q:'Hazards, what causes them, and how the design reduces them',icon:'shield',has:inLayer('safety_risk'),
  build(pool,take){const hz=take(byKindIn(pool,'Hazard')),chain=take(pool.filter(e=>/HazardCause|HazardousSituation|Harm|SequenceOfEvents/.test(e.kind)));
   const rc=take(byKindIn(pool,'RiskControlMeasure')),rk=take(pool.filter(e=>/^(Risk|ResidualRisk|OverallResidualRiskEvaluation)$/.test(e.kind)));
   const fmea=take(pool.filter(e=>/^FMEA|^Failure|DetectionMethod/.test(e.kind))),ft=take(pool.filter(e=>/FaultTree|MinimalCutSet/.test(e.kind)));
   const unchecked=rc.filter(x=>!rels(x,'out',/verifiedBy/).length).length;
   return {lead:hz.length?`${plural(hz.length,'hazard')} ${hz.length===1?'is':'are'} analysed, and ${plural(rc.length,'risk control')} reduce${rc.length===1?'s':''} them. ${unchecked?`${unchecked} of the controls ${unchecked===1?'has':'have'} no check traced yet.`:'Every control has a check.'}`:'',sections:[
    hz.length&&S('Hazards',hz,'Each reads from cause, to hazard, to what it can lead to, to the controls and their checks.',null,chain),
    rc.length&&S('Risk controls',rc),
    rk.length&&S('Risk estimates',rk),
    fmea.length&&S('Failure modes and effects',fmea),
    ft.length&&S('Fault trees',ft)]}}},
 {id:'cyber',title:'Cybersecurity',q:'Assets, trust boundaries, threats and the protections against them',icon:'lock',has:inLayer('cybersecurity'),
  build(pool,take){const order=['CybersecurityAsset','TrustBoundary','Threat','Vulnerability','CyberHazard','CyberRisk','CyberMitigation','SecurityRequirement'];
   const g=order.map(k=>[k,take(byKindIn(pool,k))]).filter(([,a])=>a.length);const th=pool.filter(e=>e.kind==='Threat').length,mi=pool.filter(e=>e.kind==='CyberMitigation').length;
   return {lead:th?`${plural(th,'threat')} ${th===1?'is':'are'} analysed${mi?`, with ${plural(mi,'protection')}`:''}.`:'',sections:g.map(([k,a])=>S(kindTitle(k),a))}}},
 {id:'verification',title:'Verification & validation',q:'The checks, and which requirements and controls they cover',icon:'check',has:inLayer('verification_validation'),
  build(pool,take){const rq=reqs(),ok=rq.filter(checkedReq),vc=take(byKindIn(pool,'VerificationCase')),va=take(byKindIn(pool,'ValidationCase'));const by={};for(const r of rq)(by[r.kind]=by[r.kind]||[]).push(r);
   const miss=rq.filter(r=>!checkedReq(r));
   return {lead:rq.length?`${ok.length} of ${plural(rq.length,'requirement')} have a check. The model holds ${plural(vc.length,'verification case')}${va.length?` and ${plural(va.length,'validation case')}`:''}.`:'',sections:[
    rq.length&&S('Coverage',[],'A requirement counts as checked when a verification case traces to it.',()=>Object.entries(by).map(([k,a])=>{const n=a.filter(checkedReq).length;return `<div class="bar"><b>${esc(kindTitle(k))}</b><div class="track"><i style="width:${n/a.length*100}%;background:var(--grn)"></i></div><span>${n}/${a.length}</span></div>`}).join('')),
    vc.length&&S('Verification cases',vc,'Did we build it right: each case checks a requirement or a risk control.'),
    va.length&&S('Validation cases',va,'Did we build the right thing: each case checks it meets the users’ needs.'),
    miss.length&&S('Not yet checked',[],`${plural(miss.length,'requirement')} with no check traced.`,()=>`<table class="tbl"><thead><tr><th>ID</th><th>Requirement</th></tr></thead><tbody>${miss.map(e=>`<tr><td><span class="ref">${esc(e.ref)}</span></td><td>${link(e)}${e.text&&e.text!==e.name?`<br><span class="note">${esc(cut(e.text,160))}</span>`:''}</td></tr>`).join('')}</tbody></table>`)]}}},
 {id:'regulatory',title:'Regulatory & records',q:'How it is classified, the standards cited, and its records',icon:'file',has:inLayer('artifacts'),
  build(pool,take){const cls=firstAttr(/regulatoryClassification/i),std=uniq(E.flatMap(e=>Object.entries(e.attrs||{}).filter(([k])=>/standardReference|regulationReference/i.test(k)).map(([,v])=>v)));
   return {lead:cls?`Classification: ${cls}`:'',sections:[
    (cls||std.length)&&S('Classification and standards',[],'',()=>`${cls?`<p class="bodytext">${esc(cls)}</p>`:''}${std.length?`<div class="chips" style="margin-top:12px">${std.map(s=>`<span class="chip">${esc(s)}</span>`).join('')}</div>`:''}`)]}}}];

export let BOOK=[],WHERE=new Map(),BOOKSRC='built-in';
// the book as the model defines it: each viewpoint the project orders is a chapter,
// A view's drawing: its saved layout, or the export's placement when the view saves none
function wrapText(t,max){const w=String(t).split(/\s+/),out=[];let cur='';for(const x of w){if((cur+' '+x).trim().length>max&&cur){out.push(cur);cur=x}else cur=(cur+' '+x).trim()}if(cur)out.push(cur);return out.length>2?[out[0],out.slice(1).join(' ').slice(0,max-1)+'…']:out}
function diagramSvg(g){
 const at=id=>{const e=byId.get(id);return e?`#${href(e)}`:null};
 const box=n=>{const a=n.el&&at(n.el),k=n.kind?human(n.kind):'';let body;
  if(n.role==='section')body=`<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="6" style="fill:var(--soft);stroke:var(--line)" stroke-width="1"/>`;
  else if(n.role==='lifeline'){const cx=n.x+n.w/2,hh=Math.min(64,n.h),lines=wrapText(n.label,Math.floor((n.w-24)/7.3));
   body=`<line x1="${cx}" y1="${n.y+hh}" x2="${cx}" y2="${n.y+n.h}" style="stroke:var(--shade)" stroke-width="1.3" stroke-dasharray="6 5"/><rect class="box" x="${n.x+8}" y="${n.y}" width="${n.w-16}" height="${hh}" rx="9" style="fill:var(--card);stroke:var(--blue)" stroke-width="1.3"/>${k?`<text x="${cx}" y="${n.y+18}" text-anchor="middle" font-size="11" style="fill:var(--mute)">«${esc(k)}»</text>`:''}${lines.map((l,i)=>`<text x="${cx}" y="${n.y+(k?34:26)+i*15}" text-anchor="middle" font-size="13" font-weight="600" style="fill:var(--ink)">${esc(l)}</text>`).join('')}`}
  else if(n.boundary)body=`<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="14" fill="none" style="stroke:var(--shade)" stroke-width="1.5" stroke-dasharray="7 5"/>${n.label?`<text x="${n.x+14}" y="${n.y+22}" font-size="13" font-weight="600" style="fill:var(--mute)">${esc(n.label)}</text>`:''}`;
  else if(n.frame)body=`<rect class="box" x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="12" style="fill:var(--soft);stroke:var(--shade)" stroke-width="1.3"/><text x="${n.x+14}" y="${n.y+21}" font-size="13.5" font-weight="600" style="fill:var(--ink)">${esc(n.label)}${k?`<tspan font-size="11.5" font-weight="400" style="fill:var(--mute)"> «${esc(k)}»</tspan>`:''}</text>`;
  else{const lines=wrapText(n.label,Math.max(10,Math.floor((n.w-20)/7.3))),cy=n.y+n.h/2,top=cy-(lines.length*16+(k?14:0))/2+12;
   body=`<rect class="box" x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="9" style="fill:var(--card);stroke:var(--blue)" stroke-width="1.3"/>${k?`<text x="${n.x+n.w/2}" y="${top}" text-anchor="middle" font-size="11" style="fill:var(--mute)">«${esc(k)}»</text>`:''}${lines.map((l,i)=>`<text x="${n.x+n.w/2}" y="${top+(k?16:0)+i*16}" text-anchor="middle" font-size="13" font-weight="600" style="fill:var(--ink)">${esc(l)}</text>`).join('')}`}
  return a?`<a href="${a}"><title>${esc(n.label)}${k?` (${esc(k)})`:''}</title>${body}</a>`:`<g>${body}</g>`};
 const mid=pts=>{let best=null,bl=-1;for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],l=Math.hypot(b.x-a.x,b.y-a.y);if(l>bl){bl=l;best={x:(a.x+b.x)/2,y:(a.y+b.y)/2}}}return best};
 const edge=e=>{if(e.points.length<2)return '';const m=e.label&&mid(e.points);
  return `<g><title>${esc(human(e.kind))}${e.label?': '+esc(e.label):''}</title><polyline points="${e.points.map(p=>p.x+','+p.y).join(' ')}" fill="none" style="stroke:var(--mute)" stroke-width="1.4"${e.dashed?' stroke-dasharray="6 4"':''} marker-end="url(#dgah)"/></g>`};
 const elabel=e=>{const m=e.label&&e.points.length>1&&mid(e.points);return m?`<text x="${m.x}" y="${m.y-5}" text-anchor="middle" font-size="11" style="fill:var(--ink);stroke:var(--bg);stroke-width:4px;paint-order:stroke"><title>${esc(e.label)}</title>${esc(cut(e.label,48))}</text>`:''};
 const port=p=>`<rect x="${p.x-6}" y="${p.y-6}" width="12" height="12" rx="2" style="fill:var(--card);stroke:var(--ink)" stroke-width="1.2"><title>${esc(p.label)}</title></rect>`;
 const note=n=>`<g><rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="4" style="fill:var(--ambSoft);stroke:var(--amb)"/>${wrapText(n.text,Math.floor(n.w/7)).map((l,i)=>`<text x="${n.x+8}" y="${n.y+18+i*15}" font-size="12" style="fill:var(--ink)">${esc(l)}</text>`).join('')}</g>`;
 return `<svg viewBox="0 0 ${g.width} ${g.height}" width="${g.width}" height="${g.height}" style="max-width:${g.width}px" role="img"><defs><marker id="dgah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0L10,5L0,10z" style="fill:var(--mute)"/></marker></defs>${g.nodes.filter(n=>n.frame).map(box).join('')}${g.edges.map(edge).join('')}${g.nodes.filter(n=>!n.frame).map(box).join('')}${g.ports.map(port).join('')}${g.edges.map(elabel).join('')}${(g.notes||[]).map(note).join('')}</svg>`;
}
export function viewFigure(v,no){const g=v.diagram;if(!g)return '';
 return `<figure class="dg" aria-label="${esc(human(v.name))}"><div class="dgbar"><b>${esc(human(v.name))}</b><span>${esc(human(v.kind))} view</span><button data-dgmax aria-label="Maximize ${esc(human(v.name))}" title="Maximize (pan and zoom)">⤢ Maximize</button></div><div class="dgscroll">${diagramSvg(g)}</div>
 <figcaption>${no?`<b>Figure ${esc(no)}.</b> `:''}${esc(v.description?dot(v.description):human(v.name))}<span class="note">${g.authored?'Drawn from the layout saved in the view.':'Arranged by the viewer: the model saves no layout for this view.'}${g.untraced?.length?` Not drawn, with no connector of these kinds: ${links(g.untraced.map(id=>byId.get(id)).filter(Boolean))}.`:''} Select a box to read about it.</span></figcaption></figure>
 ${v.doc?`<p class="dgdoc">${esc(dot(v.doc))}</p>`:''}`}

// each view that conforms to it is a section, and the view's presentation kind says how it is drawn
export const STEPOF=/FunctionalFlow|OperativeScenario|OperationalWorkflow|StateMachine/;
export function viewSection(v){const s=viewSection0(v);if(s){s.view=v;return s}return v.diagram?Object.assign(S(human(v.name),[],v.description||'',()=>''),{view:v}):null}
function viewSection0(v){
 const set=new Set(v.elements),all=v.elements.map(id=>byId.get(id)).filter(Boolean);if(!all.length)return null;
 const inside=e=>{let p=byId.get(e.owner);while(p){if(set.has(p.id)||STEPOF.test(p.kind))return true;p=byId.get(p.owner)}return false};
 const rootsV=all.filter(e=>!inside(e)),pk=v.presentation||'',lead=v.description||'',title=human(v.name);
 if(pk==='blockDiagram'&&all.some(e=>/^(UseContext|OperationalEntity)$/.test(e.kind))&&all.every(e=>/^(User|UseContext|OperationalEntity)$/.test(e.kind))&&top()){const t=top(),us=all.filter(e=>e.kind==='User'),ot=all.filter(e=>e.kind!=='User');
  return Object.assign(S(title,[],lead,()=>`${v.diagram?.authored?'':contextDiagram(t,us,ot)}${t.text?`<p>${esc(dot(t.text))}</p>`:''}${(kids.get(t.id)||[]).length?`<p>Inside the boundary: ${links(kids.get(t.id))}.</p>`:''}${all.length?`<p>Outside it: ${links(all)}.</p>`:''}`,[t]),{ctx:true})}
 if(v.kind==='interconnection'||pk==='internalDiagram'){const ids=new Set(all.map(e=>e.id));let it=interfaces().filter(r=>ids.has(r.source)||ids.has(r.target));if(!it.length)return null;
  return S(title,[],lead||`${plural(it.length,'interface')}, read from sender to receiver.`,()=>`<table class="tbl"><thead><tr><th>Interface</th><th>From</th><th>To</th></tr></thead><tbody>${it.map(r=>`<tr><td>${esc(human(r.name||'')||human(r.kind))}</td><td>${link(byId.get(r.source))}</td><td>${link(byId.get(r.target))}</td></tr>`).join('')}</tbody></table>`)}
 if(pk==='traceMatrix'){const by={};for(const r of all)(by[r.kind]=by[r.kind]||[]).push(r);const miss=all.filter(r=>!checkedReq(r));
  return S(title,[],lead,()=>`${Object.entries(by).map(([k,a])=>{const n=a.filter(checkedReq).length;return `<div class="bar"><b>${esc(kindTitle(k))}</b><div class="track"><i style="width:${n/a.length*100}%;background:var(--grn)"></i></div><span>${n}/${a.length}</span></div>`}).join('')}
   ${miss.length?`<h2 id="miss">Not yet checked</h2><table class="tbl"><thead><tr><th>ID</th><th>Item</th></tr></thead><tbody>${miss.map(e=>`<tr><td><span class="ref">${esc(e.ref)}</span></td><td>${link(e)}</td></tr>`).join('')}</tbody></table>`:'<p>Every item here has a check.</p>'}`)}
 if(rootsV.length===1&&!STEPOF.test(rootsV[0].kind)&&rootsV[0].kind!=='Hazard'){const r=rootsV[0],ks=(kids.get(r.id)||[]).filter(k=>set.has(k.id));if(ks.length)return Object.assign(S(title,[r,...ks],lead||r.text||''),{one:true})}
 // a hazard page tells each hazard's chain, so its causes, situations and harms belong to it
 if(rootsV.length&&rootsV.every(e=>e.kind==='Hazard')){const seen=new Set(rootsV.map(e=>e.id)),chain=[];let front=rootsV;
  for(let d=0;d<4;d++){const nx=[];for(const f of front)for(const x of [...rels(f,'out',/tracesRisk|causes|leadsTo|resultsIn/),...rels(f,'in',/tracesRisk|causes/)])if(!seen.has(x.id)&&/Cause|Situation|Harm|SequenceOfEvents/.test(x.kind)){seen.add(x.id);chain.push(x);nx.push(x)}front=nx}
  return S(title,rootsV,lead,null,chain)}
 return S(title,rootsV,lead);
}
function modelBook(){
 const vws=D.views||[],vps=(D.viewpoints||[]).filter(p=>p.order!=null&&vws.some(v=>v.viewpoint===p.id)).sort((a,b)=>a.order-b.order);
 if(!vps.length)return false;
 const used=new Set();
 for(const p of vps){
  const secs=vws.filter(v=>v.viewpoint===p.id).map(viewSection).filter(Boolean);if(!secs.length)continue;
  let id=(p.name||p.id).toLowerCase().replace(/[^a-z]/g,'')||'chapter';while(used.has(id))id+='x';used.add(id);
  const n=BOOK.length+1,ch={id,n,title:p.name,q:p.purpose||p.description||'',icon:'book',lead:p.doc||'',sections:secs,ref:p.id,stakeholders:p.stakeholders||[],concerns:p.concerns||[]};
  if(!ch.lead)ch.lead=`This chapter covers ${listWords(secs.map(s=>s.title.toLowerCase()))}.`;
  BOOK.push(ch);
 }
 // An element belongs to the first written page that describes it; a drawing
 // claims only what no written page does, so a trace diagram never takes over
 // the components it points at.
 const drawing=s=>!!s.view?.diagram&&s.view.presentation==='blockDiagram'&&uniq(s.els.map(e=>e.kind)).length>1;
 for(const pass of [false,true])for(const ch of BOOK)ch.sections.forEach((s,i)=>{if(drawing(s)!==pass)return;
  const walk=e=>{if(!WHERE.has(e.id))WHERE.set(e.id,[ch,i]);(kids.get(e.id)||[]).forEach(walk)};s.els.forEach(walk);s.refs.forEach(e=>{if(!WHERE.has(e.id))WHERE.set(e.id,[ch,i])})});
 return BOOK.length>0;
}
export function buildBook(){
 BOOK=[];WHERE=new Map();BOOKSRC='model';if(modelBook())return;BOOK=[];WHERE=new Map();BOOKSRC='built-in';const claimed=new Set();
 for(const c of CHAPTERS){
  const pool=E.filter(e=>c.has(e)&&!claimed.has(e.id)),used=new Set();
  const take=a=>{a.forEach(e=>used.add(e.id));return a};
  const r=c.build(pool,take);let secs=r.sections.filter(Boolean);
  // what the chapter did not feature still belongs in it: group it by kind
  const rest=pool.filter(e=>!used.has(e.id)&&!(e.owner&&byId.has(e.owner)&&pool.includes(byId.get(e.owner))));
  const by={};for(const e of rest)(by[e.kind]=by[e.kind]||[]).push(e);
  for(const [k,a] of Object.entries(by).sort((x,y)=>y[1].length-x[1].length))secs.push(S(kindTitle(k),a));
  pool.forEach(e=>claimed.add(e.id));
  if(!secs.length)continue;
  const n=BOOK.length+1;const ch={...c,n,lead:r.lead,sections:secs};
  if(!ch.lead)ch.lead=`This chapter covers ${listWords(secs.map(s=>s.els.length?`${s.title.toLowerCase()} (${s.els.length})`:s.title.toLowerCase()))}.`;
  secs.forEach((s,i)=>{const walk=e=>{if(!WHERE.has(e.id))WHERE.set(e.id,[ch,i]);(kids.get(e.id)||[]).forEach(walk)};s.els.forEach(walk);s.refs.forEach(e=>{if(!WHERE.has(e.id))WHERE.set(e.id,[ch,i])})});
  BOOK.push(ch);
 }
 // a canvas view goes to the chapter its viewpoint names, on the page there that describes most of what it shows
 const vpn=new Map((D.viewpoints||[]).map(p=>[p.id,p.name||p.id]));
 for(const v of D.views||[]){if(!v.diagram)continue;
  const words=`${vpn.get(v.viewpoint)||v.viewpoint||''} ${v.name}`;
  const want=v.kind==='statetransition'?'functional':(VIEWCH.find(([re])=>re.test(words))||[])[1];
  const n=new Map();
  for(const id of v.elements){const w=WHERE.get(id);if(w&&(!want||w[0].id===want||!chOf(want))){const k=w[0].id+'|'+w[1];n.set(k,(n.get(k)||0)+1)}}
  let best=[...n].sort((a,b)=>b[1]-a[1])[0]?.[0];
  const ifc=v.kind==='interconnection'&&want&&chOf(want)?chOf(want).sections.findIndex(x=>/interface/i.test(x.title)):-1;
  if(ifc>=0)best=want+'|'+ifc;
  if(!best&&want&&chOf(want))best=want+'|0';
  if(!best)continue;const [cid,i]=best.split('|'),sec=chOf(cid)?.sections[+i];if(sec)(sec.views=sec.views||[]).push(v)}
}
export const chOf=id=>BOOK.find(c=>c.id===id);
const VIEWCH=[[/context/i,'context'],[/operational|clinical|use ?case|scenario|workflow/i,'clinical'],[/requirement/i,'requirements'],[/software/i,'software'],[/hardware|physical/i,'hardware'],[/cyber|security|threat/i,'cyber'],[/risk|safety|hazard/i,'safety'],[/verif|validat/i,'verification'],[/function|behavio/i,'functional'],[/logical|architecture|interconnect|decomposition/i,'architecture']];
export const chGo=(c,i)=>`ch-${c.id}${i!=null?'-'+(i+1):''}`;

export function contentsPage(){
 return `<div class="book"><div class="eyebrow">${esc(D.name)}</div><h1>Contents</h1><p class="lede">Each chapter looks at the device from one viewpoint. ${BOOKSRC==='model'?'The chapters and sections are the viewpoints and views the model defines.':'Everything in it comes from the model.'}</p>
 <ol class="toc"><li><button data-go="overview"><span class="tn">0</span><b>Overview</b><span class="note">${esc(top()?.name||D.name)} at a glance</span></button></li>
 ${BOOK.map(c=>`<li><button data-go="${chGo(c)}"><span class="tn">${c.n}</span><b>${esc(c.title)}</b><span class="note">${esc(c.q)}</span></button><ol>${c.sections.map((s,i)=>`<li><a href="#${chGo(c,i)}"><span>${c.n}.${i+1}</span>${esc(s.title)}<i></i>${s.els.length?`<em>${s.els.length}</em>`:''}</a></li>`).join('')}</ol></li>`).join('')}
 <li><button data-go="appendix"><span class="tn">A</span><b>Appendix</b><span class="note">Parts list, all layers and the model's own views</span></button></li></ol>${booksList()}</div>`;
}

export function appendixPage(){
 return `<div class="book"><div class="crumbs"><button data-go="contents">Contents</button>›<span>Appendix</span></div><div class="eyebrow">Appendix</div><h1>Reference</h1>
 <section class="bsec"><h2><span class="secno">A.1</span>Parts list</h2><div class="cards">${roots().map(e=>`<button class="card" data-go="${href(e)}">${ic(icon(e))}<div><b>${esc(e.name)}</b><span>${esc(cut(e.text,90)||human(e.kind))}</span></div></button>`).join('')}</div></section>
 <section class="bsec"><h2><span class="secno">A.2</span>Every layer</h2><div class="cards mini">${presentLayers().map(([k,n])=>`<button class="card" data-go="layer-${esc(k)}">${ic(layerInfo(k).i)}<div><div class="n">${n}</div><b>${esc(layerInfo(k).t)}</b></div></button>`).join('')}</div></section>
 ${(()=>{if(BOOKSRC!=='model')return '';const left=E.filter(e=>!WHERE.has(e.id)&&!['core','unknown'].includes(e.layer));return left.length?`<section class="bsec"><h2><span class="secno">A.0</span>Not in any chapter</h2><p class="note">${plural(left.length,'element')} that no view of the model selects. Add a view, or widen a view's selection, to bring ${left.length===1?'it':'them'} into the book.</p><div class="chips" style="margin-top:12px">${left.slice(0,60).map(chip).join('')}${left.length>60?`<span class="note">and ${left.length-60} more</span>`:''}</div></section>`:''})()}
 ${D.views.length?`<section class="bsec"><h2><span class="secno">A.3</span>The model's own views</h2><div class="list">${D.views.map((v,i)=>`<button class="li" data-go="view-${viewKey(v)}">${ic('grid')}<div class="t"><b>${esc(human(v.name))}</b><span>${esc(v.description||'')}</span></div>${ic('chev')}</button>`).join('')}</div></section>`:''}</div>`;
}

