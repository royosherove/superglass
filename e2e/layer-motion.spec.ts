import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp } from './helpers.ts'

/**
 * A shape that is sent to another layer is seen travelling there (src/scene/layerMotion): what holds AT ANY FRAME
 * RATE, on "Layered system" in 3D (bottom to top Data, Services and Experience, 240 apart; "API gateway" stands on
 * Services, "Web app" on Experience, the top layer).
 *
 * Drawn in software a frame can come after the whole travel, so nothing here asks where the shape is at a given
 * moment: that is held with the clock passed in (src/scene/layerMotion/motion.test.ts and travel.test.tsx). Here:
 * the document changes at once; the stage says that a shape is on its way from the telling until it has drawn
 * the shape at rest; whenever the shape is read it is between the two sheets; and it ends where the document has it.
 * A course's time begins with the first frame that draws it, so that frame shows the marks of the travel whole
 * however late it comes: in 3D the outline of the place the shape left with its upright line, in the flat view
 * the ring. And in the AI factory interface a shape that is sent out of the window is brought into view.
 *
 * And the layers themselves: one that an act makes is seen forming and one that an act removes closing. At any
 * frame rate: the document has the change at once; a sheet that forms is never read smaller than its field
 * begins nor larger than whole, and ends whole; of a layer that went, no sheet is left in the document's name
 * from the first reading, and its leaving picture is gone once the stage is at rest. What a sheet looks like in
 * between, and that its leaving picture is there from the first frame, is held with the clock passed in
 * (src/scene/layerMotion/formAndLeave.test.tsx).
 */

const EXAMPLE = 'sample=layered-system&mode=3d'

/** What these tests read of the drawing on the page. */
interface Drawing {
  nodes: Record<string, { id: string; label: string; layerId: string; size: { width: number; depth: number; height: number } }>
  layers: Array<{ id: string; name: string }>
}

/** What a watch notes after a frame: the height the scene draws the shape at, and whether the stage says a shape is on its way. */
interface Reading {
  drawn: number
  onItsWay: boolean
  /** The marks of a travel that are in the picture, by name. */
  marks: string[]
  /** The height the outline of the place the shape left stands at, where it is in the picture. */
  outlineAt: number | null
  /** The marks in the picture that what they hang in turns inside out: the stage paints none of such a line. */
  insideOut: string[]
  /** Every sheet the scene holds, in the picture or not: a layer's own, and the picture of one that has left the document. */
  sheets: Array<{ name: string; layerId: string; scale: number }>
}

/** What these tests read of an object of the scene. */
interface Drawn {
  name: string
  visible: boolean
  parent: Drawn | null
  position: { y: number }
  /** How large a sheet is drawn in plan, against its size at rest, and whose it is. */
  scale: { x: number }
  userData: { layerId: string }
  /** Where the object stands in the scene, through everything it hangs in: its height is the fourteenth number. */
  matrixWorld: { elements: number[]; determinant(): number }
}

/** The page, with the readings of a watch on it. */
type Watching = Window & { layerMotionSeen?: Reading[] }

/** A layer's sheet in the scene, and the picture of one that has left the document. */
const SHEET = 'layer-sheet'
const SHEETS = [SHEET, 'layer-sheet-leaving']

/** Selects a shape by its name, as a click on it does. Answers its id. */
const select = (page: Page, label: string) =>
  page.evaluate((label) => {
    const { useDoc, useUI } = window.__arch3d
    const node = Object.values((useDoc.getState().doc as Drawing).nodes).find((one) => one.label === label)!
    useUI.getState().select({ nodeIds: [node.id] })
    return node.id
  }, label) as Promise<string>

/** The layer a shape stands on, by name. */
const layerOf = (page: Page, id: string) =>
  page.evaluate((id) => {
    const doc: Drawing = window.__arch3d.useDoc.getState().doc
    return doc.layers.find((layer) => layer.id === doc.nodes[id].layerId)!.name
  }, id) as Promise<string>

const undoSteps = (page: Page) => page.evaluate(() => window.__arch3d.useDoc.getState().past.length) as Promise<number>
const onItsWay = (page: Page) => page.evaluate(() => window.__arch3d.layerMotion.active()) as Promise<boolean>

