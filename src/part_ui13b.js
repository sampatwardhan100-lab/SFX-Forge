/* ===================== RESULT CARDS ===================== */
const results = [];
let expTarget = 'generic';
function snapshot(v) { return JSON.stringify({ r: v.rack, g: v.graph, m: v.layerMix, k: v.macros }); }
function restore(v, s) { const o = JSON.parse(s); v.rack = upgradeRack(o.r); v.graph = o.g; v.layerMix = o.m; v.macros = o.k || emptyMacros(); }

function newResultCard(prompt, variants, opts) {
  opts = opts || {};
  $('emptyRes') && $('emptyRes').remove();
  variants.forEach(v => { v.baseRack = cloneRack(v.rack); v.graph = v.graph || emptyGraph(); v.macros = v.macros || emptyMacros(); if (!opts.noSave) libSave(v, prompt); });
  const r = { prompt, variants, cur: 0, undo: [], redo: [] };
  results.unshift(r);
  const el = document.createElement('div'); el.className = 'card res'; r.el = el;
  el.innerHTML = `<div class="top"><div class="ttl"><span class="fname"></span><span class="badge2"></span></div><div class="meta"></div></div>
  <div class="ptxt"></div><div class="notes"></div>
  <canvas class="wave"></canvas>
  <div class="ctrl"><button class="play" title="Play"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4l13 8-13 8z"/></svg></button>
    <button class="btn sm pri2 dl">⬇ WAV</button>
    <button class="iconb fav" title="Favourite">☆</button>
    <button class="iconb pl" title="Add to playlist">≡+</button>
    <button class="iconb lp" title="Preview looping">🔁</button>
    <button class="iconb ab" title="A/B compare">A/B</button>
    <button class="iconb un" title="Undo">↶</button><button class="iconb re" title="Redo">↷</button>
    <div class="vtabs"></div></div>
  <div class="speedrow hrow"><span class="dimtxt rowlbl">Speed</span><div class="seg speeds"></div><label class="kp"><span>Keep pitch</span><button class="switch sm kpsw"></button></label></div>
  <div class="hrow tabstrip"></div><div class="panels"></div>`;
  $('results').prepend(el);
  const cv = el.querySelector('canvas');
  const cur = () => r.variants[r.cur];
  const redraw = p => drawWave(cv, cur().snd, p);
  const playR = () => play(cur().snd, p => redraw(p), () => redraw());
  let syncRack = null, syncCurve = null, syncLayers = null, syncTrim = null, syncPrev = null, syncMacro = null, renderInfo = null;

  const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
  const spHost = el.querySelector('.speeds');
  SPEEDS.forEach(s => { const b = document.createElement('button'); b.textContent = s + '×'; b.dataset.s = s; b.onclick = () => { pushUndo(); const rk = cur().rack; rk.speed.rate = s; rk.speed.on = s !== 1; reprocess(true); }; spHost.appendChild(b); });
  el.querySelector('.kpsw').onclick = () => { pushUndo(); const rk = cur().rack; rk.speed.keepPitch = !rk.speed.keepPitch; if (rk.speed.rate !== 1) rk.speed.on = true; reprocess(true); };

  let pend = false;
  function live() { if (pend) return; pend = true; requestAnimationFrame(() => { pend = false; const v = cur(); renderVariant(v); refresh(); }); }
  function reprocess(andPlay) { const v = cur(); renderVariant(v); if (v.libId) libUpdate(v.libId, { rack: v.rack, graph: v.graph, layerMix: v.layerMix, macros: v.macros }); refresh(); syncAll(); if (andPlay) playR(); }
  r.reprocess = reprocess;

  const S = {};
  const strip = el.querySelector('.tabstrip'), panels = el.querySelector('.panels');
  const mk = (key, title, build, opt) => {
    opt = opt || {};
    const tab = document.createElement('button'); tab.className = 'chip tab';
    tab.innerHTML = '<span class="tt"></span><span class="sinfo"></span>';
    tab.querySelector('.tt').textContent = title;
    const panel = document.createElement('div'); panel.className = 'panel'; panel.hidden = true;
    strip.appendChild(tab); panels.appendChild(panel);
    tab.onclick = () => {
      const wasOpen = !panel.hidden;
      strip.querySelectorAll('.tab').forEach(t => t.classList.remove('on'));
      panels.querySelectorAll('.panel').forEach(p => p.hidden = true);
      if (!wasOpen) { tab.classList.add('on'); panel.hidden = false; if (opt.onOpen) opt.onOpen(); tab.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); }
    };
    S[key] = { el: panel, tab, info: tab.querySelector('.sinfo'), isOpen: () => !panel.hidden, open: () => { if (panel.hidden) tab.click(); } };
    build(panel, S[key]);
  };
  mk('fx', '🎛 Effects', b => { syncRack = buildRackUI(b, () => cur().rack, live, how => { if (how === 'reset') { pushUndo(); cur().rack = cloneRack(cur().baseRack); } else pushUndo(true); reprocess(true); }); });
  mk('trim', '✂️ Trim', b => { syncTrim = buildTrimEditor(b, cur, live, () => { pushUndo(true); reprocess(false); }); }, { onOpen: () => syncTrim && syncTrim() });
  mk('curve', '📈 Curves', b => { syncCurve = buildCurveEditor(b, cur, live, () => { pushUndo(true); reprocess(false); }); });
  mk('macros', '⚡ Macros', b => { syncMacro = buildMacroUI(b, cur, live, () => { pushUndo(true); reprocess(false); }); });
  mk('layers', '🎚 Layers', b => { syncLayers = buildLayerUI(b, cur, live, () => { pushUndo(true); reprocess(false); }); });
  mk('ref', '✎ Refine', b => {
    b.innerHTML = `<div class="refrow"><input class="refin" placeholder="e.g. shorter, more metallic, add a low thump" maxlength="200"><button class="btn sm pri refbtn genbtn">Refine</button></div>
      <div class="refchips"></div><p class="note refnote"></p>`;
    ['shorter', 'longer', 'brighter', 'darker', 'punchier', 'softer', 'more metallic', 'more wooden', 'add a low thump', 'less reverb', 'more magical', 'cleaner'].forEach(w => { const c = document.createElement('button'); c.className = 'chip'; c.textContent = w; c.onclick = () => { const i = b.querySelector('.refin'); i.value = i.value ? i.value + ', ' + w : w; }; b.querySelector('.refchips').appendChild(c); });
    b.querySelector('.refbtn').onclick = doRefine;
    b.querySelector('.refin').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); doRefine(); } };
  });
  mk('more', '✨ More', b => {
    b.innerHTML = `<div class="btnrow">
      <button class="btn sm genbtn m3">+3 takes</button>
      <button class="btn sm genbtn rr">Round-robin ×5</button>
      <button class="btn sm genbtn sim">Generate similar</button>
      <button class="btn sm genbtn fg">Build from my curves</button></div>
      <p class="note">Round-robin makes 5 near-identical variations, so repeated plays in game don't sound identical. “Build from my curves” redesigns the sound to follow the shapes you drew.</p>`;
    b.querySelector('.m3').onclick = () => addTakes(3);
    b.querySelector('.rr').onclick = roundRobin;
    b.querySelector('.sim').onclick = genSimilar;
    b.querySelector('.fg').onclick = followGraph;
  });
  mk('exp', '⬇ Export', b => {
    b.innerHTML = `<div class="hrow"><span class="dimtxt rowlbl">For</span><div class="seg tiny tgt"></div></div>
      <div class="btnrow" style="margin-top:9px">
      <button class="btn sm e1">This take</button>
      <button class="btn sm eall">All takes</button>
      <button class="btn sm ejson">Recipe (.json)</button></div>
      <p class="note expn"></p>`;
    const seg = b.querySelector('.tgt');
    ENGINE_TARGETS.forEach(t => { const x = document.createElement('button'); x.textContent = t.n; x.dataset.t = t.k; x.onclick = () => { expTarget = t.k; paintExp(); }; seg.appendChild(x); });
    const paintExp = () => {
      seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.t === expTarget));
      const t = ENGINE_TARGETS.find(x => x.k === expTarget);
      const warn = t.sr && (t.sr !== SETTINGS.sr || t.bits !== SETTINGS.bits) ? ` ${t.n} usually wants ${t.sr / 1000} kHz / ${t.bits}-bit — change it in Settings if you want that.` : '';
      b.querySelector('.expn').textContent = 'Exports at ' + fmtLabel() + '.' + warn + (t.k === 'generic' ? '' : ' The zip carries a README and an import file for ' + t.n + '.');
    };
    r._paintExp = paintExp; paintExp();
    const pack = items => { const p = enginePack(expTarget, items); saveBlob(slug(cur().name || 'sfx') + '_' + expTarget + '.zip', makeZip(p.files)); };
    b.querySelector('.e1').onclick = () => pack([cur()]);
    b.querySelector('.eall').onclick = () => pack(r.variants.map((v, i) => Object.assign({}, v, { name: (v.name || 'sound') + '_' + String(i + 1).padStart(2, '0') })));
    b.querySelector('.ejson').onclick = () => { const v = cur(); saveBlob((v.name || 'sound') + '_recipe.json', new Blob([JSON.stringify({ prompt: v.prompt, design: v.design || null, src: v.src, rack: v.rack, macros: v.macros, graph: v.graph }, null, 2)], { type: 'application/json' })); };
  });
  mk('info', '📊 Analysis', b => { renderInfo = buildAnalysis(b, cur); }, { onOpen: () => renderInfo() });

  function pushUndo(coalesce) {
    const s = snapshot(cur());
    if (coalesce && r.undo.length && r.undo[r.undo.length - 1].s === s) return;
    r.undo.push({ i: r.cur, s }); if (r.undo.length > 40) r.undo.shift(); r.redo.length = 0; syncUndo();
  }
  function syncUndo() { el.querySelector('.un').disabled = !r.undo.length; el.querySelector('.re').disabled = !r.redo.length; }
  el.querySelector('.un').onclick = () => { if (!r.undo.length) return; const st0 = r.undo.pop(); r.redo.push({ i: r.cur, s: snapshot(cur()) }); r.cur = st0.i; restore(cur(), st0.s); reprocess(false); syncUndo(); };
  el.querySelector('.re').onclick = () => { if (!r.redo.length) return; const st0 = r.redo.pop(); r.undo.push({ i: r.cur, s: snapshot(cur()) }); r.cur = st0.i; restore(cur(), st0.s); reprocess(false); syncUndo(); };

  function refresh() {
    const v = cur(), s = v.snd;
    el.querySelector('.fname').textContent = (v.name || 'sound') + '.wav';
    const bd = el.querySelector('.badge2');
    bd.textContent = v.kind === 'sample' ? '🎵 uploaded' : v.ai ? '✨ AI design' : '⚡ instant';
    bd.className = 'badge2 ' + (v.ai ? 'ai' : '');
    el.querySelector('.meta').textContent = (s.dur * 1000 | 0) + ' ms · ' + fmtLabel() + (SETTINGS.loud === 'lufs' ? ' · ' + s.lufs.toFixed(1) + ' LUFS' : '');
    el.querySelector('.ptxt').textContent = (v.kind === 'sample' ? '🎵 ' + (v.sampleName || '') : '“' + (v.prompt || prompt) + '”') + (v.refined ? '  →  ' + v.refined : '');
    el.querySelector('.notes').textContent = v.notes || '';
    el.querySelector('.fav').textContent = v.fav ? '★' : '☆';
    el.querySelector('.fav').classList.toggle('on', !!v.fav);
    const vt = el.querySelector('.vtabs'); vt.innerHTML = '';
    if (r.variants.length > 1) r.variants.forEach((x, i) => { const b = document.createElement('button'); b.className = 'vtab' + (i === r.cur ? ' on' : ''); b.textContent = 'ABCDEFGHIJKLMNOP'[i] || (i + 1); b.title = x.refined || 'Take ' + (i + 1); b.onclick = () => { r.cur = i; refresh(); syncAll(); playR(); }; vt.appendChild(b); });
    const rk = v.rack;
    spHost.querySelectorAll('button').forEach(b => b.classList.toggle('on', (rk.speed.on ? rk.speed.rate : 1) === +b.dataset.s));
    el.querySelector('.kpsw').classList.toggle('on', !!rk.speed.keepPitch);
    const g = v.graph || emptyGraph(); const np = ['vol', 'pitch', 'bright'].reduce((a, k) => a + (g[k] ? g[k].length : 0), 0);
    S.curve.info.textContent = np ? np + ' points' : '';
    S.trim.info.textContent = v.rack.edit && v.rack.edit.on ? 'trimmed' : '';
    S.macros.info.textContent = macrosActive(v.macros) ? MACROS.filter(M => (v.macros || {})[M.k]).length + ' on' : '';
    S.layers.info.textContent = v.kind === 'sample' ? 'n/a' : ((v.labels || []).length || '');
    el.querySelector('.refnote').textContent = aiOn() ? 'The AI designer revises this recipe and adds the result as a new take.' : 'Instant engine: your words are added to the prompt and the sound is rebuilt as a new take.';
    if (r._paintExp) r._paintExp();
    syncUndo(); if (renderInfo && S.info.isOpen()) renderInfo(); redraw();
  }
  function syncAll() { syncRack && syncRack(); syncCurve && syncCurve(); syncLayers && syncLayers(); syncMacro && syncMacro(); if (syncTrim && S.trim.isOpen()) syncTrim(); }

  el.querySelector('.play').onclick = playR; cv.onclick = playR;
  el.querySelector('.dl').onclick = () => downloadOne(cur());
  el.querySelector('.lp').onclick = () => {
    const b = el.querySelector('.lp');
    if (loopSrc) { stopLoop(); b.classList.remove('on'); return; }
    b.classList.add('on'); playLoop(cur().snd, 3, () => b.classList.remove('on'));
  };
  let abNext = 'A';
  el.querySelector('.ab').onclick = () => {
    const v = cur();
    if (abNext === 'A') { const A = getA(v); play(A.snd); el.querySelector('.ab').textContent = 'B'; el.querySelector('.ab').classList.add('on'); toast('A — ' + A.label); abNext = 'B'; }
    else { playR(); el.querySelector('.ab').textContent = 'A/B'; el.querySelector('.ab').classList.remove('on'); abNext = 'A'; }
  };
  el.querySelector('.ab').oncontextmenu = e => { e.preventDefault(); const v = cur(); v._A = { snd: v.snd, label: 'your mark' }; toast('Current take set as A'); };
  el.querySelector('.fav').onclick = () => { const v = cur(); v.fav = !v.fav; if (v.libId) libUpdate(v.libId, { fav: v.fav }); refresh(); renderLibrary(); toast(v.fav ? 'Added to favourites' : 'Removed from favourites'); };
  el.querySelector('.pl').onclick = () => openPlaylistSheet(() => { const v = cur(); return { id: v.libId, playlists: v.playlists || (v.playlists = []) }; }, () => { renderLibrary(); });

  async function addVariants(label, cost, fn) {
    const vars = await runAI(cost, label, fn); if (!vars) return;
    const list = Array.isArray(vars) ? vars : [vars];
    list.forEach(v => { v.baseRack = cloneRack(v.rack); v.graph = v.graph || emptyGraph(); v.macros = v.macros || emptyMacros(); libSave(v, v.prompt || prompt); });
    const start = r.variants.length; r.variants.push(...list); r.cur = start; refresh(); syncAll(); playR(); updateCount(); renderLibrary();
  }
  const addTakes = n => { const text = cur().prompt || prompt; addVariants(`Designing ${n} more takes`, n * CONFIG.costPerGeneration, (onLen, sig) => makeVariants(text, n, r.variants.length, onLen, sig)); };
  function roundRobin() {
    const v = cur();
    if (v.kind === 'sample') { toast('Round-robin needs a synthesized sound.'); return; }
    pushUndo();
    const made = [];
    for (let i = 1; i <= 5; i++) {
      const c = variantFromLibItem(libItemFromVariant(v, v.prompt || prompt)); if (!c) break;
      c.seed = (v.seed + i * 7919) >>> 0; c.libId = null; c.fav = false; c.playlists = [];
      c.voices = c.voices.map(x => Object.assign({}, x, { f0: x.f0 * (1 + (i - 3) * 0.012), gain: x.gain * (1 + (i - 3) * 0.02), t: x.t * (1 + (i - 3) * 0.015) }));
      c.name = (v.name || 'sound') + '_rr' + i; c.notes = 'Round-robin variation ' + i + ' of 5.'; c.src = { kind: 'voices', voices: c.voices, labels: c.labels, seed: c.seed };
      renderVariant(c); made.push(c);
    }
    if (!made.length) { toast('Could not build round-robins for this sound.'); return; }
    made.forEach(c => { c.baseRack = cloneRack(c.rack); libSave(c, c.prompt || prompt); });
    const start = r.variants.length; r.variants.push(...made); r.cur = start; refresh(); syncAll(); playR(); updateCount(); renderLibrary();
    downloadSet(made.map(c => ({ name: c.name, snd: c.snd })), (v.name || 'sound') + '_roundrobin');
  }
  function genSimilar() {
    const v = cur(), a = analyze(v.snd), label = v.kind === 'sample' ? (v.sampleName || 'uploaded sound') : (v.prompt || prompt);
    addVariants('Designing similar sounds', 2 * CONFIG.costPerGeneration, async (onLen, sig) => {
      if (!aiOn()) return [renderVariant(applyKit(Object.assign(resynthVariant(a, label, r.variants.length), { prompt: label, refined: 'similar' })))];
      const ds = await aiDesigns(similarPrompt(a, label, 2, 'family', SETTINGS.kit), 2, sig, onLen);
      return ds.map((d, i) => { const x = renderVariant(applyKit(designToVariant(d, (hashStr(label) + 991 * (i + 1) + r.variants.length) >>> 0))); x.fav = false; x.playlists = []; x.prompt = label; x.refined = 'similar to ' + (v.kind === 'sample' ? 'upload' : 'original'); return x; });
    });
  }
  function followGraph() {
    const v = cur(), g = v.graph;
    if (!graphActive(g)) { toast('Draw a curve first in the Curves section.'); S.curve.open(); return; }
    const text = v.prompt || prompt, ms = Math.round(v.snd.dur * 1000);
    if (!aiOn()) { toast('The curves are already applied live. The AI rebuild needs the AI designer.'); return; }
    addVariants('Rebuilding to follow your curves', CONFIG.costPerGeneration, async (onLen, sig) => {
      const ds = await aiDesigns(graphPrompt(text, v.design || null, g, ms, SETTINGS.kit), 1, sig, onLen);
      const x = renderVariant(applyKit(designToVariant(ds[0], (v.seed + 77) >>> 0))); x.prompt = text; x.refined = 'follows drawn curves'; return x;
    });
  }
  async function doRefine() {
    const inp = el.querySelector('.refin'), inst = inp.value.trim(); if (!inst) { toast('Say what to change first.'); return; }
    const base = cur(), orig = base.prompt || prompt;
    await addVariants('Refining', CONFIG.costPerGeneration, async (onLen, sig) => {
      if (aiOn() && base.design) {
        const ds = await aiDesigns(refinePrompt(base.design, inst, orig, SETTINGS.kit), 1, sig, onLen);
        const x = renderVariant(applyKit(designToVariant(ds[0], (base.seed + 31) >>> 0))); x.prompt = orig; x.refined = inst; return x;
      }
      if (aiOn()) { const vs = await makeVariants((base.kind === 'sample' ? (base.sampleName || 'sound') : orig) + ', ' + inst, 1, r.variants.length, onLen, sig); vs[0].refined = inst; return vs; }
      const x = renderVariant(applyKit(Object.assign(instantVariant(orig + ' ' + inst, r.variants.length), { prompt: orig, refined: inst }))); return x;
    });
    inp.value = '';
  }
  r.refresh = refresh;
  r.rerenderAll = () => { r.variants.forEach(v => renderVariant(v)); cv._peaks = null; refresh(); syncAll(); };
  refresh(); syncAll(); if (!opts.silent) playR(); updateCount();
  window.addEventListener('resize', () => { cv._peaks = null; redraw(); });
  return r;
}
function updateCount() { const n = results.reduce((a, r) => a + r.variants.length, 0); $('resCount').textContent = n ? n + ' in this session' : ''; $('packBtn').style.display = n > 1 ? '' : 'none'; }
$('packBtn').onclick = () => {
  const list = []; results.slice().reverse().forEach(r => r.variants.forEach(v => list.push({ name: v.name || 'sound', snd: v.snd })));
  saveBlob('sfx_forge_session_' + expTarget + '.zip', makeZip(enginePack(expTarget, list).files));
};

