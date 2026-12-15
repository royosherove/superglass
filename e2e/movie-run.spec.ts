import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { ADD_VIEW, EXPORT, GO_TO_STORY, MAKE_RUN_MOVIE, NO_MOVIE, PLAY, runMovieName } from '../src/ui/factory/movie/buttons.ts'
import { openApp, ui, viewAtRest } from './helpers.ts'

/*
 * A MOVIE OF A RUN, MADE ON THE MOVIE CARD: on a drawing whose work runs and that has no story, the card's main
 * button films the run on the stage in one press. The card then says the movie and plays it: the interface goes
 * away, the camera turns round the drawing, Escape gives the interface and the view back. At 1280 x 800: in the
 * advanced UI by real keys alone (the view from the list of commands, then the key that presses the button the
 * keyboard is on), in the simple UI by a real pointer. The words are read from their file.
 */

test.use({ viewport: { width: 1280, height: 800 } })

/** An example whose work runs and that has no story: what runs is the scenario every drawing has, which nobody told. */
const EXAMPLE = 'sample=line-to-finish&mode=3d'
/** The name of that scenario, as the strip shows it. */
const RUNS = 'A working day'

/** As much of the view's handle on the page as the case reads. */
interface MovieHandle {
  inHand: () => { name: string; plays: Record<string, unknown> } | null
}

const card = (page: Page) => page.locator('.movie-card')
const line = (page: Page) => card(page).locator('.movie-card__line')
const buttons = (page: Page) => card(page).getByRole('button')
const button = (page: Page, name: string) => card(page).getByRole('button', { name, exact: true })
const movies = (page: Page) => page.evaluate(() => (window.__app.useDoc.getState().doc.factory?.movies ?? []).length)
const inHand = (page: Page) => page.evaluate(() => (window.__app as unknown as { movie: MovieHandle }).movie.inHand())
/** Where the camera stands, to a whole unit of the drawing. */
const cameraPlace = (page: Page) => page.evaluate(() => JSON.stringify(window.__app.bridge.camera?.getPose().position.map((one: number) => Math.round(one))))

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
  test(`on a drawing with a run and no story the Movie card makes a movie of the run in one press, says it and plays it with a turning camera; one Undo takes the movie away (${shell.name})`, async ({ page }) => {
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
    await expect(buttons(page)).toHaveText([PLAY, ADD_VIEW])
    await expect(button(page, EXPORT)).toHaveCount(0)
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
    await expect(buttons(page)).toHaveText([PLAY, ADD_VIEW])

    // One Undo: no movie, and the card of the beginning.
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => movies(page)).toBe(0)
    await expect(line(page)).toHaveText(NO_MOVIE)
    await expect(buttons(page)).toHaveText([MAKE_RUN_MOVIE, GO_TO_STORY])
    expect(errors).toEqual([])
  })
}
