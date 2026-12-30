import { Text } from '@react-three/drei'
import { useFrame, useStore } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { RefObject } from 'react'
import * as THREE from 'three'
import { CUT, cutAfter, keptInRow } from '../../../model/accountId'
import { lettersOf, widestOf } from '../../../model/letters'
import type { Color, ID } from '../../../model/types'
import { useUI } from '../../../store/uiStore'
import { ticksByClick, toggleTick } from '../../../ui/layers/ticks'
import { worldToScreen } from '../../bridge'
import { labelFont } from '../../fonts'
import { interaction } from '../../interaction'
import { followLayerMove, layerMoveTravel } from '../../layerMove/drag'
import { followLayerDrag, layerDragPointer } from '../../layerRaise/drag'
import { displayText, needsSystemFont } from '../../nodes/labelText'
import { followLabelView } from '../../nodes/labelView'
import { SystemText } from '../../nodes/systemText'
import { WordsWhenRead } from '../../nodes/WordsWhenRead'
import { askHand } from '../handCursor'
import { stageView } from '../viewState'
import { followLayerPress } from './layerCut'
import { MoreNames } from './MoreNames'
import { keepHang, nameDragged } from './nameInHand'
import type { Hang } from './nameInHand'
import { namePlate } from './namePlate'
import type { NameColumn, NameWay, RimPlace } from './namePlate'
import { noRaycast } from './noRaycast'
import { TabEye } from './TabEye'
import { TabPin } from './TabPin'
import { TabTick } from './TabTick'
import { showAndActivate, CLICK_SLOP, hitReach, noteMenuPress, onAnotherPlate, onTab, registerName, registerPlate, setTabUnderPointer, tabResponds } from './tabHit'
import { insetFrame, spanInside, TAB, tabLabel, tabSlide, roughTabWidth } from './tabSlide'
import type { ClipPoint } from './tabSlide'

const { fontSize: FONT_SIZE, height: HEIGHT, pad: PAD, radius: RADIUS } = TAB
/** A tab that slides along its edge to stay in view keeps this far inside the stage, in screen pixels. */
const EDGE_ROOM = 6
/** Wider than any name: a name painted with the system's fonts stays on one line, as the text renderer keeps it. */
const ONE_LINE = 4000

/** What troika's text mesh exposes that the tab needs. */
interface TextMesh extends THREE.Mesh {
  fillOpacity: number
  textRenderInfo?: { blockBounds: [number, number, number, number] } | null
}

export interface NameTabProps {
  layerId: ID
  name: string
  /** Where the tab hangs among the names of its plane: the sheet it hangs from the rim of, and its place in their column (namePlate.ts, `nameColumns`). */
  column: NameColumn
  fill: Color
  /** The fill while the pointer is on the tab. */
  hoverFill: Color
  textColor: Color
  /** 0…1: how much of the sheet shows right now (set by the sheet every frame). */
  showing: RefObject<number>
  renderOrder: number
  /** Reports the tab's width once the text has been measured, so the column of the tabs of coplanar sheets knows its widest. */
  onWidth: (width: number) => void
}

const corner = new THREE.Vector3()
const sight = new THREE.Vector3()
const ahead = new THREE.Vector3()
const planeOrigin = new THREE.Vector3()
const planeNormal = new THREE.Vector3()
const onPlane = new THREE.Vector3()
const inTab = new THREE.Vector3()
const projected = new THREE.Vector3()
const stepped = new THREE.Vector3()
const sheetTurn = new THREE.Quaternion()
const acrossPlate = new THREE.Vector3()
const alongPlate = new THREE.Vector3()
const viewProjection = new THREE.Matrix4()
const clip = new THREE.Vector4()
const edgeFrom: ClipPoint = { x: 0, y: 0, w: 1 }
const edgeTo: ClipPoint = { x: 0, y: 0, w: 1 }
const outerFrom: ClipPoint = { x: 0, y: 0, w: 1 }
const outerTo: ClipPoint = { x: 0, y: 0, w: 1 }

