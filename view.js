"use strict";
const $=i=>document.getElementById(i),C=$('box'),ctx=C.getContext('2d'),fmt=x=>Number.isFinite(x)?String(+x.toPrecision(6)):'undefined / overflow';
const examples=[
 ['Two kinks','min(x,2*y)','min(2*x,y)'],
 ['Cobb–Douglas','x^2*y','x*y^2'],
 ['Log utility','2*ln(x)+ln(y)','ln(x)+2*ln(y)'],
 ['Identical slopes','x+y','x+y'],
 ['Opposing slopes','2*x+y','x+2*y'],
 ['Kink and substitutes','min(2*x,y)','3*x+2*y'],
 ['Flat regions','where(x,5,0,1)','where(x,5,0,1)'],
 ['Bliss points','-(x-4)^2-(y-6)^2','-(x-3)^2-(y-7)^2'],
 ['Nested log and exp','ln(1+exp(x*y))','exp(ln(x)+2*ln(y))'],
 ['Mixed exponential','ln(1+x)+exp(y/4)','exp(x/4)+ln(1+y)'],
 ['Discontinuity','where(x,4,y,10+y)','x+y'],
 ['Free good','y','y'],['Nonconvex','x^2+y^2','x^2+y^2'],
 ['Neutral and bad','-abs(x-5)','-abs(y-2)']
];
examples.forEach(([s],i)=>$('preset').add(new Option(s,i)));
$('preset').add(new Option('Custom preferences','custom'));
const model=['a','b','X','Y','depth'],coords=['x','y','wx','wy','p'],get=keys=>Object.fromEntries(keys.map(k=>[k,$(k).value.trim()]));
let R,A,B,worker;
const encode=v=>JSON.stringify(v,(k,a)=>typeof a==='bigint'?String(a):a);
function save(src,name){let a=document.createElement('a');a.download=name;a.href=src;a.click()}
function reset(){
 worker?.terminate();R=null;ctx.clearRect(0,0,1440,1440);
 for(let i of ['info','counts','point','why','overlay','replayed'])$(i).textContent='';
 for(let i of ['export','eq','png'])$(i).disabled=true;
 $('meter').firstChild.style.width='0%';$('badge').textContent='Inputs changed · certify again'
}
function run(replay=null){
 reset();$('badge').textContent='Checking the full box…';
 if(location.protocol==='file:'){$('badge').textContent='Open via a web server. See README.';return}
 const input=get(model);
 let match=examples.findIndex(([,a,b])=>a===input.a&&b===input.b);
 $('preset').value=match<0?'custom':String(match);
 worker=new Worker('worker.js');
 worker.onerror=()=>{$('badge').textContent='Worker failed. Check file paths and reload.'};
 worker.onmessage=({data})=>{
  worker.terminate();
  if(data.error){$('badge').textContent=data.error;return}
  R=data;A=parse(input.a);B=parse(input.b);
  if(replay)$('replayed').textContent=encode(replay)===encode(R)?'Recomputed certificate matches.':'Mismatch. Showing the recomputed result.';
  $('export').disabled=false;summary();
  let adjusted=[];
  for(let [k,total] of [['x',R.X],['y',R.Y],['wx',R.X],['wy',R.Y]]){
   try{if(cmp(rat($(k).value),total)>0){$(k).value=str(div(total,Q(2)));adjusted.push(k)}}catch{}
  }
  if(adjusted.length)$('counts').textContent+='\nOut-of-box coordinates moved to their midpoints: '+adjusted.join(', ')+'.';
  show()
 };
 worker.postMessage(input)
}
function preset(){
 if($('preset').value==='custom')$('preset').value='0';
 let [name,a,b]=examples[$('preset').value];
 Object.entries({a,b,X:10,Y:10,wx:3,wy:7,x:4,y:6,p:name==='Free good'?'0':'1/2'}).forEach(([k,v])=>$(k).value=v);
 run()
}
function summary(){
 let {X,Y,kind}=R,info,why,counts,coverage=100;
 if(kind==='linear'){
  $('badge').textContent='Exact · piecewise linear';
  info='Every allocation classified\n'+R.polys.length+' projected improvement regions.';
  counts=R.geometry?'Efficient area fraction  '+str(R.geometry.fraction)+'\n'+(sg(R.geometry.fraction)?'Area excludes lower-dimensional pieces.':R.geometry.shapes.length?'The efficient set has zero area but is nonempty.':'The efficient set is empty.'):'Exact inequalities available. Rendering uses a sampled preview.';
  why='For every pair of utility branches, eliminate the two alternative coordinates subject to feasibility, two weak gains and a positive sum of gains. The complement of the projected union is exactly the Pareto set. Strict inequalities retain boundary information.'
 }else if(kind==='segment'){
  $('badge').textContent='Exact · bliss points';
  info='Every allocation classified\nEfficient set from ('+R.start.map(str).join(', ')+') to ('+R.end.map(str).join(', ')+').';
  counts='The closed segment has zero area.';
  why='Each utility falls with squared distance from its ideal in a common weighted metric. Projection onto the segment between the ideals strictly improves both utilities off the segment. On the segment the triangle inequality rules out improvement.'
 }else if(kind==='cobb'){
  $('badge').textContent='Exact · Cobb–Douglas';
  let [a,b,g,h]=R.A,[c,d,r,s]=R.B,m=mul(a,d),n=mul(b,c);
  info='Every admissible allocation classified\nEfficient exactly when\n'+str(m)+' ('+str(X)+' − x)y = '+str(n)+' x('+str(Y)+' − y)\non the utility domain.';
  counts='Domain of A coordinates\n0 '+(g?'<':'≤')+' x '+(r?'<':'≤')+' '+str(X)+'\n0 '+(h?'<':'≤')+' y '+(s?'<':'≤')+' '+str(Y)+'\nEfficient area is zero.';
  why='Order-preserving transformations give positive-exponent products. Strict concavity of log preferences on positive bundles makes interior tangency sufficient. On the boundary only the two full-transfer corners can be efficient, when defined. Open endpoints are excluded.'
 }else{
  coverage=100*R.area/(R.M**2);
  $('badge').textContent='Regional · interval bounds';
  info='Certified inefficient area\n'+str(Q(R.area,R.M**2))+' of the box ('+coverage.toFixed(3)+'%).';
  counts='Unresolved area  '+(100-coverage).toFixed(3)+'%\n'+R.cells.length+' rectangles cover the entire box. Gray includes possible domain gaps.';
  why='For each peach rectangle, one feasible allocation beats the upper utility bounds of the whole closed rectangle. The other cells form an outer cover of the efficient set. No claim of efficiency is made for the gray region.'
 }
 $('meter').firstChild.style.width=coverage+'%';$('info').textContent=info;$('counts').textContent=counts;$('why').textContent=why
}
function selection(){
 let [x,y,wx,wy,p]=coords.map(k=>rat($(k).value)),{X,Y}=R;
 if([x,y,wx,wy,p].some((v,i)=>sg(v)<0||cmp(v,[X,Y,X,Y,O][i])>0))throw Error('Check coordinates and price share.');
 return [x,y,wx,wy,p]
}
function region(x,y){
 let {X,Y,M,cells}=R;
 for(let [i,j,w,u,v] of cells){
  if(u===undefined)continue;
  if(cmp(x,mul(X,Q(i,M)))>=0&&cmp(x,mul(X,Q(i+w,M)))<=0&&cmp(y,mul(Y,Q(j,M)))>=0&&cmp(y,mul(Y,Q(j+w,M)))<=0)
   return 'Inefficient throughout this rectangle.\nA = ('+str(mul(X,Q(u,M)))+', '+str(mul(Y,Q(v,M)))+') improves the entire cell.'
 }
 return 'Unresolved. This location may also be outside the utility domain.'
}
function show(){
 if(!R)return;
 $('eq').disabled=true;$('png').disabled=true;ctx.clearRect(0,0,1440,1440);
 try{
 let [x,y,wx,wy,p]=selection(),{X,Y,kind}=R,eq=candidate(R,wx,wy),status=kind==='cover'?region(x,y):exactStatus(R,X,Y,x,y);
 $('eq').disabled=!eq;
 let t='A = ('+str(x)+', '+str(y)+')\nB = ('+str(sub(X,x))+', '+str(sub(Y,y))+')\nUₐ ≈ '+fmt(approx(A,num(x),num(y)))+'   Uᵦ ≈ '+fmt(approx(B,num(sub(X,x)),num(sub(Y,y))))+'\n\n'+status[0].toUpperCase()+status.slice(1);
 if(kind==='linear'){
  let {ir,eq}=checkLinear(R,A,B,x,y,wx,wy,p);
  t+='\nCore membership · '+(ir&&status==='efficient'?'yes':'no')+'\nEquilibrium at p · '+(eq?'yes':'no')
 }else if(kind==='cobb'&&eq){
  t+='\nEquilibrium at p · '+([x,y,p].every((v,i)=>!cmp(v,eq[i]))?'yes':'no')
 }
 if(kind==='segment')t+='\nEquilibrium not tested for this family.';
 if(kind==='cover')t+='\nEquilibrium not tested in regional mode.';
 $('point').textContent=t;draw(...[X,Y,x,y,wx,wy,p].map(num));$('png').disabled=false
 }catch(e){$('point').textContent=e.message}
}
function draw(X,Y,x,y,wx,wy,p){
 const g=ctx,L=66,T=654,W=T-L,U=v=>L+W*v/X,V=v=>T-W*v/Y,peach='#f5dfd2',green='#006b57',gray='#d9dfe9';
 g.setTransform(2,0,0,2,0,0);g.fillStyle='#fff';g.fillRect(0,0,720,720);
 function segment(a,b,c,d,color,width=1){g.beginPath();g.moveTo(a,b);g.lineTo(c,d);g.strokeStyle=color;g.lineWidth=width;g.stroke()}
 function dot(a,b,r,color){g.fillStyle=color;g.beginPath();g.arc(a,b,r,0,7);g.fill()}
 function text(t,a,b,color='#3d4850',font='15px system-ui'){g.font=font;g.textAlign='center';g.fillStyle=color;g.fillText(t,a,b)}
 g.save();g.beginPath();g.rect(L,L,W,W);g.clip();g.fillStyle=R.kind==='cover'?gray:peach;g.fillRect(L,L,W,W);
 if(R.kind==='cover'){
  g.fillStyle=peach;
  for(let [i,j,w,u] of R.cells)if(u!==undefined)g.fillRect(L+W*i/R.M,T-W*(j+w)/R.M,W*w/R.M,W*w/R.M)
 }
 if(R.kind==='linear'&&R.geometry)fillGeometry(R.geometry,green);
 const curves=$('curves').checked,ir=$('ir').checked,imp=$('improve').checked,core=$('core').checked;
 let overlay=[],coreGeom=core&&R.kind==='linear'?coreRegion(R,rat($('wx').value),rat($('wy').value)):null;
 if(curves)overlay.push('Blue A and orange B contours');
 if(ir)overlay.push('blue IR shading');if(imp)overlay.push('gold improvement shading');if(core&&!coreGeom)overlay.push('violet sampled core');
 $('overlay').textContent=overlay.length?overlay.join(', ')+'. These overlays are numerical estimates.':'';
 if(coreGeom)$('overlay').textContent+=' Violet shows the exact piecewise-linear core (area fraction '+str(coreGeom.fraction)+').';
 if(overlay.length||(R.kind==='linear'&&!R.geometry)){
  let n=180,h=W/n,arr=[],a0=approx(A,wx,wy),b0=approx(B,X-wx,Y-wy),ac=approx(A,x,y),bc=approx(B,X-x,Y-y);
  for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
   let l=X*i/n,r=Y*j/n,a=approx(A,l,r),b=approx(B,X-l,Y-r),u=U(l),v=V(r),valid=Number.isFinite(a)&&Number.isFinite(b),ok=valid&&Number.isFinite(a0)&&Number.isFinite(b0)&&a>=a0&&b>=b0;
   if(R.kind==='linear'&&!R.geometry&&!R.polys.some(poly=>poly.every(({f,strict})=>{let z=num(f[0])*l+num(f[1])*r+num(f[4]);return strict?z>0:z>=0}))){g.fillStyle=green;g.fillRect(u-h/2,v-h/2,h+.3,h+.3)}
   let color=ir&&ok?'#246ad84d':null;
   if(imp&&valid&&Number.isFinite(ac)&&Number.isFinite(bc)&&a>=ac&&b>=bc&&(a>ac||b>bc))color='#efb11990';
   let prev=arr.at(-1),down=arr[arr.length-n-1];
   if(curves&&valid)for(let [k,z,w] of [['a',a,ac],['b',b,bc]])if(Number.isFinite(w)&&((i&&Number.isFinite(prev[k])&&(prev[k]<w)!==(z<w))||(j&&Number.isFinite(down[k])&&(down[k]<w)!==(z<w))))color=k==='a'?'#14569d':'#c24d19';
   if(color){g.fillStyle=color;g.fillRect(u-h/2,v-h/2,h+.2,h+.2)}
   arr.push({a,b,u,v,valid,ok})
  }
  if(core&&!coreGeom){
   let sorted=arr.filter(w=>w.valid).sort((a,b)=>b.a-a.a||b.b-a.b),best=-Infinity,prev=-Infinity;
   for(let w of sorted){
    if(w.b>best||w.b===best&&w.a===prev){if(w.ok)dot(w.u,w.v,3.4,'#71359d');best=w.b;prev=w.a}
   }
  }
 }
 if(R.kind==='segment'){
  const [a,b]=R.start.map(num),[c,d]=R.end.map(num);
  segment(U(a),V(b),U(c),V(d),green,5);dot(U(a),V(b),4,green);dot(U(c),V(d),4,green)
 }
 function fillGeometry(geom,green){
  let hasArea=sg(geom.fraction)!==0;
  g.save();g.globalAlpha=hasArea?.73:1;
  // Combine same-colored subcells in a single off-screen mask to hide subdivision edges.
  let layer=document.createElement('canvas');layer.width=layer.height=1440;
  let m=layer.getContext('2d');m.scale(2,2);m.fillStyle=m.strokeStyle=green;
  for(let shape of geom.shapes){
   let [l,r,a,b,c,d]=shape.map(num),u=U(l),v=U(r);
   m.beginPath();
   if(l===r&&a===d){m.arc(u,V(a),hasArea?1.6:3.5,0,7);m.fill()}
   else if(l===r||a===d&&b===c){m.moveTo(u,V(a));m.lineTo(v,V(c));m.lineWidth=hasArea?2.5:5;m.stroke()}
   else{m.moveTo(u,V(a));m.lineTo(v,V(b));m.lineTo(v,V(c));m.lineTo(u,V(d));m.closePath();m.fill()}
  }
  g.drawImage(layer,0,0,720,720);g.restore()
 }

 if(coreGeom)fillGeometry(coreGeom,'#71359d');
 if(R.kind==='cobb'){
  let a=num(mul(R.A[0],R.B[1])),b=num(mul(R.A[1],R.B[0]));
  g.beginPath();for(let i=0;i<=1000;i++){let f=i/1000;g.lineTo(U(X*f),V(Y*b*f/(a*(1-f)+b*f)))}g.strokeStyle=green;g.lineWidth=4;g.stroke()
 }
 for(let i=1;i<10;i++){let k=L+W*i/10;segment(k,L,k,T,'#24262621');segment(L,k,T,k,'#24262621')}
 if($('budget').checked){let angle=Math.atan2(p*X,(1-p)*Y),dx=Math.cos(angle)*1000,dy=Math.sin(angle)*1000;g.setLineDash([8,7]);segment(U(wx)-dx,V(wy)-dy,U(wx)+dx,V(wy)+dy,'#3e4548',2);g.setLineDash([])}
 g.restore();g.lineWidth=1;g.strokeStyle='#56606b';g.strokeRect(L,L,W,W);
 if(R.kind==='cobb'){
  for(let [v,u,r] of [[R.A,L,T],[R.B,T,L]])if(v[2]||v[3]){
   g.setLineDash([3,5]);if(v[2])segment(u,L,u,T,gray,5);if(v[3])segment(L,r,T,r,gray,5);g.setLineDash([]);dot(u,r,6,green);dot(u,r,4,'white')
  }
 }
 for(let i=0;i<=5;i++){
  let k=L+i*W/5;text(fmt(X*i/5),k,T+22);text(fmt(X*(5-i)/5),k,L-13);
  text(fmt(Y*i/5),L-30,T-i*W/5+5);text(fmt(Y*i/5),T+30,k+5)
 }
 text('A   ·   x →',360,706,'#14569d','bold 17px system-ui');text('← x   ·   B',360,22,'#984416','bold 17px system-ui');
 text('y ↑',29,48,'#14569d');text('y ↓',687,678,'#984416');
 for(let [i,j,r,s,color] of [[wx,wy,9,'ω','#191e22'],[x,y,6,'z','#b03419']]){
  dot(U(i),V(j),r+2,'white');dot(U(i),V(j),r,color);text(s,U(i)+(i>X*.92?-17:17),V(j)+(j>Y*.95?23:-11),color,'bold 20px Georgia')
 }
}
C.onclick=e=>{
 if(!R)return;let b=C.getBoundingClientRect(),f=[((e.clientX-b.left)*720/b.width-66)/588,(654-(e.clientY-b.top)*720/b.height)/588];
 if(f.some(v=>v<-.01||v>1.01))return;
 ['x','y'].forEach((k,i)=>$((e.shiftKey?'w':'')+k).value=str(mul(i?R.Y:R.X,Q(Math.round(1000*Math.max(0,Math.min(1,f[i]))),1000))));
 show()
};
$('eq').onclick=()=>{let [,,wx,wy]=selection();candidate(R,wx,wy).forEach((v,i)=>$(['x','y','p'][i]).value=str(v));show()};
$('reset').onclick=preset;$('preset').onchange=()=>{if($('preset').value==='custom'){$('a').focus();$('a').select()}else preset()};$('run').onclick=()=>run();
model.forEach(i=>$(i).oninput=()=>{if(i==='a'||i==='b')$('preset').value='custom';reset()});coords.forEach(i=>$(i).oninput=show);
for(let el of document.querySelectorAll('.layers input'))el.onchange=show;
$('png').onclick=()=>save(C.toDataURL(),'edgeworth.png');
$('export').onclick=()=>{let url=URL.createObjectURL(new Blob([encode(R)],{type:'application/json'}));save(url,'edgeworth-certificate.json');setTimeout(()=>URL.revokeObjectURL(url),10000)};
$('replay').onchange=async e=>{
 try{
  let f=e.target.files[0];if(!f)return;if(f.size>8e6)throw Error('Certificate too large');
  let z=JSON.parse(await f.text());
  for(let k of model)if(typeof z.input?.[k]!=='string')throw Error('Invalid input');
  for(let k of model)$(k).value=z.input[k];
  for(let k of coords)$(k).value=k==='p'?'1/2':'0';
  run(z)
 }catch{$('replayed').textContent='Choose a valid certificate JSON under 8 MB.'}
 e.target.value=''
};
preset();
