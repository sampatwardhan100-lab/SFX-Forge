/* ---------- dry render (with layer mixer) ---------- */
function mixVoices(voices, mix) {
  if (!mix || !Object.keys(mix).length) return voices;
  const solo = Object.keys(mix).filter(k => mix[k].solo);
  return voices.filter(v => { const m = mix[v.li]; if (solo.length) return solo.includes(String(v.li)); return !(m && m.mute); })
    .map(v => { const m = mix[v.li]; return m && m.gain != null && m.gain !== 0 ? Object.assign({}, v, { gain: v.gain * Math.pow(10, m.gain / 20) }) : v; });
}
function renderDry(voices, seed) {
  // One voice missing t or dur used to make `end` NaN, which produced a zero-length
  // buffer and a silent render with no error anywhere. Ignore malformed voices instead.
  let end = 0.01;
  for (const v of voices) { const e = (+v.t || 0) + (+v.dur || 0); if (isFinite(e)) end = Math.max(end, e); }
  const len = Math.ceil(Math.min(8, end + 0.02) * SR);
  const L = new Float32Array(len), R = new Float32Array(len);
  const rand = mulberry32(seed >>> 0);
  for (const v of voices) renderVoice(L, R, v, rand);
  return { L, R };
}

/* ---------- effects rack ---------- */
function defaultRack() {
  return {
    reverse: { on: false },
    speed: { on: false, rate: 1, keepPitch: false },
    pitch: { on: false, semis: 0, cents: 0, mix: 1 },
    harm: { on: false, v1: 4, v2: 7, mix: 0.5, spread: 0.02 },
    doubler: { on: false, detune: 8, delay: 0.018, width: 1, mix: 0.6 },
    eq: { on: false, lowCut: 20, highCut: 20000, low: 0, high: 0 },
    drive: { on: false, amount: 0.3, mix: 1 },
    crush: { on: false, bits: 8, down: 2 },
    comp: { on: false, thresh: -18, ratio: 4 },
    trans: { on: false, attack: 0, punch: 0, decay: 0, sustain: 0, release: 0 },
    sub: { on: false, freq: 55, amount: 0.5, drop: 0.3, tight: 25 },
    chorus: { on: false, rate: 1.2, depth: 0.5, mix: 0.4 },
    flanger: { on: false, rate: 0.3, depth: 0.7, fb: 0.5, mix: 0.5 },
    phaser: { on: false, rate: 0.6, depth: 0.7, fb: 0.4, stages: 6, mix: 0.6 },
    tremolo: { on: false, rate: 8, depth: 0.5 },
    doppler: { on: false, mode: 'pass', speed: 40, distance: 5, amount: 1 },
    delay: { on: false, time: 0.2, fb: 0.35, mix: 0.25, pp: true },
    reverb: { on: false, size: 0.5, damp: 0.4, pre: 0.01, mix: 0.25 },
    width: { on: false, amount: 1 },
    edit: { on: false, start: 0, end: 1 },
    loop: { on: false, cross: 120, len: 0, flat: 0 },
    fade: { on: false, in: 0, out: 0 },
    out: { mode: 'peak', level: -1, lufs: -16, limiter: true, ceiling: -1 }
  };
}
const cloneRack = r => JSON.parse(JSON.stringify(r));
function upgradeRack(r) { const d = defaultRack(); if (!r) return d; for (const k in d) r[k] = Object.assign({}, d[k], r[k] || {}); if (r.out.normalize === false) r.out.mode = 'off'; delete r.out.normalize; return r; }
function rackFromLegacy(fx) {
  const r = defaultRack();
  if (fx.reverb && fx.reverb.mix > 0.01) Object.assign(r.reverb, { on: true, mix: fx.reverb.mix, size: fx.reverb.size, damp: fx.reverb.damp == null ? 0.4 : fx.reverb.damp });
  if (fx.delay && fx.delay.mix > 0.01) Object.assign(r.delay, { on: true, time: fx.delay.time, fb: fx.delay.fb, mix: fx.delay.mix, pp: !!fx.delay.pp });
  if (fx.drive > 0.01) Object.assign(r.drive, { on: true, amount: fx.drive });
  if ((fx.bits && fx.bits < 16) || fx.down > 1) Object.assign(r.crush, { on: true, bits: fx.bits || 16, down: fx.down || 1 });
  if ((fx.lp && fx.lp < 19000) || (fx.hp && fx.hp > 30)) Object.assign(r.eq, { on: true, lowCut: Math.max(20, fx.hp || 20), highCut: Math.min(20000, fx.lp || 20000) });
  return r;
}

