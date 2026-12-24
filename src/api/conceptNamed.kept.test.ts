import { afterEach, describe, expect, it } from 'vitest'
import type { Pack, PackList } from '../extend/packs/client'
import { AWS_CONCEPTS, conceptById, CONCEPTS } from '../model/defaults'
import { nameKey } from '../model/shapeFilter'
import { copiedShapeName } from '../packs/concept'
import { copiedShapeId } from '../packs/id'
import { layCopiedShapes } from '../ui/myShapes/copiedShapes'
import type { ShapeRoads } from '../ui/myShapes/copiedShapes'
import { findConcept } from './conceptNamed'

/**
 * What a written name can mean in an operation, beside the kept list of names (src/model/kept.test.ts): a shape
 * by its name and never by its label, and a shape that comes with the app whatever a pack that a person copied
 * into their workspace calls its own.
 */

class Refused extends Error {}

function refuse(message: string): never {
  throw new Refused(message)
}

const listOf = (...packs: Pack[]): PackList => ({ folder: '/w/packs', packs, left: [], unread: null })

/** The server stood in: it hands the one text for every file that is asked for, and no picture. */
const handing = (text: string): ShapeRoads => ({ ask: async (_, ids) => ids.map((id) => ({ id, text, picture: false, svg: null })), picture: async () => null })

afterEach(() => layCopiedShapes(listOf(), handing('')))

describe('a name written in an operation', () => {
  it("is refused where it is a shape's label and no shape's name, written as the shape's file writes it", () => {
    const names = new Set([...CONCEPTS, ...AWS_CONCEPTS].map((shape) => nameKey(shape.name)))
    const labels = CONCEPTS.map((shape) => shape.label).filter((label) => !names.has(nameKey(label)) && conceptById(label) === undefined)
    expect(labels.length).toBeGreaterThan(0)
    for (const label of labels) expect(() => findConcept(refuse, label), label).toThrow(Refused)
  })

  it("is the app's own shape where a copied pack's shape has that name too, and is refused where it is that shape's shown name", async () => {
    const acme: Pack = { id: 'acme', name: 'Acme pack', byHand: true, icons: [], shapes: ['database'], mark: 'm1', left: [], faults: [] }
    await layCopiedShapes(listOf(acme), handing(JSON.stringify({ name: 'Database', hint: 'Where the orders are kept', group: 'Tools', kind: 'cylinder' })))
    const shown = copiedShapeName('Database', acme.name)
    expect(conceptById(copiedShapeId('acme', 'database') ?? undefined)?.name).toBe(shown)
    expect(findConcept(refuse, 'Database').id).toBe('database')
    expect(() => findConcept(refuse, shown)).toThrow(Refused)
  })
})
