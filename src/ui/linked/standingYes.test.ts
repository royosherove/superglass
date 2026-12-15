// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { healthNameWritten } from '../../api/wire.mjs'
import { notify } from '../../persistence/notify'
import { workspaceFolder, workspaceFolderNow } from '../../remote/workspaceFolder'
import { mayAskServer } from '../agent/agent'
import { checkBegins, checkEnds } from './asking'
import { checkIsDue, DAY_MS } from './checkDue'
import { noteOwnDownload } from './downloaded'
import { checkWasSent, setYes, switchYes, yesStands } from './standingYes'

vi.mock('../../persistence/notify', () => ({ notify: vi.fn() }))

vi.mock('../../remote/workspaceFolder', () => ({ workspaceFolder: vi.fn(async () => '/home/me/diagrams'), workspaceFolderNow: vi.fn(() => '/home/me/diagrams') }))
vi.mock('../agent/agent', () => ({ mayAskServer: vi.fn(() => true) }))

const ADDRESS = 'https://diagrams.example/team/payments.superglass.json'
const OTHER = 'https://diagrams.example/team/orders.superglass.json'
const KEY = 'superglass.linked.checks.v1'
const NOON = Date.UTC(2026, 11, 5, 12)
const MINUTE = 60 * 1000

const kept = (): unknown => JSON.parse(localStorage.getItem(KEY) ?? 'null')

/** The page's server: asked who it is before a check is due, it names itself and the folder that it serves. */
const fetched = vi.fn(async (_url: string) => ({ ok: true, status: 200, json: async () => ({ ok: true, name: healthNameWritten(), workspace: '/home/me/diagrams' }) }) as Response)

/** The server names this folder, or none, and the page has heard it. */
function served(folder: string | null): void {
  vi.mocked(workspaceFolder).mockResolvedValue(folder)
  vi.mocked(workspaceFolderNow).mockReturnValue(folder)
}

beforeEach(() => {
  localStorage.clear()
  served('/home/me/diagrams')
  vi.mocked(mayAskServer).mockReturnValue(true)
  fetched.mockClear()
  vi.stubGlobal('fetch', fetched)
  return () => vi.unstubAllGlobals()
})

describe('the yes to checks that the app makes by itself', () => {
  it('stands for no address until it is given', async () => {
    expect(yesStands(ADDRESS)).toBe(false)
    expect(await checkIsDue(ADDRESS, NOON + 400 * DAY_MS)).toBe(false)
  })

  it('is kept under a key of its own, by workspace folder and address, as the one moment it was given', async () => {
    expect(await setYes(ADDRESS, true, NOON)).toBe(true)
    expect(yesStands(ADDRESS)).toBe(true)
    expect(kept()).toEqual({ '/home/me/diagrams': { [ADDRESS]: NOON } })
  })

  it('is taken back for that address alone, and given again', async () => {
    await setYes(ADDRESS, true, NOON)
    await setYes(OTHER, true, NOON)
    await setYes(ADDRESS, false, NOON)
    expect([yesStands(ADDRESS), yesStands(OTHER)]).toEqual([false, true])
    expect(kept()).toEqual({ '/home/me/diagrams': { [OTHER]: NOON } })
    await setYes(ADDRESS, true, NOON + MINUTE)
    expect(yesStands(ADDRESS)).toBe(true)
  })

  it('stands in the workspace folder it was given in and in no other', async () => {
    await setYes(ADDRESS, true, NOON)
    served('/home/me/other')
    expect(await checkIsDue(ADDRESS, NOON + 2 * DAY_MS)).toBe(false)
    expect(yesStands(ADDRESS)).toBe(false)
  })

  it('is read from the browser at each call: what another window wrote or took away holds at once', async () => {
    await setYes(ADDRESS, true, NOON)
    localStorage.removeItem(KEY)
    expect(yesStands(ADDRESS)).toBe(false)
    localStorage.setItem(KEY, JSON.stringify({ '/home/me/diagrams': { [ADDRESS]: NOON } }))
    expect(yesStands(ADDRESS)).toBe(true)
  })

  it('is not given by what the browser remembers of a download from before: that was a yes to one download', async () => {
    await noteOwnDownload(ADDRESS, { name: 'Payments', fetched: NOON, fetchedHere: true, changed: false, previous: false })
    expect(localStorage.getItem('superglass.linked.yes.v1')).not.toBeNull()
    expect(yesStands(ADDRESS)).toBe(false)
    expect(await checkIsDue(ADDRESS, NOON + 2 * DAY_MS)).toBe(false)
  })

  it('takes nothing but a moment for a yes: a text, a list or a switch under the key is none', async () => {
    for (const forged of ['yes', true, [NOON], { at: NOON }, null]) {
      localStorage.setItem(KEY, JSON.stringify({ '/home/me/diagrams': { [ADDRESS]: forged } }))
      expect([forged, yesStands(ADDRESS), await checkIsDue(ADDRESS, NOON + 2 * DAY_MS)]).toEqual([forged, false, false])
    }
  })

  it('keeps nothing and stands nowhere where no server names a workspace folder', async () => {
    served(null)
    expect(await setYes(ADDRESS, true, NOON)).toBe(false)
    expect(kept()).toBeNull()
    expect(yesStands(ADDRESS)).toBe(false)
  })

  it('remembers the 200 newest addresses of a folder, as the memory of the downloads does', async () => {
    for (let n = 0; n <= 200; n++) await setYes(`${ADDRESS}?${n}`, true, NOON + n)
    const addresses = Object.keys((kept() as Record<string, Record<string, number>>)['/home/me/diagrams'])
    expect([addresses.length, addresses[0], addresses.at(-1)]).toEqual([200, `${ADDRESS}?1`, `${ADDRESS}?200`])
  })

  it('remembers the 20 folders that were written last', async () => {
    for (let n = 0; n <= 20; n++) {
      served(`/home/me/${n}`)
      await setYes(ADDRESS, true, NOON)
    }
    const folders = Object.keys(kept() as Record<string, unknown>)
    expect([folders.length, folders[0], folders.at(-1)]).toEqual([20, '/home/me/1', '/home/me/20'])
  })
})

