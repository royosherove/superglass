import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { DOTS_UP_TO } from '../src/hoverFlow/large.ts'
import { BEAT_MS } from '../src/hoverFlow/pace.ts'
import { openApp, ui, viewAtRest } from './helpers.ts'
import { PLAY_KEY } from './keys.ts'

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
/** The card of the Simulate view on the stage. */
const SIMULATE_CARD = '[data-testid="stage-card"][data-view="simulate"]'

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

/**
 * A page that opened in Simulate with its run playing: the run plays, and the card of the view stands on the
 * stage. The view lays its card once its folder has loaded, a moment after the app is up, and the drawing then
 * makes room for the card: the place of a shape is read after that.
 */
const runPlaysInSimulate = (page: Page) =>
  page.waitForFunction((card) => window.__app.factory?.useRun.getState().playing === true && (document.querySelector(card)?.getBoundingClientRect().width ?? 0) > 0, SIMULATE_CARD)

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
    await runPlaysInSimulate(page)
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

/*
 * The same on the drawing itself: while the card is up, a row of dots moves along each connector of the shape
 * that carries. The dots are read from the scene: the one mesh that draws them, what it says of itself, and
 * where each dot stands.
 */

type Dot = { slot: number; x: number; y: number; z: number }

/** The mesh of the dots at one moment: whether it shows, what it says of itself, where each dot stands, and how far the first line of the card that moves is into its beat. */
const dotsOf = (page: Page) =>
  page.evaluate((beat) => {
    type Mesh = { visible: boolean; count: number; instanceMatrix: { array: Float32Array }; userData: { flow: { connectors: number; dots: number; phase: number; asked: number; lists: number; ms: number } } }
    const mesh = (window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): Mesh | undefined }).getObjectByName('hover-flow')!
    const placed = mesh.instanceMatrix.array
    const dots: Dot[] = []
    // A dot is the sixteen numbers of a matrix: one that does not stand now has no size.
    for (let slot = 0; slot < mesh.count; slot++) if (placed[slot * 16] > 0) dots.push({ slot, x: placed[slot * 16 + 12], y: placed[slot * 16 + 13], z: placed[slot * 16 + 14] })
    const motion = [...document.querySelectorAll('.whatis .neighbours__stroke')].flatMap((line) => line.getAnimations()).find((one) => one.playState === 'running')
    return { visible: mesh.visible, flow: { ...mesh.userData.flow }, dots, card: motion ? (Number(motion.currentTime) % beat) / beat : null }
  }, BEAT_MS)

/**
 * The mesh where less motion is asked: whether it shows, what it says of itself (`still` among it), and each
 * arrowhead against the lines of the connectors of `shape` (of every connector where none is named) as the scene
 * draws them: the names of the shape its
 * connector leaves and of the shape it arrives at, how far to the side of that line it stands, and how far it
 * points up it (1: straight along the line where it stands, from the shape the connector leaves to the shape it
 * arrives at). Where lines lie on one another the arrowhead is held against one of them: they run the same way
 * there. In space, or `fromAbove` as the camera of the flat view sees it, which looks straight down.
 */
