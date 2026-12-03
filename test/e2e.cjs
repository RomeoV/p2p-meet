// End-to-end: two headless browsers with fake cameras join one meeting.
// Public relays are replaced by an in-process fake Nostr relay.
// Run: python3 -m http.server 8123 & node test/e2e.cjs
const {chromium} = require('playwright')
;(async () => {
  const b = await chromium.launch({args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream']})
  // In-process fake Nostr relays (the sandbox blocks the public ones).
  const relays = new Map()
  const relay = url => relays.get(url) ?? relays.set(url, {subs: new Set(), events: []}).get(url)
  const match = (f, ev) => (!f.kinds || f.kinds.includes(ev.kind)) && (!f['#x'] || ev.tags.some(t => t[0]==='x' && f['#x'].includes(t[1])))
  const ctx = async () => { const c = await b.newContext({permissions: ['camera','microphone','clipboard-read','clipboard-write']}); const p = await c.newPage();
    await p.route(/metered\.live/, r => r.fulfill({json: []})) // TURN credentials: none, direct only
    await p.routeWebSocket(/^wss:/, ws => {
      const r = relay(ws.url()), mine = new Map()
      ws.onMessage(raw => {
        const [type, a, ...rest] = JSON.parse(raw)
        if (type === 'REQ') { const sub = {id: a, filters: rest, ws}; mine.set(a, sub); r.subs.add(sub)
          r.events.filter(ev => rest.some(f => match(f, ev))).forEach(ev => ws.send(JSON.stringify(['EVENT', a, ev]))); ws.send(JSON.stringify(['EOSE', a])) }
        if (type === 'CLOSE') { r.subs.delete(mine.get(a)); mine.delete(a) }
        if (type === 'EVENT') { ws.send(JSON.stringify(['OK', a.id, true, ''])); r.events.push(a)
          for (const s of r.subs) if (s.filters.some(f => match(f, a))) try { s.ws.send(JSON.stringify(['EVENT', s.id, a])) } catch {} }
      })
      ws.onClose(() => mine.forEach(s => r.subs.delete(s)))
    }); p.on('console', m => m.type()!=='log' && console.log('[page]', m.type(), m.text().slice(0,200))); p.on('pageerror', e => console.log('[err]', e.message)); return p }
  const a = await ctx(), z = await ctx()
  await a.goto((process.env.URL ?? 'http://localhost:8123/'))
  await a.waitForFunction(() => location.hash.length > 10)
  const link = await a.inputValue('#link'); console.log('link', link)
  await a.fill('#name', 'Alice'); await a.click('#join')
  await z.goto(link); await z.fill('#name', 'Bob'); await z.click('#join')
  const t0 = Date.now()
  await a.waitForFunction(() => [...document.querySelectorAll('.tile video')].filter(v => v.videoWidth > 0).length >= 2, null, {timeout: 60000})
  await z.waitForFunction(() => [...document.querySelectorAll('.tile video')].filter(v => v.videoWidth > 0).length >= 2, null, {timeout: 60000})
  console.log('both see 2 playing videos after', Date.now() - t0, 'ms')
  await z.fill('#chat-input', 'hello from Bob'); await z.press('#chat-input', 'Enter')
  await a.waitForFunction(() => document.getElementById('messages').textContent.includes('Bob: hello from Bob'), null, {timeout: 15000})
  console.log('labels A:', await a.$$eval('.tile span', s => s.map(x => x.textContent)))
  console.log('chat A:', await a.textContent('#messages'))
  await z.click('#leave')
  await a.waitForFunction(() => document.querySelectorAll('.tile').length === 1, null, {timeout: 20000})
  console.log('status after Bob left:', await a.textContent('#status'))
  await b.close()
})().catch(e => { console.error('FAIL', e.message); process.exit(1) })
