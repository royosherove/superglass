import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { shapeOnPage } from './helpers.ts'
import { cornerAndWidth, dragBy, drawingAsText, PAUSES, reviewAgent, rowsOfList, stopMark, toNextStop, toTheStop, toTheStopInside, typed, watchThisStop, win, winBox } from './run-watch-road.ts'

/**
 * The watch window keeps its keys, and says whose they are. By real keys
 * and a real pointer that travels, on the road of e2e/run-watch-road.ts; the window’s other cases stand in
 * e2e/run-watch-window.spec.ts.
 */

/** What the status bar says while the window's rows hold the keyboard, and what the window says of it on its own first line. */
const KEYS_IN_THE_BAR = 'Arrow keys stay in the watch window and move no shape. Esc when done.'
const KEYS_ON_THE_WINDOW = 'Arrow keys stay here. Esc when done.'

/** The box the window's rows stand in: what holds the keyboard after a press on any line of the window. */
const rowsBox = (page: Page) => win(page).locator('.watch-window__rows')
const selectedIds = (page: Page) => page.evaluate(() => window.__arch3d.useUI.getState().selection.nodeIds as string[])
const keyboardOnThePage = (page: Page) => page.evaluate(() => document.activeElement === document.body)

/** A press of the pointer at the middle of the window's first row, the pointer travelling there as a hand's does. (At a larger text the last rows lie under the stop's message.) */
async function pressOnARow(page: Page): Promise<void> {
  const row = (await win(page).locator('.watch-group__row').first().boundingBox())!
  const at = { x: row.x + row.width / 2, y: row.y + row.height / 2 }
  await page.mouse.move(at.x - 40, at.y + 60, { steps: 4 })
  await page.mouse.move(at.x, at.y, { steps: 6 })
  await page.mouse.down()
  await page.mouse.up()
}

/** "Move the keyboard to the next part of the window" (Option+Cmd+. on a Mac). */
const NEXT_PART = process.platform === 'darwin' ? 'Alt+Meta+.' : 'Control+Alt+.'

/** Presses that key until the keyboard is among the bars on the stage: the third part of its round from the stage (the way of e2e/phases-window.spec.ts). */
async function keyboardToTheBars(page: Page): Promise<void> {
  for (let press = 0; press < 9; press++) {
    await page.keyboard.press(NEXT_PART)
    if (await page.waitForFunction(() => document.activeElement?.closest('.app__overlay') != null, null, { timeout: 400 }).then(() => true, () => false)) return
  }
  throw new Error('nine presses of the key did not bring the keyboard to the bars on the stage')
}

