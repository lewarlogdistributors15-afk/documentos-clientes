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

function setup({username='ksola',role='admin',enabled=true,active=true,actor='staff',customerActive=true,existing=null}={}){
  let handler;
  const writes=[],calls=[];
  const customers=[{id:alice,name:'Cliente Uno',clientCode:'01'},{id:bob,name:'Cliente Dos',clientCode:'02'}];
  const fetch=async (url,options={})=>{
    const uri=new URL(url),path=uri.pathname.replace('/rest/v1/','');
    const body=options.body?JSON.parse(options.body):null;
    calls.push({path,method:options.method||'GET',body,params:uri.searchParams});
    let value;
    if(path==='rpc/portal_access_bootstrap')value={ok:true,actor:{type:actor,id:actor==='client'?alice:staffId},customers};
    else if(path==='portal_staff_users')value=[{id:staffId,username,display_name:username==='ksola'?'Karla Solá':'Luis Donate',role,active,can_create_orders:enabled}];
    else if(path==='portal_client_customers'){
      const id=uri.searchParams.get('id')?.replace('eq.','');
      value=[{id,name:id===alice?'Cliente Uno':'Cliente Dos',client_code:id===alice?'01':'02',active:customerActive}];
    }else if(path==='lewar_general_portal_orders'){
      if(options.method==='POST'){writes.push(body);value=[{...body,id:orderId,created_at:'2026-12-08T15:00:00Z'}];}
      else if(options.method==='PATCH')return new Response(null,{status:204});
      else if(uri.searchParams.has('request_key'))value=existing?[existing]:[];
      else if(uri.searchParams.has('created_at'))value=[];
      else value=[];
    }else if(path==='lewar_stock_snapshot')value=[{as_of:'2026-12-08',items:[{sku:'NTW4519JW',portal:true,onHand:50}],portal_sale_items:[{sku:'NTW4519JW',cents:40000}]}];
    else if(['lewar_b2b_product_edits','lewar_b2b_promo_offers','lewar_b2b_customer_edits'].includes(path))value=[];
    else throw Error('Unexpected request: '+url);
    return Response.json(value);
  };
  const context=vm.createContext({URLSearchParams,Response,Request,AbortSignal,Intl,Date,Uint8Array,btoa,console,fetch,
    Deno:{env:{get:key=>key==='SUPABASE_URL'?'https://test.invalid':'test-secret'},serve:fn=>{handler=fn;}}});
  vm.runInContext(source,context);
  vm.runInContext('createPdf=async()=>new Uint8Array([1,2]);syncAging=async()=>({ok:true});sendEmail=async()=>"mock-email";sendClientConfirmation=async()=>({skipped:true});',context);
  const request=async fields=>{
    const response=await handler(new Request('https://test.invalid/functions/v1/lewar-general-order',{method:'POST',headers:{Origin:'https://www.lewardistributors.com','Content-Type':'application/json'},body:JSON.stringify({...auth,...fields})}));
    return {status:response.status,body:await response.json()};
  };
  return {request,writes,calls};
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
