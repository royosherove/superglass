import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { MONO_ADVANCE } from '../src/look/mono.ts'
import { CODE_AS_MARKDOWN, FIELD, LOOKS_FIELD, NOT_AS_IT_LOOKS } from '../src/ui/noteDoc/noteDocWords.ts'
import { viewAtRest } from './helpers.ts'
import { AS_IT_LOOKS, KNOWN, labelOf, noteOpen, tagsOf, way } from './noteLooksKit.ts'

/*
 * A BLOCK OF CODE IN A STICKY NOTE. The lines between two fences of a note's Markdown are a block of code: the
 * look beside the field shows them to the letter in the monospace font, their stars, dashes and hashes as the
 * signs they are. Under "As it looks" such a note is typed into around its block: words above it, under it and
 * in every other line, while no key changes a letter of the block, which is typed as Markdown. A note whose
 * opening fence carries a word is typed as Markdown whole: the look says so and is not typed into. After Done the
 * note on the canvas is a document, and the block stands on it in the monospace font with its columns, in the
 * flat view and in 3D. By real keys and a real pointer, at 1280 x 720.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const FENCE = '`'.repeat(3)
/** Five lines of a made-up tally of crates: two of the same length, blanks before a line, a tab, and signs that are marks outside a fence. */
const TALLY = ['plums    4', '  figs  12', '- dates **2**', '\tlimes 7', '# pears 1']
const TYPED = `# Stock\n\n${FENCE}tally\n${TALLY.join('\n')}\n${FENCE}\n\nCounted at *noon*.`

test('a block of code typed into the field of a sticky note shows to the letter in the monospace font; with a word on its fence the note is not typed into as it looks and says so; after Done the note is a document', async ({ page }) => {
  const { dialog, errors, asked } = await noteOpen(page, 'sample=tiny&mode=2d')
  await dialog.getByRole('textbox', { name: FIELD }).fill(TYPED)

  const look = dialog.getByTestId('note-doc-look')
  const block = look.locator('pre.explain__code')
  await expect(block).toHaveCount(1)
  expect(await block.evaluate((el) => el.textContent)).toBe(TALLY.join('\n'))
  // Nothing between the fences is read as a mark: the one heading, the one emphasis and no list are of the lines outside.
  await expect(look.locator('.explain__heading')).toHaveText('Stock')
  await expect(look.locator('li, strong, pre *')).toHaveCount(0)
  await expect(look.locator('em')).toHaveText('noon')
  await expect(look).not.toContainText(FENCE)
  await expect(look).not.toContainText('tally')

  // Its columns stand: the tenth letter of the first line and of the second begin at the same place, and every letter is as wide as every blank.
  const columns = await block.evaluate((el) => {
    const words = el.firstChild as Text
    const leftAt = (offset: number): number => {
      const range = document.createRange()
      range.setStart(words, offset)
      range.setEnd(words, offset + 1)
      return Math.round(range.getBoundingClientRect().left * 100) / 100
    }
    const second = words.data.indexOf('\n') + 1
    return { first: leftAt(9), second: leftAt(second + 9), blank: leftAt(6) - leftAt(5), letter: leftAt(1) - leftAt(0), wider: el.scrollWidth > el.clientWidth, face: getComputedStyle(el).fontFamily }
  })
  expect(columns.first).toBe(columns.second)
  expect(columns.blank).toBeCloseTo(columns.letter, 1)
  expect(columns.wider).toBe(false)
  expect(columns.face).toContain('monospace')

  await way(dialog, AS_IT_LOOKS).click()
  await expect(dialog.getByRole('status').filter({ hasText: NOT_AS_IT_LOOKS })).toBeVisible()
  await expect(dialog.getByRole('textbox', { name: LOOKS_FIELD })).toHaveCount(0)
  await expect(dialog.locator('pre.explain__code')).toHaveCount(1)

  await dialog.getByRole('button', { name: 'Done' }).click()
  await expect(dialog).toBeHidden()
  const kept = await page.evaluate(() => {
    const note = window.__app.useDoc.getState().doc.nodes.note as { label: string; labelAs?: string }
    return { label: note.label, labelAs: note.labelAs }
  })
  expect(kept).toEqual({ label: TYPED, labelAs: 'markdown' })
  expect(asked).toEqual([])
  expect(errors).toEqual([])
})

/** A made-up firing schedule of a pottery, and the words above it. */
const SCHEDULE = ['cone 06', '  hold 10 min', 'cool closed']
const ABOVE = 'Bisque firing'

