import { expect, test } from 'bun:test'
import { once } from 'node:events'
import { Elysia } from 'elysia'
import { liveKitSignalRoutes, localSignalTarget } from '../src/features/livekit-signal'

test('relays only loopback LiveKit signaling and preserves text, binary frames, and validation status', async () => {
  const liveKit = Bun.serve({
    hostname: '127.0.0.1', port: 0,
    fetch(request, server) {
      const url = new URL(request.url)
      if (url.searchParams.get('access_token') !== 'fixture') return new Response(null, { status: 401 })
      if (url.pathname === '/rtc/v1/validate') return new Response('ok')
      if (url.pathname === '/rtc/v1' && server.upgrade(request)) return
      return new Response(null, { status: 404 })
    },
    websocket: {
      message(socket, message) { socket.send(message) },
    },
  })

  const target = `ws://127.0.0.1:${liveKit.port}`
  const app = new Elysia().use(liveKitSignalRoutes(() => target)).listen({ hostname: '127.0.0.1', port: 0 })
  const address = `127.0.0.1:${app.server!.port}`
  const socket = new WebSocket(`ws://${address}/livekit/rtc/v1?access_token=fixture`)
  socket.binaryType = 'arraybuffer'
  const opened = once(socket, 'open')
  try {
    expect(localSignalTarget('ws://example.test')).toBeNull()
    expect((await fetch(`http://${address}/livekit/rtc/v1/validate`)).status).toBe(401)
    expect(await (await fetch(`http://${address}/livekit/rtc/v1/validate?access_token=fixture`)).text()).toBe('ok')
    expect((await fetch(`http://${address}/livekit/twirp`)).status).toBe(404)

    await opened
    const textResponse = once(socket, 'message')
    const signalText = '{ "signal": "fixture" }'
    socket.send(signalText)
    const [textEvent] = await textResponse as [MessageEvent<string>]
    expect(textEvent.data).toBe(signalText)

    const binaryResponse = once(socket, 'message')
    socket.send(new Uint8Array([0, 129, 255]))
    const [binaryEvent] = await binaryResponse as [MessageEvent<ArrayBuffer>]
    expect([...new Uint8Array(binaryEvent.data)]).toEqual([0, 129, 255])
  } finally {
    socket.close()
    await app.stop(true)
    await liveKit.stop(true)
  }
})
