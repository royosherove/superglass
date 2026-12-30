import { asideSaid } from '../../api/view'
import { artworkFor } from '../../art'
import { clampHeight } from '../../commands/arrange'
import { transact } from '../../commands/context'
import { named } from '../../commands/layerSend'
import type { ZoneOutline } from '../../commands/styleOps'
import { getRoutes } from '../../geometry/routing'
import { accountIdOf, isAccountId, isAccountZone } from '../../model/accountId'
import { kindHasBody } from '../../geometry/shapes3d'
import { KINDS } from '../../model/defaults'
import type { SaidHeads } from '../../model/headsSaid'
import type { LineMeaning } from '../../model/lineMeaning'
import { movableIds as movableIn } from '../../model/lineUp'
import { ownEntry } from '../../model/ownEntry'
import { reversedInPlace } from '../../model/reverse'
import { sameName } from '../../model/shapeFilter'
import { BRACKETS, withFrame, withZoneDash, zoneFrame } from '../../model/zoneWords'
import { isState, stateOf } from '../../model/shapeState'
import type {
  AnchorSide,
  ArchDocument,
  DashStyle,
  EdgeEnd,
  EdgePatch,
  EdgeRouting,
  ID,
  NodeItem,
  NodePatch,
  Size3,
  Vec2,
} from '../../model/types'
import { bentDrawing } from '../../scene/handles/bendRemoval'
import { movedSettled, settleSized, sizedApart } from '../../scene/handles/laterShape'
import { takenToLayer } from '../../scene/handles/ridersInZone'
import { isLayerCutAway, isLayerSetAside, unrevealedLayerIds } from '../../scene/layerDive'
import { nameInHand, nameShapes, storedLabel } from '../../scene/overlay/labelCommit'
import { useDoc } from '../../store/docStore'
import type { SettingsPatch } from '../../store/docStore'
import { hiddenByPerson, useUI } from '../../store/uiStore'
import { showsBends } from '../connectors/handling/shownBends'
import { bendsKeptRightAngled } from '../connectors/look/kindOfLine'
import { clampTo, EXTENT_LIMIT, POSITION_LIMIT } from './limits'
import { NO_STATE } from './stateWords'

/**
 * Edits made from the properties panel.
 *
 * Every function takes the ids it applies to instead of reading the current selection. A field can
 * commit late (a text box blurs because the user clicked another shape, which has already changed the
 * selection by then), and that edit must still land on the items the field was showing.
 */

/* ------------------------------------------------------------- undo steps */

let gestureOpen = false

/** Start of a continuous edit (slider drag, number scrubbing): everything until `endGesture` is one undo step. */
export function beginGesture(): void {
  if (gestureOpen) return
  gestureOpen = true
  useDoc.getState().begin()
}

/** End of a continuous edit. Safe to call when none is open (a panel calls it when it unmounts mid-drag). */
export function endGesture(): void {
  if (!gestureOpen) return
  gestureOpen = false
  useDoc.getState().commit()
}

/* ----------------------------------------------------------------- shapes */

export function patchNodes(ids: readonly ID[], patch: NodePatch): void {
  if (ids.length > 0) useDoc.getState().updateNodes(ids, patch)
}

export { storedLabel }

/**
 * Gives shapes a new text, as the field on the stage gives one (`nameShapes`): with a later phase in hand they
 * bear it from that phase on. Those that the phase in hand draws with exactly that text already are left alone,
 * so committing a field that was not really changed (Enter, then leaving it) files no undo step.
 */
export function setNodeLabel(ids: readonly ID[], text: string): void {
  const label = storedLabel(text)
  nameShapes(
    ids.filter((id) => ![null, label].includes(nameInHand(id))),
    label,
  )
}

/**
 * Writes one short text of their own on the shapes that take it, in one undo step, or takes it off (`undefined`),
 * and such a shape keeps no property of it. The text is the shape's own in every phase. Shapes that say exactly
 * that already are left alone, so a field that was not really changed files no undo step.
 */
