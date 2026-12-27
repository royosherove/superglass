import { describe, expect, it, vi } from 'vitest'
import type { ArchDocument } from './types'

/** Whether the door of the packs hands the model the table of rows and the list of resource types of AWS. */
const handed = vi.hoisted(() => ({ pack: true }))

// The reader of a drawing asks the model, which reads the pack of AWS through the door of the packs: here a row
// takes the table and the list away, and everything else of the packs is as it is.
vi.mock('../packs/shipped', async (original) => {
  const real = await original<typeof import('../packs/shipped')>()
  return {
    ...real,
    shippedTable: (folder: string) => (folder === 'aws' && !handed.pack ? undefined : real.shippedTable(folder)),
    shippedResourceTypes: (folder: string) => (folder === 'aws' && !handed.pack ? undefined : real.shippedResourceTypes(folder)),
  }
})

/** The model, the reader and the writer of a drawing as they load in a copy with the pack of AWS or without it. */
async function loaded(pack: boolean) {
  handed.pack = pack
  vi.resetModules()
  return { ...(await import('./defaults')), ...(await import('./factory')), ...(await import('./validate')) }
}

type Loaded = Awaited<ReturnType<typeof loaded>>

/** Ids of the two forms that no table and no list ever held. */
const LOOM = 'aws-made-loom'
const YARD = 'aws-made-yard'
const SHED = 'aws-made-shed'
const BALE = 'aws-made-bale'
const HEDDLE = 'Mill::Loom::Heddle'
const MADE_IDS = [LOOM, YARD, SHED, BALE, HEDDLE]

/** A drawing that names an id of the pack as a shape, as a zone, as a resource type, as what a shape becomes from a phase on and as the target of a change of a scenario. */
function drawing({ createDocument, createNode, createScenario, DEFAULT_FACTORY_DOC }: Loaded): ArchDocument {
  const doc = createDocument('Made mill')
  const layerId = doc.groundLayerId
  doc.phases = [
    { id: 'p_now', name: 'Now' },
    { id: 'p_next', name: 'Next' },
  ]
  doc.nodes.n_loom = { ...createNode({ id: 'n_loom', kind: 'roundedBox', label: 'Loom', layerId }), concept: LOOM }
  doc.nodes.n_yard = { ...createNode({ id: 'n_yard', kind: 'zone', label: 'Yard', layerId, x: 400 }), concept: YARD }
  doc.nodes.n_heddle = { ...createNode({ id: 'n_heddle', kind: 'box', label: 'Heddle', layerId, x: 800 }), concept: HEDDLE }
  doc.nodes.n_grows = { ...createNode({ id: 'n_grows', concept: 'service', label: 'Grows', layerId, z: 400 }), later: [{ from: 'p_next', concept: SHED }] }
  const busy = createScenario({ name: 'Busy', whatIfs: [{ id: 'w_more', name: 'More bales', changes: [{ target: { concept: BALE }, set: { workers: 2 } }] }] })
  doc.factory = { ...DEFAULT_FACTORY_DOC, scenarios: [busy] }
  return doc
}

/** How often a text names each of the made ids. */
const named = (text: string): number[] => MADE_IDS.map((id) => text.split(JSON.stringify(id)).length - 1)

describe('a drawing with shapes of the pack of AWS, read by a copy that does not hold that pack', () => {
  it('keeps every id and is written again to the same bytes, and the reader says nothing of them', async () => {
    const copy = await loaded(false)
    const first = copy.serializeDocument(drawing(copy))
    expect(named(first)).toEqual([1, 1, 1, 1, 1])
    const read = copy.parseDocument(first)
    expect(read.warnings).toEqual([])
    expect(copy.serializeDocument(read.doc)).toBe(first)
    expect(read.doc.nodes.n_loom).toMatchObject({ concept: LOOM, kind: 'roundedBox', label: 'Loom' })
    expect(read.doc.nodes.n_yard).toMatchObject({ concept: YARD, kind: 'zone', label: 'Yard' })
    expect(read.doc.nodes.n_grows.later).toEqual([{ from: 'p_next', concept: SHED }])
  })

  it('keeps the id of a shape whose picture is of a set that is not there, which is drawn as a rounded box, and the id of a shape of a copied pack beside it', async () => {
    const copy = await loaded(false)
    const doc = copy.createDocument('Made mill')
    const layerId = doc.groundLayerId
    doc.nodes.n_bale = { ...copy.createNode({ id: 'n_bale', kind: 'roundedBox', label: 'Bale', layerId }), kind: 'art', art: 'gone-set/aws-made-bale', concept: BALE }
    doc.nodes.n_router = { ...copy.createNode({ id: 'n_router', kind: 'box', label: 'Router', layerId, x: 400 }), concept: 'x-hello.router' }
    const read = copy.parseDocument(copy.serializeDocument(doc))
    expect(read.doc.nodes.n_bale).toMatchObject({ concept: BALE, kind: 'roundedBox', label: 'Bale' })
    expect(read.doc.nodes.n_bale.art).toBeUndefined()
    expect(read.doc.nodes.n_router.concept).toBe('x-hello.router')
    expect(read.warnings).toHaveLength(1)
    expect(read.warnings[0]).toContain('drew it as a rounded box instead')
  })

  it('leaves each of them out with a sentence where the pack is in the copy, as before', async () => {
    const without = await loaded(false)
    const text = without.serializeDocument(drawing(without))
    const copy = await loaded(true)
    const read = copy.parseDocument(text)
    expect(named(copy.serializeDocument(read.doc))).toEqual([0, 0, 0, 0, 0])
    expect(read.warnings.filter((said) => said.includes('which is not a known concept')).length).toBeGreaterThanOrEqual(3)
    expect(read.doc.nodes.n_loom.concept).toBeUndefined()
    expect(read.doc.nodes.n_grows.later).toBeUndefined()
  })
})
