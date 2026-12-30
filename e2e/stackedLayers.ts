import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/** The layers of the drawing, the top one first. */
export const LAYERS = ['Shop', 'Kitchen', 'Stores'] as const
export const SHAPES = LAYERS.flatMap((layer) => [`${layer}1`, `${layer}2`])

/** The app with three layers of two shapes each, every shape right over its partner, joined to it. */
export async function stacked(page: Page, layersApart: boolean): Promise<string[]> {
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await page.evaluate(
    ([names, apart]) => {
      const { useDoc } = window.__app
      const doc = structuredClone(useDoc.getState().doc)
      const [layer] = doc.layers
      const shape = Object.values(doc.nodes as Record<string, { id: string }>)[0]
      const connector = Object.values(doc.edges as Record<string, { id: string }>)[0]
      Object.assign(doc, { id: 'bakery', name: 'Bakery', groundLayerId: 'Stores', nodes: {}, edges: {} })
      doc.layers = [...names].reverse().map((name) => ({ ...layer, id: name, name }))
      names.forEach((name, at) => {
        for (const nth of [1, 2]) {
          const id = `${name}${nth}`
          doc.nodes[id] = { ...shape, id, layerId: name, kind: 'box', label: `${name} ${nth}`, position: { x: nth * 300, z: 0 }, size: { width: 160, depth: 120, height: 24 } }
          if (at === 0) continue
          const above = `${names[at - 1]}${nth}`
          doc.edges[`${above}-${id}`] = { ...connector, id: `${above}-${id}`, label: '', source: { nodeId: above, side: 'auto' }, target: { nodeId: id, side: 'auto' }, waypoints: undefined }
        }
      })
      doc.settings = { ...doc.settings, ...(apart && { layersApart: true }) }
      useDoc.getState().setDocument(doc)
    },
    [LAYERS, layersApart] as const,
  )
  await viewAtRest(page)
  return errors
}

/** The middle of a shape on the page, where the stage draws it. */
export const seenAt = (page: Page, id: string): Promise<{ x: number; y: number }> =>
  page.evaluate((shape) => {
    const { camera, scene, gl } = window.__app.bridge.root!
    const at = (scene.getObjectByName(`node:${shape}`) as unknown as { position: typeof camera.position }).position.clone().project(camera)
    const stage = gl.domElement.getBoundingClientRect()
    return { x: stage.left + ((at.x + 1) / 2) * stage.width, y: stage.top + ((1 - at.y) / 2) * stage.height }
  }, id)
