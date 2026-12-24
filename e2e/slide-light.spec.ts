import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/*
 * The spotlight while presenting in Basic, where a slide is a saved view: the shapes that the view in hand shows
 * whole stand as they are drawn and the rest steps back a little (src/commands/slides.ts, src/commands/slideWhole.ts);
 * the checkbox "Spotlight" stands on the line of presenting beside "Save this view" (src/ui/modes/ModeNote.tsx).
 *
 * The drawing is made here: five shapes in a row, each joined to the next. Three slides: all of it; the depot
 * alone, with a frame that cuts the crane and the gate; and the row seen in 3D from close by. Which shapes a
 * frame shows whole is reckoned here from the scene's own camera, apart from the app's rule.
 */

const LINE = '.modes-note'
const BOX = `${LINE} [role="checkbox"]`
const ROW = ['pier', 'crane', 'depot', 'gate', 'scale']
const APART = 260
/** A name of forty letters, for the line's room. */
const LONG_NAME = 'The depot and both of its neighbours now'

type Pose = { position: number[]; target: number[]; projection: string; zoom: number }

/** The words of the line's controls, the longer first: a control is told by how its words begin, whatever key cap follows them. */
const CONTROLS = ['Back to the diagram above', 'Back', 'Next', 'Save this view', 'Spotlight', 'End presenting']
const named = (controls: Array<{ words: string }>) => controls.map(({ words }) => CONTROLS.find((name) => words.startsWith(name)) ?? words)

const presenting = (page: Page) => page.evaluate(() => window.__app.useUI.getState().presenting)

/** Makes the drawing by the store's own steps; answers the ids of its connectors, in the row's order. */
const makeHarbour = (page: Page): Promise<string[]> =>
  page.evaluate(
    ({ row, apart }) => {
      const doc = window.__app.useDoc.getState()
      doc.newDocument('Harbour')
      const layerId = window.__app.useDoc.getState().doc.layers[0].id
      row.forEach((id, at) => doc.addNode({ id, layerId, kind: 'box', x: at * apart, z: 0, label: id }))
      return row.slice(1).map((id, at) => doc.addEdge({ source: row[at], target: id }) as string)
    },
    { row: ROW, apart: APART },
  )

/** Where each shape of the row stands in the frame as the scene's camera draws it now: whole, of the rest, or too near an edge to say. */
const inFrame = (page: Page): Promise<Record<string, 'whole' | 'rest' | 'near'>> =>
  page.evaluate((row) => {
    const { useDoc, bridge } = window.__app
    const root = bridge.root
    const stage = root.gl.domElement.getBoundingClientRect()
    const NEAR = 12
    const said: Record<string, 'whole' | 'rest' | 'near'> = {}
    for (const id of row) {
      const node = useDoc.getState().doc.nodes[id]
      let least = Infinity
      for (const x of [-1, 1])
        for (const z of [-1, 1])
          for (const y of [0, node.size.height]) {
            const at = root.camera.position.clone().set(node.position.x + (x * node.size.width) / 2, y, node.position.z + (z * node.size.depth) / 2).project(root.camera)
            const px = ((at.x + 1) / 2) * stage.width
            const py = ((1 - at.y) / 2) * stage.height
            least = Math.min(least, at.z > 1 ? -Infinity : Math.min(px, stage.width - px, py, stage.height - py))
          }
      said[id] = least > NEAR ? 'whole' : least < -NEAR ? 'rest' : 'near'
    }
    return said
  }, ROW)

/** How strongly the stage draws each shape of the row, and each connector. */
const drawn = (page: Page, connectors: string[]): Promise<{ shapes: number[]; connectors: number[] }> =>
  page.evaluate(
    ({ row, lines }) => {
      const { stage } = window.__app.factory
      return { shapes: row.map((id) => stage.stationLook(id).emphasis), connectors: lines.map((id) => stage.connectorLook(id).emphasis) }
    },
    { row: ROW, lines: connectors },
  )