/* ===================== GENERATION ===================== */
async function doGenerate(n) {
  const text = $('prompt').value.trim();
  if (!text) { toast('Describe the sound you want first.'); $('prompt').focus(); return; }
  const vars = await runAI(n * CONFIG.costPerGeneration, n > 1 ? `Designing ${n} takes` : 'Designing your sound', (onLen, sig) => makeVariants(text, n, 0, onLen, sig));
  if (!vars) return;
  if (vars.length < n) refund((n - vars.length) * CONFIG.costPerGeneration);
  newResultCard(text, vars); renderLibrary();
}
async function doBatch() {
  const raw = $('batchIn').value.trim();
  const items = raw.split(/[\n,;]+/).map(s => s.trim()).filter(Boolean).slice(0, 12);
  if (items.length < 2) { toast('Enter at least two sounds, one per line.'); return; }
  const prefix = $('batchPrefix').value.trim();
  closeModal('batchModal');
  const vars = await runAI(items.length * CONFIG.costPerGeneration, `Designing a set of ${items.length}`, async (onLen, sig) => {
    if (!aiOn()) return items.map((t, i) => renderVariant(applyKit(Object.assign(instantVariant(t, i), { prompt: t, name: slug((prefix || '') + t) }))));
    const ds = await aiDesigns(batchPrompt(items, SETTINGS.kit, prefix), items.length, sig, onLen);
    return ds.map((d, i) => { const v = renderVariant(applyKit(designToVariant(d, (hashStr(items[i] || 'x') + i) >>> 0))); v.prompt = items[i] || ''; if (prefix && !v.name.startsWith(slug(prefix))) v.name = slug(prefix + '_' + v.name); return v; });
  });
  if (!vars) return;
  const r = newResultCard(items.join(' · '), vars, { silent: true });
  r.el.querySelector('.ptxt').textContent = 'Set of ' + vars.length + ': ' + items.join(' · ');
  toast('Set ready — use the A/B/C tabs, then Export → All takes.');
  renderLibrary();
}

