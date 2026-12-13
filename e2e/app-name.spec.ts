import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { NAME, TECH } from '../src/name.mjs'
import { TEXT_STEPS, USUAL } from '../src/ui/settings/textSizeChoice.ts'
import { openApp, settled } from './helpers.ts'

/*
 * The app's name at the top left of the window, before the menus: the mark and the name as a word, in the classic
 * top bar and in the simple UI's top line, on the reference drawing. The name is no control. In the classic bar it
 * stands in every window as wide as a laptop shows it, from 1,280 px up, and in a narrower one it is the first
 * thing to give way: the word is gone (in the simple UI the mark with it) and the bar's controls stand as they
 * do without it. Under the word stands the app's version, in small figures, wherever the word stands.
 * The widths at which the word goes are held from the sheets' text
 * (src/ui/chrome/chromeGivesWay.css.test.ts, src/ui/lean/lean.css.test.ts).
 */

const REFERENCE = 'sample=agent-platform-2027&theme=dark'
const WORD = '.chrome-app__name'
const MARK = '.chrome-mark'
/** What a control is made of: none of it may stand in the app's name. */
const CONTROLS = 'button, a, input, [tabindex], [title], [data-command]'
/** The key under which the browser keeps which of the two interfaces of the window is in use, and the simple one's word. */
const SHELL_KEY = `${TECH.browserPrefix.written}shell`
/** The key under which the browser keeps the size of the interface text. */
const TEXT_SIZE_KEY = `${TECH.browserPrefix.written}textSize`
/** The narrowest window, in px at the usual text size, whose classic bar shows the name as a word. */
const NAME_FROM = 1280

async function resize(page: Page, width: number, height: number): Promise<void> {
  await page.setViewportSize({ width, height })
  await page.waitForFunction((w) => window.innerWidth === w, width)
  await settled(page)
}

type Box = { left: number; right: number; middle: number; height: number }

/** Where the first thing that a selector finds is drawn, in whole px; null where nothing of it is drawn. */
const boxOf = (page: Page, selector: string): Promise<Box | null> =>
  page.evaluate((found) => {
    const element = document.querySelector(found)
    if (!element || element.getClientRects().length === 0) return null
    const { left, right, top, height } = element.getBoundingClientRect()
    return { left: Math.round(left), right: Math.round(right), middle: Math.round(top + height / 2), height: Math.round(height) }
  }, selector)

/** Whether the words of what a selector finds are cut short. */
const cut = (page: Page, selector: string) => page.locator(selector).first().evaluate((element) => element.scrollWidth > element.clientWidth)

/** The app's name as it is to a person who cannot see it and to the keyboard: one picture named by the name, with no control in it. */
async function expectNoControl(page: Page, top: string): Promise<void> {
  await expect(page.locator(top).getByRole('img', { name: NAME.display, exact: true })).toHaveCount(1)
  await expect(page.locator(`${top} .chrome-app`).locator(CONTROLS)).toHaveCount(0)
  // No pointer hand over the word, and a screen reader is told the name by the picture alone.
  const [pointer, hidden] = await page.locator(`${top} ${WORD}`).evaluate((word) => [getComputedStyle(word).cursor, word.getAttribute('aria-hidden')])
  expect(['auto', 'default']).toContain(pointer)
  expect(hidden).toBe('true')
}

/** How many of the bar's actions say their words beside their pictures. */
const actionsInWords = (page: Page) =>
  page.locator('.chrome-top button.chrome-top__action').evaluateAll((actions) => actions.filter((action) => [...action.children].some((part) => part.getAttribute('aria-hidden') !== 'true' && part.getClientRects().length > 0)).length)

