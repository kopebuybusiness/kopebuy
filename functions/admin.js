const admin = require('firebase-admin');

if (!admin.apps.length) {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is missing');
  admin.initializeApp({ credential: admin.credential.cert(JSON.parse(raw)) });
}

const db = admin.firestore();
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json'
};
const reply = (statusCode, body) => ({
  statusCode, headers, body: JSON.stringify(body)
});

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return reply(200, {});
  if (event.httpMethod !== 'POST') return reply(405, { error: 'POST required' });

  try {
    const token = (event.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!token) return reply(401, { error: 'Sign in first.' });

    const decoded = await admin.auth().verifyIdToken(token);
    const ownerEmail = (process.env.OWNER_EMAIL || '').toLowerCase();

    if (!ownerEmail || (decoded.email || '').toLowerCase() !== ownerEmail) {
      return reply(403, { error: 'Owner access only.' });
    }

    const data = JSON.parse(event.body || '{}');

    if (data.action === 'list') {
      const snap = await db.collection('sellerApplications')
        .orderBy('createdAt', 'desc').limit(100).get();

      return reply(200, {
        applications: snap.docs.map(d => ({
          id: d.id,
          ...d.data(),
          createdAt: d.data().createdAt?.toDate?.().toISOString() || null
        }))
      });
    }

    if (data.action === 'approve') {
      const ref = db.collection('sellerApplications')
        .doc(String(data.applicationId || ''));
      const appSnap = await ref.get();

      if (!appSnap.exists) return reply(404, { error: 'Application not found.' });

      const a = appSnap.data();
      if (!a.transactionId || a.status !== 'payment_submitted') {
        return reply(400, {
          error: 'A submitted payment reference is required before approval.'
        });
      }

      const prefix = a.region === 'Western' ? 'Kope-Rwa' : 'Kope-Kya';
      const suffix = Math.random().toString(36).slice(2, 7).toUpperCase();
      const sellerId = `${prefix}-${suffix}`;

      await db.runTransaction(async tx => {
        tx.set(db.collection('sellerIds').doc(sellerId.toLowerCase()), {
          email: a.email, uid: a.uid, sellerId
        });
        tx.set(db.collection('users').doc(a.uid), {
          uid: a.uid, name: a.name, email: a.email, role: 'seller',
          status: 'approved', sellerId, membershipStatus: 'active',
          membershipMonths: 6, membershipFee: 54000,
          approvedAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        tx.update(ref, {
          status: 'approved', sellerId,
          approvedAt: admin.firestore.FieldValue.serverTimestamp(),
          approvedBy: decoded.email
        });
      });

      return reply(200, { success: true, sellerId });
    }

    if (data.action === 'reject') {
      const ref = db.collection('sellerApplications')
        .doc(String(data.applicationId || ''));
      await ref.update({
        status: 'rejected',
        rejectedAt: admin.firestore.FieldValue.serverTimestamp(),
        rejectedBy: decoded.email
      });
      return reply(200, { success: true });
    }

    return reply(400, { error: 'Unknown action.' });
  } catch (e) {
    console.error(e);
    return reply(500, {
      error: 'Server error. Check Netlify function logs.'
    });
  }
};
