import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { firebaseConfig } from './firebase-config.js';

const app=initializeApp(firebaseConfig),auth=getAuth(app);
const $=s=>document.querySelector(s);
let currentTab='overview', cache={applications:[],products:[],sellers:[],payments:[]};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=v=>'UGX '+Number(v||0).toLocaleString('en-UG');
function say(message){$('#message').textContent=message||''}
async function api(payload){
  const user=auth.currentUser;if(!user)throw new Error('Please sign in again.');
  const token=await user.getIdToken();
  const response=await fetch('/.netlify/functions/admin',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:JSON.stringify(payload)});
  const body=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(body.error||'The request could not be completed.');
  return body;
}
function button(label,attrs='',kind='btn-light'){return '<button class="btn '+kind+'" '+attrs+'>'+label+'</button>'}
function showError(error){$('#adminContent').innerHTML='<div class="admin-empty">'+esc(error.message||'Something went wrong.')+'</div>'}
async function loadOverview(){
  const d=await api({action:'overview'}),m=d.metrics||{};
  const cards=[
   ['Seller accounts',m.sellers],['Verified memberships',m.activeMembers],['Applications awaiting payment / review',m.pendingApplications],
   ['Suspended sellers',m.suspendedSellers],['Published products',m.publishedProducts],['Hidden / unpublished products',m.hiddenProducts],
   ['Active boosted products',m.boostedProducts],['Product categories in use',m.productCategories],['Organisation account types',m.organisationTypes],
   ['Buyer accounts',m.buyerAccounts],['Active advertisements',m.activeAdvertisements],['Pending promotion payments',m.pendingPromotionPayments],
   ['Customer orders',m.customerOrders],['Orders awaiting action',m.pendingOrders],['Customer enquiries',m.totalEnquiries],['Open enquiries',m.openEnquiries],['Login attempts · 30 days',m.loginAttempts30Days],
   ['Successful logins · 30 days',m.successfulLogins30Days],['Failed logins · 30 days',m.failedLogins30Days]
  ];
  $('#adminContent').innerHTML='<div class="admin-title-row"><div><h2>Marketplace overview</h2><p class="admin-note">Operational statistics across sellers, products, promotions, customers, orders and account security.</p></div>'+button('Refresh','id="refreshSection"')+'</div>'+
   '<div class="admin-kpis">'+cards.map(x=>'<div class="admin-kpi"><span>'+x[0]+'</span><b>'+Number(x[1]||0).toLocaleString()+'</b></div>').join('')+'</div>'+
   '<div class="admin-note">Counts are based on the latest records available to this dashboard (maximum 500 records per main category). Login activity records device class, operating system and browser only; it does not store IP addresses or unique device fingerprints.</div>';
}
async function loadApplications(){
  const d=await api({action:'list'});cache.applications=d.applications||[];
  $('#adminContent').innerHTML='<div class="admin-title-row"><div><h2>Seller applications</h2><p class="admin-note">Check the MTN transaction in your merchant records before approving.</p></div>'+button('Refresh','id="refreshSection"')+'</div>'+
  (cache.applications.length?cache.applications.map(a=>'<div class="admin-row"><div><b>'+esc(a.name)+'</b><small>'+esc(a.email)+'</small></div><div>'+esc(a.phone||'')+'<small>Account: '+esc(a.accountType||a.sellerType||'Seller')+'</small></div><div>'+esc([a.settlement||a.subCounty||a.localAreaName||a.town,a.district,a.region].filter(Boolean).join(', '))+'<small>'+esc(a.category||'')+'</small></div><div><b>'+esc(String(a.status||'').replaceAll('_',' '))+'</b><small>MoMo ID: '+esc(a.transactionId||'Not submitted')+'</small><small>'+(a.logoUrl?'<a href="'+esc(a.logoUrl)+'" target="_blank" rel="noopener">Business logo</a>':'No logo')+' · '+(a.coverImageUrl?'<a href="'+esc(a.coverImageUrl)+'" target="_blank" rel="noopener">Workplace photo</a>':'No workplace photo')+'</small></div><div class="admin-actions">'+(a.status==='payment_submitted'?button('Approve','data-approve="'+esc(a.id)+'"','btn-primary')+button('Reject','data-reject="'+esc(a.id)+'"'):'—')+'</div></div>').join(''):'<div class="admin-empty">No seller applications to show yet.</div>')+
  '<p class="admin-note">Payment references are not verified automatically. Approve only after independently confirming the payment.</p>';
}
async function loadProducts(){
  const d=await api({action:'list_products'});cache.products=d.products||[];
  $('#adminContent').innerHTML='<div class="admin-title-row"><div><h2>Product management</h2><p class="admin-note">Edit listings, hide unsuitable posts or remove products.</p></div>'+button('Refresh','id="refreshSection"')+'</div>'+
  '<input id="productSearch" class="admin-search" placeholder="Search by product, seller, category or district…">'+
  (cache.products.length?cache.products.map(p=>'<div class="admin-row product-admin-row" data-search="'+esc([p.name,p.sellerName,p.category,p.district,p.sellerPhone].join(' ').toLowerCase())+'"><div><b>'+esc(p.name||'Unnamed product')+'</b><small>'+esc(p.category||'Uncategorised')+' · '+esc(p.district||'')+'</small></div><div>'+money(p.price)+'<small>'+esc(p.sellerName||'Seller')+'</small></div><div>'+esc(p.sellerPhone||'')+'<small>'+esc(p.region||'')+'</small></div><div><span class="admin-status '+(p.status==='published'?'':'warn')+'">'+esc(p.status||'unknown')+'</span><small>'+esc(p.sellerUid||'')+'</small></div><div class="admin-actions">'+button('Edit','data-edit-product="'+esc(p.id)+'"','btn-primary')+button(p.status==='published'?'Hide':'Publish','data-toggle-product="'+esc(p.id)+'"')+button('Remove','data-delete-product="'+esc(p.id)+'"','btn-light')+'</div></div>').join(''):'<div class="admin-empty">No product listings found.</div>');
  $('#productSearch')?.addEventListener('input',e=>{const term=e.target.value.toLowerCase();document.querySelectorAll('.product-admin-row').forEach(row=>row.hidden=!row.dataset.search.includes(term))});
}
async function loadSellers(){
  const d=await api({action:'list_sellers'});cache.sellers=d.sellers||[];
  $('#adminContent').innerHTML='<div class="admin-title-row"><div><h2>Seller management</h2><p class="admin-note">Review seller profiles and control account access.</p></div>'+button('Refresh','id="refreshSection"')+'</div>'+
  '<input id="sellerSearch" class="admin-search" placeholder="Search sellers by name, email, ID or district…">'+
  (cache.sellers.length?cache.sellers.map(s=>'<div class="admin-row seller-admin-row" data-search="'+esc([s.name,s.email,s.sellerId,s.subCounty,s.settlement,s.town,s.district,s.region].join(' ').toLowerCase())+'"><div><b>'+esc(s.name||'Seller')+'</b><small>'+esc(s.email||'')+'</small></div><div>'+esc(s.sellerId||'Seller ID not assigned')+'<small>'+esc(s.phone||'')+'</small></div><div>'+esc([s.settlement||s.subCounty||s.localAreaName||s.town,s.district,s.region].filter(Boolean).join(', '))+'</div><div><span class="admin-status '+(s.accountStatus==='suspended'?'danger':'')+'">'+(s.accountStatus==='suspended'?'Suspended':esc(s.sellerStatus||s.status||'Active'))+'</span><small>Membership: '+esc(s.membershipStatus||'Not recorded')+'</small></div><div class="admin-actions">'+button('Edit details','data-edit-seller=\"'+esc(s.uid||s.id)+'\"','btn-primary')+button(s.accountStatus==='suspended'?'Restore access':'Suspend access','data-seller-access="'+esc(s.uid||s.id)+'" data-next="'+(s.accountStatus==='suspended'?'active':'suspended')+'"',s.accountStatus==='suspended'?'btn-primary':'btn-light')+'</div></div>').join(''):'<div class="admin-empty">No seller accounts found.</div>');
  $('#sellerSearch')?.addEventListener('input',e=>{const term=e.target.value.toLowerCase();document.querySelectorAll('.seller-admin-row').forEach(row=>row.hidden=!row.dataset.search.includes(term))});
}
async function loadPayments(){
 const d=await api({action:'list_payments'});cache.payments=d.payments||[];
 $('#adminContent').innerHTML='<div class="admin-title-row"><div><h2>Promotion payments</h2><p class="admin-note">Verify each MTN transaction in the merchant records before approving. Boosts and adverts run for 30 days after approval.</p></div>'+button('Refresh','id="refreshSection"')+'</div>'+
 (cache.payments.length?cache.payments.map(p=>'<div class="admin-row"><div><b>'+esc(p.sellerName||'Seller')+'</b><small>'+esc(p.type==='boost'?'Product boost':'Advertisement')+'</small></div><div>'+money(p.amount)+'<small>30 days</small></div><div><b>MTN ID</b><small>'+esc(p.transactionId||'Not supplied')+'</small></div><div><span class="admin-status '+(p.status==='approved'?'':p.status==='rejected'?'danger':'warn')+'">'+esc(p.status||'pending')+'</span><small>'+esc(p.headline||p.productId||'')+'</small></div><div class="admin-actions">'+(p.status==='payment_submitted'?button('Approve','data-approve-payment="'+esc(p.id)+'"','btn-primary')+button('Reject','data-reject-payment="'+esc(p.id)+'"'):'—')+'</div></div>').join(''):'<div class="admin-empty">No promotion payment requests yet.</div>');
}
async function loadLoginActivity(){
 const d=await api({action:'login_activity'}),rows=d.activity||[];
 $('#adminContent').innerHTML='<div class="admin-title-row"><div><h2>Login activity & devices</h2><p class="admin-note">Recent successful and failed sign-in attempts for marketplace accounts.</p></div>'+button('Refresh','id="refreshSection"')+'</div>'+
 '<div class="admin-note">For account security, this page shows the account email, result, time, device class, operating system and browser. It deliberately does not collect IP addresses, precise locations or unique device fingerprints.</div>'+
 (rows.length?rows.map(x=>'<div class="admin-row"><div><b>'+esc(x.email)+'</b><small>'+esc(x.createdAt?new Date(x.createdAt).toLocaleString():'Time unavailable')+'</small></div><div><span class="admin-status '+(x.success?'':'danger')+'">'+(x.success?'Successful':'Failed')+'</span><small>'+esc(x.reasonCode||'')+'</small></div><div>'+esc(x.device||'Unknown device')+'<small>'+esc(x.platform||'Unknown OS')+'</small></div><div>'+esc(x.browser||'Unknown browser')+'</div></div>').join(''):'<div class="admin-empty">No login activity has been recorded yet. New sign-in attempts will appear here.</div>');
}
async function openTab(tab){
  currentTab=tab;document.querySelectorAll('[data-admin-tab]').forEach(b=>b.classList.toggle('active',b.dataset.adminTab===tab));
  $('#adminContent').innerHTML='<div class="admin-empty">Loading…</div>';
  try{if(tab==='overview')await loadOverview();else if(tab==='applications')await loadApplications();else if(tab==='products')await loadProducts();else if(tab==='payments')await loadPayments();else if(tab==='security')await loadLoginActivity();else await loadSellers()}catch(e){showError(e)}
}
function openProductEditor(id){
  const p=cache.products.find(x=>x.id===id);if(!p)return;
  $('#adminModalContent').innerHTML='<button class="modal-close" id="closeAdminModal" aria-label="Close">×</button><h2>Edit product listing</h2><form id="editProductForm">'+
    '<label>Product name<input name="name" maxlength="120" required value="'+esc(p.name)+'"></label>'+
    '<label>Price (UGX)<input name="price" type="number" min="0" required value="'+esc(p.price)+'"></label>'+
    '<label>Category<input name="category" maxlength="70" required value="'+esc(p.category)+'"></label>'+
    '<label>Description<textarea name="description" maxlength="1500" rows="4">'+esc(p.description)+'</textarea></label>'+
    '<label>Seller name<input name="sellerName" value="'+esc(p.sellerName)+'"></label>'+
    '<label>Seller phone<input name="sellerPhone" value="'+esc(p.sellerPhone)+'"></label>'+
    '<label>Seller WhatsApp<input name="sellerWhatsapp" value="'+esc(p.sellerWhatsapp||p.sellerPhone)+'"></label>'+
    '<label>Image URL<input name="imageUrl" value="'+esc(p.imageUrl)+'"></label>'+
    '<button class="btn btn-primary full" type="submit">Save product changes</button></form>';
  $('#adminModal').hidden=false;$('#closeAdminModal').onclick=()=>$('#adminModal').hidden=true;
  $('#editProductForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),fields=Object.fromEntries(f.entries());fields.price=Number(fields.price);try{await api({action:'update_product',productId:id,fields});$('#adminModal').hidden=true;await loadProducts()}catch(err){alert(err.message)}};
}
function openSellerEditor(uid){
  const seller=cache.sellers.find(x=>(x.uid||x.id)===uid);if(!seller)return;
  $('#adminModalContent').innerHTML='<button class="modal-close" id="closeAdminModal" aria-label="Close">×</button><h2>Edit seller profile</h2><p class="admin-note">The seller login email and seller ID are kept unchanged.</p><form id="editSellerForm">'+
   '<label>Contact person name<input name="name" maxlength="120" required value="'+esc(seller.name)+'"></label>'+
   '<label>Business / shop name<input name="businessName" maxlength="120" value="'+esc(seller.businessName||seller.name)+'"></label>'+
   '<label>Phone number<input name="phone" maxlength="40" value="'+esc(seller.phone)+'"></label>'+
   '<label>WhatsApp number (+256 format)<input name="whatsappNumber" maxlength="40" value="'+esc(seller.whatsappNumber||seller.phone)+'"></label>'+
   '<label>Seller type<input name="sellerType" maxlength="60" value="'+esc(seller.sellerType)+'"></label>'+
   '<label>Account type<select name="accountType">'+[['individual','Individual seller'],['business','Business / Shop'],['restaurant','Restaurant / Food service'],['school','School / Education'],['hospital','Hospital / Healthcare'],['church','Church / Religious institution'],['ngo','NGO / Organisation'],['factory','Factory / Manufacturer'],['hotel','Hotel / Accommodation'],['professional','Professional services'],['transport','Transport / Logistics']].map(([v,l])=>'<option value="'+v+'" '+((seller.accountType||'business')===v?'selected':'')+'>'+l+'</option>').join('')+'</select></label>'+
   '<label>Business logo URL<input name="logoUrl" maxlength="1200" value="'+esc(seller.logoUrl||'')+'"></label>'+
   '<label>Workplace / cover photo URL<input name="coverImageUrl" maxlength="1200" value="'+esc(seller.coverImageUrl||'')+'"></label>'+
   '<label>Category<input name="category" maxlength="80" value="'+esc(seller.category)+'"></label>'+
   '<label>Region<input name="region" maxlength="40" value="'+esc(seller.region)+'"></label>'+
   '<label>District<input name="district" maxlength="80" value="'+esc(seller.district)+'"></label>'+
   '<label>Sub-county<input name="subCounty" maxlength="100" value="'+esc(seller.subCounty)+'"></label>'+'<label>Refugee settlement<input name="settlement" maxlength="100" value="'+esc(seller.settlement)+'"></label>'+'<label>Location type<input name="areaType" maxlength="30" value="'+esc(seller.areaType)+'"></label>'+'<label>Recorded local area<input name="localAreaName" maxlength="120" value="'+esc(seller.localAreaName)+'"></label>'+'<label>Village / local area<input name="town" maxlength="100" value="'+esc(seller.town||seller.village)+'"></label>'+
   '<label>Business description<textarea name="description" maxlength="1200" rows="4">'+esc(seller.description)+'</textarea></label>'+
   '<button class="btn btn-primary full" type="submit">Save seller details</button></form>';
  $('#adminModal').hidden=false;$('#closeAdminModal').onclick=()=>$('#adminModal').hidden=true;
  $('#editSellerForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),fields=Object.fromEntries(f.entries());try{await api({action:'update_seller',uid,fields});$('#adminModal').hidden=true;await loadSellers()}catch(err){alert(err.message)}};
}
async function recordAdminLogin(email,success,reasonCode=''){try{const headers={'Content-Type':'application/json'};if(success&&auth.currentUser)headers.Authorization='Bearer '+await auth.currentUser.getIdToken();await fetch('/.netlify/functions/login-audit',{method:'POST',headers,body:JSON.stringify({email,success,reasonCode})})}catch(error){console.warn('Could not record owner sign-in activity',error)}}
$('#loginForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),email=String(f.get('email')||'').trim().toLowerCase();say('Signing in…');try{await signInWithEmailAndPassword(auth,email,f.get('password'));await recordAdminLogin(email,true);}catch(err){await recordAdminLogin(email,false,err.code||'login_failed');say(err.message)}};
async function logout(){await signOut(auth)}
$('#logout').onclick=logout;$('#logoutTop').onclick=logout;$('#refresh').onclick=()=>openTab(currentTab);$('#year').textContent=new Date().getFullYear();
document.querySelectorAll('[data-admin-tab]').forEach(b=>b.addEventListener('click',()=>openTab(b.dataset.adminTab)));
$('#adminContent').addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b)return;
 try{
  if(b.id==='refreshSection')return openTab(currentTab);
  if(b.dataset.approvePayment){if(!confirm('Have you checked this MTN transaction in your merchant records and confirmed the correct amount?'))return;await api({action:'approve_promotion_payment',paymentId:b.dataset.approvePayment});alert('Promotion approved and activated for 30 days.');return loadPayments()}
  if(b.dataset.rejectPayment){if(!confirm('Reject this promotion payment request?'))return;await api({action:'reject_promotion_payment',paymentId:b.dataset.rejectPayment});return loadPayments()}
  if(b.dataset.approve){if(!confirm('Have you independently confirmed this MTN payment in your merchant records?'))return;const r=await api({action:'approve',applicationId:b.dataset.approve});alert('Seller approved. Login ID: '+r.sellerId);return loadApplications()}
  if(b.dataset.reject){if(!confirm('Reject this seller application?'))return;await api({action:'reject',applicationId:b.dataset.reject});return loadApplications()}
  if(b.dataset.editProduct)return openProductEditor(b.dataset.editProduct);
  if(b.dataset.toggleProduct){const p=cache.products.find(x=>x.id===b.dataset.toggleProduct);const status=p?.status==='published'?'hidden':'published';if(!confirm((status==='hidden'?'Hide':'Publish')+' this product?'))return;await api({action:'update_product',productId:p.id,fields:{status}});return loadProducts()}
  if(b.dataset.deleteProduct){if(!confirm('Permanently remove this product listing? This cannot be undone.'))return;await api({action:'delete_product',productId:b.dataset.deleteProduct});return loadProducts()}
  if(b.dataset.editSeller)return openSellerEditor(b.dataset.editSeller);
  if(b.dataset.sellerAccess){const next=b.dataset.next;const promptText=next==='suspended'?'Suspend this seller’s account? They will not be able to publish or use Business Desk.':'Restore this seller’s account access?';if(!confirm(promptText))return;await api({action:'set_seller_access',uid:b.dataset.sellerAccess,accountStatus:next});return loadSellers()}
 }catch(err){alert(err.message||'Action failed.')}
});
$('#adminModal').addEventListener('click',e=>{if(e.target.id==='adminModal')$('#adminModal').hidden=true});
onAuthStateChanged(auth,async user=>{
  $('#loginPanel').hidden=!!user;$('#dashboard').hidden=!user;$('#logout').hidden=!user;
  if(!user)return;
  try{await api({action:'whoami'});say('');await openTab('overview')}
  catch(error){await signOut(auth);$('#loginPanel').hidden=false;$('#dashboard').hidden=true;say(error.message||'Owner access only.')}
});
