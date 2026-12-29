import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { RECORD, RECORD_CORNER, SAVE, STOP, VIDEO_SHOWS, videoHolds } from '../src/ui/record/recordWords.ts'
import { TEXT_STEPS, USUAL } from '../src/ui/settings/textSizeChoice.ts'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { forgetKeptTakes, heldAfterStop } from './record-kept.ts'

/*
 * The sentence under the ticks of The recording in the Export window, by a real pointer. A take is made at
 * 1280 x 720 on a drawing that shows its grid, with a phase pressed, and the page is 520 x 720 when Save of the
 * corner opens the window. With the pointer at rest on a shape every tick is offered and the sentence says that
 * ticks add what was done on the canvas; with the pointer over empty ground the tick Hover is missing, with the
 * pointer never on the canvas Pointer too, and one more sentence says what was not recorded. In each the words stand whole, to their letter, inside the
 * window and under the last tick, no wider than the panel, and the panel does not scroll down. And in that page
 * of 520 px every choice of the size stands whole inside the panel and nothing in the window scrolls sideways:
 * with these takes, and with a take that offers the four ticks of the longest hints, As recorded and Full HD,
 * at each size of the interface text, where the panel may scroll down and its last word is reached by that
 * scroll.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const PHASED = 'app=basic&sample=ticket-in-three-phases&mode=2d&shell=lean'
const corner = (page: Page) => page.getByRole('group', { name: RECORD_CORNER, exact: true })
const reads = async (page: Page) => (await page.locator('.record-corner button').allTextContents()).map((words) => words.replace(/\d+:\d\d$/, ''))
const tab = (page: Page, name: string) => page.getByRole('tablist', { name: 'Interface', exact: true }).getByRole('tab', { name, exact: true })
const exportWindow = (page: Page) => page.getByRole('dialog', { name: 'Export', exact: true })
const sizeChoice = (page: Page, name: string) => exportWindow(page).getByRole('radio', { name, exact: true })
/** The size of the interface text in use, as the page says it. */
const textStep = (page: Page) => page.evaluate(() => document.documentElement.getAttribute('data-text-size') ?? '100')

/** What the corner reads while a take is held after Stop. */
let HELD: string[] = []
test.beforeEach(async ({ request }) => void (HELD = await heldAfterStop(request)))
// No case leaves a kept take behind.
test.afterEach(({ page }) => forgetKeptTakes(page))

/** What the pointer does during a take, before a phase is pressed. */
type Moves = (page: Page) => Promise<void>

const nowhere: Moves = async () => {}

/** The pointer moves over empty ground of the canvas. */
const overGround: Moves = async (page) => {
  const ground = (await page.locator('[data-testid="stage"] canvas').boundingBox())!
  const [x, y] = [ground.x + ground.width * 0.3, ground.y + ground.height * 0.85]
  expect(await page.evaluate(([left, top]) => document.elementFromPoint(left, top)?.tagName, [x, y])).toBe('CANVAS')
  await page.mouse.move(x, y)
  await page.mouse.move(x + 60, y - 10, { steps: 4 })
}

/** The pointer rests on a shape and presses nothing. */
const overShape: Moves = async (page) => {
  const shape = await shapeOnPage(page, await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes)[0]))
  await page.mouse.move(shape.x - 80, shape.y - 40)
  await page.mouse.move(shape.x, shape.y, { steps: 4 })
  await page.waitForTimeout(200)
}

/** The pointer presses a shape, which is then selected, and the view comes closer. */
const ontoShape: Moves = async (page) => {
  const shape = await shapeOnPage(page, await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes)[0]))
  await page.mouse.move(shape.x - 80, shape.y - 40)
  await page.mouse.move(shape.x, shape.y, { steps: 4 })
  await page.mouse.down()
  await page.mouse.up()
  await page.waitForTimeout(200)
  await page.evaluate(() => window.__app.runCommand('view.zoomIn'))
}

