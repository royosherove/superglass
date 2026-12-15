import { beforeEach, describe, expect, it } from 'vitest'
import { layoutHomeLoops } from '../geometry/homeLoopLayout'
import { createNode } from '../model/defaults'
import { subDiagramsOf, trailOf } from '../model/diagrams'
import { HOME_LOOP_COLORS, homeLoopsOf } from '../model/homeLoop'
import { withManyHomeLoops } from '../model/testing/homeLoops'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { FULL, full } from '../persistence/testing/documents'
import { homeLoops } from '../samples/testing'
import { useDoc } from './docStore'

const s = () => useDoc.getState()
const loopsNow = () => homeLoopsOf(s().doc)

describe('loops while a diagram inside a shape is open', () => {
  beforeEach(() => s().setDocument(parseDocument(full()).doc))

  it('entering a diagram shows its own loops and leaving gives the outer ones back', () => {
    expect(loopsNow()).toEqual(Object.values(FULL.loops ?? {}))
    expect(s().enterDiagram('n_a')).toBe(true)
    expect(loopsNow()).toEqual(Object.values(FULL.diagrams.g_inside.loops ?? {}))
    s().exitDiagram()
    expect(loopsNow()).toEqual(Object.values(FULL.loops ?? {}))
  })

  it('a diagram with no loops shows none of the diagram it was entered from', () => {
    expect(s().enterDiagram('n_b')).toBe(true)
    expect(loopsNow()).toEqual([])
    s().exitDiagram()
    expect(loopsNow()).toEqual(Object.values(FULL.loops ?? {}))
  })

  it('the file is the same whichever diagram is open when it is written', () => {
    const fromTheTop = serializeDocument(s().doc)
    s().enterDiagram('n_b')
    expect(serializeDocument(s().doc)).toBe(fromTheTop)
    s().exitDiagram()
    s().enterDiagram('n_a')
    expect(serializeDocument(s().doc)).toBe(fromTheTop)
  })
})

/** What memory holds as the loops of the open diagram, by id: also a loop that no reader is handed. */
const held = () => Object.keys(s().doc.loops ?? {})
const steps = () => s().past.length
/** A shape that is not in the diagram yet, on the sample's layer. */
const shape = (id: string) => createNode({ id, layerId: 'l_ground', x: 300, z: 300, label: id })

describe('a loop follows its shapes', () => {
  beforeEach(() => s().setDocument(homeLoops()))

  it('removing a shape removes its loops in the same undo step', () => {
    s().removeItems(['n_east'], [])
    expect(held()).toEqual(['h_north', 'h_southwest'])
    expect(steps()).toBe(1)
    s().removeItems(['n_home'], [])
    expect('loops' in s().doc).toBe(false)
    expect(steps()).toBe(2)
  })

  it('removing a layer removes the loops of its shapes', () => {
    const above = s().addLayer({ name: 'Above' })
    s().updateNode('n_north', { layerId: above })
    const before = steps()
    s().removeLayer(above)
    expect(held()).toEqual(['h_east', 'h_southwest'])
    expect(steps()).toBe(before + 1)
  })

  it('undo brings the shape and its loops back', () => {
    const before = s().doc
    s().removeItems(['n_home'], [])
    s().undo()
    expect(s().doc).toBe(before)
    expect(loopsNow().map((loop) => loop.id)).toEqual(['h_east', 'h_north', 'h_southwest'])
  })

  it('a new shape with the id of a removed one wears none of its loops', () => {
    s().removeItems(['n_east'], [])
    s().addNode(shape('n_east'))
    expect(loopsNow().map((loop) => loop.id)).toEqual(['h_north', 'h_southwest'])
  })

  it('wrapping two shapes removes the loop between them; one Undo brings it back', () => {
    const before = steps()
    expect(s().wrapNodes(['n_home', 'n_east'], { label: 'Both' })).not.toBeNull()
    expect('loops' in s().doc).toBe(false)
    expect(steps()).toBe(before + 1)
    s().undo()
    expect(held()).toEqual(['h_east', 'h_north', 'h_southwest'])
  })

  it('a shape that is moved, turned or resized keeps its loops, laid from where it stands now', () => {
    const loops = s().doc.loops
    s().updateNode('n_east', { position: { x: 900, z: 120 } })
    s().updateNode('n_east', { rotation: 45 })
    s().updateNode('n_home', { size: { width: 300, depth: 200 } })
    expect(s().doc.loops).toBe(loops)
    const east = layoutHomeLoops(s().doc).get('h_east')
    expect(east?.along.x).toBeCloseTo(900 / Math.hypot(900, 120))
    expect(east?.along.z).toBeCloseTo(120 / Math.hypot(900, 120))
  })
})

