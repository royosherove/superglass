import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { MAKE_MOVIE } from '../src/ui/factory/movie/buttons.ts'
import { openApp, ui, viewAtRest } from './helpers.ts'
import { PLAY_KEY } from './keys.ts'

/*
 * A MOVIE SHOWN TO A ROOM: "Present" in the Movie view, with a movie in hand, shows the film of that movie with
 * the movie's own camera. The key of Play plays and pauses, the right arrow goes a step on and the camera
 * arrives at the film's view of that step, the last picture stays at the film's end, and Escape gives back the
 * view, the view mode and the projection the person had. By real keys and a real pointer. A browser under test
 * may refuse the whole screen: presenting then goes on in the window, and nothing here waits for the screen.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const PRESENT = '.chrome-top button[data-command="factory.present"]'

/** As much of the view's handle on the page as the case reads. */
interface MovieHandle {
  inHand: () => unknown
  lasts: () => number | null
  seconds: () => number | null
  cameraAt: (second: number) => { position: number[] } | null
  playing: () => boolean
}

const presenting = (page: Page) => ui<boolean>(page, 'presenting')
const beat = (page: Page) => page.evaluate(() => window.__app.factory.useRun.getState().beat)
const playing = (page: Page) => page.evaluate(() => (window.__app as unknown as { movie: MovieHandle }).movie.playing())
/** How much of the film is left, in seconds. */
const left = (page: Page) =>
  page.evaluate(() => {
    const { movie } = window.__app as unknown as { movie: MovieHandle }
    return (movie.lasts() ?? Infinity) - (movie.seconds() ?? 0)
  })
/** How far the camera stands from where the film has it at the second the page is at, in units of the drawing. */
const offTheFilm = (page: Page) =>
  page.evaluate(() => {
    const { movie, bridge } = window.__app as unknown as { movie: MovieHandle; bridge: { camera: { getPose: () => { position: number[] } } | null } }
    const second = movie.seconds()
    const film = second === null ? null : movie.cameraAt(second)
    const pose = bridge.camera?.getPose()
    if (!film || !pose) return Infinity
    return Math.hypot(pose.position[0] - film.position[0], pose.position[1] - film.position[1], pose.position[2] - film.position[2])
  })
/** The view a person has: where the camera stands, the view mode and the projection. */
const view = (page: Page) =>
  page.evaluate(() => {
    const { bridge, useUI } = window.__app
    const pose = bridge.camera?.getPose()
    const { viewMode, projection } = useUI.getState()
    return { position: (pose?.position ?? []).map((n: number) => Math.round(n * 100) / 100), viewMode, projection }
  })

test('Present in the Movie view shows the film of the movie in hand: Play plays and pauses, an arrow steps with the film\'s camera, the last picture stays, Escape gives the view back', async ({ page }) => {
  const errors = await openApp(page, 'sample=ticket-to-pull-request&view=movie&mode=3d')
  await viewAtRest(page)
  await page.locator('.movie-card').getByRole('button', { name: MAKE_MOVIE, exact: true }).click()
  await expect.poll(() => page.evaluate(() => (window.__app as unknown as { movie: MovieHandle }).movie.inHand() !== null)).toBe(true)
  await viewAtRest(page)
  const before = await view(page)

  await page.locator(PRESENT).click()
  await expect.poll(() => presenting(page)).toBe(true)
  // The camera is the film's, and nothing plays by itself.
  await expect.poll(() => offTheFilm(page)).toBeLessThan(0.01)
  expect(await playing(page)).toBe(false)

  await page.keyboard.press(PLAY_KEY)
  await expect.poll(() => playing(page)).toBe(true)
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(() => playing(page)).toBe(false)

  // A step on: the playhead goes there and the camera arrives at the film's view of it.
  const from = await beat(page)
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => beat(page)).toBe(from + 1)
  await expect.poll(() => offTheFilm(page), { timeout: 15_000 }).toBeLessThan(0.01)
  expect(await presenting(page)).toBe(true)

  // To the last step by steps, and Play there: the film runs out and its last picture stays.
  const steps = await page.evaluate(() => window.__app.factory.useRun.getState().beats)
  for (let at = from + 1; at < steps - 1; at++) {
    await page.keyboard.press('ArrowRight')
    await expect.poll(() => beat(page)).toBe(at + 1)
  }
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(() => left(page), { timeout: 60_000 }).toBeLessThan(0.05)
  await expect.poll(() => playing(page)).toBe(false)
  await expect.poll(() => offTheFilm(page)).toBeLessThan(0.01)
  expect(await presenting(page)).toBe(true)
  expect(await ui<boolean>(page, 'showUI')).toBe(false)

  await page.keyboard.press('Escape')
  await expect.poll(() => presenting(page)).toBe(false)
  await expect.poll(() => ui<boolean>(page, 'showUI')).toBe(true)
  await expect.poll(() => view(page), { timeout: 15_000 }).toEqual(before)
  expect(errors).toEqual([])
})
