/* ===================== DIALOG HELPERS (alert/confirm/prompt are blocked in artifacts) ===================== */
function confirmDialog(msg, okLabel) {
  return new Promise(res => {
    $('cfText').textContent = msg; $('cfOk').textContent = okLabel || 'Delete'; $('cfInput').style.display = 'none';
    const done = v => { closeModal('confirmModal'); res(v); };
    $('cfOk').onclick = () => done(true); $('cfCancel').onclick = () => done(false);
    openModal('confirmModal');
  });
}
function promptDialog(msg, placeholder, value) {
  return new Promise(res => {
    $('cfText').textContent = msg; $('cfOk').textContent = 'Save';
    const i = $('cfInput'); i.style.display = ''; i.placeholder = placeholder || ''; i.value = value || '';
    const done = v => { closeModal('confirmModal'); i.style.display = 'none'; res(v); };
    $('cfOk').onclick = () => done(i.value.trim() || null); $('cfCancel').onclick = () => done(null);
    openModal('confirmModal'); setTimeout(() => i.focus(), 60);
  });
}

/* ===================== USER PRESETS ===================== */
const USERPRE = { list: [] };
async function loadUserPresets() { const d = await STORE.getDoc('presets'); USERPRE.list = (d && d.list) || []; }
function saveUserPresets() { STORE.setDoc('presets', { list: USERPRE.list, updated: Date.now() }); }
function rackFxSubset(rack) { const o = {}; FX_KEYS.forEach(k => { if (rack[k] && rack[k].on) o[k] = JSON.parse(JSON.stringify(rack[k])); }); return o; }

/* ===================== A/B ===================== */
function getA(v) {
  if (!v._A) { const r = cloneRack(v.baseRack || v.rack); r.edit = { on: false, start: 0, end: 1 }; v._A = { snd: processRack(v.dry, r, null), label: 'original' }; }
  return v._A;
}

/* ===================== FULL (UNTRIMMED) RENDER CACHE ===================== */
function fullSnd(v) {
  const r = cloneRack(effRack(v)); r.edit = { on: false, start: 0, end: 1 }; r.fade = { on: false, in: 0, out: 0 };
  const sig = JSON.stringify(r) + JSON.stringify(v.graph || null) + JSON.stringify(v.layerMix || null) + SR;
  if (!v._full || v._fullSig !== sig) { v._full = processRack(v.dry, r, v.graph); v._fullSig = sig; }
  return v._full;
}

