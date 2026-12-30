import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ArchDocument } from '../src/model/types'
import { COPIES_FILE } from './copies'
import { CopiesFollow } from './copiesFollow'
import type { FollowFolder } from './copiesFollow'
import { Workspace } from './workspace'
import type { ChangeEvent } from './workspace'

/** Copies that follow their originals by themselves: which do, which are left alone, in which order, and what the check says. */

let root: string
let dir: string
let workspace: Workspace
let events: ChangeEvent[]

const box = (label: string, more: object = {}): object => ({ op: 'addShape', kind: 'box', label, ...more })
const insert = (from: string, shape: string, more: object = {}): object => ({ op: 'insertDiagram', from, shape, ...more })
const live = (from: string, shape: string): object => insert(from, shape, { live: true })
const labels = async (id: string, diagram = 'g1'): Promise<string[]> => Object.values((await workspace.get(id)).document.diagrams![diagram].nodes).map(({ label }) => label)
const noted = async (): Promise<unknown> => JSON.parse(await readFile(path.join(dir, COPIES_FILE), 'utf8'))
const behind = async (id: string): Promise<string[]> => (await workspace.check(id)).findings.filter(({ kind }) => kind === 'copy-behind').map(({ message }) => message)
/** How often each diagram was written by the round. */
const followed = (): string[] => events.filter(({ by }) => by === 'live').map(({ id }) => id)

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'copies-follow-'))
  dir = path.join(root, 'town')
  await mkdir(dir)
  workspace = new Workspace(dir)
  events = []
  workspace.onChange((event) => events.push(event))
  await workspace.create({ id: 'bakery', name: 'Our bakery', ops: [box('Counter'), box('Oven')] })
})

afterEach(async () => {
  workspace.close()
  await rm(root, { recursive: true, force: true })
})

const holder = (id: string, ops: object[] = [live('bakery', 'Bread')]): Promise<unknown> => workspace.create({ id, name: id, ops: [box('Bread'), box('Milk'), ...ops] })

describe('a copy that follows', () => {
  it('has what its original has once that was changed, as one change with a step of undo', async () => {
    await holder('town')
    expect(await noted()).toEqual({ town: { g1: { of: 'bakery', live: true } } })
    await workspace.applyOps('bakery', [box('Shelf')])
    await workspace.copiesFollowNow()
    expect(await labels('town')).toEqual(['Counter', 'Oven', 'Shelf'])
    expect(events.at(-1)).toMatchObject({ id: 'town', by: 'live', revision: 2 })
    await workspace.undo('town')
    await workspace.copiesFollowNow()
    expect(await labels('town')).toEqual(['Counter', 'Oven'])
  })

  it('is told of in the answer to the change, apart from those that somebody brings up to date', async () => {
    await holder('town')
    await holder('harbour', [insert('bakery', 'Bread')])
    expect((await workspace.applyOps('bakery', [box('Shelf')])).copies).toEqual({ behind: ['harbour'], follow: ['town'] })
    await workspace.copiesFollowNow()
    expect(await labels('harbour')).toEqual(['Counter', 'Oven'])
  })

  it('is turned on and off by updateFromOriginal, and an undo of either leaves it off', async () => {
    await holder('town', [insert('bakery', 'Bread')])
    await workspace.applyOps('town', [{ op: 'updateFromOriginal', live: true }])
    expect(await noted()).toEqual({ town: { g1: { of: 'bakery', live: true } } })
    await workspace.undo('town')
    await workspace.applyOps('bakery', [box('Shelf')])
    await workspace.copiesFollowNow()
    expect(await labels('town')).toEqual(['Counter', 'Oven'])
    await workspace.applyOps('town', [{ op: 'updateFromOriginal', live: true }])
    await workspace.applyOps('town', [{ op: 'updateFromOriginal', live: false }])
    expect(await noted()).toEqual({ town: { g1: { of: 'bakery' } } })
    await workspace.undo('town')
    await workspace.applyOps('bakery', [box('Till')])
    await workspace.copiesFollowNow()
    expect(await labels('town')).toEqual(['Counter', 'Oven', 'Shelf'])
  })

  it('goes on following when an update by hand or a change of looks came between', async () => {
    await holder('town')
    await workspace.applyOps('bakery', [box('Shelf')])
    await workspace.applyOps('town', [{ op: 'updateFromOriginal' }, { op: 'updateShape', diagram: 'g1', shape: 'Oven', style: { fill: 'teal' } }])
    await workspace.applyOps('bakery', [box('Till')])
    await workspace.copiesFollowNow()
    expect(await labels('town')).toEqual(['Counter', 'Oven', 'Shelf', 'Till'])
  })
})

