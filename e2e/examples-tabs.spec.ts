import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { CATEGORIES } from '../src/samples/categories.ts'
import { restWords } from '../src/ui/factory/quietDrawing/words.ts'
import { TEXT_STEPS } from '../src/ui/settings/textSizeChoice.ts'
import { exampleCard } from './exampleCard.ts'
import { edgeCount, homeLoopCount, layerCount, nodeCount, openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { pressChord } from './keys.ts'
import { win } from './phasesWindow.ts'

/**
 * The browser of examples in tabs, as a person on the keyboard meets it, its search by typing, and its strip of
 * tabs where it is longest: every kind of example of the list with a tab, at the largest interface text, in a
 * narrow window.
 */

const DIALOG = '.ex-dialog'
const tabs = (page: Page) => page.locator(`${DIALOG} [role="tab"]`)
const tabInFront = (page: Page) => page.locator(`${DIALOG} [role="tab"][aria-selected="true"]`)
const cardNames = (page: Page) => page.locator(`${DIALOG} .ex-card__name`).allTextContents()
/** The name on the card that has the keyboard. */
const underKeys = (page: Page) => page.evaluate(() => document.activeElement?.querySelector('.ex-card__name')?.textContent ?? null)
const drawingName = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().doc.name as string)
/** How many rows the strip of tabs stands on. */
const stripRows = (page: Page) => tabs(page).evaluateAll((all) => new Set(all.map((tab) => Math.round(tab.getBoundingClientRect().top))).size)

/** The app at the largest text size of the settings, with the examples open on “Start here”. */
async function openAtLargestText(page: Page): Promise<void> {
  await openApp(page, 'sample=tiny')
  for (let n = 1; n < TEXT_STEPS.length; n++) await page.evaluate(() => window.__app.runCommand('settings.textLarger'))
  await expect.poll(() => page.evaluate(() => document.documentElement.getAttribute('data-text-size'))).toBe(TEXT_STEPS[TEXT_STEPS.length - 1].step)
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await expect(tabInFront(page)).toHaveText('Start here')
}

/** Where the strip and the card under the keyboard stand, the box the cards scroll in, the cards that are cut, and where the lowest card ends. */
const places = (page: Page) =>
  page.locator(DIALOG).evaluate((dialog) => {
    const box = (el: Element | null) => {
      const at = el?.getBoundingClientRect()
      return at ? { top: Math.round(at.top), bottom: Math.round(at.bottom) } : null
    }
    const grid = dialog.querySelector('.ex-grid')!
    return {
      strip: box(dialog.querySelector('[role="tablist"]')),
      cards: box(grid),
      scrolled: Math.round(grid.scrollTop),
      toScroll: grid.scrollHeight - grid.clientHeight,
      // A card clips what does not fit in it: one that is lower than what it holds is cut.
      cut: [...grid.querySelectorAll('.ex-card')].filter((card) => card.scrollHeight > card.clientHeight).map((card) => card.querySelector('.ex-card__name')?.textContent),
      lowest: Math.round(Math.max(...[...grid.querySelectorAll('.ex-card')].map((card) => card.getBoundingClientRect().bottom))),
      underKeys: box(document.activeElement),
    }
  })

test('the examples open on “Start here” with the keyboard on the reference; Shift+Tab reaches the strip, where Left and Right change the tab and go round; the arrow keys walk the cards of the tab in front under a strip that stays; Enter opens', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openApp(page, 'sample=tiny')
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await expect(tabInFront(page)).toHaveText('Start here')
  await expect(tabs(page).last()).toHaveText('Patterns')
  const start = await cardNames(page)
  expect([start[0], start.at(-1)]).toEqual(['Agent platform 2027', 'Blank diagram'])
  expect(await underKeys(page)).toBe('Agent platform 2027')
  await page.keyboard.press('ArrowRight')
  expect(await underKeys(page)).toBe(start[1])

  // From the cards to the strip, and along it: Right to the next kind, Left round to Patterns and back.
  await page.keyboard.press('Shift+Tab')
  await expect(tabInFront(page)).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(tabInFront(page)).toHaveText('AI factories')
  await expect(tabInFront(page)).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  await expect(tabInFront(page)).toHaveText('Patterns')
  await page.keyboard.press('ArrowRight')
  await expect(tabInFront(page)).toHaveText('Start here')
  await page.keyboard.press('ArrowRight')
  await expect(tabInFront(page)).toHaveText('AI factories')

  // Tab goes to the first card of the tab in front. Its cards do not fit a window 720 high: none is squeezed,
  // their box scrolls, and the last card comes into sight under a strip that has not moved.
  await page.keyboard.press('Tab')
  expect(await underKeys(page)).toBe('Agent platform 2027')
  const before = await places(page)
  expect(before.cut).toEqual([])
  expect(before.toScroll).toBeGreaterThan(0)
  expect(before.scrolled).toBe(0)
  await page.keyboard.press('End')
  expect(await underKeys(page)).toBe('A line to finish')
  const after = await places(page)
  expect(after.scrolled).toBeGreaterThan(0)
  expect(after.strip).toEqual(before.strip)
  expect(after.underKeys!.top).toBeGreaterThanOrEqual(after.cards!.top)
  expect(after.underKeys!.bottom).toBeLessThanOrEqual(after.cards!.bottom)
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowRight')
  expect(await underKeys(page)).toBe('Ticket to merged pull request')
  await page.keyboard.press('Enter')
  await expect(page.locator(DIALOG)).toHaveCount(0)
  await expect.poll(() => drawingName(page)).toBe('Ticket to merged pull request')

  // Until a reload the tab chosen last is in front again, the keyboard on its first card.
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await expect(tabInFront(page)).toHaveText('AI factories')
  expect(await underKeys(page)).toBe('Agent platform 2027')
})

