import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, stageCentre } from './helpers.ts'
import { PLAY_KEY } from './keys.ts'

/**
 * A shape that is working on something wears a ring that beats: after Play, when a dot goes into a shape
 * and the shape works on it, the shape pulses, so that even in a large diagram seen from far out it is easy
 * to see which shape is working now. In both interfaces. By real keys at 1280 by 720:
 * the rings are read from the scene, and held against what the engine of the run, and in Basic the data flow,
 * says of each shape at that moment.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** The shapes that wear the ring of work in the scene now, by id, with how wide each ring is drawn. */
const rings = (page: Page) =>
  page.evaluate(() => {
    const found: Array<{ id: string; wide: number }> = []
    window.__app.bridge.root.scene.traverse((o: { name: string; visible: boolean; parent?: { name: string }; material?: { uniforms: Record<string, { value: number }> } }) => {
      if (o.name !== 'node-work-ring' || !o.visible || !o.material) return
      const { inner, outer } = o.material.uniforms
      found.push({ id: (o.parent?.name ?? '').replace(/^node:/, ''), wide: outer.value - inner.value })
    })
    return found.sort((a, b) => a.id.localeCompare(b.id))
  })

/** The shapes the engine of the run says are at work at the moment on the stage, by id. */
const atWork = (page: Page) =>
  page.evaluate(() => {
    const picture = window.__app.factory.stage.stagePicture() as { stations: Map<string, { working: number }> } | null
    return picture ? [...picture.stations].filter(([, now]) => now.working > 0).map(([id]) => id).sort() : []
  })

/** The shapes that hold a dot of Basic's data flow now, by id. */
const holdingADot = (page: Page) => page.evaluate(() => [...(window.__app.sim.flowEngine.dwelling() as Map<string, number>).keys()].sort())

const ids = async (page: Page) => (await rings(page)).map((ring) => ring.id)

/** Waits, looking in every frame, until exactly these shapes wear the ring of work. */
const untilRinged = (page: Page, wanted: readonly string[]) =>
  page.waitForFunction(
    (shapes) => {
      const worn: string[] = []
      window.__app.bridge.root.scene.traverse((o: { name: string; visible: boolean; parent?: { name: string } }) => {
        if (o.name === 'node-work-ring' && o.visible) worn.push((o.parent?.name ?? '').replace(/^node:/, ''))
      })
      return JSON.stringify(worn.sort()) === JSON.stringify(shapes)
    },
    wanted,
    { polling: 'raf' },
  )

test('in AI factory the shape that works on the piece of work wears the ring for as long as it works, it beats, and the legend says what it means', async ({ page }) => {
  const errors = await openApp(page, 'sample=ticket-to-pull-request&view=story&mode=2d')
  const centre = await stageCentre(page)
  await page.mouse.move(centre.x, centre.y)
  // At the first step the work only waits for a machine: no shape works, and none wears a ring.
  expect(await atWork(page)).toEqual([])
  expect(await ids(page)).toEqual([])

  // ' steps on until the engine says a shape works: that shape, and no other, wears the ring.
  for (let step = 0; step < 6 && (await atWork(page)).length === 0; step++) {
    await page.keyboard.press("'")
    await page.waitForTimeout(1200)
  }
  const working = await atWork(page)
  expect(working.length).toBeGreaterThan(0)
  await untilRinged(page, working)
  // The ring of the shape that works on the piece in hand is the wide one, and it beats: its width changes from frame to frame.
  const widths = await page.evaluate(
    () =>
      new Promise<number[]>((done) => {
        const seen = new Set<number>()
        const from = performance.now()
        const look = () => {
          window.__app.bridge.root.scene.traverse((o: { name: string; material?: { uniforms: Record<string, { value: number }> } }) => {
            if (o.name === 'node-work-ring' && o.material) seen.add(Math.round((o.material.uniforms.outer.value - o.material.uniforms.inner.value) * 100) / 100)
          })
          if (performance.now() - from > 1500) done([...seen])
          else requestAnimationFrame(look)
        }
        requestAnimationFrame(look)
      }),
  )
  expect(widths.length).toBeGreaterThan(3)
  expect(Math.max(...widths)).toBeGreaterThan(4.5)
  expect(Math.max(...widths)).toBeLessThanOrEqual(7)

  // The legend says what the ring means, above the signs for waiting work.
  await expect(page.getByTestId('legend-work')).toHaveText('at work')

  // On to the end of the telling: when no shape works any more, no ring is left.
  for (let step = 0; step < 12 && (await atWork(page)).length > 0; step++) {
    await page.keyboard.press("'")
    await page.waitForTimeout(1200)
  }
  expect(await atWork(page)).toEqual([])
  await untilRinged(page, [])
  expect(errors).toEqual([])
})

