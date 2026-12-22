// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'

// The stage says whether it still moves and what waits at the playhead (src/factory/stage.ts, tested there). A
// test may say both itself, to hold what the tab's report does with them; left alone they are the stage's own.
const stage = vi.hoisted(() => ({ moving: false, says: undefined as string | null | undefined }))
vi.mock('../factory/stage', async (original) => {
  const real = await original<typeof import('../factory/stage')>()
  return {
    ...real,
    playbackIsAnimating: () => stage.moving || real.playbackIsAnimating(),
    stageWaits: () => (stage.says === undefined ? real.stageWaits() : { any: stage.says !== null, causes: [], shown: null, says: stage.says }),
  }
})

import { applyOps } from '../api/ops'
import { takenBackHearers } from '../commands/context'
import { registerSlides, slidesNow } from '../commands/slides'
import { dataUrl } from '../files/base64'
import { FILE_LIMITS } from '../files/limits'
import { entry, factsOf } from '../files/table'
import type { FileTable } from '../files/table'
import { namedTableOf } from '../files/tableTestkit'
import { createDocument, createNode } from '../model/defaults'
import { flattenToRoot } from '../model/diagrams'
import { fileNamesRead } from '../model/fileEnds'
import { asDrawn, sameDrawing, stageGapsOf, withStageGaps } from '../model/stageGaps'
import { storeys } from '../model/testing/drawing'
import type { ArchDocument } from '../model/types'
import { serializeDocument } from '../model/validate'
import { NAME, TECH } from '../name.mjs'
import { AT_REVIEWER } from '../factory/bottleneck/testkit'
import { summarize } from '../factory/engine'
import { openScenario, useRun } from '../factory/runStore'
import { play } from '../record/player'
import type { Take } from '../record/take'
import { useTake } from '../record/takeSession'
import { groundOf } from '../factory/waits'
import type { TriedRun } from '../factory/waits'
import { lineAtReviewer } from '../factory/waits/testkit'
import { isHeldByWorkspace } from '../persistence/replace'
import { previewHeld, useDoc } from '../store/docStore'
import { setBreakpoints } from '../store/runDebug'
import { useUI } from '../store/uiStore'
import { keeping } from '../ui/chrome/keeping'
import { keepingFacts } from '../ui/chrome/useKeeping'
import { useRemote } from './status'
import { agentTurnEnded, disconnectFromWorkspace, openWorkspaceDiagram, sayNothingOf } from './sync'
import { Stream, workspace } from './testkit'
import { currentViewState } from './uiActions'

/** A workspace diagram with a shape that has a diagram inside it. */
function workspaceDiagram(): ArchDocument {
  const doc = createDocument('Checkout')
  doc.id = 'd_checkout'
  doc.layers[0].id = 'l1'
  doc.groundLayerId = 'l1'
  return applyOps(doc, [
    { op: 'addShape', kind: 'roundedBox', label: 'Planner', position: { x: 0, z: 0 } },
    { op: 'addShape', kind: 'roundedBox', label: 'Orders', position: { x: 300, z: 0 } },
    { op: 'createSubDiagram', shape: 'Planner', name: 'Inside planner' },
    { op: 'addShape', kind: 'box', label: 'Think', diagram: 'g1', position: { x: 0, z: 0 } },
  ]).doc
}

interface FakeServer {
  /** What was saved to the diagram, in order. */
  saved: string[]
  /** Someone else (an agent) changes the diagram: the file holds `next` from now on, and the tabs are told. */
  change: (next: ArchDocument) => void
  /** As `change`, but the tabs are told only when the function this returns is called: the news is on its way. */
  changeUntold: (next: ArchDocument) => () => void
  /**
   * From now on a save is answered with this status instead of being taken, and with `sentence` as what the
   * workspace says of it (null: an answer with no body). 0: saves are taken again.
   */
  refuse: (status: number, sentence?: string | null) => void
  /** How many saves were answered with a refusal. */
  refusals: () => number
  /** Whether a server answers for the diagram at all: where none does, a save ends as a request that got no answer. */
  reached: (is: boolean) => void
  /** From now on a save takes this long to be answered. */
  slow: (ms: number) => void
  /** The revision each save named as the one it was made on (`If-Match`), in order. */
  madeOn: string[]
  /** Who each save said it is from, in the header of each word that is read, today's first: in order. */
  saidBy: string[][]
}

/** A stand-in for the Superglass server that holds one diagram, "checkout", and remembers what was saved to it. */
function fakeServer(doc: ArchDocument): FakeServer {
  const saved: string[] = []
  let held = doc
  let revision = 1
  let refused = 0
  let refusedWith: string | null = null
  let refusals = 0
  let reached = true
  let delay = 0
  const madeOn: string[] = []
  const saidBy: string[][] = []
  const answer = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status })
  Stream.open = []
  vi.stubGlobal('EventSource', Stream)
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input)
    const method = init?.method ?? 'GET'
    if (path === '/api/health') return answer({ name: 'arch3d' })
    if (path === '/api/diagrams/checkout' && !reached) throw new TypeError('Failed to fetch')
    if (path === '/api/diagrams/checkout' && method === 'GET') return answer({ document: JSON.parse(serializeDocument(held)) as unknown, revision })
    if (path === '/api/diagrams/checkout' && method === 'PUT') {
      if (refused) {
        refusals += 1
        return refusedWith === null ? new Response(null, { status: refused }) : answer({ error: refusedWith }, refused)
      }
      const body = String(init?.body)
      const headers = (init?.headers ?? {}) as Record<string, string>
      madeOn.push(headers['If-Match'])
      saidBy.push(TECH.header.read.map((head) => headers[`${head}client`]))
      if (delay) await new Promise((resolve) => setTimeout(resolve, delay))
      saved.push(body)
      revision += 1
      return answer({ revision })
    }
    if (path === '/api/diagrams/checkout/ui') return answer({})
    return answer({ error: 'Not here.' }, 404)
  })
  const changeUntold = (next: ArchDocument): (() => void) => {
    held = next
    revision += 1
    const news = { kind: 'updated', revision, by: 'agent' }
    return () => {
      for (const stream of Stream.open) stream.emit('change', news)
    }
  }
  return {
    saved,
    change: (next) => changeUntold(next)(),
    changeUntold,
    refuse: (status, sentence = 'Changed elsewhere.') => {
      refused = status
      refusedWith = sentence
    },
    refusals: () => refusals,
    reached: (is) => {
      reached = is
    },
    slow: (ms) => {
      delay = ms
    },
    madeOn,
    saidBy,
  }
}

/** A saved diagram as it was sent. */
function sent(body: string): ArchDocument {
  return JSON.parse(body) as ArchDocument
}

function toasts(): string[] {
  return useUI.getState().toasts.map((toast) => toast.message)
}

/** Every sentence that the tab raised, in order, each as often as it was raised: a message leaves the store by itself after a while. */
const said: string[] = []
const heard = new Set<number>()
useUI.subscribe((state) => {
  for (const toast of state.toasts) {
    if (heard.has(toast.id)) continue
    heard.add(toast.id)
    said.push(toast.message)
  }
})

/** No message is up and none was said: how every row begins, and each round of a row that opens the diagram anew. */
function nothingSaid(): void {
  useUI.setState({ toasts: [] })
  said.length = 0
}

/** The words of every message that the app takes back from here to the row's end, in order, as the parts of the page that show messages hear them. */
function takenBack(): string[] {
  const told: string[] = []
  const hear = (message: string): void => void told.push(message)
  takenBackHearers.add(hear)
  onTestFinished(() => void takenBackHearers.delete(hear))
  return told
}

/** What the workspace answers a save of a diagram that has two files there, as the workspace words it. */
const TWO_FILES = `"checkout" has 2 files in the workspace, ${fileNamesRead('drawing', 'checkout').join(' and ')}: rename all but one, and each is then a diagram of its own.`

/** What the tab says of a save that got no answer, or that failed on the server. */
const KEEPS_TRYING = `This diagram could not be saved to the workspace. ${NAME.display} keeps trying; check that the server is still running.`

/** What the tab says of a save that the workspace refused in the sentence `sentence`. */
const refusedSays = (sentence: string): string => `This diagram could not be saved to the workspace. ${sentence}`

/** The clock of a linked tab: a change is sent after a rest of 0.6 seconds, and a save that failed again after three seconds. */
const FIRST_SAVE_MS = 700
const NEXT_TRY_MS = 3000

