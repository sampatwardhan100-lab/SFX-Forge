/* ---------- voice builders ---------- */
const O = o => Object.assign({ type: 'osc', wave: 'sine', t: 0, dur: 0.1, f0: 440, gain: 0.5, a: 0.001, tau: 0.05, sus: 0, r: 0.004 }, o);
const Nz = o => Object.assign({ type: 'noise', noise: 'white', t: 0, dur: 0.05, gain: 0.5, a: 0.0003, tau: 0.02, sus: 0, r: 0.003 }, o);
const Pa = o => Object.assign({ type: 'partials', t: 0, dur: 0.3, f0: 1000, gain: 0.4, a: 0.001, tau: 0.1, r: 0.01 }, o);
const Fm = o => Object.assign({ type: 'fm', t: 0, dur: 0.3, f0: 440, ratio: 2, index0: 3, index1: 0, gain: 0.4, a: 0.001, tau: 0.2, sus: 0, r: 0.01 }, o);
const Pl = o => Object.assign({ type: 'pluck', t: 0, dur: 0.4, f0: 220, gain: 0.5, a: 0.0005, r: 0.02 }, o);
const MAT = {
  glass: [[1, 1, 1], [2.76, 0.5, 0.6], [5.4, 0.3, 0.4], [8.93, 0.15, 0.3]],
  metal: [[1, 1, 1], [1.41, 0.7, 0.9], [2.33, 0.5, 0.7], [3.17, 0.4, 0.6], [4.53, 0.3, 0.5], [5.9, 0.2, 0.4]],
  bell: [[1, 1, 1], [2, 0.6, 0.7], [2.4, 0.4, 0.6], [3, 0.3, 0.5], [4.2, 0.2, 0.4], [5.43, 0.12, 0.3]],
  wood: [[1, 1, 1], [2.57, 0.3, 0.4], [4.2, 0.1, 0.3]]
};
const MATMAP = { glass: 'glass', metal: 'metal', wood: 'wood', plastic: 'plastic', stone: 'stone', paper: 'cardboard', water: null, digital: null };
function hit(P, R, o = {}) {
  const t = o.t || 0, f = o.f || 3000, tau = o.tau || 0.008, gain = o.gain == null ? 0.7 : o.gain, m = o.mat || P.mat;
  if (m === 'water') return [O({ t, f0: f * 0.12, f1: f * 0.4, sweep: 0.03, curve: 2, dur: 0.05, a: 0.002, tau: 0.02, gain: gain * 0.8 })];
  if (m === 'digital') return [O({ t, wave: 'square', f0: f * 0.5, dur: Math.max(0.015, tau * 3), tau: tau, gain: gain * 0.35 }), O({ t, f0: f, dur: 0.01, tau: 0.003, gain: gain * 0.25 })];
  const mat = MATMAP[m] || null;
  const key = mat || 'plastic', modes = MODAL[key];
  // the preset already carries each material's real decay; size scales it
  const longest = modes.reduce((a, q) => Math.max(a, q[2]), 0.02);
  const size = clamp(tau / 0.01, 0.3, 2.2);
  const pitchK = { metal: 0.7, glass: 0.9, wood: 0.55, stone: 0.3, cardboard: 0.45, plastic: 0.7 }[key] || 0.6;
  const v = [{
    type: 'modal', t, f0: clamp(f * pitchK * jit(R, 0.03), 40, 13000),
    modes, decay: size, ex: clamp(tau * 0.5, 0.0006, 0.05),
    dur: clamp(longest * size * 1.6, 0.03, 3),
    exColour: key === 'stone' || key === 'cardboard' ? 3500 : 9000,
    gain: gain * 0.95, a: 0.0004, r: 0.006
  }];
  // the contact noise on top: what the two surfaces sound like meeting
  v.push(Nz({ t, dur: Math.max(0.004, tau * 1.6), tau: Math.max(0.0012, tau * 0.45), filter: { type: 'bp', f0: clamp(f * 1.25, 200, 15000), q: mat === 'plastic' ? 3.2 : 1.4 }, gain: gain * (mat === 'plastic' ? 1.5 : 0.85) }));
  return v;
}
const tone = P => P.retro ? 'square' : 'tri';

/* ---------- recipes ---------- */
const RECIPES = [];
function def(id, name, cat, base, kw, build, opts) { RECIPES.push(Object.assign({ id, name, cat, base, kw, build }, opts || {})); }

