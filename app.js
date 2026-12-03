// Serverless P2P Meet. Trystero finds peers over public Nostr relays (signaling encrypted
// with the room key); WebRTC carries media and chat peer-to-peer. Plain JS, typed with JSDoc, checked by tsc.

/**
 * The slice of Trystero that this app uses. mock.js implements the same, and tsc checks both.
 * @typedef {import('./vendor/trystero.mjs').Room} Room
 * @typedef {Pick<Room, 'makeUserState' | 'makeAction' | 'addStream' | 'leave' | 'getPeers'
 *   | 'onPeerJoin' | 'onPeerLeave' | 'onPeerStream' | 'onError'>} MeetRoom
 * @typedef {{
 *   joinRoom: (config: import('./vendor/trystero.mjs').NostrRoomConfig, roomId: string) => MeetRoom,
 *   getMedia?: () => Promise<MediaStream>,
 * }} Network
 */

/**
 * Element lookup, typed by and checked against its class: $('name', HTMLInputElement).
 * @template {Element} T
 * @param {string} id
 * @param {{new (): T}} type
 * @returns {T}
 */
const $ = (id, type) => {
  const el = document.getElementById(id)
  if (el instanceof type) return el
  throw new Error(`#${id} is not a ${type.name}`)
}
const ui = {
  lobby: $('lobby', HTMLElement), call: $('call', HTMLElement),
  link: $('link', HTMLInputElement), copy: $('copy', HTMLButtonElement),
  preview: $('preview', HTMLVideoElement), previewNote: $('preview-note', HTMLElement),
  name: $('name', HTMLInputElement), join: $('join', HTMLButtonElement),
  status: $('status', HTMLElement), grid: $('grid', HTMLElement), messages: $('messages', HTMLElement),
  chat: $('chat', HTMLElement), chatToggle: $('chat-toggle', HTMLButtonElement),
  chatForm: $('chat-form', HTMLFormElement), chatInput: $('chat-input', HTMLInputElement),
  mic: $('mic', HTMLButtonElement), cam: $('cam', HTMLButtonElement), copy2: $('copy2', HTMLButtonElement),
  leave: $('leave', HTMLButtonElement), menu: $('menu', HTMLElement),
  rename: $('rename', HTMLButtonElement), hideSelf: $('hide-self', HTMLButtonElement),
  renameDialog: $('rename-dialog', HTMLDialogElement), newName: $('new-name', HTMLInputElement),
}
ui.name.value = localStorage.getItem('name') ?? '' // before any await, so typing isn't overwritten

// ?mock swaps the network for mock.js (fake peers and camera) for UI work and tests.
/** @type {Network} */
const net = new URLSearchParams(location.search).has('mock') ? await import('./mock.js') : await import('./vendor/trystero.mjs')

/** @param {Uint8Array} bytes */
const b64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
/** @param {number} n */
const random = n => b64url(crypto.getRandomValues(new Uint8Array(n)))
/** @param {string} text */
const say = text => (ui.status.textContent = text)

// R1: opening the bare URL creates a meeting. The fragment never reaches the server.
let [roomId, key] = location.hash.slice(1).split('.')
if (!roomId || !key) {
  ;[roomId, key] = [random(9), random(16)]
  history.replaceState(null, '', `#${roomId}.${key}`)
}
const link = location.href
addEventListener('hashchange', () => location.reload()) // pasted another meeting link
ui.link.value = link
/** @param {HTMLButtonElement} btn */
const copy = btn => navigator.clipboard.writeText(link).then(() => {
  btn.classList.add('copied') // shows a "Copied!" tooltip
  setTimeout(() => btn.classList.remove('copied'), 1500)
})
ui.copy.onclick = () => copy(ui.copy)
ui.copy2.onclick = () => copy(ui.copy2)

/** Swap a button's icon and, for icon-only buttons, its label (which is also its tooltip).
 * @param {HTMLButtonElement} btn @param {string} icon @param {string} [label] */
const setIcon = (btn, icon, label) => {
  btn.querySelector('use')?.setAttribute('href', `icons.svg#${icon}`)
  if (label) btn.setAttribute('aria-label', label)
}

