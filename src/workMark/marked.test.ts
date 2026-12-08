import { describe, expect, it } from 'vitest'
import { readFactory } from '../factory/engine/graph'
import { factoryDoc } from '../factory/engine/testkit'
import { MARK_COLOURS } from './colours'
import { clearMarks, countMarks, markEach, markedStations, markShapes, toldApart } from './marked'

/** A drawing of this many sources, `s1` to `s<count>`, each joined to one shape `sink`. */
function sourcesOf(count: number) {
  const ids = Array.from({ length: count }, (_, i) => `s${i + 1}`)
  const doc = factoryDoc(
    [...ids.map((id) => ({ id, role: 'source' as const })), { id: 'sink' }],
    ids.map((id) => ({ id: `e-${id}`, from: id, to: 'sink' })),
  )
  return { doc, ids }
}

const drawing = () =>
  factoryDoc(
    [{ id: 'src', role: 'source' }, { id: 'door', inside: 'g' }, { id: 'b' }],
    [
      { id: 'e0', from: 'src', to: 'door' },
      { id: 'e1', from: 'door', to: 'b' },
    ],
    { g: { shapes: [{ id: 'x' }, { id: 'y' }], connectors: [{ id: 'i0', from: 'x', to: 'y' }] } },
  )

describe('the marks of a document', () => {
  it('changes a part of a mark and keeps the rest; a glyph or a form alone marks no shape, and null takes the part off again', () => {
    const doc = drawing()
    markShapes(doc, ['src'], { color: '#0072b2' })
    markShapes(doc, ['src', 'b'], { glyph: 'rocket', form: 'diamond' })
    expect(doc.nodes.src.mark).toEqual({ color: '#0072b2', glyph: 'rocket', form: 'diamond' })
    expect('mark' in doc.nodes.b).toBe(false)
    markShapes(doc, ['src'], { color: '#009e73' })
    expect(doc.nodes.src.mark).toEqual({ color: '#009e73', glyph: 'rocket', form: 'diamond' })
    markShapes(doc, ['src'], { glyph: null, form: null })
    expect(doc.nodes.src.mark).toEqual({ color: '#009e73' })
  })

  it('a mark is set whole and taken away whole: a shape never keeps an empty one', () => {
    const doc = drawing()
    markShapes(doc, ['src', 'b', 'nobody'], { color: '#0072b2' })
    expect(doc.nodes.src.mark).toEqual({ color: '#0072b2' })
    expect(doc.nodes.b.mark).not.toBe(doc.nodes.src.mark)
    markShapes(doc, ['src'], null)
    expect('mark' in doc.nodes.src).toBe(false)
    expect(countMarks(doc)).toBe(1)
  })

  it('are found by the ids a run knows shapes by, in the diagram inside a shape too', () => {
    const doc = drawing()
    const stations = readFactory(doc).stations
    expect(markedStations(doc, stations).size).toBe(0)
    markShapes(doc, ['src'], { color: '#0072b2' })
    markShapes(doc.diagrams!.g, ['y'], { color: '#009e73' })
    expect([...markedStations(doc, stations)]).toEqual([
      ['src', { color: '#0072b2' }],
      ['door/y', { color: '#009e73' }],
    ])
    expect(countMarks(doc)).toBe(2)
  })

  it('each shape with no mark gets a colour that no mark of the diagram has, and a marked one keeps its own', () => {
    const doc = drawing()
    markShapes(doc, ['door'], { color: MARK_COLOURS[0].color })
    expect(markEach(doc, ['src', 'door', 'b', 'nobody'], 'work')).toBe(2)
    expect(doc.nodes.door.mark).toEqual({ color: MARK_COLOURS[0].color })
    expect([doc.nodes.src.mark, doc.nodes.b.mark]).toEqual([{ color: MARK_COLOURS[1].color }, { color: MARK_COLOURS[2].color }])
    expect(markEach(doc, ['src', 'door', 'b'], 'work')).toBe(0)
  })

  it('seven sources of tiles are told apart, the seventh by its form: no two wear the same colour and form', () => {
    const { doc, ids } = sourcesOf(7)
    expect(markEach(doc, ids, 'work')).toBe(7)
    expect(doc.nodes.s1.mark).toEqual({ color: MARK_COLOURS[0].color })
    expect(doc.nodes.s7.mark).toEqual({ color: MARK_COLOURS[0].color, form: 'diamond' })
    expect(toldApart(doc, ids, 'work')).toEqual({ byForm: true, alike: [] })
  })

  it('seven sources of dots are not: the seventh shares the first one’s colour, and both are named', () => {
    const { doc, ids } = sourcesOf(7)
    markEach(doc, ids, 'data')
    expect(doc.nodes.s7.mark).toEqual({ color: MARK_COLOURS[0].color })
    const told = toldApart(doc, ids, 'data')
    expect(told.byForm).toBe(false)
    expect(told.alike.map((node) => node.id)).toEqual(['s1', 's7'])
  })

  it('twenty-five sources of tiles: twenty-four are told apart, each colour in each form, and the twenty-fifth looks like the first', () => {
    const { doc, ids } = sourcesOf(25)
    markEach(doc, ids, 'work')
    expect(toldApart(doc, ids.slice(0, 24), 'work')).toEqual({ byForm: true, alike: [] })
    expect(toldApart(doc, ids, 'work').alike.map((node) => node.id)).toEqual(['s1', 's25'])
  })

  it('six sources or fewer are told by their colours alone, and a shape with no mark is told from nothing', () => {
    const { doc, ids } = sourcesOf(6)
    markEach(doc, ids.slice(0, 5), 'work')
    expect(toldApart(doc, ids, 'work')).toEqual({ byForm: false, alike: [] })
  })

  it('every mark is taken away at once, in every diagram of the document', () => {
    const doc = drawing()
    markShapes(doc, ['src', 'b'], { color: '#0072b2' })
    markShapes(doc.diagrams!.g, ['x'], { color: '#009e73' })
    clearMarks(doc)
    expect(countMarks(doc)).toBe(0)
    expect('mark' in doc.nodes.src || 'mark' in doc.diagrams!.g.nodes.x).toBe(false)
  })
})
