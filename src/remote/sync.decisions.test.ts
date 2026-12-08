// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../api/ops'
import type { Op } from '../api/ops'
import { sentHeader } from '../api/wire.mjs'
import { addDecision, decisionsOf, HIGHEST_NUMBER, tagOf, takesNoneSays } from '../model/decisions'
import { createDocument } from '../model/defaults'
import { flattenToRoot } from '../model/diagrams'
import { newId } from '../model/ids'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { useRemote } from './status'
import { disconnectFromWorkspace, openWorkspaceDiagram } from './sync'
import { Stream } from './testkit'

/** One save of the tab's: the version it was made on, what was sent and how it was answered. */
interface Save {
  sent: ArchDocument
  status: number
  answer: { changed?: boolean; warnings?: string[] }
}

interface Workspace {
  saves: Save[]
  /** How often the file was asked for. */
  loads: () => number
  /** What the file holds. */
  file: () => ArchDocument
  /** An agent's operations land on the file. The tabs are told at once, or when the function this returns is called. */
  agent: (ops: Op[], told?: boolean) => () => void
  /** A second person's tab saved its own change of the file: the tabs are told under that tab's name. */
  otherTab: (change: (doc: ArchDocument) => void) => void
  /** Whether the server can be reached. */
  reached: (is: boolean) => void
  /** From now on a save takes this long to be answered. */
  slow: (ms: number) => void
}

/**
 * A stand-in for the app's server that holds one diagram, "checkout", and takes a save as the workspace does:
 * read by the file's reader, held against what the file has, refused where it was made on an older version,
 * and answered with whether it changed anything and with what the reader said of it.
 */
function workspace(first: ArchDocument): Workspace {
  const stored = (doc: ArchDocument): ArchDocument => parseDocument(JSON.parse(serializeDocument(flattenToRoot(doc)))).doc
  let held = stored(first)
  let revision = 1
  let reached = true
  let loads = 0
  let delay = 0
  const saves: Save[] = []
  const answer = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status })
  const tell = (by: string): void => {
    for (const stream of Stream.open) stream.emit('change', { kind: 'updated', revision, by })
  }
  const lands = (doc: ArchDocument): void => {
    held = stored(doc)
    revision += 1
  }
  Stream.open = []
  vi.stubGlobal('EventSource', Stream)
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input)
    if (path === '/api/health') return answer({ name: 'arch3d' })
    if (path === '/api/diagrams/checkout/ui') return answer({})
    if (path !== '/api/diagrams/checkout') return answer({ error: 'Not here.' }, 404)
    if (!reached) throw new TypeError('Failed to fetch')
    if ((init?.method ?? 'GET') === 'GET') {
      loads += 1
      return answer({ document: JSON.parse(serializeDocument(held)) as unknown, revision })
    }
    const headers = (init?.headers ?? {}) as Record<string, string>
    const built = parseDocument(JSON.parse(String(init?.body)))
    const save: Save = { sent: JSON.parse(String(init?.body)) as ArchDocument, status: 200, answer: {} }
    saves.push(save)
    if (headers['If-Match'] !== `"${revision}"`) {
      save.status = 409
      return answer({ error: 'Changed elsewhere.', revision }, 409)
    }
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay))
    if (serializeDocument(flattenToRoot(built.doc)) === serializeDocument(held)) save.answer = { changed: false, warnings: built.warnings }
    else {
      lands(built.doc)
      save.answer = { changed: true, warnings: built.warnings }
      tell(String(sentHeader(headers, 'client')))
    }
    return answer({ revision, ...save.answer })
  })
  return {
    saves,
    loads: () => loads,
    file: () => held,
    agent: (ops, told = true) => {
      lands(applyOps(held, ops).doc)
      const news = (): void => tell('agent')
      if (told) news()
      return news
    },
    otherTab: (change) => {
      const next = structuredClone(held)
      change(next)
      lands(next)
      tell('browser-second.1')
    },
    reached: (is) => {
      reached = is
    },
    slow: (ms) => {
      delay = ms
    },
  }
}

/** The drawing that the file and the tab agree on: a shape and the decisions D1 and D2. */
function checkout(): ArchDocument {
  const doc = createDocument('Checkout')
  doc.id = 'd_checkout'
  doc.layers[0].id = 'l1'
  doc.groundLayerId = 'l1'
  return applyOps(doc, [{ op: 'addShape', id: 'gateway', label: 'LLM gateway' }, { op: 'setDecision', title: 'first' }, { op: 'setDecision', title: 'second' }]).doc
}

