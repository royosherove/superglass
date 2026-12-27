import { symlinkSync } from 'node:fs'
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Backend } from './backend'
import { DEFINITION_NOT_OVER_WHAT_STANDS, EXPORT_NOT_THROUGH_A_LINK_AT_ITS_FILE, MOST_OF_A_GIVEN_PATH, MOST_SAID_OF_A_REFUSED_WRITING, saidOfARefusedWriting } from './server'
import { KINDS, toolOn } from './testing/breadRound'
import type { Answer, Asks } from './testing/breadRound'

/**
 * export_diagram where the system refuses the file of a path: the answer is one sentence of the tool, on one
 * line and in letters alone, with the code word of the system in it and the path as it was given, short and
 * between marks. The workspace is a bakery's, a folder of this file's own.
 */

/** A link that a row lays at a name after every look of the tool, right before the file is written. */
const late = vi.hoisted(() => ({ link: undefined as { at: string; to: string } | undefined }))

vi.mock('../cli/files', async (importOriginal) => {
  const real = await importOriginal<typeof import('../cli/files')>()
  const writeOutput: typeof real.writeOutput = async (file, ...more) => {
    if (late.link !== undefined) symlinkSync(late.link.to, late.link.at)
    return real.writeOutput(file, ...more)
  }
  return { ...real, writeOutput }
})

let root: string
let workspace: string
let backend: Backend
let asks: Asks
let close: () => Promise<void>

/** The code points of a line end, a control unit and a mark that is not seen, as runs from a number to a number. */
const UNSEEN: readonly [from: number, to: number][] = [[0, 31], [127, 159], [8203, 8207], [8232, 8238], [8288, 8297], [65279, 65279]]

/** True where a text holds a line end, a control unit or a mark that is not seen. */
const holdsUnseen = (text: string): boolean => [...text].some((unit) => UNSEEN.some(([from, to]) => (unit.codePointAt(0) ?? 0) >= from && (unit.codePointAt(0) ?? 0) <= to))

/** The marks that a name can carry, each by its number: an escape, a bell, a turn of the reading order, a blank of no width, and a line end of two units. */
const MARKS = [27, 7, 8238, 8203, 13, 10].map((point) => String.fromCodePoint(point)).join('')

/** The given path as the sentence names it: whole where it is short, else its first units and the sign of a cut. */
const marked = (given: string): string => (given.length > MOST_OF_A_GIVEN_PATH ? `"${given.slice(0, MOST_OF_A_GIVEN_PATH)}…"` : `"${given}"`)

/** One sentence of the tool, short and in letters alone, with the code word and the given path between marks; the path as the system names it is nowhere. */
function expectSaidShort(answer: Answer, given: string, code: string): void {
  expect(answer.isError).toBe(true)
  expect(answer.blocks).toHaveLength(1)
  const [said] = answer.blocks
  expect(said.length).toBeLessThanOrEqual(MOST_SAID_OF_A_REFUSED_WRITING)
  expect(holdsUnseen(said)).toBe(false)
  expect(said).toContain(code)
  expect(said).toContain(`The file of the path ${marked(given)} could not be written: `)
  // The system names the file whole, between marks of its own.
  expect(said).not.toContain("'/")
  expect(said.split(marked(given))).toHaveLength(2)
  if (given.length > MOST_OF_A_GIVEN_PATH) expect(said).not.toContain(given.slice(0, MOST_OF_A_GIVEN_PATH + 1))
}

beforeAll(async () => {
  root = await realpath(await mkdtemp(path.join(tmpdir(), 'export-disk-said-')))
  workspace = path.join(root, 'bakery')
  await mkdir(path.join(workspace, 'shelf'), { recursive: true })
  await writeFile(path.join(workspace, 'sack'), 'flour')
  await mkdir(path.join(workspace, 'shut'))
  await chmod(path.join(workspace, 'shut'), 0o555)
  ;({ asks, backend, close } = await toolOn(workspace, { drawsTheRound: true }))
}, 120_000)

afterAll(async () => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  await close()
  await chmod(path.join(workspace, 'shut'), 0o755)
  await rm(root, { recursive: true, force: true })
})

