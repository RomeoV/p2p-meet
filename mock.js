// Mock network for UI work and tests: open the page with ?mock (2 peers) or ?mock=5.
// No relays, no camera prompt. Implements only the slice of Trystero's Room that app.js uses.
// Drive it from devtools: mock.join('Dana'), mock.rename('Al'), mock.say('hi'), mock.leave(), mock.fail('relay-failed')

const cast = ['Alice', 'Bob', 'Chandra', 'Dana', 'Emeka', 'Fumiko', 'Gus']

// A synthetic camera: a coloured canvas with a name and a moving dot, plus a silent mic track.
export const fakeCamera = (label, hue = Math.random() * 360, mirrored = false) => {
  const c = Object.assign(document.createElement('canvas'), {width: 640, height: 360})
  const g = c.getContext('2d')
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

export const joinRoom = () => {
  const handlers = {}
  const emit = (ev, ...args) => handlers[ev]?.forEach(h => h(...args))
  const listen = (ev, replay) => (h, opts) => {
    ;(handlers[ev] ??= new Set()).add(h)
    if (opts?.replay) replay?.(h)
    return () => handlers[ev].delete(h)
  }
  const peers = new Set()
  const ctx = id => ({peerId: id, userId: id})
  let n = 0

  const values = new Map() // userId -> display name; app.js's only user state
  const nameState = {
    get: (id = 'self') => values.get(id) ?? '',
    set: async v => values.set('self', v),
    onChange: listen('name', h => values.forEach((v, id) => h(v, {userId: id, self: id === 'self'}))),
  }

  const room = {
    makeUserState: () => nameState,
    makeAction: ns => ({send: async () => {}, onMessage: listen(`action:${ns}`)}),
    addStream: async () => {},
    leave: async () => peers.forEach(id => mock.leave(id)),
    onPeerJoin: listen('join', h => peers.forEach(id => h(ctx(id)))),
    onPeerLeave: listen('leave'),
    onPeerStream: listen('stream'),
    onError: listen('error'),
  }

  const first = () => peers.values().next().value
  const mock = window.mock = {
    join: (name = cast[n % cast.length]) => {
      const id = `mock-${n++}`
      peers.add(id)
      mock.rename(name, id)
      emit('join', ctx(id))
      setTimeout(() => emit('stream', fakeCamera(name), ctx(id)), 300)
      return id
    },
    leave: (id = [...peers].at(-1)) => peers.delete(id) && emit('leave', ctx(id)),
    rename: (name, id = first()) => { values.set(id, name); emit('name', name, {userId: id, self: false}) },
    say: (text, id = first()) => emit('action:chat', text, ctx(id)),
    fail: (code = 'peer-connect-failed', id = first()) => emit('error', {code, ...ctx(id), message: code}),
  }
  const count = Number(new URLSearchParams(location.search).get('mock')) || 2
  for (let i = 0; i < count; i++) setTimeout(() => mock.join(), 200 * (i + 1))
  return room
}
