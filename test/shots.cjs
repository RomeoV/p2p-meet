// Screenshots of the UI in mock mode (fake peers and camera) for quick visual review.
// Run: python3 -m http.server 8123 & node test/shots.cjs [outdir]
const {chromium, devices} = require('playwright')
const URL = process.env.URL ?? 'http://localhost:8123/'
const out = process.argv[2] ?? 'shots'

;(async () => {
  const b = await chromium.launch()
  const layouts = {desktop: {viewport: {width: 1280, height: 720}}, phone: devices['iPhone 13']}
  for (const [layout, device] of Object.entries(layouts))
    for (const scheme of ['light', 'dark'])
      for (const peers of [1, 2, 5]) {
        const c = await b.newContext({...device, colorScheme: scheme, deviceScaleFactor: 1})
        const p = await c.newPage()
        p.on('pageerror', e => console.log('[err]', e.message))
        await p.goto(`${URL}?mock=${peers}`)
        const name = `${out}/${layout}-${scheme}-${peers}`
        if (peers === 1) await p.screenshot({path: `${name}-lobby.png`})
        await p.fill('#name', 'Me'); await p.click('#join')
        await p.waitForFunction(n => [...document.querySelectorAll('.tile video')].filter(v => v.videoWidth).length > n, peers)
        await p.evaluate(() => { mock.say('Hi! Can you hear me?'); mock.fail() })
        await p.screenshot({path: `${name}-call.png`})
        if (peers === 2) { // interactions: more menu, rename dialog, main video, hidden self view
          const settle = () => p.waitForTimeout(400)
          await p.click('#more'); await settle(); await p.screenshot({path: `${name}-menu.png`})
          await p.click('#rename'); await settle(); await p.screenshot({path: `${name}-rename.png`})
          await p.fill('#new-name', 'Romeo'); await p.click('#rename-dialog .primary')
          await p.click('.tile:nth-child(2)'); await settle(); await p.screenshot({path: `${name}-main.png`})
          await p.click('#more'); await p.click('#hide-self'); await settle(); await p.screenshot({path: `${name}-hidden-self.png`})
          console.log(layout, scheme, 'menu label after hiding:', await p.textContent('#hide-self'))
          await p.click('#mic'); await p.hover('#mic'); await settle(); await p.screenshot({path: `${name}-muted-tooltip.png`})
          await p.click('#chat-toggle'); await p.evaluate(() => { mock.say('Are you there?'); mock.say('Hello?') })
          await p.hover('#chat-toggle'); await settle(); await p.screenshot({path: `${name}-chat-hidden.png`})
          console.log(layout, scheme, 'chat button:', await p.getAttribute('#chat-toggle', 'aria-label'))
          await p.click('#chat-toggle')
          await p.evaluate(() => mock.relay()); await p.waitForTimeout(3500); await p.screenshot({path: `${name}-relayed.png`})
          await p.click('#more'); await p.click('#menu [command=show-modal]'); await settle(); await p.screenshot({path: `${name}-about.png`})
        }
        await c.close()
      }
  await b.close()
  console.log('wrote', out)
})()
