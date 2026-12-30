import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { appendFile, chmod, link, lstat, mkdir, mkdtemp, readdir, readFile, readlink, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { variableWritten } from '../../src/api/variables.mjs'
import { NOTICES_FILE, SCRIPT_LINE_BESIDE } from '../../src/embed/block/besideNames'
import { BLOCK_CONTRACT, VIEWER_ADDRESS, VIEWER_FILE } from '../../src/embed/block/blockAddress.mjs'
import { BLOCK_SAID } from '../../src/embed/block/blockSaid'
import { SCRIPT_LINE } from '../../src/embed/block/makeBlock'
import { VIEWER_BUDGET } from '../../src/embed/build/stageText'
import { createDocument, createNode } from '../../src/model/defaults'
import { serializeDocument } from '../../src/model/validate'
import { NAME, TECH } from '../../src/name.mjs'
import { importsOf } from '../../src/testing/imports'
import type { Command } from '../command'
import { EXIT } from '../errors'
import { bytes } from '../format'
import { A_FILE_IS_MISSING, makeWhole } from '../host/installed'
import type { Installed } from '../host/installed'
import type { Io } from '../io'
import { appDir } from '../paths'
import { commandHelp, COMMANDS, run } from '../run'
import { BESIDE_THE_PAGE, keptAt, PARTS_NAMED, rootIsTheCopysOwn, thisCopy } from './viewerBesidePage'
import type { AppCopy } from './viewerBesidePage'

/** `superglass embed -o <page> --offline`: the viewer of this copy and its licences written beside the page, and neither ever written over. */

/** The copy of the app that a row hands to the command, whether its viewer is published, and how often the command asked for the copy. */
const handed = vi.hoisted(() => ({ app: undefined as AppCopy | undefined, published: true, asked: 0 }))

vi.mock('./embed', async (original) => {
  const real = await original<typeof import('./embed')>()
  const copy = (): AppCopy => {
    handed.asked += 1
    if (handed.app === undefined) throw new Error('This row handed in no copy of the app.')
    return handed.app
  }
  const embedCommand: Command = { ...real.embedCommandWhile(true, copy), run: (ctx, args) => real.embedCommandWhile(handed.published, copy).run(ctx, args) }
  return { ...real, embedCommand }
})

/** The disk as a row bends it: the second names that were asked for, what happens right before one is given, whether the disk gives any, what happens right after the command looks at a laid name by its device and number, and what happens right before a file is written whole. */
const disk = vi.hoisted(() => ({
  secondNames: [] as string[],
  before: undefined as ((at: string, own: string) => Promise<void>) | undefined,
  givesSecondNames: true,
  afterLook: undefined as ((at: string) => Promise<void>) | undefined,
  beforeWrite: undefined as ((at: string) => Promise<void>) | undefined,
}))

vi.mock('node:fs/promises', async (original) => {
  const real = await original<typeof import('node:fs/promises')>()
  const link: typeof real.link = async (own, at) => {
    disk.secondNames.push(path.basename(String(at)))
    await disk.before?.(String(at), String(own))
    if (!disk.givesSecondNames) throw Object.assign(new Error('this disk gives a file one name'), { code: 'EPERM' })
    return real.link(own, at)
  }
  const lstat = (async (...asked: Parameters<typeof real.lstat>) => {
    const found = await real.lstat(...asked)
    if (asked[1]?.bigint === true) await disk.afterLook?.(String(asked[0]))
    return found
  }) as typeof real.lstat
  const writeFile = (async (...asked: Parameters<typeof real.writeFile>) => {
    await disk.beforeWrite?.(String(asked[0]))
    return real.writeFile(...asked)
  }) as typeof real.writeFile
  return { ...real, link, lstat, writeFile, default: { ...real, link, lstat, writeFile } }
})

/** The made-up bytes that stand in for the viewer and for its licences. */
const KILN_VIEWER = new TextEncoder().encode('/* a stand-in for the viewer */ void 0\n')
const KILN_LICENCES = new TextEncoder().encode('The licences of the stand-in, in one line.\n')
const KEPT = { [VIEWER_FILE]: KILN_VIEWER, [NOTICES_FILE]: KILN_LICENCES }
const BOTH = [VIEWER_FILE, NOTICES_FILE]

const DRAWING = `kiln${TECH.drawing.written}`
const PAGE = 'firing.html'
/** Whether a writing is the one of the page: its bytes go into a file beside the name, with no name of a part. */
const isThePage = (at: string): boolean => path.basename(at) === PAGE || at.endsWith('.tmp')

let root: string
let rows = 0

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-embed-offline-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

beforeEach(() => {
  Object.assign(handed, { app: undefined, published: true, asked: 0 })
  Object.assign(disk, { secondNames: [], before: undefined, givesSecondNames: true, afterLook: undefined, beforeWrite: undefined })
})

/** A made-up drawing of two shapes, as the text of its file: the same text for every row. */
const KILN = ((): string => {
  const doc = createDocument('Kiln rota')
  doc.nodes.n_glaze = createNode({ id: 'n_glaze', layerId: doc.layers[0].id, label: 'Glaze' })
  doc.nodes.n_bisque = createNode({ id: 'n_bisque', layerId: doc.layers[0].id, label: 'Bisque', x: 4 })
  return serializeDocument(doc)
})()

/** A new folder of a row, with what the row lays in it. */
async function folderOf(files: Record<string, Uint8Array | string> = {}): Promise<string> {
  const folder = path.join(root, `row${++rows}`)
  await mkdir(folder)
  for (const [name, content] of Object.entries(files)) await writeFile(path.join(folder, name), content)
  return folder
}

/** A made folder that stands in for the built app of a copy, with the files of the viewer that a row gives it, and the copy handed to the command. */
async function appWith(files: Record<string, Uint8Array | string> = KEPT, kind: Installed = 'source'): Promise<AppCopy> {
  const folder = await folderOf()
  await mkdir(path.join(folder, BLOCK_CONTRACT))
  for (const [name, content] of Object.entries(files)) await writeFile(path.join(folder, BLOCK_CONTRACT, name), content)
  handed.app = { folder, kind, ownRoot: true }
  return handed.app
}

/** A folder with the drawing in it, where the command lines of a row run. */
const desk = (files: Record<string, Uint8Array | string> = {}): Promise<string> => folderOf({ [DRAWING]: KILN, ...files })

interface Ran {
  code: number
  out: string
  err: string
}

async function line(folder: string, ...args: string[]): Promise<Ran> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => undefined, readStdin: async () => '', env: { [variableWritten('PORT')]: '1' }, cwd: folder, home: folder }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

