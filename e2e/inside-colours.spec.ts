import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { PLAY_KEY, pressChord } from './keys.ts'

/**
 * Basic's data flow in a diagram inside a shape: data that comes in from the diagram above keeps the colours it
 * has there, at every level of "A bike share in three levels".
 */

/** The first three colours that starting shapes give their data by themselves on a dark canvas (`AUTO_ON_DARK`, src/workMark/auto.ts). */
const [VIOLET, ORANGE_RED, MINT] = ['#9178ff', '#ff4b00', '#00e1a5']
const THREE = [VIOLET, ORANGE_RED, MINT]
/** What a line of the block says after the name of a shape of a diagram above (`OUTSIDE_THIS_DIAGRAM`, src/workMark/words.ts). */
const OUTSIDE_THIS_DIAGRAM = 'outside this diagram'

interface Seen {
  ids: number[]
  colours: string[]
}
/** The dots seen so far at one level, by the first line of the name of the shape each left and of the shape each travels to. */
interface Dots {
  left: Record<string, Seen>
  reached: Record<string, Seen>
}
/** How much must have been seen: so many dots that left a shape, so many colours on them, so many dots on their way to a shape. */
interface Enough {
  left?: Record<string, number>
  coloursLeft?: Record<string, number>
  reached?: Record<string, number>
}

const openDiagram = (page: Page) => page.evaluate(() => (window.__app.useDoc.getState().doc.openDiagramId ?? null) as string | null)
const idOf = (page: Page, name: string) =>
  page.evaluate((first) => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((node) => node.label.split('\n')[0] === first)!.id, name)
const chordOf = (page: Page, command: string) =>
  page.evaluate((id) => (window.__app.allCommands() as Array<{ id: string; keys?: string[] }>).find((one) => one.id === id)!.keys![0], command)
const blockLines = (page: Page) => page.locator('[data-testid="flow-marks"] [role="listitem"]')
const blockDots = (page: Page) => page.locator('[data-testid="flow-marks"] svg > g:first-child').evaluateAll((tiles) => tiles.map((tile) => tile.getAttribute('fill')))
const dotsSent = (page: Page) => page.evaluate(() => window.__app.sim.flowEngine.stats.emitted as number)
/** A line of the block that names a shape of the diagram above. */
const fromOutside = (name: string) => new RegExp(`^from ${name}\\b.*, ${OUTSIDE_THIS_DIAGRAM}$`)

/** The page itself looks at the dots in every frame it draws, until enough were seen: a wait for a state, not for a time. */
async function dotsSeen(page: Page, level: string, enough: Enough): Promise<Dots> {
  const seen = await page.waitForFunction(
    ({ level, enough }) => {
      const { useDoc, sim } = window.__app
      const { doc } = useDoc.getState()
      const levels = ((window as unknown as { dotsSeen?: Record<string, Dots> }).dotsSeen ??= {})
      const kept = (levels[level] ??= { left: {}, reached: {} })
      const note = (side: Record<string, Seen>, shape: string, packet: { id: number; color: string }): void => {
        const at = (side[doc.nodes[shape].label.split('\n')[0]] ??= { ids: [], colours: [] })
        if (!at.ids.includes(packet.id)) at.ids.push(packet.id)
        if (!at.colours.includes(packet.color)) at.colours.push(packet.color)
      }
      for (const packet of sim.flowEngine.packets as Array<{ id: number; edgeId: string; color: string }>) {
        const edge = doc.edges[packet.edgeId]
        if (!edge) continue
        note(kept.left, edge.source.nodeId, packet)
        note(kept.reached, edge.target.nodeId, packet)
      }
      const has = (side: Record<string, Seen>, wanted: Record<string, number> = {}, of: keyof Seen): boolean => Object.entries(wanted).every(([name, count]) => (side[name]?.[of].length ?? 0) >= count)
      return has(kept.left, enough.left, 'ids') && has(kept.left, enough.coloursLeft, 'colours') && has(kept.reached, enough.reached, 'ids') ? kept : null
    },
    { level, enough },
    { timeout: 60_000 },
  )
  return (await seen.jsonValue()) as Dots
}

