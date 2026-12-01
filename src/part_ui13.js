/* ===================== WAV ===================== */
function encodeWav(L, R, bits, mono, loop) {
  const ch = mono ? 1 : 2, n = L.length, bps = bits / 8, fmt = bits === 32 ? 3 : 1;
  const dataLen = n * ch * bps, smplLen = loop ? 68 : 0;          // 8 header + 60 body
  const buf = new ArrayBuffer(44 + dataLen + smplLen), dv = new DataView(buf);
  const ws = (o, s2) => { for (let i = 0; i < s2.length; i++) dv.setUint8(o + i, s2.charCodeAt(i)); };
  ws(0, 'RIFF'); dv.setUint32(4, 36 + dataLen + smplLen, true); ws(8, 'WAVE'); ws(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, fmt, true); dv.setUint16(22, ch, true);
  dv.setUint32(24, SR, true); dv.setUint32(28, SR * ch * bps, true); dv.setUint16(32, ch * bps, true); dv.setUint16(34, bits, true); ws(36, 'data'); dv.setUint32(40, dataLen, true);
  let o = 44;
  const put = v => { v = clamp(v, -1, 1); if (bits === 16) { dv.setInt16(o, Math.round(v * 32767), true); o += 2; } else if (bits === 24) { let x = Math.round(v * 8388607); if (x < 0) x += 16777216; dv.setUint8(o, x & 255); dv.setUint8(o + 1, (x >> 8) & 255); dv.setUint8(o + 2, (x >> 16) & 255); o += 3; } else { dv.setFloat32(o, v, true); o += 4; } };
  const dith = bits === 16 ? 1 / 32768 : bits === 24 ? 1 / 8388608 : 0; let rs = 12345;
  const rnd = () => { rs = (rs * 1664525 + 1013904223) >>> 0; return rs / 4294967296; };
  for (let i = 0; i < n; i++) { const d = dith ? (rnd() - rnd()) * dith : 0; if (mono) put((L[i] + R[i]) * 0.5 + d); else { put(L[i] + d); put(R[i] + (dith ? (rnd() - rnd()) * dith : 0)); } }
  if (loop) {                                                      // smpl chunk: one forward loop over the whole file
    ws(o, 'smpl'); dv.setUint32(o + 4, 60, true);
    dv.setUint32(o + 8, 0, true); dv.setUint32(o + 12, 0, true);
    dv.setUint32(o + 16, Math.round(1e9 / SR), true);              // sample period, ns
    dv.setUint32(o + 20, 60, true); dv.setUint32(o + 24, 0, true); // MIDI unity note, pitch fraction
    dv.setUint32(o + 28, 0, true); dv.setUint32(o + 32, 0, true);  // SMPTE format, offset
    dv.setUint32(o + 36, 1, true); dv.setUint32(o + 40, 0, true);  // one loop, no extra data
    dv.setUint32(o + 44, 0, true); dv.setUint32(o + 48, 0, true);  // id, type = forward
    dv.setUint32(o + 52, 0, true); dv.setUint32(o + 56, n - 1, true);
    dv.setUint32(o + 60, 0, true); dv.setUint32(o + 64, 0, true);  // fraction, play count = infinite
  }
  return new Uint8Array(buf);
}

/* ===================== SETTINGS ===================== */
const SETTINGS = Object.assign({ engine: 'ai', sr: 48000, bits: 24, mono: false, tier: 'default', kit: '', loud: 'peak', lufs: -16, autofix: true, style: 'balanced' }, LS.get('sfx.settings.v13') || {});
setSR(SETTINGS.sr);
const saveSettings = () => LS.set('sfx.settings.v13', SETTINGS);
const fmtLabel = () => `${SETTINGS.sr === 44100 ? '44.1' : SETTINGS.sr / 1000} kHz · ${SETTINGS.bits === 32 ? '32f' : SETTINGS.bits + '-bit'} · ${SETTINGS.mono ? 'mono' : 'stereo'}`;
function applyLoudness(rack) { if (SETTINGS.loud === 'lufs') { rack.out.mode = 'lufs'; rack.out.lufs = SETTINGS.lufs; rack.out.limiter = true; } else if (rack.out.mode === 'lufs') rack.out.mode = 'peak'; return rack; }

/* ===================== AUDIO ===================== */
let actx = null, curSrc = null, curStop = null;
function getCtx() { if (!actx) { const C = window.AudioContext || window.webkitAudioContext; actx = new C(); } if (actx.state === 'suspended') actx.resume().catch(() => { }); return actx; }
function play(snd, onProg, onEnd) {
  try {
    const c = getCtx(); stopAll();
    const b = c.createBuffer(2, snd.L.length, SR); b.getChannelData(0).set(snd.L); b.getChannelData(1).set(snd.R);
    const src = c.createBufferSource(); src.buffer = b; src.connect(c.destination);
    const t0 = c.currentTime; src.start(); curSrc = src; let raf;
    const tick = () => { const p = (c.currentTime - t0) / snd.dur; if (p < 1 && curSrc === src) { onProg && onProg(p); raf = requestAnimationFrame(tick); } };
    tick();
    curStop = () => { cancelAnimationFrame(raf); onEnd && onEnd(); };
    src.onended = () => { if (curSrc === src) { curSrc = null; const s = curStop; curStop = null; s && s(); } };
  } catch (e) { toast('Audio playback was blocked — tap again.'); }
}
function stopAll() { if (curSrc) { try { curSrc.stop(); } catch (e) { } curSrc = null; } if (curStop) { const s = curStop; curStop = null; s(); } }
function drawWave(cv, snd, prog) {
  const dpr = window.devicePixelRatio || 1, w = cv.clientWidth || 600, h = cv.clientHeight || 78;
  if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv._peaks = null; }
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  const n = snd.L.length, step = n / w, mid = h / 2;
  if (!cv._peaks || cv._peaks.src !== snd) { const pk = new Float32Array(Math.ceil(w)); for (let x = 0; x < w; x++) { let m = 0; const a = Math.floor(x * step), b = Math.min(n, Math.floor((x + 1) * step) + 1); for (let i = a; i < b; i++) { const v = Math.abs(snd.L[i] + snd.R[i]) * 0.5; if (v > m) m = v; } pk[x] = m; } cv._peaks = { src: snd, pk }; }
  const pk = cv._peaks.pk;
  g.strokeStyle = 'rgba(255,255,255,.06)'; g.beginPath(); g.moveTo(0, mid); g.lineTo(w, mid); g.stroke();
  const grad = g.createLinearGradient(0, 0, w, 0); grad.addColorStop(0, '#8b6cff'); grad.addColorStop(1, '#2fd6f0');
  for (let x = 0; x < w; x++) { const a = Math.max(1, Math.sqrt(pk[x]) * (h * 0.46)); const played = prog != null && x / w <= prog; g.fillStyle = played ? '#ffffff' : grad; g.globalAlpha = prog != null && !played ? 0.85 : 1; g.fillRect(x, mid - a, 1, a * 2); }
  g.globalAlpha = 1;
}

