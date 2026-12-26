import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { ADD_VIEW, EXPORT, GO_TO_STORY, MAKE_RUN_MOVIE, NO_MOVIE, PLAY, runMovieName } from '../src/ui/factory/movie/buttons.ts'
import { openApp, ui, viewAtRest } from './helpers.ts'

/*
 * A MOVIE OF A RUN, MADE ON THE MOVIE CARD: on a drawing whose work runs and that has no story, the card's main
 * button films the run on the stage in one press. The card then says the movie and plays it: the interface goes
 * away, the camera turns round the drawing, Escape gives the interface and the view back. "Export" on the card
 * opens the export dialog on the movie, and a picture of the film is made in its first stop and in its last half second. At 1280 x 800: in the
 * advanced UI by real keys alone (the view from the list of commands, then the key that presses the button the
 * keyboard is on), in the simple UI by a real pointer. The words are read from their file.
 *
 * THE KEYBOARD: opened by a key, the view has the keyboard on the card's main button; Tab walks the card in the
 * order in which it is read, Shift+Tab walks back and on to the scrubber of the bar under the drawing, where an
 * arrow goes to the next stop with the movie's camera. Opened by the pointer in the simple UI, the view leaves
 * the keys with the drawing: Space plays the movie where it stands and Space again rests it, and an Undo that
 * takes the movie away leaves them there.
 */

test.use({ viewport: { width: 1280, height: 800 } })

/** An example whose work runs and that has no story: what runs is the scenario every drawing has, which nobody told. */
const EXAMPLE = 'sample=line-to-finish&mode=3d'
/** The name of that scenario, as the strip shows it. */
const RUNS = 'A working day'

/** A second of the film of that run at which its first stop is on the stage. */
const IN_FIRST_STOP = 7

/** As much of the view's handle on the page as the case reads. */
interface MovieHandle {
  inHand: () => { name: string; plays: Record<string, unknown> } | null
  lasts: () => number | null
  seconds: () => number | null
  playing: () => boolean
}

const card = (page: Page) => page.locator('.movie-card')
const line = (page: Page) => card(page).locator('.movie-card__line')
const buttons = (page: Page) => card(page).getByRole('button')
const button = (page: Page, name: string) => card(page).getByRole('button', { name, exact: true })
const movies = (page: Page) => page.evaluate(() => (window.__app.useDoc.getState().doc.factory?.movies ?? []).length)
const inHand = (page: Page) => page.evaluate(() => (window.__app as unknown as { movie: MovieHandle }).movie.inHand())
/** The second of the film that the page is at. */
const second = (page: Page) => page.evaluate(() => (window.__app as unknown as { movie: MovieHandle }).movie.seconds() ?? 0)
/** Whether the film moves. */
const playing = (page: Page) => page.evaluate(() => (window.__app as unknown as { movie: MovieHandle }).movie.playing())
/** The tab of the view on the row of places of the simple UI. */
const movieTab = (page: Page) => page.locator('.lean-top__places [role="tab"]', { hasText: /^Movie$/ })
/** The tab of the view on the strip of views of the advanced UI. */
const stripTab = (page: Page) => page.locator('.factory-tabs [role="tab"]', { hasText: /^Movie$/ })
/** The time line of the film: the scrubber of the bar under the drawing. */
const scrubber = (page: Page) => page.getByRole('slider', { name: /^(Step of|Time in) the scenario$/ })
/** Whether a control has the keyboard. */
const hasKeyboard = (control: Locator) => control.evaluate((one) => one === document.activeElement)
/** Whether a control shows that the keyboard is on it. */
const showsRing = (control: Locator) => control.evaluate((one) => one.matches(':focus-visible'))
/** Whether the keyboard is on no control: the keys are the drawing's. */
const keysWithDrawing = (page: Page) => page.evaluate(() => document.activeElement === document.body)
/**
 * What is on the stage: the scenario in hand, the view mode, the view of the factory and the movie in hand. The
 * drawing has no scenario of its own, so the one in hand is the one every drawing has, by whichever id the page keeps.
 */
const stage = (page: Page) =>
  page.evaluate(() => {
    const { scenarioId, viewMode, factoryView } = window.__app.useUI.getState()
    const own = (window.__app.useDoc.getState().doc.factory?.scenarios ?? []).some((one: { id: string }) => one.id === scenarioId)
    return JSON.stringify([own ? scenarioId : 'the scenario every drawing has', viewMode, factoryView, (window.__app as unknown as { movie: MovieHandle }).movie.inHand()?.name ?? null])
  })
