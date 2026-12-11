import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * Beside an open diagram, a plate names the shape outside that a line comes from or goes to. It shows the first
 * line of that shape's text and of the line's text, so a second line of text makes no plate wider and the open
 * diagram keeps its size. Resting the pointer on the plate says the whole text.
 * Here inside "CI pipeline" of the example "AI software factory", in the flat view, in a window of 1280 x 800.
 */

test.use({ viewport: { width: 1280, height: 800 } })

interface Plate {
  words: string
  drawn: string
  x: number
  y: number
  width: number
  height: number
  zoom: number
}

/** The plate of the line that comes into the open diagram from the west, where it stands on the page, and the zoom of the view. */
const westPlate = (page: Page): Promise<Plate | null> =>
  page.evaluate(() => {
    const { bridge } = window.__app
    const rect = bridge.root!.gl.domElement.getBoundingClientRect()
    let found: Plate | null = null
    bridge.root!.scene.traverse((object: { name: string; visible: boolean; userData: { words?: string; drawn?: string; box?: { x: number; y: number; width: number; height: number } } }) => {
      const { words, drawn, box } = object.userData
      if (!object.name.startsWith('inside-rim-plate:') || !object.visible || !box || !words?.startsWith('from ')) return
      found = { words, drawn: drawn ?? '', x: rect.left + box.x, y: rect.top + box.y, width: box.width, height: box.height, zoom: bridge.camera!.getPose().zoom }
    })
    return found
  })

/** Opens the diagram inside "CI pipeline", after giving "Source control" this text, and answers the west plate once the view is at rest. */
async function insideCi(page: Page, sourceControl: string): Promise<Plate> {
  await page.evaluate((text) => {
    const store = () => window.__app.useDoc.getState()
    if (store().doc.openDiagramId) store().exitDiagram()
    const named = (name: string): string => (Object.values(store().doc.nodes) as Array<{ id: string; label: string }>).find((node) => node.label.split('\n')[0] === name)!.id
    store().updateNode(named('Source control'), { label: text })
    store().enterDiagram(named('CI pipeline'))
  }, sourceControl)
  await viewAtRest(page)
  await expect.poll(async () => (await westPlate(page))?.words).toBe(`from ${sourceControl.replace('\n', ' ')}`)
  await viewAtRest(page)
  return (await westPlate(page))!
}

test('a second line of text makes no plate wider and the open diagram no smaller; resting the pointer on the plate says the whole text', async ({ page }) => {
  await openApp(page, 'sample=ai-software-factory&mode=2d')
  const one = await insideCi(page, 'Source control')
  expect(one.drawn).toBe('from Source control')

  const two = await insideCi(page, 'Source control\n[Software system]')
  expect([two.drawn, two.width, two.zoom]).toEqual([one.drawn, one.width, one.zoom])

  // On the plate's words, past the ring's square.
  await page.mouse.move(two.x + two.width - 12, two.y + two.height / 2, { steps: 4 })
  await expect(page.locator('canvas').first()).toHaveAttribute('title', 'from Source control [Software system]\nGo to Source control [Software system], outside this diagram. Drag onto a shape to say where this goes in.')
})
