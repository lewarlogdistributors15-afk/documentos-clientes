const URL=Deno.env.get("SUPABASE_URL")||"";
const SERVICE=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
const restHeader={apikey:SERVICE,Authorization:"Bearer "+SERVICE,"Content-Type":"application/json"};
const validUuid=x=>typeof x==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(x);
const clean=(v,limit=200)=>typeof v==="string"?v.trim().slice(0,limit):"";
const reply=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
async function database(path,method="GET",body=undefined,prefer=""){
 const res=await fetch(URL+"/rest/v1/"+path,{method,
 headers:{...restHeader,...(prefer?{"Prefer":prefer}:{})},
 body:body==null?undefined:JSON.stringify(body),signal:AbortSignal.timeout(12000),redirect:"error"});
 if(!res.ok)throw Error("Database operation failed "+res.status);
 const bodyText=await res.text();
 return bodyText?JSON.parse(bodyText):null;
}
async function equalsHash(raw){
 const config=await database("portal_order_ingest_config?id=eq.true&select=token_hash&limit=1");
 const saved=config?.[0]?.token_hash||"";
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(raw))),v=>v.toString(16).padStart(2,"0")).join("");
 if(saved.length!==digest.length)return false;
 let diff=0;
 for(let i=0;i<digest.length;i++)diff|=saved.charCodeAt(i)^digest.charCodeAt(i);
 return diff===0;
}
function normalize(body){
 if(!validUuid(body?.id)||!validUuid(body?.requestKey)||!validUuid(body?.customerId)||
 !Array.isArray(body?.lines)||body.lines.length<1||body.lines.length>30)
 throw Error("Invalid order envelope");
 const code=clean(body.customerCode,60);
 const customerName=clean(body.customerName,180);
 if(!customerName)throw Error("Missing customer");
 const time=Date.parse(body.createdAt);
 if(!Number.isFinite(time)||Math.abs(Date.now()-time)>1000*86400*365)throw Error("Invalid date");
 const lines=body.lines.map(line=>{
   const sku=clean(line.sku,80).toUpperCase();
   const quantity=line.quantity,unit=line.unit_cents,total=line.total_cents;
   if(!/^[A-Z0-9][A-Z0-9._ /+()"'-]{0,79}$/.test(sku)||
      !Number.isSafeInteger(quantity)||quantity<1||quantity>99||
      !Number.isSafeInteger(unit)||unit<=0||unit>100000000||
      !Number.isSafeInteger(total)||total!==quantity*unit)throw Error("Invalid line");
   return {sku,quantity,unit_cents:unit,total_cents:total,...(line.manual_price===true?{manual_price:true}:{})};
 });
 if(!body.totals||!["subtotal_cents","discount_cents","ivu_cents","total_cents"].every(k=>Number.isSafeInteger(body.totals[k])&&body.totals[k]>=0))
 throw Error("Invalid totals");
 const {subtotal_cents:subtotal,discount_cents:discount,ivu_cents:tax,total_cents:total}=body.totals;
 const rate=body.totals.ivu_percent??11.5,rateUnits=Math.round(rate*1000);
 if(typeof rate!=="number"||!Number.isFinite(rate)||rate<0||rate>100||Math.abs(rate-rateUnits/1000)>1e-9||
    tax!==Math.round((subtotal-discount)*rateUnits/100000))throw Error("Invalid tax rate or amount");
 if(lines.reduce((sum,x)=>sum+x.total_cents,0)!==subtotal||
    subtotal-discount+tax!==total||total>1000000000)
 throw Error("Unbalanced order totals");
 const email=clean(body.customerEmail,254);
 return {
  source_order_id:body.id,source_request_key:body.requestKey,customer_id:body.customerId,
  customer_code:code||null,customer_name:customerName,
  customer_email:/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)?email:null,
  total_cents:total,line_items:lines,
  source_created_at:new Date(time).toISOString(),
  notes:clean(body.notes,800),
  status:"pending_invoice",currency:"USD"
 };
}
Deno.serve(async req=>{
 if(req.method!=="POST")return reply({ok:false,error:"Method not allowed"},405);
 const key=req.headers.get("x-lewar-order-sync")||"";
 if(!/^[a-f0-9]{64}$/.test(key)||!(await equalsHash(key)))
 return reply({ok:false,error:"Forbidden"},403);
 try{
  const raw=await req.text();
  if(raw.length>30000)return reply({ok:false,error:"Too large"},413);
  const body=JSON.parse(raw);
  if(body?.action==="statuses"){
   if(!Array.isArray(body.orderIds)||body.orderIds.length<1||body.orderIds.length>100||!body.orderIds.every(validUuid))
    return reply({ok:false,error:"Invalid order IDs"},400);
   const params=new URLSearchParams({source_order_id:"in.("+[...new Set(body.orderIds)].join(",")+")",select:"source_order_id,status,invoice_number,invoiced_at",limit:"100"});
   return reply({ok:true,orders:await database("portal_order_pipeline?"+params)});
  }
  const payload=normalize(body);
  const path="portal_order_pipeline?source_order_id=eq."+payload.source_order_id;
  const select="&select=*&limit=1";
  const existing=await database(path+select);
  if(["cancel","update","changeStatus"].includes(body.action)){
   const expected=body.expectedRevision,changeKey=body.changeKey;
   if(!Number.isSafeInteger(expected)||expected<0||!validUuid(changeKey))return reply({ok:false,error:"Invalid change reference"},400);
   let current=existing?.[0];
   if(current&&(current.customer_id!==payload.customer_id||current.source_request_key!==payload.source_request_key))
    return reply({ok:false,error:"Order identity mismatch"},409);
   const answer=(row,replayed=false)=>reply({ok:true,saved:true,cancelled:row.status==="cancelled",alreadyUpdated:replayed,
    status:row.status,order:{lines:row.line_items,totals:row.source_totals,note:row.notes||""}});
   const replay=row=>row?.source_revision===expected+1&&row.source_change_key===changeKey&&row.source_totals;
   if(replay(current))return answer(current,true);
   const age=Date.now()-Date.parse(payload.source_created_at);
   const manager=body.managementActor,editor=body.action==="cancel"?body.totals.cancelled_by_staff:body.totals.last_edited_by;
   // The ingest key authenticates the portal server; only it supplies this canonical manager identity.
   const managementOverride=(body.action==="update"&&manager?.scope==="master_order_edit"||body.action==="cancel"&&manager?.scope==="master_order_cancel")&&manager.role==="admin"&&
    ["etorres","ksola"].includes(manager.username)&&validUuid(manager.id)&&editor?.type==="staff"&&editor.id===manager.id&&editor.username===manager.username;
   if(body.action==="changeStatus"||age<0||!managementOverride&&age>=15*60*1000)
    return reply({ok:false,error:"Edit window expired. Call 787-690-9715."},410);
   if(current&&(current.status!=="pending_invoice"||current.invoice_number||current.invoiced_at||current.source_revision!==expected))
    return reply({ok:false,error:"Order changed or invoiced"},409);
   if(!current&&expected!==0)return reply({ok:false,error:"Missing previous order revision"},409);
   if(body.action==="cancel"){
    const author=body.totals.created_by_staff,canceller=body.totals.cancelled_by_staff;
    if(!validUuid(canceller?.id)||!managementOverride&&(canceller.username!=="ksola"||author?.id!==canceller.id||author.username!=="ksola")||
       !Number.isFinite(Date.parse(body.totals.cancelled_at)))return reply({ok:false,error:"Invalid cancellation author"},403);
   }else{
    const editor=body.totals.last_edited_by,author=body.totals.created_by_staff;
    if(!validUuid(editor?.id)||!(managementOverride||editor.type==="client"&&editor.id===body.customerId||
      editor.type==="staff"&&editor.username==="ksola"&&author?.id===editor.id&&author.username==="ksola"))
     return reply({ok:false,error:"Invalid edit author"},403);
   }
   if(body.totals.order_revision!==expected+1||body.totals.last_change_key!==changeKey)
    return reply({ok:false,error:"Revision mismatch"},409);
   const patch={...payload,status:body.action==="cancel"?"cancelled":"pending_invoice",
    source_revision:expected+1,source_change_key:changeKey,source_totals:body.totals};
   if(!current){
    await database("portal_order_pipeline?on_conflict=source_order_id","POST",[patch],"resolution=ignore-duplicates,return=minimal");
    current=(await database(path+select))?.[0];
    if(replay(current))return answer(current);
    return reply({ok:false,error:"Order changed while saving"},409);
   }
   const rows=await database(path+"&status=eq.pending_invoice&invoice_number=is.null&invoiced_at=is.null&source_revision=eq."+expected,
    "PATCH",patch,"return=representation");
   if(rows?.[0])return answer(rows[0]);
   const latest=(await database(path+select))?.[0];
   if(replay(latest))return answer(latest,true);
   return reply({ok:false,error:"Order changed while saving"},409);
  }
  if(existing?.[0]){
   return reply({ok:true,alreadyPresent:true,status:existing[0].status,invoiceNumber:existing[0].invoice_number||null});
  }
  await database("portal_order_pipeline?on_conflict=source_order_id","POST",[{...payload,source_revision:0,source_totals:body.totals}],"resolution=ignore-duplicates,return=minimal");
  return reply({ok:true,saved:true,status:"pending_invoice"});
 }catch(e){
  console.error("portal-order-aging-sync:",String(e?.message||e).slice(0,200));
  return reply({ok:false,error:"Order sync rejected or unavailable"},422);
 }
});

