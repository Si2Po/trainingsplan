// Strichmännchen-Figuren für die Übungen (aus dem ersten Prototyp alt/prototype-v2.html übernommen).
// figStatic(id): Start- (blass) und Endhaltung übereinander; play(svg, id): Bewegung als Animation.
// Erzeugt nur SVG aus festen Zahlen – keine Nutzertexte, darum ist innerHTML hier unbedenklich.
const FL={T:50,N:17,R:11,U:30,F:28,H:43,S:43,FT:13},GR=226,RAD=Math.PI/180;
function ik(P,Q,a,b,s){const dx=Q[0]-P[0],dy=Q[1]-P[1];let d=Math.hypot(dx,dy);const th=Math.atan2(dy,dx);d=Math.min(a+b-.01,Math.max(Math.abs(a-b)+.5,d));const al=Math.acos(Math.min(1,Math.max(-1,(a*a+d*d-b*b)/(2*a*d))));const J=[P[0]+a*Math.cos(th+s*al),P[1]+a*Math.sin(th+s*al)];const g=Math.atan2(Q[1]-J[1],Q[0]-J[0]);return[J,[J[0]+b*Math.cos(g),J[1]+b*Math.sin(g)]]}
function arm(S,H,e,p,i){if(p.el?.[i])return[p.el[i],H];if(p.st)return[[(S[0]+H[0])/2,(S[1]+H[1])/2],H];return ik(S,H,FL.U,FL.F,e)}
const DEFP={h:[150,138],t:0,ha:[[153,146],[147,146]],ft:[[156,224],[144,224]],e:[1,1],k:[-1,-1],fd:[0,0],hx:0};
function joints(p){p={...DEFP,...p};let h=p.h,t=p.t,ft=p.ft;
  if(p.pl){const[fx,fy,el]=p.pl;const u=[Math.cos(el*RAD),-Math.sin(el*RAD)];h=[fx+86*u[0],fy+86*u[1]];t=90-el;ft=p.ft2||[[fx,fy],[fx,fy]]}
  if(p.sh){const dx=p.sh[0]-h[0],dy=p.sh[1]-h[1];t=Math.atan2(dx,-dy)/RAD}
  const d=[Math.sin(t*RAD),-Math.cos(t*RAD)];const S=[h[0]+FL.T*d[0],h[1]+FL.T*d[1]];const C=[S[0]+FL.N*d[0]+p.hx,S[1]+FL.N*d[1]];
  const arms=[0,1].map(i=>arm(S,p.ha[i],p.e[i],p,i));const legs=[0,1].map(i=>ik(h,ft[i],FL.H,FL.S,p.k[i]));
  const toes=legs.map((l,i)=>{const a=(p.fd[i]||0)*RAD;return[l[1][0]+FL.FT*Math.cos(a),l[1][1]+FL.FT*Math.sin(a)]});
  return{h,S,C,arms,legs,toes,hands:arms.map(a=>a[1]),feet:legs.map(l=>l[1])}}
function jointsF(p){const cx=p.cx||160,hy=p.hy||138;const S=[[cx-17,hy-50],[cx+17,hy-50]],H=[[cx-10,hy],[cx+10,hy]];const C=[cx+(p.hx||0),hy-50-FL.N-2];
  const arms=[0,1].map(i=>arm(S[i],p.ha[i],p.e?.[i]??(i?-1:1),p,i));const ft=p.ft||[[cx-14,224],[cx+14,224]];const legs=[0,1].map(i=>ik(H[i],ft[i],FL.H,FL.S,i?1:-1));
  return{front:1,S,H,C,arms,legs,hands:arms.map(a=>a[1]),feet:legs.map(l=>l[1]),h:[cx,hy]}}
