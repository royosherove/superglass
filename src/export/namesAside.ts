import * as THREE from 'three'
import { exactRoutes } from '../geometry/routing'
import { linesPass } from '../model/crossed'
import { footprintCorners, nodeBaseY, nodeStandingTopY } from '../model/geometry'
import { visibleEdges, visibleNodes } from '../model/layers'
import type { ArchDocument, ID } from '../model/types'
import { textBoxesOf } from '../scene/factory/stageText'
import { convexHull } from '../scene/interaction/marquee'
import { nameOnStage } from '../scene/nodes/labelLayout'
import type { NameWay } from '../scene/stage/sheets/namePlate'
import { TAB } from '../scene/stage/sheets/tabSlide'

/**
 * The names of the layers in a picture of the whole diagram in 3D. On the stage a person turns the view until a
 * name is clear; a picture cannot be turned. So a name that lies on a shape, on a line or on another name goes along
 * the edge of its own sheet to the first place that is clear, and where the edge has none it is drawn smaller, down
 * to the usual size of a layer's name in the drawing. A name that is too small to be read in the picture is drawn larger where there is
 * room for that. A name that is clear and can be read stays as the stage has it.
 */

export interface Pt {
  x: number
  y: number
}

/** What a name keeps off, in pixels of the picture at the stage's scale: what is seen of each shape and each other name as a convex outline, and each line as its corners. */
export interface Taken {
  outlines: readonly (readonly Pt[])[]
  lines: readonly (readonly Pt[])[]
}

/** The height of letters, in those pixels, under which a name is drawn larger where there is room. */
export const READABLE = 11
/** How far a name keeps from what it keeps off, in the same pixels. */
const CLEAR = 3
/** How much smaller each further try is, and how many places along an edge are tried at the most. */
const SMALLER = 0.8
const MOST_PLACES = 32

/** Whether a line that stands square to a side of `a` parts the two outlines. */
function parted(a: readonly Pt[], b: readonly Pt[]): boolean {
  return a.some((from, at) => {
    const to = a[(at + 1) % a.length]
    const across = { x: from.y - to.y, y: to.x - from.x }
    const long = Math.hypot(across.x, across.y)
    if (long < 1e-9) return false
    let [leastA, mostA, leastB, mostB] = [Infinity, -Infinity, Infinity, -Infinity]
    for (const { x, y } of a) {
      const far = (x * across.x + y * across.y) / long
      leastA = Math.min(leastA, far)
      mostA = Math.max(mostA, far)
    }
    for (const { x, y } of b) {
      const far = (x * across.x + y * across.y) / long
      leastB = Math.min(leastB, far)
      mostB = Math.max(mostB, far)
    }
    return leastA > mostB + CLEAR || leastB > mostA + CLEAR
  })
}

/** Whether two convex outlines lie on each other or nearer than a name keeps. One of two points is a piece of a line. */
export const touches = (a: readonly Pt[], b: readonly Pt[]): boolean => !parted(a, b) && !parted(b, a)

/** Whether a plate is whole in a frame of that size and keeps off all that is taken. */
export function isClear(plate: readonly Pt[], frame: { width: number; height: number }, taken: Taken): boolean {
  if (plate.some(({ x, y }) => x < 0 || y < 0 || x > frame.width || y > frame.height)) return false
  if (taken.outlines.some((outline) => touches(plate, outline))) return false
  return !taken.lines.some((line) => line.some((to, at) => at > 0 && touches(plate, [line[at - 1], to])))
}

/** A place that a name may take: how far along the rest of its edge, 0 to 1, and how many times as large as it is now. */
export interface NamePlace {
  along: number
  times: number
}

/**
 * The first place that is clear, the largest size first: `most` times as large as the name is now, then smaller
 * down to `least`; each size at `places` even steps along the edge. Where none is clear the name stays at its
 * place, as small as it may be.
 */
export function clearPlace(plateAt: (place: NamePlace) => readonly Pt[] | null, sizes: { most: number; least: number }, places: number, clear: (plate: readonly Pt[]) => boolean): NamePlace {
  const least = Math.min(sizes.least, sizes.most)
  for (let times = sizes.most; ; times = Math.max(least, times * SMALLER)) {
    for (let step = 0; step <= places; step++) {
      const place = { along: places > 0 ? step / places : 0, times }
      const plate = plateAt(place)
      if (plate && clear(plate)) return place
    }
    if (times <= least) return { along: 0, times: least }
  }
}

/** What the names of the layers keep off in a picture: the shapes that stand in it, the names of shapes as the stage laid them, and the lines. A zone is a ground that things lie on. */
function takenIn(doc: ArchDocument, absent: ReadonlySet<ID>, onPage: (x: number, y: number, z: number) => Pt | null, fromStage: (at: Pt) => Pt): Taken {
  const outlines: Pt[][] = []
  const outline = (corners: readonly { x: number; y: number; z: number }[]): void => {
    const seen = corners.map(({ x, y, z }) => onPage(x, y, z))
    if (seen.every((at) => at !== null)) outlines.push(convexHull(seen as Pt[]))
  }
  for (const node of visibleNodes(doc)) {
    if (linesPass(node) || absent.has(node.layerId)) continue
    const [base, top] = [nodeBaseY(doc, node), nodeStandingTopY(doc, node)]
    outline(footprintCorners(node).flatMap(({ x, z }) => [{ x, y: base, z }, { x, y: top, z }]))
    const lying = nameOnStage(node)
    if (lying) outline(lying.corners.map(({ x, z }) => ({ x, y: base, z })))
  }
  for (const { x, y, width, height } of textBoxesOf('names')) {
    outlines.push([{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }].map(fromStage))
  }
  const routes = exactRoutes(doc)
  const lines = visibleEdges(doc).flatMap((edge) => {
    const run = routes.get(edge.id)?.points.map(({ x, y, z }) => onPage(x, y, z))
    return run?.every((at) => at !== null) ? [run as Pt[]] : []
  })
  return { outlines, lines }
}

