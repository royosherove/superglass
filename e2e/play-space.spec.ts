import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { drag, inSimpleInterface, nodePosition, openApp, settled, shapeOnPage, ui } from './helpers.ts'
import { PLAY_KEY, pressOrRun } from './keys.ts'

/*
 * Space plays and pauses, by real keys and a real pointer: the data flow in Basic, the scenario in AI factory.
 * It is the key of Play wherever no control and no field has the keyboard, and holding it no longer pans the
 * view. In the classic interface and in the simple one.
 */

const INTERFACES = { classic: 'sample=tiny&mode=2d', simple: 'sample=tiny&mode=2d&shell=lean' }
type App = 'basic' | 'factory'

/** Whether Play is on in the interface that is open. */
const plays = (page: Page, app: App): Promise<boolean> =>
  page.evaluate((which) => (which === 'basic' ? window.__app.sim.useSim.getState().playing : window.__app.factory.useRun.getState().playing) as boolean, app)

/** Opens the small example in one of the two interfaces, with all that plays loaded. */
async function open(page: Page, query: string, app: App): Promise<void> {
  await openApp(page, `${query}&app=${app}`)
  if (app === 'basic') return
  await page.waitForFunction(() => !!window.__app.factory?.useRun && !!window.__app.factory.build)
}

/** How often Play was turned on or off since the page was told to count. */
async function countTurns(page: Page, app: App): Promise<() => Promise<number>> {
  await page.evaluate((which) => {
    const counter = window as unknown as { turns: number }
    counter.turns = 0
    const store = which === 'basic' ? window.__app.sim.useSim : window.__app.factory.useRun
    store.subscribe((now: { playing: boolean }, before: { playing: boolean }) => {
      if (now.playing !== before.playing) counter.turns++
    })
  }, app)
  return () => page.evaluate(() => (window as unknown as { turns: number }).turns)
}

/** The Play button of the open interface: the one button that says the key of Play. */
const playButton = (page: Page) => page.locator(`button[aria-keyshortcuts="${PLAY_KEY}"]:visible`).first()

/** Where the camera stands and what it looks at. */
const view = (page: Page): Promise<string> => page.evaluate(() => JSON.stringify(window.__app.bridge.camera.getPose()))

