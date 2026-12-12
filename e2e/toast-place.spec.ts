import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { drawnInSoftware, openApp, viewAtRest } from './helpers.ts'
import { PLAY_KEY } from './keys.ts'

/**
 * Two things a message never lies on (src/ui/Toasts.tsx), seen on the running app at 1280 x 720: the presenting
 * bar and the shape the marker stands on. The second is seen
 * WITH THE MARKER ON, as a person has it: `openApp` keeps it off unless the test kept a choice of its own.
 * And one thing it keeps off only while that thing is in sight: the presenting bar,
 * which is faded out while the message of the start of presenting stands.
 * And a message the app takes back is off the page at once, however long it stood: the
 * sentence of a stop, which stands for as long as the run does, goes as the run plays on.
 */
test.use({ viewport: { width: 1280, height: 720 } })

interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

const meet = (a: Box, b: Box): boolean => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top

const boxOf = (page: Page, selector: string): Promise<Box> =>
  page.locator(selector).first().evaluate((element) => {
    const { left, top, right, bottom } = element.getBoundingClientRect()
    return { left, top, right, bottom }
  })

/**
 * How long a thing of the page may take to come. Drawn in software a drawing takes a tenth of a second and more, and
 * more again beside other browsers: the bound is said by what draws. It widens a bound for software alone and skips
 * no test.
 */
const patience = async (page: Page): Promise<{ timeout: number }> => {
  const software = await drawnInSoftware(page)
  if (software) test.setTimeout(180_000)
  return { timeout: software ? 30_000 : 5_000 }
}

const say = (page: Page, words: string): Promise<void> => page.evaluate((message) => window.__app.useUI.getState().toast(message), words)

/** Whether a point of the window lies in a box. */
const holds = (box: Box, at: { x: number; y: number }): boolean => at.x > box.left && at.x < box.right && at.y > box.top && at.y < box.bottom

interface ShapeInWindow {
  id: string
  name: string
  box: Box
  middle: { x: number; y: number }
}

/** What the page shows at one moment. */
interface Reading {
  /** The words of every message that stands in sight and is not on its way out. */
  standing: string[]
  /** The list of the messages where the sheet and the lift put it, or null when the page has none. */
  messages: Box | null
  /** How far the sheet was told to move the messages: above zero is up. */
  lift: number
  /** The presenting bar's box and how much of it shows ('0' is faded out), or null when the page has none. */
  bar: { box: Box; opacity: string } | null
  /** Every shape of the drawing as it lies in the window: the box of its foot on the ground, and that box's middle. */
  shapes: ShapeInWindow[]
}

/**
 * The page read ONCE, in one call: the keys of presenting stand for three seconds, and drawn in software several
 * readings, one after another, take longer than that. What a case holds of a message that goes by itself is held
 * against one reading, which also says whether the message stood then.
 */
const readingOf = (page: Page): Promise<Reading> =>
  page.evaluate(() => {
    const { bridge, useDoc } = window.__app
    const root = bridge.root!
    const stage = root.gl.domElement.getBoundingClientRect()
    const boxOf = (element: Element): Box => {
      const { left, top, right, bottom } = element.getBoundingClientRect()
      return { left, top, right, bottom }
    }
    const inSight = (element: Element): boolean => {
      const { width, height } = element.getBoundingClientRect()
      return width > 0 && height > 0 && getComputedStyle(element).visibility !== 'hidden'
    }
    const list = document.querySelector<HTMLElement>('.chrome-toasts')
    const bar = document.querySelector('.modes-note')
    const nodes = Object.values(useDoc.getState().doc.nodes) as { id: string; label: string; position: { x: number; z: number }; size: { width: number; depth: number } }[]
    const shapes = nodes.map((node) => {
      const corners = [-1, 1].flatMap((x) =>
        [-1, 1].map((z) => {
          const at = root.camera.position.clone().set(node.position.x + (x * node.size.width) / 2, 0, node.position.z + (z * node.size.depth) / 2).project(root.camera)
          return { x: stage.left + ((at.x + 1) / 2) * stage.width, y: stage.top + ((1 - at.y) / 2) * stage.height }
        }),
      )
      const box = { left: Math.min(...corners.map((c) => c.x)), right: Math.max(...corners.map((c) => c.x)), top: Math.min(...corners.map((c) => c.y)), bottom: Math.max(...corners.map((c) => c.y)) }
      return { id: node.id, name: node.label.split('\n')[0], box, middle: { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 } }
    })
    return {
      standing: [...document.querySelectorAll('.chrome-toast:not([data-leaving])')].filter(inSight).map((message) => message.textContent ?? ''),
      messages: list && boxOf(list),
      lift: Number.parseFloat(list?.style.getPropertyValue('--chrome-toasts-lift') ?? '') || 0,
      bar: bar && { box: boxOf(bar), opacity: getComputedStyle(bar).opacity },
      shapes,
    }
  })