// R2: camera/mic, degrading gracefully to audio only or listen-only.
const getMedia = async () => {
  for (const c of [{video: true, audio: true}, {audio: true}]) {
    try { return await navigator.mediaDevices.getUserMedia(c) } catch {}
  }
  ui.previewNote.textContent = "We couldn't use your camera or microphone. You can still join, watch and chat."
  return new MediaStream()
}
// Relay for networks that block direct calls (hotel and office Wi-Fi). Metered's free plan: the key is
// public by design and can only use up its quota, never cost money. Unreachable relay → direct only.
const relay = 'https://romeov.metered.live/api/v1/turn/credentials?apiKey=bff460fbcb6198a0f24b0f788d09203fb436'
/** @type {Promise<import('./vendor/trystero.mjs').TurnServerConfig[] | undefined>} */
const turnConfig = net.getMedia ? Promise.resolve(undefined) // mock: stay offline
  : fetch(relay, {signal: AbortSignal.timeout(5000)}).then(r => r.json()).catch(() => undefined)
const local = await (net.getMedia ?? getMedia)()
ui.preview.srcObject = local

// Layout changes animate via View Transitions where supported; otherwise they just happen.
// A transition interrupted by the next one still applies its change; only the animation is dropped.
/** @param {() => void} change */
const animate = change => document.startViewTransition ? void document.startViewTransition(change).ready.catch(() => {}) : change()

// Tiles keyed by userId; 'me' is the local one. Click a tile to make it the main video.
/** @typedef {{el: HTMLElement, video: HTMLVideoElement, label: HTMLElement}} Tile */
/** @type {Map<string, Tile>} */
const tiles = new Map()
let tileCount = 0
/** @param {string} id @returns {Tile} */
const tile = id => {
  const existing = tiles.get(id)
  if (existing) return existing
  const el = document.createElement('div')
  const video = Object.assign(document.createElement('video'), {autoplay: true, playsInline: true, muted: id === 'me'})
  const label = document.createElement('span')
  el.className = id === 'me' ? 'tile me' : 'tile'
  el.style.viewTransitionName = `tile-${tileCount++}`
  el.append(video, label)
  el.onclick = () => animate(() => {
    const wasMain = el.classList.contains('main')
    tiles.forEach(t => t.el.classList.remove('main'))
    el.classList.toggle('main', !wasMain)
  })
  ui.grid.append(el) // synchronously (entry animates in CSS): a <video> must be in the page before it plays
  const t = {el, video, label}
  tiles.set(id, t)
  return t
}
/** @param {string} id */
const dropTile = id => {
  const t = tiles.get(id)
  tiles.delete(id)
  if (t) animate(() => t.el.remove())
}

/** @param {HTMLButtonElement} btn @param {'audio' | 'video'} kind @param {[string, string]} on @param {[string, string]} off */
const toggle = (btn, kind, on, off) => {
  const tracks = local.getTracks().filter(t => t.kind === kind)
  btn.disabled = !tracks.length
  btn.onclick = () => {
    const enabled = !tracks[0]?.enabled
    tracks.forEach(t => (t.enabled = enabled))
    setIcon(btn, ...(enabled ? on : off))
    btn.classList.toggle('off', !enabled)
  }
}
toggle(ui.mic, 'audio', ['mic', 'Mute'], ['mic-off', 'Unmute'])
toggle(ui.cam, 'video', ['video', 'Turn camera off'], ['video-off', 'Turn camera on'])
ui.join.disabled = false // ready: network module and camera are loaded

