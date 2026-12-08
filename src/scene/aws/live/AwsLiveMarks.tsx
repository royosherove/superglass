import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useState } from 'react'
import { BoxGeometry, DoubleSide, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Quaternion, RingGeometry, Vector3 } from 'three'
import type { Camera } from 'three'
import type { LivePlate, LiveRing, LiveUndrawn } from '../../../aws/live/store'
import { saySmall, useAwsLive } from '../../../aws/live/store'
import { whyLine } from '../../../aws/live/words'
import { getRoutes } from '../../../geometry/routing'
import type { ArchDocument, ID, Vec3 } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { invalidate } from '../../bridge'
import { beginPaint, createPlate, loadPlateFonts, plateFont, plateFontsReady } from '../../factory/plate'
import type { Plate } from '../../factory/plate'
import { useGraphicsEpoch } from '../../stageSurface'
import { DASH, dashCentres, FAILED_INK, LIT_INK, LIVE_ORDER, MARK_NAMES, PLATE, plateEnds, plateInk, plateMoves, plateScale, plateWidth, ringOf, ROOM_READS, roomScale, undrawnEnds, WHY_FROM_ZOOM } from './markRules'
import type { PlateEnd } from './markRules'

/**
 * The marks of live events from AWS on the stage (docs/live-aws.md, "Routing"), with a run on the stage or
 * without one: on the connector a hop was played on, a plate at its middle that says how long the hop really
 * took, red with "failed" and the stream's own words where it failed; round a shape at which something failed, a red ring; between two
 * shapes that no connector joins, a dashed lit line. Each stays six seconds (the store takes it off) and
 * nothing of it is written to the drawing. The glow of the connector and the pulse of the shapes are the
 * stage's own look of a live event: nothing is lit a second time here.
 *
 * Part of the scene, so a picture has them; they take no pointer. Nothing is in the scene while nothing came.
 */
export function AwsLiveMarks() {
  const plates = useAwsLive((s) => s.plates)
  const rings = useAwsLive((s) => s.rings)
  const undrawn = useAwsLive((s) => s.undrawn)
  const doc = useDoc((s) => s.doc)
  // One more frame when a mark comes and when it goes: the stage rests otherwise.
  useEffect(invalidate, [plates, rings, undrawn])
  const presenting = useUI((s) => s.presenting)
  const standing = useMemo<Standing>(() => new Map(), [])
  // Before each frame is drawn: the plates are sized to the window and to the drawing as it is seen now, and give way.
  useFrame(({ camera, size }) => placePlates(plates.flatMap(({ connector }) => standing.get(connector) ?? []), camera, size, roomScale(window.innerHeight, presenting)))
  return (
    <group>
      {undrawn.map((hop) => (
        <UndrawnHop key={`${hop.from}>${hop.target}`} hop={hop} doc={doc} />
      ))}
      {rings.map((ring) => (
        <FailedRing key={ring.shape} ring={ring} doc={doc} />
      ))}
      {plates.map((plate) => (
        <ConnectorPlate key={plate.connector} plate={plate} doc={doc} standing={standing} />
      ))}
    </group>
  )
}

function noRaycast(): void {
  /* read, not pressed: the pointer goes through to the drawing */
}

/** A plate as it was painted, in pixels: its size, and how high its digits are. */
interface Painted {
  width: number
  height: number
  digits: number
}

/** A plate that stands on the stage, as it was painted, with the two shapes of its connector. */
interface Stands extends Painted {
  plate: Plate
  ends: readonly PlateEnd[]
}

/** The plates that stand, by their connector. */
type Standing = Map<ID, Stands>

const at = new Vector3()
const beside = new Vector3()
const shape = new Vector3()

/**
 * Sizes the plates to the room and to the drawing as the camera sees it, and moves apart those that would lie on
 * each other or on a shape of their own connector (./markRules.ts). Oldest first. Says how high each plate's digits
 * stand on the screen to whoever reads the scene, and to the store whether one is smaller than a room reads.
 */
