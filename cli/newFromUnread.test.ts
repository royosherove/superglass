import { mkdir, mkdtemp, open, readdir, rm, symlink, truncate, writeFile } from 'node:fs/promises'
import type { FileHandle } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MockInstance } from 'vitest'
import { TELL_BYTES } from '../src/drop/tell'
import { largestOf, readsSaid } from '../src/import/door'
import { BLANKS, compound, DIAGRAMS, DIAGRAMS_UNDER_UNREAD, LINKS_TO_UNREAD, UNREAD, UNREAD_ENDINGS, unreadSays, wayOf, whyOf, zipped } from '../src/import/testing/unread'
import { NAME } from '../src/name.mjs'
import { EXIT } from './errors'
import type { Io } from './io'
import { pathSaid } from './pathSaid'
import { run } from './run'

/**
 * `superglass new --from <file>` of a file that is told and never read: an old Visio file, a file of Lucid. The
 * command says what the file is and makes nothing, and it reads the head of the file and no byte more: every
 * read of an open file is counted.
 */

const folders: string[] = []
/** Every way that an open file hands out bytes. */
let reads: Array<MockInstance>

beforeAll(async () => {
  const handle = await open(await fileOf('x', 'any.txt'))
  const every = Object.getPrototypeOf(handle) as FileHandle
  await handle.close()
  reads = [vi.spyOn(every, 'read'), vi.spyOn(every, 'readFile'), vi.spyOn(every, 'createReadStream')]
})

beforeEach(() => {
  for (const read of reads) read.mockClear()
})

afterAll(async () => {
  for (const read of reads) read.mockRestore()
  for (const folder of folders) await rm(folder, { recursive: true, force: true })
})

/** A file in a folder of its own, with the bytes that its row wrote. */
async function fileOf(bytes: string | Uint8Array, name: string): Promise<string> {
  const folder = await mkdtemp(path.join(tmpdir(), 'new-from-unread-'))
  folders.push(folder)
  const file = path.join(folder, name)
  await writeFile(file, bytes)
  return file
}

/** Each read of an open file since the row began: how many bytes it asked for and from where; a read of a whole file as it is named. */
const asked = (): unknown[] => [...reads[0].mock.calls.map(([, , length, position]) => [length, position]), ...reads[1].mock.calls.map(() => 'the whole file'), ...reads[2].mock.calls.map(() => 'a stream')]
const HEAD_ALONE = [[TELL_BYTES, 0]]

/** `new --from <the file>` into a workspace folder beside the file: its exit code and its one sentence. Nothing is printed on standard output and the folder holds what it held. */
async function refused(file: string, option: '--from' | '--from-drawio' = '--from'): Promise<[number, string]> {
  const out: string[] = []
  const err: string[] = []
  const cwd = path.dirname(file)
  const before = (await readdir(cwd, { recursive: true })).sort()
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => {}, readStdin: async () => '', env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' }, cwd, home: cwd }
  const exit = await run(['new', option, path.basename(file), '--dir', path.join(cwd, 'workspace')], io)
  expect(out.join('\n')).toBe('')
  expect((await readdir(cwd, { recursive: true })).sort()).toEqual(before)
  return [exit, err.join('\n')]
}

const sentence = (words: string): string => `${NAME.command}: ${words}`
const notAFile = (name: string): string => sentence(`“${name}” is not a file that ${NAME.display} makes a diagram from, so nothing was made: ${NAME.display} reads ${readsSaid()}.`)

