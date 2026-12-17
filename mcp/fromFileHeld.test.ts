import { execFileSync } from 'node:child_process'
import { closeSync, constants, openSync } from 'node:fs'
import { link, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { IMPORT_WORDS } from '../src/api/traces'
import { box, drawn } from '../src/drawio/testing/file'
import type { Lists } from '../src/drop/tell'
import { FORMATS } from '../src/import/formats'
import { chart, chartImporter, chartOf } from '../src/import/testing/chart'
import { drawioSource, fileSource, FROM_DRAWIO, FROM_FILE, importSource } from './server'

/**
 * What the three doors of the tools that read a file at a path hold of the file itself: `fileSource` ("fromFile"),
 * `drawioSource` ("fromDrawio") and `importSource` ("import" of run_scenario). A link is held by where it leads,
 * a name that is no plain file by the time it is opened is not waited on, a draw.io file with a long head is
 * read, and a path is said back as one clean line. Every file, link and pipe is of the rows' own make.
 */

/** What the rows hold of the disk: which path the look takes for the plain file beside it, and every path that was opened. */
const disk = vi.hoisted(() => ({ lookedAtAs: new Map<string, string>(), opened: [] as string[] }))

vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:fs/promises')>()
  type Asked = (...all: unknown[]) => Promise<unknown>
  const stat: Asked = (where, ...rest) => (real.stat as Asked)(disk.lookedAtAs.get(String(where)) ?? where, ...rest)
  const open: Asked = (where, ...rest) => {
    disk.opened.push(String(where))
    return (real.open as Asked)(where, ...rest)
  }
  const stood = { ...real, stat, open }
  return { ...stood, default: stood }
})

let dir: string
const OWN: Lists = { formats: [...FORMATS, chart], neverRead: [] }
const chartRead = vi.spyOn(chartImporter, 'read')
const ONE = drawn(box('a', 'Alpha', 0, 0))
const READ_ONE = (name: string): string => `Read “${name}”: 1 page, 1 shape, 0 connectors.`

/** Writes a file into the folder of the rows and returns its whole path. */
async function written(name: string, holds: string): Promise<string> {
  const where = path.join(dir, name)
  await mkdir(path.dirname(where), { recursive: true })
  await writeFile(where, holds)
  return where
}

/** The first line of what a door made, or the sentence that it refused with. */
const said = (reading: Promise<{ lines: string[] } | { text: string }>): Promise<string> => reading.then(
  (made) => ('lines' in made ? made.lines[0] : 'read'),
  (error: Error) => error.message,
)

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-held-'))
})

afterAll(async () => {
  await rm(dir, { recursive: true, force: true })
})

beforeEach(() => {
  chartRead.mockClear()
  disk.opened.length = 0
})

describe('a link at a path that a tool was given', () => {
  it('that leads to a file of another ending is refused in the sentence of the ending by each door, and the file is not opened', async () => {
    const behind = [await written('behind/notes.txt', chartOf('box Alpha')), await written('behind/real.bin', ONE), await written('behind/trace.txt', '{}')]
    await symlink(behind[0], path.join(dir, 'plan.chart'))
    await symlink(behind[1], path.join(dir, 'plan.drawio'))
    await symlink(behind[2], path.join(dir, 'run.json'))
    expect(await said(fileSource(dir, 'plan.chart', dir, OWN))).toBe(FROM_FILE.ending(OWN))
    expect(await said(fileSource(dir, 'plan.drawio', dir, OWN))).toBe(FROM_FILE.ending(OWN))
    expect(await said(drawioSource(dir, 'plan.drawio', dir))).toBe(FROM_DRAWIO.ending)
    expect(await said(importSource(dir, { path: 'run.json' }, dir))).toBe(IMPORT_WORDS.ending)
    expect(chartRead).not.toHaveBeenCalled()
    expect(disk.opened).toEqual([])
  })

  it('that leads to a file which ends as the door asks is read, straight or through a folder that is a link, and said by the name that was given', async () => {
    await symlink(await written('kept/real.drawio', ONE), path.join(dir, 'kept/link.dio'))
    await symlink(path.join(dir, 'kept'), path.join(dir, 'through'))
    expect(await said(fileSource(dir, 'kept/link.dio', dir))).toBe(READ_ONE('link.dio'))
    expect(await said(drawioSource(dir, 'kept/link.dio', dir))).toBe(READ_ONE('link.dio'))
    expect(await said(fileSource(dir, 'through/real.drawio', dir))).toBe(READ_ONE('real.drawio'))
  })

  it('a second name of one file, which is no link and cannot be told from the file, is read', async () => {
    await link(await written('twice/first.bin', ONE), path.join(dir, 'twice/second.drawio'))
    expect(await said(fileSource(dir, 'twice/second.drawio', dir))).toBe(READ_ONE('second.drawio'))
  })
})

