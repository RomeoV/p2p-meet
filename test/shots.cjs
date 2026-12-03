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
        await c.close()
      }
  await b.close()
  console.log('wrote', out)
})()
