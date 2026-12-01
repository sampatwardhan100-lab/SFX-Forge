/* ===================== MACRO KNOBS ===================== */
const MACROS = [
  {
    k: 'size', n: 'Size', lo: 'small', hi: 'huge', apply: (r, v) => {
      r.pitch.on = true; r.pitch.semis = clamp(r.pitch.semis - v * 7, -24, 24);
      r.reverb.on = true; r.reverb.size = clamp(r.reverb.size + v * 0.3, 0, 1);
      if (v > 0) { r.reverb.mix = clamp(r.reverb.mix + v * 0.2, 0, 1); r.sub.on = true; r.sub.amount = clamp(r.sub.amount + v * 0.5, 0, 1); }
      else r.reverb.mix = clamp(r.reverb.mix * (1 + v * 0.6), 0, 1);
      r.speed.on = true; r.speed.rate = clamp(r.speed.rate * (1 - v * 0.16), 0.25, 4);
    }
  },
  {
    k: 'bright', n: 'Brightness', lo: 'dark', hi: 'bright', apply: (r, v) => {
      r.eq.on = true;
      r.eq.high = clamp(r.eq.high + v * 9, -18, 18);
      r.eq.low = clamp(r.eq.low - v * 3, -18, 18);
      r.eq.highCut = clamp(r.eq.highCut * Math.pow(3.2, v), 200, 20000);
    }
  },
  {
    k: 'aggr', n: 'Aggression', lo: 'gentle', hi: 'brutal', apply: (r, v) => {
      r.trans.on = true;
      r.trans.attack = clamp(r.trans.attack + v * 0.6, -1, 1);
      if (v > 0) {
        r.trans.punch = clamp(r.trans.punch + v * 0.4, -1, 1);
        r.drive.on = true; r.drive.amount = clamp(r.drive.amount + v * 0.55, 0, 1);
        r.comp.on = true; r.comp.thresh = clamp(r.comp.thresh - v * 12, -50, 0); r.comp.ratio = clamp(r.comp.ratio + v * 4, 1, 20);
      } else {
        r.trans.sustain = clamp(r.trans.sustain - v * 0.3, -1, 1);
        r.eq.on = true; r.eq.high = clamp(r.eq.high + v * 4, -18, 18);
      }
    }
  },
  {
    k: 'dist', n: 'Distance', lo: 'close', hi: 'far', apply: (r, v) => {
      r.eq.on = true;
      if (v > 0) {
        r.reverb.on = true; r.reverb.mix = clamp(r.reverb.mix + v * 0.4, 0, 1); r.reverb.size = clamp(r.reverb.size + v * 0.2, 0, 1); r.reverb.pre = clamp(r.reverb.pre + v * 0.02, 0, 0.2);
        r.eq.highCut = clamp(r.eq.highCut * Math.pow(0.25, v), 200, 20000); r.eq.low = clamp(r.eq.low - v * 2, -18, 18);
        r.width.on = true; r.width.amount = clamp(1 - v * 0.45, 0, 2);
        if (r.out.mode === 'lufs') r.out.lufs = clamp(r.out.lufs - v * 10, -30, -6); else r.out.level = clamp(r.out.level - v * 12, -24, 0);
      } else {
        r.reverb.mix = clamp(r.reverb.mix * (1 + v), 0, 1);
        r.eq.high = clamp(r.eq.high - v * 3, -18, 18);
        r.trans.on = true; r.trans.attack = clamp(r.trans.attack - v * 0.3, -1, 1);
      }
    }
  },
  {
    k: 'age', n: 'Vintage', lo: 'modern', hi: 'old', apply: (r, v) => {
      r.eq.on = true;
      if (v > 0) {
        r.crush.on = true; r.crush.bits = Math.round(clamp(16 - v * 10, 2, 16)); r.crush.down = Math.round(clamp(1 + v * 3, 1, 32));
        r.eq.lowCut = clamp(Math.max(r.eq.lowCut, 20 + v * 360), 20, 5000);
        r.eq.highCut = clamp(Math.min(r.eq.highCut, 20000 - v * 14500), 200, 20000);
        r.drive.on = true; r.drive.amount = clamp(r.drive.amount + v * 0.25, 0, 1);
      } else {
        r.eq.high = clamp(r.eq.high - v * 3, -18, 18);
        r.width.on = true; r.width.amount = clamp(1 - v * 0.3, 0, 2);
      }
    }
  }
];
const emptyMacros = () => ({ size: 0, bright: 0, aggr: 0, dist: 0, age: 0 });
function macrosActive(m) { if (!m) return false; for (const k in m) if (m[k]) return true; return false; }
function effRack(v) {
  if (!macrosActive(v.macros)) return v.rack;
  const r = cloneRack(v.rack);
  MACROS.forEach(M => { const val = v.macros[M.k] || 0; if (val) M.apply(r, val); });
  return r;
}
function buildMacroUI(host, getV, onChange, onCommit) {
  host.innerHTML = '<p class="note">One slider moves several effects at once, on top of whatever the Effects rack is set to. Centre is off.</p>';
  const grid = document.createElement('div'); grid.className = 'modgrid'; host.appendChild(grid);
  const syncers = [];
  MACROS.forEach(M => {
    const card = document.createElement('div'); card.className = 'mod on';
    card.innerHTML = `<div class="modhd"><span>${M.n}</span><b class="mval"></b></div>
      <div class="modbd"><div class="sl"><label><span class="dimtxt">${M.lo}</span><span class="dimtxt">${M.hi}</span></label><input type="range" min="-100" max="100" step="2" value="0"></div></div>`;
    const inp = card.querySelector('input'), out = card.querySelector('.mval');
    inp.oninput = () => { const v = getV(); v.macros = v.macros || emptyMacros(); v.macros[M.k] = parseInt(inp.value) / 100; out.textContent = inp.value === '0' ? 'off' : (inp.value > 0 ? '+' : '') + inp.value + '%'; onChange(); };
    inp.onchange = () => onCommit();
    syncers.push(() => { const m = (getV().macros || emptyMacros())[M.k] || 0; inp.value = Math.round(m * 100); out.textContent = m ? (m > 0 ? '+' : '') + Math.round(m * 100) + '%' : 'off'; card.classList.toggle('hot', !!m); });
    grid.appendChild(card);
  });
  const rs = document.createElement('button'); rs.className = 'btn sm ghost'; rs.style.marginTop = '8px'; rs.textContent = '↺ All to centre';
  rs.onclick = () => { getV().macros = emptyMacros(); sync(); onCommit(); };
  host.appendChild(rs);
  const sync = () => syncers.forEach(f => f());
  sync(); return sync;
}

