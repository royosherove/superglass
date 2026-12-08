import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { EXPLAIN_AND_PLAY } from '../src/scene/overlay/shapeMenuWords.ts'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { openUnder, shapeMenu } from './shape-menu.ts'

/**
 * A start point and an end point by a right click: any shape, or several, is marked as where a run starts or
 * ends, as one or as both. In a real browser, by the real pointer and keys: the two rows of a shape's menu, one
 * level down under "Explain and play", the field each press writes, that a shape the drawing reads as a start is one with nothing saved, that a set says
 * nothing and a remove of what the drawing still reads says one message, one Undo step for one shape and for
 * several, and Basic. The flags themselves are `start-end-flags.spec.ts`'s.
 */

type Word = boolean | undefined
interface Words {
  startPoint: Word
  endPoint: Word
}

/** What a person said of that shape, as the document on the stage holds it. */
const wordsOf = (page: Page, id: string) =>
  page.evaluate((nodeId) => {
    const { startPoint, endPoint } = window.__arch3d.useDoc.getState().doc.nodes[nodeId]
    return { startPoint, endPoint }
  }, id) as Promise<Words>

/** The document on the stage as it would be saved: a field that was taken away is no key of it. */
const saved = (page: Page) => page.evaluate(() => JSON.stringify(window.__arch3d.useDoc.getState().doc))

const idOf = (page: Page, label: string) =>
  page.evaluate((name) => {
    const found = Object.values(window.__arch3d.useDoc.getState().doc.nodes).find((node) => (node as { label: string }).label.replace(/\s+/g, ' ') === name)
    return (found as { id: string }).id
  }, label)

/** The rows of that list that set or remove a point, as a person reads them, top to bottom. */
async function pointRows(under: Locator): Promise<string[]> {
  const rows = await under.getByRole('menuitem').allInnerTexts()
  return rows.map((row) => row.split('\n')[0].trim()).filter((row) => /(start|end) point/.test(row))
}

/**
 * A right click on that shape, then a press on the row the two rows stand under. Answers the list that opens.
 * The shape's place is read once the view is at rest: a diagram that opens or closes moves the view, and a place
 * read on that way is where the shape stood: the press then lands on the ground beside it.
 */
async function rightClick(page: Page, id: string): Promise<Locator> {
  await viewAtRest(page)
  const at = await shapeOnPage(page, id)
  await page.mouse.click(at.x, at.y, { button: 'right' })
  const under = await openUnder(page, EXPLAIN_AND_PLAY)
  await expect(under.getByRole('menuitem', { name: /(start|end) point/ }).first()).toBeVisible()
  return under
}

/** Escape until the shape's menu is gone: the first press may close only the list under a row. */
async function closeMenu(page: Page): Promise<void> {
  await page.keyboard.press('Escape')
  if (await shapeMenu(page).isVisible()) await page.keyboard.press('Escape')
  await expect(shapeMenu(page)).toBeHidden()
}

/** Opens the diagram inside that shape, or goes back out to the main diagram, and waits until `then` is a shape of the open one. */
async function go(page: Page, command: 'diagram.open' | 'diagram.root', select: string, then: string): Promise<void> {
  await page.evaluate(
    ([id, nodeId]) => {
      window.__arch3d.useUI.getState().select({ nodeIds: [nodeId], edgeIds: [] })
      window.__arch3d.runCommand(id)
    },
    [command, select],
  )
  await expect.poll(() => page.evaluate((nodeId) => nodeId in window.__arch3d.useDoc.getState().doc.nodes, then)).toBe(true)
}

/** A right click on that shape and a press on the row that begins with those words. */
async function press(page: Page, id: string, row: string): Promise<void> {
  const under = await rightClick(page, id)
  await under.getByRole('menuitem', { name: new RegExp(`^${row}`) }).click()
}

/** A new drawing at 100 per cent: an agent that hands work to a step, and no trigger. */
const agentAndStep = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, bridge } = window.__arch3d
    useDoc.getState().newDocument('Start and end')
    const layerId = useDoc.getState().doc.layers[0].id
    const agent = useDoc.getState().addNode({ concept: 'agent', layerId, x: -160, z: 0 })
    const step = useDoc.getState().addNode({ concept: 'step', layerId, x: 160, z: 0 })
    useDoc.getState().addEdge({ source: agent, target: step })
    bridge.camera.zoomBy(100 / bridge.camera.getZoomPercent())
    return { agent, step }
  }) as Promise<{ agent: string; step: string }>

