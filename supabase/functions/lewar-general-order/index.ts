
import { PDFDocument, StandardFonts, rgb, degrees } from "npm:pdf-lib@1.17.1";
const URL=Deno.env.get("SUPABASE_URL")||"";
const SERVICE=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
const MAIL_KEY=Deno.env.get("SMTP2GO_API_KEY")||"";
const ORIGIN="https://lewarlogdistributors15-afk.github.io";
const ALLOWED_ORIGINS = new Set([ORIGIN, 'https://www.lewardistributors.com']);
const RECIPIENT="ksola@lewardistributors.com";
const INTERNAL_CC=["rolivencia@lewardistributors.com","vcruz@lewardistributors.com","jolivencia@lewardistributors.com","etorres@lewardistributors.com"];
const AGING_ENDPOINT="https://wbahyotiggsjtqvqpjio.supabase.co/functions/v1/portal-order-aging-sync";
const validEmail=value=>typeof value==="string"&&value.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
const staffNames=new Set(["ksola","rolivencia","etorres","vcruz","jolivencia"]);
const SENDER="etorres@lewardistributors.com";
const TAB="lewar_general_portal_orders";
const DEMO_TAB="lewar_general_demo_orders";
const DEMO_CUSTOMER_NAME="LEWAR · DEMO DE PEDIDOS";
const DEMO_CUSTOMER_CODE="DEMO-ORDENES";
const orderReference=(id,demo=false)=>(demo?"DEMO-":"LG-")+id.slice(0,8).toUpperCase();
const USD = cents => new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(Number(cents)/100);
const clean = value => String(value??"").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^\x20-\x7e]/g," ").trim();
function json(v,status=200,origin=""){return Response.json(v,{status,headers:{"Cache-Control":"no-store","Vary":"Origin",...(ALLOWED_ORIGINS.has(origin)?{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"POST,OPTIONS","Access-Control-Allow-Headers":"content-type"}:{})}});}
function err(text,status=400,origin=""){return json({ok:false,error:text},status,origin);}
async function api(path, method="GET", body=undefined,prefer="") {
 const headers={"apikey":SERVICE,"Authorization":"Bearer "+SERVICE,"Content-Type":"application/json"};
 if(prefer) headers["Prefer"]=prefer;
 const res=await fetch(URL+"/rest/v1/"+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),redirect:"error",signal:AbortSignal.timeout(12000)});
 if(!res.ok)throw Error("Database request failed ("+res.status+")");
 if(res.status===204)return null;
 return await res.json();
}
const query=(table,params)=>table+"?"+new URLSearchParams(params).toString();
async function orderBootstrap(body){
 if(typeof body.sessionToken!=="string"||!/^[A-Za-z0-9_-]{32,200}$/.test(body.sessionToken)||
    typeof body.deviceId!=="string"||body.deviceId.length<20||body.deviceId.length>1000)return null;
 const bootstrap=await api("rpc/portal_access_bootstrap","POST",{p_session_token:body.sessionToken,p_device_id:body.deviceId,p_customer_id:null});
 return bootstrap?.ok?bootstrap:null;
}
async function orderingStaff(bootstrap){
 if(bootstrap?.actor?.type!=="staff"||!bootstrap.actor.id)return null;
 const rows=await api(query("portal_staff_users",{id:"eq."+bootstrap.actor.id,select:"id,username,display_name,role,active,can_create_orders",limit:"1"}));
 const staff=rows?.[0];
 if(!staff?.active||staff.can_create_orders!==true)return null;
 const allowedRoles={ksola:"admin",ldonate:"seller"};
 if(Object.hasOwn(allowedRoles,staff.username)&&allowedRoles[staff.username]===staff.role)return {...staff,canManageOrders:staff.username==="ksola"};
 // Only the existing portal owner may use the master account to prepare customer orders.
 // Ownership is checked against the server record on every request, never a browser role.
 const owned=await api(query("lewar_b2b_owner",{staff_id:"eq."+staff.id,select:"staff_id",limit:"1"}));
 return Array.isArray(owned)&&owned.some(row=>row.staff_id===staff.id)?{...staff,canManageOrders:staff.username==="etorres"}:null;
}
function orderCustomers(bootstrap){
 return (Array.isArray(bootstrap?.customers)?bootstrap.customers:[]).filter(c=>
  c?.id&&c.name&&c.clientCode!==DEMO_CUSTOMER_CODE&&c.name!==DEMO_CUSTOMER_NAME);
}
async function authorized(body,manager=null){
 const bootstrap=await orderBootstrap(body);
 if(!bootstrap)return null;
 let id=bootstrap.actor?.id,staff=null;
 if(bootstrap.actor?.type==="staff"){
  if(manager&&manager.id!==bootstrap.actor.id)return null;
  staff=manager||await orderingStaff(bootstrap);
  if(!staff||typeof body.customerId!=="string"||!/^[a-f0-9-]{36}$/i.test(body.customerId)||
     !orderCustomers(bootstrap).some(c=>c.id===body.customerId))return null;
  id=body.customerId;
 }else if(bootstrap.actor?.type!=="client")return null;
 const customers=await api(query("portal_client_customers",{id:"eq."+id,select:"id,name,client_code,active,requires_order_details,catalog_policy",limit:"1"}));
 const customer=customers?.[0];
 return customer?.active?{...customer,orderingStaff:staff,managementOverride:!!manager}:null;
}
async function staffFor(body){
 if(typeof body?.sessionToken!=="string"||!/^[A-Za-z0-9_-]{32,200}$/.test(body.sessionToken)||
 typeof body?.deviceId!=="string"||body.deviceId.length<20||body.deviceId.length>1000)return null;
 const bootstrap=await api("rpc/portal_access_bootstrap","POST",{
  p_session_token:body.sessionToken,p_device_id:body.deviceId,p_customer_id:null
 });
 if(!bootstrap?.ok||bootstrap.actor?.type!=="staff"||!bootstrap.actor.id)return null;
 const staffRows=await api(query("portal_staff_users",{id:"eq."+bootstrap.actor.id,select:"id,username,display_name,role,active,can_create_orders",limit:"1"}));
 const user=staffRows?.[0];
 if(!user?.active||!staffNames.has(user.username))return null;
 const roles=await api(query("lewar_b2b_staff_access",{staff_id:"eq."+user.id,select:"portal_role",limit:"1"}));
 const owned=await api(query("lewar_b2b_owner",{staff_id:"eq."+user.id,select:"staff_id",limit:"1"}));
 if(!["admin","catalog"].includes(roles?.[0]?.portal_role)&&!owned?.length)return null;
 return {...user,canManageOrders:user.role==="admin"&&(
  user.username==="ksola"&&roles?.[0]?.portal_role==="admin"||
  user.username==="etorres"&&owned?.some(row=>row.staff_id===user.id))};
}
const orderStatus=order=>order?.totals?.order_status==="cancelled"?"cancelled":"pending_invoice";
const EDIT_WINDOW_MS=15*60*1000;
const OFFICE_MESSAGE="Han pasado los 15 minutos para hacer cambios. Llama a la oficina al 787-690-9715.";
const orderRevision=order=>Number.isSafeInteger(order?.totals?.order_revision)?order.totals.order_revision:0;
const editDeadline=order=>new Date(Date.parse(order.created_at)+EDIT_WINDOW_MS).toISOString();
const withinEditWindow=order=>Number.isFinite(Date.parse(order?.created_at))&&Date.now()>=Date.parse(order.created_at)&&Date.now()<Date.parse(order.created_at)+EDIT_WINDOW_MS;
function canEditIdentity(order,customer){
 const staff=customer?.orderingStaff;
 return customer?.managementOverride===true&&staff?.canManageOrders===true||!staff||
  (staff.username==="ksola"&&staff.role==="admin"&&order?.totals?.created_by_staff?.id===staff.id);
}
function canEditOrder(order,customer){
 return canEditIdentity(order,customer)&&(customer?.managementOverride===true||withinEditWindow(order))&&orderStatus(order)!=="cancelled";
}
function canCancelOrder(order,customer){
 const staff=customer?.orderingStaff;
 if(customer?.managementOverride===true&&staff?.canManageOrders===true)return orderStatus(order)!=="cancelled";
 return staff?.username==="ksola"&&staff.role==="admin"&&
  order?.totals?.created_by_staff?.id===staff.id&&withinEditWindow(order)&&orderStatus(order)!=="cancelled";
}
function editableOrder(order,customer){
 return {id:order.id,reference:orderReference(order.id),createdAt:order.created_at,
  customerName:order.customer_name,revision:orderRevision(order),status:orderStatus(order),
  editDeadline:customer?.managementOverride?null:editDeadline(order),managementOverride:customer?.managementOverride===true,
  canEdit:customer?.catalog_policy!=="pending_private"&&canEditOrder(order,customer),canCancel:canCancelOrder(order,customer),
  requiresOrderDetails:customer?.requires_order_details===true,
  catalogPrivate:customer?.catalog_policy==="private",
  deliveryTown:order.totals.delivery_town||"",orderedBy:order.totals.ordered_by||"",
  lines:order.lines,note:order.note||"",ivuRate:order.totals.ivu_percent??11.5,
  subtotalCents:order.totals.subtotal_cents,taxCents:order.totals.ivu_cents,totalCents:order.totals.total_cents};
}
async function privateCatalog(customer){
 if(customer?.catalog_policy!=="private")return [];
 const rows=await api(query("lewar_b2b_customer_products",{customer_id:"eq."+customer.id,active:"eq.true",
  select:"sku,brand,category,description,upc,unit_cents,source_edition",order:"sort_order.asc,sku.asc",limit:"1000"}));
 if(!Array.isArray(rows)||!rows.length)throw Error("El catálogo exclusivo no está disponible. Contacta a Lewar.");
 return rows.map(row=>({sku:row.sku,brand:row.brand,category:row.category,description:row.description||"",upc:row.upc||"",
  saleCents:Number.isSafeInteger(row.unit_cents)&&row.unit_cents>0?row.unit_cents:null,sourceEdition:row.source_edition}));
}
function orderDelivery(body,customer,previous=null){
 if(!customer.requires_order_details)return {};
 function required(value,label,max){
  if(typeof value!=="string"||/[\u0000-\u001f\u007f]/.test(value))throw Error("Completa "+label+".");
  const text=value.normalize("NFKC").replace(/\s+/g," ").trim();
  if(text.length<2||text.length>max||!/[\p{L}]/u.test(text))throw Error("Completa "+label+".");
  return text;
 }
 return {delivery_town:required(body.deliveryTown===undefined?previous?.totals?.delivery_town:body.deliveryTown,"el pueblo de entrega",80),
  ordered_by:required(body.orderedBy===undefined?previous?.totals?.ordered_by:body.orderedBy,"el nombre de quien hace la orden",120)};
}
async function syncKey(){
 const secret=await api("lewar_order_sync_secret?id=eq.true&select=sync_key&limit=1");
 const key=secret?.[0]?.sync_key;
 if(typeof key!=="string"||!/^[a-f0-9]{64}$/.test(key))throw Error("Sync configuration unavailable");
 return key;
}
async function orderPipelineStates(ids){
 if(!ids.length)return new Map();
 const response=await fetch(AGING_ENDPOINT,{method:"POST",headers:{"Content-Type":"application/json","x-lewar-order-sync":await syncKey()},
  body:JSON.stringify({action:"statuses",orderIds:ids}),redirect:"error",signal:AbortSignal.timeout(18000)});
 const result=await response.json().catch(()=>null);
 if(!response.ok||!result?.ok||!Array.isArray(result.orders))throw Error("No se pudo verificar el estado de facturacion. Actualiza las ordenes.");
 return new Map(result.orders.map(row=>[row.source_order_id,row]));
}
const pipelineEditable=state=>!state||state.status==="pending_invoice"&&!state.invoice_number&&!state.invoiced_at;
async function syncAging(order,action="create",change={}){
 const key=await syncKey();
 const payload={
  id:order.id,requestKey:order.request_key,customerId:order.customer_id,
  customerCode:order.customer_code||null,customerName:order.customer_name,
  customerEmail:order.customer_email||null,lines:order.lines,totals:order.totals,
  createdAt:order.created_at,notes:order.note,action,...change
 };
 const response=await fetch(AGING_ENDPOINT,{method:"POST",
  headers:{"Content-Type":"application/json","x-lewar-order-sync":key},
  body:JSON.stringify(payload),redirect:"error",signal:AbortSignal.timeout(18000)});
 const result=await response.json().catch(()=>null);
 if(!response.ok||!result?.ok){
  const error=Error(response.status===410?OFFICE_MESSAGE:response.status===409?"La orden cambio o ya fue facturada. Actualiza el historial; para ayuda llama al 787-690-9715.":"No se pudo confirmar el cambio en Finanzas. Vuelve a intentarlo con la misma solicitud.");
  error.status=[409,410].includes(response.status)?response.status:503;throw error;
 }
 return result;
}
async function getOrder(id,customerId,table=TAB){
 const list=await api(query(table,{id:"eq."+id,customer_id:"eq."+customerId,select:"*",limit:"1"}));
 return list?.[0]||null;
}
function ivuUnits(rate){
 const units=Math.round(rate*1000);
 if(typeof rate!=="number"||!Number.isFinite(rate)||rate<0||rate>100||Math.abs(rate-units/1000)>1e-9)
  throw Error("El IVU debe ser un porcentaje entre 0 y 100, con hasta tres decimales.");
 return units;
}
async function computeLines(input,allowPricingOverride=false,previousOrder=null,customer=null){
 const exclusive=customer?.catalog_policy==="private";
 const items=input?.items;
 if(!Array.isArray(items)||items.length<1||items.length>30)throw Error("Selecciona de 1 a 30 equipos.");
 const requested=new Map(),manualPrices=new Map();
 for(const row of items){
  const sku=String(row?.sku??"").trim().toUpperCase();
  const q=row?.quantity;
  if(!/^[A-Z0-9][A-Z0-9._ /+()"'-]{0,79}$/.test(sku)||!Number.isSafeInteger(q)||q<1||q>99||requested.has(sku))
   throw Error("Verifica los modelos y las cantidades.");
  requested.set(sku,q);
  if(allowPricingOverride&&Object.hasOwn(row,"unitPriceCents")){
   if(!Number.isSafeInteger(row.unitPriceCents)||row.unitPriceCents<=0||row.unitPriceCents>100000000)
    throw Error("Revisa el precio unitario de "+sku+". Debe ser mayor que cero y tener hasta dos decimales.");
   manualPrices.set(sku,row.unitPriceCents);
  }
 }
 const puertoRicoDay=Object.fromEntries(new Intl.DateTimeFormat("en-US",{timeZone:"America/Puerto_Rico",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date()).map(x=>[x.type,x.value]));
 const today=puertoRicoDay.year+"-"+puertoRicoDay.month+"-"+puertoRicoDay.day;
 const [snapshotRows,editRows,promoRows,exclusiveRows]=await Promise.all([
  api(query("lewar_stock_snapshot",{id:"eq.1",select:"as_of,items,portal_sale_items",limit:"1"})),
  api("lewar_b2b_product_edits?select=sku,sale_cents,volume_3_cents,volume_6_cents,available_qty&limit=1000"),
  exclusive?[]:api(query("lewar_b2b_promo_offers",{valid_through:"gte."+today,select:"sku,price_cents,volume_cents,volume_min_qty",limit:"1000"})),
  exclusive?privateCatalog(customer):[]
 ]);
 const snapshot=snapshotRows?.[0];
 if(!snapshot||!snapshot.as_of||!Array.isArray(snapshot.items)||!exclusive&&!Array.isArray(snapshot.portal_sale_items))
  throw Error("Las existencias y precios oficiales no están disponibles.");
 const stocks=new Map(snapshot.items.filter(x=>exclusive||x?.portal===true).map(x=>[String(x.sku||"").trim().toUpperCase(),x]));
 const customerPrices=new Map(exclusiveRows.map(row=>[row.sku,row.saleCents]));
 const prices=new Map((snapshot.portal_sale_items||[]).map(x=>[String(x.sku||"").trim().toUpperCase(),x.cents]));
 const changes=new Map((editRows||[]).map(x=>[String(x.sku||"").trim().toUpperCase(),x]));
 const promos=new Map((promoRows||[]).map(x=>[String(x.sku||"").trim().toUpperCase(),x]));
 const lines=[];
 for(const [sku,quantity] of requested){
  if(exclusive&&!customerPrices.has(sku))throw Error("El modelo "+sku+" no pertenece al catálogo exclusivo de este cliente.");
  if(exclusive&&!Number.isSafeInteger(customerPrices.get(sku)))throw Error("El precio del modelo "+sku+" está por confirmar.");
  const s=stocks.get(sku),c=changes.get(sku);
  const previousLine=previousOrder?.lines?.find(line=>line.sku===sku);
  const agreedPrice=previousLine?.manual_price===true?previousLine.unit_cents:undefined;
  if(!s||!Number.isSafeInteger(s.onHand))throw Error("El modelo "+sku+" no está autorizado para pedidos.");
  const qty=Number.isSafeInteger(c?.available_qty)?c.available_qty:s.onHand;
  if(qty<quantity)throw Error("La cantidad solicitada de "+sku+" requiere confirmación con Lewar. Ajusta la orden o contacta a nuestro equipo.");
  const promo=promos.get(sku);
  const promoAmount=promo&&quantity>=(promo.volume_min_qty||3)&&Number.isSafeInteger(promo.volume_cents)&&promo.volume_cents>0?promo.volume_cents:promo?.price_cents;
  const tierAmount=quantity>=6?c?.volume_6_cents:quantity>=3?c?.volume_3_cents:c?.sale_cents;
  const cents=manualPrices.has(sku)?manualPrices.get(sku):agreedPrice!==undefined?agreedPrice:exclusive?customerPrices.get(sku):Number.isSafeInteger(promoAmount)&&promoAmount>0?promoAmount:
    Number.isSafeInteger(tierAmount)&&tierAmount>0?tierAmount:
    Number.isSafeInteger(c?.sale_cents)&&c.sale_cents>0?c.sale_cents:prices.get(sku);
  if(!Number.isSafeInteger(cents)||cents<=0||cents>100000000)throw Error("El precio del modelo "+sku+" está por confirmar.");
  lines.push({sku,quantity,unit_cents:cents,total_cents:quantity*cents,stock_source:Number.isSafeInteger(c?.available_qty)?"portal":"sap",
   ...(manualPrices.has(sku)||agreedPrice!==undefined?{manual_price:true}:{})});
 }
 const subtotal=lines.reduce((a,b)=>a+b.total_cents,0);
 const count=lines.reduce((a,b)=>a+b.quantity,0);
 const discount=0; // No aplicar descuentos globales adicionales sin aprobación de Karla.
 const rateUnits=ivuUnits(allowPricingOverride&&Object.hasOwn(input,"ivuRate")?input.ivuRate:previousOrder?.totals?.ivu_percent??11.5);
 const ivu=Math.round((subtotal-discount)*rateUnits/100000);
 return {lines,totals:{subtotal_cents:subtotal,discount_cents:discount,ivu_cents:ivu,total_cents:subtotal-discount+ivu,ivu_percent:rateUnits/1000,stock_date:snapshot.as_of,unit_count:count,...(exclusive?{catalog_policy:"private"}:{})}};
}
function b64(bytes){
 let out="";for(let i=0;i<bytes.length;i+=32768)out+=String.fromCharCode(...bytes.slice(i,i+32768));
 return btoa(out);
}
async function createPdf(order,demo=false){
 const cancelled=orderStatus(order)==="cancelled";
 const taxRate=order.totals.ivu_percent??11.5;
 const doc=await PDFDocument.create();
 const font=await doc.embedFont(StandardFonts.Helvetica);
 const bold=await doc.embedFont(StandardFonts.HelveticaBold);
 const blue=rgb(.025,.39,.66),gold=rgb(.98,.72,.10),ink=rgb(.09,.16,.23),gray=rgb(.42,.48,.54),light=rgb(.94,.96,.975);
 let logo=null;
 try{
  const res=await fetch(ORIGIN+"/documentos-clientes/expo-muebles/lewar-logo.png",{signal:AbortSignal.timeout(3000)});
  if(res.ok)logo=await doc.embedPng(await res.arrayBuffer());
 }catch{}
 const date=new Intl.DateTimeFormat("en-US",{timeZone:"America/Puerto_Rico",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(order.created_at));
 const ref=orderReference(order.id,demo);
 const pages=[];let page,y;
 function line(x1,y1,x2,y2,color=blue,weight=.65,dash=null){page.drawLine({start:{x:x1,y:y1},end:{x:x2,y:y2},color,thickness:weight,...(dash?{dashArray:dash}:{})});}
 function txt(t,x,yy,size=9,weight=false,color=ink){page.drawText(clean(t).slice(0,180),{x,y:yy,size,font:weight?bold:font,color});}
 function section(){
  page=doc.addPage([612,792]);pages.push(page);
  const watermark='EXCLUSIVO PARA '+clean(order.customer_name).toUpperCase();
  const markSize=Math.min(15,480/bold.widthOfTextAtSize(watermark,1));
  for(const markY of [110,280,450,620])page.drawText(watermark,{x:50,y:markY,size:markSize,font:bold,color:rgb(.60,.65,.72),opacity:.38,rotate:degrees(12)});
  y=748;
  txt("Lewar LogDistributors Inc.",38,y,12,true);
  txt("Carr. 111 Km. 13.3 Hato Arriba",38,y-14,8);
  txt("San Sebastian, Puerto Rico 00685",38,y-27,8);
  txt("(787) 629 - 9715",38,y-40,8);
  if(logo)page.drawImage(logo,{x:275,y:y-22,width:62,height:62});
  page.drawRectangle({x:388,y:y+1,width:5,height:19,color:gold});
  txt(demo?"ORDEN DE PRUEBA":cancelled?"ORDEN CANCELADA":"ORDEN DE PEDIDO",400,y+5,14,true);
  txt(demo?"Demostracion del portal de Lewar":"Basada en formato AR Invoice de Lewar",390,y-17,8,false,gray);
  txt(demo?"Uso exclusivo para demostracion":orderRevision(order)>0?"Revision "+orderRevision(order)+" - No es una factura":"No es una factura contabilizada",390,y-30,8,false,gray);
  line(38,y-55,574,y-55,blue,.75,[2,3]);y-=76;
 }
 function cols(){
  page.drawRectangle({x:38,y:y-3,width:536,height:23,color:light});
  txt("Descripcion / Modelo",44,y+4,8,true);
  txt("Cant.",305,y+4,8,true);
  txt("UoM",350,y+4,8,true);
  txt("Precio",404,y+4,8,true);
  txt("Tax %",472,y+4,8,true);
  txt("Total",530,y+4,8,true);y-=27;
 }
 function nextIf(height){if(y-height<94){section();cols();}}
 function field(label,value,x,top,width=200){
  txt(label,x,top,8,false,gray);
  txt(value,x,top-16,9,true);
  line(x,top-22,x+width,top-22,blue,.5,[2,3]);
 }
 section();
 field("Numero de orden",ref,38,y,160);
 field("Fecha documento",date,216,y,140);
 field("Moneda","USD",374,y,90);
 y-=55;
 field("Cliente",order.customer_name,38,y,320);
 field("Codigo cliente",order.customer_code||"Por confirmar",387,y,185);
 y-=52;
 field("Referencia de cliente",order.totals.ordered_by?"Solicitada por "+order.totals.ordered_by:order.totals.created_by_staff?"Preparada por "+order.totals.created_by_staff.name:"Solicitud desde Portal General",38,y,320);
 field("Terminos de pago","Por confirmar",387,y,185);
 y-=51;
 field("Pueblo de entrega",order.totals.delivery_town||"Pendiente de confirmacion",38,y,535);
 y-=54;
 cols();
 for(let i=0;i<order.lines.length;i++){
  const l=order.lines[i];
  nextIf(54);
  txt(String(i+1).padStart(3,"0"),44,y-3,8,false,gray);
  txt(l.sku,68,y-3,10,true);
  txt(String(l.quantity),311,y-3,9);
  txt("EA",350,y-3,9);
  txt(USD(l.unit_cents),402,y-3,9);
  txt(Number(taxRate).toFixed(3),473,y-3,8);
  txt(USD(l.total_cents),527,y-3,9);
  txt("Modelo "+l.sku+"  |  Series: pendientes de facturacion",68,y-18,7,false,gray);
  line(38,y-25,574,y-25,light,.65);
  y-=43;
 }
 nextIf(185);
 y-=18;line(38,y,574,y,blue,2);y-=23;
 txt("Tax Details",40,y,10,true);
 txt("Invoice-style Order Summary",345,y,10,true);
 y-=27;
 txt("Tax Code",40,y,8,true);
 txt("Tax %",151,y,8,true);
 txt("Taxable Net",221,y,8,true);
 txt("Tax",309,y,8,true);
 txt("Subtotal",399,y,9);
 txt(USD(order.totals.subtotal_cents),511,y,9,true);
 y-=22;
 txt("IVU",40,y,9);
 txt(Number(taxRate).toFixed(3),151,y,9);
 txt(USD(order.totals.subtotal_cents-order.totals.discount_cents),221,y,9);
 txt(USD(order.totals.ivu_cents),309,y,9);
 txt("Descuento",399,y,9);
 txt("-"+USD(order.totals.discount_cents),511,y,9,true);y-=22;
 txt("IVU "+taxRate+"%",399,y,9);
 txt(USD(order.totals.ivu_cents),511,y,9,true);y-=28;
 line(389,y+12,574,y+12,blue,1);
 page.drawRectangle({x:390,y:y-14,width:4,height:25,color:gold});
 txt("TOTAL",404,y,13,true);
 txt(USD(order.totals.total_cents),496,y,12,true);y-=53;
 txt("Comentarios:",40,y,9,true);
 y-=15;
 const note=clean(order.note)||"Sin comentarios.";
 for(let pos=0;pos<note.length&&pos<450;pos+=93){nextIf(18);txt(note.slice(pos,pos+93),40,y,8);y-=14;}
 for(const pg of pages){
  pg.drawRectangle({x:38,y:43,width:536,height:38,color:light});
  pg.drawText(demo?"SIMULACION - Orden de prueba para demostrar el portal.":cancelled?"ORDEN CANCELADA - Sin autorizacion para despacho ni facturacion.":"ORDEN RECIBIDA - Pendiente de validacion, inventario y conversion posterior a AR Invoice.",{x:44,y:61,size:7,font:bold,color:ink});
  pg.drawText(demo?"Uso demostrativo. Sin despacho ni facturacion.":"No sustituye la factura AR ni constituye prueba de pago.",{x:44,y:49,size:7,font,color:gray});
  pg.drawText("Ref. "+ref,{x:460,y:31,size:8,font:bold,color:ink});
 }
 doc.setTitle((demo?"Orden de prueba Lewar ":"Orden de Pedido Lewar ")+ref);
 doc.setAuthor("Lewar LogDistributors");
 return new Uint8Array(await doc.save());
}
async function smtpDelivery({to,cc=[],subject,text,attachment}){
 if(!MAIL_KEY)throw Error("SMTP2GO_API_KEY no configurada.");
 const payload={
  sender:SENDER,to,subject,text_body:text,
  ...(cc.length?{cc}:{}),
  attachments:[{filename:attachment.filename,fileblob:b64(attachment.bytes),mimetype:"application/pdf"}]
 };
 const res=await fetch("https://api.smtp2go.com/v3/email/send",{
  method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json","X-Smtp2go-Api-Key":MAIL_KEY},
  body:JSON.stringify(payload),signal:AbortSignal.timeout(20000),redirect:"error"
 });
 const data=await res.json().catch(()=>null);
 if(!res.ok||Number(data?.data?.failed||0)>0||!Number(data?.data?.succeeded||0))
  throw Error("Proveedor de correo no confirmo la entrega ("+res.status+").");
 return String(data?.data?.email_id||data?.data?.request_id||"smtp2go-accepted").slice(0,200);
}
async function sendEmail(order,pdf){
 const ref="LG-"+order.id.slice(0,8).toUpperCase();
 const updated=orderRevision(order)>0;
 const body=[
 updated?"ORDEN ACTUALIZADA | Sustituye la version anterior del pedido":"NUEVA SOLICITUD DE PEDIDO | Portal General Lewar",
 "Orden: "+ref,
 "Cliente: "+order.customer_name,
 "Codigo cliente: "+(order.customer_code||"Pendiente de vincular"),
 "Preparada por: "+(order.totals.created_by_staff?.name||"Cliente desde su cuenta"),
 ...(order.totals.ordered_by?["Solicitada por: "+order.totals.ordered_by,"Pueblo de entrega: "+order.totals.delivery_town]:[]),
 "Fecha: "+order.created_at,
 "Corte de inventario: "+order.totals.stock_date,
 "",
 ...order.lines.map(l=>l.quantity+" x "+l.sku+" - "+USD(l.unit_cents)+" unidad - "+USD(l.total_cents)),
 "",
 "Subtotal: "+USD(order.totals.subtotal_cents),
 "Descuento: -"+USD(order.totals.discount_cents),
 "IVU estimado ("+(order.totals.ivu_percent??11.5)+"%): "+USD(order.totals.ivu_cents),
 "TOTAL ESTIMADO: "+USD(order.totals.total_cents),
 "Notas del cliente: "+(order.note||"Sin notas"),
 "",
 "ORDEN REGISTRADA PARA SEGUIMIENTO DE AGING: PENDIENTE DE FACTURAR.",
 "No es AR Invoice y no aumenta el balance ni los dias de vencimiento.",
 "Validar existencias, impuestos y condiciones antes de facturar."
 ].join("\n");
 return smtpDelivery({
  to:[RECIPIENT],cc:INTERNAL_CC,
  subject:(updated?"Orden actualizada ":"Nueva orden ")+ref+" | "+order.customer_name,
  text:body,attachment:{filename:ref+"-pedido.pdf",bytes:pdf}
 });
}
async function sendClientConfirmation(order,pdf){
 if(!validEmail(order.customer_email))return {skipped:true};
 const ref="LG-"+order.id.slice(0,8).toUpperCase();
 const text=[
  "Hemos recibido su solicitud de pedido en Lewar LogDistributors.",
  "",
  "Referencia: "+ref,
  "Cliente: "+order.customer_name,
  ...(order.totals.ordered_by?["Solicitada por: "+order.totals.ordered_by,"Pueblo de entrega: "+order.totals.delivery_town]:[]),
  "Total estimado: "+USD(order.totals.total_cents),
  "Articulos: "+order.lines.map(l=>l.quantity+" x "+l.sku).join(", "),
  "",
  "Se adjunta su solicitud en PDF. Este documento no es una factura AR.",
  "La disponibilidad, el impuesto aplicable y el total final estan sujetos a validacion.",
  "Nuestro equipo confirmara el pedido antes de facturarlo.",
  "",
  "Lewar LogDistributors"
 ].join("\n");
 const id=await smtpDelivery({
  to:[order.customer_email],
  subject:"Confirmacion de pedido "+ref+" | Lewar LogDistributors",
  text,attachment:{filename:ref+"-confirmacion.pdf",bytes:pdf}
 });
 return {skipped:false,reference:id};
}
async function pdfAnswer(order,origin,demo=false){
 const pdf=await createPdf(order,demo);
 return json({ok:true,reference:orderReference(order.id,demo),pdfBase64:b64(pdf)},200,origin);
}
async function demoReceipt(order,origin,alreadyExists=false){
 const pdf=await createPdf(order,true);
 return json({
  ok:true,saved:true,demo:true,id:order.id,reference:orderReference(order.id,true),
  totalCents:order.totals.total_cents,emailStatus:"demo",clientEmailStatus:"demo",
  agingSyncStatus:"demo",alreadyExists,pdfBase64:b64(pdf)
 },alreadyExists?200:201,origin);
}
Deno.serve(async req=>{
 const origin=req.headers.get("Origin")||"";
 if(origin&&!ALLOWED_ORIGINS.has(origin))return err("Origen no permitido.",403,origin);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:{"Access-Control-Allow-Origin":ALLOWED_ORIGINS.has(origin)?origin:"","Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"content-type","Cache-Control":"no-store"}});
 if(req.method!=="POST")return err("Metodo no permitido.",405,origin);
 try{
  const raw=await req.text();
  if(raw.length>12000)return err("Solicitud demasiado grande.",413,origin);
  let body;
  try{body=JSON.parse(raw)}catch{return err("Solicitud invalida.",400,origin);}
  if(!body||typeof body!=="object"||Array.isArray(body))return err("Solicitud invalida.",400,origin);
  if(body.action==="orderContext"){
   const bootstrap=await orderBootstrap(body);
   if(!bootstrap)return err("Debes iniciar sesion con tu PIN autorizado.",401,origin);
   const staff=await orderingStaff(bootstrap);
   const choices=staff?orderCustomers(bootstrap):[];
   const ids=staff?choices.map(c=>c.id):bootstrap.actor?.type==="client"?[bootstrap.actor.id]:[];
   const profiles=ids.length?await api(query("portal_client_customers",{id:"in.("+ids.join(",")+")",active:"eq.true",select:"id,name,client_code,requires_order_details,catalog_policy",limit:"1000"})):[];
   const rules=new Map(profiles.map(c=>[c.id,c]));
   const flags=c=>({...((rules.get(c.id)||c).requires_order_details?{requiresOrderDetails:true}:{}),...((rules.get(c.id)||c).catalog_policy==="pending_private"?{catalogPending:true}:{}),...((rules.get(c.id)||c).catalog_policy==="private"?{catalogPrivate:true}:{})});
   return json({ok:true,actorType:bootstrap.actor?.type,
    canCreateForCustomers:!!staff,canCancelOwnOrders:staff?.username==="ksola"&&staff.role==="admin",canManageOrders:staff?.canManageOrders===true,
    staff:staff?{id:staff.id,name:staff.display_name}:null,
    customer:!staff&&profiles[0]?{id:profiles[0].id,name:profiles[0].name,clientCode:profiles[0].client_code||"",...flags(profiles[0])}:null,
    customers:choices.map(c=>({id:c.id,name:c.name,clientCode:c.clientCode||"",...flags(c)}))
   },200,origin);
  }
  if(body.action==="staffList"||body.action==="staffPdf"){
   const staff=await staffFor(body);
   if(!staff)return err("Acceso de personal autorizado requerido.",403,origin);
   if(body.action==="staffList"){
    const records=await api(query(TAB,{select:"id,customer_id,customer_name,customer_code,created_at,totals,email_status,client_email_status,aging_sync_status,customer_email",order:"created_at.desc",limit:"100"}));
    const states=staff.canManageOrders?await orderPipelineStates(records.map(row=>row.id)):new Map();
    return json({ok:true,serverTime:new Date().toISOString(),orders:records.map(row=>({
     id:row.id,reference:"LG-"+row.id.slice(0,8).toUpperCase(),
     customerId:row.customer_id,customerName:row.customer_name,customerCode:row.customer_code||"",
     totalCents:row.totals.total_cents,createdAt:row.created_at,
     deliveryTown:row.totals.delivery_town||"",orderedBy:row.totals.ordered_by||"",
     emailStatus:row.email_status,clientEmailStatus:row.client_email_status,
     agingSyncStatus:row.aging_sync_status,hasClientEmail:!!row.customer_email,status:states.get(row.id)?.status||orderStatus(row),
     managementOverride:staff.canManageOrders===true,
     canEdit:staff.canManageOrders===true&&orderStatus(row)!=="cancelled"&&pipelineEditable(states.get(row.id)),
     canCancel:staff.canManageOrders===true&&orderStatus(row)!=="cancelled"&&pipelineEditable(states.get(row.id)),
     editDeadline:staff.canManageOrders?null:editDeadline(row)
    }))},200,origin);
   }
   if(typeof body.orderId!=="string"||!/^[a-f0-9-]{36}$/i.test(body.orderId))
    return err("Referencia no valida.",400,origin);
   const rows=await api(query(TAB,{id:"eq."+body.orderId,select:"*",limit:"1"}));
   return rows?.[0]?await pdfAnswer(rows[0],origin):err("Orden no encontrada.",404,origin);
  }
  const managementAction=["staffDetail","staffEdit","staffCancel"].includes(body.action);
  const manager=managementAction?await staffFor(body):null;
  if(managementAction&&!manager?.canManageOrders)return err("Tu cuenta no tiene permiso para gestionar ordenes desde administracion.",403,origin);
  const customer=await authorized(body,manager);
  if(!customer)return err("Debes iniciar sesion como cliente autorizado.",401,origin);
  const demo=customer.client_code===DEMO_CUSTOMER_CODE&&customer.name===DEMO_CUSTOMER_NAME;
  const table=demo?DEMO_TAB:TAB;
  if(body.action==="customerCatalog")return json({ok:true,customerId:customer.id,catalogPrivate:customer.catalog_policy==="private",
   products:await privateCatalog(customer)},200,origin);
  if(customer.catalog_policy==="pending_private"&&["create","edit","staffEdit"].includes(body.action))
   return err("El catálogo exclusivo de Me Salvé está pendiente de su lista oficial de productos y precios. Todavía no se pueden enviar órdenes para esta cuenta.",423,origin);
  if(body.action==="list"){
   const select=demo?"id,created_at,totals":"id,created_at,totals,email_status,aging_sync_status";
   const rows=await api(query(table,{customer_id:"eq."+customer.id,select,order:"created_at.desc",limit:"100"}));
   return json({ok:true,serverTime:new Date().toISOString(),orders:rows.map(r=>({
    id:r.id,reference:orderReference(r.id,demo),createdAt:r.created_at,
    totalCents:r.totals.total_cents,emailStatus:demo?"demo":r.email_status,
    deliveryTown:r.totals.delivery_town||"",orderedBy:r.totals.ordered_by||"",
    status:orderStatus(r),canCancel:!demo&&canCancelOrder(r,customer),canEdit:!demo&&canEditOrder(r,customer),
    editDeadline:editDeadline(r),revision:orderRevision(r),
    cancelledAt:r.totals.cancelled_at||null,agingSyncStatus:r.aging_sync_status||null
   }))},200,origin);
  }
  if(body.action==="pdf"){
   if(typeof body.orderId!=="string"||!/^[0-9a-f-]{36}$/i.test(body.orderId))return err("Referencia no valida.",400,origin);
   const row=await getOrder(body.orderId,customer.id,table);
   return row?await pdfAnswer(row,origin,demo):err("Orden no encontrada.",404,origin);
  }
  if(body.action==="detail"||body.action==="edit"||body.action==="cancel"||managementAction){
   const staff=customer.orderingStaff;
   if(typeof body.orderId!=="string"||!/^[0-9a-f-]{36}$/i.test(body.orderId))return err("Referencia no valida.",400,origin);
   const row=await getOrder(body.orderId,customer.id,table);
   if(!row)return err("Orden no encontrada.",404,origin);
   if(body.action==="detail"||body.action==="staffDetail"){
    const order=editableOrder(row,customer);
    if(customer.catalog_policy==="private")order.catalogProducts=await privateCatalog(customer);
    if(managementAction){const state=(await orderPipelineStates([row.id])).get(row.id);if(!pipelineEditable(state)){order.canEdit=false;order.canCancel=false;order.status=state.status;}}
    return json({ok:true,serverTime:new Date().toISOString(),order},200,origin);
   }
   const cancelling=body.action==="cancel"||body.action==="staffCancel";
   if(demo||(cancelling&&!customer.managementOverride&&(staff?.username!=="ksola"||staff.role!=="admin"))||!canEditIdentity(row,customer))
    return err("Solo puedes cambiar las ordenes autorizadas de tu cuenta.",403,origin);
   if(cancelling&&orderStatus(row)==="cancelled")return json({ok:true,cancelled:true,alreadyCancelled:true,id:row.id,status:"cancelled"},200,origin);
   if(orderStatus(row)==="cancelled")return err("Esta orden esta cancelada.",409,origin);
   const changeKey=body.changeKey;
   if(typeof changeKey!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(changeKey))
    return err("El cambio necesita una referencia valida.",400,origin);
   if(!cancelling&&row.totals.last_change_key===changeKey)return json({ok:true,saved:true,alreadyUpdated:true,order:editableOrder(row,customer)},200,origin);
   const expectedRevision=cancelling&&!managementAction?orderRevision(row):body.expectedRevision;
   if(!Number.isSafeInteger(expectedRevision)||expectedRevision!==orderRevision(row))return err("La orden cambio. Actualiza el historial antes de editarla.",409,origin);
   let changed;
   if(!customer.managementOverride&&!withinEditWindow(row)){
    // Finish an already accepted request after a connection failure, without reopening the window.
    try{
     const accepted=await syncAging(row,"changeStatus",{expectedRevision,changeKey});
     if(!accepted.order)return err(OFFICE_MESSAGE,410,origin);
     changed={...row,lines:accepted.order.lines,totals:accepted.order.totals,note:accepted.order.note};
    }catch(error){return err(error.status===409?OFFICE_MESSAGE:error.message,error.status===409?410:error.status||503,origin);}
   }else{
    const stamp=new Date().toISOString();
    if(cancelling){
     changed={...row,totals:{...row.totals,order_status:"cancelled",cancelled_at:stamp,
      cancelled_by_staff:{id:staff.id,username:staff.username,name:staff.display_name,
       ...(customer.managementOverride?{type:"staff",scope:"administration"}:{})}}};
    }else{
     let computed,delivery;try{delivery=orderDelivery(body,customer,row);computed=await computeLines(body,customer.managementOverride===true,row,customer)}catch(error){return err(error.message||"Revisa los modelos y cantidades.",422,origin);}
     changed={...row,lines:computed.lines,note:String(body.note||"").trim().slice(0,800),
      totals:{...row.totals,...computed.totals,...delivery,last_edited_at:stamp,last_edited_by:staff?
       {type:"staff",id:staff.id,username:staff.username,name:staff.display_name,scope:customer.managementOverride?"administration":"self_service"}:{type:"client",id:customer.id,name:customer.name}}};
    }
    changed.totals={...changed.totals,order_revision:expectedRevision+1,last_change_key:changeKey};
    try{
     const accepted=await syncAging(changed,cancelling?"cancel":"update",{expectedRevision,changeKey,
      ...(customer.managementOverride?{managementActor:{id:staff.id,username:staff.username,role:staff.role,scope:cancelling?"master_order_cancel":"master_order_edit"}}:{})});
     if(!accepted.order)return err("No se pudo confirmar el cambio. Reintenta la misma solicitud.",503,origin);
     changed={...changed,lines:accepted.order.lines,totals:accepted.order.totals,note:accepted.order.note};
    }catch(error){return err(error.message,error.status||503,origin);}
   }
   // Compare the original totals so concurrent changes cannot be overwritten.
   const rows=await api(query(TAB,{id:"eq."+row.id,customer_id:"eq."+customer.id,totals:"eq."+JSON.stringify(row.totals)}),
    "PATCH",{totals:changed.totals,lines:changed.lines,note:changed.note,aging_sync_status:"synced",aging_synced_at:new Date().toISOString()},"return=representation");
   if(!rows?.length){
    const latest=await getOrder(row.id,customer.id,table);
    if(latest?.totals?.last_change_key!==changed.totals.last_change_key)return err("La orden cambio. Actualiza y vuelve a intentarlo.",409,origin);
   }
   if(!cancelling&&rows?.length){
    const pdf=await createPdf(changed);
    const notifications=await Promise.allSettled([sendEmail(changed,pdf),changed.customer_email?sendClientConfirmation(changed,pdf):Promise.resolve({skipped:true})]);
    await api(query(TAB,{id:"eq."+row.id,"totals->>last_change_key":"eq."+changeKey}),"PATCH",{
     email_status:notifications[0].status==="fulfilled"?"sent":"failed",
     client_email_status:changed.customer_email?(notifications[1].status==="fulfilled"?"sent":"failed"):"not_requested"
    },"return=minimal").catch(()=>{});
   }
   return json({ok:true,saved:true,cancelled:cancelling,id:row.id,reference:orderReference(row.id),
    status:orderStatus(changed),order:editableOrder(changed,customer)},200,origin);
  }
  if(body.action!=="create")return err("Accion no valida.",400,origin);
  const requestKey=body.requestKey;
  if(typeof requestKey!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestKey))
   return err("La solicitud necesita una referencia valida.",400,origin);
  const existing=await api(query(table,{request_key:"eq."+requestKey,select:"*",limit:"1"}));
  if(existing?.length){
   if(existing[0].customer_id!==customer.id)return err("Acceso denegado.",403,origin);
   const row=existing[0];
   if(demo)return await demoReceipt(row,origin,true);
   return json({ok:true,saved:true,id:row.id,reference:"LG-"+row.id.slice(0,8).toUpperCase(),totalCents:row.totals.total_cents,emailStatus:row.email_status,alreadyExists:true},200,origin);
  }
  const recent=await api(query(table,{customer_id:"eq."+customer.id,created_at:"gte."+new Date(Date.now()-10*60*1000).toISOString(),select:"id",limit:"5"}));
  if(recent.length>=5)return err("Demasiadas solicitudes recientes. Contacta a Lewar para continuar.",429,origin);
  let computed,delivery;
  try{delivery=orderDelivery(body,customer);computed=await computeLines(body,false,null,customer)}catch(e){return err(e.message||"Revisa la orden.",422,origin);}
  const notes=String(body.note||"").trim().slice(0,800);
  const record={
   request_key:requestKey,customer_id:customer.id,customer_name:customer.name,
   customer_code:customer.client_code||null,lines:computed.lines,totals:{...computed.totals,...delivery},note:notes
  };
  if(customer.orderingStaff){
   const staff=customer.orderingStaff;
   record.totals={...record.totals,created_by_staff:{id:staff.id,username:staff.username,name:staff.display_name}};
  }
  let confirmedEmail=null;
  if(!demo){
   const custom=await api(query("lewar_b2b_customer_edits",{customer_id:"eq."+customer.id,select:"contact_email",limit:"1"})).catch(()=>[]);
   const supplied=typeof body.customerConfirmationEmail==="string"?body.customerConfirmationEmail.trim().toLowerCase():"";
   if(supplied&&!validEmail(supplied))return err("Revisa el correo de confirmacion.",422,origin);
   const savedEmail=custom?.[0]?.contact_email?.trim().toLowerCase()||"";
   confirmedEmail=supplied||(validEmail(savedEmail)?savedEmail:null);
   Object.assign(record,{
    customer_email:confirmedEmail,recipient_email:RECIPIENT,email_status:"pending",
    client_email_status:confirmedEmail?"pending":"not_requested",
    email_recipients:[RECIPIENT,...INTERNAL_CC,...(confirmedEmail?[confirmedEmail]:[])],
    aging_sync_status:"pending"
   });
  }
  let rows,wasInserted=true;
  try{rows=await api(table,"POST",record,"return=representation");}
  catch(e){
   const maybe=await api(query(table,{request_key:"eq."+requestKey,select:"*",limit:"1"}));
   if(maybe.length&&maybe[0].customer_id===customer.id){rows=maybe;wasInserted=false;}
   else throw e;
  }
  const row=rows?.[0];
  if(!row)return err("No fue posible registrar la solicitud.",503,origin);
  if(demo)return await demoReceipt(row,origin,!wasInserted);
  if(!wasInserted)return json({ok:true,saved:true,id:row.id,
   reference:"LG-"+row.id.slice(0,8).toUpperCase(),
   totalCents:row.totals.total_cents,emailStatus:row.email_status,
   clientEmailStatus:row.client_email_status,agingSyncStatus:row.aging_sync_status,
   alreadyExists:true},200,origin);
  const pdf=await createPdf(row);
  const results=await Promise.allSettled([
   syncAging(row),
   sendEmail(row,pdf),
   confirmedEmail?sendClientConfirmation(row,pdf):Promise.resolve({skipped:true})
  ]);
  let agingSyncStatus="failed",emailStatus="failed",
      clientEmailStatus=confirmedEmail?"failed":"not_requested";
  let agingError=null,emailError=null;
  if(results[0].status==="fulfilled"){
   agingSyncStatus="synced";
  }else agingError=String(results[0].reason?.message||results[0].reason).slice(0,300);
  if(results[1].status==="fulfilled")emailStatus="sent";
  else emailError=String(results[1].reason?.message||results[1].reason).slice(0,300);
  if(confirmedEmail&&results[2].status==="fulfilled")clientEmailStatus="sent";
  const statusPatch={
   aging_sync_status:agingSyncStatus,
   aging_synced_at:agingSyncStatus==="synced"?new Date().toISOString():null,
   email_status:emailStatus,
   sent_at:emailStatus==="sent"?new Date().toISOString():null,
   provider_reference:results[1].status==="fulfilled"?results[1].value:null,
   email_error:emailError,client_email_status:clientEmailStatus
  };
  await api(query(TAB,{id:"eq."+row.id}),"PATCH",statusPatch,"return=minimal").catch(err=>{
   console.error("order status update failed",String(err?.message||err));
  });
  return json({ok:true,saved:true,id:row.id,
   reference:"LG-"+row.id.slice(0,8).toUpperCase(),
   totalCents:computed.totals.total_cents,emailStatus,emailError,
   clientEmailStatus,agingSyncStatus,agingError,pdfBase64:b64(pdf)},201,origin);
 }catch(e){
  console.error("lewar-general-order",String(e?.message||e));
  return err("No se pudo completar la operacion. Vuelve a intentarlo con la misma solicitud.",503,origin);
 }
});




