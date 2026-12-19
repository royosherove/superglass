import { describe, expect, it } from 'vitest'
import { blockDocument } from '../patterns/block'
import { ticketToPullRequest } from '../samples/factory/ticketToPullRequest'
import { isRefusal, planInsert } from './block'
import { keepSheetBox, sheetBoxKept } from './layerSheet'
import { applyMoveInto, readyMoveInto } from './moveInto'
import type { ArchDocument, ID, Layer } from './types'
import { applyUnwrap, planUnwrap } from './unwrap'
import { applyWrap, readyWrap } from './wrap'

/*
 * One rule at the four doors that make a copy of a layer for another diagram: the copy keeps no box of its
 * sheet, so its sheet is worked out from the shapes that went with it, and the layer it was copied from keeps
 * its own.
 */

const BOX = { x: 40, z: -20, width: 4000, depth: 3000 }

/** The example drawing with that box kept on every layer. */
function boxed(): ArchDocument {
  const doc = ticketToPullRequest()
  for (const layer of doc.layers) keepSheetBox(layer, BOX)
  return doc
}

/** Wraps two shapes of the drawing into a new shape: the diagram that it made. */
function wrap(doc: ArchDocument): ID {
  const ready = readyWrap(doc, ['n_pull_request', 'n_ci'], { label: 'Checks' })
  if (!ready) throw new Error('no plan of a wrap')
  applyWrap(doc, doc, null, ready.plan, ready.ids)
  return ready.ids.diagram
}

/** Each door on the drawing: the copies of layers that it made. */
const DOORS: Array<[string, (doc: ArchDocument) => readonly Layer[]]> = [
  [
    'shapes wrapped into a new shape',
    (doc) => {
      const diagram = wrap(doc)
      return doc.diagrams?.[diagram].layers ?? []
    },
  ],
  [
    'a shape moved into another shape',
    (doc) => {
      const ready = readyMoveInto(doc, ['n_pull_request'], 'n_ci')
      if (!ready) throw new Error('no plan of a move')
      applyMoveInto(doc, doc, null, ready.plan, ready.ids)
      return doc.diagrams?.[doc.nodes.n_ci.explodesTo ?? '']?.layers ?? []
    },
  ],
  [
    'a shape unwrapped onto a drawing that has no layer of that name',
    (doc) => {
      const diagram = wrap(doc)
      const inner = doc.diagrams?.[diagram].layers[0]
      const holder = Object.values(doc.nodes).find((node) => node.explodesTo === diagram)
      if (!inner || !holder) throw new Error('no diagram inside')
      inner.name = 'Elsewhere'
      keepSheetBox(inner, BOX)
      const plan = planUnwrap(doc, doc, holder.id)
      if (!plan) throw new Error('no plan of an unwrap')
      applyUnwrap(doc, doc, null, plan)
      return doc.layers.filter((layer) => layer.name === 'Elsewhere')
    },
  ],
  [
    'a block dropped onto the drawing',
    (doc) => {
      const made = blockDocument('release-gate')
      if ('refused' in made) throw new Error(made.refused)
      const plan = planInsert(doc, doc, { name: made.doc.name, doc: made.doc, ways: made.ways }, {})
      if (isRefusal(plan)) throw new Error(plan)
      return plan.diagram.layers
    },
  ],
]

describe('a copy of a layer that is made for another diagram', () => {
  it.each(DOORS)('%s: the copy keeps no box of its sheet, and every layer that kept one keeps it', (_door, copies) => {
    const doc = boxed()
    const before = doc.layers.map((layer) => layer.id)
    const made = copies(doc)
    expect(made.length).toBeGreaterThan(0)
    expect(made.map((layer) => sheetBoxKept(layer))).toEqual(made.map(() => null))
    expect(doc.layers.filter((layer) => before.includes(layer.id)).map((layer) => sheetBoxKept(layer))).toEqual(before.map(() => BOX))
  })
})
