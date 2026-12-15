
(function(){
'use strict';
var $=function(s){return document.querySelector(s)};
var db=null, auth=null, me=null;
var S={shopping:[],shopError:false,rooms:[],tasks:[],people:[],marks:[],config:null,tab:'today',scope:'mine',group:'time',roomFilter:'',manage:'tasks',ready:{},readOnly:false,dbMissing:false,needConfig:false,needSignIn:false,slow:false,adminUntil:0,fails:0,lockedUntil:0};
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
var FLOORBUY={'Tile':['Tile cleaner','Grout brush'],'Wood / parquet':['Wood floor cleaner','Microfibre mop pads'],'Laminate':['Laminate floor cleaner'],'Vinyl':['Vinyl floor cleaner'],'Carpet':['Carpet freshener','Vacuum bags'],'Concrete / screed':['Floor degreaser'],'Natural stone':['pH-neutral stone cleaner']};
var BASICS=['Dish soap','Multi-surface spray','Glass cleaner','Toilet cleaner','Bleach','Sponges','Microfibre cloths','Mop heads','Bin bags','Laundry powder','Fabric softener','Descaler','Dishwasher tablets','Air freshener'];
var ICONS={
 shop:'<svg viewBox="0 0 24 24"><path d="M3 4h2.2l2 10.2a1.5 1.5 0 0 0 1.5 1.2h8.2a1.5 1.5 0 0 0 1.5-1.1L20 8H6.2"/><circle cx="9.5" cy="19.5" r="1.4"/><circle cx="17" cy="19.5" r="1.4"/></svg>',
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
var ART='<svg viewBox="0 0 120 100" aria-hidden="true"><path class="a1" d="M30 46h60l-6 38a8 8 0 0 1-8 7H44a8 8 0 0 1-8-7z"/><path class="a2" d="M26 46h68"/><path class="a2" d="M38 46c0-14 10-22 22-22s22 8 22 22"/><circle class="a3" cx="32" cy="28" r="7"/><circle class="a3" cx="94" cy="22" r="5"/><circle class="a3" cx="80" cy="9" r="3.5"/><path class="a4" d="M60 54l3.2 7.3 7.3 3.2-7.3 3.2-3.2 7.3-3.2-7.3-7.3-3.2 7.3-3.2z"/></svg>';
var THEME_ICONS={
 auto:'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17" /><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" stroke="none"/></svg>',
 light:'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/></svg>',
 dark:'<svg viewBox="0 0 24 24"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/></svg>'
};
function renderTheme(){
  var b=$('#theme-btn'); if(!b) return;
  var t=store('skoon.theme')||'auto';
  b.innerHTML=THEME_ICONS[t]||THEME_ICONS.auto;
  b.setAttribute('aria-label','Appearance: '+t+'. Tap to change');
}
function cycleTheme(){
  var order=['auto','light','dark'], t=store('skoon.theme')||'auto', n=order[(order.indexOf(t)+1)%3];
  store('skoon.theme',n); applyTheme(n); renderTheme(); toast('Appearance: '+({auto:'Automatic',light:'Light',dark:'Dark'})[n]);
}
function ap(e){for(var i=1;i<arguments.length;i++) append(e,arguments[i])}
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
var ROOMCOLORS=['#2E86AB','#E4572E','#6B9A2F','#9B5DE5','#F2A541','#16A085','#D64B8A','#5C6B73'];
function roomColor(id){
  var rs=S.rooms.slice().sort(function(a,b){return (a.ts||0)-(b.ts||0)||a.name.localeCompare(b.name)});
  var i=rs.findIndex(function(r){return r.id===id});
  return i<0?'var(--muted)':ROOMCOLORS[i%ROOMCOLORS.length];
}
function roomLabel(r){return h('span',{class:'rm'},h('i',{class:'rdot',style:'background:'+(r?roomColor(r.id):'var(--muted)')}),r?r.name:'Whole house')}
function fmtMins(m){return m>=60?(Math.round(m/6)/10)+' h':Math.round(m)+' min'}
function applyTheme(t){var r=document.documentElement; if(t==='light'||t==='dark') r.setAttribute('data-theme',t); else r.removeAttribute('data-theme')}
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
function toast(msg,actionLabel,fn){
  var old=$('.toast'); if(old) old.remove();
  var t=h('div',{class:'toast',role:'status'},h('span',{text:msg}),actionLabel?h('button',{type:'button',text:actionLabel,onclick:function(){t.remove();fn()}}):null);
  document.body.append(t);
  clearTimeout(toastTimer); toastTimer=setTimeout(function(){t.remove()},actionLabel?6500:4200);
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
      var wds=weekdaysOf(t), mon=mondayOf(TODAY), pmon=addDays(mon,-7);
      if(wds.length===1){
        var wd=wds[0]-1;
        var due=addDays(mon,wd); if(created&&due<created) due=created;
        out.push(mk('w'+iso(mon),due,false));
        var pdue=addDays(pmon,wd);
        if(created&&created<=pdue){var pi=mk('w'+iso(pmon),pdue,true); if(!isDone(pi)) out.push(pi)}
      }else{
        wds.forEach(function(d){
          var dd=addDays(mon,d-1); if(created&&dd<created) return;
          out.push(mk('w'+iso(mon)+'d'+d,dd,false));
        });
      }
    }else{
      var y=TODAY.getFullYear(), m=TODAY.getMonth(), md=t.monthDay||1;
      var dim=new Date(y,m+1,0).getDate();
      var due2=new Date(y,m,Math.min(md,dim)); if(created&&due2<created) due2=created;
      out.push(mk('m'+y+'-'+pad(m+1),due2,false));
      var py=m===0?y-1:y, pm=m===0?11:m-1, pdim=new Date(py,pm+1,0).getDate();
      var pdue2=new Date(py,pm,Math.min(md,pdim));
      if(created&&created<=pdue2){var pi2=mk('m'+py+'-'+pad(pm+1),pdue2,true); if(!isDone(pi2)) out.push(pi2)}
    }
  });
  return out;
}
function isDone(i){return !!(i.mark&&(i.mark.status==='done'||i.mark.status==='skipped'))}
function assigneeOf(i){var a=(i.mark&&i.mark.by)||i.task.assignee||'';return a&&person(a)?a:''}
function dueText(i){
  var diff=Math.round((i.due-TODAY)/864e5);
  if(i.carry) return {t:'Carried over from '+(i.task.freq==='weekly'?'last week':'last month'),c:'late'};
  if(diff<0) return {t:'Was due '+fmtDay(i.due),c:'late'};
  if(diff===0) return {t:i.task.freq==='daily'?'Today':'Due today',c:'soon'};
  if(diff===1) return {t:'Tomorrow',c:''};
  return {t:fmtDay(i.due),c:''};
}
function weekdaysOf(t){return (t.weekdays&&t.weekdays.length?t.weekdays:[t.weekday||6]).slice().sort(function(a,b){return a-b})}
function scheduleText(t){
  if(t.freq==='daily') return 'Every day';
  if(t.freq==='weekly'){var wd=weekdaysOf(t); return 'Every '+(wd.length===1?WEEKDAYS[wd[0]-1]:wd.map(function(d){return WEEKDAYS[d-1].slice(0,3)}).join(', '))}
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
    h('div',{class:'welcome'},h('div',{class:'art',html:ART}),h('h2',{style:'font-size:2rem',text:'Who is cleaning?'}),h('p',{class:'note',text:'Tap your name. This device will remember you.'})),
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
    unlocked()?h('button',{type:'button',onclick:function(){S.adminUntil=0;closeSheet();render()},html:'<span style="width:26px;text-align:center">🔒</span><span>Lock admin tools</span>'}):null,
    auth?h('button',{type:'button',onclick:function(){closeSheet();auth.signOut().then(function(){location.reload()})},html:'<span style="width:26px;text-align:center">🚪</span><span>Sign this phone out of the household</span>'}):null);
  var cur=store('skoon.theme')||'auto';
  var theme=h('fieldset',{class:'field'},h('legend',{text:'Appearance'}),h('div',{class:'seg'},[['auto','Auto'],['light','Light'],['dark','Dark']].map(function(o){
    return h('label',{},h('input',{type:'radio',name:'theme',value:o[0],checked:o[0]===cur,onchange:function(){store('skoon.theme',o[0]);applyTheme(o[0]);renderTheme()}}),h('span',{text:o[1]}));
  })));
  openSheet(p.name,h('div',{class:'stack'},h('p',{class:'note',text:p.role==='admin'?'Admin. Rooms, tasks and people are under Manage.':'Member. You can tick off jobs and take over from others.'}),list,theme));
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
  var selFurn=t&&t.furniture?t.furniture.slice():[];
  var furnBox=h('div',{class:'field'});
  function renderFurn(){
    var r=room(roomSel.value); furnBox.replaceChildren();
    if(!r){furnBox.hidden=true;return}
    furnBox.hidden=false;
    var all=(r.furniture||[]).slice(); selFurn.forEach(function(x){if(all.indexOf(x)<0) all.push(x)});
    furnBox.append(h('span',{text:'Which furniture? (optional)'}));
    if(!all.length){furnBox.append(h('span',{class:'hint',text:'This room has no furniture listed yet. Add some under Rooms.'}));return}
    furnBox.append(h('div',{class:'suggs'},all.map(function(f){
      var b=h('button',{type:'button',class:'chip-pick','aria-pressed':selFurn.indexOf(f)>-1?'true':'false',onclick:function(){
        var k=selFurn.indexOf(f); if(k>-1) selFurn.splice(k,1); else selFurn.push(f);
        b.setAttribute('aria-pressed',selFurn.indexOf(f)>-1?'true':'false');
      },text:f});
      return b;
    })));
  }
  roomSel.addEventListener('change',function(){selFurn=[];renderFurn()});
  var freq=t?t.freq:'weekly';
  var seg=h('div',{class:'seg'},[['daily','Daily'],['weekly','Weekly'],['monthly','Monthly']].map(function(o){
    return h('label',{},h('input',{type:'radio',name:'t-freq',value:o[0],checked:o[0]===freq,onchange:function(){freq=o[0];sync()}}),h('span',{text:o[1]}));
  }));
  var days=t?weekdaysOf(t):[6];
  var dayBtns=h('div',{class:'daypick',role:'group','aria-label':'Days of the week'},WEEKDAYS.map(function(d,i){
    var n=i+1;
    var b=h('button',{type:'button','aria-pressed':days.indexOf(n)>-1?'true':'false','aria-label':d,onclick:function(){
      var k=days.indexOf(n);
      if(k>-1){if(days.length>1) days.splice(k,1)}else days.push(n);
      b.setAttribute('aria-pressed',days.indexOf(n)>-1?'true':'false');
    },text:d.slice(0,3)});
    return b;
  }));
  var wd=h('div',{class:'field'},h('span',{text:'On which days?'}),dayBtns,h('span',{class:'hint',text:'Tap more than one to repeat it on several days.'}));
  var md=h('select',{id:'t-md'},Array.from({length:31},function(_,i){return h('option',{value:String(i+1),text:ord(i+1)})}));
  md.value=String(t&&t.monthDay||1);
  var wdF=wd, mdF=field('On which day of the month?',md,'Short months use their last day instead.');
  function sync(){wdF.hidden=freq!=='weekly';mdF.hidden=freq!=='monthly'}
  var who=h('select',{id:'t-who'},h('option',{value:'',text:'Anyone'}),S.people.map(function(p){return h('option',{value:p.id,text:p.name})}));
  who.value=t&&person(t.assignee)?t.assignee:'';
  var tnotes=h('textarea',{id:'t-notes',rows:3,maxlength:400,placeholder:'e.g. Move the rug first. Use the pH-neutral cleaner.'}); tnotes.value=t?(t.notes||''):'';
  var sup=h('input',{id:'t-sup',type:'text',maxlength:200,placeholder:'Floor cleaner, mop, bucket'}); sup.value=t&&t.supplies?t.supplies.join(', '):'';
  var mins=h('input',{id:'t-min',type:'number',min:'0',max:600,step:'5',inputmode:'numeric',value:t&&t.minutes?String(t.minutes):'',placeholder:'15'});
  var form=h('form',{class:'stack',onsubmit:async function(e){
    e.preventDefault(); var n=title.value.trim(); if(!n) return;
    var data={title:n,roomId:roomSel.value,freq:freq,weekday:days.slice().sort(function(a,b){return a-b})[0],weekdays:days.slice().sort(function(a,b){return a-b}),furniture:roomSel.value?selFurn.slice():[],monthDay:Number(md.value),assignee:who.value,notes:tnotes.value.trim(),supplies:sup.value.split(',').map(function(x){return x.trim()}).filter(Boolean).slice(0,12),minutes:Math.max(0,Math.min(600,Number(mins.value)||0))};
    var ok=await save(function(){return t?db.doc('tasks/'+t.id).update(data):db.collection('tasks').add(Object.assign({created:iso(TODAY),ts:Date.now()},data))});
    if(ok) closeSheet();
  }},
    field('Task',title),field('Room',roomSel),furnBox,
    h('fieldset',{class:'field'},h('legend',{text:'How often?'}),seg),
    wdF,mdF,
    field('Usually done by',who),
    field('Minutes it takes',mins,'Optional. Used to balance the workload.'),
    field('How to do it',tnotes,'Optional. Shown when someone opens the job.'),
    field('Supplies needed',sup,'Optional. Separate with commas. Anyone can add them to the shopping list.'),
    h('div',{class:'actions'},
      t?twoStepDelete('Delete task',async function(){
        if(await save(function(){return db.doc('tasks/'+t.id).delete()})) closeSheet();
      }):null,
      h('button',{class:'btn ghost',type:'button',onclick:closeSheet,text:'Cancel'}),
      h('button',{class:'btn primary',type:'submit',text:'Save'})));
  sync(); renderFurn();
  openSheet(t?'Edit task':'New task',form);
}

