import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ArchDocument } from '../src/model/types'
import { Workspace } from './workspace'

/** updateFromOriginal where a workspace is known: which originals it reads, the revision it makes, and the step of undo. */

let dir: string
let workspace: Workspace

const box = (label: string, more: object = {}): object => ({ op: 'addShape', kind: 'box', label, ...more })
const UPDATE = { op: 'updateFromOriginal' }
const labels = (document: ArchDocument, diagram = 'g1'): string[] => Object.values(document.diagrams![diagram].nodes).map(({ label }) => label)
const fileOf = (id: string): string => path.join(dir, `${id}.superglass.json`)

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'update-copies-'))
  workspace = new Workspace(dir)
  await workspace.create({ id: 'bakery', name: 'Our bakery', ops: [box('Counter'), box('Oven')] })
  await workspace.create({ id: 'street', name: 'Street', ops: [box('Bread'), box('Milk'), { op: 'insertDiagram', from: 'bakery', shape: 'Bread' }] })
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('updateFromOriginal in a workspace', () => {
  it('brings in the original as it stands now, by the note alone, and leaves the original alone', async () => {
    await workspace.applyOps('bakery', [box('Shelf'), { op: 'removeShape', shape: 'Oven' }])
    const before = await workspace.get('bakery')
    const applied = await workspace.applyOps('street', [UPDATE])
    expect(labels(applied.document)).toEqual(['Counter', 'Shelf'])
    expect(applied.results[0].say).toBe('Brought the copy of "Our bakery" (bakery) in g1 up to date: 1 shape new, 1 shape gone.')
    expect(await workspace.get('bakery')).toEqual(before)
  })

  it('is one step of undo, and a dry run writes nothing', async () => {
    await workspace.applyOps('bakery', [box('Shelf')])
    const before = await workspace.get('street')
    const tried = await workspace.applyOps('street', [UPDATE], { dryRun: true })
    expect(labels(tried.document)).toContain('Shelf')
    expect(await workspace.get('street')).toEqual(before)
    await workspace.applyOps('street', [UPDATE])
    expect((await workspace.undo('street')).document).toEqual(before.document)
  })

  it('writes no revision and no byte where the original has nothing new', async () => {
    const text = await readFile(fileOf('street'), 'utf8')
    const applied = await workspace.applyOps('street', [UPDATE])
    expect(applied.results[0].say).toBe('The copy in g1 is as its original.')
    expect([applied.revision, await readFile(fileOf('street'), 'utf8')]).toEqual([1, text])
  })

  it('says that an original is gone or cannot be read, and changes nothing', async () => {
    const text = await readFile(fileOf('bakery'), 'utf8')
    await writeFile(fileOf('bakery'), '{ "nodes": ')
    const broken = await workspace.applyOps('street', [UPDATE])
    expect(broken.results[0].say).toMatch(/^The original "bakery" of g1 could not be read: /)
    await writeFile(fileOf('bakery'), text)
    await workspace.remove('bakery')
    const gone = await workspace.applyOps('street', [UPDATE])
    expect(gone.results[0].say).toBe('The original "bakery" of g1 is not in this workspace. The copy stays as it is.')
    expect(gone.revision).toBe(1)
  })

  it('reads the originals of the copies that a batch means, each once, and nothing that a note says beside an id', async () => {
    await workspace.applyOps('street', [{ op: 'insertDiagram', from: 'bakery', shape: 'Milk' }])
    const get = vi.spyOn(workspace, 'get')
    await workspace.applyOps('street', [UPDATE])
    expect(get.mock.calls.map(([id]) => id)).toEqual(['street', 'bakery'])
    get.mockClear()
    const file = JSON.parse(await readFile(fileOf('street'), 'utf8')) as { diagrams: Record<string, { copyOf?: string }> }
    for (const at of ['../bakery', '/srv/bakery', 'https://example.com/bakery', 'bakery.superglass.json']) {
      for (const inside of Object.values(file.diagrams)) inside.copyOf = at
      await writeFile(fileOf('street'), JSON.stringify(file))
      const applied = await workspace.applyOps('street', [UPDATE])
      expect(applied.results[0].say).toBe('This drawing holds no copy of another diagram: nothing was changed.')
    }
    expect(new Set(get.mock.calls.map(([id]) => id))).toEqual(new Set(['street']))
  })

  it('brings copies up to date in a drawing that is sent with operations', async () => {
    const { document } = await workspace.get('street')
    await workspace.applyOps('bakery', [box('Shelf')])
    const made = await workspace.create({ id: 'town', document, ops: [UPDATE] })
    expect(labels(made.document)).toEqual(['Counter', 'Oven', 'Shelf'])
  })

  it('takes a copy that the same batch puts in, and two batches that bring each other up to date', async () => {
    const both = await workspace.applyOps('street', [{ op: 'insertDiagram', from: 'bakery', shape: 'Milk' }, UPDATE])
    expect(both.results[1].say).toBe('Every copy is as its original.')
    await workspace.create({ id: 'lane', name: 'Lane', ops: [box('A'), { op: 'insertDiagram', from: 'street', shape: 'A' }] })
    const done = await Promise.all([workspace.applyOps('street', [UPDATE]), workspace.applyOps('lane', [UPDATE])])
    expect(done.map(({ results }) => results[0].op)).toEqual(['updateFromOriginal', 'updateFromOriginal'])
  })
})
