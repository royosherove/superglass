import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { sizesOf, TEXT_STEPS, USUAL } from '../src/ui/settings/textSizeChoice.ts'
import { openApp, pressIsOver } from './helpers.ts'

/*
 * At 115, 130 and 150 per cent the page's words still fit (a person can make the text of the page larger,
 * and a larger text must not cut a word off): the top bar gives way as a narrower bar does and the
 * diagram's name stays, "Present" can be pressed, the status line's sentence is whole to the feet of its
 * letters, the pair "A− A+" changes the size in one press and goes before the corner loses a word, and the
 * menus, the list of commands, Settings and a message of two lines hold. At 1280 x 720, on the reference
 * drawing, in both interfaces; the size is the key the browser keeps, set before the page loads. No unit test
 * can see any of this: vitest lays nothing out.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const KEY = 'superglass.textSize'
const REFERENCE = 'sample=agent-platform-2027&theme=dark'
const INTERFACES = ['factory', 'basic'] as const
type Interface = (typeof INTERFACES)[number]

/** The larger steps of the one list, each with the letter of the top bar (`--text-md`) in px; the usual one is 13. */
const LARGER = TEXT_STEPS.filter(({ step }) => step !== USUAL.step).map(({ step, sizes }) => ({ step, letter: sizes.md }))
const USUAL_LETTER = sizesOf(USUAL.step).md

const LARGER_TEXT = 'settings.textLarger'
const SMALLER_TEXT = 'settings.textSmaller'
const PAIR = '.chrome-status__text-size'
const step = (page: Page) => page.evaluate(() => document.documentElement.getAttribute('data-text-size') ?? '100')

/** A command's title, read from the command and never typed. */
const titleOf = (page: Page, id: string): Promise<string> =>
  page.evaluate((command) => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === command)!.title, id)

/** Opens the reference at a kept size of the interface text. */
async function openAt(page: Page, app: Interface, kept: string): Promise<string[]> {
  if (kept !== '100') {
    await page.addInitScript(([key, size]) => {
      if (window.localStorage.getItem(key) === null) window.localStorage.setItem(key, JSON.stringify({ step: size }))
    }, [KEY, kept] as const)
  }
  return openApp(page, `app=${app}&${REFERENCE}`)
}

