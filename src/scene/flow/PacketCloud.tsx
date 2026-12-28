import { useFrame } from '@react-three/fiber'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { Vector3 } from 'three'
import type { Camera, OrthographicCamera, PerspectiveCamera } from 'three'
import type { RoutedEdge } from '../../geometry/routeTypes'
import { backgroundOf } from '../../model/backgroundOf'
import { isDark } from '../../model/colors'
import type { ArchDocument, Color, ID } from '../../model/types'
import { colourShown, shownOnStage, someShownAlone } from '../../sim/shownAlone'
import type { ShownAlone } from '../../sim/shownAlone'
import { flowEngine, reportPacketsNotShown, reportUnseenPackets } from '../../sim/simStore'
import { usePartOnStage } from '../../store/shapeOnStage'
import { drawnRoutes } from '../handles/carried'
import { diagramAsDrawn } from '../stage/drawn'
import { prefersReducedMotion } from '../stage/sheets/pulse'
import { createConnectorFades, createLayerWatch, unseenDwelling, watchLayers } from './layerFade'
import { linearColor, packetCapacity, writePackets } from './packetBuffers'
import type { PacketLook, PacketView } from './packetBuffers'
import { createPacketMeshes } from './packetMeshes'

/**
 * Every packet on every connector, drawn in two draw calls (see `packetMeshes.ts`).
 * The buffers are rewritten in `useFrame`, and only on frames where the packets, their routes, their look, the
 * layers they are on or the camera actually changed: a paused flow under a still camera costs nothing here.
 */
export function PacketCloud() {
  // Room for the cap, and for whatever is still alive right after the cap has been lowered.
  const capacity = usePartOnStage((drawn) => packetCapacity(Math.max(drawn.settings.sim.maxPackets, flowEngine.packets.length)))
  // A higher cap needs bigger buffers: start over with new meshes rather than grow them in place.
  return <PacketMeshes key={capacity} capacity={capacity} />
}

const NO_ROUTES: ReadonlyMap<ID, RoutedEdge> = new Map()

function routesOf(doc: ArchDocument): ReadonlyMap<ID, RoutedEdge> {
  try {
    return drawnRoutes(doc)
  } catch {
    // The flow already reported this (see sim/runtime.ts); here it only means there is nothing to ride.
    return NO_ROUTES
  }
}

interface Drawn {
  revision: number
  routes: ReadonlyMap<ID, RoutedEdge> | null
  background: string
  /** The camera the buffers were written for: position, viewing direction, lens, projection. */
  camera: Float64Array
  /** Which colours were shown alone when the buffers were written. */
  alone: ShownAlone
}

type Triple = [number, number, number]

/** The look the buffers are written with, with the parts that change every frame left writable. */
interface Scratch extends PacketLook {
  view: PacketView & { eye: Triple; forward: Triple }
}

function emptyScratch(): Scratch {
  return {
    dark: true,
    background: [0, 0, 0],
    fade: null,
    view: { flat: false, lens: 1, eye: [0, 0, 0], forward: [0, 0, -1], plan: 0 },
  }
}

const forward = new Vector3()
const pose = new Float64Array(8)
/** Scratch: how many packets each shape holds, asked of the engine on frames where some layer is out of view. */
const dwelling = new Map<ID, number>()

/**
 * How far down a parallel camera has to look (the Y of its viewing direction, negated) before packets start
 * to be placed by plan distance, and from where they fully are: the flat view and the Top view looking
 * straight down are at 1, and the tilt between the two views passes through the range, so nothing jumps.
 */
const PLAN_FROM = 0.94
const PLAN_FULL = 0.999

function planShare(flat: boolean, forwardY: number): number {
  if (!flat) return 0
  const t = (-forwardY - PLAN_FROM) / (PLAN_FULL - PLAN_FROM)
  return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)
}

/**
 * Seconds the placement takes to go all the way from one kind to the other. The stage swaps its lens for the
 * parallel camera in a single frame at the start or the end of the tilt between the two views; followed at
 * this pace, packets glide to their new places instead of jumping there with the swap.
 */
const PLAN_GLIDE = 0.35

/** `from` moved towards `to` by as much as `seconds` allow. */
function follow(from: number, to: number, seconds: number): number {
  const step = Math.max(0, seconds) / PLAN_GLIDE
  return to > from ? Math.min(to, from + step) : Math.max(to, from - step)
}

/**
 * Reads the camera into `view` (packets grow to stay visible from far away, so they depend on it) and returns
 * true when it differs from the one the buffers were last written for.
 */
