import { ic } from './icons.js';
import { esc, human } from './text.js';
import { CONNECT } from './vocabulary.js';
import { D, E, byId, checkedReq, chip, hazards, inc, kids, out, reqs, roots, thread } from './model.js';

/* ---------- ask: keyword matching over the model, no AI ---------- */
function find(q){const s=q.toLowerCase();let best=null,bl=0;
 for(const e of E){const n=e.name.toLowerCase();if(n.length>2&&s.includes(n)&&n.length>bl){best=e;bl=n.length}}
 if(best)return best;
 const words=s.split(/[^a-z0-9]+/).filter(w=>w.length>3&&!/^(what|which|does|made|risks?|checked|verified|there|about|this|that|with|from|have|show)$/.test(w));
 let sc=0;for(const e of E){const n=(e.name+' '+e.kind).toLowerCase();const c=words.filter(w=>n.includes(w.replace(/s$/,''))).length;if(c>sc){sc=c;best=e}}
 return best}
export function answer(q){
 const s=q.toLowerCase(),e=find(q);
 if(/risk|hazard|danger|harm|go wrong/.test(s)){const hz=hazards();if(!hz.length)return '<p>This model has no hazards yet.</p>';
  const rel=e?hz.filter(h=>[...(out.get(h.id)||[]),...(inc.get(h.id)||[])].some(r=>r.source===e.id||r.target===e.id)||h===e):[];
  const list=rel.length?rel:hz;return `<p>${rel.length?`Hazards related to <b>${esc(e.name)}</b>`:'The hazards in this model'}:</p><div class="chips">${list.map(chip).join('')}</div><div class="chips"><button class="chip" data-go="risks">${ic('shield')}Risk chains</button></div>`}
 if(/check|verif|test|prove|know|valid/.test(s)){if(e){const v=[...(out.get(e.id)||[]).filter(r=>/verif|valid/i.test(r.kind)).map(r=>byId.get(r.target)),...(inc.get(e.id)||[]).filter(r=>/verif|valid/i.test(r.kind)).map(r=>byId.get(r.source))];
  return v.length?`<p><b>${esc(e.name)}</b> is checked by:</p><div class="chips">${v.map(chip).join('')}</div>`:`<p>No check is traced to <b>${esc(e.name)}</b>.</p><div class="chips">${chip(e)}</div>`}
  const rq=reqs();return rq.length?`<p>${rq.filter(checkedReq).length} of ${rq.length} requirements have a check.</p><div class="chips"><button class="chip" data-go="checks">${ic('check')}Verification coverage</button></div>`:'<p>This model has no requirements yet.</p>'}
 if(/made of|parts|contain|inside|consist/.test(s)&&e){const c=kids.get(e.id)||[];return c.length?`<p><b>${esc(e.name)}</b> is made of:</p><div class="chips">${c.map(chip).join('')}</div>`:`<p><b>${esc(e.name)}</b> has no parts inside it.</p>`}
 if(/connect|talk|interface|link/.test(s)&&e){const c=[...(out.get(e.id)||[]),...(inc.get(e.id)||[])].filter(r=>CONNECT.test(r.kind)).map(r=>byId.get(r.source===e.id?r.target:r.source));return c.length?`<p><b>${esc(e.name)}</b> connects to:</p><div class="chips">${[...new Set(c)].map(chip).join('')}</div>`:`<p>No connections are modelled for <b>${esc(e.name)}</b>.</p>`}
 if(e)return `<p><b>${esc(e.name)}</b> (${esc(human(e.kind))}). ${esc(e.text||'')}</p><div class="chips">${chip(e)}</div>`;
 return '<p>I couldn’t match that to anything in the model. Try naming a part, or ask about risks or checks.</p>'}
export function ask(){
 const r=roots(),t=r.find(e=>kids.has(e.id)),sub=t&&kids.get(t.id)[0];
 const sugg=['What could go wrong?',t&&`What is ${t.name} made of?`,sub&&`How is ${sub.name} checked?`,sub&&`What does ${sub.name} connect to?`].filter(Boolean);
 return `<div class="eyebrow">Ask</div><h1>Ask about ${esc(D.name)}</h1><p class="lede">Ask in plain words. Answers come straight from the model, with links to what they mention.</p>
 <form class="askbox" id="askf"><input id="askq" placeholder="For example: what is it made of?" autocomplete="off" aria-label="Your question"><button class="cta" type="submit">Ask</button></form>
 <div class="sugg">${sugg.map(q=>`<button class="chip" data-ask="${esc(q)}">${esc(q)}</button>`).join('')}</div>
 <div class="thread" id="thread">${thread.map(([q,a])=>`<div class="q">${esc(q)}</div><div class="a">${a}</div>`).join('')}</div>
 <p class="note" style="margin-top:18px">Questions are matched against the model by keywords. No AI is used.</p>`}

