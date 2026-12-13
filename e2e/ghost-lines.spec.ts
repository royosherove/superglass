import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/**
 * A connector to a layer that is not shown stays as a ghost line: it still leaves the
 * shape that is seen and goes out in the air toward the layer that is not shown. Real presses on "Layered
 * system": bottom to top Data, Services and Experience, 240 apart; five connectors lead from Services down to
 * Data and two from Experience down to Services. Under the pointer such a line lights, and a click on it shows
 * the layer it leads to and says so.
 */

const EXAMPLE = 'sample=layered-system'

interface Line {
  /** The connector's id. */
  id: string
  /** Its line fades along its length: only one of its ends is shown. */
  fades: boolean
  /** The lowest and the highest point the line is drawn at. */
  low: number
  high: number
  /** It has a target for the pointer. */
  pointable: boolean
}

/** The line of every connector the stage draws. */
const lines = (page: Page) =>
  page.evaluate(() => {
    const found: Line[] = []
    // oxlint-disable-next-line typescript/no-explicit-any
    window.__app.bridge.root!.scene.traverse((group: any) => {
      if (!group.name.startsWith('edge:')) return
      const line: Line = { id: group.name.slice(5), fades: false, low: Infinity, high: -Infinity, pointable: false }
      // oxlint-disable-next-line typescript/no-explicit-any
      group.traverse((part: any) => {
        if (part.__r3f?.handlers?.onPointerDown) line.pointable = true
        if (!part.isLineSegments2 || part.name !== '' || !part.visible) return
        line.fades = 'EDGE_RAMP' in part.material.defines
        for (const ends of [part.geometry.attributes.instanceStart, part.geometry.attributes.instanceEnd]) {
          for (let i = 0; i < ends.count; i++) {
            line.low = Math.min(line.low, ends.getY(i))
            line.high = Math.max(line.high, ends.getY(i))
          }
        }
      })
      found.push(line)
    })
    return found
  }) as Promise<Line[]>

const halfShownLines = async (page: Page) => (await lines(page)).filter((line) => line.fades)

/** The level of the sheet of the layer of that name. */
const levelOf = (page: Page, name: string) =>
  page.evaluate((layerName) => {
    const doc = window.__app.useDoc.getState().doc
    const index = doc.layers.findIndex((l: { name: string }) => l.name === layerName)
    const ground = doc.layers.findIndex((l: { id: string }) => l.id === doc.groundLayerId)
    return (index - ground) * doc.settings.layerSpacing
  }, name) as Promise<number>

/** The eye at the end of a layer's name tag on the stage, by the words it says. */
const eye = (page: Page, words: string) => page.getByRole('button', { name: words, exact: true })

/** Where the middle of a layer's name tag is on the page, once the stage has drawn it (as e2e/layer-tags.spec.ts reads it). */
async function tagOf(page: Page, name: string): Promise<{ x: number; y: number }> {
  let at: { x: number; y: number } | null = null
  await expect
    .poll(
      async () =>
        (at = await page.evaluate((layerName) => {
          const { bridge, useDoc } = window.__app
          const { scene, camera, gl } = bridge.root!
          const box = gl.domElement.getBoundingClientRect()
          const layer = useDoc.getState().doc.layers.find((l: { name: string }) => l.name === layerName)
          let found: { x: number; y: number } | null = null
          // oxlint-disable-next-line typescript/no-explicit-any
          scene.traverse((tab: any) => {
            if (tab.name !== 'sheet-tab' || tab.userData.layerId !== layer?.id) return
            tab.updateWorldMatrix(true, false)
            const p = tab.position.clone().set(tab.userData.width / 2, tab.userData.height / 2, 0).applyMatrix4(tab.matrixWorld).project(camera)
            found = { x: box.left + ((p.x + 1) / 2) * box.width, y: box.top + ((1 - p.y) / 2) * box.height }
          })
          return found
        }, name)) !== null,
      { message: `the tag of “${name}” is on the stage` },
    )
    .toBe(true)
  return at!
}

