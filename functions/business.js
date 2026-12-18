const admin = require('firebase-admin');
if (!admin.apps.length) {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is missing');
  admin.initializeApp({ credential: admin.credential.cert(JSON.parse(raw)) });
}
const db = admin.firestore();
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Vary': 'Origin',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json'
};
const reply = (statusCode, body) => ({ statusCode, headers, body: JSON.stringify(body) });
const allowed = new Set(['sales','expenses','stock','notes','customers','calculations']);
const text = (v, n=250) => String(v ?? '').trim().slice(0,n);
const stamp = value => value && typeof value.toDate === 'function' ? value.toDate().toISOString() : value || null;
const mapDoc = d => { const x=d.data()||{}; return {id:d.id,...x,createdAt:stamp(x.createdAt),updatedAt:stamp(x.updatedAt)}; };
const number = (v, label) => {
  const n=Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 1000000000000) throw new Error('Enter a valid ' + label + '.');
  return n;
};
function clean(type, input) {
  const x=input||{};
  if (type==='sales') {
    const quantity=number(x.quantity,'quantity');
    const unitPrice=number(x.unitPrice,'unit price');
    return { item:text(x.item,120), quantity, unitPrice, total:quantity*unitPrice, customer:text(x.customer,120), date:text(x.date,20), notes:text(x.notes,500) };
  }
  if (type==='expenses') return { category:text(x.category,100), description:text(x.description,240), amount:number(x.amount,'amount'), date:text(x.date,20) };
  if (type==='stock') return { item:text(x.item,120), sku:text(x.sku,60), quantity:number(x.quantity,'quantity'), unitCost:number(x.unitCost,'unit cost'), sellingPrice:number(x.sellingPrice,'selling price') };
  if (type==='notes') return { title:text(x.title,120), body:text(x.body,3000) };
  if (type==='customers') return { name:text(x.name,120), phone:text(x.phone,40), email:text(x.email,160), location:text(x.location,140), notes:text(x.notes,500) };
  if (type==='calculations') return { label:text(x.label,120), first:signedNumber(x.first,'first number'), operator:['+','-','*','/'].includes(x.operator)?x.operator:'+', second:signedNumber(x.second,'second number'), result:signedNumber(x.result,'calculation result') };
  throw new Error('Unknown Business Desk section.');
}

