import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * A picture of some shapes can keep the frame of the picture of the whole diagram: the shapes that stay stand
 * where they stand in the picture of everything, and what was taken out is gone. The drawing is "Layered system"
 * in the 3D view. The shapes are taken out as a server's page does it: by the store's own "Show only", with the
 * whole drawing on the stage. What is read is the picture itself, made by the page's own export, and where the
 * camera of that drawing lays the middle of each shape.
 */

/** The size of the picture that is asked of the page, in px. */
const PICTURE = { width: 1920, height: 1080 }

interface Pictured {
  /** The four sides of the box of what is drawn: the px that differ from the px of the corner. */
  box: { left: number; top: number; right: number; bottom: number }
  /** Where the camera of the drawing lays the middle of each shape that the stage draws, in px, with the colour of the picture there. */
  middles: Record<string, { x: number; y: number; colour: string }>
  /** The colour of the picture at each px that was asked about. */
  colours: Record<string, string>
}

/** A PNG of the stage by the page's own export with this frame, read in the page. `drawn` is a shape that the picture draws; `at` are px to say the colour of. */
const pictured = (page: Page, framing: string, shapes: string[], drawn: string, at: Record<string, { x: number; y: number }> = {}) =>
  page.evaluate(
    async ({ size, framing, shapes, drawn, at }) => {
      const { bridge, exportApi } = window.__app
      const scene = bridge.root.scene
      const places = new Map<string, { x: number; y: number }>()
      const undo: Array<() => void> = []
      // oxlint-disable-next-line typescript/no-explicit-any
      scene.getObjectByName(`node:${drawn}`).traverse((mesh: any) => {
        if (!mesh.isMesh) return
        const was = mesh.onBeforeRender
        undo.push(() => (mesh.onBeforeRender = was))
        // oxlint-disable-next-line typescript/no-explicit-any
        mesh.onBeforeRender = (renderer: any, _scene: unknown, camera: any) => {
          if (places.size > 0 || renderer.domElement.width !== size.width || renderer.domElement.height !== size.height) return
          for (const id of shapes) {
            const shape = scene.getObjectByName(`node:${id}`)
            if (!shape) continue
            const middle = shape.getWorldPosition(shape.position.clone()).project(camera)
            places.set(id, { x: Math.round(((middle.x + 1) / 2) * size.width), y: Math.round(((1 - middle.y) / 2) * size.height) })
          }
        }
      })
      let blob: Blob
      try {
        ;({ blob } = await exportApi.exportDiagram('png', { ...size, scale: 1, framing }))
      } finally {
        for (const back of undo) back()
      }
      const image = await createImageBitmap(blob)
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      const { data } = context.getImageData(0, 0, image.width, image.height)
      const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
      for (let y = 0; y < image.height; y++) {
        for (let x = 0; x < image.width; x++) {
          const at = (y * image.width + x) * 4
          if (data[at] === data[0] && data[at + 1] === data[1] && data[at + 2] === data[2]) continue
          box.left = Math.min(box.left, x)
          box.top = Math.min(box.top, y)
          box.right = Math.max(box.right, x + 1)
          box.bottom = Math.max(box.bottom, y + 1)
        }
      }
      const colourAt = ({ x, y }: { x: number; y: number }): string => {
        const px = (y * image.width + x) * 4
        return [data[px], data[px + 1], data[px + 2]].join(' ')
      }
      const middles: Record<string, { x: number; y: number; colour: string }> = {}
      for (const [id, place] of places) middles[id] = { ...place, colour: colourAt(place) }
      const colours: Record<string, string> = {}
      for (const [name, place] of Object.entries(at)) colours[name] = colourAt(place)
      return { box, middles, colours, size: { width: image.width, height: image.height } }
    },
    { size: PICTURE, framing, shapes, drawn, at },
  ) as Promise<Pictured & { size: { width: number; height: number } }>

const showOnly = (page: Page, shapes: string[] | null) => page.evaluate((ids) => window.__app.useUI.getState().showOnly(ids), shapes)
const cameraPose = (page: Page) => page.evaluate(() => JSON.stringify(window.__app.bridge.camera.getPose())) as Promise<string>
/** How many shapes the stage draws. */
const shapesDrawn = (page: Page) =>
  page.evaluate(() => {
    let drawn = 0
    // oxlint-disable-next-line typescript/no-explicit-any
    window.__app.bridge.root.scene.traverseVisible((o: any) => {
      if (typeof o.name === 'string' && o.name.startsWith('node:')) drawn++
    })
    return drawn
  }) as Promise<number>

