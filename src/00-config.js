/* ===================== CONFIG ===================== */
const CONFIG = {
  appName: 'SFX Forge', version: '1.10',
  signupCredits: 50,        // free credits on first login
  costPerGeneration: 1,     // 1 generated file / take / refinement = 1 credit
  devUnlimited: true,       // owner/developer gets unlimited credits for now
  paymentsEnabled: false,   // flip on once a payment provider is wired in
  packs: [ { credits: 100, price: 10 }, { credits: 300, price: 20, badge: 'Popular' }, { credits: 700, price: 40, badge: 'Best value' } ],
  // Sign-in. 'auto' uses the viewer's Claude account when available, else this device.
  // To use Firebase later: set provider:'firebase', fill firebase{}, implement the FirebaseAuth stub.
  // Developer access. Any one of these turns on unlimited credits:
  //   - you own this artifact (the Claude viewer tells us)
  //   - your signed-in email is in dev.emails, or your uid is in dev.uids
  //   - your Firestore account doc has  dev: true
  //   - you enter the passphrase below in Profile > Developer access
  // This is a convenience, not a security boundary: anyone can flip a flag in
  // the browser console. Real enforcement comes from the spendCredit Cloud
  // Function in the Firebase deploy kit.
  dev: {
    emails: [],                 // e.g. ['you@example.com']
    uids: [],                   // e.g. ['abc123...'] from the Firebase console
    // sha256 of a passphrase kept out of this repo. Never commit a guessable
    // one: this file is public, and an unsalted hash of a short phrase is
    // reversible in minutes. To set your own, in the browser console run
    //   crypto.subtle.digest('SHA-256', new TextEncoder().encode('YOUR PHRASE'))
    //     .then(b => console.log([...new Uint8Array(b)].map(x => x.toString(16).padStart(2,'0')).join('')))
    passHash: 'ae998662f756b048c9847af8bc305feae2b64f4f6965e83e40d47d124e9242d1'
  },

  // Sign-in. 'auto' = Firebase when this page is self-hosted, otherwise the
  // viewer's Claude account, otherwise this browser.
  // A Firebase web apiKey is not a secret: it identifies the project. Access is
  // controlled by the Firestore rules and the authorized-domains list.
  auth: {
    provider: 'auto',
    firebaseVersion: '10.14.1',
    firebase: {
      apiKey: 'AIzaSyDQ7svjJn1Ow2zAzsYFOWKcdMWzr96Z2_k',
      authDomain: 'sfx-forge-73078.firebaseapp.com',
      projectId: 'sfx-forge-73078',
      storageBucket: 'sfx-forge-73078.firebasestorage.app',
      messagingSenderId: '546208600839',
      appId: '1:546208600839:web:0a7573ba6cd0c85db22ba2'
    }
  }
};
