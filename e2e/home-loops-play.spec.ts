import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { homeLoopCount, homeLoopHeights, homeLoopReach, homeLoopTravellers, openApp, viewAtRest, wayBackAsArch } from './helpers.ts'
import { PLAY_KEY, pressChord } from './keys.ts'

/**
 * While it plays, a loop shows which way it runs: small arrowheads travel along it, round it in the flat view,
 * and in the 3D view out along the floor beside its arch and back over the arch. The testing example of loops on a
 * drawing that plays: five loops, and a connector from each shape to the next. What is read is what the stage
 * draws.
 */

const travellers = async (page: Page): Promise<number> => (await homeLoopTravellers(page)).count

/** Waits until a traveller stands elsewhere than the first one stood when this was called. They are drawn for as long as it plays. */
async function seeThemMove(page: Page): Promise<void> {
  await expect.poll(() => travellers(page)).toBeGreaterThan(0)
  const { first } = await homeLoopTravellers(page)
  await expect
    .poll(async () => {
      const now = (await homeLoopTravellers(page)).first
      return now !== null && (now.x !== first?.x || now.z !== first?.z)
    })
    .toBe(true)
}

test('while the data flow plays, small arrowheads go round a loop; paused, the loop is as before', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'app=basic&mode=2d&sample=loops-play')
  await viewAtRest(page)
  const playing = () => page.evaluate(() => window.__app.sim.useSim.getState().playing)
  expect(await homeLoopCount(page)).toBe(5)
  const reach = await homeLoopReach(page, 'h_review')
  expect(reach).not.toBeNull()
  expect(await travellers(page)).toBe(0)

  await page.keyboard.press(PLAY_KEY)
  await expect.poll(playing).toBe(true)
  await seeThemMove(page)

  await page.keyboard.press(PLAY_KEY)
  await expect.poll(playing).toBe(false)
  await expect.poll(() => travellers(page)).toBe(0)
  expect(await homeLoopCount(page)).toBe(5)
  expect(await homeLoopReach(page, 'h_review')).toEqual(reach)

  // With less motion asked of the system the data flow still plays, and nothing travels round a loop.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(playing).toBe(true)
  await expect.poll(() => page.evaluate(() => window.__app.sim.useSim.getState().stats.emitted)).toBeGreaterThan(1)
  expect(await travellers(page)).toBe(0)
  await page.keyboard.press(PLAY_KEY)
  expect(errors).toEqual([])
})

test('while a run plays in AI factory the arrowheads go round too', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'mode=2d&sample=loops-play')
  await viewAtRest(page)
  const playing = () => page.evaluate(() => window.__app.factory.useRun.getState().playing)
  // Build says which part of the scenario Space plays; a Space pressed before it has loaded plays the whole load, which Build pauses as it comes.
  await page.waitForFunction(() => !!window.__app.factory.build)
  expect(await homeLoopCount(page)).toBe(5)
  expect(await travellers(page)).toBe(0)

  await page.keyboard.press(PLAY_KEY)
  await expect.poll(playing).toBe(true)
  await seeThemMove(page)

  await page.keyboard.press(PLAY_KEY)
  await expect.poll(playing).toBe(false)
  await expect.poll(() => travellers(page)).toBe(0)
  expect(errors).toEqual([])
})

/** The Play buttons that an opening shows, each as it stands while it plays. */
const TOP_BAR_PLAYS = '.chrome-flow.is-playing'
const FLOW_BAR_PLAYS = '[data-testid="flow-bar"] button[aria-pressed="true"]'
const RUN_BAR = '[data-testid="playback-bar"]'
const RUN_BAR_PLAYS = `${RUN_BAR}[data-run="none"] button[data-command="run.toggle"][aria-pressed="true"]`
const TOOL_LINE_PLAYS = 'button.lean-tools__play[aria-pressed="true"]:not([aria-disabled="true"])'

const LOOPS_ALONE = [
  { opening: 'the classic interface on a plain diagram', query: 'app=basic', lit: [TOP_BAR_PLAYS, FLOW_BAR_PLAYS], button: TOP_BAR_PLAYS.replace('.is-playing', '') },
  { opening: 'the classic interface in AI factory', query: 'app=factory&view=build', lit: [TOP_BAR_PLAYS, RUN_BAR_PLAYS], button: `${RUN_BAR} button[data-command="run.toggle"]` },
  { opening: 'the simple interface in Build', query: 'shell=lean&app=factory&view=build', lit: [TOOL_LINE_PLAYS], button: 'button.lean-tools__play' },
] as const

