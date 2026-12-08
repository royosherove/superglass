import type { Page } from '@playwright/test'

/**
 * The connectors that reach an opened shape from outside, as the stage draws them inside it: read from the
 * scene, for the browser cases of the inside's links.
 */

/** How the stage names the connector it draws for a rim arrow: this, then the arrow's key. */
const LEAVING = 'edge:\u0000leaves:'

export interface Point {
  x: number
  y: number
}

/** One connector from outside, as the stage draws it inside. */
export interface Way {
  /** Its connector in the diagram above and the end of it at the opened shape: `<connector>.<end>`. */
  key: string
  /** What its plate says. */
  words: string
  /** Where its plate stands on the page. */
  name: { x: number; y: number; width: number; height: number }
  /** What the rim draws of its own beside the plate. */
  rim: { lines: number; heads: number }
  /**
   * What is drawn of the connector itself, the shape of the inside it stands at and the side of that shape its end
   * is on, its line on the page from its end at that shape to its faded end, and how strongly its line and each of
   * its heads is drawn (1: as a connector).
   */
  arrow: { lines: number; heads: number; at: string; side: 'n' | 'e' | 's' | 'w'; fromShape: Point[]; strengths: number[] } | null
}

export const ways = (page: Page): Promise<Way[]> =>
  page.evaluate((prefix) => {
    const { bridge, useDoc } = window.__arch3d
    const { doc } = useDoc.getState()
    const root = bridge.root!
    const camera = root.camera
    camera.updateMatrixWorld()
    const rect = root.gl.domElement.getBoundingClientRect()
    type World = { x: number; y: number; z: number }
    const onPage = (at: World) => {
      const v = camera.position.clone().set(at.x, at.y, at.z).project(camera)
      return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
    }
    /** The shape whose outline is nearest a point of the drawing, by its name, and the side of it the point is on. */
    const shapeAt = (at: World): { name: string; side: 'n' | 'e' | 's' | 'w' } => {
      let found: { name: string; side: 'n' | 'e' | 's' | 'w' } = { name: '', side: 'w' }
      let least = Infinity
      for (const node of Object.values(doc.nodes) as Array<{ label: string; position: { x: number; z: number }; size: { width: number; depth: number } }>) {
        const [east, south] = [at.x - node.position.x, at.z - node.position.z]
        const far = Math.hypot(Math.max(0, Math.abs(east) - node.size.width / 2), Math.max(0, Math.abs(south) - node.size.depth / 2))
        if (far >= least) continue
        least = far
        const side = Math.abs(east) / node.size.width >= Math.abs(south) / node.size.depth ? (east >= 0 ? 'e' : 'w') : south >= 0 ? 's' : 'n'
        found = { name: node.label.split('\n').join(' '), side }
      }
      return found
    }
    // oxlint-disable-next-line typescript/no-explicit-any
    const seen = (o: any): boolean => o.visible && (o.parent === null || seen(o.parent))
    const found = new Map<string, Way>()
    // oxlint-disable-next-line typescript/no-explicit-any
    const scene = root.scene as any
    // oxlint-disable-next-line typescript/no-explicit-any
    scene.traverse((o: any) => {
      if (!o.name.startsWith('inside-rim-plate:') || !seen(o)) return
      const { x, y, width, height } = o.userData.box
      found.set(o.name.slice(17), { key: o.name.slice(17), words: o.userData.words, name: { x: rect.left + x, y: rect.top + y, width, height }, rim: { lines: 0, heads: 0 }, arrow: null })
    })
    // oxlint-disable-next-line typescript/no-explicit-any
    scene.traverse((o: any) => {
      const way = o.name.startsWith('inside-rim-arrow:') && seen(o) ? found.get(o.name.slice(17)) : undefined
      if (!way) return
      // oxlint-disable-next-line typescript/no-explicit-any
      const lines = o.children.filter((child: any) => (child.isLine2 || child.isLineSegments2) && child.visible)
      // oxlint-disable-next-line typescript/no-explicit-any
      const heads = o.children.filter((child: any) => child.isMesh && !child.isLine2 && !child.isLineSegments2 && child.visible)
      way.rim = { lines: lines.length, heads: heads.length }
    })
    // oxlint-disable-next-line typescript/no-explicit-any
    scene.traverse((group: any) => {
      const way = group.name.startsWith(prefix) && seen(group) ? found.get(group.name.slice(prefix.length)) : undefined
      if (!way) return
      let lines = 0
      let heads = 0
      let drawnLine: World[] | null = null
      const strengths: number[] = []
      // A part that is faded is blended with a constant of its draw; a line that fades along its length by its opacity (src/scene/edges/fade.ts).
      // oxlint-disable-next-line typescript/no-explicit-any
      const strength = (material: any): number => (material.userData.arch3dEdgeFaded ? material.blendAlpha : material.opacity)
      // oxlint-disable-next-line typescript/no-explicit-any
      group.traverse((part: any) => {
        if (part === group || !part.visible) return
        if (!part.isLineSegments2) {
          if (!part.isMesh) return
          heads++
          strengths.push(strength(part.material))
          return
        }
        if (part.name !== '' || !('EDGE_RAMP' in part.material.defines)) return
        const { instanceStart: a, instanceEnd: b } = part.geometry.attributes
        // What is drawn of the buffer: a line that grew shorter keeps the room of the longer one.
        const drawn = Math.min(a.count, Number.isFinite(part.geometry.instanceCount) ? part.geometry.instanceCount : a.count)
        if (drawn === 0) return
        part.updateWorldMatrix(true, false)
        const at = (from: typeof a, i: number): World => camera.position.clone().set(from.getX(i), from.getY(i), from.getZ(i)).applyMatrix4(part.matrixWorld)
        lines++
        strengths.push(strength(part.material))
        drawnLine = [at(a, 0), ...Array.from({ length: drawn }, (_, i) => at(b, i))]
      })
      if (!drawnLine) return
      // A line is drawn from its source's side: one that comes in runs from its faded end to its shape.
      const fromShape: World[] = way.key.endsWith('.target') ? (drawnLine as World[]).toReversed() : drawnLine
      const { name: at, side } = shapeAt(fromShape[0])
      way.arrow = { lines, heads, at, side, fromShape: fromShape.map(onPage), strengths }
    })
    return [...found.values()]
  }, LEAVING)

