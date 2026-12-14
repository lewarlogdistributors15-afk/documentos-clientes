import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const source=await readFile(new URL('../staff-orders.js',import.meta.url),'utf8');
const staffContext={ok:true,actorType:'staff',canCreateForCustomers:true,canCancelOwnOrders:true,staff:{id:'staff-one',name:'Karla Solá'},customers:[{id:'one',name:'Cliente Uno',clientCode:'01'},{id:'two',name:'Cliente Dos',clientCode:'02'}]};
function setup(reply=()=>Promise.resolve(structuredClone(staffContext)),options={}){
  const nodes=new Map(),storage=new Map(),alerts=[],requests=[],confirmations=[],cancellations=[];
  const element=()=>({value:'',textContent:'',hidden:false,disabled:false,checked:false,style:{},dataset:{},children:[],events:{},appendChild(node){this.children.push(node)},replaceChildren(...children){this.children=children;this.value=''},insertBefore(){},setAttribute(){},querySelectorAll(){return[]},addEventListener(name,fn){this.events[name]=fn}});
  const document={createElement:element,getElementById(id){if(!nodes.has(id))nodes.set(id,element());return nodes.get(id)},querySelector:element};
  const context=vm.createContext({document,localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)},
    cart:{},orders:[],ALL_PRODUCTS:[{sku:'NTW4519JW'},{sku:'WEDTEST'}],currentKey:'connected',lewarOrderSending:false,
    lewarOrderSession:()=>({sessionToken:'test-token'}),lewarOrderApi:async(action,payload)=>{
      if(action==='list')return options.list?options.list():{orders:[]};
      if(action==='cancel'){cancellations.push(payload);return options.cancel?options.cancel(payload):{cancelled:true};}
      if(action==='detail')return options.detail(payload);
      if(action==='edit'){requests.push(payload);return options.edit(payload);}
      if(action==='create'){requests.push(payload);return {saved:true,id:'saved-order',reference:'LG-TEST',totalCents:44600,emailStatus:'sent',agingSyncStatus:'synced'};}
      return reply(action);
    },addQuantity:()=>true,
    sessionStorage:{getItem:key=>storage.get('session:'+key)||null,setItem:(key,value)=>storage.set('session:'+key,value),removeItem:key=>storage.delete('session:'+key)},
    crypto:{randomUUID:()=> '55555555-5555-4555-8555-555555555555'},CLIENTS:{connected:{name:'Personal Lewar'}},
    calculateOrderTotals:()=>({subtotal:400,discount:0,ivu:46,total:446}),money:amount=>'$'+amount,unitPriceFor:()=>400,
    esc:value=>String(value),statusClass:status=>status==='Cancelada'?'cancelled':'ok',
    confirm:message=>{confirmations.push(message);return true;},showView(){},
    updateCartBubble(){},renderCart(){},renderOrders(){},refreshServerOrders(){},alert:message=>alerts.push(message)});
  context.window=context;
  vm.runInContext(source,context);
  context.saveCart=()=>context.localStorage.setItem(context.window.LewarStaffOrders.cartKey(),JSON.stringify(context.cart));
  const choose=id=>{nodes.get('staffOrderCustomer').value=id;nodes.get('staffOrderCustomer').events.change()};
  return {context,api:context.window.LewarStaffOrders,nodes,storage,alerts,requests,confirmations,cancellations,choose};
}
test('staff must select a client before adding or sending products',async()=>{
  const app=setup();await app.api.ensure();
  assert.equal(app.nodes.get('sendOrderButton').disabled,true);
  assert.equal(app.api.canAdd(),false);
  await assert.rejects(app.api.fields('create'),/Selecciona el cliente/);
  app.choose('one');
  assert.equal((await app.api.fields('create')).customerId,'one');
  assert.equal(app.nodes.get('sendOrderButton').disabled,false);
  assert.equal(app.api.canAdd(),true);
});
test('changing customers keeps separate carts and clears notes and email',async()=>{
  const app=setup();await app.api.ensure();app.choose('one');
  app.context.cart={NTW4519JW:3};app.context.saveCart();
  app.nodes.get('orderNotes').value='Nota del primer cliente';
  app.nodes.get('customerConfirmationEmail').value='uno@example.test';
  app.choose('two');
  assert.equal(Object.keys(app.context.cart).length,0);
  assert.equal(app.nodes.get('orderNotes').value,'');
  assert.equal(app.nodes.get('customerConfirmationEmail').value,'');
  app.context.cart={NTW4519JW:6};app.context.saveCart();app.choose('one');
  assert.equal(app.context.cart.NTW4519JW,3);
  app.choose('two');assert.equal(app.context.cart.NTW4519JW,6);
});
test('the customer cannot change while an order is being sent',async()=>{
  const app=setup();await app.api.ensure();app.choose('one');app.api.setBusy(true);app.choose('two');
  assert.equal((await app.api.fields('create')).customerId,'one');
  assert.equal(app.nodes.get('staffOrderCustomer').value,'one');
  assert.equal(app.nodes.get('staffOrderCustomer').disabled,true);
});
test('ordinary clients keep their own cart and do not see staff selection',async()=>{
  const app=setup(()=>Promise.resolve({ok:true,actorType:'client',canCreateForCustomers:false,customers:[]}));
  app.storage.set('lewarCart',JSON.stringify({NTW4519JW:2}));await app.api.ensure();
  assert.equal(app.api.cartKey(),'lewarCart');assert.equal(app.context.cart.NTW4519JW,2);
  assert.equal(Object.keys(await app.api.fields('create')).length,0);
  assert.equal(app.nodes.get('sendOrderButton').disabled,false);
});
test('logout discards delayed authorization responses',async()=>{
  let resolve;const deferred=new Promise(done=>{resolve=done});const app=setup(()=>deferred);
  const loading=app.api.ensure();app.api.reset();resolve(staffContext);
  await assert.rejects(loading,/sesión cambió/);
  assert.equal(app.nodes.get('sendOrderButton').disabled,true);
  assert.equal(app.api.customerName(),'');
});
test('searching the list preserves the current customer',async()=>{
  const app=setup();await app.api.ensure();app.choose('one');
  app.nodes.get('staffOrderSearch').value='Dos';app.nodes.get('staffOrderSearch').events.input();
  assert.equal(app.nodes.get('staffOrderCustomer').value,'one');
  assert.equal((await app.api.fields('list')).customerId,'one');
});
test('custom-domain shared script submits the selected client and confirms its name',async()=>{
  const app=setup();await app.api.ensure();app.choose('two');
  app.context.cart={NTW4519JW:1};
  await app.context.placeOrder();
  assert.equal(app.requests.length,1);
  assert.equal(app.requests[0].customerId,'two');
  assert.equal(app.requests[0].items[0].sku,'NTW4519JW');
  assert.match(app.confirmations[0],/Cliente: Cliente Dos/);
  assert.equal(Object.keys(app.context.cart).length,0);
  assert.equal(app.nodes.get('staffOrderCustomer').disabled,false);
});

