import * as crypto from 'node:crypto'
import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { CARD_SAYS, notWrittenAs, passedOver } from '../../src/extend/packs/card'
import { PACK_LIMITS } from '../../src/extend/packs/manifest'
import type { PackRow } from '../../src/extend/packs/manifest'
import { readOrigin } from '../../src/extend/packs/origin'
import { readPackSource } from '../../src/extend/packs/source'
import type { PackSource } from '../../src/extend/packs/source'
import { sha256Of } from '../linkedCopies'
import { readPack } from '../packs'
import { LOOK_LIMITS, lookAt } from './look'
import type { LookedFile, LookedPack } from './look'
import { asWritten, lies } from './testing/trees'
import { planInstall, removePack, startInstall, withRoom, WRITE_SAYS, writePack } from './write'
import type { CameFrom, Written } from './write'

/** The writer of packs: what a look showed lands whole in `packs/` of a workspace, or nothing of it does. */

// The calls of the system that a row makes fail or answer as it says; every other call is the system's own.
vi.mock('node:fs', async (original) => {
  const actual = await original<typeof import('node:fs')>()
  return { ...actual, renameSync: vi.fn(actual.renameSync), writeFileSync: vi.fn(actual.writeFileSync) }
})
vi.mock('../../src/extend/packs/card', async (original) => {
  const actual = await original<typeof import('../../src/extend/packs/card')>()
  return { ...actual, notWrittenAs: vi.fn(actual.notWrittenAs), passedOver: vi.fn(actual.passedOver) }
})
vi.mock('node:crypto', async (original) => {
  const actual = await original<typeof import('node:crypto')>()
  return { ...actual, randomBytes: vi.fn(actual.randomBytes) }
})

const HELLO = path.resolve(__dirname, '../../examples/packs/hello')
const SMALL = 'superglass-pack.json'
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8"/></svg>'
const NOW = new Date('2026-12-12T10:15:00.000Z')

let root: string
let made = 0

beforeAll(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'pack-write-')))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

afterEach(() => {
  vi.mocked(fs.renameSync).mockClear()
})

/** A new empty folder under the root of these rows. */
function fresh(name: string): string {
  made += 1
  const folder = path.join(root, `${name}-${made}`)
  fs.mkdirSync(folder)
  return folder
}

/** A copy of the example pack in a folder named `id`, with what a row changes laid over its small file. */
function copyOfHello(id = 'hello', over: Record<string, unknown> = {}): string {
  const folder = path.join(fresh('from'), id)
  fs.cpSync(HELLO, folder, { recursive: true })
  const small = JSON.parse(fs.readFileSync(path.join(folder, SMALL), 'utf8')) as Record<string, unknown>
  fs.writeFileSync(path.join(folder, SMALL), JSON.stringify({ ...small, ...over }))
  return folder
}

/** The one pack that a folder is, as a look shows it. */
function looked(folder: string): LookedPack {
  const look = lookAt(folder)
  if ('refused' in look || look.packs.length !== 1) throw new Error('the folder is not one pack')
  return look.packs[0]
}

/** A file of a look with what a listing says of it now: what a change leaves that moves neither the size nor a time of the file. */
const listedNow = (file: LookedFile): LookedFile => ({ ...file, entry: { ...file.entry, info: fs.lstatSync(file.entry.file) } })

const shown = ({ id, name, about, release, icons, shapes, faults }: PackRow): Partial<PackRow> => ({ id, name, about, release, icons, shapes, faults })
const planOf = (workspace: string, ...packs: LookedPack[]): unknown => planInstall(workspace, packs)
const write = (workspace: string, pack: LookedPack, replaces: string | null = null) => writePack(startInstall(workspace), pack, replaces, NOW)
/** The path of a name that a call of the system was handed, whichever way led to its folder: an install and a removal name what they make and move beneath the folders that they hold open. */
const plainly = (file: fs.PathLike): string => path.join(fs.realpathSync(path.dirname(String(file))), path.basename(String(file)))
const busy = (): never => {
  throw Object.assign(new Error('busy'), { code: 'EBUSY' })
}