const headsOf = (page: Page, shape = '', fromAbove = false) =>
  page.evaluate(([of, flat]) => {
    type Numbers = { count: number; getX(at: number): number; getY(at: number): number; getZ(at: number): number }
    type Part = { matrixWorld: { elements: number[] }; geometry?: { instanceCount?: number; getAttribute(name: string): Numbers | undefined }; traverse(visit: (part: Part) => void): void }
    type Mesh = { visible: boolean; count: number; instanceMatrix: { array: Float32Array }; userData: { flow: { connectors: number; dots: number; still: boolean; asked: number } } }
    const { bridge, useDoc } = window.__app
    const scene = bridge.root!.scene as unknown as { getObjectByName(name: string): unknown }
    const doc = useDoc.getState().doc as { nodes: Record<string, { label: string }>; edges: Record<string, { source: { nodeId: string }; target: { nodeId: string } }> }
    const name = (id: string) => doc.nodes[id].label.replace(/\s+/g, ' ')

    // Every piece of each line as the scene draws it, from the start of its connector's route to the end.
    const pieces: { connector: string; from: number[]; to: number[] }[] = []
    for (const [connector, { source, target }] of Object.entries(doc.edges)) {
      if (of !== '' && name(source.nodeId) !== of && name(target.nodeId) !== of) continue
      ;(scene.getObjectByName(`edge:${connector}`) as Part | undefined)?.traverse((part) => {
        const [starts, ends] = [part.geometry?.getAttribute('instanceStart'), part.geometry?.getAttribute('instanceEnd')]
        if (!starts || !ends) return
        const m = part.matrixWorld.elements
        const inScene = (numbers: Numbers, at: number) => {
          const [x, y, z] = [numbers.getX(at), numbers.getY(at), numbers.getZ(at)]
          return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]]
        }
        for (let at = 0; at < Math.min(starts.count, part.geometry?.instanceCount ?? Infinity); at++) pieces.push({ connector, from: inScene(starts, at), to: inScene(ends, at) })
      })
    }

    const mesh = scene.getObjectByName('hover-flow') as Mesh
    const placed = mesh.instanceMatrix.array
    const seen = (spot: number[]) => (flat ? [spot[0], 0, spot[2]] : spot)
    const heads = []
    for (let slot = 0; slot < mesh.count; slot++) {
      const at = slot * 16
      if (!(placed[at] > 0)) continue
      // An arrowhead is told what it points along in the three numbers under its size.
      const [place, along] = [[placed[at + 12], placed[at + 13], placed[at + 14]], [placed[at + 1], placed[at + 2], placed[at + 3]]]
      // A line leaves a gap where its text stands: an arrowhead there is held against the piece before the gap or after it.
      let on = { connector: '', off: Infinity, up: 0 }
      let least = Infinity
      const way = seen(along)
      for (const { connector, from, to } of pieces) {
        const run = seen(to.map((end, axis) => end - from[axis]))
        const span = run.reduce((sum, part) => sum + part * part, 0)
        if (!(span > 0)) continue
        const reach = seen(place.map((part, axis) => part - from[axis]))
        const share = run.reduce((sum, part, axis) => sum + reach[axis] * part, 0) / span
        const off = Math.hypot(...run.map((part, axis) => reach[axis] - part * share))
        const past = Math.max(0, -share, share - 1) * Math.sqrt(span)
        if (past > 60 || off + past >= least) continue
        least = off + past
        on = { connector, off, up: run.reduce((sum, part, axis) => sum + way[axis] * part, 0) / Math.sqrt(span) / Math.hypot(...way) }
      }
      if (on.connector === '') throw new Error(`An arrowhead stands on no line of a connector of ${of}`)
      const { source, target } = doc.edges[on.connector]
      heads.push({ slot, x: place[0], y: place[1], z: place[2], along, leaves: name(source.nodeId), arrivesAt: name(target.nodeId), off: on.off, up: on.up })
    }
    const { connectors, dots, still, asked } = mesh.userData.flow
    return { visible: mesh.visible, flow: { connectors, dots, still, asked }, heads }
  }, [shape, fromAbove] as const)

/** The shape with this name: where it stands in the drawing, how high its top is in the scene, and where the middle of its top is on the page. */
const topOf = (page: Page, name: string) =>
  page.evaluate((label) => {
    const { useDoc, bridge } = window.__app
    const node = Object.values(useDoc.getState().doc.nodes as Record<string, { id: string; label: string; position: { x: number; z: number }; size: { height: number; depth: number } }>).find((shape) => shape.label.replace(/\s+/g, ' ') === label)
    if (!node) throw new Error(`No shape named ${label}`)
    const group = bridge.root!.scene.getObjectByName(`node:${node.id}`)!
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const top = group.getWorldPosition(camera.position.clone()).y + node.size.height
    const stage = bridge.root!.gl.domElement.getBoundingClientRect()
    const v = camera.position.clone().set(node.position.x, top, node.position.z).project(camera)
    return { x: node.position.x, z: node.position.z, top, depth: node.size.depth, onPage: { x: stage.left + ((v.x + 1) / 2) * stage.width, y: stage.top + ((1 - v.y) / 2) * stage.height } }
  }, name)

