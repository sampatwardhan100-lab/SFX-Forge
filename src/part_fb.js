/* ===================== FIREBASE =====================
   Auth + Firestore, loaded at runtime from a CDN.
   IMPORTANT: inside the Claude artifact viewer the page's content security
   policy blocks fetch/XHR/WebSocket to other hosts, so Firebase cannot reach
   Google's servers there. It comes alive when you host this file yourself
   (Firebase Hosting, Netlify, your own domain). The app detects this and
   falls back to the Claude account / this browser.
====================================================== */
const FB = {
  state: 'off',        // off | loading | ready | unavailable | blocked
  why: '', app: null, auth: null, db: null, user: null, listeners: [],
  configured() { const c = CONFIG.auth.firebase; return !!(c && c.apiKey && c.projectId); },
  inViewer() { try { return !!(window.claude && typeof window.claude.use === 'function'); } catch (e) { return false; } },
  onChange(fn) { this.listeners.push(fn); },
  fire() { this.listeners.forEach(f => { try { f(); } catch (e) { console.warn(e); } }); },
  async loadSdk() {
    const ver = CONFIG.auth.firebaseVersion || '10.14.1';
    const hosts = [
      p => `https://cdn.jsdelivr.net/npm/firebase@${ver}/${p}`,
      p => `https://unpkg.com/firebase@${ver}/${p}`,
      p => `https://www.gstatic.com/firebasejs/${ver}/${p}`
    ];
    const files = ['firebase-app-compat.js', 'firebase-auth-compat.js', 'firebase-firestore-compat.js'];
    let lastErr = null;
    for (const host of hosts) {
      try {
        for (const f of files) if (!this.has(f)) await loadScript(host(f), 9000);
        if (window.firebase && window.firebase.initializeApp && window.firebase.auth && window.firebase.firestore) return true;
      } catch (e) { lastErr = e; }
    }
    throw lastErr || new Error('Firebase SDK did not load');
  },
  has(f) { return !!(window.firebase && ((f.indexOf('app') >= 0 && window.firebase.initializeApp) || (f.indexOf('auth') >= 0 && window.firebase.auth) || (f.indexOf('firestore') >= 0 && window.firebase.firestore))); },
  async init(force) {
    if (!this.configured()) { this.state = 'off'; this.why = 'No Firebase config in CONFIG.auth.firebase.'; return false; }
    if (this.inViewer() && !force) { this.state = 'blocked'; this.why = 'Inside the Claude viewer the page cannot reach Google servers. Host this file yourself to use Firebase.'; return false; }
    this.state = 'loading'; this.fire();
    try {
      await this.loadSdk();
      this.app = window.firebase.apps && window.firebase.apps.length ? window.firebase.app() : window.firebase.initializeApp(CONFIG.auth.firebase);
      this.auth = window.firebase.auth(); this.db = window.firebase.firestore();
      await new Promise(res => { const un = this.auth.onAuthStateChanged(u => { this.user = u; un(); res(); }); setTimeout(res, 8000); });
      this.auth.onAuthStateChanged(u => { this.user = u; this.fire(); onFirebaseUser(); });
      const ok = await this.probe();
      if (!ok) { this.state = 'unavailable'; this.why = 'The SDK loaded but could not reach Firestore — the network is blocked here, or the project is not reachable.'; this.fire(); return false; }
      this.state = 'ready'; this.why = ''; this.fire(); return true;
    } catch (e) {
      this.state = 'unavailable'; this.why = (e && e.message) || 'Firebase failed to start.'; this.fire(); return false;
    }
  },
  async probe() {   // permission-denied still proves we reached the server
    try {
      await Promise.race([
        this.db.doc('_probe/_probe').get(),
        new Promise((_, rej) => setTimeout(() => rej({ code: 'timeout' }), 7000))
      ]);
      return true;
    } catch (e) { return !!(e && e.code && e.code !== 'timeout' && e.code !== 'unavailable'); }
  },
  uid() { return this.user ? this.user.uid : null; },
  signedIn() { return this.state === 'ready' && !!this.user; },
  async signUp(email, pw) { return this.auth.createUserWithEmailAndPassword(email, pw); },
  async signIn(email, pw) { return this.auth.signInWithEmailAndPassword(email, pw); },
  async signInGoogle() { const p = new window.firebase.auth.GoogleAuthProvider(); return this.auth.signInWithPopup(p); },
  async reset(email) { return this.auth.sendPasswordResetEmail(email); },
  async signOut() { return this.auth.signOut(); },
  /* ---- Firestore store: users/<uid>/meta/<kind>, users/<uid>/sounds/<id> ---- */
  metaRef(kind) { return this.db.doc('users/' + this.uid() + '/meta/' + kind); },
  soundsRef() { return this.db.collection('users/' + this.uid() + '/sounds'); },
  async getMeta(kind) { const s = await this.metaRef(kind).get(); return s.exists ? s.data() : null; },
  async setMeta(kind, body) { return this.metaRef(kind).set(body, { merge: false }); },
  async listSounds() { const q = await this.soundsRef().orderBy('created', 'desc').limit(400).get(); return q.docs.map(d => d.data()); },
  async putSound(it) { return this.soundsRef().doc(it.id).set(it); },
  async delSound(id) { return this.soundsRef().doc(id).delete(); }
};
function loadScript(src, ms) {
  return new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = src; s.async = false;
    const t = setTimeout(() => { s.remove(); rej(new Error('timeout ' + src)); }, ms || 9000);
    s.onload = () => { clearTimeout(t); res(); };
    s.onerror = () => { clearTimeout(t); s.remove(); rej(new Error('blocked ' + src)); };
    document.head.appendChild(s);
  });
}
function fbErrorText(e) {
  const c = (e && e.code) || '';
  if (c.indexOf('email-already-in-use') >= 0) return 'That email already has an account — sign in instead.';
  if (c.indexOf('invalid-email') >= 0) return 'That email address is not valid.';
  if (c.indexOf('weak-password') >= 0) return 'Password needs at least 6 characters.';
  if (c.indexOf('wrong-password') >= 0 || c.indexOf('invalid-credential') >= 0) return 'Wrong email or password.';
  if (c.indexOf('user-not-found') >= 0) return 'No account with that email.';
  if (c.indexOf('popup-blocked') >= 0 || c.indexOf('popup-closed') >= 0) return 'The Google popup was blocked or closed.';
  if (c.indexOf('unauthorized-domain') >= 0) return 'This domain is not in the Firebase authorized domains list.';
  if (c.indexOf('operation-not-allowed') >= 0) return 'That sign-in method is not enabled in the Firebase console.';
  if (c.indexOf('network') >= 0) return 'Could not reach Firebase from this page.';
  return (e && e.message) || 'Sign-in failed.';
}

