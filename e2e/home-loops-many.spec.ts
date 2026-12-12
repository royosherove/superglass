import { expect, test } from '@playwright/test'
import { drag, homeLoopCount, homeLoopReach, nodePosition, openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/**
 * Many loops at one shape, in the flat view: a home with two hundred ends round it. However many of the ends have a
 * loop, the stage draws the loops by the same few draw calls, and the loops follow the home when it is dragged.
 */

const ENDS = 200

test('two hundred loops at one shape take no more draw calls than twenty-four, and follow the shape when it is dragged', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'mode=2d&sample=loops')
  await viewAtRest(page)

  /** Lays the home and its ends, with a loop from the home to the first `loops` of them: the draw calls of a frame at rest. */
  const callsWith = async (loops: number): Promise<number> => {
    await page.evaluate(
      ({ ends, loops }) => {
        const { useDoc, runCommand } = window.__app
        const { doc } = useDoc.getState()
        const home = doc.nodes.n_home
        const nodes = { n_home: home }
        // The ends on a spiral round the home, far enough apart that no two lie on each other.
        for (let at = 0; at < ends; at++) {
          const reach = 500 + 190 * Math.sqrt(at)
          Object.assign(nodes, { [`n_${at}`]: { ...home, id: `n_${at}`, label: `End ${at}`, position: { x: Math.round(Math.cos(at * 2.399963) * reach), z: Math.round(Math.sin(at * 2.399963) * reach) } } })
        }
        const made = Object.fromEntries(Array.from({ length: loops }, (_, at) => [`h_${at}`, { id: `h_${at}`, home: 'n_home', end: `n_${at}`, color: '#41e0ff' }]))
        useDoc.getState().setDocument({ ...doc, nodes, edges: {}, loops: made })
        runCommand('view.fit')
      },
      { ends: ENDS, loops },
    )
    await viewAtRest(page)
    await expect.poll(() => homeLoopCount(page)).toBe(loops)
    // The names of the shapes come onto the stage over a few frames: the count is taken once three frames in a row agree.
    return page.evaluate(async () => {
      const root = window.__app.bridge.root!
      const frame = () => new Promise((done) => requestAnimationFrame(done))
      const counts: number[] = []
      while (counts.length < 60 && !(counts.length >= 3 && counts.slice(-3).every((count) => count === counts.at(-1)))) {
        root.invalidate()
        await frame()
        await frame()
        counts.push(root.gl.info.render.calls)
      }
      return counts.at(-1)!
    })
  }

  const few = await callsWith(24)
  const many = await callsWith(ENDS)
  expect(many).toBeLessThanOrEqual(few)

  // The home dragged by a real pointer: every loop is still drawn, and two of them reach otherwise than before.
  const watched = ['h_0', 'h_7']
  const reaches = () => Promise.all(watched.map((id) => homeLoopReach(page, id)))
  const before = await reaches()
  expect(before.every((reach) => reach !== null && reach.width + reach.depth > 100)).toBe(true)
  const stood = await nodePosition(page, 'n_home')
  const grab = await shapeOnPage(page, 'n_home')
  await drag(page, grab, { x: grab.x + 40, y: grab.y + 30 })
  const moved = await nodePosition(page, 'n_home')
  expect(Math.hypot(moved.x - stood.x, moved.z - stood.z)).toBeGreaterThan(20)
  await expect.poll(() => homeLoopCount(page)).toBe(ENDS)
  const after = await reaches()
  watched.forEach((_, at) => expect(after[at]).not.toEqual(before[at]))
  expect(after.every((reach) => reach !== null && reach.width + reach.depth > 100)).toBe(true)
  expect(errors).toEqual([])
})
