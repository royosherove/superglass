// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { healthNameWritten } from '../../api/wire.mjs'
import { MAX_TABS } from '../../docTabs/tabs'
import { WHY_NOT } from '../../docTabs/words'
import { createNode } from '../../model/defaults'
import { LINKED_DIAGRAM_CONCEPT } from '../../model/linkedDiagram'
import { serializeDocument } from '../../model/validate'
import { shutdownPersistence } from '../../persistence'
import { diagram, recordToasts } from '../../persistence/testing/app'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { landNext } from '../docTabs/openTabs'
import { useDocTabs } from '../docTabs/store'
import { freshPage, keyOf, open, tabNames } from '../docTabs/testkit'
import { mount, prepare, unmountAll } from '../factory/build/panel/testkit'
import { askAbout, useLinkedQuestion } from './ask'
import { DAY_MS } from './checkDue'
import { LOOK_BOUND_MS } from './kept'
import { LinkedQuestion, TAKES_NO_PRESS_MS } from './LinkedQuestion'
import { ELSEWHERE_BY_FINGER_PX } from './restingPointer'
import { setYes } from './standingYes'
import { ANSWER_IS_NO_DIAGRAM, COPY_COMMANDS, QUESTION, SERVER_SILENT, WAITS } from './words'

vi.mock('../../samples', async () => (await import('../../persistence/testing/app')).fakeSamplesModule())
vi.mock('../../remote/workspaceFolder', () => ({ workspaceFolder: vi.fn(async () => '/home/me/diagrams') }))

const ASKED = { address: 'https://diagrams.example/team/payments.superglass.json', host: 'diagrams.example' }

const NOW = new Date(2026, 11, 5, 14, 30)
const SERVERS = 'Kept in this workspace, this server’s download of 14:02, from diagrams.example: “Payments”.'
const NOBODYS = 'Kept in this workspace, not checked against the address, from diagrams.example: “Payments”.'
/** The card of a copy that the server downloaded itself, at 14:02 of the same day. */
const CARD = { name: 'Payments', host: ASKED.host, fetched: new Date(2026, 11, 5, 14, 2).toISOString(), bytes: 2048, fetchedHere: true }

/** A diagram as the server answers it once it is kept: its card, and the document under an id that its writer chose. */
function served(name: string, id: string, card: Record<string, unknown> = CARD): unknown {
  return { address: ASKED.address, host: ASKED.host, card, document: JSON.parse(serializeDocument({ ...diagram(name), id })) as unknown }
}

const answered = (status: number, body: unknown): Response => ({ ok: status >= 200 && status < 300, status, json: async () => body }) as Response

interface Sent {
  url: string
  init: RequestInit
}

let sent: Sent[]
/** What the server answers to the next request; a request waits while nothing is set. */
let answer: (() => Response) | undefined
/** The requests that wait, each by what answers it. */
let waiting: Array<(response: Response) => void>
let toasts: ReturnType<typeof recordToasts>

const dialog = (): HTMLElement | null => document.querySelector('[role="dialog"]')
const part = (name: string): HTMLElement | null => document.querySelector(`[data-linked-${name}]`)
const yes = (): HTMLButtonElement | null => document.querySelector<HTMLButtonElement>('[data-linked-yes]')
const no = (): HTMLButtonElement => document.querySelector<HTMLButtonElement>('[data-linked-no]')!
const isOpen = (): boolean => useLinkedQuestion.getState().asked !== null && dialog() !== null

/** The pointer is heard at a place of the window. Every element of this page lies at 0, 0. */
function pointerAt(clientX: number, clientY: number): void {
  window.dispatchEvent(new MouseEvent('pointermove', { clientX, clientY }))
}

/** A press of the pointer where it rests, as a browser tells of one: a click with a press behind it. */
function pressAgain(el: Element): void {
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }))
  })
}

/** A press of a pointer that came to the element from somewhere else. */
function press(el: Element): void {
  pointerAt(400, 300)
  pointerAt(0, 0)
  pressAgain(el)
}

/** Enter on the button that has the focus, as a browser tells of it: a click with no press behind it. */
function enterOn(el: Element): void {
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 0 }))
  })
}

function pressBeside(): void {
  act(() => {
    document.querySelector('.k-scrim')!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
  })
}

function escape(): void {
  act(() => {
    ;(document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
  })
}

function wait(ms = TAKES_NO_PRESS_MS): void {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

/** Lets everything that was begun come to its end: the request, the reading, the opening. */
async function settle(): Promise<void> {
  await act(async () => {
    for (let turn = 0; turn < 30; turn++) await Promise.resolve()
  })
}

function ask(asked = ASKED): void {
  act(() => askAbout(asked))
}

/** A diagram in a tab of its own beside the one in front, as "New tab" makes one. */
function openBeside(name: string): void {
  landNext('tab')
  open(diagram(name))
}

beforeEach(() => {
  prepare()
  freshPage()
  toasts = recordToasts()
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  localStorage.removeItem('superglass.linked.yes.v1')
  localStorage.removeItem('superglass.linked.checks.v1')
  sent = []
  answer = undefined
  waiting = []
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: RequestInit) => {
      sent.push({ url, init })
      return new Promise<Response>((resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new DOMException('The request was ended.', 'AbortError')))
        if (answer) resolve(answer())
        else waiting.push(resolve)
      })
    }),
  )
  mount(<LinkedQuestion />)
})

afterEach(() => {
  act(() => useLinkedQuestion.setState({ asked: null }))
  unmountAll()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  shutdownPersistence()
  toasts.stop()
})

