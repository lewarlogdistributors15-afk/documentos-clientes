(function () {
  'use strict';
  if (window.location.protocol === 'http:' &&
      ['lewardistributors.com', 'www.lewardistributors.com'].includes(window.location.hostname)) {
    const secureUrl = new window.URL(window.location.href);
    secureUrl.protocol = 'https:';
    secureUrl.hostname = 'www.lewardistributors.com';
    secureUrl.port = '';
    window.location.replace(secureUrl.href);
    return;
  }
  const URL = 'https://aznoakixjklsxuwuyshw.supabase.co';
  // The custom domain also serves an existing HTML copy with these shared scripts.
  const staffOrdersReady=new Promise(resolve=>{
    if(window.LewarStaffOrders||!document.currentScript?.src){resolve();return;}
    const script=document.createElement('script');
    script.src=new window.URL('./staff-orders.js?v=20261208-1',document.currentScript.src).href;
    script.onload=script.onerror=()=>resolve();
    const style=document.createElement('link');style.rel='stylesheet';
    style.href=new window.URL('./staff-orders.css?v=20261208-1',document.currentScript.src).href;
    document.head.appendChild(style);document.head.appendChild(script);
  });
  const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF6bm9ha2l4amtsc3h1d3V5c2h3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTA3OTgxNjIsImV4cCI6MjEwNjM3NDE2Mn0.yFIUmArDTliai9JhLtVtxGdGU5Y6U6bVZGYzJEFHe14';
  const SESSION = 'lewar-client-session-v1', DEVICE = 'lewar-client-device-v1';
  const el = id => document.getElementById(id);
  const escape = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const usd = cents => cents === null ? 'No disponible' : new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
  const day = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') ? s.slice(5,7)+'/'+s.slice(8,10)+'/'+s.slice(0,4) : 'No documentada';
  const labels = {'saldada':'Saldada','abono':'Abono','saldo-reducido':'Saldo reducido','con-saldo':'Con saldo','por-conciliar':'Por conciliar','por-validar':'Por validar','confirmado':'Confirmado','depositado':'Depositado','recibido':'Recibido · pendiente','registrado-sap':'Registrado en SAP','devuelto':'Devuelto','anulado':'Anulado','posdatado':'Posdatado · pendiente'};
  const label = s => labels[s] || s || 'Por validar';
  function get(key) {try {return localStorage.getItem(key)||sessionStorage.getItem(key)||cookie(key)} catch {return cookie(key)}}
  function cookie(key) {const p=document.cookie.split(';').map(x=>x.trim()).find(x=>x.startsWith(encodeURIComponent(key)+'='));return p?decodeURIComponent(p.slice(p.indexOf('=')+1)):''}
  function device() {
    const stored=get(DEVICE); if(stored)return stored;
    const s=window.screen||{};
    const id='fp-'+[navigator.userAgent||'ua',navigator.platform||'platform',navigator.language||'lang',String(s.width||0)+'x'+String(s.height||0),String(navigator.hardwareConcurrency||0),String(navigator.deviceMemory||0),Intl.DateTimeFormat().resolvedOptions().timeZone||'tz'].join('|').replace(/[^a-zA-Z0-9|._:-]/g,'').slice(0,500);
    try{localStorage.setItem(DEVICE,id)}catch{} return id;
  }
  let token=get(SESSION)||'', data=null, pending=false, customerId=null, generation=0, actorType=null;
  function saveToken(value) {token=value;try{sessionStorage.setItem(SESSION,value);localStorage.removeItem(SESSION)}catch{}}
  function clearToken() {window.LewarStaffOrders?.reset();actorType=null;hasLoadedStock=false;window.setPortalStock?.(null);token='';data=null;customerId=null;generation++;try{sessionStorage.removeItem(SESSION);localStorage.removeItem(SESSION)}catch{}document.cookie=encodeURIComponent(SESSION)+'=; Path=/; Max-Age=0; SameSite=Lax; Secure';}
  function status(text,error=false) {el('accountStatus').textContent=text;el('accountStatus').classList.toggle('accountError',error);}
  function clearFigures() {for(const id of ['accountBalance','accountOverdue','accountPayments','accountAging'])el(id).textContent='—';el('accountInvoices').innerHTML='';el('accountPaymentRows').innerHTML='';el('accountCustomer').textContent='';el('accountTables').hidden=true;el('accountStats').hidden=true;el('accountPrint').disabled=true;}
  async function rpc(name,body) {
    const r=await fetch(URL+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+KEY,'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(20000)});
    const value=await r.json();if(!r.ok||!value.ok)throw Error(value.error||value.message||'No se pudo verificar el acceso.');return value;
  }
  async function login(inputId='accountPin') {
    if(pending)return;
    const input=el(inputId),pin=input.value.trim();
    if(!/^\d{6}$/.test(pin)){el(inputId==='portalPin'?'portalPinStatus':'accountStatus').textContent='Ingresa tu PIN de 6 dígitos.';input.focus();return;}
    clearToken();clearFigures();pending=true;el('portalPinStatus').textContent='Verificando acceso…';status('Verificando acceso…');
    try {
      const value=await rpc('portal_access_login',{p_pin:pin,p_device_id:device(),p_device_info:{browser:navigator.userAgent,platform:navigator.platform,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone}});
      saveToken(value.sessionToken);actorType=value.actor?.type||'client';input.value='';generation++;customerId=null;
      await staffOrdersReady;
      window.enterAccountPortal(value.actor?.name || 'Mi cuenta');await window.LewarMaintenance?.apply();refreshStock();
      el('portalPinStatus').textContent='';
    } catch(e) {el('portalPinStatus').textContent=e.message;status(e.message,true)}
    finally {pending=false}
    if(token)await refresh();
  }
  let stockPending=false,hasLoadedStock=false;
  async function refreshStock() {
    if(!token||document.hidden||stockPending)return;
    const currentToken=token;
    stockPending=true;
    const refreshButton=el('inventoryRefresh');
    if(refreshButton)refreshButton.disabled=true;
    const message=el('inventoryLoadMessage');
    if(message)message.textContent='Consultando inventario autorizado de Lewar…';
    try {
      const r=await fetch(URL+'/functions/v1/lewar-stock',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessionToken:currentToken,deviceId:device()}),cache:'no-store',signal:AbortSignal.timeout(20000)});
      const stock=await r.json();
      if(!r.ok||![1,2,3].includes(stock.schema)||!Array.isArray(stock.items))throw Error(stock.error||'Disponibilidad no disponible.');
      if(token===currentToken){
        window.setPortalStock?.(stock);
        hasLoadedStock=true;
      }
    }catch(error){
      if(token===currentToken){
        if(!hasLoadedStock)window.setPortalStock?.(null);
        const notice=el('inventoryLoadMessage');
        if(notice)notice.textContent=(hasLoadedStock?'No se pudo actualizar; se mantiene el último corte cargado. ':'No se pudo consultar el inventario. ')+
          'Presiona «Actualizar existencias» para volver a intentar.';
      }
    }finally{
      stockPending=false;
      if(refreshButton)refreshButton.disabled=false;
      if(token&&token!==currentToken)refreshStock();
    }
  }
  async function refresh() {
    if(!token){clearFigures();el('accountGate').hidden=false;el('accountLogout').hidden=true;el('accountCustomerSelect').hidden=true;status('Usa tu PIN autorizado para consultar tu estado de cuenta.');return;}
    if(pending)return;pending=true;
    const version=generation,usedToken=token;
    el('accountRefresh').disabled=true;el('accountCustomerSelect').disabled=true;status('Actualizando estado de cuenta…');
    try {
      const r=await fetch(URL+'/functions/v1/portal-account',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessionToken:token,deviceId:device(),customerId}),cache:'no-store',signal:AbortSignal.timeout(25000)});
      const value=await r.json();if(version!==generation||usedToken!==token)return;
      if(!r.ok){
        if(r.status===401){
          clearToken();
          clearFigures();
          el('accountGate').hidden=false;
          el('accountLogout').hidden=true;
          el('accountCustomerSelect').hidden=true;
          status(value.error||'Sesión inválida o vencida.',true);
          return;
        }
        if(r.status===403){
          el('accountGate').hidden=true;
          el('accountLogout').hidden=false;
          el('accountCustomerSelect').hidden=true;
        }
        throw Error(value.error||'No se pudo actualizar.');
      }
      el('accountGate').hidden=true;el('accountLogout').hidden=false;
      if(value.selectCustomer){clearFigures();const select=el('accountCustomerSelect');select.innerHTML='<option value="">Selecciona un cliente</option>'+value.customers.map(c=>'<option value="'+escape(c.id)+'">'+escape(c.name)+'</option>').join('');select.hidden=false;status('Selecciona el cliente cuyo estado de cuenta deseas consultar.');return;}
      data=value;render();
    } catch(e) {if(version===generation){clearFigures();data=null;status(e.name==='TimeoutError'?'La consulta tardó demasiado. Pulsa Actualizar para intentar nuevamente.':e.message,true)}}
    finally {pending=false;el('accountRefresh').disabled=false;el('accountCustomerSelect').disabled=false;}
  }
  function table(rows,headers) {return '<div class="accountTableScroll"><table class="accountTable"><thead><tr>'+headers.map(h=>'<th>'+escape(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';}
  function render() {
    clearFigures();if(!data)return;
    window.setAccountCustomerName?.(data.customer.name);
    el('accountCustomer').textContent=data.customer.name+(data.customer.code?' · '+data.customer.code:'');
    if(!data.linked){status(data.message);return;}
    el('accountStats').hidden=false;el('accountTables').hidden=false;el('accountPrint').disabled=false;
    const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Puerto_Rico',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    const overdue=data.invoices.filter(i=>i.due<today&&i.balance>0).reduce((s,i)=>s+i.balance,0);
    const validPayments=data.payments.filter(p=>!['anulado','devuelto','cancelado'].includes(p.status));
    el('accountBalance').textContent=usd(data.balance);el('accountOverdue').textContent=data.hasRecords?usd(overdue):'No disponible';el('accountPayments').textContent=usd(validPayments.reduce((s,p)=>s+p.amount,0));el('accountAging').textContent=day(data.agingDate);
    const synced=new Intl.DateTimeFormat('es-PR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Puerto_Rico'}).format(new Date(data.syncedAt));
    status('Actualizado: '+synced+' (Puerto Rico).'+(data.needsReview?' Hay facturas pendientes de validación.':'')+(data.hasRecords?'':' No hay registros disponibles para este cliente; confirma el estado con Lewar.'));
    const keys=new Set(data.invoices.map(i=>i.key));
    const invoices=[...data.invoices.map(i=>({...i,status:i.needsReview?'por-validar':i.balance===0?'saldada':'con-saldo'})),...data.paidInvoices.filter(i=>!keys.has(i.key))];
    const invoiceRows=invoices.map(i=>'<tr><td>'+escape(i.number)+(i.installment?' / '+escape(i.installment):'')+'</td><td>'+day(i.posting||i.date)+'</td><td>'+day(i.due)+'</td><td>'+usd(i.original)+'</td><td>'+usd(i.balance)+'</td><td>'+escape(label(i.status))+'</td></tr>');
    el('accountInvoices').innerHTML=invoiceRows.length?table(invoiceRows,['Factura','Fecha','Vencimiento','Importe original','Balance','Estado']):'<p>No hay facturas en los registros disponibles.</p>';
    const paymentRows=[...data.payments].sort((a,b)=>b.date.localeCompare(a.date)).map(p=>'<tr><td>'+day(p.date)+(p.dateBasis==='validacion'?'<small>Fecha de validación</small>':'')+'</td><td>'+escape(p.method)+'</td><td>'+escape(p.reference||'No documentada')+'</td><td>'+usd(p.amount)+'</td><td>'+escape(label(p.status))+(p.depositDate?'<small>Depósito: '+day(p.depositDate)+'</small>':'')+'</td><td>'+p.applications.map(a=>escape(a.number)+(a.installment?' / '+escape(a.installment):'')+': '+usd(a.amount)+' · '+escape(label(a.status))).join('<br>')+(p.unapplied?'<small>Sin aplicación: '+usd(p.unapplied)+'</small>':'')+'</td></tr>');
    el('accountPaymentRows').innerHTML=paymentRows.length?table(paymentRows,['Fecha','Método','Referencia / cheque','Monto','Estado','Facturas']):'<p>No hay pagos registrados en el historial disponible.</p>';
    el('accountHistoryNote').textContent='Los pagos recibidos, posdatados o pendientes no equivalen a fondos confirmados. El balance refleja la conciliación registrada en Control de cobros.'+(data.historyAvailableFrom?' Historial disponible desde '+day(data.historyAvailableFrom)+'.':'');
  }
  async function logout() {const old=token;clearToken();clearFigures();el('accountGate').hidden=false;el('accountLogout').hidden=true;el('accountCustomerSelect').hidden=true;status('Usa tu PIN autorizado para consultar tu estado de cuenta.');await refresh();if(old)try{await rpc('portal_access_logout',{p_session_token:old,p_device_id:device()})}catch{}await window.LewarMaintenance?.apply();}
  const visible=()=>!document.hidden&&!el('view-account').classList.contains('hidden');
  async function master(action,fields={}) {
    if(!token)throw Error('Entra con tu PIN autorizado.');
    const currentToken=token;
    const response=await fetch(URL+'/functions/v1/lewar-stock',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({...fields,action,sessionToken:currentToken,deviceId:device()}),cache:'no-store',signal:AbortSignal.timeout(20000)});
    const result=await response.json();
    if(!response.ok||!result.ok||token!==currentToken)throw Error(result.error||'No se pudo guardar el cambio.');
    if(action!=='masterRead')await refreshStock();
    return result;
  }
  async function uploadProductPhoto(sku,file) {
    if(!token)throw Error('Entra con tu PIN autorizado.');
    const currentToken=token;
    const response=await fetch(URL+'/functions/v1/lewar-stock',{method:'POST',headers:{'Content-Type':file.type,
      'Authorization':'Bearer '+currentToken,'X-Lewar-Photo-Sku':encodeURIComponent(sku),'X-Lewar-Device':encodeURIComponent(device())},
      body:file,cache:'no-store',signal:AbortSignal.timeout(45000)});
    const result=await response.json();
    if(!response.ok||!result.ok||token!==currentToken)throw Error(result.error||'No se pudo sustituir la foto.');
    await refreshStock();
    return result;
  }
  window.LewarAccount={login,refresh,refreshStock,logout,master,uploadProductPhoto,select:async id=>{customerId=id||null;generation++;data=null;clearFigures();await refresh()},print:()=>{if(data?.linked){document.body.classList.add('printingAccount');window.print();document.body.classList.remove('printingAccount')}}};
  el('accountPin').addEventListener('keydown',e=>{if(e.key==='Enter')login()});el('portalPin').addEventListener('keydown',e=>{if(e.key==='Enter')login('portalPin')});
  function refreshVisible(){if(visible())refresh();refreshStock();}
  window.addEventListener('focus',refreshVisible);document.addEventListener('visibilitychange',refreshVisible);setInterval(refreshVisible,60000);
  if(token){window.enterAccountPortal('Mi cuenta');refresh();refreshStock();}
  window.addEventListener('pagehide',()=>{data=null;clearFigures();window.setPortalStock?.(null)});window.addEventListener('pageshow',refreshVisible);

  let maintenanceState=null,maintenancePanel=null,maintenanceLocked=false,maintenanceStaffForm=false,maintenanceChecking=false,maintenanceTimer=null;
  const maintenanceActive=()=>maintenanceState?.enabled===true&&Date.parse(maintenanceState.starts_at)<=Date.now();
  function maintenancePanelElement(){
    if(maintenancePanel)return maintenancePanel;
    const node=document.createElement('section');node.id='portalMaintenanceScreen';node.setAttribute('role','main');
    node.style.cssText='position:fixed;inset:0;z-index:10000;overflow:auto;display:flex;align-items:center;justify-content:center;padding:24px;background:#092b49;font-family:Arial,Helvetica,sans-serif';
    node.innerHTML='<div style="max-width:600px;background:white;padding:48px 32px;border-radius:16px;border-top:6px solid #d5b65c;text-align:center;color:#17344d"><h1 style="font-size:32px;line-height:1.2;margin:0 0 20px">Portal bajo mantenimiento</h1><p id="portalMaintenanceMessage" style="font-size:17px;line-height:1.7"></p><button id="portalMaintenanceStaff" type="button" style="margin-top:24px;padding:12px 18px;border:1px solid #d0d8e0;border-radius:8px;background:white;color:#16466d;font-size:16px;cursor:pointer">Acceso de personal</button></div>';
    document.body.appendChild(node);maintenancePanel=node;
    el('portalMaintenanceStaff').addEventListener('click',()=>{
      maintenanceStaffForm=true;node.style.display='none';el('loginScreen').classList.remove('hidden');
      el('portalPinStatus').textContent=maintenanceState.message+' Acceso reservado al personal autorizado.';
      el('portalPin').focus();
    });
    return node;
  }
  async function applyMaintenance(){
    if(!maintenanceActive()){
      if(maintenancePanel)maintenancePanel.style.display='none';
      if(maintenanceLocked&&actorType!=='staff')el('loginScreen').classList.remove('hidden');
      maintenanceLocked=false;maintenanceStaffForm=false;return;
    }
    if(token&&actorType===null){
      if(maintenanceChecking)return;maintenanceChecking=true;const checkedToken=token;
      try{
        const response=await fetch(URL+'/rest/v1/rpc/portal_access_bootstrap',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+KEY,'Content-Type':'application/json'},
          body:JSON.stringify({p_session_token:checkedToken,p_device_id:device(),p_customer_id:null}),cache:'no-store',signal:AbortSignal.timeout(10000)});
        const result=await response.json();
        if(checkedToken!==token)return;
        actorType=response.ok&&result.ok&&result.actor?.type==='staff'?'staff':'client';
      }catch{if(checkedToken!==token)return;actorType='client';}
      finally{maintenanceChecking=false;}
    }
    if(!maintenanceActive())return;
    if(actorType==='staff'){
      if(maintenancePanel)maintenancePanel.style.display='none';
      maintenanceLocked=false;return;
    }
    if(token||!maintenanceLocked){clearToken();clearFigures();}
    maintenanceLocked=true;
    el('app').classList.add('hidden');el('loginScreen').classList.toggle('hidden',!maintenanceStaffForm);
    const panel=maintenancePanelElement();
    el('portalMaintenanceMessage').textContent=maintenanceState.message.replace(/^Portal bajo mantenimiento\.\s*/,'');
    panel.style.display=maintenanceStaffForm?'none':'flex';
  }
  async function refreshMaintenance(){
    try{
      const response=await fetch(URL+'/rest/v1/portal_maintenance?id=eq.true&select=enabled,starts_at,message',{
        headers:{apikey:KEY,Authorization:'Bearer '+KEY},cache:'no-store',signal:AbortSignal.timeout(10000)});
      const rows=await response.json(),row=Array.isArray(rows)?rows[0]:null;
      if(response.ok&&row&&typeof row.enabled==='boolean'&&Number.isFinite(Date.parse(row.starts_at))&&typeof row.message==='string')maintenanceState=row;
    }catch{}
    if(maintenanceTimer!==null)clearTimeout(maintenanceTimer);
    maintenanceTimer=null;
    if(maintenanceState?.enabled&&Date.parse(maintenanceState.starts_at)>Date.now())
      maintenanceTimer=setTimeout(applyMaintenance,Math.min(Date.parse(maintenanceState.starts_at)-Date.now()+5,2147483647));
    await applyMaintenance();
  }
  window.LewarMaintenance={refresh:refreshMaintenance,apply:applyMaintenance,active:maintenanceActive};
  refreshMaintenance();setInterval(refreshMaintenance,30000);
  window.addEventListener('focus',refreshMaintenance);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshMaintenance();});

})();