describe('a pack is written into packs/ of a workspace', () => {
  it('lands whole: every file under the name the app made, a plain file of its user alone, a picture as the app writes it out, and the app lists the row that the look showed', async () => {
    const from = copyOfHello()
    fs.writeFileSync(path.join(from, 'README.md'), '# Hello')
    fs.writeFileSync(path.join(from, 'example.superglass.json'), '{}')
    fs.renameSync(path.join(from, 'icons', 'crate.svg'), path.join(from, 'icons', 'crate.SVG'))
    const pack = looked(from)
    const workspace = fresh('ws')

    expect(planOf(workspace, pack)).toEqual([{ does: 'install' }])
    expect(lies(workspace)).toEqual([])
    expect(await write(workspace, pack)).toEqual({ ok: true, moved: null })

    const meant = Object.fromEntries(pack.files.map(({ as, entry }) => [as, asWritten(as, fs.readFileSync(entry.file))]))
    expect(lies(workspace)).toEqual(['packs/', 'packs/hello/', 'packs/hello/icons/', 'packs/hello/shapes/', ...pack.files.map(({ as }) => `packs/hello/${as} ${meant[as].length}`)].sort())
    expect(lies(workspace).join('\n')).toContain('packs/hello/icons/crate.svg ')
    expect(lies(workspace).join('\n')).not.toMatch(/README|example/)
    for (const { as, entry } of pack.files) {
      const written = path.join(workspace, 'packs', 'hello', ...as.split('/'))
      // The example's pictures are written by hand: none is the form that the app writes out, so each differs from its file.
      expect([as, fs.readFileSync(written).equals(meant[as]), fs.readFileSync(written).equals(fs.readFileSync(entry.file))]).toEqual([as, true, !as.endsWith('.svg')])
      expect(fs.statSync(written).mode & 0o777).toBe(0o600)
    }
    expect(shown(readPack(path.join(workspace, 'packs', 'hello'), 'hello').row)).toEqual(shown(pack.row))
  })

  it('makes no folder above packs: a workspace that is not there gets nothing', async () => {
    const workspace = path.join(fresh('gone'), 'not', 'there')
    const answer = await write(workspace, looked(copyOfHello()))
    expect(answer).toEqual({ ok: false, said: WRITE_SAYS.disk('ENOENT') })
    expect(fs.existsSync(path.dirname(workspace))).toBe(false)
  })

  it('writes nothing where a file of the pack is another file than the look listed, heavier than its kind, a link, a folder or gone', async () => {
    const swaps: [string, (file: string, from: string) => void][] = [
      ['another file of the same bytes', (file) => { fs.writeFileSync(`${file}.new`, SVG); fs.renameSync(`${file}.new`, file) }],
      ['a link to a file outside', (file, from) => { fs.rmSync(file); fs.symlinkSync(path.join(from, SMALL), file) }],
      ['gone', (file) => fs.rmSync(file)],
      ['a folder', (file) => { fs.rmSync(file); fs.mkdirSync(file) }],
      ['heavier than a picture may be', (file) => fs.appendFileSync(file, ' '.repeat(PACK_LIMITS.svgBytes))],
    ]
    for (const [what, swap] of swaps) {
      const from = copyOfHello()
      fs.writeFileSync(path.join(from, 'icons', 'router.svg'), SVG)
      const pack = looked(from)
      const workspace = fresh('ws')
      swap(path.join(from, 'icons', 'router.svg'), from)
      expect([what, await write(workspace, pack)]).toEqual([what, { ok: false, said: WRITE_SAYS.changed }])
      expect([what, lies(workspace)]).toEqual([what, ['packs/']])
    }
  })

  it('writes nothing where a file was written over after the look, though it is the same file and as heavy as it was', async () => {
    const from = copyOfHello()
    const picture = path.join(from, 'icons', 'router.svg')
    fs.writeFileSync(picture, SVG)
    // The look meets the file with a time of long ago, so that the time of the write after it is another one on every disk.
    fs.utimesSync(picture, new Date(0), new Date(0))
    const pack = looked(from)
    const workspace = fresh('ws')
    fs.writeFileSync(picture, SVG.replace('rect', 'path'))

    expect(await write(workspace, pack)).toEqual({ ok: false, said: WRITE_SAYS.changed })
    expect(lies(workspace)).toEqual(['packs/'])
  })

  it('writes nothing where the folder of the pack, its icons or its shapes is a link when the pack is written', async () => {
    for (const inside of ['', 'icons', 'shapes']) {
      const from = copyOfHello()
      const pack = looked(from)
      const workspace = fresh('ws')
      // The link leads to the very files that the look listed: only what the folder is says that something changed.
      const folder = path.join(from, inside)
      const moved = `${from}-moved`
      fs.renameSync(folder, moved)
      fs.symlinkSync(moved, folder)
      expect([inside, await write(workspace, pack)]).toEqual([inside, { ok: false, said: WRITE_SAYS.changed }])
      expect([inside, lies(workspace)]).toEqual([inside, ['packs/']])
    }
  })

  it('moves nothing where the files say another pack than the look showed: the written folder is read before the pack that stands moves', async () => {
    const from = copyOfHello()
    const workspace = fresh('ws')
    expect((await write(workspace, looked(from))).ok).toBe(true)
    const stood = lies(workspace)
    const next = copyOfHello('hello', { name: 'Hello again' })
    const pack = looked(next)
    // The same file, written over where it lies: it is the file that the look listed, and says something else now.
    const small = path.join(next, SMALL)
    fs.writeFileSync(small, fs.readFileSync(small, 'utf8').replace('Hello again', 'Hello anew!'))

    expect(await write(workspace, pack, 'hello')).toEqual({ ok: false, said: WRITE_SAYS.changed })
    expect(lies(workspace)).toEqual(stood)
  })

  it('writes nothing where the written folder says another author than the card that was shown, though every file is the file that the look listed', async () => {
    const from = copyOfHello('hello', { author: 'Somebody' })
    const pack = looked(from)
    const workspace = fresh('ws')
    const small = path.join(from, SMALL)
    fs.writeFileSync(small, fs.readFileSync(small, 'utf8').replace('Somebody', 'Another'))
    // The file as a look that read it now would hand it: the written folder is still held against the card that was shown.
    const files = pack.files.map((file) => (file.as === SMALL ? { ...listedNow(file), sha256: sha256Of(fs.readFileSync(small)) } : file))

    expect(await write(workspace, { ...pack, files })).toEqual({ ok: false, said: WRITE_SAYS.changed })
    expect(lies(workspace)).toEqual(['packs/'])
  })

  it.each([
    ['a picture', 'icons/crate.svg', '<svg', '<svg id="other"'],
    ['the hint of a shape', 'shapes/router.json', '"hint": "', '"hint": "Now '],
    ['the colour of a shape', 'shapes/router.json', '"fill": "#2f7de1"', '"fill": "#de2f2f"'],
    ['the name of a shape that the card does not show', 'shapes/crate.json', '"name": "', '"name": "Other '],
  ])('writes nothing where %s has other bytes than the look read, though the size and the times of its file are those of the look', async (_, as, was, is) => {
    const from = copyOfHello('hello', { samples: ['router'] })
    const pack = looked(from)
    const workspace = fresh('ws')
    const changed = pack.files.find((file) => file.as === as)
    if (!changed) throw new Error(`the look took no ${as}`)
    const text = fs.readFileSync(changed.entry.file, 'utf8')
    expect(text).toContain(was)
    fs.writeFileSync(changed.entry.file, text.replace(was, is))
    const files = pack.files.map((file) => (file === changed ? listedNow(file) : file))

    expect(await write(workspace, { ...pack, files })).toEqual({ ok: false, said: WRITE_SAYS.changed })
    expect(lies(workspace)).toEqual(['packs/'])
  })

  it('says what to do where a pack\'s folder changed, and what to do where it says so again', () => {
    expect(WRITE_SAYS.changed).toBe("Its folder changed after it was shown. Run the command again; if it says this again, copy the folder to this computer's own disk first.")
  })

  it('counts the bytes that it writes over all packs of an install: a pack that does not fit is left whole and takes no room, and one that fits is written after it', async () => {
    const [pack, small] = [looked(copyOfHello()), looked(copyOfHello('small'))]
    const workspace = fresh('ws')
    const install = startInstall(workspace)
    expect(await writePack(install, small, null, NOW)).toEqual({ ok: true, moved: null })
    expect(install.bytes).toBe(lies(path.join(workspace, 'packs', 'small')).reduce((sum, name) => sum + (name.endsWith('/') ? 0 : Number(name.split(' ').at(-1))), 0))

    install.bytes = LOOK_LIMITS.bytes - 100
    const before = lies(workspace)
    expect(await writePack(install, pack, null, NOW)).toEqual({ ok: false, said: WRITE_SAYS.noRoom })
    expect([lies(workspace), install.bytes]).toEqual([before, LOOK_LIMITS.bytes - 100])
  })

  it('counts a picture by the text that is written of it, and plans no room for a pack that is left out or stands', () => {
    const pack = looked(copyOfHello())
    const heavy = (writes: number): LookedPack => ({ ...pack, files: [{ ...pack.files[0], writes: 'x'.repeat(writes) }] })
    const most = LOOK_LIMITS.bytes
    const [installs, stands, left] = [{ does: 'install' }, { does: 'same' }, { does: 'left-out', why: 'another' }] as const
    const no = (why: string): object => ({ does: 'left-out', why })
    expect(withRoom([heavy(most), heavy(1)], [installs, installs])).toEqual([installs, no(WRITE_SAYS.noRoom)])
    expect(withRoom([heavy(most), heavy(most), heavy(most)], [stands, left, installs])).toEqual([stands, left, installs])
    expect(withRoom([heavy(most - 1), heavy(2), heavy(1)], [installs, { does: 'replace', replaces: 'hello' }, installs])).toEqual([installs, no(WRITE_SAYS.noRoom), installs])
    expect(withRoom([heavy(most + 1), heavy(most)], [installs, installs])).toEqual([no(WRITE_SAYS.tooLarge), installs])
  })

  it('moves a pack that stands there to packs/.removed under its own name, by the time and four hex digits, and deletes nothing', async () => {
    const workspace = fresh('ws')
    expect((await write(workspace, looked(copyOfHello()))).ok).toBe(true)
    const stood = lies(path.join(workspace, 'packs', 'hello'))
    const pack = looked(copyOfHello('hello', { name: 'Hello again' }))

    expect(planOf(workspace, pack)).toEqual([{ does: 'replace', replaces: 'hello' }])
    const answer = await write(workspace, pack, 'hello')
    const aside = fs.readdirSync(path.join(workspace, 'packs', '.removed'))
    expect(aside).toEqual([expect.stringMatching(/^20261212T101500Z-[0-9a-f]{4}$/)])
    expect(answer).toEqual({ ok: true, moved: path.join(workspace, 'packs', '.removed', aside[0], 'hello') })
    expect(lies(path.join(workspace, 'packs', '.removed', aside[0], 'hello'))).toEqual(stood)
    expect(readPack(path.join(workspace, 'packs', 'hello'), 'hello').row.name).toBe('Hello again')
    expect(fs.readdirSync(path.join(workspace, 'packs')).sort()).toEqual(['.removed', 'hello'])
  })

  it('puts the pack that stood back and takes its own files away where the last rename fails: tried three times while the system says the folder is in use', async () => {
    const actual = await vi.importActual<typeof import('node:fs')>('node:fs')
    const workspace = fresh('ws')
    expect((await write(workspace, looked(copyOfHello()))).ok).toBe(true)
    const stood = lies(workspace)
    const pack = looked(copyOfHello('hello', { name: 'Hello again' }))
    vi.mocked(fs.renameSync).mockClear()
    vi.mocked(fs.renameSync).mockImplementation((from, to) => (String(from).includes('.incoming-') ? busy() : actual.renameSync(from, to)))
    try {
      expect(await write(workspace, pack, 'hello')).toEqual({ ok: false, said: WRITE_SAYS.inUse })
      expect(vi.mocked(fs.renameSync).mock.calls.filter(([from]) => String(from).includes('.incoming-'))).toHaveLength(3)
    } finally {
      vi.mocked(fs.renameSync).mockImplementation(actual.renameSync)
    }
    expect(lies(workspace)).toEqual([...stood, 'packs/.removed/'].sort())
    expect(WRITE_SAYS.inUse).toBe('The folder is in use. Close what has it open and try again.')
  })

  it('leaves nothing of its own in packs/ where the system refuses a write in the middle of a file', async () => {
    const { writeFileSync: real } = await vi.importActual<typeof import('node:fs')>('node:fs')
    const pack = looked(copyOfHello())
    const workspace = fresh('ws')
    // The file is made and its first byte written, then the system says no: a bound on a file's size, a full disk.
    vi.mocked(fs.writeFileSync).mockImplementationOnce((file, bytes, options) => {
      real(file, (bytes as Buffer).subarray(0, 1), options)
      throw Object.assign(new Error('too large'), { code: 'EFBIG' })
    })

    expect(await write(workspace, pack)).toEqual({ ok: false, said: WRITE_SAYS.disk('EFBIG') })
    expect(lies(workspace)).toEqual(['packs/'])
  })

  it('makes nothing through a link named packs, .removed or .incoming, and says which is no folder of its own', async () => {
    const elsewhere = fresh('elsewhere')
    const linked = fresh('ws')
    fs.symlinkSync(elsewhere, path.join(linked, 'packs'))
    expect(planOf(linked, looked(copyOfHello()))).toEqual({ refused: WRITE_SAYS.notOwn('packs') })
    expect(await write(linked, looked(copyOfHello()))).toEqual({ ok: false, said: WRITE_SAYS.notOwn('packs') })
    expect(WRITE_SAYS.notOwn('packs')).toBe('"packs" in the workspace is a link or a file, not a real folder, so nothing is installed there.')

    const workspace = fresh('ws')
    expect((await write(workspace, looked(copyOfHello()))).ok).toBe(true)
    fs.symlinkSync(elsewhere, path.join(workspace, 'packs', '.removed'))
    const stood = lies(workspace)
    expect(await write(workspace, looked(copyOfHello('hello', { name: 'Hello again' })), 'hello')).toEqual({ ok: false, said: WRITE_SAYS.notOwn('packs/.removed') })
    expect(lies(workspace)).toEqual(stood)

    const taken = fresh('ws')
    fs.mkdirSync(path.join(taken, 'packs'))
    fs.symlinkSync(elsewhere, path.join(taken, 'packs', '.incoming-aabbccddeeff'))
    vi.mocked(crypto.randomBytes).mockImplementationOnce(() => Buffer.from('aabbccddeeff', 'hex'))
    expect(await write(taken, looked(copyOfHello()))).toEqual({ ok: false, said: WRITE_SAYS.disk('EEXIST') })
    expect(lies(taken)).toEqual(['packs/', `packs/.incoming-aabbccddeeff -> ${elsewhere}`])
    expect(lies(elsewhere)).toEqual([])
  })

  it('leaves alone a pack whose files stand there under the same name as an install writes them, and replaces one that differs in what is written', async () => {
    const from = copyOfHello()
    const workspace = fresh('ws')
    expect((await write(workspace, looked(from))).ok).toBe(true)
    expect(planOf(workspace, looked(from))).toEqual([{ does: 'same' }])
    // A line feed after a picture changes nothing of what the app writes out of it.
    const crate = path.join(from, 'icons', 'crate.svg')
    fs.appendFileSync(crate, '\n')
    expect(planOf(workspace, looked(from))).toEqual([{ does: 'same' }])
    fs.writeFileSync(crate, fs.readFileSync(crate, 'utf8').replace('<rect x="10"', '<rect x="11"'))
    expect(planOf(workspace, looked(from))).toEqual([{ does: 'replace', replaces: 'hello' }])
  })

  it('leaves alone a pack that was copied in by hand: its files stand as they came and are not written again', () => {
    const from = copyOfHello()
    const workspace = fresh('ws')
    fs.cpSync(from, path.join(workspace, 'packs', 'hello'), { recursive: true })
    expect(planOf(workspace, looked(from))).toEqual([{ does: 'same' }])
  })

  it('holds a pack against every name in packs/ that a disk may keep as its own: another spelling is the pack it replaces, two of them or a link or a file are not written over', async () => {
    const pack = looked(copyOfHello('Hello'))
    const workspace = fresh('ws')
    expect((await write(workspace, looked(copyOfHello('hello')))).ok).toBe(true)
    expect(planOf(workspace, pack)).toEqual([{ does: 'replace', replaces: 'hello' }])
    // What the list did not show does not happen: the pack is written only over the name that was shown.
    const stood = lies(workspace)
    expect(await write(workspace, pack)).toEqual({ ok: false, said: WRITE_SAYS.moved })
    expect(await write(workspace, pack, 'HELLO')).toEqual({ ok: false, said: WRITE_SAYS.moved })
    expect(lies(workspace)).toEqual(stood)

    expect((await write(workspace, pack, 'hello')).ok).toBe(true)
    expect(fs.readdirSync(path.join(workspace, 'packs')).sort()).toEqual(['.removed', 'Hello'])

    fs.mkdirSync(path.join(workspace, 'packs', 'HELLO'))
    expect(planOf(workspace, pack)).toEqual([{ does: 'left-out', why: WRITE_SAYS.taken }])
    for (const lay of [(name: string) => fs.writeFileSync(name, ''), (name: string) => fs.symlinkSync(root, name)]) {
      const other = fresh('ws')
      fs.mkdirSync(path.join(other, 'packs'))
      lay(path.join(other, 'packs', 'hellO'))
      expect(planOf(other, pack)).toEqual([{ does: 'left-out', why: WRITE_SAYS.taken }])
    }
  })

  it('leaves out the 21st pack before a byte is written, and still replaces one of the 20 that stand', async () => {
    const workspace = fresh('ws')
    for (let at = 0; at < PACK_LIMITS.packs; at += 1) {
      fs.mkdirSync(path.join(workspace, 'packs', `p${String(at).padStart(2, '0')}`), { recursive: true })
      fs.writeFileSync(path.join(workspace, 'packs', `p${String(at).padStart(2, '0')}`, 'a.svg'), SVG)
    }
    const stood = lies(workspace)
    expect(planOf(workspace, looked(copyOfHello('p07')), looked(copyOfHello('hello')))).toEqual([{ does: 'replace', replaces: 'p07' }, { does: 'left-out', why: WRITE_SAYS.full }])
    expect(lies(workspace)).toEqual(stood)
    expect(WRITE_SAYS.full).toBe('A workspace holds 20 packs. Take one out of "packs" first.')

    const room = fresh('ws')
    for (let at = 0; at < PACK_LIMITS.packs - 1; at += 1) fs.mkdirSync(path.join(room, 'packs', `p${at}`), { recursive: true })
    expect(planOf(room, looked(copyOfHello('one')), looked(copyOfHello('two')))).toEqual([{ does: 'install' }, { does: 'left-out', why: WRITE_SAYS.full }])
  })

  it('leaves out a pack with a fault, with the fault as the reason', () => {
    const pack = looked(copyOfHello('hello', { format: 'something-else' }))
    expect(pack.row.faults.length).toBeGreaterThan(0)
    expect(planOf(fresh('ws'), pack)).toEqual([{ does: 'left-out', why: pack.row.faults.join(' ') }])
  })

  it('moves a folder that an install left half written more than an hour ago into packs/.removed at the next install, and leaves a newer one', async () => {
    const workspace = fresh('ws')
    const [old, young] = ['.incoming-00000000000a', '.incoming-00000000000b'].map((name) => path.join(workspace, 'packs', name))
    for (const folder of [old, young]) {
      fs.mkdirSync(folder, { recursive: true })
      fs.writeFileSync(path.join(folder, SMALL), '{}')
    }
    const before = new Date(NOW.getTime() - 61 * 60 * 1000)
    fs.utimesSync(old, before, before)
    fs.utimesSync(young, NOW, NOW)
    expect((await write(workspace, looked(copyOfHello()))).ok).toBe(true)
    const names = fs.readdirSync(path.join(workspace, 'packs')).sort()
    expect(names).toEqual(['.incoming-00000000000b', '.removed', 'hello'])
    const aside = fs.readdirSync(path.join(workspace, 'packs', '.removed'))
    expect(lies(path.join(workspace, 'packs', '.removed', aside[0]))).toEqual(['.incoming-00000000000a/', `.incoming-00000000000a/${SMALL} 2`])
  })
})

