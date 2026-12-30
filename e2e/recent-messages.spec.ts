import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { exampleCard } from './exampleCard.ts'
import { openApp } from './helpers.ts'

/*
 * What the app says when a diagram leaves File, Recent diagrams with changes that were never saved to a file
 * (before, many small messages popped up and went again, and nobody could tell whether they mattered or
 * what to do about them; a message that stays also needs a button that copies it): it says something
 * only where every place of the list is such work and another
 * changed diagram needs one; then one message that stays, says what to do, and can be copied. What only changes
 * how a drawing is looked at (a hidden layer) is no such work.
 */

/** The recent diagrams the browser keeps, newest first, a star on each that has changes never saved to a file. */
const listed = (page: Page) =>
  page.evaluate(() =>
    (JSON.parse(localStorage.getItem('superglass.recent.v1') ?? '[]') as Array<{ name: string; unsaved: boolean }>).map((entry) => `${entry.name}${entry.unsaved ? '*' : ''}`),
  )

const run = (page: Page, id: string) => page.evaluate((command) => window.__app.runCommand(command), id)

/** Six diagrams of a person's own, each changed and never saved: five on the list, the sixth on the stage; under them the example the app opened with. */
async function sixChangedDiagrams(page: Page): Promise<void> {
  for (let n = 1; n <= 6; n++) {
    await run(page, 'file.new')
    await page.evaluate((name) => {
      const store = window.__app.useDoc.getState()
      store.renameDocument(name)
      store.addNode({ kind: 'roundedBox', layerId: store.doc.layers[0].id, label: 'Step', x: 0, z: 0 })
    }, `Mine ${n}`)
  }
  await expect.poll(() => listed(page)).toEqual(['Mine 5*', 'Mine 4*', 'Mine 3*', 'Mine 2*', 'Mine 1*', FIRST])
}

const aboutTheList = (page: Page) => page.locator('.chrome-toast').filter({ hasText: /had to make way|is gone|are gone|no room left/ })

test('views, interfaces and a diagram that can be had again cost no changed diagram its place, and nothing is said of the list', async ({ page }) => {
  await openApp(page, 'mode=2d')
  await sixChangedDiagrams(page)
  for (const view of ['story', 'simulate', 'observe', 'bottleneck', 'build']) await run(page, `factory.view.${view}`)
  await page.keyboard.press('Shift+Digit0')
  await page.keyboard.press('Shift+Digit1')
  await run(page, 'view.3d')
  await run(page, 'view.2d')
  // The sixth is saved now, as far as the app knows: a file holds it, so the list need not.
  await page.evaluate(() => window.__app.useDoc.getState().markSaved())
  await page.getByRole('menubar').getByRole('menuitem', { name: 'File', exact: true }).click()
  await page.getByRole('menuitem', { name: /^New diagram/ }).click()
  await expect(page.locator('.chrome-toast__text').filter({ hasText: /^Started a new diagram\. The previous one is kept: File, Reopen previous\.$/ })).toBeVisible()

  // The five that are open in tabs take none of the list's places: the saved sixth has one, and no changed one left.
  expect(await listed(page)).toEqual(['Mine 6', 'Mine 5*', 'Mine 4*', 'Mine 3*', 'Mine 2*', 'Mine 1*', FIRST])
  await expect(aboutTheList(page)).toHaveCount(0)
})

test('a seventh changed diagram makes the list grow past its five places: all six stay, and nothing is said of the list', async ({ page }) => {
  await openApp(page, 'mode=2d')
  await sixChangedDiagrams(page)
  await page.getByRole('menubar').getByRole('menuitem', { name: 'File', exact: true }).click()
  await page.getByRole('menuitem', { name: /^New diagram/ }).click()

  await expect.poll(() => listed(page)).toEqual(['Mine 6*', 'Mine 5*', 'Mine 4*', 'Mine 3*', 'Mine 2*', 'Mine 1*', FIRST])
  await expect(aboutTheList(page)).toHaveCount(0)
})