// Keep the custom-domain HTML copy consistent with the current catalog.
(function installVolumePromoDisplay(){
  'use strict';
  if(typeof window.initialPurchaseQuantity==='function'||typeof window.productCard!=='function'||typeof window.renderDetail!=='function')return;
  const originalCard=window.productCard,originalDetail=window.renderDetail,originalNotice=window.volumePriceNotice;
  const volumePromo=p=>{
    const promo=currentKey==='connected'?activePromo(p.sku):null;
    return Number.isSafeInteger(promo?.volume_cents)&&promo.volume_cents>0?promo:null;
  };
  window.initialPurchaseQuantity=p=>{
    const promo=volumePromo(p);
    return promo?Math.max(1,Math.min(99,promo.volume_min_qty||3)):1;
  };
  const style=document.createElement('style');
  style.dataset.lewarVolumePromo='20261211';
  style.textContent='.volumePromoNotice{width:100%;margin:8px 0 10px;padding:10px;border:1px solid #f1b3b7;border-radius:7px;background:#fff6f6;white-space:normal;overflow-wrap:anywhere}.volumePromoNotice strong{display:block;font-size:14px;line-height:1.4;color:#b5121b}.volumePromoNotice span{display:block;margin-top:6px;font-size:13px;line-height:1.4;color:#344054}.volumePromoNotice .promoValidity{font-size:12px;color:#526275}';
  document.head.appendChild(style);
  window.volumePriceNotice=function(p){
    const promo=volumePromo(p);
    if(!promo)return originalNotice(p);
    const minimum=promo.volume_min_qty||3,expiry=String(promo.valid_through).split('-').reverse().join('/');
    const regular=minimum>1?'<span>Compra de '+(minimum===2?'1 unidad':'1–'+(minimum-1)+' unidades')+': '+money(promo.price_cents/100)+' c/u</span>':'';
    return '<div class="volumePromoNotice"><strong>'+money(promo.volume_cents/100)+' c/u desde '+minimum+' unidades del mismo modelo</strong>'+regular+'<span class="promoValidity">Hasta el '+esc(expiry)+' o mientras dure el inventario.</span></div>';
  };
  window.productCard=function(p){
    const markup=originalCard(p),promo=volumePromo(p);
    if(!promo)return markup;
    const quantity=window.initialPurchaseQuantity(p),template=document.createElement('template');
    template.innerHTML=markup;
    const price=template.content.querySelector('.priceNow'),select=template.content.querySelector('select.qty'),regular=template.content.querySelector('.priceOld');
    if(price)price.textContent=money(unitPriceFor(p,quantity));
    if(regular)regular.innerHTML='&nbsp;';
    if(select){
      if(!Array.from(select.options).some(option=>Number(option.value)===quantity)){
        const option=document.createElement('option');option.value=String(quantity);option.textContent=String(quantity);select.appendChild(option);
      }
      for(const option of select.options)option.toggleAttribute('selected',Number(option.value)===quantity);
    }
    return template.innerHTML;
  };
  window.renderDetail=function(){
    const result=originalDetail.apply(this,arguments),p=ALL_PRODUCTS.find(product=>product.sku===selectedSku);
    if(!p||!volumePromo(p))return result;
    const quantity=window.initialPurchaseQuantity(p),wrap=document.getElementById('detailWrap'),count=document.getElementById('detailQty'),price=document.getElementById('detailUnitPrice');
    if(count)count.textContent=String(quantity);
    if(price)price.textContent=money(unitPriceFor(p,quantity));
    const regular=wrap?.querySelector('.reg');if(regular)regular.textContent='';
    return result;
  };
  if(currentKey==='connected'){
    renderDashboard();renderCatalog();renderFavorites();
    if(!document.getElementById('view-detail')?.classList.contains('hidden'))renderDetail();
  }
})();



