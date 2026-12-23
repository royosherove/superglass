// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { healthNameWritten } from '../../api/wire.mjs'
import { diagramCommands } from '../../commands/defs/diagrams'
import { registerCommands } from '../../commands/registry'
import { MAX_TABS } from '../../docTabs/tabs'
import { WHY_NOT } from '../../docTabs/words'
import type { LinkAddress } from '../../model/linkAddress'
import { LINKED_DIAGRAM_CONCEPT } from '../../model/linkedDiagram'
import { serializeDocument } from '../../model/validate'
import { shutdownPersistence } from '../../persistence'
import { diagram } from '../../persistence/testing/app'
import { useDoc } from '../../store/docStore'
import { toastsRunningOut, useUI } from '../../store/uiStore'
import { mayAskServer } from '../agent/agent'
import { landNext } from '../docTabs/openTabs'
import { freshPage, open, tabNames } from '../docTabs/testkit'
import { Toasts } from '../Toasts'
import { useLinkedQuestion } from './ask'
import { checkBehind, checkByPress } from './check'
import { DAY_MS } from './checkDue'
import { goKept } from './kept'
import { useMetCopies } from './opened'
import { setYes } from './standingYes'
import { CHECK_SAYS, COPY_COMMANDS } from './words'

vi.mock('../../samples', async () => (await import('../../persistence/testing/app')).fakeSamplesModule())
vi.mock('../../remote/workspaceFolder', () => ({ workspaceFolder: vi.fn(async () => '/srv/drawings') }))
vi.mock('../agent/agent', () => ({ mayAskServer: vi.fn(() => true) }))

/**
 * THE MESSAGE THAT A LINKED DIAGRAM HAS CHANGED ONLINE OFFERS THE COMMAND THAT TAKES THE CHANGE, as the one
 * button beside it, while that command speaks of the address the message was said of. The messages are read
 * from the store itself, with the command that each offers.
 */

const FIRST: LinkAddress = { address: 'https://drawings.example/shop/orders.superglass.json', host: 'drawings.example' }
const SECOND: LinkAddress = { address: 'https://plans.example/shop/billing.superglass.json', host: 'plans.example' }
/** Another diagram at the host of the first. */
const BESIDE_FIRST: LinkAddress = { address: 'https://drawings.example/shop/returns.superglass.json', host: FIRST.host }
const UPDATE = 'diagram.updateLinked'
const NOW = new Date(2026, 11, 21, 9, 30)
const AT_0902 = new Date(2026, 11, 21, 9, 2).toISOString()
const AT_0920 = new Date(2026, 11, 21, 9, 20).toISOString()
/** The card of a copy that the server downloaded at 09:02, with a changed diagram waiting beside it. */
const WAITS = { name: 'Orders', host: FIRST.host, fetched: AT_0902, bytes: 1024, fetchedHere: true, changed: true, previous: false }
/** The card of the changed diagram once it is the copy. */
const TAKEN = { ...WAITS, fetched: AT_0920, changed: false, previous: true }
const TAKE_IT = `“${COPY_COMMANDS.update}”, in the list of commands or in the shape's menu, opens it in a new tab.`
/** The sentence of a change ends with the host it is at. */
const changedAt = (host: string): string => `Changed online. ${TAKE_IT} It is at ${host}.`
const CHANGED = changedAt(FIRST.host)
const CHANGED_A_MOMENT_AGO = `Checked a moment ago: changed online. ${TAKE_IT} It is at ${FIRST.host}.`

const answered = (status: number, body: unknown): Response => ({ ok: status >= 200 && status < 300, status, json: async () => body }) as Response
const checked = (asked: LinkAddress, found: string, card: Record<string, unknown> = WAITS, more: Record<string, unknown> = {}): Response =>
  answered(200, { address: asked.address, host: asked.host, card, found, ...more })
const copy = (asked: LinkAddress, name: string, card: Record<string, unknown>): Response =>
  answered(200, { address: asked.address, host: asked.host, card, document: JSON.parse(serializeDocument({ ...diagram(name), id: 'd_theirs' })) as unknown })