/** A point of a sheet (`x`, `z` on its plane, `y` above it) as the camera's projection leaves it; `viewProjection` is set first. */
function toClip(x: number, y: number, z: number, sheet: THREE.Matrix4 | null, out: ClipPoint): void {
  clip.set(x, y, z, 1)
  if (sheet) clip.applyMatrix4(sheet)
  clip.applyMatrix4(viewProjection)
  out.x = clip.x
  out.y = clip.y
  out.w = clip.w
}

/**
 * Where a ray meets the plane a tab lies in: the distance along the ray, with the point left in `onPlane` (world)
 * and in `inTab` (the tab's own frame: x along it, y across it toward the sheet), or null when it does not.
 */
function meetPlane(sensor: THREE.Object3D, raycaster: THREE.Raycaster): number | null {
  const m = sensor.matrixWorld.elements
  planeOrigin.set(m[12], m[13], m[14])
  planeNormal.set(m[8], m[9], m[10]).normalize()
  const { origin, direction } = raycaster.ray
  const approach = direction.dot(planeNormal)
  if (Math.abs(approach) < 1e-6) return null
  const distance = planeOrigin.sub(origin).dot(planeNormal) / approach
  if (distance < raycaster.near || distance > raycaster.far) return null
  onPlane.copy(direction).multiplyScalar(distance).add(origin)
  sensor.worldToLocal(inTab.copy(onPlane))
  return distance
}

/**
 * A plate in the XY plane, growing up from the origin. Its top edge is its head, which hangs from the rim of its
 * sheet; the two corners away from the sheet are rounded.
 */
function plateShape(width: number): THREE.Shape {
  const r = Math.min(RADIUS, width / 2)
  const shape = new THREE.Shape()
  shape.moveTo(0, HEIGHT)
  shape.lineTo(0, r)
  shape.quadraticCurveTo(0, 0, r, 0)
  shape.lineTo(width - r, 0)
  shape.quadraticCurveTo(width, 0, width, r)
  shape.lineTo(width, HEIGHT)
  shape.closePath()
  return shape
}

/** Screen pixels covered by one step along the world vector (dx, dy, dz) from `at`, as the camera sees it. */
function pixelsAlong(at: THREE.Vector3, dx: number, dy: number, dz: number, camera: THREE.Camera): number {
  projected.copy(at).project(camera)
  stepped.set(at.x + dx, at.y + dy, at.z + dz).project(camera)
  return Math.hypot(((stepped.x - projected.x) * stageView.width) / 2, ((stepped.y - projected.y) * stageView.height) / 2)
}

/**
 * Calls `then` when the press that began with `down` is let go where it went down. The release is watched on the
 * window rather than taken from the scene's click: the scene hands a click to every object that was under the
 * pointer when it went down, including a tab behind the shape that took it.
 */
function whenClicked(down: PointerEvent, then: () => void): void {
  const release = (up: PointerEvent) => {
    if (up.pointerId !== down.pointerId) return
    window.removeEventListener('pointerup', release, true)
    window.removeEventListener('pointercancel', release, true)
    if (up.type === 'pointerup' && Math.hypot(up.clientX - down.clientX, up.clientY - down.clientY) <= CLICK_SLOP) then()
  }
  window.addEventListener('pointerup', release, true)
  window.addEventListener('pointercancel', release, true)
}

