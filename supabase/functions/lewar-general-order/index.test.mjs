import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const source=(await readFile(new URL('./index.ts',import.meta.url),'utf8')).replace(/^\s*import [^\n]*\r?\n/,'');
const alice='11111111-1111-4111-8111-111111111111';
const bob='22222222-2222-4222-8222-222222222222';
const staffId='33333333-3333-4333-8333-333333333333';
const orderId='44444444-4444-4444-8444-444444444444';
const auth={sessionToken:'a'.repeat(64),deviceId:'test-device-12345678901234567890'};

function setup({username='ksola',role='admin',enabled=true,active=true,actor='staff',customerActive=true,ownerId=null,bootstrapOk=true,existing=null,order=null,syncFailure=null,syncRecovery=null,financeStatus='pending_invoice',financeInvoice=null,financeReadFail=false,requiresDetails=false,catalogPolicy='general',privateRows=[]}={}){
  let handler;
  let stored=structuredClone(order);
  const writes=[],calls=[],syncRequests=[];
  const customers=[{id:alice,name:'Cliente Uno',clientCode:'01'},{id:bob,name:'Cliente Dos',clientCode:'02'}];
  const fetch=async (url,options={})=>{
    const uri=new URL(url),path=uri.pathname.replace('/rest/v1/','');
    const body=options.body?JSON.parse(options.body):null;
    calls.push({path,method:options.method||'GET',body,params:uri.searchParams});
    let value;
    if(path==='rpc/portal_access_bootstrap')value=bootstrapOk?{ok:true,actor:{type:actor,id:actor==='client'?alice:staffId},customers}:{ok:false,error:'Session expired'};
    else if(path==='portal_staff_users')value=[{id:staffId,username,display_name:({ksola:'Karla Solá',ldonate:'Luis Donate',etorres:'Emmanuel Torres'})[username]||username,role,active,can_create_orders:enabled}];
    else if(path==='lewar_b2b_owner')value=ownerId?[{staff_id:ownerId}]:[];
    else if(path==='lewar_b2b_staff_access')value=[{portal_role:role==='admin'?'admin':'catalog'}];
    else if(path==='portal_client_customers'){
      const filter=uri.searchParams.get('id')||'';
      const ids=filter.startsWith('in.(')?filter.slice(4,-1).split(','):[filter.replace('eq.','')];
      value=ids.map(id=>({id,name:id===alice?'Cliente Uno':'Cliente Dos',client_code:id===alice?'01':'02',active:customerActive,requires_order_details:requiresDetails,catalog_policy:catalogPolicy}));
    }else if(path==='lewar_general_portal_orders'){
      if(options.method==='POST'){writes.push(body);value=[{...body,id:orderId,created_at:'2026-12-08T15:00:00Z'}];}
      else if(options.method==='PATCH'){
        if(!stored)return new Response(null,{status:204});
        if(!uri.searchParams.has('totals')){stored={...stored,...body};return new Response(null,{status:204});}
        assert.deepEqual(JSON.parse(uri.searchParams.get('totals').slice(3)),stored.totals);
        stored={...stored,...body};value=[stored];
      }
      else if(uri.searchParams.has('request_key'))value=existing?[existing]:[];
      else if(uri.searchParams.has('created_at'))value=[];
      else value=stored&&(!uri.searchParams.has('customer_id')||uri.searchParams.get('customer_id')==='eq.'+stored.customer_id)?[stored]:[];
    }else if(path==='lewar_b2b_customer_products'){
      assert.equal(uri.searchParams.get('customer_id'),'eq.'+alice);value=privateRows;
    }else if(path==='lewar_stock_snapshot')value=[{as_of:'2026-12-08',items:[{sku:'NTW4519JW',portal:true,onHand:50},{sku:'WEDTEST',portal:true,onHand:20},{sku:'PRIVATE-ONLY',portal:false,onHand:8}],portal_sale_items:[{sku:'NTW4519JW',cents:40000},{sku:'WEDTEST',cents:10000}]}];
    else if(['lewar_b2b_product_edits','lewar_b2b_promo_offers','lewar_b2b_customer_edits'].includes(path))value=[];
    else throw Error('Unexpected request: '+url);
    return Response.json(value);
  };
  const context=vm.createContext({URLSearchParams,Response,Request,AbortSignal,Intl,Date,Uint8Array,btoa,console,fetch,syncRequests,syncFailure,syncRecovery,financeStatus,financeInvoice,financeReadFail,
    Deno:{env:{get:key=>key==='SUPABASE_URL'?'https://test.invalid':'test-secret'},serve:fn=>{handler=fn;}}});
  vm.runInContext(source,context);
  vm.runInContext('createPdf=async()=>new Uint8Array([1,2]);orderPipelineStates=async ids=>{if(financeReadFail)throw Error("Finance unavailable");return new Map(ids.map(id=>[id,{status:financeStatus,invoice_number:financeInvoice,invoiced_at:financeInvoice?"2026-12-14T15:00:00Z":null}]))};syncAging=async(order,action,change)=>{syncRequests.push({order,action,change});if(action==="changeStatus"&&syncRecovery)return {ok:true,order:syncRecovery};if(syncFailure||action==="changeStatus"){const error=Error(syncFailure?.message||"Llama al 787-690-9715");error.status=syncFailure?.status||410;throw error;}return {ok:true,order:{lines:order.lines,totals:order.totals,note:order.note}}};sendEmail=async()=>"mock-email";sendClientConfirmation=async()=>({skipped:true});',context);
  const request=async fields=>{
    const response=await handler(new Request('https://test.invalid/functions/v1/lewar-general-order',{method:'POST',headers:{Origin:'https://www.lewardistributors.com','Content-Type':'application/json'},body:JSON.stringify({...auth,changeKey:'66666666-6666-4666-8666-666666666666',...fields})}));
    return {status:response.status,body:await response.json()};
  };
  return {request,writes,calls,syncRequests,get order(){return stored;}};
}