test('a picture of some shapes in the frame of the whole diagram lines up with the picture of the whole: each shape that is in both stands at the same px, and what was taken out is gone', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openApp(page, 'sample=layered-system&mode=3d')
  await viewAtRest(page)
  expect(await page.evaluate(() => window.__app.exportApi.FRAMINGS)).toContain('whole')

  // Three shapes of two layers stay, and one shape of the first layer goes.
  const { stay, gone, all } = await page.evaluate(() => {
    const { doc } = window.__app.useDoc.getState()
    const byLayer = new Map<string, string[]>()
    // oxlint-disable-next-line typescript/no-explicit-any
    for (const node of Object.values(doc.nodes) as any[]) byLayer.set(node.layerId, [...(byLayer.get(node.layerId) ?? []), node.id])
    const [first, second] = [...byLayer.values()]
    return { stay: [first[0], first[1], second[0]], gone: first[2], all: Object.keys(doc.nodes).length }
  })
  const asked = [...stay, gone]

  // The view is a little closer than the fit, so that a picture of the view is not the fitted picture by chance.
  await page.evaluate(async () => {
    const camera = window.__app.bridge.camera
    const pose = camera.getPose()
    const closer = pose.position.map((at: number, axis: number) => pose.target[axis] + (at - pose.target[axis]) * 0.88)
    await camera.setPose({ ...pose, position: closer }, { animate: false })
  })
  await viewAtRest(page)
  const stood = await cameraPose(page)

  let whole!: Pictured
  await expect(async () => {
    whole = await pictured(page, 'fit', asked, stay[0])
    expect(Object.keys(whole.middles)).toHaveLength(asked.length)
  }).toPass({ timeout: 30_000 })

  await showOnly(page, stay)
  await expect.poll(() => shapesDrawn(page)).toBe(stay.length)
  await viewAtRest(page)
  // The camera of the page stands where it stood before the shapes were taken out.
  expect(await cameraPose(page)).toBe(stood)

  await expect(async () => {
    const part = await pictured(page, 'whole', asked, stay[0], { gone: whole.middles[gone] })
    expect(part.size).toEqual(PICTURE)
    // The frame is that of the whole diagram: the sheets and the names of the layers are in both pictures.
    for (const side of ['left', 'top', 'right', 'bottom'] as const) expect(Math.abs(part.box[side] - whole.box[side]), `the ${side} side of what is drawn`).toBeLessThanOrEqual(2)
    for (const id of stay) {
      expect(Math.abs(part.middles[id].x - whole.middles[id].x), `${id}: across`).toBeLessThanOrEqual(1)
      expect(Math.abs(part.middles[id].y - whole.middles[id].y), `${id}: down`).toBeLessThanOrEqual(1)
      expect(part.middles[id].colour, `${id}: the colour at its middle`).toBe(whole.middles[id].colour)
    }
    // The shape that was taken out is not drawn: the stage has it no more, and the picture has another colour where it stood.
    expect(part.middles[gone]).toBeUndefined()
    expect(part.colours.gone, `${gone}: the colour where it stood`).not.toBe(whole.middles[gone].colour)
  }).toPass({ timeout: 30_000 })
  expect(await cameraPose(page)).toBe(stood)

  // A fitted picture of the same shapes closes in on them, as it always did.
  await expect(async () => {
    const fitted = await pictured(page, 'fit', asked, stay[0])
    const moved = Math.max(...stay.map((id) => Math.hypot(fitted.middles[id].x - whole.middles[id].x, fitted.middles[id].y - whole.middles[id].y)))
    expect(moved).toBeGreaterThan(20)
  }).toPass({ timeout: 30_000 })

  await showOnly(page, null)
  await expect.poll(() => shapesDrawn(page)).toBe(all)
})

