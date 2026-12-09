import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { PLACE_SAYS, SHAPE } from '../src/factory/words/leanLines.ts'
import { nodeCount, openApp, stageCentre, ui, viewAtRest } from './helpers.ts'

/*
 * THE SIMPLE UI (UI-v2) HAS NO RAIL (the owner's request 122, step 6 of its design): in the seven places and in
 * Basic no cell of the rail of tools and shapes is in the page, and the drawing has the window's width. What the
 * rail gave is on the tool line under the drawing; AWS's door, which hung on the rail's last button, hangs on
 * "Shape…": the same panel, open by the list's last name and by the door's own key. "Classic bars here" brings
 * the rail back for one place. The classic UI is what it was. By real keys and a real pointer, at 1280 x 720
 * unless a case says another window. A command's title is read from the command, never typed.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** Where this browser keeps the size of the interface's text (src/ui/settings). */
const TEXT_KEY = 'superglass.textSize'
const BUILD = 'sample=ai-software-factory&mode=2d'
const LEAN = `shell=lean&${BUILD}`
const TOP = '[data-testid="lean-top"]'
const STAGE = '[data-testid="stage"]'
const RAIL = '.app__rail'
/** The tool line, “Shape…” on it, the list that it opens and the list's last name, which is AWS's door. */
const LINE = '[data-testid="lean-tools"]'
const SHAPE_BUTTON = `${LINE} button:has(.k-btn__label:text-is("${SHAPE}"))`
const LIST = '.lean-shapes'
const LIST_FIELD = `${LIST} input`
const LIST_DOOR = `${LIST} .lean-shapes__door`
/** AWS's door: its content whoever holds it, the panel a person sees, and the one that hangs on “Shape…” (the kit's flyout; the rail's own is the kit's popover). */
const DOOR = '.rail-library--aws'
const PANEL = `.rail-flyout__body:has(${DOOR})`
const ON_SHAPE = `.k-flyout ${DOOR}`
/** The window's cells that hold its lines: the top line over the strip of open diagrams, the place line, and the tool line over the foot line. */
const LINES = ['.app__top', '.app__strip', '.app__status']
/** The registry's command that brings the classic bars back, and the two that switch the interface. */
const CLASSIC_BARS = 'view.shell.bars'
const TO_SIMPLE = 'view.shell.lean'
const TO_CLASSIC = 'view.shell.full'
/** What the app says when the door is asked for with the interface hidden. */
const SHOW_FIRST = /^Show the interface first/
const SWITCH = 'button.chrome-status__shell'
/** The seven places, by the name each sentence begins with, in the top line's order. */
const SEVEN = Object.entries(PLACE_SAYS).map(([view, says]) => ({ view, name: says.slice(0, says.indexOf(':')) }))

const root = (page: Page) => page.locator('.app')
const inSimpleUI = (page: Page) => expect(root(page)).toHaveClass(/(^| )app--lean( |$)/)
const inClassicUI = (page: Page) => expect(root(page)).not.toHaveClass(/(^| )app--lean( |$)/)
const place = (page: Page, name: string) => page.locator(TOP).getByRole('tab', { name, exact: true })
const doorField = (page: Page) => page.getByRole('combobox', { name: 'Search AWS services' })
const said = (page: Page, words: RegExp) => page.locator('.chrome-toast').filter({ hasText: words })
/** Two frames: the window is laid out again after a part went or came. */
const settled = (page: Page) => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
const box = async (locator: Locator): Promise<number[]> => {
  const { x, y, width, height } = (await locator.boundingBox())!
  return [x, y, width, height].map((n) => Math.round(n * 10) / 10)
}
/** The box of a panel of the kit once it has ended its way in: on its way it is drawn a little smaller. */
async function boxAtRest(panel: Locator): Promise<number[]> {
  await panel.evaluate((element) => Promise.all((element.closest('.k-popover') ?? element).getAnimations({ subtree: true }).map((animation) => animation.finished)).then(() => undefined))
  return box(panel)
}
/** Whether two boxes share a place of the window. */
const meet = (a: number[], b: number[]): boolean => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3]
const titleOf = (page: Page, command: string): Promise<string> => page.evaluate((id) => (window.__arch3d.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === id)!.title, command)

/** The page as it starts, once every view has said what it puts in its places and the view is at rest. */
async function opened(page: Page, query: string): Promise<string[]> {
  const errors = await openApp(page, query)
  await page.waitForFunction(() => {
    const ids = (window.__arch3d.allCommands() as Array<{ id: string }>).map((command) => command.id)
    return ['build.', 'story.', 'simulate.', 'observe.', 'bottleneck.'].every((view) => ids.some((id) => id.startsWith(view)))
  })
  await viewAtRest(page)
  return errors
}

