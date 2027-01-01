// Shared by the landing page and the app: player look, logo, formatting, and the line chart.
export const BR='Traders Derby',get=k=>{try{return localStorage[k]}catch{}},put=(k,v)=>{try{localStorage[k]=v}catch{}};
export const CL={orange:1,white:1,blue:1,black:1,green:1,bone:1},SW=()=>Object.keys(CL).map(c=>`<button aria-label="${c} character" class="${c==me.clo?'on':''}" style="background-image:url(/art/m-${c}.webp)" data-c="${c}"></button>`).join('');
export const DEF='LuckyShiba';
// The visitor's own name and character. Kept in this browser only.
export const me={nick:get('nick')||DEF,clo:CL[get('clo')]?get('clo'):'orange'};
export const setNick=v=>{me.nick=v||DEF;put('nick',me.nick)},setClo=c=>{me.clo=c;put('clo',c)};
export const LOGO='<svg viewBox="0 0 32 32"><path fill="#fff0dc" d="M5 12h2v18H5zM25 16h2v15h-2z"/><path fill="#ff8f2b" d="M15 1h2v29h-2z"/><rect x="2" y="15" width="8" height="12" rx="1.5" fill="#1f4bff"/><rect x="12" y="5" width="8" height="20" rx="1.5" fill="#ff8f2b"/><rect x="22" y="19" width="8" height="9" rx="1.5" fill="#e8382c"/></svg>',LOCK='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4"/></svg>';
export function brand(){document.querySelectorAll('[data-br]').forEach(e=>e.textContent=BR);
  document.querySelectorAll('.logo').forEach(e=>e.insertAdjacentHTML('afterbegin',LOGO))}
export const fmt=v=>(v>=0?'+':'−')+Math.abs(v).toFixed(1)+'%',im=c=>`/art/m-${c}.webp`,av=(c,s='')=>`<i class="av" style="background-image:url(${im(c)});${s}"></i>`;
export function line(cv,series,o={}){const c=cv.getContext('2d'),R=devicePixelRatio||1,w=cv.clientWidth,h=cv.clientHeight;if(!w)return;cv.width=w*R;cv.height=h*R;c.scale(R,R);const A=series.flatMap(s=>s.a);let lo=Math.min(...A,o.lo??Infinity),hi=Math.max(...A,o.hi??-Infinity);const pd=(hi-lo)*.1||1;lo-=pd;hi+=pd;const pr=o.pr??62,pb=o.x?30:8,n=o.n,X=k=>k/n*(w-pr)+2,Y=v=>8+(hi-v)/(hi-lo)*(h-pb-8);c.font='500 13px "Schibsted Grotesk"';c.textBaseline='middle';
if(o.ticks!==0){const st=o.step||((hi-lo)>70?20:(hi-lo)>14?10:2);for(let g=Math.ceil(lo/st)*st;g<hi;g+=st){c.strokeStyle=o.ink?(g?'#07080f1c':'#07080f66'):(g?'#fff0dc17':'#fff0dc55');c.setLineDash(g?[]:[5,6]);c.beginPath();c.moveTo(0,Y(g));c.lineTo(w-pr,Y(g));c.stroke();c.fillStyle=o.ink?'#07080fb0':'#b9b2ab';c.fillText(o.f?o.f(g):(g>0?'+':'')+g+'%',w-pr+10,Y(g))}c.setLineDash([])}
(o.x||[]).forEach((s,i,q)=>{c.fillStyle=o.ink?'#07080fb0':'#b9b2ab';c.textAlign=i?i==q.length-1?'right':'center':'left';c.fillText(s,i/(q.length-1)*(w-pr),h-9)});c.textAlign='left';
for(const s of [...series].sort((a,b)=>!!a.hot-!!b.hot)){const m=Math.min(s.a.length-1,o.to??1e9);c.globalAlpha=s.dim?.18:1;c.lineJoin=c.lineCap='round';c.lineWidth=s.hot?3.5:2;c.strokeStyle=s.k;c.beginPath();for(let k=0;k<=m;k++)c[k?'lineTo':'moveTo'](X(k),Y(s.a[k]));c.stroke();if(s.fill){c.lineTo(X(m),h-pb);c.lineTo(X(0),h-pb);c.globalAlpha=.16;c.fillStyle=s.k;c.fill();c.globalAlpha=1}(s.marks||[]).forEach(q=>{c.fillStyle=q.b?'#1f4bff':'#e8382c';c.beginPath();c.arc(X(q.k),Y(s.a[q.k]),8,0,7);c.fill();c.fillStyle='#fff';c.font='600 11px "Schibsted Grotesk"';c.textAlign='center';c.fillText(q.b?'B':'S',X(q.k),Y(s.a[q.k])+.5);c.textAlign='left';c.font='500 13px "Schibsted Grotesk"'});c.fillStyle=s.k;c.beginPath();c.arc(X(m),Y(s.a[m]),s.hot?8:6,0,7);c.fill();c.globalAlpha=1}}
// Made-up addresses for the simulation. They are labelled as a sample wherever they appear.
export const adr=(n,h='')=>{let x=(n+1)*2654435761>>>0;while(h.length<40){x^=x<<13;x>>>=0;x^=x>>>17;x^=x<<5;x>>>=0;h+=(x%65536).toString(16).padStart(4,'0')}return '0x'+h},sht=a=>a.slice(0,6)+'…'+a.slice(-4);

export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