function hermite(x, pos) {
  const i = Math.floor(pos), f = pos - i, n = x.length;
  if (i < 0 || i >= n) return 0;
  const xm = x[i - 1 < 0 ? 0 : i - 1], x0 = x[i], x1 = i + 1 < n ? x[i + 1] : 0, x2 = i + 2 < n ? x[i + 2] : 0;
  const c = (x1 - xm) * 0.5, v = x0 - x1, w = c + v, a = w + v + (x2 - x0) * 0.5, b = w + a;
  return ((a * f - b) * f + c) * f + x0;
}
function resample(ch, ratio) {
  const n = Math.max(1, Math.floor(ch[0].length / ratio));
  return ch.map(x => { const y = new Float32Array(n); for (let i = 0; i < n; i++) y[i] = hermite(x, i * ratio); return y; });
}
function stretch(ch, k) {
  const x0 = ch[0], len = x0.length;
  const N = Math.pow(2, Math.round(Math.log2(0.042 * SR))), Hs = N >> 2, Ha = Hs / k, tol = N >> 3;
  const outLen = Math.ceil(len * k), padLen = outLen + N * 2;
  const w = new Float32Array(N); for (let i = 0; i < N; i++) w[i] = 0.5 - 0.5 * Math.cos(TAU * i / N);
  const mono = new Float32Array(len); for (let i = 0; i < len; i++) { let s = 0; for (const c of ch) s += c[i]; mono[i] = s; }
  const ys = ch.map(() => new Float32Array(padLen)), ws = new Float32Array(padLen);
  let prev = 0;
  for (let m = 0; ; m++) {
    const outPos = m * Hs; let inPos = Math.round(m * Ha);
    if (inPos >= len || outPos >= padLen - N) break;
    if (m > 0) {
      const nat = prev + Hs; let best = 0, bc = -Infinity;
      for (let d = -tol; d <= tol; d += 4) {
        const p = inPos + d; if (p < 0) continue; let c = 0;
        for (let i = 0; i < N; i += 4) { const a = nat + i < len ? mono[nat + i] : 0, b = p + i < len ? mono[p + i] : 0; c += a * b; }
        if (c > bc) { bc = c; best = d; }
      }
      inPos = Math.max(0, inPos + best);
    }
    for (let i = 0; i < N; i++) { const idx = inPos + i; if (idx >= len) break; ws[outPos + i] += w[i]; for (let c = 0; c < ch.length; c++) ys[c][outPos + i] += ch[c][idx] * w[i]; }
    prev = inPos;
  }
  return ys.map(y => { const o = new Float32Array(outLen); for (let i = 0; i < outLen; i++) o[i] = ws[i] > 1e-3 ? y[i] / Math.max(ws[i], 0.5) : 0; return o; });
}
function fit(ch, n) { return ch.map(x => { if (x.length === n) return x; const y = new Float32Array(n); y.set(x.length > n ? x.subarray(0, n) : x); return y; }); }
function pitchShift(ch, semis) { const r = st(semis); if (Math.abs(r - 1) < 1e-4) return ch.map(x => x.slice()); return fit(stretch(resample(ch, r), r), ch[0].length); }
function pad(ch, extra) { const n = ch[0].length + Math.ceil(extra * SR); return ch.map(x => { const y = new Float32Array(n); y.set(x); return y; }); }

/* ---------- automation graph (volume / pitch / brightness) ---------- */
function curveAt(pts, x, def) { if (!pts || !pts.length) return def; if (x <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const a = pts[i - 1], b = pts[i]; return a[1] + (b[1] - a[1]) * ((x - a[0]) / Math.max(1e-6, b[0] - a[0])); } return pts[pts.length - 1][1]; }
const graphActive = g => g && g.on && ['vol', 'pitch', 'bright'].some(k => g[k] && g[k].length);
function applyGraph(ch, g) {
  const len = ch[0].length; let out;
  if (g.pitch && g.pitch.length) {
    const ys = ch.map(() => []); let pos = 0;
    while (pos < len - 1 && ys[0].length < len * 4) { const r = st(curveAt(g.pitch, pos / len, 0)); for (let c = 0; c < ch.length; c++) ys[c].push(hermite(ch[c], pos)); pos += r; }
    out = ys.map(a => Float32Array.from(a));
    // map output index to source fraction for the other lanes
    let p = 0; const n = out[0].length, frac = new Float32Array(n); for (let i = 0; i < n; i++) { frac[i] = p / len; p += st(curveAt(g.pitch, p / len, 0)); }
    out._frac = frac;
  } else { out = ch.map(x => x.slice()); }
  const n = out[0].length, frac = out._frac;
  if (g.vol && g.vol.length) for (let i = 0; i < n; i++) { const v = curveAt(g.vol, frac ? frac[i] : i / n, 1); for (const x of out) x[i] *= v; }
  if (g.bright && g.bright.length) out.forEach(x => { const f = new Biquad(); for (let i = 0; i < n; i++) { if ((i & 31) === 0) { const b = clamp(curveAt(g.bright, frac ? frac[i] : i / n, 1), 0, 1); f.set('lp', 120 * Math.pow(20000 / 120, b), 0.707); } x[i] = f.p(x[i]); } });
  return out.map(x => x);
}