for(const [username,role] of [['ksola','admin'],['ldonate','seller']]){
  test(username+' can select real clients and create a correctly attributed order',async()=>{
    const app=setup({username,role});
    const context=await app.request({action:'orderContext'});
    assert.equal(context.status,200);assert.equal(context.body.canCreateForCustomers,true);
    assert.equal(context.body.customers.length,2);
    assert.deepEqual(Object.keys(context.body.customers[0]).sort(),['clientCode','id','name']);
    const result=await app.request({action:'create',customerId:bob,requestKey:'55555555-5555-4555-8555-555555555555',items:[{sku:'NTW4519JW',quantity:3}],customer_name:'Spoofed',created_by_staff:{name:'Spoofed'}});
    assert.equal(result.status,201);assert.equal(result.body.totalCents,133800);
    assert.equal(app.writes.length,1);assert.equal(app.writes[0].customer_id,bob);
    assert.equal(app.writes[0].customer_name,'Cliente Dos');
    assert.equal(app.writes[0].totals.created_by_staff.username,username);
    assert.equal(app.writes[0].totals.created_by_staff.id,staffId);
  });
}
test('the enabled, active portal owner can choose clients and create a correctly attributed order',async()=>{
  const app=setup({username:'etorres',role:'admin',enabled:true,ownerId:staffId});
  const context=await app.request({action:'orderContext',isPortalOwner:false});
  assert.equal(context.status,200);
  assert.equal(context.body.canCreateForCustomers,true);
  assert.equal(context.body.canCancelOwnOrders,false);
  assert.equal(context.body.staff.name,'Emmanuel Torres');
  assert.equal(context.body.customers.length,2);
  const result=await app.request({action:'create',customerId:bob,requestKey:'55555555-5555-4555-8555-555555555555',
    items:[{sku:'NTW4519JW',quantity:3}],customer_name:'Spoofed',created_by_staff:{id:bob,name:'Spoofed'}});
  assert.equal(result.status,201);
  assert.equal(result.body.totalCents,133800);
  assert.equal(app.writes.length,1);
  assert.equal(app.writes[0].customer_id,bob);
  assert.equal(app.writes[0].customer_name,'Cliente Dos');
  assert.equal(app.writes[0].totals.created_by_staff.id,staffId);
  assert.equal(app.writes[0].totals.created_by_staff.username,'etorres');
  assert.equal(app.writes[0].totals.created_by_staff.name,'Emmanuel Torres');
  const checks=app.calls.filter(call=>call.path==='lewar_b2b_owner');
  assert.equal(checks.length,2);
  for(const check of checks)assert.equal(check.params.get('staff_id'),'eq.'+staffId);
});
for(const options of [{enabled:false,ownerId:staffId},{active:false,ownerId:staffId},
  {ownerId:null},{ownerId:bob},{role:'owner',ownerId:null}]){
  test('master-account ordering requires active, enabled, matching server ownership: '+JSON.stringify(options),async()=>{
    const app=setup({username:'etorres',role:'admin',...options});
    const context=await app.request({action:'orderContext',isPortalOwner:true,canCreateForCustomers:true,role:'owner'});
    assert.equal(context.body.canCreateForCustomers,false);
    assert.deepEqual(context.body.customers,[]);
    assert.equal((await app.request({action:'create',customerId:alice,isPortalOwner:true})).status,401);
    assert.equal(app.writes.length,0);
  });
}
test('an expired owner session cannot use a stored owner identity or create orders',async()=>{
  const app=setup({username:'etorres',role:'admin',ownerId:staffId,bootstrapOk:false});
  assert.equal((await app.request({action:'orderContext'})).status,401);
  assert.equal((await app.request({action:'create',customerId:alice})).status,401);
  assert.equal(app.calls.some(call=>call.path==='portal_staff_users'||call.path==='lewar_b2b_owner'),false);
  assert.equal(app.writes.length,0);
});
test('the owner still must select a client currently authorized by the session',async()=>{
  const app=setup({username:'etorres',role:'admin',ownerId:staffId});
  for(const customerId of [undefined,'not-a-uuid',staffId]){
    assert.equal((await app.request({action:'create',customerId})).status,401);
  }
  const inactive=setup({username:'etorres',role:'admin',ownerId:staffId,customerActive:false});
  assert.equal((await inactive.request({action:'create',customerId:alice})).status,401);
  assert.equal(app.writes.length,0);
  assert.equal(inactive.writes.length,0);
});

