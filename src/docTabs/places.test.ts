import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import { newSubDiagram } from '../model/diagrams'
import type { ArchDocument } from '../model/types'
import { isAlive, lit, MAX_PLACE_TABS, placesOf, pruned, shownOrder, stageTrail, withoutPlace, withPlace } from './places'
import type { PlaceTab } from './places'
import { stripWith, withDrawingInFront, withoutTab } from './tabs'
import { WHY_NO_PLACE } from './words'

const NONE: readonly PlaceTab[] = []
const everyOneAlive = (): boolean => true

/** The places after each of `diagrams` of the drawing was asked for in turn, each by a shape named after it. */
function placesOn(drawing: string, ...diagrams: string[]): readonly PlaceTab[] {
  return diagrams.reduce((places, diagram) => withPlace(places, { drawing, diagram, way: [`shape of ${diagram}`] }, everyOneAlive).places, NONE)
}

/** The drawing `ay`: its shapes a and twin both open g_a, whose shape in opens g_b. */
function drawingAy(): ArchDocument {
  const doc = { ...createDocument('Ay'), id: 'ay' }
  doc.nodes.a = { ...createNode({ layerId: doc.layers[0].id, id: 'a' }), explodesTo: 'g_a' }
  doc.nodes.twin = { ...createNode({ layerId: doc.layers[0].id, id: 'twin' }), explodesTo: 'g_a' }
  const inside = newSubDiagram('Inside a', 'g_a')
  inside.nodes.in = { ...createNode({ layerId: inside.layers[0].id, id: 'in' }), explodesTo: 'g_b' }
  doc.diagrams = { g_a: inside, g_b: newSubDiagram('Inside in', 'g_b') }
  return doc
}

/** That drawing with the stage two levels down: in g_b, through a and then in. */
function ayStandingInGb(): ArchDocument {
  const doc = drawingAy()
  const { diagrams, ...top } = doc
  const middle = diagrams?.g_a
  const deep = diagrams?.g_b
  if (!middle || !deep) throw new Error('the drawing has lost a diagram')
  return { ...doc, ...deep, openDiagramId: 'g_b', trail: [{ ...top, diagramId: null, viaNodeId: 'a' }, { ...middle, diagramId: 'g_a', viaNodeId: 'in' }] }
}

describe('the tabs of the diagrams inside shapes', () => {
  it('give a diagram of a drawing a tab that holds its drawing, its diagram and the way a person took to it', () => {
    const { places, key } = withPlace(NONE, { drawing: 'ay', diagram: 'g_a', way: ['a'] }, everyOneAlive)
    expect(places).toEqual([{ key, drawing: 'ay', diagram: 'g_a', way: ['a'] }])
    expect(key).not.toBeNull()
  })

  it('give one tab to a diagram that two shapes open, and keep the way a person took last', () => {
    const first = withPlace(NONE, { drawing: 'ay', diagram: 'g_a', way: ['a'] }, everyOneAlive)
    const again = withPlace(first.places, { drawing: 'ay', diagram: 'g_a', way: ['twin'] }, everyOneAlive)
    expect(again.key).toBe(first.key)
    expect(again.places).toEqual([{ key: first.key, drawing: 'ay', diagram: 'g_a', way: ['twin'] }])
  })

  it('tell the same diagram id of two drawings apart, and two pairs of ids that read alike when joined', () => {
    const keys = [
      ['ay', 'g_a'],
      ['bee', 'g_a'],
      ['ay-g', 'a'],
      ['ay', 'g-a'],
    ].map(([drawing, diagram]) => withPlace(NONE, { drawing, diagram, way: [] }, everyOneAlive).key)
    expect(new Set(keys).size).toBe(4)
  })

  it('refuse a fifth, and say how many there can be', () => {
    const four = placesOn('ay', 'g1', 'g2', 'g3', 'g4')
    expect(four).toHaveLength(MAX_PLACE_TABS)
    const fifth = withPlace(four, { drawing: 'bee', diagram: 'g5', way: ['s'] }, everyOneAlive)
    expect(fifth).toEqual({ places: four, key: null })
    expect(WHY_NO_PLACE.full).toBe(`${MAX_PLACE_TABS} diagrams inside shapes have a tab, the most there can be: close one first`)
  })

  it('make room for a fifth by dropping the ones whose diagram nobody can reach any more', () => {
    const four = placesOn('ay', 'g1', 'g2', 'g3', 'g4')
    const fifth = withPlace(four, { drawing: 'ay', diagram: 'g5', way: ['s'] }, (place) => place.diagram !== 'g2')
    expect(fifth.places.map((place) => place.diagram)).toEqual(['g1', 'g3', 'g4', 'g5'])
    expect(fifth.key).toBe(fifth.places[3].key)
  })

  it('keep a place that nobody can reach while there is room: the step back that brings its shape back brings its tab back', () => {
    const three = placesOn('ay', 'g1', 'g2')
    const more = withPlace(three, { drawing: 'ay', diagram: 'g3', way: ['s'] }, () => false)
    expect(more.places.map((place) => place.diagram)).toEqual(['g1', 'g2', 'g3'])
  })

  it('take one out by its key and leave the others in their order', () => {
    const places = placesOn('ay', 'g1', 'g2', 'g3')
    expect(withoutPlace(places, places[1].key).map((place) => place.diagram)).toEqual(['g1', 'g3'])
    expect(withoutPlace(places, 'no such key')).toEqual(places)
  })

  it('know the places of one drawing', () => {
    const places = [...placesOn('ay', 'g1'), ...placesOn('bee', 'g1', 'g2')]
    expect(placesOf(places, 'bee').map((place) => place.diagram)).toEqual(['g1', 'g2'])
    expect(placesOf(places, 'sea')).toEqual([])
  })
})

