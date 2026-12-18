import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, sendPasswordResetEmail, updateProfile } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { getFirestore, collection, doc, setDoc, getDoc, getDocs, query, where, orderBy, limit, serverTimestamp, updateDoc, deleteDoc, onSnapshot } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js';
import { ugandaLocations, refugeeSettlements } from './locations-uganda.js';
const app=initializeApp(firebaseConfig), auth=getAuth(app), db=getFirestore(app);
const $=s=>document.querySelector(s); let modalHistory=[]; let sellerActivityPollTimer=null; let sellerOrdersLoaded=false; let sellerEnquiriesLoaded=false; let marketplaceProducts=[]; let filteredMarketplaceProducts=[]; let marketplacePageSize=24; let unsubscribeMarketplaceProducts=null; let activeDeskSection='sales'; let deskRecords=[]; const categories=['Electronics & Phones','Fashion & Clothing','Food & Groceries','Furniture & Home','Beauty & Cosmetics','Agriculture & Farm Products','Vehicles & Spare Parts','Building Materials','Property & Rentals','Restaurants & Food Services','Education & Services','Jobs & Opportunities','Other'];
const icons=['▣','✦','◉','⌂','✿','♧','⌁','▤','⌂','♨','▧','↗','＋'];
function showToast(msg){const t=$('#toast');t.textContent=msg;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),3600)}
function openModal(html){const content=$('#modalContent');if(!$('#modalBackdrop').classList.contains('hidden')&&content.childNodes.length){const previous=document.createDocumentFragment();while(content.firstChild)previous.appendChild(content.firstChild);modalHistory.push(previous);}content.innerHTML=html;$('#modalBackdrop').classList.remove('hidden');$('#accountMenu').classList.add('hidden');const close=$('#modalClose');if(close)close.setAttribute('aria-label',modalHistory.length?'Go back':'Close');}
function closeModal(){const content=$('#modalContent');if(modalHistory.length){content.replaceChildren(modalHistory.pop());const close=$('#modalClose');if(close)close.setAttribute('aria-label',modalHistory.length?'Go back':'Close');return;}$('#modalBackdrop').classList.add('hidden');content.replaceChildren();if(sellerActivityPollTimer){clearInterval(sellerActivityPollTimer);sellerActivityPollTimer=null;}}
function esc(s=''){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function timestampMillis(value){if(!value)return 0;if(typeof value.toMillis==='function')return value.toMillis();if(typeof value.toDate==='function')return value.toDate().getTime();if(value instanceof Date)return value.getTime();if(typeof value==='number')return value<1000000000000?value*1000:value;if(typeof value==='object'){const seconds=value.seconds??value._seconds;if(Number.isFinite(Number(seconds)))return Number(seconds)*1000;}const parsed=Date.parse(value);return Number.isFinite(parsed)?parsed:0;}
function productBoosted(product,now=Date.now()){return timestampMillis(product?.boostedUntil)>now}
function sortMarketplaceProducts(items){const now=Date.now();return items.sort((a,b)=>{const boostDiff=Number(productBoosted(b,now))-Number(productBoosted(a,now));if(boostDiff)return boostDiff;return timestampMillis(b.createdAt)-timestampMillis(a.createdAt);});}
function setFeedStatus(message){const el=$('#feedStatus');if(el)el.textContent=message;}
function authForm(mode='login'){const login=mode==='login';return `<div class="auth-shell"><div class="auth-art"><div class="auth-brand"><span class="brand-mark">K</span><b>KopeBuy</b></div><div class="auth-art-copy"><span>UGANDA'S MARKETPLACE</span><h2>${login?'Welcome back.':'Your next opportunity starts here.'}</h2><p>${login?'Sign in to manage your KopeBuy account, shop and seller studio.':'Create one account to discover products or start selling across Uganda.'}</p><div class="auth-perks"><span>✓ Secure account access</span><span>✓ Seller tools in one place</span><span>✓ Shop local across Uganda</span></div></div></div><div class="auth-panel"><div class="modal-kicker">YOUR KOPEBUY ACCOUNT</div><h2>${login?'Log in':'Create account'}</h2><p class="modal-sub">${login?'Use your email or your approved KopeBuy Seller ID.':'Register with your email address to get started.'}</p><div class="auth-tabs"><button type="button" class="${login?'active':''}" id="tabLogin">Log in</button><button type="button" class="${!login?'active':''}" id="tabRegister">Sign up</button></div><form id="authForm">${login?'':`<label>Full name<input name="name" required placeholder="Your full name" autocomplete="name"></label>`}<label>Email address or Seller ID<input name="email" type="text" autocomplete="username" required placeholder="${login?'Email or Kope-Rwa-XXXXX':'name@example.com'}"></label><label>Password<input name="password" type="password" minlength="6" autocomplete="${login?'current-password':'new-password'}" required placeholder="At least 6 characters"></label><button class="btn btn-primary full auth-submit" type="submit">${login?'Log in to KopeBuy':'Create my account'} <span>→</span></button></form><div class="form-switch">${login?`<button id="forgotBtn" class="text-btn">Forgot password?</button>`:`<span>By creating an account, you agree to use KopeBuy responsibly.</span>`}</div><div class="form-note">Buyers can browse and contact sellers without signing in. To sell, choose “Become a seller” and complete your seller profile.</div></div></div>`}
function normaliseUgandaNumber(value){let n=String(value||'').replace(/[^0-9]/g,'');if(n.startsWith('0'))n='256'+n.slice(1);else if(!n.startsWith('256'))n='256'+n;return n;}
function sellerForm(){return `<div class="modal-kicker">KOPEBUY SELLER REGISTRATION</div><h2>Set up your seller profile</h2><p class="modal-sub">Add your public business name and WhatsApp contact so customers can reach you directly.</p><form id="sellerForm" class="seller-registration-form"><label>Your full name<input name="name" required autocomplete="name" placeholder="Your full name"></label><label>Business / shop name<input name="businessName" required maxlength="120" placeholder="Name customers will see"></label><label>Email address<input name="email" type="email" required autocomplete="email" value="${esc(auth.currentUser?.email||'')}" placeholder="you@example.com" ${auth.currentUser?'readonly':''}></label><label>${auth.currentUser?'Account password (confirm)':'Create password'}<input name="password" type="password" minlength="6" ${auth.currentUser?'':'required'} autocomplete="new-password" placeholder="At least 6 characters"></label><label>WhatsApp number (Uganda)<div class="phone-prefix"><span>+256</span><input name="whatsappNumber" type="tel" inputmode="numeric" maxlength="10" placeholder="7XXXXXXXX" required></div><small>Enter the number after +256, for example 777798581.</small></label><label>Account type<select name="accountType"><option value="individual">Individual seller</option><option value="business">Business / Shop</option><option value="restaurant">Restaurant / Food service</option><option value="school">School / Education</option><option value="hospital">Hospital / Healthcare</option><option value="church">Church / Religious institution</option><option value="ngo">NGO / Organisation</option><option value="factory">Factory / Manufacturer</option><option value="hotel">Hotel / Accommodation</option><option value="professional">Professional services</option><option value="transport">Transport / Logistics</option></select></label><label>Main product / service category<select name="category">${categories.map(c=>`<option>${esc(c)}</option>`).join('')}</select></label><label>Region<select name="region" id="sellerRegion" required><option value="">Choose region</option>${ugandaLocations.map(r=>`<option value="${esc(r.region)}">${esc(r.region)}</option>`).join('')}</select></label><label>District / City<select name="district" id="sellerDistrict" required disabled><option value="">Choose region first</option></select></label><label>Sub-county / Town Council / City Division / Refugee Settlement<select name="subCounty" id="sellerSubCounty" required disabled><option value="">Choose district first</option></select><small>Choose the local sub-county, town council, city division or refugee settlement where your business is based.</small></label><label>Village / Local area (optional)<input name="town" maxlength="100" placeholder="Type your village or local area"></label><label>Business logo / profile image<input name="logoFile" type="file" accept="image/*"></label><label>Workplace / cover photo<input name="coverFile" type="file" accept="image/*"></label><label class="seller-wide">About your shop / what you sell<textarea name="description" rows="3" required placeholder="Briefly describe your products or services"></textarea></label><button class="btn btn-primary full seller-wide" type="submit">Complete seller registration →</button></form><div class="form-note"><b>Required next step:</b> after saving this profile, you must pay the UGX 54,000 six-month membership and submit your transaction ID. You cannot publish products or services that require approval until KopeBuy verifies it.</div>`}
function bindSellerLocationFields(){
 const region=$('#sellerRegion'),district=$('#sellerDistrict'),area=$('#sellerSubCounty');if(!region||!district||!area)return;
 region.onchange=()=>{const selected=ugandaLocations.find(r=>r.region===region.value);district.innerHTML='<option value="">Choose district / city</option>'+(selected?selected.districts.map(d=>'<option value="'+esc(d.name)+'">'+esc(d.name)+'</option>').join(''):'');district.disabled=!selected;area.innerHTML='<option value="">Choose district first</option>';area.disabled=true;};
 district.onchange=()=>{const selectedRegion=ugandaLocations.find(r=>r.region===region.value);const selectedDistrict=selectedRegion?.districts.find(d=>d.name===district.value);if(!selectedDistrict){area.innerHTML='<option value="">Choose district first</option>';area.disabled=true;return;}
  const choices=[...selectedDistrict.subcounties.map(name=>({value:'subcounty::'+name,label:name})),...refugeeSettlements.filter(s=>s.district===selectedDistrict.name).map(s=>({value:'settlement::'+s.name,label:s.name}))].sort((a,b)=>a.label.localeCompare(b.label));
  area.innerHTML='<option value="">Choose local area / refugee settlement</option>'+choices.map(x=>'<option value="'+esc(x.value)+'">'+esc(x.label)+'</option>').join('')+'<option value="other::Other / not listed">Other / not listed</option>';area.disabled=false;
 };
 area.onchange=()=>{const village=$('#sellerForm [name="town"]');if(village){const custom=area.value.startsWith('other::');village.required=custom;village.placeholder=custom?'Enter your local area or settlement name':'Type your village or local area';}};
}
function openSellerRegistration(){openModal(sellerForm());bindSellerLocationFields();$('#sellerForm').addEventListener('submit',applySeller);}
function paymentForm(appId){return `<div class="modal-kicker">APPLICATION CREATED</div><h2>One more step</h2><p class="modal-sub">Your registration is saved. Pay the membership fee, then submit your MoMo transaction ID for admin review.</p><div class="payment-card"><small>MEMBERSHIP FEE · 6 MONTHS</small><strong>UGX 54,000</strong><span>MTN MoMo Pay merchant code</span><b>79073383</b></div><form id="paymentForm"><label>MTN transaction ID<input name="transactionId" required placeholder="Enter transaction ID from your receipt"></label><button class="btn btn-primary full" type="submit">Submit payment reference</button></form><p class="form-note">Submitting a reference does not mean payment is verified. KopeBuy admin will check it and update your application.</p><button id="paymentLater" class="text-btn">I'll do this later</button>`}
function statusView(data){let status=data?.status||'pending_payment';let title=status==='approved'?'Your seller account is approved':status==='rejected'?'Application needs attention':status==='payment_submitted'?'Payment reference received':'Complete your seller application';return `<div class="modal-kicker">SELLER APPLICATION</div><h2>${title}</h2><div class="status-pill">${esc(status.replaceAll('_',' ').toUpperCase())}</div><p class="modal-sub">${status==='approved'?`Your KopeBuy Login ID is <b>${esc(data.sellerId||'being prepared')}</b>. Log in using this ID and the password you created.`:status==='payment_submitted'?'Your transaction reference is waiting for admin verification. We will update your account after review.':'Your application is not approved yet. Follow the payment instructions or wait for the admin response.'}</p>${data?.sellerId?`<div class="seller-id-box">${esc(data.sellerId)}</div>`:''}<button class="btn btn-primary full" id="statusDone">Done</button>`}
function dashboardView(user,profile){
 const isSeller=profile?.role==='seller', isOwner=!!profile?.isOwner;
 return `<div class="modal-kicker">YOUR KOPEBUY ACCOUNT</div><h2>Welcome, ${esc(profile?.name||user.displayName||'there')}.</h2><p class="modal-sub">Manage your KopeBuy account and marketplace activity from here.</p><div class="dash-grid"><div><small>ACCOUNT EMAIL</small><b>${esc(user.email||'')}</b></div><div><small>ACCOUNT TYPE</small><b>${isOwner?'Owner':isSeller?'Seller':'Buyer'}</b></div><div><small>SELLER STATUS</small><b>${esc(profile?.sellerStatus||profile?.status||(isSeller?'Seller profile':'Buyer account'))}</b></div><div><small>SELLER LOGIN ID</small><b>${esc(profile?.sellerId||'Not assigned')}</b></div></div>${isOwner?'<button class="btn btn-primary full" id="ownerConsoleBtn">Open Owner Console →</button>':isSeller?'<button class="btn btn-primary full" id="sellerDashBtn">Open Seller Studio →</button>':'<button class="btn btn-primary full" id="becomeSellerFromDash">Start selling on KopeBuy →</button>'}<button class="btn btn-light full" id="logoutBtn">Log out</button>`;
}
function sellerDash(profile){
 const suspended=profile.accountStatus==='suspended',approved=!suspended&&profile.membershipStatus==='active'&&profile.sellerStatus==='approved';
 const orgType=['school','hospital','church','ngo','professional','transport'].includes(profile.accountType);
 const mainArea=profile.settlement||profile.subCounty||profile.localAreaName||'';
 const location=[mainArea,profile.village||profile.town,profile.district,profile.region].filter(Boolean).join(', ')||'Not set';
 const accountType=profile.accountType||'business';
 const typeLabel=({individual:'Individual seller',business:'Business / Shop',restaurant:'Restaurant / Food service',school:'School / Education',hospital:'Hospital / Healthcare',church:'Church / Religious institution',ngo:'NGO / Organisation',factory:'Factory / Manufacturer',hotel:'Hotel / Accommodation',professional:'Professional services',transport:'Transport / Logistics'})[accountType]||'Business';
 const membershipLabel=approved?'Active':profile.membershipStatus==='pending_verification'?'Payment under review':profile.membershipStatus==='pending_payment'?'Payment required':'Not active';
 let capability='';
 if(approved&&!orgType){
  capability='<div class="dashboard-actions"><button class="btn btn-primary" id="addProductBtn">＋ '+(accountType==='restaurant'?'Add menu item':'Add product / listing')+'</button><button class="btn btn-light" id="businessDeskBtn">Business Desk</button><button class="btn btn-light" id="ordersBtn">Incoming orders</button><button class="btn btn-light" id="boostPaymentBtn">Boost a listing · UGX 20,000</button><button class="btn btn-light" id="advertPaymentBtn">Advertise · UGX 5,000</button><button class="btn btn-light" id="businessContentBtn">'+(accountType==='restaurant'?'Manage menu information':accountType==='factory'?'Manage wholesale information':'Manage business services')+'</button></div><h3 class="desk-section-title">Incoming customer orders</h3><div id="sellerOrders" class="mini-list">Loading orders…</div><h3 class="desk-section-title">Your products / menu</h3><div id="sellerProducts" class="mini-list">Loading listings…</div><h3 class="desk-section-title">Promotion payment requests</h3><div id="sellerPromotionRequests" class="mini-list">Loading payment requests…</div>';
 }else if(approved){
  capability='<div class="dashboard-actions"><button class="btn btn-primary" id="businessContentBtn">'+(accountType==='school'?'Manage programmes & admissions':accountType==='hospital'?'Manage departments & services':accountType==='church'?'Manage events & ministries':accountType==='professional'||accountType==='transport'?'Manage services & enquiries':'Manage projects & programmes')+'</button><button class="btn btn-light" id="enquiriesBtn">Incoming enquiries</button><button class="btn btn-light" id="businessDeskBtn">Business records</button><button class="btn btn-light" id="advertPaymentBtn">Advertise · UGX 5,000</button></div><h3 class="desk-section-title">Customer enquiries</h3><div id="sellerEnquiries" class="mini-list">Loading enquiries…</div><p class="form-note">Your public KopeBuy page is designed for enquiries and service information. It does not force customers to use product checkout.</p>';
 }else if(!suspended){
  capability='<div class="membership-lock"><h3>Membership approval required</h3><p>Your seller profile is saved, but publishing, orders and business tools remain locked until the UGX 54,000 six-month membership payment is verified.</p><button class="btn btn-primary" id="membershipBtn">'+(profile.sellerStatus==='payment_submitted'?'View payment status':'Pay membership & submit transaction ID')+'</button></div>';
 }
 return '<div class="modal-kicker">KOPEBUY SELLER SPACE</div><h2>Your Seller Studio</h2><p class="modal-sub">Manage your '+esc(typeLabel.toLowerCase())+' profile and KopeBuy activity.</p><div class="dash-grid"><div><small>SELLER LOGIN ID</small><b>'+esc(profile.sellerId||'Not assigned')+'</b></div><div><small>MEMBERSHIP</small><b>'+esc(membershipLabel)+'</b></div><div><small>ACCOUNT TYPE</small><b>'+esc(typeLabel)+'</b></div><div><small>LOCATION</small><b>'+esc(location)+'</b></div></div>'+(suspended?'<div class="form-note">Your seller access is suspended. Contact KopeBuy support.</div>':'')+'<div class="dashboard-actions"><button class="btn btn-light" id="editBusinessBtn">Edit business information</button></div>'+capability+'<button class="btn btn-light full" id="logoutBtn">Log out</button>';
}
async function openLogin(){openModal(authForm('login'));bindAuth('login')}
async function recordLoginAttempt(email,success,reasonCode=''){
 try{const headers={'Content-Type':'application/json'};if(success&&auth.currentUser)headers.Authorization='Bearer '+await auth.currentUser.getIdToken();await fetch('/.netlify/functions/login-audit',{method:'POST',headers,body:JSON.stringify({email,success,reasonCode})})}catch(error){console.warn('Login activity could not be recorded',error)}
}
function bindAuth(mode){
 $('#authForm')?.addEventListener('submit',async e=>{
  e.preventDefault();const f=new FormData(e.target),email=f.get('email').trim().toLowerCase(),password=f.get('password');let auditEmail=email;
  try{
   if(mode==='login'){
    if(email.startsWith('kope-')){const r=await fetch('/.netlify/functions/login-lookup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sellerId:email})});const d=await r.json();if(!r.ok)throw new Error(d.error||'Login ID lookup failed.');auditEmail=d.email;}
    await signInWithEmailAndPassword(auth,auditEmail,password);await recordLoginAttempt(auditEmail,true);closeModal();showToast('You are logged in.');
   }else{
    const cred=await createUserWithEmailAndPassword(auth,email,password);await updateProfile(cred.user,{displayName:f.get('name')});await setDoc(doc(db,'users',cred.user.uid),{uid:cred.user.uid,name:f.get('name'),email,role:'buyer',createdAt:serverTimestamp()});closeModal();showToast('Account created successfully.');
   }
  }catch(err){if(mode==='login')await recordLoginAttempt(auditEmail,false,err.code||'login_failed');showToast(friendlyError(err))}
 });
 $('#switchAuth')?.addEventListener('click',()=>{const next=mode==='login'?'register':'login';openModal(authForm(next));bindAuth(next)});
 $('#tabLogin')?.addEventListener('click',()=>{openModal(authForm('login'));bindAuth('login')});
 $('#tabRegister')?.addEventListener('click',()=>{openModal(authForm('register'));bindAuth('register')});
 $('#forgotBtn')?.addEventListener('click',async()=>{const email=$('#authForm [name=email]').value.trim();if(!email)return showToast('Enter your email address first.');try{await sendPasswordResetEmail(auth,email);showToast('Password reset email sent.')}catch(e){showToast(friendlyError(e))}})
}
function friendlyError(e){return ({'auth/invalid-credential':'Email or password is incorrect.','auth/email-already-in-use':'This email is already registered. No new account was created and you were not automatically logged in. Choose Log in and use your existing password. If you forgot it, use Forgot password.','auth/weak-password':'Use a password with at least 6 characters.','auth/invalid-email':'Enter a valid email address.','auth/network-request-failed':'Check your internet connection.'})[e.code]||e.message||'Something went wrong.'}
async function uploadBusinessImage(file,folder='businesses'){
 if(!file||!file.size)return '';
 if(file.size>8*1024*1024)throw new Error('Choose business images smaller than 8 MB.');
 const data=new FormData();data.append('file',file);data.append('upload_preset','ml_default');data.append('folder','kopebuy/'+folder);
 const response=await fetch('https://api.cloudinary.com/v1_1/brxkxr4g/image/upload',{method:'POST',body:data});
 const result=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result.error?.message||'Business image upload failed.');
 return result.secure_url||'';
}
async function applySeller(e){
 e.preventDefault();const f=new FormData(e.target);let user=auth.currentUser;const email=String(user?.email||f.get('email')||'').trim().toLowerCase();
 try{
  if(user){if((user.email||'').toLowerCase()!==email)throw new Error('This email does not match the signed-in account. Log out and sign in with the correct email.')}
  else{if(!f.get('password'))throw new Error('Sign in first using your existing account, or enter a password to create a new account.');const cred=await createUserWithEmailAndPassword(auth,email,f.get('password'));user=cred.user;await updateProfile(user,{displayName:f.get('name')})}
  const id='app_'+user.uid,existing=await getDoc(doc(db,'sellerApplications',id)),existingUserSnap=await getDoc(doc(db,'users',user.uid)),existingUser=existingUserSnap.exists()?existingUserSnap.data():{},persistedRole=existingUser.role==='seller'?'seller':'buyer';
  if(existing.exists()&&existing.data().status==='approved'){const profile=await getDoc(doc(db,'users',user.uid));if(profile.exists()&&profile.data().membershipStatus==='active'){openSellerDashboard(profile.data());return}}
  const whatsappNumber=normaliseUgandaNumber(f.get('whatsappNumber'));if(!/^256[0-9]{9}$/.test(whatsappNumber))throw new Error('Enter a valid Ugandan WhatsApp number after +256.');
  const locationValue=String(f.get('subCounty')||''),[areaType,areaName]=locationValue.split('::');
  const regionEntry=ugandaLocations.find(r=>r.region===String(f.get('region')||'')),districtEntry=regionEntry?.districts.find(d=>d.name===String(f.get('district')||''));
  const validArea=areaType==='subcounty'?!!districtEntry?.subcounties.includes(areaName):areaType==='settlement'?refugeeSettlements.some(x=>x.district===districtEntry?.name&&x.name===areaName):areaType==='other';
  if(!districtEntry||!areaName||!validArea)throw new Error('Choose a valid sub-county or refugee settlement for the selected district.');
  const village=String(f.get('town')||'').trim();if(areaType==='other'&&!village)throw new Error('Type the local area because it is not in the list.');
  const accountType=String(f.get('accountType')||'business'),logoUrl=await uploadBusinessImage(f.get('logoFile')),coverImageUrl=await uploadBusinessImage(f.get('coverFile'));
  if(accountType!=='individual'&&!logoUrl&&!coverImageUrl&&!existing.data()?.logoUrl&&!existing.data()?.coverImageUrl)throw new Error('Please upload a business logo or a workplace photo before registration.');
  const payload={uid:user.uid,name:String(f.get('name')||'').trim(),businessName:String(f.get('businessName')||'').trim(),email,phone:'+'+whatsappNumber,whatsappNumber,sellerType:f.get('accountType')==='individual'?'Individual seller':'Business',accountType,logoUrl:logoUrl||existing.data()?.logoUrl||'',coverImageUrl:coverImageUrl||existing.data()?.coverImageUrl||'',category:f.get('category'),region:f.get('region'),district:f.get('district').trim(),subCounty:areaType==='subcounty'?areaName:'',settlement:areaType==='settlement'?areaName:'',areaType,localAreaName:areaType==='other'?village:areaName,town:village,village,description:f.get('description'),status:existing.exists()?(existing.data().status||'pending_payment'):'pending_payment',membershipFee:54000,membershipMonths:6,createdAt:existing.exists()?(existing.data().createdAt||serverTimestamp()):serverTimestamp(),updatedAt:serverTimestamp()};
  await setDoc(doc(db,'sellerApplications',id),payload,{merge:true});
  await setDoc(doc(db,'users',user.uid),{uid:user.uid,name:payload.name,businessName:payload.businessName,email,phone:payload.phone,whatsappNumber:payload.whatsappNumber,role:persistedRole,sellerStatus:existingUser.sellerStatus||'pending_payment',membershipStatus:existingUser.membershipStatus||'pending_payment',status:existingUser.status||'pending_payment',sellerApplicationId:id,sellerType:payload.sellerType,accountType:payload.accountType,logoUrl:payload.logoUrl,coverImageUrl:payload.coverImageUrl,category:payload.category,region:payload.region,district:payload.district,subCounty:payload.subCounty,settlement:payload.settlement,areaType:payload.areaType,localAreaName:payload.localAreaName,town:payload.town,village:payload.village,description:payload.description,updatedAt:serverTimestamp()},{merge:true});
  await updateAuthUI(user);
  showSellerMembershipPayment(payload);
  showToast('Seller profile saved. Submit your membership payment reference to continue.');
 }catch(err){if(err.code==='auth/email-already-in-use')showToast('This email already has an account. Log in first, then choose Become a seller. Your existing account is safe.');else showToast(friendlyError(err))}
}
function showSellerMembershipPayment(profile){
 openModal('<div class="modal-kicker">SELLER MEMBERSHIP · REQUIRED</div><h2>Complete your membership payment</h2><p class="modal-sub">Your seller profile is saved, but products cannot be published until KopeBuy verifies your six-month membership payment.</p><div class="payment-card"><small>MEMBERSHIP · 6 MONTHS</small><strong>UGX 54,000</strong><span>MTN MoMo Pay merchant code</span><b>79073383</b></div><form id="sellerMembershipForm"><label>MTN transaction ID<input name="transactionId" maxlength="80" required placeholder="Enter the ID from your payment receipt"></label><button class="btn btn-primary full" type="submit">Submit payment reference</button></form><p class="form-note">After submission, the KopeBuy team will verify the payment in the merchant records. Seller publishing remains locked until approval.</p>');
 $('#sellerMembershipForm').onsubmit=async e=>{e.preventDefault();const form=e.target,button=form.querySelector('button[type=submit]'),transactionId=String(new FormData(form).get('transactionId')||'').trim().toUpperCase();if(!transactionId)return;button.disabled=true;button.textContent='Submitting…';try{
  await businessRequest({action:'submit_membership_payment',transactionId});
  await updateAuthUI(auth.currentUser);
  const userRef=doc(db,'users',auth.currentUser.uid);
  openModal('<div class="modal-kicker">PAYMENT REFERENCE SUBMITTED</div><h2>Waiting for verification</h2><p class="modal-sub">Your membership transaction ID has been sent to KopeBuy administration. Product publishing will unlock after the payment is verified and your seller account is approved.</p><div class="status-pill">PENDING ADMIN APPROVAL</div><button class="btn btn-primary full" id="membershipDone">Open account status</button>');$('#membershipDone').onclick=async()=>{const snap=await getDoc(userRef);if(snap.exists())openSellerDashboard(snap.data())};
 }catch(err){showToast(friendlyError(err));button.disabled=false;button.textContent='Submit payment reference'}};
}
async function openAccount(){
 if(!auth.currentUser)return openLogin();
 const user=auth.currentUser;let p={};
 try{const snap=await getDoc(doc(db,'users',user.uid));if(snap.exists())p=snap.data()}catch{}
 p.isOwner=await isOwner(user);
 openModal(dashboardView(user,p));
 $('#logoutBtn')?.addEventListener('click',async()=>{await signOut(auth);closeModal();showToast('You have logged out.')});
 $('#becomeSellerFromDash')?.addEventListener('click',openSellerRegistration);
 $('#sellerDashBtn')?.addEventListener('click',()=>openSellerDashboard(p));
 $('#ownerConsoleBtn')?.addEventListener('click',()=>location.href='admin.html');
}
async function openPromotionPayment(type){
 const isBoost=type==='boost';
 const options=isBoost?'<div class="form-note">After the owner approves your UGX 20,000 payment, a <b>Boost Product</b> button will appear beside your listings. Choose which product to promote then.</div>':'<label>Advert headline<input name="headline" maxlength="120" required placeholder="What should customers notice?"></label><label>Advert description<textarea name="description" maxlength="300" rows="3" required placeholder="Describe your business or offer"></textarea></label><label>Website / advert link (optional)<input name="link" type="url" maxlength="500" placeholder="https://..."></label>';
 const amount=isBoost?20000:5000,title=isBoost?'Product boost':'Marketplace advertisement';
 openModal('<div class="modal-kicker">KOPEBUY PROMOTIONS</div><h2>'+title+'</h2><p class="modal-sub">'+(isBoost?'Pay once to unlock one product boost for 30 days. After approval, choose the exact listing to promote from your Seller Studio.':'Submit your business advert for a 30-day placement on the KopeBuy homepage.')+'</p><div class="payment-card"><small>'+title.toUpperCase()+' · 30 DAYS</small><strong>UGX '+amount.toLocaleString()+'</strong><span>MTN MoMo Pay merchant code</span><b>79073383</b></div><form id="promotionPaymentForm">'+options+'<label>MTN transaction ID<input name="transactionId" maxlength="80" required placeholder="Enter the transaction ID from your receipt"></label><button class="btn btn-primary full" type="submit">Submit payment for approval</button></form><p class="form-note">KopeBuy admin will check your payment in the merchant records. Your promotion starts only after approval.</p>');
 $('#promotionPaymentForm').onsubmit=async e=>{
  e.preventDefault();const f=new FormData(e.target),payload={action:'create_promotion_request',type,transactionId:String(f.get('transactionId')||'').trim()};
  if(!isBoost){payload.headline=f.get('headline');payload.description=f.get('description');payload.link=f.get('link')}
  const button=e.target.querySelector('button[type=submit]');button.disabled=true;button.textContent='Submitting…';
  try{await businessRequest(payload);openModal('<div class="modal-kicker">PAYMENT RECEIVED</div><h2>Waiting for owner approval</h2><p class="modal-sub">Your '+title.toLowerCase()+' payment reference has been submitted. '+(isBoost?'After approval, choose a product using its Boost Product button.':'Your advert will activate after KopeBuy verifies the MTN transaction.')+'</p><button class="btn btn-primary full" id="promotionDone">Done</button>');$('#promotionDone').onclick=()=>{openSellerDashboardFromCurrent()};}
  catch(err){showToast(err.message||'Could not submit payment.');button.disabled=false;button.textContent='Submit payment for approval'}
 };
}
function openSellerDashboardFromCurrent(){getDoc(doc(db,'users',auth.currentUser.uid)).then(s=>{if(s.exists())openSellerDashboard(s.data())})}
async function loadSellerPromotionRequests(){
 const box=$('#sellerPromotionRequests');if(!box)return;
 try{const d=await businessRequest({action:'list_my_payments'});const rows=d.payments||[];
  box.innerHTML=rows.length?rows.map(p=>'<div class="desk-record"><div><b>'+esc(p.type==='boost'?'Product boost':'Advertisement')+'</b><small>UGX '+Number(p.amount||0).toLocaleString()+' · '+esc(p.transactionId||'')+'</small></div><span class="admin-status '+(p.status==='approved'?'':'warn')+'">'+esc(p.status||'pending')+'</span></div>').join(''):'<div class="form-note">No promotion payments submitted yet.</div>';
 }catch(e){box.textContent='Payment requests will appear here.'}
}
async function openSellerDashboard(profile){
 const liveProfile={...profile};
 openModal(sellerDash(liveProfile));
 $('#logoutBtn').onclick=async()=>{await signOut(auth);closeModal();showToast('You have logged out.')};
 $('#editBusinessBtn').onclick=()=>editBusinessProfile(liveProfile);
 $('#membershipBtn')?.addEventListener('click',async()=>{const snap=await getDoc(doc(db,'sellerApplications','app_'+auth.currentUser.uid));if(snap.exists()&&snap.data().status==='payment_submitted'){openModal('<div class="modal-kicker">MEMBERSHIP VERIFICATION</div><h2>Payment reference submitted</h2><p class="modal-sub">Your membership payment is waiting for KopeBuy admin verification. You cannot publish products until it is approved.</p><div class="status-pill">PENDING VERIFICATION</div><button class="btn btn-primary full" id="membershipStatusBack">Back to Seller Studio</button>');$('#membershipStatusBack').onclick=()=>openSellerDashboard(liveProfile);}else showSellerMembershipPayment(liveProfile)});
 $('#addProductBtn')?.addEventListener('click',()=>openProductForm());
 $('#businessDeskBtn')?.addEventListener('click',openBusinessDesk);
 $('#boostPaymentBtn')?.addEventListener('click',()=>openPromotionPayment('boost'));
 $('#advertPaymentBtn')?.addEventListener('click',()=>openPromotionPayment('advertisement'));
 if(liveProfile.membershipStatus==='active'&&liveProfile.sellerStatus==='approved'){loadSellerPromotionRequests();loadSellerProducts();loadSellerOrders();loadBusinessEnquiries();if(sellerActivityPollTimer)clearInterval(sellerActivityPollTimer);sellerActivityPollTimer=setInterval(()=>{loadSellerOrders();loadBusinessEnquiries()},30000);}
 $('#ordersBtn')?.addEventListener('click',loadSellerOrders);
 $('#enquiriesBtn')?.addEventListener('click',loadBusinessEnquiries);
 $('#businessContentBtn')?.addEventListener('click',()=>openBusinessContent(liveProfile));
}
let seenBusinessEnquiryIds=new Set();
async function loadBusinessEnquiries(){
 const box=$('#sellerEnquiries');if(!box||!auth.currentUser)return;
 try{
  const data=await businessRequest({action:'list_business_enquiries'}),rows=data.enquiries||[];
  const fresh=rows.filter(x=>!seenBusinessEnquiryIds.has(x.id));rows.forEach(x=>seenBusinessEnquiryIds.add(x.id));
  if(sellerEnquiriesLoaded&&fresh.length)showToast(fresh.length+' new organisation enquiry'+(fresh.length===1?'':'ies')+' received.');
  sellerEnquiriesLoaded=true;
  box.innerHTML=rows.length?rows.map(x=>'<article class="desk-record seller-order-card"><div><b>'+esc(x.subject||'Customer enquiry')+'</b><small>'+esc(x.customerName)+' · '+esc(x.customerPhone)+' · '+esc(x.createdAt?new Date(x.createdAt).toLocaleString():'')+'</small><small>'+esc(x.customerEmail||'No email provided')+' · '+esc(x.location||'Location not provided')+'</small><p>'+esc(x.message||'')+'</p></div><div><span class="admin-status '+(x.status==='new'?'warn':'')+'">'+esc(x.status||'new')+'</span><small><a href="tel:+'+esc(x.customerPhone||'')+'">Call customer</a></small><div class="admin-actions">'+(x.status==='new'?'<button class="btn btn-primary" data-enquiry-status="contacted" data-enquiry-id="'+esc(x.id)+'">Mark contacted</button>':'')+(x.status==='contacted'?'<button class="btn btn-light" data-enquiry-status="in_progress" data-enquiry-id="'+esc(x.id)+'">In progress</button>':'')+(x.status!=='resolved'&&x.status!=='closed'?'<button class="btn btn-light" data-enquiry-status="resolved" data-enquiry-id="'+esc(x.id)+'">Resolve</button>':'')+'</div></div></article>').join(''):'<div class="form-note">No enquiries received yet. Messages from your public business page will appear here.</div>';
  box.querySelectorAll('[data-enquiry-status]').forEach(button=>button.onclick=async()=>{button.disabled=true;try{await businessRequest({action:'update_enquiry_status',enquiryId:button.dataset.enquiryId,status:button.dataset.enquiryStatus});showToast('Enquiry updated.');await loadBusinessEnquiries()}catch(e){showToast(friendlyError(e));button.disabled=false}});
 }catch(error){box.textContent='Could not load enquiries: '+friendlyError(error)}
}
let seenSellerOrderIds=new Set();
async function loadSellerOrders(){
 const box=$('#sellerOrders');if(!box||!auth.currentUser)return;
 try{
  const data=await businessRequest({action:'list_seller_orders'}),orders=data.orders||[];
  const newOrders=orders.filter(o=>!seenSellerOrderIds.has(o.id));orders.forEach(o=>seenSellerOrderIds.add(o.id));
  if(newOrders.length)showToast(newOrders.length+' new customer order'+(newOrders.length===1?'':'s')+' received.');
  sellerOrdersLoaded=true;
  box.innerHTML=orders.length?orders.map(o=>{
   const actions=o.status==='pending'?'<button class="btn btn-primary" data-order-status="accepted" data-order-id="'+esc(o.id)+'">Accept</button><button class="btn btn-light" data-order-status="rejected" data-order-id="'+esc(o.id)+'">Reject</button>':
    o.status==='accepted'?'<button class="btn btn-primary" data-order-status="preparing" data-order-id="'+esc(o.id)+'">Start preparing</button>':
    o.status==='preparing'?'<button class="btn btn-primary" data-order-status="ready" data-order-id="'+esc(o.id)+'">Mark ready</button>':
    o.status==='ready'?'<button class="btn btn-primary" data-order-status="completed" data-order-id="'+esc(o.id)+'">Complete order</button>':'';
   return '<article class="desk-record seller-order-card"><div><b>'+esc(o.productName)+' × '+Number(o.quantity||1)+'</b><small>'+esc(o.customerName)+' · '+esc(o.customerPhone)+' · '+esc(o.createdAt?new Date(o.createdAt).toLocaleString():'')+'</small><small>Deliver / collect: '+esc(o.deliveryLocation||'Not provided')+'</small>'+(o.notes?'<small>Instructions: '+esc(o.notes)+'</small>':'')+'</div><div><span class="admin-status '+(o.status==='pending'?'warn':'')+'">'+esc(o.status||'pending')+'</span><small>Subtotal UGX '+Number(o.subtotal||0).toLocaleString()+' · Fee UGX '+Number(o.serviceFee||0).toLocaleString()+'</small><b>Total UGX '+Number(o.total||0).toLocaleString()+'</b><div class="admin-actions">'+actions+'</div></div></article>';
  }).join(''):'<div class="form-note">No customer orders have arrived yet. New orders will appear here.</div>';
  box.querySelectorAll('[data-order-status]').forEach(button=>button.onclick=async()=>{button.disabled=true;try{await businessRequest({action:'update_order_status',orderId:button.dataset.orderId,status:button.dataset.orderStatus});showToast('Order status updated.');await loadSellerOrders()}catch(e){showToast(friendlyError(e));button.disabled=false}});
 }catch(error){box.textContent='Could not load customer orders: '+friendlyError(error)}
}
async function openBusinessContent(profile){
 const accountType=profile.accountType||'business';
 const kinds=accountType==='school'?[['programme','Programme'],['service','School service']]:
 accountType==='hospital'?[['department','Department'],['service','Healthcare service']]:
 accountType==='church'?[['event','Event'],['ministry','Ministry'],['announcement','Announcement']]:
 accountType==='ngo'?[['programme','Programme'],['project','Project']]:
 accountType==='factory'?[['wholesale','Wholesale information'],['service','Manufacturing service']]:
 accountType==='restaurant'?[['service','Dining / delivery information'],['announcement','Announcement']]:
 [['service','Service'],['event','Event'],['announcement','Announcement']];
 const title=({school:'Programmes & admissions',hospital:'Departments & services',church:'Events & ministries',ngo:'Projects & programmes',factory:'Wholesale information',restaurant:'Restaurant information',hotel:'Hotel services'})[accountType]||'Business services';
 openModal('<div class="modal-kicker">BUSINESS MANAGEMENT</div><h2>'+esc(title)+'</h2><p class="modal-sub">Publish information customers can view on your public KopeBuy business page.</p><button class="btn btn-primary full" id="addBusinessContent">＋ Add new information</button><div id="businessContentList" class="mini-list"><div class="admin-empty">Loading…</div></div>');
 const list=$('#businessContentList');
 const render=async()=>{try{const data=await businessRequest({action:'list_business_content'}),items=data.items||[];list.innerHTML=items.length?items.map(x=>'<article class="desk-record"><div><small>'+esc(kinds.find(k=>k[0]===x.kind)?.[1]||x.kind)+'</small><b>'+esc(x.title)+'</b><small>'+esc(x.description)+'</small></div><div class="admin-actions"><button class="btn btn-light" data-content-edit="'+esc(x.id)+'">Edit</button><button class="btn btn-light" data-content-delete="'+esc(x.id)+'">Delete</button></div></article>').join(''):'<div class="form-note">Nothing published yet. Add your first item above.</div>';
 list.querySelectorAll('[data-content-edit]').forEach(b=>b.onclick=()=>edit(items.find(x=>x.id===b.dataset.contentEdit)));
 list.querySelectorAll('[data-content-delete]').forEach(b=>b.onclick=async()=>{if(!confirm('Delete this public information item?'))return;try{await businessRequest({action:'delete_business_content',id:b.dataset.contentDelete});await render();showToast('Business information removed.')}catch(e){showToast(friendlyError(e))}});
 }catch(e){list.textContent='Could not load content: '+friendlyError(e)}};
 const edit=item=>{
  openModal('<div class="modal-kicker">PUBLIC BUSINESS INFORMATION</div><h2>'+(item?'Edit information':'Add information')+'</h2><form id="businessContentForm"><label>Type<select name="kind">'+kinds.map(k=>'<option value="'+k[0]+'" '+(item?.kind===k[0]?'selected':'')+'>'+esc(k[1])+'</option>').join('')+'</select></label><label>Title<input name="title" required maxlength="120" value="'+esc(item?.title||'')+'" placeholder="Enter a clear title"></label><label>Description<textarea name="description" rows="5" maxlength="1200" required placeholder="Explain this service, programme, department or event">'+esc(item?.description||'')+'</textarea></label><button class="btn btn-primary full" type="submit">Publish information</button></form>');
  $('#businessContentForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),button=e.target.querySelector('button');button.disabled=true;try{await businessRequest({action:'save_business_content',id:item?.id||'',item:{kind:f.get('kind'),title:f.get('title'),description:f.get('description')}});showToast('Information published.');openBusinessContent(profile)}catch(err){showToast(friendlyError(err));button.disabled=false}};
 };
 $('#addBusinessContent').onclick=()=>edit(null);
 await render();
}
async function editBusinessProfile(profile){
 const p={...profile};
 openModal('<div class="modal-kicker">BUSINESS PROFILE</div><h2>Edit business information</h2><p class="modal-sub">Update the details customers see on your KopeBuy business page. Your logo and workplace image are optional.</p><form id="businessProfileForm"><label>Business / organisation name<input name="businessName" maxlength="120" required value="'+esc(p.businessName||'')+'"></label><label>Account type<select name="accountType">'+[['individual','Individual seller'],['business','Business / Shop'],['restaurant','Restaurant / Food service'],['school','School / Education'],['hospital','Hospital / Healthcare'],['church','Church / Religious institution'],['ngo','NGO / Organisation'],['factory','Factory / Manufacturer'],['hotel','Hotel / Accommodation'],['professional','Professional services'],['transport','Transport / Logistics']].map(([v,l])=>'<option value="'+v+'" '+((p.accountType||'business')===v?'selected':'')+'>'+l+'</option>').join('')+'</select></label><label>WhatsApp number<input name="whatsappNumber" required value="'+esc(p.whatsappNumber||'')+'"></label><label>Phone number<input name="phone" value="'+esc(p.phone||'')+'"></label><label>Business description<textarea name="description" rows="4" maxlength="1200">'+esc(p.description||'')+'</textarea></label><label>Business logo / profile image<input name="logoFile" type="file" accept="image/*"></label><label>Workplace / cover photo<input name="coverFile" type="file" accept="image/*"></label><div class="form-note">Current logo: '+(p.logoUrl?'<a href="'+esc(p.logoUrl)+'" target="_blank" rel="noopener">View logo</a>':'Not uploaded')+' · Workplace photo: '+(p.coverImageUrl?'<a href="'+esc(p.coverImageUrl)+'" target="_blank" rel="noopener">View photo</a>':'Not uploaded')+'</div><button class="btn btn-primary full" type="submit">Save business information</button></form>');
 $('#businessProfileForm').onsubmit=async e=>{e.preventDefault();const form=e.target,f=new FormData(form),button=form.querySelector('button[type=submit]');button.disabled=true;button.textContent='Saving…';try{
  const uploadImage=async file=>{if(!file||!file.size)return '';if(file.size>8*1024*1024)throw new Error('Choose images smaller than 8 MB.');const data=new FormData();data.append('file',file);data.append('upload_preset','ml_default');data.append('folder','kopebuy/businesses');const response=await fetch('https://api.cloudinary.com/v1_1/brxkxr4g/image/upload',{method:'POST',body:data});const result=await response.json();if(!response.ok)throw new Error(result.error?.message||'Image upload failed.');return result.secure_url||'';};
  const logoUrl=await uploadImage(f.get('logoFile')),coverImageUrl=await uploadImage(f.get('coverFile'));
  const fields={businessName:String(f.get('businessName')||'').trim(),accountType:String(f.get('accountType')||'business'),whatsappNumber:normaliseUgandaNumber(f.get('whatsappNumber')),phone:String(f.get('phone')||'').trim(),description:String(f.get('description')||'').trim()};
  if(logoUrl)fields.logoUrl=logoUrl;if(coverImageUrl)fields.coverImageUrl=coverImageUrl;
  await businessRequest({action:'update_business_profile',fields});
  const fresh=await getDoc(doc(db,'users',auth.currentUser.uid));showToast('Business information updated.');openSellerDashboard(fresh.data());
 }catch(err){showToast(friendlyError(err));button.disabled=false;button.textContent='Try saving again';}
 };
}
async function loadSellerProducts(){
 const box=$('#sellerProducts');if(!box||!auth.currentUser)return;
 try{
  const [snap,paymentsData]=await Promise.all([
   getDocs(query(collection(db,'products'),where('sellerUid','==',auth.currentUser.uid),limit(100))),
   businessRequest({action:'list_my_payments'})
  ]);
  const now=Date.now(),availableBoost=(paymentsData.payments||[]).find(p=>p.type==='boost'&&p.status==='approved'&&!p.productId&&!p.boostActivatedAt&&timestampMillis(p.expiresAt)>now);
  if(!snap.size){box.textContent='No products yet. Use Add product to publish your first listing.';return}
  box.innerHTML=snap.docs.map(d=>{const p=d.data(),boosted=productBoosted(p,now);return `<div class="desk-record"><div><b>${esc(p.name||'Untitled product')}</b><small>UGX ${Number(p.price||0).toLocaleString()} · ${esc(p.category||'')} · ${esc(p.status||'published')}${boosted?' · BOOSTED':''}</small></div><div class="admin-actions"><button class="btn btn-light" data-seller-edit="${esc(d.id)}">Edit</button>${availableBoost&&p.status==='published'&&!boosted?'<button class="btn btn-primary" data-seller-boost="'+esc(d.id)+'">Boost Product</button>':''}<button class="btn btn-light" data-seller-toggle="${esc(d.id)}" data-status="${p.status==='published'?'hidden':'published'}">${p.status==='published'?'Hide':'Publish'}</button><button class="btn btn-light" data-seller-delete="${esc(d.id)}">Remove</button></div></div>`}).join('');
  box.querySelectorAll('[data-seller-edit]').forEach(b=>b.onclick=()=>editOwnProduct(b.dataset.sellerEdit));
  box.querySelectorAll('[data-seller-boost]').forEach(b=>b.onclick=async()=>{if(!confirm('Use your approved boost payment to promote this product for the remaining boost period?'))return;try{await businessRequest({action:'activate_approved_boost',productId:b.dataset.sellerBoost});showToast('Your product is now boosted.');await loadSellerProducts();loadProducts()}catch(e){showToast(friendlyError(e))}});
  box.querySelectorAll('[data-seller-toggle]').forEach(b=>b.onclick=async()=>{try{await businessRequest({action:'set_product_status',productId:b.dataset.sellerToggle,status:b.dataset.status});await loadSellerProducts();await loadProducts();loadAdvertisements();showToast('Listing status updated.')}catch(e){showToast(friendlyError(e))}});
  box.querySelectorAll('[data-seller-delete]').forEach(b=>b.onclick=async()=>{if(!confirm('Remove this product listing?'))return;try{await businessRequest({action:'delete_product',productId:b.dataset.sellerDelete});await loadSellerProducts();await loadProducts();showToast('Product removed.')}catch(e){showToast(friendlyError(e))}});
 }catch(e){box.textContent='Could not load your products: '+friendlyError(e)}
}
async function editOwnProduct(id){
 const snap=await getDoc(doc(db,'products',id));if(!snap.exists()||snap.data().sellerUid!==auth.currentUser?.uid)return showToast('Product not found in your listings.');
 const p=snap.data();
 openModal(`<div class="modal-kicker">SELLER STUDIO</div><h2>Edit product</h2><form id="ownEditProduct"><label>Product name<input name="name" value="${esc(p.name)}" required maxlength="120"></label><label>Price (UGX)<input name="price" type="number" min="0" value="${esc(p.price)}" required></label><label>Category<input name="category" value="${esc(p.category)}" required></label><label>Description<textarea name="description" rows="3" required>${esc(p.description)}</textarea></label><button class="btn btn-primary full" type="submit">Save changes</button></form>`);
 $('#ownEditProduct').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);try{await businessRequest({action:'edit_product',productId:id,fields:{name:String(f.get('name')).trim(),price:Number(f.get('price')),category:String(f.get('category')).trim(),description:String(f.get('description')).trim()}});openSellerDashboard((await getDoc(doc(db,'users',auth.currentUser.uid))).data());await loadProducts();showToast('Product updated.')}catch(err){showToast(friendlyError(err))}};
}

async function businessRequest(payload){
 const user=auth.currentUser;if(!user)throw new Error('Please log in again.');
 const token=await user.getIdToken();
 const response=await fetch('/.netlify/functions/business',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:JSON.stringify(payload)});
 const body=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(body.error||'Business Desk request failed.');
 return body;
}
const deskNames={sales:'Sales records',expenses:'Expenses',stock:'Stock management',notes:'Business notes',customers:'Customer records',calculations:'Saved calculations',reports:'Profit & loss'};
function deskForm(type,record={}){
 const date=record.date||new Date().toISOString().slice(0,10),v=k=>esc(record[k]??'');
 const fields={
 sales:`<label>Product / service<input name="item" required maxlength="120" value="${v('item')}"></label><label>Quantity<input name="quantity" type="number" min="0.01" step="any" required value="${v('quantity')}"></label><label>Unit price (UGX)<input name="unitPrice" type="number" min="0" step="any" required value="${v('unitPrice')}"></label><label>Customer name<input name="customer" maxlength="120" value="${v('customer')}"></label><label class="wide">Date<input name="date" type="date" value="${esc(date)}"></label><label class="wide">Notes<textarea name="notes" maxlength="500">${v('notes')}</textarea></label>`,
 expenses:`<label>Expense category<input name="category" required placeholder="Transport, rent, supplies…" value="${v('category')}"></label><label>Amount (UGX)<input name="amount" type="number" min="0" step="any" required value="${v('amount')}"></label><label class="wide">Description<input name="description" required maxlength="240" value="${v('description')}"></label><label class="wide">Date<input name="date" type="date" value="${esc(date)}"></label>`,
 stock:`<label>Item name<input name="item" required maxlength="120" value="${v('item')}"></label><label>SKU / reference<input name="sku" maxlength="60" value="${v('sku')}"></label><label>Quantity in stock<input name="quantity" type="number" min="0" step="any" required value="${v('quantity')}"></label><label>Unit cost (UGX)<input name="unitCost" type="number" min="0" step="any" required value="${v('unitCost')}"></label><label class="wide">Selling price (UGX)<input name="sellingPrice" type="number" min="0" step="any" required value="${v('sellingPrice')}"></label>`,
 notes:`<label class="wide">Note title<input name="title" required maxlength="120" value="${v('title')}"></label><label class="wide">Note<textarea name="body" rows="4" maxlength="3000">${v('body')}</textarea></label>`,
 customers:`<label>Customer name<input name="name" required maxlength="120" value="${v('name')}"></label><label>Phone number<input name="phone" maxlength="40" value="${v('phone')}"></label><label>Email<input name="email" type="email" maxlength="160" value="${v('email')}"></label><label>Location<input name="location" maxlength="140" value="${v('location')}"></label><label class="wide">Customer notes<textarea name="notes" maxlength="500">${v('notes')}</textarea></label>`,
 calculations:`<label>Calculation name<input name="label" maxlength="120" value="${v('label')}" placeholder="e.g. Wholesale total"></label><label>First number<input name="first" type="number" step="any" required value="${v('first')}"></label><label>Operation<select name="operator"><option value="+" ${record.operator==='+'||!record.operator?'selected':''}>Add (+)</option><option value="-" ${record.operator==='-'?'selected':''}>Subtract (−)</option><option value="*" ${record.operator==='*'?'selected':''}>Multiply (×)</option><option value="/" ${record.operator==='/'?'selected':''}>Divide (÷)</option></select></label><label>Second number<input name="second" type="number" step="any" required value="${v('second')}"></label>`
 };
 return '<form id="deskRecordForm" class="desk-form">'+fields[type]+'<button class="btn btn-primary full wide" type="submit">Save changes</button></form>';
}
function deskRecordCard(type,r){
 let title='',meta='',amount='';
 if(type==='sales'){title=r.item;meta=(r.quantity||0)+' × UGX '+Number(r.unitPrice||0).toLocaleString()+' · '+(r.customer||'No customer')+' · '+(r.date||'');amount='UGX '+Number(r.total||0).toLocaleString()}
 if(type==='expenses'){title=r.description;meta=(r.category||'Expense')+' · '+(r.date||'');amount='− UGX '+Number(r.amount||0).toLocaleString()}
 if(type==='stock'){title=r.item;meta='SKU: '+(r.sku||'—')+' · Cost: UGX '+Number(r.unitCost||0).toLocaleString()+' · Sale: UGX '+Number(r.sellingPrice||0).toLocaleString();amount='Qty '+Number(r.quantity||0).toLocaleString()}
 if(type==='notes'){title=r.title;meta=(r.body||'').slice(0,190)}
 if(type==='customers'){title=r.name;meta=[r.phone,r.email,r.location].filter(Boolean).join(' · ')}
 if(type==='calculations'){title=r.label||'Saved calculation';meta=r.first+' '+r.operator+' '+r.second;amount='= '+Number(r.result||0).toLocaleString()}
 return `<div class="desk-record"><div><b>${esc(title||'Record')}</b><small>${esc(meta)}</small></div><div class="desk-record-end">${amount?'<strong>'+esc(amount)+'</strong>':''}<button data-desk-edit="${esc(r.id)}" data-desk-type="${type}">Edit</button><button data-desk-delete="${esc(r.id)}" data-desk-type="${type}">Delete</button></div></div>`;
}
async function showDeskSection(type){
 activeDeskSection=type;
 const panel=$('#deskPanel');if(!panel)return;
 document.querySelectorAll('[data-desk-section]').forEach(b=>b.classList.toggle('active',b.dataset.deskSection===type));
 panel.innerHTML='<div class="admin-empty">Loading '+esc(deskNames[type])+'…</div>';
 try{
  if(type==='reports'){
   const [sales,expenses]=await Promise.all([businessRequest({action:'list',type:'sales'}),businessRequest({action:'list',type:'expenses'})]);
   const revenue=(sales.records||[]).reduce((n,r)=>n+Number(r.total||0),0),costs=(expenses.records||[]).reduce((n,r)=>n+Number(r.amount||0),0);
   panel.innerHTML='<div class="desk-summary"><div><small>TOTAL SALES</small><b>UGX '+revenue.toLocaleString()+'</b></div><div><small>TOTAL EXPENSES</small><b>UGX '+costs.toLocaleString()+'</b></div><div><small>NET RESULT</small><b>UGX '+(revenue-costs).toLocaleString()+'</b></div></div><p class="admin-note">This report uses the sales and expense records saved in your Business Desk. It is a simple record-based result, not a bank balance.</p><div class="desk-record"><div><b>Sales records</b><small>'+sales.records.length+' saved record(s)</small></div><strong>UGX '+revenue.toLocaleString()+'</strong></div><div class="desk-record"><div><b>Expense records</b><small>'+expenses.records.length+' saved record(s)</small></div><strong>UGX '+costs.toLocaleString()+'</strong></div>';
   return;
  }
  const d=await businessRequest({action:'list',type}),records=d.records||[];deskRecords=records;
  let summary='';
  if(type==='sales'){const total=records.reduce((n,r)=>n+Number(r.total||0),0);summary='<div class="desk-summary"><div><small>RECORDS</small><b>'+records.length+'</b></div><div><small>SALES VALUE</small><b>UGX '+total.toLocaleString()+'</b></div></div>'}
  if(type==='expenses'){const total=records.reduce((n,r)=>n+Number(r.amount||0),0);summary='<div class="desk-summary"><div><small>RECORDS</small><b>'+records.length+'</b></div><div><small>EXPENSE TOTAL</small><b>UGX '+total.toLocaleString()+'</b></div></div>'}
  if(type==='stock'){const count=records.reduce((n,r)=>n+Number(r.quantity||0),0);summary='<div class="desk-summary"><div><small>STOCK ITEMS</small><b>'+records.length+'</b></div><div><small>UNITS ON HAND</small><b>'+count.toLocaleString()+'</b></div></div>'}
  panel.innerHTML=summary+'<button class="btn btn-primary full" id="showDeskForm">＋ Add '+(type==='notes'?'note':type==='calculations'?'calculation':type==='stock'?'stock item':type==='customers'?'customer':'record')+'</button><div id="deskFormWrap" hidden>'+deskForm(type)+'</div><div class="desk-record-list">'+(records.length?records.map(r=>deskRecordCard(type,r)).join(''):'<div class="admin-empty">No '+deskNames[type].toLowerCase()+' saved yet. Add your first record above.</div>')+'</div>';
  $('#showDeskForm').onclick=()=>{$('#deskFormWrap').hidden=!$('#deskFormWrap').hidden};
  $('#deskRecordForm').onsubmit=async e=>{
    e.preventDefault();const f=new FormData(e.target),record=Object.fromEntries(f.entries());
    for(const key of ['quantity','unitPrice','amount','unitCost','sellingPrice','first','second'])if(record[key]!==undefined)record[key]=Number(record[key]);
    if(type==='calculations'){
      const a=record.first,b=record.second;
      if(record.operator==='/'&&b===0)return showToast('Cannot divide by zero.');
      record.result=record.operator==='+'?a+b:record.operator==='-'?a-b:record.operator==='*'?a*b:a/b;
    }
    try{await businessRequest({action:'create',type,record});showToast('Record saved.');await showDeskSection(type)}catch(err){showToast(err.message||'Could not save record.')}
  };
  panel.querySelectorAll('[data-desk-edit]').forEach(b=>b.onclick=()=>editDeskRecord(b.dataset.deskType,b.dataset.deskEdit));
  panel.querySelectorAll('[data-desk-delete]').forEach(b=>b.onclick=async()=>{if(!confirm('Delete this saved record?'))return;try{await businessRequest({action:'delete',type:b.dataset.deskType,id:b.dataset.deskDelete});await showDeskSection(type)}catch(err){showToast(err.message)}});
 }catch(err){panel.innerHTML='<div class="admin-empty">'+esc(err.message||'Could not load records.')+'</div>'}
}
async function editDeskRecord(type,id){
 const record=deskRecords.find(r=>r.id===id);if(!record)return showToast('Record not found.');
 const panel=$('#deskPanel');
 panel.innerHTML='<button class="btn btn-light" id="cancelDeskEdit">← Back to '+esc(deskNames[type])+'</button><h3 class="desk-section-title">Edit saved record</h3>'+deskForm(type,record);
 $('#cancelDeskEdit').onclick=()=>showDeskSection(type);
 $('#deskRecordForm').onsubmit=async e=>{
  e.preventDefault();const f=new FormData(e.target),recordData=Object.fromEntries(f.entries());
  for(const key of ['quantity','unitPrice','amount','unitCost','sellingPrice','first','second'])if(recordData[key]!==undefined)recordData[key]=Number(recordData[key]);
  if(type==='calculations'){const a=recordData.first,b=recordData.second;if(recordData.operator==='/'&&b===0)return showToast('Cannot divide by zero.');recordData.result=recordData.operator==='+'?a+b:recordData.operator==='-'?a-b:recordData.operator==='*'?a*b:a/b}
  try{await businessRequest({action:'update',type,id,record:recordData});showToast('Record updated.');await showDeskSection(type)}catch(err){showToast(err.message||'Could not update record.')}
 };
}
function openBusinessDesk(){
 openModal('<div class="modal-kicker">SELLER BUSINESS TOOLS</div><h2>Business Desk</h2><p class="modal-sub">Keep your sales, expenses, stock, customers and business notes organised.</p><div class="desk-tabs">'+['sales','expenses','stock','notes','customers','calculations','reports'].map(t=>'<button data-desk-section="'+t+'">'+deskNames[t]+'</button>').join('')+'</div><div id="deskPanel" class="desk-panel"></div>');
 document.querySelectorAll('[data-desk-section]').forEach(b=>b.onclick=()=>showDeskSection(b.dataset.deskSection));
 showDeskSection('sales');
}
async function openProductForm(){
  const sessionUser=auth.currentUser;if(!sessionUser){showToast('Please log in again.');return;}
  const sessionProfile=await getDoc(doc(db,'users',sessionUser.uid));if(!sessionProfile.exists()||sessionProfile.data().sellerStatus!=='approved'||sessionProfile.data().membershipStatus!=='active'){showToast('Your seller membership must be verified and approved before publishing products.');return;}if(sessionProfile.data().accountStatus==='suspended'){showToast('Your seller access is suspended. Contact KopeBuy support.');return;}
  openModal(`<div class="modal-kicker">SELLER STUDIO</div><h2>Add a product</h2><p class="modal-sub">Create a listing for customers to discover. Product photos are optional.</p><form id="productForm" novalidate><label>Product name<input name="name" required maxlength="120" placeholder="Enter product name"></label><label>Price (UGX)<input name="price" type="number" min="0" step="1" required placeholder="Enter price"></label><label>Category<select name="category" id="productCategory">${categories.map(c=>`<option>${esc(c)}</option>`).join('')}</select></label><label id="customCategoryWrap" hidden>Custom category name<input name="customCategory" id="customCategory" maxlength="60" placeholder="Type your category"></label><label>Description<textarea name="description" rows="3" required maxlength="1500" placeholder="Describe your product"></textarea></label><label>Product photo (optional)<input name="imageFile" type="file" accept="image/*"></label><p id="productFormMessage" class="form-note" role="status" aria-live="polite">Complete the details, then tap Publish product.</p><button class="btn btn-primary full" id="publishProductBtn" type="submit">Publish product on KopeBuy</button></form>`);
  const form=$('#productForm'), category=$('#productCategory'), customWrap=$('#customCategoryWrap'), customInput=$('#customCategory'), button=$('#publishProductBtn'), message=$('#productFormMessage');
  category.addEventListener('change',()=>{const isOther=category.value==='Other';customWrap.hidden=!isOther;customInput.required=isOther;if(!isOther)customInput.value='';});
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    if(button.disabled)return;
    const f=new FormData(form), name=String(f.get('name')||'').trim(), price=Number(f.get('price')), description=String(f.get('description')||'').trim();
    const categoryName=category.value==='Other'?String(f.get('customCategory')||'').trim():category.value;
    if(!name||!Number.isFinite(price)||price<0||!description||!categoryName){message.textContent='Please complete all required fields, including your custom category.';return;}
    const user=auth.currentUser;
    if(!user){message.textContent='Your session has expired. Please log in again.';return;}
    button.disabled=true;button.textContent='Publishing…';message.textContent='Saving your product. Please keep this page open.';
    try{
      const p=await getDoc(doc(db,'users',user.uid));
      if(!p.exists()||p.data().role!=='seller')throw new Error('Your account is not registered as a seller. Please sign in again or contact KopeBuy support.');
      let imageUrl='';
      const imageFile=f.get('imageFile');
      if(imageFile&&imageFile.size){
        if(imageFile.size>8*1024*1024)throw new Error('Choose an image smaller than 8 MB.');
        message.textContent='Uploading your photo…';
        const upload=new FormData();upload.append('file',imageFile);upload.append('upload_preset','ml_default');upload.append('folder','kopebuy/products');
        const up=await fetch('https://api.cloudinary.com/v1_1/brxkxr4g/image/upload',{method:'POST',body:upload});
        const ud=await up.json();if(!up.ok)throw new Error(ud.error?.message||'Photo upload failed. You can try again without a photo.');imageUrl=ud.secure_url||'';
      }
      message.textContent='Publishing your product…';
      await businessRequest({action:'publish_product',product:{name,price,category:categoryName,description,imageUrl}});
      showToast('Product published on KopeBuy.');
      openSellerDashboard(p.data());
    }catch(err){
      console.error('KopeBuy product publishing failed:',err);
      message.textContent='Could not publish: '+friendlyError(err);
      button.disabled=false;button.textContent='Try publishing again';
    }
  });
}
function whatsappHref(product){
 const number=normaliseUgandaNumber(product.whatsappNumber||product.sellerWhatsapp||product.sellerPhone||product.phone||'');
 if(!/^256[0-9]{9}$/.test(number))return '';
 const business=product.businessName||product.sellerName||'seller';
 const productName=product.name||'product';
 const message='Hello '+business+', I have seen a product which is '+productName+' on KopeBuy and I would like us to connect.';
 return 'https://wa.me/'+number+'?text='+encodeURIComponent(message);
}
function optimisedImageUrl(url,width=640){
 const value=String(url||'');
 return value.startsWith('https://res.cloudinary.com/brxkxr4g/image/upload/')?value.replace('/upload/','/upload/f_auto,q_auto,w_'+Math.max(200,Math.min(1200,width))+',c_limit/'):value;
}
function renderProductCards(items){
 const grid=$('#productGrid'),section=$('#latestProducts');if(!grid||!section)return;section.hidden=false;
 const moreId='loadMoreProducts';
 let more=$('#'+moreId);
 if(!items.length){grid.innerHTML='<div class="empty-state"><span class="empty-icon">⌕</span><h3>No published listings yet</h3><p>Published products from approved KopeBuy sellers will appear here. Clear a filter to see more listings.</p><button class="btn btn-light" type="button" id="emptyClearFilters">Clear filters</button></div>';$('#emptyClearFilters')?.addEventListener('click',()=>$('#clearFilters')?.click());if(more)more.hidden=true;setFeedStatus('0 PUBLIC LISTINGS');return;}
 setFeedStatus(items.length.toLocaleString()+' PUBLIC LISTING'+(items.length===1?'':'S'));
 const visible=items.slice(0,marketplacePageSize);
 grid.innerHTML=visible.map((p,index)=>{
  const id=esc(p.id||''),number=normaliseUgandaNumber(p.whatsappNumber||p.sellerWhatsapp||p.sellerPhone||p.phone||''),validPhone=/^256[0-9]{9}$/.test(number),wa=whatsappHref(p),boosted=productBoosted(p);
  const locality=p.village||p.town||p.localAreaName||p.settlement||p.subCounty||'',place=[locality,p.district,p.region].filter((v,i,a)=>v&&a.indexOf(v)===i).join(', ')||'Uganda';
  const image=p.imageUrl?'<img loading="lazy" decoding="async" src="'+esc(optimisedImageUrl(p.imageUrl,480))+'" alt="'+esc(p.name)+'">':'<span>✦</span>';
  const sellerMeta=(p.sellerLogoUrl||p.businessName||p.sellerName)?'<div class="product-seller-meta">'+(p.sellerLogoUrl?'<img loading="lazy" decoding="async" src="'+esc(optimisedImageUrl(p.sellerLogoUrl,96))+'" alt="">':'<span class="product-seller-placeholder">K</span>')+'<span>'+esc(p.businessName||p.sellerName||'KopeBuy seller')+'</span></div>':'';
  return '<article class="product-card'+(boosted?' product-card-boosted':'')+'"><button class="product-image product-open-image" type="button" data-product-details="'+id+'" aria-label="View '+esc(p.name)+'">'+image+(boosted?'<span class="boosted-badge">✦ BOOSTED · TOP PICK</span>':'')+'</button><div class="product-info"><small>'+esc(p.category||'Marketplace')+' · '+esc(place)+'</small>'+sellerMeta+'<button class="product-title-link" type="button" data-product-details="'+id+'">'+esc(p.name)+'</button><b>UGX '+Number(p.price||0).toLocaleString()+'</b><p>'+esc((p.description||'').slice(0,100))+'</p><button class="product-details-btn" type="button" data-product-details="'+id+'">View details & seller’s other listings →</button><div class="product-contact">'+(validPhone?'<a class="phone-link" href="tel:+'+number+'">Call seller</a><a class="whatsapp-link" target="_blank" rel="noopener noreferrer" href="'+esc(wa)+'">WhatsApp seller</a>':'<span>Seller contact not available</span>')+'</div></div></article>';
 }).join('');
 grid.onclick=e=>{const button=e.target.closest('[data-product-details]');if(button)openProductDetails(button.dataset.productDetails)};
 if(!more){more=document.createElement('button');more.id=moreId;more.className='btn btn-light load-more-products';more.type='button';grid.insertAdjacentElement('afterend',more);}
 more.hidden=items.length<=visible.length;
 more.textContent='Show more listings ('+Math.min(items.length-visible.length,24)+' more)';
 more.onclick=()=>{marketplacePageSize+=24;renderProductCards(filteredMarketplaceProducts)};
}
async function openProductDetails(productId){
 const product=marketplaceProducts.find(p=>p.id===productId);
 if(!product)return showToast('This listing is no longer available. Refresh the marketplace and try again.');
 openModal('<div class="product-detail-loading"><span class="live-dot"></span><h2>Loading seller storefront…</h2><p class="modal-sub">Getting business information and other published listings.</p></div>');
 try{
  const response=await fetch('/.netlify/functions/business',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'public_seller_storefront',sellerUid:product.sellerUid})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||'Could not load seller information.');
  const business=data.business||{};
  const current={...product,businessName:business.businessName||business.name||product.businessName, sellerName:business.businessName||business.name||product.sellerName,whatsappNumber:business.whatsappNumber||business.phone||product.whatsappNumber||product.sellerWhatsapp, sellerWhatsapp:business.whatsappNumber||business.phone||product.sellerWhatsapp};
  const contactNumber=normaliseUgandaNumber(current.whatsappNumber||current.sellerPhone||'');
  const validContact=/^256[0-9]{9}$/.test(contactNumber);
  const wa=whatsappHref(current);
  const local=business.village||business.town||business.localAreaName||business.settlement||business.subCounty||product.village||product.town||product.localAreaName||product.settlement||product.subCounty||'';
  const location=[local,business.district||product.district,business.region||product.region].filter(Boolean).join(', ')||'Uganda';
  const name=business.businessName||business.name||product.businessName||product.sellerName||'KopeBuy seller';
  const related=(data.products||[]).filter(p=>p.id!==product.id&&p.status==='published');
  const image=product.imageUrl?'<img class="detail-main-image" loading="lazy" decoding="async" src="'+esc(optimisedImageUrl(product.imageUrl,900))+'" alt="'+esc(product.name)+'">':'<div class="detail-image-placeholder">✦</div>';
  const relatedHtml=related.length?'<div class="store-products-grid">'+related.map(p=>'<button type="button" class="store-product-card" data-open-product="'+esc(p.id)+'">'+(p.imageUrl?'<img loading="lazy" decoding="async" src="'+esc(optimisedImageUrl(p.imageUrl,360))+'" alt="">':'<span class="store-product-placeholder">✦</span>')+'<span><b>'+esc(p.name)+'</b><small>'+esc(p.category||'Marketplace')+'</small><strong>UGX '+Number(p.price||0).toLocaleString()+'</strong></span></button>').join('')+'</div>':'<p class="store-no-products">This seller has no other published listings yet.</p>';
  const logo=business.logoUrl?'<img class="business-logo-large" loading="lazy" src="'+esc(optimisedImageUrl(business.logoUrl,320))+'" alt="'+esc(name)+' logo">':'';
  const cover=business.coverImageUrl?'<img class="business-cover-large" loading="lazy" src="'+esc(optimisedImageUrl(business.coverImageUrl,1100))+'" alt="'+esc(name)+' workplace photo">':'';
  const typeLabel=({individual:'Individual seller',business:'Business / Shop',restaurant:'Restaurant / Food service',school:'School / Education',hospital:'Hospital / Healthcare',church:'Church / Religious institution',ngo:'NGO / Organisation',factory:'Factory / Manufacturer',hotel:'Hotel / Accommodation',professional:'Professional services',transport:'Transport / Logistics'})[business.accountType]||'Local business';
  const contentItems=(data.content||[]).filter(x=>x.status==='published');
  const contentHtml=contentItems.length?'<section class="seller-other-products"><span class="modal-kicker">'+esc(typeLabel.toUpperCase())+'</span><h3>Services, programmes & updates</h3><div class="business-content-grid">'+contentItems.map(x=>'<article><small>'+esc(x.kind||'Information')+'</small><b>'+esc(x.title||'')+'</b><p>'+esc(x.description||'')+'</p></article>').join('')+'</div></section>':'';

  openModal('<div class="product-detail-view">'+cover+
   '<div class="detail-product-layout">'+image+'<div class="detail-product-copy"><span class="modal-kicker">'+esc(product.category||'KOPEBUY LISTING')+'</span><h2>'+esc(product.name)+'</h2><strong class="detail-price">UGX '+Number(product.price||0).toLocaleString()+'</strong><p>'+esc(product.description||'No description provided.')+'</p><small class="detail-location">⌖ '+esc(location)+'</small><div class="detail-contact">'+(validContact?'<a class="btn btn-primary" href="https://wa.me/'+contactNumber+'?text='+encodeURIComponent('Hello '+name+', I have seen a product which is '+product.name+' on KopeBuy and I would like us to connect.')+'" target="_blank" rel="noopener noreferrer">WhatsApp seller</a><a class="btn btn-light" href="tel:+'+contactNumber+'">Call seller</a>':'<span>Seller contact details are not available.</span>')+'</div></div></div>'+
   '<section class="seller-store-profile">'+logo+'<span class="modal-kicker">SELLER / BUSINESS INFORMATION</span><h3>'+esc(name)+'</h3><p>'+esc(business.description||'Seller on the KopeBuy marketplace.')+'</p><div class="store-location"><b>Business location</b><span>'+esc(location)+'</span></div><div class="store-location"><b>Business type</b><span>'+esc(typeLabel)+'</span></div><a class="btn btn-light" href="business.html?uid='+encodeURIComponent(product.sellerUid)+'">Open full business page →</a></section>'+contentHtml+
   '<section class="seller-other-products"><span class="modal-kicker">MORE FROM THIS SELLER</span><h3>Other products & services</h3>'+relatedHtml+'</section></div>');
  $('#startProductOrder').onclick=()=>openOrderForm(product,business);
  $('#modalContent').querySelectorAll('[data-open-product]').forEach(button=>button.addEventListener('click',()=>openProductDetails(button.dataset.openProduct)));
 }catch(error){
  openModal('<div class="modal-kicker">PRODUCT DETAILS</div><h2>'+esc(product.name)+'</h2><p class="modal-sub">'+esc(product.description||'')+'</p><p class="form-note">Seller business details could not be loaded: '+esc(error.message)+'</p><button class="btn btn-primary full" id="closeProductError">Close</button>');
  $('#closeProductError').onclick=closeModal;
 }
}
function openOrderForm(product,business={}){
 const name=business.businessName||business.name||product.businessName||product.sellerName||'seller';
 const guessFood=business.accountType==='restaurant'||/food|restaurant/i.test(String(product.category||''));
 openModal('<div class="modal-kicker">KOPEBUY ORDER REQUEST</div><h2>Place your order</h2><p class="modal-sub">You do not need an account. Add the details the seller needs to respond to your request.</p><div class="payment-card"><small>ORDER ITEM</small><strong>'+esc(product.name)+'</strong><span>'+esc(name)+' · UGX '+Number(product.price||0).toLocaleString()+' each</span><label>Quantity<input id="orderQuantity" type="number" min="1" max="100" step="1" value="1"></label><div id="orderCostPreview" class="form-note"></div></div><form id="customerOrderForm"><label>Your full name<input name="customerName" maxlength="120" required placeholder="Name of the person receiving the order"></label><label>Phone number (Uganda)<div class="phone-prefix"><span>+256</span><input name="customerPhone" type="tel" inputmode="numeric" maxlength="10" required placeholder="7XXXXXXXX"></div></label><label>Delivery / collection location<textarea name="deliveryLocation" rows="2" maxlength="300" required placeholder="District, sub-county, village, landmark or collection point"></textarea></label><label>Instructions (optional)<textarea name="notes" rows="2" maxlength="600" placeholder="Preferred delivery time or other instructions"></textarea></label><button class="btn btn-primary full" type="submit">Send order request</button></form><p class="form-note">Payment integration to MTN and Airtel wallets is not active yet. This sends an order request to the seller; it does not charge you.</p>');
 const quantity=$('#orderQuantity'),preview=$('#orderCostPreview');
 const updatePreview=()=>{const q=Math.max(1,Math.min(100,Math.floor(Number(quantity.value)||1))),subtotal=Number(product.price||0)*q,fee=guessFood&&subtotal<5000?200:0;preview.textContent='Subtotal: UGX '+subtotal.toLocaleString()+' · KopeBuy food service fee: UGX '+fee.toLocaleString()+' · Estimated total: UGX '+(subtotal+fee).toLocaleString();};
 quantity.addEventListener('input',updatePreview);updatePreview();
 $('#customerOrderForm').onsubmit=async e=>{e.preventDefault();const form=e.target,f=new FormData(form),phone=normaliseUgandaNumber(f.get('customerPhone')),button=form.querySelector('button[type=submit]');if(!/^256[0-9]{9}$/.test(phone)){showToast('Enter a valid Ugandan phone number.');return;}button.disabled=true;button.textContent='Sending…';try{
  const response=await fetch('/.netlify/functions/business',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'place_order',productId:product.id,quantity:Number(quantity.value),customerName:f.get('customerName'),customerPhone:phone,deliveryLocation:f.get('deliveryLocation'),notes:f.get('notes')})});
  const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||'The order request could not be sent.');
  openModal('<div class="modal-kicker">ORDER REQUEST SENT</div><h2>Your request is with the seller</h2><div class="payment-card"><small>ORDER REFERENCE</small><strong>'+esc(data.orderId)+'</strong><span>Subtotal: UGX '+Number(data.subtotal||0).toLocaleString()+'</span><span>KopeBuy food service fee: UGX '+Number(data.serviceFee||0).toLocaleString()+'</span><b>Total: UGX '+Number(data.total||0).toLocaleString()+'</b></div><p class="modal-sub">The seller must accept the order and contact you. This request has not taken payment.</p><button class="btn btn-primary full" id="orderDone">Done</button>');$('#orderDone').onclick=closeModal;
 }catch(err){showToast(err.message||'Order request failed.');button.disabled=false;button.textContent='Try again';}
 };
}
function refreshDistrictOptions(){
 const region=$('#regionFilter'),district=$('#districtFilter'),locality=$('#localityFilter');
 if(!region||!district||!locality)return;
 const selected=ugandaLocations.find(r=>r.region===region.value);
 district.innerHTML='<option value="">All districts</option>'+(selected?selected.districts.map(d=>'<option value="'+esc(d.name)+'">'+esc(d.name)+'</option>').join(''):'');
 district.disabled=!selected;
 locality.innerHTML='<option value="">All sub-counties / settlements</option>';
 locality.disabled=true;
}
function refreshLocalityOptions(){
 const region=$('#regionFilter'),district=$('#districtFilter'),locality=$('#localityFilter');
 if(!region||!district||!locality)return;
 const regionData=ugandaLocations.find(r=>r.region===region.value);
 const districtData=regionData?.districts.find(d=>d.name===district.value);
 if(!districtData){locality.innerHTML='<option value="">Choose district first</option>';locality.disabled=true;return}
 const options=[...districtData.subcounties,...refugeeSettlements.filter(s=>s.district===districtData.name).map(s=>s.name)];
 const unique=[...new Set(options)].sort((a,b)=>a.localeCompare(b));
 locality.innerHTML='<option value="">All sub-counties / settlements</option>'+unique.map(name=>'<option value="'+esc(name)+'">'+esc(name)+'</option>').join('');
 locality.disabled=false;
}
function bindMarketplaceLocationFilters(){
 const region=$('#regionFilter'),district=$('#districtFilter'),locality=$('#localityFilter'),village=$('#villageFilter');
 if(!region||!district||!locality||!village)return;
 region.onchange=()=>{refreshDistrictOptions();applyMarketplaceFilters()};
 district.onchange=()=>{refreshLocalityOptions();applyMarketplaceFilters()};
 locality.onchange=applyMarketplaceFilters;
 village.oninput=applyMarketplaceFilters;
}
function applyMarketplaceFilters(){
 const term=($('#searchInput').value||'').trim().toLowerCase(),category=$('#categoryFilter').value,region=$('#regionFilter').value,district=$('#districtFilter').value,locality=($('#localityFilter').value||'').toLowerCase(),village=($('#villageFilter').value||'').trim().toLowerCase();
 const knownCategories=categories.filter(c=>c!=='Other');
 const found=marketplaceProducts.filter(p=>{const hay=[p.name,p.description,p.category,p.sellerName,p.businessName,p.subCounty,p.settlement,p.localAreaName,p.village,p.town,p.district,p.region].join(' ').toLowerCase();const categoryMatch=!category||(category==='Other'?(p.category==='Other'||!knownCategories.includes(p.category)):p.category===category);const localOptions=[p.subCounty,p.settlement,p.localAreaName].filter(Boolean).map(v=>String(v).toLowerCase());const villageValue=[p.village,p.town].filter(Boolean).join(' ').toLowerCase();return (!term||hay.includes(term))&&categoryMatch&&(!region||p.region===region)&&(!district||p.district===district)&&(!locality||localOptions.includes(locality))&&(!village||villageValue.includes(village));});
 filteredMarketplaceProducts=sortMarketplaceProducts(found);marketplacePageSize=24;renderProductCards(filteredMarketplaceProducts);syncCategoryTiles();
}
async function loadPublicBusinesses(){
 const grid=$('#businessDirectoryGrid');if(!grid)return;
 try{
  const response=await fetch('/.netlify/functions/business',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'list_public_businesses'})});
  const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||'Directory unavailable.');
  const items=data.businesses||[];
  grid.innerHTML=items.length?items.slice(0,24).map(x=>{
   const type=({individual:'Individual seller',business:'Shop / business',restaurant:'Restaurant',school:'School',hospital:'Hospital',church:'Church',ngo:'Organisation / NGO',factory:'Factory',hotel:'Hotel',professional:'Professional service',transport:'Transport / logistics'})[x.accountType]||'Business';
   const location=[x.localAreaName,x.district,x.region].filter(Boolean).join(', ');
   return '<a class="business-directory-card" href="business.html?uid='+encodeURIComponent(x.uid)+'">'+(x.logoUrl?'<img loading="lazy" decoding="async" src="'+esc(optimisedImageUrl(x.logoUrl,220))+'" alt="'+esc(x.businessName)+' logo">':'<span class="business-directory-placeholder">K</span>')+'<span><b>'+esc(x.businessName)+'</b><small>'+esc(type)+' · '+esc(x.category||'Services')+'</small><small>'+esc(location||'Uganda')+'</small></span><strong>View page →</strong></a>';
  }).join(''):'<div class="empty-state">No verified business pages are available yet.</div>';
 }catch(error){console.warn('Public business directory unavailable',error);grid.innerHTML='<div class="empty-state">Business directory is temporarily unavailable.</div>'}
}
async function loadAdvertisements(){
 const section=$('#sponsoredSection'),grid=$('#advertisementGrid');if(!section||!grid)return;
 try{
  const response=await fetch('/.netlify/functions/business',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'list_advertisements'})});
  const data=await response.json();const ads=data.advertisements||[];
  if(!response.ok||!ads.length){section.hidden=true;return}
  grid.innerHTML=ads.map(ad=>{
   const wa=normaliseUgandaNumber(ad.whatsapp||'');
   const contact=wa&&/^256[0-9]{9}$/.test(wa)?'https://wa.me/'+wa+'?text='+encodeURIComponent('Hello '+(ad.sellerName||'')+', I saw your advert on KopeBuy and would like to know more.'):'';
   const href=ad.link||contact;
   return '<article class="sponsored-card"><span class="sponsored-label">✦ SPONSORED</span><h3>'+esc(ad.headline)+'</h3><p>'+esc(ad.description)+'</p><small>'+esc(ad.sellerName)+' · '+esc([ad.settlement||ad.subCounty||ad.localAreaName,ad.district,ad.region].filter(Boolean).join(', ')||'Uganda')+'</small>'+(href?'<a href="'+esc(href)+'" target="_blank" rel="noopener noreferrer">Contact business →</a>':'')+'</article>';
  }).join('');
  section.hidden=false;
 }catch(e){section.hidden=true;console.warn('Sponsored listings unavailable',e)}
}
let marketplaceFallbackTimer=null;
async function fetchPublicProducts(){const response=await fetch('/.netlify/functions/business',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'list_public_products'})});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||'Could not load public product listings.');return Array.isArray(data.products)?data.products:[];}
async function refreshPublicProductsFallback(){try{const products=await fetchPublicProducts();marketplaceProducts=sortMarketplaceProducts(products);applyMarketplaceFilters();setFeedStatus(marketplaceProducts.length.toLocaleString()+' PUBLIC LISTING'+(marketplaceProducts.length===1?'':'S')+' · SYNCED');}catch(error){console.warn('Public product fallback unavailable',error);setFeedStatus('LISTINGS TEMPORARILY UNAVAILABLE · RETRYING');}}
function loadProducts(){
 if(unsubscribeMarketplaceProducts){unsubscribeMarketplaceProducts();unsubscribeMarketplaceProducts=null;}
 if(marketplaceFallbackTimer){clearInterval(marketplaceFallbackTimer);marketplaceFallbackTimer=null;}
 setFeedStatus('LOADING VERIFIED PUBLIC LISTINGS…');
 const grid=$('#productGrid');if(grid)grid.innerHTML='<div class="feed-loading"><span class="live-dot"></span><b>Loading verified products…</b><small>Everyone can browse published listings without an account.</small></div>';
 refreshPublicProductsFallback();
 marketplaceFallbackTimer=setInterval(()=>{if(document.visibilityState==='visible')refreshPublicProductsFallback()},60000);
}
function renderCategories(){const select=$('#categoryFilter');select.innerHTML='<option value="">All categories</option>'+categories.map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join('');const box=$('#categoryTiles');if(box)box.innerHTML=categories.map((name,index)=>`<button class="category-tile category-tone-${index%6}" type="button" data-category="${esc(name)}" aria-pressed="false"><span class="category-tile-icon">${icons[index]||'✦'}</span><span>${esc(name)}</span><b>↗</b></button>`).join('');box?.querySelectorAll('[data-category]').forEach(button=>button.addEventListener('click',()=>{$('#categoryFilter').value=button.dataset.category;applyMarketplaceFilters();$('#latestProducts')?.scrollIntoView({behavior:'smooth',block:'start'});}));syncCategoryTiles();}
function syncCategoryTiles(){const selected=$('#categoryFilter')?.value||'';$('#categoryTiles')?.querySelectorAll('[data-category]').forEach(button=>{const active=button.dataset.category===selected;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));});}
async function isOwner(user){
 if(!user)return false;
 try{
  const token=await user.getIdToken();
  const response=await fetch('/.netlify/functions/admin',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:JSON.stringify({action:'whoami'})});
  return response.ok&&(await response.json()).isOwner===true;
 }catch{return false}
}
async function updateAuthUI(user){
 $('#headerLogin').classList.toggle('hidden',!!user);
 $('#headerJoin').classList.toggle('hidden',!!user);
 $('#accountToggle').classList.toggle('hidden',!user);
 $('#accountIdentity').textContent=user?'Signed in as '+(user.displayName||user.email):'';
 let profile={},owner=false;
 if(user){
  try{const snap=await getDoc(doc(db,'users',user.uid));if(snap.exists())profile=snap.data()}catch(err){console.warn('Could not load account profile',err)}
  owner=await isOwner(user);
 }
 const seller=!!user&&(profile.role==='seller'||!!profile.sellerApplicationId),verifiedSeller=seller&&profile.role==='seller'&&profile.sellerStatus==='approved'&&profile.membershipStatus==='active';
 const membershipReview=seller&&(profile.membershipStatus==='pending_verification'||profile.sellerStatus==='payment_submitted');
 const suspended=seller&&profile.accountStatus==='suspended';
 const sellerAction=()=>openSellerDashboard(profile);
 const ownerAction=()=>location.href='admin.html';
 const hero=$('#heroSellerBtn'),banner=$('#sellerApplyBtn'),nav=$('#sellerNavLink');document.body.classList.toggle('user-signed-in',!!user);document.querySelector('.hero-actions')?.classList.toggle('hidden',!!user);banner?.classList.toggle('hidden',!!user&&!seller&&!owner);nav?.classList.toggle('hidden',!!user&&!seller&&!owner);$('#sellerPromoActions')?.classList.toggle('hidden',!verifiedSeller||owner||suspended);
 const label=owner?'Open Owner Console →':seller?(verifiedSeller?'Open Seller Studio →':'Complete seller membership →'):'Start selling';
 const action=owner?ownerAction:seller?sellerAction:openSellerRegistration;
 [hero,banner].filter(Boolean).forEach(el=>{el.textContent=owner?'Owner Console →':seller?(verifiedSeller?'Open Seller Studio →':membershipReview?'Membership under review':'Seller account →'):'Become a seller →';el.href=owner?'admin.html':seller?'#':(el===hero?'#sell':'#');el.onclick=e=>{if(owner||seller){e.preventDefault();(owner?ownerAction:sellerAction)() }else if(el===banner){e.preventDefault();action()}}});
 if(hero&&!owner&&!seller){hero.textContent='Start selling';hero.href='#sell';hero.onclick=null}
 if(nav){nav.textContent=owner?'Owner Console':seller?(verifiedSeller?'Seller Studio':membershipReview?'Membership under review':'Seller account'):'Sell on KopeBuy';nav.href=owner?'admin.html':seller?'#':'#sell';nav.onclick=owner?(e=>{e.preventDefault();ownerAction()}):seller?(e=>{e.preventDefault();sellerAction()}):null}
 $('#menuOwnerLink').hidden=!owner;$('#menuSellerLink').hidden=!seller;
 $('#menuSellerLink').textContent=suspended?'Seller account (suspended)':verifiedSeller?'Seller Studio':membershipReview?'Membership under review':'Complete membership';
}

