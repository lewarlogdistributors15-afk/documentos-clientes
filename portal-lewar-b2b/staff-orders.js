(function () {
  'use strict';
  const bar=document.createElement('div');
  bar.className='staffOrderBar';bar.hidden=true;
  bar.innerHTML='<h2>Crear orden para un cliente</h2><p id="staffOrderAuthor"></p><div class="staffOrderFields"><label>Buscar cliente<input id="staffOrderSearch" type="search" placeholder="Nombre o código de cliente" autocomplete="off"></label><label>Cliente de la orden<select id="staffOrderCustomer"><option value="">Selecciona un cliente</option></select></label></div><p id="staffOrderSelected" class="staffOrderSelected" role="status" aria-live="polite"></p>';
  const main=document.querySelector('main.content');
  main.insertBefore(bar,document.getElementById('view-home'));
  const catalog=document.getElementById('view-catalog');
  const startOrder=document.createElement('button');
  startOrder.type='button';startOrder.className='staffCatalogOrderButton';startOrder.hidden=true;
  startOrder.textContent='Crear orden para cliente';
  startOrder.setAttribute('aria-controls','staffOrderFields');
  bar.querySelector('.staffOrderFields').id='staffOrderFields';
  bar.insertBefore(startOrder,bar.querySelector('h2'));
  const officeNotice='Tienes 15 minutos desde el envío de la orden para hacer cambios. Luego, llama a la oficina al <a href="tel:+17876909715">787-690-9715</a>.';
  const manageSection=document.createElement('section');manageSection.id='view-manageOrders';manageSection.className='hidden';
  manageSection.innerHTML='<div class="sectionHead"><h2>Gestionar órdenes</h2><button type="button" class="secondary" onclick="refreshServerOrders()">Actualizar</button></div><p class="orderChangeNotice">'+officeNotice+'</p><div id="orderEditPanel" class="panel orderEditPanel" hidden><h3 id="orderEditTitle"></h3><p id="orderEditClock" role="status" aria-live="polite"></p><div id="orderEditRows"></div><div class="orderEditAdd"><label>Buscar modelo<input id="orderEditSearch" type="search" placeholder="Modelo o descripción"></label><label>Modelo<select id="orderEditModel"></select></label><button id="orderEditAdd" type="button" class="secondary">Añadir modelo</button></div><label class="orderEditNotes">Notas de la orden<textarea id="orderEditNote" maxlength="800"></textarea></label><div id="orderEditTotals" class="orderEditTotals"></div><p class="lead">Al guardar se validarán precios y existencias y se enviará la versión actualizada a Lewar.</p><div class="orderEditButtons"><button type="button" id="orderEditClose" class="secondary">Cerrar edición</button><button type="button" id="orderEditSave" class="primary">Guardar cambios</button></div><p id="orderEditStatus" role="status" aria-live="polite"></p></div><div id="manageOrdersWrap" class="panel"></div>';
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
  startOrder.addEventListener('click',()=>{if(context?.canCreateForCustomers&&!busy)search.focus();});
  const message=document.getElementById('staffOrderSelected');
  let context=null,selected=null,contextToken='',loading=null,busy=false,revision=0,historyVersion=0,editing=null,serverOffset=0;
  const node=id=>document.getElementById(id);
  function closeEditor(){editing=null;node('orderEditPanel').hidden=true;node('orderEditStatus').textContent='';}

  function cartKey(){
    return context?.canCreateForCustomers?'lewarCart:staff:'+context.staff.id+':'+(selected?.id||'unselected'):'lewarCart';
  }
  function loadCart(){
    let saved={};try{saved=JSON.parse(localStorage.getItem(cartKey())||'{}')}catch{}
    cart=Object.fromEntries(Object.entries(saved&&typeof saved==='object'?saved:{}).filter(([sku,qty])=>
      Number.isSafeInteger(qty)&&qty>0&&qty<=99&&ALL_PRODUCTS.some(p=>p.sku===sku)));
    updateCartBubble();renderCart();
  }
  function update(){
    bar.hidden=!context?.canCreateForCustomers;
    startOrder.hidden=bar.hidden||bar.parentElement!==catalog;
    startOrder.disabled=busy;
    select.disabled=busy;search.disabled=busy;
    if(!bar.hidden){
      document.getElementById('staffOrderAuthor').textContent='Preparada por: '+context.staff.name+'. Selecciona el cliente antes de añadir productos.';
      message.textContent=selected?'Orden para: '+selected.name+(selected.clientCode?' · '+selected.clientCode:''):'Selecciona un cliente para preparar su orden. Cada cliente tiene su propio carrito.';
    }
    taxControl.hidden=!(context?.canOverrideIvu===true&&selected);
    taxControl.disabled=busy;
    if(taxControl.hidden)clearTaxControl();
    const send=document.getElementById('sendOrderButton');
    if(send)send.disabled=busy||!context||(context.actorType==='staff'&&(!context.canCreateForCustomers||!selected));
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
    revision++;context=null;selected=null;contextToken='';loading=null;busy=false;
    search.value='';select.replaceChildren();bar.hidden=true;
    closeEditor();historyVersion++;orders=[];cart={};updateCartBubble();renderOrders();renderCart();update();
  }
  async function ensure(){
    const token=lewarOrderSession().sessionToken;
    if(context&&contextToken===token)return context;
    if(loading&&contextToken===token)return loading;
    contextToken=token;const version=++revision;
    const request=lewarOrderApi('orderContext').then(value=>{
      if(version!==revision||token!==lewarOrderSession().sessionToken)throw Error('La sesión cambió. Vuelve a seleccionar el cliente.');
      context=value;selected=null;options();loadCart();update();return context;
    });
    loading=request;
    try{return await request;}finally{if(loading===request)loading=null;}
  }
  async function fields(action){
    if(!['create','taxQuote','list','pdf','cancel','detail','edit'].includes(action))return {};
    const state=await ensure();
    if(state.actorType!=='staff')return {};
    if(!state.canCreateForCustomers)throw Error('Tu acceso no está habilitado para crear órdenes a nombre de clientes.');
    if(!selected)throw Error('Selecciona el cliente de la orden en la parte superior del portal.');
    return {customerId:selected.id};
  }
  select.addEventListener('change',()=>{
    if(busy){select.value=selected?.id||'';return;}
    saveCart();selected=context.customers.find(c=>c.id===select.value)||null;
    closeEditor();loadCart();orders=[];historyVersion++;renderOrders();
    for(const id of ['orderNotes','customerConfirmationEmail']){const node=document.getElementById(id);if(node)node.value='';}
    const consent=document.getElementById('customerEmailConsent');if(consent)consent.checked=false;
    update();
    document.getElementById('ordersStatus').textContent=selected?'Órdenes de '+selected.name+'.':'Selecciona un cliente para consultar sus órdenes.';
    if(selected)refreshServerOrders();
  });
  search.addEventListener('input',options);
  function canAdd(){
    if(context&&(context.actorType!=='staff'||(context.canCreateForCustomers&&selected))&&!busy)return true;
    alert(busy?'Espera a que termine el envío de la orden.':'Selecciona primero el cliente de la orden.');return false;
  }
  window.LewarStaffOrders={fields,cartKey,reset,ensure,canAdd,customerName:()=>selected?.name||'',setBusy:value=>{busy=value;update();}};

  // Install the same order flow for the hosted page and the custom-domain HTML.
  const originalApi=window.lewarOrderApi,originalAdd=window.addQuantity;
  const originalView=window.showView,originalCart=window.renderCart;
  const taxControl=document.createElement('fieldset');taxControl.hidden=true;taxControl.className='panel';
  taxControl.innerHTML='<legend>IVU de esta orden</legend><label>Selecciona tasa <select id="orderTaxRate"><option value="">Usar perfil fiscal del cliente</option><option value="11.5">11.5 %</option><option value="10.5">10.5 %</option></select></label> <label id="orderTaxReasonLabel" hidden>Motivo del cambio <input id="orderTaxReason" maxlength="200" autocomplete="off"></label>';
  document.getElementById('cartTotals')?.parentElement?.insertBefore(taxControl,document.getElementById('cartTotals'));
  const taxRate=taxControl.querySelector('#orderTaxRate'),taxReason=taxControl.querySelector('#orderTaxReason');
  taxRate.onchange=()=>{taxControl.querySelector('#orderTaxReasonLabel').hidden=!taxRate.value;if(!taxRate.value)taxReason.value='';};
  function clearTaxControl(){taxRate.value='';taxRate.onchange();}
  select.addEventListener('change',()=>{if(!busy)clearTaxControl();});
  window.showView=function(view,button){
    if(view==='manageOrders'&&!(context?.actorType==='client'||context?.canCancelOwnOrders===true))return;
    originalView(view,button);
    const destination=view==='catalog'&&catalog?catalog:main;
    if(bar.parentElement!==destination){
      destination.insertBefore(bar,destination===main?document.getElementById('view-home'):destination.firstChild);
    }
    update();
    if(view==='manageOrders'){window.renderOrders();window.refreshServerOrders();}
  };
  // The custom-domain HTML loads this shared flow too.
  window.renderCart=function(){
    const result=originalCart();
    for(const row of node('cartTotals').querySelectorAll('.discount'))row.remove();
    for(const row of node('cartTotals').querySelectorAll('.sumrow span'))if(/^IVU/.test(row.textContent))row.textContent='IVU provisional · se valida antes de enviar';
    return result;
  };
  window.lewarOrderApi=async (action,provided={})=>originalApi(action,{...provided,...await fields(action)});
  window.saveCart=()=>localStorage.setItem(cartKey(),JSON.stringify(cart));
  window.addQuantity=(sku,quantity)=>canAdd()&&originalAdd(sku,quantity);
  window.renderOrders=function(){
    const wraps=[node('ordersWrap'),node('manageOrdersWrap')];
    if(!orders.length){for(const wrap of wraps)wrap.innerHTML='<div class="empty">Todavía no hay órdenes registradas para esta cuenta.</div>';return;}
    const table='<table class="orderTable"><thead><tr><th># Orden</th><th>Fecha</th><th>Estado</th><th>Total</th><th>Documento</th><th>Acciones</th></tr></thead><tbody>'+
      orders.map(order=>'<tr><td><b>'+esc(order.id)+'</b></td><td>'+esc(order.date)+'</td><td><span class="status '+statusClass(order.status)+'">'+esc(order.status)+'</span></td><td><b>'+money(order.total)+'</b></td><td>'+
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
        emailStatus:row.emailStatus,agingSyncStatus:row.agingSyncStatus||'pending',total:row.totalCents/100}));
      renderOrders();
      document.getElementById('ordersStatus').textContent=selected?'Órdenes de '+selected.name+'.':'Historial de órdenes recibidas y canceladas.';
    }catch(error){
      if(version===historyVersion)document.getElementById('ordersStatus').textContent=error.message;
    }
  };
  function updateEditorClock(){
    if(!editing)return;
    const remaining=Math.max(0,Date.parse(editing.editDeadline)-Date.now()-serverOffset);
    const seconds=Math.ceil(remaining/1000);
    node('orderEditClock').textContent=remaining>0?'Tiempo para guardar cambios: '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'):
      'El plazo de 15 minutos terminó. Llama a la oficina al 787-690-9715.';
    node('orderEditSave').disabled=busy||remaining<=0;
  }
  function editModelOptions(){
    const q=node('orderEditSearch').value.trim().toLocaleLowerCase();
    const candidates=ALL_PRODUCTS.filter(p=>!editing?.lines.some(line=>line.sku===p.sku)&&
      (!q||[p.sku,p.name,p.brand,p.category].join(' ').toLocaleLowerCase().includes(q))).sort((a,b)=>a.sku.localeCompare(b.sku));
    const select=node('orderEditModel');select.replaceChildren();
    for(const p of candidates){const option=document.createElement('option');option.value=p.sku;option.textContent=p.sku+(p.name?' · '+p.name:'');select.appendChild(option);}
  }
  function editTotals(){
    if(!editing)return {subtotal:0,ivu:0,total:0};
    const cents=editing.lines.reduce((sum,line)=>{
      const p=ALL_PRODUCTS.find(item=>item.sku===line.sku);
      const price=p?unitPriceFor(p,line.quantity):line.unit_cents/100;
      return sum+(Number.isSafeInteger(line.quantity)&&line.quantity>0?Math.round(price*100)*line.quantity:0);
    },0);
    const ivu=Math.round(cents*Math.round(editing.ivuPercent*10)/1000);
    return {subtotal:cents/100,ivu:ivu/100,total:(cents+ivu)/100};
  }
  function renderEditTotals(){
    const totals=editTotals();
    node('orderEditTotals').innerHTML='<div>Subtotal estimado <b>'+money(totals.subtotal)+'</b></div><div>IVU ('+esc(String(editing.ivuPercent))+' %) <b>'+money(totals.ivu)+'</b></div><div>Total estimado <b>'+money(totals.total)+'</b></div>';
  }
  function renderEditLines(){
    if(!editing)return;
    node('orderEditRows').innerHTML='<table class="orderTable"><thead><tr><th>Modelo</th><th>Cantidad</th><th>Acción</th></tr></thead><tbody>'+
      editing.lines.map(line=>'<tr><td><b>'+esc(line.sku)+'</b></td><td><input class="orderEditQuantity" type="number" min="1" max="99" step="1" value="'+esc(line.quantity)+'" data-sku="'+esc(line.sku)+'" onchange="LewarStaffOrders.setQuantity(this.dataset.sku,this.value)"></td><td><button type="button" class="secondary" data-sku="'+esc(line.sku)+'" onclick="LewarStaffOrders.removeModel(this.dataset.sku)">Quitar</button></td></tr>').join('')+'</tbody></table>';
    editModelOptions();renderEditTotals();update();
  }
  async function openEditor(id){
    if(busy||lewarOrderSending||currentKey!=='connected')return;
    const order=orders.find(item=>item.serverId===id);
    if(!order?.canEdit||!deadlineOpen(order))return;
    const version=revision;busy=true;update();
    try{
      const result=await window.lewarOrderApi('detail',{orderId:id});
      if(version!==revision||currentKey!=='connected')return;
      if(!result.order?.canEdit)throw Error('Esta orden ya no admite cambios por el portal. Llama al 787-690-9715.');
      if(Number.isFinite(Date.parse(result.serverTime)))serverOffset=Date.parse(result.serverTime)-Date.now();
      editing={...result.order,lines:result.order.lines.map(line=>({...line}))};
      node('orderEditNote').value=editing.note||'';node('orderEditSearch').value='';
      node('orderEditTitle').textContent='Editar '+editing.reference+' · '+editing.customerName;
      node('orderEditStatus').textContent='';node('orderEditPanel').hidden=false;
      originalView('manageOrders',manageNav);renderEditLines();
    }catch(error){if(version===revision)alert(error.message);}
    finally{if(version===revision){busy=false;update();window.renderOrders();}}
  }
  async function saveEdit(){
    if(!editing||busy||lewarOrderSending)return;
    if(!deadlineOpen(editing)){updateEditorClock();return;}
    const items=editing.lines.map(line=>({sku:line.sku,quantity:line.quantity}));
    if(!items.length||items.length>30||items.some(line=>!Number.isSafeInteger(line.quantity)||line.quantity<1||line.quantity>99)){
      node('orderEditStatus').textContent='Selecciona de 1 a 30 modelos con cantidades entre 1 y 99.';return;
    }
    const note=node('orderEditNote').value.trim();
    const fingerprint=JSON.stringify({orderId:editing.id,expectedRevision:editing.revision,items,note});
    const storageKey='lewar-order-edit:'+editing.id;
    let pending;try{pending=JSON.parse(sessionStorage.getItem(storageKey)||'null')}catch{}
    const changeKey=pending?.fingerprint===fingerprint&&pending?.key?pending.key:crypto.randomUUID();
    sessionStorage.setItem(storageKey,JSON.stringify({fingerprint,key:changeKey}));
    const version=revision;busy=true;update();node('orderEditStatus').textContent='Guardando cambios de la orden…';
    try{
      const result=await window.lewarOrderApi('edit',{orderId:editing.id,expectedRevision:editing.revision,changeKey,items,note});
      if(version!==revision||currentKey!=='connected')return;
      if(!result.saved)throw Error('No se pudo confirmar el cambio.');
      const reference=editing.reference;sessionStorage.removeItem(storageKey);closeEditor();
      await window.refreshServerOrders();
      node('ordersStatus').textContent='Cambios guardados en '+reference+'. Ya puedes descargar el PDF actualizado.';
      node('manageOrdersStatus').textContent='Cambios guardados en '+reference+'. Ya puedes descargar el PDF actualizado.';
    }catch(error){if(version===revision)node('orderEditStatus').textContent=error.message+' Tu edición se conserva.';}
    finally{if(version===revision){busy=false;update();window.renderOrders();}}
  }
  window.LewarStaffOrders.edit=openEditor;
  window.LewarStaffOrders.saveEdit=saveEdit;
  window.LewarStaffOrders.setQuantity=(sku,value)=>{
    if(!editing||busy)return;const line=editing.lines.find(item=>item.sku===sku);if(line){line.quantity=Number(value);renderEditTotals();}
  };
  window.LewarStaffOrders.removeModel=sku=>{if(editing&&!busy){editing.lines=editing.lines.filter(line=>line.sku!==sku);renderEditLines();}};
  node('orderEditSearch').addEventListener('input',editModelOptions);
  node('orderEditAdd').addEventListener('click',()=>{
    if(!editing||busy)return;const sku=node('orderEditModel').value;
    if(!sku||editing.lines.some(line=>line.sku===sku))return;
    if(editing.lines.length>=30){node('orderEditStatus').textContent='Cada orden admite hasta 30 modelos.';return;}
    editing.lines.push({sku,quantity:1,unit_cents:0});renderEditLines();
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
    const items=entries.map(([sku,quantity])=>({sku,quantity}));
    const note=document.getElementById('orderNotes')?.value?.trim()||'';
    const customerConfirmationEmail=(document.getElementById('customerConfirmationEmail')?.value||'').trim().toLowerCase();
    if(customerConfirmationEmail){
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerConfirmationEmail)){alert('Revisa el correo de confirmación.');return;}
      if(!document.getElementById('customerEmailConsent')?.checked){alert('Confirma que la dirección de correo ingresada es correcta.');return;}
    }
    let customerFields,quote;
    const override=context?.canOverrideIvu===true&&taxRate.value?{rate:Number(taxRate.value),reason:taxReason.value.trim()}:null;
    const taxInput=override?{ivuOverride:override}:{};
    const button=document.getElementById('sendOrderButton');
    try{
      customerFields=await fields('taxQuote');
      lewarOrderSending=true;busy=true;update();
      quote=await window.lewarOrderApi('taxQuote',{items,...taxInput});
    }catch(error){alert(error.message);return;}
    finally{lewarOrderSending=false;busy=false;update();}
    const customerName=selected?.name||CLIENTS[currentKey].name;
    const taxLabel=quote.source==='legacy_provisional'?'IVU provisional, pendiente de validar al facturar':'IVU';
    if(!confirm('CONFIRMAR SOLICITUD DE PEDIDO\n\nCliente: '+customerName+'\nSubtotal: '+money(quote.subtotalCents/100)+
      '\n'+taxLabel+' ('+quote.rate+'%): '+money(quote.ivuCents/100)+'\nTOTAL: '+money(quote.totalCents/100)))return;
    const taxQuote={rate:quote.rate,source:quote.source,totalCents:quote.totalCents};
    const fingerprint=JSON.stringify({items,note,customerConfirmationEmail,customerId:customerFields.customerId||null,taxInput,taxQuote});
    let pending;try{pending=JSON.parse(sessionStorage.getItem('lewar-order-pending')||'null')}catch{}
    const requestKey=pending?.fingerprint===fingerprint&&pending?.key?pending.key:crypto.randomUUID();
    sessionStorage.setItem('lewar-order-pending',JSON.stringify({fingerprint,key:requestKey}));
    lewarOrderSending=true;busy=true;update();
    if(button)button.textContent='Registrando pedido…';
    try{
      const result=await window.lewarOrderApi('create',{requestKey,items,note,customerConfirmationEmail,taxQuote,...taxInput});
      if(!result.saved)throw Error('El pedido no pudo confirmarse.');
      sessionStorage.removeItem('lewar-order-pending');
      orders.unshift({id:result.reference,serverId:result.id,date:new Date().toLocaleDateString('es-PR'),total:result.totalCents/100,
        status:'Pendiente de facturar',emailStatus:result.emailStatus,agingSyncStatus:result.agingSyncStatus||'pending'});
      clearTaxControl();cart={};window.saveCart();updateCartBubble();renderCart();renderOrders();showView('orders');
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
})();