test('IT KEEPS ITS KEYS: after a press on a row the arrow keys and their chords, the Page keys, Backspace, Delete and Enter leave the drawing, Undo and the selection as they were, the rows hold the keyboard and the status bar says the keys; Space held and a drag still pans the view; after a press on the fold the keys are the window’s too', async ({ page }) => {
  const errors = await toTheStop(page, '2d')
  await watchThisStop(page)
  const [drawn, chosen] = [await drawingAsText(page), await selectedIds(page)]
  const untouched = async (after: string) => {
    expect(await drawingAsText(page), `the drawing as text and Undo’s steps, after ${after}`).toBe(drawn)
    expect(await selectedIds(page), `the selection, after ${after}`).toEqual(chosen)
    await expect(page.getByText(/bend point/), `no message of a moved shape, after ${after}`).toHaveCount(0)
    await expect(page.getByText('Not kept: save to a file'), `the app’s head, after ${after}`).toHaveCount(0)
  }
  await pressOnARow(page)
  await page.keyboard.press('ArrowDown')
  await untouched('Arrow Down')
  await expect(rowsBox(page)).toBeFocused()
  // Every row is in sight here: the window cannot scroll, and the keys are the window's all the same.
  const body = await win(page).locator('.k-window__body').evaluate((box) => ({ scrolled: box.scrollTop, whole: box.scrollHeight, inSight: box.clientHeight }))
  expect([body.scrolled, body.whole - body.inSight], 'the body’s scroll, and how far it could scroll').toEqual([0, 0])
  await expect(page.locator('.chrome-status__hint')).toHaveText(KEYS_IN_THE_BAR)
  for (const key of ['ArrowUp', 'ArrowLeft', 'ArrowRight', 'Shift+ArrowDown', 'ControlOrMeta+ArrowDown', 'Alt+ArrowDown', 'ControlOrMeta+ArrowRight', 'Alt+ArrowLeft', 'PageUp', 'PageDown', 'Backspace', 'Delete', 'Enter']) await page.keyboard.press(key)
  await untouched('the arrows and their chords, the Page keys, Backspace, Delete and Enter')
  await expect(rowsBox(page)).toBeFocused()

  // A GUARD, green on main's build too: Space in the window is the stage's. Held, a drag that begins on the selected shape pans the view and moves no shape.
  await pressOnARow(page)
  const shape = await shapeOnPage(page, await reviewAgent(page))
  expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, shape), 'what is on top at the middle of “Review agent”').toBe('CANVAS')
  const sign = (await stopMark(page))!
  await page.mouse.move(shape.x - 30, shape.y + 40, { steps: 4 })
  await page.mouse.move(shape.x, shape.y, { steps: 6 })
  await page.keyboard.down('Space')
  await page.mouse.down()
  await page.mouse.move(shape.x + 60, shape.y, { steps: 8 })
  await page.mouse.up()
  await page.keyboard.up('Space')
  await expect.poll(async () => ((await stopMark(page))?.x ?? sign.x) - sign.x, 'the view panned: the stop’s sign went with the drag').toBeGreaterThan(30)
  await untouched('Space held and a drag that began on the selected shape')
  expect(await page.evaluate(() => window.__arch3d.useUI.getState().panHeld), 'the view is let go with the key').toBe(false)

  // A press on the fold by the pointer leaves the keyboard on the rows; and a press on the folded window's one line puts it there.
  const stood = cornerAndWidth(await winBox(page))
  await win(page).getByRole('button', { name: 'Fold the watch window' }).click()
  await expect(win(page)).toHaveAttribute('data-folded', '')
  await expect(rowsBox(page)).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await untouched('Arrow Down after a press on the fold')
  await page.keyboard.press('Escape')
  expect(await keyboardOnThePage(page), 'Escape gives the keyboard back').toBe(true)
  const line = (await rowsBox(page).boundingBox())!
  await page.mouse.click(line.x + line.width / 2, line.y + line.height / 2)
  await expect(rowsBox(page)).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ControlOrMeta+ArrowDown')
  await untouched('the arrows after a press on the folded window’s line')
  expect(cornerAndWidth(await winBox(page)), 'the window’s corner and width').toEqual(stood)
  expect(errors).toEqual([])
})