describe('the four actions of a loop', () => {
  beforeEach(() => s().setDocument(homeLoops()))

  it('addHomeLoop lays a loop in the next colour at its home, in one step', () => {
    const id = s().addHomeLoop({ home: 'n_east', end: 'n_north' })
    expect(loopsNow().at(-1)).toEqual({ id, home: 'n_east', end: 'n_north', color: HOME_LOOP_COLORS[1] })
    expect(steps()).toBe(1)
    expect(s().addHomeLoop({ home: 'n_north', end: 'n_east', color: ' #ABC ' })).not.toBeNull()
    expect(loopsNow().at(-1)?.color).toBe('#ABC')
  })

  it('addHomeLoop refuses a taken pair, one shape twice and a missing shape', () => {
    const before = s().doc
    expect(s().addHomeLoop({ home: 'n_home', end: 'n_east' })).toBeNull()
    expect(s().addHomeLoop({ home: 'n_home', end: 'n_home' })).toBeNull()
    expect(s().addHomeLoop({ home: 'n_home', end: 'n_gone' })).toBeNull()
    expect(s().addHomeLoop({ home: 'n_gone', end: 'n_east' })).toBeNull()
    expect(s().addHomeLoop({ home: 'n_east', end: 'n_north', color: 'red' })).toBeNull()
    expect(s().doc).toBe(before)
    expect(steps()).toBe(0)
  })

  it('addHomeLoop and updateHomeLoop refuse a home or an end that is no text', () => {
    const noText = ['n_north'] as unknown as string
    const before = s().doc
    expect(s().addHomeLoop({ home: noText, end: 'n_southwest' })).toBeNull()
    expect(s().addHomeLoop({ home: 'n_southwest', end: noText })).toBeNull()
    expect(s().updateHomeLoop('h_east', { home: noText })).toBe(false)
    expect(s().updateHomeLoop('h_east', { end: noText })).toBe(false)
    expect(s().doc).toBe(before)
    expect(steps()).toBe(0)
    expect(held()).toEqual(['h_east', 'h_north', 'h_southwest'])
  })

  it('a loop past the most a diagram or a document keeps is not made', () => {
    s().setDocument(withManyHomeLoops(homeLoops(), LIMITS.loops - 3))
    expect(s().addHomeLoop({ home: 'n_east', end: 'n_north' })).toBeNull()
    expect(s().addHomeLoopWithEnd(shape('n_new'), 'n_home')).toBeNull()
    expect(s().doc.nodes.n_new).toBeUndefined()
    expect(steps()).toBe(0)

    const full = withManyHomeLoops(homeLoops(), LIMITS.loops - 3)
    const closed = Object.fromEntries(Array.from({ length: LIMITS.loopsInAll / LIMITS.loops }, (_, at) => [`g${at}`, { ...full, id: `g${at}`, name: `g${at}` }]))
    s().setDocument({ ...homeLoops(), diagrams: closed })
    expect(s().addHomeLoop({ home: 'n_east', end: 'n_north' })).toBeNull()
  })

  it('addHomeLoopWithEnd is one undo step', () => {
    const before = s().doc
    const id = s().addHomeLoopWithEnd(shape('n_new'), 'n_home')
    expect(s().doc.nodes.n_new.label).toBe('n_new')
    expect(loopsNow().at(-1)).toEqual({ id, home: 'n_home', end: 'n_new', color: HOME_LOOP_COLORS[3] })
    expect(steps()).toBe(1)
    s().undo()
    expect(s().doc).toBe(before)
  })

  it('addHomeLoopWithEnd lays no shape where there can be no loop: no such home, or a shape that is there already', () => {
    const before = s().doc
    expect(s().addHomeLoopWithEnd(shape('n_new'), 'n_gone')).toBeNull()
    expect(s().addHomeLoopWithEnd(shape('n_east'), 'n_north')).toBeNull()
    expect(s().doc).toBe(before)
  })

  it('updateHomeLoop is one step and refuses a taken pair', () => {
    expect(s().updateHomeLoop('h_east', { home: 'n_east', end: 'n_home', color: '#123456' })).toBe(true)
    expect(loopsNow()[0]).toEqual({ id: 'h_east', home: 'n_east', end: 'n_home', color: '#123456' })
    expect(held()).toEqual(['h_east', 'h_north', 'h_southwest'])
    expect(steps()).toBe(1)
    const before = s().doc
    expect(s().updateHomeLoop('h_north', { end: 'n_southwest' })).toBe(false)
    expect(s().updateHomeLoop('h_north', { end: 'n_home' })).toBe(false)
    expect(s().updateHomeLoop('h_north', { color: 'auto' })).toBe(false)
    expect(s().updateHomeLoop('h_gone', { color: '#123456' })).toBe(false)
    expect(s().doc).toBe(before)
  })

  it('a new colour alone is taken: a loop does not stand in its own way', () => {
    expect(s().updateHomeLoop('h_east', { color: '#123456' })).toBe(true)
    expect(loopsNow()[0].color).toBe('#123456')
    expect(s().updateHomeLoop('h_east', { color: '#123456' })).toBe(true)
    expect(steps()).toBe(1)
  })

  it('removeHomeLoop is one step and keeps both shapes', () => {
    s().removeHomeLoop('h_east')
    expect(held()).toEqual(['h_north', 'h_southwest'])
    expect(Object.keys(s().doc.nodes)).toEqual(['n_home', 'n_east', 'n_north', 'n_southwest'])
    expect(steps()).toBe(1)
    s().removeHomeLoop('h_gone')
    expect(steps()).toBe(1)
    s().undo()
    expect(held()).toEqual(['h_east', 'h_north', 'h_southwest'])
  })
})

