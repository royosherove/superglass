import { chmod, mkdir, mkdtemp, readdir, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { scaffoldOf } from '../src/api/scaffold'
import type { ScaffoldFile } from '../src/api/scaffold'
import { markOf, markText, NAMES_READ, NAMES_WRITTEN, readMark } from '../src/api/scaffold/mark'
import type { StarterNames } from '../src/api/scaffold/mark'
import { textSum } from '../src/api/scaffold/sum'
import { example, OTHER_NAMES, shapeNamed } from '../src/api/scaffold/testkit'
import type { ArchDocument } from '../src/model/types'
import { EXIT } from './errors'
import { starterNamesIn, writeStarter } from './scaffoldFolder'

const MARK_PATH = NAMES_WRITTEN.markFile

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
const filesOf = (change: (doc: ArchDocument) => void = () => undefined, names?: StarterNames): ScaffoldFile[] => {
  const doc = example()
  change(doc)
  return scaffoldOf(doc, { names }).files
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

  it('takes a list that holds no drawing for the folder’s starter where its mark file has the starter’s name: the drawing that lies there is left', async () => {
    const folder = fresh()
    const first = filesOf()
    await writeStarter(folder, first, false)
    const rest = first.filter((file) => !Object.values(NAMES_WRITTEN).includes(file.path))
    const list = [...rest, { path: NAMES_WRITTEN.markFile, text: markText(markOf('A', rest)), toWrite: 0 }]
    expect(await writeStarter(folder, list, true)).toMatchObject({ kept: [], left: [NAMES_WRITTEN.drawingFile] })
    expect(await read(folder, NAMES_WRITTEN.drawingFile)).toBe(textIn(first, NAMES_WRITTEN.drawingFile))
  })
})

describe('a starter whose mark file and drawing have the names that a new starter does not get', () => {
  const INSTRUCTIONS = 'agents/coding-agent/instructions.md'
  const PAGE = 'agents/coding-agent/README.md'
  const same = (): void => undefined
  const owned = (doc: ArchDocument): void => void (shapeNamed(doc, 'Coding agent').factory = { facts: { owner: 'Platform team' } })
  /** The files of a folder that have one of the names that a starter's mark file and drawing are read under. */
  const twoOf = async (folder: string): Promise<string[]> => (await listed(folder)).filter((file) => NAMES_READ.some((names) => [names.markFile, names.drawingFile].includes(file)))
  const madeEarlier = (folder: string): string => `${folder} holds a starter repository made earlier. Use --force to write it again: files a person changed are kept.`

  it('written again, a starter made under the names that are not written keeps its mark’s name and its drawing’s path: the folder holds one mark file and one drawing, a file that a person changed is kept, and nothing is left', async () => {
    const folder = fresh()
    await writeStarter(folder, filesOf(same, OTHER_NAMES), false)
    await writeFile(path.join(folder, INSTRUCTIONS), 'You write the change.\n')
    const before = await listed(folder)
    const names = (await starterNamesIn(folder)) ?? undefined
    const done = await writeStarter(folder, filesOf(owned, names), true)
    expect(names).toEqual(OTHER_NAMES)
    expect(done).toMatchObject({ kept: [INSTRUCTIONS], left: [] })
    expect(await listed(folder)).toEqual(before)
    expect(await twoOf(folder)).toEqual([OTHER_NAMES.markFile, OTHER_NAMES.drawingFile])
    expect(await read(folder, INSTRUCTIONS)).toBe('You write the change.\n')
    expect(await read(folder, PAGE)).toContain('- Owner: Platform team')
    expect(Object.keys(readMark(await read(folder, OTHER_NAMES.markFile))?.files ?? {})).toContain(OTHER_NAMES.drawingFile)
  })

  it('says the names of the starter that a folder holds, under either name of its mark file, and none for a folder that is not there, is empty, is a file or holds no mark file; without --force such a starter is refused as one made earlier', async () => {
    for (const names of NAMES_READ) {
      const folder = fresh()
      const files = filesOf(same, names)
      await writeStarter(folder, files, false)
      expect(await starterNamesIn(folder)).toEqual(names)
      expect(await refusal(writeStarter(folder, files, false))).toEqual({ message: madeEarlier(folder), exit: EXIT.refused })
    }
    const [absent, empty, aFile, taken] = [fresh(), fresh(), fresh(), fresh()]
    await mkdir(empty)
    await writeFile(aFile, 'mine')
    await mkdir(taken)
    await writeFile(path.join(taken, 'notes.txt'), 'mine')
    for (const folder of [absent, empty, aFile, taken]) expect(await starterNamesIn(folder), folder).toBeNull()
    // The look made nothing and changed nothing.
    expect(await readdir(root)).not.toContain(path.basename(absent))
    expect([await readdir(empty), await readFile(aFile, 'utf8'), await listed(taken)]).toEqual([[], 'mine', ['notes.txt']])
  })

  it('refuses, before the first file, files that were made for other names than the folder’s starter has: the folder is as it was', async () => {
    const folder = fresh()
    const first = filesOf(same, OTHER_NAMES)
    await writeStarter(folder, first, false)
    expect(await refusal(writeStarter(folder, filesOf(owned), true))).toEqual({ message: `${folder} holds a starter repository whose mark file and drawing have other names than the files to write. Nothing was written.`, exit: EXIT.failed })
    expect(await listed(folder)).toEqual(first.map((file) => file.path).sort())
    for (const file of first) expect(await read(folder, file.path), file.path).toBe(file.text)
  })

  it('reads the mark file of today’s word where a folder holds one under both names, and leaves the other as it was', async () => {
    const [todays, before] = [NAMES_READ[0], NAMES_READ[NAMES_READ.length - 1]]
    const folder = fresh()
    await writeStarter(folder, filesOf(same, todays), false)
    const other = (await read(folder, todays.markFile)).replace('"README.md"', '"NOTES.md"')
    await writeFile(path.join(folder, before.markFile), other)
    expect(await starterNamesIn(folder)).toEqual(todays)
    const done = await writeStarter(folder, filesOf(owned, todays), true)
    expect(done).toMatchObject({ kept: [], left: [] })
    expect(await read(folder, before.markFile)).toBe(other)
    expect(await twoOf(folder)).toEqual([todays.markFile, before.markFile, todays.drawingFile].sort())
  })

  it('knows a starter by the mark file of an earlier word where the file of today’s word is no starter’s mark', async () => {
    const [todays, before] = [NAMES_READ[0], NAMES_READ[NAMES_READ.length - 1]]
    const folder = fresh()
    await writeStarter(folder, filesOf(same, before), false)
    await writeFile(path.join(folder, todays.markFile), 'ours\n')
    expect(await starterNamesIn(folder)).toEqual(before)
    expect(await refusal(writeStarter(folder, filesOf(same, before), false))).toEqual({ message: madeEarlier(folder), exit: EXIT.refused })
    expect(await read(folder, todays.markFile)).toBe('ours\n')
  })
})
