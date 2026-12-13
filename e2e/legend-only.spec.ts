import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { PLAY_KEY, pressChord, tellPlatform } from './keys.ts'
import type { Platform } from './keys.ts'

/**
 * Basic's data flow: while it plays, a line of the list of colours above the play bar is a button that shows the
 * dots of its colour alone, in "A bike share in three levels". What the stage draws is read from what the scene
 * wrote for its dots, while the run is paused and once it stands still.
 */

/** The first two colours that starting shapes give their data by themselves on a dark canvas (`AUTO_ON_DARK`, src/workMark/auto.ts). */
const [VIOLET, ORANGE_RED] = ['#9178ff', '#ff4b00']
const QUERY = 'app=basic&sample=c4-three-levels&mode=2d'
const NOT_SHOWN = /, (\d+) in hidden colours, /

/** What the scene wrote: how many dots, and the colours they are drawn in (as the scene writes a colour, three numbers). */
interface Drawn {
  count: number
  colours: string[]
}

const block = (page: Page) => page.locator('[data-testid="flow-marks"]')
/** A line of the list, found by its beginning. */
const line = (page: Page, name: string) => block(page).getByRole('button', { name: new RegExp(`^from ${name}\\b`) })
const showAll = (page: Page) => block(page).getByRole('button', { name: 'Show all', exact: true })
const readout = (page: Page) => page.locator('[data-testid="flow-readout"]')
const playing = (page: Page) => page.evaluate(() => window.__app.sim.useSim.getState().playing as boolean)
const chordOf = (page: Page, command: string) =>
  page.evaluate((id) => (window.__app.allCommands() as Array<{ id: string; keys?: string[] }>).find((one) => one.id === id)!.keys![0], command)
const idOf = (page: Page, name: string) =>
  page.evaluate((first) => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((node) => node.label.split('\n')[0] === first)!.id, name)

/** The engine's dots on the connectors, counted by the colour each carries from where it started. */
const carried = (page: Page) =>
  page.evaluate(() => {
    const by: Record<string, number> = {}
    for (const dot of window.__app.sim.flowEngine.packets as Array<{ mark?: string | null; auto?: string | null }>) {
      const colour = dot.mark ?? dot.auto ?? 'none'
      by[colour] = (by[colour] ?? 0) + 1
    }
    return by
  })

/**
 * What the scene wrote for its dots, read in every frame until it has stood still for ten of them and, where
 * `wanted` says so, is drawn in exactly so many colours: a wait for a state, not for a time.
 */
async function drawn(page: Page, wanted?: number): Promise<Drawn> {
  await page.evaluate(() => {
    const kept = window as unknown as { drawnBefore?: string; drawnSame?: number }
    kept.drawnBefore = undefined
    kept.drawnSame = 0
  })
  const seen = await page.waitForFunction(
    (colours) => {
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
      const now = JSON.stringify({ count: mesh.count, colours: [...found].sort() })
      kept.drawnSame = now === kept.drawnBefore ? (kept.drawnSame ?? 0) + 1 : 0
      kept.drawnBefore = now
      return kept.drawnSame >= 10 && (colours === null || found.size === colours) ? now : null
    },
    wanted ?? null,
    { timeout: 30_000, polling: 'raf' },
  )
  return JSON.parse((await seen.jsonValue()) as string) as Drawn
}

/** Reaches a line by Tab: the keyboard is put on the first line of the list, steps back out of the list and walks in again. */
async function tabTo(page: Page, target: ReturnType<typeof line>): Promise<void> {
  await block(page).getByRole('button').first().focus()
  await page.keyboard.press('Shift+Tab')
  for (let i = 0; i < 5 && !(await target.evaluate((button) => button === document.activeElement)); i++) await page.keyboard.press('Tab')
  await expect(target).toBeFocused()
}

/** Plays until dots of each colour are on the connectors that were not there before, then pauses: the run is held still. */
async function playedOn(page: Page, colours: readonly string[]): Promise<void> {
  if (!(await playing(page))) await page.keyboard.press(PLAY_KEY)
  await expect.poll(() => playing(page)).toBe(true)
  await page.waitForFunction(
    (wanted) => {
      const kept = window as unknown as { newestDot?: number }
      const dots = window.__app.sim.flowEngine.packets as Array<{ id: number; mark?: string | null; auto?: string | null }>
      kept.newestDot ??= Math.max(0, ...dots.map((dot) => dot.id))
      return wanted.every((colour) => dots.filter((dot) => dot.id > kept.newestDot! && (dot.mark ?? dot.auto) === colour).length >= 2)
    },
    colours,
    { timeout: 60_000, polling: 'raf' },
  )
  await page.evaluate(() => void ((window as unknown as { newestDot?: number }).newestDot = undefined))
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(() => playing(page)).toBe(false)
}

