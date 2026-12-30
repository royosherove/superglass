import { freeze } from 'immer'
import { apartEdit } from '../model/apartEdit'
import { laidApart, layersDown, openLaidApart } from '../model/layersApart'
import type { LayersDown } from '../model/layersApart'
import type { ArchDocument, EdgeItem, ID, Vec2 } from '../model/types'
import { useUI } from './uiStore'

/*
 * The layers of the open diagram laid apart on the stage: with the drawing's setting (`DocSettings.layersApart`)
 * the flat view draws each layer below the one above it, and the 3D view draws the drawing as it stands. The rule
 * is the model's (src/model/layersApart.ts) and is asked here alone; what the stage draws is asked of
 * ./shapeOnStage.ts, which begins with this answer. The document of the store stays the file.
 *
 * While a hand holds on to something (the bracket of a gesture, ./docStore.ts) each layer lies where it lay when the
 * hand began, however far what it moves comes out of its layer: nothing else goes from under the pointer. When it is
 * let go the layers are laid by the rule again.
 */

const flatAndApart = (doc: ArchDocument): boolean => doc.settings.layersApart === true && useUI.getState().viewMode === '2d'

/** How far down the layers of a drawing go by the rule, as it was reckoned; the same object as the time before where it says the same. */
const reckoned = new WeakMap<ArchDocument, LayersDown>()
let lastReckoned: LayersDown = new Map()

function byTheRule(doc: ArchDocument): LayersDown {
  const known = reckoned.get(doc)
  if (known) return known
  const down = layersDown(doc)
  const asBefore = down.size === lastReckoned.size && [...down].every(([layer, way]) => lastReckoned.get(layer) === way)
  if (!asBefore) lastReckoned = down
  reckoned.set(doc, lastReckoned)
  return lastReckoned
}

/** A layer of that drawing that has no shape yet is to go down so far, for the first thing that lands on it. */
export function goesDownWith(doc: ArchDocument, layer: ID, way: number): void {
  const down = byTheRule(doc)
  if (!down.has(layer) && !Object.values(doc.nodes).some((shape) => shape.layerId === layer)) reckoned.set(doc, new Map(down).set(layer, way))
}

/** The drawing as it stood when the hand that is at work began; null while none is. */
let began: ArchDocument | null = null
const beganOn = (doc: ArchDocument): ArchDocument => (began?.id === doc.id && began.openDiagramId === doc.openDiagramId ? began : doc)

/** The store says that a hand began on that drawing, or with null that it let go. */
export function handHolds(doc: ArchDocument | null): void {
  began = doc
}

/** How far down each layer of that drawing is drawn now; null where the layers are drawn as the file has them. */
export const downOnStage = (doc: ArchDocument): LayersDown | null => (flatAndApart(doc) ? byTheRule(beganOn(doc)) : null)

/** Whether a layer of that drawing will be drawn at another place once the hand that holds on lets go. */
export const goesWhenLetGo = (doc: ArchDocument): boolean => flatAndApart(doc) && byTheRule(beganOn(doc)) !== byTheRule(doc)

/** What was last answered for a drawing, and how far down its layers went in it. */
const answered = new WeakMap<ArchDocument, { down: LayersDown; drawn: ArchDocument }>()

/** The last drawing that was laid apart, and its copy: the next one keeps of the copy what did not change. */
let last: { file: ArchDocument; drawn: ArchDocument; down: LayersDown } | null = null

type Table<Item> = Record<ID, Item>

const samePlace = (a: Vec2 | undefined, b: Vec2 | undefined): boolean => a?.x === b?.x && a?.z === b?.z

/** `drawn` with each item of the copy before that stands for the very item of the file and is drawn at the same place. */
function keptItems<Item>(file: Table<Item>, drawn: Table<Item>, fileBefore: Table<Item>, before: Table<Item>, same: (a: Item, b: Item) => boolean): Table<Item> {
  if (drawn === file) return drawn
  return Object.fromEntries(Object.entries(drawn).map(([id, item]) => [id, item !== file[id] && file[id] === fileBefore[id] && before[id] && same(before[id], item) ? before[id] : item]))
}

/** The copy of `file` with the shapes and connectors of the copy before that are still drawn so: a change of one shape draws that shape anew and no other. */
function keepingTheLast(file: ArchDocument, drawn: ArchDocument, down: LayersDown): ArchDocument {
  if (!last || last.file.id !== file.id || last.down === down) return drawn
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
  const down = downOnStage(doc)
  if (!down || down.size === 0) return doc
  const known = answered.get(doc)
  if (known?.down === down) return known.drawn
  const copy = keepingTheLast(doc, openLaidApart(doc, down, last ?? undefined), down)
  const drawn = Object.isFrozen(doc.nodes) ? freeze(copy, true) : copy
  answered.set(doc, { down, drawn })
  last = { file: doc, drawn, down }
  return drawn
}

/** Whether the stage draws the layers of that drawing elsewhere than the file has them: a place taken from the stage is then no place of the file. */
export const drawnApart = (doc: ArchDocument): boolean => apartOnStage(doc) !== doc

/** Whether the two ends of a connector of that drawing lie in two parts of the page: it is then drawn without its bend points, and there is no place on the page that would be one of them. */
export function endsLaidApart(doc: ArchDocument, { source, target }: Pick<EdgeItem, 'source' | 'target'>): boolean {
  const down = downOnStage(doc)
  const goes = (shape: ID): number => down?.get(doc.nodes[shape]?.layerId) ?? 0
  return goes(source.nodeId) !== goes(target.nodeId)
}

/** The file after an edit of what the stage draws of it (`apartOnStage`): each place that the edit changed at the place that belongs to it in the file. */
export function editOnStage(file: ArchDocument, edit: (drawn: ArchDocument) => ArchDocument): ArchDocument {
  const drawn = apartOnStage(file)
  if (drawn === file) return edit(file)
  const now = { file, drawn }
  const from = beganOn(file)
  return freeze(apartEdit(now, downOnStage(file)!, edit(drawn), flatAndApart(from) ? { file: from, drawn: apartOnStage(from) } : now), true)
}

/** What was last answered for a whole drawing. */
const wholes = new WeakMap<ArchDocument, ArchDocument>()

/** `apartOnStage` for a camera that goes from one diagram of the drawing to another: the layers of every diagram are laid apart, not only those of the open one. */
export function wholeApartOnStage(doc: ArchDocument): ArchDocument {
  if (!flatAndApart(doc)) return doc
  const drawn = wholes.get(doc) ?? laidApart(doc)
  wholes.set(doc, drawn)
  return drawn
}