/* ===================== LOOP PLAYBACK ===================== */
let loopSrc = null;
function playLoop(snd, cycles, onEnd) {
  try {
    const c = getCtx(); stopAll(); stopLoop();
    const b = c.createBuffer(2, snd.L.length, SR); b.getChannelData(0).set(snd.L); b.getChannelData(1).set(snd.R);
    const src = c.createBufferSource(); src.buffer = b; src.loop = true; src.connect(c.destination);
    src.start(); src.stop(c.currentTime + snd.dur * (cycles || 3));
    loopSrc = src; src.onended = () => { if (loopSrc === src) loopSrc = null; onEnd && onEnd(); };
  } catch (e) { toast('Playback was blocked — tap again.'); }
}
function stopLoop() { if (loopSrc) { try { loopSrc.stop(); } catch (e) { } loopSrc = null; } }

/* ===================== ENGINE EXPORT PACKS ===================== */
const ENGINE_TARGETS = [
  { k: 'generic', n: 'Generic', sr: null, bits: null },
  { k: 'unity', n: 'Unity', sr: 48000, bits: 16 },
  { k: 'unreal', n: 'Unreal', sr: 48000, bits: 16 },
  { k: 'fmod', n: 'FMOD', sr: 48000, bits: 24 },
  { k: 'wwise', n: 'Wwise', sr: 48000, bits: 24 }
];
const UNITY_CS = `// SFXForgeImporter.cs
// Put this file in any folder called "Editor".
// It applies sensible import settings to every clip under a folder named SFXForge.
using UnityEditor;

public class SFXForgeImporter : AssetPostprocessor
{
    void OnPreprocessAudio()
    {
        if (!assetPath.Contains("SFXForge")) return;
        AudioImporter importer = (AudioImporter)assetImporter;
        AudioImporterSampleSettings s = importer.defaultSampleSettings;
        s.loadType = AudioClipLoadType.DecompressOnLoad;   // short UI sounds: no decode cost at play time
        s.compressionFormat = AudioCompressionFormat.PCM;
        importer.defaultSampleSettings = s;
        importer.forceToMono = false;
        importer.loadInBackground = false;
    }
}
`;
function readmeFor(target, files, loops) {
  const list = files.map(f => '  ' + f).join('\n');
  const loopNote = loops.length ? 'Looping files (loop points are written into each WAV as a smpl chunk):\n' + loops.map(f => '  ' + f).join('\n') : 'No looping files in this pack.';
  const head = `SFX Forge export — ${target.n}\nFormat: ${fmtLabel()}\n\nFiles:\n${list}\n\n${loopNote}\n\n`;
  if (target.k === 'unity') return head + `Unity\n-----\n1. Drop the Audio folder into Assets/SFXForge/.\n2. Copy Editor/SFXForgeImporter.cs into any folder named Editor. It sets\n   Decompress On Load + PCM for these clips on import.\n3. For looping clips, tick Loop on the AudioSource, not on the clip —\n   Unity does not read the WAV smpl chunk.\n`;
  if (target.k === 'unreal') return head + `Unreal Engine\n-------------\n1. Drag the Audio folder into the Content Browser.\n2. Unreal imports WAV at its own sample rate; check Compression Quality\n   per asset if size matters.\n3. For looping assets, set Looping on the Sound Wave or use a Sound Cue\n   with a Looping node — Unreal does not read the smpl chunk.\n4. SFXForge_SoundWaves.csv lists every file with its loop flag and length,\n   for use as a DataTable (make a matching struct) or just as a reference.\n`;
  if (target.k === 'fmod') return head + `FMOD Studio\n-----------\n1. Copy the Audio folder into your project's Assets folder.\n2. FMOD picks it up in the Assets browser; drag files onto events.\n3. For loops, set the loop region on the instrument. sfxforge_assets.tsv\n   marks which files are loops and gives their exact length.\n`;
  if (target.k === 'wwise') return head + `Wwise\n-----\n1. Project > Import Audio Files > Tab Delimited, and pick wwise_import.txt.\n2. Adjust the Object Path column first if your hierarchy differs.\n3. For loops, set Loop on the Sound SFX object. Wwise does not read the\n   smpl chunk on import.\n`;
  return head + `manifest.json lists every file with its length, loop flag and the prompt\nit came from.\n`;
}
function enginePack(targetKey, items) {
  const target = ENGINE_TARGETS.find(t => t.k === targetKey) || ENGINE_TARGETS[0];
  const enc = new TextEncoder(), out = [];
  const dir = target.k === 'generic' ? '' : 'Audio/';
  const names = items.map(x => dir + x.name + '.wav');
  const loops = items.filter(x => x.snd.loop).map(x => dir + x.name + '.wav');
  items.forEach(x => out.push({ name: dir + x.name + '.wav', data: wavOf(x.snd) }));
  out.push({ name: 'README.txt', data: enc.encode(readmeFor(target, names, loops)) });
  if (target.k === 'unity') out.push({ name: 'Editor/SFXForgeImporter.cs', data: enc.encode(UNITY_CS) });
  if (target.k === 'unreal') {
    const rows = ['Name,File,Looping,DurationMs,Prompt'].concat(items.map(x => `${x.name},${dir}${x.name}.wav,${x.snd.loop ? 'true' : 'false'},${Math.round(x.snd.dur * 1000)},"${(x.prompt || '').replace(/"/g, "'")}"`));
    out.push({ name: 'SFXForge_SoundWaves.csv', data: enc.encode(rows.join('\n') + '\n') });
  }
  if (target.k === 'fmod') {
    const rows = ['Name\tFile\tLoop\tDuration (ms)'].concat(items.map(x => `${x.name}\t${dir}${x.name}.wav\t${x.snd.loop ? 'yes' : 'no'}\t${Math.round(x.snd.dur * 1000)}`));
    out.push({ name: 'sfxforge_assets.tsv', data: enc.encode(rows.join('\n') + '\n') });
  }
  if (target.k === 'wwise') {
    const rows = ['Audio File\tObject Path'].concat(items.map(x => `${dir}${x.name}.wav\t\\Actor-Mixer Hierarchy\\Default Work Unit\\<Sound SFX>${x.name}`));
    out.push({ name: 'wwise_import.txt', data: enc.encode(rows.join('\n') + '\n') });
  }
  if (target.k === 'generic') {
    out.push({
      name: 'manifest.json', data: enc.encode(JSON.stringify({
        app: 'SFX Forge ' + CONFIG.version, exported: new Date().toISOString(), format: fmtLabel(),
        files: items.map(x => ({ file: x.name + '.wav', ms: Math.round(x.snd.dur * 1000), loop: !!x.snd.loop, prompt: x.prompt || '', notes: x.notes || '' }))
      }, null, 2))
    });
  }
  return { files: out, target };
}
