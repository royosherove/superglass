import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../src/model/defaults'
import { newSubDiagram } from '../src/model/diagrams'
import { labelFloats } from '../src/model/labelFloats'
import type { ArchDocument, LabelMode, NodeItem, SubDiagram } from '../src/model/types'
import { namesLie, withLabelsAsked } from './pictureNames'

/** A named box whose file says its own label mode, or none. */
function box(id: string, layerId: string, own?: LabelMode): NodeItem {
  const node = createNode({ id, layerId, kind: 'box', label: `Desk ${id}` })
  if (own) node.style.labelMode = own
  return node
}

/** A diagram inside, with boxes of its own. */
function inner(id: string, boxes: Array<[string, LabelMode?]>): SubDiagram {
  const diagram = newSubDiagram(`Room ${id}`, id)
  for (const [nodeId, own] of boxes) diagram.nodes[nodeId] = box(nodeId, diagram.layers[0].id, own)
  return diagram
}

/**
 * A drawing with a diagram inside a diagram inside: the main one leads to "g_hall", which leads to "g_vault".
 * Each of the three holds a box pinned to float, one pinned flat and one with no word of its own.
 */
function nested(labelMode: LabelMode = 'flat'): ArchDocument {
  const doc = createDocument('Three deep')
  doc.settings.labelMode = labelMode
  const layer = doc.layers[0].id
  doc.nodes = { m_up: box('m_up', layer, 'billboard'), m_down: box('m_down', layer, 'flat'), m_plain: box('m_plain', layer) }
  doc.nodes.m_plain.explodesTo = 'g_hall'
  const hall = inner('g_hall', [['h_up', 'billboard'], ['h_down', 'flat'], ['h_plain']])
  hall.nodes.h_plain.explodesTo = 'g_vault'
  doc.diagrams = { g_hall: hall, g_vault: inner('g_vault', [['v_up', 'billboard'], ['v_down', 'flat'], ['v_plain']]) }
  return doc
}

/** Every shape of a drawing, of the main diagram and of each one inside. */
function everyShape(doc: ArchDocument): NodeItem[] {
  return [doc, ...Object.values(doc.diagrams ?? {})].flatMap((diagram) => Object.values(diagram.nodes))
}

/** The pins of a drawing: what each shape that says a label mode of its own says. */
function pins(doc: ArchDocument): Record<string, unknown> {
  return Object.fromEntries(everyShape(doc).filter((node) => 'labelMode' in node.style).map((node) => [node.id, node.style.labelMode]))
}

const EVERY_PIN = { m_up: 'billboard', m_down: 'flat', h_up: 'billboard', h_down: 'flat', v_up: 'billboard', v_down: 'flat' }
/** A picture of the 3D view from a preset camera. */
const IN_3D = { mode: '3d', camera: 'iso', views: [] }

describe('a picture asked with labels "flat" is drawn from a copy in which no shape says a label mode of its own', () => {
  it('the copy holds no pin in the main diagram, in a diagram inside and in one inside that, and its setting says flat', () => {
    for (const drawing of [nested('flat'), nested('billboard')]) {
      const copy = withLabelsAsked(drawing, 'flat')
      expect(pins(copy)).toEqual({})
      expect(copy.settings.labelMode).toBe('flat')
      expect(everyShape(copy).map((node) => node.id)).toEqual(everyShape(drawing).map((node) => node.id))
      expect(everyShape(copy).some((node) => labelFloats(copy, node))).toBe(false)
    }
  })

  it('the drawing handed in is untouched, and a shape with no pin is the same object in the copy', () => {
    const drawing = nested()
    const before = structuredClone(drawing)
    const copy = withLabelsAsked(drawing, 'flat')
    expect(drawing).toEqual(before)
    expect(pins(drawing)).toEqual(EVERY_PIN)
    expect(copy.nodes.m_plain).toBe(drawing.nodes.m_plain)
    expect(copy.diagrams?.g_vault.nodes.v_plain).toBe(drawing.diagrams?.g_vault.nodes.v_plain)
    const { labelMode: _own, ...style } = before.nodes.m_up.style
    expect(copy.nodes.m_up).toEqual({ ...before.nodes.m_up, style })
    expect(Object.keys(copy.nodes.m_up)).toEqual(Object.keys(before.nodes.m_up))
  })

  it('a file that is the drawing itself keeps every pin, with the setting turned', () => {
    const written = withLabelsAsked(nested('billboard'), 'flat', false)
    expect(pins(written)).toEqual(EVERY_PIN)
    expect(written.settings.labelMode).toBe('flat')
  })

  it('20,000 pinned shapes spread over forty diagrams inside: each shape is read once', () => {
    const drawing = createDocument('Forty rooms')
    let reads = 0
    /** A record of shapes that counts each shape taken out of it. */
    const counted = (nodes: Record<string, NodeItem>): Record<string, NodeItem> =>
      new Proxy(nodes, {
        get: (target, key, receiver) => {
          reads += 1
          return Reflect.get(target, key, receiver)
        },
      })
    drawing.diagrams = {}
    for (let room = 0; room < 40; room++) {
      const diagram = newSubDiagram(`Room ${room}`, `g_${room}`)
      const one = box('one', diagram.layers[0].id, 'billboard')
      const nodes: Record<string, NodeItem> = {}
      for (let at = 0; at < 500; at++) nodes[`n_${room}_${at}`] = { ...one, id: `n_${room}_${at}`, style: { ...one.style } }
      drawing.diagrams[diagram.id] = { ...diagram, nodes: counted(nodes) }
    }
    const copy = withLabelsAsked(drawing, 'flat')
    expect(reads).toBe(20_000)
    expect(pins(copy)).toEqual({})
    expect(everyShape(copy)).toHaveLength(20_000)
  })
})

