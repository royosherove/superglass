import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { ADD_VIEW, EXPORT, GO_TO_STORY, MAKE_RUN_MOVIE, NO_MOVIE, PLAY, runMovieName } from '../src/ui/factory/movie/buttons.ts'
import { openApp, ui, viewAtRest } from './helpers.ts'

/*
 * A MOVIE OF A RUN, MADE ON THE MOVIE CARD: on a drawing whose work runs and that has no story, the card's main
 * button films the run on the stage in one press. The card then says the movie and plays it: the interface goes
 * away, the camera turns round the drawing, Escape gives the interface and the view back. "Export" on the card
 * opens the export dialog on the movie, and a picture of the film is made in its first stop and in its last half second. At 1280 x 800: in the
 * advanced UI by real keys alone (the view from the list of commands, then the key that presses the button the
 * keyboard is on), in the simple UI by a real pointer. The words are read from their file.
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
}

const card = (page: Page) => page.locator('.movie-card')
const line = (page: Page) => card(page).locator('.movie-card__line')
const buttons = (page: Page) => card(page).getByRole('button')
const button = (page: Page, name: string) => card(page).getByRole('button', { name, exact: true })
const movies = (page: Page) => page.evaluate(() => (window.__app.useDoc.getState().doc.factory?.movies ?? []).length)
const inHand = (page: Page) => page.evaluate(() => (window.__app as unknown as { movie: MovieHandle }).movie.inHand())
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
  test(`on a drawing with a run and no story the Movie card makes a movie of the run in one press, says it and plays it with a turning camera, and the card exports its film; one Undo takes the movie away (${shell.name})`, async ({ page }) => {
    // The film is made to its last half second for one picture: a thousand frames, where a case has a few.
    test.slow()
    const errors = await openApp(page, shell.query)
    if (shell.keys) await byTheList(page, 'Go to Movie')
    else await page.locator('.lean-top__places [role="tab"]', { hasText: /^Movie$/ }).click()
    await viewAtRest(page)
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

    // Play: the interface goes away and the camera turns.
    await press(page, PLAY, shell.keys)
    await expect.poll(() => ui<boolean>(page, 'showUI')).toBe(false)
    const places = new Set<string>()
    await expect.poll(async () => places.add((await cameraPlace(page)) ?? '').size, { timeout: 30_000 }).toBeGreaterThanOrEqual(3)

    // Escape ends the film: the interface and the view the person had are back.
    await page.keyboard.press('Escape')
    await expect.poll(() => ui<boolean>(page, 'showUI')).toBe(true)
    await viewAtRest(page)
    await expect.poll(() => cameraPlace(page)).toBe(theirs)
    await expect(buttons(page)).toHaveText([PLAY, ADD_VIEW, EXPORT])

    // Export, by the pointer: the export dialog opens on the movie and says its stops as the card does; it can be made.
    const stops = /: (\d+ stops), about /.exec((await line(page).textContent()) ?? '')?.[1]
    expect(stops).toBeTruthy()
    await button(page, EXPORT).click()
    const dialog = page.getByRole('dialog', { name: 'Export' })
    await expect(dialog.locator('[data-movie-about]')).toHaveText(new RegExp(`^${stops}, about `))
    await expect(dialog.getByRole('button', { name: /^Export/ }).last()).toBeEnabled()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)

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

    // One Undo: no movie, and the card of the beginning.
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => movies(page)).toBe(0)
    await expect(line(page)).toHaveText(NO_MOVIE)
    await expect(buttons(page)).toHaveText([MAKE_RUN_MOVIE, GO_TO_STORY])
    expect(errors).toEqual([])
  })
}
