import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { handle, homeLoopCount, homeLoopPlaces, homeLoopPoint, openApp, settled, ui, viewAtRest } from './helpers.ts'
import type { Handles, OnPage } from './helpers.ts'
import { pressChord } from './keys.ts'

/**
 * The points that bend a side of a picked loop, by the pointer and by the keys, in the 2D view: a drawing of two loops of the same
 * size side by side, opened as a file. The loop `h_bent` says two points on its way out and one on its way back;
 * the loop `h_plain` says none. What is read is where the handles of the picked loop are on the page, where the
 * stage draws the two lines once they stand still, and the words beside the pointer.
 */

/** How far east of the bent loop the plain one stands. */
const APART = 900
const BENT = { id: 'h_bent', home: 'm1', end: 'm2' }
const PLAIN = { id: 'h_plain', home: 'n1', end: 'n2' }
const OUT = [{ at: 1 / 3, by: 1.5 }, { at: 0.7, by: 1.3 }]
const BACK = [{ at: 0.5, by: 1.6 }]
/** Six places of a side that stand 17 degrees apart: as many as a side holds. */
const SIX = [46, 63, 80, 97, 114, 131].map((degrees) => ({ at: (1 - Math.cos((degrees * Math.PI) / 180)) / 2, by: 1.2 }))
/** What the status line says of a point in hand on a loop that wears another point: the key of Delete as this keyboard prints it. */
const POINT_IN_HAND = /^The point is in hand\. Arrow keys move it, \S+ removes it, Tab goes to the next point, Esc lets it go\.$/
const INTERFACES = { classic: 'app=basic&sample=tiny&mode=2d', simple: 'app=basic&sample=tiny&mode=2d&shell=lean' }

test.use({ viewport: { width: 1280, height: 800 } })

type Places = Awaited<ReturnType<typeof homeLoopPlaces>>
const apart = (a: OnPage, b: OnPage): number => Math.hypot(a.x - b.x, a.y - b.y)

/** The drawing as a file: the page's own drawing with its shapes replaced by the four ends of the two loops; the bent loop says these points. */
async function fileOfTwoLoops(page: Page, says: object) {
  const own = await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.useDoc.getState().doc)) as Record<string, unknown> & { nodes: Record<string, object> })
  const [box] = Object.values(own.nodes)
  const shape = (id: string, x: number) => [id, { ...box, id, label: id, position: { x, z: 0 } }]
  const nodes = Object.fromEntries([shape(BENT.home, 0), shape(BENT.end, 560), shape(PLAIN.home, APART), shape(PLAIN.end, APART + 560)])
  const loop = (ends: typeof BENT, more: object) => [ends.id, { ...ends, color: '#41e0ff', ...more }]
  const { format, version, settings, layers, groundLayerId } = own
  const drawing = { format, version, id: 'd_loop_points', name: 'Loop points', settings, layers, groundLayerId, nodes, edges: {}, loops: Object.fromEntries([loop(BENT, says), loop(PLAIN, {})]), views: [] }
  return { name: 'Loop points.superglass.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(drawing)) }
}

/** Opens the drawing of the two loops by the file chooser of "Open" and waits until both are drawn and the view rests. */
async function openTwoLoops(page: Page, query: string, says: object): Promise<string[]> {
  const errors = await openApp(page, query)
  const chooser = page.waitForEvent('filechooser')
  await viewAtRest(page)
  await pressChord(page, 'Mod+O', 'windows')
  await (await chooser).setFiles(await fileOfTwoLoops(page, says))
  await expect.poll(() => page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes))).toEqual([BENT.home, BENT.end, PLAIN.home, PLAIN.end])
  await expect.poll(() => homeLoopCount(page)).toBe(2)
  await viewAtRest(page)
  return errors
}

/** Where the stage draws its loops, once two looks in a row find the same: what a frame draws stands still. */
async function placesAtRest(page: Page): Promise<Places> {
  let was = ''
  for (let look = 0; look < 100; look++) {
    const now = await homeLoopPlaces(page)
    const said = JSON.stringify(now)
    if (now[BENT.id]?.length && now[PLAIN.id]?.length && said === was) return now
    was = said
    await settled(page)
  }
  throw new Error('What the stage draws of the loops did not come to rest.')
}

