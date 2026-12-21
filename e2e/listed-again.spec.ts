import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { listedAgain } from '../src/factory/words/runningFindings.ts'
import { openByKeys, said } from './fileKit.ts'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * A file that an older copy of the app saved with the key of its factory part, opened through the window by
 * File, Open diagram: where its shapes are agents at work, the message of the opening says once, after the name
 * of the file, how many findings about running the drawing are listed again. Nothing is to be saved after it,
 * and a reload does not say it a second time.
 */

const FILE = 'Bakery line.superglass.json'

/**
 * The text of a file as an older copy of the app would have saved it: a small bakery drawn in the page, taken as
 * the file that the app saves, with that key laid in its factory part. With `agents` its shapes are agents at
 * work: three of them list three findings about running the drawing, one alone lists one.
 */
async function olderFile(page: Page, agents: 1 | 3, key: boolean): Promise<string> {
  const saved = await page.evaluate(async (count) => {
    const store = window.__app.useDoc.getState()
    store.setDocument({ ...store.doc, id: `bakery-${count}`, name: 'Bakery line', nodes: {}, edges: {}, factory: { scenarios: [], kinds: [], office: { from: 6, to: 14, weekends: false }, kept: [] } })
    const layerId = window.__app.useDoc.getState().doc.layers[0].id
    const shapes = [
      { id: 'mixer', concept: 'agent' },
      { id: 'oven', concept: 'production' },
      { id: 'taster', concept: 'agent' },
    ].slice(0, count)
    shapes.forEach((shape, place) => window.__app.useDoc.getState().addNode({ ...shape, label: shape.id, layerId, x: place * 240, z: 0 }))
    if (count === 3) window.__app.useDoc.getState().addEdge({ id: 'bakes', source: 'mixer', target: 'oven' })
    const out = await window.__app.exportApi.exportDiagram('json', {})
    const blob = out instanceof Blob ? out : ((out as { blob?: Blob; data?: Blob }).blob ?? (out as { data: Blob }).data)
    // Nothing of the drawing in the page is left to save, so the message of the opening says no word of a kept copy.
    window.__app.useDoc.getState().markSaved()
    return blob.text()
  }, agents)
  const stored = JSON.parse(saved) as { factory: Record<string, unknown> }
  return JSON.stringify({ ...stored, factory: { picture: key, ...stored.factory } }, null, 2)
}

/** Every message that the window has said, whole, as its store keeps them. */
const messages = (page: Page): Promise<string[]> => page.evaluate(() => (window.__app.useUI.getState().toasts as Array<{ message: string }>).map((toast) => toast.message))

/** The findings that the dock of Build lists, by their codes. */
const listedCodes = (page: Page): Promise<string[]> => page.evaluate(() => (window.__app.factory.build.findings() as Array<{ code: string }>).map((finding) => finding.code))

test('a file of agents that an older copy of the app saved says once, after its name, how many findings are listed again', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, 'sample=tiny&mode=2d&view=build')
  await viewAtRest(page)

  // Three findings: the message says the count after the name, and the list holds the three.
  await openByKeys(page, FILE, await olderFile(page, 3, true))
  const three = `Opened “${FILE}”. ${listedAgain(3)}`
  await expect(said(page, 'full', listedAgain(3))).toBeVisible()
  expect(await messages(page)).toContain(three)
  await expect.poll(() => listedCodes(page)).toEqual(['noSource', 'unreached', 'releaseWithoutReview'])
  expect(await page.evaluate(() => window.__app.useDoc.getState().dirty)).toBe(false)

  // One finding: the singular.
  await openByKeys(page, FILE, await olderFile(page, 1, true))
  await expect(said(page, 'full', listedAgain(1))).toBeVisible()
  expect(await messages(page)).toContain(`Opened “${FILE}”. ${listedAgain(1)}`)

  // The same file without the key: its name alone.
  const before = (await messages(page)).length
  await openByKeys(page, FILE, await olderFile(page, 3, false))
  await expect.poll(async () => (await messages(page)).slice(before)).toEqual([`Opened “${FILE}”.`])

  // A reload brings the drawing back and says nothing of findings: nothing wrote the key.
  await openByKeys(page, FILE, await olderFile(page, 3, true))
  await expect(said(page, 'full', listedAgain(3))).toBeVisible()
  await page.reload()
  await viewAtRest(page)
  expect((await messages(page)).filter((message) => message.includes('listed again'))).toEqual([])
  expect(errors).toEqual([])
})
