import { describe, expect, it } from 'vitest'
import { shapesNamed } from '../api/testing/large'
import { createEdge, createLayer } from './defaults'
import { newSubDiagram } from './diagrams'
import { countedOnce, grewPastABound, grewPastInAll, heldInAll, holdsNoMore } from './held'
import { SANKEY_LIMITS, withSankey } from './sankey'
import { sankeyRecord } from './testing/sankeys'
import type { ArchDocument, ID, SavedView } from './types'
import { LIMITS } from './validate'

/** A drawing of so many shapes and so many connectors between its first two, made in memory. */
function drawing(shapes: number, connectors = 0): ArchDocument {
  const doc = shapesNamed(shapes, 'a')
  const [source, target] = Object.keys(doc.nodes)
  for (let at = 0; at < connectors; at++) doc.edges[`c${at}`] = createEdge({ id: `c${at}`, source, target })
  return doc
}

/** The drawing with a diagram of so many shapes inside its first shape. */
function withInside(doc: ArchDocument, shapes: number, id: ID = 'g1'): ArchDocument {
  const inner = shapesNamed(shapes, 'a')
  const first = Object.keys(doc.nodes)[0]
  return { ...doc, nodes: { ...doc.nodes, [first]: { ...doc.nodes[first], explodesTo: id } }, diagrams: { ...doc.diagrams, [id]: { ...newSubDiagram('Inside', id), nodes: inner.nodes } } }
}

/** The drawing with one more shape in its main diagram. */
const oneMore = (doc: ArchDocument): ArchDocument => ({ ...doc, nodes: { ...doc.nodes, more: { ...Object.values(doc.nodes)[0], id: 'more' } } })

/** The drawing with so many layers and so many saved views in its main diagram. */
function listing(doc: ArchDocument, layers: number, views = 0): ArchDocument {
  const view = (at: number): SavedView => ({ id: `v${at}`, name: `View ${at}`, pose: { position: [0, 10, 10], target: [0, 0, 0], projection: 'perspective', zoom: 1 } })
  return { ...doc, layers: Array.from({ length: layers }, (_, at) => doc.layers[at] ?? createLayer(`Layer ${at}`, at, `l${at}`)), views: Array.from({ length: views }, (_, at) => view(at)) }
}

/** The drawing with so many Sankeys in its main diagram, and so many in a diagram inside its first shape where `inside` says a number. */
function withSankeys(doc: ArchDocument, count: number, inside?: number): ArchDocument {
  const records = <T extends Pick<ArchDocument, 'sankeys'>>(held: T, most: number): T => Array.from({ length: most }, (_, at) => sankeyRecord(`sk${at + 1}`)).reduce(withSankey, held)
  const main = records(doc, count)
  if (inside === undefined) return main
  const within = withInside(main, 2)
  return { ...within, diagrams: { g1: records(within.diagrams!.g1, inside) } }
}

describe('what a whole drawing holds', () => {
  it('counts the shapes and connectors of the main diagram and of every diagram inside a shape', () => {
    expect(heldInAll(withInside(drawing(3, 2), 4))).toEqual({ shapes: 7, connectors: 2 })
  })
})

