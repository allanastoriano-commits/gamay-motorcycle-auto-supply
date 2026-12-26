const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const html=fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8');
function block(start,end){const a=html.indexOf(start),b=html.indexOf(end,a);assert(a>=0&&b>a);return html.slice(a,b)}
const sample=[{id:101,name:'Test Paper',stock:12,price:250,active:true},{id:102,name:'Test Ink',stock:4,price:350,active:true},{id:103,name:'Unavailable item',stock:0,price:900,active:true},{id:104,name:'Inactive item',stock:4,price:100,active:false}];
const el=(value='')=>({value,textContent:'',innerHTML:'',disabled:false,insertAdjacentHTML(_where,html){this.innerHTML+=html}});
const elements={checkoutMode:el(),checkoutItems:el(),checkoutWarning:el(),checkoutTotal:el(),checkoutPlaceOrder:el(),total:el()};
const alerts=[],requests=[],saved=[],lookups=[],pages=[];
const context={
 document:{getElementById:id=>elements[id]},
 products:sample,cart:[{id:101,qty:5},{id:102,qty:2}],directCheckout:null,checkoutBusy:false,publicProductsLoaded:false,
 cartLines:el(),cartCount:el(),orderName:el('Test Customer'),orderContact:el('09000000000'),orderAddress:el('Test Place'),fulfillment:el('Store Pickup'),paymentMethod:el('Cash on Pickup'),gcashProof:{files:[]},orderNotes:el('Test only'),trackNo:el(),trackContact:el(),
 alert:text=>alerts.push(text),persistCart(){saved.push(JSON.stringify(context.cart))},navCanLeave(){return !context.checkoutBusy},navClearDraft(){},async show(page){pages.push(page);if(page!=='checkoutPage')context.directCheckout=null;context.updateCart();},
 lookupOrder(){lookups.push(context.trackNo.value)},async loadPublicData(){context.updateCart()},
 async rpc(name,payload){requests.push({name,payload:JSON.parse(JSON.stringify(payload))});return 'TEST-ORDER-001'}
};
vm.createContext(context);
vm.runInContext(block('function money(','function persistCart(')+block('function catalogBuyNow(','function renderProducts(')+block('function addCart(','async function lookupOrder('),context);
const run=x=>vm.runInContext(x,context),json=x=>JSON.parse(JSON.stringify(x));
(async()=>{
  const original=json(context.cart);
  run('updateCart()');assert.deepEqual(json(context.cart),original);assert.equal(saved.length,0);assert.equal(elements.checkoutPlaceOrder.disabled,true);
  context.publicProductsLoaded=true;run('updateCart()');assert.equal(context.cartCount.textContent,7);assert.deepEqual(json(context.cart),original);
  run('catalogBuyNow(103)');run('catalogBuyNow(104)');assert.equal(context.directCheckout,null);assert.equal(pages.length,0);
  run('catalogBuyNow(101)');assert.equal(pages.at(-1),'checkoutPage');assert.deepEqual(json(context.directCheckout),{id:101,qty:1});assert.equal(requests.length,0);
  assert.deepEqual(json(context.cart),original);assert.equal(elements.checkoutTotal.textContent,'Order Total: ₱250');assert(elements.checkoutMode.textContent.includes('saved cart is kept separate'));
  run('setDirectCheckoutQuantity(3)');assert.equal(context.directCheckout.qty,3);assert.equal(elements.checkoutTotal.textContent,'Order Total: ₱750');
  run('setDirectCheckoutQuantity(13)');run('setDirectCheckoutQuantity(1.5)');assert.equal(context.directCheckout.qty,3);
  context.orderName.value='';await run('placeOrder()');assert.equal(requests.length,0);context.orderName.value='Test Customer';
  let resolveOrder;context.rpc=(name,payload)=>{requests.push({name,payload:json(payload)});return new Promise(r=>{resolveOrder=r})};
  const pending=run('placeOrder()');assert(context.checkoutBusy);assert(elements.checkoutPlaceOrder.disabled);await run('placeOrder()');assert.equal(requests.length,1);
  assert.deepEqual(requests[0].payload.p_items,[{product_id:101,qty:3}]);assert.equal(requests[0].name,'mas_place_order');
  assert.deepEqual(json(context.cart),original);
  resolveOrder('TEST-DIRECT-001');await pending;
  assert.equal(context.checkoutBusy,false);assert.equal(context.directCheckout,null);assert.deepEqual(json(context.cart),original);assert.equal(saved.length,0);
  assert.equal(context.trackNo.value,'TEST-DIRECT-001');assert.equal(pages.at(-1),'trackPage');
  // Failure retains a direct checkout and does not change the existing cart.
  run('catalogBuyNow(102)');context.rpc=async()=>{throw Error('TEST failure')};await run('placeOrder()');
  assert.deepEqual(json(context.directCheckout),{id:102,qty:1});assert.deepEqual(json(context.cart),original);assert(!context.checkoutBusy);
  // Cancel direct checkout, then verify normal checkout uses all original saved items.
  context.openCatalogDetail=(kind,id)=>{assert.equal(kind,'product');assert.equal(id,102)};
  await run('cancelCheckout()');assert.equal(context.directCheckout,null);assert.deepEqual(json(context.cart),original);
  run('openCartCheckout()');assert.equal(elements.checkoutMode.textContent,'Shopping cart checkout');assert.equal(elements.checkoutTotal.textContent,'Order Total: ₱1,950');
  sample[0].stock=2;run('renderCheckoutReview()');assert(elements.checkoutPlaceOrder.disabled);assert(elements.checkoutWarning.textContent.includes('only 2 available'));
  const prev=requests.length;await run('placeOrder()');assert.equal(requests.length,prev);sample[0].stock=12;
  context.rpc=async(name,payload)=>{requests.push({name,payload:json(payload)});return 'TEST-CART-001'};
  await run('placeOrder()');
  assert.deepEqual(requests.at(-1).payload.p_items,[{product_id:101,qty:5},{product_id:102,qty:2}]);
  assert.deepEqual(json(context.cart),[]);assert.equal(saved.at(-1),'[]');assert.equal(context.trackNo.value,'TEST-CART-001');
  assert(html.includes("if(id!=='checkoutPage'&&activeNavigationPage()==='checkoutPage'){if(!navCanLeave('checkoutPage'))return false;directCheckout=null;"));
  assert(html.includes("page==='checkoutPage'&&checkoutBusy"));
  console.log('PASS: Buy Now opens review, keeps existing cart separate even for the same product, validates quantity/stock, prevents duplicate in-flight submissions, retains cart on failure/cancel, sends only selected item, returns track number; normal cart checkout and initial cart restoration work.');
})().catch(e=>{console.error(e);process.exitCode=1});
