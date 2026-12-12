import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { BEAT_MS } from '../src/hoverFlow/pace.ts'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * Which way the connectors of a shape carry, shown in its card: while the card is up, a small dot crosses the
 * short line beside each neighbour whose connector carries. On "Agent platform 2027" in the flat view, by a
 * real pointer, at the size a presenter's window has. Every mark is read from the page: what the box of the
 * card's small map wears, what each of its lines wears, and what moves.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const SAMPLE = 'sample=agent-platform-2027&mode=2d'
/** The small map in the card that came to the pointer, and the one in the card that is open. */
const MAP = '.whatis .neighbours'
const OPEN_MAP = '.whatis-open__card .neighbours'

/** Where the middle of the shape with this name is on the page, in the flat view. */
const middleOf = (page: Page, name: string) =>
  page.evaluate((label) => {
    const { useDoc, bridge } = window.__app
    const node = Object.values(useDoc.getState().doc.nodes as Record<string, { label: string; position: { x: number; z: number } }>).find((shape) => shape.label.replace(/\s+/g, ' ') === label)
    if (!node) throw new Error(`No shape named ${label}`)
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const stage = bridge.root!.gl.domElement.getBoundingClientRect()
    const v = camera.position.clone().set(node.position.x, 0, node.position.z).project(camera)
    return { x: stage.left + ((v.x + 1) / 2) * stage.width, y: stage.top + ((1 - v.y) / 2) * stage.height }
  }, name)

/**
 * The hand brings the pointer to rest on a shape, and its card comes with its small map. The view rests first:
 * after a page has loaded, and after the pointer lay on a neighbour in a card, the view is still on its way,
 * and a place read then is where the shape stood.
 */
async function restOn(page: Page, name: string): Promise<void> {
  await viewAtRest(page)
  const at = await middleOf(page, name)
  await page.mouse.move(at.x - 50, at.y - 30)
  await page.mouse.move(at.x, at.y, { steps: 8 })
  await expect(page.locator(MAP)).toBeVisible()
}

/** The hand takes the pointer off the stage: the card goes, and nothing on the page shows a way. */
async function leave(page: Page): Promise<void> {
  await page.mouse.move(2, 2, { steps: 4 })
  await expect(page.locator('.whatis')).toBeHidden()
  await expect(page.locator('[data-flow]')).toHaveCount(0)
}

/**
 * Every line of a map, as the page has it at one moment: the neighbour it stands beside, the way it wears
 * ("still" for none), the time of one round of each of its motions that run, how far each is into its round,
 * and whether the sheet paints a mark on it.
 */
const linesOf = (page: Page, map: string) =>
  page.evaluate(
    ([selector, beat]) =>
      [...document.querySelectorAll(`${selector} .neighbours__stroke`)].map((line) => {
        const running = line.getAnimations().filter((motion) => motion.playState === 'running')
        return {
          beside: line.closest('li')?.querySelector('.neighbours__name, .neighbours__more')?.textContent ?? '',
          way: line.getAttribute('data-way') ?? 'still',
          rounds: running.map((motion) => Number(motion.effect?.getComputedTiming().duration)),
          into: running.map((motion) => Number(motion.currentTime) % (beat as number)),
          painted: getComputedStyle(line).backgroundImage !== 'none',
        }
      }),
    [map, BEAT_MS] as const,
  )

/** Each line of a map in one phrase: its way, and the rounds of its motions that run. */
const movingOf = async (page: Page, map: string) => (await linesOf(page, map)).map(({ way, rounds }) => `${way}: ${rounds.join(' ') || 'no motion'}`)

/** A line that carries one way has ONE motion that runs, a beat a round. */
const ONE_WAY = `one: ${BEAT_MS}`

const written = (page: Page) =>
  page.evaluate(() => {
    const { doc, past } = window.__app.useDoc.getState() as { doc: unknown; past: unknown[] }
    return { drawing: JSON.stringify(doc), undo: past.length }
  })

