import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { scaffoldOf, scaffoldSays } from '../../src/api/scaffold'
import { NAMES_READ, readMark } from '../../src/api/scaffold/mark'
import { example, OTHER_NAMES } from '../../src/api/scaffold/testkit'
import { fileTooLong } from '../../src/api/tooLongSaid'
import { createDocument } from '../../src/model/defaults'
import type { ArchDocument } from '../../src/model/types'
import { LIMITS, serializeDocument, writtenTooLong } from '../../src/model/validate'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { run } from '../run'
import { writeStarter } from '../scaffoldFolder'

/** `superglass scaffold`: a drawing's file in, a folder out. */

let root: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-scaffold-'))
})

const REAL = LIMITS.text
const bound = (most: number): void => {
  ;(LIMITS as { text: number }).text = most
}

afterEach(() => bound(REAL))

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

async function scaffold(...args: string[]): Promise<{ code: number; out: string; err: string; json: () => any }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => undefined, readStdin: async () => '', env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' }, cwd: root, home: root }
  const code = await run(['scaffold', ...args, '--dir', path.join(root, 'diagrams')], io)
  return { code, out: out.join('\n'), err: err.join('\n'), json: () => JSON.parse(out.join('\n')) }
}

/** A drawing saved as a file under the scratch folder, by the name the app gives its files. */
async function saved(doc: ArchDocument, name: string): Promise<string> {
  const file = path.join(root, `${name}.superglass.json`)
  await writeFile(file, serializeDocument(doc))
  return file
}