/** Places of the drawing on the page. */
const onPage = (page: Page, places: { x: number; z: number }[]): Promise<OnPage[]> =>
  page.evaluate((all) => {
    const { camera, gl } = window.__app.bridge.root!
    camera.updateMatrixWorld()
    const rect = gl.domElement.getBoundingClientRect()
    return all.map(({ x, z }) => {
      const v = camera.position.clone().set(x, 0, z).project(camera)
      return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
    })
  }, places)

/** The place of the drawn line of a loop on one side of the straight way between its shapes (which lies at z = 0) that is nearest to a place along it. */
function onSide(places: Places, id: string, north: boolean, x: number): { x: number; z: number } {
  const side = places[id].filter(({ z }) => (north ? z < -1 : z > 1))
  return side.reduce((best, point) => (Math.abs(point.x - x) < Math.abs(best.x - x) ? point : best))
}

/** The dots of the picked loop that are drawn, by their ids, in the order of the ids. */
const dots = (page: Page): Promise<string[]> =>
  page.evaluate(() =>
    (window as unknown as { __appHandles: Handles }).__appHandles
      .list()
      .map((one) => one.id)
      .filter((id) => id.startsWith('loopPoint:'))
      .sort(),
  )
const steps = (page: Page): Promise<number> => page.evaluate(() => window.__app.useDoc.getState().past.length)
const drawing = (page: Page): Promise<string> => page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc))
const picked = (page: Page) => ui<string | null>(page, 'pickedHomeLoopId')

/** Picks a loop by a click on its line, about the middle of its way out, off every point of the file. */
async function pick(page: Page, id: string, x: number): Promise<void> {
  const [line] = await onPage(page, [onSide(await placesAtRest(page), id, true, x)])
  await page.mouse.click(line.x, line.y)
  await expect.poll(() => picked(page)).toBe(id)
}

/** Presses on a place of the page and goes to each of the others in a few moves; the pointer is left down. */
async function dragThrough(page: Page, from: OnPage, to: OnPage[], after?: (at: OnPage) => Promise<void>): Promise<void> {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  for (const at of to) {
    await page.mouse.move(at.x, at.y, { steps: 4 })
    await settled(page)
    await after?.(at)
  }
}

for (const [name, query] of Object.entries(INTERFACES)) {
  test(`a picked loop wears a dot on each point of its sides; a dragged dot stays under the pointer and bends its side; pulled back onto the line it says Let go to remove it and is gone at the release; a double click on a dot takes it off; each is one step of Undo (the ${name} interface)`, async ({ page }) => {
    const errors = await openTwoLoops(page, query, { outBends: OUT, backBends: BACK })
    const start = await drawing(page)
    const before = await steps(page)
    expect(await dots(page)).toEqual([])

    await pick(page, BENT.id, 280)
    await expect.poll(() => dots(page)).toEqual(['loopPoint:back:0', 'loopPoint:out:0', 'loopPoint:out:1'])
    // The plain loop beside it wears none, picked or not.
    const plainAt = (await homeLoopPoint(page, PLAIN.id)) as OnPage

    await test.step('a dragged dot stays under the pointer, and the side bends through it', async () => {
      const dot = (await handle(page, 'loopPoint:out:0')) as OnPage
      const line = await placesAtRest(page)
      await dragThrough(page, dot, [{ x: dot.x - 12, y: dot.y - 30 }, { x: dot.x + 8, y: dot.y - 55 }, { x: dot.x - 4, y: dot.y - 18 }], async (at) => {
        await expect.poll(async () => apart((await handle(page, 'loopPoint:out:0')) as OnPage, at)).toBeLessThan(3)
      })
      await expect(page.getByText('Drag the point to bend this side. Back on the line, it is removed. Esc cancels.')).toBeVisible()
      await page.mouse.up()
      expect([await steps(page), await picked(page), (await dots(page)).length]).toEqual([before + 1, BENT.id, 3])
      // The other side lies where it lay.
      const after = await placesAtRest(page)
      expect(onSide(after, BENT.id, false, 150)).toEqual(onSide(line, BENT.id, false, 150))
    })

    await test.step('pulled back onto the line that its side takes without it, a hollow handle says that letting go removes it, and it is gone at the release', async () => {
      // The way back of the bent loop has one point: without it that side lies as the side of the plain loop lies.
      const bare = onSide(await placesAtRest(page), PLAIN.id, false, APART + 280)
      const [onLine] = await onPage(page, [{ x: bare.x - APART, z: bare.z }])
      const dot = (await handle(page, 'loopPoint:back:0')) as OnPage
      await dragThrough(page, dot, [{ x: dot.x + 10, y: dot.y + 30 }, { x: onLine.x, y: onLine.y + 3 }])
      await expect(page.getByText('Let go to remove it')).toBeVisible()
      await expect.poll(() => handle(page, 'back')).not.toBeNull()
      expect(await dots(page)).toEqual(['loopPoint:out:0', 'loopPoint:out:1'])
      await page.mouse.up()
      await expect(page.getByText('Let go to remove it')).toBeHidden()
      expect([await steps(page), await picked(page), await dots(page)]).toEqual([before + 2, BENT.id, ['loopPoint:out:0', 'loopPoint:out:1']])
    })

    await test.step('a double click on a dot takes its point off, and neither a text opens nor a shape is added', async () => {
      const dot = (await handle(page, 'loopPoint:out:1')) as OnPage
      await page.mouse.dblclick(dot.x, dot.y)
      await expect.poll(() => dots(page)).toEqual(['loopPoint:out:0'])
      await expect(page.getByTestId('label-editor')).toBeHidden()
      expect([await steps(page), await picked(page), await homeLoopCount(page)]).toEqual([before + 3, BENT.id, 2])
      expect(await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes).length)).toBe(4)
    })

    await test.step('three steps of Undo give the drawing of the start, and a loop that is not picked wears no dot', async () => {
      for (let step = 0; step < 3; step++) await pressChord(page, 'Mod+Z', 'windows')
      await expect.poll(() => drawing(page)).toBe(start)
      await page.mouse.click(plainAt.x, plainAt.y)
      await expect.poll(() => picked(page)).toBe(PLAIN.id)
      await expect.poll(() => dots(page)).toEqual([])
    })
    expect(errors).toEqual([])
  })
}