/** The height the scene draws a shape at, and the height the document has it at (the model's own rule, served by the page's dev server). */
const heights = (page: Page, id: string) =>
  page.evaluate(
    async ([id, geometry]) => {
      const { nodeBaseY } = await import(/* @vite-ignore */ geometry)
      const { bridge, useDoc } = window.__arch3d
      const doc = useDoc.getState().doc
      return { drawn: bridge.root.scene.getObjectByName(`node:${id}`).position.y as number, rests: nodeBaseY(doc, doc.nodes[id]) as number }
    },
    [id, '/src/model/geometry.ts'],
  )

/**
 * Takes a reading after every frame the page draws, from now on, in a task of its own after the frame: they come
 * while the stage rests too. And one at every drawing of the stage itself, as it has drawn: no drawing goes unread.
 */
const watch = (page: Page, id: string) =>
  page.evaluate(
    ([id, sheetNames]) => {
      const { bridge, layerMotion } = window.__arch3d
      const seen: Reading[] = []
      const inPicture = (object: Drawn): boolean => object.visible && (object.parent === null || inPicture(object.parent))
      const note = () => {
        const marks: Drawn[] = []
        const sheets: Reading['sheets'] = []
        bridge.root.scene.traverse((object: Drawn) => {
          if (object.name.startsWith('travel-') && inPicture(object)) marks.push(object)
          if (sheetNames.includes(object.name)) sheets.push({ name: object.name, layerId: object.userData.layerId, scale: object.scale.x })
        })
        const outline = marks.find((mark) => mark.name === 'travel-outline')
        seen.push({
          drawn: bridge.root.scene.getObjectByName(`node:${id}`).position.y,
          onItsWay: layerMotion.active(),
          marks: marks.map((mark) => mark.name),
          outlineAt: outline ? outline.matrixWorld.elements[13] : null,
          insideOut: marks.filter((mark) => mark.matrixWorld.determinant() < 0).map((mark) => mark.name),
          sheets,
        })
      }
      const tick = () => {
        requestAnimationFrame(tick)
        setTimeout(note, 0)
      }
      requestAnimationFrame(tick)
      // And at every drawing of the stage itself. Where frames come slowly (drawn in software, on a busy machine) the
      // task waits longer than a frame, and a travel that one drawing shows whole was over before its reading.
      const { scene } = bridge.root
      const drawn = scene.onAfterRender
      scene.onAfterRender = (...told: unknown[]) => {
        drawn.apply(scene, told)
        note()
      }
      ;(window as Watching).layerMotionSeen = seen
    },
    [id, SHEETS] as const,
  )

/** The readings the watch has taken so far. */
const watched = (page: Page) => page.evaluate(() => (window as Watching).layerMotionSeen ?? [])

/** Waits for the stage to have drawn every shape at rest: a state, never a time. */
const atRest = (page: Page) => expect.poll(() => onItsWay(page), { timeout: 30_000 }).toBe(false)

/** Waits for readings that were taken after this moment: they come with the frames the page draws. Answers them. */
async function laterReadings(page: Page): Promise<Reading[]> {
  const sofar = (await watched(page)).length
  await expect.poll(async () => (await watched(page)).length, { timeout: 30_000 }).toBeGreaterThan(sofar + 3)
  return (await watched(page)).slice(sofar + 1)
}

/** The sheets the scene holds for a layer right now, by name: `layer-sheet`, and `layer-sheet-leaving` for one that has left the document. */
const sheetsOf = (page: Page, layerId: string) =>
  page.evaluate(
    ([layerId, names]) => {
      const held: string[] = []
      window.__arch3d.bridge.root.scene.traverse((object: Drawn) => {
        if (names.includes(object.name) && object.userData.layerId === layerId) held.push(object.name)
      })
      return held
    },
    [layerId, SHEETS] as const,
  ) as Promise<string[]>

/** How large a layer's sheet was read, at every reading that held it. */
const scalesOf = (readings: Reading[], layerId: string) => readings.flatMap((reading) => reading.sheets.filter((sheet) => sheet.name === SHEET && sheet.layerId === layerId).map((sheet) => sheet.scale))

/** The share of its size a field has as it begins: the course's own number, served by the page's dev server. */
const fieldBegins = (page: Page) => page.evaluate(async (field) => (await import(/* @vite-ignore */ field)).FIELD.from as number, '/src/scene/layerMotion/field.ts')

/**
 * Sends the selected shape one layer up, past the top of the stack, and asks the stage in the same task of the
 * page, so that no frame can come between the two. Answers the layer the move made and what the stage said.
 */
