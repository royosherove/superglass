// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { healthNameWritten } from '../../api/wire.mjs'
import { shutdownPersistence } from '../../persistence'
import { recordToasts } from '../../persistence/testing/app'
import type { LinkedWhy } from '../../remote/linked'
import { useUI } from '../../store/uiStore'
import { mayAskServer } from '../agent/agent'
import { freshPage, tabNames } from '../docTabs/testkit'
import { noteOwnDownload } from './downloaded'
import { askToForget, forgetByAnswer, leaveForget, useForgetQuestion } from './forget'
import { metCopy, noteCopy, useMetCopies } from './opened'
import { setYes } from './standingYes'
import { FORGET_SAYS, notForgottenSays, refusalSays } from './words'

vi.mock('../../samples', async () => (await import('../../persistence/testing/app')).fakeSamplesModule())
vi.mock('../../remote/workspaceFolder', () => ({ workspaceFolder: vi.fn(async () => '/home/me/diagrams') }))
vi.mock('../agent/agent', () => ({ mayAskServer: vi.fn(() => true) }))

/**
 * FORGETTING THE KEPT COPY OF A LINKED DIAGRAM, behind the answer of its question: one word to the server, and
 * what this browser and the page forget once the server keeps nothing of the address any more.
 */

const FOLDER = '/home/me/diagrams'
const ASKED = { address: 'https://diagrams.example/team/payments.superglass.json', host: 'diagrams.example' }
const OTHER = { address: 'https://diagrams.example/team/other.superglass.json', host: 'diagrams.example' }
const CARD = { name: 'Payments', fetched: 1_780_000_000_000, fetchedHere: true, changed: true, previous: true }
const SINCE = 1_780_000_100_000
const YES = 'superglass.linked.yes.v1'
const CHECKS = 'superglass.linked.checks.v1'

const answered = (status: number, body: unknown): Response => ({ ok: status >= 200 && status < 300, status, json: async () => body }) as Response
const fetched = vi.fn<(url: string, init: RequestInit) => Promise<Response>>()
/** Every request of the page: its server says who it is and which folder it serves, and `fetched` answers the route of linked diagrams. */
const page = vi.fn((url: string, init: RequestInit) => (url === '/api/health' ? Promise.resolve(answered(200, { ok: true, name: healthNameWritten(), workspace: FOLDER })) : fetched(url, init)))
/** What was sent to the route, in its order. */
const sent = (): unknown[] => page.mock.calls.filter(([url]) => url === '/api/linked').map(([, init]) => JSON.parse(init.body as string) as unknown)
const kept = (key: string): unknown => JSON.parse(localStorage.getItem(key) ?? '{}')
const met = (): string[] => Object.keys(useMetCopies.getState().met)
let toasts: ReturnType<typeof recordToasts>

/** What the browser keeps and the page has met of both addresses. */
const OF_BOTH = [{ [FOLDER]: { [ASKED.address]: CARD.fetched, [OTHER.address]: CARD.fetched } }, { [FOLDER]: { [ASKED.address]: SINCE, [OTHER.address]: SINCE } }, [ASKED.address, OTHER.address]]
const now = (): unknown[] => [kept(YES), kept(CHECKS), met()]

beforeEach(async () => {
  freshPage()
  toasts = recordToasts()
  fetched.mockReset()
  page.mockClear()
  vi.stubGlobal('fetch', page)
  vi.mocked(mayAskServer).mockReturnValue(true)
  useMetCopies.setState({ met: {} })
  useForgetQuestion.setState({ asked: null })
  localStorage.removeItem(YES)
  localStorage.removeItem(CHECKS)
  // The person downloaded both diagrams and said yes to checks of both, and the page met a copy of each.
  for (const { address } of [ASKED, OTHER]) {
    await noteOwnDownload(address, CARD)
    await setYes(address, true, SINCE)
    noteCopy(address, metCopy('Payments', CARD, true))
  }
})