for (const [name, query] of Object.entries(INTERFACES)) {
  test(`a click on a dot takes its point in hand: the dot says Delete removes it and the status line says what the keys do; the arrow keys move the point; Delete and Backspace take the point in hand and not the loop; Escape lets the point go and leaves the loop picked, and only then Delete removes the loop; each is one step of Undo (the ${name} interface)`, async ({ page }) => {
    const errors = await openTwoLoops(page, query, { outBends: OUT, backBends: BACK })
    const start = await drawing(page)
    const before = await steps(page)
    const inHand = page.getByText('Delete removes it')
    await pick(page, BENT.id, 280)
    await expect.poll(() => dots(page)).toEqual(['loopPoint:back:0', 'loopPoint:out:0', 'loopPoint:out:1'])

    await test.step('a click on a dot takes its point in hand and changes nothing', async () => {
      const dot = (await handle(page, 'loopPoint:out:1')) as OnPage
      await page.mouse.click(dot.x, dot.y)
      await expect(inHand).toBeVisible()
      await expect(page.getByText(POINT_IN_HAND)).toBeVisible()
      expect([await steps(page), await drawing(page)]).toEqual([before, start])
    })

    await test.step('the arrow keys move the point in hand the way they point, with Shift five steps, and presses in quick succession are one step of Undo', async () => {
      const unit = await page.evaluate(() => {
        const { snapToGrid, gridSize } = window.__app.useDoc.getState().doc.settings
        return snapToGrid ? Math.max(1, gridSize) : 1
      })
      const [origin, south] = await onPage(page, [{ x: 0, z: 0 }, { x: 0, z: unit }])
      const was = (await handle(page, 'loopPoint:out:1')) as OnPage
      for (const key of ['ArrowUp', 'ArrowUp', 'Shift+ArrowUp']) await page.keyboard.press(key)
      await expect.poll(async () => Math.abs(was.y - ((await handle(page, 'loopPoint:out:1')) as OnPage).y - 7 * (south.y - origin.y))).toBeLessThan(1.5)
      expect(Math.abs(((await handle(page, 'loopPoint:out:1')) as OnPage).x - was.x)).toBeLessThan(1.5)
      await expect(inHand).toBeVisible()
      expect([await steps(page), await picked(page), (await dots(page)).length]).toEqual([before + 1, BENT.id, 3])
    })

    await test.step('Delete takes the point in hand off and leaves the loop, and so does Backspace with the point that is then in hand', async () => {
      await page.keyboard.press('Delete')
      await expect.poll(() => dots(page)).toEqual(['loopPoint:back:0', 'loopPoint:out:0'])
      await expect(inHand).toBeVisible()
      await page.keyboard.press('Backspace')
      await expect.poll(async () => (await dots(page)).length).toBe(1)
      expect([await steps(page), await picked(page), await homeLoopCount(page)]).toEqual([before + 3, BENT.id, 2])
    })

    await test.step('Escape lets the point go and leaves the loop picked; with no point in hand Delete removes the loop', async () => {
      await expect(inHand).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(inHand).toBeHidden()
      await expect(page.getByText(/^Loop from "m1" to "m2"\./)).toBeVisible()
      expect([await steps(page), await picked(page), (await dots(page)).length]).toEqual([before + 3, BENT.id, 1])
      await page.keyboard.press('Delete')
      await expect.poll(() => homeLoopCount(page)).toBe(1)
      expect(await steps(page)).toBe(before + 4)
    })

    await test.step('four steps of Undo give the drawing of the start', async () => {
      for (let step = 0; step < 4; step++) await pressChord(page, 'Mod+Z', 'windows')
      await expect.poll(() => drawing(page)).toBe(start)
    })
    expect(errors).toEqual([])
  })
}

