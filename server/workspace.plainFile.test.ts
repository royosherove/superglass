import { chmod, copyFile, mkdir, mkdtemp, rename, rm, rmdir, stat, symlink, truncate, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../src/model/defaults'
import { serializeDocument } from '../src/model/validate'
import { NAME, TECH } from '../src/name.mjs'
import { DIAGRAM_FILE_BYTES, Workspace } from './workspace'

/**
 * A diagram of the workspace is read only from a plain file, and no further than a diagram's text can be long.
 * What else stands under a diagram's name is said in one sentence before a byte of it is read.
 */

/** What a case hands in: a source that stands where a file is opened; and how often one was opened, and how many bytes the source gave. */
const made = vi.hoisted(() => ({ source: undefined as (() => AsyncIterable<Buffer>) | undefined, opened: 0, given: 0 }))

vi.mock('node:fs', async (original) => {
  const real = await original<typeof import('node:fs')>()
  const createReadStream = (...given: Parameters<typeof real.createReadStream>): unknown => {
    made.opened += 1
    return made.source?.() ?? real.createReadStream(...given)
  }
  return { ...real, createReadStream }
})

const WRITTEN = TECH.drawing.written
const OTHER = TECH.drawing.read.find((end) => end !== WRITTEN) ?? WRITTEN
const CHUNK = Buffer.alloc(64 * 1024)
const MB = DIAGRAM_FILE_BYTES / 1024 / 1024
const said = (id: string, why: string): string => `${id}${WRITTEN} cannot be opened: ${why}`
const A_FOLDER = 'it is a folder, not a diagram file.'
const NO_FILE = 'it is a device, a pipe or a socket, not a diagram file.'
const TOO_LARGE = `it holds more than ${MB} MB, too much to be ${NAME.withArticle} diagram.`

let root: string
let dir: string
let workspace: Workspace

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'workspace-plain-file-'))
  dir = path.join(root, 'workspace')
  await mkdir(dir)
  workspace = new Workspace(dir)
  Object.assign(made, { source: undefined, opened: 0, given: 0 })
})

afterEach(async () => {
  workspace.close()
  await rm(root, { recursive: true, force: true })
})

const fileOf = (id: string): string => path.join(dir, `${id}${WRITTEN}`)
const lay = (file: string, name: string): Promise<void> => writeFile(file, serializeDocument(createDocument(name)))
const unreadable = (message: string): object => ({ code: 'unreadable', message })
/** A text that is no diagram: every diagram that a row lays is longer. */
const NO_DIAGRAM = 'no diagram'
/** A source that gives bytes without end, and counts what it gave. */
const withoutEnd = async function* (): AsyncIterable<Buffer> {
  for (;;) {
    made.given += CHUNK.length
    yield CHUNK
  }
}
/** Rights on a file are not kept from this user, or are not there to take. */
const READS_EVERYTHING = process.platform === 'win32' || process.getuid?.() === 0
const errors = async (): Promise<(string | undefined)[]> => (await workspace.list()).map((diagram) => diagram.error)
/** Longer than the step of the clock by which a disk says when a file's entry last changed. */
const aStepOfTheClock = (): Promise<void> => new Promise((done) => setTimeout(done, 50))