/* ===================== DOWNLOADS ===================== */
let dlNs = null;
async function saveBlob(filename, blob, direct) {
  if (dlNs) { try { await dlNs.save({ filename, data: blob }); toast('Saved ' + filename); return; } catch (e) { if (e && e.code === 'declined') return; if (e && e.code === 'rate_limited') { toast('A save prompt is already open.'); return; } } }
  try { const a = document.createElement('a'); const b = direct ? direct.blob : blob; a.href = URL.createObjectURL(b); a.download = direct ? direct.name : filename; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); }
  catch (e) { toast('Downloads are not available in this view.'); }
}
const wavOf = snd => encodeWav(snd.L, snd.R, SETTINGS.bits, SETTINGS.mono, !!snd.loop);
function downloadOne(v) { const wav = wavOf(v.snd), nm = v.name || 'sound'; saveBlob(nm + '.zip', makeZip([{ name: nm + '.wav', data: wav }]), { name: nm + '.wav', blob: new Blob([wav], { type: 'audio/wav' }) }); }
function downloadSet(list, zipName, manifest) {
  const files = [], seen = {};
  list.forEach(x => { let nm = x.name; if (seen[nm]) nm += '_' + (++seen[nm]); else seen[nm] = 1; files.push({ name: nm + '.wav', data: wavOf(x.snd) }); });
  if (manifest) files.push({ name: 'manifest.json', data: new TextEncoder().encode(JSON.stringify(manifest, null, 2)) });
  saveBlob(zipName + '.zip', makeZip(files));
}

/* ===================== UI HELPERS ===================== */
const $ = id => document.getElementById(id);
let toastT; function toast(m) { const t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 3000); }
function openModal(id) { $(id).classList.add('open'); }
function closeModal(id) { $(id).classList.remove('open'); }
document.addEventListener('click', e => { const m = e.target.closest('.modal-bg'); if (m && (e.target === m || e.target.hasAttribute('data-close'))) m.classList.remove('open'); });
function section(title, opts) {
  opts = opts || {};
  const el = document.createElement('div'); el.className = 'sect' + (opts.open ? ' open' : '') + (opts.flat ? ' flat' : '');
  el.innerHTML = `<button class="secthd"><span class="chev">▸</span><span class="st">${esc(title)}</span><span class="sinfo"></span></button><div class="sectbd"></div>`;
  const body = el.querySelector('.sectbd');
  el.querySelector('.secthd').onclick = () => { el.classList.toggle('open'); if (opts.onOpen && el.classList.contains('open')) opts.onOpen(); };
  return { el, body, info: el.querySelector('.sinfo'), open: () => el.classList.add('open') };
}
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ===================== AI PLUMBING ===================== */
let sampleNs = null, aiDead = false, aiReady = false, aiLastCode = '';
let sampleLimits = null, aiNoJson = false, aiNoTier = false, capsAllNull = false;
// only these mean "never going to work in this view"; everything else may be retried
const AI_DEAD = ['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled'];
const aiOn = () => SETTINGS.engine === 'ai' && sampleNs && !aiDead;

async function aiProbeLimits() {
  if (!sampleNs || typeof sampleNs.limits !== 'function') return null;
  try { sampleLimits = await sampleNs.limits(); } catch (e) { sampleLimits = null; }
  return sampleLimits;
}
function tierOpt() {
  if (aiNoTier) return {};
  const t = SETTINGS.tier;
  if (sampleLimits && Array.isArray(sampleLimits.modelTiers) && sampleLimits.modelTiers.indexOf(t) < 0) return {};
  return { modelTier: t };
}
/* Claude may wrap JSON in prose or a code fence; read it tolerantly. */
function parseLooseJson(text) {
  if (!text) return null;
  const t = String(text).trim();
  const tryIt = x => { try { return JSON.parse(x); } catch (e) { return null; } };
  let v = tryIt(t); if (v && typeof v === 'object') return v;
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) { v = tryIt(fence[1].trim()); if (v && typeof v === 'object') return v; }
  const o1 = t.indexOf('{'), o2 = t.lastIndexOf('}');
  if (o1 >= 0 && o2 > o1) { v = tryIt(t.slice(o1, o2 + 1)); if (v && typeof v === 'object') return v; }
  const a1 = t.indexOf('['), a2 = t.lastIndexOf(']');
  if (a1 >= 0 && a2 > a1) { v = tryIt(t.slice(a1, a2 + 1)); if (v && typeof v === 'object') return v; }
  return null;
}
/* One call that survives a viewer without .json and a viewer that refuses modelTier. */
async function aiJson(prompt, signal, onLen) {
  if (!sampleNs) throw { code: 'not_granted', message: 'The AI designer is not available in this view.' };
  const base = { signal: signal, cache: false, onText: u => { if (onLen) onLen(u.text.length); } };
  const attempt = async (viaJson, withTier) => {
    const opts = Object.assign({}, base, withTier ? tierOpt() : {});
    if (viaJson) return await sampleNs.json(prompt, opts);
    const r = await sampleNs(prompt, opts);
    const v = parseLooseJson(r && r.text);
    if (!v) throw { code: 'invalid_json', message: 'the reply held no JSON', text: r && r.text };
    return v;
  };
  const canJson = () => !aiNoJson && typeof sampleNs.json === 'function';
  try { return await attempt(canJson(), true); }
  catch (e) {
    const c = e && e.code;
    if (c === 'cancelled') throw e;
    if ((c === 'capability_removed' || c === 'transform_error') && canJson()) { aiNoJson = true; console.warn('sample.json unusable here, falling back to text'); return await attempt(false, true); }
    if (c === 'invalid_request') { aiNoTier = true; console.warn('options refused, retrying without modelTier'); return await attempt(canJson(), false); }
    throw e;
  }
}

