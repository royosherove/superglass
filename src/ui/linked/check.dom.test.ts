// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { healthNameWritten } from '../../api/wire.mjs'
import { MAX_TABS } from '../../docTabs/tabs'
import { WHY_NOT } from '../../docTabs/words'
import { serializeDocument } from '../../model/validate'
import { shutdownPersistence } from '../../persistence'
import { diagram, recordToasts } from '../../persistence/testing/app'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { mayAskServer } from '../agent/agent'
import { landNext } from '../docTabs/openTabs'
import { bringToFront } from '../docTabs/swap'
import { freshPage, keyOf, open, tabNames } from '../docTabs/testkit'
import { isChecking } from './asking'
import { checkBehind, checkByPress, takePrevious, takeUpdate } from './check'
import { DAY_MS } from './checkDue'
import { goKept } from './kept'
import { copyInFront, inPlace, useMetCopies } from './opened'
import { setYes } from './standingYes'
import { COPY_COMMANDS } from './words'

vi.mock('../../samples', async () => (await import('../../persistence/testing/app')).fakeSamplesModule())
vi.mock('../../remote/workspaceFolder', () => ({ workspaceFolder: vi.fn(async () => '/home/me/diagrams') }))
vi.mock('../agent/agent', () => ({ mayAskServer: vi.fn(() => true) }))

/**
 * A PERSON'S PRESS ABOUT THE KEPT COPY OF A LINKED DIAGRAM: whether it has changed at its address, taking the
 * changed diagram, and going back to the copy before it. Only the check reaches a host, and a change is offered,
 * never taken by itself.
 */

const ASKED = { address: 'https://diagrams.example/team/payments.superglass.json', host: 'diagrams.example' }
const NOW = new Date(2026, 11, 5, 14, 30)
const AT_1402 = new Date(2026, 11, 5, 14, 2).toISOString()
const AT_1420 = new Date(2026, 11, 5, 14, 20).toISOString()
/** The card of the copy that the server downloaded itself at 14:02. */
const CARD = { name: 'Payments', host: ASKED.host, fetched: AT_1402, bytes: 2048, fetchedHere: true, changed: false, previous: false }
/** The card of the changed diagram once it is the copy: downloaded at 14:20, and the copy before it is kept. */
const UPDATED = { ...CARD, fetched: AT_1420, previous: true }
const ASKING = `Asking diagrams.example whether the diagram has changed… Choose “${COPY_COMMANDS.check}” again to stop.`
const TAKE_IT = `“${COPY_COMMANDS.update}”, in the list of commands or in the shape's menu, opens it in a new tab. It is at diagrams.example.`

const answered = (status: number, body: unknown): Response => ({ ok: status >= 200 && status < 300, status, json: async () => body }) as Response
const refused = (status: number, code: string, more: Record<string, unknown> = {}): Response => answered(status, { error: 'A sentence of the server.', code, ...more })
const checked = (found: string, card: Record<string, unknown> = CARD, more: Record<string, unknown> = {}): Response => answered(200, { address: ASKED.address, host: ASKED.host, card, found, ...more })

/** The server's answer with a copy: its card, and the diagram under an id that its writer chose. */
function copy(name: string, card: Record<string, unknown> = CARD): Response {
  return answered(200, { address: ASKED.address, host: ASKED.host, card, document: JSON.parse(serializeDocument({ ...diagram(name), id: 'd_theirs' })) as unknown })
}

const fetched = vi.fn<(url: string, init: RequestInit) => Promise<Response>>()
/** Every request of the page: its server says who it is and which folder it serves, and `fetched` answers the route of linked diagrams. */
const page = vi.fn((url: string, init: RequestInit) => (url === '/api/health' ? Promise.resolve(answered(200, { ok: true, name: healthNameWritten(), workspace: '/home/me/diagrams' })) : fetched(url, init)))
let toasts: ReturnType<typeof recordToasts>
let cameFrom: string

/** The words that were said to the route, in their order, and among them every other request of the page by its address. */
const words = (): unknown[] => page.mock.calls.map(([url, init]) => (url === '/api/linked' ? (JSON.parse(init.body as string) as { do: string }).do : url))
const met = () => useMetCopies.getState().met[ASKED.address]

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
  vi.unstubAllGlobals()
  vi.useRealTimers()
  shutdownPersistence()
  toasts.stop()
})