/** Every name under a folder: a file with the SHA-256 of its bytes, a link with where it points. */
function holds(folder: string): string[] {
  return (fs.readdirSync(folder, { recursive: true }) as string[]).sort().map((name) => {
    const file = path.join(folder, name)
    const info = fs.lstatSync(file)
    return info.isSymbolicLink() ? `${name} -> ${fs.readlinkSync(file)}` : info.isDirectory() ? `${name}/` : `${name} ${sha256Of(fs.readFileSync(file))}`
  })
}

/** A workspace with the example pack copied into `packs/` under each of these names, and a diagram beside them. */
function workspaceWith(...ids: string[]): string {
  const workspace = fresh('ws')
  fs.writeFileSync(path.join(workspace, 'a.superglass.json'), '{}')
  for (const id of ids) fs.cpSync(HELLO, path.join(workspace, 'packs', id), { recursive: true })
  return workspace
}

const yes = async (): Promise<boolean> => true
const NO_HELLO = 'There is no pack "hello" in the folder "packs" of this workspace.'

describe('no pack is written under an id that is not the name of one folder in packs/', () => {
  /** The example pack as a look shows it, handed on under another id, in a workspace that lies alone in a folder. */
  function handedAs(id: string): { pack: LookedPack; around: string; workspace: string } {
    const pack = looked(copyOfHello())
    const around = fresh('around')
    const workspace = path.join(around, 'ws')
    fs.mkdirSync(workspace)
    return { pack: { ...pack, row: { ...pack.row, id } }, around, workspace }
  }

  it.each([
    ['climbs out of the workspace', 'x/../../../beside', CARD_SAYS.signs],
    ['holds a backslash', 'x\\beside', CARD_SAYS.signs],
    ['is a letter and a colon', 'C:', CARD_SAYS.signs],
    ['ends in a dot', 'hello.', CARD_SAYS.ending],
    ['ends in a blank', 'hello ', CARD_SAYS.ending],
    ['begins with a dot', '.hello', CARD_SAYS.dot],
    ['is no name at all', '', CARD_SAYS.noName],
  ])('an id that %s is left out by the plan, and the writer makes nothing for it', async (_, id, why) => {
    const { pack, around, workspace } = handedAs(id)
    expect(planOf(workspace, pack)).toEqual([{ does: 'left-out', why }])
    expect(await write(workspace, pack)).toEqual({ ok: false, said: why })
    expect(lies(around)).toEqual(['ws/'])
  })

  it('holds the folder of a pack directly in packs/ whatever the rules of a name say', async () => {
    const { pack, around, workspace } = handedAs('x/../../../beside')
    vi.mocked(notWrittenAs).mockReturnValue(null)
    vi.mocked(passedOver).mockReturnValue(null)
    try {
      expect(planOf(workspace, pack)).toEqual([{ does: 'left-out', why: CARD_SAYS.noName }])
      expect(await write(workspace, pack)).toEqual({ ok: false, said: CARD_SAYS.noName })
      expect(lies(around)).toEqual(['ws/'])
    } finally {
      vi.mocked(notWrittenAs).mockRestore()
      vi.mocked(passedOver).mockRestore()
    }
  })
})

