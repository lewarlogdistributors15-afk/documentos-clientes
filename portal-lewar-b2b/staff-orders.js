(function () {
  'use strict';
  const bar=document.createElement('div');
  bar.className='staffOrderBar';bar.hidden=true;
  bar.innerHTML='<h2>Crear orden para un cliente</h2><p id="staffOrderAuthor"></p><div class="staffOrderFields"><label>Buscar cliente<input id="staffOrderSearch" type="search" placeholder="Nombre o código de cliente" autocomplete="off"></label><label>Cliente de la orden<select id="staffOrderCustomer"><option value="">Selecciona un cliente</option></select></label></div><p id="staffOrderSelected" class="staffOrderSelected" role="status" aria-live="polite"></p>';
  const main=document.querySelector('main.content');
  main.insertBefore(bar,document.getElementById('view-home'));
  const select=document.getElementById('staffOrderCustomer');
  const search=document.getElementById('staffOrderSearch');
  const message=document.getElementById('staffOrderSelected');
  let context=null,selected=null,contextToken='',loading=null,busy=false,revision=0,historyVersion=0;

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
    select.disabled=busy;search.disabled=busy;
    if(!bar.hidden){
      document.getElementById('staffOrderAuthor').textContent='Preparada por: '+context.staff.name+'. Selecciona el cliente antes de añadir productos.';
      message.textContent=selected?'Orden para: '+selected.name+(selected.clientCode?' · '+selected.clientCode:''):'Selecciona un cliente para preparar su orden. Cada cliente tiene su propio carrito.';
    }
    const send=document.getElementById('sendOrderButton');
    if(send)send.disabled=busy||!context||(context.actorType==='staff'&&(!context.canCreateForCustomers||!selected));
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
    historyVersion++;orders=[];cart={};updateCartBubble();renderOrders();renderCart();update();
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
    if(!['create','list','pdf'].includes(action))return {};
    const state=await ensure();
    if(state.actorType!=='staff')return {};
    if(!state.canCreateForCustomers)throw Error('Tu acceso no está habilitado para crear órdenes a nombre de clientes.');
    if(!selected)throw Error('Selecciona el cliente de la orden en la parte superior del portal.');
    return {customerId:selected.id};
  }
  select.addEventListener('change',()=>{
    if(busy){select.value=selected?.id||'';return;}
    saveCart();selected=context.customers.find(c=>c.id===select.value)||null;
    loadCart();orders=[];historyVersion++;renderOrders();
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
  window.lewarOrderApi=async (action,provided={})=>originalApi(action,{...provided,...await fields(action)});
  window.saveCart=()=>localStorage.setItem(cartKey(),JSON.stringify(cart));
  window.addQuantity=(sku,quantity)=>canAdd()&&originalAdd(sku,quantity);
  window.refreshServerOrders=async function(){
    if(currentKey!=='connected')return;
    const version=++historyVersion;
    try{
      const result=await window.lewarOrderApi('list');
      if(currentKey!=='connected'||version!==historyVersion)return;
      orders=result.orders.map(row=>({id:row.reference,serverId:row.id,
        date:new Date(row.createdAt).toLocaleDateString('es-PR',{timeZone:'America/Puerto_Rico'}),
        status:'Pendiente de facturar',emailStatus:row.emailStatus,agingSyncStatus:row.agingSyncStatus||'pending',total:row.totalCents/100}));
      renderOrders();
      document.getElementById('ordersStatus').textContent=selected?'Órdenes de '+selected.name+'.':'Las órdenes recibidas quedan pendientes de facturar.';
    }catch(error){
      if(version===historyVersion)document.getElementById('ordersStatus').textContent=error.message;
    }
  };
  window.placeOrder=async function(){
    if(currentKey!=='connected'){alert('Entra con tu PIN autorizado para enviar la orden.');return;}
    if(lewarOrderSending)return;
    const entries=Object.entries(cart);
    if(!entries.length){alert('El carrito está vacío.');return;}
    let totals,customerFields;
    try{customerFields=await fields('create');totals=calculateOrderTotals();}catch(error){alert(error.message);return;}
    const customerName=selected?.name||CLIENTS[currentKey].name;
    if(!confirm('CONFIRMAR SOLICITUD DE PEDIDO\n\nCliente: '+customerName+'\nSubtotal: '+money(totals.subtotal)+
      '\nDescuento: -'+money(totals.discount)+'\nIVU estimado (11.5%): '+money(totals.ivu)+'\nTOTAL: '+money(totals.total)+
      '\n\nLa orden se guardará a nombre de este cliente y se notificará al equipo de Lewar. Quedará pendiente de facturar.'))return;
    const note=document.getElementById('orderNotes')?.value?.trim()||'';
    const customerConfirmationEmail=(document.getElementById('customerConfirmationEmail')?.value||'').trim().toLowerCase();
    if(customerConfirmationEmail){
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerConfirmationEmail)){alert('Revisa el correo de confirmación.');return;}
      if(!document.getElementById('customerEmailConsent')?.checked){alert('Confirma que la dirección de correo ingresada es correcta.');return;}
    }
    const items=entries.map(([sku,quantity])=>({sku,quantity}));
    const fingerprint=JSON.stringify({items,note,customerConfirmationEmail,customerId:customerFields.customerId||null});
    let pending;try{pending=JSON.parse(sessionStorage.getItem('lewar-order-pending')||'null')}catch{}
    const requestKey=pending?.fingerprint===fingerprint&&pending?.key?pending.key:crypto.randomUUID();
    sessionStorage.setItem('lewar-order-pending',JSON.stringify({fingerprint,key:requestKey}));
    lewarOrderSending=true;busy=true;update();
    const button=document.getElementById('sendOrderButton');if(button)button.textContent='Registrando pedido…';
    try{
      const result=await window.lewarOrderApi('create',{requestKey,items,note,customerConfirmationEmail});
      if(!result.saved)throw Error('El pedido no pudo confirmarse.');
      sessionStorage.removeItem('lewar-order-pending');
      orders.unshift({id:result.reference,serverId:result.id,date:new Date().toLocaleDateString('es-PR'),total:result.totalCents/100,
        status:'Pendiente de facturar',emailStatus:result.emailStatus,agingSyncStatus:result.agingSyncStatus||'pending'});
      cart={};window.saveCart();updateCartBubble();renderCart();renderOrders();showView('orders');
      if(result.pdfBase64)lewarDownloadB64PDF(result.pdfBase64,result.reference+'.pdf');
      const aging=result.agingSyncStatus==='synced'?'Registrada como pendiente de facturar.':'La sincronización con el aging está pendiente; la orden quedó guardada.';
      const notice=result.emailStatus==='sent'?'Aviso interno aceptado.':'Aviso interno pendiente de seguimiento.';
      const client=result.clientEmailStatus==='sent'?'Confirmación al cliente aceptada.':result.clientEmailStatus==='failed'?'La confirmación al cliente requiere seguimiento.':'Sin confirmación al cliente solicitada.';
      alert('Orden '+result.reference+' para '+customerName+' registrada.\n\n'+aging+'\n'+notice+'\n'+client+'\n\nPDF disponible en Mis órdenes.');
      window.refreshServerOrders();
    }catch(error){
      alert('No se confirmó el envío: '+error.message+'\n\nEl carrito se conserva. Reintentar utiliza la misma solicitud para evitar duplicados.');
    }finally{
      lewarOrderSending=false;busy=false;if(button)button.textContent='Enviar orden a Lewar';update();
    }
  };
})();