function setOwnWord(ids: readonly ID[], key: 'state' | 'accountId', word: string | undefined, takes: (node: NodeItem) => boolean): void {
  const store = useDoc.getState()
  // A shape is asked of the table by its own name alone: a name that every table inherits names no shape.
  const changing = ids.filter((id) => {
    const node = ownEntry(store.doc.nodes, id)
    return node !== undefined && takes(node) && node[key] !== word
  })
  if (changing.length === 0) return
  store.apply((draft) => {
    for (const id of changing) {
      if (word === undefined) delete draft.nodes[id][key]
      else draft.nodes[id][key] = word
    }
  })
}

/** Whether the outline of a shape is drawn in dashes: that of a zone alone, any other shape would keep the word and draw nothing of it. */
export const takesDashes = (node: Pick<NodeItem, 'kind'>): boolean => node.kind === 'zone'

/** The dashes of the outline of a shape as one of the three choices: a solid outline is said by no word. */
const outlineDash = (node: Pick<NodeItem, 'style'>): DashStyle => node.style.dash ?? 'solid'

/** What the row of the dashes of a zone shows as chosen: corner brackets where the zone draws them, whatever dash its style says beside them, else its dashes. */
export const zoneDashShown = (node: Pick<NodeItem, 'kind' | 'style'>): ZoneOutline => (zoneFrame(node.kind, node.style) === BRACKETS ? BRACKETS : outlineDash(node))

/**
 * The style of a zone with that outline, by the hands that lay the words of a zone; the style itself where nothing
 * is to change. Brackets are laid on every style that does not say them alone, so a zone that says a dash beside
 * them loses it. A dash is laid where the zone draws another outline, and a solid outline takes the word off.
 */
function withOutline(node: Pick<NodeItem, 'kind' | 'style'>, outline: ZoneOutline): NodeItem['style'] {
  if (outline === BRACKETS) return withFrame(node.style, BRACKETS)
  const asked = outline === 'solid' ? undefined : outline
  return zoneFrame(node.kind, node.style) === asked ? node.style : withZoneDash(node.style, asked)
}

/**
 * Gives the zones among these shapes that outline, the dashes or corner brackets, in one undo step. A solid
 * outline takes the word off, and such a zone keeps no property of it. The zone keeps one word for its frame at
 * the most: brackets take the dashes off and the dashes take the brackets off. A shape that is no zone and a
 * zone whose style would not change are left alone, and where nothing changes there is no undo step.
 */
export function setZoneDash(ids: readonly ID[], outline: ZoneOutline): void {
  const store = useDoc.getState()
  const changing = ids.filter((id) => {
    const node = ownEntry(store.doc.nodes, id)
    return node !== undefined && takesDashes(node) && withOutline(node, outline) !== node.style
  })
  if (changing.length === 0) return
  store.apply((draft) => {
    for (const id of changing) draft.nodes[id].style = withOutline(draft.nodes[id], outline)
  })
}

/**
 * What a typed text says of a state: the state as a drawing keeps one, and none for a text that says nothing and
 * for the word "None" in any capitals. Undefined for a text that is longer than a state can be: it is not
 * written. The row of a shape and the look of a story step both read a typed state here.
 */
export function stateTyped(text: string): { state: string | undefined } | undefined {
  const kept = stateOf(text)
  const state = kept === undefined || sameName(kept, NO_STATE) ? undefined : kept
  return state === undefined || isState(state) ? { state } : undefined
}

/**
 * Gives shapes a state, the short word of where they stand, in one undo step (`setOwnWord`); a text that says
 * nothing and the word "None" take it off. A text that is longer than a state can be is not written.
 */
export function setNodeState(ids: readonly ID[], text: string): void {
  const typed = stateTyped(text)
  if (typed) setOwnWord(ids, 'state', typed.state, () => true)
}

/**
 * Gives account zones the id of the account they stand for, in one undo step (`setOwnWord`); a text that says
 * nothing takes it off. Any text is an id, whatever its form; one that is longer than an account id can be is not
 * written, and a shape that is no account zone takes none.
 */
export function setNodeAccountId(ids: readonly ID[], text: string): void {
  const accountId = accountIdOf(text)
  if (accountId !== undefined && !isAccountId(accountId)) return
  setOwnWord(ids, 'accountId', accountId, isAccountZone)
}