test('a pull on the line of a picked loop lays a point that follows the pointer; a double click on its line lays one with the line where it lay; two clicks on a loop that is not picked open its text; a seventh point is refused in one sentence', async ({ page }) => {
  const errors = await openTwoLoops(page, INTERFACES.classic, { outBends: SIX })
  const before = await steps(page)
  /** The pointer that the page wears at a place. */
  const cursor = (at: OnPage) => page.evaluate(({ x, y }) => getComputedStyle(document.elementFromPoint(x, y) ?? document.body).cursor, at)
  const hint = page.locator('.chrome-status__hint')

  await pick(page, PLAIN.id, APART + 280)
  await expect(hint).toContainText('Drag its line to bend it.')
  const lay = await placesAtRest(page)

  await test.step('over the line the pointer says that it can be pulled, and a pull lays a point that follows the pointer', async () => {
    const [grab] = await onPage(page, [onSide(lay, PLAIN.id, true, APART + 200)])
    await page.mouse.move(grab.x + 40, grab.y - 60)
    await page.mouse.move(grab.x, grab.y, { steps: 3 })
    await expect.poll(() => cursor(grab)).toBe('move')
    await dragThrough(page, grab, [{ x: grab.x + 6, y: grab.y - 30 }, { x: grab.x - 10, y: grab.y - 60 }, { x: grab.x + 4, y: grab.y - 40 }], async (at) => {
      await expect.poll(async () => apart((await handle(page, 'loopPoint:out:0')) as OnPage, at)).toBeLessThan(3)
    })
    await page.mouse.up()
    expect([await steps(page), await picked(page), await dots(page)]).toEqual([before + 1, PLAIN.id, ['loopPoint:out:0']])
  })

  await test.step('a double click on the line of the picked loop lays a point there, the line lies where it lay, and no text opens', async () => {
    const was = await placesAtRest(page)
    const [onLine] = await onPage(page, [onSide(was, PLAIN.id, false, APART + 330)])
    await page.mouse.dblclick(onLine.x, onLine.y)
    await expect.poll(() => dots(page)).toEqual(['loopPoint:back:0', 'loopPoint:out:0'])
    await expect(page.getByTestId('label-editor')).toBeHidden()
    const dot = (await handle(page, 'loopPoint:back:0')) as OnPage
    expect(apart(dot, onLine)).toBeLessThan(3)
    const now = await placesAtRest(page)
    const [[before2], [after2]] = [await onPage(page, [onSide(was, PLAIN.id, false, APART + 150)]), await onPage(page, [onSide(now, PLAIN.id, false, APART + 150)])]
    expect(apart(before2, after2)).toBeLessThan(2)
    expect([await steps(page), await picked(page)]).toEqual([before + 2, PLAIN.id])
    expect(await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes).length)).toBe(4)
  })

  await test.step('two clicks on the line of a loop that is not picked open its text, as before', async () => {
    const [other] = await onPage(page, [onSide(await placesAtRest(page), BENT.id, false, 280)])
    await page.mouse.dblclick(other.x, other.y)
    await expect(page.getByTestId('label-editor')).toBeVisible()
    await expect.poll(() => picked(page)).toBe(BENT.id)
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('label-editor')).toBeHidden()
    expect(await steps(page)).toBe(before + 2)
  })

  await test.step('a side that holds six points takes no seventh: two clicks on it say so in one sentence and lay nothing', async () => {
    await expect.poll(() => dots(page)).toHaveLength(6)
    // Half way between two of its points the line takes the press, and would take a point were the side not full.
    const [one, next] = [(await handle(page, 'loopPoint:out:2')) as OnPage, (await handle(page, 'loopPoint:out:3')) as OnPage]
    await page.mouse.dblclick((one.x + next.x) / 2, (one.y + next.y) / 2)
    await expect(page.getByText('A side of a loop holds 6 points at most.')).toBeVisible()
    await expect(page.getByTestId('label-editor')).toBeHidden()
    expect([await steps(page), (await dots(page)).length]).toEqual([before + 2, 6])
  })
  expect(errors).toEqual([])
})

