import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash,webcrypto} from 'node:crypto';
import vm from 'node:vm';

const source=await readFile(new URL('./index.ts',import.meta.url),'utf8');
const key='a'.repeat(64),id='44444444-4444-4444-8444-444444444444';
const customerId='11111111-1111-4111-8111-111111111111',requestKey='55555555-5555-4555-8555-555555555555';
const author={id:'33333333-3333-4333-8333-333333333333',username:'ksola',name:'Karla Solá'};
const changeKey='66666666-6666-4666-8666-666666666666';
const envelope=()=>({id,requestKey,customerId,changeKey,expectedRevision:0,customerName:'Test customer',createdAt:new Date().toISOString(),notes:'Original note',
 lines:[{sku:'TEST',quantity:1,unit_cents:40000,total_cents:40000}],
 totals:{subtotal_cents:40000,discount_cents:0,ivu_cents:4600,total_cents:44600,
  created_by_staff:author,cancelled_by_staff:author,cancelled_at:new Date().toISOString(),order_revision:1,last_change_key:changeKey,last_edited_by:{...author,type:'staff'}}});
function setup({status='pending_invoice',invoice=null,missing=false,race=false}={}){
 let handler,current=missing?null:{source_order_id:id,source_request_key:requestKey,customer_id:customerId,status,source_revision:0,invoice_number:invoice,invoiced_at:invoice?new Date().toISOString():null,notes:'Original note'};
 const writes=[];
 const fetch=async(url,options)=>{
  const uri=new URL(url),method=options.method;
  if(uri.pathname.endsWith('/portal_order_ingest_config'))return Response.json([{token_hash:createHash('sha256').update(key).digest('hex')}]);
  assert.ok(uri.pathname.endsWith('/portal_order_pipeline'));
  if(method==='POST'){const body=JSON.parse(options.body);writes.push({method,body});current??=body[0];return new Response(null,{status:204});}
  if(method==='PATCH'){
   const body=JSON.parse(options.body);writes.push({method,body});
   assert.equal(uri.searchParams.get('status'),'eq.pending_invoice');
   assert.equal(uri.searchParams.get('invoice_number'),'is.null');
   assert.equal(uri.searchParams.get('source_revision'),'eq.'+current.source_revision);
   if(race){current.status='invoiced';current.invoice_number='AR-123';return Response.json([]);}
   current={...current,...body};return Response.json([current]);
  }
  return Response.json(current?[current]:[]);
 };
 vm.runInNewContext(source,{URLSearchParams,Response,Request,AbortSignal,crypto:webcrypto,TextEncoder,Uint8Array,Date,console,fetch,
  Deno:{env:{get:name=>name==='SUPABASE_URL'?'https://test.invalid':'test-secret'},serve:fn=>handler=fn}});
 return {writes,get row(){return current;},async request(action='cancel',changes={},syncKey=key){
  const response=await handler(new Request('https://test.invalid',{method:'POST',headers:{'x-lewar-order-sync':syncKey},body:JSON.stringify({...envelope(),action,...changes})}));
  return {status:response.status,body:await response.json()};
 }};
}
test('cancellation updates the pending pipeline and preserves the audit note',async()=>{
 const app=setup();assert.equal((await app.request()).status,200);
 assert.equal(app.row.status,'cancelled');assert.equal(app.row.source_totals.cancelled_by_staff.username,'ksola');
 assert.equal((await app.request()).body.alreadyUpdated,true);assert.equal(app.writes.length,1);
 assert.equal((await app.request('create')).body.status,'cancelled');
});
test('cancellation of an unsynchronized order creates a cancelled pipeline entry',async()=>{
 const app=setup({missing:true});assert.equal((await app.request()).status,200);
 assert.equal(app.row.status,'cancelled');assert.equal(app.writes[0].body[0].status,'cancelled');
});
test('invoiced and concurrently invoiced orders cannot be cancelled',async()=>{
 const invoiced=setup({status:'invoiced',invoice:'AR-123'});
 assert.equal((await invoiced.request()).status,409);assert.equal(invoiced.writes.length,0);
 const race=setup({race:true});assert.equal((await race.request()).status,409);assert.equal(race.row.status,'invoiced');
});
test('a mismatched requester cannot cancel a pipeline entry',async()=>{
 const app=setup();assert.equal((await app.request('cancel',{customerId:'22222222-2222-4222-8222-222222222222'})).status,409);
 assert.equal(app.writes.length,0);
});
test('a cancellation requires the same authorized creator',async()=>{
 const app=setup(),body=envelope();body.totals.cancelled_by_staff={...author,username:'ldonate'};
 assert.equal((await app.request('cancel',body)).status,403);assert.equal(app.writes.length,0);
});

