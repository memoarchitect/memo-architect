import { esc } from './text.js';

// A maximized diagram: the whole window, dragged to pan and scrolled to zoom, like the model's canvas
export let MAXD=null;
function closeMax(){if(!MAXD)return;MAXD.ov.remove();document.body.classList.remove('maxed');const back=MAXD.from;MAXD=null;back?.focus()}
function openMax(fig,from){
 closeMax();const src=fig.querySelector('.dgscroll svg');if(!src)return;
 const svg=src.cloneNode(true),W=+svg.getAttribute('width'),H=+svg.getAttribute('height');
 svg.removeAttribute('style');svg.querySelector('marker')?.setAttribute('id','dgahmax');svg.querySelectorAll('[marker-end]').forEach(x=>x.setAttribute('marker-end','url(#dgahmax)'));
 const bar=fig.querySelector('.dgbar'),title=bar.querySelector('b').textContent,kind=bar.querySelector('span')?.textContent||'';
 const ov=document.createElement('div');ov.className='dgmax';ov.setAttribute('role','dialog');ov.setAttribute('aria-modal','true');ov.setAttribute('aria-label',title);
 ov.innerHTML=`<div class="dgmbar"><b>${esc(title)}</b><span class="note">${esc(kind)}</span><div class="dgmtools"><button data-mz="out" aria-label="Zoom out" title="Zoom out (−)">−</button><output aria-live="polite">100%</output><button data-mz="in" aria-label="Zoom in" title="Zoom in (+)">+</button><button data-mz="fit" title="Fit to window (0)">Fit</button><button data-mz="one" title="Actual size (1)">1:1</button><button data-mz="close" aria-label="Close" title="Close (Esc)">✕ Close</button></div></div><div class="dgmstage"><div class="dgmpan"></div><p class="dgmhint">Drag to pan · scroll to zoom · Esc to close</p></div>`;
 const stage=ov.querySelector('.dgmstage'),pan=ov.querySelector('.dgmpan'),out=ov.querySelector('output');pan.appendChild(svg);
 document.body.appendChild(ov);document.body.classList.add('maxed');
 const st={s:1,x:0,y:0};
 const apply=()=>{pan.style.transform=`translate(${st.x}px,${st.y}px) scale(${st.s})`;out.textContent=Math.round(st.s*100)+'%'};
 const center=s=>{const r=stage.getBoundingClientRect();st.s=s;st.x=(r.width-W*s)/2;st.y=Math.max(16,(r.height-H*s)/2);apply()};
 const fit=()=>{const r=stage.getBoundingClientRect();center(Math.min(2,Math.max(0.05,Math.min((r.width-48)/W,(r.height-48)/H))))};
 const zoomAt=(f,cx,cy)=>{const ns=Math.min(4,Math.max(0.05,st.s*f));st.x=cx-(cx-st.x)*ns/st.s;st.y=cy-(cy-st.y)*ns/st.s;st.s=ns;apply()};
 const mid=()=>{const r=stage.getBoundingClientRect();return [r.width/2,r.height/2]};
 MAXD={ov,from,fit,center,zoomAt,mid};fit();
 stage.addEventListener('wheel',ev=>{ev.preventDefault();const r=stage.getBoundingClientRect();zoomAt(Math.exp(-ev.deltaY*0.0015),ev.clientX-r.left,ev.clientY-r.top)},{passive:false});
 let drag=null,moved=0;
 stage.addEventListener('pointerdown',ev=>{if(ev.button!==0)return;drag={x:ev.clientX,y:ev.clientY,ox:st.x,oy:st.y,id:ev.pointerId};moved=0});
 stage.addEventListener('pointermove',ev=>{if(!drag||ev.pointerId!==drag.id)return;const dx=ev.clientX-drag.x,dy=ev.clientY-drag.y;moved=Math.max(moved,Math.hypot(dx,dy));if(moved>4){if(!stage.classList.contains('drag')){stage.classList.add('drag');stage.setPointerCapture(ev.pointerId)}st.x=drag.ox+dx;st.y=drag.oy+dy;apply()}});
 const end=()=>{drag=null;stage.classList.remove('drag')};stage.addEventListener('pointerup',end);stage.addEventListener('pointercancel',end);
 // a drag is not a click; a click on a box opens its element
 stage.addEventListener('click',ev=>{if(moved>4){ev.preventDefault();ev.stopPropagation();return}if(ev.target.closest('a'))closeMax()},true);
 ov.querySelector('[data-mz="close"]').focus();
}
export function installDiagramMax(){
document.addEventListener('click',ev=>{
 const m=ev.target.closest('[data-mz]');if(m&&MAXD){const a=m.dataset.mz,[cx,cy]=MAXD.mid();if(a==='close')closeMax();else if(a==='fit')MAXD.fit();else if(a==='one')MAXD.center(1);else MAXD.zoomAt(a==='in'?1.25:0.8,cx,cy);return}
 const b=ev.target.closest('[data-dgmax]');if(b){openMax(b.closest('.dg'),b);return}
 const sc=ev.target.closest('.dg .dgscroll');if(sc&&!ev.target.closest('a'))openMax(sc.closest('.dg'),sc.closest('.dg').querySelector('[data-dgmax]'));
});
document.addEventListener('keydown',ev=>{if(!MAXD)return;const [cx,cy]=MAXD.mid();
 if(ev.key==='Escape'){ev.preventDefault();closeMax()}else if(ev.key==='+'||ev.key==='='){MAXD.zoomAt(1.25,cx,cy)}else if(ev.key==='-'){MAXD.zoomAt(0.8,cx,cy)}else if(ev.key==='0'){MAXD.fit()}else if(ev.key==='1'){MAXD.center(1)}
 else if(ev.key==='Tab'){const f=[...MAXD.ov.querySelectorAll('button,a')];const i=f.indexOf(document.activeElement);if(ev.shiftKey&&i<=0){ev.preventDefault();f[f.length-1].focus()}else if(!ev.shiftKey&&i===f.length-1){ev.preventDefault();f[0].focus()}}},true);
window.addEventListener('hashchange',()=>{if(MAXD)closeMax()});
window.addEventListener('resize',()=>{if(MAXD)MAXD.fit()});
}
