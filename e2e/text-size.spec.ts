import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { RESET } from '../src/ui/settings/words.ts'
import { openApp, toSettingsTab } from './helpers.ts'

/*
 * The size of the interface text (a person can make the text of the page larger or smaller):
 * the part of Settings by keys and by the pointer, the commands by the list, what a page opens with, and
 * that the stage keeps its box. At 1280 x 720, in both interfaces.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const KEY = 'superglass.textSize'

/** The page's five text sizes at each step, in px: xs, sm, md, lg, xl. */
const TABLE: Record<string, number[]> = {
  '100': [11, 12, 13, 15, 19],
  '115': [13, 14, 15, 17, 22],
  '130': [14, 16, 17, 20, 25],
  '150': [17, 18, 20, 23, 29],
}

const INTERFACES = ['factory', 'basic'] as const

const part = (page: Page): Locator => page.locator('section[aria-label="Interface text size"]')
const option = (page: Page, name: string): Locator => part(page).getByRole('radio', { name, exact: true })

/** The five sizes as the page computes them: a word of each token's size, measured. */
const sizes = (page: Page): Promise<number[]> =>
  page.evaluate(() =>
    ['xs', 'sm', 'md', 'lg', 'xl'].map((name) => {
      const word = document.createElement('span')
      word.style.fontSize = `var(--text-${name})`
      document.body.append(word)
      const px = parseFloat(getComputedStyle(word).fontSize)
      word.remove()
      return px
    }),
  )

/** What the choice left on the page's root and in the browser's memory. */
const left = (page: Page, key = KEY) =>
  page.evaluate((kept) => ({ step: document.documentElement.getAttribute('data-text-size'), style: document.documentElement.getAttribute('style'), kept: window.localStorage.getItem(kept) }), key)

const BARE = { step: null, style: null, kept: null }

/** The page at rest after a change of size: the boxes of the stage, the bars and an open dialog the same for twelve frames in a row. */
const pageAtRest = (page: Page): Promise<void> =>
  page.evaluate(
    (frames) =>
      new Promise<void>((resolve) => {
        const boxes = () =>
          JSON.stringify(
            [...document.querySelectorAll('[data-testid="stage"], .k-dialog, .k-dialog__body, .chrome-top, .chrome-status')].map((el) => {
              const { x, y, width, height } = el.getBoundingClientRect()
              return [x, y, width, height, el.scrollTop]
            }),
          )
        let was = boxes()
        let stood = 0
        const look = () => {
          const now = boxes()
          stood = now === was ? stood + 1 : 0
          was = now
          if (stood >= frames) resolve()
          else requestAnimationFrame(look)
        }
        requestAnimationFrame(look)
      }),
    12,
  )

const stageBox = (page: Page) => page.getByTestId('stage').boundingBox()

/** Whether an element lies whole inside the window. */
async function insideWindow(el: Locator): Promise<boolean> {
  const box = (await el.boundingBox())!
  return box.x >= 0 && box.y >= 0 && box.x + box.width <= 1280 && box.y + box.height <= 720
}

/** Whether a press at the middle of an element would reach it: nothing lies over it there. */
const canBePressed = (el: Locator): Promise<boolean> =>
  el.evaluate((one) => {
    const { x, y, width, height } = one.getBoundingClientRect()
    return one.contains(document.elementFromPoint(x + width / 2, y + height / 2))
  })

/** Whether the chosen size lies whole inside the box of Settings that scrolls. */
const chosenInsideItsBox = (page: Page): Promise<boolean> =>
  part(page).evaluate((section) => {
    const chosen = section.querySelector('[role="radio"][aria-checked="true"]')!.getBoundingClientRect()
    const box = section.closest('.k-dialog__body')!.getBoundingClientRect()
    return chosen.top >= box.top && chosen.bottom <= box.bottom
  })

/** The room that the dialog's head, its strip of tabs and the row of sizes take, and how far the tab's rows are scrolled. */
const roomOverTheSizes = (page: Page) =>
  part(page).evaluate((section) => {
    const dialog = section.closest('.k-dialog')!
    const boxOf = (one: Element) => {
      const { left, top, width, height } = one.getBoundingClientRect()
      return [left, top, width, height].map((px) => Math.round(px * 100) / 100)
    }
    return {
      head: boxOf(dialog.querySelector('.k-dialog__head')!),
      strip: boxOf(dialog.querySelector('[role="tablist"]')!),
      sizes: [...section.querySelectorAll('[role="radio"]')].map(boxOf),
      scrolled: section.closest('[role="tabpanel"]')!.scrollTop,
    }
  })