/** What the rule asks of a frame: 1 for a whole shape and 0.7 for the rest; 1 for all where all or none are whole. A connector by its two ends. */
function asked(frame: Record<string, 'whole' | 'rest' | 'near'>): { shapes: number[]; connectors: number[] } {
  const whole = ROW.map((id) => frame[id] === 'whole')
  const lit = whole.some(Boolean) && !whole.every(Boolean)
  return { shapes: whole.map((is) => (lit && !is ? 0.7 : 1)), connectors: ROW.slice(1).map((_, at) => (lit && !(whole[at] && whole[at + 1]) ? 0.7 : 1)) }
}

const ALL_WHOLE = { shapes: ROW.map(() => 1), connectors: ROW.slice(1).map(() => 1) }

const pose = (page: Page): Promise<Pose> => page.evaluate(() => window.__app.bridge.camera.getPose() as Pose)
const saveView = (page: Page, name: string) => page.evaluate(async (view) => void window.__app.useDoc.getState().saveView(view, window.__app.bridge.camera.getPose()), name)

/** Puts the camera at a pose with no flight and waits until the scene has drawn it. */
async function stand(page: Page, to: Pose): Promise<void> {
  await page.evaluate((at) => window.__app.bridge.camera.setPose(at, { animate: false }), to)
  await viewAtRest(page)
}

/** The camera looks at the depot from as near as leaves it whole and its two neighbours cut by the frame's sides. */
async function standOnDepot(page: Page): Promise<void> {
  const flat = await pose(page)
  // How many pixels a unit of the drawing takes at this zoom: the pier and the scale stand four gaps apart.
  const perUnit = await page.evaluate(
    ({ row, apart }) => {
      const { useDoc, bridge } = window.__app
      const root = bridge.root
      const width = root.gl.domElement.getBoundingClientRect().width
      const x = (id: string) => {
        const { position } = useDoc.getState().doc.nodes[id]
        return ((root.camera.position.clone().set(position.x, 0, position.z).project(root.camera).x + 1) / 2) * width
      }
      return { pixels: Math.abs(x(row[4]) - x(row[0])) / (4 * apart), width }
    },
    { row: ROW, apart: APART },
  )
  // Half the stage is one gap wide: the middles of the crane and of the gate lie on its sides.
  const zoom = (flat.zoom * (perUnit.width / 2 / APART)) / perUnit.pixels
  const move = 2 * APART - flat.target[0]
  await stand(page, { ...flat, zoom, position: [flat.position[0] + move, flat.position[1], flat.position[2]], target: [flat.target[0] + move, flat.target[1], flat.target[2]] })
}

/** The line of presenting comes with a move of the pointer. */
async function lineComes(page: Page): Promise<void> {
  await page.mouse.move(640, 400)
  await page.mouse.move(660, 420)
  await expect(page.locator(`${LINE}[data-shown]`)).toBeVisible()
}

/** Presents the made drawing in Basic and saves the three slides before the room, the camera standing on each as it is saved. */
async function presentHarbour(page: Page): Promise<{ connectors: string[]; frames: Array<Record<string, 'whole' | 'rest' | 'near'>> }> {
  const connectors = await makeHarbour(page)
  await page.evaluate(() => window.__app.bridge.camera.fit())
  await viewAtRest(page)
  await page.keyboard.press('Shift+5')
  await expect.poll(() => presenting(page)).toBe(true)
  await viewAtRest(page)
  const frames: Array<Record<string, 'whole' | 'rest' | 'near'>> = []
  await page.evaluate(() => window.__app.bridge.camera.fit())
  await viewAtRest(page)
  frames.push(await inFrame(page))
  await saveView(page, 'All of it')
  await standOnDepot(page)
  frames.push(await inFrame(page))
  await saveView(page, 'The depot')
  // In 3D, from close by: the camera keeps its line of sight and comes towards what it looks at, until its frame
  // shows some shapes whole and leaves others out, none of them too near an edge to say.
  await page.evaluate(() => window.__app.useUI.getState().setViewMode('3d'))
  await viewAtRest(page)
  const far = await pose(page)
  let close = await inFrame(page)
  for (const share of [0.8, 0.65, 0.5, 0.4, 0.3]) {
    if (new Set(Object.values(close)).size === 2 && !Object.values(close).includes('near')) break
    await stand(page, { ...far, position: far.position.map((from, axis) => far.target[axis] + (from - far.target[axis]) * share) })
    close = await inFrame(page)
  }
  frames.push(close)
  await saveView(page, 'From close by')
  return { connectors, frames }
}