describe('superglass new --from: a file that is told and never read', () => {
  it.each(UNREAD)('"$name" is said what it is, nothing is made, and only its head is read (exit 4)', async ({ name, bytes, why, way }) => {
    expect(await refused(await fileOf(bytes, name))).toEqual([EXIT.refused, sentence(unreadSays(name, why, 'made', way))])
    expect(asked()).toEqual(HEAD_ALONE)
  })

  it('a .docx that is named .lucid is said as a Lucid import file from its head alone', async () => {
    const [, err] = await refused(await fileOf(zipped('[Content_Types].xml', 4096), 'letter.lucid'))
    expect(err).toBe(sentence(unreadSays('letter.lucid', `is a Lucid import file, which ${NAME.display} does not open`, 'made', 'copy the diagram in Lucidchart, paste it into draw.io, save it there as a .drawio file and open that')))
    expect(asked()).toEqual(HEAD_ALONE)
  })

  it.each(['old.doc', 'sheet.xls', 'plan.vsdx'])('a compound file named "%s" is no file that the command reads, as before', async (name) => {
    expect(await refused(await fileOf(compound(), name))).toEqual([EXIT.refused, notAFile(name)])
  })

  it('an empty file and a text under such a name are no file that the command reads', async () => {
    expect(await refused(await fileOf('', 'plan.vsd'))).toEqual([EXIT.refused, notAFile('plan.vsd')])
    expect(await refused(await fileOf('a plan', 'plan.lucid'))).toEqual([EXIT.refused, notAFile('plan.lucid')])
    expect(await refused(await fileOf('a plan', 'plan.vsdx'))).toEqual([EXIT.refused, notAFile('plan.vsdx')])
  })

  it.each(UNREAD)('"$name" as large as the largest file that is read is told by its head alone, and so is one that is a byte larger', async ({ name, bytes, why, way }) => {
    const largest = largestOf()
    const file = await fileOf(bytes, name)
    await truncate(file, largest.fileBytes)
    expect(await refused(file)).toEqual([EXIT.refused, sentence(unreadSays(name, why, 'made', way))])
    expect(asked()).toEqual(HEAD_ALONE)
    for (const read of reads) read.mockClear()
    await truncate(file, largest.fileBytes + 1)
    expect(await refused(file)).toEqual([EXIT.refused, sentence(unreadSays(name, why, 'made', way))])
    expect(asked()).toEqual(HEAD_ALONE)
  })

  it('a name as long as a folder takes is said in a sentence of a few hundred characters', async () => {
    const [exit, err] = await refused(await fileOf(compound(), `${'a'.repeat(240)}.vsd`))
    expect(exit).toBe(EXIT.refused)
    expect(err.length).toBeLessThan(400)
    expect(err.endsWith(`” is in Visio's old file format, which ${NAME.display} does not open, so nothing was made.`)).toBe(true)
  })

  it.each([
    { ending: '.lucid', bytes: zipped(), most: 253 },
    { ending: '.laf', bytes: compound(), most: 248 },
  ])('a name of 240 letters that ends $ending is said in $most characters at the most, and the sentence ends in the way that works', async ({ ending, bytes, most }) => {
    const [exit, err] = await refused(await fileOf(bytes, `${'a'.repeat(240)}${ending}`))
    expect(exit).toBe(EXIT.refused)
    expect(err.endsWith(`, so nothing was made: ${wayOf('lucidImport')}.`)).toBe(true)
    expect(err.length).toBeLessThanOrEqual(most)
  })
})

/** A link in a folder of its own to a file in another folder of its own. */
async function linkOf(link: string, to: string, bytes: Uint8Array): Promise<string> {
  const target = await fileOf(bytes, to)
  const folder = await mkdtemp(path.join(tmpdir(), 'new-from-unread-link-'))
  folders.push(folder)
  await symlink(target, path.join(folder, link))
  return path.join(folder, link)
}

/** How many folders stand between two folder links of a deep file, and how long the name of each is: a path of so many stays short enough to hand to any system. */
const DEEP = { folders: 4, letters: 200, links: 7 }

/**
 * A link in a folder of its own to a file whose real path is longer than a system says back. The file stands
 * under folders that are reached through folder links, so that every path that is handed stays short. The folders
 * are taken away from the deepest on, each through the link that leads to it.
 */
async function linkToDeep(link: string, to: string, bytes: Uint8Array): Promise<string> {
  const top = await mkdtemp(path.join(tmpdir(), 'new-from-unread-deep-'))
  const under = new Array<string>(DEEP.folders).fill('d'.repeat(DEEP.letters))
  const fromTheDeepest: string[] = []
  let at = top
  for (let through = 0; through < DEEP.links; through++) {
    await mkdir(path.join(at, ...under), { recursive: true })
    fromTheDeepest.unshift(path.join(at, under[0]))
    await symlink(path.join(at, ...under), path.join(top, `through-${through}`))
    at = path.join(top, `through-${through}`)
  }
  folders.push(...fromTheDeepest, top)
  await writeFile(path.join(at, to), bytes)
  const folder = await mkdtemp(path.join(tmpdir(), 'new-from-unread-link-'))
  folders.push(folder)
  await symlink(path.join(at, to), path.join(folder, link))
  return path.join(folder, link)
}

const MERMAID = new TextEncoder().encode(DIAGRAMS[0].text)
const noFileAt = (file: string): [number, string] => [EXIT.notFound, sentence(`There is no file at ${pathSaid(file)}. No diagram was made.`)]

