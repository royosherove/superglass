import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * In the 3D view the title of a zone reads as the title of its zone: where it has to leave its corner it stands clear
 * of the names of other shapes, over the sheet of its own layer or beside them all, and it stands at no shape of its
 * zone while another place is free.
 */

interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** The readable names of the stage by the labels of their shapes, once they have stood still for a while. */
async function namesAtRest(page: Page): Promise<Record<string, Box>> {
  await viewAtRest(page)
  let was = ''
  const read = () =>
    page.evaluate(() => {
      const { nodes } = window.__app.useDoc.getState().doc
      const group = window.__app.bridge.root.scene.getObjectByName('shape-names')
      const found: Record<string, { x: number; y: number; width: number; height: number }> = {}
      for (const plate of group?.children ?? []) if (plate.name.startsWith('name:') && plate.visible && plate.userData.box && plate.userData.shown === 1) found[nodes[plate.name.slice(5)].label] = { ...plate.userData.box }
      return found
    })
  await expect
    .poll(async () => {
      const now = JSON.stringify(await read())
      const same = now === was && now !== '{}'
      was = now
      return same
    }, { intervals: [500], message: 'the names stand still' })
    .toBe(true)
  return read()
}
const fit = (page: Page) => page.evaluate(() => window.__app.runCommand('view.fit'))

test.describe('in a small window, in the simple UI', () => {
  test.use({ viewport: { width: 1280, height: 720 } })

  test('the title of a zone whose corner is taken stands over its zone, apart from the names of the layer below', async ({ page }) => {
    await openApp(page, 'sample=agent-platform-2027&mode=3d&shell=lean')
    await fit(page)
    const names = await namesAtRest(page)
    const [title, batch, inZone] = ['Apps', 'Batch', 'Review app'].map((label) => names[label])
    expect(title, 'the title is drawn').toBeDefined()
    // Batch is a shape of the layer below, whose sheet begins under the zone.
    expect(title.y + title.height, 'the title ends over the line of that name').toBeLessThan(batch.y)
    expect(title.x - inZone.x - inZone.width, 'from the name of a shape of the zone, in px').toBeGreaterThan(0)
  })
})

test.describe('in a wide window, in the full UI', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('the title of a zone stands clear of a shape in the corner of the zone, and is back at its place once the pointer has left the shape', async ({ page }) => {
    await openApp(page, 'sample=ransomware-in-a-cloud-account&mode=3d')
    const names = await namesAtRest(page)
    const title = names['Contain and eradicate']
    const shape = await page.evaluate(() => {
      const { nodes } = window.__app.useDoc.getState().doc
      const { shapes } = window.__app.bridge.root.scene.getObjectByName('shape-names').userData
      return shapes.find(({ id }: { id: string }) => nodes[id].label === 'Cut off the intruder').box as { x: number; y: number; width: number; height: number }
    })
    const beside = Math.max(shape.x - title.x - title.width, title.x - shape.x - shape.width)
    const over = Math.max(shape.y - title.y - title.height, title.y - shape.y - shape.height)
    expect(Math.max(beside, over), 'px between the title and the box of the shape').toBeGreaterThan(0)

    const stage = (await page.locator('.app__canvas').boundingBox())!
    await page.mouse.move(stage.x + shape.x + shape.width / 2, stage.y + shape.y + shape.height / 2, { steps: 4 })
    await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().hoveredNodeId)).not.toBeNull()
    await page.mouse.move(stage.x + 60, stage.y + 60, { steps: 4 })
    await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().hoveredNodeId)).toBeNull()
    await expect.poll(async () => (await namesAtRest(page))['Contain and eradicate'], { message: 'the title is back' }).toEqual(title)
  })
})