const n1=v=>Math.round(v*10)/10;
const ln=(a,b,w,c,o='')=>`<line x1="${n1(a[0])}" y1="${n1(a[1])}" x2="${n1(b[0])}" y2="${n1(b[1])}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"${o}/>`;
const pl=(pts,w,c)=>`<polyline points="${pts.map(p=>n1(p[0])+','+n1(p[1])).join(' ')}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
function drawProps(list,J,front){let back='',fore='';const PC='var(--fprop)';
  for(const q of list||[]){
    if(q.k==='mat')back+=`<rect x="${q.x||50}" y="${GR}" width="${q.w||220}" height="5" rx="2" fill="var(--fmat)"/>`;
    else if(q.k==='pad')back+=`<rect x="78" y="${GR-1}" width="160" height="9" rx="4" fill="var(--fprop)"/><circle cx="86" cy="${GR+3.5}" r="3" fill="var(--fbg)"/><circle cx="230" cy="${GR+3.5}" r="3" fill="var(--fbg)"/>`+(q.rail?ln([226,GR],[214,96],4,PC)+ln([214,96],[196,96],4,PC):'');
    else if(q.k==='bar')back+=ln([q.x+30,14],[q.x+30,GR],6,PC)+ln([q.x+8,GR],[q.x+58,GR],6,PC)+ln([q.x,q.y],[q.x+30,q.y],4,PC)+`<circle cx="${q.x}" cy="${q.y}" r="6" fill="${PC}"/>`;
    else if(q.k==='post')back+=ln([q.x,q.y||14],[q.x,GR],6,PC)+ln([q.x-24,GR],[q.x+24,GR],6,PC);
    else if(q.k==='handle')back+=(q.post!=null?ln([q.post,q.y-70],[q.post,GR],6,PC)+ln([q.post-26,GR],[q.post+26,GR],6,PC)+ln([q.post,q.y],[q.x,q.y],5,PC):'')+`<circle cx="${q.x}" cy="${q.y}" r="5.5" fill="${PC}"/>`;
    else if(q.k==='captain')back+=ln([q.x,14],[q.x,GR],6,PC)+ln([q.x-26,GR],[q.x+40,GR],6,PC)+`<rect x="${q.x-4}" y="${q.y-46}" width="10" height="64" rx="4" fill="${PC}"/>`+ln([q.x,q.y],[q.x+48,q.y],7,PC);
    else if(q.k==='wall')back+=`<rect x="${q.x-12}" y="10" width="12" height="${GR-10}" fill="var(--fmat)"/>`;
    else if(q.k==='chair')back+=ln([q.x,q.y],[q.x+52,q.y],6,PC)+ln([q.x+4,q.y],[q.x+4,GR],4,PC)+ln([q.x+48,q.y],[q.x+48,GR],4,PC)+ln([q.x+2,q.y],[q.x-4,q.y-60],5,PC);
    else if(q.k==='strut')back+=`<rect x="${q.x}" y="${q.y}" width="${q.w||40}" height="${GR-q.y}" rx="2" fill="${PC}"/>`;
    else if(q.k==='db'){for(const i of q.h==='b'?[0,1]:q.h==='f'?[1]:[0]){const p=J.hands[i];fore+=`<rect x="${n1(p[0]-7)}" y="${n1(p[1]-7)}" width="14" height="14" rx="4" fill="var(--fdb)"${i?' opacity=".55"':''}/>`}}
    else if(q.k==='band'){const tg=q.to==='foot'?[J.feet[0]]:q.h==='b'?[J.hands[0],J.hands[1]]:[J.hands[0]];if(q.a)for(const p of tg)fore+=ln(q.a,p,3,'var(--fband)',q.dash?' stroke-dasharray="6 5"':'');if(q.between)fore+=ln(J.hands[0],J.hands[1],3,'var(--fband)');}
  }return[back,fore]}
function figSVG(J,props,ghost){
  const ink=ghost?'var(--fghost)':'var(--fink)',far=ghost?'var(--fghost)':'var(--ffar)';const[b,f]=ghost?['','']:drawProps(props,J,J.front);
  let s=b;
  if(J.front){for(const i of[0,1])s+=pl([J.H[i],J.legs[i][0],J.legs[i][1]],8,ink);s+=`<path d="M${n1(J.S[0][0])} ${n1(J.S[0][1])}L${n1(J.S[1][0])} ${n1(J.S[1][1])}L${n1(J.H[1][0]+2)} ${n1(J.H[1][1])}L${n1(J.H[0][0]-2)} ${n1(J.H[0][1])}Z" fill="${ink}" stroke="${ink}" stroke-width="6" stroke-linejoin="round"/>`;
    s+=`<circle cx="${n1(J.C[0])}" cy="${n1(J.C[1])}" r="${FL.R}" fill="${ink}"/>`;for(const i of[0,1])s+=pl([J.S[i],J.arms[i][0],J.arms[i][1]],7,ink);return s+f}
  s+=pl([J.S,J.arms[1][0],J.arms[1][1]],7,far)+pl([J.h,J.legs[1][0],J.legs[1][1],J.toes[1]],8,far);
  s+=ln(J.h,J.S,12,ink)+ln(J.S,J.C,5,ink)+`<circle cx="${n1(J.C[0])}" cy="${n1(J.C[1])}" r="${FL.R}" fill="${ink}"/>`;
  s+=pl([J.h,J.legs[0][0],J.legs[0][1],J.toes[0]],8,ink)+pl([J.S,J.arms[0][0],J.arms[0][1]],7,ink);
  return s+f}
const lerp=(a,b,u)=>Array.isArray(a)?a.map((x,i)=>lerp(x,b[i],u)):typeof a==='number'?a+(b-a)*u:a;
const DEFF={cx:160,hy:138,hx:0};
function poseAt(F,u){const n=F.f.length;const x=(u%1)*n;const i=Math.floor(x),j=(i+1)%n;let w=x-i;w=w*w*(3-2*w);const D=F.v==='front'?DEFF:DEFP;const A={...D,...F.f[i]},B={...D,...F.f[j]};const o={};for(const k of new Set([...Object.keys(A),...Object.keys(B)])){const v=(k==='e'||k==='k')?A[k]:(A[k]!=null&&B[k]!=null?lerp(A[k],B[k],w):A[k]??B[k]);if(v!==undefined)o[k]=v}return o}
const J_=(F,p)=>F.v==='front'?jointsF(p):joints(p);
function figStatic(id){const F=FIG[id];if(!F)return'';const last=F.f[F.show??1]||F.f[0];return figSVG(J_(F,F.f[0]),F.p,true)+figSVG(J_(F,last),F.p)}
// ---- poses ----
const ST={h:[150,138]};
const hang={h:[160,130],t:-4,ha:[[168,24],[168,24]],ft:[[150,206],[146,204]]};
const pullTop={h:[158,80],t:-10,ha:[[168,24],[168,24]],ft:[[146,150],[142,148]]};
const arc=Array.from({length:8},(_,i)=>{const a=i*45*RAD,b=(i*45+180)*RAD;return{h:[150,138],ha:[[150+57*Math.sin(a),88-57*Math.cos(a)],[150+57*Math.sin(b),88-57*Math.cos(b)]]}});
const circ=Array.from({length:8},(_,i)=>{const a=i*45*RAD,r=13;return{st:1,ha:[[97+r*Math.cos(a),86+r*Math.sin(a)],[223-r*Math.cos(a),86+r*Math.sin(a)]]}});
const walkA={h:[150,142],t:4,ha:[[140,144],[168,144]],ft:[[172,224],[128,222]],fd:[0,25]},walkB={h:[150,142],t:4,ha:[[168,144],[140,144]],ft:[[128,222],[172,224]],fd:[25,0]};
const runA={h:[150,142],t:10,ha:[[172,116],[144,130]],ft:[[176,222],[112,204]],fd:[0,30]},runB={h:[150,142],t:10,ha:[[144,130],[172,116]],ft:[[112,204],[176,222]],fd:[30,0]};
const lieBack=(hip,o)=>({h:hip,t:-90,ft:[[hip[0]+36,224],[hip[0]+32,224]],...o});
const FIG={
w_walk:{p:[{k:'pad'}],f:[walkA,walkB],d:1100},
k_walk:{p:[{k:'pad'}],f:[walkA,walkB],d:1000},
k_int:{p:[{k:'pad',rail:true}],f:[runA,runB],d:700},
w_arm:{v:'front',p:[],f:circ,d:400,show:2},
w_wrist:{p:[],f:[{el:[[172,112],[170,114]],ha:[[206,100],[204,102]]},{el:[[172,112],[170,114]],ha:[[199,107],[197,109]]},{el:[[172,112],[170,114]],ha:[[194,100],[192,102]]},{el:[[172,112],[170,114]],ha:[[199,93],[197,95]]}],d:500},
w_squat:{p:[],f:[{...ST},{h:[122,184],t:38,ha:[[202,138],[198,140]],ft:[[152,224],[146,224]]}],d:2400},
z_scap:{p:[{k:'bar',x:168,y:24}],f:[hang,{h:[160,118],t:-6,ha:[[168,24],[168,24]],ft:[[150,194],[146,192]]}],d:2000},
z_hang:{p:[{k:'bar',x:168,y:24}],f:[hang,{...hang,ft:[[154,206],[150,204]]}],d:3000},
z_pullup:{p:[{k:'bar',x:168,y:24}],f:[hang,pullTop],d:2600},
z_chin:{p:[{k:'bar',x:168,y:24}],f:[hang,pullTop],d:2600},
z_band_pull:{p:[{k:'bar',x:168,y:24},{k:'band',a:[168,24],to:'foot'}],f:[hang,pullTop],d:2600},
z_neg:{p:[{k:'bar',x:168,y:24}],f:[pullTop,hang],d:3400,show:1},
z_row_db:{p:[{k:'handle',x:226,y:136,post:244},{k:'db'}],f:[{h:[128,144],t:72,ha:[[178,184],[226,136]],ft:[[150,224],[112,224]],e:[1,1]},{h:[128,144],t:72,ha:[[160,142],[226,136]],ft:[[150,224],[112,224]],e:[-1,1]}],d:2200},
z_row_band:{p:[{k:'post',x:262},{k:'band',a:[262,104],h:'b'}],f:[{h:[140,142],t:-6,ha:[[190,100],[188,102]],ft:[[160,224],[124,224]]},{h:[140,142],t:-6,ha:[[150,112],[148,114]],ft:[[160,224],[124,224]],e:[1,1]}],d:2200},
z_curl:{p:[{k:'db',h:'b'}],f:[{...ST,el:[[151,118],[148,118]],ha:[[153,146],[150,146]]},{...ST,el:[[151,118],[148,118]],ha:[[177,110],[174,110]]},{...ST,el:[[151,118],[148,118]],ha:[[169,97],[166,97]]},{...ST,el:[[151,118],[148,118]],ha:[[177,110],[174,110]]}],d:1000,show:2},
d_floor:{p:[{k:'mat'},{k:'db',h:'b'}],f:[lieBack([178,214],{ha:[[132,160],[128,160]]}),lieBack([178,214],{ha:[[136,198],[132,198]],e:[1,1]})],d:2400},
d_ohp:{p:[{k:'db',h:'b'}],f:[{...ST,ha:[[166,92],[163,94]],e:[1,1]},{...ST,ha:[[155,34],[152,34]],e:[1,1]}],d:2200},
d_band_press:{p:[{k:'post',x:96},{k:'band',a:[96,100],h:'b'}],f:[{h:[150,142],t:4,ha:[[166,100],[162,102]],ft:[[170,224],[130,224]],e:[1,1]},{h:[150,142],t:4,ha:[[208,98],[206,100]],ft:[[170,224],[130,224]]}],d:2200},
d_pushup_h:{p:[{k:'handle',x:236,y:152,post:258}],f:[{pl:[128,222,58],ha:[[236,152],[236,152]]},{pl:[128,222,48],ha:[[236,152],[236,152]],e:[-1,-1]}],d:2200},
d_dip_band:{p:[{k:'handle',x:176,y:128,post:206}],f:[{h:[168.5,121.9],t:4,ha:[[176,128],[176,128]],ft:[[140,170],[136,168]],k:[-1,-1]},{h:[166.5,148],t:4,ha:[[176,128],[176,128]],ft:[[138,196],[134,194]],e:[1,1]}],d:2400},
d_lat:{v:'front',p:[{k:'db',h:'b'}],f:[{st:1,ha:[[140,146],[180,146]]},{st:1,ha:[[102,129],[218,129]]},{st:1,ha:[[86,90],[234,90]]},{st:1,ha:[[102,129],[218,129]]}],d:1100,show:2},
d_tri:{p:[{k:'post',x:244},{k:'band',a:[244,40],h:'b'}],f:[{...ST,ha:[[176,94],[172,96]],e:[1,1]},{...ST,ha:[[172,146],[168,146]],e:[1,1]}],d:2000},
b_goblet:{p:[{k:'db'}],f:[{...ST,ha:[[166,104],[164,106]],e:[1,1]},{h:[124,184],t:38,ha:[[170,156],[168,158]],ft:[[152,224],[146,224]],e:[1,1]}],d:2600},
b_rdl:{p:[{k:'db',h:'b'}],f:[{...ST,ha:[[160,146],[156,146]]},{h:[122,146],t:78,ha:[[172,190],[168,190]],ft:[[150,224],[146,224]]}],d:2600},
b_split:{p:[{k:'db',h:'b'}],f:[{h:[150,150],ha:[[152,158],[148,158]],ft:[[186,224],[110,222]],fd:[0,40],k:[-1,-1]},{h:[148,186],ha:[[150,194],[146,194]],ft:[[186,224],[110,222]],fd:[0,40],k:[-1,-1]}],d:2600},
b_glute:{p:[{k:'mat'}],f:[{h:[162,214],sh:[112,214],ha:[[168,222],[164,222]],ft:[[196,224],[192,224]],k:[-1,-1]},{h:[147,179],sh:[112,214],ha:[[168,222],[164,222]],ft:[[196,224],[192,224]],k:[-1,-1]}],d:2400},
b_calf:{p:[{k:'post',x:184},{k:'strut',x:132,y:216,w:48}],f:[{h:[150,132],ha:[[184,120],[184,120]],ft:[[156,214],[152,214]],fd:[12,12]},{h:[150,122],ha:[[184,116],[184,116]],ft:[[156,204],[152,204]],fd:[45,45]}],d:1800},
b_wall:{p:[{k:'wall',x:112}],f:[{h:[124,182],ha:[[150,176],[148,178]],ft:[[167,224],[163,224]]},{h:[124,181],ha:[[150,175],[148,177]],ft:[[167,224],[163,224]]}],d:3000},
c_knee:{p:[{k:'captain',x:132,y:104}],f:[{h:[146,126],t:2,ha:[[178,102],[176,102]],ft:[[148,210],[144,208]],e:[1,1]},{h:[146,126],t:-2,ha:[[178,102],[176,102]],ft:[[170,152],[166,150]],e:[1,1]}],d:2400},
c_leg:{p:[{k:'captain',x:132,y:104}],f:[{h:[146,126],t:2,ha:[[178,102],[176,102]],ft:[[148,210],[144,208]],e:[1,1]},{h:[146,126],t:-6,ha:[[178,102],[176,102]],ft:[[228,118],[226,116]],e:[1,1]}],d:2600},
c_plank:{p:[{k:'mat'}],f:[{pl:[70,222,13],ha:[[232,222],[228,222]],e:[1,1],fd:[60,60]},{pl:[70,222,14.5],ha:[[232,222],[228,222]],e:[1,1],fd:[60,60]}],d:2600},
c_side:{p:[{k:'mat'}],f:[{pl:[70,222,9],ha:[[232,222],[204,128]],e:[1,1]},{pl:[70,222,17],ha:[[232,222],[200,124]],e:[1,1]}],d:2400},
c_deadbug:{p:[{k:'mat'}],f:[lieBack([176,212],{ha:[[128,156],[124,156]],ft:[[214,170],[212,170]],k:[-1,-1]}),lieBack([176,212],{ha:[[72,206],[124,156]],ft:[[214,170],[260,208]],k:[-1,-1]})],d:2600},
c_pallof:{p:[],f:[{...ST,ha:[[166,104],[164,106]],e:[1,1]},{...ST,ha:[[208,102],[206,104]]}],d:2400},
h_pullapart:{v:'front',p:[{k:'band',between:1}],f:[{st:1,ha:[[148,98],[172,98]]},{st:1,ha:[[88,94],[232,94]]}],d:2000},
h_facepull:{p:[{k:'post',x:262},{k:'band',a:[262,64],h:'b'}],f:[{h:[146,142],t:-4,ha:[[204,80],[202,82]],ft:[[166,224],[128,224]],e:[-1,-1]},{h:[146,142],t:-4,ha:[[160,72],[158,74]],ft:[[166,224],[128,224]],e:[-1,-1]}],d:2200},
h_extrot:{v:'front',p:[{k:'post',x:270},{k:'band',a:[270,100]}],f:[{el:[[140,118]],ha:[[148,121],[180,146]],e:[-1,-1]},{el:[[140,118]],ha:[[112,118],[180,146]],e:[-1,-1]}],d:2200},
h_hipflex:{p:[{k:'mat'}],f:[{h:[146,178],ha:[[176,170],[172,172]],ft:[[194,224],[96,222]],k:[-1,-1],fd:[0,0]},{h:[158,182],t:-6,ha:[[182,174],[178,176]],ft:[[194,224],[96,222]],k:[-1,-1],fd:[0,0]}],d:3000},
h_tspine:{p:[{k:'mat'}],f:[-10,-60,-120,-170,-120,-60].map(a=>lieBack([176,212],{st:1,ha:[[126+56*Math.cos(a*RAD),212+56*Math.sin(a*RAD)],[176,220]],ft:[[214,224],[210,224]],k:[-1,-1]})),d:1800,show:3},
h_chest:{p:[{k:'post',x:204}],f:[{...ST,ha:[[200,66],[150,146]],e:[1,1]},{h:[140,138],t:-4,ha:[[200,66],[146,146]],e:[1,1]}],d:3000},
h_chintuck:{p:[],f:[{...ST,hx:4},{...ST,hx:-6}],d:2000},
g_wrist:{p:[{k:'chair',x:96,y:176},{k:'db'}],f:[{h:[126,170],t:20,ha:[[180,168],[168,170]],ft:[[172,224],[168,224]],k:[-1,-1]},{h:[126,170],t:20,ha:[[183,158],[168,170]],ft:[[172,224],[168,224]],k:[-1,-1]}],d:1600}
};

export const hasFig = (id) => !!FIG[id];
export { figStatic };

/** Animation in einem <svg> abspielen; gibt eine Stopp-Funktion zurück. */
export function play(svg, id) {
  const F = FIG[id];
  if (!F) return () => {};
  const t0 = performance.now();
  const dur = (F.d * F.f.length) / 2;
  let raf = 0;
  const loop = (t) => {
    if (!svg.isConnected) return;
    svg.innerHTML = figSVG(J_(F, poseAt(F, ((t - t0) / dur) % 1)), F.p);
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  return () => { cancelAnimationFrame(raf); svg.innerHTML = figStatic(id); };
}
