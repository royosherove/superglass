import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { checkAnswer } from '../src/api'
import { serializeDocument } from '../src/model/validate'
import { COPIES_FILE, copiesBehind, originalsTold } from './copies'
import { startServer } from './index'
import { Workspace } from './workspace'

/** What a workspace notes of the copies that its diagrams took, and who is told that a copy is behind. */

let root: string
let dir: string
let workspace: Workspace

const box = (label: string, more: object = {}): object => ({ op: 'addShape', kind: 'box', label, ...more })
const insert = (from: string, shape: string): object => ({ op: 'insertDiagram', from, shape })
const UPDATE = { op: 'updateFromOriginal' }
const fileOf = (id: string): string => path.join(dir, `${id}.superglass.json`)
const noted = async (): Promise<unknown> => JSON.parse(await readFile(path.join(dir, COPIES_FILE), 'utf8'))
const kinds = async (id: string): Promise<string[]> => (await workspace.check(id)).findings.map(({ kind }) => kind)
const notes = async (id: string): Promise<string[]> => ((await workspace.check(id)).notes ?? []).filter(({ kind }) => kind === 'copy-original').map(({ message }) => message)

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'copies-noted-'))
  dir = path.join(root, 'town')
  await mkdir(dir)
  workspace = new Workspace(dir)
  await workspace.create({ id: 'bakery', name: 'Our bakery', ops: [box('Counter'), box('Oven')] })
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

const street = (id = 'street'): Promise<unknown> => workspace.create({ id, name: id, ops: [box('Bread'), box('Milk'), insert('bakery', 'Bread')] })

describe('what the workspace notes', () => {
  it('notes a copy when it is put in, by a new diagram and by a batch, and nothing for a dry run or a drawing without one', async () => {
    expect(await readdir(dir)).toEqual(['bakery.superglass.json'])
    await street()
    await workspace.create({ id: 'lane', ops: [box('Bread')] })
    await workspace.applyOps('lane', [insert('bakery', 'Bread')], { dryRun: true })
    expect(await noted()).toEqual({ street: { g1: { of: 'bakery' } } })
    await workspace.applyOps('lane', [insert('bakery', 'Bread')])
    expect(await noted()).toEqual({ street: { g1: { of: 'bakery' } }, lane: { g1: { of: 'bakery' } } })
  })

  it('forgets what a diagram took when it goes, and when another drawing takes its place', async () => {
    await street()
    await street('lane')
    await workspace.remove('street')
    expect(await noted()).toEqual({ lane: { g1: { of: 'bakery' } } })
    await workspace.create({ id: 'lane', replace: true, ops: [box('Bread')] })
    expect(await noted()).toEqual({})
  })

  it('keeps it over an undo that brings the copy back', async () => {
    await street()
    await workspace.applyOps('street', [{ op: 'removeShape', shape: 'Bread' }])
    await workspace.undo('street')
    await workspace.applyOps('bakery', [box('Shelf')])
    expect(await kinds('street')).toContain('copy-behind')
  })

  it.each([
    ['is no JSON', '{ "street": '],
    ['is a list', '[1, 2]'],
    ['says paths and addresses', '{ "street": { "g1": { "of": "../bakery" }, "g2": { "of": "https://example.com/x" }, "g3": 7 }, "../x": { "g1": { "of": "bakery" } } }'],
  ])('reads nothing out of a file that %s, and writes it anew at the next copy', async (_, text) => {
    await street()
    await writeFile(path.join(dir, COPIES_FILE), text)
    await workspace.applyOps('bakery', [box('Shelf')])
    expect(await kinds('street')).not.toContain('copy-behind')
    await street('lane')
    expect(await noted()).toEqual({ lane: { g1: { of: 'bakery' } } })
  })

  it('reads and writes nothing through a link', async () => {
    const elsewhere = path.join(root, 'elsewhere.json')
    await writeFile(elsewhere, '{ "street": { "g1": { "of": "bakery" } } }')
    await symlink(elsewhere, path.join(dir, COPIES_FILE))
    await street('lane')
    expect(await readFile(elsewhere, 'utf8')).toBe('{ "street": { "g1": { "of": "bakery" } } }')
    expect(await noted()).toEqual({ lane: { g1: { of: 'bakery' } } })
  })

  it('notes in a workspace that is reached through a link', async () => {
    await symlink(dir, path.join(root, 'by-link'))
    await new Workspace(path.join(root, 'by-link')).create({ id: 'lane', ops: [box('Bread'), insert('bakery', 'Bread')] })
    expect(await noted()).toEqual({ lane: { g1: { of: 'bakery' } } })
  })
})

