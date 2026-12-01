/* ---------- analysis: envelope, brightness, pitch, noisiness ---------- */
function fftMag(frame) { // real input, power-of-two length; returns magnitudes [0..N/2)
  const N = frame.length, re = Float64Array.from(frame), im = new Float64Array(N);
  for (let i = 1, j = 0; i < N; i++) { let bit = N >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; } }
  for (let len = 2; len <= N; len <<= 1) { const ang = -TAU / len, wr = Math.cos(ang), wi = Math.sin(ang); for (let i = 0; i < N; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) { const a = i + k, b = a + len / 2, tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr; re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti; const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr; } } }
  const m = new Float64Array(N / 2); for (let k = 0; k < N / 2; k++) m[k] = Math.hypot(re[k], im[k]); return m;
}
function analyze(snd) {
  const n = snd.L.length, mono = new Float32Array(n); for (let i = 0; i < n; i++) mono[i] = (snd.L[i] + snd.R[i]) * 0.5;
  let sLR = 0, sLL = 0, sRR = 0, pkM = 0, pkS = 0;
  for (let i = 0; i < n; i++) { const a = snd.L[i], b = snd.R[i]; sLR += a * b; sLL += a * a; sRR += b * b; const m = Math.abs(mono[i]); if (m > pkM) pkM = m; const st = Math.max(Math.abs(a), Math.abs(b)); if (st > pkS) pkS = st; }
  const corr = sLL > 0 && sRR > 0 ? sLR / Math.sqrt(sLL * sRR) : 1;
  const monoLossDb = pkS > 0 ? 20 * Math.log10(Math.max(pkM, 1e-9) / pkS) : 0;
  const dur = n / SR;
  let pk = 0; for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(mono[i]));
  // 5 ms RMS envelope
  const w = Math.max(1, Math.round(0.005 * SR)), E = []; for (let s = 0; s < n; s += w) { let a = 0; const e = Math.min(n, s + w); for (let i = s; i < e; i++) a += mono[i] * mono[i]; E.push(Math.sqrt(a / (e - s))); }
  const emax = Math.max(...E, 1e-9), thr = emax * 0.01; // -40 dB
  let lastI = 0; E.forEach((v, i) => { if (v > thr) lastI = i; });
  const effDur = (lastI + 1) * w / SR;
  let atkI = E.findIndex(v => v >= emax * 0.9); const attack = Math.max(0, atkI) * w / SR;
  let onsets = 0; for (let i = 2; i < E.length; i++) if (E[i] > thr * 3 && E[i] > E[i - 2] * 2) { onsets++; i += 6; }
  // 24-point envelope (normalized) across effective duration
  const envPts = []; for (let k = 0; k < 24; k++) { const i = Math.min(E.length - 1, Math.floor((k / 23) * lastI)); envPts.push(+(E[i] / emax).toFixed(2)); }
  // spectral frames
  const N = SR > 60000 ? 4096 : 2048, frames = 12, cents = [], flats = [], pitches = [];
  const hann = new Float32Array(N); for (let i = 0; i < N; i++) hann[i] = 0.5 - 0.5 * Math.cos(TAU * i / N);
  const effN = Math.max(N, Math.floor(effDur * SR));
  for (let f = 0; f < frames; f++) {
    const s = Math.floor((effN - N) * f / (frames - 1)); const fr = new Float32Array(N);
    let en = 0; for (let i = 0; i < N; i++) { const v = (mono[s + i] || 0); fr[i] = v * hann[i]; en += v * v; }
    if (en / N < (thr * thr) * 0.25) { cents.push(null); flats.push(null); pitches.push(null); continue; }
    const m = fftMag(fr); let num = 0, den = 0, lg = 0, ar = 0, cnt = 0;
    for (let k = 1; k < m.length; k++) { const hz = k * SR / N; if (hz > 20000) break; num += hz * m[k]; den += m[k]; lg += Math.log(m[k] + 1e-12); ar += m[k]; cnt++; }
    cents.push(den ? Math.round(num / den) : null); flats.push(cnt ? +(Math.exp(lg / cnt) / (ar / cnt + 1e-12)).toFixed(3) : null);
    // autocorrelation pitch
    let best = 0, bl = 0; const minL = Math.floor(SR / 2500), maxL = Math.min(N - 1, Math.floor(SR / 50)); let r0 = 0; for (let i = 0; i < N; i++) r0 += fr[i] * fr[i];
    for (let L = minL; L < maxL; L++) { let r = 0; for (let i = 0; i + L < N; i += 2) r += fr[i] * fr[i + L]; r = r * 2 / r0; if (r > best) { best = r; bl = L; } }
    pitches.push(best > 0.55 && bl ? Math.round(SR / bl) : null);
  }
  const avg = a => { const b = a.filter(x => x != null); return b.length ? b.reduce((x, y) => x + y, 0) / b.length : null; };
  return { corr: +corr.toFixed(3), monoLossDb: +monoLossDb.toFixed(1), durationMs: Math.round(dur * 1000), effectiveMs: Math.round(effDur * 1000), attackMs: Math.round(attack * 1000), onsets: Math.max(1, onsets), peakDb: +(20 * Math.log10(pk + 1e-9)).toFixed(1), lufs: +measureLUFS(snd.L, snd.R).toFixed(1), centroidHz: Math.round(avg(cents) || 0), centroidCurveHz: cents, noisiness: +(avg(flats) || 0).toFixed(2), pitchCurveHz: pitches, envelope: envPts };
}
function describeAnalysis(a) {
  const tone = a.noisiness > 0.35 ? 'mostly noise-like' : a.noisiness > 0.15 ? 'mixed tone + noise' : 'mostly tonal';
  const br = a.centroidHz > 5000 ? 'very bright' : a.centroidHz > 2500 ? 'bright' : a.centroidHz > 1000 ? 'mid' : 'dark';
  return `${a.effectiveMs} ms · ${br} (${a.centroidHz} Hz) · ${tone} · ${a.onsets} hit${a.onsets > 1 ? 's' : ''} · attack ${a.attackMs} ms`;
}
