import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, ui, viewAtRest } from './helpers.ts'

/**
 * A connector that means trust is drawn as two lines side by side (src/scene/edges/look.ts, `TWO_LINES`), read
 * from a picture of the stage: across the connector the picture goes page, line, page, line, page. In the
 * classic interface, which `openApp` opens every page in.
 */

interface Spot {
  x: number
  y: number
}

/** How light the page is along a straight walk between two of its points: a reading for every half pixel. */
async function lightAlong(page: Page, from: Spot, to: Spot): Promise<number[]> {
  const left = Math.floor(Math.min(from.x, to.x)) - 1
  const top = Math.floor(Math.min(from.y, to.y)) - 1
  const width = Math.ceil(Math.abs(to.x - from.x)) + 3
  const height = Math.ceil(Math.abs(to.y - from.y)) + 3
  const shot = await page.screenshot({ clip: { x: left, y: top, width, height } })
  return page.evaluate(
    async ({ base64, from, to, left, top, width, height }) => {
      const image = new Image()
      image.src = `data:image/png;base64,${base64}`
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      const { data } = context.getImageData(0, 0, width, height)
      const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) * 2))
      const light: number[] = []
      for (let step = 0; step <= steps; step++) {
        const x = Math.min(width - 1, Math.max(0, Math.floor(from.x + ((to.x - from.x) * step) / steps - left)))
        const y = Math.min(height - 1, Math.max(0, Math.floor(from.y + ((to.y - from.y) * step) / steps - top)))
        const at = 4 * (y * width + x)
        light.push(0.2126 * data[at] + 0.7152 * data[at + 1] + 0.0722 * data[at + 2])
      }
      return light
    },
    { base64: shot.toString('base64'), from, to, left, top, width, height },
  )
}

/** The pieces of a connector's line as the stage draws them, on the page: [from, to] for each. */
const piecesOnPage = (page: Page, id: string): Promise<Array<[Spot, Spot]>> =>
  page.evaluate((edgeId) => {
    const { root } = window.__app.bridge
    const camera = root!.camera
    camera.updateMatrixWorld()
    const rect = root!.gl.domElement.getBoundingClientRect()
    const line = root!.scene.getObjectByName(`edge:${edgeId}`)!.children.find((child: any) => child.isLineSegments2 && child.material.dashed !== undefined && child.name === '') as any
    const starts = line.geometry.getAttribute('instanceStart')
    const ends = line.geometry.getAttribute('instanceEnd')
    const spot = (attribute: any, at: number) => {
      const v = camera.position.clone().set(attribute.getX(at), attribute.getY(at), attribute.getZ(at)).applyMatrix4(line.matrixWorld).project(camera)
      return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
    }
    return Array.from({ length: starts.count }, (_, at) => [spot(starts, at), spot(ends, at)] as [{ x: number; y: number }, { x: number; y: number }])
  }, id)

/** A walk straight across a connector, `along` of the way down its longest piece (its middle unless told), `reach` pixels to either side. */
async function across(page: Page, id: string, along = 0.5, reach = 14): Promise<[Spot, Spot]> {
  const pieces = await piecesOnPage(page, id)
  const [from, to] = pieces.reduce((longest, piece) => (Math.hypot(piece[1].x - piece[0].x, piece[1].y - piece[0].y) > Math.hypot(longest[1].x - longest[0].x, longest[1].y - longest[0].y) ? piece : longest))
  const length = Math.hypot(to.x - from.x, to.y - from.y)
  const side = { x: (-(to.y - from.y) / length) * reach, y: ((to.x - from.x) / length) * reach }
  const middle = { x: from.x + (to.x - from.x) * along, y: from.y + (to.y - from.y) * along }
  return [{ x: middle.x - side.x, y: middle.y - side.y }, { x: middle.x + side.x, y: middle.y + side.y }]
}

/** How many times a walk passes over a line: the stretches lighter than half way between the page and the line. */
function runs(light: readonly number[]): number {
  const page = Math.min(...light)
  const line = Math.max(...light)
  if (line - page < 60) return 0
  const half = (page + line) / 2
  return light.filter((value, at) => value > half && !(light[at - 1] > half)).length
}

/** The readings of a walk across a connector once they stand still: the same twice in a row, a frame apart. */
async function runsAcross(page: Page, id: string, along?: number, reach?: number): Promise<number> {
  await viewAtRest(page)
  let last = -1
  for (let turn = 0; turn < 20; turn++) {
    const [from, to] = await across(page, id, along, reach)
    const now = runs(await lightAlong(page, from, to))
    if (now === last) return now
    last = now
  }
  return last
}

const zoomTo = async (page: Page, percent: number): Promise<void> => {
  await page.evaluate((to) => window.__app.bridge.camera!.zoomTo(to, { animate: false }), percent)
  await viewAtRest(page)
}

