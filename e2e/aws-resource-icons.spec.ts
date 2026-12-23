import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { lastNodeIds, nodeCount, openApp, stageCentre } from './helpers.ts'

/**
 * AWS's resource icons (a bucket, a Lambda function: the signs AWS draws for the parts of its services) are shapes
 * of the catalogue: found by AWS's name in the list of commands, laid with a click and drawn with AWS's sign,
 * whose file is fetched when one of them is asked for and not when the app opens. In the list they stand behind
 * every row it had before them.
 */

/** The address of the resource icons' file: the chunk of a build, or the module src/art/official/resources.ts served as it is. */
const RESOURCE_ICONS = /\/(?:resources[-.][^/]*\.js|art\/official\/resources\.ts)(\?|$)/

/**
 * Listens, from before the page loads, for the file of the resource icons, and answers whether the page has
 * fetched it. The browser's own list of fetched files is not asked: it keeps the first 250 and drops the rest,
 * and the app fetches about that many as it opens when it is built, and thousands when it is not.
 */
function resourceIconsFetched(page: Page): () => boolean {
  let fetched = false
  page.on('requestfinished', (request) => {
    if (RESOURCE_ICONS.test(request.url())) fetched = true
  })
  return () => fetched
}

test('an AWS resource icon is found by its name after "/" and lands as a shape with AWS\'s sign', async ({ page }) => {
  const fetchedResourceIcons = resourceIconsFetched(page)
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await page.evaluate(() => window.__app.useDoc.getState().setShapeTheme('tiles'))
  const before = await nodeCount(page)
  expect(fetchedResourceIcons()).toBe(false)

  await page.keyboard.press('/')
  await page.keyboard.type('glue crawler')
  const lit = page.locator('[role="dialog"] [role="option"][aria-selected="true"]')
  await expect(lit).toContainText('AWS Glue: Crawler')
  await page.keyboard.press('Enter')
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().placing?.concept)).toBe('aws-res-glue-crawler')

  const centre = await stageCentre(page)
  await page.mouse.click(centre.x + 260, centre.y + 220)
  await expect.poll(() => nodeCount(page)).toBe(before + 1)
  const [id] = await lastNodeIds(page, 1)
  const shape = await page.evaluate((nodeId) => {
    const node = window.__app.useDoc.getState().doc.nodes[nodeId]
    return { concept: node.concept, label: node.label, kind: node.kind, art: node.art, width: node.size.width, depth: node.size.depth }
  }, id)
  // AWS's own sizes: a resource icon stands beside a service icon as 48 to 64 (60 units to 100).
  expect(shape).toEqual({ concept: 'aws-res-glue-crawler', label: 'Crawler', kind: 'art', art: 'tiles/aws-res-glue-crawler', width: 60, depth: 60 })

  // Its sign has come: one path in AWS's purple of Analytics, on no square.
  await expect.poll(fetchedResourceIcons).toBe(true)
  await expect
    .poll(() =>
      page.evaluate(() => {
        const art = window.__app.art.packArtwork('tiles/aws-res-glue-crawler') as { elements: Array<{ tag: string; fill: string }> } | null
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

test('a part of a service that has no sign of its own here is found by its name after "/" and lands wearing the icon of its service', async ({ page }) => {
  const fetchedResourceIcons = resourceIconsFetched(page)
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await page.evaluate(() => window.__app.useDoc.getState().setShapeTheme('tiles'))
  const before = await nodeCount(page)

  await page.keyboard.press('/')
  await page.keyboard.type('direct connect gateway')
  const rows = page.locator('[role="dialog"] [role="option"]')
  const lit = page.locator('[role="dialog"] [role="option"][aria-selected="true"]')
  await expect(rows.filter({ hasText: 'AWS Direct Connect: Gateway' }).first()).toBeVisible()
  // The order of the list is the list's own: where another row leads these words, walk down to the gateway's.
  const led = (await lit.textContent()) ?? ''
  test.info().annotations.push({ type: 'the row that led "direct connect gateway"', description: led })
  const most = await rows.count()
  for (let walked = 0; walked < most && !((await lit.textContent()) ?? '').includes('AWS Direct Connect: Gateway'); walked += 1) await page.keyboard.press('ArrowDown')
  await expect(lit).toContainText('AWS Direct Connect: Gateway')
  await page.keyboard.press('Enter')
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().placing?.concept)).toBe('aws-res-direct-connect-gateway')

  const centre = await stageCentre(page)
  await page.mouse.click(centre.x + 260, centre.y + 220)
  await expect.poll(() => nodeCount(page)).toBe(before + 1)
  const [id] = await lastNodeIds(page, 1)
  const shape = await page.evaluate((nodeId) => {
    const node = window.__app.useDoc.getState().doc.nodes[nodeId]
    return { concept: node.concept, label: node.label, kind: node.kind, art: node.art, width: node.size.width, depth: node.size.depth }
  }, id)
  // A service's size, under the name of the part: the picture is asked by the part's own id.
  expect(shape).toEqual({ concept: 'aws-res-direct-connect-gateway', label: 'Gateway', kind: 'art', art: 'tiles/aws-res-direct-connect-gateway', width: 100, depth: 100 })

  // The icon of AWS Direct Connect has come (until then the square stands alone): its white sign on the purple
  // square of Networking, the very picture the service wears.
  await expect
    .poll(() =>
      page.evaluate(() => {
        type Picture = { bodyFill: string; elements: Array<{ tag: string; fill: string }> } | null
        const [part, service] = ['tiles/aws-res-direct-connect-gateway', 'tiles/aws-direct-connect'].map((art) => window.__app.art.packArtwork(art) as Picture)
        return { sign: part?.elements.map((element) => `${element.tag} ${element.fill}`), square: part?.bodyFill, asItsService: JSON.stringify(part) === JSON.stringify(service) }
      }),
    )
    .toEqual({ sign: ['rect #8c4fff', 'path #ffffff'], square: '#8c4fff', asItsService: true })
  // The picture it carries is a service's: the file of the resource icons was not fetched for it.
  expect(fetchedResourceIcons()).toBe(false)
  expect(errors).toEqual([])
})