for (const [name, query] of Object.entries(INTERFACES)) {
  test(`Add a point to the loop, from the list of commands, lays a point on the picked loop with its line where it lay, and the point is in hand: the arrow keys move it and Delete takes it off, not the loop; the row Add a point of the menu of the loop lays one too; in the 3D view the command says why it rests (the ${name} interface)`, async ({ page }) => {
    const errors = await openTwoLoops(page, query, {})
    const start = await drawing(page)
    const before = await steps(page)
    const title = await page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === 'edit.homeLoop.addPoint')!.title)
    const inHand = page.getByText('Delete removes it')
    await pick(page, BENT.id, 280)
    expect(await dots(page)).toEqual([])
    const lay = await placesAtRest(page)

    await test.step('the command of the list lays a point at the middle of the way out, in hand, and the line lies where it lay', async () => {
      await pressChord(page, 'Mod+K', 'windows')
      await expect(page.locator('.palette__field input')).toBeFocused()
      await page.keyboard.type(title)
      await expect(page.getByRole('option', { selected: true })).toContainText(title)
      await page.keyboard.press('Enter')
      await expect.poll(() => dots(page)).toEqual(['loopPoint:out:0'])
      await expect(inHand).toBeVisible()
      const [dot, middle] = [(await handle(page, 'loopPoint:out:0')) as OnPage, (await onPage(page, [onSide(lay, BENT.id, true, 280)]))[0]]
      expect(apart(dot, middle)).toBeLessThan(3)
      const after = await placesAtRest(page)
      for (const x of [100, 200, 280, 360, 460]) expect(Math.abs(onSide(after, BENT.id, true, x).z - onSide(lay, BENT.id, true, x).z)).toBeLessThan(2)
      expect([await steps(page), await picked(page)]).toEqual([before + 1, BENT.id])
    })

    await test.step('the arrow keys move the point that the command laid, and Delete takes it off and leaves the loop', async () => {
      const was = (await handle(page, 'loopPoint:out:0')) as OnPage
      await page.keyboard.press('Shift+ArrowUp')
      await expect.poll(async () => was.y - ((await handle(page, 'loopPoint:out:0')) as OnPage).y).toBeGreaterThan(1)
      await page.keyboard.press('Delete')
      await expect.poll(() => dots(page)).toEqual([])
      expect([await picked(page), await homeLoopCount(page)]).toEqual([BENT.id, 2])
    })

    await test.step('the row Add a point of the menu of the loop lays one too', async () => {
      const [line] = await onPage(page, [onSide(await placesAtRest(page), BENT.id, false, 280)])
      await page.mouse.click(line.x, line.y, { button: 'right' })
      const menu = page.getByRole('menu', { name: 'Loop menu' })
      await expect(menu).toBeVisible()
      await menu.getByRole('menuitem', { name: 'Add a point' }).click()
      await expect.poll(() => dots(page)).toEqual(['loopPoint:out:0'])
      expect(await picked(page)).toBe(BENT.id)
    })

    await test.step('in the 3D view the command is grey in the list and says why', async () => {
      await page.evaluate(() => window.__app.useUI.getState().setViewMode('3d'))
      await viewAtRest(page)
      await pressChord(page, 'Mod+K', 'windows')
      await expect(page.locator('.palette__field input')).toBeFocused()
      await page.keyboard.type(title)
      await expect(page.getByRole('option', { selected: true })).toContainText('Bend a loop in the 2D view')
      await page.keyboard.press('Escape')
      await page.evaluate(() => window.__app.useUI.getState().setViewMode('2d'))
      await viewAtRest(page)
    })

    await test.step('Undo by Undo the drawing is the drawing of the start', async () => {
      const laid = (await steps(page)) - before
      for (let step = 0; step < laid; step++) await pressChord(page, 'Mod+Z', 'windows')
      await expect.poll(() => drawing(page)).toBe(start)
    })
    expect(errors).toEqual([])
  })
}

