import { freeze } from 'immer'
import { laidApart, openLaidApart } from '../model/layersApart'
import type { ArchDocument, ID, Vec2 } from '../model/types'
import { useUI } from './uiStore'

/*
 * The layers of the open diagram laid apart on the stage: with the drawing's setting (`DocSettings.layersApart`)
 * the flat view draws each layer below the one above it, and the 3D view draws the drawing as it stands. The rule
 * is the model's (src/model/layersApart.ts) and is asked here alone; what the stage draws is asked of
 * ./shapeOnStage.ts, which begins with this answer. The document of the store stays the file.
 */

/** What was last answered for a drawing. */
const answered = new WeakMap<ArchDocument, ArchDocument>()

/** The last drawing that was laid apart, and its copy: the next one keeps of the copy what did not change. */
let last: { file: ArchDocument; drawn: ArchDocument } | null = null

type Table<Item> = Record<ID, Item>

const samePlace = (a: Vec2 | undefined, b: Vec2 | undefined): boolean => a?.x === b?.x && a?.z === b?.z

/** `drawn` with each item of the copy before that stands for the very item of the file and is drawn at the same place. */
function keptItems<Item>(file: Table<Item>, drawn: Table<Item>, fileBefore: Table<Item>, before: Table<Item>, same: (a: Item, b: Item) => boolean): Table<Item> {
  if (drawn === file) return drawn
  return Object.fromEntries(Object.entries(drawn).map(([id, item]) => [id, item !== file[id] && file[id] === fileBefore[id] && before[id] && same(before[id], item) ? before[id] : item]))
}

/** The copy of `file` with the shapes and connectors of the copy before that are still drawn so: a change of one shape draws that shape anew and no other. */
function keepingTheLast(file: ArchDocument, drawn: ArchDocument): ArchDocument {
  if (!last || last.file.id !== file.id) return drawn
  const { file: fileBefore, drawn: before } = last
  return {
    ...drawn,
    nodes: keptItems(file.nodes, drawn.nodes, fileBefore.nodes, before.nodes, (a, b) => samePlace(a.position, b.position)),
    edges: keptItems(file.edges, drawn.edges, fileBefore.edges, before.edges, (a, b) => a.waypoints?.length === b.waypoints?.length && samePlace(a.waypoints?.[0], b.waypoints?.[0])),
  }
}

/**
 * That drawing with its layers laid apart, where the flat view draws it so; the very drawing in the 3D view, without
 * the setting and where no two layers lie over one another. The same drawing gives the same object. The copy does
 * not say the setting, so asked again of its own answer it answers that. It is frozen where the drawing is, as the
 * copy of a phase is (./shapeOnStage.ts).
 */
export function apartOnStage(doc: ArchDocument): ArchDocument {
  if (!doc.settings.layersApart || useUI.getState().viewMode !== '2d') return doc
  const known = answered.get(doc)
  if (known) return known
  const laid = openLaidApart(doc)
  if (laid.layers === doc.layers) {
    answered.set(doc, doc)
    return doc
  }
  const copy = keepingTheLast(doc, laid)
  const drawn = Object.isFrozen(doc.nodes) ? freeze(copy, true) : copy
  answered.set(doc, drawn)
  last = { file: doc, drawn }
  return drawn
}

/** Whether the stage draws the layers of that drawing elsewhere than the file has them: a place taken from the stage is then no place of the file. */
export const drawnApart = (doc: ArchDocument): boolean => apartOnStage(doc) !== doc

/** What was last answered for a whole drawing. */
const wholes = new WeakMap<ArchDocument, ArchDocument>()

/** `apartOnStage` for a camera that goes from one diagram of the drawing to another: the layers of every diagram are laid apart, not only those of the open one. */
export function wholeApartOnStage(doc: ArchDocument): ArchDocument {
  if (!doc.settings.layersApart || useUI.getState().viewMode !== '2d') return doc
  const drawn = wholes.get(doc) ?? laidApart(doc)
  wholes.set(doc, drawn)
  return drawn
}