for(const options of [{enabled:false},{active:false},{username:'vcruz',role:'billing'},{username:'ldonate',role:'admin'},{username:'rolivencia',role:'admin'}]){
  test('staff access is denied for '+JSON.stringify(options),async()=>{
    const app=setup(options);
    assert.equal((await app.request({action:'orderContext'})).body.canCreateForCustomers,false);
    assert.equal((await app.request({action:'create',customerId:alice})).status,401);
    assert.equal(app.writes.length,0);
  });
}
test('staff must select a currently authorized, active client',async()=>{
  const app=setup();
  for(const customerId of [undefined,'not-a-uuid',staffId]){
    assert.equal((await app.request({action:'create',customerId})).status,401);
  }
  assert.equal((await setup({customerActive:false}).request({action:'create',customerId:alice})).status,401);
});
test('client sessions cannot impersonate another customer',async()=>{
  const app=setup({actor:'client'});
  const result=await app.request({action:'create',customerId:bob,requestKey:'55555555-5555-4555-8555-555555555555',items:[{sku:'NTW4519JW',quantity:1}]});
  assert.equal(result.status,201);assert.equal(app.writes[0].customer_id,alice);
  assert.equal(app.writes[0].totals.created_by_staff,undefined);
});
test('idempotency cannot reuse another customer order',async()=>{
  const app=setup({existing:{id:orderId,customer_id:alice}});
  assert.equal((await app.request({action:'create',customerId:bob,requestKey:'55555555-5555-4555-8555-555555555555'})).status,403);
  assert.equal(app.writes.length,0);
});
test('order history is scoped to the selected client',async()=>{
  const app=setup({username:'ldonate',role:'seller'});
  assert.equal((await app.request({action:'list',customerId:bob})).status,200);
  const call=app.calls.find(c=>c.path==='lewar_general_portal_orders');
  assert.equal(call.params.get('customer_id'),'eq.'+bob);
});
test('missing or malformed sessions never reach the database',async()=>{
  const app=setup();
  assert.equal((await app.request({action:'orderContext',sessionToken:''})).status,401);
  assert.equal(app.calls.length,0);
});

const ownedOrder=()=>({id:orderId,customer_id:alice,customer_name:'Cliente Uno',request_key:'55555555-5555-4555-8555-555555555555',created_at:new Date(Date.now()-60000).toISOString(),
 lines:[{sku:'NTW4519JW',quantity:1,unit_cents:40000,total_cents:40000}],note:'Nota original',
 totals:{subtotal_cents:40000,discount_cents:0,ivu_cents:4600,total_cents:44600,created_by_staff:{id:staffId,username:'ksola',name:'Karla Solá'}}});
test('Karla can cancel her own order and the cancellation is idempotent',async()=>{
 const app=setup({order:ownedOrder()});
 const result=await app.request({action:'cancel',customerId:alice,orderId,cancelled_by_staff:{id:bob}});
 assert.equal(result.status,200);assert.equal(result.body.cancelled,true);
 assert.equal(app.order.totals.order_status,'cancelled');
 assert.equal(app.order.totals.cancelled_by_staff.id,staffId);
 assert.equal(app.order.totals.total_cents,44600);
 assert.equal(app.syncRequests[0].action,'cancel');
 assert.equal((await app.request({action:'cancel',customerId:alice,orderId})).body.alreadyCancelled,true);
 assert.equal(app.syncRequests.length,1);
});
test('Karla cannot cancel orders prepared by another account or customer',async()=>{
 const order=ownedOrder();order.totals.created_by_staff.id=bob;
 const app=setup({order});
 assert.equal((await app.request({action:'cancel',customerId:alice,orderId})).status,403);
 assert.equal((await app.request({action:'cancel',customerId:bob,orderId})).status,404);
 assert.equal(app.syncRequests.length,0);
 assert.equal(app.calls.filter(c=>c.method==='PATCH').length,0);
});
for(const options of [{actor:'client'},{username:'ldonate',role:'seller'},{enabled:false},{active:false}]){
 test('cancellation is denied for '+JSON.stringify(options),async()=>{
  const app=setup({...options,order:ownedOrder()});
  assert.ok([401,403].includes((await app.request({action:'cancel',customerId:alice,orderId})).status));
  assert.equal(app.syncRequests.length,0);
 });
}
test('invoiced orders and failed finance sync do not change the source order',async()=>{
 for(const status of [409,503]){
  const app=setup({order:ownedOrder(),syncFailure:{status,message:'Order cannot be cancelled'}});
  assert.equal((await app.request({action:'cancel',customerId:alice,orderId})).status,status);
  assert.equal(app.order.totals.order_status,undefined);
  assert.equal(app.calls.filter(c=>c.method==='PATCH').length,0);
 }
});
test('history exposes cancellation only for the authenticated author and preserves cancelled state',async()=>{
 const app=setup({order:ownedOrder()});
 assert.equal((await app.request({action:'list',customerId:alice})).body.orders[0].canCancel,true);
 const client=setup({actor:'client',order:ownedOrder()});
 assert.equal((await client.request({action:'list'})).body.orders[0].canCancel,false);
 await app.request({action:'cancel',customerId:alice,orderId});
 const history=await app.request({action:'list',customerId:alice});
 assert.equal(history.body.orders[0].canCancel,false);
 assert.equal(history.body.orders[0].status,'cancelled');
});

