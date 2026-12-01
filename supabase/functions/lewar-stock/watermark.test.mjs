import test from 'node:test';
import assert from 'node:assert/strict';
import {makeStockHandler} from './handler.mjs';
const actors={c:{type:'client',id:'city',name:'City Enseres'},n:{type:'client',id:'novoa',name:'Mueblería Novoa Inc.'},s:{type:'staff',id:'donate',role:'seller',name:'Luis Donate'}};
const handler=makeStockHandler({url:'https://database.example',serviceKey:'test-only',request:async(url,init)=>{
 if(url.includes('portal_access_bootstrap'))return Response.json({ok:true,actor:actors[JSON.parse(init.body).p_session_token[0]]});
 if(url.includes('lewar_b2b_'))return Response.json([]);
 return Response.json([{as_of:'2026-11-29',items:[{sku:'NTW4519JW',onHand:3,portal:true,internalCost:999}],portal_sale_items:[{sku:'NTW4519JW',cents:43900}]}]);
}});
for(const [type,label] of [['c','EXCLUSIVO PARA CITY ENSERES'],['n','EXCLUSIVO PARA MUEBLERÍA NOVOA INC.'],['s','VENDEDOR LUIS DONATE']]){
 test('Authenticated watermark for '+label,async()=>{
  const response=await handler(new Request('https://stock.example',{method:'POST',headers:{Origin:'https://www.lewardistributors.com'},body:JSON.stringify({sessionToken:type.repeat(32),deviceId:'test-device',watermarkLabel:'Untrusted client-provided identity',customerName:'Another client'})}));
  assert.equal(response.status,200);
  const payload=await response.json();
  assert.equal(payload.watermarkLabel,label);
  assert.equal(payload.items[0].status,'low');
  assert.equal(payload.items[0].onHand,undefined);
  assert.equal(payload.items[0].internalCost,undefined);
 });
}
