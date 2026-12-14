import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const master=await readFile(new URL('../master.js',import.meta.url),'utf8');
const section=master.slice(master.indexOf('  // Listado administrativo de pedidos'),master.indexOf('  const originalPermissions=permissions;'));
function setup(orders){
 const nodes=new Map(),calls=[],edits=[],downloads=[];
 const node=id=>{if(!nodes.has(id))nodes.set(id,{innerHTML:'',textContent:'',disabled:false,classList:{toggle(){}},events:{},addEventListener(name,fn){this.events[name]=fn},replaceChildren(){}});return nodes.get(id)};
 const window={lewarOrderApi:async(action,payload)=>{calls.push({action,payload});return action==='staffList'?{orders,serverTime:new Date().toISOString()}:{reference:'LG-ONE',pdfBase64:'test-pdf'}},
  LewarStaffOrders:{editFromMaster:async(...args)=>edits.push(args)},lewarDownloadB64PDF:(...args)=>downloads.push(args)};
 const context=vm.createContext({window,byId:node,role:'admin',safe:value=>String(value),Date,Number,Intl});
 vm.runInContext(section+';window.loadOrders=loadOrders;',context);
 const click=async action=>{
  const row=orders[0],button={dataset:{orderId:row.id,customerId:row.customerId,orderAction:action},disabled:action==='edit'&&!row.canEdit};
  await node('masterOrdersList').events.click({target:{closest:()=>button}});return button;
 };
 return{nodes,calls,edits,downloads,click,load:window.loadOrders};
}
const row=()=>({id:'order-one',reference:'LG-ONE',customerId:'customer-one',customerName:'Cliente Uno',createdAt:new Date().toISOString(),
 totalCents:44600,status:'pending_invoice',canEdit:true,editDeadline:new Date(Date.now()+60000).toISOString()});
test('the compact edit action appears beside the PDF and dispatches the row identity',async()=>{
 const app=setup([row()]);await app.load();
 const html=app.nodes.get('masterOrdersList').innerHTML;
 assert.match(html,/class="orderDocumentActions"[^]*>Ver PDF<\/button><button class="editOrderBtn masterOrderEditBtn"/);
 assert.match(html,/data-customer-id="customer-one"/);
 await app.click('edit');assert.deepEqual(app.edits,[['order-one','customer-one']]);
 assert.equal(app.downloads.length,0);
 await app.click('pdf');assert.deepEqual(app.downloads,[['test-pdf','LG-ONE.pdf']]);
});
test('expired and unauthorized rows retain a visible disabled edit button',async()=>{
 const expired={...row(),canEdit:false,editDeadline:new Date(Date.now()-1000).toISOString()};
 const app=setup([expired]);await app.load();
 assert.match(app.nodes.get('masterOrdersList').innerHTML,/787-690-9715[^]* disabled>Editar orden/);
 await app.click('edit');assert.equal(app.edits.length,0);
});

test('the master override keeps an old pending order enabled while invoices stay disabled',async()=>{
 const pending={...row(),managementOverride:true,editDeadline:null,createdAt:'2026-11-13T15:00:00Z'};
 const app=setup([pending]);await app.load();
 assert.doesNotMatch(app.nodes.get('masterOrdersList').innerHTML,/ disabled>Editar orden/);
 await app.click('edit');assert.equal(app.edits.length,1);
 const invoiced=setup([{...pending,status:'invoiced',canEdit:false}]);await invoiced.load();
 assert.match(invoiced.nodes.get('masterOrdersList').innerHTML,/ya está facturada/);
 assert.match(invoiced.nodes.get('masterOrdersList').innerHTML,/ disabled>Editar orden/);
});