/* ===================== UPLOADS ===================== */
async function handleUpload(file) {
  if (!file) return;
  if (file.size > 40 * 1024 * 1024) { toast('That file is larger than 40 MB.'); return; }
  setBusy(true, 'Decoding ' + file.name + '…');
  try {
    const buf = await file.arrayBuffer();
    const ctx = getCtx();
    const ab = await new Promise((res, rej) => { const p = ctx.decodeAudioData(buf.slice(0), res, rej); if (p && p.then) p.then(res, rej); });
    const id = uid('up');
    const L = ab.getChannelData(0), R = ab.numberOfChannels > 1 ? ab.getChannelData(1) : L;
    SAMPLES[id] = { L: Float32Array.from(L), R: Float32Array.from(R), sr: ab.sampleRate, name: file.name };
    try { await UP.put(id, file); } catch (e) { console.warn('idb', e); }
    const v = { kind: 'sample', sampleId: id, sampleName: file.name, name: slug(file.name.replace(/\.[a-z0-9]+$/i, '')), rack: applyLoudness(defaultRack()), graph: emptyGraph(), notes: `Uploaded · ${ab.sampleRate / 1000} kHz · ${ab.numberOfChannels} ch · ${ab.duration.toFixed(2)} s`, ai: false, src: { kind: 'sample', sampleId: id }, prompt: file.name };
    renderVariant(v);
    newResultCard(file.name, [v]);
    toast('Uploaded — add effects, draw curves, or use “Generate similar”.');
    renderLibrary();
  } catch (e) { console.warn(e); toast('Could not decode that file. Try WAV, MP3, OGG or M4A.'); }
  finally { setBusy(false); }
}
$('upInput').onchange = e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; handleUpload(f); };
['dragover', 'drop'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); if (ev === 'drop') { const f = e.dataTransfer.files && e.dataTransfer.files[0]; if (f) handleUpload(f); } }));

