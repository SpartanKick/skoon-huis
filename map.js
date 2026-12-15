/* Skoon Huis house map: a small "soft CAD" floor-plan editor and viewer. All units are centimetres.
   Saved as one Firestore document, config/map:  { v:2, items:[...], ts }
     wall   {id,t:'wall',x1,y1,x2,y2,th}
     room   {id,t:'room',roomId,pts:[x1,y1,x2,y2,...]}      (flat list: Firestore has no nested arrays)
     door / window {id,t:'door'|'window',wall:<wall id>,pos:0..1,len,flip:1|-1}
     furn   {id,t:'furn',x,y,w,h,rot,label,roomId}          (x,y is the centre)
   app.js passes in the helpers it owns through SkoonMap.view(ctx). */
(function(){
'use strict';
var NS='http://www.w3.org/2000/svg';
var GRID=10, ORDER={room:0,furn:1,wall:2,door:3,window:4};
var PRESETS=[['Double bed',150,200],['Single bed',90,200],['Couch',200,90],['Armchair',90,90],['Dining table',160,90],['Coffee table',100,60],['Desk',140,70],['Wardrobe',180,60],['TV unit',160,40],['Shelf',100,35],['Fridge',70,70],['Stove',60,60],['Basin',60,45],['Toilet',40,70],['Bath',170,75],['Shower',90,90],['Custom',100,60]];
var C=null, items=[], dirty=false, saveT=null, undo=[], redo=[];
var sel=null, editing=false, tool='select', snapOn=true;
var vb=null, svg=null, tbEl=null, emptyEl=null, hintEl=null;
var pts={}, drag=null, gesture=null, wired=false, chain=null, rpts=[], hover=null, raf=0;

/* ---------- small helpers ---------- */
function el(tag,attrs){var e=document.createElementNS(NS,tag);Object.keys(attrs||{}).forEach(function(k){e.setAttribute(k,attrs[k])});for(var i=2;i<arguments.length;i++) if(arguments[i]) e.append(arguments[i]);return e}
function uid(){return 'm'+Date.now().toString(36)+Math.random().toString(36).slice(2,6)}
function snapV(v){return Math.round(v/GRID)*GRID}
function clone(o){return JSON.parse(JSON.stringify(o))}
function find(id){return items.find(function(i){return i.id===id})||null}
function walls(){return items.filter(function(i){return i.t==='wall'})}
function fmt(cm){return (cm/100).toFixed(2)+' m'}
function pairs(it){var o=[];for(var i=0;i<it.pts.length;i+=2)o.push([it.pts[i],it.pts[i+1]]);return o}
function area(it){var p=pairs(it),a=0;for(var i=0;i<p.length;i++){var q=p[(i+1)%p.length];a+=p[i][0]*q[1]-q[0]*p[i][1]}return Math.abs(a)/2/1e4}
function centroid(it){
  var p=pairs(it),a=0,cx=0,cy=0;
  for(var i=0;i<p.length;i++){var q=p[(i+1)%p.length],f=p[i][0]*q[1]-q[0]*p[i][1];a+=f;cx+=(p[i][0]+q[0])*f;cy+=(p[i][1]+q[1])*f}
  if(Math.abs(a)<1e-6) return {x:p[0][0],y:p[0][1]};
  return {x:cx/(3*a),y:cy/(3*a)};
}
function bboxOf(it){
  var x1=1e9,y1=1e9,x2=-1e9,y2=-1e9;
  function add(x,y){x1=Math.min(x1,x);y1=Math.min(y1,y);x2=Math.max(x2,x);y2=Math.max(y2,y)}
  if(it.t==='wall'){add(it.x1,it.y1);add(it.x2,it.y2)}
  else if(it.t==='room') pairs(it).forEach(function(p){add(p[0],p[1])});
  else if(it.t==='furn'){var r=Math.hypot(it.w,it.h)/2;add(it.x-r,it.y-r);add(it.x+r,it.y+r)}
  else if(it.t==='door'||it.t==='window'){var g=opening(it);if(g){add(g.c.x-it.len/2,g.c.y-it.len/2);add(g.c.x+it.len/2,g.c.y+it.len/2)}}
  return {x1:x1,y1:y1,x2:x2,y2:y2};
}
function projSeg(p,a,b){
  var dx=b[0]-a[0],dy=b[1]-a[1],l2=dx*dx+dy*dy,t=l2?((p.x-a[0])*dx+(p.y-a[1])*dy)/l2:0;
  t=Math.max(0,Math.min(1,t)); var x=a[0]+dx*t,y=a[1]+dy*t;
  return {t:t,x:x,y:y,d:Math.hypot(p.x-x,p.y-y)};
}
function nearestWall(p,maxd){
  var best=null;
  walls().forEach(function(w){var r=projSeg(p,[w.x1,w.y1],[w.x2,w.y2]);if(r.d<=maxd&&(!best||r.d<best.d)) best={w:w,t:r.t,d:r.d,x:r.x,y:r.y}});
  return best;
}
function opening(o){
  var w=find(o.wall); if(!w||w.t!=='wall') return null;
  var dx=w.x2-w.x1,dy=w.y2-w.y1,L=Math.hypot(dx,dy); if(L<1) return null;
  var ux=dx/L,uy=dy/L, half=o.len/2, pos=o.pos;
  if(L>=o.len) pos=Math.max(half/L,Math.min(1-half/L,pos));
  return {w:w,L:L,ux:ux,uy:uy,c:{x:w.x1+dx*pos,y:w.y1+dy*pos},pos:pos};
}

/* ---------- loading old (v1, rectangle) maps ---------- */
function load(doc){
  if(!doc||!doc.items) return [];
  if(doc.v>=2) return clone(doc.items);
  var out=[], ops=[];
  doc.items.forEach(function(i){
    if(i.t==='room') out.push({id:i.id,t:'room',roomId:i.roomId,pts:[i.x,i.y,i.x+i.w,i.y,i.x+i.w,i.y+i.h,i.x,i.y+i.h]});
    else if(i.t==='furn') out.push({id:i.id,t:'furn',x:i.x+i.w/2,y:i.y+i.h/2,w:i.w,h:i.h,rot:0,label:i.label||'',roomId:i.roomId||''});
    else if(i.t==='wall'){var hz=i.w>=i.h;out.push(hz?{id:i.id,t:'wall',th:i.h||12,x1:i.x,y1:i.y+i.h/2,x2:i.x+i.w,y2:i.y+i.h/2}:{id:i.id,t:'wall',th:i.w||12,x1:i.x+i.w/2,y1:i.y,x2:i.x+i.w/2,y2:i.y+i.h})}
    else ops.push(i);
  });
  var keep=items; items=out;
  ops.forEach(function(o){
    var cx=o.x+o.w/2,cy=o.y+o.h/2,nw=nearestWall({x:cx,y:cy},40); if(!nw) return;
    var wl=nw.w, L=Math.hypot(wl.x2-wl.x1,wl.y2-wl.y1)||1;
    out.push({id:o.id,t:o.t,wall:wl.id,pos:nw.t,len:Math.max(o.w,o.h),flip:1});
  });
  items=keep; return out;
}

/* ---------- viewport ---------- */
function bbox(){
  if(!items.length) return {x:0,y:0,w:1000,h:700};
  var x1=1e9,y1=1e9,x2=-1e9,y2=-1e9;
  items.forEach(function(i){var b=bboxOf(i);x1=Math.min(x1,b.x1);y1=Math.min(y1,b.y1);x2=Math.max(x2,b.x2);y2=Math.max(y2,b.y2)});
  var pad=90,w=Math.max(500,x2-x1+pad*2),h=Math.max(350,y2-y1+pad*2);
  return {x:(x1+x2)/2-w/2,y:(y1+y2)/2-h/2,w:w,h:h};
}
function fitAspect(){
  if(!svg||!vb) return;
  var r=svg.getBoundingClientRect(); if(!r.width||!r.height) return;
  var ar=r.width/r.height,cx=vb.x+vb.w/2,cy=vb.y+vb.h/2;
  if(vb.w/vb.h<ar) vb.w=vb.h*ar; else vb.h=vb.w/ar;
  vb.x=cx-vb.w/2; vb.y=cy-vb.h/2;
}
function applyVB(){if(svg&&vb) svg.setAttribute('viewBox',vb.x+' '+vb.y+' '+vb.w+' '+vb.h)}
function fit(){vb=bbox();fitAspect();applyVB();draw()}
function scale(){var r=svg.getBoundingClientRect();return r.width?vb.w/r.width:1}
function toWorld(cx,cy){var r=svg.getBoundingClientRect();return {x:vb.x+(cx-r.left)*vb.w/r.width,y:vb.y+(cy-r.top)*vb.h/r.height}}
function zoomAt(f,cx,cy){
  var nw=Math.min(9000,Math.max(120,vb.w/f)); f=vb.w/nw;
  var p=toWorld(cx,cy);
  vb.x=p.x-(p.x-vb.x)/f; vb.y=p.y-(p.y-vb.y)/f; vb.w/=f; vb.h/=f;
  applyVB(); draw();
}
function zoomCenter(f){var r=svg.getBoundingClientRect();zoomAt(f,r.left+r.width/2,r.top+r.height/2)}

/* ---------- history and saving ---------- */
function pushUndo(){undo.push(JSON.stringify(items));if(undo.length>60)undo.shift();redo=[]}
function scheduleSave(){
  dirty=true; clearTimeout(saveT);
  saveT=setTimeout(async function(){
    var ok=await C.save(function(){return C.db.doc('config/map').set({v:2,items:clone(items),ts:Date.now()})});
    if(ok) dirty=false;
  },500);
}
function changed(){scheduleSave();draw();renderToolbar();renderEmpty()}
function undoStep(){if(!undo.length){C.toast('Nothing to undo.');return}redo.push(JSON.stringify(items));items=JSON.parse(undo.pop());if(sel&&!find(sel))sel=null;changed()}
function redoStep(){if(!redo.length){C.toast('Nothing to redo.');return}undo.push(JSON.stringify(items));items=JSON.parse(redo.pop());if(sel&&!find(sel))sel=null;changed()}

/* ---------- snapping ---------- */
function snapPt(p,o){
  o=o||{}; var sc=scale(), x=p.x, y=p.y, r=14*sc;
  if(!snapOn) return {x:Math.round(x),y:Math.round(y),hit:false};
  var best=null;
  function cand(cx,cy){
    if(o.skip&&Math.hypot(cx-o.skip[0],cy-o.skip[1])<1) return;
    var d=Math.hypot(cx-x,cy-y); if(d<=r&&(!best||d<best.d)) best={x:cx,y:cy,d:d};
  }
  items.forEach(function(i){
    if(i.t==='wall'){cand(i.x1,i.y1);cand(i.x2,i.y2)}
    else if(i.t==='room') pairs(i).forEach(function(q){cand(q[0],q[1])});
  });
  if(best) return {x:best.x,y:best.y,hit:true};
  if(o.from){
    var dx=x-o.from[0],dy=y-o.from[1],L=Math.hypot(dx,dy),ang=Math.atan2(dy,dx),step=Math.PI/4,k=Math.round(ang/step),diff=Math.abs(ang-k*step);
    if(L>0&&diff<0.11){var a2=k*step,L2=snapV(L);return {x:Math.round(o.from[0]+Math.cos(a2)*L2),y:Math.round(o.from[1]+Math.sin(a2)*L2),hit:false}}
  }
  return {x:snapV(x),y:snapV(y),hit:false};
}
function linkedAt(x,y,except){
  var out=[];
  items.forEach(function(i){
    if(i===except) return;
    if(i.t==='wall'){if(Math.hypot(i.x1-x,i.y1-y)<1) out.push({it:i,k:'p1'});if(Math.hypot(i.x2-x,i.y2-y)<1) out.push({it:i,k:'p2'})}
    else if(i.t==='room') for(var j=0;j<i.pts.length;j+=2) if(Math.hypot(i.pts[j]-x,i.pts[j+1]-y)<1) out.push({it:i,k:'v',i:j/2});
  });
  return out;
}
function setRef(r,x,y){
  if(r.it.t==='wall'){if(r.k==='p1'){r.it.x1=x;r.it.y1=y}else{r.it.x2=x;r.it.y2=y}}
  else{r.it.pts[r.i*2]=x;r.it.pts[r.i*2+1]=y}
}

/* ---------- drawing ---------- */
function openCounts(){
  var byRoom={},byFurn={};
  C.instances().forEach(function(i){
    if(C.isDone(i)||i.due>C.today()) return;
    var rid=i.task.roomId; if(!rid) return;
    byRoom[rid]=(byRoom[rid]||0)+1;
    (i.task.furniture||[]).forEach(function(f){var k=rid+'|'+f.toLowerCase();byFurn[k]=(byFurn[k]||0)+1});
  });
  return {room:byRoom,furn:byFurn};
}
function txt(x,y,s,cls,fs,extra){
  var t=el('text',Object.assign({x:x,y:y,class:cls,'font-size':fs,'text-anchor':'middle','dominant-baseline':'central'},extra||{}));
  t.textContent=s; return t;
}
function drawRoom(it,cnt){
  var r=C.room(it.roomId), n=r?(cnt.room[r.id]||0):0, g=el('g',{'data-id':it.id,class:'mp-room'+(editing&&sel===it.id?' sel':'')});
  var d=pairs(it).map(function(p){return p[0]+','+p[1]}).join(' ');
  g.append(el('polygon',{points:d,class:'a',style:'fill:'+(r?C.roomColor(r.id):'var(--muted)'),stroke:n?'var(--bad)':'var(--good)','stroke-width':n?3:2}));
  var b=bboxOf(it), c=centroid(it), fs=Math.max(14,Math.min(32,Math.min(b.x2-b.x1,b.y2-b.y1)/6));
  g.append(txt(c.x,c.y,r?r.name:'Room removed','lbl',fs));
  g.append(txt(c.x,c.y+fs*1.15,(r&&r.floor?r.floor+' · ':'')+area(it).toFixed(1)+' m²','lbl2',fs*.58));
  if(n){var bx=b.x1+26,by=b.y1+26;g.append(el('circle',{cx:bx,cy:by,r:17,class:'badge'}));g.append(txt(bx,by,String(n),'badget',18))}
  return g;
}
function drawFurn(it,cnt){
  var todo=it.roomId&&it.label&&cnt.furn[it.roomId+'|'+it.label.toLowerCase()];
  var g=el('g',{'data-id':it.id,class:'mp-furn'+(editing&&sel===it.id?' sel':''),transform:'translate('+it.x+' '+it.y+') rotate('+(it.rot||0)+')'});
  g.append(el('rect',{x:-it.w/2,y:-it.h/2,width:it.w,height:it.h,rx:5,class:'a'+(todo?' todo':'')}));
  var lab=it.label||'Item',fs=Math.max(9,Math.min(20,it.h*.4,it.w/Math.max(3,lab.length)*1.7));
  var t=txt(0,0,lab,'lbl',fs); if(Math.abs(((it.rot||0)%180+180)%180-90)<45&&it.h>it.w*1.4) t.setAttribute('transform','rotate(-90)');
  g.append(t); return g;
}
function drawWall(it,sc){
  var g=el('g',{'data-id':it.id,class:'mp-wall'+(editing&&sel===it.id?' sel':'')});
  if(editing&&sel===it.id) g.append(el('line',{x1:it.x1,y1:it.y1,x2:it.x2,y2:it.y2,class:'halo','stroke-width':it.th+10*sc,'stroke-linecap':'round'}));
  g.append(el('line',{x1:it.x1,y1:it.y1,x2:it.x2,y2:it.y2,class:'a','stroke-width':it.th,'stroke-linecap':'square'}));
  g.append(el('line',{x1:it.x1,y1:it.y1,x2:it.x2,y2:it.y2,class:'hit','stroke-width':Math.max(it.th,22*sc),'stroke-linecap':'round'}));
  return g;
}
function dimLabel(x1,y1,x2,y2,sc,cls){
  var L=Math.hypot(x2-x1,y2-y1); if(L<5) return null;
  var nx=-(y2-y1)/L,ny=(x2-x1)/L, mx=(x1+x2)/2+nx*16*sc, my=(y1+y2)/2+ny*16*sc;
  var ang=Math.atan2(y2-y1,x2-x1)*180/Math.PI; if(ang>90||ang<-90) ang+=180;
  return txt(mx,my,fmt(L),cls||'dim',12*sc,{transform:'rotate('+ang+' '+mx+' '+my+')','stroke-width':3*sc});
}
function drawOpening(it,sc){
  var g0=opening(it); if(!g0) return null;
  var w=g0.w,c=g0.c,ux=g0.ux,uy=g0.uy,half=it.len/2,th=w.th;
  var a={x:c.x-ux*half,y:c.y-uy*half}, b={x:c.x+ux*half,y:c.y+uy*half};
  var g=el('g',{'data-id':it.id,class:'mp-'+it.t+(editing&&sel===it.id?' sel':'')});
  g.append(el('line',{x1:a.x,y1:a.y,x2:b.x,y2:b.y,class:'gap','stroke-width':th+2}));
  if(it.t==='window'){
    g.append(el('line',{x1:a.x,y1:a.y,x2:b.x,y2:b.y,class:'glass','stroke-width':th*.5}));
    [-1,1].forEach(function(s){g.append(el('line',{x1:a.x-uy*th*.3*s,y1:a.y+ux*th*.3*s,x2:b.x-uy*th*.3*s,y2:b.y+ux*th*.3*s,class:'frame'}))});
  }else{
    var s=it.flip===-1?-1:1, nx=-uy*s, ny=ux*s, L=it.len;
    var tip={x:a.x+nx*L,y:a.y+ny*L};
    g.append(el('path',{class:'leaf',d:'M'+a.x+' '+a.y+' L'+tip.x+' '+tip.y+' M'+b.x+' '+b.y+' A'+L+' '+L+' 0 0 '+(s===1?1:0)+' '+tip.x+' '+tip.y}));
  }
  if(editing&&sel===it.id) g.append(el('circle',{cx:c.x,cy:c.y,r:Math.max(it.len/2+8,14*sc),class:'halo2'}));
  g.append(el('circle',{cx:c.x,cy:c.y,r:Math.max(it.len/2,16*sc),fill:'transparent',class:'hit'}));
  return g;
}
function handle(x,y,k,sc,shape){
  var g=el('g',{'data-h':k,class:'mp-handle'+(shape==='sq'?' mid':'')});
  g.append(el('circle',{cx:x,cy:y,r:22*sc,fill:'transparent'}));
  g.append(shape==='sq'?el('rect',{x:x-5*sc,y:y-5*sc,width:10*sc,height:10*sc,class:'dot'}):el('circle',{cx:x,cy:y,r:(shape==='rot'?8:9)*sc,class:'dot'}));
  return g;
}
function draw(){
  if(!svg||!vb) return;
  svg.replaceChildren();
  var sc=scale(), cnt=openCounts();
  svg.setAttribute('class','mapsvg'+(editing?' editing':'')+(editing&&tool!=='select'?' drawing':''));
  if(editing){
    var gl=el('g',{class:'grid'}), step=vb.w<1600?50:100, x0=Math.floor(vb.x/step)*step, y0=Math.floor(vb.y/step)*step;
    if(vb.w/step<90){
      for(var gx=x0;gx<vb.x+vb.w;gx+=step) gl.append(el('line',{x1:gx,y1:vb.y,x2:gx,y2:vb.y+vb.h,class:gx%100===0?'maj':''}));
      for(var gy=y0;gy<vb.y+vb.h;gy+=step) gl.append(el('line',{x1:vb.x,y1:gy,x2:vb.x+vb.w,y2:gy,class:gy%100===0?'maj':''}));
    }
    svg.append(gl);
  }
  items.slice().sort(function(a,b){return ORDER[a.t]-ORDER[b.t]}).forEach(function(it){
    var n=it.t==='room'?drawRoom(it,cnt):it.t==='furn'?drawFurn(it,cnt):it.t==='wall'?drawWall(it,sc):drawOpening(it,sc);
    if(n) svg.append(n);
  });
  if(editing){
    walls().forEach(function(w){
      if(sel===w.id||(tool==='select'&&vb.w<2600)){var d=dimLabel(w.x1,w.y1,w.x2,w.y2,sc,sel===w.id?'dim on':'dim');if(d) svg.append(d)}
    });
    drawSelection(sc); drawGhost(sc);
  }
}
function drawSelection(sc){
  var it=sel&&tool==='select'?find(sel):null; if(!it) return;
  if(it.t==='wall'){svg.append(handle(it.x1,it.y1,'p1',sc));svg.append(handle(it.x2,it.y2,'p2',sc))}
  else if(it.t==='room'){
    var p=pairs(it);
    p.forEach(function(q,i){var n=p[(i+1)%p.length];svg.append(handle((q[0]+n[0])/2,(q[1]+n[1])/2,'m:'+i,sc,'sq'));
      var d=dimLabel(q[0],q[1],n[0],n[1],sc,'dim on');if(d) svg.append(d)});
    p.forEach(function(q,i){svg.append(handle(q[0],q[1],'v:'+i,sc))});
  }else if(it.t==='furn'){
    var r=(it.rot||0)*Math.PI/180,co=Math.cos(r),si=Math.sin(r);
    function W(lx,ly){return [it.x+lx*co-ly*si,it.y+lx*si+ly*co]}
    var rs=W(it.w/2,it.h/2), ro=W(0,-it.h/2-34*sc), top=W(0,-it.h/2);
    svg.append(el('line',{x1:top[0],y1:top[1],x2:ro[0],y2:ro[1],class:'stem'}));
    svg.append(handle(rs[0],rs[1],'rs',sc)); svg.append(handle(ro[0],ro[1],'rot',sc,'rot'));
  }
}
function drawGhost(sc){
  if(tool==='wall'){
    if(chain){
      var h=hover||{x:chain.last[0],y:chain.last[1]};
      svg.append(el('line',{x1:chain.last[0],y1:chain.last[1],x2:h.x,y2:h.y,class:'ghost','stroke-width':12}));
      var d=dimLabel(chain.last[0],chain.last[1],h.x,h.y,sc,'dim on');if(d) svg.append(d);
      svg.append(el('circle',{cx:chain.first[0],cy:chain.first[1],r:9*sc,class:'startdot'}));
    }
    if(hover) svg.append(el('circle',{cx:hover.x,cy:hover.y,r:5*sc,class:hover.hit?'snapdot hit':'snapdot'}));
  }else if(tool==='room'){
    var P=rpts.slice(); if(hover&&P.length) P.push(hover.x,hover.y);
    if(P.length>=4){var s=[];for(var i=0;i<P.length;i+=2)s.push(P[i]+','+P[i+1]);svg.append(el('polyline',{points:s.join(' '),class:'ghostroom'}))}
    for(var j=0;j<rpts.length;j+=2) svg.append(el('circle',{cx:rpts[j],cy:rpts[j+1],r:(j===0?9:6)*sc,class:'startdot'}));
    if(hover) svg.append(el('circle',{cx:hover.x,cy:hover.y,r:5*sc,class:hover.hit?'snapdot hit':'snapdot'}));
  }else if(tool==='door'||tool==='window'){
    if(hover&&hover.nw) svg.append(el('circle',{cx:hover.nw.x,cy:hover.nw.y,r:(tool==='door'?45:50),class:'ghostop'}));
  }
}
function redrawSoon(){if(raf) return; raf=requestAnimationFrame(function(){raf=0;draw()})}

/* ---------- pointer handling ---------- */
function dist2(){var k=Object.keys(pts),a=pts[k[0]],b=pts[k[1]];return Math.hypot(a.x-b.x,a.y-b.y)||1}
function mid2(){var k=Object.keys(pts),a=pts[k[0]],b=pts[k[1]];return {x:(a.x+b.x)/2,y:(a.y+b.y)/2}}
function onDown(e){
  pts[e.pointerId]={x:e.clientX,y:e.clientY};
  if(Object.keys(pts).length>=2){gesture={d:dist2()};drag=null;return}
  var w=toWorld(e.clientX,e.clientY), t=e.target.closest&&e.target.closest('[data-h],[data-id]');
  drag={sx:e.clientX,sy:e.clientY,moved:false,kind:'pan',vx:vb.x,vy:vb.y,w:w,id:null};
  if(e.button===1||e.button===2||spaceDown){e.preventDefault();return}
  if(editing&&tool!=='select'){drag.kind='draw';drag.p0=snapPt(w,{from:tool==='wall'&&chain?chain.last:null});e.preventDefault();return}
  if(editing&&t&&t.hasAttribute('data-h')&&sel){startHandle(t.getAttribute('data-h'))}
  else if(t){
    var it=find(t.getAttribute('data-id')); drag.id=it&&it.id;
    if(!editing){drag.kind='tap'}
    else if(it){
      var wasSel=sel===it.id; sel=it.id; renderToolbar(); draw();
      if(it.t==='room'&&!wasSel){drag.kind='tap-sel'}  /* first tap on a room only selects, so you can still pan */
      else startMove(it,w);
    }
  }
  e.preventDefault();
}
function startMove(it,w){
  pushUndo(); drag.kind='move'; drag.it=it; drag.o=clone(it);
  if(it.t==='door'||it.t==='window') drag.kind='slide';
}
function startHandle(k){
  var it=find(sel); if(!it) return; pushUndo();
  drag.kind='handle'; drag.it=it; drag.k=k; drag.refs=[];
  if(it.t==='wall'){var px=k==='p1'?it.x1:it.x2,py=k==='p1'?it.y1:it.y2;drag.start=[px,py];drag.other=k==='p1'?[it.x2,it.y2]:[it.x1,it.y1];drag.refs=[{it:it,k:k}].concat(linkedAt(px,py,it))}
  else if(it.t==='room'){
    var i;
    if(k.charAt(0)==='m'){i=+k.slice(2)+1;var p=pairs(it),a=p[i-1],b=p[i%p.length];it.pts.splice(i*2,0,Math.round((a[0]+b[0])/2),Math.round((a[1]+b[1])/2));drag.k='v:'+i}
    else i=+k.slice(2);
    var vx=it.pts[i*2],vy=it.pts[i*2+1]; drag.start=[vx,vy]; drag.refs=[{it:it,k:'v',i:i}].concat(linkedAt(vx,vy,it));
  }
}
function hoverUpdate(e){
  if(!editing||tool==='select'||!svg) return;
  var w=toWorld(e.clientX,e.clientY);
  if(tool==='wall') hover=snapPt(w,{from:chain?chain.last:null});
  else if(tool==='room') hover=snapPt(w,{from:rpts.length?[rpts[rpts.length-2],rpts[rpts.length-1]]:null});
  else{var nw=nearestWall(w,40*scale());hover={nw:nw}}
  redrawSoon();
}
function onMove(e){
  if(pts[e.pointerId]) pts[e.pointerId]={x:e.clientX,y:e.clientY};
  if(gesture&&Object.keys(pts).length>=2){var d=dist2(),m=mid2();zoomAt(d/gesture.d,m.x,m.y);gesture.d=d;return}
  if(!drag){if(e.target===svg||(svg&&svg.contains(e.target))) hoverUpdate(e);return}
  var dx=e.clientX-drag.sx,dy=e.clientY-drag.sy;
  if(!drag.moved&&Math.hypot(dx,dy)<6) return;
  drag.moved=true;
  var r=svg.getBoundingClientRect(),sx=vb.w/r.width,sy=vb.h/r.height, w=toWorld(e.clientX,e.clientY);
  var k=drag.kind;
  if(k==='pan'||k==='tap'||k==='tap-sel'){vb.x=drag.vx-dx*sx;vb.y=drag.vy-dy*sy;applyVB();redrawSoon();return}
  if(k==='draw'){
    if(tool==='wall') drag.p1=snapPt(w,{from:[drag.p0.x,drag.p0.y]});
    else if(tool==='room'&&!rpts.length) drag.p1=snapPt(w);
    hover=drag.p1||hover; redrawSoon(); return;
  }
  var it=drag.it; if(!it) return;
  if(k==='move'){
    var mx=snapOn?snapV(dx*sx):Math.round(dx*sx), my=snapOn?snapV(dy*sy):Math.round(dy*sy), o=drag.o;
    if(it.t==='wall'){it.x1=o.x1+mx;it.y1=o.y1+my;it.x2=o.x2+mx;it.y2=o.y2+my}
    else if(it.t==='room'){for(var i=0;i<o.pts.length;i+=2){it.pts[i]=o.pts[i]+mx;it.pts[i+1]=o.pts[i+1]+my}}
    else if(it.t==='furn'){it.x=o.x+mx;it.y=o.y+my}
  }else if(k==='slide'){
    var wl=find(it.wall); if(wl){var pr=projSeg(w,[wl.x1,wl.y1],[wl.x2,wl.y2]);it.pos=pr.t}
  }else if(k==='handle'){
    var kk=drag.k;
    if(it.t==='wall'||it.t==='room'){
      var s=snapPt(w,{from:drag.other,skip:drag.start});
      drag.refs.forEach(function(rf){setRef(rf,s.x,s.y)});
    }else if(it.t==='furn'){
      var ang=(it.rot||0)*Math.PI/180;
      if(kk==='rs'){
        var lx=(w.x-it.x)*Math.cos(-ang)-(w.y-it.y)*Math.sin(-ang), ly=(w.x-it.x)*Math.sin(-ang)+(w.y-it.y)*Math.cos(-ang);
        it.w=Math.max(20,snapV(Math.abs(lx)*2)); it.h=Math.max(20,snapV(Math.abs(ly)*2));
      }else if(kk==='rot'){
        var a2=Math.atan2(w.y-it.y,w.x-it.x)*180/Math.PI+90; if(snapOn) a2=Math.round(a2/15)*15;
        it.rot=((Math.round(a2)%360)+360)%360;
      }
    }
  }
  redrawSoon();
}
function onUp(e){
  delete pts[e.pointerId];
  if(Object.keys(pts).length<2) gesture=null;
  if(!drag) return;
  var d=drag; drag=null;
  if(d.kind==='draw'){finishDraw(d,e);return}
  if(d.moved&&(d.kind==='move'||d.kind==='slide'||d.kind==='handle')){changed();return}
  if(d.kind==='move'||d.kind==='slide'||d.kind==='handle') undo.pop(); /* nothing actually changed */
  if(d.moved) return;
  if(d.kind==='tap'&&d.id){info(find(d.id));return}
  if(editing&&d.kind==='pan'&&!d.id){sel=null;draw();renderToolbar()}
}
function finishDraw(d,e){
  var w=toWorld(e.clientX,e.clientY);
  if(tool==='wall'){
    if(d.moved&&d.p1&&Math.hypot(d.p1.x-d.p0.x,d.p1.y-d.p0.y)>=20){
      pushUndo(); var nw={id:uid(),t:'wall',x1:d.p0.x,y1:d.p0.y,x2:d.p1.x,y2:d.p1.y,th:12}; items.push(nw);
      chain={first:chain?chain.first:[d.p0.x,d.p0.y],last:[d.p1.x,d.p1.y]}; sel=nw.id; changed(); return;
    }
    var p=snapPt(w,{from:chain?chain.last:null});
    if(!chain){chain={first:[p.x,p.y],last:[p.x,p.y]};hover=p;renderToolbar();draw();return}
    if(Math.hypot(p.x-chain.last[0],p.y-chain.last[1])<20) return;
    pushUndo(); var nw2={id:uid(),t:'wall',x1:chain.last[0],y1:chain.last[1],x2:p.x,y2:p.y,th:12}; items.push(nw2); sel=nw2.id;
    var closed=Math.hypot(p.x-chain.first[0],p.y-chain.first[1])<1;
    chain=closed?null:{first:chain.first,last:[p.x,p.y]}; changed();
  }else if(tool==='room'){
    if(!rpts.length&&d.moved&&d.p1&&Math.abs(d.p1.x-d.p0.x)>=30&&Math.abs(d.p1.y-d.p0.y)>=30){
      rpts=[d.p0.x,d.p0.y,d.p1.x,d.p0.y,d.p1.x,d.p1.y,d.p0.x,d.p1.y]; finishRoom(); return;
    }
    var q=snapPt(w,{from:rpts.length?[rpts[rpts.length-2],rpts[rpts.length-1]]:null});
    if(rpts.length>=6&&Math.hypot(q.x-rpts[0],q.y-rpts[1])<1){finishRoom();return}
    rpts.push(q.x,q.y); renderToolbar(); draw();
  }else if(tool==='door'||tool==='window'){
    var nw3=nearestWall(w,40*scale());
    if(!nw3){C.toast('Tap on a wall to place it.');return}
    var len=tool==='door'?90:100; pushUndo();
    var o={id:uid(),t:tool,wall:nw3.w.id,pos:nw3.t,len:len,flip:1}; items.push(o); sel=o.id; tool='select'; changed();
  }
}
function finishRoom(){
  if(rpts.length<6){C.toast('A room needs at least 3 corners.');return}
  var p=rpts.slice(); rpts=[]; hover=null; renderToolbar(); draw();
  areaSheet(null,p);
}
function endChain(){chain=null;hover=null;renderToolbar();draw()}
function setTool(t){
  tool=t; chain=null; rpts=[]; hover=null; if(t!=='select'&&t!=='door'&&t!=='window') sel=null;
  renderToolbar(); draw();
}
var spaceDown=false;
function wire(){
  if(wired) return; wired=true;
  window.addEventListener('pointermove',onMove);
  window.addEventListener('pointerup',onUp);
  window.addEventListener('pointercancel',function(e){delete pts[e.pointerId];drag=null;gesture=null});
  window.addEventListener('resize',function(){if(svg&&svg.isConnected){fitAspect();applyVB();draw()}});
  window.addEventListener('keyup',function(e){if(e.key===' ') spaceDown=false});
  window.addEventListener('keydown',function(e){
    if(!editing||!svg||!svg.isConnected) return;
    var tg=e.target&&e.target.tagName; if(tg==='INPUT'||tg==='TEXTAREA'||tg==='SELECT') return;
    if(e.key===' '){spaceDown=true;return}
    if(e.key==='Escape'){if(chain||rpts.length){chain=null;rpts=[];hover=null;renderToolbar();draw()}else if(tool!=='select') setTool('select'); else{sel=null;renderToolbar();draw()}return}
    if(e.key==='Enter'&&(chain||rpts.length>=3)){e.preventDefault();if(chain) endChain(); else finishRoom();return}
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?redoStep():undoStep();return}
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();redoStep();return}
    if(e.key==='Delete'||e.key==='Backspace'){if(sel){e.preventDefault();removeSel()}return}
    var arrows={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
    if(arrows[e.key]&&sel){e.preventDefault();nudge(arrows[e.key][0]*GRID,arrows[e.key][1]*GRID)}
  });
}
function nudge(dx,dy){
  var it=find(sel); if(!it||it.t==='door'||it.t==='window') return; pushUndo();
  if(it.t==='wall'){it.x1+=dx;it.x2+=dx;it.y1+=dy;it.y2+=dy}
  else if(it.t==='room') for(var i=0;i<it.pts.length;i+=2){it.pts[i]+=dx;it.pts[i+1]+=dy}
  else{it.x+=dx;it.y+=dy}
  changed();
}

/* ---------- viewer: tap a room or item ---------- */
function info(it){
  if(!it||it.t==='wall'||it.t==='door'||it.t==='window') return;
  var r=C.room(it.roomId), h=C.h, fi=r?C.floorInfo(r.floor):null;
  var jobs=C.instances().filter(function(i){
    if(C.isDone(i)||!r||i.task.roomId!==r.id) return false;
    return it.t==='room'||(it.label&&(i.task.furniture||[]).some(function(f){return f.toLowerCase()===it.label.toLowerCase()}));
  }).sort(function(a,b){return a.due-b.due});
  var body=h('div',{class:'stack'},
    it.t==='room'?h('p',{class:'note',text:area(it).toFixed(1)+' m²'}):h('p',{class:'note',text:Math.round(it.w)+' × '+Math.round(it.h)+' cm'}),
    r&&r.floor?h('div',{class:'floor'},h('b',{text:r.floor}),fi?h('span',{text:fi.hint}):null):null,
    (it.t==='room'&&r&&r.furniture&&r.furniture.length)?h('div',{class:'furn'},r.furniture.map(function(x){return h('span',{text:x})})):null,
    jobs.length?h('div',{class:'list'},jobs.map(function(i){
      var d=C.dueText(i);
      return h('div',{class:'row'},h('button',{class:'rowbody',type:'button',onclick:function(){C.detailSheet(i)}},h('div',{class:'title',text:i.task.title}),h('div',{class:'meta'},h('span',{class:d.c,text:d.t}))));
    })):h('p',{class:'note',text:r?'Nothing to do here right now.':'This is not linked to a room.'}));
  C.openSheet(it.t==='room'?(r?r.name:'Room'):(it.label||'Item'),body);
}

/* ---------- editor actions ---------- */
function removeSel(){
  var it=find(sel); if(!it) return; pushUndo();
  items=items.filter(function(i){return i.id!==sel&&!((i.t==='door'||i.t==='window')&&i.wall===sel)});
  sel=null; changed();
}
function duplicate(){
  var it=find(sel); if(!it||it.t==='door'||it.t==='window') return; pushUndo();
  var n=clone(it); n.id=uid();
  if(n.t==='wall'){n.x1+=30;n.x2+=30;n.y1+=30;n.y2+=30} else if(n.t==='room'){n.pts=n.pts.map(function(v){return v+30})} else {n.x+=30;n.y+=30}
  items.push(n); sel=n.id; changed();
}
function placeRooms(){
  var placed={}; items.forEach(function(i){if(i.t==='room') placed[i.roomId]=1});
  var todo=C.S.rooms.filter(function(r){return !placed[r.id]}).sort(function(a,b){return (a.ts||0)-(b.ts||0)});
  if(!todo.length){C.toast('Every room is already on the map.');return}
  pushUndo();
  var sx=0,sy=0;
  if(items.length){var b=bbox();sx=snapV(b.x+90);sy=snapV(b.y+b.h-90)+40}
  todo.forEach(function(r,k){
    var x=sx+(k%3)*320,y=sy+Math.floor(k/3)*320;
    items.push({id:uid(),t:'room',roomId:r.id,pts:[x,y,x+300,y,x+300,y+300,x,y+300]});
  });
  changed(); fit();
}
function roomSelect(cur,allowNone){
  var h=C.h, s=h('select',{},allowNone?h('option',{value:'',text:'No room'}):null,
    C.S.rooms.slice().sort(function(a,b){return (a.ts||0)-(b.ts||0)}).map(function(r){return h('option',{value:r.id,text:r.name})}));
  s.value=cur||''; return s;
}
function areaSheet(it,newPts){
  var h=C.h;
  if(!C.S.rooms.length){C.toast('Add a room in Manage first, then draw it here.');return}
  var placed={}; items.forEach(function(i){if(i.t==='room'&&i!==it) placed[i.roomId]=1});
  var first=it?it.roomId:(C.S.rooms.find(function(r){return !placed[r.id]})||C.S.rooms[0]).id;
  var s=roomSelect(first,false);
  C.openSheet(it?'Which room is this?':'Which room did you draw?',h('form',{class:'stack',onsubmit:function(e){
    e.preventDefault();
    if(it){pushUndo();it.roomId=s.value;changed()}
    else{pushUndo();var n={id:uid(),t:'room',roomId:s.value,pts:newPts};items.push(n);sel=n.id;tool='select';changed()}
    C.closeSheet();
  }},C.field('Room',s,'It takes its name, flooring and jobs from this room. An L-shaped room is just a room with six corners.'),
    h('div',{class:'actions'},h('button',{class:'btn ghost',type:'button',onclick:C.closeSheet,text:'Cancel'}),h('button',{class:'btn primary',type:'submit',text:'Save'}))));
}
function furnSheet(it){
  var h=C.h, rs=roomSelect(it?it.roomId:'',true);
  var pre=h('select',{},PRESETS.map(function(p,i){return h('option',{value:i,text:p[0]+(p[0]==='Custom'?'':'  ('+p[1]+' × '+p[2]+' cm)')})}));
  var name=h('input',{type:'text',maxlength:40,list:'mp-furn',value:it?(it.label||''):'',placeholder:'e.g. Leather couch',required:true});
  var dl=h('datalist',{id:'mp-furn'});
  function fill(){dl.replaceChildren();var r=C.room(rs.value);((r&&r.furniture)||[]).forEach(function(f){dl.append(h('option',{value:f}))})}
  rs.addEventListener('change',fill); fill();
  pre.addEventListener('change',function(){var p=PRESETS[+pre.value];if(p[0]!=='Custom'&&!name.value) name.value=p[0]});
  C.openSheet(it?'Edit item':'Add furniture',h('form',{class:'stack',onsubmit:function(e){
    e.preventDefault(); var n=name.value.trim(); if(!n) return;
    if(it){pushUndo();it.label=n;it.roomId=rs.value||'';changed()}
    else{
      var p=PRESETS[+pre.value], c={x:vb.x+vb.w/2,y:vb.y+vb.h/2}; pushUndo();
      var f={id:uid(),t:'furn',x:snapV(c.x),y:snapV(c.y),w:p[1],h:p[2],rot:0,label:n,roomId:rs.value||''}; items.push(f); sel=f.id; tool='select'; changed();
    }
    C.closeSheet();
  }},it?null:C.field('Type',pre,'Sets the size. You can change it after.'),C.field('Room',rs,'Pick the room and its furniture list is suggested below.'),dl,C.field('Name',name),
    h('div',{class:'actions'},h('button',{class:'btn ghost',type:'button',onclick:C.closeSheet,text:'Cancel'}),h('button',{class:'btn primary',type:'submit',text:it?'Save':'Add'}))));
}

/* ---------- toolbar and properties ---------- */
var TOOLHINT={
  select:'Tap something to select it. Drag to move it, or drag its round handles. Drag empty space to pan.',
  wall:'Tap to start a wall, tap each corner, then Finish. Or drag one wall. Tap the start point again to close a loop.',
  room:'Drag a box for a rectangular room, or tap each corner and tap the first corner (or Finish) to close it.',
  door:'Tap on a wall to place a door.',window:'Tap on a wall to place a window.'
};
function numField(label,val,min,fn){
  var h=C.h, i=h('input',{type:'number',value:String(Math.round(val)),min:String(min),step:'10',inputmode:'numeric'});
  i.addEventListener('change',function(){var v=parseFloat(i.value);if(!isFinite(v)||v<min){i.value=String(Math.round(val));return}fn(v)});
  return h('label',{class:'pf'},h('span',{text:label}),i);
}
function propsRow(){
  var h=C.h, it=sel&&tool==='select'?find(sel):null; if(!it) return null;
  var b=function(label,fn,cls){return h('button',{class:cls||'chip-btn on',type:'button',onclick:fn,text:label})};
  var row=h('div',{class:'tbrow props'});
  if(it.t==='wall'){
    var L=Math.hypot(it.x2-it.x1,it.y2-it.y1);
    row.append(h('span',{class:'ptitle',text:'Wall'}),
      numField('Length cm',L,10,function(v){pushUndo();var ux=L?(it.x2-it.x1)/L:1,uy=L?(it.y2-it.y1)/L:0,refs=linkedAt(it.x2,it.y2,it);it.x2=Math.round(it.x1+ux*v);it.y2=Math.round(it.y1+uy*v);refs.forEach(function(r){setRef(r,it.x2,it.y2)});changed()}));
    var th=h('select',{'aria-label':'Thickness'},[['Thin',8],['Inside',12],['Outside',22]].map(function(o){return h('option',{value:o[1],text:o[0]})}));
    th.value=String(it.th); if(th.value!==String(it.th)) th.value='12';
    th.addEventListener('change',function(){pushUndo();it.th=+th.value;changed()}); row.append(h('label',{class:'pf'},h('span',{text:'Type'}),th));
  }else if(it.t==='room'){
    var r=C.room(it.roomId);
    row.append(h('span',{class:'ptitle',text:(r?r.name:'Room')+' · '+area(it).toFixed(1)+' m²'}),b('Change room',function(){areaSheet(it)}));
  }else if(it.t==='furn'){
    row.append(h('span',{class:'ptitle',text:it.label||'Item'}),
      numField('Width cm',it.w,20,function(v){pushUndo();it.w=Math.round(v);changed()}),
      numField('Depth cm',it.h,20,function(v){pushUndo();it.h=Math.round(v);changed()}),
      numField('Turn °',it.rot||0,0,function(v){pushUndo();it.rot=((Math.round(v)%360)+360)%360;changed()}),
      b('Rename',function(){furnSheet(it)}),b('Copy',duplicate));
  }else{
    row.append(h('span',{class:'ptitle',text:it.t==='door'?'Door':'Window'}),
      numField('Width cm',it.len,30,function(v){pushUndo();it.len=Math.round(v);changed()}));
    if(it.t==='door') row.append(b('Flip swing',function(){pushUndo();it.flip=it.flip===-1?1:-1;changed()}));
  }
  row.append(b('Delete',removeSel,'chip-btn on bad'));
  return row;
}
function renderEmpty(){if(emptyEl) emptyEl.hidden=!!items.length||editing}
function renderToolbar(){
  if(!tbEl) return;
  var h=C.h, b=function(label,fn,cls,pressed){return h('button',{class:cls||'chip-btn',type:'button',onclick:fn,'aria-pressed':pressed===undefined?null:(pressed?'true':'false'),text:label})};
  tbEl.replaceChildren();
  if(!editing){
    tbEl.append(h('span',{class:'legend'},h('i',{class:'ok'}),'All clear',h('i',{class:'late'}),'Jobs due'));
    if(C.isAdmin()) tbEl.append(b('Edit map',function(){if(!C.needAdmin()) return;editing=true;sel=null;tool='select';draw();renderToolbar();renderEmpty()},'btn primary sm'));
    return;
  }
  var tools=[['select','Select'],['wall','Wall'],['room','Room'],['door','Door'],['window','Window']];
  tbEl.append(h('div',{class:'tbrow tools'},tools.map(function(t){return b(t[1],function(){setTool(t[0])},'chip-btn tool',tool===t[0])}),
    b('Furniture',function(){furnSheet(null)},'chip-btn tool')));
  var act=h('div',{class:'tbrow'});
  if(chain) act.append(b('Finish wall',endChain,'btn primary sm fin'));
  if(rpts.length) act.append(b('Finish room',function(){finishRoom()},'btn primary sm fin'),b('Back one',function(){rpts.splice(-2,2);renderToolbar();draw()}));
  act.append(b('Undo',undoStep),b('Redo',redoStep),b('Snap '+(snapOn?'on':'off'),function(){snapOn=!snapOn;renderToolbar()},'chip-btn',snapOn),
    b('Place my rooms',placeRooms),b('Fit',function(){fit()}),
    b('Done',function(){editing=false;sel=null;tool='select';chain=null;rpts=[];draw();renderToolbar();renderEmpty()},'btn primary sm'));
  tbEl.append(act);
  var p=propsRow(); if(p) tbEl.append(p);
  tbEl.append(h('p',{class:'hint',text:TOOLHINT[tool]}));
}
function view(ctx){
  C=ctx; wire();
  var h=C.h;
  if(editing&&!C.unlocked()){editing=false;sel=null;tool='select';chain=null;rpts=[]}
  if(!dirty) items=load(C.S.mapData);
  if(sel&&!find(sel)) sel=null;
  svg=el('svg',{class:'mapsvg',role:'img','aria-label':'Map of the house',preserveAspectRatio:'xMidYMid meet'});
  svg.addEventListener('pointerdown',onDown);
  svg.addEventListener('contextmenu',function(e){e.preventDefault()});
  svg.addEventListener('wheel',function(e){e.preventDefault();zoomAt(e.deltaY<0?1.2:1/1.2,e.clientX,e.clientY)},{passive:false});
  tbEl=h('div',{class:'maptb'});
  emptyEl=h('div',{class:'mapempty'},h('h3',{text:'No map yet'}),h('p',{text:C.isAdmin()?'Tap Edit map. Place my rooms drops in a box for each room, or draw walls and rooms yourself.':'An admin can draw the floor plan with the Edit map button.'}));
  var zoom=h('div',{class:'mapzoom'},
    h('button',{type:'button','aria-label':'Zoom in',onclick:function(){zoomCenter(1.3)},text:'+'}),
    h('button',{type:'button','aria-label':'Zoom out',onclick:function(){zoomCenter(1/1.3)},text:'−'}),
    h('button',{type:'button','aria-label':'Fit the whole house',onclick:function(){fit()},text:'⌖'}));
  var card=h('div',{class:'mapcard'},h('div',{class:'mapstage'},svg,emptyEl,zoom),tbEl);
  if(vb) applyVB(); else {vb=bbox();applyVB()}
  requestAnimationFrame(function(){fitAspect();applyVB();draw()});
  draw(); renderToolbar(); renderEmpty();
  return card;
}
window.SkoonMap={view:view,busy:function(){return !!drag||!!gesture}};
})();
