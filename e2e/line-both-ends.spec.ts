import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp } from './helpers.ts'

/**
 * "Arrow at both ends" on the bar over a selected connector: one click gives the line an arrowhead at each end, a
 * second click takes the one at its start away, and Undo takes each click back. The example is "Ticket to merged
 * pull request" in Basic, in the flat view, in a window of 1280 x 720.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const SAMPLE = 'sample=ticket-to-pull-request&mode=2d&app=basic'
const NAME = 'Arrow at both ends'

interface Connector {
  id: string
  source: { nodeId: string }
  target: { nodeId: string }
  style: { arrowStart: string; arrowEnd: string }
}

interface Point {
  x: number
  y: number
}

const connectors = (page: Page) => page.evaluate(() => structuredClone(window.__app.useDoc.getState().doc.edges)) as Promise<Record<string, Connector>>
const undoSteps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length as number)
const selected = (page: Page) => page.evaluate(() => window.__app.useUI.getState().selection.edgeIds as string[])

/** The connector that leads from one shape to another, by the shapes' names. */
const connectorId = (page: Page, from: string, to: string) =>
  page.evaluate(
    ([from, to]) => {
      const { doc } = window.__app.useDoc.getState()
      const named = (name: string) => (Object.values(doc.nodes) as Array<{ id: string; label: string }>).find((node) => node.label === name)!.id
      return (Object.values(doc.edges) as Connector[]).find((edge) => edge.source.nodeId === named(from) && edge.target.nodeId === named(to))!.id
    },
    [from, to],
  )

/** A connector's line on the page, corner by corner, as the stage draws it (the app's own router, served by the page's dev server). */
const lineOnPage = (page: Page, id: string) =>
  page.evaluate(
    async ([id, router]) => {
      const { getRoutes } = await import(/* @vite-ignore */ router)
      const { useDoc, bridge } = window.__app
      const { camera, gl } = bridge.root
      camera.updateMatrixWorld()
      const rect = gl.domElement.getBoundingClientRect()
      const points = getRoutes(useDoc.getState().doc).get(id).points as Array<{ x: number; y: number; z: number }>
      return points.map((p) => {
        const v = camera.position.clone().set(p.x, p.y, p.z).project(camera)
        return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
      })
    },
    [id, '/src/geometry/routing.ts'],
  ) as Promise<Point[]>

/** The middle of a connector's longest drawn stretch: where a press takes the connector and no shape. */
async function middleOf(page: Page, id: string): Promise<Point> {
  const line = await lineOnPage(page, id)
  const stretches = line.slice(1).map((to, i) => ({ from: line[i], to, length: Math.hypot(to.x - line[i].x, to.y - line[i].y) }))
  const longest = stretches.reduce((a, b) => (b.length > a.length ? b : a))
  return { x: (longest.from.x + longest.to.x) / 2, y: (longest.from.y + longest.to.y) / 2 }
}

/** Waits until the view has come to rest: a connector's line is on the page where it was a moment before. */
async function viewAtRest(page: Page, id: string): Promise<void> {
  let last = ''
  await expect
    .poll(async () => {
      const now = JSON.stringify(await lineOnPage(page, id))
      const still = now === last
      last = now
      return still
    })
    .toBe(true)
}

/** How many arrowheads the stage draws for a connector now: the cones that are shown in its group of the scene. */
const arrowheads = (page: Page, id: string) =>
  page.evaluate((id) => {
    let count = 0
    window.__app.bridge.root.scene.getObjectByName(`edge:${id}`)?.traverse((o: any) => {
      if (o.isMesh && o.visible && o.geometry?.type === 'ConeGeometry') count += 1
    })
    return count
  }, id)

/** Waits until the stage draws that many arrowheads for the connector and the count stands still: two readings alike. */
async function drawsArrowheads(page: Page, id: string, count: number): Promise<void> {
  let last = -1
  await expect
    .poll(async () => {
      const was = last
      last = await arrowheads(page, id)
      return [was, last]
    })
    .toEqual([count, count])
}

test('one click on Arrow at both ends gives the selected connector an arrowhead at each end, on the stage and in the diagram, in one step of Undo; a second click takes the one at its start away; Undo takes each click back', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  const id = await connectorId(page, 'CI pipeline', 'Reviewer agent')
  await viewAtRest(page, id)
  const before = await connectors(page)
  const steps = await undoSteps(page)
  expect(before[id].style).toMatchObject({ arrowStart: 'none', arrowEnd: 'arrow' })
  // The button says both heads of the connector: it keeps that they were said, and Undo takes that back too.
  const oneHeaded = { ...before, [id]: { ...before[id], headsSaid: 'both' } }
  const twoHeaded = { ...oneHeaded, [id]: { ...oneHeaded[id], style: { ...before[id].style, arrowStart: 'arrow' } } }
  await drawsArrowheads(page, id, 1)

  // A click on its line selects it: the button stands on the bar right after "Arrowheads", not pressed, and says its name.
  const at = await middleOf(page, id)
  await page.mouse.click(at.x, at.y)
  await expect.poll(() => selected(page)).toEqual([id])
  const bar = page.getByTestId('selection-toolbar')
  const both = bar.getByRole('button', { name: NAME, exact: true })
  await expect
    .poll(async () => {
      const names = await bar.getByRole('button').evaluateAll((all) => all.map((button) => button.getAttribute('aria-label')))
      return names[names.indexOf('Arrowheads') + 1]
    })
    .toBe(NAME)
  await expect(both).toHaveAttribute('aria-pressed', 'false')
  await both.hover()
  await expect(page.getByRole('tooltip')).toHaveText(NAME)

  await both.click()
  await expect.poll(() => connectors(page)).toEqual(twoHeaded)
  await drawsArrowheads(page, id, 2)
  await expect(both).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => undoSteps(page)).toBe(steps + 1)

  await both.click()
  await expect.poll(() => connectors(page)).toEqual(oneHeaded)
  await drawsArrowheads(page, id, 1)
  await expect(both).toHaveAttribute('aria-pressed', 'false')
  await expect.poll(() => undoSteps(page)).toBe(steps + 2)

  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => connectors(page)).toEqual(twoHeaded)
  await drawsArrowheads(page, id, 2)
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => connectors(page)).toEqual(before)
  await drawsArrowheads(page, id, 1)
  await expect.poll(() => undoSteps(page)).toBe(steps)
  expect(errors).toEqual([])
})
