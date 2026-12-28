'use strict';
const $=id=>document.getElementById(id);
const canvas=$('box'),plot=allocationPlot(canvas);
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
  ['Free good','y','y'],
  ['Nonconvex','x^2+y^2','x^2+y^2'],
  ['Neutral and bad','-abs(x-5)','-abs(y-2)'],
  ['Max vs. min','max(x,y)','min(x,y)'],
  ['Min vs. max','min(x,y)','max(x,y)'],
  ['Weighted max vs. min','max(3x+y,x+4y)','min(2x,y)'],
  ['Three-way min vs. max','min(x,2*y,x^2*y)','max(2*x,y)']
];
examples.forEach(([name],i)=>$('preset').add(new Option(name,i)));
$('preset').add(new Option('Custom preferences','custom'));
const fields=['a','b','X','Y','depth'],coords=['x','y','wx','wy','p'];
const get=keys=>Object.fromEntries(keys.map(k=>[k,$(k).value.trim()]));
const layers=()=>Object.fromEntries(Array.from(document.querySelectorAll('.layers input'),e=>[e.id,e.checked]));
const encode=v=>JSON.stringify(v,(k,a)=>typeof a==='bigint'?String(a):a);
const fmt=x=>Number.isFinite(x)?String(+x.toPrecision(6)):'Undefined';
const pretty=q=>str(q).length<10?str(q):fmt(num(q));
const text=(id,t)=>$(id).textContent=t;
function notice(id,t='') {text(id,t);$(id).hidden=!t}
function save(src,name){const a=document.createElement('a');a.download=name;a.href=src;a.click()}
function setFields(values){
  for(const [k,v] of Object.entries(values)){
    generated.delete(k);
    if(Array.isArray(v)){
      generated.set(k,v);$(k).value=str(v);
    }else $(k).value=v;
  }
}
let R,A,B,worker,debounce,request=0,solving=false,moveEndowment=false,activeExample=0;
let lastValid,solved,pointTest,fullBoxPair=false,checkCorners=false;
const generated=new Map();

function customMode(on) {
  $('examples').hidden=on;
  $('browse').hidden=!on;
  $('browse').setAttribute('aria-expanded',String(!on));
  if(on)$('preset').value='custom';
}
$('browse').onclick=()=>{
  customMode(false);
  $('preset').focus();
  try{$('preset').showPicker?.()}catch{}
};
function preset(index){
  activeExample=index;
  const [name,a,b]=examples[index];
  setFields({preset:index,a,b,X:10,Y:10,depth:6,wx:3,wy:7,x:4,y:6,p:name==='Free good'?'0':'1/2'});
  customMode(false);
  run();
}
$('preset').onchange=()=>{
  if($('preset').value!=='custom')return preset(Number($('preset').value));
  customMode(true);$('a').focus();$('a').select();
};
$('reset').onclick=()=>{
  document.querySelector('.guide').open=false;
  for(const k of Object.keys(layers()))$(k).checked=k==='curves'||k==='budget';
  setMode(false);preset(activeExample);
};
function cancelSolve(){
  request++;solving=false;solved=null;
  $('eq').removeAttribute('aria-busy');
  $('eq').firstChild.nodeValue='Find equilibrium ';
  $('eqStatus').dataset.state='';
}
function pending(label){
  hideTip();cancelSolve();clearTimeout(debounce);
  worker?.terminate();R=null;lastValid=null;
  $('chart').dataset.pending='';notice('loading',label);
  for(const id of ['eq','png','export'])$(id).disabled=true;
  for(const id of ['error','pointError','priceError','explain'])notice(id);
  for(const id of ['info','counts','why','overlay','replayed','details','eqStatus'])text(id,'');
  for(const id of ['pointStatus','bx','by','ua','ub'])text(id,'–');
  $('pointStatus').dataset.state='';$('badge').dataset.state='';text('badge','Updating');
  $('meter').hidden=true;$('unknown').hidden=true;
}
function fail(reason){
  $('refine').hidden=true;
  notice('error',reason);text('badge','Check inputs');text('loading','Check the economy inputs.');
}
function run(replay=null,repeatSolve=false){
  pending('Computing the Pareto set…');
  if(location.protocol==='file:')return fail('Open the tool via an HTTP server to run the calculations.');
  const input=get(fields);
  for(const [k,label] of [['a','Utility A'],['b','Utility B'],['X','Total X'],['Y','Total Y']]){
    $(k).removeAttribute('aria-invalid');
    try{
      if(k==='a'||k==='b')parse(input[k]);
      else if(sg(rat(input[k]))<=0||num(rat(input[k]))>100000)throw Error('Use a number above 0 and at most 100,000.');
    }catch(e){$(k).setAttribute('aria-invalid','true');return fail(label+' — '+e.message)}
  }
  worker=new Worker('worker.js?v=2');
  worker.onerror=()=>fail('The calculation could not start. Reload the page and try again.');
  worker.onmessage=({data})=>{
    if(data.type==='solve'){
      if(data.id===request)finishSolve(data.error?{status:'unresolved',message:data.error}:data.result);
      return;
    }
    if(data.error)return fail(data.error);
    R=data.result;A=parse(input.a);B=parse(input.b);
    checkCorners=R.kind==='cover'&&hasMaxDemand(R);
    pointTest=makePointTest(R);
    $('export').disabled=false;notice('loading');delete $('chart').dataset.pending;
    if(replay)text('replayed',encode(replay)===encode(R)?'Recomputed certificate matches.':'Mismatch. Showing the recomputed result.');
    summary();
    const adjusted=[];
    for(const [k,total] of [['x',R.X],['y',R.Y],['wx',R.X],['wy',R.Y]]) {
      try{
        if(cmp(read(k),total)>0){setFields({[k]:div(total,Q(2))});adjusted.push(k)}
      }catch{}
    }
    if(adjusted.length)text('counts',$('counts').textContent+'\nMoved out-of-range values to their midpoints ('+adjusted.join(', ')+').');
    show();
    if(repeatSolve&&!$('eq').disabled)$('eq').click();
  };
  worker.postMessage({type:'certify',input});
}
$('run').onclick=()=>run();
for(const id of fields) {
  $(id).oninput=()=>{
    $(id).removeAttribute('aria-invalid');
    if(id!=='depth')customMode(true);
    pending('Updating the graph…');
    debounce=setTimeout(run,id==='depth'?0:450);
  };
  $(id).onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();run()}};
}