describe('a pack is taken out of packs/ of a workspace', () => {
  it('moves the folder whole by one rename to packs/.removed under its own name: every file is there with its bytes, and nothing else changed', async () => {
    const workspace = workspaceWith('hello', 'other')
    const pack = path.join(workspace, 'packs', 'hello')
    fs.symlinkSync('/etc/hostname', path.join(pack, 'a-link'))
    fs.writeFileSync(path.join(pack, 'unread.bin'), 'x', { mode: 0o000 })
    const [stood, beside] = [lies(pack), holds(path.join(workspace, 'packs', 'other'))]
    const asked: string[] = []
    const { renameSync: real } = await vi.importActual<typeof import('node:fs')>('node:fs')
    const renamed: string[][] = []
    vi.mocked(fs.renameSync).mockClear()
    vi.mocked(fs.renameSync).mockImplementationOnce((from, to) => {
      renamed.push([plainly(from), plainly(to)])
      real(from, to)
    })

    const answer = await removePack(workspace, 'hello', async (id) => asked.push(id) > 0, NOW)

    const aside = fs.readdirSync(path.join(workspace, 'packs', '.removed'))
    expect(aside).toEqual([expect.stringMatching(/^20261212T101500Z-[0-9a-f]{4}$/)])
    const moved = path.join(workspace, 'packs', '.removed', aside[0], 'hello')
    expect(answer).toEqual({ ok: true, id: 'hello', moved })
    expect(asked).toEqual(['hello'])
    expect(renamed).toEqual([[pack, moved]])
    expect(fs.renameSync).toHaveBeenCalledOnce()
    expect(lies(moved)).toEqual(stood)
    expect(stood).toContain('a-link -> /etc/hostname')
    expect(holds(path.join(workspace, 'packs', 'other'))).toEqual(beside)
    expect([fs.readdirSync(workspace).sort(), fs.readdirSync(path.join(workspace, 'packs')).sort()]).toEqual([['a.superglass.json', 'packs'], ['.removed', 'other']])
  })

  it.each([
    ['an empty text', ''],
    ['one dot', '.'],
    ['two dots', '..'],
    ['a name with a slash', 'a/b'],
    ['a path out of packs', '../beside'],
    ['a path to a folder beside the workspace', '../../beside'],
    ['the name with a slash after it', 'hello/'],
    ['the name with a dot and a slash before it', './hello'],
    ['the folder of removed packs', '.removed'],
    ['a folder of an install', '.incoming-0123456789ab'],
    ['the name in other capitals', 'HELLO'],
    ['the name with a blank after it', 'hello '],
    ['a megabyte', 'hello'.repeat(210_000)],
  ])('answers %s as no pack of this workspace, asks nothing and touches nothing on the disk', async (_what, typed) => {
    const around = fresh('around')
    const workspace = path.join(around, 'ws')
    fs.mkdirSync(workspace)
    for (const folder of [path.join(around, 'beside'), path.join(workspace, 'beside'), path.join(workspace, 'packs', 'hello'), path.join(workspace, 'packs', 'a', 'b'), path.join(workspace, 'packs', '.incoming-0123456789ab')]) {
      fs.cpSync(HELLO, folder, { recursive: true })
    }
    const stood = holds(around)
    const sure = vi.fn(yes)

    const answer = await removePack(workspace, typed, sure, NOW)

    expect(answer).toMatchObject({ ok: false, why: 'none' })
    expect(sure).not.toHaveBeenCalled()
    expect(holds(around)).toEqual(stood)
  })

  it('names the text that was typed in its marks, cut where it is long, and says nothing else of it', async () => {
    const workspace = workspaceWith('hello')
    const [escape, turn] = [0x1b, 0x202e].map((code) => String.fromCharCode(code))
    expect(await removePack(workspace, '../x', yes, NOW)).toEqual({ ok: false, why: 'none', said: 'There is no pack "../x" in the folder "packs" of this workspace.' })
    const long = await removePack(workspace, 'x'.repeat(1_000_000), yes, NOW)
    expect(long).toEqual({ ok: false, why: 'none', said: `There is no pack "${'x'.repeat(40)}…" in the folder "packs" of this workspace.` })
    const hostile = await removePack(workspace, `a"b${escape}[2J${turn}\nc`, yes, NOW)
    expect(hostile).toMatchObject({ ok: false, why: 'none' })
    expect([...(hostile.ok ? '' : hostile.said)].filter((letter) => letter === '\n' || letter === escape || letter === turn)).toEqual([])
    expect(hostile.ok ? '' : hostile.said).toContain(`"a'b`)
  })

  it('makes nothing where the workspace has no packs/, and nothing through a link or a file named packs: the reader says why no pack is read', async () => {
    const bare = fresh('ws')
    expect(await removePack(bare, 'hello', yes, NOW)).toEqual({ ok: false, why: 'none', said: NO_HELLO })
    expect(lies(bare)).toEqual([])

    const elsewhere = fresh('elsewhere')
    fs.cpSync(HELLO, path.join(elsewhere, 'hello'), { recursive: true })
    const stood = holds(elsewhere)
    const linked = fresh('ws')
    fs.symlinkSync(elsewhere, path.join(linked, 'packs'))
    const answer = await removePack(linked, 'hello', yes, NOW)
    expect(answer).toMatchObject({ ok: false, why: 'refused' })
    expect(answer.ok ? '' : answer.said).toMatch(/^"packs" of this workspace is a link, not a folder of its own: no pack is read\./)
    expect(holds(elsewhere)).toEqual(stood)

    const filed = fresh('ws')
    fs.writeFileSync(path.join(filed, 'packs'), 'no folder')
    expect(await removePack(filed, 'hello', yes, NOW)).toMatchObject({ ok: false, why: 'refused', said: expect.stringMatching(/^"packs" of this workspace is a file,/) })
    expect(lies(filed)).toEqual(['packs 9'])
  })

  it('moves no link and follows none: a link under a listed name is refused before anything is made, and so is a name that became a link after the yes', async () => {
    const elsewhere = fresh('elsewhere')
    fs.cpSync(HELLO, path.join(elsewhere, 'far'), { recursive: true })
    const far = holds(elsewhere)
    const workspace = workspaceWith('hello')
    fs.symlinkSync(path.join(elsewhere, 'far'), path.join(workspace, 'packs', 'linked'))
    const stood = holds(workspace)
    const sure = vi.fn(yes)
    const refusal = { ok: false, why: 'refused', said: '"packs/linked" in the workspace is a link or a file, not a real folder, so nothing was moved.' }

    expect(await removePack(workspace, 'linked', sure, NOW)).toEqual(refusal)
    expect(sure).not.toHaveBeenCalled()
    expect(holds(workspace)).toEqual(stood)

    // The folder is exchanged for a link while the question waits: the name is asked again right before the rename.
    const exchanged = workspaceWith('linked')
    const kept = path.join(exchanged, 'kept')
    const answer = await removePack(exchanged, 'linked', async () => {
      fs.renameSync(path.join(exchanged, 'packs', 'linked'), kept)
      fs.symlinkSync(path.join(elsewhere, 'far'), path.join(exchanged, 'packs', 'linked'))
      return true
    }, NOW)
    expect(answer).toEqual(refusal)
    expect(fs.readdirSync(path.join(exchanged, 'packs')).sort()).toEqual(['.removed', 'linked'])
    expect(fs.readdirSync(path.join(exchanged, 'packs', '.removed'))).toEqual([])
    expect(fs.lstatSync(path.join(exchanged, 'packs', 'linked')).isSymbolicLink()).toBe(true)
    expect(holds(kept)).toEqual(far.filter((name) => name !== 'far/').map((name) => name.replace(/^far\//, '')))
    expect(holds(elsewhere)).toEqual(far)

    // The folder went away while the question waited: there is no such pack any more.
    const gone = workspaceWith('hello')
    const went = await removePack(gone, 'hello', async () => {
      fs.renameSync(path.join(gone, 'packs', 'hello'), path.join(gone, 'kept'))
      return true
    }, NOW)
    expect(went).toEqual({ ok: false, why: 'none', said: NO_HELLO })
    expect(lies(path.join(gone, 'packs'))).toEqual(['.removed/'])
  })

  it('makes nothing through a link or a file named packs/.removed, and says that nothing was moved', async () => {
    const elsewhere = fresh('elsewhere')
    const refusal = { ok: false, why: 'refused', said: '"packs/.removed" in the workspace is a link or a file, not a real folder, so nothing was moved.' }
    for (const lay of [(name: string) => fs.symlinkSync(elsewhere, name), (name: string) => fs.writeFileSync(name, 'no folder')]) {
      const workspace = workspaceWith('hello')
      lay(path.join(workspace, 'packs', '.removed'))
      const stood = holds(workspace)
      expect(await removePack(workspace, 'hello', yes, NOW)).toEqual(refusal)
      expect(holds(workspace)).toEqual(stood)
    }
    expect(lies(elsewhere)).toEqual([])
  })

  it('makes nothing where the answer is no', async () => {
    const workspace = workspaceWith('hello')
    const stood = holds(workspace)
    expect(await removePack(workspace, 'hello', async () => false, NOW)).toEqual({ ok: false, why: 'no', said: '' })
    expect(holds(workspace)).toEqual(stood)
  })

  it('leaves the pack where it stood and copies nothing where the rename fails: the folder it made for the pack is taken away', async () => {
    const actual = await vi.importActual<typeof import('node:fs')>('node:fs')
    const workspace = workspaceWith('hello')
    const stood = holds(workspace)
    try {
      vi.mocked(fs.renameSync).mockImplementation(() => {
        throw Object.assign(new Error('another disk'), { code: 'EXDEV' })
      })
      expect(await removePack(workspace, 'hello', yes, NOW)).toEqual({ ok: false, why: 'failed', said: 'The disk refused to move it (EXDEV).' })
      expect(holds(workspace)).toEqual([...stood, 'packs/.removed/'].sort())

      vi.mocked(fs.renameSync).mockClear()
      vi.mocked(fs.renameSync).mockImplementation(busy)
      expect(await removePack(workspace, 'hello', yes, NOW)).toEqual({ ok: false, why: 'failed', said: WRITE_SAYS.inUse })
      expect(vi.mocked(fs.renameSync)).toHaveBeenCalledTimes(3)
      expect(holds(workspace)).toEqual([...stood, 'packs/.removed/'].sort())
    } finally {
      vi.mocked(fs.renameSync).mockImplementation(actual.renameSync)
    }
  })

  it('takes out a pack with a fault and a folder past the 20 that are read, and has no pack past the rows of the list', async () => {
    const named = (index: number): string => `p${String(index).padStart(2, '0')}`
    const workspace = workspaceWith(...Array.from({ length: 2 * PACK_LIMITS.packs + 1 }, (_, index) => named(index)))
    fs.writeFileSync(path.join(workspace, 'packs', named(3), SMALL), 'no json')
    expect(readPack(path.join(workspace, 'packs', named(3)), named(3)).row.faults).toHaveLength(1)

    expect(await removePack(workspace, named(3), yes, NOW)).toMatchObject({ ok: true, id: named(3) })
    expect(await removePack(workspace, named(25), yes, NOW)).toMatchObject({ ok: true, id: named(25) })
    // 39 folders stand now: the one that was the 41st has a row, and is a pack of this workspace.
    expect(await removePack(workspaceWith(...Array.from({ length: 2 * PACK_LIMITS.packs + 1 }, (_, index) => named(index))), named(40), yes, NOW)).toMatchObject({ ok: false, why: 'none' })
    expect(fs.readdirSync(path.join(workspace, 'packs')).filter((name) => name === named(3) || name === named(25))).toEqual([])
  })
})

describe('a pack of an address keeps a note of where it came from, beside the packs', () => {
  const COMMIT = '1a2b3c4d'.repeat(5)
  const CAME: CameFrom = { from: readPackSource('octo/shapes@main') as PackSource, folder: 'packs/uml', commit: COMMIT }
  const origin = (workspace: string): string => path.join(workspace, 'packs', '.origin')
  const noteOf = (workspace: string, id = 'hello'): string => fs.readFileSync(path.join(origin(workspace), `${id}.json`), 'utf8')
  const install = (workspace: string, pack: LookedPack, replaces: string | null = null, came: CameFrom | null = CAME, now = NOW) => writePack(startInstall(workspace), pack, replaces, now, came)
  /** The one folder that packs/.removed holds. */
  const asideOf = (workspace: string): string => {
    const [aside, ...more] = fs.readdirSync(path.join(workspace, 'packs', '.removed'))
    expect(more).toEqual([])
    return path.join(workspace, 'packs', '.removed', aside)
  }

  it('writes packs/.origin/<id>.json once the pack stands: a new file of its user alone, made of the parts and the moment it was handed and of a row for each file that it wrote', async () => {
    const [escape, turn, joiner] = [27, 0x202e, 0x2060].map((mark) => String.fromCodePoint(mark))
    const pack = looked(copyOfHello('hello', { name: `Hostile${escape}[2J${turn}${joiner}name`, author: 'Somebody Else' }))
    const [workspace, byFolder] = [fresh('ws'), fresh('ws')]

    expect(await install(workspace, pack)).toEqual({ ok: true, moved: null })
    expect(await write(byFolder, pack)).toEqual({ ok: true, moved: null })

    expect(fs.readdirSync(path.join(workspace, 'packs')).sort()).toEqual(['.origin', 'hello'])
    expect(fs.readdirSync(origin(workspace))).toEqual(['hello.json'])
    expect(fs.statSync(path.join(origin(workspace), 'hello.json')).mode & 0o777).toBe(0o600)
    const read = readOrigin(noteOf(workspace))
    expect(read).toMatchObject({ ok: true, origin: { ...CAME, at: NOW.toISOString() } })
    // A row for each file of the pack's folder, by the bytes that stand there; the pack's own folder is that of a folder.
    const files = pack.files.map(({ as }) => {
      const bytes = fs.readFileSync(path.join(workspace, 'packs', 'hello', ...as.split('/')))
      return { path: as, bytes: bytes.length, sha256: sha256Of(bytes) }
    })
    expect(read.ok && read.origin.files).toEqual(files)
    expect(lies(path.join(workspace, 'packs', 'hello'))).toEqual(lies(path.join(byFolder, 'packs', 'hello')))
    // No word of the pack stands in the note: neither its name nor its author, and none of the marks.
    expect(noteOf(workspace)).not.toMatch(/Hostile|Somebody|\u001b|\u202e|\u2060/)
    for (const mark of [escape, turn, joiner]) expect(noteOf(workspace)).not.toContain(mark)
  })

  it('writes no note for a pack of a folder of this computer: packs/ holds no .origin', async () => {
    const workspace = fresh('ws')
    expect(await write(workspace, looked(copyOfHello()))).toEqual({ ok: true, moved: null })
    expect(await write(workspace, looked(copyOfHello('hello', { name: 'Hello again' })), 'hello')).toMatchObject({ ok: true })
    expect(fs.existsSync(origin(workspace))).toBe(false)
  })

  it('moves the note with the pack that is replaced into the same new folder of packs/.removed, and keeps the note of the new install in its place', async () => {
    const workspace = fresh('ws')
    expect((await install(workspace, looked(copyOfHello()))).ok).toBe(true)
    const old = noteOf(workspace)
    const later = new Date('2026-12-13T08:00:00.000Z')

    const answer = await install(workspace, looked(copyOfHello('hello', { name: 'Hello again' })), 'hello', { ...CAME, commit: 'ab'.repeat(20) }, later)

    const aside = asideOf(workspace)
    expect(answer).toEqual({ ok: true, moved: path.join(aside, 'hello') })
    expect(fs.readdirSync(aside).sort()).toEqual(['.origin', 'hello'])
    expect(fs.readFileSync(path.join(aside, '.origin', 'hello.json'), 'utf8')).toBe(old)
    expect(readOrigin(noteOf(workspace))).toMatchObject({ ok: true, origin: { commit: 'ab'.repeat(20), at: later.toISOString() } })
    // An install from that folder of packs/.removed reads the pack and passes the note over.
    const from = lookAt(aside)
    expect(!('refused' in from) && from.packs.map((pack) => pack.row.id)).toEqual(['hello'])
  })

  it('leaves no note under an id after an install from a folder: the note of the pack that it replaces moves aside with it, and so does a note that stood there with no pack', async () => {
    const replaced = fresh('ws')
    expect((await install(replaced, looked(copyOfHello()))).ok).toBe(true)
    const old = noteOf(replaced)
    expect(await write(replaced, looked(copyOfHello('hello', { name: 'Hello again' })), 'hello')).toMatchObject({ ok: true })
    expect(fs.readdirSync(origin(replaced))).toEqual([])
    expect(fs.readFileSync(path.join(asideOf(replaced), '.origin', 'hello.json'), 'utf8')).toBe(old)

    // A note with no pack: laid by hand, or left where a pack was taken out of packs/ by hand.
    const alone = fresh('ws')
    fs.mkdirSync(origin(alone), { recursive: true })
    fs.writeFileSync(path.join(origin(alone), 'hello.json'), old)
    expect(await write(alone, looked(copyOfHello()))).toEqual({ ok: true, moved: null })
    expect(fs.readdirSync(origin(alone))).toEqual([])
    expect(fs.readdirSync(asideOf(alone))).toEqual(['.origin'])
    expect(fs.readFileSync(path.join(asideOf(alone), '.origin', 'hello.json'), 'utf8')).toBe(old)
  })

  it('moves the note of a pack that is replaced under another spelling of its name, and leaves the notes of other packs where they are', async () => {
    const workspace = fresh('ws')
    expect((await install(workspace, looked(copyOfHello('Hello')))).ok).toBe(true)
    expect((await install(workspace, looked(copyOfHello('other')))).ok).toBe(true)
    expect(fs.readdirSync(origin(workspace)).sort()).toEqual(['Hello.json', 'other.json'])
    const other = noteOf(workspace, 'other')

    expect(await install(workspace, looked(copyOfHello('hello')), 'Hello')).toMatchObject({ ok: true })

    expect(fs.readdirSync(origin(workspace)).sort()).toEqual(['hello.json', 'other.json'])
    expect(noteOf(workspace, 'other')).toBe(other)
    expect(fs.readdirSync(path.join(asideOf(workspace), '.origin'))).toEqual(['Hello.json'])
  })

  it('takes the note along where its pack is removed, and nothing where the pack has none', async () => {
    const workspace = fresh('ws')
    expect((await install(workspace, looked(copyOfHello()))).ok).toBe(true)
    const old = noteOf(workspace)

    const answer = await removePack(workspace, 'hello', async () => true, NOW)

    const aside = asideOf(workspace)
    expect(answer).toEqual({ ok: true, id: 'hello', moved: path.join(aside, 'hello') })
    expect(fs.readdirSync(origin(workspace))).toEqual([])
    expect(fs.readFileSync(path.join(aside, '.origin', 'hello.json'), 'utf8')).toBe(old)

    const byFolder = workspaceWith('hello')
    expect(await removePack(byFolder, 'hello', async () => true, NOW)).toMatchObject({ ok: true })
    expect(fs.readdirSync(asideOf(byFolder))).toEqual(['hello'])
  })

  it('puts the note back with the pack that stood where the last rename fails, and writes no new one', async () => {
    const actual = await vi.importActual<typeof import('node:fs')>('node:fs')
    const workspace = fresh('ws')
    expect((await install(workspace, looked(copyOfHello()))).ok).toBe(true)
    const stood = lies(workspace)
    const old = noteOf(workspace)
    vi.mocked(fs.renameSync).mockImplementation((from, to) => (String(from).includes('.incoming-') ? busy() : actual.renameSync(from, to)))
    try {
      expect(await install(workspace, looked(copyOfHello('hello', { name: 'Hello again' })), 'hello', { ...CAME, commit: 'ab'.repeat(20) })).toEqual({ ok: false, said: WRITE_SAYS.inUse })
    } finally {
      vi.mocked(fs.renameSync).mockImplementation(actual.renameSync)
    }
    expect(lies(workspace)).toEqual([...stood, 'packs/.removed/'].sort())
    expect(noteOf(workspace)).toBe(old)
  })

  /** Runs an install while a rename fails with the code that `refuses` answers for it; every other rename is the system's own. */
  const whileRenames = async (refuses: (from: string, to: string) => string | null, run: () => Promise<Written>): Promise<Written> => {
    const actual = await vi.importActual<typeof import('node:fs')>('node:fs')
    vi.mocked(fs.renameSync).mockImplementation((from, to) => {
      const code = refuses(plainly(from), plainly(to))
      if (code !== null) throw Object.assign(new Error(code), { code })
      return actual.renameSync(from, to)
    })
    try {
      return await run()
    } finally {
      vi.mocked(fs.renameSync).mockImplementation(actual.renameSync)
    }
  }
  const lastRename = (from: string): string | null => (from.includes('.incoming-') ? 'EBUSY' : null)
  const again = (): LookedPack => looked(copyOfHello('hello', { name: 'Hello again' }))

  it('answers the refusal of the disk and nothing after it where the note of the pack that is replaced cannot be moved aside: the pack and its note stand with their bytes, and packs/.removed holds no name', async () => {
    const workspace = fresh('ws')
    expect((await install(workspace, looked(copyOfHello()))).ok).toBe(true)
    const stood = holds(workspace)

    const answer = await whileRenames((from) => (from.startsWith(origin(workspace)) ? 'EACCES' : null), () => install(workspace, again(), 'hello'))

    expect(answer).toEqual({ ok: false, said: WRITE_SAYS.disk('EACCES') })
    expect(holds(workspace)).toEqual([...stood, 'packs/.removed/'].sort())
  })

  it('answers the refusal alone where no pack stands and the note under its name cannot be moved aside: packs/.removed holds no name', async () => {
    const workspace = fresh('ws')
    fs.mkdirSync(origin(workspace), { recursive: true })
    fs.writeFileSync(path.join(origin(workspace), 'hello.json'), 'an old note')
    const stood = holds(workspace)

    const answer = await whileRenames((from) => (from.startsWith(origin(workspace)) ? 'EACCES' : null), () => install(workspace, looked(copyOfHello())))

    expect(answer).toEqual({ ok: false, said: WRITE_SAYS.disk('EACCES') })
    expect(holds(workspace)).toEqual([...stood, 'packs/.removed/'].sort())
  })

  it('answers the refusal alone where the last rename fails and the note that moved aside cannot be put back: the pack stands as before, and the note lies with its bytes in the one folder of packs/.removed', async () => {
    const workspace = fresh('ws')
    expect((await install(workspace, looked(copyOfHello()))).ok).toBe(true)
    const old = noteOf(workspace)
    const pack = holds(path.join(workspace, 'packs', 'hello'))

    const answer = await whileRenames((from, to) => lastRename(from) ?? (to.startsWith(origin(workspace)) ? 'EACCES' : null), () => install(workspace, again(), 'hello'))

    expect(answer).toEqual({ ok: false, said: WRITE_SAYS.inUse })
    expect(holds(path.join(workspace, 'packs', 'hello'))).toEqual(pack)
    expect(fs.readdirSync(origin(workspace))).toEqual([])
    expect(holds(asideOf(workspace))).toEqual(['.origin/', `.origin/hello.json ${sha256Of(Buffer.from(old))}`])
  })

  it('ends its answer with where the old pack is, where the pack itself cannot be put back: the pack lies whole at that path', async () => {
    const workspace = fresh('ws')
    expect((await install(workspace, looked(copyOfHello()))).ok).toBe(true)
    const standing = path.join(workspace, 'packs', 'hello')
    const pack = holds(standing)

    const answer = await whileRenames((from, to) => lastRename(from) ?? (to === standing ? 'EACCES' : null), () => install(workspace, again(), 'hello'))

    const moved = path.join(asideOf(workspace), 'hello')
    expect(answer).toEqual({ ok: false, said: `${WRITE_SAYS.inUse} ${WRITE_SAYS.aside(moved)}` })
    expect(holds(moved)).toEqual(pack)
    expect(fs.existsSync(standing)).toBe(false)
  })

  it('leaves another note that came to stand under the name where it is: the note that moved aside stays with its bytes in packs/.removed, and the answer is the refusal alone', async () => {
    const workspace = fresh('ws')
    const note = path.join(origin(workspace), 'hello.json')
    fs.mkdirSync(origin(workspace), { recursive: true })
    fs.writeFileSync(note, 'an old note')

    // Another note is written under the name after the old one moved aside, before the last rename fails.
    const answer = await whileRenames((from) => {
      if (lastRename(from) !== null && !fs.existsSync(note)) fs.writeFileSync(note, 'another note')
      return lastRename(from)
    }, () => install(workspace, looked(copyOfHello())))

    expect(answer).toEqual({ ok: false, said: WRITE_SAYS.inUse })
    expect(fs.readFileSync(note, 'utf8')).toBe('another note')
    expect(holds(asideOf(workspace))).toEqual(['.origin/', `.origin/hello.json ${sha256Of(Buffer.from('an old note'))}`])
    expect(fs.existsSync(path.join(workspace, 'packs', 'hello'))).toBe(false)
  })

  it('lets the pack stand and says that the note was not kept where packs/.origin is a link or a file, where the disk refuses the note, and where a part is not as a note writes it', async () => {
    const actual = await vi.importActual<typeof import('node:fs')>('node:fs')
    const elsewhere = fresh('elsewhere')
    const notKept = { ok: true, moved: null, originNotKept: true }

    const linked = fresh('ws')
    fs.mkdirSync(path.join(linked, 'packs'))
    fs.symlinkSync(elsewhere, origin(linked))
    expect(await install(linked, looked(copyOfHello()))).toEqual(notKept)
    expect(fs.readdirSync(elsewhere)).toEqual([])

    const aFile = fresh('ws')
    fs.mkdirSync(path.join(aFile, 'packs'))
    fs.writeFileSync(origin(aFile), 'a file')
    expect(await install(aFile, looked(copyOfHello()))).toEqual(notKept)
    expect(fs.readFileSync(origin(aFile), 'utf8')).toBe('a file')

    const refused = fresh('ws')
    vi.mocked(fs.writeFileSync).mockImplementation((file, ...rest) => {
      if (plainly(file as string).includes('.origin')) throw Object.assign(new Error('full'), { code: 'ENOSPC' })
      return actual.writeFileSync(file, ...(rest as [string]))
    })
    try {
      expect(await install(refused, looked(copyOfHello()))).toEqual(notKept)
    } finally {
      vi.mocked(fs.writeFileSync).mockImplementation(actual.writeFileSync)
    }
    expect(fs.readdirSync(origin(refused))).toEqual([])

    const noCommit = fresh('ws')
    expect(await install(noCommit, looked(copyOfHello()), null, { ...CAME, commit: 'HEAD' })).toEqual(notKept)
    expect(fs.existsSync(origin(noCommit))).toBe(false)
    for (const workspace of [linked, aFile, refused, noCommit]) expect(readPack(path.join(workspace, 'packs', 'hello'), 'hello').row.faults).toEqual([])
  })
})
