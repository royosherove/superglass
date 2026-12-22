import { readdirSync, readFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createFromOps } from '../src/api'
import { Workspace } from './workspace'

/*
 * A dry run of moveToLayer and copyShapes with "contents" answers what the call in earnest answers, shows the
 * same shapes on the same layers, and writes nothing.
 */

const { doc: DRAWING } = createFromOps('Depot', [
  { op: 'addLayer', id: 'l2', name: 'Loft' },
  { op: 'addShape', id: 'dock', kind: 'zone', label: 'Dock', position: { x: 0, z: 0 }, size: { width: 600, depth: 400 } },
  { op: 'addShape', id: 'pallet', label: 'Pallet', position: { x: -150, z: 0 } },
  { op: 'addShape', id: 'crane', label: 'Crane', position: { x: 150, z: 0 } },
  { op: 'addShape', id: 'gate', label: 'Gate', position: { x: 900, z: 0 } },
  { op: 'connect', id: 'pc', from: 'pallet', to: 'crane' },
])

const BATCH = [
  { op: 'copyShapes', shapes: ['dock'], contents: true },
  { op: 'moveToLayer', shape: 'dock', layer: 'l2', contents: true },
]

let dir: string
let workspace: Workspace

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-zone-taken-dry-'))
  workspace = new Workspace(dir)
  await workspace.create({ id: 'depot', document: DRAWING })
})

afterAll(async () => {
  await rm(dir, { recursive: true, force: true })
})

/** The labels of the shapes of each layer, sorted. */
const byLayer = (document: typeof DRAWING): Record<string, string[]> =>
  Object.fromEntries(document.layers.map((layer) => [layer.name, Object.values(document.nodes).filter((node) => node.layerId === layer.id).map((node) => node.label).sort()]))

describe('a dry run of a batch that takes zones with what stands in them', () => {
  it('answers and shows what the call in earnest does, and writes nothing', async () => {
    const file = path.join(dir, readdirSync(dir)[0])
    const before = readFileSync(file)
    const tried = await workspace.applyOps('depot', BATCH, { dryRun: true })
    expect(readFileSync(file).equals(before)).toBe(true)
    const done = await workspace.applyOps('depot', BATCH)

    expect(tried.dryRun).toBe(true)
    expect(tried.results).toEqual(done.results)
    expect(byLayer(tried.document)).toEqual(byLayer(done.document))
    expect(done.results[0].ids).toHaveLength(3)
    expect(done.results[1]).toMatchObject({ ids: ['dock', 'pallet', 'crane'], say: '2 shapes came with zone "Dock" (dock).' })
    expect(byLayer(done.document).Loft).toEqual(['Crane', 'Dock', 'Pallet'])
  })
})