for (const [name, query] of Object.entries(INTERFACES)) {
  test.describe(`in the ${name} interface`, () => {
    test('Space plays and pauses in Basic and in AI factory, P plays nothing, and a held Space turns Play once', async ({ page }) => {
      for (const app of ['basic', 'factory'] as const) {
        await open(page, query, app)
        await page.keyboard.press(PLAY_KEY)
        await expect.poll(() => plays(page, app), `${app}: Space plays`).toBe(true)
        await page.keyboard.press(PLAY_KEY)
        await expect.poll(() => plays(page, app), `${app}: Space again pauses`).toBe(false)

        const turns = await countTurns(page, app)
        await page.keyboard.press('p')
        await settled(page)
        expect([await plays(page, app), await turns()], `${app}: P turns nothing`).toEqual([false, 0])
        // In the simple UI a letter typed on the drawing starts the name of a shape: Escape gives the keyboard back to the drawing.
        if (await inSimpleInterface(page)) await page.keyboard.press('Escape')

        // Held down: the keyboard sends the key again and again until it comes up.
        await page.keyboard.down(PLAY_KEY)
        for (let repeat = 0; repeat < 8; repeat++) await page.keyboard.down(PLAY_KEY)
        await page.keyboard.up(PLAY_KEY)
        await settled(page)
        expect([await plays(page, app), await turns()], `${app}: a held Space turns Play once`).toEqual([true, 1])

        // The Play button says the key, and no button says P.
        await expect(playButton(page)).toBeVisible()
        await expect(page.locator('button[aria-keyshortcuts="P"]')).toHaveCount(0)
      }
    })

    test('Space goes to Play only where no control and no field has it', async ({ page }) => {
      await open(page, query, 'basic')
      const play = playButton(page)
      await play.evaluate((button) => {
        const counter = window as unknown as { presses: number }
        counter.presses = 0
        button.addEventListener('click', () => counter.presses++)
      })
      const presses = () => page.evaluate(() => (window as unknown as { presses: number }).presses)

      // A press of the pointer on the button, then Space: the key pauses, and the button is not pressed a second time.
      await play.click()
      await expect.poll(() => plays(page, 'basic')).toBe(true)
      // The button lets the keyboard go a timer's turn after the click, and the browser takes that turn after the frame the
      // click drew. A key sent sooner than a hand can press one (some 15 ms after the click) found the button still holding it.
      await expect(play, 'the click is over: the button has let the keyboard go').not.toBeFocused()
      await page.keyboard.press(PLAY_KEY)
      await expect.poll(() => plays(page, 'basic'), 'Space after a press of the pointer pauses').toBe(false)
      expect(await presses()).toBe(1)

      // The keyboard on the button, with its ring: Space presses the button, once, and the key plays nothing by itself.
      await page.keyboard.press('Shift')
      await play.focus()
      expect(await play.evaluate((button) => button.matches(':focus-visible'))).toBe(true)
      await page.keyboard.press(PLAY_KEY)
      await expect.poll(presses, 'Space presses the button that has the keyboard').toBe(2)
      await settled(page)
      expect(await plays(page, 'basic'), 'and Play turned once, by the button').toBe(true)
      await page.keyboard.press('Escape')
      await page.keyboard.press(PLAY_KEY)
      await expect.poll(() => plays(page, 'basic'), 'given back by Escape, the keyboard plays again').toBe(false)

      // In the field of a name Space types a blank.
      await page.keyboard.press('Tab')
      await page.keyboard.press('F2')
      await expect.poll(() => ui<unknown>(page, 'editing')).not.toBeNull()
      await page.keyboard.type('a b')
      expect(await page.evaluate(() => (document.activeElement as HTMLInputElement).value ?? document.activeElement?.textContent)).toMatch(/a b$/)
      expect(await plays(page, 'basic'), 'a blank typed in a name plays nothing').toBe(false)
      await page.keyboard.press('Escape')

      // With Settings open nothing plays behind the dialog.
      await page.evaluate(() => window.__app.runCommand('file.settings'))
      await expect.poll(() => ui<string | null>(page, 'dialog')).toBe('settings')
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
      await page.keyboard.press(PLAY_KEY)
      await settled(page)
      expect([await plays(page, 'basic'), await ui<string | null>(page, 'dialog')]).toEqual([false, 'settings'])
      await page.keyboard.press('Escape')
      await expect.poll(() => ui<string | null>(page, 'dialog')).toBeNull()

      // While presenting Space plays and pauses too.
      await page.evaluate(() => window.__app.runCommand('factory.present'))
      await expect.poll(() => ui<boolean>(page, 'presenting')).toBe(true)
      await page.keyboard.press(PLAY_KEY)
      await expect.poll(() => plays(page, 'basic'), 'Space plays while presenting').toBe(true)
      await page.keyboard.press(PLAY_KEY)
      await expect.poll(() => plays(page, 'basic'), 'and pauses').toBe(false)
    })

    test('holding Space no longer pans: the pointer keeps its tool', async ({ page }) => {
      await open(page, query, 'basic')
      const [shape] = await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes))
      const on = await shapeOnPage(page, shape)
      const stage = (await page.getByTestId('stage').boundingBox())!
      const empty = { x: stage.x + stage.width - 60, y: stage.y + stage.height - 60 }
      const cursor = () => page.evaluate(() => getComputedStyle(window.__app.bridge.root!.gl.domElement).cursor)
      await page.mouse.move(empty.x, empty.y)
      const atRest = await cursor()

      // With Space down the stage shows no open hand, and a drag that begins on a shape moves the shape.
      await page.keyboard.down(PLAY_KEY)
      await settled(page)
      expect(await cursor(), 'no open hand comes with Space').toBe(atRest)
      const [was, stood] = [await nodePosition(page, shape), await view(page)]
      await drag(page, on, { x: on.x + 90, y: on.y + 40 })
      expect(await nodePosition(page, shape), 'the shape moved').not.toEqual(was)
      expect(await view(page), 'and the view stood').toBe(stood)

      // A drag on empty space does what it does with no key: as the app opens, it pans.
      await drag(page, empty, { x: empty.x - 90, y: empty.y - 40 })
      await page.keyboard.up(PLAY_KEY)
      const panned = await view(page)
      expect(panned, 'a drag on empty space pans').not.toBe(stood)

      // With the Hand tool a drag on a shape pans, and the shape stays.
      await pressOrRun(page, 'tool.hand')
      const at = await shapeOnPage(page, shape)
      const before = await nodePosition(page, shape)
      await drag(page, at, { x: at.x + 90, y: at.y + 40 })
      expect(await nodePosition(page, shape), 'the Hand tool moves no shape').toEqual(before)
      expect(await view(page), 'the Hand tool pans').not.toBe(panned)
    })
  })
}