async function aiDesigns(prompt, n, signal, onLen) {
  const res = await aiJson(prompt, signal, onLen);
  const ds = res && Array.isArray(res.designs) ? res.designs : Array.isArray(res) ? res : (res && res.layers ? [res] : []);
  if (!ds.length) throw { code: 'empty_design' };
  return ds.slice(0, n);
}

/* ---- live diagnostic: says exactly what is wrong, in words ---- */
async function aiDiagnose(log) {
  const L = [], say = x => { L.push(x); if (log) log(x); };
  say('SFX Forge ' + CONFIG.version + ' diagnostic');
  say('page: ' + location.href.slice(0, 90));
  const hasClaude = !!(window.claude && typeof window.claude.use === 'function');
  say('window.claude.use: ' + (hasClaude ? 'present' : 'ABSENT'));
  if (!hasClaude) {
    say('> This page is not running inside the Claude viewer, so the AI designer');
    say('> cannot work here. Only the Instant engine is available.');
    return L.join('\n');
  }
  const [smp, dl] = await Promise.all([cu('sample'), cu('downloads')]);
  say('use("sample"): ' + (smp ? 'resolved' : 'null'));
  say('use("downloads"): ' + (dl ? 'resolved' : 'null'));
  if (!smp && !dl) {
    capsAllNull = true;
    say('> Every capability came back null. That happens when the published page');
    say('> is opened on its own URL instead of through the Claude conversation.');
    say('> Open the artifact from the chat and try again.');
    return L.join('\n');
  }
  if (!smp) { say('> sample is null but downloads works, so the capability was declined or is off for this account.'); return L.join('\n'); }
  sampleNs = smp;
  say('typeof sample: ' + typeof smp + ' | .json: ' + typeof smp.json + ' | .limits: ' + typeof smp.limits);
  try { const lim = await smp.limits(); sampleLimits = lim; say('limits: ' + JSON.stringify(lim)); }
  catch (e) { say('limits threw: ' + ((e && e.code) || e)); }
  const probe = 'Reply with only this JSON and nothing else: {"ok":true}';
  try {
    const t0 = Date.now(); const r = await smp(probe, { cache: false });
    say('plain call: OK in ' + (Date.now() - t0) + ' ms -> ' + String(r && r.text).slice(0, 48).replace(/\n/g, ' '));
  } catch (e) { say('plain call FAILED: ' + ((e && e.code) || '?') + ' — ' + String((e && e.message) || '').slice(0, 90)); }
  if (typeof smp.json === 'function') {
    try { const j = await smp.json(probe, { cache: false }); say('json call: OK -> ' + JSON.stringify(j).slice(0, 48)); }
    catch (e) { say('json call FAILED: ' + ((e && e.code) || '?') + ' — ' + String((e && e.message) || '').slice(0, 90)); }
  } else say('json call: skipped, .json is not a function here');
  try {
    const t1 = Date.now();
    const d = await aiJson(aiPrompt('short soft click', 1, ''), null, null);
    const n = d && Array.isArray(d.designs) ? d.designs.length : 0;
    say('full design call: OK in ' + (Date.now() - t1) + ' ms, designs: ' + n);
    if (n) { const v = designToVariant(d.designs[0], 1); say('design parsed: ' + v.voices.length + ' voices, types ' + [...new Set(v.voices.map(x => x.type))].join('/')); }
  } catch (e) { say('full design call FAILED: ' + ((e && e.code) || '?') + ' — ' + String((e && e.message) || '').slice(0, 120)); }
  say('state: engine=' + SETTINGS.engine + ' tier=' + SETTINGS.tier + ' noJson=' + aiNoJson + ' noTier=' + aiNoTier + ' dead=' + aiDead + ' last=' + (aiLastCode || '-'));
  return L.join('\n');
}

