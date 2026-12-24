import { mkdir, mkdtemp, open, rm, symlink, truncate, writeFile } from 'node:fs/promises'
import type { FileHandle } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MockInstance } from 'vitest'
import { TELL_BYTES } from '../src/drop/tell'
import { endsSaid, largestOf, readsSaid } from '../src/import/door'
import { BLANKS, compound, DIAGRAMS, DIAGRAMS_UNDER_UNREAD, LINKS_TO_UNREAD, UNREAD, unreadSays, wayOf, whyOf, zipped } from '../src/import/testing/unread'
import { NAME } from '../src/name.mjs'
import { fileSource, FROM_FILE } from './server'

/**
 * "fromFile" of `create_diagram`, of a file that is told and never read: an old Visio file, a file of Lucid. An
 * agent may name a path that ends as such a file does; the tool says what the file is and makes nothing, and it
 * reads the head of the file and no byte more: every read of an open file is counted.
 */

let dir: string
/** Every way that an open file hands out bytes. */
let reads: Array<MockInstance>

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'mcp-from-file-unread-'))
  const handle = await open(await written('any.txt', 'x'))
  const every = Object.getPrototypeOf(handle) as FileHandle
  await handle.close()
  reads = [vi.spyOn(every, 'read'), vi.spyOn(every, 'readFile'), vi.spyOn(every, 'createReadStream')]
})

beforeEach(() => {
  for (const read of reads) read.mockClear()
})

afterAll(async () => {
  for (const read of reads) read.mockRestore()
  await rm(dir, { recursive: true, force: true })
})

/** Writes a file into the workspace of the rows and returns its whole path. */
async function written(name: string, bytes: string | Uint8Array): Promise<string> {
  const where = path.join(dir, name)
  await writeFile(where, bytes)
  return where
}

/** What the tool refuses a file with, under the lists of the app. */
const refusedBy = (file: string): Promise<string> => fileSource(dir, file, dir).then(
  () => 'made',
  (error: Error) => error.message,
)

/** Each read of an open file since the row began: how many bytes it asked for and from where; a read of a whole file as it is named. */
const asked = (): unknown[] => [...reads[0].mock.calls.map(([, , length, position]) => [length, position]), ...reads[1].mock.calls.map(() => 'the whole file'), ...reads[2].mock.calls.map(() => 'a stream')]
const HEAD_ALONE = [[TELL_BYTES, 0]]

describe('"fromFile": a file that is told and never read', () => {
  it.each(UNREAD)('"$name" is said what it is in one sentence, nothing is made, and only its head is read', async ({ name, bytes, why, way }) => {
    expect(await refusedBy(await written(name, bytes))).toBe(unreadSays(name, why, 'made', way))
    expect(asked()).toEqual(HEAD_ALONE)
  })

  it('says that a path may end as such a file does, after the endings of the formats that are read', () => {
    expect(FROM_FILE.ending()).toBe(`The file of "fromFile" must end in ${endsSaid()}.`)
    expect(endsSaid().endsWith(', .vsdx, .vsdm, .vstx, .vstm, .vsd, .vst, .vss, .vdx, .lucid or .laf')).toBe(true)
    expect(FROM_FILE.key).toContain(`The path must end in ${endsSaid()};`)
  })

  it('a .docx that is named .lucid is said as a Lucid import file from its head alone', async () => {
    expect(await refusedBy(await written('letter.lucid', zipped('[Content_Types].xml', 4096)))).toBe(unreadSays('letter.lucid', `is a Lucid import file, which ${NAME.display} does not open`, 'made', 'copy the diagram in Lucidchart, paste it into draw.io, save it there as a .drawio file and open that'))
    expect(asked()).toEqual(HEAD_ALONE)
  })

  it.each(['old.doc', 'sheet.xls', 'plan.vssx'])('a compound file named "%s" is refused by the end of its path, as before, and no byte of it is read', async (name) => {
    expect(await refusedBy(await written(name, compound()))).toBe(FROM_FILE.ending())
    expect(asked()).toEqual([])
  })

  it('an empty file and a text under such a name are said as a file that no diagram is made from, and the sentence names no such ending', async () => {
    for (const [name, text] of [['empty.vsd', ''], ['words.lucid', 'a plan'], ['words.vdx', 'a plan'], ['words.vsdx', 'a plan'], ['old.vstx', compound()]] as const) {
      const refused = await refusedBy(await written(name, text))
      expect(refused.startsWith(`“${name}” is not a file that ${NAME.display} makes a diagram from, so nothing was made: ${NAME.display} reads draw.io files (.drawio, .dio), `)).toBe(true)
      for (const ending of ['.vst', '.vsd', '.vdx', '.lucid', '.laf']) expect(refused.replace(name, '')).not.toContain(ending)
    }
  })

  it.each(UNREAD)('"$name" as large as the largest file that is read is told by its head alone, and so is one that is a byte larger', async ({ name, bytes, why, way }) => {
    const largest = largestOf()
    const file = await written(`large-${name}`, bytes)
    await truncate(file, largest.fileBytes)
    expect(await refusedBy(file)).toBe(unreadSays(`large-${name}`, why, 'made', way))
    expect(asked()).toEqual(HEAD_ALONE)
    for (const read of reads) read.mockClear()
    await truncate(file, largest.fileBytes + 1)
    expect(await refusedBy(file)).toBe(unreadSays(`large-${name}`, why, 'made', way))
    expect(asked()).toEqual(HEAD_ALONE)
  })

  it('a path of a megabyte that ends .vsd is said in a sentence of a few hundred characters', async () => {
    expect((await refusedBy(`${'a'.repeat(1024 * 1024)}.vsd`)).length).toBeLessThan(1000)
  })
})

