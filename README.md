# SFX Forge

Text-to-sound-effect generator for game audio. Describe a sound in words and it
is **synthesised from scratch** — no sample library, no audio model, no
recordings of anyone's work anywhere in the pipeline.

Ships as one self-contained `index.html`. No build step needed to run it, no
dependencies, no bundler.

---

## Two engines

| | What it is | Where it works |
|---|---|---|
| **AI Designer** | Claude writes a synthesis recipe (JSON parameters) for exactly what you typed; the engine renders it | Only inside the Claude artifact viewer, which is what provides the Claude call |
| **Instant** | Offline keyword engine with ~30 built-in sound models | Everywhere, including this repo's hosted copy |

On a self-hosted copy there is no Claude connection, so the Instant engine is
used. Wiring the AI Designer into the hosted version needs a small backend of
your own holding an Anthropic API key.

## The synthesis engine

- **modal** — an excitation burst driven through a bank of resonators, which is
  how a struck object actually sounds. Eleven material presets with measured
  decay times: cardboard 20 ms, plastic 20 ms, stone 25 ms, wood 50 ms,
  hardwood 80 ms, membrane 85 ms, ceramic 200 ms, glass 300 ms, metal 705 ms.
- **bands** — noise through parallel band-passes: wind, rain, fire, cloth.
- **grains** — hundreds of scattered micro-bursts: gravel, rustle, coins.
- **osc / fm / partials / pluck** — tones, bells, strings, retro waveforms.
- **drift** — slow random pitch and level movement so nothing sits still.

Plus an effects rack (EQ, sub bass, transient shaper, compressor, distortion,
bitcrusher, chorus, flanger, phaser, tremolo, doppler, delay, reverb, width,
pitch shifter, harmonizer, doubler), drawable automation curves, a layer mixer,
seamless looping with loop points written into the WAV, LUFS loudness with a
true limiter, and a phase/mono-compatibility meter.

Sequences work too: `starts with a swoosh, then a gap of 500ms, then a low
impact hit with reverb` places each event at the right time.

Export: WAV at 44.1 / 48 / 96 kHz, 16 / 24 / 32-bit float, mono or stereo, with
ready-made packs for Unity, Unreal, FMOD and Wwise.

## Layout

```
index.html                 the whole app, built
build.sh                   rebuilds index.html from src/
src/                       the pieces, in load order (see build.sh)
firebase.json              hosting + rules config
firestore.rules            per-user access
firestore.rules.strict     same, but credits are server-only
functions/index.js         starting credits + spendCredit callable
```

Edit the files in `src/`, then:

```bash
./build.sh        # concatenates src/ into index.html and syntax-checks it
```

## Hosting

```bash
npm install -g firebase-tools
firebase login
firebase use sfx-forge-73078
firebase deploy --only hosting,firestore:rules
```

Before the first deploy, in the Firebase console:

1. **Authentication → Sign-in method**: enable Email/Password (and Google).
2. **Authentication → Settings → Authorized domains**: add the domain you serve from.
3. **Firestore Database**: create it, then publish `firestore.rules`.

GitHub Pages also works — the app is a single file at the repo root.

## Credits are not secure yet

`firestore.rules` lets a signed-in user write their own documents, which
includes their credit balance. Anyone who opens the browser console can give
themselves more credits.

To fix that: deploy `functions/index.js`, switch the app to call `spendCredit()`
instead of writing credits locally, and publish `firestore.rules.strict`.
Until then, treat credits as a UI demo, not a paywall.

## About the API key in this file

The `apiKey` in a Firebase web config is **not a secret** — it identifies the
project, and it is meant to ship in client code. Security comes from the
Firestore rules above plus the authorized-domains list, both of which must be
set before this is public-facing. You can additionally restrict the key by HTTP
referrer under Google Cloud console → APIs & Services → Credentials.

GitHub's secret scanner flags it as a "Google API Key" because it cannot tell a
Firebase web config from a billable Cloud key. That alert is expected here and
is closed as *Won't fix*. Removing the key from this repo would gain nothing:
it is served to every browser that opens the app. What matters instead is that
the key's **API restrictions** list only the Firebase APIs this app uses —
Identity Toolkit, Token Service, Cloud Firestore, Firebase Installations — so
that it cannot reach any other billable API enabled on the project.

Do not add a Gemini, Maps or Translate API to this key's allowlist. Use a
separate key, ideally in a separate project.

## Developer mode

Unlimited credits for testing, via any one of:

- owning the Claude artifact,
- the passphrase in Profile → Developer access,
- your email or uid in `CONFIG.dev` in `src/00-config.js`,
- `dev: true` on `users/<your-uid>/meta/account` in Firestore.

Your uid is shown in the Profile panel with a Copy button. This is convenience,
not a security boundary — the Cloud Function is what makes credits real.

Because this repo is public, the passphrase hash in `src/00-config.js` is
visible. An unsalted SHA-256 of a short or guessable phrase is reversible in
minutes, so the committed hash is of a long random string. Once you have signed
in once, prefer putting your uid in `CONFIG.dev.uids` and clearing `passHash`
altogether — then there is nothing in the repo to crack.

## Licence

No licence chosen yet. Sounds you generate are yours; add a licence file here
before anyone else uses the code.
