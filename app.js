// Serverless P2P Meet — MWE. Trystero finds peers over public Nostr relays
// (signaling encrypted with the room key); WebRTC carries media peer-to-peer.
const $ = id => document.getElementById(id)
$('name').value = localStorage.getItem('name') ?? '' // before any await, so typing isn't overwritten

// ?mock swaps the network for mock.js (fake peers and camera) for UI work and tests.
const mocked = new URLSearchParams(location.search).has('mock')
const {joinRoom, getMedia: mockMedia} = await import(mocked ? './mock.js' : './vendor/trystero-0.27.0.mjs')

const b64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const random = n => b64url(crypto.getRandomValues(new Uint8Array(n)))
const say = text => ($('status').textContent = text)

// R1: opening the bare URL creates a meeting. The fragment never reaches the server.
let [roomId, key] = location.hash.slice(1).split('.')
if (!roomId || !key) {
  ;[roomId, key] = [random(9), random(16)]
  history.replaceState(null, '', `#${roomId}.${key}`)
}
const link = location.href
addEventListener('hashchange', () => location.reload()) // pasted another meeting link
$('link').value = link
const copy = btn => navigator.clipboard.writeText(link).then(() => {
  const label = btn.textContent
  btn.textContent = 'Copied!'
  setTimeout(() => (btn.textContent = label), 1500)
})
$('copy').onclick = () => copy($('copy'))
$('copy2').onclick = () => copy($('copy2'))

// R2: camera/mic, degrading gracefully to audio only or listen-only.
const getMedia = async () => {
  for (const c of [{video: true, audio: true}, {audio: true}]) {
    try { return await navigator.mediaDevices.getUserMedia(c) } catch {}
  }
  $('preview-note').textContent = "We couldn't use your camera or microphone. You can still join, watch and chat."
  return new MediaStream()
}
const local = await (mockMedia ?? getMedia)()
$('preview').srcObject = local

// Layout changes animate via View Transitions where supported; otherwise they just happen.
// A transition interrupted by the next one still applies its change; only the animation is dropped.
const animate = change => document.startViewTransition ? document.startViewTransition(change).ready.catch(() => {}) : change()

// Tiles keyed by userId; 'me' is the local one. Click a tile to make it the main video.
const tiles = new Map()
let tileCount = 0
const tile = id => {
  if (!tiles.has(id)) {
    const el = document.createElement('div')
    el.className = 'tile' + (id === 'me' ? ' me' : '')
    el.innerHTML = '<video autoplay playsinline></video><span></span>'
    el.style.viewTransitionName = `tile-${tileCount++}`
    el.onclick = () => animate(() => {
      const wasMain = el.classList.contains('main')
      tiles.forEach(t => t.classList.remove('main'))
      el.classList.toggle('main', !wasMain)
    })
    tiles.set(id, el)
    $('grid').append(el) // synchronously (entry animates in CSS), so the video is in the page before it plays
  }
  return tiles.get(id)
}
const show = (id, stream) => (tile(id).querySelector('video').srcObject = stream)
const dropTile = id => { const el = tiles.get(id); tiles.delete(id); el && animate(() => el.remove()) }

const toggle = (btn, kind, on, off) => btn.onclick = () => {
  const tracks = local.getTracks().filter(t => t.kind === kind)
  const enabled = !tracks[0]?.enabled
  tracks.forEach(t => (t.enabled = enabled))
  btn.textContent = enabled ? on : off
  btn.setAttribute('aria-pressed', String(!enabled))
}
toggle($('mic'), 'audio', 'Mute', 'Unmute')
toggle($('cam'), 'video', 'Camera off', 'Camera on')
$('join').disabled = false // ready: network module and camera are loaded

$('join').onclick = () => {
  const myName = $('name').value.trim() || 'Guest'
  localStorage.setItem('name', myName)
  $('lobby').hidden = true
  $('call').hidden = false

  const me = tile('me')
  me.querySelector('video').muted = true
  show('me', local)
  me.querySelector('span').textContent = `${myName} (you)`

  const room = joinRoom({appId: 'serverless-p2p-meet/v1', password: key, identity: 'none', maxUsers: 6}, roomId)
  const names = room.makeUserState('name', '')
  names.set(myName)

  // More menu: change name, hide self view.
  $('rename').onclick = () => {
    $('menu').hidePopover()
    $('new-name').value = names.get() || myName
    $('rename-dialog').showModal()
  }
  $('rename-dialog').onclose = () => {
    const name = $('new-name').value.trim()
    if ($('rename-dialog').returnValue !== 'ok' || !name) return
    names.set(name)
    localStorage.setItem('name', name)
    me.querySelector('span').textContent = `${name} (you)`
  }
  $('hide-self').onclick = () => {
    $('menu').hidePopover()
    animate(() => (me.hidden = !me.hidden))
    $('hide-self').textContent = me.hidden ? 'Show self view' : 'Hide self view'
    $('hide-self').setAttribute('aria-pressed', String(me.hidden))
  }
  const nameOf = id => names.get(id) || 'Someone'
  const updateStatus = () => say(tiles.size > 1 ? '' : 'Waiting for others to join. Send them the link.')
  updateStatus()

  names.onChange((name, {userId, self}) => {
    if (!self && tiles.has(userId)) tile(userId).querySelector('span').textContent = name ?? ''
  }, {replay: true})

  room.onPeerJoin(({peerId, userId}) => {
    tile(userId).querySelector('span').textContent = nameOf(userId)
    if (local.getTracks().length) room.addStream(local, {target: peerId})
    updateStatus()
  }, {replay: true})
  room.onPeerLeave(({userId}) => { dropTile(userId); updateStatus() })
  room.onPeerStream((stream, {userId}) => show(userId, stream))

  // R7: every failure is one plain sentence and one action.
  room.onError(e => {
    const msg = {
      'peer-connect-failed': `Can't reach ${nameOf(e.peerId)} from this network. Try another Wi-Fi or a phone hotspot.`,
      'relay-failed': "Can't reach the meeting right now. Check your internet connection.",
      'room-full': 'This meeting is full.',
    }[e.code]
    if (msg) say(msg)
    console.warn(e)
  })

  // Chat over the encrypted data channel; nothing is stored.
  const chat = room.makeAction('chat')
  const post = (who, text) => {
    const li = document.createElement('li')
    li.append(Object.assign(document.createElement('b'), {textContent: who + ': '}), text)
    $('messages').append(li)
    li.scrollIntoView({block: 'nearest'})
  }
  chat.onMessage((text, {userId}) => typeof text === 'string' && post(nameOf(userId), text.slice(0, 2000)))
  $('chat-form').onsubmit = e => {
    e.preventDefault()
    const text = $('chat-input').value.trim()
    if (!text) return
    chat.send(text)
    post('You', text)
    $('chat-input').value = ''
  }

  const leave = () => room.leave()
  addEventListener('pagehide', leave)
  $('leave').onclick = () => {
    leave()
    local.getTracks().forEach(t => t.stop())
    document.body.innerHTML = '<section id="lobby"><h1>You left the meeting</h1><p><a href="javascript:location.reload()">Rejoin</a> · <a href="./">Start a new meeting</a></p></section>'
  }
}
