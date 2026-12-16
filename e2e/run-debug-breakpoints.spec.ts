import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { EXPLAIN_AND_PLAY } from '../src/scene/overlay/shapeMenuWords.ts'
import { drawnInSoftware, openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { PLAY_KEY } from './keys.ts'
import { openUnder } from './shape-menu.ts'

/**
 * A breakpoint on a shape: a breakpoint is set on an item and its sign hovers clearly over the item while a
 * run plays; a right click on an item sets a breakpoint, clears it, or clears every breakpoint.
 * By a real right click and real keys: a sign stands over the north-west corner of the shape and
 * moves only when the shape moves (it must not wander while a person moves the drawing
 * around"), what plays pauses as work arrives there and says so for as long as it stands, and Space goes on. In AI
 * factory's Story and Simulate, and in Basic's data flow.
 */

const TICKET = 'sample=ticket-to-pull-request&mode=2d'

interface Shape {
  id: string
  label: string
  position: { x: number; z: number }
}

const shapes = (page: Page) => page.evaluate(() => Object.values(window.__app.useDoc.getState().doc.nodes)) as Promise<Shape[]>
const shapeNamed = async (page: Page, name: string): Promise<Shape> => {
  const found = (await shapes(page)).find((shape) => shape.label === name)
  if (!found) throw new Error(`The drawing has no shape named ${name}`)
  return found
}
const drawingId = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().doc.id as string)

/** The marks the stage draws: "break:0", "break:1" … for the plain ones, "break:stopped" for the one a run stands at. */
const marks = (page: Page) =>
  page.evaluate(() => {
    const names: string[] = []
    window.__app.bridge.root.scene.traverse((object: { name: string; visible: boolean }) => {
      if (/^break:/.test(object.name) && object.visible) names.push(object.name)
    })
    return names.sort()
  })

/**
 * What the page says of a stop, and of a clearing: in ONE place. Where the card that steps a piece of work is on
 * the stage its first line is the stop's sentence; elsewhere (Basic, a room, the card put away) a message says it.
 */
const message = (page: Page, words: string) => page.getByText(words)
const menuRow = (page: Page, words: string) => page.locator('[role="menu"] .k-menu__item', { hasText: words })

/** A right click on a shape, and a press on the row of its menu that a breakpoint's rows stand under. */
async function rightClick(page: Page, name: string) {
  const at = await shapeOnPage(page, (await shapeNamed(page, name)).id)
  await page.mouse.move(at.x, at.y)
  await page.mouse.click(at.x, at.y, { button: 'right' })
  await openUnder(page, EXPLAIN_AND_PLAY)
}

/**
 * A left click on a shape takes it in hand. The shape's place is read once the view is at rest: as Simulate's run
 * becomes ready the stage frames the drawing again, and a place read on that way is where the shape stood: the
 * press then lands on the ground, or on the shape or the line beside it.
 */
async function take(page: Page, name: string) {
  const shape = await shapeNamed(page, name)
  await viewAtRest(page)
  const at = await shapeOnPage(page, shape.id)
  await page.mouse.click(at.x, at.y)
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds as string[])).toEqual([shape.id])
}

const run = (page: Page) =>
  page.evaluate(() => {
    const { playing, beat, time, speed } = window.__app.factory.useRun.getState()
    return { playing, beat, time, speed } as { playing: boolean; beat: number; time: number; speed: number }
  })
const runIsReady = (page: Page) =>
  page.waitForFunction(() => window.__app.factory.useRun.getState().status === 'ready' && window.__app.factory.useRun.getState().run !== null, null, { timeout: 75_000 })

/**
 * Space, and then the moment the run stands again somewhere else: looked for in every frame, so that the playhead
 * is read where it stopped (at 16x a run is at its first stop within two frames of the key).
 */
async function playToStop(page: Page): Promise<number> {
  const from = await run(page)
  await page.keyboard.press(PLAY_KEY)
  const stopped = await page.waitForFunction(
    (before) => {
      const state = window.__app.factory.useRun.getState()
      return !state.playing && (state.time !== before.time || state.beat !== before.beat) ? { time: state.time as number } : null
    },
    { time: from.time, beat: from.beat },
    { timeout: 75_000 },
  )
  return (await stopped.jsonValue())!.time
}

/**
 * The moments work arrives at a shape, by the record alone: every hop whose connector leads there (an answer on
 * its way back arrives nowhere). Read apart from the app's own reading of arrivals.
 */
const arrivalsAt = (page: Page, name: string) =>
  page.evaluate((label) => {
    const factory = window.__app.factory
    const record = factory.useRun.getState().run
    const graph = factory.factoryGraph()
    const calls = new Set<number>(record.items.filter((item: { call?: boolean }) => item.call).map((item: { id: number }) => item.id))
    const times = new Set<number>()
    for (const span of record.spans as Array<{ kind: string; via?: unknown; at: string; back?: boolean; item: number; start: number }>) {
      if (span.kind !== 'move' || span.via !== undefined) continue
      const link = graph.links.get(span.at)
      if (!link) continue
      const to = !span.back ? link.to : calls.has(span.item) ? undefined : link.from
      if (to !== undefined && graph.stations.get(to)?.label === label) times.add(span.start)
    }
    return [...times].sort((a, b) => a - b)
  }, name)

interface Room {
  x: number
  y: number
  width: number
  height: number
}

/** The room an object of the stage says it takes (`userData.box`, pixels of the stage), where it is drawn. */
const roomOf = (page: Page, name: string) =>
  page.evaluate((wanted) => {
    let room: Room | null = null
    window.__app.bridge.root.scene.traverse((object: { name: string; visible: boolean; userData: { box?: Room } }) => {
      if (object.name === wanted && object.visible) room = object.userData.box ?? null
    })
    return room as Room | null
  }, name)

/** The point of the diagram the graphics card pins a sign to (`userData.place`), where the sign is drawn. */
const pinnedPoint = (page: Page, name: string) =>
  page.evaluate((wanted) => {
    let point: number[] | null = null
    window.__app.bridge.root.scene.traverse((object: { name: string; visible: boolean; userData: { place?: { toArray(): number[] } } }) => {
      if (object.name === wanted && object.visible && object.userData.place) point = object.userData.place.toArray()
    })
    return point as number[] | null
  }, name)

const shared = (a: Room, b: Room): number => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))

/** Where the top of what a shape draws begins, from the shape's own place in the scene and in the shape's own frame: so far to its west and to its north (both below nought), and so high. */
interface DrawnCorner {
  west: number
  north: number
  top: number
}

/**
 * The north-west corner of the top of what each shape draws, by the shape: read from the shape's own object in
 * the scene. THE TOP is the top of the solid it draws: for a plain shape the height its size names; a picture
 * whose parts rise out of its tile (a cloud service in its maker's icon) stands higher, and a sign stands at that
 * height. THE CORNER is of all that the shape draws as its body, the solid with what is inked and glazed on it
 * (the meshes that lead its object and take the scene's light): for a shape that fills its box the box's corner;
 * a picture that is drawn smaller than its box (a speech bubble, whose tail has the box's south side) begins
 * further in, and a sign stands there.
 */
const drawnCorners = (page: Page) =>
  page.evaluate(() => {
    const root = window.__app.bridge.root
    const corners: Record<string, DrawnCorner> = {}
    for (const id of Object.keys(window.__app.useDoc.getState().doc.nodes)) {
      const parts = root.scene.getObjectByName(`node:${id}`)?.children ?? []
      const solid = parts[0]
      if (!solid?.geometry) continue
      solid.geometry.computeBoundingBox()
      const corner = { west: Infinity, north: Infinity, top: solid.position.y + solid.scale.y * solid.geometry.boundingBox.max.y }
      for (const part of parts) {
        if (!part.isMesh || !part.visible || !part.receiveShadow) break
        part.geometry.computeBoundingBox()
        corner.west = Math.min(corner.west, part.position.x + part.scale.x * part.geometry.boundingBox.min.x)
        corner.north = Math.min(corner.north, part.position.z + part.scale.z * part.geometry.boundingBox.min.z)
      }
      corners[id] = corner
    }
    return corners
  }) as Promise<Record<string, DrawnCorner>>