const sendPastTheTop = (page: Page) =>
  page.evaluate(async () => {
    const { layerMotion, runCommand, useDoc } = window.__arch3d
    const layers = () => (useDoc.getState().doc as Drawing).layers
    const before = layers().map((layer) => layer.id)
    runCommand('layer.sendUp')
    const made = layers().filter((layer) => !before.includes(layer.id))
    await Promise.resolve()
    return { made: made.map((layer) => layer.id), top: layers()[layers().length - 1].id, onItsWay: layerMotion.active() as boolean }
  })

/** Makes the layer of this name the one in hand and deletes it, by the command the list of commands runs. Answers its id. */
const deleteLayer = (page: Page, name: string) =>
  page.evaluate((name) => {
    const { runCommand, useDoc, useUI } = window.__arch3d
    const layer = (useDoc.getState().doc as Drawing).layers.find((one) => one.name === name)!
    useUI.getState().setActiveLayer(layer.id)
    runCommand('layer.delete')
    return layer.id
  }, name) as Promise<string>

/** Whether the document has a layer. */
const hasLayer = (page: Page, layerId: string) => page.evaluate((layerId) => (window.__arch3d.useDoc.getState().doc as Drawing).layers.some((layer) => layer.id === layerId), layerId) as Promise<boolean>

/** How many marks of a travel the scene holds, in the picture or not. */
const marksMounted = (page: Page) =>
  page.evaluate(() => {
    let count = 0
    window.__arch3d.bridge.root.scene.traverse((object: Drawn) => {
      if (object.name.startsWith('travel-')) count += 1
    })
    return count
  }) as Promise<number>

/** The camera's pose, as one text. */
const pose = (page: Page) => page.evaluate(() => JSON.stringify(window.__arch3d.bridge.camera.getPose())) as Promise<string>

/**
 * Whether a shape's body is whole on the stage as the camera shows it now: every corner of its box inside the
 * canvas. `raised` asks it of the same body that many units higher: where it would stand on a layer above.
 */
const wholeOnStage = (page: Page, id: string, raised = 0) =>
  page.evaluate(
    ([id, raised]) => {
      const { bridge, useDoc } = window.__arch3d
      const { camera, scene, size } = bridge.root
      const { size: body } = (useDoc.getState().doc as Drawing).nodes[id]
      const at = scene.getObjectByName(`node:${id}`).position
      for (const dx of [-body.width / 2, body.width / 2])
        for (const dz of [-body.depth / 2, body.depth / 2])
          for (const dy of [0, body.height]) {
            const corner = camera.position.clone().set(at.x + dx, at.y + raised + dy, at.z + dz).project(camera)
            const x = ((corner.x + 1) / 2) * size.width
            const y = ((1 - corner.y) / 2) * size.height
            if (x < 0 || x > size.width || y < 0 || y > size.height) return false
          }
      return true
    },
    [id, raised] as const,
  ) as Promise<boolean>