const offline = (folder: string, ...more: string[]): Promise<Ran> => line(folder, 'embed', DRAWING, '-o', PAGE, '--offline', ...more)

/** Everything that stands in a folder: each name with its bytes, or with what it is where it is no plain file. */
async function standing(folder: string): Promise<Record<string, string>> {
  const found: Record<string, string> = {}
  for (const name of (await readdir(folder)).sort()) {
    const at = path.join(folder, name)
    const is = await lstat(at)
    found[name] = is.isFile() ? `bytes ${(await readFile(at)).toString('base64')}` : is.isSymbolicLink() ? `a link to ${await readlink(at)}` : is.isDirectory() ? 'a folder' : 'no plain file'
  }
  return found
}

const bytesAt = (folder: string, name: string): Promise<Uint8Array> => readFile(path.join(folder, name)).then((read) => new Uint8Array(read))
const scriptsOf = (page: string): string[] => page.match(/<script[^>]*>/g) ?? []

describe('embed --offline into a folder that holds neither file', () => {
  it('writes three files: the two as the app keeps them, byte for byte, and the page, whose one script names the file alone', async () => {
    await appWith()
    const folder = await desk()
    const ran = await offline(folder)
    expect(ran.code).toBe(EXIT.ok)
    expect((await readdir(folder)).sort()).toEqual([DRAWING, PAGE, ...BOTH].sort())
    expect(await bytesAt(folder, VIEWER_FILE)).toEqual(KILN_VIEWER)
    expect(await bytesAt(folder, NOTICES_FILE)).toEqual(KILN_LICENCES)
    const page = await readFile(path.join(folder, PAGE), 'utf8')
    expect(scriptsOf(page)).toEqual([SCRIPT_LINE_BESIDE.replace('</script>', '')])
    expect(page).not.toContain(new URL(VIEWER_ADDRESS).host)
    expect(page).not.toMatch(/https?:/)
  })

  it('says the page as ever, then each of the two files with its bytes, and of the viewer that one serves every page of the folder', async () => {
    await appWith()
    const folder = await desk()
    const said = (await offline(folder)).out.split('\n')
    expect(said).toHaveLength(3)
    expect(said[0]).toMatch(new RegExp(`^Wrote .*${PAGE} \\(`))
    expect(said.slice(1)).toEqual([`Wrote ${path.join(folder, VIEWER_FILE)} (${bytes(KILN_VIEWER.byteLength)}): one for every page of this folder`, `Wrote ${path.join(folder, NOTICES_FILE)} (${bytes(KILN_LICENCES.byteLength)})`])
  })

  it('the page without the option is the same page but for its script line, and has nothing beside it', async () => {
    await appWith()
    const [plain, beside] = [await desk(), await desk()]
    expect((await line(plain, 'embed', DRAWING, '-o', PAGE)).code).toBe(EXIT.ok)
    expect((await offline(beside)).code).toBe(EXIT.ok)
    expect((await readdir(plain)).sort()).toEqual([DRAWING, PAGE].sort())
    const [asEver, withFile] = await Promise.all([plain, beside].map((folder) => readFile(path.join(folder, PAGE), 'utf8')))
    expect(asEver).toContain(SCRIPT_LINE)
    expect(withFile).toBe(asEver.replace(SCRIPT_LINE, SCRIPT_LINE_BESIDE))
    expect(handed.asked).toBe(1)
  })

  it('makes the folder of the page where it is not there yet, and lays all three in it', async () => {
    await appWith()
    const folder = await desk()
    expect((await line(folder, 'embed', DRAWING, '-o', 'shelf/glazes/firing.html', '--offline')).code).toBe(EXIT.ok)
    expect((await readdir(path.join(folder, 'shelf/glazes'))).sort()).toEqual(['firing.html', ...BOTH].sort())
  })

  it('on a disk that gives a file one name, lays both by a copy and leaves no file of its own behind', async () => {
    await appWith()
    const folder = await desk()
    disk.givesSecondNames = false
    expect((await offline(folder)).code).toBe(EXIT.ok)
    expect((await readdir(folder)).sort()).toEqual([DRAWING, PAGE, ...BOTH].sort())
    expect(await bytesAt(folder, VIEWER_FILE)).toEqual(KILN_VIEWER)
    expect(await bytesAt(folder, NOTICES_FILE)).toEqual(KILN_LICENCES)
  })
})

