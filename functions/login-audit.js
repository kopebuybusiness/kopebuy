const admin=require('firebase-admin');
const crypto=require('crypto');
if(!admin.apps.length){
 const raw=process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
 if(!raw)throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is missing');
 admin.initializeApp({credential:admin.credential.cert(JSON.parse(raw))});
}
const db=admin.firestore();
const headers={'Access-Control-Allow-Origin':'*','Vary':'Origin','Access-Control-Allow-Headers':'Content-Type','Access-Control-Allow-Methods':'POST, OPTIONS','Content-Type':'application/json'};
const reply=(statusCode,body)=>({statusCode,headers,body:JSON.stringify(body)});
const cleanEmail=v=>String(v||'').trim().toLowerCase().slice(0,180);
function classifyAgent(ua){
 const s=String(ua||'').slice(0,600);
 const device=/ipad|tablet/i.test(s)?'Tablet':/android|iphone|ipod|mobile/i.test(s)?'Mobile':'Desktop';
 const platform=/android/i.test(s)?'Android':/iphone|ipad|ipod/i.test(s)?'iOS':/windows/i.test(s)?'Windows':/mac os|macintosh/i.test(s)?'macOS':/linux/i.test(s)?'Linux':'Other';
 const browser=/edg\//i.test(s)?'Edge':/firefox\//i.test(s)?'Firefox':/chrome\//i.test(s)&&!/edg\//i.test(s)?'Chrome':/safari\//i.test(s)&&!/chrome\//i.test(s)?'Safari':'Other';
 return {device,platform,browser};
}
exports.handler=async event=>{
 if(event.httpMethod==='OPTIONS')return reply(200,{});
 if(event.httpMethod!=='POST')return reply(405,{error:'POST required'});
 try{
  const data=JSON.parse(event.body||'{}'),email=cleanEmail(data.email);
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||typeof data.success!=='boolean')return reply(400,{error:'Valid login details are required.'});
  if(data.success){const authHeader=event.headers.authorization||event.headers.Authorization||'',token=authHeader.replace(/^Bearer\\s+/i,'');if(!token)return reply(401,{error:'A verified login session is required for successful sign-in records.'});const decoded=await admin.auth().verifyIdToken(token);if((decoded.email||'').toLowerCase()!==email)return reply(403,{error:'The login account does not match the verified session.'});}
  const now=Date.now(),digest=crypto.createHash('sha256').update(email).digest('hex').slice(0,32);
  const rateRef=db.collection('loginAuditLimits').doc(digest);
  const allowed=await db.runTransaction(async tx=>{
   const snap=await tx.get(rateRef),record=snap.exists?snap.data():{},resetAt=record.resetAt&&record.resetAt.toMillis?record.resetAt.toMillis():0;
   if(!snap.exists||resetAt<=now){tx.set(rateRef,{count:1,resetAt:admin.firestore.Timestamp.fromMillis(now+3600000)});return true;}
   const count=Number(record.count||0);if(count>=15)return false;
   tx.set(rateRef,{count:count+1},{merge:true});return true;
  });
  if(!allowed)return reply(429,{error:'Too many audit events for this account in a short period.'});
  const info=classifyAgent(event.headers['user-agent']||event.headers['User-Agent']||'');
  const record={email,success:data.success,reasonCode:data.success?'':String(data.reasonCode||'login_failed').replace(/[^a-zA-Z0-9_/-]/g,'').slice(0,60),...info,createdAt:admin.firestore.FieldValue.serverTimestamp()};
  await db.collection('loginActivity').add(record);
  return reply(200,{recorded:true});
 }catch(error){console.error('Login activity logging error:',error);return reply(500,{error:'Could not record login activity.'})}
};
