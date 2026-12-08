import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ArchClient } from '../cli/client'
import { startServer } from './app'
import type { RunningServer } from './app'

/** What a first-time agent user asked of the server: a dry run, an undo, a check in words, and to know how old it is. */

let dir: string
let running: RunningServer
let client: ArchClient

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-firstuse-'))
  running = await startServer({ dir, port: 0, watch: false })
  client = new ArchClient(running.url, 'test')
  await client.create({
    name: 'Flow',
    ops: [
      { op: 'addShape', kind: 'roundedBox', label: 'A', position: { x: 0, z: 0 } },
      { op: 'addShape', kind: 'roundedBox', label: 'B', position: { x: 400, z: 0 } },
      { op: 'connect', from: 'A', to: 'B' },
    ],
  })
})

afterAll(async () => {
  await running.close()
  await rm(dir, { recursive: true, force: true })
})

describe('a dry run', () => {
  it('answers with what the operations would do and changes nothing', async () => {
    const before = await client.get('flow')
    const tried = await client.applyOps('flow', [{ op: 'addShape', label: 'C' }, { op: 'layout', force: true }], undefined, true)
    expect(tried).toMatchObject({ dryRun: true, revision: before.revision })
    expect(tried.results.map((result) => result.op)).toEqual(['addShape', 'layout'])
    expect(tried.summary.shapes).toBe(3)
    const after = await client.get('flow')
    expect(after.revision).toBe(before.revision)
    expect(after.document).toEqual(before.document)
  })

  it('still refuses what cannot be applied', async () => {
    await expect(client.applyOps('flow', [{ op: 'connect', from: 'A', to: 'Nowhere' }], undefined, true)).rejects.toMatchObject({ status: 400, opIndex: 0 })
  })
})

describe('undo', () => {
  it('takes back the last change, then the one before, and says when there is nothing left', async () => {
    const start = await client.get('flow')
    await client.applyOps('flow', [{ op: 'addShape', label: 'C' }])
    const moved = await client.applyOps('flow', [{ op: 'updateShape', shape: 'A', position: { x: -200, z: 80 } }])
    const once = await client.undo('flow')
    expect(once.revision).toBe(moved.revision + 1)
    expect(once.summary.shapes).toBe(3)
    expect(once.remaining).toBe(1)
    expect((await client.get('flow')).document.nodes.n1.position).toEqual({ x: 0, z: 0 })
    const twice = await client.undo('flow')
    expect(twice.summary.shapes).toBe(2)
    expect((await client.get('flow')).document.nodes).toEqual(start.document.nodes)
    await expect(client.undo('flow')).rejects.toMatchObject({ status: 400, message: expect.stringContaining('nothing to undo') })
  })

  it('keeps the earlier states out of the workspace listing, and forgets them with the diagram', async () => {
    await client.create({ name: 'Scratch' })
    await client.applyOps('scratch', [{ op: 'addShape', label: 'X' }])
    expect((await readdir(path.join(dir, '.history', 'scratch'))).length).toBe(1)
    expect((await client.list()).map((diagram) => diagram.id).sort()).toEqual(['flow', 'scratch'])
    await client.remove('scratch')
    await expect(readdir(path.join(dir, '.history', 'scratch'))).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('a layout can be taken back', async () => {
    const before = await client.get('flow')
    const laid = await client.applyOps('flow', [{ op: 'layout', force: true }])
    expect(laid.results[0].ids?.length).toBeGreaterThan(0)
    await client.undo('flow')
    expect((await client.get('flow')).document.nodes).toEqual(before.document.nodes)
  })
})

describe('GET /api/diagrams/:id/check', () => {
  it('lists what is wrong in words, and nothing when nothing is', async () => {
    expect(await client.check('flow')).toMatchObject({ id: 'flow', findings: [], text: expect.stringMatching(/^Nothing to fix/) })
    // Two shapes on top of each other: something no route can go round (the router keeps connectors off shapes).
    await client.applyOps('flow', [
      { op: 'addShape', kind: 'roundedBox', label: 'Under', position: { x: 2000, z: 2000 } },
      { op: 'addShape', kind: 'roundedBox', label: 'On top', position: { x: 2040, z: 2000 } },
    ])
    const checked = await client.check('flow')
    expect(checked.findings.map((finding) => finding.kind)).toEqual(['overlap'])
    expect(checked.text).toMatch(/^1 thing to look at: 1 shape overlaps another\.\n- "Under" \(n\d+\) and "On top" \(n\d+\) overlap /)
    await client.undo('flow')
    await expect(client.check('nowhere')).rejects.toMatchObject({ status: 404 })
  })
})

describe('GET /api/health', () => {
  it('says which process it is and when it was built', async () => {
    const health = await client.health()
    expect(health?.pid).toBe(process.pid)
    expect(health).toHaveProperty('built')
    expect(health).toHaveProperty('appBuilt')
  })
})

describe('pictures of a part of a diagram', () => {
  it('exports one layer alone, and refuses a layer or a shape that is not there by name', async () => {
    await client.create({
      name: 'Tiers',
      ops: [
        { op: 'updateLayer', layer: 'l1', name: 'Data' },
        { op: 'addLayer', name: 'Services' },
        { op: 'addShape', kind: 'box', label: 'Orders', layer: 'Services' },
        { op: 'addShape', kind: 'cylinder', label: 'Ledger' },
      ],
    })
    const whole = new TextDecoder().decode((await client.export('tiers', 'svg', { embedFont: false })).bytes)
    const one = new TextDecoder().decode((await client.export('tiers', 'svg', { embedFont: false, layer: 'Services' })).bytes)
    expect(whole).toContain('Ledger')
    expect(one).toContain('Orders')
    expect(one).not.toContain('Ledger')
    // The diagram itself is untouched: hiding is for the export only.
    expect((await client.get('tiers')).document.layers.every((layer) => layer.visible)).toBe(true)
    await expect(client.export('tiers', 'svg', { layer: 'Clients' })).rejects.toMatchObject({ message: expect.stringMatching(/"options\.layer" "Clients" is not a layer of this diagram\. Its layers, top first: "Services" \(l2\), "Data" \(l1\)/) })
    await expect(client.export('tiers', 'svg', { shapes: ['Nobody'] })).rejects.toMatchObject({ message: expect.stringContaining('is not the id or the label of a shape') })
    expect(JSON.parse(await readFile(path.join(dir, 'tiers.superglass.json'), 'utf8')).layers).toHaveLength(2)
  })

  it('draws nothing toward the layers a picture of one layer was not asked for', async () => {
    await client.create({
      name: 'Joined tiers',
      ops: [
        { op: 'updateLayer', layer: 'l1', name: 'Data' },
        { op: 'addLayer', name: 'Services' },
        { op: 'addShape', kind: 'box', label: 'Orders', layer: 'Services', position: { x: 0, z: 0 } },
        { op: 'addShape', kind: 'cylinder', label: 'Ledger', position: { x: 600, z: 0 } },
        { op: 'connect', from: 'Orders', to: 'Ledger' },
      ],
    })
    const [connector] = Object.keys((await client.get('joined-tiers')).document.edges)
    const svg = async (options: Record<string, unknown>) => new TextDecoder().decode((await client.export('joined-tiers', 'svg', { embedFont: false, ...options })).bytes)
    expect(await svg({})).toContain(`data-id="${connector}"`)
    expect(await svg({ layer: 'Services' })).not.toContain(`data-id="${connector}"`)
  })
})