describe('checking a linked diagram for changes', () => {
  it('sends one request that says "check", says that it asks and how to stop, then "No change" where the host has the same', async () => {
    fetched.mockResolvedValue(checked('same'))
    await checkByPress(ASKED)
    expect(page.mock.calls.map(([url, init]) => [url, JSON.parse(init.body as string)])).toEqual([['/api/linked', { address: ASKED.address, do: 'check' }]])
    expect(toasts.messages()).toEqual([ASKING, 'No change at diagrams.example.'])
    // What was said of the asking is taken back as its answer is said.
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual(['No change at diagrams.example.'])
    expect(tabNames()).toEqual([`${cameFrom}*`])
    expect(isChecking(ASKED.address)).toBe(false)
  })

  it('says "Changed online" and what takes the change, opens nothing, and notes that a changed diagram waits', async () => {
    fetched.mockResolvedValue(checked('changed', { ...CARD, changed: true }))
    await checkByPress(ASKED)
    expect(toasts.messages()).toEqual([ASKING, `Changed online. ${TAKE_IT}`])
    expect(tabNames()).toEqual([`${cameFrom}*`])
    expect(met()).toEqual({ name: 'Payments', fetched: Date.parse(AT_1402), own: false, here: true, changed: true, previous: false })
    expect(words()).toEqual(['check'])
  })

  it('keeps the name the page read itself where it met the copy before, not the card’s', async () => {
    fetched.mockResolvedValueOnce(copy('Payments as the page read it'))
    await goKept(ASKED)
    fetched.mockResolvedValueOnce(checked('same', { ...CARD, name: 'Another name' }))
    await checkByPress(ASKED)
    expect(met()?.name).toBe('Payments as the page read it')
  })

  it('says what the server found a moment ago where it asked the host inside the last minute', async () => {
    fetched.mockResolvedValueOnce(checked('same', CARD, { soon: true }))
    await checkByPress(ASKED)
    fetched.mockResolvedValueOnce(checked('changed', { ...CARD, changed: true }, { soon: true }))
    await checkByPress(ASKED)
    expect(toasts.messages().filter((said) => said !== ASKING)).toEqual(['Checked a moment ago: no change.', `Checked a moment ago: changed online. ${TAKE_IT}`])
  })

  it('says that the changed diagram is not kept any more where a check found a change and none waits: never "no change"', async () => {
    fetched.mockResolvedValue(checked('changed', CARD, { soon: true }))
    await checkByPress(ASKED)
    expect(toasts.messages()).toEqual([ASKING, 'Changed online, but the changed diagram is not kept here any more. Check again in a minute.'])
    expect(toasts.all[1].tone).toBe('info')
    expect(met()?.changed).toBe(false)
  })

  it('says "Not reached today" and when the copy is from, where the page met the person’s own copy; nothing is lost', async () => {
    // This browser remembers the person's yes to the copy of 14:02.
    localStorage.setItem('superglass.linked.yes.v1', JSON.stringify({ '/home/me/diagrams': { [ASKED.address]: Date.parse(AT_1402) } }))
    fetched.mockResolvedValueOnce(copy('Payments'))
    await goKept(ASKED)
    const before = met()
    toasts.clear()
    fetched.mockResolvedValueOnce(refused(502, 'not-reached'))
    await checkByPress(ASKED)
    expect(toasts.messages()).toEqual([ASKING, 'Not reached today: the copy you have is from 14:02.'])
    expect(met()).toEqual(before)
  })

  it('names no time of a copy that the page has not met, or that is not the person’s own download', async () => {
    fetched.mockResolvedValue(refused(502, 'not-reached'))
    await checkByPress(ASKED)
    useMetCopies.setState({ met: { [ASKED.address]: { name: 'Payments', fetched: Date.parse(AT_1402), own: false, here: false, changed: false, previous: false } } })
    await checkByPress(ASKED)
    expect(toasts.messages().filter((said) => said !== ASKING)).toEqual(['Not reached today: the copy you have stays as it is.', 'Not reached today: the copy you have stays as it is.'])
  })

  it.each<[Response, string]>([
    [refused(502, 'host-said', { status: 404 }), 'The host has nothing at this address (it answered 404). The copy you have stays as it is.'],
    [refused(502, 'not-a-diagram', { kind: 'not-json' }), 'What is at this address is not a Superglass diagram. The copy you have stays as it is.'],
    [refused(429, 'too-many'), 'The server downloads or checks 6 linked diagrams a minute and 60 an hour at the most, whoever asks. Try again later. The copy you have stays as it is.'],
    [refused(404, 'no-copy'), 'No copy of this diagram is kept: go inside the shape to download it.'],
    [answered(404, 'Not found'), 'No Superglass server that downloads linked diagrams answers here.'],
  ])('says the page’s own sentence of an answer that found nothing out: %#', async (answer, sentence) => {
    fetched.mockResolvedValue(answer)
    await checkByPress(ASKED)
    expect(toasts.messages()).toEqual([ASKING, sentence])
    expect(toasts.all[1].tone).toBe('error')
  })

  it('says of a refusal that the server remembers from inside the last minute that it was checked a moment ago: nobody was asked now', async () => {
    fetched.mockResolvedValue(refused(502, 'host-said', { status: 404, soon: true }))
    await checkByPress(ASKED)
    expect(toasts.messages()).toEqual([ASKING, 'Checked a moment ago: the host has nothing at this address (it answered 404). The copy you have stays as it is.'])
  })

  it('is stopped by the same press again: the request is ended, and nothing is said of an answer', async () => {
    fetched.mockImplementationOnce((_url, init) => new Promise((_resolve, reject) => init.signal!.addEventListener('abort', () => reject(new DOMException('The request was ended.', 'AbortError')))))
    const first = checkByPress(ASKED)
    expect(isChecking(ASKED.address)).toBe(true)
    await checkByPress(ASKED)
    await first
    expect(page).toHaveBeenCalledTimes(1)
    expect(toasts.messages()).toEqual([ASKING, 'Stopped. Nothing was changed.'])
    expect(isChecking(ASKED.address)).toBe(false)
  })

  it('sends nothing from a page that no Superglass server serves, and says so', async () => {
    vi.mocked(mayAskServer).mockReturnValue(false)
    await checkByPress(ASKED)
    expect(page).not.toHaveBeenCalled()
    expect(toasts.messages()).toEqual(['No Superglass server that downloads linked diagrams answers here.'])
  })
})