/** The places of a connector's line on the page, a share of the way along what is drawn of it, nearest its shape first. */
const placesOn = (page: Page, id: string) =>
  page.evaluate((edgeId) => {
    const { scene, camera, gl } = window.__app.bridge.root!
    const box = gl.domElement.getBoundingClientRect()
    const points: Array<{ x: number; y: number }> = []
    // oxlint-disable-next-line typescript/no-explicit-any
    scene.getObjectByName(`edge:${edgeId}`)?.traverse((part: any) => {
      if (!part.isLineSegments2 || part.name !== '') return
      const { instanceStart, instanceEnd } = part.geometry.attributes
      for (let i = 0; i < instanceStart.count; i++) {
        for (const ends of i === 0 ? [instanceStart, instanceEnd] : [instanceEnd]) {
          const p = camera.position.clone().set(ends.getX(i), ends.getY(i), ends.getZ(i)).project(camera)
          points.push({ x: box.left + ((p.x + 1) / 2) * box.width, y: box.top + ((1 - p.y) / 2) * box.height })
        }
      }
    })
    return [0.3, 0.4, 0.5, 0.2, 0.6].map((share) => points[Math.floor((points.length - 1) * share)])
  }, id) as Promise<Array<{ x: number; y: number }>>

/** What the stage's cursor says: "pointer" where a click does something. */
const cursor = (page: Page) => page.evaluate(() => window.__app.bridge.root!.gl.domElement.style.cursor)

/** Brings the pointer onto a ghost line where nothing else has it, and answers the place: the line lights there. */
async function pointAt(page: Page, id: string): Promise<{ x: number; y: number }> {
  for (const at of await placesOn(page, id)) {
    // A try that rested on a whole connector beside the ghost line brought that connector's card (src/ui/lineCard), which may lie on the next place: the hand leaves, and the card is gone, before each try.
    await page.mouse.move(8, 8)
    await expect(page.locator('.whatis')).toHaveCount(0)
    await page.mouse.move(at.x - 20, at.y - 20)
    await page.mouse.move(at.x, at.y, { steps: 4 })
    const lit = await page.waitForFunction(() => window.__app.bridge.root!.gl.domElement.style.cursor === 'pointer', null, { timeout: 1500 }).then(
      () => true,
      () => false,
    )
    if (lit) return at
  }
  throw new Error(`no place on the ghost line “${id}” took the pointer`)
}

const hiddenLayers = (page: Page) =>
  page.evaluate(() => window.__app.useDoc.getState().doc.layers.filter((l: { visible: boolean }) => !l.visible).map((l: { name: string }) => l.name)) as Promise<string[]>

/** Sends a list to the page as the server relays an agent's view commands; `agentDone` answers when the page has done them (as e2e/agent-reach.spec.ts). */
const agentSends = (page: Page, actions: unknown[]): Promise<void> =>
  page.evaluate((list) => {
    const told = window.__app.remote.applyUiActions(list)
    ;(window as unknown as { told: Promise<boolean[]> }).told = told
  }, actions)
const agentDone = (page: Page) => page.evaluate(() => (window as unknown as { told: Promise<boolean[]> }).told)

/** Hides a shown layer as a person does on the stage: a click on its name tag, then on the eye at its end. */
async function hideByItsTag(page: Page, name: string): Promise<void> {
  const tag = await tagOf(page, name)
  await page.mouse.click(tag.x, tag.y)
  await eye(page, `Hide the layer ${name}`).click()
}

