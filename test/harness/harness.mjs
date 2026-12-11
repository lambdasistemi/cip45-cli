import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { performance } from 'node:perf_hooks'
import WebSocket from 'ws'
import * as wrtc from 'webrtc-polyfill'
import { hex2bin } from 'uint8-util'

Object.assign(globalThis, {
  RTCPeerConnection: wrtc.RTCPeerConnection,
  RTCSessionDescription: wrtc.RTCSessionDescription,
  RTCIceCandidate: wrtc.RTCIceCandidate
})
const { default: Client } = await import('bittorrent-tracker/client')
const { default: Server } = await import('bittorrent-tracker/server')
const [mode, seconds = '1'] = process.argv.slice(2)
const tracker = new Server({ udp: false, http: false, ws: { clientTracking: true }, stats: false, interval: Number(seconds) * 5000 })
const announces = []
let connections = 0
let silent = mode === 'silent'
let hold = false
let release
let reference
let opened = 0
let echoCount = 0
const originalRequest = tracker._onWebSocketRequest.bind(tracker)
tracker._onWebSocketRequest = (socket, options, raw) => {
  const request = JSON.parse(raw)
  if (request.peer_id === 'H'.repeat(20) && !request.answer) {
    announces.push({ time: performance.now(), ids: (request.offers || []).map(o => o.offer_id) })
    // Forward a non-first offer to the sole reference peer in the routing test.
    if (hold && request.offers?.length > 1) request.offers.reverse()
  }
  if (!silent) originalRequest(socket, options, JSON.stringify(request))
}
tracker.ws.on('connection', socket => {
  connections++
  const send = socket.send.bind(socket)
  socket.send = (raw, ...args) => {
    const frame = JSON.parse(raw)
    if (hold && frame.answer) {
      // Keep the genuine answer and first send its SDP with an unrelated id.
      release = () => send(raw, ...args)
      return send(JSON.stringify({ ...frame, offer_id: '!'.repeat(20) }), ...args)
    }
    return send(raw, ...args)
  }
})
const listening = once(tracker, 'listening')
tracker.listen(0, '127.0.0.1')
await listening
const url = 'ws://127.0.0.1:' + tracker.http.address().port

async function startPeer (numwant) {
  reference = new Client({ infoHash: Buffer.alloc(20, 'S'), peerId: randomBytes(20),
    port: 6881, announce: [url], wrtc, rtcConfig: { iceServers: [] } })
  reference.on('peer', peer => {
    peer.on('connect', () => opened++)
    peer.on('data', bytes => { echoCount++; peer.send(bytes) })
    peer.on('error', error => console.error(error.message))
  })
  const updated = once(reference, 'update')
  reference.start({ numwant, left: 0 })
  await updated
  reference.setInterval(0)
}

// Exercise the server's actual offer relay, using the reference codec independently.
async function roundtrip ({ ids, hex }) {
  assert.deepEqual(ids, hex.map(hex2bin))
  const [info_hash, peer_id, offer_id] = ids
  const receiver = new WebSocket(url)
  const sender = new WebSocket(url)
  try {
    await Promise.all([once(receiver, 'open'), once(sender, 'open')])
    const update = once(receiver, 'message')
    receiver.send(JSON.stringify({ action: 'announce', info_hash,
      peer_id: String.fromCharCode(peer_id.charCodeAt(0) ^ 1) + peer_id.slice(1), offers: [] }))
    await update
    const relay = once(receiver, 'message')
    sender.send(JSON.stringify({ action: 'announce', info_hash, peer_id, offers: [{ offer_id, offer: { type: 'offer' } }] }))
    const [frame] = await relay
    const data = JSON.parse(frame)
    return [data.info_hash, data.peer_id, data.offer_id]
  } finally { sender.terminate(); receiver.terminate() }
}

async function command (request) {
  switch (request.op) {
    case 'peer': await startPeer(request.offers); return true
    case 'hold': hold = true; return true
    case 'release': assert.ok(release); hold = false; release(); return true
    case 'drop':
      silent = request.silent
      for (const socket of tracker.ws.clients) socket.terminate()
      return true
    case 'stats': return { announces, connections, opened, echoCount, held: Boolean(release) }
    case 'roundtrip': return roundtrip(request)
    default: throw Error('unknown harness command ' + request.op)
  }
}
try {
  if (mode === 'control') {
    await startPeer(0)
    assert.equal(connections, 1)
    assert.ok(tracker.torrents[Buffer.alloc(20, 'S').toString('hex')])
  } else {
    console.log(JSON.stringify(url))
    for await (const line of createInterface({ input: process.stdin })) {
      console.log(JSON.stringify(await command(JSON.parse(line))))
    }
  }
} finally {
  reference?.destroy()
  for (const socket of tracker.ws.clients) socket.terminate()
  tracker.close()
}