describe('a change that grew a drawing past what a file holds', () => {
  it('is none while the drawing holds as many shapes as a file may', () => {
    expect(grewPastABound(drawing(LIMITS.nodes - 1), drawing(LIMITS.nodes))).toBeUndefined()
  })

  it('names the shapes at one more, wherever the others stand', () => {
    const full = withInside(drawing(LIMITS.nodes - 5), 5)
    expect(grewPastABound(full, oneMore(full))).toEqual({ of: 'shapes', limit: 20_000 })
  })

  it('names the connectors at one more', () => {
    expect(grewPastABound(drawing(2, LIMITS.edges), drawing(2, LIMITS.edges + 1))).toEqual({ of: 'connectors', limit: 40_000 })
  })

  it('names the connectors where the shapes lay past their bound before it', () => {
    expect(grewPastInAll(drawing(LIMITS.nodes + 1, LIMITS.edges), drawing(LIMITS.nodes + 1, LIMITS.edges + 1))).toEqual({ of: 'connectors', found: 40_001, limit: 40_000 })
  })

  it('lists the tables of what stood before only for a drawing that is past a bound after the change', () => {
    let listed = 0
    const counted = (doc: ArchDocument): ArchDocument => ({ ...doc, nodes: new Proxy(doc.nodes, { ownKeys: (table) => (listed++, Reflect.ownKeys(table)) }) })
    const under = drawing(3)

    expect(grewPastABound(counted(under), oneMore(under))).toBeUndefined()
    expect(listed).toBe(0)

    const full = drawing(LIMITS.nodes)
    expect(grewPastABound(counted(full), oneMore(full))).toEqual({ of: 'shapes', limit: 20_000 })
    expect(listed).toBe(1)
  })

  it('lists a table once for as long as it stands, for a caller whose tables never change', () => {
    let listed = 0
    const doc = drawing(3, 2)
    const before = { ...doc, edges: new Proxy(doc.edges, { ownKeys: (table) => (listed++, Reflect.ownKeys(table)) }) }
    const sizeOf = countedOnce()

    expect(grewPastABound(before, oneMore(before), sizeOf)).toBeUndefined()
    expect(grewPastABound(oneMore(before), before, sizeOf)).toBeUndefined()

    expect(listed).toBe(1)
    expect(heldInAll(oneMore(before), sizeOf)).toEqual({ shapes: 4, connectors: 2 })
  })

  it('is none where a drawing that lay past a bound is left smaller or as large', () => {
    const past = drawing(LIMITS.nodes + 2)
    expect(grewPastABound(past, drawing(LIMITS.nodes + 1))).toBeUndefined()
    expect(grewPastABound(past, { ...past, nodes: { ...past.nodes } })).toBeUndefined()
  })

  it('names the diagrams inside shapes at one more than a file holds', () => {
    const diagrams = Object.fromEntries(Array.from({ length: LIMITS.diagrams }, (_, at) => [`g${at}`, newSubDiagram('Inside', `g${at}`)]))
    const full = { ...drawing(1), diagrams }
    expect(grewPastABound(drawing(1), full)).toBeUndefined()
    expect(grewPastABound(full, { ...full, diagrams: { ...diagrams, more: newSubDiagram('Inside', 'more') } })).toEqual({ of: 'diagrams inside shapes', limit: 1_000 })
  })

  it('names the layers at one more than a diagram of a file holds, and the saved views', () => {
    const full = listing(drawing(1), LIMITS.layers, LIMITS.views)
    expect(grewPastABound(listing(drawing(1), LIMITS.layers - 1, LIMITS.views - 1), full)).toBeUndefined()
    expect(grewPastABound(full, listing(full, LIMITS.layers + 1, LIMITS.views))).toEqual({ of: 'layers', limit: 200 })
    expect(grewPastABound(full, listing(full, LIMITS.layers, LIMITS.views + 1))).toEqual({ of: 'saved views', limit: 200 })
  })

  it('counts the layers of each diagram by itself, the open one as its file will hold it', () => {
    const inner = listing(drawing(1), LIMITS.layers)
    const holder: ArchDocument = { ...drawing(2), diagrams: { g1: { ...newSubDiagram('Inside', 'g1'), layers: inner.layers } } }
    const open: ArchDocument = { ...holder, ...inner, diagrams: holder.diagrams, openDiagramId: 'g1' }

    expect(grewPastABound(holder, listing(holder, LIMITS.layers))).toBeUndefined()
    expect(grewPastABound(open, listing(open, LIMITS.layers + 1))).toEqual({ of: 'layers', limit: 200 })
  })

  it('is none where a diagram that lay past its layers or saved views is left with fewer or as many', () => {
    const past = listing(drawing(2), LIMITS.layers + 2, LIMITS.views + 2)
    expect(grewPastABound(past, listing(past, LIMITS.layers + 1, LIMITS.views + 1))).toBeUndefined()
    expect(grewPastABound(past, oneMore(past))).toBeUndefined()
  })

  it('refuses one Sankey more than a diagram holds, in the main diagram and in one inside a shape', () => {
    const full = withSankeys(drawing(2), SANKEY_LIMITS.sankeys, SANKEY_LIMITS.sankeys)
    expect(grewPastABound(withSankeys(drawing(2), SANKEY_LIMITS.sankeys - 1), withSankeys(drawing(2), SANKEY_LIMITS.sankeys))).toBeUndefined()
    expect(grewPastABound(full, withSankeys(drawing(2), SANKEY_LIMITS.sankeys + 1, SANKEY_LIMITS.sankeys))).toEqual({ of: 'Sankeys', limit: 200 })
    expect(grewPastABound(full, withSankeys(drawing(2), SANKEY_LIMITS.sankeys, SANKEY_LIMITS.sankeys + 1))).toEqual({ of: 'Sankeys', limit: 200 })
  })

  it('lets a diagram that lay past its Sankeys be changed in every way that adds none', () => {
    const past = withSankeys(drawing(2), SANKEY_LIMITS.sankeys + 5)
    expect(grewPastABound(past, oneMore(past))).toBeUndefined()
    expect(grewPastABound(past, withSankeys(drawing(2), SANKEY_LIMITS.sankeys + 4))).toBeUndefined()
    expect(grewPastABound(past, withSankeys(drawing(2), SANKEY_LIMITS.sankeys + 6))).toEqual({ of: 'Sankeys', limit: 200 })
  })

  it('refuses one Sankey more than a whole document holds', () => {
    const each = SANKEY_LIMITS.sankeys
    const doc = withSankeys(drawing(12), 0)
    const shapes = Object.keys(doc.nodes)
    const diagrams = Object.fromEntries(Array.from({ length: SANKEY_LIMITS.sankeysOfDocument / each }, (_, at) => [`g${at}`, withSankeys({ ...newSubDiagram('Inside', `g${at}`) } as unknown as ArchDocument, each)]))
    const nodes = Object.fromEntries(shapes.map((id, at) => [id, at < 10 ? { ...doc.nodes[id], explodesTo: `g${at}` } : doc.nodes[id]]))
    const full = { ...doc, nodes, diagrams } as ArchDocument
    expect(grewPastABound(doc, full)).toBeUndefined()
    expect(grewPastABound(full, withSankeys(full, 1))).toEqual({ of: 'Sankeys in all', limit: 2_000 })
    expect(grewPastABound(withSankeys(full, 1), withSankeys(full, 1))).toBeUndefined()
  })

  it('says each in one sentence that names the bound and what to do', () => {
    expect(holdsNoMore({ of: 'shapes', limit: LIMITS.nodes })).toBe('This drawing holds 20,000 shapes at the most, so nothing was changed. Remove some first, or put part of it into another drawing.')
    expect(holdsNoMore({ of: 'connectors', limit: LIMITS.edges })).toBe('This drawing holds 40,000 connectors at the most, so nothing was changed. Remove some first, or put part of it into another drawing.')
    expect(holdsNoMore({ of: 'diagrams inside shapes', limit: LIMITS.diagrams })).toBe('This drawing holds 1,000 diagrams inside shapes at the most, so nothing was changed. Remove some first.')
    expect(holdsNoMore({ of: 'layers', limit: LIMITS.layers })).toBe('A diagram holds 200 layers at the most, so nothing was changed. Remove or merge some first.')
    expect(holdsNoMore({ of: 'saved views', limit: LIMITS.views })).toBe('A diagram holds 200 saved views at the most, so nothing was changed. Remove some first.')
    expect(holdsNoMore({ of: 'Sankeys', limit: SANKEY_LIMITS.sankeys })).toBe('A diagram holds 200 Sankeys at the most, so nothing was changed. Remove some first.')
    expect(holdsNoMore({ of: 'Sankeys in all', limit: SANKEY_LIMITS.sankeysOfDocument })).toBe('This drawing holds 2,000 Sankeys in all at the most, so nothing was changed. Remove some first.')
  })
})