function summary(){
  const {kind,X,Y}=R;
  const pair=t=>['max','min'].includes(t[0]) && [t[1][0],t[2][0]].sort().join()==='x,y';
  fullBoxPair=pair(A)&&pair(B)&&A[0]!==B[0]&&!cmp(X,Y);
  $('refine').hidden=kind!=='cover';$('unknown').hidden=kind!=='cover'||!!pointTest;
  $('badge').dataset.state=kind==='cover'?'regional':'exact';
  $('meter').hidden=true;
  function meter(f){
    $('meter').hidden=false;
    $('meter').firstChild.style.width=(100*f)+'%';
  }
  if(kind==='linear'){
    text('badge','Exact · linear pieces');
    const geom=R.geometry;
    if(geom){
      if(sg(geom.fraction))meter(num(geom.fraction));
      text('info',!R.polys.length?'Every allocation is Pareto efficient.':
        sg(geom.fraction)?'Efficient area · '+fmt(100*num(geom.fraction))+'%':
        geom.shapes.length?'The efficient set has zero area.':'The efficient set is empty.');
      text('counts',sg(geom.fraction)?'Efficient area fraction  '+str(geom.fraction):
        geom.shapes.length?'Green lines or points mark efficient allocations.':'Every allocation can be improved.');
    }else{
      text('info','Exact classification, sampled map');
      text('counts','Thin regions may disappear on the grid. Select a point to check it exactly.');
    }
    if(fullBoxPair)notice('explain','The two utilities always add up to '+str(X)+'. A gain for one consumer costs the other exactly as much. Their indifference curves coincide.');
    text('why','For each pair of utility branches, the solver tests whether a feasible trade can make one consumer better off without hurting the other. The efficient set contains all allocations for which this is impossible.');
  }else if(kind==='segment'){
    text('badge','Exact · bliss points');
    text('info','Efficient segment');
    text('counts','From ('+R.start.map(str).join(', ')+') to ('+R.end.map(str).join(', ')+'). The segment has zero area.');
    text('why','Both preferences measure losses from an ideal bundle using the same weighted distance. Projecting onto the segment between the ideals improves both utilities from any point off the segment.');
  }else if(kind==='cobb'){
    text('badge','Exact · Cobb–Douglas');
    const [a,b,g,h]=R.A,[c,d,r,s]=R.B;
    text('info','Efficient curve · zero area');
    text('counts',str(mul(a,d))+' ('+str(X)+' − x)y = '+str(mul(b,c))+' x('+str(Y)+' − y)\n0 '+(g?'<':'≤')+' x '+(r?'<':'≤')+' '+str(X)+', 0 '+(h?'<':'≤')+' y '+(s?'<':'≤')+' '+str(Y));
    text('why','On positive bundles the two consumers have equal marginal rates of substitution along this curve. Open endpoints are outside the utility domain.');
  }else if(pointTest){
    $('badge').dataset.state='exact';
    text('badge','Exact point tests');
    text('info','The map samples the efficient set.');
    text('counts','Hover or select an allocation for an exact test. Thin sets can be hard to see on the grid.');
    text('why','Holding the max utility fixed or higher leaves the other consumer up to two feasible rectangles. The test checks each upper corner and whether a good can be given back without losing utility. The separate regional certificate proves inefficiency on at least '+fmt(100*R.area/R.M**2)+'% of the box.');
  }else{
    const f=R.area/R.M**2;
    text('badge','Regional bounds');text('info','Certified inefficient area · '+fmt(100*f)+'%');
    text('counts','Unresolved area · '+fmt(100*(1-f))+'%\n'+R.cells.length+' rectangles cover the box.');
    text('why','For every certified rectangle, a single feasible allocation improves on all its points. Gray regions may contain efficient, inefficient or undefined bundles.');
  }
}
function read(k){
  const v=$(k).value.trim();
  // Keep exact computed fractions, including long equilibrium coordinates.
  if(generated.has(k)&&str(generated.get(k))===v)return generated.get(k);
  return rat(v);
}
function selection(){
  const values=[],names=['Selected x','Selected y','Initial x','Initial y','Price pₓ'];
  for(const k of coords)$(k).removeAttribute('aria-invalid');
  for(const [i,k] of coords.entries()){
    const limit=[R.X,R.Y,R.X,R.Y,O][i];
    try{
      const v=read(k);
      if(sg(v)<0||cmp(v,limit)>0)throw Error('Enter a value from 0 to '+str(limit)+'.');
      values.push(v);
    }catch(e){
      $(k).setAttribute('aria-invalid','true');
      notice(i<2?'pointError':'priceError',names[i]+' — '+e.message);
      return null;
    }
  }
  return values;
}
function statusAt(x,y,describe=false){
  if(pointTest)return pointTest(x,y);
  if(R.kind!=='cover')return exactStatus(R,R.X,R.Y,x,y);
  // Look up a certified rectangle in grid coordinates, including shared edges.
  const gx=mul(div(x,R.X),Q(R.M)),gy=mul(div(y,R.Y),Q(R.M));
  for(const [i,j,w,u,v] of R.cells)if(u!==undefined&&
    BigInt(i)*gx[1]<=gx[0]&&gx[0]<=BigInt(i+w)*gx[1]&&
    BigInt(j)*gy[1]<=gy[0]&&gy[0]<=BigInt(j+w)*gy[1]){
      if(describe)text('details','A can receive ('+str(mul(R.X,Q(u,R.M)))+', '+str(mul(R.Y,Q(v,R.M)))+') in a trade that improves this allocation.');
      return 'inefficient';
    }
  return 'unresolved';
}
const titleCase=s=>s.charAt(0).toUpperCase()+s.slice(1);
function resultRow(label,value){
  const row=document.createElement('div'),fig=document.createElement('b');
  fig.textContent=value;row.append(label,fig);$('details').append(row);
}
function eqMessage(status,message){
  $('eqStatus').dataset.state=status;text('eqStatus',message);
}
function show(){
  if(!R)return;
  persist();
  hideTip();
  notice('priceError');notice('pointError');
  const values=selection();
  $('eq').disabled=!values||solving||(!checkCorners&&!['linear','cobb'].includes(R.kind));
  $('png').disabled=!values;
  if(!values){
    eqMessage('','Enter valid coordinates and prices to check equilibrium.');
    lastValid=null;text('pointStatus','Check inputs');$('pointStatus').dataset.state='';
    for(const id of ['ua','ub','bx','by','py'])text(id,'–');
    text('details','');return;
  }
  lastValid=values;
  const [x,y,wx,wy,p]=values,{X,Y,kind}=R, bx=sub(X,x),by=sub(Y,y);
  text('details','');
  const status=statusAt(x,y,true);
  text('pointStatus',titleCase(status));$('pointStatus').dataset.state=status;
  for(const [id,q] of [['bx',bx],['by',by],['py',sub(O,p)]]){
    text(id,pretty(q));$(id).title=str(q);
  }
  text('ua',fmt(approx(A,num(x),num(y))));text('ub',fmt(approx(B,num(bx),num(by))));
  let atEquilibrium=false;
  if(kind==='linear'){
    try{
      const {ir,eq}=checkLinear(R,A,B,x,y,wx,wy,p);
      atEquilibrium=eq;
      resultRow('Individually rational',ir?'Yes':'No');
      resultRow('In the core',ir&&status==='efficient'?'Yes':'No');
    }catch{resultRow('Budget check','Unresolved')}
  }else if(kind==='cobb'){
    const z=candidate(R,wx,wy);
    atEquilibrium=!!z&&[x,y,p].every((q,i)=>!cmp(z[i],q));
  }
  if(!solving&&!solved){
    if(checkCorners)eqMessage('','Check whether either single-good demand can clear the markets.');
    else if(!['linear','cobb'].includes(kind))eqMessage('unsupported','Search is available for piecewise-linear and Cobb–Douglas preferences.');
    else if(atEquilibrium)eqMessage('found','The selected allocation clears both markets at these prices.');
    else eqMessage('','Search for prices and a trade that clear both markets.');
  }
  try{
    text('overlay',plot.draw(R,A,B,values,layers(),pointTest));
    if(fullBoxPair&&$('curves').checked)text('overlay','Blue and orange coincide along the same contour. '+$('overlay').textContent);
  }catch(error){
    text('overlay','Could not draw this layer. '+error.message);$('png').disabled=true;
  }
}

