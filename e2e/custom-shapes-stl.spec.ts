import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { drag, handle, openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/**
 * A 3D model file of a person's own becomes a shape that STANDS: a binary STL chosen with Insert, From a file,
 * Any file… is read, made coarser where it is heavy, and is then a shape like any other: selected, sized by a
 * corner, duplicated, undone, and still standing after the page was loaded anew. The files are made here (a
 * sphere of so many triangles, a head that claims more than it holds); everything after the chooser is real keys
 * and a real pointer, at 1280 x 720. With no server, as these cases run by themselves, the model is kept inside
 * the drawing; against the app's own server it is uploaded to the workspace's store, and the sentence says so.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/**
 * A binary STL of a sphere: 2 x `around` x (`bands` - 1) triangles, 50 bytes each after 84 of head, Z up as a
 * printer's file is. `inwards`: every triangle is wound the other way round, as some writers leave them.
 */
function sphereStl(bands: number, around: number, radius = 20, inwards = false): Buffer {
  const count = 2 * around * (bands - 1)
  const file = Buffer.alloc(84 + 50 * count)
  file.write('made by a browser case', 0, 'latin1')
  file.writeUInt32LE(count, 80)
  const corner = (band: number, step: number): [number, number, number] => {
    const down = (Math.PI * band) / bands
    const turn = (2 * Math.PI * step) / around
    return [radius * Math.sin(down) * Math.cos(turn), radius * Math.sin(down) * Math.sin(turn), radius * Math.cos(down)]
  }
  let at = 84
  const triangle = (...corners: Array<[number, number, number]>): void => {
    // The normal is left empty, as many writers leave it: a reader reckons its own.
    at += 12
    for (const [x, y, z] of inwards ? [corners[0], corners[2], corners[1]] : corners) {
      file.writeFloatLE(x, at)
      file.writeFloatLE(y, at + 4)
      file.writeFloatLE(z, at + 8)
      at += 12
    }
    at += 2
  }
  for (let band = 0; band < bands; band++) {
    for (let step = 0; step < around; step++) {
      const [a, b, c, d] = [corner(band, step), corner(band + 1, step), corner(band + 1, step + 1), corner(band, step + 1)]
      if (band > 0) triangle(a, b, d)
      if (band < bands - 1) triangle(b, c, d)
    }
  }
  return file
}

/** 134 bytes that say they hold 30,000,000 triangles: a head, a count, and one triangle. */
function hostileStl(): Buffer {
  const file = Buffer.alloc(134)
  file.writeUInt32LE(30_000_000, 80)
  return file
}

/** The same model as a text STL, as a slicer writes one: the corners of a binary file, in words. */
function asTextStl(binary: Buffer): Buffer {
  const lines = ['solid ball']
  for (let triangle = 0; triangle < binary.readUInt32LE(80); triangle++) {
    lines.push(' facet normal 0 0 0', '  outer loop')
    for (let corner = 0; corner < 3; corner++) {
      const at = 84 + 50 * triangle + 12 + 12 * corner
      lines.push(`   vertex ${binary.readFloatLE(at)} ${binary.readFloatLE(at + 4)} ${binary.readFloatLE(at + 8)}`)
    }
    lines.push('  endloop', ' endfacet')
  }
  return Buffer.from(`${lines.join('\n')}\nendsolid ball\n`, 'latin1')
}

interface Stood {
  id: string
  kind: string
  label: string
  file?: string
  width: number
  depth: number
  height: number
}

const shapes = (page: Page): Promise<Stood[]> =>
  page.evaluate(() => {
    const { nodes } = (window.__arch3d.useDoc.getState() as { doc: { nodes: Record<string, { id: string; kind: string; label: string; file?: string; size: { width: number; depth: number; height: number } }> } }).doc
    return Object.values(nodes).map((node) => ({ id: node.id, kind: node.kind, label: node.label, file: node.file, ...node.size }))
  })

const selected = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window.__arch3d.useUI.getState() as unknown as { selection: { nodeIds: string[] } }).selection.nodeIds)

