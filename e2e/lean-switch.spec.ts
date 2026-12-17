import { expect, test } from '@playwright/test'
import type { JSHandle, Page } from '@playwright/test'
import { MENU } from '../src/factory/words/leanLines.ts'
import { NOW_CLASSIC, NOW_SIMPLE, TO_CLASSIC, TO_CLASSIC_SHORT, TO_SIMPLE, TO_SIMPLE_SAYS, TO_SIMPLE_SHORT, TUTORIAL_IS_CLASSIC, USE_CLASSIC, USE_SIMPLE } from '../src/factory/words/shellSwitch.ts'
import { openApp, viewAtRest } from './helpers.ts'
import { PLAY_KEY } from './keys.ts'

/*
 * The switch between the classic UI and the simple one, UI-v2 (a second interface that a person can switch
 * to from the classic one). UI-v2 is being built: what these cases hold is that switching is safe. By
 * real keys and a real pointer, at 1280 x 720: the list of commands, the address, the View menu and the status
 * bar's button each switch, there and back; the choice is kept through a reload, from the page's first frame; a
 * tutorial is always in the classic UI; and nothing of the work is another after a switch: the drawing, its undo
 * steps, the selection, the scenario, a run and its place, and the canvas. The window's cells are the classic
 * UI's own again after the way back; in the simple UI the side panel is away and the stage has its room (the room
 * itself: e2e/lean-room.spec.ts). In the classic UI the button stands only where the bar has room for it beside
 * the pair "A− A+"; in the simple UI the way back never gives way. No case pins a place of the button in px but
 * "directly before the pair, 16 px from it" and "inside the window", and none pins its width. The words are read
 * from their one file and never typed again here.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** Where this browser keeps the choice (src/store/shellChoice.ts). */
const KEY = 'superglass.shell'
const TO_SIMPLE_UI = 'view.shell.lean'
const TO_CLASSIC_UI = 'view.shell.full'
const BUILD = 'sample=ai-software-factory&mode=2d'
const OBSERVE = 'sample=ai-software-factory&view=observe&mode=2d'
/** The reference drawing of e2e/text-size-fit.spec.ts: the bar that file's cases speak of. */
const REFERENCE = 'sample=agent-platform-2027&theme=dark'
/** The two interfaces of the app: the word of the address, and the name a person reads. */
const INTERFACES = [['factory', 'AI factory'], ['basic', 'Basic']] as const
const SWITCH = 'button.chrome-status__shell'
const PAIR = '.chrome-status__text-size'
/** The simple UI's foot line: it holds the way back once the simple UI's lines have come. */
const FOOT = '[data-testid="lean-foot"]'

/** The page's root: it wears `app--lean` while UI-v2 is in use. */
const root = (page: Page) => page.locator('.app')
const inSimpleUI = (page: Page) => expect(root(page)).toHaveClass(/(^| )app--lean( |$)/)
const inClassicUI = (page: Page) => expect(root(page)).not.toHaveClass(/(^| )app--lean( |$)/)
const kept = (page: Page) => page.evaluate((key) => window.localStorage.getItem(key), KEY)
/** A message that says the words. */
const message = (page: Page, words: string) => page.locator('.chrome-toast', { hasText: words })
/** The rows of the list of commands (a view may have a list of its own on the page: Story's steps). */
const rowsOfList = (page: Page) => page.locator('.palette__rows [role="option"]')

/** Cmd+K and words typed into the list of commands. */
async function typed(page: Page, words: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k')
  await expect(rowsOfList(page).first()).toBeVisible()
  await page.keyboard.type(words)
}

/** The switch by the list: its word typed, or the title that its command had, the first row the command that goes there, Return. */
async function switchByList(page: Page, word: 'simple' | 'classic' | 'advanced' | 'use the classic ui'): Promise<void> {
  await typed(page, word)
  await expect(rowsOfList(page).first().locator('.palette__title')).toHaveText(word === 'simple' ? USE_SIMPLE : USE_CLASSIC)
  await page.keyboard.press('Enter')
  await (word === 'simple' ? inSimpleUI(page) : inClassicUI(page))
}

/** The page loaded anew, as `openApp` waits for it. */
async function loaded(page: Page, go: () => Promise<unknown>): Promise<void> {
  await go()
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  await page.evaluate(() => document.fonts.ready)
}

/** Seven things of the page's handle that a switch must leave as they are. */
const seven = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI, bridge, factory } = window.__app
    const run = factory?.useRun?.getState()
    let stopped = false
    bridge.root.scene.traverse((object: { name: string; visible: boolean; userData: { box?: unknown } }) => {
      if (object.name === 'break:stopped' && object.visible && object.userData.box) stopped = true
    })
    const { selection, scenarioId } = useUI.getState()
    return {
      drawing: JSON.stringify(useDoc.getState().doc) as string,
      undoSteps: useDoc.getState().past.length as number,
      selection: [...selection.nodeIds, ...selection.edgeIds] as string[],
      scenario: scenarioId as string | null,
      second: (run?.time ?? null) as number | null,
      playing: (run?.playing ?? false) as boolean,
      stopped,
    }
  })

