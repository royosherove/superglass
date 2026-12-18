import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { NOT_BUNDLED } from '../src/api/bundlesSaid.ts'
import { BUNDLE_HINT, BUNDLE_TITLE } from '../src/commands/defs/bundleWords.ts'
import { openApp, viewAtRest } from './helpers.ts'
import { pressChord } from './keys.ts'

/**
 * "Bundle curved connectors" by real keys, in the classic and in the simple interface, on a made-up drawing:
 * two zones with three shapes each, three curved connectors of one look between them, a fourth of another look
 * and one that keeps to right angles. The drawing as it leaves the page (its SVG) says what is drawn.
 */

/** The address names the interface: a browser that keeps nothing of the app would open in the simple one. */
const INTERFACES = { classic: 'sample=tiny&mode=2d&shell=full', simple: 'sample=tiny&mode=2d&shell=lean' }
const COMMAND = 'view.bundles'

/** Lays the made-up drawing with the store's own steps, as a person would draw it. */
const layDrawing = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, runCommand } = window.__app
    useDoc.getState().newDocument('Cable')
    const store = useDoc.getState()
    const layerId = store.doc.layers[0].id
    for (const [id, x] of [
      ['west', 0],
      ['east', 760],
    ] as const) {
      store.addNode({ id, layerId, kind: 'zone', x, z: 0, label: id, size: { width: 280, depth: 560 } })
      ;[-170, 0, 170].forEach((z, at) => store.addNode({ id: `${id[0]}${at + 1}`, layerId, kind: 'box', x, z, label: `${id[0]}${at + 1}` }))
    }
    store.addEdge({ id: 'like1', source: 'w1', target: 'e1', routing: 'curved' })
    store.addEdge({ id: 'like2', source: 'w2', target: 'e2', routing: 'curved' })
    store.addEdge({ id: 'like3', source: 'e3', target: 'w3', routing: 'curved' })
    store.addEdge({ id: 'unlike', source: 'w1', target: 'e2', routing: 'curved', sourceSide: 'e', sourceOffset: -0.6, targetSide: 'w', targetOffset: -0.6, style: { color: '#c2410c', dash: 'dashed' } })
    store.addEdge({ id: 'square', source: 'w3', target: 'e3', sourceSide: 's', targetSide: 's' })
    runCommand('view.fit')
  })

/** What the drawing says of bundling, how many steps Undo has, and what the app last said. */
const state = (page: Page) =>
  page.evaluate(() => {
    const { doc, past } = window.__app.useDoc.getState()
    return { bundles: 'bundles' in doc.settings ? doc.settings.bundles : 'no key', steps: past.length, said: window.__app.useUI.getState().toasts.map((toast: { message: string }) => toast.message) }
  })

/** The drawing as it leaves the page. */
const drawn = (page: Page): Promise<string> => page.evaluate(async () => (await window.__app.exportApi.exportDiagram('svg', {})).blob.text())

/** Opens the list of commands by its chord, types "bundle" and answers the row that leads. */
async function rowOfBundle(page: Page) {
  await pressChord(page, 'Mod+K', 'windows')
  await page.keyboard.type('bundle')
  const row = page.locator('[role="option"]').nth(0)
  await expect(row).toHaveAttribute('data-command', COMMAND)
  return row
}

for (const [name, query] of Object.entries(INTERFACES)) {
  test(`"Bundle curved connectors" draws three like curved connectors side by side, is ticked while on and is one Undo, in the ${name} interface`, async ({ page }) => {
    const errors = await openApp(page, query)
    await layDrawing(page)
    await viewAtRest(page)
    const steps = (await state(page)).steps
    const alone = await drawn(page)

    const row = await rowOfBundle(page)
    await expect(row.locator('.palette__title')).toHaveText(BUNDLE_TITLE)
    await expect(row).toContainText(BUNDLE_HINT)
    await expect(row.locator('.palette__lead svg')).toHaveCount(0)
    await page.keyboard.press('Enter')
    await expect.poll(() => state(page)).toEqual({ bundles: true, steps: steps + 1, said: [] })
    const bundled = await drawn(page)
    expect(bundled).not.toBe(alone)

    await expect((await rowOfBundle(page)).locator('.palette__lead svg')).toHaveCount(1)
    await page.keyboard.press('Escape')
    await pressChord(page, 'Mod+Z', 'windows')
    await expect.poll(() => state(page)).toEqual({ bundles: 'no key', steps, said: [] })
    expect(await drawn(page)).toBe(alone)

    // With two like connectors left the command draws nothing differently, and says what it takes.
    await page.evaluate(() => window.__app.useDoc.getState().updateEdge('like3', { routing: 'orthogonal' }))
    const two = await drawn(page)
    await (await rowOfBundle(page)).click()
    await expect.poll(async () => (await state(page)).said).toEqual([NOT_BUNDLED.noThree])
    // The simple interface says it on its line as well.
    await expect(page.getByText(NOT_BUNDLED.noThree).first()).toBeVisible()
    expect((await state(page)).bundles).toBe(true)
    expect(await drawn(page)).toBe(two)
    expect(errors).toEqual([])
  })
}
