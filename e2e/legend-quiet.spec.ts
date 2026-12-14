import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { homeLoopTravellers, openApp, settled, viewAtRest } from './helpers.ts'
import { PLAY_KEY } from './keys.ts'

/**
 * Basic's data flow with some colours shown alone, on "Two starting points and a loop": Orders sends to Pack and
 * on to Ship, Returns sends to Inspect and on to Restock, and a loop goes from Pack to Inspect. A shape flashes
 * and wears the ring of work only for dots that are shown, and the arrowheads on the loop stand still unless the
 * line Loops of the list above the play bar is shown too. What a shape drew is read from the scene in every
 * frame: how far it swelled and whether its ring of work was drawn.
 */

const QUERY = 'app=basic&sample=loops-two-flows&mode=2d'
const NOT_SHOWN = /, \d+ in hidden colours, /
/** The shapes that only the data of Orders reaches, and the shapes that only the data of Returns reaches. */
const OF_ORDERS = ['n_pack', 'n_ship']
const OF_RETURNS = ['n_inspect', 'n_restock']

const block = (page: Page) => page.locator('[data-testid="flow-marks"]')
/** A line of a colour, found by its beginning. */
const line = (page: Page, name: string) => block(page).getByRole('button', { name: new RegExp(`^from ${name}\\b`) })
const loopsLine = (page: Page) => block(page).getByRole('button', { name: 'Loops', exact: true })
const showAll = (page: Page) => block(page).getByRole('button', { name: 'Show all', exact: true })
const readout = (page: Page) => page.locator('[data-testid="flow-readout"]')
const travellers = async (page: Page): Promise<number> => (await homeLoopTravellers(page)).count

/** What a shape drew since the watch began: the widest it was drawn, and in how many frames it wore the ring of work. */
interface Drew {
  widest: number
  ringed: number
}

/** Begins to note, in every frame from now on, what each of the four shapes draws. A watch that began before ends. */
const watchShapes = (page: Page) =>
  page.evaluate((shapes) => {
    interface Thing {
      name: string
      visible: boolean
      scale: { x: number }
      traverse(visit: (thing: Thing) => void): void
    }
    const kept = window as unknown as { shapesDrew?: Record<string, { widest: number; ringed: number }>; shapesWatch?: number }
    const drew = Object.fromEntries(shapes.map((id) => [id, { widest: 0, ringed: 0 }]))
    const mine = (kept.shapesWatch ?? 0) + 1
    kept.shapesDrew = drew
    kept.shapesWatch = mine
    const scene = window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): Thing | undefined }
    const frame = () => {
      if (kept.shapesWatch !== mine) return
      for (const id of shapes) {
        const body = scene.getObjectByName(`node:${id}`)
        if (!body) continue
        drew[id].widest = Math.max(drew[id].widest, body.scale.x)
        let ring = false
        body.traverse((thing) => {
          if (thing.name === 'node-work-ring' && thing.visible) ring = true
        })
        if (ring) drew[id].ringed++
      }
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  }, [...OF_ORDERS, ...OF_RETURNS])

const shapesDrew = (page: Page) => page.evaluate(() => (window as unknown as { shapesDrew: Record<string, Drew> }).shapesDrew)

/** How many dots each of the two last shapes has taken since the run began. */
const taken = (page: Page) => page.evaluate(() => ['n_ship', 'n_restock'].map((id) => window.__app.sim.flowEngine.handledBy(id) as number))

/** Watches the shapes afresh while the run plays on, until two more dots of each colour have reached the last shape of their row. */
async function watchedOn(page: Page): Promise<Record<string, Drew>> {
  await settled(page)
  await watchShapes(page)
  const before = await taken(page)
  await page.waitForFunction(
    (were) => ['n_ship', 'n_restock'].every((id, at) => (window.__app.sim.flowEngine.handledBy(id) as number) >= were[at] + 2),
    before,
    { timeout: 60_000, polling: 'raf' },
  )
  await settled(page)
  return shapesDrew(page)
}

/**
 * What the scene wrote for its dots, read in every frame until it has stood still for ten of them: how many, and
 * in how many colours. A wait for a state, not for a time.
 */
async function dotsDrawn(page: Page): Promise<{ count: number; colours: number }> {
  await page.evaluate(() => {
    const kept = window as unknown as { drawnBefore?: string; drawnSame?: number }
    kept.drawnBefore = undefined
    kept.drawnSame = 0
  })
  const seen = await page.waitForFunction(
    () => {
      const kept = window as unknown as { drawnBefore?: string; drawnSame?: number }
      interface Dots {
        isInstancedMesh?: boolean
        count: number
        instanceColor?: { array: ArrayLike<number> } | null
        geometry?: { getAttribute: (name: string) => unknown }
      }
      let dots: Dots | null = null
      window.__app.bridge.root!.scene.traverse((thing: unknown) => {
        const one = thing as Dots
        if (one.isInstancedMesh && one.instanceColor && one.geometry?.getAttribute('opacity')) dots = one
      })
      const mesh = dots as Dots | null
      if (!mesh) return null
      const found = new Set<string>()
      for (let i = 0; i < mesh.count; i++) found.add([0, 1, 2].map((part) => mesh.instanceColor!.array[i * 3 + part].toFixed(3)).join(' '))
      const now = JSON.stringify({ count: mesh.count, colours: found.size })
      kept.drawnSame = now === kept.drawnBefore ? (kept.drawnSame ?? 0) + 1 : 0
      kept.drawnBefore = now
      return kept.drawnSame >= 10 ? now : null
    },
    null,
    { timeout: 30_000, polling: 'raf' },
  )
  return JSON.parse((await seen.jsonValue()) as string) as { count: number; colours: number }
}