describe('whether a check of an address is due now', () => {
  beforeEach(async () => {
    await setYes(ADDRESS, true, NOON)
  })

  it('is a day of 24 hours', () => {
    expect(DAY_MS).toBe(24 * 60 * 60 * 1000)
  })

  it('is not so a minute short of a day after the yes, and is so a day after it, once the page’s server has said who it is', async () => {
    expect(await checkIsDue(ADDRESS, NOON + DAY_MS - MINUTE)).toBe(false)
    expect(fetched).not.toHaveBeenCalled()
    expect(await checkIsDue(ADDRESS, NOON + DAY_MS)).toBe(true)
    expect(fetched.mock.calls.map(([url]) => url)).toEqual(['/api/health'])
  })

  it('is not so for a day after a check was sent, whoever chose it and whatever came of it', async () => {
    await checkWasSent(ADDRESS, NOON + DAY_MS)
    expect(kept()).toEqual({ '/home/me/diagrams': { [ADDRESS]: NOON + DAY_MS } })
    expect(await checkIsDue(ADDRESS, NOON + 2 * DAY_MS - MINUTE)).toBe(false)
    expect(await checkIsDue(ADDRESS, NOON + 2 * DAY_MS)).toBe(true)
  })

  it('gives no yes where a check is sent of an address that has none', async () => {
    await checkWasSent(OTHER, NOON)
    expect(yesStands(OTHER)).toBe(false)
  })

  it('is not so while a check of that address is asking', async () => {
    checkBegins(ADDRESS)
    expect(await checkIsDue(ADDRESS, NOON + DAY_MS)).toBe(false)
    checkEnds(ADDRESS)
    expect(await checkIsDue(ADDRESS, NOON + DAY_MS)).toBe(true)
  })

  it('is not so on a page that no Superglass server serves', async () => {
    vi.mocked(mayAskServer).mockReturnValue(false)
    expect(await checkIsDue(ADDRESS, NOON + DAY_MS)).toBe(false)
  })

  it('is not so while the clock stands a day or less before the moment that is kept: a clock that was set back a little sends nothing', async () => {
    expect(await checkIsDue(ADDRESS, NOON - MINUTE)).toBe(false)
    expect(await checkIsDue(ADDRESS, NOON - DAY_MS)).toBe(false)
  })

  it('is so where the moment that is kept lies more than a day ahead of the clock: no check of that day wrote it', async () => {
    expect(await checkIsDue(ADDRESS, NOON - DAY_MS - 1)).toBe(true)
    expect(await checkIsDue(ADDRESS, NOON - 3 * DAY_MS)).toBe(true)
  })
})

describe('the press that switches the checks that the app makes by itself', () => {
  const ASKED = { address: ADDRESS, host: 'diagrams.example' }

  beforeEach(() => {
    vi.mocked(notify).mockClear()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOON)
    return () => vi.useRealTimers()
  })

  it('gives the yes where none stands, also for a copy that was kept before, and says what going inside does from now on', async () => {
    await switchYes(ASKED)
    expect(yesStands(ADDRESS)).toBe(true)
    expect(vi.mocked(notify).mock.calls).toEqual([['Going inside a shape that links to this address now asks diagrams.example whether the diagram has changed, once a day at the most, and keeps a changed diagram beside your copy.']])
  })

  it('begins the day of the yes at the press: no check is due before a day after it', async () => {
    await switchYes(ASKED)
    expect(await checkIsDue(ADDRESS, NOON + DAY_MS - MINUTE)).toBe(false)
    expect(await checkIsDue(ADDRESS, NOON + DAY_MS)).toBe(true)
  })

  it('takes the yes back where it stands, and says that the copy stays', async () => {
    await setYes(ADDRESS, true, NOON - 3 * DAY_MS)
    await switchYes(ASKED)
    expect(yesStands(ADDRESS)).toBe(false)
    expect(await checkIsDue(ADDRESS, NOON)).toBe(false)
    expect(vi.mocked(notify).mock.calls).toEqual([['Going inside a shape that links to this address no longer asks diagrams.example. Your copy stays as it is.']])
  })

  it('gives it again at the next press', async () => {
    await switchYes(ASKED)
    await switchYes(ASKED)
    await switchYes(ASKED)
    expect(yesStands(ADDRESS)).toBe(true)
  })

  it('goes by what the browser keeps at the press: a yes that another window took back is given', async () => {
    await setYes(ADDRESS, true, NOON)
    localStorage.removeItem(KEY)
    await switchYes(ASKED)
    expect(yesStands(ADDRESS)).toBe(true)
  })

  it('asks no host and sends nothing', async () => {
    await switchYes(ASKED)
    await switchYes(ASKED)
    expect(fetched).not.toHaveBeenCalled()
  })

  it('keeps nothing where no server names a workspace folder, and says that no server answers', async () => {
    served(null)
    await switchYes(ASKED)
    expect(kept()).toBeNull()
    expect(vi.mocked(notify).mock.calls).toEqual([['No Superglass server that downloads linked diagrams answers here.', 'error']])
  })
})