test('presenting in Basic: what the saved view in hand shows whole stands out and the rest steps back a little, on a flat slide and on one in 3D; unticked on the line, the whole drawing stands at once', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, 'app=basic&sample=tiny&mode=2d&theme=dark')
  const { connectors, frames } = await presentHarbour(page)
  const [all, depot, close] = frames
  expect(all, 'the first slide shows every shape whole').toEqual(Object.fromEntries(ROW.map((id) => [id, 'whole'])))
  expect(depot, 'the frame of the second slide cuts the neighbours of the depot').toMatchObject({ depot: 'whole', crane: 'rest', gate: 'rest' })
  expect(Object.values(close).sort().filter((is, at, all) => is !== all[at - 1]), 'the slide in 3D shows some shapes whole and leaves others out').toEqual(['rest', 'whole'])
  const looks = () => drawn(page, connectors)
  // The third view was saved before the room: it is in hand and read at once.
  await expect.poll(looks, { message: 'a view saved before the room is read at once' }).toEqual(asked(close))
  const line = page.locator(LINE)
  await lineComes(page)
  await line.getByRole('button', { name: 'Back' }).click()
  await expect(page.locator(`${LINE} .modes-note__line`)).toContainText('The depot')
  await expect.poll(looks, { message: 'on the second slide the depot stands whole and what the frame cuts steps back' }).toEqual(asked(depot))
  expect(asked(depot).shapes).toEqual([0.7, 0.7, 1, 0.7, 0.7])
  await lineComes(page)
  await line.getByRole('button', { name: 'Back' }).click()
  await expect(page.locator(`${LINE} .modes-note__line`)).toContainText('All of it')
  await expect.poll(looks, { message: 'on the first slide every shape stands whole' }).toEqual(ALL_WHOLE)
  await page.keyboard.press('ArrowRight')
  await expect.poll(looks, { message: 'the second slide again, by the key of "Next"' }).toEqual(asked(depot))
  // Unticked on the line: the whole drawing, at once; ticked: the slide again, with no trip.
  await lineComes(page)
  const box = page.locator(BOX, { hasText: 'Spotlight' })
  await expect(box).toHaveAttribute('aria-checked', 'true')
  await box.click()
  await expect(box).toHaveAttribute('aria-checked', 'false')
  expect(await looks(), 'unticked, every shape stands whole at once').toEqual(ALL_WHOLE)
  await box.click()
  expect(await looks(), 'ticked again, the rest steps back at once').toEqual(asked(depot))
  // The slide in 3D, at its arrival.
  await page.keyboard.press('ArrowRight')
  await expect(page.locator(`${LINE} .modes-note__line`)).toContainText('From close by')
  await expect.poll(looks, { message: 'the slide in 3D is read when the camera has arrived' }).toEqual(asked(close))
  await page.keyboard.press('Escape')
  await expect.poll(() => presenting(page)).toBe(false)
  expect(await looks(), 'after presenting the whole drawing stands').toEqual(ALL_WHOLE)
  expect(errors).toEqual([])
})