test('in Basic a diagram inside a shape plays the data that comes in from outside in the colours it has in the diagram above: each dot keeps its colour, the block names where each colour comes from, and the diagram above is as it was left', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'app=basic&sample=c4-three-levels&mode=2d')
  await viewAtRest(page)
  const [open, back] = [await chordOf(page, 'diagram.open'), await chordOf(page, 'diagram.close')]
  const undoSteps = () => page.evaluate(() => window.__app.useDoc.getState().past.length)
  const steps = await undoSteps()
  /** Takes the shape in hand with the pointer and opens the diagram inside it with the key. */
  const goInto = async (name: string, diagram: string): Promise<void> => {
    const at = await shapeOnPage(page, await idOf(page, name))
    await page.mouse.click(at.x, at.y)
    await pressChord(page, open, 'windows')
    await expect.poll(() => openDiagram(page)).toBe(diagram)
    await viewAtRest(page)
  }
  const goBack = async (diagram: string | null): Promise<void> => {
    await pressChord(page, back, 'windows')
    await expect.poll(() => openDiagram(page)).toBe(diagram)
    await viewAtRest(page)
  }

  // The main diagram: Rider and Mechanic start data, each in a colour of its own, and the block says which is which.
  const outside = await page.evaluate(() => {
    const { useDoc, sim } = window.__app
    const { nodes } = useDoc.getState().doc
    const graph = sim.flowEngine.topology
    return Object.fromEntries((graph.sources as string[]).map((id) => [nodes[id].label.split('\n')[0], graph.nodes.get(id).auto as string]))
  })
  expect(outside).toEqual({ Rider: VIOLET, Mechanic: ORANGE_RED })
  await page.keyboard.press(PLAY_KEY)
  await expect(blockLines(page)).toHaveText([/^from Rider\b/, /^from Mechanic\b/])
  await dotsSeen(page, 'outside', { left: { Rider: 1, Mechanic: 1 } })
  const sentOutside = await dotsSent(page)

  // Inside "Bike share", while it plays: what leaves the shape where Rider's line comes in wears Rider's colour,
  // what leaves the one of Mechanic's line wears Mechanic's, and Dock, where data starts here, a third.
  await goInto('Bike share', 'g_containers')
  const containers = await dotsSeen(page, 'containers', { left: { "Rider's app": 3, 'Workshop page': 3, Dock: 3 } })
  expect(containers.left["Rider's app"].colours).toEqual([VIOLET])
  expect(containers.left['Workshop page'].colours).toEqual([ORANGE_RED])
  expect(containers.left.Dock.colours).toEqual([MINT])
  await expect(blockLines(page)).toHaveText([fromOutside('Rider'), fromOutside('Mechanic'), /^from Dock\b(?!.*outside)/])
  expect(await blockDots(page)).toEqual(THREE)

  // Inside "Dock events" one shape starts data: its dots wear the three colours that reach the queue above, and keep them.
  await goInto('Dock events', 'g_m_dock_events')
  const messages = await dotsSeen(page, 'messages', { coloursLeft: { Gateway: 3 }, reached: { Rentals: 3 } })
  expect([...messages.left.Gateway.colours].sort()).toEqual([...THREE].sort())
  for (const colour of messages.reached.Rentals.colours) expect(THREE).toContain(colour)
  await expect(blockLines(page)).toHaveText([fromOutside('Rider'), fromOutside('Mechanic'), fromOutside('Dock')])
  expect(await blockDots(page)).toEqual(THREE)

  // Back, twice: the main diagram is as it was left, and nothing was written.
  await goBack('g_containers')
  await goBack(null)
  await expect(blockLines(page)).toHaveText([/^from Rider\b(?!.*outside)/, /^from Mechanic\b(?!.*outside)/])
  expect(await dotsSent(page)).toBeGreaterThanOrEqual(sentOutside)
  const marked = await page.evaluate(() => {
    const { doc } = window.__app.useDoc.getState()
    const shapes = [doc.nodes, ...Object.values((doc.diagrams ?? {}) as Record<string, { nodes: object }>).map((diagram) => diagram.nodes)]
    return shapes.flatMap((nodes) => Object.values(nodes as Record<string, { mark?: unknown }>)).filter((node) => node.mark !== undefined).length
  })
  expect(marked).toBe(0)
  expect(await undoSteps()).toBe(steps)
  expect(errors).toEqual([])
})