for (const { opening, query, lit, button } of LOOPS_ALONE) {
  test(`a diagram of two shapes and one loop and no connector plays: the arrowheads go round the loop until it is paused or stopped, no run is made and nothing is said (${opening})`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    // The example of one home with a loop to each of three ends, and no connector: two of the ends are taken away.
    const errors = await openApp(page, `${query}&mode=2d&sample=loops`)
    await page.evaluate(() => window.__app.useDoc.getState().removeNodes(['n_north', 'n_southwest']))
    await viewAtRest(page)
    const basic = query === 'app=basic'
    const lean = query.startsWith('shell=lean')
    /** Nothing but the arrowheads came: no run, no packet, no message; and the run bar is as it is at rest, or not there. */
    const nothingElse = async () => {
      const seen = await page.evaluate(() => {
        const { useUI, sim, factory, useDoc } = window.__app
        const doc = useDoc.getState().doc
        return { run: factory.useRun.getState().run !== null, sent: sim.useSim.getState().stats.emitted, said: useUI.getState().toasts.map((toast: { message: string }) => toast.message), shapes: Object.keys(doc.nodes).length, connectors: Object.keys(doc.edges).length }
      })
      expect(seen).toEqual({ run: false, sent: 0, said: [], shapes: 2, connectors: 0 })
      if (lean) await expect(page.locator(RUN_BAR)).toHaveCount(0)
      else if (!basic) await expect(page.locator(RUN_BAR)).toHaveAttribute('data-run', 'none')
    }
    await expect.poll(() => homeLoopCount(page)).toBe(1)
    const reach = await homeLoopReach(page, 'h_east')
    expect(reach).not.toBeNull()
    expect(await travellers(page)).toBe(0)
    await nothingElse()

    await page.keyboard.press(PLAY_KEY)
    await seeThemMove(page)
    for (const plays of lit) await expect(page.locator(plays)).toBeVisible()
    await nothingElse()

    await page.keyboard.press(PLAY_KEY)
    await expect.poll(() => travellers(page)).toBe(0)
    for (const plays of lit) await expect(page.locator(plays)).toHaveCount(0)
    expect(await homeLoopReach(page, 'h_east')).toEqual(reach)

    await page.locator(button).click()
    await seeThemMove(page)
    await nothingElse()

    await page.keyboard.press('Shift+p')
    await expect.poll(() => travellers(page)).toBe(0)
    await nothingElse()

    // In the 3D view it plays too: the arrowheads travel, Play is lit and nothing is said.
    await page.evaluate(() => window.__app.useUI.getState().setViewMode('3d'))
    await viewAtRest(page)
    await page.keyboard.press(PLAY_KEY)
    await seeThemMove(page)
    for (const plays of lit) await expect(page.locator(plays)).toBeVisible()
    await nothingElse()
    await page.keyboard.press('Shift+p')
    await expect.poll(() => travellers(page)).toBe(0)
    for (const plays of lit) await expect(page.locator(plays)).toHaveCount(0)

    if (basic) {
      const said = () => page.evaluate(() => window.__app.useUI.getState().toasts.map((toast: { message: string }) => toast.message))
      const playing = () => page.evaluate(() => window.__app.sim.useSim.getState().playing)
      await page.evaluate(() => {
        window.__app.useUI.getState().setViewMode('2d')
        window.__app.useUI.setState({ toasts: [] })
      })
      await viewAtRest(page)
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.keyboard.press(PLAY_KEY)
      await expect.poll(said).toEqual(['Motion is reduced on this computer, so nothing travels round a loop.'])
      expect([await playing(), await travellers(page)]).toEqual([false, 0])
    }
    expect(errors).toEqual([])
  })
}

const NESTED = ['h_checks', 'h_ci', 'h_review', 'h_ticket', 'h_approver']