test('at the largest text size in a window 800 wide, with a tab for every kind of example of the list, the strip goes on to a second row: no tab is cut or out of the dialog, Patterns ends the last row at the right, and nothing scrolls sideways', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 720 })
  await openAtLargestText(page)

  // A kind that has no example yet has no tab: this test adds one of the strip's own form for each, where it will stand.
  const kinds = CATEGORIES.map((kind) => kind.name)
  await page.locator(`${DIALOG} [role="tablist"]`).evaluate((strip, names) => {
    const shown = [...strip.querySelectorAll('[role="tab"]')]
    const has = (name: string) => shown.some((tab) => tab.textContent === name)
    names.forEach((name, at) => {
      if (has(name)) return
      const added = shown[1].cloneNode(true) as HTMLElement
      added.querySelector('.k-tabs__label')!.textContent = name
      const next = names.slice(at + 1).find(has)
      strip.insertBefore(added, shown.find((tab) => tab.textContent === (next ?? 'Patterns'))!)
    })
  }, kinds)

  const seen = await page.locator(DIALOG).evaluate((dialog) => {
    const box = (el: Element) => {
      const at = el.getBoundingClientRect()
      return { left: Math.round(at.left), right: Math.round(at.right), top: Math.round(at.top), bottom: Math.round(at.bottom) }
    }
    const body = dialog.querySelector('.k-dialog__body')!
    const strip = dialog.querySelector('[role="tablist"]')!
    return {
      dialog: box(dialog),
      strip: box(strip),
      tabs: [...strip.querySelectorAll('[role="tab"]')].map((tab) => ({ name: tab.textContent, ...box(tab), cut: tab.scrollWidth > tab.clientWidth })),
      sideways: body.scrollWidth > body.clientWidth || strip.scrollWidth > strip.clientWidth,
    }
  })
  expect(seen.tabs.map((tab) => tab.name)).toEqual(['Start here', ...kinds, 'Patterns'])
  const rows = [...new Set(seen.tabs.map((tab) => tab.top))].toSorted((a, b) => a - b)
  expect(rows.length, 'the rows the strip stands on').toBeGreaterThan(1)
  for (const tab of seen.tabs) {
    expect(tab.cut, `“${tab.name}” is whole`).toBe(false)
    expect(tab.left, `“${tab.name}” begins inside the dialog`).toBeGreaterThanOrEqual(seen.dialog.left)
    expect(tab.right, `“${tab.name}” ends inside the dialog`).toBeLessThanOrEqual(seen.dialog.right)
    expect(tab.bottom, `“${tab.name}” stands inside the strip`).toBeLessThanOrEqual(seen.strip.bottom)
  }
  expect(seen.sideways, 'the body or the strip scrolls sideways').toBe(false)
  const patterns = seen.tabs.at(-1)!
  expect(patterns.top, 'Patterns is on the last row').toBe(rows.at(-1))
  // At the right end of its row: within the strip's own padding of the strip's right edge.
  expect(seen.strip.right - patterns.right).toBeLessThanOrEqual(8)
})

test('the strip stands where it stood whichever of the examples’ tabs comes in front, in a dialog that is lower for one card than for a tab full of cards; with Patterns in front it is higher by the field’s row and lower by the line of Patterns’ sentence, and no more', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openApp(page, 'sample=tiny')
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await expect(tabInFront(page)).toHaveText('Start here')
  // Once the dialog has come up: it grows into its place.
  await page.locator(DIALOG).evaluate((dialog) => Promise.all(dialog.getAnimations().map((one) => one.finished)))
  const seen = async () => {
    const [strip, dialog, sentence, field] = await Promise.all([
      page.locator(`${DIALOG} [role="tablist"]`).boundingBox(),
      page.locator(DIALOG).boundingBox(),
      // The sentence under the dialog's title: Patterns has one, the examples' tabs have none.
      page.locator(`${DIALOG} .k-dialog__desc`).evaluateAll((all) => all.reduce((sum, one) => sum + one.getBoundingClientRect().height, 0)),
      // The search's field above the strip: the examples' tabs have it, Patterns has none.
      page.locator(`${DIALOG} .ex-search`).evaluateAll((all) => all.map((one) => one.getBoundingClientRect().top)),
    ])
    // The field's row: from the field's top to the strip's.
    return { stripTop: Math.round(strip!.y), height: Math.round(dialog!.height), sentence: Math.round(sentence), fieldRow: field.length > 0 ? Math.round(strip!.y - field[0]) : 0 }
  }
  const first = await seen()
  expect(first.sentence).toBe(0)
  expect(first.fieldRow).toBeGreaterThan(0)
  const heights = [first.height]
  for (const name of (await tabs(page).allTextContents()).slice(1)) {
    await page.locator(DIALOG).getByRole('tab', { name, exact: true }).click()
    await expect(tabInFront(page)).toHaveText(name)
    const now = await seen()
    expect(now.sentence > 0, `a sentence under the title with “${name}” in front`).toBe(name === 'Patterns')
    expect(now.fieldRow, `the field’s row with “${name}” in front`).toBe(name === 'Patterns' ? 0 : first.fieldRow)
    expect(now.stripTop, `the strip’s top with “${name}” in front`).toBe(first.stripTop - first.fieldRow + now.fieldRow + now.sentence)
    heights.push(now.height)
  }
  // The case holds something only while the tabs differ in height.
  expect(Math.min(...heights)).toBeLessThan(Math.max(...heights))
})