test('in the classic top bar the app’s name stands as a word after the mark and before the first menu, on the bar’s own line, and is no control, in a window of 1,920 px and of 1,280 px alike, where “Present” says its word and the three actions at the bar’s end are down to their pictures; in a window of 1,279 px the word is gone, the mark stays, and the menus, the drawing’s name and the bar’s buttons stand on the one line', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 })
  const errors = await openApp(page, REFERENCE)
  const FIRST_MENU = '.chrome-top .chrome-menus button'
  const word = page.locator(`.chrome-top ${WORD}`)
  const boxes = async () => ({ bar: (await boxOf(page, '.chrome-top'))!, mark: (await boxOf(page, `.chrome-top ${MARK}`))!, menu: (await boxOf(page, FIRST_MENU))! })
  /** The bar as a window of 1,280 px shows it, with the word or without: the menus in words, the drawing's name whole, “Present” with its word, and the three actions at the bar's end down to their pictures, each with its name. */
  const expectLaptopBar = async () => {
    await expect(page.locator('.chrome-top .chrome-menus')).toBeVisible()
    await expect(page.locator('.chrome-top .chrome-menus-folded')).toBeHidden()
    await expect(page.locator('.chrome-top .chrome-title__name')).toBeVisible()
    // The name's letters are the button's words: they are what an ellipsis cuts.
    expect(await cut(page, '.chrome-top .chrome-title__name > :not([aria-hidden="true"])'), 'the drawing’s name is whole').toBe(false)
    await expect(page.locator('.chrome-top button.modes-button').filter({ hasText: 'Present' }), '“Present” says its word').toBeVisible()
    expect(await actionsInWords(page), 'the actions that say their words: “Present” alone').toBe(1)
    const names = await page.locator('.chrome-top button.chrome-top__action').evaluateAll((actions) => actions.map((action) => action.getAttribute('aria-label') ?? action.getAttribute('title') ?? action.textContent ?? ''))
    expect(names.filter((name) => name.trim() === ''), 'the actions without a name').toEqual([])
  }
  const wide = await boxes()
  for (const [width, height] of [[1920, 1080], [NAME_FROM, 720]]) {
    await resize(page, width, height)
    await expect(word).toBeVisible()
    await expect(word).toHaveText(NAME.display)
    const [{ bar, mark, menu }, name] = [await boxes(), await boxOf(page, `.chrome-top ${WORD}`)]
    expect([bar.height, mark.left], `at ${width} px the bar is as high, and the mark stands where it stood`).toEqual([wide.bar.height, wide.mark.left])
    expect(mark.right, `at ${width} px the word begins after the mark`).toBeLessThanOrEqual(name!.left)
    expect(name!.right, `at ${width} px the word ends before the first menu`).toBeLessThan(menu.left)
    expect(Math.abs(name!.middle - menu.middle), `at ${width} px the word stands on the line of the menus`).toBeLessThanOrEqual(1)
    await expectNoControl(page, '.chrome-top')
  }
  await expectLaptopBar()
  await resize(page, 1468, 720)
  expect(await actionsInWords(page), 'the actions that say their words in a window of 1,468 px').toBe(4)
  expect(await cut(page, '.chrome-top .chrome-title__name > :not([aria-hidden="true"])'), 'the drawing’s name is whole beside them').toBe(false)
  await expect(word).toBeVisible()

  await resize(page, NAME_FROM - 1, 720)
  await expect(word).toBeHidden()
  const short = await boxes()
  expect([short.bar.height, short.mark.left], 'the bar is as high, and the mark stands where it stood').toEqual([wide.bar.height, wide.mark.left])
  const sideGap = await page.locator('.chrome-top__side--left').evaluate((side) => parseFloat(getComputedStyle(side).columnGap))
  expect(short.menu.left, 'the first menu follows the mark at the side’s own gap').toBe(short.mark.right + sideGap)
  await expectLaptopBar()
  await expect(page.locator('.chrome-top').getByRole('img', { name: NAME.display, exact: true })).toHaveCount(1)
  expect(errors).toEqual([])
})