/** The colour that the scene writes for the dots of each line, read once with every colour shown: a dot is written in the engine's order. */
async function writtenFor(page: Page): Promise<Record<string, string>> {
  await drawn(page, 2)
  return page.evaluate(() => {
    const dots = window.__app.sim.flowEngine.packets as Array<{ mark?: string | null; auto?: string | null }>
    interface Dots {
      isInstancedMesh?: boolean
      count: number
      instanceColor?: { array: ArrayLike<number> } | null
      geometry?: { getAttribute: (name: string) => unknown }
    }
    let found: Dots | null = null
    window.__app.bridge.root!.scene.traverse((thing: unknown) => {
      const one = thing as Dots
      if (one.isInstancedMesh && one.instanceColor && one.geometry?.getAttribute('opacity')) found = one
    })
    const mesh = found as Dots | null
    if (!mesh || mesh.count !== dots.length) throw new Error(`the scene wrote ${mesh?.count} dots and the engine has ${dots.length}`)
    const written: Record<string, string> = {}
    dots.forEach((dot, i) => (written[dot.mark ?? dot.auto ?? 'none'] = [0, 1, 2].map((part) => mesh.instanceColor!.array[i * 3 + part].toFixed(3)).join(' ')))
    return written
  })
}

/** One colour alone on the stage: its line pressed, the other grey, "Show all" there, the dots and the line of numbers. */
async function expectAlone(page: Page, shown: string, grey: string, colour: string, written: Record<string, string>): Promise<void> {
  await expect(line(page, shown)).toHaveAttribute('aria-pressed', 'true')
  await expect(line(page, grey)).toHaveAttribute('aria-pressed', 'false')
  await expect(line(page, grey)).toHaveClass(/is-grey/)
  await expect(line(page, shown)).not.toHaveClass(/is-grey/)
  const dots = await carried(page)
  const stage = await drawn(page, 1)
  expect(stage, `the dots of ${shown} alone`).toEqual({ count: dots[colour], colours: [written[colour]] })
}