test.describe('a connector to a layer that is not shown', () => {
  test('still leaves its shape and goes out before the hidden layer’s level; the eye again makes it whole', async ({ page }) => {
    const errors = await openApp(page, `${EXAMPLE}&mode=3d`)
    await tagOf(page, 'Data')
    const whole = await lines(page)
    expect(whole).toHaveLength(15)
    expect(whole.filter((line) => line.fades)).toEqual([])
    const [data, services] = [await levelOf(page, 'Data'), await levelOf(page, 'Services')]

    await hideByItsTag(page, 'Data')
    await expect.poll(async () => (await halfShownLines(page)).length, { message: 'five lines still leave the shapes of Services' }).toBe(5)
    const halfShown = await halfShownLines(page)
    for (const half of halfShown) {
      // It leaves a shape of Services, sinks three quarters of the way and no further: nothing at Data's level.
      expect(half.high, half.id).toBeGreaterThan(services)
      expect(half.low, half.id).toBeGreaterThan(data + 12)
      expect(half.low, half.id).toBeLessThan(services - 100)
      expect(half.pointable, half.id).toBe(true)
    }
    // Every other connector is as it was.
    const others = (await lines(page)).filter((line) => !line.fades)
    expect(others).toEqual(whole.filter((line) => !halfShown.some((half) => half.id === line.id)))

    await eye(page, 'Show the layer Data').click()
    await expect.poll(async () => (await halfShownLines(page)).length, { message: 'the five are whole again' }).toBe(0)
    expect(await lines(page)).toEqual(whole)
    expect(errors).toEqual([])
  })

  test('in the flat view ends where it leaves its level', async ({ page }) => {
    const errors = await openApp(page, `${EXAMPLE}&mode=3d`)
    await hideByItsTag(page, 'Data')
    await expect.poll(async () => (await halfShownLines(page)).length).toBe(5)
    await page.keyboard.press('2')
    const services = await levelOf(page, 'Services')
    // Seen from above a climb has no length: the line is gone within a unit or two of the level it runs on.
    await expect
      .poll(async () => (await halfShownLines(page)).map((half) => half.low > services - 2 && half.high > services), { message: 'the five end on their own sheet' })
      .toEqual([true, true, true, true, true])
    expect(errors).toEqual([])
  })

  test('in Basic too: the layer in hand hidden with Shift+H, its neighbours’ connectors go out toward it', async ({ page }) => {
    const errors = await openApp(page, `app=basic&${EXAMPLE}&mode=3d`)
    expect(await halfShownLines(page)).toEqual([])
    const before = await page.evaluate(() => window.__app.useDoc.getState().doc.layers.map((l: { visible: boolean }) => l.visible))
    await page.getByTestId('stage').hover()
    await page.keyboard.press('Shift+H')
    const hidden = await page.evaluate(() => window.__app.useDoc.getState().doc.layers.filter((l: { visible: boolean }) => !l.visible).map((l: { name: string }) => l.name))
    expect(before).toEqual([true, true, true])
    expect(hidden).toHaveLength(1)
    const level = await levelOf(page, hidden[0])
    await expect.poll(async () => (await halfShownLines(page)).length, { message: `lines go out toward “${hidden[0]}”` }).toBeGreaterThan(0)
    for (const half of await halfShownLines(page)) {
      // Each stays more than 12 units clear of the hidden layer's level, above it or below.
      expect(half.low > level + 12 || half.high < level - 12, half.id).toBe(true)
      expect(half.pointable, half.id).toBe(true)
    }
    expect(errors).toEqual([])
  })

  test('a layer hidden here by an agent: the connectors of the layers that stay go out toward it, upward from below and downward from above; what was selected on it is let go and Delete removes nothing; shown again, every connector is whole', async ({ page }) => {
    const errors = await openApp(page, `${EXAMPLE}&mode=3d`)
    await tagOf(page, 'Data')
    await viewAtRest(page)
    const whole = await lines(page)
    expect(whole).toHaveLength(15)
    const [data, services, experience] = [await levelOf(page, 'Data'), await levelOf(page, 'Services'), await levelOf(page, 'Experience')]
    const selection = () => page.evaluate(() => window.__app.useUI.getState().selection) as Promise<{ nodeIds: string[]; edgeIds: string[] }>
    const drawing = () =>
      page.evaluate(() => {
        const { doc, past } = window.__app.useDoc.getState()
        return { shapes: Object.keys(doc.nodes).sort(), connectors: Object.keys(doc.edges).sort(), undo: past.length }
      })
    const before = await drawing()

    // A shape of Services is selected by a real click, then an agent hides Services on this screen.
    const gateway = await shapeOnPage(page, 'n_api_gateway')
    await page.mouse.click(gateway.x, gateway.y)
    await expect.poll(selection).toEqual({ nodeIds: ['n_api_gateway'], edgeIds: [] })
    const hidden = await page.evaluate(() => (window.__app.useDoc.getState().doc.layers as Array<{ id: string; name: string }>).find((l) => l.name === 'Services')!.id)
    await agentSends(page, [{ type: 'focusLayers', hide: [hidden] }])
    await agentDone(page)
    expect(await selection()).toEqual({ nodeIds: [], edgeIds: [] })

    await expect.poll(async () => (await halfShownLines(page)).length, { message: 'seven lines still leave the shapes of Data and of Experience' }).toBe(7)
    await viewAtRest(page)
    const halfShown = await halfShownLines(page)
    expect(halfShown).toHaveLength(7)
    // Five leave a shape of Data and rise; two leave a shape of Experience and sink. None reaches the level of Services.
    const rising = halfShown.filter((half) => half.low < services)
    const sinking = halfShown.filter((half) => half.high > services)
    expect([rising.length, sinking.length]).toEqual([5, 2])
    for (const half of rising) {
      expect(half.low, half.id).toBeLessThan(data + 100)
      expect(half.high, half.id).toBeLessThan(services - 12)
      expect(half.pointable, half.id).toBe(true)
    }
    for (const half of sinking) {
      expect(half.high, half.id).toBeGreaterThan(experience)
      expect(half.low, half.id).toBeGreaterThan(services + 12)
      expect(half.pointable, half.id).toBe(true)
    }
    // The connectors between shapes of Experience are as they were, and no line is drawn between shapes of Services.
    const others = (await lines(page)).filter((line) => !line.fades)
    expect(others).toHaveLength(8)
    expect(others.filter((line) => line.low <= line.high)).toEqual(whole.filter((line) => line.low > services + 100))

    await page.keyboard.press('Delete')
    expect(await drawing()).toEqual(before)

    // Found by its words in the list of commands, by keys alone.
    await page.keyboard.press('ControlOrMeta+k')
    await page.keyboard.type('show everything')
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await halfShownLines(page)).length, { message: 'no line fades' }).toBe(0)
    await expect.poll(() => lines(page), { message: 'the fifteen lines are those of the beginning' }).toEqual(whole)
    expect(errors).toEqual([])
  })
})

