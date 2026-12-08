import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * Some shapes did not look level when dragged side by side, a queue and an AI agent for one, though their
 * two boxes met exactly: the robot's head stood 12 units low in its box, under its
 * antenna, a speech bubble stood 10 units high over its tail and a thought bubble 14 over its two rounds. One
 * under the other it was the same: a feature flag stood 6.5 units to the left, beside the cut in its right end.
 * What a person sees is held here, on the board from above; src/art/level.test.ts holds every picture of the
 * default set to the same bound.
 */

/** How far the middles of two bodies in one row or in one column may stand apart, in the drawing's units. */
const LEVEL = 3
/** How unlike the sheet a pixel is, over its three colours together, before it counts as drawn. */
const DRAWN = 96

interface OnPage {
  x: number
  y: number
  width: number
  height: number
  /** How many pixels one unit of the drawing takes. */
  unit: number
}

/** How the two shapes of a case stand: side by side in one row, or one under the other in one column. */
type Line = 'row' | 'column'

/** A shape of `neighbour` and one of `concept` in one row or one column on an empty board, nothing selected, both whole in view. */
async function inOneLine(page: Page, neighbour: string, concept: string, line: Line): Promise<{ first: string; second: string }> {
  const made = await page.evaluate(([firstConcept, secondConcept, inLine]) => {
    const { useDoc, useUI, runCommand } = window.__arch3d
    const { doc } = useDoc.getState()
    useDoc.getState().removeItems(Object.keys(doc.nodes), Object.keys(doc.edges))
    const layerId = useUI.getState().activeLayerId
    const first = useDoc.getState().addNode({ layerId, concept: firstConcept, x: 0, z: 0 }) as string
    const second = useDoc.getState().addNode({ layerId, concept: secondConcept, x: inLine === 'row' ? 180 : 0, z: inLine === 'row' ? 0 : 180 }) as string
    useUI.getState().select({ nodeIds: [], edgeIds: [] })
    runCommand('view.fit')
    return { first, second }
  }, [neighbour, concept, line])
  await viewAtRest(page)
  return made
}

/** The box of a shape on the page, from above. */
const boxOnPage = (page: Page, id: string): Promise<OnPage> =>
  page.evaluate((nodeId) => {
    const { useDoc, bridge } = window.__arch3d
    const { position, size } = useDoc.getState().doc.nodes[nodeId] as { position: { x: number; z: number }; size: { width: number; depth: number } }
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const stage = bridge.root!.gl.domElement.getBoundingClientRect()
    const onPage = (x: number, z: number) => {
      const seen = camera.position.clone().set(x, 0, z).project(camera)
      return { x: stage.left + ((seen.x + 1) / 2) * stage.width, y: stage.top + ((1 - seen.y) / 2) * stage.height }
    }
    const from = onPage(position.x - size.width / 2, position.z - size.depth / 2)
    const to = onPage(position.x + size.width / 2, position.z + size.depth / 2)
    return { x: from.x, y: from.y, width: to.x - from.x, height: to.y - from.y, unit: (to.y - from.y) / size.depth }
  }, id)

/**
 * Where the middle of a shape's body is on the page, down it for two in a row and across it for two in a column:
 * the middle of the rows of its box (or of its columns) that hold at least half as much drawing as its fullest,
 * so that an antenna counts as little here as it does to the eye.
 */
async function bodyMiddle(page: Page, box: OnPage, line: Line): Promise<number> {
  const clip = { x: Math.floor(box.x), y: Math.floor(box.y), width: Math.ceil(box.width), height: Math.ceil(box.height) }
  const shot = await page.screenshot({ clip })
  const body = await page.evaluate(
    async ({ base64, drawn, column }) => {
      const image = new Image()
      image.src = `data:image/png;base64,${base64}`
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      const { data } = context.getImageData(0, 0, image.width, image.height)
      // A tile leaves the corners of its box to the sheet: the first pixel is the sheet's colour.
      const unlikeSheet = (x: number, y: number) => {
        const at = (y * image.width + x) * 4
        return Math.abs(data[at] - data[0]) + Math.abs(data[at + 1] - data[1]) + Math.abs(data[at + 2] - data[2]) > drawn
      }
      const [lines, across] = column ? [image.width, image.height] : [image.height, image.width]
      const full = Array.from({ length: lines }, (_, at) => {
        let count = 0
        for (let along = 0; along < across; along++) if (column ? unlikeSheet(at, along) : unlikeSheet(along, at)) count++
        return count
      })
      const enough = Math.max(...full) / 2
      const held = full.flatMap((count, at) => (count > 0 && count >= enough ? [at] : []))
      return { from: held[0], to: held[held.length - 1] + 1, of: lines }
    },
    { base64: shot.toString('base64'), drawn: DRAWN, column: line === 'column' },
  )
  const share = (body.from + body.to) / 2 / body.of
  return line === 'row' ? clip.y + share * clip.height : clip.x + share * clip.width
}

/**
 * How far the middle of the body of a shape of `concept` stands from the middle of the body of a `neighbour`, in
 * the drawing's units: under it where the two are side by side in one row, to its right where they are in one column.
 */
async function offNeighbour(page: Page, concept: string, neighbour: string, line: Line): Promise<number> {
  await openApp(page, 'sample=tiny&mode=2d&theme=dark')
  const { first, second } = await inOneLine(page, neighbour, concept, line)
  const neighbourBox = await boxOnPage(page, first)
  const box = await boxOnPage(page, second)
  // The two boxes are in one line, as the snapping leaves two shapes dragged side by side or one under the other.
  const middle = (of: OnPage) => (line === 'row' ? of.y + of.height / 2 : of.x + of.width / 2)
  expect(Math.abs(middle(neighbourBox) - middle(box))).toBeLessThan(1)
  return ((await bodyMiddle(page, box, line)) - (await bodyMiddle(page, neighbourBox, line))) / box.unit
}

test('an AI agent stands level beside a queue: from above, the middle of its body is on the middle of the queue\'s', async ({ page }) => {
  expect(Math.abs(await offNeighbour(page, 'agent', 'queue', 'row'))).toBeLessThanOrEqual(LEVEL)
})

test('a conversation stands level beside a queue: from above, the middle of its body is on the middle of the queue\'s', async ({ page }) => {
  expect(Math.abs(await offNeighbour(page, 'conversation', 'queue', 'row'))).toBeLessThanOrEqual(LEVEL)
})

test('a session stands level beside an AI agent: from above, the middle of its body is on the middle of the agent\'s', async ({ page }) => {
  expect(Math.abs(await offNeighbour(page, 'agent-session', 'agent', 'row'))).toBeLessThanOrEqual(LEVEL)
})

test('a feature flag stands in line under a queue: from above, the middle of its body is under the middle of the queue\'s', async ({ page }) => {
  expect(Math.abs(await offNeighbour(page, 'feature-flag', 'queue', 'column'))).toBeLessThanOrEqual(LEVEL)
})