/* ===================== LIBRARY VIEW ===================== */
let libFilter = 'all', libQuery = '';
async function openLibItem(it) {
  let v = variantFromLibItem(it);
  if (!v) { toast('That item can\'t be reopened.'); return; }
  if (it.kind === 'sample') {
    if (!SAMPLES[it.sampleId]) {
      const blob = await UP.get(it.sampleId);
      if (!blob) { toast('The audio for this upload isn\'t on this device any more.'); return; }
      const buf = await blob.arrayBuffer();
      const ab = await new Promise((res, rej) => { const p = getCtx().decodeAudioData(buf, res, rej); if (p && p.then) p.then(res, rej); });
      SAMPLES[it.sampleId] = { L: Float32Array.from(ab.getChannelData(0)), R: Float32Array.from(ab.numberOfChannels > 1 ? ab.getChannelData(1) : ab.getChannelData(0)), sr: ab.sampleRate, name: it.sampleName };
    }
  }
  renderVariant(v);
  newResultCard(it.prompt || it.name, [v], { noSave: true });
  showView('create');
  window.scrollTo({ top: $('results').offsetTop - 70, behavior: 'smooth' });
}
function renderLibrary() {
  const host = $('libList'); if (!host) return;
  const chips = $('libChips'); chips.innerHTML = '';
  const mkChip = (id, label, n) => { const b = document.createElement('button'); b.className = 'chip' + (libFilter === id ? ' on' : ''); b.textContent = label + (n != null ? ' (' + n + ')' : ''); b.onclick = () => { libFilter = id; renderLibrary(); }; chips.appendChild(b); };
  mkChip('all', 'All', LIB.items.length);
  mkChip('fav', '★ Favourites', LIB.items.filter(i => i.fav).length);
  mkChip('up', '🎵 Uploads', LIB.items.filter(i => i.kind === 'sample').length);
  LIB.playlists.forEach(p => mkChip(p.id, p.name, LIB.items.filter(i => (i.playlists || []).includes(p.id)).length));
  const nb = document.createElement('button'); nb.className = 'chip'; nb.textContent = '+ New playlist';
  nb.onclick = () => { plTarget = null; $('plList').innerHTML = '<p class="note">Create a playlist, then add sounds to it from any card.</p>'; openModal('plModal'); };
  chips.appendChild(nb);

  let items = LIB.items.slice();
  if (libFilter === 'fav') items = items.filter(i => i.fav);
  else if (libFilter === 'up') items = items.filter(i => i.kind === 'sample');
  else if (libFilter !== 'all') items = items.filter(i => (i.playlists || []).includes(libFilter));
  if (libQuery) { const q = libQuery.toLowerCase(); items = items.filter(i => (i.name + ' ' + i.prompt + ' ' + (i.notes || '')).toLowerCase().includes(q)); }
  const pl = LIB.playlists.find(p => p.id === libFilter);
  $('libActions').style.display = items.length ? '' : 'none';
  $('libDlAll').textContent = '⬇ Export ' + (pl ? '“' + pl.name + '”' : libFilter === 'fav' ? 'favourites' : 'these') + ' (' + items.length + ')';
  $('libDelPl').style.display = pl ? '' : 'none';
  host.innerHTML = '';
  if (!items.length) { host.innerHTML = '<div class="empty">' + (LIB.items.length ? 'Nothing here yet.' : 'Your generated and uploaded sounds are saved here automatically.') + '</div>'; return; }
  items.forEach(it => {
    const row = document.createElement('div'); row.className = 'librow';
    const when = new Date(it.created).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    row.innerHTML = `<button class="lplay">▶</button>
      <div class="linfo"><div class="ln">${esc(it.name)}${it.kind === 'sample' ? ' <span class="mini">upload</span>' : it.ai ? ' <span class="mini ai">AI</span>' : ''}</div>
      <div class="lp">${esc(it.prompt || '')}${it.refined ? ' → ' + esc(it.refined) : ''}</div>
      <div class="lmeta">${when}${it.an ? ' · ' + it.an.effectiveMs + ' ms' : ''}</div></div>
      <button class="iconb lfav">${it.fav ? '★' : '☆'}</button><button class="iconb lmenu">⋯</button>`;
    row.querySelector('.lfav').classList.toggle('on', !!it.fav);
    row.querySelector('.lplay').onclick = async () => {
      try {
        const v = variantFromLibItem(it); if (!v) return;
        if (it.kind === 'sample' && !SAMPLES[it.sampleId]) { await openLibItem(it); return; }
        renderVariant(v); play(v.snd);
      } catch (e) { toast('Could not play that item.'); }
    };
    row.querySelector('.linfo').onclick = () => openLibItem(it);
    row.querySelector('.lfav').onclick = () => { libUpdate(it.id, { fav: !it.fav }); renderLibrary(); };
    row.querySelector('.lmenu').onclick = () => {
      const m = $('itemSheet'); m.dataset.id = it.id;
      $('isName').textContent = it.name; $('isRename').value = it.name; openModal('itemModal');
    };
    host.appendChild(row);
  });
}
$('libSearch').oninput = e => { libQuery = e.target.value; renderLibrary(); };
$('libDlAll').onclick = () => {
  let items = LIB.items.slice();
  if (libFilter === 'fav') items = items.filter(i => i.fav); else if (libFilter === 'up') items = items.filter(i => i.kind === 'sample'); else if (libFilter !== 'all') items = items.filter(i => (i.playlists || []).includes(libFilter));
  if (!items.length) return;
  setBusy(true, 'Rendering ' + items.length + ' sounds…');
  setTimeout(() => {
    const list = [];
    items.forEach(it => { try { const v = variantFromLibItem(it); if (!v) return; if (it.kind === 'sample' && !SAMPLES[it.sampleId]) return; renderVariant(v); list.push(v); } catch (e) { } });
    setBusy(false);
    if (!list.length) { toast('Nothing could be rendered — uploads need to be on this device.'); return; }
    const pl = LIB.playlists.find(p => p.id === libFilter);
    saveBlob('sfx_' + slug(pl ? pl.name : libFilter) + '_' + expTarget + '.zip', makeZip(enginePack(expTarget, list).files));
  }, 50);
};
$('libDelPl').onclick = async () => { const pl = LIB.playlists.find(p => p.id === libFilter); if (!pl) return; if (!(await confirmDialog('Delete the playlist “' + pl.name + '”? The sounds stay in your library.'))) return; playlistDelete(pl.id); libFilter = 'all'; renderLibrary(); };
$('isDelete').onclick = async () => { const id = $('itemSheet').dataset.id, it = LIB.items.find(x => x.id === id); closeModal('itemModal'); if (!(await confirmDialog('Delete “' + (it ? it.name : 'this sound') + '” from your library?'))) return; libDelete(id); renderLibrary(); toast('Deleted'); };
$('isSave').onclick = () => { const id = $('itemSheet').dataset.id, n = $('isRename').value.trim(); if (n) libUpdate(id, { name: slug(n) }); closeModal('itemModal'); renderLibrary(); };
$('isPlaylist').onclick = () => { const id = $('itemSheet').dataset.id, it = LIB.items.find(x => x.id === id); closeModal('itemModal'); if (it) openPlaylistSheet(() => it, renderLibrary); };
$('isOpen').onclick = () => { const id = $('itemSheet').dataset.id, it = LIB.items.find(x => x.id === id); closeModal('itemModal'); if (it) openLibItem(it); };

