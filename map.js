/* Skoon Huis house map: a simple floor-plan editor and viewer.
   Everything is a rectangle in centimetres: rooms, furniture, walls, doors, windows.
   Saved as one Firestore document: config/map  { v, items:[{id,t,x,y,w,h,roomId?,label?}], ts }
   app.js passes in the helpers it owns through SkoonMap.view(ctx). */
(function(){
'use strict';
var NS='http://www.w3.org/2000/svg';
var SNAP=10, ORDER={room:0,furn:1,wall:2,door:3,window:4};
var DEF={room:{w:300,h:300},furn:{w:100,h:60},wall:{w:300,h:12},door:{w:90,h:12},window:{w:100,h:12}};
var C=null, items=[], dirty=false, saveT=null, undo=[];
var sel=null, editing=false, vb=null, svg=null, tbEl=null, emptyEl=null;
var pts={}, drag=null, gesture=null, wired=false;

function el(tag,attrs){var e=document.createElementNS(NS,tag);Object.keys(attrs||{}).forEach(function(k){e.setAttribute(k,attrs[k])});for(var i=2;i<arguments.length;i++) if(arguments[i]) e.append(arguments[i]);return e}
function uid(){return 'm'+Date.now().toString(36)+Math.random().toString(36).slice(2,6)}
function snap(v){return Math.round(v/SNAP)*SNAP}
function clone(o){return JSON.parse(JSON.stringify(o))}
function find(id){return items.find(function(i){return i.id===id})||null}
function isLine(it){return it.t==='wall'||it.t==='door'||it.t==='window'}
function horiz(it){return it.w>=it.h}

/* ---------- viewport ---------- */
function bbox(){
  if(!items.length) return {x:0,y:0,w:1000,h:700};
  var x1=1e9,y1=1e9,x2=-1e9,y2=-1e9;
  items.forEach(function(i){x1=Math.min(x1,i.x);y1=Math.min(y1,i.y);x2=Math.max(x2,i.x+i.w);y2=Math.max(y2,i.y+i.h)});
  var pad=80, w=Math.max(500,x2-x1+pad*2), h=Math.max(350,y2-y1+pad*2);
  return {x:(x1+x2)/2-w/2,y:(y1+y2)/2-h/2,w:w,h:h};
}
function fitAspect(){
  if(!svg||!vb) return;
  var r=svg.getBoundingClientRect(); if(!r.width||!r.height) return;
  var ar=r.width/r.height, cx=vb.x+vb.w/2, cy=vb.y+vb.h/2;
  if(vb.w/vb.h<ar) vb.w=vb.h*ar; else vb.h=vb.w/ar;
  vb.x=cx-vb.w/2; vb.y=cy-vb.h/2;
}
function fit(){vb=bbox(); fitAspect(); applyVB(); draw()}
function applyVB(){if(svg&&vb) svg.setAttribute('viewBox',vb.x+' '+vb.y+' '+vb.w+' '+vb.h)}
function toWorld(cx,cy){var r=svg.getBoundingClientRect();return {x:vb.x+(cx-r.left)*vb.w/r.width,y:vb.y+(cy-r.top)*vb.h/r.height}}
function zoomAt(f,cx,cy){
  var nw=Math.min(8000,Math.max(150,vb.w/f)); f=vb.w/nw;
  var p=toWorld(cx,cy);
  vb.x=p.x-(p.x-vb.x)/f; vb.y=p.y-(p.y-vb.y)/f; vb.w/=f; vb.h/=f;
  applyVB(); draw();
}
function zoomCenter(f){var r=svg.getBoundingClientRect();zoomAt(f,r.left+r.width/2,r.top+r.height/2)}

/* ---------- saving ---------- */
function pushUndo(){undo.push(JSON.stringify(items)); if(undo.length>25) undo.shift()}
function scheduleSave(){
  dirty=true; clearTimeout(saveT);
  saveT=setTimeout(async function(){
    var ok=await C.save(function(){return C.db.doc('config/map').set({v:1,items:clone(items),ts:Date.now()})});
    if(ok) dirty=false;
  },500);
}
function changed(){scheduleSave();draw();renderToolbar();renderEmpty()}

/* ---------- drawing ---------- */
function openCounts(){
  var byRoom={}, byFurn={};
  C.instances().forEach(function(i){
    if(C.isDone(i)||i.due>C.today()) return;
    var rid=i.task.roomId; if(!rid) return;
    byRoom[rid]=(byRoom[rid]||0)+1;
    (i.task.furniture||[]).forEach(function(f){var k=rid+'|'+f.toLowerCase();byFurn[k]=(byFurn[k]||0)+1});
  });
  return {room:byRoom,furn:byFurn};
}
function shape(it,cnt,px){
  var g=el('g',{'data-id':it.id,class:'mp-'+it.t+(editing&&sel===it.id?' sel':'')});
  var x=it.x,y=it.y,w=it.w,h=it.h, pad=isLine(it)?10*px:0;
  if(it.t==='room'){
    var r=C.room(it.roomId), n=r?(cnt.room[r.id]||0):0, fs=Math.max(16,Math.min(34,Math.min(w,h)/5));
    g.append(el('rect',{x:x,y:y,width:w,height:h,rx:4,class:'a',style:'fill:'+(r?C.roomColor(r.id):'var(--muted)'),'stroke-width':n?3:2,stroke:n?'var(--bad)':'var(--good)'}));
    var t=el('text',{x:x+w/2,y:y+h/2,class:'lbl','font-size':fs,'text-anchor':'middle','dominant-baseline':'middle'});
    t.textContent=r?r.name:'Room removed'; g.append(t);
    if(r&&r.floor&&fs>=18){var t2=el('text',{x:x+w/2,y:y+h/2+fs*1.1,class:'lbl2','font-size':fs*.6,'text-anchor':'middle'});t2.textContent=r.floor;g.append(t2)}
    if(n){g.append(el('circle',{cx:x+24,cy:y+24,r:17,class:'badge'}));var b=el('text',{x:x+24,y:y+24,class:'badget','font-size':18,'text-anchor':'middle','dominant-baseline':'central'});b.textContent=n;g.append(b)}
  }else if(it.t==='furn'){
    var todo=it.roomId&&it.label&&cnt.furn[it.roomId+'|'+it.label.toLowerCase()];
    g.append(el('rect',{x:x,y:y,width:w,height:h,rx:6,class:'a'+(todo?' todo':'')}));
    var lab=it.label||'Item', f2=Math.max(10,Math.min(22,h*.4,w/Math.max(3,lab.length)*1.7));
    var t3=el('text',{x:x+w/2,y:y+h/2,class:'lbl','font-size':f2,'text-anchor':'middle','dominant-baseline':'middle'});
    t3.textContent=lab; g.append(t3);
  }else if(it.t==='wall'){
    g.append(el('rect',{x:x,y:y,width:w,height:h,class:'a'}));
  }else if(it.t==='window'){
    g.append(el('rect',{x:x,y:y,width:w,height:h,class:'a'}));
  }else{ /* door: a gap in the wall plus the swing of the leaf */
    var hz=horiz(it), cx=x+w/2, cy=y+h/2, L=hz?w:h;
    g.append(el('rect',{x:hz?x:x-1,y:hz?y-1:y,width:hz?w:w+2,height:hz?h+2:h,class:'gap'}));
    g.append(el('path',{class:'leaf',d:hz?('M'+x+' '+cy+' L'+x+' '+(cy-L)+' M'+(x+L)+' '+cy+' A'+L+' '+L+' 0 0 0 '+x+' '+(cy-L))
                                         :('M'+cx+' '+y+' L'+(cx+L)+' '+y+' M'+cx+' '+(y+L)+' A'+L+' '+L+' 0 0 0 '+(cx+L)+' '+y)}));
  }
  g.append(el('rect',{x:x-pad,y:y-pad,width:w+pad*2,height:h+pad*2,fill:'transparent',class:'hit'}));
  return g;
}
function draw(){
  if(!svg||!vb) return;
  svg.replaceChildren();
  var r=svg.getBoundingClientRect(), px=r.width?vb.w/r.width:1;
  if(editing){
    var gl=el('g',{class:'grid'}), s=100, x0=Math.floor(vb.x/s)*s, y0=Math.floor(vb.y/s)*s;
    if(vb.w/s<80){
      for(var gx=x0;gx<vb.x+vb.w;gx+=s) gl.append(el('line',{x1:gx,y1:vb.y,x2:gx,y2:vb.y+vb.h}));
      for(var gy=y0;gy<vb.y+vb.h;gy+=s) gl.append(el('line',{x1:vb.x,y1:gy,x2:vb.x+vb.w,y2:gy}));
    }
    svg.append(gl);
  }
  var cnt=openCounts();
  items.slice().sort(function(a,b){return ORDER[a.t]-ORDER[b.t]}).forEach(function(it){svg.append(shape(it,cnt,px))});
  var it=editing&&sel?find(sel):null;
  if(it){
    var hx=it.x+it.w, hy=isLine(it)?(horiz(it)?it.y+it.h/2:it.y+it.h):it.y+it.h;
    if(isLine(it)&&!horiz(it)) hx=it.x+it.w/2;
    svg.append(el('g',{'data-h':'1',class:'mp-handle'},el('circle',{cx:hx,cy:hy,r:22*px,fill:'transparent'}),el('circle',{cx:hx,cy:hy,r:10*px,class:'dot'})));
  }
}

/* ---------- pointer handling ---------- */
function dist(){var k=Object.keys(pts);var a=pts[k[0]],b=pts[k[1]];return Math.hypot(a.x-b.x,a.y-b.y)||1}
function mid(){var k=Object.keys(pts);var a=pts[k[0]],b=pts[k[1]];return {x:(a.x+b.x)/2,y:(a.y+b.y)/2}}
function onDown(e){
  pts[e.pointerId]={x:e.clientX,y:e.clientY};
  if(Object.keys(pts).length>=2){gesture={d:dist()};drag=null;return}
  var t=e.target.closest&&e.target.closest('[data-h],[data-id]');
  drag={sx:e.clientX,sy:e.clientY,moved:false,mode:'pan',vx:vb.x,vy:vb.y,id:null};
  if(t&&t.hasAttribute('data-h')&&sel){drag.mode='resize';drag.id=sel;drag.i0=clone(find(sel));pushUndo()}
  else if(t){
    drag.id=t.getAttribute('data-id'); drag.mode=editing?'move':'tap';
    if(editing){sel=drag.id;drag.i0=clone(find(drag.id));pushUndo();draw();renderToolbar()}
  }
  e.preventDefault();
}
function onMove(e){
  if(pts[e.pointerId]) pts[e.pointerId]={x:e.clientX,y:e.clientY};
  if(gesture&&Object.keys(pts).length>=2){var d=dist(),m=mid();zoomAt(d/gesture.d,m.x,m.y);gesture.d=d;return}
  if(!drag) return;
  var dx=e.clientX-drag.sx, dy=e.clientY-drag.sy;
  if(!drag.moved&&Math.hypot(dx,dy)<6) return;
  drag.moved=true;
  var r=svg.getBoundingClientRect(), sx=vb.w/r.width, sy=vb.h/r.height, it=drag.id?find(drag.id):null;
  if(drag.mode==='pan'||(drag.mode==='tap')){vb.x=drag.vx-dx*sx;vb.y=drag.vy-dy*sy;applyVB();return}
  if(!it) return;
  if(drag.mode==='move'){it.x=snap(drag.i0.x+dx*sx);it.y=snap(drag.i0.y+dy*sy)}
  else if(drag.mode==='resize'){
    if(!isLine(it)){it.w=Math.max(20,snap(drag.i0.w+dx*sx));it.h=Math.max(20,snap(drag.i0.h+dy*sy))}
    else if(horiz(drag.i0)) it.w=Math.max(30,snap(drag.i0.w+dx*sx));
    else it.h=Math.max(30,snap(drag.i0.h+dy*sy));
  }
  draw();
}
function onUp(e){
  delete pts[e.pointerId];
  if(Object.keys(pts).length<2) gesture=null;
  if(!drag) return;
  var d=drag; drag=null;
  if(d.moved&&(d.mode==='move'||d.mode==='resize')){changed();return}
  if(d.moved) return;
  if(d.mode==='tap'&&d.id){info(find(d.id));return}
  if(editing&&!d.id){sel=null;draw();renderToolbar()}
  else if(editing&&d.mode!=='pan'){undo.pop()} /* a tap that did not move: drop the undo step */
}
function wire(){
  if(wired) return; wired=true;
  window.addEventListener('pointermove',onMove);
  window.addEventListener('pointerup',onUp);
  window.addEventListener('pointercancel',function(e){delete pts[e.pointerId];drag=null;gesture=null});
  window.addEventListener('resize',function(){if(svg&&svg.isConnected){fitAspect();applyVB();draw()}});
}

/* ---------- viewer: tap a room or item ---------- */
function info(it){
  if(!it||isLine(it)) return;
  var r=C.room(it.roomId), h=C.h, fi=r?C.floorInfo(r.floor):null;
  var jobs=C.instances().filter(function(i){
    if(C.isDone(i)||!r||i.task.roomId!==r.id) return false;
    return it.t==='room'||(it.label&&(i.task.furniture||[]).some(function(f){return f.toLowerCase()===it.label.toLowerCase()}));
  }).sort(function(a,b){return a.due-b.due});
  var body=h('div',{class:'stack'},
    r&&r.floor?h('div',{class:'floor'},h('b',{text:r.floor}),fi?h('span',{text:fi.hint}):null):null,
    (it.t==='room'&&r&&r.furniture&&r.furniture.length)?h('div',{class:'furn'},r.furniture.map(function(x){return h('span',{text:x})})):null,
    jobs.length?h('div',{class:'list'},jobs.map(function(i){
      var d=C.dueText(i);
      return h('div',{class:'row'},h('button',{class:'rowbody',type:'button',onclick:function(){C.detailSheet(i)}},h('div',{class:'title',text:i.task.title}),h('div',{class:'meta'},h('span',{class:d.c,text:d.t}))));
    })):h('p',{class:'note',text:r?'Nothing to do here right now.':'This area is not linked to a room.'}));
  C.openSheet(it.t==='room'?(r?r.name:'Room'):(it.label||'Item'),body);
}

/* ---------- editor actions ---------- */
function centre(){return {x:vb.x+vb.w/2,y:vb.y+vb.h/2}}
function addShape(kind,extra){
  var c=centre(), d=DEF[kind], off=(items.length%6)*20;
  var it=Object.assign({id:uid(),t:kind,x:snap(c.x-d.w/2+off),y:snap(c.y-d.h/2+off),w:d.w,h:d.h},extra||{});
  pushUndo(); items.push(it); sel=it.id; changed(); return it;
}
function rotate(){
  var it=find(sel); if(!it||it.w===it.h) return;
  pushUndo(); var cx=it.x+it.w/2, cy=it.y+it.h/2, w=it.w; it.w=it.h; it.h=w;
  it.x=snap(cx-it.w/2); it.y=snap(cy-it.h/2); changed();
}
function copy(){
  var it=find(sel); if(!it) return;
  pushUndo(); var n=Object.assign(clone(it),{id:uid(),x:it.x+30,y:it.y+30}); items.push(n); sel=n.id; changed();
}
function remove(){
  var it=find(sel); if(!it) return;
  pushUndo(); items=items.filter(function(i){return i.id!==sel}); sel=null; changed();
}
function undoStep(){
  if(!undo.length){C.toast('Nothing to undo.');return}
  items=JSON.parse(undo.pop()); if(sel&&!find(sel)) sel=null; changed();
}
function placeRooms(){
  var placed={}; items.forEach(function(i){if(i.t==='room') placed[i.roomId]=1});
  var todo=C.S.rooms.filter(function(r){return !placed[r.id]}).sort(function(a,b){return (a.ts||0)-(b.ts||0)});
  if(!todo.length){C.toast('Every room is already on the map.');return}
  pushUndo();
  var sx=0, sy=0;
  if(items.length){sx=Math.min.apply(null,items.map(function(i){return i.x}));sy=Math.max.apply(null,items.map(function(i){return i.y+i.h}))+40}
  todo.forEach(function(r,k){
    items.push({id:uid(),t:'room',roomId:r.id,x:sx+(k%3)*320,y:sy+Math.floor(k/3)*320,w:300,h:300});
  });
  changed(); fit();
}
function roomSelect(cur,allowNone){
  var h=C.h, s=h('select',{},allowNone?h('option',{value:'',text:'No room'}):null,
    C.S.rooms.slice().sort(function(a,b){return (a.ts||0)-(b.ts||0)}).map(function(r){return h('option',{value:r.id,text:r.name})}));
  s.value=cur||''; return s;
}
function areaSheet(it){
  var h=C.h;
  if(!C.S.rooms.length){C.toast('Add a room in Manage first, then place it here.');return}
  var placed={}; items.forEach(function(i){if(i.t==='room'&&i!==it) placed[i.roomId]=1});
  var first=it?it.roomId:(C.S.rooms.find(function(r){return !placed[r.id]})||C.S.rooms[0]).id;
  var s=roomSelect(first,false);
  C.openSheet(it?'Which room is this?':'Add a room area',h('form',{class:'stack',onsubmit:function(e){
    e.preventDefault();
    if(it){pushUndo();it.roomId=s.value;changed()} else addShape('room',{roomId:s.value});
    C.closeSheet();
  }},C.field('Room',s,'The shape takes its name, flooring and jobs from this room. An L-shaped room can use two areas.'),
    h('div',{class:'actions'},h('button',{class:'btn ghost',type:'button',onclick:C.closeSheet,text:'Cancel'}),h('button',{class:'btn primary',type:'submit',text:it?'Save':'Add'}))));
}
function furnSheet(it){
  var h=C.h, rs=roomSelect(it?it.roomId:'',true), name=h('input',{type:'text',maxlength:40,list:'mp-furn',value:it?(it.label||''):'',placeholder:'e.g. Leather couch',required:true});
  var dl=h('datalist',{id:'mp-furn'});
  function fill(){dl.replaceChildren();var r=C.room(rs.value);((r&&r.furniture)||[]).forEach(function(f){dl.append(h('option',{value:f}))})}
  rs.addEventListener('change',fill); fill();
  C.openSheet(it?'Edit item':'Add furniture',h('form',{class:'stack',onsubmit:function(e){
    e.preventDefault(); var n=name.value.trim(); if(!n) return;
    if(it){pushUndo();it.label=n;it.roomId=rs.value||'';changed()} else addShape('furn',{label:n,roomId:rs.value||''});
    C.closeSheet();
  }},C.field('Room',rs,'Pick the room first and its furniture list is suggested below.'),dl,C.field('Name',name),
    h('div',{class:'actions'},h('button',{class:'btn ghost',type:'button',onclick:C.closeSheet,text:'Cancel'}),h('button',{class:'btn primary',type:'submit',text:it?'Save':'Add'}))));
}
function editSel(){var it=find(sel); if(!it) return; if(it.t==='room') areaSheet(it); else if(it.t==='furn') furnSheet(it)}

/* ---------- toolbar and view ---------- */
function renderEmpty(){
  if(!emptyEl) return;
  emptyEl.hidden=!!items.length;
}
function renderToolbar(){
  if(!tbEl) return;
  var h=C.h, b=function(label,fn,cls,disabled){return h('button',{class:cls||'chip-btn',type:'button',onclick:fn,disabled:disabled,text:label})};
  tbEl.replaceChildren();
  if(!editing){
    tbEl.append(h('span',{class:'legend'},h('i',{class:'ok'}),'All clear',h('i',{class:'late'}),'Jobs due'));
    if(C.isAdmin()) tbEl.append(b('Edit map',function(){if(!C.needAdmin()) return;editing=true;sel=null;draw();renderToolbar();renderEmpty()},'btn primary sm'));
    return;
  }
  var it=sel?find(sel):null;
  tbEl.append(h('div',{class:'tbrow'},
    b('+ Room',function(){areaSheet(null)}),b('+ Wall',function(){addShape('wall')}),b('+ Door',function(){addShape('door')}),
    b('+ Window',function(){addShape('window')}),b('+ Furniture',function(){furnSheet(null)})));
  tbEl.append(h('div',{class:'tbrow'},
    it?b('Rotate',rotate,'chip-btn on'):null,it?b('Copy',copy,'chip-btn on'):null,
    (it&&(it.t==='room'||it.t==='furn'))?b('Edit',editSel,'chip-btn on'):null,
    it?b('Delete',remove,'chip-btn on bad'):null,
    b('Undo',undoStep),b('Place my rooms',placeRooms),b('Fit',function(){fit()}),
    b('Done',function(){editing=false;sel=null;draw();renderToolbar();renderEmpty()},'btn primary sm')));
  if(it) tbEl.append(C.h('p',{class:'hint',text:'Drag to move. Drag the round handle to resize. Changes save by themselves.'}));
}
function view(ctx){
  C=ctx; wire();
  var h=C.h;
  if(editing&&!C.unlocked()){editing=false;sel=null}
  if(!dirty) items=clone((C.S.mapData&&C.S.mapData.items)||[]);
  svg=el('svg',{class:'mapsvg',role:'img','aria-label':'Map of the house',preserveAspectRatio:'xMidYMid meet'});
  svg.addEventListener('pointerdown',onDown);
  svg.addEventListener('wheel',function(e){e.preventDefault();zoomAt(e.deltaY<0?1.2:1/1.2,e.clientX,e.clientY)},{passive:false});
  tbEl=h('div',{class:'maptb'});
  emptyEl=h('div',{class:'mapempty'},h('h3',{text:'No map yet'}),h('p',{text:C.isAdmin()?'Tap Edit map, then Place my rooms to start from your rooms. Add walls, doors and furniture after that.':'An admin can draw the floor plan from the Edit map button.'}));
  var zoom=h('div',{class:'mapzoom'},
    h('button',{type:'button','aria-label':'Zoom in',onclick:function(){zoomCenter(1.3)},text:'+'}),
    h('button',{type:'button','aria-label':'Zoom out',onclick:function(){zoomCenter(1/1.3)},text:'−'}),
    h('button',{type:'button','aria-label':'Fit the whole house',onclick:function(){fit()},text:'⌖'}));
  var card=h('div',{class:'mapcard'},h('div',{class:'mapstage'},svg,emptyEl,zoom),tbEl);
  if(vb) {applyVB()} else {vb=bbox();applyVB()}
  requestAnimationFrame(function(){fitAspect();applyVB();draw()});
  draw(); renderToolbar(); renderEmpty();
  return card;
}
window.SkoonMap={view:view,busy:function(){return !!drag||!!gesture}};
})();
