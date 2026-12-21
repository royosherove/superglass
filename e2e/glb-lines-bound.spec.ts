import { expect, test } from '@playwright/test'
import { openApp } from './helpers.ts'
import { pressChord } from './keys.ts'

test.use({ viewport: { width: 1280, height: 720 } })

/** What the export says of lines that are more than a 3D model file takes: the count, then the bound. */
const SAID = /^No 3D model was written: the lines of this drawing would be built from ([\d,]+) small triangles and the lines of a 3D model file may take ([\d,]+) at the most, so turn long dashed or dotted lines solid or make them shorter, the thin ones first\.$/

test('a drawing whose one thin dotted line is more than a 3D model file takes: the export says the count and the bound, in the page and in the export window, and no file comes', async ({ page }, testInfo) => {
  const errors = await openApp(page, 'sample=tiny&mode=3d')
  // One connector alone, thin and dotted, to a shape 20,000 units away: it passes the bound by itself, so nothing of it is built.
  await page.evaluate(() => {
    const { useDoc } = window.__app
    const doc = useDoc.getState().doc
    const [edge] = Object.values(doc.edges) as Array<{ id: string; target: { nodeId: string }; style: object }>
    const far = doc.nodes[edge.target.nodeId]
    useDoc.getState().setDocument({
      ...doc,
      nodes: { ...doc.nodes, [far.id]: { ...far, position: { ...far.position, x: far.position.x + 20_000 } } },
      edges: { [edge.id]: { ...edge, routing: 'straight', style: { ...edge.style, dash: 'dotted', width: 0.1 } } },
    })
  })

  const said = await page.evaluate(async () => {
    try {
      await window.__app.exportApi.exportDiagram('glb', {})
      return 'a file was made'
    } catch (error) {
      return (error as Error).message
    }
  })
  expect(said).toMatch(SAID)
  const [count, bound] = (SAID.exec(said) ?? []).slice(1).map((number) => Number(number.replaceAll(',', '')))
  expect(count).toBeGreaterThan(bound)
  expect(await page.evaluate(() => window.__app.useUI.getState().exporting)).toBe(false)

  // As a person asks it: the export window with the 3D model alone ticked.
  let downloads = 0
  page.on('download', () => downloads++)
  await pressChord(page, 'Mod+E', 'windows')
  const dialog = page.getByRole('dialog', { name: 'Export' })
  const row = (format: string) => dialog.locator(`[role="option"][data-format="${format}"]`)
  await row('glb').click()
  await expect(row('glb')).toHaveAttribute('aria-checked', 'true')
  await expect(dialog.locator('[role="option"][aria-checked="true"]')).toHaveCount(1)
  await dialog.getByRole('button', { name: /^Export/ }).click()

  await expect(dialog.getByRole('alert')).toHaveText(said, { timeout: 30_000 })
  const picture = testInfo.outputPath('export-window.png')
  await page.screenshot({ path: picture })
  await testInfo.attach('the export window says the bound', { path: picture, contentType: 'image/png' })
  // No file came, the window stays open for another choice, and the app is back as it was.
  expect(downloads).toBe(0)
  await expect(dialog).toBeVisible()
  expect(await page.evaluate(() => window.__app.useUI.getState().exporting)).toBe(false)
  expect(errors).toEqual([])
})