/* ---------- effects ---------- */
function fxEQ(ch, e) {
  ch.forEach(x => {
    const fs = [];
    if (e.lowCut > 25) { const a = new Biquad(); a.set('hp', e.lowCut, 0.707); fs.push(a); }
    if (e.highCut < 19500) { const a = new Biquad(); a.set('lp', e.highCut, 0.707); fs.push(a); }
    if (Math.abs(e.low) > 0.1) { const a = new Biquad(); a.set('lowshelf', 220, 0.707, e.low); fs.push(a); }
    if (Math.abs(e.high) > 0.1) { const a = new Biquad(); a.set('highshelf', 4500, 0.707, e.high); fs.push(a); }
    for (let i = 0; i < x.length; i++) { let v = x[i]; for (const f of fs) v = f.p(v); x[i] = v; }
  });
}
function fxDrive(ch, d) { const k = 1 + d.amount * 12, nk = Math.tanh(k), m = d.mix == null ? 1 : d.mix; ch.forEach(x => { for (let i = 0; i < x.length; i++) x[i] = x[i] * (1 - m) + m * Math.tanh(x[i] * k) / nk; }); }
function fxCrush(ch, c) { const q = c.bits < 16 ? Math.pow(2, c.bits - 1) : 0, dn = Math.max(1, Math.round(c.down)); ch.forEach(x => { let h = 0; for (let i = 0; i < x.length; i++) { if (i % dn === 0) { h = x[i]; if (q) h = Math.round(h * q) / q; } x[i] = h; } }); }
function fxComp(ch, c) {
  let pk = 0; ch.forEach(x => { for (let i = 0; i < x.length; i++) pk = Math.max(pk, Math.abs(x[i])); }); if (pk <= 0) return;
  const att = Math.exp(-1 / (0.003 * SR)), rel = Math.exp(-1 / (0.09 * SR)); let env = 0; const n = ch[0].length;
  for (let i = 0; i < n; i++) {
    let lv = 0; for (const x of ch) lv = Math.max(lv, Math.abs(x[i]) / pk);
    env = lv > env ? att * env + (1 - att) * lv : rel * env + (1 - rel) * lv;
    const db = 20 * Math.log10(env + 1e-9); let g = 1;
    if (db > c.thresh) g = Math.pow(10, -((db - c.thresh) * (1 - 1 / c.ratio)) / 20);
    for (const x of ch) x[i] *= g;
  }
}
/* transient shaper: reshapes attack / punch / decay / sustain / release per hit */
function fxTransient(ch, T) {
  const n = ch[0].length; if (n < 8) return;
  const env = new Float32Array(n), slow = new Float32Array(n);
  const aF = Math.exp(-1 / (0.0008 * SR)), rF = Math.exp(-1 / (0.025 * SR));
  const aS = Math.exp(-1 / (0.03 * SR)), rS = Math.exp(-1 / (0.25 * SR));
  let e = 0, sv = 0, peak = 0;
  for (let i = 0; i < n; i++) {
    let m = 0; for (const x of ch) { const v = Math.abs(x[i]); if (v > m) m = v; }
    e = m > e ? aF * e + (1 - aF) * m : rF * e + (1 - rF) * m; env[i] = e; if (e > peak) peak = e;
    sv = e > sv ? aS * sv + (1 - aS) * e : rS * sv + (1 - rS) * e; slow[i] = sv;
  }
  if (!(peak > 0)) return;
  const thr = peak * 0.06, gap = Math.round(0.03 * SR), onsets = [];
  let last = -1e9;
  for (let i = 1; i < n; i++) if (env[i] > thr && env[i] > slow[i] * 1.35 && env[i] > env[i - 1] && i - last > gap) { onsets.push(i); last = i; }
  if (!onsets.length) onsets.push(0);
  const dbA = T.attack * 14, dbP = T.punch * 12, dbD = T.decay * 12, dbS = T.sustain * 12, dbR = T.release * 14;
  const sc = Math.exp(-1 / (0.0015 * SR));
  let oi = 0, gs = 1;
  for (let i = 0; i < n; i++) {
    while (oi + 1 < onsets.length && onsets[oi + 1] <= i) oi++;
    const t = (i - onsets[oi]) / SR;
    const wA = Math.exp(-t / 0.006);
    const wP = t < 0.004 ? 0 : Math.exp(-Math.pow((t - 0.028) / 0.022, 2));
    const wD = Math.exp(-Math.pow((t - 0.13) / 0.09, 2));
    const wS = 1 / (1 + Math.exp(-(t - 0.26) / 0.05));
    const tail = t > 0.08 ? clamp(1 - env[i] / (slow[i] * 2 + 1e-9), 0, 1) : 0;
    let db = dbA * wA + dbP * wP + dbD * wD + dbS * wS + dbR * tail;
    db *= clamp(env[i] / (thr * 2 + 1e-9), 0, 1);
    const g = Math.pow(10, db / 20);
    gs = sc * gs + (1 - sc) * g;
    for (const x of ch) x[i] *= gs;
  }
}
/* sub bass: an enveloped sub oscillator under the low band, plus a tightening high-pass */
function fxSub(ch, S) {
  const n = ch[0].length; if (n < 8) return;
  const l1 = new Biquad(), l2 = new Biquad(); l1.set('lp', Math.min(S.freq * 2.5, SR * 0.4), 0.707); l2.set('lp', Math.min(S.freq * 2.5, SR * 0.4), 0.707);
  const env = new Float32Array(n); let e = 0, pk = 0;
  const a = Math.exp(-1 / (0.002 * SR)), r = Math.exp(-1 / (0.12 * SR));
  for (let i = 0; i < n; i++) {
    let m = 0; for (const x of ch) m += x[i];
    const low = l2.p(l1.p(m / ch.length)), v = Math.abs(low);
    e = v > e ? a * e + (1 - a) * v : r * e + (1 - r) * v; env[i] = e; if (e > pk) pk = e;
  }
  if (!(pk > 0)) return;
  const h1 = new Biquad(), h2 = new Biquad(); h1.set('hp', S.tight, 0.707); h2.set('hp', S.tight, 0.707);
  let ph = 0; const g = S.amount * 1.7;
  for (let i = 0; i < n; i++) {
    const t = i / SR, f = S.freq * (1 + S.drop * Math.exp(-t / 0.09));
    ph += f / SR; if (ph >= 1) ph -= 1;
    const sub = (Math.sin(TAU * ph) + 0.18 * Math.sin(TAU * 2 * ph)) * (env[i] / pk) * g;
    ch[0][i] = h1.p(ch[0][i] + sub); if (ch[1]) ch[1][i] = h2.p(ch[1][i] + sub);
  }
}
function modDelay(ch, base, depth, rate, fb, mix, maxS) {
  const md = Math.ceil(maxS * SR) + 4;
  ch.forEach((x, ci) => {
    const buf = new Float32Array(md); let wi = 0; const ph = ci * Math.PI / 2;
    for (let i = 0; i < x.length; i++) {
      const dly = (base + depth * (0.5 + 0.5 * Math.sin(TAU * rate * i / SR + ph))) * SR;
      let rp = wi - dly; while (rp < 0) rp += md; const i0 = Math.floor(rp), f = rp - i0;
      const wet = buf[i0 % md] * (1 - f) + buf[(i0 + 1) % md] * f;
      buf[wi] = x[i] + wet * fb; wi = (wi + 1) % md;
      x[i] = (x[i] + wet * mix) / (1 + mix * 0.5);
    }
  });
}
function fxPhaser(ch, p) {
  const stages = clamp(Math.round(p.stages), 2, 12);
  ch.forEach((x, ci) => {
    const xs = new Float32Array(stages), ys = new Float32Array(stages); let fbv = 0; const ph = ci * Math.PI / 2;
    for (let i = 0; i < x.length; i++) {
      const lfo = 0.5 + 0.5 * Math.sin(TAU * p.rate * i / SR + ph);
      const fc = 250 * Math.pow(16 * (0.25 + p.depth), lfo);
      const tn = Math.tan(Math.PI * Math.min(fc, SR * 0.45) / SR), a = (1 - tn) / (1 + tn);
      let v = x[i] + fbv * p.fb;
      for (let s = 0; s < stages; s++) { const y = a * v + xs[s] - a * ys[s]; xs[s] = v; ys[s] = y; v = y; }
      fbv = v; x[i] = (x[i] + v * p.mix) / (1 + p.mix * 0.6);
    }
  });
}
function fxTremolo(ch, t) { ch.forEach((x, ci) => { for (let i = 0; i < x.length; i++) x[i] *= 1 - t.depth * (0.5 + 0.5 * Math.sin(TAU * t.rate * i / SR + (ci ? 0.6 : 0))); }); }
function fxPitch(ch, p) {
  const sh = pitchShift(ch, p.semis + (p.cents || 0) / 100), m = clamp(p.mix, 0, 1);
  if (m >= 0.999) return sh;
  return ch.map((x, c) => { const y = new Float32Array(x.length); for (let i = 0; i < x.length; i++) y[i] = x[i] * (1 - m) + sh[c][i] * m; return y; });
}
function fxHarm(ch, h) {
  const n = ch[0].length, voices = [[h.v1, 0.72, 0.28, 0], [h.v2, 0.28, 0.72, h.spread]].filter(v => Math.abs(v[0]) > 0.01);
  if (!voices.length) return ch;
  const out = ch.map(x => x.slice()), mono = [new Float32Array(n)];
  for (let i = 0; i < n; i++) { let s = 0; for (const x of ch) s += x[i]; mono[0][i] = s / ch.length; }
  voices.forEach(([semi, gl, gr, dly]) => {
    const y = pitchShift(mono, semi)[0], d = Math.round(dly * SR), g = h.mix / voices.length * 1.3;
    for (let i = 0; i < n; i++) { const j = i - d; const s = j >= 0 ? y[j] : 0; out[0][i] += s * g * gl * 1.4; if (out[1]) out[1][i] += s * g * gr * 1.4; }
  });
  return out;
}
function fxDoubler(ch, d) {
  const n = ch[0].length, rate = 0.35, cents = d.detune, A = (cents * 0.000578) / (TAU * rate), base = d.delay;
  const md = Math.ceil((base + A * 2 + 0.01) * SR) + 4;
  const mono = new Float32Array(n); for (let i = 0; i < n; i++) { let s = 0; for (const x of ch) s += x[i]; mono[i] = s / ch.length; }
  const copies = [0, Math.PI].map((ph, k) => {
    const y = new Float32Array(n);
    for (let i = 0; i < n; i++) { const dl = (base * (k ? 1.37 : 1) + A * (1 + Math.sin(TAU * rate * i / SR + ph))) * SR; y[i] = hermite(mono, i - dl); }
    return y;
  });
  const w = clamp(d.width, 0, 1), m = d.mix;
  for (let i = 0; i < n; i++) {
    const a = copies[0][i], b = copies[1][i];
    ch[0][i] += m * (a * (1 + w) / 2 + b * (1 - w) / 2);
    if (ch[1]) ch[1][i] += m * (b * (1 + w) / 2 + a * (1 - w) / 2);
  }
  return ch;
}
function fxDoppler(ch, D) {
  const n = ch[0].length, durS = n / SR, c = 343, v = clamp(D.speed, 1, 340), d = clamp(D.distance, 0.5, 200), amt = clamp(D.amount, 0, 1);
  const tc = D.mode === 'approach' ? durS : D.mode === 'recede' ? 0 : durS / 2;
  const mono = new Float32Array(n); for (let i = 0; i < n; i++) { let s = 0; for (const x of ch) s += x[i]; mono[i] = s / ch.length; }
  const rAt = t => { const x = v * (t - tc); return { x, r: Math.sqrt(x * x + d * d) }; };
  let tauMin = Infinity, tauMax = 0; for (let k = 0; k <= 64; k++) { const { r } = rAt(durS * k / 64); tauMin = Math.min(tauMin, r / c); tauMax = Math.max(tauMax, r / c); }
  const outN = n + Math.ceil((tauMax - tauMin) * SR) + 2;
  const L = new Float32Array(outN), R = new Float32Array(outN), lp = [new Biquad(), new Biquad()];
  // solve emission time for each output time by fixed-point iteration
  let te = 0;
  for (let i = 0; i < outN; i++) {
    const to = i / SR;
    for (let k = 0; k < 3; k++) { const { r } = rAt(te); te = to - (r / c - tauMin); }
    const { x, r } = rAt(te), s = hermite(mono, te * SR);
    const gain = lerp(1, d / r, amt), pan = clamp(x / r, -1, 1) * amt, ang = (pan + 1) * Math.PI / 4;
    if ((i & 63) === 0) { const fc = lerp(20000, Math.max(1500, 20000 * Math.pow(d / r, 0.8)), amt); lp[0].set('lp', fc, 0.707); lp[1].set('lp', fc, 0.707); }
    const y = s * gain * Math.SQRT2;
    L[i] = lp[0].p(y * Math.cos(ang)); R[i] = lp[1].p(y * Math.sin(ang));
  }
  return [L, R];
}
function fxDelay(ch, D) {
  const d = Math.max(1, Math.round(D.time * SR)), fb = clamp(D.fb, 0, 0.9); const [L, R] = ch.length > 1 ? ch : [ch[0], ch[0]];
  const bl = new Float32Array(d), br = new Float32Array(d); let idx = 0, lpL = 0, lpR = 0;
  for (let i = 0; i < L.length; i++) {
    const dl = bl[idx], dr = br[idx]; lpL += (dl - lpL) * 0.6; lpR += (dr - lpR) * 0.6;
    if (D.pp) { bl[idx] = (L[i] + R[i]) * 0.5 + lpR * fb; br[idx] = lpL * fb; } else { bl[idx] = L[i] + lpL * fb; br[idx] = R[i] + lpR * fb; }
    idx = (idx + 1) % d; L[i] += dl * D.mix; if (R !== L) R[i] += dr * D.mix;
  }
}
function fxReverb(ch, V) {
  const sc = SR / 44100;
  // "size" has to mean something across its whole range. Feedback alone, starting at
  // 0.7, made the smallest room almost as long as the biggest — a 24 ms click came back
  // with a 330 ms tail at size 0.05. Scale the comb delays with size as well, so a small
  // room really is short and close, and let feedback start low enough to decay quickly.
  const sz = clamp(V.size, 0, 1), room = 0.32 + sz * 0.88;
  const combs = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617].map(c => Math.max(8, Math.round(c * sc * room))),
    aps = [556, 441, 341, 225].map(c => Math.max(4, Math.round(c * sc * room))), sp = Math.round(23 * sc);
  const fb = 0.26 + sz * 0.66, d = clamp(V.damp, 0, 1), wet = clamp(V.mix, 0, 1) * 3;
  const mk = len => ({ b: new Float32Array(len), i: 0, f: 0 });
  const cl = combs.map(c => mk(c)), cr = combs.map(c => mk(c + sp)), al = aps.map(c => mk(c)), ar = aps.map(c => mk(c + sp));
  const L = ch[0], R = ch[1] || ch[0];
  const pd = Math.max(1, Math.round((V.pre || 0.005) * SR)); const pbL = new Float32Array(pd), pbR = new Float32Array(pd); let pi = 0;
  for (let i = 0; i < L.length; i++) {
    const inL = pbL[pi], inR = pbR[pi]; pbL[pi] = L[i]; pbR[pi] = R[i]; pi = (pi + 1) % pd;
    const inp = (inL + inR) * 0.015; let ol = 0, or = 0;
    for (let j = 0; j < 8; j++) {
      let c = cl[j], y = c.b[c.i]; c.f = y * (1 - d) + c.f * d; c.b[c.i] = inp + c.f * fb; if (++c.i >= c.b.length) c.i = 0; ol += y;
      c = cr[j]; y = c.b[c.i]; c.f = y * (1 - d) + c.f * d; c.b[c.i] = inp + c.f * fb; if (++c.i >= c.b.length) c.i = 0; or += y;
    }
    for (let j = 0; j < 4; j++) {
      let c = al[j], y = c.b[c.i]; let o = -ol + y; c.b[c.i] = ol + y * 0.5; if (++c.i >= c.b.length) c.i = 0; ol = o;
      c = ar[j]; y = c.b[c.i]; o = -or + y; c.b[c.i] = or + y * 0.5; if (++c.i >= c.b.length) c.i = 0; or = o;
    }
    L[i] += ol * wet; if (R !== L) R[i] += or * wet;
  }
}
function fxWidth(ch, w) { if (ch.length < 2) return; const [L, R] = ch; for (let i = 0; i < L.length; i++) { const m = (L[i] + R[i]) * 0.5, s = (L[i] - R[i]) * 0.5 * w.amount; L[i] = m + s; R[i] = m - s; } }