/** A take of about a second in which the pointer moves as `moves` says and a phase is pressed. */
async function recorded(page: Page, moves: Moves): Promise<void> {
  await tab(page, RECORD).click()
  await corner(page).getByRole('button', { name: RECORD }).click()
  await expect(corner(page).getByRole('button')).toHaveText(new RegExp(`^${STOP}\\d:\\d\\d$`))
  await page.waitForTimeout(300)
  await moves(page)
  await page.getByTestId('phase-bar').getByRole('radio', { name: 'Pilot', exact: true }).click()
  await page.waitForTimeout(700)
  await corner(page).getByRole('button', { name: STOP }).click()
  await expect.poll(() => reads(page)).toEqual(HELD)
  await viewAtRest(page)
}

/** The window at rest on The recording, as the page measures it: its boxes, the lines of the words under the ticks, how far the panel scrolls down, the choices of the size and what scrolls sideways. */
const measured = (page: Page) =>
  exportWindow(page).evaluate(async (el) => {
    await Promise.all(el.getAnimations().map((one) => one.finished))
    const stands = () => JSON.stringify(el.getBoundingClientRect())
    for (let was = '', now = stands(); was !== now; ) {
      await new Promise((frame) => requestAnimationFrame(frame))
      was = now
      now = stands()
    }
    const panel = el.querySelector('.xd__options')!
    const said = el.querySelector('.xd__video-holds')!
    const box = (one: Element) => {
      const { left, top, right, bottom } = one.getBoundingClientRect()
      return { left, top, right, bottom }
    }
    return {
      window: box(el),
      panel: box(panel),
      said: box(said),
      words: said.textContent,
      lines: Math.round(said.getBoundingClientRect().height / parseFloat(getComputedStyle(said).lineHeight)),
      scrollsDown: panel.scrollHeight - panel.clientHeight,
      sizes: [...el.querySelectorAll('.xd__fields [role="radio"]')].map((choice) => ({ name: choice.textContent, ...box(choice), cut: choice.scrollWidth > choice.clientWidth })),
      sideways: [el, ...el.querySelectorAll('*')].filter((one) => one.scrollWidth > one.clientWidth && /auto|scroll/.test(getComputedStyle(one).overflowX)).map((one) => one.className),
      cut: said.scrollWidth > said.clientWidth,
      ticks: [...el.querySelectorAll('input[role="switch"]')].map((tick) => document.getElementById(tick.getAttribute('aria-labelledby') ?? '')?.textContent),
      lastTick: [...el.querySelectorAll('.xd__fields .k-field')].at(-1)!.getBoundingClientRect().bottom,
    }
  })

type Room = Awaited<ReturnType<typeof measured>>

/** Each choice of the size with whether it stands whole inside the panel, from its left edge to its right. */
const sizesInPanel = (room: Room) => room.sizes.map(({ name, left, right, cut }) => [name, left >= room.panel.left && right <= room.panel.right && !cut])
const BOTH_SIZES_IN = [
  ['As recorded', true],
  ['Full HD', true],
]

const EVERY = { hover: true, pointer: true, tools: true, labels: true }
const CASES = [
  { name: 'every-tick', moves: overShape, ticks: ['Hover', 'Pointer', 'Handles and grid', 'Phase name'], sentence: VIDEO_SHOWS, title: 'With every tick offered the sentence under them says that the video shows the canvas and that ticks add what was done on it' },
  { name: 'no-hover', moves: overGround, ticks: ['Pointer', 'Grid', 'Phase name'], sentence: videoHolds({ ...EVERY, hover: false }), title: 'For a take in which the pointer rested on nothing one more sentence says that no hover was recorded' },
  { name: 'no-pointer', moves: nowhere, ticks: ['Grid', 'Phase name'], sentence: videoHolds({ ...EVERY, hover: false, pointer: false }), title: 'For a take in which the pointer never came onto the canvas that sentence says that no hover and no pointer movement was recorded' },
]