afterEach(() => {
  vi.unstubAllGlobals()
  shutdownPersistence()
  toasts.stop()
})

describe('the answer that forgets the kept copy of a linked diagram', () => {
  it('begins with a download, a yes to checks and a copy that the page met, of two addresses', () => {
    expect(now()).toEqual(OF_BOTH)
  })

  it('sends one word about the one address and, at the server’s yes, forgets the download, the yes to checks and what the page met of that address alone', async () => {
    fetched.mockResolvedValue(answered(200, { address: ASKED.address, host: ASKED.host }))
    const tabs = tabNames()
    await forgetByAnswer(ASKED)
    expect(sent()).toEqual([{ address: ASKED.address, do: 'forget' }])
    expect(now()).toEqual([{ [FOLDER]: { [OTHER.address]: CARD.fetched } }, { [FOLDER]: { [OTHER.address]: SINCE } }, [OTHER.address]])
    expect(toasts.all.map(({ message, tone }) => [message, tone])).toEqual([[FORGET_SAYS.forgotten(ASKED.host), 'success']])
    expect(tabNames()).toEqual(tabs)
  })

  it('forgets what the browser kept of the address all the same where the server says that no copy was kept, and says that', async () => {
    fetched.mockResolvedValue(answered(404, { error: 'A sentence of the server.', code: 'no-copy' }))
    await forgetByAnswer(ASKED)
    expect(now()).toEqual([{ [FOLDER]: { [OTHER.address]: CARD.fetched } }, { [FOLDER]: { [OTHER.address]: SINCE } }, [OTHER.address]])
    expect(toasts.all.map(({ message, tone }) => [message, tone])).toEqual([[FORGET_SAYS.none(ASKED.host), 'info']])
  })

  it.each<[number, string, LinkedWhy]>([
    [507, 'not-removed', 'not-removed'],
    [409, 'busy', 'busy'],
    [500, 'failed', 'failed'],
    [403, 'linked-needs-the-app', 'needs-the-app'],
  ])('forgets nothing of the browser or the page where the server answers %i %s: the copy is still kept, and the app says why', async (status, code, why) => {
    fetched.mockResolvedValue(answered(status, { error: 'A sentence of the server.', code }))
    await forgetByAnswer(ASKED)
    expect(now()).toEqual(OF_BOTH)
    expect(toasts.all.map(({ message, tone }) => [message, tone])).toEqual([[notForgottenSays({ why } as Parameters<typeof notForgottenSays>[0]), 'error']])
  })

  it('sends nothing on a page that no server of the app serves, and says what a check says there', async () => {
    vi.mocked(mayAskServer).mockReturnValue(false)
    await forgetByAnswer(ASKED)
    expect(sent()).toEqual([])
    expect(now()).toEqual(OF_BOTH)
    expect(toasts.messages()).toEqual([refusalSays({ why: 'no-server' })])
  })

  it('closes the question that it answers, before the server has answered', async () => {
    askToForget(ASKED)
    fetched.mockReturnValue(new Promise(() => undefined))
    void forgetByAnswer(ASKED)
    expect(useForgetQuestion.getState().asked).toBeNull()
  })
})

describe('the question of a forget', () => {
  it('is opened for one address at a time, sends nothing by itself, and is left with nothing forgotten', () => {
    askToForget(ASKED)
    askToForget(OTHER)
    expect(useForgetQuestion.getState().asked).toEqual(OTHER)
    leaveForget()
    expect(useForgetQuestion.getState().asked).toBeNull()
    expect(sent()).toEqual([])
    expect(now()).toEqual(OF_BOTH)
  })

  it('is not opened while a label is typed', () => {
    useUI.setState({ editing: { type: 'node', id: 'any' } })
    askToForget(ASKED)
    useUI.setState({ editing: null })
    expect(useForgetQuestion.getState().asked).toBeNull()
  })
})
