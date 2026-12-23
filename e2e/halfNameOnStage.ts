import type { Page } from '@playwright/test'

/** A box on the page, in pixels. */
export interface PageBox {
  left: number
  top: number
  right: number
  bottom: number
}

/** The name of a layer as the stage draws it: its box on the page and how deep its middle lies for the camera. */
export interface NameOnStage extends PageBox {
  layer: string
  depth: number
}

/** A shape that stands before a name: its label, and the share of the box of the name that its box on the page covers. */
export interface ShapeBefore {
  shape: string
  covers: number
}

interface StageRead {
  names: NameOnStage[]
  /** Every shape of the drawing: its label, the box on the page around its box in the world, with its height, and how deep its middle lies. */
  shapes: Array<PageBox & { shape: string; depth: number }>
  /** The ground that the sheet of each layer that keeps a box covers, by the layer's name: west, east, north, south. */
  sheets: Record<string, number[]>
  inHand: string | undefined
  selected: string[]
}

/**
 * What the stage shows of the names: the box of every name that it draws and of every shape, the kept sheets,
 * the layer in hand and the selected shapes by their labels. The boxes of the shapes are asked of the app's own
 * module, read inside the page (src/model/geometry.ts, `shapeBoxes`).
 */
export const stageRead = (page: Page) =>
  page.evaluate(async () => {
    const { shapeBoxes } = await import('/src/model/geometry.ts' as string)
    const { bridge, useDoc, useUI } = window.__app
    const { scene, camera, gl } = bridge.root
    camera.updateMatrixWorld()
    const canvas = gl.domElement.getBoundingClientRect()
    const { doc } = useDoc.getState()
    const layers: Record<string, string> = Object.fromEntries(doc.layers.map((layer: { id: string; name: string }) => [layer.id, layer.name]))
    // oxlint-disable-next-line typescript/no-explicit-any
    const around = (places: any[]) => {
      const seen = places.map((place) => {
        const p = place.project(camera)
        return { x: canvas.left + ((p.x + 1) / 2) * canvas.width, y: canvas.top + ((1 - p.y) / 2) * canvas.height }
      })
      return { left: Math.min(...seen.map((at) => at.x)), top: Math.min(...seen.map((at) => at.y)), right: Math.max(...seen.map((at) => at.x)), bottom: Math.max(...seen.map((at) => at.y)) }
    }
    const names: Array<{ layer: string; left: number; top: number; right: number; bottom: number; depth: number }> = []
    // oxlint-disable-next-line typescript/no-explicit-any
    scene.traverse((o: any) => {
      if (o.name !== 'sheet-tab') return
      for (let up = o; up; up = up.parent) if (!up.visible) return
      o.updateWorldMatrix(true, false)
      const { width, height } = o.userData
      const local = (x: number, y: number) => o.position.clone().set(x, y, 0).applyMatrix4(o.matrixWorld)
      names.push({ layer: layers[o.userData.layerId], ...around([local(0, 0), local(width, 0), local(0, height), local(width, height)]), depth: local(width / 2, height / 2).project(camera).z })
    })
    const all = Object.values(doc.nodes) as Array<{ label: string }>
    const world = (x: number, y: number, z: number) => camera.position.clone().set(x, y, z)
    type Box = { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } }
    const shapes = (shapeBoxes(doc, all) as Box[]).map(({ min, max }, at) => ({
      shape: all[at].label,
      ...around([min.x, max.x].flatMap((x) => [min.y, max.y].flatMap((y) => [min.z, max.z].map((z) => world(x, y, z))))),
      depth: world((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2).project(camera).z as number,
    }))
    type Kept = { name: string; sheetX?: number; sheetZ?: number; sheetWidth?: number; sheetDepth?: number }
    const sheets = Object.fromEntries(
      (doc.layers as Kept[]).filter((layer) => layer.sheetWidth !== undefined).map((layer) => [layer.name, [layer.sheetX! - layer.sheetWidth! / 2, layer.sheetX! + layer.sheetWidth! / 2, layer.sheetZ! - layer.sheetDepth! / 2, layer.sheetZ! + layer.sheetDepth! / 2]]),
    )
    return {
      names,
      shapes,
      sheets,
      inHand: doc.layers.find((layer: { id: string }) => layer.id === useUI.getState().activeLayerId)?.name,
      selected: [...useUI.getState().selection.nodeIds].map((id: string) => doc.nodes[id]?.label ?? id).sort(),
    }
  }) as Promise<StageRead>

/** The shapes that stand before a name: nearer the camera by their middle, their box on the page meeting the box of the name. */
export function shapesBefore(read: StageRead, name: NameOnStage): ShapeBefore[] {
  return read.shapes.flatMap((shape) => {
    const across = Math.min(name.right, shape.right) - Math.max(name.left, shape.left)
    const down = Math.min(name.bottom, shape.bottom) - Math.max(name.top, shape.top)
    if (across <= 0 || down <= 0 || shape.depth >= name.depth) return []
    return [{ shape: shape.shape, covers: (across * down) / ((name.right - name.left) * (name.bottom - name.top)) }]
  })
}

/** Selects the shapes of Services that stand in its north row. */
export const selectNorthRowOfServices = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    const { doc } = useDoc.getState()
    const services = doc.layers.find((layer: { name: string }) => layer.name === 'Services')
    const onIt = (Object.values(doc.nodes) as Array<{ id: string; layerId: string; position: { z: number } }>).filter((shape) => shape.layerId === services.id)
    const north = Math.min(...onIt.map((shape) => shape.position.z))
    useUI.getState().select({ nodeIds: onIt.filter((shape) => shape.position.z === north).map((shape) => shape.id), edgeIds: [] })
  })

/** A click of the other button, held as long as a hand holds it. */
export async function otherButton(page: Page, at: { x: number; y: number }): Promise<void> {
  await page.mouse.move(at.x - 4, at.y, { steps: 3 })
  await page.mouse.move(at.x, at.y, { steps: 2 })
  await page.waitForTimeout(200)
  await page.mouse.down({ button: 'right' })
  await page.waitForTimeout(90)
  await page.mouse.up({ button: 'right' })
}

/** A press on the middle of a box, as a hand presses: the pointer comes there, rests, goes down and up. */
export async function pressMiddle(page: Page, box: PageBox): Promise<void> {
  const [x, y] = [(box.left + box.right) / 2, (box.top + box.bottom) / 2]
  await page.mouse.move(x - 4, y, { steps: 3 })
  await page.mouse.move(x, y, { steps: 2 })
  await page.waitForTimeout(200)
  await page.mouse.down()
  await page.waitForTimeout(90)
  await page.mouse.up()
}