describe('embed --offline where the same files stand already', () => {
  it('the same line again writes neither of the two again, writes the page, and says which were left', async () => {
    await appWith()
    const folder = await desk()
    await offline(folder)
    expect(disk.secondNames).toEqual(BOTH)
    const page = await readFile(path.join(folder, PAGE), 'utf8')
    await writeFile(path.join(folder, PAGE), 'an older page')
    disk.secondNames = []
    const again = await offline(folder)
    expect(again.code).toBe(EXIT.ok)
    expect(disk.secondNames).toEqual([])
    expect(await readFile(path.join(folder, PAGE), 'utf8')).toBe(page)
    expect(again.out.split('\n').slice(1)).toEqual(BOTH.map((name) => `Left ${path.join(folder, name)} as it is: the same file is there already`))
    expect((await readdir(folder)).sort()).toEqual([DRAWING, PAGE, ...BOTH].sort())
  })

  it('one of the two there and the same: the other alone is written', async () => {
    await appWith()
    const folder = await desk({ [VIEWER_FILE]: KILN_VIEWER })
    expect((await offline(folder)).code).toBe(EXIT.ok)
    expect(disk.secondNames).toEqual([NOTICES_FILE])
    expect(await bytesAt(folder, NOTICES_FILE)).toEqual(KILN_LICENCES)
  })
})

/** The same length as the stand-in, and one other byte. */
const oneByteOff = (content: Uint8Array): Uint8Array => content.map((byte, index) => (index === 3 ? byte ^ 1 : byte))

describe('embed --offline where something else stands under a name', () => {
  const refusedWhole = async (folder: string, name: string): Promise<Ran> => {
    const before = await standing(folder)
    const ran = await offline(folder)
    expect([ran.code, ran.out]).toEqual([EXIT.refused, ''])
    expect(ran.err).toContain(path.join(folder, name))
    expect(ran.err).toMatch(/is there already and is not the (viewer|licences file of the viewer) of this copy of .*never writes over a file, so nothing was written: move it away, or give --out a page in another folder\./)
    expect(await standing(folder)).toEqual(before)
    expect(disk.secondNames).toEqual([])
    return ran
  }

  it.each(BOTH.flatMap((name) => [[name, 'other bytes', 'a file of my own'] as const, [name, 'other bytes of the same length', oneByteOff(KEPT[name])] as const]))('%s holds %s: exit 4, the folder as it was, no page', async (name, _what, content) => {
    await appWith()
    await refusedWhole(await desk({ [name]: content }), name)
  })

  it.each(BOTH.flatMap((name) => [[name, 'a file with the same bytes'] as const, [name, 'nothing'] as const, [name, 'a folder'] as const]))('%s is a link to %s: nothing is written through it', async (name, to) => {
    await appWith()
    const folder = await desk()
    const elsewhere = await folderOf(to === 'a file with the same bytes' ? { aim: KEPT[name] } : {})
    await symlink(to === 'a folder' ? elsewhere : path.join(elsewhere, 'aim'), path.join(folder, name))
    const there = await standing(elsewhere)
    await refusedWhole(folder, name)
    expect(await standing(elsewhere)).toEqual(there)
  })

  it.each(BOTH)('%s is a folder: exit 4', async (name) => {
    await appWith()
    const folder = await desk()
    await mkdir(path.join(folder, name))
    await refusedWhole(folder, name)
  })

  it.each(BOTH)('%s is a pipe that nobody writes to: exit 4, and the command ends', async (name) => {
    await appWith()
    const folder = await desk()
    execFileSync('mkfifo', [path.join(folder, name)])
    await refusedWhole(folder, name)
  })

  it('the drawing that is read bears the name of the viewer: it is never written over', async () => {
    await appWith()
    const folder = await folderOf({ [VIEWER_FILE]: KILN })
    const before = await standing(folder)
    const ran = await line(folder, 'embed', `./${VIEWER_FILE}`, '-o', PAGE, '--offline')
    expect(ran.code).not.toBe(EXIT.ok)
    expect(await standing(folder)).toEqual(before)
  })

  it('a link under the name of the page: refused before the first byte, with the sentence of every export', async () => {
    await appWith()
    const folder = await desk({ 'kept.html': 'kept' })
    await symlink(path.join(folder, 'kept.html'), path.join(folder, PAGE))
    const before = await standing(folder)
    const ran = await offline(folder)
    expect([ran.code, ran.out]).toEqual([EXIT.refused, ''])
    expect(ran.err).toContain('is a link to another place')
    expect(await standing(folder)).toEqual(before)
  })

  it('a folder under the name of the page: refused before the first byte', async () => {
    await appWith()
    const folder = await desk()
    await mkdir(path.join(folder, PAGE))
    const before = await standing(folder)
    expect((await offline(folder)).code).toBe(EXIT.refused)
    expect(await standing(folder)).toEqual(before)
  })
})

describe('embed --offline where the file of the page has more than one name', () => {
  it.each([...BOTH, 'kept.html'])('the page is a second name of %s: refused before the first byte, exit 4', async (other) => {
    await appWith()
    const folder = await desk({ [other]: KEPT[other] ?? 'kept' })
    await link(path.join(folder, other), path.join(folder, PAGE))
    const before = await standing(folder)
    const ran = await offline(folder)
    expect([ran.code, ran.out]).toEqual([EXIT.refused, ''])
    expect(ran.err).toContain(`${path.join(folder, PAGE)} is one file under more than one name, and a page is written into the file that is there, so nothing was written: give --out another name.`)
    expect(await standing(folder)).toEqual(before)
    expect((await lstat(path.join(folder, other))).nlink).toBe(2)
  })
})