test('the card “A bike share in layers” on the tab C4 opens its drawing in 3D by itself, on its saved view of the whole, with its three layers one over the other; the key 2 then shows the same drawing flat', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await page.locator(DIALOG).getByRole('tab', { name: 'C4', exact: true }).click()
  expect(await cardNames(page)).toContain('A bike share in layers')
  await (await exampleCard(page, 'A bike share in layers')).click()
  await expect(page.locator(DIALOG)).toHaveCount(0)
  await expect.poll(() => drawingName(page)).toBe('A bike share in layers')
  await viewAtRest(page)

  /** The view mode, the layers from the top down, how far apart their sheets stand, and where the camera stands beside the saved view of the whole. */
  const stage = () =>
    page.evaluate(() => {
      const { useDoc, useUI, bridge } = window.__app
      const { doc } = useDoc.getState()
      return {
        mode: useUI.getState().viewMode as string,
        layers: [...doc.layers].reverse().map((layer) => layer.name as string),
        spread: doc.settings.layerSpacing as number,
        camera: bridge.camera?.getPose().position.map(Math.round),
        whole: (doc.views as Array<{ name: string; pose: { position: number[] } }>).find((view) => view.name === 'Overview')?.pose.position,
      }
    })
  const opened = await stage()
  expect(opened).toMatchObject({ mode: '3d', layers: ['What is around it', 'What it is made of', 'Where it runs'], spread: 300 })
  expect(opened.camera).toEqual(opened.whole)

  await page.keyboard.press('2')
  await expect.poll(async () => (await stage()).mode).toBe('2d')
  await viewAtRest(page)
  expect(await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes).length)).toBe(28)
  expect(errors).toEqual([])
})

/** A page of each of the app's two interfaces. */
test('at the largest text size at 1280 x 720 the strip stands on two rows and no card of “Start here” is cut: the dialog ends inside the window, the cards scroll in their box under a strip that stays, and at the end of the scroll the lowest card stands whole in the box', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openAtLargestText(page)
  // Once the dialog has come up: it grows into its place.
  await page.locator(DIALOG).evaluate((dialog) => Promise.all(dialog.getAnimations().map((one) => one.finished)))
  expect(await stripRows(page), 'the rows the strip stands on').toBeGreaterThan(1)
  const dialog = await page.locator(DIALOG).boundingBox()
  const dialogEnds = Math.round(dialog!.y + dialog!.height)
  expect(dialogEnds, 'where the dialog ends').toBeLessThanOrEqual(720)

  const first = await places(page)
  expect(first.cut).toEqual([])
  expect(first.cards!.bottom, 'where the box of the cards ends').toBeLessThanOrEqual(dialogEnds)
  expect(first.toScroll, 'what the box of the cards has to scroll, px').toBeGreaterThan(0)
  expect(first.lowest, 'where the lowest card ends before the scroll').toBeGreaterThan(first.cards!.bottom)

  // The wheel over the cards, further than the box has to go.
  await page.locator(`${DIALOG} .ex-grid`).hover()
  await page.mouse.wheel(0, 2 * first.toScroll)
  await expect.poll(async () => (await places(page)).scrolled, 'how far the box of the cards has scrolled').toBeGreaterThanOrEqual(first.toScroll - 1)
  const last = await places(page)
  expect(last.strip, 'the strip while the cards scroll').toEqual(first.strip)
  expect(last.cut).toEqual([])
  expect(last.lowest, 'where the lowest card ends after the scroll').toBeLessThanOrEqual(last.cards!.bottom)
})

// Chromium on Linux fits each letter to whole pixels, which makes the names of the tabs narrower than a Mac draws them:
// this case starts a browser of its own that draws every letter at its own width.
test('with every letter at its own width, as a Mac draws it, at 1280 wide at the text size the app starts with, the strip of the examples’ tabs stands in one row with room to spare before Patterns', async ({ playwright, launchOptions, baseURL }) => {
  const browser = await playwright.chromium.launch({ ...launchOptions, args: [...(launchOptions.args ?? []), '--font-render-hinting=none'] })
  try {
    const page = await browser.newPage({ baseURL, viewport: { width: 1280, height: 720 } })
    await openApp(page, 'sample=tiny')
    await page.keyboard.press('ControlOrMeta+Alt+o')
    await expect(tabInFront(page)).toHaveText('Start here')
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    expect(await stripRows(page), 'the rows the strip stands on').toBe(1)
    const [beforeLast, last] = await tabs(page).evaluateAll((all) => all.slice(-2).map((tab) => ({ left: tab.getBoundingClientRect().left, right: tab.getBoundingClientRect().right })))
    expect(last.left - beforeLast.right, 'the room between the last kind’s tab and Patterns, px').toBeGreaterThanOrEqual(8)
  } finally {
    await browser.close()
  }
})

const INTERFACES = [
  { ui: 'classic', query: 'sample=tiny' },
  { ui: 'simple', query: 'sample=tiny&shell=lean' },
] as const

