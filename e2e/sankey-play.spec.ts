import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, settled, viewAtRest } from './helpers.ts'

/**
 * A Sankey in a run, as a person plays it. No command makes a Sankey yet, so the case lays one into the store of
 * the page with the helpers of the unit rows, which the development server serves as it serves the app: the
 * budget (80 and 20 come in, six amounts go out), counted in TWh, with a seed of its own and at four times the
 * speed, so that a round takes five seconds.
 * Held: the row of words above the bar stands only while the Sankey plays and says what a dot stands for and how
 * long a round takes; after one round the dots that rode into each end bar stand by its amount; Pause holds
 * every dot where it is; Stop clears them and the words. And at the largest text the words, with the longest
 * unit that a Sankey takes, lie whole in their block and the block in the window.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const HELPERS = ['/src/geometry/testing/sankeys.ts', '/src/model/testing/sankeys.ts', '/src/model/sankey.ts']

/** What goes out of the budget, by the bar it ends at. */
const ENDS: Record<string, number> = { Rent: 30, Food: 10, Travel: 15, Savings: 25, Fun: 15, Spending: 5 }
const TOTAL = 100

const SPEED = 4
const SEED = 7
/** The seconds of the run in which every band sends its whole amount once (src/model/sankeyStyle.ts). */
const ROUND = 20

/**
 * How far the share of the dots at an end bar may stand from the share of its amount. A round of the budget is
 * about a thousand dots, each choosing its end bar by chance: the share of the largest (three tenths) then
 * wanders by 0.015, and the row holds more than three times that.
 */
const MARGIN = 0.05

async function layBudget(page: Page, background: string, unit = 'TWh'): Promise<void> {
  await page.evaluate(
    async ({ paths, background, unit, speed, seed }) => {
      const [{ settledInto }, { budget }, { patchedSankey, withSankey }] = await Promise.all(paths.map((path) => import(path)))
      const { useDoc, bridge } = window.__app
      const laid = settledInto(budget())
      const doc = withSankey(laid, patchedSankey(laid, 'sk1', { unit }))
      doc.settings.background = background
      doc.settings.sim = { ...doc.settings.sim, speed, seed }
      useDoc.getState().setDocument(doc)
      bridge.camera?.fit('all', { animate: false })
    },
    { paths: HELPERS, background, unit, speed: SPEED, seed: SEED },
  )
  await viewAtRest(page)
  await settled(page)
}

interface Dot {
  id: number
  edgeId: string
  t: number
}

/** The dots on the bands right now, each with the band it rides and how far along it is. */
const dotsNow = (page: Page): Promise<Dot[]> =>
  page.evaluate(() => (window.__app.sim.flowEngine.packets as Dot[]).map(({ id, edgeId, t }) => ({ id, edgeId, t })))

const runClock = (page: Page): Promise<number> => page.evaluate(() => window.__app.sim.flowEngine.stats.time as number)

const says = (page: Page) => page.getByTestId('flow-says')

/** A button of the data flow's bar, by its name. */
const inBar = (page: Page, name: string | RegExp) => page.getByTestId('flow-bar').getByRole('button', { name })

