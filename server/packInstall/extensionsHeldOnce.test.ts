import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { registerBuiltInKinds } from '../../src/extend/builtInKinds'
import { workOf } from '../../src/extend/kinds'
import { LEFT_SAYS } from '../../src/extend/packs/leftSays'
import { PACK_FILE, PACK_LIMITS } from '../../src/extend/packs/manifest'
import { checkedFirst, firings } from '../../src/extend/packs/testing/potteryMembers'
import { kindsWithRow } from '../../src/extend/ways'
import { fileEndsRead } from '../../src/model/fileEnds'
import { bytesOf, KIND_FOLDER_SAYS } from '../packs'
import { lookAt } from './look'
import type { LookedPack } from './look'
import { extensionsHeld, membersOfPack } from './packMembers'
import { foldersOpened, lay, seenIn, smallFile, SVG } from './testing/laid'
import type { Laid, Seen } from './testing/laid'

/**
 * The folder "extensions" of a pack is held once for one reading of the pack: the pack's folder is opened under
 * its own name and "extensions" through it, the folder is listed one time, and that listing gives the count and
 * the files that are read. Whatever is laid under either name meanwhile, no file of another place is a member,
 * and a count is never said over the members of another listing. Every folder that is opened is closed.
 */

const [END] = fileEndsRead('extension')
const LOOM = JSON.stringify({ name: 'Loom', hint: 'Weaves what the wheel spun', group: 'Work and code', kind: 'box', size: { width: 100, depth: 80, height: 40 } })
const THREADS = JSON.stringify(firings('x-threads', 'Threads'))
const WARP = JSON.stringify(checkedFirst('x-warp-checked'))
const MEMBERS: { [name: string]: Laid } = { [`x-threads${END}`]: THREADS, [`x-warp-checked${END}`]: WARP }
/** The views of another place: no id and no name of them may be said of the pack. */
const AWAY: { [name: string]: Laid } = { [`x-far-one${END}`]: JSON.stringify(firings('x-far-one', 'Far one')), [`x-far-two${END}`]: JSON.stringify(firings('x-far-two', 'Far two')) }
const NOT_STAYED = KIND_FOLDER_SAYS.moved('extensions')
const LONG_BEFORE = new Date('2024-05-01T00:00:00Z')
const COUNT = LEFT_SAYS.extensionsNotAdded(2)

let root: string
let made = 0

beforeAll(async () => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'weaving-held-'))
  registerBuiltInKinds()
  await Promise.all(kindsWithRow().map((kind) => workOf(kind.id)))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

const fresh = (): string => {
  made += 1
  return path.join(root, `case-${made}`)
}

/** What a pack "weaving" with one shape holds; `extensions` is what lies under that name, and `brings` what its small file says. */
const weavingHolds = (extensions: Laid | null = MEMBERS, brings: string[] = ['shapes', 'extensions']): { [name: string]: Laid } => ({
  [PACK_FILE]: smallFile('Weaving', ...brings),
  shapes: { 'loom.json': LOOM },
  ...(extensions !== null && { extensions }),
})

/** A pack "weaving" in a folder of its own, beside a place "away" that holds a pack of other views. */
function weaving(extensions: Laid | null = MEMBERS, brings?: string[]): string {
  const around = fresh()
  lay(path.join(around, 'away', 'weaving'), weavingHolds(AWAY))
  return lay(path.join(around, 'weaving'), weavingHolds(extensions, brings))
}

/** Lays, once, a link to the views of the other place under the name "extensions" of the pack; the folder that stood there is moved beside it. */
function swapsExtensions(folder: string): () => void {
  let done = false
  return () => {
    if (done) return
    done = true
    fs.renameSync(path.join(folder, 'extensions'), path.join(folder, 'extensions-before'))
    fs.symlinkSync(path.join(folder, '..', 'away', 'weaving', 'extensions'), path.join(folder, 'extensions'))
  }
}

/** Lays, once, a link to the pack of the other place under the name of the pack's folder; the folder that stood there is moved beside it. */
function swapsThePack(folder: string): () => void {
  let done = false
  return () => {
    if (done) return
    done = true
    fs.renameSync(folder, `${folder}-before`)
    fs.symlinkSync(path.join(folder, '..', 'away', 'weaving'), folder)
  }
}

const looked = (folder: string): LookedPack[] => {
  const look = lookAt(folder)
  if ('refused' in look) throw new Error(`refused: ${look.refused}`)
  return look.packs
}

/** The ids of the members that a look or a check read. */
const idsOf = (members: readonly { member: { extension: { id: string } } }[] | undefined): string[] => (members ?? []).map(({ member }) => member.extension.id)

/** How often the folder of extensions was listed: through the folder as it is held, or by its name. */
const listings = ({ listed }: Seen, folder: string): number => listed.filter((file) => file.startsWith('/proc/self/fd/') || file === path.join(folder, 'extensions')).length

const isExtensionFile = (file: string): boolean => file.endsWith(END)

