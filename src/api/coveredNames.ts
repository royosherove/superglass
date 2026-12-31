import { bodiesTogether, HIDDEN, hiderOfName, NAME_HIDDEN, placesOnName } from '../geometry/behindBodies'
import type { Body } from '../geometry/behindBodies'
import { standsBefore } from '../geometry/lineOfSight'
import { standingBody } from '../geometry/standingBody'
import { nodeLabelPlacement } from '../model/defaults'
import { zoneOfNode } from '../model/factory'
import { basesOf, footprintBounds, rectsOverlap } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import { visibleNodes } from '../model/layers'
import type { ArchDocument, ID, NodeItem, Vec2, Vec3 } from '../model/types'
import { labelSteps, STEPS_OF_A_BODY } from './checkBound'
import type { CheckSteps } from './checkBound'
import { name, shrink, SLACK } from './checkShared'
import { showWhole } from './fields'
import { nameUnder, roomsOf } from './pictureNames'

/**
 * The names written under shapes that another shape of the same layer covers in the flat view, each with a move that
 * uncovers it. A name is covered where a quarter or more of the letters of one of its lines is: the rule by which a
 * shape hides a name in 3D (../geometry/behindBodies.ts), with the eye straight above.
 *
 * Two shapes that overlap are a finding of their own, and the name between them is not told beside it. A shape that
 * is seen through covers nothing, and neither do a text and a zone, which lies under the names of what is in it.
 */

export interface CoveredName {
  name: NodeItem
  /** The shape that covers the most of it. */
  by: NodeItem
  /** True where less than half of its letters is covered. */
  inPart: boolean
  /** A place for one of the two that uncovers it, tried after those of the names before it. Null where none was found. */
  move: { shape: ID; position: Vec2 } | null
}

/** From the ground straight up, past every body. */
const UP: Vec3 = { x: 0, y: 1e9, z: 0 }

/** A move is looked for so many steps of the grid each way… */
const STEPS_AWAY = 30
/** …and for so many names of one diagram. */
const MOVES_SOUGHT = 10
const WAYS: readonly Vec2[] = [{ x: 0, z: 1 }, { x: 1, z: 0 }, { x: 0, z: -1 }, { x: -1, z: 0 }]

const meet = (some: readonly Rect2[], others: readonly Rect2[]): boolean => some.some((one) => others.some((other) => rectsOverlap(one, other)))

/** Finds places for shapes of the open diagram, one after the other: each is held against the places that were found before it. */
function placeFinder(view: ArchDocument, steps: CheckSteps): (names: readonly NodeItem[]) => CoveredName['move'] {
  const locked = new Set(view.layers.filter((layer) => layer.locked).map(({ id }) => id))
  const placed = new Map(visibleNodes(view).flatMap((node) => (node.kind === 'zone' ? [] : [[node.id, node] as const])))
  const grid = Math.max(1, view.settings.gridSize)
  const reach = STEPS_AWAY * grid
  const at = (node: NodeItem, way: Vec2, far: number): NodeItem => ({ ...node, position: { x: node.position.x + way.x * far * grid, z: node.position.z + way.z * far * grid } })
  return (two) => {
    const tried = two.flatMap(({ id }) => {
      const node = placed.get(id)
      if (!node || node.locked || locked.has(node.layerId)) return []
      steps.take(placed.size)
      const around = shrink(footprintBounds(node), -reach - node.size.width)
      const near = [...placed.values()].filter((other) => other.id !== id && rectsOverlap(around, footprintBounds(other)))
      return [{ node, zone: zoneOfNode(view, node), others: near.map(roomsOf) }]
    })
    for (let far = 1; far <= STEPS_AWAY; far++) {
      for (const { node, zone, others } of tried) {
        for (const way of WAYS) {
          const moved = at(node, way, far)
          steps.take(others.length)
          const rooms = roomsOf(moved)
          if (others.some((other) => meet(rooms, other)) || zoneOfNode(view, moved)?.id !== zone?.id) continue
          placed.set(node.id, moved)
          return { shape: node.id, position: moved.position }
        }
      }
    }
    return null
  }
}

/**
 * The covered names of the open diagram, as the flat view draws it. `besides`: a shape whose name is written
 * elsewhere.
 * @throws CheckStopped where that takes more than `steps` has left
 */
export function* coveredNames(view: ArchDocument, steps: CheckSteps, besides: (id: ID) => boolean): Generator<CoveredName> {
  const baseOf = basesOf(view)
  const shown = visibleNodes(view)
  const named = shown.flatMap((node) => {
    if (nodeLabelPlacement(node) !== 'below' || node.label.trim() === '' || besides(node.id)) return []
    steps.take(labelSteps(node.label))
    return nameUnder(node, baseOf(node)) ?? []
  })
  if (named.length === 0) return
  const bodies = bodiesTogether(
    shown.flatMap((node): Body[] => {
      const stands = standingBody(node, baseOf(node), view.files)
      return stands ? [{ node, height: node.size.height, ...stands }] : []
    }),
    Infinity,
  )
  // A drawing with its layers laid apart has other places in its file than here.
  const place = 'laidApart' in view ? null : placeFinder(view, steps)
  let sought = 0
  let looked = 0
  for (const lying of named) {
    const { node } = lying
    const own = shrink(footprintBounds(node), SLACK)
    const over = bodies.near(lying, () => UP).filter((body) => body.node.id !== node.id && body.node.layerId === node.layerId && !rectsOverlap(own, shrink(footprintBounds(body.node), SLACK)))
    steps.take(bodies.looks() - looked)
    looked = bodies.looks()
    if (over.length === 0) continue
    const places = placesOnName(lying)
    steps.take(STEPS_OF_A_BODY * over.length * places.flat().length)
    const cover = hiderOfName(places, NAME_HIDDEN, (at) => over.flatMap((body) => (standsBefore(body, at, UP) ? [body.node] : [])))
    if (!cover) continue
    yield { name: node, by: cover.by, inPart: cover.share < HIDDEN, move: place && sought++ < MOVES_SOUGHT ? place([cover.by, node]) : null }
  }
}

/** The sentence of a covered name: which shape covers it, and the operation that uncovers it, or what to do where none was found. */
export function coveredSaid({ name: node, by, inPart, move }: CoveredName, diagram: ID | undefined): string {
  const next = move
    ? `Send { "op": "updateShape", ${diagram === undefined ? '' : `"diagram": ${showWhole(diagram)}, `}"shape": ${showWhole(move.shape)}, "position": { "x": ${move.position.x}, "z": ${move.position.z} } }: the name is then clear.`
    : 'Move one of the two, or arrange the shapes with layout.'
  return `${name(by)} covers ${inPart ? 'a part of ' : ''}the name under ${name(node)}. ${next}`
}