/** The dot of the picked loop that "Delete removes it" stands beside, above it and to its right: the point in hand. Null while none is. */
async function dotInHand(page: Page): Promise<string | null> {
  const said = page.getByText('Delete removes it')
  const says = (await said.count()) === 1 ? await said.boundingBox() : null
  if (!says) return null
  const corner = { x: says.x, y: says.y + says.height }
  const ids = await dots(page)
  const far = await Promise.all(ids.map(async (id) => apart(((await handle(page, id)) ?? { x: Infinity, y: Infinity }) as OnPage, corner)))
  return ids[far.indexOf(Math.min(...far))] ?? null
}

for (const [name, query] of Object.entries(INTERFACES)) {
  test(`with a loop picked Tab takes its first point in hand and goes on from point to point, after the last the first, and Shift+Tab goes back; the status line names Tab and the stage says each point for a screen reader; the arrow keys move the point that Tab reached and Delete removes it; Escape lets the point go and leaves the loop picked, and after a second Escape Tab selects a shape (the ${name} interface)`, async ({ page }) => {
    const errors = await openTwoLoops(page, query, { outBends: OUT, backBends: BACK })
    const start = await drawing(page)
    const before = await steps(page)
    const heard = page.getByTestId('stage-status')
    await pick(page, BENT.id, 280)
    await expect.poll(() => dots(page)).toEqual(['loopPoint:back:0', 'loopPoint:out:0', 'loopPoint:out:1'])
    expect(await dotInHand(page)).toBeNull()

    await test.step('Tab goes along the way out and then the way back, after the last point to the first, and Shift+Tab goes back; nothing is written', async () => {
      const walk: [string, string, number][] = [['Tab', 'loopPoint:out:0', 1], ['Tab', 'loopPoint:out:1', 2], ['Tab', 'loopPoint:back:0', 3], ['Tab', 'loopPoint:out:0', 1], ['Shift+Tab', 'loopPoint:back:0', 3], ['Shift+Tab', 'loopPoint:out:1', 2]]
      for (const [key, dot, nth] of walk) {
        await page.keyboard.press(key)
        await expect.poll(() => dotInHand(page), `${key} to ${dot}`).toBe(dot)
        await expect(heard).toContainText(`Point ${nth} of 3 of the loop, in hand`)
        await expect(page.getByText(POINT_IN_HAND)).toBeVisible()
      }
      expect([await steps(page), await drawing(page), await picked(page)]).toEqual([before, start, BENT.id])
    })

    await test.step('the arrow keys move the point that Tab reached, and Delete removes that point', async () => {
      const was = await Promise.all(['loopPoint:out:0', 'loopPoint:out:1', 'loopPoint:back:0'].map((id) => handle(page, id) as Promise<OnPage>))
      await page.keyboard.press('Shift+ArrowUp')
      await expect.poll(async () => ((await handle(page, 'loopPoint:out:1')) as OnPage).y).toBeLessThan(was[1].y - 1)
      const now = await Promise.all(['loopPoint:out:0', 'loopPoint:back:0'].map((id) => handle(page, id) as Promise<OnPage>))
      expect([apart(now[0], was[0]), apart(now[1], was[2])].every((moved) => moved < 0.5)).toBe(true)
      await page.keyboard.press('Delete')
      await expect.poll(() => dots(page)).toEqual(['loopPoint:back:0', 'loopPoint:out:0'])
      await expect(heard).toContainText(/Point [12] of 2 of the loop, in hand/)
      expect(await picked(page)).toBe(BENT.id)
    })

    await test.step('Escape lets the point go and leaves the loop picked; Tab then takes the first point again; after a second Escape Tab selects a shape', async () => {
      await page.keyboard.press('Escape')
      await expect(heard).toContainText('No point in hand')
      await expect(page.getByText('Delete removes it')).toBeHidden()
      await expect(page.getByText(/^Loop from /)).toBeVisible()
      expect(await picked(page)).toBe(BENT.id)
      await page.keyboard.press('Tab')
      await expect.poll(() => dotInHand(page)).toBe('loopPoint:out:0')
      await page.keyboard.press('Escape')
      await page.keyboard.press('Escape')
      await expect.poll(() => picked(page)).toBeNull()
      await page.keyboard.press('Tab')
      await expect.poll(async () => (await ui<{ nodeIds: string[] }>(page, 'selection')).nodeIds.length).toBe(1)
      expect(await dotInHand(page)).toBeNull()
    })
    expect(errors).toEqual([])
  })
}