describe('one look at a pack that says that it brings extensions', () => {
  it('lists its folder of extensions one time and opens it as a folder one time, through the folder of the pack', () => {
    const folder = weaving()
    const seen = seenIn(() => lookAt(folder))
    // The folder of the pack, its shapes and its extensions: each is listed one time, through its own opening.
    expect(seen.listed).toHaveLength(3)
    expect(new Set(seen.listed).size).toBe(3)
    expect(seen.listed.every((file) => file.startsWith('/proc/self/fd/'))).toBe(true)
    const folders = foldersOpened(seen.opened).map(({ file }) => file)
    expect(folders).toHaveLength(3)
    expect(folders[0]).toBe(folder)
    expect(folders[1]).toMatch(/^\/proc\/self\/fd\/\d+\/shapes$/)
    expect(folders[2]).toMatch(/^\/proc\/self\/fd\/\d+\/extensions$/)
    expect(seen.opened.filter(({ file }) => isExtensionFile(file))).toHaveLength(2)
  })

  it('says the members and their count of that one listing', () => {
    const [pack] = looked(weaving())
    expect(idsOf(pack.members)).toEqual(['x-threads', 'x-warp-checked'])
    expect(pack.row.left).toEqual([COUNT])
    expect(pack.card.left).toEqual([COUNT])
  })

  /** One look at the pack "weaving" with a link laid by `swaps` before its first file of extensions is opened; every opening is let go. */
  function lookedWithLinkLaid(swaps: (folder: string) => () => void): LookedPack[] {
    const folder = weaving()
    // The folder says a time of change long before the look: a name that moves inside it says a later one on every disk.
    fs.utimesSync(folder, LONG_BEFORE, LONG_BEFORE)
    const swap = swaps(folder)
    let packs: LookedPack[] = []
    const seen = seenIn(
      () => (packs = looked(folder)),
      (file) => {
        if (isExtensionFile(file)) swap()
      },
    )
    expect(seen.threw).toBe(false)
    expect(JSON.stringify(packs)).not.toMatch(/x-far|Far one|Far two/)
    expect(seen.closed).toBe(seen.opened.length)
    return packs
  }

  it('a link to the views of another place is laid under "extensions" between the listing and the first file: a name moved inside the folder of the pack, so nothing of the pack is taken', () => {
    const [pack] = lookedWithLinkLaid(swapsExtensions)
    expect(pack.row.faults).toEqual([KIND_FOLDER_SAYS.packMoved])
    expect(pack.files).toEqual([])
    expect(idsOf(pack.members)).toEqual([])
    expect(pack.card.left).toEqual([])
  })

  it('a link to the pack of another place is laid under the name of its folder between the listing and the first file: no member, no count, and one sentence says so', () => {
    const [pack] = lookedWithLinkLaid(swapsThePack)
    expect(pack.members).toEqual([])
    expect(pack.card.left).toEqual([NOT_STAYED])
    expect(pack.row.left).toEqual([])
  })

  it('a link under "extensions" before the folder is held: no member, and nothing of the other place', () => {
    const folder = weaving({ link: '../away/weaving/extensions' })
    const [pack] = looked(folder)
    expect(pack.members).toEqual([])
    expect(JSON.stringify(pack)).not.toMatch(/x-far|Far one|Far two|not added/)
  })

  it('a link under the name of the pack when its folder is opened: the look is refused as for a link, and nothing of the other place is said', () => {
    const folder = weaving()
    const swap = swapsThePack(folder)
    let look: ReturnType<typeof lookAt> | undefined
    const seen = seenIn(
      () => (look = lookAt(folder)),
      (file) => {
        if (file === folder) swap()
      },
    )
    expect(look).toEqual({ refused: 'link' })
    expect(seen.opened).toEqual([])
    expect(seen.closed).toBe(0)
  })

  it.each<[string, () => string]>([
    ['a pack that is read whole', () => weaving()],
    ['a pack with a fault', () => weaving(MEMBERS, ['extensions', 'icons'])],
    ['a pack that takes the look past its bytes', () => lay(path.join(fresh(), 'weaving'), { ...weavingHolds(MEMBERS, ['icons', 'extensions']), icons: Object.fromEntries(Array.from({ length: 90 }, (_, at) => [`thread-${at}.svg`, PACK_LIMITS.svgBytes])) })],
    ['a pack with no file that counts', () => weaving({ 'notes.txt': THREADS })],
  ])('closes every folder and file that it opened: %s', (_what, lays) => {
    const folder = lays()
    const seen = seenIn(() => lookAt(folder))
    expect(seen.threw).toBe(false)
    // The folder of the pack by its name, one time; every folder inside through an opening that is held.
    expect(foldersOpened(seen.opened).map(({ file }) => file).filter((file) => !file.startsWith('/proc/self/fd/'))).toEqual([folder])
    expect(foldersOpened(seen.opened).filter(({ file }) => path.basename(file) === 'extensions')).toHaveLength(1)
    expect(seen.closed).toBe(seen.opened.length)
  })

  it('opens no folder of extensions and no file more for a pack that does not say the key', () => {
    const folder = weaving(MEMBERS, ['shapes'])
    const seen = seenIn(() => lookAt(folder))
    expect(foldersOpened(seen.opened).map(({ file }) => path.basename(file))).toEqual(['weaving', 'shapes'])
    expect(seen.listed).toHaveLength(2)
    expect(seen.opened.filter(({ file }) => isExtensionFile(file))).toEqual([])
  })

  it.each<[string, (folder: string) => string]>([
    ['through a link higher in its path', (folder) => (fs.symlinkSync(path.dirname(folder), `${path.dirname(folder)}-alias`), path.join(`${path.dirname(folder)}-alias`, 'weaving'))],
    ['with a slash at its end', (folder) => `${folder}${path.sep}`],
    ['as a dot inside it', (folder) => `${folder}${path.sep}.`],
  ])('a folder that is typed %s says its members and their count', (_what, typed) => {
    const [pack] = looked(typed(weaving()))
    expect(idsOf(pack.members)).toEqual(['x-threads', 'x-warp-checked'])
    expect(pack.card.left).toEqual([COUNT])
  })

  it('a pack inside a folder of packs says its own members and their count', () => {
    const around = fresh()
    lay(path.join(around, 'weaving'), weavingHolds())
    lay(path.join(around, 'spinning'), { [PACK_FILE]: smallFile('Spinning', 'icons'), icons: { 'wheel.svg': SVG } })
    const packs = looked(around)
    const pack = packs.find(({ row }) => row.id === 'weaving')!
    expect(idsOf(pack.members)).toEqual(['x-threads', 'x-warp-checked'])
    expect(pack.card.left).toEqual([COUNT])
    expect(packs.find(({ row }) => row.id === 'spinning')!.members).toBeUndefined()
  })
})

