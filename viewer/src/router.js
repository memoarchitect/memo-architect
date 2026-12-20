import { CHROUTE, D, MODELS, byId, byKey, load, open, thread } from './model.js';
import { side, topnav } from './chrome.js';
import { mountCanvases, unmountCanvases, viewpointsFor } from './canvas.js';
import { authoredBook, checks, clinical, element, empty, explore, interfacesPage, layer, levelPage, missing, overview, regulatoryPage, risks, view, viewsPage } from './pages.js';
import { WHERE, appendixPage, chOf, contentsPage, roleViews } from './book.js';
import { chapterIndex, onThisPage, sectionPage } from './docs.js';
import { answer, ask } from './ask.js';
import { openFile } from './open-file.js';
import { dlg } from './search.js';

/* ---------- render ---------- */
// With several models exported, the address names the one it is about: #e-HZ-001~gpca.
const route=()=>(location.hash||'#overview').slice(1).split('~')[0];
function addressModel(){if(Object.keys(MODELS).length<2||!D)return;
 const slug=location.hash.split('~')[1];
 if(slug&&MODELS[slug]&&slug!==D.slug)load(slug);
 if(slug!==D.slug)history.replaceState(history.state,'','#'+route()+'~'+D.slug)}
export function render(){
 addressModel();
 let r=route();
 // older addresses now open their chapter
 const RED={'vp-clinical':'ch-clinical','vp-regulatory':'ch-regulatory',risks:'ch-safety',checks:'ch-verification',views:'contents','ch-built':'ch-hardware'};
 if(D&&RED[r]&&(!RED[r].startsWith('ch-')||chOf(RED[r].slice(3)))){location.replace('#'+RED[r]);return}
 let html,focus=null;
 if(!D)html=empty();
 else if(r==='overview'){for(const k in open)if(k.startsWith('ch-'))delete open[k];html=overview()}
 else if(r==='explore')html=explore();
 else if(r==='contents')html=contentsPage();
 else if(r==='appendix')html=appendixPage();
 else if(CHROUTE.test(r)){const m=r.match(CHROUTE);const c=chOf(m[1]);for(const k in open)if(k.startsWith('ch-'))delete open[k];if(c)open['ch-'+c.id]=true;html=!c?contentsPage():m[2]?sectionPage(c,+m[2]-1):chapterIndex(c);if(m[3])focus='x-'+m[3]}
 else if(/^level-[0-2]$/.test(r))html=levelPage(+r.slice(6));
 else if(r==='interfaces')html=interfacesPage();
 else if(r==='vp-clinical')html=clinical();
 else if(r==='vp-regulatory')html=regulatoryPage();
 else if(r==='built')html=explore();
 else if(r.startsWith('e-')){const e=byKey.get(r.slice(2));if(e){let p=byId.get(e.owner),last=e;while(p){open[p.id]=true;last=p;p=byId.get(p.owner)}if(last!==e)open.parts=true;for(const k in open)if(k.startsWith('ch-'))delete open[k];if(WHERE.has(e.id))open['ch-'+WHERE.get(e.id)[0].id]=true}html=e?element(e):missing('That element')}
 else if(r.startsWith('layer-'))html=layer(r.slice(6));
 else if(r.startsWith('book-'))html=authoredBook(r);
 else if(r==='views')html=viewsPage();
 else if(r.startsWith('view-'))html=view(r.slice(5));
 else if(r==='risks')html=risks();
 else if(r==='checks')html=checks();
 else if(r==='ask')html=ask();
 else html=overview();
 topnav(r);side(r);
 unmountCanvases();
 document.getElementById('main').innerHTML=html;
 mountCanvases(document.getElementById('main'));
 document.body.classList.remove('nav');onThisPage();const fe=focus&&document.getElementById(focus);if(fe)fe.scrollIntoView({block:'start'});else window.scrollTo(0,0);
 const af=document.getElementById('askf');if(af)af.addEventListener('submit',ev=>{ev.preventDefault();const q=document.getElementById('askq').value.trim();if(q)doAsk(q)});
 const lf=document.getElementById('lfilter');if(lf)lf.addEventListener('input',()=>{const q=lf.value.toLowerCase().trim();let any=0;
  document.querySelectorAll('#lgroups .lg').forEach(g=>{let n=0;g.querySelectorAll('.li').forEach(li=>{const m=q?li.dataset.q.includes(q):!li.hasAttribute('data-extra');li.hidden=!m;n+=m});g.hidden=!n;any+=n;const b=g.querySelector('[data-showall]');if(b)b.hidden=!!q});
  document.getElementById('lnone').hidden=!!any});
 // Views for a role: the views of the viewpoints Architect would show that role, and the chapters that hold them; nothing is saved.
 const rs=document.getElementById('role');if(rs)rs.addEventListener('change',()=>{const keep=rs.value?viewpointsFor(rs.value):null;
  const shows=el=>!keep||el.dataset.vps.split(' ').some(id=>keep.has(id));
  let held=0;document.querySelectorAll('.toc [data-vps]').forEach(li=>{li.hidden=!shows(li);if(!li.hidden&&li.parentElement.classList.contains('toc'))held++});
  document.querySelectorAll('.toc .gapch').forEach(li=>li.hidden=!!keep);
  const box=document.getElementById('roleviews');box.hidden=!keep;box.innerHTML=keep?roleViews(keep,rs.selectedOptions[0].textContent,held):'';});
 const f2=document.getElementById('file2');if(f2)f2.addEventListener('change',openFile);
}
function doAsk(q){thread.push([q,answer(q)]);render();document.getElementById('thread')?.lastElementChild?.scrollIntoView({block:'nearest'});document.getElementById('askq')?.focus()}
export const go=h=>{if(Object.keys(MODELS).length>1&&D)h+='~'+D.slug;if(location.hash==='#'+h)render();else location.hash=h};

// Links, contents toggles and Ask suggestions, by delegation on the document
export function installNavigation(){
document.addEventListener('click',ev=>{
 const to=ev.target.closest('[data-to]');if(to){ev.preventDefault();document.getElementById(to.dataset.to)?.scrollIntoView({block:'start'});return}
 const sa=ev.target.closest('[data-showall]');if(sa){sa.parentElement.querySelectorAll('[data-extra]').forEach(x=>{x.hidden=false;x.removeAttribute('data-extra')});sa.remove();return}
 const j=ev.target.closest('[data-jump]');if(j){ev.preventDefault();document.getElementById(j.dataset.jump)?.scrollIntoView({block:'start'});return}
 const t=ev.target.closest('[data-go],[data-tog],[data-ask]');if(!t)return;
 if(t.dataset.tog){open[t.dataset.tog]=!open[t.dataset.tog];side(route());return}
 if(t.dataset.ask){doAsk(t.dataset.ask);return}
 if(dlg.open)dlg.close();go(t.dataset.go);
});
}