test('customers and Karla can edit models, quantities and notes within the original 15-minute window',async()=>{
 for(const actor of ['client','staff']){
  const original=ownedOrder(),app=setup({actor,order:original});
  const result=await app.request({action:'edit',orderId,customerId:alice,expectedRevision:0,items:[{sku:'NTW4519JW',quantity:3}],note:'Entregar el viernes',totalCents:1});
  assert.equal(result.status,200);assert.equal(result.body.saved,true);
  assert.equal(app.order.created_at,original.created_at);
  assert.equal(app.order.lines[0].quantity,3);assert.equal(app.order.totals.total_cents,133800);
  assert.equal(app.order.note,'Entregar el viernes');assert.equal(app.order.totals.order_revision,1);
  assert.equal(app.order.totals.created_by_staff.username,'ksola');
  assert.equal(app.order.totals.last_edited_by.type,actor);
  assert.equal(app.syncRequests[0].action,'update');
 }
});
test('expired changes are blocked by the server even when the browser submits a fresh date',async()=>{
 const order=ownedOrder();order.created_at=new Date(Date.now()-15*60*1000).toISOString();
 const app=setup({order,actor:'client'});
 const detail=await app.request({action:'detail',orderId});
 assert.equal(detail.body.order.canEdit,false);
 const result=await app.request({action:'edit',orderId,expectedRevision:0,createdAt:new Date().toISOString(),items:[{sku:'NTW4519JW',quantity:2}]});
 assert.equal(result.status,410);assert.match(result.body.error,/787-690-9715/);
 assert.equal(app.order.totals.order_revision,undefined);assert.equal(app.calls.filter(call=>call.method==='PATCH').length,0);
});
test('Karla cancellation also stops at the 15-minute deadline',async()=>{
 const order=ownedOrder();order.created_at=new Date(Date.now()-16*60*1000).toISOString();
 const app=setup({order});
 assert.equal((await app.request({action:'list',customerId:alice})).body.orders[0].canCancel,false);
 assert.equal((await app.request({action:'cancel',orderId,customerId:alice})).status,410);
 assert.equal(app.calls.filter(call=>call.method==='PATCH').length,0);
});
test('edits are idempotent and a stale browser cannot overwrite a newer revision',async()=>{
 const app=setup({order:ownedOrder(),actor:'client'});
 const request={action:'edit',orderId,expectedRevision:0,items:[{sku:'NTW4519JW',quantity:2}]};
 assert.equal((await app.request(request)).status,200);
 assert.equal((await app.request(request)).body.alreadyUpdated,true);
 assert.equal(app.syncRequests.length,1);
 assert.equal((await app.request({...request,changeKey:'77777777-7777-4777-8777-777777777777'})).status,409);
 assert.equal(app.order.lines[0].quantity,2);
});
test('sellers, other customers and other creators cannot edit unauthorized orders',async()=>{
 const request={action:'edit',orderId,customerId:alice,expectedRevision:0,items:[{sku:'NTW4519JW',quantity:2}]};
 const seller=setup({username:'ldonate',role:'seller',order:ownedOrder()});
 assert.equal((await seller.request(request)).status,403);
 const foreign=ownedOrder();foreign.customer_id=bob;
 assert.equal((await setup({actor:'client',order:foreign}).request(request)).status,404);
 const other=ownedOrder();other.totals.created_by_staff.id=bob;
 assert.equal((await setup({order:other}).request(request)).status,403);
});
test('invalid stock and cancelled orders cannot be edited',async()=>{
 const app=setup({actor:'client',order:ownedOrder()});
 assert.equal((await app.request({action:'edit',orderId,expectedRevision:0,items:[{sku:'NTW4519JW',quantity:99}]})).status,422);
 assert.equal(app.syncRequests.length,0);
 const cancelled=ownedOrder();cancelled.totals.order_status='cancelled';
 assert.equal((await setup({actor:'client',order:cancelled}).request({action:'edit',orderId,expectedRevision:0})).status,409);
});
test('a previously accepted change can finish syncing after the deadline without opening a new window',async()=>{
 const order=ownedOrder();order.created_at=new Date(Date.now()-16*60*1000).toISOString();
 const accepted={lines:[{sku:'NTW4519JW',quantity:2,unit_cents:40000,total_cents:80000}],note:'Aceptada antes del plazo',
  totals:{...order.totals,total_cents:89200,order_revision:1,last_change_key:'66666666-6666-4666-8666-666666666666'}};
 const app=setup({order,actor:'client',syncRecovery:accepted});
 const result=await app.request({action:'edit',orderId,expectedRevision:0});
 assert.equal(result.status,200);assert.equal(app.order.lines[0].quantity,2);assert.equal(app.order.created_at,order.created_at);
 assert.equal(result.body.order.canEdit,false);
});