/** The shapes that may be moved, resized, rotated or sent to another layer: not locked, on a visible unlocked layer. */
export function movableIds(ids: readonly ID[]): ID[] {
  return movableIn(useDoc.getState().doc, ids)
}

/**
 * Puts every movable shape at the same X (`x`) or Y (`z`: a 2D diagram's "down the page") on its layer, in one
 * step of Undo. With a later phase in hand the shapes stand there from that phase on and earlier phases keep
 * them where they were: that axis alone is set, of the place that the stage draws (its layers apart too), and each shape is then held to
 * what a file is held to. A zone set by this field carries nothing along. The row is a hand (the store's
 * word `byHand`): a bar of a Sankey stays where it is put, as after a drag.
 */
export function setPosition(ids: readonly ID[], axis: 'x' | 'z', value: number): void {
  const targets = movableIds(ids)
  if (!Number.isFinite(value) || targets.length === 0) return
  const to = clampTo(value, -POSITION_LIMIT, POSITION_LIMIT)
  transact(() => {
    const store = useDoc.getState()
    store.apply((draft) => void targets.forEach((id) => (draft.nodes[id].position[axis] = to)), { fromPhaseOn: true, byHand: true, placesOfStage: true })
    store.apply(movedSettled(targets))
  })
}

/**
 * How much of its other footprint dimension a shape made of artwork has per unit of `dimension`.
 * While the shape still has the proportions of its artwork (near enough), they are read from the artwork
 * itself: sizes are stored rounded, and a long scrub would otherwise drift away from them one rounding at a time.
 */
function proportion(node: NodeItem, dimension: 'width' | 'depth'): number {
  const other = dimension === 'width' ? 'depth' : 'width'
  const current = node.size[dimension] > 0 ? node.size[other] / node.size[dimension] : 1
  const art = artworkFor(node)
  if (!art) return current
  const own = dimension === 'width' ? art.depth / art.width : art.width / art.depth
  return Math.abs(current / own - 1) < 0.01 ? own : current
}

/**
 * A shape's size after one dimension is set to `value`: never smaller than its kind allows, never larger than a
 * file can hold, its height between the least and the greatest a hand gives (commands/arrange.ts); free text
 * lies flat and keeps the height it has. Artwork is a picture and keeps its proportions, so its width and depth
 * change together, unless `free` says otherwise: a picture is fitted into its shape and never stretched
 * (docs/ARCHITECTURE.md §4.13), so a shape of other proportions simply has room to spare.
 */
export function resized(node: NodeItem, dimension: keyof Size3, value: number, free = false): Partial<Size3> {
  const size: Partial<Size3> = {}
  if (dimension === 'height') {
    if (kindHasBody(node.kind)) size.height = clampHeight(value)
    return size
  }
  const { minSize } = KINDS[node.kind]
  if (node.kind !== 'art' || free) {
    size[dimension] = clampTo(value, minSize[dimension], EXTENT_LIMIT)
    return size
  }
  const other = dimension === 'width' ? 'depth' : 'width'
  const ratio = proportion(node, dimension)
  // Large enough for the other dimension to stay above the smallest artwork as well, and small enough for it
  // to stay within the largest.
  const least = Math.max(minSize[dimension], ratio > 0 ? minSize[other] / ratio : 0)
  const most = Math.max(least, ratio > 1 ? EXTENT_LIMIT / ratio : EXTENT_LIMIT)
  size[dimension] = clampTo(value, least, most)
  size[other] = Math.min(EXTENT_LIMIT, Math.round(size[dimension] * ratio * 100) / 100)
  return size
}

/**
 * Sets one dimension of every movable shape (see `resized` for what that does to each, and for `free`), in one
 * step of Undo. With a later phase in hand the shapes have that size from that phase on and earlier phases keep
 * them as they were: the number is set on the shape as the stage draws it, and each shape is then held to what a
 * file is held to. A bar of a Sankey is one in every phase (`sizedApart`). The row is a hand (the
 * store's word `byHand`): a bar of a Sankey stands as tall as it is made; its Sankey lays its width and its
 * depth again.
 */