test.describe('a shape that is sent to another layer travels there, in the 3D view', () => {
  test('Shift+] changes the document at once; the shape is drawn between the two sheets until it rests where the document has it', async ({ page }) => {
    const errors = await openApp(page, EXAMPLE)
    const id = await select(page, 'API gateway')
    const before = await heights(page, id)
    expect(before.drawn).toBeCloseTo(before.rests, 3)
    const steps = await undoSteps(page)
    await watch(page, id)

    await page.keyboard.press('Shift+BracketRight')
    expect(await layerOf(page, id)).toBe('Experience')
    expect(await undoSteps(page)).toBe(steps + 1)

    await atRest(page)
    const after = await heights(page, id)
    expect(after.rests).toBe(before.rests + 240)
    expect(after.drawn).toBeCloseTo(after.rests, 3)
    for (const { drawn } of await watched(page)) {
      expect(drawn).toBeGreaterThanOrEqual(before.rests - 0.001)
      expect(drawn).toBeLessThanOrEqual(after.rests + 0.001)
    }
    expect(errors).toEqual([])
  })

  test('the stage says a shape is on its way a microtask after the command, and no longer once it has drawn the shape at rest', async ({ page }) => {
    await openApp(page, EXAMPLE)
    const id = await select(page, 'API gateway')

    // The command and the answer in ONE task of the page: no frame can come between them.
    const told = await page.evaluate(async () => {
      const { layerMotion, runCommand } = window.__arch3d
      const before = layerMotion.active()
      runCommand('layer.sendUp')
      await Promise.resolve()
      return { before, after: layerMotion.active() }
    })
    expect(told).toEqual({ before: false, after: true })

    await atRest(page)
    const { drawn, rests } = await heights(page, id)
    expect(drawn).toBeCloseTo(rests, 3)
  })

  test('two presses in one task are two undo steps, and the shape ends two layers down', async ({ page }) => {
    await openApp(page, EXAMPLE)
    const id = await select(page, 'Web app')
    const before = await heights(page, id)
    const steps = await undoSteps(page)
    await watch(page, id)

    await page.evaluate(() => {
      window.__arch3d.runCommand('layer.sendDown')
      window.__arch3d.runCommand('layer.sendDown')
    })
    expect(await layerOf(page, id)).toBe('Data')
    expect(await undoSteps(page)).toBe(steps + 2)

    await atRest(page)
    const after = await heights(page, id)
    expect(after.rests).toBe(before.rests - 480)
    expect(after.drawn).toBeCloseTo(after.rests, 3)
    for (const { drawn } of await watched(page)) {
      expect(drawn).toBeGreaterThanOrEqual(after.rests - 0.001)
      expect(drawn).toBeLessThanOrEqual(before.rests + 0.001)
    }
  })

  test('with less motion asked the shape is at its end place at the first reading, and the stage never says it is on its way', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openApp(page, EXAMPLE)
    const id = await select(page, 'API gateway')
    const before = await heights(page, id)
    await watch(page, id)

    const told = await page.evaluate(async () => {
      const { layerMotion, runCommand } = window.__arch3d
      runCommand('layer.sendUp')
      await Promise.resolve()
      return layerMotion.active()
    })
    expect(told).toBe(false)
    expect(await layerOf(page, id)).toBe('Experience')

    // Readings come with the frames the page draws: wait for some that were taken after the command.
    const sofar = (await watched(page)).length
    await expect.poll(async () => (await watched(page)).length, { timeout: 30_000 }).toBeGreaterThan(sofar + 3)
    const seen = (await watched(page)).slice(sofar + 1)
    expect(seen.every((reading) => !reading.onItsWay)).toBe(true)
    for (const { drawn } of seen) expect(drawn).toBeCloseTo(before.rests + 240, 3)
    expect(seen.flatMap((reading) => reading.marks)).toEqual([])
  })

  test('the place the shape left is marked while it is on its way, up and down: its outline there and an upright line that the stage can paint, and nothing once it has landed', async ({ page }) => {
    await openApp(page, EXAMPLE)
    const id = await select(page, 'API gateway')
    const before = await heights(page, id)
    await watch(page, id)

    /** Holds the readings from that one on that have marks: both of them, neither inside out, the outline at the height the shape left; and none is left mounted. */
    const expectPlaceMarked = async (from: number, left: number) => {
      const marked = (await watched(page)).slice(from).filter((reading) => reading.marks.length > 0)
      // The first frame after the key draws the marks whole, however late it comes: a reading has them.
      expect(marked.length).toBeGreaterThan(0)
      for (const reading of marked) {
        expect(reading.onItsWay).toBe(true)
        expect([...reading.marks].sort()).toEqual(['travel-outline', 'travel-upright'])
        expect(reading.insideOut).toEqual([])
        expect(reading.outlineAt).toBeCloseTo(left, 3)
      }
      await expect.poll(() => marksMounted(page), { timeout: 30_000 }).toBe(0)
    }

    await page.keyboard.press('Shift+BracketRight')
    await atRest(page)
    await expectPlaceMarked(0, before.rests)

    // Undo sends the shape back down: the outline stays on the sheet above, and the line goes down from it.
    const sofar = (await watched(page)).length
    await page.keyboard.press('ControlOrMeta+z')
    expect(await layerOf(page, id)).toBe('Services')
    await atRest(page)
    await expectPlaceMarked(sofar, before.rests + 240)
  })
})

test.describe('a shape that is sent to another layer in the flat view, where it does not move on the page', () => {
  test('a ring stands round it while it is on its way, and nothing marks a place it left', async ({ page }) => {
    await openApp(page, 'sample=layered-system&mode=2d')
    const id = await select(page, 'API gateway')
    await watch(page, id)

    await page.keyboard.press('Shift+BracketRight')
    expect(await layerOf(page, id)).toBe('Experience')
    await atRest(page)

    const marked = (await watched(page)).filter((reading) => reading.marks.length > 0)
    expect(marked.length).toBeGreaterThan(0)
    for (const reading of marked) {
      expect(reading.onItsWay).toBe(true)
      expect(reading.marks).toEqual(['travel-ring'])
    }
    await expect.poll(() => marksMounted(page), { timeout: 30_000 }).toBe(0)
  })
})