test('Karla can cancel her own listed order for the selected customer',async()=>{
 let cancelled=false;
 const app=setup(undefined,{list:()=>({orders:[{id:'own-order',reference:'LG-OWN',createdAt:'2026-12-08T15:00:00Z',totalCents:44600,status:cancelled?'cancelled':'pending_invoice',canCancel:!cancelled}]}),cancel:async()=>{cancelled=true;return{cancelled:true}}});
 await app.api.ensure();app.choose('one');await app.context.refreshServerOrders();
 assert.match(app.nodes.get('ordersWrap').innerHTML,/Cancelar orden/);
 await app.api.cancel('own-order');
 assert.equal(app.cancellations[0].customerId,'one');
 assert.equal(app.cancellations[0].orderId,'own-order');
 assert.match(app.confirmations[0],/LG-OWN.*Cliente Uno/);
 assert.match(app.nodes.get('ordersWrap').innerHTML,/Cancelada/);
 assert.doesNotMatch(app.nodes.get('ordersWrap').innerHTML,/Cancelar orden/);
 assert.equal(app.nodes.get('staffOrderCustomer').disabled,false);
});
test('foreign or already cancelled orders have no cancellation action',async()=>{
 const app=setup(undefined,{list:()=>({orders:[{id:'other-order',reference:'LG-OTHER',createdAt:'2026-12-08T15:00:00Z',totalCents:44600,status:'pending_invoice',canCancel:false}]})});
 await app.api.ensure();app.choose('one');await app.context.refreshServerOrders();
 assert.doesNotMatch(app.nodes.get('ordersWrap').innerHTML,/Cancelar orden/);
 await app.api.cancel('other-order');assert.equal(app.cancellations.length,0);
});