/** The stage's canvas, kept: a switch must not make it anew. */
const canvasOf = (page: Page) => page.evaluateHandle(() => window.__app.bridge.root.gl.domElement as HTMLCanvasElement)
const sameCanvas = (page: Page, was: JSHandle<HTMLCanvasElement>) => page.evaluate((canvas) => canvas === window.__app.bridge.root.gl.domElement && canvas.isConnected, was)

/** The boxes of the window's cells: the stage, the top bar, the row of views, the rail, the side panel and the panel under the drawing. */
const cells = (page: Page) =>
  page.evaluate(() =>
    ['[data-testid="stage"]', '.app__top', '.app__strip', '.app__rail', '.app__side', '.app__dock'].map((cell) => {
      const element = document.querySelector(cell)
      if (!element) return null
      const { x, y, width, height } = element.getBoundingClientRect()
      return [x, y, width, height].map((px) => Math.round(px * 10) / 10)
    }),
  )

/** What a switch leaves as it is, read before it: at rest, but while a run plays, which keeps the stage drawing. */
async function before(page: Page, { playing = false } = {}) {
  if (!playing) await viewAtRest(page)
  return { seven: await seven(page), canvas: await canvasOf(page), cells: await cells(page) }
}

/**
 * After a switch: the seven things and the canvas are what they were; while a run plays its second goes on. The
 * window's cells: in the classic UI the six are what they were; in the simple UI the side panel is away and
 * nothing is under the drawing, the top bar and the row of views stand where they stood, no cell of the rail is
 * in the page, and the stage begins at the window's left edge, has the window's width and reaches down to the
 * status bar's cell.
 */
async function nothingLost(page: Page, was: Awaited<ReturnType<typeof before>>, where: string): Promise<void> {
  const now = await seven(page)
  expect(now.drawing === was.seven.drawing, `${where}: the drawing as text`).toBe(true)
  // A run that plays goes on: its second is not less. One that stands, stands at the same second.
  if (was.seven.playing) expect(now.second!, `${where}: the run’s second`).toBeGreaterThanOrEqual(was.seven.second!)
  const rest = (read: typeof now) => ({ ...read, drawing: '', second: was.seven.playing ? null : read.second })
  expect(rest(now), where).toEqual(rest(was.seven))
  expect(await sameCanvas(page, was.canvas), `${where}: the same canvas`).toBe(true)
  const cellsNow = await cells(page)
  if (!(await root(page).evaluate((app) => app.classList.contains('app--lean')))) {
    expect(cellsNow, `${where}: the window’s cells`).toEqual(was.cells)
    return
  }
  const [stage, top, strip, rail, side, dock] = cellsNow
  // In Basic the classic UI has no row under the top bar; the simple UI has its place line there, 36 px, and the stage begins under it.
  const [topWas, stripWas] = was.cells.slice(1, 3)
  const inBasic = stripWas === null
  expect([top, strip, rail], `${where}: the top bar and the row of views, and no cell of the rail`).toEqual([topWas, inBasic ? [0, topWas![3], topWas![2], 36] : stripWas, null])
  expect([side === null || side[2] === 0, dock === null || dock[3] === 0], `${where}: the side panel is away, and nothing is under the drawing`).toEqual([true, true])
  expect([stage![0], stage![2]], `${where}: the stage begins at the window’s left edge and has the window’s width`).toEqual([0, page.viewportSize()!.width])
  const statusTop = await page.evaluate(() => Math.round(document.querySelector('.app__status')!.getBoundingClientRect().top * 10) / 10)
  expect(Math.round((stage![1] + stage![3]) * 10) / 10, `${where}: the stage reaches down to the status bar`).toBe(statusTop)
}