test('a message that stays does not go by itself, and is copied by keys', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await openApp(page, 'mode=2d')
  const words = 'broken.json is not a Superglass diagram. Open a file saved from Superglass (its name ends in .superglass.json).'
  await say(page, words, 'error')
  const said = page.locator('.chrome-toast').filter({ hasText: 'broken.json' })
  await expect(said).toHaveCount(1)
  // It does not go by itself: it is there after the longest time a message is given to be read.
  await page.waitForTimeout(7000)
  await expect(said).toBeVisible()

  await said.focus()
  await page.keyboard.press('Tab')
  const copy = page.getByRole('button', { name: 'Copy this message' })
  await expect(copy).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Copied', exact: true })).toHaveText('Copied')
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(words)
  // Said in the button itself, by no second message, and the message is still there.
  await expect(page.locator('.chrome-toast').filter({ hasText: /Copied/ })).toHaveCount(0)
  await expect(said).toBeVisible()
  await expect(copy).toBeVisible()
})

/** File, Browse examples, and a click on an example, by the pointer. */
async function openExample(page: Page, name: string): Promise<void> {
  await page.getByRole('menubar').getByRole('menuitem', { name: 'File', exact: true }).click()
  await page.getByRole('menuitem', { name: /^Browse examples/ }).click()
  await (await exampleCard(page, name)).click()
  await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().doc.name)).toBe(name)
}

/** Six examples a person walks through, in the order they are opened. */
const WALK = ['Ticket to merged pull request', 'Review becomes the bottleneck', 'Every email, filtered, answered', 'An alarm at 2 a.m.', 'Delivery workflow in layers', 'Event pipeline']

/** The example a first visit shows: the walk begins on it. */
const FIRST = 'Agent platform 2027'

/**
 * Does `act` in the example a first visit shows and in each of the first five of the walk: six diagrams that
 * the stage marks as changed, for the list's five places, so the sixth opening is where one has to leave.
 */
async function walkExamples(page: Page, act: () => Promise<void>): Promise<void> {
  expect(await page.evaluate(() => window.__app.useDoc.getState().doc.name)).toBe(FIRST)
  await act()
  for (const [n, name] of WALK.entries()) {
    await openExample(page, name)
    if (n < WALK.length - 1) await act()
  }
}

test('six examples opened one after the other with a layer hidden in each: no error, nothing is said to be lost, and each drawing was marked as changed', async ({ page }) => {
  await openApp(page, 'mode=2d')
  await walkExamples(page, async () => {
    const changed = await page.evaluate(() => {
      const store = window.__app.useDoc.getState()
      store.updateLayer(store.doc.layers[0].id, { visible: false })
      // The stage's own mark is as on main: a hidden layer is a change that Ctrl+S saves.
      return window.__app.useDoc.getState().dirty
    })
    expect(changed).toBe(true)
  })

  await expect(aboutTheList(page)).toHaveCount(0)
  await expect(page.locator('.chrome-toast-alert')).toHaveCount(0)
  // Each is kept as it was looked at, to come back to, and none as work that was never saved: all six, each in its tab.
  expect(await listed(page)).toEqual([...WALK.slice(0, 5).reverse(), FIRST])
})

test('six examples opened one after the other with a shape moved in each, then every tab pressed in turn: nothing leaves the list and nothing is said', async ({ page }) => {
  await openApp(page, 'mode=2d')
  await walkExamples(page, () =>
    page.evaluate(() => {
      const store = window.__app.useDoc.getState()
      const shape = Object.values(store.doc.nodes as Record<string, { id: string; position: { x: number; z: number } }>)[0]
      store.updateNode(shape.id, { position: { x: shape.position.x + 40, z: shape.position.z } })
    }),
  )

  await expect(aboutTheList(page)).toHaveCount(0)
  await expect.poll(() => listed(page)).toEqual([...WALK.slice(0, 5).reverse(), FIRST].map((name) => `${name}*`))
  // A walk through the tabs: a switch between tabs says nothing, and all seven are in the browser after it.
  const tabs = page.locator('.doc-tabs__tab')
  for (let at = 0; at < (await tabs.count()); at++) {
    await tabs.nth(at).locator('.doc-tabs__name').click()
    await expect(tabs.nth(at)).toHaveAttribute('data-front', 'true')
    await expect(aboutTheList(page)).toHaveCount(0)
    const onStage = await page.evaluate(() => window.__app.useDoc.getState().doc.name)
    expect([...(await listed(page)).map((name) => name.replace(/\*$/, '')), onStage].sort()).toEqual([FIRST, ...WALK].sort())
  }
})

/** Raises a message through the app's own store, as every part of the app does. */
const say = (page: Page, message: string, tone: 'info' | 'error') => page.evaluate(([words, as]) => window.__app.useUI.getState().toast(words, as as 'info' | 'error'), [message, tone])

/**
 * Where the two messages of these words stand, read in one look at the page: the one that stays and the one that
 * goes by itself, each as "x width", and whether the copy button is at the right of the message that stays.
 */