/* ===================== TRIM & FADE EDITOR ===================== */
function buildTrimEditor(host, getV, onChange, onCommit) {
  host.innerHTML = '';
  const cv = document.createElement('canvas'); cv.className = 'trimcv'; host.appendChild(cv);
  const row = document.createElement('div'); row.className = 'crow';
  row.innerHTML = '<span class="dimtxt trimlbl"></span>';
  const reset = document.createElement('button'); reset.className = 'btn sm ghost'; reset.textContent = '↺ Full length';
  reset.onclick = () => { const v = getV(); v.rack.edit = { on: false, start: 0, end: 1 }; v.rack.fade = { on: false, in: 0, out: 0 }; onCommit(); draw(); };
  row.appendChild(reset); host.appendChild(row);
  const hint = document.createElement('p'); hint.className = 'note';
  hint.textContent = 'Drag the edges to trim. Drag the ◤ ◢ markers at the top to set fade in and fade out. Changes apply as you drag.';
  host.appendChild(hint);

  let peaks = null, peakSig = '';
  function draw() {
    const v = getV(), f = fullSnd(v), e = v.rack.edit, fd = v.rack.fade;
    const dpr = window.devicePixelRatio || 1, w = cv.clientWidth || 300, h = 120;
    cv.width = w * dpr; cv.height = h * dpr; const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
    const sig = v._fullSig + '|' + Math.round(w);
    if (peakSig !== sig) { const n = f.L.length, step = n / w; peaks = new Float32Array(Math.ceil(w)); for (let x = 0; x < w; x++) { let m = 0; for (let i = Math.floor(x * step); i < Math.min(n, (x + 1) * step); i++) m = Math.max(m, Math.abs(f.L[i] + f.R[i]) * 0.5); peaks[x] = m; } peakSig = sig; }
    const a = e.on ? e.start : 0, b = e.on ? e.end : 1, mid = h / 2;
    for (let x = 0; x < w; x++) {
      const p = x / w, inSel = p >= a && p <= b, amp = Math.max(1, Math.sqrt(peaks[x]) * h * 0.42);
      c.fillStyle = inSel ? '#8b6cff' : 'rgba(255,255,255,.1)';
      c.fillRect(x, mid - amp, 1, amp * 2);
    }
    const fullMs = f.dur * 1000, selMs = (b - a) * fullMs;
    const fiX = (a + (fd.on ? Math.min(fd.in, selMs / 2) / fullMs : 0)) * w, foX = (b - (fd.on ? Math.min(fd.out, selMs / 2) / fullMs : 0)) * w;
    if (fd.on && (fd.in > 0 || fd.out > 0)) {
      c.strokeStyle = 'rgba(255,181,71,.85)'; c.lineWidth = 1.5; c.beginPath();
      c.moveTo(a * w, h - 4); c.lineTo(fiX, 4); c.lineTo(foX, 4); c.lineTo(b * w, h - 4); c.stroke();
    }
    [[a, '#2fd6f0'], [b, '#2fd6f0']].forEach(([p, col]) => { c.fillStyle = col; c.fillRect(p * w - 1.5, 0, 3, h); c.beginPath(); c.arc(p * w, h / 2, 7, 0, TAU); c.fill(); });
    c.fillStyle = 'rgba(255,181,71,.95)';
    [fiX, foX].forEach(x => { c.beginPath(); c.arc(x, 6, 6, 0, TAU); c.fill(); });
    row.querySelector('.trimlbl').textContent = `${Math.round(selMs)} ms of ${Math.round(fullMs)} ms` + (fd.on && (fd.in || fd.out) ? ` · fade ${Math.round(fd.in)}/${Math.round(fd.out)} ms` : '');
  }
  let drag = null;
  const px = ev => { const r = cv.getBoundingClientRect(), t = ev.touches ? ev.touches[0] : ev; return clamp((t.clientX - r.left) / r.width, 0, 1); };
  const py = ev => { const r = cv.getBoundingClientRect(), t = ev.touches ? ev.touches[0] : ev; return clamp((t.clientY - r.top) / r.height, 0, 1); };
  const start = ev => {
    ev.preventDefault(); const v = getV(), f = fullSnd(v), e = v.rack.edit, fd = v.rack.fade;
    const x = px(ev), y = py(ev), a = e.on ? e.start : 0, b = e.on ? e.end : 1, fullMs = f.dur * 1000, selMs = (b - a) * fullMs;
    const fiP = a + (fd.on ? Math.min(fd.in, selMs / 2) / fullMs : 0), foP = b - (fd.on ? Math.min(fd.out, selMs / 2) / fullMs : 0);
    const cands = y < 0.28 ? [['fi', fiP], ['fo', foP], ['a', a], ['b', b]] : [['a', a], ['b', b], ['fi', fiP], ['fo', foP]];
    let best = null, bd = 0.08;
    cands.forEach(([k, p]) => { const d = Math.abs(p - x); if (d < bd) { bd = d; best = k; } });
    drag = best || (x < (a + b) / 2 ? 'a' : 'b');
    move(ev);
  };
  const move = ev => {
    if (!drag) return; ev.preventDefault();
    const v = getV(), f = fullSnd(v), e = v.rack.edit, fd = v.rack.fade, x = px(ev), fullMs = f.dur * 1000;
    if (!e.on) { e.on = true; e.start = 0; e.end = 1; }
    if (drag === 'a') e.start = clamp(x, 0, e.end - 0.01);
    else if (drag === 'b') e.end = clamp(x, e.start + 0.01, 1);
    else { const selMs = (e.end - e.start) * fullMs; fd.on = true; if (drag === 'fi') fd.in = Math.round(clamp((x - e.start) * fullMs, 0, selMs / 2)); else fd.out = Math.round(clamp((e.end - x) * fullMs, 0, selMs / 2)); }
    e.start = +e.start.toFixed(4); e.end = +e.end.toFixed(4);
    if (e.start === 0 && e.end === 1) e.on = false;
    if (!fd.in && !fd.out) fd.on = false;
    draw(); onChange();
  };
  const end = () => { if (drag) { drag = null; onCommit(); draw(); } };
  cv.addEventListener('mousedown', start); cv.addEventListener('touchstart', start, { passive: false });
  window.addEventListener('mousemove', move); cv.addEventListener('touchmove', move, { passive: false });
  window.addEventListener('mouseup', end); cv.addEventListener('touchend', end);
  return draw;
}