test('AT A LARGER TEXT ITS ROWS SCROLL BY KEYS, AND Tab LEAVES IT: at 130 per cent, after a press on a row, Arrow Down scrolls 40 px a press to the foot and Arrow Up back; the Page keys and Option with an arrow a page; End, Home and Cmd with an arrow the foot and the top; two fingers scroll it; Tab from its x is the rows, and Tab from the rows leaves the window and selects no shape', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('superglass.textSize', '{"step":"130"}'))
  const errors = await toTheStop(page, '2d')
  await watchThisStop(page)
  const [drawn, chosen] = [await drawingAsText(page), await selectedIds(page)]
  const body = win(page).locator('.k-window__body')
  const scrolled = () => body.evaluate((box) => box.scrollTop)
  const { most, inSight } = await body.evaluate((box) => ({ most: box.scrollHeight - box.clientHeight, inSight: box.clientHeight }))
  expect(most, `the body shows ${inSight} px and can scroll ${most} px`).toBeGreaterThan(0)
  /** Within a pixel: a browser may keep a fraction at the foot. */
  const isNear = (top: number, to: number, after: string) => expect(Math.abs(top - to), `${after}: the body is scrolled ${top} px, for ${to}`).toBeLessThanOrEqual(1)
  const after = async (key: string) => {
    await page.keyboard.press(key)
    return scrolled()
  }
  await pressOnARow(page)
  isNear(await after('ArrowDown'), Math.min(40, most), 'one Arrow Down')
  expect(await drawingAsText(page), 'the drawing as text and Undo’s steps, after Arrow Down').toBe(drawn)
  await expect(rowsBox(page)).toBeFocused()
  let foot = await scrolled()
  for (let press = 0; press < 20; press++) {
    const now = await after('ArrowDown')
    if (now === foot) break
    foot = now
  }
  isNear(foot, most, 'Arrow Down until it scrolls no further: the foot')
  expect(await after('ArrowUp'), 'Arrow Up').toBeLessThan(foot)
  isNear(await after('End'), most, 'End')
  expect(await after('Home'), 'Home').toBe(0)
  const aPage = Math.min(most, inSight - 40)
  isNear(await after('PageDown'), aPage, 'Page Down')
  expect(await after('PageUp'), 'Page Up').toBe(0)
  isNear(await after('Alt+ArrowDown'), aPage, 'Option+Arrow Down')
  expect(await after('Alt+ArrowUp'), 'Option+Arrow Up').toBe(0)
  isNear(await after('ControlOrMeta+ArrowDown'), most, 'Cmd+Arrow Down')
  expect(await after('ControlOrMeta+ArrowUp'), 'Cmd+Arrow Up').toBe(0)
  // Held: the key and two repeats of it.
  for (let down = 0; down < 3; down++) await page.keyboard.down('ArrowDown')
  await page.keyboard.up('ArrowDown')
  isNear(await scrolled(), Math.min(120, most), 'Arrow Down held for two repeats')
  // Two fingers on the body scroll it as they did: the window hears no wheel.
  await page.keyboard.press('Home')
  const box = (await body.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3, { steps: 4 })
  await page.mouse.wheel(0, 70)
  await expect.poll(scrolled, 'two fingers on the body').toBeGreaterThan(0)
  // By keys alone: the rows are the stop after the x, and Tab from them leaves the window.
  await page.keyboard.press('Shift+Tab')
  await expect(win(page).getByRole('button', { name: 'Put the watch window away' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(rowsBox(page)).toBeFocused()
  await page.keyboard.press('Home')
  isNear(await after('ArrowDown'), Math.min(40, most), 'Arrow Down by keys alone')
  await page.keyboard.press('Tab')
  await expect.poll(() => page.evaluate(() => document.activeElement?.closest('.watch-window') == null), 'Tab from the rows leaves the window').toBe(true)
  expect(await selectedIds(page), 'Tab selected no shape').toEqual(chosen)
  expect(await drawingAsText(page), 'the drawing as text and Undo’s steps').toBe(drawn)
  expect(errors).toEqual([])
})

test('Escape GIVES THE KEYBOARD BACK AND KEEPS THE SELECTION; THE KEY TO THE NEXT PART OF THE WINDOW LANDS ON THE ROWS; THE RUN’S KEYS WORK FROM THE ROWS, AND AT THE NEXT STOP THE ROWS HOLD THE KEYBOARD AGAIN', async ({ page }) => {
  const errors = await toTheStop(page, '2d', 1)
  await watchThisStop(page)
  const [drawn, chosen, first] = [await drawingAsText(page), await selectedIds(page), cornerAndWidth(await winBox(page))]
  await pressOnARow(page)
  await page.keyboard.press('Escape')
  expect(await keyboardOnThePage(page), 'after Escape the keyboard is on the page').toBe(true)
  expect(await selectedIds(page), 'Escape with the keyboard in the window keeps the selection').toEqual(chosen)
  expect(cornerAndWidth(await winBox(page)), 'the window stands').toEqual(first)
  // From the stage, the key to the next part of the window: among the bars on the stage it lands on the rows.
  await keyboardToTheBars(page)
  await expect(rowsBox(page)).toBeFocused()
  // The list of commands opens from the rows and gives the keyboard back to them.
  await typed(page, 'watch')
  await expect(rowsOfList(page).first()).toContainText('Put the watch window away')
  await page.keyboard.press('Escape')
  await expect(rowsOfList(page)).toHaveCount(0)
  await expect(rowsBox(page)).toBeFocused()
  // The run's keys from the rows: at each next stop the window is back by itself, and its rows hold the keyboard again.
  await toNextStop(page, 'Alt+j')
  await expect(win(page).locator('.k-window__held')).toHaveText(PAUSES[1].piece)
  await expect(rowsBox(page)).toBeFocused()
  await toNextStop(page, 'p')
  await expect(win(page).locator('.k-window__held')).toHaveText(PAUSES[2].piece)
  await expect(rowsBox(page)).toBeFocused()
  await page.keyboard.press('ArrowDown')
  expect(await selectedIds(page), 'the selection, after an arrow at the third stop').toEqual(chosen)
  expect(await drawingAsText(page), 'the drawing as text and Undo’s steps, as at the first pause').toBe(drawn)
  expect(errors).toEqual([])
})

/* ------------------------------------------------------------------ the ring never meets a letter */

/** The rows' own box alone, at the body's top and at its foot. */
const ROWS_ALONE = { top: ['watch-window__rows'], foot: ['watch-window__rows'] }

/**
 * What is on top along the ring, asked of the window alone (the stop's message may lie over its foot): at twenty places from 3 px inside
 * the body's left side to 3 px inside its right, on the row of pixels 1 px inside the body's edge and on the row 3 px inside, the class of
 * the first thing inside the window; told as the set of classes for each side. A line of words there is a letter on the ring or in its air.
 */
const onTopAlongTheRing = (page: Page) =>
  win(page)
    .locator('.k-window__body')
    .evaluate((body) => {
      const box = body.getBoundingClientRect()
      const along = (y: number): string[] => Array.from({ length: 20 }, (_, nth) => document.elementsFromPoint(box.left + 3 + (nth * (box.width - 6)) / 19, y).find((thing) => thing.closest('.watch-window') !== null)?.className ?? 'nothing')
      const classes = (...rows: number[]): string[] => [...new Set(rows.flatMap(along))].sort()
      return { top: classes(box.top + 1, box.top + 3), foot: classes(box.bottom - 1, box.bottom - 3) }
    })

/** The boxes of the window to 0.1 px: the window, its head, its body, the rows' box, every name and every row, with how far the body can scroll; and the first name's letters apart. */
const boxesOfTheWindow = (page: Page) =>
  win(page).evaluate((shown) => {
    const round = (box: DOMRect): number[] => [box.x, box.y, box.width, box.height].map((px) => Math.round(px * 10) / 10)
    const of = (selector: string): number[][] => [...shown.querySelectorAll(selector)].map((part) => round(part.getBoundingClientRect()))
    const body = shown.querySelector('.k-window__body')!
    const words = shown.querySelector('.watch-group__name')?.firstChild
    const letters = document.createRange()
    if (words) letters.selectNode(words)
    return {
      boxes: { window: round(shown.getBoundingClientRect()), head: of('.k-window__head'), body: of('.k-window__body'), rows: of('.watch-window__rows'), names: of('.watch-group__name'), lines: of('.watch-group__row'), canScroll: body.scrollHeight - body.clientHeight },
      letters: words ? round(letters.getBoundingClientRect()) : null,
    }
  })

/** The body's two heights once they have stood still for half a second, looked at in every frame: the kit places the window again as the browser's window changes size, and its frame is looked at again every 400 ms. */
const bodyAtRest = (page: Page) =>
  win(page)
    .locator('.k-window__body')
    .evaluate(
      (body) =>
        new Promise<{ whole: number; inSight: number }>((done) => {
          let [was, since] = ['', performance.now()]
          const look = () => {
            const now = `${body.scrollHeight} ${body.clientHeight}`
            if (now !== was) [was, since] = [now, performance.now()]
            if (performance.now() - since >= 500) done({ whole: body.scrollHeight, inSight: body.clientHeight })
            else requestAnimationFrame(look)
          }
          requestAnimationFrame(look)
        }),
    )

/** The rows' two bands as the browser lays them: whether each stays, its line and its ground; with the body's ring, its outline and the window's ground to hold them against. */
const bandsOfTheRows = (page: Page) =>
  win(page).evaluate((shown) => {
    const rows = shown.querySelector('.watch-window__rows')!
    const body = getComputedStyle(shown.querySelector('.k-window__body')!)
    const band = (which: string, side: string) => {
      const style = getComputedStyle(rows, which)
      return { stays: style.position, line: `${style.getPropertyValue(`border-${side}-width`)} ${style.getPropertyValue(`border-${side}-color`)}`, ground: style.backgroundColor }
    }
    return { bands: [band('::before', 'top'), band('::after', 'bottom')], ring: body.boxShadow, outline: `${body.outlineStyle} ${body.outlineColor}`, ground: getComputedStyle(shown).backgroundColor }
  })

/** Two fingers on the window's body, the pointer at its middle. */
async function twoFingers(page: Page, by: number): Promise<void> {
  const box = (await win(page).locator('.k-window__body').boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 })
  await page.mouse.wheel(0, by)
}

