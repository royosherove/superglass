import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { clientAndItsNorthDot, glide } from './dotPull.ts'
import { edgeCount, nodeCount, openApp, shapeOnPage, ui, viewAtRest } from './helpers.ts'

/**
 * A line pulled out of a shape's connection dot and let go on the same shape is a loop, a connector from the shape
 * to itself: real pulls with a real pointer on the tiny example (a box "Client", a diamond "Route" and a round
 * "Database" in a row), in the flat view of both interfaces and in 3D, and what the browser kept of it after a reload.
 */

/**
 * Opens the tiny example in a session the browser keeps: an example opened from a link is not kept, by the app's
 * own rule, so its document is taken from such a page and laid into a page of the browser's own.
 */
async function openTinyKept(page: Page, query: string): Promise<string[]> {
  await openApp(page, `${query}&sample=tiny`)
  const tiny = await page.evaluate(() => window.__arch3d.useDoc.getState().doc)
  const errors = await openApp(page, query)
  await page.evaluate((doc) => {
    window.__arch3d.useDoc.getState().setDocument(doc)
    window.__arch3d.runCommand('view.fit')
  }, tiny)
  await viewAtRest(page)
  return errors
}

/** Pulls a connector out of the north dot of "Client", away from the shape, and lets go back on the middle of "Client". */
async function pullBackOntoClient(page: Page): Promise<void> {
  const client = await clientAndItsNorthDot(page)
  await page.mouse.move(client.middle.x, client.middle.y, { steps: 6 })
  await page.waitForTimeout(400)
  await glide(page, client.middle, client.dot)
  await page.mouse.down()
  const away = { x: client.dot.x - 60, y: client.dot.y - 50 }
  await glide(page, client.dot, away)
  await glide(page, away, client.middle)
  await page.mouse.up()
}

interface Loop {
  shape: string
  from: string
  to: string
  look: { dash: string; arrowEnd: string }
  selected: boolean
  /** The line the stage draws, corner by corner, to a unit. */
  line: number[][]
  length: number
  throughItsShape: boolean
}

/**
 * The connectors of the open diagram whose two ends are one shape, each as the stage draws it (the app's own
 * router, served by the page's dev server).
 */
const loops = (page: Page) =>
  page.evaluate(async (router) => {
    const { getRoutes } = await import(/* @vite-ignore */ router)
    const { useDoc, useUI } = window.__arch3d
    const { doc } = useDoc.getState()
    const routes = getRoutes(doc)
    type End = { nodeId: string; side: string }
    type Edge = { id: string; source: End; target: End; style: { dash: string; arrowEnd: string } }
    return (Object.values(doc.edges) as Edge[])
      .filter((edge) => edge.source.nodeId === edge.target.nodeId)
      .map((edge) => {
        const node = doc.nodes[edge.source.nodeId] as { label: string; position: { x: number; z: number }; size: { width: number; depth: number } }
        const route = routes.get(edge.id) as { length: number; points: { x: number; z: number }[]; samples: { x: number; z: number }[] }
        const inside = (p: { x: number; z: number }) => Math.abs(p.x - node.position.x) < node.size.width / 2 - 1 && Math.abs(p.z - node.position.z) < node.size.depth / 2 - 1
        return {
          shape: node.label,
          from: edge.source.side,
          to: edge.target.side,
          look: { dash: edge.style.dash, arrowEnd: edge.style.arrowEnd },
          selected: useUI.getState().selection.edgeIds.includes(edge.id),
          line: route.points.map((p) => [Math.round(p.x), Math.round(p.z)]),
          length: Math.round(route.length),
          throughItsShape: route.samples.some(inside),
        }
      })
  }, '/src/geometry/routing.ts') as Promise<Loop[]>

/** The names of the shapes that are connected to themselves, asked of the page's own document. */
const shapesWithALoop = (page: Page) =>
  page.evaluate(() => {
    const { doc } = window.__arch3d.useDoc.getState()
    type Edge = { source: { nodeId: string }; target: { nodeId: string } }
    return (Object.values(doc.edges) as Edge[])
      .filter((edge) => edge.source.nodeId === edge.target.nodeId)
      .map((edge) => (doc.nodes[edge.source.nodeId] as { label: string }).label)
  })

/** The id of the shape of the open diagram that has this name. */
const shapeNamed = (page: Page, label: string) =>
  page.evaluate((name) => (Object.values(window.__arch3d.useDoc.getState().doc.nodes) as { id: string; label: string }[]).find((node) => node.label === name)!.id, label)

const CASES = [
  { where: 'in the flat view of Basic', query: 'app=basic&mode=2d', look: { dash: 'solid', arrowEnd: 'arrow' } },
  // In AI factory a loop that says nothing is a relation: dotted, with no arrowhead.
  { where: 'in the flat view of AI factory', query: 'app=factory&view=build&mode=2d', look: { dash: 'dotted', arrowEnd: 'none' } },
  { where: 'in the 3D view of AI factory', query: 'app=factory&view=build&mode=3d', look: { dash: 'dotted', arrowEnd: 'none' } },
]