describe('embed --offline with a page inside the built app of the copy', () => {
  const everythingIn = async (folder: string): Promise<string[]> => (await readdir(folder, { recursive: true })).sort()
  const refusedFor = (asked: string, app: AppCopy): string =>
    `The folder ${asked} is part of the built app of this copy of ${NAME.display} (${app.folder}), so nothing was written: choose a folder of your own for the page.`

  it.each([
    ['the folder of the viewer', BLOCK_CONTRACT],
    ['the built app itself', '.'],
    ['a folder under it that is not there yet', path.join('fresh', 'deeper')],
  ])('%s: exit 4, one sentence, and the app as it stood', async (_where, under) => {
    const app = await appWith()
    const folder = await desk()
    const before = await everythingIn(app.folder)
    const asked = path.join(app.folder, under)
    const ran = await line(folder, 'embed', DRAWING, '-o', path.join(asked, PAGE), '--offline')
    expect([ran.code, ran.out]).toEqual([EXIT.refused, ''])
    expect(ran.err).toContain(refusedFor(asked, app))
    expect(await everythingIn(app.folder)).toEqual(before)
  })

  it('a link that leads into it: refused by where the folder really is', async () => {
    const app = await appWith()
    const folder = await desk()
    await symlink(path.join(app.folder, BLOCK_CONTRACT), path.join(folder, 'shelf'))
    const before = await everythingIn(app.folder)
    const ran = await line(folder, 'embed', DRAWING, '-o', 'shelf/firing.html', '--offline')
    expect([ran.code, ran.out]).toEqual([EXIT.refused, ''])
    expect(ran.err).toContain(refusedFor(path.join(folder, 'shelf'), app))
    expect(await everythingIn(app.folder)).toEqual(before)
  })

  it('a folder beside the built app whose name begins as its name does takes the page', async () => {
    const app = await appWith()
    const folder = await desk()
    const beside = `${app.folder}-pages`
    expect((await line(folder, 'embed', DRAWING, '-o', path.join(beside, PAGE), '--offline')).code).toBe(EXIT.ok)
    expect((await readdir(beside)).sort()).toEqual([PAGE, ...BOTH].sort())
  })
})

describe('embed --offline where a file appears between the look and the write', () => {
  it.each([
    [VIEWER_FILE, [] as string[]],
    [NOTICES_FILE, [VIEWER_FILE]],
  ])('under %s: it is not written over, no page is written, and the sentence says what was written before', async (name, before) => {
    await appWith()
    const folder = await desk()
    disk.before = async (at) => {
      if (path.basename(at) === name) await writeFile(at, 'laid by another hand')
    }
    const ran = await offline(folder)
    expect([ran.code, ran.out]).toEqual([EXIT.refused, ''])
    expect(await readFile(path.join(folder, name), 'utf8')).toBe('laid by another hand')
    expect((await readdir(folder)).sort()).toEqual([DRAWING, name, ...before].sort())
    expect(ran.err).toContain(`${path.join(folder, name)} appeared while the files were being written`)
    expect(ran.err).toContain('The page was not written.')
    expect(ran.err).toContain(before.length === 0 ? 'No file was written before it.' : `Written before it, and still there: ${path.join(folder, VIEWER_FILE)}.`)
  })
})

describe('embed --offline looks at a name again once it is laid', () => {
  /** Puts the file of the run aside and lays a link to a file of another folder under its name, right before the name is given. */
  const linkUnderTheOwnName = async (name: string): Promise<string> => {
    const elsewhere = path.join(await folderOf({ 'elsewhere.js': 'of another place' }), 'elsewhere.js')
    disk.before = async (at, own) => {
      if (path.basename(at) !== name) return
      await rename(own, path.join(path.dirname(elsewhere), 'put-aside'))
      await symlink(elsewhere, own)
    }
    return elsewhere
  }
  const writtenBefore = (name: string): string[] => (name === NOTICES_FILE ? [VIEWER_FILE] : [])
  const LEFT = 'does not hold what this run wrote. Whatever stands under that name now was left as it is.'

  it.each(BOTH)('%s is a link then: exit 4, the link is left, no page is written and Wrote is said of nothing', async (name) => {
    await appWith()
    const folder = await desk()
    const elsewhere = await linkUnderTheOwnName(name)
    const ran = await offline(folder)
    expect([ran.code, ran.out]).toEqual([EXIT.refused, ''])
    expect(ran.err).not.toContain('Wrote')
    expect(ran.err).toContain(`${path.join(folder, name)} ${LEFT} The page was not written.`)
    const stands = await standing(folder)
    expect(Object.keys(stands).sort()).toEqual([DRAWING, name, ...writtenBefore(name)].sort())
    expect(stands[name]).toBe(`a link to ${elsewhere}`)
    expect(await readFile(elsewhere, 'utf8')).toBe('of another place')
  })

  it.each(BOTH)('%s is the file of this run with other bytes then: exit 4, the file is left under the name with those bytes and no page is written', async (name) => {
    await appWith()
    const folder = await desk()
    disk.before = async (at, own) => {
      if (path.basename(at) === name) await appendFile(own, 'and more')
    }
    const ran = await offline(folder)
    expect([ran.code, ran.out]).toEqual([EXIT.refused, ''])
    expect(ran.err).toContain(`${path.join(folder, name)} ${LEFT} The page was not written.`)
    expect((await readdir(folder)).sort()).toEqual([DRAWING, name, ...writtenBefore(name)].sort())
    expect(await bytesAt(folder, name)).toEqual(new Uint8Array(Buffer.concat([KEPT[name], Buffer.from('and more')])))
  })

  it.each(BOTH)('%s holds the file of another hand right after the look by device and number: exit 4, that file stands as it came and no page is written', async (name) => {
    await appWith()
    const folder = await desk()
    const theirs = path.join(await folderOf({ theirs: 'of another hand' }), 'theirs')
    disk.afterLook = async (at) => {
      if (path.basename(at) === name) await rename(theirs, at)
    }
    const ran = await offline(folder)
    expect([ran.code, ran.out]).toEqual([EXIT.refused, ''])
    expect(ran.err).toContain(`${path.join(folder, name)} ${LEFT} The page was not written.`)
    expect((await readdir(folder)).sort()).toEqual([DRAWING, name, ...writtenBefore(name)].sort())
    expect(await readFile(path.join(folder, name), 'utf8')).toBe('of another hand')
  })

  it('on a disk that gives a file one name, a copy of other bytes is refused the same way and left', async () => {
    await appWith()
    const folder = await desk()
    disk.givesSecondNames = false
    await linkUnderTheOwnName(VIEWER_FILE)
    const ran = await offline(folder)
    expect([ran.code, ran.out]).toEqual([EXIT.refused, ''])
    expect(ran.err).toContain(`${path.join(folder, VIEWER_FILE)} ${LEFT}`)
    expect(await standing(folder)).toEqual({ [DRAWING]: `bytes ${Buffer.from(KILN).toString('base64')}`, [VIEWER_FILE]: `bytes ${Buffer.from('of another place').toString('base64')}` })
  })
})

