(function () {
  'use strict';
  if(window.LewarStaffOrders)return;
  const bar=document.createElement('div');
  bar.className='staffOrderBar';bar.hidden=true;
  bar.innerHTML='<h2>Crear orden para un cliente</h2><p id="staffOrderAuthor"></p><div class="staffOrderFields"><label>Buscar cliente<input id="staffOrderSearch" type="search" placeholder="Nombre o código de cliente" autocomplete="off"></label><label>Cliente de la orden<select id="staffOrderCustomer"><option value="">Selecciona un cliente</option></select></label></div><p id="staffOrderSelected" class="staffOrderSelected" role="status" aria-live="polite"></p>';
  const main=document.querySelector('main.content');
  main.insertBefore(bar,document.getElementById('view-home'));
  const catalog=document.getElementById('view-catalog');
  const startOrder=document.createElement('button');
  startOrder.id='staffCatalogOrderStart';
  startOrder.type='button';startOrder.className='staffCatalogOrderButton';startOrder.hidden=true;
  startOrder.textContent='Crear orden a cliente';
  startOrder.setAttribute('aria-controls','staffOrderFields');
  startOrder.setAttribute('aria-expanded','false');
  bar.querySelector('.staffOrderFields').id='staffOrderFields';
  const catalogStatus=document.createElement('p');
  catalogStatus.id='staffCatalogOrderStatus';catalogStatus.hidden=true;
  catalogStatus.setAttribute('role','status');catalogStatus.setAttribute('aria-live','polite');
  const retryContext=document.createElement('button');
  retryContext.id='staffCatalogOrderRetry';retryContext.type='button';retryContext.className='secondary';
  retryContext.textContent='Reintentar opciones de orden';retryContext.hidden=true;
  const catalogHeader=catalog.querySelector('.catalogHeader');
  catalog.insertBefore(startOrder,catalogHeader?catalogHeader.nextSibling:catalog.firstChild);
  catalog.insertBefore(catalogStatus,startOrder.nextSibling);
  catalog.insertBefore(retryContext,catalogStatus.nextSibling);
  const officeNotice='Tienes 15 minutos desde el envío de la orden para hacer cambios. Luego, llama a la oficina al <a href="tel:+17876909715">787-690-9715</a>.';
  const manageSection=document.createElement('section');manageSection.id='view-manageOrders';manageSection.className='hidden';
  manageSection.innerHTML='<div class="sectionHead"><h2>Gestionar órdenes</h2><button type="button" class="secondary" onclick="refreshServerOrders()">Actualizar</button></div><p class="orderChangeNotice">'+officeNotice+'</p><div id="orderEditPanel" class="panel orderEditPanel" hidden><h3 id="orderEditTitle"></h3><p id="orderEditClock" role="status" aria-live="polite"></p><div id="orderEditRows"></div><div class="orderEditAdd"><label>Buscar modelo<input id="orderEditSearch" type="search" placeholder="Modelo o descripción"></label><label>Modelo<select id="orderEditModel"></select></label><button id="orderEditAdd" type="button" class="secondary">Añadir modelo</button></div><div id="orderEditDelivery" class="companyOrderFields" hidden><p>Pueblo y solicitante son obligatorios para esta cuenta general.</p><label>Pueblo de entrega<input id="orderEditTown" type="text" maxlength="80" autocomplete="address-level2"></label><label>Nombre de quien hace la orden<input id="orderEditOrderedBy" type="text" maxlength="120" autocomplete="name"></label></div><label class="orderEditNotes">Notas de la orden<textarea id="orderEditNote" maxlength="800"></textarea></label><label id="orderEditTaxControl" class="orderEditTaxControl" hidden>IVU (%) de la orden<input id="orderEditTaxRate" type="number" min="0" max="100" step="0.001" inputmode="decimal"></label><div id="orderEditTotals" class="orderEditTotals"></div><p class="lead">Al guardar se validarán precios y existencias y se enviará la versión actualizada a Lewar.</p><div class="orderEditButtons"><button type="button" id="orderEditClose" class="secondary">Cerrar edición</button><button type="button" id="orderEditSave" class="primary">Guardar cambios</button></div><p id="orderEditStatus" role="status" aria-live="polite"></p></div><div id="manageOrdersWrap" class="panel"></div>';
  main.appendChild(manageSection);
  const manageNav=document.createElement('button');manageNav.type='button';manageNav.className='nav';manageNav.dataset.view='manageOrders';manageNav.textContent='Gestionar órdenes';
  manageNav.onclick=()=>showView('manageOrders',manageNav);
  const existingOrdersNav=document.querySelector('.sidebar .nav[data-view="orders"]');
  if(existingOrdersNav?.insertAdjacentElement)existingOrdersNav.insertAdjacentElement('afterend',manageNav);
  else document.querySelector('.sidebar')?.appendChild(manageNav);
  const mobileManage=document.createElement('button');mobileManage.type='button';mobileManage.className='secondary';mobileManage.textContent='Gestionar órdenes';mobileManage.style.minHeight='44px';
  mobileManage.onclick=()=>showView('manageOrders');document.querySelector('.mobileAccountLink > div')?.appendChild(mobileManage);
  const notice=document.createElement('p');notice.className='orderChangeNotice';notice.innerHTML=officeNotice;
  document.getElementById('view-orders')?.insertBefore(notice,document.getElementById('view-orders').firstChild);
  const select=document.getElementById('staffOrderCustomer');
  const search=document.getElementById('staffOrderSearch');
  startOrder.addEventListener('click',()=>{
    if(!context?.canCreateForCustomers||busy)return;
    selectorOpen=true;update();search.focus();
  });
  retryContext.addEventListener('click',()=>{(currentRules()?.catalogPrivate?refreshPrivateCatalog():ensure()).catch(()=>{});});
  const message=document.getElementById('staffOrderSelected');
  let context=null,selected=null,contextToken='',loading=null,busy=false,revision=0,historyVersion=0,editing=null,serverOffset=0;
  let privateRequest=0,privateState={customerId:null,products:[],loading:false,error:''};
  let selectorOpen=false,contextError='';
  const node=id=>document.getElementById(id);
  const deliveryFields=document.createElement('div');deliveryFields.className='companyOrderFields';deliveryFields.hidden=true;
  deliveryFields.innerHTML='<p>Completa estos datos para enviar la orden de esta cuenta general.</p><label>Pueblo de entrega<input id="orderDeliveryTown" type="text" maxlength="80" autocomplete="address-level2" placeholder="Ej. Mayagüez"></label><label>Nombre de quien hace la orden<input id="orderOrderedBy" type="text" maxlength="120" autocomplete="name" placeholder="Nombre y apellido"></label><p id="companyOrderStatus" role="status" aria-live="polite"></p>';
  node('view-cart').insertBefore(deliveryFields,node('view-cart').firstChild);
  const pendingCatalogMessage='El catálogo exclusivo de Me Salvé está pendiente de su lista oficial de productos y precios. Las órdenes estarán disponibles cuando se publique esa lista.';
  function currentRules(){return context?.actorType==='staff'?selected:context?.customer;}
  function privateReady(){return currentRules()?.catalogPrivate&&privateState.customerId===currentRules().id&&!privateState.loading&&!privateState.error&&privateState.products.length>0;}
  function privateProduct(sku){return privateReady()?privateState.products.find(p=>p.sku===sku):null;}
  function clearPrivateAdditions(){for(let i=ALL_PRODUCTS.length-1;i>=0;i--)if(ALL_PRODUCTS[i]._lewarPrivateOnly)ALL_PRODUCTS.splice(i,1);}
  async function refreshPrivateCatalog(){
    const request=++privateRequest,rules=currentRules(),version=revision;
    clearPrivateAdditions();privateState={customerId:rules?.id||null,products:[],loading:!!rules?.catalogPrivate,error:''};update();
    if(!rules?.catalogPrivate)return;
    try{
      const result=await originalApi('customerCatalog',{customerId:rules.id});
      if(request!==privateRequest||version!==revision||rules.id!==currentRules()?.id)return;
      if(result.customerId!==rules.id||!result.catalogPrivate||!Array.isArray(result.products)||!result.products.length)throw Error('Catálogo exclusivo no disponible.');
      privateState.products=result.products.map(row=>({...row,name:row.description||'',capacity:row.description||'',division:'large',
        image:ALL_PRODUCTS.find(p=>p.sku===row.sku)?.image,sourceCatalog:'Catálogo exclusivo del cliente'}));
      for(const p of privateState.products)if(!ALL_PRODUCTS.some(item=>item.sku===p.sku))ALL_PRODUCTS.push({...p,_lewarPrivateOnly:true});
      if(typeof currentDivision!=='undefined')currentDivision='large';
    }catch(error){if(request===privateRequest&&version===revision)privateState.error=error.message||'No se pudo cargar el catálogo exclusivo.';}
    finally{if(request===privateRequest&&version===revision){privateState.loading=false;loadCart();update();window.buildFilters?.();window.renderCatalog?.();}}
  }
  function deliveryText(value,max){const text=String(value||'').normalize('NFKC').replace(/\s+/g,' ').trim();return text.length>=2&&text.length<=max&&/[\p{L}]/u.test(text)?text:null;}
  function deliveryValues(edit=false){
    const required=edit?editing?.requiresOrderDetails:currentRules()?.requiresOrderDetails;
    if(!required)return {};
    const deliveryTown=deliveryText(node(edit?'orderEditTown':'orderDeliveryTown').value,80),orderedBy=deliveryText(node(edit?'orderEditOrderedBy':'orderOrderedBy').value,120);
    if(!deliveryTown)throw Error('Completa el pueblo de entrega.');
    if(!orderedBy)throw Error('Completa el nombre de quien hace la orden.');
    return {deliveryTown,orderedBy};
  }
  function closeEditor(){editing=null;node('orderEditPanel').hidden=true;node('orderEditStatus').textContent='';}

  function cartKey(){
    return context?.canCreateForCustomers?'lewarCart:staff:'+context.staff.id+':'+(selected?.id||'unselected'):
      currentRules()?.catalogPrivate?'lewarCart:client:'+currentRules().id:'lewarCart';
  }
  function loadCart(){
    let saved={};try{saved=JSON.parse(localStorage.getItem(cartKey())||'{}')}catch{}
    if(currentRules()?.catalogPending||currentRules()?.catalogPrivate&&!privateReady())saved={};
    cart=Object.fromEntries(Object.entries(saved&&typeof saved==='object'?saved:{}).filter(([sku,qty])=>
      Number.isSafeInteger(qty)&&qty>0&&qty<=99&&ALL_PRODUCTS.some(p=>p.sku===sku)&&(!currentRules()?.catalogPrivate||privateProduct(sku)?.saleCents>0)));
    updateCartBubble();renderCart();
  }
  function update(){
    const mayCreate=context?.canCreateForCustomers===true;
    const rules=currentRules(),catalogPending=rules?.catalogPending===true;
    const privateBlocked=rules?.catalogPrivate&&!privateReady();
    main.classList.toggle('companyCatalogPending',catalogPending);
    main.classList.toggle('privateCustomerCatalog',rules?.catalogPrivate===true);
    deliveryFields.hidden=!rules?.requiresOrderDetails||catalogPending;
    for(const id of ['orderDeliveryTown','orderOrderedBy']){node(id).required=!!rules?.requiresOrderDetails;node(id).disabled=busy;}
    let deliveryComplete=true;try{deliveryValues();node('companyOrderStatus').textContent='';}catch(error){deliveryComplete=false;node('companyOrderStatus').textContent=error.message;}
    const inCatalog=!catalog.classList.contains('hidden');
    const destination=inCatalog?catalog:main;
    if(bar.parentElement!==destination){
      destination.insertBefore(bar,inCatalog?retryContext.nextSibling:document.getElementById('view-home'));
    }
    bar.hidden=!mayCreate||(inCatalog&&!selectorOpen);
    startOrder.hidden=!mayCreate;
    startOrder.setAttribute('aria-expanded',String(mayCreate&&inCatalog&&selectorOpen));
    startOrder.disabled=busy;
    catalogStatus.hidden=currentKey!=='connected'||(!mayCreate&&!loading&&!contextError&&!catalogPending&&!rules?.catalogPrivate);
    retryContext.hidden=currentKey!=='connected'||!contextError&&!privateState.error;
    retryContext.disabled=!!loading||privateState.loading;
    catalogStatus.textContent=rules?.catalogPrivate?(privateState.loading?'Cargando catálogo exclusivo.':privateState.error||'Catálogo exclusivo de '+rules.name+' · '+privateState.products.length+' modelos.'):
      catalogPending?'Me Salvé · Catálogo exclusivo pendiente.':contextError?'No se pudieron cargar las opciones de orden. '+contextError:
      loading&&!context?'Cargando opciones de orden…':
      selected?'Orden para: '+selected.name+(selected.clientCode?' · '+selected.clientCode:'')+'. Añade productos del catálogo y revisa el carrito.':
      'Pulsa el botón, selecciona el cliente y añade productos de este catálogo.';
    select.disabled=busy;search.disabled=busy;
    if(!bar.hidden){
      document.getElementById('staffOrderAuthor').textContent='Preparada por: '+context.staff.name+'. Selecciona el cliente antes de añadir productos.';
      message.textContent=selected?'Orden para: '+selected.name+(selected.clientCode?' · '+selected.clientCode:''):'Selecciona un cliente para preparar su orden. Cada cliente tiene su propio carrito.';
    }
    const send=document.getElementById('sendOrderButton');
    if(send)send.disabled=busy||!context||catalogPending||privateBlocked||!deliveryComplete||(context.actorType==='staff'&&(!context.canCreateForCustomers||!selected));
    const mayManage=context?.actorType==='client'||context?.canCancelOwnOrders===true;
    for(const button of [manageNav,mobileManage])button.style.display=mayManage?'':'none';
    for(const control of node('orderEditPanel').querySelectorAll('input,select,textarea,button'))control.disabled=busy;
    updateEditorClock();
  }
  function options(){
    const term=search.value.trim().toLocaleLowerCase();
    const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent='Selecciona un cliente';
    select.replaceChildren(placeholder);
    for(const c of context?.customers||[]){
      if(c.id!==selected?.id&&term&&!(c.name+' '+c.clientCode).toLocaleLowerCase().includes(term))continue;
      const option=document.createElement('option');option.value=c.id;option.textContent=c.name+(c.clientCode?' · '+c.clientCode:'');select.appendChild(option);
    }
    select.value=selected?.id||'';
  }
  function reset(){
    privateRequest++;clearPrivateAdditions();privateState={customerId:null,products:[],loading:false,error:''};
    revision++;context=null;selected=null;contextToken='';loading=null;busy=false;
    selectorOpen=false;contextError='';
    search.value='';select.replaceChildren();bar.hidden=true;
    node('orderDeliveryTown').value='';node('orderOrderedBy').value='';
    closeEditor();historyVersion++;orders=[];cart={};updateCartBubble();renderOrders();renderCart();update();
  }
  async function ensure(){
    const token=lewarOrderSession().sessionToken;
    if(context&&contextToken===token)return context;
    if(loading&&contextToken===token)return loading;
    if(contextToken!==token){context=null;selected=null;selectorOpen=false;}
    contextToken=token;const version=++revision;
    contextError='';
    const request=lewarOrderApi('orderContext').then(async value=>{
      if(version!==revision||token!==lewarOrderSession().sessionToken)throw Error('La sesión cambió. Vuelve a seleccionar el cliente.');
      context=value;selected=null;options();await refreshPrivateCatalog();
      if(version!==revision||token!==lewarOrderSession().sessionToken)throw Error('La sesión cambió.');
      loadCart();update();window.renderCatalog?.();
      if((currentRules()?.catalogPending||currentRules()?.catalogPrivate)&&!node('view-home').classList.contains('hidden'))window.showView('catalog');
      return context;
    }).catch(error=>{
      if(version===revision&&token===lewarOrderSession().sessionToken){contextError=error.message||'Vuelve a intentarlo.';update();}
      throw error;
    });
    loading=request;update();
    try{return await request;}finally{if(loading===request){loading=null;update();}}
  }
  async function fields(action){
    if(!['create','list','pdf','cancel','detail','edit'].includes(action))return {};
    const state=await ensure();
    if(['create','edit'].includes(action)&&currentRules()?.catalogPending)throw Error(pendingCatalogMessage);
    if(['create','edit'].includes(action)&&currentRules()?.catalogPrivate&&!privateReady())throw Error(privateState.error||'Espera a que cargue el catálogo exclusivo.');
    if(state.actorType!=='staff')return {};
    if(!state.canCreateForCustomers)throw Error('Tu acceso no está habilitado para crear órdenes a nombre de clientes.');
    if(!selected)throw Error('Selecciona el cliente de la orden en la parte superior del portal.');
    return {customerId:selected.id};
  }
  select.addEventListener('change',()=>{
    if(busy){select.value=selected?.id||'';return;}
    saveCart();selected=context.customers.find(c=>c.id===select.value)||null;
    selectorOpen=!selected;
    closeEditor();loadCart();orders=[];historyVersion++;renderOrders();
    for(const id of ['orderNotes','customerConfirmationEmail']){const node=document.getElementById(id);if(node)node.value='';}
    node('orderDeliveryTown').value='';node('orderOrderedBy').value='';
    const consent=document.getElementById('customerEmailConsent');if(consent)consent.checked=false;
    refreshPrivateCatalog().catch(()=>{});loadCart();update();window.buildFilters?.();window.renderCatalog?.();
    if((selected?.catalogPrivate||selected?.catalogPending)&&catalog.classList.contains('hidden'))window.showView('catalog');
    document.getElementById('ordersStatus').textContent=selected?'Órdenes de '+selected.name+'.':'Selecciona un cliente para consultar sus órdenes.';
    if(selected)refreshServerOrders();
  });
  search.addEventListener('input',options);
  function canAdd(){
    if(currentRules()?.catalogPending){alert(pendingCatalogMessage);return false;}
    if(currentRules()?.catalogPrivate&&!privateReady()){alert(privateState.error||'Espera a que cargue el catálogo exclusivo.');return false;}
    if(context&&(context.actorType!=='staff'||(context.canCreateForCustomers&&selected))&&!busy)return true;
    alert(busy?'Espera a que termine el envío de la orden.':'Selecciona primero el cliente de la orden.');return false;
  }
  window.LewarStaffOrders={fields,cartKey,reset,ensure,canAdd,customerName:()=>selected?.name||'',setBusy:value=>{busy=value;update();}};

  // Install the same order flow for the hosted page and the custom-domain HTML.
  const originalApi=window.lewarOrderApi,originalAdd=window.addQuantity;
  const originalView=window.showView,originalCart=window.renderCart;
  const originalCatalog=window.renderCatalog;
  const originalDivision=window.divisionProducts,originalUnitPrice=window.unitPriceFor,originalClientPrice=window.clientPrice;
  const originalPromo=window.activePromo,originalVolumeNotice=window.volumePriceNotice,originalInitialQuantity=window.initialPurchaseQuantity;
  const originalDescription=window.desc,originalOpenProduct=window.openProduct;
  window.divisionProducts=function(){return currentRules()?.catalogPrivate?(privateReady()?privateState.products.filter(p=>typeof currentDivision==='undefined'||p.division===currentDivision):[]):(originalDivision?.apply(this,arguments)||[]).filter(p=>!p._lewarPrivateOnly);};
  window.unitPriceFor=function(p,quantity){return currentRules()?.catalogPrivate?(privateProduct(p.sku)?.saleCents||0)/100:originalUnitPrice?.call(this,p,quantity);};
  window.clientPrice=function(p){return currentRules()?.catalogPrivate?(privateProduct(p.sku)?.saleCents||0)/100:originalClientPrice?.apply(this,arguments);};
  window.activePromo=function(){return currentRules()?.catalogPrivate?null:originalPromo?.apply(this,arguments);};
  window.volumePriceNotice=function(){return currentRules()?.catalogPrivate?'':originalVolumeNotice?.apply(this,arguments)||'';};
  window.initialPurchaseQuantity=function(){return currentRules()?.catalogPrivate?1:originalInitialQuantity?.apply(this,arguments)||1;};
  window.desc=function(p){return currentRules()?.catalogPrivate?(privateProduct(p.sku)?.description||originalDescription?.call(this,p)||p.sku):originalDescription?.apply(this,arguments);};
  window.openProduct=function(sku){if(currentRules()?.catalogPrivate&&!privateProduct(sku))return;return originalOpenProduct?.apply(this,arguments);};
  window.renderCatalog=function(){
    if(currentRules()?.catalogPending){
      const grid=node('catalogGrid');if(grid)grid.innerHTML='<p class="orderChangeNotice">'+pendingCatalogMessage+'</p>';
      const source=node('catalogSourceNote');if(source)source.textContent='Catálogo exclusivo de Me Salvé · pendiente de lista oficial.';
      return;
    }
    if(currentRules()?.catalogPrivate&&!privateReady()){
      const grid=node('catalogGrid');if(grid)grid.innerHTML='<p class="orderChangeNotice">'+esc(privateState.error||'Cargando catálogo exclusivo.')+'</p>';return;
    }
    const result=originalCatalog?.apply(this,arguments);
    if(currentRules()?.catalogPrivate){const source=node('catalogSourceNote');if(source)source.textContent='Catálogo exclusivo de '+currentRules().name+' · '+privateState.products.length+' modelos · '+(privateState.products[0]?.sourceEdition||'Precios oficiales');}
    return result;
  };
  window.showView=function(view,button){
    if(currentRules()?.catalogPending&&['home','promos','promotions','favorites','detail'].includes(view)||currentRules()?.catalogPrivate&&['home','promos','promotions','favorites'].includes(view))view='catalog';
    if(view==='manageOrders'&&!(context?.actorType==='client'||context?.canCancelOwnOrders===true))return;
    originalView(view,button);
    update();
    if(view==='catalog'&&currentKey==='connected')ensure().catch(()=>{});
    if(view==='manageOrders'){window.renderOrders();window.refreshServerOrders();}
  };
  // The custom-domain HTML loads this shared flow too.
  window.renderCart=function(){
    const result=originalCart();
    for(const row of node('cartTotals').querySelectorAll('.discount'))row.remove();
    return result;
  };
  for(const id of ['orderDeliveryTown','orderOrderedBy'])node(id).addEventListener('input',update);
  window.lewarOrderApi=async (action,provided={})=>originalApi(action,{...provided,...await fields(action)});
  window.saveCart=()=>localStorage.setItem(cartKey(),JSON.stringify(cart));
  window.addQuantity=(sku,quantity)=>{
    if(!canAdd())return false;
    if(currentRules()?.catalogPrivate&&!(privateProduct(sku)?.saleCents>0)){alert('Este modelo no tiene un precio aprobado en tu catálogo.');return false;}
    return originalAdd(sku,quantity);
  };
  window.renderOrders=function(){
    const wraps=[node('ordersWrap'),node('manageOrdersWrap')];
    if(!orders.length){for(const wrap of wraps)wrap.innerHTML='<div class="empty">Todavía no hay órdenes registradas para esta cuenta.</div>';return;}
    const table='<table class="orderTable"><thead><tr><th># Orden</th><th>Fecha</th><th>Estado</th><th>Total</th><th>Documento</th><th>Acciones</th></tr></thead><tbody>'+
      orders.map(order=>'<tr><td><b>'+esc(order.id)+'</b>'+(order.deliveryTown?'<small class="orderFulfillment">Entrega: '+esc(order.deliveryTown)+'<br>Solicitante: '+esc(order.orderedBy)+'</small>':'')+'</td><td>'+esc(order.date)+'</td><td><span class="status '+statusClass(order.status)+'">'+esc(order.status)+'</span></td><td><b>'+money(order.total)+'</b></td><td>'+
        (order.serverId?'<button class="pdfBtn" data-order-id="'+esc(order.serverId)+'" onclick="downloadOrderPdf(this.dataset.orderId)">Descargar PDF</button>':'')+'</td><td>'+
        (order.canEdit&&deadlineOpen(order)?'<button type="button" class="editOrderBtn" data-order-id="'+esc(order.serverId)+'" onclick="LewarStaffOrders.edit(this.dataset.orderId)"'+(busy?' disabled':'')+'>Editar orden</button>':'')+
        (order.canCancel&&deadlineOpen(order)?'<button type="button" class="cancelOrderBtn" data-order-id="'+esc(order.serverId)+'" onclick="LewarStaffOrders.cancel(this.dataset.orderId)"'+(busy?' disabled':'')+'>Cancelar orden</button>':'')+
        (order.status!=='Cancelada'&&!deadlineOpen(order)?'<span class="orderWindowClosed">Plazo finalizado. <a href="tel:+17876909715">787-690-9715</a></span>':'')+'</td></tr>').join('')+'</tbody></table>';
    for(const wrap of wraps)wrap.innerHTML=table;
  };
  function deadlineOpen(order){return !order.editDeadline||Date.parse(order.editDeadline)>Date.now()+serverOffset;}
  async function cancelOrder(id){
    if(busy||lewarOrderSending||currentKey!=='connected')return;
    const order=orders.find(item=>item.serverId===id);
    if(!order?.canCancel||!deadlineOpen(order))return;
    if(!confirm('¿Cancelar la orden '+order.id+' para '+(selected?.name||'este cliente')+'?\n\nLa orden quedará marcada como cancelada y se conservará en el historial.'))return;
    const version=revision;
    busy=true;update();window.renderOrders();
    try{
      const pendingKey='lewar-cancel:'+id;
      let changeKey=sessionStorage.getItem(pendingKey);
      if(!changeKey){changeKey=crypto.randomUUID();sessionStorage.setItem(pendingKey,changeKey);}
      const result=await window.lewarOrderApi('cancel',{orderId:id,changeKey});
      if(version!==revision||currentKey!=='connected')return;
      if(!result.cancelled)throw Error('No se pudo confirmar la cancelación.');
      sessionStorage.removeItem(pendingKey);
      order.status='Cancelada';order.canCancel=false;window.renderOrders();
      document.getElementById('ordersStatus').textContent='Orden '+order.id+' cancelada.';
      await window.refreshServerOrders();
    }catch(error){
      if(version===revision&&currentKey==='connected')alert('No se pudo cancelar la orden: '+error.message);
    }finally{
      if(version===revision){busy=false;update();window.renderOrders();}
    }
  }
  window.LewarStaffOrders.cancel=cancelOrder;
  window.refreshServerOrders=async function(){
    if(currentKey!=='connected')return;
    const version=++historyVersion;
    try{
      const result=await window.lewarOrderApi('list');
      if(currentKey!=='connected'||version!==historyVersion)return;
      if(Number.isFinite(Date.parse(result.serverTime)))serverOffset=Date.parse(result.serverTime)-Date.now();
      orders=result.orders.map(row=>({id:row.reference,serverId:row.id,
        date:new Date(row.createdAt).toLocaleDateString('es-PR',{timeZone:'America/Puerto_Rico'}),
        status:row.status==='cancelled'?'Cancelada':'Pendiente de facturar',canCancel:row.canCancel===true,canEdit:row.canEdit===true,
        editDeadline:row.editDeadline,revision:row.revision,
        deliveryTown:row.deliveryTown,orderedBy:row.orderedBy,
        emailStatus:row.emailStatus,agingSyncStatus:row.agingSyncStatus||'pending',total:row.totalCents/100}));
      renderOrders();
      document.getElementById('ordersStatus').textContent=selected?'Órdenes de '+selected.name+'.':'Historial de órdenes recibidas y canceladas.';
    }catch(error){
      if(version===historyVersion)document.getElementById('ordersStatus').textContent=error.message;
    }
  };
  function updateEditorClock(){
    if(!editing)return;
    if(editing.managementOverride){
      node('orderEditClock').textContent='Edición de administración: disponible mientras la orden esté pendiente de facturar.';
      node('orderEditSave').disabled=busy;return;
    }
    const remaining=Math.max(0,Date.parse(editing.editDeadline)-Date.now()-serverOffset);
    const seconds=Math.ceil(remaining/1000);
    node('orderEditClock').textContent=remaining>0?'Tiempo para guardar cambios: '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'):
      'El plazo de 15 minutos terminó. Llama a la oficina al 787-690-9715.';
    node('orderEditSave').disabled=busy||remaining<=0;
  }
  function editModelOptions(){
    const q=node('orderEditSearch').value.trim().toLocaleLowerCase();
    const candidates=editorProducts().filter(p=>(!editing?.catalogPrivate||p.saleCents>0)&&!editing?.lines.some(line=>line.sku===p.sku)&&
      (!q||[p.sku,p.name,p.description,p.brand,p.category].join(' ').toLocaleLowerCase().includes(q))).sort((a,b)=>a.sku.localeCompare(b.sku));
    const select=node('orderEditModel');select.replaceChildren();
    for(const p of candidates){const option=document.createElement('option');option.value=p.sku;option.textContent=p.sku+(p.name||p.description?' · '+(p.name||p.description):'');select.appendChild(option);}
  }
  function editorProducts(){return editing?.catalogPrivate?editing.catalogProducts||[]:ALL_PRODUCTS;}
  function editorPrice(p,quantity){return editing?.catalogPrivate?p?.saleCents:p?Math.round(unitPriceFor(p,quantity)*100):null;}
  function editTotals(){
    if(!editing)return {subtotal:0,ivu:0,total:0};
    const rate=editing.ivuRate;
    const validRate=Number.isFinite(rate)&&rate>=0&&rate<=100&&Math.abs(rate-Math.round(rate*1000)/1000)<1e-9;
    let valid=validRate;
    const cents=editing.lines.reduce((sum,line)=>{
      const p=editorProducts().find(item=>item.sku===line.sku);
      const price=editing.managementOverride||line.manual_price?line.unit_cents:p?editorPrice(p,line.quantity):line.unit_cents;
      if(!Number.isSafeInteger(line.quantity)||line.quantity<1||line.quantity>99||!Number.isSafeInteger(price)||price<1||price>100000000){valid=false;return sum;}
      return sum+price*line.quantity;
    },0);
    const ivu=validRate?Math.round(cents*Math.round(rate*1000)/100000):0;
    return {valid,rate,subtotal:cents/100,ivu:ivu/100,total:(cents+ivu)/100};
  }
  function renderEditTotals(){
    const totals=editTotals();
    node('orderEditTotals').innerHTML=totals.valid?'<div>Subtotal estimado <b>'+money(totals.subtotal)+'</b></div><div>IVU ('+esc(totals.rate)+' %) <b>'+money(totals.ivu)+'</b></div><div>Total estimado <b>'+money(totals.total)+'</b></div>':
      '<p>Revisa las unidades, los precios y el IVU para calcular el total.</p>';
  }
  function renderEditLines(){
    if(!editing)return;
    node('orderEditRows').innerHTML='<table class="orderTable"><thead><tr><th>Modelo</th><th>Unidades</th><th>Precio unitario ($)</th><th>Acción</th></tr></thead><tbody>'+
      editing.lines.map(line=>{
        const p=editorProducts().find(item=>item.sku===line.sku);
        const cents=line.manual_price||editing.managementOverride?line.unit_cents:p?editorPrice(p,line.quantity):line.unit_cents;
        const price=editing.managementOverride?'<input class="orderEditPrice" aria-label="Precio unitario de '+esc(line.sku)+'" type="number" min="0.01" max="1000000" step="0.01" inputmode="decimal" value="'+(Number.isSafeInteger(cents)?(cents/100).toFixed(2):'')+'" data-sku="'+esc(line.sku)+'" oninput="LewarStaffOrders.setUnitPrice(this.dataset.sku,this.value)">':money(cents/100);
        return '<tr><td><b>'+esc(line.sku)+'</b></td><td><input class="orderEditQuantity" aria-label="Unidades de '+esc(line.sku)+'" type="number" min="1" max="99" step="1" value="'+esc(line.quantity)+'" data-sku="'+esc(line.sku)+'" onchange="LewarStaffOrders.setQuantity(this.dataset.sku,this.value)"></td><td>'+price+'</td><td><button type="button" class="secondary" data-sku="'+esc(line.sku)+'" onclick="LewarStaffOrders.removeModel(this.dataset.sku)">Quitar</button></td></tr>';
      }).join('')+'</tbody></table>';
    editModelOptions();renderEditTotals();update();
  }
  async function openEditor(id,masterCustomerId=null){
    if(busy||lewarOrderSending||currentKey!=='connected')return;
    const order=orders.find(item=>item.serverId===id);
    if(!masterCustomerId&&(!order?.canEdit||!deadlineOpen(order)))return;
    const version=revision;busy=true;update();
    try{
      const result=masterCustomerId?await originalApi('staffDetail',{orderId:id,customerId:masterCustomerId}):await window.lewarOrderApi('detail',{orderId:id});
      if(version!==revision||currentKey!=='connected')return;
      if(!result.order?.canEdit)throw Error('Esta orden ya no admite cambios por el portal. Llama al 787-690-9715.');
      if(Number.isFinite(Date.parse(result.serverTime)))serverOffset=Date.parse(result.serverTime)-Date.now();
      editing={...result.order,ivuRate:result.order.ivuRate??11.5,customerId:masterCustomerId||selected?.id||null,fromMaster:!!masterCustomerId,lines:result.order.lines.map(line=>({...line}))};
      const destination=masterCustomerId?node('masterOrdersPanel'):manageSection;
      destination.insertBefore(node('orderEditPanel'),masterCustomerId?node('masterOrdersList'):node('manageOrdersWrap'));
      node('orderEditNote').value=editing.note||'';node('orderEditSearch').value='';
      node('orderEditDelivery').hidden=!editing.requiresOrderDetails;
      node('orderEditTown').value=editing.deliveryTown||'';node('orderEditOrderedBy').value=editing.orderedBy||'';
      node('orderEditTaxControl').hidden=!editing.managementOverride;
      node('orderEditTaxRate').value=String(editing.ivuRate);
      node('orderEditTitle').textContent='Editar '+editing.reference+' · '+editing.customerName;
      node('orderEditStatus').textContent='';node('orderEditPanel').hidden=false;
      if(!masterCustomerId)originalView('manageOrders',manageNav);
      renderEditLines();node('orderEditPanel').scrollIntoView?.({behavior:'smooth',block:'start'});
      return true;
    }catch(error){if(masterCustomerId)throw error;if(version===revision)alert(error.message);}
    finally{if(version===revision){busy=false;update();window.renderOrders();}}
  }
  async function saveEdit(){
    if(!editing||busy||lewarOrderSending)return;
    if(!deadlineOpen(editing)){updateEditorClock();return;}
    const items=editing.lines.map(line=>({sku:line.sku,quantity:line.quantity,...(editing.managementOverride?{unitPriceCents:line.unit_cents}:{})}));
    if(!items.length||items.length>30||items.some(line=>!Number.isSafeInteger(line.quantity)||line.quantity<1||line.quantity>99)){
      node('orderEditStatus').textContent='Selecciona de 1 a 30 modelos con cantidades entre 1 y 99.';return;
    }
    if(editing.managementOverride&&items.some(line=>!Number.isSafeInteger(line.unitPriceCents)||line.unitPriceCents<1||line.unitPriceCents>100000000)){
      node('orderEditStatus').textContent='Cada precio debe ser mayor que cero y tener hasta 2 decimales.';return;
    }
    const pricing=editing.managementOverride?{ivuRate:parseRate(node('orderEditTaxRate').value)}:{};
    if(editing.managementOverride&&pricing.ivuRate===null){
      node('orderEditStatus').textContent='El IVU debe ser un porcentaje entre 0 y 100 con hasta 3 decimales.';return;
    }
    const note=node('orderEditNote').value.trim();
    let delivery;try{delivery=deliveryValues(true);}catch(error){node('orderEditStatus').textContent=error.message;return;}
    const fingerprint=JSON.stringify({orderId:editing.id,expectedRevision:editing.revision,items,note,...pricing,...delivery});
    const storageKey='lewar-order-edit:'+editing.id;
    let pending;try{pending=JSON.parse(sessionStorage.getItem(storageKey)||'null')}catch{}
    const changeKey=pending?.fingerprint===fingerprint&&pending?.key?pending.key:crypto.randomUUID();
    sessionStorage.setItem(storageKey,JSON.stringify({fingerprint,key:changeKey}));
    const version=revision;busy=true;update();node('orderEditStatus').textContent='Guardando cambios de la orden…';
    try{
      const result=await originalApi(editing.fromMaster?'staffEdit':'edit',{orderId:editing.id,customerId:editing.customerId||undefined,expectedRevision:editing.revision,changeKey,items,note,...pricing,...delivery});
      if(version!==revision||currentKey!=='connected')return;
      if(!result.saved)throw Error('No se pudo confirmar el cambio.');
      const reference=editing.reference,fromMaster=editing.fromMaster;sessionStorage.removeItem(storageKey);closeEditor();
      if(fromMaster){await window.LewarMaster?.refreshOrders?.();node('masterOrdersStatus').textContent='Cambios guardados en '+reference+'. Ya puedes ver el PDF actualizado.';}
      else await window.refreshServerOrders();
      node('ordersStatus').textContent='Cambios guardados en '+reference+'. Ya puedes descargar el PDF actualizado.';
      node('manageOrdersStatus').textContent='Cambios guardados en '+reference+'. Ya puedes descargar el PDF actualizado.';
    }catch(error){if(version===revision)node('orderEditStatus').textContent=error.message+' Tu edición se conserva.';}
    finally{if(version===revision){busy=false;update();window.renderOrders();}}
  }
  window.LewarStaffOrders.edit=openEditor;
  window.LewarStaffOrders.editFromMaster=async(id,customerId)=>{
    if(busy||lewarOrderSending||currentKey!=='connected')return;
    const state=await ensure();
    if(!state.canManageOrders||!state.customers?.some(customer=>customer.id===customerId))
      throw Error('Tu cuenta no tiene permiso para editar esta orden.');
    return openEditor(id,customerId);
  };
  window.LewarStaffOrders.cancelFromMaster=async(id,customerId)=>{
    if(busy||lewarOrderSending||currentKey!=='connected')return;
    const state=await ensure();
    if(!state.canManageOrders||!state.customers?.some(customer=>customer.id===customerId))
      throw Error('Tu cuenta no tiene permiso para cancelar esta orden.');
    const version=revision;busy=true;update();
    try{
      const detail=await originalApi('staffDetail',{orderId:id,customerId});
      if(version!==revision||currentKey!=='connected')return;
      const order=detail.order;
      if(!order?.canCancel)throw Error('Esta orden ya no admite cancelación. Actualiza el listado; las órdenes facturadas no se pueden cancelar.');
      if(!confirm('¿Cancelar la orden '+order.reference+' para '+order.customerName+'?\n\nSe conservará en el historial como cancelada y no podrá editarse ni facturarse.'))return;
      const storageKey='lewar-master-cancel:'+id;
      let changeKey=sessionStorage.getItem(storageKey);
      if(!changeKey){changeKey=crypto.randomUUID();sessionStorage.setItem(storageKey,changeKey);}
      const result=await originalApi('staffCancel',{orderId:id,customerId,expectedRevision:order.revision,changeKey});
      if(version!==revision||currentKey!=='connected')return;
      if(!result.cancelled)throw Error('No se pudo confirmar la cancelación. Reintenta la misma solicitud.');
      sessionStorage.removeItem(storageKey);
      if(editing?.id===id)closeEditor();
      const listed=orders.find(item=>item.serverId===id);
      if(listed){listed.status='Cancelada';listed.canCancel=false;listed.canEdit=false;}
      await window.LewarMaster?.refreshOrders?.();
      node('masterOrdersStatus').textContent='Orden '+order.reference+' cancelada. Se conserva en el historial.';
      return true;
    }finally{if(version===revision){busy=false;update();window.renderOrders();}}
  };
  window.LewarStaffOrders.saveEdit=saveEdit;
  window.LewarStaffOrders.setQuantity=(sku,value)=>{
    if(!editing||busy)return;const line=editing.lines.find(item=>item.sku===sku);if(line){line.quantity=Number(value);editing.managementOverride?renderEditTotals():renderEditLines();}
  };
  function parsePrice(value){
    const text=String(value).trim();
    if(!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(text))return null;
    const cents=Math.round(Number(text)*100);
    return Number.isSafeInteger(cents)&&cents>0&&cents<=100000000?cents:null;
  }
  function parseRate(value){
    const text=String(value).trim();
    if(!/^(?:\d+(?:\.\d{0,3})?|\.\d{1,3})$/.test(text))return null;
    const rate=Number(text);return Number.isFinite(rate)&&rate>=0&&rate<=100?rate:null;
  }
  window.LewarStaffOrders.setUnitPrice=(sku,value)=>{
    if(!editing?.managementOverride||busy)return;
    const line=editing.lines.find(item=>item.sku===sku);if(line){line.unit_cents=parsePrice(value);renderEditTotals();}
  };
  node('orderEditTaxRate').addEventListener('input',()=>{
    if(!editing?.managementOverride||busy)return;
    editing.ivuRate=parseRate(node('orderEditTaxRate').value);renderEditTotals();
  });
  window.LewarStaffOrders.removeModel=sku=>{if(editing&&!busy){editing.lines=editing.lines.filter(line=>line.sku!==sku);renderEditLines();}};
  node('orderEditSearch').addEventListener('input',editModelOptions);
  node('orderEditAdd').addEventListener('click',()=>{
    if(!editing||busy)return;const sku=node('orderEditModel').value;
    if(!sku||editing.lines.some(line=>line.sku===sku))return;
    if(editing.lines.length>=30){node('orderEditStatus').textContent='Cada orden admite hasta 30 modelos.';return;}
    const p=editorProducts().find(item=>item.sku===sku);
    editing.lines.push({sku,quantity:1,unit_cents:p?editorPrice(p,1):0});renderEditLines();
  });
  node('orderEditClose').addEventListener('click',()=>{if(!busy)closeEditor();});
  node('orderEditSave').addEventListener('click',saveEdit);
  const managementStatus=document.createElement('p');managementStatus.id='manageOrdersStatus';managementStatus.setAttribute('role','status');managementStatus.setAttribute('aria-live','polite');manageSection.appendChild(managementStatus);
  if(typeof setInterval==='function')setInterval(()=>{
    if(currentKey!=='connected')return;
    updateEditorClock();
    if(orders.some(order=>(order.canEdit||order.canCancel)&&!deadlineOpen(order))){
      for(const order of orders)if(!deadlineOpen(order)){order.canEdit=false;order.canCancel=false;}
      window.renderOrders();
    }
  },1000);
  window.placeOrder=async function(){
    if(currentKey!=='connected'){alert('Entra con tu PIN autorizado para enviar la orden.');return;}
    if(lewarOrderSending||busy)return;
    const entries=Object.entries(cart);
    if(!entries.length){alert('El carrito está vacío.');return;}
    let totals,customerFields,delivery;
    try{customerFields=await fields('create');delivery=deliveryValues();totals=calculateOrderTotals();}catch(error){alert(error.message);return;}
    const customerName=selected?.name||context?.customer?.name||CLIENTS[currentKey].name;
    if(!confirm('CONFIRMAR SOLICITUD DE PEDIDO\n\nCliente: '+customerName+'\nSubtotal: '+money(totals.subtotal)+
      (delivery.deliveryTown?'\nPueblo de entrega: '+delivery.deliveryTown+'\nSolicitada por: '+delivery.orderedBy:'')+
      '\nIVU estimado (11.5%): '+money(totals.ivu)+'\nTOTAL: '+money(totals.total)+
      '\n\nLa orden se guardará a nombre de este cliente y se notificará al equipo de Lewar. Tendrás 15 minutos para hacer cambios; después llama al 787-690-9715.'))return;
    const note=document.getElementById('orderNotes')?.value?.trim()||'';
    const customerConfirmationEmail=(document.getElementById('customerConfirmationEmail')?.value||'').trim().toLowerCase();
    if(customerConfirmationEmail){
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerConfirmationEmail)){alert('Revisa el correo de confirmación.');return;}
      if(!document.getElementById('customerEmailConsent')?.checked){alert('Confirma que la dirección de correo ingresada es correcta.');return;}
    }
    const items=entries.map(([sku,quantity])=>({sku,quantity}));
    const fingerprint=JSON.stringify({items,note,customerConfirmationEmail,customerId:customerFields.customerId||null,...delivery});
    let pending;try{pending=JSON.parse(sessionStorage.getItem('lewar-order-pending')||'null')}catch{}
    const requestKey=pending?.fingerprint===fingerprint&&pending?.key?pending.key:crypto.randomUUID();
    sessionStorage.setItem('lewar-order-pending',JSON.stringify({fingerprint,key:requestKey}));
    lewarOrderSending=true;busy=true;update();
    const button=document.getElementById('sendOrderButton');if(button)button.textContent='Registrando pedido…';
    try{
      const result=await window.lewarOrderApi('create',{requestKey,items,note,customerConfirmationEmail,...delivery});
      if(!result.saved)throw Error('El pedido no pudo confirmarse.');
      sessionStorage.removeItem('lewar-order-pending');
      orders.unshift({id:result.reference,serverId:result.id,date:new Date().toLocaleDateString('es-PR'),total:result.totalCents/100,
        status:'Pendiente de facturar',emailStatus:result.emailStatus,agingSyncStatus:result.agingSyncStatus||'pending'});
      cart={};window.saveCart();updateCartBubble();renderCart();renderOrders();showView('orders');
      node('orderDeliveryTown').value='';node('orderOrderedBy').value='';
      if(result.pdfBase64)lewarDownloadB64PDF(result.pdfBase64,result.reference+'.pdf');
      const aging=result.agingSyncStatus==='synced'?'Registrada como pendiente de facturar.':'La sincronización con el aging está pendiente; la orden quedó guardada.';
      const notice=result.emailStatus==='sent'?'Aviso interno aceptado.':'Aviso interno pendiente de seguimiento.';
      const client=result.clientEmailStatus==='sent'?'Confirmación al cliente aceptada.':result.clientEmailStatus==='failed'?'La confirmación al cliente requiere seguimiento.':'Sin confirmación al cliente solicitada.';
      alert('Orden '+result.reference+' para '+customerName+' registrada.\n\n'+aging+'\n'+notice+'\n'+client+'\n\nTienes 15 minutos desde el envío para hacer cambios en Gestionar órdenes. Luego llama al 787-690-9715.\nPDF disponible en Mis órdenes.');
      window.refreshServerOrders();
    }catch(error){
      alert('No se confirmó el envío: '+error.message+'\n\nEl carrito se conserva. Reintentar utiliza la misma solicitud para evitar duplicados.');
    }finally{
      lewarOrderSending=false;busy=false;if(button)button.textContent='Enviar orden a Lewar';update();
    }
  };
  // A saved session can enter the portal before this shared script finishes loading.
  if(currentKey==='connected')ensure().catch(()=>{});
})();