for (const [ui, shell] of [
  ['the advanced UI', ''],
  ['the simple UI', '&shell=lean'],
] as const) {
  test(`in Basic a click on a line of the list of colours shows the dots of that colour alone, a second click or Show all shows every colour, and the run goes on for all (${ui})`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    const errors = await openApp(page, `${QUERY}${shell}`)
    await viewAtRest(page)
    const undoSteps = () => page.evaluate(() => window.__app.useDoc.getState().past.length)
    const browserKeys = () => page.evaluate(() => Object.keys(window.localStorage).sort())
    const [steps, kept] = [await undoSteps(), await browserKeys()]

    // At rest the list is not there; played and paused, each line is a button and none is pressed.
    await expect(block(page)).toHaveCount(0)
    await playedOn(page, [VIOLET, ORANGE_RED])
    await expect(block(page).getByRole('button')).toHaveText([/^from Rider\b/, /^from Mechanic\b/])
    await expect(line(page, 'Rider')).toHaveAttribute('aria-pressed', 'false')
    await expect(line(page, 'Mechanic')).toHaveAttribute('aria-pressed', 'false')
    const written = await writtenFor(page)
    expect(Object.keys(written).sort()).toEqual([VIOLET, ORANGE_RED].sort())
    const whole = await readout(page).innerText()
    expect(whole).toMatch(/^Paused with \d+ on the way, \d+ delivered$/)
    const all = (await drawn(page, 2)).count

    // A click on the line of Rider: Rider alone, and the line of numbers says how many dots are not shown.
    // The line stands where it stood: a second click without a move of the pointer is on it again.
    const stood = await line(page, 'Rider').boundingBox()
    await line(page, 'Rider').click()
    await expectAlone(page, 'Rider', 'Mechanic', VIOLET, written)
    await expect(showAll(page)).toBeVisible()
    expect(await line(page, 'Rider').boundingBox()).toEqual(stood)
    await expect(readout(page)).toHaveText(NOT_SHOWN)
    expect(Number(NOT_SHOWN.exec(await readout(page).innerText())![1])).toBe((await carried(page))[ORANGE_RED])

    // A click on the line of Mechanic moves the choice there; a second click on it shows every colour again.
    await line(page, 'Mechanic').click()
    await expectAlone(page, 'Mechanic', 'Rider', ORANGE_RED, written)
    await line(page, 'Mechanic').click()
    await expect(showAll(page)).toHaveCount(0)
    await expect(line(page, 'Mechanic')).toHaveAttribute('aria-pressed', 'false')
    expect((await drawn(page, 2)).count).toBe(all)
    await expect(readout(page)).toHaveText(whole)

    // The run goes on for every colour while one is shown: new dots of both arrive, and the stage draws Rider's alone.
    // A line that the pointer pressed gives the keyboard back, and Space then plays.
    await line(page, 'Rider').click()
    await expect(line(page, 'Rider')).not.toBeFocused()
    await playedOn(page, [VIOLET, ORANGE_RED])
    await expectAlone(page, 'Rider', 'Mechanic', VIOLET, written)

    // "Show all" by the keyboard: Tab to it, Space presses it and plays nothing; the keyboard is on the first line.
    await tabTo(page, showAll(page))
    await page.keyboard.press('Space')
    await expect(showAll(page)).toHaveCount(0)
    expect(await playing(page)).toBe(false)
    await expect(line(page, 'Rider')).toBeFocused()
    await expect(line(page, 'Rider')).toHaveAttribute('aria-pressed', 'false')
    expect((await drawn(page, 2)).colours).toHaveLength(2)

    // Stop ends the choice: the next Play shows every colour.
    await line(page, 'Mechanic').click()
    await expect(showAll(page)).toBeVisible()
    await pressChord(page, await chordOf(page, 'flow.stop'), 'windows')
    await expect(block(page)).toHaveCount(0)
    await playedOn(page, [VIOLET, ORANGE_RED])
    await expect(line(page, 'Rider')).toHaveAttribute('aria-pressed', 'false')
    await expect(line(page, 'Mechanic')).toHaveAttribute('aria-pressed', 'false')
    await expect(showAll(page)).toHaveCount(0)
    expect((await drawn(page, 2)).colours).toHaveLength(2)

    // A look and nothing more: no shape holds a mark, Undo has no step more and the browser keeps no key more.
    const marked = await page.evaluate(() => {
      const { doc } = window.__app.useDoc.getState()
      const shapes = [doc.nodes, ...Object.values((doc.diagrams ?? {}) as Record<string, { nodes: object }>).map((diagram) => diagram.nodes)]
      return shapes.flatMap((nodes) => Object.values(nodes as Record<string, { mark?: unknown }>)).filter((node) => node.mark !== undefined).length
    })
    expect(marked).toBe(0)
    expect(await undoSteps()).toBe(steps)
    expect(await browserKeys()).toEqual(kept)
    expect(errors).toEqual([])
  })
}

