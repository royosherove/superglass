import type { Page } from '@playwright/test'
import { CONNECTOR_HALO_NAME, SHAPE_HALO_NAME } from '../src/scene/look/names.ts'

/**
 * What the browser cases of the standing halos share: a glow laid on the drawing in hand as a file brings it, and
 * the halos read from the objects of the scene by their names. Never a pixel and never a time.
 */

/** One band of the halo of a connector, as it was drawn in the last frame. */
export interface ConnectorBand {
  /** The name of the group that the band stands in: its connector's. */
  of: string
  visible: boolean
  /** How wide the band is, in the units of the drawing. */
  width: number
  /** Its colour as the screen has it, and the colour behind the scene. */
  color: number[]
  behind: number[]
  /** How wide the line of its connector is drawn, in the units of the drawing. */
  line: number
}

/** The band of a shape, as it was drawn in the last frame. */
export interface ShapeBand {
  /** The name of the group that the band stands in: its shape's. */
  of: string
  visible: boolean
  opacity: number
  /** How high the band lies over the foot of its shape, in the units of the drawing. */
  level: number
  /** Where the group of its shape stands on the stage. */
  at: { x: number; z: number }
}

export const connectorBands = (page: Page): Promise<ConnectorBand[]> =>
  page.evaluate((name) => {
    const { scene } = window.__app.bridge.root
    const rgb = (color: { getHexString(): string }) => (color.getHexString().match(/../g) ?? []).map((pair: string) => Number.parseInt(pair, 16))
    const found: ConnectorBand[] = []
    scene.traverse((object: any) => {
      if (object.name !== name) return
      const line = object.parent.children.find((other: any) => other.isLineSegments2 && other.name !== name)
      found.push({ of: object.parent.name, visible: object.visible, width: object.material.linewidth, color: rgb(object.material.color), behind: rgb(scene.background), line: line?.material.linewidth ?? 0 })
    })
    return found
  }, CONNECTOR_HALO_NAME)

export const shapeBands = (page: Page): Promise<ShapeBand[]> =>
  page.evaluate((name) => {
    const found: ShapeBand[] = []
    window.__app.bridge.root.scene.traverse((object: any) => {
      if (object.name !== name) return
      const { x, z } = object.parent.position
      found.push({ of: object.parent.name, visible: object.visible, opacity: object.material.opacity, level: object.geometry.getAttribute('position').array[1], at: { x, z } })
    })
    return found
  }, SHAPE_HALO_NAME)

/** How far the colour of a connector's band is from the colour behind the scene. */
export const bandStrength = (band: ConnectorBand): number => Math.hypot(...band.color.map((value, at) => value - band.behind[at]))

/**
 * Lays a glow on shapes and connectors of the drawing in hand, on those named or on every one (0 takes it away).
 */
export const layGlow = (page: Page, glow: number, only?: readonly string[]): Promise<void> =>
  page.evaluate(
    ({ glow, only }) => {
      const { useDoc } = window.__app
      const { doc } = useDoc.getState()
      const laid = (things: Record<string, { style: object }>) =>
        Object.fromEntries(
          Object.entries(things).map(([id, thing]) => {
            if (only && !only.includes(id)) return [id, thing]
            const { glow: _was, ...style } = thing.style as { glow?: number }
            return [id, { ...thing, style: glow > 0 ? { ...style, glow } : style }]
          }),
        )
      useDoc.getState().setDocument({ ...doc, nodes: laid(doc.nodes), edges: laid(doc.edges) })
    },
    { glow, only },
  )

/** The draw calls of a frame at rest: taken once three frames in a row agree. */
export const callsAtRest = (page: Page): Promise<number> =>
  page.evaluate(async () => {
    const root = window.__app.bridge.root
    const frame = () => new Promise((done) => requestAnimationFrame(done))
    const counts: number[] = []
    while (counts.length < 60 && !(counts.length >= 3 && counts.slice(-3).every((count) => count === counts.at(-1)))) {
      root.invalidate()
      await frame()
      await frame()
      counts.push(root.gl.info.render.calls)
    }
    return counts.at(-1) ?? -1
  })

/** How many frames the stage draws by itself while sixty frames of the browser pass. */
export const framesDrawnAtRest = (page: Page): Promise<number> =>
  page.evaluate(async () => {
    const { gl } = window.__app.bridge.root
    const frame = () => new Promise((done) => requestAnimationFrame(done))
    // What was asked for before the count begins is drawn first.
    for (let i = 0; i < 20; i++) await frame()
    const before = gl.info.render.frame
    for (let i = 0; i < 60; i++) await frame()
    return gl.info.render.frame - before
  })
