// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { healthNameWritten } from '../../api/wire.mjs'
import { sha256 } from '../../files/sha256'
import { sizeWords } from '../../files/words'
import { createDocument, createNode } from '../../model/defaults'
import { LINKED_DIAGRAM_CONCEPT } from '../../model/linkedDiagram'
import { shutdownPersistence } from '../../persistence'
import { recordToasts } from '../../persistence/testing/app'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { mayAskServer } from '../agent/agent'
import { freshPage } from '../docTabs/testkit'
import { mount, prepare, unmountAll } from '../factory/build/panel/testkit'
import { noteOwnDownload } from './downloaded'
import { TAKES_NO_PRESS_MS } from './firstMoment'
import { askToForget, forgetByAnswer, useForgetQuestion } from './forget'
import { ForgetQuestion } from './ForgetQuestion'
import { KeptList } from './KeptList'
import { closeKeptList, openKeptList, useKeptList } from './keptCopies'
import { metCopy, noteCopy, useMetCopies } from './opened'
import { setYes } from './standingYes'
import { KEPT_LIST, refusalSays, whoseDownload } from './words'

vi.mock('../../samples', async () => (await import('../../persistence/testing/app')).fakeSamplesModule())
vi.mock('../../remote/workspaceFolder', () => ({ workspaceFolder: vi.fn(async () => '/home/me/diagrams'), workspaceFolderNow: vi.fn(() => '/home/me/diagrams') }))
vi.mock('../agent/agent', () => ({ mayAskServer: vi.fn(() => true) }))

/**
 * THE LIST OF THE COPIES OF LINKED DIAGRAMS THAT THE WORKSPACE KEEPS: what the page asks of the server, which
 * address it holds a copy against, what the window shows of each copy, and that a copy is forgotten from it only
 * by the question of a forget.
 */

const FOLDER = '/home/me/diagrams'
const hashOf = (address: string): string => sha256(new TextEncoder().encode(address))
const at = (host: string, name: string): { address: string; host: string } => ({ address: `https://${host}/team/${name}.superglass.json`, host })
/** A copy that a Diagram shape of the open diagram links to; one that only the browser remembers a download of; and one that nothing here names. */
const LINKED = at('diagrams.example', 'payments')
const OWN = at('plans.example', 'orders')
const UNKNOWN_HASH = hashOf('https://elsewhere.example/nobody/knows.superglass.json')
const DAY = 24 * 60 * 60 * 1000
const NOON = Date.UTC(2026, 11, 5, 12)
const written = (ms: number): string => new Date(ms).toISOString()
const listed = (hash: string, host: string, fetched: number, more: Record<string, unknown> = {}): Record<string, unknown> => ({ hash, host, fetched: written(fetched), bytes: 2048, fetchedHere: false, ...more })
/** The three, as the server lists them: the oldest first. */
const THREE = [listed(UNKNOWN_HASH, 'elsewhere.example', NOON - 2 * DAY), listed(hashOf(LINKED.address), LINKED.host, NOON - DAY), listed(hashOf(OWN.address), OWN.host, NOON)]

const answered = (status: number, body: unknown): Response => ({ ok: status >= 200 && status < 300, status, json: async () => body }) as Response
/** What the server keeps: a forget of an address takes its copy out. */
let copies: Array<Record<string, unknown>>
let listAnswer: (() => Response) | null
const page = vi.fn(async (url: string, init?: RequestInit) => {
  if (url === '/api/health') return answered(200, { ok: true, name: healthNameWritten(), workspace: FOLDER })
  const sent = JSON.parse(init!.body as string) as { address?: string; do: string }
  if (sent.do === 'list') return listAnswer ? listAnswer() : answered(200, { copies, more: false })
  copies = copies.filter((copy) => copy.hash !== hashOf(sent.address!))
  return answered(200, { address: sent.address, host: new URL(sent.address!).host })
})
/** What was sent to the route, in its order. */
const sent = (): unknown[] => page.mock.calls.filter(([url]) => url === '/api/linked').map(([, init]) => JSON.parse(init!.body as string) as unknown)
const rows = (): Array<{ host: string; address: string | undefined }> => (useKeptList.getState().list?.rows ?? []).map((row) => ({ host: row.host, address: row.asked?.address }))
const drawn = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('[data-kept-row]')]
const part = (row: HTMLElement, name: string): string | undefined => row.querySelector(`[data-${name}]`)?.textContent ?? undefined
const forgetOf = (row: HTMLElement): HTMLButtonElement => row.querySelector<HTMLButtonElement>('[data-kept-forget]')!
const press = (el: Element): void => act(() => void el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })))
let toasts: ReturnType<typeof recordToasts>