/** How high the dashed line of a drawn loop lies, on the floor under its arch: the height of its first point. */
const dashedLineHeight = (page: Page, id: string) =>
  page.evaluate((loopId) => {
    interface WithDashedLines {
      userData: { homeLoopsDrawn: Map<string, { sheaf: string; firstShadow: number }> }
      getObjectByName(name: string): { geometry: { attributes: { instanceStart: { data: { array: Float32Array } } } } }
    }
    const loops = (window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): WithDashedLines }).getObjectByName('home-loops')
    const stands = loops.userData.homeLoopsDrawn.get(loopId)!
    return loops.getObjectByName(`home-loop-shadows:${stands.sheaf}`).geometry.attributes.instanceStart.data.array[stands.firstShadow * 6 + 1]
  }, id)

test('in the 3D view a diagram of loops alone plays: the arrowheads go out on the floor and back over the arches, a turn of the view keeps them going, and nothing is said, with The way back chosen in Settings', async ({ page }) => {
  await wayBackAsArch(page)
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'app=basic&sample=loops-nested&mode=3d')
  await viewAtRest(page)
  await expect.poll(() => homeLoopCount(page)).toBe(NESTED.length)
  // The floor that the dashed lines of the loops lie on, and the highest point of their arches.
  const stand = await Promise.all(NESTED.map((id) => homeLoopHeights(page, id)))
  const floor = Math.min(...(await Promise.all(NESTED.map((id) => dashedLineHeight(page, id)))))
  const top = Math.max(...stand.map((loop) => loop!.highest))
  expect(top).toBeGreaterThan(floor + 20)
  const heights = async (): Promise<number[]> => (await homeLoopTravellers(page)).tips.map((tip) => tip.y)
  const onFloor = (y: number): boolean => Math.abs(y - floor) < 0.01
  /** Some traveller lies on the floor and some stands over it, on an arch and under the highest of them. */
  const outAndBack = async (): Promise<boolean> => {
    const now = await heights()
    return now.some(onFloor) && now.some((y) => y > floor + 1 && y < top) && now.every((y) => onFloor(y) || (y > floor && y < top))
  }
  /** Nothing but the arrowheads came: no run, no packet, no message. */
  const nothingElse = async () => {
    const seen = await page.evaluate(() => {
      const { useUI, sim, factory } = window.__app
      return { run: factory.useRun.getState().run !== null, sent: sim.useSim.getState().stats.emitted, said: useUI.getState().toasts.map((toast: { message: string }) => toast.message) }
    })
    expect(seen).toEqual({ run: false, sent: 0, said: [] })
  }
  const lit = async (shown: boolean) => {
    for (const plays of [TOP_BAR_PLAYS, FLOW_BAR_PLAYS]) await expect(page.locator(plays)).toHaveCount(shown ? 1 : 0)
  }
  expect(await travellers(page)).toBe(0)

  await page.keyboard.press(PLAY_KEY)
  await seeThemMove(page)
  await lit(true)
  await expect.poll(outAndBack).toBe(true)
  await nothingElse()

  // The key 2 turns the view while it plays: Play stays lit and the arrowheads go on, all of them on the floor.
  await page.keyboard.press('2')
  await viewAtRest(page)
  await lit(true)
  await seeThemMove(page)
  expect((await heights()).every(onFloor)).toBe(true)

  // The key 3 turns it back: they go on, out on the floor and back over the arches.
  await page.keyboard.press('3')
  await viewAtRest(page)
  await lit(true)
  await seeThemMove(page)
  await expect.poll(outAndBack).toBe(true)
  await nothingElse()

  await page.keyboard.press(PLAY_KEY)
  await expect.poll(() => travellers(page)).toBe(0)
  await lit(false)

  await page.keyboard.press(PLAY_KEY)
  await seeThemMove(page)
  await page.keyboard.press('Shift+p')
  await expect.poll(() => travellers(page)).toBe(0)
  await nothingElse()
  expect(errors).toEqual([])
})

/** What the stage draws its loops with, as far as a traveller is read from it. */
interface DrawnTravellers {
  children: { name: string; visible: boolean; count: number; instanceMatrix: { array: Float32Array } }[]
}

/** A loop with room carries this many travellers, and the least that one is seen long, in pixels. */
const A_LOOP_CARRIES = 3
const LEAST_SEEN_PX = 9
/** How wide a traveller is for its length at its own size, as every arrowhead of a line. */
const WIDE_FOR_LONG = 0.88
/** Tips that are no further apart than this on the page, in pixels, stand at one place. */
const ONE_PLACE_PX = 12
/** No lap of a loop takes longer than this many seconds at speed 1 (`mostLap` of the travel): read for so long, every loop was seen through a whole lap. */
const LONGEST_LAP = 16