/* ===================== ANALYSIS VIEW (spectrum + meters) ===================== */
function buildAnalysis(host, getV) {
  host.innerHTML = `<div class="anrow"><div class="seg tiny anmode"><button data-m="spec" class="on">Spectrum</button><button data-m="comp">A/B overlay</button></div><span class="dimtxt anlbl"></span></div>
    <canvas class="speccv"></canvas>
    <div class="meters"></div><div class="kvs"></div>`;
  const cv = host.querySelector('.speccv'), meters = host.querySelector('.meters'), kvs = host.querySelector('.kvs');
  let mode = 'spec';
  host.querySelectorAll('.anmode button').forEach(b => b.onclick = () => { mode = b.dataset.m; host.querySelectorAll('.anmode button').forEach(x => x.classList.toggle('on', x === b)); render(); });
  const BINS = 110;
  function curve(c, data, w, h, col, fill) {
    c.beginPath(); c.moveTo(0, h);
    for (let i = 0; i < data.length; i++) c.lineTo(i / (data.length - 1) * w, h - data[i] * (h - 6) - 3);
    c.lineTo(w, h);
    if (fill) { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, fill); g.addColorStop(1, 'rgba(139,108,255,0)'); c.fillStyle = g; c.fill(); }
    c.strokeStyle = col; c.lineWidth = 1.6; c.stroke();
  }
  function render() {
    const v = getV(), a = analyze(v.snd);
    const dpr = window.devicePixelRatio || 1, w = cv.clientWidth || 300, h = 140;
    cv.width = w * dpr; cv.height = h * dpr; const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
    c.strokeStyle = 'rgba(255,255,255,.07)'; c.fillStyle = 'rgba(255,255,255,.28)'; c.font = '9px ui-monospace,monospace';
    [100, 1000, 10000].forEach(f => { const x = Math.log(f / 30) / Math.log(Math.min(20000, SR / 2) / 30) * w; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); c.fillText(f >= 1000 ? (f / 1000) + 'k' : f, x + 2, h - 3); });
    const sp = spectrumOf(v.snd, BINS);
    if (sp) curve(c, sp, w, h, '#2fd6f0', 'rgba(47,214,240,.35)');
    if (mode === 'comp') { const A = getA(v), spa = spectrumOf(A.snd, BINS); if (spa) curve(c, spa, w, h, 'rgba(255,181,71,.9)'); }
    host.querySelector('.anlbl').textContent = mode === 'comp' ? 'cyan = now · amber = A (' + getA(v).label + ')' : 'peak-hold spectrum';
    const mk = (lbl, val, lo, hi, unit, col, mark) => {
      const p = clamp((val - lo) / (hi - lo), 0, 1) * 100;
      return `<div class="meter"><span>${lbl}</span><div class="mbar"><i style="width:${p}%;background:${col}"></i>${mark != null ? `<u style="left:${clamp((mark - lo) / (hi - lo), 0, 1) * 100}%"></u>` : ''}</div><b>${val.toFixed(1)} ${unit}</b></div>`;
    };
    const corrCol = a.corr < 0 ? 'var(--bad)' : a.corr < 0.4 ? 'var(--warm)' : 'linear-gradient(90deg,#2fd6f0,#3ee08f)';
    meters.innerHTML = mk('Peak', a.peakDb, -40, 0, 'dB', a.peakDb > -0.3 ? 'var(--bad)' : 'linear-gradient(90deg,#8b6cff,#2fd6f0)')
      + mk('Loudness', a.lufs, -40, -6, 'LUFS', 'linear-gradient(90deg,#2fd6f0,#3ee08f)', SETTINGS.loud === 'lufs' ? SETTINGS.lufs : null)
      + mk('Phase', a.corr, -1, 1, '', corrCol, 0)
      + mk('Mono fold', a.monoLossDb, -12, 0, 'dB', a.monoLossDb < -3 ? 'var(--bad)' : a.monoLossDb < -1 ? 'var(--warm)' : 'linear-gradient(90deg,#2fd6f0,#3ee08f)');
    const verdict = a.monoLossDb < -3 ? 'Loses ' + Math.abs(a.monoLossDb) + ' dB folded to mono — check it on one speaker.' : a.corr < 0 ? 'Out of phase: parts will cancel in mono.' : 'Safe in mono.';
    kvs.innerHTML = `<div class="kv"><span>Length</span><b>${a.durationMs} ms (audible ${a.effectiveMs})</b></div>
      <div class="kv"><span>Attack</span><b>${a.attackMs} ms</b></div>
      <div class="kv"><span>Brightness</span><b>${a.centroidHz} Hz centroid</b></div>
      <div class="kv"><span>Character</span><b>${a.noisiness > 0.35 ? 'noise-like' : a.noisiness > 0.15 ? 'tone + noise' : 'tonal'} (${a.noisiness})</b></div>
      <div class="kv"><span>Hits</span><b>${a.onsets}</b></div>
      <div class="kv"><span>Format</span><b>${fmtLabel()}</b></div>
      ${v.kit ? `<div class="kv"><span>Style kit</span><b>${esc(v.kit)}</b></div>` : ''}
      ${v.snd.loop ? '<div class="kv"><span>Loop</span><b>seamless, points in the WAV</b></div>' : ''}
      ${v.fixed ? '<div class="kv"><span>Auto-fix</span><b>corrected once</b></div>' : ''}
      <p class="note">${verdict}</p>`;
  }
  return render;
}