/**
 * Where the north-west corner of the top of what a shape draws is seen, in pixels of the stage: reckoned from
 * the document and the shape's own object in the scene (its place, and the corner of what it draws), never from
 * what a sign says of itself.
 */
const cornerOnStage = async (page: Page, id: string) =>
  page.evaluate(([shape, { west, north, top }]) => {
    const root = window.__app.bridge.root
    const node = window.__app.useDoc.getState().doc.nodes[shape] as { rotation?: number }
    const turn = ((node.rotation ?? 0) * Math.PI) / 180
    const [x, y, z] = root.scene.getObjectByName(`node:${shape}`).matrixWorld.elements.slice(12, 15)
    const seen = root.camera.position.clone().set(x + west * Math.cos(turn) - north * Math.sin(turn), y + top, z + west * Math.sin(turn) + north * Math.cos(turn)).project(root.camera)
    return { x: (seen.x * 0.5 + 0.5) * root.size.width, y: (0.5 - seen.y * 0.5) * root.size.height }
  }, [id, (await drawnCorners(page))[id]] as const) as Promise<{ x: number; y: number }>

/** So many drawings of the page go by. */
const drawingsPass = (page: Page, count: number) =>
  page.evaluate(
    (owed) =>
      new Promise<void>((done) => {
        const next = () => (--owed > 0 ? requestAnimationFrame(next) : done())
        requestAnimationFrame(next)
      }),
    count,
  )

/** The middle of the mark of the stop, in the window: null where none is drawn. */
const stopSign = (page: Page) =>
  page.evaluate(() => {
    const stage = window.__app.bridge.root.gl.domElement.getBoundingClientRect()
    const signs: { x: number; y: number }[] = []
    window.__app.bridge.root.scene.traverse((object: { name: string; visible: boolean; userData: { box?: { x: number; y: number; width: number; height: number } | null } }) => {
      const box = object.userData.box
      if (object.name === 'break:stopped' && object.visible && box) signs.push({ x: stage.left + box.x + box.width / 2, y: stage.top + box.y + box.height / 2 })
    })
    return signs[0] ?? null
  })

/** What the page saw of the mark of the stop, drawing by drawing: the places it stood in, and the shapes the pointer lit. */
interface StopSeen {
  places: string[]
  lit: string[]
}

/** From here on the page itself writes down, once a drawing, where the mark of the stop stands and which shape the pointer lights. */
const watchStop = (page: Page) =>
  page.evaluate(() => {
    const seen = { places: new Set<string>(), lit: new Set<string>(), on: true }
    ;(window as unknown as { __stop: typeof seen }).__stop = seen
    const read = () => {
      if (!seen.on) return
      let place = 'nowhere'
      window.__app.bridge.root.scene.traverse((object: { name: string; visible: boolean; userData: { box?: { x: number; y: number } | null } }) => {
        const box = object.userData.box
        if (object.name === 'break:stopped' && object.visible && box) place = `${Math.round(box.x)},${Math.round(box.y)}`
      })
      seen.places.add(place)
      const lit = window.__app.useUI.getState().hoveredNodeId as string | null
      if (lit !== null) seen.lit.add(lit)
      requestAnimationFrame(read)
    }
    read()
  })
/** What it wrote down since, and it writes no more. */
const stopSeen = (page: Page) =>
  page.evaluate(() => {
    const seen = (window as unknown as { __stop: { places: Set<string>; lit: Set<string>; on: boolean } }).__stop
    seen.on = false
    return { places: [...seen.places], lit: [...seen.lit] }
  }) as Promise<StopSeen>

/** The pointer travels as a hand’s does: steps of 5 px, a drawing after each. */
async function travel(page: Page, from: { x: number; y: number }, to: { x: number; y: number }): Promise<void> {
  const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 5))
  for (let step = 1; step <= steps; step++) {
    await page.mouse.move(from.x + ((to.x - from.x) * step) / steps, from.y + ((to.y - from.y) * step) / steps)
    await drawingsPass(page, 1)
  }
}

