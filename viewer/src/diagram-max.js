// A maximized view: its figure takes the whole window. The canvas inside pans, zooms and fits with its own controls.
import { fillWindow } from './canvas.js';
export let MAXD=null;
function closeMax(){if(!MAXD)return;MAXD.fig.classList.remove('dgfull');fillWindow(MAXD.fig.querySelector('[data-canvas]'),false);document.body.classList.remove('maxed');
 const b=MAXD.from;b.textContent='⤢ Maximize';b.setAttribute('aria-expanded','false');MAXD=null;b.focus()}
function openMax(fig,from){closeMax();fig.classList.add('dgfull');fillWindow(fig.querySelector('[data-canvas]'),true);document.body.classList.add('maxed');
 from.textContent='✕ Close';from.setAttribute('aria-expanded','true');MAXD={fig,from};from.focus()}
export function installDiagramMax(){
document.addEventListener('click',ev=>{const b=ev.target.closest('[data-dgmax]');if(!b)return;
 if(MAXD?.from===b)closeMax();else openMax(b.closest('.dg'),b)});
document.addEventListener('keydown',ev=>{if(MAXD&&ev.key==='Escape'){ev.preventDefault();closeMax()}});
window.addEventListener('hashchange',()=>{if(MAXD)closeMax()});
}
