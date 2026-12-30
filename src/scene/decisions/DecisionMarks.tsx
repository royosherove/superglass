import { Html } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useMemo, useRef, useState } from 'react'
import type { Group } from 'three'
import { Vector3 } from 'three'
import { nodeStandingTopY } from '../../model/geometry'
import { headLine } from '../../model/decisionsText'
import type { ArchDocument, ID, NodeItem } from '../../model/types'
import { useDocApart } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { openDecisions } from '../../ui/decisions/store'
import { tagSays } from '../../ui/decisions/words'
import { boundShapes, signPlace, signShift, signSide } from '../aws/boundRules'
import { markCorners } from '../breakpoints/breakRules'
import { seenAt, shapeIsDrawn } from '../breakpoints/BreakMarks'
import type { Box } from '../factory/plateLayout'
import { stageBars, textBoxesOf } from '../factory/stageText'
import { interaction } from '../interaction'
import { useEyeHost } from '../stage/sheets/eyeHost'
import { unitAt } from '../startEnd/scaleThere'
import { neverCovered, shapeRooms } from '../startEnd/standsThere'
import type { StageSeen } from '../startEnd/standsThere'
import { TAG_CORNERS, taggedShapes, tagLetters, tagRoom, tagSeats, tagShift, tagsStand } from './markRules'
import type { TagStands } from './markRules'
import './tag.css'

/** The tags carry this attribute, with the id of their shape. */
const TAG_ATTRIBUTE = 'data-decision-tag'
/** The tag alone takes the pointer, where it is drawn: not the box at the corner it is placed from. */
const PLACED_FROM = { pointerEvents: 'none' } as const
const NOWHERE: ReadonlyMap<ID, TagStands> = new Map()

const point = new Vector3()

/** The corner of a shape a tag is placed from, in the frame of the stage's content, on the shape's top. */
function cornerOf(doc: ArchDocument, node: NodeItem, place: number): [x: number, y: number, z: number] {
  const corner = markCorners(node)[TAG_CORNERS[place]]
  return [node.position.x + corner.x, nodeStandingTopY(doc, node), node.position.z + corner.z]
}

/**
 * Everything a tag keeps off, as the last drawing had it, each read from its one place: what no mark covers
 * (`neverCovered`: the readable names, the waits' signs, the work at rest, the breakpoints' marks, Build's
 * warning marks, the chips of diagrams inside), the start and end flags, the lines under shapes, the marker on
 * what is selected, the bars and cards of the page that float on the stage, and the cloud of every bound shape
 * (from the cloud's own rules). The marks of a live play on AWS are in no book yet: the tag cannot read them.
 */
function keptOff(doc: ArchDocument, stage: StageSeen, zoomPercent: number): Box[] {
  const { root, camera, size: { width, height } } = stage
  const taken: Box[] = [...neverCovered(doc, stage), ...textBoxesOf('starts'), ...textBoxesOf('badges'), ...textBoxesOf('here'), ...stageBars()]
  const side = signSide(zoomPercent)
  for (const node of boundShapes(doc)) {
    const corner = seenAt(point.set(...signPlace(doc, node)), root, camera, width, height)
    if (corner) taken.push({ x: corner.x + signShift(side) - side / 2, y: corner.y - side / 2, width: side, height: side })
  }
  return taken
}

/** Whether every tag stands in one drawing as in another: at the same place, with the same room. */
function same(a: ReadonlyMap<ID, TagStands>, b: ReadonlyMap<ID, TagStands>): boolean {
  if (a.size !== b.size) return false
  for (const [id, { place, room }] of a) {
    const other = b.get(id)
    if (!other || other.place !== place || other.room.width !== room.width || other.room.height !== room.height || other.room.plain !== room.plain) return false
  }
  return true
}

/**
 * The tags of decisions on the stage (./markRules.ts): in Build of AI factory, flat and in 3D; not in the other
 * views, not in Basic, not while a picture or a clip is made, and not while a diagram opens or closes. Each is a
 * mark of the page, as the cloud of a bound shape is: in no exported picture. Pointing at one shows its shape's
 * card, which says the decision; a press opens the list at its record.
 *
 * Where each tag stands and how large it is there are asked in every drawing, after the breakpoints' marks,
 * the marker and the flags have taken their places (the same priority, mounted after them), and kept as state
 * only when one of them changes.
 */
export function DecisionMarks() {
  const group = useRef<Group>(null)
  const doc = useDocApart()
  const drawn = useUI((s) => s.appMode === 'factory' && s.factoryView === 'build' && !s.exporting && s.diagramTransition === null)
  const presenting = useUI((s) => s.presenting)
  const host = useEyeHost()
  const tagged = useMemo(() => (drawn ? taggedShapes(doc) : []), [doc, drawn])
  const [stand, setStand] = useState(NOWHERE)
  const stood = useRef(NOWHERE)

  useFrame(({ camera, size, scene }) => {
    const root = group.current
    if (!root) return
    let next = NOWHERE
    if (tagged.length > 0) {
      const ui = useUI.getState()
      const stage: StageSeen = { scene, root, camera, size }
      const see = (node: NodeItem, place: number) => seenAt(point.set(...cornerOf(doc, node, place)), root, camera, size.width, size.height)
      const rooms = shapeRooms(doc, stage)
      const tags = tagged
        .filter(({ node }) => shapeIsDrawn(doc, node))
        .map(({ node, tag }) => {
          // The drawing's own scale beside the corner the tag tries first: zoomed out a tag shrinks with its shape.
          const unit = unitAt(point.set(...cornerOf(doc, node, 0)), root, camera, size.width, size.height)
          const room = tagRoom(tag.words, unit, rooms.get(node.id))
          return { id: node.id, room, seats: tagSeats(TAG_CORNERS.map((_, place) => see(node, place)), room) }
        })
      const inHandIn3D = new Set(ui.viewMode === '3d' ? ui.selection.nodeIds : [])
      next = tagsStand(tags, { taken: keptOff(doc, stage, ui.zoomPercent), rooms, frame: size }, stood.current, inHandIn3D)
    }
    if (same(next, stood.current)) return
    stood.current = next
    setStand(next)
  }, -1)

  return (
    <group ref={group}>
      {tagged.map(({ node, tag }) => {
        const stands = stand.get(node.id)
        if (!stands) return null
        const { place, room: { width, height, plain } } = stands
        return (
          <Html key={node.id} position={cornerOf(doc, node, place)} portal={host} center style={PLACED_FROM}>
            <button
              type="button"
              tabIndex={-1}
              className={`decision-tag decision-tag--${tag.record.state} decision-tag--on-stage`}
              style={{ width, height, left: tagShift(place, width), fontSize: tagLetters(height), pointerEvents: presenting ? 'none' : 'auto' }}
              aria-label={tagSays(headLine(doc, tag.record))}
              {...{ [TAG_ATTRIBUTE]: node.id }}
              // The press is the tag's own: unclaimed, the stage behind it would take it for a press on empty space.
              onPointerDown={(e) => interaction.claimPointer(e.nativeEvent)}
              onPointerEnter={() => useUI.getState().setHovered({ nodeId: node.id })}
              onPointerLeave={() => useUI.getState().hoveredNodeId === node.id && useUI.getState().setHovered({ nodeId: null })}
              onClick={() => openDecisions({ record: tag.record.id })}
            >
              {plain ? null : tag.words}
            </button>
          </Html>
        )
      })}
    </group>
  )
}