for (const [canvas, background] of [
  ['dark', '#0f2440'],
  ['light', '#f3f5f9'],
] as const) {
  test(`a Sankey plays by its amounts and the bar says what a dot stands for, on a ${canvas} canvas`, async ({ page }, testInfo) => {
    const errors = await openApp(page, 'app=basic&sample=tiny&mode=2d')
    await layBudget(page, background)
    await expect(says(page)).toHaveCount(0)

    await inBar(page, 'Play data flow').click()
    await expect(says(page)).toHaveText(/^One dot is (0\.\d+|\d+) TWh\. A round takes 5 s\.$/)
    const dot = Number(/One dot is (\S+) TWh/.exec((await says(page).textContent()) ?? '')![1])

    // Every dot that rides a band into an end bar is counted once, by its own number, until a round is over.
    const rode = await page.waitForFunction(
      ({ ends, round }) => {
        const { useDoc, sim } = window.__app
        const { doc } = useDoc.getState()
        const seen = ((window as unknown as { rode?: Record<string, number[]> }).rode ??= {})
        for (const { id, edgeId } of sim.flowEngine.packets as Array<{ id: number; edgeId: string }>) {
          const end = doc.edges[edgeId]?.target.nodeId
          if (end === undefined || !ends.includes(end)) continue
          const ids = (seen[end] ??= [])
          if (!ids.includes(id)) ids.push(id)
        }
        return sim.flowEngine.stats.time >= round ? Object.fromEntries(ends.map((end: string) => [end, seen[end]?.length ?? 0])) : null
      },
      { ends: Object.keys(ENDS), round: ROUND },
      { timeout: 60_000 },
    )
    const counts = (await rode.jsonValue()) as Record<string, number>
    const all = Object.values(counts).reduce((sum, count) => sum + count, 0)
    // A round sends the whole budget once, in dots of the amount that the words say: less what is still on its way to the middle bar.
    expect(all).toBeGreaterThan((TOTAL / dot) * 0.7)
    expect(all).toBeLessThan((TOTAL / dot) * 1.3)
    for (const [end, amount] of Object.entries(ENDS)) expect(Math.abs(counts[end] / all - amount / TOTAL), `${end}: ${counts[end]} of ${all}`).toBeLessThan(MARGIN)

    await page.screenshot({ path: testInfo.outputPath(`sankey-plays-${canvas}.png`) })

    await inBar(page, 'Pause data flow').click()
    const held = await dotsNow(page)
    const clock = await runClock(page)
    expect(held.length).toBeGreaterThan(10)
    // Ten frames later no dot has moved, none has come and none has gone, and the clock of the run stands.
    for (let frame = 0; frame < 5; frame += 1) await settled(page)
    expect(await dotsNow(page)).toEqual(held)
    expect(await runClock(page)).toBe(clock)
    await expect(says(page)).toHaveText(/^One dot is /)

    await inBar(page, /^Stop and reset data flow/).click()
    await expect.poll(() => dotsNow(page)).toEqual([])
    expect(await runClock(page)).toBe(0)
    await expect(says(page)).toHaveCount(0)
    expect(errors).toEqual([])
  })
}

test('the words of a Sankey lie whole in their block at the largest text, with the longest unit', async ({ page }) => {
  const errors = await openApp(page, 'app=basic&sample=tiny&mode=2d')
  const textSize = () => page.evaluate(() => document.documentElement.getAttribute('data-text-size') ?? '100')
  // The command of the larger text, until the text grows no more: six steps are more than the list has.
  for (let press = 0, was = ''; press < 6 && was !== (await textSize()); press += 1) {
    was = await textSize()
    await page.evaluate(() => window.__app.runCommand('settings.textLarger'))
  }
  expect(Number(await textSize())).toBeGreaterThan(100)
  // Twelve letters: the most that a unit has.
  await layBudget(page, '#0f2440', 'kWh a person')
  await inBar(page, 'Play data flow').click()
  await expect(says(page)).toHaveText(/^One dot is \S+ kWh a person\. A round takes 5 s\.$/)
  const boxes = await page.evaluate(() => {
    const row = document.querySelector<HTMLElement>('[data-testid="flow-says"]')!
    const box = (el: Element) => (({ left, right, top, bottom }) => ({ left, right, top, bottom }))(el.getBoundingClientRect())
    return { row: box(row), block: box(row.closest('[data-testid="flow-marks"]')!), cut: row.scrollWidth > row.clientWidth, wide: window.innerWidth }
  })
  expect(boxes.cut).toBe(false)
  expect(boxes.row.left).toBeGreaterThanOrEqual(boxes.block.left)
  expect(boxes.row.right).toBeLessThanOrEqual(boxes.block.right)
  expect(boxes.row.top).toBeGreaterThanOrEqual(boxes.block.top)
  expect(boxes.row.bottom).toBeLessThanOrEqual(boxes.block.bottom)
  expect(boxes.block.left).toBeGreaterThanOrEqual(0)
  expect(boxes.block.right).toBeLessThanOrEqual(boxes.wide)
  await inBar(page, /^Stop and reset data flow/).click()
  expect(errors).toEqual([])
})
