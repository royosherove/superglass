import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { DISCARD, PLAY, RECORD, RECORD_CORNER, STOP } from '../src/ui/record/recordWords.ts'
import { chordOf, openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/*
 * A replay and a way out of a diagram, by the hand alone at 1280 x 720. A person stands in the diagram inside a
 * shape, has a take of it and has drawn two shapes more since. Leaving the diagram while Play is pressed, or
 * by its chord in the middle of the replay with the keyboard on the replay's own button, leaves from their
 * drawing: the shape keeps all that they drew inside, and Undo has the steps that it had.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const BASIC = 'app=basic&sample=tiny&mode=2d&shell=lean'
const corner = (page: Page) => page.getByRole('group', { name: RECORD_CORNER, exact: true })
/** The buttons of the corner as they read, the time left out. */
const reads = async (page: Page) => (await corner(page).getByRole('button').allTextContents()).map((words) => words.replace(/\d+:\d\d$/, ''))

/** The names of what stands inside the shape, the steps of Undo, the diagram that is open and who holds the drawing. */
const stands = (page: Page, shape: string) =>
  page.evaluate((id) => {
    const { useDoc, useUI } = window.__app
    const { doc, past, dirty, inGesture } = useDoc.getState()
    const open = (doc.openDiagramId ?? null) as string | null
    const inside = open ? doc.nodes : doc.diagrams[doc.nodes[id].explodesTo].nodes
    const names = Object.values(inside as Record<string, { label: string }>).map((one) => one.label)
    return { names: names.sort(), steps: past.length, dirty, open, held: inGesture(), capture: useUI.getState().exporting, move: useUI.getState().diagramTransition }
  }, shape)

/** A shape more in the open diagram, by the store: what a person draws is not what these cases are about. */
const draws = (page: Page, label: string, x: number) =>
  page.evaluate(
    ([name, at]) => {
      const { useDoc, useUI } = window.__app
      const { doc, addNode } = useDoc.getState()
      addNode({ kind: 'box', layerId: doc.layers[0].id, position: { x: at, z: 0 }, label: name })
      useUI.getState().clearSelection()
    },
    [label, x] as const,
  )

/**
 * The person goes into the diagram inside the first shape, draws a shape there, takes two seconds of it being
 * moved, and draws two shapes more after Stop. Answers the shape and how things stand then.
 */
async function insideWithATake(page: Page): Promise<{ shape: string; before: Awaited<ReturnType<typeof stands>> }> {
  await viewAtRest(page)
  await page.getByRole('tablist', { name: 'Interface', exact: true }).getByRole('tab', { name: RECORD, exact: true }).click()
  await expect(corner(page).getByRole('button', { name: RECORD })).toBeVisible()
  const shape = (await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes)[0])) as string
  const at = await shapeOnPage(page, shape)
  await page.mouse.click(at.x, at.y)
  await page.keyboard.press((await chordOf(page, 'diagram.open')).replace('Mod', 'ControlOrMeta'))
  await expect.poll(async () => (await stands(page, shape)).open).not.toBeNull()
  await viewAtRest(page)
  await draws(page, 'In the take', 0)

  await corner(page).getByRole('button', { name: RECORD }).click()
  await expect(corner(page).getByRole('button')).toHaveText(new RegExp(`^${STOP}\\d:\\d\\d$`))
  for (let moves = 0; moves < 4; moves++) {
    await page.waitForTimeout(500)
    await page.evaluate(() => {
      const { useDoc } = window.__app
      const [first] = Object.keys(useDoc.getState().doc.nodes)
      useDoc.getState().apply((draft: { nodes: Record<string, { position: { x: number } }> }) => void (draft.nodes[first].position.x += 2))
    })
  }
  await corner(page).getByRole('button', { name: STOP }).click()
  expect(await reads(page)).toEqual([PLAY, DISCARD])
  await draws(page, 'After Stop, one', 6)
  await draws(page, 'After Stop, two', 12)
  await viewAtRest(page)
  const before = await stands(page, shape)
  expect(before).toMatchObject({ names: ['After Stop, one', 'After Stop, two', 'In the take'], dirty: true, held: false, capture: false, move: null })
  return { shape, before }
}

test('Escape and a press on Play at once: the diagram is left from the drawing of the person, with all that they drew inside and the steps of Undo', async ({ page }) => {
  const errors = await openApp(page, BASIC)
  const { shape, before } = await insideWithATake(page)
  const play = (await corner(page).getByRole('button', { name: PLAY }).boundingBox())!
  await page.locator('canvas').first().focus()

  await page.keyboard.press('Escape')
  await page.waitForTimeout(60)
  await page.mouse.click(play.x + play.width / 2, play.y + play.height / 2)

  await expect.poll(() => stands(page, shape)).toEqual({ ...before, open: null })
  expect(await reads(page)).toEqual([PLAY, DISCARD])
  expect(errors).toEqual([])
})

test('the chord that leaves a diagram, pressed in mid replay with the keyboard on the button of the replay: the replay ends first, and the diagram is left from the drawing of the person', async ({ page }) => {
  const errors = await openApp(page, BASIC)
  const { shape, before } = await insideWithATake(page)
  const leave = (await chordOf(page, 'diagram.close')).replace('Mod', 'ControlOrMeta')

  await corner(page).getByRole('button', { name: PLAY }).focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => reads(page)).toEqual([STOP, DISCARD])
  await page.waitForTimeout(600)
  expect(await stands(page, shape)).toMatchObject({ held: true, capture: true, steps: before.steps })
  await page.keyboard.press(leave)

  await expect.poll(() => stands(page, shape)).toEqual({ ...before, open: null })
  expect(await reads(page)).toEqual([PLAY, DISCARD])
  expect(errors).toEqual([])
})