test('in Basic a shape that holds a dot wears the ring: while the flow plays, paused, and not once it is stopped', async ({ page }) => {
  const errors = await openApp(page, 'sample=event-pipeline&app=basic&mode=2d')
  const centre = await stageCentre(page)
  await page.mouse.move(centre.x, centre.y)
  expect(await ids(page)).toEqual([])

  // Space: the flow plays. For three seconds, in every frame: each shape that holds a dot wears a whole ring.
  await page.keyboard.press(PLAY_KEY)
  await page.waitForFunction(() => window.__app.sim.useSim.getState().playing)
  await page.waitForFunction(() => window.__app.sim.flowEngine.dwelling().size > 0, null, { polling: 'raf' })
  const seen = await page.evaluate(
    () =>
      new Promise<{ frames: number; withADot: number; bare: number; faintOnly: number }>((done) => {
        const { flowEngine } = window.__app.sim
        const said = { frames: 0, withADot: 0, bare: 0, faintOnly: 0 }
        let before: string[] = []
        const from = performance.now()
        const look = () => {
          const worn = new Map<string, number>()
          window.__app.bridge.root.scene.traverse((o: { name: string; visible: boolean; parent?: { name: string }; material?: { uniforms: Record<string, { value: number }> } }) => {
            if (o.name === 'node-work-ring' && o.visible && o.material) worn.set((o.parent?.name ?? '').replace(/^node:/, ''), o.material.uniforms.opacity.value)
          })
          const holds = [...(flowEngine.dwelling() as Map<string, number>).keys()]
          said.frames++
          if (holds.length > 0) said.withADot++
          // A shape wears its ring from the frame after the dot came: one that held a dot in the frame before too must have it whole.
          for (const id of holds) if (before.includes(id) && !((worn.get(id) ?? 0) >= 0.74)) said.bare++
          // The ring a shape keeps for a moment after its dot, and the last shapes of the flow at each arrival: the faint one.
          for (const [id, strength] of worn) if (!holds.includes(id) && !before.includes(id) && strength < 0.42) said.faintOnly++
          before = holds
          if (performance.now() - from > 3000) done(said)
          else requestAnimationFrame(look)
        }
        requestAnimationFrame(look)
      }),
  )
  expect(seen.withADot).toBeGreaterThan(20)
  expect(seen.bare).toBe(0)
  expect(seen.faintOnly).toBeGreaterThan(0)

  // Space again, at a moment a shape holds a dot: the flow rests, and the ringed shapes are the shapes that hold a dot.
  await page.waitForFunction(() => window.__app.sim.flowEngine.dwelling().size > 0, null, { polling: 'raf' })
  await page.keyboard.press(PLAY_KEY)
  await page.waitForFunction(() => !window.__app.sim.useSim.getState().playing)
  await page.waitForTimeout(400)
  const held = await holdingADot(page)
  await untilRinged(page, held)
  for (const ring of await rings(page)) expect(ring.wide).toBeGreaterThanOrEqual(3)

  // Shift+P: stopped. No dot is in any shape, and no ring is left.
  await page.keyboard.press('Shift+P')
  await page.waitForFunction(() => window.__app.sim.flowEngine.dwelling().size === 0)
  await untilRinged(page, [])
  expect(errors).toEqual([])
})

test('in Basic the rings of every burst sent while the flow rests beat, not those of the first alone', async ({ page }) => {
  const errors = await openApp(page, 'sample=event-pipeline&app=basic&mode=2d')
  const centre = await stageCentre(page)
  await page.mouse.move(centre.x, centre.y)

  /** E: a burst. At how many widths its whole rings were drawn, looking in every frame until none of its dots is on its way any more. */
  const widthsOfABurst = async () => {
    await page.keyboard.press('e')
    return page.evaluate(
      () =>
        new Promise<number>((done) => {
          const { flowEngine } = window.__app.sim
          const seen = new Set<number>()
          const look = () => {
            window.__app.bridge.root.scene.traverse((o: { name: string; visible: boolean; material?: { uniforms: Record<string, { value: number }> } }) => {
              if (o.name !== 'node-work-ring' || !o.visible || !o.material) return
              const { inner, outer, opacity } = o.material.uniforms
              if (opacity.value >= 0.74) seen.add(Math.round((outer.value - inner.value) * 100) / 100)
            })
            if (seen.size > 0 && flowEngine.freeInFlight === 0) done(seen.size)
            else requestAnimationFrame(look)
          }
          requestAnimationFrame(look)
        }),
    )
  }

  expect(await widthsOfABurst()).toBeGreaterThan(3)
  // The three beats of a rest take 3.6 s: they are long over when the second burst is sent.
  await page.waitForTimeout(4000)
  expect(await widthsOfABurst()).toBeGreaterThan(3)
  expect(errors).toEqual([])
})
