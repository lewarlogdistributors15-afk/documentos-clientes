import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source = readFileSync(new URL('../account.js', import.meta.url), 'utf8');
const sessionKey = 'lewar-client-session-v1';
const saleCatalog = {schema:3, items:[], salePrices:[{sku:'FIXTURE-1',cents:45000}]};
const flush = () => new Promise(resolve => setImmediate(resolve));

function openPortal(href,options={}) {
 const nodes=new Map(),location=new URL(href),storage=new Map(options.session===false?[]:[[sessionKey,'fixture-session']]);
 const requests=new Map(),snapshots=[],redirects=[];
 function element(id){
  if(nodes.has(id))return nodes.get(id);
  const classes=new Set(id==='app'?['hidden']:[]);
  const node={style:{},hidden:false,value:'',events:{},addEventListener(name,fn){this.events[name]=fn;},focus(){},
    setAttribute(){},classList:{contains:c=>classes.has(c),add:c=>classes.add(c),remove:c=>classes.delete(c),
    toggle(c,on){const yes=on===undefined?!classes.has(c):on;yes?classes.add(c):classes.delete(c);}}};
  nodes.set(id,node);return node;
 }
 const document={cookie:'',hidden:false,addEventListener(){},getElementById:element,querySelector(){return null;},
   createElement(){return {style:{},setAttribute(){},innerHTML:''};},body:{appendChild(node){nodes.set(node.id,node);}}};
 const window={URL,location,addEventListener(){},
  enterAccountPortal(){element('app').classList.remove('hidden');element('loginScreen').classList.add('hidden');},
  setPortalStock(snapshot){snapshots.push(snapshot);}};
 location.replace=destination=>redirects.push(destination);
 runInNewContext(source,{window,document,navigator:{},
  localStorage:{getItem(){return null;},setItem(){},removeItem(){}},
  sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
  setInterval(){},setTimeout(){return 1;},clearTimeout(){},AbortSignal,
  fetch(url){const endpoint=url.split('/').at(-1).split('?')[0];return new Promise(resolve=>requests.set(endpoint,resolve));}});
 return {storage,snapshots,redirects,nodes,requests,window,
  respond(endpoint,body,status=200){assert.ok(requests.has(endpoint),'Requested '+endpoint);requests.get(endpoint)(Response.json(body,{status}));}};
}

test('Lewar HTTP pages redirect before requesting any portal data',()=>{
  for(const host of ['lewardistributors.com','www.lewardistributors.com']){
    const portal = openPortal('http://'+host+'/?source=old#catalogo');
    assert.deepEqual(portal.redirects,['https://www.lewardistributors.com/?source=old#catalogo']);
    assert.equal(portal.requests.size,0);
  }
});

for(const accountFirst of [true,false]){
  test('account 403 preserves the seller catalog session, account first: '+accountFirst,async()=>{
    const portal = openPortal('https://www.lewardistributors.com/');
    const rejectAccount = () => portal.respond('portal-account',{error:'Tu acceso no permite consultar estados de cuenta.'},403);
    const loadPrices = () => portal.respond('lewar-stock',saleCatalog);
    (accountFirst ? rejectAccount : loadPrices)();
    await flush();
    (accountFirst ? loadPrices : rejectAccount)();
    await flush();
    assert.deepEqual(portal.snapshots,[saleCatalog]);
    assert.equal(portal.storage.get(sessionKey),'fixture-session');
    assert.equal(portal.nodes.get('accountLogout').hidden,false);
    assert.match(portal.nodes.get('accountStatus').textContent,/no permite consultar/);
  });
}

test('account 401 clears an expired session and ignores in-flight prices',async()=>{
  const portal = openPortal('https://www.lewardistributors.com/');
  portal.respond('portal-account',{error:'Sesión vencida.'},401);
  await flush();
  portal.respond('lewar-stock',saleCatalog);
  await flush();
  assert.deepEqual(portal.snapshots,[null]);
  assert.equal(portal.storage.has(sessionKey),false);
});

const notice={enabled:true,starts_at:'2026-11-30T20:00:00Z',message:'Portal bajo mantenimiento. El acceso de clientes está temporalmente suspendido. Gracias por su paciencia.'};
test('active maintenance blocks an existing customer session and hides cached portal data',async()=>{
 const p=openPortal('https://www.lewardistributors.com/');
 p.respond('portal_maintenance',[notice]);await flush();
 p.respond('portal_access_bootstrap',{ok:false,code:'PORTAL_PAUSED',error:notice.message});await flush();
 assert.equal(p.storage.has(sessionKey),false);
 assert.equal(p.nodes.get('app').classList.contains('hidden'),true);
 assert.equal(p.nodes.get('portalMaintenanceScreen').style.display,'flex');
 assert.match(p.nodes.get('portalMaintenanceMessage').textContent,/acceso de clientes/);
 p.respond('lewar-stock',saleCatalog);await flush();
 assert.deepEqual(p.snapshots,[null]);
});
test('staff sessions stay available during maintenance',async()=>{
 const p=openPortal('https://www.lewardistributors.com/');
 p.respond('portal_maintenance',[notice]);await flush();
 p.respond('portal_access_bootstrap',{ok:true,actor:{type:'staff'}});await flush();
 assert.equal(p.storage.get(sessionKey),'fixture-session');
 assert.equal(p.nodes.has('portalMaintenanceScreen'),false);
 assert.equal(p.nodes.get('app').classList.contains('hidden'),false);
});
test('public maintenance screen reopens only after the configured flag is disabled',async()=>{
 const p=openPortal('https://www.lewardistributors.com/',{session:false});
 p.respond('portal_maintenance',[notice]);await flush();
 assert.equal(p.nodes.get('portalMaintenanceScreen').style.display,'flex');
 const pending=p.window.LewarMaintenance.refresh();p.respond('portal_maintenance',[{...notice,enabled:false}]);await pending;
 assert.equal(p.nodes.get('portalMaintenanceScreen').style.display,'none');
 assert.equal(p.nodes.get('loginScreen').classList.contains('hidden'),false);
});
test('maintenance never starts before the configured time',async()=>{
 const p=openPortal('https://www.lewardistributors.com/',{session:false});
 p.respond('portal_maintenance',[{...notice,starts_at:'2099-12-01T20:00:00Z'}]);await flush();
 assert.equal(p.nodes.has('portalMaintenanceScreen'),false);
});