/** The names in a folder that end as the file of a run's own name does. */
const partsIn = async (folder: string): Promise<string[]> => (await readdir(folder)).filter((name) => name.endsWith('.part'))

/** A name of the form that a run gives its own file of the viewer. */
const partName = (): string => `.${VIEWER_FILE}.${randomUUID()}.part`

describe('embed --offline that is stopped while it lays a file', () => {
  const STOPS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const

  /** The listeners for a stop that the command laid for this run: those that did not stand before it. */
  const laidSince = (signal: (typeof STOPS)[number], stood: readonly unknown[]): ((signal: NodeJS.Signals) => void)[] => process.listeners(signal).filter((each) => !stood.includes(each))

  /** The stop as the command hears it: the listeners that it laid for this run, called here. No signal is sent. */
  const hearsAStop = (signal: (typeof STOPS)[number], stood: readonly unknown[]): void => laidSince(signal, stood).forEach((hears) => hears(signal))

  it.each(STOPS)('on %s takes off the file of its own name and no other, then ends as that stop ends a command', async (signal) => {
    await appWith()
    const kept = partName()
    const folder = await desk({ [kept]: 'of an earlier run' })
    const stood = process.listeners(signal)
    const ended = vi.spyOn(process, 'kill').mockImplementation(() => true)
    const seen: string[][] = []
    disk.before = async () => {
      if (seen.length > 0) return
      seen.push(await partsIn(folder))
      hearsAStop(signal, stood)
      seen.push(await partsIn(folder))
    }
    try {
      await offline(folder)
      expect(seen[0]).toHaveLength(2)
      expect(seen[1]).toEqual([kept])
      expect(ended.mock.calls).toEqual([[process.pid, signal]])
      expect(process.listeners(signal)).toEqual(stood)
      expect((await readdir(folder)).sort()).toEqual([kept, DRAWING].sort())
      expect(await readFile(path.join(folder, kept), 'utf8')).toBe('of an earlier run')
    } finally {
      ended.mockRestore()
    }
  })

  it('while the second file is laid, a stop takes off the file of that moment and leaves the first file whole', async () => {
    await appWith()
    const folder = await desk()
    const stood = process.listeners('SIGTERM')
    const ended = vi.spyOn(process, 'kill').mockImplementation(() => true)
    const seen: string[][] = []
    disk.before = async (at) => {
      if (path.basename(at) !== NOTICES_FILE) return
      seen.push(await partsIn(folder))
      hearsAStop('SIGTERM', stood)
      seen.push(await partsIn(folder))
    }
    try {
      await offline(folder)
      expect(seen.map((parts) => parts.length)).toEqual([1, 0])
      expect(seen[0][0]).toContain(NOTICES_FILE)
      expect(ended.mock.calls).toEqual([[process.pid, 'SIGTERM']])
      expect(await bytesAt(folder, VIEWER_FILE)).toEqual(KEPT[VIEWER_FILE])
    } finally {
      ended.mockRestore()
    }
  })

  it('listens for a stop with one listener from the first file to the page', async () => {
    await appWith()
    const folder = await desk()
    const stood = process.listeners('SIGINT')
    const listening: unknown[][] = []
    disk.before = async () => void listening.push(laidSince('SIGINT', stood))
    disk.beforeWrite = async (at) => {
      if (isThePage(at)) listening.push(laidSince('SIGINT', stood))
    }
    expect((await offline(folder)).code).toBe(EXIT.ok)
    expect(listening.map((those) => those.length)).toEqual([1, 1, 1])
    expect(new Set(listening.flat()).size).toBe(1)
  })

  it.each(STOPS)('on %s while the page is written ends as that stop ends a command, with both files whole and no file of its own name left', async (signal) => {
    await appWith()
    const folder = await desk()
    const stood = process.listeners(signal)
    const ended = vi.spyOn(process, 'kill').mockImplementation(() => true)
    disk.beforeWrite = async (at) => {
      if (isThePage(at)) hearsAStop(signal, stood)
    }
    try {
      await offline(folder)
      expect(ended.mock.calls).toEqual([[process.pid, signal]])
      expect(process.listeners(signal)).toEqual(stood)
      expect(await partsIn(folder)).toEqual([])
      for (const name of BOTH) expect(await bytesAt(folder, name)).toEqual(KEPT[name])
    } finally {
      ended.mockRestore()
    }
  })

  it('a run that is not stopped leaves no listener for a stop behind', async () => {
    await appWith()
    const before = STOPS.map((signal) => process.listenerCount(signal))
    expect((await offline(await desk())).code).toBe(EXIT.ok)
    expect(STOPS.map((signal) => process.listenerCount(signal))).toEqual(before)
  })
})