describe('an end of a loop that is moved to another shape', () => {
  beforeEach(() => s().setDocument(homeLoops()))
  const steps = () => s().past.length

  it('a new end alone and a new home alone are each one step, and Undo gives the document of before to the number', () => {
    for (const patch of [{ end: 'n_free' }, { home: 'n_free' }]) {
      const doc = homeLoops()
      doc.nodes.n_free = createNode({ id: 'n_free', layerId: doc.layers[0].id, x: 900, z: 900, label: 'Free' })
      s().setDocument(doc)
      const before = s().doc
      expect(s().updateHomeLoop('h_southwest', patch)).toBe(true)
      expect(loopsNow().find((loop) => loop.id === 'h_southwest')).toEqual({ ...homeLoopsOf(before).find((loop) => loop.id === 'h_southwest'), ...patch })
      expect(loopsNow().map((loop) => loop.id)).toEqual(homeLoopsOf(before).map((loop) => loop.id))
      expect(steps()).toBe(1)
      s().undo()
      expect(s().doc).toBe(before)
    }
  })

  it('a move that is refused changes nothing and lays no step', () => {
    const before = s().doc
    expect(s().updateHomeLoop('h_east', { end: 'n_home' })).toBe(false)
    expect(s().updateHomeLoop('h_east', { home: 'n_east' })).toBe(false)
    expect(s().updateHomeLoop('h_east', { end: 'n_north' })).toBe(false)
    expect(s().updateHomeLoop('h_east', { end: 'n_nowhere' })).toBe(false)
    expect(s().doc).toBe(before)
    expect([steps(), s().dirty]).toEqual([0, false])
  })

  it('a move in the open diagram leaves the loops of the diagram inside a shape and of the diagram around it the very objects, also where they have its id', () => {
    s().setDocument(parseDocument(full()).doc)
    const inner = homeLoopsOf(subDiagramsOf(s().doc).g_inside)[0]
    const third = Object.keys(s().doc.nodes).find((id) => id !== 'n_a' && id !== 'n_b') as string
    expect([inner.id, loopsNow()[0].id]).toEqual(['h_ab', 'h_ab'])
    expect(s().updateHomeLoop('h_ab', { end: third })).toBe(true)
    expect(loopsNow()[0].end).toBe(third)
    expect(homeLoopsOf(subDiagramsOf(s().doc).g_inside)[0]).toBe(inner)

    expect(s().enterDiagram('n_a')).toBe(true)
    const outer = homeLoopsOf(trailOf(s().doc)[0])[0]
    expect(loopsNow()[0]).toBe(inner)
    const fourth = Object.keys(s().doc.nodes).find((id) => id !== inner.home && id !== inner.end) as string
    expect(s().updateHomeLoop('h_ab', { home: fourth })).toBe(true)
    expect(loopsNow()[0]).toEqual({ ...inner, home: fourth })
    expect(homeLoopsOf(trailOf(s().doc)[0])[0]).toBe(outer)
    expect(outer.end).toBe(third)
  })
})

