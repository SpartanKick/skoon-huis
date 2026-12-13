
(function(){
'use strict';
var $=function(s){return document.querySelector(s)};
var db=null, me=null;
var S={rooms:[],tasks:[],people:[],marks:[],config:null,tab:'today',scope:'mine',group:'time',roomFilter:'',manage:'tasks',ready:{},readOnly:false,dbMissing:false,needConfig:false,slow:false,adminUntil:0,fails:0,lockedUntil:0};
var ADMIN_MIN=20;
var WEEKDAYS=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
var PALETTE=['#E4572E','#2E86AB','#6B9A2F','#9B5DE5','#F2A541','#16A085','#D64B8A','#5C6B73'];
var FLOORS=[
 {name:'Tile',keys:['tile','ceramic','porcelain'],hint:'Sweep, then damp mop. Scrub the grout once a month.'},
 {name:'Wood / parquet',keys:['wood','parquet','timber'],hint:'Dry mop or vacuum. Damp mop only, never wet.'},
 {name:'Laminate',keys:['laminate'],hint:'Vacuum, then a barely damp mop. Water swells the joints.'},
 {name:'Vinyl',keys:['vinyl','lino'],hint:'Sweep and mop with a mild cleaner.'},
 {name:'Carpet',keys:['carpet'],hint:'Vacuum slowly in two directions. Deep-clean every few months.'},
 {name:'Concrete / screed',keys:['concrete','screed','cement'],hint:'Sweep, then damp mop. Dust shows quickly.'},
 {name:'Natural stone',keys:['stone','marble','granite','slate'],hint:'pH-neutral cleaner only. Vinegar etches stone.'}
];
var ICONS={
 today:'<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4M9 15l2 2 4-4"/></svg>',
 rooms:'<svg viewBox="0 0 24 24"><path d="M4 11l8-7 8 7v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/><path d="M10 21v-6h4v6"/></svg>',
 lock:'<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
 unlock:'<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/></svg>'
};
var CHECK='<svg viewBox="0 0 16 16"><path d="M3.5 8.5l3.2 3.2L13 4.8"/></svg>';

/* ---------- helpers ---------- */
function h(tag,props){
  var e=document.createElement(tag), after=[], p=props||{};
  Object.keys(p).forEach(function(k){
    var v=p[k];
    if(v==null||v===false) return;
    if(k==='class') e.className=v;
    else if(k==='text') e.textContent=v;
    else if(k==='html') e.innerHTML=v;
    else if(k==='value'||k==='checked'||k==='disabled') after.push([k,v]);
    else if(k.slice(0,2)==='on') e.addEventListener(k.slice(2),v);
    else e.setAttribute(k,v===true?'':v);
  });
  for(var i=2;i<arguments.length;i++) append(e,arguments[i]);
  after.forEach(function(a){e[a[0]]=a[1]});
  return e;
}
function append(e,c){
  if(c==null||c===false) return;
  if(Array.isArray(c)) return c.forEach(function(x){append(e,x)});
  e.append(c.nodeType?c:document.createTextNode(String(c)));
}
function store(k,v){try{if(v===undefined) return localStorage.getItem(k); localStorage.setItem(k,v)}catch(e){return null}}
var pad=function(n){return String(n).padStart(2,'0')};
var iso=function(d){return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
var parseIso=function(s){var a=s.split('-').map(Number);return new Date(a[0],a[1]-1,a[2])};
var addDays=function(d,n){return new Date(d.getFullYear(),d.getMonth(),d.getDate()+n)};
var mondayOf=function(d){return addDays(d,-((d.getDay()+6)%7))};
var dayStart=function(d){return new Date(d.getFullYear(),d.getMonth(),d.getDate())};
var ord=function(n){var s=['th','st','nd','rd'],v=n%100;return n+(s[(v-20)%10]||s[v]||s[0])};
var fmtDay=function(d){return d.toLocaleDateString(undefined,{weekday:'short',day:'numeric',month:'short'})};
function textOn(hex){
  var n=parseInt(hex.slice(1),16),r=n>>16,g=(n>>8)&255,b=n&255;
  return (0.299*r+0.587*g+0.114*b)>160?'#14262B':'#FFFFFF';
}
function person(id){return S.people.find(function(p){return p.id===id})||null}
function room(id){return S.rooms.find(function(r){return r.id===id})||null}
function avatar(p,big){
  return h('span',{class:'av'+(big?' lg':''),style:'background:'+p.color+';color:'+textOn(p.color),'aria-hidden':'true',text:(p.name||'?').trim().charAt(0).toUpperCase()});
}
function floorInfo(text){
  var t=(text||'').toLowerCase(); if(!t) return null;
  return FLOORS.find(function(f){return f.keys.some(function(k){return t.indexOf(k)>-1})})||null;
}
var toastTimer=null;
function toast(msg){
  var old=$('.toast'); if(old) old.remove();
  var t=h('div',{class:'toast',role:'status',text:msg}); document.body.append(t);
  clearTimeout(toastTimer); toastTimer=setTimeout(function(){t.remove()},4200);
}
async function save(fn){
  if(S.readOnly){toast('You can look but not change. ');return false}
  try{await fn(); if(S.adminUntil>Date.now()) S.adminUntil=Date.now()+ADMIN_MIN*60000; return true}
  catch(e){
    toast(e&&e.code==='permission-denied'?'The database refused this change. Check the Firestore rules.':'Could not save. Check the connection and try again.');
    return false;
  }
}

/* ---------- roles and passcode ---------- */
function isAdminPerson(){var p=person(me);return !!(p&&p.role==='admin')}
function unlocked(){return isAdminPerson()&&Date.now()<S.adminUntil}
function needAdmin(){if(unlocked()) return true; toast('Open Manage and enter the admin passcode first.');return false}
async function hashCode(code,salt){
  var data=new TextEncoder().encode(salt+':'+code);
  if(window.crypto&&crypto.subtle){
    var b=await crypto.subtle.digest('SHA-256',data);
    return Array.from(new Uint8Array(b)).map(function(x){return x.toString(16).padStart(2,'0')}).join('');
  }
  var x=5381,s=salt+':'+code; for(var i=0;i<s.length;i++) x=((x<<5)+x+s.charCodeAt(i))|0;
  return 'x'+x;
}
function newSalt(){
  if(window.crypto&&crypto.getRandomValues) return Array.from(crypto.getRandomValues(new Uint8Array(12))).map(function(x){return x.toString(16).padStart(2,'0')}).join('');
  return String(Math.random()).slice(2)+Date.now();
}
var validCode=function(c){return /^\d{4,8}$/.test(c)};
async function writeConfig(code){
  var salt=newSalt(); var hash=await hashCode(code,salt);
  return save(function(){return db.doc('config/admin').set({salt:salt,hash:hash,ts:Date.now()})});
}

/* ---------- schedule logic ---------- */
var TODAY=dayStart(new Date());
function instances(){
  var out=[], marks={};
  S.marks.forEach(function(m){marks[m.id]=m});
  S.tasks.forEach(function(t){
    var created=t.created?parseIso(t.created):null;
    function mk(period,due,carry){var key=t.id+'_'+period;return {task:t,period:period,due:due,carry:carry,key:key,mark:marks[key]||null}}
    if(t.freq==='daily'){
      out.push(mk(iso(TODAY),TODAY,false));
    }else if(t.freq==='weekly'){
      var wd=(t.weekday||6)-1, mon=mondayOf(TODAY), pmon=addDays(mon,-7);
      var due=addDays(mon,wd); if(created&&due<created) due=created;
      out.push(mk('w'+iso(mon),due,false));
      var pdue=addDays(pmon,wd);
      if(created&&created<=pdue){var pi=mk('w'+iso(pmon),pdue,true); if(!(pi.mark&&pi.mark.status==='done')) out.push(pi)}
    }else{
      var y=TODAY.getFullYear(), m=TODAY.getMonth(), md=t.monthDay||1;
      var dim=new Date(y,m+1,0).getDate();
      var due2=new Date(y,m,Math.min(md,dim)); if(created&&due2<created) due2=created;
      out.push(mk('m'+y+'-'+pad(m+1),due2,false));
      var py=m===0?y-1:y, pm=m===0?11:m-1, pdim=new Date(py,pm+1,0).getDate();
      var pdue2=new Date(py,pm,Math.min(md,pdim));
      if(created&&created<=pdue2){var pi2=mk('m'+py+'-'+pad(pm+1),pdue2,true); if(!(pi2.mark&&pi2.mark.status==='done')) out.push(pi2)}
    }
  });
  return out;
}
function isDone(i){return !!(i.mark&&i.mark.status==='done')}
function assigneeOf(i){var a=(i.mark&&i.mark.by)||i.task.assignee||'';return a&&person(a)?a:''}
function dueText(i){
  var diff=Math.round((i.due-TODAY)/864e5);
  if(i.carry) return {t:'Carried over from '+(i.task.freq==='weekly'?'last week':'last month'),c:'late'};
  if(diff<0) return {t:'Was due '+fmtDay(i.due),c:'late'};
  if(diff===0) return {t:i.task.freq==='daily'?'Today':'Due today',c:'soon'};
  if(diff===1) return {t:'Tomorrow',c:''};
  return {t:fmtDay(i.due),c:''};
}
function scheduleText(t){
  if(t.freq==='daily') return 'Every day';
  if(t.freq==='weekly') return 'Every '+WEEKDAYS[(t.weekday||6)-1];
  return 'On the '+ord(t.monthDay||1)+' of the month';
}

/* ---------- sheets ---------- */
var sheet=null;
function closeSheet(){if(sheet){sheet.remove();sheet=null}}
function openSheet(title,content){
  closeSheet();
  var back=h('div',{class:'scrim',onclick:function(e){if(e.target===back) closeSheet()}},
    h('div',{class:'sheet',role:'dialog','aria-modal':'true','aria-label':title},
      h('div',{class:'sheet-head'},h('h2',{text:title}),h('button',{class:'icon-btn',type:'button','aria-label':'Close',onclick:closeSheet,text:'✕'})),
      content));
  document.body.append(back); sheet=back;
  var f=back.querySelector('input[type=text],input[type=password],select,textarea'); if(f&&matchMedia('(pointer:fine)').matches) f.focus();
}
document.addEventListener('keydown',function(e){if(e.key==='Escape') closeSheet()});
function field(label,input,hint){return h('label',{class:'field'},h('span',{text:label}),input,hint?h('span',{class:'hint',text:hint}):null)}
function twoStepDelete(label,onConfirm){
  var armed=false;
  var b=h('button',{type:'button',class:'btn danger grow',text:label,onclick:function(){
    if(!armed){armed=true;b.textContent='Tap again to delete';setTimeout(function(){armed=false;b.textContent=label},3500)}
    else onConfirm();
  }});
  return b;
}
function codeInput(id,ph){return h('input',{id:id,type:'password',class:'code',inputmode:'numeric',pattern:'[0-9]*',maxlength:8,autocomplete:'off',placeholder:ph||'••••'})}

async function addPerson(n,role){
  var id=null;
  var ok=await save(async function(){
    var c=PALETTE[S.people.length%PALETTE.length];
    var ref=await db.collection('people').add({name:n,color:c,role:role||'member',ts:Date.now()}); id=ref.id;
  });
  return ok?id:null;
}
function setMe(id){me=id;store('skoon.me',id);S.adminUntil=0;render()}

/* person picker, used on first open and when switching */
function viewWho(){
  var name=h('input',{id:'who-new',type:'text',maxlength:30,placeholder:'Your first name',autocomplete:'off'});
  var root=h('div',{class:'stack'},
    h('div',{},h('h2',{style:'font-size:1.8rem',text:'Who is cleaning?'}),h('p',{class:'note',text:'Tap your name. This device will remember you.'})),
    S.people.length?h('div',{class:'whogrid'},S.people.slice().sort(function(a,b){return (a.ts||0)-(b.ts||0)}).map(function(p){
      return h('button',{type:'button',onclick:function(){setMe(p.id);closeSheet()}},avatar(p),h('span',{text:p.name}));
    })):null,
    h('form',{class:'panel',onsubmit:async function(e){
      e.preventDefault(); var n=name.value.trim(); if(!n) return;
      var id=await addPerson(n,'member'); if(id){setMe(id);closeSheet()}
    }},
      h('h2',{style:'font-size:1.15rem',text:S.people.length?'Not on the list?':'Add yourself'}),
      field('Your name',name),
      h('button',{class:'btn primary',type:'submit',text:'Add me'})));
  return root;
}
function meSheet(){
  var p=person(me); if(!p) return;
  var list=h('div',{class:'pick'},
    h('button',{type:'button',onclick:function(){closeSheet();me=null;S.adminUntil=0;store('skoon.me','');render()}},avatar(p),h('span',{text:'Not '+p.name+'? Switch person'})),
    unlocked()?h('button',{type:'button',onclick:function(){S.adminUntil=0;closeSheet();render()},html:'<span style="width:26px;text-align:center">🔒</span><span>Lock admin tools</span>'}):null);
  openSheet(p.name,h('div',{class:'stack'},h('p',{class:'note',text:p.role==='admin'?'Admin. Rooms, tasks and people are under Manage.':'Member. You can tick off jobs and take over from others.'}),list));
}

function personSheet(p){
  if(!needAdmin()) return;
  var name=h('input',{id:'p-name',type:'text',maxlength:30,value:p.name});
  var color=p.color, role=p.role==='admin'?'admin':'member';
  var admins=S.people.filter(function(x){return x.role==='admin'});
  var lastAdmin=role==='admin'&&admins.length<=1;
  var sw=h('div',{class:'pick',style:'grid-template-columns:repeat(8,1fr);gap:6px'},PALETTE.map(function(c){
    var b=h('button',{type:'button','aria-label':'Colour '+c,'aria-pressed':c===color?'true':'false',style:'background:'+c+';min-height:40px;padding:0;justify-content:center',onclick:function(){
      color=c; sw.querySelectorAll('button').forEach(function(x){x.setAttribute('aria-pressed','false')}); b.setAttribute('aria-pressed','true');
    }});
    return b;
  }));
  var seg=h('div',{class:'seg two'},[['member','Member'],['admin','Admin']].map(function(o){
    return h('label',{},h('input',{type:'radio',name:'p-role',value:o[0],checked:o[0]===role,disabled:lastAdmin,onchange:function(){role=o[0]}}),h('span',{text:o[1]}));
  }));
  var form=h('form',{class:'stack',onsubmit:async function(e){
    e.preventDefault(); var n=name.value.trim(); if(!n) return;
    if(await save(function(){return db.doc('people/'+p.id).update({name:n,color:color,role:role})})) closeSheet();
  }},
    field('Name',name),
    h('fieldset',{class:'field'},h('legend',{text:'Role'}),seg,h('span',{class:'hint',text:lastAdmin?'This is the only admin, so the role cannot be changed.':'Admins can change rooms, tasks and people. Members tick off jobs.'})),
    h('div',{class:'field'},h('span',{text:'Colour'}),sw),
    h('div',{class:'actions'},
      lastAdmin?null:twoStepDelete('Remove',async function(){
        if(await save(function(){return db.doc('people/'+p.id).delete()})){ if(me===p.id){me=null;store('skoon.me','')} closeSheet() }
      }),
      h('button',{class:'btn ghost',type:'button',onclick:closeSheet,text:'Cancel'}),
      h('button',{class:'btn primary',type:'submit',text:'Save'})));
  openSheet('Edit person',form);
}
function newPersonSheet(){
  if(!needAdmin()) return;
  var name=h('input',{id:'np-name',type:'text',maxlength:30,placeholder:'First name',autocomplete:'off'});
  var role='member';
  var seg=h('div',{class:'seg two'},[['member','Member'],['admin','Admin']].map(function(o){
    return h('label',{},h('input',{type:'radio',name:'np-role',value:o[0],checked:o[0]===role,onchange:function(){role=o[0]}}),h('span',{text:o[1]}));
  }));
  openSheet('Add a person',h('form',{class:'stack',onsubmit:async function(e){
    e.preventDefault(); var n=name.value.trim(); if(!n) return;
    if(await addPerson(n,role)) closeSheet();
  }},field('Name',name),h('fieldset',{class:'field'},h('legend',{text:'Role'}),seg),
    h('div',{class:'actions'},h('button',{class:'btn ghost',type:'button',onclick:closeSheet,text:'Cancel'}),h('button',{class:'btn primary',type:'submit',text:'Add'}))));
}

function roomSheet(r){
  if(!needAdmin()) return;
  var name=h('input',{id:'r-name',type:'text',maxlength:60,value:r?r.name:'',placeholder:'e.g. Kitchen',required:true});
  var floor=h('input',{id:'r-floor',type:'text',maxlength:60,list:'floors',value:r?(r.floor||''):'',placeholder:'e.g. Tile, wood, carpet'});
  var dl=h('datalist',{id:'floors'},FLOORS.map(function(f){return h('option',{value:f.name})}));
  var furn=h('textarea',{id:'r-furn',rows:4,maxlength:800,placeholder:'Leather couch, oak dining table, glass coffee table'});
  furn.value=r?(r.furniture||[]).join(', '):'';
  var notes=h('input',{id:'r-notes',type:'text',maxlength:140,value:r?(r.notes||''):'',placeholder:'e.g. Dog sleeps here'});
  var form=h('form',{class:'stack',onsubmit:async function(e){
    e.preventDefault(); var n=name.value.trim(); if(!n) return;
    var data={name:n,floor:floor.value.trim(),notes:notes.value.trim(),
      furniture:furn.value.split(/[,\n]/).map(function(s){return s.trim()}).filter(Boolean).slice(0,40)};
    var ok=await save(function(){return r?db.doc('rooms/'+r.id).update(data):db.collection('rooms').add(Object.assign({ts:Date.now()},data))});
    if(ok) closeSheet();
  }},
    field('Room',name),
    field('Flooring',floor,'Pick one or type your own.'),dl,
    field('Furniture',furn,'Separate items with commas. Say what it is made of: it decides how you clean it.'),
    field('Notes',notes),
    h('div',{class:'actions'},
      r?twoStepDelete('Delete room',async function(){
        if(await save(function(){return db.doc('rooms/'+r.id).delete()})) closeSheet();
      }):null,
      h('button',{class:'btn ghost',type:'button',onclick:closeSheet,text:'Cancel'}),
      h('button',{class:'btn primary',type:'submit',text:'Save'})));
  openSheet(r?'Edit room':'New room',form);
}

function taskSheet(t,presetRoom){
  if(!needAdmin()) return;
  var title=h('input',{id:'t-title',type:'text',maxlength:90,value:t?t.title:'',placeholder:'e.g. Mop the floor',required:true});
  var roomSel=h('select',{id:'t-room'},h('option',{value:'',text:'Whole house'}),S.rooms.map(function(r){return h('option',{value:r.id,text:r.name})}));
  roomSel.value=t?(t.roomId||''):(presetRoom||'');
  var freq=t?t.freq:'weekly';
  var seg=h('div',{class:'seg'},[['daily','Daily'],['weekly','Weekly'],['monthly','Monthly']].map(function(o){
    return h('label',{},h('input',{type:'radio',name:'t-freq',value:o[0],checked:o[0]===freq,onchange:function(){freq=o[0];sync()}}),h('span',{text:o[1]}));
  }));
  var wd=h('select',{id:'t-wd'},WEEKDAYS.map(function(d,i){return h('option',{value:String(i+1),text:d})}));
  wd.value=String(t&&t.weekday||6);
  var md=h('select',{id:'t-md'},Array.from({length:31},function(_,i){return h('option',{value:String(i+1),text:ord(i+1)})}));
  md.value=String(t&&t.monthDay||1);
  var wdF=field('On which day?',wd), mdF=field('On which day of the month?',md,'Short months use their last day instead.');
  function sync(){wdF.hidden=freq!=='weekly';mdF.hidden=freq!=='monthly'}
  var who=h('select',{id:'t-who'},h('option',{value:'',text:'Anyone'}),S.people.map(function(p){return h('option',{value:p.id,text:p.name})}));
  who.value=t&&person(t.assignee)?t.assignee:'';
  var mins=h('input',{id:'t-min',type:'number',min:'0',max:600,step:'5',inputmode:'numeric',value:t&&t.minutes?String(t.minutes):'',placeholder:'15'});
  var form=h('form',{class:'stack',onsubmit:async function(e){
    e.preventDefault(); var n=title.value.trim(); if(!n) return;
    var data={title:n,roomId:roomSel.value,freq:freq,weekday:Number(wd.value),monthDay:Number(md.value),assignee:who.value,minutes:Math.max(0,Math.min(600,Number(mins.value)||0))};
    var ok=await save(function(){return t?db.doc('tasks/'+t.id).update(data):db.collection('tasks').add(Object.assign({created:iso(TODAY),ts:Date.now()},data))});
    if(ok) closeSheet();
  }},
    field('Task',title),field('Room',roomSel),
    h('fieldset',{class:'field'},h('legend',{text:'How often?'}),seg),
    wdF,mdF,
    field('Usually done by',who),
    field('Minutes it takes',mins,'Optional. Used to balance the workload.'),
    h('div',{class:'actions'},
      t?twoStepDelete('Delete task',async function(){
        if(await save(function(){return db.doc('tasks/'+t.id).delete()})) closeSheet();
      }):null,
      h('button',{class:'btn ghost',type:'button',onclick:closeSheet,text:'Cancel'}),
      h('button',{class:'btn primary',type:'submit',text:'Save'})));
  sync();
  openSheet(t?'Edit task':'New task',form);
}

function detailSheet(inst){
  var t=inst.task, r=room(t.roomId), fi=r?floorInfo(r.floor):null, done=isDone(inst);
  var aid=assigneeOf(inst), ap=person(aid), usual=person(t.assignee), d=dueText(inst);
  var kv=function(k,v){return v?h('div',{class:'kv'},h('dt',{text:k}),h('dd',{},v)):null};
  var status;
  if(done){
    var by=person(inst.mark.by), at=new Date(inst.mark.at);
    status=h('span',{class:'tag weekly',text:'Done'}); status=[status,' by '+(by?by.name:'someone')+' · '+fmtDay(at)+' '+at.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})];
  }else status=h('span',{class:d.c,style:d.c==='late'?'color:var(--bad);font-weight:700':d.c==='soon'?'color:var(--accent);font-weight:700':'',text:d.t});
  var claimed=inst.mark&&inst.mark.status==='claimed';
  var dl=h('dl',{class:'details'},
    kv('Status',status),
    kv('Room',r?r.name:'Whole house'),
    kv('Flooring',r&&r.floor?r.floor:null),
    kv('Care tip',fi?fi.hint:null),
    kv('Furniture',r&&r.furniture&&r.furniture.length?h('div',{class:'furn'},r.furniture.map(function(x){return h('span',{text:x})})):null),
    kv('Room notes',r&&r.notes?r.notes:null),
    kv('How often',scheduleText(t)),
    kv('Due',inst.carry?'Missed last time, still open':fmtDay(inst.due)),
    kv('Time',t.minutes?'About '+t.minutes+' minutes':null),
    kv('Usually',usual?usual.name:'Anyone'),
    kv('This round',done?null:(ap?ap.name+(claimed?' (handed over)':''):'Anyone')));
  var acts=h('div',{class:'stack',style:'gap:10px'},
    h('button',{class:'btn primary',type:'button',text:done?'Mark not done':'Mark done',onclick:function(){closeSheet();toggleDone(inst)}}),
    !done&&aid!==me?h('button',{class:'btn ghost',type:'button',text:ap?'Take over':'I\u2019ll do it',onclick:function(){closeSheet();assign(inst,me)}}):null,
    !done?h('button',{class:'btn ghost',type:'button',text:'Give to someone else',onclick:function(){reassignSheet(inst)}}):null,
    isAdminPerson()?h('button',{class:'btn ghost',type:'button',text:'Edit task',onclick:function(){
      if(unlocked()){taskSheet(t)}else{closeSheet();S.tab='manage';render();toast('Enter the admin passcode to edit tasks.')}
    }}):null);
  openSheet(t.title,h('div',{class:'stack'},dl,acts));
}

function reassignSheet(inst){
  var cur=assigneeOf(inst), usual=inst.task.assignee||'';
  var list=h('div',{class:'pick'},
    S.people.map(function(p){
      return h('button',{type:'button','aria-pressed':p.id===cur?'true':'false',onclick:function(){assign(inst,p.id);closeSheet()}},avatar(p),h('span',{text:p.name+(p.id===usual?' (usual)':'')}));
    }),
    inst.mark&&inst.mark.status==='claimed'?h('button',{type:'button',onclick:function(){release(inst);closeSheet()},text:'Back to the usual person'}):null);
  openSheet('Who does this one?',h('div',{class:'stack'},
    h('p',{class:'note',text:'"'+inst.task.title+'" is handed over for this round only. It goes back to normal next time.'}),list));
}

/* ---------- actions on a task instance (anyone) ---------- */
var busy={};
async function writeMark(inst,fn){
  if(busy[inst.key]) return; busy[inst.key]=true;
  try{await save(fn)}finally{busy[inst.key]=false}
}
function toggleDone(inst){
  if(isDone(inst)) return writeMark(inst,function(){return db.doc('marks/'+inst.key).delete()});
  return writeMark(inst,function(){return db.doc('marks/'+inst.key).set({taskId:inst.task.id,period:inst.period,status:'done',by:me,at:new Date().toISOString(),day:iso(TODAY)})});
}
function assign(inst,pid){
  if(pid===(inst.task.assignee||'')&&!isDone(inst)) return release(inst);
  return writeMark(inst,function(){return db.doc('marks/'+inst.key).set({taskId:inst.task.id,period:inst.period,status:'claimed',by:pid,at:new Date().toISOString(),day:iso(TODAY)})});
}
function release(inst){return writeMark(inst,function(){return db.doc('marks/'+inst.key).delete()})}

/* ---------- views ---------- */
function taskRow(inst){
  var t=inst.task, done=isDone(inst), r=room(t.roomId), aid=assigneeOf(inst), ap=person(aid), d=dueText(inst);
  var meta=h('div',{class:'meta'},
    h('span',{class:'tag '+t.freq,text:t.freq==='daily'?'Daily':t.freq==='weekly'?'Weekly':'Monthly'}),
    h('span',{text:r?r.name:'Whole house'}),
    done?null:h('span',{class:d.c,text:d.t}),
    t.minutes?h('span',{text:t.minutes+' min'}):null);
  if(done){
    var by=person(inst.mark.by), at=new Date(inst.mark.at);
    var when=inst.mark.day===iso(TODAY)?at.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}):fmtDay(at);
    meta.append(h('span',{text:'Done by '+(by?by.name:'someone')+' · '+when}));
  }else if(inst.mark&&inst.mark.status==='claimed'&&t.assignee&&t.assignee!==inst.mark.by&&person(t.assignee)){
    meta.append(h('span',{class:'soon',text:'Covering for '+person(t.assignee).name}));
  }
  var actions=h('div',{class:'row-actions'});
  if(!done){
    actions.append(ap?h('button',{class:'who-btn',type:'button','aria-label':'Change who does '+t.title,onclick:function(){reassignSheet(inst)}},avatar(ap),ap.id===me?'You':ap.name)
                     :h('button',{class:'who-btn none',type:'button',onclick:function(){reassignSheet(inst)},text:'Anyone can do this'}));
    if(aid!==me) actions.append(h('button',{class:'take',type:'button',onclick:function(){assign(inst,me)},text:ap?'Take over':'I’ll do it'}));
  }
  return h('div',{class:'row'+(done?' done':'')},
    h('button',{class:'check',type:'button','aria-pressed':done?'true':'false','aria-label':(done?'Mark not done: ':'Mark done: ')+t.title,onclick:function(){toggleDone(inst)}},h('span',{html:CHECK})),
    h('button',{class:'rowbody',type:'button','aria-label':'Open details: '+t.title,onclick:function(){detailSheet(inst)}},h('div',{class:'title',text:t.title}),meta),
    actions.childNodes.length?actions:null);
}
function group(title,items,cls){
  if(!items.length) return null;
  var mins=items.reduce(function(a,i){return a+(i.task.minutes||0)},0);
  return h('section',{class:'group '+(cls||'')},
    h('h3',{},title,h('span',{class:'n',text:items.length+(mins?' · about '+(mins>=60?(Math.round(mins/6)/10)+' h':mins+' min'):'')})),
    h('div',{class:'list'},items.map(taskRow)));
}
function roomPicker(){
  var sel=h('select',{id:'room-filter','aria-label':'Show one room'},
    h('option',{value:'',text:'All rooms'}),
    S.rooms.slice().sort(function(a,b){return (a.ts||0)-(b.ts||0)||a.name.localeCompare(b.name)}).map(function(r){return h('option',{value:r.id,text:r.name})}),
    h('option',{value:'__house',text:'Whole house'}));
  sel.value=S.roomFilter;
  sel.addEventListener('change',function(){S.roomFilter=sel.value;store('skoon.roomFilter',sel.value);render()});
  return h('label',{class:'roomsel'},h('span',{class:'glabel',text:'Room'}),sel);
}
function scopeBar(){
  var btn=function(key,val,label){return h('button',{class:'chip-btn',type:'button','aria-pressed':S[key]===val?'true':'false',onclick:function(){S[key]=val;store('skoon.'+key,val);render()},text:label})};
  return h('div',{class:'ctrls'},
    h('div',{class:'chips',role:'group','aria-label':'Show'},btn('scope','mine','My jobs'),btn('scope','all','Everyone')),
    h('div',{class:'chips',role:'group','aria-label':'Group by'},h('span',{class:'glabel',text:'Group by'}),btn('group','time','When'),btn('group','room','Room')),
    roomPicker());
}
function viewToday(){
  var root=h('div',{class:'stack'});
  if(!S.tasks.length){root.append(emptyHouse());return root}
  var all=instances();
  if(S.roomFilter&&S.roomFilter!=='__house'&&!room(S.roomFilter)) S.roomFilter='';
  var scoped=all.filter(function(i){
    var a=assigneeOf(i), rf=S.roomFilter;
    var inRoom=!rf||(rf==='__house'?!room(i.task.roomId):i.task.roomId===rf);
    return inRoom&&(S.scope==='all'||!a||a===me);
  });
  var due=scoped.filter(function(i){return i.due<=TODAY});
  var doneN=due.filter(isDone).length;
  var late=scoped.filter(function(i){return i.due<TODAY&&!isDone(i)}).sort(function(a,b){return a.due-b.due});
  var now=scoped.filter(function(i){return +i.due===+TODAY&&!isDone(i)});
  var soon=scoped.filter(function(i){return i.due>TODAY&&!isDone(i)}).sort(function(a,b){return a.due-b.due});
  var done=scoped.filter(function(i){return isDone(i)&&!i.carry}).sort(function(a,b){return (b.mark.at||'')<(a.mark.at||'')?-1:1});
  var segs=[]; for(var k=0;k<due.length&&k<24;k++) segs.push(h('i',{class:k<doneN?'on':''}));
  var left=due.length-doneN, p=person(me);
  root.append(h('section',{class:'hero'},
    h('div',{class:'date',text:'Hi '+(p?p.name:'')+' · '+TODAY.toLocaleDateString(undefined,{weekday:'long',day:'numeric',month:'long'})}),
    h('div',{class:'big'},due.length?doneN+' of '+due.length:'Nothing due',h('small',{text:due.length?(left?left+' still to do':'all done, lekker'):'right now'})),
    due.length?h('div',{class:'track','aria-hidden':'true'},segs):null));
  root.append(scopeBar());
  if(S.group==='room'){
    var byRoom={}, open=late.concat(now,soon);
    open.forEach(function(i){var k=room(i.task.roomId)?i.task.roomId:'';(byRoom[k]=byRoom[k]||[]).push(i)});
    Object.keys(byRoom).sort(function(a,b){
      if(!a) return 1; if(!b) return -1;
      var ra=room(a), rb=room(b); return (ra.ts||0)-(rb.ts||0)||ra.name.localeCompare(rb.name);
    }).forEach(function(k){root.append(group(k?room(k).name:'Whole house',byRoom[k]))});
  }else root.append(group('Overdue',late,'late'),group('Today',now),group('Coming up',soon));
  if(!late.length&&!now.length&&!soon.length) root.append(h('p',{class:'note',text:S.roomFilter?'Nothing to do in this room right now.':S.scope==='mine'?'Nothing for you right now. Switch to Everyone to see the whole house.':'Nothing left to do.'}));
  if(done.length) root.append(h('details',{class:'donebox'},h('summary',{text:'Done ('+done.length+')'}),h('div',{class:'list'},done.map(taskRow))));
  return root;
}
function emptyHouse(){
  if(!isAdminPerson()) return h('div',{class:'empty'},h('h3',{text:'Nothing on the rota yet'}),h('p',{text:'An admin still needs to add the rooms and tasks. Check back soon.'}));
  var go=h('button',{class:'btn primary',type:'button',onclick:function(){S.tab='manage';S.manage='tasks';render()},text:'Open Manage'});
  var ex=h('button',{class:'btn ghost',type:'button',text:'Fill in an example house',onclick:async function(){if(!needAdmin()){S.tab='manage';render();return} ex.disabled=true;await loadExample();ex.disabled=false}});
  return h('div',{class:'empty'},h('h3',{text:'Nothing on the rota yet'}),
    h('p',{text:'Add your rooms, then the daily, weekly and monthly jobs. Or fill in an example house and change it to match yours.'}),
    h('div',{class:'btnrow'},go,ex));
}
function viewRooms(){
  var root=h('div',{class:'stack'}), adm=unlocked();
  root.append(h('div',{class:'pagehead'},h('h2',{text:'Rooms'}),adm?h('button',{class:'btn primary',type:'button',onclick:function(){roomSheet(null)},text:'Add room'}):null));
  if(!S.rooms.length) root.append(h('div',{class:'empty'},h('h3',{text:'No rooms yet'}),h('p',{text:adm?'Add each room with its flooring and main furniture.':'An admin can add the rooms from Manage.'})));
  S.rooms.slice().sort(function(a,b){return (a.ts||0)-(b.ts||0)||a.name.localeCompare(b.name)}).forEach(function(r){
    var fi=floorInfo(r.floor), n=S.tasks.filter(function(t){return t.roomId===r.id}).length;
    var inner=[h('h3',{text:r.name}),
      r.floor?h('div',{class:'floor'},h('b',{text:r.floor}),fi?h('span',{text:fi.hint}):null):h('div',{class:'sub',text:'Flooring not set'}),
      (r.furniture&&r.furniture.length)?h('div',{class:'furn'},r.furniture.map(function(x){return h('span',{text:x})})):h('div',{class:'sub',text:'No furniture listed'}),
      r.notes?h('div',{class:'sub',text:r.notes}):null,
      h('div',{class:'cardfoot'},h('span',{text:n+(n===1?' task':' tasks')}),adm?h('span',{text:'Tap to edit'}):null)];
    root.append(adm?h('button',{class:'card',type:'button',onclick:function(){roomSheet(r)},'aria-label':'Edit '+r.name},inner):h('div',{class:'card'},inner));
  });
  return root;
}