function aiErrorText(e) {
  const c = e && e.code;
  if (c === 'cancelled') return 'Stopped.';
  if (c === 'rate_limited') return 'The AI designer is busy or you hit a usage limit — try again in a moment.';
  if (c === 'session_expired') return 'Please sign in to Claude again to use the AI designer.';
  if (c === 'invalid_json' || c === 'empty_design') return 'The designer returned an unusable recipe — please try again.';
  if (c === 'refused') return 'The designer declined that request — try rewording it.';
  if (c === 'not_granted') return 'The AI designer was not allowed for this page. Run Diagnose in Settings.';
  if (AI_DEAD.indexOf(c) >= 0) return 'The AI designer is not available in this view — the Instant engine was used.';
  return 'The AI designer had a problem (' + (c || 'unknown') + '). Run Diagnose in Settings.';
}
let busyCtl = null;
function setBusy(on, msg) {
  document.querySelectorAll('.genbtn').forEach(b => b.disabled = on);
  $('stopBtn').style.display = on ? '' : 'none';
  if (on) { $('interp').innerHTML = '<span class="pulse"></span><span id="busyMsg"></span>'; $('busyMsg').textContent = msg || 'Designing…'; }
  else updateInterp();
}
const busyMsg = m => { const el = $('busyMsg'); if (el) el.textContent = m; };
async function runAI(cost, label, fn) {
  if (!spend(cost)) return null;
  getCtx();
  busyCtl = new AbortController(); const ctl = busyCtl;
  setBusy(true, aiOn() ? label + ' — the designer is thinking (usually 10–40 s)…' : 'Rendering…');
  await new Promise(r => setTimeout(r, 30));
  try { return await fn(len => busyMsg(label + ` — writing recipe (${len} chars)…`), ctl.signal); }
  catch (e) { refund(cost); aiLastCode = (e && e.code) || 'error'; if (e && AI_DEAD.indexOf(e.code) >= 0) { aiDead = true; updateEngineUI(); } toast(aiErrorText(e)); console.warn(e); return null; }
  finally { busyCtl = null; setBusy(false); }
}
/* listen & fix: render, measure, correct once if the result misses the design's own target */
async function renderChecked(design, seed, prompt, onLen, signal, allowFix) {
  let v = renderVariant(applyKit(designToVariant(design, seed)));
  if (!allowFix || !SETTINGS.autofix || !v.target || !aiOn()) return v;
  const a = analyze(v.snd), t = v.target, probs = [];
  if (t.durationMs > 20 && Math.abs(a.effectiveMs - t.durationMs) / t.durationMs > 0.4) probs.push(`target ${t.durationMs} ms but rendered ${a.effectiveMs} ms`);
  if (t.centroidHz > 100 && a.centroidHz > 50 && Math.abs(Math.log2(a.centroidHz / t.centroidHz)) > 0.85) probs.push(`target brightness ${t.centroidHz} Hz but rendered ${a.centroidHz} Hz`);
  if (a.peakDb < -40) probs.push('the result is almost silent');
  if (!probs.length) return v;
  busyMsg('Checking the result — correcting ' + probs.length + ' issue' + (probs.length > 1 ? 's' : '') + '…');
  try {
    const ds = await aiDesigns(fixPrompt(design, prompt, probs), 1, signal, onLen);
    const v2 = renderVariant(applyKit(designToVariant(ds[0], seed)));
    const a2 = analyze(v2.snd);
    if (a2.peakDb > -40) { v2.fixed = true; return v2; }
  } catch (e) { if (e && e.code === 'cancelled') throw e; console.warn('fix failed', e); }
  return v;
}
const applyKit = v => { v.kit = SETTINGS.kit; applyLoudness(v.rack); return v; };
async function makeVariants(text, n, startOff, onLen, signal) {
  if (!aiOn()) { const out = []; for (let i = 0; i < n; i++) out.push(renderVariant(applyKit(Object.assign(instantVariant(text, (startOff || 0) + i), { prompt: text })))); return out; }
  const ds = await aiDesigns(aiPrompt(text, n, SETTINGS.kit), n, signal, onLen);
  const out = [];
  for (let i = 0; i < ds.length; i++) {
    try { const v = await renderChecked(ds[i], (hashStr(text) + (startOff || 0) + i * 7919) >>> 0, text, onLen, signal, n === 1); v.prompt = text; out.push(v); }
    catch (e) { if (e && e.code === 'cancelled') throw e; console.warn('bad design', e); }
  }
  if (!out.length) throw { code: 'empty_design' };
  return out;
}

/* ===================== CURVE EDITOR ===================== */
const LANES = { vol: { name: 'Volume', min: 0, max: 1.5, def: 1, fmt: v => Math.round(v * 100) + '%', col: '#8b6cff' }, pitch: { name: 'Pitch', min: -24, max: 24, def: 0, fmt: v => (v > 0 ? '+' : '') + v.toFixed(1) + ' st', col: '#2fd6f0' }, bright: { name: 'Brightness', min: 0, max: 1, def: 1, fmt: v => Math.round(v * 100) + '%', col: '#ffb547' } };
function emptyGraph() { return { on: false, vol: [], pitch: [], bright: [] }; }
function buildCurveEditor(host, getV, onChange, onCommit) {
  host.innerHTML = '';
  let lane = 'vol';
  const bar = document.createElement('div'); bar.className = 'seg'; host.appendChild(bar);
  Object.keys(LANES).forEach(k => { const b = document.createElement('button'); b.textContent = LANES[k].name; b.onclick = () => { lane = k; sync(); }; b.dataset.l = k; bar.appendChild(b); });
  const cv = document.createElement('canvas'); cv.className = 'curve'; host.appendChild(cv);
  const row = document.createElement('div'); row.className = 'crow';
  row.innerHTML = `<span class="dimtxt">Tap to add a point · drag to move · double-tap a point to remove</span>`;
  const clr = document.createElement('button'); clr.className = 'btn sm ghost'; clr.textContent = 'Clear lane';
  clr.onclick = () => { getV().graph[lane] = []; const g = getV().graph; g.on = ['vol', 'pitch', 'bright'].some(k => g[k].length); draw(); onChange(); onCommit(); };
  row.appendChild(clr); host.appendChild(row);
  const draw = () => {
    const g = getV().graph || emptyGraph(), dpr = window.devicePixelRatio || 1, w = cv.clientWidth || 300, h = 150;
    cv.width = w * dpr; cv.height = h * dpr; const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
    const snd = getV().snd;
    if (snd) { const n = snd.L.length, step = n / w; c.fillStyle = 'rgba(255,255,255,.07)'; for (let x = 0; x < w; x++) { let m = 0; for (let i = Math.floor(x * step); i < Math.min(n, (x + 1) * step); i += 3) m = Math.max(m, Math.abs(snd.L[i])); const a = Math.sqrt(m) * h * 0.46; c.fillRect(x, h / 2 - a, 1, a * 2); } }
    const L = LANES[lane], y = v => h - ((v - L.min) / (L.max - L.min)) * h;
    c.strokeStyle = 'rgba(255,255,255,.12)'; c.setLineDash([3, 4]); c.beginPath(); c.moveTo(0, y(L.def)); c.lineTo(w, y(L.def)); c.stroke(); c.setLineDash([]);
    const pts = g[lane] || [];
    if (pts.length) {
      c.strokeStyle = L.col; c.lineWidth = 2; c.beginPath(); c.moveTo(0, y(pts[0][1]));
      pts.forEach(p => c.lineTo(p[0] * w, y(p[1]))); c.lineTo(w, y(pts[pts.length - 1][1])); c.stroke();
      c.fillStyle = L.col; pts.forEach(p => { c.beginPath(); c.arc(p[0] * w, y(p[1]), 5, 0, TAU); c.fill(); });
    } else { c.fillStyle = 'rgba(255,255,255,.3)'; c.font = '13px sans-serif'; c.textAlign = 'center'; c.fillText('Tap to draw a ' + L.name.toLowerCase() + ' curve', w / 2, h / 2 - 10); c.textAlign = 'start'; }
    bar.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.l === lane));
  };
  let drag = -1, lastTap = 0;
  const pos = e => { const r = cv.getBoundingClientRect(), t = e.touches ? e.touches[0] : e; return [clamp((t.clientX - r.left) / r.width, 0, 1), clamp((t.clientY - r.top) / r.height, 0, 1)]; };
  const start = e => {
    e.preventDefault(); const v = getV(); if (!v.graph) v.graph = emptyGraph();
    const g = v.graph, L = LANES[lane], [px, py] = pos(e), val = L.min + (1 - py) * (L.max - L.min);
    const pts = g[lane]; let hit = -1;
    pts.forEach((p, i) => { if (Math.abs(p[0] - px) < 0.045 && Math.abs((L.max - p[1]) / (L.max - L.min) - py) < 0.09) hit = i; });
    const now = Date.now();
    if (hit >= 0 && now - lastTap < 350) { pts.splice(hit, 1); lastTap = 0; g.on = ['vol', 'pitch', 'bright'].some(k => g[k].length); draw(); onChange(); onCommit(); return; }
    lastTap = now;
    if (hit < 0) { pts.push([px, +val.toFixed(2)]); pts.sort((a, b) => a[0] - b[0]); hit = pts.findIndex(p => p[0] === px); g.on = true; }
    drag = hit; draw(); onChange();
  };
  const move = e => { if (drag < 0) return; e.preventDefault(); const g = getV().graph, L = LANES[lane], [px, py] = pos(e); const p = g[lane][drag]; if (!p) return; p[0] = px; p[1] = +(L.min + (1 - py) * (L.max - L.min)).toFixed(2); g[lane].sort((a, b) => a[0] - b[0]); drag = g[lane].indexOf(p); draw(); onChange(); };
  const end = () => { if (drag >= 0) { drag = -1; onCommit(); } };
  cv.addEventListener('mousedown', start); cv.addEventListener('touchstart', start, { passive: false });
  window.addEventListener('mousemove', move); cv.addEventListener('touchmove', move, { passive: false });
  window.addEventListener('mouseup', end); cv.addEventListener('touchend', end);
  const sync = draw;
  return sync;
}