test('presenting in Basic: Tab reaches the checkbox "Spotlight" and Space turns it, with no pointer', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, 'app=basic&sample=tiny&mode=2d&theme=dark')
  const { connectors, frames } = await presentHarbour(page)
  const looks = () => drawn(page, connectors)
  await page.keyboard.press('ArrowLeft')
  await expect.poll(looks).toEqual(asked(frames[1]))
  const onBox = () => page.evaluate(() => document.activeElement?.getAttribute('data-command') === 'factory.present.spotlight')
  for (let tabs = 0; tabs < 8 && !(await onBox()); tabs++) await page.keyboard.press('Tab')
  expect(await onBox(), 'Tab reaches the checkbox').toBe(true)
  await page.keyboard.press('Space')
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().roomLight)).toBe(false)
  expect(await looks()).toEqual(ALL_WHOLE)
  await expect(page.locator(BOX)).toHaveAttribute('aria-checked', 'false')
  await page.keyboard.press('Space')
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().roomLight)).toBe(true)
  expect(await looks()).toEqual(asked(frames[1]))
  expect(errors).toEqual([])
})

test('presenting in Basic inside the diagram of a shape, on a view whose name has forty letters: the six controls of the line stand whole inside it, and the line inside the stage', async ({ page }) => {
  expect(LONG_NAME).toHaveLength(40)
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, 'app=basic&sample=tiny&mode=2d&theme=dark')
  await makeHarbour(page)
  await page.keyboard.press('Shift+5')
  await expect.poll(() => presenting(page)).toBe(true)
  await viewAtRest(page)
  /** The line, its controls and the stage, as they lie on the page. */
  const room = () =>
    page.evaluate((line) => {
      const box = (element: Element) => {
        const { left, top, right, bottom } = element.getBoundingClientRect()
        return { left, top, right, bottom }
      }
      const note = document.querySelector(line)!
      return { line: box(note), controls: [...note.querySelectorAll('button')].map((button) => ({ words: button.textContent ?? '', ...box(button) })), stage: box(window.__app.bridge.root.gl.domElement) }
    }, LINE)
  const inside = (inner: { left: number; top: number; right: number; bottom: number }, outer: typeof inner) =>
    inner.left >= outer.left - 0.5 && inner.top >= outer.top - 0.5 && inner.right <= outer.right + 0.5 && inner.bottom <= outer.bottom + 0.5
  await saveView(page, LONG_NAME)
  await lineComes(page)
  const five = await room()
  expect(named(five.controls)).toEqual(['Back', 'Next', 'Save this view', 'Spotlight', 'End presenting'])
  await page.evaluate(() => {
    const doc = window.__app.useDoc.getState()
    doc.createSubDiagram('depot', 'Inside the depot')
    doc.enterDiagram('depot')
    doc.addNode({ id: 'shelf', layerId: window.__app.useDoc.getState().doc.layers[0].id, kind: 'box', x: 0, z: 0, label: 'shelf' })
  })
  await viewAtRest(page)
  await saveView(page, LONG_NAME)
  await lineComes(page)
  await expect(page.locator(`${LINE} .modes-note__line`)).toContainText(LONG_NAME)
  const six = await room()
  expect(named(six.controls)).toEqual(['Back', 'Next', 'Back to the diagram above', 'Save this view', 'Spotlight', 'End presenting'])
  for (const control of six.controls) expect(inside(control, six.line), `“${control.words}” stands whole inside the line`).toBe(true)
  expect(inside(six.line, six.stage), 'the line stands inside the stage').toBe(true)
  test.info().annotations.push({ type: 'room of the line', description: `five controls ${Math.round(five.line.right - five.line.left)} px, six controls ${Math.round(six.line.right - six.line.left)} px, the stage ${Math.round(six.stage.right - six.stage.left)} px` })
  console.log(`ROOM OF THE LINE: five ${Math.round(five.line.right - five.line.left)} six ${Math.round(six.line.right - six.line.left)} stage ${Math.round(six.stage.right - six.stage.left)}`)
  expect(errors).toEqual([])
})