const fetched = vi.fn<(url: string, init: RequestInit) => Promise<Response>>()
/** Every request of the page: its server says who it is and which folder it serves, and `fetched` answers the route of linked diagrams. */
const page = vi.fn((url: string, init: RequestInit) => (url === '/api/health' ? Promise.resolve(answered(200, { ok: true, name: healthNameWritten(), workspace: '/srv/drawings' })) : fetched(url, init)))

/** The addresses that the route of linked diagrams was sent this word about, in their order. */
const sent = (word: string): string[] =>
  page.mock.calls.flatMap(([url, init]) => {
    if (url !== '/api/linked') return []
    const said = JSON.parse(init.body as string) as { do: string; address: string }
    return said.do === word ? [said.address] : []
  })

/** The messages that are up in the store, each with its tone and the command it offers. */
const up = () => useUI.getState().toasts.map(({ message, tone, action }) => ({ message, tone, action }))
/** The commands that the messages in the store offer. */
const offered = (): (string | undefined)[] => up().flatMap((one) => (one.action === undefined ? [] : [one.action]))

/** Adds a Diagram shape that links to the address to the drawing in front. */
function shapeOf(asked: LinkAddress): string {
  const id = useDoc.getState().addNode({ layerId: useDoc.getState().doc.layers[0].id, x: 0, z: 0, label: asked.host })
  useDoc.getState().apply((draft) => {
    draft.nodes[id].concept = LINKED_DIAGRAM_CONCEPT
    draft.nodes[id].linkedDiagram = asked.address
  })
  return id
}

/** Selects these shapes alone: with one Diagram shape selected, the commands of a kept copy speak of its address. */
const select = (...nodeIds: string[]): void => act(() => useUI.getState().select({ nodeIds, edgeIds: [] }))

/** A check by a press that finds a change of the address, with the changed diagram waiting. */
async function changeFound(asked: LinkAddress, more: Record<string, unknown> = {}): Promise<void> {
  fetched.mockResolvedValueOnce(checked(asked, 'changed', WAITS, more))
  await act(() => checkByPress(asked))
}

beforeAll(() => registerCommands(diagramCommands()))

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  freshPage()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  fetched.mockReset()
  page.mockClear()
  vi.stubGlobal('fetch', page)
  vi.mocked(mayAskServer).mockReturnValue(true)
  useMetCopies.setState({ met: {} })
  useLinkedQuestion.setState({ asked: null })
  for (const toast of useUI.getState().toasts) useUI.getState().dismissToast(toast.id)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
  shutdownPersistence()
})

describe('a change of a linked diagram that waits to be taken, found while the command speaks of its address', () => {
  it('is said once by a check that a person chose, as a message that offers the command of the update', async () => {
    select(shapeOf(FIRST))
    await changeFound(FIRST)
    expect(up()).toEqual([{ message: CHANGED, tone: 'info', action: UPDATE }])
    expect(sent('check')).toEqual([FIRST.address])
  })

  it('is said once by the check that the app makes behind the kept copy in front, and offers the same', async () => {
    fetched.mockResolvedValueOnce(copy(FIRST, 'Orders', { ...WAITS, changed: false }))
    await goKept(FIRST)
    await setYes(FIRST.address, true, NOW.getTime() - DAY_MS)
    for (const toast of useUI.getState().toasts) useUI.getState().dismissToast(toast.id)
    fetched.mockResolvedValueOnce(checked(FIRST, 'changed'))
    await checkBehind(FIRST)
    expect(up()).toEqual([{ message: CHANGED, tone: 'info', action: UPDATE }])
  })

  it('offers the same where the server answers again what it found a moment ago', async () => {
    select(shapeOf(FIRST))
    await changeFound(FIRST, { soon: true })
    expect(up()).toEqual([{ message: CHANGED_A_MOMENT_AGO, tone: 'info', action: UPDATE }])
  })

  it('is one message that offers where the same is found twice', async () => {
    select(shapeOf(FIRST))
    await changeFound(FIRST)
    await changeFound(FIRST)
    expect(up()).toEqual([{ message: CHANGED, tone: 'info', action: UPDATE }])
  })

  it('offers where the sentence already stood without a command: it is said anew', async () => {
    const shape = shapeOf(FIRST)
    await changeFound(FIRST)
    expect(up()).toEqual([{ message: CHANGED, tone: 'info', action: undefined }])
    select(shape)
    await changeFound(FIRST)
    expect(up()).toEqual([{ message: CHANGED, tone: 'info', action: UPDATE }])
  })
})