describe('embed --offline beside a file that an earlier run may have left unfinished', () => {
  /** The lines of the notes that name such a file. */
  const saidOfParts = (ran: Ran): string[] => ran.err.split('\n').filter((said) => said.includes('.part'))

  it('says in one line which file it is and that an earlier run may have left it, leaves it, and writes its three files', async () => {
    await appWith()
    const left = partName()
    const others = { 'glaze.part': 'mine', [`.${VIEWER_FILE}.part`]: 'mine too', [`.${VIEWER_FILE}.not-a-run.part`]: 'and this' }
    const folder = await desk({ [left]: 'half', ...others })
    const ran = await offline(folder)
    expect(ran.code).toBe(EXIT.ok)
    expect(saidOfParts(ran)).toEqual([
      `Note: an earlier run with --offline that was stopped may have left ${path.join(folder, left)} beside the page. This run leaves it there. If no other run is writing beside this page now, nothing needs it and you can remove it.`,
    ])
    expect((await readdir(folder)).sort()).toEqual([left, ...Object.keys(others), DRAWING, PAGE, ...BOTH].sort())
    expect(await readFile(path.join(folder, left), 'utf8')).toBe('half')
  })

  it('with --json it is the key partsLeft with the count of all in partsLeftCount, and neither key is there where no such file stands', async () => {
    await appWith()
    const left = partName()
    const folder = await desk({ [left]: 'half' })
    const ran = await offline(folder, '--json')
    expect([ran.code, ran.err]).toEqual([EXIT.ok, ''])
    const answer = JSON.parse(ran.out) as { partsLeft?: string[]; partsLeftCount?: number }
    expect([answer.partsLeft, answer.partsLeftCount]).toEqual([[path.join(folder, left)], 1])
    const clean = await offline(await desk(), '--json')
    expect(Object.keys(JSON.parse(clean.out) as object).filter((key) => key.startsWith('partsLeft'))).toEqual([])
  })

  it('names plain files alone: a link, a link that leads nowhere, a folder and a pipe of that form are not named, as a line or as a key, and stay as they are', async () => {
    await appWith()
    const folder = await desk()
    const elsewhere = path.join(await folderOf({ 'kept.txt': 'of another place' }), 'kept.txt')
    await symlink(elsewhere, path.join(folder, partName()))
    await symlink(path.join(folder, 'nowhere'), path.join(folder, partName()))
    await mkdir(path.join(folder, partName()))
    execFileSync('mkfifo', [path.join(folder, partName())])
    const before = await standing(folder)
    const ran = await offline(folder)
    expect([ran.code, saidOfParts(ran)]).toEqual([EXIT.ok, []])
    const again = await offline(folder, '--json')
    expect(Object.keys(JSON.parse(again.out) as object).filter((key) => key.startsWith('partsLeft'))).toEqual([])
    expect(await standing(folder)).toMatchObject(before)
    expect(await readFile(elsewhere, 'utf8')).toBe('of another place')
  })

  it(`names ${PARTS_NAMED} at the most, the first by their names, and counts the rest; with --json the list has the same bound beside the count of all`, async () => {
    await appWith()
    const parts = Array.from({ length: PARTS_NAMED + 3 }, () => partName()).sort()
    const folder = await desk(Object.fromEntries(parts.map((name) => [name, 'half'])))
    const named = parts.slice(0, PARTS_NAMED).map((name) => path.join(folder, name))
    expect(saidOfParts(await offline(folder))).toEqual([
      `Note: an earlier run with --offline that was stopped may have left ${named.join(', ')} and 3 more beside the page. This run leaves them there. If no other run is writing beside this page now, nothing needs them and you can remove them.`,
    ])
    const answer = JSON.parse((await offline(folder, '--json')).out) as { partsLeft?: string[]; partsLeftCount?: number }
    expect([answer.partsLeft, answer.partsLeftCount]).toEqual([named, PARTS_NAMED + 3])
    expect(await partsIn(folder)).toHaveLength(PARTS_NAMED + 3)
  })
})

describe('embed --offline into a folder that cannot be written', () => {
  it.skipIf(process.getuid?.() === 0)('says so in one sentence with the folder, writes nothing, and ends as a page of -o alone does there', async () => {
    await appWith()
    const folder = await desk()
    const shut = path.join(folder, 'shut')
    await mkdir(shut)
    await chmod(shut, 0o555)
    try {
      const alone = await line(folder, 'embed', DRAWING, '-o', 'shut/firing.html')
      const ran = await line(folder, 'embed', DRAWING, '-o', 'shut/firing.html', '--offline')
      expect([ran.code, ran.out]).toEqual([alone.code, ''])
      expect(ran.code).toBe(EXIT.failed)
      expect(ran.err).toContain(`The folder ${shut} cannot be written to, so nothing was written: give --out a page in a folder that can.`)
      expect(await readdir(shut)).toEqual([])
    } finally {
      await chmod(shut, 0o755)
    }
  })
})