/** Every sentence the app has said since `listen`, in the order it said them: one that is taken away again is still in the list. */
const saidSoFar = (page: Page): Promise<string[]> => page.evaluate(() => (window as unknown as { saidSoFar: string[] }).saidSoFar)

/** Begins to keep what the app says from now on: what is up already was said before. */
async function listen(page: Page): Promise<void> {
  await page.evaluate(() => {
    type Said = { toasts: Array<{ message: string }> }
    const heard: string[] = ((window as unknown as { saidSoFar: string[] }).saidSoFar = [])
    const before = new Set((window.__arch3d.useUI.getState() as unknown as Said).toasts.map((toast) => toast.message))
    window.__arch3d.useUI.subscribe((state: Said) => {
      for (const { message } of state.toasts) if (!before.has(message) && !heard.includes(message)) heard.push(message)
    })
  })
}

/** Chooses a file with Insert, From a file, Any file…, as a person does with the keys. */
async function choose(page: Page, name: string, buffer: Buffer): Promise<void> {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.evaluate(() => window.__arch3d.runCommand('insert.file'))])
  await chooser.setFiles([{ name, mimeType: 'model/stl', buffer }])
}

/** What is drawn of a shape's body: the box of its solid where it stands, and the picture that lies on its base where it lies. */
const drawn = (page: Page, id: string): Promise<{ solid: { width: number; height: number; bottom: number; triangles: number } | null; picture: { width: number; along: number } | null }> =>
  page.evaluate((nodeId) => {
    type Drawn = {
      material?: { map?: unknown }
      geometry?: { type: string; getAttribute(name: string): { count: number } | undefined; boundingBox: { min: { x: number; y: number }; max: { x: number; y: number } } | null; computeBoundingBox(): void }
      scale: { x: number; y: number }
    }
    let solid = null
    let picture = null
    window.__arch3d.bridge.root!.scene.getObjectByName(`node:${nodeId}`)?.traverse((object: unknown) => {
      const mesh = object as Drawn
      if (mesh.material?.map && mesh.geometry?.type === 'PlaneGeometry') picture = { width: mesh.scale.x, along: mesh.scale.y }
      // The solid is the one mesh of the shape that holds a colour and a normal for each of its many corners: the marks of a selection hold a few.
      const colours = mesh.geometry?.getAttribute('color')
      if (!mesh.geometry || !colours || !mesh.geometry.getAttribute('normal') || colours.count < 100) return
      mesh.geometry.computeBoundingBox()
      const { min, max } = mesh.geometry.boundingBox!
      solid = { width: (max.x - min.x) * mesh.scale.x, height: (max.y - min.y) * mesh.scale.x, bottom: min.y * mesh.scale.x, triangles: colours.count / 3 }
    })
    return { solid, picture }
  }, id)

/** Where a point above the middle of a shape's base is on the page. */
const above = (page: Page, id: string, up: number): Promise<{ x: number; y: number }> =>
  page.evaluate(
    ({ nodeId, up }) => {
      const { useDoc, bridge } = window.__arch3d
      const node = useDoc.getState().doc.nodes[nodeId] as { position: { x: number; z: number } }
      const camera = bridge.root!.camera
      camera.updateMatrixWorld()
      const rect = bridge.root!.gl.domElement.getBoundingClientRect()
      const v = camera.position.clone().set(node.position.x, up, node.position.z).project(camera)
      return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
    },
    { nodeId: id, up },
  )