test.describe('a breakpoint on a shape', () => {
  test('a right click sets one in Story: the telling stops as the work arrives there, says so for as long as it stands, and goes on with P', async ({ page }) => {
    const errors = await openApp(page, `${TICKET}&view=story`)
    await runIsReady(page)

    await rightClick(page, 'Coding agent')
    // The row shows the chord a Mac reaches without fn (Option+P there; Alt+P on this machine): F9 sets one too and is not the key taught.
    await expect(menuRow(page, 'Set a breakpoint').locator('.k-kbd__key')).toHaveText(['Alt', 'P'])
    await menuRow(page, 'Set a breakpoint').click()
    await expect.poll(() => marks(page)).toEqual(['break:0'])

    // The story plays its first step and stops, with the work at the shape.
    await playToStop(page)
    expect((await run(page)).beat).toBe(0)
    await expect(message(page, 'Paused at Coding agent: Fix the login timeout.').first()).toBeVisible()
    await expect.poll(() => marks(page)).toEqual(['break:stopped'])
    // For as long as the run stands there: far longer than a message of its length lives.
    await page.waitForTimeout(6000)
    await expect(message(page, 'Paused at Coding agent: Fix the login timeout.').first()).toBeVisible()

    // The same menu says what a press will do now, and how to be rid of them all.
    await rightClick(page, 'Coding agent')
    await expect(menuRow(page, 'Clear the breakpoint')).toBeVisible()
    await expect(menuRow(page, 'Clear all breakpoints')).toBeVisible()
    await page.keyboard.press('Escape')

    // Space goes on: the sentence goes, and the telling does not stop there again.
    await page.keyboard.press(PLAY_KEY)
    await expect(message(page, 'Paused at Coding agent')).toHaveCount(0)
    await expect.poll(async () => (await run(page)).beat, { timeout: 30_000 }).toBeGreaterThan(0)
    expect(errors).toEqual([])
  })

  test('is the tab’s, not the drawing’s: no undo step and no word in the drawing; there again after a reload, and not on another drawing', async ({ page }) => {
    // The bare address: the drawing this browser keeps (an example opened by its link is made anew each time).
    const errors = await openApp(page, 'mode=2d&view=build')
    await take(page, 'Partner')
    const before = (await shapeNamed(page, 'Partner')).position
    // A change of the drawing, so that the browser keeps this very drawing; then the breakpoint.
    await page.keyboard.press('ArrowRight')
    await expect.poll(async () => (await shapeNamed(page, 'Partner')).position.x).not.toBe(before.x)
    await page.keyboard.press('F9')
    await expect.poll(() => marks(page)).toEqual(['break:0'])
    expect(JSON.stringify(await page.evaluate(() => window.__app.useDoc.getState().doc))).not.toMatch(/breakpoint/i)

    // Ctrl+Z undoes the last change of the drawing, and not the breakpoint.
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(async () => (await shapeNamed(page, 'Partner')).position.x).toBe(before.x)
    expect(await marks(page)).toEqual(['break:0'])
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect.poll(async () => (await shapeNamed(page, 'Partner')).position.x).not.toBe(before.x)

    // What the browser kept comes back as the same drawing, with its breakpoint.
    const kept = await drawingId(page)
    await page.waitForTimeout(1500)
    await page.reload()
    await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
    expect(await drawingId(page)).toBe(kept)
    await expect.poll(() => marks(page)).toEqual(['break:0'])

    // Another drawing has none.
    await page.goto('/?sample=tiny&mode=2d')
    await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
    expect(await drawingId(page)).not.toBe(kept)
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
    expect(await marks(page)).toEqual([])
    expect(errors).toEqual([])
  })

  test('at 16x a load stops at the very moment the first piece of work arrives, and after Space at the next arrival', async ({ page }) => {
    const errors = await openApp(page, `${TICKET}&view=simulate`)
    await runIsReady(page)
    await take(page, 'Reviewer')
    await page.keyboard.press('F9')
    await expect.poll(() => marks(page)).toEqual(['break:0'])
    for (let presses = 0; presses < 8 && (await run(page)).speed < 16; presses++) await page.keyboard.press('.')
    expect((await run(page)).speed).toBe(16)

    const arrivals = await arrivalsAt(page, 'Reviewer')
    expect(arrivals.length).toBeGreaterThan(1)
    expect(await playToStop(page)).toBe(arrivals[0])
    await expect(message(page, 'Paused at Reviewer: ').first()).toBeVisible()
    await expect.poll(() => marks(page)).toEqual(['break:stopped'])
    expect(await playToStop(page)).toBe(arrivals[1])
    expect(errors).toEqual([])
  })

  test('in Basic a right click sets one too: the data flow pauses in the frame in which a packet arrives there, and with them all cleared it pauses for nothing', async ({ page }) => {
    const errors = await openApp(page, 'sample=event-pipeline&app=basic&mode=2d')
    const analytics = await shapeNamed(page, 'Analytics')
    await rightClick(page, 'Analytics')
    await expect(menuRow(page, 'Set a breakpoint').locator('.k-kbd__key')).toHaveText(['Alt', 'P'])
    await menuRow(page, 'Set a breakpoint').click()
    await expect.poll(() => marks(page)).toEqual(['break:0'])

    const flowPlays = () => page.evaluate(() => window.__app.sim.useSim.getState().playing as boolean)
    await page.keyboard.press(PLAY_KEY)
    await expect.poll(flowPlays).toBe(true)
    // Looked for in every frame: the flow stands in the very step that carried a packet to the shape.
    const stopped = await page.waitForFunction(
      (id) => {
        const { useSim, flowEngine } = window.__app.sim
        return useSim.getState().playing ? null : { clock: flowEngine.stats.time as number, arrived: flowEngine.arrivedAt(id) as number | undefined }
      },
      analytics.id,
      { timeout: 75_000 },
    )
    const { clock, arrived } = (await stopped.jsonValue())!
    expect(arrived).toBe(clock)
    await expect(message(page, 'Paused at Analytics: a packet arrived.').first()).toBeVisible()
    await expect.poll(() => marks(page)).toEqual(['break:stopped'])

    // "Clear all breakpoints" by its key: the sentence goes with the sign; then Space goes on, and with none set the flow pauses for nothing.
    await page.keyboard.press('ControlOrMeta+Shift+F9')
    await expect(message(page, 'Cleared the breakpoint.').first()).toBeVisible()
    await expect.poll(() => marks(page)).toEqual([])
    await page.keyboard.press(PLAY_KEY)
    await expect(message(page, 'Paused at Analytics')).toHaveCount(0)
    await page.waitForTimeout(3000)
    expect(await flowPlays()).toBe(true)
    expect(errors).toEqual([])
  })

  test('no name is left out for a sign: with a breakpoint set on a shape and with it cleared again, every name the stage showed before is there', async ({ page }) => {
    // In 3D, where the stage draws a readable name beside every shape whose own letters are too small.
    const errors = await openApp(page, 'sample=ticket-to-pull-request&mode=3d&view=build')
    /** The readable names the stage draws, by their shapes. */
    const names = () =>
      page.evaluate(() => {
        const shown: string[] = []
        window.__app.bridge.root.scene.traverse((object: { name: string; visible: boolean; parent: { visible: boolean; parent: unknown } | null; material?: { uniforms?: { opacity?: { value: number } } } }) => {
          if (!/^name:/.test(object.name) || (object.material?.uniforms?.opacity?.value ?? 1) <= 0.05) return
          for (let above: { visible: boolean; parent: unknown } | null = object; above; above = above.parent as typeof above) if (!above.visible) return
          shown.push(object.name)
        })
        return shown.sort()
      })
    /** The pointer on an empty place of the stage, and nothing in hand: the names as they stand at rest. */
    const atRest = async () => {
      await page.keyboard.press('Escape')
      await page.mouse.move(700, 96)
      await page.waitForTimeout(700)
      return names()
    }
    const before = await atRest()
    expect(before.length).toBeGreaterThan(3)
    for (const shape of ['Coding agent', 'CI pipeline', 'Cloud computers']) {
      const { id } = await shapeNamed(page, shape)
      await page.evaluate((nodeId) => window.__app.useUI.getState().select({ nodeIds: [nodeId], edgeIds: [] }), id)
      await page.keyboard.press('F9')
      await expect.poll(() => marks(page)).toEqual(['break:0'])
      expect(await atRest(), `the names with a breakpoint on ${shape}`).toEqual(expect.arrayContaining(before))
      await page.keyboard.press('ControlOrMeta+Shift+F9')
      await expect.poll(() => marks(page)).toEqual([])
      expect(await atRest(), `the names after the breakpoint on ${shape} is cleared`).toEqual(expect.arrayContaining(before))
    }
    expect(errors).toEqual([])
  })

  test('far out, where a shape is smaller than its own name, the sign of “Partner” stands over the north-west corner of “Partner”, and the name of “Partner” is shown still: a sign never costs a name', async ({ page }) => {
    // As the example opens at 1280 x 720, in 3D: a shape is some 30 px on the page and its readable name, wider than the shape, stands over it: where the sign stands too.
    await page.setViewportSize({ width: 1280, height: 720 })
    const errors = await openApp(page, 'sample=agent-platform-2027&mode=3d&view=build')
    const { id } = await shapeNamed(page, 'Partner')
    const before = await roomOf(page, `name:${id}`)
    expect(before, 'the stage shows the readable name of “Partner” with no breakpoint').not.toBeNull()
    await page.evaluate((nodeId) => window.__app.useUI.getState().select({ nodeIds: [nodeId], edgeIds: [] }), id)
    await page.keyboard.press('F9')
    await expect.poll(() => marks(page)).toEqual(['break:0'])
    // Nothing in hand, the pointer on an empty place: the stage at rest.
    await page.keyboard.press('Escape')
    await page.mouse.move(700, 96)
    await page.waitForTimeout(900)
    const sign = await roomOf(page, 'break:0')
    if (!sign) throw new Error('No sign is drawn on “Partner”')
    // Its foot is on the shape's north-west corner, the sign 22 by 27 px over it. “Partner” is a picture, which draws a little less than its box: the corner reckoned here is of what the picture draws (the cases of a moving view hold a sign to that corner to half a pixel).
    const corner = await cornerOnStage(page, id)
    expect(Math.hypot(sign.x + sign.width / 2 - corner.x, sign.y + sign.height - corner.y), `the sign’s foot from the corner of what the shape draws ${JSON.stringify(corner)}`).toBeLessThanOrEqual(4)
    expect([sign.width, sign.height]).toEqual([22, 27])
    // The name is shown at rest: at a place clear of the sign where it has one; else beside its sign, slid east along its own row until the sign lies over its beginning alone; else where it stood with no sign, the sign drawn over that part of it.
    const name = await roomOf(page, `name:${id}`)
    expect(name, 'the readable name of “Partner” at rest, with the breakpoint set').not.toBeNull()
    if (name && before && shared(name, sign) > 0) {
      if (name.x > before.x) {
        // Beside its sign. It shares pixels with the sign, so it has slid less than the whole slide, which clears the sign.
        const { y, width, height } = before
        expect({ y: name.y, width: name.width, height: name.height }, 'a name beside its sign stands on the row it stood on with no sign').toEqual({ y, width, height })
        expect(sign.x, 'a name beside its sign: the sign begins no further east than the name, so it lies over the name’s beginning alone').toBeLessThanOrEqual(name.x)
        expect(sign.x + sign.width - name.x, 'a name beside its sign: the pixels of its width under the sign are no more than a third of it').toBeLessThanOrEqual(name.width / 3)
      } else expect(name, 'a name under the sign that has not slid stands where it stood with no sign').toEqual(before)
    }
    // The pointer on the shape moves the sign nowhere.
    const at = await shapeOnPage(page, id)
    await page.mouse.move(at.x, at.y, { steps: 12 })
    await page.waitForTimeout(600)
    expect(await roomOf(page, 'break:0'), 'the sign under the pointer’s shape').toEqual(sign)
    expect(errors).toEqual([])
  })

  test('a breakpoint on the first step of the flow stops the run at its start, once: F9 says what it set in the stage’s status line and in no message on the page, and Space goes on from the stop', async ({ page }) => {
    const errors = await openApp(page, `${TICKET}&view=simulate`)
    await runIsReady(page)
    // The first ticket is at "Coding agent" from the run's first moment.
    await take(page, 'Coding agent')
    await page.keyboard.press('F9')
    await expect.poll(() => marks(page)).toEqual(['break:0'])
    // A set is heard from the stage's own status line, after the selection's sentence, and is no message on the page: the mark says it.
    await expect(page.getByTestId('stage-status')).toContainText(', selected, breakpoint set')
    await expect(message(page, 'Breakpoint set on')).toHaveCount(0)
    await expect(page.locator('.chrome-toast')).toHaveCount(0)

    await page.keyboard.press(PLAY_KEY)
    await expect.poll(() => marks(page)).toEqual(['break:stopped'])
    expect(await run(page)).toMatchObject({ playing: false, time: 0 })
    await expect(message(page, ' Coding agent: ').first()).toBeVisible()
    // Space at that stop moves the clock: the run goes on, and stands next at a later moment.
    expect(await playToStop(page)).toBeGreaterThan(0)
    expect(errors).toEqual([])
  })

  test('at 1920 x 1080 the sign of the stop at “Reconcile” stands in ONE place for 120 drawings while the run stands, from the stop’s first drawing on, pinned to the very point of the diagram the plain sign was pinned to', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 })
    const errors = await openApp(page, 'sample=agent-platform-2027&mode=2d&view=simulate')
    await runIsReady(page)
    await rightClick(page, 'Reconcile')
    await menuRow(page, 'Set a breakpoint').click()
    await expect.poll(() => marks(page)).toEqual(['break:0'])
    const pinned = await pinnedPoint(page, 'break:0')
    await playToStop(page)
    await expect.poll(() => marks(page)).toEqual(['break:stopped'])

    // Read by the page itself, once a drawing: where the mark of the stop stands.
    const places = await page.evaluate(
      () =>
        new Promise<string[]>((done) => {
          const stood = new Set<string>()
          let drawings = 0
          const read = () => {
            window.__app.bridge.root.scene.traverse((object: { name: string; visible: boolean; userData: { box?: { x: number; y: number } | null } }) => {
              if (object.name !== 'break:stopped' || !object.visible) return
              const box = object.userData.box
              stood.add(box ? `${Math.round(box.x)},${Math.round(box.y)}` : 'nowhere')
            })
            if (++drawings < 120) requestAnimationFrame(read)
            else done([...stood])
          }
          requestAnimationFrame(read)
        }),
    )
    expect(places, `the places the mark stood in over 120 drawings: ${places.join(' | ')}`).toHaveLength(1)
    expect(places[0]).not.toBe('nowhere')
    // The larger sign is pinned to the very point of the diagram the plain sign was pinned to (the view changed meanwhile: the stage made room for the stop's card).
    expect(pinned, 'the point the plain sign was pinned to').not.toBeNull()
    expect(await pinnedPoint(page, 'break:stopped')).toEqual(pinned)
    expect(errors).toEqual([])
  })

  test('in Observe at 1280 x 720 the sign of the stop at “Review agent” stands in ONE place in every drawing while the pointer comes to it across “Self-learning loop”, whose name lights up on its way, and for sixty drawings after the pointer rests on it', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    const errors = await openApp(page, 'sample=ai-software-factory&mode=2d&view=observe')
    await runIsReady(page)
    // By keys, so that the pointer has been nowhere on the stage when the run stops: the shape in hand, the chord of its breakpoint, Space.
    const { id } = await shapeNamed(page, 'Review agent')
    await page.evaluate((shape) => window.__app.useUI.getState().select({ nodeIds: [shape], edgeIds: [] }), id)
    await page.keyboard.press('Alt+p')
    await expect.poll(() => marks(page)).toEqual(['break:0'])
    await playToStop(page)
    await expect.poll(() => marks(page)).toEqual(['break:stopped'])
    // The three beats of the stop’s sign are over.
    await viewAtRest(page)
    await drawingsPass(page, 120)
    const sign = await stopSign(page)
    if (!sign) throw new Error('No mark of the stop is drawn')

    // Through the shape beside it, whose lit name comes to lie by the sign. From 60 px beyond that shape’s middle, as seen from the sign.
    const neighbour = await shapeNamed(page, 'Self-learning\nloop')
    const middle = await shapeOnPage(page, neighbour.id)
    const far = Math.hypot(middle.x - sign.x, middle.y - sign.y)
    const beyond = { x: middle.x + ((middle.x - sign.x) / far) * 60, y: middle.y + ((middle.y - sign.y) / far) * 60 }
    await watchStop(page)
    await page.mouse.move(beyond.x, beyond.y)
    await travel(page, beyond, middle)
    await travel(page, middle, sign)
    await drawingsPass(page, 60)
    const { places, lit } = await stopSeen(page)
    expect(lit, 'the shapes the pointer lit on its way').toContain(neighbour.id)
    expect(places, `the places the mark stood in while the pointer came: ${places.join(' | ')}`).toHaveLength(1)
    expect(places[0]).not.toBe('nowhere')
    expect(errors).toEqual([])
  })

  test('before a room at 1440 x 820, with no shape in hand, the sign of the stop at “Review agent” stands in ONE place in every drawing while the pointer comes to it quickly from below left across shapes whose names light up, and for ninety drawings after it rests', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 820 })
    const errors = await openApp(page, 'sample=ai-software-factory&mode=2d&view=observe')
    await runIsReady(page)
    const { id } = await shapeNamed(page, 'Review agent')
    await page.evaluate((shape) => window.__app.useUI.getState().select({ nodeIds: [shape], edgeIds: [] }), id)
    await page.keyboard.press('Alt+p')
    await expect.poll(() => marks(page)).toEqual(['break:0'])
    await playToStop(page)
    await expect.poll(() => marks(page)).toEqual(['break:stopped'])
    await page.keyboard.press('Shift+5')
    await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().presenting as boolean)).toBe(true)
    // The room has taken the stage, and the three beats of the stop’s sign are over.
    await viewAtRest(page)
    await drawingsPass(page, 180)
    const sign = await stopSign(page)
    if (!sign) throw new Error('No mark of the stop is drawn')

    // Twelve quick moves, no drawing awaited between them.
    await page.mouse.move(0, 0)
    await watchStop(page)
    await page.mouse.move(sign.x - 90, sign.y + 70, { steps: 4 })
    await page.mouse.move(sign.x, sign.y, { steps: 8 })
    await drawingsPass(page, 90)
    const { places, lit } = await stopSeen(page)
    expect(lit.length, 'shapes the pointer lit on its way').toBeGreaterThan(0)
    expect(places, `the places the mark stood in while the pointer came and after it rested: ${places.join(' | ')}`).toHaveLength(1)
    expect(places[0]).not.toBe('nowhere')
    expect(errors).toEqual([])
  })
})