test('the master list allows managers to edit pending orders regardless of age or original author',async()=>{
 const own=setup({order:ownedOrder()});
 const result=await own.request({action:'staffList'});
 assert.equal(result.status,200);assert.equal(result.body.orders[0].customerId,alice);
 assert.equal(result.body.orders[0].canEdit,true);assert.equal(result.body.orders[0].editDeadline,null);
 const other=ownedOrder();other.totals.created_by_staff.id=bob;
 assert.equal((await setup({order:other}).request({action:'staffList'})).body.orders[0].canEdit,true);
 const expired=ownedOrder();expired.created_at=new Date(Date.now()-16*60000).toISOString();
 assert.equal((await setup({order:expired}).request({action:'staffList'})).body.orders[0].canEdit,true);
 assert.equal((await setup({username:'vcruz',role:'billing',order:ownedOrder()}).request({action:'staffList'})).body.orders[0].canEdit,false);
});

for(const [username,ownerId] of [['ksola',null],['etorres',staffId]]){
 test(username+' can edit an old pending order through the verified master action',async()=>{
  const order=ownedOrder();order.created_at='2026-11-13T15:00:00Z';order.totals.created_by_staff.id=bob;
  const app=setup({username,ownerId,order});
  const detail=await app.request({action:'staffDetail',orderId,customerId:alice});
  assert.equal(detail.status,200);assert.equal(detail.body.order.canEdit,true);assert.equal(detail.body.order.managementOverride,true);
  const result=await app.request({action:'staffEdit',orderId,customerId:alice,expectedRevision:0,items:[{sku:'NTW4519JW',quantity:2}]});
  assert.equal(result.status,200);assert.equal(app.order.lines[0].quantity,2);assert.equal(app.order.created_at,order.created_at);
  assert.equal(app.order.totals.last_edited_by.username,username);assert.equal(app.order.totals.last_edited_by.scope,'administration');
  assert.equal(app.syncRequests[0].change.managementActor.username,username);
 });
}
test('master editing remains unavailable to clients, sellers, billing and a forged owner',async()=>{
 for(const options of [{actor:'client'},{username:'ldonate',role:'seller'},{username:'vcruz',role:'billing'},{username:'etorres',ownerId:null},{active:false}]){
  const app=setup({...options,order:ownedOrder()});
  assert.equal((await app.request({action:'staffEdit',orderId,customerId:alice,expectedRevision:0,isOwner:true,managementOverride:true})).status,403);
  assert.equal(app.calls.filter(call=>call.method==='PATCH').length,0);
 }
});
test('invoice state is checked for master display and still blocks a manager update',async()=>{
 const app=setup({order:ownedOrder(),financeStatus:'invoiced',financeInvoice:'AR-123',syncFailure:{status:409,message:'Already invoiced'}});
 const list=await app.request({action:'staffList'});assert.equal(list.body.orders[0].canEdit,false);assert.equal(list.body.orders[0].status,'invoiced');
 const detail=await app.request({action:'staffDetail',orderId,customerId:alice});assert.equal(detail.body.order.canEdit,false);
 assert.equal((await app.request({action:'staffEdit',orderId,customerId:alice,expectedRevision:0,items:[{sku:'NTW4519JW',quantity:2}]})).status,409);
 assert.equal(app.calls.filter(call=>call.method==='PATCH').length,0);
 const unavailable=setup({order:ownedOrder(),financeReadFail:true});assert.equal((await unavailable.request({action:'staffList'})).status,503);
});
test('a forged management flag does not change the client 15-minute rule',async()=>{
 const order=ownedOrder();order.created_at='2026-11-13T15:00:00Z';
 const app=setup({actor:'client',order});
 assert.equal((await app.request({action:'edit',orderId,expectedRevision:0,managementOverride:true,managementActor:{username:'etorres'}})).status,410);
 assert.equal(app.calls.filter(call=>call.method==='PATCH').length,0);
});

for(const [username,ownerId] of [['ksola',null],['etorres',staffId]]){
 test(username+' can set unit prices and the IVU percentage in a master revision',async()=>{
  const order=ownedOrder();order.created_at='2026-11-13T15:00:00Z';
  const app=setup({username,ownerId,order});
  const result=await app.request({action:'staffEdit',orderId,customerId:alice,expectedRevision:0,
   items:[{sku:'NTW4519JW',quantity:2,unitPriceCents:22500}],ivuRate:10.5});
  assert.equal(result.status,200);assert.equal(app.order.lines[0].manual_price,true);
  assert.equal(app.order.lines[0].unit_cents,22500);assert.equal(app.order.totals.subtotal_cents,45000);
  assert.equal(app.order.totals.ivu_cents,4725);assert.equal(app.order.totals.total_cents,49725);
  assert.equal(result.body.order.ivuRate,10.5);assert.equal(result.body.order.taxCents,4725);
  assert.equal(app.syncRequests[0].order.lines[0].unit_cents,22500);
  assert.equal(app.syncRequests[0].order.totals.ivu_percent,10.5);
 });
}

test('manual prices apply to added models and removing an original model removes it from the totals',async()=>{
 const app=setup({order:ownedOrder()});
 const result=await app.request({action:'staffEdit',orderId,customerId:alice,expectedRevision:0,
  items:[{sku:'WEDTEST',quantity:3,unitPriceCents:1025}],ivuRate:10.5});
 assert.equal(result.status,200);assert.equal(app.order.lines.length,1);
 assert.equal(app.order.lines[0].sku,'WEDTEST');assert.equal(app.order.totals.subtotal_cents,3075);
 assert.equal(app.order.totals.ivu_cents,323);assert.equal(app.order.totals.total_cents,3398);
});

