/* ---------- design sanitizer: turns any JSON recipe into safe engine voices ---------- */
function num(x, d, mn, mx) { x = Number(x); if (!isFinite(x)) x = d; return clamp(x, mn, mx); }
const PRESET_PARTIALS = { glass: MAT.glass, metal: MAT.metal, bell: MAT.bell, wood: MAT.wood };
const TYPES = ['osc', 'noise', 'fm', 'partials', 'pluck', 'modal', 'bands', 'grains'];
function cleanLayer(L) {
  if (!L || typeof L !== 'object') return null;
  const type = TYPES.includes(L.type) ? L.type : 'osc';
  const v = { type };
  v.t = num(L.t, 0, 0, 6); v.dur = num(L.dur, 0.1, 0.002, 6);
  v.gain = num(L.gain, 0.5, 0, 2); v.pan = num(L.pan, 0, -1, 1); if (L.pan1 != null) v.pan1 = num(L.pan1, v.pan, -1, 1);
  v.a = num(L.a, 0.001, 0.0002, 4); v.tau = num(L.tau, 0.08, 0.001, 20); v.sus = num(L.sus, 0, 0, 1); v.r = num(L.r, 0.005, 0.001, 2);
  if (L.shape === 'bell') { v.shape = 'bell'; v.peak = num(L.peak, 0.5, 0.01, 0.99); v.shapePow = num(L.shapePow, 1.5, 0.2, 6); }
  v.f0 = num(L.f0, 440, 15, 20000); if (L.f1 != null) v.f1 = num(L.f1, v.f0, 15, 20000);
  if (L.sweep != null) v.sweep = num(L.sweep, v.dur, 0.001, 6);
  if (L.curve != null) v.curve = num(L.curve, 1, 0.05, 8);
  if (L.steps != null) v.steps = Math.round(num(L.steps, 0, 0, 64)) || undefined;
  if (L.vib != null) { v.vib = num(L.vib, 0, 0, 0.5); v.vibRate = num(L.vibRate, 6, 0.1, 60); }
  if (Array.isArray(L.arp) && L.arp.length) { v.arp = L.arp.slice(0, 16).map(x => num(x, 1, 0.05, 16)); v.arpRate = num(L.arpRate, 12, 0.5, 60); }
  if (type === 'osc') { v.wave = ['sine', 'tri', 'saw', 'square'].includes(L.wave) ? L.wave : (L.wave === 'triangle' ? 'tri' : L.wave === 'sawtooth' ? 'saw' : 'sine'); if (L.pw != null) v.pw = num(L.pw, 0.5, 0.05, 0.95); }
  if (type === 'noise') { v.noise = ['white', 'pink', 'brown'].includes(L.noise) ? L.noise : 'white'; if (L.crackle != null) v.crackle = num(L.crackle, 0, 0, 0.3); }
  if (type === 'fm') { v.ratio = num(L.ratio, 2, 0.01, 32); v.index0 = num(L.index0, 3, 0, 40); v.index1 = num(L.index1, 0, 0, 40); if (L.indexT != null) v.indexT = num(L.indexT, v.dur, 0.001, 6); }
  if (type === 'partials') {
    let p = L.partials;
    if (typeof p === 'string') p = PRESET_PARTIALS[p] || MAT.bell;
    if (!Array.isArray(p) || !p.length) p = MAT.bell;
    v.partials = p.slice(0, 16).map(q => Array.isArray(q) ? [num(q[0], 1, 0.05, 40), num(q[1], 0.5, 0, 2), num(q[2], 1, 0.02, 20)] : [num(q, 1, 0.05, 40), 0.5, 1]);
  }
  if (type === 'pluck') { v.damp = num(L.damp, 0.996, 0.9, 0.9995); v.bright = num(L.bright, 0.6, 0.05, 1); v.f0 = Math.max(v.f0, 30); }
  if (type === 'modal') {
    let m = L.modes;
    if (typeof m === 'string') m = MODAL[m] || MODAL.wood;
    if (!Array.isArray(m) || !m.length) m = MODAL.wood;
    v.modes = m.slice(0, 14).map(q => Array.isArray(q) ? [num(q[0], 1, 0.05, 60), num(q[1], 0.5, 0, 2), num(q[2], 0.1, 0.004, 6)] : [num(q, 1, 0.05, 60), 0.6, 0.1]);
    v.decay = num(L.decay, 1, 0.05, 8);
    v.ex = num(L.ex, 0.004, 0.0004, 0.3);
    if (L.exType === 'impulse') v.exType = 'impulse';
    if (L.exColour != null) v.exColour = num(L.exColour, 6000, -18000, 18000);
    v.sus = 1; v.tau = 99;
    // A modal body rings for as long as its longest mode, and the render window is
    // v.dur — so a short dur silently truncates the ring and every material collapses
    // into the same ~90 ms blip. Give the body room to decay naturally. The trailing
    // silence is trimmed later, so an over-long window costs nothing audible.
    const ringT = v.modes.reduce((mx, q) => Math.max(mx, q[2]), 0.02) * v.decay;
    v.dur = clamp(Math.max(v.dur, ringT * 1.15), 0.002, 6);
  }
  if (type === 'bands') {
    let bs = L.bands;
    if (!Array.isArray(bs) || !bs.length) bs = [[v.f0, 1.2, 1, 0]];
    v.bands = bs.slice(0, 12).map(q => Array.isArray(q) ? [num(q[0], 1000, 20, 20000), num(q[1], 1.2, 0.3, 24), num(q[2], 1, 0, 2), num(q[3], 0, 0, 4)] : [num(q, 1000, 20, 20000), 1.2, 1, 0]);
    v.noise = ['white', 'pink', 'brown'].includes(L.noise) ? L.noise : 'pink';
  }
  if (type === 'grains') {
    v.count = Math.round(num(L.count, 24, 1, 400));
    v.grain = num(L.grain, 0.012, 0.0008, 0.4);
    v.spread = num(L.spread, 0.6, 0, 4);
    v.density = num(L.density, 1, 0.2, 5);
    v.tone = num(L.tone, 0, 0, 1);
    v.panSpread = num(L.panSpread, 0, 0, 1);
  }
  if (L.drift && typeof L.drift === 'object') v.drift = { pitch: num(L.drift.pitch, 0, 0, 1200), amp: num(L.drift.amp, 0, 0, 1), rate: num(L.drift.rate, 3, 0.05, 40) };
  if (L.flutter && typeof L.flutter === 'object') v.flutter = { rate: num(L.flutter.rate, 30, 0.1, 200), depth: num(L.flutter.depth, 0.5, 0, 1) };
  const F = L.filter;
  if (F && typeof F === 'object') {
    const ft = ['lp', 'hp', 'bp'].includes(F.type) ? F.type : (F.type === 'lowpass' ? 'lp' : F.type === 'highpass' ? 'hp' : F.type === 'bandpass' ? 'bp' : 'lp');
    v.filter = { type: ft, f0: num(F.f0, 1000, 20, 20000), q: num(F.q, 0.9, 0.2, 18) };
    if (F.f1 != null) v.filter.f1 = num(F.f1, v.filter.f0, 20, 20000);
    if (F.t != null) v.filter.t = num(F.t, v.dur, 0.001, 6);
    if (F.curve != null) v.filter.curve = num(F.curve, 1, 0.05, 8);
    if (F.bell) v.filter.bell = true;
    if (F.poles === 4) v.filter.poles = 4;
  }
  if (v.t + v.dur > 6.5) v.dur = Math.max(0.002, 6.5 - v.t);
  return v;
}
function expandRepeat(v, rep, R) {
  const n = Math.round(num(rep.count, 1, 1, 32)), sp = num(rep.spacing, 0.05, 0, 2), out = [];
  const notes = Array.isArray(rep.notes) && rep.notes.length ? rep.notes.map(x => num(x, 0, -48, 48)) : null;
  const step = num(rep.semis, 0, -24, 24), gm = num(rep.gainMul, 1, 0.1, 2), jt = num(rep.jitter, 0, 0, 1), rp = num(rep.randPitch, 0, 0, 24), ps = num(rep.panSpread, 0, 0, 1);
  for (let i = 0; i < n; i++) {
    const semi = (notes ? notes[i % notes.length] : step * i) + (rp ? (R() * 2 - 1) * rp : 0), m = st(semi);
    const c = Object.assign({}, v, { t: v.t + i * sp + (jt ? (R() - 0.5) * sp * jt : 0), gain: v.gain * Math.pow(gm, i), f0: clamp(v.f0 * m, 15, 20000) });
    if (v.f1 != null) c.f1 = clamp(v.f1 * m, 15, 20000);
    if (ps) { c.pan = clamp((R() * 2 - 1) * ps, -1, 1); delete c.pan1; }
    if (c.t < 0) c.t = 0;
    if (c.t < 6.5) out.push(c);
  }
  return out;
}
function rackFromDesign(fx) {
  const r = defaultRack(); if (!fx || typeof fx !== 'object') return r;
  const g = (o, k, d, mn, mx) => num(o && o[k], d, mn, mx);
  if (fx.eq) Object.assign(r.eq, { on: true, lowCut: g(fx.eq, 'lowCut', 20, 20, 5000), highCut: g(fx.eq, 'highCut', 20000, 200, 20000), low: g(fx.eq, 'low', 0, -18, 18), high: g(fx.eq, 'high', 0, -18, 18) });
  if (fx.drive) Object.assign(r.drive, { on: true, amount: g(fx.drive, 'amount', 0.3, 0, 1), mix: g(fx.drive, 'mix', 1, 0, 1) });
  if (fx.crush) Object.assign(r.crush, { on: true, bits: Math.round(g(fx.crush, 'bits', 8, 2, 16)), down: Math.round(g(fx.crush, 'down', 1, 1, 32)) });
  if (fx.comp) Object.assign(r.comp, { on: true, thresh: g(fx.comp, 'thresh', -18, -50, 0), ratio: g(fx.comp, 'ratio', 4, 1, 20) });
  if (fx.chorus) Object.assign(r.chorus, { on: true, rate: g(fx.chorus, 'rate', 1.2, 0.05, 8), depth: g(fx.chorus, 'depth', 0.5, 0, 1), mix: g(fx.chorus, 'mix', 0.4, 0, 1) });
  if (fx.flanger) Object.assign(r.flanger, { on: true, rate: g(fx.flanger, 'rate', 0.3, 0.02, 8), depth: g(fx.flanger, 'depth', 0.7, 0, 1), fb: g(fx.flanger, 'fb', 0.5, 0, 0.92), mix: g(fx.flanger, 'mix', 0.5, 0, 1) });
  if (fx.phaser) Object.assign(r.phaser, { on: true, rate: g(fx.phaser, 'rate', 0.6, 0.02, 10), depth: g(fx.phaser, 'depth', 0.7, 0, 1), fb: g(fx.phaser, 'fb', 0.4, 0, 0.9), stages: Math.round(g(fx.phaser, 'stages', 6, 2, 12) / 2) * 2, mix: g(fx.phaser, 'mix', 0.6, 0, 1) });
  if (fx.tremolo) Object.assign(r.tremolo, { on: true, rate: g(fx.tremolo, 'rate', 8, 0.2, 40), depth: g(fx.tremolo, 'depth', 0.5, 0, 1) });
  if (fx.delay) Object.assign(r.delay, { on: true, time: g(fx.delay, 'time', 0.2, 0.005, 1.5), fb: g(fx.delay, 'fb', 0.35, 0, 0.9), mix: g(fx.delay, 'mix', 0.25, 0, 1), pp: !!fx.delay.pp });
  if (fx.reverb) Object.assign(r.reverb, { on: true, size: g(fx.reverb, 'size', 0.5, 0, 1), damp: g(fx.reverb, 'damp', 0.4, 0, 1), pre: g(fx.reverb, 'pre', 0.01, 0, 0.2), mix: g(fx.reverb, 'mix', 0.25, 0, 1) });
  if (fx.width) Object.assign(r.width, { on: true, amount: g(fx.width, 'amount', 1, 0, 2) });
  if (fx.speed) Object.assign(r.speed, { on: true, rate: g(fx.speed, 'rate', 1, 0.25, 4), keepPitch: !!fx.speed.keepPitch });
  if (fx.reverse === true || (fx.reverse && fx.reverse.on)) r.reverse.on = true;
  return r;
}
function layerLabel(v) {
  const hz = v.f0 ? (v.f0 >= 1000 ? (v.f0 / 1000).toFixed(1) + 'k' : Math.round(v.f0)) : '';
  if (v.type === 'modal') return 'resonator ' + hz + ' Hz';
  if (v.type === 'bands') return 'noise bands ' + (v.bands ? v.bands.length : 0);
  if (v.type === 'grains') return 'grains ×' + (v.count || 0);
  if (v.type === 'noise') return (v.noise || 'white') + ' noise' + (v.filter ? ' · ' + v.filter.type + ' ' + (v.filter.f0 >= 1000 ? (v.filter.f0 / 1000).toFixed(1) + 'k' : Math.round(v.filter.f0)) : '');
  if (v.type === 'osc') return (v.wave || 'sine') + ' ' + hz + (v.f1 && v.f1 !== v.f0 ? '→' + (v.f1 >= 1000 ? (v.f1 / 1000).toFixed(1) + 'k' : Math.round(v.f1)) : '') + ' Hz';
  if (v.type === 'partials') return 'resonator ' + hz + ' Hz';
  if (v.type === 'fm') return 'FM bell ' + hz + ' Hz';
  return 'string ' + hz + ' Hz';
}
function designToVariant(d, seed) {
  const R = mulberry32(seed);
  let voices = [];
  const labels = [];
  (Array.isArray(d.layers) ? d.layers : []).slice(0, 48).forEach((L, li) => {
    const v = cleanLayer(L); if (!v) return; v.li = li;
    labels[li] = String(L.label || L.name || layerLabel(v)).slice(0, 40);
    if (L.repeat && typeof L.repeat === 'object') voices.push(...expandRepeat(v, L.repeat, R)); else voices.push(v);
  });
  voices = voices.slice(0, 220);
  if (!voices.length) throw { code: 'empty_design' };
  const target = d.target && typeof d.target === 'object' ? { durationMs: num(d.target.durationMs, 0, 0, 8000), centroidHz: num(d.target.centroidHz, 0, 0, 20000) } : null;
  return { kind: 'synth', voices, labels, rack: rackFromDesign(d.fx), name: slug(d.name || ''), notes: String(d.notes || '').slice(0, 240), design: d, seed, ai: true, target, src: { kind: 'ai', design: d, seed } };
}

