import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * An OBJ file of a person's own becomes a shape that STANDS, in the colours of the `.mtl` file that was chosen
 * with it: the two files are ONE shape. Chosen alone, the OBJ stands in the shape's one colour and the sentence
 * names the file its colours are in. The files are made here: a slab of two halves, each of a material of its
 * own. Everything after the chooser is the real page, at 1280 x 720. With no server, as these cases run by
 * themselves, the model is kept inside the drawing; against the app's own server its small form is uploaded, and
 * the sentence says so.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** A box from `left` to `right`, 1 tall and 2 deep, as eight vertices and six faces whose corners are counted from the end. */
const box = (left: number, right: number): string[] => [
  ...[0, 2].flatMap((z) => [`v ${left} 0 ${z}`, `v ${right} 0 ${z}`, `v ${right} 1 ${z}`, `v ${left} 1 ${z}`]),
  'f -8 -5 -6 -7',
  'f -4 -3 -2 -1',
  'f -8 -7 -3 -4',
  'f -5 -1 -2 -6',
  'f -8 -4 -1 -5',
  'f -7 -6 -2 -3',
]

/** An OBJ of a slab 4 wide: its left half of the material `left`, its right half of `right`, in the file of materials it names. */
const slabObj = (materials: string): Buffer => Buffer.from(['# made by a browser case', `mtllib ${materials}`, 'o Slab', 'usemtl left', ...box(0, 2), 'usemtl right', ...box(2, 4), ''].join('\n'))

/** The file of the slab's materials: the left one red, the right one blue, and a picture that is never looked for. */
const SLAB_MTL = Buffer.from('newmtl left\nKd 1 0 0\nmap_Kd skin.png\n\nnewmtl right\nKd 0 0 1\n')

interface Stood {
  id: string
  kind: string
  label: string
  file?: string
}

const shapes = (page: Page): Promise<Stood[]> =>
  page.evaluate(() => {
    const { nodes } = (window.__arch3d.useDoc.getState() as { doc: { nodes: Record<string, { id: string; kind: string; label: string; file?: string }> } }).doc
    return Object.values(nodes).map((node) => ({ id: node.id, kind: node.kind, label: node.label, file: node.file }))
  })

/** What the drawing keeps of a model: its triangles, and whether it has no colours of its own. */
const keptOf = (page: Page, file: string): Promise<{ name: string; triangles: number; plain: boolean }> =>
  page.evaluate((hash) => {
    const entry = (window.__arch3d.useDoc.getState() as { doc: { files: Record<string, { name: string; solid: { triangles: number; plain?: boolean } }> } }).doc.files[hash]
    return { name: entry.name, triangles: entry.solid.triangles, plain: entry.solid.plain === true }
  }, file)

/** How the sentence says where a model's small form went: into the drawing where no server stands, else to the app's server. */
const wentTo = (page: Page, file: string): Promise<string> =>
  page.evaluate(
    (hash) => ((window.__arch3d.useDoc.getState() as { doc: { files: Record<string, { data?: string }> } }).doc.files[hash].data !== undefined ? 'is kept inside this drawing' : 'was uploaded to the Superglass server'),
    file,
  )

/** Begins to keep what the app says from now on, and answers with what it has said since, in order: what is up already was said before. */
async function listen(page: Page): Promise<() => Promise<string[]>> {
  await page.evaluate(() => {
    type Said = { toasts: Array<{ message: string }> }
    const heard: string[] = ((window as unknown as { saidSoFar: string[] }).saidSoFar = [])
    const before = new Set((window.__arch3d.useUI.getState() as unknown as Said).toasts.map((toast) => toast.message))
    window.__arch3d.useUI.subscribe((state: Said) => {
      for (const { message } of state.toasts) if (!before.has(message) && !heard.includes(message)) heard.push(message)
    })
  })
  return () => page.evaluate(() => (window as unknown as { saidSoFar: string[] }).saidSoFar)
}

/** Chooses files together with Insert, From a file, Any file…, as a person does. */
async function choose(page: Page, files: Array<{ name: string; buffer: Buffer }>): Promise<void> {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.evaluate(() => window.__arch3d.runCommand('insert.file'))])
  await chooser.setFiles(files.map((file) => ({ ...file, mimeType: '' })))
}

/** How wide and how tall the model's body stands in 3D, in the drawing's own units; null while it is not drawn. */
const bodyOf = (page: Page, id: string): Promise<{ width: number; height: number } | null> =>
  page.evaluate((nodeId) => {
    type Drawn = { geometry?: { getAttribute(name: string): { count: number } | undefined; boundingBox: { min: { x: number; y: number }; max: { x: number; y: number } } | null; computeBoundingBox(): void }; scale: { x: number } }
    let body = null
    window.__arch3d.bridge.root!.scene.getObjectByName(`node:${nodeId}`)?.traverse((object: unknown) => {
      const mesh = object as Drawn
      const colours = mesh.geometry?.getAttribute('color')
      // The body is the one mesh of the shape with a colour and a normal at each of its many corners.
      if (!mesh.geometry || !colours || !mesh.geometry.getAttribute('normal') || colours.count < 36) return
      mesh.geometry.computeBoundingBox()
      const { min, max } = mesh.geometry.boundingBox!
      body = { width: (max.x - min.x) * mesh.scale.x, height: (max.y - min.y) * mesh.scale.x }
    })
    return body
  }, id)