/* ---- the app reacts to a Firebase sign-in / sign-out ---- */
let fbSwitching = false;
async function onFirebaseUser() {
  if (fbSwitching) return; fbSwitching = true;
  try {
    const u = FB.user;
    if (u) { AUTH.user = { id: u.uid, name: u.displayName || (u.email || '').split('@')[0] || 'You', email: u.email || '', isOwner: false, provider: 'firebase' }; AUTH.provider = 'firebase'; acct.signedIn = true; acct.name = AUTH.user.name; }
    else { AUTH.signOut(); await AUTH.init(); acct.signedIn = !!AUTH.user; acct.name = (AUTH.user && AUTH.user.name) || 'Guest'; }
    await STORE.init(AUTH.user ? AUTH.user.id : 'guest');
    await loadAccount(); await libLoad(); await loadUserPresets();
    renderAccount(); renderLibrary();
  } catch (e) { console.warn('fb switch', e); }
  fbSwitching = false;
}

/* ---- deploy kit ---- */
const FB_RULES = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    // Each signed-in person owns everything under their own uid.
    match /users/{uid}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }

    // Everything else is closed.
    match /{document=**} { allow read, write: if false; }
  }
}
`;
const FB_RULES_STRICT = `rules_version = '2';
// Stricter variant: the client may not change its own credit balance.
// Deploy functions/index.js first — onNewUser creates the account document
// with its starting credits, and spendCredit is the only way to decrease it.
// The Admin SDK inside a Cloud Function bypasses these rules.
service cloud.firestore {
  match /databases/{database}/documents {

    match /users/{uid}/meta/account {
      allow read: if request.auth != null && request.auth.uid == uid;
      // Everything but the balance stays client-writable.
      allow update: if request.auth != null && request.auth.uid == uid
                    && request.resource.data.credits == resource.data.credits;
      allow create, delete: if false;
    }

    match /users/{uid}/meta/{other} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }

    match /users/{uid}/sounds/{id} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }

    match /{document=**} { allow read, write: if false; }
  }
}
`;
const FB_FUNCTIONS = `// functions/index.js  —  sample only, deploy with: firebase deploy --only functions
// Credits must be changed on the server, or anyone can edit their own balance.
const functions = require('firebase-functions');
const admin = require('firebase-admin');
admin.initializeApp();