for (const { ui, query } of INTERFACES) {
  test(`in the ${ui} UI at 1280 x 720, at the text size the app starts with, “Start here” shows every card whole: the lowest card ends inside the box of the cards, and the box has nothing to scroll`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await openApp(page, query)
    await page.keyboard.press('ControlOrMeta+Alt+o')
    await expect(tabInFront(page)).toHaveText('Start here')
    // Once the dialog has come up: it grows into its place.
    await page.locator(DIALOG).evaluate((dialog) => Promise.all(dialog.getAnimations().map((one) => one.finished)))
    const seen = await places(page)
    expect(seen.cut).toEqual([])
    expect(seen.lowest, 'where the lowest card ends').toBeLessThanOrEqual(seen.cards!.bottom)
    expect(seen.toScroll, 'what the box of the cards has to scroll, px').toBe(0)
  })

  test(`in the ${ui} UI, letters typed on a card go to the field “Search examples”: the strip gives way to how many examples match and to their cards, each with its kind first; Esc clears the field and the tabs are back; Shift+Tab from the cards reaches the strip, where Left and Right go round, and once more the field; Enter in the field opens the first example found`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await openApp(page, query)
    await page.keyboard.press('ControlOrMeta+Alt+o')
    await expect(tabInFront(page)).toHaveText('Start here')
    // Once the dialog has come up: it grows into its place.
    await page.locator(DIALOG).evaluate((dialog) => Promise.all(dialog.getAnimations().map((one) => one.finished)))
    const field = page.locator(`${DIALOG} .ex-search input`)
    const count = page.locator(`${DIALOG} .ex-found`)
    const legend = page.locator(`${DIALOG} .ex-keys`)
    await expect(field).toHaveAttribute('placeholder', 'Search examples')
    const start = await cardNames(page)
    expect(await underKeys(page)).toBe(start[0])
    const before = await places(page)

    // Typed with the keyboard on a card: the letters stand in the field, and the count where the strip stood.
    await page.keyboard.type('phases')
    await expect(field).toHaveValue('phases')
    await expect(field).toBeFocused()
    await expect(tabs(page)).toHaveCount(0)
    const found = await cardNames(page)
    expect(found.slice(0, 2)).toEqual(['Ticket to pull request in three phases', 'Abstract factories with phases'])
    await expect(count).toHaveText(`${found.length} examples match`)
    expect((await page.locator(`${DIALOG} .ex-card__meta`).allTextContents()).slice(0, 2)).toEqual([expect.stringMatching(/^AI factories\. 3 phases, /), expect.stringMatching(/^Factory specs\. 4 phases, /)])
    expect((await places(page)).cards!.top, 'where the cards begin under the count').toBe(before.cards!.top)
    await expect(legend).toContainText('Clear')
    const ruleUnderCount = () => count.evaluate((sentence) => getComputedStyle(sentence).borderBottomWidth)
    expect(await ruleUnderCount(), 'the rule between the count and its cards').toBe('1px')

    // Down: the first card found. Esc there clears the field: the tabs are back as they were, the keyboard in the field.
    await page.keyboard.press('ArrowDown')
    expect(await underKeys(page)).toBe(found[0])
    await page.keyboard.press('Escape')
    await expect(field).toHaveValue('')
    await expect(field).toBeFocused()
    await expect(tabInFront(page)).toHaveText('Start here')
    expect(await cardNames(page)).toEqual(start)
    expect((await places(page)).strip).toEqual(before.strip)
    await expect(legend).toContainText('Close')

    // A word that finds nothing: what was typed is said back with three words to try, over no card. The foot
    // names the one key that does something, and no rule stands under the sentence: the foot's own closes the dialog.
    await page.keyboard.type('xyz')
    await expect(count).toHaveText('No example matches "xyz". Try "aws", "phases" or "review".')
    await expect(page.locator(`${DIALOG} .ex-card`)).toHaveCount(0)
    await expect(legend.locator('.ex-keys__item')).toHaveCount(1)
    await expect(legend).toContainText('Clear')
    expect(await ruleUnderCount(), 'the rule under the sentence of nothing found').toBe('0px')
    await page.keyboard.press('Escape')

    // By the keyboard alone: Down to the cards, Shift+Tab to the strip, Left round to Patterns, which has no
    // field, and Right back, Shift+Tab once more to the field.
    await page.keyboard.press('ArrowDown')
    expect(await underKeys(page)).toBe(start[0])
    await page.keyboard.press('Shift+Tab')
    await expect(tabInFront(page)).toBeFocused()
    await page.keyboard.press('ArrowLeft')
    await expect(tabInFront(page)).toHaveText('Patterns')
    await expect(field).toHaveCount(0)
    await page.keyboard.press('ArrowRight')
    await expect(tabInFront(page)).toHaveText('Start here')
    await expect(tabInFront(page)).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(field).toBeFocused()

    // Typed in the field itself, capitals or not; Enter opens the first example found.
    await page.keyboard.type('Phases')
    await expect(count).toHaveText(`${found.length} examples match`)
    await page.keyboard.press('Enter')
    await expect(page.locator(DIALOG)).toHaveCount(0)
    await expect.poll(() => drawingName(page)).toBe(found[0])
  })
}

test('on the tab “Data” the card “When an event fails” comes after “Event pipeline” and opens in 3D by itself: on its saved view “Overview”, with both of its layers shown', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await openApp(page, 'sample=tiny&mode=2d')
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await tabs(page).filter({ hasText: /^Data$/ }).click()
  await expect(tabInFront(page)).toHaveText('Data')
  expect(await cardNames(page)).toEqual(['Event pipeline', 'When an event fails', 'From recordings to tables', 'From business apps to a warehouse'])

  await page.locator(`${DIALOG} .ex-card`, { hasText: 'When an event fails' }).click()
  await expect.poll(() => drawingName(page)).toBe('When an event fails')
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().viewMode as string)).toBe('3d')
  await viewAtRest(page)
  const seen = await page.evaluate(() => {
    const { useDoc, bridge } = window.__app
    const { layers, views } = useDoc.getState().doc
    const saved = views.find((one: { name: string }) => one.name === 'Overview')
    const pose = bridge.camera?.getPose()
    const apart = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
    return {
      shown: layers.filter((layer: { visible: boolean }) => layer.visible).map((layer: { name: string }) => layer.name),
      onOverview: Boolean(saved && pose && apart(pose.position, saved.pose.position) < 0.5 && apart(pose.target, saved.pose.target) < 0.5),
    }
  })
  expect(seen).toEqual({ shown: ['Failed events', 'The path of an event'], onOverview: true })
})