describe('a trip of a loop that is hidden', () => {
  beforeEach(() => s().setDocument(homeLoops()))

  it('hiding a trip is one step, Undo gives back the very document of before, and showing both again is one more', () => {
    const before = s().doc
    expect(s().updateHomeLoop('h_east', { hidden: 'back' })).toBe(true)
    expect(loopsNow().find((loop) => loop.id === 'h_east')).toEqual({ ...homeLoopsOf(before).find((loop) => loop.id === 'h_east'), hidden: 'back' })
    expect(homeLoopsOf(s().doc).filter((loop) => loop.id !== 'h_east')).toEqual(homeLoopsOf(before).filter((loop) => loop.id !== 'h_east'))
    expect(steps()).toBe(1)
    s().undo()
    expect(s().doc).toBe(before)
    s().redo()
    expect(s().updateHomeLoop('h_east', { hidden: 'none' })).toBe(true)
    expect(steps()).toBe(2)
    expect(serializeDocument(s().doc)).toBe(serializeDocument(before))
  })

  it('a patch that hides what is hidden, or shows what is shown, lays no step', () => {
    expect(s().updateHomeLoop('h_east', { hidden: 'none' })).toBe(true)
    expect([steps(), s().dirty]).toEqual([0, false])
    expect(s().updateHomeLoop('h_east', { hidden: 'out' })).toBe(true)
    const hidden = s().doc
    expect(s().updateHomeLoop('h_east', { hidden: 'out' })).toBe(true)
    expect(s().doc).toBe(hidden)
    expect(steps()).toBe(1)
  })
})

describe('the width of a loop that is written many times in one drag', () => {
  beforeEach(() => s().setDocument(homeLoops()))
  const steps = () => s().past.length
  const wideNow = () => loopsNow().find((loop) => loop.id === 'h_east')?.wide
  const WIDTHS = [0.2, 0.35, 0.5, 0.75, 1]

  it('five widths between begin and commit are one step: Undo gives back the very document of before and Redo the last width', () => {
    const before = s().doc
    s().begin()
    for (const wide of WIDTHS) expect(s().updateHomeLoop('h_east', { wide })).toBe(true)
    expect(steps()).toBe(0)
    s().commit()
    expect([steps(), wideNow()]).toEqual([1, 1])
    s().undo()
    expect(s().doc).toBe(before)
    s().redo()
    expect([steps(), wideNow()]).toEqual([1, 1])
  })

  it('a drag that is cancelled gives back the very document of before, with the mark of unsaved changes as it was', () => {
    for (const unsaved of [false, true]) {
      if (unsaved) s().updateHomeLoop('h_east', { hidden: 'back' })
      const before = s().doc
      const stepsBefore = steps()
      s().begin()
      for (const wide of WIDTHS) expect(s().updateHomeLoop('h_east', { wide })).toBe(true)
      s().cancel()
      expect(s().doc).toBe(before)
      expect([steps(), s().dirty]).toEqual([stepsBefore, unsaved])
    }
  })

  it('outside a drag a width is one step, and taking it away is one more', () => {
    const before = s().doc
    expect(s().updateHomeLoop('h_east', { wide: 0.5 })).toBe(true)
    expect([steps(), wideNow()]).toEqual([1, 0.5])
    expect(s().updateHomeLoop('h_east', { wide: null })).toBe(true)
    expect(steps()).toBe(2)
    expect(serializeDocument(s().doc)).toBe(serializeDocument(before))
  })

  it('the width that stands, and no width on a loop that says none, lay no step', () => {
    const plain = s().doc
    expect(s().updateHomeLoop('h_east', { wide: null })).toBe(true)
    expect(s().doc).toBe(plain)
    expect([steps(), s().dirty]).toEqual([0, false])
    expect(s().updateHomeLoop('h_east', { wide: 0.5 })).toBe(true)
    const wide = s().doc
    expect(s().updateHomeLoop('h_east', { wide: 0.5 })).toBe(true)
    expect(s().doc).toBe(wide)
    expect(steps()).toBe(1)
  })

  it('what is no width is refused and changes nothing, inside a drag too', () => {
    const noWidths = [0, -0.5, 2, Number.NaN, '0.5' as unknown as number]
    const before = s().doc
    for (const wide of noWidths) expect(s().updateHomeLoop('h_east', { wide })).toBe(false)
    expect(s().doc).toBe(before)
    s().begin()
    expect(s().updateHomeLoop('h_east', { wide: 0.5 })).toBe(true)
    const inDrag = s().doc
    for (const wide of noWidths) expect(s().updateHomeLoop('h_east', { wide })).toBe(false)
    expect(s().doc).toBe(inDrag)
    s().commit()
    expect([steps(), wideNow()]).toEqual([1, 0.5])
  })
})