const placesOf = (page: Page, words: string) =>
  page.evaluate((said) => {
    const place = (el: Element | undefined) => {
      const box = el?.getBoundingClientRect()
      return box ? `${Math.round(box.x)} ${Math.round(box.width)}` : 'not up'
    }
    const up = [...document.querySelectorAll('.chrome-toast:not([data-leaving])')].filter((el) => el.querySelector('.chrome-toast__text')?.textContent === said)
    const stays = up.find((el) => el.hasAttribute('data-sticky'))
    const copy = stays?.closest('.chrome-toast-kept')?.querySelector('.chrome-toast-copy')?.getBoundingClientRect()
    return { stays: place(stays), passes: place(up.find((el) => !el.hasAttribute('data-sticky'))), copyAtItsRight: copy !== undefined && stays !== undefined && copy.x >= stays.getBoundingClientRect().right }
  }, words)

test('a message that stays stands where a passing message of the same words stands, with its copy button beside it', async ({ page }) => {
  await openApp(page, 'mode=2d')
  const long = 'This browser has no room left to keep "Mine 1" once this window is closed: to keep it, open it (File, Recent diagrams) and save it to a file (Ctrl+S).'
  for (const words of [long, 'broken.json is not a Superglass diagram. Open a file saved from Superglass (its name ends in .superglass.json).']) {
    // The same words once as an error and once as a message that goes by itself: the measure, which is as on main.
    await say(page, words, 'error')
    await say(page, words, 'info')
    // Once both are drawn: the same left edge and the same width, the whole width a message may have, and the
    // button takes no room from it.
    await expect
      .poll(async () => {
        const { stays, passes, copyAtItsRight } = await placesOf(page, words)
        return { stays, passes, sameEdgeAndWidth: stays === passes, copyAtItsRight }
      })
      .toEqual({ stays: expect.stringMatching(/ 520$/), passes: expect.stringMatching(/ 520$/), sameEdgeAndWidth: true, copyAtItsRight: true })
    const up = page.locator('.chrome-toast:not([data-leaving])')
    // One that stays goes by its cross, one that passes by Escape: a press on a message's words goes through it.
    await page.locator('.chrome-toast[data-sticky]:not([data-leaving]) .chrome-toast__close').click()
    while ((await up.count()) > 0) await up.first().press('Escape')
    await expect(page.locator('.chrome-toast')).toHaveCount(0)
  }
})

test('with four messages that stay up in Story, no view tab lies under a message', async ({ page }) => {
  await openApp(page, 'mode=2d')
  await run(page, 'factory.view.story')
  for (const n of [1, 2, 3, 4]) {
    await say(page, `Error ${n} of four that stay: long enough to take the whole width a message may have, and a second line of it, as an error that names a file does.`, 'error')
  }
  await expect(page.locator('.chrome-toast[data-sticky]')).toHaveCount(4)
  // Where they stand follows the page four times a second: looked at once they have come to rest.
  await page.waitForTimeout(600)
  for (const view of ['Story', 'Simulate', 'Observe', 'Bottleneck']) {
    const tab = page.getByTestId('factory-strip').getByRole('tab', { name: view, exact: true })
    const onTop = await tab.evaluate((el) => {
      const box = el.getBoundingClientRect()
      const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
      return top !== null && el.contains(top)
    })
    expect(onTop, `the tab ${view} is what the pointer meets at its middle`).toBe(true)
  }
})