/**
 * The layer's name on a plate that hangs from the rim of its sheet, outside it, and faces the camera at every
 * angle (namePlate.ts): it turns and tilts with the view, a little for every little move of the camera. Looked at
 * straight from above it lies flat as print just outside the edge; as the camera comes down it tilts by the same
 * angle; level it hangs upright in front of its sheet; from below it leans on toward the reader. It hangs at the
 * corner nearest the reader on the left, the south-west one as a diagram opens: there the sheets' corners step
 * down the screen one under the other with nothing standing in front of them, so every name can be read, is
 * plainly the name of its own sheet and lies on no shape. Seen square to a side it runs along the edge from that
 * corner; seen from further round it ends at the corner; half way to the next side it glides to the next corner.
 * Nothing of it is kept from the frame before, so the same camera gives the same plate, but for a drag of its
 * layer by it: the plate then stays where it hung on its sheet when the drag began and goes along its own line
 * with the pointer (nameInHand.ts). The group is the frame of the plate: x along the name, y across it.
 *
 * When its place is out of the picture (zoomed in, panned away), the tab slides along its edge to where it
 * shows (tabSlide.ts): the name of a layer is there to read and to click for as long as that edge is in view.
 *
 * The names of layers whose sheets lie on one plane stand as a column at one corner, each under the one before
 * (`nameColumns` of namePlate.ts): of the layers of one storey those whose sheets lie beside each other, at the
 * corner of the box around those sheets. Under the lowest name of a column that leaves names out hangs the plate that
 * says how many (MoreNames.tsx), in the frame of that tab.
 *
 * A name that is too long for the room of its plate (`NamePlate.room`: a sheet with a rim of its own) is laid with
 * the letters that the room holds and the mark of a cut, whole letters only. The room is counted out by the width
 * of the whole name, shared among its letters as wide as each is at the most. The count changes only when the room
 * does, and a name in hand keeps the letters it has. Everything on the tab goes by the name as it is laid.
 *
 * Clicking it makes its layer the active one. The tab is the one part of a sheet that takes the pointer; the
 * sheets themselves do not, so the tab of a lower layer can be clicked through the sheets above it. A shape
 * in front of the tab takes the press first, as anything nearer the camera does. A connector whose line runs
 * across the plate does not: on the plate the press is the name's (scene/interaction/controller.ts, `nameCovers`).
 * The faint tab of a layer the camera has dived through takes it too: that click is how the layer is brought
 * back (see `tabResponds`).
 *
 * A press that is held (hold.ts) shows only this layer and the ones beneath it for as long as it lasts, and a
 * pin stands beside the tab then: letting go on it keeps that view (layerCut.ts, TabPin.tsx). Letting go of
 * a hold is no click.
 *
 * The tab is also where its layer is hidden and shown: an eye stands at its end (TabEye.tsx), and a press of the
 * other button asks for the layer's own menu (tabHit.ts, `noteMenuPress`). A click with Cmd held on a Mac, with
 * Ctrl elsewhere, ticks the layer as the box of its row in the list does, and a ticked layer wears a tick beside
 * its name (TabTick.tsx): the menu of a ticked name merges the ticked layers into it. A hidden layer keeps its tab, on a
 * fainter plate and with its eye struck through (LayerSheet.tsx); a click on that name shows the layer again
 * (`showAndActivate`).
 */