def('click', 'Click', 'impact', 0.04, ['click', 'clic', 'clack', '~mouse', 'snap', 'clicky'], (P, R) => {
  const v = hit(P, R, { f: 3400 * P.pm * jit(R, 0.1), tau: 0.006 * P.lm, gain: 0.85 });
  if (P.hard > 0) v.push(O({ f0: 150 * P.pm, f1: 105 * P.pm, dur: 0.03, tau: 0.008, gain: 0.16 * P.hard }));
  return { voices: v, fx: { reverb: { mix: 0.04, size: 0.2 } } };
});
def('tap', 'Tap', 'impact', 0.08, ['tap', 'touch', 'press', '~button', 'poke', 'finger', 'thumb'], (P, R) => {
  const v = hit(P, R, { f: 1500 * P.pm * jit(R, 0.1), tau: 0.016 * P.lm, gain: 0.6 });
  v.push(O({ f0: 420 * P.pm * jit(R, 0.06), f1: 250 * P.pm, sweep: 0.02 * P.lm, dur: 0.045 * P.lm, a: 0.0015, tau: 0.013 * P.lm, gain: 0.2 }));
  return { voices: v, fx: { lp: 9000, reverb: { mix: 0.05, size: 0.2 } } };
});
def('pop', 'Pop', 'impact', 0.08, ['pop', 'plop', 'bloop', 'boing'], (P, R) => {
  const f = 260 * P.pm * jit(R, 0.08);
  return { voices: [O({ f0: f, f1: f * 3.4, sweep: 0.028 * P.lm, curve: 0.6, dur: 0.09 * P.lm, a: 0.0015, tau: 0.03 * P.lm, gain: 0.75 }), Nz({ dur: 0.006, tau: 0.0015, filter: { type: 'hp', f0: 2000 }, gain: 0.35 })], fx: { reverb: { mix: 0.06, size: 0.25 } } };
});
def('bubble', 'Bubble', 'fx', 0.1, ['bubble', 'blub', 'droplet', 'drip', 'gurgle', '~water', 'liquid', 'splash'], (P, R) => {
  const n = P.count || 1, v = []; let t = 0;
  for (let i = 0; i < n; i++) { const f = 360 * P.pm * jit(R, 0.25); v.push(O({ t, f0: f, f1: f * 3.2, sweep: 0.05 * P.lm, curve: 2.2, dur: 0.075 * P.lm, a: 0.002, tau: 0.03 * P.lm, gain: 0.7 * jit(R, 0.2) })); t += (0.05 + R() * 0.08) * P.lm; }
  return { voices: v, fx: { reverb: { mix: 0.12, size: 0.35 } } };
}, { usesCount: true });
def('hover', 'Hover', 'tonal', 0.1, ['hover', 'highlight', 'focus', 'rollover', 'mouseover', 'brush', 'graze'], (P, R) => {
  const f = 1700 * P.pm * jit(R, 0.05);
  return { voices: [O({ f0: f, f1: f * (P.dir < 0 ? 0.94 : 1.03), dur: 0.12 * P.lm, a: 0.006, tau: 0.035 * P.lm, gain: 0.3 }), O({ f0: f * 2, dur: 0.08 * P.lm, a: 0.004, tau: 0.02 * P.lm, gain: 0.08 })], fx: { lp: 9000, reverb: { mix: 0.08, size: 0.3 } }, peak: 0.6 };
});
def('select', 'Confirm', 'tonal', 0.2, ['select', 'confirm', 'ok', 'okay', 'accept', 'yes', 'choose', 'enter', 'submit', 'next', 'proceed', 'continue'], (P, R) => {
  const f = 880 * P.pm, notes = P.mood < 0 ? [1, 1.2] : [1, 1.5], v = [];
  notes.forEach((m, i) => { v.push(O({ wave: tone(P), t: i * 0.065 * P.lm, f0: f * m, dur: 0.14 * P.lm, a: 0.002, tau: 0.06 * P.lm, gain: 0.45, filter: { type: 'lp', f0: 6000 } })); v.push(O({ t: i * 0.065 * P.lm, f0: f * m * 2, dur: 0.1 * P.lm, tau: 0.04 * P.lm, gain: 0.1 })); });
  return { voices: v, fx: { reverb: { mix: 0.1, size: 0.35 } } };
});
def('back', 'Back / Cancel', 'tonal', 0.2, ['back', 'cancel', 'return', 'previous', 'undo', 'decline', 'exit', 'leave', 'dismiss'], (P, R) => {
  const f = 880 * P.pm, v = [];
  [1.335, 1].forEach((m, i) => v.push(O({ wave: tone(P), t: i * 0.065 * P.lm, f0: f * m, dur: 0.14 * P.lm, a: 0.002, tau: 0.06 * P.lm, gain: 0.45, filter: { type: 'lp', f0: 5000 } })));
  return { voices: v, fx: { reverb: { mix: 0.08, size: 0.3 } } };
});
def('success', 'Success', 'tonal', 0.6, ['success', 'complete', 'done', 'correct', 'achiev', 'accomplish', 'purchase', 'save', 'checkmark', 'right', 'unlocked', 'bought'], (P, R) => {
  const ch = P.mood < 0 ? [0, 3, 7, 12] : [0, 4, 7, 12], f = 660 * P.pm, v = [], sp = 0.075 * P.lm;
  ch.forEach((s, i) => { const last = i === ch.length - 1; v.push(Fm({ t: i * sp, f0: f * st(s), ratio: 2, index0: 2.2, index1: 0, indexT: 0.25, dur: (last ? 0.9 : 0.5) * P.lm, tau: (last ? 0.35 : 0.18) * P.lm, gain: 0.32 })); });
  v.push(Pa({ t: ch.length * sp - sp, f0: f * 4, partials: MAT.glass, tau: 0.15, dur: 0.6, gain: 0.08 }));
  return { voices: v, fx: { reverb: { mix: 0.25, size: 0.55 } } };
});
def('error', 'Error', 'tonal', 0.3, ['error', 'fail', 'wrong', 'invalid', 'deny', 'denied', 'reject', 'buzz', 'nope', 'incorrect', 'forbidden', 'locked'], (P, R) => {
  const f = 190 * P.pm, v = [];
  [1, 0.94].forEach((m, i) => v.push(O({ wave: 'square', t: i * 0.15 * P.lm, f0: f * m, dur: 0.13 * P.lm, a: 0.003, tau: 0.12, sus: 0.65, r: 0.015, gain: 0.45, filter: { type: 'lp', f0: 1900 } })));
  v.push(O({ wave: 'saw', f0: f * 1.01, dur: 0.28 * P.lm, a: 0.003, tau: 0.2, sus: 0.3, gain: 0.12, filter: { type: 'lp', f0: 1200 } }));
  return { voices: v, fx: { drive: 0.15, reverb: { mix: 0.06, size: 0.25 } } };
});
def('alert', 'Alert', 'tonal', 0.5, ['alert', 'warning', 'warn', 'alarm', 'caution', 'attention', 'urgent', 'siren', 'danger'], (P, R) => {
  const n = (P.count || 2) * 2, v = [], f = 880 * P.pm;
  for (let i = 0; i < n; i++) v.push(O({ wave: P.retro ? 'square' : 'tri', t: i * 0.11 * P.lm, f0: f * (i % 2 ? 0.75 : 1), dur: 0.1 * P.lm, a: 0.003, tau: 0.2, sus: 0.7, r: 0.01, gain: 0.4 }));
  return { voices: v, fx: { reverb: { mix: 0.1, size: 0.35 } } };
}, { usesCount: true });
def('chime', 'Chime', 'tonal', 0.8, ['notif', 'notify', 'chime', 'ding', 'bell', 'message', 'ping', 'inbox', 'remind', 'dong', 'ring'], (P, R) => {
  const n = P.count || 2, arp = P.mood < 0 ? [0, 3, 7, 10] : [0, 5, 7, 12], f = 1046 * P.pm, v = [];
  for (let i = 0; i < n; i++) { const s = arp[i % 4] + 12 * Math.floor(i / 4); const fi = f * st(P.dir < 0 ? -s : s); v.push(Fm({ t: i * 0.12 * P.lm, f0: fi, ratio: 3.5, index0: 2.6, index1: 0, indexT: 0.4, dur: 1.1 * P.lm, a: 0.0015, tau: 0.32 * P.lm, gain: 0.33, pan: n > 1 ? (i % 2 ? 0.25 : -0.25) : 0 })); v.push(O({ t: i * 0.12 * P.lm, f0: fi, dur: 0.9 * P.lm, tau: 0.4 * P.lm, gain: 0.18 })); }
  return { voices: v, fx: { reverb: { mix: 0.3, size: 0.6 } } };
}, { usesCount: true });
def('magic', 'Magical', 'fx', 1.2, ['magic', 'sparkl', 'fairy', 'enchant', 'shimmer', 'spell', 'wand', 'glitter', 'twinkl', 'mystic', 'arcane', 'pixie', 'stardust', 'heal', 'buff', 'charm', 'wizard', 'mana'], (P, R) => {
  const n = clamp(Math.round(14 * P.lm * (P.count ? P.count / 4 : 1)), 6, 40), sc = P.mood < 0 ? [0, 3, 5, 7, 10] : [0, 2, 4, 7, 9];
  const base = 1046 * P.pm, span = 0.9 * P.lm, v = [];
  for (let i = 0; i < n; i++) {
    const pos = i / (n - 1); let d = Math.floor((P.dir < 0 ? 1 - pos : pos) * 9 + R() * 3); if (P.dir === 0 && R() < 0.3) d = Math.floor(R() * 12);
    v.push(Pa({ t: pos * span + R() * 0.03, f0: base * st(sc[d % 5] + 12 * Math.floor(d / 5)), partials: MAT.glass, tau: 0.07 + R() * 0.08, dur: 0.45, gain: 0.22 * (1 - 0.35 * pos) + 0.05, pan: R() * 1.6 - 0.8 }));
  }
  v.push(Nz({ dur: span + 0.3, shape: 'bell', peak: 0.3, shapePow: 1.2, filter: { type: 'hp', f0: 6500 }, flutter: { rate: 16, depth: 0.7 }, gain: 0.12 }));
  v.push(O({ f0: base / 2, f1: base / 2 * (P.dir < 0 ? 0.8 : 1.25), dur: span + 0.2, shape: 'bell', peak: 0.4, gain: 0.06, vib: 0.01, vibRate: 5 }));
  return { voices: v, fx: { reverb: { mix: 0.45, size: 0.8, damp: 0.3 }, delay: { time: 0.11, fb: 0.35, mix: 0.22, pp: true } } };
}, { usesCount: true });
def('portal', 'Portal', 'fx', 1.4, ['portal', 'teleport', 'warp', 'summon', 'vortex', 'dimension', 'cast'], (P, R) => {
  const f = 110 * P.pm, span = 1.2 * P.lm, v = [];
  v.push(Fm({ f0: f, f1: f * (P.dir < 0 ? 0.5 : 2.2), curve: 1.4, ratio: 1.5, index0: 1, index1: 5, dur: span, shape: 'bell', peak: 0.7, gain: 0.35, vib: 0.02, vibRate: 7 }));
  v.push(Nz({ noise: 'pink', dur: span, shape: 'bell', peak: 0.7, filter: { type: 'bp', f0: 300, f1: 4000, q: 2.5 }, gain: 0.5, pan: -0.6, pan1: 0.6 }));
  for (let i = 0; i < 10; i++) v.push(Pa({ t: span * (0.45 + 0.5 * R()), f0: 1400 * P.pm * st(Math.floor(R() * 5) * 2.4), partials: MAT.glass, tau: 0.08, dur: 0.35, gain: 0.1, pan: R() * 1.4 - 0.7 }));
  return { voices: v, fx: { reverb: { mix: 0.5, size: 0.85, damp: 0.35 }, delay: { time: 0.16, fb: 0.3, mix: 0.15, pp: true } } };
});
const scrollBuild = def0 => (P, R) => {
  const n = P.count || def0, v = []; let t = 0;
  for (let i = 0; i < n; i++) {
    const f = 4200 * P.pm * (1 + P.dir * 0.04 * i) * jit(R, 0.04), g = 0.7 * (1 - 0.4 * i / Math.max(1, n));
    if (P.mat) v.push(...hit(P, R, { t, f: f * 0.6, tau: 0.003, gain: g }));
    else { v.push(Nz({ t, dur: 0.006, tau: 0.0015, filter: { type: 'bp', f0: f, q: 3 }, gain: g * 1.6 })); v.push(O({ t, f0: f * 0.55, dur: 0.012, tau: 0.0025, gain: g * 0.3 })); }
    t += 0.032 * P.lm * (1 + i * 0.08) * jit(R, 0.1);
  }
  return { voices: v, fx: { reverb: { mix: 0.04, size: 0.2 } } };
};
def('scroll', 'Scroll ticks', 'motion', 0.25, ['scroll', 'ratchet', 'wheel', '~list', 'slider', 'dial', 'spin', 'knob', 'rotary', 'crank', 'wind-up'], scrollBuild(6), { usesCount: true });
def('tick', 'Tick', 'impact', 0.03, ['tick', 'tik', 'tock', 'clock', 'step', 'notch'], scrollBuild(1), { usesCount: true });
def('pageturn', 'Page turn', 'motion', 0.45, ['pageturn', 'page', 'turn', 'flip', 'paper', 'cardflip', 'leaf', 'rustl', 'shuffle', 'deal', '~card', '~book'], (P, R) => {
  const d = 0.38 * P.lm, up = P.dir >= 0;
  return {
    voices: [
      Nz({ noise: 'pink', dur: d, shape: 'bell', peak: 0.35, shapePow: 1.3, filter: { type: 'bp', f0: up ? 900 : 3800, f1: up ? 3800 : 900, q: 0.9, curve: 0.7 }, flutter: { rate: 38, depth: 0.75 }, crackle: 0.02, gain: 1.1, pan: -0.3, pan1: 0.3 }),
      Nz({ dur: d * 0.9, shape: 'bell', peak: 0.4, filter: { type: 'hp', f0: 5000 }, flutter: { rate: 55, depth: 0.85 }, gain: 0.25 }),
      Nz({ noise: 'brown', t: d * 0.8, dur: 0.07, tau: 0.022, filter: { type: 'lp', f0: 700 }, gain: 0.6 })
    ], fx: { reverb: { mix: 0.06, size: 0.25 } }
  };
});
def('whoosh', 'Whoosh', 'motion', 0.45, ['whoosh', 'swoosh', 'swish', 'woosh', 'slide', 'transition', 'dash', 'wind', 'zoom', 'fly', 'swing', 'drag', 'throw', 'pass'], (P, R) => {
  const d = 0.45 * P.lm, up = P.dir >= 0;
  return {
    voices: [
      Nz({ noise: 'pink', dur: d, shape: 'bell', peak: 0.55, shapePow: 1.6, filter: { type: 'bp', f0: up ? 350 : 2800, f1: up ? 2800 : 350, q: 1.6, poles: 4 }, gain: 2.4, pan: -0.7, pan1: 0.7 }),
      Nz({ dur: d * 0.9, shape: 'bell', peak: 0.6, shapePow: 2, filter: { type: 'hp', f0: up ? 3000 : 7000, f1: up ? 7000 : 3000 }, gain: 0.18, pan: -0.5, pan1: 0.5 })
    ], fx: { reverb: { mix: 0.1, size: 0.4 } }
  };
});
def('swipe', 'Swipe', 'motion', 0.22, ['swip', 'flick', 'swoop', 'whip'], (P, R) => {
  const d = 0.22 * P.lm, up = P.dir >= 0;
  return { voices: [Nz({ noise: 'pink', dur: d, shape: 'bell', peak: 0.4, shapePow: 1.4, filter: { type: 'bp', f0: up ? 900 : 5000, f1: up ? 5000 : 900, q: 1.8, poles: 4 }, gain: 2.6, pan: -0.6, pan1: 0.6 })], fx: { reverb: { mix: 0.06, size: 0.3 } } };
});
def('open', 'Open', 'motion', 0.3, ['open', 'expand', 'popup', 'reveal', 'show', 'appear', 'unfold', 'launch', 'start', '~chest', '~door', '~lid', '~window', '~panel', '~modal', '~menu', '~drawer'], (P, R) => {
  const f = 320 * P.pm * jit(R, 0.05), d = 0.25 * P.lm;
  const v = [O({ f0: f, f1: f * 2.4, sweep: 0.18 * P.lm, curve: 0.55, dur: d, a: 0.01, tau: 0.12 * P.lm, gain: 0.45 }), O({ wave: 'tri', f0: f * 2, f1: f * 4.8, sweep: 0.18 * P.lm, curve: 0.55, dur: d, a: 0.01, tau: 0.1 * P.lm, gain: 0.1 }),
  Nz({ noise: 'pink', dur: d * 0.9, shape: 'bell', peak: 0.6, filter: { type: 'bp', f0: 600, f1: 3000, q: 1.2 }, gain: 0.8 })];
  v.push(...hit(P, R, { f: 2600 * P.pm, tau: 0.004, gain: 0.3 }));
  return { voices: v, fx: { reverb: { mix: 0.12, size: 0.4 } } };
});
def('close', 'Close', 'motion', 0.3, ['clos', 'collapse', 'hide', 'minimi', 'shut', 'fold', 'disappear', 'end', 'stop'], (P, R) => {
  const f = 760 * P.pm * jit(R, 0.05), d = 0.22 * P.lm;
  const v = [O({ f0: f, f1: f * 0.4, sweep: 0.17 * P.lm, curve: 0.7, dur: d, a: 0.004, tau: 0.1 * P.lm, gain: 0.42 }),
  Nz({ noise: 'pink', dur: d * 0.9, shape: 'bell', peak: 0.4, filter: { type: 'bp', f0: 3000, f1: 600, q: 1.2 }, gain: 0.8 }),
  O({ t: d * 0.85, f0: 220 * P.pm, f1: 120 * P.pm, sweep: 0.03, dur: 0.07, tau: 0.02, gain: 0.45 })];
  v.push(...hit(P, R, { t: d * 0.85, f: 2200 * P.pm, tau: 0.005, gain: 0.4 }));
  return { voices: v, fx: { reverb: { mix: 0.1, size: 0.35 } } };
});
def('toggle', 'Toggle', 'impact', 0.08, ['toggle', 'switch', 'checkbox', 'check', 'radio', 'flipswitch', 'lever'], (P, R) => {
  const on = P.dir >= 0, v = [];
  v.push(...hit(P, R, { f: 2600 * P.pm, tau: 0.004, gain: 0.6 }));
  v.push(...hit(P, R, { t: 0.028 * P.lm, f: (on ? 3400 : 1900) * P.pm, tau: 0.004, gain: 0.7 }));
  v.push(O({ t: 0.028 * P.lm, f0: (on ? 1200 : 1500) * P.pm, f1: (on ? 1500 : 1100) * P.pm, dur: 0.05, tau: 0.015, gain: 0.25 }));
  return { voices: v, fx: { reverb: { mix: 0.04, size: 0.2 } } };
});
def('coin', 'Coin pickup', 'fx', 0.35, ['coin', 'pickup', 'collect', 'gem', 'score', 'point', 'cash', 'money', 'gold', 'loot', 'item', 'treasure'], (P, R) => {
  const f = 988 * P.pm;
  return { voices: [O({ wave: 'square', f0: f, dur: 0.08 * P.lm, sus: 0.85, tau: 1, gain: 0.33, r: 0.005 }), O({ wave: 'square', t: 0.075 * P.lm, f0: f * 1.335, dur: 0.3 * P.lm, sus: 0.25, tau: 0.12 * P.lm, gain: 0.33, r: 0.03 })], fx: { lp: 9000, reverb: { mix: 0.08, size: 0.3 } } };
});
def('powerup', 'Power up', 'fx', 0.6, ['powerup', 'charge', 'boost', 'upgrade', 'energ', 'rise', 'grow'], (P, R) => {
  const d = 0.6 * P.lm, f = 220 * P.pm;
  return { voices: [O({ wave: P.retro ? 'square' : 'saw', f0: f, f1: f * 8, sweep: d, steps: 14, dur: d, sus: 0.85, tau: 1, vib: 0.02, vibRate: 22, gain: 0.3, r: 0.08, filter: { type: 'lp', f0: 1500, f1: 7000 } }), O({ wave: 'tri', f0: f * 2, f1: f * 16, sweep: d, dur: d, sus: 0.8, tau: 1, gain: 0.12, r: 0.08 })], fx: { delay: { time: 0.09, fb: 0.3, mix: 0.2 }, reverb: { mix: 0.12, size: 0.4 } } };
});
def('powerdown', 'Power down', 'fx', 0.6, ['powerdown', 'shutdown', 'deplete', 'drain', 'weaken', 'die', 'death', 'lose', 'gameover', 'deflate'], (P, R) => {
  const d = 0.7 * P.lm, f = 1760 * P.pm;
  return { voices: [O({ wave: P.retro ? 'square' : 'saw', f0: f, f1: f / 16, sweep: d, curve: 0.8, dur: d, sus: 0.85, tau: 1, vib: 0.03, vibRate: 12, gain: 0.3, r: 0.1, filter: { type: 'lp', f0: 6000, f1: 800 } })], fx: { delay: { time: 0.1, fb: 0.25, mix: 0.15 }, reverb: { mix: 0.12, size: 0.4 } } };
});
def('levelup', 'Level up', 'tonal', 1.0, ['levelup', 'fanfare', 'reward', 'victory', 'win', 'winner', 'trophy', 'champion', 'triumph', 'celebrat', 'bonus', 'jackpot'], (P, R) => {
  const semis = P.mood < 0 ? [0, 3, 7, 12, 15] : [0, 4, 7, 12, 16], f = 523 * P.pm, sp = 0.075 * P.lm, v = [];
  semis.forEach((s, i) => { const last = i === semis.length - 1, fr = f * st(s), d = last ? 0.55 * P.lm : sp * 1.4; v.push(O({ wave: 'square', pw: 0.25, t: i * sp, f0: fr, dur: d, a: 0.002, tau: last ? 0.35 * P.lm : 0.08, sus: last ? 0.3 : 0.4, gain: 0.24, vib: last ? 0.012 : 0, vibRate: 6, r: 0.03, filter: { type: 'lp', f0: 4500 } })); v.push(O({ wave: 'tri', t: i * sp, f0: fr * 2, dur: d, tau: last ? 0.3 : 0.06, gain: 0.12 })); });
  return { voices: v, fx: { reverb: { mix: 0.25, size: 0.6 }, delay: { time: 0.15, fb: 0.25, mix: 0.12, pp: true } } };
});
def('laser', 'Laser / Zap', 'fx', 0.25, ['laser', 'zap', 'shoot', 'blast', 'pew', 'beam', 'ray', 'phaser', 'shot', 'fire', 'electric', 'shock', 'spark'], (P, R) => {
  const f = 2200 * P.pm * jit(R, 0.08), d = 0.22 * P.lm;
  return { voices: [O({ wave: 'saw', f0: f, f1: f / 12, sweep: d, curve: 0.35, dur: d, sus: 0.3, tau: 0.1, gain: 0.35, filter: { type: 'lp', f0: 7000 } }), O({ wave: 'square', f0: f / 2, f1: f / 24, sweep: d, curve: 0.35, dur: d, sus: 0.2, tau: 0.08, gain: 0.15 })], fx: { delay: { time: 0.06, fb: 0.25, mix: 0.15, pp: true }, reverb: { mix: 0.06, size: 0.3 } } };
});
def('lock', 'Lock', 'impact', 0.2, ['lock', 'latch', 'secure', 'padlock', 'bolt', 'clamp', 'seal'], (P, R) => {
  const Q = Object.assign({}, P, { mat: P.mat || 'metal' }), v = [];
  v.push(...hit(Q, R, { f: 2400 * P.pm, tau: 0.012, gain: 0.6 }));
  v.push(...hit(Q, R, { t: 0.07 * P.lm, f: 900 * P.pm, tau: 0.02, gain: 0.8 }));
  v.push(O({ t: 0.07 * P.lm, f0: 160 * P.pm, f1: 110 * P.pm, dur: 0.08, tau: 0.03, gain: 0.5 }));
  return { voices: v, fx: { reverb: { mix: 0.07, size: 0.25 } } };
});
def('unlock', 'Unlock', 'impact', 0.3, ['unlock', 'unlatch', 'release', 'unseal', 'unbolt'], (P, R) => {
  const Q = Object.assign({}, P, { mat: P.mat || 'metal' }), v = [];
  v.push(...hit(Q, R, { f: 900 * P.pm, tau: 0.018, gain: 0.7 }));
  v.push(...hit(Q, R, { t: 0.08 * P.lm, f: 2600 * P.pm, tau: 0.01, gain: 0.6 }));
  v.push(Pa({ t: 0.12 * P.lm, f0: 2000 * P.pm, f1: 2400 * P.pm, partials: MAT.glass, tau: 0.1, dur: 0.3, gain: 0.15 }));
  return { voices: v, fx: { reverb: { mix: 0.12, size: 0.35 } } };
});
const keyBuild = def0 => (P, R) => {
  const n = P.count || def0, Q = Object.assign({}, P, { mat: P.mat || 'plastic' }), v = []; let t = 0;
  for (let i = 0; i < n; i++) { v.push(...hit(Q, R, { t, f: 2200 * P.pm * jit(R, 0.15), tau: 0.008 * P.lm, gain: 0.7 * jit(R, 0.2) })); v.push(O({ t, f0: 135 * P.pm, dur: 0.028, tau: 0.009, gain: 0.16 })); t += (0.07 + R() * 0.08) * P.lm; }
  return { voices: v, fx: { reverb: { mix: 0.04, size: 0.2 } } };
};
def('typing', 'Typing', 'impact', 0.5, ['typing', 'typewrit', 'keyboard', 'type', '~text', '~dialog', '~dialogue', '~chat'], keyBuild(6), { usesCount: true });
def('key', 'Key press', 'impact', 0.06, ['key', 'keystroke', 'keypress', 'keycap'], keyBuild(1), { usesCount: true });
def('thud', 'Thud / Drop', 'impact', 0.25, ['thud', 'drop', 'land', 'impact', 'bump', 'thump', 'slam', 'hit', 'punch', 'stomp', 'place', 'put'], (P, R) => {
  const f = 140 * P.pm * jit(R, 0.08);
  // "metal pipe hit" or "glass hit" is a resonant strike, not a dull thump — when the
  // text names a hard material, let the body ring instead of burying it under a sine.
  if (P.mat && ['metal', 'glass', 'stone', 'wood'].includes(P.mat)) {
    const pitch = { metal: 620, glass: 2200, stone: 300, wood: 420 }[P.mat] * P.pm;
    return {
      voices: [
        ...hit(P, R, { f: pitch * jit(R, 0.06), tau: 0.045 * P.lm, gain: 0.9 }),
        O({ f0: f, f1: f / 2.4, sweep: 0.07 * P.lm, curve: 0.5, dur: 0.1 * P.lm, tau: 0.03, gain: 0.2 }),
        { type: 'grains', t: 0, dur: 0.04, count: 6, f0: 2200 * P.pm, spread: 0.9, grain: 0.005, panSpread: 0.25, gain: 0.25 }
      ], fx: { reverb: { mix: 0.12, size: 0.32 } }
    };
  }
  return { voices: [O({ f0: f, f1: f / 3, sweep: 0.1 * P.lm, curve: 0.5, dur: 0.2 * P.lm, tau: 0.055 * P.lm, gain: 0.9 }), Nz({ noise: 'brown', dur: 0.07, tau: 0.025, filter: { type: 'lp', f0: 600 }, gain: 0.6 }), { type: 'grains', t: 0, dur: 0.05, count: 7, f0: 1600 * P.pm, spread: 0.8, grain: 0.006, panSpread: 0.25, gain: 0.3 }, ...hit(P, R, { f: 1800 * P.pm, tau: 0.005, gain: 0.22 })], fx: { reverb: { mix: 0.08, size: 0.3 } } };
});
def('knock', 'Knock', 'impact', 0.3, ['knock', 'rap', 'wood block', 'woodblock', 'clave'], (P, R) => {
  const n = P.count || 2, Q = Object.assign({}, P, { mat: P.mat || 'wood' }), v = [];
  for (let i = 0; i < n; i++) { const t = i * 0.14 * P.lm; v.push(...hit(Q, R, { t, f: 1800 * P.pm * jit(R, 0.05), tau: 0.03, gain: 0.8 })); v.push(O({ t, f0: 165 * P.pm, dur: 0.04, tau: 0.014, gain: 0.22 })); }
  return { voices: v, fx: { reverb: { mix: 0.1, size: 0.3 } } };
}, { usesCount: true });
def('pluck', 'Pluck', 'tonal', 0.5, ['pluck', 'string', 'harp', 'strum', 'guitar', 'twang', 'koto'], (P, R) => {
  const n = P.count || 1, f = 330 * P.pm, sc = [0, 4, 7, 12, 16], v = [];
  for (let i = 0; i < n; i++) v.push(Pl({ t: i * 0.06 * P.lm, f0: f * st(sc[i % 5] * (P.dir < 0 ? -1 : 1)), dur: 0.8 * P.lm, damp: 0.994 + 0.004 * Math.min(1, P.lm - 0.5), bright: 0.7 * P.br, gain: 0.5 }));
  return { voices: v, fx: { reverb: { mix: 0.15, size: 0.4 } } };
}, { usesCount: true });
def('glitch', 'Glitch', 'fx', 0.4, ['glitch', 'static', 'corrupt', 'bug', 'malfunction', 'stutter', 'interference', 'hack', 'scramble'], (P, R) => {
  const n = 6 + Math.floor(R() * 5), v = []; let t = 0;
  for (let i = 0; i < n; i++) { const d = (0.015 + R() * 0.045) * P.lm; if (R() < 0.6) v.push(O({ wave: R() < 0.5 ? 'square' : 'saw', t, f0: (200 + R() * 2800) * P.pm, f1: (200 + R() * 2800) * P.pm, dur: d, sus: 0.9, tau: 1, gain: 0.3, r: 0.001 })); else v.push(Nz({ t, dur: d, sus: 0.9, tau: 1, gain: 0.3, r: 0.001, filter: { type: 'bp', f0: 500 + R() * 5000, q: 2 } })); t += d * (0.6 + R() * 0.8); }
  return { voices: v, fx: { bits: 5, down: 4, reverb: { mix: 0.05, size: 0.2 } } };
});
def('blip', 'Blip / Beep', 'tonal', 0.12, ['beep', 'blip', 'boop', 'bleep', 'bip', 'chirp', 'tone'], (P, R) => {
  const f = 1000 * P.pm * jit(R, 0.03), n = P.count || 1, v = [];
  for (let i = 0; i < n; i++) v.push(O({ wave: P.retro ? 'square' : 'sine', t: i * 0.12 * P.lm, f0: f * (1 + P.dir * 0.12 * i), f1: f * (1 + P.dir * 0.12 * i) * (1 + P.dir * 0.05), dur: 0.1 * P.lm, a: 0.002, sus: 0.6, tau: 0.2, gain: 0.4, r: 0.01 }));
  return { voices: v, fx: { reverb: { mix: 0.05, size: 0.25 } } };
}, { usesCount: true });
/* ---------- real-world sounds ----------
   The set above is all UI. Anything physical — a scrape, rain, footsteps on grit,
   a bottle clinking — had no recipe at all and fell through to whichever UI recipe
   the hash happened to pick, which is why those prompts came back unrelated to the
   words. These cover the main physical families. */