/** The hand brings the pointer to rest on the top of a shape, in the flat view and in 3D, and its card comes with its small map. */
async function restOnTop(page: Page, name: string): Promise<void> {
  await viewAtRest(page)
  const at = (await topOf(page, name)).onPage
  await page.mouse.move(at.x - 50, at.y - 30)
  await page.mouse.move(at.x, at.y, { steps: 8 })
  await expect(page.locator(MAP)).toBeVisible()
}

/** Two readings of the dots a fifth of a second apart, within one beat: each dot that stands at both, with how much farther from `from` it is at the second. */
async function movedFrom(page: Page, from: { x: number; y?: number; z: number }) {
  // Early in a beat, so that no dot passes the end of its line between the two readings.
  await expect.poll(async () => (await dotsOf(page)).flow.phase, { intervals: [40] }).toBeLessThan(0.5)
  const first = await dotsOf(page)
  await page.waitForTimeout(200)
  const second = await dotsOf(page)
  if (second.flow.phase < first.flow.phase) return movedFrom(page, from)
  const far = (dot: Dot) => Math.hypot(dot.x - from.x, from.y === undefined ? 0 : dot.y - from.y, dot.z - from.z)
  return first.dots.flatMap((dot) => {
    const later = second.dots.find((one) => one.slot === dot.slot)
    return later ? [{ ...dot, farther: far(later) - far(dot) }] : []
  })
}

/** How many of the dots came nearer between the two readings, and how much farther they are together. */
const nearer = (dots: readonly { farther: number }[]) => dots.filter((dot) => dot.farther < 0).length
const fartherTogether = (dots: readonly { farther: number }[]) => dots.reduce((sum, dot) => sum + dot.farther, 0)

/**
 * Waits until the stage has drawn no frame through thirty frames of the page, then answers how many it draws in the
 * next 120. A page draws a few frames of its own in its first seconds: an expectation asks again until none is drawn.
 */
const drawnAtRest = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((done) => {
        const info = window.__app.bridge.root!.gl.info.render
        let was = info.frame
        let stood = 0
        let counted = -1
        let from = 0
        const look = () => {
          if (counted < 0) {
            stood = info.frame === was ? stood + 1 : 0
            was = info.frame
            if (stood >= 30) [counted, from] = [0, info.frame]
          } else if (++counted >= 120) return done(info.frame - from)
          requestAnimationFrame(look)
        }
        requestAnimationFrame(look)
      }),
  )

