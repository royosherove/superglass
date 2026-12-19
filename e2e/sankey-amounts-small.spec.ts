import { expect, test } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * A pasted table of amounts too small for a bar to show is a Sankey all the same: every bar has a place and a
 * size that are numbers, and the stage draws it with no word of a place that is none.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const TAB = String.fromCodePoint(0x09)
interface Shape {
  position: { x: number; z: number }
  size: { width: number; depth: number; height: number }
}

test('a pasted table of amounts too small for a bar to show is drawn, each bar at a place', async ({ page }) => {
  const red: string[] = []
  page.on('console', (message) => void (message.type() === 'error' && red.push(message.text().split('\n')[0])))
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.evaluate((plain) => navigator.clipboard.writeText(plain), [`Aa${TAB}Bb${TAB}5e-324`, `Aa${TAB}Cc${TAB}3e-308`].join('\n'))
  await page.keyboard.press('ControlOrMeta+v')
  await expect(page.getByText('Made a Sankey from 2 rows.')).toBeVisible()
  await viewAtRest(page)
  const numbers = await page.evaluate(() => Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, Shape>).flatMap((node) => [node.position.x, node.position.z, node.size.width, node.size.depth, node.size.height].map(Number.isFinite)))
  expect(numbers).not.toContain(false)
  expect(errors).toEqual([])
  expect(red.filter((line) => line.includes('NaN'))).toEqual([])
  if (process.env.LOOK_OUT) await page.screenshot({ path: `${process.env.LOOK_OUT}/amounts-too-small.png` })
})