/** The colours of a small square of the page around a point, as one list of numbers. */
async function pixelsAt(page: Page, at: { x: number; y: number }): Promise<number[]> {
  const shot = await page.screenshot({ clip: { x: Math.round(at.x) - 4, y: Math.round(at.y) - 4, width: 8, height: 8 } })
  return page.evaluate(async (base64) => {
    const image = new Image()
    image.src = `data:image/png;base64,${base64}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 8
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    return Array.from(context.getImageData(0, 0, 8, 8).data)
  }, shot.toString('base64'))
}

const view = (page: Page, mode: '2d' | '3d'): Promise<unknown> => page.evaluate((to) => window.__arch3d.runCommand(`view.${to}`), mode)

for (const app of ['factory', 'basic'] as const) {
  test(`a binary STL of 150,000 triangles becomes a shape that stands, in ${app === 'factory' ? 'AI factory' : 'Basic'}: read, made coarser, pressed, sized, duplicated, undone, and standing after a reload`, async ({ page }) => {
    test.setTimeout(120_000)
    const errors = await openApp(page, `mode=2d&app=${app}`)
    await page.evaluate(() => window.__arch3d.runCommand('file.new'))
    await expect.poll(async () => (await shapes(page)).length).toBe(0)
    await listen(page)

    // THE DROP'S ROAD, BY THE KEYS: it says at once that it reads, then what it made, with both counts.
    await choose(page, 'ball.stl', sphereStl(251, 300))
    await expect.poll(async () => (await shapes(page)).length, { timeout: 30_000 }).toBe(1)
    const [ball] = await shapes(page)
    expect(ball).toMatchObject({ kind: 'art', label: 'Ball' })
    expect(ball.file).toBeDefined()
    expect(await selected(page)).toEqual([ball.id])
    const kept = await page.evaluate((file) => {
      const entry = (window.__arch3d.useDoc.getState() as { doc: { files: Record<string, { name: string; bytes: number; data?: string; solid: { triangles: number } }> } }).doc.files[file]
      return { name: entry.name, bytes: entry.bytes, triangles: entry.solid.triangles, inside: entry.data !== undefined }
    }, ball.file!)
    expect(kept.name).toBe('ball.stl.solid')
    expect(kept.triangles).toBeLessThanOrEqual(100_000)
    expect(kept.bytes).toBe(32 + 18 * kept.triangles)
    await expect.poll(() => saidSoFar(page)).toEqual([
      'Reading “ball.stl”…',
      `“ball.stl” was added as the 3D model “Ball”, and a small form of it ${kept.inside ? 'is kept inside this drawing' : 'was uploaded to the Superglass server'}. It has 150,000 triangles: Superglass draws it with ${kept.triangles.toLocaleString('en-US')}.`,
    ])

    // THE FLAT VIEW: its picture lies on its base, as wide as the base; nothing of the solid is drawn from above.
    await expect.poll(async () => (await drawn(page, ball.id)).picture, { timeout: 15_000 }).not.toBeNull()
    const flat = await drawn(page, ball.id)
    expect(flat.solid).toBeNull()
    expect(flat.picture!.width).toBeCloseTo(ball.width, 0)

    // IN 3D IT STANDS: the solid is as tall as the shape says, on the base, and is seen where the plate alone would not be.
    await view(page, '3d')
    await expect.poll(async () => (await drawn(page, ball.id)).solid).not.toBeNull()
    const stood = (await drawn(page, ball.id)).solid!
    expect(stood.triangles).toBe(kept.triangles)
    expect(stood.height).toBeGreaterThan(ball.height - 2)
    expect(stood.height).toBeLessThanOrEqual(ball.height + 0.5)
    expect(stood.bottom).toBeCloseTo(0, 1)
    await page.keyboard.press('Escape')
    await viewAtRest(page)
    const body = await above(page, ball.id, ball.height * 0.6)
    const withModel = await pixelsAt(page, body)
    // A press on the model selects it.
    await page.mouse.click(body.x, body.y)
    await expect.poll(() => selected(page)).toEqual([ball.id])

    // A CORNER keeps its proportions: a sphere stays as wide as deep as tall.
    await view(page, '2d')
    await expect.poll(() => handle(page, 'resize:se')).not.toBeNull()
    // The handle is read where the view has come to rest: on its way back to the flat view it moves under the pointer.
    await viewAtRest(page)
    const corner = (await handle(page, 'resize:se'))!
    await drag(page, corner, { x: corner.x + 60, y: corner.y + 60 })
    const [grown] = await shapes(page)
    expect(grown.width).toBeGreaterThan(ball.width + 10)
    expect(grown.depth).toBe(grown.width)
    expect(grown.height).toBe(grown.width)

    // DUPLICATE: a second shape of the same file; UNDO TWICE: the copy goes, then the size.
    await page.keyboard.press('ControlOrMeta+d')
    await expect.poll(async () => (await shapes(page)).map((shape) => `${shape.kind} ${shape.file}`)).toEqual([`art ${ball.file}`, `art ${ball.file}`])
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(async () => (await shapes(page)).length).toBe(1)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(async () => (await shapes(page))[0].width).toBe(ball.width)

    // THE PAGE LOADED ANEW: it is still a model shape, and it still stands.
    await page.waitForTimeout(1500)
    await page.reload()
    await page.waitForFunction(() => !!window.__arch3d?.bridge?.root)
    await expect.poll(async () => (await shapes(page)).map((shape) => `${shape.kind} ${shape.label} ${shape.file}`)).toEqual([`art Ball ${ball.file}`])
    await view(page, '3d')
    await expect.poll(async () => (await drawn(page, ball.id)).solid?.triangles, { timeout: 20_000 }).toBe(kept.triangles)

    // WITHOUT THE MODEL the same place of the page shows something else: it was the model that was seen there.
    await page.keyboard.press('Escape')
    await page.evaluate((id) => window.__arch3d.useDoc.getState().removeNodes([id]), ball.id)
    await page.waitForTimeout(900)
    const withoutModel = await pixelsAt(page, body)
    expect(withoutModel).not.toEqual(withModel)
    expect(errors).toEqual([])
  })
}

for (const app of ['factory', 'basic'] as const) {
  test(`a model that is copied and pasted is a second model that stands, in ${app === 'factory' ? 'AI factory' : 'Basic'}: Cmd+C and Cmd+V, Undo, then cut and paste`, async ({ page }) => {
    test.setTimeout(90_000)
    const errors = await openApp(page, `mode=2d&app=${app}`)
    await page.evaluate(() => window.__arch3d.runCommand('file.new'))
    await expect.poll(async () => (await shapes(page)).length).toBe(0)
    await choose(page, 'ball.stl', sphereStl(24, 36))
    await expect.poll(async () => (await shapes(page)).length, { timeout: 30_000 }).toBe(1)
    const [ball] = await shapes(page)
    const triangles = await page.evaluate((file) => (window.__arch3d.useDoc.getState() as { doc: { files: Record<string, { solid: { triangles: number } }> } }).doc.files[file].solid.triangles, ball.file!)
    const standing = (id: string): Promise<number | undefined> => drawn(page, id).then((body) => body.solid?.triangles)

    // COPY AND PASTE, BY THE KEYS: a second shape of the same file and the same size, selected.
    await page.keyboard.press('ControlOrMeta+c')
    await page.keyboard.press('ControlOrMeta+v')
    await expect.poll(async () => (await shapes(page)).map((shape) => `${shape.kind} ${shape.label} ${shape.file}`)).toEqual([`art Ball ${ball.file}`, `art Ball ${ball.file}`])
    const copy = (await shapes(page)).find((shape) => shape.id !== ball.id)!
    expect(await selected(page)).toEqual([copy.id])
    expect([copy.width, copy.depth, copy.height]).toEqual([ball.width, ball.depth, ball.height])

    // IN 3D BOTH STAND, each with every triangle of the model.
    await view(page, '3d')
    await expect.poll(() => standing(ball.id)).toBe(triangles)
    await expect.poll(() => standing(copy.id)).toBe(triangles)

    // UNDO takes the copy away. CUT AND PASTE: the model is gone, and comes back as a model that stands.
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(async () => (await shapes(page)).map((shape) => shape.id)).toEqual([ball.id])
    await page.keyboard.press('Escape')
    await viewAtRest(page)
    const body = await above(page, ball.id, ball.height * 0.6)
    await page.mouse.click(body.x, body.y)
    await expect.poll(() => selected(page)).toEqual([ball.id])
    await page.keyboard.press('ControlOrMeta+x')
    await expect.poll(async () => (await shapes(page)).length).toBe(0)
    await page.keyboard.press('ControlOrMeta+v')
    await expect.poll(async () => (await shapes(page)).map((shape) => `${shape.kind} ${shape.label} ${shape.file}`)).toEqual([`art Ball ${ball.file}`])
    const [back] = await shapes(page)
    await expect.poll(() => standing(back.id)).toBe(triangles)
    expect(errors).toEqual([])
  })
}

test('a model that is changed into a box names no file any more, and is the model again, standing, after Undo', async ({ page }) => {
  test.setTimeout(90_000)
  const errors = await openApp(page, 'mode=2d')
  await page.evaluate(() => window.__arch3d.runCommand('file.new'))
  await expect.poll(async () => (await shapes(page)).length).toBe(0)
  await choose(page, 'ball.stl', sphereStl(24, 36))
  await expect.poll(async () => (await shapes(page)).length, { timeout: 30_000 }).toBe(1)
  const [ball] = await shapes(page)
  const said = (): Promise<string[]> => shapes(page).then((all) => all.map((shape) => `${shape.kind} ${shape.label} ${shape.file}`))

  // CHANGE SHAPE TO A BOX: it is a box of that name, no card of the form the model is kept in.
  await page.evaluate(() => window.__arch3d.runCommand('style.shape.box'))
  await expect.poll(said).toEqual(['box Ball undefined'])
  // UNDO: the model again, and in 3D it stands.
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(said).toEqual([`art Ball ${ball.file}`])
  await view(page, '3d')
  await expect.poll(async () => (await drawn(page, ball.id)).solid).not.toBeNull()
  expect(errors).toEqual([])
})

test('a model whose triangles are wound inwards is lit like the same model wound outwards, standing in 3D and lying in the flat view', async ({ page }) => {
  test.setTimeout(120_000)
  const errors = await openApp(page, 'mode=2d')
  /** The mean red, green and blue of a small square of the page around a point. */
  const colourAt = async (at: { x: number; y: number }): Promise<number[]> => {
    const pixels = await pixelsAt(page, at)
    return [0, 1, 2].map((channel) => Math.round(pixels.filter((_, index) => index % 4 === channel).reduce((sum, value) => sum + value, 0) / (pixels.length / 4)))
  }
  /** The colour of a place on the model's picture in the flat view, and of the same model's body standing in 3D, with nothing said over them. */
  const seen = async (wound: boolean): Promise<{ lying: number[]; standing: number[] }> => {
    await page.evaluate(() => window.__arch3d.runCommand('file.new'))
    await expect.poll(async () => (await shapes(page)).length).toBe(0)
    await choose(page, 'ball.stl', sphereStl(24, 36, 20, wound))
    await expect.poll(async () => (await shapes(page)).length, { timeout: 30_000 }).toBe(1)
    const [ball] = await shapes(page)
    await expect.poll(async () => (await drawn(page, ball.id)).picture, { timeout: 15_000 }).not.toBeNull()
    await page.keyboard.press('Escape')
    await page.evaluate(() => {
      const ui = window.__arch3d.useUI.getState() as unknown as { toasts: Array<{ id: string }>; dismissToast(id: string): void }
      for (const { id } of ui.toasts) ui.dismissToast(id)
    })
    await viewAtRest(page)
    const lying = await colourAt(await above(page, ball.id, 0))
    await view(page, '3d')
    await expect.poll(async () => (await drawn(page, ball.id)).solid).not.toBeNull()
    await viewAtRest(page)
    const standing = await colourAt(await above(page, ball.id, ball.height * 0.6))
    await view(page, '2d')
    return { lying, standing }
  }
  const outwards = await seen(false)
  const inwards = await seen(true)
  // The same colour, but for what two frames of one scene may differ by.
  for (const view of ['standing', 'lying'] as const) {
    for (const channel of [0, 1, 2]) expect(Math.abs(inwards[view][channel] - outwards[view][channel]), `${view}: ${inwards[view]} wound inwards, ${outwards[view]} outwards`).toBeLessThanOrEqual(8)
  }
  expect(errors).toEqual([])
})

test('a text STL becomes a shape that stands, and is the same model as the binary file of the same corners', async ({ page }) => {
  test.setTimeout(90_000)
  const errors = await openApp(page, 'mode=2d')
  await page.evaluate(() => window.__arch3d.runCommand('file.new'))
  await expect.poll(async () => (await shapes(page)).length).toBe(0)
  await listen(page)
  const binary = sphereStl(24, 36)
  await choose(page, 'ball.stl', asTextStl(binary))
  await expect.poll(async () => (await shapes(page)).length, { timeout: 30_000 }).toBe(1)
  const [written] = await shapes(page)
  expect(written).toMatchObject({ kind: 'art', label: 'Ball' })
  const kept = await page.evaluate((file) => {
    const entry = (window.__arch3d.useDoc.getState() as { doc: { files: Record<string, { data?: string; solid: { triangles: number } }> } }).doc.files[file]
    return { triangles: entry.solid.triangles, inside: entry.data !== undefined }
  }, written.file!)
  expect(kept.triangles).toBe(2 * 36 * 23)
  await expect.poll(() => saidSoFar(page)).toEqual(['Reading “ball.stl”…', `“ball.stl” was added as the 3D model “Ball”, and a small form of it ${kept.inside ? 'is kept inside this drawing' : 'was uploaded to the Superglass server'}.`])

  // THE BINARY FILE OF THE SAME CORNERS gives the same stored form: its shape names the same file.
  await choose(page, 'binary.stl', binary)
  await expect.poll(async () => (await shapes(page)).length, { timeout: 30_000 }).toBe(2)
  const other = (await shapes(page)).find((shape) => shape.id !== written.id)!
  expect(other.file).toBe(written.file)

  // IN 3D IT STANDS, with every triangle.
  await view(page, '3d')
  await expect.poll(async () => (await drawn(page, written.id)).solid?.triangles).toBe(kept.triangles)
  expect(errors).toEqual([])
})

test('a file of 134 bytes that claims 30,000,000 triangles is told why it is no model and kept as a file, and a press on a shape still selects it', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await listen(page)
  const before = (await shapes(page)).map((shape) => shape.id)
  await choose(page, 'hostile.stl', hostileStl())
  await expect.poll(async () => (await shapes(page)).length).toBe(before.length + 1)
  const card = (await shapes(page)).find((shape) => !before.includes(shape.id))!
  expect(card).toMatchObject({ kind: 'image', label: 'Hostile' })
  const inside = await page.evaluate((file) => (window.__arch3d.useDoc.getState() as { doc: { files: Record<string, { data?: string }> } }).doc.files[file].data !== undefined, card.file!)
  await expect.poll(() => saidSoFar(page)).toEqual([
    'Reading “hostile.stl”…',
    `“hostile.stl” was added as the file “Hostile”${inside ? ', kept inside this drawing' : ' and uploaded to the Superglass server'}. It could not be read as a 3D model (it ends in the middle of a triangle): it is kept as a file.`,
  ])
  // The page still answers: a press on another shape selects it. (That no work is done for such a file is held by the reader's own cases, which count it.)
  const other = await shapeOnPage(page, before[0])
  await page.mouse.click(other.x, other.y)
  await expect.poll(() => selected(page)).toEqual([before[0]])
  expect(errors).toEqual([])
})
