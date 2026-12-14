// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import { storeys } from '../model/testing/drawing'
import { serializeDocument } from '../model/validate'
import { NAME } from '../name.mjs'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { useRemote } from './status'
import { disconnectFromWorkspace, openWorkspaceDiagram } from './sync'
import { Stream, diagramAt, listed, neverAnswered, workspace } from './testkit'

/**
 * A save that gets no answer. The tab stops waiting for it after eight seconds, says that the diagram could not
 * be saved, and sends the diagram again three seconds later, as it stands then, until a save is answered.
 */

/** The wait of the link before it sends an edit. */
const SAVE_DELAY = 600
/** How long a save may wait for its answer. */
const BOUND = 8000
/** The wait before a save that did not go through is sent again. */
const NEXT_TRY = 3000
const A_MOMENT = 50

const WAITED = `This diagram could not be saved to the workspace. ${NAME.display} keeps trying.`
const CHANGED = 'This diagram was changed elsewhere while you were editing, so the latest version was loaded. Your last change was not saved.'
const LAST = 'Your last change to "checkout" was not saved to the workspace. The diagram is kept: File, Reopen previous.'
const LET_GO = 'This tab now shows another diagram, so it is no longer linked to "checkout" in the workspace. It is kept in this browser from here on.'
const KEPT = 'The diagram you were working on is kept: File, Reopen previous.'