/* ===================== EFFECTS RACK UI ===================== */
const fSign = v => (v > 0 ? '+' : '') + Math.round(v * 100) + '%';
const fPct = v => Math.round(v * 100) + '%', fdB = v => (v > 0 ? '+' : '') + (+v).toFixed(1) + ' dB', fHz = v => v >= 1000 ? (v / 1000).toFixed(v >= 10000 ? 0 : 1) + ' kHz' : Math.round(v) + ' Hz', fRate = v => (+v).toFixed(2) + ' Hz', fMs = v => Math.round(v * 1000) + ' ms';
const RACK_UI = [
  { k: 'speed', n: 'Speed', g: 'Time', p: [['rate', 'Speed', 0.25, 4, 0.01, v => '×' + (+v).toFixed(2)], ['keepPitch', 'Keep pitch', 'bool']] },
  { k: 'pitch', n: 'Pitch shifter', g: 'Time', p: [['semis', 'Semitones', -24, 24, 1, v => (v > 0 ? '+' : '') + v + ' st'], ['cents', 'Fine', -100, 100, 1, v => (v > 0 ? '+' : '') + v + ' ¢'], ['mix', 'Mix', 0, 1, 0.01, fPct]] },
  { k: 'harm', n: 'Harmonizer', g: 'Time', p: [['v1', 'Voice 1', -24, 24, 1, v => (v > 0 ? '+' : '') + v + ' st'], ['v2', 'Voice 2', -24, 24, 1, v => (v > 0 ? '+' : '') + v + ' st'], ['mix', 'Mix', 0, 1, 0.01, fPct], ['spread', 'Spread', 0, 0.08, 0.002, fMs]] },
  { k: 'doubler', n: 'Doubler', g: 'Time', p: [['detune', 'Detune', 0, 40, 1, v => v + ' ¢'], ['delay', 'Delay', 0.004, 0.06, 0.001, fMs], ['width', 'Width', 0, 1, 0.01, fPct], ['mix', 'Mix', 0, 1, 0.01, fPct]] },
  { k: 'eq', n: 'EQ', g: 'Tone', p: [['lowCut', 'Low cut', 20, 5000, 0, fHz, 'log'], ['highCut', 'High cut', 200, 20000, 0, fHz, 'log'], ['low', 'Low shelf', -18, 18, 0.5, fdB], ['high', 'High shelf', -18, 18, 0.5, fdB]] },
  { k: 'sub', n: 'Sub bass', g: 'Tone', p: [['amount', 'Sub amount', 0, 1, 0.01, fPct], ['freq', 'Sub pitch', 25, 120, 1, v => Math.round(v) + ' Hz'], ['drop', 'Pitch drop', 0, 1, 0.01, fPct], ['tight', 'Tighten (low cut)', 10, 80, 1, v => Math.round(v) + ' Hz']] },
  { k: 'drive', n: 'Distortion', g: 'Tone', p: [['amount', 'Drive', 0, 1, 0.01, fPct], ['mix', 'Mix', 0, 1, 0.01, fPct]] },
  { k: 'crush', n: 'Bitcrusher', g: 'Tone', p: [['bits', 'Bit depth', 2, 16, 1, v => v + '-bit'], ['down', 'Downsample', 1, 32, 1, v => '÷' + v]] },
  { k: 'trans', n: 'Transient shaper', g: 'Dynamics', p: [['attack', 'Attack', -1, 1, 0.02, fSign], ['punch', 'Punch', -1, 1, 0.02, fSign], ['decay', 'Decay', -1, 1, 0.02, fSign], ['sustain', 'Sustain', -1, 1, 0.02, fSign], ['release', 'Release', -1, 1, 0.02, fSign]] },
  { k: 'comp', n: 'Compressor', g: 'Dynamics', p: [['thresh', 'Threshold', -50, 0, 1, fdB], ['ratio', 'Ratio', 1, 20, 0.5, v => v + ':1']] },
  { k: 'chorus', n: 'Chorus', g: 'Mod', p: [['rate', 'Rate', 0.05, 8, 0.05, fRate], ['depth', 'Depth', 0, 1, 0.01, fPct], ['mix', 'Mix', 0, 1, 0.01, fPct]] },
  { k: 'flanger', n: 'Flanger', g: 'Mod', p: [['rate', 'Rate', 0.02, 8, 0.01, fRate], ['depth', 'Depth', 0, 1, 0.01, fPct], ['fb', 'Feedback', 0, 0.92, 0.01, fPct], ['mix', 'Mix', 0, 1, 0.01, fPct]] },
  { k: 'phaser', n: 'Phaser', g: 'Mod', p: [['rate', 'Rate', 0.02, 10, 0.01, fRate], ['depth', 'Depth', 0, 1, 0.01, fPct], ['fb', 'Feedback', 0, 0.9, 0.01, fPct], ['stages', 'Stages', 2, 12, 2, v => v], ['mix', 'Mix', 0, 1, 0.01, fPct]] },
  { k: 'tremolo', n: 'Tremolo', g: 'Mod', p: [['rate', 'Rate', 0.2, 40, 0.1, fRate], ['depth', 'Depth', 0, 1, 0.01, fPct]] },
  { k: 'doppler', n: 'Doppler', g: 'Space', p: [['mode', 'Motion', 'enum', ['pass', 'approach', 'recede'], ['Pass', 'Towards', 'Away']], ['speed', 'Speed', 2, 200, 1, v => Math.round(v) + ' m/s'], ['distance', 'Distance', 0.5, 50, 0.5, v => v + ' m'], ['amount', 'Amount', 0, 1, 0.01, fPct]] },
  { k: 'delay', n: 'Delay', g: 'Space', p: [['time', 'Time', 0.005, 1.5, 0.005, fMs], ['fb', 'Feedback', 0, 0.9, 0.01, fPct], ['mix', 'Mix', 0, 1, 0.01, fPct], ['pp', 'Ping-pong', 'bool']] },
  { k: 'reverb', n: 'Reverb', g: 'Space', p: [['size', 'Size', 0, 1, 0.01, fPct], ['damp', 'Damping', 0, 1, 0.01, fPct], ['pre', 'Pre-delay', 0, 0.2, 0.001, fMs], ['mix', 'Mix', 0, 1, 0.01, fPct]] },
  { k: 'width', n: 'Stereo width', g: 'Space', p: [['amount', 'Width', 0, 2, 0.01, fPct]] },
  { k: 'loop', n: 'Seamless loop', g: 'Shape', p: [['cross', 'Crossfade', 20, 800, 10, v => Math.round(v) + ' ms'], ['len', 'Loop length', 0, 6, 0.1, v => v > 0 ? (+v).toFixed(1) + ' s' : 'auto'], ['flat', 'Level out', 0, 1, 0.05, fPct]] },
  { k: 'reverse', n: 'Reverse', g: 'Shape', p: [] },
  { k: 'fade', n: 'Fades', g: 'Shape', p: [['in', 'Fade in', 0, 1000, 1, v => Math.round(v) + ' ms'], ['out', 'Fade out', 0, 2000, 1, v => Math.round(v) + ' ms']] },
  { k: 'out', n: 'Output', g: 'Shape', always: true, p: [['mode', 'Normalize', 'enum', ['peak', 'lufs', 'off'], ['Peak', 'LUFS', 'Off']], ['level', 'Peak level', -24, 0, 0.5, fdB], ['lufs', 'Loudness', -30, -6, 0.5, v => v + ' LUFS'], ['limiter', 'Limiter', 'bool'], ['ceiling', 'Ceiling', -6, 0, 0.1, fdB]] }
];
const GROUPS = ['All', 'Time', 'Tone', 'Dynamics', 'Mod', 'Space', 'Shape'];
const PRESETS = {
  'Clean': {},
  'Punchy UI': { trans: { on: true, attack: 0.65, punch: 0.3, decay: -0.1, sustain: -0.25, release: -0.35 } },
  'Soft & round': { trans: { on: true, attack: -0.5, punch: 0.15, sustain: 0.25, release: 0.2 }, eq: { on: true, lowCut: 20, highCut: 11000, low: 2, high: -2 } },
  'Deep impact': { sub: { on: true, freq: 46, amount: 0.75, drop: 0.55, tight: 22 }, trans: { on: true, attack: 0.35, punch: 0.55 } },
  'Small room': { reverb: { on: true, size: 0.25, damp: 0.5, pre: 0.004, mix: 0.16 } },
  'Hall': { reverb: { on: true, size: 0.82, damp: 0.3, pre: 0.02, mix: 0.34 } },
  'Space echo': { delay: { on: true, time: 0.28, fb: 0.5, mix: 0.35, pp: true }, reverb: { on: true, size: 0.6, damp: 0.4, pre: 0.01, mix: 0.2 } },
  'Dreamy': { chorus: { on: true, rate: 0.5, depth: 0.7, mix: 0.4 }, delay: { on: true, time: 0.35, fb: 0.4, mix: 0.2, pp: true }, reverb: { on: true, size: 0.9, damp: 0.25, pre: 0.02, mix: 0.45 } },
  'Retro 8-bit': { crush: { on: true, bits: 6, down: 3 }, eq: { on: true, lowCut: 80, highCut: 9000, low: 0, high: 0 } },
  'Radio': { eq: { on: true, lowCut: 450, highCut: 3400, low: 0, high: 2 }, drive: { on: true, amount: 0.25, mix: 1 } },
  'Underwater': { eq: { on: true, lowCut: 20, highCut: 700, low: 3, high: 0 }, chorus: { on: true, rate: 0.6, depth: 0.8, mix: 0.5 }, reverb: { on: true, size: 0.5, damp: 0.7, pre: 0.01, mix: 0.25 } },
  'Sci-fi': { phaser: { on: true, rate: 1.5, depth: 0.8, fb: 0.5, stages: 8, mix: 0.6 }, delay: { on: true, time: 0.12, fb: 0.3, mix: 0.2, pp: true } },
  'Jet flange': { flanger: { on: true, rate: 0.25, depth: 0.9, fb: 0.7, mix: 0.6 } },
  'Big & wide': { doubler: { on: true, detune: 10, delay: 0.02, width: 1, mix: 0.6 }, width: { on: true, amount: 1.4 }, reverb: { on: true, size: 0.5, damp: 0.4, pre: 0.01, mix: 0.2 } },
  'Octave stack': { harm: { on: true, v1: 12, v2: -12, mix: 0.55, spread: 0.01 } },
  'Ambient loop': { loop: { on: true, cross: 300, len: 0, flat: 0.8 }, reverb: { on: true, size: 0.7, damp: 0.4, pre: 0.01, mix: 0.3 } },
  'Fly-by': { doppler: { on: true, mode: 'pass', speed: 55, distance: 4, amount: 1 } }
};
const FX_KEYS = ['loop', 'pitch', 'harm', 'doubler', 'eq', 'sub', 'drive', 'crush', 'trans', 'comp', 'chorus', 'flanger', 'phaser', 'tremolo', 'doppler', 'delay', 'reverb', 'width'];
function buildRackUI(host, getRack, onChange, onCommit) {
  host.innerHTML = '';
  let filter = 'All';
  const pre = document.createElement('div'); pre.className = 'hrow presets';
  const applyPreset = def => { const r = getRack(), d = defaultRack(); FX_KEYS.forEach(k => r[k] = Object.assign({}, d[k], def[k] || {})); sync(); onChange(); onCommit(); };
  function paintPresets() {
    pre.innerHTML = '<span class="dimtxt rowlbl">Presets</span>';
    Object.keys(PRESETS).forEach(name => { const b = document.createElement('button'); b.className = 'chip'; b.textContent = name; b.onclick = () => applyPreset(PRESETS[name]); pre.appendChild(b); });
    USERPRE.list.forEach(up => {
      const b = document.createElement('button'); b.className = 'chip mine'; b.innerHTML = '★ ' + esc(up.name) + ' <i class="x">×</i>';
      b.onclick = async e => {
        if (e.target.classList.contains('x')) { if (await confirmDialog('Delete your preset “' + up.name + '”?')) { USERPRE.list = USERPRE.list.filter(x => x.id !== up.id); saveUserPresets(); document.querySelectorAll('.presets').forEach(el => el._paint && el._paint()); } return; }
        applyPreset(up.fx);
      };
      pre.appendChild(b);
    });
    const sv = document.createElement('button'); sv.className = 'chip'; sv.textContent = '＋ Save current';
    sv.onclick = async () => {
      const n = await promptDialog('Name this effects preset', 'e.g. My UI space'); if (!n) return;
      USERPRE.list = USERPRE.list.filter(x => x.name !== n).concat({ id: uid('pre'), name: n.slice(0, 28), fx: rackFxSubset(getRack()) });
      saveUserPresets(); document.querySelectorAll('.presets').forEach(el => el._paint && el._paint()); toast('Preset “' + n + '” saved');
    };
    pre.appendChild(sv);
    const rs = document.createElement('button'); rs.className = 'chip'; rs.textContent = '↺ Original'; rs.onclick = () => { onCommit('reset'); sync(); }; pre.appendChild(rs);
  }
  pre._paint = paintPresets; paintPresets(); host.appendChild(pre);

  const gf = document.createElement('div'); gf.className = 'hrow grpf'; host.appendChild(gf);
  GROUPS.forEach(g => { const b = document.createElement('button'); b.className = 'chip' + (g === filter ? ' on' : ''); b.textContent = g; b.onclick = () => { filter = g; sync(); }; b.dataset.g = g; gf.appendChild(b); });
  const addRow = document.createElement('div'); addRow.className = 'hrow addrow'; host.appendChild(addRow);
  const carou = document.createElement('div'); carou.className = 'carou'; host.appendChild(carou);
  const hint = document.createElement('p'); hint.className = 'note'; hint.textContent = 'Tap a + chip to add an effect. Swipe the panels sideways for more.'; host.appendChild(hint);

  const syncers = [], cards = [], chips = [];
  RACK_UI.forEach(M => {
    const card = document.createElement('div'); card.className = 'mod'; card._M = M;
    const hd = document.createElement('div'); hd.className = 'modhd'; hd.innerHTML = `<span>${M.n}</span>`;
    let sw = null;
    if (!M.always) { sw = document.createElement('button'); sw.className = 'switch sm'; sw.setAttribute('aria-label', M.n); hd.appendChild(sw); sw.onclick = e => { e.stopPropagation(); const r = getRack(); r[M.k].on = !r[M.k].on; sync(); onChange(); onCommit(); }; }
    card.appendChild(hd);
    const body = document.createElement('div'); body.className = 'modbd'; card.appendChild(body);
    const ctrls = [];
    M.p.forEach(([key, lab, mn, mx, stp, fmt, scale]) => {
      const row = document.createElement('div'); row.className = 'sl';
      if (mn === 'bool') {
        row.innerHTML = `<label class="boolrow"><span>${lab}</span></label>`; const b = document.createElement('button'); b.className = 'switch sm'; row.querySelector('label').appendChild(b);
        b.onclick = () => { const r = getRack(); r[M.k][key] = !r[M.k][key]; if (!M.always) r[M.k].on = true; sync(); onChange(); onCommit(); };
        ctrls.push(() => b.classList.toggle('on', !!getRack()[M.k][key]));
      } else if (mn === 'enum') {
        row.innerHTML = `<label>${lab}</label>`; const seg = document.createElement('div'); seg.className = 'seg tiny'; row.appendChild(seg);
        stp.forEach((lbl, i) => { const b = document.createElement('button'); b.textContent = lbl; b.onclick = () => { const r = getRack(); r[M.k][key] = mx[i]; if (!M.always) r[M.k].on = true; sync(); onChange(); onCommit(); }; seg.appendChild(b); });
        ctrls.push(() => { const v = getRack()[M.k][key]; seg.querySelectorAll('button').forEach((b, i) => b.classList.toggle('on', mx[i] === v)); });
      } else {
        row.innerHTML = `<label>${lab}<b></b></label><input type="range">`;
        const inp = row.querySelector('input'), out = row.querySelector('b'), isLog = scale === 'log';
        inp.min = isLog ? 0 : mn; inp.max = isLog ? 1000 : mx; inp.step = isLog ? 1 : stp;
        const toV = s => isLog ? Math.round(mn * Math.pow(mx / mn, s / 1000)) : parseFloat(s), toS = v => isLog ? Math.round(1000 * Math.log(v / mn) / Math.log(mx / mn)) : v;
        inp.oninput = () => { const r = getRack(); r[M.k][key] = toV(inp.value); if (!M.always) r[M.k].on = true; out.textContent = fmt(r[M.k][key]); card.classList.add('on'); sw && sw.classList.add('on'); onChange(); };
        inp.onchange = () => onCommit();
        ctrls.push(() => { const v = getRack()[M.k][key]; inp.value = toS(v); out.textContent = fmt(v); });
      }
      body.appendChild(row);
    });
    const chip = document.createElement('button'); chip.className = 'chip add'; chip.textContent = '＋ ' + M.n; chip._M = M;
    chip.onclick = () => { const r = getRack(); r[M.k].on = true; sync(); onChange(); onCommit(); setTimeout(() => { const c = cards.find(c => c._M === M); if (c && c.parentNode === carou) carou.scrollTo({ left: c.offsetLeft - carou.offsetLeft - 8, behavior: 'smooth' }); }, 20); };
    chips.push(chip); cards.push(card);
    syncers.push(() => { const on = M.always || getRack()[M.k].on; card.classList.toggle('on', on); sw && sw.classList.toggle('on', on); ctrls.forEach(f => f()); });
  });
  function sync() {
    syncers.forEach(f => f());
    gf.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.g === filter));
    const show = M => filter === 'All' || M.g === filter;
    cards.forEach(c => { const on = c.classList.contains('on') && show(c._M); if (on) { if (c.parentNode !== carou) carou.appendChild(c); } else if (c.parentNode) c.remove(); });
    // keep carousel order the same as RACK_UI
    cards.filter(c => c.parentNode === carou).forEach(c => carou.appendChild(c));
    addRow.innerHTML = '<span class="dimtxt rowlbl">Add</span>';
    let n = 0;
    chips.forEach(ch => { const M = ch._M; if (!M.always && !getRack()[M.k].on && show(M)) { addRow.appendChild(ch); n++; } });
    if (!n) addRow.appendChild(Object.assign(document.createElement('span'), { className: 'dimtxt', textContent: 'all added' }));
    hint.style.display = carou.children.length ? 'none' : '';
  }
  sync();
  return sync;
}

