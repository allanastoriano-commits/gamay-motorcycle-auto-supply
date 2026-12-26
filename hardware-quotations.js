/* Quotation & order management: no stock movements, no sales postings. */
(() => {
'use strict';
const $=id=>document.getElementById(id), E=v=>escapeText(v), MAX=40;
const cats=['Building Materials','Steel & Roofing','Plumbing Supplies','Electrical Supplies','Paints & Accessories','Tools & Equipment','Nails & Fasteners','Carpentry Supplies','Safety Equipment','Other Materials'];
const units=['Pc','Bag','Kg','Gal','L','Meter','Length','Sheet','Roll','Box','Set','Lot','Sq m','Cu m','Other'];
const statusLabels={received:'New request',quoted:'Quotation ready',confirmed:'Confirmed order / contract'};
const typeLabel=t=>t==='contract'?'Construction & Repair Services':'Hardware & Construction Supplies';
const dateLabel=s=>s?new Date(s).toLocaleString('en-PH',{timeZone:'Asia/Manila',dateStyle:'medium',timeStyle:'short'}):'';
const pesos=n=>'₱'+Number(n||0).toLocaleString('en-PH',{minimumFractionDigits:2,maximumFractionDigits:2});
const cents=n=>Math.round(Number(n)*100), moneyNum=n=>cents(n)/100;
const amount=(q,p)=>Math.round(cents(q)*cents(p)/100);
const roundOK=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max&&Math.abs(n*100-Math.round(n*100))<.0001;
const number=(v,min,max,label)=>{if(String(v).trim()===''||!roundOK(Number(v),min,max))throw new Error(label+' must be '+min+'–'+max+' with at most two decimals.');return moneyNum(v)};
const today=()=>{const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const get=k=>parts.find(x=>x.type===k).value;return get('year')+'-'+get('month')+'-'+get('day')};
const quoteNo=id=>'HWQ-'+id.replaceAll('-','').slice(0,16).toUpperCase();
function calc(q){
 let sale=0,cost=0;
 for(const l of q.lines||[]){sale+=amount(l.quantity,l.price);cost+=amount(l.quantity,l.cost)}
 sale+=cents(q.labor_price||0)+cents(q.delivery_price||0);
 cost+=cents(q.labor_cost||0)+cents(q.delivery_cost||0)+cents(q.other_cost||0);
 return {sale:sale/100,cost:cost/100,profit:(sale-cost)/100};
}
let requestKind='materials', manual=false, requestId=null, photoData=null, sending=false;
let current=null, adminEpoch=0, listOffset=0, adminBusy=false, dirty=false, listFilter='';
const escOptions=(options,selected)=>options.map(x=>'<option'+(x===selected?' selected':'')+'>'+E(x)+'</option>').join('');
function status(id,msg,err=false){const e=$(id);e.textContent=msg;e.classList.toggle('error',err)}
function field(label,id,value='',attrs=''){return '<label class="hw-label">'+label+'<input id="'+id+'" '+attrs+' value="'+E(value)+'"></label>'}
function area(label,id,value='',attrs=''){return '<label class="hw-label">'+label+'<textarea id="'+id+'" rows="3" '+attrs+'>'+E(value)+'</textarea></label>'}
function val(id){return $(id).value.trim()}
function lineNode(item={},priced=false){
 const el=document.createElement('div');el.className='hw-line';
 el.innerHTML='<div class="hw-line-head"><b>Material</b><button type="button" class="hw-btn hw-remove" aria-label="Remove material">Remove</button></div>'+
 '<label class="hw-label">Description / specification<input class="hw-desc" maxlength="240" placeholder="e.g. Portland cement, 40 kg" value="'+E(item.description||'')+'" required></label>'+
 '<label class="hw-label">Category<select class="hw-cat">'+escOptions(cats,item.category||cats[0])+'</select></label>'+
 '<label class="hw-label">Quantity<input class="hw-qty" type="number" step="0.01" min="0.01" max="100000" value="'+E(item.quantity??1)+'" required></label>'+
 '<label class="hw-label">Unit<select class="hw-unit">'+escOptions(units,item.unit||units[0])+'</select></label>'+
 (priced?'<div class="hw-price-row"><label class="hw-label">Cost / unit (private)<input class="hw-cost" type="number" min="0" max="1000000" step="0.01" value="'+E(item.cost??0)+'"></label><label class="hw-label">Selling price / unit<input class="hw-price" type="number" min="0" max="1000000" step="0.01" value="'+E(item.price??0)+'"></label><label class="hw-label">Selling amount<output class="hw-amount" style="display:block;padding:10px 0;font-weight:700">₱0.00</output></label></div>':'');
 el.querySelector('.hw-remove').addEventListener('click',()=>{el.remove();if(priced){dirty=true;updateTotals()}});
 if(priced)el.addEventListener('input',()=>{dirty=true;updateTotals()});
 return el;
}
function addLine(id,item={},priced=false){const list=$(id);if(list.children.length>=MAX){alert('Up to '+MAX+' material lines per request.');return}list.append(lineNode(item,priced));if(priced){dirty=true;updateTotals()}}
function collectLines(id,priced=false,strict=true){
 return Array.from($(id).children).map((el,i)=>{
  const get=c=>el.querySelector(c).value.trim(),description=get('.hw-desc');
  if(strict&&!description)throw new Error('Enter a description for material '+(i+1)+'.');
  const quantity=strict?number(get('.hw-qty'),.01,100000,'Quantity'):Number(get('.hw-qty'))||0;
  const line={description,category:get('.hw-cat'),quantity,unit:get('.hw-unit')};
  if(priced){line.cost=strict?number(get('.hw-cost'),0,1000000,'Unit cost'):Number(get('.hw-cost'))||0;line.price=strict?number(get('.hw-price'),0,1000000,'Unit selling price'):Number(get('.hw-price'))||0}
  return line;
 });
}
function resetRequest(kind,fromAdmin=false){
 requestKind=kind;manual=fromAdmin;requestId=null;photoData=null;window.navClearDraft?.('hwQuoteCustomer');
 $('hwCustomerTitle').textContent=typeLabel(kind);
 $('hwCustomerBadge').textContent=kind==='contract'?'By Contract':'Available on Order';
 $('hwCustomerScope').required=kind==='contract';
 $('hwCustomerScopeLabel').textContent=kind==='contract'?'Scope of work (required)':'Specifications / scope (optional)';
 $('hwRequestForm').reset();$('hwRequestLines').replaceChildren();$('hwPhotoPreview').classList.add('hidden');$('hwPhotoPreview').removeAttribute('src');
 if(kind==='materials')addLine('hwRequestLines');
 $('hwCustomerConsentText').textContent=fromAdmin?'I confirm the customer authorized use of their contact details for this quotation.':'I allow Gamay Sales & Services to use these details to prepare and follow up on my quotation.';
 $('hwManualReturn').classList.toggle('hidden',!fromAdmin);
 status('hwRequestStatus','');$('hwRequestSubmit').disabled=false;
}
async function openCustomer(kind='materials',fromAdmin=false){
 if(sending)return;
 if(!['materials','contract'].includes(kind))return;
 if(fromAdmin&&!await ensureAdminSession()){alert('Authorized administrator login required.');await show('admin');return}
 resetRequest(kind,fromAdmin);await show('hwQuoteCustomer');
}
async function photoChange(file){
 photoData=null;$('hwPhotoPreview').classList.add('hidden');
 if(!file)return;
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10*1024*1024){$('hwPhoto').value='';status('hwRequestStatus','Choose a JPG, PNG or WebP image, up to 10 MB.',true);return}
 $('hwRequestSubmit').disabled=true;$('hwPhoto').disabled=true;
 try{
  const url=URL.createObjectURL(file);let im=new Image();
  try{im.src=url;await im.decode();const scale=Math.min(1,1300/Math.max(im.width,im.height));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(im.width*scale));canvas.height=Math.max(1,Math.round(im.height*scale));const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(im,0,0,canvas.width,canvas.height);let q=.78,encoded=canvas.toDataURL('image/jpeg',q);while(encoded.length>490000&&q>.25){q-=.12;encoded=canvas.toDataURL('image/jpeg',q)}if(encoded.length>490000)throw new Error('Image is too large after compression. Try a clearer cropped photo.');photoData=encoded;$('hwPhotoPreview').src=encoded;$('hwPhotoPreview').classList.remove('hidden');status('hwRequestStatus','Photo ready.');
  }finally{URL.revokeObjectURL(url)}
 }catch(e){$('hwPhoto').value='';status('hwRequestStatus',e.message||'Could not read photo.',true)}finally{$('hwRequestSubmit').disabled=false;$('hwPhoto').disabled=false}
}
async function submitRequest(e){
 e.preventDefault();if(sending)return;const button=$('hwRequestSubmit');
 try{
  const form=$('hwRequestForm');if(!form.reportValidity())return;
  if(val('hwTrap'))throw new Error('Unable to submit request.');
  const lines=collectLines('hwRequestLines');
  if(requestKind==='materials'&&!lines.length)throw new Error('Add at least one requested material.');
  if(!requestId)requestId=crypto.randomUUID();
  const id=requestId,payload={id,kind:requestKind,customer_name:val('hwCustomerName'),contact_person:val('hwCustomerPerson'),contact_detail:val('hwCustomerContact'),site_address:val('hwCustomerAddress'),project:val('hwCustomerProject'),scope:val('hwCustomerScope'),materials:lines,notes:val('hwCustomerNotes'),photo:photoData,consent:$('hwConsent').checked};
  sending=true;button.disabled=true;status('hwRequestStatus','Submitting your request…');
  await tableWrite('mas_hw_requests','POST',payload,false,'return=minimal');
  const wasManual=manual;resetRequest(requestKind,wasManual);status('hwRequestStatus','Request submitted. Reference: '+quoteNo(id)+'. Keep this number and contact the shop for your quotation. This is not a confirmed order.');
  if(wasManual&&await ensureAdminSession()){await openAdmin();await openRequest(id)}
 }catch(err){status('hwRequestStatus','Request not confirmed. '+(err.message||'Check your connection.')+(requestId?' — reference '+quoteNo(requestId)+'. If unsure, contact the shop before resubmitting.':''),true)}finally{sending=false;button.disabled=false}
}
function clearAdmin(){
 adminEpoch++;current=null;dirty=false;adminBusy=false;
 const e=$('hwAdminList'),editor=$('hwAdminEditor');if(e)e.replaceChildren();if(editor){editor.replaceChildren();editor.classList.add('hidden')}
 if($('hwAdminStatus'))status('hwAdminStatus','');
}
async function openAdmin(){
 if(!await ensureAdminSession()){clearAdmin();alert('Authorized administrator login required.');await show('admin');return}
 await show('hwQuoteAdmin');listOffset=0;listFilter=$('hwFilter').value;await loadList();
}
async function loadList(offset=0){
 const epoch=++adminEpoch;listOffset=offset;current=null;dirty=false;$('hwAdminEditor').replaceChildren();$('hwAdminEditor').classList.add('hidden');
 if(!await ensureAdminSession()||epoch!==adminEpoch){if(epoch===adminEpoch){clearAdmin();await show('admin')}return}
 status('hwAdminStatus','Loading requests…');
 try{
  const rows=await rpc('mas_hw_admin_list',{p_offset:offset,p_status:listFilter},true);
  if(epoch!==adminEpoch)return;
  $('hwPrevious').disabled=offset===0;$('hwNext').disabled=rows.length<=50;
  $('hwAdminList').replaceChildren();
  for(const row of rows.slice(0,50)){
   const box=document.createElement('article');box.className='hw-request-card';
   box.innerHTML='<div><h3>'+E(row.customer_name)+'</h3><small>'+E(row.project)+' · '+E(typeLabel(row.kind))+'</small><small>'+E(row.request_no)+' · '+E(dateLabel(row.created_at))+'</small><span class="hw-pill">'+E(statusLabels[row.status]||row.status)+'</span>'+(row.quote_total!=null?' <b>'+pesos(row.quote_total)+'</b>':'')+'</div>';
   const btn=document.createElement('button');btn.className='hw-btn';btn.textContent='Open request';btn.onclick=()=>openRequest(row.id);box.append(btn);$('hwAdminList').append(box)
  }
  status('hwAdminStatus',rows.length?'Showing '+(offset+1)+'–'+(offset+Math.min(rows.length,50)):'No requests match this status.');
 }catch(e){if(epoch===adminEpoch)status('hwAdminStatus','Could not load requests: '+e.message,true)}
}
async function openRequest(id){
 if(adminBusy)return;
 if(dirty&&!confirm('Discard unsaved quotation changes?'))return;
 const epoch=++adminEpoch;
 if(!await ensureAdminSession()||epoch!==adminEpoch){if(epoch===adminEpoch){clearAdmin();await show('admin')}return}
 status('hwAdminStatus','Loading selected request…');
 try{const rows=await rpc('mas_hw_admin_get',{p_id:id},true);if(epoch!==adminEpoch)return;if(rows.length!==1)throw new Error('Request not found or not authorized.');current=rows[0];renderEditor();status('hwAdminStatus','');scrollToStoreSection('hwAdminEditor')}catch(e){if(epoch===adminEpoch)status('hwAdminStatus',e.message,true)}
}
function renderEditor(){
 const r=current,q=r.quote||{supplier:'',supplier_address:'',tin:'',signatory:'',valid_until:'',terms:'',work_scope:r.scope,completion:'',lines:r.materials.map(l=>({...l,cost:0,price:0})),labor_price:0,labor_cost:0,delivery_price:0,delivery_cost:0,other_cost:0};
 const ed=$('hwAdminEditor');ed.classList.remove('hidden');
 ed.innerHTML='<div class="panel"><div class="hw-heading"><div><h2>'+E(r.request_no)+'</h2><span class="hw-pill">'+E(statusLabels[r.status])+'</span></div><button type="button" class="hw-btn" id="hwCloseEditor">Close editor</button></div>'+
 '<div class="hw-detail"><b>'+E(r.customer_name)+'</b>\n'+E(r.contact_person)+' · '+E(r.contact_detail)+'\n'+E(r.site_address)+'\nProject: '+E(r.project)+'\n'+E(typeLabel(r.kind))+(r.scope?'\nScope: '+E(r.scope):'')+(r.notes?'\nNotes: '+E(r.notes):'')+'</div>'+
 (r.photo&&/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(r.photo)?'<img class="hw-photo" src="'+E(r.photo)+'" alt="Customer-provided material list or project photo">':'')+
 '<form id="hwQuoteForm"><fieldset id="hwQuoteFields" style="border:0;padding:0;margin:0;min-width:0"><h3>Registered supplier / service provider</h3><div class="hw-row">'+
 field('Registered business name','hwSupplier',q.supplier,'required maxlength="240"')+field('Business address','hwSupplierAddress',q.supplier_address,'required maxlength="240"')+field('TIN (optional)','hwTIN',q.tin,'maxlength="240"')+field('Authorized signatory','hwSignatory',q.signatory,'required maxlength="240"')+
 field('Quotation valid until','hwValidUntil',q.valid_until,'required type="date"')+field('Estimated completion / delivery','hwCompletion',q.completion,(r.kind==='contract'?'required ':'')+'maxlength="240"')+'</div>'+
 area('Payment / delivery terms','hwTerms',q.terms,'required maxlength="2000"')+
 (r.kind==='contract'?area('Quoted scope of work','hwWorkScope',q.work_scope,'required maxlength="2000"'):'<input type="hidden" id="hwWorkScope" value="'+E(q.work_scope||'')+'">')+
 '<h3>Materials and pricing</h3><p class="hw-subtitle">Requested materials are pre-filled. Confirm specifications, quantities and current supplier prices before saving.</p><div id="hwQuoteLines"></div><button id="hwAddQuoteLine" type="button" class="hw-btn">+ Add material</button>'+
 '<h3>Charges and internal expenses</h3><div class="hw-row">'+
 field('Labor charge','hwLaborPrice',q.labor_price,'type="number" min="0" max="10000000" step="0.01" required')+field('Labor cost (private)','hwLaborCost',q.labor_cost,'type="number" min="0" max="10000000" step="0.01" required')+
 field('Delivery charge','hwDeliveryPrice',q.delivery_price,'type="number" min="0" max="10000000" step="0.01" required')+field('Delivery cost (private)','hwDeliveryCost',q.delivery_cost,'type="number" min="0" max="10000000" step="0.01" required')+
 field('Other actual estimated costs (private)','hwOtherCost',q.other_cost,'type="number" min="0" max="10000000" step="0.01" required')+'</div></fieldset>'+
 '<div class="hw-summary"><div><span>Estimated internal cost</span><b id="hwTotalCost">—</b></div><div><span>Estimated gross profit</span><b id="hwTotalProfit">—</b></div><div><strong>Customer quotation total</strong><strong id="hwTotalSale">—</strong></div></div>'+
 '<p class="hw-private-notice">Costs and estimated profit are private and never included in the customer printout. No stock or accounting entry is created.</p><div class="hw-actions"><button type="submit" id="hwSaveQuote" class="btn">SAVE QUOTATION</button><button type="button" id="hwPrintQuote" class="hw-btn">PRINT / SAVE PDF</button></div></form>'+
 '<div id="hwConfirmPanel" class="hw-private-notice"><h3>Confirm authorized order / service contract</h3><p>Only confirm after receiving an actual customer order and any required procurement approval. This action locks the saved quotation; it does not post a sale.</p>'+
 field('Order / contract authorization reference','hwAuthorization',r.authorization_reference||'','maxlength="240" placeholder="e.g. approved PO or signed contract reference"')+
 '<button id="hwConfirmOrder" type="button" class="btn">CONFIRM ORDER / CONTRACT</button></div><p role="status" class="hw-status" id="hwEditorStatus"></p></div>';
 for(const l of q.lines)addLine('hwQuoteLines',l,true);
 $('hwQuoteForm').addEventListener('input',()=>{dirty=true;updateTotals()});
 $('hwQuoteForm').addEventListener('submit',saveQuote);
 $('hwAddQuoteLine').onclick=()=>addLine('hwQuoteLines',{},true);
 $('hwPrintQuote').onclick=printQuote;
 $('hwConfirmOrder').onclick=confirmOrder;
 $('hwCloseEditor').onclick=()=>{if(dirty&&!confirm('Discard unsaved quotation changes?'))return;dirty=false;current=null;ed.replaceChildren();ed.classList.add('hidden');void loadList(listOffset)};
 if(r.status==='confirmed'){$('hwQuoteFields').disabled=true;$('hwSaveQuote').disabled=true;$('hwConfirmPanel').classList.add('hidden');status('hwEditorStatus','Confirmed with authorization: '+r.authorization_reference+' · '+dateLabel(r.confirmed_at));}
 else if(r.status==='received'){$('hwConfirmOrder').disabled=true;$('hwPrintQuote').disabled=true;}
 dirty=false;updateTotals();
}
function readQuote(strict=true){
 const n=(id,label)=>strict?number(val(id),0,10000000,label):Number(val(id))||0;
 return {supplier:val('hwSupplier'),supplier_address:val('hwSupplierAddress'),tin:val('hwTIN'),signatory:val('hwSignatory'),valid_until:val('hwValidUntil'),terms:val('hwTerms'),work_scope:val('hwWorkScope'),completion:val('hwCompletion'),lines:collectLines('hwQuoteLines',true,strict),labor_price:n('hwLaborPrice','Labor charge'),labor_cost:n('hwLaborCost','Labor cost'),delivery_price:n('hwDeliveryPrice','Delivery charge'),delivery_cost:n('hwDeliveryCost','Delivery cost'),other_cost:n('hwOtherCost','Other costs')};
}
function updateTotals(){
 if(!$('hwQuoteLines')||!$('hwTotalSale'))return;
 const q=readQuote(false),t=calc(q);
 $('hwTotalSale').textContent=pesos(t.sale);$('hwTotalCost').textContent=pesos(t.cost);$('hwTotalProfit').textContent=pesos(t.profit);
 Array.from($('hwQuoteLines').children).forEach((el,i)=>el.querySelector('.hw-amount').textContent=pesos(amount(q.lines[i].quantity,q.lines[i].price)/100));
 if($('hwPrintQuote'))$('hwPrintQuote').disabled=!current?.quote||dirty||adminBusy;
 if($('hwConfirmOrder'))$('hwConfirmOrder').disabled=current?.status!=='quoted'||dirty||adminBusy;
}
async function saveQuote(e){
 e.preventDefault();if(adminBusy||!current||current.status==='confirmed')return;
 try{
  if(!$('hwQuoteForm').reportValidity())return;
  const q=readQuote(),t=calc(q);
  if(current.kind==='materials'&&!q.lines.length)throw new Error('Add at least one material.');
  if(q.valid_until<today())throw new Error('Validity date must be today or later.');
  if(t.sale<=0)throw new Error('Quotation total must be greater than zero.');
  if(t.profit<0&&!confirm('The quotation has a negative estimated profit. Save it anyway?'))return;
  await writeUpdate({status:'quoted',quote:q,authorization_reference:null},'Quotation saved. Print or save as PDF to share with the customer.');
 }catch(e){if($('hwEditorStatus'))status('hwEditorStatus',e.message,true)}
}
async function confirmOrder(){
 if(adminBusy||!current||current.status!=='quoted'||dirty)return;
 const ref=val('hwAuthorization');if(!ref){status('hwEditorStatus','Enter an actual purchase order or service contract authorization reference.',true);return}
 if(!confirm('Confirm this authorized '+typeLabel(current.kind)+' request for '+pesos(current.quote_total)+'? The saved quotation will be locked.'))return;
 try{await writeUpdate({status:'confirmed',authorization_reference:ref},'Confirmed order recorded. No stock or accounting posting was made.')}
 catch(e){if($('hwEditorStatus'))status('hwEditorStatus',e.message,true)}
}
async function writeUpdate(payload,msg){
 const prev=current,epoch=adminEpoch;adminBusy=true;$('hwSaveQuote').disabled=true;updateTotals();status('hwEditorStatus','Saving…');
 try{
  if(!await ensureAdminSession()||epoch!==adminEpoch)throw new Error('Admin session expired; please log in again.');
  const rows=await tableWrite('mas_hw_requests?id=eq.'+encodeURIComponent(prev.id)+'&version=eq.'+prev.version,'PATCH',payload,true,'return=representation');
  if(epoch!==adminEpoch)return;
  if(!Array.isArray(rows)||rows.length!==1)throw new Error('Request changed elsewhere or permission expired. Reopen it before saving again.');
  current=rows[0];adminBusy=false;renderEditor();status('hwEditorStatus',msg)
 }finally{if(epoch===adminEpoch){adminBusy=false;if($('hwSaveQuote'))$('hwSaveQuote').disabled=current?.status==='confirmed';updateTotals()}}
}
function printMarkup(r){
 const q=r.quote, t=calc(q);
 const lines=q.lines.map((l,i)=>'<tr><td>'+(i+1)+'</td><td>'+E(l.description)+'</td><td class="num">'+E(l.quantity)+'</td><td>'+E(l.unit)+'</td><td class="num">'+pesos(l.price)+'</td><td class="num">'+pesos(amount(l.quantity,l.price)/100)+'</td></tr>').join('');
 const charges=(q.labor_price?'<tr><td colspan="5">Labor / services</td><td class="num">'+pesos(q.labor_price)+'</td></tr>':'')+(q.delivery_price?'<tr><td colspan="5">Delivery</td><td class="num">'+pesos(q.delivery_price)+'</td></tr>':'');
 return '<!doctype html><html><head><meta charset="utf-8"><title>'+E(r.request_no)+' – Price Quotation</title><style>@page{size:A4 portrait;margin:15mm}*{box-sizing:border-box}body{font:12px Arial,sans-serif;color:#171717;margin:0;line-height:1.45}header{text-align:center;border-bottom:2px solid #132a47;padding-bottom:10px;margin-bottom:12px}h1{font-size:22px;margin:0;overflow-wrap:anywhere}h2{font-size:18px;margin:12px 0 4px}p{margin:4px 0;white-space:pre-wrap;overflow-wrap:anywhere}table{width:100%;border-collapse:collapse;table-layout:fixed;margin:12px 0}th,td{border:1px solid #777;padding:6px;vertical-align:top;overflow-wrap:anywhere}thead{display:table-header-group}tr{break-inside:avoid}th{background:#eee}.num{text-align:right}.total{font-weight:bold;font-size:14px}footer{margin-top:28px;break-inside:avoid}.sig{border-top:1px solid #333;display:inline-block;min-width:160px;padding-top:5px}.print{margin:10px;padding:8px 15px}@media print{.print{display:none}}</style></head><body><button class="print" onclick="window.print()">Print / Save as PDF</button><header><h1>'+E(q.supplier)+'</h1><p>'+E(q.supplier_address)+'</p>'+(q.tin?'<p>TIN: '+E(q.tin)+'</p>':'')+'<h2>PRICE QUOTATION</h2><p>'+E(typeLabel(r.kind))+'</p></header><p><b>Quotation No.:</b> '+E(r.request_no)+'</p><p><b>Updated:</b> '+E(dateLabel(r.updated_at))+' &nbsp; <b>Valid until:</b> '+E(q.valid_until)+'</p><p><b>Customer:</b> '+E(r.customer_name)+'</p><p><b>Address:</b> '+E(r.site_address)+'</p><p><b>Project / purpose:</b> '+E(r.project)+'</p>'+(q.work_scope?'<p><b>Scope:</b> '+E(q.work_scope)+'</p>':'')+'<table><colgroup><col style="width:6%"><col style="width:40%"><col style="width:10%"><col style="width:10%"><col style="width:17%"><col style="width:17%"></colgroup><thead><tr><th>No.</th><th>Description / specification</th><th>Qty</th><th>Unit</th><th>Unit price</th><th>Amount</th></tr></thead><tbody>'+lines+charges+'<tr class="total"><td colspan="5">TOTAL QUOTATION</td><td class="num">'+pesos(t.sale)+'</td></tr></tbody></table><p><b>Terms:</b> '+E(q.terms)+'</p>'+(q.completion?'<p><b>Estimated delivery / completion:</b> '+E(q.completion)+'</p>':'')+'<p>This quotation is subject to availability and applicable procurement requirements; it is not an invoice or an authorization to proceed.</p><footer><p>Prepared / authorized by:</p><br><span class="sig">'+E(q.signatory)+'</span><p>Authorized Signatory</p></footer></body></html>';
}
async function printQuote(){
 if(!current?.quote||dirty||adminBusy)return;
 // Open synchronously to preserve popup permission, then re-check authorization.
 const popup=window.open('','_blank');if(!popup){status('hwEditorStatus','Allow pop-ups to open the printable quotation.',true);return}
 const r=current,epoch=adminEpoch;
 if(!await ensureAdminSession()||epoch!==adminEpoch){popup.close();if($('hwEditorStatus'))status('hwEditorStatus','Admin session expired.',true);return}
 popup.document.open();popup.document.write(printMarkup(r));popup.document.close();popup.opener=null;
}
function init(){
 $('hwAddRequestLine').onclick=()=>addLine('hwRequestLines');
 $('hwRequestForm').addEventListener('submit',submitRequest);
 $('hwPhoto').addEventListener('change',e=>photoChange(e.target.files[0]));
 $('hwManualReturn').onclick=openAdmin;
 $('hwAdminRefresh').onclick=()=>{if(!dirty||confirm('Discard unsaved quotation changes?'))loadList(listOffset)};
 $('hwAdminManualMaterial').onclick=()=>{if(!dirty||confirm('Discard unsaved quotation changes?'))openCustomer('materials',true)};
 $('hwAdminManualContract').onclick=()=>{if(!dirty||confirm('Discard unsaved quotation changes?'))openCustomer('contract',true)};
 $('hwFilter').onchange=()=>{if(dirty&&!confirm('Discard unsaved quotation changes?')){$('hwFilter').value=listFilter;return}listFilter=$('hwFilter').value;loadList(0)};
 $('hwPrevious').onclick=()=>{if(!dirty||confirm('Discard unsaved quotation changes?'))loadList(Math.max(0,listOffset-50))};
 $('hwNext').onclick=()=>{if(!dirty||confirm('Discard unsaved quotation changes?'))loadList(listOffset+50)};
}
function canLeaveAdmin(){if(adminBusy){alert('Please wait for the quotation to finish saving.');return false}return !dirty||confirm('Discard unsaved quotation changes?')}
window.MAS_HW={openCustomer,openAdmin,clearAdmin};
init();
Object.assign(window.MAS_HW,{canLeaveAdmin,requestBusy:()=>sending||$('hwPhoto').disabled});
})();