test('on the tab “Security” the card “Threats to a rider’s app, in layers” comes right after the flat drawing’s and opens in 3D by itself, in the view “Phases” on “Found”: two layers, the four warnings on the upper one, and every shape on the stage under no window and no bar; “Next phase” shows the four fixes there instead', async ({ page }) => {
  const FLAT = "Threats to a rider's app, and the fixes"
  const IN_LAYERS = "Threats to a rider's app, in layers"
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await tabs(page).filter({ hasText: /^Security$/ }).click()
  const names = await cardNames(page)
  expect(names).toContain(FLAT)
  expect(names[names.indexOf(FLAT) + 1]).toBe(IN_LAYERS)

  await (await exampleCard(page, IN_LAYERS)).click()
  await expect(page.locator(DIALOG)).toHaveCount(0)
  await expect.poll(() => drawingName(page)).toBe(IN_LAYERS)
  // What was said of the opening lies over the stage for a few seconds: what stands under it is asked once it is gone.
  await expect(page.locator('.chrome-toast')).toHaveCount(0, { timeout: 15_000 })
  await viewAtRest(page)

  /** The view mode, the view, the phase in hand, the layers from the top down, the shapes of the upper layer that are there, and the shapes that something of the page lies over. */
  const stage = () =>
    page.evaluate(() => {
      const { useDoc, useUI, bridge } = window.__app
      const { doc } = useDoc.getState()
      const ui = useUI.getState()
      const { camera, scene, gl } = bridge.root!
      camera.updateMatrixWorld()
      scene.updateMatrixWorld()
      const box = gl.domElement.getBoundingClientRect()
      const there = (ui.phaseHolds?.shapes ?? []) as string[]
      const name = (id: string) => (doc.nodes[id].label as string).replace('\n', ' ')
      return {
        mode: ui.viewMode as string,
        view: ui.factoryView as string,
        phase: ((doc.phases ?? []).find((phase: { id: string }) => phase.id === ui.phaseAt)?.name ?? null) as string | null,
        layers: [...doc.layers].reverse().map((layer) => layer.name as string),
        above: there.filter((id) => doc.nodes[id].layerId === doc.layers.at(-1).id).map(name).sort(),
        hidden: there
          .filter((id) => {
            const [x, y, z] = scene.getObjectByName(`node:${id}`)!.matrixWorld.elements.slice(12, 15)
            const at = camera.position.clone().set(x, y, z).project(camera)
            // A shape is in sight where the stage itself is the topmost thing at its place on the page.
            return document.elementFromPoint(box.left + ((at.x + 1) / 2) * box.width, box.top + ((1 - at.y) / 2) * box.height) !== gl.domElement
          })
          .map(name),
      }
    })
  expect(await stage()).toEqual({
    mode: '3d',
    view: 'phases',
    phase: 'Found',
    layers: ['Threats and fixes', 'Bike share'],
    above: ["Anyone sees anyone's rides", 'Fake dock says a bike is back', 'Payment cards kept for ever', 'Stolen code works again'],
    hidden: [],
  })

  await win(page).getByRole('button', { name: 'Next phase', exact: true }).click()
  await expect.poll(async () => (await stage()).phase).toBe('Fixed')
  await viewAtRest(page)
  expect(await stage()).toMatchObject({ mode: '3d', above: ['A code works once', 'A key for each dock', 'Old cards deleted nightly', 'Only my rides'], hidden: [] })
  expect(errors).toEqual([])
})

test('the card “Delivery workflow in layers” opens its drawing in 3D by itself from a stage in 2D, from “Start here” and from “Process”: on its saved view “Overview”, with its three layers one over the other', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  const viewMode = () => page.evaluate(() => window.__app.useUI.getState().viewMode as string)
  for (const tab of ['Start here', 'Process']) {
    // Each time from the flat view, as a person who has not been in 3D meets the card.
    await page.keyboard.press('2')
    await expect.poll(viewMode, tab).toBe('2d')
    await page.keyboard.press('ControlOrMeta+Alt+o')
    await page.locator(DIALOG).getByRole('tab', { name: tab, exact: true }).click()
    await page.locator(`${DIALOG} .ex-card`).filter({ has: page.getByText('Delivery workflow in layers', { exact: true }) }).click()
    await expect(page.locator(DIALOG)).toHaveCount(0)
    await expect.poll(() => drawingName(page), tab).toBe('Delivery workflow in layers')
    await expect.poll(viewMode, tab).toBe('3d')
    await viewAtRest(page)
    const seen = await page.evaluate(() => {
      const { useDoc, bridge } = window.__app
      const { layers, views } = useDoc.getState().doc
      const saved = views.find((one: { name: string }) => one.name === 'Overview')
      const pose = bridge.camera?.getPose()
      const apart = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
      return {
        // From the top down, as the sheets stand in 3D.
        shown: [...layers].reverse().filter((layer: { visible: boolean }) => layer.visible).map((layer: { name: string }) => layer.name),
        onOverview: Boolean(saved && pose && apart(pose.position, saved.pose.position) < 0.5 && apart(pose.target, saved.pose.target) < 0.5),
      }
    })
    expect(seen, tab).toEqual({ shown: ['People', 'Workflow', 'Agents'], onOverview: true })
  }
  expect(errors).toEqual([])
})

