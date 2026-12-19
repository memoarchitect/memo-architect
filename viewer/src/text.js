export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const human=s=>String(s).replace(/^memo/i,'').replace(/([a-z0-9])([A-Z])/g,'$1 $2').replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim().replace(/^./,c=>c.toUpperCase());
export const plural=(n,w)=>`${n} ${w}${n===1?'':(/s$/.test(w)?'':'s')}`;
export const cut=(s,n=110)=>s&&s.length>n?s.slice(0,n-1).replace(/\s+\S*$/,'')+'…':s||'';