/** The status bar's parts the same for twelve frames in a row: at rest after a change of the text's size, of the selection or of the interface. */
const barAtRest = (page: Page): Promise<void> =>
  page.evaluate(
    (frames) =>
      new Promise<void>((resolve) => {
        const boxes = () =>
          JSON.stringify(
            [...document.querySelectorAll('.chrome-status, .chrome-status__hint, .chrome-status__facts > *')].map((part) => {
              const { x, y, width, height } = part.getBoundingClientRect()
              return [x, y, width, height, (part as HTMLElement).hidden]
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

/** The status bar as a person sees it, measured as e2e/text-size-fit.spec.ts measures it, with the switch beside the pair. */
const bar = (page: Page) =>
  page.evaluate(
    ([shell, pair]) => {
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
      const status = q('.chrome-status')!
      const sentence = q('.chrome-status__hint')!
      const room = sentence.getBoundingClientRect()
      const ink = inkOf(sentence)
      const corner = q('.chrome-status__palette')
      const button = q(shell)
      const label = button?.querySelector<HTMLElement>('.k-btn__label') ?? null
      // No letter of the switch is cut: the ink of its words lies inside the label's own box and inside the button.
      const lettersWhole = (() => {
        if (!seen(button) || !label) return false
        const letters = inkOf(label)
        return [label.getBoundingClientRect(), button.getBoundingClientRect()].every((box) => letters.top >= box.top - 0.5 && letters.bottom <= box.bottom + 0.5 && letters.left >= box.left - 0.5 && letters.right <= box.right + 0.5)
      })()
      return {
        sentence: { whole: ink.width <= room.width + 0.5, toItsFeet: ink.top >= room.top - 0.5 && ink.bottom <= room.bottom + 0.5 },
        corner: !seen(corner) ? 'none' : seen(corner.querySelector<HTMLElement>('.chrome-status__palette-long')) ? 'long' : 'short',
        pair: seen(q(pair)),
        switch: { seen: seen(button), answers: answers(button), says: button?.textContent ?? null, lettersWhole },
        deaf: [...status.querySelectorAll<HTMLElement>('button')].filter((one) => seen(one) && !answers(one)).map((one) => one.textContent),
      }
    },
    [SWITCH, PAIR] as const,
  )

const SIZES = ['100', '115', '130', '150']
/** The size of the interface text in per cent, as the page's root says it. */
const textSize = (page: Page) => page.evaluate(() => document.documentElement.getAttribute('data-text-size') ?? '100')

/** The interface text a step larger, or at its usual size again (nothing of it is then kept: the next page opens at the usual size), by its command; the bar at rest. */
async function textTo(page: Page, command: 'settings.textLarger' | 'settings.textUsual'): Promise<string> {
  await page.evaluate((id) => window.__app.runCommand(id), command)
  await barAtRest(page)
  return textSize(page)
}

/** One press of the pointer on the switch: it travels to the button's middle, as a hand's does, and presses where it rests. */
async function pressSwitch(page: Page): Promise<{ x: number; y: number }> {
  const box = (await page.locator(SWITCH).boundingBox())!
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  await page.mouse.move(at.x - 70, at.y - 50, { steps: 4 })
  await page.mouse.move(at.x, at.y, { steps: 6 })
  await page.mouse.down()
  await page.mouse.up()
  return at
}

/**
 * There and back by the status bar's button, and nothing of the page is another after either press. The way back
 * is the foot line's own button: the simple UI's lines come a moment after the first switch of a page (their
 * folder is fetched when first wanted), and the classic bar, which stands until then, leaves the page with its
 * button. So the second press waits for the foot line's button: a place asked of the button that is leaving is
 * no place, and a press that goes down on it and comes up on the other is no press.
 */
async function thereAndBackByTheButton(page: Page, was: Awaited<ReturnType<typeof before>>): Promise<void> {
  await pressSwitch(page)
  await inSimpleUI(page)
  await nothingLost(page, was, 'in the simple UI')
  await expect(page.locator(`${FOOT} ${SWITCH}`), 'the way back stands in the foot line').toBeVisible()
  await pressSwitch(page)
  await inClassicUI(page)
  await nothingLost(page, was, 'back in the classic UI')
}

const selectByName = (page: Page, name: string) =>
  page.evaluate((label) => {
    const { useDoc, useUI } = window.__app
    const shape = (Object.values(useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((one) => one.label === label)!
    useUI.getState().select({ nodeIds: [shape.id], edgeIds: [] })
  }, name)

const runIsReady = (page: Page) =>
  page.waitForFunction(
    () => {
      // Where frames are slow the page is asked before the factory's stores are on it: not ready yet, never a fault.
      const run = window.__app?.factory?.useRun?.getState()
      return run?.status === 'ready' && run.run !== null
    },
    null,
    { timeout: 100_000 },
  )

/** A key that moves the playhead, and then the moment the run stands again somewhere else: looked for in every frame. */
async function toNextStop(page: Page, key: string): Promise<void> {
  const from = await page.evaluate(() => window.__app.factory.useRun.getState().time as number)
  await page.keyboard.press(key)
  await page.waitForFunction(
    (was) => {
      const state = window.__app.factory.useRun.getState()
      return !state.playing && state.time !== was
    },
    from,
    { timeout: 100_000 },
  )
}

/** With Observe open: a breakpoint set by its key on “Review agent”, the run played to its first pause there and taken by the key of the next stop to the second (pull request 10). */
async function playToTheStop(page: Page): Promise<void> {
  await runIsReady(page)
  await selectByName(page, 'Review agent')
  await page.keyboard.press('Alt+p')
  await toNextStop(page, PLAY_KEY)
  await toNextStop(page, 'Alt+j')
  await expect(page.getByText(/^Paused at Review agent: pull request 10\./).first()).toBeVisible()
  await expect.poll(async () => (await seven(page)).stopped).toBe(true)
  await viewAtRest(page)
}

/** View > Interface opened by the pointer: the rows of the submenu. */
async function interfaceRows(page: Page) {
  // In the simple UI the menus are rows of “Menu”, which stands once the top line has come: three lists then stand.
  const simple = await root(page).evaluate((app) => app.classList.contains('app--lean'))
  if (simple) {
    await page.getByTestId('lean-top').getByRole('button', { name: MENU, exact: true }).click()
    await page.getByRole('menuitem', { name: 'View', exact: true }).hover()
  } else await page.getByRole('menubar').getByRole('menuitem', { name: 'View', exact: true }).click()
  await page.getByRole('menuitem', { name: /^Interface/ }).hover()
  await expect(page.locator('.k-menu')).toHaveCount(simple ? 3 : 2)
  const rows = page.locator('.k-menu').last().locator(':scope > [role^="menuitem"]')
  await expect(rows.first()).toBeVisible()
  return rows
}

test('a browser that kept nothing gets the classic UI', async ({ page }) => {
  const errors = await openApp(page, BUILD)
  await inClassicUI(page)
  expect(await kept(page)).toBeNull()
  expect(errors).toEqual([])
})

/** What stands at the right of the simple UI’s place line, where the app speaks in it: a saying that holds the words. */
const atTheRight = (page: Page, words: string) => page.locator('[data-testid="lean-place"] .lean-said__words', { hasText: words })

test('the list of commands switches to the simple UI and back: “simple” leads with the way there, and “advanced”, “classic” and the title that the way back had lead with it; each switch says where the person is, the choice is kept, and nothing of the work is another', { tag: '@smoke' }, async ({ page }) => {
  const errors = await openApp(page, BUILD)
  const was = await before(page)

  await switchByList(page, 'simple')
  await expect(atTheRight(page, NOW_SIMPLE)).toBeVisible()
  expect(await kept(page)).toBe('lean')
  await nothingLost(page, was, 'in the simple UI')

  await switchByList(page, 'classic')
  await expect(message(page, NOW_CLASSIC)).toBeVisible()
  // What was said of the interface that was left went with it.
  await expect(message(page, NOW_SIMPLE)).toHaveCount(0)
  expect(await kept(page)).toBe('full')
  await nothingLost(page, was, 'back in the classic UI')

  // Its name of today, and the title a person learned before it was renamed, go back too.
  for (const words of ['advanced', 'use the classic ui'] as const) {
    await switchByList(page, 'simple')
    await switchByList(page, words)
    expect(await kept(page), words).toBe('full')
  }
  await nothingLost(page, was, 'back in the classic UI by the other words')
  expect(errors).toEqual([])
})

test('the choice is kept through a reload: the simple UI from the page’s first frame, with no word said; and the classic UI after the way back', { tag: '@smoke' }, async ({ page }) => {
  // From the page's first node on: every root that stands without the simple UI's class, and every message that says the switch's sentence.
  await page.addInitScript((said) => {
    const seen = { classicRoots: 0, said: 0 }
    ;(window as unknown as { __seenFromTheStart: typeof seen }).__seenFromTheStart = seen
    new MutationObserver(() => {
      for (const app of document.querySelectorAll('.app')) if (!app.classList.contains('app--lean')) seen.classicRoots += 1
      for (const toast of document.querySelectorAll('.chrome-toast')) if (toast.textContent?.includes(said)) seen.said += 1
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] })
  }, NOW_SIMPLE)
  const errors = await openApp(page, BUILD)
  await switchByList(page, 'simple')

  await loaded(page, () => page.reload())
  await inSimpleUI(page)
  await viewAtRest(page)
  expect(await page.evaluate(() => (window as unknown as { __seenFromTheStart: unknown }).__seenFromTheStart)).toEqual({ classicRoots: 0, said: 0 })
  expect(await kept(page)).toBe('lean')

  await switchByList(page, 'classic')
  await loaded(page, () => page.reload())
  await inClassicUI(page)
  expect(await kept(page)).toBe('full')
  expect(errors).toEqual([])
})

test('the address lays the interface for one load and keeps nothing: `shell=lean` opens the simple UI, and `shell=full` the classic UI over a kept choice', async ({ page }) => {
  const errors = await openApp(page, `${BUILD}&shell=lean`)
  await inSimpleUI(page)
  expect(await kept(page)).toBeNull()
  await loaded(page, () => page.goto(`/?${BUILD}`))
  await inClassicUI(page)
  expect(await kept(page)).toBeNull()

  await page.evaluate((key) => window.localStorage.setItem(key, 'lean'), KEY)
  await loaded(page, () => page.goto(`/?${BUILD}&shell=full`))
  await inClassicUI(page)
  expect(await kept(page)).toBe('lean')
  await loaded(page, () => page.goto(`/?${BUILD}`))
  await inSimpleUI(page)
  expect(errors).toEqual([])
})

test('a tutorial is in the classic UI, though this browser keeps the simple one and whatever its address says: the two commands are greyed in the list and say why, the button stands greyed with its reason, and View > Interface has no row of the switch', async ({ page }) => {
  await page.addInitScript((key) => window.localStorage.setItem(key, 'lean'), KEY)
  const errors = await openApp(page, 'tutorial=firstSteps')
  for (const again of [false, true]) {
    if (again) await loaded(page, () => page.goto('/?tutorial=firstSteps&shell=lean'))
    await inClassicUI(page)
    // The list is opened once the lesson stands. Until then its drawing is on its way to the stage, which the
    // tutorials' engine sets as a page starts it, with no dialog: a list that is open then is closed again.
    await expect(page.locator('[data-tutorial-card="firstSteps"]')).toHaveAttribute('data-phase', 'task')

    for (const [word, command] of [['simple', TO_SIMPLE_UI], ['classic', TO_CLASSIC_UI]]) {
      await typed(page, word)
      const row = page.locator(`.palette__rows [role="option"][data-command="${command}"]`)
      await expect(row).toHaveAttribute('aria-disabled', 'true')
      await expect(row.locator('.palette__hint')).toHaveAttribute('title', TUTORIAL_IS_CLASSIC)
      await page.keyboard.press('Escape')
      await expect(rowsOfList(page)).toHaveCount(0)
    }

    // The button stands, greyed for a person and not disabled for the browser, and its name says why.
    const button = page.locator(SWITCH)
    await expect(button).toHaveText(TO_SIMPLE)
    await expect(button).toHaveAttribute('aria-disabled', 'true')
    expect(await button.evaluate((one: HTMLButtonElement) => one.disabled)).toBe(false)
    await expect(button).toHaveAccessibleName(new RegExp(`${TUTORIAL_IS_CLASSIC}\\.$`))

    const rows = await interfaceRows(page)
    await expect(rows.filter({ hasText: USE_SIMPLE })).toHaveCount(0)
    await expect(rows.filter({ hasText: USE_CLASSIC })).toHaveCount(0)
    await page.keyboard.press('Escape')
    await inClassicUI(page)
  }
  expect(errors).toEqual([])
})

test('nothing of the list of commands is lost in the simple UI: the same commands, and six titles typed lead with the same row in both', async ({ page }) => {
  const errors = await openApp(page, BUILD)
  // The views' own commands arrive with their files, after the page has started: every command's id once the three views that play a run
  // have theirs and the registry has stood for twelve frames, looked at in the page.
  const commands = () =>
    page.evaluate(
      (frames) =>
        new Promise<string[]>((resolve) => {
          const ids = () => (window.__app.allCommands() as Array<{ id: string }>).map((command) => command.id).sort()
          const arrived = (all: string[]) => ['story.', 'simulate.', 'observe.'].every((view) => all.some((id) => id.startsWith(view)))
          let was = -1
          let stood = 0
          const look = () => {
            const now = ids()
            stood = arrived(now) && now.length === was ? stood + 1 : 0
            was = now.length
            if (stood >= frames) resolve(now)
            else requestAnimationFrame(look)
          }
          requestAnimationFrame(look)
        }),
      12,
    )
  // Typed, never run: no agent is asked anything.
  const TITLES = ['Go to Observe', 'Show side panel', 'Chat with an agent', 'Show or hide the panel under the drawing', 'Put the window back as it opens', 'Present']
  const twoFrames = () => page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  const closed = async () => {
    await page.keyboard.press('Escape')
    await expect(rowsOfList(page)).toHaveCount(0)
  }

  const leads: string[] = []
  for (const title of TITLES) {
    await typed(page, title)
    await twoFrames()
    leads.push((await rowsOfList(page).first().getAttribute('data-command'))!)
    await closed()
  }
  // The commands of CloudFormation's resource types are made when the list of commands is first seen (hidden ones:
  // only a search shows them). So the classic UI's list is read after the list has been typed into, not before.
  const inClassic = await commands()

  await switchByList(page, 'simple')
  // Nothing is lost: the simple UI's list holds every command of the classic UI's, and beyond them its own, by name.
  expect(await commands()).toEqual([...inClassic, 'view.shell.bars', 'view.shell.keepSide', 'view.shell.keepUnder', 'view.shell.letters', 'view.shell.more'].sort())
  for (const [at, title] of TITLES.entries()) {
    await typed(page, title)
    await expect(rowsOfList(page).first(), title).toHaveAttribute('data-command', leads[at])
    await closed()
  }
  expect(errors).toEqual([])
})

test('View > Interface ends with the way to the other interface, by the pointer: the row says the words of the button, the title of the command that goes to the simple UI in the advanced UI and of the way back in the simple one', async ({ page }) => {
  const errors = await openApp(page, BUILD)
  const was = await before(page)

  const inClassic = await interfaceRows(page)
  await expect(inClassic.last()).toContainText(USE_SIMPLE)
  await inClassic.last().click()
  await inSimpleUI(page)
  await nothingLost(page, was, 'in the simple UI')

  const inSimple = await interfaceRows(page)
  await expect(inSimple.last()).toContainText(USE_CLASSIC)
  await inSimple.last().click()
  await inClassicUI(page)
  await nothingLost(page, was, 'back in the classic UI')
  expect(errors).toEqual([])
})

test('the status bar’s button stands directly before the pair “A− A+” and says what a press does: a press switches and the same pointer then rests on the way back; each switch says where the button is; a double press is one switch', { tag: '@smoke' }, async ({ page }) => {
  const errors = await openApp(page, BUILD)
  const button = page.locator(SWITCH)
  await expect(button).toHaveCount(1)
  await expect(button).toHaveText(TO_SIMPLE)
  expect((await bar(page)).switch).toMatchObject({ seen: true, answers: true })
  const [box, pair] = [(await button.boundingBox())!, (await page.locator(PAIR).boundingBox())!]
  expect(await button.evaluate((one, next) => one.nextElementSibling === document.querySelector(next), PAIR), 'the pair is the next thing of the bar').toBe(true)
  expect(Math.abs(pair.x - (box.x + box.width) - 16), 'its right edge 16 px left of the pair’s left').toBeLessThanOrEqual(0.5)

  // At a rest of the pointer it says what a press does; one press where the pointer rests switches.
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  await page.mouse.move(at.x - 70, at.y - 50, { steps: 4 })
  await page.mouse.move(at.x, at.y, { steps: 6 })
  await expect(page.getByRole('tooltip')).toHaveText(TO_SIMPLE_SAYS)
  await page.mouse.down()
  await page.mouse.up()
  await inSimpleUI(page)
  expect(await page.evaluate(() => document.activeElement === document.body), 'the keyboard is on the drawing').toBe(true)
  expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('button')?.textContent, at), 'under the same pointer').toBe(TO_CLASSIC)
  await expect(atTheRight(page, NOW_SIMPLE)).toBeVisible()

  await page.mouse.down()
  await page.mouse.up()
  await inClassicUI(page)
  await expect(button).toHaveText(TO_SIMPLE)
  await expect(message(page, NOW_CLASSIC)).toBeVisible()
  await expect(message(page, NOW_SIMPLE)).toHaveCount(0)

  await page.mouse.dblclick(at.x, at.y)
  await inSimpleUI(page)
  await expect(button).toHaveText(TO_CLASSIC)
  await page.mouse.dblclick(at.x, at.y)
  await inClassicUI(page)
  await expect(button).toHaveText(TO_SIMPLE)
  expect(errors).toEqual([])
})

test('the button says the change in whole words where the bar has room and in its short words where it has not: at 1,280 px and at 1,024 px, at the usual text and at the largest, in both interfaces; its name for a screen reader says the whole words everywhere, no letter is cut and it lies on no neighbour', async ({ page }) => {
  const errors = await openApp(page, BUILD)
  const button = page.locator(SWITCH)
  /** What the button draws: its whole words, or the short ones that the sheet draws in their place. */
  const drawn = () =>
    button.evaluate((one) => {
      const words = one.querySelector<HTMLElement>('[data-short]')!
      const short = getComputedStyle(words, '::after').content
      return /^".*"$/.test(short) ? (JSON.parse(short) as string) : words.innerText
    })
  /** The button as it stands once the bar rests: what it draws, its name, and that it answers a press, no letter cut, no button of the bar under another. */
  const stands = async () => {
    await barAtRest(page)
    const read = await bar(page)
    return { draws: await drawn(), name: await button.getAttribute('aria-label'), answers: read.switch.answers, lettersWhole: read.switch.lettersWhole, deaf: read.deaf }
  }
  const whole = (title: string) => ({ draws: title, name: title, answers: true, lettersWhole: true, deaf: [] })

  // The advanced UI at 1,280 px at the usual text: the whole words, which are the title of the command.
  expect(await stands(), 'the advanced UI, 1,280 px, the usual text').toEqual(whole(USE_SIMPLE))
  expect(await page.evaluate((id) => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((command) => command.id === id)?.title, TO_SIMPLE_UI)).toBe(USE_SIMPLE)

  // One press, and under the same pointer the way back in whole words.
  const at = await pressSwitch(page)
  await inSimpleUI(page)
  await expect(page.locator(`${FOOT} ${SWITCH}`)).toBeVisible()
  expect(await stands(), 'the simple UI, 1,280 px, the usual text').toEqual(whole(USE_CLASSIC))
  expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('button')?.getAttribute('data-command'), at), 'under the same pointer').toBe(TO_CLASSIC_UI)
  expect(await page.locator(FOOT).getAttribute('data-form')).toBe('whole')

  // The simple UI at 1,024 px at the largest text: the short words, in the foot line's form for them or a later one; the name stays whole.
  await page.setViewportSize({ width: 1024, height: 720 })
  while ((await textTo(page, 'settings.textLarger')) !== '150');
  expect(await stands(), 'the simple UI, 1,024 px, the largest text').toEqual({ ...whole(USE_CLASSIC), draws: TO_CLASSIC_SHORT })
  expect(['short-switch', 'short-says', 'layer-alone', 'no-zoom', 'least']).toContain(await page.locator(FOOT).getAttribute('data-form'))

  // The same walk back: a press on the short words goes back, and at 1,280 px at the usual text the whole words stand again.
  await pressSwitch(page)
  await inClassicUI(page)
  await textTo(page, 'settings.textUsual')
  await page.setViewportSize({ width: 1280, height: 720 })
  expect(await stands(), 'back in the advanced UI, 1,280 px, the usual text').toEqual(whole(USE_SIMPLE))

  // The advanced UI at the largest text on the reference drawing, where the whole words have no room beside the pair: the short words, and the bar is whole beside them.
  errors.push(...(await openApp(page, `${REFERENCE}&shell=full`)))
  while ((await textTo(page, 'settings.textLarger')) !== '150');
  expect(await stands(), 'the advanced UI, 1,280 px, the largest text').toEqual({ ...whole(USE_SIMPLE), draws: TO_SIMPLE_SHORT })
  const read = await bar(page)
  expect([read.pair, read.corner, read.sentence.whole]).toEqual([true, 'long', true])
  await textTo(page, 'settings.textUsual')
  expect(errors).toEqual([])
})

for (const [app, name] of INTERFACES) {
  test(`in the classic UI of ${name} the switch stands only where the bar has room for it beside the pair: wherever it is seen the pair is seen, the corner says its long wording and the sentence is whole, at every size of the text, with nothing and with one shape selected`, async ({ page }) => {
    const errors: string[] = []
    for (const selected of [false, true]) {
      errors.push(...(await openApp(page, `app=${app}&${REFERENCE}`)))
      if (selected) await page.evaluate(() => window.__app.useUI.getState().select({ nodeIds: [Object.keys(window.__app.useDoc.getState().doc.nodes)[0]], edgeIds: [] }))
      for (const size of SIZES) {
        const where = `${app}, ${selected ? 'one shape selected' : 'nothing selected'}, ${size}%`
        expect(size === '100' ? await textSize(page) : await textTo(page, 'settings.textLarger'), where).toBe(size)
        await barAtRest(page)
        const read = await bar(page)
        if (read.switch.seen) expect([read.pair, read.corner, read.sentence.whole], `${where}: the switch is seen`).toEqual([true, 'long', true])
        expect(read.deaf, `${where}: every button of the bar answers`).toEqual([])
        if (size === '100') expect(read.switch.seen, `${where}: the switch stands at the usual text`).toBe(true)
        // The window the gate read with the pair standing and no room for the switch by 20 px and more.
        if (size === '150' && selected) expect([read.pair, read.switch.seen], `${where}: the pair stands and the switch has given way`).toEqual([true, false])
      }
      await textTo(page, 'settings.textUsual')
    }
    expect(errors).toEqual([])
  })
}

/** What the simple UI holds of its bar wherever it is read: the way back is seen, answers a press and says its words whole; no button is deaf and the sentence stands whole to its feet. */
async function held(page: Page, where: string): Promise<void> {
  await barAtRest(page)
  const read = await bar(page)
  expect(read.switch, `${where}: the way back`).toEqual({ seen: true, answers: true, says: TO_CLASSIC, lettersWhole: true })
  expect([read.deaf, read.sentence.toItsFeet], `${where}: every button answers, the sentence whole to its feet`).toEqual([[], true])
}

for (const [app, name] of INTERFACES) {
  test(`in the simple UI of ${name} the way back never gives way: it is seen and answers a press on its centre at every size of the text, with nothing and with one shape selected; no button of the bar is deaf and no letter is cut`, async ({ page }) => {
    const errors: string[] = []
    for (const selected of [false, true]) {
      errors.push(...(await openApp(page, `app=${app}&${REFERENCE}&shell=lean`)))
      await inSimpleUI(page)
      if (selected) await page.evaluate(() => window.__app.useUI.getState().select({ nodeIds: [Object.keys(window.__app.useDoc.getState().doc.nodes)[0]], edgeIds: [] }))
      for (const size of SIZES) {
        const where = `${app}, ${selected ? 'one shape selected' : 'nothing selected'}, ${size}%`
        expect(size === '100' ? await textSize(page) : await textTo(page, 'settings.textLarger'), where).toBe(size)
        await held(page, where)
      }
      await textTo(page, 'settings.textUsual')
    }
    expect(errors).toEqual([])
  })
}

test('in the simple UI the way back never gives way at the stop of a breakpoint in Observe: it is seen and answers a press on its centre at the usual text and at the largest; no button of the bar is deaf and no letter is cut', async ({ page }) => {
  // The second pause of a breakpoint on “Review agent”.
  const errors = await openApp(page, `${OBSERVE}&shell=lean`)
  await playToTheStop(page)
  expect(await textSize(page)).toBe('100')
  await held(page, 'Observe at the stop, 100%')
  while ((await textTo(page, 'settings.textLarger')) !== '150');
  await held(page, 'Observe at the stop, 150%')
  await textTo(page, 'settings.textUsual')
  expect(errors).toEqual([])
})

test('there and back by the button with a shape selected, after one change: the shape stays selected and Undo keeps its step', async ({ page }) => {
  const errors = await openApp(page, BUILD)
  await selectByName(page, 'Review agent')
  await page.keyboard.press('ArrowRight')
  const was = await before(page)
  expect([was.seven.selection.length, was.seven.undoSteps]).toEqual([1, 1])
  await thereAndBackByTheButton(page, was)
  expect(errors).toEqual([])
})

test('there and back by the button while a run plays: it plays on', { tag: '@smoke' }, async ({ page }) => {
  const errors = await openApp(page, OBSERVE)
  await runIsReady(page)
  await page.keyboard.press(PLAY_KEY)
  await page.waitForFunction(() => window.__app.factory.useRun.getState().playing === true)
  const was = await before(page, { playing: true })
  expect(was.seven.playing).toBe(true)
  await thereAndBackByTheButton(page, was)
  expect(errors).toEqual([])
})

test('there and back by the list at a breakpoint’s stop with the watch window up: the run stands at the same second, the stop’s mark is drawn and the window says the same piece of work', async ({ page }) => {
  const errors = await openApp(page, OBSERVE)
  await playToTheStop(page)
  await typed(page, 'watch')
  await expect(rowsOfList(page).first()).toContainText('Watch this stop')
  await page.keyboard.press('Enter')
  const watch = page.locator('.watch-window')
  await expect(watch).toBeVisible()
  await expect(watch).toContainText(/pull request 10/i)
  const said = await watch.innerText()
  const was = await before(page)
  expect(was.seven.stopped).toBe(true)

  await switchByList(page, 'simple')
  await expect(watch).toBeVisible()
  expect(await watch.innerText()).toBe(said)
  await nothingLost(page, was, 'in the simple UI')

  await switchByList(page, 'classic')
  await expect(watch).toBeVisible()
  expect(await watch.innerText()).toBe(said)
  await nothingLost(page, was, 'back in the classic UI')
  expect(errors).toEqual([])
})

test('there and back by the button inside a shape’s diagram, and in Basic: the diagram stays open, and Basic is as it was', { tag: '@smoke' }, async ({ page }) => {
  const errors = await openApp(page, BUILD)
  await selectByName(page, 'Review agent')
  await page.keyboard.press('ControlOrMeta+Enter')
  await page.waitForFunction(() => window.__app.useDoc.getState().doc.openDiagramId != null)
  const inside = await before(page)
  await thereAndBackByTheButton(page, inside)
  expect(await page.evaluate(() => window.__app.useDoc.getState().doc.openDiagramId != null), 'the diagram is still open').toBe(true)

  errors.push(...(await openApp(page, `${BUILD}&app=basic`)))
  const basic = await before(page)
  await thereAndBackByTheButton(page, basic)
  expect(await page.evaluate(() => window.__app.useUI.getState().appMode)).toBe('basic')
  expect(errors).toEqual([])
})

test('there and back by the keyboard on the button: the keyboard stays on the switch when the simple UI’s lines come and when the classic bar comes back, at the first switch of a page by Enter and at a later one by Space; and the switch takes no keyboard that stood elsewhere on the bar', async ({ page }) => {
  const errors = await openApp(page, BUILD)
  const button = page.locator(SWITCH)
  const wayBack = page.locator(`${FOOT} ${SWITCH}`)
  // The first switch of a page: the simple UI's lines come a moment later, and the foot line's own button takes the keyboard from the classic bar's.
  await button.focus()
  await page.keyboard.press('Enter')
  await inSimpleUI(page)
  await expect(wayBack).toBeFocused()
  await page.keyboard.press('Enter')
  await inClassicUI(page)
  await expect(button).toBeFocused()
  await expect(button).toHaveText(TO_SIMPLE)
  // A later switch, by Space: the bars change places in the drawing of the press.
  await page.keyboard.press('Space')
  await inSimpleUI(page)
  await expect(wayBack).toBeFocused()
  await page.keyboard.press('Space')
  await inClassicUI(page)
  await expect(button).toBeFocused()
  // The keyboard on the pair, and the switch by its command: the foot line's button takes nothing.
  await page.locator(`${PAIR} button:not([disabled])`).first().focus()
  await page.evaluate((id) => window.__app.runCommand(id), TO_SIMPLE_UI)
  await inSimpleUI(page)
  await expect(wayBack).toBeVisible()
  await expect(wayBack).not.toBeFocused()
  expect(errors).toEqual([])
})

test('while presenting the list switches with nothing in sight changing: presenting does not end, no word is said, and after Esc the simple UI stands', async ({ page }) => {
  const errors = await openApp(page, BUILD)
  await page.evaluate(() => window.__app.runCommand('factory.present'))
  await page.waitForFunction(() => window.__app.useUI.getState().presenting === true)
  await viewAtRest(page)
  // From before the keys on, in the page: every message that says the switch's sentence, and whether presenting ever ended.
  await page.evaluate((words) => {
    const seen = { said: 0, ended: 0 }
    ;(window as unknown as { __whilePresenting: typeof seen }).__whilePresenting = seen
    new MutationObserver(() => {
      for (const toast of document.querySelectorAll('.chrome-toast')) if (toast.textContent?.includes(words)) seen.said += 1
    }).observe(document.body, { subtree: true, childList: true, characterData: true })
    window.__app.useUI.subscribe((state: { presenting: boolean }) => {
      if (!state.presenting) seen.ended += 1
    })
  }, NOW_SIMPLE)

  await switchByList(page, 'simple')
  await viewAtRest(page)
  expect(await page.evaluate(() => (window as unknown as { __whilePresenting: unknown }).__whilePresenting)).toEqual({ said: 0, ended: 0 })
  expect(await page.evaluate(() => window.__app.useUI.getState().presenting)).toBe(true)
  const stage = (await page.getByTestId('stage').boundingBox())!
  expect([stage.x, stage.y, stage.width, stage.height], 'the stage’s box is the window’s').toEqual([0, 0, 1280, 720])

  await page.keyboard.press('Escape')
  await page.waitForFunction(() => window.__app.useUI.getState().presenting === false)
  await inSimpleUI(page)
  expect(await kept(page)).toBe('lean')
  expect(errors).toEqual([])
})
