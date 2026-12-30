import { vi } from 'vitest'
import { sentHeader } from '../api/wire.mjs'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { recentRows } from '../persistence/recentList'
import { BETWEEN_READS } from './betweenLists'
import { useRemote } from './status'

/** What the tests of the page's link to the workspace (sync.ts) are written with. Nothing of the app reads it. */

/** The browser's event stream, in the test's hands: nothing arrives from the server unless the test says so. */
export class Stream {
  static readonly CLOSED = 2
  static open: Stream[] = []
  readyState = 1
  private readonly listeners = new Map<string, Array<(event: MessageEvent<string>) => void>>()
  constructor() {
    Stream.open.push(this)
  }
  addEventListener(type: string, listener: (event: MessageEvent<string>) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener])
  }
  emit(type: string, data: unknown): void {
    for (const listener of this.listeners.get(type) ?? []) listener({ data: JSON.stringify(data) } as MessageEvent<string>)
  }
  close(): void {
    this.readyState = 2
  }
}

/** A reader that leaves out every shape called `label` and says so in one sentence, as the server's reader does of what it cannot use. */
export const leavesOut =
  (label: string): Reader =>
  (sent) => {
    const { doc } = parseDocument(sent)
    return { doc: { ...doc, nodes: Object.fromEntries(Object.entries(doc.nodes).filter(([, node]) => node.label !== label)) }, warnings: [`shape "${label}" was removed.`] }
  }

/** The request for the workspace diagram at `place`, as `heldBack` and `answers` name one. */
export const diagramAt = (place: string): string => `GET /api/diagrams/${place}`
/** The request that saves a drawing of the browser into the workspace. */
export const THE_SAVE = 'POST /api/diagrams'

/**
 * What the server's reader makes of a drawing that is sent to it: the drawing as its file then holds it, and one
 * sentence for each thing that it left out or put right.
 */
type Reader = (sent: string) => { doc: ArchDocument; warnings: string[] }

/**
 * A stand-in for the local server: a workspace of diagrams by their places, each with the revision of its file.
 * A request that the test holds back is answered when the test says so, as the workspace is then; a drawing that
 * is saved takes its name for its place; a save that names another revision than the file's is refused, as the
 * server refuses it; and every save is answered with the reader's sentences, as the server answers it.
 */