test('INSIDE A DIAGRAM IN 3D, IN A BROWSER WINDOW MADE SHORTER SO THAT ITS BODY HOLDS MORE THAN FITS: THE RING NEVER MEETS A LETTER, WHOLE AND FOLDED, AND WHERE COLOURS ARE FORCED; NO BOX CHANGES FOR IT; Escape THERE LEAVES THE DIAGRAM OPEN', async ({ page }) => {
  const errors = await toTheStopInside(page, '3d')
  await watchThisStop(page)
  // The browser's window made shorter, as a person does with its own edge: the body then holds more than fits whatever the bars of the page are.
  await page.setViewportSize({ width: 1280, height: 640 })
  const { whole, inSight } = await bodyAtRest(page)
  expect(whole - inSight, `the body shows ${inSight} px of ${whole}: how far it can scroll`).toBeGreaterThanOrEqual(45)
  const body = win(page).locator('.k-window__body')
  const scrolled = () => body.evaluate((box) => box.scrollTop)
  const firstRow = async () => (await win(page).locator('.watch-group__row').first().boundingBox())!
  const { boxes } = await boxesOfTheWindow(page)
  await pressOnARow(page)
  await expect(rowsBox(page)).toBeFocused()
  expect((await boxesOfTheWindow(page)).boxes, 'the boxes of the window and how far its body can scroll, the rows holding the keyboard').toEqual(boxes)
  /** Two fingers bring the body's top edge across the middle of the first row: a line of words stands where the ring is. */
  const acrossTheFirstRow = async (): Promise<void> => {
    const [edge, row] = [(await body.boundingBox())!, await firstRow()]
    await twoFingers(page, Math.round(row.y + row.height / 2 - edge.y))
    await expect.poll(async () => (await firstRow()).y, `the first row’s top against the body’s top edge at ${edge.y}`).toBeLessThan(edge.y - 4)
    expect((await firstRow()).y + row.height, `the first row’s foot against the body’s top edge at ${edge.y}`).toBeGreaterThan(edge.y + 4)
  }
  await acrossTheFirstRow()
  expect(await onTopAlongTheRing(page), 'on top along the ring, the first row across the body’s top edge').toEqual(ROWS_ALONE)
  let foot = await scrolled()
  for (let press = 0; press < 20; press++) {
    await page.keyboard.press('ArrowDown')
    const now = await scrolled()
    if (now === foot) break
    foot = now
  }
  expect(Math.abs(foot - (whole - inSight)), `Arrow Down until it scrolls no further: the body is scrolled ${foot} px of ${whole - inSight}`).toBeLessThanOrEqual(1)
  expect(await onTopAlongTheRing(page), 'on top along the ring, the rows at the foot').toEqual(ROWS_ALONE)
  await page.keyboard.press('ControlOrMeta+ArrowUp')
  expect(await scrolled(), 'Cmd+Arrow Up: the top').toBe(0)
  expect(await onTopAlongTheRing(page), 'on top along the ring, the rows at the top').toEqual(ROWS_ALONE)
  // The bands' own style: each stays, its line is the ring's (the first colour of the body's shadow) and its ground the window's.
  const { bands, ring, ground } = await bandsOfTheRows(page)
  const line = `2px ${ring.slice(0, ring.indexOf(')') + 1)}`
  expect(bands, `the rows’ two bands, against the body’s ring “${ring}” and the window’s ground ${ground}`).toEqual([{ stays: 'sticky', line, ground }, { stays: 'sticky', line, ground }])
  // Folded, the rows hold the keyboard after the press on the fold.
  await win(page).getByRole('button', { name: 'Fold the watch window' }).click()
  await expect(win(page)).toHaveAttribute('data-folded', '')
  await expect(rowsBox(page)).toBeFocused()
  expect(await onTopAlongTheRing(page), 'on top along the ring, folded').toEqual(ROWS_ALONE)
  // A GUARD, green on main's build too: Escape from the rows gives the keyboard back and leaves the diagram open.
  const open = () => page.evaluate(() => (window.__arch3d.useDoc.getState().doc.openDiagramId as string | undefined) ?? null)
  const inside = await open()
  expect(inside, 'the diagram that is open').not.toBeNull()
  await page.keyboard.press('Escape')
  expect(await keyboardOnThePage(page), 'Escape gives the keyboard back').toBe(true)
  expect(await open(), 'the diagram that is open, after Escape from the rows').toBe(inside)
  // Where colours are forced a shadow is thrown away: the ring is the body's outline, and the bands' line is its colour.
  await page.emulateMedia({ forcedColors: 'active' })
  await win(page).getByRole('button', { name: 'Unfold the watch window' }).click()
  await expect(win(page)).not.toHaveAttribute('data-folded')
  await pressOnARow(page)
  await expect(rowsBox(page)).toBeFocused()
  await acrossTheFirstRow()
  expect(await onTopAlongTheRing(page), 'on top along the ring where colours are forced, the first row across the body’s top edge').toEqual(ROWS_ALONE)
  const forced = await bandsOfTheRows(page)
  expect(forced.outline, 'the body’s outline where colours are forced').toMatch(/^solid /)
  const forcedLine = `2px ${forced.outline.slice('solid '.length)}`
  expect(forced.bands.map((band) => [band.stays, band.line]), 'the bands’ line against the body’s outline').toEqual([['sticky', forcedLine], ['sticky', forcedLine]])
  expect(errors).toEqual([])
})

