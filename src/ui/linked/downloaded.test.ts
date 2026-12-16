// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { workspaceFolder } from '../../remote/workspaceFolder'
import { forgetDownload, isOwnDownload, noteOwnDownload } from './downloaded'

vi.mock('../../remote/workspaceFolder', () => ({ workspaceFolder: vi.fn(async () => '/home/me/diagrams') }))

const ADDRESS = 'https://diagrams.example/team/payments.superglass.json'
const FOUND = { name: 'Payments', fetched: 1_780_000_000_000, fetchedHere: false, changed: false, previous: false }

beforeEach(() => {
  localStorage.clear()
  vi.mocked(workspaceFolder).mockResolvedValue('/home/me/diagrams')
})

describe('forgetting the download of an address', () => {
  const OTHER = 'https://diagrams.example/team/other.superglass.json'
  const kept = (): unknown => JSON.parse(localStorage.getItem('superglass.linked.yes.v1')!)

  it('takes that address out of the folder that the server names, and leaves every other address and folder as it was', async () => {
    await noteOwnDownload(ADDRESS, FOUND)
    await noteOwnDownload(OTHER, FOUND)
    vi.mocked(workspaceFolder).mockResolvedValue('/home/someone/diagrams')
    await noteOwnDownload(ADDRESS, FOUND)
    vi.mocked(workspaceFolder).mockResolvedValue('/home/me/diagrams')
    await forgetDownload(ADDRESS)
    expect(kept()).toEqual({ '/home/someone/diagrams': { [ADDRESS]: FOUND.fetched }, '/home/me/diagrams': { [OTHER]: FOUND.fetched } })
    expect(await isOwnDownload(ADDRESS, FOUND)).toBe(false)
  })

  it('forgets nothing where no server names a workspace folder', async () => {
    await noteOwnDownload(ADDRESS, FOUND)
    vi.mocked(workspaceFolder).mockResolvedValue(null)
    await forgetDownload(ADDRESS)
    expect(kept()).toEqual({ '/home/me/diagrams': { [ADDRESS]: FOUND.fetched } })
  })

  /** Twenty workspace folders, each with one download remembered: as many as the browser keeps. */
  const rememberTwenty = async (): Promise<void> => {
    for (let n = 0; n < 20; n++) {
      vi.mocked(workspaceFolder).mockResolvedValue(`/home/me/w${n}`)
      await noteOwnDownload(ADDRESS, FOUND)
    }
  }

  it('writes nothing in a workspace folder of which it remembers nothing: twenty folders stay as they were, and no entry is laid for a twenty-first', async () => {
    await rememberTwenty()
    const before = localStorage.getItem('superglass.linked.yes.v1')
    vi.mocked(workspaceFolder).mockResolvedValue('/home/me/w20')
    await forgetDownload(ADDRESS)
    expect(localStorage.getItem('superglass.linked.yes.v1')).toBe(before)
    expect(Object.keys(kept() as object)).toHaveLength(20)
  })

  it('leaves the order of the folders as it was where the folder does not hold the address', async () => {
    await rememberTwenty()
    vi.mocked(workspaceFolder).mockResolvedValue('/home/me/w0')
    await forgetDownload(OTHER)
    expect(Object.keys(kept() as object)[0]).toBe('/home/me/w0')
  })

  it('writes the folder as the newest where it takes an address out', async () => {
    await rememberTwenty()
    vi.mocked(workspaceFolder).mockResolvedValue('/home/me/w0')
    await forgetDownload(ADDRESS)
    const folders = Object.keys(kept() as object)
    expect(folders).toHaveLength(20)
    expect(folders[19]).toBe('/home/me/w0')
    expect((kept() as Record<string, unknown>)['/home/me/w0']).toEqual({})
  })
})