export function workspace(diagrams: Record<string, ArchDocument> = {}) {
  const held = new Map(Object.entries(diagrams))
  const revisions = new Map(Object.keys(diagrams).map((place) => [place, 1]))
  const waits = new Map<string, { until: Promise<void>; comes: () => void }>()
  /** What a hand wrote, word for word, by the drawing that the reader made of it: asked for as long as the file holds that drawing. */
  const byHand = new WeakMap<ArchDocument, unknown>()
  /** The file at `place` holds `doc` from here on, and whoever follows the diagram hears of it. */
  const write = (place: string, doc: ArchDocument, by: string | undefined): number => {
    const revision = (revisions.get(place) ?? 0) + 1
    held.set(place, doc)
    revisions.set(place, revision)
    for (const stream of Stream.open) if (stream.readyState === 1) stream.emit('change', { kind: 'updated', revision, by })
    return revision
  }
  const server = {
    /** Every request that the page made, as `diagramAt` and `THE_SAVE` name one, in order. */
    asked: [] as string[],
    /** The places that a drawing of the browser was saved as, in order. */
    made: [] as string[],
    /** The places that a save of the tab was written into, in order. */
    written: [] as string[],
    /** The places that a save of the tab was refused for, because the file had moved on, in order. */
    refused: [] as string[],
    /** True: nothing answers what is asked from now on. */
    silent: false,
    /** The reader of what is sent: the server's own, unless a test gives another. */
    reader: ((sent) => parseDocument(sent)) as Reader,
    holds: (place: string): ArchDocument | undefined => held.get(place),
    /** Another hand (an agent, unless `by` names somebody else) writes into a diagram of the workspace. */
    change: (place: string, next: ArchDocument, by = 'mcp'): void => void write(place, next, by),
    /** A hand writes the file at `place` word for word as `file` says it, also what the reader then leaves out of it. */
    wroteByHand: (place: string, file: unknown): void => {
      const { doc } = parseDocument(JSON.stringify(file))
      byHand.set(doc, file)
      write(place, doc, undefined)
    },
    /** An agent (`by`) makes the diagram `doc` at `place`, and every open stream says so once, as the server does. */
    make: (place: string, doc: ArchDocument, by = 'mcp'): void => {
      held.set(place, doc)
      revisions.set(place, 1)
      for (const stream of Stream.open) if (stream.readyState === 1) stream.emit('made', { id: place, by })
    },
    /** The answer to this request waits for `answers`. */
    heldBack(request: string): void {
      let comes = (): void => undefined
      const until = new Promise<void>((resolve) => {
        comes = resolve
      })
      waits.set(request, { until, comes })
    },
    /** The answer that was held back comes, and what follows from it has happened. */
    async answers(request: string): Promise<void> {
      waits.get(request)?.comes()
      waits.delete(request)
      await vi.advanceTimersByTimeAsync(50)
    },
  }
  const answer = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status })
  Stream.open = []
  // The clock of the rest between two lists stands still: a row that wants it to move hands its own behind this.
  BETWEEN_READS.now = () => 0
  vi.stubGlobal('EventSource', Stream)
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    if (server.silent) throw new TypeError('Failed to fetch')
    const path = String(input)
    const method = init?.method ?? 'GET'
    server.asked.push(`${method} ${path}`)
    await waits.get(`${method} ${path}`)?.until
    if (path === '/api/health') return answer({ name: 'arch3d' })
    if (`${method} ${path}` === THE_SAVE) {
      const { doc, warnings } = server.reader(String(init?.body))
      const place = doc.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
      held.set(place, doc)
      revisions.set(place, 1)
      server.made.push(place)
      return answer({ id: place, warnings }, 201)
    }
    const [, place, view] = /^\/api\/diagrams\/([^/]+)(\/ui)?$/.exec(path) ?? []
    const doc = place === undefined ? undefined : held.get(place)
    if (place === undefined || !doc) return answer({ error: 'Not here.' }, 404)
    if (view) return answer({})
    if (method === 'GET') return answer({ document: byHand.get(doc) ?? (JSON.parse(serializeDocument(doc)) as unknown), revision: revisions.get(place) })
    const headers = (init?.headers ?? {}) as Record<string, string>
    if (headers['If-Match'] !== `"${revisions.get(place)}"`) {
      server.refused.push(place)
      return answer({ error: 'Changed elsewhere.' }, 409)
    }
    server.written.push(place)
    // The tab that follows the diagram hears of every save, its own too, as the server's stream tells it.
    const read = server.reader(String(init?.body))
    return answer({ revision: write(place, read.doc, String(sentHeader(headers, 'client'))), warnings: read.warnings })
  })
  return server
}

/** The page says that the Superglass server serves it, as the server's own page does. Returns what takes the mark away. */
export function markedByServer(): () => void {
  const mark = document.createElement('meta')
  mark.name = 'superglass-server'
  document.head.append(mark)
  return () => mark.remove()
}

/**
 * A request that is never answered, as one that waits in a browser with no free connection: it ends only when its
 * own signal ends it, and then fails as a request that the page ended fails.
 */
export function neverAnswered(init: RequestInit | undefined): Promise<Response> {
  return new Promise((_, reject) => {
    const ended = (): void => reject(init?.signal?.reason)
    if (init?.signal?.aborted) ended()
    else init?.signal?.addEventListener('abort', ended)
  })
}

/** Long enough for an edit that waits to be sent, were there one, and for the browser's own keeping to write. */
export const thingsSettle = (): Promise<unknown> => vi.advanceTimersByTimeAsync(5000)
/** A moment in which requests are asked and those that are not held back are answered. */
export const aMoment = (): Promise<unknown> => vi.advanceTimersByTimeAsync(50)
/** The list of recent diagrams as a person reads it. */
export const listed = (): string[] => recentRows().map((row) => `${row.name} / ${row.detail}`)
/** Where the tab's link stands: the diagram it names and its state. */
export const link = (): string => `${useRemote.getState().documentId} ${useRemote.getState().state}`
