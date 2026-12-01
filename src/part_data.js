/* ===================== PLATFORM HELPERS ===================== */
const cu = name => { try { return (window.claude && typeof window.claude.use === 'function') ? Promise.resolve(window.claude.use(name)).catch(() => null) : Promise.resolve(null); } catch (e) { return Promise.resolve(null); } };
const withTimeout = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))]);
const LS = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }, del(k) { try { localStorage.removeItem(k); } catch (e) { } } };
const uid = p => (p || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/* ===================== AUTH ADAPTER =====================
   Providers: 'claude' (viewer's Claude account), 'local' (this browser).
   Firebase: set CONFIG.auth.provider='firebase' + fill CONFIG.auth.firebase,
   then implement FirebaseAuth below — the rest of the app needs no changes.
   Every provider resolves: { id, name, email, isOwner, provider }
========================================================== */
const AUTH = {
  user: null, provider: 'local', ready: false,
  async init() {
    if (typeof FB !== 'undefined' && FB.signedIn()) {
      const u = FB.user;
      this.user = { id: u.uid, name: u.displayName || (u.email || '').split('@')[0] || 'You', email: u.email || '', isOwner: false, provider: 'firebase' };
      this.provider = 'firebase'; this.ready = true; return this.user;
    }
    if (!this.user) {
      const u = await cu('user');
      if (u) {
        let id = null, name = '', isOwner = false;
        try { id = await u.id(); } catch (e) { }
        try { const me = await u.me(); if (me && me.name) name = me.name; } catch (e) { }
        try { isOwner = !!(await Promise.resolve(u.isOwner())); } catch (e) { }
        if (id) { this.user = { id, name: name || 'You', email: '', isOwner, provider: 'claude' }; this.provider = 'claude'; }
      }
    }
    if (!this.user) { const saved = LS.get('sfx.localuser'); if (saved) { this.user = saved; this.provider = 'local'; } }
    this.ready = true; return this.user;
  },
  signInLocal(name) { const u = { id: 'local_' + hashStr(name.toLowerCase()).toString(36), name: name.slice(0, 40), email: '', isOwner: false, provider: 'local' }; LS.set('sfx.localuser', u); this.user = u; this.provider = 'local'; return u; },
  signOut() { if (this.provider === 'local') LS.del('sfx.localuser'); this.user = null; this.provider = 'local'; }
};

/* ===================== STORE ADAPTER =====================
   'cloud'  -> the artifact db, per-viewer private subtree
   'local'  -> localStorage
   Paths: data/users/<id>/account, .../playlists, .../lib/sounds/<sid>
========================================================== */
const STORE = {
  mode: 'local', db: null, id: null, chain: Promise.resolve(),
  async init(userId) {
    this.id = userId || 'guest';
    if (typeof FB !== 'undefined' && FB.signedIn() && FB.uid() === userId) { this.mode = 'firebase'; this.db = null; return this.mode; }
    this.mode = 'local';
    const db = await cu('db');
    if (db && AUTH.provider === 'claude' && userId) {
      try { const probe = await withTimeout(db.doc('data/users/' + userId + '/account').get(), 10000); if (probe) { this.db = db; this.mode = 'cloud'; } } catch (e) { }
    }
    return this.mode;
  },
  lkey(kind, sid) { return 'sfx.' + this.id + '.' + kind + (sid ? '.' + sid : ''); },
  async getDoc(kind) {
    const local = LS.get(this.lkey(kind));
    if (this.mode === 'firebase') {
      try {
        const cloud = await FB.getMeta(kind);
        if (!cloud) { if (local) this.setDoc(kind, local); return local; }
        if (local && (local.updated || 0) > (cloud.updated || 0)) { this.setDoc(kind, local); return local; }
        return cloud;
      } catch (e) { console.warn('fb get', e); return local; }
    }
    if (this.mode === 'cloud') {
      try {
        const s = await this.db.doc('data/users/' + this.id + '/' + kind).get();
        const cloud = s.exists ? s.data() : null;
        if (!cloud) { if (local) this.setDoc(kind, local); return local; }   // first cloud visit: push local up
        if (local && (local.updated || 0) > (cloud.updated || 0)) { this.setDoc(kind, local); return local; }
        return cloud;
      } catch (e) { return local; }
    }
    return local;
  },
  setDoc(kind, body) {
    LS.set(this.lkey(kind), body);
    if (this.mode === 'firebase') { this.chain = this.chain.then(() => FB.setMeta(kind, body)).catch(e => console.warn('fb set', e)); return this.chain; }
    if (this.mode === 'cloud') this.chain = this.chain.then(() => this.db.doc('data/users/' + this.id + '/' + kind).set(body)).catch(e => console.warn('store', e));
    return this.chain;
  },
  localSounds() { return (LS.get(this.lkey('libindex')) || []).map(sid => LS.get(this.lkey('snd', sid))).filter(Boolean); },
  async listSounds() {
    const local = this.localSounds();
    if (this.mode === 'local') return local.sort((a, b) => b.created - a.created);
    let cloud = [];
    try {
      if (this.mode === 'firebase') cloud = (await FB.listSounds()).filter(Boolean);
      else { const q = await this.db.collection('data/users/' + this.id + '/lib/sounds').orderBy('created', 'desc').limit(400).get(); cloud = q.docs.map(d => d.data()).filter(Boolean); }
    }
    catch (e) { console.warn('lib', e); return local.sort((a, b) => b.created - a.created); }
    // merge by id, newest wins; anything only held locally is pushed up
    const by = new Map();
    cloud.forEach(it => it && it.id && by.set(it.id, it));
    local.forEach(it => {
      if (!it || !it.id) return;
      const c = by.get(it.id);
      if (!c) { by.set(it.id, it); this.putSound(it); }
      else if ((it.updated || 0) > (c.updated || 0)) { by.set(it.id, it); this.putSound(it); }
    });
    return [...by.values()].sort((a, b) => b.created - a.created);
  },
  async putSound(item) {
    const idx = LS.get(this.lkey('libindex')) || [];
    if (!idx.includes(item.id)) { idx.unshift(item.id); LS.set(this.lkey('libindex'), idx.slice(0, 400)); }
    LS.set(this.lkey('snd', item.id), item);
    if (this.mode === 'firebase') { this.chain = this.chain.then(() => FB.putSound(item)).catch(e => console.warn('fb put', e)); return this.chain; }
    if (this.mode === 'cloud') this.chain = this.chain.then(() => this.db.collection('data/users/' + this.id + '/lib/sounds').doc(item.id).set(item)).catch(e => console.warn('store', e));
    return this.chain;
  },
  async delSound(sid) {
    const idx = (LS.get(this.lkey('libindex')) || []).filter(x => x !== sid);
    LS.set(this.lkey('libindex'), idx); LS.del(this.lkey('snd', sid));
    if (this.mode === 'firebase') { this.chain = this.chain.then(() => FB.delSound(sid)).catch(e => console.warn('fb del', e)); return this.chain; }
    if (this.mode === 'cloud') this.chain = this.chain.then(() => this.db.collection('data/users/' + this.id + '/lib/sounds').doc(sid).delete()).catch(e => console.warn('store', e));
    return this.chain;
  }
};

/* ===================== UPLOADS (IndexedDB, this browser) ===================== */
const UP = {
  db: null,
  open() {
    if (this.db) return Promise.resolve(this.db);
    return new Promise((res, rej) => {
      let rq; try { rq = indexedDB.open('sfxforge', 1); } catch (e) { return rej(e); }
      rq.onupgradeneeded = () => { const d = rq.result; if (!d.objectStoreNames.contains('files')) d.createObjectStore('files'); };
      rq.onsuccess = () => { this.db = rq.result; res(this.db); }; rq.onerror = () => rej(rq.error);
    });
  },
  async put(id, blob) { const d = await this.open(); return new Promise((res, rej) => { const t = d.transaction('files', 'readwrite'); t.objectStore('files').put(blob, id); t.oncomplete = res; t.onerror = () => rej(t.error); }); },
  async get(id) { const d = await this.open(); return new Promise((res, rej) => { const t = d.transaction('files', 'readonly'), r = t.objectStore('files').get(id); r.onsuccess = () => res(r.result || null); r.onerror = () => rej(r.error); }); },
  async del(id) { try { const d = await this.open(); const t = d.transaction('files', 'readwrite'); t.objectStore('files').delete(id); } catch (e) { } }
};

/* ===================== ACCOUNT & CREDITS ===================== */
const acct = { name: 'Guest', isDev: false, devOn: true, credits: CONFIG.signupCredits, generated: 0, created: 0, signedIn: false, devWhy: '' };
const DEVKEY = 'sfx.devunlock';
async function sha256Hex(s) {
  try { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
  catch (e) { return ''; }
}
async function tryDevPassphrase(phrase) {
  const want = (CONFIG.dev && CONFIG.dev.passHash) || '';
  if (!want) return false;
  const got = await sha256Hex(String(phrase || ''));
  if (got && got === want) { LS.set(DEVKEY, { on: true, at: Date.now() }); return true; }
  return false;
}
function devUnlocked() { const d = LS.get(DEVKEY); return !!(d && d.on); }
function lockDev() { LS.del(DEVKEY); }
/* Works out whether this person is a developer, and why. */
function resolveDev(accountDoc) {
  const D = CONFIG.dev || {}, u = AUTH.user || {};
  if (u.isOwner) { acct.isDev = true; acct.devWhy = 'you own this artifact'; return; }
  if (u.email && (D.emails || []).some(e => e.toLowerCase() === String(u.email).toLowerCase())) { acct.isDev = true; acct.devWhy = 'your email is in the developer list'; return; }
  if (u.id && (D.uids || []).includes(u.id)) { acct.isDev = true; acct.devWhy = 'your user id is in the developer list'; return; }
  if (accountDoc && accountDoc.dev === true) { acct.isDev = true; acct.devWhy = 'the dev flag is set on your account'; return; }
  if (devUnlocked()) { acct.isDev = true; acct.devWhy = 'unlocked with the passphrase on this device'; return; }
  acct.isDev = false; acct.devWhy = '';
}
function unlimited() { return CONFIG.devUnlimited && acct.isDev && acct.devOn; }
function canSpend(n) { return unlimited() || acct.credits >= n; }
function persistAccount() { const b = { credits: acct.credits, generated: acct.generated, devOn: acct.devOn, name: acct.name, created: acct.created || Date.now(), updated: Date.now() }; if (acct.devFlag) b.dev = true; STORE.setDoc('account', b); }
function spend(n) {
  if (unlimited()) { acct.generated += n; persistAccount(); renderAccount(); return true; }
  if (acct.credits < n) { toast(`Not enough credits — this needs ${n}, you have ${acct.credits}.`); openModal('priceModal'); return false; }
  acct.credits -= n; acct.generated += n; persistAccount(); renderAccount(); return true;
}
function refund(n) { if (!unlimited()) acct.credits += n; acct.generated = Math.max(0, acct.generated - n); persistAccount(); renderAccount(); }

/* ===================== LIBRARY ===================== */
const LIB = { items: [], playlists: [], loaded: false };
function libItemFromVariant(v, prompt) {
  return {
    id: v.libId || uid('snd'), created: Date.now(), updated: Date.now(),
    name: v.name || 'sound', prompt: prompt || v.prompt || '', refined: v.refined || '',
    notes: v.notes || '', ai: !!v.ai, kind: v.kind || 'synth', kit: v.kit || '',
    src: v.src, rack: v.rack, graph: v.graph || null, layerMix: v.layerMix || null, macros: v.macros || null, labels: v.labels || [],
    sampleId: v.sampleId || null, sampleName: v.sampleName || '',
    fav: !!v.fav, playlists: v.playlists || [], tags: v.tags || [],
    an: v.snd ? { effectiveMs: analyze(v.snd).effectiveMs } : null
  };
}
function variantFromLibItem(it) {
  const v = { kind: it.kind, name: it.name, prompt: it.prompt, refined: it.refined, notes: it.notes, ai: it.ai, kit: it.kit, libId: it.id, fav: it.fav, playlists: it.playlists || [], labels: it.labels || [], rack: upgradeRack(it.rack), graph: it.graph, layerMix: it.layerMix, macros: it.macros || emptyMacros(), src: it.src, sampleId: it.sampleId, sampleName: it.sampleName };
  if (it.kind === 'sample') return v;
  const s = it.src || {};
  if (s.kind === 'ai' && s.design) { const d = designToVariant(s.design, s.seed); Object.assign(v, { voices: d.voices, labels: v.labels.length ? v.labels : d.labels, seed: s.seed, design: s.design, target: d.target }); }
  else if (s.kind === 'instant') { const d = instantVariant(s.text, s.seedOff); Object.assign(v, { voices: d.voices, labels: v.labels.length ? v.labels : d.labels, seed: d.seed, interp: d.interp }); }
  else if (s.kind === 'voices') { Object.assign(v, { voices: s.voices, labels: v.labels.length ? v.labels : (s.labels || []), seed: s.seed }); }
  else return null;
  return v;
}
async function libLoad() {
  const [items, pl] = await Promise.all([STORE.listSounds(), STORE.getDoc('playlists')]);
  LIB.items = items || []; LIB.playlists = (pl && pl.list) || []; LIB.loaded = true;
}
function libSave(v, prompt) {
  const it = libItemFromVariant(v, prompt); v.libId = it.id;
  const i = LIB.items.findIndex(x => x.id === it.id);
  if (i >= 0) { it.created = LIB.items[i].created; LIB.items[i] = it; } else LIB.items.unshift(it);
  STORE.putSound(it); return it;
}
function libUpdate(id, patch) {
  const i = LIB.items.findIndex(x => x.id === id); if (i < 0) return null;
  const it = Object.assign(LIB.items[i], patch, { updated: Date.now() });
  STORE.putSound(it); return it;
}
function libDelete(id) { const it = LIB.items.find(x => x.id === id); LIB.items = LIB.items.filter(x => x.id !== id); if (it && it.sampleId) UP.del(it.sampleId); STORE.delSound(id); }
function savePlaylists() { STORE.setDoc('playlists', { list: LIB.playlists, updated: Date.now() }); }
function playlistCreate(name) { const p = { id: uid('pl'), name: name.slice(0, 40), created: Date.now() }; LIB.playlists.push(p); savePlaylists(); return p; }
function playlistDelete(pid) { LIB.playlists = LIB.playlists.filter(p => p.id !== pid); LIB.items.forEach(it => { if (it.playlists && it.playlists.includes(pid)) libUpdate(it.id, { playlists: it.playlists.filter(x => x !== pid) }); }); savePlaylists(); }