function detailSheet(inst){
  var t=inst.task, r=room(t.roomId), fi=r?floorInfo(r.floor):null, done=isDone(inst);
  var aid=assigneeOf(inst), ap=person(aid), usual=person(t.assignee), d=dueText(inst);
  var kv=function(k,v){return v?h('div',{class:'kv'},h('dt',{text:k}),h('dd',{},v)):null};
  var status;
  if(done){
    var by=person(inst.mark.by), at=new Date(inst.mark.at);
    status=h('span',{class:'tag weekly',text:inst.mark.status==='skipped'?'Skipped':'Done'}); status=[status,' by '+(by?by.name:'someone')+' · '+fmtDay(at)+' '+at.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})];
  }else status=h('span',{class:d.c,style:d.c==='late'?'color:var(--bad);font-weight:700':d.c==='soon'?'color:var(--accent);font-weight:700':'',text:d.t});
  var claimed=inst.mark&&inst.mark.status==='claimed';
  var dl=h('dl',{class:'details'},
    kv('Status',status),
    kv('Room',r?r.name:'Whole house'),
    kv('Furniture',t.furniture&&t.furniture.length?h('div',{class:'furn'},t.furniture.map(function(x){return h('span',{text:x})})):null),
    kv('Flooring',r&&r.floor?r.floor:null),
    kv('Care tip',fi?fi.hint:null),
    kv('In the room',r&&r.furniture&&r.furniture.length?h('div',{class:'furn'},r.furniture.map(function(x){var c=S.tasks.filter(function(t){return t.roomId===r.id&&(t.furniture||[]).indexOf(x)>-1}).length;return h('span',{text:x+(c?' \u00b7 '+c:'')})})):null),
    kv('Room notes',r&&r.notes?r.notes:null),
    kv('How to',t.notes||null),
    kv('Needs',t.supplies&&t.supplies.length?h('div',{class:'suggs'},t.supplies.map(function(n){
      var b=h('button',{type:'button',class:'chip-add',onclick:async function(){b.disabled=true;await addItem(n,{forTask:t.title,roomId:t.roomId||''});b.disabled=false}},'+ '+n);return b;
    })):null),
    kv('How often',scheduleText(t)),
    kv('Due',inst.carry?'Missed last time, still open':fmtDay(inst.due)),
    kv('Time',t.minutes?'About '+t.minutes+' minutes':null),
    kv('Usually',usual?usual.name:'Anyone'),
    kv('This round',done?null:(ap?ap.name+(claimed?' (handed over)':''):'Anyone')));
  var acts=h('div',{class:'stack',style:'gap:10px'},
    h('button',{class:'btn primary',type:'button',text:done?'Mark not done':'Mark done',onclick:function(){closeSheet();toggleDone(inst)}}),
    !done&&aid!==me?h('button',{class:'btn ghost',type:'button',text:ap?'Take over':'I\u2019ll do it',onclick:function(){closeSheet();assign(inst,me)}}):null,
    !done?h('button',{class:'btn ghost',type:'button',text:'Give to someone else',onclick:function(){reassignSheet(inst)}}):null,
    !done?h('button',{class:'btn ghost',type:'button',text:'Skip this time',onclick:function(){closeSheet();skipInst(inst)}}):null,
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
  if(busy[inst.key]) return false; busy[inst.key]=true;
  try{return await save(fn)}finally{busy[inst.key]=false}
}
function toggleDone(inst){
  if(isDone(inst)) return writeMark(inst,function(){return db.doc('marks/'+inst.key).delete()});
  S.pop=inst.key; setTimeout(function(){if(S.pop===inst.key) S.pop=null},1300);
  if(navigator.vibrate){try{navigator.vibrate(12)}catch(e){}}
  return writeMark(inst,function(){return db.doc('marks/'+inst.key).set({taskId:inst.task.id,period:inst.period,status:'done',by:me,at:new Date().toISOString(),day:iso(TODAY)})}).then(function(ok){
    if(ok) toast('Done: '+inst.task.title,'Undo',function(){writeMark(inst,function(){return db.doc('marks/'+inst.key).delete()})});
  });
}
function skipInst(inst){
  return writeMark(inst,function(){return db.doc('marks/'+inst.key).set({taskId:inst.task.id,period:inst.period,status:'skipped',by:me,at:new Date().toISOString(),day:iso(TODAY)})}).then(function(ok){
    if(ok) toast('Skipped: '+inst.task.title,'Undo',function(){writeMark(inst,function(){return db.doc('marks/'+inst.key).delete()})});
  });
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
    roomLabel(r),
    (t.furniture&&t.furniture.length)?h('span',{class:'ftag',text:t.furniture.join(', ')}):null,
    done?null:h('span',{class:d.c,text:d.t}),
    t.minutes?h('span',{text:t.minutes+' min'}):null);
  if(done){
    var by=person(inst.mark.by), at=new Date(inst.mark.at);
    var when=inst.mark.day===iso(TODAY)?at.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}):fmtDay(at);
    meta.append(h('span',{text:(inst.mark.status==='skipped'?'Skipped by ':'Done by ')+(by?by.name:'someone')+' · '+when}));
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
    h('button',{class:'check'+(S.pop===inst.key?' pop':''),type:'button','aria-pressed':done?'true':'false','aria-label':(done?'Mark not done: ':'Mark done: ')+t.title,onclick:function(){toggleDone(inst)}},h('span',{html:CHECK})),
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
  return h('div',{class:'roomsel'},sel);
}
function scopeBar(){
  var btn=function(key,val,label){return h('button',{class:'chip-btn',type:'button','aria-pressed':S[key]===val?'true':'false',onclick:function(){S[key]=val;store('skoon.'+key,val);render()},text:label})};
  return h('div',{class:'ctrls'},
    h('div',{class:'crow'},
      h('div',{class:'chips',role:'group','aria-label':'Show'},btn('scope','mine','My jobs'),btn('scope','all','Everyone')),
      h('button',{class:'icon-btn solid',type:'button','aria-label':'Share or print list',onclick:function(){listSheet('today')},html:'<svg viewBox="0 0 24 24"><path d="M12 15V4M8 8l4-4 4 4M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/></svg>'})),
    h('div',{class:'crow'},
      h('div',{class:'chips',role:'group','aria-label':'Group by'},btn('group','time','By time'),btn('group','room','By room')),
      roomPicker()));
}
function scopedInstances(){
  if(S.roomFilter&&S.roomFilter!=='__house'&&!room(S.roomFilter)) S.roomFilter='';
  return instances().filter(function(i){
    var a=assigneeOf(i), rf=S.roomFilter;
    var inRoom=!rf||(rf==='__house'?!room(i.task.roomId):i.task.roomId===rf);
    return inRoom&&(S.scope==='all'||!a||a===me);
  });
}
function viewToday(){
  var root=h('div',{class:'stack today'});
  if(!S.tasks.length){ap(root,emptyHouse());return root}
  var scoped=scopedInstances();
  var due=scoped.filter(function(i){return i.due<=TODAY});
  var doneN=due.filter(isDone).length;
  var late=scoped.filter(function(i){return i.due<TODAY&&!isDone(i)}).sort(function(a,b){return a.due-b.due});
  var now=scoped.filter(function(i){return +i.due===+TODAY&&!isDone(i)});
  var soon=scoped.filter(function(i){return i.due>TODAY&&!isDone(i)}).sort(function(a,b){return a.due-b.due});
  var done=scoped.filter(function(i){return isDone(i)&&!i.carry}).sort(function(a,b){return (b.mark.at||'')<(a.mark.at||'')?-1:1});
  var left=due.length-doneN, p=person(me), pct=due.length?Math.round(doneN/due.length*100):100;
  var minsLeft=due.filter(function(i){return !isDone(i)}).reduce(function(a,i){return a+(i.task.minutes||0)},0);
  var hr=new Date().getHours(), greet=hr<12?'Good morning':hr<18?'Good afternoon':'Good evening';
  var circ=2*Math.PI*27, off=circ*(1-(due.length?doneN/due.length:1));
  var ring=h('div',{class:'ring','aria-hidden':'true',html:'<svg viewBox="0 0 64 64"><circle class="rt" cx="32" cy="32" r="27"/><circle class="rp" cx="32" cy="32" r="27" stroke-dasharray="'+circ.toFixed(1)+'" stroke-dashoffset="'+off.toFixed(1)+'" transform="rotate(-90 32 32)"/></svg>'});
  ring.append(h('span',{class:'rn',text:due.length&&left?pct+'%':'\u2713'}));
  ap(root,installHint());
  ap(root,h('section',{class:'hero'+(due.length&&!left?' complete':'')},
    h('i',{class:'bub b1','aria-hidden':'true'}),h('i',{class:'bub b2','aria-hidden':'true'}),h('i',{class:'bub b3','aria-hidden':'true'}),h('i',{class:'bub b4','aria-hidden':'true'}),
    h('div',{class:'hero-text'},
      h('div',{class:'date',text:TODAY.toLocaleDateString(undefined,{weekday:'long',day:'numeric',month:'long'})}),
      h('h2',{class:'greet',text:greet+(p?', '+p.name:'')}),
      h('p',{class:'sub',text:!due.length?'Nothing due right now.':left?(doneN+' of '+due.length+' done'+(minsLeft?' \u00b7 about '+fmtMins(minsLeft)+' left':'')):'Everything due is done. Lekker.'})),
    ring));
  ap(root,scopeBar());
  var lists=h('div',{class:'lists'});
  if(S.group==='room'){
    var byRoom={}, open=late.concat(now,soon);
    open.forEach(function(i){var k=room(i.task.roomId)?i.task.roomId:'';(byRoom[k]=byRoom[k]||[]).push(i)});
    Object.keys(byRoom).sort(function(a,b){
      if(!a) return 1; if(!b) return -1;
      var ra=room(a), rb=room(b); return (ra.ts||0)-(rb.ts||0)||ra.name.localeCompare(rb.name);
    }).forEach(function(k){ap(lists,group(roomLabel(k?room(k):null),byRoom[k]))});
  }else ap(lists,group('Overdue',late,'late'),group('Today',now),group('Coming up',soon));
  if(!late.length&&!now.length&&!soon.length) ap(lists,clearCard(S.roomFilter?'This room is sorted':S.scope==='mine'?'All caught up':'The house is done',S.roomFilter?'Nothing to do here right now.':S.scope==='mine'?'Nothing left for you. Switch to Everyone to see the rest.':'Nothing left to do. Lekker.'));
  ap(root,lists);
  ap(root,weekCard());
  if(unlocked()) ap(root,h('button',{class:'fab',type:'button','aria-label':'Add task',onclick:function(){taskSheet(null)},html:'<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>'}));
  return root;
}
function clearCard(msg,sub){return h('div',{class:'clearcard'},h('div',{class:'art',html:ART}),h('h3',{text:msg}),h('p',{text:sub}))}
function weekStrip(){
  var mon=mondayOf(TODAY), cnt={}, max=0, days=[];
  S.marks.forEach(function(m){if(m.status==='done') cnt[m.day]=(cnt[m.day]||0)+1});
  for(var i=0;i<7;i++){var d=addDays(mon,i), c=cnt[iso(d)]||0; if(c>max) max=c; days.push({d:d,c:c})}
  var scale=Math.max(max,4);
  return h('div',{class:'strip'},days.map(function(x){
    var f=Math.min(1,x.c/scale);
    return h('div',{class:'sd'+(+x.d===+TODAY?' now':'')+(x.d>TODAY?' fut':'')},
      h('span',{class:'dl',text:x.d.toLocaleDateString(undefined,{weekday:'narrow'})}),
      h('span',{class:'dc'+(f>.45?' hi':''),style:'--f:'+f.toFixed(2),text:x.c?String(x.c):''}));
  }));
}
function weekCard(){
  var from=iso(mondayOf(TODAY)), cnt={};
  S.marks.forEach(function(m){if(m.status==='done'&&m.day>=from&&person(m.by)) cnt[m.by]=(cnt[m.by]||0)+1});
  var ids=Object.keys(cnt).sort(function(a,b){return cnt[b]-cnt[a]});
  var max=ids.length?cnt[ids[0]]:1;
  return h('section',{class:'week'},h('h3',{text:'This week'}),weekStrip(),
    ids.length?h('div',{class:'bars'},ids.map(function(id){var p=person(id);
      return h('div',{class:'bar-row'},avatar(p),h('span',{class:'bn',text:p.name}),
        h('div',{class:'bt'},h('i',{style:'width:'+Math.max(6,Math.round(cnt[id]/max*100))+'%;background:'+p.color})),
        h('span',{class:'bc',text:String(cnt[id])}));
    })):h('p',{class:'note',text:'Ticked jobs will show up here.'}));
}
function installHint(){
  var ios=/iphone|ipad|ipod/i.test(navigator.userAgent), standalone=navigator.standalone||(window.matchMedia&&matchMedia('(display-mode: standalone)').matches);
  if(!ios||standalone||store('skoon.hint')==='1') return null;
  return h('div',{class:'hint-card'},h('span',{text:'Tip: tap Share in Safari, then Add to Home Screen, to use this like an app.'}),
    h('button',{type:'button','aria-label':'Dismiss',text:'\u2715',onclick:function(){store('skoon.hint','1');render()}}));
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
  var root=h('div',{class:'stack wide'}), adm=unlocked(), grid=h('div',{class:'rgrid'});
  ap(root,h('div',{class:'pagehead'},h('h2',{text:'Rooms'}),adm?h('button',{class:'btn primary',type:'button',onclick:function(){roomSheet(null)},text:'Add room'}):null));
  if(!S.rooms.length) ap(root,h('div',{class:'empty'},h('h3',{text:'No rooms yet'}),h('p',{text:adm?'Add each room with its flooring and main furniture.':'An admin can add the rooms from Manage.'})));
  var openNow=instances().filter(function(i){return !isDone(i)&&i.due<=TODAY});
  S.rooms.slice().sort(function(a,b){return (a.ts||0)-(b.ts||0)||a.name.localeCompare(b.name)}).forEach(function(r){
    var fi=floorInfo(r.floor), n=S.tasks.filter(function(t){return t.roomId===r.id}).length;
    var todo=openNow.filter(function(i){return i.task.roomId===r.id}).length;
    var inner=[h('h3',{class:'rm'},h('i',{class:'rdot lg',style:'background:'+roomColor(r.id)}),r.name),
      r.floor?h('div',{class:'floor'},h('b',{text:r.floor}),fi?h('span',{text:fi.hint}):null):h('div',{class:'sub',text:'Flooring not set'}),
      (r.furniture&&r.furniture.length)?h('div',{class:'furn'},r.furniture.map(function(x){var c=S.tasks.filter(function(t){return t.roomId===r.id&&(t.furniture||[]).indexOf(x)>-1}).length;return h('span',{text:x+(c?' \u00b7 '+c:'')})})):h('div',{class:'sub',text:'No furniture listed'}),
      r.notes?h('div',{class:'sub',text:r.notes}):null,
      h('div',{class:'cardfoot'},h('span',{text:n+(n===1?' task':' tasks')}),n?h('span',{class:'pill'+(todo?'':' ok'),text:todo?todo+' to do':'All clear'}):null,adm?h('span',{text:'Tap to edit'}):null)];
    ap(grid,adm?h('button',{class:'card',type:'button',onclick:function(){roomSheet(r)},'aria-label':'Edit '+r.name},inner):h('div',{class:'card'},inner));
  });
  ap(root,grid);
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
  ap(root,h('div',{class:'pagehead'},h('h2',{text:'Manage'}),h('button',{class:'btn ghost',type:'button',onclick:function(){S.adminUntil=0;render()},text:'Lock now'})));
  ap(root,h('div',{class:'chips',role:'group','aria-label':'Manage section'},[['tasks','Tasks'],['people','People'],['security','Passcode'],['reset','Clear']].map(function(o){
    return h('button',{class:'chip-btn',type:'button','aria-pressed':S.manage===o[0]?'true':'false',onclick:function(){S.manage=o[0];render()},text:o[1]});
  })));
  ap(root,S.manage==='people'?manPeople():S.manage==='security'?manSecurity():S.manage==='reset'?manReset():manTasks());
  return root;
}
function manTasks(){
  var root=h('div',{class:'stack'});
  ap(root,h('div',{class:'btnrow'},h('button',{class:'btn primary',type:'button',onclick:function(){taskSheet(null)},text:'Add task'}),h('button',{class:'btn ghost',type:'button',onclick:function(){listSheet('rota')},text:'Share or print rota'}),
    S.tasks.length?null:h('button',{class:'btn ghost',type:'button',text:'Fill in an example house',onclick:function(e){e.target.disabled=true;loadExample()}})));
  var q=h('input',{id:'task-search',type:'search',class:'search',placeholder:'Search tasks','aria-label':'Search tasks'});
  q.addEventListener('input',function(){
    var v=q.value.trim().toLowerCase();
    root.querySelectorAll('.trow').forEach(function(b){b.hidden=!!v&&b.getAttribute('data-s').indexOf(v)<0});
    root.querySelectorAll('section.group').forEach(function(g){g.hidden=!g.querySelector('.trow:not([hidden])')});
  });
  if(S.tasks.length>6) ap(root,q);
  [['daily','Every day'],['weekly','Every week'],['monthly','Every month']].forEach(function(g){
    var ts=S.tasks.filter(function(t){return t.freq===g[0]}).sort(function(a,b){
      if(g[0]==='weekly') return weekdaysOf(a)[0]-weekdaysOf(b)[0]||a.title.localeCompare(b.title);
      if(g[0]==='monthly') return (a.monthDay||1)-(b.monthDay||1)||a.title.localeCompare(b.title);
      return a.title.localeCompare(b.title);
    });
    if(!ts.length) return;
    ap(root,h('section',{class:'group'},h('h3',{},g[1],h('span',{class:'n',text:String(ts.length)})),
      h('div',{class:'list'},ts.map(function(t){
        var r=room(t.roomId), p=person(t.assignee);
        return h('button',{class:'trow',type:'button','data-s':(t.title+' '+(r?r.name:'whole house')+' '+(p?p.name:'')+' '+(t.furniture||[]).join(' ')).toLowerCase(),onclick:function(){taskSheet(t)}},
          h('div',{class:'title',text:t.title}),
          p?h('span',{class:'who-btn',style:'pointer-events:none'},avatar(p),p.name):h('span',{class:'mins',text:'Anyone'}),
          h('div',{class:'meta'},roomLabel(r),(t.furniture&&t.furniture.length)?h('span',{class:'ftag',text:t.furniture.join(', ')}):null,h('span',{text:scheduleText(t)}),t.minutes?h('span',{text:t.minutes+' min'}):null));
      }))));
  });
  return root;
}
function weeklyMinutes(pid){
  return S.tasks.reduce(function(a,t){
    if(t.assignee!==pid||!t.minutes) return a;
    return a+t.minutes*(t.freq==='daily'?7:t.freq==='weekly'?weekdaysOf(t).length:7/30.4);
  },0);
}
function manPeople(){
  var root=h('div',{class:'stack'});
  ap(root,h('div',{class:'btnrow'},h('button',{class:'btn primary',type:'button',onclick:newPersonSheet,text:'Add person'})));
  S.people.slice().sort(function(a,b){return (a.ts||0)-(b.ts||0)}).forEach(function(p){
    var n=S.tasks.filter(function(t){return t.assignee===p.id}).length, m=weeklyMinutes(p.id);
    ap(root,h('button',{class:'prow',type:'button',onclick:function(){personSheet(p)},'aria-label':'Edit '+p.name},
      avatar(p,true),
      h('div',{},h('div',{class:'nm',text:p.name}),h('div',{class:'sm',text:n+(n===1?' task':' tasks')+(m?' · about '+(m>=60?(Math.round(m/6)/10)+' h':Math.round(m)+' min')+' a week':'')})),
      h('span',{class:'role-tag'+(p.role==='admin'?' admin':''),text:p.role==='admin'?'Admin':'Member'})));
  });
  ap(root,h('p',{class:'note',text:'To invite someone, use the Share button at the top and give them Contributor access. They open the same link and tap their own name.'}));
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

/* ---------- shopping list ---------- */
function shopSorted(){return S.shopping.slice().sort(function(a,b){return (a.ts||0)-(b.ts||0)})}
function onList(name){var n=(name||'').trim().toLowerCase();return S.shopping.some(function(i){return !i.done&&(i.name||'').trim().toLowerCase()===n})}
async function addItem(name,extra){
  name=(name||'').trim(); if(!name) return false;
  if(onList(name)){toast('Already on the list');return false}
  var ok=await save(function(){return db.collection('shopping').add(Object.assign({name:name,qty:'',roomId:'',by:me||'',ts:Date.now(),done:false},extra||{}))});
  if(ok) toast('Added: '+name);
  return ok;
}
function toggleBought(it){
  var done=!it.done;
  if(done){S.popItem=it.id;setTimeout(function(){if(S.popItem===it.id) S.popItem=null},1300)}
  return save(function(){return db.doc('shopping/'+it.id).update({done:done,doneBy:done?(me||''):'',doneAt:done?new Date().toISOString():''})});
}
function suggestions(){
  var out=[], seen={};
  var add=function(n,why){var k=n.toLowerCase(); if(seen[k]||onList(n)) return; seen[k]=1; out.push({name:n,why:why})};
  S.rooms.forEach(function(r){var fi=floorInfo(r.floor); if(fi&&FLOORBUY[fi.name]) FLOORBUY[fi.name].forEach(function(n){add(n,'For '+fi.name.toLowerCase()+' floors')})});
  S.tasks.forEach(function(t){(t.supplies||[]).forEach(function(n){add(n,'Needed for '+t.title)})});
  BASICS.forEach(function(n){add(n,'Basics')});
  return out;
}
function itemSheet(it){
  var name=h('input',{id:'i-name',type:'text',maxlength:80,value:it?it.name:'',placeholder:'e.g. Floor cleaner',required:true});
  var qty=h('input',{id:'i-qty',type:'text',maxlength:30,value:it?(it.qty||''):'',placeholder:'e.g. 2, or 1 litre'});
  var roomSel=h('select',{id:'i-room'},h('option',{value:'',text:'Anywhere'}),S.rooms.map(function(r){return h('option',{value:r.id,text:r.name})}));
  roomSel.value=it&&room(it.roomId)?it.roomId:'';
  var sug=null;
  if(!it){
    var list=suggestions().slice(0,18);
    sug=list.length?h('div',{class:'field'},h('span',{text:'Tap to add quickly'}),
      h('div',{class:'suggs'},list.map(function(x){
        var b=h('button',{type:'button',class:'chip-add',title:x.why,onclick:async function(){b.disabled=true;if(await addItem(x.name)) b.remove(); else b.disabled=false}},'+ '+x.name);
        return b;
      }))):null;
  }
  var form=h('form',{class:'stack',onsubmit:async function(e){
    e.preventDefault(); var n=name.value.trim(); if(!n) return;
    if(it){
      if(await save(function(){return db.doc('shopping/'+it.id).update({name:n,qty:qty.value.trim(),roomId:roomSel.value})})) closeSheet();
    }else if(await addItem(n,{qty:qty.value.trim(),roomId:roomSel.value})) closeSheet();
  }},
    field('Item',name),
    h('div',{class:'two-col'},field('How many',qty),field('For which room',roomSel)),
    sug,
    h('div',{class:'actions'},
      it?twoStepDelete('Remove',async function(){if(await save(function(){return db.doc('shopping/'+it.id).delete()})) closeSheet()}):null,
      h('button',{class:'btn ghost',type:'button',onclick:closeSheet,text:'Cancel'}),
      h('button',{class:'btn primary',type:'submit',text:it?'Save':'Add to list'})));
  openSheet(it?'Edit item':'Add to shopping list',form);
}
function shopRow(it){
  var r=room(it.roomId), by=person(it.by), done=!!it.done;
  var meta=h('div',{class:'meta'},
    it.qty?h('span',{class:'qty',text:it.qty}):null,
    r?roomLabel(r):null,
    it.forTask?h('span',{text:'for '+it.forTask}):null,
    done?h('span',{text:'Bought by '+((person(it.doneBy)||{name:'someone'}).name)}):(by?h('span',{text:'Added by '+by.name}):null));
  return h('div',{class:'row shoprow'+(done?' done':'')},
    h('button',{class:'check'+(S.popItem===it.id?' pop':''),type:'button','aria-pressed':done?'true':'false','aria-label':(done?'Put back on the list: ':'Mark bought: ')+it.name,onclick:function(){toggleBought(it)}},h('span',{html:CHECK})),
    h('button',{class:'rowbody',type:'button','aria-label':'Edit '+it.name,onclick:function(){itemSheet(it)}},h('div',{class:'title',text:it.name}),meta));
}
function viewShop(){
  var root=h('div',{class:'stack'}), all=shopSorted();
  var open=all.filter(function(i){return !i.done}), got=all.filter(function(i){return i.done});
  ap(root,h('div',{class:'pagehead'},h('h2',{text:'Shopping'}),
    h('div',{class:'btnrow',style:'align-items:center'},
      all.length?h('button',{class:'icon-btn solid',type:'button','aria-label':'Share or print list',onclick:function(){listSheet('shop')},html:'<svg viewBox="0 0 24 24"><path d="M12 15V4M8 8l4-4 4 4M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/></svg>'}):null,
      h('button',{class:'btn primary',type:'button',onclick:function(){itemSheet(null)},text:'Add item'}))));
  if(S.shopError) ap(root,h('div',{class:'banner',text:'The shopping list is not switched on yet. An admin needs to publish the updated Firestore rules (see the README).'}));
  if(!open.length) ap(root,h('div',{class:'clearcard'},h('div',{class:'art',html:ART}),h('h3',{text:all.length?'Everything is bought':'Nothing to buy'}),
    h('p',{text:all.length?'Lekker. The cupboard is stocked.':'Add what is running low. Tasks can list the supplies they need, and you can add them from the job details.'})));
  if(open.length) ap(root,h('section',{class:'group'},h('h3',{},'To buy',h('span',{class:'n',text:String(open.length)})),h('div',{class:'list'},open.map(shopRow))));
  if(got.length) ap(root,h('details',{class:'donebox'},h('summary',{text:'Bought ('+got.length+')'}),h('div',{class:'list'},got.map(shopRow)),
    h('div',{class:'btnrow',style:'margin-top:10px'},twoStepDelete('Clear bought items',async function(){
      await save(function(){return Promise.all(got.map(function(i){return db.doc('shopping/'+i.id).delete()}))});
    }))));
  return root;
}

/* ---------- lists: share, copy, print ---------- */
function minText(t){return t.minutes?' ('+t.minutes+' min)':''}
function todayListText(){
  var rows=scopedInstances().filter(function(i){return !isDone(i)&&i.due<=TODAY});
  var who=S.scope==='all'?'Everyone':((person(me)||{name:''}).name+'\u2019s jobs');
  var out=['Skoon Huis \u00b7 '+TODAY.toLocaleDateString(undefined,{weekday:'long',day:'numeric',month:'long'}),who,''];
  if(!rows.length){out.push('Nothing due. All done!');return out.join('\n')}
  var by={};
  rows.forEach(function(i){var k=room(i.task.roomId)?i.task.roomId:'';(by[k]=by[k]||[]).push(i)});
  Object.keys(by).sort(function(a,b){if(!a) return 1;if(!b) return -1;var x=room(a),y=room(b);return (x.ts||0)-(y.ts||0)}).forEach(function(k){
    out.push((k?room(k).name:'Whole house').toUpperCase());
    by[k].sort(function(a,b){return a.due-b.due}).forEach(function(i){
      var ap=person(assigneeOf(i));
      out.push('\u2610 '+i.task.title+((i.task.furniture&&i.task.furniture.length)?' ('+i.task.furniture.join(', ')+')':'')+minText(i.task)+(i.due<TODAY?' \u2013 overdue':'')+(ap?' \u2013 '+ap.name:''));
    });
    out.push('');
  });
  return out.join('\n').trim();
}
function rotaListText(){
  var out=['Skoon Huis \u00b7 Cleaning rota',''];
  [['daily','EVERY DAY'],['weekly','EVERY WEEK'],['monthly','EVERY MONTH']].forEach(function(g){
    var ts=S.tasks.filter(function(t){return t.freq===g[0]}).sort(function(a,b){
      if(g[0]==='weekly') return weekdaysOf(a)[0]-weekdaysOf(b)[0]||a.title.localeCompare(b.title);
      if(g[0]==='monthly') return (a.monthDay||1)-(b.monthDay||1)||a.title.localeCompare(b.title);
      return a.title.localeCompare(b.title);
    });
    if(!ts.length) return;
    out.push(g[1]);
    ts.forEach(function(t){
      var r=room(t.roomId), p=person(t.assignee);
      var when=g[0]==='weekly'?weekdaysOf(t).map(function(d){return WEEKDAYS[d-1].slice(0,3)}).join('/')+' \u00b7 ':g[0]==='monthly'?ord(t.monthDay||1)+' \u00b7 ':'';
      out.push('\u2022 '+when+t.title+' \u2013 '+(r?r.name:'Whole house')+((t.furniture&&t.furniture.length)?' ('+t.furniture.join(', ')+')':'')+minText(t)+(p?' \u2013 '+p.name:''));
    });
    out.push('');
  });
  if(S.rooms.length){
    out.push('ROOMS');
    S.rooms.slice().sort(function(a,b){return (a.ts||0)-(b.ts||0)}).forEach(function(r){
      out.push('\u2022 '+r.name+(r.floor?' \u2013 '+r.floor:'')+((r.furniture&&r.furniture.length)?' \u2013 '+r.furniture.join(', '):''));
    });
  }
  return out.join('\n').trim();
}
function shopListText(){
  var open=shopSorted().filter(function(i){return !i.done});
  var out=['Skoon Huis \u00b7 Shopping list',''];
  if(!open.length) return out.concat(['Nothing to buy.']).join('\n');
  open.forEach(function(i){var r=room(i.roomId);out.push('\u2610 '+i.name+(i.qty?' ('+i.qty+')':'')+(r?' \u2013 '+r.name:''))});
  return out.join('\n');
}
function listSheet(kind){
  var pre=h('pre',{class:'listpre'});
  function fill(){pre.textContent=kind==='today'?todayListText():kind==='shop'?shopListText():rotaListText()}
  var seg=h('div',{class:'seg listctrl'},[['today','Today'],['rota','Rota'],['shop','Shopping']].map(function(o){
    return h('label',{},h('input',{type:'radio',name:'l-kind',value:o[0],checked:o[0]===kind,onchange:function(){kind=o[0];fill()}}),h('span',{text:o[1]}));
  }));
  function copy(){
    var text=pre.textContent;
    if(navigator.clipboard&&navigator.clipboard.writeText){
      navigator.clipboard.writeText(text).then(function(){toast('Copied')},fallback);
    }else fallback();
    function fallback(){
      var r=document.createRange(); r.selectNodeContents(pre); var sel=getSelection(); sel.removeAllRanges(); sel.addRange(r);
      try{document.execCommand('copy')?toast('Copied'):toast('Text selected. Press copy.')}catch(e){toast('Text selected. Press copy.')}
    }
  }
  fill();
  openSheet('Share list',h('div',{class:'stack'},seg,pre,
    h('div',{class:'actions listctrl'},
      navigator.share?h('button',{class:'btn primary',type:'button',text:'Share',onclick:function(){navigator.share({title:'Skoon Huis',text:pre.textContent}).catch(function(){})}}):null,
      h('button',{class:navigator.share?'btn ghost':'btn primary',type:'button',text:'Copy',onclick:copy}),
      h('button',{class:'btn ghost',type:'button',text:'Print',onclick:function(){window.print()}}))));
}

/* ---------- clear (admin) ---------- */
async function deleteAll(names,onStep){
  var refs=[];
  for(var i=0;i<names.length;i++){
    var snap=await db.collection(names[i]).get();
    snap.docs.forEach(function(d){refs.push(names[i]+'/'+d.id)});
  }
  for(var j=0;j<refs.length;j+=25){
    await Promise.all(refs.slice(j,j+25).map(function(p){return db.doc(p).delete()}));
    if(onStep) onStep(Math.min(j+25,refs.length),refs.length);
  }
  return refs.length;
}
function confirmSheet(title,lines,word,names,doneMsg){
  if(!needAdmin()) return;
  var input=h('input',{id:'cf-word',type:'text',autocomplete:'off',autocapitalize:'characters',placeholder:'Type '+word});
  var go=h('button',{class:'btn danger',type:'button',disabled:true,text:title});
  input.addEventListener('input',function(){go.disabled=input.value.trim().toUpperCase()!==word});
  go.addEventListener('click',async function(){
    if(input.value.trim().toUpperCase()!==word) return;
    go.disabled=true; go.textContent='Working\u2026';
    var ok=await save(function(){return deleteAll(names,function(n,t){go.textContent='Deleting '+n+' of '+t+'\u2026'})});
    if(ok){closeSheet();toast(doneMsg)}else{go.textContent=title;go.disabled=false}
  });
  openSheet(title,h('div',{class:'stack'},lines.map(function(l){return h('p',{class:'note',text:l})}),
    field('To confirm, type '+word,input),
    h('div',{class:'actions'},h('button',{class:'btn ghost',type:'button',onclick:closeSheet,text:'Cancel'}),go)));
}
function manReset(){
  var panel=function(title,text,btn,fn){return h('div',{class:'panel',style:'max-width:none'},h('h2',{text:title}),h('p',{text:text}),h('button',{class:'btn danger',type:'button',onclick:fn,text:btn}))};
  return h('div',{class:'stack'},
    panel('Clear all ticks','Un-ticks every job and removes any hand-overs. Rooms, tasks and people stay. Good for starting a fresh week.','Clear all ticks',function(){
      confirmSheet('Clear all ticks',['Every ticked job and hand-over will be removed for everyone.','Rooms, tasks and people stay.'],'CLEAR',['marks'],'All ticks cleared.')}),
    panel('Delete rooms and tasks','Removes every room, every task and all ticks, so you can build the house again from scratch. People and the passcode stay.','Delete rooms and tasks',function(){
      confirmSheet('Delete rooms and tasks',['This deletes '+S.rooms.length+' room'+(S.rooms.length===1?'':'s')+' and '+S.tasks.length+' task'+(S.tasks.length===1?'':'s')+', plus all ticks, for everyone.','It cannot be undone.'],'DELETE',['marks','tasks','rooms'],'The house is cleared.')}));
}

/* ---------- first-time setup ---------- */
function householdEmail(){return window.SKOON_HOUSEHOLD_EMAIL||''}
function viewSignIn(){
  var pw=h('input',{id:'si-pw',type:'password',autocomplete:'current-password',placeholder:'Household password'});
  var err=h('div',{class:'err',role:'alert'}), btn=h('button',{class:'btn primary',type:'submit',text:'Open the house'});
  return h('form',{class:'panel',onsubmit:async function(e){
    e.preventDefault(); err.textContent='';
    if(!pw.value){err.textContent='Type the household password.';return}
    btn.disabled=true;
    try{await auth.signInWithEmailAndPassword(householdEmail(),pw.value)}
    catch(x){
      var c=x&&x.code||'';
      err.textContent=c==='auth/too-many-requests'?'Too many tries. Wait a few minutes, then try again.':c==='auth/network-request-failed'?'No connection. Check the internet and try again.':'That password is not right.';
      btn.disabled=false;
    }
  }},
    h('div',{class:'art',html:ART}),
    h('h2',{text:'Household password'}),
    h('p',{text:'Type it once on this phone. It stays signed in until someone signs it out.'}),
    field('Password',pw),err,btn);
}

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
    h('div',{class:'art',html:ART}),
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
      ['Wash the dishes','Kitchen','daily',0,0,15],['Wipe counters and hob','Kitchen','daily',0,0,5,[],['Granite counters','Gas hob']],['Sweep the kitchen floor','Kitchen','daily',0,0,5],
      ['Make the beds','Main bedroom','daily',0,0,5],['Wipe the basin and taps','Bathroom','daily',0,0,3],
      ['Mop kitchen and bathroom floors','Kitchen','weekly',6,0,25,['Floor cleaner','Mop heads']],['Vacuum the living room','Living room','weekly',6,0,20,[],['Wool rug']],
      ['Clean the toilet and shower','Bathroom','weekly',5,0,25,['Toilet cleaner','Shower spray']],['Change the bed linen','Main bedroom','weekly',7,0,15],
      ['Dust the furniture','Living room','weekly',3,0,15,[],['TV unit','Glass coffee table'],[3,6]],['Vacuum the carpet','Main bedroom','weekly',7,0,15],
      ['Clean the oven','Kitchen','monthly',0,1,30,['Oven cleaner','Rubber gloves']],['Wipe fridge shelves','Kitchen','monthly',0,28,20],
      ['Wash the windows','','monthly',0,15,45,['Glass cleaner','Squeegee']],['Wipe skirting boards','','monthly',0,10,30],['Clean under the couch','Living room','monthly',0,20,15,[],['Fabric couch']]
    ];
    for(var j=0;j<T.length;j++){
      var t=T[j];
      await db.collection('tasks').add({title:t[0],roomId:t[1]?R[t[1]]:'',freq:t[2],weekday:t[3]||6,weekdays:t[8]||[t[3]||6],furniture:t[7]||[],monthDay:t[4]||1,assignee:'',minutes:t[5],supplies:t[6]||[],created:iso(TODAY),ts:Date.now()+j});
    }
  });
  if(ok) toast('Example house added. Change anything to match yours.');
}