test('while the card of a shape is up dots move along its connectors on the drawing, toward the shape on what comes in and away from it on what goes out, in step with the card; nothing moves for a shape that is only used, and the stage rests when the card has gone', async ({ page }) => {
  await openApp(page, SAMPLE)
  const before = await written(page)

  // Nearer, by the wheel over the shape, until the two short lines to the neighbours beside it have room for dots too.
  await viewAtRest(page)
  const lead = await topOf(page, 'Lead agent')
  await page.mouse.move(lead.onPage.x, lead.onPage.y)
  let notches = 0
  for (; notches < 12 && (await ui<number>(page, 'zoomPercent')) < 50; notches++) await page.mouse.wheel(0, -300)
  expect(await ui<number>(page, 'zoomPercent')).toBeGreaterThanOrEqual(50)

  await restOn(page, 'Lead agent')
  await expect.poll(async () => (await dotsOf(page)).visible).toBe(true)
  await expect.poll(async () => (await dotsOf(page)).flow.connectors).toBe(7)

  // "Conversation" stands north of the shape and its connector comes in from there; every other connector goes out, south of it or beside it.
  const moved = await movedFrom(page, lead)
  const comesIn = moved.filter((dot) => dot.z < lead.z - lead.depth)
  const goesOut = moved.filter((dot) => dot.z >= lead.z - lead.depth)
  expect(comesIn.length).toBeGreaterThan(0)
  expect(goesOut.length).toBeGreaterThan(comesIn.length)
  // A line that turns a corner on its way carries a dot sideways for a moment: most dots, and the dots together.
  expect(nearer(comesIn)).toBeGreaterThan(comesIn.length / 2)
  expect(fartherTogether(comesIn)).toBeLessThan(0)
  expect(nearer(goesOut)).toBeLessThan(goesOut.length / 2)
  expect(fartherTogether(goesOut)).toBeGreaterThan(0)

  // In step with the card: the beat of the drawing and the round of a line of the card are under a tenth of a beat apart.
  const { flow, card } = await dotsOf(page)
  const apart = Math.abs(flow.phase - card!)
  expect(Math.min(apart, 1 - apart)).toBeLessThan(0.1)

  // Into the card and onto a neighbour: the dots move on.
  const tile = (await page.locator(`${MAP} .neighbours__tile`).first().boundingBox())!
  await page.mouse.move(tile.x + tile.width / 2, tile.y + tile.height / 2, { steps: 10 })
  await expect(page.locator(MAP)).toHaveAttribute('data-flow', 'travel')
  const asked = (await dotsOf(page)).flow.asked
  await expect.poll(async () => (await dotsOf(page)).flow.asked).toBeGreaterThan(asked)
  expect((await dotsOf(page)).visible).toBe(true)

  // The card goes: no dot, and the stage draws nothing more.
  await leave(page)
  await expect.poll(async () => (await dotsOf(page)).visible).toBe(false)
  await expect.poll(() => drawnAtRest(page), { timeout: 20_000 }).toBe(0)

  // Out again by the wheel, as far as it went in. A shape that is only used: its card comes, and nothing moves on the drawing.
  await page.mouse.move(lead.onPage.x, lead.onPage.y)
  for (; notches > 0; notches--) await page.mouse.wheel(0, 300)
  await leave(page)
  const rested = (await dotsOf(page)).flow.asked
  await restOn(page, 'Cloud computers')
  await expect(page.locator(`${MAP} .neighbours__stroke`).first()).toBeVisible()
  await expect.poll(() => drawnAtRest(page), { timeout: 20_000 }).toBe(0)
  expect(await dotsOf(page)).toMatchObject({ visible: false, flow: { asked: rested } })
  await leave(page)

  expect(await written(page)).toEqual(before)
})

test('the dots move in the 3D view too', async ({ page }) => {
  // Two pages are loaded anew, one for each example.
  test.slow()
  await test.step('"Lead agent": the dots of the connector that comes in from the layer above move toward the shape, and none is left when the card has gone', async () => {
    await openApp(page, 'sample=agent-platform-2027&mode=3d')
    await restOnTop(page, 'Lead agent')
    await expect.poll(async () => (await dotsOf(page)).visible).toBe(true)

    const lead = await topOf(page, 'Lead agent')
    const moved = await movedFrom(page, { x: lead.x, y: lead.top, z: lead.z })
    // Of the connectors that carry, the one from "Conversation" alone comes down from a layer above.
    const comesIn = moved.filter((dot) => dot.y > lead.top + 1)
    expect(comesIn.length).toBeGreaterThan(0)
    expect(nearer(comesIn)).toBeGreaterThan(comesIn.length / 2)
    expect(fartherTogether(comesIn)).toBeLessThan(0)
    expect(moved.filter((dot) => dot.farther !== 0).length).toBe(moved.length)

    await leave(page)
    await expect.poll(async () => (await dotsOf(page)).visible).toBe(false)
    expect((await dotsOf(page)).dots).toEqual([])
  })

  await test.step('"Coding agent" of "AI software factory": the dots move, and none is left when the card has gone', async () => {
    await openApp(page, 'sample=ai-software-factory&mode=3d')
    await restOnTop(page, 'Coding agent')
    await expect.poll(async () => (await dotsOf(page)).visible).toBe(true)

    const agent = await topOf(page, 'Coding agent')
    const moved = await movedFrom(page, { x: agent.x, y: agent.top, z: agent.z })
    expect(moved.length).toBeGreaterThan(0)
    expect(moved.filter((dot) => dot.farther !== 0).length).toBe(moved.length)

    await leave(page)
    await expect.poll(async () => (await dotsOf(page)).visible).toBe(false)
    expect((await dotsOf(page)).dots).toEqual([])
  })
})