/* ---------- manage (admin) ---------- */
function viewLock(){
  var p=person(me);
  if(!isAdminPerson()){
    var admins=S.people.filter(function(x){return x.role==='admin'}).map(function(x){return x.name});
    return h('div',{class:'panel'},h('h2',{text:'Admins only'}),
      h('p',{text:'Rooms, tasks and people can only be changed by an admin.'+(admins.length?' Ask '+admins.join(' or ')+'.':'')}));
  }
  var input=codeInput('unlock-code'), err=h('div',{class:'err',role:'alert'});
  var form=h('form',{class:'panel',onsubmit:async function(e){
    e.preventDefault();
    if(Date.now()<S.lockedUntil){err.textContent='Too many tries. Wait a moment.';return}
    var cfg=S.config; if(!cfg) return;
    var hs=await hashCode(input.value,cfg.salt);
    if(hs===cfg.hash){S.fails=0;S.adminUntil=Date.now()+ADMIN_MIN*60000;render()}
    else{S.fails++;input.value='';if(S.fails>=5){S.lockedUntil=Date.now()+30000;S.fails=0;err.textContent='Too many tries. Wait 30 seconds.'}else err.textContent='That passcode is not right.'}
  }},
    h('h2',{text:'Manage is locked'}),
    h('p',{text:'Enter the admin passcode, '+p.name+'.'}),
    field('Passcode',input),err,
    h('button',{class:'btn primary',type:'submit',text:'Unlock'}),
    h('p',{class:'hint',style:'font-size:.8rem',text:'Forgot it? Delete the document config/admin in the Firebase console. The next person to open the app sets a new passcode.'}));
  return form;
}
function viewManage(){
  if(!unlocked()) return viewLock();
  var root=h('div',{class:'stack'});
  root.append(h('div',{class:'pagehead'},h('h2',{text:'Manage'}),h('button',{class:'btn ghost',type:'button',onclick:function(){S.adminUntil=0;render()},text:'Lock now'})));
  root.append(h('div',{class:'chips',role:'group','aria-label':'Manage section'},[['tasks','Tasks'],['people','People'],['security','Passcode']].map(function(o){
    return h('button',{class:'chip-btn',type:'button','aria-pressed':S.manage===o[0]?'true':'false',onclick:function(){S.manage=o[0];render()},text:o[1]});
  })));
  root.append(S.manage==='people'?manPeople():S.manage==='security'?manSecurity():manTasks());
  return root;
}
function manTasks(){
  var root=h('div',{class:'stack'});
  root.append(h('div',{class:'btnrow'},h('button',{class:'btn primary',type:'button',onclick:function(){taskSheet(null)},text:'Add task'}),
    S.tasks.length?null:h('button',{class:'btn ghost',type:'button',text:'Fill in an example house',onclick:function(e){e.target.disabled=true;loadExample()}})));
  [['daily','Every day'],['weekly','Every week'],['monthly','Every month']].forEach(function(g){
    var ts=S.tasks.filter(function(t){return t.freq===g[0]}).sort(function(a,b){
      if(g[0]==='weekly') return (a.weekday||6)-(b.weekday||6)||a.title.localeCompare(b.title);
      if(g[0]==='monthly') return (a.monthDay||1)-(b.monthDay||1)||a.title.localeCompare(b.title);
      return a.title.localeCompare(b.title);
    });
    if(!ts.length) return;
    root.append(h('section',{class:'group'},h('h3',{},g[1],h('span',{class:'n',text:String(ts.length)})),
      h('div',{class:'list'},ts.map(function(t){
        var r=room(t.roomId), p=person(t.assignee);
        return h('button',{class:'trow',type:'button',onclick:function(){taskSheet(t)}},
          h('div',{class:'title',text:t.title}),
          p?h('span',{class:'who-btn',style:'pointer-events:none'},avatar(p),p.name):h('span',{class:'mins',text:'Anyone'}),
          h('div',{class:'meta'},h('span',{text:r?r.name:'Whole house'}),h('span',{text:scheduleText(t)}),t.minutes?h('span',{text:t.minutes+' min'}):null));
      }))));
  });
  return root;
}
function weeklyMinutes(pid){
  return S.tasks.reduce(function(a,t){
    if(t.assignee!==pid||!t.minutes) return a;
    return a+t.minutes*(t.freq==='daily'?7:t.freq==='weekly'?1:7/30.4);
  },0);
}
function manPeople(){
  var root=h('div',{class:'stack'});
  root.append(h('div',{class:'btnrow'},h('button',{class:'btn primary',type:'button',onclick:newPersonSheet,text:'Add person'})));
  S.people.slice().sort(function(a,b){return (a.ts||0)-(b.ts||0)}).forEach(function(p){
    var n=S.tasks.filter(function(t){return t.assignee===p.id}).length, m=weeklyMinutes(p.id);
    root.append(h('button',{class:'prow',type:'button',onclick:function(){personSheet(p)},'aria-label':'Edit '+p.name},
      avatar(p,true),
      h('div',{},h('div',{class:'nm',text:p.name}),h('div',{class:'sm',text:n+(n===1?' task':' tasks')+(m?' · about '+(m>=60?(Math.round(m/6)/10)+' h':Math.round(m)+' min')+' a week':'')})),
      h('span',{class:'role-tag'+(p.role==='admin'?' admin':''),text:p.role==='admin'?'Admin':'Member'})));
  });
  root.append(h('p',{class:'note',text:'To invite someone, use the Share button at the top and give them Contributor access. They open the same link and tap their own name.'}));
  return root;
}
function manSecurity(){
  var a=codeInput('np-a','New passcode'), b=codeInput('np-b','Repeat'), err=h('div',{class:'err',role:'alert'});
  return h('form',{class:'panel',onsubmit:async function(e){
    e.preventDefault();
    if(!validCode(a.value)){err.textContent='Use 4 to 8 digits.';return}
    if(a.value!==b.value){err.textContent='The two entries do not match.';return}
    if(await writeConfig(a.value)){a.value='';b.value='';err.textContent='';toast('Passcode changed.')}
  }},h('h2',{text:'Change passcode'}),
    h('p',{text:'Manage locks itself after '+ADMIN_MIN+' minutes without changes.'}),
    field('New passcode',a,'4 to 8 digits.'),field('Repeat it',b),err,
    h('button',{class:'btn primary',type:'submit',text:'Save passcode'}),
    h('p',{class:'hint',style:'font-size:.8rem',text:'This lock keeps people from changing things by accident. Everyone shares one list, so it is not bank-level security.'}));
}

