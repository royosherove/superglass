import type { Page } from '@playwright/test'

/**
 * What the browser cases of a pull out of a connection dot share, on the tiny example: where the dot of "Client" is
 * drawn, and a pointer that moves as a hand moves it.
 */

export interface Spot {
  x: number
  y: number
}

/** How far a connection dot is drawn outside the middle of its side, in pixels. */
const DOT_OUT = 14

/** Where the middle of the top face of "Client" is seen on the page, and where the dot of its north side is drawn. */
export async function clientAndItsNorthDot(page: Page): Promise<{ middle: Spot; dot: Spot }> {
  const seen = await page.evaluate(() => {
    const { useDoc, bridge } = window.__arch3d
    const doc = useDoc.getState().doc
    const node = (Object.values(doc.nodes) as { label: string; layerId: string; position: { x: number; z: number }; size: { height: number; depth: number } }[]).find(
      (one) => one.label === 'Client',
    )!
    const top = (doc.layers.find((layer: { id: string }) => layer.id === node.layerId)?.elevation ?? 0) + node.size.height
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const box = bridge.root!.gl.domElement.getBoundingClientRect()
    const at = (x: number, z: number) => {
      const p = camera.position.clone().set(x, top, z).project(camera)
      return { x: box.left + ((p.x + 1) / 2) * box.width, y: box.top + ((1 - p.y) / 2) * box.height }
    }
    return { middle: at(node.position.x, node.position.z), edge: at(node.position.x, node.position.z - node.size.depth / 2) }
  })
  const out = Math.hypot(seen.edge.x - seen.middle.x, seen.edge.y - seen.middle.y)
  return {
    middle: seen.middle,
    dot: {
      x: seen.edge.x + (DOT_OUT * (seen.edge.x - seen.middle.x)) / out,
      y: seen.edge.y + (DOT_OUT * (seen.edge.y - seen.middle.y)) / out,
    },
  }
}

/** The pointer as a hand moves it, a step every 12 ms. */
export async function glide(page: Page, from: Spot, to: Spot, steps = 12): Promise<void> {
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps)
    await page.waitForTimeout(12)
  }
}
