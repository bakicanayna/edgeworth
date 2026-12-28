"use strict";
// Reduced rational arithmetic. No machine floats enter the proof predicates.
function gcd(a,b){while(b)[a,b]=[b,a%b];return a<0n?-a:a}
function Q(a,b=1n){
 a=BigInt(a);b=BigInt(b);if(!b)throw Error("Division by zero");
 let g=gcd(a,b)*(b<0n?-1n:1n);return [a/g,b/g]
}
const Z=Q(0),O=Q(1),N=Q(-1),add=([a,b],[c,d])=>Q(a*d+b*c,b*d),
 mul=([a,b],[c,d])=>Q(a*c,b*d),neg=([a,b])=>[-a,b],sub=(a,b)=>add(a,neg(b)),
 div=([a,b],[c,d])=>Q(a*d,b*c),sg=a=>a[0]>0n?1:a[0]<0n?-1:0,
 cmp=(a,b)=>sg(sub(a,b)),str=([a,b])=>b===1n?String(a):a+'/'+b,
 num=([a,b])=>Number(a)/Number(b),rat=s=>{
 let t=String(s).trim().split('/');
 if(t.length>2||t.some(v=>v.length>22||!/^[-]?(?:\d+\.?\d*|\.\d+)$/.test(v)))throw Error('Use decimals or fractions');
 let a=t.map(v=>Q(v.replace('.',''),10n**BigInt((v.split('.')[1]||'').length)));
 return div(a[0],a[1]||O)
};
function parse(s){
 if(s.length>600)throw Error('Expression too long');
 const tokens=s.toLowerCase().replaceAll('**','^').match(/\d+\.?\d*|\.\d+|[a-z]+|[^\s]/g)||[];
 // Accept coefficients such as 2x and 0.5 Y without joining arbitrary tokens.
 let t=[],i=0;
 for(let token of tokens){
  if((token==='x'||token==='y')&&/\d/.test(t.at(-1)))t.push('*');
  t.push(token)
 }
 if(t.length>180)throw Error('Use at most 180 tokens per utility');
 function take(k){if(t[i++]!==k)throw Error('Expected '+k)}
 function readArgument(){take(',');return read()}
 function read(m=0){
  let k=t[i++],a;
  if(!k)throw Error('Incomplete expression');
  if(k==='-'){let w=read(3);a=w[0]==='c'?['c',neg(w[1])]:['*',['c',N],w]}
  else if(k==='('){a=read();take(')')}
  else if(k==='x'||k==='y')a=[k];
  else if(/^[.0-9]/.test(k))a=['c',rat(k)];
  else{
   if(k==='ln')k='log';
   if(!['log','exp','sqrt','abs','min','max','where'].includes(k))throw Error('Unknown token '+k);
   take('(');a=[k,read()];
   if(k==='min'||k==='max'){
    if(t[i]!==',')throw Error(k+' needs at least two expressions separated by commas.');
    // Fold any additional operands into the same binary tree used by all solvers.
    a.push(readArgument());
    while(t[i]===',')a=[k,a,readArgument()];
   }else if(k==='where'){
    for(let j=0;j<3;j++)a.push(readArgument())
   }
   take(')');if(k==='sqrt')a=['^',a[1],['c',Q(1,2)]]
  }
  while(i<t.length){
   let op=t[i],p={'+':1,'-':1,'*':2,'/':2,'^':4}[op];
   if(typeof p!=='number'||p<m)break;
   i++;let b=read(p+(op!=='^'?1:0));
   if(op==='^'){
    if(b[0]!=='c'||!sg(b[1])||b[1][0]<-64n||b[1][0]>64n||b[1][1]>64n)throw Error('Use rational powers up to 64, or exp(b*ln(a)) for positive bases');
   }else if(a[0]==='c'&&b[0]==='c'){
    a=['c',({'+':add,'-':sub,'*':mul,'/':div})[op](a[1],b[1])];continue
   }
   a=[op,a,b]
  }
  return a
 }
 let a=read();if(i!==t.length)throw Error('Unexpected '+t[i]+'. Use * for multiplication.');return a
}
function approx(t,x,y){
 const [k,a,b,c,d]=t;if(k==='c')return num(a);if(k==='x')return x;if(k==='y')return y;
 const u=approx(a,x,y),v=b?approx(b,x,y):0;if(!Number.isFinite(u)||!Number.isFinite(v))return NaN;
 switch(k){
 case '+':return u+v;case '-':return u-v;case '*':return u*v;case '/':return u/v;
 case '^':return u<0&&b[1][1]%2n?((-1)**Number(b[1][0]))*((-u)**v):u**v;
 case 'where':return approx(u<=v?c:d,x,y);
 default:return Math[k](u,v)
 }
}
function strip(t){
 let [k,a,b]=t;
 if(k==='exp')return strip(a);
 if((k==='+'||k==='-')&&b[0]==='c')return strip(a);
 if(k==='+'&&a[0]==='c')return strip(b);
 if((k==='*'||k==='/')&&b[0]==='c'&&sg(b[1])>0)return strip(a);
 if(k==='*'&&a[0]==='c'&&sg(a[1])>0)return strip(b);
 if(k==='log'&&(a[0]==='exp'||(a[0]==='+'&&a[1][0]==='c'&&sg(a[1][1])>=0&&a[2][0]==='exp')))return strip(a);
 return t
}
function cobb(t){
 function walk(e,l=false){
  let [k,a,b]=e;
  if(k==='c'&&(l||sg(a)>0))return [Z,Z,false,false];
  if(l&&k==='log'){let [i,j]=walk(a);return [i,j,!!sg(i),!!sg(j)]}
  if(!l&&k==='x')return [O,Z,false,false];
  if(!l&&k==='y')return [Z,O,false,false];
  if((l&&k==='+')||(!l&&k==='*')){
   let [i,j,g,h]=walk(a,l),[u,v,r,s]=walk(b,l);return [add(i,u),add(j,v),g||r,h||s]
  }
  if(l&&k==='*'&&b[0]==='c')[a,b]=[b,a];
  if(l&&k==='/'&&b[0]==='c'){[k,a,b]=['*',['c',div(O,b[1])],a]}
  if(l&&k==='*'&&a[0]==='c'&&sg(a[1])>0){let [i,j,g,h]=walk(b,l);return [mul(i,a[1]),mul(j,a[1]),g,h]}
  if(!l&&k==='^'&&sg(b[1])>0){let [i,j]=walk(a);return [mul(i,b[1]),mul(j,b[1]),false,false]}
  throw Error('Not a monomial')
 }
 for(let l of [false,true])try{let w=walk(strip(t),l);if(sg(w[0])&&sg(w[1]))return w}catch{}
 return null
}
// Affine forms on (x,y,u,v,1). A constraint is f >= 0, or f > 0.
const sum=(a,b)=>a.map((v,i)=>add(v,b[i])),scale=(a,s)=>a.map(v=>mul(v,s)),
 diff=(a,b)=>sum(a,scale(b,N)),K=v=>[Z,Z,Z,Z,v],unit=i=>K(Z).map((v,j)=>i===j?O:v),
 test=(f,strict=false)=>({f,strict});