/**
 * The small arrowheads that the stage draws on its loops, read in every frame for this many seconds. How long
 * each is seen on the page, from its tip to its foot as its matrix stands it, through the camera of the stage:
 * `short` counts those seen under the least by more than `within` pixels, but one that points nearly at the eye,
 * which is lengthened three times and no more: one whose line ends close behind its tip is as long as its line
 * lets it be. `seenMost`: how long the longest is seen. `stretchedMost`: how many times its least across the line
 * of sight the longest of them is. `units`: the shortest and the longest in the diagram's units. `carried`: which of its
 * three each loop was seen to carry, loop by loop in the order of their rooms in the meshes. `pixelsAUnit`: how large a unit is on the page.
 * `widestPx`: how wide the widest is, in pixels across the line of sight. `wideForLong`: the least and the most that one is wide for its length.
 * `together`: the most loops that had a tip within `ONE_PLACE_PX` of the tip of one of them in one frame.
 */
const seenTravelling = (page: Page, seconds: number, within: number) =>
  page.evaluate(
    ({ ms, within, least, aLoop, onePlace }) =>
      new Promise<{ drawn: number; short: number; seenMost: number; stretchedMost: number; units: [number, number]; carried: number[][]; pixelsAUnit: number; widestPx: number; wideForLong: [number, number]; together: number }>((resolve) => {
        const root = window.__app.bridge.root!
        const camera = root.camera
        const rect = root.gl.domElement.getBoundingClientRect()
        const loops = (root.scene as unknown as { getObjectByName(name: string): DrawnTravellers | undefined }).getObjectByName('home-loops')
        const point = camera.position.clone()
        const onPage = (x: number, y: number, z: number): [number, number] => {
          point.set(x, y, z).project(camera)
          return [((point.x + 1) / 2) * rect.width, ((1 - point.y) / 2) * rect.height]
        }
        const carried = new Map<string, Set<number>>()
        const seen = { drawn: 0, short: 0, seenMost: 0, stretchedMost: 0, units: [Infinity, 0] as [number, number], pixelsAUnit: 0, widestPx: 0, wideForLong: [Infinity, 0] as [number, number], together: 0 }
        const began = performance.now()
        const read = () => {
          camera.updateMatrixWorld()
          // One unit to the right of the eye lies across the line of sight.
          const right = camera.matrixWorld.elements
          const tips: { loop: string; at: [number, number] }[] = []
          for (const mesh of loops?.children ?? []) {
            if (!mesh.name.startsWith('home-loop-travellers:') || !mesh.visible) continue
            const placed = mesh.instanceMatrix.array
            for (let instance = 0; instance < mesh.count; instance++) {
              const first = instance * 16
              const [x, y, z] = [placed[first + 12], placed[first + 13], placed[first + 14]]
              const along = [placed[first + 4], placed[first + 5], placed[first + 6]]
              const length = Math.hypot(...along)
              if (length === 0) continue
              const tip = onPage(x, y, z)
              const foot = onPage(x - along[0], y - along[1], z - along[2])
              const aside = onPage(x + right[0], y + right[1], z + right[2])
              const pixelsAUnit = Math.hypot(aside[0] - tip[0], aside[1] - tip[1])
              const stretched = (length * pixelsAUnit) / least
              seen.drawn++
              const long = Math.hypot(tip[0] - foot[0], tip[1] - foot[1])
              if (long < least - within && stretched < 2.99) seen.short++
              seen.seenMost = Math.max(seen.seenMost, long)
              seen.stretchedMost = Math.max(seen.stretchedMost, stretched)
              seen.units = [Math.min(seen.units[0], length), Math.max(seen.units[1], length)]
              seen.pixelsAUnit = pixelsAUnit
              const loop = `${mesh.name}#${Math.floor(instance / aLoop)}`
              carried.set(loop, (carried.get(loop) ?? new Set()).add(instance % aLoop))
              const wide = Math.hypot(placed[first], placed[first + 1], placed[first + 2])
              seen.widestPx = Math.max(seen.widestPx, wide * pixelsAUnit)
              seen.wideForLong = [Math.min(seen.wideForLong[0], wide / length), Math.max(seen.wideForLong[1], wide / length)]
              tips.push({ loop, at: tip })
            }
          }
          for (const { at } of tips) {
            const here = new Set(tips.filter((other) => Math.hypot(other.at[0] - at[0], other.at[1] - at[1]) <= onePlace).map((other) => other.loop))
            seen.together = Math.max(seen.together, here.size)
          }
          if (performance.now() - began < ms) requestAnimationFrame(read)
          else resolve({ ...seen, carried: [...carried.keys()].sort().map((loop) => [...carried.get(loop)!].sort()) })
        }
        requestAnimationFrame(read)
      }),
    { ms: seconds * 1000, within, least: LEAST_SEEN_PX, aLoop: A_LOOP_CARRIES, onePlace: ONE_PLACE_PX },
  )

