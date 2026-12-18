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
const stamp = value => value && typeof value.toDate === 'function' ? value.toDate().toISOString() : value || null;
const cleanDoc = doc => {
  const data = doc.data() || {};
  return { id: doc.id, ...data, createdAt: stamp(data.createdAt), updatedAt: stamp(data.updatedAt), approvedAt: stamp(data.approvedAt) };
};
const text = (value, max=180) => String(value ?? '').trim().slice(0, max);
const validId = value => /^[A-Za-z0-9_-]{1,140}$/.test(String(value || ''));

exports.handler = async event => {
  if (event.httpMethod === 'OPTIONS') return reply(200, {});
  if (event.httpMethod !== 'POST') return reply(405, { error: 'POST required' });

  try {
    const authHeader = event.headers.authorization || event.headers.Authorization || '';
    const token = authHeader.replace(/^Bearer\s+/i, '');
    if (!token) return reply(401, { error: 'Sign in first.' });
    const decoded = await admin.auth().verifyIdToken(token);
    const ownerEmail = (process.env.OWNER_EMAIL || '').trim().toLowerCase();
    if (!ownerEmail || (decoded.email || '').toLowerCase() !== ownerEmail) {
      return reply(403, { error: 'Owner access only.' });
    }

    const data = JSON.parse(event.body || '{}');
    if (data.action === 'whoami') return reply(200, { isOwner: true, email: decoded.email });

    if (data.action === 'overview') {
      const [apps,sellers,products,ads,payments,buyers,orders,enquiries,activity]=await Promise.all([
        db.collection('sellerApplications').limit(500).get(),
        db.collection('users').where('role','==','seller').limit(500).get(),
        db.collection('products').limit(500).get(),
        db.collection('advertisements').limit(250).get(),
        db.collection('sellerPayments').limit(250).get(),
        db.collection('users').where('role','==','buyer').limit(500).get(),
        db.collection('orders').limit(300).get(),
        db.collection('businessEnquiries').limit(300).get(),
        db.collection('loginActivity').orderBy('createdAt','desc').limit(200).get()
      ]);
      const now=Date.now(),since=now-30*24*60*60*1000;
      const pendingApplications=apps.docs.filter(x=>['pending_payment','payment_submitted','pending_verification'].includes(x.data().status)).length;
      const publishedProducts=products.docs.filter(x=>x.data().status==='published').length;
      const hiddenProducts=products.docs.filter(x=>x.data().status!=='published').length;
      const activeMembers=sellers.docs.filter(x=>x.data().sellerStatus==='approved'&&x.data().membershipStatus==='active'&&x.data().accountStatus!=='suspended').length;
      const suspended=sellers.docs.filter(x=>x.data().accountStatus==='suspended').length;
      const boosted=products.docs.filter(x=>{const v=x.data().boostedUntil;return v&&typeof v.toMillis==='function'&&v.toMillis()>now}).length;
      const activeAds=ads.docs.filter(x=>{const a=x.data(),v=a.expiresAt;return a.status==='approved'&&v&&typeof v.toMillis==='function'&&v.toMillis()>now}).length;
      const waitingPromotions=payments.docs.filter(x=>x.data().status==='payment_submitted').length;
      const waitingOrders=orders.docs.filter(x=>['pending','awaiting_seller'].includes(x.data().status)).length;
      const newEnquiries=enquiries.docs.filter(x=>['new','in_progress'].includes(x.data().status)).length;
      const recentActivity=activity.docs.filter(x=>{const v=x.data().createdAt;return v&&v.toMillis&&v.toMillis()>=since;});
      const successLogins=recentActivity.filter(x=>x.data().success===true).length;
      const failedLogins=recentActivity.filter(x=>x.data().success===false).length;
      const categories=new Set(products.docs.map(x=>String(x.data().category||'').trim()).filter(Boolean));
      const orgTypes=new Set(sellers.docs.map(x=>String(x.data().accountType||'')).filter(x=>x&&x!=='individual'&&x!=='business'));
      return reply(200,{metrics:{
        sellers:sellers.size,activeMembers,pendingApplications,suspendedSellers:suspended,
        products:products.size,publishedProducts,hiddenProducts,boostedProducts:boosted,
        productCategories:categories.size,organisationTypes:orgTypes.size,
        buyerAccounts:buyers.size,activeAdvertisements:activeAds,pendingPromotionPayments:waitingPromotions,
        customerOrders:orders.size,pendingOrders:waitingOrders,totalEnquiries:enquiries.size,openEnquiries:newEnquiries,loginAttempts30Days:recentActivity.length,
        successfulLogins30Days:successLogins,failedLogins30Days:failedLogins,applications:apps.size
      }});
    }

    if(data.action==='login_activity'){
      const snap=await db.collection('loginActivity').orderBy('createdAt','desc').limit(150).get();
      return reply(200,{activity:snap.docs.map(d=>{const x=d.data();return {id:d.id,email:text(x.email,180),success:x.success===true,reasonCode:text(x.reasonCode,60),device:text(x.device,20),platform:text(x.platform,30),browser:text(x.browser,30),createdAt:stamp(x.createdAt)}})});
    }

    if (data.action === 'list') {
      const snap = await db.collection('sellerApplications').orderBy('createdAt', 'desc').limit(150).get();
      return reply(200, { applications: snap.docs.map(cleanDoc) });
    }

    if (data.action === 'approve') {
      const applicationId = text(data.applicationId, 160);
      if (!validId(applicationId)) return reply(400, { error: 'Invalid application.' });
      const ref = db.collection('sellerApplications').doc(applicationId);
      const appSnap = await ref.get();
      if (!appSnap.exists) return reply(404, { error: 'Application not found.' });
      const a = appSnap.data();
      const validAccountTypes=['individual','business','restaurant','school','hospital','church','ngo','factory','hotel','professional','transport'];
      const accountType=String(a.accountType||'business');
      if(!validAccountTypes.includes(accountType))return reply(400,{error:'The application has an invalid account type.'});
      if(accountType!=='individual'&&!a.logoUrl&&!a.coverImageUrl)return reply(400,{error:'A business logo or workplace photo is required before seller approval.'});
      for(const url of [a.logoUrl,a.coverImageUrl].filter(Boolean))if(!String(url).startsWith('https://res.cloudinary.com/brxkxr4g/image/upload/'))return reply(400,{error:'Business branding images must use KopeBuy’s image service.'});
      if (!a.transactionId || a.status !== 'payment_submitted') {
        return reply(400, { error: 'A submitted payment reference is required before approval.' });
      }
      const prefix = a.region === 'Western' ? 'Kope-Rwa' : 'Kope-Kya';
      const sellerId = prefix + '-' + Math.random().toString(36).slice(2, 7).toUpperCase();
      await db.runTransaction(async tx => {
        tx.set(db.collection('sellerIds').doc(sellerId.toLowerCase()), { email: a.email, uid: a.uid, sellerId });
        tx.set(db.collection('users').doc(a.uid), {
          uid: a.uid, name: a.name, email: a.email, role: 'seller',
          status: 'approved', sellerStatus: 'approved', accountStatus: 'active',
          sellerId, membershipStatus: 'active', membershipMonths: 6, membershipFee: 54000,
          approvedAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        tx.update(ref, { status: 'approved', sellerId, approvedAt: admin.firestore.FieldValue.serverTimestamp(), approvedBy: decoded.email });
      });
      return reply(200, { success: true, sellerId });
    }

    if (data.action === 'reject') {
      const applicationId = text(data.applicationId, 160);
      if (!validId(applicationId)) return reply(400, { error: 'Invalid application.' });
      const ref = db.collection('sellerApplications').doc(applicationId);
      const snap = await ref.get();
      if (!snap.exists) return reply(404, { error: 'Application not found.' });
      const app = snap.data();
      await ref.update({ status: 'rejected', rejectedAt: admin.firestore.FieldValue.serverTimestamp(), rejectedBy: decoded.email });
      if (app.uid) await db.collection('users').doc(app.uid).set({ sellerStatus: 'rejected' }, { merge: true });
      return reply(200, { success: true });
    }

    if (data.action === 'list_payments') {
      const snap = await db.collection('sellerPayments').orderBy('createdAt','desc').limit(250).get();
      return reply(200,{payments:snap.docs.map(cleanDoc)});
    }

    if (data.action === 'approve_promotion_payment') {
      const id=text(data.paymentId,150);
      if(!validId(id))return reply(400,{error:'Invalid payment request.'});
      const ref=db.collection('sellerPayments').doc(id),snap=await ref.get();
      if(!snap.exists)return reply(404,{error:'Payment request not found.'});
      const payment=snap.data();
      if(payment.status!=='payment_submitted')return reply(409,{error:'This payment request has already been processed.'});
      const expectedAmount=payment.type==='boost'?20000:payment.type==='advertisement'?5000:0;
      if(!expectedAmount||Number(payment.amount)!==expectedAmount)return reply(400,{error:'The payment request amount does not match the promotion price.'});
      const expiresAt=admin.firestore.Timestamp.fromDate(new Date(Date.now()+30*24*60*60*1000));
      if(payment.type==='boost'){
        if(payment.productId){
          const productRef=db.collection('products').doc(String(payment.productId)),product=await productRef.get();
          if(!product.exists||product.data().sellerUid!==payment.uid)return reply(409,{error:'The boosted product no longer belongs to this seller.'});
          await productRef.set({isBoosted:true,boostedUntil:expiresAt,boostedByPayment:id}, {merge:true});
        } else {
          // Approved boost payment becomes a one-use entitlement; seller chooses the product afterwards.
          await ref.update({boostReady:true});
        }
      } else if(payment.type==='advertisement'){
        const adRef=db.collection('advertisements').doc(id);
        await adRef.set({
          uid:payment.uid,sellerName:payment.sellerName,headline:payment.headline,description:payment.description,
          link:payment.link||'',whatsapp:payment.whatsapp||'',district:payment.district||'',region:payment.region||'',subCounty:payment.subCounty||'',settlement:payment.settlement||'',localAreaName:payment.localAreaName||'',
          status:'approved',createdAt:admin.firestore.FieldValue.serverTimestamp(),expiresAt
        });
        await db.collection('users').doc(payment.uid).set({advertisingStatus:'active',advertisingUntil:expiresAt},{merge:true});
      } else return reply(400,{error:'Unknown promotion type.'});
      await ref.update({status:'approved',approvedAt:admin.firestore.FieldValue.serverTimestamp(),approvedBy:decoded.email,expiresAt});
      return reply(200,{success:true});
    }

    if (data.action === 'reject_promotion_payment') {
      const id=text(data.paymentId,150);
      if(!validId(id))return reply(400,{error:'Invalid payment request.'});
      const ref=db.collection('sellerPayments').doc(id),snap=await ref.get();
      if(!snap.exists)return reply(404,{error:'Payment request not found.'});
      if(snap.data().status!=='payment_submitted')return reply(409,{error:'This payment request has already been processed.'});
      await ref.update({status:'rejected',rejectedAt:admin.firestore.FieldValue.serverTimestamp(),rejectedBy:decoded.email});
      return reply(200,{success:true});
    }

    if (data.action === 'list_products') {
      const snap = await db.collection('products').orderBy('createdAt', 'desc').limit(250).get();
      return reply(200, { products: snap.docs.map(cleanDoc) });
    }

    if (data.action === 'update_product') {
      const id = text(data.productId, 150);
      if (!validId(id)) return reply(400, { error: 'Invalid product.' });
      const allowed = ['name','price','category','description','sellerName','sellerPhone','sellerWhatsapp','district','region','subCounty','settlement','localAreaName','areaType','village','imageUrl','status'];
      const changes = {};
      for (const key of allowed) if (Object.prototype.hasOwnProperty.call(data.fields || {}, key)) changes[key] = data.fields[key];
      if (Object.prototype.hasOwnProperty.call(changes, 'name')) changes.name = text(changes.name, 120);
      if (Object.prototype.hasOwnProperty.call(changes, 'category')) changes.category = text(changes.category, 70);
      if (Object.prototype.hasOwnProperty.call(changes, 'description')) changes.description = text(changes.description, 1500);
      if (Object.prototype.hasOwnProperty.call(changes, 'sellerName')) changes.sellerName = text(changes.sellerName, 120);
      if (Object.prototype.hasOwnProperty.call(changes, 'sellerPhone')) changes.sellerPhone = text(changes.sellerPhone, 35);
      if (Object.prototype.hasOwnProperty.call(changes, 'sellerWhatsapp')) changes.sellerWhatsapp = text(changes.sellerWhatsapp, 40);
      if (Object.prototype.hasOwnProperty.call(changes, 'district')) changes.district = text(changes.district, 80);
      if (Object.prototype.hasOwnProperty.call(changes, 'region')) changes.region = text(changes.region, 40);
      if (Object.prototype.hasOwnProperty.call(changes, 'subCounty')) changes.subCounty = text(changes.subCounty, 100);
      if (Object.prototype.hasOwnProperty.call(changes, 'settlement')) changes.settlement = text(changes.settlement, 100);
      if (Object.prototype.hasOwnProperty.call(changes, 'localAreaName')) changes.localAreaName = text(changes.localAreaName, 120);
      if (Object.prototype.hasOwnProperty.call(changes, 'areaType')) changes.areaType = text(changes.areaType, 30);
      if (Object.prototype.hasOwnProperty.call(changes, 'village')) changes.village = text(changes.village, 100);
      if (Object.prototype.hasOwnProperty.call(changes, 'imageUrl')) changes.imageUrl = text(changes.imageUrl, 1200);
      if (Object.prototype.hasOwnProperty.call(changes, 'price')) {
        changes.price = Number(changes.price);
        if (!Number.isFinite(changes.price) || changes.price < 0) return reply(400, { error: 'Enter a valid product price.' });
      }
      if (Object.prototype.hasOwnProperty.call(changes, 'status') && !['published','hidden'].includes(changes.status)) return reply(400, { error: 'Invalid listing status.' });
      if (!Object.keys(changes).length) return reply(400, { error: 'No valid product changes supplied.' });
      changes.updatedAt = admin.firestore.FieldValue.serverTimestamp();
      await db.collection('products').doc(id).update(changes);
      return reply(200, { success: true });
    }

    if (data.action === 'delete_product') {
      const id = text(data.productId, 150);
      if (!validId(id)) return reply(400, { error: 'Invalid product.' });
      await db.collection('products').doc(id).delete();
      return reply(200, { success: true });
    }

    if (data.action === 'list_sellers') {
      const snap = await db.collection('users').where('role', '==', 'seller').limit(250).get();
      return reply(200, { sellers: snap.docs.map(cleanDoc) });
    }

    if (data.action === 'set_seller_access') {
      const uid = text(data.uid, 150);
      if (!validId(uid) || !['active','suspended'].includes(data.accountStatus)) return reply(400, { error: 'Invalid seller or account status.' });
      const ref = db.collection('users').doc(uid);
      const snap = await ref.get();
      if (!snap.exists || snap.data().role !== 'seller') return reply(404, { error: 'Seller account not found.' });
      await ref.set({ accountStatus: data.accountStatus, accessUpdatedAt: admin.firestore.FieldValue.serverTimestamp(), accessUpdatedBy: decoded.email }, { merge: true });
      return reply(200, { success: true });
    }

    if (data.action === 'update_seller') {
      const uid = text(data.uid, 150);
      if (!validId(uid)) return reply(400, { error: 'Invalid seller account.' });
      const ref = db.collection('users').doc(uid);
      const snap = await ref.get();
      if (!snap.exists || snap.data().role !== 'seller') return reply(404, { error: 'Seller account not found.' });
      const allowed = ['name','businessName','phone','whatsappNumber','sellerType','accountType','category','region','district','subCounty','settlement','areaType','localAreaName','town','village','description','logoUrl','coverImageUrl'];
      const fields = {};
      for (const key of allowed) if (Object.prototype.hasOwnProperty.call(data.fields || {}, key)) {
        const limits = { name:120, businessName:120, phone:40, whatsappNumber:40, sellerType:60, accountType:40, category:80, region:40, district:80, subCounty:100, settlement:100, areaType:30, localAreaName:120, town:100, village:100, description:1200, logoUrl:1200, coverImageUrl:1200 };
        fields[key] = text(data.fields[key], limits[key]);
      }
      if(fields.accountType&&!['individual','business','restaurant','school','hospital','church','ngo','factory','hotel','professional','transport'].includes(fields.accountType))return reply(400,{error:'Choose a valid seller account type.'});
      for(const key of ['logoUrl','coverImageUrl'])if(fields[key]&&!fields[key].startsWith('https://res.cloudinary.com/brxkxr4g/image/upload/'))return reply(400,{error:'Business branding images must use KopeBuy’s image service.'});
      if (!Object.keys(fields).length) return reply(400, { error: 'No seller details were supplied.' });
      fields.profileUpdatedAt = admin.firestore.FieldValue.serverTimestamp();
      fields.profileUpdatedBy = decoded.email;
      await ref.set(fields, { merge: true });
      const applicationId = snap.data().sellerApplicationId;
      if (applicationId) {
        const appRef = db.collection('sellerApplications').doc(String(applicationId));
        if ((await appRef.get()).exists) await appRef.set({ ...fields, updatedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
      }
      return reply(200, { success: true });
    }

    return reply(400, { error: 'Unknown action.' });
  } catch (error) {
    console.error('KopeBuy owner function error:', error);
    return reply(500, { error: 'Server error. Check Netlify function logs.' });
  }
};