/* ---------- loudness (ITU-R BS.1770, gated) + limiter ---------- */
function measureLUFS(L, R) {
  const n = L.length; if (n < 16) return -70;
  const kw = x => { const a = new Biquad(), b = new Biquad(); a.set('highshelf', 1681.97, 0.7072, 4); b.set('hp', 38.13, 0.5003); const y = new Float32Array(n); for (let i = 0; i < n; i++) y[i] = b.p(a.p(x[i])); return y; };
  const kl = kw(L), kr = kw(R);
  const blk = Math.round(0.4 * SR), hop = Math.round(0.1 * SR), zs = [];
  if (n <= blk) { let s = 0; for (let i = 0; i < n; i++) s += kl[i] * kl[i] + kr[i] * kr[i]; zs.push(s / n); }
  else for (let st0 = 0; st0 + blk <= n; st0 += hop) { let s = 0; for (let i = st0; i < st0 + blk; i++) s += kl[i] * kl[i] + kr[i] * kr[i]; zs.push(s / blk); }
  const toL = z => -0.691 + 10 * Math.log10(z + 1e-12);
  let g = zs.filter(z => toL(z) > -70); if (!g.length) return -70;
  const rel = toL(g.reduce((a, b) => a + b, 0) / g.length) - 10;
  const g2 = g.filter(z => toL(z) > rel); const use = g2.length ? g2 : g;
  return toL(use.reduce((a, b) => a + b, 0) / use.length);
}
function limiter(L, R, ceilDb) {
  const ceil = Math.pow(10, ceilDb / 20), n = L.length, la = Math.max(1, Math.round(0.0015 * SR)), rel = Math.exp(-1 / (0.06 * SR));
  const req = new Float32Array(n); for (let i = 0; i < n; i++) { const m = Math.max(Math.abs(L[i]), Math.abs(R[i])); req[i] = m > ceil ? ceil / m : 1; }
  let g = 1;
  for (let i = 0; i < n; i++) {
    let mn = 1; const e = Math.min(n, i + la); for (let j = i; j < e; j++) if (req[j] < mn) mn = req[j];
    g = mn < g ? mn : g + (1 - g) * (1 - rel); if (g > mn) g = mn;
    L[i] = clamp(L[i] * g, -ceil, ceil); R[i] = clamp(R[i] * g, -ceil, ceil);
  }
}