describe('a new diagram under the id of an original that is gone', () => {
  const removedAnd = async (anew: () => Promise<unknown>): Promise<void> => {
    await holder('town')
    await workspace.remove('bakery')
    expect(await noted()).toEqual({ town: { g1: { of: 'bakery' } } })
    await anew()
    await workspace.applyOps('bakery', [box('Ledger')])
    await workspace.copiesFollowNow()
    expect(await labels('town')).toEqual(['Counter', 'Oven'])
    expect(await behind('town')).toHaveLength(1)
    await workspace.applyOps('town', [{ op: 'updateFromOriginal', live: true }])
    await workspace.applyOps('bakery', [box('Safe')])
    await workspace.copiesFollowNow()
    expect(await labels('town')).toEqual(['Accounts', 'Ledger', 'Safe'])
  }

  it('is not followed where it got the id from its name, until somebody asks for it', () => removedAnd(() => workspace.create({ name: 'Bakery', ops: [box('Accounts')] })))

  it('is not followed where it was put there by its id', () => removedAnd(async () => workspace.replace('bakery', (await workspace.create({ id: 'other', ops: [box('Accounts')] })).document)))

  it('is not followed where the file of the original was taken away beside the workspace', async () => {
    await holder('town')
    await rm(path.join(dir, 'bakery.superglass.json'))
    await workspace.create({ id: 'bakery', ops: [box('Accounts')] })
    await workspace.copiesFollowNow()
    expect(await labels('town')).toEqual(['Counter', 'Oven'])
  })
})

describe('nothing that was made in the holder goes', () => {
  it('updates in a row are one step of undo, so that the earlier states of the person stay', async () => {
    await holder('town')
    await workspace.applyOps('town', [box('Mill')])
    for (const shelf of ['One', 'Two', 'Three']) {
      await workspace.applyOps('bakery', [box(shelf)])
      await workspace.copiesFollowNow()
    }
    expect(await labels('town')).toEqual(['Counter', 'Oven', 'One', 'Two', 'Three'])
    expect((await workspace.undo('town')).remaining).toBe(1)
    expect(await labels('town')).toEqual(['Counter', 'Oven'])
    await workspace.undo('town')
    expect(Object.values((await workspace.get('town')).document.nodes).map(({ label }) => label)).toEqual(['Bread', 'Milk'])
  })

  it('a change of the person between two updates is a step of its own', async () => {
    await holder('town')
    await workspace.applyOps('bakery', [box('One')])
    await workspace.copiesFollowNow()
    await workspace.applyOps('town', [box('Mill')])
    await workspace.applyOps('bakery', [box('Two')])
    await workspace.copiesFollowNow()
    expect((await workspace.undo('town')).remaining).toBe(2)
    expect(await labels('town')).toEqual(['Counter', 'Oven', 'One'])
  })

  /** What the round leaves as it was, byte for byte, and what the check then says of it. */
  async function leftAlone(change: () => Promise<unknown>, ops: object[]): Promise<string> {
    await workspace.applyOps('town', ops)
    const before = await readFile(path.join(dir, 'town.superglass.json'), 'utf8')
    await change()
    await workspace.copiesFollowNow()
    expect(await readFile(path.join(dir, 'town.superglass.json'), 'utf8')).toBe(before)
    const [said, ...more] = await behind('town')
    expect(more).toEqual([])
    return said
  }

  it('a copy in which something was changed is left alone, and the check says why and what goes on', async () => {
    await holder('town')
    const said = await leftAlone(() => workspace.applyOps('bakery', [box('Shelf')]), [box('My own', { id: 'mine', diagram: 'g1' })])
    expect(said).toContain('It is left alone, because something in it was changed here (1 shape). { "op": "updateFromOriginal", "diagram": "g1" } brings what is new.')
    await workspace.applyOps('town', [{ op: 'updateFromOriginal' }])
    expect((await labels('town')).sort()).toEqual(['Counter', 'My own', 'Oven', 'Shelf'])
  })
})