def('clink', 'Clink / Ring', 'impact', 0.35, ['clink', 'clank', 'ding', 'ting', 'chink', 'bottle', 'mug', 'cup', 'jar', 'cutlery', 'glassware', 'tink'], (P, R) => {
  const n = P.count || 1, Q = Object.assign({}, P, { mat: P.mat || 'glass' }), v = [];
  for (let i = 0; i < n; i++) v.push(...hit(Q, R, { t: i * 0.13 * P.lm, f: 2600 * P.pm * jit(R, 0.12), tau: 0.03 * P.lm, gain: 0.75 * jit(R, 0.15) }));
  return { voices: v, fx: { reverb: { mix: 0.14, size: 0.3 } } };
}, { usesCount: true });

def('scrape', 'Scrape / Slide', 'motion', 0.5, ['scrape', 'scratch', 'grind', 'rasp', 'rub', 'sword', 'blade', 'unsheath', 'sheath', 'saw', 'file', 'sanding', 'drag'], (P, R) => {
  const d = 0.45 * P.lm, mat = P.mat || 'metal';
  const bright = mat === 'metal' ? 1 : 0.6;
  return {
    voices: [
      // the body of the scrape: many tiny contacts, dense and moving
      { type: 'grains', t: 0, dur: d, count: Math.round(170 * P.lm), f0: 2600 * P.pm * bright, spread: 1.5, grain: 0.004, density: 1, tone: 0.25, panSpread: 0.35, gain: 0.6 },
      // the ring the surface picks up as it is dragged
      { type: 'bands', t: 0.01, dur: d, bands: [[1800 * P.pm * bright, 7, 1, 0], [3400 * P.pm * bright, 9, 0.7, 0], [5600 * P.pm * bright, 11, 0.4, 0]], noise: 'white', sus: 0.8, tau: 0.25, a: 0.02, r: 0.06, gain: 0.5 * P.br, drift: { pitch: 35, amp: 0.3, rate: 7 } },
      Nz({ noise: 'pink', dur: d, sus: 0.7, tau: 0.3, a: 0.03, r: 0.05, filter: { type: 'hp', f0: 900 }, gain: 0.18 })
    ], fx: { reverb: { mix: 0.12, size: 0.3 } }
  };
});

