// functions/index.js  —  deploy with: firebase deploy --only functions
// Credits must be changed on the server, or anyone can edit their own balance
// from the browser console. Pair this with firestore.rules.strict.
const functions = require('firebase-functions');
const admin = require('firebase-admin');
admin.initializeApp();

const SIGNUP_CREDITS = 50;

// Give every new account its starting credits.
exports.onNewUser = functions.auth.user().onCreate(async (user) => {
  await admin.firestore().doc(`users/${user.uid}/meta/account`).set({
    credits: SIGNUP_CREDITS, generated: 0, created: Date.now(), updated: Date.now()
  }, { merge: true });
});

// The app calls this instead of writing credits itself.
exports.spendCredit = functions.https.onCall(async (data, context) => {
  if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'Sign in first.');
  const n = Math.max(1, Math.min(32, Number(data && data.amount) || 1));
  const ref = admin.firestore().doc(`users/${context.auth.uid}/meta/account`);
  return admin.firestore().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const cur = snap.exists ? (snap.data().credits || 0) : 0;
    if (cur < n) throw new functions.https.HttpsError('failed-precondition', 'Not enough credits.');
    tx.update(ref, { credits: cur - n, generated: (snap.data().generated || 0) + n, updated: Date.now() });
    return { credits: cur - n };
  });
});
