import { expect, test } from '@playwright/test'
import type { Locator } from '@playwright/test'
import { wayOf } from '../src/import/testing/unread.ts'
import { letGo, said } from './fileKit.ts'
import { openApp, viewAtRest } from './helpers.ts'

test.use({ viewport: { width: 1280, height: 720 } })

/*
 * A Lucid import file that is let go on the drawing is kept as a file, and the message says the way that works.
 * The way is read with no press: in the simple UI it stands inside the cell of the saying, in the classic UI
 * inside a message that lies whole in the window. The file is made here: the mark of a zip and noughts.
 */

/** The four bytes of a zip's mark, the two low ones from their numbers, and sixty noughts. */
const PLAN = { name: 'plan.lucid', text: `PK${String.fromCharCode(3, 4)}${String.fromCharCode(0).repeat(60)}` }

const WAY = wayOf('lucidImport')

interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

/** The box of an element and the boxes of the lines of the last letters of some of its words, as the page lays them: of all of them where no count is given. */
const boxesOf = (within: Locator, words: string, last = words.length): Promise<{ around: Box; lines: Box[]; letter: number }> =>
  within.evaluate((element, [sought, letters]) => {
    const box = ({ left, top, right, bottom }: DOMRect) => ({ left, top, right, bottom })
    const walk = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
    let text = walk.nextNode() as Text | null
    while (text !== null && !text.data.includes(sought)) text = walk.nextNode() as Text | null
    if (text === null) throw new Error(`no text holds “${sought}”`)
    const range = document.createRange()
    const end = text.data.indexOf(sought) + sought.length
    range.setStart(text, end - letters)
    range.setEnd(text, end)
    return { around: box(element.getBoundingClientRect()), lines: [...range.getClientRects()].map(box), letter: Number.parseFloat(getComputedStyle(element).fontSize) }
  }, [words, last] as const)

/** Whether a box lies inside another, to a pixel. */
const inside = (inner: Box, outer: Box): boolean => inner.left >= outer.left - 1 && inner.top >= outer.top - 1 && inner.right <= outer.right + 1 && inner.bottom <= outer.bottom + 1

test('in the simple UI a Lucid import file that is let go on the drawing says the way that works, and the last word of the way lies inside the cell of the saying, clear of the dots that end a cut saying', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=lean')
  await viewAtRest(page)

  await letGo(page, [PLAN])
  const saying = said(page, 'lean', WAY)
  await expect(saying).toContainText(`${WAY}.`, { timeout: 60_000 })

  const { around, lines, letter } = await boxesOf(saying, WAY, WAY.length - WAY.lastIndexOf(' ') - 1)
  expect(lines).toHaveLength(1)
  expect(inside(lines[0], around), `the last word of the way at ${JSON.stringify(lines[0])} in the cell at ${JSON.stringify(around)}`).toBe(true)
  // Where a saying is cut, the dots stand at the right end of the cell's last line: the word ends a letter's width before it or stands on a line above.
  const onTheLastLine = lines[0].bottom > around.bottom - letter / 2
  expect(!onTheLastLine || lines[0].right <= around.right - letter, 'the last word of the way ends clear of the right end of the last line').toBe(true)
  expect(errors).toEqual([])
})

test('in the classic UI a Lucid import file that is let go on the drawing says the way that works in a message that lies whole inside the window, with no letter cut', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  await viewAtRest(page)

  await letGo(page, [PLAN])
  const message = said(page, 'full', WAY)
  await expect(message).toContainText(`${WAY}.`, { timeout: 60_000 })
  // The message has come to rest where it stands.
  await message.evaluate((element) => Promise.all(element.getAnimations().map((motion) => motion.finished)))

  const whole = (await message.locator('.chrome-toast__text').innerText()).trim()
  const { around, lines } = await boxesOf(message, whole)
  expect(inside(around, { left: 0, top: 0, right: 1280, bottom: 720 }), `the message at ${JSON.stringify(around)}`).toBe(true)
  expect(lines.length).toBeGreaterThan(1)
  for (const line of lines) expect(inside(line, around), `a line of the message at ${JSON.stringify(line)}`).toBe(true)
  expect(await message.evaluate((plate) => plate.scrollWidth <= plate.clientWidth + 1 && plate.scrollHeight <= plate.clientHeight + 1)).toBe(true)
  expect(errors).toEqual([])
})