/* ---------- full chain ---------- */
function processRack(dry, rack, graph) {
  let ch = [dry.L.slice(), dry.R.slice()];
  const r = rack;
  if (r.reverse.on) ch.forEach(x => x.reverse());
  if (graphActive(graph)) ch = applyGraph(ch, graph);
  if (r.speed.on && Math.abs(r.speed.rate - 1) > 1e-3) { const sp = clamp(r.speed.rate, 0.25, 4); ch = r.speed.keepPitch ? stretch(ch, 1 / sp) : resample(ch, sp); }
  if (r.pitch.on && (Math.abs(r.pitch.semis) > 0.001 || Math.abs(r.pitch.cents) > 0.1)) ch = fxPitch(ch, r.pitch);
  let tail = 0.02;
  if (r.harm.on) tail += r.harm.spread;
  if (r.doubler.on) tail += r.doubler.delay * 1.5 + 0.01;
  if (r.delay.on && r.delay.mix > 0.01) tail += Math.min(3, r.delay.time * Math.log(0.002) / Math.log(Math.max(0.05, Math.min(0.9, r.delay.fb))));
  if (r.reverb.on && r.reverb.mix > 0.01) tail += 0.3 + r.reverb.size * 3 + (r.reverb.pre || 0);
  if (r.flanger.on || r.chorus.on) tail += 0.05;
  ch = pad(ch, tail);
  if (r.harm.on) ch = fxHarm(ch, r.harm);
  if (r.doubler.on) ch = fxDoubler(ch, r.doubler);
  if (r.eq.on) fxEQ(ch, r.eq);
  if (r.drive.on) fxDrive(ch, r.drive);
  if (r.crush.on) fxCrush(ch, r.crush);
  if (r.trans.on) fxTransient(ch, r.trans);
  if (r.sub.on) fxSub(ch, r.sub);
  if (r.comp.on) fxComp(ch, r.comp);
  if (r.chorus.on) modDelay(ch, 0.016, 0.012 * r.chorus.depth, r.chorus.rate, 0, r.chorus.mix, 0.04);
  if (r.flanger.on) modDelay(ch, 0.0008, 0.005 * r.flanger.depth, r.flanger.rate, clamp(r.flanger.fb, 0, 0.92), r.flanger.mix, 0.012);
  if (r.phaser.on) fxPhaser(ch, r.phaser);
  if (r.tremolo.on) fxTremolo(ch, r.tremolo);
  if (r.doppler.on) ch = fxDoppler(ch, r.doppler);
  if (r.delay.on && r.delay.mix > 0.01) fxDelay(ch, r.delay);
  if (r.reverb.on && r.reverb.mix > 0.01) fxReverb(ch, r.reverb);
  if (r.width.on) fxWidth(ch, r.width);
  return finalize(ch[0], ch[1] || ch[0].slice(), r);
}
/* seamless loop: trim to the sustained part, optionally flatten the level drift,
   then fold the tail back over the head with an equal-power crossfade */