// Frame only the active December campaign; ordinary catalog items keep their style.
(function installChristmasOfferFrame(){
  'use strict';
  if(typeof window.productCard!=='function'||document.querySelector('style[data-lewar-christmas-frame]'))return;
  const style=document.createElement('style');
  style.dataset.lewarChristmasFrame='20261211';
  style.textContent=[
    '.productCard.christmasOfferCard{border:2px solid #216348!important;box-shadow:inset 0 0 0 2px #fff,inset 0 0 0 3px #d6b15e,0 4px 14px rgba(20,72,49,.10)!important;background:#fff!important;padding:12px!important}',
    '.productCard.christmasOfferCard:hover{border-color:#154c35!important;box-shadow:inset 0 0 0 2px #fff,inset 0 0 0 3px #d6b15e,0 7px 20px rgba(20,72,49,.16)!important}',
    '.christmasOfferTag{display:flex;align-items:center;justify-content:center;gap:8px;background:#215d43;color:#fff;border:1px solid #d6b15e;border-radius:5px;padding:7px 6px;margin:0 0 10px;font-size:13px;font-weight:800;line-height:1.25;text-align:center}',
    '.christmasOfferTag span{color:#f4d488;font-size:15px;line-height:1}',
    '.christmasOfferCard .volumePromoNotice{border-color:#d7bc79;background:#fffaf0}',
    '.christmasOfferCard .volumePromoNotice strong{color:#93421e}'
  ].join('');
  document.head.appendChild(style);
  const originalCard=window.productCard;
  window.productCard=function(p){
    const markup=originalCard(p);
    const promo=currentKey==='connected'?activePromo(p.sku):null;
    if(!promo||promo.valid_through!=='2026-12-31')return markup;
    const label='<div class="christmasOfferTag"><span aria-hidden="true">✦</span>Especial de Navidad<span aria-hidden="true">✦</span></div>';
    return markup.replace('<article class="productCard">','<article class="productCard christmasOfferCard">'+label);
  };
  if(currentKey==='connected'){renderDashboard();renderCatalog();renderFavorites();}
})();