test('no dot on the drawing while a run plays or for a pointer that only passes; where less motion is asked a still arrowhead stands on each connector that carries, points its way, and the stage rests', async ({ page }) => {
  // Three pages are loaded anew, one for each step.
  test.slow()
  await test.step('while a run plays the card comes and no dot shows; with the run paused the dots move', async () => {
    await openApp(page, `${SAMPLE}&view=simulate&play=1`)
    await runPlaysInSimulate(page)
    await restOn(page, 'Lead agent')
    const playing = await page.evaluate(() => window.__app.factory.useRun.getState().playing as boolean)
    expect({ playing, ...(await dotsOf(page)) }).toMatchObject({ playing: true, visible: false, dots: [] })

    await page.evaluate(() => window.__app.factory.useRun.getState().pause())
    await expect.poll(async () => (await dotsOf(page)).visible).toBe(true)
    const asked = (await dotsOf(page)).flow.asked
    await expect.poll(async () => (await dotsOf(page)).flow.asked).toBeGreaterThan(asked)
  })

  await test.step('where less motion is asked a still arrowhead stands on each connector of the shape that carries and points its way, nothing moves, and the stage rests', async () => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openApp(page, SAMPLE)
    const before = await written(page)

    // Nearer, by the wheel over the shape, until each of its seven lines has room.
    await viewAtRest(page)
    const lead = await topOf(page, 'Lead agent')
    await page.mouse.move(lead.onPage.x, lead.onPage.y)
    let notches = 0
    for (; notches < 12 && (await ui<number>(page, 'zoomPercent')) < 50; notches++) await page.mouse.wheel(0, -300)
    expect(await ui<number>(page, 'zoomPercent')).toBeGreaterThanOrEqual(50)
    await leave(page)
    const asked = (await headsOf(page)).flow.asked

    await restOn(page, 'Lead agent')
    await expect(page.locator(MAP)).toHaveAttribute('data-flow', 'still')
    await expect.poll(async () => await headsOf(page)).toMatchObject({ visible: true, flow: { still: true, connectors: 7, dots: 7, asked } })

    // One arrowhead on the line of each of the seven connectors, and each points along its line as it is drawn, from the shape its
    // connector leaves: toward the shape on the one that comes in from "Conversation", away from it on the six that go out.
    const { heads } = await headsOf(page, 'Lead agent', true)
    expect(heads).toHaveLength(7)
    for (const head of heads) expect(head, JSON.stringify(head)).toMatchObject({ off: expect.closeTo(0, 0), up: expect.closeTo(1, 1) })
    expect(heads.filter((head) => head.arrivesAt === 'Lead agent').map((head) => head.leaves)).toEqual(['Conversation'])
    expect(heads.filter((head) => head.leaves === 'Lead agent')).toHaveLength(6)

    // Nothing moves: a reading a moment later is the same to the number, no frame was asked, and the stage draws none.
    await page.waitForTimeout(300)
    expect(await headsOf(page, 'Lead agent', true)).toEqual({ visible: true, flow: { still: true, connectors: 7, dots: 7, asked }, heads })
    await expect.poll(() => drawnAtRest(page), { timeout: 20_000 }).toBe(0)

    // The card goes: no arrowhead, and the stage draws nothing more.
    await leave(page)
    await expect.poll(async () => await headsOf(page)).toMatchObject({ visible: false, flow: { still: false, dots: 0, asked }, heads: [] })
    await expect.poll(() => drawnAtRest(page), { timeout: 20_000 }).toBe(0)

    // Out again by the wheel, as far as it went in. A shape that is only used: its card comes, and nothing stands on the drawing.
    await page.mouse.move(lead.onPage.x, lead.onPage.y)
    for (; notches > 0; notches--) await page.mouse.wheel(0, 300)
    await leave(page)
    await restOn(page, 'Cloud computers')
    await expect(page.locator(`${MAP} .neighbours__stroke`).first()).toBeVisible()
    await expect.poll(() => drawnAtRest(page), { timeout: 20_000 }).toBe(0)
    expect(await headsOf(page)).toMatchObject({ visible: false, flow: { still: false, dots: 0, asked }, heads: [] })
    await leave(page)

    expect(await written(page)).toEqual(before)
    await page.emulateMedia({ reducedMotion: 'no-preference' })
  })

  await test.step('a pointer that crosses ten shapes, a moment on each, brings no card and no dot', async () => {
    await openApp(page, SAMPLE)
    await viewAtRest(page)
    const spots: { x: number; y: number }[] = []
    for (const name of ['Partner', 'Month-end', 'Session', 'Lead agent', 'Task board', 'Swarm', 'Ask a person', 'LLM gateway', 'Tool gateway', 'Tools']) spots.push((await topOf(page, name)).onPage)
    /** The pointer crosses the shapes; answers whether a card came at any moment of the crossing. */
    const crossed = async (): Promise<boolean> => {
      await page.evaluate(() => {
        const seen = { card: false }
        ;(window as unknown as { cardSeen: typeof seen }).cardSeen = seen
        new MutationObserver(() => {
          if (document.querySelector('.whatis')) seen.card = true
        }).observe(document.body, { childList: true, subtree: true })
      })
      for (const at of spots) {
        await page.mouse.move(at.x, at.y, { steps: 2 })
        await page.waitForTimeout(60)
      }
      await page.mouse.move(2, 2, { steps: 2 })
      await expect(page.locator('.whatis')).toBeHidden()
      return page.evaluate(() => (window as unknown as { cardSeen: { card: boolean } }).cardSeen.card)
    }
    const asked = async () => (await dotsOf(page)).flow.asked

    // On a machine that stalls the pointer rests on a shape after all and its card comes: the crossing is made again.
    let before = await asked()
    let cardCame = await crossed()
    for (let again = 0; again < 3 && cardCame; again++) {
      before = await asked()
      cardCame = await crossed()
    }

    expect(cardCame).toBe(false)
    // A dot that shows asks for a frame and is counted: none was asked, so none showed at any moment.
    expect(await dotsOf(page)).toMatchObject({ visible: false, dots: [], flow: { asked: before } })
  })
})