describe('embed --offline from a copy of the app that holds no viewer to hand out', () => {
  const pastTheBound = (name: string): Uint8Array => new Uint8Array(BESIDE_THE_PAGE.find((file) => file.name === name)!.most + 1).fill(47)

  const refusedBeforeAnything = async (words: string, kind: Installed = 'source'): Promise<void> => {
    handed.app = { ...handed.app!, kind }
    const folder = await desk()
    const before = await standing(folder)
    const ran = await line(folder, 'embed', DRAWING, '-o', 'shelf/firing.html', '--offline')
    expect([ran.code, ran.out]).toEqual([EXIT.unavailable, ''])
    expect(ran.err).toContain(words)
    expect(ran.err).toContain('so nothing was written.')
    expect(ran.err).toContain(makeWhole(kind))
    expect(await standing(folder)).toEqual(before)
  }

  it('never built: exit 5 before anything is written, a folder too, and the way out by how the copy came here', async () => {
    await appWith({})
    await refusedBeforeAnything(`the viewer is not there (${keptAt(handed.app!, VIEWER_FILE)})`)
    expect(makeWhole('source')).toBe('Build it with: npm run build')
    await refusedBeforeAnything('the viewer is not there', 'release')
    expect(makeWhole('release')).toBe('Unpack the release again: a file of it is missing.')
    for (const kind of ['global', 'local', 'npx', 'other'] as const) {
      await refusedBeforeAnything('the viewer is not there', kind)
      expect(makeWhole(kind)).toBe(A_FILE_IS_MISSING)
      expect(makeWhole(kind)).not.toContain('build')
    }
  })

  it('no folder of the built app at all', async () => {
    handed.app = { folder: path.join(await folderOf(), 'never-made'), kind: 'source', ownRoot: true }
    await refusedBeforeAnything('the viewer is not there')
  })

  it('the viewer without its licences', async () => {
    await appWith({ [VIEWER_FILE]: KILN_VIEWER })
    await refusedBeforeAnything(`the licences file of the viewer is not there (${keptAt(handed.app!, NOTICES_FILE)})`)
  })

  it.each(BOTH)('%s empty', async (name) => {
    await appWith({ ...KEPT, [name]: '' })
    await refusedBeforeAnything('is empty')
  })

  it.each(BOTH)('%s one byte past its bound', async (name) => {
    await appWith({ ...KEPT, [name]: pastTheBound(name) })
    await refusedBeforeAnything(`is larger than ${bytes(BESIDE_THE_PAGE.find((file) => file.name === name)!.most)}`)
  })

  it.each(BOTH)('a link in the place of %s, to a file with the right bytes', async (name) => {
    const app = await appWith({ ...KEPT, aim: KEPT[name] })
    await rm(keptAt(app, name))
    await symlink(keptAt(app, 'aim'), keptAt(app, name))
    await refusedBeforeAnything('is not a plain file')
  })

  it('a folder in the place of the viewer', async () => {
    const app = await appWith({ [NOTICES_FILE]: KILN_LICENCES })
    await mkdir(keptAt(app, VIEWER_FILE))
    await refusedBeforeAnything('is not a plain file')
  })

  it('the bound of the viewer stands at or over the budget of the build, and the bound of the licences over what the build writes', () => {
    const [viewer, licences] = BESIDE_THE_PAGE
    expect([viewer.name, licences.name]).toEqual(BOTH)
    expect(viewer.most).toBeGreaterThanOrEqual(VIEWER_BUDGET.written)
    expect(licences.most).toBeGreaterThanOrEqual(1024 * 1024)
  })

  it('looks where the build writes: the folder of the contract in the built app of this copy', async () => {
    expect(thisCopy().folder).toBe(appDir())
    expect(path.relative(path.dirname(appDir()), keptAt(thisCopy(), VIEWER_FILE)).split(path.sep)).toEqual(['dist', BLOCK_CONTRACT, VIEWER_FILE])
    const build = await readFile(path.join(import.meta.dirname, '../../scripts/build-viewer.mjs'), 'utf8')
    expect(build).toContain('const FOLDER = `dist/${BLOCK_CONTRACT}`')
    expect(build).toContain('writeFileSync(resolve(into, VIEWER_FILE), viewer)')
    expect(build).toContain('writeFileSync(resolve(into, NOTICES_FILE), notices)')
  })
})

describe('embed --offline from a copy whose own folder does not say the app', () => {
  it.each(['source', 'release', 'global'] as const)('exit 5 before anything is written, with how a copy with a missing file is made whole, whatever the folder above is (%s)', async (kind) => {
    handed.app = { ...(await appWith(KEPT, kind)), ownRoot: false }
    const folder = await desk()
    const before = await standing(folder)
    const ran = await offline(folder)
    expect([ran.code, ran.out]).toEqual([EXIT.unavailable, ''])
    expect(ran.err).toContain(`--offline writes the viewer of this copy of ${NAME.display} beside the page, and the folder of this copy holds no package.json of ${NAME.display}, so nothing was written. ${A_FILE_IS_MISSING}`)
    expect(await standing(folder)).toEqual(before)
  })

  it('the copy that these rows run from is its own', () => {
    expect(thisCopy().ownRoot).toBe(true)
  })

  it.each([
    ['a built copy, its code one folder under a root that says the app', true, true, 'dist-server'],
    ['the sources, this file two folders under such a root', true, true, path.join('cli', 'commands')],
    ['a root that says nothing', false, false, 'dist-server'],
    ['a folder that says the app right above a copy', false, true, path.join('copy', 'dist-server')],
    ['a folder that says the app further above a copy', false, true, path.join('stall', 'copy', 'dist-server')],
  ])('%s: its own %s', async (_what, own, says, code) => {
    const root = await folderOf(says ? { 'package.json': JSON.stringify({ name: NAME.command }) } : {})
    expect(rootIsTheCopysOwn(root, path.join(root, code))).toBe(own)
  })
})

describe('embed --offline as a line that is typed wrong', () => {
  it.each([
    ['without -o', ['--offline']],
    ['with --head', ['-o', PAGE, '--offline', '--head']],
    ['with --body', ['-o', PAGE, '--offline', '--body']],
    ['with --body and no -o', ['--offline', '--body']],
  ])('%s: a refusal of usage before anything is read', async (_how, args) => {
    const folder = await folderOf()
    const ran = await line(folder, 'embed', 'a-drawing-that-is-not-there', ...args)
    expect([ran.code, ran.out]).toEqual([EXIT.usage, ''])
    expect(ran.err).toContain('--offline writes the viewer beside the page that --out writes, so it goes with --out <file.html> and with neither --head nor --body.')
    expect(handed.asked).toBe(0)
    expect(await readdir(folder)).toEqual([])
  })

  it('takes no value', async () => {
    const folder = await desk()
    expect((await line(folder, 'embed', DRAWING, '-o', PAGE, '--offline=yes')).code).toBe(EXIT.usage)
    expect((await readdir(folder)).sort()).toEqual([DRAWING])
  })
})