test('the view that the card “Delivery workflow in layers” opens on shows its three sheets whole in a window 1,280 by 800: every corner of every sheet stands on the stage, under no bar', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await (await exampleCard(page, 'Delivery workflow in layers')).click()
  await expect(page.locator(DIALOG)).toHaveCount(0)
  await expect.poll(() => drawingName(page)).toBe('Delivery workflow in layers')
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().viewMode as string)).toBe('3d')
  await viewAtRest(page)

  const corners = await page.evaluate(() => {
    const { camera, scene, gl } = window.__app.bridge.root!
    camera.updateMatrixWorld()
    scene.updateMatrixWorld()
    const box = gl.domElement.getBoundingClientRect()
    const seen: Array<{ layer: string; inSight: boolean }> = []
    // oxlint-disable-next-line typescript/no-explicit-any
    scene.traverse((object: any) => {
      if (object.name !== 'sheet-fill' || object.parent?.name !== 'layer-sheet') return
      // The fill is a square of one unit, scaled to its sheet: its corners are the sheet's.
      for (const [x, y] of [[-0.5, -0.5], [-0.5, 0.5], [0.5, -0.5], [0.5, 0.5]]) {
        const at = object.localToWorld(camera.position.clone().set(x, y, 0)).project(camera)
        const topmost = document.elementFromPoint(box.left + ((at.x + 1) / 2) * box.width, box.top + ((1 - at.y) / 2) * box.height)
        // A corner is in sight where the stage itself is the topmost thing at its place on the page.
        seen.push({ layer: object.parent.userData.layerId as string, inSight: topmost === gl.domElement })
      }
    })
    return seen
  })
  expect(corners).toHaveLength(12)
  expect(corners.filter((corner) => !corner.inSight)).toEqual([])
  expect(errors).toEqual([])
})

test('the card “Delivery workflow” on the tab “Process” opens its drawing in the flat view by itself from a stage in 3D, as after its twin in layers, with every shape of its one layer on the stage', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'sample=tiny&mode=3d')
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await page.locator(DIALOG).getByRole('tab', { name: 'Process', exact: true }).click()
  await page.locator(`${DIALOG} .ex-card`).filter({ has: page.getByText('Delivery workflow', { exact: true }) }).click()
  await expect(page.locator(DIALOG)).toHaveCount(0)
  await expect.poll(() => drawingName(page)).toBe('Delivery workflow')
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().viewMode as string)).toBe('2d')
  await viewAtRest(page)

  const seen = await page.evaluate(() => {
    const { useDoc, bridge } = window.__app
    const { doc } = useDoc.getState()
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const nodes = Object.values(doc.nodes) as Array<{ id: string; position: { x: number; z: number } }>
    // As the camera sees it, a place on the stage lies between -1 and 1 both ways.
    const offStage = nodes.filter((node) => {
      const at = camera.position.clone().set(node.position.x, 0, node.position.z).project(camera)
      return Math.abs(at.x) >= 1 || Math.abs(at.y) >= 1
    })
    return { layers: doc.layers.map((layer: { name: string }) => layer.name), shapes: nodes.length, offStage: offStage.map((node) => node.id) }
  })
  expect(seen).toEqual({ layers: ['Workflow'], shapes: 20, offStage: [] })
  expect(errors).toEqual([])
})

/** The cards of the tab “Factory specs”, in their order. */
const FACTORY_SPEC_CARDS = ['One station, filled two ways', 'Abstract factories with phases', "A help desk's ticket line", "A handbook team's page line"]

test('the card “Abstract factories with phases” is the second of four under “Factory specs”, the tab after “AI factories”; it opens on “Design”, phase 1 of 4, with no product named on the screen; where the pointer rests on the slot “Model gateway” its card asks three questions for a product', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = await openApp(page, 'sample=tiny')
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await expect(tabs(page).nth(1)).toHaveText('AI factories')
  await expect(tabs(page).nth(2)).toHaveText('Factory specs')
  await tabs(page).nth(2).click()
  await expect(page.locator(`${DIALOG} .ex-card__name`)).toHaveText(FACTORY_SPEC_CARDS)
  await page.locator(`${DIALOG} .ex-card`).filter({ hasText: 'Abstract factories with phases' }).click()
  await expect(page.locator(DIALOG)).toHaveCount(0)
  await expect.poll(() => drawingName(page)).toBe('Abstract factories with phases')

  await expect(win(page).locator('[role="radio"][aria-checked="true"]')).toHaveText('Design')
  await expect(win(page).locator('[data-testid="phase-named"] .ph-plate__at')).toHaveText('1 of 4')

  // As of "Design" the stage shows the 23 shapes of the pack; the drawing keeps its 28 products for the later phases.
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().phaseHolds?.shapes.length)).toBe(23)
  const { shown, products } = await page.evaluate(() => {
    const nodes = window.__app.useDoc.getState().doc.nodes as Record<string, { label: string; kind: string; concept?: string }>
    return {
      shown: (window.__app.useUI.getState().phaseHolds!.shapes as string[]).map((id) => ({ label: nodes[id].label, concept: nodes[id].concept })),
      products: Object.values(nodes).filter((shape) => !shape.concept?.startsWith('abstract-') && shape.kind !== 'zone').map((shape) => shape.label),
    }
  })
  expect(shown.filter((shape) => !shape.concept?.startsWith('abstract-'))).toEqual([])
  expect(products).toHaveLength(28)
  for (const product of products) await expect(page.getByText(product).filter({ visible: true })).toHaveCount(0)

  await viewAtRest(page)
  const slot = await shapeOnPage(page, 'n_gateway')
  await page.mouse.move(slot.x - 60, slot.y - 4)
  await page.mouse.move(slot.x, slot.y, { steps: 8 })
  const card = page.locator('.whatis')
  await expect(card).toContainText('Questions for a product')
  for (const question of ['Can it cap what a task or a team spends?', 'Does it turn to another model when one fails?', "Who holds the model makers' keys: you, or the gateway?"]) await expect(card).toContainText(question)
  expect(errors).toEqual([])
})

