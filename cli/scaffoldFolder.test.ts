import { chmod, mkdir, mkdtemp, readdir, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { scaffoldOf } from '../src/api/scaffold'
import type { ScaffoldFile } from '../src/api/scaffold'
import { MARK_PATH, readMark } from '../src/api/scaffold/mark'
import { textSum } from '../src/api/scaffold/sum'
import { example, shapeNamed } from '../src/api/scaffold/testkit'
import type { ArchDocument } from '../src/model/types'
import { EXIT } from './errors'
import { writeStarter } from './scaffoldFolder'

/** The folder's writer: it looks before it writes, keeps what a person changed and deletes nothing. */

let root: string
let count = 0

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-scaffold-folder-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

const fresh = (): string => path.join(root, `starter-${count++}`)
const filesOf = (change: (doc: ArchDocument) => void = () => undefined): ScaffoldFile[] => {
  const doc = example()
  change(doc)
  return scaffoldOf(doc).files
}
const read = (folder: string, file: string): Promise<string> => readFile(path.join(folder, file), 'utf8')
const markOn = async (folder: string) => readMark(await read(folder, MARK_PATH))?.files ?? {}

/** Every file under a folder, by its path from it. */
async function listed(folder: string, under = ''): Promise<string[]> {
  const entries = await readdir(path.join(folder, under), { withFileTypes: true })
  const nested = await Promise.all(entries.map((entry) => (entry.isDirectory() ? listed(folder, `${under}${entry.name}/`) : [`${under}${entry.name}`])))
  return nested.flat().sort()
}

const refusal = async (action: Promise<unknown>): Promise<{ message: string; exit: number }> => action.then(() => ({ message: 'nothing was refused', exit: 0 }), (error) => ({ message: error.message, exit: error.exit }))

describe('a starter written into a folder', () => {
  const files = filesOf()

  it('writes every file into a folder that is not there, and into an empty one, byte for byte', async () => {
    const [absent, empty] = [fresh(), fresh()]
    await mkdir(empty)
    for (const folder of [absent, empty]) {
      const done = await writeStarter(folder, files, false)
      expect(done).toMatchObject({ kept: [], left: [], nowSaysElse: [], links: [] })
      expect(done.written).toHaveLength(files.length - 1)
      expect(await listed(folder)).toEqual(files.map((file) => file.path).sort())
      for (const file of files) expect(await read(folder, file.path), file.path).toBe(file.text)
    }
  })

  it('refuses a path that is no folder, a folder that holds anything else, and an earlier starter without --force: nothing is written', async () => {
    const [aFile, taken, made] = [fresh(), fresh(), fresh()]
    await writeFile(aFile, 'mine')
    await mkdir(taken)
    await writeFile(path.join(taken, 'notes.txt'), 'mine')
    await writeStarter(made, files, false)
    const before = await listed(made)
    expect(await refusal(writeStarter(aFile, files, true))).toEqual({ message: `${aFile} exists and is not a folder. Nothing was written.`, exit: EXIT.refused })
    expect(await refusal(writeStarter(taken, files, true))).toEqual({ message: `${taken} holds files that are not a starter repository's, so it is left alone. Nothing was written.`, exit: EXIT.refused })
    expect(await refusal(writeStarter(made, files, false))).toEqual({ message: `${made} holds a starter repository made earlier. Use --force to write it again: files a person changed are kept.`, exit: EXIT.refused })
    expect(await readFile(aFile, 'utf8')).toBe('mine')
    expect(await listed(taken)).toEqual(['notes.txt'])
    expect(await listed(made)).toEqual(before)
  })

  it('refuses a list that would leave the folder, before the first file', async () => {
    const folder = fresh()
    const hostile = [...files, { path: '../outside.md', text: 'x', toWrite: 0 }]
    expect(await refusal(writeStarter(folder, hostile, false))).toEqual({ message: 'The path "../outside.md" has a part "." or "..", so it could leave the folder.', exit: EXIT.failed })
    expect(await readdir(root)).not.toContain('outside.md')
    expect(await readdir(folder).catch(() => 'not there')).toBe('not there')
  })
})

describe('a starter written again with --force', () => {
  const INSTRUCTIONS = 'agents/coding-agent/instructions.md'
  const PAGE = 'agents/coding-agent/README.md'

  it('keeps a file a person changed, writes the rest again, leaves a file the drawing no longer gives, and deletes nothing', async () => {
    const folder = fresh()
    await writeStarter(folder, filesOf(), false)
    await writeFile(path.join(folder, INSTRUCTIONS), 'You write the change.\n')
    await writeFile(path.join(folder, 'NOTES.md'), 'ours\n')
    const renamed = filesOf((doc) => (shapeNamed(doc, 'Review agent').label = 'Second reader'))
    const done = await writeStarter(folder, renamed, true)
    expect(done.kept).toEqual([INSTRUCTIONS])
    expect(done.left).toEqual(['agents/review-agent/README.md', 'agents/review-agent/instructions.md'])
    expect(done.nowSaysElse).toEqual([])
    expect(done.written).toHaveLength(renamed.length - 2)
    expect(await read(folder, INSTRUCTIONS)).toBe('You write the change.\n')
    expect(await read(folder, 'NOTES.md')).toBe('ours\n')
    expect(await listed(folder)).toEqual([...new Set([...renamed.map((file) => file.path), 'agents/review-agent/README.md', 'agents/review-agent/instructions.md', 'NOTES.md'])].sort())
    expect(await read(folder, 'agents/second-reader/README.md')).toBe(renamed.find((file) => file.path === 'agents/second-reader/README.md')?.text)
  })

  it('writes a file first made at the second writing again at the third: it is the maker\'s, not a person\'s', async () => {
    const folder = fresh()
    await writeStarter(folder, filesOf(), false)
    await writeStarter(folder, filesOf((doc) => (shapeNamed(doc, 'Review agent').label = 'Second reader')), true)
    const third = filesOf((doc) => {
      shapeNamed(doc, 'Review agent').label = 'Second reader'
      shapeNamed(doc, 'Coding agent').factory = { facts: { owner: 'Platform team' } }
    })
    const done = await writeStarter(folder, third, true)
    expect(done.kept).toEqual([])
    expect(done.written).toContain('agents/second-reader/README.md')
    expect(await read(folder, PAGE)).toContain('- Owner: Platform team')
  })

  it('names a kept page of which the drawing now says something else, at that writing and at the next', async () => {
    const folder = fresh()
    const first = filesOf()
    await writeStarter(folder, first, false)
    await writeFile(path.join(folder, PAGE), '# Coding agent\n\nOurs now.\n')
    const moved = filesOf((doc) => (shapeNamed(doc, 'Coding agent').factory = { facts: { owner: 'Platform team' } }))
    for (const _ of [1, 2]) {
      const done = await writeStarter(folder, moved, true)
      expect(done.kept).toEqual([PAGE])
      expect(done.nowSaysElse).toEqual([PAGE])
    }
    expect(await read(folder, PAGE)).toBe('# Coding agent\n\nOurs now.\n')
    // The mark keeps the sum of the text the person started from, and of every other file the sum of the new text.
    expect((await markOn(folder))[PAGE]).toBe(textSum(first.find((file) => file.path === PAGE)?.text ?? ''))
    expect((await markOn(folder))['README.md']).toBe(textSum(moved[0].text))
  })

  it('says nothing of a kept page while the drawing still says what it said, and takes the page back once a person makes it equal', async () => {
    const folder = fresh()
    const files = filesOf()
    await writeStarter(folder, files, false)
    await writeFile(path.join(folder, PAGE), 'ours\n')
    expect(await writeStarter(folder, files, true)).toMatchObject({ kept: [PAGE], nowSaysElse: [] })
    await writeFile(path.join(folder, PAGE), files.find((file) => file.path === PAGE)?.text ?? '')
    expect(await writeStarter(folder, files, true)).toMatchObject({ kept: [], nowSaysElse: [] })
  })

  it('writes nothing through a link in the folder: the files under it are kept, and the link is named', async () => {
    const [folder, elsewhere] = [fresh(), fresh()]
    const files = filesOf()
    await writeStarter(folder, files, false)
    await mkdir(elsewhere)
    await rm(path.join(folder, 'tests'), { recursive: true })
    await symlink(elsewhere, path.join(folder, 'tests'))
    const done = await writeStarter(folder, files, true)
    expect(done.links).toEqual([path.join(folder, 'tests')])
    expect(done.kept).toEqual(files.filter((file) => file.path.startsWith('tests/')).map((file) => file.path))
    expect(await readdir(elsewhere)).toEqual([])
  })

  const renamed = (name: string): ScaffoldFile[] => filesOf((doc) => (shapeNamed(doc, 'Planning').label = name))
  const under = (files: readonly ScaffoldFile[], folder: string): string[] => files.filter((file) => file.path.startsWith(`${folder}/`)).map((file) => file.path)
  const textIn = (files: readonly ScaffoldFile[], file: string): string | undefined => files.find((one) => one.path === file)?.text

  it('goes on past a file that stands where a folder belongs, names what it could not write, and writes it once the folder is back', async () => {
    const folder = fresh()
    await writeStarter(folder, filesOf(), false)
    await rename(path.join(folder, 'agents'), path.join(folder, 'agents-away'))
    await writeFile(path.join(folder, 'agents'), 'ours\n')
    const stopped = await writeStarter(folder, renamed('Plan'), true)
    expect(stopped.unwritable).toEqual(under(renamed('Plan'), 'agents'))
    expect(stopped.kept).toEqual(stopped.unwritable)
    expect(stopped.written).toContain('README.md')
    expect(await read(folder, 'agents')).toBe('ours\n')
    await rename(path.join(folder, 'agents'), path.join(folder, 'agents-a-file'))
    await rename(path.join(folder, 'agents-away'), path.join(folder, 'agents'))
    const again = await writeStarter(folder, renamed('Plans'), true)
    expect(again).toMatchObject({ kept: [], unwritable: [], nowSaysElse: [] })
    for (const file of ['README.md', PAGE]) expect(await read(folder, file), file).toBe(textIn(renamed('Plans'), file))
  })

  // WHY skipped for root: no file is read-only to root, so nothing stands in the writer's way.
  const asRoot = process.getuid?.() === 0

  it.skipIf(asRoot)('keeps a read-only file the maker\'s: named as not written, said to be behind the drawing, written once it can be', async () => {
    const folder = fresh()
    await writeStarter(folder, filesOf(), false)
    await chmod(path.join(folder, PAGE), 0o444)
    const stopped = await writeStarter(folder, renamed('Plan'), true)
    expect(stopped).toMatchObject({ unwritable: [PAGE], kept: [PAGE], nowSaysElse: [PAGE] })
    expect(await read(folder, 'README.md')).toBe(textIn(renamed('Plan'), 'README.md'))
    await chmod(path.join(folder, PAGE), 0o644)
    const again = await writeStarter(folder, renamed('Plans'), true)
    expect(again).toMatchObject({ kept: [], unwritable: [], nowSaysElse: [] })
    expect(await read(folder, PAGE)).toBe(textIn(renamed('Plans'), PAGE))
  })

  it.skipIf(asRoot)('refuses, before the first file, a starter whose mark it could not write again: the folder is as it was', async () => {
    const folder = fresh()
    const first = filesOf()
    await writeStarter(folder, first, false)
    await chmod(path.join(folder, MARK_PATH), 0o444)
    expect(await refusal(writeStarter(folder, renamed('Plan'), true))).toEqual({ message: `${folder} cannot be written to: its file ${MARK_PATH} could not be opened for writing. Nothing was written.`, exit: EXIT.refused })
    for (const file of first) expect(await read(folder, file.path), file.path).toBe(file.text)
  })

  it('refuses a folder it cannot make, in a sentence', async () => {
    const aFile = fresh()
    await writeFile(aFile, 'mine')
    const folder = path.join(aFile, 'starter')
    expect(await refusal(writeStarter(folder, filesOf(), false))).toEqual({ message: `${folder} cannot be written to: its file ${MARK_PATH} could not be opened for writing. Nothing was written.`, exit: EXIT.refused })
    expect(await readFile(aFile, 'utf8')).toBe('mine')
  })

  it('keeps the files under a link the maker\'s: once the folder is back in the link\'s place they are written again', async () => {
    const [folder, elsewhere] = [fresh(), fresh()]
    await writeStarter(folder, filesOf(), false)
    await mkdir(elsewhere)
    await rename(path.join(folder, 'agents'), path.join(folder, 'agents-away'))
    await symlink(elsewhere, path.join(folder, 'agents'))
    const linked = await writeStarter(folder, renamed('Plan'), true)
    expect(linked.kept).toEqual(under(renamed('Plan'), 'agents'))
    expect(linked.nowSaysElse).toContain(PAGE)
    expect(linked.unwritable).toEqual([])
    await rm(path.join(folder, 'agents'))
    await rename(path.join(folder, 'agents-away'), path.join(folder, 'agents'))
    expect(await writeStarter(folder, renamed('Plan'), true)).toMatchObject({ kept: [], nowSaysElse: [], links: [] })
    expect(await read(folder, PAGE)).toBe(textIn(renamed('Plan'), PAGE))
    expect(await readdir(elsewhere)).toEqual([])
  })

  it('refuses a starter whose mark is a link, before the first file: nothing is written through it', async () => {
    const [folder, elsewhere] = [fresh(), fresh()]
    const first = filesOf()
    await writeStarter(folder, first, false)
    await rename(path.join(folder, MARK_PATH), elsewhere)
    await symlink(elsewhere, path.join(folder, MARK_PATH))
    const mark = await readFile(elsewhere, 'utf8')
    expect(await refusal(writeStarter(folder, renamed('Plan'), true))).toEqual({ message: `${path.join(folder, MARK_PATH)} is a link, so the folder is left alone. Nothing was written.`, exit: EXIT.refused })
    expect(await readFile(elsewhere, 'utf8')).toBe(mark)
    expect(await read(folder, 'README.md')).toBe(first[0].text)
  })
})
