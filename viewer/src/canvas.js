// The model's views, drawn by Architect's own canvas (packages/web/src/viewer-canvas), read-only.
// An export from memo-viewer/3 on carries what the canvas reads; an older one does not, and its views show as gaps.
import { byId, href } from './model.js';
import { go } from './router.js';

const api=()=>window.MemoViewerCanvas;
let live=new Map(),watch=null;

// Fill the canvas's store with the model now shown; false when the export cannot be drawn.
let D_=null;
export function showCanvasModel(d){D_=d;if(!d?.canvas||!api())return false;api().showModel(d.canvas);return true}

// A box or line the reader clicks opens its element, or the element that holds it.
function explore(id){let e=byId.get(id);for(let at=id;!e&&at.includes('::');){at=at.slice(0,at.lastIndexOf('::'));e=byId.get(at)}if(e)go(href(e))}

function draw(host){if(live.has(host))return live.get(host);watch?.unobserve(host);
 try{const c=api().mount(host,host.dataset.canvas,explore);live.set(host,c);return c}catch(err){host.textContent=err.message}}
// Draw each view on the page when it comes near the screen, so a long page does not draw them all at once.
export function mountCanvases(root){
 const hosts=[...root.querySelectorAll('[data-canvas]')];if(!hosts.length||!api())return;
 watch=new IntersectionObserver(seen=>{for(const s of seen)if(s.isIntersecting)draw(s.target)},{rootMargin:'400px'});
 hosts.forEach(h=>watch.observe(h));
}
export function unmountCanvases(){watch?.disconnect();watch=null;for(const c of live.values())c.unmount();live.clear()}
// A maximized view's canvas takes the wheel and the drag; back in the page, it leaves them to the page.
export function fillWindow(host,on){if(host&&api())draw(host)?.setFullWindow(on)}
export const canvasReady=d=>Boolean(d?.canvas&&api());
// Who the viewpoints are written for, chosen as Architect's own role picker chooses: none from an older export.
export const roles=()=>canvasReady(D_)?api().roles():[];
export const viewpointsFor=role=>canvasReady(D_)?new Set(api().viewpointsFor(role||null)):null;