/* ---------- first-time setup ---------- */
function viewSetup(){
  var name=h('input',{id:'su-name',type:'text',maxlength:30,placeholder:'Your first name',autocomplete:'off'});
  var a=codeInput('su-a','Passcode'), b=codeInput('su-b','Repeat'), err=h('div',{class:'err',role:'alert'});
  return h('form',{class:'panel',onsubmit:async function(e){
    e.preventDefault(); var n=name.value.trim();
    if(!n){err.textContent='Add your name.';return}
    if(!validCode(a.value)){err.textContent='The passcode needs 4 to 8 digits.';return}
    if(a.value!==b.value){err.textContent='The two passcodes do not match.';return}
    var id=await addPerson(n,'admin'); if(!id) return;
    if(await writeConfig(a.value)){me=id;store('skoon.me',id);S.adminUntil=Date.now()+ADMIN_MIN*60000;render()}
  }},
    h('h2',{text:'Set up your household'}),
    h('p',{text:'You become the first admin. Admins change rooms, tasks and people. Everyone else just taps their name and ticks off jobs.'}),
    field('Your name',name),field('Admin passcode',a,'4 to 8 digits. You will need it to open Manage.'),field('Repeat the passcode',b),err,
    h('button',{class:'btn primary',type:'submit',text:'Create household'}));
}