/** The first key of a command, as the command writes it. */
const keyOf = (page: Page, id: string) => page.evaluate((command) => (window.__app.allCommands() as Array<{ id: string; keys?: string[] }>).find((one) => one.id === command)!.keys![0], id)

test('at the opening zoom the arrowheads that travel the loops are seen at least nine pixels long, in the 2D view and in the 3D view; zoomed far out a short loop carries fewer', async ({ page }) => {
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'app=basic&mode=2d&sample=loops-nested')
  await viewAtRest(page)
  await expect.poll(() => homeLoopCount(page)).toBe(NESTED.length)
  await page.keyboard.press(PLAY_KEY)
  await seeThemMove(page)

  // In the flat view one that is drawn is nine pixels long, to half a pixel, but one that has just come out onto its line: none is longer, none is under its own size.
  await expect.poll(async () => (await seenTravelling(page, 0.5, 0.5)).drawn).toBeGreaterThan(0)
  const lying = await seenTravelling(page, 3, 0.5)
  expect(lying.short).toBeLessThan(lying.drawn / 4)
  expect(lying.seenMost).toBeLessThan(LEAST_SEEN_PX + 0.5)
  expect(lying.units[0]).toBeGreaterThan(LEAST_SEEN_PX - 0.001)

  // In the 3D view too, to a pixel: a lens shortens what lies further from the eye. One that points nearly at the eye is three times as long and no longer.
  await page.keyboard.press('3')
  await viewAtRest(page)
  await seeThemMove(page)
  const standing = await seenTravelling(page, 3, 1)
  expect(standing.drawn).toBeGreaterThan(0)
  expect(standing.short).toBeLessThan(standing.drawn / 3)
  expect(standing.seenMost).toBeLessThan(LEAST_SEEN_PX + 1)
  expect(standing.stretchedMost).toBeLessThan(3.01)

  // Zoomed far out in the flat view, until the shortest loop is a few travellers long on the page.
  await page.keyboard.press('2')
  await viewAtRest(page)
  const shortest = Math.min(...(await Promise.all(NESTED.map(async (id) => Math.max(...Object.values((await homeLoopReach(page, id))!))))))
  const further = await keyOf(page, 'view.zoomOut')
  for (let press = 0; press < 16 && shortest * (await seenTravelling(page, 0.2, 0.5)).pixelsAUnit > 2 * LEAST_SEEN_PX; press++) {
    await pressChord(page, further, 'windows')
    await viewAtRest(page)
  }
  // Over a whole lap of every loop: some are still nine pixels long and none is longer, every loop carries one at the least and some loop fewer than three; a second lap carries the same.
  const far = await seenTravelling(page, LONGEST_LAP, 0.5)
  expect(far.short).toBeLessThan(far.drawn)
  expect(far.seenMost).toBeLessThan(LEAST_SEEN_PX + 0.5)
  expect(far.carried).toHaveLength(NESTED.length)
  expect(far.carried.every((which) => which[0] === 0)).toBe(true)
  expect(far.carried.some((which) => which.length < A_LOOP_CARRIES)).toBe(true)
  expect((await seenTravelling(page, LONGEST_LAP, 0.5)).carried).toEqual(far.carried)

  // At 100 % every loop carries its three, each its own size.
  await pressChord(page, await keyOf(page, 'view.zoomReset'), 'windows')
  await viewAtRest(page)
  const near = await seenTravelling(page, LONGEST_LAP, 0.5)
  expect(near.carried).toEqual(NESTED.map(() => [0, 1, 2]))
  expect(near.pixelsAUnit).toBeCloseTo(1, 6)
  expect(near.units.map((length) => Math.round(length * 1000) / 1000)).toEqual([LEAST_SEEN_PX, LEAST_SEEN_PX])

  await page.keyboard.press(PLAY_KEY)
  await expect.poll(() => travellers(page)).toBe(0)
  expect(errors).toEqual([])
})