/** One press of the pointer on what the locator finds: it travels there, as a hand's does, and presses where it rests. */
async function press(page: Page, on: Locator): Promise<void> {
  const [x, y, width, height] = await box(on)
  const at = { x: x + width / 2, y: y + height / 2 }
  await page.mouse.move(at.x - 50, Math.max(4, at.y - 30), { steps: 3 })
  await page.mouse.move(at.x, at.y, { steps: 5 })
  await page.mouse.down()
  await page.mouse.up()
  await settled(page)
}

/** A command run by the list of commands, by keys alone, from wherever the keyboard is: its own words typed, its title read in the first row, and Return. */
async function byList(page: Page, typed: string, command: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k')
  const first = page.locator('.palette__rows [role="option"]').first()
  await expect(first).toBeVisible()
  await page.keyboard.type(typed)
  await expect(first.locator('.palette__title')).toHaveText(await titleOf(page, command))
  await page.keyboard.press('Enter')
  await settled(page)
}

/**
 * How many controls a person has in sight, and how many of them wear no word: a control counts where a press at
 * one of five of its points would reach it. The counter of e2e/lean-room.spec.ts, which counts no words.
 */
const inSight = (page: Page, within = 'body'): Promise<{ all: number; wordless: number }> =>
  page.evaluate((scope) => {
    const LIST = 'button,[role=button],[role=tab],[role=menuitem],[role=switch],[role=slider],[role=combobox],[role=option],a,input,select,textarea,summary'
    const takesNoPointer = (from: Element, upTo: Element): boolean => {
      for (let at: Element | null = from; at && at !== upTo; at = at.parentElement) if (getComputedStyle(at).pointerEvents === 'none') return true
      return false
    }
    const seen = (control: Element): boolean => {
      const rect = control.getBoundingClientRect()
      const [left, top] = [Math.max(0, rect.left), Math.max(0, rect.top)]
      const [width, height] = [Math.min(window.innerWidth, rect.right) - left, Math.min(window.innerHeight, rect.bottom) - top]
      const style = getComputedStyle(control)
      if (width <= 4 || height <= 4 || style.visibility === 'hidden' || style.display === 'none') return false
      if (control instanceof HTMLInputElement && control.type === 'hidden') return false
      if (style.pointerEvents === 'none') return control.checkVisibility({ opacityProperty: true, visibilityProperty: true })
      const points = [[0.5, 0.5], [0.25, 0.3], [0.75, 0.3], [0.25, 0.7], [0.75, 0.7]]
      return points.some(([fx, fy]) => {
        const onTop = document.elementFromPoint(left + width * fx, top + height * fy)
        if (!onTop) return false
        if (onTop === control || control.contains(onTop) || (onTop.contains(control) && takesNoPointer(control, onTop))) return true
        const label = control.closest('label')
        return label !== null && (label === onTop || label.contains(onTop))
      })
    }
    const controls = [...(document.querySelector(scope)?.querySelectorAll<HTMLElement>(LIST) ?? [])].filter(seen)
    return { all: controls.length, wordless: controls.filter((control) => control.innerText.trim() === '').length }
  }, within)

/** The count with the pointer parked on the foot of the window and the view at rest. */
async function counted(page: Page, within?: string) {
  await page.mouse.move(200, 712, { steps: 2 })
  await viewAtRest(page)
  return inSight(page, within)
}

/** No cell of the rail is in the page, and the stage begins at the window's left edge with the window's width. */
async function noRail(page: Page, where: string): Promise<void> {
  await expect(page.locator(RAIL), `${where}: no cell of the rail`).toHaveCount(0)
  const stage = await box(page.locator(STAGE))
  expect([stage[0], stage[2]], `${where}: the stage begins at the window’s left edge and has its width`).toEqual([0, page.viewportSize()!.width])
}

/**
 * AWS's door stands open on “Shape…” with the keyboard in its field: one door in the page, whole inside the
 * window and on no part of the window's lines. Answers the panel's box.
 */