describe('a tab linked to a workspace diagram', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    nothingSaid()
  })

  afterEach(() => {
    disconnectFromWorkspace()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('saves an edit of the diagram back to its file', async () => {
    const server = fakeServer(workspaceDiagram())
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    expect(useRemote.getState().documentId).toBe('checkout')

    useDoc.getState().renameDocument('Checkout, second draft')
    await vi.advanceTimersByTimeAsync(2000)

    expect(server.saved).toHaveLength(1)
    expect((JSON.parse(server.saved[0]) as { name: string }).name).toBe('Checkout, second draft')
    expect(useRemote.getState().state).toBe('saved')
  })

  it('a save says the tab’s name in the header of every word', async () => {
    const server = fakeServer(workspaceDiagram())
    expect(await openWorkspaceDiagram('checkout')).toBe(true)

    useDoc.getState().renameDocument('Checkout, second draft')
    await vi.advanceTimersByTimeAsync(2000)

    const name = server.saidBy[0]?.[0]
    expect(name).toEqual(expect.stringMatching(/\S/))
    expect(server.saidBy).toEqual([TECH.header.read.map(() => name)])
  })

  it('lets go of the file when a new diagram is started, also while the diagram inside a shape is open', async () => {
    for (const inside of [false, true]) {
      const server = fakeServer(workspaceDiagram())
      useUI.setState({ toasts: [] })
      expect(await openWorkspaceDiagram('checkout')).toBe(true)
      if (inside) expect(useDoc.getState().enterDiagram('n1')).toBe(true)

      // What "New diagram", "Open" and an example do: a different document, on its main diagram.
      useDoc.getState().setDocument(createDocument('Something else'))
      expect(useRemote.getState().documentId).toBeNull()
      expect(toasts().some((message) => message.includes('no longer linked to "checkout"'))).toBe(true)

      // Drawing on the new diagram must not reach the workspace file.
      useDoc.getState().renameDocument('A different drawing')
      await vi.advanceTimersByTimeAsync(2000)
      expect(server.saved).toEqual([])
      disconnectFromWorkspace()
    }
  })

  it('says nothing of the link it lets go where the diagram that leaves keeps its place in the app (a tab of its own), and says it of any other', async () => {
    for (const keepsItsTab of [true, false]) {
      fakeServer(workspaceDiagram())
      useUI.setState({ toasts: [] })
      expect(await openWorkspaceDiagram('checkout')).toBe(true)
      const linked = useDoc.getState().doc.id
      sayNothingOf((documentId) => keepsItsTab && documentId === linked)
      useDoc.getState().setDocument(createDocument('Beside it'))
      expect(useRemote.getState().documentId).toBeNull()
      expect(toasts().filter((message) => message.includes('no longer linked'))).toHaveLength(keepsItsTab ? 0 : 1)
      sayNothingOf(null)
      disconnectFromWorkspace()
    }
  })

  it('never writes a different diagram over the file, however it came to be on the stage', async () => {
    const server = fakeServer(workspaceDiagram())
    expect(await openWorkspaceDiagram('checkout')).toBe(true)

    // A different document that arrives with unsaved changes and a history of its own.
    const other = createDocument('Something else')
    useDoc.setState((s) => ({ doc: other, past: [createDocument('Its earlier version')], dirty: true, revision: s.revision + 1 }))
    await vi.advanceTimersByTimeAsync(2000)

    expect(server.saved).toEqual([])
    expect(useRemote.getState().documentId).toBeNull()
    expect(toasts().some((message) => message.includes('no longer linked to "checkout"'))).toBe(true)
  })

  it('sends an edit that was still waiting before it lets go of the file for a new diagram', async () => {
    const server = fakeServer(workspaceDiagram())
    expect(await openWorkspaceDiagram('checkout')).toBe(true)

    // An edit, and "New diagram" before things had been quiet for long enough to send it.
    useDoc.getState().renameDocument('Edited a moment before New')
    useDoc.getState().setDocument(createDocument('Something else'))
    expect(useRemote.getState().documentId).toBeNull()
    await vi.advanceTimersByTimeAsync(2000)
    expect(server.saved.map((body) => sent(body).name)).toEqual(['Edited a moment before New'])

    // Once, and nothing of the new diagram after it; the tab does not come to look linked again either.
    useDoc.getState().renameDocument('A different drawing')
    await vi.advanceTimersByTimeAsync(2000)
    expect(server.saved).toHaveLength(1)
    expect(useRemote.getState().documentId).toBeNull()
    expect(toasts().filter((message) => message.includes('no longer linked'))).toHaveLength(1)
    expect(toasts().some((message) => message.includes('was not saved'))).toBe(false)
  })

  it('sends that last edit after a save that was under way, on the revision that save made', async () => {
    const server = fakeServer(workspaceDiagram())
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    server.slow(300)

    useDoc.getState().renameDocument('First edit')
    await vi.advanceTimersByTimeAsync(700)
    // The first edit is on its way and not answered yet; a second one, and "New diagram" at once.
    expect(server.madeOn).toEqual(['"1"'])
    expect(server.saved).toEqual([])
    useDoc.getState().renameDocument('Second edit')
    useDoc.getState().setDocument(createDocument('Something else'))
    await vi.advanceTimersByTimeAsync(2000)

    expect(server.saved.map((body) => sent(body).name)).toEqual(['First edit', 'Second edit'])
    expect(server.madeOn).toEqual(['"1"', '"2"'])
    expect(useRemote.getState().documentId).toBeNull()
    expect(toasts().filter((message) => message.includes('no longer linked'))).toHaveLength(1)
    expect(toasts().some((message) => message.includes('was not saved'))).toBe(false)
  })

  it('says so when that last edit could not be saved', async () => {
    const server = fakeServer(workspaceDiagram())
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    server.refuse(409)
    const failures = vi.spyOn(console, 'error').mockImplementation(() => {})

    useDoc.getState().renameDocument('Edited a moment before New')
    useDoc.getState().setDocument(createDocument('Something else'))
    await vi.advanceTimersByTimeAsync(2000)

    expect(server.saved).toEqual([])
    expect(toasts().some((message) => message.includes('Your last change to "checkout" was not saved to the workspace'))).toBe(true)
    expect(useRemote.getState().documentId).toBeNull()
    failures.mockRestore()
  })

  it('says of a save that no server answered, and of one that failed on the server (500), that the app keeps trying and to check that the server runs: the sentence to the letter', async () => {
    const failures = vi.spyOn(console, 'error').mockImplementation(() => {})
    const noAnswer = (server: FakeServer): void => server.reached(false)
    const failsOnTheServer = (server: FakeServer): void => server.refuse(500, 'Something went wrong on the server: the disk is full')
    for (const fails of [noAnswer, failsOnTheServer]) {
      const server = fakeServer(workspaceDiagram())
      nothingSaid()
      expect(await openWorkspaceDiagram('checkout')).toBe(true)
      fails(server)

      useDoc.getState().renameDocument('Not saved yet')
      await vi.advanceTimersByTimeAsync(FIRST_SAVE_MS)

      expect(said).toEqual([KEEPS_TRYING])
      expect(useRemote.getState().state).toBe('error')
      disconnectFromWorkspace()
    }
    failures.mockRestore()
  })

  it('sends a refused save again every three seconds, and is saved with no further word once the workspace takes it', async () => {
    const server = fakeServer(workspaceDiagram())
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    server.refuse(422, TWO_FILES)
    const failures = vi.spyOn(console, 'error').mockImplementation(() => {})

    useDoc.getState().renameDocument('Refused for a while')
    await vi.advanceTimersByTimeAsync(FIRST_SAVE_MS)
    expect(server.refusals()).toBe(1)
    await vi.advanceTimersByTimeAsync(NEXT_TRY_MS)
    expect(server.refusals()).toBe(2)
    await vi.advanceTimersByTimeAsync(NEXT_TRY_MS)
    expect(server.refusals()).toBe(3)
    expect(said).toHaveLength(1)

    server.refuse(0)
    await vi.advanceTimersByTimeAsync(NEXT_TRY_MS)
    expect(server.saved.map((body) => sent(body).name)).toEqual(['Refused for a while'])
    expect(useRemote.getState().state).toBe('saved')
    expect(said).toHaveLength(1)
    failures.mockRestore()
  })

  it('says the workspace’s own sentence where the workspace refuses a save: that the diagram could not be saved, then the sentence, with no word of the tab’s own of trying or of looking at the server; where the answer carries no sentence, the status that it carries', async () => {
    const failures = vi.spyOn(console, 'error').mockImplementation(() => {})
    for (const [status, sentence, says] of [
      [422, TWO_FILES, TWO_FILES],
      [413, null, 'The server answered 413.'],
    ] as const) {
      const server = fakeServer(workspaceDiagram())
      nothingSaid()
      expect(await openWorkspaceDiagram('checkout')).toBe(true)
      server.refuse(status, sentence)

      useDoc.getState().renameDocument('Refused')
      await vi.advanceTimersByTimeAsync(FIRST_SAVE_MS)

      expect(said).toEqual([refusedSays(says)])
      disconnectFromWorkspace()
    }
    failures.mockRestore()
  })

  it('keeps the workspace’s sentence where the tab stands, and the words of where the diagram is kept say it; a save that goes through, a save that no server answers and a tab that lets go drop it; while another diagram is asked for it is away, and it is back where that diagram cannot be opened', async () => {
    const server = fakeServer(workspaceDiagram())
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    const failures = vi.spyOn(console, 'error').mockImplementation(() => {})
    const detail = (): string => keeping(keepingFacts()).detail
    const refusedDetail = `Your latest changes are not in the workspace. ${TWO_FILES} Save it to a file to be safe.`
    const refusedNow = { documentId: 'checkout', state: 'error', refused: TWO_FILES }

    server.refuse(422, TWO_FILES)
    useDoc.getState().renameDocument('Refused')
    await vi.advanceTimersByTimeAsync(FIRST_SAVE_MS)
    expect(useRemote.getState()).toMatchObject(refusedNow)
    expect(detail()).toBe(refusedDetail)

    // Another diagram is asked for, which the workspace does not have.
    const whileAsked: Array<string | null> = []
    const stop = useRemote.subscribe((now) => {
      if (now.documentId === 'another') whileAsked.push(now.refused)
    })
    expect(await openWorkspaceDiagram('another')).toBe(false)
    stop()
    expect(whileAsked).toEqual([null])
    expect(useRemote.getState()).toMatchObject(refusedNow)
    expect(detail()).toBe(refusedDetail)

    // A save that no server answers.
    server.reached(false)
    await vi.advanceTimersByTimeAsync(NEXT_TRY_MS)
    expect(useRemote.getState()).toMatchObject({ state: 'error', refused: null })
    expect(detail()).toBe(`Your latest changes did not reach the local ${NAME.display} server. It will be tried again. Save it to a file to be safe.`)

    // Refused again, and then a save that goes through.
    server.reached(true)
    await vi.advanceTimersByTimeAsync(NEXT_TRY_MS)
    expect(useRemote.getState()).toMatchObject(refusedNow)
    server.refuse(0)
    await vi.advanceTimersByTimeAsync(NEXT_TRY_MS)
    expect(useRemote.getState()).toMatchObject({ state: 'saved', refused: null })

    // Refused once more, and the tab lets go of the diagram.
    server.refuse(422, TWO_FILES)
    useDoc.getState().renameDocument('Refused again')
    await vi.advanceTimersByTimeAsync(FIRST_SAVE_MS)
    expect(useRemote.getState()).toMatchObject(refusedNow)
    useDoc.getState().setDocument(createDocument('Something else'))
    expect(useRemote.getState()).toMatchObject({ documentId: null, state: 'idle', refused: null })
    failures.mockRestore()
  })

  it('says a refusal that follows a save which no server answered, and the trying that follows a refusal: each sentence once for as long as it stands', async () => {
    const server = fakeServer(workspaceDiagram())
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    const failures = vi.spyOn(console, 'error').mockImplementation(() => {})

    server.reached(false)
    useDoc.getState().renameDocument('Not sent yet')
    await vi.advanceTimersByTimeAsync(FIRST_SAVE_MS + 2 * NEXT_TRY_MS)
    expect(said).toEqual([KEEPS_TRYING])

    server.reached(true)
    server.refuse(422, TWO_FILES)
    await vi.advanceTimersByTimeAsync(2 * NEXT_TRY_MS)
    expect(server.refusals()).toBe(2)
    expect(said).toEqual([KEEPS_TRYING, refusedSays(TWO_FILES)])

    server.reached(false)
    await vi.advanceTimersByTimeAsync(2 * NEXT_TRY_MS)
    expect(said).toEqual([KEEPS_TRYING, refusedSays(TWO_FILES), KEEPS_TRYING])
    failures.mockRestore()
  })

  it('leaves the words of where the diagram is kept as they are while a refused save is sent again by the clock: no word of saving until a save goes through or the person changes the drawing', async () => {
    const server = fakeServer(workspaceDiagram())
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    const failures = vi.spyOn(console, 'error').mockImplementation(() => {})
    /** Each state that the store was given after another one, in order. */
    const given: string[] = []
    const stop = useRemote.subscribe((now, before) => {
      if (now.state !== before.state) given.push(now.state)
    })

    server.refuse(422, TWO_FILES)
    useDoc.getState().renameDocument('Refused')
    await vi.advanceTimersByTimeAsync(FIRST_SAVE_MS)
    expect(given.splice(0)).toEqual(['unsaved', 'saving', 'error'])

    await vi.advanceTimersByTimeAsync(3 * NEXT_TRY_MS)
    expect(server.refusals()).toBe(4)
    expect(given.splice(0)).toEqual([])

    // The person changes the drawing: it is sent as any change is.
    useDoc.getState().renameDocument('Changed while it was refused')
    await vi.advanceTimersByTimeAsync(FIRST_SAVE_MS)
    expect(server.refusals()).toBe(5)
    expect(given.splice(0)).toEqual(['unsaved', 'saving', 'error'])

    // The workspace takes the next try by the clock.
    server.refuse(0)
    await vi.advanceTimersByTimeAsync(NEXT_TRY_MS)
    expect(given.splice(0)).toEqual(['saved'])
    stop()
    failures.mockRestore()
  })

  it('takes back what it said of a save that failed, and of one that the workspace refused, once a save of the diagram has gone through, a moment later and a minute later: the store holds the sentence no more, whoever shows a message is told its words once, and another error that was said meanwhile is left', async () => {
    const failures = vi.spyOn(console, 'error').mockImplementation(() => {})
    const told = takenBack()
    const another = 'Something else went wrong meanwhile.'
    const noAnswer = { says: KEEPS_TRYING, begins: (server: FakeServer) => server.reached(false), ends: (server: FakeServer) => server.reached(true) }
    const refusal = { says: refusedSays(TWO_FILES), begins: (server: FakeServer) => server.refuse(422, TWO_FILES), ends: (server: FakeServer) => server.refuse(0) }
    for (const failure of [noAnswer, refusal]) {
      // At the tab's next try the store still holds both messages. A minute later it has let go of both, and only a screen may still show them.
      for (const storeHolds of [true, false]) {
        const server = fakeServer(workspaceDiagram())
        nothingSaid()
        expect(await openWorkspaceDiagram('checkout')).toBe(true)
        failure.begins(server)
        useDoc.getState().renameDocument('Not saved yet')
        await vi.advanceTimersByTimeAsync(FIRST_SAVE_MS)
        useUI.getState().toast(another, 'error')
        if (!storeHolds) await vi.advanceTimersByTimeAsync(60_000)
        expect(toasts()).toEqual(storeHolds ? [failure.says, another] : [])

        failure.ends(server)
        await vi.advanceTimersByTimeAsync(NEXT_TRY_MS)
        expect(useRemote.getState().state).toBe('saved')
        expect(toasts()).toEqual(storeHolds ? [another] : [])
        expect(told.splice(0)).toEqual([failure.says])
        disconnectFromWorkspace()
      }
    }
    failures.mockRestore()
  })

  it('takes back both sentences where a refusal followed a save that no server answered: each once, the earlier one first', async () => {
    const server = fakeServer(workspaceDiagram())
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    const failures = vi.spyOn(console, 'error').mockImplementation(() => {})
    const told = takenBack()

    server.reached(false)
    useDoc.getState().renameDocument('Not sent yet')
    await vi.advanceTimersByTimeAsync(FIRST_SAVE_MS)
    server.reached(true)
    server.refuse(422, TWO_FILES)
    await vi.advanceTimersByTimeAsync(NEXT_TRY_MS)
    expect(said).toEqual([KEEPS_TRYING, refusedSays(TWO_FILES)])
    expect(told).toEqual([])

    server.refuse(0)
    await vi.advanceTimersByTimeAsync(NEXT_TRY_MS)
    expect(useRemote.getState().state).toBe('saved')
    expect(told).toEqual([KEEPS_TRYING, refusedSays(TWO_FILES)])
    expect(toasts()).toEqual([])
    failures.mockRestore()
  })

  it('takes it back where nothing is left to send: the person took the change back, the tab says that the diagram is saved though no save went through, and the same failure after that is said anew', async () => {
    const server = fakeServer(workspaceDiagram())
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    const failures = vi.spyOn(console, 'error').mockImplementation(() => {})
    const told = takenBack()
    const refused = refusedSays(TWO_FILES)

    server.refuse(422, TWO_FILES)
    useDoc.getState().renameDocument('Refused')
    await vi.advanceTimersByTimeAsync(FIRST_SAVE_MS)
    expect(toasts()).toEqual([refused])

    useDoc.getState().undo()
    await vi.advanceTimersByTimeAsync(FIRST_SAVE_MS)
    expect(useRemote.getState().state).toBe('saved')
    expect(toasts()).toEqual([])
    expect(told).toEqual([refused])

    useDoc.getState().renameDocument('Refused')
    await vi.advanceTimersByTimeAsync(FIRST_SAVE_MS)
    expect(useRemote.getState().state).toBe('error')
    expect(server.saved).toEqual([])
    expect(said).toEqual([refused, refused])
    failures.mockRestore()
  })

  it('saves Undo and Redo that also bring back the diagram that was open at the time', async () => {
    const server = fakeServer(workspaceDiagram())
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    const inner = (body: string): string[] => Object.values(sent(body).diagrams?.g1.nodes ?? {}).map((node) => node.label)

    // Looking inside a shape and coming back out is not an edit.
    expect(useDoc.getState().enterDiagram('n1')).toBe(true)
    useDoc.getState().exitDiagram()
    await vi.advanceTimersByTimeAsync(2000)
    expect(server.saved).toEqual([])
    expect(useRemote.getState().state).toBe('saved')

    // An edit inside the shape, sent; then back out to the main diagram.
    useDoc.getState().enterDiagram('n1')
    const think = Object.values(useDoc.getState().doc.nodes).find((node) => node.label === 'Think')
    useDoc.getState().updateNode(think?.id ?? '', { label: 'Think twice' })
    await vi.advanceTimersByTimeAsync(2000)
    expect(server.saved.map(inner)).toEqual([['Think twice']])
    useDoc.getState().exitDiagram()
    expect(useDoc.getState().doc.openDiagramId ?? null).toBeNull()

    // Undo from the main diagram takes the edit back and the stage back inside the shape: the file follows.
    useDoc.getState().undo()
    expect(useDoc.getState().doc.openDiagramId).toBe('g1')
    expect(useRemote.getState().state).toBe('unsaved')
    await vi.advanceTimersByTimeAsync(2000)
    expect(server.saved.map(inner)).toEqual([['Think twice'], ['Think']])
    expect(useRemote.getState().state).toBe('saved')

    // And Redo, which goes back out to the main diagram with the edit.
    useDoc.getState().redo()
    expect(useDoc.getState().doc.openDiagramId ?? null).toBeNull()
    await vi.advanceTimersByTimeAsync(2000)
    expect(server.saved.map(inner)).toEqual([['Think twice'], ['Think'], ['Think twice']])
    expect(useRemote.getState().state).toBe('saved')
  })
})

