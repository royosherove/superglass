// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { healthNameWritten } from '../../api/wire.mjs'
import { notify } from '../../persistence/notify'
import { forgetServer, pageHealth } from '../../remote/health'
import { mayAskServer } from '../agent/agent'
import { checkIsDue, DAY_MS } from './checkDue'
import { setYes, switchYes, yesStands } from './standingYes'
import { ITSELF_SAYS } from './words'

vi.mock('../../persistence/notify', () => ({ notify: vi.fn() }))
// The page may ask its server from the first row on, and not while the modules load: every request is a row's own.
vi.mock('../agent/agent', () => ({ mayAskServer: vi.fn(() => false) }))

/**
 * THE YES TO CHECKS WHERE THE SERVER BEHIND THE PAGE SERVES ANOTHER FOLDER THAN BEFORE. A page stays open while
 * its server is started again for another workspace. The page goes by the folder that the server named last
 * (src/remote/health.ts), so a yes stands in the folder it was given in and in no other, and a check that is due
 * has the server say once more who it is before a host is asked. Nothing is stood in for here but the server: it
 * says who it is and which folder it serves, and every request of the page is counted.
 */

const ADDRESS = 'https://diagrams.example/team/payments.superglass.json'
const OTHER = 'https://diagrams.example/team/orders.superglass.json'
const ASKED = { address: ADDRESS, host: 'diagrams.example' }
const NOON = Date.UTC(2026, 11, 5, 12)
const FIRST = '/home/me/diagrams'
const SECOND = '/home/me/second'

/** The folder that the server serves now. */
let serves: string
/** Every request that the page sent, in its order. */
let sent: string[]
/** What answers the page's question now: its server, until a row says otherwise. */
let answers: () => Promise<Response>

const answered = (body: unknown): Response => ({ ok: true, status: 200, json: async () => body }) as Response
/** The server's own answer: its name, and the folder that it serves at that moment. */
const server = async (): Promise<Response> => answered({ ok: true, name: healthNameWritten(), workspace: serves })

/** What the browser keeps of the yes, by folder and address. */
const kept = (): unknown => JSON.parse(localStorage.getItem('superglass.linked.checks.v1') ?? '{}')

/** The server is started again for this folder, and the page asks who its server is, as a look of the chat does. */
async function serverMovesTo(folder: string): Promise<void> {
  serves = folder
  await pageHealth(true)
}

beforeEach(() => {
  localStorage.clear()
  forgetServer()
  vi.mocked(notify).mockClear()
  vi.mocked(mayAskServer).mockReturnValue(true)
  serves = FIRST
  sent = []
  answers = server
  vi.stubGlobal('fetch', (url: string) => {
    sent.push(url)
    return answers()
  })
  return () => vi.unstubAllGlobals()
})

describe('the tick of the row that switches the checks, after the server moved to another folder', () => {
  it('is of the folder that is served now: none where no yes stands there, and the first folder’s again once that one is back', async () => {
    await setYes(ADDRESS, true, NOON)
    expect(yesStands(ADDRESS)).toBe(true)
    await serverMovesTo(SECOND)
    expect(yesStands(ADDRESS)).toBe(false)
    await serverMovesTo(FIRST)
    expect(yesStands(ADDRESS)).toBe(true)
    // One request for the folder as the yes was given and one at each move: the tick itself asks nobody.
    expect(sent).toEqual(['/api/health', '/api/health', '/api/health'])
    expect(kept()).toEqual({ [FIRST]: { [ADDRESS]: NOON } })
  })

  it('stands in the second folder where the yes was given there, and not in the first', async () => {
    await serverMovesTo(SECOND)
    await setYes(ADDRESS, true, NOON)
    await serverMovesTo(FIRST)
    expect(yesStands(ADDRESS)).toBe(false)
    await serverMovesTo(SECOND)
    expect(yesStands(ADDRESS)).toBe(true)
    expect(sent).toHaveLength(3)
  })

  it('says what one press of the row does: with no tick the press gives the yes in the folder that is served now, and the next takes it back there', async () => {
    await setYes(ADDRESS, true, NOON)
    await serverMovesTo(SECOND)
    expect(yesStands(ADDRESS)).toBe(false)
    await switchYes(ASKED)
    expect([yesStands(ADDRESS), Object.keys(kept() as object)]).toEqual([true, [FIRST, SECOND]])
    await switchYes(ASKED)
    expect([yesStands(ADDRESS), kept()]).toEqual([false, { [FIRST]: { [ADDRESS]: NOON }, [SECOND]: {} }])
    expect(vi.mocked(notify).mock.calls).toEqual([[ITSELF_SAYS.on('diagrams.example')], [ITSELF_SAYS.off('diagrams.example')]])
    // The two presses asked nobody: the folder was named at the move.
    expect(sent).toHaveLength(2)
  })
})

describe('a check that is due, before a host is asked', () => {
  const DUE = NOON + DAY_MS

  it('has the server say once more who it is and goes by the folder that it names: the yes of the folder before sends no check', async () => {
    await setYes(ADDRESS, true, NOON)
    // The server is started again for the second folder, and the page has not asked since.
    serves = SECOND
    expect([await checkIsDue(ADDRESS, DUE), sent]).toEqual([false, ['/api/health', '/api/health']])
    // The page goes by the second folder from then on: the row has no tick, and the next going inside asks nothing.
    expect([yesStands(ADDRESS), await checkIsDue(ADDRESS, DUE), sent.length]).toEqual([false, false, 2])
    expect(kept()).toEqual({ [FIRST]: { [ADDRESS]: NOON } })
  })

  it('sends that one request and no second where the server serves the folder of the yes, and none where no check is due', async () => {
    await setYes(ADDRESS, true, NOON)
    expect([await checkIsDue(ADDRESS, DUE - 1), sent.length]).toEqual([false, 1])
    expect([await checkIsDue(ADDRESS, DUE), sent.length]).toEqual([true, 2])
    expect([await checkIsDue(OTHER, DUE), sent.length]).toEqual([false, 2])
  })

  it('waits for an ask that is on its way and sends none of its own: the yes is read in the folder which that answer names', async () => {
    await setYes(ADDRESS, true, NOON)
    serves = SECOND
    let answer = (): void => undefined
    const held = new Promise<void>((go) => (answer = go))
    answers = async () => {
      await held
      return server()
    }
    const looking = pageHealth(true)
    const due = checkIsDue(ADDRESS, DUE)
    // The check has read the yes of the first folder by now and waits for the server.
    await new Promise((go) => setTimeout(go, 0))
    answer()
    expect([await due, (await looking).folder, sent.length]).toEqual([false, SECOND, 2])
  })

  it.each<[string, () => Promise<Response>]>([
    ['another program answers on the port and names the folder of the yes', async () => answered({ ok: true, name: 'another-program', workspace: FIRST })],
    ['the server names no folder', async () => answered({ ok: true, name: healthNameWritten() })],
    ['nobody answers', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('is not due where %s', async (_what, answer) => {
    await setYes(ADDRESS, true, NOON)
    answers = answer
    expect([await checkIsDue(ADDRESS, DUE), sent.length]).toEqual([false, 2])
    // The yes is kept as it was: the check is due once the server answers for its folder.
    answers = server
    expect([await checkIsDue(ADDRESS, DUE), sent.length, kept()]).toEqual([true, 3, { [FIRST]: { [ADDRESS]: NOON } }])
  })
})