const editableFixture=()=>({id:'own-order',reference:'LG-OWN',customerName:'Cliente Uno',revision:0,createdAt:new Date().toISOString(),
 editDeadline:new Date(Date.now()+14*60*1000).toISOString(),status:'pending_invoice',canEdit:true,canCancel:true,
 lines:[{sku:'NTW4519JW',quantity:1,unit_cents:40000}],note:'Nota original',totalCents:44600});
test('the editor changes quantities, adds models and saves the current revision without changing the cart',async()=>{
 const detail=editableFixture(),app=setup(undefined,{list:()=>({orders:[detail]}),detail:async()=>({order:detail}),edit:async()=>({saved:true})});
 await app.api.ensure();app.choose('one');await app.context.refreshServerOrders();
 app.context.cart={NTW4519JW:5};await app.api.edit('own-order');
 assert.equal(app.nodes.get('orderEditPanel').hidden,false);
 app.api.setQuantity('NTW4519JW','2');
 app.nodes.get('orderEditModel').value='WEDTEST';app.nodes.get('orderEditAdd').events.click();
 app.nodes.get('orderEditNote').value='Nota modificada';await app.api.saveEdit();
 assert.equal(app.requests[0].customerId,'one');assert.equal(app.requests[0].expectedRevision,0);
 assert.equal(app.requests[0].items[0].quantity,2);assert.equal(app.requests[0].items[1].sku,'WEDTEST');
 assert.equal(app.requests[0].note,'Nota modificada');assert.equal(app.context.cart.NTW4519JW,5);
 assert.equal(app.nodes.get('orderEditPanel').hidden,true);
 assert.match(app.nodes.get('manageOrdersStatus').textContent,/Cambios guardados/);
 assert.doesNotMatch(app.nodes.get('manageOrdersWrap').innerHTML,/ disabled(?:\s|>)/);
});
test('ordinary clients can edit their orders without selecting a staff customer',async()=>{
 const detail=editableFixture(),app=setup(async()=>({actorType:'client',canCreateForCustomers:false}),{
  list:()=>({orders:[detail]}),detail:async()=>({order:detail}),edit:async()=>({saved:true})});
 await app.api.ensure();await app.context.refreshServerOrders();await app.api.edit('own-order');
 app.api.setQuantity('NTW4519JW','3');await app.api.saveEdit();
 assert.equal(app.requests.length,1);assert.equal(app.requests[0].customerId,undefined);
 assert.equal(app.requests[0].items[0].quantity,3);
});
test('expired rows hide changes and show the office phone number',async()=>{
 const order={...editableFixture(),editDeadline:new Date(Date.now()-1000).toISOString()};
 const app=setup(undefined,{list:()=>({orders:[order]})});await app.api.ensure();app.choose('one');await app.context.refreshServerOrders();
 const html=app.nodes.get('manageOrdersWrap').innerHTML;
 assert.doesNotMatch(html,/Editar orden|Cancelar orden/);assert.match(html,/787-690-9715/);
 await app.api.edit('own-order');assert.equal(app.alerts.length,0);
});
test('a failed save preserves the edit and reuses the same change reference',async()=>{
 let fail=true;const detail=editableFixture();
 const app=setup(undefined,{list:()=>({orders:[detail]}),detail:async()=>({order:detail}),edit:async()=>{if(fail){fail=false;throw Error('Conexión interrumpida');}return {saved:true}}});
 await app.api.ensure();app.choose('one');await app.context.refreshServerOrders();await app.api.edit('own-order');
 app.api.setQuantity('NTW4519JW','2');await app.api.saveEdit();
 assert.equal(app.nodes.get('orderEditPanel').hidden,false);assert.match(app.nodes.get('orderEditStatus').textContent,/Tu edición se conserva/);
 await app.api.saveEdit();assert.equal(app.requests[0].changeKey,app.requests[1].changeKey);
 assert.equal(app.requests[1].items[0].quantity,2);
});
test('changing the staff customer closes the previous order editor',async()=>{
 const detail=editableFixture(),app=setup(undefined,{list:()=>({orders:[detail]}),detail:async()=>({order:detail})});
 await app.api.ensure();app.choose('one');await app.context.refreshServerOrders();await app.api.edit('own-order');
 app.choose('two');assert.equal(app.nodes.get('orderEditPanel').hidden,true);
});