function simple(C){
 let keep=new Map();
 for(let {f,strict} of C){
  const first=f.slice(0,4).find(sg);
  if(!first){if(sg(f[4])<(strict?1:0))return null;continue}
  f=scale(f,div(Q(sg(first)),first));
  const key=f.slice(0,4).map(str).join(','),old=keep.get(key);
  if(!old||cmp(f[4],old.f[4])<0||(strict&&!cmp(f[4],old.f[4])))keep.set(key,{f,strict})
 }
 return [...keep.values()]
}
function project(C,indices){
 let v=simple(C);
 for(let i of indices){
  if(!v)return null;
  let p=[],n=[],r=[];
  for(let h of v)(sg(h.f[i])>0?p:sg(h.f[i])<0?n:r).push(h);
  if(p.length*n.length>1200)throw Error('Projection limit');
  for(let a of p)for(let b of n)r.push(test(sum(scale(a.f,neg(b.f[i])),scale(b.f,a.f[i])),a.strict||b.strict));
  v=simple(r)
 }
 return v
}
function branches(t,x,y){
 let [k,a,b,c,d]=t;
 if(k==='x'||k==='y'||k==='c')return [{f:k==='x'?x:k==='y'?y:K(a),g:[]}];
 if(k==='abs'){
  let h=branches(a,x,y);
  if(h.length>10)throw Error('Branch limit');
  return h.flatMap(({f,g})=>[{f,g:[...g,test(f)]},{f:scale(f,N),g:[...g,test(scale(f,N),true)]}])
 }
 if(!['+','-','*','/','min','max','where'].includes(k))throw Error('Nonlinear');
 let A=branches(a,x,y),B=branches(b,x,y),R=[],T=c?branches(c,x,y):[],F=d?branches(d,x,y):[];
 for(let l of A)for(let r of B){
  let g=l.g.concat(r.g),u=l.f,v=r.f;
  if(k==='+'||k==='-')R.push({f:k==='+'?sum(u,v):diff(u,v),g});
  else if(k==='*'||k==='/'){
   if(!v.slice(0,4).some(sg))R.push({f:scale(u,k==='*'?v[4]:div(O,v[4])),g});
   else if(k==='*'&&!u.slice(0,4).some(sg))R.push({f:scale(v,u[4]),g});
   else throw Error('Nonlinear')
  }else{
   let f=diff(v,u);
   if(k==='where'){
    for(let w of T)R.push({f:w.f,g:[...g,...w.g,test(f)]});
    for(let w of F)R.push({f:w.f,g:[...g,...w.g,test(diff(u,v),true)]})
   }else{
    R.push({f:k==='min'?u:v,g:[...g,test(f)]},{f:k==='min'?v:u,g:[...g,test(diff(u,v),true)]})
   }
  }
  if(R.length>20)throw Error('Branch limit')
 }
 return R
}
function box(X,Y,i=0){return [unit(i),unit(i+1),diff(K(X),unit(i)),diff(K(Y),unit(i+1))].map(f=>test(f))}
function parts(A,B,X,Y,i){
 let x=unit(i),y=unit(i+1),P=branches(strip(A),x,y),R=branches(strip(B),diff(K(X),x),diff(K(Y),y)),out=[];
 for(let a of P)for(let b of R){
  let g=[...box(X,Y,i),...a.g,...b.g];if(project(g,[i,i+1]))out.push({a:a.f,b:b.f,g})
 }
 if(!out.length||out.length>14)throw Error('Branch limit');return out
}
function eliminate(A,B,X,Y){
 const current=parts(A,B,X,Y,0),alternative=parts(A,B,X,Y,2),polys=[];
 for(let s of current)for(let t of alternative){
  let da=diff(t.a,s.a),db=diff(t.b,s.b);
  let h=project([...s.g,...t.g,test(da),test(db),test(sum(da,db),true)],[2,3]);
  if(h&&project(h,[0,1]))polys.push(h)
 }
 return {kind:'linear',polys,current}
}
const val=(f,x,y)=>add(f[4],add(mul(f[0],x),mul(f[1],y))),
 inside=(g,x,y)=>g.every(({f,strict})=>sg(val(f,x,y))>=(strict?1:0));