describe('a diagram of the workspace is read only from a plain file', () => {
  it.skipIf(process.platform === 'win32')('lists a folder and a device under a diagram\'s name with one sentence each, opens neither, and lists the diagram beside them', { timeout: 10_000 }, async () => {
    await lay(fileOf('sound'), 'Sound')
    await mkdir(fileOf('folder'))
    await symlink('/dev/null', fileOf('device'))
    expect((await workspace.list()).map((diagram) => [diagram.id, diagram.error])).toEqual([
      ['device', said('device', NO_FILE)],
      ['folder', said('folder', A_FOLDER)],
      ['sound', undefined],
    ])
    await expect(workspace.get('folder')).rejects.toMatchObject(unreadable(said('folder', A_FOLDER)))
    await expect(workspace.get('device')).rejects.toMatchObject(unreadable(said('device', NO_FILE)))
    expect(made.opened).toBe(1)
  })

  it('refuses a file that holds more than a diagram\'s text can before it is opened', { timeout: 60_000 }, async () => {
    // A file of one byte more than the bound that takes no room on the disk: it is a hole from its first byte to its last.
    await writeFile(fileOf('heavy'), '')
    await truncate(fileOf('heavy'), DIAGRAM_FILE_BYTES + 1)
    await expect(workspace.get('heavy')).rejects.toMatchObject(unreadable(said('heavy', TOO_LARGE)))
    expect((await workspace.list()).map((diagram) => diagram.error)).toEqual([said('heavy', TOO_LARGE)])
    expect(made.opened).toBe(0)
  })

  it('reads no further than the bound and one chunk where a file says a small size and gives bytes without end', { timeout: 60_000 }, async () => {
    await lay(fileOf('endless'), 'Endless')
    made.source = withoutEnd
    await expect(workspace.get('endless')).rejects.toMatchObject(unreadable(said('endless', TOO_LARGE)))
    expect([made.opened, made.given <= DIAGRAM_FILE_BYTES + CHUNK.length]).toEqual([1, true])
  })

  it.skipIf(process.platform === 'win32')('lists and opens a link to a diagram\'s file in another folder', { timeout: 10_000 }, async () => {
    await lay(path.join(root, `elsewhere${WRITTEN}`), 'Elsewhere')
    await symlink(path.join(root, `elsewhere${WRITTEN}`), fileOf('linked'))
    expect((await workspace.list()).map((diagram) => [diagram.id, diagram.name, diagram.error])).toEqual([['linked', 'Elsewhere', undefined]])
    expect((await workspace.get('linked')).document.name).toBe('Elsewhere')
  })

  it.skipIf(process.platform === 'win32')('lists a link that points at itself with one sentence that names the file alone, and lists the diagram beside it', { timeout: 10_000 }, async () => {
    await lay(fileOf('sound'), 'Sound')
    await symlink(`self${WRITTEN}`, fileOf('self'))
    const listed = await workspace.list()
    expect(listed.map((diagram) => [diagram.id, diagram.name, typeof diagram.error])).toEqual([
      ['self', 'self', 'string'],
      ['sound', 'Sound', 'undefined'],
    ])
    const sentence = listed[0].error ?? ''
    expect(sentence.startsWith(said('self', 'ELOOP: '))).toBe(true)
    expect([sentence.endsWith(`, stat 'self${WRITTEN}'`), sentence.includes(path.sep), sentence.includes(root)]).toEqual([true, false, false])
    await expect(workspace.get('self')).rejects.toMatchObject({ ...unreadable(sentence), status: 422 })
    expect(await workspace.list()).toEqual(listed)
    expect(made.opened).toBe(1)
  })

  it.skipIf(process.platform === 'win32')('names the file alone where the name of such a link holds dollar marks', { timeout: 10_000 }, async () => {
    for (const id of ['$&', '$`', '$$']) await symlink(`${id}${WRITTEN}`, fileOf(id))
    const sentences = (await workspace.list()).map((diagram) => diagram.error ?? '')
    expect(sentences.map((sentence) => [sentence.includes(path.sep), sentence.includes(root)])).toEqual([[false, false], [false, false], [false, false]])
    expect(sentences.map((sentence) => sentence.slice(sentence.indexOf(', stat '))).sort()).toEqual(['$$', '$&', '$`'].map((id) => `, stat '${id}${WRITTEN}'`).sort())
  })
})

describe('when the workspace reads a diagram file again', () => {
  it('opens a file that is no diagram once: the next list and a question for it say the same sentence', async () => {
    await writeFile(fileOf('scribble'), NO_DIAGRAM)
    const [first] = await errors()
    expect(first).toEqual(expect.any(String))
    expect(await errors()).toEqual([first])
    await expect(workspace.get('scribble')).rejects.toMatchObject(unreadable(first ?? ''))
    expect(made.opened).toBe(1)
  })

  it('opens a file that gives more bytes than the bound once: the next list and a question for it say the same sentence', { timeout: 60_000 }, async () => {
    await lay(fileOf('endless'), 'Endless')
    made.source = withoutEnd
    const [first] = await errors()
    expect(first).toEqual(expect.any(String))
    expect(await errors()).toEqual([first])
    await expect(workspace.get('endless')).rejects.toMatchObject(unreadable(first ?? ''))
    expect(made.opened).toBe(1)
  })

  it.skipIf(READS_EVERYTHING)('asks for a refused file again when its rights change, and says the first sentence once they are back', async () => {
    await writeFile(fileOf('scribble'), NO_DIAGRAM)
    const [first] = await errors()
    expect(first).toEqual(expect.any(String))
    await aStepOfTheClock()
    await chmod(fileOf('scribble'), 0)
    const [shut] = await errors()
    expect([typeof shut, shut === first, made.opened]).toEqual(['string', false, 2])
    await aStepOfTheClock()
    await chmod(fileOf('scribble'), 0o644)
    expect([await errors(), made.opened]).toEqual([[first], 3])
  })

  it.skipIf(READS_EVERYTHING)('lists a diagram whose file has no rights with an error, and by its name once the rights are back', async () => {
    await lay(fileOf('shut'), 'Shut')
    await chmod(fileOf('shut'), 0)
    expect(await errors()).toEqual([expect.any(String)])
    await chmod(fileOf('shut'), 0o644)
    expect((await workspace.list()).map((diagram) => [diagram.name, diagram.error])).toEqual([['Shut', undefined]])
  })

  it('lists a refused file by its name once it is written again as a diagram', async () => {
    await writeFile(fileOf('late'), NO_DIAGRAM)
    expect(await errors()).toEqual([expect.any(String)])
    await lay(fileOf('late'), 'Late')
    expect((await workspace.list()).map((diagram) => [diagram.name, diagram.error])).toEqual([['Late', undefined]])
  })

  it('goes on by one revision and says updated once where a diagram is spoiled, asked for twice and mended', async () => {
    await lay(fileOf('mended'), 'Mended')
    const kinds: string[] = []
    workspace.onChange((event) => kinds.push(event.kind))
    const { revision } = await workspace.get('mended')
    await writeFile(fileOf('mended'), NO_DIAGRAM)
    await expect(workspace.get('mended')).rejects.toMatchObject({ code: 'unreadable' })
    await expect(workspace.get('mended')).rejects.toMatchObject({ code: 'unreadable' })
    await lay(fileOf('mended'), 'Mended again')
    expect([(await workspace.get('mended')).revision, kinds]).toEqual([revision + 1, ['updated']])
  })

  it('says a refused file that is renamed to the other ending under the name that it has now', async () => {
    await writeFile(fileOf('moved'), NO_DIAGRAM)
    const [first] = await errors()
    expect(first).toContain(`moved${WRITTEN}`)
    await rename(fileOf('moved'), path.join(dir, `moved${OTHER}`))
    expect(await errors()).toEqual([first?.replace(`moved${WRITTEN}`, `moved${OTHER}`)])
  })

  it('keeps nothing of refused files that a list does not find: once they lie there again, each is opened again', async () => {
    const FILES = 100
    for (let n = 0; n < FILES; n++) await writeFile(fileOf(`scribble-${n}`), NO_DIAGRAM)
    expect([(await errors()).length, made.opened]).toEqual([FILES, FILES])
    // The folder goes and comes back whole, so each file is as it was: by its name, time and size, its number on the disk and the time of its entry.
    await rename(dir, path.join(root, 'away'))
    await mkdir(dir)
    expect(await workspace.list()).toEqual([])
    await rmdir(dir)
    await rename(path.join(root, 'away'), dir)
    expect([(await errors()).length, made.opened]).toEqual([FILES, 2 * FILES])
  })
})