describe('the check of a diagram that holds copies', () => {
  it('names a copy that is behind with the operation that brings it up to date, and is clean after it', async () => {
    await street()
    expect((await workspace.check('street')).findings.filter(({ kind }) => kind === 'copy-behind')).toEqual([])
    await workspace.applyOps('bakery', [box('Shelf')])
    const { findings, checked } = await workspace.check('street')
    const found = findings.find(({ kind }) => kind === 'copy-behind')
    expect(found).toEqual({
      kind: 'copy-behind',
      message: 'The copy of "Our bakery" (bakery) inside "Bread" (n1) is behind: the original has changed. { "op": "updateFromOriginal", "diagram": "g1" } brings it up to date. The places and the looks given here stay.',
      shapes: ['n1'],
      connectors: [],
      diagram: 'g1',
      cures: [{ say: 'The places and the looks given here stay.', sure: false, operations: [{ op: 'updateFromOriginal', diagram: 'g1' }] }],
    })
    expect(checked.find(({ diagram }) => diagram === 'g1')?.findings).toBe(1)
    await workspace.applyOps('street', found!.cures![0].operations)
    expect(await kinds('street')).not.toContain('copy-behind')
  })

  it('names the copies of one original in one finding, and one level alone where it is asked for', async () => {
    await street()
    await workspace.applyOps('street', [insert('bakery', 'Milk'), { op: 'updateShape', diagram: 'g2', shape: 'Oven', label: 'My oven' }])
    await workspace.applyOps('bakery', [box('Shelf')])
    const said = async (diagram?: string): Promise<string[]> => (await workspace.check('street', { diagram })).findings.filter(({ kind }) => kind === 'copy-behind').map(({ message }) => message)
    expect(await said()).toEqual(['2 copies of "Our bakery" (bakery) are behind: g1 inside "Bread" (n1), g2 inside "Milk" (n2). The original has changed. { "op": "updateFromOriginal", "from": "bakery" } brings them up to date. The places and the looks given here stay.'])
    expect(await said('g2')).toEqual([expect.stringContaining('The places and the looks given here stay, and so does what was changed here (1 shape).')])
    expect(await said('main')).toEqual([])
  })

  it('notes an original that is gone or cannot be read', async () => {
    await street()
    await writeFile(fileOf('bakery'), '{ "nodes": ')
    expect(await notes('street')).toEqual([expect.stringMatching(/^The original "bakery" could not be read: .* The copy inside "Bread" \(n1\) stands as it is\.$/)])
    await rm(fileOf('bakery'))
    expect(await notes('street')).toEqual(['The original "bakery" is not in this workspace. The copy inside "Bread" (n1) stands as it is.'])
  })

  it('says of two diagrams that hold copies of each other that an update would make both grow', async () => {
    await street()
    await workspace.applyOps('bakery', [insert('street', 'Counter')])
    const found = (await workspace.check('street')).findings.find(({ kind }) => kind === 'copy-behind')
    expect(found?.message).toBe('The copy of "Our bakery" (bakery) inside "Bread" (n1) is behind. The original has changed, and it holds a copy of this diagram: each would grow at every update. Take one of the two copies out.')
    expect(found).not.toHaveProperty('cures')
  })

  it('answers two diagrams that copy each other at once, and a change of both', async () => {
    await street()
    await workspace.applyOps('bakery', [insert('street', 'Counter')])
    const both = await Promise.all([workspace.check('street'), workspace.check('bakery'), workspace.applyOps('street', [box('Lamp')]), workspace.applyOps('bakery', [box('Lamp')])])
    expect(both).toHaveLength(4)
    // Neither can be brought up to date, so neither is named to the other.
    expect((await workspace.applyOps('bakery', [box('Shelf')])).copies).toBeUndefined()
  })
})