function Tab({ layerId, label, font, column, fill, hoverFill, textColor, showing, renderOrder, onWidth }: NameTabProps & { label: string; font: string | null }) {
  const { rect } = column
  const letters = useMemo(() => [...lettersOf(label)], [label])
  const shares = useMemo(() => letters.map(widestOf), [letters])
  /** How many of its letters the name is laid with: all, or those that the room of its plate holds beside the mark of a cut. */
  const [kept, setKept] = useState(letters.length)
  const laidWhole = kept >= letters.length
  /** How wide the letters of the whole name are: rough until the whole name has been measured. */
  const wholeWidth = useRef(roughTabWidth(label) - PAD * 2)
  const [textWidth, setTextWidth] = useState(() => roughTabWidth(label) - PAD * 2)
  const width = Math.ceil(textWidth) + PAD * 2
  const tab = useRef<THREE.Group>(null)
  const sensor = useRef<THREE.Group>(null)
  const plate = useRef<THREE.MeshBasicMaterial>(null)
  const text = useRef<TextMesh>(null)
  const paintedName = useRef<THREE.Group>(null)
  const hung = useRef<Hang | null>(null)
  const more = useRef<THREE.Group>(null)
  const store = useStore()
  const [hovered, setHovered] = useState(false)

  const geometry = useMemo(() => new THREE.ShapeGeometry(plateShape(width), 6), [width])
  useEffect(() => () => geometry.dispose(), [geometry])
  useEffect(() => onWidth(width), [onWidth, width])

  // The tab can be clicked; say so. The hand is asked for and this asking taken back (../handCursor.ts): the tab
  // lets go a moment after the pointer has left it, and by then the hand may be that of what the pointer went on to.
  // The camera rig wants to know as well: zooming in at a tab is a closer look at its layer.
  useEffect(() => {
    if (!hovered) return
    const handBack = askHand(store.getState().gl.domElement)
    setTabUnderPointer(layerId, true)
    return () => {
      handBack()
      setTabUnderPointer(layerId, false)
    }
  }, [hovered, store, layerId])

  useFrame(({ camera, size }) => {
    const visible = showing.current
    if (plate.current) plate.current.opacity = visible
    if (text.current) text.current.fillOpacity = visible
    // A painted name is a picture on a surface of its own: it shows as much as the text would, in the text's turn.
    paintedName.current?.traverse((object) => {
      const surface = object as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
      if (!surface.isMesh) return
      surface.material.opacity = visible
      surface.renderOrder = renderOrder + 1
    })
    // The scene only reports the pointer leaving when the pointer moves; a tab that stopped reacting under a
    // resting pointer (the view went flat, a gesture began, its layer went out of sight) lets go by itself.
    if (hovered && !tabResponds(layerId, stageView.flat)) setHovered(false)
    if (!tab.current || visible <= 0) return
    // Whoever moves the camera may run after the tab in a frame: this asks for one more, in which the tab is right.
    followLabelView(camera)
    // The camera's own turn at every angle, less whatever turn its sheet has: the face is square to the line of sight.
    camera.getWorldQuaternion(tab.current.quaternion)
    if (tab.current.parent) tab.current.quaternion.premultiply(tab.current.parent.getWorldQuaternion(sheetTurn).invert())
    tab.current.updateWorldMatrix(true, false)
    const sheet = tab.current.parent?.matrixWorld ?? null
    // Tabs keep a little inside the stage; the edge of a picture is the frame its exporter chose.
    const frame = insetFrame(size.width, size.height, useUI.getState().exporting ? 0 : EDGE_ROOM)
    viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    const axes = { right: alongPlate.set(1, 0, 0).applyQuaternion(tab.current.quaternion), up: acrossPlate.set(0, 1, 0).applyQuaternion(tab.current.quaternion) }
    const pixelsWhere = (place: RimPlace): number => {
      // The rest of the edge the plate hangs from, as the picture has it: the slide reads it too.
      toClip(place.head.x, 0, place.head.z, sheet, edgeFrom)
      toClip(place.head.x + place.along.x * place.left, 0, place.head.z + place.along.z * place.left, sheet, edgeTo)
      // Measured where that edge comes into the picture (at the plate's own place, as a rule): a point that stays
      // put, unlike the plate, which moves as it grows.
      const shows = spanInside(edgeFrom, edgeTo, frame)
      const shown = shows ? shows[0] * place.left : 0
      corner.set(place.head.x + place.along.x * shown, 0, place.head.z + place.along.z * shown)
      if (sheet) corner.applyMatrix4(sheet)
      // Screen pixels per world unit there: the zoom of a parallel camera, or what the lens makes of its depth.
      if (!(camera instanceof THREE.PerspectiveCamera)) return camera.zoom
      const depth = sight.copy(corner).sub(camera.position).dot(camera.getWorldDirection(ahead))
      return size.height / (2 * Math.max(depth, 1e-3) * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2))
    }
    // While its layer is dragged by it the name hangs where it hung before the drag, and so goes up and down the page with the pointer (nameInHand.ts).
    const held = nameDragged() === layerId ? hung.current : null
    const hangs = held?.column ?? column
    const { head, along, left, right, up, growth, back, beyond, drop, room } = namePlate(axes, hangs.rect, width, pixelsWhere, hangs.widest, hangs.rim, hangs.size)
    if (!held) {
      // One thousandth of a letter's size, as the whole name was measured.
      const unit = wholeWidth.current / shares.reduce((sum, share) => sum + share, 0)
      const fits = keptInRow(shares, (room - PAD * 2) / unit, widestOf(CUT))
      if (fits !== kept) {
        setKept(fits)
        // Until the letters are measured as they are laid now, the plate is as wide as they were counted.
        setTextWidth(fits >= letters.length ? wholeWidth.current : shares.slice(0, fits).reduce((sum, share) => sum + share, widestOf(CUT)) * unit)
      }
    }
    tab.current.scale.setScalar(growth)
    // The lower edge of the last plate of the column runs beside the edge of the sheet, down the screen from it:
    // the plates of a column slide along the edge as one, and keep clear of each other so.
    const foot = -drop - (hangs.tall + HEIGHT) * growth
    toClip(head.x + up.x * foot, up.y * foot, head.z + up.z * foot, sheet, outerFrom)
    toClip(head.x + along.x * left + up.x * foot, up.y * foot, head.z + along.z * left + up.z * foot, sheet, outerTo)
    const slide = held?.slide ?? tabSlide({
      edge: [edgeFrom, edgeTo],
      outer: [outerFrom, outerTo],
      length: left,
      // As much of the edge as the names take beyond their place, which run along the plate's own line.
      run: beyond * Math.max(0, right.x * along.x + right.z * along.z),
      frame,
    })
    if (!held) hung.current = keepHang(hung.current, column, slide)
    // The names of one plane stand as a column down the line of their letters: side by side they are longer than any picture is wide.
    const under = -drop - (hangs.down + HEIGHT) * growth
    tab.current.position.set(head.x + along.x * slide - right.x * back + up.x * under, -right.y * back + up.y * under, head.z + along.z * slide - right.z * back + up.z * under)
    // A picture may lay the name further along its edge (src/export/namesAside.ts).
    tab.current.userData.way = { x: head.x + along.x * slide, z: head.z + along.z * slide, edgeX: along.x * (left - slide), edgeZ: along.z * (left - slide), own: (hangs.size ?? FONT_SIZE) / FONT_SIZE } satisfies NameWay
    // Each plate of a column moves back by as much of its own width: the plate that counts ends where a name as wide as it would.
    if (more.current) more.current.position.x = ((width - Number(more.current.userData.width)) * back) / (width * growth)
    // A layer that is moved across its plane goes in steps of the grid: its name goes as far as the pointer has.
    const travel = held ? layerMoveTravel() : null
    if (travel) {
      tab.current.position.x += travel.x
      tab.current.position.z += travel.z
      return
    }
    // Raised, its sheet does not follow the pointer across the page, so the dragged name goes along its own line: by the
    // pixels between the pointer and the point of the plate that was pressed, as this frame would draw it.
    const pointer = held ? layerDragPointer() : null
    const pressedAt = held?.pressed
    if (!pointer || pressedAt === undefined) return
    tab.current.updateWorldMatrix(false, false)
    const plateUnit = tab.current.matrixWorld.elements
    const pressed = worldToScreen(onPlane.set(pressedAt, 0, 0).applyMatrix4(tab.current.matrixWorld))
    if (pressed) tab.current.translateX(((pointer.x - pressed.x) * growth) / pixelsAlong(onPlane, plateUnit[0], plateUnit[1], plateUnit[2], camera))
  })

  // Tabs that lie close together (the stack seen from above) reach over each other with their forgiving edges:
  // each says where its own plate is, so that a press on a name goes to that name. The stage hears it too, with
  // how far along the ray the plate lies: on the plate a connector lets the press through to the name.
  useEffect(() => {
    const meets = (raycaster: THREE.Raycaster): number | null => {
      if (!sensor.current || !tabResponds(layerId, stageView.flat)) return null
      const distance = meetPlane(sensor.current, raycaster)
      return distance !== null && onTab(inTab.x, inTab.y, width, HEIGHT, 0, 0) ? distance : null
    }
    const forgetPlate = registerPlate(layerId, (raycaster) => meets(raycaster) !== null)
    const forgetName = registerName(layerId, meets)
    return () => {
      forgetPlate()
      forgetName()
    }
  }, [layerId, width])

  /**
   * The tab's own hit test, in place of a mesh to raycast against: where the pointer's ray meets the plane of the
   * plate, as it is drawn for this camera, has to be on the plate, give or take a few screen pixels. Measured on
   * screen because a small plate far away is hard to hit.
   */
  const hitTest = useMemo(
    () =>
      function (this: THREE.Object3D, raycaster: THREE.Raycaster, hits: THREE.Intersection[]): void {
        const camera = raycaster.camera
        if (!camera || !tabResponds(layerId, stageView.flat)) return
        // The sensor shares the tab's frame: x along the tab, y across it (toward the sheet), z out of the layer plane.
        const distance = meetPlane(this, raycaster)
        if (distance === null) return
        const m = this.matrixWorld.elements
        const reachX = hitReach(pixelsAlong(onPlane, m[0], m[1], m[2], camera), HEIGHT)
        const reachY = hitReach(pixelsAlong(onPlane, m[4], m[5], m[6], camera), HEIGHT)
        const { x, y } = inTab
        if (!onTab(x, y, width, HEIGHT, reachX, reachY)) return
        // Near the plate, on the plate under it that counts the names left out: that one takes no press, and this name none there.
        const count = more.current
        if (count && onTab(x - count.position.x, y - count.position.y, Number(count.userData.width), HEIGHT, 0, 0)) return
        const point = onPlane.clone()
        // Near the plate but not on it, while the pointer is on another tab's plate: that tab's press, not this one's.
        if (!onTab(x, y, width, HEIGHT, 0, 0) && onAnotherPlate(layerId, raycaster)) return
        hits.push({ distance, point, object: this })
      },
    [layerId, width],
  )

  /** The name's width as it is laid, from whichever drew it. */
  const measured = useCallback(
    (laidOut: Pick<TextMesh, 'textRenderInfo'>) => {
      const bounds = laidOut.textRenderInfo?.blockBounds
      if (!bounds) return
      if (laidWhole) wholeWidth.current = bounds[2] - bounds[0]
      setTextWidth((was) => (Math.abs(was - (bounds[2] - bounds[0])) > 0.5 ? bounds[2] - bounds[0] : was))
    },
    [laidWhole],
  )
  const laid = cutAfter(letters, kept)

  const press = (e: ThreeEvent<PointerEvent>) => {
    const down = e.nativeEvent
    // The other button asks for this layer's menu, when the tab is what the pointer is on (not a shape in front).
    // The press itself is left alone: the camera's drag begins with it, as everywhere on the stage.
    if (down.button === 2 && hovered) noteMenuPress(layerId)
    if (down.button !== 0) return
    // The press belongs to the tab: no marquee starts, and nothing behind the tab gets it.
    e.stopPropagation()
    interaction.claimPointer(e)
    // A press while a label is being typed only ends the edit, as it does everywhere else on the stage.
    if (useUI.getState().editing) return
    // With the key that ticks a row of the list held, the click ticks this layer or unticks it: the press is
    // neither a hold nor a drag, and the layer in hand stays.
    if (ticksByClick(down)) return whenClicked(down, () => toggleTick(layerId))
    // Held, the press shows only this layer and the ones beneath it; until then it is the click it always was.
    const wasHeld = followLayerPress(down, layerId)
    // Dragged before that, the press moves this layer across its plane, or with Shift held raises it with the
    // layers above it, and is no click either. The name then keeps this point of its plate under the pointer.
    if (hung.current && tab.current) hung.current.pressed = tab.current.worldToLocal(inTab.copy(e.point)).x
    const wasRaised = followLayerDrag(down, layerId, e.point, wasHeld)
    const wasMoved = followLayerMove(down, layerId, e.point, wasHeld)
    // A hold has made the layer the active one already, and letting go of it is no click.
    whenClicked(down, () => {
      if (!wasHeld() && !wasRaised() && !wasMoved()) showAndActivate(layerId)
    })
  }

  return (
    <group ref={tab} name="sheet-tab" userData={{ layerId, width, height: HEIGHT }} position={[rect.minX, 0, rect.maxZ + HEIGHT + column.down]} rotation-x={-Math.PI / 2}>
      <mesh geometry={geometry} raycast={noRaycast} renderOrder={renderOrder}>
        <meshBasicMaterial ref={plate} color={hovered ? hoverFill : fill} transparent depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
      {font === null ? (
        // A name the label font cannot draw (an arrow, Hebrew, Chinese) is painted with the system's fonts, as the
        // shapes' names are: the text renderer would fetch a font for it from a public server, and where it cannot,
        // the tab would show no name again.
        <group ref={paintedName} position={[PAD, HEIGHT / 2, 0.15]}>
          <SystemText text={laid} fontSize={FONT_SIZE} bold italic={false} color={textColor} opacity={1} maxWidth={ONE_LINE} anchorX="left" anchorY="middle" pickable={false} onSync={measured} />
        </group>
      ) : (
        <Text
          ref={text}
          font={font}
          fontSize={FONT_SIZE}
          color={textColor}
          anchorX="left"
          anchorY="middle"
          position={[PAD, HEIGHT / 2, 0.15]}
          raycast={noRaycast}
          renderOrder={renderOrder + 1}
          onSync={measured}
        >
          {laid}
        </Text>
      )}
      {/* The pin of the cut, at the end of the plate: there while this layer is held or the cut is pinned at it. */}
      <TabPin layerId={layerId} at={[width, HEIGHT / 2, 0]} />
      {/* The eye beside it: one click hides the layer or shows it. Always there on the tab of a hidden layer. */}
      <TabEye layerId={layerId} at={[width, HEIGHT / 2, 0]} pointed={hovered} />
      {/* The tick of a ticked layer, between the name and its eye. */}
      <TabTick layerId={layerId} at={[width, HEIGHT / 2, 0]} />
      {/* Under the lowest name of a column that leaves names out: how many more layers it holds. */}
      {column.more !== undefined && <MoreNames ref={more} layerId={layerId} count={column.more} showing={showing} renderOrder={renderOrder} />}
      {/* Stopping the hover keeps shapes behind the tab from lighting up for a press that the tab would take. */}
      <group
        ref={sensor}
        raycast={hitTest}
        onPointerDown={press}
        onPointerOver={(e) => {
          e.stopPropagation()
          setHovered(true)
        }}
        onPointerOut={() => setHovered(false)}
      />
    </group>
  )
}

/** The tab on the stage: all of it comes with its name, so no plate stands without one (WordsWhenRead.tsx). A painted name waits for no font. A new name is a new tab: nothing that was counted for the old one stays. */
export function NameTab(props: NameTabProps) {
  const label = tabLabel(displayText(props.name))
  const font = needsSystemFont(label) ? null : labelFont(true, false)
  return (
    <WordsWhenRead font={font} asksAtOnce>
      <Tab key={label} {...props} label={label} font={font} />
    </WordsWhenRead>
  )
}
