import { pngHead } from '../../art/testing/madePhotos'
import { dataUrl } from '../../files/base64'
import { entry, factsOf } from '../../files/table'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { applyOps } from '../ops'
import type { OpResult } from '../ops'

/**
 * The drawing "Tannery" for the rows that fill shapes with a picture at each door: a vat (a box), a drum (an
 * ellipse) and a yard (a zone), which wear a picture, and a sign (a text), which draws none; one picture among
 * its files.
 */
export function tannery(): ArchDocument {
  const doc = createDocument('Tannery')
  doc.files = { f1: entry('Hide.png', factsOf(pngHead(64, 64))) }
  const shapes = [
    { id: 'vat', kind: 'box' },
    { id: 'drum', kind: 'ellipse' },
    { id: 'yard', kind: 'zone' },
    { id: 'sign', kind: 'text' },
  ] as const
  shapes.forEach((shape, at) => {
    doc.nodes[shape.id] = createNode({ ...shape, layerId: doc.groundLayerId, x: at * 240, z: 0, label: shape.id })
  })
  return doc
}

/** The file of the tannery, as the app writes it. */
export const tanneryFile = (): string => serializeDocument(tannery())

/** A card that carries the bytes of a picture which the tannery has not. */
export const OAK_CARD = { name: 'Oak.png', data: dataUrl('image/png', pngHead(40, 40)) }

/** A picture on one shape by its card, on several shapes by its id, and by a rule that meets the sign too. */
export const FILL_ONE = { op: 'updateShape', shape: 'vat', style: { picture: OAK_CARD, pictureTile: 30 } }
export const FILL_SEVERAL = { op: 'updateShape', shapes: ['vat', 'drum', 'yard'], style: { picture: 'f1' } }
export const FILL_BY_RULE = { op: 'updateWhere', shapes: {}, set: { style: { picture: 'f1', pictureTile: 55 } } }

/** What operations make, in memory, of the drawing that a file holds: the file after them, and what each answers. */
export function filledInMemory(text: string, ops: readonly object[]): { text: string; results: OpResult[] } {
  const applied = applyOps(parseDocument(text).doc, [...ops])
  return { text: serializeDocument(applied.doc), results: applied.results }
}