/** Where the camera stands, to a whole unit of the drawing. */
const cameraPlace = (page: Page) => page.evaluate(() => JSON.stringify(window.__app.bridge.camera?.getPose().position.map((one: number) => Math.round(one))))

/** One picture of the film at a second, as the film's file has it there: how heavy it is and what kind of file. */
const pictureAt = (page: Page, at: number) =>
  page.evaluate(async (second) => {
    const result = await window.__app.exportApi.exportDiagram('png', { what: 'movie', second })
    const bytes = new Uint8Array(await result.blob.arrayBuffer())
    return { size: bytes.length, head: String.fromCharCode(...bytes.slice(1, 4)) }
  }, at)

const SHELLS = [
  { name: 'the advanced UI, by keys', query: EXAMPLE, keys: true },
  { name: 'the simple UI, by the pointer', query: `shell=lean&${EXAMPLE}`, keys: false },
]

/** Runs a command from the list of commands, by keys alone. */
async function byTheList(page: Page, title: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type(title)
  await expect(page.getByRole('option').first()).toHaveText(new RegExp(`^${title}`))
  await page.keyboard.press('Enter')
}

/** Presses a button of the card: by the key that presses the button the keyboard is on, or by the pointer. */
async function press(page: Page, name: string, keys: boolean): Promise<void> {
  if (!keys) return button(page, name).click()
  await expect(button(page, name)).toBeFocused()
  await page.keyboard.press('Enter')
}