async function loadExample(){
  if(!needAdmin()) return;
  var ok=await save(async function(){
    var R={};
    var rooms=[
      ['Kitchen','Tile',['Granite counters','Stainless steel fridge','Wooden table','Gas hob'],''],
      ['Living room','Wood / parquet',['Fabric couch','Glass coffee table','TV unit','Wool rug'],''],
      ['Bathroom','Tile',['Vanity unit','Glass shower door'],''],
      ['Main bedroom','Carpet',['Bed','Bedside tables','Built-in wardrobe'],''],
      ['Entrance','Natural stone',['Shoe rack','Console table'],'Dusty from the road']
    ];
    for(var i=0;i<rooms.length;i++){
      var ref=await db.collection('rooms').add({name:rooms[i][0],floor:rooms[i][1],furniture:rooms[i][2],notes:rooms[i][3],ts:Date.now()+i});
      R[rooms[i][0]]=ref.id;
    }
    var T=[
      ['Wash the dishes','Kitchen','daily',0,0,15],['Wipe counters and hob','Kitchen','daily',0,0,5],['Sweep the kitchen floor','Kitchen','daily',0,0,5],
      ['Make the beds','Main bedroom','daily',0,0,5],['Wipe the basin and taps','Bathroom','daily',0,0,3],
      ['Mop kitchen and bathroom floors','Kitchen','weekly',6,0,25],['Vacuum the living room','Living room','weekly',6,0,20],
      ['Clean the toilet and shower','Bathroom','weekly',5,0,25],['Change the bed linen','Main bedroom','weekly',7,0,15],
      ['Dust the furniture','Living room','weekly',3,0,15],['Vacuum the carpet','Main bedroom','weekly',7,0,15],
      ['Clean the oven','Kitchen','monthly',0,1,30],['Wipe fridge shelves','Kitchen','monthly',0,28,20],
      ['Wash the windows','','monthly',0,15,45],['Wipe skirting boards','','monthly',0,10,30],['Clean under the couch','Living room','monthly',0,20,15]
    ];
    for(var j=0;j<T.length;j++){
      var t=T[j];
      await db.collection('tasks').add({title:t[0],roomId:t[1]?R[t[1]]:'',freq:t[2],weekday:t[3]||6,monthDay:t[4]||1,assignee:'',minutes:t[5],created:iso(TODAY),ts:Date.now()+j});
    }
  });
  if(ok) toast('Example house added. Change anything to match yours.');
}