describe('taking the changed diagram', () => {
  /** The copy of 14:02 is open in its tab, and the tab a person came from is in front again. */
  async function withTheCopyOpen(): Promise<string> {
    fetched.mockResolvedValueOnce(copy('Payments'))
    await goKept(ASKED)
    const id = useDoc.getState().doc.id
    await bringToFront(keyOf(cameFrom))
    toasts.clear()
    page.mockClear()
    return id
  }

  /** Opens diagrams in new tabs until no further tab can be made. */
  function takeEveryTab(): void {
    for (let n = tabNames().length + 1; n <= MAX_TABS; n++) {
      landNext('tab')
      open(diagram(`Diagram ${n}`))
    }
  }

  it('sends "update", which asks no host, and opens the new copy in a new tab beside the old one, under a new id', async () => {
    const old = await withTheCopyOpen()
    fetched.mockResolvedValueOnce(copy('Payments, changed', UPDATED))
    await takeUpdate(ASKED)
    expect(words()).toEqual(['update'])
    expect([...tabNames()].sort()).toEqual([cameFrom, 'Payments', 'Payments, changed*'].sort())
    expect(useDoc.getState().doc.id).toMatch(/^linked\.d_[a-z0-9]{8}$/)
    expect(useDoc.getState().doc.id).not.toBe(old)
    expect(toasts.messages()).toEqual([`Updated from diagrams.example. “${COPY_COMMANDS.previous}” brings the copy before it back.`])
  })

  it('notes that the copy before it is kept, when that one was downloaded, and that nothing changed waits any more, and remembers no yes for it: only a download that the person said yes to is theirs', async () => {
    await withTheCopyOpen()
    fetched.mockResolvedValueOnce(copy('Payments, changed', UPDATED))
    await takeUpdate(ASKED)
    expect(met()).toEqual({ name: 'Payments, changed', fetched: Date.parse(AT_1420), own: false, here: true, changed: false, previous: true, other: Date.parse(AT_1402) })
    expect(localStorage.getItem('superglass.linked.yes.v1')).toBeNull()
  })

  it('knows the copy that stands in front by its address, for the commands that speak of it', async () => {
    expect(copyInFront()).toBeUndefined()
    await withTheCopyOpen()
    expect(copyInFront()).toBeUndefined()
    fetched.mockResolvedValueOnce(copy('Payments, changed', UPDATED))
    await takeUpdate(ASKED)
    expect(copyInFront()).toEqual(ASKED)
  })

  it('sends nothing where every tab is taken, and says what "New tab" says then', async () => {
    takeEveryTab()
    await takeUpdate(ASKED)
    expect(page).not.toHaveBeenCalled()
    expect(toasts.messages()).toEqual([`${WHY_NOT.full}.`])
  })

  it('says plainly what to choose first where nothing changed waits to be taken, opens nothing, and forgets that one waited', async () => {
    fetched.mockResolvedValueOnce(checked('changed', { ...CARD, changed: true, previous: true }))
    await checkByPress(ASKED)
    expect(met()).toMatchObject({ changed: true, previous: true })
    toasts.clear()
    // The server started again since the check: what waited is no longer its own to give.
    fetched.mockResolvedValueOnce(refused(404, 'no-next'))
    await takeUpdate(ASKED)
    expect(toasts.messages()).toEqual([`No changed diagram waits to be taken: choose “${COPY_COMMANDS.check}” first.`])
    // Said plainly, not as a fault.
    expect(toasts.all[0].tone).toBe('info')
    // Only what the word would have taken is forgotten: the copy before the last update is still offered.
    expect(met()).toMatchObject({ changed: false, previous: true })
    expect(tabNames()).toEqual([`${cameFrom}*`])
  })

  it.each<[string, (asked: typeof ASKED) => Promise<void>, string]>([
    ['an update', takeUpdate, 'The server could not write into the folder of linked diagrams in this workspace, so the changed diagram was not taken. Your copy is as it was.'],
    ['a step back', takePrevious, 'The server could not write into the folder of linked diagrams in this workspace, so the earlier copy was not brought back. Your copy is as it was.'],
  ])('says of %s that could not be written that the copy is as it was, as a fault, and forgets nothing', async (_what, take, sentence) => {
    fetched.mockResolvedValueOnce(checked('changed', { ...CARD, changed: true, previous: true }))
    await checkByPress(ASKED)
    toasts.clear()
    fetched.mockResolvedValueOnce(refused(507, 'cannot-keep'))
    await take(ASKED)
    expect(toasts.messages()).toEqual([sentence])
    expect(toasts.all[0].tone).toBe('error')
    expect(met()).toMatchObject({ changed: true, previous: true })
    expect(tabNames()).toEqual([`${cameFrom}*`])
  })

  it('reads the answer again: what is no diagram opens nothing', async () => {
    fetched.mockResolvedValue(answered(200, { address: ASKED.address, host: ASKED.host, card: UPDATED, document: { format: 'something-else' } }))
    await takeUpdate(ASKED)
    expect(tabNames()).toEqual([`${cameFrom}*`])
    expect(toasts.messages()).toEqual(['What the server sent is not a Superglass diagram, so nothing was opened.'])
  })

  it('goes back to the previous copy by "previous": its own tab comes to the front where it is still open, and no fourth tab is made', async () => {
    const old = await withTheCopyOpen()
    fetched.mockResolvedValueOnce(copy('Payments, changed', UPDATED))
    await takeUpdate(ASKED)
    toasts.clear()
    fetched.mockResolvedValueOnce(copy('Payments', { ...CARD, previous: true }))
    await takePrevious(ASKED)
    expect(words()).toEqual(['update', 'previous'])
    expect(tabNames()).toHaveLength(3)
    expect(useDoc.getState().doc.id).toBe(old)
    expect(toasts.messages()).toEqual(['Using the previous copy from diagrams.example again.'])
  })

  it('says at a second step back that the updated copy is in use again: the two kept copies change places each time', async () => {
    await withTheCopyOpen()
    fetched.mockResolvedValueOnce(copy('Payments, changed', UPDATED))
    await takeUpdate(ASKED)
    const updated = useDoc.getState().doc.id
    fetched.mockResolvedValueOnce(copy('Payments', { ...CARD, previous: true }))
    await takePrevious(ASKED)
    toasts.clear()
    fetched.mockResolvedValueOnce(copy('Payments, changed', UPDATED))
    await takePrevious(ASKED)
    expect(words()).toEqual(['update', 'previous', 'previous'])
    expect(useDoc.getState().doc.id).toBe(updated)
    expect(tabNames()).toHaveLength(3)
    expect(toasts.messages()).toEqual(['Using the updated copy from diagrams.example again.'])
  })

  /** The page meets the updated copy in the copy's place by a check, as after a reload: no tab of this page shows either copy. */
  async function withTheUpdatedCopyMet(): Promise<void> {
    fetched.mockResolvedValueOnce(checked('same', UPDATED))
    await checkByPress(ASKED)
    toasts.clear()
  }

  it('opens the previous copy in a tab of its own where no tab shows it any more', async () => {
    await withTheUpdatedCopyMet()
    fetched.mockResolvedValueOnce(copy('Payments', { ...CARD, previous: true }))
    await takePrevious(ASKED)
    expect(tabNames()).toEqual([cameFrom, 'Payments*'])
    expect(toasts.messages()).toEqual(['Using the previous copy from diagrams.example again.'])
  })

  it('says "the other kept copy" where the copy that came is the one the page had met in place: it cannot tell which of the two that is', async () => {
    await withTheUpdatedCopyMet()
    fetched.mockResolvedValueOnce(copy('Payments, changed', UPDATED))
    await takePrevious(ASKED)
    expect(toasts.messages()).toEqual(['Using the other kept copy from diagrams.example again.'])
    expect(inPlace(met())).toBeUndefined()
  })

  it('remembers which copy its own step put in the copy’s place, through a check of that copy, and forgets it once the page meets another copy there', async () => {
    await withTheCopyOpen()
    fetched.mockResolvedValueOnce(copy('Payments, changed', UPDATED))
    await takeUpdate(ASKED)
    expect(inPlace(met())).toBe('updated')
    fetched.mockResolvedValueOnce(checked('same', UPDATED))
    await checkByPress(ASKED)
    expect(inPlace(met())).toBe('updated')
    fetched.mockResolvedValueOnce(copy('Payments', { ...CARD, previous: true }))
    await takePrevious(ASKED)
    expect(inPlace(met())).toBe('previous')
    // Going inside the shape meets the changed copy in place again: a step that this page did not take.
    fetched.mockResolvedValueOnce(copy('Payments, changed', UPDATED))
    await goKept(ASKED)
    expect(inPlace(met())).toBeUndefined()
  })

  it('says the step that was taken also where the tab of the copy that came is in front already', async () => {
    await withTheCopyOpen()
    fetched.mockResolvedValueOnce(copy('Payments, changed', UPDATED))
    await takeUpdate(ASKED)
    // The person goes to the tab of the copy before it, and steps back from inside it.
    await bringToFront(keyOf('Payments'))
    toasts.clear()
    fetched.mockResolvedValueOnce(copy('Payments', { ...CARD, previous: true }))
    await takePrevious(ASKED)
    expect(toasts.messages()).toEqual(['Using the previous copy from diagrams.example again.'])
  })

  it('sends no step back where every tab is taken and no tab shows the copy that would come, and says what "New tab" says then', async () => {
    await withTheUpdatedCopyMet()
    page.mockClear()
    takeEveryTab()
    await takePrevious(ASKED)
    expect(page).not.toHaveBeenCalled()
    expect(toasts.messages()).toEqual([`${WHY_NOT.full}.`])
  })

  it('steps back with every tab taken where a tab still shows the copy that would come: that tab comes to the front', async () => {
    const old = await withTheCopyOpen()
    fetched.mockResolvedValueOnce(copy('Payments, changed', UPDATED))
    await takeUpdate(ASKED)
    takeEveryTab()
    toasts.clear()
    fetched.mockResolvedValueOnce(copy('Payments', { ...CARD, previous: true }))
    await takePrevious(ASKED)
    expect(words()).toEqual(['update', 'previous'])
    expect(useDoc.getState().doc.id).toBe(old)
    expect(toasts.messages()).toEqual(['Using the previous copy from diagrams.example again.'])
  })

  it.each<[string, (asked: typeof ASKED) => Promise<void>, Record<string, unknown>]>([
    ['an update', takeUpdate, UPDATED],
    ['a step back', takePrevious, { ...CARD, previous: true }],
  ])('says that the copy was changed where a label began to be typed while the server answered %s: no tab opens under a busy hand', async (_what, take, card) => {
    await withTheUpdatedCopyMet()
    fetched.mockImplementationOnce(async () => {
      useUI.setState({ editing: { type: 'node', id: 'any' } })
      return copy('Payments', card)
    })
    await take(ASKED)
    useUI.setState({ editing: null })
    expect(toasts.messages()).toEqual(['The copy was changed. Go inside the shape again to open it.'])
    expect(tabNames()).toEqual([`${cameFrom}*`])
  })

  it.each<[string, (asked: typeof ASKED) => Promise<void>]>([
    ['an update', takeUpdate],
    ['a step back', takePrevious],
  ])('says of a fault at %s where to see which copy is kept, and nothing of a download', async (_what, take) => {
    await withTheUpdatedCopyMet()
    fetched.mockResolvedValueOnce(refused(500, 'failed'))
    await take(ASKED)
    expect(toasts.messages()).toEqual(['Something went wrong on the server. Go inside the shape again to see which copy is kept.'])
    expect(toasts.all[0].tone).toBe('error')
  })

  it.each<[string, (asked: typeof ASKED) => Promise<void>]>([
    ['an update', takeUpdate],
    ['a step back', takePrevious],
  ])('says of %s whose files could not be put back that the copy may lie under another name, as a fault, and offers neither any more', async (_what, take) => {
    fetched.mockResolvedValueOnce(checked('changed', { ...CARD, changed: true, previous: true }))
    await checkByPress(ASKED)
    toasts.clear()
    fetched.mockResolvedValueOnce(refused(507, 'not-put-back'))
    await take(ASKED)
    expect(toasts.messages()).toEqual(['The folder “.linked” of the workspace could not be written, and not every file could be put back where it was. Nothing was removed: your copy is in that folder, whole, but it may lie under another name. docs/running.md says how to bring it back.'])
    expect(toasts.all[0].tone).toBe('error')
    expect(met()).toMatchObject({ changed: false, previous: false })
    expect(tabNames()).toEqual([`${cameFrom}*`])
  })

  it('says plainly where no earlier copy is kept and how one comes to be kept, and forgets that one was', async () => {
    fetched.mockResolvedValueOnce(checked('changed', { ...CARD, changed: true, previous: true }))
    await checkByPress(ASKED)
    expect(met()).toMatchObject({ changed: true, previous: true })
    toasts.clear()
    fetched.mockResolvedValueOnce(refused(404, 'no-previous'))
    await takePrevious(ASKED)
    expect(toasts.messages()).toEqual([`No earlier copy of this diagram is kept: one is kept each time you choose “${COPY_COMMANDS.update}”.`])
    expect(toasts.all[0].tone).toBe('info')
    expect(met()).toMatchObject({ changed: true, previous: false })
  })
})