test.describe('the view after a shape is sent to another layer, in the AI factory interface', () => {
  /** Brings the view so near to the selected shape that the layer above is out of the window. */
  const zoomIn = (page: Page) => page.evaluate(() => window.__arch3d.bridge.camera.fit('selection', { animate: false, padding: 0.6 }))

  test('stays as it is where the landing place is in view', async ({ page }) => {
    await openApp(page, EXAMPLE)
    const id = await select(page, 'API gateway')
    expect(await wholeOnStage(page, id, 240)).toBe(true)
    const before = await pose(page)

    await page.keyboard.press('Shift+BracketRight')
    await atRest(page)
    // A move of the camera begins with the key: had one begun, the pose would be another by now.
    expect(await pose(page)).toBe(before)
    expect(await wholeOnStage(page, id)).toBe(true)
  })

  test('brings the landing place into view where it was out of the window', async ({ page }) => {
    await openApp(page, EXAMPLE)
    const id = await select(page, 'API gateway')
    await zoomIn(page)
    await expect.poll(() => wholeOnStage(page, id), { timeout: 30_000 }).toBe(true)
    expect(await wholeOnStage(page, id, 240)).toBe(false)

    await page.keyboard.press('Shift+BracketRight')
    expect(await layerOf(page, id)).toBe('Experience')
    await atRest(page)
    await expect.poll(() => wholeOnStage(page, id), { timeout: 30_000 }).toBe(true)
  })

  test('moves with the shape as one thing: after each of the stage\'s drawings the shape is no lower on the page than in one before it', async ({ page }) => {
    await openApp(page, EXAMPLE)
    const id = await select(page, 'API gateway')
    await zoomIn(page)
    await expect.poll(() => wholeOnStage(page, id), { timeout: 30_000 }).toBe(true)
    expect(await wholeOnStage(page, id, 240)).toBe(false)
    // Where the stage draws the shape's foot, in px from its top, noted after every drawing of the stage itself.
    await page.evaluate((id) => {
      const { camera, scene, size } = window.__arch3d.bridge.root
      const seen: number[] = []
      const drawn = scene.onAfterRender
      scene.onAfterRender = (...told: unknown[]) => {
        drawn.apply(scene, told)
        const foot = scene.getObjectByName(`node:${id}`).position.clone().project(camera)
        seen.push(((1 - foot.y) / 2) * size.height)
      }
      ;(window as unknown as { shapeOnPage: number[] }).shapeOnPage = seen
    }, id)

    await page.keyboard.press('Shift+BracketRight')
    await atRest(page)
    // The camera rests too: its pose is the same a moment later.
    await expect
      .poll(
        async () => {
          const was = await pose(page)
          await page.waitForTimeout(150)
          return (await pose(page)) === was
        },
        { timeout: 30_000 },
      )
      .toBe(true)

    const places = await page.evaluate(() => (window as unknown as { shapeOnPage: number[] }).shapeOnPage)
    expect(places.length).toBeGreaterThan(1)
    let highest = Infinity
    let cameBack = 0
    for (const place of places) {
      highest = Math.min(highest, place)
      cameBack = Math.max(cameBack, place - highest)
    }
    // Less than a pixel: the two run on one clock, and what is left is the arithmetic of two large moves.
    expect(cameBack).toBeLessThan(1)
  })
})