def('rustle', 'Rustle', 'motion', 0.4, ['rustle', 'crinkle', 'crumple', 'cloth', 'fabric', 'wrapper', 'leaves', 'foliage', 'shuffle'], (P, R) => {
  const d = 0.4 * P.lm;
  return {
    voices: [
      { type: 'grains', t: 0, dur: d, count: Math.round(120 * P.lm), f0: 5200 * P.pm, spread: 1.2, grain: 0.005, density: 0.9, tone: 0.1, panSpread: 0.5, gain: 0.55 },
      Nz({ noise: 'white', dur: d, shape: 'bell', peak: 0.35, shapePow: 1.4, filter: { type: 'hp', f0: 2200 }, gain: 0.3 * P.br })
    ], fx: { reverb: { mix: 0.08, size: 0.25 } }
  };
});

def('gravel', 'Footstep / Grit', 'impact', 0.45, ['gravel', 'footstep', 'footsteps', 'step', 'steps', 'walk', 'walking', 'crunch', 'snow', 'dirt', 'grit', 'gritty', 'boots'], (P, R) => {
  const n = P.count || 1, v = [];
  for (let i = 0; i < n; i++) {
    const t = i * 0.42 * P.lm;
    v.push({ type: 'grains', t, dur: 0.17 * P.lm, count: Math.round(55 * P.lm), f0: 2300 * P.pm, spread: 1.4, grain: 0.005, density: 2.2, tone: 0.15, panSpread: 0.3, gain: 0.7 * jit(R, 0.15) });
    v.push(Nz({ t, noise: 'brown', dur: 0.09, tau: 0.03, filter: { type: 'lp', f0: 900 }, gain: 0.35 }));
    v.push(O({ t, f0: 110 * P.pm, f1: 80 * P.pm, sweep: 0.05, dur: 0.07, tau: 0.025, gain: 0.22 }));
  }
  return { voices: v, fx: { reverb: { mix: 0.1, size: 0.35 } } };
}, { usesCount: true });

