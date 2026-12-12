import type { Page } from '@playwright/test'

/**
 * The marks on the stage of a shape that opens: for each, the shape of the open diagram that wears it (its id and
 * the first line of its name; a zone only holds shapes, so it is not asked), and where the mark is on the page.
 */
export const marksOfShapesThatOpen = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, bridge } = window.__app
    const { camera, scene, gl } = bridge.root!
    const nodes = Object.values(useDoc.getState().doc.nodes as Record<string, { id: string; label: string; kind: string; position: { x: number; z: number } }>).filter((node) => node.kind !== 'zone')
    const rect = gl.domElement.getBoundingClientRect()
    camera.updateMatrixWorld()
    const found: Array<{ id: string; on: string; x: number; y: number }> = []
    scene.traverse((thing: { name: string; getWorldPosition: (target: unknown) => { x: number; z: number; project: (camera: unknown) => { x: number; y: number } } }) => {
      if (thing.name !== 'node-badge') return
      const at = thing.getWorldPosition(camera.position.clone())
      const nearest = nodes.reduce((best, node) => (Math.hypot(node.position.x - at.x, node.position.z - at.z) < Math.hypot(best.position.x - at.x, best.position.z - at.z) ? node : best))
      const seen = at.project(camera)
      found.push({ id: nearest.id, on: nearest.label.split('\n')[0], x: rect.left + ((seen.x + 1) / 2) * rect.width, y: rect.top + ((1 - seen.y) / 2) * rect.height })
    })
    return found
  })
