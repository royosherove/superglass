import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp } from './helpers.ts'

/*
 * What a person took into their hands while a lesson was on its way is theirs. A page whose address asks for a
 * tutorial shows the app first and the lesson when its file has come, and a lesson's start sets the stage as a
 * page starts it, with no dialog: so the lesson waits (`start` of src/tutorials/engine.ts). The list of commands
 * a person opened meanwhile stands, their letters go into it, and the lesson starts once they have closed it.
 * A name they are typing is held the same way. The race is made certain: the test holds the lesson's file back
 * and lets it go when the list is open, or the name half typed.
 *
 * And while the engine carries a lesson's own keys out (the tasks before, as a drawing is put back; a task's own,
 * for "Do it for me"), a key of the person's own ends them: the lesson's letters and its Enter do not go into
 * what that key opened, wherever the keyboard stood as it came.
 *
 * And a tutorial that waits says so, for as long as it waits: a message above the list or the dialog they hold,
 * and the card's own line where the card stands.
 */

/** The lesson's file: a module of its own on the development server, a chunk of its own in a build. */
const LESSON = /\/firstSteps(\.ts|-[\w-]+\.js)(\?|$)/

const card = (page: Page) => page.locator('[data-tutorial-card="firstSteps"]')
/** The field of the list of commands: where the keyboard is while the list is open. */
const field = (page: Page) => page.getByRole('combobox', { name: 'Find a command' })
const button = (page: Page, name: string) => card(page).locator(`[data-tutorial-button="${name}"]`)
const drawingId = (page: Page): Promise<string> => page.evaluate(() => window.__arch3d.useDoc.getState().doc.id)
/** A message the app has up, by its words. */
const said = (page: Page, words: string) => page.locator('.chrome-toast', { hasText: words })
const shapes = (page: Page): Promise<string[]> => page.evaluate(() => Object.values(window.__arch3d.useDoc.getState().doc.nodes as Record<string, { label: string }>).map((node) => node.label))

/** Lets frames of the page pass: the engine has had its turns, and what it does by itself it has done. */
const framesPass = (page: Page, count: number): Promise<void> =>
  page.evaluate(
    (frames) =>
      new Promise<void>((done) => {
        let left = frames
        const next = (): void => void (left-- > 0 ? requestAnimationFrame(next) : done())
        next()
      }),
    count,
  )

/** Holds the lesson's file back from now on; answers what lets it go and waits until the lesson is in. */
async function lessonHeld(page: Page): Promise<() => Promise<void>> {
  let release = (): void => {}
  const held = new Promise<void>((done) => (release = done))
  await page.route(LESSON, async (route) => {
    await held
    await route.continue()
  })
  return async () => {
    const came = page.waitForResponse(LESSON)
    release()
    const file = (await came).url()
    // The lesson is in once its file and what that file asks for in its turn have run: the page's own import of
    // the same file says when (a string: the page's `import`, which no compiler of the test turns into another).
    await page.evaluate(`import(${JSON.stringify(file)}).then(() => null)`)
    // And the engine has had its frames: a stage it sets on the lesson's arrival is set by now.
    await framesPass(page, 30)
  }
}

/**
 * Holds the page's frames back from the lesson's own first letter on (the browser says which typing is no
 * person's): the engine waits a frame between two keys it carries out, so what a person presses meanwhile comes
 * between the lesson's letters and its Enter. Answers what lets the frames go.
 */
async function framesHeldAtTheLessonsLetters(page: Page): Promise<() => Promise<void>> {
  await page.evaluate(() => {
    const real = window.requestAnimationFrame.bind(window)
    const waiting: FrameRequestCallback[] = []
    let held = false
    let armed = true
    document.addEventListener(
      'input',
      (event) => {
        if (!armed || event.isTrusted) return
        armed = false
        held = true
      },
      true,
    )
    window.requestAnimationFrame = (callback) => real((time) => (held ? void waiting.push(callback) : callback(time)))
    document.addEventListener('frames-go', () => {
      held = false
      for (const callback of waiting.splice(0)) real(callback)
    })
  })
  return () => page.evaluate(() => void document.dispatchEvent(new Event('frames-go')))
}

