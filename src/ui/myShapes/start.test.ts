// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getCommand } from '../../commands/registry'
import { endCard, useNewPacks } from '../packs/raised'
import { listedFolders } from './packsListed'
import { isShapeTheme } from '../../art/registry'
import { layCopiedPacksAtStart, lookAtOnce, packsFirstLooked } from './start'

/** The look for the workspace's packs when the page starts and whenever its window comes forward, with the server stood in. */

const ROUTER = JSON.stringify({ name: 'Router', hint: 'Sends each request on', group: 'Agents', kind: 'hexagon' })
const pack = (id: string, shapes: string[] = []) => ({ id, name: `${id} pack`, from: null, icons: ['a.svg'], shapes, mark: `mark of ${id}`, left: [], faults: [] })

/** What the server lists now, every address that was asked, and the answers that a row holds back. */
let listed: unknown[] = []
let asked: string[] = []
let answers: 'at once' | 'held' | 'fail' | 'never' | 'no shapes' = 'at once'
/** Lets the answers go that a row held back. */
let letGo: Array<() => void> = []
/** The listeners that the start laid, taken off again after each row. */
let heard: Array<[EventTarget, string, EventListenerOrEventListenerObject]> = []

const lists = (): number => asked.filter((address) => address === '/api/packs').length
const mark = (): void => {
  document.head.innerHTML = '<meta name="superglass-packs" content="1">'
}
const seen = (state: string): void => {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
}
const takesTheKeyboard = (): boolean => window.dispatchEvent(new Event('focus'))
/** The first look loads the laying with all it reads: a row waits this long for a request at the most. */
const WAIT = { timeout: 25_000 }
/** The clock that the page reads, in ms. Only `passes` moves it: no row waits for a real one. */
let clock = 0
const passes = (ms: number): void => {
  clock += ms
}
/** The page looks once a second at the most. */
const A_SECOND = 1_000
/** Waits until the list was asked for `count` times and what it brought is laid. The clock stands. */
async function answered(count: number): Promise<void> {
  await vi.waitFor(() => expect(lists()).toBe(count), WAIT)
  await vi.dynamicImportSettled()
  await new Promise((resolve) => setTimeout(resolve, 0))
}
/**
 * From here on the row holds the page's timers: a look that the page owes for the end of a second begins only when
 * the row says that the second has ended. The clock that the page reads stays the row's own.
 */
const holdsTheTimers = (): void => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
/** The second ends by the row's hand: what the page owes begins now, and the waits of the row are real ones again. */
const theSecondEnds = (): void => {
  vi.runOnlyPendingTimers()
  vi.useRealTimers()
}
/** The same, and a second passes: the next coming forward of the row is a look. */
async function laid(count: number): Promise<void> {
  await answered(count)
  passes(A_SECOND)
}

beforeEach(() => {
  listed = [pack('one')]
  asked = []
  answers = 'at once'
  letGo = []
  heard = []
  // A row begins a second after the row before it: the look remembers when it last began.
  passes(A_SECOND)
  vi.spyOn(Date, 'now').mockImplementation(() => clock)
  for (const target of [document, window]) {
    const add = target.addEventListener.bind(target)
    vi.spyOn(target, 'addEventListener').mockImplementation((type, listener, options) => {
      if (listener) heard.push([target, type, listener])
      add(type, listener, options)
    })
  }
  vi.stubGlobal('fetch', (address: string, init?: RequestInit) => {
    asked.push(address)
    if (answers === 'fail') return Promise.reject(new TypeError('Failed to fetch'))
    // A server that never answers: the request ends only where its own signal ends it.
    if (answers === 'never' || (answers === 'no shapes' && address !== '/api/packs')) return new Promise((_, refuse) => init?.signal?.addEventListener('abort', () => refuse(init.signal?.reason)))
    const file = address.endsWith('/iconSet') ? { iconSet: { grammar: '{"paper":"#ffffff","ink":"#1b2a4a"}', pictures: [] } } : { shapes: [{ id: 'router', text: ROUTER, svg: null }] }
    const body = address === '/api/packs' ? { folder: '/w/packs', packs: listed, left: [], unread: null } : file
    const answer = { ok: true, json: async () => body }
    return answers === 'held' ? new Promise((resolve) => letGo.push(() => resolve(answer))) : Promise.resolve(answer)
  })
})

