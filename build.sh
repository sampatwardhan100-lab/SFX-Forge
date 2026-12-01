#!/usr/bin/env bash
# Rebuild index.html from the pieces in src/.
# The app ships as ONE self-contained HTML file: no bundler, no dependencies.
set -euo pipefail
cd "$(dirname "$0")"

python3 - <<'PY'
PARTS = [
    'src/00-config.js',      # CONFIG: credits, pricing, dev access, Firebase keys
    # --- engine (pure DSP, no DOM) ---
    'src/part_core.js',      # sample rate, biquads, oscillators, RNG
    'src/part_voice.js',     # the voice renderer + material mode banks
    'src/part_recipes.js',   # offline "Instant" engine: word -> sound models
    'src/part_rack13.js',    # effects rack, loudness, limiter, seamless loops
    'src/part_analysis.js',  # FFT, envelope, pitch, phase/mono measurement
    'src/part_ai13.js',      # AI prompts, recipe sanitizer, sequence parsing
    # --- app ---
    'src/part_zip.js',       # zip writer
    'src/part_data.js',      # auth + store adapters, library, credits
    'src/part_fb.js',        # Firebase auth/firestore + deploy kit
    'src/part_ui13.js',      # wav encoder, settings, AI plumbing, effects UI
    'src/part_ui14.js',      # trim editor, spectrum, meters, A/B, presets
    'src/part_ui16.js',      # macros, loop playback, engine export packs
    'src/part_ui13b.js',     # result cards, library view, boot
]
js = ''
for i, p in enumerate(PARTS):
    body = open(p).read()
    if i == 1:
        js += '/*ENGINE_START*/\n'
    if p == 'src/part_zip.js':
        js += '\n/*ENGINE_END*/\n'
    js += body + '\n'
shell = open('src/shell.html').read()
out = shell.replace('/*JS*/', js)
open('index.html', 'w').write(out)
print('index.html  %d KB' % (len(out) // 1024))
PY

python3 -c "
s = open('index.html').read()
open('/tmp/sfx_check.js', 'w').write(s[s.index('<script>') + 8 : s.rindex('</script>')])"
node --check /tmp/sfx_check.js && echo "syntax OK"