/** What "Save" of the Decisions window does with a new decision: the model's own edit, as one step of the tab's history. */
function personRecords(title: string): void {
  useDoc.getState().apply((draft) => void addDecision(draft as ArchDocument, newId('dec'), { title, state: 'decided', about: [] }))
}

const table = (doc: ArchDocument): string => `given ${doc.decisions?.given}: ${decisionsOf(doc).map((record) => `${tagOf(record)} ${record.title}`).join(', ')}`

const AGENT: Op[] = [{ op: 'setDecision', title: 'the agent\'s' }] as Op[]

/** Every sentence that the tab raised, in order, each as often as it was raised: a toast leaves by itself after a while. */
let said: string[] = []
const heard = new Set<number>()
useUI.subscribe((state) => {
  for (const toast of state.toasts) {
    if (heard.has(toast.id)) continue
    heard.add(toast.id)
    said.push(toast.message)
  }
})

/** The sentences that say that a decision has another number now. */
const ofNumbers = (): string[] => said.filter((sentence) => / (is|are) now D/.test(sentence))

/** The tab opened on the file once more: what the next loading shows. */
async function loadedAgain(): Promise<ArchDocument> {
  disconnectFromWorkspace()
  expect(await openWorkspaceDiagram('checkout')).toBe(true)
  return useDoc.getState().doc
}

/** One road on which the two sides meet. */
interface Road {
  /** What the person and the other side do, from the tab's opening on. */
  walk: (server: Workspace) => Promise<void>
  /** The table of decisions then: on the stage, in what the tab sent last, in the file and at the next loading. */
  whole: string
  /** What the tab says of the person's decision. */
  says: string
  /** The drawing's name in the file, where the person gave it another. */
  name?: string
}

const BOTH = 'given 4: D1 first, D2 second, D3 the agent\'s, D4 the person\'s'
const D3_IS_D4 = 'D3 is now D4: another decision took D3 at the same moment.'

const ROADS: Record<string, Road> = {
  'an agent records one, and the news comes while the person\'s is not sent yet': {
    walk: async (server) => {
      personRecords('the person\'s')
      await vi.advanceTimersByTimeAsync(300)
      server.agent(AGENT)
    },
    whole: BOTH,
    says: D3_IS_D4,
  },
  'the agent\'s is on the file before the person saves, the tab\'s save is refused and its work is carried over then': {
    walk: async (server) => {
      const news = server.agent(AGENT, false)
      personRecords('the person\'s')
      await vi.advanceTimersByTimeAsync(700)
      expect(server.saves.map((save) => save.status)).toEqual([409])
      news()
    },
    whole: BOTH,
    says: D3_IS_D4,
  },
  'the server is not reached for a while, and the agent records one meanwhile': {
    walk: async (server) => {
      server.reached(false)
      personRecords('the person\'s')
      await vi.advanceTimersByTimeAsync(20_000)
      expect(useRemote.getState().state).toBe('error')
      server.reached(true)
      server.agent(AGENT)
    },
    whole: BOTH,
    says: D3_IS_D4,
  },
  'the agent records two': {
    walk: async (server) => {
      personRecords('the person\'s')
      await vi.advanceTimersByTimeAsync(300)
      server.agent([{ op: 'setDecision', title: 'one' }, { op: 'setDecision', title: 'two' }] as Op[])
    },
    whole: 'given 5: D1 first, D2 second, D3 one, D4 two, D5 the person\'s',
    says: 'D3 is now D5: another decision took D3 at the same moment.',
  },
  'the agent records one and takes it away again, and its number is not given a second time': {
    walk: async (server) => {
      personRecords('the person\'s')
      await vi.advanceTimersByTimeAsync(300)
      server.agent([{ op: 'setDecision', title: 'given and removed' }, { op: 'removeDecision', decision: 'D3' }] as Op[])
    },
    whole: 'given 4: D1 first, D2 second, D4 the person\'s',
    says: D3_IS_D4,
  },
  'no agent, a second person\'s tab records one': {
    walk: async (server) => {
      personRecords('the person\'s')
      await vi.advanceTimersByTimeAsync(300)
      server.otherTab((doc) => void addDecision(doc, newId('dec'), { title: 'the second person\'s', state: 'decided', about: [] }))
    },
    whole: 'given 4: D1 first, D2 second, D3 the second person\'s, D4 the person\'s',
    says: D3_IS_D4,
  },
  'the person also gave the drawing another name': {
    walk: async (server) => {
      personRecords('the person\'s')
      useDoc.getState().renameDocument('Checkout, second draft')
      await vi.advanceTimersByTimeAsync(300)
      server.agent(AGENT)
    },
    whole: BOTH,
    says: D3_IS_D4,
    name: 'Checkout, second draft',
  },
  'the person recorded two': {
    walk: async (server) => {
      personRecords('the person\'s')
      personRecords('the person\'s second')
      await vi.advanceTimersByTimeAsync(300)
      server.agent(AGENT)
    },
    whole: 'given 5: D1 first, D2 second, D3 the agent\'s, D4 the person\'s, D5 the person\'s second',
    says: 'D3 and D4 are now D4 and D5: another decision took D3 at the same moment.',
  },
}

