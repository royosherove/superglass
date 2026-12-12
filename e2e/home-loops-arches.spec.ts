import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { homeLoopCount, homeLoopHeights, openApp, viewAtRest } from './helpers.ts'

/**
 * Loops in the 3D view: the way out of each lies on the floor of its home's layer and its way back stands up as
 * an arch from the top of its end to the top of its home. The example is five loops inside each other at one home.
 */

const LOOPS = ['h_checks', 'h_ci', 'h_review', 'h_ticket', 'h_approver']

interface Rgb {
  red: number
  green: number
  blue: number
}

const apart = (a: Rgb, b: Rgb): number => Math.abs(a.red - b.red) + Math.abs(a.green - b.green) + Math.abs(a.blue - b.blue)

/** The colour that the stage draws the line of a loop in, as a picture of the page shows it. */
const colourOf = (page: Page, id: string): Promise<Rgb> =>
  page.evaluate((loopId) => {
    interface Lines {
      userData: { homeLoopsDrawn: Map<string, { sheaf: string; firstPiece: number }> }
      getObjectByName(name: string): { geometry: { attributes: { instanceColorStart: { data: { array: Float32Array } } } } }
    }
    const loops = (window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): Lines }).getObjectByName('home-loops')
    const stands = loops.userData.homeLoopsDrawn.get(loopId)!
    const first = stands.firstPiece * 6
    const linear = loops.getObjectByName(`home-loop-lines:${stands.sheaf}`).geometry.attributes.instanceColorStart.data.array.slice(first, first + 3)
    // The stage holds a colour as linear numbers; a picture shows it as the screen does.
    const [red, green, blue] = Array.from(linear, (part) => Math.round(255 * (part <= 0.0031308 ? 12.92 * part : 1.055 * part ** (1 / 2.4) - 0.055)))
    return { red, green, blue }
  }, id)

/** The whole stage as one picture, read point by point: the colour of the page at each of the places asked. */
async function coloursAt(page: Page, places: { x: number; y: number }[]): Promise<Rgb[]> {
  const shot = await page.screenshot()
  return page.evaluate(
    async ({ base64, places }) => {
      const image = new Image()
      image.src = `data:image/png;base64,${base64}`
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      const scale = image.width / window.innerWidth
      return places.map(({ x, y }) => {
        const [red, green, blue] = context.getImageData(Math.round(x * scale), Math.round(y * scale), 1, 1).data
        return { red, green, blue }
      })
    },
    { base64: shot.toString('base64'), places },
  )
}

/** The places of the page within two pixels of one. */
const about = ({ x, y }: { x: number; y: number }) => [-2, -1, 0, 1, 2].flatMap((dx) => [-2, -1, 0, 1, 2].map((dy) => ({ x: x + dx, y: y + dy })))

