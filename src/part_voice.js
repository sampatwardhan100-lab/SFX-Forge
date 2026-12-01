/* material mode banks: [frequency ratio, level, T60 seconds] */
const MODAL = {
  wood:      [[1, 1, 0.075], [2.57, 0.42, 0.05], [4.2, 0.2, 0.03], [6.1, 0.1, 0.02]],
  hardwood:  [[1, 1, 0.13], [2.2, 0.5, 0.09], [3.8, 0.28, 0.06], [5.9, 0.14, 0.04], [8.1, 0.07, 0.03]],
  metal:     [[1, 1, 1.3], [1.41, 0.8, 1.0], [2.33, 0.6, 0.85], [3.17, 0.5, 0.7], [4.53, 0.35, 0.55], [5.9, 0.25, 0.4], [7.41, 0.15, 0.3]],
  thinmetal: [[1, 1, 0.5], [2.76, 0.7, 0.35], [5.4, 0.5, 0.25], [8.9, 0.3, 0.18], [13.3, 0.15, 0.12]],
  glass:     [[1, 1, 0.55], [2.76, 0.5, 0.33], [5.4, 0.3, 0.2], [8.93, 0.16, 0.14], [13.3, 0.08, 0.1]],
  ceramic:   [[1, 1, 0.33], [2.3, 0.6, 0.2], [3.9, 0.35, 0.14], [6.2, 0.2, 0.1]],
  stone:     [[1, 1, 0.045], [1.7, 0.6, 0.032], [2.9, 0.35, 0.022], [4.4, 0.2, 0.016]],
  plastic:   [[1, 1, 0.028], [2.1, 0.45, 0.019], [3.6, 0.22, 0.012]],
  cardboard: [[1, 1, 0.022], [1.9, 0.5, 0.015], [3.1, 0.2, 0.01]],
  tube:      [[1, 1, 0.6], [3, 0.55, 0.4], [5, 0.3, 0.28], [7, 0.18, 0.2]],
  membrane:  [[1, 1, 0.14], [1.59, 0.5, 0.1], [2.14, 0.35, 0.08], [2.3, 0.25, 0.07], [2.65, 0.15, 0.05]]
};
function renderGrains(L, R, v, rand) {
  const n = Math.max(1, Math.round(Math.min(v.count == null ? 24 : v.count, 400)));
  const s0 = Math.max(0, Math.round(v.t * SR)), span = Math.max(1, Math.round(v.dur * SR));
  const gd = Math.max(0.0008, v.grain == null ? 0.012 : v.grain);
  const spread = v.spread == null ? 0.6 : v.spread, dens = v.density == null ? 1 : v.density;
  const g0 = (v.gain == null ? 0.5 : v.gain) * Math.SQRT2 / Math.sqrt(n);
  const pan0 = v.pan || 0, panS = v.panSpread == null ? 0 : v.panSpread;
  const tone = v.tone == null ? 0 : v.tone;      // 0 = noise grain, 1 = pitched ping
  for (let k = 0; k < n; k++) {
    let frac = rand();
    if (dens !== 1) frac = Math.pow(frac, dens);           // >1 clusters at the start
    const at = s0 + Math.floor(frac * span);
    const gl = Math.max(4, Math.round(gd * (0.5 + rand()) * SR));
    const fr = clamp((v.f0 || 2000) * Math.pow(2, (rand() * 2 - 1) * spread), 25, SR * 0.45);
    const bq = new Biquad(); bq.set('bp', fr, tone > 0.5 ? 14 : 2.2);
    const amp = g0 * (0.45 + rand() * 0.75);
    const pan = clamp(pan0 + (rand() * 2 - 1) * panS, -1, 1), ang = (pan + 1) * Math.PI / 4;
    const cL = Math.cos(ang), cR = Math.sin(ang);
    let ph = rand();
    for (let i = 0; i < gl; i++) {
      const idx = at + i; if (idx < 0 || idx >= L.length) break;
      const env = Math.exp(-4.2 * i / gl) * (i < 24 ? i / 24 : 1);
      let y = tone > 0.5 ? Math.sin(TAU * ph) : (rand() * 2 - 1);
      ph += fr / SR; if (ph >= 1) ph -= 1;
      y = bq.p(y) * (tone > 0.5 ? 1 : 3.4);
      L[idx] += y * env * amp * cL; R[idx] += y * env * amp * cR;
    }
  }
}
function renderVoice(L, R, v, rand) {
  if (v.type === 'grains') return renderGrains(L, R, v, rand);
  const s0 = Math.max(0, Math.round(v.t * SR));
  const dur = v.dur;
  const n = Math.min(Math.round(dur * SR), L.length - s0);
  if (n <= 0) return;
  const TYPE = v.type === 'osc' ? 0 : v.type === 'noise' ? 1 : v.type === 'fm' ? 2 : v.type === 'partials' ? 3 : v.type === 'pluck' ? 4 : v.type === 'modal' ? 5 : v.type === 'bands' ? 6 : 7;
  const WAVE = v.wave || 'sine', PW = v.pw || 0.5;
  const NOISE = v.noise === 'pink' ? 1 : v.noise === 'brown' ? 2 : 0, CRK = v.crackle || 0;
  const f0 = v.f0 || 440, f1 = v.f1 == null ? f0 : v.f1, ratio = f1 / f0, lr = Math.log(ratio);
  const sweepT = v.sweep || dur, curve = v.curve || 1, STEPS = v.steps || 0;
  const VIB = v.vib || 0, VR = v.vibRate || 6;
  const ARP = v.arp || null, ARPR = v.arpRate || 12;
  const a = Math.max(v.a || 0.0004, 0.0002), tau = v.tau || 0.05, sus = v.sus || 0;
  const r = Math.min(v.r || 0.004, dur * 0.5);
  const g = (v.gain == null ? 0.5 : v.gain) * Math.SQRT2;
  const p0 = v.pan || 0, p1 = v.pan1 == null ? p0 : v.pan1, panMove = p1 !== p0;
  let gL = Math.cos((clamp(p0, -1, 1) + 1) * Math.PI / 4), gR = Math.sin((clamp(p0, -1, 1) + 1) * Math.PI / 4);
  const BELL = v.shape === 'bell', PK = v.peak || 0.5, SPOW = v.shapePow || 1.5;
  const I0 = v.index0 == null ? 3 : v.index0, I1 = v.index1 == null ? 0 : v.index1, IT = v.indexT || dur, MR = v.ratio || 2;
  const F = v.filter; let filt = null, filt2 = null, FT = 'lp', FF0 = 0, FQ = 0.7, FSW = false, FBELL = false, FC = 0, fT = 1, flr = 0;
  if (F) {
    FT = F.type; FF0 = F.f0; FQ = F.q; filt = new Biquad(); filt.set(FT, FF0, FQ); if (F.poles === 4) { filt2 = new Biquad(); filt2.set(FT, FF0, FQ); }
    FSW = F.f1 != null && F.f1 !== F.f0; FBELL = !!F.bell; FC = F.curve || 0; fT = F.t || dur; flr = FSW ? Math.log(F.f1 / F.f0) : 0;
  }
  let ph = rand(), mph = 0;
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, brown = 0;
  let NP = 0, pr = null, pe = null, pk = null, pph = null, psum = 1;
  if (TYPE === 3) {
    const P = v.partials || MAT.bell; NP = P.length; pr = new Float64Array(NP); pe = new Float64Array(NP); pk = new Float64Array(NP); pph = new Float64Array(NP); psum = 0;
    for (let j = 0; j < NP; j++) { pr[j] = P[j][0]; pe[j] = P[j][1]; pk[j] = Math.exp(-1 / (tau * (P[j][2] || 1) * SR)); pph[j] = rand(); psum += P[j][1]; }
    psum = psum * 0.7 || 1;
  }
  const ek = Math.exp(-1 / (tau * SR)); let ex = 1;
  const fl = v.flutter, FLR = fl ? fl.rate : 0, FLD = fl ? fl.depth : 0, fp1 = rand() * TAU, fp2 = rand() * TAU, fp3 = rand() * TAU;
  let kbuf = null, kidx = 0, KN = 0; const damp = v.damp || 0.996;
  if (TYPE === 4) { KN = Math.max(2, Math.round(SR / f0)); kbuf = new Float32Array(KN); let lp = 0; const br = v.bright || 0.6; for (let i = 0; i < KN; i++) { const w = rand() * 2 - 1; lp = lp + (w - lp) * br; kbuf[i] = lp; } }
  // --- modal: a short excitation driven through a bank of resonators ---
  let mF = null, mG = null, mSum = 1, exN = 0, exFilt = null, exImpulse = false;
  if (TYPE === 5) {
    const M = v.modes && v.modes.length ? v.modes : MODAL.wood;
    const dm = v.decay == null ? 1 : v.decay;
    mF = []; mG = []; mSum = 0;
    for (let j = 0; j < Math.min(M.length, 14); j++) {
      const fr = clamp(f0 * M[j][0], 20, SR * 0.45), g = M[j][1], t60 = Math.max(0.004, (M[j][2] || 0.1) * dm);
      const q = clamp(Math.PI * fr * t60 / 6.91, 0.6, 600);
      const bq = new Biquad(); bq.set('bp', fr, q);
      // A narrow resonator captures less of a broadband strike, so it needs gain back.
      // The captured energy goes with the bandwidth, fr/q, and q itself goes with fr*t60 —
      // so compensating with q alone tilts every material bright, because the high modes
      // always get the biggest boost. Compensate with q/fr (i.e. t60) instead: the tilt
      // disappears and longer-ringing modes stay louder, which is what a real body does.
      const gq = g * Math.sqrt(t60 / 0.1);
      mF.push(bq); mG.push(gq); mSum += gq;
    }
    mSum = mSum || 1;
    exN = Math.max(1, Math.round((v.ex == null ? 0.004 : v.ex) * SR));
    exImpulse = v.exType === 'impulse';
    if (v.exColour) { exFilt = new Biquad(); exFilt.set(v.exColour > 0 ? 'lp' : 'hp', Math.abs(v.exColour), 0.707); }
  }
  // --- bands: noise through parallel band-passes, each with its own level ---
  let bF = null, bG = null, bD = null, bSum = 1;
  if (TYPE === 6) {
    const B = v.bands && v.bands.length ? v.bands : [[f0, 1.2, 1, 0]];
    bF = []; bG = []; bD = []; bSum = 0;
    for (let j = 0; j < Math.min(B.length, 12); j++) {
      const bq = new Biquad(); bq.set('bp', clamp(B[j][0], 20, SR * 0.45), clamp(B[j][1] || 1.2, 0.3, 24));
      bF.push(bq); bG.push(B[j][2] == null ? 1 : B[j][2]); bD.push((B[j][3] || 0) * SR); bSum += bG[j];
    }
    bSum = bSum || 1;
  }
  // --- micro-drift: slow random pitch and level movement, so nothing sits perfectly still ---
  const DR = v.drift, drP = DR ? (DR.pitch || 0) / 1200 : 0, drA = DR ? (DR.amp || 0) : 0, drR = DR ? (DR.rate || 3) : 0;
  const dp1 = rand() * TAU, dp2 = rand() * TAU, dp3 = rand() * TAU, dp4 = rand() * TAU;
  const invSR = 1 / SR, NOENV = TYPE === 3 || TYPE === 4 || TYPE === 5;
  for (let i = 0; i < n; i++) {
    const t = i * invSR, p = t / dur;
    let f = f0;
    if (ratio !== 1) { let k = t < sweepT ? t / sweepT : 1; if (curve !== 1) k = Math.pow(k, curve); if (STEPS) k = Math.floor(k * STEPS) / STEPS; f = f0 * Math.exp(lr * k); }
    if (VIB) f *= 1 + VIB * Math.sin(TAU * VR * t);
    if (ARP) f *= ARP[Math.floor(t * ARPR) % ARP.length];
    if (drP) f *= 1 + drP * (Math.sin(TAU * drR * t + dp1) * 0.6 + Math.sin(TAU * drR * 1.73 * t + dp2) * 0.4);
    const dt = f * invSR;
    let x = 0;
    if (TYPE === 0) { x = osc(WAVE, ph, dt, PW); ph += dt; if (ph >= 1) ph -= 1; }
    else if (TYPE === 1) {
      const w = rand() * 2 - 1;
      if (NOISE === 1) { b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898; x = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926; }
      else if (NOISE === 2) { brown = (brown + 0.02 * w) / 1.02; x = brown * 3.5; }
      else x = w;
      if (CRK) x *= rand() < CRK ? 3.2 : 0.55;
    }
    else if (TYPE === 2) { const idx = I0 + (I1 - I0) * (t < IT ? t / IT : 1); x = Math.sin(TAU * ph + idx * Math.sin(TAU * mph)); ph += dt; mph += dt * MR; if (ph >= 1) ph -= 1; if (mph >= 1) mph -= 1; }
    else if (TYPE === 3) { for (let j = 0; j < NP; j++) { x += pe[j] * Math.sin(TAU * pph[j]); pe[j] *= pk[j]; let q = pph[j] + dt * pr[j]; pph[j] = q - Math.floor(q); } x /= psum; }
    else if (TYPE === 4) { const y = kbuf[kidx], nx = kidx + 1 < KN ? kidx + 1 : 0; kbuf[kidx] = (y + kbuf[nx]) * 0.5 * damp; kidx = nx; x = y * 1.6; }
    else if (TYPE === 5) {
      let e = 0;
      if (i < exN) { e = exImpulse ? (i === 0 ? 1 : 0) : (rand() * 2 - 1) * (1 - i / exN); if (exFilt) e = exFilt.p(e); }
      for (let j = 0; j < mF.length; j++) x += mG[j] * mF[j].p(e);
      x = x * 3.2 / mSum;
    }
    else {
      const w = rand() * 2 - 1;
      if (NOISE === 1) { b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898; x = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926; }
      else if (NOISE === 2) { brown = (brown + 0.02 * w) / 1.02; x = brown * 3.5; }
      else x = w;
      let acc = 0;
      for (let j = 0; j < bF.length; j++) { const y = bF[j].p(x); if (i >= bD[j]) acc += bG[j] * y; }
      x = acc * 2.4 / bSum;
    }
    if (filt) {
      if (FSW && (i & 15) === 0) {
        let kf = t < fT ? t / fT : 1; if (FBELL) kf = Math.sin(Math.PI * kf); else if (FC) kf = Math.pow(kf, FC);
        const fc = FF0 * Math.exp(flr * kf); filt.set(FT, fc, FQ); if (filt2) filt2.set(FT, fc, FQ);
      }
      x = filt.p(x); if (filt2) x = filt2.p(x);
    }
    let e;
    if (BELL) { const rise = p < PK ? p / PK : (1 - p) / (1 - PK); e = Math.pow(Math.sin(rise * 1.5707963), SPOW); }
    else if (t < a) e = t / a;
    else { e = NOENV ? 1 : sus + (1 - sus) * ex; ex *= ek; }
    const rem = dur - t; if (rem < r) e *= rem / r;
    if (drA) e *= 1 - drA * (0.5 + 0.5 * (Math.sin(TAU * drR * 0.7 * t + dp3) * 0.6 + Math.sin(TAU * drR * 1.31 * t + dp4) * 0.4));
    if (fl) e *= 1 - FLD * (0.5 + 0.5 * (Math.sin(TAU * FLR * t + fp1) * 0.5 + Math.sin(TAU * FLR * 1.618 * t + fp2) * 0.3 + Math.sin(TAU * FLR * 2.71 * t + fp3) * 0.2));
    if (panMove && (i & 63) === 0) { const pn = clamp(p0 + (p1 - p0) * p, -1, 1), ang = (pn + 1) * Math.PI / 4; gL = Math.cos(ang); gR = Math.sin(ang); }
    const s = x * e * g;
    L[s0 + i] += s * gL; R[s0 + i] += s * gR;
  }
}