beforeEach(async () => {
  prepare()
  freshPage()
  toasts = recordToasts()
  page.mockClear()
  vi.stubGlobal('fetch', page)
  vi.mocked(mayAskServer).mockReturnValue(true)
  copies = [...THREE]
  listAnswer = null
  localStorage.clear()
  useMetCopies.setState({ met: {} })
  useForgetQuestion.setState({ asked: null })
  closeKeptList()
  const doc = createDocument('Home')
  doc.nodes.sheet = { ...createNode({ layerId: doc.layers[0].id, id: 'sheet', concept: LINKED_DIAGRAM_CONCEPT }), linkedDiagram: LINKED.address }
  useDoc.getState().setDocument(doc)
  await noteOwnDownload(OWN.address, { name: 'Orders', fetched: NOON, fetchedHere: false, changed: false, previous: false })
})

afterEach(() => {
  unmountAll()
  vi.unstubAllGlobals()
  shutdownPersistence()
  toasts.stop()
})

describe('the list of the kept copies, as the page reads it', () => {
  it('asks the server for the list once and for nothing else, and lists the newest download first: each copy with the address that this browser knows for it', async () => {
    await openKeptList()
    expect(sent()).toEqual([{ do: 'list' }])
    expect(rows()).toEqual([
      { host: OWN.host, address: OWN.address },
      { host: LINKED.host, address: LINKED.address },
      { host: 'elsewhere.example', address: undefined },
    ])
    expect(useKeptList.getState().list!.rows.map((row) => [row.own, row.here, row.itself])).toEqual([
      [true, false, false],
      [false, false, false],
      [false, false, false],
    ])
  })

  it('knows an address by the yes to checks of it and by a copy that this page met, and says where the app checks by itself', async () => {
    const other = at('later.example', 'checked')
    const met = at('met.example', 'opened')
    await setYes(other.address, true, NOON)
    noteCopy(met.address, metCopy('Opened', { name: 'Opened', fetched: NOON, fetchedHere: true, changed: false, previous: false }, false))
    copies = [listed(hashOf(other.address), other.host, NOON), listed(hashOf(met.address), met.host, NOON - DAY, { fetchedHere: true })]
    await openKeptList()
    expect(rows()).toEqual([
      { host: other.host, address: other.address },
      { host: met.host, address: met.address },
    ])
    expect(useKeptList.getState().list!.rows.map((row) => [row.itself, row.here])).toEqual([
      [true, false],
      [false, true],
    ])
  })

  it('uses no address that the browser remembers for another workspace folder', async () => {
    const elsewhere = at('other-folder.example', 'theirs')
    localStorage.setItem('superglass.linked.yes.v1', JSON.stringify({ '/home/someone/diagrams': { [elsewhere.address]: NOON } }))
    copies = [listed(hashOf(elsewhere.address), elsewhere.host, NOON)]
    await openKeptList()
    expect(rows()).toEqual([{ host: elsewhere.host, address: undefined }])
  })

  it('pairs no copy whose folder names another host than the address has: the hash alone is not enough', async () => {
    copies = [listed(hashOf(LINKED.address), 'another.example', NOON)]
    await openKeptList()
    expect(rows()).toEqual([{ host: 'another.example', address: undefined }])
  })

  it('takes a download for the person’s own only where the browser remembers the yes to that very copy', async () => {
    copies = [listed(hashOf(OWN.address), OWN.host, NOON - DAY)]
    await openKeptList()
    expect(useKeptList.getState().list!.rows.map((row) => [row.asked?.address, row.own])).toEqual([[OWN.address, false]])
  })

  it('opens no window and says why where no server of the app is behind the page: nothing is sent', async () => {
    vi.mocked(mayAskServer).mockReturnValue(false)
    await openKeptList()
    expect([sent(), useKeptList.getState().list, toasts.messages()]).toEqual([[], null, [refusalSays({ why: 'no-server' })]])
  })

  it.each([
    [403, { error: 'A sentence of the server.', code: 'linked-needs-this-computer' }, 'needs-this-computer'],
    [404, {}, 'no-server'],
    [200, { rows: [] }, 'failed'],
  ] as const)('opens no window and says the app’s own sentence where the server answers %i', async (status, body, why) => {
    listAnswer = () => answered(status, body)
    await openKeptList()
    expect([useKeptList.getState().list, toasts.messages()]).toEqual([null, [refusalSays({ why })]])
  })

  it('is not opened while a label is typed', async () => {
    useUI.setState({ editing: { type: 'node', id: 'any' } })
    await openKeptList()
    useUI.setState({ editing: null })
    expect([sent(), useKeptList.getState().list]).toEqual([[], null])
  })
})