describe('a person saves a decision in the moment in which another side records one', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    useUI.setState({ toasts: [] })
    said = []
  })

  afterEach(() => {
    disconnectFromWorkspace()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it.each(Object.entries(ROADS))('%s: the person\'s decision takes the next number and reaches the file', async (_road, { walk, whole, name }) => {
    const server = workspace(checkout())
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    await walk(server)
    await vi.advanceTimersByTimeAsync(8000)
    expect(table(useDoc.getState().doc)).toBe(whole)
    const last = server.saves[server.saves.length - 1]
    expect(table(last.sent)).toBe(whole)
    expect(last.answer).toEqual({ changed: true, warnings: [] })
    expect(table(server.file())).toBe(whole)
    expect(server.file().name).toBe(name ?? 'Checkout')
    expect(useRemote.getState().state).toBe('saved')
    expect(useDoc.getState().dirty).toBe(false)
    expect(table(await loadedAgain())).toBe(whole)
  })

  it.each(Object.entries(ROADS))('%s: the tab says once which number the decision has now', async (_road, { walk, says }) => {
    const server = workspace(checkout())
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    await walk(server)
    await vi.advanceTimersByTimeAsync(8000)
    expect(ofNumbers()).toEqual([says])
  })

  it('nothing is said of a number where none changed: the agent moved a shape while the person recorded a decision', async () => {
    const server = workspace(checkout())
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    personRecords('the person\'s')
    await vi.advanceTimersByTimeAsync(300)
    server.agent([{ op: 'updateShape', shape: 'LLM gateway', position: { x: 300, z: 0 } }] as Op[])
    await vi.advanceTimersByTimeAsync(8000)
    expect(table(server.file())).toBe('given 3: D1 first, D2 second, D3 the person\'s')
    expect(server.file().nodes.gateway.position).toEqual({ x: 300, z: 0 })
    expect(ofNumbers()).toEqual([])
    expect(said.filter((sentence) => sentence.includes('highest number'))).toEqual([])
  })

  it.each([
    ['the name that they gave the drawing is kept and reaches the file', true],
    ['where that decision was all that was unsaved, what the tab then sends changes nothing', false],
  ])('both take the last number that a decision can have: the person\'s is not kept and the tab says so; %s', async (_what, renames) => {
    const nearlyAll = checkout()
    nearlyAll.decisions!.given = HIGHEST_NUMBER - 1
    const server = workspace(nearlyAll)
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    personRecords('the person\'s')
    if (renames) useDoc.getState().renameDocument('Checkout, second draft')
    await vi.advanceTimersByTimeAsync(300)
    server.agent(AGENT)
    await vi.advanceTimersByTimeAsync(8000)
    const whole = `given ${HIGHEST_NUMBER}: D1 first, D2 second, D${HIGHEST_NUMBER} the agent's`
    expect(table(useDoc.getState().doc)).toBe(whole)
    expect(said).toContain(takesNoneSays(useDoc.getState().doc))
    expect(ofNumbers()).toEqual([])
    expect(server.saves.map((save) => [table(save.sent), save.answer])).toEqual([[whole, { changed: renames, warnings: [] }]])
    expect(server.file().name).toBe(renames ? 'Checkout, second draft' : 'Checkout')
    expect(useRemote.getState().state).toBe('saved')
    expect(table(await loadedAgain())).toBe(whole)
  })
})