for (const platform of ['windows', 'mac'] as const satisfies readonly Platform[]) {
  test(`a held press looks at one colour and lets go to what was shown; Shift, Ctrl or Cmd add a line; Space on a line that Tab reached is its press and not Play; the choice goes into a diagram inside and comes back (${platform})`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await tellPlatform(page, platform)
    const errors = await openApp(page, QUERY)
    await viewAtRest(page)
    const adding = platform === 'mac' ? 'Meta' : 'Control'
    await playedOn(page, [VIOLET, ORANGE_RED])
    const written = await writtenFor(page)
    const all = (await drawn(page, 2)).count

    // The pointer held down on the line of Mechanic: Mechanic alone and no "Show all"; let go: all, and no line is pressed.
    const stood = await line(page, 'Mechanic').boundingBox()
    await line(page, 'Mechanic').hover()
    await page.mouse.down()
    await expectAlone(page, 'Mechanic', 'Rider', ORANGE_RED, written)
    await expect(showAll(page)).toHaveCount(0)
    expect(await line(page, 'Mechanic').boundingBox(), 'the list does not move under a held press').toEqual(stood)
    await page.mouse.up()
    await expect(line(page, 'Mechanic')).toHaveAttribute('aria-pressed', 'false')
    await expect(line(page, 'Rider')).toHaveAttribute('aria-pressed', 'false')
    await expect(showAll(page)).toHaveCount(0)
    expect((await drawn(page, 2)).count).toBe(all)

    // Rider, then Mechanic with Shift: both are pressed and every dot is drawn. The adding key takes Mechanic away again.
    await line(page, 'Rider').click()
    await line(page, 'Mechanic').click({ modifiers: ['Shift'] })
    await expect(line(page, 'Rider')).toHaveAttribute('aria-pressed', 'true')
    await expect(line(page, 'Mechanic')).toHaveAttribute('aria-pressed', 'true')
    expect((await drawn(page, 2)).count).toBe(all)
    await line(page, 'Mechanic').click({ modifiers: [adding] })
    await expectAlone(page, 'Rider', 'Mechanic', VIOLET, written)
    // On a Mac a press with Ctrl is the other button of the mouse: it chooses nothing.
    if (platform === 'mac') {
      await line(page, 'Mechanic').click({ modifiers: ['Control'] })
      await expectAlone(page, 'Rider', 'Mechanic', VIOLET, written)
    }

    // By the keyboard: Tab reaches the line of Mechanic, Space is its press and plays nothing; with Shift it takes it away.
    await tabTo(page, line(page, 'Mechanic'))
    await page.keyboard.press('Space')
    await expectAlone(page, 'Mechanic', 'Rider', ORANGE_RED, written)
    expect(await playing(page)).toBe(false)
    await page.keyboard.press('Shift+Space')
    await expect(showAll(page)).toHaveCount(0)
    await expect(line(page, 'Mechanic')).toHaveAttribute('aria-pressed', 'false')
    expect(await playing(page)).toBe(false)

    // After a press of the pointer on a line Space is Play, as after a press on a button of the bar; again, it pauses.
    await line(page, 'Rider').click()
    await expect(line(page, 'Rider')).not.toBeFocused()
    await page.keyboard.press(PLAY_KEY)
    await expect.poll(() => playing(page)).toBe(true)
    await expect(line(page, 'Rider')).toHaveAttribute('aria-pressed', 'true')
    await page.keyboard.press(PLAY_KEY)
    await expect.poll(() => playing(page)).toBe(false)

    // Into "Bike share" with Rider alone: inside, the line of Rider is the one pressed and the stage draws its colour alone.
    const [open, back] = [await chordOf(page, 'diagram.open'), await chordOf(page, 'diagram.close')]
    const openDiagram = () => page.evaluate(() => (window.__app.useDoc.getState().doc.openDiagramId ?? null) as string | null)
    const at = await shapeOnPage(page, await idOf(page, 'Bike share'))
    await page.mouse.click(at.x, at.y)
    await pressChord(page, open, platform)
    await expect.poll(openDiagram).not.toBeNull()
    await viewAtRest(page)
    await playedOn(page, [VIOLET, ORANGE_RED])
    await expect(block(page).getByRole('button')).toHaveText([/^from Rider\b.*, outside this diagram$/, /^from Mechanic\b.*, outside this diagram$/, /^from Dock\b/, /^Show all$/])
    await expect(line(page, 'Rider')).toHaveAttribute('aria-pressed', 'true')
    for (const other of ['Mechanic', 'Dock']) {
      await expect(line(page, other)).toHaveAttribute('aria-pressed', 'false')
      await expect(line(page, other)).toHaveClass(/is-grey/)
    }
    expect(await drawn(page, 1)).toEqual({ count: (await carried(page))[VIOLET], colours: [written[VIOLET]] })
    await expect(showAll(page)).toBeVisible()

    // Back above: the choice is as it was left.
    await pressChord(page, back, platform)
    await expect.poll(openDiagram).toBeNull()
    await viewAtRest(page)
    await expectAlone(page, 'Rider', 'Mechanic', VIOLET, written)
    expect(errors).toEqual([])
  })
}

/** A list of view actions as the server relays it, handed to the page: whether each was understood, once the page is done with it. */
const agentSends = (page: Page, actions: unknown[]) => page.evaluate((list) => window.__app.remote.applyUiActions(list) as Promise<boolean[]>, actions)
/** What the page reports of its data flow: whether it plays, and the sources that are shown alone. */
const flowSaid = (page: Page) => page.evaluate(() => window.__app.remote.currentViewState().flow as { state: string; only: string[] } | undefined)

