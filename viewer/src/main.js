// The viewer's entry: wire the page's controls in the order they always ran, then show the stored model.
import { load, store } from './model.js';
import { go, installNavigation, render } from './router.js';
import { installDiagramMax } from './diagram-max.js';
import { openFile } from './open-file.js';
import { installSearch } from './search.js';

installNavigation();
installDiagramMax();
document.addEventListener('change',ev=>{if(ev.target.id==='jump'&&ev.target.value){go(ev.target.value);return}if(ev.target.id==='model'||ev.target.id==='model2'){load(ev.target.value);go('overview')}});
document.getElementById('menu').onclick=()=>document.body.classList.add('nav');
document.getElementById('scrim').onclick=()=>document.body.classList.remove('nav');
document.getElementById('file').addEventListener('change',openFile);
installSearch();

window.addEventListener('hashchange',render);
load(store.get('mv-model'));
render();
