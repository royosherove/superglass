import { useFrame, useThree } from '@react-three/fiber'
import { useRef, useState } from 'react'
import { Vector3 } from 'three'
import type { Group, Object3D } from 'three'
import { dragCardSays, letGoHidesSays } from '../../commands/defs/layerRaise'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { pointerRay, stageOnPage, worldToScreen } from '../bridge'
import { Readout } from '../handles/Readout'
import type { ReadoutPlace } from '../handles/Readout'
import { nameDragged } from '../stage/sheets/nameInHand'
import { goesToTheTop } from './atTheTop'
import { cardStands } from './cardStands'
import type { Band } from './cardStands'
import { layerDragAtTheTop, layerDragPointer } from './drag'

/**
 * The card at the hand while a layer is dragged by its name (drag.ts): a small plate beside the pointer that
 * says the layer and how far it is raised, or which raised layer it rests on; while the name is held at the top
 * of the stage it says what a letting go will hide. It is there for the length of the drag and takes no press.
 * What it says is `dragCardSays` and `letGoHidesSays` (commands/defs/layerRaise.ts): no word is written here.
 */

const corner = new Vector3()

/** What the name of that layer takes of the page as this frame draws it (stage/sheets/NameTab.tsx names it `sheet-tab`); null where it is not drawn. */
function nameOnPage(scene: Object3D, layerId: ID): Band | null {
  const tab = scene.getObjectsByProperty('name', 'sheet-tab').find((one) => one.userData.layerId === layerId)
  if (!tab) return null
  tab.updateWorldMatrix(true, false)
  const { width, height } = tab.userData as { width: number; height: number }
  const ys = [0, height].flatMap((y) => [0, width].map((x) => worldToScreen(corner.set(x, y, 0).applyMatrix4(tab.matrixWorld))?.y ?? Number.NaN))
  return ys.some(Number.isNaN) ? null : { top: Math.min(...ys), bottom: Math.max(...ys) }
}

/** Where the plate is hung now: the point of the stage that is drawn at the page point of `cardStands`, and its side. Null while no pointer drags. */
function hungNow({ camera, scene }: { camera: { near: number; far: number }; scene: Object3D }, layerId: ID, letters: number): { point: Vector3; place: ReadoutPlace } | null {
  const pointer = layerDragPointer()
  const stage = stageOnPage()
  if (!pointer || !stage) return null
  const { x: left, y: top } = stage.toPage(0, 0)
  const stands = cardStands(pointer, { left, top, right: left + stage.width, bottom: top + stage.height }, letters, nameOnPage(scene, layerId))
  const ray = pointerRay(stands.x, stands.y)
  // Any point of that ray is drawn at that page point: one in the middle of what the camera sees.
  return ray && { point: ray.at((camera.near + camera.far) / 2, new Vector3()), place: stands.place }
}

/**
 * Moves the card with the pointer in every frame, and says whether the name is held at the top of the stage: the
 * drag asks for a frame at every move. Mounted before the plate, so that the plate is drawn where this frame put it.
 */
function FollowsTheHand({ hand, layerId, letters, onSide, onTop }: { hand: { current: Group | null }; layerId: ID; letters: number; onSide: (place: ReadoutPlace) => void; onTop: (atTheTop: boolean) => void }) {
  useFrame((stage) => {
    onTop(layerDragAtTheTop())
    const hung = hungNow(stage, layerId, letters)
    if (!hung || !hand.current) return
    hand.current.position.copy(hung.point)
    onSide(hung.place)
  })
  return null
}

const AT_ITS_GROUP = { x: 0, y: 0, z: 0 }

function CardAtTheHand({ layerId }: { layerId: ID }) {
  const [atTheTop, setAtTheTop] = useState(layerDragAtTheTop)
  const text = useDoc((s) => (atTheTop ? letGoHidesSays(s.doc, layerId, goesToTheTop(s.doc, layerId).length - 1) : dragCardSays(s.doc, layerId)))
  const stage = useThree((s) => s.get)
  const hand = useRef<Group>(null)
  // Where the pointer is as the card comes: its first frame draws it there.
  const [first] = useState(() => hungNow(stage(), layerId, text.length))
  const [place, setPlace] = useState<ReadoutPlace>(first?.place ?? 'above')
  return (
    <group ref={hand} name="layer-drag-card" position={first?.point}>
      <FollowsTheHand hand={hand} layerId={layerId} letters={text.length} onSide={setPlace} onTop={setAtTheTop} />
      <Readout at={AT_ITS_GROUP} text={text} place={place} />
    </group>
  )
}

/** The card of the layer whose name is dragged now; nothing while no name is dragged. */
export function DragCard() {
  const dragging = useUI((s) => s.gesture === 'layerRaise')
  const layerId = dragging ? nameDragged() : null
  return layerId ? <CardAtTheHand layerId={layerId} /> : null
}
