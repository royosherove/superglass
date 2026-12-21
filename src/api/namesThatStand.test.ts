import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import { newSubDiagram } from '../model/diagrams'
import type { ArchDocument, DiagramContent, ID, LabelMode } from '../model/types'
import { pictureNames } from './pictureNames'

/** Four named boxes: the first two have names of one line, the last two of more than one line on a tag. */
const DESKS: Array<[ID, string]> = [
  ['d_till', 'Till'],
  ['d_shelf', 'Shelf'],
  ['d_long', 'Ledger of the week that was closed on a Friday evening'],
  ['d_wide', 'Counter where parcels wait for the second round of the day'],
]

/** Lays the four boxes into a diagram, each with the label mode that `own` says for it, or none. */
function laid(into: DiagramContent, own: Partial<Record<ID, LabelMode>>): void {
  DESKS.forEach(([id, label], at) => {
    const node = { ...createNode({ id, layerId: into.layers[0].id, kind: 'box', label }), position: { x: at * 400, z: 0 } }
    if (own[id]) node.style.labelMode = own[id]
    into.nodes[id] = node
  })
}

/** A drawing whose main diagram or whose diagram inside ("g_room") holds the four boxes. */
function drawing(where: 'main' | 'inside', labelMode: LabelMode, own: Partial<Record<ID, LabelMode>> = {}): ArchDocument {
  const doc = createDocument('Shop')
  doc.settings.labelMode = labelMode
  if (where === 'main') laid(doc, own)
  else {
    const room = newSubDiagram('Room', 'g_room')
    laid(room, own)
    doc.nodes.n_door = { ...createNode({ id: 'n_door', layerId: doc.layers[0].id, kind: 'box', label: 'Door' }), explodesTo: room.id }
    doc.diagrams = { [room.id]: room }
  }
  return doc
}

const END = ' For names on the faces: "labels": "flat" or "view": "2d".'
const ALL = 'Names written on their shapes stand on plates above them in this picture'
const LONG = '"Ledger of the week that was closed on a Friday evening"'
const WIDE = '"Counter where parcels wait for the second round of the day"'

describe.each(['main', 'inside'] as const)('the sentence under a 3D picture counts the names that stand on a tag: the %s diagram', (where) => {
  const diagram = where === 'main' ? null : 'g_room'
  /** The sentence under a picture of the diagram: `facing` where "billboard" was asked, else as the drawing handed in says. */
  const said = (doc: ArchDocument, facing: boolean): string | null => pictureNames(doc, { diagram, width: 1600, height: 1000, flat: false, facing })

  it('every name on a face floats: the sentence is as it was', () => {
    const whole = `${ALL}; 2 have more than one line and may lie over what stands behind: ${LONG}, ${WIDE}; a name under a picture shape lies on its layer.${END}`
    expect(said(drawing(where, 'flat'), true)).toBe(whole)
    expect(said(drawing(where, 'billboard'), false)).toBe(whole)
    expect(said(drawing(where, 'flat', { d_till: 'billboard', d_shelf: 'billboard', d_long: 'billboard', d_wide: 'billboard' }), false)).toBe(whole)
  })

  it('"billboard" with a name of more than one line pinned flat: that shape is off the list, and the sentence says how many stand', () => {
    expect(said(drawing(where, 'flat', { d_long: 'flat' }), true)).toBe(
      `3 of the 4 names written on their shapes stand on plates above them in this picture; 1 has more than one line and may lie over what stands behind: ${WIDE}; the other lies on its shape, and a name under a picture shape lies on its layer.${END}`,
    )
  })

  it('the drawing as it is, whose labels lie, with one name pinned to float: that one is counted and named', () => {
    expect(said(drawing(where, 'flat', { d_wide: 'billboard' }), false)).toBe(
      `1 of the 4 names written on their shapes stands on a plate above its shape in this picture; 1 has more than one line and may lie over what stands behind: ${WIDE}; the others lie on their shapes, and a name under a picture shape lies on its layer.${END}`,
    )
    expect(said(drawing(where, 'flat', { d_till: 'billboard', d_long: 'flat' }), false)).toBe(
      `1 of the 4 names written on their shapes stands on a plate above its shape in this picture; the others lie on their shapes, and a name under a picture shape lies on its layer.${END}`,
    )
  })

  it('no name stands: nothing is said', () => {
    expect(said(drawing(where, 'flat'), false)).toBeNull()
    expect(said(drawing(where, 'billboard', { d_till: 'flat', d_shelf: 'flat', d_long: 'flat', d_wide: 'flat' }), true)).toBeNull()
    expect(said(drawing(where, 'billboard', { d_till: 'flat', d_shelf: 'flat', d_long: 'flat', d_wide: 'flat' }), false)).toBeNull()
  })

  it('a picture closed in on some shapes counts among those alone', () => {
    const doc = drawing(where, 'flat', { d_wide: 'billboard' })
    const framed = (node: { id: ID }): boolean => node.id === 'd_wide' || node.id === 'd_till'
    expect(pictureNames(doc, { diagram, width: 1600, height: 1000, flat: false, facing: false, framed })).toBe(
      `1 of the 2 names written on their shapes stands on a plate above its shape in this picture; 1 has more than one line and may lie over what stands behind: ${WIDE}; the other lies on its shape, and a name under a picture shape lies on its layer.${END}`,
    )
  })
})
