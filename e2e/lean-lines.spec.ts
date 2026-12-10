import { expect, test } from '@playwright/test'
import type { Locator, Page, Route } from '@playwright/test'
import { AGENT, AI_FACTORY, BASIC, BASIC_SAYS, bringsItBack, EXAMPLE_IN_FRONT, INSIDE, MENU, MENU_SAYS, MORE, NAME_LIST, NAME_SAYS, OUT, PLACE_SAYS, pressedShape, SAVES_A_FILE, THE_NAME } from '../src/factory/words/leanLines.ts'
import { NOW_SIMPLE, NOW_SIMPLE_AGAIN, SIMPLE_DID_NOT_LOAD, TO_CLASSIC, TO_SIMPLE, USE_CLASSIC } from '../src/factory/words/shellSwitch.ts'
import { keeping } from '../src/ui/chrome/keeping.ts'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/*
 * The two lines of words of the simple UI, UI-v2 (an interface made around what a person does, which a
 * newcomer finds less overwhelming): in the simple UI the top of the window is the top line ("Menu", the
 * drawing's name with its list, the seven places by their names, "Present", "Agent") and the place line (what
 * the open place is for; "Inside …" with "Out"; the scenario, what the run says, and 2D and 3D), in the cells of
 * the classic top bar and row of views, from the first frame of a load. Their folder is fetched when first
 * wanted: a page in the classic UI downloads none of it, and where it cannot be fetched the classic UI stays.
 * By real keys and a real pointer, at 1280 x 720. No case pins a place in px but the stage's box (1280 x 544
 * with the side panel away), the two cells' heights (74, the top line over the strip of open diagrams, and 36), "one left edge of “Build” in a window at a
 * size" and "inside the window". The two lines' words are read from their files and never typed again here.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** Where this browser keeps the choice (src/store/shellChoice.ts), and the size of the interface's text (src/ui/settings). */
const KEY = 'superglass.shell'
const TEXT_KEY = 'superglass.textSize'
const BUILD = 'sample=ai-software-factory&mode=2d'
const TOP = '[data-testid="lean-top"]'
const PLACE = '[data-testid="lean-place"]'
const TOOL_LINE = '[data-testid="lean-tools"]'
const STAGE = '[data-testid="stage"]'
const SAYS = `${PLACE} .lean-place__says`
const NAME = `${TOP} .lean-name__button`
/** The foot line, in the status bar's cell; in it the warning that work would be lost (the classic UI's badge, in the holder of the kept words) and “3D”. */
const FOOT = '[data-testid="lean-foot"]'
const WARNING = `${FOOT} .lean-foot__kept .chrome-keeping`
const THREE_D = `${FOOT} button[data-command="view.toggleMode"]`
const SWITCH = 'button.chrome-status__shell'
const SIDE = '.app__side'
/** The classic UI's top bar and row of views, while they are in the page. */
const CLASSIC_TOP = '.chrome-top'
const CLASSIC_ROW = '.factory-tabs'
/** The seven places, by the name each sentence begins with, in the top line's order. */
const SEVEN = Object.entries(PLACE_SAYS).map(([view, says]) => ({ view, name: says.slice(0, says.indexOf(':')), says }))
/** The nine menus of AI factory, as the classic menu bar names them. */
const MENUS = ['File', 'Edit', 'Insert', 'Arrange', 'Layers', 'View', 'Factory', 'Agent', 'Help']
/** A file of the two lines' folder by its address: under its folder on the development server, a chunk of its name on a built copy. */
const OF_FOLDER = /\/src\/ui\/lean\/|\/src\/factory\/words\/leanLines|\/assets\/lean-[\w-]+\.(js|css)/

const root = (page: Page) => page.locator('.app')
const inSimpleUI = (page: Page) => expect(root(page)).toHaveClass(/(^| )app--lean( |$)/)
const inClassicUI = (page: Page) => expect(root(page)).not.toHaveClass(/(^| )app--lean( |$)/)
/** A message that says the words; one that is on its way out is no longer said. */
const message = (page: Page, words: string) => page.locator('.chrome-toast:not([data-leaving])', { hasText: words })
const rowsOfList = (page: Page) => page.locator('.palette__rows [role="option"]')
const place = (page: Page, name: string) => page.locator(TOP).getByRole('tab', { name, exact: true })
const lists = (page: Page) => page.locator('.k-menu')
/** The rows of the list that was opened last. */
const rowsOf = (page: Page) => lists(page).last().locator(':scope > [role^="menuitem"]')
/** Two frames: the window is laid out again after a part went or came. */
const settled = (page: Page) => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
const box = async (locator: Locator): Promise<[number, number, number, number]> => {
  const { x, y, width, height } = (await locator.boundingBox())!
  return [x, y, width, height].map((n) => Math.round(n * 10) / 10) as [number, number, number, number]
}
const titleOf = (page: Page, id: string): Promise<string> => page.evaluate((command) => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === command)!.title, id)

/**
 * Every view has said what it puts in its places: the views' files arrive after the page has started, later on
 * the development server than on a built copy, and a case that reads a view's parts or the run waits for them.
 */
const viewsHaveSaid = (page: Page) =>
  page.waitForFunction(() => {
    const app = window.__app
    const ids = (app.allCommands() as Array<{ id: string }>).map((command) => command.id)
    return ['build.', 'story.', 'simulate.', 'observe.', 'bottleneck.'].every((view) => ids.some((id) => id.startsWith(view))) && app.movie !== undefined
  })

async function opened(page: Page, query: string): Promise<string[]> {
  const errors = await openApp(page, query)
  await viewsHaveSaid(page)
  await viewAtRest(page)
  return errors
}

/** The page at another address, as `openApp` waits for it: what the browser kept is what it kept. */
async function gone(page: Page, query: string): Promise<void> {
  await page.goto(`/?${query}`)
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  await page.evaluate(() => document.fonts.ready)
  await viewsHaveSaid(page)
  await viewAtRest(page)
}

/** Both lines stand, with their sheet: the top line is one row of 44 px over the strip of open diagrams in their cell of 74, the place line in its 36. */
async function twoLinesStand(page: Page): Promise<void> {
  await expect(page.locator(TOP)).toBeVisible()
  await expect(page.locator(PLACE)).toBeVisible()
  expect([(await box(page.locator('.app__top')))[3], (await box(page.locator('.app__strip')))[3]], 'the two cells’ heights').toEqual([74, 36])
  expect(await page.locator(TOP).evaluate((top) => getComputedStyle(top).display), 'the top line has its sheet').toBe('flex')
}

/** One press of the pointer on what the locator finds: it travels there, as a hand's does, and presses where it rests. */
async function press(page: Page, on: Locator): Promise<void> {
  const [x, y, width, height] = await box(on)
  const at = { x: x + width / 2, y: y + height / 2 }
  await page.mouse.move(at.x - 50, Math.max(4, at.y + 30), { steps: 3 })
  await page.mouse.move(at.x, at.y, { steps: 5 })
  await page.mouse.down()
  await page.mouse.up()
  await settled(page)
}

/** The switch by the status bar's button: to the simple UI, where both lines then stand, or back. */
async function switchTo(page: Page, shell: 'simple' | 'classic'): Promise<void> {
  await expect(page.locator(SWITCH)).toHaveText(shell === 'simple' ? TO_SIMPLE : TO_CLASSIC)
  await press(page, page.locator(SWITCH))
  if (shell === 'simple') {
    await inSimpleUI(page)
    await twoLinesStand(page)
  } else {
    await inClassicUI(page)
    await expect(page.locator(CLASSIC_TOP)).toBeVisible()
  }
  await viewAtRest(page)
}

/** The controls of the top line, left to right: each one's words in sight, its box, and whether its words are cut. */
const controls = (page: Page) =>
  page.locator(TOP).evaluate((top) =>
    [...top.querySelectorAll<HTMLElement>('button')].map((button) => {
      const words = [...button.querySelectorAll<HTMLElement>('*')].filter((one) => one.children.length === 0 && one.getClientRects().length > 0 && (one.textContent ?? '').trim() !== '' && one.closest('[aria-hidden="true"]') === null)
      const own = [...button.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim() !== '').map((node) => node.textContent!.trim())
      const rect = button.getBoundingClientRect()
      return { words: [...own, ...words.map((one) => one.textContent!.trim())].join(' '), left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, cut: button.scrollWidth > button.clientWidth + 1, warning: button.classList.contains('chrome-keeping') }
    }),
  )
