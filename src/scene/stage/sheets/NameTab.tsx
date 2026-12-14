import { Text } from '@react-three/drei'
import { useFrame, useStore } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { RefObject } from 'react'
import * as THREE from 'three'
import type { Rect2 } from '../../../model/geometry'
import type { Color, ID } from '../../../model/types'
import { useUI } from '../../../store/uiStore'
import { labelFont } from '../../fonts'
import { interaction } from '../../interaction'
import { displayText, needsSystemFont } from '../../nodes/labelText'
import { followLabelView, isTurned, labelHeading, labelSide, lowView, textFacing } from '../../nodes/labelView'
import { SystemText } from '../../nodes/systemText'
import { WordsWhenRead } from '../../nodes/WordsWhenRead'
import { askHand } from '../handCursor'
import { stageView } from '../viewState'
import { followLayerPress } from './layerCut'
import { noRaycast } from './noRaycast'
import { TabEye } from './TabEye'
import { TabPin } from './TabPin'
import { showAndActivate, CLICK_SLOP, hitReach, noteMenuPress, onAnotherPlate, onTab, registerName, registerPlate, setTabUnderPointer, tabResponds } from './tabHit'
import { insetFrame, spanInside, TAB, tabLabel, tabSlide, roughTabWidth } from './tabSlide'
import type { ClipPoint } from './tabSlide'

const { fontSize: FONT_SIZE, height: HEIGHT, pad: PAD, radius: RADIUS, minTextPixels: MIN_TEXT_PIXELS, maxGrowth: MAX_GROWTH, maxLean: MAX_LEAN } = TAB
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
  /** The sheet, on the layer plane: the tab hangs from its near edge. */
  rect: Rect2
  /** Distance from the corner along that edge, in tab units (tabs of coplanar sheets queue up). */
  offset: number
  /** Length of the whole queue this tab is part of, in tab units: the queue slides along the edge as one. */
  run: number
  fill: Color
  /** The fill while the pointer is on the tab. */
  hoverFill: Color
  textColor: Color
  /** 0…1: how much of the sheet shows right now (set by the sheet every frame). */
  showing: RefObject<number>
  renderOrder: number
  /** Reports the tab's width once the text has been measured, so tabs of coplanar sheets can sit side by side. */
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
 * A plate in the XY plane, growing up from the origin. Its top edge lies along the edge of the sheet it hangs
 * from; the two corners away from the sheet are rounded.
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

const lineAlong = new THREE.Vector2()
const lineUp = new THREE.Vector2()

/** One step along the world vector (dx, dy, dz) from `at`, as a vector in screen pixels. */
function pixelStep(
  at: THREE.Vector3,
  dx: number,
  dy: number,
  dz: number,
  camera: THREE.Camera,
  width: number,
  height: number,
  out: THREE.Vector2,
): THREE.Vector2 {
  projected.copy(at).project(camera)
  stepped.set(at.x + dx, at.y + dy, at.z + dz).project(camera)
  return out.set(((stepped.x - projected.x) * width) / 2, ((stepped.y - projected.y) * height) / 2)
}

/** Screen pixels covered by one step along the world vector (dx, dy, dz) from `at`, as the camera sees it. */
function pixelsAlong(at: THREE.Vector3, dx: number, dy: number, dz: number, camera: THREE.Camera): number {
  projected.copy(at).project(camera)
  stepped.set(at.x + dx, at.y + dy, at.z + dz).project(camera)
  return Math.hypot(((stepped.x - projected.x) * stageView.width) / 2, ((stepped.y - projected.y) * stageView.height) / 2)
}

