import { addJoinedShape, canAddConnected, shapeAsPicked } from '../../commands/connectedShape'
import type { JoinedShape } from '../../commands/connectedShape'
import { currentDoc, onlySelectedNode, phaseForNew, toast, transact } from '../../commands/context'
import { resolveNodeFactory } from '../../model/factory'
import { footprintBounds } from '../../model/geometry'
import type { ItemRow, Row, Way } from '../../model/goesWith'
import { neighboursOf } from '../../model/neighbours'
import type { ID, NodeItem } from '../../model/types'
import { nameOnStage } from '../../scene/nodes/labelLayout'
import { useDoc } from '../../store/docStore'
import { stands } from '../../store/stands'
import { useUI } from '../../store/uiStore'
import type { ViewMode } from '../../store/uiStore'
import { notePut, noteSaid } from './store'
import { addedIn, addedOut, addedRound, stillToDraw } from './words'

/**
 * Choosing an offer: one press makes the item and joins it the right way round, in ONE undo step. The shape in
 * hand stays in hand and no name is opened, so that the next offer can be chosen at once; the new shape is
 * called what its concept is called, as by every door, and goes on the shape's own layer whichever layer is in
 * hand.
 */

/**
 * How much more air than a connected shape usually gets an item gets that lands UNDER the shape: the line of
 * what the shape does in a run ("starts work every 10 min") hangs under its name, and a connector made
 * downwards has to show past it: 40 px at the least, on a new drawing at 1280 x 720. BY THE VIEW THE PRESS IS
 * MADE IN: the flat view shows a unit of the layer whole, so the least air that shows those 40 px is taken
 * there (on the drawing's grid of 20 units the item then stands 260 units under the shape and 54 px of the
 * connector show; with more it stood further down the stage and the view stepped further to bring it in);
 * the 3D view shows the layer at a slant and needs the more.
 */
const AIR_UNDER: Record<ViewMode, number> = { '2d': 64, '3d': 110 }

/** Air between a shape with its name and the zone drawn round them. */
const ZONE_AIR = 40

/** How far the shape and the name under it reach from the shape's centre, in plan: to its sides, and up and down the layer. */
function reachOf(node: NodeItem): { x: number; z: number } {
  const bounds = footprintBounds(node)
  const reach = { x: (bounds.maxX - bounds.minX) / 2, z: (bounds.maxZ - bounds.minZ) / 2 }
  const name = nameOnStage(node)
  if (!name) return reach
  // The room of the name is counted from the middle of the shape, as the reach is.
  return { x: Math.max(reach.x, name.halfWidth), z: Math.max(reach.z, name.bottom) }
}

/** Draws the row's zone round the shape in hand: centred on it, large enough for it and its name, joined by no connector. */
function drawRound(host: NodeItem, concept: string): NodeItem {
  const reach = reachOf(host)
  const zone = shapeAsPicked({ concept }, host.layerId)
  const made: NodeItem = {
    ...zone,
    position: { ...host.position },
    size: { ...zone.size, width: 2 * (reach.x + ZONE_AIR), depth: 2 * (reach.z + ZONE_AIR) },
  }
  // What is drawn while a phase is in hand comes in with it: the zone writes its shape itself, so it asks as the store's makers do.
  const phase = phaseForNew()
  if (phase) made.phase = phase
  useDoc.getState().apply((draft) => {
    draft.nodes[made.id] = made
  }, { placesOfFile: true })
  return made
}

/**
 * Where the item of a row lands, as the screen shows it: what hands work into the shape at its left, what the
 * shape hands its work to at its right, and what the shape calls, uses or is only connected to under it. The
 * two at its sides stand level with it, in the line of the work.
 */
function landsToward(way: Exclude<Way, 'round'>, reads: Row['reads']): JoinedShape['toward'] {
  if (way === 'in') return 'left'
  return reads === 'flow' ? 'right' : 'down'
}

/** Adds the row's item beside the shape in hand, joined by a connector, where `landsToward` says. */
function addJoined(concept: string, way: Exclude<Way, 'round'>, reads: Row['reads']): ID | null {
  const toward = landsToward(way, reads)
  return addJoinedShape({
    toward,
    everyLayer: true,
    clearOfNames: true,
    leadsIn: way === 'in',
    staysInHand: true,
    air: toward === 'down' ? AIR_UNDER[useUI.getState().viewMode] : 0,
    layerFor: (source) => source.layerId,
    shapeFor: (_source, layerId) => shapeAsPicked({ concept }, layerId),
  })
}

/**
 * How a shape was joined to the one in hand, as a run reads the new connector. An item in front starts the work
 * only where it is a source of work that hands its work in and nothing handed work into the shape before.
 */
function saysHow(host: NodeItem, made: NodeItem, way: Exclude<Way, 'round'>): string {
  const doc = currentDoc()
  const joins = neighboursOf(doc, host.id)
  const role = joins.find((neighbour) => neighbour.other.id === made.id)?.says.role ?? 'flow'
  if (way === 'out') return addedOut(made, host, role)
  const others = joins.filter((neighbour) => neighbour.end === 'target' && neighbour.says.role === 'flow' && neighbour.other.id !== made.id)
  return addedIn(made, host, role, role === 'flow' && others.length === 0 && resolveNodeFactory(doc, made).role === 'source')
}

/** What the app says once about a shape that was joined to the one in hand: how it is joined, then what is still to draw at a shape that decides. */
function saysJoined(host: NodeItem, made: NodeItem, way: Exclude<Way, 'round'>): string {
  const left = stillToDraw(made, way)
  return left === null ? saysHow(host, made, way) : `${saysHow(host, made, way)} ${left}`
}

/** Says once what a press made for `host`; the message keeps clear of the two for as long as it stands. */
function sayMade(host: NodeItem, made: NodeItem, message: string): void {
  notePut(made.id)
  noteSaid({ nodeId: made.id, hostId: host.id, message })
  toast(message, 'success')
}

/**
 * Makes the item of a concept for the shape in hand, the given way, and says so once. Nothing where that shape
 * is not `hostId` any more or takes no shape beside it (its layer is hidden or locked).
 * @param reads what a run reads the new connector as, where a row says it: it decides where the item lands
 * @returns the new shape's id, or null when nothing was added
 */
export function takeOffer(hostId: ID, concept: string, way: Way, reads: Row['reads'] = null): ID | null {
  const host = onlySelectedNode()
  if (!host || host.id !== hostId || !canAddConnected()) return null
  if (way === 'round') {
    const made = transact(() => drawRound(host, concept))
    if (!stands(made.id)) return null
    sayMade(host, made, addedRound(made, host))
    return made.id
  }
  const id = addJoined(concept, way, reads)
  const made = id === null ? undefined : currentDoc().nodes[id]
  if (!made) return null
  sayMade(host, made, saysJoined(host, made, way))
  return made.id
}

/** Makes a row's own item for the shape in hand (`takeOffer`). */
export function takeRow(hostId: ID, row: ItemRow): ID | null {
  return takeOffer(hostId, row.concept, row.way, row.reads)
}