test('the list of commands opened while the lesson was on its way stands when the lesson arrives, the letters go on into it, and the lesson starts once it is closed', async ({ page }) => {
  const lessonComes = await lessonHeld(page)
  const errors = await openApp(page, 'tutorial=firstSteps')
  // Cmd+K while the lesson's file is on its way, and the first letters of a word.
  await page.keyboard.press('ControlOrMeta+k')
  await expect(field(page)).toBeFocused()
  await page.keyboard.type('zo')
  await lessonComes()
  // No stage was set under the list: it stands with the keyboard in it, and the next letters are its own.
  await expect(field(page)).toBeFocused()
  await page.keyboard.type('om')
  await expect(field(page)).toHaveValue('zoom')
  await expect(card(page)).toHaveCount(0)
  // They are told so, in sight: the message stands clear of the list, above it or under it.
  const waits = said(page, 'The tutorial “First steps” starts when you close this.')
  await expect(waits).toBeVisible()
  const [message, list] = [await waits.boundingBox(), await page.locator('[role="dialog"][aria-modal="true"]').boundingBox()]
  expect(message!.y + message!.height <= list!.y || message!.y >= list!.y + list!.height).toBe(true)
  // And it stands while they stay: a message of the app's goes by itself after four seconds.
  await framesPass(page, 300)
  await expect(waits).toBeVisible()
  // Closed by the person's own key: the lesson starts as it always does, and the message goes.
  await page.keyboard.press('Escape')
  await expect(field(page)).toHaveCount(0)
  await expect(waits).toHaveCount(0)
  await expect(card(page)).toHaveAttribute('data-phase', 'task')
  await expect(card(page)).toHaveAttribute('data-task', 'zoom')
  expect(await page.evaluate(() => window.__arch3d.useDoc.getState().doc.name)).toBe('Practice: First steps')
  expect(errors).toEqual([])
})

test('a name of the diagram being typed while the lesson was on its way stands when the lesson arrives, the letters go on into it, and Enter starts the lesson', async ({ page }) => {
  const lessonComes = await lessonHeld(page)
  const errors = await openApp(page, 'tutorial=firstSteps')
  // The diagram's name in the top bar, taken while the lesson's file is on its way, and its first letters.
  await page.locator('.chrome-title__name').click()
  const name = page.getByRole('textbox', { name: 'Diagram name' })
  await expect(name).toBeFocused()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('My')
  await lessonComes()
  // No stage was set under the name: the field stands with the keyboard in it, and the next letters are its own.
  await expect(name).toBeFocused()
  await page.keyboard.type(' own')
  await expect(name).toHaveValue('My own')
  await expect(card(page)).toHaveCount(0)
  await expect(said(page, 'The tutorial “First steps” starts when you finish typing this name.')).toBeVisible()
  // Ended by the person's own key: the lesson starts as it always does, on its practice drawing.
  await page.keyboard.press('Enter')
  await expect(card(page)).toHaveAttribute('data-phase', 'task')
  await expect(card(page)).toHaveAttribute('data-task', 'zoom')
  expect(await page.evaluate(() => window.__arch3d.useDoc.getState().doc.name)).toBe('Practice: First steps')
  expect(errors).toEqual([])
})