/**
 * The layer's name on a tab that hangs from the near edge of its sheet, like the tab of a folder, at the corner
 * to the reader's left: the south edge at the south-west corner as a diagram opens. There the sheets' edges step
 * down the screen one under the other with nothing standing in front of them, so every name can be read and is
 * plainly on its own sheet (at the far edge a lower sheet's tab lies among the shapes of the layers above it).
 * It lies flat on the layer plane and reads from the south, the way the diagram does.
 *
 * Seen from another side the name would run up the screen or be upside down, and the tab at a far edge: the whole
 * tab goes round the sheet with the camera, a quarter turn for each side, to the edge nearest the camera at the
 * corner to the reader's left (the east edge at the south-east corner, the north edge at the north-east one, the
 * west edge at the north-west one). It changes edges a little past a diagonal of the sheet (`labelSide`,
 * scene/nodes/labelView.ts), every name of a drawing in the same frame.
 *
 * Seen from near level or from below, a name that lies cannot be read: there the tab stands up at the south-west
 * corner, or at the north-east one once the names on the shapes turn (`isTurned` of the same file), its foot on
 * the edge of its sheet, and faces the camera, for as long as the names of shapes stand (`lowView`). The group is
 * the frame of the plate, lying or standing: x along the name, y across it.
 *
 * When its corner is out of the picture (zoomed in, panned away), the tab slides along its edge to where it
 * shows (tabSlide.ts): the name of a layer is there to read and to click for as long as that edge is in view.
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
 * other button asks for the layer's own menu (tabHit.ts, `noteMenuPress`). A hidden layer keeps its tab, on a
 * fainter plate and with its eye struck through (LayerSheet.tsx); a click on that name shows the layer again
 * (`showAndActivate`).
 */