afterEach(() => {
  // A look that a row left owed ends here, on a page that is not seen, where it asks nothing: no row begins the look of another.
  Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
  if (vi.isFakeTimers()) theSecondEnds()
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
  for (const [target, type, listener] of heard) target.removeEventListener(type, listener)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.head.innerHTML = ''
  endCard()
})

/** A page that has started: its first list is laid. A card for what an earlier row left listed is put away. */
async function started(): Promise<void> {
  mark()
  layCopiedPacksAtStart()
  await laid(1)
  endCard()
}

// The first row of the file: no list was laid before it.
describe('the first list of a page', () => {
  it('raises no card, also where it came late because the server did not answer as the page started: the packs that stand then are not new', async () => {
    expect(listedFolders()).toBeNull()
    mark()
    answers = 'fail'
    layCopiedPacksAtStart()
    await laid(1)
    answers = 'at once'
    takesTheKeyboard()
    await laid(2)
    expect(listedFolders()).toEqual(new Set(['one']))
    expect(useNewPacks.getState().card).toBeNull()
  })
})

describe('the look for the packs of the workspace', () => {
  it('lays the shapes of a pack that came since the page started when the page is seen again, with no reload', async () => {
    mark()
    layCopiedPacksAtStart()
    await laid(1)
    expect(getCommand('insert.concept.x-hello.router')).toBeUndefined()
    listed = [pack('one'), pack('hello', ['router'])]
    seen('visible')
    await laid(2)
    await vi.waitFor(() => expect(getCommand('insert.concept.x-hello.router')?.title).toBe('Router · hello pack'))
  })

  it('asks for the list once, and for no file, when the window takes the keyboard again and no pack changed', async () => {
    mark()
    layCopiedPacksAtStart()
    await laid(1)
    asked = []
    takesTheKeyboard()
    await laid(1)
    expect(asked).toEqual(['/api/packs'])
  })

  it('asks once for the two events of one coming forward', async () => {
    mark()
    layCopiedPacksAtStart()
    await laid(1)
    seen('visible')
    takesTheKeyboard()
    await laid(2)
    expect(lists()).toBe(2)
  })

  it('asks nothing more while a look is on its way, the first one of the page too', async () => {
    mark()
    answers = 'held'
    layCopiedPacksAtStart()
    await vi.waitFor(() => expect(lists()).toBe(1), WAIT)
    seen('visible')
    takesTheKeyboard()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(lists()).toBe(1)
    // Answered, the look is over: the next coming forward asks.
    answers = 'at once'
    for (const answer of letGo) answer()
    await laid(1)
    takesTheKeyboard()
    await laid(2)
  })

  it('asks the list once for the comings forward of one second, each after the look before was laid, and once more by itself when that second ends: one look is owed for all of them', async () => {
    mark()
    layCopiedPacksAtStart()
    await answered(1)
    holdsTheTimers()
    for (const later of [300, 300, 399]) {
      passes(later)
      seen('visible')
      takesTheKeyboard()
      expect(lists()).toBe(1)
    }
    expect(vi.getTimerCount()).toBe(1)
    // The second ends: the one look that is owed begins, with no further coming forward.
    passes(1)
    theSecondEnds()
    await answered(2)
    // A second more: nothing else was owed.
    passes(A_SECOND)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(lists()).toBe(2)
  })

  it('owes nothing where the page is no longer seen when that second ends: the next coming forward asks', async () => {
    mark()
    layCopiedPacksAtStart()
    await answered(1)
    holdsTheTimers()
    passes(300)
    takesTheKeyboard()
    seen('hidden')
    passes(700)
    theSecondEnds()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(lists()).toBe(1)
    seen('visible')
    await laid(2)
  })

  it('owes no look for a coming forward while a look is on its way', async () => {
    mark()
    answers = 'held'
    layCopiedPacksAtStart()
    await vi.waitFor(() => expect(lists()).toBe(1), WAIT)
    holdsTheTimers()
    seen('visible')
    takesTheKeyboard()
    expect(vi.getTimerCount()).toBe(0)
    vi.useRealTimers()
    answers = 'at once'
    for (const answer of letGo) answer()
    await laid(1)
  })

  it('counts that second from the moment the look before began: a look that was answered late is followed at once', async () => {
    mark()
    answers = 'held'
    layCopiedPacksAtStart()
    await vi.waitFor(() => expect(lists()).toBe(1), WAIT)
    passes(A_SECOND)
    answers = 'at once'
    for (const answer of letGo) answer()
    await answered(1)
    takesTheKeyboard()
    await laid(2)
  })

  it('still asks where the clock was set back since the look before', async () => {
    mark()
    layCopiedPacksAtStart()
    await answered(1)
    passes(-3_600 * A_SECOND)
    takesTheKeyboard()
    await laid(2)
  })

  it('asks nothing when the page is no longer seen', async () => {
    mark()
    layCopiedPacksAtStart()
    await laid(1)
    seen('hidden')
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(lists()).toBe(1)
  })

  it('keeps what was laid, and says nothing, when a look is not answered; the next look asks again', async () => {
    mark()
    listed = [pack('one'), pack('hello', ['router'])]
    layCopiedPacksAtStart()
    await laid(1)
    await vi.waitFor(() => expect(getCommand('insert.concept.x-hello.router')).toBeDefined())
    answers = 'fail'
    takesTheKeyboard()
    await laid(2)
    expect(getCommand('insert.concept.x-hello.router')).toBeDefined()
    answers = 'at once'
    takesTheKeyboard()
    await laid(3)
  })

  it('gives up a list that never answers once it has waited as long as it may: the next coming forward asks again and shows the pack that came meanwhile', async () => {
    await started()
    // The wait of the list's request is stood in by a signal that the row ends itself: no clock is waited for.
    const waited = new AbortController()
    vi.spyOn(AbortSignal, 'timeout').mockReturnValue(waited.signal)
    answers = 'never'
    takesTheKeyboard()
    await vi.waitFor(() => expect(lists()).toBe(2), WAIT)
    answers = 'at once'
    listed = [pack('one'), pack('late')]
    waited.abort()
    await new Promise((resolve) => setTimeout(resolve, 0))
    passes(15 * A_SECOND)
    takesTheKeyboard()
    await laid(3)
    await vi.waitFor(() => expect(useNewPacks.getState().card).toMatchObject({ heading: 'New pack installed', names: 'Pack “late pack”' }))
  })

  it('gives up the shapes of a pack that never come once they have waited as long as the list may: the look ends, and the next coming forward asks again and lays them', async () => {
    await started()
    // The wait of each request is stood in by a signal that the row ends itself: no clock is waited for.
    const waited = new AbortController()
    vi.spyOn(AbortSignal, 'timeout').mockReturnValue(waited.signal)
    answers = 'no shapes'
    listed = [pack('one'), pack('slow', ['router'])]
    takesTheKeyboard()
    await vi.waitFor(() => expect(asked.at(-1)).toMatch(/^\/api\/packs\/slow\/shapes/), WAIT)
    answers = 'at once'
    waited.abort()
    await new Promise((resolve) => setTimeout(resolve, 0))
    passes(15 * A_SECOND)
    takesTheKeyboard()
    await laid(3)
    await vi.waitFor(() => expect(getCommand('insert.concept.x-slow.router')?.title).toBe('Router · slow pack'))
    expect(useNewPacks.getState().card).toMatchObject({ heading: 'New pack installed', names: 'Pack “slow pack”' })
  })

  it('raises one card for the packs that came since the list before', async () => {
    listed = [pack('one'), pack('early')]
    await started()
    listed = [pack('one'), pack('early'), pack('hello', ['router']), pack('late')]
    takesTheKeyboard()
    await laid(2)
    await vi.waitFor(() => expect(useNewPacks.getState().card).toEqual({ heading: '2 new packs installed', names: 'Packs “hello pack”, “late pack”', brings: null, press: 'Show in the Library', folder: 'hello' }))
  })

  it('raises the card at a look that is asked for at once, as after an install by the app itself, though a look ran within the second before', async () => {
    await started()
    takesTheKeyboard()
    await answered(2)
    listed = [pack('one'), pack('late')]
    takesTheKeyboard()
    expect(lists()).toBe(2)
    lookAtOnce()
    await answered(3)
    await vi.waitFor(() => expect(useNewPacks.getState().card).toMatchObject({ heading: 'New pack installed', names: 'Pack “late pack”' }))
  })

  it('lets a look that is asked for at once follow the look that is on its way: a list that was asked for before the pack was written is not the last word', async () => {
    await started()
    answers = 'held'
    takesTheKeyboard()
    await vi.waitFor(() => expect(lists()).toBe(2), WAIT)
    lookAtOnce()
    lookAtOnce()
    expect(lists()).toBe(2)
    listed = [pack('one'), pack('late')]
    answers = 'at once'
    for (const go of letGo) go()
    await answered(3)
    await vi.waitFor(() => expect(useNewPacks.getState().card).toMatchObject({ names: 'Pack “late pack”' }))
    expect(lists()).toBe(3)
  })

  it('asks nothing for a look at once on a page that no server of packs handed out', () => {
    lookAtOnce()
    expect(asked).toEqual([])
  })

  it('raises no card at a look that finds the packs of the look before', async () => {
    await started()
    listed = [pack('one'), pack('late')]
    takesTheKeyboard()
    await laid(2)
    await vi.waitFor(() => expect(useNewPacks.getState().card).not.toBeNull())
    endCard()
    takesTheKeyboard()
    await laid(3)
    expect(useNewPacks.getState().card).toBeNull()
  })

  it('raises no card for a pack that another laying met first, as My shapes does when it opens', async () => {
    await started()
    listed = [pack('one'), pack('late')]
    const { askPacks } = await import('../../extend/packs/client')
    const { layCopiedShapes } = await import('./copiedShapes')
    await layCopiedShapes((await askPacks())!)
    takesTheKeyboard()
    await laid(3)
    expect(useNewPacks.getState().card).toBeNull()
  })

  it('asks nothing and hears nothing on a page that no server of packs handed out', async () => {
    layCopiedPacksAtStart()
    seen('visible')
    takesTheKeyboard()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(asked).toEqual([])
    expect(heard).toEqual([])
  })
})