test('while the card of a shape is up a dot crosses the line beside each neighbour whose connector carries, once a beat, and nothing moves on the card of a shape that is only used', async ({ page }) => {
  await openApp(page, SAMPLE)
  const before = await written(page)

  await restOn(page, 'Lead agent')
  await expect(page.locator(MAP)).toHaveAttribute('data-flow', 'travel')
  // Every line that is drawn, the one of the row for the rest among them.
  await expect.poll(async () => [...new Set(await movingOf(page, MAP))]).toEqual([ONE_WAY])
  // The motions of one card began together: no line is more than a tenth of a beat ahead of another.
  const into = (await linesOf(page, MAP)).flatMap((line) => line.into)
  const apart = into.map((one) => Math.min(Math.abs(one - into[0]), BEAT_MS - Math.abs(one - into[0])))
  expect(Math.max(...apart)).toBeLessThan(BEAT_MS / 10)

  // Into the card and onto a neighbour: they run on.
  const tile = (await page.locator(`${MAP} .neighbours__tile`).first().boundingBox())!
  await page.mouse.move(tile.x + tile.width / 2, tile.y + tile.height / 2, { steps: 10 })
  await expect(page.locator(`${MAP} .neighbours__tile`).first()).toBeVisible()
  await expect(page.locator(MAP)).toHaveAttribute('data-flow', 'travel')
  await expect.poll(async () => [...new Set(await movingOf(page, MAP))]).toEqual([ONE_WAY])
  await leave(page)

  // A shape that is only used: its card comes with its map, and no line wears a way or moves.
  await restOn(page, 'Cloud computers')
  await expect(page.locator(`${MAP} .neighbours__stroke`).first()).toBeVisible()
  await expect.poll(async () => [...new Set(await movingOf(page, MAP))]).toEqual(['still: no motion'])
  await leave(page)

  // A line that moves beside a line that stays still: the last neighbour is only used.
  await restOn(page, 'Explain exceptions')
  await expect.poll(async () => (await linesOf(page, `${MAP} .neighbours__tiles[data-side='out']`)).map(({ beside, way, rounds }) => `${beside}: ${way}, ${rounds.length}`)).toEqual([
    'Reviewer approves: one, 1',
    'Inbox: one, 1',
    'LLM gateway: one, 1',
    'Cloud computers: still, 0',
  ])
  await leave(page)

  expect(await written(page)).toEqual(before)
})

test('no dot while a run plays and none in the open card; a still arrowhead where less motion is asked', async ({ page }) => {
  // Three pages are loaded anew, one for each step.
  test.slow()
  await test.step('while a run plays the card shows no way, and shows it once the run is paused', async () => {
    await openApp(page, `${SAMPLE}&view=simulate&play=1`)
    await restOn(page, 'Lead agent')
    const playing = await page.evaluate((map) => ({
      playing: window.__app.factory.useRun.getState().playing as boolean,
      flow: document.querySelector(map)?.getAttribute('data-flow') ?? null,
      motions: [...document.querySelectorAll('.neighbours__stroke')].flatMap((line) => line.getAnimations()).length,
    }), MAP)
    expect(playing).toEqual({ playing: true, flow: null, motions: 0 })

    await page.evaluate(() => window.__app.factory.useRun.getState().pause())
    await expect(page.locator(MAP)).toHaveAttribute('data-flow', 'travel')
  })

  await test.step('in the card that opens after a press on a neighbour nothing shows a way and nothing moves', async () => {
    await openApp(page, SAMPLE)
    await restOn(page, 'Lead agent')
    const tile = (await page.locator(`${MAP} button.neighbours__tile`).first().boundingBox())!
    await page.mouse.move(tile.x + tile.width / 2, tile.y + tile.height / 2, { steps: 6 })
    await page.mouse.down()
    await page.mouse.up()

    await expect(page.locator(OPEN_MAP)).toBeVisible()
    await expect(page.locator(`${OPEN_MAP} .neighbours__stroke`).first()).toBeVisible()
    await expect(page.locator('[data-flow]')).toHaveCount(0)
    await expect.poll(async () => [...new Set((await linesOf(page, OPEN_MAP)).map(({ rounds, painted }) => `${rounds.length} motions, ${painted ? 'a mark' : 'no mark'}`))]).toEqual(['0 motions, no mark'])
  })

  await test.step('where less motion is asked nothing travels: a line that carries paints a still mark, a line that is only used paints none', async () => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openApp(page, SAMPLE)
    await restOn(page, 'Explain exceptions')

    await expect(page.locator(MAP)).toHaveAttribute('data-flow', 'still')
    await expect.poll(async () => (await linesOf(page, `${MAP} .neighbours__tiles[data-side='out']`)).map(({ beside, way, rounds, painted }) => `${beside}: ${way}, ${rounds.length} motions, ${painted ? 'a mark' : 'no mark'}`)).toEqual([
      'Reviewer approves: one, 0 motions, a mark',
      'Inbox: one, 0 motions, a mark',
      'LLM gateway: one, 0 motions, a mark',
      'Cloud computers: still, 0 motions, no mark',
    ])
  })
})