/** The widths a window is walked through: the narrowest and the widest a desktop shows, the laptops' between them, and both sides of the name's step. */
const WALKED = [1024, 1100, 1200, NAME_FROM - 1, NAME_FROM, 1366, 1440, 1512, 1600, 1728, 1920, 2560]

/**
 * What is wrong with a bar as it stands: the pairs of its parts that lie over each other, the parts that reach past its ends, and by how much the window rolls sideways.
 * A part of a row that rolls (`roller`) is where that row shows it: what has rolled out of the row lies over nothing.
 */
const faultsOf = (page: Page, top: string, roller = '') =>
  page.evaluate(([top, roller]) => {
    const bar = document.querySelector(top)!
    const row = roller === '' ? null : bar.querySelector(roller)
    const parts = [...bar.querySelectorAll('button, [role="radio"], input, a, .chrome-mark, .chrome-app__name')].filter((part) => part.getClientRects().length > 0)
    const said = (part: Element) => (part.getAttribute('aria-label') ?? part.textContent?.trim() ?? part.className).slice(0, 30)
    const boxes = parts.map((part) => {
      const [box, shows] = [part.getBoundingClientRect(), row?.contains(part) ? row.getBoundingClientRect() : null]
      return shows ? { left: Math.max(box.left, shows.left), right: Math.min(box.right, shows.right), top: box.top, bottom: box.bottom } : box
    })
    const whole = bar.getBoundingClientRect()
    const over: string[] = []
    parts.forEach((one, i) =>
      parts.slice(i + 1).forEach((other, j) => {
        const [a, b] = [boxes[i], boxes[i + 1 + j]]
        if (one.contains(other) || other.contains(one)) return
        if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) over.push(`${said(one)} over ${said(other)}`)
      }),
    )
    const past = parts.filter((_, i) => boxes[i].left < whole.left - 0.5 || boxes[i].right > whole.right + 0.5 || boxes[i].top < whole.top - 0.5 || boxes[i].bottom > whole.bottom + 0.5).map(said)
    return { over, past, rolls: Math.max(0, document.documentElement.scrollWidth - window.innerWidth), height: Math.round(whole.height), parts: parts.length }
  }, [top, roller])

/** The same of the classic bar. */
const faultsOfBar = (page: Page) => faultsOf(page, '.chrome-top')

for (const app of ['factory', 'basic'] as const) {
  for (const theme of ['dark', 'light'] as const) {
    for (const { step } of TEXT_STEPS) {
      const usual = step === USUAL.step
      test(`in ${app}, ${theme}, at ${step}% text the classic top bar is one line at every width from 1,024 to 2,560 px: none of its controls lies over another or reaches past the bar, and the window does not roll sideways; the app’s name ${usual ? 'stands from 1,280 px up and never under it' : 'never stands under 1,280 px and stands at 2,560'}`, async ({ page }) => {
        if (!usual) await page.addInitScript(([key, size]) => window.localStorage.setItem(key, JSON.stringify({ step: size })), [TEXT_SIZE_KEY, step] as const)
        await page.setViewportSize({ width: WALKED[0], height: 720 })
        const errors = await openApp(page, `app=${app}&sample=agent-platform-2027&theme=${theme}`)
        const word = page.locator(`.chrome-top ${WORD}`)
        const line = (await faultsOfBar(page)).height
        for (const width of WALKED) {
          await resize(page, width, 720)
          await settled(page)
          const { over, past, rolls, height, parts } = await faultsOfBar(page)
          expect({ over, past, rolls, height }, `at ${width} px`).toEqual({ over: [], past: [], rolls: 0, height: line })
          expect(parts, `at ${width} px the bar has its controls`).toBeGreaterThan(8)
          if (await word.isVisible()) await expectVersionUnder(page, '.chrome-top', `at ${width} px`)
          if (usual || width < NAME_FROM || width === WALKED[WALKED.length - 1]) expect(await word.isVisible(), `the app’s name at ${width} px`).toBe(width >= NAME_FROM)
        }
        expect(errors).toEqual([])
      })
    }
  }
}