exports.handler = async event => {
  if (event.httpMethod==='OPTIONS') return reply(200,{});
  if (event.httpMethod!=='POST') return reply(405,{error:'POST required'});
  try {
    const data = JSON.parse(event.body || '{}');
    if (data.action === 'list_advertisements') {
      const snap = await db.collection('advertisements').limit(100).get();
      const now = Date.now();
      const ads = snap.docs.map(d => ({ id:d.id, ...d.data() })).filter(a => a.status==='approved' && a.expiresAt && typeof a.expiresAt.toMillis==='function' && a.expiresAt.toMillis()>now).map(a => ({
        id:a.id, sellerName:text(a.sellerName,120), headline:text(a.headline,120), description:text(a.description,300),
        link:text(a.link,500), whatsapp:text(a.whatsapp,40), district:text(a.district,80), region:text(a.region,40), subCounty:text(a.subCounty,100), settlement:text(a.settlement,100), localAreaName:text(a.localAreaName,120)
      }));
      return reply(200,{advertisements:ads});
    }
    if (data.action === 'list_public_products') {
      const snap = await db.collection('products').orderBy('createdAt', 'desc').limit(250).get();
      const publishedDocs=snap.docs.filter(d=>d.data().status==='published');
      const sellerUids=[...new Set(publishedDocs.map(d=>text(d.data().sellerUid,128)).filter(Boolean))];
      const sellerSnaps=sellerUids.length?await db.getAll(...sellerUids.map(uid=>db.collection('users').doc(uid))):[];
      const nonCommerceTypes=new Set(['school','hospital','church','ngo','professional','transport']);
      const sellerMap=new Map(sellerSnaps.filter(x=>x.exists).map(x=>[x.id,x.data()]));
      const approvedUids=new Set(sellerSnaps.filter(x=>x.exists&&x.data().role==='seller'&&x.data().sellerStatus==='approved'&&x.data().membershipStatus==='active'&&x.data().accountStatus!=='suspended'&&!nonCommerceTypes.has(String(x.data().accountType||''))).map(x=>x.id));
      const now = Date.now();
      const products = publishedDocs.filter(d=>approvedUids.has(text(d.data().sellerUid,128))).slice(0,120).map(d => {
        const p = d.data() || {},sellerProfile=sellerMap.get(text(p.sellerUid,128))||{};
        return {
          id: d.id, sellerUid: text(p.sellerUid, 128), name: text(p.name, 120),
          price: Number(p.price || 0), category: text(p.category, 80),
          description: text(p.description, 1500), imageUrl: text(p.imageUrl, 1200),
          sellerName: text(p.sellerName || p.businessName, 120),
          businessName: text(p.businessName || sellerProfile.businessName || p.sellerName, 120),
          sellerLogoUrl:text(sellerProfile.logoUrl,1200),sellerCoverImageUrl:text(sellerProfile.coverImageUrl,1200),sellerAccountType:text(sellerProfile.accountType,40),
          sellerPhone: text(p.sellerPhone || p.phone, 40),
          sellerWhatsapp: text(p.sellerWhatsapp, 40),
          whatsappNumber: text(p.whatsappNumber || p.sellerWhatsapp || p.sellerPhone || p.phone, 40),
          region: text(p.region, 40), district: text(p.district, 80),
          subCounty: text(p.subCounty, 100), settlement: text(p.settlement, 100),
          localAreaName: text(p.localAreaName, 120), areaType: text(p.areaType, 30),
          village: text(p.village || p.town, 100), town: text(p.town, 100),
          status: 'published', isBoosted: Boolean(p.isBoosted),
          boostedUntil: stamp(p.boostedUntil), createdAt: stamp(p.createdAt), updatedAt: stamp(p.updatedAt)
        };
      }).sort((a,b)=>{
        const aBoost=Date.parse(a.boostedUntil||'')||0,bBoost=Date.parse(b.boostedUntil||'')||0;
        const boostDiff=Number(bBoost>now)-Number(aBoost>now);
        if(boostDiff)return boostDiff;
        return (Date.parse(b.createdAt||'')||0)-(Date.parse(a.createdAt||'')||0);
      });
      return reply(200,{products,count:products.length,updatedAt:new Date().toISOString()});
    }
    if(data.action==='list_public_businesses'){
      const snap=await db.collection('users').where('role','==','seller').limit(300).get();
      const businesses=snap.docs.map(d=>({uid:d.id,...d.data()})).filter(x=>x.sellerStatus==='approved'&&x.membershipStatus==='active'&&x.accountStatus!=='suspended').map(x=>({
        uid:x.uid,businessName:text(x.businessName||x.name,120),accountType:text(x.accountType||'business',40),
        category:text(x.category,80),description:text(x.description,500),logoUrl:text(x.logoUrl,1200),
        coverImageUrl:text(x.coverImageUrl,1200),whatsappNumber:text(x.whatsappNumber||x.phone,40),
        district:text(x.district,80),region:text(x.region,40),localAreaName:text(x.localAreaName||x.settlement||x.subCounty||x.town,100)
      }));
      return reply(200,{businesses});
    }

    if(data.action==='place_enquiry'){
      const ownerUid=text(data.ownerUid,128),customerName=text(data.customerName,120),customerPhone=text(data.customerPhone,40).replace(/[^0-9]/g,''),customerEmail=text(data.customerEmail,180),subject=text(data.subject,120),message=text(data.message,1200),location=text(data.location,250);
      if(!/^[A-Za-z0-9_-]{1,128}$/.test(ownerUid)||!customerName||!/^256[0-9]{9}$/.test(customerPhone)||!message)return reply(400,{error:'Enter your name, valid Ugandan phone number and enquiry message.'});
      const ownerSnap=await db.collection('users').doc(ownerUid).get();
      if(!ownerSnap.exists||ownerSnap.data().role!=='seller'||ownerSnap.data().sellerStatus!=='approved'||ownerSnap.data().membershipStatus!=='active'||ownerSnap.data().accountStatus==='suspended')return reply(404,{error:'This organisation is not currently accepting enquiries.'});
      const ref=await db.collection('businessEnquiries').add({
        ownerUid,organisationName:text(ownerSnap.data().businessName||ownerSnap.data().name,120),accountType:text(ownerSnap.data().accountType,40),
        customerName,customerPhone,customerEmail,location,subject,message,status:'new',
        createdAt:admin.firestore.FieldValue.serverTimestamp(),updatedAt:admin.firestore.FieldValue.serverTimestamp()
      });
      return reply(200,{success:true,enquiryId:ref.id,status:'new'});
    }

    if(data.action==='place_order'){
      const productId=text(data.productId,150),customerName=text(data.customerName,120),customerPhone=text(data.customerPhone,40).replace(/[^0-9]/g,''),deliveryLocation=text(data.deliveryLocation,300),notes=text(data.notes,600);
      const quantity=Number(data.quantity);
      if(!/^[A-Za-z0-9_-]{1,150}$/.test(productId))return reply(400,{error:'Choose a valid product.'});
      if(!customerName||!/^256[0-9]{9}$/.test(customerPhone)||!deliveryLocation||!Number.isInteger(quantity)||quantity<1||quantity>100) return reply(400,{error:'Enter your name, a valid Uganda phone number, delivery / collection location and quantity (1–100).'});
      const productRef=db.collection('products').doc(productId),productSnap=await productRef.get();
      if(!productSnap.exists||productSnap.data().status!=='published')return reply(404,{error:'This product is no longer available.'});
      const product=productSnap.data(),sellerUid=text(product.sellerUid,128);
      const sellerSnap=await db.collection('users').doc(sellerUid).get();
      if(!sellerSnap.exists||sellerSnap.data().role!=='seller'||sellerSnap.data().sellerStatus!=='approved'||sellerSnap.data().membershipStatus!=='active'||sellerSnap.data().accountStatus==='suspended')return reply(409,{error:'This seller is not currently accepting orders.'});
      const unitPrice=Number(product.price||0);
      if(!Number.isFinite(unitPrice)||unitPrice<0)return reply(400,{error:'This product has an invalid price.'});
      const subtotal=unitPrice*quantity,food=String(sellerSnap.data().accountType||'')==='restaurant'||/food|restaurant/i.test(String(product.category||''));
      const serviceFee=food&&subtotal<5000?200:0;
      const ref=db.collection('orders').doc();
      await ref.set({
        sellerUid, sellerName:text(sellerSnap.data().businessName||sellerSnap.data().name,120),
        productId,productName:text(product.name,120),productImage:text(product.imageUrl,1200),
        quantity,unitPrice,subtotal,serviceFee,total:subtotal+serviceFee,isFoodOrder:food,
        customerName,customerPhone,deliveryLocation,notes,
        status:'pending',paymentStatus:'not_integrated',
        paymentNote:'Online MTN / Airtel checkout is not connected yet. Arrange payment with the seller after they respond.',
        createdAt:admin.firestore.FieldValue.serverTimestamp(),updatedAt:admin.firestore.FieldValue.serverTimestamp()
      });
      return reply(200,{success:true,orderId:ref.id,subtotal,serviceFee,total:subtotal+serviceFee,status:'pending',paymentStatus:'not_integrated'});
    }

    if (data.action === 'public_seller_storefront') {
      const sellerUid = text(data.sellerUid, 128);
      if (!/^[A-Za-z0-9_-]{1,128}$/.test(sellerUid)) return reply(400, { error: 'Invalid seller reference.' });
      const sellerSnap = await db.collection('users').doc(sellerUid).get();
      if (!sellerSnap.exists || sellerSnap.data().role !== 'seller') return reply(404, { error: 'Seller profile not found.' });
      const s = sellerSnap.data();
      if(s.sellerStatus!=='approved'||s.membershipStatus!=='active'||s.accountStatus==='suspended')return reply(404,{error:'This business profile is not currently public.'});
      const [productSnap,contentSnap] = await Promise.all([db.collection('products').where('sellerUid', '==', sellerUid).limit(100).get(),db.collection('businessContent').where('ownerUid','==',sellerUid).limit(80).get()]);
      const nonCommerceTypes=new Set(['school','hospital','church','ngo','professional','transport']);
      const products = (nonCommerceTypes.has(String(s.accountType||''))?[]:productSnap.docs).map(d => {
        const p = d.data() || {};
        if (p.status !== 'published') return null;
        return {
          id: d.id, sellerUid, name: text(p.name, 120), price: Number(p.price || 0),
          category: text(p.category, 80), description: text(p.description, 1500),
          imageUrl: text(p.imageUrl, 1200), region: text(p.region, 40), district: text(p.district, 80),
          subCounty: text(p.subCounty, 100), settlement: text(p.settlement, 100),
          localAreaName: text(p.localAreaName, 120), village: text(p.village || p.town, 100),
          businessName: text(p.businessName || s.businessName || s.name, 120),
          whatsappNumber: text(p.whatsappNumber || p.sellerWhatsapp || s.whatsappNumber || s.phone, 40),
          status: 'published'
        };
      }).filter(Boolean);
      return reply(200, {
        business: {
          businessName: text(s.businessName || s.name, 120), name: text(s.name, 120),
          description: text(s.description, 1200), sellerType: text(s.sellerType, 60), accountType: text(s.accountType || s.sellerType, 60),
          logoUrl: text(s.logoUrl, 1200), coverImageUrl: text(s.coverImageUrl, 1200),
          category: text(s.category, 80), whatsappNumber: text(s.whatsappNumber || s.phone, 40),
          phone: text(s.phone || s.whatsappNumber, 40), region: text(s.region, 40),
          district: text(s.district, 80), subCounty: text(s.subCounty, 100),
          settlement: text(s.settlement, 100), localAreaName: text(s.localAreaName, 120),
          village: text(s.village || s.town, 100), town: text(s.town, 100)
        },
        products,
        content:contentSnap.docs.filter(d=>d.data().status==='published').map(d=>({id:d.id,...d.data(),createdAt:stamp(d.data().createdAt)}))
      });
    }
    const authHeader=event.headers.authorization||event.headers.Authorization||'';
    const token=authHeader.replace(/^Bearer\s+/i,'');
    if (!token)
 return reply(401,{error:'Sign in first.'});
    const decoded=await admin.auth().verifyIdToken(token);
    const profileSnap=await db.collection('users').doc(decoded.uid).get();
    const sellerProfile=profileSnap.exists?profileSnap.data()||{}:{};
    const pendingSellerApplication=sellerProfile.role==='buyer'&&Boolean(sellerProfile.sellerApplicationId);
    if (!profileSnap.exists || (sellerProfile.role!=='seller'&&!pendingSellerApplication)) return reply(403,{error:'Seller account access required.'});
    if (sellerProfile.accountStatus==='suspended') return reply(403,{error:'This seller account is currently suspended. Contact KopeBuy support.'});
    if (sellerProfile.sellerStatus==='rejected') return reply(403,{error:'Your seller application was rejected. Contact KopeBuy support before publishing or managing listings.'});
    const membershipApproved=sellerProfile.role==='seller'&&sellerProfile.sellerStatus==='approved'&&sellerProfile.membershipStatus==='active';
    if(!membershipApproved&&!['update_business_profile','submit_membership_payment'].includes(data.action))return reply(403,{error:'Your UGX 54,000 six-month seller membership must be verified and approved before you can publish products or use seller tools.'});
    if(data.action==='submit_membership_payment'){
      if(membershipApproved)return reply(409,{error:'Your seller membership is already active.'});
      const transactionId=text(data.transactionId,80).toUpperCase();
      if(!transactionId)return reply(400,{error:'Enter your MTN transaction ID.'});
      const applicationId=text(profileSnap.data().sellerApplicationId,160);
      if(!/^[A-Za-z0-9_-]{1,160}$/.test(applicationId))return reply(409,{error:'Your seller application record could not be found. Contact KopeBuy support.'});
      const duplicate=await db.collection('sellerApplications').where('transactionId','==',transactionId).limit(1).get();
      if(!duplicate.empty&&duplicate.docs[0].id!==applicationId)return reply(409,{error:'That transaction ID has already been submitted.'});
      const appRef=db.collection('sellerApplications').doc(applicationId),appSnap=await appRef.get();
      if(!appSnap.exists||appSnap.data().uid!==decoded.uid)return reply(404,{error:'Seller application record not found.'});
      const application=appSnap.data(),accountType=String(application.accountType||sellerProfile.accountType||'business');
      if(accountType!=='individual'&&!application.logoUrl&&!application.coverImageUrl&&!sellerProfile.logoUrl&&!sellerProfile.coverImageUrl)return reply(400,{error:'Upload a business logo or workplace photo before submitting membership payment.'});
      for(const url of [application.logoUrl||sellerProfile.logoUrl,application.coverImageUrl||sellerProfile.coverImageUrl].filter(Boolean))if(!String(url).startsWith('https://res.cloudinary.com/brxkxr4g/image/upload/'))return reply(400,{error:'Business branding images must be uploaded to KopeBuy’s image service.'});
      if(!['individual','business','restaurant','school','hospital','church','ngo','factory','hotel','professional','transport'].includes(accountType))return reply(400,{error:'Choose a valid seller account type.'});
      await appRef.set({transactionId,status:'payment_submitted',paymentSubmittedAt:admin.firestore.FieldValue.serverTimestamp(),updatedAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true});
      await db.collection('users').doc(decoded.uid).set({sellerStatus:'payment_submitted',membershipStatus:'pending_verification',status:'pending_verification',membershipPaymentSubmittedAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true});
      return reply(200,{success:true,status:'payment_submitted'});
    }
    if(data.action==='list_business_enquiries'){
      const snap=await db.collection('businessEnquiries').where('ownerUid','==',decoded.uid).limit(150).get();
      const enquiries=snap.docs.map(d=>{const x=d.data();return {id:d.id,...x,createdAt:stamp(x.createdAt),updatedAt:stamp(x.updatedAt)}}).sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||'')));
      return reply(200,{enquiries});
    }
    if(data.action==='update_enquiry_status'){
      const id=text(data.enquiryId,150),status=String(data.status||'');
      if(!/^[A-Za-z0-9_-]{1,150}$/.test(id)||!['contacted','in_progress','resolved','closed'].includes(status))return reply(400,{error:'Choose a valid enquiry and status.'});
      const ref=db.collection('businessEnquiries').doc(id),snap=await ref.get();
      if(!snap.exists||snap.data().ownerUid!==decoded.uid)return reply(404,{error:'Enquiry not found for this organisation.'});
      await ref.update({status,updatedAt:admin.firestore.FieldValue.serverTimestamp()});
      return reply(200,{success:true});
    }
    if(data.action==='list_seller_orders'){
      const snap=await db.collection('orders').where('sellerUid','==',decoded.uid).limit(100).get();
      const orders=snap.docs.map(d=>{const x=d.data();return {id:d.id,...x,createdAt:stamp(x.createdAt),updatedAt:stamp(x.updatedAt)}}).sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||'')));
      return reply(200,{orders});
    }
    if(data.action==='update_order_status'){
      const id=text(data.orderId,150),status=String(data.status||'');
      if(!/^[A-Za-z0-9_-]{1,150}$/.test(id)||!['accepted','rejected','preparing','ready','completed','cancelled'].includes(status))return reply(400,{error:'Choose a valid order and status.'});
      const ref=db.collection('orders').doc(id),snap=await ref.get();
      if(!snap.exists||snap.data().sellerUid!==decoded.uid)return reply(404,{error:'Order not found for this seller.'});
      const current=snap.data().status;
      const transitions={pending:['accepted','rejected','cancelled'],accepted:['preparing','cancelled'],preparing:['ready','cancelled'],ready:['completed','cancelled']};
      if(!(transitions[current]||[]).includes(status))return reply(409,{error:'That order status change is not allowed from the current stage.'});
      await ref.update({status,updatedAt:admin.firestore.FieldValue.serverTimestamp(),lastStatusBy:decoded.uid});
      return reply(200,{success:true});
    }
    if(data.action==='list_business_content'){
      const snap=await db.collection('businessContent').where('ownerUid','==',decoded.uid).limit(100).get();
      return reply(200,{items:snap.docs.map(d=>({id:d.id,...d.data(),createdAt:stamp(d.data().createdAt)})).sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||'')))});
    }
    if(data.action==='save_business_content'){
      const item=data.item||{},title=text(item.title,120),description=text(item.description,1200),kind=text(item.kind,40);
      if(!title||!description||!['programme','department','service','event','ministry','announcement','project','wholesale'].includes(kind))return reply(400,{error:'Enter a title, description and valid content type.'});
      const record={ownerUid:decoded.uid,accountType:text(profileSnap.data().accountType||'business',40),title,description,kind,status:'published',updatedAt:admin.firestore.FieldValue.serverTimestamp()};
      const id=text(data.id,150);
      if(id){if(!/^[A-Za-z0-9_-]{1,150}$/.test(id))return reply(400,{error:'Invalid content record.'});const ref=db.collection('businessContent').doc(id),snap=await ref.get();if(!snap.exists||snap.data().ownerUid!==decoded.uid)return reply(404,{error:'Content record not found.'});await ref.update(record);return reply(200,{success:true,id});}
      record.createdAt=admin.firestore.FieldValue.serverTimestamp();const ref=await db.collection('businessContent').add(record);return reply(200,{success:true,id:ref.id});
    }
    if(data.action==='delete_business_content'){
      const id=text(data.id,150);if(!/^[A-Za-z0-9_-]{1,150}$/.test(id))return reply(400,{error:'Invalid content record.'});
      const ref=db.collection('businessContent').doc(id),snap=await ref.get();if(!snap.exists||snap.data().ownerUid!==decoded.uid)return reply(404,{error:'Content record not found.'});
      await ref.delete();return reply(200,{success:true});
    }

    if (data.action === 'activate_approved_boost') {
      const productId=text(data.productId,150);
      if(!/^[A-Za-z0-9_-]{1,150}$/.test(productId))return reply(400,{error:'Choose a valid product to boost.'});
      const productRef=db.collection('products').doc(productId),product=await productRef.get();
      if(!product.exists||product.data().sellerUid!==decoded.uid)return reply(404,{error:'That product was not found in your listings.'});
      if(product.data().status!=='published')return reply(400,{error:'Publish this product before boosting it.'});
      const currentExpiry=product.data().boostedUntil;
      if(currentExpiry&&typeof currentExpiry.toMillis==='function'&&currentExpiry.toMillis()>Date.now())return reply(409,{error:'This product is already boosted.'});
      const payments=await db.collection('sellerPayments').where('uid','==',decoded.uid).limit(100).get();
      const now=Date.now();
      const entitlement=payments.docs.find(d=>{const p=d.data()||{};return p.type==='boost'&&p.status==='approved'&&!p.productId&&!p.boostActivatedAt&&p.expiresAt&&typeof p.expiresAt.toMillis==='function'&&p.expiresAt.toMillis()>now;});
      if(!entitlement)return reply(403,{error:'No approved unused boost payment is available. Submit the UGX 20,000 boost payment and wait for owner approval.'});
      let expiresAt=null;
      await db.runTransaction(async tx=>{
        const freshProduct=await tx.get(productRef),freshPayment=await tx.get(entitlement.ref);
        if(!freshProduct.exists||freshProduct.data().sellerUid!==decoded.uid||freshProduct.data().status!=='published')throw new Error('This product is no longer available to boost.');
        if(!freshPayment.exists)throw new Error('Approved boost payment was not found.');
        const payment=freshPayment.data();
        if(payment.type!=='boost'||payment.status!=='approved'||payment.productId||payment.boostActivatedAt||!payment.expiresAt||payment.expiresAt.toMillis()<=Date.now())throw new Error('This approved boost payment has already been used or expired.');
        const active=freshProduct.data().boostedUntil;
        if(active&&typeof active.toMillis==='function'&&active.toMillis()>Date.now())throw new Error('This product is already boosted.');
        expiresAt=payment.expiresAt;
        tx.set(productRef,{isBoosted:true,boostedUntil:expiresAt,boostedByPayment:entitlement.id,boostedAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true});
        tx.update(entitlement.ref,{productId,boostActivatedAt:admin.firestore.FieldValue.serverTimestamp()});
      });
      return reply(200,{success:true,boostedUntil:stamp(expiresAt)});
    }
    if (data.action === 'create_promotion_request') {
      const type = data.type;
      if (!['boost','advertisement'].includes(type)) return reply(400,{error:'Choose a valid promotion type.'});
      const transactionId = text(data.transactionId,80).toUpperCase();
      if (!transactionId) return reply(400,{error:'Enter the MTN transaction ID.'});
      const amount = type==='boost'?20000:5000;
      const duplicate = await db.collection('sellerPayments').where('transactionId','==',transactionId).limit(1).get();
      if (!duplicate.empty) return reply(409,{error:'This transaction ID has already been submitted.'});
      let productId='';
      if (type==='boost' && data.productId) {
        productId=text(data.productId,150);
        if (!/^[A-Za-z0-9_-]{1,150}$/.test(productId)) return reply(400,{error:'Invalid product selection.'});
        const product=await db.collection('products').doc(productId).get();
        if (!product.exists || product.data().sellerUid!==decoded.uid) return reply(404,{error:'That product was not found in your listings.'});
      }
      const ref=db.collection('sellerPayments').doc();
      const record={uid:decoded.uid,sellerName:text(profileSnap.data().businessName||profileSnap.data().name,120),type,amount,transactionId,productId,status:'payment_submitted',createdAt:admin.firestore.FieldValue.serverTimestamp()};
      if(type==='advertisement'){
        record.headline=text(data.headline,120);record.description=text(data.description,300);record.link=text(data.link,500);
        if(!record.headline||!record.description)return reply(400,{error:'Enter an advert headline and description.'});
        if(record.link&&!record.link.toLowerCase().startsWith('https://'))return reply(400,{error:'Advert links must start with https://'});
        record.whatsapp=text(profileSnap.data().whatsappNumber||profileSnap.data().phone,40);
        record.region=text(profileSnap.data().region,40);record.district=text(profileSnap.data().district,80);record.subCounty=text(profileSnap.data().subCounty,100);record.settlement=text(profileSnap.data().settlement,100);record.localAreaName=text(profileSnap.data().localAreaName,120);
      }
      await ref.set(record);
      return reply(200,{success:true,paymentId:ref.id,status:'payment_submitted'});
    }
    if (data.action === 'list_my_payments') {
      const snap=await db.collection('sellerPayments').where('uid','==',decoded.uid).limit(100).get();
      return reply(200,{payments:snap.docs.map(d=>({id:d.id,...d.data(),createdAt:stamp(d.data().createdAt),expiresAt:stamp(d.data().expiresAt),boostActivatedAt:stamp(d.data().boostActivatedAt)})).sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||'')))});
    }
    if (data.action === 'update_business_profile') {
      const input=data.fields||{}, fields={};
      const allowed=['businessName','accountType','phone','whatsappNumber','description','logoUrl','coverImageUrl'];
      for(const key of allowed) if(Object.prototype.hasOwnProperty.call(input,key)) fields[key]=text(input[key],key==='description'?1200:key.endsWith('Url')?1200: key==='businessName'?120: key==='accountType'?60:40);
      if(!fields.businessName) return reply(400,{error:'Enter your business or organisation name.'});
      if(fields.accountType&&!['individual','business','restaurant','school','hospital','church','ngo','factory','hotel','professional','transport'].includes(fields.accountType)) return reply(400,{error:'Choose a valid account type.'});
      if(fields.whatsappNumber&&!/^256[0-9]{9}$/.test(fields.whatsappNumber)) return reply(400,{error:'Enter a valid Ugandan WhatsApp number.'});
      for(const key of ['logoUrl','coverImageUrl']) if(fields[key]&&!fields[key].startsWith('https://res.cloudinary.com/brxkxr4g/image/upload/')) return reply(400,{error:'Business images must use KopeBuy Cloudinary uploads.'});
      if(!Object.keys(fields).length) return reply(400,{error:'No business information was supplied.'});
      fields.profileUpdatedAt=admin.firestore.FieldValue.serverTimestamp();
      await db.collection('users').doc(decoded.uid).set(fields,{merge:true});
      const applicationId=profileSnap.data().sellerApplicationId;
      if(applicationId){const appRef=db.collection('sellerApplications').doc(String(applicationId));if((await appRef.get()).exists)await appRef.set(fields,{merge:true});}
      return reply(200,{success:true});
    }

    if (data.action === 'publish_product') {
      if(['school','hospital','church','ngo','professional','transport'].includes(String(profileSnap.data().accountType||'')))return reply(403,{error:'This account type publishes services, programmes and enquiries instead of shop-style product listings.'});
      const p = data.product || {};
      const name = text(p.name, 120);
      const category = text(p.category, 80);
      const description = text(p.description, 1500);
      const price = number(p.price, 'product price');
      const imageUrl = text(p.imageUrl, 1200);
      if (!name || !category || !description) return reply(400, { error: 'Complete the product name, category and description.' });
      if (imageUrl && !imageUrl.startsWith('https://res.cloudinary.com/brxkxr4g/image/upload/')) return reply(400, { error: 'Product photos must use KopeBuy’s Cloudinary image upload.' });
      const ref = db.collection('products').doc();
      await ref.set({
        id: ref.id, sellerUid: decoded.uid, name, price, category, description, imageUrl,
        sellerName: text(profileSnap.data().businessName || profileSnap.data().name || decoded.name || 'KopeBuy seller', 120),
        businessName: text(profileSnap.data().businessName || profileSnap.data().name || decoded.name || 'KopeBuy seller', 120),
        sellerPhone: text(profileSnap.data().phone || profileSnap.data().whatsappNumber, 40),
        sellerWhatsapp: text(profileSnap.data().whatsappNumber || profileSnap.data().phone, 40),
        whatsappNumber: text(profileSnap.data().whatsappNumber || profileSnap.data().phone, 40),
        district: text(profileSnap.data().district, 80),
        region: text(profileSnap.data().region, 40),
        subCounty: text(profileSnap.data().subCounty, 100),
        settlement: text(profileSnap.data().settlement, 100),
        localAreaName: text(profileSnap.data().localAreaName, 120),
        areaType: text(profileSnap.data().areaType, 30),
        village: text(profileSnap.data().village || profileSnap.data().town, 100),
        status: 'published',
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      });
      return reply(200, { success: true, productId: ref.id });
    }

    if (['edit_product','set_product_status','delete_product'].includes(data.action)) {
      if(['school','hospital','church','ngo','professional','transport'].includes(String(profileSnap.data().accountType||'')))return reply(403,{error:'This account type manages service information and enquiries, not shop-style product listings.'});
      const productId = text(data.productId, 150);
      if (!/^[A-Za-z0-9_-]{1,150}$/.test(productId)) return reply(400, { error: 'Invalid product listing.' });
      const ref = db.collection('products').doc(productId);
      const snap = await ref.get();
      if (!snap.exists || snap.data().sellerUid !== decoded.uid) return reply(404, { error: 'This product does not belong to your seller account.' });
      if (data.action === 'delete_product') {
        await ref.delete();
        return reply(200, { success: true });
      }
      const changes = {};
      if (data.action === 'set_product_status') {
        if (!['published','hidden'].includes(data.status)) return reply(400, { error: 'Invalid listing status.' });
        changes.status = data.status;
      } else {
        const p = data.fields || {};
        if (Object.prototype.hasOwnProperty.call(p, 'name')) changes.name = text(p.name, 120);
        if (Object.prototype.hasOwnProperty.call(p, 'category')) changes.category = text(p.category, 80);
        if (Object.prototype.hasOwnProperty.call(p, 'description')) changes.description = text(p.description, 1500);
        if (Object.prototype.hasOwnProperty.call(p, 'price')) changes.price = number(p.price, 'product price');
        if (!Object.keys(changes).length) return reply(400, { error: 'No product changes supplied.' });
        if (changes.name === '' || changes.category === '' || changes.description === '') return reply(400, { error: 'Product name, category and description cannot be empty.' });
      }
      changes.updatedAt = admin.firestore.FieldValue.serverTimestamp();
      await ref.update(changes);
      return reply(200, { success: true });
    }

    const type=String(data.type||'');
    if (!allowed.has(type)) return reply(400,{error:'Choose a valid Business Desk section.'});
    const base=db.collection('businessDesk').doc(decoded.uid).collection(type);

    if (data.action==='list') {
      const snap=await base.limit(300).get();
      const records=snap.docs.map(mapDoc).sort((a,b)=>String(b.date||b.createdAt||'').localeCompare(String(a.date||a.createdAt||'')));
      return reply(200,{records});
    }
    if (data.action==='create') {
      const record=clean(type,data.record);
      if (type==='sales' && (!record.item || record.quantity<=0)) return reply(400,{error:'Enter an item and a quantity greater than zero.'});
      if (type==='expenses' && !record.description) return reply(400,{error:'Enter an expense description.'});
      if (type==='stock' && (!record.item || record.quantity<0)) return reply(400,{error:'Enter a stock item.'});
      if (type==='notes' && !record.title) return reply(400,{error:'Enter a note title.'});
      if (type==='customers' && !record.name) return reply(400,{error:'Enter the customer name.'});
      if (type==='calculations' && record.operator==='/' && record.second===0) return reply(400,{error:'Cannot divide by zero.'});
      const ref=base.doc();
      await ref.set({...record,createdAt:admin.firestore.FieldValue.serverTimestamp(),updatedAt:admin.firestore.FieldValue.serverTimestamp()});
      return reply(200,{success:true,id:ref.id});
    }
    if (data.action==='update') {
      const id=text(data.id,150);
      if (!/^[A-Za-z0-9_-]{1,150}$/.test(id)) return reply(400,{error:'Invalid record.'});
      const record=clean(type,data.record);
      const ref=base.doc(id);
      if (!(await ref.get()).exists) return reply(404,{error:'Record not found.'});
      await ref.update({...record,updatedAt:admin.firestore.FieldValue.serverTimestamp()});
      return reply(200,{success:true});
    }
    if (data.action==='delete') {
      const id=text(data.id,150);
      if (!/^[A-Za-z0-9_-]{1,150}$/.test(id)) return reply(400,{error:'Invalid record.'});
      await base.doc(id).delete();
      return reply(200,{success:true});
    }
    return reply(400,{error:'Unknown Business Desk action.'});
  } catch (error) {
    if (/valid (quantity|unit price|amount|unit cost|selling price|first number|second number|calculation result)/i.test(error.message||'')) return reply(400,{error:error.message});
    console.error('KopeBuy Business Desk error:',error);
    return reply(500,{error:error.message||'Business Desk request failed.'});
  }
};