describe('shapes on their way after an agent moved them', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    useUI.setState({ toasts: [] })
  })

  afterEach(() => {
    disconnectFromWorkspace()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  /** Opens the diagram, lets an agent move Orders from 300 to 900 and stops a quarter of the way there. */
  async function midGlide(before: ArchDocument, server: FakeServer): Promise<void> {
    server.change(applyOps(before, [{ op: 'updateShape', shape: 'Orders', position: { x: 900, z: 0 } }]).doc)
    await vi.advanceTimersByTimeAsync(100)
    const x = useDoc.getState().doc.nodes.n2.position.x
    expect(x).toBeGreaterThan(300)
    expect(x).toBeLessThan(900)
  }

  it('stand in a diagram that cannot be written in place, on their way and where they arrive', async () => {
    const before = workspaceDiagram()
    const server = fakeServer(before)
    expect(await openWorkspaceDiagram('checkout')).toBe(true)

    await midGlide(before, server)
    const onTheWay = useDoc.getState().doc
    expect(Object.isFrozen(onTheWay.nodes)).toBe(true)
    expect(Object.isFrozen(onTheWay.nodes.n2.position)).toBe(true)

    await vi.advanceTimersByTimeAsync(2000)
    const arrived = useDoc.getState().doc
    expect(arrived.nodes.n2.position).toEqual({ x: 900, z: 0 })
    expect(Object.isFrozen(arrived)).toBe(true)
    expect(Object.isFrozen(arrived.nodes)).toBe(true)
  })

  it('are sent where they were going when the tab goes away with an edit still to be sent', async () => {
    const before = workspaceDiagram()
    const server = fakeServer(before)
    expect(await openWorkspaceDiagram('checkout')).toBe(true)

    // The person renamed the diagram a moment ago; before that is sent, an agent moves a shape.
    useDoc.getState().renameDocument('Renamed, not sent yet')
    await midGlide(before, server)
    expect(server.saved).toEqual([])

    window.dispatchEvent(new Event('pagehide'))
    await vi.advanceTimersByTimeAsync(0)
    expect(server.saved).toHaveLength(1)
    expect(sent(server.saved[0]).name).toBe('Renamed, not sent yet')
    expect(sent(server.saved[0]).nodes.n2.position).toEqual({ x: 900, z: 0 })
    expect(useDoc.getState().doc.nodes.n2.position).toEqual({ x: 900, z: 0 })
    await vi.advanceTimersByTimeAsync(2000)
    expect(server.saved).toHaveLength(1)
  })

  it('arrive when the very shape is renamed on its way without a press, on the stage, in the history and in the file', async () => {
    const before = workspaceDiagram()
    const server = fakeServer(before)
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    await midGlide(before, server)

    // What a name typed on the stage does when Enter ends it: the text kept so far is put back without an undo
    // step, then the name is written as one. Enter in a text field is not a press that lands the shapes.
    useDoc.getState().apply(
      (d) => {
        d.nodes.n2.label = 'Ord'
      },
      { history: false },
    )
    useDoc.getState().updateNode('n2', { label: 'Orders DB' })
    await vi.advanceTimersByTimeAsync(2000)

    const { doc, past } = useDoc.getState()
    expect(doc.nodes.n2).toMatchObject({ label: 'Orders DB', position: { x: 900, z: 0 } })
    expect(past.map((step) => `${step.nodes.n2.label} at ${step.nodes.n2.position.x}`)).toEqual(['Orders at 300', 'Ord at 900'])
    expect(server.saved).toHaveLength(1)
    expect(sent(server.saved[0]).nodes.n2).toMatchObject({ label: 'Orders DB', position: { x: 900, z: 0 } })
    expect(useRemote.getState().state).toBe('saved')
  })

  it('arrive underneath when the diagram inside a shape opens meanwhile (an agent opened it: not a press)', async () => {
    const before = workspaceDiagram()
    const server = fakeServer(before)
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    await midGlide(before, server)

    expect(useDoc.getState().enterDiagram('n1')).toBe(true)
    await vi.advanceTimersByTimeAsync(2000)
    expect(useDoc.getState().doc.openDiagramId).toBe('g1')
    expect(flattenToRoot(useDoc.getState().doc).nodes.n2.position).toEqual({ x: 900, z: 0 })

    // The person's next edit, inside: the main diagram goes to the file as the agent left it.
    const think = Object.values(useDoc.getState().doc.nodes).find((node) => node.label === 'Think')
    useDoc.getState().updateNode(think?.id ?? '', { label: 'Think twice' })
    await vi.advanceTimersByTimeAsync(2000)
    expect(server.saved.length).toBeGreaterThan(0)
    expect(server.saved.map((body) => sent(body).nodes.n2.position.x)).toEqual(server.saved.map(() => 900))
    useDoc.getState().exitDiagram()
    expect(useDoc.getState().doc.nodes.n2.position).toEqual({ x: 900, z: 0 })
  })
})

describe('a preview that a drag only shows, in a linked tab', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    useUI.setState({ toasts: [] })
  })

  afterEach(() => {
    useDoc.getState().cancel()
    previewHeld(false)
    disconnectFromWorkspace()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  /** A linked tab with a rename that is not sent yet, as a person leaves it a moment before a drag. */
  async function renamedAndLinked(): Promise<{ before: ArchDocument; server: FakeServer }> {
    const before = workspaceDiagram()
    const server = fakeServer(before)
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    useDoc.getState().renameDocument('Renamed, not sent yet')
    return { before, server }
  }

  it('is not sent when the page is left while it stands: what the person changed before it is; and it is sent once its release kept it', async () => {
    const { before, server } = await renamedAndLinked()
    const store = useDoc.getState()
    store.begin()
    previewHeld(true)
    store.updateNode('n2', { position: { x: 900 } })

    window.dispatchEvent(new Event('pagehide'))
    await vi.advanceTimersByTimeAsync(0)
    expect(server.saved).toHaveLength(1)
    expect(sent(server.saved[0]).name).toBe('Renamed, not sent yet')
    expect(sent(server.saved[0]).nodes.n2.position).toEqual(before.nodes.n2.position)

    previewHeld(false)
    store.commit()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(sent(server.saved[server.saved.length - 1]).nodes.n2.position.x).toBe(900)
  })

  it('a drag that moves a shape by hand is sent as it stands when the page is left in mid drag, as before', async () => {
    const { server } = await renamedAndLinked()
    const store = useDoc.getState()
    store.begin()
    store.updateNode('n2', { position: { x: 900 } })
    window.dispatchEvent(new Event('pagehide'))
    await vi.advanceTimersByTimeAsync(0)
    expect(sent(server.saved[0]).nodes.n2.position.x).toBe(900)
    store.cancel()
  })
})

describe('a capture that takes the stage, in a linked tab', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    useUI.setState({ toasts: [], exporting: false })
  })

  afterEach(() => {
    if (useDoc.getState().inGesture()) useDoc.getState().cancel()
    previewHeld(false)
    useUI.setState({ exporting: false })
    disconnectFromWorkspace()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it.each([
    ['a replay of a take', false],
    ['the replay that a saving films, stepped by it', true],
  ])('sends what waits to be sent the moment %s begins: the drawing as the person left it, and no state of the take while it runs or after', async (_, stepped) => {
    const server = fakeServer(workspaceDiagram())
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    useDoc.getState().renameDocument('Renamed, not sent yet')
    const mine = useDoc.getState().doc
    const take: Take = {
      drawing: mine,
      pose: null,
      look: { flat: true, projection: 'perspective' },
      states: [{ ms: 100, is: { ...mine, name: 'A state of the take' } }],
      poses: [],
      looks: [],
      length: 300,
      full: false,
    }
    vi.stubGlobal('requestAnimationFrame', () => 0)
    vi.stubGlobal('cancelAnimationFrame', () => undefined)

    const replay = play(take, { now: () => 0, stepped })
    await vi.advanceTimersByTimeAsync(0)
    expect(server.saved.map((body) => sent(body).name)).toEqual(['Renamed, not sent yet'])
    expect(replay?.at(100)).toBe(true)
    expect(useDoc.getState().doc.name).toBe('A state of the take')
    await vi.advanceTimersByTimeAsync(10_000)
    replay?.end()
    await vi.advanceTimersByTimeAsync(10_000)
    expect([server.saved.length, useDoc.getState().doc === mine, useDoc.getState().dirty]).toEqual([1, true, false])
  })
})

describe('a drag that brings everything back before it ends, in a linked tab', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    useUI.setState({ toasts: [] })
  })

  afterEach(() => {
    useDoc.getState().cancel()
    disconnectFromWorkspace()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('sends the file as often as a drag that was cancelled', async () => {
    const before = workspaceDiagram()
    const server = fakeServer(before)
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    const store = useDoc.getState()
    const sends: number[] = []
    for (const end of ['cancel', 'commit'] as const) {
      const sentBefore = server.saved.length
      store.begin()
      store.updateNode('n2', { position: { x: 900 } })
      await vi.advanceTimersByTimeAsync(700)
      store.updateNode('n2', { position: { x: before.nodes.n2.position.x } })
      store[end]()
      await vi.advanceTimersByTimeAsync(10_000)
      sends.push(server.saved.length - sentBefore)
      expect(useDoc.getState().doc.nodes.n2.position).toEqual(before.nodes.n2.position)
    }
    expect(sends[1]).toBe(sends[0])
  })
})