test('in the 3D view the arrowheads that travel the loops stay slim from the opening view and from low, and those of the loops of one shape leave it one after another', async ({ page }) => {
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'app=basic&sample=five-loops&mode=3d')
  await viewAtRest(page)
  await expect.poll(() => homeLoopCount(page)).toBe(5)
  await page.keyboard.press(PLAY_KEY)
  await seeThemMove(page)
  /** A whole lap of every loop, read in every frame. */
  const aLap = async () => {
    await expect.poll(async () => (await seenTravelling(page, 0.5, 1)).drawn).toBeGreaterThan(0)
    return seenTravelling(page, LONGEST_LAP, 1)
  }
  /** In the 3D view: none is wider than an arrowhead nine pixels long, to a pixel, and each is seen nine pixels long, however it points. */
  const slim = async () => {
    const lap = await aLap()
    expect(lap.widestPx).toBeLessThan(WIDE_FOR_LONG * LEAST_SEEN_PX + 1)
    expect(lap.short).toBeLessThan(lap.drawn / 3)
    expect(lap.seenMost).toBeLessThan(LEAST_SEEN_PX + 1)
    expect(lap.stretchedMost).toBeGreaterThan(1.2)
    return lap
  }
  // The five loops start at one shape and begin apart, and the arrowheads of a shorter loop pass those of a longer: some meet, and through the first lap of the longest never all five at one place.
  expect((await slim()).together).toBeLessThan(5)

  // From low: the eye ten degrees over the floor, at the end of the row of shapes, as far from the drawing as the opening view.
  await page.evaluate(() => {
    const { bridge, useDoc } = window.__app
    const places = (Object.values(useDoc.getState().doc.nodes) as Array<{ position: { x: number; z: number } }>).map((node) => node.position)
    const target = [places.reduce((sum, place) => sum + place.x, 0) / places.length, 20, places.reduce((sum, place) => sum + place.z, 0) / places.length]
    const pose = bridge.camera.getPose()
    const far = Math.hypot(...pose.position.map((value: number, axis: number) => value - pose.target[axis]))
    const from = [1, 0.18, 0.3]
    const position = target.map((value, axis) => value + (from[axis] / Math.hypot(...from)) * far)
    return bridge.camera.setPose({ ...pose, target, position } as never, { animate: false })
  })
  await viewAtRest(page)
  // The five go out on five curves on the floor, which lie close together seen from so low: twelve pixels of the page cover most of them, so no count is held.
  await slim()

  // The key 2: in the flat view they leave the shape one after another too, and each is as wide for its length as at its own size.
  await page.keyboard.press('2')
  await viewAtRest(page)
  // Play begins again, so that the loops begin apart in this view too: much later their arrowheads meet where chance has it.
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(() => travellers(page)).toBe(0)
  await page.keyboard.press(PLAY_KEY)
  await seeThemMove(page)
  const lying = await aLap()
  expect(lying.together).toBeLessThan(5)
  expect(lying.wideForLong.map((share) => Math.round(share * 100) / 100)).toEqual([WIDE_FOR_LONG, WIDE_FOR_LONG])

  await page.keyboard.press(PLAY_KEY)
  await expect.poll(() => travellers(page)).toBe(0)
  expect(errors).toEqual([])
})

/** The group of all the loops with the stage's own table of where each drawn loop stands, and the line of a sheaf by its name. */
interface StoodLoops extends DrawnTravellers {
  userData: { homeLoopsDrawn?: Map<string, { sheaf: string; firstPiece: number }> }
  getObjectByName(name: string): { geometry: { attributes: { instanceStart: { data: { array: Float32Array } } } } } | undefined
}

/**
 * The arrowheads of two loops of the stage's table, read in every frame until one of `quick` has been round its
 * ring: it is back where it was first seen, after it was further from there than a third of what its loop reaches
 * from tip to tip. `round`: whether one was, within the time bound. `slowWent`: the furthest that an arrowhead of
 * `slow` went meanwhile, in the diagram's units, from frame to frame (straight across where it was not drawn).
 */