for (const theme of ['dark', 'light']) {
  for (const { name, moves, ticks, sentence, title } of CASES) {
    test(`${title}: whole, inside the window of a page of 520 px, under the last tick and no wider than the panel, which does not scroll down, and nothing scrolls sideways (${theme})`, async ({ page }) => {
      const errors = await openApp(page, `${PHASED}&theme=${theme}`)
      await viewAtRest(page)
      await page.evaluate(() => window.__app.useDoc.getState().updateSettings({ showGrid: true }))
      await recorded(page, moves)
      await page.setViewportSize({ width: 520, height: 720 })
      await corner(page).getByRole('button', { name: SAVE }).click()
      await expect(exportWindow(page).getByRole('radio', { name: 'The recording', exact: true })).toBeChecked()
      await expect(exportWindow(page).getByRole('radio', { name: 'As recorded', exact: true })).toBeChecked()

      const room = await measured(page)
      expect([room.ticks, room.words]).toEqual([ticks, sentence])
      // Whole and in the window: under the last tick, inside the box of the window, no wider than the panel, and reached with no scroll of the panel.
      expect(room.said.top).toBeGreaterThanOrEqual(room.lastTick)
      expect([room.said.left >= room.window.left, room.said.right <= room.window.right, room.said.top >= room.window.top, room.said.bottom <= room.window.bottom]).toEqual([true, true, true, true])
      expect([room.said.left >= room.panel.left, room.said.right <= room.panel.right, room.cut]).toEqual([true, true, false])
      expect(room.scrollsDown).toBeLessThanOrEqual(1)
      expect(room.lines).toBeGreaterThan(1)
      expect([sizesInPanel(room), room.sideways]).toEqual([BOTH_SIZES_IN, []])

      const look = process.env.VIDEO_SAYS_LOOK
      if (look) {
        await page.screenshot({ path: join(look, `${name}-${theme}.png`) })
        writeFileSync(join(look, `${name}-${theme}.json`), JSON.stringify(room, null, 1))
      }
      expect(errors).toEqual([])
    })
  }

  test(`In a page of 520 px, at each size of the interface text, both sizes stand whole inside the panel and nothing scrolls sideways with the four ticks of the longest hints, As recorded and Full HD, and a scroll down reaches the last word (${theme})`, async ({ page }) => {
    const errors = await openApp(page, `${PHASED}&theme=${theme}`)
    await viewAtRest(page)
    await page.evaluate(() => window.__app.useDoc.getState().updateSettings({ showGrid: true }))
    await recorded(page, ontoShape)
    await page.setViewportSize({ width: 520, height: 720 })
    await corner(page).getByRole('button', { name: SAVE }).click()
    await expect(sizeChoice(page, 'As recorded')).toBeChecked()

    for (const { step } of TEXT_STEPS) {
      if (step !== USUAL.step) await page.evaluate(() => window.__app.runCommand('settings.textLarger'))
      expect(await textStep(page)).toBe(step)

      await sizeChoice(page, 'As recorded').click()
      await expect(sizeChoice(page, 'As recorded')).toBeChecked()
      const asRecorded = await measured(page)
      expect(asRecorded.ticks).toEqual(['Hover', 'Pointer', 'Handles and grid', 'Phase name and commands'])
      expect([sizesInPanel(asRecorded), asRecorded.sideways], `as recorded, text at ${step}`).toEqual([BOTH_SIZES_IN, []])

      // Full HD is in sight: a real press reaches it, and its hint comes under the switch.
      await sizeChoice(page, 'Full HD').click()
      await expect(sizeChoice(page, 'Full HD')).toBeChecked()
      const fullHd = await measured(page)
      expect([sizesInPanel(fullHd), fullHd.sideways, fullHd.words], `Full HD, text at ${step}`).toEqual([BOTH_SIZES_IN, [], VIDEO_SHOWS])

      const look = process.env.VIDEO_SAYS_LOOK
      if (look) {
        await exportWindow(page).locator('.xd__options').evaluate((panel) => panel.scrollTo(0, 0))
        await page.screenshot({ path: join(look, `longest-full-hd-${step}-${theme}.png`) })
        writeFileSync(join(look, `longest-full-hd-${step}-${theme}.json`), JSON.stringify({ asRecorded, fullHd }, null, 1))
      }

      // Where the panel has to scroll down, the scroll brings the last word inside it.
      await exportWindow(page).locator('.xd__options').evaluate((panel) => panel.scrollTo(0, panel.scrollHeight))
      const atEnd = await measured(page)
      expect(atEnd.said.bottom, `the last word, text at ${step}`).toBeLessThanOrEqual(atEnd.panel.bottom)
    }
    expect(errors).toEqual([])
  })
}
