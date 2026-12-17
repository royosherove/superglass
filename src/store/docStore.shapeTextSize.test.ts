import { beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import { scaledFontSize, SHAPE_TEXT_SIZE } from '../model/textSize'
import type { ArchDocument } from '../model/types'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { itByTheClock, quickestOf, steadyMs } from '../testing/time'
import { useDoc } from './docStore'
import type { SettingsPatch } from './docStore'

const s = () => useDoc.getState()

/** The size of every shape of the document by its id: of the open diagram, of the diagrams inside shapes and of those under the open one. */
function sizes(doc: ArchDocument = s().doc): Record<string, number> {
  const tables = [doc.nodes, ...Object.values(doc.diagrams ?? {}).map((sub) => sub.nodes), ...(doc.trail ?? []).map((frame) => frame.nodes)]
  return Object.fromEntries(tables.flatMap((nodes) => Object.values(nodes).map((node) => [node.id, node.style.fontSize])))
}

/** The sizes as they stand, each in the share of the two numbers. */
const inShare = (was: Record<string, number>, from: number, to: number) => Object.fromEntries(Object.entries(was).map(([id, size]) => [id, scaledFontSize(size, from, to)]))

/**
 * A drawing that is open inside the diagram of its shape "a": a box, a picture and a heading in the diagram
 * under the open one, a note, a zone and a person in the open one, and a second diagram inside the shape "b".
 */
beforeEach(() => {
  const doc = createDocument('Drawing')
  const layerId = doc.layers[0].id
  for (const [id, kind] of [['a', 'box'], ['b', 'art'], ['c', 'text']] as const) doc.nodes[id] = createNode({ id, kind, x: 0, z: 0, layerId })
  s().setDocument(doc)
  s().createSubDiagram('b')
  s().createSubDiagram('a')
  s().enterDiagram('a')
  for (const kind of ['note', 'zone', 'person'] as const) s().addNode({ kind, layerId: s().doc.layers[0].id, x: 0, z: 0 })
  s().setDocument(s().doc)
})

describe('the size of the text on the shapes of a drawing, in the store', () => {
  it('the drawing of these rows has shapes of four sizes in the open diagram and in the one under it, and a second diagram inside a shape', () => {
    expect([Object.keys(s().doc.nodes).length, s().doc.trail?.length, Object.keys(s().doc.diagrams ?? {}).length]).toEqual([3, 1, 2])
    expect(Object.values(sizes()).sort((a, b) => a - b)).toEqual([13, 15, 15, 15, 17, 20])
  })

  it('20 sizes every text on every shape a third larger and the drawing says 20: one step of Undo, and one Undo gives every size and the settings back', () => {
    const [before, file] = [sizes(), serializeDocument(s().doc)]
    s().setShapeTextSize(20)
    expect(sizes()).toEqual(inShare(before, SHAPE_TEXT_SIZE, 20))
    expect([s().doc.settings.shapeFontSize, s().past.length, s().dirty]).toEqual([20, 1, true])
    s().undo()
    expect([serializeDocument(s().doc), s().past.length]).toEqual([file, 0])
    s().redo()
    expect([sizes(), s().doc.settings.shapeFontSize]).toEqual([inShare(before, SHAPE_TEXT_SIZE, 20), 20])
  })

  it('the usual number gives every size back and the drawing keeps no such property', () => {
    const file = serializeDocument(s().doc)
    s().setShapeTextSize(20)
    s().setShapeTextSize(SHAPE_TEXT_SIZE)
    expect(['shapeFontSize' in s().doc.settings, serializeDocument(s().doc), s().past.length]).toEqual([false, file, 2])
  })

  it('writes nothing and makes no step where the drawing says that number already, or the number is no finite one', () => {
    const doc = s().doc
    for (const size of [SHAPE_TEXT_SIZE, Number.NaN, Infinity]) s().setShapeTextSize(size)
    expect([s().doc === doc, s().past.length, s().dirty]).toEqual([true, 0, false])
    s().setShapeTextSize(20)
    const at20 = s().doc
    s().setShapeTextSize(20)
    expect([s().doc === at20, s().past.length]).toEqual([true, 1])
  })

  it('the number is laid by that action alone: what the settings take otherwise leaves it out', () => {
    const others: SettingsPatch = { connectorFontSize: 20 }
    // @ts-expect-error the size of the text on shapes changes together with the shapes
    const refused: SettingsPatch = { shapeFontSize: 20 }
    expect([Object.keys(others), Object.keys(refused)]).toEqual([['connectorFontSize'], ['shapeFontSize']])
    s().updateSettings(others)
    expect('shapeFontSize' in s().doc.settings).toBe(false)
  })

  /** A drawing of so many shapes: half of them in the open diagram, the others in ten diagrams inside shapes. */
  const many = (count: number): ArchDocument => {
    const doc = createDocument('Many')
    const layerId = doc.layers[0].id
    const shapes = (mark: string, of: number) => Object.fromEntries(Array.from({ length: of }, (_, at) => [`${mark}${at}`, createNode({ id: `${mark}${at}`, kind: at % 2 ? 'box' : 'art', x: at, z: 0, layerId })]))
    const content = { layers: doc.layers, groundLayerId: doc.groundLayerId, edges: {}, views: [] }
    return { ...doc, nodes: shapes('n', count / 2), diagrams: Object.fromEntries(Array.from({ length: 10 }, (_, at) => [`d${at}`, { ...content, id: `d${at}`, name: `Inside ${at}`, nodes: shapes(`d${at}n`, count / 20) }])) }
  }

  const thereAndBack = () => {
    s().setShapeTextSize(20)
    s().undo()
  }

  it('the most shapes a file may hold, a part of them in diagrams inside shapes: after the action and its Undo every size is as it was', () => {
    const most = many(LIMITS.nodes)
    s().setDocument(most)
    thereAndBack()
    expect(Object.keys(sizes())).toHaveLength(LIMITS.nodes)
    expect(sizes()).toEqual(sizes(most))
  })

  itByTheClock('the most shapes a file may hold, a part of them in diagrams inside shapes: the action and its Undo take under forty times what a tenth of them take', () => {
    const timeOf = (doc: ArchDocument, runs: number): number => {
      s().setDocument(doc)
      thereAndBack()
      return quickestOf(runs, thereAndBack, steadyMs)
    }
    const tenth = timeOf(many(LIMITS.nodes / 10), 10)
    const ofMost = timeOf(many(LIMITS.nodes), 3)
    expect(ofMost).toBeLessThan(Math.max(tenth, 1) * 40)
  })
})

/**
 * A drawing as a file says it, read by the reader of files: boxes at these sizes, more boxes in the diagram
 * inside the shape "host", and this number for the text on its shapes where the file says one.
 */
function openFile(top: readonly number[], inside: readonly number[], said?: number): void {
  const doc = createDocument('Of a file')
  const layerId = doc.layers[0].id
  top.forEach((fontSize, at) => (doc.nodes[`t${at}`] = createNode({ id: `t${at}`, kind: 'box', x: at * 300, z: 0, layerId, style: { fontSize } })))
  doc.nodes.host = createNode({ id: 'host', kind: 'box', x: 0, z: 400, layerId })
  s().setDocument(doc)
  s().createSubDiagram('host')
  s().enterDiagram('host')
  inside.forEach((fontSize, at) => s().addNode({ id: `i${at}`, kind: 'box', layerId: s().doc.layers[0].id, x: at * 300, z: 0, style: { fontSize } }))
  s().exitDiagram()
  const file = JSON.parse(serializeDocument(s().doc))
  if (said !== undefined) file.settings.shapeFontSize = said
  s().setDocument(parseDocument(file).doc)
}

/** What stands: the document itself, its file, the steps of Undo and whether it has changes to save. */
const stands = () => [s().doc, serializeDocument(s().doc), s().past.length, s().dirty] as const

describe('a number that would bring a text on a shape to the least or the most a size may be', () => {
  it('a file that says 40 over shapes at 15 to 34: 15 resizes every text by 15 over 40, no text comes to a bound, and 40 again gives every size back', () => {
    openFile([15, 17, 20, 25.5], [15, 34], 40)
    const [before, file] = [sizes(), serializeDocument(s().doc)]
    expect(s().setShapeTextSize(15)).toBe(null)
    expect([sizes(), 'shapeFontSize' in s().doc.settings, s().past.length]).toEqual([inShare(before, 40, 15), false, 1])
    expect(Object.values(sizes()).every((size) => size > 1 && size < 1000)).toBe(true)
    expect(s().setShapeTextSize(40)).toBe(null)
    expect([sizes(), serializeDocument(s().doc)]).toEqual([before, file])
  })

  it('a file that says 6 over shapes at 15 to 34, 200 asked: the text at 34 would pass the most: refused, nothing is written and no step of Undo is made', () => {
    openFile([15, 17, 20, 25.5], [15, 34], 6)
    const before = stands()
    expect(s().setShapeTextSize(200)).toBe('most')
    expect(stands()).toEqual(before)
    expect(s().doc).toBe(before[0])
  })

  it('a file that says 200 over shapes at 15 to 34, 6 asked: every text would fall under the least: refused, nothing is written and no step of Undo is made', () => {
    openFile([15, 17, 20, 25.5], [15, 34], 200)
    const before = stands()
    expect(s().setShapeTextSize(6)).toBe('least')
    expect(stands()).toEqual(before)
    expect(s().doc).toBe(before[0])
  })

  it('a number nearer to the one that stands is taken, and the number that stood gives every size back', () => {
    openFile([15, 17, 20, 25.5], [15, 34], 6)
    const [before, file] = [sizes(), serializeDocument(s().doc)]
    expect(s().setShapeTextSize(200)).toBe('most')
    expect(s().setShapeTextSize(100)).toBe(null)
    expect([sizes(), s().past.length]).toEqual([inShare(before, 6, 100), 1])
    expect(s().setShapeTextSize(6)).toBe(null)
    expect([sizes(), serializeDocument(s().doc)]).toEqual([before, file])
  })

  it('a drawing of everyday sizes, 6 to 128: every whole number from 6 to 200 is taken from 15 where no text comes to a bound, and 15 then gives every size back; from 118 up, where the text at 128 would come to the most, it is refused', () => {
    openFile([6, 10, 12, 13, 15, 17, 20, 25.5], [34, 64, 128])
    const [start, before, file] = [s().doc, sizes(), serializeDocument(s().doc)]
    expect(Object.values(before).sort((a, b) => a - b)).toEqual([6, 10, 12, 13, 15, 15, 17, 20, 25.5, 34, 64, 128])
    const refused: number[] = []
    for (let number = 6; number <= 200; number++) {
      if (number === SHAPE_TEXT_SIZE) continue
      const met = s().setShapeTextSize(number)
      expect([number, met]).toEqual([number, (128 * number) / SHAPE_TEXT_SIZE >= 1000 ? 'most' : null])
      if (met) refused.push(number)
      else {
        expect(Object.values(sizes()).every((size) => size > 1 && size < 1000)).toBe(true)
        expect(s().setShapeTextSize(SHAPE_TEXT_SIZE)).toBe(null)
        expect([number, sizes(), serializeDocument(s().doc)]).toEqual([number, before, file])
        s().undo()
        s().undo()
      }
      expect([s().doc === start, s().past.length]).toEqual([true, 0])
    }
    expect([refused[0], refused.length, refused.at(-1)]).toEqual([118, 83, 200])
  })

  it('the same drawing and every number that the field writes, 6 to 200 by tenths: taken below 117.2 and refused from there, and 15 gives every size back within five hundredths', () => {
    openFile([6, 10, 12, 13, 15, 17, 20, 25.5], [34, 64, 128])
    const [start, before] = [s().doc, sizes()]
    let farthest = 0
    for (let tenths = 60; tenths <= 2000; tenths++) {
      const number = tenths / 10
      if (number === SHAPE_TEXT_SIZE) continue
      expect([number, s().setShapeTextSize(number)]).toEqual([number, tenths >= 1172 ? 'most' : null])
      if (tenths >= 1172) continue
      expect(s().setShapeTextSize(SHAPE_TEXT_SIZE)).toBe(null)
      for (const [id, size] of Object.entries(sizes())) farthest = Math.max(farthest, Math.abs(size - before[id]))
      s().setDocument(start)
    }
    expect(farthest).toBeLessThanOrEqual(0.05)
    expect(s().doc).toBe(start)
  })

  it('a text that a file lays at the least or the most stays there and refuses nothing', () => {
    openFile([15, 1000, 1], [34])
    const before = sizes()
    expect(s().setShapeTextSize(20)).toBe(null)
    const at20 = sizes()
    expect(at20).toEqual({ ...inShare(before, 15, 20), t1: 1000 })
    expect(s().setShapeTextSize(40)).toBe(null)
    expect(sizes()).toEqual({ ...inShare(at20, 20, 40), t1: 1000 })
    expect([sizes().t0, sizes().t1, s().past.length]).toEqual([40, 1000, 2])
  })

  it('asks the shapes of an open diagram as they stand, not its entry, which is out of date until the diagram is left', () => {
    openFile([15], [600, 20])
    s().enterDiagram('host')
    // By hand, inside: the large text small and the small one large. The entry still says 600 and 20.
    s().updateNodes(['i0'], () => ({ style: { fontSize: 20 } }))
    expect(s().setShapeTextSize(30)).toBe(null)
    expect([s().doc.nodes.i0.style.fontSize, s().doc.nodes.i1.style.fontSize]).toEqual([40, 40])
    s().updateNodes(['i1'], () => ({ style: { fontSize: 600 } }))
    const before = stands()
    expect(s().setShapeTextSize(60)).toBe('most')
    expect(stands()).toEqual(before)
  })

  it('a refusal inside a gesture held open writes nothing into the gesture', () => {
    openFile([15, 128], [])
    s().begin()
    s().setShapeTextSize(20)
    const during = s().doc
    expect(s().setShapeTextSize(200)).toBe('most')
    expect(s().doc).toBe(during)
    s().commit()
    expect([s().doc.settings.shapeFontSize, s().past.length]).toEqual([20, 1])
  })
})

describe('a shape added to a drawing that says a number for the text on its shapes', () => {
  it('comes at the usual size of its kind in the share of the drawing, and the usual number written then makes it the usual size', () => {
    s().setShapeTextSize(20)
    const layerId = s().doc.layers[0].id
    const [box, person] = (['box', 'person'] as const).map((kind) => s().addNode({ kind, layerId, x: 0, z: 0 }))
    const sizesNow = () => [box, person].map((id) => s().doc.nodes[id].style.fontSize)
    expect(sizesNow()).toEqual([20, scaledFontSize(13, SHAPE_TEXT_SIZE, 20)])
    s().setShapeTextSize(SHAPE_TEXT_SIZE)
    expect(sizesNow()).toEqual([SHAPE_TEXT_SIZE, 13])
  })

  it('a shape that says its own size is added at that size', () => {
    s().setShapeTextSize(20)
    const id = s().addNode({ kind: 'box', layerId: s().doc.layers[0].id, x: 0, z: 0, style: { fontSize: 32 } })
    expect(s().doc.nodes[id].style.fontSize).toBe(32)
  })
})
