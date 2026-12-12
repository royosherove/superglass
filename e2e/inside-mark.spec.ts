import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/*
 * THE MARK OF A DIAGRAM INSIDE A SHAPE. At life size it is drawn at least 20 px across and takes a press on 32:
 * a press on that square opens the diagram, also beside the mark as drawn, and a press beside the square, on the
 * shape, selects the shape and opens nothing. Zoomed out, where the middle of the shape is near, the square is
 * still larger than the mark: it reaches over the shape's corner. By a real pointer, flat, at 1280 x 800.
 */

test.use({ viewport: { width: 1280, height: 800 } })

/** A square on the page: its west and north edges and its side, in px. */
interface Square {
  left: number
  top: number
  side: number
}

const openDiagram = (page: Page) => page.evaluate(() => (window.__app.useDoc.getState().doc.openDiagramId ?? null) as string | null)
const pressed = (page: Page) => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds as string[])

/** A new plain diagram with one box that holds a diagram inside, seen from outside: the box's id. */
async function boxWithADiagramInside(page: Page): Promise<string> {
  const id = await page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    useDoc.getState().newDocument('Mark')
    const box = useDoc.getState().addNode({ kind: 'box', layerId: useDoc.getState().doc.layers[0].id, label: 'Billing', x: 0, z: 0 }) as string
    useUI.getState().select({ nodeIds: [box] })
    return box
  })
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect.poll(() => openDiagram(page), 'the diagram inside is made and open').not.toBeNull()
  await viewAtRest(page)
  // A diagram inside that is left empty is not kept: it gets a shape.
  await page.evaluate(() => {
    const { useDoc } = window.__app
    useDoc.getState().addNode({ kind: 'box', layerId: useDoc.getState().doc.layers[0].id, label: 'Ledger', x: 0, z: 0 })
  })
  await backOutside(page)
  return id
}

/**
 * Leaves the diagram inside by its key, and then nothing is pressed: the way out leaves the shape pressed, and
 * round the corner of a pressed shape its handle takes the pointer, not the mark's square.
 */
async function backOutside(page: Page): Promise<void> {
  await page.keyboard.press('Shift+ControlOrMeta+Enter')
  await expect.poll(() => openDiagram(page), 'outside again').toBeNull()
  await viewAtRest(page)
  await page.evaluate(() => window.__app.useUI.getState().select({ nodeIds: [] }))
  await viewAtRest(page)
}

/** The whole drawing in view at a zoom, at rest. */
async function zoomedTo(page: Page, percent: number): Promise<void> {
  await page.evaluate((zoom) => {
    window.__app.runCommand('view.fit')
    window.__app.bridge.camera.zoomTo(zoom, { animate: false })
  }, percent)
  await viewAtRest(page)
}

/** The one mark on the stage, on the page: the mark as drawn and the square that takes a press. */
const markOnPage = (page: Page) =>
  page.evaluate(() => {
    const { root } = window.__app.bridge
    const rect = root.gl.domElement.getBoundingClientRect()
    const marks: any[] = []
    root.scene.traverse((thing: { name: string }) => {
      if (thing.name === 'node-badge') marks.push(thing)
    })
    if (marks.length !== 1) throw new Error(`${marks.length} marks on the stage`)
    const [mark] = marks
    const taking = mark.children.find((child: { visible: boolean }) => !child.visible)
    /** A square of the stage, lying flat, as the page shows it: `frame` is the object whose unit square it is. */
    const square = (frame: any) => {
      const corners = [-1, 1].map((way) => {
        const seen = frame.localToWorld(root.camera.position.clone().set(way, 0, way)).project(root.camera)
        return { x: rect.left + ((seen.x + 1) / 2) * rect.width, y: rect.top + ((1 - seen.y) / 2) * rect.height }
      })
      return { left: Math.min(corners[0].x, corners[1].x), top: Math.min(corners[0].y, corners[1].y), side: Math.abs(corners[1].x - corners[0].x) }
    }
    return { drawn: square(mark) as Square, takes: square(taking) as Square }
  })

test('the mark of a diagram inside is 20 px or more across at life size and takes a press on 32: a press in the square beside the mark opens the diagram, a press 3 px beside the square selects the shape; at half size the square still reaches past the mark, over the corner', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&app=basic')
  const box = await boxWithADiagramInside(page)

  await zoomedTo(page, 100)
  const { drawn, takes } = await markOnPage(page)
  expect(drawn.side, 'the mark as drawn').toBeGreaterThanOrEqual(20)
  expect(takes.side, 'what takes a press').toBeGreaterThanOrEqual(31.5)
  expect([takes.left <= drawn.left, takes.top <= drawn.top, takes.left + takes.side >= drawn.left + drawn.side], 'the square holds the mark').toEqual([true, true, true])

  // Beside the square, on the shape: the shape is pressed and nothing opens.
  const middle = takes.top + takes.side / 2
  await page.mouse.click(takes.left - 3, middle)
  await expect.poll(() => pressed(page), '3 px west of the square').toEqual([box])
  expect(await openDiagram(page)).toBeNull()
  await page.evaluate(() => window.__app.useUI.getState().select({ nodeIds: [] }))

  // In the square, south-west of the mark as drawn: the diagram opens.
  expect(drawn.left - takes.left, 'room beside the mark').toBeGreaterThanOrEqual(3)
  await page.mouse.click(takes.left + 2, takes.top + takes.side - 2)
  await expect.poll(() => openDiagram(page), 'a press in the square beside the mark').not.toBeNull()
  await viewAtRest(page)
  await backOutside(page)

  // At half size the middle of the box is near: the square is larger than the mark still, toward the corner.
  await zoomedTo(page, 50)
  const small = await markOnPage(page)
  expect(small.takes.side - small.drawn.side, 'the square past the mark, at half size').toBeGreaterThanOrEqual(6)
  expect(small.takes.left, 'no nearer the middle than the mark').toBeGreaterThanOrEqual(small.drawn.left - 0.5)
  await page.mouse.click(small.takes.left + small.takes.side - 2, small.takes.top + 2)
  await expect.poll(() => openDiagram(page), 'a press on the square’s far corner, over the box’s corner').not.toBeNull()
  expect(errors).toEqual([])
})