describe('superglass scaffold', () => {
  it('writes the folder from a file and answers the head line, the tree, then where it wrote', async () => {
    const doc = example()
    const file = await saved(doc, 'AI software factory')
    const out = path.join(root, 'starter')
    const ran = await scaffold(file, '--out', './starter')
    expect(ran.code).toBe(EXIT.ok)
    expect(ran.out).toBe([...scaffoldSays(scaffoldOf(doc)), '', `Written to ${out}. The README's first paragraph says how to list the places.`].join('\n'))
    expect(ran.out.split('\n')[0]).toBe('46 files, made from 78 shapes that work. 128 places are left for a person to write.')
    expect(await readFile(path.join(out, 'agents/coding-agent/instructions.md'), 'utf8')).toContain('TO WRITE: what this agent is told to do.')
    expect(await readFile(path.join(out, 'docs/drawing.superglass.json'), 'utf8')).toBe(serializeDocument(doc))
  })

  it('a new starter has the mark file and the drawing of today’s word: in its folder, in the tree that the command says, in the README’s row of the mark file and in its paragraph on docs', async () => {
    const [today] = NAMES_READ
    const underAnyWord = NAMES_READ.flatMap((names) => [names.markFile, names.drawingFile])
    const out = path.join(root, 'of-today')
    const ran = await scaffold(await saved(example(), 'of today'), '--out', out)
    expect(ran.code).toBe(EXIT.ok)
    const lies = await readdir(out, { recursive: true })
    expect(lies.filter((file) => underAnyWord.includes(file)).sort()).toEqual([today.markFile, today.drawingFile].sort())
    expect(ran.out.split('\n')).toEqual(expect.arrayContaining([today.markFile, `  ${path.basename(today.drawingFile)}`]))
    const readme = await readFile(path.join(out, 'README.md'), 'utf8')
    expect(readme).toContain(`| \`${today.markFile}\` |`)
    expect(readme).toContain(`\`${today.drawingFile}\` is the drawing whole`)
  })

  it('writes nothing on a dry run: the folder is not made', async () => {
    const ran = await scaffold(await saved(example(), 'dry'), '--out', './never', '--dry-run')
    expect(ran.code).toBe(EXIT.ok)
    expect(ran.out.split('\n').slice(-2)).toEqual(['', 'A dry run: nothing was written.'])
    expect(ran.out.split('\n')[0]).toBe('46 files, made from 78 shapes that work. 128 places are left for a person to write.')
    expect(await readdir(root)).not.toContain('never')
  })

  it('names the folder after the drawing when --out is absent', async () => {
    const ran = await scaffold(await saved({ ...example('ticket-to-pull-request'), name: 'Ticket line: 2nd try' }, 'ticket'), '--json')
    expect(ran.json().out).toBe(path.join(root, 'ticket-line-2nd-try'))
    expect(await readdir(path.join(root, 'ticket-line-2nd-try'))).toContain('README.md')
  })

  it('answers --json with paths and counts and never a text', async () => {
    const json = (await scaffold(await saved(example(), 'json'), '--out', './as-json', '--json')).json()
    expect(Object.keys(json)).toEqual(['out', 'files', 'shapes', 'toWrite', 'written', 'kept', 'left', 'nowSaysElse', 'unwritable', 'keptProperties', 'keptPropertiesCount'])
    expect(json).toMatchObject({ out: path.join(root, 'as-json'), shapes: 78, toWrite: 128, written: 45, kept: [], left: [], keptProperties: [], keptPropertiesCount: 0 })
    expect(json.files).toHaveLength(46)
    expect(json.files[0]).toEqual({ path: 'README.md', toWrite: 0 })
    expect(JSON.stringify(json)).not.toContain('TO WRITE')
  })

  it('says with --force what it wrote, kept and left, and names a kept page the drawing has moved on from', async () => {
    const doc = example()
    const file = await saved(doc, 'again')
    await scaffold(file, '--out', './again')
    await writeFile(path.join(root, 'again/agents/coding-agent/README.md'), 'ours\n')
    const agent = Object.values(doc.nodes).find((node) => node.label === 'Coding agent')
    if (agent) agent.factory = { facts: { owner: 'Platform team' } }
    await saved(doc, 'again')
    const ran = await scaffold(file, '--out', './again', '--force')
    expect(ran.out.split('\n').slice(-5)).toEqual([
      'Written: 44 files.',
      'Kept as a person left them: 1 file: agents/coding-agent/README.md.',
      'Left, though the drawing no longer gives them: 0 files.',
      'Kept, and the drawing now says something else: 1 file: agents/coding-agent/README.md. Write a second folder with --out to read them as the drawing has them now.',
      `Written to ${path.join(root, 'again')}. The README's first paragraph says how to list the places.`,
    ])
    expect((await scaffold(file, '--out', './again', '--force', '--json')).json()).toMatchObject({ written: 44, kept: ['agents/coding-agent/README.md'], nowSaysElse: ['agents/coding-agent/README.md'] })
  })

  it('writes a starter of the names that are not written again under its own names: the tree, the README and the mark file say them, a dry run says them too, and the folder gains no file', async () => {
    const doc = example()
    const file = await saved(doc, 'other names')
    const out = path.join(root, 'other-names')
    const made = scaffoldOf(doc, { names: OTHER_NAMES })
    await writeStarter(out, made.files, false)
    const before = (await readdir(out, { recursive: true })).sort()
    const tree = scaffoldSays(made)
    expect(tree).toEqual(expect.arrayContaining([OTHER_NAMES.markFile, `  ${path.basename(OTHER_NAMES.drawingFile)}`]))
    expect((await scaffold(file, '--out', out, '--dry-run')).out).toBe([...tree, '', 'A dry run: nothing was written.'].join('\n'))
    const again = await scaffold(file, '--out', out, '--force')
    expect([again.code, again.out.split('\n').slice(0, tree.length)]).toEqual([EXIT.ok, tree])
    expect(again.out.split('\n').slice(tree.length + 1, tree.length + 4)).toEqual(['Written: 45 files.', 'Kept as a person left them: 0 files.', 'Left, though the drawing no longer gives them: 0 files.'])
    expect((await readdir(out, { recursive: true })).sort()).toEqual(before)
    const readme = await readFile(path.join(out, 'README.md'), 'utf8')
    expect(readme).toContain(`| \`${OTHER_NAMES.markFile}\` |`)
    expect(readme).toContain(`\`${OTHER_NAMES.drawingFile}\` is the drawing whole`)
    expect(Object.keys(readMark(await readFile(path.join(out, OTHER_NAMES.markFile), 'utf8'))?.files ?? {})).toContain(OTHER_NAMES.drawingFile)
  })

  it('says which files it could not write and what to look at, and names them with --json', async () => {
    const file = await saved(example(), 'in the way')
    const out = path.join(root, 'in-the-way')
    await scaffold(file, '--out', out)
    await rename(path.join(out, 'tests'), path.join(out, 'tests-away'))
    await writeFile(path.join(out, 'tests'), 'ours\n')
    const ran = await scaffold(file, '--out', out, '--force')
    expect(ran.code).toBe(EXIT.ok)
    expect(ran.out.split('\n').slice(-2)).toEqual([
      'Could not be written: 2 files: tests/unit-tests.md, tests/evals.md. See that each can be written (a file may be read-only, or a file may stand where a folder belongs), then use --force again.',
      `Written to ${out}. The README's first paragraph says how to list the places.`,
    ])
    expect((await scaffold(file, '--out', out, '--force', '--json')).json().unwritable).toEqual(['tests/unit-tests.md', 'tests/evals.md'])
  })

  it('refuses, with exit 4 and nothing written: a folder that holds a file, an earlier starter without --force, a path that is a file', async () => {
    const file = await saved(example(), 'refused')
    await mkdir(path.join(root, 'taken'))
    await writeFile(path.join(root, 'taken/mine.txt'), 'mine')
    await scaffold(file, '--out', './made')
    const cases: Array<[string, string]> = [
      ['./taken', `${path.join(root, 'taken')} holds files that are not a starter repository's, so it is left alone. Nothing was written.`],
      ['./made', `${path.join(root, 'made')} holds a starter repository made earlier. Use --force to write it again: files a person changed are kept.`],
      [file, `${file} exists and is not a folder. Nothing was written.`],
    ]
    for (const [out, sentence] of cases) {
      const ran = await scaffold(file, '--out', out)
      expect([ran.code, ran.err]).toEqual([EXIT.refused, expect.stringContaining(sentence)])
    }
    expect(await readdir(path.join(root, 'taken'))).toEqual(['mine.txt'])
  })

  it('refuses a drawing with no shapes in the one sentence every door says, and a word that is no phase', async () => {
    const empty = await scaffold(await saved(createDocument('Empty line'), 'empty'), '--out', './empty')
    expect([empty.code, empty.err]).toEqual([EXIT.refused, expect.stringContaining('Empty line has no shapes: there is nothing to make a starter repository from.')])
    expect(await readdir(root)).not.toContain('empty')
    const phases = await saved(example('ticket-in-three-phases'), 'phases')
    const later = await scaffold(phases, '--out', './later', '--phase', 'Later')
    expect([later.code, later.err]).toEqual([EXIT.refused, expect.stringContaining('"Later" is no phase of this drawing. Its phases are "Today", "Pilot" and "Scale".')])
    const today = await scaffold(phases, '--out', './today', '--phase', 'today', '--json')
    expect(today.json().files.map((one: { path: string }) => one.path)).not.toContain('agents/reviewer-agent/README.md')
  })

  it('asks for a folder: --out - is a mistake on the command line', async () => {
    const ran = await scaffold(await saved(example(), 'stdout'), '--out', '-')
    expect([ran.code, ran.err]).toEqual([EXIT.usage, expect.stringContaining('--out names a folder')])
  })

  it('names the folder after the drawing without the characters that nobody sees', async () => {
    const doc = example()
    doc.name = `Quiet${String.fromCodePoint(0x3164)} line${String.fromCodePoint(0x202e)}`
    const ran = await scaffold(await saved(doc, 'quiet'))
    expect(ran.code).toBe(0)
    expect((await readdir(root)).filter((name) => name.startsWith('quiet') && !name.endsWith('.json'))).toEqual(['quiet-line'])
  })

  it('says its own sentence for a drawing that is not there', async () => {
    expect((await scaffold('./no-such.superglass.json', '--out', './none')).code).toBe(EXIT.notFound)
  })

  it.each([[[]], [['--dry-run']], [['--force']]])('refuses a drawing whose file would be longer than a drawing file may be, with %j: exit 4, one sentence, and no folder is made', async (options) => {
    const doc = example()
    const written = serializeDocument(doc)
    const file = path.join(root, `in one line ${options.length}${options.join('')}.superglass.json`)
    await writeFile(file, JSON.stringify(JSON.parse(written)))
    const out = path.join(root, `too-long${options.join('')}`)
    bound(written.length - 1)
    const found = writtenTooLong(doc)
    if (found === undefined) throw new Error('The drawing fits the lowered bound.')

    const ran = await scaffold(file, '--out', out, ...options)
    expect([ran.code, ran.err, ran.out]).toEqual([EXIT.refused, `superglass: ${fileTooLong(found, 'written')}`, ''])
    expect(await readdir(root)).not.toContain(path.basename(out))
  })
})