test('a key of the person\'s own is heard with the keyboard in the lesson\'s card too: Cmd+K on "Leave" while the drawing is put back keeps their list, none of the lesson\'s letters go into it, and the task begins once it is closed', async ({ page }) => {
  const errors = await openApp(page, 'tutorial=firstSteps&task=6')
  await expect(card(page)).toHaveAttribute('data-phase', 'task')
  await expect(card(page)).toHaveAttribute('data-task', 'play')
  // "Back": the drawing is put back as the fifth task begins, by the keys of the four before it.
  await button(page, 'taskBack').click()
  const first = await drawingId(page)
  // The app's own key takes the keyboard into the card (Option+Cmd+/): onto "Leave", the one button that never
  // waits. It came from the stage, so it ends that round, and the drawing is put back once more.
  await page.keyboard.press('ControlOrMeta+Alt+/')
  await expect(button(page, 'leave')).toBeFocused()
  await page.waitForFunction((was) => window.__arch3d.useDoc.getState().doc.id !== was, first)
  // Cmd+K as that round begins, before a key of the lesson's, with the keyboard on "Leave": their list opens.
  await page.keyboard.press('ControlOrMeta+k')
  await expect(field(page)).toBeFocused()
  // The round has had its frames with no other key of theirs: the name "Ship" and its Enter did not go into the
  // list, which stands empty and takes their letters.
  await framesPass(page, 90)
  await expect(field(page)).toHaveValue('')
  await page.keyboard.type('zo')
  await expect(field(page)).toHaveValue('zo')
  await expect(card(page)).toHaveAttribute('data-phase', 'opening')
  // Closed by their own key: the drawing is put back once more, and the task begins.
  await page.keyboard.press('Escape')
  await expect(field(page)).toHaveCount(0)
  await expect(card(page)).toHaveAttribute('data-phase', 'task')
  await expect(card(page)).toHaveAttribute('data-task', 'fit')
  expect(await shapes(page)).toEqual(['Order', 'Pack', 'Ship'])
  expect(errors).toEqual([])
})

test('a key of the person\'s own between the letters "Do it for me" types and its Enter ends them: Cmd+K keeps their list, the lesson\'s Enter does not run a row of it, and the task is done for them once it is closed', async ({ page }) => {
  const errors = await openApp(page, 'tutorial=firstSteps&task=4')
  await expect(card(page)).toHaveAttribute('data-phase', 'task')
  await expect(card(page)).toHaveAttribute('data-task', 'name')
  const framesGo = await framesHeldAtTheLessonsLetters(page)
  // "Do it for me": the drawing is put back, the name is typed, and the frame before its Enter is held.
  await button(page, 'doIt').click()
  await expect(page.locator('textarea:focus')).toHaveValue('Ship')
  // Cmd+K in that moment, and the first letters of a word.
  await page.keyboard.press('ControlOrMeta+k')
  await expect(field(page)).toBeFocused()
  await page.keyboard.type('zo')
  await framesGo()
  // The lesson has had its frames: its Enter ran no row of the list, which stands with their letters.
  await framesPass(page, 90)
  await expect(field(page)).toHaveValue('zo')
  await expect(card(page)).toHaveAttribute('data-phase', 'opening')
  // Closed by their own key: the drawing is put back once more and the task done for them, as they asked.
  await page.keyboard.press('Escape')
  await expect(field(page)).toHaveCount(0)
  await expect(card(page)).toHaveAttribute('data-phase', 'task')
  await expect(card(page)).toHaveAttribute('data-task', 'fit')
  expect(await shapes(page)).toEqual(['Order', 'Pack', 'Ship'])
  expect(errors).toEqual([])
})

test('a tutorial under way that waits for the list a person opened as its drawing was put back says so: the app above the list, the card in its own line; both go when the list is closed and the task begins', async ({ page }) => {
  const errors = await openApp(page, 'tutorial=firstSteps&task=6')
  await expect(card(page)).toHaveAttribute('data-phase', 'task')
  await expect(card(page)).toHaveAttribute('data-task', 'play')
  // "Back", and Cmd+K as the drawing is put back: the round ends at their key and waits for their list.
  await button(page, 'taskBack').click()
  await page.keyboard.press('ControlOrMeta+k')
  await expect(field(page)).toBeFocused()
  const waits = said(page, 'The tutorial “First steps” goes on when you close this.')
  await expect(waits).toBeVisible()
  await expect(card(page)).toContainText('Waiting until you close what you opened')
  await expect(card(page)).not.toContainText('Putting the drawing back')
  // Closed by their own key: the drawing is put back once more, the task begins, and nothing more is said.
  await page.keyboard.press('Escape')
  await expect(card(page)).toHaveAttribute('data-phase', 'task')
  await expect(card(page)).toHaveAttribute('data-task', 'fit')
  await expect(waits).toHaveCount(0)
  expect(errors).toEqual([])
})
