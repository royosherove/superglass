import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { MORE_ROWS, SHEET_NAMES } from '../src/factory/words/leanLines.ts'
import { openApp, viewAtRest } from './helpers.ts'
import { pressOrRun } from './keys.ts'

/*
 * The layer in hand in the simple UI, UI-v2 (an interface made around what a person does, which a newcomer
 * finds less overwhelming). The layer's button at the foot says the layer at all times, so the sign that says
 * it on AI factory's flat stage is not mounted there; a layer that a command takes in hand or adds says its
 * sentence at the right of the place line, with the layers' page switched on too, on AI factory's flat stage
 * and on a plain diagram alike. The classic UI keeps its sign. By real keys and a real pointer, at 1280 x 720,
 * on the sample of four layers.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const BUILD = 'shell=lean&sample=ai-software-factory&mode=2d'
const BASIC = 'shell=lean&app=basic&sample=ai-software-factory&mode=2d'
const SIGN = '.layer-sign'
const SAID = '[data-testid="lean-place"] [data-testid="lean-said"] .lean-said__words'
const BUTTON = '[data-testid="lean-foot"] [data-testid="lean-layer"]'
const LIST = '.lean-layers'
const ADD_ABOVE = `${LIST} [data-command="layer.addAbove"]`
const SWITCH = 'button.chrome-status__shell'
const MORE = '[data-testid="lean-place"] [data-testid="lean-more"] button'
const SHEET_NAME = '[data-testid="lean-sheet"] .lean-sheet__name'

async function opened(page: Page, query: string): Promise<string[]> {
  const errors = await openApp(page, query)
  await viewAtRest(page)
  await expect(page.locator('.chrome-status')).toBeVisible()
  return errors
}

/** The drawing's layers, the lowest first, each by the name the house says it by; and which of them is in hand. */
const stack = (page: Page) =>
  page.evaluate(() => {
    const app = window.__app
    const layers = app.useDoc.getState().doc.layers as Array<{ id: string; name: string }>
    return { names: layers.map((layer) => layer.name.trim() || 'Unnamed layer'), inHand: layers.findIndex((layer) => layer.id === app.useUI.getState().activeLayerId) }
  })

test('no sign on the flat stage; the key ] says “Now on layer …” in the line; back in the classic UI the sign stands', async ({ page }) => {
  const errors = await opened(page, BUILD)
  await expect(page.locator(SIGN)).toHaveCount(0)
  const { names, inHand } = await stack(page)
  // The key ] needs a layer above the one in hand: from the top of the stack the key [ goes one down first, and says so too.
  const from = inHand === names.length - 1 ? inHand - 1 : inHand
  if (from !== inHand) {
    await page.keyboard.press('[')
    await expect(page.locator(SAID)).toHaveText(`Now on layer “${names[from]}”.`)
  }
  await page.keyboard.press(']')
  await expect(page.locator(SAID)).toHaveText(`Now on layer “${names[from + 1]}”.`)
  await expect(page.locator(BUTTON)).toContainText(names[from + 1])
  await expect(page.locator(SIGN)).toHaveCount(0)

  await page.locator(SWITCH).click()
  await expect(page.locator('.app')).not.toHaveClass(/(^| )app--lean( |$)/)
  await expect(page.locator(SIGN)).toHaveCount(1)
  await page.keyboard.press('[')
  await expect(page.locator(`${SIGN}[data-shown]`)).toHaveText(`${names[from]}: new shapes go here`)
  // There the sign alone says it: no pop-up says the layer a second time.
  await expect(page.locator('.chrome-toast', { hasText: 'Now on layer' })).toHaveCount(0)
  expect(errors).toEqual([])
})

test('on a plain diagram, with the page “Layers” at the right, “Add a layer above” from the foot’s list says the new layer', async ({ page }) => {
  const errors = await opened(page, BASIC)
  // The layers' part is switched on: the page stands at the right, and the classic UI leaves the saying to it.
  await page.locator(MORE).click()
  await page.locator('.k-menu').getByText(MORE_ROWS.layers, { exact: true }).click()
  await expect(page.locator(SHEET_NAME)).toHaveText(SHEET_NAMES.layers)
  const before = await stack(page)
  await page.locator(BUTTON).click()
  await page.locator(ADD_ABOVE).click()
  await expect(page.locator(LIST)).toHaveCount(0)
  const now = await stack(page)
  expect([now.names.length, now.inHand]).toEqual([before.names.length + 1, before.inHand + 1])
  await expect(page.locator(SAID)).toHaveText(`Added “${now.names[now.inHand]}” above and made it the active layer.`)
  await expect(page.locator(BUTTON)).toContainText(now.names[now.inHand])
  expect(errors).toEqual([])
})

// The sign said, before the drop, that a hidden or a locked layer takes no shape. Here the button says it, and the drop says why.
for (const [where, query] of [['the flat stage', BUILD], ['a plain diagram', BASIC]] as const) {
  test(`on ${where}, a box in the hand over a hidden layer and over a locked one: the button says so, and the drop says why in the line and adds nothing`, async ({ page }) => {
    const errors = await opened(page, query)
    const { names, inHand } = await stack(page)
    const shapes = () => page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes).length)
    const before = await shapes()
    const stage = (await page.locator('[data-testid="stage"]').boundingBox())!

    await page.evaluate(() => window.__app.runCommand('layer.toggleVisible'))
    await expect(page.locator(BUTTON)).toContainText(`${names[inHand]} (hidden)`)
    await pressOrRun(page, 'insert.roundedBox')
    // By the pointer: a press on the drawing with the box in the hand.
    await page.mouse.click(stage.x + stage.width / 2, stage.y + stage.height / 2)
    await expect(page.locator(SAID)).toHaveText(new RegExp(`^${names[inHand]} is hidden\\. Show it( \\(.+\\))? to add shapes to it\\.$`))

    await page.evaluate(() => {
      window.__app.runCommand('layer.toggleVisible')
      window.__app.runCommand('layer.toggleLock')
    })
    await expect(page.locator(BUTTON)).toContainText(`${names[inHand]} (locked)`)
    // By the keys: the box is still in the hand, and Return drops it in the middle of what is in sight.
    await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().tool)).toBe('place')
    await page.keyboard.press('Enter')
    await expect(page.locator(SAID)).toHaveText(new RegExp(`^${names[inHand]} is locked\\. Unlock it( \\(.+\\))? to add shapes to it\\.$`))
    expect(await shapes()).toBe(before)
    expect(errors).toEqual([])
  })
}