const shapesInWindow = async (page: Page): Promise<ShapeInWindow[]> => (await readingOf(page)).shapes

/** How far the sheet was told to move the messages: above zero is up. */
const lift = (page: Page): Promise<number> =>
  page.locator('.chrome-toasts').evaluate((list) => Number.parseFloat((list as HTMLElement).style.getPropertyValue('--chrome-toasts-lift')) || 0)

test('while presenting, a message stands under the presenting bar and never on it', async ({ page }) => {
  await openApp(page, 'sample=agent-platform-2027&mode=2d')
  const patient = await patience(page)
  await page.keyboard.press('Shift+5')
  await expect(page.locator('.modes-note[data-shown]')).toBeVisible(patient)
  await say(page, 'Updated by an agent')
  await expect(page.locator('.chrome-toast', { hasText: 'Updated by an agent' })).toBeVisible(patient)
  await expect.poll(() => lift(page), patient).toBeLessThan(0)
  const bar = await boxOf(page, '.modes-note')
  const messages = await boxOf(page, '.chrome-toasts')
  // Without the lift they would lie on the bar: that is what this case is about.
  const moved = await lift(page)
  expect(meet({ ...messages, top: messages.top + moved, bottom: messages.bottom + moved }, bar), 'the sheet alone puts the messages on the bar').toBe(true)
  expect(meet(messages, bar)).toBe(false)
  expect(messages.top).toBeGreaterThanOrEqual(bar.bottom + 8)
})

test('a message stands above the shape the marker stands on, with the marker on', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('superglass.marker', '{"shown":"always"}'))
  await openApp(page, 'sample=ai-software-factory&mode=2d')
  const patient = await patience(page)
  await viewAtRest(page)
  // The shape that lies where the sheet puts a message: found by a message said with nothing selected.
  await say(page, 'A message that is said with nothing selected')
  await expect(page.locator('.chrome-toast')).toBeVisible(patient)
  const usual = await boxOf(page, '.chrome-toasts')
  const under = (await shapesInWindow(page)).find(({ middle }) => holds(usual, middle))
  expect(under, 'a shape of the example lies where the sheet puts a message').toBeDefined()
  await page.mouse.click(under!.middle.x, under!.middle.y)
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds), patient).toEqual([under!.id])
  await say(page, 'A second message, said with the shape selected')
  await expect.poll(() => lift(page), patient).toBeGreaterThan(0)
  await expect.poll(async () => meet(await boxOf(page, '.chrome-toasts'), under!.box), patient).toBe(false)
  expect((await boxOf(page, '.chrome-toasts')).bottom).toBeLessThanOrEqual(under!.box.top - 8)
})

test('the message of the start of presenting stands where the sheet puts it, over a bar that is not in sight, and hides none of the first row', async ({ page }) => {
  await openApp(page, 'sample=ai-software-factory&mode=2d')
  const patient = await patience(page)
  await viewAtRest(page)
  await page.keyboard.press('Shift+5')
  await expect(page.locator('.chrome-toast', { hasText: 'Presenting.' })).toBeVisible(patient)
  // The presenting bar is a part of the page that is fetched when presenting first begins: on a built app it can
  // come a moment after the message (seen: no bar in the page at the reading, twice in six runs against a build).
  await page.locator('.modes-note').waitFor({ state: 'attached', ...patient })
  await viewAtRest(page)
  // The message goes by itself after three seconds: all that this case holds is read at once, while it stands.
  const read = await readingOf(page)
  expect(read.standing.filter((words) => words.includes('Presenting.')), 'the message stood when the page was read').toHaveLength(1)
  // The bar is in the page, faded out, where the sheet puts the message: that is what this case is about.
  expect(read.bar?.opacity).toBe('0')
  expect(meet(read.messages!, read.bar!.box), 'the faded bar lies where the sheet puts the message').toBe(true)
  expect(read.lift).toBe(0)
  const firstRow = read.shapes.filter(({ name }) => ['Chat message', 'Product', 'Developer'].includes(name))
  expect(firstRow.map(({ name }) => name).sort()).toEqual(['Chat message', 'Developer', 'Product'])
  // Forty pixels lower, under the bar's place, the message lay on the middle of all three.
  expect(firstRow.filter(({ middle }) => holds(read.messages!, middle)).map(({ name }) => name)).toEqual([])
})