/** What the readable names say of one picture: each name that is drawn, in the px of the stage, and the picture itself. */
interface NamesPictured {
  /** By the id of its shape: where the name stands by its shape, on how many lines, and its box. */
  names: Record<string, { place: string; lines: number; box: { x: number; y: number; width: number; height: number } }>
  /** The box of every shape that the layout counted, by its id, in the same px. */
  shapes: Record<string, { x: number; y: number; width: number; height: number }>
  /** The size of the stage that those px are of: the picture draws it larger, by as much as lets the stage's width or height fill the picture's. */
  frame: { width: number; height: number }
  /** How many names the layout was asked, and how many drawings of the size of the picture were made. */
  asked: number
  drawings: number
  /** The picture, as a PNG in base64. */
  png: string
}

/**
 * A PNG of the stage by the page's own export with this frame, and what the readable names say of the drawing it
 * is made of: read once that drawing is made, so after both layouts of the names in it. A name counts where its
 * plate is drawn (its strength is over nought). The picture is taken as the page of a server takes it: once the
 * stage has arrived (no text on its way, the names opened), after eight seconds at the most. Two pictures taken
 * one after the other while a text was still arriving differed by a few px on a busy machine.
 */
const namesPictured = (page: Page, framing: string) =>
  page.evaluate(
    async ({ size, framing }) => {
      const { bridge, exportApi } = window.__app
      const scene = bridge.root.scene
      const was = scene.onAfterRender
      const until = Date.now() + 8_000
      for (let quiet = 0; quiet < 2 && Date.now() < until; ) {
        await new Promise((resolve) => setTimeout(resolve, 50))
        quiet = exportApi.stageHasArrived() ? quiet + 1 : 0
      }
      let names: NamesPictured['names'] = {}
      let shapes: NamesPictured['shapes'] = {}
      let asked = 0
      let drawings = 0
      // oxlint-disable-next-line typescript/no-explicit-any
      scene.onAfterRender = (renderer: any, ...rest: unknown[]) => {
        if (renderer.domElement.width === size.width && renderer.domElement.height === size.height) {
          drawings++
          const group = scene.getObjectByName('shape-names')
          names = {}
          asked = group?.userData.small ?? 0
          // oxlint-disable-next-line typescript/no-explicit-any
          shapes = Object.fromEntries((group?.userData.shapes ?? []).map((shape: any) => [shape.id, shape.box]))
          // oxlint-disable-next-line typescript/no-explicit-any
          for (const plate of (group?.children ?? []) as any[]) {
            if (!plate.name.startsWith('name:') || !plate.visible || !plate.userData.box || !(plate.material.uniforms.opacity.value > 0)) continue
            const { box, place, lines } = plate.userData
            names[plate.name.slice(5)] = { place, lines: lines.length, box: { x: box.x, y: box.y, width: box.width, height: box.height } }
          }
        }
        // oxlint-disable-next-line typescript/no-explicit-any
        return (was as any).call(scene, renderer, ...rest)
      }
      let blob: Blob
      try {
        ;({ blob } = await exportApi.exportDiagram('png', { ...size, scale: 1, framing }))
      } finally {
        scene.onAfterRender = was
      }
      const bytes = new Uint8Array(await blob.arrayBuffer())
      let binary = ''
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
      return { names, shapes, frame: { width: bridge.root.size.width, height: bridge.root.size.height }, asked, drawings, png: btoa(binary) }
    },
    { size: PICTURE, framing },
  ) as Promise<NamesPictured>

/** How many px of two pictures differ inside each box, the boxes in the px of a stage of this size. */
const pxDiffer = (page: Page, one: string, two: string, boxes: Array<{ x: number; y: number; width: number; height: number }>, frame: { width: number; height: number }) =>
  page.evaluate(
    async ({ one, two, boxes, frame }) => {
      const read = async (png: string) => {
        const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob())
        const canvas = document.createElement('canvas')
        canvas.width = image.width
        canvas.height = image.height
        const context = canvas.getContext('2d')!
        context.drawImage(image, 0, 0)
        return context.getImageData(0, 0, image.width, image.height)
      }
      const [a, b] = [await read(one), await read(two)]
      const larger = Math.min(a.width / frame.width, a.height / frame.height)
      return boxes.map((box) => {
        let differ = 0
        for (let y = Math.max(0, Math.floor(box.y * larger)); y < Math.min(a.height, Math.ceil((box.y + box.height) * larger)); y++) {
          for (let x = Math.max(0, Math.floor(box.x * larger)); x < Math.min(a.width, Math.ceil((box.x + box.width) * larger)); x++) {
            const at = (y * a.width + x) * 4
            if (a.data[at] !== b.data[at] || a.data[at + 1] !== b.data[at + 1] || a.data[at + 2] !== b.data[at + 2]) differ++
          }
        }
        return differ
      })
    },
    { one, two, boxes, frame },
  ) as Promise<number[]>