describe('superglass new --from: under the ending of a file that is never read no diagram is made', () => {
  it.each(DIAGRAMS_UNDER_UNREAD)('a $format diagram named "$name" is refused, and only its head is read (exit 4)', async ({ name, text }) => {
    expect(await refused(await fileOf(text, name))).toEqual([EXIT.refused, notAFile(name)])
    expect(asked()).toEqual(HEAD_ALONE)
  })

  it.each(LINKS_TO_UNREAD)('the link "$link" to "$to" makes nothing, and only the head is read (exit 4)', async ({ link, to, bytes, word }) => {
    expect(await refused(await linkOf(link, to, bytes))).toEqual([EXIT.refused, word === undefined ? notAFile(link) : sentence(unreadSays(link, whyOf(word), 'made', wayOf(word)))])
    expect(asked()).toEqual(HEAD_ALONE)
  })

  it.each(BLANKS)('the link "plan.mmd" to a Mermaid file whose name ends in .vsd and $point makes nothing, and only the head is read (exit 4)', async ({ mark }) => {
    expect(await refused(await linkOf('plan.mmd', `chart.vsd${mark}`, MERMAID))).toEqual([EXIT.refused, notAFile('plan.mmd')])
    expect(asked()).toEqual(HEAD_ALONE)
  })

  it.each(BLANKS)('a Mermaid file whose own name ends in .vsd and $point makes nothing, and only its head is read (exit 4)', async ({ mark }) => {
    const [exit, err] = await refused(await fileOf(MERMAID, `plan.vsd${mark}`))
    expect([exit, err.includes(`is not a file that ${NAME.display} makes a diagram from, so nothing was made`)]).toEqual([EXIT.refused, true])
    expect(asked()).toEqual(HEAD_ALONE)
  })

  it('a link to a file whose real path cannot be read is refused as a path where no file is, and no byte is read (exit 3)', async () => {
    for (const [link, to] of [['plan.mmd', 'chart.vsd'], ['fine.mmd', 'chart.mmd']]) {
      const file = await linkToDeep(link, to, MERMAID)
      expect(await refused(file)).toEqual(noFileAt(file))
    }
    expect(asked()).toEqual([])
  })

  it.each(UNREAD)('"$name" of 10 MB is told by one read of its head', async ({ name, bytes, why, way }) => {
    const file = await fileOf(bytes, name)
    await truncate(file, 10 * 1024 * 1024)
    expect(await refused(file)).toEqual([EXIT.refused, sentence(unreadSays(name, why, 'made', way))])
    expect(asked()).toEqual(HEAD_ALONE)
  })
})

describe('superglass new --from-drawio: under the ending of a file that is never read no diagram is made', () => {
  const DRAWIO = DIAGRAMS.find((one) => one.format === 'draw.io')!.text

  it.each(UNREAD_ENDINGS)('a draw.io file named "plan%s" is refused, and no byte of it is read (exit 4)', async (ending) => {
    expect(await refused(await fileOf(DRAWIO, `plan${ending}`), '--from-drawio')).toEqual([EXIT.refused, notAFile(`plan${ending}`)])
    expect(asked()).toEqual([])
  })

  it.each(UNREAD)('"$name" is refused without a word of what it is, and no byte of it is read (exit 4)', async ({ name, bytes }) => {
    expect(await refused(await fileOf(bytes, name), '--from-drawio')).toEqual([EXIT.refused, notAFile(name)])
    expect(asked()).toEqual([])
  })

  it.each(BLANKS)('a link that ends .drawio to a draw.io file whose name ends in .vsd and $point is refused, and no byte of it is read (exit 4)', async ({ mark }) => {
    expect(await refused(await linkOf('plan.drawio', `chart.vsd${mark}`, new TextEncoder().encode(DRAWIO)), '--from-drawio')).toEqual([EXIT.refused, notAFile('plan.drawio')])
    expect(asked()).toEqual([])
  })

  it('a link that ends .drawio to a file whose real path cannot be read is refused as a path where no file is, and no byte is read (exit 3)', async () => {
    const file = await linkToDeep('plan.drawio', 'chart.vsd', new TextEncoder().encode(DRAWIO))
    expect(await refused(file, '--from-drawio')).toEqual(noFileAt(file))
    expect(asked()).toEqual([])
  })

  it.each(['--from', '--from-drawio'] as const)('%s of a path under such an ending where no file is, and of a folder there, says so and reads nothing (exit 3)', async (option) => {
    const folder = await fileOf('x', 'any.txt').then(path.dirname)
    expect(await refused(path.join(folder, 'gone.vsd'), option)).toEqual(noFileAt(path.join(folder, 'gone.vsd')))
    await mkdir(path.join(folder, 'kept.vsd'))
    expect(await refused(path.join(folder, 'kept.vsd'), option)).toEqual([EXIT.notFound, sentence(`${pathSaid(path.join(folder, 'kept.vsd'))} is a folder, not a file. No diagram was made.`)])
    expect(asked()).toEqual([])
  })

  it('a link that ends .drawio to a draw.io file that ends .vsd is refused, and no byte of it is read (exit 4)', async () => {
    expect(await refused(await linkOf('plan.drawio', 'chart.vsd', new TextEncoder().encode(DRAWIO)), '--from-drawio')).toEqual([EXIT.refused, notAFile('plan.drawio')])
    expect(asked()).toEqual([])
  })
})
