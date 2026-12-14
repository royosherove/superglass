/**
 * A follower of a diagram's stream of events (`GET /api/diagrams/<id>/events`), for the tests of the Node side:
 * what a tab of the app is sent, read one event at a time.
 */

export interface StreamEvent {
  event: string
  data: any
}

export interface Follower {
  /** The next event of the stream: waits until it has come. */
  next: () => Promise<StreamEvent>
  close: () => void
}

/**
 * Follows the stream of the diagram `id` on the server at `base`, or the stream of the whole workspace where
 * `id` is null, as `client` where one is given (a tab of the app names itself "browser-…", and its browser says that it asks its own site). Answers once the
 * server has said "hello": the follower is counted from then on.
 */
export async function follow(base: string, id: string | null, client = ''): Promise<Follower> {
  const stop = new AbortController()
  const stream = id === null ? '/api/events' : `/api/diagrams/${id}/events`
  const response = await fetch(`${base}${stream}${client ? `?client=${client}` : ''}`, { signal: stop.signal, headers: client.startsWith('browser') ? { 'Sec-Fetch-Site': 'same-origin' } : {} })
  const reader = (response.body as ReadableStream<Uint8Array>).getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  const next = async (): Promise<StreamEvent> => {
    for (;;) {
      const end = buffer.indexOf('\n\n')
      if (end >= 0) {
        const block = buffer.slice(0, end)
        buffer = buffer.slice(end + 2)
        const event = /^event: (.*)$/m.exec(block)?.[1]
        const data = /^data: (.*)$/m.exec(block)?.[1]
        if (event && data) return { event, data: JSON.parse(data) }
        continue
      }
      const { done, value } = await reader.read()
      if (done) throw new Error('the event stream ended')
      buffer += decoder.decode(value, { stream: true })
    }
  }
  const first = await next()
  if (first.event !== 'hello') throw new Error(`the stream began with "${first.event}", where the server says "hello" first`)
  return { next, close: () => stop.abort() }
}
