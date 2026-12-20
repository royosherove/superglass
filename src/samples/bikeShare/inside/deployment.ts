import type { ContentBuilder, LayerSpec, LinkSpec, Point, ShapeSpec } from '../../builder'
import { layerTint } from '../../palette'
import { BALANCER, boxed, CAST } from '../cast'
import type { ContainerKey } from '../cast'

/**
 * What a deployment drawing of the bike share is made of, for the sheet "Where a bike share runs" and for the
 * diagrams inside its machines: the one layer, a deployment node, a part that runs no container, a container
 * as the cast has it, and a line that says only how it goes.
 */

/** The one layer of a deployment drawing: its key, and its name and tint. */
const LAYER = 'deployment'
export const SHEET: LayerSpec = { name: 'Deployment', color: layerTint('blue') }

/** A deployment node round what stands between these edges, with its two lines of name inside its north edge. */
export function nodeBetween(name: string, technology: string | undefined, west: number, east: number, north: number, south: number): ShapeSpec {
  return { concept: 'c4-deployment-node', label: boxed(name, 'Deployment node', technology), at: [(west + east) / 2, (north + south) / 2], size: { width: east - west, depth: south - north } }
}

/** A deployment node round the one container that it runs. */
export const nodeRound = (name: string, technology: string | undefined, [x, z]: Point): ShapeSpec => nodeBetween(name, technology, x - 120, x + 120, z - 120, z + 80)

/** Every line is solid and says how it goes. */
export const goes = (how: string): LinkSpec => ({ style: { dash: 'solid' }, label: `[${how}]` })

/** Starts the one sheet of a diagram inside a machine. */
export function addSheet(d: ContentBuilder): void {
  d.layer(LAYER, SHEET)
}

/** Draws a part of a machine that runs no container: an infrastructure node. */
export function addPart(d: ContentBuilder, key: string, name: string, at: Point): void {
  d.shape(LAYER, key, { concept: 'c4-infrastructure-node', label: boxed(name, 'Infrastructure node'), at })
}

/** Draws the load balancer as the cast has it. */
export function addBalancer(d: ContentBuilder, at: Point): void {
  d.shape(LAYER, 'balancer', { ...BALANCER, at })
}

/** Draws a deployment node round what stands between these edges. */
export function addNode(d: ContentBuilder, key: string, ...round: Parameters<typeof nodeBetween>): void {
  d.shape(LAYER, key, nodeBetween(...round))
}

/** Draws a container with the shape and the words that the cast gives it: under its key in the cast or, where a diagram draws it twice, under a key of its own. */
export function addContainer(d: ContentBuilder, key: ContainerKey, at: Point, as: string = key): void {
  d.shape(LAYER, as, { concept: CAST[key].concept, label: CAST[key].label, at })
}

/** Draws a container in the deployment node that runs it: the node by its key, its name and what it is made of. */
export function addRunning(d: ContentBuilder, [key, name, technology]: readonly [key: string, name: string, technology: string], container: ContainerKey, at: Point): void {
  d.shape(LAYER, key, nodeRound(name, technology, at))
  addContainer(d, container, at)
}

/** West to east (x) inside a device: its app in its node, the lane where a line turns, the parts of the device. */
const X = { app: -220, lane: 0, parts: 220 } as const

/** How far north and how far south of the app the two parts stand. */
const ROW = 100

/** A part of a device and how the app reaches it: its key, its name, and the words of the line. */
type Reached = readonly [key: string, name: string, how: string]

/**
 * A device out in the city: on the west the node that runs its app, and east of it, one under the other, the
 * two parts of the device that the app works with. Each line leaves the app beside the other and turns in the
 * lane: its one written bend is on the row of its part.
 */
export function addDevice(d: ContentBuilder, node: Parameters<typeof addRunning>[1], app: ContainerKey, parts: readonly [north: Reached, south: Reached]): void {
  addSheet(d)
  addRunning(d, node, app, [X.app, 0])
  parts.forEach(([key, name, how], south) => {
    const side = south * 2 - 1
    addPart(d, key, name, [X.parts, side * ROW])
    d.link(app, key, { ...goes(how), from: 'e', fromOffset: side / 2, to: 'w', via: [[X.lane, side * ROW]] })
  })
}