/* ===================== LAYER MIXER ===================== */
function buildLayerUI(host, getV, onChange, onCommit) {
  const render = () => {
    const v = getV(); host.innerHTML = '';
    if (v.kind === 'sample') { host.innerHTML = '<p class="note">This is an uploaded sound — it has no synthesis layers. Use the effects and curves to shape it, or “Generate similar” to rebuild it as layers you can mix.</p>'; return; }
    const labels = v.labels && v.labels.length ? v.labels : [...new Set((v.voices || []).map(x => x.li))].map(i => 'Layer ' + (i + 1));
    v.layerMix = v.layerMix || {};
    const idxs = [...new Set((v.voices || []).map(x => x.li))];
    if (!idxs.length) { host.innerHTML = '<p class="note">No layers.</p>'; return; }
    idxs.forEach(li => {
      const m = v.layerMix[li] = v.layerMix[li] || { gain: 0, mute: false, solo: false };
      const row = document.createElement('div'); row.className = 'lrow';
      row.innerHTML = `<div class="lname">${esc(labels[li] || 'Layer ' + (li + 1))}</div>
        <input type="range" min="-24" max="6" step="0.5" value="${m.gain}"><b>${m.gain > 0 ? '+' : ''}${m.gain} dB</b>
        <button class="lbtn mu">M</button><button class="lbtn so">S</button>`;
      const inp = row.querySelector('input'), out = row.querySelector('b');
      inp.oninput = () => { m.gain = parseFloat(inp.value); out.textContent = (m.gain > 0 ? '+' : '') + m.gain + ' dB'; };
      inp.onchange = () => { onCommit(); };
      const mu = row.querySelector('.mu'), so = row.querySelector('.so');
      mu.classList.toggle('on', m.mute); so.classList.toggle('on', m.solo);
      mu.onclick = () => { m.mute = !m.mute; onCommit(); render(); };
      so.onclick = () => { m.solo = !m.solo; onCommit(); render(); };
      host.appendChild(row);
    });
  };
  render(); return render;
}

