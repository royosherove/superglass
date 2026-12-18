import { describe, expect, it } from 'vitest'
import type { ArchDocument, ID } from '../model/types'
import { threatsAndFixes } from '../samples/bikeShare/threats'
import { BOUNDARY_CONCEPTS, boundariesOf, isBoundary } from './boundaries'
import { made, TRUST_BOUNDARY } from './testing'

describe('which zones are trust boundaries', () => {
  it('a zone of the pack Threat modelling or of the Architecture pack is one', () => {
    expect(BOUNDARY_CONCEPTS).toEqual([TRUST_BOUNDARY, 'boundary'])
    const d = made()
    d.zone('own', 'ground', [0, 0, 400, 400])
    d.zone('architecture', 'ground', [1000, 0, 400, 400], 'boundary')
    expect(boundariesOf(d.doc).all).toEqual(['own', 'architecture'])
  })

  it('a legend, a plain zone and a zone of another concept are none', () => {
    const d = made()
    d.zone('legend', 'ground', [0, 0, 400, 400], 'threat-legend')
    d.zone('plain', 'ground', [1000, 0, 400, 400], null)
    d.zone('c4', 'ground', [2000, 0, 400, 400], 'c4-boundary')
    expect(Object.values(d.doc.nodes).map(isBoundary)).toEqual([false, false, false])
    expect(boundariesOf(d.doc).all).toEqual([])
  })

  it('a shape that wears the concept of a boundary and is no zone is none', () => {
    const d = made()
    d.shape('box', 'ground', 0, 0)
    d.doc.nodes.box.concept = TRUST_BOUNDARY
    expect(boundariesOf(d.doc).all).toEqual([])
  })
})

describe('how trust boundaries nest', () => {
  /** Three boundaries, one inside the other, laid in the file from the innermost out, and a shape in each ring. */
  function threeDeep(layerOf: Record<'outer' | 'middle' | 'inner', ID> = { outer: 'ground', middle: 'ground', inner: 'ground' }) {
    const d = made(['low', 'ground'])
    d.zone('inner', layerOf.inner, [0, 0, 300, 300])
    d.zone('middle', layerOf.middle, [0, 0, 900, 900])
    d.zone('outer', layerOf.outer, [0, 0, 1800, 1800])
    d.shape('in_inner', layerOf.inner, 0, 0)
    d.shape('in_middle', layerOf.middle, 400, 0)
    d.shape('in_outer', layerOf.outer, 800, 0)
    d.shape('beside', 'ground', 5000, 0)
    return boundariesOf(d.doc)
  }

  it('zones nested three deep: each names the ones round it, the outermost first', () => {
    const three = threeDeep()
    expect(three.all).toEqual(['outer', 'middle', 'inner'])
    expect(three.around('outer')).toEqual([])
    expect(three.around('middle')).toEqual(['outer'])
    expect(three.around('inner')).toEqual(['outer', 'middle'])
  })

  it('a shape stands in the boundary that holds its centre and in every boundary round that one', () => {
    const three = threeDeep()
    expect(three.around('in_inner')).toEqual(['outer', 'middle', 'inner'])
    expect(three.around('in_middle')).toEqual(['outer', 'middle'])
    expect(three.around('in_outer')).toEqual(['outer'])
  })

  it('a shape beside every boundary, and a shape that is not there, stand in none', () => {
    const three = threeDeep()
    expect(three.around('beside')).toEqual([])
    expect(three.around('nobody')).toEqual([])
    expect(three.around('constructor')).toEqual([])
  })

  it('names the boundary that a shape or a boundary stands next inside, and none for what stands in none', () => {
    const three = threeDeep()
    expect(['in_inner', 'in_middle', 'in_outer', 'inner', 'middle'].map((id) => three.innermost(id))).toEqual(['inner', 'middle', 'outer', 'middle', 'outer'])
    expect(['outer', 'beside', 'nobody', 'constructor'].map((id) => three.innermost(id))).toEqual([undefined, undefined, undefined, undefined])
  })

  it('inside is read on the plan: a boundary on a lower layer stands inside the one above it', () => {
    const storeys = threeDeep({ outer: 'ground', middle: 'ground', inner: 'low' })
    expect(storeys.around('inner')).toEqual(['outer', 'middle'])
    expect(storeys.around('in_inner')).toEqual(['outer', 'middle', 'inner'])
  })

  it('a shape on a layer with no boundary stands in none, whatever lies over it on the plan', () => {
    const d = made(['low', 'ground'])
    d.zone('zone', 'ground', [0, 0, 600, 600])
    d.shape('under', 'low', 0, 0)
    expect(boundariesOf(d.doc).around('under')).toEqual([])
  })

  it('two boundaries that cover each other’s centre stand in neither; a shape at that place stands in both, the larger first', () => {
    const d = made()
    d.zone('smaller', 'ground', [100, 0, 500, 500])
    d.zone('larger', 'ground', [0, 0, 600, 600])
    d.shape('shared', 'ground', 50, 0)
    const two = boundariesOf(d.doc)
    expect(two.around('smaller')).toEqual([])
    expect(two.around('larger')).toEqual([])
    expect(two.around('shared')).toEqual(['larger', 'smaller'])
  })

  it('two boundaries of one outline stand in neither and keep the order of the file', () => {
    const d = made()
    d.zone('first', 'ground', [0, 0, 600, 600])
    d.zone('second', 'ground', [0, 0, 600, 600])
    const two = boundariesOf(d.doc)
    expect(two.all).toEqual(['first', 'second'])
    expect([two.around('first'), two.around('second')]).toEqual([[], []])
  })

  it('a turned boundary is read as it is drawn: its corners leave the frame that held it straight', () => {
    const d = made()
    d.zone('frame', 'ground', [0, 0, 1000, 1000])
    d.zone('held', 'ground', [0, 0, 900, 900])
    expect(boundariesOf(d.doc).around('held')).toEqual(['frame'])
    d.doc.nodes.held.rotation = 45
    expect(boundariesOf(d.doc).around('held')).toEqual([])
  })
})

describe('the shipped example of threats and fixes', () => {
  const drawing: ArchDocument = threatsAndFixes()
  const idOf = (name: string): ID => Object.values(drawing.nodes).find((shape) => shape.label.replace('\n', ' ') === name)?.id ?? `no shape named ${name}`
  const nameOf = (id: ID): string => drawing.nodes[id].label.replace('\n', ' ')
  const read = boundariesOf(drawing)
  const around = (name: string): string[] => read.around(idOf(name)).map(nameOf)
  const STREET = 'Trust boundary: the street docks'
  const SERVICES = "Trust boundary: the bike share's services"

  it('reads its two frames as trust boundaries, the larger first, neither inside the other', () => {
    expect(read.all.map(nameOf)).toEqual([SERVICES, STREET])
    expect([around(SERVICES), around(STREET)]).toEqual([[], []])
  })

  it('the dock stands in the street’s boundary and the three services in theirs', () => {
    expect(around('Dock')).toEqual([STREET])
    expect(['Gateway', 'Rentals', 'Rentals database'].map(around)).toEqual([[SERVICES], [SERVICES], [SERVICES]])
  })

  it('the rider and the app stand in no boundary', () => {
    expect([around('Rider'), around("Rider's app")]).toEqual([[], []])
  })
})
