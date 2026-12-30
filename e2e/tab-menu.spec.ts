import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { NAME_LIST } from '../src/factory/words/leanLines.ts'
import { openApp, viewAtRest } from './helpers.ts'
import { pressChord, tellPlatform } from './keys.ts'
import type { Platform } from './keys.ts'

/**
 * The menu of a tab of an open diagram: a right click on a tab opens it for that tab, in the advanced UI and in
 * the simple UI alike, and with the keyboard on the strip the keys of the stage's right-click menu open it. Here
 * a person does it with the real right button and real keys in a window of 1280 x 720.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const TAB = '.doc-tabs [role="tab"]'
const FILE = 'src/persistence/testing/old/dev-workflow.arch3d.json'
const UIS = [
  ['the advanced UI', ''],
  ['the simple UI', 'shell=lean'],
] as const

/** The tabs as the strip names them, the one in front with a star. */
const tabs = (page: Page) => page.locator(TAB).evaluateAll((all) => all.map((tab) => `${tab.textContent}${tab.getAttribute('aria-selected') === 'true' ? '*' : ''}`))
const tabNamed = (page: Page, name: string): Locator => page.locator(TAB, { hasText: new RegExp(`^${name}$`) })
const undoSteps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length as number)

const fileNamed = (name: string) => ({
  name: `${name}.superglass.json`,
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify({ ...JSON.parse(readFileSync(FILE, 'utf8')), id: `d_${name.toLowerCase()}`, name })),
})

/** Opens a file of that name by the key of “Open diagram”, on the keyboard the page was told: it gets a tab of its own beside the one in front. */
async function openFile(page: Page, name: string, platform: Platform = 'windows'): Promise<void> {
  const chooser = page.waitForEvent('filechooser')
  await viewAtRest(page)
  await pressChord(page, 'Mod+O', platform)
  await (await chooser).setFiles(fileNamed(name))
  await expect.poll(() => tabs(page)).toContain(`${name}*`)
}

/** Selects a shape that can be moved and nudges it with a real arrow key: the diagram in front has a change. */
async function change(page: Page): Promise<void> {
  await page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    const { doc } = useDoc.getState()
    const free = (layerId: string): boolean => doc.layers.some((layer: { id: string; locked?: boolean }) => layer.id === layerId && !layer.locked)
    const shape = (Object.values(doc.nodes) as Array<{ id: string; locked?: boolean; kind: string; layerId: string }>).find((node) => !node.locked && node.kind !== 'zone' && free(node.layerId))!
    useUI.getState().select({ nodeIds: [shape.id], edgeIds: [] })
  })
  const before = await undoSteps(page)
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => undoSteps(page)).toBe(before + 1)
}

/** Notes whether the app took each `contextmenu` event from the browser, in the order they came. */
const noteRightClicks = (page: Page) =>
  page.evaluate(() => {
    const taken: boolean[] = []
    window.addEventListener('contextmenu', (event) => taken.push(event.defaultPrevented))
    ;(window as unknown as { taken: boolean[] }).taken = taken
  })
const rightClicksTaken = (page: Page) => page.evaluate(() => (window as unknown as { taken: boolean[] }).taken)