describe('what a linked tab says it is looking at', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    useUI.setState({ toasts: [], appMode: 'factory', factoryView: 'build', presenting: false })
  })

  afterEach(() => {
    disconnectFromWorkspace()
    stage.moving = false
    stage.says = undefined
    useUI.setState({ presenting: false, lens: { build: 'none', story: 'none', simulate: 'waiting', observe: 'time', bottleneck: 'waiting', movie: 'none', phases: 'none' } })
    useRun.getState().setCallouts('build', [])
    useRun.setState({ run: null, status: 'none', advice: [], whatIf: null, followCase: null, beats: 0 })
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  /** Everything the tab told the server of its view, in order. */
  function reports(): Array<Record<string, unknown>> {
    const told: Array<Record<string, unknown>> = []
    const server = globalThis.fetch
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === '/api/diagrams/checkout/ui' && init?.method === 'PUT') told.push((JSON.parse(String(init.body)) as { view: Record<string, unknown> }).view)
      return server(input, init)
    })
    return told
  }

  it('says its view again when a picked loop is let go, which leaves the selection as it was', async () => {
    fakeServer(workspaceDiagram())
    const told = reports()
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    useUI.getState().pickHomeLoop('r4')
    await vi.advanceTimersByTimeAsync(500)
    expect(told.at(-1)?.selection).toEqual({ shapes: [], connectors: [], loops: ['r4'] })
    const before = told.length
    const selection = useUI.getState().selection

    useUI.getState().pickHomeLoop(null)
    expect(useUI.getState().selection).toBe(selection)
    await vi.advanceTimersByTimeAsync(500)
    expect(told.length).toBe(before + 1)
    expect(told.at(-1)?.selection).toEqual({ shapes: [], connectors: [] })
  })

  it.each(['playing', 'saving'] as const)('says nothing of its view while a take is on the stage (%s), and says what the person looks at once the drawing is back', async (shown) => {
    fakeServer(workspaceDiagram())
    const told = reports()
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    const mode = useUI.getState().viewMode
    const other = mode === '2d' ? '3d' : '2d'
    useUI.getState().setViewMode(other)
    await vi.advanceTimersByTimeAsync(500)
    const before = told.length
    expect(before).toBeGreaterThan(0)

    useTake.setState({ phase: shown })
    useUI.getState().setViewMode(mode)
    await vi.advanceTimersByTimeAsync(500)
    expect(told.length).toBe(before)

    // The replay puts the view back as it ends: nothing differs from what was told.
    useUI.getState().setViewMode(other)
    useTake.setState({ phase: 'idle' })
    await vi.advanceTimersByTimeAsync(500)
    expect(told.length).toBe(before)

    useUI.getState().setViewMode(mode)
    await vi.advanceTimersByTimeAsync(500)
    expect(told.length).toBe(before + 1)
  })

  it('looks again while a step still glides: what waits at a step is laid when the glide is over, which changes no store', async () => {
    fakeServer(workspaceDiagram())
    const told = reports()
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    useUI.getState().select({ nodeIds: [] })
    await vi.advanceTimersByTimeAsync(500)
    const before = told.length

    // A step: the store changes, the glide begins, and no sign is laid yet.
    stage.moving = true
    stage.says = null
    useRun.setState({ beat: 2, beats: 9 })
    await vi.advanceTimersByTimeAsync(500)
    expect(told.length).toBe(before + 1)
    expect(told[told.length - 1]).toMatchObject({ beat: 2 })
    expect('waiting' in told[told.length - 1]).toBe(false)

    // The glide is over and the signs are laid: no store changed, and the server is told all the same.
    stage.says = 'Reviewer holds up 1: closed until Mon 09:00.'
    stage.moving = false
    await vi.advanceTimersByTimeAsync(500)
    expect(told.length).toBe(before + 2)
    expect(told[told.length - 1]).toMatchObject({ beat: 2, waiting: 'Reviewer holds up 1: closed until Mon 09:00.' })

    // At rest nothing is looked at again: what changes without a store is told with the next change.
    stage.says = 'Reviewer holds up 2: closed until Mon 09:00.'
    await vi.advanceTimersByTimeAsync(5000)
    expect(told.length).toBe(before + 2)

    // A stage that never comes to rest (a tab that draws no frames) is not looked at for ever.
    stage.moving = true
    useRun.setState({ beat: 3 })
    await vi.advanceTimersByTimeAsync(60_000)
    const after = told.length
    expect(told[told.length - 1]).toMatchObject({ beat: 3, waiting: 'Reviewer holds up 2: closed until Mon 09:00.' })
    stage.says = 'Reviewer holds up 3: closed until Mon 09:00.'
    await vi.advanceTimersByTimeAsync(60_000)
    expect(told.length).toBe(after)

    // And while the scenario plays the playhead alone is no news, as before: nothing is looked at again.
    stage.moving = true
    useRun.setState({ playing: true })
    await vi.advanceTimersByTimeAsync(1000)
    const playing = told.length
    stage.says = 'Reviewer holds up 4: closed until Mon 09:00.'
    await vi.advanceTimersByTimeAsync(5000)
    expect(told.length).toBe(playing)
    useRun.setState({ playing: false })
  })

  it('says it again when the lens or presenting changes (docs/design/ai-factory-spec.md, 12.3)', async () => {
    fakeServer(workspaceDiagram())
    const told = reports()
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    useUI.getState().select({ nodeIds: [] })
    await vi.advanceTimersByTimeAsync(500)
    const before = told.length

    useUI.getState().setLens('memory')
    await vi.advanceTimersByTimeAsync(500)
    expect(told.length).toBe(before + 1)
    expect(told[told.length - 1]).toMatchObject({ lens: 'memory', presenting: false })

    useUI.getState().setPresenting(true)
    await vi.advanceTimersByTimeAsync(500)
    expect(told.length).toBe(before + 2)
    expect(told[told.length - 1]).toMatchObject({ lens: 'memory', presenting: true })

    // the same lens again is no news
    useUI.getState().setLens('memory')
    await vi.advanceTimersByTimeAsync(500)
    expect(told.length).toBe(before + 2)
  })

  it('applies the list the server relays as one request: what it opened is said once, after its last action (5.6)', async () => {
    const scenario = (id: string, name: string) => ({ id, name, about: '', load: 'one' as const, starts: [], steps: [], changes: [], expects: [], clock: { day: 0, hour: 9, lasts: 0, seed: 1 }, whatIfs: [] })
    const doc = workspaceDiagram()
    doc.factory = { scenarios: [scenario('s1', 'A ticket'), scenario('s2', 'Month-end close')], kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [] }
    fakeServer(doc)
    const told = reports()
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    await vi.advanceTimersByTimeAsync(500)
    useUI.setState({ toasts: [] })
    // To a view, and then another scenario taken in hand: two actions that each open something.
    Stream.open[Stream.open.length - 1].emit('ui', { diagram: null, actions: [{ type: 'factory', view: 'story' }, { type: 'factory', scenario: 's2' }, { type: 'toast', message: 'Here it is.' }] })
    await vi.advanceTimersByTimeAsync(500)
    expect([useUI.getState().factoryView, useUI.getState().scenarioId]).toEqual(['story', 's2'])
    expect(toasts()).toEqual(['Here it is.', 'The agent opened Month-end close in Story.'])
    expect(told[told.length - 1]).toMatchObject({ factoryView: 'story', scenario: 's2' })
  })

  it('says the slide again when the person turns a saved view of Basic: no store that it hears says so, and no camera comes to rest here', async () => {
    fakeServer(workspaceDiagram())
    const told = reports()
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    onTestFinished(() => useUI.setState({ presenting: false, appMode: 'factory' }))
    for (const name of ['Overview', 'Detail']) useDoc.getState().saveView(name, { position: [0, 500, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 2 })
    useUI.setState({ appMode: 'basic' })
    useUI.setState({ presenting: true })
    slidesNow().first()
    await vi.advanceTimersByTimeAsync(500)
    expect(told.at(-1)).toMatchObject({ presenting: true, slides: { word: 'view', at: 1, count: 2, name: 'Overview' } })
    const before = told.length
    slidesNow().next()
    await vi.advanceTimersByTimeAsync(500)
    expect(told.length).toBe(before + 1)
    expect(told.at(-1)).toMatchObject({ slides: { at: 2, name: 'Detail' } })
  })

  it('says the slide again when the phase in hand turns: the walk of the phases keeps its slide there', async () => {
    fakeServer(workspaceDiagram())
    const told = reports()
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    // A stand-in for the walk of the phases (src/ui/phases/walk.ts): its slide is the phase in hand of the store.
    const PHASES = ['ph_today', 'ph_pilot']
    let walks = true
    registerSlides(() => walks, {
      begin: () => {},
      now: () => ({ word: 'phase', count: 2, at: PHASES.indexOf(useUI.getState().phaseAt ?? '') + 1, canGoBack: false, empty: false, canGoOn: false, next: () => false, back: () => {}, first: () => {}, to: () => false }),
    })
    onTestFinished(() => {
      walks = false
      useUI.setState({ presenting: false, phaseAt: null })
    })
    useUI.setState({ phaseAt: 'ph_today' })
    useUI.setState({ presenting: true })
    await vi.advanceTimersByTimeAsync(500)
    expect(told.at(-1)).toMatchObject({ slides: { word: 'phase', at: 1, count: 2 } })
    const before = told.length
    useUI.getState().showPhase('ph_pilot')
    await vi.advanceTimersByTimeAsync(500)
    expect(told.length).toBe(before + 1)
    expect(told.at(-1)).toMatchObject({ slides: { word: 'phase', at: 2, count: 2 } })
  })

  it('says it again when any of the seven things a tab reports of its stage changes, and when the interface does (12.3)', async () => {
    // A scenario with a what-if, so that the what-if on the stage has a name to be said by.
    const doc = workspaceDiagram()
    doc.factory = {
      scenarios: [
        {
          id: 's1',
          name: 'A ticket',
          about: '',
          load: 'one',
          starts: [],
          steps: [],
          changes: [],
          expects: [],
          clock: { day: 0, hour: 9, lasts: 0, seed: 1 },
          whatIfs: [{ id: 'w1', name: 'A second reviewer', changes: [] }],
        },
      ],
      kinds: [],
      office: { from: 9, to: 17, weekends: false },
      kept: [],
    }
    fakeServer(doc)
    const told = reports()
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    useUI.getState().select({ nodeIds: [] })
    await vi.advanceTimersByTimeAsync(500)
    let count = told.length
    /** One more report was made, and it says this. */
    const reported = async (says: Record<string, unknown>): Promise<void> => {
      await vi.advanceTimersByTimeAsync(500)
      expect(told.length).toBe(count + 1)
      expect(told[told.length - 1]).toMatchObject(says)
      count = told.length
    }
    const first = told[told.length - 1]
    expect(first).toMatchObject({ appMode: 'factory', whatIf: null, lens: 'none', presenting: false, following: null, picked: null, toFix: 0 })

    // the part
    useRun.setState({ part: first.part === 'lead' ? 'load' : 'lead' })
    await reported({ part: first.part === 'lead' ? 'load' : 'lead' })
    // the what-if, by its name
    useRun.getState().setWhatIf('w1')
    await reported({ whatIf: 'A second reviewer' })
    // … which is the document's: renamed there, it is said by its new name
    useDoc.getState().setWhatIf('s1', { id: 'w1', name: 'Two reviewers', changes: [] })
    await reported({ whatIf: 'Two reviewers' })
    // the lens
    useUI.getState().setLens('people')
    await reported({ lens: 'people' })
    // presenting
    useUI.getState().setPresenting(true)
    await reported({ presenting: true })
    // what there is to fix
    useRun.setState({ advice: [{ level: 'warning' }, { level: 'error' }, { level: 'hint' }] as unknown as ReturnType<typeof useRun.getState>['advice'] })
    await reported({ toFix: 2 })
    // the piece of work that is followed, by its name
    const record = { items: [{ id: 0, case: 0, parent: null, label: 'Acme, March close', kinds: [[0, 'task']] }], totals: { started: 0 } }
    useRun.setState({ run: record as unknown as ReturnType<typeof useRun.getState>['run'], status: 'ready', followCase: 0 })
    await reported({ following: 'Acme, March close' })
    useRun.setState({ followCase: null })
    await reported({ following: null })
    // what is picked: the first plate on the stage, in Build and in Observe
    useRun.getState().setCallouts('build', [{ id: 'finding', at: { node: 'n1' }, title: 'Planner', text: 'Planner has no way on.' }])
    await reported({ picked: 'Planner: Planner has no way on.' })
    useRun.getState().setCallouts('build', [])
    await reported({ picked: null })
    // how many steps the run has, so that "step 12 of 12" can be said
    useRun.setState({ beats: 12 })
    await reported({ steps: 12 })
    // and the interface, which the server reads to draw a connector as the person does
    useUI.getState().setAppMode('basic')
    await reported({ appMode: 'basic' })

    // nothing changed: nothing is said
    useRun.setState({ part: useRun.getState().part })
    useUI.getState().setLens('people')
    await vi.advanceTimersByTimeAsync(500)
    expect(told.length).toBe(count)
  })

  it('tells a breakpoint that is set or cleared with nothing else changed, once for each', async () => {
    fakeServer(workspaceDiagram())
    const told = reports()
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    await vi.advanceTimersByTimeAsync(500)
    const before = told.length
    const [shape] = Object.keys(useDoc.getState().doc.nodes)

    setBreakpoints(useDoc.getState().doc, [shape], true)
    await vi.advanceTimersByTimeAsync(500)
    expect(told.length).toBe(before + 1)
    expect(told[told.length - 1].breakpoints).toEqual({ count: 1, shapes: [shape] })

    setBreakpoints(useDoc.getState().doc, [shape], false)
    await vi.advanceTimersByTimeAsync(500)
    expect(told.length).toBe(before + 2)
    expect('breakpoints' in told[told.length - 1]).toBe(false)
  })
})