/** The left edge of "Build" in the top line. */
const buildAt = async (page: Page): Promise<number> => (await box(place(page, SEVEN[0].name)))[0]
const drawingName = (page: Page): Promise<string> => page.evaluate(() => window.__app.useDoc.getState().doc.name)
/** A shape of the drawing by its name: its id. */
const shapeCalled = (page: Page, label: string): Promise<string> => page.evaluate((name) => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((node) => node.label === name)!.id, label)
/** One change, as a person makes it: a shape pressed, then moved by one arrow key. */
async function oneChange(page: Page, label = 'Review agent'): Promise<void> {
  const at = await shapeOnPage(page, await shapeCalled(page, label))
  await page.mouse.move(at.x - 40, at.y - 30, { steps: 3 })
  await page.mouse.move(at.x, at.y, { steps: 5 })
  await page.mouse.down()
  await page.mouse.up()
  await page.keyboard.press('ArrowRight')
  await page.waitForFunction(() => window.__app.useDoc.getState().dirty === true)
  await viewAtRest(page)
}
/** What a control says at a rest of the pointer. */
async function atRest(page: Page, on: Locator): Promise<Locator> {
  const [x, y, width, height] = await box(on)
  await page.mouse.move(x + width / 2 - 30, y + height + 40, { steps: 2 })
  await page.mouse.move(x + width / 2, y + height / 2, { steps: 4 })
  const tip = page.locator('.k-tooltip').last()
  await expect(tip).toBeVisible()
  return tip
}
/** The list of commands with `typed` in it: its first row's title. */
async function firstRowFor(page: Page, typed: string): Promise<string> {
  await page.keyboard.press('ControlOrMeta+k')
  await expect(rowsOfList(page).first()).toBeVisible()
  await page.keyboard.type(typed)
  await expect(rowsOfList(page).first().locator('.palette__title')).toHaveText(typed)
  return rowsOfList(page).first().locator('.palette__title').innerText()
}
/** The requests of the two lines' folder: refused, or counted and let through. A file is the folder's by its address, or by what it holds (the place line's words, the top line's class). */
async function folderRequests(page: Page, refuse: () => boolean): Promise<string[]> {
  const seen: string[] = []
  await page.route(/\.(js|css|ts|tsx)(\?.*)?$/, async (route: Route) => {
    const url = route.request().url()
    if (OF_FOLDER.test(url)) {
      seen.push(url)
      return refuse() ? route.abort() : route.continue()
    }
    // A built copy names its files by what they hold: one of them is the folder's by its words or by its rules.
    if (!/\/assets\//.test(url)) return route.continue()
    const response = await route.fetch()
    const body = await response.text()
    if (!body.includes(PLACE_SAYS.observe) && !body.includes('.lean-top')) return route.fulfill({ response })
    seen.push(url)
    return refuse() ? route.abort() : route.fulfill({ response })
  })
  return seen
}
/** Laid before the page loads: from its first node on, whether a node of the classic top was ever in the page, what the first root held, and the stage's box in every frame. */
function watchTheFirstFrames(): void {
  const seen = { classicTop: 0, firstRoot: null as null | { top: boolean; place: boolean; row: number; display: string }, stage: [] as string[] }
  ;(window as unknown as { __firstFrames: typeof seen }).__firstFrames = seen
  new MutationObserver(() => {
    if (document.querySelector('.chrome-top, .factory-tabs')) seen.classicTop += 1
    const app = document.querySelector('.app')
    if (app && seen.firstRoot === null) {
      const top = app.querySelector<HTMLElement>('[data-testid="lean-top"]')
      seen.firstRoot = { top: top !== null, place: app.querySelector('[data-testid="lean-place"]') !== null, row: top ? Math.round(top.parentElement!.getBoundingClientRect().height) : 0, display: top ? getComputedStyle(top).display : '' }
    }
  }).observe(document, { childList: true, subtree: true })
  const look = (): void => {
    const stage = document.querySelector('[data-testid="stage"]')?.getBoundingClientRect()
    if (stage) {
      const now = [stage.x, stage.y, stage.width, stage.height].map((n) => Math.round(n)).join(' ')
      if (seen.stage[seen.stage.length - 1] !== now) seen.stage.push(now)
    }
    requestAnimationFrame(look)
  }
  requestAnimationFrame(look)
}
const firstFrames = (page: Page) => page.evaluate(() => (window as unknown as { __firstFrames: { classicTop: number; firstRoot: unknown; stage: string[] } }).__firstFrames)
const commandIds = (page: Page): Promise<string[]> => page.evaluate(() => (window.__app.allCommands() as Array<{ id: string }>).map((command) => command.id).sort())
/** The controls a person has in sight: every button, tab, switch and field that is drawn in the window. */
const inSight = (page: Page, within = 'body') =>
  page.locator(within).evaluate((scope) => [...scope.querySelectorAll<HTMLElement>('button, [role="tab"], [role="radio"], input, select, textarea, a[href]')].filter((one) => one.getClientRects().length > 0 && getComputedStyle(one).visibility !== 'hidden' && one.getBoundingClientRect().width > 4).length)
/** The size of the interface's text, kept before the page loads; and the window's. */
async function at(page: Page, width: number, height: number, text: string, query: string): Promise<void> {
  await page.setViewportSize({ width, height })
  await page.evaluate(([key, size]) => (size === '100' ? window.localStorage.removeItem(key) : window.localStorage.setItem(key, JSON.stringify({ step: size }))), [TEXT_KEY, text] as const)
  await gone(page, query)
  await twoLinesStand(page)
}

test('the two lines stand after the switch: twelve controls in the top line, each a word, and the place line says what Build is for; the classic top bar and row of views are not in the page, and the stage is where the room left it; the switch back brings the classic top as it was', { tag: '@smoke' }, async ({ page }) => {
  const errors = await opened(page, BUILD)
  const classic = (selector: string) => page.locator(selector).evaluate((part) => [...part.querySelectorAll('button, [role="tab"], [role="radio"]')].map((one) => { const r = one.getBoundingClientRect(); return [Math.round(r.x * 10) / 10, Math.round(r.y * 10) / 10, Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10].join(' ') }))
  const before = [await classic(CLASSIC_TOP), await classic('.factory-strip')]
  await switchTo(page, 'simple')
  const twelve = await controls(page)
  expect(twelve.map((one) => one.words)).toEqual([MENU, await drawingName(page), BASIC, ...SEVEN.map((one) => one.name), 'Present', AGENT])
  expect(twelve.every((one, i) => one.right <= 1280 && (i === 0 || one.left >= twelve[i - 1].right - 0.5)), 'each stands after the one before it, inside the window').toBe(true)
  await expect(place(page, SEVEN[0].name)).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator(SAYS)).toHaveText(PLACE_SAYS.build)
  expect(PLACE_SAYS.build).not.toMatch(/\d/)
  // Build's place line draws no picker: the scenario is a row of "More" there (e2e/lean-build.spec.ts).
  await expect(page.locator(`${PLACE} [data-testid="scenario-picker"]`)).toHaveCount(0)
  // Before a run the sample's chip holds nothing (nothing in it will not run or is worth fixing): it is in the line and has no size.
  await expect(page.locator(`${PLACE} [data-testid="run-chip"]`)).toHaveText('')
  // Build's sentence is followed by its counts; 2D and 3D are one button of the foot line.
  await expect(page.locator(`${PLACE} .lean-place__counts`)).toHaveText(/^\d+ shapes, \d+ connectors\.$/)
  await expect(page.locator(`${PLACE} [role="radio"]`)).toHaveCount(0)
  await expect(page.locator(THREE_D)).toHaveText('3D')
  await expect(page.locator(`${CLASSIC_TOP}, ${CLASSIC_ROW}`)).toHaveCount(0)
  expect((await box(page.locator(STAGE))).slice(2), 'the stage’s box').toEqual([1280, 544])
  await switchTo(page, 'classic')
  await expect(page.locator(`${TOP}, ${PLACE}`)).toHaveCount(0)
  expect([await classic(CLASSIC_TOP), await classic('.factory-strip')], 'the classic top bar and row of views, child by child').toEqual(before)
  expect(errors).toEqual([])
})