test('where less motion is asked the still arrowheads stand in the 3D view too', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openApp(page, 'sample=agent-platform-2027&mode=3d')
  await restOnTop(page, 'Lead agent')
  await expect.poll(async () => await headsOf(page)).toMatchObject({ visible: true, flow: { still: true } })

  // One arrowhead a connector that has room, on its line and pointing along it as it is drawn. Of the connectors that carry, the one
  // from "Conversation" alone comes down from a layer above: its arrowhead points down that line, toward the shape.
  const lead = await topOf(page, 'Lead agent')
  const { heads, flow } = await headsOf(page, 'Lead agent')
  expect(heads.length).toBeGreaterThan(0)
  expect(heads.length).toBe(flow.connectors)
  for (const head of heads) expect(head, JSON.stringify(head)).toMatchObject({ off: expect.closeTo(0, 0), up: expect.closeTo(1, 1) })
  expect(heads.filter((head) => head.y > lead.top + 1).map((head) => `${head.leaves} to ${head.arrivesAt}`)).toEqual(['Conversation to Lead agent'])
  await expect.poll(() => drawnAtRest(page), { timeout: 20_000 }).toBe(0)

  await leave(page)
  await expect.poll(async () => await headsOf(page)).toMatchObject({ visible: false, heads: [] })
})