test('a connector that means trusts is two lines with a gap in the flat view and in 3D, one line when zoomed far out, one connector under the pointer, and one line again when the word is taken off', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  // A drawing of its own: an account, a role and a ledger, the role and the ledger well under the account so that
  // the first connector bends and runs clear of every name; it says that the account trusts the role, the second says nothing.
  await page.evaluate(() => {
    const { useDoc } = window.__app
    const { doc } = useDoc.getState()
    const names: Record<string, string> = { n_a: 'Audit account', n_b: 'Billing role', n_c: 'Ledger' }
    const nodes = Object.fromEntries(Object.entries(doc.nodes as Record<string, any>).map(([id, node]) => [id, { ...node, label: names[id], position: id === 'n_a' ? node.position : { x: id === 'n_b' ? 60 : 320, z: 420 } }]))
    const edges = { ...doc.edges, e_ab: { ...doc.edges.e_ab, means: 'trusts' } }
    useDoc.getState().setDocument({ ...doc, name: 'Who trusts whom', nodes, edges })
    window.__app.bridge.camera!.fit('all', { animate: false })
  })
  await zoomTo(page, 100)

  // The flat view: two lines across the one, one across the other.
  expect(await runsAcross(page, 'e_ab')).toBe(2)
  expect(await runsAcross(page, 'e_bc')).toBe(1)

  // Nothing crosses the gap, round the bends too: along the middle of the connector the picture is the page.
  // (Read half as large again: the gap is then three pixels, and its middle one is the page wherever the line falls.)
  await zoomTo(page, 150)
  const lineLight = Math.max(...(await lightAlong(page, ...(await across(page, 'e_ab')))))
  const pieces = await piecesOnPage(page, 'e_ab')
  expect(pieces.length).toBeGreaterThan(1)
  for (const [at, [from, to]] of pieces.entries()) {
    const middle = await lightAlong(page, from, to)
    // But for ten pixels at the two ends of the connector, where its shape and its arrowhead stand.
    const clear = middle.slice(at === 0 ? 20 : 0, at === pieces.length - 1 ? -20 : undefined)
    expect(Math.max(...clear)).toBeLessThan(lineLight * 0.6)
  }

  // One connector under the pointer: in the gap it is that connector, and a click there selects it alone.
  await zoomTo(page, 100)
  const [over, under] = await across(page, 'e_ab')
  const gap = { x: (over.x + under.x) / 2, y: (over.y + under.y) / 2 }
  await page.mouse.move(gap.x + 3, gap.y + 3)
  await page.mouse.move(gap.x, gap.y)
  await expect.poll(() => ui<string | null>(page, 'hoveredEdgeId')).toBe('e_ab')
  await page.mouse.click(gap.x, gap.y)
  expect(await ui<{ nodeIds: string[]; edgeIds: string[] }>(page, 'selection')).toMatchObject({ nodeIds: [], edgeIds: ['e_ab'] })
  // Selected it is two lines still, read beside the handle that stands on the middle of the piece.
  expect(await runsAcross(page, 'e_ab', 0.3)).toBe(2)
  await page.evaluate(() => window.__app.useUI.getState().clearSelection())
  await page.mouse.move(5, 5)

  // At half the size it is two lines still; zoomed far out, one line, as the other connector; zoomed in again, two.
  await zoomTo(page, 50)
  expect(await runsAcross(page, 'e_ab')).toBe(2)
  // (A shorter walk: so far out the shapes stand close by.)
  await zoomTo(page, 20)
  expect(await runsAcross(page, 'e_ab', 0.5, 4)).toBe(1)
  expect(await runsAcross(page, 'e_bc', 0.5, 4)).toBe(1)
  await zoomTo(page, 100)
  expect(await runsAcross(page, 'e_ab')).toBe(2)

  // In 3D too.
  await page.evaluate(() => window.__app.useUI.getState().setViewMode('3d'))
  await viewAtRest(page)
  expect(await runsAcross(page, 'e_ab')).toBe(2)
  expect(await runsAcross(page, 'e_bc')).toBe(1)
  await page.evaluate(() => window.__app.useUI.getState().setViewMode('2d'))
  await zoomTo(page, 100)

  // The word alone decides: taken off, the connector is one line on the next frame at rest; one Undo brings the two back.
  await page.evaluate(() =>
    window.__app.useDoc.getState().apply((draft: { edges: Record<string, { means?: string }> }) => {
      delete draft.edges.e_ab.means
    }),
  )
  expect(await runsAcross(page, 'e_ab')).toBe(1)
  await page.evaluate(() => window.__app.useDoc.getState().undo())
  expect(await runsAcross(page, 'e_ab')).toBe(2)
  expect(errors).toEqual([])
})