/** What `watchMessage` notes on the page, by the page's own clock (milliseconds since it loaded). */
interface MessageWatch {
  /** When a message that says the words first stood. */
  saidAt: number | null
  /** At the first key after that: whether the message still stood, and for how long it stood on (three seconds are the most counted). */
  afterKey: { stood: boolean; ms: number } | null
}
/** The page's window with what `watchMessage` notes on it. */
type Watched = Window & { messageWatch: MessageWatch }

/**
 * Watches for a message that says `words`, on the page itself: where software draws, the test's own waiting is
 * long, and what a key takes back goes in the page's turn that hears the key.
 */
const watchMessage = (page: Page, words: string): Promise<void> =>
  page.evaluate((said) => {
    const stands = (): boolean => [...document.querySelectorAll('.chrome-toast:not([data-leaving])')].some((message) => message.textContent?.includes(said))
    const watch: MessageWatch = { saidAt: null, afterKey: null }
    ;(window as unknown as Watched).messageWatch = watch
    const atKey = (): void => {
      const from = performance.now()
      const stood = stands()
      const look = (): void => {
        const ms = performance.now() - from
        if (stands() && ms < 3000) requestAnimationFrame(look)
        else watch.afterKey = { stood, ms }
      }
      // Once the page has acted on the key: the app hears it after this listener.
      setTimeout(look, 0)
    }
    const seen = new MutationObserver(() => {
      if (!stands()) return
      seen.disconnect()
      watch.saidAt = performance.now()
      window.addEventListener('keydown', atKey, { once: true, capture: true })
    })
    seen.observe(document.body, { childList: true, subtree: true, characterData: true })
  }, words)

test('the message of a stop is off the page as the run plays on, however long the run stood', async ({ page }) => {
  await openApp(page, 'sample=ai-software-factory&view=observe&mode=2d')
  const patient = await patience(page)
  await page.waitForFunction(() => window.__app.factory.useRun.getState().status === 'ready' && window.__app.factory.useRun.getState().run !== null, null, { timeout: 100_000 })
  const reviewAgent = await page.evaluate(() => (Object.values(window.__app.useDoc.getState().doc.nodes) as { id: string; label: string }[]).find((shape) => shape.label === 'Review agent')!.id)
  await page.evaluate((node) => window.__app.useUI.getState().select({ nodeIds: [node], edgeIds: [] }), reviewAgent)
  // The day's first pause there. The sentence is the breakpoints' (src/ui/breakpoints/onStop.ts), said again for as long as
  // the run stands: by a message, or by the first line of the card that steps a piece of work, until that card is put away.
  const STOP = 'Paused at Review agent: pull request 3.'
  await watchMessage(page, STOP)
  await page.keyboard.press('Alt+p')
  await page.keyboard.press(PLAY_KEY)
  const said = page.locator('.chrome-toast:not([data-leaving])', { hasText: STOP })
  const card = page.locator('.run-debug__card')
  // The run's own time to its first stop, not a drawing's.
  await expect(said.or(card).first()).toBeVisible({ timeout: 60_000 })
  if (await card.isVisible()) await page.getByRole('button', { name: 'Put the stepping card away' }).click()
  await expect(said).toBeVisible(patient)
  // The sentence has stood for longer than the store keeps a message that is said once (3.2 s), and is well inside
  // the time it takes to read (4 s and more): taken for a message whose time ran out, it stood on while the run played.
  await page.waitForFunction(() => performance.now() - ((window as unknown as Watched).messageWatch.saidAt ?? Infinity) >= 3200, null, patient)
  await page.keyboard.press(PLAY_KEY)
  const after = await (await page.waitForFunction(() => (window as unknown as Watched).messageWatch.afterKey, null, patient)).jsonValue()
  expect(after?.stood, 'the sentence still stood when the key came: without that this case holds nothing').toBe(true)
  expect(after?.ms, 'how long the sentence of the stop stood on after the key, in milliseconds of the page').toBeLessThanOrEqual(500)
  // And it is gone when its leaving has played.
  await expect(page.locator('.chrome-toast', { hasText: STOP })).toHaveCount(0, patient)
})