test('in the simple UI’s top line the app’s mark and name stand before “Menu”, on the line’s own row, in a window of 1,280 px, and are no control; in a window of 1,000 px the two are gone together and “Menu” begins the line, the drawing’s name whole and the places, “Present” and “Agent” where the line ends; in Basic, whose line is shorter, they stand at 1,000 px too', async ({ page }) => {
  await page.addInitScript((key) => window.localStorage.setItem(key, 'lean'), SHELL_KEY)
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, REFERENCE)
  const LINE = '[data-testid="lean-top"]'
  const MENU = `${LINE} .lean-top__menu button`
  const word = page.locator(`${LINE} ${WORD}`)
  await expect(word).toBeVisible()
  await expect(word).toHaveText(NAME.display)
  const [line, mark, name, menu] = [await boxOf(page, LINE), await boxOf(page, `${LINE} ${MARK}`), await boxOf(page, `${LINE} ${WORD}`), await boxOf(page, MENU)]
  const padding = await page.locator(LINE).evaluate((top) => parseFloat(getComputedStyle(top).paddingLeft))
  expect(mark!.left, 'the mark begins the line').toBe(line!.left + padding)
  expect(mark!.right, 'the word begins after the mark').toBeLessThanOrEqual(name!.left)
  expect(name!.right, 'the word ends before “Menu”').toBeLessThan(menu!.left)
  expect(Math.abs(name!.middle - menu!.middle), 'the word stands on the row of “Menu”').toBeLessThanOrEqual(1)
  await expectNoControl(page, LINE)

  await resize(page, 1000, 720)
  await expect(page.locator(`${LINE} .lean-top__app`)).toBeHidden()
  const [shortLine, shortMenu, ends] = [await boxOf(page, LINE), await boxOf(page, MENU), await boxOf(page, `${LINE} .lean-top__ends`)]
  expect([shortLine!.height, shortMenu!.left], 'the line is as high, and “Menu” begins it').toEqual([line!.height, shortLine!.left + padding])
  expect(ends!.right, '“Present” and “Agent” end the line').toBe(shortLine!.right - padding)
  expect(await cut(page, `${LINE} .lean-name__button`), 'the drawing’s name is whole').toBe(false)
  expect(await cut(page, `${LINE} .lean-top__places`), 'the places do not roll').toBe(false)

  await page.evaluate(() => window.__app.runCommand('factory.interface.basic'))
  await page.waitForFunction(() => window.__app.useUI.getState().appMode === 'basic')
  await settled(page)
  await expect(word).toBeVisible()
  expect(await cut(page, `${LINE} .lean-name__button`), 'in Basic the drawing’s name is whole beside the app’s name').toBe(false)
  expect(errors).toEqual([])
})

/*
 * THE VERSION OF THE APP, right under the word of its name: a second, smaller line of figures in the muted colour,
 * drawn by the word's own element. So it takes no width, stands wherever the word stands and goes with it. It is
 * the version of package.json, read here from the file. A screen reader is told it once, after the name.
 */

const VERSION = (JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }).version
/** What a screen reader is told of the version: plain words after the picture, never seen. */
const HEARD = '.chrome-app__version'
const LEAN_LINE = '[data-testid="lean-top"]'
/** The simple line's row of places, which rolls where a large text leaves it too little room. */
const LEAN_PLACES = '.lean-top__places'
/** The narrowest windows, in px at the usual text size, whose simple line shows the mark and the name. */
const LEAN_NAME_FROM = { factory: 1041, basic: 717 } as const