test.describe('a click on a connector to a layer that is not shown', () => {
  const ORDERS = 'e_orders_to_orders_db'
  const UP = 'e_web_app_to_api_gateway'

  test('lights it under the pointer, shows its layer and says so; one undo hides the layer again', async ({ page }) => {
    const errors = await openApp(page, `${EXAMPLE}&mode=3d`)
    await hideByItsTag(page, 'Data')
    await expect.poll(async () => (await halfShownLines(page)).length).toBe(5)
    const at = await pointAt(page, ORDERS)
    // It is never the hovered connector of the editor: no end lights up, no handle answers.
    expect(await page.evaluate(() => window.__app.useUI.getState().hoveredEdgeId)).toBeNull()

    await page.mouse.click(at.x, at.y)
    await expect.poll(() => hiddenLayers(page), { message: 'the click shows “Data”' }).toEqual([])
    await expect(page.getByText(/^The layer Data is shown again, to show Orders DB\. .+ hides it again\.$/)).toBeVisible()
    expect(await halfShownLines(page)).toEqual([])
    expect(await page.evaluate(() => window.__app.useUI.getState().selection.edgeIds)).toEqual([])
    expect(await cursor(page)).toBe('')

    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => hiddenLayers(page), { message: 'one undo hides it again' }).toEqual(['Data'])
    await expect.poll(async () => (await halfShownLines(page)).length).toBe(5)
    expect(errors).toEqual([])
  })

  test('after the undo its sentence invites, lights again under the pointer at rest, and a click there shows the layer again', async ({ page }) => {
    const errors = await openApp(page, `${EXAMPLE}&mode=3d`)
    await hideByItsTag(page, 'Data')
    await expect.poll(async () => (await halfShownLines(page)).length).toBe(5)
    const at = await pointAt(page, ORDERS)
    await page.mouse.click(at.x, at.y)
    await expect.poll(() => hiddenLayers(page), { message: 'the click shows “Data”' }).toEqual([])

    // The pointer stays where it is: the scene hears of no move.
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => hiddenLayers(page), { message: 'one undo hides it again' }).toEqual(['Data'])
    await expect.poll(() => cursor(page), { message: 'the line under the pointer at rest lights again' }).toBe('pointer')
    await page.mouse.click(at.x, at.y)
    await expect.poll(() => hiddenLayers(page), { message: 'a click at the same place shows “Data” again' }).toEqual([])
    expect(errors).toEqual([])
  })

  test('leaves the connector it made whole as the connector under the pointer: a right click there opens its menu', async ({ page }) => {
    const errors = await openApp(page, `${EXAMPLE}&mode=3d`)
    await hideByItsTag(page, 'Data')
    await expect.poll(async () => (await halfShownLines(page)).length).toBe(5)
    const at = await pointAt(page, ORDERS)
    await page.mouse.click(at.x, at.y)
    await expect.poll(() => hiddenLayers(page), { message: 'the click shows “Data”' }).toEqual([])

    await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().hoveredEdgeId), { message: 'whole, it is the hovered connector where the pointer rests' }).toBe(ORDERS)
    await page.mouse.click(at.x, at.y, { button: 'right' })
    await expect(page.getByRole('menu', { name: 'Connector menu' })).toBeVisible()
    expect(errors).toEqual([])
  })

  test('under “Focus on this layer” ends the focus, and names what brings back the rest', async ({ page }) => {
    const errors = await openApp(page, `${EXAMPLE}&mode=3d`)
    const tag = await tagOf(page, 'Services')
    await page.mouse.click(tag.x, tag.y)
    await page.keyboard.press('Shift+S')
    await expect.poll(() => hiddenLayers(page)).toEqual(['Data', 'Experience'])
    await expect.poll(async () => (await halfShownLines(page)).length).toBe(7)
    const at = await pointAt(page, ORDERS)
    await page.mouse.click(at.x, at.y)
    await expect.poll(() => hiddenLayers(page), { message: 'the click shows “Data” and no other' }).toEqual(['Experience'])
    expect(await page.evaluate(() => window.__app.useUI.getState().soloRestore)).toBeNull()
    // The sentence names the command by its own title, read from the app.
    const showAll = await page.evaluate(() => window.__app.allCommands().find((command: { id: string }) => command.id === 'layer.showAll')!.title)
    await expect(page.getByText(`“${showAll}”`, { exact: false })).toBeVisible()
    await expect(page.getByText(/^The layer Data is shown again, to show Orders DB\. .+ brings back the rest\.$/)).toBeVisible()
    expect(errors).toEqual([])
  })

  test('above “Show this layer and those beneath” moves nothing and says how to see the layer; Escape shows everything', async ({ page }) => {
    const errors = await openApp(page, `${EXAMPLE}&mode=3d`)
    const tag = await tagOf(page, 'Services')
    await page.mouse.click(tag.x, tag.y)
    await page.keyboard.press('Alt+B')
    await expect.poll(async () => (await halfShownLines(page)).length, { message: 'two lines rise out of “API gateway” into the air' }).toBe(2)
    const at = await pointAt(page, UP)
    await page.mouse.click(at.x, at.y)
    await expect(page.getByText('Experience is not showing: only Services and the layers beneath it are. Hold its row to look at it, or press Esc to show everything.')).toBeVisible()
    expect(await page.evaluate(() => window.__app.useUI.getState().layerCutId)).not.toBeNull()
    expect(await hiddenLayers(page)).toEqual([])
    expect((await halfShownLines(page)).length).toBe(2)

    await page.mouse.move(at.x + 60, at.y + 90)
    await page.keyboard.press('Escape')
    await expect.poll(async () => (await halfShownLines(page)).length, { message: 'Escape shows everything' }).toBe(0)
    expect(errors).toEqual([])
  })
})