// Optional holiday music: create audio only after an explicit listener click.
(function installChristmasMusic(){
  'use strict';
  const actions=document.querySelector('.topActions');
  if(!actions||document.getElementById('christmasMusicToggle')||!puertoRicoDate().startsWith('2026-12'))return;
  const style=document.createElement('style');
  style.textContent=[
    '.christmasMusic{position:relative;flex:none}',
    '.christmasMusicButton{display:flex;align-items:center;justify-content:center;gap:7px;border:1px solid #d6b15e;border-radius:20px;background:#215d43;color:white;padding:8px 12px;min-height:36px;font-size:13px;font-weight:700;white-space:nowrap}',
    '.christmasMusicButton:hover{background:#184d36}.christmasMusicButton:focus-visible{outline:3px solid #f4d488;outline-offset:3px}.christmasMusicButton[aria-pressed="true"]{background:#7d2530}',
    '.christmasMusicControls{position:absolute;top:calc(100% + 10px);right:0;width:220px;padding:13px;background:#fff;border:1px solid #d6b15e;border-radius:10px;box-shadow:0 5px 20px #092c3840;color:#344054;font-size:13px;z-index:80}',
    '.christmasMusicControls[hidden]{display:none}.christmasMusicVolume{display:flex;gap:8px;align-items:center}.christmasMusicVolume input{width:110px;accent-color:#215d43}.christmasMusicStatus{display:block;margin-top:7px;line-height:1.4;color:#526275;font-size:12px}',
    '@media(max-width:1100px){.christmasMusicButton{padding:8px 10px}.christmasMusicLabel{display:none}.christmasMusicButton{width:38px;height:38px;padding:0}.christmasMusicControls{right:-18px}}'
  ].join('');
  document.head.appendChild(style);
  const widget=document.createElement('div');
  widget.className='christmasMusic';
  widget.innerHTML='<button type="button" id="christmasMusicToggle" class="christmasMusicButton" aria-label="Activar música navideña" aria-pressed="false" aria-controls="christmasMusicControls" title="Activar música navideña"><span class="christmasMusicIcon" aria-hidden="true">♫</span><span class="christmasMusicLabel">Música navideña</span></button><div id="christmasMusicControls" class="christmasMusicControls" hidden><label class="christmasMusicVolume">Volumen <input id="christmasMusicVolume" type="range" min="0" max="100" step="1" value="25" aria-label="Volumen de música navideña"><output id="christmasMusicVolumeValue" for="christmasMusicVolume">25%</output></label><span class="christmasMusicStatus" id="christmasMusicStatus" role="status" aria-live="polite">Campanitas navideñas · instrumental</span></div>';
  actions.prepend(widget);
  const button=widget.querySelector('button'),controls=widget.querySelector('.christmasMusicControls'),slider=widget.querySelector('input'),output=widget.querySelector('output'),status=widget.querySelector('[role="status"]');
  let context=null,master=null,playing=false,busy=false,timer=null,nextCycle=0;
  let volume=25;
  try{
    const saved=localStorage.getItem('lewar-christmas-volume-v1');
    if(saved!==null&&saved.trim()!==''&&Number.isFinite(Number(saved)))volume=Math.max(0,Math.min(100,Number(saved)));
  }catch{}
  slider.value=String(volume);output.value=volume+'%';
  function updateUi(){
    button.setAttribute('aria-pressed',String(playing));
    button.setAttribute('aria-label',playing?'Pausar música navideña':'Activar música navideña');
    button.title=playing?'Pausar música navideña':'Activar música navideña';
    button.querySelector('.christmasMusicIcon').textContent=playing?'Ⅱ':'♫';
    button.querySelector('.christmasMusicLabel').textContent=playing?'Pausar música':'Música navideña';
    controls.hidden=!playing;
  }
  // A gentle bell arrangement of the traditional Jingle Bells melody.
  // Each bar is four beats; a short quiet ending separates repetitions.
  const bars=[
    [[76,1],[76,1],[76,2]],[[76,1],[76,1],[76,2]],[[76,1],[79,1],[72,1.5],[74,.5]],[[76,4]],
    [[77,1],[77,1],[77,1.5],[77,.5]],[[77,1],[76,1],[76,1],[76,1]],[[76,1],[74,1],[74,1],[76,1]],[[74,2],[79,2]],
    [[76,1],[76,1],[76,2]],[[76,1],[76,1],[76,2]],[[76,1],[79,1],[72,1.5],[74,.5]],[[76,4]],
    [[77,1],[77,1],[77,1],[77,1]],[[77,1],[76,1],[76,1],[76,1]],[[79,1],[79,1],[77,1],[74,1]],[[72,4]]
  ];
  const harmony=[[48,60,64,67],[48,60,64,67],[48,60,64,67],[48,60,64,67],[41,53,57,60],[48,60,64,67],[43,55,59,62],[43,55,59,62],[48,60,64,67],[48,60,64,67],[48,60,64,67],[48,60,64,67],[41,53,57,60],[48,60,64,67],[43,55,59,62],[48,60,64,67]];
  const beat=.6,cycleLength=66*beat;
  const frequency=midi=>440*Math.pow(2,(midi-69)/12);
  function tone(hz,start,duration,peak,type='sine'){
    const oscillator=context.createOscillator(),gain=context.createGain();
    oscillator.type=type;oscillator.frequency.value=hz;
    gain.gain.setValueAtTime(.00001,start);
    gain.gain.linearRampToValueAtTime(peak,start+.012);
    gain.gain.exponentialRampToValueAtTime(.00001,start+duration);
    oscillator.connect(gain);gain.connect(master);
    oscillator.onended=()=>{oscillator.disconnect();gain.disconnect();};
    oscillator.start(start);oscillator.stop(start+duration+.03);
  }
  function bell(midi,start,beats){
    const hz=frequency(midi),duration=Math.min(1.6,beats*beat+.35);
    tone(hz,start,duration,.14);
    tone(hz*2.76,start,Math.min(.7,duration),.024);
    tone(hz*5.4,start,Math.min(.3,duration),.006);
  }
  function scheduleCycle(start){
    for(let index=0;index<bars.length;index++){
      const barStart=start+index*4*beat,chord=harmony[index];
      for(let note=1;note<chord.length;note++)tone(frequency(chord[note]),barStart+.02,3.7*beat,.009,'triangle');
      tone(frequency(chord[0]),barStart,1.8*beat,.035);
      tone(frequency(chord[0]+7),barStart+2*beat,1.8*beat,.024);
      let position=barStart;
      for(const [midi,length] of bars[index]){bell(midi,position,length);position+=length*beat;}
    }
  }
  function schedule(){
    if(!playing||!context)return;
    if(nextCycle<context.currentTime+.8){scheduleCycle(nextCycle);nextCycle+=cycleLength;}
  }
  async function pause(){
    playing=false;
    if(timer!==null){clearInterval(timer);timer=null;}
    updateUi();
    if(context?.state==='running')await context.suspend();
  }
  button.addEventListener('click',async()=>{
    if(busy)return;
    busy=true;button.disabled=true;
    try{
      if(playing){await pause();return;}
      const Audio=window.AudioContext||window.webkitAudioContext;
      if(!Audio)throw Error('unsupported');
      if(!context||context.state==='closed'){
        context=new Audio();
        master=context.createGain();master.gain.value=volume/100*.5;master.connect(context.destination);
        nextCycle=context.currentTime+.08;
      }
      await context.resume();
      if(context.state!=='running')throw Error('suspended');
      playing=true;
      if(nextCycle<context.currentTime)nextCycle=context.currentTime+.08;
      status.textContent='Campanitas navideñas · instrumental';
      updateUi();schedule();timer=setInterval(schedule,250);
    }catch{
      await pause().catch(()=>{});controls.hidden=false;
      status.textContent='No se pudo activar el audio. Pulsa de nuevo para intentar.';
    }finally{busy=false;button.disabled=false;}
  });
  slider.addEventListener('input',()=>{
    volume=Math.max(0,Math.min(100,Number(slider.value)||0));
    output.value=volume+'%';
    if(master&&context)master.gain.setTargetAtTime(volume/100*.5,context.currentTime,.08);
    try{localStorage.setItem('lewar-christmas-volume-v1',String(volume));}catch{}
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing)pause().catch(()=>{});});
  const app=document.getElementById('app');
  if(app)new MutationObserver(()=>{if(app.classList.contains('hidden')&&playing)pause().catch(()=>{});}).observe(app,{attributes:true,attributeFilter:['class']});
  window.addEventListener('pagehide',()=>{playing=false;updateUi();if(timer!==null){clearInterval(timer);timer=null;}context?.close().catch(()=>{});});
})();