test('editing updates the current pipeline once and rejects a competing stale change',async()=>{
 const app=setup(),body=envelope();body.lines[0].quantity=2;body.lines[0].total_cents=80000;
 Object.assign(body.totals,{subtotal_cents:80000,ivu_cents:9200,total_cents:89200});
 const result=await app.request('update',body);
 assert.equal(result.status,200);assert.equal(app.row.total_cents,89200);assert.equal(app.row.source_revision,1);
 assert.equal((await app.request('update',body)).body.alreadyUpdated,true);
 assert.equal((await app.request('update',{...body,changeKey:'77777777-7777-4777-8777-777777777777'})).status,409);
 assert.equal(app.writes.length,1);
});
test('new changes stop at 15 minutes, while an accepted request remains safely retryable',async()=>{
 const app=setup(),expired={...envelope(),createdAt:new Date(Date.now()-15*60*1000).toISOString()};
 assert.equal((await app.request('update',expired)).status,410);assert.equal(app.writes.length,0);
 assert.equal((await app.request('update')).status,200);
 const replay=await app.request('changeStatus',expired);
 assert.equal(replay.status,200);assert.equal(replay.body.alreadyUpdated,true);assert.equal(app.writes.length,1);
});
test('a client editor must match the order customer',async()=>{
 const app=setup(),body=envelope();body.totals.last_edited_by={type:'client',id:customerId};
 assert.equal((await app.request('update',body)).status,200);
 const other=setup();body.totals.last_edited_by.id=author.id;
 assert.equal((await other.request('update',body)).status,403);assert.equal(other.writes.length,0);
});

for(const username of ['etorres','ksola']){
 test(username+' may update an expired pending order with a verified server-side management actor',async()=>{
  const body=envelope();body.createdAt='2026-11-13T15:00:00Z';
  body.totals.created_by_staff={id:'22222222-2222-4222-8222-222222222222',username:'different-author'};
  body.totals.last_edited_by={type:'staff',id:author.id,username,scope:'administration'};
  body.managementActor={id:author.id,username,role:'admin',scope:'master_order_edit'};
  const app=setup();assert.equal((await app.request('update',body)).status,200);assert.equal(app.row.source_revision,1);
  const invoiced=setup({status:'invoiced',invoice:'AR-123'});assert.equal((await invoiced.request('update',body)).status,409);assert.equal(invoiced.writes.length,0);
 });
}
test('management overrides require both the server ingest key and an allowed matching staff actor',async()=>{
 const body=envelope();body.createdAt='2026-11-13T15:00:00Z';
 body.managementActor={id:author.id,username:'etorres',role:'admin',scope:'master_order_edit'};
 body.totals.last_edited_by={type:'staff',id:author.id,username:'etorres'};
 const app=setup();assert.equal((await app.request('update',body,'b'.repeat(64))).status,403);assert.equal(app.writes.length,0);
 for(const actor of [{...body.managementActor,username:'vcruz'},{...body.managementActor,role:'seller'},{...body.managementActor,id:customerId}]){
  assert.equal((await setup().request('update',{...body,managementActor:actor})).status,410);
 }
 body.totals.last_edited_by={type:'client',id:customerId};assert.equal((await setup().request('update',body)).status,410);
});
test('the server can read invoice states without changing pipeline entries',async()=>{
 const app=setup({status:'invoiced',invoice:'AR-123'});
 const result=await app.request('statuses',{orderIds:[id]});assert.equal(result.status,200);assert.equal(result.body.orders[0].status,'invoiced');
 assert.equal(app.writes.length,0);
 assert.equal((await app.request('statuses',{orderIds:['invalid']})).status,400);
});

