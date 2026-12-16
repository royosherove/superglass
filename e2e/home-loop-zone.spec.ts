import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { clientAndItsNorthDot, glide } from './dotPull.ts'
import { homeLoopCount, homeLoopPlaces, nodeCount, openApp, shapeOnPage, ui, viewAtRest } from './helpers.ts'

/**
 * A loop is made to a zone by a drag from a connection dot with Ctrl held (Cmd on a Mac) at the press, let go on
 * the empty ground of the zone: a real drag with a real pointer on the tiny example (a box "Client", a diamond
 * "Route" and a round "Database" in a row), with a zone "Team" laid north of the three. What is read is what the
 * stage draws, which loop is picked, what is selected and what the status line says, in both interfaces.
 */

const INTERFACES = { advanced: 'mode=2d&sample=tiny', simple: 'mode=2d&sample=tiny&shell=lean' }
/** The zone: north of the three shapes and clear of each. */
const TEAM = { x: 40, z: -360, width: 440, depth: 300 }
/** A loop turns this far inside the frame of a zone at the most, in the diagram's units. */
const TURNS_WITHIN = 16

const drawn = (page: Page, loops: number) => expect.poll(() => homeLoopCount(page)).toBe(loops)
const statusLine = (page: Page) => page.locator('.chrome-status__hint')
const selected = (page: Page) =>
  page.evaluate(() => {
    const { nodeIds, edgeIds } = window.__app.useUI.getState().selection
    return nodeIds.length + edgeIds.length
  })
/** How far outside the frame of the zone a place lies; under nought it lies inside. */
const outsideTheFrame = ({ x, z }: { x: number; z: number }): number => Math.max(Math.abs(x - TEAM.x) - TEAM.width / 2, Math.abs(z - TEAM.z) - TEAM.depth / 2)

for (const [name, query] of Object.entries(INTERFACES)) {
  test(`a drag from a dot of a shape with the key held, let go on a zone, makes a loop to the zone; the status line says so; Undo takes it back (${name})`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    const errors = await openApp(page, query)
    await viewAtRest(page)
    const team = await page.evaluate(({ x, z, width, depth }) => {
      const { doc, addNode } = window.__app.useDoc.getState()
      const id = addNode({ kind: 'zone', layerId: doc.layers[0].id, label: 'Team', x, z, size: { width, depth } })
      window.__app.runCommand('view.fit')
      return id
    }, TEAM)
    await viewAtRest(page)
    const shapes = await nodeCount(page)
    const deleteKey = process.platform === 'darwin' ? '⌫' : 'Backspace'
    await drawn(page, 0)

    // The north dot of "Client" is pressed with the key held and dragged onto the empty ground of the zone: its middle.
    const client = await clientAndItsNorthDot(page)
    const ground = await shapeOnPage(page, team)
    await page.mouse.move(client.middle.x, client.middle.y, { steps: 6 })
    await page.waitForTimeout(400)
    await glide(page, client.middle, client.dot)
    await page.keyboard.down('ControlOrMeta')
    await page.mouse.down()
    await glide(page, client.dot, ground)
    // Nothing is made before the release: the ghost is no loop of the stage.
    expect(await homeLoopCount(page)).toBe(0)
    await expect(statusLine(page)).toHaveText('Release to make the loop to "Team". Esc cancels.')
    await page.mouse.up()
    await page.keyboard.up('ControlOrMeta')

    await drawn(page, 1)
    expect(await ui<string | null>(page, 'pickedHomeLoopId')).not.toBeNull()
    expect(await selected(page)).toBe(0)
    expect(await nodeCount(page)).toBe(shapes)
    await expect(statusLine(page)).toHaveText(`Loop from "Client" to "Team". Drag its line to bend it. Press ${deleteKey} to remove it.`)

    await page.keyboard.press('ControlOrMeta+z')
    await drawn(page, 0)
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await drawn(page, 1)
    // The line comes up to the frame of the zone and no piece of it lies inside the frame.
    const [places] = Object.values(await homeLoopPlaces(page))
    const nearest = Math.min(...places.map(outsideTheFrame))
    expect(nearest).toBeGreaterThan(-0.5)
    expect(nearest).toBeLessThan(TURNS_WITHIN)
    expect(errors).toEqual([])
  })
}