/* ---------- AI sound designer prompts ---------- */
const SCHEMA = `DESIGN object: {"name":"short_snake_case_file_name","notes":"one sentence: which layers make the sound and why","target":{"durationMs":perceived length to -40 dB,"centroidHz":expected spectral centroid},"layers":[LAYER,...],"fx":{FX}}

LAYER (seconds, Hz). Every layer: "label" 2-4 words, "type", "t" start, "dur" length, "gain" 0-1, "pan" -1..1, optional "pan1" end pan.
Envelope: "a" attack, "tau" decay time-constant, "sus" level 0-1 the decay settles to, "r" release; OR "shape":"bell" + "peak" 0-1 + "shapePow" for swells.
Pitch: "f0" start, "f1" end, "sweep" glide time, "curve" (<1 fast-then-slow, >1 slow-then-fast), "steps" for stepped glides, "vib"+"vibRate".
"drift":{"pitch":cents,"amp":0-1,"rate":Hz} — slow random wobble so a sustained layer is never perfectly still. Use on anything held longer than ~300 ms.
"filter":{"type":"lp"|"hp"|"bp","f0","f1","t","q":0.5-12,"bell":true,"poles":4}
"repeat":{"count"<=32,"spacing":s,"semis"|"notes":[],"gainMul","jitter":0-1,"randPitch","panSpread":0-1}

TYPES — pick by what makes the sound physically, not by what is easiest:
- "modal" — THE DEFAULT FOR ANYTHING STRUCK, TAPPED, KNOCKED, DROPPED, CLOSED OR OPENED. An excitation burst driven through a bank of resonators, which is how a real object sounds. "modes": a preset name or [[freqRatio, level, T60 seconds],...]; "decay" multiplies every T60 (small/damped object 0.4, big/resonant 2+); "ex" excitation length in seconds (hard strike 0.002, soft mallet 0.02, scrape 0.1); "exType":"impulse" for a tick; "exColour" lowpass Hz on the excitation (3000 dull/padded, 9000 hard/bright), negative = highpass.
  Presets: wood, hardwood, metal, thinmetal, glass, ceramic, stone, plastic, cardboard, tube, membrane.
  Typical f0: small plastic button 1800-3000, wooden box 250-600, door panel 120-260, glass 1500-4000, metal pipe 300-900, stone 90-200, ceramic mug 700-1400.
- "bands" — noise through parallel band-passes: wind, rain, fire, cloth, sea, breath, engine hiss, distant rumble. "bands":[[freqHz, q, level, startDelay],...] (2-6 bands), "noise":"white"|"pink"|"brown". Give it "shape":"bell" for a gust, or sus:1 + a long tau for a steady bed, plus "drift".
- "grains" — many tiny scattered bursts: gravel, footsteps on grit, rustling, crackling fire, coins pouring, rain on a roof, debris. "count" 1-400, "grain" length of one grain, "f0" centre, "spread" octaves of random pitch, "density" >1 clusters early, "tone" 0 noisy grains / 1 pitched pings, "panSpread".
- "noise" — plain coloured noise. "noise":"white"|"pink"|"brown", "crackle" 0-0.1, "flutter":{"rate","depth"}. Use WITH a filter; prefer "bands" when more than one band matters.
- "osc" — a pure tone. "wave":"sine"|"tri"|"saw"|"square", "pw". For MUSICAL or ELECTRONIC sounds: UI confirm tones, chiptune, alarms, sub-bass weight under an impact. A real-world sound built from oscillators is the main reason synthesis sounds fake.
- "fm" — bells, chimes, metallic clangs, electric piano. "ratio", "index0"->"index1" over "indexT".
- "partials" — decaying sines, no excitation. Only for pure bell or chime tails; "modal" is better for anything struck.
- "pluck" — a string. "damp" 0.98-0.999, "bright" 0-1.

FX: "eq":{"lowCut","highCut","low" dB,"high" dB}, "drive":{"amount"}, "crush":{"bits","down"}, "comp":{"thresh","ratio"}, "trans":{"attack","punch","decay","sustain","release" each -1..1}, "sub":{"amount","freq","drop"}, "chorus"/"flanger"/"phaser":{"rate","depth","fb","mix"}, "tremolo":{"rate","depth"}, "pitch":{"semis","cents","mix"}, "harm":{"v1","v2","mix"}, "doubler":{"detune","delay","width","mix"}, "doppler":{"mode":"pass"|"approach"|"recede","speed","distance"}, "delay":{"time","fb","mix","pp"}, "reverb":{"size","damp","pre","mix"}, "width":{"amount"}, "loop":{"cross" ms,"len" s,"flat" 0-1} for seamless ambience, "reverse":true.

HOW TO MAKE IT SOUND REAL, NOT SYNTHETIC
- Ask what physically happens, then pick the type: something hits something (modal), air moves (bands), many small pieces (grains), a tone is produced (osc/fm).
- A real impact is three things at once: the CONTACT (2-10 ms filtered noise or a few grains — what the two surfaces sound like meeting), the BODY (a modal layer — what the object is made of), and often a short LOW thump under it (a sine at 80-180 Hz, dur under 60 ms, gain 0.15-0.3 — any louder and it sounds like a synth drum).
- Nothing in the real world repeats exactly: use "drift" on sustained layers, "jitter" and "randPitch" on repeats, and vary gain across repeated hits with "gainMul".
- Reverb on a short sound should be small and quiet (size under 0.3, mix under 0.15). A long tail on a 30 ms click is the clearest sign of a fake UI sound. "size" now maps to a real room: 0.05 is a desk, 0.3 a small room, 0.6 a hall.
- A "modal" layer rings for as long as its material's longest mode (scaled by "decay"), whatever "dur" says — the engine extends the window so metal and glass ring and plastic and stone do not. So choose the material and "decay" to set the length of a struck sound, and do not pad "dur" to try to make it ring.
- Reach for square, saw, stepped glides, bitcrush and phaser ONLY when the request asks for retro, digital, sci-fi, electronic, magical or alarm. Otherwise they are what makes everything sound like 1980s sci-fi.
- UI lengths unless asked otherwise: click/tap 20-80 ms, toggle 60-120 ms, hover 50-150 ms, confirm 150-350 ms, whoosh 150-600 ms, page turn 300-500 ms, magic/fanfare 0.6-2 s.
- Positive/confirm = rising intervals; negative/error = falling, low, buzzy.
- Gains are relative; the engine normalizes. Total length <= 6 s, <= 40 layers. Fill "target" honestly.

SEQUENCES — when the request describes events in order ("starts with X, then a gap of 500 ms, then Y", "three knocks then a creak")
- Build ONE design whose layers are placed in time with "t". Never return several designs for one sequence.
- Honour every stated gap exactly: a 500 ms gap means the next event's "t" starts 500 ms after the previous event's audible end, not after its start.
- Keep each event's own character: a swoosh is a bands or noise sweep, an impact is a modal layer with its contact noise, and each can carry its own reverb only through the shared fx, so give the tail to the layer that needs it (longer "dur", or a reverb that suits the last event).
- Say the running order in "notes" with the times, so it can be checked.`;
const q = s => String(s).replace(/"/g, "'");
const kitLine = kit => kit ? `\nSTYLE KIT — keep every design consistent with this sonic identity: ${q(kit)}\n` : '';
const STYLE_LINE = {
  real: '\nSTYLE: realistic. Build it the way the real object would make the sound — modal bodies, noise bands and grains. No oscillator-based substitutes, no sci-fi sheen, no long tails.\n',
  balanced: '',
  stylised: '\nSTYLE: stylised game audio. Clean, slightly larger than life, readable at low volume. Physical layers underneath, a little polish on top.\n',
  retro: '\nSTYLE: retro. Square and pulse waves, stepped pitch glides, 4-8 bit crush, tight and dry, no reverb tails.\n'
};
const styleLine = () => STYLE_LINE[(typeof SETTINGS !== 'undefined' && SETTINGS.style) || 'balanced'] || '';
function aiPrompt(text, n, kit) {
  return `You are an expert game-audio sound designer driving a procedural synthesizer. Turn the request into a precise synthesis recipe; the engine renders exactly what you specify.
${kitLine(kit)}${styleLine()}
REQUEST: "${q(text)}"

Reply with ONLY JSON: {"designs":[ ...exactly ${n} DESIGN object${n > 1 ? 's' : ''}... ]}${n > 1 ? '\nMake each design a genuinely different take (different layering, timbre or articulation), all matching the request.' : ''}

${SCHEMA}`;
}
function batchPrompt(items, kit, prefix) {
  return `You are an expert game-audio sound designer creating a matched SET of game sound effects with a procedural synthesizer.
${kitLine(kit)}${styleLine()}
Design one sound for EACH line below, in the same order. They are one family: shared materials, tonal palette, reverb space and loudness feel, so they sound like one game's UI. Names: "${q(prefix || '')}" + short snake_case descriptor.

ITEMS:
${items.map((t, i) => (i + 1) + '. ' + q(t)).join('\n')}

Reply with ONLY JSON: {"designs":[ exactly ${items.length} DESIGN objects, in order ]}

${SCHEMA}`;
}
function refinePrompt(design, instruction, original, kit) {
  return `You are an expert game-audio sound designer. Below is a synthesis recipe (JSON) for the sound "${q(original)}". Revise it to satisfy this change request: "${q(instruction)}". Keep what already works; change only what the request implies, but make the change clearly audible.
${kitLine(kit)}${styleLine()}
Reply with ONLY JSON: {"designs":[the one revised DESIGN]}

${SCHEMA}

CURRENT DESIGN:
${JSON.stringify(design)}`;
}
function similarPrompt(an, label, n, mode, kit) {
  return `You are an expert game-audio sound designer. A reference sound was measured (below). Design ${n} synthesized sound${n > 1 ? 's' : ''} that ${mode === 'close' ? 'match it as closely as possible — same length, envelope shape, brightness, pitch movement and noise/tone balance' : 'are clearly in the same family (same role and feel) but are fresh variations, not copies'}.
${kitLine(kit)}${styleLine()}
REFERENCE: "${q(label)}"
Measurements: total ${an.durationMs} ms, audible ${an.effectiveMs} ms, attack ${an.attackMs} ms, ${an.onsets} distinct hit(s), noisiness (spectral flatness 0 tonal .. 1 noise) ${an.noisiness}, average spectral centroid ${an.centroidHz} Hz.
Amplitude envelope over the audible part (24 points, 0-1): ${JSON.stringify(an.envelope)}
Spectral centroid over time (12 frames, Hz, null = silent): ${JSON.stringify(an.centroidCurveHz)}
Detected pitch over time (12 frames, Hz, null = unpitched): ${JSON.stringify(an.pitchCurveHz)}

Reply with ONLY JSON: {"designs":[ exactly ${n} DESIGN object${n > 1 ? 's' : ''} ]}

${SCHEMA}`;
}
function graphPrompt(text, design, g, durMs, kit) {
  const pts = (k, f) => g[k] && g[k].length ? g[k].map(p => `(${Math.round(p[0] * durMs)} ms: ${f(p[1])})`).join(', ') : 'flat';
  return `You are an expert game-audio sound designer. Design a synthesized sound for "${q(text)}" that FOLLOWS these drawn automation curves over its ${durMs} ms length — bake them into the layer envelopes, pitch glides and filter sweeps so the shape is audible without automation.
${kitLine(kit)}${styleLine()}
Volume curve (0 silent .. 1 full .. 1.5 boosted): ${pts('vol', v => v.toFixed(2))}
Pitch curve (semitones relative to the main pitch): ${pts('pitch', v => (v > 0 ? '+' : '') + v.toFixed(1))}
Brightness curve (0 very dark/muffled .. 1 fully open): ${pts('bright', v => v.toFixed(2))}
${design ? '\nCurrent design for reference (keep its character):\n' + JSON.stringify(design) + '\n' : ''}
Reply with ONLY JSON: {"designs":[the one DESIGN]}

${SCHEMA}`;
}
function fixPrompt(design, text, problems) {
  return `You are an expert game-audio sound designer. This synthesis recipe for "${q(text)}" was rendered and measured, and it misses its own target: ${problems.join('; ')}. Correct the recipe (adjust durations, decays, filter cutoffs, partial frequencies, layer balance) so the rendered result lands on target while keeping the character. Update "target" too.

Reply with ONLY JSON: {"designs":[the corrected DESIGN]}

${SCHEMA}

CURRENT DESIGN:
${JSON.stringify(design)}`;
}

/* ---------- sequences: "starts with X, then a gap of 500ms, then Y" ---------- */
const SEQ_SPLIT = /\s*(?:,\s*)?(?:\bthen\b|\bfollowed by\b|\bafter that\b|\bnext\b|->|→)\s*/i;
const GAP_RE = /\b(?:gap|pause|silence|wait|space|break)\s*(?:of\s*)?(\d+(?:\.\d+)?)\s*(ms|millisec\w*|s|sec\w*)?|\b(\d+(?:\.\d+)?)\s*(ms|millisec\w*|s|sec\w*)\s*(?:gap|pause|silence|later|delay)/i;
const LEAD_RE = /^\s*(?:it\s+)?(?:starts?|start|begins?|begin|opens?)\s+(?:with|on)\s+/i;
function hasSequence(text) {
  const t = String(text || '');
  if (!SEQ_SPLIT.test(t)) return false;
  return t.split(SEQ_SPLIT).filter(x => x.trim()).length > 1;
}
function parseGap(part) {           // returns [seconds, remaining text]
  const m = part.match(GAP_RE); if (!m) return [0, part];
  const num0 = m[1] || m[3], unit = (m[2] || m[4] || 'ms').toLowerCase();
  let g = parseFloat(num0); if (!isFinite(g)) return [0, part];
  if (unit[0] === 'm') g /= 1000;
  const rest = part.replace(GAP_RE, ' ').replace(/\b(?:and|of|a|an|the)\b/gi, ' ').trim();
  return [clamp(g, 0, 5), rest];
}
function sequenceVariant(text, seedOff) {
  const parts = String(text).replace(LEAD_RE, '').split(SEQ_SPLIT).map(x => x.trim()).filter(Boolean);
  let cursor = 0, pendingGap = 0, voices = [], labels = [], notes = [], li = 0;
  const rack = defaultRack(); let peak = 0.89;
  parts.forEach((part, pi) => {
    const [gap, rest] = parseGap(part);
    if (gap) pendingGap += gap;
    const body = rest.trim();
    if (!body || /^(?:and|a|an|the|of)$/i.test(body)) return;      // a pure gap step
    const sub = instantVariant(body, (seedOff || 0) + pi * 13);
    let end = 0; sub.voices.forEach(v => { end = Math.max(end, (v.t || 0) + (v.dur || 0)); });
    const at = cursor + pendingGap;
    sub.voices.forEach(v => { voices.push(Object.assign({}, v, { t: (v.t || 0) + at, li: li + (v.li || 0) })); });
    (sub.labels || []).forEach(l => labels.push(l));
    notes.push((pendingGap ? Math.round(pendingGap * 1000) + ' ms gap, then ' : pi ? 'then ' : '') + body + ' at ' + Math.round(at * 1000) + ' ms');
    li += Math.max(1, (sub.labels || []).length);
    // keep the most generous space of any step
    ['reverb', 'delay'].forEach(k => { if (sub.rack[k].on && (!rack[k].on || sub.rack[k].mix > rack[k].mix)) rack[k] = JSON.parse(JSON.stringify(sub.rack[k])); });
    if (sub.rack.eq.on) { rack.eq.on = true; rack.eq.highCut = Math.max(rack.eq.highCut === 20000 ? 0 : rack.eq.highCut, sub.rack.eq.highCut); if (!rack.eq.highCut) rack.eq.highCut = 20000; }
    cursor = at + end; pendingGap = 0;
  });
  if (!voices.length) return null;
  rack.out.level = 20 * Math.log10(peak);
  return { kind: 'synth', voices, labels, rack, name: slug(text), notes: 'Sequence: ' + notes.join(' · '), seed: hashStr(text) + (seedOff || 0), ai: false, src: { kind: 'voices', voices, labels, seed: hashStr(text) + (seedOff || 0) } };
}

/* ---------- instant (offline) engine wrapper ---------- */
function instantVariant(text, seedOff) {
  if (hasSequence(text)) { const sq = sequenceVariant(text, seedOff); if (sq) return sq; }
  const I = interpret(text);
  const spec = buildSpec(I, null, seedOff || 0);
  const rack = rackFromLegacy(spec.fx);
  // a very short sound should not trail a long room behind it
  let end = 0; spec.voices.forEach(v => { end = Math.max(end, (v.t || 0) + (v.dur || 0)); });
  if (end < 0.14 && rack.reverb.on) { rack.reverb.mix *= 0.45; rack.reverb.size = Math.min(rack.reverb.size, 0.2); rack.reverb.damp = Math.max(rack.reverb.damp, 0.6); }
  rack.out.level = 20 * Math.log10(spec.peak || 0.89);
  const voices = spec.voices.map((v, i) => Object.assign({}, v, { li: i }));
  return { kind: 'synth', voices, labels: voices.map(layerLabel), rack, name: slug(text), notes: 'Instant engine: ' + I.recipes.map(r => RMAP[r.id].name).join(' + ') + (I.tags.length ? ' · ' + I.tags.join(', ') : ''), interp: I, seed: spec.seed, ai: false, src: { kind: 'instant', text, seedOff: seedOff || 0 } };
}
const slug = s => (s || 'sound').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'sound';
function renderVariant(v) {
  if (v.kind === 'sample') v.dry = sampleDry(v.sampleId); else v.dry = renderDry(mixVoices(v.voices, v.layerMix), v.seed);
  v.rack = upgradeRack(v.rack); v.snd = processRack(v.dry, effRack(v), v.graph); return v;
}
/* uploaded samples, decoded once and cached per sample rate */
const SAMPLES = {}; // id -> {L,R,sr,name}
function sampleDry(id) {
  const s = SAMPLES[id]; if (!s) return { L: new Float32Array(SR / 10), R: new Float32Array(SR / 10) };
  if (s.sr === SR) return { L: s.L, R: s.R };
  const key = 'at' + SR; if (!s[key]) { const [L, R] = resample([s.L, s.R], s.sr / SR); s[key] = { L, R }; }
  return s[key];
}
// "instant" resynthesis of an analysed sound (offline fallback for Generate similar)
function resynthVariant(an, label, seedOff) {
  const R = mulberry32(hashStr(label) + (seedOff || 0) * 101), d = Math.max(0.03, an.effectiveMs / 1000), voices = [];
  const env = an.envelope, pk = env.indexOf(Math.max(...env)) / 23;
  const tonal = 1 - clamp(an.noisiness * 2.2, 0, 1), cen = an.centroidHz || 1500;
  const pc = an.pitchCurveHz.filter(x => x), med = a => { const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; };
  const third = Math.max(1, Math.floor(pc.length / 3));
  const f0 = pc.length >= 4 ? med(pc.slice(0, third)) : cen / 2, f1 = pc.length >= 4 ? med(pc.slice(-third)) : f0;
  const shape = { a: 0.0005, tau: 100, sus: 1, r: 0.004 };
  if (tonal > 0.15) voices.push(Object.assign({ type: 'osc', wave: an.noisiness > 0.1 ? 'tri' : 'sine', t: 0, dur: d, f0: f0 * jit(R, 0.03), f1: f1 * jit(R, 0.03), gain: 0.6 * tonal, li: 0 }, shape));
  if (tonal < 0.9) voices.push(Object.assign({ type: 'noise', noise: cen > 3000 ? 'white' : 'pink', t: 0, dur: d, gain: 0.9 * (1 - tonal), filter: { type: 'bp', f0: clamp(cen * jit(R, 0.1), 200, 12000), q: 1.2 }, li: 1 }, shape));
  voices.push({ type: 'noise', noise: 'white', t: 0, dur: Math.min(0.012, d), a: 0.0003, tau: 0.003, gain: 0.3, filter: { type: 'hp', f0: 2500 }, li: 2 });
  const rk = defaultRack();
  const graph = { on: true, vol: env.map((v, k) => [k / 23, +v.toFixed(2)]), pitch: [], bright: [] };
  return { kind: 'synth', graph, voices, labels: ['tonal body', 'noise body', 'transient'], rack: rk, name: slug(label) + '_similar', notes: 'Instant resynthesis from the measured envelope, pitch and brightness.', seed: hashStr(label) + (seedOff || 0), ai: false, src: { kind: 'voices', voices, labels: ['tonal body', 'noise body', 'transient'], seed: hashStr(label) + (seedOff || 0) } };
}