test('the 3D view draws each loop with its way back as an arch, a longer loop higher, and the flat view draws the flat loops again', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'sample=loops-nested&mode=3d')
  await viewAtRest(page)
  await expect.poll(() => homeLoopCount(page)).toBe(LOOPS.length)

  // Each loop has pieces that stand higher than its way out, and of the three inside each other the longer stands higher.
  const heights = Object.fromEntries(await Promise.all(LOOPS.map(async (id) => [id, await homeLoopHeights(page, id)] as const)))
  for (const id of LOOPS) expect(heights[id]!.highest, `the arch of ${id}`).toBeGreaterThan(heights[id]!.lowest + 20)
  expect(heights.h_review!.highest).toBeGreaterThan(heights.h_ci!.highest)
  expect(heights.h_ci!.highest).toBeGreaterThan(heights.h_checks!.highest)

  // The top of the longest of the three is on the page in the colour of its loop, and a little above it is the ground.
  const top = heights.h_review!.highestOnPage
  const colour = await colourOf(page, 'h_review')
  const seen = await coloursAt(page, [...about(top), ...about({ x: top.x, y: top.y - 12 })])
  expect(Math.min(...seen.slice(0, 25).map((at) => apart(at, colour))), 'the top of the arch in the colour of its loop').toBeLessThan(90)
  expect(Math.min(...seen.slice(25).map((at) => apart(at, colour))), 'the ground above the arch').toBeGreaterThan(150)

  // The flat view: the five loops again, and no drawn piece of a loop stands higher than its way out.
  await page.evaluate(() => window.__app.useUI.getState().setViewMode('2d'))
  await viewAtRest(page)
  await expect.poll(() => homeLoopCount(page)).toBe(LOOPS.length)
  for (const id of LOOPS) {
    const flat = await homeLoopHeights(page, id)
    expect(flat!.highest, `the flat loop ${id}`).toBe(flat!.lowest)
  }

  // A home on the first layer and its end on a layer above: the arch reaches the top of the end, and the way out lies on the home's floor.
  const { spread, top: endTop } = await page.evaluate(() => {
    const { useDoc, useUI, runCommand } = window.__app
    const { doc } = useDoc.getState()
    const [like] = Object.values(doc.nodes as Record<string, { lift: number; size: { height: number } }>)
    const upper = { ...doc.layers[0], id: 'l_upper', name: 'Upper' }
    const nodes = {
      n_low: { ...like, id: 'n_low', label: 'Low', layerId: doc.layers[0].id, position: { x: 0, z: 0 } },
      n_high: { ...like, id: 'n_high', label: 'High', layerId: upper.id, position: { x: 400, z: 0 } },
    }
    useDoc.getState().setDocument({ ...doc, layers: [doc.layers[0], upper], nodes, edges: {}, loops: { h_up: { id: 'h_up', home: 'n_low', end: 'n_high', color: '#41e0ff' } } })
    useUI.getState().setViewMode('3d')
    runCommand('view.fit')
    return { spread: doc.settings.layerSpacing, top: like.lift + like.size.height }
  })
  await viewAtRest(page)
  await expect.poll(() => homeLoopCount(page)).toBe(1)
  const between = await homeLoopHeights(page, 'h_up')
  expect(between!.highest).toBeGreaterThanOrEqual(spread + endTop)
  expect(between!.lowest).toBeLessThan(endTop)
  expect(errors).toEqual([])
})

test('in the 3D view two hundred loops at one shape take no more draw calls than twenty-four', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'mode=3d&sample=loops')
  await viewAtRest(page)

  /** Lays the home and two hundred ends, with a loop from the home to the first `loops` of them: the draw calls of a frame at rest. */
  const callsWith = async (loops: number): Promise<number> => {
    await page.evaluate((loops) => {
      const { useDoc, runCommand } = window.__app
      const { doc } = useDoc.getState()
      const home = doc.nodes.n_home
      const nodes = { n_home: home }
      // The ends on a spiral round the home, far enough apart that no two lie on each other.
      for (let at = 0; at < 200; at++) {
        const reach = 500 + 190 * Math.sqrt(at)
        Object.assign(nodes, { [`n_${at}`]: { ...home, id: `n_${at}`, label: `End ${at}`, position: { x: Math.round(Math.cos(at * 2.399963) * reach), z: Math.round(Math.sin(at * 2.399963) * reach) } } })
      }
      const made = Object.fromEntries(Array.from({ length: loops }, (_, at) => [`h_${at}`, { id: `h_${at}`, home: 'n_home', end: `n_${at}`, color: '#41e0ff' }]))
      useDoc.getState().setDocument({ ...doc, nodes, edges: {}, loops: made })
      runCommand('view.fit')
    }, loops)
    await viewAtRest(page)
    await expect.poll(() => homeLoopCount(page)).toBe(loops)
    // The names of the shapes come onto the stage over a few frames: the count is taken once three frames in a row agree.
    // The 3D stage is drawn in more than one pass and the renderer counts each pass anew: here the passes of a frame are counted together.
    return page.evaluate(async () => {
      const root = window.__app.bridge.root!
      const { info } = root.gl
      const frame = () => new Promise((done) => requestAnimationFrame(done))
      const counts: number[] = []
      info.autoReset = false
      while (counts.length < 60 && !(counts.length >= 3 && counts.slice(-3).every((count) => count === counts.at(-1)))) {
        info.reset()
        root.invalidate()
        await frame()
        await frame()
        counts.push(info.render.calls)
      }
      info.autoReset = true
      return counts.at(-1)!
    })
  }

  const few = await callsWith(24)
  const many = await callsWith(200)
  expect(many).toBeLessThanOrEqual(few)
  expect(errors).toEqual([])
})
