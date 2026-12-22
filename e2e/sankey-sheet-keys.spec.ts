import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, settled } from './helpers.ts'
import { paste, tableOf } from './sankeyKit.ts'

/**
 * The amounts of a Sankey in the options of a bar, by real keys. Held: Down and Up walk from amount to amount
 * over the headings, Enter keeps what was typed and goes one row down, and one Tab leaves the rows; in a sheet
 * that is longer than its box the amount with the keyboard is seen whole under the heads of the columns at
 * every step; and after an amount was typed the polite region of the page holds the sentence of the bar with
 * its new sums. Every name and amount is made up.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const KITCHEN = [
  ['Market', 'Pantry', '40'],
  ['Garden', 'Pantry', '15'],
  ['Pantry', 'Soup', '22'],
  ['Pantry', 'Bread', '18'],
  ['Pantry', 'Jam', '9'],
]
/** A barn that 200 plots bring their hay to. */
const BARN = Array.from({ length: 200 }, (_, at) => [`Plot ${at + 1}`, 'Barn', '3'])

/** Lays a table by a paste on the drawing and opens the options of one of its bars: the tab of the amounts shows. */
async function openAmounts(page: Page, rows: string[][], bar: string) {
  await paste(page, tableOf(rows))
  await expect.poll(() => page.evaluate(() => (Object.values(window.__app.useDoc.getState().doc.edges) as Array<{ sankey?: string }>).filter((edge) => edge.sankey !== undefined).length)).toBe(rows.length)
  await page.evaluate(
    ([options, name]) => {
      const { useDoc, useUI, runCommand } = window.__app
      const picked = (Object.values(useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((node) => node.label === name)!
      useUI.getState().select({ nodeIds: [picked.id], edgeIds: [] })
      runCommand(options)
    },
    ['edit.options', bar],
  )
  await settled(page)
  return page.getByRole('dialog')
}

/** The name of the row whose amount has the keyboard; else what has it, and whether it stands in the rows. */
const keyboardIn = (page: Page) =>
  page.evaluate(() => {
    const has = document.activeElement
    const row = has?.closest('tbody tr')
    return row ? (row.querySelector('th')?.textContent ?? '') : `${has?.closest('table') ? 'in' : 'outside'} the rows: ${has?.getAttribute('role') ?? has?.tagName}`
  })

/** How far the row with the keyboard is cut off: by the heads of the columns above it, by the foot of the box below it. Nought twice where it is seen whole. */
const cutOff = (page: Page) =>
  page.evaluate(() => {
    const row = document.activeElement!.closest('tr')!.getBoundingClientRect()
    const box = document.activeElement!.closest('.sheet-rows')!
    const heads = box.querySelector('thead th')!.getBoundingClientRect()
    return { above: Math.max(0, Math.round(heads.bottom - row.top)), below: Math.max(0, Math.round(row.bottom - box.getBoundingClientRect().bottom)) }
  })

const steps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length)

test('the amounts of a bar by keys: Down and Up from amount to amount, Enter one row down, one Tab out of the rows', async ({ page }) => {
  const errors = await openApp(page, 'app=basic&sample=tiny&mode=2d')
  const dialog = await openAmounts(page, KITCHEN, 'Pantry')
  const amounts = dialog.locator('tbody tr input')
  await expect(amounts).toHaveCount(5)
  const names = await dialog.locator('tbody tr:has(input) th').allTextContents()

  await amounts.first().focus()
  const down: string[] = []
  for (let press = 0; press < 5; press++) {
    await page.keyboard.press('ArrowDown')
    down.push(await keyboardIn(page))
  }
  expect(down).toEqual([...names.slice(1), names[4]])
  const up: string[] = []
  for (let press = 0; press < 5; press++) {
    await page.keyboard.press('ArrowUp')
    up.push(await keyboardIn(page))
  }
  expect(up).toEqual([...names.slice(0, 4).reverse(), names[0]])

  const before = await steps(page)
  await page.keyboard.type('44')
  await page.keyboard.press('Enter')
  expect(await keyboardIn(page)).toBe(names[1])
  await expect(amounts.first()).toHaveValue('44')
  expect(await steps(page)).toBe(before + 1)

  await page.keyboard.press('Tab')
  expect(await keyboardIn(page)).toMatch(/^outside the rows/)
  await page.keyboard.press('Shift+Tab')
  expect(await keyboardIn(page)).toBe(names[1])
  await page.keyboard.press('Shift+Tab')
  expect(await keyboardIn(page)).toBe('outside the rows: radio')
  expect(errors).toEqual([])
})

test('a sheet longer than its box: the amount with the keyboard is seen whole under the heads of the columns at every step down and up', async ({ page }) => {
  const errors = await openApp(page, 'app=basic&sample=tiny&mode=2d')
  const dialog = await openAmounts(page, BARN, 'Barn')
  await dialog.locator('tbody tr input').first().focus()
  expect(await keyboardIn(page)).toBe('Plot 1')

  for (const [key, ends] of [
    ['ArrowDown', 'Plot 61'],
    ['ArrowUp', 'Plot 1'],
  ]) {
    for (let press = 0; press < 60; press++) {
      await page.keyboard.press(key)
      expect(await cutOff(page), `after ${press + 1} presses of ${key}`).toEqual({ above: 0, below: 0 })
    }
    expect(await keyboardIn(page)).toBe(ends)
    expect(await dialog.locator('tbody tr:not(.sheet-rows__room)').count()).toBeLessThanOrEqual(40)
  }
  expect(errors).toEqual([])
})

test('after an amount was typed the polite region of the page holds the sentence of the picked bar with its new sums', async ({ page }) => {
  const errors = await openApp(page, 'app=basic&sample=tiny&mode=2d')
  const dialog = await openAmounts(page, KITCHEN, 'Pantry')
  const region = page.getByTestId('stage-status')
  const sums = dialog.locator('.sankey-sheet__sums')
  await expect(sums).toContainText('takes in 55, sends on 49')
  await expect(region).toContainText((await sums.textContent())!)

  const first = dialog.locator('tbody tr input').first()
  const comesIn = 55 - Number(await first.inputValue()) + 70
  await first.focus()
  await page.keyboard.type('70')
  await page.keyboard.press('Enter')
  await expect(sums).toContainText(`takes in ${comesIn}, sends on 49`)
  await expect(region).toContainText((await sums.textContent())!)
  expect(errors).toEqual([])
})
