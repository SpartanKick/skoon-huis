/* Local test mode. Open the app with ?local on the end of the address.
   Replaces Firebase with a small database kept in this browser (localStorage), seeded with an example
   house and an admin called "Test Admin" (passcode 1234). Nothing is sent to Firebase.
   To start again, tap "Reset test data" in the orange bar. */
(function(){
'use strict';
var KEY='skoon.local.db', store={}, subs=[], n=1;
try{store=JSON.parse(localStorage.getItem(KEY)||'null')||{}}catch(e){store={}}
function persist(){try{localStorage.setItem(KEY,JSON.stringify(store))}catch(e){}}
function notify(){persist();subs.slice().forEach(function(s){s()})}
function clone(o){return JSON.parse(JSON.stringify(o))}
function colDocs(c){return Object.keys(store).filter(function(k){var p=k.split('/');return p[0]===c&&p.length===2}).map(function(k){return {id:k.split('/')[1],exists:true,data:function(){return clone(store[k])}}})}
function docRef(path){return {
  onSnapshot:function(ok){var f=function(){ok({exists:path in store,data:function(){return clone(store[path])}})};subs.push(f);setTimeout(f,0);return function(){}},
  set:async function(d){store[path]=clone(d);notify()},
  update:async function(d){store[path]=Object.assign(store[path]||{},clone(d));notify()},
  delete:async function(){delete store[path];notify()}}}
function query(c){return {
  onSnapshot:function(ok){var f=function(){ok({docs:colDocs(c)})};subs.push(f);setTimeout(f,0);return function(){}},
  where:function(){return query(c)},
  get:async function(){return {docs:colDocs(c)}},
  add:async function(d){var id='L'+Date.now().toString(36)+(n++);store[c+'/'+id]=clone(d);notify();return {id:id}}}}

function seed(){
  var now=Date.now(), day=new Date(), iso=day.getFullYear()+'-'+String(day.getMonth()+1).padStart(2,'0')+'-'+String(day.getDate()).padStart(2,'0');
  store={};
  store['config/admin']={salt:'local',hash:'__pending__',ts:now};
  store['people/pa']={name:'Test Admin',color:'#E4572E',role:'admin',ts:now};
  store['people/pb']={name:'Test Member',color:'#2E86AB',role:'member',ts:now+1};
  var rooms=[['Kitchen','Tile',['Granite counters','Stainless steel fridge','Wooden table','Gas hob']],['Living room','Wood / parquet',['Fabric couch','Glass coffee table','TV unit','Wool rug']],['Bathroom','Tile',['Vanity unit','Glass shower door']],['Main bedroom','Carpet',['Bed','Bedside tables','Built-in wardrobe']],['Entrance','Natural stone',['Shoe rack','Console table']]];
  rooms.forEach(function(r,i){store['rooms/r'+i]={name:r[0],floor:r[1],furniture:r[2],notes:'',ts:now+i}});
  var T=[['Wash the dishes',0,'daily',15],['Wipe counters and hob',0,'daily',5,['Granite counters','Gas hob']],['Make the beds',3,'daily',5],['Wipe the basin and taps',2,'daily',3],
    ['Vacuum the living room',1,'weekly',20,['Wool rug']],['Clean the toilet and shower',2,'weekly',25],['Dust the furniture',1,'weekly',15,['TV unit','Glass coffee table']],['Vacuum the carpet',3,'weekly',15],['Clean the oven',0,'monthly',30]];
  T.forEach(function(t,i){store['tasks/t'+i]={title:t[0],roomId:'r'+t[1],freq:t[2],weekday:6,weekdays:[6],furniture:t[4]||[],monthDay:1,assignee:'',minutes:t[3],supplies:[],created:iso,ts:now+i}});
  return crypto.subtle.digest('SHA-256',new TextEncoder().encode('local:1234')).then(function(b){
    store['config/admin'].hash=Array.from(new Uint8Array(b)).map(function(x){return x.toString(16).padStart(2,'0')}).join('');
    persist();
  });
}

window.firebase={initializeApp:function(){},firestore:function(){return {collection:query,doc:docRef,enablePersistence:function(){return Promise.resolve()}}}};
window.SKOON_FIREBASE={apiKey:'local-test'};
window.SKOON_LOCAL=true;
try{localStorage.setItem('skoon.me','pa')}catch(e){}

/* app.js reads from the database when it starts, so hold it back until the seed is ready */
var ready=(store['config/admin']&&store['config/admin'].hash!=='__pending__')?Promise.resolve():seed();
window.SKOON_LOCAL_READY=ready;

document.addEventListener('DOMContentLoaded',function(){
  var bar=document.createElement('div');
  bar.setAttribute('style','position:fixed;top:0;left:0;right:0;z-index:99;background:#F2A541;color:#14262B;font:600 12px system-ui;padding:3px 8px;text-align:center');
  bar.append('Local test mode: nothing is saved to Firebase. Admin passcode 1234. ');
  var a=document.createElement('a'); a.href='#'; a.textContent='Reset test data'; a.style.color='inherit';
  a.addEventListener('click',function(e){e.preventDefault();localStorage.removeItem(KEY);location.reload()});
  var b=document.createElement('a'); b.href=location.pathname; b.textContent=' · Exit'; b.style.color='inherit';
  bar.append(a,b); document.body.prepend(bar); document.body.style.paddingTop='22px';
});
})();