def('ambience', 'Ambience / Weather', 'motion', 1.8, ['rain', 'wind', 'storm', 'breeze', 'waves', 'ocean', 'sea', 'river', 'stream', 'thunder', 'rumble', 'ambience', 'ambient', 'atmosphere', 'roomtone', 'drone', 'hum', 'fire', 'campfire', 'bonfire'], (P, R) => {
  const raw = ' ' + String(P._text || '') + ' ';
  const isFire = /fire|crackl|campfire|bonfire/.test(raw), isRain = /rain|drizzle|shower/.test(raw);
  const isWater = /wave|ocean|sea|river|stream|water/.test(raw), isRumble = /thunder|rumble|drone|hum/.test(raw);
  const d = clamp(2.4 * P.lm, 0.6, 6), v = [];
  if (isRain) {
    v.push({ type: 'grains', t: 0, dur: d, count: 380, f0: 6000 * P.pm, spread: 1.1, grain: 0.0035, density: 1, tone: 0.1, panSpread: 0.8, gain: 0.5 });
    v.push({ type: 'bands', t: 0, dur: d, bands: [[1400, 1.2, 1, 0], [3800, 1.6, 0.7, 0]], noise: 'pink', sus: 1, tau: 9, a: 0.25, r: 0.3, gain: 0.45 * P.br, drift: { amp: 0.18, rate: 0.5 } });
  } else if (isFire) {
    v.push({ type: 'grains', t: 0, dur: d, count: 150, f0: 3200 * P.pm, spread: 1.8, grain: 0.007, density: 1, tone: 0.2, panSpread: 0.6, gain: 0.65 });
    v.push({ type: 'bands', t: 0, dur: d, bands: [[260, 1.1, 1, 0], [800, 1.4, 0.6, 0]], noise: 'brown', sus: 1, tau: 9, a: 0.3, r: 0.4, gain: 0.55, drift: { amp: 0.35, rate: 1.1 } });
  } else if (isRumble) {
    v.push({ type: 'bands', t: 0, dur: d, bands: [[55 * P.pm, 1.4, 1, 0], [130 * P.pm, 1.6, 0.6, 0], [320 * P.pm, 2, 0.25, 0]], noise: 'brown', sus: 1, tau: 9, a: 0.4, r: 0.6, gain: 0.8, drift: { amp: 0.3, rate: 0.35 } });
  } else if (isWater) {
    v.push({ type: 'bands', t: 0, dur: d, bands: [[520, 1, 1, 0], [1500, 1.3, 0.7, 0], [3600, 1.8, 0.35, 0]], noise: 'pink', sus: 1, tau: 9, a: 0.5, r: 0.7, gain: 0.7 * P.br, drift: { amp: 0.45, rate: 0.28 } });
    v.push({ type: 'grains', t: 0, dur: d, count: 90, f0: 4200, spread: 1.3, grain: 0.006, density: 1, tone: 0.1, panSpread: 0.7, gain: 0.25 });
  } else { // wind / generic bed
    v.push({ type: 'bands', t: 0, dur: d, bands: [[420 * P.pm, 2.2, 1, 0], [1100 * P.pm, 3, 0.7, 0], [2600 * P.pm, 4, 0.35, 0]], noise: 'pink', sus: 1, tau: 9, a: 0.5, r: 0.8, gain: 0.75 * P.br, drift: { pitch: 60, amp: 0.5, rate: 0.4 } });
  }
  return { voices: v, fx: { reverb: { mix: 0.1, size: 0.45 }, loop: { cross: 220, flat: 0.6 } } };
});

