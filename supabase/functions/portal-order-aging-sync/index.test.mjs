import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash,webcrypto} from 'node:crypto';
import vm from 'node:vm';

const source=await readFile(new URL('./index.ts',import.meta.url),'utf8');
const key='a'.repeat(64),id='44444444-4444-4444-8444-444444444444';
const customerId='11111111-1111-4111-8111-111111111111',requestKey='55555555-5555-4555-8555-555555555555';
const author={id:'33333333-3333-4333-8333-333333333333',username:'ksola',name:'Karla Solá'};
const envelope=()=>({id,requestKey,customerId,customerName:'Test customer',createdAt:new Date().toISOString(),
 lines:[{sku:'TEST',quantity:1,unit_cents:40000,total_cents:40000}],
 totals:{subtotal_cents:40000,discount_cents:0,ivu_cents:4600,total_cents:44600,
  created_by_staff:author,cancelled_by_staff:author,cancelled_at:new Date().toISOString()}});
function setup({status='pending_invoice',invoice=null,missing=false,race=false}={}){
 let handler,current=missing?null:{source_order_id:id,source_request_key:requestKey,customer_id:customerId,status,invoice_number:invoice,invoiced_at:invoice?new Date().toISOString():null,notes:'Original note'};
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
   if(race){current.status='invoiced';current.invoice_number='AR-123';return Response.json([]);}
   current={...current,...body};return Response.json([current]);
  }
  return Response.json(current?[current]:[]);
 };
 vm.runInNewContext(source,{URLSearchParams,Response,Request,AbortSignal,crypto:webcrypto,TextEncoder,Uint8Array,Date,console,fetch,
  Deno:{env:{get:name=>name==='SUPABASE_URL'?'https://test.invalid':'test-secret'},serve:fn=>handler=fn}});
 return {writes,get row(){return current;},async request(action='cancel',changes={}){
  const response=await handler(new Request('https://test.invalid',{method:'POST',headers:{'x-lewar-order-sync':key},body:JSON.stringify({...envelope(),action,...changes})}));
  return {status:response.status,body:await response.json()};
 }};
}
test('cancellation updates the pending pipeline and preserves the audit note',async()=>{
 const app=setup();assert.equal((await app.request()).status,200);
 assert.equal(app.row.status,'cancelled');assert.match(app.row.notes,/Original note\nCancelada por Karla/);
 assert.equal((await app.request()).body.alreadyCancelled,true);assert.equal(app.writes.length,1);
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