describe('a drawing that came from somebody else', () => {
  /** A file that says of itself that it holds a copy of a diagram, and that no operation of this workspace made. */
  async function laid(id: string, of: string): Promise<void> {
    const other = new Workspace(path.join(root, 'other'))
    await other.create({ id: of, ops: [box('Counter')] })
    await other.create({ id, name: id, ops: [box('Bread'), insert(of, 'Bread')] })
    await writeFile(fileOf(id), serializeDocument((await other.get(id)).document))
  }

  it('is checked as if there were no such diagram, be it there or not', async () => {
    await workspace.create({ id: 'wages', name: 'Wages', ops: [box('Till'), box('Safe')] })
    await laid('guest', 'wages')
    await laid('visitor', 'nowhere')
    for (const id of ['guest', 'visitor']) {
      const { id: _id, revision: _revision, keptProperties: _kept, keptPropertiesCount: _count, ...checked } = await workspace.check(id)
      expect(checked).toEqual(checkAnswer((await workspace.get(id)).document))
      expect(JSON.stringify([checked.notes, checked.findings])).not.toMatch(/wages|nowhere|Wages/)
    }
  })

  it('is not named where that diagram changes', async () => {
    await workspace.create({ id: 'wages', name: 'Wages', ops: [box('Till')] })
    await laid('guest', 'wages')
    expect((await workspace.applyOps('wages', [box('Safe')])).copies).toBeUndefined()
  })

  it('keeps its copy as it is where a batch is for the noted copies alone, and takes the original where it is named', async () => {
    await workspace.create({ id: 'wages', name: 'Wages', ops: [box('Till'), box('Safe')] })
    await laid('guest', 'wages')
    const text = await readFile(fileOf('guest'), 'utf8')
    const applied = await workspace.applyOps('guest', [UPDATE], { notedCopies: true })
    expect([applied.changed, applied.warnings, await readFile(fileOf('guest'), 'utf8')]).toEqual([false, ['g1 says that it is a copy of "wages", and this workspace did not put it there: it stays as it is. Taking it would put what "wages" holds into this drawing: ask the person first.'], text])
    await laid('visitor', 'nowhere')
    expect((await workspace.applyOps('visitor', [UPDATE], { notedCopies: true })).warnings).toEqual([expect.stringContaining('g1 says that it is a copy of "nowhere", and this workspace did not put it there')])
    expect((await workspace.applyOps('guest', [UPDATE])).changed).toBe(true)
    expect(await noted()).toEqual({ guest: { g1: { of: 'wages' } } })
  })
})