/** Types into the list of commands and runs its first row. */
async function runFromTheList(page: Page, typed: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  if (typed) await page.keyboard.type(typed)
  await page.keyboard.press('Enter')
}

for (const app of INTERFACES) {
  test.describe(`in ${app}`, () => {
    test('nothing is on the page or in the browser at the usual size; each step chosen by the arrows gives the five sizes and leaves the stage its box; Settings stays in the window and its foot can be pressed', async ({ page }) => {
      await openApp(page, `sample=tiny&mode=2d&app=${app}`)
      expect(await left(page)).toEqual(BARE)
      expect(await sizes(page)).toEqual(TABLE['100'])
      const stage = await stageBox(page)

      await page.keyboard.press('ControlOrMeta+Comma')
      await toSettingsTab(page, 'General')
      await expect(part(page)).toBeAttached()
      // Tab goes from choice to choice until the row of sizes holds the keyboard.
      const usual = option(page, 'Usual')
      for (let tabs = 0; tabs < 60 && !(await usual.evaluate((one) => one === document.activeElement)); tabs++) await page.keyboard.press('Tab')
      await expect(usual).toBeFocused()

      for (const [key, step, name] of [
        ['ArrowRight', '115', '115%'],
        ['ArrowRight', '130', '130%'],
        ['End', '150', '150%'],
        ['ArrowLeft', '130', '130%'],
      ] as const) {
        await page.keyboard.press(key)
        await pageAtRest(page)
        await expect(option(page, name)).toBeFocused()
        await expect(option(page, name)).toHaveAttribute('aria-checked', 'true')
        expect(await sizes(page), step).toEqual(TABLE[step])
        expect((await left(page)).step, step).toBe(step)
        expect(await stageBox(page), step).toEqual(stage)
        expect(await insideWindow(page.locator('.k-dialog')), step).toBe(true)
        expect(await chosenInsideItsBox(page), step).toBe(true)
        for (const button of [RESET, 'Done']) {
          const foot = page.locator('.k-dialog__foot').getByRole('button', { name: button })
          expect(await insideWindow(foot), `${button} at ${step}`).toBe(true)
          expect(await canBePressed(foot), `${button} at ${step}`).toBe(true)
        }
      }
      expect(await left(page)).toMatchObject({ step: '130', kept: '{"step":"130"}' })

      await page.keyboard.press('Home')
      await pageAtRest(page)
      expect(await left(page)).toEqual(BARE)
      expect(await sizes(page)).toEqual(TABLE['100'])

      // The foot's two buttons by the pointer, at the largest size. (Nothing has read the root's attributes since the
      // size was laid: a browser that writes the attribute of a style late must still leave none behind.)
      await page.keyboard.press('End')
      await pageAtRest(page)
      await page.locator('.k-dialog__foot').getByRole('button', { name: RESET }).click()
      await expect(page.locator('.settings__defaults')).toHaveText('The defaults are back.')
      expect(await left(page)).toEqual(BARE)
      await page.locator('.k-dialog__foot').getByRole('button', { name: 'Done' }).click()
      await expect(part(page)).toBeHidden()
      expect(await stageBox(page)).toEqual(stage)
    })

    test('a size pressed by the pointer stays under the pointer: a second press at the same point lands on the same size', async ({ page }) => {
      await openApp(page, `sample=tiny&mode=2d&app=${app}`)
      await page.keyboard.press('ControlOrMeta+Comma')
      await toSettingsTab(page, 'General')
      await part(page).scrollIntoViewIfNeeded()
      for (const [name, step] of [
        ['130%', '130'],
        ['150%', '150'],
        ['115%', '115'],
        ['Usual', '100'],
        ['150%', '150'],
      ] as const) {
        const box = (await option(page, name).boundingBox())!
        const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
        await page.mouse.click(at.x, at.y)
        await pageAtRest(page)
        await expect(option(page, name)).toHaveAttribute('aria-checked', 'true')
        expect(await sizes(page), name).toEqual(TABLE[step])
        const under = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[role="radio"]')?.textContent ?? null, at)
        expect(under, `under the pointer after ${name}`).toBe(name)
        await page.mouse.click(at.x, at.y)
        await pageAtRest(page)
        await expect(option(page, name)).toHaveAttribute('aria-checked', 'true')
      }
    })

    test('by the list of commands: "larger interface" steps once on the bare page and says so, Enter alone steps again, and "interface text size" opens Settings at the part with the keyboard on its row', async ({ page }) => {
      await openApp(page, `sample=tiny&mode=2d&app=${app}`)
      const stage = await stageBox(page)
      const zoom = () => page.evaluate(() => window.__app.useUI.getState().zoomPercent)
      const zoomed = await zoom()

      await page.keyboard.press('ControlOrMeta+k')
      await page.keyboard.type('larger interface')
      await expect(page.locator('[role="option"]').first()).toHaveAttribute('data-command', 'settings.textLarger')
      await page.keyboard.press('Enter')
      await expect(page.locator('.k-dialog')).toHaveCount(0)
      await pageAtRest(page)
      expect(await sizes(page)).toEqual(TABLE['115'])
      await expect(page.locator('.chrome-toast', { hasText: 'Interface text: 115%. The drawing keeps its own zoom.' })).toBeVisible()

      // The empty list leads with what ran last.
      await runFromTheList(page, '')
      await pageAtRest(page)
      expect(await sizes(page)).toEqual(TABLE['130'])
      expect(await left(page)).toMatchObject({ step: '130', kept: '{"step":"130"}' })
      await expect(page.locator('.chrome-toast', { hasText: 'Interface text: 130%. The drawing keeps its own zoom.' })).toBeVisible()
      // The message of 115% names a size the page no longer has: the newest stands alone.
      await expect(page.locator('.chrome-toast', { hasText: 'Interface text' })).toHaveCount(1)
      expect(await stageBox(page)).toEqual(stage)
      expect(await zoom()).toBe(zoomed)

      await page.keyboard.press('ControlOrMeta+k')
      await page.keyboard.type('interface text size')
      await expect(page.locator('[role="option"]').first()).toHaveAttribute('data-command', 'settings.textSize')
      await page.keyboard.press('Enter')
      await expect(part(page)).toBeInViewport()
      await expect(option(page, '130%')).toBeFocused()
      await expect(option(page, '130%')).toBeInViewport({ ratio: 1 })
    })
  })
}