/* ===================== PLAYLIST / FAVOURITE SHEET ===================== */
let plTarget = null;
function openPlaylistSheet(getItem, after) {
  plTarget = { getItem, after };
  const it = getItem(); const host = $('plList'); host.innerHTML = '';
  if (!LIB.playlists.length) host.innerHTML = '<p class="note">No playlists yet — create one below.</p>';
  LIB.playlists.forEach(p => {
    const inPl = (it.playlists || []).includes(p.id);
    const row = document.createElement('button'); row.className = 'plrow' + (inPl ? ' on' : '');
    row.innerHTML = `<span>${esc(p.name)}</span><span class="tick">${inPl ? '✓' : '+'}</span>`;
    row.onclick = () => {
      const cur = it.playlists || [];
      const next = inPl ? cur.filter(x => x !== p.id) : cur.concat(p.id);
      it.playlists = next; if (it.id) libUpdate(it.id, { playlists: next });
      openPlaylistSheet(getItem, after); after && after();
    };
    host.appendChild(row);
  });
  openModal('plModal');
}
$('plNew').onclick = () => {
  const name = $('plName').value.trim(); if (!name) return;
  const p = playlistCreate(name); $('plName').value = '';
  if (plTarget) { const it = plTarget.getItem(); it.playlists = (it.playlists || []).concat(p.id); if (it.id) libUpdate(it.id, { playlists: it.playlists }); openPlaylistSheet(plTarget.getItem, plTarget.after); plTarget.after && plTarget.after(); }
  renderLibrary();
};