test('twelve changed diagrams: no row of the menu is grey for want of a command, and the twelfth is opened by keys alone and holds its change', async ({ page }) => {
  await openApp(page, 'mode=2d')
  for (let n = 1; n <= 12; n++) {
    await run(page, 'file.new')
    await page.evaluate((name) => {
      const store = window.__app.useDoc.getState()
      store.renameDocument(name)
      store.addNode({ kind: 'roundedBox', layerId: store.doc.layers[0].id, label: `Step of ${name}`, x: 0, z: 0 })
    }, `Mine ${n}`)
  }
  await page.getByRole('menubar').getByRole('menuitem', { name: 'File', exact: true }).click()
  await page.getByRole('menuitem', { name: /^Recent diagrams/ }).hover()
  const submenu = page.getByRole('menu').last()
  // The diagram on the stage and the nine that have a command. Three more are in the whole list alone: two changed
  // diagrams and, last, the example the app opened with, which keeps its place while the list has room for it.
  await expect(submenu.getByRole('menuitem').filter({ hasText: /^Mine \d+/ })).toHaveCount(10)
  await expect(submenu.locator('[aria-disabled="true"]')).toHaveCount(1)
  await expect(submenu.getByRole('menuitem', { name: /^All recent diagrams… \(12\)/ })).toBeEnabled()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')

  await page.keyboard.press('/')
  await page.keyboard.type('all recent diagrams')
  await expect(page.getByRole('option').first()).toContainText('All recent diagrams…')
  await page.keyboard.press('Enter')
  const rows = page.locator('[data-recent-all]').getByRole('option')
  await expect(rows).toHaveCount(12)
  await expect(rows.first()).toBeFocused()
  for (let n = 0; n < 10; n++) await page.keyboard.press('ArrowDown')
  await expect(rows.nth(10)).toBeFocused()
  await expect(rows.nth(10)).toContainText('not saved')
  // The row is marked as work never saved by what the list itself says of it.
  await expect(rows.nth(10)).toHaveClass(/recent-all__row--unsaved/)
  await page.keyboard.press('Enter')
  const stage = () =>
    page.evaluate(() => {
      const { doc } = window.__app.useDoc.getState()
      return [doc.name, ...Object.values(doc.nodes).map((node) => (node as { label: string }).label)]
    })
  await expect.poll(stage).toEqual(['Mine 1', 'Step of Mine 1'])
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

// The app's own two numbers, said again here: a browser case can import neither module.
/** The most tabs the strip holds (`MAX_TABS` of src/docTabs/tabs.ts). */
const TABS = 100
/** The places of File, Recent diagrams for diagrams that are open in no tab (`RECENT_LIMIT` of src/persistence/recent.ts). */
const PLACES = 5
/** As many changed diagrams as the tabs and the list's places hold together: none of the places is left for a diagram that can be had again. */
const TABS_AND_PLACES = TABS + PLACES

test('as many changed diagrams as the tabs and the list’s places hold together: the example that can be had again makes way, every changed diagram stays, and nothing is said of the list', async ({ page }) => {
  // A long road: more than a hundred diagrams, each made and changed.
  test.slow()
  await openApp(page, 'mode=2d')
  await sixChangedDiagrams(page)
  const changeAnother = async (n: number): Promise<void> => {
    await run(page, 'file.new')
    await page.evaluate((name) => {
      const store = window.__app.useDoc.getState()
      store.renameDocument(name)
      store.addNode({ kind: 'roundedBox', layerId: store.doc.layers[0].id, label: 'Step', x: 0, z: 0 })
    }, `Mine ${n}`)
  }
  /** The changed diagrams that are not on the stage, newest first, as the list holds them. */
  const offStage = (changed: number): string[] => Array.from({ length: changed - 1 }, (_, older) => `Mine ${changed - 1 - older}*`)

  // One fewer: a changed diagram that is open in a tab takes none of the list's places, so the example still has its own.
  for (let n = 7; n < TABS_AND_PLACES; n++) await changeAnother(n)
  await expect.poll(() => listed(page)).toEqual([...offStage(TABS_AND_PLACES - 1), FIRST])
  // One more: the strip has no tab for all of them, those without one take the list's places, and the example that can be had again made way.
  await changeAnother(TABS_AND_PLACES)
  await expect.poll(() => listed(page)).toEqual(offStage(TABS_AND_PLACES))
  await expect(aboutTheList(page)).toHaveCount(0)
})

test('a double click that falls on a message is the stage’s: a shape is added under the message, its name box opens, and the message stands', async ({ page }) => {
  await openApp(page, 'mode=2d')
  await run(page, 'file.new')
  // Long enough to stand ten seconds: it goes by itself, and has nothing to press.
  const words = 'Names are drawn as the diagram has them, and a message that only says so is never in the way of a press. '.repeat(2).trim()
  await page.evaluate((message) => window.__app.useUI.getState().toast(message), words)
  const said = page.locator('.chrome-toast:not([data-leaving])', { hasText: words })
  await expect(said).toBeVisible()
  const box = (await said.boundingBox())!
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2)
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().editing !== null)).toBe(true)
  await expect(said).toHaveCount(1)
  await page.keyboard.type('Under')
  await page.keyboard.press('Enter')
  await expect.poll(() => page.evaluate(() => Object.values(window.__app.useDoc.getState().doc.nodes).map((node) => (node as { label: string }).label))).toEqual(['Under'])
})
