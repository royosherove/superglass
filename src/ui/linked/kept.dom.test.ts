// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { healthNameWritten } from '../../api/wire.mjs'
import { drawnAsFile, showLaterNames } from '../../commands/phaseShownTestkit'
import { serializeDocument } from '../../model/validate'
import { shutdownPersistence } from '../../persistence'
import { diagram, recordToasts } from '../../persistence/testing/app'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { mayAskServer } from '../agent/agent'
import { MAX_TABS } from '../../docTabs/tabs'
import { landNext } from '../docTabs/openTabs'
import { bringToFront } from '../docTabs/swap'
import { freshPage, keyOf, open, tabNames } from '../docTabs/testkit'
import { endQuestion, useLinkedQuestion } from './ask'
import { DAY_MS } from './checkDue'
import { goKept } from './kept'
import { useMetCopies } from './opened'
import { setYes } from './standingYes'
import { ANSWER_IS_NO_DIAGRAM } from './words'

vi.mock('../../samples', async () => (await import('../../persistence/testing/app')).fakeSamplesModule())
vi.mock('../../remote/workspaceFolder', () => ({ workspaceFolder: vi.fn(async () => '/home/me/diagrams') }))
vi.mock('../agent/agent', () => ({ mayAskServer: vi.fn(() => true) }))

/**
 * A PERSON'S PRESS ON A DIAGRAM SHAPE WHOSE ADDRESS HAS A KEPT COPY. The press asks the app's server for the
 * copy the workspace keeps, which reaches no host. A copy opens at once, with no question; only where none is
 * kept is the person asked whether to download one.
 */

const ASKED = { address: 'https://diagrams.example/team/payments.superglass.json', host: 'diagrams.example' }
const NOW = new Date(2026, 11, 5, 14, 30)
/** The card of a copy that the server downloaded itself, at 14:02 of the same day. */
const CARD = { name: 'Payments', host: ASKED.host, fetched: new Date(2026, 11, 5, 14, 2).toISOString(), bytes: 2048, fetchedHere: true }

const answered = (status: number, body: unknown): Response => ({ ok: status >= 200 && status < 300, status, json: async () => body }) as Response

/** The server's answer for a kept copy: its card, and the diagram under an id that its writer chose. */
function kept(name: string, card: Record<string, unknown> = CARD, id = 'd_theirs'): Response {
  return answered(200, { address: ASKED.address, host: ASKED.host, card, document: JSON.parse(serializeDocument({ ...diagram(name), id })) as unknown })
}

const fetched = vi.fn<(url: string, init: RequestInit) => Promise<Response>>()
/** Every request of the page: its server says who it is and which folder it serves, and `fetched` answers the route of linked diagrams. */
const page = vi.fn((url: string, init: RequestInit) => (url === '/api/health' ? Promise.resolve(answered(200, { ok: true, name: healthNameWritten(), workspace: '/home/me/diagrams' })) : fetched(url, init)))
let toasts: ReturnType<typeof recordToasts>
let cameFrom: string

/** Every request that was sent: where to, and what it said. */
const sent = (): unknown[] => page.mock.calls.map(([url, init]) => (typeof init.body === 'string' ? [url, JSON.parse(init.body)] : [url]))

beforeEach(() => {
  freshPage()
  toasts = recordToasts()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  fetched.mockReset()
  page.mockClear()
  vi.stubGlobal('fetch', page)
  vi.mocked(mayAskServer).mockReturnValue(true)
  useMetCopies.setState({ met: {} })
  localStorage.removeItem('superglass.linked.yes.v1')
  localStorage.removeItem('superglass.linked.checks.v1')
  cameFrom = useDoc.getState().doc.name
})

afterEach(() => {
  drawnAsFile()
  useLinkedQuestion.setState({ asked: null })
  vi.unstubAllGlobals()
  vi.useRealTimers()
  shutdownPersistence()
  toasts.stop()
})

