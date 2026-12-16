import { expect } from 'vitest'

/** What the tests of a turn with the stand-in share: asking a server, and a chat's events read to the end of its turn. */

export interface Answer {
  status: number
  body: any
}

export interface Sent {
  event: string
  data: any
}

/** Asks the server at `base`. `from`: the headers of who asks; none is a program. */
export async function call(base: string, method: string, pathname: string, body?: unknown, from: Record<string, string> = {}): Promise<Answer> {
  const response = await fetch(base + pathname, { method, headers: { ...from, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) })
  const type = response.headers.get('content-type') ?? ''
  return { status: response.status, body: type.includes('json') ? await response.json() : await response.text() }
}

/** The events of a chat's stream up to the first `done`. */
async function toDone(response: Response): Promise<Sent[]> {
  const reader = (response.body as ReadableStream<Uint8Array>).getReader()
  const decoder = new TextDecoder()
  const seen: Sent[] = []
  let buffer = ''
  for (;;) {
    const end = buffer.indexOf('\n\n')
    if (end < 0) {
      const { done, value } = await reader.read()
      if (done) throw new Error('The event stream ended.')
      buffer += decoder.decode(value, { stream: true })
      continue
    }
    const block = buffer.slice(0, end)
    buffer = buffer.slice(end + 2)
    const event = /^event: (.*)$/m.exec(block)?.[1]
    const data = /^data: (.*)$/m.exec(block)?.[1]
    if (event === undefined || data === undefined) continue
    seen.push({ event, data: JSON.parse(data) })
    if (event === 'done') return seen
  }
}

/** Sends a message about the diagram "flow" as the page of the app does, and returns every event of its turn, `done` last. */
export async function turn(base: string, chatId: string, body: Record<string, unknown>): Promise<Sent[]> {
  const stop = new AbortController()
  const events = toDone(await fetch(`${base}/api/agent/chats/${chatId}/events`, { signal: stop.signal }))
  const started = await call(base, 'POST', `/api/agent/chats/${chatId}/turns`, { diagram: 'flow', ...body }, { Origin: base })
  expect(started.status, JSON.stringify(started.body)).toBe(202)
  try {
    return await events
  } finally {
    stop.abort()
  }
}

/** What the agent said in a turn, whole. */
export const textOf = (events: Sent[]): string =>
  events
    .filter((sent) => sent.event === 'text')
    .map((sent) => sent.data.delta)
    .join('')
