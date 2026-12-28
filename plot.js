'use strict';

// A and B share a physical box. Only the tick labels reverse at B's origin.
function allocationPlot(canvas) {
  const g = canvas.getContext('2d');
  const size = 720, left = 65, right = size-left, side = right-left;
  const blue = '#205caa', rust = '#b45620', green = '#087760', ink = '#1a3340';
  let lastModel, samples, coreKey, cachedCore, efficientMap;
  const n = 160;
  function positions(event) {
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX-rect.left)*size/rect.width-left)/side;
    const y = (right-(event.clientY-rect.top)*size/rect.height)/side;
    const tolerance=1.2*size/(side*rect.width);
    if (x < -tolerance || x > 1+tolerance || y < -tolerance || y > 1+tolerance) return null;
    const clamp = v => {
      const tick=Math.round(v*10)/10;
      return Math.abs(v-tick)<=tolerance?tick:Math.max(0,Math.min(1,v));
    };
    return [clamp(x),clamp(y)];
  }

  function stroke(path, color, width, dash=[]) {
    g.strokeStyle=color;
    g.lineWidth=width;
    g.setLineDash(dash);
    g.stroke(path);
    g.setLineDash([]);
  }
  function segment(x,y,u,v,color,width=1,dash) {
    const path=new Path2D();
    path.moveTo(x,y);path.lineTo(u,v);stroke(path,color,width,dash);
  }
  function label(text,x,y,color,font='500 16px system-ui',max=95) {
    const scale=Math.min(1.5,Math.max(1,520/canvas.clientWidth));
    g.fillStyle=color;g.font=font.replace(/(\d+)px/,(_,px)=>Math.round(px*scale)+'px');g.textAlign='center';g.textBaseline='middle';
    g.fillText(text,x,y,max);
  }
  function circle(x,y,r,color) {
    g.fillStyle=color;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill();
  }
  function draw(R,A,B,values,layers,pointTest) {
    if(lastModel!==R){lastModel=R;samples=null;efficientMap=null;coreKey=null;cachedCore=null}
    const [x,y,wx,wy,p]=values.map(num), X=num(R.X),Y=num(R.Y);
    const U=x=>left+side*x/X, V=y=>right-side*y/Y;
    const notes=[];
    g.setTransform(canvas.width/size,0,0,canvas.height/size,0,0);
    g.fillStyle='#fff';g.fillRect(0,0,size,size);
    g.save();g.lineJoin='round';g.lineCap='round';
    g.beginPath();g.rect(left-2,left-2,side+4,side+4);g.clip();
    g.fillStyle=R.kind==='cover'&&!pointTest?'#d4dce3':'#f8fafb';
    g.fillRect(left,left,side,side);

    // Fill adjacent faces in one path, so artificial subdivision lines disappear.
    function geometryLayer(geom,line,fill,width,dash=[],alpha=1) {
      const faces=new Path2D(), lines=new Path2D(), dots=[];
      for(const shape of geom.shapes) {
        const [l,r,a,b,c,d]=shape.map(num);
        if(l===r && a===d){dots.push([U(l),V(a)]);continue}
        if(l===r || (a===d && b===c)) {
          lines.moveTo(U(l),V(a));lines.lineTo(U(r),V(c));continue;
        }
        faces.moveTo(U(l),V(a));faces.lineTo(U(r),V(b));
        faces.lineTo(U(r),V(c));faces.lineTo(U(l),V(d));faces.closePath();
      }
      // Flat utility branches can have an entire 2D level set.
      if(sg(geom.fraction)) {
        g.save();g.globalAlpha=alpha;
        if(alpha===1) {
          stroke(faces,line,2.4);stroke(lines,line,2.4);
          for(const [u,v] of dots)circle(u,v,1.2,line);
        }
        g.fillStyle=fill;g.fill(faces);g.restore();
      }
      if(!sg(geom.fraction)||alpha<1)stroke(lines,line,width,dash);
      if(!sg(geom.fraction)||alpha<1)
        for(const [u,v] of dots)circle(u,v,width*.65,line);
    }

    if(R.kind==='linear'&&R.geometry)geometryLayer(R.geometry,green,'#b9e4d6',5);
    if(pointTest) {
      // Cache horizontal runs for the current economy. Moving a marker is cheap.
      if(!efficientMap){
        efficientMap=new Path2D();
        const count=400, step=side/count;
        for(let j=0;j<=count;j++){
          let start=-1;
          for(let i=0;i<=count+1;i++){
            const ok=i<=count&&pointTest.preview(i*X/count,j*Y/count);
            if(ok&&start<0)start=i;
            if(!ok&&start>=0){
              efficientMap.rect(left+(start-.5)*step,right-(j+.5)*step,(i-start)*step,step);
              start=-1;
            }
          }
        }
      }
      g.fillStyle='#b9e4d6';g.fill(efficientMap);
    }else if(R.kind==='cover') {
      const rects=new Path2D();
      for(const [i,j,w,u] of R.cells)if(u!==undefined)
        rects.rect(left+side*i/R.M,right-side*(j+w)/R.M,side*w/R.M,side*w/R.M);
      g.fillStyle='#f8fafb';g.fill(rects);
    }

    // Only nonlinear preferences and the rare geometry fallback need a grid.
    const linear=R.kind==='linear';
    let core;
    if(linear && layers.core) {
      const key=values.slice(2,4).map(str).join(',');
      if(key!==coreKey){cachedCore=coreRegion(R,values[2],values[3]);coreKey=key}
      core=cachedCore;
    }
    const approxCore=layers.core&&!core;
    const needGrid=linear ? !R.geometry||approxCore : layers.curves||layers.ir||layers.improve||approxCore;
    const ac=approx(A,x,y),bc=approx(B,X-x,Y-y);
    if(needGrid) {
      if(!samples) {
        samples=[];
        const polys=linear&&!R.geometry?R.polys.map(poly=>poly.map(({f,strict})=>[num(f[0]),num(f[1]),num(f[4]),strict])):null;
        for(let j=0;j<=n;j++)for(let i=0;i<=n;i++) {
          const l=X*i/n,r=Y*j/n,a=approx(A,l,r),b=approx(B,X-l,Y-r);
          const efficient=polys&&!polys.some(poly=>poly.every(([s,t,c,strict])=>{
            const z=s*l+t*r+c;return strict?z>0:z>=0;
          }));
          samples.push({a,b,u:U(l),v:V(r),efficient});
        }
      }
      const a0=approx(A,wx,wy),b0=approx(B,X-wx,Y-wy),h=side/n;
      const rational=s=>s.a>=a0 && s.b>=b0;
      const finite=s=>Number.isFinite(s.a)&&Number.isFinite(s.b);
      const fills=[new Path2D(),new Path2D(),new Path2D()];
      for(const s of samples) {
        if(!finite(s))continue;
        if(s.efficient)fills[0].rect(s.u-h/2,s.v-h/2,h,h);
        if(!linear && layers.ir && rational(s))fills[1].rect(s.u-h/2,s.v-h/2,h,h);
        if(!linear && layers.improve && s.a>=ac && s.b>=bc && (s.a>ac||s.b>bc))fills[2].rect(s.u-h/2,s.v-h/2,h,h);
      }
      fills.forEach((path,i)=>{g.fillStyle=['#62b59d','#4976c544','#e8a42b70'][i];g.fill(path)});
      if(approxCore) {
        let best=-Infinity,prev=-Infinity;
        const sorted=samples.filter(finite).sort((u,v)=>v.a-u.a||v.b-u.b);
        for(const s of sorted)if(s.b>best||s.b===best&&s.a===prev) {
          if(rational(s))circle(s.u,s.v,3.5,'#7941a1');
          best=s.b;prev=s.a;
        }
        notes.push('Purple shows a sampled estimate of the core.');
      }
    }
    if(layers.ir) {
      if(linear)geometryLayer(linearOverlay(R,values[2],values[3],'ir'),'#416bb6','#4976c5',6,[],.23);
      notes.push('Blue marks individually rational allocations.');
    }
    if(layers.improve) {
      const geom=linear?linearOverlay(R,values[0],values[1],'improve'):null;
      if(geom)geometryLayer(geom,'#b87f10','#f4bc43',6,[],.48);
      notes.push(geom&&!geom.shapes.length?'No allocation improves on z.':'Gold marks improvements over z.');
    }
    if(!linear&&(layers.ir||layers.improve))notes.push('Shaded overlays use a numerical grid.');

    for(let i=1;i<10;i++) {
      const t=left+i*side/10,col=i%2?'#31495813':'#31495822';
      segment(left,t,right,t,col);segment(t,left,t,right,col);
    }
    if(R.kind==='cobb') {
      const a=num(mul(R.A[0],R.B[1])),b=num(mul(R.A[1],R.B[0]));
      const path=new Path2D();
      for(let i=0;i<=600;i++){let f=i/600;path.lineTo(U(X*f),V(Y*b*f/(a*(1-f)+b*f)))}
      stroke(path,green,5);
    } else if(R.kind==='segment') {
      const [a,b]=R.start.map(num),[c,d]=R.end.map(num);
      segment(U(a),V(b),U(c),V(d),green,5);
      circle(U(a),V(b),4,green);circle(U(c),V(d),4,green);
    }
    if(core) {
      geometryLayer(core,'#743899','#a75bc4',8,[],.55);
      notes.push(core.shapes.length?'Purple marks the core.':'The core is empty.');
    }
    if(layers.budget) {
      const angle=Math.atan2(p*X,(1-p)*Y),dx=Math.cos(angle)*1000,dy=Math.sin(angle)*1000;
      segment(U(wx)-dx,V(wy)-dy,U(wx)+dx,V(wy)+dy,'#405360',2.1,[8,7]);
    }

    // Interpolate crossings on each grid edge to avoid pixelated curved contours.
    function contour(key,target,color,dashed) {
      if(!Number.isFinite(target))return;
      const path=new Path2D(),nodes=new Map();
      // Each pair of neighboring cells shares one crossing. Trace the complete
      // polyline before applying a dash pattern, even at nearly vertical slopes.
      const edge=(a,b)=>{
        const s=samples[a],t=samples[b],da=s[key]-target,db=t[key]-target;
        if(!Number.isFinite(da)||!Number.isFinite(db)||(da<0)===(db<0))return;
        const id=Math.min(a,b)*2+(Math.abs(b-a)===1?0:1);
        if(!nodes.has(id)){
          const f=da/(da-db);
          nodes.set(id,{u:s.u+(t.u-s.u)*f,v:s.v+(t.v-s.v)*f,links:[]});
        }
        return nodes.get(id);
      };
      for(let j=0;j<n;j++)for(let i=0;i<n;i++){
        const a=j*(n+1)+i,b=a+1,c=b+n+1,d=c-1;
        const cuts=[edge(a,b),edge(b,c),edge(c,d),edge(d,a)].filter(Boolean);
        for(let k=1;k<cuts.length;k+=2){
          cuts[k-1].links.push(cuts[k]);cuts[k].links.push(cuts[k-1]);
        }
      }
      function trace(start){
        if(start.seen)return;
        let prev=null,point=start;path.moveTo(point.u,point.v);
        while(point&&!point.seen){
          point.seen=true;
          const next=point.links.find(other=>other!==prev);
          if(next)path.lineTo(next.u,next.v);
          prev=point;point=next;
        }
      }
      for(const node of nodes.values())if(node.links.length===1)trace(node);
      for(const node of nodes.values())trace(node);
      stroke(path,color,3.2,dashed?[9,7]:[]);
    }
    if(layers.curves) {
      if(linear) {
        const first=linearOverlay(R,values[0],values[1],'a');
        const second=linearOverlay(R,values[0],values[1],'b');
        geometryLayer(first,blue,blue,3.4,[],.15);
        geometryLayer(second,rust,rust,3.4,[9,7],.15);
      } else {
        contour('a',ac,blue,false);contour('b',bc,rust,true);
      }
    }
    g.restore();
    g.strokeStyle='#55707d';g.lineWidth=1.25;g.strokeRect(left,left,side,side);
    if(R.kind==='cobb') {
      for(const [v,u,r] of [[R.A,left,right],[R.B,right,left]])if(v[2]||v[3]){
        if(v[2])segment(u,left,u,right,'#a3b0bd',4,[3,5]);
        if(v[3])segment(left,r,right,r,'#a3b0bd',4,[3,5]);
        circle(u,r,6,green);circle(u,r,4,'white');
      }
    }
    const tick=v=>String(+v.toPrecision(4));
    for(let i=0;i<=5;i++){
      const k=left+i*side/5;
      label(tick(X*i/5),k,right+21,blue);label(tick(X*(5-i)/5),k,left-19,rust);
      label(tick(Y*i/5),left-32,right-i*side/5,blue,undefined,52);
      label(tick(Y*(5-i)/5),right+32,right-i*side/5,rust,undefined,52);
    }
    label('A    ·    x →',360,703,blue,'600 17px system-ui');
    label('← x    ·    B',360,17,rust,'600 17px system-ui');
    label('y ↑',30,38,blue,'600 17px system-ui');
    label('y ↓',690,682,rust,'600 17px system-ui');

    const selected=[U(x),V(y)],endowed=[U(wx),V(wy)];
    const shared=!cmp(values[0],values[2])&&!cmp(values[1],values[3]);
    const near=Math.hypot(selected[0]-endowed[0],selected[1]-endowed[1])<40;
    function mark([u,v],name,diamond) {
      g.save();g.translate(u,v);
      if(diamond){
        g.rotate(Math.PI/4);g.fillStyle='white';g.fillRect(-9,-9,18,18);
        g.fillStyle=ink;g.fillRect(-7,-7,14,14);
      }else{
        circle(0,0,15,'#132f4528');circle(0,0,10,'white');circle(0,0,7,ink);circle(0,0,2.4,'white');
      }
      g.restore();
      const a=u+(u>right-48?-23:23),b=v+(near&&diamond?21:v<left+40?21:-21);
      g.font='italic bold 24px Georgia';g.textAlign='center';g.textBaseline='middle';
      g.lineWidth=5;g.strokeStyle='white';g.strokeText(name,a,b);
      g.fillStyle=ink;g.fillText(name,a,b);
    }
    if(!shared)mark(endowed,'ω',true);
    mark(selected,shared?'z, ω':'z',false);
    return notes.join(' ');
  }
  return {draw,positions,margin:left/size,span:side/size};
}