function exactStatus(R,X,Y,x,y){
 if(R.kind==='segment')return onSegment(R,x,y)?'efficient':'inefficient';
 if(R.kind==='linear')return R.polys.some(g=>inside(g,x,y))?'inefficient':'efficient';
 let [a,b,g,h]=R.A,[c,d,r,s]=R.B;
 if((g&&!sg(x))||(h&&!sg(y))||(r&&!cmp(x,X))||(s&&!cmp(y,Y)))return 'undefined';
 let lhs=mul(mul(a,d),mul(sub(X,x),y)),rhs=mul(mul(b,c),mul(x,sub(Y,y)));
 return cmp(lhs,rhs)?'inefficient':'efficient'
}
function checkLinear(R,A,B,x,y,wx,wy,p){
 let q=sub(O,p),at=(i,j)=>{let s=R.current.find(z=>inside(z.g,i,j));return [val(s.a,i,j),val(s.b,i,j)]},
 here=at(x,y),end=at(wx,wy),ir=here.every((a,i)=>cmp(a,end[i])>=0);
 let eq=!sg(add(mul(p,sub(x,wx)),mul(q,sub(y,wy))));
 if(eq)for(let [i,t] of [A,B].entries()){
  let X=unit(0),Y=unit(1),cost=sum(scale(X,p),scale(Y,q)),m=add(mul(p,i?sub(R.X,wx):wx),mul(q,i?sub(R.Y,wy):wy));
  for(let w of branches(strip(t),X,Y)){
   if(project([...w.g,test(X),test(Y),test(diff(K(m),cost)),test(diff(w.f,K(here[i])),true)],[0,1]))eq=false
  }
 }
 return {ir,eq}
}
// Outward-rounded fixed-point intervals. S is the denominator of every endpoint.
const S=1n<<64n,lo=(a,b)=>{if(b<0n)return lo(-a,-b);return a/b-(a%b<0n?1n:0n)},
 hi=(a,b)=>-lo(-a,b),low=(a,b)=>a<b?a:b,high=(a,b)=>a>b?a:b,
 interval=([a,b])=>[lo(a*S,b),hi(a*S,b)],
 plus=([a,b],[c,d])=>[a+c,b+d],minus=([a,b])=>[-b,-a],
 times=([a,b],[c,d])=>{let t=[a*c,a*d,b*c,b*d];return [lo(t.reduce(low),S),hi(t.reduce(high),S)]},
 inv=([a,b])=>{if(a<=0n&&b>=0n)throw Error('Pole');return [lo(S*S,b),hi(S*S,a)]};