test.describe('the sign of a breakpoint while the view is moved: it stays on its shape', () => {
  /** One drawing of the stage: whether the view had moved since the one before, and how far each sign’s foot stood from its shape’s own north-west corner, in pixels (by its shape). */
  interface Drawing {
    moved: boolean
    off: Record<string, number>
  }
  type Recorder = { drawings: Drawing[] }
  /**
   * Shapes of “AI software factory” that nobody turned, each held to the north-west corner of what it draws. Two
   * are plain tiles, which fill their boxes; “Slack” and “Email” are speech bubbles, drawn smaller than their
   * boxes: their corner is the bubble’s, not the box’s; “AWS context” wears its maker’s icon, whose parts rise
   * out of its tile.
   */
  const MARKED = ['Short-term\nmemory', 'AWS context', 'File context', 'Slack', 'Email']

  /** Sets a breakpoint on each shape by its command, and lets every shape go. */
  async function setOn(page: Page, names: string[]): Promise<void> {
    for (const name of names) {
      const { id } = await shapeNamed(page, name)
      await page.evaluate(async (shape) => {
        window.__app.useUI.getState().select({ nodeIds: [shape], edgeIds: [] })
        await window.__app.runCommand('debug.breakpoint')
      }, id)
    }
    await page.evaluate(() => window.__app.useUI.getState().select({ nodeIds: [], edgeIds: [] }))
    await signsStand(page, names.length)
  }

  /** Every sign is drawn: within five seconds on a graphics card, within thirty where software draws beside other browsers. */
  async function signsStand(page: Page, count: number): Promise<void> {
    await expect.poll(() => marks(page), { timeout: (await drawnInSoftware(page)) ? 30_000 : 5_000 }).toHaveLength(count)
  }

  /**
   * From here on every drawing is written down as it ends, by TWO READINGS. THE CORNER is reckoned here from the
   * document and the shape’s own object in the scene (the corner of the top of what it draws: `drawnCorners`),
   * never from what the sign says of itself. THE FOOT is the middle of the lower edge of the room the sign says
   * it takes; in a drawing in which the view moved that room is a drawing old, and the foot is the point the
   * graphics card pins the sign to, seen by that drawing’s camera.
   */
  const record = async (page: Page) =>
    page.evaluate((corners) => {
      const root = window.__app.bridge.root
      const recorder: { drawings: { moved: boolean; off: Record<string, number> }[] } = { drawings: [] }
      ;(window as unknown as { __signs: typeof recorder }).__signs = recorder
      const after = root.scene.onAfterRender
      const point = root.camera.position.clone()
      let view = ''
      let frame = -1
      root.scene.onAfterRender = (...args: unknown[]) => {
        after?.(...args)
        if (root.gl.info.render.frame === frame) return
        frame = root.gl.info.render.frame
        type Box = { x: number; y: number; width: number; height: number }
        type Sign = { name: string; visible: boolean; parent: { matrixWorld: unknown }; userData: { standing?: { shape: string }; place?: unknown; box?: Box | null } }
        const { width, height } = root.size as { width: number; height: number }
        const seen = () => ({ x: (point.x * 0.5 + 0.5) * width, y: (0.5 - point.y * 0.5) * height })
        const now = [...root.camera.matrixWorldInverse.elements, ...root.camera.projectionMatrix.elements].join()
        const moved = view !== '' && now !== view
        view = now
        const nodes = window.__app.useDoc.getState().doc.nodes as Record<string, { rotation?: number }>
        const off: Record<string, number> = {}
        root.scene.traverse((object: Sign) => {
          const { standing, place, box } = object.userData
          if (!object.visible || !/^break:/.test(object.name) || !standing) return
          const turn = ((nodes[standing.shape].rotation ?? 0) * Math.PI) / 180
          const { west, north, top } = corners[standing.shape]
          const [x, y, z] = root.scene.getObjectByName(`node:${standing.shape}`).matrixWorld.elements.slice(12, 15)
          point.set(x + west * Math.cos(turn) - north * Math.sin(turn), y + top, z + west * Math.sin(turn) + north * Math.cos(turn)).project(root.camera)
          const corner = seen()
          let foot = box ? { x: box.x + box.width / 2, y: box.y + box.height } : null
          if (moved) {
            point.copy(place).applyMatrix4(object.parent.matrixWorld).project(root.camera)
            foot = seen()
          }
          off[standing.shape] = foot ? Math.hypot(foot.x - corner.x, foot.y - corner.y) : Number.POSITIVE_INFINITY
        })
        recorder.drawings.push({ moved, off })
      }
    }, await drawnCorners(page))
  /** The drawings written down since the last asking. */
  const drawn = (page: Page) => page.evaluate(() => (window as unknown as { __signs: Recorder }).__signs.drawings.splice(0)) as Promise<Drawing[]>

  /** The view rests and the stage has drawn nothing for thirty frames. */
  async function settled(page: Page): Promise<void> {
    await viewAtRest(page)
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          const info = window.__app.bridge.root.gl.info.render
          let was = info.frame
          let still = 0
          let looked = 0
          const look = () => {
            still = info.frame === was ? still + 1 : 0
            was = info.frame
            if (still >= 30 || ++looked > 900) resolve()
            else requestAnimationFrame(look)
          }
          requestAnimationFrame(look)
        }),
    )
  }

  /** A place of the ground that a hand can take: on the stage, as far from every shape as the stage has. */
  const ground = (page: Page) =>
    page.evaluate(() => {
      const root = window.__app.bridge.root
      const canvas = root.gl.domElement as HTMLCanvasElement
      const stage = canvas.getBoundingClientRect()
      const point = root.camera.position.clone()
      const middles = (Object.values(window.__app.useDoc.getState().doc.nodes) as Shape[]).map((shape) => {
        point.set(shape.position.x, 0, shape.position.z).project(root.camera)
        return { x: stage.left + (point.x * 0.5 + 0.5) * stage.width, y: stage.top + (0.5 - point.y * 0.5) * stage.height }
      })
      let best = { x: 0, y: 0, clear: -1 }
      for (let x = stage.left + 40; x < stage.right - 40; x += 20) {
        for (let y = stage.top + 40; y < stage.bottom - 40; y += 20) {
          if (document.elementFromPoint(x, y) !== canvas) continue
          const clear = Math.min(...middles.map((middle) => Math.hypot(middle.x - x, middle.y - y)))
          if (clear > best.clear) best = { x, y, clear }
        }
      }
      return { x: best.x, y: best.y, towards: Math.sign(stage.left + stage.width / 2 - best.x) || 1 }
    })

  /** A drag in thirty moves (or `moves`), a drawing after each: what is held is every drawing of a view that moves, so the moves are many. */
  async function pull(page: Page, from: { x: number; y: number }, by: { x: number; y: number }, button: 'left' | 'right', moves = 30): Promise<void> {
    await page.mouse.move(from.x, from.y)
    await page.mouse.down({ button })
    for (let move = 1; move <= moves; move++) {
      await page.mouse.move(from.x + (by.x * move) / moves, from.y + (by.y * move) / moves)
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)))
    }
    await page.mouse.up({ button })
  }

  /** The furthest a sign’s foot stood from its shape’s corner in any of the drawings, in pixels, and in which. */
  function furthestOff(drawings: Drawing[]): { px: number; where: string } {
    let worst = { px: 0, where: 'nowhere' }
    drawings.forEach((drawing, index) => {
      for (const [shape, px] of Object.entries(drawing.off)) if (px > worst.px) worst = { px, where: `${shape} in drawing ${index} of ${drawings.length}${drawing.moved ? ', the view moving' : ', the view still'}` }
    })
    return worst
  }

  /** Every sign stood on its corner, within half a pixel, in every one of the drawings, and the view moved in more than ten of them. */
  function expectOnTheirCorners(drawings: Drawing[], signs: number): void {
    expect(drawings.filter((drawing) => drawing.moved).length, 'drawings in which the view moved').toBeGreaterThan(10)
    for (const drawing of drawings) expect(Object.keys(drawing.off)).toHaveLength(signs)
    const worst = furthestOff(drawings)
    expect(worst.px, `the furthest a sign’s foot stood from its shape’s corner: ${worst.where}`).toBeLessThanOrEqual(0.5)
  }

  test('flat: through a drag of the ground and ten notches of the wheel, there and back, every sign’s foot stands on its shape’s north-west corner in every drawing, the view moving or still', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    const errors = await openApp(page, 'sample=ai-software-factory&mode=2d')
    await setOn(page, MARKED)
    await settled(page)
    await record(page)
    const at = await ground(page)
    await page.evaluate(() => window.__app.bridge.root.invalidate())
    await settled(page)
    await drawn(page)
    const moves: Drawing[][] = []
    await pull(page, at, { x: 300 * at.towards, y: 0 }, 'left')
    await settled(page)
    moves.push(await drawn(page))
    await pull(page, { x: at.x + 300 * at.towards, y: at.y }, { x: -300 * at.towards, y: 0 }, 'left')
    await settled(page)
    moves.push(await drawn(page))
    for (const notch of [-100, 100]) {
      await page.mouse.move(640, 400)
      for (let turn = 0; turn < 10; turn++) {
        await page.mouse.wheel(0, notch)
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      }
      await settled(page)
      moves.push(await drawn(page))
    }
    for (const drawings of moves) expectOnTheirCorners(drawings, MARKED.length)
    expect(errors).toEqual([])
  })

  test('in 3D: through a turn and back every sign’s foot stands on its shape’s north-west corner in every drawing: the sign goes round with its corner', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    const errors = await openApp(page, 'sample=ai-software-factory&mode=3d')
    await setOn(page, MARKED)
    await settled(page)
    await record(page)
    const at = await ground(page)
    for (const way of [1, -1]) {
      await page.evaluate(() => window.__app.bridge.root.invalidate())
      await settled(page)
      await drawn(page)
      const from = way === 1 ? at : { x: at.x + 240 * at.towards, y: at.y + 40 }
      await pull(page, from, { x: way * 240 * at.towards, y: way * 40 }, 'right')
      await settled(page)
      expectOnTheirCorners(await drawn(page), MARKED.length)
    }
    expect(errors).toEqual([])
  })

  test.describe('at a Mac’s size, where a shape of “AI software factory” is smaller than its own name in 3D', () => {
    test.use({ viewport: { width: 1440, height: 820 }, deviceScaleFactor: 2 })

    /** Where the middle of a shape’s top face is seen: where a hand presses a shape in 3D, on whatever layer it stands. */
    const topOnPage = (page: Page, id: string) =>
      page.evaluate((nodeId) => {
        const root = window.__app.bridge.root
        const node = window.__app.useDoc.getState().doc.nodes[nodeId] as { size?: { height?: number } }
        const [x, y, z] = root.scene.getObjectByName(`node:${nodeId}`).matrixWorld.elements.slice(12, 15)
        const stage = root.gl.domElement.getBoundingClientRect()
        const seen = root.camera.position.clone().set(x, y + (node.size?.height ?? 0), z).project(root.camera)
        return { x: stage.left + (seen.x * 0.5 + 0.5) * stage.width, y: stage.top + (0.5 - seen.y * 0.5) * stage.height }
      }, id) as Promise<{ x: number; y: number }>

    /**
     * Sets a breakpoint on each shape as a hand does: the pointer travels to it, a click, Option+P; then Escape lets the last one go. The pointer ends on the last shape.
     * Where the click met something that lay over the shape (a card of the shape the pointer came across, a shape in front), the shape is taken by its name: what is held is where the signs stand, not the press.
     */
    async function setByHand(page: Page, names: string[]): Promise<{ x: number; y: number }> {
      let at = { x: 5, y: 5 }
      for (const name of names) {
        const { id } = await shapeNamed(page, name)
        const to = await topOnPage(page, id)
        await travel(page, at, to)
        await page.mouse.click(to.x, to.y)
        await drawingsPass(page, 15)
        await page.evaluate((shape) => {
          const ui = window.__app.useUI.getState()
          if (ui.selection.nodeIds.length !== 1 || ui.selection.nodeIds[0] !== shape) ui.select({ nodeIds: [shape], edgeIds: [] })
        }, id)
        await page.keyboard.press('Alt+KeyP')
        await drawingsPass(page, 20)
        at = to
      }
      await page.keyboard.press('Escape')
      await signsStand(page, names.length)
      return at
    }

    test('in 3D, the breakpoints set as a hand sets them: through a drag that drives the drawing over the stage’s edge and through a turn, each with its way back, every sign’s foot stands on its shape’s north-west corner in every drawing, and at the rests too', async ({ page }) => {
      const errors = await openApp(page, 'sample=ai-software-factory&mode=3d')
      // Five shapes pressed by a travelling pointer and four drags, a drawing awaited after every move, at twice the pixels: where software draws, beside other browsers, that takes minutes.
      if (await drawnInSoftware(page)) test.setTimeout(360_000)
      const last = await setByHand(page, MARKED)
      await settled(page)
      await record(page)
      const at = await ground(page)
      await travel(page, last, at)
      const moves = [
        { by: { x: 300 * at.towards, y: 0 }, button: 'left' },
        { by: { x: 240 * at.towards, y: 40 }, button: 'right' },
      ] as const
      for (const { by, button } of moves) {
        for (const way of [1, -1]) {
          await page.evaluate(() => window.__app.bridge.root.invalidate())
          await settled(page)
          await drawn(page)
          const from = way === 1 ? at : { x: at.x + by.x, y: at.y + by.y }
          await pull(page, from, { x: way * by.x, y: way * by.y }, button)
          await settled(page)
          const drawings = await drawn(page)
          expectOnTheirCorners(drawings, MARKED.length)
          expect(drawings.at(-1)?.moved, 'the last drawing of the rest is a still one').toBe(false)
        }
      }
      expect(errors).toEqual([])
    })

    test('in Observe, where a run stops at “Source control”, the stopped shape’s own readable name is in sight at the stop and stays, the stop’s sign on its corner: the name of a sign’s own shape takes its turn before its neighbours’', async ({ page }) => {
      const errors = await openApp(page, 'sample=ai-software-factory&mode=3d&view=observe')
      await runIsReady(page)
      // By keys, so that the pointer has been nowhere on the stage; then nothing in hand: the name held is an ordinary one.
      const { id } = await shapeNamed(page, 'Source control')
      await page.evaluate((shape) => window.__app.useUI.getState().select({ nodeIds: [shape], edgeIds: [] }), id)
      await page.keyboard.press('Alt+p')
      await expect.poll(() => marks(page)).toEqual(['break:0'])
      await page.evaluate(() => window.__app.useUI.getState().select({ nodeIds: [], edgeIds: [] }))
      await playToStop(page)
      // The names try their places again when the run has stood for a second: the name is looked for until it is there.
      await expect.poll(() => roomOf(page, `name:${id}`), 'the readable name of “Source control” at the stop').not.toBeNull()
      // The sign's box and the corner are two readings: both of a view that stands (in software the view still eases when the run has stopped).
      await viewAtRest(page)
      const sign = await roomOf(page, 'break:stopped')
      if (!sign) throw new Error('No stop’s sign is drawn')
      const corner = await cornerOnStage(page, id)
      expect(Math.hypot(sign.x + sign.width / 2 - corner.x, sign.y + sign.height - corner.y), 'the stop’s sign’s foot from the corner of “Source control”').toBeLessThanOrEqual(4)
      // And it stays while the run stands.
      await drawingsPass(page, 60)
      expect(await roomOf(page, `name:${id}`), 'the name sixty drawings on').not.toBeNull()
      expect(errors).toEqual([])
    })
  })
})