/** The version as the word under `top` draws it: the figures, their look, and where they stand in the word's element and in the bar. */
const versionUnder = (page: Page, top: string) =>
  page.locator(`${top} ${WORD}`).evaluate((word, top) => {
    const bar = word.closest(top)!
    const muted = document.createElement('span')
    muted.style.color = 'var(--text-muted)'
    bar.append(muted)
    const [figures, name, quiet] = [getComputedStyle(word, '::after'), getComputedStyle(word), getComputedStyle(muted).color]
    muted.remove()
    const letters = document.createRange()
    letters.selectNodeContents(word)
    const [ink, box, line] = [letters.getBoundingClientRect(), word.getBoundingClientRect(), bar.getBoundingClientRect()]
    return {
      figures: figures.content,
      look: { smaller: parseFloat(figures.fontSize) < parseFloat(name.fontSize), colour: figures.color === quiet, weight: figures.fontWeight, pointer: ['auto', 'default'].includes(name.cursor) },
      // The figures' line lies under the word's letters, begins where they begin and makes the word's element no wider.
      under: box.bottom - ink.bottom >= parseFloat(figures.fontSize) - 2,
      aligned: Math.abs(ink.left - box.left) <= 0.5 && Math.abs(box.width - ink.width) <= 0.5,
      inBar: box.top >= line.top && box.bottom <= line.bottom,
    }
  }, top)

/** Holds that the version stands under the word of the name under `top`, quiet and within the bar. */
async function expectVersionUnder(page: Page, top: string, where: string): Promise<void> {
  expect(await versionUnder(page, top), where).toEqual({ figures: `"${VERSION}"`, look: { smaller: true, colour: true, weight: '400', pointer: true }, under: true, aligned: true, inBar: true })
}

/** Where the parts of a bar stand, and how high the bar is. */
const placesOf = (page: Page, top: string, parts: string) =>
  page.evaluate(
    ([top, parts]) => ({
      height: document.querySelector(top)!.getBoundingClientRect().height,
      parts: [...document.querySelectorAll(parts)].filter((part) => part.getClientRects().length > 0).map((part) => [part.getBoundingClientRect().left, part.getBoundingClientRect().right].map((px) => Math.round(px * 100) / 100)),
    }),
    [top, parts],
  )

/** The places of a bar's parts with the version under the name and without it: the case takes the figures away and lays them again. */
async function withAndWithout(page: Page, top: string, parts: string) {
  const word = page.locator(`${top} ${WORD}`)
  const withIt = await placesOf(page, top, parts)
  await word.evaluate((element) => element.removeAttribute('data-version'))
  await settled(page)
  await settled(page)
  const without = await placesOf(page, top, parts)
  await word.evaluate((element, version) => element.setAttribute('data-version', version), VERSION)
  await settled(page)
  return { withIt, without }
}

/** Holds that a screen reader is told the version once, right after the picture of the name, in words that are never seen. */
async function expectHeardOnce(page: Page, top: string): Promise<void> {
  await expect(page.locator(top).getByText(`Version ${VERSION}`, { exact: true })).toHaveCount(1)
  const heard = await page.locator(`${top} ${HEARD}`).evaluate((words) => ({ after: words.previousElementSibling?.getAttribute('role'), said: words.textContent, seen: words.getBoundingClientRect().width > 1, unheard: words.closest('[aria-hidden]') !== null }))
  expect(heard).toEqual({ after: 'img', said: `Version ${VERSION}`, seen: false, unheard: false })
  await expectNoControl(page, top)
}

test('in the classic top bar the version of the app stands right under the word of its name, in the word’s own element: smaller than the name, in the muted colour and at the usual weight, within the bar, and no control; it is the version of package.json, and a screen reader hears it once as Version and the number, after the name; it takes no room: with it and without, the bar is as high, and the mark, the menus, the name of the drawing, where it is kept and every control of the right side stand at the same px, in a window of 1,920 px and of 1,280; in a window of 1,279 px it is gone with the word', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 })
  const errors = await openApp(page, REFERENCE)
  const TOP = '.chrome-top'
  for (const width of [1920, NAME_FROM]) {
    await resize(page, width, 720)
    await expectVersionUnder(page, TOP, `at ${width} px`)
    const { withIt, without } = await withAndWithout(page, TOP, `${TOP} .chrome-mark, ${TOP} .chrome-menus button, ${TOP} .chrome-title__name, ${TOP} .chrome-keeping, ${TOP} .chrome-top__side--right :is(button, [role="radio"], input, a)`)
    expect(withIt.parts.length, `at ${width} px the bar has its parts`).toBeGreaterThan(12)
    expect(withIt, `at ${width} px the bar stands with the version as it stands without`).toEqual(without)
  }
  await expectHeardOnce(page, TOP)
  await resize(page, NAME_FROM - 1, 720)
  await expect(page.locator(`${TOP} ${WORD}`)).toBeHidden()
  expect(errors).toEqual([])
})