/** The refusal of a file whose head tells none of them: by what is read, with no word about its bytes. */
const notAFile = (name: string): string => `“${name}” is not a file that ${NAME.display} makes a diagram from, so nothing was made: ${NAME.display} reads ${readsSaid()}.`

/** A link in a folder of its own, in the workspace of the rows, to a file in another folder of its own. */
async function linked(row: number, link: string, to: string, bytes: Uint8Array): Promise<string> {
  const [from, target] = [path.join(dir, `link-${row}`), path.join(dir, `file-${row}`)]
  await mkdir(from)
  await mkdir(target)
  await writeFile(path.join(target, to), bytes)
  await symlink(path.join(target, to), path.join(from, link))
  return path.join(from, link)
}

describe('"fromFile": under the ending of a file that is never read no diagram is made', () => {
  it.each(DIAGRAMS_UNDER_UNREAD)('a $format diagram named "$name" is refused, and only its head is read', async ({ name, text }) => {
    expect(await refusedBy(await written(name, text))).toBe(notAFile(name))
    expect(asked()).toEqual(HEAD_ALONE)
  })

  it.each(LINKS_TO_UNREAD.map((one, row) => ({ ...one, row })))('the link "$link" to "$to" makes nothing, and only the head is read', async ({ row, link, to, bytes, word }) => {
    expect(await refusedBy(await linked(row, link, to, bytes))).toBe(word === undefined ? notAFile(link) : unreadSays(link, whyOf(word), 'made', wayOf(word)))
    expect(asked()).toEqual(HEAD_ALONE)
  })

  it.each(BLANKS.map((one, at) => ({ ...one, row: LINKS_TO_UNREAD.length + 1 + at })))('the link "plan.mmd" to a Mermaid file whose name ends in .vsd and $point makes nothing, and only the head is read', async ({ row, mark }) => {
    expect(await refusedBy(await linked(row, 'plan.mmd', `chart.vsd${mark}`, new TextEncoder().encode(DIAGRAMS[0].text)))).toBe(notAFile('plan.mmd'))
    expect(asked()).toEqual(HEAD_ALONE)
  })

  it.each(UNREAD)('"$name" of 10 MB is told by one read of its head', async ({ name, bytes, why, way }) => {
    const file = await written(name, bytes)
    await truncate(file, 10 * 1024 * 1024)
    expect(await refusedBy(file)).toBe(unreadSays(name, why, 'made', way))
    expect(asked()).toEqual(HEAD_ALONE)
  })

  it('a Mermaid file that ends .mmd is read as before, and so is a link of that ending to it', async () => {
    const bytes = new TextEncoder().encode(DIAGRAMS[0].text)
    expect(await refusedBy(await written('chart.mmd', bytes))).toBe('made')
    expect(await refusedBy(await linked(LINKS_TO_UNREAD.length, 'plan.mmd', 'chart.mmd', bytes))).toBe('made')
  })
})