describe('what a linked tab says of the bottleneck on its card (ai-factory-toc.md, T8.2)', () => {
  const startRun = useRun.getState()
  const startDoc = useDoc.getState()

  beforeEach(() => {
    vi.useFakeTimers()
    useUI.setState({ toasts: [], appMode: 'factory', factoryView: 'bottleneck', presenting: false })
  })

  afterEach(() => {
    disconnectFromWorkspace()
    useUI.setState({ factoryView: 'build', presenting: false })
    useRun.setState(startRun, true)
    useDoc.setState(startDoc, true)
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('says it again when the bottleneck is read, when the trail gains the run it is compared with and when that run arrives: each comes after the record', async () => {
    const fixture = lineAtReviewer()
    const doc = structuredClone(fixture.doc)
    fakeServer(doc)
    const told: Array<Record<string, unknown>> = []
    const server = globalThis.fetch
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === '/api/diagrams/checkout/ui' && init?.method === 'PUT') told.push((JSON.parse(String(init.body)) as { view: Record<string, unknown> }).view)
      return server(input, init)
    })
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    // The record of the load is on the stage; its bottleneck is read in idle time afterwards (T9.4).
    const record = { ...fixture.run, part: 'load' as const }
    useRun.setState({ run: record, status: 'ready', part: 'load', problems: [], advice: [], whatIf: null, playing: false, time: 0, beat: -1, followCase: null, constraint: null, tried: [], comparing: null })
    await vi.advanceTimersByTimeAsync(500)
    expect('bottleneck' in told[told.length - 1]).toBe(false)
    let count = told.length

    // The bottleneck arrives, later than the report of the record: it is said.
    useRun.setState({ constraint: AT_REVIEWER })
    await vi.advanceTimersByTimeAsync(500)
    expect(told.length).toBe(count + 1)
    const alone = currentViewState().bottleneck
    expect(alone).toMatch(/Reviewer/)
    expect(told[told.length - 1].bottleneck).toBe(alone)
    count = told.length

    // A what-if goes on the stage (an agent's show_scenario): until the trail holds the run with no what-if on the
    // same ground the sentence is the run's own; when that row arrives the card says where the bottleneck is now
    // against it, and so does the report, with nothing else changing.
    const ground = groundOf(openScenario())
    const summary = summarize(record, 'No what-if', '2026-11-23T12:00:00.000Z')
    const tried: TriedRun = { whatIf: 'w1', name: 'Two reviewers', ground, summary, constraint: AT_REVIEWER }
    useRun.setState({ whatIf: 'w1', tried: [tried] })
    await vi.advanceTimersByTimeAsync(500)
    count = told.length
    useRun.setState({ tried: [{ whatIf: null, name: 'No what-if', ground, summary, constraint: AT_REVIEWER }, tried] })
    await vi.advanceTimersByTimeAsync(500)
    const asCard = currentViewState().bottleneck
    expect(asCard).not.toBe(alone)
    expect(told.length).toBe(count + 1)
    expect(told[told.length - 1].bottleneck).toBe(asCard)
    count = told.length

    // The run it is compared with arrives whole: the report is made anew from it, and sent only where it says something else.
    useRun.setState({ comparing: { what: 'noWhatIf', name: 'No what-if', run: record, summary } as unknown as ReturnType<typeof useRun.getState>['comparing'] })
    await vi.advanceTimersByTimeAsync(500)
    expect(told[told.length - 1].bottleneck).toBe(currentViewState().bottleneck)
    expect(told.length).toBe(JSON.stringify(told[told.length - 1]) === JSON.stringify(told[count - 1]) ? count : count + 1)
  })
})

describe('one turn of the agent is one step of Undo', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    useUI.setState({ toasts: [] })
  })

  afterEach(() => {
    disconnectFromWorkspace()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  const shapes = (): number => Object.keys(useDoc.getState().doc.nodes).length
  const steps = (): number => useDoc.getState().past.length

  /** The agent adds one shape to what the file holds; the tab is told, and has shown it when `shown`. */
  function agentAdds(server: FakeServer, label: string): void {
    held = applyOps(held, [{ op: 'addShape', kind: 'box', label }]).doc
    server.change(held)
  }
  /** What the file holds. */
  let held: ArchDocument
  const shown = async (): Promise<void> => {
    await vi.advanceTimersByTimeAsync(50)
  }

  /** A linked tab on the workspace diagram, and how many shapes it has. */
  async function linked(): Promise<{ server: FakeServer; count: number }> {
    held = workspaceDiagram()
    const server = fakeServer(held)
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    return { server, count: shapes() }
  }

  it('takes back the last turn whole, then the turn before, and Redo puts them back turn by turn', async () => {
    const { server, count } = await linked()
    agentAdds(server, 'First turn')
    await shown()
    agentTurnEnded()
    agentAdds(server, 'Second turn, first call')
    await shown()
    agentAdds(server, 'Second turn, second call')
    await shown()
    agentTurnEnded()
    expect(shapes()).toBe(count + 3)

    useDoc.getState().undo()
    expect(shapes()).toBe(count + 1)
    useDoc.getState().undo()
    expect(shapes()).toBe(count)
    useDoc.getState().redo()
    expect(shapes()).toBe(count + 1)
    useDoc.getState().redo()
    expect(shapes()).toBe(count + 3)
  })

  it('makes a step of the turn that follows an Undo', async () => {
    const { server, count } = await linked()
    agentAdds(server, 'First turn')
    await shown()
    agentTurnEnded()
    useDoc.getState().undo()
    // The Undo is the person's own change: it is saved, and the agent's next turn is drawn on what it left.
    await vi.advanceTimersByTimeAsync(2000)
    held = sent(server.saved[server.saved.length - 1])
    const before = steps()
    agentAdds(server, 'Second turn')
    await shown()
    agentTurnEnded()
    expect(shapes()).toBe(count + 1)
    expect(steps()).toBe(before + 1)
    useDoc.getState().undo()
    expect(shapes()).toBe(count)
  })

  it('leaves no step for a turn that changed nothing', async () => {
    const { server, count } = await linked()
    agentAdds(server, 'First turn')
    await shown()
    agentTurnEnded()
    const before = steps()
    agentTurnEnded()
    agentTurnEnded()
    expect(steps()).toBe(before)
    useDoc.getState().undo()
    expect(shapes()).toBe(count)
  })

  it('counts a change that is still being fetched when the turn ends as that turn’s', async () => {
    const { server, count } = await linked()
    agentAdds(server, 'First turn, first call')
    await shown()
    agentAdds(server, 'First turn, last call')
    agentTurnEnded()
    await shown()
    agentAdds(server, 'Second turn')
    await shown()
    agentTurnEnded()
    expect(shapes()).toBe(count + 3)
    useDoc.getState().undo()
    expect(shapes()).toBe(count + 2)
    useDoc.getState().undo()
    expect(shapes()).toBe(count)
  })

  it('lays back, by its one step, the entry that a card of the agent\'s let go at a full table, with its bytes', async () => {
    const bytes = new TextEncoder().encode('the file of a deleted card')
    const deleted = entry('deleted card.txt', factsOf(bytes), { data: dataUrl(factsOf(bytes).type, bytes) })
    const diagram = workspaceDiagram()
    const named = namedTableOf(FILE_LIMITS.entries, ['f7'])
    held = { ...diagram, files: { ...named.files, f7: deleted }, diagrams: { ...diagram.diagrams, ...named.diagrams } }
    const server = fakeServer(held)
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    const files = (): FileTable => useDoc.getState().doc.files ?? {}
    const added = `f${FILE_LIMITS.entries + 1}`
    expect(files().f7).toEqual(deleted)

    held = applyOps(held, [{ op: 'addShape', kind: 'image', label: 'From the agent', file: { hash: 'ab'.repeat(32), bytes: 5, type: 'image/png', name: 'From the agent.png' } }]).doc
    server.change(held)
    await shown()
    agentTurnEnded()
    expect(files().f7).toBeUndefined()
    expect(files()[added]).toMatchObject({ name: 'From the agent.png' })
    const before = steps()

    useDoc.getState().undo()
    expect(steps()).toBe(before - 1)
    expect(files().f7).toEqual(deleted)
    expect(files()[added]).toBeUndefined()
  })

  /**
   * The calls that are left of a turn, and its end, as a page meets them: the chat's stream says that the turn
   * ended before the diagram's stream brings the news of its last call (the page was drawing the call before).
   */
  async function restOfTurn(server: FakeServer, calls: number, turn: string): Promise<void> {
    for (let call = 1; call < calls; call += 1) {
      agentAdds(server, `${turn}, call ${call}`)
      await shown()
    }
    held = applyOps(held, [{ op: 'addShape', kind: 'box', label: `${turn}, last call` }]).doc
    const told = server.changeUntold(held)
    agentTurnEnded()
    await shown()
    told()
    await shown()
  }

  it('is one step for a turn of two calls, also where the page hears of its end before the news of its last call', async () => {
    const { server, count } = await linked()
    await restOfTurn(server, 2, 'The turn')
    expect(shapes()).toBe(count + 2)
    useDoc.getState().undo()
    expect(shapes()).toBe(count)
    useDoc.getState().redo()
    expect(shapes()).toBe(count + 2)
  })

  it('is one step for a turn of five calls', async () => {
    const { server, count } = await linked()
    const before = steps()
    await restOfTurn(server, 5, 'The turn')
    expect(shapes()).toBe(count + 5)
    expect(steps()).toBe(before + 1)
    useDoc.getState().undo()
    expect(shapes()).toBe(count)
  })

  it('is two steps for two turns of two calls each', async () => {
    const { server, count } = await linked()
    await restOfTurn(server, 2, 'First turn')
    await restOfTurn(server, 2, 'Second turn')
    expect(shapes()).toBe(count + 4)
    useDoc.getState().undo()
    expect(shapes()).toBe(count + 2)
    useDoc.getState().undo()
    expect(shapes()).toBe(count)
  })

  it('keeps a change the person made and saved between two calls of a turn a step of its own: the turn is one step before it and one after', async () => {
    const { server, count } = await linked()
    agentAdds(server, 'The turn, first call')
    await shown()
    useDoc.getState().renameDocument('Renamed between two calls')
    await vi.advanceTimersByTimeAsync(2000)
    held = sent(server.saved[server.saved.length - 1])
    await restOfTurn(server, 2, 'The turn goes on')
    expect(shapes()).toBe(count + 3)

    useDoc.getState().undo()
    expect([shapes(), useDoc.getState().doc.name]).toEqual([count + 1, 'Renamed between two calls'])
    useDoc.getState().undo()
    expect([shapes(), useDoc.getState().doc.name]).toEqual([count + 1, 'Checkout'])
    useDoc.getState().undo()
    expect(shapes()).toBe(count)
  })

  it('takes back first a change the person has not sent yet when a call of the turn arrives under it, then the turn’s calls', async () => {
    const { server, count } = await linked()
    agentAdds(server, 'The turn, first call')
    await shown()
    useDoc.getState().renameDocument('Renamed and not sent yet')
    await restOfTurn(server, 1, 'The turn')
    expect([shapes(), useDoc.getState().doc.name]).toEqual([count + 2, 'Renamed and not sent yet'])

    useDoc.getState().undo()
    expect([shapes(), useDoc.getState().doc.name]).toEqual([count + 2, 'Checkout'])
    useDoc.getState().undo()
    expect(shapes()).toBe(count + 1)
    useDoc.getState().undo()
    expect(shapes()).toBe(count)
  })

  it('keeps the changes of others one step for their whole run, where no turn of this page’s chat ends between them', async () => {
    const { server, count } = await linked()
    agentAdds(server, 'From outside, one')
    await shown()
    agentAdds(server, 'From outside, two')
    await shown()
    expect(shapes()).toBe(count + 2)
    useDoc.getState().undo()
    expect(shapes()).toBe(count)
  })
})

