import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { footprintCorners, pointInFootprint } from '../model/geometry'
import type { ArchDocument, ID, NodeItem } from '../model/types'
import { threatsAndFixes } from '../samples/bikeShare/threats'
import { sourcesOf } from '../testing/imports'
import { BOUNDARY_CONCEPTS, boundariesOf, isBoundary, squareKeys } from './boundaries'
import { chanceFrom, soup } from './largeDrawings'
import { made, TRUST_BOUNDARY } from './testing'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))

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

describe('the key of a square of a grid', () => {
  /** The keys of a hundred squares in a row and a column, on two layers. */
  const keysBy = (key: ReturnType<typeof squareKeys>): number[] => Array.from({ length: 100 }, (_, at) => key(at % 10, Math.floor(at / 10) - 5, at % 2))

  it('is one number for one square through a run, and another for another square', () => {
    const key = squareKeys()
    expect(keysBy(key)).toEqual(keysBy(key))
    expect(new Set(keysBy(key)).size).toBe(100)
  })

  it('is made with numbers that each making chooses anew: the same squares have other keys', () => {
    const [one, other] = [keysBy(squareKeys()), keysBy(squareKeys())]
    expect(one.filter((key, at) => key === other[at]).length).toBeLessThan(2)
  })

  it('draws its three numbers from the generator of the system, each for itself', () => {
    const asked = vi.spyOn(crypto, 'getRandomValues')
    const chance = vi.spyOn(Math, 'random')
    squareKeys()
    expect(asked).toHaveBeenCalledTimes(3)
    expect(chance).not.toHaveBeenCalled()
    vi.restoreAllMocks()
  })

  it('stands in a folder whose sources name no chance of the page', () => {
    const sources = sourcesOf('src/threats')
    expect(sources).toContain('src/threats/boundaries.ts')
    const named = sources.filter((file) => /\bMath\s*\.\s*random\b/.test(readFileSync(resolve(ROOT, file), 'utf8')))
    expect(named).toEqual([])
  })
})

describe('the boundaries round a shape, by the grids', () => {
  /** The same by asking every boundary, with no grid: those of the shape's layer that hold its centre, and every larger one that holds the whole outline of one of those; the larger first. */
  function aroundOneByOne(doc: ArchDocument, shape: NodeItem): ID[] {
    const area = (zone: NodeItem): number => zone.size.width * zone.size.depth
    const zones = Object.values(doc.nodes)
      .filter(isBoundary)
      .sort((a, b) => area(b) - area(a))
    const holders = zones.filter((zone) => zone.layerId === shape.layerId && pointInFootprint(zone, shape.position))
    const round = (zone: NodeItem): boolean => holders.some((holder) => area(zone) > area(holder) && footprintCorners(holder).every((corner) => pointInFootprint(zone, corner)))
    return zones.filter((zone) => holders.includes(zone) || round(zone)).map((zone) => zone.id)
  }

  it('are the boundaries that asking every one finds, in 200 drawings by chance with squares and lanes of many sizes, turned and not', () => {
    let held = 0
    for (let seed = 1; seed <= 200; seed++) {
      const doc = soup(chanceFrom(seed), 60, 80, 0, 400, seed % 2 === 0, 9)
      const boundaries = boundariesOf(doc)
      for (const shape of Object.values(doc.nodes)) {
        if (isBoundary(shape)) continue
        const around = aroundOneByOne(doc, shape)
        expect(boundaries.around(shape.id), `drawing ${seed}, ${shape.id}`).toEqual(around)
        held += around.length
      }
    }
    // The drawings are no empty proof: their shapes stand in thousands of boundaries.
    expect(held).toBeGreaterThan(5_000)
  })
})