for (const shell of SHELLS) {
  test(`on a drawing with a run and no story the Movie card makes a movie of the run in one press, says it and plays it with a turning camera, and the card exports its film; one Undo takes the movie away; opened by a key the view has the keyboard on the card and Tab walks it and reaches the scrubber, opened by the pointer the keys stay with the drawing and Space plays the movie (${shell.name})`, async ({ page }) => {
    // The film is made to its last half second for one picture: a thousand frames, where a case has a few.
    test.slow()
    const errors = await openApp(page, shell.query)
    if (shell.keys) await byTheList(page, 'Go to Movie')
    else await movieTab(page).click()
    await viewAtRest(page)
    // Opened by a key, the view has the keyboard on the card's main button; opened by the pointer, the keys are the drawing's.
    if (shell.keys) expect(await showsRing(button(page, MAKE_RUN_MOVIE))).toBe(true)
    else await expect.poll(() => keysWithDrawing(page)).toBe(true)
    await expect(line(page)).toHaveText(NO_MOVIE)
    await expect(buttons(page)).toHaveText([MAKE_RUN_MOVIE, GO_TO_STORY])

    // ONE PRESS: the drawing has one movie, of a run of the scenario in hand, and the card says it.
    await press(page, MAKE_RUN_MOVIE, shell.keys)
    await expect.poll(() => movies(page)).toBe(1)
    const movie = await inHand(page)
    expect(movie?.name).toBe(runMovieName(RUNS))
    expect(Object.keys(movie?.plays ?? {})).toEqual(['run'])
    await expect(line(page)).toHaveText(new RegExp(`^${runMovieName(RUNS)}: \\d+ stops, about .+, 2 camera marks$`))
    await expect(buttons(page)).toHaveText([PLAY, ADD_VIEW, EXPORT])
    await viewAtRest(page)
    const theirs = await cameraPlace(page)

    // Play: the interface goes away and the camera turns. The place at the press is read with no wait, for the message of the view that comes back.
    const atPlay = await cameraPlace(page)
    await press(page, PLAY, shell.keys)
    await expect.poll(() => ui<boolean>(page, 'showUI')).toBe(false)
    const places = new Set<string>()
    await expect.poll(async () => places.add((await cameraPlace(page)) ?? '').size, { timeout: 30_000 }).toBeGreaterThanOrEqual(3)

    // Escape ends the film: the interface and the view the person had are back.
    await page.keyboard.press('Escape')
    await expect.poll(() => ui<boolean>(page, 'showUI')).toBe(true)
    await viewAtRest(page)
    const ownFraming: boolean = await page.evaluate(() => window.__app.bridge.camera.framingIsAutomatic())
    await expect.poll(() => cameraPlace(page), { message: `the view the person had is back (at the press of Play ${atPlay}; the stage's own framing after the film: ${ownFraming})` }).toBe(theirs)
    await expect(buttons(page)).toHaveText([PLAY, ADD_VIEW, EXPORT])
    if (shell.keys) {
      // The card that comes back has the keyboard on "Play", and Tab walks the card in the order in which it is read.
      await expect(button(page, PLAY)).toBeFocused()
      expect(await showsRing(button(page, PLAY))).toBe(true)
      await page.keyboard.press('Tab')
      await expect(button(page, ADD_VIEW)).toBeFocused()
      expect(await showsRing(button(page, ADD_VIEW))).toBe(true)
      await page.keyboard.press('Tab')
    }

    // Export: the export dialog opens on the movie and says its stops as the card does; it can be made.
    const stops = /: (\d+ stops), about /.exec((await line(page).textContent()) ?? '')?.[1]
    expect(stops).toBeTruthy()
    if (shell.keys) expect(await showsRing(button(page, EXPORT))).toBe(true)
    await press(page, EXPORT, shell.keys)
    const dialog = page.getByRole('dialog', { name: 'Export' })
    await expect(dialog.locator('[data-movie-about]')).toHaveText(new RegExp(`^${stops}, about `))
    await expect(dialog.getByRole('button', { name: /^Export/ }).last()).toBeEnabled()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    if (shell.keys) {
      // The keyboard is on "Export" again, and Shift+Tab walks back to "Play".
      await expect(button(page, EXPORT)).toBeFocused()
      await page.keyboard.press('Shift+Tab')
      await page.keyboard.press('Shift+Tab')
      await expect(button(page, PLAY)).toBeFocused()
    }

    // One picture of the film, as the film's file has it: a PNG, and the stage is afterwards what it was.
    const found = await stage(page)
    const picture = await pictureAt(page, IN_FIRST_STOP)
    expect(picture.head).toBe('PNG')
    expect(picture.size).toBeGreaterThan(200)
    // And one of its last half second: the film goes on to the end of the time line that the card says.
    const lasts = (await page.evaluate(() => (window.__app as unknown as { movie: MovieHandle }).movie.lasts())) ?? 0
    expect(lasts).toBeGreaterThan(IN_FIRST_STOP + 1)
    const ending = await pictureAt(page, lasts - 0.25)
    expect(ending.head).toBe('PNG')
    expect(ending.size).toBeGreaterThan(200)
    await viewAtRest(page)
    await expect.poll(() => stage(page)).toBe(found)
    await expect.poll(() => cameraPlace(page)).toBe(theirs)

    if (shell.keys) {
      // The time line is the scrubber of the bar under the drawing: Shift+Tab alone reaches it from "Play", and an
      // arrow goes to the next stop with the movie's camera.
      const controls = await page.getByRole('button').count()
      for (let walked = 0; walked < controls && !(await hasKeyboard(scrubber(page))); walked++) await page.keyboard.press('Shift+Tab')
      await expect(scrubber(page)).toBeFocused()
      expect(await showsRing(scrubber(page))).toBe(true)
      const before = await second(page)
      await page.keyboard.press('ArrowRight')
      await expect.poll(() => second(page)).toBeGreaterThan(before)
      await viewAtRest(page)
      expect(await cameraPlace(page)).not.toBe(theirs)
    } else {
      // The keys are the drawing's: Space plays the movie where it stands, the interface there, and Space again rests it.
      await movieTab(page).click()
      await expect.poll(() => keysWithDrawing(page)).toBe(true)
      await page.keyboard.press('Space')
      await expect.poll(() => playing(page)).toBe(true)
      expect(await ui<boolean>(page, 'showUI')).toBe(true)
      await page.keyboard.press('Space')
      await expect.poll(() => playing(page)).toBe(false)
    }

    // One Undo: no movie, and the card of the beginning.
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => movies(page)).toBe(0)
    await expect(line(page)).toHaveText(NO_MOVIE)
    await expect(buttons(page)).toHaveText([MAKE_RUN_MOVIE, GO_TO_STORY])
    // The card that the Undo turned took no key from the drawing.
    if (!shell.keys) expect(await keysWithDrawing(page)).toBe(true)
    if (shell.keys) {
      // Opened by the pointer in the advanced UI too, the view leaves the keys with the drawing: no button of the
      // card has the keyboard, and Tab selects a shape of the drawing.
      await page.keyboard.press('Shift+1')
      await expect.poll(() => ui<string>(page, 'factoryView')).toBe('build')
      await stripTab(page).click()
      await viewAtRest(page)
      await expect(buttons(page)).toHaveText([MAKE_RUN_MOVIE, GO_TO_STORY])
      await expect.poll(() => keysWithDrawing(page)).toBe(true)
      await page.keyboard.press('Tab')
      await expect.poll(() => ui<{ nodeIds: string[] }>(page, 'selection').then((selection) => selection.nodeIds.length)).toBe(1)
      expect(await keysWithDrawing(page)).toBe(true)
    }
    expect(errors).toEqual([])
  })
}