describe('a check that the app makes by itself, where the person said yes to it a day ago', () => {
  /** The moment that the browser keeps for the address: when the yes was given or a check was last sent. */
  const moment = (): unknown => (JSON.parse(localStorage.getItem('superglass.linked.checks.v1') ?? '{}') as Record<string, Record<string, unknown>>)['/home/me/diagrams']?.[ASKED.address]

  beforeEach(async () => {
    await setYes(ASKED.address, true, NOW.getTime() - DAY_MS)
  })

  it('has its server say who it is, sends one request that says "check", says nothing where the host has the same, and notes what the card says', async () => {
    fetched.mockResolvedValue(checked('same', { ...CARD, previous: true }))
    await checkBehind(ASKED)
    expect(words()).toEqual(['/api/health', 'check'])
    expect(toasts.messages()).toEqual([])
    expect(met()?.previous).toBe(true)
    expect(isChecking(ASKED.address)).toBe(false)
  })

  it('says a change as a check that a person chose says it, notes that the changed diagram waits, and opens nothing', async () => {
    fetched.mockResolvedValue(checked('changed', { ...CARD, changed: true }))
    await checkBehind(ASKED)
    expect(toasts.messages()).toEqual([`Changed online. ${TAKE_IT}`])
    expect(met()?.changed).toBe(true)
    expect(tabNames()).toEqual([`${cameFrom}*`])
    expect(words()).toEqual(['/api/health', 'check'])
  })

  it('says that the changed diagram is not kept any more where it found a change and none waits', async () => {
    fetched.mockResolvedValue(checked('changed', CARD))
    await checkBehind(ASKED)
    expect(toasts.messages()).toEqual(['Changed online, but the changed diagram is not kept here any more. Check again in a minute.'])
  })

  it.each(['not-reached', 'busy', 'too-many', 'no-copy', 'failed'])('says nothing where the server answers "%s", and that was the day’s check all the same', async (code) => {
    fetched.mockResolvedValue(refused(502, code))
    await checkBehind(ASKED)
    await checkBehind(ASKED)
    expect(words()).toEqual(['/api/health', 'check'])
    expect(toasts.messages()).toEqual([])
    expect(moment()).toBe(NOW.getTime())
  })

  it('sends one where it is asked for three times at once, after one question to its server: the two others find the first asking', async () => {
    fetched.mockResolvedValue(checked('same'))
    await Promise.all([checkBehind(ASKED), checkBehind(ASKED), checkBehind(ASKED)])
    expect(words()).toEqual(['/api/health', 'check'])
    expect(moment()).toBe(NOW.getTime())
  })

  it('sends one where the moment that is kept lies more than a day ahead of the clock, and keeps the moment of that check in its place', async () => {
    await setYes(ASKED.address, true, NOW.getTime() + 365 * DAY_MS)
    fetched.mockResolvedValue(checked('same'))
    await checkBehind(ASKED)
    await checkBehind(ASKED)
    expect(words()).toEqual(['/api/health', 'check'])
    expect(moment()).toBe(NOW.getTime())
  })

  it('sends nothing inside a day of the yes, and nothing once the yes is taken back', async () => {
    await setYes(ASKED.address, true, NOW.getTime() - DAY_MS + 60 * 1000)
    await checkBehind(ASKED)
    await setYes(ASKED.address, false, NOW.getTime())
    await checkBehind(ASKED)
    expect(page).not.toHaveBeenCalled()
    expect(toasts.messages()).toEqual([])
  })

  it('is stopped by the press of the check while it asks, and the app says that it stopped', async () => {
    fetched.mockImplementationOnce((_url, init) => new Promise((_resolve, reject) => init.signal!.addEventListener('abort', () => reject(new DOMException('The request was ended.', 'AbortError')))))
    const asking = checkBehind(ASKED)
    await vi.waitFor(() => expect(isChecking(ASKED.address)).toBe(true))
    await checkByPress(ASKED)
    await asking
    expect(words()).toEqual(['/api/health', 'check'])
    expect(toasts.messages()).toEqual(['Stopped. Nothing was changed.'])
    expect(isChecking(ASKED.address)).toBe(false)
  })

  it('takes a check that the person chose for the day’s: none is sent by itself for a day after it', async () => {
    fetched.mockResolvedValue(checked('same'))
    await checkByPress(ASKED)
    expect(moment()).toBe(NOW.getTime())
    await checkBehind(ASKED)
    expect(words()).toEqual(['check'])
  })

  it('keeps no moment of a check that a person chose where they gave no yes', async () => {
    await setYes(ASKED.address, false, NOW.getTime())
    fetched.mockResolvedValue(checked('same'))
    await checkByPress(ASKED)
    expect(moment()).toBeUndefined()
  })
})
