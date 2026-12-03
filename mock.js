// Mock network for UI work and tests: open the page with ?mock (2 peers) or ?mock=5.
// No relays, no camera prompt. Implements the MeetRoom slice of Trystero's Room (see app.js), checked by tsc.
// Drive it from devtools: mock.join('Dana'), mock.rename('Al'), mock.say('hi'), mock.leave(), mock.relay(), mock.fail('relay-failed')

/**
 * @typedef {import('./app.js').MeetRoom} MeetRoom
 * @typedef {import('./vendor/trystero.mjs').PeerJoinContext & import('./vendor/trystero.mjs').PeerMediaContext} PeerContext
 * @typedef {import('./vendor/trystero.mjs').RoomError} RoomError
 */

const cast = ['Alice', 'Bob', 'Chandra', 'Dana', 'Emeka', 'Fumiko', 'Gus']

/** A synthetic camera: a coloured canvas with a name and a moving dot, plus a silent mic track.
 * @param {string} label @param {number} [hue] @param {boolean} [mirrored] */
export const fakeCamera = (label, hue = Math.random() * 360, mirrored = false) => {
  const c = Object.assign(document.createElement('canvas'), {width: 640, height: 360})
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'))
  /** @param {number} t */
  const draw = t => {
    g.fillStyle = `hsl(${hue} 45% 35%)`
    g.fillRect(0, 0, 640, 360)
    g.fillStyle = `hsl(${hue} 70% 75%)`
    g.beginPath(); g.arc(320 + 200 * Math.sin(t / 900), 180, 24, 0, 7); g.fill()
    g.font = '600 48px system-ui'; g.textAlign = 'center'
    g.setTransform(mirrored ? -1 : 1, 0, 0, 1, mirrored ? 640 : 0, 0) // self-view is shown mirrored
    g.fillText(label, 320, 120)
    g.resetTransform()
  }
  setInterval(() => draw(performance.now()), 66)
  draw(0)
  const audio = new AudioContext().createMediaStreamDestination().stream.getAudioTracks()
  return new MediaStream([...c.captureStream(15).getVideoTracks(), ...audio])
}

export const getMedia = async () => fakeCamera('You', 210, true)

/** Listeners shaped like Trystero's onX(handler, {replay}). Handlers are untyped here;
 * what reaches them is typed at the emit sites (PeerContext, RoomError).
 * @param {(h: Function) => void} [replay] */
const hub = replay => {
  /** @type {Set<Function>} */
  const handlers = new Set()
  return {
    /** @param {any} h @param {import('./vendor/trystero.mjs').ReplayListenerOptions} [opts] */
    on: (h, opts) => {
      handlers.add(h)
      if (opts?.replay) replay?.(h)
      return () => void handlers.delete(h)
    },
    /** @param {...unknown} args */
    emit: (...args) => handlers.forEach(h => h(...args)),
  }
}

/** @returns {MeetRoom} */
export const joinRoom = () => {
  /** @type {Set<string>} */
  const peers = new Set()
  /** @param {string} id @returns {PeerContext} */
  const ctx = id => ({peerId: id, userId: id, roles: []})
  const values = new Map([['self', '']]) // userId -> display name: app.js's only user state
  const names = hub(h => values.forEach((v, id) => h(v, {userId: id, self: id === 'self'})))
  const joins = hub(h => peers.forEach(id => h(ctx(id))))
  /** @type {Set<string>} */
  const relayed = new Set()
  /** A connection whose stats say whether it goes through the relay, as app.js reads them. @param {string} id */
  const fakeConnection = id => /** @type {RTCPeerConnection} */ (/** @type {unknown} */ ({getStats: async () => new Map(Object.entries({
    t: {type: 'transport', selectedCandidatePairId: 'p'}, p: {localCandidateId: 'l'}, l: {candidateType: relayed.has(id) ? 'relay' : 'host'},
  }))}))
  const leaves = hub(), streams = hub(), errors = hub(), chats = hub()

  /** @satisfies {Pick<import('./vendor/trystero.mjs').UserState<string>, 'get' | 'set' | 'onChange'>} */
  const nameState = {
    get: (id = 'self') => values.get(id) ?? '',
    set: async next => void values.set('self', typeof next === 'function' ? next(values.get('self') ?? '') : next),
    onChange: names.on,
  }
  /** @satisfies {import('./vendor/trystero.mjs').MessageAction<string>} */
  const chat = {send: async () => {}, onMessage: chats.on, onReceive: () => () => {}, onReceiveProgress: () => () => {}}
  /** @type {any} Trystero's generic overloads don't fit a fixed fake; their shapes are checked where they are defined. */
  const loose = {makeUserState: () => nameState, makeAction: () => chat}

  let n = 0
  const first = () => peers.values().next().value ?? ''
  const mock = {
    join: (name = cast[n % cast.length]) => {
      const id = `mock-${n++}`
      peers.add(id)
      mock.rename(name, id)
      joins.emit(ctx(id))
      setTimeout(() => streams.emit(fakeCamera(name), ctx(id)), 300)
      return id
    },
    /** @param {string} name */
    rename: (name, id = first()) => { values.set(id, name); names.emit(name, {userId: id, self: false}) },
    relay: (on = true, id = first()) => void (on ? relayed.add(id) : relayed.delete(id)),
    leave: (id = [...peers].at(-1) ?? '') => peers.delete(id) && leaves.emit(ctx(id)),
    /** @param {string} text */
    say: (text, id = first()) => chats.emit(text, ctx(id)),
    /** @param {RoomError['code']} code */
    fail: (code = 'peer-connect-failed', id = first()) =>
      errors.emit(/** @type {RoomError} */ ({code, peerId: id, message: code, appId: 'mock', roomId: 'mock', turnConfigured: false})),
  }
  Object.assign(window, {mock})
  const count = Number(new URLSearchParams(location.search).get('mock')) || 2
  for (let i = 0; i < count; i++) setTimeout(() => mock.join(), 200 * (i + 1))

  return {
    ...loose,
    addStream: async () => {},
    getPeers: () => Object.fromEntries([...peers].map(id => [id, {userId: id, connection: fakeConnection(id), direct: true, hops: 0, roles: []}])),
    leave: async () => peers.forEach(id => mock.leave(id)),
    onPeerJoin: joins.on, onPeerLeave: leaves.on, onPeerStream: streams.on, onError: errors.on,
  }
}