function limit(z){if(z[0]<-(1n<<500n)||z[1]>(1n<<500n))throw Error('Range');return z}
function exponential(x){
 if(x<0n)return inv(exponential(-x));
 if(x>240n*S)throw Error('Range');
 let d=1n;while(x>d*S/2n)d*=2n;
 let u=[lo(x,d),hi(x,d)],term=[S,S],sum=term;
 for(let i=1n;i<=18n;i++){
  let [a,b]=times(term,u);term=[lo(a,i),hi(b,i)];sum=plus(sum,term)
 }
 // Remainder <= 2 times term 19 for 0 <= u <= 1/2.
 sum[1]+=2n*hi(times(term,u)[1],19n);
 while(d>1n){sum=limit(times(sum,sum));d/=2n}
 return sum
}
function logUnit(x,s){
 // log(x/s) = 2 atanh((x-s)/(x+s)), argument in [0,1/3].
 let u=[lo((x-s)*S,x+s),hi((x-s)*S,x+s)],v=times(u,u),p=u,a=0n,b=0n;
 for(let i=1n;i<43n;i+=2n){a+=lo(p[0],i);b+=hi(p[1],i);p=times(p,v)}
 return [2n*a,2n*b+3n*hi(p[1],43n)]
}
const L2=logUnit(2n,1n);
function logarithm(x){
 if(x<=0n)throw Error('Log domain');
 let s=S,k=0n;while(x<s){x*=2n;k--}while(x>=2n*s){s*=2n;k++}
 return plus(logUnit(x,s),k>=0n?[k*L2[0],k*L2[1]]:[k*L2[1],k*L2[0]])
}
function root(x,n){
 if(n===1n)return [x,x];
 if(x<0n){if(n%2n===0n)throw Error('Root domain');return minus(root(-x,n))}
 let target=x*S**(n-1n),a=0n,b=high(S,x)+1n;
 while(b-a>1n){let c=(a+b)/2n;if(c**n<=target)a=c;else b=c}
 return [a,a**n===target?a:b]
}
function power([a,b],[m,n]){
 let u=[root(a,n)[0],root(b,n)[1]],r=[S,S],k=m<0n?-m:m;
 while(k){if(k%2n)r=limit(times(r,u));k/=2n;if(k)u=limit(times(u,u))}
 return m<0n?inv(r):r
}
function enclose(t,x,y){
 let [k,a,b,c,d]=t;
 if(k==='c')return interval(a);if(k==='x')return x;if(k==='y')return y;
 let u=enclose(a,x,y),v=b&&k!=='^'?enclose(b,x,y):null;
 switch(k){
 case '+':return limit(plus(u,v));case '-':return limit(plus(u,minus(v)));
 case '*':return limit(times(u,v));case '/':return limit(times(u,inv(v)));
 case '^':return power(u,b[1]);
 case 'exp':return [exponential(u[0])[0],exponential(u[1])[1]];
 case 'log':return [logarithm(u[0])[0],logarithm(u[1])[1]];
 case 'abs':return u[0]>=0n?u:u[1]<=0n?minus(u):[0n,high(-u[0],u[1])];
 case 'min':return [low(u[0],v[0]),low(u[1],v[1])];
 case 'max':return [high(u[0],v[0]),high(u[1],v[1])];
 case 'where':
  if(u[1]<=v[0])return enclose(c,x,y);
  if(u[0]>v[1])return enclose(d,x,y);
  let l=enclose(c,x,y),r=enclose(d,x,y);return [low(l[0],r[0]),high(l[1],r[1])]
 }
 throw Error('Unsupported operation')
}
function cover(A,B,X,Y,depth){
 let M=2**depth,W=[],cells=[],area=0,span=(T,i,j)=>[interval(mul(T,Q(i,M)))[0],interval(mul(T,Q(j,M)))[1]];
 function bounds(i,j,w){
  try{return [enclose(A,span(X,i,i+w),span(Y,j,j+w)),enclose(B,span(X,M-i-w,M-i),span(Y,M-j-w,M-j))]}
  catch{return null}
 }
 let step=Math.max(1,M/64);
 for(let i=0;i<=M;i+=step)for(let j=0;j<=M;j+=step){
  let v=bounds(i,j,0);if(v)W.push([i,j,v[0][0],v[1][0]])
 }
 W.sort((a,b)=>a[2]>b[2]?-1:a[2]<b[2]?1:a[3]>b[3]?-1:a[3]<b[3]?1:0);
 let front=[];for(let a of W)if(!front.length||a[3]>front.at(-1)[3])front.push(a);
 function split(i,j,w){
  let v=bounds(i,j,w),u=v?.[0][1],z=v?.[1][1],f=v&&front.find(a=>a[2]>=u&&a[3]>=z&&(a[2]>u||a[3]>z));
  if(f){cells.push([i,j,w,f[0],f[1],u,z,f[2],f[3]]);area+=w*w;return}
  if(w===1){cells.push([i,j,w]);return}
  let h=w/2;for(let a of [i,i+h])for(let b of [j,j+h])split(a,b,h)
 }
 split(0,0,M);return {kind:'cover',M,cells,area}
}
function certify(d){
 let A=parse(d.a),B=parse(d.b),X=rat(d.X),Y=rat(d.Y);
 if([X,Y].some(v=>sg(v)<=0||num(v)>1e5))throw Error('Totals must be positive and at most 100,000.');
 let a=cobb(A),b=cobb(B),R;
 if(a&&b)R={kind:'cobb',A:a,B:b};
 else try{R=segmentSet(A,B,X,Y)||eliminate(A,B,X,Y)}catch{
  R=cover(A,B,X,Y,[4,5,6,7].includes(+d.depth)?+d.depth:5)
 }
 return {...R,X,Y,input:{a:d.a,b:d.b,X:d.X,Y:d.Y,depth:d.depth}}
}
function candidate(R,wx,wy){
 let {X,Y}=R;
 if(R.kind==='cobb'){
  let [a,b]=R.A,[c,d]=R.B,r=div(a,add(a,b)),s=div(c,add(c,d)),
  t=div(add(mul(r,wy),mul(s,sub(Y,wy))),add(mul(sub(O,r),wx),mul(sub(O,s),sub(X,wx)))),
  m=add(mul(t,wx),wy),x=div(mul(r,m),t),y=mul(sub(O,r),m);
  if(exactStatus(R,X,Y,x,y)==='efficient')return [x,y,div(t,add(t,O))]
 }
 if(R.kind==='linear'&&R.current.length===1){
  let {a,b}=R.current[0],c=neg(b[0]),d=neg(b[1]);
  if([a[0],a[1],c,d].some(v=>sg(v)<=0))return;
  let l=div(a[0],a[1]),h=div(c,d),k=cmp(l,h)>=0;
  if(k)[l,h]=[h,l];
  let i=k?wx:sub(X,wx),j=k?wy:sub(Y,wy),t=cmp(X,i)?div(j,sub(X,i)):h;
  if(cmp(t,l)<0)t=l;if(cmp(t,h)>0)t=h;
  let m=add(mul(t,wx),wy),x=k?div(m,t):div(sub(m,Y),t);
  if(sg(x)<0)x=Z;if(cmp(x,X)>0)x=X;
  return [x,sub(m,mul(t,x)),div(t,add(t,O))]
 }
}
if(typeof module!=='undefined')module.exports={certify,rat,str,exactStatus,checkLinear,parse,cover,interval,enclose,exp:exponential,log:logarithm,S,approx,candidate};
// Exact vertical decomposition of the complement of a union of convex cells.
// Each boundary is an affine y(x). Between consecutive events the order is fixed.
function geometry(R,edgesOnly=false){
 const {polys,X,Y}=R,events=new Map(),lines=new Map();
 if(polys.length>45)return null;
 function event(x){if(sg(x)>=0&&cmp(x,X)<=0)events.set(str(x),x)}
 function line(m,b){let l={m,b};lines.set(str(m)+','+str(b),l);return l}
 event(Z);event(X);line(Z,Z);line(Z,Y);
 if(edgesOnly){
  // Elimination can generate many redundant inequalities. For complex
  // regions only the edges of the clipped polygons can change membership.
  for(let g of polys){
   const points=clippedVertices(g,X,Y);
   points.forEach(([x,y],i)=>{
    const [u,v]=points[(i+1)%points.length];
    event(x);
    if(cmp(u,x)){
     const m=div(sub(v,y),sub(u,x));
     line(m,sub(y,mul(m,x)))
    }else if(points.length<=2)line(Z,y)
   })
  }
 }else for(let g of polys)for(let {f} of g){
  let [a,b,,,c]=f;
  if(sg(b))line(div(neg(a),b),div(neg(c),b));
  else if(sg(a))event(div(neg(c),a))
 }
 let L=[...lines.values()],at=(l,x)=>add(mul(l.m,x),l.b);
 if(L.length>45)return edgesOnly?null:geometry(R,true);
 for(let i=0;i<L.length;i++)for(let j=0;j<i;j++){
  let a=L[i],b=L[j];if(!cmp(a.m,b.m))continue;
  let x=div(sub(b.b,a.b),sub(a.m,b.m)),y=at(a,x);if(sg(y)>=0&&cmp(y,Y)<=0)event(x)
 }
 let V=[...events.values()].sort(cmp),shapes=[],area=Z;
 if(V.length*L.length*Math.max(1,polys.length)>30000)return edgesOnly?null:geometry(R,true);
 function slice(l,r){
  let x=div(add(l,r),Q(2)),lines=L.map(v=>[v,at(v,x)]).filter(([,y])=>sg(y)>=0&&cmp(y,Y)<=0).sort((a,b)=>cmp(a[1],b[1]));
  function record(u,v){
   let a=at(u,l),b=at(u,r),c=at(v,r),d=at(v,l);
   shapes.push([l,r,a,b,c,d]);
   area=add(area,mul(sub(r,l),div(add(sub(d,a),sub(c,b)),Q(2))))
  }
  for(let i=0;i<lines.length;i++){
   let [u,y]=lines[i],next=lines[i+1];
   if((!i||cmp(y,lines[i-1][1]))&&!polys.some(g=>inside(g,x,y)))record(u,u);
   if(next&&cmp(next[1],y)&&!polys.some(g=>inside(g,x,div(add(y,next[1]),Q(2)))))record(u,next[0]);
  }
 }
 V.forEach((v,i)=>{slice(v,v);if(i)slice(V[i-1],v)});
 return {shapes,fraction:div(area,mul(X,Y))}
}
if(typeof module!=='undefined')module.exports.geometry=geometry;
// Recognize separable negative quadratics with the same metric up to a positive scalar.
function ideal(t){
 function coefficients(e){
  const [k,a,b]=e;
  if(k==='c')return [a,Z,Z,Z,Z];
  if(k==='x')return [Z,O,Z,Z,Z];
  if(k==='y')return [Z,Z,O,Z,Z];
  if(k==='+'||k==='-')return (k==='+'?sum:diff)(coefficients(a),coefficients(b));
  if(k==='*'&&a[0]==='c')return scale(coefficients(b),a[1]);
  if(k==='*'&&b[0]==='c')return scale(coefficients(a),b[1]);
  if(k==='^'&&!cmp(b[1],Q(2))){
   const [c,x,y,u,v]=coefficients(a);
   if(!sg(u)&&!sg(v)&&(!sg(x)||!sg(y)))return [mul(c,c),mul(Q(2),mul(c,x)),mul(Q(2),mul(c,y)),mul(x,x),mul(y,y)]
  }
  throw Error('Not quadratic')
 }
 let [,a,b,c,d]=coefficients(strip(t));
 if(sg(c)>=0||sg(d)>=0)throw Error('Not strictly concave');
 return [div(a,mul(Q(-2),c)),div(b,mul(Q(-2),d)),div(c,d)]
}
function segmentSet(A,B,X,Y){
 try{
  let [x,y,m]=ideal(A),[u,v,n]=ideal(B);
  if(cmp(m,n)||[x,y,u,v].some((z,i)=>sg(z)<0||cmp(z,i%2?Y:X)>0))return null;
  return {kind:'segment',start:[x,y],end:[sub(X,u),sub(Y,v)],metric:m}
 }catch{return null}
}
function onSegment(R,x,y){
 let [a,b]=R.start,[c,d]=R.end;
 return !cmp(mul(sub(x,a),sub(d,b)),mul(sub(y,b),sub(c,a)))&&
 sg(mul(sub(x,a),sub(x,c)))<=0&&sg(mul(sub(y,b),sub(y,d)))<=0
}
function coreRegion(R,wx,wy){
 const w=R.current.find(s=>inside(s.g,wx,wy)),polys=[...R.polys];
 for(let s of R.current)for(let k of ['a','b']){
  let h=simple([...s.g,test(diff(K(val(w[k],wx,wy)),s[k]),true)]);
  if(h&&project(h,[0,1]))polys.push(h)
 }
 return geometry({...R,polys})
}
if(typeof module!=='undefined')Object.assign(module.exports,{onSegment,coreRegion});