/* ===================== DEMOS ===================== */
const DEMOS = {
  'Clicks & taps': [['Crisp click', 'crisp ui click'], ['Soft tap', 'soft tap'], ['Wooden tap', 'wooden tap'], ['Glass click', 'glass click'], ['Metal click', 'metallic click, punchy'], ['Toggle on', 'toggle on'], ['Toggle off', 'toggle off'], ['Bubble pop', 'cute bubble pop'], ['Typing', 'keyboard typing'], ['Key press', 'single key press, soft']],
  'Navigation': [['Menu open', 'menu open'], ['Menu close', 'menu close'], ['Page turn', 'page turn'], ['Card flip', 'card flip, fast'], ['Whoosh', 'whoosh transition'], ['Swipe', 'quick swipe'], ['Scroll ticks', 'scroll ticks'], ['Dial turn', 'rotary dial x10, metal'], ['Hover', 'gentle hover'], ['Sci-fi panel', 'sci-fi panel open']],
  'Feedback': [['Confirm', 'confirm'], ['Back', 'back cancel'], ['Success', 'success'], ['Error', 'error buzz'], ['Notification', 'notification chime'], ['Warning', 'warning alert'], ['Level up', 'level up fanfare'], ['Purchase', 'purchase complete, bright'], ['Soft ding', 'soft ding, heavenly'], ['Wrong', 'wrong, cartoon']],
  'Magical': [['Sparkle', 'magical sparkle'], ['Fairy dust', 'fairy dust rising, bright'], ['Dark spell', 'dark spell, long and echoey'], ['Portal', 'portal open'], ['Heal', 'heal spell, heavenly'], ['Magic chest', 'magical chest opening'], ['Enchant', 'enchant shimmer falling'], ['Teleport', 'teleport, short'], ['Wand flick', 'magic wand swipe'], ['Mystic bell', 'mystic bell, spooky']],
  'Retro & game': [['8-bit coin', '8-bit coin pickup'], ['Power up', 'power up'], ['Power down', 'power down'], ['Laser', 'laser zap'], ['Glitch', 'glitch'], ['Lock', 'metal lock'], ['Unlock', 'unlock'], ['Thud', 'heavy thud'], ['Knock', 'wooden knock'], ['Harp pluck', 'harp pluck x5 rising']]
};
let demoCat = Object.keys(DEMOS)[0], demoCache = {};
function demoVariant(prompt) { if (!demoCache[prompt]) demoCache[prompt] = renderVariant(applyKit(Object.assign(instantVariant(prompt, 0), { prompt }))); return demoCache[prompt]; }
function renderDemos() {
  const tabs = $('demoTabs'); tabs.innerHTML = '';
  Object.keys(DEMOS).forEach(c => { const b = document.createElement('button'); b.className = 'dtab' + (c === demoCat ? ' on' : ''); b.textContent = c; b.onclick = () => { demoCat = c; renderDemos(); }; tabs.appendChild(b); });
  const g = $('demos'); g.innerHTML = '';
  DEMOS[demoCat].forEach(([name, prompt]) => {
    const d = document.createElement('div'); d.className = 'demo'; d.setAttribute('role', 'button'); d.tabIndex = 0;
    d.innerHTML = '<div class="dn"><span>▶</span><span></span></div><div class="dp"></div><button class="use" title="Open in editor">↗</button>';
    d.querySelector('.dn span:last-child').textContent = name; d.querySelector('.dp').textContent = prompt;
    const go = () => { const v = demoVariant(prompt); document.querySelectorAll('.demo.playing').forEach(x => x.classList.remove('playing')); d.classList.add('playing'); play(v.snd, null, () => d.classList.remove('playing')); };
    d.onclick = e => { if (e.target.closest('.use')) return; go(); };
    d.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } };
    d.querySelector('.use').onclick = () => { const v = renderVariant(applyKit(Object.assign(instantVariant(prompt, 0), { prompt, name: 'demo_' + slug(name) }))); newResultCard(prompt, [v]); showView('create'); window.scrollTo({ top: $('results').offsetTop - 70, behavior: 'smooth' }); };
    g.appendChild(d);
  });
}