function Tab({ layerId, label, font, rect, offset, run, fill, hoverFill, textColor, showing, renderOrder, onWidth }: NameTabProps & { label: string; font: string | null }) {
  const [textWidth, setTextWidth] = useState(() => roughTabWidth(label) - PAD * 2)
  const width = Math.ceil(textWidth) + PAD * 2
  const tab = useRef<THREE.Group>(null)
  const sensor = useRef<THREE.Group>(null)
  const plate = useRef<THREE.MeshBasicMaterial>(null)
  const text = useRef<TextMesh>(null)
  const paintedName = useRef<THREE.Group>(null)
  const store = useStore()
  const [hovered, setHovered] = useState(false)
  /** The camera is on the north side: a tab that stands has its foot at the north-east corner. Set in the frame callback, which places the tab. */
  const turned = useRef(false)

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
    // Whoever reads the view follows the camera first: the tab is right in the very frame the camera moved in.
    followLabelView(camera)
    // The flat view is never turned and nothing stands in it: it is the diagram as drawn.
    const spatial = stageView.flat < 0.5
    // The tab's text has its top to the north.
    const far = spatial && isTurned(textFacing(0, labelHeading()), turned.current)
    turned.current = far
    const standing = spatial && lowView()
    // Lying, the name reads from the side the camera is on: a quarter turn for each side round from the south.
    // Standing, the half turn only says which corner the foot is at.
    const quarter = standing ? (far ? 2 : 0) : spatial ? labelSide() : 0
    if (standing) {
      // Free toward the camera, as a title that stands is: the camera's own turn, less whatever turn its sheet has.
      camera.getWorldQuaternion(tab.current.quaternion)
      if (tab.current.parent) tab.current.quaternion.premultiply(tab.current.parent.getWorldQuaternion(sheetTurn).invert())
    } else {
      // So many quarter turns about the vertical: the next corner and the next edge round the sheet, the plate
      // hanging out from that edge, and the name left to right for whoever reads it from there.
      tab.current.rotation.set(-Math.PI / 2, 0, (quarter * Math.PI) / 2)
    }
    // The way the name runs along its edge, from the corner it hangs at; out of the sheet is (-alongZ, alongX).
    const alongX = [1, 0, -1, 0][quarter]
    const alongZ = [0, -1, 0, 1][quarter]
    const cornerX = alongX + alongZ > 0 ? rect.minX : rect.maxX
    const cornerZ = alongX - alongZ > 0 ? rect.maxZ : rect.minZ
    const length = alongX !== 0 ? rect.maxX - rect.minX : rect.maxZ - rect.minZ
    tab.current.updateWorldMatrix(true, false)
    const sheet = tab.current.parent?.matrixWorld ?? null
    // Tabs keep a little inside the stage; the edge of a picture is the frame its exporter chose.
    const frame = insetFrame(size.width, size.height, useUI.getState().exporting ? 0 : EDGE_ROOM)
    viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    toClip(cornerX, 0, cornerZ, sheet, edgeFrom)
    toClip(cornerX + alongX * length, 0, cornerZ + alongZ * length, sheet, edgeTo)
    // Measured where the edge comes into the picture (at the sheet's corner, as a rule): a point that stays put,
    // unlike the plate, which moves as it grows.
    const shows = spanInside(edgeFrom, edgeTo, frame)
    const shown = shows ? shows[0] * length : 0
    corner.set(cornerX + alongX * shown, 0, cornerZ + alongZ * shown)
    if (sheet) corner.applyMatrix4(sheet)
    // Screen pixels per world unit there: the zoom of a parallel camera, or what the lens makes of its depth.
    let pixels = camera.zoom
    if (camera instanceof THREE.PerspectiveCamera) {
      const depth = sight.copy(corner).sub(camera.position).dot(camera.getWorldDirection(ahead))
      pixels = size.height / (2 * Math.max(depth, 1e-3) * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2))
    }
    const facing = MIN_TEXT_PIXELS / (FONT_SIZE * Math.max(pixels, 1e-6))
    // What counts is how tall the text really is on screen: the distance between its baseline and the line
    // above it, which a flat tab seen at an angle shows foreshortened and sheared, and a standing one as it is.
    const m = tab.current.matrixWorld.elements
    const scale = Math.max(Math.hypot(m[0], m[1], m[2]), 1e-6)
    const acrossX = pixelStep(corner, m[0] / scale, m[1] / scale, m[2] / scale, camera, size.width, size.height, lineAlong)
    const acrossY = pixelStep(corner, m[4] / scale, m[5] / scale, m[6] / scale, camera, size.width, size.height, lineUp)
    const tall = Math.abs(acrossX.x * acrossY.y - acrossX.y * acrossY.x) / Math.max(Math.hypot(acrossX.x, acrossX.y), 1e-6)
    const upright = tall > 1e-6 ? MIN_TEXT_PIXELS / (FONT_SIZE * tall) : Infinity
    const growth = THREE.MathUtils.clamp(Math.min(upright, facing * MAX_LEAN), 1, MAX_GROWTH)
    tab.current.scale.setScalar(growth)
    // A plate that lies has its top edge along the sheet's edge, so its origin is a plate's height out from it.
    // One that stands has its foot on the edge, and its top a plate's height up the screen from there.
    const outX = cornerX - alongZ * HEIGHT * growth
    const outZ = cornerZ + alongX * HEIGHT * growth
    if (standing) {
      acrossPlate.set(0, HEIGHT * growth, 0).applyQuaternion(tab.current.quaternion)
      toClip(cornerX + acrossPlate.x, acrossPlate.y, cornerZ + acrossPlate.z, sheet, outerFrom)
      toClip(cornerX + alongX * length + acrossPlate.x, acrossPlate.y, cornerZ + acrossPlate.z, sheet, outerTo)
    } else {
      toClip(outX, 0, outZ, sheet, outerFrom)
      toClip(outX + alongX * length, 0, outZ + alongZ * length, sheet, outerTo)
    }
    const slide = tabSlide({
      edge: [edgeFrom, edgeTo],
      outer: [outerFrom, outerTo],
      length,
      run: Math.max(run, offset + width) * growth,
      frame,
    })
    if (standing) {
      // Tabs of one plane queue along the plate's own line: along the edge they would be one heap seen end-on.
      alongPlate.set(offset * growth, 0, 0).applyQuaternion(tab.current.quaternion)
      tab.current.position.set(cornerX + alongX * slide + alongPlate.x, alongPlate.y, cornerZ + alongPlate.z)
    } else {
      const from = slide + offset * growth
      tab.current.position.set(outX + alongX * from, 0, outZ + alongZ * from)
    }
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
   * The tab's own hit test, in place of a mesh to raycast against: where the pointer's ray meets the tab's
   * plane has to be on the plate, give or take a few screen pixels. Measured on screen because the plate lies
   * flat: from the usual viewpoint it is a sliver, and a sliver is hard to hit.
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
        const point = onPlane.clone()
        // Near the plate but not on it, while the pointer is on another tab's plate: that tab's press, not this one's.
        if (!onTab(x, y, width, HEIGHT, 0, 0) && onAnotherPlate(layerId, raycaster)) return
        hits.push({ distance, point, object: this })
      },
    [layerId, width],
  )

  /** The name's width, from whichever drew it. */
  const measured = useCallback((laidOut: Pick<TextMesh, 'textRenderInfo'>) => {
    const bounds = laidOut.textRenderInfo?.blockBounds
    if (bounds) setTextWidth((was) => (Math.abs(was - (bounds[2] - bounds[0])) > 0.5 ? bounds[2] - bounds[0] : was))
  }, [])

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
    // Held, the press shows only this layer and the ones beneath it; until then it is the click it always was.
    const wasHeld = followLayerPress(down, layerId)
    // The release is watched on the window rather than taken from the scene's click: the scene hands a click to
    // every object that was under the pointer when it went down, including a tab behind the shape that took it.
    const release = (up: PointerEvent) => {
      if (up.pointerId !== down.pointerId) return
      window.removeEventListener('pointerup', release, true)
      window.removeEventListener('pointercancel', release, true)
      const travelled = Math.hypot(up.clientX - down.clientX, up.clientY - down.clientY)
      // A hold has made the layer the active one already, and letting go of it is no click.
      if (up.type === 'pointerup' && travelled <= CLICK_SLOP && !wasHeld()) showAndActivate(layerId)
    }
    window.addEventListener('pointerup', release, true)
    window.addEventListener('pointercancel', release, true)
  }

  return (
    <group ref={tab} name="sheet-tab" userData={{ layerId, width, height: HEIGHT }} position={[rect.minX + offset, 0, rect.maxZ + HEIGHT]} rotation-x={-Math.PI / 2}>
      <mesh geometry={geometry} raycast={noRaycast} renderOrder={renderOrder}>
        <meshBasicMaterial ref={plate} color={hovered ? hoverFill : fill} transparent depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
      {font === null ? (
        // A name the label font cannot draw (an arrow, Hebrew, Chinese) is painted with the system's fonts, as the
        // shapes' names are: the text renderer would fetch a font for it from a public server, and where it cannot,
        // the tab would show no name again.
        <group ref={paintedName} position={[PAD, HEIGHT / 2, 0.15]}>
          <SystemText text={label} fontSize={FONT_SIZE} bold italic={false} color={textColor} opacity={1} maxWidth={ONE_LINE} anchorX="left" anchorY="middle" pickable={false} onSync={measured} />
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
          {label}
        </Text>
      )}
      {/* The pin of the cut, at the end of the plate: there while this layer is held or the cut is pinned at it. */}
      <TabPin layerId={layerId} at={[width, HEIGHT / 2, 0]} />
      {/* The eye beside it: one click hides the layer or shows it. Always there on the tab of a hidden layer. */}
      <TabEye layerId={layerId} at={[width, HEIGHT / 2, 0]} pointed={hovered} />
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

/** The tab on the stage: all of it comes with its name, so no plate stands without one (WordsWhenRead.tsx). A painted name waits for no font. */
export function NameTab(props: NameTabProps) {
  const label = tabLabel(displayText(props.name))
  const font = needsSystemFont(label) ? null : labelFont(true, false)
  return (
    <WordsWhenRead font={font} asksAtOnce>
      <Tab {...props} label={label} font={font} />
    </WordsWhenRead>
  )
}
