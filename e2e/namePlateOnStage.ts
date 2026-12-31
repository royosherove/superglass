import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { nodeCount, openApp, viewAtRest } from './helpers.ts'

/** A box in pixels of the page. */
export interface Box {
  x: number
  y: number
  width: number
  height: number
}

export const middle = ({ x, y, width, height }: Box) => ({ x: x + width / 2, y: y + height / 2 })

/** A bakery in the 3D view: "Oven" stands behind "Counter" as the usual view has them, so that its name is read on a plate over it. */
export async function bakery(page: Page): Promise<void> {
  await openApp(page, 'sample=tiny&theme=light&mode=3d')
  await page.evaluate(() => window.__app.runCommand('file.new'))
  await expect.poll(() => nodeCount(page)).toBe(0)
  await page.evaluate(() => {
    const { useDoc, runCommand, useUI } = window.__app
    const layer = useDoc.getState().doc.layers[0].id
    const put = (concept: string, label: string, x: number, z: number) => useDoc.getState().addNode({ concept, layerId: layer, x, z, label })
    put('client', 'Baker', 120, 0)
    put('service', 'Oven', 340, -80)
    put('service', 'Counter', 340, 80)
    useUI.getState().clearSelection()
    runCommand('view.fit')
  })
  await viewAtRest(page)
}

/** The plate of the name of a shape, in pixels of the page; null where the name has none. Read from the page's own record (the group `shape-names`, src/scene/names/ShapeNames.tsx). */
export const plateOf = (page: Page, label: string): Promise<{ place: string; box: Box } | null> =>
  page.evaluate((label) => {
    const { bridge, useDoc } = window.__app
    const nodes = useDoc.getState().doc.nodes as Record<string, { label: string }>
    const plate = bridge.root!.scene.getObjectByName('shape-names')!.children.find((one: { name: string }) => one.name.startsWith('name:') && nodes[one.name.slice(5)]?.label === label)
    if (!plate?.visible || plate.userData.shown !== 1) return null
    const { left, top } = bridge.root!.gl.domElement.getBoundingClientRect()
    const { box } = plate.userData
    return { place: plate.userData.place, box: { ...box, x: box.x + left, y: box.y + top } }
  }, label)