test.describe('a layer that an act makes forms, and one that an act removes closes, in the 3D view', () => {
  test('a layer made past the top is in the document at once; the stage says so a microtask after the command; its sheet is never read smaller than a field begins nor larger than whole, and ends whole', async ({ page }) => {
    const errors = await openApp(page, EXAMPLE)
    const id = await select(page, 'Web app')
    const begins = await fieldBegins(page)
    await watch(page, id)

    const told = await sendPastTheTop(page)
    expect(told.made).toHaveLength(1)
    expect(told.top).toBe(told.made[0])
    expect(told.onItsWay).toBe(true)

    await atRest(page)
    const atTheEnd = scalesOf(await laterReadings(page), told.made[0])
    expect(atTheEnd.length).toBeGreaterThan(0)
    expect(atTheEnd.every((scale) => scale === 1)).toBe(true)
    for (const scale of scalesOf(await watched(page), told.made[0])) {
      expect(scale).toBeGreaterThanOrEqual(begins - 0.001)
      expect(scale).toBeLessThanOrEqual(1)
    }
    expect(await onItsWay(page)).toBe(false)
    expect(errors).toEqual([])
  })

  test('a deleted layer has no sheet of its own from the first reading, and nothing of it is in the scene once the stage is at rest', async ({ page }) => {
    const errors = await openApp(page, EXAMPLE)
    await select(page, 'API gateway')

    const services = await deleteLayer(page, 'Services')
    expect(await hasLayer(page, services)).toBe(false)
    expect(await sheetsOf(page, services)).not.toContain(SHEET)

    await atRest(page)
    expect(await sheetsOf(page, services)).toEqual([])
    expect(errors).toEqual([])
  })

  test('with less motion asked a made layer is whole at the first reading, a deleted one leaves no picture of its sheet, and the stage never says a layer is on its way', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openApp(page, EXAMPLE)
    const id = await select(page, 'Web app')
    await watch(page, id)

    const told = await sendPastTheTop(page)
    expect(told.made).toHaveLength(1)
    expect(told.onItsWay).toBe(false)
    const made = scalesOf(await laterReadings(page), told.made[0])
    expect(made.length).toBeGreaterThan(0)
    expect(made.every((scale) => scale === 1)).toBe(true)

    const services = await deleteLayer(page, 'Services')
    expect(await hasLayer(page, services)).toBe(false)
    await laterReadings(page)
    const seen = await watched(page)
    expect(seen.every((reading) => !reading.onItsWay)).toBe(true)
    expect(seen.flatMap((reading) => reading.sheets.map((sheet) => sheet.name)).filter((name) => name !== SHEET)).toEqual([])
  })
})

test.describe('the last shape of a layer that is sent to the layer above, in the 3D view: its layer goes in the same change', () => {
  /** Leaves "API gateway" alone on its layer and selects it. Answers its id and its layer's. */
  const aloneOnItsLayer = (page: Page) =>
    page.evaluate(() => {
      const { useDoc, useUI } = window.__arch3d
      const doc: Drawing = useDoc.getState().doc
      const shape = Object.values(doc.nodes).find((one) => one.label === 'API gateway')!
      const others = Object.values(doc.nodes).filter((one) => one.layerId === shape.layerId && one.id !== shape.id)
      useDoc.getState().removeItems(others.map((one) => one.id), [])
      useUI.getState().select({ nodeIds: [shape.id] })
      return { id: shape.id, layerId: shape.layerId }
    }) as Promise<{ id: string; layerId: string }>

  const drawing = (page: Page) => page.evaluate(() => JSON.stringify(window.__arch3d.useDoc.getState().doc)) as Promise<string>

  test('Shift+] shows it on its way to the sheet above; at rest its layer has no row and the stack has closed; Ctrl+Z twice gives the document back', async ({ page }) => {
    const errors = await openApp(page, EXAMPLE)
    const { id, layerId } = await aloneOnItsLayer(page)
    await atRest(page)
    const was = await drawing(page)
    const before = await heights(page, id)
    const steps = await undoSteps(page)
    await watch(page, id)

    await page.keyboard.press('Shift+BracketRight')
    expect(await layerOf(page, id)).toBe('Experience')
    expect(await hasLayer(page, layerId)).toBe(false)
    // Two steps, as the store lays them: the move, then the layer's going.
    expect(await undoSteps(page)).toBe(steps + 2)

    await atRest(page)
    const after = await heights(page, id)
    // The layer above came down by the layer that went: the shape rests at the height it stood at.
    expect(after.rests).toBe(before.rests)
    expect(after.drawn).toBeCloseTo(after.rests, 3)
    const seen = (await watched(page)).map((reading) => reading.drawn)
    for (const drawn of seen) {
      expect(drawn).toBeGreaterThanOrEqual(before.rests - 0.001)
      expect(drawn).toBeLessThanOrEqual(before.rests + 240 + 0.001)
    }
    expect(seen.some((drawn) => drawn > before.rests + 1 && drawn < before.rests + 239)).toBe(true)
    await expect(page.locator(`[data-layer-row="${layerId}"]`)).toHaveCount(0)

    await page.keyboard.press('ControlOrMeta+z')
    await page.keyboard.press('ControlOrMeta+z')
    expect(await drawing(page)).toBe(was)
    await atRest(page)
    expect(errors).toEqual([])
  })
})