test('invalid manual prices and IVU rates fail before any order or finance writes',async()=>{
 for(const price of [0,-1,1.5,'22500',null,100000001]){
  const app=setup({order:ownedOrder()});
  assert.equal((await app.request({action:'staffEdit',orderId,customerId:alice,expectedRevision:0,
   items:[{sku:'NTW4519JW',quantity:2,unitPriceCents:price}],ivuRate:10.5})).status,422);
  assert.equal(app.syncRequests.length,0);assert.equal(app.calls.filter(call=>call.method==='PATCH').length,0);
 }
 for(const rate of [-1,100.001,10.5555,'10.5',null]){
  const app=setup({order:ownedOrder()});
  assert.equal((await app.request({action:'staffEdit',orderId,customerId:alice,expectedRevision:0,
   items:[{sku:'NTW4519JW',quantity:1,unitPriceCents:22500}],ivuRate:rate})).status,422);
  assert.equal(app.syncRequests.length,0);assert.equal(app.calls.filter(call=>call.method==='PATCH').length,0);
 }
});

test('zero IVU and three decimal rate precision use integer cent rounding',async()=>{
 for(const [rate,expectedTax] of [[0,0],[10.555,2375],[100,22500]]){
  const app=setup({order:ownedOrder()});
  assert.equal((await app.request({action:'staffEdit',orderId,customerId:alice,expectedRevision:0,
   items:[{sku:'NTW4519JW',quantity:1,unitPriceCents:22500}],ivuRate:rate})).status,200);
  assert.equal(app.order.totals.ivu_cents,expectedTax);assert.equal(app.order.totals.ivu_percent,rate);
 }
});

test('client supplied prices, manual flags and IVU cannot override server pricing',async()=>{
 for(const action of ['create','edit']){
  const app=setup({actor:'client',order:ownedOrder()});
  const result=await app.request({action,orderId,requestKey:'55555555-5555-4555-8555-555555555555',expectedRevision:0,
   items:[{sku:'NTW4519JW',quantity:2,unitPriceCents:1,manual_price:true}],ivuRate:0,managementOverride:true});
  assert.ok([200,201].includes(result.status));
  const saved=action==='create'?app.writes[0]:app.order;
  assert.equal(saved.lines[0].unit_cents,40000);assert.equal(saved.lines[0].manual_price,undefined);
  assert.equal(saved.totals.ivu_percent,11.5);assert.equal(saved.totals.total_cents,89200);
 }
});

test('client quantity edits preserve the approved manual quote while new models use catalog prices',async()=>{
 const order=ownedOrder();order.lines[0]={...order.lines[0],unit_cents:22500,total_cents:22500,manual_price:true};
 Object.assign(order.totals,{subtotal_cents:22500,ivu_percent:10.5,ivu_cents:2363,total_cents:24863});
 const app=setup({actor:'client',order});
 const result=await app.request({action:'edit',orderId,expectedRevision:0,ivuRate:0,
  items:[{sku:'NTW4519JW',quantity:2,unitPriceCents:1},{sku:'WEDTEST',quantity:1,unitPriceCents:1,manual_price:true}]});
 assert.equal(result.status,200);assert.equal(app.order.lines[0].unit_cents,22500);
 assert.equal(app.order.lines[0].manual_price,true);assert.equal(app.order.lines[1].unit_cents,10000);
 assert.equal(app.order.lines[1].manual_price,undefined);assert.equal(app.order.totals.ivu_percent,10.5);
 assert.equal(app.order.totals.total_cents,60775);
});

test('PDF lines, tax details and summary display the approved prices and selected tax',async()=>{
 const texts=[];
 const doc={embedFont:async()=>({widthOfTextAtSize:text=>text.length*.5}),
  addPage:()=>({drawText:text=>texts.push(text),drawLine(){},drawRectangle(){}}),setTitle(){},setAuthor(){},save:async()=>[1,2]};
 const context=vm.createContext({URLSearchParams,AbortSignal,Intl,Date,Uint8Array,
  fetch:async()=>({ok:false}),PDFDocument:{create:async()=>doc},StandardFonts:{Helvetica:'normal',HelveticaBold:'bold'},rgb:()=>({}),degrees:value=>value,
  Deno:{env:{get:()=>''},serve(){}}});
 vm.runInContext(source,context);
 const order=ownedOrder();order.lines[0]={...order.lines[0],quantity:2,unit_cents:22500,total_cents:45000};
 Object.assign(order.totals,{delivery_town:'Mayaguez',ordered_by:'Maria Perez'});
 Object.assign(order.totals,{subtotal_cents:45000,ivu_percent:10.5,ivu_cents:4725,total_cents:49725});
 context.testOrder=order;await vm.runInContext('createPdf(testOrder)',context);
 for(const value of ['225.00','450.00','47.25','497.25','10.500','IVU 10.5%','Mayaguez','Maria Perez'])assert.ok(texts.some(text=>text.includes(value)),value+' appears in PDF');
 assert.equal(texts.includes('11.500'),false);
});

