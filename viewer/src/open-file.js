import { esc } from './text.js';
import { MODELS, load } from './model.js';
import { go } from './router.js';

/* open an exported file (.js from export.mjs, or plain JSON) */
export function openFile(ev){const f=ev.target.files[0];if(!f)return;f.text().then(txt=>{
 try{const json=txt.trim().startsWith('{')?txt:txt.slice(txt.indexOf('= {')+2).replace(/;\s*$/,'');const data=JSON.parse(json);
  if(!/^memo-viewer\/[123]$/.test(data.format)||!Array.isArray(data.elements))throw new Error('not a MEMO viewer export');
  MODELS[data.slug]=data;load(data.slug);go('overview')}
 catch(err){document.getElementById('main').innerHTML=`<h1>That file could not be opened</h1><p class="lede">${esc(err.message)}. Open a file written by viewer/export.mjs.</p>`}})}