for (const [ui, shell] of [
  ['the advanced UI', ''],
  ['the simple UI', '&shell=lean'],
] as const) {
  test(`with one colour of the data flow shown alone no shape flashes for a hidden dot and the loops stand still; with the line Loops added the loops go round; Show all brings everything back (${ui})`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    const errors = await openApp(page, `${QUERY}${shell}`)
    await viewAtRest(page)
    await expect(block(page)).toHaveCount(0)
    await watchShapes(page)
    await settled(page)
    const rest = (await shapesDrew(page)).n_pack.widest
    for (const drew of Object.values(await shapesDrew(page))) expect(drew).toEqual({ widest: rest, ringed: 0 })

    // Played: dots of both colours are on the way, the arrowheads go round the loop, and the last shape of each row has flashed.
    await page.keyboard.press(PLAY_KEY)
    await page.waitForFunction(
      () => {
        const on = new Set((window.__app.sim.flowEngine.packets as Array<{ edgeId: string }>).map((dot) => dot.edgeId))
        return on.has('e_ship') && on.has('e_restock')
      },
      null,
      { timeout: 60_000, polling: 'raf' },
    )
    await expect.poll(() => travellers(page)).toBeGreaterThan(0)
    await expect(block(page).getByRole('button')).toHaveText([/^from Orders\b/, /^from Returns\b/, 'Loops'])
    await expect(loopsLine(page)).toHaveAttribute('aria-pressed', 'false')
    const whole = await watchedOn(page)
    for (const id of [...OF_ORDERS, ...OF_RETURNS]) expect(whole[id].widest, `${id} flashes while every colour is shown`).toBeGreaterThan(rest)
    expect(whole.n_inspect.ringed).toBeGreaterThan(0)

    // Orders alone: the line Loops is grey, no arrowhead travels, and while the run plays on for both colours the
    // shapes that only the data of Returns reaches lie still.
    await line(page, 'Orders').click()
    await expect(line(page, 'Orders')).toHaveAttribute('aria-pressed', 'true')
    await expect(loopsLine(page)).toHaveAttribute('aria-pressed', 'false')
    await expect(loopsLine(page)).toHaveClass(/is-grey/)
    await expect.poll(() => travellers(page)).toBe(0)
    const alone = await watchedOn(page)
    for (const id of OF_RETURNS) expect(alone[id], `${id} lies still while its data is hidden`).toEqual({ widest: rest, ringed: 0 })
    for (const id of OF_ORDERS) expect(alone[id].widest, `${id} flashes for the data that is shown`).toBeGreaterThan(rest)
    expect(alone.n_pack.ringed).toBeGreaterThan(0)
    expect(await travellers(page)).toBe(0)
    await expect(readout(page)).toHaveText(NOT_SHOWN)

    // Shift+click on Loops adds the loops: both lines are pressed, the arrowheads go round, the hidden shapes still lie still.
    await loopsLine(page).click({ modifiers: ['Shift'] })
    await expect(loopsLine(page)).toHaveAttribute('aria-pressed', 'true')
    await expect(line(page, 'Orders')).toHaveAttribute('aria-pressed', 'true')
    await expect(line(page, 'Returns')).toHaveAttribute('aria-pressed', 'false')
    await expect.poll(() => travellers(page)).toBeGreaterThan(0)
    const withLoops = await watchedOn(page)
    for (const id of OF_RETURNS) expect(withLoops[id], `${id} lies still while its data is hidden`).toEqual({ widest: rest, ringed: 0 })
    expect(await travellers(page)).toBeGreaterThan(0)

    // "Show all": no line is pressed, every shape flashes again and the arrowheads travel; paused, dots of both colours are drawn.
    await showAll(page).click()
    await expect(showAll(page)).toHaveCount(0)
    await expect(block(page).locator('button[aria-pressed="true"]')).toHaveCount(0)
    const again = await watchedOn(page)
    for (const id of [...OF_ORDERS, ...OF_RETURNS]) expect(again[id].widest, `${id} flashes again`).toBeGreaterThan(rest)
    expect(again.n_inspect.ringed).toBeGreaterThan(0)
    expect(await travellers(page)).toBeGreaterThan(0)
    await page.waitForFunction(
      () => {
        const on = new Set((window.__app.sim.flowEngine.packets as Array<{ edgeId: string }>).map((dot) => dot.edgeId))
        return on.has('e_ship') && on.has('e_restock')
      },
      null,
      { timeout: 60_000, polling: 'raf' },
    )
    await page.keyboard.press(PLAY_KEY)
    await expect.poll(() => page.evaluate(() => window.__app.sim.useSim.getState().playing as boolean)).toBe(false)
    const dots = await dotsDrawn(page)
    expect(dots.colours).toBe(2)
    expect(dots.count).toBe(await page.evaluate(() => (window.__app.sim.flowEngine.packets as unknown[]).length))
    expect(errors).toEqual([])
  })
}
