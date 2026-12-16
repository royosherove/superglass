// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_TABS } from '../../docTabs/tabs'
import { WHY_NOT } from '../../docTabs/words'
import { serializeDocument } from '../../model/validate'
import { shutdownPersistence } from '../../persistence'
import { diagram, recordToasts } from '../../persistence/testing/app'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { landNext } from '../docTabs/openTabs'
import { freshPage, open, tabNames } from '../docTabs/testkit'
import { mount, prepare, unmountAll } from '../factory/build/panel/testkit'
import { askAbout, useLinkedQuestion } from './ask'
import { LinkedQuestion, TAKES_NO_PRESS_MS } from './LinkedQuestion'
import { ANSWER_IS_NO_DIAGRAM, COPY_COMMANDS, QUESTION } from './words'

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

/** A press of the pointer, as a browser tells of one: a click with a press behind it. */
function press(el: Element): void {
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }))
  })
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
