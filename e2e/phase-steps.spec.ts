import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'
import { win } from './phasesWindow.ts'

/**
 * The two buttons that step to the phase before and to the phase after, in every form in which phases show: the
 * window with the names side by side, the window with one name and its place, and the chip that stays while the
 * window is put away. Each takes a press in a room of 32 by 32 px at the least at the usual size of text, larger
 * at a larger text, and KEEPS ITS BOX TO THE PIXEL through every step from the first phase to the last and back,
 * whatever the length of the name in hand: the pointer rests at one place and every press there is one step. By a
 * real pointer; every box is read from the page once the view rests.
 */

const EXAMPLE = 'sample=ticket-in-three-phases&mode=2d&view=phases'
const INTERFACES = [
  ['the classic UI', ''],
  ['the simple UI', '&shell=lean'],
] as const
const SIZES = [
  { width: 1280, height: 720 },
  { width: 1024, height: 700 },
] as const
/** The size of text, as the page keeps it, and the least side of a button's box at it, in px. */
const TEXTS = [
  { step: '100', least: 32 },
  { step: '150', least: 48 },
] as const
const TEXT_KEY = 'superglass.textSize'

/** Three names of unlike lengths, the shortest first and the longest in the middle. */
const THREE = ['Now', 'A pilot with two teams of the company', 'Scale']
/** Twelve: more than a window has room for side by side in most windows, so one name stands with its place. */
const TWELVE = [...THREE, 'Every team', 'Q1', 'The second region comes in', 'Later', 'Wider', 'One more office', 'Ninth', 'The old servers are gone', 'End']

const chip = (page: Page) => page.getByTestId('phases-chip')

/** The drawing's phases named anew: the first three keep their things, the rest are added after them. */
async function named(page: Page, names: readonly string[]): Promise<void> {
  await page.evaluate((all) => {
    const store = window.__app.useDoc.getState() as unknown as { doc: { phases: Array<{ id: string }> }; setPhases: (inputs: Array<{ id?: string; name: string }>) => unknown }
    const ids = store.doc.phases.map((phase) => phase.id)
    store.setPhases(all.map((name, at) => (ids[at] ? { id: ids[at], name } : { name })))
  }, names)
  await expect.poll(() => phaseNames(page)).toEqual(names)
  await viewAtRest(page)
}

const phaseNames = (page: Page) => page.evaluate(() => (window.__app.useDoc.getState().doc as unknown as { phases: Array<{ name: string }> }).phases.map((phase) => phase.name))
/** The place of the phase in hand among the phases, from 0. */
const inHand = (page: Page) =>
  page.evaluate(() => {
    const phases = (window.__app.useDoc.getState().doc as unknown as { phases: Array<{ id: string }> }).phases
    return phases.findIndex((phase) => phase.id === (window.__app.useUI.getState() as unknown as { phaseAt: string | null }).phaseAt)
  })

/** The first phase taken in hand. */
const toFirst = (page: Page) =>
  page.evaluate(() => {
    const first = (window.__app.useDoc.getState().doc as unknown as { phases: Array<{ id: string }> }).phases[0].id
    ;(window.__app.useUI.getState() as unknown as { showPhase: (id: string) => void }).showPhase(first)
  })

/** The boxes of the two buttons, the one before first, in whole and part pixels as the page lays them. */
const boxes = (within: Locator) =>
  within.locator('.ph-step').evaluateAll((steps) =>
    steps.map((step) => {
      const { x, y, width, height } = step.getBoundingClientRect()
      return { x, y, width, height, resting: step.hasAttribute('data-resting') }
    }),
  )

const FORMS: ReadonlyArray<{ form: string; names: readonly string[]; lay: (page: Page) => Promise<Locator> }> = [
  { form: 'the window with three names', names: THREE, lay: async (page) => win(page) },
  { form: 'the window with twelve names', names: TWELVE, lay: async (page) => win(page) },
  {
    form: 'the chip that stays while the window is away',
    names: THREE,
    lay: async (page) => {
      await win(page).getByRole('button', { name: 'Hide the phases’ window' }).click()
      await expect(chip(page)).toBeVisible()
      return chip(page)
    },
  },
]

for (const [ui, shell] of INTERFACES) {
  for (const size of SIZES) {
    for (const { step, least } of TEXTS) {
      for (const { form, names, lay } of FORMS) {
        test(`in ${ui} at ${size.width} x ${size.height}, text at ${step} %, ${form}: both step buttons take a press in ${least} by ${least} px at the least, stand apart, and keep their boxes to the pixel from the first phase to the last and back, the pointer at rest`, async ({ page }) => {
          await page.setViewportSize(size)
          await page.addInitScript(({ key, kept }) => window.localStorage.setItem(key, JSON.stringify({ step: kept })), { key: TEXT_KEY, kept: step })
          const errors = await openApp(page, `${EXAMPLE}${shell}`)
          await named(page, names)
          const within = await lay(page)
          await within.locator('.ph-step').first().waitFor()
          await toFirst(page)
          await expect.poll(() => inHand(page)).toBe(0)
          await viewAtRest(page)

          const first = await boxes(within)
          expect(first, 'the two buttons').toHaveLength(2)
          const [back, next] = first
          for (const [name, box] of [['the phase before', back], ['the phase after', next]] as const) {
            expect(box.width, `${name}: the width of its box, px`).toBeGreaterThanOrEqual(least)
            expect(box.height, `${name}: the height of its box, px`).toBeGreaterThanOrEqual(least)
          }
          expect(next.x - (back.x + back.width), 'the room between the two, px').toBeGreaterThanOrEqual(8)
          expect(back.resting, 'at the first phase the button to the phase before rests').toBe(true)
          expect(next.resting, 'at the first phase the button to the phase after does not rest').toBe(false)

          // The pointer comes to each button once and stays there: every press is one step, and no box moves.
          const last = names.length - 1
          const walk = async (button: { x: number; y: number; width: number; height: number }, by: 1 | -1): Promise<void> => {
            await page.mouse.move(button.x + button.width / 2, button.y + button.height / 2)
            for (let at = by === 1 ? 1 : last - 1; at >= 0 && at <= last; at += by) {
              await page.mouse.down()
              await page.mouse.up()
              await expect.poll(() => inHand(page), `press ${by === 1 ? at : last - at} on ${by === 1 ? 'the phase after' : 'the phase before'}: the phase in hand`).toBe(at)
              await viewAtRest(page)
              const now = await boxes(within)
              expect(now.map(({ x, y, width, height }) => ({ x, y, width, height })), `with “${names[at]}” in hand: the boxes of the two buttons`).toEqual(first.map(({ x, y, width, height }) => ({ x, y, width, height })))
              expect(now.map((box) => box.resting), `with “${names[at]}” in hand: which of the two rests`).toEqual([at === 0, at === last])
            }
          }
          await walk(next, 1)
          await walk(back, -1)
          expect(errors).toEqual([])
        })
      }
    }
  }
}