describe('going inside a Diagram shape whose address has a kept copy', () => {
  it('opens the copy at once in a tab of its own: one request that says "open", no question, and the app says where it came from and who downloaded it', async () => {
    fetched.mockResolvedValue(kept('Payments'))
    await goKept(ASKED)
    expect(sent()).toEqual([['/api/linked', { address: ASKED.address, do: 'open' }]])
    expect(useLinkedQuestion.getState().asked).toBeNull()
    expect(tabNames()).toEqual([cameFrom, 'Payments*'])
    expect(toasts.messages()).toEqual(['Kept in this workspace, this server’s download of 14:02, from diagrams.example: “Payments”.'])
  })

  it('starts the copy out with nothing to save: the workspace keeps it', async () => {
    fetched.mockResolvedValue(kept('Payments'))
    await goKept(ASKED)
    expect(useDoc.getState().dirty).toBe(false)
  })

  it('says of a copy that the server found in the folder that it is not checked against the address, and names no time', async () => {
    fetched.mockResolvedValue(kept('Payments', { ...CARD, fetchedHere: false }))
    await goKept(ASKED)
    expect(toasts.messages()).toEqual(['Kept in this workspace, not checked against the address, from diagrams.example: “Payments”.'])
  })

  it('says "your download" of a copy the server found in the folder where this browser remembers the person’s yes to that very copy', async () => {
    localStorage.setItem('superglass.linked.yes.v1', JSON.stringify({ '/home/me/diagrams': { [ASKED.address]: Date.parse(CARD.fetched) } }))
    fetched.mockResolvedValue(kept('Payments', { ...CARD, fetchedHere: false }))
    await goKept(ASKED)
    expect(toasts.messages()).toEqual(['Kept in this workspace, your download of 14:02, from diagrams.example: “Payments”.'])
  })

  it('remembers what it met of the address, for whoever draws a line of it', async () => {
    fetched.mockResolvedValue(kept('Payments'))
    await goKept(ASKED)
    expect(useMetCopies.getState().met).toEqual({ [ASKED.address]: { name: 'Payments', fetched: Date.parse(CARD.fetched), own: false, here: true, changed: false, previous: false } })
  })

  it('gives the copy an id of the page’s own making, never the one its document names', async () => {
    fetched.mockResolvedValue(kept('Payments', CARD, 'linked.d_trusted1'))
    await goKept(ASKED)
    expect(useDoc.getState().doc.id).toMatch(/^linked\.d_[a-z0-9]{8}$/)
    expect(useDoc.getState().doc.id).not.toBe('linked.d_trusted1')
  })

  it('goes to the copy’s own tab where the same copy is opened a second time', async () => {
    fetched.mockResolvedValue(kept('Payments'))
    await goKept(ASKED)
    const id = useDoc.getState().doc.id
    await bringToFront(keyOf(cameFrom))
    toasts.clear()
    await goKept(ASKED)
    expect(tabNames()).toEqual([cameFrom, 'Payments*'])
    expect(useDoc.getState().doc.id).toBe(id)
    expect(toasts.messages()).toEqual(['Kept in this workspace, this server’s download of 14:02, from diagrams.example: “Payments”.'])
    expect(page).toHaveBeenCalledTimes(2)
  })

  it('says that the person is in it where the copy in front links to itself', async () => {
    fetched.mockResolvedValue(kept('Payments'))
    await goKept(ASKED)
    toasts.clear()
    await goKept(ASKED)
    expect(tabNames()).toEqual([cameFrom, 'Payments*'])
    expect(toasts.messages()).toEqual(['This shape links to the diagram you are in.'])
  })

  it('opens a copy that was downloaded at another time beside the first, under another id', async () => {
    fetched.mockResolvedValueOnce(kept('Payments'))
    await goKept(ASKED)
    const first = useDoc.getState().doc.id
    await bringToFront(keyOf(cameFrom))
    fetched.mockResolvedValueOnce(kept('Payments', { ...CARD, fetched: new Date(2026, 11, 5, 14, 20).toISOString() }))
    await goKept(ASKED)
    expect(tabNames()).toHaveLength(3)
    expect(useDoc.getState().doc.id).toMatch(/^linked\.d_[a-z0-9]{8}$/)
    expect(useDoc.getState().doc.id).not.toBe(first)
  })

  it('never takes a file opened by hand for the copy, whatever id that file names', async () => {
    landNext('tab')
    open({ ...diagram('Lookalike'), id: 'linked.d_aaaaaaaa' })
    await bringToFront(keyOf(cameFrom))
    fetched.mockResolvedValue(kept('Payments', CARD, 'linked.d_aaaaaaaa'))
    await goKept(ASKED)
    expect([...tabNames()].sort()).toEqual([cameFrom, 'Lookalike', 'Payments*'].sort())
    expect(useDoc.getState().doc.name).toBe('Payments')
    expect(useDoc.getState().doc.id).not.toBe('linked.d_aaaaaaaa')
  })
})

