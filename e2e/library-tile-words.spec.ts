import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { sizesOf, TEXT_STEPS, USUAL } from '../src/ui/settings/textSizeChoice.ts'
import { openApp } from './helpers.ts'

/**
 * The Library's tiles at the largest text of the interface. A tile is as wide as at the usual text, so a word of a
 * name may be wider than its tile: the letters of that name get smaller, never under the usual text's, and no name
 * of the catalogue is broken inside a word. The line of the lit tile says its name and what it is for whole.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const LARGEST = TEXT_STEPS[TEXT_STEPS.length - 1]
const USUAL_LETTER = sizesOf(USUAL.step).sm
const NAMES = '.rail-flyout--library .picks--grid .pick__name'

/** Opens the Library at the largest text, its shapes grouped as `grouping` says. */
async function openLibrary(page: Page, app: 'factory' | 'basic', grouping: 'pack' | 'category'): Promise<void> {
  await page.addInitScript(
    ([step, grouping]) => {
      window.localStorage.setItem('superglass.textSize', JSON.stringify({ step }))
      window.localStorage.setItem('superglass.shapeGrouping', grouping)
    },
    [LARGEST.step, grouping] as const,
  )
  await openApp(page, `app=${app}&sample=tiny&mode=2d`)
  await page.locator('[data-rail="library"]').click()
  await expect(page.locator(NAMES).first()).toBeVisible()
}

/** Every name of a tile with the size of its letters, and whether a word of it stands on more than one line. */
const namesSeen = (page: Page): Promise<Array<{ name: string; letter: number; broken: boolean }>> =>
  page.evaluate((names) => {
    // What a line keeps together: a run of letters with the hyphens that end it.
    const kept = /[^\s\-\u2010]+[-\u2010]*/g
    return [...document.querySelectorAll<HTMLElement>(names)].map((name) => {
      const text = name.firstChild as Text
      const broken = [...text.data.matchAll(kept)].some((word) => {
        const range = document.createRange()
        range.setStart(text, word.index)
        range.setEnd(text, word.index + word[0].length)
        return new Set([...range.getClientRects()].filter((box) => box.width > 0).map((box) => Math.round(box.top))).size > 1
      })
      return { name: text.data, letter: parseFloat(getComputedStyle(name).fontSize), broken }
    })
  }, NAMES)

for (const [app, grouping] of [
  ['factory', 'pack'],
  ['factory', 'category'],
  ['basic', 'pack'],
] as const) {
  test(`at the largest text no name of a tile is broken inside a word (${app}, by ${grouping})`, async ({ page }) => {
    await openLibrary(page, app, grouping)
    const names = await namesSeen(page)

    expect(names.length).toBeGreaterThan(300)
    expect(names.filter((one) => one.broken).map((one) => one.name)).toEqual([])
    // Smaller letters only where a word needs them, and never under what the usual text shows.
    const letters = names.map((one) => one.letter)
    expect(Math.min(...letters)).toBeGreaterThanOrEqual(USUAL_LETTER)
    expect(Math.max(...letters)).toBe(LARGEST.sizes.sm)
    expect(letters.filter((letter) => letter === LARGEST.sizes.sm).length).toBeGreaterThan(names.length / 2)
  })
}

test('at the largest text the line of the lit tile says the longest names and hints whole', async ({ page }) => {
  await openLibrary(page, 'factory', 'pack')
  const longest = await page.evaluate(() =>
    [...document.querySelectorAll('.rail-flyout--library .picks--grid .pick')]
      .map((tile) => ({ name: tile.querySelector('.pick__name')!.textContent, letters: tile.textContent.length }))
      .sort((a, b) => b.letters - a.letters)
      .slice(0, 4)
      .map((one) => one.name),
  )
  const field = page.getByRole('combobox', { name: 'Search concepts' })
  const line = page.locator('[data-library-detail] .rail-about')

  for (const name of longest) {
    // The closest match is lit as it is typed: a step down would go to the next shape that answers.
    await field.fill(name)
    await expect(line.locator('.rail-library__detail-name')).toHaveText(name)
    expect(await line.evaluate((about) => about.scrollHeight - about.clientHeight), name).toBeLessThanOrEqual(1)
  }
})