test('before the first Play the run chip holds no headline, in the classic strip and in the simple UI’s place line, and “More” stands where it stood; after Play it reads the run’s headline', async ({ page }) => {
  const errors = await opened(page, BUILD)
  const chip = (line: string) => page.locator(`${line} [data-testid="run-chip"]`)
  const headline = (line: string) => page.locator(`${line} [data-testid="run-chip-headline"]`)
  // The sample has nothing that will not run and nothing worth fixing: the chip is in each line and holds nothing.
  await expect(chip('[data-testid="factory-strip"]')).toHaveText('')
  await expect(headline('[data-testid="factory-strip"]')).toHaveCount(0)
  await switchTo(page, 'simple')
  await expect(chip(PLACE)).toHaveText('')
  await expect(headline(PLACE)).toHaveCount(0)
  const more = page.locator(`${PLACE} [data-testid="lean-more"] button`)
  await expect(more).toHaveText(MORE)
  const stood = await box(more)
  expect(stood[0] + stood[2], '“More” is whole inside the window').toBeLessThanOrEqual(1280)
  await page.keyboard.press('p')
  await expect(headline(PLACE)).toHaveText(/^Done in /, { timeout: 60_000 })
  expect(await box(more), '“More” beside a headline stands where it stood beside none').toEqual(stood)
  expect(errors).toEqual([])
})

test('each of the seven places opens by one press on its name and is then lit, and the place line reads its sentence; the views’ keys light the place of their view; and at a rest a place says its sentence and its key', { tag: '@smoke' }, async ({ page }) => {
  const errors = await opened(page, `${BUILD}&shell=lean`)
  await twoLinesStand(page)
  for (const { view, name, says } of [...SEVEN.slice(1), SEVEN[0]]) {
    await press(page, place(page, name))
    await page.waitForFunction((open) => window.__app.useUI.getState().factoryView === open, view)
    await expect(place(page, name)).toHaveAttribute('aria-selected', 'true')
    await expect(page.locator(SAYS)).toHaveText(says)
  }
  for (const [key, name] of [['Shift+2', 'Story'], ['Shift+3', 'Simulate'], ['Shift+4', 'Observe'], ['Alt+Shift+5', 'Bottleneck'], ['Shift+1', 'Build']] as const) {
    await page.keyboard.press(key)
    await expect(place(page, name), key).toHaveAttribute('aria-selected', 'true')
  }
  const tip = await atRest(page, place(page, 'Observe'))
  await expect(tip).toContainText(PLACE_SAYS.observe)
  await expect(tip.locator('.k-kbd__key').last()).toHaveText('4')
  expect(errors).toEqual([])
})

test('a switch of interface in each of the seven views and back lands on the same view: its place is lit in the simple UI, its tab back in the classic UI', async ({ page }) => {
  const errors = await opened(page, BUILD)
  for (const { view, name } of SEVEN) {
    await page.locator(CLASSIC_ROW).getByRole('tab', { name, exact: true }).click()
    await page.waitForFunction((open) => window.__app.useUI.getState().factoryView === open, view)
    await viewAtRest(page)
    await switchTo(page, 'simple')
    await expect(place(page, name), `${name} in the simple UI`).toHaveAttribute('aria-selected', 'true')
    await switchTo(page, 'classic')
    await expect(page.locator(CLASSIC_ROW).getByRole('tab', { name, exact: true }), `${name} back in the classic UI`).toHaveAttribute('aria-selected', 'true')
  }
  expect(errors).toEqual([])
})

test('“Menu” holds the nine menus by name, and View, Interface ends with the way back; its key opens the list with its first row lit, after a switch and after a load in the simple UI, and the list of commands has “Open the menu bar” there; back in the classic UI the key opens File', async ({ page }) => {
  const errors = await opened(page, BUILD)
  await switchTo(page, 'simple')
  const menu = page.locator(TOP).getByRole('button', { name: MENU, exact: true })
  await menu.click()
  await expect(rowsOf(page)).toHaveText(MENUS)
  await page.getByRole('menuitem', { name: 'View', exact: true }).hover()
  await page.getByRole('menuitem', { name: /^Interface/ }).hover()
  await expect(lists(page)).toHaveCount(3)
  await expect(rowsOf(page).last()).toHaveText(USE_CLASSIC)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(lists(page)).toHaveCount(0)
  const byItsKey = async (where: string): Promise<void> => {
    await page.keyboard.press('Alt+/')
    await expect(lists(page), where).toHaveCount(1)
    await expect(rowsOf(page), where).toHaveText(MENUS)
    await expect(page.locator('.k-menu[aria-activedescendant], .k-menu [aria-activedescendant]'), `${where}: a row is lit`).toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect(lists(page)).toHaveCount(0)
  }
  await byItsKey('after a switch')
  const title = await titleOf(page, 'help.menuBar')
  expect(await firstRowFor(page, title)).toBe(title)
  await page.keyboard.press('Escape')
  await gone(page, `${BUILD}&shell=lean`)
  await twoLinesStand(page)
  await byItsKey('after a load in the simple UI')
  await switchTo(page, 'classic')
  await page.keyboard.press('Alt+/')
  await expect(page.locator('[data-menu="file"]')).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('Escape')
  expect(errors).toEqual([])
})

/** The words of the name’s list’s eight rows, which stand whatever is open; and the word of the row it gains while more than one drawing is open. */
const { close: CLOSE_DRAWING, ...ALWAYS_IN_LIST } = NAME_LIST
/** The simple UI's road to a drawing that was put away, and a sentence of the classic UI by that road (src/factory/words/reworded.ts). */
const ROAD = `${THE_NAME}, ${NAME_LIST.recent}`
const byRoad = (classic: string): string => classic.replace('File, Recent diagrams', ROAD)

test('at a rest “Menu” says that it holds every menu of the app, with the key that opens it and no function key, and the drawing’s name says what its list holds; neither says anything while its own list is open, where the tip would lie on the list', async ({ page }) => {
  const errors = await opened(page, `${BUILD}&shell=lean`)
  await twoLinesStand(page)
  const menu = page.locator(`${TOP} .lean-top__menu`)
  const name = page.locator(`${TOP} .lean-name`)
  const said = await atRest(page, menu)
  await expect(said).toContainText(MENU_SAYS)
  await expect(said.locator('.k-kbd__key').last()).toHaveText('/')
  await expect(said).not.toContainText(/F\d/)
  // The example's name is whole at this size and no other drawing is open: the tip is the one sentence.
  await expect(await atRest(page, name)).toHaveText(NAME_SAYS)
  for (const holder of [menu, name]) {
    const button = holder.locator('button')
    await button.click()
    await expect(lists(page)).toHaveCount(1)
    const [x, y, width, height] = await box(holder)
    // Watched in the page from before the pointer comes back: every tip that is drawn while the list is open.
    await page.evaluate(() => {
      const seen = window as unknown as { __tips: number }
      seen.__tips = 0
      new MutationObserver(() => (seen.__tips += document.querySelectorAll('.k-tooltip').length)).observe(document.body, { childList: true, subtree: true })
    })
    // Down into the list and back onto the button, as a hand goes that closes the list by its button; it rests there for longer than a tip waits.
    await page.mouse.move(x + width / 2, y + height + 30, { steps: 3 })
    await page.mouse.move(x + width / 2, y + height / 2, { steps: 4 })
    await page.evaluate(
      () =>
        new Promise<void>((done) => {
          const until = performance.now() + 1000
          const look = () => (performance.now() < until ? requestAnimationFrame(look) : done())
          requestAnimationFrame(look)
        }),
    )
    expect(await page.evaluate(() => (window as unknown as { __tips: number }).__tips), 'tips drawn on the open list').toBe(0)
    await button.click()
    await expect(lists(page)).toHaveCount(0)
  }
  expect(errors).toEqual([])
})

