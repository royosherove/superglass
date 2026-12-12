// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getCommand } from '../../commands/registry'
import { endCard, useNewPacks } from '../packs/raised'
import { listedFolders } from './packsListed'
import { layCopiedPacksAtStart } from './start'

/** The look for the workspace's packs when the page starts and whenever its window comes forward, with the server stood in. */

const ROUTER = JSON.stringify({ name: 'Router', hint: 'Sends each request on', group: 'Agents', kind: 'hexagon' })
const pack = (id: string, shapes: string[] = []) => ({ id, name: `${id} pack`, from: null, icons: ['a.svg'], shapes, mark: `mark of ${id}`, left: [], faults: [] })

/** What the server lists now, every address that was asked, and the answers that a row holds back. */
let listed: unknown[] = []
let asked: string[] = []
let answers: 'at once' | 'held' | 'fail' = 'at once'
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
/** Waits until the list was asked for `count` times and what it brought is laid. */
async function laid(count: number): Promise<void> {
  await vi.waitFor(() => expect(lists()).toBe(count), WAIT)
  await vi.dynamicImportSettled()
  await new Promise((resolve) => setTimeout(resolve, 0))
}

beforeEach(() => {
  listed = [pack('one')]
  asked = []
  answers = 'at once'
  letGo = []
  heard = []
  for (const target of [document, window]) {
    const add = target.addEventListener.bind(target)
    vi.spyOn(target, 'addEventListener').mockImplementation((type, listener, options) => {
      if (listener) heard.push([target, type, listener])
      add(type, listener, options)
    })
  }
  vi.stubGlobal('fetch', (address: string) => {
    asked.push(address)
    if (answers === 'fail') return Promise.reject(new TypeError('Failed to fetch'))
    const body = address === '/api/packs' ? { folder: '/w/packs', packs: listed, left: [], unread: null } : { shapes: [{ id: 'router', text: ROUTER, svg: null }] }
    const answer = { ok: true, json: async () => body }
    return answers === 'held' ? new Promise((resolve) => letGo.push(() => resolve(answer))) : Promise.resolve(answer)
  })
})

afterEach(() => {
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

  it('raises one card for the packs that came since the list before', async () => {
    listed = [pack('one'), pack('early')]
    await started()
    listed = [pack('one'), pack('early'), pack('hello', ['router']), pack('late')]
    takesTheKeyboard()
    await laid(2)
    await vi.waitFor(() => expect(useNewPacks.getState().card).toEqual({ heading: '2 new packs installed', names: 'hello pack, late pack', brings: null, press: 'Show in My shapes', folder: 'hello' }))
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
