import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { edgeCount, openApp } from './helpers.ts'

/**
 * Live events from AWS on the drawing, with no account: events are mapped onto the drawing, so that a person
 * sees where each is routed to and can trace a request live: the example
 * "AgentCore agent with a gateway (AWS)", Observe, the button AWS, "Play the recorded request", by the keys. The
 * marks are read from the scene by their names, the words from the page.
 */

test.use({ viewport: { width: 1280, height: 720 } })

interface Drawn {
  name: string
  visible: boolean
  userData: { words?: string; why?: string; digits?: number }
}

/** The marks of live events from AWS that are in the scene, in the order they were laid, in words. */
const marks = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const { bridge, useDoc } = window.__arch3d
    const { edges, nodes } = useDoc.getState().doc
    const label = (id: string): string => nodes[id]?.label ?? id
    const found: string[] = []
    bridge.root.scene.traverse((object: Drawn) => {
      const [kind, id] = object.name.split(':')
      if (kind === 'aws-plate' && object.visible) found.push(`${label(edges[id].source.nodeId)} > ${label(edges[id].target.nodeId)}: ${object.userData.words}`)
      if (kind === 'aws-ring') found.push(`ring: ${label(id)}`)
      if (kind === 'aws-undrawn') found.push(`undrawn: ${id.split('>').map(label).join(' > ')}`)
    })
    return found
  })

/** Waits, looking in every frame, until the scene holds this many marks whose words begin so. */
const untilMarks = (page: Page, begins: string, count: number): Promise<unknown> =>
  page.waitForFunction(
    ([kind, wanted]) => {
      let found = 0
      window.__arch3d.bridge.root.scene.traverse((object: Drawn) => {
        if (object.name.startsWith(kind as string) && object.visible) found++
      })
      return found === wanted
    },
    [begins, count] as const,
    { timeout: 15_000 },
  )

/** The plates that stand: the stream's own words under each one's time, and how high its digits are on the screen, in pixels. */
const plates = (page: Page): Promise<Array<{ why: string; digits: number }>> =>
  page.evaluate(() => {
    const found: Array<{ why: string; digits: number }> = []
    window.__arch3d.bridge.root.scene.traverse((object: Drawn) => {
      if (object.name.startsWith('aws-plate:') && object.visible) found.push({ why: object.userData.why ?? '', digits: object.userData.digits ?? 0 })
    })
    return found
  })

/** From anywhere, by the keys alone: the list of commands, the command's own title typed, Enter. */
async function playFromTheList(page: Page): Promise<void> {
  const title = await page.evaluate(() => (window.__arch3d.allCommands() as Array<{ id: string; title: string }>).find((command) => command.id === 'aws.playRecorded')!.title)
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByRole('combobox').first().waitFor()
  await page.keyboard.type(title)
  await expect(page.getByRole('option').first()).toContainText(title)
  await page.keyboard.press('Enter')
}

/** The button AWS once the focus stands on it: Enter opens its menu on the first row, Enter takes "Play the recorded request". */
async function playFromTheButton(page: Page): Promise<void> {
  await page.locator('[data-menu="aws"]').focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menu').getByRole('menuitem').first()).toContainText('Play the recorded request')
  await page.keyboard.press('Enter')
}