function placePlates(stands: readonly Stands[], camera: Camera, stage: { width: number; height: number }, room: number): void {
  const onStage = (point: Vector3): { x: number; y: number } => ({ x: ((point.x + 1) / 2) * stage.width, y: ((point.y + 1) / 2) * stage.height })
  const placed = stands.map(({ plate, width, height, ends }) => {
    const world = plate.mesh.matrixWorld
    // The anchor on the screen, and a point one unit of the diagram to its right there: how many pixels a unit takes.
    at.copy(plate.uniforms.anchor.value).applyMatrix4(world)
    const unit = beside.setFromMatrixColumn(world, 0).length()
    beside.setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(unit).add(at).project(camera)
    at.project(camera)
    const pixelsAUnit = (Math.abs(beside.x - at.x) / 2) * stage.width
    const scale = plateScale(pixelsAUnit, room)
    const clearOf = ends.map(({ at: top, half }) => ({ ...onStage(shape.set(top.x, top.y, top.z).applyMatrix4(world).project(camera)), width: 2 * half * pixelsAUnit, height: 2 * half * pixelsAUnit }))
    return { scale, box: { ...onStage(at), width: width * scale, height: height * scale, clearOf } }
  })
  const moves = plateMoves(placed.map(({ box }) => box))
  stands.forEach(({ plate, digits }, index) => {
    const { scale, box } = placed[index]
    plate.uniforms.size.value.set(box.width, box.height)
    plate.uniforms.shiftPixels.value.set(0, moves[index])
    plate.mesh.userData.digits = digits * scale
  })
  saySmall(stands.some(({ digits }, index) => digits * placed[index].scale < ROOM_READS))
}

/**
 * Paints the words of a plate on its pill, a failure's own words in a second line under them, and says both to
 * whoever reads the scene. Null where it could not be painted.
 */
function paintPlate(plate: Plate, connector: ID, words: string, failed: boolean, why: string): Painted | null {
  plate.mesh.name = MARK_NAMES.plate(connector)
  plate.mesh.userData.words = words
  plate.mesh.userData.why = why
  const font = plateFont(600, PLATE.font)
  const whyFont = plateFont(500, PLATE.why.font)
  const measure = plate.canvas.getContext('2d')
  if (!measure) return null
  measure.font = whyFont
  const whyWide = why === '' ? 0 : measure.measureText(why).width
  measure.font = font
  const width = plateWidth(Math.max(measure.measureText(words).width, whyWide))
  // From its top to its foot, whichever line the context measures from (it keeps the one it last painted with).
  const zero = measure.measureText('0')
  const digits = zero.actualBoundingBoxAscent + zero.actualBoundingBoxDescent
  const height = PLATE.height + (why === '' ? 0 : PLATE.why.height)
  const context = beginPaint(plate, width, height, 2)
  if (!context) return null
  const ink = plateInk(failed)
  context.beginPath()
  context.roundRect(PLATE.rim / 2, PLATE.rim / 2, width - PLATE.rim, height - PLATE.rim, PLATE.radius)
  context.fillStyle = ink.fill
  context.fill()
  context.lineWidth = PLATE.rim
  context.strokeStyle = ink.rim
  context.stroke()
  context.font = font
  context.fillStyle = ink.words
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(words, width / 2, PLATE.height / 2 + 1)
  if (why !== '') {
    context.font = whyFont
    context.fillText(why, width / 2, PLATE.height + PLATE.why.height / 2 - 4)
  }
  return { width, height, digits }
}

/** True once the label font can be painted: plates are painted again then. */
function usePlateFonts(): boolean {
  const [ready, setReady] = useState(plateFontsReady)
  useEffect(() => {
    let alive = true
    void loadPlateFonts().then(() => alive && setReady(true))
    return () => {
      alive = false
    }
  }, [])
  return ready
}