describe('room under layers alone is no edit', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    nothingSaid()
  })

  afterEach(() => {
    disconnectFromWorkspace()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  const TEN_SECONDS = 10_000
  const link = (): string => useRemote.getState().state
  const mark = (): boolean => useDoc.getState().dirty

  /** A linked tab on a drawing of three layers, with what the file holds; `inside`: the diagram inside its shape b is on the stage. */
  async function linked(inside = false): Promise<{ server: FakeServer; drawing: ArchDocument }> {
    const drawing = storeys()
    const server = fakeServer(drawing)
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    if (inside) expect(useDoc.getState().enterDiagram('b')).toBe(true)
    return { server, drawing }
  }

  /** Lays room under the middle layer of the diagram on the stage, and holds that the document differs by nothing else. */
  function layRoom(gap = 120): ArchDocument {
    const before = useDoc.getState().doc
    const laid = withStageGaps(before, { mid: gap })
    expect(laid).not.toBe(before)
    expect(stageGapsOf(laid).mid).toBe(gap)
    expect(sameDrawing(laid, before)).toBe(true)
    useDoc.getState().setLayerGap('mid', gap)
    return useDoc.getState().doc
  }

  /** The stream of the diagram comes back and names another version than the tab stands on: the tab asks the file. */
  function fileLookedAt(): void {
    for (const stream of Stream.open) stream.emit('hello', { revision: 7 })
  }

  /** An agent adds a shape to what the file holds; the tab is told. */
  function agentAdds(server: FakeServer, held: ArchDocument, id: string): ArchDocument {
    const next = { ...held, nodes: { ...held.nodes, [id]: createNode({ id, layerId: 'mid', kind: 'box', label: id }) } }
    server.change(next)
    return next
  }

  it('leaves the link saying saved and sends nothing, then or later', async () => {
    const { server } = await linked()
    layRoom()
    expect(link()).toBe('saved')
    layRoom(300)
    await vi.advanceTimersByTimeAsync(TEN_SECONDS)
    expect(server.madeOn).toEqual([])
    expect([link(), mark()]).toEqual(['saved', false])
  })

  it('sends nothing when the page is left', async () => {
    const { server } = await linked()
    layRoom()
    window.dispatchEvent(new Event('pagehide'))
    await vi.advanceTimersByTimeAsync(TEN_SECONDS)
    expect(server.madeOn).toEqual([])
  })

  it('sends nothing when another diagram takes the stage, and the browser is told that the workspace holds the drawing', async () => {
    const { server } = await linked()
    const laid = layRoom()
    useDoc.getState().setDocument(createDocument('Something else'))
    expect(useRemote.getState().documentId).toBeNull()
    await vi.advanceTimersByTimeAsync(TEN_SECONDS)
    expect(server.madeOn).toEqual([])
    expect(isHeldByWorkspace(laid)).toBe(true)
  })

  it('sends nothing after a look at the file that finds the version the stage stands on', async () => {
    const { server } = await linked()
    layRoom()
    fileLookedAt()
    await vi.advanceTimersByTimeAsync(TEN_SECONDS)
    expect(server.madeOn).toEqual([])
    expect(link()).toBe('saved')
  })

  it('leaves an edit that waits to be sent waiting: it goes out once, and the link then says saved with the room standing', async () => {
    const { server } = await linked()
    useDoc.getState().renameDocument('Edited')
    layRoom()
    expect(link()).toBe('unsaved')
    await vi.advanceTimersByTimeAsync(TEN_SECONDS)
    expect(server.saved.map((body) => sent(body).name)).toEqual(['Edited'])
    expect(server.madeOn).toHaveLength(1)
    expect([link(), mark()]).toEqual(['saved', false])
    expect(stageGapsOf(useDoc.getState().doc).mid).toBe(120)
  })

  it('leaves a refusal of the workspace standing as it was said, with the save that is tried again', async () => {
    const { server } = await linked()
    server.refuse(422, TWO_FILES)
    useDoc.getState().renameDocument('Edited')
    await vi.advanceTimersByTimeAsync(FIRST_SAVE_MS)
    const refused = useRemote.getState().refused
    expect([link(), refused]).toEqual(['error', TWO_FILES])
    layRoom()
    expect([link(), useRemote.getState().refused]).toEqual(['error', refused])
    server.refuse(0)
    await vi.advanceTimersByTimeAsync(TEN_SECONDS)
    expect(server.saved.map((body) => sent(body).name)).toEqual(['Edited'])
    expect(link()).toBe('saved')
  })

  for (const first of ['the edit', 'the room'] as const) {
    it(`carries an edit that was not sent onto a newer version of the file, ${first} having come first: the edit stays on the stage and is sent once`, async () => {
      const { server, drawing } = await linked()
      if (first === 'the room') layRoom()
      useDoc.getState().renameDocument('Edited')
      if (first === 'the edit') layRoom()
      agentAdds(server, drawing, 'added')
      await vi.advanceTimersByTimeAsync(TEN_SECONDS)

      const onStage = useDoc.getState().doc
      expect([onStage.name, 'added' in onStage.nodes]).toEqual(['Edited', true])
      expect(server.saved.map((body) => [sent(body).name, 'added' in sent(body).nodes])).toEqual([['Edited', true]])
      expect([link(), mark()]).toEqual(['saved', false])
    })
  }

  it('laid while a save is on its way sends nothing more: one request in all, and the link says saved', async () => {
    const { server } = await linked()
    server.slow(300)
    useDoc.getState().renameDocument('Edited')
    await vi.advanceTimersByTimeAsync(FIRST_SAVE_MS)
    expect([server.madeOn.length, server.saved.length]).toEqual([1, 0])
    layRoom()
    await vi.advanceTimersByTimeAsync(TEN_SECONDS)
    expect([server.madeOn.length, server.saved.length]).toEqual([1, 1])
    expect([link(), mark()]).toEqual(['saved', false])
  })

  it('laid while shapes glide after an agent moved them sends nothing: the shapes arrive, and no place in between stays in the history', async () => {
    const { server, drawing } = await linked()
    const x = (): number => useDoc.getState().doc.nodes.a.position.x
    const from = x()
    server.change({ ...drawing, nodes: { ...drawing.nodes, a: { ...drawing.nodes.a, position: { x: from + 600, z: 0 } } } })
    await vi.advanceTimersByTimeAsync(100)
    expect(x()).toBeGreaterThan(from)
    expect(x()).toBeLessThan(from + 600)

    layRoom()
    await vi.advanceTimersByTimeAsync(TEN_SECONDS)
    expect(x()).toBe(from + 600)
    expect(server.madeOn).toEqual([])
    expect([link(), mark()]).toEqual(['saved', false])
    const { past, future } = useDoc.getState()
    expect([...past, ...future].map((step) => step.nodes.a.position.x)).toEqual([from])
  })

  it('standing when newer versions of the file arrive sends nothing back, and a run of changes by others stays one step of Undo, also where room is laid between two of them', async () => {
    const { server, drawing } = await linked()
    const shapes = (): number => Object.keys(useDoc.getState().doc.nodes).length
    const count = shapes()
    layRoom()
    const held = agentAdds(server, drawing, 'first')
    await vi.advanceTimersByTimeAsync(50)
    layRoom(300)
    agentAdds(server, held, 'second')
    await vi.advanceTimersByTimeAsync(TEN_SECONDS)

    expect(shapes()).toBe(count + 2)
    expect(server.madeOn).toEqual([])
    expect([link(), mark()]).toEqual(['saved', false])
    expect(useDoc.getState().past).toHaveLength(1)
    useDoc.getState().undo()
    expect(shapes()).toBe(count)
  })

  it('standing when the diagram inside a shape is opened and closed sends nothing, also after a look at the file', async () => {
    const { server } = await linked()
    layRoom()
    expect(useDoc.getState().enterDiagram('b')).toBe(true)
    fileLookedAt()
    await vi.advanceTimersByTimeAsync(TEN_SECONDS)
    layRoom(300)
    useDoc.getState().exitDiagram()
    fileLookedAt()
    await vi.advanceTimersByTimeAsync(TEN_SECONDS)
    expect(server.madeOn).toEqual([])
    expect([link(), mark()]).toEqual(['saved', false])
  })

  for (const inside of [false, true]) {
    const where = inside ? 'inside a shape' : 'on the main diagram'

    it(`standing while the drawing is edited ${where}: each edit is sent once, and what goes out is the drawing alone, to the byte`, async () => {
      const { server } = await linked(inside)
      const edits: Array<() => void> = [
        () => useDoc.getState().renameDocument('Edited over room'),
        () => useDoc.getState().updateNode(inside ? 'in' : 'a', { position: { x: 500, z: 40 } }),
        () => void useDoc.getState().addLayer({ name: 'Added over room' }),
        // An edit and other room in one change.
        () => useDoc.setState((state) => ({ doc: withStageGaps({ ...state.doc, name: 'Edited with room' }, { mid: 300 }), dirty: true })),
      ]
      layRoom()
      for (const [at, edit] of edits.entries()) {
        edit()
        expect(link()).toBe('unsaved')
        await vi.advanceTimersByTimeAsync(TEN_SECONDS)
        const onStage = useDoc.getState().doc
        expect(stageGapsOf(onStage).mid).toBeGreaterThan(0)
        expect(server.saved).toHaveLength(at + 1)
        expect(server.saved[at]).toBe(serializeDocument(flattenToRoot(asDrawn(onStage)), { compact: true }))
        expect(link()).toBe('saved')
      }
    })

    it(`standing ${where} when another diagram takes the stage with an edit unsent: the last send is the drawing alone, to the byte`, async () => {
      const { server } = await linked(inside)
      layRoom()
      useDoc.getState().renameDocument('Edited a moment before New')
      const last = useDoc.getState().doc
      expect(stageGapsOf(last).mid).toBe(120)
      useDoc.getState().setDocument(createDocument('Something else'))
      await vi.advanceTimersByTimeAsync(TEN_SECONDS)
      expect(server.saved).toEqual([serializeDocument(flattenToRoot(asDrawn(last)), { compact: true })])
    })
  }

  it('standing when Undo and Redo step over an edit: each step is sent as the edit it is', async () => {
    const { server } = await linked()
    useDoc.getState().renameDocument('Edited')
    await vi.advanceTimersByTimeAsync(TEN_SECONDS)
    layRoom()
    useDoc.getState().undo()
    await vi.advanceTimersByTimeAsync(TEN_SECONDS)
    useDoc.getState().redo()
    await vi.advanceTimersByTimeAsync(TEN_SECONDS)
    expect(server.saved.map((body) => sent(body).name)).toEqual(['Edited', 'Storeys', 'Edited'])
    expect([link(), mark()]).toEqual(['saved', false])
  })

  describe('an edit that brings the drawing back to what the file was last known to hold', () => {
    const names = (server: FakeServer): string[] => server.saved.map((body) => sent(body).name)
    const rename = (name: string): void => useDoc.getState().renameDocument(name)
    const CHANGED_ELSEWHERE = 'This diagram was changed elsewhere while you were editing, so the latest version was loaded. Your last change was not saved.'
    const NOW_ANOTHER_DIAGRAM = 'This tab now shows another diagram, so it is no longer linked to "checkout" in the workspace. It is kept in this browser from here on.'
    const LAST_NOT_SAVED = 'Your last change to "checkout" was not saved to the workspace. The diagram is kept: File, Reopen previous.'

    /** A linked tab that keeps what a failed save prints out of the run's own output. */
    async function linkedQuietly(): Promise<FakeServer> {
      const failures = vi.spyOn(console, 'error').mockImplementation(() => {})
      onTestFinished(() => failures.mockRestore())
      return (await linked()).server
    }

    /** The file takes the next save and its answer never arrives: to the tab, a request that got no answer. */
    function nextAnswerLost(): void {
      const asked = globalThis.fetch
      let lose = true
      vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
        const answer = await asked(input, init)
        if (!lose || init?.method !== 'PUT' || String(input) !== '/api/diagrams/checkout') return answer
        lose = false
        throw new TypeError('Failed to fetch')
      })
    }

    /** The name B is sent, the file takes it and the answer is lost: the link says that the save failed. */
    async function savedUnanswered(server: FakeServer): Promise<void> {
      nextAnswerLost()
      rename('B')
      await vi.advanceTimersByTimeAsync(FIRST_SAVE_MS)
      expect([names(server), link()]).toEqual([['B'], 'error'])
    }

    /** The stream tells the link of its own save, as the workspace does of every save that it took. */
    function toldOfOwnSave(server: FakeServer): void {
      for (const stream of Stream.open) stream.emit('change', { kind: 'updated', revision: 2, by: server.saidBy[0][0] })
    }

    const backs: Array<[string, () => void]> = [
      ['typed back', () => rename('Storeys')],
      ['taken back by Undo', () => useDoc.getState().undo()],
    ]

    for (const room of [false, true]) {
      const over = room ? ', with room laid around it' : ''

      for (const [how, back] of backs) {
        for (const lost of [false, true]) {
          const save = lost ? 'a save that the file takes and whose answer is lost' : 'the save of the edit'
          it(`${how} while ${save} is under way, a moment before another diagram takes the stage${over}: it is sent, and the file ends with the first name`, async () => {
            const server = await linkedQuietly()
            if (lost) nextAnswerLost()
            server.slow(300)
            rename('B')
            await vi.advanceTimersByTimeAsync(FIRST_SAVE_MS)
            expect([server.madeOn.length, server.saved.length]).toEqual([1, 0])

            if (room) layRoom()
            back()
            if (room) layRoom(300)
            const last = useDoc.getState().doc
            useDoc.getState().setDocument(createDocument('Something else'))
            await vi.advanceTimersByTimeAsync(TEN_SECONDS)

            expect(names(server)).toEqual(['B', 'Storeys'])
            expect(server.saved[1]).toBe(serializeDocument(flattenToRoot(asDrawn(last)), { compact: true }))
            expect(isHeldByWorkspace(last)).toBe(true)
          })
        }
      }

      for (const took of [true, false]) {
        it(`typed back after a save that got no answer and that the file ${took ? 'took' : 'never saw'}${over}: the first name is sent once, and the link says saved over a file that holds it`, async () => {
          const server = await linkedQuietly()
          if (took) await savedUnanswered(server)
          else {
            server.reached(false)
            rename('B')
            await vi.advanceTimersByTimeAsync(FIRST_SAVE_MS)
            expect([names(server), link()]).toEqual([[], 'error'])
            server.reached(true)
          }

          if (room) layRoom()
          rename('Storeys')
          if (room) layRoom(300)
          await vi.advanceTimersByTimeAsync(TEN_SECONDS)

          expect(names(server)).toEqual(took ? ['B', 'Storeys'] : ['Storeys'])
          expect([link(), mark()]).toEqual(['saved', false])
          expect(said).toEqual([KEEPS_TRYING])
        })
      }
    }

    it('typed back after a save whose answer was lost and of which the stream told: it is sent on the version that the file has', async () => {
      const server = await linkedQuietly()
      await savedUnanswered(server)
      toldOfOwnSave(server)
      rename('Storeys')
      await vi.advanceTimersByTimeAsync(TEN_SECONDS)
      expect(names(server)).toEqual(['B', 'Storeys'])
      expect(server.madeOn).toEqual(['"1"', '"2"'])
      expect([link(), mark()]).toEqual(['saved', false])
    })

    it('typed back after such a save, and a look at the file finds the version that the link stands on: it is still sent', async () => {
      const server = await linkedQuietly()
      await savedUnanswered(server)
      toldOfOwnSave(server)
      rename('Storeys')
      fileLookedAt()
      await vi.advanceTimersByTimeAsync(TEN_SECONDS)
      expect(names(server)).toEqual(['B', 'Storeys'])
      expect([link(), mark()]).toEqual(['saved', false])
    })

    it('typed back after such a save, a moment before the page is left: it goes out at once, as a send that outlives the page', async () => {
      const server = await linkedQuietly()
      await savedUnanswered(server)
      const outlives: unknown[] = []
      const asked = globalThis.fetch
      vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'PUT' && String(input) === '/api/diagrams/checkout') outlives.push(init.keepalive)
        return asked(input, init)
      })
      rename('Storeys')
      window.dispatchEvent(new Event('pagehide'))
      await vi.advanceTimersByTimeAsync(0)
      expect(names(server)).toEqual(['B', 'Storeys'])
      expect(outlives).toEqual([true])
    })

    it('typed back after such a save of which the stream did not tell, where the workspace turns down a save made on the older version: the stage takes what the file holds, and the person is told that the last change was not saved', async () => {
      const failures = vi.spyOn(console, 'error').mockImplementation(() => {})
      onTestFinished(() => failures.mockRestore())
      // A workspace that holds what was saved and takes a save only on the version that its file has.
      const server = workspace({ checkout: storeys() })
      expect(await openWorkspaceDiagram('checkout')).toBe(true)
      for (const stream of Stream.open) stream.readyState = 0
      nextAnswerLost()
      rename('B')
      await vi.advanceTimersByTimeAsync(FIRST_SAVE_MS)
      expect([server.holds('checkout')?.name, link()]).toEqual(['B', 'error'])

      rename('Storeys')
      await vi.advanceTimersByTimeAsync(TEN_SECONDS)
      expect([server.written, server.refused]).toEqual([['checkout'], ['checkout']])
      expect([server.holds('checkout')?.name, useDoc.getState().doc.name]).toEqual(['B', 'B'])
      expect([link(), mark()]).toEqual(['saved', false])
      expect(said).toEqual([KEEPS_TRYING, CHANGED_ELSEWHERE])
    })

    describe('after a save that the workspace turned down because another hand had written into the file', () => {
      const THE_SAVE_OF_IT = 'PUT /api/diagrams/checkout'
      const BY_ANOTHER = 'by another'

      /** What the tab asks of the diagram's file: each save as the name it carries and the version it names, and its body. */
      interface Asked {
        saves: string[]
        bodies: string[]
        /** The next look at the file gets no answer. */
        nextLookFails: () => void
      }

      /**
       * A linked tab on a workspace that takes a save only on the version that its file has. The stream is down
       * and another hand has written into the file since: the tab stands on the older version and does not know.
       */
      async function linkedBehind(): Promise<{ server: ReturnType<typeof workspace>; asked: Asked }> {
        const failures = vi.spyOn(console, 'error').mockImplementation(() => {})
        onTestFinished(() => failures.mockRestore())
        const server = workspace({ checkout: storeys() })
        expect(await openWorkspaceDiagram('checkout')).toBe(true)
        for (const stream of Stream.open) stream.readyState = 0
        const held = server.holds('checkout')!
        server.change('checkout', { ...held, nodes: { ...held.nodes, a: { ...held.nodes.a, label: BY_ANOTHER } } })

        let fails = false
        const asked: Asked = { saves: [], bodies: [], nextLookFails: () => void (fails = true) }
        const ask = globalThis.fetch
        vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
          if (String(input) !== '/api/diagrams/checkout') return ask(input, init)
          if (init?.method === 'PUT') {
            const body = String(init.body)
            asked.saves.push(`${sent(body).name} on ${(init.headers as Record<string, string>)['If-Match']}${init.keepalive ? ', outliving the page' : ''}`)
            asked.bodies.push(body)
          } else if (fails) {
            fails = false
            throw new TypeError('Failed to fetch')
          }
          return ask(input, init)
        })
        return { server, asked }
      }

      /** The name on the stage and the label of shape a, which the other hand turned in the file. */
      const onStage = (): string[] => [useDoc.getState().doc.name, useDoc.getState().doc.nodes.a.label]

      for (const room of [false, true]) {
        const over = room ? ', with room laid around it' : ''

        it(`typed back after the look at the file that follows such a save got no answer${over}: the link asks the workspace again, the stage takes what the file holds, and the person is told that the last change was not saved`, async () => {
          const { server, asked } = await linkedBehind()
          asked.nextLookFails()
          rename('B')
          await vi.advanceTimersByTimeAsync(FIRST_SAVE_MS)
          expect([asked.saves, server.refused, link(), onStage()]).toEqual([['B on "1"'], ['checkout'], 'error', ['B', 'Box']])

          if (room) layRoom()
          rename('Storeys')
          if (room) layRoom(300)
          const last = useDoc.getState().doc
          await vi.advanceTimersByTimeAsync(TEN_SECONDS)

          expect(asked.saves).toEqual(['B on "1"', 'Storeys on "1"'])
          expect(asked.bodies[1]).toBe(serializeDocument(flattenToRoot(asDrawn(last)), { compact: true }))
          expect([server.written, server.refused]).toEqual([[], ['checkout', 'checkout']])
          expect(onStage()).toEqual(['Storeys', BY_ANOTHER])
          expect([link(), mark()]).toEqual(['saved', false])
          expect(said).toEqual([CHANGED_ELSEWHERE])
        })

        it(`typed back while such a save is under way, a moment before another diagram takes the stage${over}: the first name is sent, and the person is told that the last change was not saved to the workspace`, async () => {
          const { server, asked } = await linkedBehind()
          server.heldBack(THE_SAVE_OF_IT)
          rename('B')
          await vi.advanceTimersByTimeAsync(FIRST_SAVE_MS)
          expect([asked.saves, server.refused]).toEqual([['B on "1"'], []])

          if (room) layRoom()
          rename('Storeys')
          if (room) layRoom(300)
          const last = useDoc.getState().doc
          useDoc.getState().setDocument(createDocument('Something else'))
          await server.answers(THE_SAVE_OF_IT)
          await vi.advanceTimersByTimeAsync(TEN_SECONDS)

          expect(asked.saves).toEqual(['B on "1"', 'Storeys on "1", outliving the page'])
          expect(asked.bodies[1]).toBe(serializeDocument(flattenToRoot(asDrawn(last)), { compact: true }))
          expect([server.written, server.refused]).toEqual([[], ['checkout', 'checkout']])
          expect(said).toEqual([NOW_ANOTHER_DIAGRAM, LAST_NOT_SAVED])
          expect(isHeldByWorkspace(last)).toBe(false)
        })
      }

      it('an edit that is turned down stays on the stage over what the file holds and is sent once on that version; a name typed there and back after it sends nothing', async () => {
        const { server, asked } = await linkedBehind()
        rename('B')
        await vi.advanceTimersByTimeAsync(TEN_SECONDS)
        expect(asked.saves).toEqual(['B on "1"', 'B on "2"'])
        expect([server.written, server.refused]).toEqual([['checkout'], ['checkout']])
        expect(onStage()).toEqual(['B', BY_ANOTHER])
        expect([link(), mark()]).toEqual(['saved', false])
        expect(said).toEqual([])

        rename('C')
        rename('B')
        await vi.advanceTimersByTimeAsync(TEN_SECONDS)
        expect(asked.saves).toHaveLength(2)
        expect(link()).toBe('saved')
      })
    })

    describe('after a save that the workspace answered and did not take', () => {
      /** What the tab asks of the diagram's file, and the workspace as the row turns it. */
      interface Turned {
        /** Each save as the name it carries and the version it names. */
        saves: string[]
        bodies: string[]
        /** The answer of every save that is asked from here on waits for `answered`. */
        heldBack: () => void
        answered: () => Promise<void>
        /** From here on the workspace answers every save with this status and this sentence; 0: it takes saves again. */
        answersEvery: (status: number, sentence?: string) => void
        /** The workspace answers one save with this status and this sentence, the one that waits or the next, and takes saves again after it. */
        answersNext: (status: number, sentence: string) => void
      }

      /** A linked tab on a workspace that takes a save only on the version that its file has, until the row turns it. */
      async function linkedTurning(): Promise<{ server: ReturnType<typeof workspace>; turned: Turned }> {
        const failures = vi.spyOn(console, 'error').mockImplementation(() => {})
        onTestFinished(() => failures.mockRestore())
        const server = workspace({ checkout: storeys() })
        expect(await openWorkspaceDiagram('checkout')).toBe(true)

        let refusal: { status: number; sentence: string; once?: true } | null = null
        let waits: Promise<void> | null = null
        let comes = (): void => undefined
        const turned: Turned = {
          saves: [],
          bodies: [],
          heldBack: () => {
            waits = new Promise<void>((resolve) => {
              comes = resolve
            })
          },
          answered: async () => {
            comes()
            waits = null
            await vi.advanceTimersByTimeAsync(50)
          },
          answersEvery: (status, sentence = '') => {
            refusal = status === 0 ? null : { status, sentence }
          },
          answersNext: (status, sentence) => {
            refusal = { status, sentence, once: true }
          },
        }
        const ask = globalThis.fetch
        vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
          if (String(input) !== '/api/diagrams/checkout' || init?.method !== 'PUT') return ask(input, init)
          const body = String(init.body)
          turned.saves.push(`${sent(body).name} on ${(init.headers as Record<string, string>)['If-Match']}${init.keepalive ? ', outliving the page' : ''}`)
          turned.bodies.push(body)
          await waits
          const no = refusal
          if (no?.once) refusal = null
          return no === null ? ask(input, init) : new Response(JSON.stringify({ error: no.sentence }), { status: no.status })
        })
        return { server, turned }
      }

      const ends: Array<[string, number, string]> = [
        ['the diagram leaves the workspace', 404, 'Not here.'],
        ['the workspace begins to turn every save down', 422, TWO_FILES],
      ]

      for (const room of [false, true]) {
        const over = room ? ', with room laid around it' : ''

        for (const [why, status, sentence] of ends) {
          it(`typed back while a save is under way, ${why} and another diagram takes the stage${over}: the first name is sent, and the person is told that the last change was not saved to the workspace`, async () => {
            const { server, turned } = await linkedTurning()
            turned.heldBack()
            rename('B')
            await vi.advanceTimersByTimeAsync(FIRST_SAVE_MS)
            expect(turned.saves).toEqual(['B on "1"'])
            turned.answersEvery(status, sentence)

            if (room) layRoom()
            rename('Storeys')
            if (room) layRoom(300)
            const last = useDoc.getState().doc
            useDoc.getState().setDocument(createDocument('Something else'))
            await turned.answered()
            await vi.advanceTimersByTimeAsync(TEN_SECONDS)

            expect(turned.saves).toEqual(['B on "1"', 'Storeys on "1", outliving the page'])
            expect(turned.bodies[1]).toBe(serializeDocument(flattenToRoot(asDrawn(last)), { compact: true }))
            expect(server.written).toEqual([])
            expect(said).toEqual([NOW_ANOTHER_DIAGRAM, LAST_NOT_SAVED])
            expect(isHeldByWorkspace(last)).toBe(false)
          })
        }

        it(`typed back after a save that the workspace turned down as it turns every save down${over}: the link goes on asking and keeps the words of the workspace until a save is taken`, async () => {
          const { server, turned } = await linkedTurning()
          const words = (): string | null => useRemote.getState().refused
          turned.answersEvery(422, TWO_FILES)
          rename('B')
          await vi.advanceTimersByTimeAsync(FIRST_SAVE_MS)
          expect([turned.saves, link(), words()]).toEqual([['B on "1"'], 'error', TWO_FILES])

          if (room) layRoom()
          rename('Storeys')
          if (room) layRoom(300)
          const last = useDoc.getState().doc
          await vi.advanceTimersByTimeAsync(TEN_SECONDS)

          expect(turned.saves).toEqual(['B on "1"', 'Storeys on "1"', 'Storeys on "1"', 'Storeys on "1"', 'Storeys on "1"'])
          expect(turned.bodies[1]).toBe(serializeDocument(flattenToRoot(asDrawn(last)), { compact: true }))
          expect([link(), words()]).toEqual(['error', TWO_FILES])
          expect(said).toEqual([refusedSays(TWO_FILES)])

          turned.answersEvery(0)
          await vi.advanceTimersByTimeAsync(NEXT_TRY_MS)
          expect([server.written, server.holds('checkout')?.name]).toEqual([['checkout'], 'Storeys'])
          expect([link(), words(), mark()]).toEqual(['saved', null, false])
        })
      }

      describe('and the diagram inside a shape is opened or left after the name is typed back', () => {
        const words = (): string | null => useRemote.getState().refused
        const goesInside = (): void => void expect(useDoc.getState().enterDiagram('b')).toBe(true)
        /** New, Open or an example: another diagram takes the stage. The diagram as it left the stage. */
        const takesAnother = (): ArchDocument => {
          const last = useDoc.getState().doc
          useDoc.getState().setDocument(createDocument('Something else'))
          return last
        }
        const FIRST_NAME = 'Storeys on "1"'
        const FIRST_NAME_LAST = 'Storeys on "1", outliving the page'
        const times = (count: number): string[] => Array.from({ length: count }, () => FIRST_NAME)

        /** The name B is sent and the workspace turns it down, as it turns every save down, or (`once`) that save alone; the first name is typed back. */
        async function typedBackAfterRefusal(once = false): Promise<Awaited<ReturnType<typeof linkedTurning>>> {
          const made = await linkedTurning()
          if (once) made.turned.answersNext(422, TWO_FILES)
          else made.turned.answersEvery(422, TWO_FILES)
          rename('B')
          await vi.advanceTimersByTimeAsync(FIRST_SAVE_MS)
          expect([made.turned.saves, link(), words()]).toEqual([['B on "1"'], 'error', TWO_FILES])
          rename('Storeys')
          return made
        }

        it('opened at once where the workspace turns every save down: the link goes on asking and keeps the words of the workspace', async () => {
          const { server, turned } = await typedBackAfterRefusal()
          goesInside()
          const onStage = useDoc.getState().doc
          await vi.advanceTimersByTimeAsync(TEN_SECONDS)

          expect(turned.saves).toEqual(['B on "1"', ...times(4)])
          expect(turned.bodies[1]).toBe(serializeDocument(flattenToRoot(onStage), { compact: true }))
          expect([link(), words(), mark()]).toEqual(['error', TWO_FILES, true])
          expect(said).toEqual([refusedSays(TWO_FILES)])
          expect(server.written).toEqual([])
        })

        it('opened ten seconds later where the workspace turns every save down: the link goes on asking every three seconds and keeps the words of the workspace', async () => {
          const { turned } = await typedBackAfterRefusal()
          await vi.advanceTimersByTimeAsync(TEN_SECONDS)
          expect([turned.saves, link(), words()]).toEqual([['B on "1"', ...times(4)], 'error', TWO_FILES])

          goesInside()
          await vi.advanceTimersByTimeAsync(TEN_SECONDS)
          expect(turned.saves).toEqual(['B on "1"', ...times(7)])
          await vi.advanceTimersByTimeAsync(2 * TEN_SECONDS)
          expect(turned.saves).toEqual(['B on "1"', ...times(14)])
          expect([link(), words(), mark()]).toEqual(['error', TWO_FILES, true])
          expect(said).toEqual([refusedSays(TWO_FILES)])
        })

        it('left, where it was open before the edit and the workspace turns every save down: the link goes on asking and keeps the words of the workspace', async () => {
          const { turned } = await linkedTurning()
          goesInside()
          await vi.advanceTimersByTimeAsync(2000)
          expect(turned.saves).toEqual([])
          turned.answersEvery(422, TWO_FILES)
          rename('B')
          await vi.advanceTimersByTimeAsync(FIRST_SAVE_MS)
          rename('Storeys')
          await vi.advanceTimersByTimeAsync(4000)
          expect([turned.saves, link(), words()]).toEqual([['B on "1"', ...times(2)], 'error', TWO_FILES])

          expect(useDoc.getState().exitDiagram()).toBe('b')
          await vi.advanceTimersByTimeAsync(TEN_SECONDS)
          expect(turned.saves).toEqual(['B on "1"', ...times(5)])
          expect([link(), words(), mark()]).toEqual(['error', TWO_FILES, true])
          expect(said).toEqual([refusedSays(TWO_FILES)])
        })

        for (const later of [false, true]) {
          it(`opened where the workspace turns every save down, and another diagram takes the stage ${later ? 'ten seconds later' : 'at once'}: the first name is sent, and the person is told that the last change was not saved to the workspace`, async () => {
            const { server, turned } = await typedBackAfterRefusal()
            goesInside()
            if (later) await vi.advanceTimersByTimeAsync(TEN_SECONDS)
            const last = takesAnother()
            await vi.advanceTimersByTimeAsync(TEN_SECONDS)

            expect(turned.saves).toEqual(['B on "1"', ...times(later ? 4 : 0), FIRST_NAME_LAST])
            expect(server.written).toEqual([])
            expect(said).toEqual([refusedSays(TWO_FILES), NOW_ANOTHER_DIAGRAM, LAST_NOT_SAVED])
            expect(isHeldByWorkspace(last)).toBe(false)
          })
        }

        it('opened while a save is under way that the workspace turns down as every save after it, and another diagram takes the stage: the first name is sent, and the person is told that the last change was not saved to the workspace', async () => {
          const { server, turned } = await linkedTurning()
          turned.heldBack()
          rename('B')
          await vi.advanceTimersByTimeAsync(FIRST_SAVE_MS)
          expect(turned.saves).toEqual(['B on "1"'])
          turned.answersEvery(422, TWO_FILES)

          rename('Storeys')
          goesInside()
          const last = takesAnother()
          await turned.answered()
          await vi.advanceTimersByTimeAsync(TEN_SECONDS)

          expect(turned.saves).toEqual(['B on "1"', FIRST_NAME_LAST])
          expect(server.written).toEqual([])
          expect(said).toEqual([NOW_ANOTHER_DIAGRAM, LAST_NOT_SAVED])
          expect(isHeldByWorkspace(last)).toBe(false)
        })

        it('opened where the workspace turned one save down: the first name is asked of the workspace and taken, and the link says saved', async () => {
          const { server, turned } = await typedBackAfterRefusal(true)
          goesInside()
          await vi.advanceTimersByTimeAsync(TEN_SECONDS)

          expect(turned.saves).toEqual(['B on "1"', FIRST_NAME])
          expect([server.written, server.holds('checkout')?.name]).toEqual([['checkout'], 'Storeys'])
          expect([link(), words(), mark()]).toEqual(['saved', null, false])
          expect(said).toEqual([refusedSays(TWO_FILES)])
        })

        it('opened where the workspace turned one save down, and another diagram takes the stage: the first name is sent and taken, and the browser is told that the workspace holds the diagram', async () => {
          const { server, turned } = await typedBackAfterRefusal(true)
          goesInside()
          const last = takesAnother()
          await vi.advanceTimersByTimeAsync(TEN_SECONDS)

          expect(turned.saves).toEqual(['B on "1"', FIRST_NAME_LAST])
          expect([server.written, server.holds('checkout')?.name]).toEqual([['checkout'], 'Storeys'])
          expect(said).toEqual([refusedSays(TWO_FILES), NOW_ANOTHER_DIAGRAM])
          expect(isHeldByWorkspace(last)).toBe(true)
        })

        it('opened while a save is under way that the workspace turns down, that one alone, and another diagram takes the stage: the first name is sent and taken, and the browser is told that the workspace holds the diagram', async () => {
          const { server, turned } = await linkedTurning()
          turned.heldBack()
          rename('B')
          await vi.advanceTimersByTimeAsync(FIRST_SAVE_MS)
          expect(turned.saves).toEqual(['B on "1"'])
          turned.answersNext(422, TWO_FILES)

          rename('Storeys')
          goesInside()
          const last = takesAnother()
          await turned.answered()
          await vi.advanceTimersByTimeAsync(TEN_SECONDS)

          expect(turned.saves).toEqual(['B on "1"', FIRST_NAME_LAST])
          expect([server.written, server.holds('checkout')?.name]).toEqual([['checkout'], 'Storeys'])
          expect(said).toEqual([NOW_ANOTHER_DIAGRAM])
          expect(isHeldByWorkspace(last)).toBe(true)
        })
      })
    })
  })
})