const SIGNUP_CREDITS = 50;

// Give every new account its starting credits.
exports.onNewUser = functions.auth.user().onCreate(async (user) => {
  await admin.firestore().doc(\`users/\${user.uid}/meta/account\`).set({
    credits: SIGNUP_CREDITS, generated: 0, created: Date.now(), updated: Date.now()
  }, { merge: true });
});

// The app calls this instead of writing credits itself.
exports.spendCredit = functions.https.onCall(async (data, context) => {
  if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'Sign in first.');
  const n = Math.max(1, Math.min(32, Number(data && data.amount) || 1));
  const ref = admin.firestore().doc(\`users/\${context.auth.uid}/meta/account\`);
  return admin.firestore().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const cur = snap.exists ? (snap.data().credits || 0) : 0;
    if (cur < n) throw new functions.https.HttpsError('failed-precondition', 'Not enough credits.');
    tx.update(ref, { credits: cur - n, generated: (snap.data().generated || 0) + n, updated: Date.now() });
    return { credits: cur - n };
  });
});
`;
function fbReadme() {
  const c = CONFIG.auth.firebase;
  return `SFX Forge — Firebase deploy kit
================================

Project: ${c.projectId}

Why this exists
---------------
Inside the Claude artifact viewer the page cannot reach Google's servers:
the viewer's content security policy blocks fetch, XHR and WebSocket to
other hosts. Firebase Auth and Firestore both need them. So the Firebase
features in this app only switch on once you host the page yourself.

The app detects this automatically. In the viewer it uses your Claude
account (or this browser); self-hosted, it uses Firebase.

1. Firebase console setup
-------------------------
  a. Authentication > Sign-in method: enable Email/Password, and Google
     if you want the Google button.
  b. Authentication > Settings > Authorized domains: add the domain you
     will serve from (${c.authDomain} is already there).
  c. Firestore Database: create one, production mode, pick your region.
  d. Rules: paste firestore.rules (below) and publish.

2. Deploy
---------
  npm install -g firebase-tools
  firebase login
  firebase use ${c.projectId}
  # put the app's index.html in public/
  firebase deploy --only hosting,firestore:rules

  Your app is then at https://${c.projectId}.web.app

3. Credits are NOT secure with the simple rules
-----------------------------------------------
firestore.rules lets a signed-in user write their own documents, which
includes their credit balance. Anyone who opens the browser console can
give themselves more credits.

To fix that: deploy functions/index.js, switch the app to call
spendCredit() instead of writing credits locally, and publish
firestore.rules.strict, which blocks client writes to the credits field.

Until then, treat credits as a UI demo, not a paywall.

4. API key
----------
The apiKey in a Firebase web config is not a secret — it identifies the
project, and your security comes from the rules above plus the authorized
domains list. You can additionally restrict the key by HTTP referrer in
the Google Cloud console under APIs & Services > Credentials.

Files in this kit
-----------------
  firestore.rules          per-user access, simple version
  firestore.rules.strict   same, but credits are server-only
  functions/index.js       starting credits + spendCredit callable
  firebase.json            hosting + rules config
  .firebaserc              points at ${c.projectId}
`;
}
function fbKit() {
  const c = CONFIG.auth.firebase, enc = new TextEncoder();
  const firebaseJson = JSON.stringify({
    hosting: { public: 'public', ignore: ['firebase.json', '**/.*', '**/node_modules/**'], rewrites: [{ source: '**', destination: '/index.html' }] },
    firestore: { rules: 'firestore.rules' }
  }, null, 2);
  const rc = JSON.stringify({ projects: { default: c.projectId } }, null, 2);
  return [
    { name: 'README.md', data: enc.encode(fbReadme()) },
    { name: 'firestore.rules', data: enc.encode(FB_RULES) },
    { name: 'firestore.rules.strict', data: enc.encode(FB_RULES_STRICT) },
    { name: 'functions/index.js', data: enc.encode(FB_FUNCTIONS) },
    { name: 'firebase.json', data: enc.encode(firebaseJson + '\n') },
    { name: '.firebaserc', data: enc.encode(rc + '\n') }
  ];
}

/* ---- profile panel UI ---- */
const fbForm = { email: '', pass: '' };
function renderFirebasePanel() {
  const host = $('fbPanel'); if (!host) return;
  const badge = { off: 'not configured', loading: 'connecting…', ready: FB.user ? 'signed in' : 'ready', unavailable: 'unreachable', blocked: 'not available here' }[FB.state];
  let body = '';
  if (FB.state === 'ready' && FB.user) {
    body = `<div class="row"><span class="k">Firebase account</span><span class="v">${esc(FB.user.email || FB.user.uid)}</span></div>
      <div class="btnrow" style="margin-top:10px"><button class="btn sm" id="fbOut">Sign out of Firebase</button></div>`;
  } else if (FB.state === 'ready') {
    body = `<div style="display:grid;gap:7px;margin-top:8px">
      <input type="text" id="fbEmail" placeholder="you@example.com" autocomplete="username" value="${esc(fbForm.email)}">
      <input type="password" id="fbPass" placeholder="Password" autocomplete="current-password" value="${esc(fbForm.pass)}">
      <div class="btnrow"><button class="btn sm pri" id="fbIn">Sign in</button><button class="btn sm" id="fbUp">Create account</button><button class="btn sm" id="fbGoogle">Google</button><button class="btn sm ghost" id="fbReset">Reset password</button></div></div>`;
  } else {
    body = `<p class="note">${esc(FB.why || 'Firebase is not running.')}</p>`;
    if (FB.state === 'blocked' || FB.state === 'unavailable') body += `<div class="btnrow" style="margin-top:8px"><button class="btn sm" id="fbTry">Try anyway</button></div>`;
  }
  host.innerHTML = `<div class="row"><span class="k">Firebase</span><span class="v">${badge}</span></div>${body}
    <div class="btnrow" style="margin-top:10px"><button class="btn sm ghost" id="fbKit">⬇ Deploy kit (.zip)</button></div>
    <p class="note">The deploy kit holds the Firestore rules, a Cloud Function for credits, and the steps to put this app on your own domain where Firebase can run.</p>`;
  const on = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
  on('fbKit', () => saveBlob('sfx-forge-firebase-kit.zip', makeZip(fbKit())));
  on('fbTry', async () => { toast('Trying Firebase…'); const ok = await FB.init(true); toast(ok ? 'Firebase connected.' : FB.why); renderFirebasePanel(); });
  on('fbOut', async () => { try { await FB.signOut(); toast('Signed out of Firebase.'); } catch (e) { toast(fbErrorText(e)); } renderFirebasePanel(); });
  const em = $('fbEmail'), pw = $('fbPass');
  if (em) em.oninput = () => { fbForm.email = em.value; };
  if (pw) pw.oninput = () => { fbForm.pass = pw.value; };
  const creds = () => [(em && em.value) || fbForm.email || '', (pw && pw.value) || fbForm.pass || ''];
  const run = async (fn, okMsg) => {
    const [e0, p0] = creds(); fbForm.email = e0; fbForm.pass = p0;
    try { await fn(); fbForm.pass = ''; toast(okMsg); } catch (e) { toast(fbErrorText(e)); }
    renderFirebasePanel();
  };
  on('fbIn', () => { const [e, p] = creds(); run(() => FB.signIn(e.trim(), p), 'Signed in.'); });
  on('fbUp', () => { const [e, p] = creds(); run(() => FB.signUp(e.trim(), p), 'Account created.'); });
  on('fbGoogle', () => run(() => FB.signInGoogle(), 'Signed in with Google.'));
  on('fbReset', () => { const [e] = creds(); if (!e.trim()) { toast('Enter your email first.'); return; } run(() => FB.reset(e.trim()), 'Reset email sent.'); });
}