const RMAP = Object.fromEntries(RECIPES.map(r => [r.id, r]));

/* ---------- text interpreter ---------- */
function defaultP() { return { pm: 1, lm: 1, br: 1, wet: 0, echo: 0, crush: 0, drive: 0, soft: 0, hard: 0, count: 0, dir: 0, mat: null, retro: false, mood: 0, durTarget: 0 }; }
const MODS = [];
function mod(words, label, fn) { MODS.push({ words, label, fn }); }
mod(['high', 'higher', 'tiny', 'small', 'thin', 'chirpy', 'squeaky', 'treble'], 'higher pitch', (P, k) => P.pm *= 1 + 0.35 * k);
mod(['low', 'lower', 'deep', 'deeper', 'bass', 'bassy', 'sub', 'rumbly'], 'lower pitch', (P, k) => P.pm /= 1 + 0.35 * k);
mod(['big', 'large', 'huge', 'heavy', 'massive', 'fat', 'chunky', 'thick', 'weighty'], 'bigger', (P, k) => { P.pm /= 1 + 0.22 * k; P.lm *= 1 + 0.2 * k; P.hard += 0.3 * k; });
mod(['short', 'quick', 'fast', 'brief', 'snappy', 'tight', 'rapid', 'instant', 'staccato'], 'shorter', (P, k) => P.lm /= 1 + 0.4 * k);
mod(['long', 'slow', 'extended', 'lingering', 'sustained', 'lengthy', 'drawn', 'gradual'], 'longer', (P, k) => P.lm *= 1 + 0.6 * k);
mod(['soft', 'gentle', 'subtle', 'quiet', 'muted', 'smooth', 'mellow', 'delicate', 'light', 'calm', 'relaxing', 'cozy'], 'softer', (P, k) => P.soft += k);
mod(['hard', 'punchy', 'loud', 'aggressive', 'strong', 'sharp', 'powerful', 'intense', 'impactful', 'snappier', 'crisp'], 'punchier', (P, k) => P.hard += k);
mod(['bright', 'sparkly', 'airy', 'clear', 'shiny', 'brilliant', 'clean'], 'brighter', (P, k) => P.br *= 1 + 0.4 * k);
mod(['dark', 'muffled', 'warm', 'dull', 'murky', 'underwater', 'distant'], 'darker', (P, k) => P.br /= 1 + 0.5 * k);
mod(['reverb', 'reverby', 'spacious', 'hall', 'cave', 'cathedral', 'ambient', 'ethereal', 'dreamy', 'roomy', 'epic', 'cinematic', 'vast', 'atmospheric', 'wet'], 'more space', (P, k) => P.wet += k);
mod(['dry', 'intimate', 'tight'], 'dry', (P, k) => P.wet -= 1);
mod(['echo', 'echoey', 'echoing', 'delay', 'delayed', 'repeating'], 'echo', (P, k) => P.echo += k);
mod(['retro', '8bit', 'chiptune', 'arcade', 'pixel', 'nes', 'gameboy', 'lofi', 'oldschool', 'vintage', 'nostalgic', '16bit'], 'retro 8-bit', P => P.retro = true);
mod(['distorted', 'gritty', 'crunchy', 'dirty', 'fuzzy', 'harsh', 'overdriven', 'raspy'], 'distortion', (P, k) => P.drive += k);
mod(['crushed', 'bitcrushed', 'degraded', 'broken', 'lofi-crush', 'grainy'], 'bit-crushed', (P, k) => P.crush += k);
mod(['metal', 'metallic', 'steel', 'iron', 'chrome', 'brass', 'mechanical'], 'metal', P => P.mat = 'metal');
mod(['glass', 'glassy', 'crystal', 'ice', 'icy', 'crystalline', 'porcelain'], 'glass', P => P.mat = 'glass');
mod(['wood', 'wooden', 'woody', 'bamboo', 'organic'], 'wood', P => P.mat = 'wood');
mod(['plastic', 'toy', 'rubber', 'rubbery'], 'plastic', P => P.mat = 'plastic');
mod(['digital', 'electronic', 'synth', 'synthetic', 'scifi', 'futuristic', 'tech', 'techy', 'robotic', 'robot', 'cyber', 'hologram', 'holographic', 'hud', 'computer', 'space'], 'digital', P => { P.mat = 'digital'; });
mod(['watery', 'bubbly', 'aquatic'], 'watery', P => P.mat = 'water');
mod(['papery', 'cloth', 'fabric', 'leather', 'velvet'], 'soft material', P => P.mat = 'paper');
mod(['rising', 'up', 'upward', 'ascending', 'rises', 'climbing', 'on'], 'rising', P => P.dir = 1);
mod(['falling', 'down', 'downward', 'descending', 'falls', 'sinking', 'off'], 'falling', P => P.dir = -1);
mod(['double', 'twice', 'two'], '×2', P => P.count = 2);
mod(['triple', 'thrice', 'three'], '×3', P => P.count = 3);
mod(['four'], '×4', P => P.count = 4);
mod(['five'], '×5', P => P.count = 5);
mod(['many', 'multiple', 'several', 'lots', 'flurry', 'burst'], 'many', P => P.count = 8);
mod(['cute', 'playful', 'cartoon', 'cartoony', 'bouncy', 'fun', 'whimsical', 'kawaii', 'silly', 'goofy'], 'cute', (P, k) => { P.pm *= 1 + 0.25 * k; P.lm /= 1 + 0.12 * k; P.mood = Math.max(P.mood, 1); });
mod(['happy', 'positive', 'cheerful', 'joyful', 'uplifting', 'pleasant', 'friendly', 'major'], 'happy', P => P.mood = 1);
mod(['sad', 'negative', 'minor', 'sinister', 'evil', 'ominous', 'spooky', 'creepy', 'scary', 'haunted', 'cursed', 'eerie', 'mysterious'], 'dark mood', (P, k) => { P.mood = -1; P.pm /= 1 + 0.15 * k; P.wet += 0.5 * k; });
mod(['heavenly', 'angelic', 'celestial', 'divine', 'holy', 'radiant'], 'heavenly', (P, k) => { P.wet += 1.2 * k; P.br *= 1.2; P.mood = 1; P.pm *= 1.1; });
mod(['satisfying', 'premium', 'polished', 'elegant', 'modern', 'sleek', 'minimal', 'refined'], 'polished', P => { P.soft += 0.35; P.wet += 0.2; });
const MODMAP = {}; MODS.forEach(m => m.words.forEach(w => MODMAP[w] = m));
const INTENS = { very: 1.7, super: 1.8, extra: 1.6, really: 1.6, ultra: 2, so: 1.5, extremely: 2, slightly: 0.5, somewhat: 0.6, kinda: 0.6, bit: 0.5, little: 0.6, mildly: 0.5 };
const NUMW = { one: 1 };
const PHRASES = [[/power[\s-]?ups?/g, 'powerup'], [/power[\s-]?downs?/g, 'powerdown'], [/level[\s-]?ups?/g, 'levelup'], [/page[\s-]?(turn|flip)\w*/g, 'pageturn'], [/card[\s-]?flip\w*/g, 'cardflip'], [/water[\s-]?drop\w*/g, 'bubble'], [/(8|eight)[\s-]?bit/g, '8bit'], [/16[\s-]?bit/g, '16bit'], [/lo[\s-]?fi/g, 'lofi'], [/sci[\s-]?fi/g, 'scifi'], [/pop[\s-]?ups?/g, 'popup'], [/mouse[\s-]?over/g, 'mouseover'], [/turn(ing|s|ed)? on\b/g, 'toggle on'], [/turn(ing|s|ed)? off\b/g, 'toggle off'], [/switch(ing|ed)? on\b/g, 'toggle on'], [/switch(ing|ed)? off\b/g, 'toggle off'], [/check[\s-]?box/g, 'checkbox'], [/game[\s-]?over/g, 'gameover'], [/shut[\s-]?down/g, 'shutdown'], [/wood[\s-]?block/g, 'woodblock'], [/key[\s-]?press/g, 'keypress'], [/big room/g, 'roomy']];
const KWS = []; RECIPES.forEach(r => r.kw.forEach(k => { const ctx = k[0] === '~'; KWS.push([ctx ? k.slice(1) : k, r.id, ctx ? 1 : k.length]); }));
RECIPES.forEach(r => r.kw = r.kw.map(k => k.replace('~', '')));
KWS.sort((a, b) => b[0].length - a[0].length);
const SUFFIX = ['ing', 'ed', 'er', 'est', 'ly', 'y', 's', 'es'];