describe('a save to the workspace that gets no answer', () => {
  const tick = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)
  const store = () => useDoc.getState()
  const state = (): string => useRemote.getState().state
  /** The sentences that stand on the screen at this moment. */
  const stands = (): string[] => useUI.getState().toasts.map((toast) => toast.message)

  beforeEach(() => {
    vi.useFakeTimers()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    disconnectFromWorkspace()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  /**
   * A tab linked to the diagram "checkout" of a workspace whose saves wait: none is answered until `answers`, and
   * each ends when its own signal ends it. `reaches`: the file takes a save all the same, and only its answer is
   * lost. `frees`: the browser has a free connection from here on, so the saves that still wait for one go to the
   * workspace now, but for those that the tab ended, which never leave the browser, and every later save is
   * answered. What is told: every save that the tab asked for (the name it carried, the version it named, `+` where
   * it outlives the page), how many of them the tab ended itself, the states that the link gave one after another,
   * and every sentence that was raised.
   */
  async function linked(reaches = false) {
    const server = workspace({ checkout: storeys(), other: createDocument('Other') })
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    useUI.setState({ toasts: [] })
    let frees = (): void => undefined
    const free = new Promise<void>((resolve) => {
      frees = resolve
    })
    const sends: string[] = []
    const ended: string[] = []
    const given: string[] = []
    const said: string[] = []
    const heard = new Set<number>()
    const stops = [
      useRemote.subscribe((now, before) => {
        if (now.state !== before.state) given.push(now.state)
      }),
      useUI.subscribe((ui) => {
        for (const toast of ui.toasts) {
          if (heard.has(toast.id)) continue
          heard.add(toast.id)
          said.push(toast.message)
        }
      }),
    ]
    let waits = true
    const ask = globalThis.fetch
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) !== '/api/diagrams/checkout' || init?.method !== 'PUT') return ask(input, init)
      const name = (JSON.parse(String(init.body)) as { name: string }).name
      const sent = `${name}:${(init.headers as Record<string, string>)['If-Match'].replace(/"/g, '')}${init.keepalive ? '+' : ''}`
      sends.push(sent)
      init.signal?.addEventListener('abort', () => ended.push(sent))
      if (!waits) return ask(input, init)
      if (reaches) await ask(input, init)
      return Promise.race([neverAnswered(init), free.then(() => (reaches || init.signal?.aborted ? neverAnswered(init) : ask(input, init)))])
    })
    const fileHoldsStage = (): boolean => serializeDocument(server.holds('checkout')!) === serializeDocument(store().doc)
    const answers = (): void => void (waits = false)
    return { server, sends, ended, given, said, fileHoldsStage, answers, frees: () => (answers(), frees()), stop: () => stops.forEach((stop) => stop()) }
  }

  it('says "saving" until eight seconds have passed, then that the diagram could not be saved, once; sends it again three seconds later; and once that save is answered says "saved", takes the unsaved mark off and takes its sentence down', async () => {
    const tab = await linked()
    store().renameDocument('B')
    await tick(SAVE_DELAY + BOUND - A_MOMENT)
    expect([tab.sends, tab.given, tab.said]).toEqual([['B:1'], ['unsaved', 'saving'], []])

    await tick(2 * A_MOMENT)
    expect([tab.sends, tab.given, tab.said, useRemote.getState().refused]).toEqual([['B:1'], ['unsaved', 'saving', 'error'], [WAITED], null])

    tab.answers()
    await tick(NEXT_TRY - 2 * A_MOMENT)
    expect(tab.sends).toEqual(['B:1'])
    await tick(2 * A_MOMENT)
    expect([tab.sends, tab.given, tab.said]).toEqual([['B:1', 'B:1'], ['unsaved', 'saving', 'error', 'saved'], [WAITED]])
    expect([store().dirty, stands(), tab.fileHoldsStage()]).toEqual([false, [], true])

    await tick(10 * NEXT_TRY)
    expect(tab.sends).toHaveLength(2)
    tab.stop()
  })

  it('sends nothing more while the first save waits, and then one save that holds what the person changed meanwhile as well', async () => {
    const tab = await linked()
    store().renameDocument('B')
    await tick(SAVE_DELAY + A_MOMENT)
    store().updateNode('a', { label: 'Changed while the save waited' })
    await tick(BOUND - 2 * A_MOMENT)
    expect([tab.sends, store().doc.name, store().doc.nodes.a.label]).toEqual([['B:1'], 'B', 'Changed while the save waited'])

    tab.answers()
    await tick(A_MOMENT + NEXT_TRY + A_MOMENT)
    expect(tab.sends).toEqual(['B:1', 'B:1'])
    expect([tab.server.holds('checkout')!.name, tab.server.holds('checkout')!.nodes.a.label]).toEqual(['B', 'Changed while the save waited'])
    expect([state(), tab.fileHoldsStage(), tab.server.written]).toEqual(['saved', true, ['checkout']])

    await tick(10 * NEXT_TRY)
    expect(tab.sends).toHaveLength(2)
    tab.stop()
  })

  it('goes on trying while no save is answered: three saves, each ended after eight seconds, one sentence, and no word of saving or saved after the first has ended', async () => {
    const tab = await linked()
    store().renameDocument('B')
    await tick(SAVE_DELAY + 3 * BOUND + 2 * NEXT_TRY + A_MOMENT)
    expect([tab.sends, tab.given, tab.said]).toEqual([['B:1', 'B:1', 'B:1'], ['unsaved', 'saving', 'error'], [WAITED]])
    expect(store().dirty).toBe(true)
    tab.stop()
  })

  it('ends with the file holding the stage where the file took the first save and only its answer was lost: with the news of the save heard nothing is said of a change elsewhere', async () => {
    const tab = await linked(true)
    store().renameDocument('B')
    await tick(SAVE_DELAY + BOUND + A_MOMENT)
    expect([tab.server.holds('checkout')!.name, state()]).toEqual(['B', 'error'])

    tab.answers()
    await tick(NEXT_TRY + A_MOMENT)
    // The link heard of its own save on the diagram's feed: the second save names the version that it made.
    expect([tab.sends, state(), store().doc.name, tab.fileHoldsStage()]).toEqual([['B:1', 'B:2'], 'saved', 'B', true])
    expect([tab.said, stands()]).toEqual([[WAITED], []])
    expect(tab.said).not.toContain(CHANGED)
    tab.stop()
  })

  it('ends with the file holding the stage, and every change of the person on the stage, where the file took the first save, its answer was lost and the feed of the diagram was down', async () => {
    const tab = await linked(true)
    for (const stream of Stream.open) stream.readyState = 0
    store().renameDocument('B')
    await tick(SAVE_DELAY + A_MOMENT)
    store().updateNode('a', { label: 'Changed while the save waited' })
    await tick(BOUND)
    expect(tab.server.holds('checkout')!.name).toBe('B')

    tab.answers()
    await tick(NEXT_TRY + 10 * SAVE_DELAY)
    expect([store().doc.name, store().doc.nodes.a.label, state(), tab.fileHoldsStage()]).toEqual(['B', 'Changed while the save waited', 'saved', true])
    tab.stop()
  })

  it('sends nothing again and ends nothing where the answer comes a moment before the eight seconds are over: the requests and the words of a save that is answered', async () => {
    const tab = await linked()
    tab.answers()
    tab.server.heldBack('PUT /api/diagrams/checkout')
    store().renameDocument('B')
    await tick(SAVE_DELAY + BOUND - 2 * A_MOMENT)
    expect([tab.sends, tab.given]).toEqual([['B:1'], ['unsaved', 'saving']])

    await tab.server.answers('PUT /api/diagrams/checkout')
    expect([tab.sends, tab.given, tab.said, store().dirty, tab.fileHoldsStage()]).toEqual([['B:1'], ['unsaved', 'saving', 'saved'], [], false, true])
    await tick(10 * NEXT_TRY)
    expect([tab.sends, tab.given, tab.said, tab.server.written]).toEqual([['B:1'], ['unsaved', 'saving', 'saved'], [], ['checkout']])
    tab.stop()
  })

  /** New: another diagram takes the stage, and the tab lets go of the one it was linked to. */
  const startNew = (): void => store().setDocument(createDocument('Something else'))

  it('sends the last change once after the waiting save has ended where another diagram takes the stage, and goes on waiting for its answer: the file takes it once the browser has a free connection', async () => {
    const tab = await linked()
    store().renameDocument('B')
    await tick(SAVE_DELAY + A_MOMENT)
    startNew()
    await tick(BOUND - 2 * A_MOMENT)
    expect([tab.sends, tab.ended]).toEqual([['B:1'], []])

    await tick(BOUND)
    expect([tab.sends, tab.ended]).toEqual([['B:1', 'B:1+'], ['B:1']])
    await tick(10 * NEXT_TRY)
    expect([tab.sends, tab.ended, tab.server.holds('checkout')!.name, tab.said]).toEqual([['B:1', 'B:1+'], ['B:1'], 'Storeys', [LET_GO, KEPT]])

    tab.frees()
    await tick(A_MOMENT)
    expect([tab.sends, tab.ended, tab.server.holds('checkout')!.name, tab.said]).toEqual([['B:1', 'B:1+'], ['B:1'], 'B', [LET_GO, KEPT]])
    expect(listed().filter((row) => row.startsWith('B /'))).toHaveLength(1)
    tab.stop()
  })

  it.each<[string, number, () => unknown, string[], string[]]>([
    ['New a moment after the edit, before the edit was sent', 2 * A_MOMENT, startNew, ['B:1+'], [LET_GO, KEPT]],
    ['New after the save of the edit was ended, before it is sent again', SAVE_DELAY + BOUND + 1000, startNew, ['B:1', 'B:1+'], [WAITED, LET_GO, KEPT]],
    ['another diagram of the workspace is opened while the save of the edit waits', SAVE_DELAY + A_MOMENT, () => openWorkspaceDiagram('other'), ['B:1', 'B:1+'], []],
  ])('saves the last change of a diagram that left the stage once the browser has a free connection, thirty seconds on or later, and never says that it was not saved: %s', async (_, after, leave, sends, said) => {
    const tab = await linked()
    store().renameDocument('B')
    await tick(after)
    await leave()
    await tick(20_000)
    expect([tab.sends, tab.server.holds('checkout')!.name, tab.said]).toEqual([sends, 'Storeys', said])

    tab.frees()
    await tick(30_000)
    expect([tab.sends, tab.server.holds('checkout')!.name, tab.said]).toEqual([sends, 'B', said])
    tab.stop()
  })

  it('lets the last change of a diagram that left the stage wait an hour for a connection: nothing more is sent, no clock runs for it, and the file takes it then', async () => {
    const tab = await linked()
    store().renameDocument('B')
    await tick(SAVE_DELAY + A_MOMENT)
    startNew()
    await tick(3_600_000)
    expect([tab.sends, tab.ended, vi.getTimerCount(), tab.said.includes(LAST)]).toEqual([['B:1', 'B:1+'], ['B:1'], 0, false])

    tab.frees()
    await tick(A_MOMENT)
    expect([tab.sends, tab.server.holds('checkout')!.name, tab.said.includes(LAST)]).toEqual([['B:1', 'B:1+'], 'B', false])
    tab.stop()
  })

  it('saves the edit by the save that waited where the browser has a free connection five seconds after another diagram took the stage: nothing is ended and nothing is sent twice', async () => {
    const tab = await linked()
    store().renameDocument('B')
    await tick(SAVE_DELAY + A_MOMENT)
    startNew()
    await tick(5000)
    tab.frees()
    await tick(30_000)
    expect([tab.sends, tab.ended, tab.server.holds('checkout')!.name, tab.said]).toEqual([['B:1'], [], 'B', [LET_GO, KEPT]])
    tab.stop()
  })

  it('sends nothing more once the tab has let go of the diagram while its save waited', async () => {
    const tab = await linked()
    store().renameDocument('B')
    await tick(SAVE_DELAY + A_MOMENT)
    disconnectFromWorkspace()
    await tick(BOUND + 10 * NEXT_TRY)
    expect([tab.sends, tab.said]).toEqual([['B:1'], []])
    tab.stop()
  })

  /** The two ways in which a browser says that the tab goes out of sight. */
  const pageLeaves = (): void => void window.dispatchEvent(new Event('pagehide'))
  const tabIsHidden = (): void => {
    const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    document.dispatchEvent(new Event('visibilitychange'))
    hidden.mockRestore()
  }

  it('ends the save that waits as the page leaves and sends the diagram once more at that moment, with what changed meanwhile, as a save that outlives the page; leaving again sends nothing more', async () => {
    const tab = await linked()
    store().renameDocument('B')
    await tick(SAVE_DELAY + A_MOMENT)
    store().updateNode('a', { label: 'Changed while the save waited' })
    tab.answers()
    pageLeaves()
    await tick(0)
    expect([tab.sends, tab.ended]).toEqual([['B:1', 'B:1+'], ['B:1']])
    expect([tab.server.holds('checkout')!.nodes.a.label, tab.fileHoldsStage(), state(), tab.said]).toEqual(['Changed while the save waited', true, 'saved', []])

    pageLeaves()
    tabIsHidden()
    await tick(BOUND + 10 * NEXT_TRY)
    expect([tab.sends, tab.ended, tab.said]).toEqual([['B:1', 'B:1+'], ['B:1'], []])
    tab.stop()
  })

  it('does not end the save that leaves with the page where the page leaves once more or the tab is hidden while it waits: it has its eight seconds, and is then sent again', async () => {
    const tab = await linked()
    store().renameDocument('B')
    await tick(SAVE_DELAY + A_MOMENT)
    pageLeaves()
    await tick(A_MOMENT)
    pageLeaves()
    tabIsHidden()
    await tick(BOUND - 2 * A_MOMENT)
    expect([tab.sends, tab.ended]).toEqual([['B:1', 'B:1+'], ['B:1']])

    await tick(2 * A_MOMENT + NEXT_TRY)
    expect([tab.sends, tab.ended, tab.said, state()]).toEqual([['B:1', 'B:1+', 'B:1'], ['B:1', 'B:1+'], [WAITED], 'error'])
    tab.stop()
  })

  it('ends nothing and sends nothing more where the tab is only hidden while its save waits: the save has its eight seconds and is sent again as in a tab that is seen', async () => {
    const tab = await linked()
    store().renameDocument('B')
    await tick(SAVE_DELAY + A_MOMENT)
    tabIsHidden()
    await tick(BOUND - 2 * A_MOMENT)
    expect([tab.sends, tab.ended, tab.given]).toEqual([['B:1'], [], ['unsaved', 'saving']])

    tab.answers()
    await tick(2 * A_MOMENT + NEXT_TRY)
    expect([tab.sends, tab.ended, tab.given, tab.said, tab.fileHoldsStage()]).toEqual([['B:1', 'B:1'], ['B:1'], ['unsaved', 'saving', 'error', 'saved'], [WAITED], true])
    tab.stop()
  })

  it.each([
    ['the page leaves', pageLeaves],
    ['the tab is hidden', tabIsHidden],
  ])('sends an edit that was not sent yet once, as a save that outlives the page, and nothing where nothing waits, with no save waiting: %s', async (_, leaves) => {
    const tab = await linked()
    tab.answers()
    leaves()
    await tick(A_MOMENT)
    expect(tab.sends).toEqual([])

    store().renameDocument('B')
    leaves()
    await tick(A_MOMENT)
    expect([tab.sends, tab.ended, state(), tab.fileHoldsStage()]).toEqual([['B:1+'], [], 'saved', true])
    await tick(BOUND + 10 * NEXT_TRY)
    expect([tab.sends, tab.ended]).toEqual([['B:1+'], []])
    tab.stop()
  })
})