async function doorOnShape(page: Page, where: string): Promise<number[]> {
  await expect(doorField(page), `${where}: the keyboard is in the door’s field`).toBeFocused()
  await expect(page.locator(ON_SHAPE), `${where}: the door hangs on “${SHAPE}”`).toBeVisible()
  await expect(page.locator(DOOR), `${where}: one door`).toHaveCount(1)
  const door = await boxAtRest(page.locator(PANEL))
  const { width, height } = page.viewportSize()!
  expect([door[0] >= 0, door[1] >= 0, door[0] + door[2] <= width, door[1] + door[3] <= height], `${where}: the door, ${door}, is whole inside the window`).toEqual([true, true, true, true])
  for (const line of LINES) {
    const cell = page.locator(line)
    if (await cell.isVisible()) expect(meet(door, await box(cell)), `${where}: the door, ${door}, lies on no part of ${line}`).toBe(false)
  }
  return door
}

const noDoor = (page: Page, where: string) => expect(page.locator(DOOR), `${where}: no door of AWS`).toHaveCount(0)

test('no cell of the rail is in the page in the seven places and in Basic, and the stage has the window’s width; Build and Basic as they open have no more controls in sight than the classic UI has there with its side panel hidden', async ({ page }) => {
  // Left out: "no control of Build at rest is without a word". "Play" stands on the tool line and the run bar's rest
  // is off Build's drawing; how many of Build's controls still wear no word is read and said.
  const errors = await opened(page, BUILD)
  await page.keyboard.press('Alt+\\')
  await expect(page.locator('.app__side')).toBeHidden()
  const classicBuild = await counted(page)
  const classicRail = await counted(page, RAIL)
  await page.keyboard.press('Shift+0')
  await expect.poll(() => ui<string>(page, 'appMode')).toBe('basic')
  const classicBasic = await counted(page)

  errors.push(...(await opened(page, LEAN)))
  await inSimpleUI(page)
  await noRail(page, 'Build as it opens')
  const build = await counted(page)
  for (const { name } of SEVEN) {
    await press(page, place(page, name))
    await expect(place(page, name)).toHaveAttribute('aria-selected', 'true')
    await viewAtRest(page)
    await noRail(page, name)
  }
  await page.keyboard.press('Shift+0')
  await expect.poll(() => ui<string>(page, 'appMode')).toBe('basic')
  await viewAtRest(page)
  await noRail(page, 'Basic')
  const basic = await counted(page)

  test.info().annotations.push({ type: 'the counts read', description: `Build ${build.all} (classic, side panel hidden: ${classicBuild.all}; of them the rail’s ${classicRail.all}); Basic ${basic.all} (classic: ${classicBasic.all}); Build’s controls without a word: ${build.wordless}` })
  expect([build.all <= classicBuild.all, basic.all <= classicBasic.all], `Build ${build.all} of ${classicBuild.all}, Basic ${basic.all} of ${classicBasic.all}`).toEqual([true, true])
  expect(errors).toEqual([])
})