test.describe('the breakpoint’s row in the list of commands, and the clears', () => {
  /** The rows of the list of commands (as e2e/run-watch-window.spec.ts reads them: a view may have a list of its own on the page). */
  const rowsOfList = (page: Page) => page.locator('.palette__rows [role="option"]')

  /** In Simulate, a breakpoint by its key on “Reviewer”, which stays selected, and the load played to its first stop there. */
  async function toTheStopAtReviewer(page: Page): Promise<string[]> {
    const errors = await openApp(page, `${TICKET}&view=simulate`)
    await runIsReady(page)
    await take(page, 'Reviewer')
    await page.keyboard.press('Alt+p')
    await expect.poll(() => marks(page)).toEqual(['break:0'])
    await playToStop(page)
    await expect(message(page, 'Paused at Reviewer: ').first()).toBeVisible()
    await expect.poll(() => marks(page)).toEqual(['break:stopped'])
    return errors
  }

  test('THE ROW SAYS WHAT A PRESS WILL DO: on a shape that has a breakpoint the row “Clear the breakpoint” says under its title that the run no longer pauses there', async ({ page }) => {
    const errors = await toTheStopAtReviewer(page)
    await page.keyboard.press('ControlOrMeta+k')
    await expect(rowsOfList(page).first()).toBeVisible()
    await page.keyboard.type('breakpoint')
    // The row is read by its title, wherever it stands in the list.
    const row = rowsOfList(page).filter({ has: page.locator('.palette__title', { hasText: /^Clear the breakpoint$/ }) })
    await expect(row.locator('.palette__hint')).toHaveText('The run no longer pauses when work arrives here')
    await page.keyboard.press('Escape')
    await expect(rowsOfList(page)).toHaveCount(0)
    expect(await marks(page), 'the breakpoint stands').toEqual(['break:stopped'])
    expect(errors).toEqual([])
  })

  test('CLEAR ALL SAYS HOW TO PUT THEM BACK, ITS OWN KEY DOES, AND THE STOP’S SENTENCE GOES AND COMES WITH ITS SIGN: Undo brings no breakpoint back', async ({ page }) => {
    const errors = await toTheStopAtReviewer(page)
    const stood = await run(page)
    // Option+Shift+P: every sign goes, and the stop's sentence with its sign, though the run stands where it stood.
    await page.keyboard.press('Alt+Shift+KeyP')
    await expect.poll(() => marks(page)).toEqual([])
    await expect(page.getByText(/^Cleared the breakpoint\. .+ puts it back\.$/).first()).toBeVisible()
    await expect(message(page, 'Paused at Reviewer')).toHaveCount(0)
    expect(await run(page), 'the playhead and the run, after the clear').toEqual(stood)
    // Undo is the drawing's: it brings no breakpoint back.
    await page.keyboard.press('ControlOrMeta+z')
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
    expect(await marks(page), 'after Undo').toEqual([])
    // The same key puts it back: the sign of the stop, and the stop's sentence with it.
    await page.keyboard.press('Alt+Shift+KeyP')
    await expect.poll(() => marks(page)).toEqual(['break:stopped'])
    await expect(message(page, 'The breakpoint is back.').first()).toBeVisible()
    await expect(message(page, 'Paused at Reviewer: ').first()).toBeVisible()
    expect(await run(page), 'the playhead and the run, with the breakpoint back').toEqual(stood)
    expect(errors).toEqual([])
  })

  const PUT_BACK = 'Put the cleared breakpoints back'
  /** The sentence of “Clear all breakpoints” for one breakpoint: it names the key that puts it back, as that key is written here. */
  const CLEARED_ONE = /^Cleared the breakpoint\. .+ puts it back\.$/

  /** The list of commands opened by its key, with these words typed. */
  async function listFor(page: Page, words: string): Promise<void> {
    await page.keyboard.press('ControlOrMeta+k')
    await expect(rowsOfList(page).first()).toBeVisible()
    await page.keyboard.type(words)
  }

  /**
   * The road on which the fault was met: “AI software factory” in Observe, “All the work”, a press on “Review agent”, Option+P, and Space twice:
   * the run stands at its second pause there.
   */
  async function toTheSecondPauseAtReviewAgent(page: Page): Promise<string[]> {
    const errors = await openApp(page, 'sample=ai-software-factory&mode=2d&view=observe')
    await runIsReady(page)
    await page.getByText('All the work', { exact: true }).first().click()
    await page.waitForFunction(
      () => {
        const state = window.__app.factory.useRun.getState()
        return state.part === 'load' && state.status === 'ready' && state.run !== null
      },
      null,
      { timeout: 75_000 },
    )
    await take(page, 'Review agent')
    await page.keyboard.press('Alt+p')
    await expect.poll(() => marks(page)).toEqual(['break:0'])
    await playToStop(page)
    await playToStop(page)
    await expect(message(page, 'Paused at Review agent: ').first()).toBeVisible()
    await expect.poll(() => marks(page)).toEqual(['break:stopped'])
    return errors
  }

  test('AFTER A CLEAR “put back” IS THE WAY BACK: at a pause in Observe the list leads with “Put the cleared breakpoints back”, the window’s row right under it, and Return brings the breakpoint back: its sign where it stood, the stop’s sentence, the view and the playhead as they were', async ({ page }) => {
    const errors = await toTheSecondPauseAtReviewAgent(page)
    // The three beats of the stop's sign are over: its place is read at rest.
    await viewAtRest(page)
    await drawingsPass(page, 120)
    const view = () => page.evaluate(() => window.__app.useUI.getState().factoryView as string)
    const stood = { run: await run(page), sign: await stopSign(page), view: await view() }
    if (!stood.sign) throw new Error('No mark of the stop is drawn')
    expect(stood.view).toBe('observe')
    await page.keyboard.press('Alt+Shift+KeyP')
    await expect.poll(() => marks(page)).toEqual([])
    await expect(page.getByText(CLEARED_ONE).first()).toBeVisible()
    // The message's own words: the row of the breakpoints leads, and the row that would take the run off the stage stands under it.
    await listFor(page, 'put back')
    await expect(rowsOfList(page).nth(0).locator('.palette__title')).toHaveText(PUT_BACK)
    await expect(rowsOfList(page).nth(1).locator('.palette__title')).toHaveText('Put the window back as it opens')
    await page.keyboard.press('Enter')
    await expect.poll(() => marks(page)).toEqual(['break:stopped'])
    await expect(message(page, 'The breakpoint is back.').first()).toBeVisible()
    await expect(message(page, 'Paused at Review agent: ').first()).toBeVisible()
    expect(await view(), 'the view').toBe('observe')
    expect(await run(page), 'the playhead and the run').toEqual(stood.run)
    await viewAtRest(page)
    await drawingsPass(page, 120)
    const sign = await stopSign(page)
    if (!sign) throw new Error('No mark of the stop is drawn after the breakpoint is back')
    // Another seat of the sign is tens of pixels away: a pixel tells them apart.
    expect(Math.hypot(sign.x - stood.sign.x, sign.y - stood.sign.y), 'how far the sign stands from where it stood').toBeLessThan(1)
    expect(errors).toEqual([])
  })

  test('AFTER A CLEAR THE THING’S OWN NAME FINDS THE WAY BACK: “all breakpoints” lists “Put the cleared breakpoints back” and nothing else, and Return brings the breakpoint back', async ({ page }) => {
    const errors = await toTheStopAtReviewer(page)
    await page.keyboard.press('Alt+Shift+KeyP')
    await expect.poll(() => marks(page)).toEqual([])
    await listFor(page, 'all breakpoints')
    await expect(rowsOfList(page).locator('.palette__title')).toHaveText([PUT_BACK])
    await page.keyboard.press('Enter')
    await expect.poll(() => marks(page)).toEqual(['break:stopped'])
    await expect(message(page, 'The breakpoint is back.').first()).toBeVisible()
    await expect(message(page, 'Paused at Reviewer: ').first()).toBeVisible()
    expect(errors).toEqual([])
  })

  test('THE SENTENCE THAT NAMES THE KEY GOES WHEN THE WAY BACK ENDS: after a clear, Option+P on another shape: “… puts it back.” no longer stands beside the new breakpoint’s sign, and is off the page within thirty drawings; cleared again, that deed says its own sentence', async ({ page }) => {
    const errors = await toTheStopAtReviewer(page)
    // The other shape is in hand BEFORE the clear: between the sentence and the end of its way back lie two keys and nothing slow.
    await take(page, 'Coding agent')
    await page.keyboard.press('Alt+Shift+KeyP')
    await expect.poll(() => marks(page)).toEqual([])
    await expect(page.getByText(CLEARED_ONE).first()).toBeVisible()
    // From here on the page itself writes down, once a drawing, whether the sentence stands (a message that is fading out has been taken back) and whether a sign is drawn.
    await page.evaluate(() => {
      const seen = { stoodAlone: 0, stoodBesideASign: 0, signAlone: 0, inThePageAtTheEnd: false, on: true }
      ;(window as unknown as { __wayBack: typeof seen }).__wayBack = seen
      const sentences = (among: string) => [...document.querySelectorAll(among)].filter((message) => /puts it back\.$/.test(message.querySelector('.chrome-toast__text')?.textContent ?? ''))
      const read = () => {
        seen.inThePageAtTheEnd = sentences('.chrome-toast').length > 0
        if (!seen.on) return
        const stands = sentences('.chrome-toast:not([data-leaving])').length > 0
        let signs = 0
        window.__app.bridge.root.scene.traverse((object: { name: string; visible: boolean }) => {
          if (/^break:/.test(object.name) && object.visible) signs++
        })
        if (stands && signs > 0) seen.stoodBesideASign++
        else if (stands) seen.stoodAlone++
        else if (signs > 0) seen.signAlone++
        requestAnimationFrame(read)
      }
      read()
    })
    await drawingsPass(page, 3)
    await page.keyboard.press('Alt+p')
    await expect.poll(() => marks(page)).toEqual(['break:0'])
    await drawingsPass(page, 30)
    const seen = await page.evaluate(() => {
      const seen = (window as unknown as { __wayBack: { stoodAlone: number; stoodBesideASign: number; signAlone: number; inThePageAtTheEnd: boolean; on: boolean } }).__wayBack
      seen.on = false
      return seen
    })
    expect(seen.stoodAlone, 'drawings in which the sentence stood before the key').toBeGreaterThan(0)
    // The sentence is taken back in the change that ends the way back, and the page marks it as leaving in its next drawings, on a loaded machine as late as the third, and fades it out. Ten drawings, a sixth of a second, are still “at once”: left standing, it stands beside the sign in every drawing, to the end of its four seconds.
    expect(seen.stoodBesideASign, 'drawings in which the sentence stands beside the new sign').toBeLessThanOrEqual(10)
    expect(seen.signAlone, 'drawings of the new sign with no such sentence').toBeGreaterThan(0)
    expect(seen.inThePageAtTheEnd, 'the sentence is still in the page thirty drawings after the sign').toBe(false)
    // What is cleared next says its own sentence, which names no key.
    await page.keyboard.press('Alt+p')
    await expect.poll(() => marks(page)).toEqual([])
    await expect(page.getByText('Cleared the breakpoint.', { exact: true }).first()).toBeVisible()
    expect(errors).toEqual([])
  })
})