test('on a plain diagram dots move in the card and on the drawing while the card of a shape is up; none while the data flow plays; they return when it is paused or stopped, and the stage rests when the card has gone', async ({ page }) => {
  const errors = await openApp(page, 'app=basic&sample=layered-system&mode=2d')
  expect(await ui<string>(page, 'appMode')).toBe('basic')
  const before = await written(page)
  const flowPlays = () => page.evaluate(() => window.__app.sim.useSim.getState().playing as boolean)
  const onTheWay = () => page.evaluate(() => window.__app.sim.flowEngine.inFlight as number)

  // "Orders": one connector comes in, from "API gateway" north of it, and two go out, beside it and south of it.
  await restOn(page, 'Orders')
  await expect(page.locator(MAP)).toHaveAttribute('data-flow', 'travel')
  await expect.poll(() => movingOf(page, MAP)).toEqual([ONE_WAY, ONE_WAY, ONE_WAY])
  await expect.poll(async () => (await dotsOf(page)).visible).toBe(true)
  await expect.poll(async () => (await dotsOf(page)).flow.connectors).toBe(3)
  const orders = await topOf(page, 'Orders')
  const moved = await movedFrom(page, orders)
  const comesIn = moved.filter((dot) => dot.z < orders.z - orders.depth)
  const goesOut = moved.filter((dot) => dot.z >= orders.z - orders.depth)
  expect(comesIn.length).toBeGreaterThan(0)
  expect(goesOut.length).toBeGreaterThan(0)
  expect(nearer(comesIn)).toBeGreaterThan(comesIn.length / 2)
  expect(fartherTogether(comesIn)).toBeLessThan(0)
  expect(nearer(goesOut)).toBeLessThan(goesOut.length / 2)
  expect(fartherTogether(goesOut)).toBeGreaterThan(0)

  // The data flow plays: the card of the shape comes, and nothing in it or on the drawing shows a way.
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(flowPlays).toBe(true)
  await restOn(page, 'Orders')
  await expect(page.locator('[data-flow]')).toHaveCount(0)
  await expect.poll(async () => (await dotsOf(page)).visible).toBe(false)
  const asked = (await dotsOf(page)).flow.asked
  await expect.poll(onTheWay).toBeGreaterThan(0)
  expect(await dotsOf(page)).toMatchObject({ visible: false, flow: { asked } })

  // Paused, its packets held on the connectors: the dots move again.
  await page.keyboard.press(PLAY_KEY)
  await expect.poll(flowPlays).toBe(false)
  expect(await onTheWay()).toBeGreaterThan(0)
  await restOn(page, 'Orders')
  await expect(page.locator(MAP)).toHaveAttribute('data-flow', 'travel')
  await expect.poll(async () => (await dotsOf(page)).visible).toBe(true)

  // Stopped: they move on, with no move of the pointer.
  await page.evaluate(() => window.__app.runCommand('flow.stop'))
  await expect.poll(onTheWay).toBe(0)
  const stopped = (await dotsOf(page)).flow.asked
  await expect.poll(async () => (await dotsOf(page)).flow.asked).toBeGreaterThan(stopped)
  await expect(page.locator(MAP)).toHaveAttribute('data-flow', 'travel')

  // The card goes: no dot, and the stage draws nothing more.
  await leave(page)
  await expect.poll(async () => (await dotsOf(page)).visible).toBe(false)
  await expect.poll(() => drawnAtRest(page), { timeout: 20_000 }).toBe(0)

  expect(await written(page)).toEqual(before)
  expect(errors).toEqual([])
})

/**
 * Lays a drawing with this many connectors through the store of the page: "Hub" with six shapes around it that
 * hand off to it and six that it hands off to, and under them forty shapes that the other connectors join. Every
 * shape and connector is a copy of one of the example; the connectors are straight and have no text.
 */