for(const [username,ownerId] of [['ksola',null],['etorres',staffId]]){
 test(username+' can cancel old pending orders from master with canonical identity and an audit trail',async()=>{
  const order=ownedOrder();order.created_at='2026-11-13T15:00:00Z';order.totals.created_by_staff.id=bob;
  const app=setup({username,ownerId,order});
  assert.equal((await app.request({action:'staffList'})).body.orders[0].canCancel,true);
  assert.equal((await app.request({action:'staffDetail',orderId,customerId:alice})).body.order.canCancel,true);
  const request={action:'staffCancel',orderId,customerId:alice,expectedRevision:0,cancelled_by_staff:{id:bob,username:'forged'}};
  const result=await app.request(request);assert.equal(result.status,200);assert.equal(result.body.cancelled,true);
  assert.equal(app.order.totals.order_status,'cancelled');assert.equal(app.order.totals.cancelled_by_staff.id,staffId);
  assert.equal(app.order.totals.cancelled_by_staff.username,username);assert.equal(app.order.totals.cancelled_by_staff.scope,'administration');
  assert.equal(app.order.created_at,order.created_at);assert.equal(app.order.totals.total_cents,order.totals.total_cents);
  assert.equal(app.order.totals.order_revision,1);assert.equal(app.order.totals.created_by_staff.id,bob);
  assert.equal(app.syncRequests[0].change.managementActor.scope,'master_order_cancel');
  assert.equal(app.syncRequests[0].action,'cancel');
  assert.equal((await app.request(request)).body.alreadyCancelled,true);assert.equal(app.syncRequests.length,1);
  const list=await app.request({action:'staffList'});assert.equal(list.body.orders[0].canCancel,false);assert.equal(list.body.orders[0].canEdit,false);
 });
}

test('master cancellation blocks unauthorized identities, customers, stale revisions and invoiced orders',async()=>{
 const request={action:'staffCancel',orderId,customerId:alice,expectedRevision:0,managementOverride:true};
 for(const options of [{actor:'client'},{username:'ldonate',role:'seller'},{username:'vcruz',role:'billing'},{username:'etorres',ownerId:null},{active:false}]){
  const app=setup({...options,order:ownedOrder()});assert.equal((await app.request(request)).status,403);
  assert.equal(app.syncRequests.length,0);assert.equal(app.calls.filter(call=>call.method==='PATCH').length,0);
 }
 const foreign=setup({order:ownedOrder()});assert.equal((await foreign.request({...request,customerId:bob})).status,404);
 const newer=ownedOrder();newer.totals.order_revision=1;const stale=setup({order:newer});
 assert.equal((await stale.request(request)).status,409);assert.equal(stale.syncRequests.length,0);
 const invoiced=setup({order:ownedOrder(),financeStatus:'invoiced',financeInvoice:'AR-123',syncFailure:{status:409,message:'Already invoiced'}});
 assert.equal((await invoiced.request({action:'staffList'})).body.orders[0].canCancel,false);
 assert.equal((await invoiced.request({action:'staffDetail',orderId,customerId:alice})).body.order.canCancel,false);
 assert.equal((await invoiced.request(request)).status,409);assert.equal(invoiced.calls.filter(call=>call.method==='PATCH').length,0);
});

for(const actor of ['client','staff']){
 test(actor+' company orders require a town and requester and retain them through finance and edits',async()=>{
  const create={action:'create',customerId:alice,requestKey:'55555555-5555-4555-8555-555555555555',items:[{sku:'NTW4519JW',quantity:1}]};
  for(const fields of [{},{deliveryTown:'Mayagüez'},{orderedBy:'María Pérez'},{deliveryTown:' ',orderedBy:'María Pérez'}]){
   const app=setup({actor,requiresDetails:true});const result=await app.request({...create,...fields});
   assert.equal(result.status,422);assert.equal(app.writes.length,0);
  }
  const app=setup({actor,requiresDetails:true});
  const result=await app.request({...create,deliveryTown:' Mayagüez ',orderedBy:' María  Pérez '});
  assert.equal(result.status,201);assert.equal(app.writes[0].totals.delivery_town,'Mayagüez');
  assert.equal(app.writes[0].totals.ordered_by,'María Pérez');assert.equal(app.syncRequests[0].order.totals.ordered_by,'María Pérez');
  const order={...ownedOrder(),totals:{...ownedOrder().totals,delivery_town:'Mayagüez',ordered_by:'María Pérez'}};
  const edit=setup({actor,requiresDetails:true,order});
  assert.equal((await edit.request({action:'edit',orderId,customerId:alice,expectedRevision:0,items:create.items})).status,200);
  assert.equal(edit.order.totals.delivery_town,'Mayagüez');assert.equal(edit.order.totals.ordered_by,'María Pérez');
 });
}