ui.join.onclick = async () => {
  const myName = ui.name.value.trim() || 'Guest'
  localStorage.setItem('name', myName)
  ui.lobby.hidden = true
  ui.call.hidden = false

  const me = tile('me')
  me.video.srcObject = local
  me.label.textContent = `${myName} (you)`

  const room = net.joinRoom({appId: 'serverless-p2p-meet/v1', password: key, identity: 'none', maxUsers: 6, turnConfig: await turnConfig}, roomId)
  const names = room.makeUserState('name', '')
  names.set(myName)
  /** @param {string} id */
  const nameOf = id => names.get(id) || 'Someone'
  /** @type {Map<string, string>} peerId (one connection) -> userId (one person, keys names and tiles) */
  const users = new Map()
  const updateStatus = () => say(tiles.size > 1 ? '' : 'Waiting for others to join. Send them the link.')
  updateStatus()

  // More menu: change name, hide self view. ("About" opens via HTML commandfor, no JS.)
  ui.rename.onclick = () => {
    ui.menu.hidePopover()
    ui.newName.value = names.get() || myName
    ui.renameDialog.showModal()
  }
  ui.renameDialog.onclose = () => {
    const name = ui.newName.value.trim()
    if (ui.renameDialog.returnValue !== 'ok' || !name) return
    names.set(name)
    localStorage.setItem('name', name)
    me.label.textContent = `${name} (you)`
  }
  ui.hideSelf.onclick = () => {
    ui.menu.hidePopover()
    const hide = !me.el.hidden // decided now: animate() may apply the change later
    animate(() => (me.el.hidden = hide))
    setIcon(ui.hideSelf, hide ? 'eye' : 'eye-off')
    ui.hideSelf.lastElementChild?.replaceChildren(hide ? 'Show self view' : 'Hide self view')
  }

  names.onChange((name, {userId, self}) => {
    if (!self && tiles.has(userId)) tile(userId).label.textContent = name ?? ''
  }, {replay: true})
  room.onPeerJoin(({peerId, userId}) => {
    users.set(peerId, userId)
    tile(userId).label.textContent = nameOf(userId)
    if (local.getTracks().length) room.addStream(local, {target: peerId})
    updateStatus()
  }, {replay: true})
  room.onPeerLeave(({userId}) => { dropTile(userId); updateStatus() })
  room.onPeerStream((stream, {userId}) => { tile(userId).video.srcObject = stream; updateStatus() }) // clears a stale error

  // A yellow dot on a tile means that call goes through the TURN relay rather than directly.
  /** @param {RTCPeerConnection} pc */
  const isRelayed = async pc => {
    const r = await pc.getStats(), all = [...r.values()]
    const pair = r.get(all.find(s => s.type === 'transport')?.selectedCandidatePairId) // Chrome, Safari
      ?? all.find(s => s.type === 'candidate-pair' && s.selected) // Firefox
    return [pair?.localCandidateId, pair?.remoteCandidateId].some(id => r.get(id)?.candidateType === 'relay')
  }
  const checkRelays = setInterval(() => Object.values(room.getPeers()).forEach(async ({userId, connection}) => {
    const t = tiles.get(userId), relayed = !!connection && await isRelayed(connection).catch(() => false)
    t?.el.classList.toggle('relayed', relayed)
    t?.label.toggleAttribute('title', relayed)
    if (relayed) t?.label.setAttribute('title', 'Connected through a relay: this network blocks direct calls')
  }), 3000)

  // R7: every failure is one plain sentence and one action.
  room.onError(e => {
    const msg = {
      'peer-connect-failed': `Can't reach ${'peerId' in e && e.peerId ? nameOf(users.get(e.peerId) ?? '') : 'someone'} from this network. Try another Wi-Fi or a phone hotspot.`,
      'relay-failed': "Can't reach the meeting right now. Check your internet connection.",
      'room-full': 'This meeting is full.',
    }[/** @type {string} */ (e.code)]
    if (msg) say(msg)
    console.warn(e)
  })

  // Chat over the encrypted data channel; nothing is stored. While hidden, the button counts new messages.
  const chat = room.makeAction('chat')
  let unread = 0, chatHidden = false // state lives here, not in the DOM: animate() may apply it later
  const badge = /** @type {HTMLElement} */ (ui.chatToggle.querySelector('.badge'))
  /** @param {boolean} hidden */
  const syncChatButton = hidden => {
    badge.textContent = unread ? String(Math.min(unread, 99)) : ''
    setIcon(ui.chatToggle, hidden ? 'message-square' : 'message-square-off',
      !hidden ? 'Hide chat' : unread ? `Show chat (${unread} new)` : 'Show chat')
  }
  ui.chatToggle.onclick = () => {
    const hide = chatHidden = !chatHidden
    animate(() => (ui.chat.hidden = hide))
    unread = 0
    syncChatButton(hide)
  }
  /** @param {string} who @param {string} text */
  const post = (who, text) => {
    const li = document.createElement('li')
    li.append(Object.assign(document.createElement('b'), {textContent: who + ': '}), text)
    ui.messages.append(li)
    li.scrollIntoView({block: 'nearest'})
    if (chatHidden) { unread++; syncChatButton(true) }
  }
  chat.onMessage((text, {userId}) => { if (typeof text === 'string') post(nameOf(userId), text.slice(0, 2000)) })
  ui.chatForm.onsubmit = e => {
    e.preventDefault()
    const text = ui.chatInput.value.trim()
    if (!text) return
    chat.send(text)
    post('You', text)
    ui.chatInput.value = ''
  }

  const leave = () => { clearInterval(checkRelays); void room.leave() }
  addEventListener('pagehide', leave)
  ui.leave.onclick = () => {
    leave()
    local.getTracks().forEach(t => t.stop())
    document.body.innerHTML = '<section id="lobby"><h1>You left the meeting</h1><p><a href="javascript:location.reload()">Rejoin</a> · <a href="./">Start a new meeting</a></p></section>'
  }
}