describe('going inside a Diagram shape whose address has no kept copy', () => {
  it('opens the question for that address, and sends nothing more', async () => {
    fetched.mockResolvedValue(answered(404, { error: 'No copy of that diagram is kept.', code: 'no-copy' }))
    await goKept(ASKED)
    expect(useLinkedQuestion.getState()).toEqual({ asked: ASKED, namedByHost: false })
    expect(sent()).toEqual([['/api/linked', { address: ASKED.address, do: 'open' }]])
    expect(tabNames()).toEqual([`${cameFrom}*`])
    expect(toasts.messages()).toEqual([])
  })

  it('tells the question which shape was pressed, and no shape where none was; a question that ends forgets it', async () => {
    fetched.mockResolvedValue(answered(404, { error: '…', code: 'no-copy' }))
    await goKept(ASKED, false, 'sheet')
    expect(useLinkedQuestion.getState()).toEqual({ asked: ASKED, namedByHost: false, shape: 'sheet', drawing: useDoc.getState().doc.id })
    await goKept(ASKED, true)
    expect(useLinkedQuestion.getState().shape).toBeUndefined()
    await goKept(ASKED, false, 'sheet')
    endQuestion()
    expect(useLinkedQuestion.getState().shape).toBeUndefined()
    expect(useLinkedQuestion.getState().drawing).toBeUndefined()
  })

  it('tells the question that the press just linked the shape, where it did', async () => {
    fetched.mockResolvedValue(answered(404, { error: '…', code: 'no-copy' }))
    await goKept(ASKED, false, 'sheet', true)
    expect(useLinkedQuestion.getState()).toEqual({ asked: ASKED, namedByHost: false, shape: 'sheet', drawing: useDoc.getState().doc.id, justLinked: true })
    endQuestion()
    expect(useLinkedQuestion.getState().justLinked).toBeUndefined()
    expect(toasts.messages()).toEqual([])
  })

  it('keeps the drawing with the shape: the question is told no shape where another drawing came onto the stage while the server answered', async () => {
    let answerIt: (response: Response) => void = () => undefined
    fetched.mockImplementationOnce(() => new Promise<Response>((resolve) => (answerIt = resolve)))
    const going = goKept(ASKED, false, 'sheet')
    open({ ...diagram('Another'), id: 'd_another' })
    answerIt(answered(404, { error: '…', code: 'no-copy' }))
    await going
    expect(useLinkedQuestion.getState()).toEqual({ asked: ASKED, namedByHost: false })
  })
})