test('right click, “Set start point”: the field is written and nothing is said; Ctrl+Z gives the document back; the shape can be both; “Remove” leaves no field', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  const { agent } = await agentAndStep(page)
  const before = await saved(page)

  const first = await rightClick(page, agent)
  expect(await pointRows(first)).toEqual(['Set start point', 'Set end point'])
  await first.getByRole('menuitem', { name: /^Set start point/ }).click()
  expect(await wordsOf(page, agent)).toEqual({ startPoint: true, endPoint: undefined })
  await expect(page.locator('.chrome-toast')).toHaveCount(0)

  await page.keyboard.press('ControlOrMeta+z')
  expect(await saved(page)).toBe(before)
  await page.keyboard.press('ControlOrMeta+Shift+z')
  expect((await wordsOf(page, agent)).startPoint).toBe(true)

  await press(page, agent, 'Set end point')
  expect(await wordsOf(page, agent)).toEqual({ startPoint: true, endPoint: true })
  const both = await rightClick(page, agent)
  expect(await pointRows(both)).toEqual(['Remove start point', 'Remove end point'])
  await both.getByRole('menuitem', { name: /^Remove start point/ }).click()
  await press(page, agent, 'Remove end point')
  expect(await saved(page)).toBe(before)
  await expect(page.locator('.chrome-toast')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('a trigger is a start without being told; an end the drawing reads is taken off with one message that names the way back; three shapes are set in one press and one Undo step', async ({ page }) => {
  const errors = await openApp(page, 'sample=ticket-to-pull-request&mode=2d')
  const before = await saved(page)
  const end = await idOf(page, 'Main branch')

  // Without being told: the drawing reads this trigger as a start, so its row removes, and nothing is saved on it.
  const trigger = await idOf(page, 'New ticket')
  expect(await pointRows(await rightClick(page, trigger))).toEqual(['Remove start point', 'Set end point'])
  await closeMenu(page)
  expect(await wordsOf(page, trigger)).toEqual({ startPoint: undefined, endPoint: undefined })

  await press(page, end, 'Remove end point')
  expect((await wordsOf(page, end)).endPoint).toBe(false)
  await expect(page.locator('.chrome-toast')).toHaveCount(1)
  await expect(page.locator('.chrome-toast')).toContainText('“Main branch” is no longer an end point, though work ends there. “Set end point” brings it back.')
  await press(page, end, 'Set end point')
  expect(await saved(page)).toBe(before)

  const three = await page.evaluate((endId) => {
    const { useDoc, useUI } = window.__arch3d
    const ids = Object.values(useDoc.getState().doc.nodes)
      .filter((node) => !['text', 'note'].includes((node as { kind: string }).kind))
      .map((node) => (node as { id: string }).id)
      .filter((id) => id !== endId)
      .slice(-3)
    useUI.getState().select({ nodeIds: ids, edgeIds: [] })
    return ids
  }, end)
  const ofThree = await rightClick(page, three[0])
  expect(await pointRows(ofThree)).toEqual(['Set start point on 3 shapes', 'Set end point on 3 shapes'])
  await ofThree.getByRole('menuitem', { name: /^Set end point on 3 shapes/ }).click()
  for (const id of three) expect((await wordsOf(page, id)).endPoint, id).toBe(true)
  expect((await pointRows(await rightClick(page, three[0])))[1]).toBe('Remove end point from 3 shapes')
  await closeMenu(page)
  await page.keyboard.press('ControlOrMeta+z')
  expect(await saved(page)).toBe(before)
  expect(errors).toEqual([])
})

test('in Basic the same two rows set a point, and nothing is one there until a person says so', async ({ page }) => {
  const errors = await openApp(page, 'app=basic&sample=ticket-to-pull-request&mode=2d')
  const trigger = await idOf(page, 'New ticket')
  const under = await rightClick(page, trigger)
  // The drawing reads this trigger as a start in AI factory; Basic reads nothing by itself, so the row sets.
  expect(await pointRows(under)).toEqual(['Set start point', 'Set end point'])
  await under.getByRole('menuitem', { name: /^Set start point/ }).click()
  expect(await wordsOf(page, trigger)).toEqual({ startPoint: true, endPoint: undefined })
  await expect(page.locator('.chrome-toast')).toHaveCount(0)
  expect((await pointRows(await rightClick(page, trigger)))[0]).toBe('Remove start point')
  expect(errors).toEqual([])
})

test('inside “CI pipeline” the way in is a start without being told and a start can be set; outside, the shape that holds the diagram wears nothing for it', async ({ page }) => {
  const errors = await openApp(page, 'sample=ai-software-factory&mode=2d')
  const holder = await idOf(page, 'CI pipeline')
  const inner = await page.evaluate((id) => {
    const { doc } = window.__arch3d.useDoc.getState()
    const inside = Object.values(doc.diagrams[doc.nodes[id].explodesTo].nodes) as Array<{ id: string; label: string }>
    return { wayIn: inside.find((node) => node.label === 'PR event')!.id, other: inside.find((node) => node.label === 'Lint')!.id }
  }, holder)

  await go(page, 'diagram.open', holder, inner.wayIn)
  expect(await pointRows(await rightClick(page, inner.wayIn))).toEqual(['Remove start point', 'Set end point'])
  await closeMenu(page)
  await press(page, inner.other, 'Set start point')
  expect((await wordsOf(page, inner.other)).startPoint).toBe(true)

  await go(page, 'diagram.root', inner.other, holder)
  // A start inside a shape does not make the shape that holds the diagram one: nothing is carried outward.
  expect(await pointRows(await rightClick(page, holder))).toEqual(['Set start point', 'Set end point'])
  await closeMenu(page)
  expect(await wordsOf(page, holder)).toEqual({ startPoint: undefined, endPoint: undefined })
  expect(errors).toEqual([])
})