/** The page at rest after a change of size or of width: the boxes of the bars' parts the same for twelve frames in a row. */
const atRest = (page: Page): Promise<void> =>
  page.evaluate(
    (frames) =>
      new Promise<void>((resolve) => {
        const boxes = () =>
          JSON.stringify(
            [...document.querySelectorAll('[data-testid="stage"], .chrome-top > *, .chrome-title__name, .chrome-status, .chrome-status__hint, .chrome-status__facts > *, .k-menu, .k-dialog')].map((el) => {
              const { x, y, width, height } = el.getBoundingClientRect()
              return [x, y, width, height, (el as HTMLElement).hidden]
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

/** The top bar and the status line as a person sees them, measured. */
const bars = (page: Page) =>
  page.evaluate(() => {
    const q = (selector: string) => document.querySelector<HTMLElement>(selector)
    const seen = (el: HTMLElement | null): el is HTMLElement => !!el && !el.hidden && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0
    const inkOf = (el: HTMLElement) => {
      const words = document.createRange()
      words.selectNodeContents(el)
      return words.getBoundingClientRect()
    }
    /** Whether a press on the element's centre reaches it, inside the window. */
    const answers = (el: HTMLElement | null) => {
      if (!seen(el)) return false
      const box = el.getBoundingClientRect()
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
      return !!hit && (el.contains(hit) || hit.contains(el)) && box.left >= 0 && box.top >= 0 && box.right <= window.innerWidth && box.bottom <= window.innerHeight
    }
    const top = q('.chrome-top')!
    const name = q('.chrome-title__name')!
    const padding = getComputedStyle(name)
    const status = q('.chrome-status')!
    const bar = status.getBoundingClientRect()
    const sentence = q('.chrome-status__hint')!
    const room = sentence.getBoundingClientRect()
    const ink = inkOf(sentence)
    const corner = q('.chrome-status__palette')
    const action = q('button.chrome-top__action')
    const stage = q('[data-testid="stage"]')!.getBoundingClientRect()
    return {
      menus: seen(q('.chrome-menus')) ? 'whole' : seen(q('.chrome-menus-folded')) ? 'one button' : 'none',
      actions: action && [...action.children].some((part) => part.getAttribute('aria-hidden') !== 'true' && getComputedStyle(part).display !== 'none') ? 'words' : 'pictures',
      nameWhole: inkOf(name).width <= name.getBoundingClientRect().width - parseFloat(padding.paddingLeft) - parseFloat(padding.paddingRight) + 0.5,
      presentAnswers: answers(q('.chrome-top button[data-command="factory.present"]')),
      overTheBar: top.scrollWidth - top.clientWidth,
      statusHeight: bar.height,
      sentence: {
        whole: ink.width <= room.width + 0.5,
        // The ink, not a scroll height: a line as high as its letters passes a sum and cuts the feet of g, p and y.
        toItsFeet: ink.top >= room.top - 0.5 && ink.bottom <= room.bottom + 0.5,
        inItsBar: room.top >= bar.top - 0.5 && room.bottom <= bar.bottom + 0.5,
      },
      corner: !seen(corner) ? 'none' : seen(corner.querySelector<HTMLElement>('.chrome-status__palette-long')) ? 'long' : 'short',
      pair: seen(q('.chrome-status__text-size')),
      deaf: [...status.querySelectorAll<HTMLElement>('button')].filter((button) => seen(button) && !answers(button)).map((button) => button.textContent),
      stage: [stage.x, stage.y, stage.width, stage.height].map(Math.round),
    }
  })

/**
 * Of the elements a selector finds, how many have words whose ink a box cuts in height: the rectangles of a
 * Range over each run of words against every box above them that hides its overflow. Never by scroll heights: a
 * line as high as its letters passes a sum and cuts the feet of g, p and y. Words that a list has scrolled out
 * of sight are not cut: only what is whole inside every scrolling box above it is asked.
 */
const cutAtTheFeet = (page: Page, selector: string): Promise<number> =>
  page.locator(selector).evaluateAll(
    (elements) =>
      elements.filter((element) => {
        const boxes: Array<{ scrolls: boolean; top: number; bottom: number }> = []
        for (let box: Element | null = element; box && box !== document.documentElement; box = box.parentElement) {
          const overflow = getComputedStyle(box).overflowY
          if (overflow === 'visible') continue
          const { top, bottom } = box.getBoundingClientRect()
          boxes.push({ scrolls: overflow === 'auto' || overflow === 'scroll', top, bottom })
        }
        const runs = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
        const words = document.createRange()
        for (let run = runs.nextNode(); run; run = runs.nextNode()) {
          words.selectNodeContents(run)
          for (const ink of words.getClientRects()) {
            const outside = (box: { top: number; bottom: number }) => ink.top < box.top - 0.5 || ink.bottom > box.bottom + 0.5
            if (ink.width < 1 || boxes.some((box) => box.scrolls && outside(box))) continue
            if (boxes.some((box) => !box.scrolls && outside(box))) return true
          }
        }
        return false
      }).length,
  )

/** Presses an element's centre with the pointer: a greyed button is not disabled for the browser, and a press reaches it. */
async function pressCentre(page: Page, selector: string): Promise<void> {
  const box = (await page.locator(selector).boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
}

/** Whether an element lies whole inside the window. */
const insideWindow = (page: Page, selector: string): Promise<boolean> =>
  page
    .locator(selector)
    .last()
    .evaluate((el) => {
      const box = el.getBoundingClientRect()
      return box.left >= 0 && box.top >= 0 && box.right <= window.innerWidth && box.bottom <= window.innerHeight
    })

/** Selects one shape of the drawing as it is: the status line's sentence then names it, and its facts the layer it is on. */
async function selectOne(page: Page): Promise<void> {
  await page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    useUI.getState().select({ nodeIds: [Object.keys(useDoc.getState().doc.nodes)[0]], edgeIds: [] })
  })
  await atRest(page)
}

/** Gives that shape a long name and selects it: the status line's sentence is then a long one. */
async function selectALongName(page: Page): Promise<void> {
  await page.evaluate(() => {
    const { useDoc } = window.__app
    useDoc.getState().updateNode(Object.keys(useDoc.getState().doc.nodes)[0], { label: 'Orchestrator agent that plans the release, reviews every pull request and reports' })
  })
  await selectOne(page)
}

for (const app of INTERFACES) {
  for (const { step: kept, letter } of LARGER) {
    test(`at ${kept}% in ${app} the top bar gives way as a narrower bar does: the name whole, the menus in one button, “Present” pressable; the sentence whole to its feet; the stage where it was`, async ({ page }) => {
      const errors = await openAt(page, app, kept)
      await atRest(page)
      expect(await step(page)).toBe(kept)
      const large = await bars(page)
      expect(large.nameWhole, 'the diagram’s name is whole').toBe(true)
      expect([large.menus, large.actions], `a bar of ${Math.round((1280 * USUAL_LETTER) / letter)} px at the usual size`).toEqual(['one button', 'pictures'])
      expect(large.presentAnswers, '“Present” answers a press on its centre').toBe(true)
      expect(large.overTheBar, 'nothing of the top bar leaves it').toBe(0)
      expect(large.sentence, 'nothing selected').toEqual({ whole: true, toItsFeet: true, inItsBar: true })
      expect(large.deaf, 'every button of the status line answers').toEqual([])

      await selectALongName(page)
      const named = await bars(page)
      expect([named.sentence.toItsFeet, named.sentence.inItsBar], 'a shape with a long name selected: the sentence gives way by an ellipsis, never by a cut foot').toEqual([true, true])
      expect(named.sentence.whole || (!named.pair && named.corner === 'none'), 'the sentence loses a word only after the pair and the corner have gone').toBe(true)
      expect(named.deaf).toEqual([])
      await page.keyboard.press('Escape')

      // The stage's box is the usual one: the same page, put back to the usual size.
      await page.evaluate(() => window.__app.runCommand('settings.textUsual'))
      await atRest(page)
      expect(await step(page)).toBe('100')
      const usual = await bars(page)
      expect([usual.stage, usual.statusHeight], 'the stage’s box and the status line’s height at the usual size, against the larger text’s').toEqual([large.stage, large.statusHeight])
      expect(errors).toEqual([])
    })
  }

  test(`in ${app} at the usual size a bar of 1280 x 13 / the letter shows what the bar of 1280 px shows at that letter: the menus in one button and the name whole`, async ({ page }) => {
    const errors = await openAt(page, app, '100')
    for (const { letter } of LARGER) {
      const width = Math.round((1280 * USUAL_LETTER) / letter)
      await page.setViewportSize({ width, height: 720 })
      await page.waitForFunction((w) => window.innerWidth === w, width)
      await atRest(page)
      const narrow = await bars(page)
      expect([narrow.menus, narrow.actions, narrow.nameWhole, narrow.presentAnswers], `a window of ${width} px`).toEqual(['one button', 'pictures', true, true])
    }
    expect(errors).toEqual([])
  })

  test(`in ${app} the pair “A− A+” stands at the foot of the window: “A−” greyed at the usual size with its command’s sentence, one press on “A+” a step larger, and no pair while presenting`, async ({ page }) => {
    const errors = await openAt(page, app, '100')
    await atRest(page)
    const titles = [await titleOf(page, SMALLER_TEXT), await titleOf(page, LARGER_TEXT)]
    const [smaller, larger] = [page.locator(`${PAIR} button[data-command="${SMALLER_TEXT}"]`), page.locator(`${PAIR} button[data-command="${LARGER_TEXT}"]`)]
    await expect(smaller).toHaveText('A−')
    await expect(larger).toHaveText('A+')
    await expect(smaller).toHaveAttribute('aria-disabled', 'true')
    expect((await smaller.getAttribute('aria-label'))!.startsWith(`${titles[0]}. `), 'greyed, “A−” says why after its name').toBe(true)
    await expect(larger).not.toHaveAttribute('aria-disabled', 'true')
    await expect(larger).toHaveAccessibleName(titles[1])
    // The pair's letters are the page's own size, not the status line's smaller one.
    expect(await larger.evaluate((button) => [getComputedStyle(button).fontSize, getComputedStyle(button.closest('.chrome-status')!).fontSize])).toEqual(['13px', '12px'])
    expect((await bars(page)).corner, 'the pair costs the corner no word').toBe('long')

    // A greyed step says its reason once and changes nothing; the other goes one step, by one press of the pointer.
    await pressCentre(page, `${PAIR} button[data-command="${SMALLER_TEXT}"]`)
    await expect(page.locator('.chrome-toast').last()).toBeVisible()
    expect(await step(page)).toBe('100')
    await larger.click()
    await atRest(page)
    expect(await step(page)).toBe('115')
    await expect(smaller).not.toHaveAttribute('aria-disabled', 'true')
    expect(await larger.evaluate((button) => getComputedStyle(button).fontSize)).toBe('15px')
    const after = await bars(page)
    expect([after.pair, after.corner, after.sentence, after.deaf]).toEqual([true, 'long', { whole: true, toItsFeet: true, inItsBar: true }, []])

    // With the focus on it Enter presses it. (The focus is given here: no key of the app brings it there, Tab selects the next shape.)
    await pressIsOver(page)
    await smaller.focus()
    await page.keyboard.press('Enter')
    await atRest(page)
    expect(await step(page)).toBe('100')

    await page.evaluate(() => window.__app.runCommand('factory.present'))
    await page.waitForFunction(() => window.__app.useUI.getState().presenting)
    await expect(page.locator(PAIR)).toBeHidden()
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => !window.__app.useUI.getState().presenting)
    await expect(page.locator(PAIR)).toBeVisible()
    expect(errors).toEqual([])
  })

  // What a person is pressing never leaves under the pointer: the counts go before the pair, and with a shape selected the layer's fact too.
  for (const selected of [false, true]) {
    test(`in ${app}${selected ? ' with one shape selected' : ''} “A+” pressed from the usual size to 150% with the pointer at rest on it is under the pointer at every step`, async ({ page }) => {
      const errors = await openAt(page, app, '100')
      if (selected) await selectOne(page)
      await atRest(page)
      const larger = `${PAIR} button[data-command="${LARGER_TEXT}"]`
      const box = (await page.locator(larger).boundingBox())!
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
      await page.mouse.move(x, y)
      for (const reached of ['115', '130', '150']) {
        // The pointer does not move: a press is the button down and up where it rests.
        await page.mouse.down()
        await page.mouse.up()
        await atRest(page)
        expect(await step(page), 'one press, one step').toBe(reached)
        const underThePointer = await page.evaluate(([px, py, selector]) => document.elementFromPoint(px, py)?.closest('button') === document.querySelector(selector), [x, y, larger] as const)
        expect(underThePointer, `at ${reached}% “A+” is still under the pointer`).toBe(true)
        const { pair, corner, sentence } = await bars(page)
        expect([pair, corner, sentence.whole], `at ${reached}% the pair stands beside the corner’s long wording and a whole sentence`).toEqual([true, 'long', true])
      }
      expect(errors).toEqual([])
    })
  }

  test(`in ${app} at 150% “A+” is greyed with its command’s sentence, its letters whole in its button, and “A−” goes a step back`, async ({ page }) => {
    const errors = await openAt(page, app, '150')
    await atRest(page)
    const title = await titleOf(page, LARGER_TEXT)
    const larger = page.locator(`${PAIR} button[data-command="${LARGER_TEXT}"]`)
    await expect(larger).toHaveAttribute('aria-disabled', 'true')
    expect((await larger.getAttribute('aria-label'))!.startsWith(`${title}. `)).toBe(true)
    // Letters of 20 px in a control of 24: no box cuts them, and both buttons answer inside the bar.
    expect(await cutAtTheFeet(page, `${PAIR} button`), 'buttons of the pair whose letters are cut').toBe(0)
    expect((await bars(page)).deaf).toEqual([])
    await pressCentre(page, `${PAIR} button[data-command="${LARGER_TEXT}"]`)
    await expect(page.locator('.chrome-toast').last()).toBeVisible()
    expect(await step(page)).toBe('150')
    await page.locator(`${PAIR} button[data-command="${SMALLER_TEXT}"]`).click()
    await atRest(page)
    expect(await step(page)).toBe('130')
    expect(errors).toEqual([])
  })

  test(`in ${app} at 115%, as the window narrows, the pair goes before the corner loses a word and the corner before the sentence does`, async ({ page }) => {
    const errors = await openAt(page, app, '115')
    const seen: string[] = []
    for (let width = 1280; width >= 700; width -= 20) {
      await page.setViewportSize({ width, height: 720 })
      await page.waitForFunction((w) => window.innerWidth === w, width)
      await atRest(page)
      const { pair, corner, sentence } = await bars(page)
      expect(!pair || corner === 'long', `at ${width} px the pair stands only beside the corner’s long wording`).toBe(true)
      expect(sentence.whole || (!pair && corner === 'none'), `at ${width} px the sentence loses a word only after both have gone`).toBe(true)
      expect(sentence.toItsFeet, `at ${width} px`).toBe(true)
      seen.push(`${pair ? 'pair' : 'no pair'}, ${corner}`)
    }
    expect(seen[0], 'in a window of 1280 px').toBe('pair, long')
    expect(seen, 'somewhere on the way the pair has gone and the corner still says its long wording').toContain('no pair, long')
    expect(errors).toEqual([])
  })
}

for (const { step: kept } of LARGER) {
  test(`at ${kept}% in the distraction-free build and on the whole screen the status line’s sentence is whole to its feet and its buttons answer`, async ({ page }) => {
    const errors = await openAt(page, 'factory', kept)
    await page.evaluate(() => window.__app.runCommand('view.buildOnly'))
    await atRest(page)
    const building = await bars(page)
    expect([building.sentence.toItsFeet, building.sentence.inItsBar, building.deaf], 'the distraction-free build').toEqual([true, true, []])
    expect(!building.pair || building.corner === 'long').toBe(true)
    await page.evaluate(() => window.__app.runCommand('view.buildOnly'))
    await page.keyboard.press('Alt+Enter')
    await page.waitForFunction(() => !!document.fullscreenElement)
    await atRest(page)
    const whole = await bars(page)
    expect([whole.sentence.toItsFeet, whole.sentence.inItsBar, whole.deaf], 'the whole screen').toEqual([true, true, []])
    await page.keyboard.press('Alt+Enter')
    await page.waitForFunction(() => !document.fullscreenElement)
    expect(errors).toEqual([])
  })
}

for (const app of INTERFACES) {
  test(`in ${app} at 150% every menu of the bar stands inside the window and End brings its last row in sight; View > Interface is inside`, async ({ page }) => {
    const errors = await openAt(page, app, '150')
    await page.locator('.chrome-menus-folded button').first().click()
    const rows = page.locator('.k-menu').first().locator(':scope > [role^="menuitem"]')
    await expect(rows.first()).toBeVisible()
    const names = await rows.allTextContents()
    expect(names.length, 'the nine menus in the one button').toBeGreaterThanOrEqual(8)
    for (const [at, name] of names.entries()) {
      await rows.nth(at).hover()
      await expect(page.locator('.k-menu')).toHaveCount(2)
      await atRest(page)
      expect(await insideWindow(page, '.k-menu'), `the menu ${name.trim()}`).toBe(true)
      // The keyboard goes into the menu and to its end: the last row is then whole inside the menu's box.
      await page.keyboard.press('ArrowRight')
      await page.keyboard.press('End')
      const reached = await page
        .locator('.k-menu')
        .last()
        .evaluate((menu) => {
          const last = [...menu.querySelectorAll(':scope > [role^="menuitem"]')].at(-1)!.getBoundingClientRect()
          const box = menu.getBoundingClientRect()
          return last.top >= box.top - 1 && last.bottom <= box.bottom + 1 && last.bottom <= window.innerHeight
        })
      expect(reached, `the menu ${name.trim()}: End brings its last row in sight`).toBe(true)
      await page.keyboard.press('ArrowLeft')
    }
    await rows.filter({ hasText: /^View/ }).first().hover()
    await expect(page.locator('.k-menu')).toHaveCount(2)
    await page.locator('.k-menu').nth(1).locator(':scope > [role^="menuitem"]', { hasText: /^Interface/ }).first().hover()
    await expect(page.locator('.k-menu')).toHaveCount(3)
    await atRest(page)
    expect(await insideWindow(page, '.k-menu'), 'View > Interface').toBe(true)
    expect(errors).toEqual([])
  })
}

// Beside the sentence of a bar at rest the counts have their room at 130%. A selected shape’s sentence is longer: there the counts go for the pair, and the layer’s fact stays.
for (const selected of [false, true]) {
  test(`in basic at 130% with ${selected ? 'one shape selected the counts have gone before the pair' : 'nothing selected the counts stand beside the pair'}: the pair stands beside the corner’s long wording and a whole sentence`, async ({ page }) => {
    const errors = await openAt(page, 'basic', '130')
    if (selected) await selectOne(page)
    await atRest(page)
    const { pair, corner, sentence } = await bars(page)
    expect([pair, corner, sentence.whole]).toEqual([true, 'long', true])
    await expect(page.locator('.chrome-status__counts')).toBeVisible({ visible: !selected })
    await expect(page.locator('.chrome-status__layer')).toBeVisible()
    expect(errors).toEqual([])
  })
}

test('at 150% the list of commands and Settings stand inside the window, and a message of two lines has lines that do not touch', async ({ page }) => {
  const errors = await openAt(page, 'factory', '150')
  await page.keyboard.press('Control+k')
  await expect(page.locator('.palette__row').first()).toBeVisible()
  await atRest(page)
  expect(await insideWindow(page, '.k-dialog'), 'the list of commands').toBe(true)
  for (const typed of ['', 'text']) {
    await page.keyboard.type(typed)
    await atRest(page)
    // By boxes: no row's name is cut in its width beside its key.
    const cut = await page.locator('.palette__row').evaluateAll((rows) =>
      rows.filter((row) => {
        const title = row.querySelector<HTMLElement>('.palette__title')!
        const list = row.closest('.palette__list')!.getBoundingClientRect()
        const box = row.getBoundingClientRect()
        const whole = box.top >= list.top - 1 && box.bottom <= list.bottom + 1
        return whole && title.scrollWidth > title.clientWidth + 1
      }).length,
    )
    expect(cut, `the list with “${typed}” typed: rows in sight whose name is cut`).toBe(0)
    // By the ink: a row's name, its second line and its key, to the feet of their letters, in rows that keep their 32 px.
    expect(await cutAtTheFeet(page, '.palette__title, .palette__hint, .palette__group, .palette__keys kbd'), `the list with “${typed}” typed: names, second lines and keys cut at their feet`).toBe(0)
    expect(await page.locator('.palette__row').evaluateAll((rows) => [...new Set(rows.map((row) => row.getBoundingClientRect().height))]), 'every row’s height').toEqual([32])
  }
  await page.keyboard.press('Escape')

  await page.keyboard.press('Control+,')
  await expect(page.locator('.k-dialog')).toBeVisible()
  await atRest(page)
  expect(await insideWindow(page, '.k-dialog'), 'Settings').toBe(true)
  await page.keyboard.press('Escape')

  await page.evaluate(() => window.__app.useUI.getState().toast('The list of recent diagrams was full, so “Delivery workflow in layers” had to make way. To keep a diagram for good, save it to a file.'))
  const message = page.locator('.chrome-toast').last()
  await expect(message).toBeVisible()
  const lines = await message.evaluate((toast) => {
    // The element that holds the sentence itself, not the picture or the button beside it.
    const sentence = [toast, ...toast.querySelectorAll('*')].find((part) => [...part.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').length > 40))!
    const words = document.createRange()
    words.selectNodeContents(sentence)
    const inks = [...words.getClientRects()].filter((ink) => ink.width > 1)
    const tops = [...new Set(inks.map((ink) => Math.round(ink.top)))].sort((a, b) => a - b)
    return { count: tops.length, apart: tops[1] - tops[0], high: Math.max(...inks.map((ink) => ink.height)) }
  })
  expect(lines.count, 'the message runs to a second line').toBeGreaterThanOrEqual(2)
  expect(lines.apart, 'a line begins no higher than the letters of the line above end').toBeGreaterThanOrEqual(Math.floor(lines.high))
  expect(errors).toEqual([])
})

/** A line's height as the page lays it, in px: one line of words in a box of its own inside the element. (What the line's style says is not it: a line whose style said 18px was laid 17.98.) */
const laidLine = (lines: Locator): Promise<number> =>
  lines.evaluate((element) => {
    const line = document.createElement('span')
    line.textContent = 'gpy'
    line.style.cssText = 'position: absolute; visibility: hidden'
    element.append(line)
    const high = parseFloat(getComputedStyle(line).height)
    line.remove()
    return high
  })

test('at the usual size every step of the top bar, the status line and the view bar stands at the px it always stood at, and the lines that follow their letters are as high as they were', async ({ page }) => {
  const errors = await openAt(page, 'factory', '100')
  // The px each bar's steps always stood at, in the order the sheet writes them, and the bar's usual letter.
  // The top bar's first two are the steps at which the app's name gives way, without a warning and with one.
  const STEPS: Array<[container: string, bar: string, letter: number, widths: number[]]> = [
    ['chrome-top', '.chrome-top', 13, [1255, 1295, 1360, 1443, 1250, 1110, 1094, 1573, 1380, 1210, 1194, 600]],
    ['chrome-status', '.chrome-status', 12, [920, 720, 1270, 870]],
    ['chrome-viewbar', '.chrome-viewbar', 13, [500, 420]],
  ]
  for (const [container, bar, letter, widths] of STEPS) {
    const steps = await page.evaluate(
      ([container, bar, letter]) => {
        // The bar's steps that follow its letters, as the page's own sheet has them HERE: on a built page, as the build wrote them.
        const written: string[] = []
        const collect = (rules: CSSRuleList): void => {
          for (const rule of rules) {
            if (rule instanceof CSSContainerRule && rule.containerName === container && /[\d.]em\b/.test(rule.containerQuery)) written.push(rule.containerQuery)
            if (rule instanceof CSSGroupingRule) collect(rule.cssRules)
          }
        }
        for (const sheet of document.styleSheets) collect(sheet.cssRules)
        const element = document.querySelector<HTMLElement>(bar)!
        const child = element.firstElementChild as HTMLElement
        element.style.boxSizing = 'content-box'
        element.style.flex = 'none'
        const answers = written.map((query) => {
          const letters = Number(/([\d.]+)em/.exec(query)![1])
          const px = Math.round(letters * letter)
          const probe = document.createElement('style')
          probe.textContent = `@container ${container} ${query} { ${bar} > * { --takes-its-step: yes } }`
          document.head.append(probe)
          // The bar is made exactly as wide as the step, then one px wider: its own width, whatever the window's.
          const taken = [px, px + 1].map((wide) => {
            element.style.width = `${wide}px`
            return getComputedStyle(child).getPropertyValue('--takes-its-step') === 'yes'
          })
          probe.remove()
          return { px, taken, under: px - letters * letter }
        })
        for (const property of ['width', 'box-sizing', 'flex']) element.style.removeProperty(property)
        return answers
      },
      [container, bar, letter] as const,
    )
    expect(
      steps.map(({ px, taken }) => [px, ...taken]),
      `${container}: a bar exactly as wide as each step takes it, one px wider does not`,
    ).toEqual(widths.map((width) => [width, true, false]))
    // By the number itself too, whatever a browser rounds to: the build once wrote these a hair under their px.
    for (const { px, under } of steps) expect(under, `${container} at ${px} px: the step as written is not under its px`).toBeLessThanOrEqual(0)
  }
  await page.evaluate(() => window.__app.useUI.getState().toast('A message.'))
  expect([await laidLine(page.locator('.chrome-status')), await laidLine(page.locator('.chrome-status__hint'))], 'the status line’s line').toEqual([16, 16])
  // The second line of a row of the list of commands: one line of 20 px in a box of 20, as it always was.
  await page.keyboard.press('Control+k')
  const second = page.locator('.palette__rest').first()
  await expect(second).toBeVisible()
  expect([await second.evaluate((line) => parseFloat(getComputedStyle(line).height)), await laidLine(second)], 'the second line of a row of the list').toEqual([20, 20])
  await page.keyboard.press('Escape')
  await expect(page.locator('.chrome-toast').last()).toBeVisible()
  expect(await laidLine(page.locator('.chrome-toast').last()), 'a message’s line').toBe(18)
  expect(errors).toEqual([])
})

/*
 * The WORDS of a row's second line in the list of commands: the explanation and the
 * group's name have smaller letters than their line. Each is laid in a box of its own that begins at the line's
 * top and ends at its foot, so its ink stands in the line's middle: at the usual size the 20 px and the place
 * main has, at a larger size the line's own height. The line's box alone does not say it: it was 20 px high
 * while the words in it were laid in boxes of 18.45 and 16.92 px, 1 and 2 px higher than they always stood.
 */
const SECOND_LINE = 20
const WORDS_INK_FROM = 3

/** The explanation and the group's name of every row in sight: its line's height, where its own box begins and ends in the line, and where its ink begins, in px. A group's name that gave way to a second line nobody sees is not in sight. */
const secondLineWords = (page: Page) =>
  page.locator('.palette__row').evaluateAll((rows) =>
    rows.flatMap((row) => {
      const [list, box] = [row.closest('.palette__list')!.getBoundingClientRect(), row.getBoundingClientRect()]
      if (box.top < list.top - 1 || box.bottom > list.bottom + 1) return []
      const line = row.querySelector('.palette__rest')!.getBoundingClientRect()
      const px = (length: number) => Math.round(length * 100) / 100
      return [...row.querySelectorAll('.palette__hint, .palette__group')].flatMap((words) => {
        const own = words.getBoundingClientRect()
        if (!words.textContent || own.top >= line.bottom - 1) return []
        const letters = document.createRange()
        letters.selectNodeContents(words)
        return [{ line: px(line.height), begins: px(own.top - line.top), ends: px(line.bottom - own.bottom), ink: px(letters.getBoundingClientRect().top - line.top) }]
      })
    }),
  )

for (const app of INTERFACES) {
  for (const { step: kept, letter } of [{ step: USUAL.step, letter: USUAL_LETTER }, LARGER[1]]) {
    const usual = kept === USUAL.step
    test(`in ${app} at ${kept}% the explanation and the group’s name of every row of the list of commands are laid as high as their line${usual ? ', at the px they always had' : ''}`, async ({ page }) => {
      const errors = await openAt(page, app, kept)
      await page.keyboard.press('Control+k')
      await expect(page.locator('.palette__row').first()).toBeVisible()
      for (const typed of ['', 'grid']) {
        await page.keyboard.type(typed)
        await atRest(page)
        const words = await secondLineWords(page)
        const said = `the list with “${typed}” typed`
        expect(words.length, `${said}: explanations and groups’ names in sight`).toBeGreaterThan(3)
        // A browser lays by sixty-fourths of a px (0.02 in the hundredths read here): a larger line and the boxes in it are their letters' to that hair; at the usual size each is main's px exactly.
        const hair = usual ? 0 : 0.02
        const off = Math.max(...words.map(({ line }) => Math.abs(line - (SECOND_LINE * letter) / USUAL_LETTER)))
        expect(off, `${said}: the line’s height, off ${SECOND_LINE} px at the usual letter`).toBeLessThanOrEqual(hair)
        expect(Math.max(...words.flatMap(({ begins, ends }) => [Math.abs(begins), Math.abs(ends)])), `${said}: each box begins at its line’s top and ends at its foot, off by`).toBeLessThanOrEqual(hair)
        if (usual) expect([...new Set(words.map(({ ink }) => ink))], `${said}: the ink begins where main’s does, in px under the line’s top`).toEqual([WORDS_INK_FROM])
      }
      expect(errors).toEqual([])
    })
  }
}