/** The mean red, green and blue of a small square of the page where a point of the drawing is seen: `across` from the middle of a shape's base, `up` above it. */
async function colourAt(page: Page, id: string, across: number, up: number): Promise<number[]> {
  const at = await page.evaluate(
    ({ nodeId, across, up }) => {
      const { useDoc, bridge } = window.__arch3d
      const node = useDoc.getState().doc.nodes[nodeId] as { position: { x: number; z: number } }
      const camera = bridge.root!.camera
      camera.updateMatrixWorld()
      const rect = bridge.root!.gl.domElement.getBoundingClientRect()
      const seen = camera.position.clone().set(node.position.x + across, up, node.position.z).project(camera)
      return { x: rect.left + ((seen.x + 1) / 2) * rect.width, y: rect.top + ((1 - seen.y) / 2) * rect.height }
    },
    { nodeId: id, across, up },
  )
  const shot = await page.screenshot({ clip: { x: Math.round(at.x) - 4, y: Math.round(at.y) - 4, width: 8, height: 8 } })
  const pixels = await page.evaluate(async (base64) => {
    const image = new Image()
    image.src = `data:image/png;base64,${base64}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 8
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    return Array.from(context.getImageData(0, 0, 8, 8).data)
  }, shot.toString('base64'))
  return [0, 1, 2].map((channel) => Math.round(pixels.filter((_, index) => index % 4 === channel).reduce((sum, value) => sum + value, 0) / (pixels.length / 4)))
}

/** A new drawing in the flat view, and what the app says from here on. */
async function begin(page: Page): Promise<{ errors: string[]; said: () => Promise<string[]> }> {
  const errors = await openApp(page, 'mode=2d')
  await page.evaluate(() => window.__arch3d.runCommand('file.new'))
  await expect.poll(async () => (await shapes(page)).length).toBe(0)
  return { errors, said: await listen(page) }
}

/** The colours of the top of the slab's left half and of its right half, as it stands in 3D with nothing selected. */
async function halves(page: Page, id: string): Promise<{ left: number[]; right: number[] }> {
  await page.evaluate(() => window.__arch3d.runCommand('view.3d'))
  await expect.poll(() => bodyOf(page, id), { timeout: 15_000 }).not.toBeNull()
  const body = (await bodyOf(page, id))!
  await page.keyboard.press('Escape')
  await viewAtRest(page)
  return { left: await colourAt(page, id, -body.width / 4, body.height), right: await colourAt(page, id, body.width / 4, body.height) }
}

test('an OBJ and its MTL chosen together become one shape that stands in the two colours of its materials', async ({ page }) => {
  test.setTimeout(120_000)
  const { errors, said } = await begin(page)
  await choose(page, [
    { name: 'slab.mtl', buffer: SLAB_MTL },
    { name: 'slab.obj', buffer: slabObj('slab.mtl') },
  ])
  await expect.poll(async () => (await said()).length, { timeout: 30_000 }).toBe(2)
  // ONE SHAPE: the model. The file of its materials made none.
  const all = await shapes(page)
  expect(all).toHaveLength(1)
  expect(all[0]).toMatchObject({ kind: 'art', label: 'Slab' })
  expect(await keptOf(page, all[0].file!)).toEqual({ name: 'slab.obj.solid', triangles: 24, plain: false })
  expect(await said()).toEqual(['Reading “slab.obj”…', `“slab.obj” was added as the 3D model “Slab”, and a small form of it ${await wentTo(page, all[0].file!)}. It was read with “slab.mtl”, which is a part of it and no shape of its own.`])

  // IN 3D ITS LEFT HALF IS RED AND ITS RIGHT HALF BLUE, as the file's materials are.
  const { left, right } = await halves(page, all[0].id)
  expect(left[0] - left[2]).toBeGreaterThan(80)
  expect(right[2] - right[0]).toBeGreaterThan(80)
  expect(errors).toEqual([])
})

test('an OBJ chosen alone stands in the one colour of its shape, and the sentence names the file its colours are in', async ({ page }) => {
  test.setTimeout(120_000)
  const { errors, said } = await begin(page)
  await choose(page, [{ name: 'slab.obj', buffer: slabObj('slab.mtl') }])
  await expect.poll(async () => (await said()).length, { timeout: 30_000 }).toBe(2)
  const all = await shapes(page)
  expect(all).toHaveLength(1)
  expect(await keptOf(page, all[0].file!)).toEqual({ name: 'slab.obj.solid', triangles: 24, plain: true })
  expect(await said()).toEqual(['Reading “slab.obj”…', `“slab.obj” was added as the 3D model “Slab”, and a small form of it ${await wentTo(page, all[0].file!)}. It is drawn in one colour: drop “slab.mtl” with it for its colours.`])

  const { left, right } = await halves(page, all[0].id)
  for (const channel of [0, 1, 2]) expect(Math.abs(left[channel] - right[channel])).toBeLessThanOrEqual(6)
  expect(errors).toEqual([])
})

test('an OBJ chosen with two files of materials that are named alike but for a capital letter is painted by the one that is named as it asks', async ({ page }) => {
  test.setTimeout(120_000)
  const { errors, said } = await begin(page)
  await choose(page, [
    { name: 'slab.mtl', buffer: Buffer.from('newmtl left\nKd 0 1 0\nnewmtl right\nKd 0 1 0\n') },
    { name: 'Slab.mtl', buffer: SLAB_MTL },
    { name: 'slab.obj', buffer: slabObj('Slab.mtl') },
  ])
  const readWith = 'It was read with “Slab.mtl”, which is a part of it and no shape of its own.'
  await expect.poll(async () => (await said()).join('\n'), { timeout: 30_000 }).toContain(readWith)
  const model = (await shapes(page)).find((shape) => shape.kind === 'art')!
  expect(await keptOf(page, model.file!)).toEqual({ name: 'slab.obj.solid', triangles: 24, plain: false })

  // ITS LEFT HALF IS RED AND ITS RIGHT HALF BLUE, as the file named `Slab.mtl` says: the other file paints both green.
  const { left, right } = await halves(page, model.id)
  expect(left[0] - left[2]).toBeGreaterThan(80)
  expect(right[2] - right[0]).toBeGreaterThan(80)
  expect(errors).toEqual([])
})

test('a name that an OBJ asks for is said as the text it is: no picture is made of it', async ({ page }) => {
  const { errors, said } = await begin(page)
  await choose(page, [{ name: 'slab.obj', buffer: slabObj('<img src=x onerror=alert(1)>.mtl') }])
  await expect.poll(async () => (await said()).length, { timeout: 30_000 }).toBe(2)
  const sentence = 'It is drawn in one colour: drop “<img src=x onerror=alert(1)>.mtl” with it for its colours.'
  expect((await said())[1]).toContain(sentence)
  await expect(page.getByText(sentence, { exact: false })).toBeVisible()
  await expect(page.locator('img[src="x"]')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('an OBJ as a program writes it stands: long remarks before its first word, a word of its curves, a face that goes on after a backslash, materials with no colour', async ({ page }) => {
  const { errors, said } = await begin(page)
  const remarks = Array.from({ length: 40 }, (_, n) => `# ${n}: a remark of the program that wrote this file, as long as such a program makes them`)
  const lines = [...remarks, 'shadow_obj none', 'mtllib bare.mtl', 'usemtl bare', ...box(0, 2).map((line) => line.replace('f -8 -5 ', 'f -8 -5 \\\r\n')), '']
  expect(remarks.join('\n').length).toBeGreaterThan(2000)
  await choose(page, [
    { name: 'program.obj', buffer: Buffer.from(lines.join('\n')) },
    { name: 'bare.mtl', buffer: Buffer.from('newmtl bare\nKs 1 1 1\n') },
  ])
  await expect.poll(async () => (await said()).length, { timeout: 30_000 }).toBe(2)
  const all = await shapes(page)
  expect(all).toHaveLength(1)
  expect(all[0]).toMatchObject({ kind: 'art', label: 'Program' })
  // All twelve triangles, the continued face's two among them, and no colour: a material without one paints nothing.
  expect(await keptOf(page, all[0].file!)).toEqual({ name: 'program.obj.solid', triangles: 12, plain: true })
  expect(await said()).toEqual(['Reading “program.obj”…', `“program.obj” was added as the 3D model “Program”, and a small form of it ${await wentTo(page, all[0].file!)}. It was read with “bare.mtl”, which is a part of it and no shape of its own.`])
  expect(errors).toEqual([])
})

test('a file named .obj or .amf that is neither says so and is kept as a file; the same bytes named .stl read the sentence of an STL', async ({ page }) => {
  const { errors, said } = await begin(page)
  const notes = Buffer.from('These are the notes of a meeting.\nNothing in them is a model.\n')
  await choose(page, [{ name: 'notes.obj', buffer: notes }])
  await expect.poll(async () => (await said()).length, { timeout: 30_000 }).toBe(2)
  expect((await said())[1]).toContain('It could not be read as a 3D model (it looked like an OBJ file and is not one that Superglass can read): it is kept as a file.')
  await choose(page, [{ name: 'notes.stl', buffer: notes }])
  await expect.poll(async () => (await said()).length, { timeout: 30_000 }).toBe(4)
  expect((await said())[3]).toContain('It could not be read as a 3D model (it looked like an STL file and is not one): it is kept as a file.')
  await choose(page, [{ name: 'notes.amf', buffer: notes }])
  await expect.poll(async () => (await said()).length, { timeout: 30_000 }).toBe(6)
  expect((await said())[5]).toContain('It could not be read as a 3D model (it looked like an AMF file and is not one that Superglass can read): it is kept as a file.')
  expect(await shapes(page)).toHaveLength(3)
  expect(errors).toEqual([])
})