describe('whether a kept copy is the person’s own download', () => {
  it('is not so of a copy that the server downloaded since it started, where this browser remembers no yes: a program can have had it downloaded', async () => {
    expect(await isOwnDownload(ADDRESS, { ...FOUND, fetchedHere: true })).toBe(false)
  })

  it('is not so of a copy the server found in the folder, of which this browser remembers no yes', async () => {
    expect(await isOwnDownload(ADDRESS, FOUND)).toBe(false)
  })

  it('is so once the person had that very copy downloaded, under the browser’s key for it, by folder and address', async () => {
    await noteOwnDownload(ADDRESS, FOUND)
    expect(await isOwnDownload(ADDRESS, FOUND)).toBe(true)
    expect(JSON.parse(localStorage.getItem('superglass.linked.yes.v1')!)).toEqual({ '/home/me/diagrams': { [ADDRESS]: FOUND.fetched } })
  })

  it('is not so of another copy of the same address, of another address, or in another workspace folder', async () => {
    await noteOwnDownload(ADDRESS, FOUND)
    expect(await isOwnDownload(ADDRESS, { ...FOUND, fetched: FOUND.fetched + 60_000 })).toBe(false)
    expect(await isOwnDownload('https://diagrams.example/team/other.superglass.json', FOUND)).toBe(false)
    vi.mocked(workspaceFolder).mockResolvedValue('/home/someone/diagrams')
    expect(await isOwnDownload(ADDRESS, FOUND)).toBe(false)
  })

  it('keeps what it remembers of other addresses and other folders', async () => {
    await noteOwnDownload(ADDRESS, FOUND)
    await noteOwnDownload('https://diagrams.example/team/other.superglass.json', FOUND)
    vi.mocked(workspaceFolder).mockResolvedValue('/home/me/second')
    await noteOwnDownload(ADDRESS, { ...FOUND, fetched: 5 })
    expect(JSON.parse(localStorage.getItem('superglass.linked.yes.v1')!)).toEqual({
      '/home/me/diagrams': { [ADDRESS]: FOUND.fetched, 'https://diagrams.example/team/other.superglass.json': FOUND.fetched },
      '/home/me/second': { [ADDRESS]: 5 },
    })
  })

  it('remembers nothing, and takes nothing for the person’s own, where no server names a workspace folder', async () => {
    vi.mocked(workspaceFolder).mockResolvedValue(null)
    await noteOwnDownload(ADDRESS, FOUND)
    expect(localStorage.getItem('superglass.linked.yes.v1')).toBeNull()
    expect(await isOwnDownload(ADDRESS, FOUND)).toBe(false)
  })
})

describe('how much the browser remembers of the person’s downloads', () => {
  const address = (n: number): string => `https://diagrams.example/team/d${n}.superglass.json`
  const remembered = (): Record<string, Record<string, number>> => JSON.parse(localStorage.getItem('superglass.linked.yes.v1')!) as Record<string, Record<string, number>>

  it('is the 200 newest addresses of a workspace folder: the one that was written longest ago goes', async () => {
    for (let n = 0; n <= 200; n++) await noteOwnDownload(address(n), FOUND)
    const addresses = Object.keys(remembered()['/home/me/diagrams'])
    expect(addresses).toHaveLength(200)
    expect([addresses[0], addresses[199]]).toEqual([address(1), address(200)])
    expect(await isOwnDownload(address(0), FOUND)).toBe(false)
    expect(await isOwnDownload(address(200), FOUND)).toBe(true)
  })

  it('takes an address that is downloaded again for the newest', async () => {
    for (let n = 0; n < 3; n++) await noteOwnDownload(address(n), FOUND)
    await noteOwnDownload(address(0), { ...FOUND, fetched: 7 })
    expect(Object.entries(remembered()['/home/me/diagrams'])).toEqual([
      [address(1), FOUND.fetched],
      [address(2), FOUND.fetched],
      [address(0), 7],
    ])
    for (let n = 3; n <= 200; n++) await noteOwnDownload(address(n), FOUND)
    const addresses = Object.keys(remembered()['/home/me/diagrams'])
    expect(addresses).toHaveLength(200)
    expect(addresses[0]).toBe(address(2))
    expect(addresses).toContain(address(0))
  })

  it('is 20 workspace folders: the one that was written longest ago goes, and a folder that is written again is the newest', async () => {
    for (let n = 0; n < 20; n++) {
      vi.mocked(workspaceFolder).mockResolvedValue(`/home/me/w${n}`)
      await noteOwnDownload(ADDRESS, FOUND)
    }
    vi.mocked(workspaceFolder).mockResolvedValue('/home/me/w0')
    await noteOwnDownload(address(1), FOUND)
    vi.mocked(workspaceFolder).mockResolvedValue('/home/me/w20')
    await noteOwnDownload(ADDRESS, FOUND)
    const folders = Object.keys(remembered())
    expect(folders).toHaveLength(20)
    expect(folders.slice(-2)).toEqual(['/home/me/w0', '/home/me/w20'])
    expect(folders).not.toContain('/home/me/w1')
    expect(remembered()['/home/me/w0']).toEqual({ [ADDRESS]: FOUND.fetched, [address(1)]: FOUND.fetched })
  })

  it('holds a stored value that is longer than its bound to the bound at the next download', async () => {
    const many = Object.fromEntries(Array.from({ length: 2001 }, (_, n) => [address(n), 1]))
    localStorage.setItem('superglass.linked.yes.v1', JSON.stringify({ '/home/me/diagrams': many }))
    await noteOwnDownload(ADDRESS, FOUND)
    const addresses = Object.keys(remembered()['/home/me/diagrams'])
    expect(addresses).toHaveLength(200)
    expect(addresses[199]).toBe(ADDRESS)
  })
})