test.describe('a breakpoint that an agent set', () => {
  test('goes when the person opens a recorded run: the one that the person set stands alone, the page says how many went, and without it the recorded run plays to its end', async ({ page }) => {
    const errors = await openApp(page, `${TICKET}&view=observe`)
    await runIsReady(page)
    const ci = (await shapeNamed(page, 'CI pipeline')).id
    const others = await page.evaluate((last) => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; kind: string }>).filter((node) => !['zone', 'text', 'note'].includes(node.kind) && node.id !== last).map((node) => node.id), ci)
    expect(others.length).toBe(12)

    // An agent sets a breakpoint on every shape, as the server relays its actions: CI pipeline last, which stays selected.
    const answers = await page.evaluate(async (ids) => ((await window.__app.remote.applyAndTell(ids.map((shape) => ({ type: 'breakpoint', do: 'set', shape })))) as Array<{ did: string }>).map((one) => one.did), [...others, ci])
    expect(answers).toEqual(Array.from({ length: 13 }, () => 'done'))
    await expect.poll(async () => (await marks(page)).length).toBe(13)
    // The person makes that one their own: their key clears it, and sets it again.
    await page.keyboard.press('Alt+p')
    await expect.poll(async () => (await marks(page)).length).toBe(12)
    await page.keyboard.press('Alt+p')
    await expect.poll(async () => (await marks(page)).length).toBe(13)

    // The person opens the made-up recorded run: their own breakpoint stands alone, and the page says how many went.
    await page.locator('[data-testid="traces-made-up"]').click()
    await page.locator('[data-testid="traces-open"]').click()
    await page.waitForFunction(() => window.__app.factory.useRun.getState().run?.source === 'recorded')
    await expect.poll(() => marks(page)).toEqual(['break:0'])
    await expect(page.getByText('12 breakpoints that your agent set were cleared: while a recorded run is open, breakpoints are yours alone.', { exact: true }).first()).toBeVisible()
    expect(await page.evaluate(() => window.__app.remote.currentViewState().breakpoints)).toEqual({ count: 1, shapes: [ci] })

    // Their own key clears all, which is that one; the recorded run then plays from its start to its end and pauses nowhere before (at its fastest: the play is long).
    await page.keyboard.press('Alt+Shift+p')
    await expect.poll(() => marks(page)).toEqual([])
    await page.evaluate(async () => {
      window.__app.factory.useRun.getState().setSpeed(Number.MAX_VALUE)
      await window.__app.remote.applyAndTell([{ type: 'playback', do: 'restart' }, { type: 'playback', do: 'play' }])
    })
    const stood = await page.waitForFunction(
      () => {
        const run = window.__app.factory.useRun.getState()
        return !run.playing && run.time > 0 ? { at: run.time as number, end: run.run.ended as number } : false
      },
      null,
      { timeout: 80_000 },
    )
    const { at, end } = (await stood.jsonValue()) as { at: number; end: number }
    expect(Math.round(at)).toBe(Math.round(end))
    expect(await marks(page)).toEqual([])
    expect(errors).toEqual([])
  })
})
