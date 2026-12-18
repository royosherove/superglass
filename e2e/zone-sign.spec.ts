import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { RENAME } from '../src/commands/renameId.ts'
import { MARKS_NAME } from '../src/scene/cornerMarks/named.ts'
import { callsAtRest } from './glowKit.ts'
import { onPage, openApp, viewAtRest } from './helpers.ts'

/*
 * The picture that an AWS account zone wears before its title on the stage. It is one of the marks of the
 * stage, all of them one object of the scene: what it draws is asked of the object itself, and a drawing whose
 * zones wear no picture has no such object.
 */

test.use({ viewport: { width: 1280, height: 800 } })

const AWS = 'z_aws'
const CLOUD = 'z_cloud'

interface Mark {
  x: number
  z: number
  across: number
  strength: number
  /** 0 for the mark of a state, 1 for a picture that lies on the stage. */
  wear: number
}

/** The marks as the stage draws them now: none while no shape wears one. */
const marks = (page: Page): Promise<Mark[]> =>
  page.evaluate((name) => {
    const object = window.__app.bridge.root.scene.getObjectByName(name)
    return object ? (object.userData.seen() as Mark[]).map(({ x, z, across, strength, wear }) => ({ x, z, across, strength, wear })) : []
  }, MARKS_NAME)

/** The zone of a concept alone on the drawing, named Billing, fitted to the stage. */
async function layZone(page: Page, id: string, concept: string): Promise<void> {
  await page.evaluate(
    ([one, of]) => {
      const { useDoc, useUI, runCommand } = window.__app
      const store = useDoc.getState()
      store.removeNodes(Object.keys(store.doc.nodes))
      store.addNode({ id: one, concept: of, layerId: store.doc.layers[0].id, x: 0, z: 0, label: 'Billing' })
      useUI.getState().select({ nodeIds: [], edgeIds: [] })
      runCommand('view.fit')
    },
    [id, concept] as const,
  )
  await viewAtRest(page)
}

/** The north-west corner and the middle of a zone, as the page shows them. */
const cornerAndMiddle = (page: Page, id: string) =>
  page.evaluate((one) => {
    const { position, size } = window.__app.useDoc.getState().doc.nodes[one]
    return { corner: { x: position.x - size.width / 2, z: position.z - size.depth / 2 }, middle: { x: position.x, z: position.z } }
  }, id)

test('an AWS account zone wears the account icon in its north-west corner with its title past it, the stage draws one thing more for it, and a plain account zone wears none', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&app=basic&mode=2d')

  await layZone(page, CLOUD, 'cloud-account')
  expect(await marks(page)).toEqual([])
  const without = await callsAtRest(page)

  // The picture comes with the pictures of parts, which the stage asks for when the zone is laid.
  await layZone(page, AWS, 'aws-account')
  await expect.poll(async () => (await marks(page)).length).toBe(1)
  const [icon] = await marks(page)
  expect(icon.wear).toBe(1)
  expect(icon.strength).toBe(1)

  // Whole inside the zone, in its north-west quarter, beside the corner.
  const { corner, middle } = await cornerAndMiddle(page, AWS)
  const [seen, at, centre] = await Promise.all([onPage(page, { x: icon.x, z: icon.z }), onPage(page, corner), onPage(page, middle)])
  expect(seen.x - icon.across / 2).toBeGreaterThan(at.x)
  expect(seen.y - icon.across / 2).toBeGreaterThan(at.y)
  expect(seen.x + icon.across / 2).toBeLessThan(centre.x)
  expect(seen.y + icon.across / 2).toBeLessThan(centre.y)
  expect(seen.x - at.x).toBeLessThan(2 * icon.across)
  expect(await callsAtRest(page)).toBe(without + 1)

  // The command that opens the name of the selected zone in place: the title is typed past the icon.
  await page.evaluate(
    ([id, rename]) => {
      window.__app.useUI.getState().select({ nodeIds: [id], edgeIds: [] })
      window.__app.runCommand(rename)
    },
    [AWS, RENAME] as const,
  )
  const typed = page.locator('[data-testid="label-editor"] textarea')
  await expect(typed).toBeFocused()
  expect((await typed.boundingBox())!.x).toBeGreaterThan(seen.x + icon.across / 2 - 1)
  await page.keyboard.press('Escape')

  // Undo brings the plain zone back: the picture goes, and the object of the marks with it.
  await page.keyboard.press('ControlOrMeta+z')
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => marks(page)).toEqual([])
  expect(errors).toEqual([])
})