test('an agent plays the data flow and shows one colour alone: the list of colours shows that line pressed and the others grey, Show all of the page brings every colour back, and a name that is no line changes nothing', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, QUERY)
  await viewAtRest(page)
  const undoSteps = () => page.evaluate(() => window.__app.useDoc.getState().past.length)
  const browserKeys = () => page.evaluate(() => Object.keys(window.localStorage).sort())
  const messages = () => page.evaluate(() => (window.__app.useUI.getState().toasts as unknown[]).length)
  const [steps, kept] = [await undoSteps(), await browserKeys()]
  expect(await flowSaid(page)).toEqual({ state: 'stopped', only: [] })

  // The agent plays and names the line of Rider by its whole name; once dots of both colours are on the way, it pauses.
  expect(await agentSends(page, [{ type: 'flow', do: 'play', only: ['Rider [Person]'] }])).toEqual([true])
  await expect.poll(() => playing(page)).toBe(true)
  await expect
    .poll(async () => {
      const dots = await carried(page)
      return (dots[VIOLET] ?? 0) >= 2 && (dots[ORANGE_RED] ?? 0) >= 2
    }, { timeout: 60_000 })
    .toBe(true)
  expect(await agentSends(page, [{ type: 'flow', do: 'pause' }])).toEqual([true])
  await expect.poll(() => playing(page)).toBe(false)
  await expect(line(page, 'Rider')).toHaveAttribute('aria-pressed', 'true')
  await expect(line(page, 'Mechanic')).toHaveAttribute('aria-pressed', 'false')
  await expect(line(page, 'Mechanic')).toHaveClass(/is-grey/)
  await expect(showAll(page)).toBeVisible()
  const dots = await carried(page)
  const alone = await drawn(page, 1)
  expect(alone.count).toBe(dots[VIOLET])
  expect(await flowSaid(page)).toEqual({ state: 'paused', only: ['Rider [Person]'] })

  // The person presses "Show all" by the pointer: no line is pressed, every dot is back and the page names no source.
  await showAll(page).click()
  await expect(showAll(page)).toHaveCount(0)
  await expect(line(page, 'Rider')).toHaveAttribute('aria-pressed', 'false')
  await expect(line(page, 'Mechanic')).toHaveAttribute('aria-pressed', 'false')
  const written = await writtenFor(page)
  const all = await drawn(page, 2)
  expect(all.count).toBe(dots[VIOLET] + dots[ORANGE_RED])
  expect(alone.colours).toEqual([written[VIOLET]])
  expect(await flowSaid(page)).toEqual({ state: 'paused', only: [] })

  // The agent names Mechanic by the id of its shape, then sends the empty list: every colour again.
  expect(await agentSends(page, [{ type: 'flow', only: [await idOf(page, 'Mechanic')] }])).toEqual([true])
  await expectAlone(page, 'Mechanic', 'Rider', ORANGE_RED, written)
  expect(await flowSaid(page)).toEqual({ state: 'paused', only: ['Mechanic [Person]'] })
  expect(await agentSends(page, [{ type: 'flow', only: [] }])).toEqual([true])
  await expect(showAll(page)).toHaveCount(0)
  expect(await drawn(page, 2)).toEqual(all)

  // A name that matches no row of the legend ("Rider" alone matches none): nothing of the list and of the stage changed, and the page shows no message.
  expect(await agentSends(page, [{ type: 'flow', do: 'play', only: ['Rider'] }])).toEqual([true])
  expect(await playing(page)).toBe(false)
  await expect(showAll(page)).toHaveCount(0)
  await expect(line(page, 'Rider')).toHaveAttribute('aria-pressed', 'false')
  await expect(line(page, 'Mechanic')).toHaveAttribute('aria-pressed', 'false')
  expect(await drawn(page, 2)).toEqual(all)
  expect(await flowSaid(page)).toEqual({ state: 'paused', only: [] })
  expect(await messages()).toBe(0)

  // A look and nothing more: no shape holds a mark, Undo has no step more and the browser keeps no key more.
  const marked = await page.evaluate(() => {
    const { doc } = window.__app.useDoc.getState()
    const shapes = [doc.nodes, ...Object.values((doc.diagrams ?? {}) as Record<string, { nodes: object }>).map((diagram) => diagram.nodes)]
    return shapes.flatMap((nodes) => Object.values(nodes as Record<string, { mark?: unknown }>)).filter((node) => node.mark !== undefined).length
  })
  expect(marked).toBe(0)
  expect(await undoSteps()).toBe(steps)
  expect(await browserKeys()).toEqual(kept)
  expect(errors).toEqual([])
})