test('a block of code with no word on its fence is typed around as it looks: a letter after it is a line under it, and no key changes a letter of it', async ({ page }) => {
  const { dialog, errors, asked } = await noteOpen(page, 'sample=tiny&mode=2d')
  const fenced = `${FENCE}\n${SCHEDULE.join('\n')}\n${FENCE}`
  await dialog.getByRole('textbox', { name: FIELD }).fill(`${ABOVE}\n\n${fenced}`)
  await way(dialog, AS_IT_LOOKS).click()
  const look = dialog.getByRole('textbox', { name: LOOKS_FIELD })
  const block = look.locator('pre.explain__code')
  const letters = () => block.evaluate((el) => (el.childNodes.length === 1 && el.firstChild instanceof Text ? el.firstChild.data : null))
  expect(await letters()).toBe(SCHEDULE.join('\n'))
  expect((await tagsOf(look)).filter((tag) => !KNOWN.includes(tag))).toEqual(['PRE'])

  /** A point of the window beside a letter of the block: right after it (`after`) or right before it. */
  const beside = (offset: number, after: boolean) =>
    block.evaluate(
      (el, [at, right]) => {
        const range = document.createRange()
        range.setStart(el.firstChild!, at)
        range.setEnd(el.firstChild!, at + 1)
        const box = range.getBoundingClientRect()
        return { x: right ? box.right + 3 : box.left + 1, y: (box.top + box.bottom) / 2 }
      },
      [offset, after] as const,
    )
  const last = SCHEDULE.join('\n').length - 1
  const said = dialog.getByRole('status').filter({ hasText: CODE_AS_MARKDOWN })

  // A click at the end of the block and a letter: a line of words under the block.
  let point = await beside(last, true)
  await page.mouse.click(point.x, point.y)
  await page.keyboard.type('Unload at noon')
  await expect(look.locator('.explain > p')).toHaveText([ABOVE, 'Unload at noon'])
  await expect(said).toHaveCount(0)
  expect(await letters()).toBe(SCHEDULE.join('\n'))

  // A click at the end of the block and Backspace: the block stays, and the look says why.
  point = await beside(last, true)
  await page.mouse.click(point.x, point.y)
  await page.keyboard.press('Backspace')
  await expect(said).toBeVisible()
  expect(await letters()).toBe(SCHEDULE.join('\n'))

  // A click in the middle of the block and a letter: nothing is typed into it, and the look says why.
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.type('.')
  await expect(said).toHaveCount(0)
  point = await beside(3, false)
  await page.mouse.click(point.x, point.y)
  await page.keyboard.type('x')
  await expect(said).toBeVisible()
  expect(await letters()).toBe(SCHEDULE.join('\n'))
  await expect(look.locator('.explain > p')).toHaveText([ABOVE, 'Unload at noon.'])

  await dialog.getByRole('button', { name: 'Done' }).click()
  await expect(dialog).toBeHidden()
  expect(await labelOf(page)).toBe(`${ABOVE}\n\n${fenced}\n\nUnload at noon.`)
  await viewAtRest(page)
  await expect.poll(async () => (await drawnWith(page, 'cone 06')).length, { message: 'the block on the canvas' }).toBe(1)
  expect(asked).toEqual([])
  expect(errors).toEqual([])
})

/** Three lines of the tally as the canvas keeps them: a blank that stands is a no-break space, and a tab reaches the fourth column. */
const held = (count: number): string => String.fromCodePoint(0xa0).repeat(count)
const SHORT = ['plums    4', '  figs  12', '\tlimes 7']
const COLUMNS = [`plums${held(4)}4`, `${held(2)}figs${held(2)}12`, `${held(4)}limes 7`]
const CLOSING = 'Counted at noon.'

interface TextDrawn {
  text: string
  /** The font file that the text renderer drew it with, its size, and how wide it laid the words, in the units of the drawing. */
  font: string
  size: number
  wide: number
}

/** The texts of the stage that hold `words`, as the text renderer drew them. */
const drawnWith = (page: Page, words: string): Promise<TextDrawn[]> =>
  page.evaluate((sought) => {
    type Drawn = { text?: unknown; font?: string; fontSize?: number; textRenderInfo?: { blockBounds: number[] } | null; traverse(visit: (one: Drawn) => void): void }
    const found: TextDrawn[] = []
    ;(window.__app.bridge.root!.scene as unknown as Drawn).traverse((one) => {
      if (typeof one.text !== 'string' || !one.text.includes(sought) || !one.textRenderInfo) return
      const [left, , right] = one.textRenderInfo.blockBounds
      found.push({ text: one.text, font: one.font ?? '', size: one.fontSize ?? 0, wide: right - left })
    })
    return found
  }, words)

test('after Done the block of code stands on the canvas in the monospace font with its columns, in the flat view and in 3D', async ({ page }) => {
  const { dialog, errors, asked } = await noteOpen(page, 'sample=tiny&mode=2d')
  await dialog.getByRole('textbox', { name: FIELD }).fill(`${FENCE}\n${SHORT.join('\n')}\n${FENCE}\n\n${CLOSING}`)
  await dialog.getByRole('button', { name: 'Done' }).click()
  await expect(dialog).toBeHidden()

  for (const view of ['flat', '3D']) {
    if (view === '3D') await page.evaluate(() => window.__app.runCommand('view.3d'))
    await viewAtRest(page)
    await expect.poll(async () => (await drawnWith(page, COLUMNS[0])).length, { message: `the block in the ${view} view` }).toBe(1)
    const [block] = await drawnWith(page, COLUMNS[0])
    const [words] = await drawnWith(page, CLOSING)
    expect(block.text).toBe(COLUMNS.join('\n'))
    expect(block.font).toMatch(/mono/i)
    expect(words.font).not.toMatch(/mono/i)
    // A little smaller than the words about it; the unit rows of the page hold the size itself.
    expect(block.size).toBeLessThan(words.size)
    expect(block.size).toBeGreaterThan(words.size * 0.8)
    // Every letter and every blank is one advance wide: the block is as wide as the eleven columns of its longest line.
    expect(block.wide).toBeCloseTo(Math.max(...COLUMNS.map((line) => line.length)) * block.size * MONO_ADVANCE, 0)
  }
  expect(asked).toEqual([])
  expect(errors).toEqual([])
})