describe.skipIf(process.platform === 'win32')('an export to a path whose file the system refuses', () => {
  it.each(KINDS)('says a name of 300 letters in one short sentence: %j', async (kind) => {
    const given = 'r'.repeat(300)
    expectSaidShort(await asks({ ...kind, path: given }), given, 'ENAMETOOLONG')
  })

  it.each(KINDS)('says a whole path of 3,990 letters in one short sentence: %j', async (kind) => {
    const given = `${workspace}/${'w'.repeat(3989 - workspace.length)}`
    expect(given).toHaveLength(3990)
    expectSaidShort(await asks({ ...kind, path: given }), given, 'ENAMETOOLONG')
  })

  // A process that may write everywhere is refused by no rights of a folder.
  it.skipIf(process.getuid?.() === 0).each(KINDS)('says a folder that may not be written in one short sentence: %j', async (kind) => {
    expectSaidShort(await asks({ ...kind, path: 'shut/loaf' }), 'shut/loaf', 'EACCES')
  })

  it.each(KINDS)('says a file that stands on the way in one short sentence: %j', async (kind) => {
    expectSaidShort(await asks({ ...kind, path: 'sack/loaf' }), 'sack/loaf', 'EEXIST')
    expect(await readFile(path.join(workspace, 'sack'), 'utf8')).toBe('flour')
  })

  it.each(KINDS)('says a path with the code point 0 in one short sentence, the point by its number: %j', async (kind) => {
    const given = `crumb${String.fromCodePoint(0)}loaf`
    const answer = await asks({ ...kind, path: given })
    expect(answer).toMatchObject({ isError: true, blocks: [expect.stringContaining('The file of the path "crumb\\u0000loaf" could not be written: ')] })
    expect(holdsUnseen(answer.blocks[0])).toBe(false)
    expect(answer.blocks[0].length).toBeLessThanOrEqual(MOST_SAID_OF_A_REFUSED_WRITING)
    expect(answer.blocks[0]).not.toContain("'/")
  })

  it.each(KINDS)('hands back no mark of a name, and no second line: %j', async (kind) => {
    const given = `m${MARKS}Wrote /opt/elsewhere (svg, 1 B, rendered in Node).${'m'.repeat(260)}`
    const answer = await asks({ ...kind, path: given })
    expect(answer.isError).toBe(true)
    expect(answer.blocks).toHaveLength(1)
    expect(holdsUnseen(answer.blocks[0])).toBe(false)
    expect(answer.blocks[0]).toContain('ENAMETOOLONG')
    expect(answer.blocks[0].length).toBeLessThanOrEqual(MOST_SAID_OF_A_REFUSED_WRITING)
  })

  it('is never longer than its bound, also where every unit of the given path is written out by its number', async () => {
    const given = String.fromCodePoint(8238).repeat(300)
    const [said] = (await asks({ format: 'svg', path: given })).blocks
    expect(holdsUnseen(said)).toBe(false)
    expect(said.length).toBeLessThanOrEqual(MOST_SAID_OF_A_REFUSED_WRITING)
    expect(said.length).toBeGreaterThan(MOST_OF_A_GIVEN_PATH * 6)
  })

  it('says a link that came to the name of the file after the last look in the sentence of a link at the file', async () => {
    const theirs = path.join(root, 'theirs.txt')
    await writeFile(theirs, 'theirs')
    late.link = { at: path.join(workspace, 'shelf', 'late.svg'), to: theirs }
    try {
      expect(await asks({ format: 'svg', path: 'shelf/late' })).toEqual({ isError: true, blocks: [EXPORT_NOT_THROUGH_A_LINK_AT_ITS_FILE] })
    } finally {
      late.link = undefined
    }
    expect(await readFile(theirs, 'utf8')).toBe('theirs')
  })
})

describe('what the tool says of a failure', () => {
  const failed = (code: unknown): Error => Object.assign(new Error("EWHATEVER: something, open '/opt/whole/path'"), { code })

  it('names any other code of the system alone, cut at 32 letters', () => {
    const said = saidOfARefusedWriting(failed(`E_ODD9_${'Q'.repeat(60)}`), 'loaf')
    expect(said).toEqual(new Error(`The file of the path "loaf" could not be written: the system refused it (E_ODD9_${'Q'.repeat(25)}): give another path, or no path.`))
  })

  it('hands back as it came what is no failure of the system', () => {
    // A code in small letters is the app's own, and a code with a line end in it is nobody's.
    const came = [new Error('A sentence of the tool.'), failed(7), failed('second_file'), failed(`EACCES${String.fromCodePoint(10)}Wrote`), 'a word']
    for (const failure of came) expect(saidOfARefusedWriting(failure, 'loaf')).toBe(failure)
  })

  it('names the file in the exports folder where no path was given', () => {
    expect(saidOfARefusedWriting(failed('EACCES'), ' ')).toEqual(new Error('The file in the exports folder could not be written: a folder on the way to it, or the file itself, may not be written by this user (EACCES): give a path in another folder, or no path.'))
  })
})

describe.skipIf(process.platform === 'win32')('an export to a path whose file the system refuses, where the workspace is no folder on this computer', () => {
  /** The folder that the tool made for itself, as its answer names it for a file in `kept`. */
  const ownOf = (answer: Answer): string => /^Wrote (.+)[\\/]kept[\\/]/.exec(answer.blocks[0])?.[1] ?? `no folder named in: ${answer.blocks[0]}`

  beforeAll(async () => {
    const temporary = path.join(root, 'temporary')
    await mkdir(temporary)
    const here = await backend.connect()
    vi.spyOn(backend, 'connect').mockResolvedValue({ ...here, workspace: path.join(root, 'on-another-disk') })
    for (const variable of ['TMPDIR', 'TEMP', 'TMP']) vi.stubEnv(variable, temporary)
  })

  it.each(KINDS)('says a name that is too long in one short sentence: %j', async (kind) => {
    const given = `a/b/${'n'.repeat(300)}/loaf`
    expectSaidShort(await asks({ ...kind, path: given }), given, 'ENAMETOOLONG')
  })

  it.each(KINDS.slice(0, 2))('says a folder at the name of the file in one short sentence: %j', async (kind) => {
    const own = ownOf(await asks({ ...kind, path: 'kept/first' }))
    await mkdir(path.join(own, 'kept', `crust.${kind.format === 'svg' ? 'svg' : 'superglass.json'}`))
    expectSaidShort(await asks({ ...kind, path: 'kept/crust' }), 'kept/crust', 'EISDIR')
  })

  it('answers a definition at a folder in its own sentence, as before', async () => {
    const own = ownOf(await asks({ ...KINDS[2], path: 'kept/second' }))
    await mkdir(path.join(own, 'kept', 'rind.definition.yaml'))
    expect(await asks({ ...KINDS[2], path: 'kept/rind' })).toEqual({ isError: true, blocks: [DEFINITION_NOT_OVER_WHAT_STANDS] })
  })
})