/* ---------- shell ---------- */
function renderTabs(show){
  var nav=$('.tabs'); nav.hidden=!show;
  var t=$('#tabs'); t.replaceChildren();
  [['today','Today',ICONS.today],['rooms','Rooms',ICONS.rooms],['manage','Manage',unlocked()?ICONS.unlock:ICONS.lock]].forEach(function(x){
    var b=h('button',{type:'button',onclick:function(){S.tab=x[0];store('skoon.tab',x[0]);render();window.scrollTo(0,0)}},h('span',{html:x[2]}),x[1]);
    if(S.tab===x[0]) b.setAttribute('aria-current','page');
    t.append(b);
  });
}
function renderMe(){
  var b=$('#me-btn'), p=person(me);
  if(!p||!S.config){b.hidden=true;return}
  b.hidden=false; b.replaceChildren(avatar(p),h('span',{class:'nm',text:p.name}));
  b.setAttribute('aria-label','Signed in as '+p.name+'. Switch person');
}
function render(){
  var d=dayStart(new Date()); if(+d!==+TODAY) TODAY=d;
  var main=$('#main');
  var set=function(){main.replaceChildren.apply(main,Array.prototype.slice.call(arguments).filter(Boolean))};
  if(S.needConfig){renderTabs(false);renderMe();set(h('div',{class:'empty'},h('h3',{text:'Database not connected yet'}),h('p',{text:'Paste your Firebase settings into firebase-config.js, then reload. The README has the steps.'})));return}
  if(S.dbMissing){renderTabs(false);renderMe();set(h('div',{class:'empty'},h('h3',{text:'Cannot reach the database'}),h('p',{text:'Check the internet connection and the Firebase settings, then reload.'})));return}
  if(!['rooms','tasks','people','marks','config'].every(function(k){return S.ready[k]})){
    renderTabs(false);renderMe();set(h('p',{class:'note',text:S.slow?'The shared list cannot be reached yet. It will appear as soon as the connection is back.':'Loading the house…'}));return;
  }
  if(!S.config){renderTabs(false);renderMe();set(S.readOnly?h('div',{class:'banner',text:'This household is not set up yet. Ask the owner to open the page first.'}):viewSetup());return}
  if(!person(me)){me=null;renderTabs(false);renderMe();set(viewWho());return}
  if(S.adminUntil&&Date.now()>=S.adminUntil) S.adminUntil=0;
  renderTabs(true);renderMe();
  var v=S.tab==='rooms'?viewRooms():S.tab==='manage'?viewManage():viewToday();
  set(S.readOnly?h('div',{class:'banner',text:'You can view the rota but not change it. '}):null,v);
}