/** The readable names of the stage, as it stands: the shapes whose name is drawn, and whether a name still keeps no place (the drawing is still opening). */
const namesOnStage = (page: Page) =>
  page.evaluate(() => {
    const group = window.__app.bridge.root.scene.getObjectByName('shape-names')
    const drawn: string[] = []
    // oxlint-disable-next-line typescript/no-explicit-any
    for (const plate of (group?.children ?? []) as any[]) {
      if (plate.name.startsWith('name:') && plate.visible && plate.material.uniforms.opacity.value > 0) drawn.push(plate.name.slice(5))
    }
    return { drawn: drawn.sort(), opening: group?.userData.fresh !== false }
  }) as Promise<{ drawn: string[]; opening: boolean }>

/** The names have opened: from here on a name keeps its place, on the stage and in a picture of it. */
const namesHaveOpened = (page: Page) => expect.poll(async () => (await namesOnStage(page)).opening, { timeout: 30_000 }).toBe(false)

/** Two boxes meet, or come nearer than `air` px: a shape's own small name lies about it, and it is drawn whole only without readable names. */
const meet = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }, air = 30): boolean =>
  a.x < b.x + b.width + air && b.x < a.x + a.width + air && a.y < b.y + b.height + air && b.y < a.y + a.height + air

/** How many names the layout of the stage is asked: every shape that is on the stage with its name is one. */
const namesAsked = (page: Page) => page.evaluate(() => window.__app.bridge.root.scene.getObjectByName('shape-names')?.userData.small ?? 0) as Promise<number>

/** A picture of these shapes in the frame of the whole has every name of theirs where this picture of the whole has it, and no other name. */
const standsAsInTheWhole = async (page: Page, whole: NamesPictured, shown: string[], history: string): Promise<NamesPictured> => {
  let part!: NamesPictured
  await expect(async () => {
    part = await namesPictured(page, 'whole')
    // As many names are laid out as for the whole, in as many drawings.
    expect(part.asked, `${history}: names the layout was asked`).toBe(whole.asked)
    expect(part.drawings, `${history}: drawings of the picture`).toBe(whole.drawings)
    // No name of a shape that was taken out is drawn.
    expect(Object.keys(part.names).filter((id) => !shown.includes(id)), `${history}: names of shapes that were taken out`).toEqual([])
    for (const id of shown) {
      const [here, there] = [part.names[id], whole.names[id]]
      expect(here !== undefined, `${history}: ${id} wears a readable name`).toBe(there !== undefined)
      if (!here || !there) continue
      expect(here.place, `${history}: ${id}: where its name stands by it`).toBe(there.place)
      expect(here.lines, `${history}: ${id}: the lines of its name`).toBe(there.lines)
      for (const side of ['x', 'y', 'width', 'height'] as const) expect(Math.abs(here.box[side] - there.box[side]), `${history}: ${id}: ${side} of its name`).toBeLessThanOrEqual(1)
    }
  }).toPass({ timeout: 60_000 })
  return part
}