describe('embed --offline with --json', () => {
  const answered = async (folder: string, ...more: string[]): Promise<Record<string, unknown>> => JSON.parse((await line(folder, 'embed', DRAWING, '-o', PAGE, '--json', ...more)).out) as Record<string, unknown>

  it('has one more key, beside, right after out: the two files with where they stand, their bytes and whether they were written', async () => {
    await appWith()
    const folder = await desk({ [NOTICES_FILE]: KILN_LICENCES })
    const [asEver, withFiles] = [await answered(folder), await answered(folder, '--offline')]
    const keys = Object.keys(withFiles)
    expect(keys.filter((key) => key !== 'beside')).toEqual(Object.keys(asEver))
    expect(keys.indexOf('beside')).toBe(keys.indexOf('out') + 1)
    expect(withFiles.beside).toEqual([
      { file: VIEWER_FILE, out: path.join(folder, VIEWER_FILE), bytes: KILN_VIEWER.byteLength, written: true },
      { file: NOTICES_FILE, out: path.join(folder, NOTICES_FILE), bytes: KILN_LICENCES.byteLength, written: false },
    ])
  })

  it('script is the name of the file, head its line, and block the body, a line break and that head, as the page holds it', async () => {
    await appWith()
    const folder = await desk()
    const [asEver, withFiles] = [await answered(folder), await answered(folder, '--offline')]
    expect([asEver.script, asEver.head]).toEqual([VIEWER_ADDRESS, SCRIPT_LINE])
    expect([withFiles.script, withFiles.head]).toEqual([VIEWER_FILE, SCRIPT_LINE_BESIDE])
    expect(withFiles.body).toBe(asEver.body)
    expect(withFiles.block).toBe(`${String(withFiles.body)}\n${SCRIPT_LINE_BESIDE}`)
    expect(await readFile(path.join(folder, PAGE), 'utf8')).toContain(String(withFiles.block))
  })
})

describe('embed --offline while the viewer is not published', () => {
  it('says no note of it, as a line and as a key: the page asks no address', async () => {
    await appWith()
    handed.published = false
    const folder = await desk()
    expect((await line(folder, 'embed', DRAWING, '-o', PAGE)).err).toContain(BLOCK_SAID.notYet)
    expect((await offline(folder)).err).toBe('')
    const answer = JSON.parse((await offline(folder, '--json')).out) as Record<string, unknown>
    expect(Object.keys(answer)).not.toContain('notPublished')
  })
})

describe('what is said of --offline', () => {
  const embed = COMMANDS.find((command) => command.name === 'embed')!
  const help = (): string => commandHelp(embed).replace(/\s+/g, ' ')
  const page = async (file: string): Promise<string> => (await readFile(path.join(import.meta.dirname, '../..', file), 'utf8')).replace(/\s+/g, ' ')

  it('the help has its row: with -o, the two names, neither written over, what becomes of the page, and that it alone needs the built viewer', () => {
    expect(help()).toContain(`--offline with -o: also write the viewer (${VIEWER_FILE}) and its licences (${NOTICES_FILE}) beside the page.`)
    expect(help()).toContain('A file that is already there under either name is left if it is the same and refused (exit 4) if it is not, and then no page is written either: neither of the two is ever written over.')
    expect(help()).toContain('The page itself is replaced as -o always replaces it, but not with this option where it is a hard link to another file or its folder is inside the built app (exit 4). A stop of the command takes its unfinished file off first.')
    expect(help()).not.toContain('nothing is ever written over')
    expect(help()).toContain(`This option alone needs the built viewer of this copy of ${NAME.display} (exit 5 without it)`)
    expect(help()).not.toMatch(/\d\s?MB of|megabytes/)
  })

  it('the help and the page of the commands say that such a page loads nothing over the network, and show one line with the option', async () => {
    const said = 'A page written with --offline has the viewer beside it and loads nothing over the network.'
    const line = `${NAME.command} embed checkout -o report/checkout.html --offline`
    for (const text of [help(), await page('docs/cli.md')]) {
      expect(text).toContain(said)
      expect(text).toContain(line)
    }
    expect(help()).toContain('A diagram file alone is enough: no server, no built app and no browser.')
    expect(await page('docs/cli.md')).toContain('This option alone needs the built viewer of your copy')
    expect(await page('docs/cli.md')).toContain('Neither of those two files is ever written over. The page itself is replaced, as `-o` always does.')
    expect(await page('docs/cli.md')).not.toContain('Nothing is ever written over')
  })

  it('the page of the commands names the key beside, and the pages of the skill name the option', async () => {
    expect(await page('docs/cli.md')).toMatch(/modelsOutside, out, beside, partsLeft, partsLeftCount, notPublished/)
    expect(await page('docs/cli.md')).toContain(`\`partsLeft\` is the paths of up to ${PARTS_NAMED} files there`)
    expect(help()).toContain(`partsLeft is up to ${PARTS_NAMED} files there that an earlier run may have left unfinished and partsLeftCount how many there are, only where there is one`)
    expect(await page('skills/superglass/run-and-commands.md')).toMatch(/`embed <diagram> [^`]*\[--offline\]\]`/)
    expect(await page('skills/superglass/embed.md')).toContain('--offline')
  })
})

describe('the file that lays the viewer beside a page', () => {
  it('reads of the embed only the folder of the block, and names no client, no server and no browser', () => {
    const imports = importsOf('cli/commands/viewerBesidePage.ts').map(({ from }) => from)
    expect(imports.filter((from) => from.includes('/embed/') && !from.startsWith('../../src/embed/block/'))).toEqual([])
    expect(imports.filter((from) => /(^|\/)(client|render|browser|playwright[^/]*)$|\/server(\/|$)|^node:(http|https|net|child_process)$/.test(from))).toEqual([])
  })
})