async function start(){
  me=store('skoon.me')||null; S.scope=store('skoon.scope')||'mine'; S.group=store('skoon.group')==='room'?'room':'time'; S.roomFilter=store('skoon.roomFilter')||''; S.tab=store('skoon.tab')||'today';
  if(S.tab==='tasks'||S.tab==='people') S.tab='manage';
  $('#me-btn').addEventListener('click',meSheet);
  render();
  var cfg=window.SKOON_FIREBASE;
  if(!cfg||!cfg.apiKey||/PASTE/.test(cfg.apiKey)){S.needConfig=true;render();return}
  try{
    firebase.initializeApp(cfg); db=firebase.firestore();
    try{Promise.resolve(db.enablePersistence&&db.enablePersistence({synchronizeTabs:true})).catch(function(){})}catch(e){}
  }catch(e){db=null}
  if(!db){S.dbMissing=true;render();return}
  var timer=setTimeout(function(){S.slow=true;render()},10000);
  function ok(key){S.ready[key]=true;clearTimeout(timer);S.slow=false}
  function fail(){S.slow=true;render()}
  ['rooms','tasks','people'].forEach(function(k){
    db.collection(k).onSnapshot(function(snap){S[k]=snap.docs.map(function(d){return Object.assign({id:d.id},d.data())});ok(k);render()},fail);
  });
  db.collection('marks').where('day','>=',iso(addDays(TODAY,-45))).onSnapshot(function(snap){
    S.marks=snap.docs.map(function(d){return Object.assign({id:d.id},d.data())});ok('marks');render();
  },fail);
  db.doc('config/admin').onSnapshot(function(snap){S.config=snap.exists?snap.data():null;ok('config');render()},fail);
  document.addEventListener('visibilitychange',function(){if(!document.hidden) render()});
  setInterval(function(){
    var expired=S.adminUntil&&Date.now()>=S.adminUntil;
    if((expired||+dayStart(new Date())!==+TODAY)&&!sheet) render();
  },30000);
}
start();
})();