/* ===================== VIEWS & SETTINGS ===================== */
function showView(v) {
  ['create', 'library', 'demos'].forEach(k => { $('view_' + k).style.display = k === v ? '' : 'none'; });
  document.querySelectorAll('.nav button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  if (v === 'library') renderLibrary();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
document.querySelectorAll('.nav button').forEach(b => b.onclick = () => showView(b.dataset.v));
const EXAMPLES = ['soft wooden click', 'magical treasure chest opening with a rising sparkle', 'retro 8-bit coin pickup', 'fast paper page turn', 'glassy hover, very short', 'dark spell charging for 2 seconds, echoey', 'heavy stone door sliding open', 'sci-fi hologram menu opening', 'error buzz but friendly', 'bubbly pop, cartoon', 'metal padlock unlocking', 'coins pouring into a leather pouch', 'level up fanfare, orchestral bells', 'sword swing whoosh', 'typewriter typing then a bell ding'];
const KITS = ['', 'Cosy wooden fantasy UI, warm and soft', 'Clean modern app, glassy and minimal', 'Retro 8-bit arcade, square waves', 'Sci-fi holographic HUD, bright and digital', 'Dark horror, low and unsettling', 'Cute cartoon, bouncy and playful', 'Heavy industrial machinery, metal'];
function renderChips() { const c = $('chips'); c.innerHTML = ''; EXAMPLES.forEach(x => { const b = document.createElement('button'); b.className = 'chip'; b.textContent = x; b.onclick = () => { $('prompt').value = x; updateInterp(); $('prompt').focus(); }; c.appendChild(b); }); }
function updateInterp() {
  const v = $('prompt').value.trim(), box = $('interp'); if (busyCtl) return; box.innerHTML = '';
  if (aiOn()) { box.innerHTML = '<span class="tag ai">✨ AI Designer</span><span class="dimtxt">writes a custom synthesis recipe for exactly what you type</span>'; return; }
  if (!v) { box.innerHTML = '<span class="tag rec">⚡ Instant</span><span class="dimtxt">offline engine — matches your words to built-in models</span>'; return; }
  const I = interpret(v), frag = document.createDocumentFragment();
  I.recipes.forEach((x, i) => { const s = document.createElement('span'); s.className = 'tag rec' + (I.guess ? ' guess' : ''); s.textContent = (i ? '+ ' : '⚡ ') + RMAP[x.id].name + (I.guess ? ' (best guess)' : ''); frag.appendChild(s); });
  I.tags.forEach(t => { const s = document.createElement('span'); s.className = 'tag'; s.textContent = t; frag.appendChild(s); });
  box.appendChild(frag);
}
function updateEngineUI() {
  const ok = aiReady && sampleNs && !aiDead;
  // SETTINGS.engine is the PREFERENCE and is never overwritten by a failed probe,
  // or one bad load would pin the app to Instant for good.
  const active = (SETTINGS.engine === 'ai' && ok) ? 'ai' : 'instant';
  document.querySelectorAll('[data-engine]').forEach(b => { b.classList.toggle('on', b.dataset.engine === active); if (b.dataset.engine === 'ai') b.disabled = aiReady && !ok; });
  $('tierRow').style.display = SETTINGS.engine === 'ai' ? '' : 'none';
  $('styleSel') && ($('styleSel').parentElement.style.display = '');
  const aiBroken = aiReady && (!sampleNs || aiDead);
  $('aiRetry').style.display = aiBroken ? '' : 'none';
  $('fixRow').style.display = SETTINGS.engine === 'ai' ? '' : 'none';
  updateInterp();
}
function renderAccount() {
  const pill = $('creditPill'), n = $('creditN');
  if (unlimited()) { pill.classList.add('dev'); n.textContent = '∞'; $('creditLbl').textContent = 'dev'; }
  else { pill.classList.remove('dev'); n.textContent = acct.credits; $('creditLbl').textContent = 'credits'; }
  $('acctBtn').textContent = (acct.name || 'G').trim().slice(0, 1).toUpperCase();
  $('amName').textContent = acct.name || 'Guest';
  $('amSub').textContent = acct.isDev ? 'You own this app — developer tools are available.' : acct.signedIn ? 'Signed in.' : 'Not signed in — your work is saved in this browser only.';
  $('amRole').textContent = acct.isDev ? 'Developer (owner)' : acct.signedIn ? 'User' : 'Guest';
  $('amProvider').textContent = AUTH.provider === 'claude' ? 'Claude account' : AUTH.provider === 'firebase' ? 'Firebase' : 'This device';
  if (typeof renderFirebasePanel === 'function') renderFirebasePanel();
  $('amCredits').textContent = unlimited() ? '∞ unlimited' : acct.credits;
  $('amGen').textContent = acct.generated;
  $('amStore').textContent = STORE.mode === 'firebase' ? 'Firebase (' + CONFIG.auth.firebase.projectId + ')' : STORE.mode === 'cloud' ? 'your Claude account' : 'this browser';
  $('amLib').textContent = LIB.items.length + ' sounds · ' + LIB.playlists.length + ' playlists';
  $('devRow').style.display = acct.isDev ? 'flex' : 'none';
  $('devWhy').textContent = acct.devWhy ? 'Developer mode is on because ' + acct.devWhy + '.' : '';
  $('devSwitch').classList.toggle('on', acct.devOn);
  $('devGrant').style.display = acct.isDev ? 'block' : 'none';
  $('devUnlockRow').style.display = acct.isDev ? 'none' : 'flex';
  $('devLockRow').style.display = acct.isDev && devUnlocked() ? 'flex' : 'none';
  $('amAI').textContent = aiReady ? (sampleNs && !aiDead ? 'available' : 'unavailable' + (aiLastCode ? ' (' + aiLastCode + ')' : '') + ' \u2014 Instant engine only') : 'checking\u2026';
  $('amUid').textContent = (AUTH.user && AUTH.user.id) || 'not signed in';
  $('signInRow').style.display = acct.signedIn ? 'none' : 'flex';
  $('signOutBtn').style.display = AUTH.provider === 'local' && acct.signedIn ? '' : 'none';
  document.querySelectorAll('.cost').forEach(c => { if (c.dataset.c) c.textContent = unlimited() ? 'free' : c.dataset.c; });
}
function setupSettings() {
  document.querySelectorAll('[data-engine]').forEach(b => b.onclick = () => { if (b.disabled) return; SETTINGS.engine = b.dataset.engine; saveSettings(); updateEngineUI(); results.forEach(r => r.refresh && r.refresh()); });
  const bind = (id, key, fn) => { const el = $(id); el.value = SETTINGS[key]; el.onchange = () => { SETTINGS[key] = isNaN(+el.value) || el.value === '' ? el.value : +el.value; saveSettings(); fn && fn(); }; };
  bind('tierSel', 'tier');
  bind('styleSel', 'style');
  bind('kitSel', 'kit', () => { $('kitCustom').value = KITS.includes(SETTINGS.kit) ? '' : SETTINGS.kit; });
  bind('srSel', 'sr', () => { setSR(SETTINGS.sr); demoCache = {}; Object.keys(SAMPLES).forEach(k => { for (const p in SAMPLES[k]) if (p.startsWith('at')) delete SAMPLES[k][p]; }); results.forEach(r => r.rerenderAll()); toast('Now rendering at ' + fmtLabel()); });
  bind('bitSel', 'bits', () => results.forEach(r => r.refresh()));
  bind('loudSel', 'loud', () => { $('lufsRow').style.display = SETTINGS.loud === 'lufs' ? '' : 'none'; results.forEach(r => { r.variants.forEach(v => applyLoudness(v.rack)); r.rerenderAll(); }); });
  $('chSel').value = SETTINGS.mono ? 'mono' : 'stereo'; $('chSel').onchange = () => { SETTINGS.mono = $('chSel').value === 'mono'; saveSettings(); results.forEach(r => r.refresh()); };
  $('lufsSel').value = SETTINGS.lufs; $('lufsSel').onchange = () => { SETTINGS.lufs = +$('lufsSel').value; saveSettings(); results.forEach(r => { r.variants.forEach(v => applyLoudness(v.rack)); r.rerenderAll(); }); };
  $('lufsRow').style.display = SETTINGS.loud === 'lufs' ? '' : 'none';
  $('fixSw').classList.toggle('on', SETTINGS.autofix);
  $('fixSw').onclick = () => { SETTINGS.autofix = !SETTINGS.autofix; saveSettings(); $('fixSw').classList.toggle('on', SETTINGS.autofix); };
  KITS.forEach(k => { const o = document.createElement('option'); o.value = k; o.textContent = k || 'No style kit'; $('kitSel').appendChild(o); });
  $('kitSel').value = KITS.includes(SETTINGS.kit) ? SETTINGS.kit : '';
  $('kitCustom').value = KITS.includes(SETTINGS.kit) ? '' : SETTINGS.kit;
  $('kitCustom').onchange = () => { const v = $('kitCustom').value.trim(); if (v) { SETTINGS.kit = v; $('kitSel').value = ''; } else SETTINGS.kit = $('kitSel').value; saveSettings(); };
}
$('genBtn').onclick = () => doGenerate(1);
$('varBtn').onclick = () => doGenerate(4);
$('diagCopy').onclick = async () => {
  try { await navigator.clipboard.writeText($('diagText').textContent); toast('Report copied \u2014 paste it to me.'); }
  catch (e) { toast('Copy blocked \u2014 select the text and copy it.'); }
};
$('aiRetry').onclick = async () => {
  aiDead = false; aiLastCode = ''; sampleNs = null; aiReady = false; updateEngineUI();
  toast('Asking for the AI designer again\u2026');
  const s2 = await cu('sample'); sampleNs = s2 || null; aiReady = true;
  if (sampleNs) { aiNoJson = false; aiNoTier = false; await aiProbeLimits(); SETTINGS.engine = 'ai'; saveSettings(); toast('AI designer is back.'); }
  else toast('Still unavailable here \u2014 run Diagnose in Settings to see why.');
  updateEngineUI(); renderAccount();
};
$('uidCopy').onclick = async () => {
  const id = (AUTH.user && AUTH.user.id) || '';
  if (!id) { toast('Sign in first.'); return; }
  try { await navigator.clipboard.writeText(id); toast('User ID copied.'); } catch (e) { toast('Copy blocked \u2014 the ID is shown above.'); }
};
$('batchBtn').onclick = () => openModal('batchModal');
$('batchGo').onclick = doBatch;
$('stopBtn').onclick = () => busyCtl && busyCtl.abort();
$('prompt').addEventListener('input', updateInterp);
$('prompt').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (!busyCtl) doGenerate(1); } });
$('buyBtn').onclick = () => openModal('priceModal');
$('creditPill').onclick = () => openModal('priceModal');
$('acctBtn').onclick = () => openModal('acctModal');
$('openPricing').onclick = () => { closeModal('acctModal'); openModal('priceModal'); };
$('devSwitch').onclick = () => { acct.devOn = !acct.devOn; persistAccount(); renderAccount(); results.forEach(r => r.refresh && r.refresh()); toast(acct.devOn ? 'Developer unlimited credits on' : 'Testing as a normal user'); };
$('devUnlockBtn').onclick = async () => {
  const v = $('devPass').value; $('devPass').value = '';
  if (await tryDevPassphrase(v)) { resolveDev(null); renderAccount(); results.forEach(r => r.refresh && r.refresh()); toast('Developer mode on \u2014 unlimited credits on this device.'); }
  else toast('That passphrase did not match.');
};
$('devPass').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('devUnlockBtn').click(); } };
$('devLockBtn').onclick = () => { lockDev(); resolveDev(null); renderAccount(); results.forEach(r => r.refresh && r.refresh()); toast('Developer mode off on this device.'); };
$('grantBtn').onclick = () => { acct.credits += 100; persistAccount(); renderAccount(); toast('+100 test credits'); };
$('signInBtn').onclick = async () => {
  const n = $('signInName').value.trim(); if (!n) { toast('Enter a name first.'); return; }
  AUTH.signInLocal(n); acct.name = n; acct.signedIn = true;
  await STORE.init(AUTH.user.id); await libLoad(); await loadAccount();
  renderAccount(); renderLibrary(); toast('Signed in on this device as ' + n);
};
$('signOutBtn').onclick = async () => { AUTH.signOut(); acct.signedIn = false; acct.name = 'Guest'; await STORE.init('guest'); await libLoad(); await loadAccount(); renderAccount(); renderLibrary(); closeModal('acctModal'); };
function renderPacks() {
  $('pmCost').textContent = CONFIG.costPerGeneration; $('pmSignup').textContent = CONFIG.signupCredits;
  const p = $('packs'); p.innerHTML = '';
  CONFIG.packs.forEach(k => { const d = document.createElement('div'); d.className = 'pack'; d.innerHTML = (k.badge ? `<span class="badge">${k.badge}</span>` : '') + `<div class="c">${k.credits} <small>credits</small></div><div class="p">$${k.price}</div><button class="btn sm" style="width:100%" ${CONFIG.paymentsEnabled ? '' : 'disabled'}>${CONFIG.paymentsEnabled ? 'Buy' : 'Coming soon'}</button>`; p.appendChild(d); });
}
async function loadAccount() {
  const d = await STORE.getDoc('account');
  if (d) { acct.credits = d.credits == null ? CONFIG.signupCredits : d.credits; acct.generated = d.generated || 0; acct.created = d.created; if (d.devOn != null) acct.devOn = d.devOn; if (d.name) acct.name = d.name; acct.devFlag = d.dev === true; }
  else { acct.credits = CONFIG.signupCredits; acct.generated = 0; acct.created = Date.now(); acct.devFlag = false; persistAccount(); }
  resolveDev(d);
}