for (const [shell, query] of Object.entries({ classic: 'sample=tiny&mode=2d', simple: 'sample=tiny&mode=2d&shell=lean' })) {
  test(`in the ${shell} interface, Settings opened at 150%: a press on "Usual" leaves "Usual" under the pointer and scrolls nothing, and the dialog’s head, its strip of tabs and the row of sizes take the same room at each of the four sizes`, async ({ page }) => {
    await page.addInitScript((key) => window.localStorage.setItem(key, '{"step":"150"}'), KEY)
    await openApp(page, query)
    await page.keyboard.press('ControlOrMeta+Comma')
    await toSettingsTab(page, 'General')
    await pageAtRest(page)
    expect(await sizes(page)).toEqual(TABLE['150'])
    const atTheLargest = await roomOverTheSizes(page)
    expect(atTheLargest.scrolled).toBe(0)

    for (const [name, step] of [
      ['Usual', '100'],
      ['115%', '115'],
      ['130%', '130'],
      ['150%', '150'],
    ] as const) {
      const box = (await option(page, name).boundingBox())!
      const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
      await page.mouse.click(at.x, at.y)
      await pageAtRest(page)
      await expect(option(page, name)).toHaveAttribute('aria-checked', 'true')
      expect(await sizes(page), name).toEqual(TABLE[step])
      const under = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[role="radio"]')?.textContent ?? null, at)
      expect(under, `under the pointer after ${name}`).toBe(name)
      expect(await roomOverTheSizes(page), `the room at ${name}`).toEqual(atTheLargest)
    }
  })
}

/*
 * The same where a scroll bar takes room. Every other case runs with the scroll bars hidden, so none takes any;
 * the two below run in a browser that draws them as the platform does (on a Mac they lie over the rows and take
 * no room). With rows open under the sizes, the tab's rows can fit at one size and not at the next, so a bar can
 * come and go at a press.
 */
