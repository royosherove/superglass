import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { clientAndItsNorthDot, glide } from './dotPull.ts'
import type { Spot } from './dotPull.ts'
import { homeLoopCount, nodePosition, openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { tellPlatform } from './keys.ts'
import type { Platform } from './keys.ts'

/**
 * In the 2D view the shapes under a new loop make room while the drag rests on its end: a real pointer and real
 * keys on the tiny example (a box "Client", a diamond "Route" and a round "Database" in a row), with one shape
 * more, "Billing", laid where the line of a loop from "Client" to "Route" runs. What is read is where that shape
 * stands, what the status line and the toast say, how many loops the stage draws and what the browser keeps.
 */

const ROUTE = 'n_b'
const statusLine = (page: Page) => page.locator('.chrome-status__hint')
const toast = (page: Page) => page.locator('.chrome-toast__text')
const drawn = (page: Page, loops: number) => expect.poll(() => homeLoopCount(page)).toBe(loops)
/** The key that makes a drag from a dot a loop, as the keyboard of that system has it. */
const loopKey = (platform: Platform): string => (platform === 'mac' ? 'Meta' : 'Control')

/** Lays "Billing" over the middle of the way out of a loop from "Client" to "Route", and hands back its id. */
async function layBilling(page: Page): Promise<string> {
  const id = await page.evaluate((routeId) => {
    const { doc, addNode } = window.__app.useDoc.getState()
    const nodes = Object.values(doc.nodes) as { id: string; label: string; layerId: string; position: { x: number; z: number }; size: { width: number } }[]
    const client = nodes.find((node) => node.label === 'Client')!
    const route = nodes.find((node) => node.id === routeId)!
    const [dx, dz] = [route.position.x - client.position.x, route.position.z - client.position.z]
    const apart = Math.hypot(dx, dz)
    // The line of the loop runs about three tenths of its length beside the straight way between the two shapes.
    const beside = 0.29 * (apart - (client.size.width + route.size.width) / 2)
    const x = (client.position.x + route.position.x) / 2 + (dz / apart) * beside
    const z = (client.position.z + route.position.z) / 2 - (dx / apart) * beside
    return addNode({ kind: 'box', layerId: client.layerId, label: 'Billing', x, z, size: { width: 60, depth: 60 } }) as string
  }, ROUTE)
  await viewAtRest(page)
  return id
}

/** Where a shape stands once it stands still: the same place in two frames that follow each other. */
const atRest = (page: Page, id: string) =>
  page.evaluate(
    (nodeId) =>
      new Promise<{ x: number; z: number }>((resolve) => {
        const place = (): { x: number; z: number } => ({ ...(window.__app.useDoc.getState().doc.nodes[nodeId].position as { x: number; z: number }) })
        let last = place()
        const look = (): void => {
          const now = place()
          if (now.x === last.x && now.z === last.z) return resolve(now)
          last = now
          requestAnimationFrame(look)
        }
        requestAnimationFrame(look)
      }),
    id,
  )

/** What the browser keeps of the drawing, once a write that was on its way has come: the drawing and what is said of it. */
async function kept(page: Page): Promise<string[]> {
  await page.waitForTimeout(1500)
  return page.evaluate(() =>
    Object.keys(window.localStorage)
      .filter((key) => /autosave\.(meta\.)?v1$/.test(key))
      .sort()
      .map((key) => window.localStorage.getItem(key) ?? ''),
  )
}

/** Tells the page that it is hidden, as when the person goes to another tab, and that it shows again. */
async function hideAndShow(page: Page): Promise<void> {
  for (const state of ['hidden', 'visible']) {
    await page.evaluate((now) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => now })
      document.dispatchEvent(new Event('visibilitychange'))
    }, state)
  }
}

/** Presses the north dot of "Client" with the key held and drags onto "Route": the pointer stays down there. */
async function dragOntoRoute(page: Page, platform: Platform): Promise<Spot> {
  const client = await clientAndItsNorthDot(page)
  const route = await shapeOnPage(page, ROUTE)
  await page.mouse.move(client.middle.x, client.middle.y, { steps: 6 })
  await page.waitForTimeout(400)
  await glide(page, client.middle, client.dot)
  await page.keyboard.down(loopKey(platform))
  await page.mouse.down()
  await glide(page, client.dot, route)
  return route
}

/** Waits until "Billing" has left its place and stands still, and hands back where. */
async function steppedAside(page: Page, id: string, from: { x: number; z: number }): Promise<{ x: number; z: number }> {
  await expect.poll(() => nodePosition(page, id)).not.toEqual(from)
  return atRest(page, id)
}

