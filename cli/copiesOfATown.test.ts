import { copyFile, mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { startServer } from '../server'
import { EXIT } from './errors'
import { arch3d } from './host/testing'

/** A town of six diagrams, some of which hold copies of others: what each command answers, from the change of one of them to the last copy that is up to date. */

let root: string
let dir: string

const box = (label: string): object => ({ op: 'addShape', kind: 'box', label })
const insert = (from: string, shape: string): object => ({ op: 'insertDiagram', from, shape })
const typed = (args: string[], ops?: unknown): Promise<{ code: number; out: string; err: string }> => arch3d(root, args, ops === undefined ? {} : { stdin: JSON.stringify(ops) })
const textOf = (id: string): Promise<string> => readFile(path.join(dir, `${id}.superglass.json`), 'utf8')
/** How the line to type goes on, before the place. */
const LINE = 'npx superglass apply --all -'
const lineWith = (out: string, words: string): string[] => out.split('\n').filter((line) => line.includes(words))

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'cli-copies-town-'))
  dir = path.join(root, 'town')
  await mkdir(dir)
  const made: Array<[string, object[]]> = [
    ['bakery', [box('Oven')]],
    ['mill', [box('Stone')]],
    ['harbour', [box('Quay')]],
    ['street', [box('Bread'), insert('bakery', 'Bread')]],
    ['market', [box('Bread'), box('Flour'), insert('bakery', 'Bread'), insert('mill', 'Flour')]],
    ['town', [box('High street'), insert('street', 'High street')]],
  ]
  for (const [id, ops] of made) expect((await typed(['new', id, '--id', id, '--from-ops', '-', '--dir', dir], ops)).code).toBe(EXIT.ok)
}, 60_000)

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

/** The folder, or a server on it. */
async function by<T>(where: string, work: (place: string[]) => Promise<T>): Promise<T> {
  if (where === 'folder') return work(['--dir', dir])
  const server = await startServer({ dir, port: 0, host: '127.0.0.1' })
  try {
    return await work(['--server', server.url])
  } finally {
    await server.close()
  }
}

it.each(['folder', 'server'])('leads from a change of the bakery to the last copy that is up to date, by a %s', async (where) => {
  await by(where, async (at) => {
    const changed = await typed(['apply', 'bakery', '-', ...at], [box('Shelf')])
    expect(changed.out.split('\n').at(-1)).toBe(`Copies of this diagram are in market and street, and they are behind now. This brings every copy up to date: echo '[{"op":"updateFromOriginal"}]' | ${LINE} ${at[0]} "${at[1]}"`)

    const found = await typed(['check', 'street', ...at])
    expect(lineWith(found.out, 'is behind')).toEqual(['- [g1] The copy of "bakery" (bakery) inside "Bread" (n1) is behind: the original has changed. { "op": "updateFromOriginal", "diagram": "g1" } brings it up to date. The places and the looks given here stay.'])
    // The town is behind once the street that it copied has changed.
    expect(lineWith((await typed(['check', 'town', ...at])).out, 'behind')).toEqual([])

    const [mill, harbour] = [await textOf('mill'), await textOf('harbour')]
    const all = await typed(['apply', '--all', '-', ...at], [{ op: 'updateFromOriginal' }])
    expect([all.code, all.out]).toEqual([EXIT.ok, 'Applied the batch to 6 of 6 diagrams: each takes all of it or none. 3 changed.\nChanged: market (g1 from bakery), street (g1 from bakery), town (g1 from street).'])
    expect([await textOf('mill'), await textOf('harbour')]).toEqual([mill, harbour])
    for (const id of ['street', 'market', 'town']) {
      expect(await textOf(id)).toContain('"Shelf"')
      expect(lineWith((await typed(['check', id, ...at])).out, 'behind')).toEqual([])
    }
  })
}, 90_000)

it('says at the end of a batch for several which copies are left behind, and nothing of a change of looks', async () => {
  const ran = await typed(['apply', '--to', 'bakery,mill', '-', '--dir', dir], [box('Lamp')])
  expect(ran.out.split('\n').slice(1)).toEqual(['Changed: bakery, mill.', `Copies in market and street are behind their originals now. This brings every copy up to date: echo '[{"op":"updateFromOriginal"}]' | ${LINE} --dir "${dir}"`])
  expect((await typed(['layout', 'bakery', '--dir', dir])).out).not.toContain('behind')
}, 60_000)

it('says it under --json, and after a drawing took the place of an original', async () => {
  const changed = await typed(['add-shape', 'bakery', '--label', 'Shelf', '--json', '--dir', dir])
  expect(JSON.parse(changed.out).copies).toEqual({ behind: ['market', 'street'], say: expect.stringContaining('they are behind now') })
  const anew = await typed(['new', 'mill', '--id', 'mill', '--replace', '--from-ops', '-', '--dir', dir], [box('Wheel')])
  expect(anew.out).toContain('A copy of this diagram is in market, and it is behind now.')
}, 60_000)

it('goes by the folder of a file that is given by its path', async () => {
  const file = (id: string): string => path.join(dir, `${id}.superglass.json`)
  const changed = await typed(['apply', file('mill'), '-'], [box('Wheel')])
  expect(changed.out.split('\n').at(-1)).toBe(`A copy of this diagram is in market, and it is behind now. This brings every copy up to date: echo '[{"op":"updateFromOriginal"}]' | ${LINE} --dir "${dir}"`)
  expect(lineWith((await typed(['check', file('market')])).out, 'is behind')).toHaveLength(1)
}, 60_000)

it.each(['folder', 'server'])('leaves a drawing that came by another way as it is, and names nothing that it does not say itself, by a %s', async (where) => {
  // It lies in the folder under an id that no operation made: it says of itself what it is a copy of.
  await copyFile(path.join(dir, 'street.superglass.json'), path.join(dir, 'guest.superglass.json'))
  // The street that this one is a copy of changes in the run.
  await copyFile(path.join(dir, 'town.superglass.json'), path.join(dir, 'visitor.superglass.json'))
  const guest = await textOf('guest')
  await by(where, async (at) => {
    const changed = await typed(['apply', 'bakery', '-', ...at], [box('Shelf')])
    expect(changed.out).not.toContain('guest')
    const found = await typed(['check', 'guest', ...at])
    expect(found.out).not.toMatch(/behind|a copy/)
    const tried = await typed(['apply', '--all', '-', '--dry-run', ...at], [{ op: 'updateFromOriginal' }])
    for (const id of ['guest', 'visitor']) expect(lineWith(tried.out, id)).toEqual([expect.stringMatching(/^(guest|visitor|guest, visitor): 1 warning: g1 says that it is a copy/)])
    expect(lineWith(tried.out, 'would change, so more')).toEqual([expect.stringMatching(/^town: /)])
    const all = await typed(['apply', '--all', '-', ...at], [{ op: 'updateFromOriginal' }])
    expect(lineWith(all.out, 'guest')).toEqual([expect.stringMatching(/^guest: 1 warning: g1 says that it is a copy of "bakery", and this workspace did not put it there: it stays as it is\./)])
    expect(await textOf('guest')).toBe(guest)
    const alone = await typed(['apply', 'guest', '-', ...at], [{ op: 'updateFromOriginal' }])
    expect([alone.code, await textOf('guest')]).toEqual([EXIT.ok, expect.stringContaining('"Shelf"')])
  })
}, 90_000)

it('keeps what it noted in one file of the folder', async () => {
  expect((await readdir(dir)).filter((name) => name.startsWith('.copies'))).toEqual(['.copies.json'])
})
