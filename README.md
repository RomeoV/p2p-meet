# Serverless P2P Meet (MWE)

Open the page → you are in a fresh meeting with a link to share. Anyone who opens the link joins.
Video, audio and chat for 2–6 people; no accounts, no install, no server we run.

- **Link** = page URL + `#roomId.key`. The fragment never reaches the host.
- **Signaling**: [Trystero](https://github.com/dmotz/trystero) 0.27.0 over public Nostr relays, encrypted with the room key.
  Vendored and pinned in `vendor/` (bundled with esbuild, MIT, see `vendor/trystero-LICENSE`) so no CDN is trusted.
- **Media/chat**: WebRTC mesh, DTLS-SRTP, directly between browsers. Public STUN only, no TURN.

Files: `index.html`, `style.css`, `app.js`, `mock.js`, `vendor/`. Vanilla ES modules and modern CSS, no build step.

## Run locally

    python3 -m http.server 8123   # then open http://localhost:8123/
    node test/e2e.cjs             # two fake-camera browsers, fake relay, checks video+chat+leave
    node test/shots.cjs           # screenshots (desktop/phone × light/dark × 1/2/5 peers) into shots/

**Mock mode** for UI work: open `http://localhost:8123/?mock` (or `?mock=5`). `mock.js` replaces
Trystero and the camera with fake peers in the page. Drive it from the devtools console:
`mock.join('Dana')`, `mock.say('hi')`, `mock.leave()`, `mock.fail('relay-failed')`.

To test by hand on one machine, use two separate browser windows (camera access needs `localhost` or HTTPS).

## Deploy

GitHub Pages, "Deploy from a branch": `main`, `/` (root). Every push to `main` is live within a minute.
`.nojekyll` makes Pages serve the files as-is.