describe('the question before a linked diagram is downloaded', () => {
  it('is not there until a person is asked', () => {
    expect(dialog()).toBeNull()
  })

  it('has a title of fixed words, and says what a yes does', () => {
    ask()
    expect(dialog()!.querySelector('.k-dialog__title')!.textContent).toBe('Download a linked diagram?')
    expect(part('stays')).toBeNull()
    expect(part('does')!.textContent).toBe(QUESTION.does)
  })

  it('says under that, before the yes, what going inside a shape that links to this address does from then on and what switches it off', () => {
    ask()
    expect(part('later')!.textContent).toBe(QUESTION.later)
    expect(part('later')!.textContent).toContain('A changed diagram is downloaded and kept beside your copy, which stays as it is until you update it.')
    expect(part('does')!.compareDocumentPosition(part('later')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('says the same of an address that a host named', () => {
    act(() => askAbout(ASKED, true))
    expect(part('later')!.textContent).toBe(QUESTION.later)
  })

  it('shows the host alone on a line of its own, whole to its last label however long it is, and the whole address', () => {
    const host = `${'a'.repeat(60)}.${'b'.repeat(60)}.${'c'.repeat(60)}.last-label.example`
    expect(host.length).toBeGreaterThanOrEqual(200)
    const address = `https://${host}/team/payments.superglass.json`
    ask({ address, host })
    expect(part('host')!.textContent).toBe(host)
    expect(part('host')!.tagName).toBe('P')
    expect(part('host')!.className).toBe('linked-ask__place')
    expect(part('address')!.textContent).toBe(address)
    expect(dialog()!.querySelector('.k-dialog__title')!.textContent).not.toContain('example')
  })

  it('says that a host’s letters are shown as the computer reads them, only where they are', () => {
    ask()
    expect(dialog()!.textContent).not.toContain(QUESTION.lookAlike)
    act(() => useLinkedQuestion.setState({ asked: null }))
    ask({ address: 'https://xn--exmple-4nf.com/d.json', host: 'xn--exmple-4nf.com' })
    expect(dialog()!.textContent).toContain(QUESTION.lookAlike)
  })

  it('gives the focus to "Not now"', () => {
    ask()
    expect(no().textContent).toBe('Not now')
    expect(document.activeElement).toBe(no())
  })

  it('takes Enter on "Not now" for a no at once, and sends nothing', () => {
    ask()
    enterOn(no())
    expect(isOpen()).toBe(false)
    expect(sent).toEqual([])
  })

  it('takes Esc for a no at once, and sends nothing', () => {
    ask()
    escape()
    expect(isOpen()).toBe(false)
    expect(sent).toEqual([])
  })

  it('keeps Esc from every listener of its own kind that was laid after the question came', () => {
    ask()
    const heard = vi.fn()
    window.addEventListener('keydown', heard, true)
    escape()
    window.removeEventListener('keydown', heard, true)
    expect(heard).not.toHaveBeenCalled()
    expect(isOpen()).toBe(false)
  })

  /** A key as a browser tells of it: `repeat` says that it went down a while ago and is held since. */
  function keyDown(key: string, repeat: boolean): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key, repeat, bubbles: true, cancelable: true })
    act(() => {
      ;(document.activeElement ?? document.body).dispatchEvent(event)
    })
    return event
  }

  it('hears nothing of a key that was down before it stood, however long the key is held: Enter presses no button, Esc does not leave it, and no listener laid after it is told', () => {
    ask()
    const laidAfter = vi.fn()
    window.addEventListener('keydown', laidAfter, true)
    // A browser makes no press of a key whose keydown was taken.
    expect(keyDown('Enter', true).defaultPrevented).toBe(true)
    expect(keyDown('Escape', true).defaultPrevented).toBe(true)
    wait()
    expect(keyDown('Enter', true).defaultPrevented).toBe(true)
    expect(keyDown('Escape', true).defaultPrevented).toBe(true)
    window.removeEventListener('keydown', laidAfter, true)
    expect(laidAfter).not.toHaveBeenCalled()
    expect(isOpen()).toBe(true)
  })

  it('hears a key once it is pressed anew while the question stands, and its repeats after that', () => {
    ask()
    const laidAfter = vi.fn()
    window.addEventListener('keydown', laidAfter, true)
    keyDown('Enter', false)
    keyDown('Enter', true)
    window.removeEventListener('keydown', laidAfter, true)
    expect(laidAfter).toHaveBeenCalledTimes(2)
    // Esc was not pressed anew yet: held from before, it leaves nothing.
    keyDown('Escape', true)
    expect(isOpen()).toBe(true)
    keyDown('Escape', false)
    expect(isOpen()).toBe(false)
  })

  it('takes no press for its first 700 ms: not on "Download", not on "Not now", not on the close button, not beside the dialog', () => {
    expect(TAKES_NO_PRESS_MS).toBe(700)
    ask()
    expect(yes()!.getAttribute('aria-disabled')).toBe('true')
    press(yes()!)
    enterOn(yes()!)
    press(no())
    press(dialog()!.querySelector('.k-dialog__head button')!)
    pressBeside()
    wait(TAKES_NO_PRESS_MS - 1)
    press(yes()!)
    pressBeside()
    expect(isOpen()).toBe(true)
    expect(sent).toEqual([])
    expect(dialog()!.querySelector('[data-takes-presses]')!.getAttribute('data-takes-presses')).toBe('false')
  })

  it('keeps the focus on "Not now" through a press in its first 700 ms, so Enter still says no after it', () => {
    ask()
    const down = (): boolean => {
      const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
      act(() => {
        dialog()!.dispatchEvent(event)
      })
      return event.defaultPrevented
    }
    expect(down()).toBe(true)
    expect(document.activeElement).toBe(no())
    wait()
    expect(down()).toBe(false)
  })

  it('takes a press after that: beside the dialog and on "Not now" it is a no', () => {
    ask()
    wait()
    expect(dialog()!.querySelector('[data-takes-presses]')!.getAttribute('data-takes-presses')).toBe('true')
    expect(yes()!.hasAttribute('aria-disabled')).toBe(false)
    pressBeside()
    expect(isOpen()).toBe(false)
    ask()
    wait()
    press(no())
    expect(isOpen()).toBe(false)
    expect(sent).toEqual([])
  })

  it('sends ONE request on "Download", with the address it showed, says that it runs and offers "Stop"', () => {
    ask()
    wait()
    const shown = part('address')!.textContent
    press(yes()!)
    expect(sent).toHaveLength(1)
    expect(sent[0].url).toBe('/api/linked')
    expect(sent[0].init.method).toBe('POST')
    expect(JSON.parse(sent[0].init.body as string)).toEqual({ address: shown, do: 'fetch' })
    expect(dialog()!.querySelector('[role="status"]')!.textContent).toBe('Downloading…')
    expect(no().textContent).toBe('Stop')
    expect(document.activeElement).toBe(no())
  })

  it('keeps "Download" in its place while it downloads, dim: a second press there sends nothing and stops nothing', () => {
    ask()
    wait()
    press(yes()!)
    expect(yes()!.textContent).toBe('Download')
    expect(yes()!.getAttribute('aria-disabled')).toBe('true')
    press(yes()!)
    wait()
    press(yes()!)
    expect(sent).toHaveLength(1)
    expect(dialog()!.querySelector('[role="status"]')!.textContent).toBe('Downloading…')
  })

  it('takes no press on "Download" of a pointer that has not moved since the question came up under it, and says why over its buttons; the pointer that moved is taken, and the sentence goes', () => {
    pointerAt(0, 0)
    ask()
    wait()
    pressAgain(yes()!)
    pressAgain(yes()!)
    expect(sent).toHaveLength(0)
    expect(part('waits')!.textContent).toBe(WAITS.pointer)
    expect(part('waits')!.parentElement!.className).toBe('k-dialog__foot')
    // Less than a hand at rest moves it.
    pointerAt(3, 3)
    pressAgain(yes()!)
    expect(sent).toHaveLength(0)
    pointerAt(6, 0)
    pressAgain(yes()!)
    expect(sent).toHaveLength(1)
    expect(part('waits')).toBeNull()
  })

  it('takes a key on "Download" while the pointer rests where the question came up', () => {
    pointerAt(0, 0)
    ask()
    wait()
    enterOn(yes()!)
    expect(sent).toHaveLength(1)
    expect(part('waits')).toBeNull()
  })

  it('ends the request at "Stop" and opens nothing', async () => {
    ask()
    wait()
    press(yes()!)
    const before = tabNames()
    press(no())
    await settle()
    expect(sent[0].init.signal!.aborted).toBe(true)
    expect(isOpen()).toBe(false)
    expect(tabNames()).toEqual(before)
    expect(toasts.messages()).toEqual([])
  })

  it('keeps the sentences of the asking in the body while it downloads, not seen and not said, with the line that says it downloads in their room', () => {
    ask()
    wait()
    expect([part('does')!.hasAttribute('aria-hidden'), part('later')!.hasAttribute('aria-hidden')]).toEqual([false, false])
    press(yes()!)
    expect([part('does')!.textContent, part('later')!.textContent]).toEqual([QUESTION.does, QUESTION.later])
    expect([part('does')!.getAttribute('aria-hidden'), part('later')!.getAttribute('aria-hidden')]).toEqual(['true', 'true'])
    expect(part('does')!.closest('.linked-ask__body')).not.toBeNull()
    expect(part('does')!.nextElementSibling).toBe(part('later'))
    const runs = dialog()!.querySelector('[role="status"]')!
    expect([runs.parentElement, runs.hasAttribute('aria-hidden')]).toEqual([part('does')!.parentElement, false])
    expect([yes()!.textContent, yes()!.getAttribute('aria-disabled')]).toEqual(['Download', 'true'])
  })

  it('lets the sentences of the asking go once the answer came', async () => {
    ask()
    wait()
    press(yes()!)
    await act(async () => waiting[0](answered(500, { error: '…', code: 'failed' })))
    await settle()
    expect([part('does'), part('later'), part('says')!.textContent]).toEqual([null, null, 'Something went wrong on the server, and nothing was downloaded.'])
  })

  it('stays at a press beside it in the first moment after "Download": the one request runs on; after that moment the press leaves and ends the request', async () => {
    ask()
    wait()
    press(yes()!)
    pressBeside()
    expect([isOpen(), sent.length, sent[0].init.signal!.aborted]).toEqual([true, 1, false])
    expect(dialog()!.querySelector('[role="status"]')!.textContent).toBe('Downloading…')
    wait()
    pressBeside()
    await settle()
    expect([isOpen(), sent.length, sent[0].init.signal!.aborted]).toEqual([false, 1, true])
  })

  it('stays at a press on its cross in the first moment after "Download", and leaves at one after it', () => {
    ask()
    wait()
    press(yes()!)
    const cross = dialog()!.querySelector<HTMLButtonElement>('.k-dialog__head button')!
    press(cross)
    expect([isOpen(), sent[0].init.signal!.aborted]).toEqual([true, false])
    wait()
    press(cross)
    expect(isOpen()).toBe(false)
  })

  it('stays at a press beside it in the first moment after the answer came and shows what the host answered; after that moment the press leaves', async () => {
    ask()
    wait()
    press(yes()!)
    wait()
    await act(async () => waiting[0](answered(500, { error: '…', code: 'failed' })))
    await settle()
    pressBeside()
    expect([isOpen(), part('says')!.textContent, sent.length]).toEqual([true, 'Something went wrong on the server, and nothing was downloaded.', 1])
    wait()
    pressBeside()
    expect(isOpen()).toBe(false)
  })

  it('ends the request where the question is left by Esc while it runs', async () => {
    ask()
    wait()
    press(yes()!)
    escape()
    await settle()
    expect(sent[0].init.signal!.aborted).toBe(true)
    expect(isOpen()).toBe(false)
  })
})

describe('a diagram that came', () => {
  it('opens in a new tab, named as the document is, under an id of the page’s own, and the app says where it came from', async () => {
    const cameFrom = useDoc.getState().doc.name
    answer = () => answered(201, served('Payments', 'linked.d_trusted1'))
    ask()
    wait()
    press(yes()!)
    await settle()
    expect(tabNames()).toEqual([cameFrom, 'Payments*'])
    expect(useDoc.getState().doc.id).toMatch(/^linked\.d_[a-z0-9]{8}$/)
    expect(useDoc.getState().doc.id).not.toBe('linked.d_trusted1')
    expect(toasts.messages()).toEqual(['Kept in this workspace, your download of 14:02, from diagrams.example: “Payments”.'])
    // The browser remembers the yes to this very copy, by the workspace's folder and the address.
    expect(JSON.parse(localStorage.getItem('superglass.linked.yes.v1')!)).toEqual({ '/home/me/diagrams': { [ASKED.address]: Date.parse(CARD.fetched) } })
    expect(isOpen()).toBe(false)
    expect(sent).toHaveLength(1)
  })

  it.each<[string, number, boolean, string]>([
    ['a copy that the server found in its folder and asked nobody for', 200, false, NOBODYS],
    ['a copy that the server kept from a download before this one', 200, true, SERVERS],
    ['an answer that says "downloaded" of a copy the server does not know as its own', 201, false, NOBODYS],
  ])('remembers no yes for %s, and never says "your download" of it', async (_what, status, fetchedHere, line) => {
    answer = () => answered(status, served('Payments', 'd_theirs', { ...CARD, fetchedHere }))
    ask()
    wait()
    press(yes()!)
    await settle()
    expect(localStorage.getItem('superglass.linked.yes.v1')).toBeNull()
    expect(localStorage.getItem('superglass.linked.checks.v1')).toBeNull()
    expect(toasts.messages()).toEqual([line])
  })

  it('gives the yes to checks of that address with the download, from that moment: the question said so', async () => {
    answer = () => answered(201, served('Payments', 'linked.d_trusted1'))
    ask()
    wait()
    press(yes()!)
    await settle()
    expect(JSON.parse(localStorage.getItem('superglass.linked.checks.v1')!)).toEqual({ '/home/me/diagrams': { [ASKED.address]: Date.now() } })
    expect(sent.map(({ init }) => (JSON.parse(init.body as string) as { do: string }).do)).toEqual(['fetch'])
  })

  it('starts out with nothing to save: the workspace keeps it', async () => {
    answer = () => answered(200, served('Payments', 'd_theirs'))
    ask()
    wait()
    press(yes()!)
    await settle()
    expect(useDoc.getState().dirty).toBe(false)
  })

  /** Asks, says yes and lets the answer come: the id of the drawing that is in front then. */
  async function download(): Promise<string> {
    ask()
    wait()
    press(yes()!)
    await settle()
    return useDoc.getState().doc.id
  }

  it('opens no second tab where the server answers the same copy a second time', async () => {
    answer = () => answered(200, served('Payments', 'd_theirs'))
    const first = await download()
    expect(await download()).toBe(first)
    expect(tabNames()).toHaveLength(2)
    expect(sent).toHaveLength(2)
  })

  it('opens a second tab under another id for a copy that was downloaded at another time', async () => {
    answer = () => answered(200, served('Payments', 'd_theirs'))
    const first = await download()
    answer = () => answered(200, served('Payments', 'd_theirs', { ...CARD, fetched: new Date(2026, 11, 5, 14, 20).toISOString() }))
    const second = await download()
    expect(tabNames()).toHaveLength(3)
    expect(second).not.toBe(first)
    expect([first, second].every((id) => /^linked\.d_[a-z0-9]{8}$/.test(id))).toBe(true)
    expect(sent).toHaveLength(2)
  })

  it('is read again by the page: what is no diagram opens nothing, and the question says so with "Close"', async () => {
    answer = () => answered(200, { address: ASKED.address, host: ASKED.host, card: CARD, document: { format: 'something-else' } })
    const before = tabNames()
    ask()
    wait()
    press(yes()!)
    await settle()
    expect(part('says')!.textContent).toBe(ANSWER_IS_NO_DIAGRAM)
    expect(no().textContent).toBe('Close')
    expect(tabNames()).toEqual(before)
    expect(toasts.messages()).toEqual([])
    press(no())
    expect(isOpen()).toBe(false)
  })

  it('says that the copy is kept and how to open it, and stays with "Close", where a label began to be typed while the server downloaded', async () => {
    const before = tabNames()
    ask()
    wait()
    press(yes()!)
    act(() => useUI.setState({ editing: { type: 'node', id: 'any' } }))
    await act(async () => waiting[0](answered(201, served('Payments', 'd_theirs'))))
    await settle()
    act(() => useUI.setState({ editing: null }))
    expect(tabNames()).toEqual(before)
    expect(isOpen()).toBe(true)
    expect(part('says')!.textContent).toBe('The copy is kept in this workspace. Go inside the shape again to open it.')
    expect(no().textContent).toBe('Close')
    expect(toasts.messages()).toEqual([])
    // The download was the person's own, so the next going inside says so.
    expect(JSON.parse(localStorage.getItem('superglass.linked.yes.v1')!)).toEqual({ '/home/me/diagrams': { [ASKED.address]: Date.parse(CARD.fetched) } })
  })
})

describe('with every tab taken', () => {
  it('asks nothing and sends nothing: the app says what "New tab" says then', () => {
    for (let n = 2; n <= MAX_TABS; n++) openBeside(`Diagram ${n}`)
    ask()
    expect(isOpen()).toBe(false)
    expect(toasts.messages()).toEqual([`${WHY_NOT.full}.`])
    expect(sent).toEqual([])
  })

  it('sends nothing where the last tab was taken while the question stood: the question says the tabs’ own sentence', async () => {
    for (let n = 2; n < MAX_TABS; n++) openBeside(`Diagram ${n}`)
    ask()
    wait()
    openBeside('The last tab')
    const before = tabNames()
    press(yes()!)
    await settle()
    expect(part('says')!.textContent).toBe(`${WHY_NOT.full}.`)
    expect(sent).toEqual([])
    expect(tabNames()).toEqual(before)
  })

  it('opens nothing where the last tab was taken while the download ran', async () => {
    for (let n = 2; n < MAX_TABS; n++) openBeside(`Diagram ${n}`)
    ask()
    wait()
    press(yes()!)
    openBeside('The last tab')
    const before = tabNames()
    waiting[0](answered(200, served('Payments', 'd_theirs')))
    await settle()
    expect(part('says')!.textContent).toBe(`${WHY_NOT.full}.`)
    expect(tabNames()).toEqual(before)
    expect(toasts.messages()).toEqual([])
  })
})

describe('any other answer', () => {
  it.each<[number, Record<string, unknown>, string]>([
    [502, { code: 'not-reached' }, 'The host could not be reached, or it did not send the whole diagram within 20 seconds.'],
    [502, { code: 'host-said', status: 404 }, 'The host has nothing at this address (it answered 404).'],
    [502, { code: 'wrong-type' }, 'What is at this address is no diagram file: the host says it is another kind of thing, such as a web page.'],
    [502, { code: 'not-a-diagram', kind: 'not-json' }, 'What is at this address is not a Superglass diagram.'],
    [409, { code: 'busy' }, 'The server is asking a host about a linked diagram just now. Try again when that has ended.'],
    [429, { code: 'too-many' }, 'The server downloads or checks 6 linked diagrams a minute and 60 an hour at the most, whoever asks. Try again later.'],
    [422, { code: 'refused-address', rule: 'not-public' }, 'The name of that host leads to this computer or to a private network, not to the web.'],
    [403, { code: 'linked-needs-this-computer' }, 'This Superglass server answers other computers too. A linked diagram is downloaded only by a server that answers this computer alone.'],
    [500, { code: 'failed' }, 'Something went wrong on the server, and nothing was downloaded.'],
    [507, { code: 'full' }, `The folder of linked diagrams in this workspace is full, so nothing was downloaded. To make room, choose “${COPY_COMMANDS.list}” in the list of commands and forget copies that you no longer need, or empty its folder .linked.`],
    [507, { code: 'cannot-keep' }, 'The server could not write into the folder of linked diagrams in this workspace, so nothing was kept or changed.'],
    [404, {}, 'No Superglass server that downloads linked diagrams answers here.'],
  ])('%i %j says its sentence in the question, which stays open with "Close", and opens nothing', async (status, body, sentence) => {
    answer = () => answered(status, { error: 'The server’s own sentence, which the page does not show.', ...body })
    const before = tabNames()
    ask()
    wait()
    press(yes()!)
    await settle()
    expect(isOpen()).toBe(true)
    expect(part('says')!.textContent).toBe(sentence)
    expect(part('says')!.getAttribute('role')).toBe('alert')
    expect(dialog()!.textContent).not.toContain('The server’s own sentence')
    expect(no().textContent).toBe('Close')
    expect(yes()).toBeNull()
    expect(part('host')!.textContent).toBe(ASKED.host)
    expect(tabNames()).toEqual(before)
    expect(toasts.messages()).toEqual([])
  })

  it('shows the address a host sends on to on a line of its own, and asks about it anew at a press: a new question, which waits again', async () => {
    answer = () => answered(502, { code: 'sends-on', to: 'https://raw.example/team/payments.superglass.json' })
    ask()
    wait()
    press(yes()!)
    await settle()
    expect(part('says')!.textContent).toBe('The diagram is not at this address: the host names another place. Superglass asked nothing of that place.')
    expect(part('to')!.textContent).toBe('https://raw.example/team/payments.superglass.json')
    expect(part('to')!.className).toBe('linked-ask__place')
    expect(sent).toHaveLength(1)
    expect(part('instead')!.textContent).toBe('Ask about that address instead')
    // A press that was aimed at "Download" a moment ago may land here: for its first 700 ms it is not taken.
    expect(part('instead')!.getAttribute('aria-disabled')).toBe('true')
    press(part('instead')!)
    expect(useLinkedQuestion.getState().asked).toEqual(ASKED)
    wait()
    expect(part('instead')!.getAttribute('aria-disabled')).toBeNull()
    // The press asks for the copy that is kept of that address first, as a press on a shape does: none is.
    answer = () => answered(404, { error: '…', code: 'no-copy' })
    press(part('instead')!)
    await settle()
    expect(sent.map(({ init }) => JSON.parse(init.body as string))).toEqual([
      { address: ASKED.address, do: 'fetch' },
      { address: 'https://raw.example/team/payments.superglass.json', do: 'open' },
    ])
    expect(part('instead')).toBeNull()
    expect(useLinkedQuestion.getState()).toEqual({ asked: { address: 'https://raw.example/team/payments.superglass.json', host: 'raw.example' }, namedByHost: true })
    expect(dialog()!.textContent).toContain('The host of the linked address names this one instead, at this host:')
    expect(dialog()!.textContent).not.toContain('This shape links to a diagram on the web')
    expect(part('host')!.textContent).toBe('raw.example')
    expect(part('says')).toBeNull()
    expect(yes()!.getAttribute('aria-disabled')).toBe('true')
    press(yes()!)
    expect(sent).toHaveLength(2)
    wait()
    press(yes()!)
    expect(sent).toHaveLength(3)
    expect(JSON.parse(sent[2].init.body as string)).toEqual({ address: 'https://raw.example/team/payments.superglass.json', do: 'fetch' })
  })

  it('opens a copy that lies in the folder under the address a host named with no second question, remembers no yes for it, and says that it is not checked', async () => {
    const cameFrom = useDoc.getState().doc.name
    answer = () => answered(502, { code: 'sends-on', to: 'https://raw.example/team/payments.superglass.json' })
    ask()
    wait()
    press(yes()!)
    await settle()
    wait()
    // The folder came with a copy under that address: the server answers it and asks nobody.
    answer = () => answered(200, { address: 'https://raw.example/team/payments.superglass.json', host: 'raw.example', card: { ...CARD, host: 'raw.example', fetchedHere: false }, document: (served('Payments', 'd_theirs') as { document: unknown }).document })
    press(part('instead')!)
    await settle()
    expect(sent.map(({ init }) => (JSON.parse(init.body as string) as { do: string }).do)).toEqual(['fetch', 'open'])
    expect(isOpen()).toBe(false)
    expect(tabNames()).toEqual([cameFrom, 'Payments*'])
    expect(toasts.messages()).toEqual(['Kept in this workspace, not checked against the address, from raw.example: “Payments”.'])
    expect(localStorage.getItem('superglass.linked.yes.v1')).toBeNull()
  })

  it.each<[string, () => void]>([
    ['"Close"', () => press(no())],
    ['Esc', escape],
  ])('ends the look for the kept copy that "Ask about that address instead" began where the question is left by %s: what the server answers after it opens nothing and asks nothing', async (_how, leave) => {
    const before = tabNames()
    answer = () => answered(502, { code: 'sends-on', to: 'https://raw.example/team/payments.superglass.json' })
    ask()
    wait()
    press(yes()!)
    await settle()
    wait()
    // The server's answer to the look for the copy of that address is on its way when the person leaves, and comes all the same.
    vi.mocked(fetch).mockImplementationOnce((url, init) => {
      sent.push({ url: String(url), init: init ?? {} })
      return new Promise<Response>((resolve) => waiting.push(resolve))
    })
    press(part('instead')!)
    await settle()
    expect(sent.map(({ init }) => (JSON.parse(init.body as string) as { do: string }).do)).toEqual(['fetch', 'open'])
    leave()
    expect(isOpen()).toBe(false)
    expect(sent[1].init.signal!.aborted).toBe(true)
    await act(async () => waiting[0](answered(200, served('Payments', 'd_theirs', { ...CARD, fetchedHere: false }))))
    await settle()
    expect(tabNames()).toEqual(before)
    expect(isOpen()).toBe(false)
    expect(toasts.messages()).toEqual([])
  })

  it.each([
    ['the address that was asked', ASKED.address],
    ['an address the page’s own reader does not take', 'https://localhost/d.json'],
    ['an address that is not written as it is kept', 'https://RAW.example/d.json'],
    ['no address at all', 'javascript:alert(1)'],
  ])('offers no other address where the host names %s', async (_what, to) => {
    answer = () => answered(502, { code: 'sends-on', to })
    ask()
    wait()
    press(yes()!)
    await settle()
    expect(part('says')!.textContent).toMatch(/^The diagram is not at this address/)
    expect(part('to')).toBeNull()
    expect(part('instead')).toBeNull()
  })
})

describe('the question about a shape whose host names another address', () => {
  const NAMED = { address: 'https://raw.example/team/payments.superglass.json', host: 'raw.example' }
  const THIRD = { address: 'https://files.example/payments.superglass.json', host: 'files.example' }
  const LINKS = 'Link this shape to that address'
  const CHANGED = 'The link of “Shape sheet” was changed, and Undo brings the old link back. It now links to raw.example.'
  const ASKS = 'Ask about that address instead'
  const sendsOnTo = (to: string) => (): Response => answered(502, { code: 'sends-on', to })
  const noCopy = (): Response => answered(404, { error: '…', code: 'no-copy' })
  /** The copy that the server keeps of the named address, as it answers it: `fetchedHere` says whether this server downloaded it. */
  const keptOfNamed = (fetchedHere: boolean) => (): Response =>
    answered(200, { address: NAMED.address, host: NAMED.host, card: { ...CARD, host: NAMED.host, fetchedHere }, document: (served('Payments', 'd_theirs') as { document: unknown }).document })
  const linkOf = (id: string): string | undefined => useDoc.getState().doc.nodes[id]?.linkedDiagram
  const steps = (): number => useDoc.getState().past.length
  /** Every request of the page in its order: the word and the address that the route of linked diagrams was told, any other by its address. */
  const said = (): string[] =>
    sent.map(({ url, init }) => {
      if (url !== '/api/linked') return url
      const told = JSON.parse(init.body as string) as { do: string; address: string }
      return `${told.do} ${told.address}`
    })

  /** A Diagram shape of the drawing on the stage that links as given. */
  function draw(id: string, linkedDiagram: string): void {
    act(() =>
      useDoc.getState().apply((draft) => {
        draft.nodes[id] = { ...createNode({ layerId: draft.layers[0].id, id, concept: LINKED_DIAGRAM_CONCEPT }), label: `Shape ${id}`, linkedDiagram }
      }),
    )
  }

  /** A press on the shape opened the question (no shape stands behind it where `shape` is null), "Download" was pressed, and the host answered that the diagram is at another address. */
  async function sentOn(to = NAMED.address, shape: string | null = 'sheet'): Promise<void> {
    answer = sendsOnTo(to)
    act(() => askAbout(ASKED, false, shape ?? undefined))
    wait()
    press(yes()!)
    await settle()
  }

  /** The press under the named address, once it takes presses, with what the server answers to it. */
  async function pressUnderNamed(answers: () => Response): Promise<void> {
    wait()
    answer = answers
    press(part('instead')!)
    await settle()
  }

  beforeEach(() => {
    draw('sheet', ASKED.address)
    draw('other', ASKED.address)
    expect([linkOf('sheet'), linkOf('other')]).toEqual([ASKED.address, ASKED.address])
  })

  it('offers one press that links the pressed shape to that address: it writes the address into that shape alone, in one step of Undo, sends one request to the app’s own server, and asks about the address anew as the shape’s own link', async () => {
    await sentOn()
    expect(part('to')!.textContent).toBe(NAMED.address)
    expect(part('instead')!.textContent).toBe(LINKS)
    // One button stands in that place, never two.
    expect([...dialog()!.querySelectorAll('button')].map((button) => button.textContent).filter((name) => name === LINKS || name === ASKS)).toEqual([LINKS])
    const before = steps()
    // A press that was aimed at "Download" a moment ago may land here: in its first moment it writes nothing and sends nothing.
    expect(part('instead')!.getAttribute('aria-disabled')).toBe('true')
    press(part('instead')!)
    expect([linkOf('sheet'), steps(), sent.length]).toEqual([ASKED.address, before, 1])
    await pressUnderNamed(noCopy)
    expect([linkOf('sheet'), linkOf('other'), steps()]).toEqual([NAMED.address, ASKED.address, before + 1])
    expect(said()).toEqual([`fetch ${ASKED.address}`, `open ${NAMED.address}`])
    expect(useLinkedQuestion.getState()).toEqual({ asked: NAMED, namedByHost: false, shape: 'sheet', drawing: useDoc.getState().doc.id, justLinked: true })
    // It is told apart from the first: a title of its own, and it says that the link is written already.
    expect(dialog()!.querySelector('.k-dialog__title')!.textContent).toBe('Download from the address you just linked?')
    expect(dialog()!.textContent).toContain('This shape now links to a diagram on the web, at this host:')
    expect(part('stays')!.textContent).toBe('“Not now” downloads nothing and keeps the new link. Undo brings the old link back.')
    expect(part('stays')!.compareDocumentPosition(part('does')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(dialog()!.textContent).not.toContain('names this one instead')
    expect(part('host')!.textContent).toBe('raw.example')
    expect(part('address')!.textContent).toBe(NAMED.address)
    expect(part('says')).toBeNull()
    expect(part('instead')).toBeNull()
    // The question that follows is a new one: it waits its first moment again, and nothing is downloaded before its own yes.
    expect(yes()!.getAttribute('aria-disabled')).toBe('true')
    press(yes()!)
    expect(sent).toHaveLength(2)
    expect(localStorage.getItem('superglass.linked.yes.v1')).toBeNull()
    expect(toasts.messages()).toEqual([])
    // Undo brings the old link back and Redo the new one, and neither asks anybody.
    act(() => useDoc.getState().undo())
    expect(linkOf('sheet')).toBe(ASKED.address)
    act(() => useDoc.getState().redo())
    expect(linkOf('sheet')).toBe(NAMED.address)
    expect(sent).toHaveLength(2)
  })

  it('takes no press of a pointer that rests where it pressed "Download": three presses at one place download once, link nothing and never ask about the named address; the question says why', async () => {
    await sentOn()
    const before = steps()
    answer = noCopy
    wait(760)
    pressAgain(part('instead')!)
    await settle()
    wait(760)
    pressAgain(part('instead')!)
    await settle()
    expect([linkOf('sheet'), steps()]).toEqual([ASKED.address, before])
    expect(said()).toEqual([`fetch ${ASKED.address}`])
    expect(part('waits')!.textContent).toBe(WAITS.pointer)
  })

  it('takes no tap of a finger that falls close to its tap on "Download": it links nothing, sends nothing and says why; a tap far enough beside links the shape once', async () => {
    /** A tap of a finger on the element, at a place of the window: the finger goes down there, then the browser tells of the press. */
    const tap = (el: Element, clientX: number): void =>
      act(() => {
        window.dispatchEvent(Object.assign(new MouseEvent('pointerdown', { clientX, clientY: 200 }), { pointerType: 'touch' }))
        el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, clientX, clientY: 200 }))
      })
    answer = sendsOnTo(NAMED.address)
    act(() => askAbout(ASKED, false, 'sheet'))
    wait()
    tap(yes()!, 300)
    await settle()
    const before = steps()
    answer = noCopy
    wait(760)
    tap(part('instead')!, 310)
    await settle()
    expect([linkOf('sheet'), steps(), said(), part('waits')!.textContent]).toEqual([ASKED.address, before, [`fetch ${ASKED.address}`], WAITS.pointer])
    tap(part('instead')!, 300 + ELSEWHERE_BY_FINGER_PX)
    await settle()
    expect([linkOf('sheet'), steps(), said()]).toEqual([NAMED.address, before + 1, [`fetch ${ASKED.address}`, `open ${NAMED.address}`]])
  })

  it('links at the press of a pointer that moved, and the question that follows takes no press of that pointer while it rests there: nothing is downloaded from the named address', async () => {
    await sentOn()
    await pressUnderNamed(noCopy)
    expect(useLinkedQuestion.getState().asked).toEqual(NAMED)
    expect(part('waits')).toBeNull()
    wait(760)
    pressAgain(yes()!)
    wait(760)
    pressAgain(yes()!)
    expect(said()).toEqual([`fetch ${ASKED.address}`, `open ${NAMED.address}`])
    expect(part('waits')!.textContent).toBe(WAITS.pointer)
    press(yes()!)
    expect(said()).toEqual([`fetch ${ASKED.address}`, `open ${NAMED.address}`, `fetch ${NAMED.address}`])
  })

  it('takes a key on the button under the named address while the pointer rests there', async () => {
    await sentOn()
    answer = noCopy
    wait()
    pressAgain(part('instead')!)
    expect(part('waits')!.textContent).toBe(WAITS.pointer)
    enterOn(part('instead')!)
    await settle()
    expect(linkOf('sheet')).toBe(NAMED.address)
  })

  it('opens the copy that is kept of that address at once, in a tab of its own, with one request to the app’s own server: no download, no check where this browser keeps no yes for the address, and no yes is given; the tab that it leaves keeps the link and its step of Undo', async () => {
    const cameFrom = useDoc.getState().doc.name
    await sentOn()
    const before = steps()
    await pressUnderNamed(keptOfNamed(false))
    expect(said()).toEqual([`fetch ${ASKED.address}`, `open ${NAMED.address}`])
    expect(isOpen()).toBe(false)
    expect(tabNames()).toEqual([cameFrom, 'Payments*'])
    // The link was written before the tab changed: the drawing that the first tab keeps has it, one step on.
    const left = useDocTabs.getState().kept[keyOf(cameFrom)]
    expect([left.doc.nodes.sheet.linkedDiagram, left.past.length]).toEqual([NAMED.address, before + 1])
    // No question follows to say that the link changed, so the app's one line says it before it speaks of the copy.
    expect(toasts.messages()).toEqual([
      `The link of “Shape sheet” in “${cameFrom}” was changed to this address, and Undo there brings the old link back. Kept in this workspace, not checked against the address, from raw.example: “Payments”.`,
    ])
    expect(useUI.getState().toasts.at(-1)!.tone).toBe('success')
    expect(localStorage.getItem('superglass.linked.yes.v1')).toBeNull()
  })

  it.each<[string, () => Response, string]>([
    ['answers 500', () => answered(500, { error: '…', code: 'failed' }), 'Something went wrong on the server, and nothing was downloaded.'],
    ['answers 429', () => answered(429, { error: '…', code: 'too-many' }), 'The server downloads or checks 6 linked diagrams a minute and 60 an hour at the most, whoever asks. Try again later.'],
    ['is gone', () => answered(404, {}), 'No Superglass server that downloads linked diagrams answers here.'],
  ])('ends the question and says that the link changed where the app’s server %s once the link is written: no question names the old host any more', async (_how, answers, sentence) => {
    await sentOn()
    const before = steps()
    await pressUnderNamed(answers)
    expect([linkOf('sheet'), steps()]).toEqual([NAMED.address, before + 1])
    expect(isOpen()).toBe(false)
    expect(toasts.messages()).toEqual([`${CHANGED} ${sentence}`])
  })

  it('takes no second press while the look for the kept copy runs: the Enter key held on the button writes the link once, sends one request, and neither closes nor answers the question that follows', async () => {
    await sentOn()
    wait()
    const before = steps()
    vi.mocked(fetch).mockImplementationOnce((url, init) => {
      sent.push({ url: String(url), init: init ?? {} })
      return new Promise<Response>((resolve) => waiting.push(resolve))
    })
    part('instead')!.focus()
    enterOn(part('instead')!)
    expect([part('instead')!.textContent, part('instead')!.getAttribute('aria-disabled')]).toEqual([LINKS, 'true'])
    enterOn(part('instead')!)
    enterOn(part('instead')!)
    expect([linkOf('sheet'), steps(), sent.length]).toEqual([NAMED.address, before + 1, 2])
    await act(async () => waiting[0](noCopy()))
    await settle()
    expect(useLinkedQuestion.getState().asked).toEqual(NAMED)
    // The key is still down: its repeats are not heard by the question that follows.
    const held = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true })
    act(() => void document.activeElement!.dispatchEvent(held))
    expect([held.defaultPrevented, isOpen(), steps(), sent.length]).toEqual([true, true, before + 1, 2])
    expect(toasts.messages()).toEqual([])
  })

  it('has one check follow the copy that opens, as at every going inside, where an earlier download of that address gave the yes to its checks and a day has gone by: `open` and one `check` for it, and no `fetch`', async () => {
    await setYes(NAMED.address, true, NOW.getTime() - DAY_MS)
    await sentOn()
    wait()
    sent = []
    vi.mocked(fetch).mockImplementation((url, init) => {
      sent.push({ url: String(url), init: init ?? {} })
      if (url === '/api/health') return Promise.resolve(answered(200, { ok: true, name: healthNameWritten(), workspace: '/home/me/diagrams' }))
      const word = (JSON.parse(init!.body as string) as { do: string }).do
      return Promise.resolve(word === 'open' ? keptOfNamed(true)() : answered(200, { address: NAMED.address, host: NAMED.host, card: { ...CARD, host: NAMED.host }, found: 'same' }))
    })
    press(part('instead')!)
    await settle()
    expect(said()).toEqual([`open ${NAMED.address}`, '/api/health', `check ${NAMED.address}`])
    expect(tabNames()).toHaveLength(2)
  })

  it('never takes the focus by itself: the Enter key, held down through the answer, links nothing and sends nothing', async () => {
    answer = sendsOnTo(NAMED.address)
    act(() => askAbout(ASKED, false, 'sheet'))
    wait()
    // "Download" holds the focus and Enter presses it; with the answer that button leaves the question.
    yes()!.focus()
    enterOn(yes()!)
    await settle()
    wait()
    expect(part('instead')!.textContent).toBe(LINKS)
    const held = document.activeElement
    expect(held).not.toBe(part('instead'))
    // The key goes on to whatever holds the focus now: nothing, or the button that leaves the question.
    expect(held === document.body || held === no()).toBe(true)
    if (held === no()) enterOn(held)
    expect([linkOf('sheet'), sent.length]).toEqual([ASKED.address, 1])
  })

  it('is left by Esc, whatever holds the focus, with nothing written and nothing sent', async () => {
    await sentOn()
    wait()
    escape()
    expect([isOpen(), linkOf('sheet'), sent.length]).toEqual([false, ASKED.address, 1])
  })

  it.each<[string, () => void]>([
    ['"Not now"', () => press(no())],
    ['Esc', escape],
  ])('leaves the link written where the question that follows is left by %s, and downloads nothing', async (_how, leave) => {
    await sentOn()
    await pressUnderNamed(noCopy)
    wait()
    leave()
    expect([isOpen(), linkOf('sheet'), sent.length]).toEqual([false, NAMED.address, 2])
  })

  it('ends the look for the kept copy where the question is left before the server answered, and leaves the link written: what the server answers after it opens nothing, and the app says that the link changed', async () => {
    await sentOn()
    wait()
    const before = tabNames()
    vi.mocked(fetch).mockImplementationOnce((url, init) => {
      sent.push({ url: String(url), init: init ?? {} })
      return new Promise<Response>((resolve) => waiting.push(resolve))
    })
    press(part('instead')!)
    await settle()
    expect(linkOf('sheet')).toBe(NAMED.address)
    escape()
    expect(isOpen()).toBe(false)
    expect(sent[1].init.signal!.aborted).toBe(true)
    await act(async () => waiting[0](keptOfNamed(false)()))
    await settle()
    expect([tabNames(), isOpen(), linkOf('sheet')]).toEqual([before, false, NAMED.address])
    expect(toasts.messages()).toEqual([CHANGED])
    expect(useUI.getState().toasts.at(-1)!.tone).toBe('info')
  })

  it.each<[string, number, string]>([
    ['four lines of the app already wait to be closed: the line waits too, so that it is shown', 4, 'error'],
    ['three do: the line goes by itself', 3, 'info'],
  ])('says that the link changed where %s', async (_where, lines, tone) => {
    const standing = Array.from({ length: lines }, () => {
      const line = document.body.appendChild(document.createElement('button'))
      line.className = 'chrome-toast'
      line.dataset.sticky = ''
      return line
    })
    // One more that is on its way out counts for nothing.
    const leaving = document.body.appendChild(document.createElement('button'))
    leaving.className = 'chrome-toast'
    leaving.dataset.sticky = ''
    leaving.dataset.leaving = ''
    try {
      await sentOn()
      wait()
      vi.mocked(fetch).mockImplementationOnce((url, init) => {
        sent.push({ url: String(url), init: init ?? {} })
        return new Promise<Response>((resolve) => waiting.push(resolve))
      })
      press(part('instead')!)
      await settle()
      escape()
      await act(async () => waiting[0](noCopy()))
      await settle()
      expect(toasts.messages()).toEqual([CHANGED])
      expect(useUI.getState().toasts.at(-1)!.tone).toBe(tone)
    } finally {
      for (const line of [...standing, leaving]) line.remove()
    }
  })

  it('ends the look for the kept copy after ten seconds of a server that stays silent: until then the question stands with its button dim, then it goes and the app says that the link changed and that the server has not answered; what the server answers after that opens nothing', async () => {
    const cameFrom = useDoc.getState().doc.name
    await sentOn()
    wait()
    const before = steps()
    // A request waits while nothing is set.
    answer = undefined
    press(part('instead')!)
    await settle()
    wait(LOOK_BOUND_MS - 1)
    await settle()
    expect([isOpen(), part('instead')!.getAttribute('aria-disabled')]).toEqual([true, 'true'])
    expect(toasts.messages()).toEqual([])
    wait(1)
    await settle()
    expect(LOOK_BOUND_MS).toBe(10_000)
    expect(isOpen()).toBe(false)
    expect(toasts.messages()).toEqual([`${CHANGED} ${SERVER_SILENT}`])
    expect(useUI.getState().toasts.at(-1)!.tone).toBe('error')
    expect([linkOf('sheet'), steps()]).toEqual([NAMED.address, before + 1])
    await act(async () => waiting.at(-1)!(keptOfNamed(true)()))
    await settle()
    expect([useDoc.getState().doc.name, toasts.messages().length]).toEqual([cameFrom, 1])
  })

  it('stands as the button of today where no shape stands behind the question, and writes nothing', async () => {
    await sentOn(NAMED.address, null)
    expect(part('instead')!.textContent).toBe(ASKS)
    const drawn = useDoc.getState().doc
    await pressUnderNamed(noCopy)
    expect(useDoc.getState().doc).toBe(drawn)
    expect(useLinkedQuestion.getState()).toEqual({ asked: NAMED, namedByHost: true })
  })

  it('links to a named address of the 300 letters that a drawing keeps of a link, and stands as the button of today for one of 301, which it asks about as today', async () => {
    const ofLength = (letters: number): string => `https://raw.example/${'a'.repeat(letters - 'https://raw.example/'.length)}`
    await sentOn(ofLength(300))
    expect(part('instead')!.textContent).toBe(LINKS)
    act(() => useLinkedQuestion.setState({ asked: null }))
    await sentOn(ofLength(301))
    expect(part('to')!.textContent).toBe(ofLength(301))
    expect(part('instead')!.textContent).toBe(ASKS)
    const drawn = useDoc.getState().doc
    await pressUnderNamed(noCopy)
    expect(useDoc.getState().doc).toBe(drawn)
    expect(useLinkedQuestion.getState()).toEqual({ asked: { address: ofLength(301), host: 'raw.example' }, namedByHost: true })
  })

  it.each<[string, () => void]>([
    ['was removed', () => act(() => useDoc.getState().removeNodes(['sheet']))],
    ['was linked elsewhere', () => draw('sheet', 'https://elsewhere.example/d.json')],
    ['became another kind of shape', () => act(() => useDoc.getState().apply((draft) => void (draft.nodes.sheet.concept = 'service')))],
  ])('stands as the button of today once the shape %s while the question stood: the press writes nothing and asks about the named address as today', async (_what, change) => {
    await sentOn()
    wait()
    expect(part('instead')!.textContent).toBe(LINKS)
    change()
    expect(part('instead')!.textContent).toBe(ASKS)
    const drawn = useDoc.getState().doc
    await pressUnderNamed(noCopy)
    expect(useDoc.getState().doc).toBe(drawn)
    expect(said()).toEqual([`fetch ${ASKED.address}`, `open ${NAMED.address}`])
    expect(useLinkedQuestion.getState()).toEqual({ asked: NAMED, namedByHost: true })
    expect(dialog()!.textContent).toContain('The host of the linked address names this one instead, at this host:')
  })

  it('keeps the drawing with the shape: once another drawing stands on the stage, with a shape of the same id that links to the same address, the button is that of today and the press writes nothing there', async () => {
    await sentOn()
    wait()
    expect(part('instead')!.textContent).toBe(LINKS)
    act(() => void open({ ...diagram('Another'), id: 'd_another' }))
    draw('sheet', ASKED.address)
    expect(part('instead')!.textContent).toBe(ASKS)
    const drawn = useDoc.getState().doc
    await pressUnderNamed(noCopy)
    expect(useDoc.getState().doc).toBe(drawn)
    expect(linkOf('sheet')).toBe(ASKED.address)
    expect(useLinkedQuestion.getState()).toEqual({ asked: NAMED, namedByHost: true })
  })

  it('offers the same press again where the named address sends on in its turn: a chain of hosts needs nothing of its own', async () => {
    await sentOn()
    await pressUnderNamed(noCopy)
    wait()
    answer = sendsOnTo(THIRD.address)
    press(yes()!)
    await settle()
    expect(part('instead')!.textContent).toBe(LINKS)
    await pressUnderNamed(noCopy)
    expect(linkOf('sheet')).toBe(THIRD.address)
    expect(said()).toEqual([`fetch ${ASKED.address}`, `open ${NAMED.address}`, `fetch ${NAMED.address}`, `open ${THIRD.address}`])
    expect(useLinkedQuestion.getState()).toEqual({ asked: THIRD, namedByHost: false, shape: 'sheet', drawing: useDoc.getState().doc.id, justLinked: true })
  })

  describe('shows the host of the named address before the press', () => {
    const LONG_HOST = `${'a'.repeat(60)}.${'b'.repeat(60)}.${'c'.repeat(60)}.${'d'.repeat(55)}.example`
    const view = (): HTMLElement => document.querySelector<HTMLElement>('.k-dialog__body')!

    /**
     * The dialog's body scrolls, and shows what lies from 100 to 300. The named host's line ends at `end` while
     * the body has not scrolled; a sentence under the host, where one is said, ends 40 lower.
     */
    function layOut(end: number, foot = 300, addressEnds?: number): void {
      const from = (top: number, bottom: number): DOMRect => ({ left: 400, right: 800, top, bottom, height: bottom - top }) as DOMRect
      vi.spyOn(window, 'getComputedStyle').mockImplementation((el) => ({ overflowY: el === view() ? 'auto' : 'visible', fontSize: '13px' }) as CSSStyleDeclaration)
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        if (this === view()) return from(100, foot)
        const scrolled = view().scrollTop
        if (this.matches('[data-linked-to-host]')) return from(end - 130 - scrolled, end - scrolled)
        if (addressEnds !== undefined && this.matches('[data-linked-to]')) return from(addressEnds - 40 - scrolled, addressEnds - scrolled)
        return from(end - 130 - scrolled, end + (part('to-look-alike') ? 40 : 0) - scrolled)
      })
    }

    afterEach(() => vi.restoreAllMocks())

    it('on a line of its own, before the whole address, in the font that tells l, 1 and I apart', async () => {
      await sentOn()
      expect(part('to-host')!.textContent).toBe('raw.example')
      expect(part('to-host')!.className).toBe('linked-ask__place')
      expect(part('to-host')!.compareDocumentPosition(part('to')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(dialog()!.textContent).toContain('The host names another address, at this host:')
      expect(part('to-look-alike')).toBeNull()
    })

    it('whole to its last label, however long it is', async () => {
      await sentOn(`https://${LONG_HOST}/x.superglass.json`)
      expect(LONG_HOST).toHaveLength(246)
      expect(part('to-host')!.textContent).toBe(LONG_HOST)
    })

    it('says under it that its letters are shown as the computer reads them, only where they are', async () => {
      await sentOn('https://xn--rw-jia.example/a.json')
      expect(part('to-host')!.textContent).toBe('xn--rw-jia.example')
      expect(part('to-look-alike')!.textContent).toBe(QUESTION.lookAlike)
      expect(part('to-host')!.compareDocumentPosition(part('to-look-alike')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(part('to-look-alike')!.compareDocumentPosition(part('to')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })

    it('scrolls the body so that the end of the host stands at the foot of what is in view once the answer comes', async () => {
      layOut(380)
      await sentOn(`https://${LONG_HOST}/x.superglass.json`)
      expect(view().scrollTop).toBe(80)
    })

    it('scrolls as far as the end of the sentence about its letters where one is said', async () => {
      layOut(380)
      await sentOn('https://xn--rw-jia.example/a.json')
      expect(view().scrollTop).toBe(120)
    })

    it('says under the host that the whole address is below what is in view, where it lies under the foot of the body once the end of the host stands in view', async () => {
      // The body scrolls by 80 to the end of the host; the whole address then ends at 380, under the body's foot at 300.
      layOut(380, 300, 460)
      await sentOn(`https://${LONG_HOST}/x.superglass.json`)
      expect(part('to-below')!.textContent).toBe('The whole address is below what is in view. Scroll down to read it.')
      expect(part('to-below')!.parentElement).toBe(part('to-host')!.parentElement)
      expect(part('to-below')!.compareDocumentPosition(part('to')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })

    it('says nothing of where the whole address is while it is in view', async () => {
      layOut(250, 300, 290)
      await sentOn()
      expect(part('to-below')).toBeNull()
    })

    it('brings the end of the host into view again as the question says why a press was not taken: the sentence takes room from the body', async () => {
      layOut(380)
      await sentOn(`https://${LONG_HOST}/x.superglass.json`)
      wait()
      // The room that the sentence takes moves the end of the host out of view.
      view().scrollTop = 0
      pressAgain(part('instead')!)
      expect(part('waits')!.textContent).toBe(WAITS.pointer)
      expect(view().scrollTop).toBe(80)
    })

    it('leaves the body where it is while the end of the host is in view', async () => {
      layOut(290)
      await sentOn()
      expect(view().scrollTop).toBe(0)
    })

    it.each<[string, number, number]>([
      ['under the foot', 0, 80],
      ['above the head', 290, 80],
    ])('takes no press while the end of the host is %s: the press brings it back into view, writes nothing and sends nothing, and the button waits anew', async (_where, scrolledTo, back) => {
      layOut(380)
      await sentOn(`https://${LONG_HOST}/x.superglass.json`)
      wait()
      const before = steps()
      // The person scrolled the body since.
      view().scrollTop = scrolledTo
      press(part('instead')!)
      expect([linkOf('sheet'), steps(), sent.length]).toEqual([ASKED.address, before, 1])
      expect(view().scrollTop).toBe(back)
      expect(part('waits')!.textContent).toBe(WAITS.brought)
      expect(part('instead')!.getAttribute('aria-disabled')).toBe('true')
      press(part('instead')!)
      expect([linkOf('sheet'), sent.length]).toEqual([ASKED.address, 1])
      await pressUnderNamed(noCopy)
      expect([linkOf('sheet'), steps()]).toEqual([`https://${LONG_HOST}/x.superglass.json`, before + 1])
    })

    it('says from the moment the answer comes that the button takes no press, where the body is too low for the end of the host and the sentence under it; a press writes nothing and says it again', async () => {
      // The last row of the name and the sentence under it are 66 high; the body shows 50.
      layOut(380, 150)
      await sentOn('https://xn--rw-jia.example/a.json')
      expect(part('waits')!.textContent).toBe(WAITS['no-room'])
      const before = steps()
      wait()
      press(part('instead')!)
      expect([linkOf('sheet'), steps(), sent.length]).toEqual([ASKED.address, before, 1])
      expect(part('waits')!.textContent).toBe(WAITS['no-room'])
    })

    it('takes no press while something of the page lies over the end of the host, and says so; with nothing over it the press links the shape', async () => {
      layOut(290)
      await sentOn()
      const before = steps()
      const over = document.createElement('div')
      Object.assign(document, { elementFromPoint: () => over })
      try {
        wait()
        press(part('instead')!)
        expect([linkOf('sheet'), steps(), sent.length]).toEqual([ASKED.address, before, 1])
        expect(part('waits')!.textContent).toBe(WAITS.covered)
        Object.assign(document, { elementFromPoint: () => part('to-host') })
        await pressUnderNamed(noCopy)
        expect([linkOf('sheet'), steps()]).toEqual([NAMED.address, before + 1])
      } finally {
        Reflect.deleteProperty(document, 'elementFromPoint')
      }
    })

    it('takes no press while a line of the app lies over the end of the host, though a pointer goes through such a line, and says so; once the line is gone the press links the shape', async () => {
      layOut(290)
      await sentOn()
      const before = steps()
      // Every element of this page but the host lies where the end of the host lies.
      const line = document.body.appendChild(document.createElement('button'))
      line.className = 'chrome-toast'
      wait()
      press(part('instead')!)
      expect([linkOf('sheet'), steps(), sent.length]).toEqual([ASKED.address, before, 1])
      expect(part('waits')!.textContent).toBe(WAITS.covered)
      line.remove()
      await pressUnderNamed(noCopy)
      expect([linkOf('sheet'), steps()]).toEqual([NAMED.address, before + 1])
    })

    it('takes no press while a pinch shows a part of the window that the end of the host is not in: the page is asked to move there, and the question says why', async () => {
      layOut(290)
      await sentOn()
      const before = steps()
      const moved = vi.fn()
      Object.assign(Element.prototype, { scrollIntoView: moved })
      // The end of the host lies from 264 to 290; the pinch shows the window's first 200 px.
      vi.stubGlobal('visualViewport', { offsetLeft: 0, offsetTop: 0, width: 1280, height: 200 })
      try {
        wait()
        press(part('instead')!)
        expect([linkOf('sheet'), steps(), sent.length]).toEqual([ASKED.address, before, 1])
        expect(moved).toHaveBeenCalled()
        expect(part('waits')!.textContent).toBe(WAITS['no-room'])
        vi.stubGlobal('visualViewport', { offsetLeft: 0, offsetTop: 100, width: 1280, height: 200 })
        await pressUnderNamed(noCopy)
        expect([linkOf('sheet'), steps()]).toEqual([NAMED.address, before + 1])
      } finally {
        Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
      }
    })
  })
})