test('AWS’s door opens on “Shape…”, by the list’s last name and by Option+A, in the seven places, in Basic and in the distraction-free build: whole inside the window, on none of the window’s lines, and at the window’s top in the mode; one panel stands on “Shape…” at a time; a service picked is in the hand and lands at a press on the drawing; Esc closes the door; the door asks the server for what a classic page’s door asks; at 1,024 px with the text at 130 per cent it is whole inside the window', async ({ page }) => {
  test.slow()
  const errors = await opened(page, LEAN)
  const asked: string[] = []
  const hears = (request: { url: () => string }) => void asked.push(new URL(request.url()).pathname)

  // By the list's last name: the list closes and the door stands where the list stood.
  await press(page, page.locator(SHAPE_BUTTON))
  await expect(page.locator(LIST_FIELD)).toBeFocused()
  page.on('request', hears)
  await press(page, page.locator(LIST_DOOR))
  const first = await doorOnShape(page, 'Build, by the list’s last name')
  await expect(page.locator(`${DOOR} [data-pick]`).first()).toBeVisible()
  await expect(page.locator(LIST)).toHaveCount(0)
  await settled(page)
  page.off('request', hears)
  const askedHere = [...new Set(asked)].sort()

  // One panel on "Shape…": a press on it closes the door and opens the list; Option+A from a name of the list closes the list and opens the door.
  await press(page, page.locator(SHAPE_BUTTON))
  await expect(page.locator(LIST)).toHaveCount(1)
  await noDoor(page, '“Shape…” pressed with the door open')
  await page.locator(`${LIST} .lean-shapes__groups .lean-shapes__group`).first().focus()
  await page.keyboard.press('Alt+a')
  await doorOnShape(page, 'Option+A from a name of the list')
  await expect(page.locator(LIST)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await noDoor(page, 'after Esc')

  // A service picked is in the hand, "Shape…" is lit, and a press on the drawing lands it.
  await page.keyboard.press('Alt+a')
  await doorOnShape(page, 'Build, by Option+A from the drawing')
  const shapes = await nodeCount(page)
  await page.locator(`${DOOR} [data-pick]`).first().click()
  await noDoor(page, 'a service picked')
  await expect.poll(() => ui<string>(page, 'tool')).toBe('place')
  await expect(page.locator(SHAPE_BUTTON)).toHaveAttribute('aria-pressed', 'true')
  const centre = await stageCentre(page)
  await page.mouse.click(centre.x + 260, centre.y + 220)
  await expect.poll(() => nodeCount(page)).toBe(shapes + 1)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')

  // The round of the eight places: the door hangs at one place of the window in all of them.
  const boxes: string[] = [`Build ${first}`]
  for (const { name } of [...SEVEN, { name: 'Basic' }]) {
    if (name === 'Basic') await page.keyboard.press('Shift+0')
    else await press(page, place(page, name))
    await viewAtRest(page)
    await page.keyboard.press('Alt+a')
    const door = await doorOnShape(page, name)
    boxes.push(`${name} ${door}`)
    expect(door.slice(0, 2), `${name}: the door’s left and top`).toEqual(first.slice(0, 2))
    await page.keyboard.press('Escape')
    await noDoor(page, `${name}, after Esc`)
  }

  // The distraction-free build, where the stage begins at the window's top: so does the door, less the kit's margin.
  await press(page, page.locator(TOP).getByRole('tab', { name: 'AI factory', exact: true }))
  await press(page, place(page, SEVEN[0].name))
  await page.keyboard.press('ControlOrMeta+Shift+\\')
  await expect(page.locator(TOP)).toBeHidden()
  await viewAtRest(page)
  await page.keyboard.press('Alt+a')
  const inMode = await doorOnShape(page, 'the distraction-free build')
  boxes.push(`the distraction-free build ${inMode}`)
  expect([inMode[0], inMode[1]], 'the distraction-free build: the door’s left and top').toEqual([first[0], 8])
  await page.keyboard.press('Escape')
  await page.keyboard.press('ControlOrMeta+Shift+\\')
  await expect(page.locator(TOP)).toBeVisible()

  // At 1,024 px with the text at 130 per cent.
  await page.setViewportSize({ width: 1024, height: 640 })
  await page.evaluate((key) => window.localStorage.setItem(key, JSON.stringify({ step: '130' })), TEXT_KEY)
  await page.reload()
  await page.waitForFunction(() => !!window.__arch3d?.bridge?.root, null, { timeout: 75_000 })
  await page.evaluate(() => document.fonts.ready)
  await expect(page.locator(SHAPE_BUTTON)).toBeVisible()
  await viewAtRest(page)
  await page.keyboard.press('Alt+a')
  boxes.push(`1,024 by 640 at 130 per cent ${await doorOnShape(page, '1,024 px at 130 per cent')}`)
  await page.keyboard.press('Escape')
  test.info().annotations.push({ type: 'the door’s boxes', description: boxes.join(' | ') })

  // A classic page's door asks the server for the same.
  await page.evaluate((key) => window.localStorage.removeItem(key), TEXT_KEY)
  await page.setViewportSize({ width: 1280, height: 720 })
  errors.push(...(await opened(page, BUILD)))
  await inClassicUI(page)
  asked.length = 0
  page.on('request', hears)
  await page.keyboard.press('Alt+a')
  await expect(doorField(page)).toBeFocused()
  await expect(page.locator(`${DOOR} [data-pick]`).first()).toBeVisible()
  await settled(page)
  page.off('request', hears)
  expect(askedHere, 'what the door on “Shape…” asked for, against the rail’s door').toEqual([...new Set(asked)].sort())
  expect(errors).toEqual([])
})

test('“Classic bars here” in Build brings the rail back with its buttons beside the tool line: the stage begins at 52 px, a family’s panel and AWS’s door on the rail’s own button end above the tool line, and one door is in the page; in Story there is no rail; after a reload the rail still stands in Build; pressed again it is gone', async ({ page }) => {
  test.slow()
  const errors = await opened(page, LEAN)
  await noRail(page, 'Build as it opens')
  const line = await box(page.locator(LINE))

  await byList(page, 'classic bars', CLASSIC_BARS)
  await expect(page.locator(RAIL)).toBeVisible()
  await viewAtRest(page)
  const withRail = async (where: string) => {
    const [rail, stage, status] = [await box(page.locator(RAIL)), await box(page.locator(STAGE)), await box(page.locator('.app__status'))]
    expect([rail[0], rail[2], stage[0], stage[2]], `${where}: the rail’s 52 px, and the stage beside it`).toEqual([0, 52, 52, 1228])
    expect([rail[1] + rail[3], await box(page.locator(LINE))], `${where}: the rail ends at the cell of the tool line, which stands where it stood`).toEqual([status[1], line])
    return status[1]
  }
  const cellTop = await withRail('with classic bars')
  const rail = await counted(page, RAIL)
  test.info().annotations.push({ type: 'the rail’s controls in sight with “Classic bars here”', description: String(rail.all) })
  expect(rail.all, 'the rail’s buttons').toBeGreaterThan(8)

  // A family's panel, by the arrow key on its button, and AWS's door on the rail's own button: each ends above the tool line.
  await page.locator(`${RAIL} [data-rail="family"]`).first().focus()
  await page.keyboard.press('ArrowRight')
  const family = page.locator('.rail-flyout--tiles .rail-flyout__body')
  await expect(family).toBeVisible()
  const familyBox = await boxAtRest(family)
  expect(familyBox[1] + familyBox[3], 'a family’s panel ends above the tool line').toBeLessThanOrEqual(cellTop)
  await page.keyboard.press('Escape')
  await expect(family).toHaveCount(0)
  await press(page, page.locator(`${RAIL} [data-rail="aws"]`))
  await expect(doorField(page)).toBeFocused()
  await expect(page.locator(DOOR), 'one door in the page').toHaveCount(1)
  await expect(page.locator(ON_SHAPE), 'and it is the rail’s').toHaveCount(0)
  const door = await boxAtRest(page.locator(PANEL))
  expect(door[1] + door[3], 'the rail’s door ends above the tool line').toBeLessThanOrEqual(cellTop)
  await page.keyboard.press('Escape')
  await noDoor(page, 'after Esc')

  // In Build alone.
  await press(page, place(page, SEVEN[1].name))
  await viewAtRest(page)
  await noRail(page, SEVEN[1].name)
  await press(page, place(page, SEVEN[0].name))
  await expect(page.locator(RAIL)).toBeVisible()

  // After a reload still.
  await page.reload()
  await page.waitForFunction(() => !!window.__arch3d?.bridge?.root, null, { timeout: 75_000 })
  await expect(page.locator(SHAPE_BUTTON)).toBeVisible()
  await expect(page.locator(RAIL)).toBeVisible()
  await viewAtRest(page)
  await withRail('after a reload')

  await byList(page, 'classic bars', CLASSIC_BARS)
  await noRail(page, 'pressed again')
  expect(errors).toEqual([])
})

test('in the distraction-free build no rail stands and a row of the list lands a shape; “Present” pressed with the list open shows the stage alone, and the list is closed after it; with the interface hidden Option+A opens no door and “Show the interface first” is said once, and no door opens when the interface is shown again, also in a place that has its classic bars', async ({ page }) => {
  test.slow()
  const errors = await opened(page, LEAN)
  await page.keyboard.press('ControlOrMeta+Shift+\\')
  await expect(page.locator(TOP)).toBeHidden()
  await viewAtRest(page)
  await noRail(page, 'the distraction-free build')
  const shapes = await nodeCount(page)
  await press(page, page.locator(SHAPE_BUTTON))
  await expect(page.locator(LIST_FIELD)).toBeFocused()
  await page.keyboard.type('queue')
  await expect(page.locator(`${LIST} [role="option"]`).first()).toBeVisible()
  await page.keyboard.press('Enter')
  await expect.poll(() => nodeCount(page), { message: 'a row lands a shape' }).toBe(shapes + 1)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await page.keyboard.press('ControlOrMeta+Shift+\\')
  await expect(page.locator(TOP)).toBeVisible()

  // "Present" with the list open.
  await press(page, page.locator(SHAPE_BUTTON))
  await expect(page.locator(LIST)).toHaveCount(1)
  await press(page, page.locator(TOP).getByRole('button', { name: 'Present', exact: true }))
  await expect.poll(() => ui<boolean>(page, 'presenting')).toBe(true)
  await expect(page.locator(LIST), 'presenting: the list is closed').toHaveCount(0)
  await expect(page.locator(LINE), 'presenting: no tool line').toHaveCount(0)
  await expect(page.locator(RAIL), 'presenting: no rail').toHaveCount(0)
  await expect.poll(() => box(page.locator(STAGE)), { message: 'presenting: the stage is the window' }).toEqual([0, 0, 1280, 720])
  await page.keyboard.press('Escape')
  await expect.poll(() => ui<boolean>(page, 'presenting')).toBe(false)
  await expect(page.locator(SHAPE_BUTTON)).toBeVisible()
  await expect(page.locator(LIST), 'after presenting: the list stays closed').toHaveCount(0)

  // The interface hidden: no door can stand. Without the place's classic bars, then with them.
  for (const classicBars of [false, true]) {
    const where = classicBars ? 'hidden, in a place with its classic bars' : 'hidden'
    if (classicBars) {
      await byList(page, 'classic bars', CLASSIC_BARS)
      await expect(page.locator(RAIL)).toBeVisible()
    }
    await expect(said(page, SHOW_FIRST), `${where}: nothing of it is said yet`).toHaveCount(0, { timeout: 15_000 })
    await page.keyboard.press('ControlOrMeta+\\')
    await expect(page.locator(SHAPE_BUTTON)).toHaveCount(0)
    await page.keyboard.press('Alt+a')
    await expect(said(page, SHOW_FIRST), `${where}: the sentence, once`).toHaveCount(1)
    await noDoor(page, where)
    await page.keyboard.press('ControlOrMeta+\\')
    await expect(page.locator(SHAPE_BUTTON)).toBeVisible()
    await viewAtRest(page)
    await noDoor(page, `${where}, shown again`)
    await expect(doorField(page)).toHaveCount(0)
  }
  await byList(page, 'classic bars', CLASSIC_BARS)
  await noRail(page, 'the classic bars off again')
  expect(errors).toEqual([])
})

test('there and back (a guard): after the switch to the simple UI and back the classic rail stands where it stood with its buttons and a family’s panel opens where it opened; no door of AWS stands open after a switch, there or back: not the rail’s own that stood open at the switch into the simple UI, and not the one on “Shape…” that stood open at the switch back', async ({ page }) => {
  test.slow()
  const errors = await opened(page, BUILD)
  /** The rail as a person has it: its box, its buttons by what each says, and where a family's panel opens by the arrow key. */
  const railNow = async () => {
    await viewAtRest(page)
    const buttons = await page.locator(`${RAIL} button`).evaluateAll((all) => all.map((one) => one.getAttribute('aria-label') ?? one.getAttribute('title') ?? one.textContent))
    await page.locator(`${RAIL} [data-rail="family"]`).first().focus()
    await page.keyboard.press('ArrowRight')
    const family = page.locator('.rail-flyout--tiles .rail-flyout__body')
    await expect(family).toBeVisible()
    const panel = await boxAtRest(family)
    await page.keyboard.press('Escape')
    await expect(family).toHaveCount(0)
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    return { rail: await box(page.locator(RAIL)), buttons, panel }
  }
  const was = await railNow()
  expect(was.buttons.length, 'the classic rail’s buttons').toBeGreaterThan(8)

  // The rail's own door open at the switch into the simple UI, by the list of commands from the door's field.
  await page.keyboard.press('Alt+a')
  await expect(doorField(page)).toBeFocused()
  await byList(page, 'simple', TO_SIMPLE)
  await inSimpleUI(page)
  await expect(page.locator(SHAPE_BUTTON)).toBeVisible()
  await viewAtRest(page)
  await noDoor(page, 'after the switch into the simple UI')
  await noRail(page, 'the simple UI')

  // The door on "Shape…" open at the switch back.
  await page.keyboard.press('Alt+a')
  await doorOnShape(page, 'the simple UI')
  await byList(page, 'classic', TO_CLASSIC)
  await inClassicUI(page)
  await expect(page.locator(RAIL)).toBeVisible()
  await viewAtRest(page)
  await noDoor(page, 'after the switch back')
  expect(await railNow(), 'the classic rail after the switch there and back').toEqual(was)

  // And by the button, with no door open.
  await press(page, page.locator(SWITCH))
  await inSimpleUI(page)
  await expect(page.locator(SHAPE_BUTTON)).toBeVisible()
  await press(page, page.locator(SWITCH))
  await inClassicUI(page)
  await noDoor(page, 'after the switch by the button')
  expect(await railNow(), 'the classic rail after the switch by the button').toEqual(was)
  await expect.poll(() => ui<string>(page, 'tool')).toBe('select')
  expect(errors).toEqual([])
})