describe('what else may come of asking for the kept copy', () => {
  it('reads the answer again: what is no diagram opens nothing, and the app says so', async () => {
    fetched.mockResolvedValue(answered(200, { address: ASKED.address, host: ASKED.host, card: CARD, document: { format: 'something-else' } }))
    await goKept(ASKED)
    expect(tabNames()).toEqual([`${cameFrom}*`])
    expect(toasts.messages()).toEqual([ANSWER_IS_NO_DIAGRAM])
    expect(useLinkedQuestion.getState().asked).toBeNull()
    expect(useMetCopies.getState().met).toEqual({})
  })

  it('says the sentence of any other answer, and neither asks nor opens anything', async () => {
    fetched.mockResolvedValue(answered(403, { error: 'Not from here.', code: 'linked-needs-this-computer' }))
    await goKept(ASKED)
    expect(toasts.messages()).toEqual(['This Superglass server answers other computers too. A linked diagram is downloaded only by a server that answers this computer alone.'])
    expect(useLinkedQuestion.getState().asked).toBeNull()
    expect(tabNames()).toEqual([`${cameFrom}*`])
  })

  it('sends nothing from a page that no Superglass server serves, and says so', async () => {
    vi.mocked(mayAskServer).mockReturnValue(false)
    await goKept(ASKED)
    expect(page).not.toHaveBeenCalled()
    expect(toasts.messages()).toEqual(['No Superglass server that downloads linked diagrams answers here.'])
    expect(useLinkedQuestion.getState().asked).toBeNull()
  })

  it('lays nothing under a hand that began to type a label while the server answered', async () => {
    fetched.mockImplementationOnce(async () => {
      useUI.setState({ editing: { type: 'node', id: 'any' } })
      return kept('Payments')
    })
    await goKept(ASKED)
    expect(tabNames()).toEqual([`${cameFrom}*`])
    expect(toasts.messages()).toEqual([])
  })

  it.each<[string, () => Response]>([
    ['a copy is kept', () => kept('Payments')],
    ['no copy is kept', () => answered(404, { error: '…', code: 'no-copy' })],
  ])('says that the link changed where the press just linked the shape and a label began to be typed while the server answered (%s): nothing opens and nothing is asked', async (_what, answers) => {
    fetched.mockImplementationOnce(async () => {
      useUI.setState({ editing: { type: 'node', id: 'any' } })
      return answers()
    })
    await goKept(ASKED, false, 'sheet', true)
    expect(tabNames()).toEqual([`${cameFrom}*`])
    expect(useLinkedQuestion.getState().asked).toBeNull()
    expect(toasts.messages()).toEqual(['The link of the shape was changed, and Undo brings the old link back. It now links to diagrams.example.'])
  })

  it('names the shape whose link changed as the stage draws it', async () => {
    vi.mocked(mayAskServer).mockReturnValue(false)
    const [layer] = useDoc.getState().doc.layers
    useDoc.getState().addNode({ id: 'sheet', label: 'Payments', layerId: layer.id, x: 0, z: 0 })
    showLaterNames({ sheet: 'Late payments' })
    await goKept(ASKED, false, 'sheet', true)
    expect(toasts.messages()[0]).toContain('The link of “Late payments” was changed')
  })

  it('says that the link changed before the sentence of a page that no Superglass server serves, where the press just linked the shape', async () => {
    vi.mocked(mayAskServer).mockReturnValue(false)
    await goKept(ASKED, false, 'sheet', true)
    expect(toasts.messages()).toEqual(['The link of the shape was changed, and Undo brings the old link back. It now links to diagrams.example. No Superglass server that downloads linked diagrams answers here.'])
  })

  it('says of an address that a host named, where no copy is kept of it, that the host named it', async () => {
    fetched.mockResolvedValue(answered(404, { error: '…', code: 'no-copy' }))
    await goKept(ASKED, true)
    expect(useLinkedQuestion.getState()).toEqual({ asked: ASKED, namedByHost: true })
  })

  it('ends the question that led to a copy which opened', async () => {
    useLinkedQuestion.setState({ asked: { address: 'https://first.example/d.json', host: 'first.example' }, namedByHost: false })
    fetched.mockResolvedValue(kept('Payments'))
    await goKept(ASKED, true)
    expect(useLinkedQuestion.getState().asked).toBeNull()
    expect(tabNames()).toEqual([cameFrom, 'Payments*'])
  })

  it('does nothing while a label is typed', async () => {
    useUI.setState({ editing: { type: 'node', id: 'any' } })
    await goKept(ASKED)
    expect(page).not.toHaveBeenCalled()
    expect(toasts.messages()).toEqual([])
  })

  it('lets a newer press take the place of one that was not answered yet: one copy opens, once', async () => {
    fetched.mockImplementationOnce((_url, init) => new Promise((_resolve, reject) => init.signal!.addEventListener('abort', () => reject(new DOMException('The request was ended.', 'AbortError')))))
    fetched.mockResolvedValueOnce(kept('Payments'))
    const first = goKept(ASKED)
    await goKept(ASKED)
    await first
    expect(tabNames()).toEqual([cameFrom, 'Payments*'])
    expect(toasts.messages()).toHaveLength(1)
  })
})