describe('one holding of the folder of extensions, as a check reads through it', () => {
  const membersIn = (folder: string, bytesAt?: typeof bytesOf, heldOpen?: string | null): ReturnType<typeof membersOfPack> => membersOfPack(extensionsHeld(folder, heldOpen), bytesAt)
  /** Reads a file as it is asked for, after a swap that is laid before the first one. */
  const after = (swap: () => void): typeof bytesOf => (file, most, seen) => (swap(), bytesOf(file, most, seen))

  it('lists the folder one time for the count and for the files that are read', () => {
    const folder = weaving()
    let counted = 0
    const seen = seenIn(() => {
      const held = extensionsHeld(folder)
      counted = held.counted().files.length
      membersOfPack(held)
    })
    expect(counted).toBe(2)
    expect(listings(seen, folder)).toBe(1)
    expect(seen.closed).toBe(seen.opened.length)
  })

  it.each<[string, (folder: string) => () => void]>([
    ['a link to the views of another place is laid under "extensions"', swapsExtensions],
    ['a link to the pack of another place is laid under the name of its folder', swapsThePack],
  ])('%s between the listing and the first file: no member, and the answer says that no count holds', (_what, swaps) => {
    const folder = weaving()
    expect(membersIn(folder, after(swaps(folder)))).toEqual({ members: [], left: [NOT_STAYED], moved: true })
  })

  it('a link under the name of the pack before the folder is held: no member', () => {
    const folder = weaving()
    swapsThePack(folder)()
    expect(membersIn(folder)).toEqual({ members: [], left: [NOT_STAYED], moved: true })
  })

  it('closes both folders where the reading of a file throws', () => {
    const folder = weaving()
    const seen = seenIn(() =>
      membersIn(folder, () => {
        throw new Error('no bytes')
      }),
    )
    expect(seen.threw).toBe(true)
    expect(foldersOpened(seen.opened)).toHaveLength(2)
    expect(seen.closed).toBe(seen.opened.length)
  })

  it('closes both folders where nothing is read of them', () => {
    const folder = weaving()
    const seen = seenIn(() => extensionsHeld(folder).close())
    expect(foldersOpened(seen.opened)).toHaveLength(2)
    expect(seen.closed).toBe(2)
  })

  describe('on a system that names nothing that a process holds open', () => {
    it('lists the folder one time, by its name, opens no folder, and reads the same members', () => {
      const folder = weaving()
      let read: ReturnType<typeof membersOfPack> | undefined
      const seen = seenIn(() => (read = membersIn(folder, undefined, null)))
      expect(idsOf(read?.members)).toEqual(['x-threads', 'x-warp-checked'])
      expect(seen.listed).toEqual([path.join(folder, 'extensions')])
      expect(foldersOpened(seen.opened)).toEqual([])
      expect(seen.closed).toBe(seen.opened.length)
    })

    it.each<[string, (folder: string) => () => void]>([
      ['a link to the views of another place is laid under "extensions"', swapsExtensions],
      ['a link to the pack of another place is laid under the name of its folder', swapsThePack],
    ])('%s between the listing and the first file: the look after the read holds, and no member is taken', (_what, swaps) => {
      const folder = weaving()
      expect(membersIn(folder, after(swaps(folder)), null)).toEqual({ members: [], left: [NOT_STAYED], moved: true })
    })
  })
})
