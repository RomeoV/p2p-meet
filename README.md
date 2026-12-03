# Serverless P2P Meet (MWE)

Open the page → you are in a fresh meeting with a link to share. Anyone who opens the link joins.
Video, audio and chat for 2–6 people; no accounts, no install, no server we run.

- **Link** = page URL + `#roomId.key`. The fragment never reaches the host.
- **Signaling**: [Trystero](https://github.com/dmotz/trystero) 0.27.0 over public Nostr relays, encrypted with the room key.
  Vendored and pinned in `vendor/` (bundled with esbuild, MIT, see `vendor/trystero-LICENSE`) so no CDN is trusted.
- **Media/chat**: WebRTC mesh, DTLS-SRTP, directly between browsers. Public STUN, plus a [Metered](https://www.metered.ca) TURN relay (free plan) for networks that block direct connections, such as hotel Wi-Fi. The relay only forwards encrypted media.

Files: `index.html`, `style.css`, `app.js`, `mock.js`, `icons.svg`, `vendor/`. Served as-is: no build step.

- **Types**: plain JS with JSDoc, checked by TypeScript in strict mode (`npm run check`). The interface between the
  app and the network (`MeetRoom` in `app.js`) is a slice of Trystero's own types, and `mock.js` is checked against it.
- **Standards over libraries**: `popover`, `<dialog>` with `commandfor`, View Transitions, `@starting-style`,
  CSS nesting, `light-dark()`, `:has()`, container queries, anchor positioning.
- **Icons**: [Lucide](https://lucide.dev) (ISC) in one SVG sprite, `npm run icons` to regenerate. Icon-only
  buttons put their text in `aria-label`, which is also the tooltip.
- **Vendored Trystero**: `npm run vendor` rebuilds `vendor/trystero.mjs` from the version pinned in `package.json`.

## Run locally

    npm install                   # dev tools only: typescript, playwright, esbuild, icon and type sources
    npm run serve                 # then open http://localhost:8123/
    npm run check                 # type check
    npm test                      # two fake-camera browsers, fake relay, checks video+chat+leave
    npm run shots                 # screenshots (desktop/phone × light/dark × 1/2/5 peers) into shots/

**Mock mode** for UI work: open `http://localhost:8123/?mock` (or `?mock=5`). `mock.js` replaces
Trystero and the camera with fake peers in the page. Drive it from the devtools console:
`mock.join('Dana')`, `mock.say('hi')`, `mock.leave()`, `mock.fail('relay-failed')`.

To test by hand on one machine, use two separate browser windows (camera access needs `localhost` or HTTPS).

## Deploy

GitHub Pages, "Deploy from a branch": `main`, `/` (root). Every push to `main` is live within a minute.
`.nojekyll` makes Pages serve the files as-is.