export function setSize(ids: readonly ID[], dimension: keyof Size3, value: number, free = false): void {
  if (!Number.isFinite(value)) return
  const parts = sizedApart(movableIds(ids))
  if (parts.length === 0) return
  transact(() => {
    const store = useDoc.getState()
    for (const part of parts) {
      store.apply((draft) => void part.ids.forEach((id) => Object.assign(draft.nodes[id].size, resized(draft.nodes[id], dimension, value, free))), { fromPhaseOn: part.fromPhaseOn, byHand: true })
    }
    settleSized(parts)
  })
}

/** Degrees clockwise seen from above, kept within one turn (0 up to, not including, 360). */
export function normalizeRotation(degrees: number): number {
  return (((degrees % 360) + 360) % 360) + 0
}

export function setRotation(ids: readonly ID[], degrees: number): void {
  if (!Number.isFinite(degrees)) return
  patchNodes(movableIds(ids), { rotation: normalizeRotation(degrees) })
}

/** How far the shape's base floats above its layer. Never below the sheet. */
export function setLift(ids: readonly ID[], value: number): void {
  if (!Number.isFinite(value)) return
  patchNodes(movableIds(ids), { lift: clampTo(value, 0, EXTENT_LIMIT) })
}

/* ------------------------------------------------------------ shape theme */

/** Draws the whole document in another shape theme, in one undo step (see model/themes.ts). */
export function setShapeTheme(themeId: string): void {
  useDoc.getState().setShapeTheme(themeId)
}

/**
 * Moves the movable shapes onto another layer in one undo step, makes that layer the active one and says so.
 * What stands in a zone among them goes with the zone (`takenToLayer`), each shape at its place, and is counted
 * in the sentence.
 * The rules are those of Shift+] and Shift+[ (commands/defs/layers.ts): nothing is put on a locked layer, and
 * a hidden layer is shown first, in the same undo step, so the shapes do not vanish from under the selection.
 * On a layer that is still waiting to be revealed (docs/ARCHITECTURE.md §4.9) they are not lost either, and
 * the message says how to get to them.
 */
export function moveToLayer(ids: readonly ID[], layerId: ID): void {
  const store = useDoc.getState()
  const { doc } = store
  const layer = doc.layers.find((l) => l.id === layerId)
  if (!layer) return
  const targets = takenToLayer(ids).filter((id) => doc.nodes[id].layerId !== layerId)
  if (targets.length === 0) return
  const ui = useUI.getState()
  if (layer.locked) {
    ui.toast(`${named(layer)} is locked. Unlock it to move shapes onto it.`, 'error')
    return
  }
  const wasHidden = !layer.visible
  // A slider or scrub that is still open keeps its own undo step; otherwise showing and moving are one.
  const opened = wasHidden && !store.inGesture()
  if (opened) store.begin()
  try {
    if (wasHidden) store.updateLayer(layerId, { visible: true })
    store.moveNodesToLayer(targets, layerId)
  } finally {
    if (opened) store.commit()
  }
  if (ui.activeLayerId !== layerId) ui.setActiveLayer(layerId)
  const shown = wasHidden ? ' It was hidden, so it is shown again.' : ''
  // Zooming does not bring back a layer the cut took away (scene/layerDive.ts): say what does.
  // Hidden here, taken away by the cut, or not revealed yet: each with the way that brings it back.
  const waiting = isLayerSetAside(layerId)
    ? ` ${asideSaid([layer.name], hiddenByPerson(useUI.getState()).includes(layerId))}`
    : isLayerCutAway(layerId)
      ? ' That layer is not showing: “Show all layers” brings it back.'
      : unrevealedLayerIds().includes(layerId)
        ? ' That layer is not on the stage yet: it appears as you zoom in.'
        : ''
  ui.toast(`Moved ${targets.length === 1 ? '1 shape' : `${targets.length} shapes`} to ${named(layer)}.${shown}${waiting}`)
}

export function setLocked(ids: readonly ID[], locked: boolean): void {
  patchNodes(ids, { locked })
}

/* ------------------------------------------------------------- connectors */

export function patchEdges(ids: readonly ID[], patch: EdgePatch): void {
  if (ids.length > 0) useDoc.getState().updateEdges(ids, patch)
}

