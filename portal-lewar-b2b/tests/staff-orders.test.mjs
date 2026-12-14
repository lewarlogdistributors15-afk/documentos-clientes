import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const source=await readFile(new URL('../staff-orders.js',import.meta.url),'utf8');
const staffContext={ok:true,actorType:'staff',canCreateForCustomers:true,canCancelOwnOrders:true,canManageOrders:true,staff:{id:'staff-one',name:'Karla Solá'},customers:[{id:'one',name:'Cliente Uno',clientCode:'01'},{id:'two',name:'Cliente Dos',clientCode:'02'}]};
const flush=()=>new Promise(resolve=>setImmediate(resolve));

// Keep actual ancestry and hidden states: a button inside a hidden selector is not visible.
function mockDocument(initialView='home',mobile=false){
  const nodes=new Map();
  let document;
  function matches(node,selector){
    const parts=selector.trim().replace(/\s*>\s*/g,' > ').split(/\s+/);
    const simple=(candidate,part)=>{
      if(!candidate)return false;
      const tag=part.match(/^[a-z][\w-]*/i)?.[0];
      if(tag&&candidate.tagName!==tag.toUpperCase())return false;
      if([...part.matchAll(/#([\w-]+)/g)].some(([,id])=>candidate.id!==id))return false;
      if([...part.matchAll(/\.([\w-]+)/g)].some(([,name])=>!candidate.classList.contains(name)))return false;
      return [...part.matchAll(/\[([\w-]+)(?:=["']?([^"'\]]+)["']?)?\]/g)]
        .every(([,name,value])=>value===undefined?candidate.hasAttribute(name):candidate.getAttribute(name)===value);
    };
    let current=node,index=parts.length-1;
    if(!simple(current,parts[index--]))return false;
    while(index>=0){
      if(parts[index]==='>'){current=current.parentElement;index--;if(!simple(current,parts[index--]))return false;}
      else{current=current.parentElement;while(current&&!simple(current,parts[index]))current=current.parentElement;if(!current)return false;index--;}
    }
    return true;
  }
  function element(tag='div'){
    let id='',classes=new Set(),html='',text='';
    const attributes=new Map();
    const node={tagName:tag.toUpperCase(),value:'',hidden:false,disabled:false,checked:false,style:{},dataset:{},children:[],parentElement:null,events:{},
      get id(){return id},set id(value){if(nodes.get(id)===this)nodes.delete(id);id=String(value);if(id)nodes.set(id,this)},
      get className(){return [...classes].join(' ')},set className(value){classes=new Set(String(value).split(/\s+/).filter(Boolean))},
      classList:{contains:name=>classes.has(name),add:(...names)=>names.forEach(name=>classes.add(name)),remove:(...names)=>names.forEach(name=>classes.delete(name)),
        toggle(name,force){const enabled=force===undefined?!classes.has(name):force;enabled?classes.add(name):classes.delete(name);return enabled}},
      get firstChild(){return this.children[0]||null},
      get nextSibling(){const siblings=this.parentElement?.children||[];return siblings[siblings.indexOf(this)+1]||null},
      get isConnected(){return this===document.body||!!this.parentElement?.isConnected},
      get textContent(){return text+this.children.map(child=>child.textContent).join('')},
      set textContent(value){this.replaceChildren();text=String(value)},
      get innerHTML(){return html},
      set innerHTML(value){
        this.replaceChildren();html=String(value);const stack=[this];
        for(const token of html.match(/<[^>]+>|[^<]+/g)||[]){
          if(token.startsWith('</')){if(stack.length>1)stack.pop();continue;}
          if(!token.startsWith('<')){stack.at(-1).appendText(token);continue;}
          const parsed=token.match(/^<([\w-]+)\b([^>]*)>/);if(!parsed)continue;
          const child=element(parsed[1]);
          for(const [,name,,quoted,bare] of parsed[2].matchAll(/([\w:-]+)(?:\s*=\s*(["'])(.*?)\2|\s*=\s*([^\s>]+))?/g))child.setAttribute(name,quoted??bare??'');
          stack.at(-1).appendChild(child);
          if(!/^(?:input|img|br|hr|meta|link)$/i.test(parsed[1])&&!token.endsWith('/>'))stack.push(child);
        }
      },
      appendText(value){text+=value},
      appendChild(child){return this.insertBefore(child,null)},
      insertBefore(child,reference){
        assert.ok(reference===null||reference===undefined||reference.parentElement===this,'insertBefore reference belongs to its parent');
        if(child===reference)return child;
        child.remove();child.parentElement=this;
        const index=reference?this.children.indexOf(reference):this.children.length;this.children.splice(index,0,child);return child;
      },
      replaceChildren(...children){for(const child of this.children)child.parentElement=null;this.children=[];html='';text='';if(this.tagName==='SELECT')this.value='';for(const child of children)this.appendChild(child)},
      remove(){if(this.parentElement){const siblings=this.parentElement.children;siblings.splice(siblings.indexOf(this),1);this.parentElement=null}},
      insertAdjacentElement(position,child){assert.equal(position,'afterend');return this.parentElement.insertBefore(child,this.nextSibling)},
      setAttribute(name,value){attributes.set(name,String(value));if(name==='id'||name==='value'||name==='type')this[name]=String(value);
        else if(name==='class')this.className=value;else if(name==='hidden'||name==='disabled'||name==='checked')this[name]=true;
        else if(name.startsWith('data-'))this.dataset[name.slice(5).replace(/-([a-z])/g,(_,letter)=>letter.toUpperCase())]=String(value)},
      getAttribute(name){if(name==='id')return id||null;if(name==='class')return this.className||null;
        if(name.startsWith('data-'))return this.dataset[name.slice(5).replace(/-([a-z])/g,(_,letter)=>letter.toUpperCase())]??null;
        return attributes.get(name)??null},
      hasAttribute(name){return this.getAttribute(name)!==null},
      querySelectorAll(selector){const result=[];const visit=parent=>{for(const child of parent.children){if(selector.split(',').some(part=>matches(child,part)))result.push(child);visit(child)}};visit(this);return result},
      querySelector(selector){return this.querySelectorAll(selector)[0]||null},
      contains(child){return child===this||this.children.some(current=>current.contains(child))},
      addEventListener(name,listener){const previous=this.events[name];this.events[name]=event=>{previous?.(event);return listener(event)}},
      click(){if(!this.disabled)return this.events.click?.({target:this,currentTarget:this,preventDefault(){}})??this.onclick?.()},
      focus(){if(visible(this)&&!this.disabled)document.activeElement=this},scrollIntoView(){}
    };
    return node;
  }
  const visible=node=>!!node?.isConnected&&!node.hidden&&!node.classList.contains('hidden')&&node.style.display!=='none'&&
    (!node.parentElement||visible(node.parentElement));
  document={createElement:element,getElementById:id=>nodes.get(id)?.isConnected?nodes.get(id):null,
    querySelector:selector=>document.body.querySelector(selector),querySelectorAll:selector=>document.body.querySelectorAll(selector),activeElement:null};
  document.body=element('body');
  document.body.innerHTML='<aside class="sidebar"><button class="nav" data-view="orders">Mis órdenes</button></aside><div class="mobileAccountLink"><div></div></div><main class="content"><section id="view-home"></section><section id="view-catalog"><div class="catalogHeader">Catálogo</div><div id="catalogGrid"></div></section><section id="view-cart"><div id="cartTotals"></div><textarea id="orderNotes"></textarea><input id="customerConfirmationEmail"><input id="customerEmailConsent"><button id="sendOrderButton"></button></section><section id="view-orders"><div id="ordersWrap"></div><p id="ordersStatus"></p></section></main>';
  document.querySelector('.sidebar').hidden=mobile;
  document.querySelector('.mobileAccountLink').hidden=!mobile;
  const showView=view=>{for(const section of document.querySelector('main.content').children){if(section.id.startsWith('view-'))section.classList.toggle('hidden',section.id!=='view-'+view)}};
  showView(initialView);
  return {document,nodes,visible,showView};
}

function setup(reply=()=>Promise.resolve(structuredClone(staffContext)),options={}){
  const {document,nodes,visible,showView}=mockDocument(options.view,options.mobile);
  const master=document.createElement('section');master.id='view-master';master.className=options.view==='master'?'':'hidden';
  master.innerHTML='<div id="masterOrdersPanel"><p id="masterOrdersStatus"></p><div id="masterOrdersList"></div></div>';
  document.querySelector('main.content').appendChild(master);
  const storage=new Map(),alerts=[],requests=[],confirmations=[],cancellations=[],navigations=[],contextRequests=[];
  let sessionToken='test-token';
  const context=vm.createContext({document,localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)},
    cart:{},orders:[],ALL_PRODUCTS:[{sku:'NTW4519JW'},{sku:'WEDTEST'}],currentKey:options.currentKey??'connected',lewarOrderSending:false,
    lewarOrderSession:()=>({sessionToken}),lewarOrderApi:async(action,payload)=>{
      if(action==='list')return options.list?options.list():{orders:[]};
      if(action==='cancel'||action==='staffCancel'){cancellations.push({...payload,action});return options.cancel?options.cancel(payload):{cancelled:true};}
      if(action==='detail'||action==='staffDetail')return options.detail(payload);
      if(action==='customerCatalog')return options.catalog(payload);
      if(action==='edit'||action==='staffEdit'){requests.push({...payload,action});return options.edit(payload);}
      if(action==='create'){requests.push(payload);return {saved:true,id:'saved-order',reference:'LG-TEST',totalCents:44600,emailStatus:'sent',agingSyncStatus:'synced'};}
      contextRequests.push(action);return reply(action);
    },addQuantity:(sku,quantity)=>{context.cart[sku]=(context.cart[sku]||0)+quantity;return true;},
    sessionStorage:{getItem:key=>storage.get('session:'+key)||null,setItem:(key,value)=>storage.set('session:'+key,value),removeItem:key=>storage.delete('session:'+key)},
    crypto:{randomUUID:()=> '55555555-5555-4555-8555-555555555555'},CLIENTS:{connected:{name:'Personal Lewar'}},
    calculateOrderTotals:()=>({subtotal:400,discount:0,ivu:46,total:446}),money:amount=>'$'+amount,unitPriceFor:()=>400,
    currentDivision:'large',divisionProducts:()=>context.ALL_PRODUCTS,clientPrice:()=>400,activePromo:()=>({price_cents:40000}),volumePriceNotice:()=> 'General volume price',initialPurchaseQuantity:()=>3,
    esc:value=>String(value),statusClass:status=>status==='Cancelada'?'cancelled':'ok',
    confirm:message=>{confirmations.push(message);return options.confirm?options.confirm(message):true;},showView(view){navigations.push(view);showView(view)},
    updateCartBubble(){},renderCart(){},renderCatalog(){document.getElementById('catalogGrid').textContent='Catálogo general';},renderOrders(){},refreshServerOrders(){},alert:message=>alerts.push(message)});
  context.window=context;
  vm.runInContext(source,context);
  context.saveCart=()=>context.localStorage.setItem(context.window.LewarStaffOrders.cartKey(),JSON.stringify(context.cart));
  const choose=id=>{nodes.get('staffOrderCustomer').value=id;nodes.get('staffOrderCustomer').events.change()};
  return {context,api:context.window.LewarStaffOrders,document,nodes,visible,storage,alerts,requests,confirmations,cancellations,choose,navigations,contextRequests,
    setSessionToken(value){sessionToken=value}};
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
test('changing customers inside the catalog keeps separate carts and clears notes and email',async()=>{
  const app=setup(undefined,{view:'catalog'});await app.api.ensure();
  const changeCustomer=id=>{app.nodes.get('staffCatalogOrderStart').click();assert.equal(app.visible(app.nodes.get('staffOrderCustomer')),true);app.choose(id)};
  changeCustomer('one');
  app.context.cart={NTW4519JW:3};app.context.saveCart();
  app.nodes.get('orderNotes').value='Nota del primer cliente';
  app.nodes.get('customerConfirmationEmail').value='uno@example.test';
  changeCustomer('two');
  assert.equal(Object.keys(app.context.cart).length,0);
  assert.equal(app.nodes.get('orderNotes').value,'');
  assert.equal(app.nodes.get('customerConfirmationEmail').value,'');
  app.context.cart={NTW4519JW:6};app.context.saveCart();changeCustomer('one');
  assert.equal(app.context.cart.NTW4519JW,3);
  changeCustomer('two');assert.equal(app.context.cart.NTW4519JW,6);
  assert.equal(app.visible(app.nodes.get('view-catalog')),true);
  assert.deepEqual(app.navigations,[]);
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
  assert.equal(app.nodes.get('staffCatalogOrderStart').hidden,true);
  assert.equal(app.visible(app.nodes.get('staffOrderCustomer')),false);
});
test('logout discards delayed authorization responses',async()=>{
  let resolve;const deferred=new Promise(done=>{resolve=done});const app=setup(()=>deferred);
  const loading=app.api.ensure();app.api.reset();resolve(staffContext);
  await assert.rejects(loading,/sesión cambió/);
  assert.equal(app.nodes.get('sendOrderButton').disabled,true);
  assert.equal(app.api.customerName(),'');
  assert.equal(app.nodes.get('staffCatalogOrderStart').hidden,true);
  assert.equal(app.nodes.get('staffCatalogOrderRetry').hidden,true);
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

test('the master-panel edit action opens the row customer inline and keeps the selected customer cart',async()=>{
 const detail=editableFixture(),detailCalls=[];let refreshed=0;
 const app=setup(undefined,{view:'master',detail:async payload=>{detailCalls.push(payload);return{order:detail}},edit:async()=>({saved:true})});
 await app.api.ensure();app.choose('two');app.context.cart={NTW4519JW:5};
 app.context.LewarMaster={refreshOrders:async()=>{refreshed++}};
 assert.equal(await app.api.editFromMaster('own-order','one'),true);
 assert.equal(detailCalls[0].customerId,'one');assert.equal(app.api.customerName(),'Cliente Dos');
 assert.equal(app.nodes.get('orderEditPanel').parentElement.id,'masterOrdersPanel');
 assert.equal(app.visible(app.nodes.get('orderEditPanel')),true);
 assert.deepEqual(app.navigations,[]);
 app.api.setQuantity('NTW4519JW','2');await app.api.saveEdit();
 assert.equal(app.requests[0].customerId,'one');assert.equal(app.context.cart.NTW4519JW,5);
 assert.equal(refreshed,1);assert.match(app.nodes.get('masterOrdersStatus').textContent,/Cambios guardados/);
});
test('master editing uses the server permission and blocks unauthorized customer rows',async()=>{
 const detail={...editableFixture(),canEdit:false};
 const app=setup(undefined,{view:'master',detail:async()=>({order:detail})});await app.api.ensure();
 await assert.rejects(app.api.editFromMaster('own-order','one'),/ya no admite cambios/);
 assert.equal(app.nodes.get('orderEditPanel').hidden,true);
 await assert.rejects(app.api.editFromMaster('own-order','unknown'),/no tiene permiso/);
 const client=setup(async()=>({actorType:'client',canCreateForCustomers:false}));await client.api.ensure();
 await assert.rejects(client.api.editFromMaster('own-order','one'),/no tiene permiso/);
});

test('master cancellation confirms the exact order, preserves the cart and refreshes its status',async()=>{
 const detail={...editableFixture(),managementOverride:true,editDeadline:null,revision:3};let refreshed=0;
 const app=setup(undefined,{view:'master',detail:async()=>({order:detail})});
 app.context.LewarMaster={refreshOrders:async()=>{refreshed++}};
 await app.api.ensure();app.choose('two');app.context.cart={NTW4519JW:5};
 await app.api.editFromMaster('own-order','one');await app.api.cancelFromMaster('own-order','one');
 assert.equal(app.cancellations.length,1);const request=app.cancellations[0];
 assert.equal(request.action,'staffCancel');assert.equal(request.customerId,'one');assert.equal(request.orderId,'own-order');
 assert.equal(request.expectedRevision,3);assert.match(app.confirmations[0],/LG-OWN.*Cliente Uno/);
 assert.equal(app.context.cart.NTW4519JW,5);assert.equal(app.api.customerName(),'Cliente Dos');
 assert.equal(app.nodes.get('orderEditPanel').hidden,true);assert.equal(refreshed,1);
 assert.match(app.nodes.get('masterOrdersStatus').textContent,/LG-OWN cancelada/);
 assert.equal(app.storage.has('session:lewar-master-cancel:own-order'),false);
});

test('dismissing cancellation and blocked orders never submit a cancellation',async()=>{
 const detail={...editableFixture(),managementOverride:true,editDeadline:null};
 const app=setup(undefined,{view:'master',detail:async()=>({order:detail}),confirm:()=>false});
 await app.api.ensure();await app.api.cancelFromMaster('own-order','one');assert.equal(app.cancellations.length,0);
 const blocked=setup(undefined,{view:'master',detail:async()=>({order:{...detail,canCancel:false,status:'invoiced'}})});
 await blocked.api.ensure();await assert.rejects(blocked.api.cancelFromMaster('own-order','one'),/ya no admite cancelación/);
 assert.equal(blocked.confirmations.length,0);assert.equal(blocked.cancellations.length,0);
 await assert.rejects(blocked.api.cancelFromMaster('own-order','unknown'),/no tiene permiso/);
 const client=setup(async()=>({actorType:'client',canCreateForCustomers:false}));await client.api.ensure();
 await assert.rejects(client.api.cancelFromMaster('own-order','one'),/no tiene permiso/);
});

test('a failed master cancellation reuses its key and leaves the editor available',async()=>{
 let fail=true;const detail={...editableFixture(),managementOverride:true,editDeadline:null};
 const app=setup(undefined,{view:'master',detail:async()=>({order:detail}),cancel:async()=>{if(fail){fail=false;throw Error('Connection interrupted')}return{cancelled:true}}});
 app.context.LewarMaster={refreshOrders:async()=>{}};
 await app.api.ensure();await app.api.editFromMaster('own-order','one');
 await assert.rejects(app.api.cancelFromMaster('own-order','one'),/Connection interrupted/);
 assert.equal(app.nodes.get('orderEditPanel').hidden,false);assert.equal(app.nodes.get('orderEditSave').disabled,false);
 await app.api.cancelFromMaster('own-order','one');
 assert.equal(app.cancellations[0].changeKey,app.cancellations[1].changeKey);
 assert.equal(app.nodes.get('orderEditPanel').hidden,true);
});

test('the master editor supports Emmanuel on older pending orders without a countdown',async()=>{
 const detail={...editableFixture(),managementOverride:true,editDeadline:null,createdAt:'2026-11-13T15:00:00Z'};
 const manager={...staffContext,canCancelOwnOrders:false,canManageOrders:true,staff:{id:'owner',name:'Emmanuel Torres'}};
 const app=setup(async()=>manager,{view:'master',detail:async()=>({order:detail}),edit:async()=>({saved:true})});
 app.context.LewarMaster={refreshOrders:async()=>{}};
 await app.api.ensure();assert.equal(await app.api.editFromMaster('own-order','one'),true);
 assert.match(app.nodes.get('orderEditClock').textContent,/Edición de administración/);
 assert.equal(app.nodes.get('orderEditSave').disabled,false);
 app.api.setQuantity('NTW4519JW','2');await app.api.saveEdit();
 assert.equal(app.requests[0].action,'staffEdit');assert.equal(app.requests[0].customerId,'one');
});

test('master editing recalculates units, manual prices and IVU and saves added and removed models',async()=>{
 const detail={...editableFixture(),managementOverride:true,editDeadline:null,ivuRate:11.5};
 const app=setup(undefined,{view:'master',detail:async()=>({order:detail}),edit:async()=>({saved:true})});
 app.context.LewarMaster={refreshOrders:async()=>{}};
 await app.api.ensure();await app.api.editFromMaster('own-order','one');
 assert.equal(app.visible(app.nodes.get('orderEditTaxControl')),true);
 assert.equal(app.document.querySelectorAll('.orderEditPrice').length,1);
 app.api.setUnitPrice('NTW4519JW','225.00');app.api.setQuantity('NTW4519JW','2');
 app.nodes.get('orderEditTaxRate').value='10.5';app.nodes.get('orderEditTaxRate').events.input();
 assert.match(app.nodes.get('orderEditTotals').innerHTML,/IVU \(10.5 %\)/);
 assert.match(app.nodes.get('orderEditTotals').innerHTML,/\$497.25/);
 app.nodes.get('orderEditModel').value='WEDTEST';app.nodes.get('orderEditAdd').events.click();
 app.api.setUnitPrice('WEDTEST','10.25');app.api.setQuantity('WEDTEST','3');
 app.api.removeModel('NTW4519JW');await app.api.saveEdit();
 const request=app.requests[0];
 assert.equal(request.ivuRate,10.5);assert.equal(request.action,'staffEdit');
 assert.equal(request.items.length,1);assert.equal(request.items[0].sku,'WEDTEST');
 assert.equal(request.items[0].quantity,3);assert.equal(request.items[0].unitPriceCents,1025);
});

test('clients see approved prices and tax but cannot submit manual pricing changes',async()=>{
 const detail={...editableFixture(),ivuRate:10.5,lines:[{sku:'NTW4519JW',quantity:1,unit_cents:22500,manual_price:true}]};
 const app=setup(async()=>({actorType:'client',canCreateForCustomers:false}),{
  list:()=>({orders:[detail]}),detail:async()=>({order:detail}),edit:async()=>({saved:true})});
 await app.api.ensure();await app.context.refreshServerOrders();await app.api.edit('own-order');
 assert.equal(app.visible(app.nodes.get('orderEditTaxControl')),false);
 assert.equal(app.document.querySelectorAll('.orderEditPrice').length,0);
 app.api.setUnitPrice('NTW4519JW','1');app.api.setQuantity('NTW4519JW','2');
 assert.match(app.nodes.get('orderEditTotals').innerHTML,/\$497.25/);
 await app.api.saveEdit();
 assert.equal(app.requests[0].ivuRate,undefined);assert.equal(app.requests[0].items[0].unitPriceCents,undefined);
});

test('invalid manual amounts block saving and pricing changes get a distinct retry fingerprint',async()=>{
 const detail={...editableFixture(),managementOverride:true,editDeadline:null};
 const app=setup(undefined,{view:'master',detail:async()=>({order:detail}),edit:async()=>{throw Error('Connection interrupted')}});
 await app.api.ensure();await app.api.editFromMaster('own-order','one');
 for(const price of ['','0','-1','1.001','1000001']){
  app.api.setUnitPrice('NTW4519JW',price);await app.api.saveEdit();
  assert.match(app.nodes.get('orderEditStatus').textContent,/precio/);
 }
 app.api.setUnitPrice('NTW4519JW','225');
 for(const rate of ['','-1','100.001','10.5555']){
  app.nodes.get('orderEditTaxRate').value=rate;app.nodes.get('orderEditTaxRate').events.input();
  assert.match(app.nodes.get('orderEditTotals').textContent,/Revisa/);
  await app.api.saveEdit();assert.match(app.nodes.get('orderEditStatus').textContent,/IVU/);
 }
 assert.equal(app.requests.length,0);
 const setRate=value=>{app.nodes.get('orderEditTaxRate').value=value;app.nodes.get('orderEditTaxRate').events.input()};
 setRate('0');await app.api.saveEdit();
 const storageKey='session:lewar-order-edit:own-order',first=JSON.parse(app.storage.get(storageKey)).fingerprint;
 await app.api.saveEdit();assert.equal(JSON.parse(app.storage.get(storageKey)).fingerprint,first);
 app.api.setUnitPrice('NTW4519JW','226');await app.api.saveEdit();
 const second=JSON.parse(app.storage.get(storageKey)).fingerprint;assert.notEqual(second,first);
 setRate('10.5');await app.api.saveEdit();assert.notEqual(JSON.parse(app.storage.get(storageKey)).fingerprint,second);
 assert.equal(app.requests[0].ivuRate,0);
});

for(const mobile of [false,true]){
 test('a restored session exposes an independent catalog action and selects inline, mobile navigation: '+mobile,async()=>{
  const app=setup(undefined,{view:'catalog',mobile});
  await flush();
  const catalog=app.nodes.get('view-catalog'),button=app.nodes.get('staffCatalogOrderStart');
  const fields=app.nodes.get('staffOrderFields'),search=app.nodes.get('staffOrderSearch');
  assert.equal(app.contextRequests.length,1,'Loading the module initializes the existing session');
  assert.equal(button.parentElement,catalog,'The action is independent of the collapsible selector');
  assert.equal(app.visible(button),true);
  assert.equal(app.visible(fields),false);
  assert.equal(button.getAttribute('aria-expanded'),'false');
  assert.equal(app.api.canAdd(),false,'Selecting a client is still required');
  button.click();
  assert.equal(app.visible(fields),true);
  assert.equal(catalog.contains(fields),true);
  assert.equal(app.document.activeElement,search);
  assert.equal(button.getAttribute('aria-expanded'),'true');
  assert.deepEqual(app.nodes.get('staffOrderCustomer').children.map(option=>option.value),['','one','two']);
  app.choose('two');await flush();
  assert.equal(app.visible(catalog),true);
  assert.equal(app.visible(button),true);
  assert.equal(app.visible(fields),false);
  assert.match(app.nodes.get('staffCatalogOrderStatus').textContent,/Cliente Dos/);
  assert.equal((await app.api.fields('create')).customerId,'two');
  assert.equal(app.api.canAdd(),true);
  assert.deepEqual(app.navigations,[],'Opening and selecting must not navigate away from the catalog');
  assert.equal(app.requests.length,0,'Selecting a client must not submit an order');
 });
}

test('entering the catalog initializes staff options when the module loaded before login',async()=>{
 const app=setup(undefined,{currentKey:'guest'});
 await flush();assert.equal(app.contextRequests.length,0);
 app.context.currentKey='connected';app.context.showView('catalog');await flush();
 assert.equal(app.contextRequests.length,1);
 assert.equal(app.visible(app.nodes.get('staffCatalogOrderStart')),true);
 app.nodes.get('staffCatalogOrderStart').click();
 assert.equal(app.document.activeElement,app.nodes.get('staffOrderSearch'));
 assert.deepEqual(app.navigations,['catalog']);
});

test('a failed catalog authorization request shows an inline retry and recovers without navigation',async()=>{
 let attempts=0;
 const app=setup(async()=>{if(++attempts===1)throw Error('Conexión interrumpida');return structuredClone(staffContext)},{view:'catalog'});
 await flush();
 const retry=app.nodes.get('staffCatalogOrderRetry'),button=app.nodes.get('staffCatalogOrderStart');
 assert.equal(app.visible(retry),true);
 assert.equal(retry.disabled,false);
 assert.equal(app.visible(button),false);
 assert.match(app.nodes.get('staffCatalogOrderStatus').textContent,/Conexión interrumpida/);
 assert.equal(app.api.canAdd(),false);
 retry.click();await flush();
 assert.equal(attempts,2);
 assert.equal(app.visible(retry),false);
 assert.equal(app.visible(button),true);
 assert.doesNotMatch(app.nodes.get('staffCatalogOrderStatus').textContent,/Conexión interrumpida/);
 button.click();assert.equal(app.visible(app.nodes.get('staffOrderCustomer')),true);
 assert.deepEqual(app.navigations,[]);
});

test('staff without permission cannot expose or submit the customer order action',async()=>{
 const app=setup(async()=>({...structuredClone(staffContext),canCreateForCustomers:false,customers:[]}),{view:'catalog'});
 await flush();
 const button=app.nodes.get('staffCatalogOrderStart');
 assert.equal(app.visible(button),false);
 button.click();
 assert.equal(app.visible(app.nodes.get('staffOrderCustomer')),false);
 assert.equal(app.api.canAdd(),false);
 await assert.rejects(app.api.fields('create'),/no está habilitado/);
 assert.equal(app.nodes.get('sendOrderButton').disabled,true);
 assert.deepEqual(app.navigations,[]);
});

test('a shared company order stays blocked until town and requester are completed',async()=>{
 const company={...staffContext,customers:staffContext.customers.map(c=>({...c,requiresOrderDetails:true}))};
 const app=setup(async()=>company);await app.api.ensure();app.choose('one');app.context.cart={NTW4519JW:1};
 assert.equal(app.nodes.get('sendOrderButton').disabled,true);
 await app.context.placeOrder();assert.equal(app.requests.length,0);
 app.nodes.get('orderDeliveryTown').value='Mayagüez';app.nodes.get('orderDeliveryTown').events.input();
 assert.equal(app.nodes.get('sendOrderButton').disabled,true);
 app.nodes.get('orderOrderedBy').value='María Pérez';app.nodes.get('orderOrderedBy').events.input();
 assert.equal(app.nodes.get('sendOrderButton').disabled,false);
 await app.context.placeOrder();assert.equal(app.requests[0].deliveryTown,'Mayagüez');assert.equal(app.requests[0].orderedBy,'María Pérez');
 assert.match(app.confirmations[0],/Pueblo de entrega: Mayagüez/);assert.match(app.confirmations[0],/Solicitada por: María Pérez/);
 assert.equal(app.nodes.get('orderOrderedBy').value,'');
});

test('the private pending catalog hides general products for clients and staff and prevents ordering',async()=>{
 for(const actorType of ['client','staff']){
  const company={id:'one',name:'Me Salvé',requiresOrderDetails:true,catalogPending:true};
  const context=actorType==='staff'?{...staffContext,customers:[company,staffContext.customers[1]]}:{actorType,canCreateForCustomers:false,customer:company};
  const app=setup(async()=>context,{view:'catalog'});await app.api.ensure();if(actorType==='staff')app.choose('one');
  assert.match(app.nodes.get('catalogGrid').innerHTML,/lista oficial/);assert.equal(app.api.canAdd(),false);
  assert.equal(app.nodes.get('sendOrderButton').disabled,true);
  app.context.cart={NTW4519JW:1};await app.context.placeOrder();assert.equal(app.requests.length,0);
  await assert.rejects(app.api.fields('create'),/lista oficial/);
  if(actorType==='staff'){
   app.choose('two');assert.equal(app.api.canAdd(),true);assert.equal(app.nodes.get('catalogGrid').textContent,'Catálogo general');
  }
 }
});

test('editing a company order retains its delivery and requester and refuses a blank requester',async()=>{
 const detail={...editableFixture(),managementOverride:true,editDeadline:null,requiresOrderDetails:true,deliveryTown:'Ponce',orderedBy:'Ana Torres'};
 const app=setup(undefined,{view:'master',detail:async()=>({order:detail}),edit:async()=>({saved:true})});
 app.context.LewarMaster={refreshOrders:async()=>{}};await app.api.ensure();await app.api.editFromMaster('own-order','one');
 assert.equal(app.nodes.get('orderEditDelivery').hidden,false);assert.equal(app.nodes.get('orderEditTown').value,'Ponce');
 app.nodes.get('orderEditOrderedBy').value='';await app.api.saveEdit();assert.equal(app.requests.length,0);
 app.nodes.get('orderEditTown').value='Aguadilla';app.nodes.get('orderEditOrderedBy').value='Luis Rivera';await app.api.saveEdit();
 assert.equal(app.requests[0].deliveryTown,'Aguadilla');assert.equal(app.requests[0].orderedBy,'Luis Rivera');
});

const privateProducts=()=>[
 {sku:'NTW4519JW',brand:'TEST',category:'WASHERS',description:'Private washer',saleCents:20123,sourceEdition:'Test edition'},
 {sku:'PRIVATE-ONLY',brand:'TEST',category:'MICROWAVE',description:'Private microwave',saleCents:32100,sourceEdition:'Test edition'},
 {sku:'WEDTEST',brand:'TEST',category:'DRYERS',saleCents:null}
];
test('private clients see only their catalog and fixed prices, including models absent from the general catalog',async()=>{
 const customer={id:'one',name:'Private company',requiresOrderDetails:true,catalogPrivate:true};
 const app=setup(async()=>({actorType:'client',canCreateForCustomers:false,customer}),{view:'catalog',catalog:async()=>({customerId:'one',catalogPrivate:true,products:privateProducts()})});
 await app.api.ensure();
 assert.equal(app.api.cartKey(),'lewarCart:client:one');
 assert.equal(app.context.divisionProducts().map(p=>p.sku).join(','),'NTW4519JW,PRIVATE-ONLY,WEDTEST');
 for(const quantity of [1,3,6])assert.equal(app.context.unitPriceFor({sku:'NTW4519JW'},quantity),201.23);
 assert.equal(app.context.clientPrice({sku:'NTW4519JW'}),201.23);assert.equal(app.context.activePromo('NTW4519JW'),null);
 assert.equal(app.context.initialPurchaseQuantity({sku:'NTW4519JW'}),1);assert.equal(app.context.volumePriceNotice({sku:'NTW4519JW'}),'');
 assert.equal(app.context.addQuantity('WEDTEST',1),false);assert.equal(app.context.addQuantity('NOT-LISTED',1),false);
 assert.equal(app.context.addQuantity('PRIVATE-ONLY',2),true);assert.equal(app.context.cart['PRIVATE-ONLY'],2);
 app.api.reset();assert.equal(app.context.ALL_PRODUCTS.some(p=>p.sku==='PRIVATE-ONLY'),false);
 assert.equal(app.context.unitPriceFor({sku:'NTW4519JW'},6),400);
});

test('staff selection applies private prices and restores the general catalog on customer change',async()=>{
 const customer={...staffContext.customers[0],catalogPrivate:true};
 const app=setup(async()=>({...staffContext,customers:[customer,staffContext.customers[1]]}),{view:'catalog',catalog:async()=>({customerId:'one',catalogPrivate:true,products:privateProducts()})});
 await app.api.ensure();app.choose('one');await flush();
 assert.equal(app.context.unitPriceFor({sku:'NTW4519JW'},6),201.23);
 app.context.addQuantity('PRIVATE-ONLY',1);app.context.saveCart();
 app.choose('two');assert.equal(app.context.unitPriceFor({sku:'NTW4519JW'},6),400);
 assert.equal(app.context.ALL_PRODUCTS.some(p=>p.sku==='PRIVATE-ONLY'),false);
 app.choose('one');await flush();assert.equal(app.context.cart['PRIVATE-ONLY'],1);
});

test('private catalog failures stay blocked and a retry loads the approved data',async()=>{
 let attempts=0;const customer={id:'one',name:'Private company',catalogPrivate:true};
 const app=setup(async()=>({actorType:'client',customer}),{view:'catalog',catalog:async()=>{if(++attempts===1)throw Error('Catalog unavailable');return{customerId:'one',catalogPrivate:true,products:privateProducts()}}});
 await app.api.ensure();assert.equal(app.api.canAdd(),false);assert.equal(app.nodes.get('sendOrderButton').disabled,true);
 assert.equal(app.visible(app.nodes.get('staffCatalogOrderRetry')),true);
 app.nodes.get('staffCatalogOrderRetry').click();await flush();
 assert.equal(attempts,2);assert.equal(app.api.canAdd(),true);assert.equal(app.context.unitPriceFor({sku:'NTW4519JW'},3),201.23);
});

test('a delayed private catalog cannot leak into another customer selection',async()=>{
 let resolve;const pending=new Promise(done=>{resolve=done});
 const app=setup(async()=>({...staffContext,customers:[{...staffContext.customers[0],catalogPrivate:true},staffContext.customers[1]]}),{catalog:async()=>pending});
 await app.api.ensure();app.choose('one');app.choose('two');
 resolve({customerId:'one',catalogPrivate:true,products:privateProducts()});await flush();
 assert.equal(app.api.customerName(),'Cliente Dos');assert.equal(app.context.unitPriceFor({sku:'NTW4519JW'},1),400);
 assert.equal(app.context.ALL_PRODUCTS.some(p=>p.sku==='PRIVATE-ONLY'),false);
});

test('master editing uses the order catalog even when a general customer is currently selected',async()=>{
 const detail={...editableFixture(),managementOverride:true,editDeadline:null,catalogPrivate:true,catalogProducts:privateProducts()};
 const app=setup(undefined,{view:'master',detail:async()=>({order:detail}),edit:async()=>({saved:true})});
 app.context.LewarMaster={refreshOrders:async()=>{}};await app.api.ensure();app.choose('two');await app.api.editFromMaster('own-order','one');
 assert.deepEqual(app.nodes.get('orderEditModel').children.map(p=>p.value),['PRIVATE-ONLY']);
 app.nodes.get('orderEditModel').value='PRIVATE-ONLY';app.nodes.get('orderEditAdd').click();await app.api.saveEdit();
 assert.equal(app.requests[0].items[1].sku,'PRIVATE-ONLY');assert.equal(app.requests[0].items[1].unitPriceCents,32100);
});