function interpret(text) {
  const raw = String(text || '').toLowerCase();
  const P = defaultP(); const tags = []; const scores = {}; const firstPos = {};
  P._text = raw; // some recipes (ambience) branch on the wording, not just the keyword
  const dm = raw.match(/(\d+(?:\.\d+)?)\s*(ms|millisec\w*|s|sec|secs|seconds?)\b/);
  if (dm) { let d = parseFloat(dm[1]); if (/^m/.test(dm[2])) d /= 1000; if (d > 0.01 && d <= 6) { P.durTarget = d; tags.push(d < 1 ? Math.round(d * 1000) + 'ms' : d + 's'); } }
  let cm = raw.match(/\bx\s*(\d{1,2})\b/) || raw.match(/\b(\d{1,2})\s*(x|times|ticks|clicks|taps|hits|notes|bubbles|knocks|pops)\b/);
  if (cm) { P.count = clamp(parseInt(cm[1]), 1, 24); tags.push('×' + P.count); }
  let s = ' ' + raw.replace(/(\d+(?:\.\d+)?)\s*(ms|millisec\w*|s|sec|secs|seconds?)\b/g, ' ').replace(/[^a-z0-9\s-]/g, ' ') + ' ';
  PHRASES.forEach(([re, rep]) => { s = s.replace(re, ' ' + rep + ' '); });
  // strip stopwords only as whole words
  const STOP = new Set(['sound', 'sounds', 'effect', 'effects', 'sfx', 'noise', 'audio', 'ui', 'for', 'a', 'an', 'the', 'of', 'with', 'and', 'like', 'that', 'is', 'in', 'my', 'game', 'app', 'when', 'it', 'kind', 'some', 'please', 'make', 'me', 'create', 'generate', 'give', 'to', 'as', 'but', 'not', 'too', 'sort', 'type-of', 'button-ish', 'feel', 'feeling', 'style', 'version', 'thing', 'just', 'bit-of']);
  const toks = s.split(/\s+/).filter(Boolean);
  let k = 1;
  toks.forEach((tok, pos) => {
    if (STOP.has(tok)) return;
    if (INTENS[tok]) { k = INTENS[tok]; return; }
    if (/^x?\d+$/.test(tok)) return;
    // modifiers
    let m = MODMAP[tok];
    if (!m) for (const sf of SUFFIX) { if (tok.endsWith(sf) && MODMAP[tok.slice(0, -sf.length)]) { m = MODMAP[tok.slice(0, -sf.length)]; break; } }
    if (m) { m.fn(P, k); if (!tags.includes(m.label)) tags.push(m.label); }
    // recipes: longest kw match per token
    for (const [kw, id, wt] of KWS) {
      const ok = kw.length <= 2 ? tok === kw : (tok === kw || (tok.startsWith(kw) && tok.length - kw.length <= 4));
      if (ok) { scores[id] = (scores[id] || 0) + wt; if (firstPos[id] == null) firstPos[id] = pos; break; }
    }
    k = 1;
  });
  let ranked = Object.keys(scores).sort((a, b) => scores[b] - scores[a] || firstPos[a] - firstPos[b]);
  let recipes = [], guess = false;
  if (ranked.length) {
    recipes.push({ id: ranked[0], w: 1 });
    const prim = RMAP[ranked[0]];
    for (let i = 1; i < ranked.length && recipes.length < 2; i++) {
      const sec = RMAP[ranked[i]];
      const pair = [prim.cat, sec.cat].sort().join('+');
      if ((sec.cat !== prim.cat && pair !== 'impact+motion') || sec.cat === 'fx' || prim.cat === 'fx') recipes.push({ id: sec.id, w: 0.6 });
    }
  } else if (raw.trim()) {
    // No keyword matched. Hashing straight into a UI pool is what produced results with
    // no relation to the words ("footstep on gravel" -> chime). Read the broad shape of
    // the request first, and only hash when there is genuinely nothing to go on.
    guess = true; const h = hashStr(raw);
    let pick = null;
    if (/wind|rain|weather|forest|room|outside|outdoor|night|cave|underwater|crowd|traffic|engine|hiss|air/.test(raw)) pick = 'ambience';
    else if (/scrap|slid|drag|metal|blade|chain|zip/.test(raw)) pick = 'scrape';
    else if (/paper|cloth|bag|wrap|leaf|leaves/.test(raw)) pick = 'rustle';
    else if (/foot|boot|walk|run|grit|grav|crunch/.test(raw)) pick = 'gravel';
    else if (/glass|bottle|cup|plate|ceramic|porcelain/.test(raw)) pick = 'clink';
    else if (/door|box|crate|lid|drawer|wood|plank|stone|rock|brick/.test(raw)) pick = 'thud';
    else if (/hit|strike|smack|bash|crash|break|smash|whack|bang/.test(raw)) pick = 'thud';
    const pool = ['blip', 'tap', 'click', 'chime', 'pop', 'whoosh'];
    recipes.push({ id: pick || pool[h % pool.length], w: 1 });
    P.pm *= 0.7 + ((h >>> 8) % 100) / 100 * 0.9;
  }
  return { text: String(text || ''), P, tags, recipes, guess, seed: hashStr(raw) };
}