/**
 * The place so many pixels along a line of the page from its first point, and so many pixels off it to one
 * side; the line's last point where the line is shorter than that.
 */
export function onLine(points: readonly Point[], far: number, off = 0): Point {
  let left = far
  for (let i = 1; i < points.length; i++) {
    const from = points[i - 1]
    const to = points[i]
    const step = Math.hypot(to.x - from.x, to.y - from.y)
    if (step >= left && step > 0) {
      const ux = (to.x - from.x) / step
      const uy = (to.y - from.y) / step
      return { x: from.x + ux * left - uy * off, y: from.y + uy * left + ux * off }
    }
    left -= step
  }
  return points[points.length - 1]
}

/** A box of the page. */
export interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

/** The arrow that lifts the selected shape, as it is drawn on the page. */
export interface LiftArrow {
  /** Where its shaft begins, beside the shape. */
  foot: Point
  /** Where its shaft ends and its head begins. */
  neck: Point
  tip: Point
  /** How strongly it is drawn: 1, or less where its head lies on the name of a link and gives way to it. */
  strength: number
}

/**
 * The arrow that lifts the selected shape, as the stage draws it; null where none is drawn. The arrows that move
 * a selection are each a shaft and a cone, drawn over everything; the one that lifts points straight up.
 */
export const liftArrow = (page: Page): Promise<LiftArrow | null> =>
  page.evaluate(() => {
    const root = window.__arch3d.bridge.root!
    const camera = root.camera
    camera.updateMatrixWorld()
    const rect = root.gl.domElement.getBoundingClientRect()
    // oxlint-disable-next-line typescript/no-explicit-any
    const seen = (o: any): boolean => o.visible && (o.parent === null || seen(o.parent))
    // A shaft and a head are each one unit long about their middle, along their own upright axis.
    // oxlint-disable-next-line typescript/no-explicit-any
    const end = (part: any, at: -0.5 | 0.5) => camera.position.clone().set(0, at, 0).applyMatrix4(part.matrixWorld)
    const onPage = (at: ReturnType<typeof end>) => {
      const v = at.clone().project(camera)
      return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
    }
    // Each part is drawn twice, a halo under it: the narrower one is the part itself.
    // oxlint-disable-next-line typescript/no-explicit-any
    const narrowest = (parts: any[]) => parts.toSorted((a, b) => a.scale.x - b.scale.x)[0]
    // oxlint-disable-next-line typescript/no-explicit-any
    const heads: any[] = []
    // oxlint-disable-next-line typescript/no-explicit-any
    root.scene.traverse((o: any) => {
      if (!o.isMesh || o.geometry.type !== 'ConeGeometry' || o.material.depthTest !== false || !seen(o)) return
      o.updateWorldMatrix(true, false)
      const [base, tip] = [end(o, -0.5), end(o, 0.5)]
      // Straight up: the arrows that move the shape along its sheet lie level.
      if (tip.y - base.y > 0.99 * tip.distanceTo(base)) heads.push(o)
    })
    if (heads.length === 0) return null
    const head = narrowest(heads)
    // oxlint-disable-next-line typescript/no-explicit-any
    const shaft = narrowest(head.parent.children.filter((part: any) => part.isMesh && part.geometry.type === 'CylinderGeometry'))
    shaft.updateWorldMatrix(true, false)
    return { foot: onPage(end(shaft, -0.5)), neck: onPage(end(head, -0.5)), tip: onPage(end(head, 0.5)), strength: head.material.opacity }
  })

/** The stretch of the line from one point of the page to another that lies inside a box; null where none of it does. */
export function stretchIn(from: Point, to: Point, box: Box): [Point, Point] | null {
  const [dx, dy] = [to.x - from.x, to.y - from.y]
  // The shares of the line at which it comes into the box and leaves it, side by side (Liang and Barsky).
  let enters = 0
  let leaves = 1
  for (const [step, room] of [
    [-dx, from.x - box.left],
    [dx, box.right - from.x],
    [-dy, from.y - box.top],
    [dy, box.bottom - from.y],
  ]) {
    if (step === 0 && room < 0) return null
    if (step < 0) enters = Math.max(enters, room / step)
    if (step > 0) leaves = Math.min(leaves, room / step)
  }
  if (enters > leaves) return null
  const at = (share: number): Point => ({ x: from.x + dx * share, y: from.y + dy * share })
  return [at(enters), at(leaves)]
}

/** The place half way between two points of the page. */
export function midway(one: Point, other: Point): Point {
  return { x: (one.x + other.x) / 2, y: (one.y + other.y) / 2 }
}