function loopify(L, R, crossMs, lenS, flat) {
  let N = L.length;
  const C0 = Math.max(8, Math.round(crossMs / 1000 * SR));
  { // always drop the trailing silence first, so an over-long loop length can't pad with nothing
    let pk = 0; for (let i = 0; i < N; i++) { const m = Math.max(Math.abs(L[i]), Math.abs(R[i])); if (m > pk) pk = m; }
    const th = pk * 0.01; let last = N - 1;
    while (last > 0 && Math.abs(L[last]) < th && Math.abs(R[last]) < th) last--;
    N = Math.max(Math.round(0.25 * SR), Math.min(N, last + 1));
  }
  if (lenS > 0) { const want = Math.round(lenS * SR) + C0; if (want < N) N = want; }
  const C = Math.min(C0, Math.floor(N / 2) - 1);
  if (C < 8 || N < 64) return { L: L.slice(0, N), R: R.slice(0, N) };
  let A = L.slice(0, N), B = R.slice(0, N);
  if (flat > 0) {
    const w = Math.max(64, Math.round(0.05 * SR)), nb = Math.ceil(N / w), env = new Float32Array(nb);
    let mean = 0, cnt = 0;
    for (let b = 0; b < nb; b++) {
      let a = 0; const s0 = b * w, e0 = Math.min(N, s0 + w);
      for (let i = s0; i < e0; i++) a += A[i] * A[i] + B[i] * B[i];
      env[b] = Math.sqrt(a / Math.max(1, (e0 - s0) * 2));
      if (env[b] > 0) { mean += env[b]; cnt++; }
    }
    mean = cnt ? mean / cnt : 1;
    const sm = new Float32Array(nb);
    for (let b = 0; b < nb; b++) { let a = 0, n2 = 0; for (let k = -2; k <= 2; k++) { const j = b + k; if (j >= 0 && j < nb) { a += env[j]; n2++; } } sm[b] = a / n2; }
    const gain = new Float32Array(nb);
    for (let b = 0; b < nb; b++) gain[b] = 1 + flat * (clamp(sm[b] > 1e-6 ? mean / sm[b] : 1, 0.2, 5) - 1);
    for (let i = 0; i < N; i++) {
      const x = i / w - 0.5, b0 = Math.floor(x), f = x - b0;
      const g0 = gain[clamp(b0, 0, nb - 1)], g1 = gain[clamp(b0 + 1, 0, nb - 1)];
      const g = g0 + (g1 - g0) * f;
      A[i] *= g; B[i] *= g;
    }
    let p2 = 0; for (let i = 0; i < N; i++) p2 = Math.max(p2, Math.abs(A[i]), Math.abs(B[i]));
    if (p2 > 0.89) { const k = 0.89 / p2; for (let i = 0; i < N; i++) { A[i] *= k; B[i] *= k; } }
  }
  const M = N - C, OL = new Float32Array(M), OR = new Float32Array(M);
  OL.set(A.subarray(0, M)); OR.set(B.subarray(0, M));
  for (let i = 0; i < C; i++) {
    const t = i / C, fa = Math.cos(t * Math.PI / 2), fb = Math.sin(t * Math.PI / 2);
    OL[i] = A[M + i] * fa + A[i] * fb; OR[i] = B[M + i] * fa + B[i] * fb;
  }
  return { L: OL, R: OR };
}
function finalize(L, R, r) {
  const len = L.length, o = r.out;
  { let xl = 0, yl = 0, xr = 0, yr = 0; const c = 1 - 2 * Math.PI * 12 / SR; for (let i = 0; i < len; i++) { const a = L[i], b = R[i]; yl = a - xl + c * yl; xl = a; yr = b - xr + c * yr; xr = b; L[i] = yl; R[i] = yr; } }
  let pk = 0; for (let i = 0; i < len; i++) { const m = Math.max(Math.abs(L[i]), Math.abs(R[i])); if (m > pk) pk = m; }
  if (!(pk > 0) || !isFinite(pk)) pk = 1;
  // trim on a peak-relative threshold
  let first = 0; const th = pk * 0.0016;
  if (r.reverse.on) while (first < len - 1 && Math.abs(L[first]) < th && Math.abs(R[first]) < th) first++;
  let last = len - 1; while (last > first && Math.abs(L[last]) < th && Math.abs(R[last]) < th) last--;
  const isLoop = !!(r.loop && r.loop.on);
  if (isLoop) { first = 0; last = len - 1; }
  let out = Math.max(1, Math.min(len - first, last - first + (isLoop ? 1 : Math.round(0.01 * SR))));
  let OL = L.slice(first, first + out), OR = R.slice(first, first + out);
  // user trim (fractions of the auto-trimmed sound, as shown in the waveform editor)
  if (r.edit && r.edit.on) {
    const a = clamp(r.edit.start, 0, 0.999), b = clamp(r.edit.end, a + 0.001, 1);
    const s0 = Math.floor(a * out), s1 = Math.max(s0 + Math.round(0.002 * SR), Math.ceil(b * out));
    OL = OL.slice(s0, s1); OR = OR.slice(s0, s1); out = OL.length;
  }
  const fo = isLoop ? 0 : Math.min(out, Math.max(Math.round(0.008 * SR), r.fade.on ? Math.round(r.fade.out / 1000 * SR) : 0));
  const fi = isLoop ? 0 : (r.fade.on ? Math.min(out, Math.round(r.fade.in / 1000 * SR)) : 0);
  for (let i = 0; i < out && !isLoop; i++) { let g = 1; const rem = out - i; if (rem < fo) g *= r.fade.on && r.fade.out > 0 ? Math.pow(rem / fo, 1.5) : rem / fo; if (i < fi) g *= Math.pow(i / fi, 1.5); OL[i] *= g; OR[i] *= g; }
  // loudness
  let gain = 1;
  if (o.mode === 'peak') gain = Math.pow(10, o.level / 20) / pk;
  else if (o.mode === 'lufs') { const lu = measureLUFS(OL, OR); gain = Math.pow(10, (o.lufs - lu) / 20); gain = Math.min(gain, 1000); }
  else gain = pk > 1 ? 1 / pk : 1;
  for (let i = 0; i < out; i++) { OL[i] *= gain; OR[i] *= gain; }
  if (o.mode === 'lufs' && o.limiter) limiter(OL, OR, o.ceiling);
  else if (o.mode !== 'peak') { let p2 = 0; for (let i = 0; i < out; i++) p2 = Math.max(p2, Math.abs(OL[i]), Math.abs(OR[i])); if (p2 > 1) { for (let i = 0; i < out; i++) { OL[i] /= p2; OR[i] /= p2; } } }
  if (isLoop) {
    const lp = loopify(OL, OR, r.loop.cross, r.loop.len, r.loop.flat || 0); OL = lp.L; OR = lp.R; out = OL.length;
    // the loop step changes level, so hit the output target again
    let g2 = 1;
    if (o.mode === 'peak') { let p2 = 0; for (let i = 0; i < out; i++) p2 = Math.max(p2, Math.abs(OL[i]), Math.abs(OR[i])); if (p2 > 0) g2 = Math.pow(10, o.level / 20) / p2; }
    else if (o.mode === 'lufs') g2 = Math.min(Math.pow(10, (o.lufs - measureLUFS(OL, OR)) / 20), 1000);
    if (g2 !== 1) for (let i = 0; i < out; i++) { OL[i] *= g2; OR[i] *= g2; }
    if (o.mode === 'lufs' && o.limiter) limiter(OL, OR, o.ceiling);
    else { let p3 = 0; for (let i = 0; i < out; i++) p3 = Math.max(p3, Math.abs(OL[i]), Math.abs(OR[i])); if (p3 > 1) for (let i = 0; i < out; i++) { OL[i] /= p3; OR[i] /= p3; } }
  }
  let fp = 0; for (let i = 0; i < out; i++) fp = Math.max(fp, Math.abs(OL[i]), Math.abs(OR[i]));
  return { L: OL, R: OR, dur: out / SR, peakDb: 20 * Math.log10(fp + 1e-9), lufs: measureLUFS(OL, OR), loop: isLoop };
}

