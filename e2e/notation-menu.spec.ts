import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { NOTATION_MENU, NOTHING_TO_WRITE, WRITE_AS } from '../src/commands/defs/writeAsWords.ts'
import type { WrittenAs } from '../src/commands/defs/writeAsWords.ts'
import { openApp, settled } from './helpers.ts'

/**
 * View > Notation: a drawing of eight shapes on two levels is written as a C4 model and as a threat model by the
 * menu, the notation in use is ticked and greyed with its reason, and one Undo or "As it was" brings the drawing back.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** Where a run keeps the pictures of the menu and of the stage, when it is asked for them. */
const SHOTS = process.env.NOTATION_SHOTS

const OPS = [
  { op: 'addShape', id: 'rider', concept: 'user', label: 'Rider', position: { x: -360, z: 0 } },
  { op: 'addShape', id: 'counter', concept: 'service', label: 'Counter', position: { x: -120, z: 0 } },
  { op: 'addShape', id: 'stock', concept: 'database', label: 'Parts in stock', position: { x: 120, z: -140 } },
  { op: 'addShape', id: 'repairs', concept: 'queue', label: 'Bikes to repair', position: { x: 120, z: 140 } },
  { op: 'addShape', id: 'maker', concept: 'external', label: 'Wheel maker', position: { x: 380, z: -140 } },
  { op: 'addShape', id: 'weekly', concept: 'schedule', label: 'Weekly order', position: { x: 380, z: 140 } },
  { op: 'connect', from: 'rider', to: 'counter' },
  { op: 'connect', from: 'counter', to: 'stock' },
  { op: 'connect', from: 'counter', to: 'repairs' },
  { op: 'connect', from: 'stock', to: 'maker' },
  { op: 'connect', from: 'weekly', to: 'repairs' },
  { op: 'createSubDiagram', shape: 'counter', name: 'Behind the counter' },
  { op: 'addShape', id: 'till', concept: 'service', label: 'Till', diagram: 'Behind the counter' },
  { op: 'addShape', id: 'orders', concept: 'database', label: 'Orders', position: { x: 260, z: 0 }, diagram: 'Behind the counter' },
]

/** Lays the bicycle shop on the stage, whole in view. */
async function shop(page: Page): Promise<void> {
  await page.evaluate(async (ops) => {
    const { applyOps } = await import('/src/api/ops.ts' as string)
    const { createDocument } = await import('/src/model/defaults.ts' as string)
    window.__app.useDoc.getState().setDocument(applyOps(createDocument('Bicycle shop'), ops).doc)
    window.__app.runCommand('view.fit')
  }, OPS)
  await expect.poll(() => concepts(page)).toEqual(PLAIN)
}
const PLAIN = { rider: 'user', counter: 'service', stock: 'database', repairs: 'queue', maker: 'external', weekly: 'schedule' }

const concepts = (page: Page): Promise<Record<string, string | undefined>> =>
  page.evaluate(() => Object.fromEntries(Object.entries(window.__app.useDoc.getState().doc.nodes as Record<string, { concept?: string }>).map(([id, { concept }]) => [id, concept])))
const steps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length as number)

/** Opens View > Notation by the pointer: its rows. */
async function notations(page: Page) {
  await page.getByRole('menubar').getByRole('menuitem', { name: 'View', exact: true }).click()
  await page.getByRole('menuitem', { name: NOTATION_MENU, exact: true }).hover()
  await expect(page.locator('.k-menu')).toHaveCount(2)
  return page.locator('.k-menu').last()
}
const row = (page: Page, to: WrittenAs) => page.locator('.k-menu').last().locator('[role^="menuitem"]', { hasText: WRITE_AS[to].row })

async function picture(page: Page, name: string): Promise<void> {
  if (!SHOTS) return
  await settled(page)
  await page.screenshot({ path: `${SHOTS}/${name}.png` })
}

for (const theme of ['light', 'dark']) {
  test(`View, Notation in the ${theme} theme: each notation in one step of Undo, the one in use ticked, a grey row says why, and the way back`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&app=basic&theme=${theme}`)
    await shop(page)
    const before = await steps(page)

    const rows = await notations(page)
    await expect(row(page, 'plain')).toHaveAttribute('aria-checked', 'true')
    await expect(row(page, 'plain')).toContainText(NOTHING_TO_WRITE.already)
    await expect(row(page, 'none')).toContainText(NOTHING_TO_WRITE.noTurned)
    // Whole inside the window, as the View menu beside it.
    for (const menu of await page.locator('.k-menu').all()) {
      const box = (await menu.boundingBox())!
      expect(box.y + box.height).toBeLessThanOrEqual(720)
    }
    await expect(rows).toBeVisible()
    await picture(page, `${theme}-1-menu-plain`)

    await row(page, 'c4').click()
    await expect.poll(() => concepts(page)).toEqual({ rider: 'c4-person', counter: 'c4-software-system', stock: 'c4-database', repairs: 'c4-queue', maker: 'c4-external-system', weekly: 'schedule' })
    expect(await steps(page)).toBe(before + 1)
    await expect(page.getByText(/^Notation: C4 model\. 7 of 8 shapes in 2 diagrams turned\. 1 stays as it is: no counterpart\. Undo .* brings the drawing back\.$/)).toBeVisible()
    await picture(page, `${theme}-2-c4`)

    await notations(page)
    await expect(row(page, 'c4')).toHaveAttribute('aria-checked', 'true')
    await expect(row(page, 'c4')).toHaveAttribute('aria-disabled', 'true')
    await expect(row(page, 'plain')).toHaveAttribute('aria-checked', 'false')
    await picture(page, `${theme}-3-menu-c4`)
    await row(page, 'threat').click()
    await expect.poll(async () => (await concepts(page)).counter).toBe('threat-multi-process')
    // One thing is said at a time: what was said of the turn before is gone.
    await expect(page.getByText(/^Notation: /)).toHaveCount(1)
    await expect(page.getByText(/^Notation: /)).toHaveText(/^Notation: Threat model\./)
    await picture(page, `${theme}-4-threat`)

    await page.keyboard.press('ControlOrMeta+Z')
    await expect.poll(async () => (await concepts(page)).counter).toBe('c4-software-system')
    await notations(page)
    await row(page, 'none').click()
    await expect.poll(() => concepts(page)).toEqual(PLAIN)
    await expect(page.getByText('7 shapes are what they were again.')).toBeVisible()
    await expect(page.getByText(/^Notation: /)).toHaveCount(0)
    await picture(page, `${theme}-5-as-it-was`)
    expect(errors).toEqual([])
  })
}