describe('going inside a Diagram shape whose kept copy the person said yes to checking', () => {
  const MINUTE = 60 * 1000
  /** The words that were said to the route, in their order, and among them every other request of the page by its address. */
  const words = (): string[] => page.mock.calls.map(([url, init]) => (url === '/api/linked' ? (JSON.parse(init.body as string) as { do: string }).do : url))
  /** Lets what the press put off behind the opened copy happen. */
  const behind = (): Promise<void> => new Promise((done) => setTimeout(done, 0))

  /** The person said yes at 14:30, and the server answers the kept copy to "open" and "no change" to "check". */
  beforeEach(async () => {
    await setYes(ASKED.address, true, NOW.getTime())
    fetched.mockImplementation(async (_url, init) => {
      const asksTheHost = (JSON.parse(init.body as string) as { do: string }).do === 'check'
      return asksTheHost ? answered(200, { address: ASKED.address, host: ASKED.host, card: CARD, found: 'same' }) : kept('Payments')
    })
  })

  it('asks no host a minute short of a day after the yes: the press sends "open" alone', async () => {
    vi.setSystemTime(NOW.getTime() + DAY_MS - MINUTE)
    await goKept(ASKED)
    await behind()
    expect(words()).toEqual(['open'])
  })

  it('sends one "check" behind the copy that opened, a day after the yes and after its server said who it is, and says nothing of it where nothing changed', async () => {
    vi.setSystemTime(NOW.getTime() + DAY_MS)
    await goKept(ASKED)
    await behind()
    expect(words()).toEqual(['open', '/api/health', 'check'])
    expect(tabNames()).toEqual([cameFrom, 'Payments*'])
    expect(toasts.messages()).toHaveLength(1)
    expect(toasts.messages()[0]).toMatch(/^Kept in this workspace, /)
  })

  it('sends no second one that day, however often the person goes inside', async () => {
    vi.setSystemTime(NOW.getTime() + DAY_MS)
    for (let press = 0; press < 3; press++) {
      await goKept(ASKED)
      await behind()
    }
    expect(words()).toEqual(['open', '/api/health', 'check', 'open', 'open'])
  })

  it('does not check a copy that did not open under a hand that began to type while the server answered', async () => {
    vi.setSystemTime(NOW.getTime() + DAY_MS)
    fetched.mockImplementationOnce(async () => {
      useUI.setState({ editing: { type: 'node', id: 'any' } })
      return kept('Payments')
    })
    await goKept(ASKED)
    await behind()
    expect(words()).toEqual(['open'])
  })

  it('does not check a copy for which no tab can be made', async () => {
    vi.setSystemTime(NOW.getTime() + DAY_MS)
    for (let n = tabNames().length + 1; n <= MAX_TABS; n++) {
      landNext('tab')
      open(diagram(`Diagram ${n}`))
    }
    await goKept(ASKED)
    await behind()
    expect(words()).toEqual(['open'])
  })

  it('asks no host where the browser remembers the download of the copy from before and no yes to checks', async () => {
    await setYes(ASKED.address, false, NOW.getTime())
    localStorage.setItem('superglass.linked.yes.v1', JSON.stringify({ '/home/me/diagrams': { [ASKED.address]: Date.parse(CARD.fetched) } }))
    vi.setSystemTime(NOW.getTime() + 400 * DAY_MS)
    await goKept(ASKED)
    await behind()
    expect(words()).toEqual(['open'])
    expect(useMetCopies.getState().met[ASKED.address]?.own).toBe(true)
  })
})