describe('what a check says without a command', () => {
  it.each([
    ['no change', checked(FIRST, 'same'), `No change at ${FIRST.host}.`],
    ['a change whose diagram is not kept here any more', checked(FIRST, 'changed', { ...WAITS, changed: false }), CHECK_SAYS.notKept],
    ['a refusal', answered(502, { error: 'A sentence of the server.', code: 'not-reached' }), undefined],
  ])('%s', async (_what, answer, says) => {
    select(shapeOf(FIRST))
    fetched.mockResolvedValueOnce(answer)
    await checkByPress(FIRST)
    expect(up()).toHaveLength(1)
    if (says !== undefined) expect(up()[0].message).toBe(says)
    expect(offered()).toEqual([])
  })

  it('a check that a person stopped', async () => {
    select(shapeOf(FIRST))
    fetched.mockImplementationOnce((_url, init) => new Promise((_resolve, reject) => init.signal!.addEventListener('abort', () => reject(new DOMException('The request was ended.', 'AbortError')))))
    const asking = checkByPress(FIRST)
    await checkByPress(FIRST)
    await asking
    expect(up().map((one) => one.message)).toEqual([CHECK_SAYS.stopped])
    expect(offered()).toEqual([])
  })

  it('a change found while the command speaks of no address', async () => {
    shapeOf(FIRST)
    await changeFound(FIRST)
    expect(up()).toEqual([{ message: CHANGED, tone: 'info', action: undefined }])
  })

  it('a change found while the command speaks of another address', async () => {
    shapeOf(FIRST)
    select(shapeOf(SECOND))
    await changeFound(FIRST)
    expect(up()).toEqual([{ message: CHANGED, tone: 'info', action: undefined }])
  })
})