test('the name’s list has its eight rows in order; “Rename” lays the field in the top line, Enter keeps the name and the browser tab’s title follows, Escape puts the old one back; by keys alone the keyboard is on the name’s button again; and “Export…” opens the Export dialog', async ({ page }) => {
  const errors = await opened(page, `${BUILD}&shell=lean`)
  await twoLinesStand(page)
  const name = page.locator(NAME)
  const field = page.locator(`${TOP} input[aria-label="Diagram name"]`)
  const row = (words: string) => rowsOf(page).filter({ hasText: words })
  await name.click()
  await expect(rowsOf(page)).toHaveCount(8)
  await expect(rowsOf(page).locator('.k-menu__label')).toHaveText(Object.values(ALWAYS_IN_LIST))
  await row(NAME_LIST.rename).click()
  await expect(field).toBeFocused()
  await page.keyboard.type('Orders of the day')
  await page.keyboard.press('Enter')
  await expect(name).toHaveText('Orders of the day')
  await expect(page).toHaveTitle(/^Orders of the day /)
  await name.click()
  await row(NAME_LIST.rename).click()
  await expect(field).toBeFocused()
  await page.keyboard.type('Something else')
  await page.keyboard.press('Escape')
  await expect(name).toHaveText('Orders of the day')
  // By keys alone: the keyboard on the name, Enter opens its list with "Rename" lit, Enter, a name, Enter.
  await name.focus()
  await page.keyboard.press('Enter')
  await expect(lists(page)).toHaveCount(1)
  await page.keyboard.press('Enter')
  await expect(field).toBeFocused()
  await page.keyboard.type('Typed by keys')
  await page.keyboard.press('Enter')
  await expect(name).toHaveText('Typed by keys')
  await expect(name).toBeFocused()
  await name.click()
  await row(NAME_LIST.export).click()
  await expect(page.getByRole('dialog', { name: 'Export' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('two drawings open: after one change the warning stands beside the name; “New drawing” costs the stage no height, and the name’s button wears the mark of the drawing behind it and says where its changes are kept; that drawing is a row of the list, a press brings it back with its shapes and its Undo step, and the key of “Go to tab 2” brings the other', async ({ page }) => {
  const errors = await opened(page, `${BUILD}&shell=lean`)
  await twoLinesStand(page)
  const first = await drawingName(page)
  const shapes = await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes).length)
  await oneChange(page)
  await expect(page.locator(WARNING)).toBeVisible()
  const stage = await box(page.locator(STAGE))
  await page.locator(NAME).click()
  await rowsOf(page).filter({ hasText: NAME_LIST.newDrawing }).click()
  await page.waitForFunction((name) => window.__app.useDoc.getState().doc.name !== name, first)
  await viewAtRest(page)
  expect(await box(page.locator(STAGE)), 'the stage with two drawings open').toEqual(stage)
  await expect(page.locator(WARNING)).toHaveCount(0)
  const wrap = page.locator(`${TOP} .lean-name`)
  const mark = await wrap.getAttribute('data-mark')
  expect(['pageOnly', 'changes'], 'the name’s button wears the mark').toContain(mark)
  test.info().annotations.push({ type: 'the mark of an example opened by its link, once behind the name', description: String(mark) })
  await page.locator(NAME).click()
  const behind = rowsOf(page).filter({ hasText: first })
  // Under its name the row says where its changes are kept: the strip's own sentence, read back from the strip at this case's end.
  const kept = await behind.locator('.k-menu__desc').innerText()
  expect(kept.trim()).not.toBe('')
  await page.keyboard.press('Escape')
  const tip = await atRest(page, wrap)
  await expect(tip).toContainText(first)
  await expect(tip).toContainText(kept)
  await page.locator(NAME).click()
  await behind.click()
  await page.waitForFunction((name) => window.__app.useDoc.getState().doc.name === name, first)
  await expect(page.locator(NAME)).toHaveText(first)
  // Once it has been behind the name this browser keeps it, as in the classic UI: the address no longer names the example.
  await expect(page.locator(WARNING)).toHaveCount(0)
  expect(await page.evaluate(() => [Object.keys(window.__app.useDoc.getState().doc.nodes).length, window.__app.useDoc.getState().past.length > 0])).toEqual([shapes, true])
  await page.keyboard.press('Alt+ControlOrMeta+2')
  await page.waitForFunction((name) => window.__app.useDoc.getState().doc.name !== name, first)
  await expect(page.locator(WARNING)).toHaveCount(0)
  await switchTo(page, 'classic')
  // The classic strip says the same of that drawing by its own road, File, Recent diagrams.
  const onStrip = await page.locator('.doc-tabs [role="tab"]', { hasText: first }).getAttribute('aria-description')
  expect(byRoad(onStrip ?? ''), 'the row said the strip’s sentence, by the simple UI’s road').toBe(kept)
  expect(errors).toEqual([])
})

test('the words on whether changes are kept say one thing: of an example opened by its link the foot line says that a reload loses them, in words before a change and on the red button after one; behind a new drawing its row says that this browser keeps them, by the road of the drawing’s name and “Recent”; closed by its row the line says the same road and the key that brings it back, and that key brings it back with its change, kept', async ({ page }) => {
  const errors = await opened(page, `${BUILD}&shell=lean`)
  await twoLinesStand(page)
  const first = await drawingName(page)
  const kept = page.locator(`${FOOT} .lean-foot__kept`)
  await expect(kept).toHaveText(EXAMPLE_IN_FRONT.untouched.label)
  await oneChange(page)
  await expect(page.locator(WARNING)).toHaveText(EXAMPLE_IN_FRONT.changed.label)
  await expect(await atRest(page, kept)).toContainText(EXAMPLE_IN_FRONT.changed.detail)
  // Behind a new drawing this browser keeps it, and its row says so.
  await page.locator(NAME).click()
  await rowsOf(page).filter({ hasText: NAME_LIST.newDrawing }).click()
  await page.waitForFunction((name) => window.__app.useDoc.getState().doc.name !== name, first)
  await viewAtRest(page)
  await page.locator(NAME).click()
  // The strip's own sentence (the unit cases hold its letters), by the simple UI's road and not through "File".
  const under = rowsOf(page).filter({ hasText: first }).locator('.k-menu__desc')
  await expect(under).toContainText(`: ${ROAD}.`)
  await expect(under).not.toContainText('File,')
  // In front again and closed by its row: the line names the road, and the key of "Reopen previous diagram".
  await rowsOf(page).filter({ hasText: first }).click()
  await page.waitForFunction((name) => window.__app.useDoc.getState().doc.name === name, first)
  await page.locator(NAME).click()
  await rowsOf(page).filter({ hasText: CLOSE_DRAWING }).click()
  await page.waitForFunction((name) => window.__app.useDoc.getState().doc.name !== name, first)
  const said = page.locator(`${PLACE} .lean-place__voice`)
  await expect(said).toContainText(`“${first}” is closed. Its changes are kept: ${ROAD}.`)
  await expect(said).toContainText(bringsItBack('Z'))
  await page.keyboard.press('Alt+ControlOrMeta+z')
  await page.waitForFunction((name) => window.__app.useDoc.getState().doc.name === name, first)
  expect(await page.evaluate(() => window.__app.useDoc.getState().dirty), 'it came back with its change').toBe(true)
  await expect(kept).toHaveText(keeping({ dirty: true, browserCopy: 'kept', hasFile: false }).label)
  expect(errors).toEqual([])
})

test('two drawings open: the name’s list holds “Close this drawing” as its last row above the other drawing; a press closes the drawing in front, the other comes to the front, and the list is its eight rows again with no other drawing', async ({ page }) => {
  const errors = await opened(page, `${BUILD}&shell=lean`)
  await twoLinesStand(page)
  const first = await drawingName(page)
  const labels = rowsOf(page).locator('.k-menu__label')
  // A drawing with a change is kept behind the new one: one with none would give its place to it.
  await oneChange(page)
  await page.locator(NAME).click()
  await rowsOf(page).filter({ hasText: NAME_LIST.newDrawing }).click()
  await page.waitForFunction((name) => window.__app.useDoc.getState().doc.name !== name, first)
  await viewAtRest(page)
  await page.locator(NAME).click()
  await expect(labels).toHaveText([...Object.values(ALWAYS_IN_LIST), CLOSE_DRAWING, first])
  await rowsOf(page).filter({ hasText: CLOSE_DRAWING }).click()
  await page.waitForFunction((name) => window.__app.useDoc.getState().doc.name === name, first)
  await expect(page.locator(NAME)).toHaveText(first)
  await page.locator(NAME).click()
  await expect(labels).toHaveText(Object.values(ALWAYS_IN_LIST))
  await page.keyboard.press('Escape')
  expect(errors).toEqual([])
})

test('with two drawings open a rule stands above “Close this drawing”, between it and “Hand over a document…” and as wide as the rows: a press one row too low, on the rule, closes nothing', async ({ page }) => {
  const errors = await opened(page, `${BUILD}&shell=lean`)
  await twoLinesStand(page)
  const first = await drawingName(page)
  // A drawing with a change is kept behind the new one: one with none would give its place to it.
  await oneChange(page)
  await page.locator(NAME).click()
  await rowsOf(page).filter({ hasText: NAME_LIST.newDrawing }).click()
  await page.waitForFunction((name) => window.__app.useDoc.getState().doc.name !== name, first)
  await viewAtRest(page)
  const second = await drawingName(page)
  await page.locator(NAME).click()
  const rules = lists(page).last().locator(':scope > [role="separator"]')
  await expect(rules).toHaveCount(2)
  // The list stands still before its rows and its rule are read: while it grows into its place they move from one read to the next.
  await lists(page).last().evaluate((list) => Promise.all(list.getAnimations().map((one) => one.finished)))
  const above = await box(rowsOf(page).filter({ hasText: NAME_LIST.handOver }))
  const close = await box(rowsOf(page).filter({ hasText: CLOSE_DRAWING }))
  const [x, y, width, height] = await box(rules.first())
  expect(height, 'the rule is drawn').toBeGreaterThan(0)
  expect(y, 'the rule stands under “Hand over a document…”').toBeGreaterThanOrEqual(above[1] + above[3])
  expect(y + height, 'and above “Close this drawing”').toBeLessThanOrEqual(close[1])
  expect(width, 'as wide as the rows').toBeGreaterThanOrEqual(close[2])
  await page.mouse.move(x + width / 2, y + height / 2, { steps: 3 })
  await page.mouse.down()
  await page.mouse.up()
  await settled(page)
  // Of the name's own list: it stands after the press, with its row that closes, and both drawings are open still.
  // (On its way down the pointer crossed "Recent" and "Hand over a document…": a list that one of them opens beside it is theirs.)
  const own = lists(page).first().locator(':scope > [role^="menuitem"]')
  await expect(own.filter({ hasText: CLOSE_DRAWING }), 'the name’s list stands after a press on the rule').toBeVisible()
  await expect(own.filter({ hasText: first }), 'the other drawing is open still').toBeVisible()
  expect(await drawingName(page), 'and no drawing was closed').toBe(second)
  await page.keyboard.press('Escape')
  expect(errors).toEqual([])
})

test('the first frame of a load in the simple UI holds both lines with their sheet: no node of the classic top bar or row of views is ever in the page and the stage’s box does not move after its first frame, by the kept choice and by `shell=lean` in a browser that kept nothing; the list of commands holds the classic UI’s ids', async ({ page }) => {
  const errors = await opened(page, BUILD)
  const ids = await commandIds(page)
  await page.evaluate((key) => window.localStorage.setItem(key, 'lean'), KEY)
  await page.addInitScript(watchTheFirstFrames)
  for (const load of ['the kept choice', '`shell=lean`'] as const) {
    if (load === 'the kept choice') {
      await page.reload()
      await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
      await viewsHaveSaid(page)
    } else {
      await page.evaluate(() => window.localStorage.clear())
      await gone(page, `${BUILD}&shell=lean`)
    }
    await twoLinesStand(page)
    await viewAtRest(page)
    const seen = await firstFrames(page)
    expect([seen.classicTop, seen.firstRoot], `by ${load}: the first root`).toEqual([0, { top: true, place: true, row: 74, display: 'flex' }])
    expect(seen.stage, `by ${load}: the stage’s box in every frame`).toHaveLength(1)
    await expect(page.locator('.chrome-toast'), `by ${load}: nothing is said`).toHaveCount(0)
    // The classic UI's commands, and the simple UI's own beyond them, by name.
    expect(await commandIds(page), `by ${load}: the ids in the list`).toEqual([...ids, 'view.shell.bars', 'view.shell.keepSide', 'view.shell.keepUnder', 'view.shell.more'].sort())
  }
  expect(errors).toEqual([])
})

test('“Agent” pressed twice shows the chat and leaves it, with the plug drawn in it and nothing typed; “Present” shows the stage alone and Escape brings both lines back; the distraction-free build takes both lines and keeps 2D and 3D on the drawing; and the hidden interface takes them and brings them back', { tag: '@smoke' }, async ({ page }) => {
  const errors = await opened(page, `${BUILD}&shell=lean`)
  await twoLinesStand(page)
  const agent = page.locator(`${TOP} button.chrome-agent`)
  await expect(agent.locator('svg.lucide')).toBeVisible()
  const before = await inSight(page)
  await press(page, agent)
  await expect(page.locator(SIDE)).toBeVisible()
  await expect(page.locator(`${SIDE} [data-testid="lean-sheet"] .lean-sheet__name`)).toHaveText(AGENT)
  await expect(agent).toHaveAttribute('aria-pressed', 'true')
  await press(page, agent)
  await expect(page.locator(SIDE)).toBeHidden()
  await expect(agent).toHaveAttribute('aria-pressed', 'false')
  expect(await inSight(page), 'the controls in sight after “Agent” twice').toBe(before)
  await press(page, page.locator(TOP).getByRole('button', { name: 'Present', exact: true }))
  await page.waitForFunction(() => window.__app.useUI.getState().presenting === true)
  await expect(page.locator(TOP)).toBeHidden()
  await expect.poll(() => box(page.locator(STAGE)), { message: 'presenting: the stage is the window' }).toEqual([0, 0, 1280, 720])
  await page.keyboard.press('Escape')
  await twoLinesStand(page)
  await page.keyboard.press('ControlOrMeta+Shift+\\')
  await expect(page.locator(TOP)).toBeHidden()
  await expect(page.locator(PLACE)).toHaveCount(0)
  await expect(page.locator('.app__status .modes-status__back')).toBeVisible()
  // No corner on the drawing in the mode: "3D" stands in the foot line, which stays.
  await expect(page.locator('.modes-stage')).toHaveCount(0)
  await expect(page.locator(THREE_D)).toBeVisible()
  await page.keyboard.press('ControlOrMeta+Shift+\\')
  await twoLinesStand(page)
  await page.keyboard.press('ControlOrMeta+\\')
  await expect(page.locator(TOP)).toBeHidden()
  await expect(page.locator(PLACE)).toBeHidden()
  await page.keyboard.press('ControlOrMeta+\\')
  await twoLinesStand(page)
  expect(errors).toEqual([])
})

test('the warning moves nothing: at an example’s link the top line has no warning; after one change it stands directly after the name with its words, and “Build” stands where it stood, also while “Rename” is asked; back in the classic UI the classic warning says the classic UI’s words of the same state', async ({ page }) => {
  const errors = await opened(page, `${BUILD}&shell=lean`)
  await twoLinesStand(page)
  await expect(page.locator(WARNING)).toHaveCount(0)
  const build = await buildAt(page)
  await oneChange(page)
  await expect(page.locator(WARNING)).toBeVisible()
  await expect(page.locator(`${TOP} .chrome-keeping`), 'no warning in the top line').toHaveCount(0)
  // An example opened by its link: the simple UI's own words, on the button that saves a file.
  await expect(page.locator(WARNING)).toHaveText(EXAMPLE_IN_FRONT.changed.label)
  expect(await buildAt(page), '“Build” after the warning came').toBe(build)
  await page.locator(NAME).click()
  await rowsOf(page).filter({ hasText: NAME_LIST.rename }).click()
  await expect(page.locator(`${TOP} input[aria-label="Diagram name"]`)).toBeFocused()
  expect(await buildAt(page), '“Build” while “Rename” is asked').toBe(build)
  await page.keyboard.press('Escape')
  await switchTo(page, 'classic')
  await expect(page.locator(`${CLASSIC_TOP} .chrome-keeping`)).toHaveAttribute('aria-label', `${keeping({ dirty: true, browserCopy: 'example', hasFile: false }).label}. ${SAVES_A_FILE}`)
  expect(errors).toEqual([])
})

test('the top line fits at 1280 x 720 at 115, 130 and 150 per cent and at 1024 x 640 at the usual text, 115 and 130 per cent, without and with the warning: every control has its word in sight, none lies on another or outside the window, and the row of places does not roll; the warning is whole or its picture; a name of sixty letters is cut and whole at a rest; and “Build” keeps its left edge', async ({ page }) => {
  test.slow()
  const errors = await opened(page, BUILD)
  for (const [width, height, text] of [[1280, 720, '115'], [1280, 720, '130'], [1280, 720, '150'], [1024, 640, '100'], [1024, 640, '115'], [1024, 640, '130']] as const) {
    const where = `${width} x ${height} at ${text}`
    await at(page, width, height, text, `${BUILD}&shell=lean`)
    const fits = async (state: string): Promise<void> => {
      const all = await controls(page)
      const twelve = all.filter((one) => !one.warning)
      expect(twelve.map((one) => one.words), `${where}, ${state}: the words`).toEqual([MENU, expect.any(String), BASIC, ...SEVEN.map((one) => one.name), 'Present', AGENT])
      expect(twelve.every((one) => one.words !== ''), `${where}, ${state}: every control has its word`).toBe(true)
      expect(all.every((one, i) => one.left >= 0 && one.right <= width + 0.5 && (i === 0 || one.left >= all[i - 1].right - 0.5)), `${where}, ${state}: none on another, none outside the window: ${JSON.stringify(all.map((one) => [one.words, Math.round(one.left), Math.round(one.right)]))}`).toBe(true)
      expect(await page.locator(`${TOP} .lean-top__places`).evaluate((row) => row.scrollWidth <= row.clientWidth + 1), `${where}, ${state}: the row of places does not roll`).toBe(true)
    }
    await fits('without the warning')
    const build = await buildAt(page)
    await oneChange(page)
    await expect(page.locator(WARNING)).toBeVisible()
    await fits('with the warning')
    // The warning stands in the foot line, in its words: the top line holds no badge, and its twelve stand as they stood.
    expect((await controls(page)).filter((one) => one.warning), `${where}: no warning in the top line`).toEqual([])
    await expect(page.locator(WARNING), `${where}: the warning’s words, whole`).toHaveText(/\w+ \w+/)
    expect(await buildAt(page), `${where}: “Build” with the warning`).toBe(build)
    // Without the warning beside it the name has its zone to itself, and sixty letters are whole in it at 1280 px: a name of twice that is cut at every size.
    const long = 'A drawing with a name of a hundred and twenty letters, to see it cut here at every size of the window and of the text …'
    await page.evaluate((name) => window.__app.useDoc.getState().renameDocument(name), long)
    await fits('with a name of sixty letters')
    expect((await controls(page))[1].cut, `${where}: the long name is cut`).toBe(true)
    await expect(await atRest(page, page.locator(`${TOP} .lean-name`)), `${where}: whole at a rest`).toContainText(long)
    expect(await buildAt(page), `${where}: “Build” with the long name`).toBe(build)
  }
  expect(errors).toEqual([])
})

test('the classic UI downloads nothing of the two lines’ folder, and neither does a tutorial’s page in a browser that keeps the simple UI; a page in the simple UI has fetched it by its first frame (a guard)', async ({ page }) => {
  const seen = await folderRequests(page, () => false)
  const errors = await opened(page, BUILD)
  expect(seen, 'a page in the classic UI').toEqual([])
  await page.evaluate((key) => window.localStorage.setItem(key, 'lean'), KEY)
  await page.goto('/?tutorial=firstSteps')
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  await viewsHaveSaid(page)
  await viewAtRest(page)
  await inClassicUI(page)
  expect(seen, 'a tutorial’s page').toEqual([])
  await page.evaluate(() => window.localStorage.clear())
  await page.addInitScript(() => {
    // The page's own record of what it fetched holds 250 files unless it is asked for more, and the development server serves every file of src by itself.
    performance.setResourceTimingBufferSize(20_000)
    const look = (): void => {
      if (document.querySelector('.app')) (window as unknown as { __fetchedByFirstFrame: string[] }).__fetchedByFirstFrame = performance.getEntriesByType('resource').map((entry) => entry.name)
      else requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
  await gone(page, `${BUILD}&shell=lean`)
  await twoLinesStand(page)
  expect(seen.length, 'a page in the simple UI asks for the folder').toBeGreaterThan(0)
  const byFirstFrame = await page.evaluate(() => (window as unknown as { __fetchedByFirstFrame: string[] }).__fetchedByFirstFrame)
  expect(byFirstFrame.some((url) => seen.includes(url)), 'and has it by its first frame').toBe(true)
  expect(errors).toEqual([])
})

test('where the two lines’ folder cannot be fetched the classic UI stays and says so, at the first switch and at the next one in the same page, which asks for nothing again; the choice is kept, and a reload with the folder there has both lines', async ({ page }) => {
  let refused = true
  const seen = await folderRequests(page, () => refused)
  const errors = await opened(page, BUILD)
  for (const press of ['the first', 'the second'] as const) {
    await page.locator(SWITCH).click()
    await expect(message(page, SIMPLE_DID_NOT_LOAD), `${press} press`).toBeVisible()
    await inClassicUI(page)
    await expect(page.locator(CLASSIC_TOP)).toBeVisible()
    await expect(page.locator(SIDE), 'the classic UI’s panels').toBeVisible()
    await expect(page.locator(`${TOP}, ${PLACE}`)).toHaveCount(0)
    await expect(message(page, NOW_SIMPLE)).toHaveCount(0)
    expect(await page.evaluate((key) => window.localStorage.getItem(key), KEY)).toBe('lean')
    if (press === 'the first') {
      expect(seen.length, 'the folder was asked for').toBeGreaterThan(0)
      refused = false
      seen.length = 0
    } else expect(seen, 'no second request in the same page').toEqual([])
  }
  await page.reload()
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  await inSimpleUI(page)
  await twoLinesStand(page)
  expect(errors).toEqual([])
})

test('the classic UI is what it was in a browser that kept nothing (a guard): the top bar and the row of views hold what they held, the strip of open drawings stands with two open, its key opens File; and after a switch there and back the same', async ({ page }) => {
  const errors = await opened(page, BUILD)
  const classic = async () => [await inSight(page, CLASSIC_TOP), await inSight(page, '.factory-strip')]
  const was = await classic()
  // The classic row keeps its own order, in which the keys count up.
  const inClassicOrder = ['build', 'story', 'simulate', 'observe', 'bottleneck', 'movie', 'phases'].map((view) => SEVEN.find((one) => one.view === view)!.name)
  await expect(page.locator(CLASSIC_ROW).getByRole('tab'), 'the classic row of views').toHaveText(inClassicOrder)
  await page.keyboard.press('Alt+/')
  await expect(page.locator('[data-menu="file"]')).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('Escape')
  await switchTo(page, 'simple')
  await switchTo(page, 'classic')
  expect(await classic(), 'after a switch there and back').toEqual(was)
  await oneChange(page)
  await page.keyboard.press('Alt+ControlOrMeta+n')
  await expect(page.locator('.doc-tabs [role="tab"]')).toHaveCount(2)
  await page.keyboard.press('Alt+/')
  await expect(page.locator('[data-menu="file"]')).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('Escape')
  expect(errors).toEqual([])
})

test('2D and 3D are in sight in the foot line: “3D” turns the drawing and stands lit, and pressed again lays it flat; and an example that opens tilted from “Examples and patterns…” is laid flat by one press', { tag: '@smoke' }, async ({ page }) => {
  const errors = await opened(page, `${BUILD}&shell=lean`)
  await twoLinesStand(page)
  // The foot line's button "3D", lit while the view is 3D, in the place of the classic pair: a press turns the view, and a press on the lit one lays it flat.
  const threeD = page.locator(THREE_D)
  const mode = () => page.evaluate(() => window.__app.useUI.getState().viewMode)
  await press(page, threeD)
  await expect(threeD).toHaveAttribute('aria-pressed', 'true')
  expect(await mode()).toBe('3d')
  await press(page, threeD)
  await expect(threeD).toHaveAttribute('aria-pressed', 'false')
  expect(await mode()).toBe('2d')
  await page.locator(NAME).click()
  await rowsOf(page).filter({ hasText: NAME_LIST.examples }).click()
  await page.getByRole('dialog').locator('.ex-grid button').first().click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(threeD, 'the first example opens tilted').toHaveAttribute('aria-pressed', 'true')
  await viewAtRest(page)
  await press(page, threeD)
  await expect(threeD).toHaveAttribute('aria-pressed', 'false')
  expect(errors).toEqual([])
})

test('the backslash opens the scenario’s picker in the simple UI, and “Rename the scenario”, on a scenario of the drawing’s own, types the name in the picker’s place (a guard)', async ({ page }) => {
  const errors = await opened(page, `${BUILD}&shell=lean`)
  await twoLinesStand(page)
  // In Build the picker is asked for by its key, and stands in the tool line.
  await page.keyboard.press('\\')
  await expect(lists(page)).toHaveCount(1)
  await expect(page.locator(`${TOOL_LINE} .factory-picker__button`)).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('Escape')
  const makes = await titleOf(page, 'scenario.new')
  expect(await firstRowFor(page, makes)).toBe(makes)
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => (window.__app.allCommands() as Array<{ id: string; enabled?: () => boolean }>).find((one) => one.id === 'scenario.rename')?.enabled?.() !== false)
  await page.keyboard.press('Escape')
  const title = await titleOf(page, 'scenario.rename')
  expect(await firstRowFor(page, title)).toBe(title)
  await page.keyboard.press('Enter')
  await expect(page.locator(`${TOOL_LINE} [data-testid="scenario-picker"] input`)).toBeFocused()
  await page.keyboard.press('Escape')
  expect(errors).toEqual([])
})

test('inside a shape’s diagram the place line says “Inside” and the shape’s name, with “Out”, and the classic breadcrumb stays on the drawing; “Out” goes back to the whole drawing, and the chip is gone', { tag: '@smoke' }, async ({ page }) => {
  const errors = await opened(page, `${BUILD}&shell=lean`)
  await twoLinesStand(page)
  const at = await shapeOnPage(page, await shapeCalled(page, 'Review agent'))
  await page.mouse.move(at.x - 30, at.y - 30, { steps: 3 })
  await page.mouse.move(at.x, at.y, { steps: 4 })
  await page.mouse.down()
  await page.mouse.up()
  await page.keyboard.press('ControlOrMeta+Enter')
  // The chip names the shape whose diagram is open; the classic breadcrumb on the drawing names the diagram itself.
  await expect(page.locator(`${PLACE} .lean-place__where`)).toHaveText(`${INSIDE} Review agent`)
  await viewAtRest(page)
  await expect(page.locator('.chrome-crumbs__trail')).toBeVisible()
  const out = page.locator(`${PLACE} .lean-place__inside`).getByRole('button', { name: OUT, exact: true })
  await press(page, out)
  await expect(page.locator(`${PLACE} .lean-place__inside`)).toHaveCount(0)
  await expect(page.locator('.chrome-crumbs__trail')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('the place line fits at the same sizes, in Build and in Observe and inside a shape’s diagram: the sentence is whole on one row inside the window, “2D” and “3D” are whole, and nothing lies on another', async ({ page }) => {
  test.slow()
  const errors = await opened(page, BUILD)
  const parts = () =>
    page.locator(PLACE).evaluate((line) => {
      const says = line.querySelector<HTMLElement>('.lean-place__says')!
      // The parts a person sees, left to right: one that has given all its room way is not there to lie on another.
      const boxes = [...line.querySelectorAll('.lean-place__says, .lean-place__where, .lean-place__inside button, .factory-picker, [data-testid="run-chip"], .lean-place__mode')].map((part) => part.getBoundingClientRect()).filter((rect) => rect.width > 0)
      const sides = [...line.querySelectorAll<HTMLElement>('[role="radio"]')]
      return {
        whole: says.scrollWidth <= says.clientWidth + 1 && says.getClientRects().length === 1,
        apart: boxes.every((rect, i) => i === 0 || rect.left >= boxes[i - 1].right - 0.5),
        inside: boxes.every((rect) => rect.left >= 0 && rect.right <= window.innerWidth + 0.5),
        sides: sides.map((side) => side.textContent?.trim()).join(' '),
        sidesWhole: sides.every((side) => side.scrollWidth <= side.clientWidth + 1),
      }
    })
  // The 2D and 3D switch has left the line: no side stands in it.
  const FITS = { whole: true, apart: true, inside: true, sides: '', sidesWhole: true }
  const goInside = async (): Promise<void> => {
    await page.evaluate((id) => window.__app.useUI.getState().select({ nodeIds: [id], edgeIds: [] }), await shapeCalled(page, 'Review agent'))
    await page.keyboard.press('ControlOrMeta+Enter')
    await expect(page.locator(`${PLACE} .lean-place__where`)).toBeVisible()
    await viewAtRest(page)
  }
  for (const [width, height, text] of [[1280, 720, '115'], [1280, 720, '130'], [1280, 720, '150'], [1024, 640, '100'], [1024, 640, '115'], [1024, 640, '130'], [1024, 640, '150']] as const) {
    // At 1024 x 640 at 150 per cent, beyond the step's sizes, the sentence may end in an ellipsis: still nothing lies on another.
    const fits = width === 1024 && text === '150' ? { apart: true, inside: true, sides: '', sidesWhole: true } : FITS
    for (const view of ['build', 'observe'] as const) {
      await at(page, width, height, text, `${BUILD}&shell=lean&view=${view}`)
      expect(await parts(), `${width} x ${height} at ${text}, ${view}`).toMatchObject(fits)
      await goInside()
      // Observe's sentence is the longest: with the chip beside it, it is the sentence that gives way last, and it may.
      expect(await parts(), `${width} x ${height} at ${text}, ${view}, inside a diagram`).toMatchObject(view === 'build' ? fits : { apart: true, inside: true, sides: '', sidesWhole: true })
    }
  }
  expect(errors).toEqual([])
})

test('in each of the seven places the top line holds its twelve controls, each a word, and the stage has the room’s box; and a place of the simple UI has no more controls in sight than the classic UI has there in the same window', async ({ page }) => {
  test.slow()
  const errors = await opened(page, `${BUILD}&shell=lean`)
  await twoLinesStand(page)
  for (const { view, name } of SEVEN) {
    await press(page, place(page, name))
    await page.waitForFunction((open) => window.__app.useUI.getState().factoryView === open, view)
    await viewAtRest(page)
    const twelve = await controls(page)
    expect([twelve.length, twelve.filter((one) => one.words === '').length], `${name}: the top line’s controls, and those with no word`).toEqual([12, 0])
    expect((await box(page.locator(STAGE))).slice(0, 3), `${name}: the stage begins under the two lines and has the window’s width`).toEqual([0, 110, 1280])
    const simple = await inSight(page)
    await switchTo(page, 'classic')
    const classic = await inSight(page)
    expect(simple, `${name}: controls in sight, the simple UI’s ${simple} and the classic UI’s ${classic}`).toBeLessThanOrEqual(classic)
    await switchTo(page, 'simple')
  }
  expect(errors).toEqual([])
})

test('the sentence at the switch is said whole at the first switch into the simple UI in a page, and at every later one in that page as its first and last sentences alone; a load of the page starts it anew, and says nothing itself', async ({ page }) => {
  const errors = await opened(page, BUILD)
  const said = page.locator(`${PLACE} .lean-said__words`, { hasText: NOW_SIMPLE })
  await switchTo(page, 'simple')
  await expect(said).toBeVisible()
  const whole = (await said.innerText()).trim()
  expect([whole.startsWith(NOW_SIMPLE), whole.endsWith(NOW_SIMPLE_AGAIN.slice(NOW_SIMPLE.length)), whole.includes(`${MORE}, ${MENU}`)], 'the first switch: the whole sentence, which names “More” and “Menu” between its first and its last').toEqual([true, true, true])
  for (const again of ['the second', 'the third']) {
    await switchTo(page, 'classic')
    await switchTo(page, 'simple')
    await expect(said, `${again} switch`).toHaveText(NOW_SIMPLE_AGAIN)
  }
  await page.reload()
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  await viewsHaveSaid(page)
  await twoLinesStand(page)
  await expect(page.locator('.chrome-toast'), 'a load says nothing').toHaveCount(0)
  await switchTo(page, 'classic')
  await switchTo(page, 'simple')
  await expect(said).toHaveText(whole)
  expect(errors).toEqual([])
})

test('Shift+0: both lines stand in Basic: six controls in the top line with “Basic” lit, and the place line says what Basic is for and holds the drawing’s counts and “More”, and nothing else; the stage has its room under them; and “AI factory” goes back to the view that was open, whose place is lit', async ({ page }) => {
  const errors = await opened(page, `${BUILD}&shell=lean&view=observe`)
  await twoLinesStand(page)
  await page.keyboard.press('Shift+0')
  await page.waitForFunction(() => window.__app.useUI.getState().appMode === 'basic')
  await twoLinesStand(page)
  await viewAtRest(page)
  expect((await controls(page)).map((one) => one.words)).toEqual([MENU, await drawingName(page), BASIC, AI_FACTORY, 'Present', AGENT])
  await expect(place(page, BASIC)).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator(SAYS)).toHaveText(BASIC_SAYS)
  await expect(page.locator(`${PLACE} [role="radio"]`)).toHaveCount(0)
  expect(await page.locator(`${PLACE} > .lean-place__row > [class^="lean-"]`).evaluateAll((parts) => parts.map((part) => part.className)), 'the place line holds the sentence with its counts and the line’s end, and nothing else').toEqual(['lean-place__says', 'lean-place__counts', 'lean-place__end'])
  await expect(page.locator(THREE_D)).toBeVisible()
  expect(await box(page.locator(STAGE)), 'the stage in Basic, under the two lines').toEqual([0, 110, 1280, 544])
  await press(page, place(page, AI_FACTORY))
  await page.waitForFunction(() => window.__app.useUI.getState().appMode === 'factory')
  const observe = SEVEN.find((one) => one.view === 'observe')!
  await expect(place(page, observe.name)).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator(SAYS)).toHaveText(observe.says)
  expect(errors).toEqual([])
})

test('with one shape pressed in Build the place line says its name and its kind where it counts the drawing, and the stage’s own region says the press once for a screen reader; the keys that walk the window’s parts stand on the first word of what is pressed, backwards from the drawing in one step and forwards after the top line and the place line; with nothing pressed they stand on the tool line’s first control', async ({ page }) => {
  const errors = await opened(page, `${BUILD}&shell=lean`)
  await twoLinesStand(page)
  const said = page.locator(`${PLACE} .lean-place__counts`)
  const words = page.locator(`${TOOL_LINE} [data-testid="lean-pressed"] button`)
  // The sample's agent, and its kind as the catalogue of shapes names it.
  const named = `${pressedShape('“Review agent”', 'Ephemeral agent')}.`
  /** The cell of the window that the keyboard is in, or the drawing. */
  const where = () =>
    page.evaluate(() => {
      const active = document.activeElement
      if (!active || active === document.body) return 'the drawing'
      return String(active.closest('.app__top, .app__strip, .app__rail, .app__overlay, .app__dock, .app__side, .app__status')?.className ?? 'elsewhere').split(' ')[0]
    })
  /** One step of the round by its chord, forwards or backwards: the keyboard has moved, and where it then is. */
  const round = async (chord: 'Alt+ControlOrMeta+.' | 'Alt+ControlOrMeta+,'): Promise<string> => {
    const was = await page.evaluateHandle(() => document.activeElement)
    await page.keyboard.press(chord)
    await page.waitForFunction((before) => document.activeElement !== before, was)
    await settled(page)
    return where()
  }
  /** A press of the pointer on the sample's agent, as a hand makes it. */
  const pressTheAgent = async (): Promise<void> => {
    const at = await shapeOnPage(page, await shapeCalled(page, 'Review agent'))
    await page.mouse.move(at.x - 40, at.y - 30, { steps: 3 })
    await page.mouse.move(at.x, at.y, { steps: 5 })
    await page.mouse.down()
    await page.mouse.up()
  }
  // Every sentence that the stage's region is told from here on (src/ui/chrome/StageStatus.tsx).
  await page.evaluate(() => {
    const told: string[] = []
    ;(window as unknown as { __told: string[] }).__told = told
    const region = document.querySelector('[data-testid="stage-status"]')!
    new MutationObserver(() => told.push(region.textContent ?? '')).observe(region, { childList: true, characterData: true, subtree: true })
  })
  const toldOfTheAgent = () => page.evaluate(() => (window as unknown as { __told: string[] }).__told.filter((sentence) => sentence.includes('Review agent')))

  // Nothing is pressed: the line counts the drawing, and backwards from the drawing the round's first stop is the tool line's first control.
  await expect(said).toHaveText(/^\d+ shapes, \d+ connectors\.$/)
  expect(await round('Alt+ControlOrMeta+,')).toBe('app__status')
  await expect(page.locator(`${TOOL_LINE} button`).first()).toBeFocused()
  expect(await round('Alt+ControlOrMeta+.'), 'one step on').toBe('the drawing')

  await pressTheAgent()
  await expect(said).toHaveText(named)
  const [x, , width] = await box(said)
  expect([await said.evaluate((part) => part.scrollWidth <= part.clientWidth + 1), x + width <= 1280], 'the name and the kind are whole, inside the window').toEqual([true, true])
  // A screen reader hears the press from the stage's region; the line's words are no live region and stand inside none.
  await expect.poll(toldOfTheAgent).toHaveLength(1)
  expect(await said.evaluate((part) => part.closest('[aria-live], [role="status"], [role="alert"], [role="log"]') === null), 'the line reads nothing out by itself').toBe(true)

  // Backwards from the drawing, one step: the keyboard stands on the first word of what is pressed, seen there, and the shape stays pressed.
  expect(await round('Alt+ControlOrMeta+,')).toBe('app__status')
  await expect(words.first()).toBeFocused()
  await expect(words.first()).toHaveText(await titleOf(page, 'edit.text'))
  expect(await words.first().evaluate((word) => word.matches(':focus-visible')), 'the keyboard is seen on the word').toBe(true)
  await expect(said).toHaveText(named)
  // One step on the keyboard is the drawing's again; forwards from there the round walks the top line and the place line, and comes to that word.
  expect(await round('Alt+ControlOrMeta+.'), 'one step on').toBe('the drawing')
  const stops: string[] = []
  for (let n = 0; n < 10 && stops[stops.length - 1] !== 'app__status'; n++) stops.push(await round('Alt+ControlOrMeta+.'))
  expect([stops[0], stops[1], stops[stops.length - 1]], stops.join(', ')).toEqual(['app__top', 'app__strip', 'app__status'])
  await expect(words.first()).toBeFocused()

  // The same shape pressed again: the line says what it said, and the region is told nothing anew, for longer than it waits before it speaks.
  await pressTheAgent()
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        const until = performance.now() + 1000
        const look = () => (performance.now() < until ? requestAnimationFrame(look) : done())
        requestAnimationFrame(look)
      }),
  )
  await expect(said).toHaveText(named)
  expect(await toldOfTheAgent(), 'the region was told of the shape once').toHaveLength(1)
  expect(errors).toEqual([])
})