/** The cards of the tab “Loop engineering”, by their names, in their order. */
const LOOP_CARDS = ['One change, five loops', 'The inner loop', 'Who fixes a failed run', 'Which changes wait for a person', 'What production sends back']

test('the card “One change, five loops” stands first under “Loop engineering”, the tab after “Factory specs”; it opens its drawing in the flat view by itself from a stage in 3D, with five loops drawn', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'sample=tiny&mode=3d')
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await expect(tabs(page).nth(2)).toHaveText('Factory specs')
  await expect(tabs(page).nth(3)).toHaveText('Loop engineering')
  await tabs(page).nth(3).click()
  const cards = page.locator(`${DIALOG} .ex-card`)
  await expect(cards.locator('.ex-card__name')).toHaveText(LOOP_CARDS)
  const card = cards.filter({ hasText: 'One change, five loops' })
  await expect(card.locator('.ex-card__meta')).toHaveText('1 layer, 10 shapes')
  await card.click()
  await expect(page.locator(DIALOG)).toHaveCount(0)
  await expect.poll(() => drawingName(page)).toBe('One change, five loops')
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().viewMode as string)).toBe('2d')
  await viewAtRest(page)
  await expect.poll(() => homeLoopCount(page)).toBe(5)
  expect(errors).toEqual([])
})

test('the card “The inner loop” stands second under “Loop engineering”; it opens its drawing in the flat view by itself from a stage in 3D, with six loops drawn', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'sample=tiny&mode=3d')
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await tabs(page).filter({ hasText: 'Loop engineering' }).click()
  const cards = page.locator(`${DIALOG} .ex-card`)
  await expect(cards.locator('.ex-card__name')).toHaveText(LOOP_CARDS)
  const card = cards.filter({ hasText: 'The inner loop' })
  await expect(card.locator('.ex-card__meta')).toHaveText('1 layer, 12 shapes')
  await card.click()
  await expect(page.locator(DIALOG)).toHaveCount(0)
  await expect.poll(() => drawingName(page)).toBe('The inner loop')
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().viewMode as string)).toBe('2d')
  await viewAtRest(page)
  await expect.poll(() => homeLoopCount(page)).toBe(6)
  expect(errors).toEqual([])
})

test('the card “Who fixes a failed run” stands third under “Loop engineering”; it opens its drawing in the flat view by itself from a stage in 3D, in the view “Phases” on “By hand” with one loop drawn; “Next phase” shows “By an agent” with three loops drawn', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'sample=tiny&mode=3d')
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await tabs(page).filter({ hasText: 'Loop engineering' }).click()
  const cards = page.locator(`${DIALOG} .ex-card`)
  await expect(cards.locator('.ex-card__name')).toHaveText(LOOP_CARDS)
  const card = cards.filter({ hasText: 'Who fixes a failed run' })
  await expect(card.locator('.ex-card__meta')).toHaveText('2 phases, 1 layer, 11 shapes')
  await card.click()
  await expect(page.locator(DIALOG)).toHaveCount(0)
  await expect.poll(() => drawingName(page)).toBe('Who fixes a failed run')
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().viewMode as string)).toBe('2d')
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().factoryView as string)).toBe('phases')
  /** The name of the phase in hand. */
  const phase = () =>
    page.evaluate(() => {
      const { doc } = window.__app.useDoc.getState()
      return ((doc.phases ?? []).find((one: { id: string }) => one.id === window.__app.useUI.getState().phaseAt)?.name ?? null) as string | null
    })
  await expect.poll(phase).toBe('By hand')
  await viewAtRest(page)
  await expect.poll(() => homeLoopCount(page)).toBe(1)

  await win(page).getByRole('button', { name: 'Next phase', exact: true }).click()
  await expect.poll(phase).toBe('By an agent')
  await viewAtRest(page)
  await expect.poll(() => homeLoopCount(page)).toBe(3)
  expect(errors).toEqual([])
})

test('the card “Which changes wait for a person” stands fourth under “Loop engineering”; it opens its drawing in the flat view by itself from a stage in 3D, with two loops drawn', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'sample=tiny&mode=3d')
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await tabs(page).filter({ hasText: 'Loop engineering' }).click()
  const cards = page.locator(`${DIALOG} .ex-card`)
  await expect(cards.locator('.ex-card__name')).toHaveText(LOOP_CARDS)
  const card = cards.filter({ hasText: 'Which changes wait for a person' })
  await expect(card.locator('.ex-card__meta')).toHaveText('1 layer, 9 shapes')
  await card.click()
  await expect(page.locator(DIALOG)).toHaveCount(0)
  await expect.poll(() => drawingName(page)).toBe('Which changes wait for a person')
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().viewMode as string)).toBe('2d')
  await viewAtRest(page)
  await expect.poll(() => homeLoopCount(page)).toBe(2)
  expect(errors).toEqual([])
})

/** Whether the camera stands where the saved view of that name of the open drawing has it. */
const onSavedView = (page: Page, name: string) =>
  page.evaluate((viewName) => {
    const { useDoc, bridge } = window.__app
    const saved = useDoc.getState().doc.views.find((one: { name: string }) => one.name === viewName)
    const pose = bridge.camera?.getPose()
    const apart = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
    return Boolean(saved && pose && apart(pose.position, saved.pose.position) < 0.5 && apart(pose.target, saved.pose.target) < 0.5)
  }, name)

