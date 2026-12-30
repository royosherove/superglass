import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startServer } from './index'
import { Workspace } from './workspace'

/** insertDiagram where a workspace is known: what it reads there, what it leaves alone, and the step of undo. */

let dir: string
let workspace: Workspace

const box = (label: string, more: object = {}): object => ({ op: 'addShape', kind: 'box', label, ...more })
const into = (from: string, shape: string, more: object = {}): object => ({ op: 'insertDiagram', from, shape, ...more })

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'insert-diagram-doors-'))
  workspace = new Workspace(dir)
  await workspace.create({ id: 'bakery', name: 'Our bakery', ops: [box('Counter'), box('Oven'), { op: 'createSubDiagram', shape: 'Oven' }, box('Dough', { diagram: 'g1' })] })
  await workspace.create({ id: 'street', name: 'Street', ops: [box('Bread'), box('Milk')] })
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

const message = async (work: Promise<unknown>): Promise<string> => work.then(() => 'taken', (error: Error) => error.message)

describe('insertDiagram in a workspace', () => {
  it('takes the original as it stands when the batch comes, reads it once, and leaves it alone', async () => {
    await workspace.applyOps('bakery', [box('Till')])
    const before = await workspace.get('bakery')
    const get = vi.spyOn(workspace, 'get')
    const applied = await workspace.applyOps('street', [into('bakery', 'Bread'), into('bakery', 'Milk')])
    expect(get.mock.calls).toEqual([['bakery']])
    expect(Object.values(applied.document.diagrams!.g1.nodes).map((node) => node.label)).toEqual(['Counter', 'Oven', 'Till'])
    expect(Object.keys(applied.document.diagrams!)).toHaveLength(4)
    expect(await workspace.get('bakery')).toEqual(before)
  })

  it('is one step of undo', async () => {
    const before = (await workspace.get('street')).document
    await workspace.applyOps('street', [into('bakery', 'Bread'), into('bakery', 'Milk')])
    expect((await workspace.undo('street')).document).toEqual(before)
  })

  it('makes a new drawing with copies in it, and a dry run writes nothing', async () => {
    const made = await workspace.create({ id: 'town', name: 'Town', ops: [box('Bakery'), into('bakery', 'Bakery')] })
    expect(made.results?.[1].say).toMatch(/^Put a copy of "Our bakery" \(bakery\) inside "Bakery" \(n1\) as g1: /)
    const tried = await workspace.applyOps('street', [into('town', 'Bread')], { dryRun: true })
    expect(tried.results[0].ids).toEqual(['g2', 'g3'])
    expect((await workspace.get('street')).document.diagrams).toBeUndefined()
  })

  it('lets two batches put each other\'s drawing in at the same moment', async () => {
    const both = await Promise.all([workspace.applyOps('street', [into('bakery', 'Bread')]), workspace.applyOps('bakery', [into('street', 'Counter')])])
    expect(both.map(({ results }) => results[0].op)).toEqual(['insertDiagram', 'insertDiagram'])
  })

  it('says of an original that is not there which there are, and of one that cannot be read why; nothing is changed', async () => {
    await writeFile(path.join(dir, 'burnt.superglass.json'), '{ "nodes": ')
    expect(await message(workspace.applyOps('street', [into('bakry', 'Bread')]))).toBe('ops[0] (insertDiagram): "from" "bakry": the workspace has no diagram of that id. Did you mean "bakery"? Its diagrams: "bakery", "burnt". Nothing was changed.')
    expect(await message(workspace.applyOps('street', [into('our bakery', 'Bread')]))).toBe('ops[0] (insertDiagram): "from" "our bakery" is the name of the diagram "bakery": send that id. Nothing was changed.')
    expect(await message(workspace.applyOps('street', [into('burnt', 'Bread')]))).toMatch(/^ops\[0\] \(insertDiagram\): "from" "burnt" could not be read: /)
    expect(await message(workspace.applyOps('street', [into('street', 'Bread')]))).toContain('a diagram cannot be put inside itself.')
    expect(await message(workspace.create({ id: 'town', ops: [box('A'), into('town', 'A')] }))).toContain('a diagram cannot be put inside itself.')
    expect((await workspace.get('street')).revision).toBe(1)
    expect((await readdir(dir)).some((file) => file.startsWith('town'))).toBe(false)
  })

  it('knows a diagram of the workspace where it is made anew or linked to as if it were inside', async () => {
    const made = await workspace.applyOps('street', [{ op: 'createSubDiagram', shape: 'Bread', name: 'Bakery' }], { dryRun: true })
    expect(made.warnings).toEqual(['The workspace has a diagram "bakery" already: insertDiagram puts a copy of it inside a shape, with every diagram inside it.'])
    expect((await workspace.applyOps('street', [{ op: 'createSubDiagram', shape: 'Bread', name: 'Street' }], { dryRun: true })).warnings).toEqual([])
    expect(await message(workspace.applyOps('street', [{ op: 'linkSubDiagram', shape: 'Bread', to: 'bakery' }]))).toContain('"bakery" is a diagram of the workspace, not one inside this document.')
  })
})

describe('insertDiagram by HTTP', () => {
  it('is an operation of a new diagram and of one that stands, with "from" and with "document"', async () => {
    const server = await startServer({ dir, port: 0, host: '127.0.0.1' })
    try {
      const post = async (at: string, body: object): Promise<{ status: number; body: { results?: Array<{ id: string }>; error?: unknown } }> => {
        const answer = await fetch(`${server.url}/api/diagrams${at}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
        return { status: answer.status, body: (await answer.json()) as { results?: Array<{ id: string }>; error?: unknown } }
      }
      const made = await post('', { id: 'town', name: 'Town', ops: [box('A'), into('bakery', 'A', { id: 'ovens' })] })
      expect([made.status, made.body.results?.[1].id]).toEqual([201, 'ovens'])
      const { document } = await workspace.get('bakery')
      const applied = await post('/street/ops', { ops: [{ op: 'insertDiagram', document, shape: 'Bread' }] })
      expect([applied.status, applied.body.results?.[0].id]).toEqual([200, 'g1'])
      const refused = await post('/street/ops', { ops: [into('bakry', 'Milk')] })
      expect(refused.status).toBe(400)
      expect(JSON.stringify(refused.body)).toContain('Did you mean')
    } finally {
      await server.close()
    }
  })
})
