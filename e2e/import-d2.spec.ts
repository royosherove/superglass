import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

test.use({ viewport: { width: 1280, height: 720 } })

/*
 * A D2 file opens as a new diagram: let go on the drawing, or picked with File, Open diagram. The files are made
 * here, a few lines each, and handed to the element under a point of the stage, as a drag hands them.
 */

/** Where a person reads a message: a pop-up in the classic UI, the right of the line at the top in the simple UI. */
const SAID = { full: '.chrome-toast', lean: '[data-testid="lean-place"] [data-testid="lean-said"] .lean-said__words' }

const TAB = '.doc-tabs [role="tab"]'

/** A container with two shapes and a connector in it, a shape of its own kind beside it, and a connector into the container. */
const PLAN = ['shop: Shop {', '  orders: Orders', '  billing: Billing', '  orders -> billing: pays', '}', 'ledger: Ledger { shape: cylinder }', 'shop.billing -> ledger'].join('\n')
/** A text whose brace never closes. */
const CUT = 'shop: Shop {\n  orders -> billing\n'

const opened = (file: string): string => `Opened “${file}” as a new diagram, laid out by Superglass in its own colours. The D2 file stays as it is.`
const DRAWN = { name: 'plan', labels: ['Billing', 'Ledger', 'Orders', 'Shop'], kinds: ['box', 'cylinder', 'zone'], connectors: 2, unsaved: true }

/** Lets one file go on the stage, with Alt held where asked. */
async function letGo(page: Page, name: string, text: string, alt = false): Promise<void> {
  await page.evaluate(
    ([fileName, fileText, altKey]) => {
      const carried = new DataTransfer()
      carried.items.add(new File([fileText], fileName, { type: '' }))
      const under = document.elementFromPoint(600, 380)!
      const event = (type: string) => new DragEvent(type, { bubbles: true, cancelable: true, clientX: 600, clientY: 380, dataTransfer: carried, altKey })
      under.dispatchEvent(event('dragenter'))
      under.dispatchEvent(event('dragover'))
      under.dispatchEvent(event('drop'))
    },
    [name, text, alt] as const,
  )
}

/** The tabs as a person reads them: each by its name, the one in front marked. */
const tabs = (page: Page) => page.locator(TAB).evaluateAll((all) => all.map((tab) => `${tab.querySelector('.doc-tabs__label')?.textContent}${tab.getAttribute('aria-selected') === 'true' ? '*' : ''}`))

/** What the stage holds, as the page tells it: the labels and the kinds in the order of the letters. */
const onStage = (page: Page) =>
  page.evaluate(() => {
    const { doc, dirty } = window.__app.useDoc.getState()
    const nodes = Object.values(doc.nodes as Record<string, { label: string; kind: string }>)
    return { name: doc.name as string, labels: nodes.map((node) => node.label).sort(), kinds: [...new Set(nodes.map((node) => node.kind))].sort(), connectors: Object.keys(doc.edges).length, unsaved: dirty as boolean }
  })

/** The message of these words, where a person reads it. */
const said = (page: Page, shell: keyof typeof SAID, words: string) => page.locator(SAID[shell]).filter({ hasText: words }).first()

for (const [ui, shell] of [
  ['the classic UI', 'full'],
  ['the simple UI', 'lean'],
] as const) {
  test(`in ${ui} a D2 file that is let go on the drawing opens laid out in a tab of its own, with Alt held it is kept as a file, and one whose brace never closes is kept as a file with a sentence that says why`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await viewAtRest(page)
    const first = await onStage(page)

    await letGo(page, 'plan.d2', PLAN)
    await expect(said(page, shell, 'plan.d2')).toContainText(opened('plan.d2'), { timeout: 60_000 })
    // Counted once the count stands still.
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(DRAWN)
    expect(await tabs(page)).toEqual([first.name, 'plan*'])
    // Each shape of the container stands inside the outline of its zone, and the shape beside it outside.
    const inside = await page.evaluate(() => {
      const nodes = Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, { label: string; kind: string; position: { x: number; z: number }; size: { width: number; depth: number } }>)
      const zone = nodes.find((node) => node.kind === 'zone')!
      const within = (node: (typeof nodes)[number]): boolean => Math.abs(node.position.x - zone.position.x) < zone.size.width / 2 && Math.abs(node.position.z - zone.position.z) < zone.size.depth / 2
      return Object.fromEntries(nodes.filter((node) => node !== zone).map((node) => [node.label, within(node)]))
    })
    expect(inside).toEqual({ Orders: true, Billing: true, Ledger: false })
    // Nothing was asked on the way: no dialog stands.
    await expect(page.locator('[role="dialog"], [role="alertdialog"]')).toHaveCount(0)

    // With Alt held the file is kept in the drawing in front as a file, and no tab is added.
    await letGo(page, 'kept.d2', PLAN, true)
    await expect.poll(async () => (await onStage(page)).labels, { timeout: 60_000 }).toEqual([...DRAWN.labels, 'Kept'].sort())
    expect(await tabs(page)).toEqual([first.name, 'plan*'])

    // A file whose brace never closes is kept as a file, and the sentence says why.
    await letGo(page, 'cut.d2', CUT)
    await expect(said(page, shell, 'cut.d2')).toContainText('“cut.d2” was added as the file “Cut”, kept inside this drawing. It is a D2 diagram, but the file is damaged or incomplete, so it was kept as a file.', { timeout: 60_000 })
    await expect.poll(async () => (await onStage(page)).labels, { timeout: 60_000 }).toEqual([...DRAWN.labels, 'Kept', 'Cut'].sort())
    expect(await tabs(page)).toEqual([first.name, 'plan*'])
    expect(errors).toEqual([])
  })
}

test('File, Open diagram opens a D2 file that is picked as a new diagram and says so, and typing d2 finds the command', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  const chooser = page.waitForEvent('filechooser')
  // A scripted browser closes a dialog by itself until the page has had the word to hand it over: the page answers the view's rest after it.
  await viewAtRest(page)
  await page.keyboard.press('ControlOrMeta+o')
  await (await chooser).setFiles({ name: 'plan.d2', mimeType: '', buffer: Buffer.from(PLAN) })
  await expect(said(page, 'full', 'plan.d2')).toContainText(opened('plan.d2'), { timeout: 60_000 })
  await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(DRAWN)

  const title = await page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === 'file.open')!.title)
  await viewAtRest(page)
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type('d2')
  await expect(page.locator('.palette__rows [role="option"][data-command="file.open"]')).toContainText(title, { timeout: 60_000 })
  await page.keyboard.press('Escape')
  expect(errors).toEqual([])
})