/** The arrowheads a person picks for these connectors: said, so they stay where the app lays a look anew. */
export function pickHeads(ids: readonly ID[], heads: SaidHeads): void {
  if (ids.length > 0) useDoc.getState().sayEdgeHeads(ids, heads)
}

/**
 * The bend points each of these connectors keeps when it becomes right-angled, for those that give some back.
 * A straight or a curved connector that was pulled once holds one bend point, and a right-angled line through
 * one point doubles back on itself: the bend points that would make it do so go (the connectors' handling,
 * `withoutLoops`, which `bendsKeptRightAngled` asks of the document as it will be; it sees a line that runs
 * back less than a unit beside itself too). A connector whose route does not loop is not named.
 */
function bendsGivenBack(doc: ArchDocument, ids: readonly ID[]): Map<ID, Vec2[]> {
  const edges = { ...doc.edges }
  for (const id of ids) edges[id] = { ...edges[id], routing: 'orthogonal' }
  const after: ArchDocument = { ...doc, edges }
  const left = new Map<ID, Vec2[]>()
  for (const id of ids) {
    const had = doc.edges[id].waypoints?.length ?? 0
    if (had === 0) continue
    const kept = bendsKeptRightAngled(after, id)
    if (kept.length < had) left.set(id, kept)
  }
  return left
}

/**
 * Gives connectors another kind of line (right-angled, straight or curved), in one undo step. This is the one
 * writer of the bar's picker and of the panel's field. The bend points stay, but for one case: those that would
 * make a right-angled line loop back on itself are given back in the same step. Connectors that are of that
 * kind already are left alone, so choosing what is chosen files nothing.
 */
export function setEdgeRouting(ids: readonly ID[], routing: EdgeRouting): void {
  const doc = bentDrawing()
  const targets = ids.filter((id) => doc.edges[id] && doc.edges[id].routing !== routing)
  if (targets.length === 0) return
  const left = routing === 'orthogonal' ? bendsGivenBack(doc, targets) : new Map<ID, Vec2[]>()
  useDoc.getState().apply((draft) => {
    for (const id of targets) {
      const edge = draft.edges[id]
      if (!edge) continue
      edge.routing = routing
      const kept = left.get(id)
      if (kept === undefined) continue
      if (kept.length > 0) edge.waypoints = kept
      else delete edge.waypoints
    }
  }, { placesOfStage: true })
}

/**
 * Gives connectors a new text; see `setNodeLabel`. An emptied text forgets where a person put it along the line
 * (`labelAlong`), in the same undo step: a text typed later stands where the app puts it.
 */
export function setEdgeLabel(ids: readonly ID[], text: string): void {
  const label = storedLabel(text)
  const { doc } = useDoc.getState()
  const targets = ids.filter((id) => doc.edges[id] && doc.edges[id].label !== label)
  if (label !== '') {
    patchEdges(targets, { label })
    return
  }
  if (targets.length === 0) return
  useDoc.getState().apply((draft) => {
    for (const id of targets) {
      const edge = draft.edges[id]
      if (!edge) continue
      edge.label = label
      // The key goes: no place is left behind with no value.
      delete edge.labelAlong
    }
  })
}

/**
 * Lays what connectors say of their two shapes, or takes it off where no word is given. Connectors that say it
 * already are left alone, so a press that changes nothing files no undo step; the others change in one. The word
 * is laid alone: no dash, head, width or flow moves with it.
 */
export function setEdgeMeaning(ids: readonly ID[], word: LineMeaning | undefined): void {
  const { doc } = useDoc.getState()
  const targets = ids.filter((id) => {
    const edge = ownEntry(doc.edges, id)
    return edge !== undefined && (word === undefined ? Object.hasOwn(edge, 'means') : edge.means !== word)
  })
  if (targets.length === 0) return
  useDoc.getState().apply((draft) => {
    for (const id of targets) {
      // Taken off, the key goes: a connector that says nothing keeps no word with no value.
      if (word === undefined) delete draft.edges[id].means
      else draft.edges[id].means = word
    }
  })
}

/** Which end of a connector: where it starts or where it ends. */
export type EndName = 'source' | 'target'

function endPatch(end: EndName, patch: Partial<EdgeEnd>): EdgePatch {
  return end === 'source' ? { source: patch } : { target: patch }
}

