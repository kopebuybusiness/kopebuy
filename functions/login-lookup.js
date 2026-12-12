const admin = require('firebase-admin');

if (!admin.apps.length) {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is missing');
  admin.initializeApp({
    credential: admin.credential.cert(JSON.parse(raw))
  });
}

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json'
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers, body: '' };
  }

  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers,
      body: JSON.stringify({ error: 'POST required' })
    };
  }

  try {
    const { sellerId } = JSON.parse(event.body || '{}');
    const key = String(sellerId || '').trim().toLowerCase();

    if (!key) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: 'Enter your KopeBuy Login ID.' })
      };
    }

    const snap = await admin.firestore()
      .collection('sellerIds').doc(key).get();

    if (!snap.exists) {
      return {
        statusCode: 404,
        headers,
        body: JSON.stringify({
          error: 'Login ID not found. Check it or wait for admin approval.'
        })
      };
    }

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ email: snap.data().email })
    };
  } catch (e) {
    console.error(e);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: 'Login service is unavailable.' })
    };
  }
};
