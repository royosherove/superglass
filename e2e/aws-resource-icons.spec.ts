import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { lastNodeIds, nodeCount, openApp, stageCentre } from './helpers.ts'

/**
 * AWS's resource icons (a bucket, a Lambda function: the signs AWS draws for the parts of its services) are shapes
 * of the catalogue: found by AWS's name in the list of commands, laid with a click and drawn with AWS's sign,
 * whose file is fetched when one of them is asked for and not when the app opens. In the list they stand behind
 * every row it had before them.
 */

/** True when the page has fetched the chunk of the resource icons (the module src/art/official/resources.ts). */
const fetchedResourceIcons = (page: Page) =>
  page.evaluate(() => performance.getEntriesByType('resource').some((entry) => /\/resources[-.][^/]*\.(js|ts)(\?|$)/.test(entry.name)))

test('an AWS resource icon is found by its name after "/" and lands as a shape with AWS\'s sign', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await page.evaluate(() => window.__arch3d.useDoc.getState().setShapeTheme('tiles'))
  const before = await nodeCount(page)
  expect(await fetchedResourceIcons(page)).toBe(false)

  await page.keyboard.press('/')
  await page.keyboard.type('glue crawler')
  const lit = page.locator('[role="dialog"] [role="option"][aria-selected="true"]')
  await expect(lit).toContainText('AWS Glue: Crawler')
  await page.keyboard.press('Enter')
  await expect.poll(() => page.evaluate(() => window.__arch3d.useUI.getState().placing?.concept)).toBe('aws-res-glue-crawler')

  const centre = await stageCentre(page)
  await page.mouse.click(centre.x + 260, centre.y + 220)
  await expect.poll(() => nodeCount(page)).toBe(before + 1)
  const [id] = await lastNodeIds(page, 1)
  const shape = await page.evaluate((nodeId) => {
    const node = window.__arch3d.useDoc.getState().doc.nodes[nodeId]
    return { concept: node.concept, label: node.label, kind: node.kind, art: node.art, width: node.size.width, depth: node.size.depth }
  }, id)
  // AWS's own sizes: a resource icon stands beside a service icon as 48 to 64 (60 units to 100).
  expect(shape).toEqual({ concept: 'aws-res-glue-crawler', label: 'Crawler', kind: 'art', art: 'tiles/aws-res-glue-crawler', width: 60, depth: 60 })

  // Its sign has come: one path in AWS's purple of Analytics, on no square.
  await expect.poll(() => fetchedResourceIcons(page)).toBe(true)
  await expect
    .poll(() =>
      page.evaluate(() => {
        const art = window.__arch3d.art.packArtwork('tiles/aws-res-glue-crawler') as { elements: Array<{ tag: string; fill: string }> } | null
        return art?.elements.map((element) => `${element.tag} ${element.fill}`)
      }),
    )
    .toEqual(['path #8c4fff'])

  // A word that led with another row before the resource icons came leads with it still, and lists the icon under it.
  await page.keyboard.press('Escape')
  await page.keyboard.press('/')
  await page.keyboard.type('bucket')
  await expect(page.locator('[role="dialog"] [role="option"]').filter({ hasText: 'AWS Simple Storage Service: Bucket' }).first()).toBeVisible()
  await expect(lit).not.toContainText('AWS Simple Storage Service: Bucket')
  await page.keyboard.press('Escape')
  expect(errors).toEqual([])
})