describe.skipIf(process.platform === 'win32')('a name that is a pipe by the time it is opened', () => {
  const pipes: string[] = []

  /** A pipe of the row's own, which the look takes for the plain file that the row wrote beside it. */
  async function pipeTakenForAFile(name: string, holds: string): Promise<string> {
    const pipe = path.join(dir, 'pipes', name)
    disk.lookedAtAs.set(pipe, await written(`plain/${name}`, holds))
    await mkdir(path.dirname(pipe), { recursive: true })
    execFileSync('mkfifo', [pipe])
    pipes.push(pipe)
    return pipe
  }

  afterEach(() => {
    // A reading that waits on a pipe is let go, so that a red row leaves nothing waiting: a writer opens only where a reader waits.
    for (const pipe of pipes.splice(0)) {
      try {
        closeSync(openSync(pipe, constants.O_WRONLY | constants.O_NONBLOCK))
      } catch {
        // Nobody waits on this pipe.
      }
    }
    disk.lookedAtAs.clear()
  })

  it('is not waited on: each door says at once that no file is there', async () => {
    const plan = await pipeTakenForAFile('plan.drawio', ONE)
    const run = await pipeTakenForAFile('run.json', '{}')
    expect(await said(fileSource(dir, plan, dir, OWN))).toBe(IMPORT_WORDS.noFile(plan))
    expect(await said(drawioSource(dir, plan, dir))).toBe(IMPORT_WORDS.noFile(plan))
    expect(await said(importSource(dir, { path: run }, dir))).toBe(IMPORT_WORDS.noFile(run))
  })

  it('four such readings leave a fifth reading whole', async () => {
    const four = [await pipeTakenForAFile('one.drawio', ONE), await pipeTakenForAFile('two.drawio', ONE), await pipeTakenForAFile('three.drawio', ONE), await pipeTakenForAFile('four.drawio', ONE)]
    const good = await written('good.drawio', ONE)
    const refused = four.map((pipe) => said(fileSource(dir, pipe, dir, OWN)))
    expect(await said(fileSource(dir, good, dir, OWN))).toBe(READ_ONE('good.drawio'))
    expect(await Promise.all(refused)).toEqual(four.map((pipe) => IMPORT_WORDS.noFile(pipe)))
  })
})

describe('a draw.io file whose first element begins after the bytes by which a file is told', () => {
  const LONG_HEADS: ReadonlyArray<[string, string]> = [
    ['a comment of 1,100 letters', `<!--${'c'.repeat(1100)}-->${ONE}`],
    ['2,000 blanks', `${' '.repeat(2000)}${ONE}`],
    ['a declaration and a comment of 1,500 letters', `<?xml version="1.0" encoding="UTF-8"?><!--${'c'.repeat(1500)}-->${ONE}`],
    ['a byte order mark and 1,030 line feeds', `${String.fromCodePoint(0xfeff)}${'\n'.repeat(1030)}${ONE}`],
    ['a processing instruction of 1,100 letters', `<?note ${'p'.repeat(1100)}?>${ONE}`],
  ]

  it.each(LONG_HEADS)('after %s: "fromFile" makes what "fromDrawio" makes, line for line', async (_, text) => {
    const file = await written('long/plan.drawio', text)
    const byItsKey = await drawioSource(dir, file, dir)
    expect(byItsKey.lines[0]).toBe(READ_ONE('plan.drawio'))
    expect((await fileSource(dir, file, dir)).lines).toEqual(byItsKey.lines)
  })

  it('a text under the ending of draw.io is refused by "fromFile" in the sentence of "fromDrawio"', async () => {
    const file = await written('long/notes.drawio', 'some words that are no diagram')
    expect(await said(fileSource(dir, file, dir))).toBe('“notes.drawio” is not a draw.io diagram, so nothing was made.')
    expect(await said(fileSource(dir, file, dir))).toBe(await said(drawioSource(dir, file, dir)))
  })
})

describe('a path that a door says back', () => {
  it('is one line without its controls, its marks of direction, its tag letters and its characters of no width', async () => {
    const marks = [0x1b, 0x9b, 0x202e, 0x2066, 0x0, 0xe0041, 0x200b, 0x2060].map((point) => String.fromCodePoint(point))
    const wanted = (ending: string): string => `no${marks.join('ne')}${ending}`
    const answers = [await said(fileSource(dir, wanted('.drawio'), dir)), await said(drawioSource(dir, wanted('.drawio'), dir)), await said(importSource(dir, { path: wanted('.json') }, dir))]
    for (const answer of answers) {
      expect(answer.startsWith('There is no file at no ne')).toBe(true)
      for (const mark of marks) expect(answer.includes(mark), `U+${mark.codePointAt(0)?.toString(16)}`).toBe(false)
    }
  })
})