async function open(page: Page, platform: Platform): Promise<{ billing: string; from: { x: number; z: number } }> {
  await tellPlatform(page, platform)
  await page.setViewportSize({ width: 1280, height: 800 })
  await openApp(page, 'mode=2d&sample=tiny')
  await viewAtRest(page)
  // An example opened from a link is kept nowhere: the same drawing as a diagram of the person's own is kept in the browser.
  await page.evaluate(() => {
    const { doc, setDocument } = window.__app.useDoc.getState()
    setDocument({ ...structuredClone(doc), id: 'd_room_for_a_loop', name: 'Room for a loop' })
  })
  await viewAtRest(page)
  const billing = await layBilling(page)
  return { billing, from: await nodePosition(page, billing) }
}

test('a drag that makes a loop rests on its target and the shape under the line glides aside; off the target and after Esc it is back to the number and the browser keeps what it kept; let go and it stays, one sentence says so and one Undo takes the loop and the move back', async ({ page }) => {
  const { billing, from } = await open(page, 'windows')
  const before = await kept(page)
  expect(before.join('')).toContain('Billing')

  await test.step('after a rest on the shape the shape under the line steps aside, the status line says what a release does, and a hidden page keeps nothing of it', async () => {
    await dragOntoRoute(page, 'windows')
    const aside = await steppedAside(page, billing, from)
    expect(aside).not.toEqual(from)
    await expect(statusLine(page)).toHaveText('Release to make the loop to "Route" and move 1 shape aside. Hold Alt to move none. Esc cancels.')
    expect(await homeLoopCount(page)).toBe(0)
    await hideAndShow(page)
    expect(await kept(page)).toEqual(before)
  })

  await test.step('off the shape it is back to the number; back on the shape it steps aside again; Esc puts it back and makes no loop', async () => {
    const route = await shapeOnPage(page, ROUTE)
    const off = { x: route.x, y: route.y + 220 }
    await glide(page, route, off)
    await expect.poll(() => nodePosition(page, billing)).toEqual(from)
    await expect(statusLine(page)).toHaveText('Release on a shape to make the loop, or on empty space to add a shape with the loop to it. Esc cancels.')
    await glide(page, off, route)
    await steppedAside(page, billing, from)
    await page.keyboard.press('Escape')
    await expect.poll(() => nodePosition(page, billing)).toEqual(from)
    await page.mouse.up()
    await page.keyboard.up(loopKey('windows'))
    await drawn(page, 0)
    expect(await kept(page)).toEqual(before)
  })

  await test.step('let go on the shape: the loop is made, the shape stays aside, one sentence says so, and the browser keeps both', async () => {
    await dragOntoRoute(page, 'windows')
    const aside = await steppedAside(page, billing, from)
    await page.mouse.up()
    await page.keyboard.up(loopKey('windows'))
    await drawn(page, 1)
    expect(await nodePosition(page, billing)).toEqual(aside)
    await expect(toast(page)).toHaveText('Moved 1 shape aside for the loop. Ctrl+Z takes the loop and the moves back.')
    expect(await kept(page)).not.toEqual(before)
  })

  await test.step('one Undo takes the loop and the move back together', async () => {
    await page.keyboard.press('Control+z')
    await drawn(page, 0)
    expect(await nodePosition(page, billing)).toEqual(from)
  })
})

for (const [platform, key] of [
  ['windows', 'Alt'],
  ['mac', 'Option'],
] as const) {
  test(`with Alt held at the release the loop is made and no shape moves (${platform}: the status line names ${key})`, async ({ page }) => {
    const { billing, from } = await open(page, platform)
    await dragOntoRoute(page, platform)
    await steppedAside(page, billing, from)
    await expect(statusLine(page)).toHaveText(`Release to make the loop to "Route" and move 1 shape aside. Hold ${key} to move none. Esc cancels.`)

    await page.keyboard.down('Alt')
    await expect.poll(() => nodePosition(page, billing)).toEqual(from)
    await expect(statusLine(page)).toHaveText('Release to make the loop to "Route". No shape moves. Esc cancels.')
    await page.mouse.up()
    await page.keyboard.up('Alt')
    await page.keyboard.up(loopKey(platform))

    await drawn(page, 1)
    expect(await nodePosition(page, billing)).toEqual(from)
    await expect(toast(page)).toHaveCount(0)
  })
}