test('AT A LARGER TEXT AND IN THE LIGHT THEME THE RING NEVER MEETS A LETTER ON THE ROAD: at 130 per cent, with the rows at the top, after one Arrow Down and at the foot, what is on top along the ring is the rows’ own box; the bands are the ring’s line and the window’s ground; no box changes for them', async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem('superglass.textSize', '{"step":"130"}')
    window.localStorage.setItem('superglass.theme', 'light')
  })
  const errors = await toTheStop(page, '2d')
  await watchThisStop(page)
  const scrolled = () => win(page).locator('.k-window__body').evaluate((box) => box.scrollTop)
  const { boxes } = await boxesOfTheWindow(page)
  expect(boxes.canScroll, 'how far the body can scroll').toBeGreaterThan(40)
  await pressOnARow(page)
  await expect(rowsBox(page)).toBeFocused()
  expect(await onTopAlongTheRing(page), 'on top along the ring, the rows at the top').toEqual(ROWS_ALONE)
  await page.keyboard.press('ArrowDown')
  expect(Math.abs((await scrolled()) - 40), 'one Arrow Down: 40 px').toBeLessThanOrEqual(1)
  expect(await onTopAlongTheRing(page), 'on top along the ring, after one Arrow Down').toEqual(ROWS_ALONE)
  await page.keyboard.press('End')
  expect(Math.abs((await scrolled()) - boxes.canScroll), 'End: the foot').toBeLessThanOrEqual(1)
  expect(await onTopAlongTheRing(page), 'on top along the ring, the rows at the foot').toEqual(ROWS_ALONE)
  const { bands, ring, ground } = await bandsOfTheRows(page)
  const line = `2px ${ring.slice(0, ring.indexOf(')') + 1)}`
  expect(bands, `the rows’ two bands, against the body’s ring “${ring}” and the window’s ground ${ground}`).toEqual([{ stays: 'sticky', line, ground }, { stays: 'sticky', line, ground }])
  await page.keyboard.press('Home')
  expect(await scrolled(), 'Home: the top').toBe(0)
  expect((await boxesOfTheWindow(page)).boxes, 'the boxes of the window after all of it, back at the top').toEqual(boxes)
  expect(errors).toEqual([])
})

