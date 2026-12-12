import * as crypto from 'node:crypto'
import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { PACK_LIMITS } from '../../src/extend/packs/manifest'
import type { PackRow } from '../../src/extend/packs/manifest'
import { sha256Of } from '../linkedCopies'
import { readPack } from '../packs'
import { LOOK_LIMITS, lookAt } from './look'
import type { LookedFile, LookedPack } from './look'
import { planInstall, startInstall, WRITE_SAYS, writePack } from './write'

/** The writer of packs: what a look showed lands whole in `packs/` of a workspace, or nothing of it does. */

// The calls of the system that a row makes fail or answer as it says; every other call is the system's own.
vi.mock('node:fs', async (original) => {
  const actual = await original<typeof import('node:fs')>()
  return { ...actual, renameSync: vi.fn(actual.renameSync), writeFileSync: vi.fn(actual.writeFileSync) }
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
  root = fs.mkdtempSync(path.join(tmpdir(), 'pack-write-'))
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

/** Every name under a folder: a file with its bytes, a link with where it points. */
function lies(folder: string): string[] {
  return (fs.readdirSync(folder, { recursive: true }) as string[]).sort().map((name) => {
    const info = fs.lstatSync(path.join(folder, name))
    return info.isSymbolicLink() ? `${name} -> ${fs.readlinkSync(path.join(folder, name))}` : info.isDirectory() ? `${name}/` : `${name} ${info.size}`
  })
}

const shown = ({ id, name, about, release, icons, shapes, faults }: PackRow): Partial<PackRow> => ({ id, name, about, release, icons, shapes, faults })
const planOf = (workspace: string, ...packs: LookedPack[]): unknown => planInstall(workspace, packs)
const write = (workspace: string, pack: LookedPack, replaces: string | null = null) => writePack(startInstall(workspace), pack, replaces, NOW)
const busy = (): never => {
  throw Object.assign(new Error('busy'), { code: 'EBUSY' })
}

describe('a pack is written into packs/ of a workspace', () => {
  it('lands whole: every file under the name the app made, a plain file of its user alone, and the app lists the row that the look showed', async () => {
    const from = copyOfHello()
    fs.writeFileSync(path.join(from, 'README.md'), '# Hello')
    fs.writeFileSync(path.join(from, 'example.superglass.json'), '{}')
    fs.renameSync(path.join(from, 'icons', 'crate.svg'), path.join(from, 'icons', 'crate.SVG'))
    const pack = looked(from)
    const workspace = fresh('ws')

    expect(planOf(workspace, pack)).toEqual([{ does: 'install' }])
    expect(lies(workspace)).toEqual([])
    expect(await write(workspace, pack)).toEqual({ ok: true, moved: null })

    const sizes = Object.fromEntries(pack.files.map(({ as, entry }) => [as, entry.bytes]))
    expect(lies(workspace)).toEqual(['packs/', 'packs/hello/', 'packs/hello/icons/', 'packs/hello/shapes/', ...pack.files.map(({ as }) => `packs/hello/${as} ${sizes[as]}`)].sort())
    expect(lies(workspace).join('\n')).toContain('packs/hello/icons/crate.svg ')
    expect(lies(workspace).join('\n')).not.toMatch(/README|example/)
    for (const { as, entry } of pack.files) {
      const written = path.join(workspace, 'packs', 'hello', ...as.split('/'))
      expect(fs.readFileSync(written).equals(fs.readFileSync(entry.file))).toBe(true)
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

  it('counts the bytes that it reads toward the bytes of one look, over all packs of an install', async () => {
    const pack = looked(copyOfHello())
    const workspace = fresh('ws')
    const install = startInstall(workspace)
    install.bytes = LOOK_LIMITS.bytes - 100
    expect(await writePack(install, pack, null, NOW)).toEqual({ ok: false, said: WRITE_SAYS.changed })
    expect(lies(workspace)).toEqual(['packs/'])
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

  it('leaves alone a pack whose files stand there byte for byte under the same name, and replaces one that differs in a byte', async () => {
    const from = copyOfHello()
    const workspace = fresh('ws')
    expect((await write(workspace, looked(from))).ok).toBe(true)
    expect(planOf(workspace, looked(from))).toEqual([{ does: 'same' }])
    fs.appendFileSync(path.join(from, 'icons', 'crate.svg'), '\n')
    expect(planOf(workspace, looked(from))).toEqual([{ does: 'replace', replaces: 'hello' }])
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