describe('"billboard" and "document" leave the own label mode of every shape standing', () => {
  it('"billboard" turns the setting alone and every pin is as written', () => {
    const drawing = nested('flat')
    const copy = withLabelsAsked(drawing, 'billboard')
    expect(copy.settings.labelMode).toBe('billboard')
    expect(pins(copy)).toEqual(EVERY_PIN)
    expect(copy.nodes).toBe(drawing.nodes)
    expect(copy.diagrams).toBe(drawing.diagrams)
    expect(drawing.settings.labelMode).toBe('flat')
  })

  it('"document" hands back the drawing as it is', () => {
    const drawing = nested('billboard')
    expect(withLabelsAsked(drawing, 'document')).toBe(drawing)
  })
})

describe('a drawing made in memory with a word that no file may hold', () => {
  it.each(['__proto__', 'constructor'])('a diagram inside whose id is %s is copied as an entry of its own, without its pin', (id) => {
    const drawing = createDocument('Odd room')
    drawing.diagrams = Object.fromEntries([[id, inner(id, [['o_up', 'billboard']])]])
    const copy = withLabelsAsked(drawing, 'flat')
    expect(Object.keys(copy.diagrams ?? {})).toEqual([id])
    expect(Object.hasOwn(copy.diagrams ?? {}, id)).toBe(true)
    expect(Object.getPrototypeOf(copy.diagrams)).toBe(Object.prototype)
    expect(pins(copy)).toEqual({})
    expect(pins(drawing)).toEqual({ o_up: 'billboard' })
  })

  it.each<[string, unknown]>([
    ['a third word', 'upright'],
    ['a number', 7],
    ['an object', { labelMode: 'billboard' }],
  ])('a pin that is %s: nothing is thrown, nothing floats by it, and "flat" takes it out of the copy', (_what, pin) => {
    const drawing = nested('flat')
    drawing.nodes = { m_odd: { ...box('m_odd', drawing.layers[0].id), style: { ...drawing.nodes.m_plain.style, labelMode: pin as LabelMode } } }
    expect(labelFloats(drawing, drawing.nodes.m_odd)).toBe(false)
    expect(namesLie('document', IN_3D, drawing)).toBe(true)
    expect(pins(withLabelsAsked(drawing, 'flat'))).toEqual({})
    expect(withLabelsAsked(drawing, 'billboard').nodes.m_odd.style.labelMode).toBe(pin)
  })
})

describe('names lie only where the caller wrote so and no shown shape of the diagram pictured floats', () => {
  /** A drawing of two named boxes on one layer, the first with a pin. */
  function pair(labelMode: LabelMode, own: LabelMode): ArchDocument {
    const doc = createDocument('Pair')
    doc.settings.labelMode = labelMode
    doc.nodes = { p_own: box('p_own', doc.layers[0].id, own), p_plain: box('p_plain', doc.layers[0].id) }
    return doc
  }

  it('"flat" lays every name, also on a drawing with a shape pinned to float', () => {
    expect(namesLie('flat', IN_3D, pair('flat', 'billboard'))).toBe(true)
    expect(namesLie('flat', IN_3D, pair('billboard', 'billboard'))).toBe(true)
  })

  it('"document" on a drawing whose labels lie: one shown shape pinned to float keeps the readable names on', () => {
    expect(namesLie('document', IN_3D, pair('flat', 'billboard'))).toBe(false)
    expect(namesLie('document', IN_3D, pair('flat', 'flat'))).toBe(true)
  })

  it('a pin on a hidden layer or on a shape with no name does not count', () => {
    const hidden = pair('flat', 'billboard')
    hidden.layers = [{ ...hidden.layers[0], visible: false }]
    expect(namesLie('document', IN_3D, hidden)).toBe(true)
    const unnamed = pair('flat', 'billboard')
    unnamed.nodes.p_own.label = '  '
    expect(namesLie('document', IN_3D, unnamed)).toBe(true)
  })

  it('a pin in a diagram inside does not count for a picture of the main diagram', () => {
    const drawing = pair('flat', 'flat')
    drawing.diagrams = { g_side: inner('g_side', [['s_up', 'billboard']]) }
    expect(namesLie('document', IN_3D, drawing)).toBe(true)
  })

  it('where nobody wrote that names lie the answer stays no, also where every shape is pinned flat', () => {
    const allFlat = pair('billboard', 'flat')
    allFlat.nodes.p_plain.style.labelMode = 'flat'
    expect(namesLie('billboard', IN_3D, allFlat)).toBe(false)
    expect(namesLie('document', IN_3D, allFlat)).toBe(false)
    expect(namesLie(undefined, IN_3D, pair('flat', 'flat'))).toBe(false)
    expect(namesLie('flat', { mode: '2d', views: [] }, pair('flat', 'flat'))).toBe(false)
  })
})