const roundBefore = (page: Page, quick: { id: string; reach: number }, slow: string) =>
  page.evaluate(
    ({ quick, slow, aLoop, bound }) =>
      new Promise<{ round: boolean; slowWent: number }>((resolve) => {
        const loops = (window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): StoodLoops | undefined }).getObjectByName('home-loops')
        /** The tips of the arrowheads of a loop that are drawn now, by which of its three each is. */
        const tipsOf = (id: string): Map<number, number[]> => {
          const tips = new Map<number, number[]>()
          const stands = loops?.userData.homeLoopsDrawn?.get(id)
          const mesh = stands && loops?.children.find((one) => one.name === `home-loop-travellers:${stands.sheaf}` && one.visible)
          const line = stands && loops?.getObjectByName(`home-loop-lines:${stands.sheaf}`)
          if (!stands || !mesh || !line) return tips
          const placed = mesh.instanceMatrix.array
          // A sheaf has as many rooms in its line as among its travellers, and a loop the same room in both: a piece is six numbers.
          const rooms = placed.length / 16 / aLoop
          const room = stands.firstPiece / (line.geometry.attributes.instanceStart.data.array.length / 6 / rooms)
          for (let k = 0; k < aLoop; k++) {
            const first = (room * aLoop + k) * 16
            if (Math.hypot(placed[first + 4], placed[first + 5], placed[first + 6]) > 0) tips.set(k, [placed[first + 12], placed[first + 13], placed[first + 14]])
          }
          return tips
        }
        const apart = (one: number[], other: number[]): number => Math.hypot(one[0] - other[0], one[1] - other[1], one[2] - other[2])
        const firstSeen = new Map<number, number[]>()
        const wasFar = new Set<number>()
        const last = new Map<number, number[]>()
        const went = new Map<number, number>()
        const began = performance.now()
        const read = () => {
          for (const [k, tip] of tipsOf(slow)) {
            const was = last.get(k)
            if (was) went.set(k, (went.get(k) ?? 0) + apart(tip, was))
            last.set(k, tip)
          }
          let round = false
          for (const [k, tip] of tipsOf(quick.id)) {
            const from = firstSeen.get(k)
            if (!from) firstSeen.set(k, tip)
            else if (apart(tip, from) > quick.reach / 3) wasFar.add(k)
            else if (wasFar.has(k) && apart(tip, from) < quick.reach / 8) round = true
          }
          if (round || performance.now() - began > bound) resolve({ round, slowWent: Math.max(0, ...went.values()) })
          else requestAnimationFrame(read)
        }
        requestAnimationFrame(read)
      }),
    { quick, slow, aLoop: A_LOOP_CARRIES, bound: 30_000 },
  )

test('while it plays the arrowheads of the shortest loop are round it before those of the longest are half-way round theirs, in the 2D view and in the 3D view', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'app=basic&sample=five-loops')
  await viewAtRest(page)
  await expect.poll(() => homeLoopCount(page)).toBe(5)
  // The loops by how far the line of each reaches from tip to tip in the flat view, the shortest first: their ids are the stage's own.
  const ids = await page.evaluate(() => [...((window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): StoodLoops | undefined }).getObjectByName('home-loops')?.userData.homeLoopsDrawn?.keys() ?? [])])
  const reaches = await Promise.all(ids.map(async (id) => ({ id, reach: Math.max(...Object.values((await homeLoopReach(page, id))!)) })))
  reaches.sort((one, other) => one.reach - other.reach)
  const [shortest, longest] = [reaches[0], reaches[reaches.length - 1]]
  expect(longest.reach).toBeGreaterThan(2 * shortest.reach)

  for (const view of ['2', '3']) {
    await page.keyboard.press(view)
    await viewAtRest(page)
    await page.keyboard.press(PLAY_KEY)
    const seen = await roundBefore(page, shortest, longest.id)
    expect(seen.round).toBe(true)
    // Half the ring of the longest loop is longer than the loop reaches from tip to tip: none of its arrowheads has gone so far.
    expect(seen.slowWent).toBeGreaterThan(0)
    expect(seen.slowWent).toBeLessThan(longest.reach)
    await page.keyboard.press(PLAY_KEY)
    await expect.poll(() => travellers(page)).toBe(0)
  }
  expect(errors).toEqual([])
})