function finishSolve(result){
  solving=false;$('eq').removeAttribute('aria-busy');
  $('eq').firstChild.nodeValue='Find equilibrium ';
  if(result.status==='found'){
    solved=result;
    setFields({x:result.x,y:result.y,p:result.p});
    $('budget').checked=true;
    eqMessage('found','Equilibrium found at pₓ = '+str(result.p)+' and pᵧ = '+str(sub(O,result.p))+'.\nA receives ('+str(result.x)+', '+str(result.y)+'). B receives ('+str(sub(R.X,result.x))+', '+str(sub(R.Y,result.y))+').');
    setMode(false);
  }else{
    solved=result;eqMessage(result.status,result.message);
  }
  show();
}
$('eq').onclick=()=>{
  if(!lastValid||solving)return;
  const [,,wx,wy]=lastValid;
  solving=true;$('eq').disabled=true;
  $('eq').setAttribute('aria-busy','true');
  $('eq').firstChild.nodeValue='Searching… ';
  eqMessage('pending','Checking both consumers’ demands at market-clearing prices…');
  worker.postMessage({type:'solve',id:++request,wx,wy});
};
for(const k of coords)$(k).oninput=()=>{cancelSolve();show()};
for(const input of document.querySelectorAll('.layers input'))input.onchange=show;