test('finance preserves approved manual prices and verifies custom IVU rounding',async()=>{
 for(const [rate,tax] of [[10.5,4725],[0,0],[10.555,4750]]){
  const body=envelope();body.lines=[{sku:'TEST',quantity:2,unit_cents:22500,total_cents:45000,manual_price:true}];
  Object.assign(body.totals,{subtotal_cents:45000,ivu_percent:rate,ivu_cents:tax,total_cents:45000+tax});
  const app=setup(),result=await app.request('update',body);
  assert.equal(result.status,200);assert.equal(app.row.line_items[0].manual_price,true);
  assert.equal(app.row.source_totals.ivu_percent,rate);assert.equal(result.body.order.lines[0].unit_cents,22500);
 }
});

test('finance rejects a tax rate or tax amount inconsistent with the subtotal',async()=>{
 for(const rate of [-1,101,10.5555,'10.5']){
  const body=envelope();body.totals.ivu_percent=rate;
  const app=setup();assert.equal((await app.request('update',body)).status,422);assert.equal(app.writes.length,0);
 }
 const body=envelope();body.totals.ivu_percent=10.5;
 const app=setup();assert.equal((await app.request('update',body)).status,422);assert.equal(app.writes.length,0);
});

for(const username of ['etorres','ksola']){
 test(username+' can cancel an older pending order with verified master cancellation scope',async()=>{
  const body=envelope();body.createdAt='2026-11-13T15:00:00Z';
  body.totals.created_by_staff={id:customerId,username:'another-author'};
  body.totals.cancelled_by_staff={id:author.id,username,type:'staff',scope:'administration'};
  body.managementActor={id:author.id,username,role:'admin',scope:'master_order_cancel'};
  const app=setup(),result=await app.request('cancel',body);
  assert.equal(result.status,200);assert.equal(result.body.cancelled,true);assert.equal(app.row.status,'cancelled');
  assert.equal(app.row.source_totals.cancelled_by_staff.username,username);assert.equal(app.row.total_cents,44600);
  assert.equal((await app.request('cancel',body)).body.alreadyUpdated,true);assert.equal(app.writes.length,1);
  for(const options of [{status:'invoiced',invoice:'AR-123'},{race:true}]){
   const blocked=setup(options);assert.equal((await blocked.request('cancel',body)).status,409);
   assert.equal(blocked.row.status,'invoiced');
  }
 });
}

test('cancellation scope does not allow impersonation or bypass the ingest key',async()=>{
 const body=envelope();body.createdAt='2026-11-13T15:00:00Z';
 body.totals.cancelled_by_staff={id:author.id,username:'etorres',type:'staff',scope:'administration'};
 body.managementActor={id:author.id,username:'etorres',role:'admin',scope:'master_order_cancel'};
 const forbidden=setup();assert.equal((await forbidden.request('cancel',body,'b'.repeat(64))).status,403);assert.equal(forbidden.writes.length,0);
 for(const manager of [{...body.managementActor,scope:'master_order_edit'},{...body.managementActor,role:'seller'},
  {...body.managementActor,username:'ldonate'},{...body.managementActor,id:customerId}]){
  const app=setup();assert.equal((await app.request('cancel',{...body,managementActor:manager})).status,410);assert.equal(app.writes.length,0);
 }
});