function buildSpec(interp, ov, seedOff) {
  ov = ov || {};
  const P = Object.assign({}, interp.P);
  P.pm *= st(ov.pitch || 0); P.br *= ov.bright || 1; P.wet += (ov.reverb || 0) * 2; P.echo += ov.echo || 0; P.drive += ov.drive || 0; P.crush += ov.crush || 0;
  const seed = (interp.seed + (seedOff || 0) * 7919 + (ov.seed || 0) * 104729) >>> 0;
  let voices = [], fx = { reverb: { mix: 0, size: 0.3, damp: 0.4 }, delay: null, drive: 0, bits: 16, down: 1, lp: 20000, hp: 0 }, peak = 0.89;
  interp.recipes.forEach((rc, ri) => {
    const rec = RMAP[rc.id]; if (!rec) return;
    const Q = Object.assign({}, P);
    if (P.durTarget) Q.lm *= clamp(P.durTarget / rec.base, 0.25, 6);
    Q.lm *= ov.length || 1;
    Q.lm = clamp(Q.lm, 0.2, 6);
    const R = mulberry32(seed + ri * 977);
    const out = rec.build(Q, R);
    let vs = out.voices.map(v => Object.assign({}, v, { gain: (v.gain == null ? 0.5 : v.gain) * rc.w }));
    if (!rec.usesCount && P.count > 1) {
      const per = rec.base * Q.lm * 0.75, all = [];
      for (let c = 0; c < Math.min(P.count, 12); c++) vs.forEach(v => all.push(Object.assign({}, v, { t: v.t + c * per, f0: v.f0 ? v.f0 * jit(R, 0.02) : v.f0, f1: v.f1 ? v.f1 * jit(R, 0.02) : v.f1 })));
      vs = all;
    }
    voices = voices.concat(vs);
    const f = out.fx || {};
    if (f.reverb) { fx.reverb.mix = Math.max(fx.reverb.mix, f.reverb.mix || 0); fx.reverb.size = Math.max(fx.reverb.size, f.reverb.size || 0); if (f.reverb.damp != null) fx.reverb.damp = f.reverb.damp; }
    if (f.delay && (!fx.delay || f.delay.mix > fx.delay.mix)) fx.delay = Object.assign({}, f.delay);
    if (f.drive) fx.drive = Math.max(fx.drive, f.drive);
    if (f.bits) fx.bits = Math.min(fx.bits, f.bits);
    if (f.down) fx.down = Math.max(fx.down, f.down);
    if (f.lp) fx.lp = Math.min(fx.lp, f.lp);
    if (ri === 0 && out.peak) peak = out.peak;
  });
  // global modifiers
  voices.forEach(v => {
    if (v.filter) { v.filter = Object.assign({}, v.filter); v.filter.f0 *= P.br; if (v.filter.f1 != null) v.filter.f1 *= P.br; }
    if (P.retro && v.type === 'osc' && (v.wave === 'sine' || v.wave === 'tri' || v.wave === 'saw')) { v.wave = 'square'; v.pw = v.pw || 0.5; v.gain *= 0.7; }
    if (P.retro && v.type === 'fm') { v.type = 'osc'; v.wave = 'square'; v.pw = 0.25; v.gain *= 0.6; }
    if (P.soft > 0) { v.a = Math.max(v.a || 0, 0.002 + P.soft * 0.004); }
  });
  if (P.retro) { fx.bits = Math.min(fx.bits, 6); fx.down = Math.max(fx.down, 2); fx.reverb.mix *= 0.4; }
  if (P.soft > 0) fx.lp = Math.min(fx.lp, 7000 / (1 + P.soft * 0.7));
  if (P.hard > 0) fx.drive = Math.max(fx.drive, 0.2 * P.hard);
  if (P.br < 0.95) fx.lp = Math.min(fx.lp, 1200 + 15000 * P.br * P.br);
  if (P.br > 1.3) fx.hp = Math.max(fx.hp, 120 * (P.br - 1));
  if (P.wet > 0) { fx.reverb.mix = clamp(fx.reverb.mix + P.wet * 0.18, 0, 0.75); fx.reverb.size = clamp(fx.reverb.size + P.wet * 0.2, 0, 0.95); }
  if (P.wet < 0) fx.reverb.mix *= 0.15;
  const lmG = P.lm * (ov.length || 1); if (lmG < 1) fx.reverb.size *= clamp(lmG, 0.4, 1);
  if (fx.reverb.mix < 0.05 && P.wet <= 0) fx.reverb.mix = 0;
  if (P.echo > 0) { fx.delay = fx.delay || { time: 0.16, fb: 0.35, mix: 0, pp: true }; fx.delay.mix = clamp(fx.delay.mix + P.echo * 0.28, 0, 0.7); fx.delay.fb = clamp(fx.delay.fb + P.echo * 0.1, 0, 0.7); fx.delay.pp = true; }
  if (P.drive > 0) fx.drive = clamp(fx.drive + P.drive * 0.45, 0, 1);
  if (P.crush > 0) { fx.bits = Math.min(fx.bits, Math.round(9 - P.crush * 4)); fx.down = Math.max(fx.down, Math.round(1 + P.crush * 3)); }
  return { voices, fx, seed, peak };
}