/** The plate at the middle of its connector, over everything that stands in front of it. */
function ConnectorPlate({ plate: { connector, words, failed, why }, doc, standing }: { plate: LivePlate; doc: ArchDocument; standing: Standing }) {
  // A failure's own words stand under its time where the drawing is large enough for a plate of two lines.
  const said = useUI((s) => (s.zoomPercent >= WHY_FROM_ZOOM ? whyLine(why) : ''))
  const ends = useMemo(() => plateEnds(doc, connector), [doc, connector])
  // Painted again when the graphics have come back and when the label font has come.
  const graphics = useGraphicsEpoch()
  const fonts = usePlateFonts()
  const plate = useMemo(() => createPlate({ order: LIVE_ORDER, depthTest: false }), [])
  useEffect(
    () => () => {
      standing.delete(connector)
      plate.dispose()
    },
    [plate, connector, standing],
  )
  const middle = getRoutes(doc).get(connector)?.pointAt(0.5)
  const [x, y, z] = middle === undefined ? [null, null, null] : [middle.x, middle.y, middle.z]
  useEffect(() => {
    const painted = x === null || words === '' ? null : paintPlate(plate, connector, words, failed, said)
    if (x === null || painted === null) {
      standing.delete(connector)
      return plate.hide()
    }
    plate.uniforms.anchor.value.set(x, y, z)
    standing.set(connector, { ...painted, plate, ends })
    plate.show()
    invalidate()
  }, [plate, connector, words, failed, said, ends, fonts, graphics, x, y, z, standing])
  return <primitive object={plate.mesh} />
}

/** The south of the drawing in the ring's own frame, which lies flat: where the ring is open. */
const SOUTH = (3 * Math.PI) / 2

/** The red ring round a shape at which something failed, open where the shape's name stands. */
function FailedRing({ ring, doc }: { ring: LiveRing; doc: ArchDocument }) {
  const node = doc.nodes[ring.shape]
  const { at, inner, outer, open } = node === undefined ? { at: null, inner: 0, outer: 0, open: 0 } : ringOf(doc, node)
  const [x, y, z] = at === null ? [null, null, null] : [at.x, at.y, at.z]
  const mesh = useMemo(() => {
    if (x === null) return null
    const made = new Mesh(new RingGeometry(inner, outer, 64, 1, SOUTH + open / 2, 2 * Math.PI - open), new MeshBasicMaterial({ color: FAILED_INK, side: DoubleSide, transparent: true, depthTest: false }))
    made.rotation.x = -Math.PI / 2
    made.position.set(x, y, z)
    made.name = MARK_NAMES.ring(ring.shape)
    made.renderOrder = LIVE_ORDER
    made.raycast = noRaycast
    return made
  }, [ring.shape, x, y, z, inner, outer, open])
  useEffect(() => () => disposeOf(mesh), [mesh])
  return mesh === null ? null : <primitive object={mesh} />
}

const ALONG_X = new Vector3(1, 0, 0)
const WHOLE = new Vector3(1, 1, 1)
const toVector = (point: Vec3): Vector3 => new Vector3(point.x, point.y, point.z)

/** The dashed lit line of a hop that no connector carries: dashes as wide as a connector, from the one shape to the other. */
function UndrawnHop({ hop, doc }: { hop: LiveUndrawn; doc: ArchDocument }) {
  const ends = undrawnEnds(doc, hop.from, hop.target)
  // The two ends as one text: the dashes are made anew only when an end has moved.
  const where = ends === null ? null : JSON.stringify(ends)
  const dashes = useMemo(() => {
    if (where === null) return null
    const [from, to] = JSON.parse(where) as [Vec3, Vec3]
    const centres = dashCentres([from, to])
    const made = new InstancedMesh(new BoxGeometry(DASH.long, DASH.wide, DASH.wide), new MeshBasicMaterial({ color: hop.failed ? FAILED_INK : LIT_INK, transparent: true, depthTest: false }), centres.length)
    const turned = new Quaternion().setFromUnitVectors(ALONG_X, toVector(to).sub(toVector(from)).normalize())
    centres.forEach((centre, index) => made.setMatrixAt(index, new Matrix4().compose(toVector(centre), turned, WHOLE)))
    made.frustumCulled = false
    made.name = MARK_NAMES.undrawn(hop.from, hop.target)
    made.renderOrder = LIVE_ORDER
    made.raycast = noRaycast
    return made
  }, [hop.from, hop.target, hop.failed, where])
  useEffect(() => () => disposeOf(dashes), [dashes])
  return dashes === null ? null : <primitive object={dashes} />
}

function disposeOf(drawn: Mesh | null): void {
  drawn?.geometry.dispose()
  const material = drawn?.material
  if (material !== undefined && !Array.isArray(material)) material.dispose()
}