/* ---------- average spectrum for the analysis view ---------- */
function spectrumOf(snd, bins) {
  const n = snd.L.length, N = 2048, frames = Math.max(1, Math.min(40, Math.floor(n / (N / 2)) - 1));
  const hann = new Float32Array(N); for (let i = 0; i < N; i++) hann[i] = 0.5 - 0.5 * Math.cos(TAU * i / N);
  const acc = new Float64Array(N / 2); let used = 0;
  for (let f = 0; f < frames; f++) {
    const s = Math.floor((n - N) * (frames === 1 ? 0 : f / (frames - 1))); if (s < 0) break;
    const fr = new Float32Array(N); for (let i = 0; i < N; i++) fr[i] = ((snd.L[s + i] || 0) + (snd.R[s + i] || 0)) * 0.5 * hann[i];
    const m = fftMag(fr); for (let k = 0; k < acc.length; k++) acc[k] = Math.max(acc[k], m[k]); used++;
  }
  if (!used) return null;
  // resample to log-spaced bins between 30 Hz and 20 kHz
  const lo = 30, hi = Math.min(20000, SR / 2), out = new Float32Array(bins);
  for (let b = 0; b < bins; b++) {
    const f0 = lo * Math.pow(hi / lo, b / bins), f1 = lo * Math.pow(hi / lo, (b + 1) / bins);
    let k0 = Math.floor(f0 * N / SR), k1 = Math.max(k0 + 1, Math.ceil(f1 * N / SR)), mx = 0;
    for (let k = k0; k < Math.min(k1, acc.length); k++) mx = Math.max(mx, acc[k]);
    out[b] = mx;
  }
  // light smoothing so the log-spaced low end doesn't look stepped
  const sm = new Float32Array(bins);
  for (let i = 0; i < bins; i++) { let a = 0, n = 0; for (let k = -1; k <= 1; k++) { const j = i + k; if (j >= 0 && j < bins) { a += out[j]; n++; } } sm[i] = a / n; }
  out.set(sm);
  let pk = 0; for (let i = 0; i < bins; i++) pk = Math.max(pk, out[i]);
  for (let i = 0; i < bins; i++) out[i] = pk > 0 ? clamp((20 * Math.log10(out[i] / pk + 1e-9) + 72) / 72, 0, 1) : 0;
  return out;
}