/* ---------- shell ---------- */
function renderTabs(show){
  var nav=$('.tabs'); nav.hidden=!show;
  var t=$('#tabs'); t.replaceChildren();
  var todayCount=0, shopCount=show?S.shopping.filter(function(i){return !i.done}).length:0;
  if(show&&S.tasks.length&&person(me)) todayCount=instances().filter(function(i){var a=assigneeOf(i);return !isDone(i)&&i.due<=TODAY&&(!a||a===me)}).length;
  [['today','Today',ICONS.today],['rooms','Rooms',ICONS.rooms],['shop','Shop',ICONS.shop],['manage','Manage',unlocked()?ICONS.unlock:ICONS.lock]].forEach(function(x){
    var b=h('button',{type:'button',onclick:function(){S.tab=x[0];S.animate=true;store('skoon.tab',x[0]);render();window.scrollTo(0,0)}},
      h('span',{class:'ti',html:x[2]},x[0]==='today'&&todayCount?h('em',{class:'badge',text:String(todayCount)}):null,x[0]==='shop'&&shopCount?h('em',{class:'badge soft',text:String(shopCount)}):null),x[1]);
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
  if(S.needSignIn){renderTabs(false);renderMe();set(viewSignIn());return}
  if(S.dbMissing){renderTabs(false);renderMe();set(h('div',{class:'empty'},h('h3',{text:'Cannot reach the database'}),h('p',{text:'Check the internet connection and the Firebase settings, then reload.'})));return}
  if(!['rooms','tasks','people','marks','config'].every(function(k){return S.ready[k]})){
    renderTabs(false);renderMe();set(S.slow?h('p',{class:'note',text:'The shared list cannot be reached yet. It will appear as soon as the connection is back.'}):h('div',{class:'stack','aria-label':'Loading'},h('div',{class:'skel hero-s'}),h('div',{class:'skel row-s'}),h('div',{class:'skel row-s'}),h('div',{class:'skel row-s'})));return;
  }
  if(!S.config){renderTabs(false);renderMe();set(S.readOnly?h('div',{class:'banner',text:'This household is not set up yet. Ask the owner to open the page first.'}):viewSetup());return}
  if(!person(me)){me=null;renderTabs(false);renderMe();set(viewWho());return}
  if(S.adminUntil&&Date.now()>=S.adminUntil) S.adminUntil=0;
  renderTabs(true);renderMe();
  var v=S.tab==='rooms'?viewRooms():S.tab==='manage'?viewManage():S.tab==='shop'?viewShop():viewToday();
  set(v);
  main.classList.toggle('enter',!!S.animate); S.animate=false;
}

async function start(){
  applyTheme(store('skoon.theme')||'auto'); S.animate=true; renderTheme();
  var tb=$('#theme-btn'); if(tb) tb.addEventListener('click',cycleTheme);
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
  if(!householdEmail()||!firebase.auth){S.needConfig=true;render();return}
  auth=firebase.auth(); var listening=false;
  auth.onAuthStateChanged(function(u){
    var signedIn=!!u&&u.email===householdEmail();
    if(u&&!signedIn){auth.signOut();return}
    S.needSignIn=!signedIn; render();
    if(signedIn&&!listening){listening=true;listen()}
  });
}

function listen(){
  var timer=setTimeout(function(){S.slow=true;render()},10000);
  function ok(key){S.ready[key]=true;clearTimeout(timer);S.slow=false}
  function fail(){S.slow=true;render()}
  ['rooms','tasks','people'].forEach(function(k){
    db.collection(k).onSnapshot(function(snap){S[k]=snap.docs.map(function(d){return Object.assign({id:d.id},d.data())});ok(k);render()},fail);
  });
  db.collection('marks').where('day','>=',iso(addDays(TODAY,-45))).onSnapshot(function(snap){
    S.marks=snap.docs.map(function(d){return Object.assign({id:d.id},d.data())});ok('marks');render();
  },fail);
  db.collection('shopping').onSnapshot(function(snap){
    S.shopping=snap.docs.map(function(d){return Object.assign({id:d.id},d.data())});S.shopError=false;render();
  },function(){S.shopError=true;render()});
  db.doc('config/admin').onSnapshot(function(snap){S.config=snap.exists?snap.data():null;ok('config');render()},fail);
  document.addEventListener('visibilitychange',function(){if(!document.hidden) render()});
  setInterval(function(){
    var expired=S.adminUntil&&Date.now()>=S.adminUntil;
    if((expired||+dayStart(new Date())!==+TODAY)&&!sheet) render();
  },30000);
}
start();
})();