for (const { where, query, look } of CASES) {
  test(`${where} a line pulled out of a shape's dot and let go on the same shape is a loop: one undo takes it away, and a reload brings it back`, async ({ page }) => {
    const errors = await openTinyKept(page, query)
    const before = await edgeCount(page)
    expect(await loops(page)).toEqual([])

    await pullBackOntoClient(page)
    expect(await edgeCount(page)).toBe(before + 1)
    const [loop] = await loops(page)
    // Out of the north side and back in at another, round a corner of the shape and never through it.
    expect(loop).toMatchObject({ shape: 'Client', from: 'n', to: 'auto', look, selected: true, throughItsShape: false })
    expect(loop.length).toBeGreaterThan(50)

    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => edgeCount(page)).toBe(before)
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect.poll(() => edgeCount(page)).toBe(before + 1)

    // What the browser kept comes back, through the reader of files: the same loop, drawn the same.
    await page.waitForTimeout(1500)
    await page.reload()
    await page.waitForFunction(() => !!window.__arch3d?.bridge?.root, null, { timeout: 75_000 })
    expect(await loops(page)).toEqual([{ ...loop, selected: false }])
    expect(errors).toEqual([])
  })
}

test('a loop comes back with its shape when the shape and its neighbour are cut and pasted with the keys, and one undo takes the paste away', async ({ page }) => {
  const errors = await openApp(page, 'app=factory&view=build&mode=2d&sample=tiny')
  await viewAtRest(page)
  await pullBackOntoClient(page)
  await expect.poll(() => shapesWithALoop(page)).toEqual(['Client'])

  // "Client" and its neighbour "Route", selected as a person selects two shapes: a click and a Shift+click.
  const client = await shapeNamed(page, 'Client')
  const route = await shapeNamed(page, 'Route')
  await page.keyboard.press('Escape')
  const onClient = await shapeOnPage(page, client)
  await page.mouse.click(onClient.x, onClient.y)
  const onRoute = await shapeOnPage(page, route)
  await page.keyboard.down('Shift')
  await page.mouse.click(onRoute.x, onRoute.y)
  await page.keyboard.up('Shift')
  await expect.poll(async () => (await ui<{ nodeIds: string[] }>(page, 'selection')).nodeIds.toSorted()).toEqual([client, route].toSorted())

  await page.keyboard.press('ControlOrMeta+x')
  await expect.poll(() => nodeCount(page)).toBe(1)
  expect(await shapesWithALoop(page)).toEqual([])

  await page.keyboard.press('ControlOrMeta+v')
  await expect.poll(() => nodeCount(page)).toBe(3)
  expect(await shapesWithALoop(page)).toEqual(['Client'])

  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => nodeCount(page)).toBe(1)
  expect(await shapesWithALoop(page)).toEqual([])
  expect(errors).toEqual([])
})

/** The loop on "Client" that each road without a pull makes: out of the right side, as a pull out of the right dot is. */
const OUT_OF_THE_RIGHT = { shape: 'Client', from: 'e', to: 'auto', selected: true, throughItsShape: false }

/** One undo takes the loop that was just made away, and the drawing has the connectors it had. */
async function oneUndoTakesItAway(page: Page, before: number): Promise<void> {
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => edgeCount(page)).toBe(before)
  expect(await loops(page)).toEqual([])
}

test('with the Connector tool a click on a shape and a second click on the same shape, as quick as a double click, make a loop, selected, and one undo takes it away', async ({ page }) => {
  const errors = await openApp(page, 'app=factory&view=build&mode=2d&sample=tiny')
  await viewAtRest(page)
  const before = await edgeCount(page)
  const client = await shapeOnPage(page, await shapeNamed(page, 'Client'))

  await page.keyboard.press('c')
  await page.mouse.dblclick(client.x, client.y)
  await expect.poll(() => edgeCount(page)).toBe(before + 1)
  const [loop] = await loops(page)
  expect(loop).toMatchObject(OUT_OF_THE_RIGHT)
  expect(loop.length).toBeGreaterThan(50)
  // The tool is still in hand, so the double click that the two clicks were opens nothing of the shape's.
  expect(await ui(page, 'tool')).toBe('connect')
  expect([await ui(page, 'dialog'), await ui(page, 'editing')]).toEqual([null, null])

  await oneUndoTakesItAway(page, before)
  expect(errors).toEqual([])
})

test('from the keyboard, with one shape selected, "itself" in the list of commands finds the command under the lens that led before it, and it makes a loop, selected, that one undo takes away', async ({ page }) => {
  const errors = await openApp(page, 'app=factory&view=build&mode=2d&sample=tiny')
  await viewAtRest(page)
  const before = await edgeCount(page)
  const [lens, loopCommand] = await page.evaluate(() => {
    const titles = new Map((window.__arch3d.allCommands() as Array<{ id: string; title: string }>).map((command) => [command.id, command.title]))
    return [titles.get('factory.lens.unattended')!, titles.get('insert.loop')!]
  })
  const client = await shapeOnPage(page, await shapeNamed(page, 'Client'))
  await page.mouse.click(client.x, client.y)

  await page.keyboard.press('ControlOrMeta+k')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type('itself', { delay: 20 })
  // The lens that says "itself" led that word before the command came, and leads it still: the command is the row under it.
  await expect(page.getByRole('option').nth(0)).toContainText(lens)
  await expect(page.getByRole('option').nth(1)).toContainText(loopCommand)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect.poll(() => edgeCount(page)).toBe(before + 1)
  const [loop] = await loops(page)
  expect(loop).toMatchObject(OUT_OF_THE_RIGHT)
  expect(loop.length).toBeGreaterThan(50)

  await oneUndoTakesItAway(page, before)
  expect(errors).toEqual([])
})
