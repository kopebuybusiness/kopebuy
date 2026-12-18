const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const money=v=>'UGX '+Number(v||0).toLocaleString('en-UG');
const imageUrl=(url,w=700)=>String(url||'').startsWith('https://res.cloudinary.com/brxkxr4g/image/upload/')?url.replace('/upload/','/upload/f_auto,q_auto,w_'+w+',c_limit/'):url;
const phoneNumber=v=>{let n=String(v||'').replace(/[^0-9]/g,'');if(n.startsWith('0'))n='256'+n.slice(1);else if(!n.startsWith('256'))n='256'+n;return n};
const labels={individual:'Individual seller',business:'Business / Shop',restaurant:'Restaurant / Food service',school:'School / Education',hospital:'Hospital / Healthcare',church:'Church / Religious institution',ngo:'NGO / Organisation',factory:'Factory / Manufacturer',hotel:'Hotel / Accommodation',professional:'Professional services',transport:'Transport / Logistics'};
const uid=new URLSearchParams(location.search).get('uid')||'';
function openOrder(product,business){
 const content=$('#orderContent'),backdrop=$('#orderBackdrop');
 const food=business.accountType==='restaurant'||/food|restaurant/i.test(product.category||'');
 content.innerHTML='<div class="modal-kicker">KOPEBUY ORDER REQUEST</div><h2>Place your order</h2><p class="modal-sub">'+esc(product.name)+' · '+money(product.price)+' each</p><form id="businessOrderForm"><label>Quantity<input name="quantity" type="number" min="1" max="100" step="1" value="1" required></label><label>Your full name<input name="customerName" maxlength="120" required></label><label>Phone number (Uganda)<input name="customerPhone" inputmode="tel" maxlength="15" required placeholder="07XXXXXXXX or +2567XXXXXXXX"></label><label>Delivery / collection location<textarea name="deliveryLocation" maxlength="300" rows="2" required></textarea></label><label>Instructions (optional)<textarea name="notes" maxlength="600" rows="2"></textarea></label><div class="form-note" id="businessOrderPreview"></div><button class="btn btn-primary full" type="submit">Send order request</button></form><p class="form-note">You can order without registering. This sends a request only; MTN / Airtel online payments are not connected yet, and no money is charged.</p>';
 const form=$('#businessOrderForm'),preview=$('#businessOrderPreview'),qty=form.elements.quantity;
 const update=()=>{const count=Math.max(1,Math.min(100,Math.floor(Number(qty.value)||1))),subtotal=count*Number(product.price||0),fee=food&&subtotal<5000?200:0;preview.textContent='Subtotal '+money(subtotal)+' · Food service fee '+money(fee)+' · Estimated total '+money(subtotal+fee)};
 qty.addEventListener('input',update);update();backdrop.classList.remove('hidden');
 form.onsubmit=async e=>{e.preventDefault();const f=new FormData(form),phone=phoneNumber(f.get('customerPhone')),button=form.querySelector('button[type=submit]');if(!/^256[0-9]{9}$/.test(phone)){alert('Enter a valid Uganda phone number.');return;}button.disabled=true;button.textContent='Sending…';try{const response=await fetch('/.netlify/functions/business',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'place_order',productId:product.id,quantity:Number(f.get('quantity')),customerName:f.get('customerName'),customerPhone:phone,deliveryLocation:f.get('deliveryLocation'),notes:f.get('notes')})});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||'Order could not be sent.');content.innerHTML='<div class="modal-kicker">ORDER REQUEST SENT</div><h2>Seller notified in KopeBuy</h2><div class="payment-card"><small>ORDER REFERENCE</small><strong>'+esc(data.orderId)+'</strong><span>Subtotal: '+money(data.subtotal)+'</span><span>Food service fee: '+money(data.serviceFee)+'</span><b>Total: '+money(data.total)+'</b></div><p class="modal-sub">The seller must accept the request and contact you. No payment was taken.</p><button class="btn btn-primary full" id="orderFinish">Done</button>';$('#orderFinish').onclick=()=>backdrop.classList.add('hidden');}catch(err){alert(err.message);button.disabled=false;button.textContent='Try again'}};
}
function productCards(items,business){
 if(!items.length)return '<div class="empty-state">No products or menu items have been published yet.</div>';
 return '<div class="business-product-grid">'+items.map(p=>'<article class="business-product-card">'+(p.imageUrl?'<img loading="lazy" decoding="async" src="'+esc(imageUrl(p.imageUrl,600))+'" alt="'+esc(p.name)+'">':'<div class="business-product-placeholder">K</div>')+'<div><small>'+esc(p.category||'Listing')+'</small><h3>'+esc(p.name)+'</h3><b>'+money(p.price)+'</b><p>'+esc(p.description||'')+'</p><button class="btn btn-primary" data-order-product="'+esc(p.id)+'">Place order / request</button></div></article>').join('')+'</div>';
}
async function init(){
 $('#year').textContent=new Date().getFullYear();
 $('#orderClose').onclick=()=>$('#orderBackdrop').classList.add('hidden');
 $('#orderBackdrop').addEventListener('click',e=>{if(e.target.id==='orderBackdrop')$('#orderBackdrop').classList.add('hidden')});
 if(!/^[A-Za-z0-9_-]{1,128}$/.test(uid)){$('#businessPageState').innerHTML='<div class="empty-state"><h2>Business page not found</h2><p>Return to KopeBuy and choose a business from the directory.</p><a class="btn btn-primary" href="index.html">Back to KopeBuy</a></div>';return}
 try{
  const response=await fetch('/.netlify/functions/business',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'public_seller_storefront',sellerUid:uid})});
  const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||'This business page is not available.');
  const b=data.business||{},products=data.products||[],content=(data.content||[]).filter(x=>x.status==='published'),name=b.businessName||b.name||'KopeBuy business',type=labels[b.accountType]||'Local business',location=[b.village||b.town||b.localAreaName||b.settlement||b.subCounty,b.district,b.region].filter(Boolean).join(', ');
  document.title=name+' | KopeBuy Uganda';
  const description=(b.description||'Discover products and services from '+name+' on KopeBuy.').slice(0,155);
  document.querySelector('meta[name="description"]').content=description;
  document.querySelector('meta[property="og:title"]')?.setAttribute('content',document.title);
  const ld={ '@context':'https://schema.org','@type':b.accountType==='restaurant'?'Restaurant':'LocalBusiness',name,description,telephone:b.phone||b.whatsappNumber||'',image:[b.logoUrl,b.coverImageUrl].filter(Boolean),address:{'@type':'PostalAddress',addressLocality:b.district||'',addressRegion:b.region||'',addressCountry:'UG'},url:location.href};
  const script=document.createElement('script');script.type='application/ld+json';script.textContent=JSON.stringify(ld);document.head.appendChild(script);
  const wa=phoneNumber(b.whatsappNumber||b.phone),valid=/^256[0-9]{9}$/.test(wa);
  $('#businessPageState').innerHTML=(b.coverImageUrl?'<img class="business-page-cover" src="'+esc(imageUrl(b.coverImageUrl,1400))+'" alt="'+esc(name)+' workplace">':'')+
   '<section class="business-page-hero">'+(b.logoUrl?'<img class="business-page-logo" src="'+esc(imageUrl(b.logoUrl,320))+'" alt="'+esc(name)+' logo">':'<div class="business-page-logo business-directory-placeholder">K</div>')+
   '<div><span class="eyebrow">'+esc(type.toUpperCase())+'</span><h1>'+esc(name)+'</h1><p>'+esc(b.description||'Local business on KopeBuy.')+'</p><div class="business-page-meta"><span>'+esc(location||'Uganda')+'</span><span>'+esc(b.category||'Services')+'</span></div><div class="detail-contact">'+(valid?'<a class="btn btn-primary" target="_blank" rel="noopener" href="https://wa.me/'+wa+'?text='+encodeURIComponent('Hello '+name+', I found your KopeBuy page and would like to know more.')+'">WhatsApp</a><a class="btn btn-light" href="tel:+'+wa+'">Call</a>':'')+'</div></div></section>'+
   (content.length?'<section class="business-page-section"><span class="eyebrow">BUSINESS INFORMATION</span><h2>Services, programmes & updates</h2><div class="business-content-grid">'+content.map(x=>'<article><small>'+esc(x.kind||'Information')+'</small><h3>'+esc(x.title||'')+'</h3><p>'+esc(x.description||'')+'</p></article>').join('')+'</div></section>':'')+
   '<section class="business-page-section"><span class="eyebrow">PUBLIC LISTINGS</span><h2>Products & services</h2>'+productCards(products,b)+'</section>';
  $('#businessPageState').querySelectorAll('[data-order-product]').forEach(button=>button.onclick=()=>{const p=products.find(x=>x.id===button.dataset.orderProduct);if(p)openOrder(p,b)});
 }catch(error){$('#businessPageState').innerHTML='<div class="empty-state"><h2>Could not load this business page</h2><p>'+esc(error.message)+'</p><a class="btn btn-primary" href="index.html">Return to KopeBuy</a></div>'}
}
init();
