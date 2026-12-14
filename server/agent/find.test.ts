import { execFileSync } from 'node:child_process'
import { lstat, mkdir, mkdtemp, opendir, realpath, rename, rm, stat, symlink, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { DEEPEST, filePlaces, LONGEST_MS, look, MOST_NAMES, searchAsked, sameTime } from './find'
import type { FileAsked, LookParts, Standing } from './find'

/**
 * The search for files under one folder (./find.ts), on folders that each case makes under a temporary folder
 * of its own. Where a case needs what no case should make (20,000 names, another disk, two seconds), the
 * listing, `lstat` or the clock that the search is handed stands in for the disk.
 */

/** The time of change every file of these cases is given, in milliseconds. */
const WHEN = 1_700_000_000_123
const BYTES = 'four'

let root: string
let made = 0

beforeAll(async () => {
  root = await realpath(await mkdtemp(path.join(tmpdir(), 'file-search-')))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

/** A new empty folder for one case. */
async function folderOfCase(): Promise<string> {
  const folder = path.join(root, `case-${++made}`)
  await mkdir(folder)
  return folder
}

/** A file under `folder`, with the folders above it, changed at `when`. */
async function file(folder: string, under: string, text = BYTES, when = WHEN): Promise<void> {
  const at = path.join(folder, under)
  await mkdir(path.dirname(at), { recursive: true })
  await writeFile(at, text)
  await utimes(at, new Date(when), new Date(when))
}

const asked = (name: string, size = BYTES.length, modified = WHEN): FileAsked => ({ name, size, modified })

/** The disk itself, as the search reads it. */
const disk: LookParts = {
  async list(folder, most) {
    const names: string[] = []
    for await (const entry of await opendir(folder)) if (names.length <= most) names.push(entry.name)
    return names
  },
  what: (at) => lstat(at, { bigint: true }),
  now: () => 0,
}

const deviceOf = async (folder: string): Promise<bigint> => (await stat(folder, { bigint: true })).dev
const looked = async (folder: string, files: FileAsked[], parts: Partial<LookParts> = {}) => look(folder, await deviceOf(folder), files, { ...disk, ...parts })
const down = (count: number): string => Array.from({ length: count }, (_, index) => `d${index + 1}`).join('/')

describe('the search for files under a folder', () => {
  it('finds a file in the folder itself and one four folders down, each by its names from the folder', async () => {
    const folder = await folderOfCase()
    await file(folder, 'page.html')
    await file(folder, 'one/two/three/four/photo.png')
    expect(await looked(folder, [asked('page.html'), asked('photo.png')])).toEqual({ found: [['page.html'], ['one', 'two', 'three', 'four', 'photo.png']], names: 6, short: null })
  })

  it('ends as soon as every file is found: a file in the folder itself costs one listing', async () => {
    const folder = await folderOfCase()
    await file(folder, 'page.html')
    await file(folder, 'deep/other.txt')
    let listings = 0
    const { found } = await looked(folder, [asked('page.html')], { list: (at, most) => (listings++, disk.list(at, most)) })
    expect([found, listings]).toEqual([[['page.html']], 1])
  })

  it('matches no link and enters none: to a file in the folder, to a file outside it, to a folder that holds the file', async () => {
    const folder = await folderOfCase()
    const outside = await folderOfCase()
    await file(folder, 'kept/real.html')
    await file(outside, 'away.html')
    await file(outside, 'held/inner.html')
    await symlink(path.join(folder, 'kept', 'real.html'), path.join(folder, 'page.html'))
    await symlink(path.join(outside, 'away.html'), path.join(folder, 'away.html'))
    await symlink(path.join(outside, 'held'), path.join(folder, 'linked'))
    expect(await looked(folder, [asked('page.html'), asked('away.html'), asked('inner.html')])).toEqual({ found: [null, null, null], names: 5, short: null })
  })

  it('does not match a pipe of the name, and does not wait at it', async () => {
    const folder = await folderOfCase()
    execFileSync('mkfifo', [path.join(folder, 'page.html')])
    expect(await looked(folder, [asked('page.html', 0)])).toEqual({ found: [null], names: 1, short: null })
  })

  it('lists no folder whose name begins with a dot and no node_modules', async () => {
    const folder = await folderOfCase()
    await file(folder, '.git/page.html')
    await file(folder, 'node_modules/page.html')
    await file(folder, 'src/node_modules/page.html')
    expect(await looked(folder, [asked('page.html')])).toEqual({ found: [null], names: 4, short: null })
  })

  it('finds a file whose own name begins with a dot', async () => {
    const folder = await folderOfCase()
    await file(folder, 'site/.htaccess')
    expect((await looked(folder, [asked('.htaccess')])).found).toEqual([['site', '.htaccess']])
  })

  it(`goes ${DEEPEST} folders deep and no deeper, and says so`, async () => {
    const folder = await folderOfCase()
    await file(folder, `${down(DEEPEST)}/eight.txt`)
    await file(folder, `${down(DEEPEST + 1)}/nine.txt`)
    const eight = [...down(DEEPEST).split('/'), 'eight.txt']
    expect(await looked(folder, [asked('eight.txt'), asked('nine.txt')])).toEqual({ found: [eight, null], names: DEEPEST + 2, short: 'depth' })
  })

  it('of two files that match answers the nearer, and of two equally deep the first by name, however the disk lists', async () => {
    const folder = await folderOfCase()
    await file(folder, 'b/page.html')
    await file(folder, 'a/page.html')
    await file(folder, 'a/deeper/photo.png')
    await file(folder, 'c/photo.png')
    const files = [asked('page.html'), asked('photo.png')]
    const first = await looked(folder, files)
    const turned = await looked(folder, files, { list: async (at, most) => (await disk.list(at, most)).reverse() })
    expect(first.found).toEqual([['a', 'page.html'], ['c', 'photo.png']])
    expect(turned).toEqual(first)
  })

  it('finds a name by either spelling of an accent, and says the place as the disk spells it', async () => {
    const folder = await folderOfCase()
    const [short, long] = ['caf\u00e9.txt', 'cafe\u0301.txt']
    await file(folder, `one/${long}`)
    await file(folder, `two/r${short}`)
    expect((await looked(folder, [asked(short), asked(`r${long}`)])).found).toEqual([['one', long], ['two', `r${short}`]])
  })

  it('answers a file of the name with another size or another time as it answers no file, at the cost of the same search', async () => {
    const folder = await folderOfCase()
    await file(folder, 'page.html')
    await file(folder, 'site/other.txt')
    const none = await looked(folder, [asked('nowhere.html')])
    expect(none).toEqual({ found: [null], names: 3, short: null })
    expect(await looked(folder, [asked('page.html', BYTES.length + 1)])).toEqual(none)
    expect(await looked(folder, [asked('page.html', BYTES.length, WHEN + 1000)])).toEqual(none)
    const is = { path: folder, ...(await stat(folder, { bigint: true })) }
    const said = (files: FileAsked[]) => filePlaces(folder, is, files, () => undefined, disk)
    expect(await said([asked('page.html', BYTES.length + 1)])).toEqual(await said([asked('nowhere.html')]))
  })

  it('lists no folder that is on another disk than the folder', async () => {
    const folder = await folderOfCase()
    await file(folder, 'mounted/page.html')
    const elsewhere = async (at: string): Promise<Standing> => {
      const is = await lstat(at, { bigint: true })
      return at.endsWith('mounted') ? { isFile: () => false, isDirectory: () => true, dev: is.dev + 1n, size: is.size, mtimeNs: is.mtimeNs } : is
    }
    expect(await looked(folder, [asked('page.html')], { what: elsewhere })).toEqual({ found: [null], names: 1, short: null })
  })

  it('passes over a folder that cannot be listed and a name that cannot be asked about, goes on, and says that it saw a part', async () => {
    const folder = await folderOfCase()
    await file(folder, 'closed/page.html')
    await file(folder, 'open/page.html')
    await file(folder, 'open/photo.png')
    const list: LookParts['list'] = (at, most) => (at.endsWith('closed') ? Promise.reject(new Error(`EACCES: permission denied, scandir '${at}'`)) : disk.list(at, most))
    expect(await looked(folder, [asked('page.html')], { list })).toEqual({ found: [['open', 'page.html']], names: 4, short: 'unread' })
    const what: LookParts['what'] = (at) => (at.endsWith('photo.png') ? Promise.reject(new Error(`EIO: i/o error, lstat '${at}'`)) : disk.what(at))
    expect(await looked(folder, [asked('photo.png')], { what })).toEqual({ found: [null], names: 5, short: 'unread' })
  })
})

describe('the bounds of a search, held by a stand-in for the disk', () => {
  const plain: Standing = { isFile: () => true, isDirectory: () => false, dev: 1n, size: BigInt(BYTES.length), mtimeNs: BigInt(WHEN) * 1_000_000n }
  const aFolder: Standing = { ...plain, isFile: () => false, isDirectory: () => true }
  const fill = (count: number): string[] => Array.from({ length: count }, (_, index) => `f${index}`)

  /** A folder `top` of `others` plain files and the folder `zz`, which holds `page.html`: `others + 2` names in all. */
  function tree(others: number): { parts: LookParts; asks: { lstat: number; most: number[] } } {
    const asks = { lstat: 0, most: [] as number[] }
    const names: Record<string, string[]> = { top: [...fill(others), 'zz'], [path.join('top', 'zz')]: ['page.html'] }
    const parts: LookParts = {
      list: async (at, most) => (asks.most.push(most), names[at].slice(0, most + 1)),
      what: async (at) => (asks.lstat++, at === path.join('top', 'zz') ? aFolder : plain),
      now: () => 0,
    }
    return { parts, asks }
  }

  it(`reads ${MOST_NAMES} names and finds the file that is the last of them`, async () => {
    const { parts, asks } = tree(MOST_NAMES - 2)
    expect(await look('top', 1n, [asked('page.html')], parts)).toEqual({ found: [['zz', 'page.html']], names: MOST_NAMES, short: null })
    expect(asks).toEqual({ lstat: MOST_NAMES, most: [MOST_NAMES, 1] })
  })

  it(`reads no more than ${MOST_NAMES} names: the file behind them is not found, and the search says that it stopped`, async () => {
    const { parts, asks } = tree(MOST_NAMES - 1)
    expect(await look('top', 1n, [asked('page.html')], parts)).toEqual({ found: [null], names: MOST_NAMES, short: 'names' })
    expect(asks).toEqual({ lstat: MOST_NAMES, most: [MOST_NAMES, 0] })
  })

  it('takes no name of a folder that holds more names than are left, so that the order of a disk decides nothing', async () => {
    const names = ['page.html', ...fill(MOST_NAMES)]
    let asks = 0
    const parts: LookParts = { list: async (_at, most) => names.slice(0, most + 1), what: async () => (asks++, plain), now: () => 0 }
    expect(await look('top', 1n, [asked('page.html')], parts)).toEqual({ found: [null], names: MOST_NAMES, short: 'names' })
    expect(asks).toBe(0)
  })

  it(`stops ${LONGEST_MS / 1000} seconds after its first listing, by the clock it is handed`, async () => {
    const after = async (ms: number) => {
      const { parts } = tree(3)
      let now = 0
      return look('top', 1n, [asked('page.html')], { ...parts, list: (at, most) => ((now += ms), parts.list(at, most)), now: () => now })
    }
    expect(await after(LONGEST_MS / 2 - 1)).toMatchObject({ found: [['zz', 'page.html']], short: null })
    expect(await after(LONGEST_MS)).toEqual({ found: [null], names: 4, short: 'time' })
  })
})

describe('the same time', () => {
  const ns = (ms: number, more = 0): bigint => BigInt(ms) * 1_000_000n + BigInt(more)

  it('is a time less than one millisecond away, whichever is the later', () => {
    expect(sameTime(WHEN, ns(WHEN))).toBe(true)
    expect(sameTime(WHEN, ns(WHEN, 999_999))).toBe(true)
    expect(sameTime(WHEN + 1, ns(WHEN, 456_789))).toBe(true)
    expect(sameTime(WHEN + 0.5, ns(WHEN))).toBe(true)
  })

  it('is not a time one millisecond away or more', () => {
    expect(sameTime(WHEN, ns(WHEN + 1))).toBe(false)
    expect(sameTime(WHEN + 1, ns(WHEN))).toBe(false)
    expect(sameTime(WHEN - (WHEN % 1000), ns(WHEN))).toBe(false)
    expect(sameTime(1e300, ns(WHEN))).toBe(false)
  })
})

describe('the form of a request', () => {
  const good = { folder: '/Users/you/code/shop', files: [{ name: 'page.html', size: 4, modified: WHEN }] }
  const withFile = (entry: unknown): unknown => ({ ...good, files: [entry] })
  const refusal = (body: unknown) => {
    const answer = searchAsked(body)
    return 'status' in answer ? [answer.status, answer.code] : answer
  }

  it('takes the folder, the agent and the files, and nothing else of the body', () => {
    expect(searchAsked({ ...good, harness: 'fake', more: 1, files: [{ ...good.files[0], path: '/etc/passwd' }] })).toEqual({ ...good, harness: 'fake' })
    expect(searchAsked(good)).toEqual({ ...good, harness: undefined })
    expect(searchAsked(withFile({ name: 'x'.repeat(255), size: 0, modified: -1.5 }))).toMatchObject({ files: [{ size: 0 }] })
  })

  it.each([
    ['no body', undefined],
    ['a list', []],
    ['no files', { ...good, files: [] }],
    ['files that are no list', { ...good, files: 'page.html' }],
    ['nine files', { ...good, files: Array.from({ length: 9 }, () => good.files[0]) }],
    ['an agent that is no text', { ...good, harness: 7 }],
    ['a file that is a text', withFile('page.html')],
    ['an empty name', withFile({ name: '', size: 4, modified: WHEN })],
    ['a name of 256 characters', withFile({ name: 'x'.repeat(256), size: 4, modified: WHEN })],
    ['a name with a slash', withFile({ name: 'site/page.html', size: 4, modified: WHEN })],
    ['a name with a backslash', withFile({ name: 'site\\page.html', size: 4, modified: WHEN })],
    ['the folder itself', withFile({ name: '.', size: 4, modified: WHEN })],
    ['the folder above', withFile({ name: '..', size: 4, modified: WHEN })],
    ['a name with a break of the line', withFile({ name: 'page\n.html', size: 4, modified: WHEN })],
    ['a name with a control character', withFile({ name: 'page\u0000.html', size: 4, modified: WHEN })],
    ['a size that is no whole number', withFile({ name: 'page.html', size: 1.5, modified: WHEN })],
    ['a size under nought', withFile({ name: 'page.html', size: -1, modified: WHEN })],
    ['a size as text', withFile({ name: 'page.html', size: '4', modified: WHEN })],
    ['a time as text', withFile({ name: 'page.html', size: 4, modified: '2026-12-14' })],
    ['a time that is no number', withFile({ name: 'page.html', size: 4, modified: Number.POSITIVE_INFINITY })],
  ])('refuses the whole request for %s', (_what, body) => {
    expect(refusal(body)).toEqual([400, 'bad-file-places'])
  })

  it('says the form in one sentence', () => {
    const answer = searchAsked({})
    expect('error' in answer && answer.error).toBe(
      'Send JSON with "folder" (the whole path of one folder), "files" (1 to 8 files, each with "name": the name alone, 1 to 255 characters, with no folder in it; "size": bytes, a whole number; "modified": the time of its last change in milliseconds) and, where you choose an agent, "harness" (its id).',
    )
  })
})

describe('the answer and the line of the log', () => {
  /** A folder with a word of its own in its name, holding files with a word of their own. */
  async function withWords(): Promise<{ folder: string; is: { path: string; dev: bigint; ino: bigint } }> {
    const folder = path.join(await folderOfCase(), 'folderword')
    await file(folder, 'site/nameword.html')
    await file(folder, 'closed/nameword.png')
    const { dev, ino } = await stat(folder, { bigint: true })
    return { folder, is: { path: folder, dev, ino } }
  }
  /** A clock that says 0 when it is first asked and 38 ms from then on. */
  const clock = (): LookParts['now'] => {
    let asked = 0
    return () => (asked++ === 0 ? 0 : 38)
  }

  it('says each place from the folder, in the order of the request, and counts in the log', async () => {
    const { folder, is } = await withWords()
    const lines: string[] = []
    const answer = await filePlaces(folder, is, [asked('nowhere.txt'), asked('nameword.html')], (line) => lines.push(line), { ...disk, now: clock() })
    expect(answer).toEqual({ files: [{ place: null, look: 'whole' }, { place: path.join('site', 'nameword.html') }] })
    expect(lines).toEqual(['File search: 2 asked, 1 found, 4 names read, 38 ms.'])
  })

  it('says a search that saw a part as that, and writes no name and no path where a listing fails', async () => {
    const { folder, is } = await withWords()
    const lines: string[] = []
    const list: LookParts['list'] = (at, most) => (at.endsWith('closed') ? Promise.reject(new Error(`EACCES: permission denied, scandir '${at}'`)) : disk.list(at, most))
    const answer = await filePlaces(folder, is, [asked('nameword.png'), asked('nameword.html')], (line) => lines.push(line), { ...disk, list, now: clock() })
    expect(answer).toEqual({ files: [{ place: null, look: 'part' }, { place: path.join('site', 'nameword.html') }] })
    expect(lines).toEqual(['File search: 2 asked, 1 found, 3 names read, 38 ms; passed over what it could not read.'])
    expect(JSON.stringify([answer, lines])).not.toMatch(/folderword|closed/)
  })

  it('finds nothing under a folder that is no longer the folder that was checked', async () => {
    const { folder } = await withWords()
    const { is: another } = await withWords()
    const answer = await filePlaces(folder, another, [asked('nameword.html')], () => undefined, disk)
    expect(answer).toEqual({ files: [{ place: null, look: 'part' }] })
  })
})

describe('a place is asked of the disk once more before it is answered', () => {
  const KEY = 'key.pem'

  /**
   * A folder `folder` that holds `sub`, a folder `outside` that holds the file that is asked for, and a link to
   * `outside` that waits beside them. `swap(at)` puts the link where `at` stands and `at` away, by renaming
   * alone; `back(at)` puts both where they were.
   */
  async function withLink() {
    const [folder, outside, away] = [await folderOfCase(), await folderOfCase(), await folderOfCase()]
    await file(folder, 'sub/other.txt')
    await file(outside, KEY)
    const [link, kept] = [path.join(away, 'link'), path.join(away, 'kept')]
    await symlink(outside, link)
    const swap = async (at: string): Promise<void> => (await rename(at, kept), rename(link, at))
    const back = async (at: string): Promise<void> => (await rename(at, link), rename(kept, at))
    const { dev, ino } = await stat(folder, { bigint: true })
    return { folder, sub: path.join(folder, 'sub'), is: { path: folder, dev, ino }, swap, back }
  }

  /** The disk, with each of `then` run once, right after the search was first told what stands at its path. */
  const afterAsking = (then: Record<string, () => Promise<void>>): LookParts['what'] => {
    const ran = new Set<string>()
    return async (at) => {
      const is = await disk.what(at)
      if (at in then && !ran.has(at)) {
        ran.add(at)
        await then[at]()
      }
      return is
    }
  }

  const said = (folder: string, is: { path: string; dev: bigint; ino: bigint }, parts: Partial<LookParts>) => filePlaces(folder, is, [asked(KEY)], () => undefined, { ...disk, ...parts })
  const NO_PLACE = { files: [{ place: null, look: 'part' }] }

  it('answers no place for a file that lies behind a link which came to stand where a folder stood', async () => {
    const { folder, sub, is, swap } = await withLink()
    expect(await said(folder, is, { what: afterAsking({ [sub]: () => swap(sub) }) })).toEqual(NO_PLACE)
    expect(await realpath(path.join(sub, KEY))).not.toBe(path.join(sub, KEY))
  })

  it('answers no place where the folder is back by then and holds a file of the name that is not the file asked for', async () => {
    const { folder, sub, is, swap, back } = await withLink()
    await file(folder, `sub/${KEY}`, 'fiver')
    expect(await said(folder, is, { what: afterAsking({ [sub]: () => swap(sub), [path.join(sub, KEY)]: () => back(sub) }) })).toEqual(NO_PLACE)
    expect((await lstat(path.join(sub, KEY))).size).toBe(5)
  })

  it('answers no place for a file that was listed while another folder stood where the folder of the request stands', async () => {
    const { folder, is, swap, back } = await withLink()
    let listed = false
    const list: LookParts['list'] = async (at, most) => {
      if (at === folder && !listed) {
        listed = true
        await swap(folder)
      }
      return disk.list(at, most)
    }
    expect(await said(folder, is, { list, what: afterAsking({ [path.join(folder, KEY)]: () => back(folder) }) })).toEqual(NO_PLACE)
    expect(await lstat(path.join(folder, KEY)).catch(() => null)).toBe(null)
  })

  it('answers the place of a file that still stands there as it was found, and asks what it is once more', async () => {
    const { folder, is } = await withLink()
    await file(folder, `sub/${KEY}`)
    const asks: string[] = []
    const what: LookParts['what'] = (at) => (asks.push(path.relative(folder, at)), disk.what(at))
    expect(await said(folder, is, { what })).toEqual({ files: [{ place: path.join('sub', KEY) }] })
    expect(asks).toEqual(['sub', path.join('sub', KEY), path.join('sub', KEY)])
  })
})