describe('the answer to a change of an original', () => {
  it('names the diagrams whose copies are behind now, and says nothing where none is', async () => {
    expect((await workspace.applyOps('bakery', [box('Lamp')])).copies).toBeUndefined()
    await street()
    await street('lane')
    expect((await workspace.applyOps('bakery', [box('Shelf')])).copies).toEqual({ behind: ['lane', 'street'] })
    expect((await workspace.applyOps('bakery', [{ op: 'layout' }, { op: 'updateShape', shape: 'Oven', style: { fill: 'teal' } }])).copies).toBeUndefined()
    expect((await workspace.applyOps('bakery', [box('Window')], { dryRun: true })).copies).toBeUndefined()
    await workspace.applyOps('lane', [UPDATE])
    expect((await workspace.applyOps('bakery', [box('Door')])).copies).toEqual({ behind: ['lane', 'street'] })
    expect((await workspace.create({ id: 'bakery', name: 'Our bakery', replace: true, ops: [box('Tent')] })).copies).toEqual({ behind: ['lane', 'street'] })
  })

  it('says it by HTTP with what to send', async () => {
    await street()
    const server = await startServer({ dir, port: 0, host: '127.0.0.1' })
    try {
      const answer = await fetch(`${server.url}/api/diagrams/bakery/ops`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ops: [box('Shelf')] }) })
      expect(((await answer.json()) as { copies: unknown }).copies).toEqual({
        behind: ['street'],
        say: 'A copy of this diagram is in street, and it is behind now. To bring it up to date: POST /api/diagrams/street/ops {"ops": [{ "op": "updateFromOriginal" }]}',
      })
      const checked = await fetch(`${server.url}/api/diagrams/street/check`)
      expect(((await checked.json()) as { text: string }).text).toContain('- [g1] The copy of "Our bakery" (bakery) inside "Bread" (n1) is behind: the original has changed.')
      // The word of the batch is read by this door too.
      const kept = await fetch(`${server.url}/api/diagrams/street/ops`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ops: [UPDATE], notedCopies: true }) })
      expect(((await kept.json()) as { changed: boolean }).changed).toBe(true)
    } finally {
      await server.close()
    }
  })
})

describe('what a look at the copies reads', () => {
  /** The folder as a look asks for it, counted. `lying`: the ids that lie in it; every diagram that is read is the street, or cannot be read. */
  const counted = (lying: readonly string[], { bytes = 0, broken = false } = {}) => {
    const asked = { listed: 0, read: 0 }
    return {
      asked,
      folder: {
        list: async () => {
          asked.listed += 1
          return new Set(lying)
        },
        read: async () => {
          asked.read += 1
          return broken ? { unreadable: 'it is no drawing' } : { doc: (await workspace.get('street')).document }
        },
        bytes: async () => bytes,
      },
    }
  }
  const holders = Array.from({ length: 3000 }, (_, at) => `shop-${at}`)
  const note = (of: string): Promise<void> => writeFile(path.join(dir, COPIES_FILE), JSON.stringify(Object.fromEntries(holders.map((id) => [id, { g1: { of } }]))))
  const after = async () => (await workspace.applyOps('bakery', [box('Shelf')])).document

  it('lists the folder once and reads none of the noted diagrams that do not lie in it', async () => {
    await street()
    await note('bakery')
    const { asked, folder } = counted(['shop-7'])
    expect(await copiesBehind(dir, 'bakery', undefined, await after(), folder)).toEqual({ behind: ['shop-7'] })
    expect(asked).toEqual({ listed: 1, read: 1 })
  })

  it.each([['that cannot be read', true], ['with few shapes in a large file', false]])('counts diagrams %s by their size, and ends at the bound', async (_, broken) => {
    await street()
    await note('bakery')
    const { asked, folder } = counted(holders, { bytes: 3_000_000, broken })
    await copiesBehind(dir, 'bakery', undefined, await after(), folder)
    expect(asked.listed).toBe(1)
    expect(asked.read).toBeGreaterThan(10)
    expect(asked.read).toBeLessThan(50)
  })

  it('reads all of many small ones', async () => {
    await street()
    await note('bakery')
    const { asked, folder } = counted(holders, { bytes: 2_000 })
    expect((await copiesBehind(dir, 'bakery', undefined, await after(), folder))?.behind).toHaveLength(3000)
    expect(asked).toEqual({ listed: 1, read: 3000 })
  })

  it('lists the folder once for the originals that a check tells of', async () => {
    await workspace.create({ id: 'mill', ops: [box('Stone')] })
    await workspace.create({ id: 'market', ops: [box('Bread'), box('Flour'), insert('bakery', 'Bread'), insert('mill', 'Flour')] })
    const { asked, folder } = counted([])
    expect((await originalsTold(dir, 'market', (await workspace.get('market')).document, folder))?.read.size).toBe(0)
    expect(asked).toEqual({ listed: 1, read: 0 })
  })
})