const seen = new THREE.Vector3()

/**
 * Lays the names of the layers of a scene for the picture that `camera` takes, and answers how to put them back.
 * `stage` is the size of the stage in pixels, `unframed` the projection that the stage's own camera has: the names
 * of the shapes were laid with it.
 */
export function layNamesAside(scene: THREE.Object3D, camera: THREE.Camera, stage: { width: number; height: number }, unframed: THREE.Matrix4, doc: ArchDocument, absent: ReadonlySet<ID>): () => void {
  const names: { name: THREE.Object3D; way: NameWay }[] = []
  scene.traverseVisible((object) => {
    const way = object.name === 'sheet-tab' ? (object.userData.way as NameWay | undefined) : undefined
    if (way) names.push({ name: object, way })
  })
  if (names.length === 0) return () => {}
  const onPage = (x: number, y: number, z: number): Pt | null => {
    seen.set(x, y, z).applyMatrix4(camera.matrixWorldInverse)
    if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera && seen.z > -1e-3) return null
    seen.applyMatrix4(camera.projectionMatrix)
    return { x: (seen.x * 0.5 + 0.5) * stage.width, y: (0.5 - seen.y * 0.5) * stage.height }
  }
  // The frame of a picture scales and shifts what the stage shows, and nothing else: one point seen both ways says by how much.
  const [across, down] = [camera.projectionMatrix.elements[0] / unframed.elements[0], camera.projectionMatrix.elements[5] / unframed.elements[5]]
  const framed = seen.set(0, 0, -1).applyMatrix4(camera.projectionMatrix).clone()
  const plain = seen.set(0, 0, -1).applyMatrix4(unframed).clone()
  const [right, up] = [framed.x - plain.x * across, framed.y - plain.y * down]
  const fromStage = ({ x, y }: Pt): Pt => {
    const [atX, atY] = [((x / stage.width) * 2 - 1) * across + right, (1 - (y / stage.height) * 2) * down + up]
    return { x: (atX * 0.5 + 0.5) * stage.width, y: (0.5 - atY * 0.5) * stage.height }
  }
  /** The four corners of a name as the picture has them, for a position and a size. */
  const plateOf = (name: THREE.Object3D): Pt[] | null => {
    const { width, height } = name.userData as { width: number; height: number }
    const corners = [[0, 0], [width, 0], [width, height], [0, height]].map(([x, y]) => {
      const { x: atX, y: atY, z: atZ } = seen.set(x, y, 0).applyMatrix4(name.matrixWorld)
      return onPage(atX, atY, atZ)
    })
    return corners.every((at) => at !== null) ? (corners as Pt[]) : null
  }
  const taken = takenIn(doc, absent, onPage, fromStage)
  const plates = names.map(({ name }) => plateOf(name))
  const back: (() => void)[] = []
  names.forEach(({ name, way }, index) => {
    const plate = plates[index]
    if (!plate) return
    const [position, scale] = [name.position.clone(), name.scale.x]
    const letters = (Math.hypot(plate[3].x - plate[0].x, plate[3].y - plate[0].y) * TAB.fontSize) / TAB.height
    const sizes = { most: Math.max(1, READABLE / Math.max(letters, 1e-6)), least: Math.min(way.own, 1) / scale }
    const off = { ...taken, outlines: [...taken.outlines, ...plates.filter((other, at): other is Pt[] => other !== null && at !== index)] }
    const at = ({ along, times }: NamePlace): Pt[] | null => {
      name.position.set(way.x + way.edgeX * along + (position.x - way.x) * times, position.y * times, way.z + way.edgeZ * along + (position.z - way.z) * times)
      name.scale.setScalar(scale * times)
      name.updateMatrixWorld()
      return plateOf(name)
    }
    const [from, to] = [at({ along: 0, times: 1 }), at({ along: 1, times: 1 })]
    // Each step along the edge is half as wide as the name.
    const wide = Math.hypot(plate[1].x - plate[0].x, plate[1].y - plate[0].y)
    const places = from && to ? Math.min(MOST_PLACES, Math.ceil(Math.hypot(to[0].x - from[0].x, to[0].y - from[0].y) / Math.max(wide / 2, 1))) : 0
    const place = clearPlace(at, sizes, places, (one) => isClear(one, stage, off))
    if (place.along === 0 && place.times === 1) {
      name.position.copy(position)
      name.scale.setScalar(scale)
      name.updateMatrixWorld()
      return
    }
    plates[index] = at(place)
    back.push(() => {
      name.position.copy(position)
      name.scale.setScalar(scale)
      name.updateMatrixWorld()
    })
  })
  return () => {
    for (const undo of back) undo()
  }
}