// Clip the resource box by a branch's half-planes. A strict constraint
// excludes the entire result only if it vanishes on every remaining vertex.
// Otherwise a convex combination of the vertices satisfies every strict test.
function clippedVertices(g,X,Y){
 let vertices=[[Z,Z],[X,Z],[X,Y],[Z,Y]];
 for(let {f} of g){
  const d=vertices.map(([x,y])=>val(f,x,y));
  if(d.every(v=>sg(v)>=0))continue;
  const next=new Map(),append=p=>next.set(p.map(str).join(','),p);
  for(let i=0;i<vertices.length;i++){
   let j=(i+1)%vertices.length,a=vertices[i],b=vertices[j];
   if(sg(d[i])>=0)append(a);
   if(sg(d[i])*sg(d[j])<0){
    const t=div(d[i],sub(d[i],d[j]));
    append(sum(a,scale(diff(b,a),t)))
   }
  }
  vertices=[...next.values()];
  if(!vertices.length)return [];
 }
 if(g.some(({strict,f})=>strict&&!vertices.some(([x,y])=>sg(val(f,x,y))>0)))return [];
 return vertices
}

// Contours and individually rational sets can be lines (or single points).
// Decompose each convex branch exactly instead of sampling a grid, which
// loses such sets when the selected utility falls between grid samples.
function linearOverlay(R,x,y,mode){
 if(R.kind!=='linear')return null;
 const ref=R.current.find(s=>inside(s.g,x,y));
 if(!ref)return null;
 const ua=K(val(ref.a,x,y)),ub=K(val(ref.b,x,y)),shapes=[];
 let area=Z;
 for(let s of R.current){
  let a=diff(s.a,ua),b=diff(s.b,ub),g=s.g.slice();
  if(mode==='a'||mode==='b'){
   const f=mode==='a'?a:b;
   g.push(test(f),test(scale(f,N)))
  }else if(mode==='improve'||mode==='ir'){
   g.push(test(a),test(b));
   if(mode==='improve')g.push(test(sum(a,b),true))
  }else return null;
  const points=clippedVertices(g,R.X,R.Y);
  if(!points.length)continue;
  const xs=[...new Map(points.map(([u])=>[str(u),u])).values()].sort(cmp);
  const cuts=xs.map(u=>{
   const ys=[];
   points.forEach(([l,h],i)=>{
    const [r,k]=points[(i+1)%points.length];
    if(!cmp(u,l))ys.push(h);
    else if(cmp(u,l)*cmp(u,r)<0)ys.push(add(h,mul(sub(k,h),div(sub(u,l),sub(r,l)))));
   });
   ys.sort(cmp);return [u,ys[0],ys.at(-1)]
  });
  if(cuts.length===1)cuts.push(cuts[0]);
  for(let i=1;i<cuts.length;i++){
   const [l,a,d]=cuts[i-1],[r,b,c]=cuts[i];
   shapes.push([l,r,a,b,c,d]);
   area=add(area,mul(sub(r,l),div(add(sub(d,a),sub(c,b)),Q(2))))
  }
 }
 return {shapes,fraction:div(area,mul(R.X,R.Y))}
}
if(typeof module!=='undefined')module.exports.linearOverlay=linearOverlay;