describe('chains, crowds and rings', () => {
  it('a chain takes one change each, originals before those that hold them, also where a holder has both ends', async () => {
    await workspace.create({ id: 'street', ops: [box('House'), live('bakery', 'House')] })
    await workspace.create({ id: 'town', ops: [box('A'), box('B'), live('street', 'A'), live('bakery', 'B')] })
    await workspace.create({ id: 'a-county', ops: [box('T'), live('town', 'T')] })
    await workspace.applyOps('bakery', [box('Shelf')])
    await workspace.copiesFollowNow()
    expect(followed()).toEqual(['street', 'town', 'a-county'])
    const inside = Object.values((await workspace.get('a-county')).document.diagrams!).flatMap(({ nodes }) => Object.values(nodes).map(({ label }) => label))
    expect(inside.filter((label) => label === 'Shelf')).toHaveLength(2)
    await workspace.copiesFollowNow()
    expect(followed()).toHaveLength(3)
  })

  it('fifty holders take one change each, and others are answered meanwhile', async () => {
    for (let at = 0; at < 50; at += 1) await holder(`shop-${at}`)
    await workspace.applyOps('bakery', [box('Shelf')])
    let answered = 0
    let over = false
    const round = workspace.copiesFollowNow().then(() => (over = true))
    while (!over) {
      await workspace.get('bakery')
      answered += 1
      await new Promise((resolve) => setImmediate(resolve))
    }
    await round
    expect(new Set(followed()).size).toBe(50)
    expect(followed()).toHaveLength(50)
    expect(answered).toBeGreaterThan(50)
  })

  it('what would close a ring is refused with the way round, and nothing is written', async () => {
    await workspace.create({ id: 'street', ops: [box('House'), live('bakery', 'House')] })
    await holder('town', [live('street', 'Bread')])
    await expect(workspace.applyOps('bakery', [box('Map'), live('town', 'Map')])).rejects.toThrow('"live": this diagram would follow itself: it holds a copy of town, town one of street, street one of bakery. Each would grow at every change. Without "live" the copy goes in as it is now.')
    await workspace.applyOps('bakery', [box('Map'), insert('town', 'Map')])
    const told = await workspace.applyOps('bakery', [{ op: 'updateFromOriginal', live: true }])
    expect(told.results[0].say).toContain('g1 cannot follow town: this diagram would follow itself')
  })

  it('a ring that a folder came with ends, and grows nothing', async () => {
    await workspace.create({ id: 'street', ops: [box('House'), live('bakery', 'House')] })
    await holder('town', [live('street', 'Bread')])
    await workspace.applyOps('bakery', [box('Map'), insert('town', 'Map')])
    const drawing = structuredClone((await workspace.get('bakery')).document)
    for (const inside of Object.values(drawing.diagrams!)) if (inside.copyOf) inside.copyLive = true
    await workspace.replace('bakery', drawing)
    await writeFile(path.join(dir, COPIES_FILE), JSON.stringify({ bakery: { g1: { of: 'town', live: true } }, street: { g1: { of: 'bakery', live: true } }, town: { g1: { of: 'street', live: true } } }))
    events.length = 0
    await workspace.applyOps('bakery', [box('Shelf')])
    await workspace.copiesFollowNow()
    expect(followed()).toEqual([])
    expect((await behind('street'))[0]).toContain('It is left alone: this diagram would follow itself')
  })
})

describe('a drawing that says of itself that it follows', () => {
  const claims = async (): Promise<ArchDocument> => {
    await holder('lent')
    const { document } = await workspace.get('lent')
    await workspace.remove('lent')
    return document
  }

  it('does nothing until somebody asks for it here, and the check says so', async () => {
    const drawing = await claims()
    await workspace.create({ id: 'sent', document: drawing })
    await workspace.replace('put', drawing)
    await writeFile(path.join(dir, 'laid.superglass.json'), JSON.stringify(drawing))
    await workspace.applyOps('bakery', [box('Shelf')])
    await workspace.copiesFollowNow()
    for (const id of ['sent', 'put', 'laid']) {
      expect(await labels(id)).toEqual(['Counter', 'Oven'])
      const { findings, notes = [] } = await workspace.check(id)
      expect(findings.filter(({ kind }) => kind === 'copy-behind')).toEqual([])
      expect(notes.filter(({ kind }) => kind === 'copy-not-following').map(({ message }) => message)).toEqual([expect.stringContaining('nobody asked for that in this workspace, so it does not.')])
    }
    await workspace.applyOps('sent', [{ op: 'updateFromOriginal', live: true }])
    await workspace.applyOps('bakery', [box('Till')])
    await workspace.copiesFollowNow()
    expect(await labels('sent')).toEqual(['Counter', 'Oven', 'Shelf', 'Till'])
  })

  it('an update that does not ask for it does not turn it on', async () => {
    await workspace.create({ id: 'sent', document: await claims() })
    await workspace.applyOps('sent', [{ op: 'updateFromOriginal' }])
    expect(await noted()).toEqual({ sent: { g1: { of: 'bakery' } } })
  })
})

describe('the clock', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  const change = (id: string, by = 'cli'): Pick<ChangeEvent, 'id' | 'kind' | 'by'> => ({ id, kind: 'updated', by })
  const noFolder: FollowFolder = { dir: path.join(tmpdir(), 'no-such-folder-of-copies'), follow: () => Promise.resolve('same') }

  it('begins anew at each change, and none runs for a diagram that is gone or after the end', () => {
    const copies = new CopiesFollow(noFolder)
    copies.heard(change('bakery'), true)
    vi.advanceTimersByTime(4_000)
    copies.heard(change('bakery'), true)
    vi.advanceTimersByTime(4_000)
    expect(vi.getTimerCount()).toBe(1)
    vi.advanceTimersByTime(1_000)
    expect(vi.getTimerCount()).toBe(0)
    copies.heard(change('bakery'), true)
    copies.heard({ ...change('bakery'), kind: 'deleted' }, true)
    expect(vi.getTimerCount()).toBe(0)
    copies.heard(change('bakery'), true)
    copies.close()
    expect(vi.getTimerCount()).toBe(0)
  })
})