test('the card “What production sends back” stands fifth under “Loop engineering”; it opens its drawing in 3D by itself from a stage in 2D, on its saved view, with five loops drawn', async ({ page }) => {
  const name = 'What production sends back'
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await tabs(page).filter({ hasText: 'Loop engineering' }).click()
  const cards = page.locator(`${DIALOG} .ex-card`)
  await expect(cards.locator('.ex-card__name')).toHaveText(LOOP_CARDS)
  const card = cards.nth(4)
  await expect(card.locator('.ex-card__name')).toHaveText(name)
  await expect(card.locator('.ex-card__meta')).toHaveText('2 layers, 12 shapes')
  await card.click()
  await expect(page.locator(DIALOG)).toHaveCount(0)
  await expect.poll(() => drawingName(page)).toBe(name)
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().viewMode as string)).toBe('3d')
  await viewAtRest(page)
  await expect.poll(() => onSavedView(page, 'Overview')).toBe(true)
  await expect.poll(() => homeLoopCount(page)).toBe(5)
  expect(errors).toEqual([])
})

/** The cards of the tab “Sankey”, in their order, and the line of facts of each. */
const SANKEY_CARDS = ['A household budget for a month', "A heat plant's year, with its losses", "A shop's funnel, from visit to order", 'The tokens of an agent run, on three layers']
const SANKEY_FACTS = ['1 layer, 13 shapes', '1 layer, 9 shapes', '1 layer, 6 shapes', '3 layers, 9 shapes']

test('the tab “Sankey” holds four cards; the budget opens its drawing in the flat view by itself from a stage in 3D, and the tokens of an agent run, whose card says three layers, open in 3D by themselves on the saved view of the whole', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'sample=tiny&mode=3d')
  const cards = page.locator(`${DIALOG} .ex-card`)
  const viewMode = () => page.evaluate(() => window.__app.useUI.getState().viewMode as string)
  for (const [at, mode] of [[0, '2d'], [3, '3d']] as const) {
    await page.keyboard.press('ControlOrMeta+Alt+o')
    await tabs(page).filter({ hasText: 'Sankey' }).click()
    await expect(cards.locator('.ex-card__name')).toHaveText(SANKEY_CARDS)
    await expect(cards.locator('.ex-card__meta')).toHaveText(SANKEY_FACTS)
    await cards.nth(at).click()
    await expect(page.locator(DIALOG)).toHaveCount(0)
    await expect.poll(() => drawingName(page)).toBe(SANKEY_CARDS[at])
    await expect.poll(viewMode).toBe(mode)
  }
  await viewAtRest(page)
  await expect.poll(() => onSavedView(page, 'Overview')).toBe(true)
  expect(errors).toEqual([])
})

/** The cards that are the drawing of a factory folder: the line of facts of each, and the layers, shapes and lines of its drawing. */
const FOLDER_CARDS = [
  { name: "A help desk's ticket line", facts: '4 layers, 17 shapes', layers: 4, shapes: 17, lines: 17 },
  { name: "A handbook team's page line", facts: '4 layers, 22 shapes', layers: 4, shapes: 22, lines: 22 },
]
const PLACES = ['first', 'second', 'third', 'fourth']

for (const { name, facts, layers, shapes, lines } of FOLDER_CARDS) {
  const place = FACTORY_SPEC_CARDS.indexOf(name)

  test(`the card “${name.replace("'", '’')}” is the ${PLACES[place]} of four under “Factory specs” and no card of the tab is cut; it opens the drawing of its factory folder in 3D by itself from a stage in 2D, four layers with ${shapes} shapes and ${lines} lines, a picture on which Build has nothing to fix, with no error of the page`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    const errors = await openApp(page, 'sample=tiny&mode=2d')
    await page.keyboard.press('ControlOrMeta+Alt+o')
    await tabs(page).filter({ hasText: 'Factory specs' }).click()
    const cards = page.locator(`${DIALOG} .ex-card`)
    await expect(cards.locator('.ex-card__name')).toHaveText(FACTORY_SPEC_CARDS)
    const card = cards.nth(place)
    await expect(card.locator('.ex-card__meta')).toHaveText(facts)
    // Once the dialog has come up: it grows into its place.
    await page.locator(DIALOG).evaluate((dialog) => Promise.all(dialog.getAnimations().map((one) => one.finished)))
    expect((await places(page)).cut).toEqual([])
    await card.click()
    await expect(page.locator(DIALOG)).toHaveCount(0)
    await expect.poll(() => drawingName(page)).toBe(name)
    await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().viewMode as string)).toBe('3d')
    await viewAtRest(page)
    await expect.poll(async () => [await layerCount(page), await nodeCount(page), await edgeCount(page)]).toEqual([layers, shapes, lines])

    // The drawing of a factory folder carries the mark: the list of what to fix in Build opens with how many findings are not listed, is empty and offers to try it.
    const dock = page.getByTestId('build-dock')
    if (!(await dock.isVisible())) {
      const key = await page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; keys?: string[] }>).find((one) => one.id === 'factory.dock')!.keys![0])
      await pressChord(page, key, 'windows')
    }
    const notListed = dock.locator('.build-dock__rest-words')
    await expect(notListed).toHaveText(restWords(Number.parseInt(await notListed.innerText(), 10)))
    await expect(dock.locator('.build-fix__empty .k-empty__title')).toHaveText('Nothing to fix')
    await expect(dock.locator('.build-fix__empty')).toHaveAttribute('data-empty', 'try')
    expect(errors).toEqual([])
  })
}
