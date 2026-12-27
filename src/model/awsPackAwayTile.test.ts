import { describe, expect, it, vi } from 'vitest'
import type { ArchDocument, NodeItem } from './types'

/** Whether the door of the packs hands the model the table of rows and the list of resource types of AWS. */
const handed = vi.hoisted(() => ({ pack: true }))

// The model reads the pack of AWS through the door of the packs: here a row takes the table and the list away, and
// everything else of the packs is as it is.
vi.mock('../packs/shipped', async (original) => {
  const real = await original<typeof import('../packs/shipped')>()
  return {
    ...real,
    shippedTable: (folder: string) => (folder === 'aws' && !handed.pack ? undefined : real.shippedTable(folder)),
    shippedResourceTypes: (folder: string) => (folder === 'aws' && !handed.pack ? undefined : real.shippedResourceTypes(folder)),
  }
})

// The maker of a tile and the reader of artwork are the app's own, counted.
vi.mock('../art/tile', async (original) => {
  const real = await original<typeof import('../art/tile')>()
  return { ...real, fallbackTile: vi.fn(real.fallbackTile) }
})
vi.mock('../art/parse', async (original) => {
  const real = await original<typeof import('../art/parse')>()
  return { ...real, parseArtwork: vi.fn(real.parseArtwork) }
})

/** The model, the pictures, the reader and the writer of a drawing as they load in a copy with the pack of AWS or without it. */
async function loaded(pack: boolean) {
  handed.pack = pack
  vi.resetModules()
  const counted = { ...(await import('../art/tile')), ...(await import('../art/parse')) }
  return { ...(await import('./defaults')), ...(await import('./validate')), ...(await import('../art/registry')), ...counted }
}

type Loaded = Awaited<ReturnType<typeof loaded>>

const LOOM = 'aws-made-loom'
const LOOM_TILE = `tiles/${LOOM}`

/** A drawing of one layer with these shapes, side by side. */
function drawingOf(copy: Loaded, shapes: Array<Partial<NodeItem>>): ArchDocument {
  const doc = copy.createDocument('Made mill')
  shapes.forEach((said, at) => {
    const id = `n_${at}`
    doc.nodes[id] = { ...copy.createNode({ id, kind: 'roundedBox', label: `Shape ${at}`, layerId: doc.groundLayerId, x: at * 200 }), ...said }
  })
  return doc
}

/** An artwork shape of the set of tiles as a file says it: the picture of a concept, and the concept where one is said. */
const tileShape = (concept: string | undefined, art = `tiles/${concept}`): Partial<NodeItem> => ({ kind: 'art', art, ...(concept === undefined ? {} : { concept }) })

describe('an artwork shape of the pack of AWS, read by a copy that does not hold that pack', () => {
  it('stays an artwork shape with its picture id and its concept, is written again to the same bytes, and the reader says nothing', async () => {
    const copy = await loaded(false)
    const read = copy.parseDocument(copy.serializeDocument(drawingOf(copy, [tileShape(LOOM), tileShape(undefined, LOOM_TILE)])))
    expect(read.warnings).toEqual([])
    expect(read.doc.nodes.n_0).toMatchObject({ kind: 'art', art: LOOM_TILE, concept: LOOM, label: 'Shape 0' })
    expect(read.doc.nodes.n_1).toMatchObject({ kind: 'art', art: LOOM_TILE })
    const written = copy.serializeDocument(read.doc)
    expect(copy.serializeDocument(copy.parseDocument(written).doc)).toBe(written)
  })

  it('wears the tile of a plain shape of the app: one object for every id, and never the same as a shape of the app wears', async () => {
    const copy = await loaded(false)
    const worn = copy.packArtwork(LOOM_TILE)
    expect(worn).not.toBeNull()
    expect(copy.packArtwork('tiles/aws-made-yard')).toBe(worn)
    expect(copy.packArtwork('tiles/external')).not.toBe(worn)
    expect(copy.artworkFor({ art: LOOM_TILE })).toBe(worn)
  })

  it('keeps the artwork of its own that a shape carries beside its picture id', async () => {
    const copy = await loaded(false)
    const plain = copy.conceptById('external')
    const own = plain === undefined ? null : copy.fallbackTile({ ...plain, glyph: 'zap' })
    if (own === null) throw new Error('the app makes a tile for a plain shape with a glyph')
    const read = copy.parseDocument(copy.serializeDocument(drawingOf(copy, [{ ...tileShape(LOOM), artSvg: own }])))
    expect(read.warnings).toEqual([])
    expect(read.doc.nodes.n_0).toMatchObject({ kind: 'art', art: LOOM_TILE, artSvg: own, concept: LOOM })
  })

  it('makes the tile once and reads it as artwork once for 2,000 shapes of 2,000 ids', async () => {
    const copy = await loaded(false)
    const shapes = Array.from({ length: 2000 }, (_, at) => tileShape(`aws-made-${at}`))
    const text = copy.serializeDocument(drawingOf(copy, shapes))
    const before = { made: vi.mocked(copy.fallbackTile).mock.calls.length, read: vi.mocked(copy.parseArtwork).mock.calls.length }

    const read = copy.parseDocument(text)
    const drawn = new Set(Object.values(read.doc.nodes).map((shape) => copy.artworkFor(shape)))

    expect(Object.values(read.doc.nodes).filter((shape) => shape.kind === 'art' && shape.art === `tiles/${shape.concept}`)).toHaveLength(2000)
    expect(drawn.size).toBe(1)
    expect(vi.mocked(copy.fallbackTile).mock.calls.length - before.made).toBe(1)
    expect(vi.mocked(copy.parseArtwork).mock.calls.length - before.read).toBe(1)
  })

  it('is the rounded box of before, with the sentence of before, where the pack is in the copy', async () => {
    const without = await loaded(false)
    const text = without.serializeDocument(drawingOf(without, [tileShape(LOOM)]))
    const copy = await loaded(true)
    const read = copy.parseDocument(text)
    expect(read.doc.nodes.n_0.kind).toBe('roundedBox')
    expect(read.doc.nodes.n_0.art).toBeUndefined()
    expect(read.doc.nodes.n_0.concept).toBeUndefined()
    expect(read.warnings.filter((said) => said.includes(`the artwork "${LOOM_TILE}" is not part of this version of`) && said.endsWith('drew it as a rounded box instead.'))).toHaveLength(1)
    expect(copy.packArtwork(LOOM_TILE)).toBeNull()
  })
})