/* ------------------------------------------------------------------ a press on its head gives the rows the keyboard */

test('A PRESS OR A DRAG OF THE POINTER ON ITS HEAD GIVES THE ROWS THE KEYBOARD FROM THE PAGE: one Arrow Down then changes nothing of the drawing, pressed or held, also after a double press; at the next stop the rows hold the keyboard again; THE GRIP KEEPS ITS ARROWS, and a field keeps the keyboard', async ({ page }) => {
  const errors = await toTheStop(page, '2d')
  await watchThisStop(page)
  const [drawn, chosen] = [await drawingAsText(page), await selectedIds(page)]
  const untouched = async (after: string) => {
    expect(await drawingAsText(page), `the drawing as text and Undo’s steps, after ${after}`).toBe(drawn)
    expect(await selectedIds(page), `the selection, after ${after}`).toEqual(chosen)
    await expect(page.getByText(/bend point/), `no message of a moved shape, after ${after}`).toHaveCount(0)
    await expect(page.getByText('Not kept: save to a file'), `the app’s head, after ${after}`).toHaveCount(0)
  }
  const name = win(page).locator('.k-window__title')
  /** A press of the pointer on the window's name, the pointer travelling there as a hand's does. */
  const pressOnTheName = async (): Promise<void> => {
    const box = (await name.boundingBox())!
    await page.mouse.move(box.x + box.width / 2 - 30, box.y + box.height / 2 + 50, { steps: 4 })
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 6 })
    await page.mouse.down()
    await page.mouse.up()
  }
  const toThePage = async (): Promise<void> => {
    await page.keyboard.press('Escape')
    expect(await keyboardOnThePage(page), 'Escape gives the keyboard back to the page').toBe(true)
  }
  await pressOnARow(page)
  await toThePage()
  // A press on the head: on main's build the keyboard stays on the page and the arrow moves the stopped shape.
  await pressOnTheName()
  await page.keyboard.press('ArrowDown')
  await untouched('a press on the window’s name and Arrow Down')
  await expect(rowsBox(page)).toBeFocused()
  // A drag by the head: the window follows, and the keys are the window's.
  await toThePage()
  const first = cornerAndWidth(await winBox(page))
  await dragBy(page, 40, 30)
  await expect(win(page)).toHaveAttribute('data-moved', '')
  expect(cornerAndWidth(await winBox(page)), 'the window after a drag of 40 by 30').toEqual([first[0] + 40, first[1] + 30, first[2]])
  for (let down = 0; down < 3; down++) await page.keyboard.down('ArrowDown')
  await page.keyboard.up('ArrowDown')
  await untouched('a drag of the window by its head and Arrow Down held for two repeats')
  await expect(rowsBox(page)).toBeFocused()
  // A double press on the head: the first place again, and the keys are the window's.
  await toThePage()
  const box = (await name.boundingBox())!
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2)
  await expect(win(page)).not.toHaveAttribute('data-moved')
  expect(cornerAndWidth(await winBox(page)), 'at its first place again').toEqual(first)
  await page.keyboard.press('ArrowDown')
  await untouched('a double press on the window’s name and Arrow Down')
  await expect(rowsBox(page)).toBeFocused()

  // GUARDS, green on main's build too. The grip that holds the keyboard keeps it at a press on the head, and its arrows go on moving the window.
  for (let back = 0; back < 3; back++) await page.keyboard.press('Shift+Tab')
  await expect(win(page).locator('.k-window__grip')).toBeFocused()
  await expect(win(page).locator('.k-window__keys')).toBeVisible()
  await pressOnTheName()
  await expect(win(page).locator('.k-window__grip')).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect.poll(async () => cornerAndWidth(await winBox(page)), 'Arrow Right on the grip moves the window 16 px').toEqual([first[0] + 16, first[1], first[2]])
  await untouched('Arrow Right on the grip')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect.poll(async () => cornerAndWidth(await winBox(page)), 'Enter on the grip puts the window back').toEqual(first)
  expect(await keyboardOnThePage(page), 'Escape on the grip gives the keyboard back').toBe(true)
  // A field that is being typed in keeps the keyboard: the first field of the selection's tools, which stands under the window at its first place, so the window is carried aside first.
  await dragBy(page, 200, 160)
  const field = page.getByTestId('selection-toolbar').locator('input').first()
  await field.click()
  await expect(field).toBeFocused()
  await pressOnTheName()
  await expect(field).toBeFocused()
  await page.keyboard.press('Escape')
  const aside = (await name.boundingBox())!
  await page.mouse.dblclick(aside.x + aside.width / 2, aside.y + aside.height / 2)
  await expect(win(page)).not.toHaveAttribute('data-moved')

  // FROM STOP TO STOP: the rows that a press on the head gave the keyboard hold it again at the next stop.
  await pressOnARow(page)
  await toThePage()
  await pressOnTheName()
  await expect(rowsBox(page)).toBeFocused()
  await toNextStop(page, 'p')
  await expect(win(page).locator('.k-window__held')).toHaveText(PAUSES[2].piece)
  await expect(rowsBox(page)).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await untouched('Arrow Down at the next stop')
  // Its x by the pointer: the window is gone and the keyboard is on the page.
  await win(page).getByRole('button', { name: 'Put the watch window away' }).click()
  await expect(win(page)).toHaveCount(0)
  expect(await keyboardOnThePage(page), 'after a press on the x the keyboard is on the page').toBe(true)
  expect(errors).toEqual([])
})