test('the recorded request lights the drawing hop by hop, in the order it happened, with the time on each connector and the failure in red', async ({ page }) => {
  const errors = await openApp(page, 'sample=agentcore-on-aws&view=observe&mode=2d')
  await expect(page.getByTestId('aws-chip')).toHaveText('AWS: not connected')
  await playFromTheList(page)
  await expect(page.getByTestId('aws-chip')).toContainText('AWS: a recorded request (no account)')

  // The first request: four hops, the client's call first and never a tool's.
  await untilMarks(page, 'aws-plate:', 4)
  expect(await marks(page)).toEqual(['Client > Agent runtime: 3.1 s', 'Agent runtime > Orders API: 0.4 s', 'Agent runtime > Tools gateway: 2 s', 'Tools gateway > Orders tool: 0.8 s'])
  // A room reads the times: in this window the digits of every plate are at least 14 px high.
  expect(Math.min(...(await plates(page)).map((plate) => plate.digits))).toBeGreaterThanOrEqual(14)

  // The second request fails at the tool: its plate says so, and the shape wears the red ring.
  await untilMarks(page, 'aws-ring:n_tool', 1)
  const failed = await marks(page)
  expect(failed).toContain('Tools gateway > Orders tool: failed · 0.6 s')
  expect(failed).toContain('ring: Orders tool')
  // Why it failed stands where the eye is: under the time on the red plate, in the stream's own words.
  expect((await plates(page)).map((plate) => plate.why)).toContain('the tool refused order 0')
  // The one call of a tool that is not drawn is said once, beside the chip, while the marks stand.
  await expect(page.getByTestId('aws-chip')).toContainText('1 hop has no shape on this drawing: the tool refunds')
  await expect(page.getByTestId('live-fact')).toHaveText('Live events: a recorded request, 8 shown')

  // The stream's own words stand in the button's menu.
  await page.locator('[data-menu="aws"]').focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menu')).toContainText('From AWS: 8 hops lit, 1 event at a shape.')
  await expect(page.getByRole('menu')).toContainText('Failed at Orders tool: the tool refused order 0')
  await page.keyboard.press('Escape')

  // Six seconds after the last hop nothing of it is left on the stage.
  await untilMarks(page, 'aws-', 0)
  expect(errors).toEqual([])
})

test('while a play runs no cloud stands on a plate, a small drawing says to zoom in, and Stop ends the play at once', async ({ page }) => {
  // In 3D the example opens small, as it does from the list of examples.
  const errors = await openApp(page, 'sample=agentcore-on-aws&view=observe&mode=3d')
  const clouds = page.locator('[data-bound-sign]')
  await expect(clouds).toHaveCount(5)
  await playFromTheButton(page)
  await untilMarks(page, 'aws-plate:', 4)
  // Every shape of the example is at an end of a lit connector: its cloud rests while the plate stands.
  await expect(clouds).toHaveCount(0)
  // The plates keep digits a desk reads (11 px), and the chip says how a room reads them.
  expect(Math.min(...(await plates(page)).map((plate) => plate.digits))).toBeGreaterThanOrEqual(11)
  await expect(page.getByTestId('aws-chip')).toContainText('Zoom in to read the times')

  // The second request waits: the button's first row is "Stop" now, and Enter takes it.
  await page.locator('[data-menu="aws"]').focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menu').getByRole('menuitem').first()).toContainText('Stop')
  await page.keyboard.press('Enter')
  await untilMarks(page, 'aws-', 0)
  await expect(clouds).toHaveCount(5)
  // Nothing of the play comes after it: the second request would have lit its first hop by now.
  await page.waitForTimeout(2_500)
  expect(await marks(page)).toEqual([])
  expect(errors).toEqual([])
})

test('a hop that no connector carries is a dashed line between the two shapes, and nothing is written to the drawing', async ({ page }) => {
  const errors = await openApp(page, 'sample=agentcore-on-aws&view=observe&mode=2d')
  await page.evaluate(() => {
    const { doc, removeEdges } = window.__arch3d.useDoc.getState()
    const edges = Object.values(doc.edges) as Array<{ id: string; source: { nodeId: string }; target: { nodeId: string } }>
    removeEdges(edges.filter((edge) => edge.source.nodeId === 'n_runtime' && edge.target.nodeId === 'n_gateway').map((edge) => edge.id))
  })
  expect(await edgeCount(page)).toBe(3)
  await playFromTheButton(page)
  await untilMarks(page, 'aws-undrawn:', 1)
  expect(await marks(page)).toContain('undrawn: Agent runtime > Tools gateway')
  expect(await edgeCount(page)).toBe(3)
  expect(errors).toEqual([])
})