describe('the icon sets of the packs', () => {
  it('are laid by the look, and the first look of the page is over only when they are: until then a set may be on its way', async () => {
    listed = [{ ...pack('harbor'), iconSet: 'Icon set: 190 from its grammar.' }]
    answers = 'held'
    mark()
    layCopiedPacksAtStart()
    let over = false
    const first = packsFirstLooked().then(() => {
      over = true
    })
    // The list, then the files of the set: each answer is let go by the row.
    for (const address of ['/api/packs', '/api/packs/harbor/iconSet']) {
      await vi.waitFor(() => expect(letGo).toHaveLength(1), WAIT)
      expect(asked.at(-1)).toBe(address)
      expect(over).toBe(false)
      expect(isShapeTheme('x-harbor')).toBe(false)
      letGo.shift()?.()
    }
    await first
    expect(isShapeTheme('x-harbor')).toBe(true)
    ;(await import('./setsOfPacks')).forgetSetsOfPacks()
  })

  it('do not hold the card of a new pack: it is raised while the files of the set are still on their way', async () => {
    await started()
    listed = [pack('one'), { ...pack('harbor'), iconSet: 'Icon set: 190 from its grammar.' }]
    answers = 'held'
    takesTheKeyboard()
    await vi.waitFor(() => expect(letGo).toHaveLength(1), WAIT)
    letGo.shift()?.()
    await vi.waitFor(() => expect(asked.at(-1)).toBe('/api/packs/harbor/iconSet'), WAIT)
    await vi.waitFor(() => expect(useNewPacks.getState().card).toMatchObject({ heading: 'New pack installed', names: 'Pack “harbor pack”' }))
    expect(isShapeTheme('x-harbor')).toBe(false)
    letGo.shift()?.()
    await vi.waitFor(() => expect(isShapeTheme('x-harbor')).toBe(true))
    ;(await import('./setsOfPacks')).forgetSetsOfPacks()
  })
})