describe('the button beside the message of a change', () => {
  let host: HTMLDivElement
  let root: Root
  const offer = (): HTMLButtonElement | null => document.querySelector<HTMLButtonElement>('.chrome-toast-offer')

  /** Opens diagrams in new tabs until no further tab can be made. */
  function takeEveryTab(): void {
    for (let n = tabNames().length + 1; n <= MAX_TABS; n++) {
      landNext('tab')
      open(diagram(`Drawing ${n}`))
    }
  }

  /** Where a pointer rests when the button comes up, and a place that is somewhere else. */
  const RESTS = { clientX: 40, clientY: 300 }
  const ELSEWHERE = { clientX: 90, clientY: 300 }
  /** The page is told where the pointer of a mouse is, as a browser tells it. */
  const pointerAt = (at: MouseEventInit): void => act(() => void window.dispatchEvent(Object.assign(new MouseEvent('pointermove', at), { pointerType: 'mouse' })))
  /** A press that a pointer makes on the button at a place: a browser counts the presses behind it, which a key has none of. */
  const pressAt = (at: MouseEventInit): void => act(() => void offer()?.dispatchEvent(new MouseEvent('click', { ...at, detail: 1, bubbles: true, cancelable: true })))
  /** Lets what a press began run on for some turns of the page, so that what it would send has been sent. */
  const turns = (): Promise<void> =>
    act(async () => {
      for (let turn = 0; turn < 5; turn++) await new Promise((next) => setTimeout(next))
    })
  /** Resolves once the changed diagram of the first address has been taken. */
  const taken = (): Promise<void> => vi.waitFor(() => expect(useMetCopies.getState().met[FIRST.address]?.changed).toBe(false))

  beforeEach(() => {
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    act(() => root.render(<Toasts />))
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
  })

  it('says the title of the command; one press sends one "update" and no "check", after which nothing waits and the button is gone', async () => {
    select(shapeOf(FIRST))
    await changeFound(FIRST)
    expect([offer()?.textContent, offer()?.getAttribute('data-command')]).toEqual([COPY_COMMANDS.update, UPDATE])
    page.mockClear()
    fetched.mockResolvedValueOnce(copy(FIRST, 'Orders, changed', TAKEN))
    await act(async () => {
      offer()?.click()
      await vi.waitFor(() => expect(useMetCopies.getState().met[FIRST.address]?.changed).toBe(false))
    })
    expect([sent('update'), sent('check')]).toEqual([[FIRST.address], []])
    expect(offer()).toBeNull()
    act(() => offer()?.click())
    expect(page).toHaveBeenCalledTimes(1)
  })

  it('takes no press of a pointer that rested where it came up; once that pointer has been somewhere else and come back, one press sends one "update"', async () => {
    select(shapeOf(FIRST))
    pointerAt(RESTS)
    await changeFound(FIRST)
    page.mockClear()
    pressAt(RESTS)
    pressAt({ clientX: RESTS.clientX + 2, clientY: RESTS.clientY + 1 })
    await turns()
    expect([sent('update'), offer()?.textContent]).toEqual([[], COPY_COMMANDS.update])
    pointerAt(ELSEWHERE)
    pointerAt(RESTS)
    fetched.mockResolvedValueOnce(copy(FIRST, 'Orders, changed', TAKEN))
    pressAt(RESTS)
    await act(taken)
    expect(sent('update')).toEqual([FIRST.address])
  })

  it('is the message’s own child, with no box between, and takes at once the press of a pointer that was somewhere else when it came up', async () => {
    select(shapeOf(FIRST))
    pointerAt(ELSEWHERE)
    await changeFound(FIRST)
    expect(offer()?.parentElement?.className).toBe('chrome-toast-kept')
    page.mockClear()
    fetched.mockResolvedValueOnce(copy(FIRST, 'Orders, changed', TAKEN))
    pressAt(RESTS)
    await act(taken)
    expect(sent('update')).toEqual([FIRST.address])
  })

  it('takes at once a press with no pointer behind it, under a pointer that rests on it', async () => {
    select(shapeOf(FIRST))
    pointerAt(RESTS)
    await changeFound(FIRST)
    page.mockClear()
    fetched.mockResolvedValueOnce(copy(FIRST, 'Orders, changed', TAKEN))
    act(() => offer()?.click())
    await act(taken)
    expect(sent('update')).toEqual([FIRST.address])
  })

  it('waits anew each time it comes: back with the address of its message, it takes no press of the pointer that rested there', async () => {
    const first = shapeOf(FIRST)
    select(first)
    pointerAt(RESTS)
    await changeFound(FIRST)
    page.mockClear()
    pointerAt(ELSEWHERE)
    select()
    select(first)
    pressAt(ELSEWHERE)
    await turns()
    expect([sent('update'), offer()?.textContent]).toEqual([[], COPY_COMMANDS.update])
  })

  it('sends one "update" where it is pressed a second time while the first is on its way', async () => {
    select(shapeOf(FIRST))
    await changeFound(FIRST)
    page.mockClear()
    let answers: (answer: Response) => void = () => undefined
    fetched.mockReturnValueOnce(new Promise<Response>((resolve) => (answers = resolve)))
    fetched.mockResolvedValue(checked(FIRST, 'unchanged', TAKEN))
    act(() => offer()?.click())
    act(() => offer()?.click())
    await turns()
    expect(sent('update')).toEqual([FIRST.address])
    answers(copy(FIRST, 'Orders, changed', TAKEN))
    await act(taken)
    expect(sent('update')).toEqual([FIRST.address])
  })

  it('takes no press while a question of a download stands: nothing is sent and the question stays', async () => {
    select(shapeOf(FIRST))
    await changeFound(FIRST)
    page.mockClear()
    act(() => useLinkedQuestion.setState({ asked: SECOND }))
    act(() => offer()?.click())
    await turns()
    expect([sent('update'), useLinkedQuestion.getState().asked]).toEqual([[], SECOND])
    act(() => useLinkedQuestion.setState({ asked: null }))
    fetched.mockResolvedValueOnce(copy(FIRST, 'Orders, changed', TAKEN))
    act(() => offer()?.click())
    await act(taken)
    expect(sent('update')).toEqual([FIRST.address])
  })

  it('sends nothing where every tab is taken, and says what "New tab" says then', async () => {
    takeEveryTab()
    select(shapeOf(FIRST))
    await changeFound(FIRST)
    page.mockClear()
    act(() => offer()?.click())
    expect(page).not.toHaveBeenCalled()
    expect(up().map((one) => one.message)).toEqual([CHANGED, `${WHY_NOT.full}.`])
  })

  it('goes with its message where the kept copy of another address comes to the front in a tab of its own', async () => {
    fetched.mockResolvedValueOnce(copy(FIRST, 'Orders', { ...WAITS, changed: false }))
    await act(() => goKept(FIRST))
    await setYes(FIRST.address, true, NOW.getTime() - DAY_MS)
    for (const toast of useUI.getState().toasts) act(() => useUI.getState().dismissToast(toast.id))
    fetched.mockResolvedValueOnce(checked(FIRST, 'changed'))
    await act(() => checkBehind(FIRST))
    expect([offered(), offer()?.textContent]).toEqual([[UPDATE], COPY_COMMANDS.update])
    fetched.mockResolvedValueOnce(copy(SECOND, 'Billing', { ...WAITS, name: 'Billing', host: SECOND.host, changed: false }))
    await act(() => goKept(SECOND))
    // The drawing that the page began with, and a tab for each of the two kept copies.
    expect([tabNames().length, up().filter((one) => one.message === CHANGED), offer()]).toEqual([3, [], null])
  })

  describe('with a change known of two addresses', () => {
    let first: string
    let second: string

    beforeEach(async () => {
      first = shapeOf(FIRST)
      second = shapeOf(SECOND)
      useMetCopies.setState({ met: { [SECOND.address]: { name: 'Billing', fetched: Date.parse(AT_0902), own: false, here: true, changed: true, previous: false } } })
      select(first)
      await changeFound(FIRST)
      page.mockClear()
    })

    it('goes with its message the moment the command speaks of the second address: a press finds nothing, and no update of the second is sent', () => {
      expect(offered()).toEqual([UPDATE])
      select(second)
      expect(up()).toEqual([])
      act(() => offer()?.click())
      expect(sent('update')).toEqual([])
    })

    it('is gone while the command speaks of no address and back with the address of its message: the message stays', () => {
      select()
      expect([up(), offer()]).toEqual([[{ message: CHANGED, tone: 'info', action: UPDATE }], null])
      select(first)
      expect(offer()?.textContent).toBe(COPY_COMMANDS.update)
    })

    it('goes from the page too where the page still showed it, under a pointer that rests on it, after the store let it go', () => {
      pointerAt({ clientX: 0, clientY: 0 })
      // The time of the message is up, as the store's own timer says it.
      const { id } = useUI.getState().toasts[0]
      toastsRunningOut.add(id)
      act(() => useUI.getState().dismissToast(id))
      toastsRunningOut.delete(id)
      expect([up(), offer()?.textContent]).toEqual([[], COPY_COMMANDS.update])
      select(second)
      expect(offer()).toBeNull()
    })

    it('says a change at each of two hosts in a message of its own, with the button on the one whose address the command speaks of', async () => {
      select(second)
      await changeFound(FIRST)
      await changeFound(SECOND)
      expect(up()).toEqual([
        { message: CHANGED, tone: 'info', action: undefined },
        { message: changedAt(SECOND.host), tone: 'info', action: UPDATE },
      ])
    })

    it('still takes the change of its own address alone after a plain saying of the same of another address at its host', async () => {
      fetched.mockResolvedValueOnce(checked(BESIDE_FIRST, 'changed'))
      await act(() => checkByPress(BESIDE_FIRST))
      expect(up()).toEqual([{ message: CHANGED, tone: 'info', action: UPDATE }])
      page.mockClear()
      fetched.mockResolvedValueOnce(copy(FIRST, 'Orders, changed', TAKEN))
      act(() => offer()?.click())
      await act(taken)
      expect(sent('update')).toEqual([FIRST.address])
    })

    it('leaves alone the same sentence that was said anew once its own message had gone', async () => {
      act(() => useUI.getState().dismissToast(useUI.getState().toasts[0].id))
      select()
      const beside = shapeOf(BESIDE_FIRST)
      await changeFound(BESIDE_FIRST)
      select(beside)
      expect(up()).toEqual([{ message: CHANGED, tone: 'info', action: undefined }])
    })
  })
})