const layHub = (page: Page, connectors: number) =>
  page.evaluate((count) => {
    type Shape = { id: string; label: string; position: { x: number; z: number } }
    type Line = { id: string; label: string; routing: string; waypoints?: unknown; labelAlong?: unknown; source: { nodeId: string }; target: { nodeId: string } }
    const { useDoc } = window.__app
    const doc = useDoc.getState().doc as { nodes: Record<string, Shape>; edges: Record<string, Line> }
    const [shape, line] = [Object.values(doc.nodes).find((one) => one.label === 'Orders')!, Object.values(doc.edges)[0]]
    const nodes: Record<string, Shape> = {}
    const edges: Record<string, Line> = {}
    const stand = (id: string, label: string, x: number, z: number) => (nodes[id] = { ...structuredClone(shape), id, label, position: { ...shape.position, x, z } })
    const join = (from: string, to: string) => {
      const id = `line${Object.keys(edges).length}`
      const { waypoints: _bends, labelAlong: _place, ...plain } = structuredClone(line)
      edges[id] = { ...plain, id, label: '', routing: 'straight', source: { ...plain.source, nodeId: from }, target: { ...plain.target, nodeId: to } }
    }
    stand('hub', 'Hub', 0, 0)
    for (let at = 0; at < 12; at++) {
      const turn = ((at * 30 + 15) * Math.PI) / 180
      stand(`near${at}`, `Near ${at}`, Math.round(Math.cos(turn) * 700), Math.round(Math.sin(turn) * 700))
      if (at < 6) join(`near${at}`, 'hub')
      else join('hub', `near${at}`)
    }
    for (let at = 0; at < 40; at++) stand(`far${at}`, `Far ${at}`, (at % 8) * 260 - 910, 1100 + Math.floor(at / 8) * 200)
    for (let at = 0; Object.keys(edges).length < count; at++) if (at % 40 !== (at * 7 + 3) % 40) join(`far${at % 40}`, `far${(at * 7 + 3) % 40}`)
    useDoc.getState().setDocument({ ...doc, nodes, edges })
  }, connectors)

test('on a drawing with more connectors than the dots move on, a still arrowhead stands on each connector of the shape that carries, in the card and on the drawing, and the stage rests while the card is up; with one connector fewer the dots move', async ({ page }) => {
  const errors = await openApp(page, 'app=basic&sample=layered-system&mode=2d')
  const connectors = () => page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.edges).length)
  await layHub(page, DOTS_UP_TO + 1)
  await expect.poll(connectors).toBe(DOTS_UP_TO + 1)
  await page.evaluate(() => window.__app.runCommand('view.fit'))
  await viewAtRest(page)
  const asked = (await headsOf(page, 'Hub')).flow.asked

  // One connector more than the dots move on: an arrowhead stands on each of the twelve lines of "Hub", six that come in and six that go out.
  await restOn(page, 'Hub')
  await expect(page.locator(MAP)).toHaveAttribute('data-flow', 'still')
  await expect.poll(async () => await headsOf(page, 'Hub')).toMatchObject({ visible: true, flow: { still: true, connectors: 12, dots: 12, asked } })
  const { heads } = await headsOf(page, 'Hub', true)
  expect(heads.filter((head) => head.arrivesAt === 'Hub')).toHaveLength(6)
  expect(heads.filter((head) => head.leaves === 'Hub')).toHaveLength(6)

  // The card is still up, and the stage draws nothing more.
  await expect.poll(() => drawnAtRest(page), { timeout: 30_000 }).toBe(0)
  await expect(page.locator(MAP)).toHaveAttribute('data-flow', 'still')

  await leave(page)
  await expect.poll(async () => (await dotsOf(page)).visible).toBe(false)

  // One connector that is none of the twelve is taken away: as many as the dots move on, and they move.
  await page.evaluate(() => {
    const { doc, removeEdges } = window.__app.useDoc.getState()
    removeEdges([Object.keys(doc.edges).at(-1)])
  })
  await expect.poll(connectors).toBe(DOTS_UP_TO)
  await restOn(page, 'Hub')
  await expect(page.locator(MAP)).toHaveAttribute('data-flow', 'travel')
  await expect.poll(async () => await dotsOf(page)).toMatchObject({ visible: true, flow: { still: false, connectors: 12 } })
  await expect.poll(async () => (await dotsOf(page)).flow.asked).toBeGreaterThan(asked)

  // The card goes: no dot, and the stage draws nothing more.
  await leave(page)
  await expect.poll(async () => (await dotsOf(page)).visible).toBe(false)
  await expect.poll(() => drawnAtRest(page), { timeout: 30_000 }).toBe(0)

  expect(errors).toEqual([])
})