describe('the window that lists the kept copies', () => {
  const open = async (): Promise<void> => {
    mount(
      <KeptList>
        <ForgetQuestion />
      </KeptList>,
    )
    await act(() => openKeptList())
  }
  const settle = (): Promise<void> => act(() => vi.waitFor(() => expect(sent().at(-1)).toEqual({ do: 'list' })))

  it('is not there until the command opens it, and the question of a forget stands without it', () => {
    mount(
      <KeptList>
        <ForgetQuestion />
      </KeptList>,
    )
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    act(() => askToForget(OWN))
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1)
    expect(document.activeElement).toBe(document.querySelector('[data-forget-no]'))
  })

  it('shows of each copy the host, the whole address, whose download it is, what it weighs, and Forget at the end of the row', async () => {
    await setYes(OWN.address, true, NOON)
    await open()
    expect(document.querySelector('.k-dialog__title')!.textContent).toBe(KEPT_LIST.title)
    const [own, linked] = drawn()
    expect([part(own, 'linked-host'), part(own, 'linked-address')]).toEqual([OWN.host, OWN.address])
    const yours = whoseDownload({ own: true, here: false, fetched: NOON }, Date.now())
    expect(part(own, 'kept-detail')).toBe(`Y${yours.slice(1)}, ${sizeWords(2048)}, ${KEPT_LIST.itself}`)
    expect(part(linked, 'kept-detail')).toBe(`Not checked against the address, ${sizeWords(2048)}`)
    expect(drawn().map((row) => forgetOf(row).textContent)).toEqual([KEPT_LIST.forget, KEPT_LIST.forget, KEPT_LIST.forget])
    expect(forgetOf(own).getAttribute('aria-label')).toBe(KEPT_LIST.forgetFrom(OWN.host))
  })

  it('says of a copy whose address this browser does not know that the host is the folder’s word, and how to forget it: its Forget is greyed, can still be reached and opens nothing', async () => {
    await open()
    const unknown = drawn()[2]
    expect(unknown.dataset.keptRow).toBe('unknown')
    expect([part(unknown, 'linked-host'), part(unknown, 'linked-address')]).toEqual(['elsewhere.example', undefined])
    expect(part(unknown, 'kept-unknown')).toBe(`${KEPT_LIST.unknown} ${KEPT_LIST.wayOut}`)
    const button = forgetOf(unknown)
    expect([button.disabled, button.getAttribute('aria-disabled'), button.title]).toEqual([false, 'true', KEPT_LIST.wayOut])
    expect(document.getElementById(button.getAttribute('aria-describedby')!)!.textContent).toContain(KEPT_LIST.wayOut)
    press(button)
    expect(useForgetQuestion.getState().asked).toBeNull()
    expect(sent()).toEqual([{ do: 'list' }])
  })

  it('shows quiet the host that only the folder names, and the host of a copy whose address this browser knows as before', async () => {
    await open()
    const hostOf = (row: HTMLElement): HTMLElement => row.querySelector<HTMLElement>('[data-linked-host]')!
    const hosts = [OWN.host, LINKED.host, 'elsewhere.example']
    expect(drawn().map((row) => row.dataset.keptRow)).toEqual(['known', 'known', 'unknown'])
    expect(drawn().map((row) => hostOf(row).classList.contains('kept-list__host--quiet'))).toEqual([false, false, true])
    expect(drawn().map((row) => hostOf(row).textContent)).toEqual(hosts)
    expect(drawn().map((row) => forgetOf(row).getAttribute('aria-label'))).toEqual(hosts.map(KEPT_LIST.forgetFrom))
  })

  it('opens the question of a forget for the address of the row, over the list, and sends nothing by itself', async () => {
    await open()
    vi.useFakeTimers()
    press(forgetOf(drawn()[0]))
    expect(useForgetQuestion.getState().asked).toEqual(OWN)
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(2)
    // The question has the focus over the list, on the answer that keeps.
    expect(document.activeElement).toBe(document.querySelector('[data-forget-no]'))
    // The question takes no press in its first moment.
    act(() => void vi.advanceTimersByTime(TAKES_NO_PRESS_MS))
    press(document.querySelector('[data-forget-no]')!)
    vi.useRealTimers()
    expect(useForgetQuestion.getState().asked).toBeNull()
    expect([sent(), drawn()]).toEqual([[{ do: 'list' }], expect.objectContaining({ length: 3 })])
  })

  it('reads the list again once the server has answered a forget: the row is gone, and the other rows stand', async () => {
    await open()
    await act(() => forgetByAnswer(OWN))
    await settle()
    expect(sent()).toEqual([{ do: 'list' }, { address: OWN.address, do: 'forget' }, { do: 'list' }])
    await vi.waitFor(() => expect(drawn()).toHaveLength(2))
    expect(drawn().map((row) => part(row, 'linked-host'))).toEqual([LINKED.host, 'elsewhere.example'])
  })

  it('keeps the row where the server refused the forget', async () => {
    await open()
    page.mockImplementationOnce(async () => answered(409, { error: 'A sentence of the server.', code: 'busy' }))
    await act(() => forgetByAnswer(OWN))
    await settle()
    expect(sent()).toHaveLength(3)
    expect(drawn()).toHaveLength(3)
  })

  it('reads nothing again after a forget while the window is closed', async () => {
    await act(() => forgetByAnswer(OWN))
    expect(sent()).toEqual([{ address: OWN.address, do: 'forget' }])
    expect(useKeptList.getState().list).toBeNull()
  })

  it('says in one sentence that no copy is kept, and has no row', async () => {
    copies = []
    await open()
    expect([drawn(), document.querySelector('[data-kept-none]')!.textContent]).toEqual([[], KEPT_LIST.none])
    expect(document.querySelector('[data-kept-more]')).toBeNull()
  })

  it('says under the rows where the folder holds more than the list shows', async () => {
    listAnswer = () => answered(200, { copies, more: true })
    await open()
    expect(document.querySelector('[data-kept-more]')!.textContent).toBe(KEPT_LIST.more)
  })

  it('closes at Esc: nothing was sent but the list, and the drawing is as it was', async () => {
    await open()
    const before = useDoc.getState().doc
    act(() => void (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    expect([useKeptList.getState().list, document.querySelector('[role="dialog"]'), sent()]).toEqual([null, null, [{ do: 'list' }]])
    expect(useDoc.getState().doc).toBe(before)
  })
})