describe('when a diagram takes the place of a refused file under the same name, time and size', () => {
  /** The one time that these rows give to every file: a tool that copies or restores a file sets its time so. */
  const WHEN = new Date(1_765_000_000_000)
  const SOUND = serializeDocument(createDocument('Sound'))
  /** A text that is no diagram and holds as many bytes as the diagram. */
  const SCRIBBLE = NO_DIAGRAM.padEnd(Buffer.byteLength(SOUND), '.')
  const layAt = async (file: string, text: string): Promise<void> => {
    await writeFile(file, text)
    await utimes(file, WHEN, WHEN)
  }
  const timeAndSize = async (file: string): Promise<number[]> => {
    const { mtimeMs, size } = await stat(file)
    return [mtimeMs, size]
  }
  /** Lists the refused file, lets `mend` put the diagram in its place, holds that its time and size are as they were, and gives the next list. */
  const listedAfter = async (mend: () => Promise<void>): Promise<(string | undefined)[][]> => {
    const before = await timeAndSize(fileOf('late'))
    expect(await errors()).toEqual([expect.any(String)])
    await mend()
    expect(await timeAndSize(fileOf('late'))).toEqual(before)
    return (await workspace.list()).map((diagram) => [diagram.name, diagram.error])
  }
  const THE_DIAGRAM = [['Sound', undefined]]

  it('reads a diagram that is written into the file with the time set back', async () => {
    await layAt(fileOf('late'), SCRIBBLE)
    const written = async (): Promise<void> => {
      await aStepOfTheClock()
      await layAt(fileOf('late'), SOUND)
    }
    expect(await listedAfter(written)).toEqual(THE_DIAGRAM)
  })

  it('reads a diagram that is copied over the file with the time of its source', async () => {
    await layAt(path.join(root, 'source'), SOUND)
    await layAt(fileOf('late'), SCRIBBLE)
    const copied = async (): Promise<void> => {
      await aStepOfTheClock()
      await copyFile(path.join(root, 'source'), fileOf('late'))
      await utimes(fileOf('late'), WHEN, WHEN)
    }
    expect(await listedAfter(copied)).toEqual(THE_DIAGRAM)
  })

  it('reads a diagram whose file is renamed onto the file', async () => {
    await layAt(fileOf('late'), SCRIBBLE)
    await layAt(path.join(root, 'other'), SOUND)
    expect(await listedAfter(() => rename(path.join(root, 'other'), fileOf('late')))).toEqual(THE_DIAGRAM)
  })

  it.skipIf(process.platform === 'win32')('reads a diagram that the link under the name is turned to', async () => {
    await layAt(path.join(root, 'scribble'), SCRIBBLE)
    await layAt(path.join(root, 'sound'), SOUND)
    await symlink(path.join(root, 'scribble'), fileOf('late'))
    const turned = async (): Promise<void> => {
      await symlink(path.join(root, 'sound'), path.join(root, 'link'))
      await rename(path.join(root, 'link'), fileOf('late'))
    }
    expect(await listedAfter(turned)).toEqual(THE_DIAGRAM)
  })
})