$('#headerLogin').onclick=openLogin;
$('#headerJoin').onclick=()=>{openModal(authForm('register'));bindAuth('register')};
$('#accountToggle').onclick=()=>$('#accountMenu').classList.toggle('hidden');
$('#menuLogout').onclick=async()=>{await signOut(auth);$('#accountMenu').classList.add('hidden');showToast('You have logged out.')};
$('#accountMenu').querySelector('[data-view="dashboard"]').onclick=openAccount;
$('#menuSellerLink').onclick=async()=>{if(!auth.currentUser)return openLogin();const p=await getDoc(doc(db,'users',auth.currentUser.uid));if(p.exists())openSellerDashboard(p.data())};
$('#menuOwnerLink').onclick=()=>{location.href='admin.html'};
$('#homeBoostBtn')?.addEventListener('click',()=>openPromotionPayment('boost'));
$('#homeAdvertBtn')?.addEventListener('click',()=>openPromotionPayment('advertisement'));
$('#sellerApplyBtn').onclick=e=>{if(!auth.currentUser||!$('#sellerApplyBtn').textContent.includes('Seller Studio')){e.preventDefault();openSellerRegistration()}};
$('#modalClose').onclick=closeModal;
$('#modalBackdrop').onclick=e=>{if(e.target.id==='modalBackdrop')closeModal()};
$('#clearFilters').onclick=()=>{$('#searchInput').value='';$('#categoryFilter').value='';$('#regionFilter').value='';$('#districtFilter').value='';$('#localityFilter').value='';$('#villageFilter').value='';refreshDistrictOptions();applyMarketplaceFilters()};
$('#searchInput').addEventListener('input',applyMarketplaceFilters);
$('#categoryFilter').addEventListener('change',applyMarketplaceFilters);
$('#year').textContent=new Date().getFullYear();
const searchBox=$('#searchInput');
searchBox?.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();applyMarketplaceFilters();$('#latestProducts')?.scrollIntoView({behavior:'smooth',block:'start'});}});
['categoryFilter','regionFilter','districtFilter','localityFilter'].forEach(id=>$('#'+id)?.addEventListener('change',()=>{applyMarketplaceFilters();$('#latestProducts')?.scrollIntoView({behavior:'smooth',block:'start'});}));
$('#villageFilter')?.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();applyMarketplaceFilters();$('#latestProducts')?.scrollIntoView({behavior:'smooth',block:'start'});}});

$('#showAllCategories')?.addEventListener('click',()=>{$('#categoryFilter').value='';applyMarketplaceFilters();$('#latestProducts')?.scrollIntoView({behavior:'smooth',block:'start'})});
renderCategories();
refreshDistrictOptions();
bindMarketplaceLocationFilters();
onAuthStateChanged(auth,user=>updateAuthUI(user));
loadProducts();
loadAdvertisements();
loadPublicBusinesses();