test('the private pending catalog blocks regular and master submissions even with browser override flags',async()=>{
 for(const [actor,action] of [['client','create'],['staff','create'],['staff','staffEdit']]){
  const app=setup({actor,requiresDetails:true,catalogPolicy:'pending_private',order:ownedOrder()});
  const result=await app.request({action,orderId,customerId:alice,expectedRevision:0,requestKey:'55555555-5555-4555-8555-555555555555',
   deliveryTown:'Mayagüez',orderedBy:'María Pérez',catalogPending:false,items:[{sku:'NTW4519JW',quantity:1,unitPriceCents:1}]});
  assert.equal(result.status,423);assert.match(result.body.error,/lista oficial/);assert.equal(app.writes.length,0);
  assert.equal(app.calls.filter(call=>call.method==='PATCH').length,0);
 }
 const app=setup({actor:'client',requiresDetails:true,catalogPolicy:'pending_private'});
 const context=await app.request({action:'orderContext',customerId:bob});
 assert.equal(context.body.customer.id,alice);assert.equal(context.body.customer.catalogPending,true);assert.equal(context.body.customer.requiresOrderDetails,true);
 const staff=await setup({requiresDetails:true}).request({action:'orderContext'});
 assert.equal(staff.body.customers[0].requiresOrderDetails,true);
});

const privateRows=()=>[
 {sku:'NTW4519JW',brand:'TEST',category:'WASHERS',description:'Private washer',unit_cents:20123,reference_map_cents:99999,source_edition:'Test edition'},
 {sku:'WEDTEST',brand:'TEST',category:'DRYERS',unit_cents:null},
 {sku:'PRIVATE-ONLY',brand:'TEST',category:'MICROWAVE',unit_cents:32100}
];
test('private customer catalog uses the authenticated identity and omits internal reference fields',async()=>{
 const app=setup({actor:'client',catalogPolicy:'private',privateRows:privateRows()});
 const result=await app.request({action:'customerCatalog',customerId:bob});
 assert.equal(result.status,200);assert.equal(result.body.customerId,alice);assert.equal(result.body.catalogPrivate,true);
 assert.equal(result.body.products.length,3);assert.equal(result.body.products[0].saleCents,20123);
 assert.equal(result.body.products[0].reference_map_cents,undefined);assert.equal(result.body.products[1].saleCents,null);
 const general=setup({actor:'client'});const other=await general.request({action:'customerCatalog',customerId:alice,catalogPrivate:true});
 assert.equal(other.body.catalogPrivate,false);assert.equal(other.body.products.length,0);
 assert.equal(general.calls.some(call=>call.path==='lewar_b2b_customer_products'),false);
});

test('private orders keep their approved prices at every quantity for clients and staff',async()=>{
 for(const actor of ['client','staff'])for(const quantity of [1,3,6]){
  const app=setup({actor,catalogPolicy:'private',privateRows:privateRows()});
  const result=await app.request({action:'create',customerId:alice,requestKey:'55555555-5555-4555-8555-555555555555',
   items:[{sku:'NTW4519JW',quantity,unitPriceCents:1}],catalogPrivate:false});
  assert.equal(result.status,201);assert.equal(app.writes[0].lines[0].unit_cents,20123);
  assert.equal(app.writes[0].totals.subtotal_cents,20123*quantity);assert.equal(app.writes[0].totals.catalog_policy,'private');
  assert.equal(app.calls.some(call=>call.path==='lewar_b2b_promo_offers'),false);
 }
 const app=setup({actor:'client',catalogPolicy:'private',privateRows:privateRows()});
 assert.equal((await app.request({action:'create',requestKey:'55555555-5555-4555-8555-555555555555',items:[{sku:'PRIVATE-ONLY',quantity:1}]})).status,201);
 assert.equal(app.writes[0].lines[0].unit_cents,32100);
});

test('private membership and a confirmed price are required even for master edits',async()=>{
 for(const action of ['create','staffEdit'])for(const sku of ['NOT-APPROVED','WEDTEST']){
  const app=setup({catalogPolicy:'private',privateRows:privateRows(),order:ownedOrder()});
  const result=await app.request({action,orderId,customerId:alice,expectedRevision:0,requestKey:'55555555-5555-4555-8555-555555555555',items:[{sku,quantity:1,unitPriceCents:100}]});
  assert.equal(result.status,422);assert.equal(app.writes.length,0);assert.equal(app.syncRequests.length,0);
  assert.equal(app.calls.filter(call=>call.method==='PATCH').length,0);
 }
 const general=setup({actor:'client'});assert.equal((await general.request({action:'create',requestKey:'55555555-5555-4555-8555-555555555555',items:[{sku:'PRIVATE-ONLY',quantity:1}]})).status,422);
});

test('private order details and client quantity edits stay scoped to the private catalog',async()=>{
 const order=ownedOrder();order.lines[0].unit_cents=20123;order.lines[0].total_cents=20123;
 const app=setup({actor:'client',catalogPolicy:'private',privateRows:privateRows(),order});
 const detail=await app.request({action:'detail',orderId});assert.equal(detail.body.order.catalogPrivate,true);assert.equal(detail.body.order.catalogProducts.length,3);
 assert.equal((await app.request({action:'edit',orderId,expectedRevision:0,items:[{sku:'NTW4519JW',quantity:2}]})).status,200);
 assert.equal(app.order.lines[0].unit_cents,20123);assert.equal(app.order.totals.subtotal_cents,40246);
});