test('in the top line of the simple interface the version stands right under the word of the name in AI factory and in Basic, and takes no room: with it and without, the line is as high, and the mark and every control of the line stand at the same px; a screen reader hears it once, after the name; where the mark and the name go, the version is gone with them and is not heard', async ({ page }) => {
  await page.addInitScript((key) => window.localStorage.setItem(key, 'lean'), SHELL_KEY)
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, REFERENCE)
  for (const app of ['factory', 'basic'] as const) {
    if (app === 'basic') {
      await page.evaluate(() => window.__app.runCommand('factory.interface.basic'))
      await page.waitForFunction(() => window.__app.useUI.getState().appMode === 'basic')
    }
    await resize(page, 1280, 720)
    await expectVersionUnder(page, LEAN_LINE, `in ${app}`)
    const { withIt, without } = await withAndWithout(page, LEAN_LINE, `${LEAN_LINE} .chrome-mark, ${LEAN_LINE} :is(button, [role="tab"], input, a)`)
    expect(withIt.parts.length, `in ${app} the line has its parts`).toBeGreaterThan(4)
    expect(withIt, `in ${app} the line stands with the version as it stands without`).toEqual(without)
    await expectHeardOnce(page, LEAN_LINE)

    await resize(page, LEAN_NAME_FROM[app] - 1, 720)
    await expect(page.locator(`${LEAN_LINE} .lean-top__app`)).toBeHidden()
    await expect(page.locator(`${LEAN_LINE} ${HEARD}`)).toBeHidden()
  }
  expect(errors).toEqual([])
})

for (const app of ['factory', 'basic'] as const) {
  for (const theme of ['dark', 'light'] as const) {
    for (const step of [USUAL.step, TEXT_STEPS[TEXT_STEPS.length - 1].step]) {
      test(`in the simple interface, in ${app}, ${theme}, at ${step}% text the top line is one line at every width from 1,024 to 2,560 px: no part lies over another or reaches past the line, and the window does not roll sideways; where the name stands, the version stands under it within the line, and it stands in the widest window`, async ({ page }) => {
        await page.addInitScript((key) => window.localStorage.setItem(key, 'lean'), SHELL_KEY)
        if (step !== USUAL.step) await page.addInitScript(([key, size]) => window.localStorage.setItem(key, JSON.stringify({ step: size })), [TEXT_SIZE_KEY, step] as const)
        await page.setViewportSize({ width: WALKED[0], height: 720 })
        const errors = await openApp(page, `app=${app}&sample=agent-platform-2027&theme=${theme}`)
        const line = (await faultsOf(page, LEAN_LINE, LEAN_PLACES)).height
        for (const width of WALKED) {
          await resize(page, width, 720)
          const { over, past, rolls, height } = await faultsOf(page, LEAN_LINE, LEAN_PLACES)
          expect({ over, past, rolls, height }, `at ${width} px`).toEqual({ over: [], past: [], rolls: 0, height: line })
          if (await page.locator(`${LEAN_LINE} ${WORD}`).isVisible()) await expectVersionUnder(page, LEAN_LINE, `at ${width} px`)
        }
        await expect(page.locator(`${LEAN_LINE} ${WORD}`), 'the name stands in the widest window').toBeVisible()
        expect(errors).toEqual([])
      })
    }
  }
}