describe('a place tab is alive', () => {
  const [inA] = placesOn('ay', 'g_a')

  it('while a shape of its drawing still leads to its diagram', () => {
    expect(isAlive(inA, drawingAy())).toBe(true)
    const oneLeft = drawingAy()
    delete oneLeft.nodes.a
    expect(isAlive(inA, oneLeft)).toBe(true)
  })

  it('and not once the last shape that opened it is deleted, though the drawing keeps the diagram', () => {
    const none = drawingAy()
    delete none.nodes.a
    delete none.nodes.twin
    expect(none.diagrams?.g_a).toBeDefined()
    expect(isAlive(inA, none)).toBe(false)
  })

  it('and never in the document of another drawing', () => {
    expect(isAlive(inA, { ...drawingAy(), id: 'bee' })).toBe(false)
  })
})

describe('the place tab that is lit', () => {
  it('is none at the top of the drawing: the drawing’s own tab is', () => {
    expect(stageTrail(drawingAy())).toEqual([])
    expect(lit(placesOn('ay', 'g_a'), 'ay', [])).toBeNull()
  })

  it('reads the diagrams the stage went into from the top down, the open one last', () => {
    expect(stageTrail(ayStandingInGb())).toEqual(['g_a', 'g_b'])
  })

  it('stays on the place tab one level deeper, where the deeper diagram has no tab', () => {
    const places = placesOn('ay', 'g_a')
    expect(lit(places, 'ay', stageTrail(ayStandingInGb()))).toBe(places[0].key)
  })

  it('is the deepest diagram of the trail that has a tab', () => {
    const places = placesOn('ay', 'g_b', 'g_a')
    expect(lit(places, 'ay', ['g_a', 'g_b'])).toBe(places[0].key)
    expect(lit(places, 'ay', ['g_a'])).toBe(places[1].key)
  })

  it('is never a place of another drawing', () => {
    expect(lit(placesOn('bee', 'g_a'), 'ay', ['g_a'])).toBeNull()
  })
})

describe('the order in which the strip shows them', () => {
  const strip = stripWith(['ay', 'bee', 'sea'], 'bee')
  const shown = (places: readonly PlaceTab[]): string[] => shownOrder(strip, places).map((entry) => (entry.place ? `${entry.place.drawing}/${entry.place.diagram}` : entry.tab.drawing))

  it('is the strip’s own where no diagram inside has a tab', () => {
    expect(shown(NONE)).toEqual(['ay', 'bee', 'sea'])
  })

  it('puts each place right of the tab of its drawing, in the order they were asked for', () => {
    const places = [...placesOn('sea', 'g1'), ...placesOn('ay', 'g1', 'g2')]
    expect(shown(places)).toEqual(['ay', 'ay/g1', 'ay/g2', 'bee', 'sea', 'sea/g1'])
  })
})

describe('the places that go with their drawing’s tab', () => {
  const strip = stripWith(['ay', 'bee'], 'ay')
  const places = [...placesOn('ay', 'g1'), ...placesOn('bee', 'g1')]

  it('stay, the very same list, while every drawing has its tab', () => {
    expect(pruned(strip, places)).toBe(places)
  })

  it('are gone once the tab of their drawing is closed', () => {
    const closed = withoutTab(strip, strip.tabs[1].key)
    expect(pruned(closed, places).map((place) => place.drawing)).toEqual(['ay'])
  })

  it('are gone once the tab of their drawing takes another drawing', () => {
    expect(pruned(withDrawingInFront(strip, 'sea'), places).map((place) => place.drawing)).toEqual(['bee'])
  })
})