function readCamera(camera: Camera, viewportHeight: number, view: Scratch['view'], last: Float64Array): boolean {
  const flat = (camera as OrthographicCamera).isOrthographicCamera === true
  const zoom = (camera as PerspectiveCamera).zoom
  const span = flat
    ? (camera as OrthographicCamera).top - (camera as OrthographicCamera).bottom
    : 2 * Math.tan(((camera as PerspectiveCamera).fov * Math.PI) / 360)
  camera.getWorldDirection(forward)
  pose[0] = camera.position.x
  pose[1] = camera.position.y
  pose[2] = camera.position.z
  pose[3] = forward.x
  pose[4] = forward.y
  pose[5] = forward.z
  pose[6] = (viewportHeight * zoom) / span
  pose[7] = flat ? 1 : 0
  let moved = false
  for (let i = 0; i < pose.length; i++) {
    if (pose[i] !== last[i]) moved = true
    last[i] = pose[i]
  }
  view.flat = flat
  view.lens = pose[6]
  for (let i = 0; i < 3; i++) {
    view.eye[i] = pose[i]
    view.forward[i] = pose[3 + i]
  }
  return moved
}

function PacketMeshes({ capacity }: { capacity: number }) {
  const meshes = useMemo(() => createPacketMeshes(capacity), [capacity])
  useEffect(() => () => meshes.dispose(), [meshes])

  const drawn = useRef<Drawn>({ revision: -1, routes: null, background: '', camera: new Float64Array(8), alone: shownOnStage() })
  // Asked once for each packet in view while some colours are shown alone. Made once: a frame makes nothing new for it.
  const shows = useCallback((carried: Color | null) => colourShown(carried, drawn.current.alone), [])
  // Scratch, filled in afresh on every frame that rewrites the buffers.
  const scratch = useRef(emptyScratch())
  // How far the placement of packets has got on its way to what the camera asks for (see `planShare`).
  const plan = useRef(-1)
  // Which layers are in focus and how far each has faded under a diving camera: packets follow their connector.
  const layers = useRef(createLayerWatch())
  const fades = useMemo(() => createConnectorFades(), [])

  // Runs after the flow has been advanced (priority -2) and before the shapes read their pulses (0).
  useFrame(({ camera, size, invalidate }, delta) => {
    const doc = diagramAsDrawn()
    const packets = flowEngine.packets
    const routes = packets.length > 0 ? routesOf(doc) : NO_ROUTES
    const background = backgroundOf(doc)
    const last = drawn.current
    const look = scratch.current
    const alone = shownOnStage()
    const moved = readCamera(camera, size.height, look.view, last.camera)
    // By plan or by true distance: wherever the camera wants it, reached at a glide while there is anything
    // to glide (with nothing on the connectors, or on the very first frame, it is simply there).
    const wanted = planShare(look.view.flat, look.view.forward[1])
    const before = plan.current
    plan.current = before < 0 || packets.length === 0 ? wanted : follow(before, wanted, Math.min(delta, 0.1))
    look.view.plan = plan.current
    const gliding = plan.current !== before
    if (plan.current !== wanted) invalidate()
    // The layers matter to every packet alive: to how the ones on connectors are drawn, and to whether the
    // ones dwelling in shapes count as out of view.
    const faded = flowEngine.inFlight > 0 && watchLayers(doc, layers.current)
    // A fading layer moves on a little with every frame, and whoever moves it may run after this: ask for one
    // more frame, so the buffers never rest on a value that was still on its way.
    if (faded) invalidate()
    if (
      // With nothing on the connectors the camera makes no difference.
      (packets.length === 0 || (!moved && !gliding)) &&
      !faded &&
      last.revision === flowEngine.revision &&
      // A press on the list of colours is drawn in the next frame, also while the run is paused.
      last.alone === alone &&
      last.routes === routes &&
      last.background === background
    ) {
      return
    }
    if (last.background !== background) {
      look.dark = isDark(background)
      look.background = linearColor(background)
    }
    fades.begin(doc)
    look.fade = layers.current.plain ? null : fades.read
    last.revision = flowEngine.revision
    last.alone = alone
    look.shows = someShownAlone(alone) ? shows : undefined
    look.still = prefersReducedMotion()
    last.routes = routes
    last.background = background
    const counts = writePackets(packets, routes, flowEngine.topology, look, meshes.buffers)
    meshes.show(counts)
    // The flow bar says how many packets are where nothing is drawn, so it never counts what cannot be seen
    // as if it could: the ones left out just now, and the ones dwelling in shapes on the same layers.
    const inShapes = look.fade ? unseenDwelling(doc, flowEngine.dwelling(dwelling)) : 0
    reportUnseenPackets(counts.unseen + inShapes)
    reportPacketsNotShown(counts.notShown ?? 0)
  }, -1)

  return (
    <>
      <primitive object={meshes.spheres} />
      <primitive object={meshes.glow} />
    </>
  )
}
