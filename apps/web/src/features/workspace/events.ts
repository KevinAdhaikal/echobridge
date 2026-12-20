type EventOptions = {
  url: string
  token: string
  signal: AbortSignal
  receive: (event: string) => void
  disconnected: () => void
  unauthorized: () => void
}

function waitForRetry(delay: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    if (signal.aborted) return resolve()
    const done = () => {
      window.clearTimeout(timer)
      signal.removeEventListener('abort', done)
      resolve()
    }
    const timer = window.setTimeout(done, delay)
    signal.addEventListener('abort', done, { once: true })
  })
}

export async function listenForWorkspaceEvents({ url, token, signal, receive, disconnected, unauthorized }: EventOptions) {
  let delay = 500
  while (!signal.aborted) {
    const connection = new AbortController()
    let timeout: number | undefined
    const restartTimeout = () => {
      window.clearTimeout(timeout)
      timeout = window.setTimeout(() => connection.abort(), 45_000)
    }

    try {
      restartTimeout()
      const response = await fetch(url, {
        headers: { Accept: 'text/event-stream', Authorization: `Bearer ${token}` },
        signal: AbortSignal.any([signal, connection.signal]),
      })
      if (response.status === 401) {
        if (!signal.aborted) unauthorized()
        return
      }
      if (!response.ok || !response.body || !response.headers.get('Content-Type')?.startsWith('text/event-stream')) {
        throw new Error('Workspace event stream is unavailable.')
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let pending = ''
      try {
        while (!signal.aborted) {
          const { value, done } = await reader.read()
          if (done) break
          restartTimeout()
          pending += decoder.decode(value, { stream: true })
          let end = pending.indexOf('\n\n')
          while (end !== -1) {
            const frame = pending.slice(0, end)
            pending = pending.slice(end + 2)
            if (frame.startsWith('data: ')) {
              const event = frame.slice(6)
              if (event === 'ready') delay = 500
              if (!signal.aborted) receive(event)
            }
            end = pending.indexOf('\n\n')
          }
        }
      } finally {
        reader.releaseLock()
      }
    } catch {
      // A fresh stream resynchronizes the workspace after a disconnect or timeout.
    } finally {
      connection.abort()
      window.clearTimeout(timeout)
    }
    if (signal.aborted) return
    disconnected()
    await waitForRetry(delay, signal)
    delay = Math.min(delay * 2, 15_000)
  }
}