test('in a picture of some shapes in the frame of the whole diagram a readable name beside a small shape stands at the same px as in the picture of the whole, with and without its neighbours, and no name of a shape that was taken out is drawn', async ({ page }) => {
  test.setTimeout(240_000)
  await page.setViewportSize({ width: 1280, height: 720 })
  // The Basic interface: a picture of a plain diagram is drawn in it.
  await openApp(page, 'sample=agent-platform-2027&mode=3d&app=basic')
  // The names of the layers keep off those of the shapes in a picture: with the readable names off they stand elsewhere, and their px are no name of a shape.
  // Off before the names have opened: a name keeps its place from then on, and takes no room that is let go later.
  await page.evaluate(() => window.__app.chooseLayerNames('never'))
  await viewAtRest(page)
  await namesHaveOpened(page)

  // Eight shapes from all over the drawing, and four of those: a name is held with and without its neighbours.
  const { document, eight } = await page.evaluate(() => {
    const { doc } = window.__app.useDoc.getState()
    const eight = Object.keys(doc.nodes)
      .filter((_, at) => at % 3 === 0)
      .slice(0, 8)
    return { document: JSON.parse(JSON.stringify(doc)), eight }
  })
  const four = eight.filter((_, at) => at % 2 === 0)
  const all = Object.keys(document.nodes).length

  // 1. The picture of the whole: some of the eight wear a readable name there and some wear none.
  const whole = await namesPictured(page, 'fit')
  const named = eight.filter((id) => whole.names[id])
  const bare = eight.filter((id) => !whole.names[id])
  expect(named.length, 'shapes of the eight that wear a readable name in the whole').toBeGreaterThan(0)
  expect(bare.length, 'shapes of the eight that wear none in the whole').toBeGreaterThan(0)

  /** Where the whole draws the name of a shape that was taken out, clear of every shape and name that stays, the picture is the picture without readable names. */
  const nothingOfANameLeftOut = async (shown: string[], part: NamesPictured, history: string): Promise<void> => {
    const stays = [...shown.map((id) => part.shapes[id]).filter(Boolean), ...shown.map((id) => part.names[id]?.box).filter(Boolean)]
    const left = Object.entries(whole.names)
      .filter(([id, name]) => !shown.includes(id) && !stays.some((box) => meet(name.box, box)))
      .map(([, name]) => name.box)
    expect(left.length, `${history}: names of the whole that stand clear of what stays`).toBeGreaterThan(0)
    // On a graphics card the edges of lines can differ by a few px from one drawing to the next. Where the two
    // pictures differ, both are taken once more before it is a finding: a name that is drawn is there at every taking.
    let withNames = part.png
    await expect(async () => {
      await page.evaluate(() => window.__app.useUI.getState().setNames(false))
      await expect.poll(async () => (await namesOnStage(page)).drawn.length).toBe(0)
      const without = await namesPictured(page, 'whole')
      const differ = await pxDiffer(page, withNames, without.png, left, part.frame)
      // And the check is no check of nothing: the whole has px of its own there.
      expect(Math.max(...(await pxDiffer(page, whole.png, without.png, left, part.frame))), `${history}: px of those names in the whole`).toBeGreaterThan(0)
      await page.evaluate(() => window.__app.useUI.getState().setNames(true))
      if (differ.some((px) => px > 0)) withNames = (await namesPictured(page, 'whole')).png
      expect(differ, `${history}: px of a name that was taken out`).toEqual(left.map(() => 0))
    }).toPass({ timeout: 90_000 })
  }

  // History A: the page has rested among everything, then the set is laid.
  await showOnly(page, eight)
  await expect.poll(() => shapesDrawn(page)).toBe(eight.length)
  await viewAtRest(page)
  await standsAsInTheWhole(page, whole, eight, 'eight, after a rest among everything')
  // 3. With four of the eight: a name stands at the same px with and without its neighbours.
  await showOnly(page, four)
  await expect.poll(() => shapesDrawn(page)).toBe(four.length)
  await viewAtRest(page)
  const partOfFour = await standsAsInTheWhole(page, whole, four, 'four, after a rest among everything')

  // 5. A fitted picture of the same shapes lays its names among the few: a name stands elsewhere, or one comes or goes.
  await expect(async () => {
    const fitted = await namesPictured(page, 'fit')
    expect(fitted.asked).toBe(four.length)
    expect(four.some((id) => fitted.names[id]?.place !== whole.names[id]?.place || fitted.names[id]?.lines !== whole.names[id]?.lines)).toBe(true)
  }).toPass({ timeout: 60_000 })

  // 6. After the pictures, the set still on: the stage draws the names of its own shapes alone, and they stand still.
  await viewAtRest(page)
  let stood: string[] = []
  await expect
    .poll(async () => {
      const before = stood
      stood = (await namesOnStage(page)).drawn
      return stood.length > 0 && stood.join() === before.join()
    })
    .toBe(true)
  expect(stood.filter((id) => !four.includes(id))).toEqual([])

  // 4. Not a px of a name that was taken out.
  await nothingOfANameLeftOut(four, partOfFour, 'four, after a rest among everything')

  // History B, as a page that makes one picture goes: the document is laid anew and the set at once, before any rest among everything.
  await page.evaluate(
    ({ document, eight }) => {
      window.__app.useDoc.getState().setDocument(document)
      window.__app.useUI.getState().showOnly(eight)
    },
    { document, eight },
  )
  await expect.poll(() => shapesDrawn(page)).toBe(eight.length)
  await viewAtRest(page)
  await namesHaveOpened(page)
  const partOfEight = await standsAsInTheWhole(page, whole, eight, 'eight, with no rest among everything')
  await showOnly(page, four)
  await expect.poll(() => shapesDrawn(page)).toBe(four.length)
  await viewAtRest(page)
  await standsAsInTheWhole(page, whole, four, 'four, with no rest among everything')
  await showOnly(page, eight)
  await expect.poll(() => shapesDrawn(page)).toBe(eight.length)
  await viewAtRest(page)
  await nothingOfANameLeftOut(eight, partOfEight, 'eight, with no rest among everything')

  await showOnly(page, null)
  await expect.poll(() => shapesDrawn(page)).toBe(all)
})