/* ===================== IN-CONTEXT PREVIEW ===================== */
let bedBuf = null, bedSrc = null, bedGain = null;
function makeBed() {
  if (bedBuf && bedBuf.sampleRate === SR) return bedBuf;
  const dur = 8, n = Math.floor(dur * SR), L = new Float32Array(n), R = new Float32Array(n);
  const notes = [110, 164.81, 220, 277.18, 329.63], rnd = mulberry32(7);
  notes.forEach((f, i) => {
    const pan = (i / (notes.length - 1)) * 1.4 - 0.7, ang = (pan + 1) * Math.PI / 4;
    let ph = rnd(), ph2 = rnd();
    for (let s = 0; s < n; s++) {
      const t = s / SR, env = 0.5 + 0.5 * Math.sin(TAU * (0.05 + i * 0.013) * t);
      const v = (Math.sin(TAU * ph) * 0.6 + Math.sin(TAU * ph2) * 0.4) * env * 0.055;
      ph += f / SR; if (ph >= 1) ph -= 1; ph2 += f * 2.002 / SR; if (ph2 >= 1) ph2 -= 1;
      L[s] += v * Math.cos(ang); R[s] += v * Math.sin(ang);
    }
  });
  const lp = [new Biquad(), new Biquad()]; lp[0].set('lp', 1400, 0.7); lp[1].set('lp', 1400, 0.7);
  for (let i = 0; i < n; i++) { L[i] = lp[0].p(L[i]); R[i] = lp[1].p(R[i]); }
  const fade = Math.round(0.4 * SR);
  for (let i = 0; i < fade; i++) { const g = i / fade; L[i] *= g; R[i] *= g; L[n - 1 - i] *= g; R[n - 1 - i] *= g; }
  const c = getCtx(); bedBuf = c.createBuffer(2, n, SR); bedBuf.getChannelData(0).set(L); bedBuf.getChannelData(1).set(R);
  return bedBuf;
}
function bedOn(vol) {
  const c = getCtx(); bedOff();
  bedGain = c.createGain(); bedGain.gain.value = vol; bedGain.connect(c.destination);
  bedSrc = c.createBufferSource(); bedSrc.buffer = makeBed(); bedSrc.loop = true; bedSrc.connect(bedGain); bedSrc.start();
}
function bedOff() { if (bedSrc) { try { bedSrc.stop(); } catch (e) { } bedSrc = null; } bedGain = null; }
const SCENES = {
  Menu: `<div class="mk-title">SHADOW KEEP</div>
    <button class="mk-btn" data-s="confirm">▶ Continue</button>
    <button class="mk-btn" data-s="confirm">⚔ New Game</button>
    <button class="mk-btn" data-s="hover">⚙ Settings</button>
    <div class="mk-row"><span>Music</span><button class="switch sm mk-toggle" data-s="toggle"></button></div>
    <button class="mk-btn ghost" data-s="back">← Back</button>`,
  HUD: `<div class="mk-hud"><div class="mk-bar"><i style="width:68%"></i></div><span class="mk-coin" data-s="coin">🪙 1,240</span></div>
    <div class="mk-scene"><button class="mk-chest" data-s="open">🧰<span>Open chest</span></button>
    <button class="mk-chest" data-s="pickup">💎<span>Pick up</span></button></div>
    <div class="mk-row"><button class="mk-btn sm" data-s="alert">⚠ Alert</button><button class="mk-btn sm" data-s="error">✖ Damage</button></div>`,
  Inventory: `<div class="mk-grid">${Array.from({ length: 12 }).map((_, i) => `<button class="mk-slot" data-s="slot">${['🗡', '🛡', '🧪', '📜', '💍', '🍖', '🔑', '🏹', '💎', '🪙', '🧿', '🪄'][i]}</button>`).join('')}</div>
    <div class="mk-row"><button class="mk-btn sm" data-s="equip">Equip</button><button class="mk-btn sm" data-s="drop">Drop</button><button class="mk-btn sm ghost" data-s="close">Close</button></div>`
};
function buildPreview(host, getV) {
  host.innerHTML = `<div class="anrow"><div class="seg tiny scsel">${Object.keys(SCENES).map((k, i) => `<button data-sc="${k}"${i ? '' : ' class="on"'}>${k}</button>`).join('')}</div>
    <label class="kp"><span>Music bed</span><button class="switch sm bedsw"></button></label></div>
    <div class="mockup"></div>
    <div class="sl bedvol" style="display:none"><label>Music level<b>-18 dB</b></label><input type="range" min="-40" max="-6" step="1" value="-18"></div>
    <p class="note">Tap anything in the mock-up to hear the current take where it would actually play.</p>`;
  const mock = host.querySelector('.mockup');
  let scene = 'Menu';
  const paint = () => {
    mock.innerHTML = SCENES[scene];
    mock.querySelectorAll('[data-s]').forEach(el => el.addEventListener('click', ev => {
      if (el.classList.contains('mk-toggle')) el.classList.toggle('on');
      el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 180);
      play(getV().snd);
    }));
  };
  host.querySelectorAll('.scsel button').forEach(b => b.onclick = () => { scene = b.dataset.sc; host.querySelectorAll('.scsel button').forEach(x => x.classList.toggle('on', x === b)); paint(); });
  const sw = host.querySelector('.bedsw'), vol = host.querySelector('.bedvol'), inp = vol.querySelector('input'), lab = vol.querySelector('b');
  sw.onclick = () => { const on = !sw.classList.contains('on'); sw.classList.toggle('on', on); vol.style.display = on ? '' : 'none'; if (on) bedOn(Math.pow(10, +inp.value / 20)); else bedOff(); };
  inp.oninput = () => { lab.textContent = inp.value + ' dB'; if (bedGain) bedGain.gain.value = Math.pow(10, +inp.value / 20); };
  paint();
  return paint;
}