function buildSettings() {
  const s = section('⚙ Settings', { open: false });
  s.el.classList.add('flat');
  $('setHost').appendChild(s.el);
  s.body.innerHTML = `<div class="setgrid">
    <label class="sel" id="tierRow">AI quality<select id="tierSel"><option value="quick">Fast</option><option value="default">Balanced</option><option value="complex">Best</option></select></label>
    <label class="sel">Sound style<select id="styleSel"><option value="real">Realistic</option><option value="balanced">Balanced</option><option value="stylised">Stylised game</option><option value="retro">Retro</option></select></label>
    <label class="sel">Sample rate<select id="srSel"><option value="44100">44.1 kHz</option><option value="48000">48 kHz</option><option value="96000">96 kHz</option></select></label>
    <label class="sel">Bit depth<select id="bitSel"><option value="16">16-bit</option><option value="24">24-bit</option><option value="32">32-bit float</option></select></label>
    <label class="sel">Channels<select id="chSel"><option value="stereo">Stereo</option><option value="mono">Mono</option></select></label>
    <label class="sel">Normalize<select id="loudSel"><option value="peak">To peak</option><option value="lufs">To loudness (LUFS)</option></select></label>
    <label class="sel" id="lufsRow">Target loudness<select id="lufsSel"><option value="-12">-12 LUFS (loud)</option><option value="-14">-14 LUFS</option><option value="-16">-16 LUFS (game UI)</option><option value="-18">-18 LUFS</option><option value="-23">-23 LUFS (broadcast)</option></select></label>
    <label class="sel">Style kit<select id="kitSel"></select></label>
    <label class="sel">Custom style kit<input type="text" id="kitCustom" placeholder="e.g. rusty steampunk brass" maxlength="90"></label>
  </div>
  <div class="swrow"><span>AI designer — if it will not run, this says why in plain words</span><button class="btn sm" id="diagBtn">Diagnose</button></div>
  <div class="swrow" id="fixRow"><span>Listen &amp; fix — measure each result and auto-correct it once if it misses the design target</span><button class="switch sm" id="fixSw"></button></div>`;
  s.info.textContent = '';
  $('diagBtn').onclick = runDiagnose;
}
async function runDiagnose() {
  const pre = $('diagText'); pre.textContent = 'Running\u2026\n'; openModal('diagModal');
  try { const rep = await aiDiagnose(line => { pre.textContent += line + '\n'; }); pre.textContent = rep; window.__sfxDiag = rep; }
  catch (e) { pre.textContent += '\ndiagnostic itself failed: ' + ((e && e.message) || e); }
  aiReady = true; updateEngineUI(); renderAccount();
}
function renderGuide() {
  const add = w => { const p = $('prompt'); p.value = (p.value.trim() + ' ' + w).trim(); updateInterp(); showView('create'); };
  const kt = $('kwTypes'); kt.innerHTML = '';
  RECIPES.forEach(r => { const b = document.createElement('button'); b.className = 'kw'; b.textContent = r.name; b.onclick = () => add(r.kw[0].replace('pageturn', 'page turn').replace('powerup', 'power up').replace('powerdown', 'power down').replace('levelup', 'level up')); kt.appendChild(b); });
  const km = $('kwMods'); km.innerHTML = '';
  ['soft', 'punchy', 'high', 'deep', 'short', 'long', 'bright', 'dark', 'reverb', 'echo', '8-bit', 'distorted', 'bitcrushed', 'glass', 'metal', 'wood', 'plastic', 'digital', 'watery', 'rising', 'falling', 'double', 'cute', 'happy', 'spooky', 'heavenly', 'polished', 'very', '300ms', 'x4'].forEach(w => { const b = document.createElement('button'); b.className = 'kw'; b.textContent = w; b.onclick = () => add(w); km.appendChild(b); });
}

