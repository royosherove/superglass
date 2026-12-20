import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, ui } from './helpers.ts'

/**
 * A view that is added to the app, as a person sees it: an offer shows a card and no tab; the card's button adds
 * the tab; it is switched off and on, taken out and put back; a faulty file is refused in File, Extensions; and
 * Basic is the same picture before and after. No server and no agent: the page keeps a shelf of its own, and
 * `window.__app.extend.offer` is what a tool of the agent's amounts to.
 */

const COSTS = JSON.parse(readFileSync(new URL('../src/extend/view/examples/costs.superglass-ext.json', import.meta.url), 'utf8')) as { id: string; name: string }
const FACTORY = 'sample=ticket-to-pull-request&mode=2d'

/** The words on the strip of views, in their order. */
const tabs = (page: Page): Promise<string[]> => page.locator('.factory-tabs [role="tab"]').allTextContents()
const card = (page: Page) => page.locator(`[data-extend-offer="${COSTS.id}"]`)

async function ready(page: Page, query = FACTORY): Promise<void> {
  await openApp(page, query)
  await page.waitForFunction(() => !!window.__app.extend)
}

/** What a tool of the agent's amounts to: the extension is kept as offered. */
const offer = (page: Page): Promise<void> => page.evaluate((extension) => window.__app.extend.offer(extension).then(() => undefined), COSTS)

/** The row of the list for Costs, as a script reads it; null when it is not on the shelf. */
const listed = (page: Page): Promise<{ accepted: boolean; on: boolean; shown: boolean } | null> =>
  page.evaluate((id) => {
    const row = (window.__app.extend.list() as Array<{ id: string; accepted: boolean; on: boolean; shown: boolean }>).find((one) => one.id === id)
    return row ? { accepted: row.accepted, on: row.on, shown: row.shown } : null
  }, COSTS.id)

async function offerAndAdd(page: Page): Promise<void> {
  await offer(page)
  await card(page).getByRole('button', { name: 'Add to my app' }).click()
  await expect.poll(() => tabs(page)).toContain(COSTS.name)
}

/** A picture of the page after a frame was asked for, so that two of them can be held against each other. */
async function picture(page: Page): Promise<Buffer> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        window.__app.bridge.root.invalidate()
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      }),
  )
  return page.screenshot()
}

test.describe('a view that is added to the app', () => {
  test('an offer shows the card and no tab', async ({ page }) => {
    await ready(page)
    const before = await tabs(page)
    await offer(page)
    await expect(card(page)).toBeVisible()
    await expect(card(page)).toContainText(COSTS.name)
    expect(await tabs(page)).toEqual(before)
    expect(await listed(page)).toEqual({ accepted: false, on: true, shown: false })
  })

  test('"Add to my app" on the card puts the tab on the strip, and the card goes', async ({ page }) => {
    await ready(page)
    const before = await tabs(page)
    await offerAndAdd(page)
    expect(await tabs(page)).toEqual([...before, COSTS.name])
    await expect(card(page)).toHaveCount(0)
    expect(await listed(page)).toEqual({ accepted: true, on: true, shown: true })
  })

  test('"Not now" takes the card away and adds nothing', async ({ page }) => {
    await ready(page)
    const before = await tabs(page)
    await offer(page)
    await card(page).getByRole('button', { name: 'Not now' }).click()
    await expect(card(page)).toHaveCount(0)
    expect(await tabs(page)).toEqual(before)
    expect(await listed(page)).toEqual({ accepted: false, on: true, shown: false })
  })

  test('switched off the tab goes, switched on it is back', async ({ page }) => {
    await ready(page)
    await offerAndAdd(page)
    await page.evaluate((id) => window.__app.extend.setOn(id, false), COSTS.id)
    await expect.poll(() => tabs(page)).not.toContain(COSTS.name)
    await page.evaluate((id) => window.__app.extend.setOn(id, true), COSTS.id)
    await expect.poll(() => tabs(page)).toContain(COSTS.name)
  })

  test('taken out the tab goes, put back it is there again', async ({ page }) => {
    await ready(page)
    await offerAndAdd(page)
    await page.evaluate((id) => window.__app.extend.takeOut(id), COSTS.id)
    await expect.poll(() => tabs(page)).not.toContain(COSTS.name)
    expect(await listed(page)).toBeNull()
    await page.evaluate((id) => window.__app.extend.putBack(id), COSTS.id)
    await expect.poll(() => tabs(page)).toContain(COSTS.name)
  })

  test('the open view gives way to Build when it is taken out', async ({ page }) => {
    await ready(page)
    await offerAndAdd(page)
    await page.locator('.factory-tabs [role="tab"]', { hasText: COSTS.name }).click()
    await expect.poll(() => ui<string>(page, 'factoryView')).toBe(COSTS.id)
    await page.evaluate((id) => window.__app.extend.takeOut(id), COSTS.id)
    await expect.poll(() => ui<string>(page, 'factoryView')).toBe('build')
  })

  test('a script takes the tab to the added view, and the tab reports that view as itself', async ({ page }) => {
    await ready(page)
    await offerAndAdd(page)
    await page.evaluate((id) => window.__app.remote.applyUiActions([{ type: 'factory', view: id }]), COSTS.id)
    await expect.poll(() => ui<string>(page, 'factoryView')).toBe(COSTS.id)
    expect(await page.evaluate(() => window.__app.remote.currentViewState().factoryView)).toBe(COSTS.id)
    await page.evaluate(() => window.__app.remote.applyUiActions([{ type: 'factory', view: 'story' }]))
    await expect.poll(() => ui<string>(page, 'factoryView')).toBe('story')
    expect(await page.evaluate(() => window.__app.remote.currentViewState().factoryView)).toBe('story')
  })

  test('a faulty file is refused in File, Extensions, in sentences, and adds nothing; the button that ends the dialog’s head leads to the dialog that says how one is made', async ({ page }) => {
    await ready(page)
    const before = await tabs(page)
    await page.evaluate(() => window.__app.runCommand('extend.manage'))
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await dialog.locator('[data-extend-file]').setInputFiles({ name: 'faulty.superglass-ext.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...COSTS, name: '' })) })
    await expect(dialog.locator('[data-extend-faults]')).toContainText('"name" must be its name')
    expect(await tabs(page)).toEqual(before)
    expect(await listed(page)).toBeNull()

    // The button is named as its command, read and never typed. That dialog stands in place of this one, and Escape leaves none, with the keyboard back at the stage.
    const guide = await page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === 'help.extend')!.title)
    await dialog.locator('.k-dialog__desc').getByRole('button', { name: guide, exact: true }).click()
    await expect(page.locator('[data-extend-guide]')).toBeVisible()
    await expect(page.locator('[data-extend-dialog]')).toHaveCount(0)
    expect(await ui<string | null>(page, 'dialog')).toBe('extendGuide')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true)
  })

  test('Basic is one picture before a view is offered and after it is taken out', async ({ page }) => {
    await ready(page, 'app=basic&sample=tiny&mode=2d')
    const before = await picture(page)
    await page.evaluate((extension) => window.__app.extend.add(extension).then(() => undefined), COSTS)
    await page.evaluate((id) => window.__app.extend.takeOut(id), COSTS.id)
    let after = await picture(page)
    // One asked frame settles the stage nearly always: where the two still differ, a frame is asked once more.
    if (!after.equals(before)) after = await picture(page)
    expect(after.equals(before)).toBe(true)
  })
})