function setMode(endowment){
  moveEndowment=endowment;
  $('moveZ').setAttribute('aria-pressed',String(!endowment));
  $('moveW').setAttribute('aria-pressed',String(endowment));
  persist();
  const verb=matchMedia('(hover: hover)').matches?'Hover to inspect. Click':'Tap';
  text('instructions',verb+' to move '+(endowment?'ω.':'z.')+(verb==='Tap'?'':' Shift-click to move ω.'));
}
$('moveZ').onclick=()=>setMode(false);
$('moveW').onclick=()=>setMode(true);
function bundleAt(event){
  const pos=plot.positions(event);
  if(!pos||!R||!lastValid)return;
  // Preserve exact coordinates near a marker, even when it lies between pixels.
  const close=([x,y])=>Math.hypot(num(x)/num(R.X)-pos[0],num(y)/num(R.Y)-pos[1]);
  const markers=[lastValid.slice(0,2),lastValid.slice(2,4)].sort((a,b)=>close(a)-close(b));
  if(close(markers[0])*canvas.clientWidth*plot.span<3)return markers[0];
  return pos.map((v,i)=>mul(i?R.Y:R.X,Q(Math.round(v*1000),1000)));
}
function hideTip(){$('tip').hidden=true;$('cross').hidden=true}
function hover(event){
  const point=bundleAt(event);
  if(!point)return hideTip();
  const [x,y]=point, [u,v]=[num(x)/num(R.X),1-num(y)/num(R.Y)];
  const w=canvas.clientWidth,margin=plot.margin*w,span=plot.span*w;
  const px=margin+u*span,py=margin+v*span;
  const tip=$('tip'),cross=$('cross');
  const bundle=(a,b)=>'('+fmt(num(a))+', '+fmt(num(b))+')';
  text('tipA',bundle(x,y));text('tipB',bundle(sub(R.X,x),sub(R.Y,y)));
  text('tipStatus',titleCase(statusAt(x,y)));
  tip.hidden=false;cross.hidden=false;
  const left=px+tip.offsetWidth+16<=w?px+14:px-tip.offsetWidth-14;
  const top=py>=tip.offsetHeight+16?py-tip.offsetHeight-14:py+14;
  tip.style.left=Math.max(0,Math.min(left,w-tip.offsetWidth))+'px';
  tip.style.top=Math.min(top,w-tip.offsetHeight)+'px';
  Object.assign(cross.children[0].style,{left:px+'px',top:margin+'px',height:span+'px'});
  Object.assign(cross.children[1].style,{top:py+'px',left:margin+'px',width:span+'px'});
}
canvas.onpointermove=e=>{if(e.pointerType!=='touch')hover(e)};
canvas.onpointerleave=canvas.onpointercancel=canvas.onblur=hideTip;
function movePoint(x,y,endowment){
  cancelSolve();
  if(endowment)setFields({wx:x,wy:y});
  else setFields({x,y});
  show();
}
canvas.onclick=e=>{
  const point=bundleAt(e);
  if(!point)return;
  movePoint(...point,e.shiftKey||moveEndowment);
  hover(e);
};
canvas.onkeydown=e=>{
  if(e.key==='Escape')return hideTip();
  const step={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[e.key];
  if(!step||!lastValid)return;
  e.preventDefault();
  const w=e.shiftKey||moveEndowment;
  const point=step.map((v,i)=>{
    const total=i?R.Y:R.X;
    const q=add(lastValid[(w?2:0)+i],mul(total,Q(v,e.altKey?1000:100)));
    return sg(q)<0?Z:cmp(q,total)>0?total:q;
  });
  movePoint(...point,w);
};
$('png').onclick=()=>save(canvas.toDataURL(),'edgeworth.png');
$('export').onclick=()=>{
  const url=URL.createObjectURL(new Blob([encode(R)],{type:'application/json'}));
  save(url,'edgeworth-certificate.json');setTimeout(()=>URL.revokeObjectURL(url),10000);
};
$('replay').onchange=async e=>{
  try{
    const f=e.target.files[0];if(!f)return;
    if(f.size>8e6)throw Error('Certificate too large');
    const z=JSON.parse(await f.text());
    for(const k of fields)if(typeof z.input?.[k]!=='string')throw Error('Invalid input');
    for(const k of fields)$(k).value=z.input[k];
    setFields({x:0,y:0,wx:0,wy:0,p:'1/2'});
    customMode(true);run(z);
  }catch{text('replayed','Choose a valid certificate JSON under 8 MB.')}
  e.target.value='';
};
// Store inputs only. Rebuild the model and verify any requested equilibrium on reload.
const storageKey='edgeworth:workspace:v1';
let ready=false;
function persist(){
  if(!ready)return;
  const state={
    fields:Object.fromEntries([...fields,...coords].map(k=>[k,$(k).value])),preset:$('preset').value,activeExample,
    custom:$('examples').hidden,layers:layers(),moveEndowment,
    repeatSolve:!!solved||solving,guide:document.querySelector('.guide').open
  };
  try{localStorage.setItem(storageKey,JSON.stringify(state))}
  catch{notice('storageWarning','Browser storage is unavailable. Reloading may reset your inputs.')}
}
function restore(){
  let state;
  try{state=JSON.parse(localStorage.getItem(storageKey))}catch{return false}
  if(!state||![...fields,...coords].every(k=>typeof state.fields?.[k]==='string'&&state.fields[k].length<=600))return false;
  for(const k of [...fields,...coords]){
    const value=state.fields[k];
    $(k).value=value;
    // A generated equilibrium fraction can exceed the typed input length limit.
    if(coords.includes(k)&&value.length>22&&/^-?\d{1,250}\/[1-9]\d{0,249}$/.test(value))
      generated.set(k,Q(...value.split('/')));
  }
  for(const k of Object.keys(layers()))if(typeof state.layers?.[k]==='boolean')$(k).checked=state.layers[k];
  document.querySelector('.guide').open=!!state.guide;
  activeExample=Number.isInteger(state.activeExample)&&examples[state.activeExample]?state.activeExample:0;
  $('preset').value=state.preset;
  customMode(!!state.custom);setMode(!!state.moveEndowment);
  run(null,!!state.repeatSolve);
  return true;
}
if(!restore()){setMode(false);preset(0)}
ready=true;
document.addEventListener('input',persist);
document.addEventListener('change',persist);
document.querySelector('.guide').addEventListener('toggle',persist);
window.addEventListener('pagehide',persist);
$('reset').addEventListener('click',persist);