describe('a save of the tab\'s that the workspace\'s reader left something out of', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    useUI.setState({ toasts: [] })
    said = []
  })

  afterEach(() => {
    disconnectFromWorkspace()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  const LEFT_OUT = 'Diagram: Left out 1 decision that had no title, id or number of its own.'
  const SAID = `Saved. 1 problem was repaired: ${LEFT_OUT}`
  const SOUND = 'given 2: D1 first, D2 second'

  /** The stage comes to hold a second record of the number 2, as nothing of the app lays one: the file's reader keeps one record of a number. */
  function aSecondD2(): void {
    useDoc.getState().apply((draft) => void draft.decisions!.records.push({ id: 'dec_twice', number: 2, title: 'a second D2', state: 'decided', about: [] }))
  }

  it('a save that then changes nothing: the tab says what was left out, in the form of a file\'s opening, and the stage takes what the file holds', async () => {
    const server = workspace(checkout())
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    aSecondD2()
    const sent = useDoc.getState().doc
    await vi.advanceTimersByTimeAsync(8000)
    expect(server.saves.map((save) => save.answer)).toEqual([{ changed: false, warnings: [LEFT_OUT] }])
    expect(said).toEqual([SAID])
    expect(table(useDoc.getState().doc)).toBe(SOUND)
    expect([useRemote.getState().state, useDoc.getState().dirty]).toEqual(['saved', false])
    // The person's own version is one Undo away.
    useDoc.getState().undo()
    expect(useDoc.getState().doc).toBe(sent)
  })

  it('a save that changes something else: that is in the file, and the stage takes what the file holds', async () => {
    const server = workspace(checkout())
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    aSecondD2()
    useDoc.getState().renameDocument('Checkout, second draft')
    await vi.advanceTimersByTimeAsync(8000)
    expect(server.saves.map((save) => save.answer)).toEqual([{ changed: true, warnings: [LEFT_OUT] }])
    expect(said).toEqual([SAID])
    expect([table(useDoc.getState().doc), useDoc.getState().doc.name]).toEqual([SOUND, 'Checkout, second draft'])
    expect([table(server.file()), server.file().name]).toEqual([SOUND, 'Checkout, second draft'])
    expect([useRemote.getState().state, useDoc.getState().dirty]).toEqual(['saved', false])
  })

  it('what the person did while the save was on its way is carried over onto what the file holds, and sent', async () => {
    const server = workspace(checkout())
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    server.slow(1000)
    aSecondD2()
    await vi.advanceTimersByTimeAsync(900)
    useDoc.getState().renameDocument('Checkout, second draft')
    await vi.advanceTimersByTimeAsync(8000)
    expect(server.saves.map((save) => save.answer)).toEqual([{ changed: false, warnings: [LEFT_OUT] }, { changed: true, warnings: [] }])
    expect(said).toEqual([SAID])
    expect([table(useDoc.getState().doc), useDoc.getState().doc.name]).toEqual([SOUND, 'Checkout, second draft'])
    expect([table(server.file()), server.file().name]).toEqual([SOUND, 'Checkout, second draft'])
    expect([useRemote.getState().state, useDoc.getState().dirty]).toEqual(['saved', false])
  })

  it('of several sentences the tab says how many and the first', async () => {
    workspace(checkout())
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    useDoc.getState().apply((draft) => {
      draft.decisions!.records[0].state = 'replaced'
      draft.decisions!.records[0].replacedBy = 'dec_nobody'
    })
    aSecondD2()
    await vi.advanceTimersByTimeAsync(8000)
    expect(said).toEqual([`Saved. 2 problems were repaired. The first: ${LEFT_OUT}`])
  })

  it('nothing is said and nothing is taken where the answer carries no sentence', async () => {
    const server = workspace(checkout())
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    personRecords('the person\'s')
    const sent = useDoc.getState().doc
    await vi.advanceTimersByTimeAsync(8000)
    expect(server.saves.map((save) => save.answer)).toEqual([{ changed: true, warnings: [] }])
    expect(said).toEqual([])
    expect(useDoc.getState().doc).toBe(sent)
    expect(server.loads()).toBe(1)
    expect([useRemote.getState().state, useDoc.getState().dirty]).toEqual(['saved', false])
  })
})