/**
 * Attaches one end of each connector to a side of its shape (docs/ARCHITECTURE.md §4.14). The end starts in
 * the middle of a newly chosen side: a place along the old side says nothing about the new one, and
 * "Automatic" has no place to keep.
 */
export function setEndSide(ids: readonly ID[], end: EndName, side: AnchorSide): void {
  const { doc } = useDoc.getState()
  const targets = ids.filter((id) => {
    const at = doc.edges[id]?.[end]
    return !!at && (at.side !== side || at.offset !== undefined)
  })
  patchEdges(targets, endPatch(end, { side, offset: undefined }))
}

/**
 * Moves one end of each connector along the side it is on: -1 … 1, 0 the middle. The store keeps a position
 * only on one of the four sides, so on an automatic end or a face this changes nothing.
 */
export function setEndPosition(ids: readonly ID[], end: EndName, offset: number): void {
  if (!Number.isFinite(offset)) return
  patchEdges(ids, endPatch(end, { offset: clampTo(offset, -1, 1) }))
}

/** True when either end of the connector was put somewhere by hand. */
export function hasPlacedEnds(edge: { source: EdgeEnd; target: EdgeEnd }): boolean {
  return edge.source.side !== 'auto' || edge.target.side !== 'auto'
}

/** Lets both ends of each connector find their own side again, in one undo step. */
export function attachEndsAutomatically(ids: readonly ID[]): void {
  const { doc } = useDoc.getState()
  const targets = ids.filter((id) => doc.edges[id] && hasPlacedEnds(doc.edges[id]))
  patchEdges(targets, { source: { side: 'auto', offset: undefined }, target: { side: 'auto', offset: undefined } })
}

/**
 * Turns each connector round, so arrows and data flow run the other way: the model's turn (`reversedInPlace`),
 * laid where no command is registered to lay it. The command says what it did, and in AI factory what that did
 * to a run; this lays the turn alone.
 */
export function reverseEdges(ids: readonly ID[]): void {
  const { doc } = useDoc.getState()
  const turns = reversedInPlace(doc, ids.filter((id) => doc.edges[id]), getRoutes)
  if (turns.size === 0) return
  useDoc.getState().apply((draft) => {
    for (const [id, turn] of turns) Object.assign(draft.edges[id], turn)
  }, { placesOfFile: true })
}

/** Removes the manual bend points that are seen (`showsBends`), letting the router choose the path again. */
export function clearBends(ids: readonly ID[]): void {
  if (ids.length === 0) return
  useDoc.getState().apply((draft) => {
    for (const id of ids) {
      const edge = draft.edges[id]
      if (edge && showsBends(edge)) delete edge.waypoints
    }
  }, { placesOfStage: true })
}

/* --------------------------------------------------------- diagram inside */

/** Names the diagram inside a shape. An empty name keeps the one it has. */
export function renameDiagram(diagramId: ID, name: string): void {
  useDoc.getState().renameSubDiagram(diagramId, name)
}

/** Gives shapes a diagram that already exists, in one undo step: they share it with whatever else opens it. */
export function shareDiagram(ids: readonly ID[], diagramId: ID): void {
  if (ids.length > 0) useDoc.getState().linkSubDiagram(ids, diagramId)
}

/* ---------------------------------------------------------------- diagram */

export function patchSettings(patch: SettingsPatch): void {
  useDoc.getState().updateSettings(patch)
}

/**
 * How fast all data flows. Like the transport bar and the `,` / `.` keys this is a way of watching, not an
 * edit: it stays out of the undo history, so Undo never takes back a speed instead of the last drawing edit.
 */
export function setFlowSpeed(speed: number): void {
  if (!Number.isFinite(speed) || speed <= 0) return
  useDoc.getState().apply(
    (draft) => {
      draft.settings.sim.speed = speed
    },
    { history: false },
  )
}

/** Whether every shape shows how many packets it has handled. A way of watching as well: no undo step. */
export function setShowCounters(on: boolean): void {
  useDoc.getState().apply(
    (draft) => {
      draft.settings.sim.showCounters = on
    },
    { history: false },
  )
}
