import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { scaffoldOf, scaffoldSays } from '../../src/api/scaffold'
import { example } from '../../src/api/scaffold/testkit'
import { createDocument } from '../../src/model/defaults'
import type { ArchDocument } from '../../src/model/types'
import { serializeDocument } from '../../src/model/validate'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { run } from '../run'

/** `superglass scaffold`: a drawing's file in, a folder out. */

let root: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-scaffold-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

async function scaffold(...args: string[]): Promise<{ code: number; out: string; err: string; json: () => any }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => undefined, readStdin: async () => '', env: { ARCH3D_NO_BROWSER: '1', ARCH3D_PORT: '1' }, cwd: root, home: root }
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
    expect(await readFile(path.join(out, 'docs/drawing.arch3d.json'), 'utf8')).toBe(serializeDocument(doc))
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
    expect(Object.keys(json)).toEqual(['out', 'files', 'shapes', 'toWrite', 'written', 'kept', 'left', 'nowSaysElse', 'unwritable'])
    expect(json).toMatchObject({ out: path.join(root, 'as-json'), shapes: 78, toWrite: 128, written: 45, kept: [], left: [] })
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

  it('says its own sentence for a drawing that is not there', async () => {
    expect((await scaffold('./no-such.superglass.json', '--out', './none')).code).toBe(EXIT.notFound)
  })
})
