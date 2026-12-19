import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { viewAtRest } from './helpers.ts'

/** Where the middle of each layer's name is on the page, by the layer's name, as the stage draws it. */
export const names = (page: Page) =>
  page.evaluate(() => {
    const { bridge, useDoc } = window.__app
    const { scene, camera, gl } = bridge.root
    const box = gl.domElement.getBoundingClientRect()
    const layers: Record<string, string> = Object.fromEntries(useDoc.getState().doc.layers.map((l: { id: string; name: string }) => [l.id, l.name]))
    const found: Record<string, { x: number; y: number }> = {}
    // oxlint-disable-next-line typescript/no-explicit-any
    scene.traverse((o: any) => {
      if (o.name !== 'sheet-tab') return
      for (let up = o; up; up = up.parent) if (!up.visible) return
      o.updateWorldMatrix(true, false)
      const p = o.position.clone().set(o.userData.width / 2, o.userData.height / 2, 0).applyMatrix4(o.matrixWorld).project(camera)
      found[layers[o.userData.layerId]] = { x: box.left + ((p.x + 1) / 2) * box.width, y: box.top + ((1 - p.y) / 2) * box.height }
    })
    return found
  }) as Promise<Record<string, { x: number; y: number }>>

/** The middle of a layer's name, once the stage has drawn it and the view rests. */
export async function nameAtRest(page: Page, layer: string): Promise<{ x: number; y: number }> {
  await expect.poll(async () => (await names(page))[layer] !== undefined, { message: `the name of ${layer} is on the stage` }).toBe(true)
  await viewAtRest(page)
  return (await names(page))[layer]
}
