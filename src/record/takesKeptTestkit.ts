import { vi } from 'vitest'
import { HEAD_HEADER } from './keptTakeBounds'
import { folderUnknown } from './takesKept'

/** One asking of a door, as the stand-in saw it. */
export interface DoorAsked {
  door: string
  method: string | undefined
  /** What the address holds behind the door: nothing, or a question mark and what follows it. */
  behind: string
  /** The head that the header of a keep holds, decoded, and the name of a take that the address holds. */
  head: string | null
  take: string | null
  /** The type that the body is sent under, and the body where it is bytes. */
  type: string | null
  bytes: Uint8Array | null
  hasBody: boolean
  /** The asking outlives the page that sent it. */
  keepalive: boolean
}

type Answer = () => Response | Promise<Response>

/** What a door answers: a status and a body as JSON. */
export const doorSays = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

/** What the door read answers: the bytes of a take to download, and the length that it says of them. */
export const doorHandsOut = (bytes: Uint8Array<ArrayBuffer>, said: string | null = String(bytes.length)): Response =>
  new Response(bytes, { status: 200, headers: { 'Content-Type': 'application/octet-stream', ...(said !== null && { 'Content-Length': said }) } })

/** A refusal of a door by its code. */
export const doorRefuses = (status: number, code: string): Response => doorSays(status, { error: 'A sentence of the server.', code })

/** The head that the header of an asking holds, decoded as the server decodes it; null where there is none, or none that can be decoded. */
function headOfAsking(headers: Headers): string | null {
  const written = headers.get(HEAD_HEADER)
  try {
    return written === null ? null : decodeURIComponent(written)
  } catch {
    return null
  }
}

/**
 * A stand-in of the app's server in the place of `fetch`: a folder of recordings that keeps, lists, hands out
 * and forgets as the doors of `/api/recordings` do, and says what it was asked. `answers` gives a door another answer. It
 * stands as a page load does: nothing is known of a folder before it. An asking that its signal ends rejects,
 * also while its answer is awaited.
 */
export function folderStandIn(answers: Partial<Record<'keep' | 'list' | 'read' | 'forget', Answer>> = {}) {
  const asked: DoorAsked[] = []
  const kept = new Map<string, { name: string; made: string; ms: number; bytes: number }>()
  const written = new Map<string, Uint8Array<ArrayBuffer>>()
  let named = 0
  folderUnknown()
  const doors: Record<string, (one: DoorAsked) => Response> = {
    keep: (one) => {
      named += 1
      const take = named.toString(16).padStart(32, '0')
      const head = { ...(JSON.parse(one.head ?? '{}') as { name: string; made: string; ms: number }), bytes: one.bytes?.length ?? 0 }
      kept.set(take, head)
      if (one.bytes) written.set(take, new Uint8Array(one.bytes))
      return doorSays(201, { take: { take, ...head } })
    },
    list: () => doorSays(200, { takes: [...kept].reverse().map(([take, head]) => ({ take, ...head })), passedOver: 0, more: false }),
    read: (one) => {
      const bytes = kept.has(one.take ?? '') ? written.get(one.take ?? '') : undefined
      return bytes ? doorHandsOut(bytes) : doorRefuses(404, 'no-take')
    },
    forget: (one) => (kept.delete(one.take ?? '') ? doorSays(200, { forgotten: one.take }) : doorRefuses(404, 'no-take')),
  }
  vi.stubGlobal('fetch', async (address: string, sent: RequestInit = {}): Promise<Response> => {
    if (sent.signal?.aborted) throw new DOMException('The asking was ended.', 'AbortError')
    const at = new URL(address, 'http://127.0.0.1')
    const door = at.pathname.replace('/api/recordings/', '')
    const headers = new Headers(sent.headers)
    const one: DoorAsked = { door, method: sent.method, behind: at.search, head: headOfAsking(headers), take: at.searchParams.get('take'), type: headers.get('Content-Type'), bytes: ArrayBuffer.isView(sent.body) ? (sent.body as Uint8Array) : null, hasBody: sent.body != null, keepalive: sent.keepalive === true }
    asked.push(one)
    const ended = new Promise<never>((_, reject) => sent.signal?.addEventListener('abort', () => reject(new DOMException('The asking was ended.', 'AbortError'))))
    return Promise.race([(answers[door as 'keep'] ?? (() => (doors[door] ?? (() => doorRefuses(404, 'no-door')))(one)))(), ended])
  })
  return { asked, kept, at: (door: string): DoorAsked[] => asked.filter((one) => one.door === door) }
}

/** A list of one kept take, for a folder that is full of recordings. */
export const listsOneTake = (): Response => doorSays(200, { takes: [{ take: 'a'.repeat(32), name: 'Kiln', made: '2031-05-17T09:30:00.000Z', ms: 900, bytes: 9 }], passedOver: 0, more: false })

/** A host that never answers. */
export const neverAnswers = (): Promise<Response> => new Promise(() => {})

/** A page for any address, as a host of plain files answers what it does not know. */
export const answersAPage = (): Response => new Response('<!doctype html><title>The app</title>', { status: 200, headers: { 'Content-Type': 'text/html' } })

/** What answers where nothing keeps recordings for the page: no answer at all, a host of plain files, a server from before the doors, and the two refusals of a server that keeps them for its own app on this computer. */
export const NO_FOLDER: ReadonlyArray<[kind: string, answer: Answer]> = [
  ['no answer at all', () => Promise.reject(new TypeError('Failed to fetch'))],
  ['404 with no code of the doors', () => doorSays(404, { error: 'Not found' })],
  ['405 with no code of the doors', () => new Response('', { status: 405 })],
  ['a page for any address', answersAPage],
  ['a yes that is not of the form of the doors', () => doorSays(200, { ok: true })],
  ['a refusal by a code that the doors do not have', () => doorRefuses(502, 'bad-gateway')],
  ['a server that does not take the page for its own', () => doorRefuses(403, 'recordings-needs-the-app')],
  ['a server that answers more than this computer', () => doorRefuses(403, 'recordings-needs-this-computer')],
]

/** The turns of the page in which a keeping that began is answered by the stand-in, and what follows it is done. */
export async function keepingSettled(): Promise<void> {
  for (let turn = 0; turn < 5; turn += 1) await new Promise((next) => setTimeout(next, 0))
}