/** A press of the real right button at the middle of `target`. */
async function rightClick(page: Page, target: Locator): Promise<void> {
  const box = (await target.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' })
}

const menu = (page: Page): Locator => page.getByRole('menu', { name: 'Tab options' })
const row = (page: Page, command: string): Locator => menu(page).locator(`[data-menu-command="${command}"]`)
const rowsShown = (page: Page) => menu(page).locator('[data-menu-command] .k-menu__label').allTextContents()

/** Notes every message that a frame draws from here on, each once: on the advanced UI's stage, or on the simple UI's line. */
const noteDrawn = (page: Page) =>
  page.evaluate(() => {
    const drawn: string[] = []
    const look = (): void => {
      for (const message of document.querySelectorAll('.chrome-toast__text, [data-testid="lean-said"] .lean-said__words')) {
        const words = (message.textContent ?? '').trim()
        if (words && !drawn.includes(words)) drawn.push(words)
      }
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
    ;(window as unknown as { drawn: string[] }).drawn = drawn
  })
const drawn = (page: Page) => page.evaluate(() => (window as unknown as { drawn: string[] }).drawn)

/** What the frames have drawn, once the count of it stands still. */
async function drawnAtRest(page: Page): Promise<string[]> {
  let last = -1
  await expect
    .poll(
      async () => {
        const before = last
        last = (await drawn(page)).length
        return last === before
      },
      { intervals: [500], timeout: 15_000 },
    )
    .toBe(true)
  return drawn(page)
}

/** The boxes of the strip's tabs in their order: what each shows, and where it stands. */
const tabBoxes = (page: Page) =>
  page.locator('.doc-tabs__tab').evaluateAll((all) =>
    all.map((tab) => {
      const { left, right, width } = tab.getBoundingClientRect()
      return {
        name: tab.querySelector('.doc-tabs__label')?.textContent ?? '',
        pinned: tab.hasAttribute('data-pinned'),
        sign: tab.querySelector('.doc-tabs__pin') !== null,
        cross: tab.querySelector('.doc-tabs__close') !== null,
        left: Math.round(left),
        right: Math.round(right),
        width: Math.round(width),
      }
    }),
  )

/** Chooses a row of the menu of the tab of that name, opened by the real right button. */
async function chooseOn(page: Page, name: string, command: string): Promise<void> {
  await rightClick(page, tabNamed(page, name))
  await row(page, command).click()
  await expect(menu(page)).toHaveCount(0)
}

/** The drawings that the browser's row of the open tabs holds as pinned. */
const pinsKept = (page: Page) => page.evaluate(() => (JSON.parse(localStorage.getItem('superglass.docTabs') ?? '{}') as { pinned?: string[] }).pinned ?? [])

/** Opens the list of recent diagrams by the interface's own road, and gives its rows. */
async function recentRows(page: Page, simple: boolean): Promise<Locator> {
  if (simple) {
    await page.locator('[data-testid="lean-top"] .lean-name__button').click()
    await page.locator('.k-menu').last().locator(':scope > [role^="menuitem"]').filter({ hasText: new RegExp(`^${NAME_LIST.recent}`) }).click()
  } else {
    await page.getByRole('menubar').getByRole('menuitem', { name: 'File', exact: true }).click()
    await page.getByRole('menuitem', { name: /^Recent diagrams/ }).hover()
  }
  return page.locator('.k-menu').last().locator(':scope > [role^="menuitem"]')
}

for (const [ui, query] of UIS) {
  const simple = query !== ''

  test(`${ui}: a right click on a tab opens its menu and the tab in front stays in front; Close tabs to the right and Close other tabs close several with nothing asked and one message, and every closed drawing that had changes is a row of the recent drawings; by the keyboard the same menu opens on the tab that has the keyboard`, async ({ page }) => {
    await openApp(page, query)
    // Five tabs, two of them with changes: the example the app opens with, and “Costs”.
    await change(page)
    await openFile(page, 'Plan')
    await openFile(page, 'Costs')
    await change(page)
    await openFile(page, 'Roadmap')
    await openFile(page, 'Notes')
    expect(await tabs(page)).toEqual(['Agent platform 2027', 'Plan', 'Costs', 'Roadmap', 'Notes*'])
    await noteRightClicks(page)
    await noteDrawn(page)

    // “+” keeps the browser's own menu; a tab has the app's, and its tooltip gives way.
    await rightClick(page, page.locator('.doc-tabs__new'))
    await expect(menu(page)).toHaveCount(0)
    await tabNamed(page, 'Notes').hover()
    await expect(page.locator('.doc-tabs__tip')).toBeVisible()
    await rightClick(page, tabNamed(page, 'Notes'))
    await expect(menu(page)).toBeVisible()
    await expect(page.locator('.doc-tabs__tip')).toHaveCount(0)
    expect(await rightClicksTaken(page)).toEqual([false, true])
    expect(await rowsShown(page)).toEqual(['New tab', 'Duplicate tab', 'Pin tab', 'Close', 'Close other tabs', 'Close tabs to the right'])
    // The last tab has none to its right: the row is grey and says why.
    await expect(row(page, 'tabs.closeRight')).toHaveAttribute('aria-disabled', 'true')
    await expect(row(page, 'tabs.closeRight')).toContainText('No tab to the right can be closed')
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)

    // A tab behind the front: its menu opens and it stays behind. The tab in front is among those closed: the menu's tab comes to the front.
    await rightClick(page, tabNamed(page, 'Roadmap'))
    await expect(menu(page)).toBeVisible()
    expect(await tabs(page)).toEqual(['Agent platform 2027', 'Plan', 'Costs', 'Roadmap', 'Notes*'])
    await row(page, 'tabs.closeRight').click()
    await expect.poll(() => tabs(page)).toEqual(['Agent platform 2027', 'Plan', 'Costs', 'Roadmap*'])

    // Three close by one press, two of them with changes: one message, drawn once.
    await rightClick(page, tabNamed(page, 'Plan'))
    await row(page, 'tabs.closeOthers').click()
    await expect.poll(() => tabs(page)).toEqual(['Plan*'])
    const messages = (await drawnAtRest(page)).filter((message) => message.includes('closed'))
    expect(messages).toHaveLength(1)
    expect(messages[0]).toMatch(simple ? /^3 diagrams are closed\. The changes of 2 are kept: (?!File)/ : /^3 diagrams are closed\. The changes of 2 are kept: File, Recent diagrams\.$/)
    const recent = await recentRows(page, simple)
    await expect(recent.filter({ hasText: 'Agent platform 2027' })).toHaveCount(1)
    await expect(recent.filter({ hasText: 'Costs' })).toHaveCount(1)
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await expect(page.locator('.k-menu')).toHaveCount(0)

    // By the keyboard: the strip is reached, and the keys of the stage's right-click menu open the menu of the tab that has the keyboard.
    await page.keyboard.press('ControlOrMeta+Alt+t')
    await expect.poll(() => tabs(page)).toEqual(['Plan', 'Untitled diagram*'])
    const onTab = () => page.evaluate(() => document.activeElement?.getAttribute('role') === 'tab' && document.activeElement.closest('.doc-tabs') !== null)
    await page.keyboard.press('F6')
    for (let press = 0; press < 40 && !(await onTab()); press++) await page.keyboard.press('Tab')
    await expect(page.locator(`${TAB}:focus`)).toHaveText('Untitled diagram')
    await page.keyboard.press('Alt+Shift+Enter')
    await expect(menu(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await expect(page.locator(`${TAB}:focus`)).toHaveText('Untitled diagram')
    await page.keyboard.press('Alt+Shift+Enter')
    await expect(menu(page)).toBeVisible()
    // Down walks the rows: “New tab”, “Duplicate tab”, “Pin tab”, “Close”.
    for (let down = 0; down < 4; down++) await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect.poll(() => tabs(page)).toEqual(['Plan*'])
  })

  test(`${ui}: a pinned tab stands first, narrow, with the sign of a pin and no cross; Close other tabs leaves it open; after a reload it is pinned again; Unpin tab gives it its cross back`, async ({ page }) => {
    // A long road: four diagrams, a reload and eight tabs.
    test.slow()
    await openApp(page, query)
    await change(page)
    await openFile(page, 'Plan')
    await openFile(page, 'Costs')
    await change(page)
    expect(await tabs(page)).toEqual(['Agent platform 2027', 'Plan', 'Costs*'])
    const before = await tabBoxes(page)
    expect(before.map((tab) => [tab.pinned, tab.sign, tab.cross])).toEqual([[false, false, true], [false, false, true], [false, false, true]])

    // “Costs” is pinned from its own menu: it moves left of “Plan”, is as wide as a tab at its narrowest, wears the sign and loses its cross.
    await chooseOn(page, 'Costs', 'tabs.pin')
    await chooseOn(page, 'Agent platform 2027', 'tabs.pin')
    await expect.poll(() => tabs(page)).toEqual(['Costs*', 'Agent platform 2027', 'Plan'])
    const after = await tabBoxes(page)
    expect(after.map((tab) => [tab.pinned, tab.sign, tab.cross, tab.width])).toEqual([[true, true, false, 90], [true, true, false, 90], [false, false, true, after[2].width]])
    expect(after[0].left).toBe(before[0].left)
    await tabNamed(page, 'Costs').hover()
    await expect(page.locator('.doc-tabs__tip')).toContainText('Pinned.')
    await rightClick(page, tabNamed(page, 'Costs'))
    expect(await rowsShown(page)).toEqual(['New tab', 'Duplicate tab', 'Unpin tab', 'Close', 'Close other tabs', 'Close tabs to the right'])
    await page.keyboard.press('Escape')

    // With every other tab pinned “Close other tabs” is grey and says why; with one more tab it closes that one and leaves the pinned.
    await rightClick(page, tabNamed(page, 'Plan'))
    await expect(row(page, 'tabs.closeOthers')).toHaveAttribute('aria-disabled', 'true')
    await expect(row(page, 'tabs.closeOthers')).toContainText('The other tabs are pinned')
    await page.keyboard.press('Escape')
    await openFile(page, 'Roadmap')
    expect(await tabs(page)).toEqual(['Costs', 'Agent platform 2027', 'Roadmap*', 'Plan'])
    await chooseOn(page, 'Roadmap', 'tabs.closeOthers')
    await expect.poll(() => tabs(page)).toEqual(['Costs', 'Agent platform 2027', 'Roadmap*'])

    // After a reload, once the browser's row holds the pins: pinned as they were.
    await expect.poll(() => pinsKept(page)).toHaveLength(2)
    await page.reload()
    await page.waitForFunction(() => !!window.__app?.bridge?.root)
    await expect.poll(async () => (await tabBoxes(page)).filter((tab) => tab.pinned).map((tab) => tab.name)).toEqual(['Costs', 'Agent platform 2027'])
    expect((await tabBoxes(page)).slice(0, 2).map((tab) => [tab.sign, tab.cross, tab.width])).toEqual([[true, false, 90], [true, false, 90]])

    // Let go, it is the first of the tabs that are not pinned, with its cross.
    await chooseOn(page, 'Costs', 'tabs.unpin')
    const loose = await tabBoxes(page)
    expect(loose.slice(0, 2).map((tab) => [tab.name, tab.pinned, tab.cross])).toEqual([['Agent platform 2027', true, false], ['Costs', false, true]])

    // Eight tabs of which three are pinned, in a window 1,024 px wide: every tab and “+” stand whole.
    await page.setViewportSize({ width: 1024, height: 720 })
    const plus = page.locator('.doc-tabs__new')
    for (let open = await page.locator(TAB).count(); open < 8; open++) await page.keyboard.press('ControlOrMeta+Alt+t')
    await expect(page.locator(TAB)).toHaveCount(8)
    await chooseOn(page, 'Costs', 'tabs.pin')
    await chooseOn(page, 'Untitled diagram', 'tabs.pin')
    const eight = await tabBoxes(page)
    expect(eight.filter((tab) => tab.pinned)).toHaveLength(3)
    const plusBox = (await plus.boundingBox())!
    expect(Math.min(...eight.map((tab) => tab.left))).toBeGreaterThanOrEqual(0)
    expect(Math.max(plusBox.x + plusBox.width, ...eight.map((tab) => tab.right))).toBeLessThanOrEqual(1024)
    for (const tab of eight) expect(tab.width, tab.name).toBeGreaterThanOrEqual(90)
  })

  /** The key of “Close tab” in the caps of each keyboard, and the browser's own three chords by the held key of each. */
  const KEYBOARDS: Array<[platform: Platform, caps: RegExp, held: 'Control' | 'Meta']> = [
    ['windows', /(Alt.*Shift|Shift.*Alt).*W$/, 'Control'],
    ['mac', /(⌥\s*⇧|⇧\s*⌥)\s*W$/, 'Meta'],
  ]

  for (const [platform, caps, held] of KEYBOARDS) {
    test(`${ui}, on a ${platform} keyboard: the key of Close tab closes the tab in front and is shown in the caps of that keyboard on the row Close of the menu of the tab in front and on its row of File (in the simple UI: Close this drawing); the browser's own chords for a new tab, a new window and closing a tab arrive not cancelled and make and close no tab of the app; with a shape's name open the key closes nothing`, async ({ page }) => {
      await tellPlatform(page, platform)
      await openApp(page, query)
      await openFile(page, 'Plan', platform)
      await openFile(page, 'Costs', platform)
      expect(await tabs(page)).toEqual(['Agent platform 2027', 'Plan', 'Costs*'])

      // The caps on the menu of the tab in front, and none on the menu of a tab behind it.
      await rightClick(page, tabNamed(page, 'Costs'))
      await expect(row(page, 'tabs.close')).toContainText(caps)
      await page.keyboard.press('Escape')
      await rightClick(page, tabNamed(page, 'Plan'))
      await expect(row(page, 'tabs.close')).toHaveText('Close')
      await page.keyboard.press('Escape')
      // The same caps where the interface closes the drawing in front.
      if (simple) {
        await page.locator('[data-testid="lean-top"] .lean-name__button').click()
        await expect(page.locator('.k-menu').last().locator('[data-menu-command="tabs.close"]')).toContainText(caps)
      } else {
        await page.getByRole('menubar').getByRole('menuitem', { name: 'File', exact: true }).click()
        await expect(page.locator('.k-menu').last().locator('[data-menu-command="tabs.close"]')).toContainText(caps)
      }
      await page.keyboard.press('Escape')
      await expect(page.locator('.k-menu')).toHaveCount(0)

      // The browser's own chords reach the page not cancelled, and the app does nothing with them.
      await page.evaluate(() => {
        const heard: string[] = []
        window.addEventListener('keydown', (event) => {
          if ((event.ctrlKey || event.metaKey) && ['t', 'n', 'w'].includes(event.key.toLowerCase())) heard.push(`${event.key.toLowerCase()}:${event.defaultPrevented ? 'cancelled' : 'not cancelled'}`)
        })
        ;(window as unknown as { heard: string[] }).heard = heard
      })
      for (const key of ['t', 'n', 'w']) await page.keyboard.press(`${held}+${key}`)
      await expect.poll(() => page.evaluate(() => (window as unknown as { heard: string[] }).heard)).toEqual(['t:not cancelled', 'n:not cancelled', 'w:not cancelled'])
      expect(await tabs(page)).toEqual(['Agent platform 2027', 'Plan', 'Costs*'])

      // With a shape's name open the key closes nothing; once the name is closed it closes the tab in front.
      await page.evaluate(() => {
        const { useDoc, useUI } = window.__app
        const shape = Object.keys(useDoc.getState().doc.nodes)[0]
        useUI.getState().setEditing({ type: 'node', id: shape })
      })
      await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().editing !== null)).toBe(true)
      await pressChord(page, 'Alt+Shift+W', platform)
      await page.keyboard.press('Escape')
      await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().editing !== null)).toBe(false)
      expect(await tabs(page)).toEqual(['Agent platform 2027', 'Plan', 'Costs*'])
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
      await pressChord(page, 'Alt+Shift+W', platform)
      await expect.poll(() => tabs(page)).toEqual(['Agent platform 2027', 'Plan*'])
    })
  }
}