/* ===================== BOOT ===================== */
buildSettings(); renderChips(); renderDemos(); renderGuide(); renderPacks(); setupSettings(); renderAccount(); updateEngineUI(); showView('create');
(async () => {
  try {
    const u = await AUTH.init();
    if (u) { acct.name = u.name || 'You'; acct.isDev = !!u.isOwner; acct.signedIn = true; }
    await STORE.init(u ? u.id : 'guest');
    await loadAccount(); await libLoad(); await loadUserPresets();
    renderAccount(); renderLibrary();
  } catch (e) { console.warn('boot', e); }
  FB.onChange(() => renderFirebasePanel());
  FB.init().then(ok => { if (ok && FB.user) onFirebaseUser(); renderFirebasePanel(); renderAccount(); });
  cu('downloads').then(d => { dlNs = d; });
  Promise.all([cu('sample'), cu('downloads')]).then(async ([s, d]) => {
    sampleNs = s || null; dlNs = d || dlNs; aiReady = true;
    if (sampleNs) await aiProbeLimits();
    const inViewer = !!(window.claude && typeof window.claude.use === 'function');
    capsAllNull = inViewer && !s && !d;
    if (!sampleNs) {
      const b = $('aiBanner');
      b.style.display = '';
      b.innerHTML = capsAllNull
        ? 'The AI designer is off because this page was opened on its own URL. Open the artifact from the Claude conversation to use it. <button class="btn sm" id="bDiag">Diagnose</button>'
        : inViewer
          ? 'The AI designer did not start in this view. <button class="btn sm" id="bDiag">Diagnose</button>'
          : 'Self-hosted page: the AI designer needs the Claude viewer, so the Instant engine is in use.';
      const bd = $('bDiag'); if (bd) bd.onclick = runDiagnose;
    }
    renderAccount(); updateEngineUI();
  });
})();