/* ------------------------------------------------------------------ the window says whose the keys are */

/** The window's own line of its keys as the browser shows it: the words its first name carries, what that name's `::before` shows and in which colour; with the foot of the name's box. */
const lineOfTheWindow = (page: Page) =>
  win(page).evaluate((shown) => {
    const name = shown.querySelector('.watch-group__name')!
    const shows = getComputedStyle(name, '::before')
    return { carries: name.getAttribute('data-keys-here'), shows: shows.content, colour: shows.color, foot: name.getBoundingClientRect().bottom }
  })

for (const text of ['usual', '130'] as const) {
  test(`${text === 'usual' ? 'AT THE USUAL TEXT' : 'AT 130 PER CENT'}, WHILE ITS ROWS HOLD THE KEYBOARD THE WINDOW SAYS SO ON ITS FIRST LINE, AND NO BOX OF IT CHANGES; FOLDED IT SAYS IT IN THE STATUS BAR ALONE: the first name carries the words, shown in the ring’s colour; Escape takes them away; the head’s buttons are the grip, the fold and the x`, async ({ page }) => {
    if (text === '130') await page.addInitScript(() => window.localStorage.setItem('superglass.textSize', '{"step":"130"}'))
    const errors = await toTheStop(page, '2d')
    await watchThisStop(page)
    const bar = page.locator('.chrome-status__hint')
    const before = await boxesOfTheWindow(page)
    await pressOnARow(page)
    await expect(rowsBox(page)).toBeFocused()
    const line = await lineOfTheWindow(page)
    expect(line.carries, 'the words the window’s first name carries').toBe(KEYS_ON_THE_WINDOW)
    expect(line.shows, 'what the first name’s ::before shows, the rows holding the keyboard').toBe(`"${KEYS_ON_THE_WINDOW}"`)
    const { ring } = await bandsOfTheRows(page)
    expect(line.colour, `the colour of the window’s line against the body’s ring “${ring}”`).toBe(ring.slice(0, ring.indexOf(')') + 1))
    const held = await boxesOfTheWindow(page)
    expect(held.boxes, 'the boxes of the window, the first name’s among them, the rows holding the keyboard').toEqual(before.boxes)
    // The name's own letters: where they were (the name stays beside the words) or, where the words do not fit beside it, wholly under the cut of the name's box; never between.
    const [were, are] = [before.letters!, held.letters!]
    const beside = are[0] === were[0] && are[1] === were[1]
    const underTheCut = are[1] >= line.foot - 0.1
    expect(text === 'usual' ? beside : beside || underTheCut, `the first name’s letters ${JSON.stringify(are)}: where they were (${JSON.stringify(were)})${text === 'usual' ? '' : `, or wholly under the name’s foot at ${line.foot}`}`).toBe(true)
    await expect(bar).toHaveText(KEYS_IN_THE_BAR)
    await page.keyboard.press('Escape')
    expect(await keyboardOnThePage(page), 'Escape gives the keyboard back').toBe(true)
    expect((await lineOfTheWindow(page)).shows, 'what the first name’s ::before shows after Escape').toBe('none')
    expect((await boxesOfTheWindow(page)).letters, 'the first name’s letters after Escape').toEqual(were)
    await expect(bar).not.toHaveText(KEYS_IN_THE_BAR)
    // Folded by the pointer the rows hold the keyboard: no name carries the words, and the status bar alone says them.
    await win(page).getByRole('button', { name: 'Fold the watch window' }).click()
    await expect(win(page)).toHaveAttribute('data-folded', '')
    await expect(rowsBox(page)).toBeFocused()
    await expect(win(page).locator('[data-keys-here]')).toHaveCount(0)
    expect(await rowsBox(page).evaluate((box) => [...box.children].map((child) => child.className)), 'what the rows’ box holds, folded').toEqual(['watch-window__work'])
    await expect(bar).toHaveText(KEYS_IN_THE_BAR)
    expect(await win(page).evaluate((shown) => [...shown.querySelectorAll('button')].map((button) => button.getAttribute('aria-label'))), 'the window’s buttons').toEqual(['Move the watch window', 'Unfold the watch window', 'Put the watch window away'])
    expect(errors).toEqual([])
  })
}
