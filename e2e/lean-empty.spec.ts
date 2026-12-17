import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { TYPE_ADDS_A_SHAPE } from '../src/factory/words/leanLines.ts'
import { nodeCount, openApp, viewAtRest } from './helpers.ts'
import { FIELD, LINE, LIST, NAME } from './leanTyping.ts'

/*
 * WHAT AN EMPTY PLAIN DIAGRAM SAYS IN ITS MIDDLE. In the simple UI: its title and two lines, the keyboard's way
 * and the pointer's; the tool line and the foot under the drawing say the rest. The pointer's way stays in the
 * middle because at the largest text in a window of 1,024 px the foot's sentence ends before its first full
 * stop. In the advanced UI: the six lines that it said.
 */

test.use({ viewport: { width: 1024, height: 768 } })

/** A plain diagram in the simple UI and in the advanced UI, as the page opens them, before the drawing is emptied. */
const SIMPLE = 'shell=lean&app=basic&mode=2d'
const ADVANCED = 'shell=full&app=basic&mode=2d'
const HINT = '[data-testid="first-run-hints"]'
const TITLE = `${HINT} .so-hints__title`
const LINES = `${HINT} li`
const TITLE_SAYS = 'This diagram is empty'
/** The two lines of the simple UI: the keyboard's way where a typed letter starts a name, and the pointer's. */
const BY_POINTER = 'Double-click anywhere to add a box and start typing'
const TWO_LINES = [TYPE_ADDS_A_SHAPE, BY_POINTER]
/** Under which key the browser keeps the size of the interface's text. */
const TEXT_SIZE = 'superglass.textSize'

/** A new drawing with nothing on it. */
async function emptied(page: Page): Promise<void> {
  await page.keyboard.press('Alt+ControlOrMeta+n')
  await expect.poll(() => nodeCount(page)).toBe(0)
  await viewAtRest(page)
}

/** The names of the shapes on the drawing. */
const names = (page: Page): Promise<string[]> => page.evaluate(() => Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, { label: string }>).map((shape) => shape.label))

/** For the title and each line of the hint: on how many lines its words stand, whether a box cuts them, and whether they stand inside the hint and above the tool line. */
const hintStands = (page: Page) =>
  page.evaluate(
    ({ hint, words, toolLine }) => {
      const room = document.querySelector(hint)!.getBoundingClientRect()
      const floor = document.querySelector(toolLine)!.getBoundingClientRect().top
      return [...document.querySelectorAll(words)].map((box) => {
        const range = document.createRange()
        range.selectNodeContents(box)
        const rects = [...range.getClientRects()]
        return {
          lines: new Set(rects.map((rect) => Math.round(rect.top))).size,
          cut: box.scrollWidth > box.clientWidth,
          inside: rects.every((rect) => rect.left >= room.left && rect.right <= room.right && rect.top >= room.top && rect.bottom <= floor),
        }
      })
    },
    { hint: HINT, words: `${TITLE}, ${LINES}`, toolLine: LINE },
  )

test('in the simple UI an empty plain diagram says its title and two lines, the keyboard’s way and the pointer’s, at 1,024 by 768 at the largest text: no key is printed, nothing is cut or lies on the tool line; a typed “a” opens the list of shapes, the first shape takes the title and the lines away, and Undo, of its name and then of the shape, brings them back', async ({ page }) => {
  await page.addInitScript((size) => window.localStorage.setItem(size, JSON.stringify({ step: '150' })), TEXT_SIZE)
  const errors = await openApp(page, SIMPLE)
  await emptied(page)
  expect(await page.evaluate(() => document.documentElement.getAttribute('data-text-size'))).toBe('150')

  await expect(page.locator(TITLE)).toHaveText(TITLE_SAYS)
  await expect(page.locator(LINES)).toHaveText(TWO_LINES)
  await expect(page.locator(`${HINT} kbd`)).toHaveCount(0)
  expect(await hintStands(page), 'the title and the two lines: one line each, whole, inside the hint and above the tool line').toEqual(Array(3).fill({ lines: 1, cut: false, inside: true }))

  await page.keyboard.type('a')
  await expect(page.locator(LIST)).toBeVisible()
  await expect(page.locator(FIELD)).toHaveValue('a')
  await page.keyboard.press('Enter')
  await expect.poll(() => nodeCount(page)).toBe(1)
  await expect(page.locator(NAME)).toBeFocused()
  await page.keyboard.type('One')
  await page.keyboard.press('Enter')
  await expect.poll(() => names(page)).toEqual(['One'])
  await expect(page.locator(HINT)).toHaveCount(0)

  // Undo takes the typed name back, then the shape.
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => names(page)).not.toEqual(['One'])
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => nodeCount(page)).toBe(0)
  await expect(page.locator(TITLE)).toHaveText(TITLE_SAYS)
  await expect(page.locator(LINES)).toHaveText(TWO_LINES)
  expect(errors).toEqual([])
})

test('in the advanced UI an empty plain diagram says its six lines, to the letter (a guard)', async ({ page }) => {
  const errors = await openApp(page, ADVANCED)
  await emptied(page)
  await expect(page.locator(TITLE)).toHaveText(TITLE_SAYS)
  await expect(page.locator(LINES)).toHaveText([
    /^Press \S+, then \S+, to add a box and type its name, or drag a shape in from the left$/,
    BY_POINTER,
    'Drag from a dot on a shape to connect it to another',
    'Drop an SVG picture here to make a shape of it',
    /^Press \S+ to walk around it in 3D$/,
    /^Press \S+ to find every command$/,
  ])
  await expect(page.locator(`${LINES}:first-child > kbd`)).toHaveCount(2)
  expect(errors).toEqual([])
})