const whereScrollBarsTakeRoom = test.extend({
  launchOptions: [async ({ launchOptions }, use) => use({ ...launchOptions, args: launchOptions.args?.filter((arg) => arg !== '--hide-scrollbars'), ignoreDefaultArgs: ['--hide-scrollbars'] }), { scope: 'worker' }],
})

whereScrollBarsTakeRoom('with the rows of the card of a shape open, the dialog’s head, its strip of tabs and the row of sizes take the same room at each of the four sizes, whether or not the tab’s rows fit at that size', async ({ page }) => {
  await page.addInitScript((key) => window.localStorage.setItem(key, '{"step":"150"}'), KEY)
  await openApp(page, 'sample=tiny&mode=2d')
  await page.keyboard.press('ControlOrMeta+Comma')
  await toSettingsTab(page, 'General')
  await page.getByRole('button', { name: 'Card of a shape', exact: true }).click()
  // Rows that open come into sight; the row of sizes is measured with the tab at its top, as it opens.
  await part(page).evaluate((section) => void (section.closest('[role="tabpanel"]')!.scrollTop = 0))
  await pageAtRest(page)
  const atTheLargest = await roomOverTheSizes(page)

  for (const name of ['Usual', '115%', '130%', '150%']) {
    await option(page, name).click()
    await pageAtRest(page)
    await expect(option(page, name)).toHaveAttribute('aria-checked', 'true')
    expect(await roomOverTheSizes(page), `the room at ${name}`).toEqual(atTheLargest)
  }
})

// The bar's room is taken out of the padding at the rows' right, not out of the rows. A window too low for a tab's rows brings the bar.
whereScrollBarsTakeRoom('on each tab of Settings the rows end where the foot’s "Done" ends, in a window where the tab’s rows fit and in a low one where they scroll', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=2d')
  await page.keyboard.press('ControlOrMeta+Comma')
  const settings = page.locator('.k-dialog.settings')
  const tabs = await settings.getByRole('tab').allTextContents()
  expect(tabs).not.toEqual([])

  for (const tab of tabs) {
    await toSettingsTab(page, tab)
    for (const [height, scrolls] of [
      [720, false],
      [300, true],
    ] as const) {
      await page.setViewportSize({ width: 1280, height })
      await pageAtRest(page)
      const done = (await settings.locator('.k-dialog__foot').getByRole('button', { name: 'Done' }).boundingBox())!
      const rows = await settings.locator('[role="tabpanel"]:not([hidden])').evaluate((panel) => ({
        scroll: panel.scrollHeight > panel.clientHeight,
        endAt: [...panel.children].map((row) => Math.round(row.getBoundingClientRect().right * 100) / 100),
      }))
      expect(rows.scroll, `${tab}: its rows scroll in a window ${height} px high`).toBe(scrolls)
      expect(rows.endAt, `${tab} in a window ${height} px high`).not.toEqual([])
      expect(rows.endAt, `${tab} in a window ${height} px high`).toEqual(rows.endAt.map(() => Math.round((done.x + done.width) * 100) / 100))
    }
  }
})

test('a page that opens with a kept size is large at its first frame, and after a reload', async ({ page }) => {
  await page.addInitScript((key) => {
    window.localStorage.setItem(key, '{"step":"130"}')
    // What the root says in the first frame in which the app has drawn anything.
    const look = () => {
      const app = document.getElementById('root')
      if (!app || app.childElementCount === 0) return void requestAnimationFrame(look)
      const frames = ((window as unknown as { firstFrames: unknown[] }).firstFrames ??= [])
      frames.push({ step: document.documentElement.getAttribute('data-text-size'), body: getComputedStyle(document.body).fontSize })
    }
    requestAnimationFrame(look)
  }, KEY)
  const firstFrames = () => page.evaluate(() => (window as unknown as { firstFrames: unknown[] }).firstFrames)

  await openApp(page)
  expect(await firstFrames()).toEqual([{ step: '130', body: '17px' }])
  expect(await sizes(page)).toEqual(TABLE['130'])
  await page.reload()
  await page.waitForFunction(() => !!window.__app?.bridge?.root)
  expect(await firstFrames()).toEqual([{ step: '130', body: '17px' }])
})