describe('a look at the file of the workspace that gets no answer', () => {
  const tick = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)
  const store = () => useDoc.getState()
  const state = (): string => useRemote.getState().state

  beforeEach(() => {
    vi.useFakeTimers()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    disconnectFromWorkspace()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  /**
   * A tab linked to the diagram "checkout" of a workspace. Once another hand has written into the file (`written`)
   * the tab looks at the file. Its looks wait: none is answered until `answers`, and each ends when its own signal
   * ends it. What is told: how many times the tab looked, and every sentence that was raised.
   */
  async function linked() {
    const server = workspace({ checkout: storeys() })
    expect(await openWorkspaceDiagram('checkout')).toBe(true)
    useUI.setState({ toasts: [] })
    const said: string[] = []
    const stop = useUI.subscribe((ui) => {
      for (const toast of ui.toasts) if (!said.includes(toast.message)) said.push(toast.message)
    })
    const told = { looks: 0 }
    let waits = true
    const ask = globalThis.fetch
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) !== '/api/diagrams/checkout' || (init?.method ?? 'GET') !== 'GET') return ask(input, init)
      told.looks += 1
      return waits ? neverAnswered(init) : ask(input, init)
    })
    /** Another hand writes into the file, and the tab hears of it. */
    const written = (): void => {
      const held = server.holds('checkout')!
      server.change('checkout', { ...held, nodes: { ...held.nodes, a: { ...held.nodes.a, label: 'by another' } } })
    }
    const fileHoldsStage = (): boolean => serializeDocument(server.holds('checkout')!) === serializeDocument(store().doc)
    return { server, told, said, fileHoldsStage, written, answers: () => void (waits = false), stop }
  }

  it('ends the look after eight seconds and looks once more three seconds later: the stage then shows what the other hand wrote', async () => {
    const tab = await linked()
    tab.written()
    await tick(BOUND - A_MOMENT)
    expect([tab.told.looks, state(), store().doc.nodes.a.label]).toEqual([1, 'saved', 'Box'])
    await tick(2 * A_MOMENT)
    expect([tab.told.looks, state()]).toEqual([1, 'error'])

    tab.answers()
    await tick(NEXT_TRY)
    expect([tab.told.looks, state(), store().doc.nodes.a.label, tab.fileHoldsStage()]).toEqual([2, 'saved', 'by another', true])
    await tick(10 * NEXT_TRY)
    expect(tab.told.looks).toBe(2)
    tab.stop()
  })

  it('sends no save while the look waits, and once the look has ended saves what the person changed meanwhile on top of what the other hand wrote, with nothing said of a change elsewhere', async () => {
    const tab = await linked()
    tab.written()
    store().renameDocument('Mine')
    await tick(BOUND - A_MOMENT)
    expect([tab.told.looks, tab.server.written, tab.server.refused]).toEqual([1, [], []])

    tab.answers()
    await tick(A_MOMENT + NEXT_TRY + 10 * SAVE_DELAY)
    expect([store().doc.name, store().doc.nodes.a.label, tab.server.holds('checkout')!.name, tab.fileHoldsStage(), state()]).toEqual(['Mine', 'by another', 'Mine', true, 'saved'])
    expect(tab.said).not.toContain(CHANGED)
    tab.stop()
  })

  it('does not look a third time where the second look gets no answer either', async () => {
    const tab = await linked()
    tab.written()
    await tick(2 * BOUND + NEXT_TRY + 10 * NEXT_TRY)
    expect([tab.told.looks, state()]).toEqual([2, 'error'])
    tab.stop()
  })

  it('looks once where the answer comes a moment before the eight seconds are over', async () => {
    const tab = await linked()
    tab.answers()
    tab.server.heldBack(diagramAt('checkout'))
    tab.written()
    await tick(BOUND - 2 * A_MOMENT)
    expect([tab.told.looks, store().doc.nodes.a.label]).toEqual([1, 'Box'])

    await tab.server.answers(diagramAt('checkout'))
    expect([tab.told.looks, store().doc.nodes.a.label, state()]).toEqual([1, 'by another', 'saved'])
    await tick(BOUND + 10 * NEXT_TRY)
    expect(tab.told.looks).toBe(1)
    tab.stop()
  })

  it('looks no more once the tab has let go of the diagram while its look waited', async () => {
    const tab = await linked()
    tab.written()
    await tick(A_MOMENT)
    disconnectFromWorkspace()
    await tick(BOUND + 10 * NEXT_TRY)
    expect(tab.told.looks).toBe(1)
    tab.stop()
  })
})