/** The examples that are built up shape by shape, each with the example that its second page opens on first. */
const BUILT_UP = [
  { sample: 'agent-platform-2027', other: 'ai-software-factory' },
  { sample: 'ai-software-factory', other: 'agent-platform-2027' },
]

test('at every step of a diagram built up in pictures of some shapes in the frame of the whole diagram no readable name stands elsewhere than in the picture of the whole, also on a page that never rested among everything', async ({ page, context }) => {
  test.setTimeout(480_000)
  await page.setViewportSize({ width: 1280, height: 720 })
  for (const { sample, other } of BUILT_UP) {
    // The Basic interface: a picture of a plain diagram is drawn in it.
    await openApp(page, `sample=${sample}&mode=3d&app=basic`)
    await viewAtRest(page)
    await namesHaveOpened(page)
    const document = await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.useDoc.getState().doc)))
    const shapes = Object.keys(document.nodes)
    // The diagram is built up in the order of its file: a quarter, a half and three quarters of its shapes.
    const steps = [0.25, 0.5, 0.75].map((part) => shapes.slice(0, Math.round(shapes.length * part)))

    // 1. The picture of the whole wears readable names: the steps are held against something.
    const whole = await namesPictured(page, 'fit')
    expect(Object.keys(whole.names).length, `${sample}: readable names in the picture of the whole`).toBeGreaterThan(shapes.length / 2)
    for (const shown of steps) expect(shown.filter((id) => whole.names[id]).length, `${sample}: readable names of the first ${shown.length} shapes in the whole`).toBeGreaterThan(0)

    // 2. Each step, on the page that has rested among everything.
    for (const shown of steps) {
      await showOnly(page, shown)
      await expect.poll(() => shapesDrawn(page)).toBe(shown.length)
      await viewAtRest(page)
      await standsAsInTheWhole(page, whole, shown, `${sample}: ${shown.length} of ${shapes.length} shapes, after a rest among everything`)
    }

    // 3. The same steps on a second page, which opens on another example and never rests among this one.
    const second = await context.newPage()
    await second.setViewportSize({ width: 1280, height: 720 })
    await openApp(second, `sample=${other}&mode=3d&app=basic`)
    await second.evaluate((document) => window.__app.useDoc.getState().setDocument(document), document)
    // Every shape has been on the stage with its name: the layout is asked as many names as the whole was.
    await expect.poll(() => namesAsked(second), { timeout: 30_000 }).toBe(whole.asked)
    for (const shown of steps) {
      await showOnly(second, shown)
      await expect.poll(() => shapesDrawn(second)).toBe(shown.length)
      const part = await standsAsInTheWhole(second, whole, shown, `${sample}: ${shown.length} of ${shapes.length} shapes, with no rest among everything`)
      // The frame is that of the first page: every shape that the layout counted stands where the whole has it.
      expect(Object.keys(part.shapes).sort(), `${sample}: the shapes that the layout counted`).toEqual(Object.keys(whole.shapes).sort())
      for (const [id, box] of Object.entries(part.shapes)) {
        for (const side of ['x', 'y', 'width', 'height'] as const) expect(Math.abs(box[side] - whole.shapes[id][side]), `${sample}: ${id}: ${side} of its box`).toBeLessThanOrEqual(1)
      }
    }
    await second.close()
    await showOnly(page, null)
    await expect.poll(() => shapesDrawn(page)).toBe(shapes.length)
  }
})
