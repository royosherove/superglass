import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * A GLB FILE OF A PERSON'S OWN BECOMES A SHAPE THAT STANDS IN ITS BASE COLOURS: chosen with Insert, From a file,
 * Any file…, it is read and is then one shape, whose model is seen in 3D in the colours of the file. So does a
 * glTF that keeps its bytes in a `.bin` file, where the two are chosen together: the `.bin` is a part of the
 * model and no shape of its own. Chosen alone, such a glTF is kept as a file and says which file to drop with it.
 * So is each of two glTFs whose `.bin` files have one name: a chosen file has no folder to say whose it is.
 * The files are made here, byte by byte (two cubes side by side, one red and one blue, the second moved by its
 * node; the same file saying that it is packed with Draco); everything after the chooser is the real app, at
 * 1280 x 720.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const RED = [1, 0, 0, 1]
const BLUE = [0, 0, 1, 1]

/**
 * One cube, from the origin to (1, 1, 1), that two nodes place: as it is, in red, and two to the right, in blue.
 * Eight corners that twelve triangles name by indices of one byte. What a file says of it, and its bytes; `more`
 * is laid into what it says.
 */
function twoCubes(more: Record<string, unknown> = {}): { said: Record<string, unknown>; bytes: Buffer } {
  const corners = Array.from({ length: 8 }, (_, n) => [n & 1 ? 1 : 0, n & 2 ? 1 : 0, n & 4 ? 1 : 0]).flat()
  const faces = [
    [0, 2, 3, 1],
    [4, 5, 7, 6],
    [0, 1, 5, 4],
    [2, 6, 7, 3],
    [0, 4, 6, 2],
    [1, 3, 7, 5],
  ]
  const indices = faces.flatMap(([a, b, c, d]) => [a, b, c, a, c, d])
  const bytes = Buffer.alloc(4 * corners.length + indices.length)
  corners.forEach((part, at) => bytes.writeFloatLE(part, 4 * at))
  indices.forEach((corner, at) => bytes.writeUInt8(corner, 4 * corners.length + at))
  const cube = (material: number): unknown => ({ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material }] })
  const said = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0, 1] }],
    nodes: [{ mesh: 0 }, { mesh: 1, translation: [2, 0, 0] }],
    meshes: [cube(0), cube(1)],
    materials: [RED, BLUE].map((baseColorFactor) => ({ pbrMetallicRoughness: { baseColorFactor } })),
    accessors: [
      { bufferView: 0, componentType: 5126, count: 8, type: 'VEC3' },
      { bufferView: 1, componentType: 5121, count: indices.length, type: 'SCALAR' },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 4 * corners.length },
      { buffer: 0, byteOffset: 4 * corners.length, byteLength: indices.length },
    ],
    buffers: [{ byteLength: bytes.length }],
    ...more,
  }
  return { said, bytes }
}

/** The two cubes as a GLB: its head, what it says, and its bytes in a chunk of the same file. */
function twoCubesGlb(more: Record<string, unknown> = {}): Buffer {
  const { said, bytes } = twoCubes(more)
  const text = Buffer.from(JSON.stringify(said))
  const json = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, ' ')])
  const head = Buffer.alloc(20)
  head.write('glTF', 0, 'latin1')
  head.writeUInt32LE(2, 4)
  head.writeUInt32LE(28 + json.length + bytes.length, 8)
  head.writeUInt32LE(json.length, 12)
  head.write('JSON', 16, 'latin1')
  const chunk = Buffer.alloc(8)
  chunk.writeUInt32LE(bytes.length, 0)
  chunk.write('BIN\0', 4, 'latin1')
  return Buffer.concat([head, json, chunk, bytes])
}

/** The two cubes as a glTF that keeps its bytes in a file of their own, under the name it gives that file: the glTF, and the file of bytes. */
function twoCubesGltf(uri: string): { gltf: Buffer; bin: Buffer } {
  const { said, bytes } = twoCubes()
  return { gltf: Buffer.from(JSON.stringify({ ...said, buffers: [{ byteLength: bytes.length, uri }] })), bin: bytes }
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

/** Every sentence the app has said since `listen`, in the order it said them. */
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

/** A file as a browser hands it over: a GLB, a glTF, or a file of bytes, which has no kind of its own. */
const chosen = (name: string, buffer: Buffer): { name: string; mimeType: string; buffer: Buffer } => ({
  name,
  mimeType: name.endsWith('.glb') ? 'model/gltf-binary' : name.endsWith('.gltf') ? 'model/gltf+json' : 'application/octet-stream',
  buffer,
})

/** Chooses files together with Insert, From a file, Any file…, as a person does with the keys. */
async function choose(page: Page, ...files: Array<[name: string, buffer: Buffer]>): Promise<void> {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.evaluate(() => window.__arch3d.runCommand('insert.file'))])
  await chooser.setFiles(files.map(([name, buffer]) => chosen(name, buffer)))
}

/** A new drawing with nothing in it, where what the app says is kept from now on; the page's errors. */
async function begin(page: Page): Promise<string[]> {
  const errors = await openApp(page, 'mode=2d&app=factory')
  await page.evaluate(() => window.__arch3d.runCommand('file.new'))
  await expect.poll(async () => (await shapes(page)).length).toBe(0)
  await listen(page)
  return errors
}

/** How the sentence of a file that was added ends: where the drawing keeps it, and of a 3D model (`model`) that what is kept is a small form of it. */
const whereKept = (page: Page, file: string, model = false): Promise<string> =>
  page.evaluate(
    ({ hash, model }) => {
      const inside = (window.__arch3d.useDoc.getState() as { doc: { files: Record<string, { data?: string }> } }).doc.files[hash].data !== undefined
      if (model) return `, and a small form of it ${inside ? 'is kept inside this drawing' : 'was uploaded to the Superglass server'}`
      return inside ? ', kept inside this drawing' : ' and uploaded to the Superglass server'
    },
    { hash: file, model },
  )

/** What a drawing keeps of a file: its name, its bytes, and what it says of the model in it. */
const keptOf = (page: Page, file: string): Promise<{ name: string; bytes: number; triangles: number; plain: boolean }> =>
  page.evaluate((hash) => {
    const entry = (window.__arch3d.useDoc.getState() as { doc: { files: Record<string, { name: string; bytes: number; solid: { triangles: number; plain?: boolean } }> } }).doc.files[hash]
    return { name: entry.name, bytes: entry.bytes, triangles: entry.solid.triangles, plain: entry.solid.plain === true }
  }, file)

/** The triangles of the solid that is drawn for a shape, and how tall it stands; null where none is drawn. */
const solidOf = (page: Page, id: string): Promise<{ triangles: number; height: number } | null> =>
  page.evaluate((nodeId) => {
    type Drawn = { geometry?: { getAttribute(name: string): { count: number } | undefined; boundingBox: { min: { y: number }; max: { y: number } } | null; computeBoundingBox(): void }; scale: { x: number } }
    let solid = null
    window.__arch3d.bridge.root!.scene.getObjectByName(`node:${nodeId}`)?.traverse((object: unknown) => {
      const mesh = object as Drawn
      const colours = mesh.geometry?.getAttribute('color')
      // The solid is the one mesh of the shape that holds a colour and a normal for each of its corners: the marks of a selection hold a few.
      if (!mesh.geometry || !colours || !mesh.geometry.getAttribute('normal') || colours.count < 72) return
      mesh.geometry.computeBoundingBox()
      const { min, max } = mesh.geometry.boundingBox!
      solid = { triangles: colours.count / 3, height: (max.y - min.y) * mesh.scale.x }
    })
    return solid
  }, id)

/** Where a point of a shape is on the page: so far to the right of the middle of its base, and so far up. */
const pointOf = (page: Page, id: string, right: number, up: number): Promise<{ x: number; y: number }> =>
  page.evaluate(
    ({ nodeId, right, up }) => {
      const { useDoc, bridge } = window.__arch3d
      const node = useDoc.getState().doc.nodes[nodeId] as { position: { x: number; z: number } }
      const camera = bridge.root!.camera
      camera.updateMatrixWorld()
      const rect = bridge.root!.gl.domElement.getBoundingClientRect()
      const seen = camera.position.clone().set(node.position.x + right, up, node.position.z).project(camera)
      return { x: rect.left + ((seen.x + 1) / 2) * rect.width, y: rect.top + ((1 - seen.y) / 2) * rect.height }
    },
    { nodeId: id, right, up },
  )

/** The mean red, green and blue of a small square of the page around a point. */
async function colourAt(page: Page, at: { x: number; y: number }): Promise<{ red: number; green: number; blue: number }> {
  const shot = await page.screenshot({ clip: { x: Math.round(at.x) - 3, y: Math.round(at.y) - 3, width: 6, height: 6 } })
  return page.evaluate(async (base64) => {
    const image = new Image()
    image.src = `data:image/png;base64,${base64}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 6
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    const pixels = context.getImageData(0, 0, 6, 6).data
    const mean = (part: number): number => pixels.reduce((sum, value, at) => (at % 4 === part ? sum + value : sum), 0) / 36
    return { red: mean(0), green: mean(1), blue: mean(2) }
  }, shot.toString('base64'))
}

/** Holds that the two cubes stand in 3D as one shape: all 24 triangles of it, as tall as the shape says, the left cube red on the page and the right one blue. */
async function standsInItsColours(page: Page, blocks: Stood): Promise<void> {
  await page.evaluate(() => window.__arch3d.runCommand('view.3d'))
  await expect.poll(async () => (await solidOf(page, blocks.id))?.triangles, { timeout: 20_000 }).toBe(24)
  expect((await solidOf(page, blocks.id))!.height).toBeCloseTo(blocks.height, 0)
  await page.keyboard.press('Escape')
  await viewAtRest(page)
  const left = await colourAt(page, await pointOf(page, blocks.id, -blocks.width / 3, blocks.height / 2))
  const right = await colourAt(page, await pointOf(page, blocks.id, blocks.width / 3, blocks.height / 2))
  expect(left.red).toBeGreaterThan(left.blue + 60)
  expect(left.red).toBeGreaterThan(left.green + 60)
  expect(right.blue).toBeGreaterThan(right.red + 60)
  expect(right.blue).toBeGreaterThan(right.green + 60)
}

test('a GLB of two cubes, one red and one blue, becomes one shape that stands in 3D in the colours of the file', async ({ page }) => {
  test.setTimeout(90_000)
  const errors = await begin(page)

  // THE DROP'S ROAD, BY THE KEYS: it says that it reads, then what it made. ONE shape, though two nodes place the cube.
  await choose(page, ['blocks.glb', twoCubesGlb()])
  await expect.poll(async () => (await shapes(page)).length, { timeout: 30_000 }).toBe(1)
  const [blocks] = await shapes(page)
  expect(blocks).toMatchObject({ kind: 'art', label: 'Blocks' })
  const kept = await keptOf(page, blocks.file!)
  // The form that is kept is painted: two bytes of colour for each of its 24 triangles, after their corners.
  expect(kept).toMatchObject({ name: 'blocks.glb.solid', triangles: 24, bytes: 32 + 20 * 24, plain: false })
  await expect.poll(() => saidSoFar(page)).toEqual(['Reading “blocks.glb”…', `“blocks.glb” was added as the 3D model “Blocks”${await whereKept(page, blocks.file!, true)}.`])
  // Three times as wide as tall, as the file is: the second cube stands two to the right of the first.
  expect(blocks.width / blocks.height).toBeCloseTo(3, 1)

  await standsInItsColours(page, blocks)
  expect(errors).toEqual([])
})

test('a GLB that is packed with Draco is told why it is no model, and is kept as a file', async ({ page }) => {
  const errors = await begin(page)
  await choose(page, ['packed.glb', twoCubesGlb({ extensionsRequired: ['KHR_draco_mesh_compression'] })])
  await expect.poll(async () => (await shapes(page)).length, { timeout: 30_000 }).toBe(1)
  const [card] = await shapes(page)
  expect(card).toMatchObject({ kind: 'image', label: 'Packed' })
  await expect.poll(() => saidSoFar(page)).toEqual([
    'Reading “packed.glb”…',
    `“packed.glb” was added as the file “Packed”${await whereKept(page, card.file!)}. It is packed with Draco or meshopt, which Superglass does not read: it is kept as a file.`,
  ])
  expect(errors).toEqual([])
})

/** Holds that the two cubes as a glTF and the file of its bytes, chosen together in this order, become ONE shape, the model, which stands in 3D in the colours of the file: the file of its bytes made none. */
async function becomeOneShape(page: Page, ...files: Array<[name: string, buffer: Buffer]>): Promise<void> {
  const errors = await begin(page)
  await choose(page, ...files)
  await expect.poll(async () => (await saidSoFar(page)).length, { timeout: 30_000 }).toBe(2)
  const all = await shapes(page)
  expect(all).toHaveLength(1)
  const [blocks] = all
  expect(blocks).toMatchObject({ kind: 'art', label: 'Blocks' })
  expect(await keptOf(page, blocks.file!)).toMatchObject({ name: 'blocks.gltf.solid', triangles: 24, bytes: 32 + 20 * 24, plain: false })
  expect(await saidSoFar(page)).toEqual([
    'Reading “blocks.gltf”…',
    `“blocks.gltf” was added as the 3D model “Blocks”${await whereKept(page, blocks.file!, true)}. It was read with “blocks.bin”, which is a part of it and no shape of its own.`,
  ])

  await standsInItsColours(page, blocks)
  expect(errors).toEqual([])
}

test('a glTF and the .bin file of its bytes, chosen together, become one shape that stands in 3D in the colours of the file', async ({ page }) => {
  test.setTimeout(90_000)
  const { gltf, bin } = twoCubesGltf('blocks.bin')
  // THE FILE OF BYTES FIRST: it waits for the model that names it.
  await becomeOneShape(page, ['blocks.bin', bin], ['blocks.gltf', gltf])
})

test('so they do where the glTF is chosen before the .bin file of its bytes', async ({ page }) => {
  test.setTimeout(90_000)
  const { gltf, bin } = twoCubesGltf('blocks.bin')
  await becomeOneShape(page, ['blocks.gltf', gltf], ['blocks.bin', bin])
})

test('two glTFs whose .bin files have one name, the four chosen together: no model is made of bytes that may be the other\'s, and each glTF is kept as a file and says that two of the dropped files have that name', async ({ page }) => {
  const errors = await begin(page)
  const { gltf, bin } = twoCubesGltf('scene.bin')
  // The second model's bytes are not the first's: one of its corners stands elsewhere.
  const others = Buffer.from(bin)
  others.writeFloatLE(-1, 0)
  await choose(page, ['one.gltf', gltf], ['scene.bin', bin], ['two.gltf', gltf], ['scene.bin', others])
  await expect.poll(async () => (await shapes(page)).length, { timeout: 30_000 }).toBe(4)
  // No model stands: each of the four is a file.
  expect((await shapes(page)).map((shape) => shape.kind)).toEqual(['image', 'image', 'image', 'image'])
  const sentence = 'It keeps its shapes in “scene.bin”, and two of the dropped files have that name, capitals aside: it is kept as a file. Drop it again with the right one alone.'
  const timesSaid = async (): Promise<number> => (await saidSoFar(page)).join('\n').split(sentence).length - 1
  await expect.poll(timesSaid, { timeout: 30_000 }).toBe(2)
  expect(errors).toEqual([])
})

test('two glTFs whose .bin files are named alike but for a capital letter, the four chosen together: each reads the file that is named as it asks, and both stand as models', async ({ page }) => {
  test.setTimeout(90_000)
  const errors = await begin(page)
  const [capital, small] = [twoCubesGltf('Scene.bin'), twoCubesGltf('scene.bin')]
  await choose(page, ['one.gltf', capital.gltf], ['Scene.bin', capital.bin], ['two.gltf', small.gltf], ['scene.bin', small.bin])
  // TWO SHAPES, both models: neither file of bytes made one.
  await expect.poll(async () => (await shapes(page)).map((shape) => shape.kind), { timeout: 30_000 }).toEqual(['art', 'art'])
  const said = (await saidSoFar(page)).join('\n')
  expect(said).toContain('It was read with “Scene.bin”, which is a part of it and no shape of its own.')
  expect(said).toContain('It was read with “scene.bin”, which is a part of it and no shape of its own.')
  expect(errors).toEqual([])
})

test('a glTF chosen without the .bin file of its bytes is kept as a file, and its sentence names the file to drop with it', async ({ page }) => {
  const errors = await begin(page)
  await choose(page, ['blocks.gltf', twoCubesGltf('blocks.bin').gltf])
  await expect.poll(async () => (await shapes(page)).length, { timeout: 30_000 }).toBe(1)
  const [card] = await shapes(page)
  expect(card).toMatchObject({ kind: 'image', label: 'Blocks' })
  await expect.poll(() => saidSoFar(page)).toEqual([
    'Reading “blocks.gltf”…',
    `“blocks.gltf” was added as the file “Blocks”${await whereKept(page, card.file!)}. It keeps its shapes in “blocks.bin”, which was not dropped with it: it is kept as a file. Drop the two together.`,
  ])
  expect(errors).toEqual([])
})

test('the name of a file that a glTF asks for is said as the text it is: no picture is made of it and nothing of it runs', async ({ page }) => {
  const errors = await begin(page)
  const raised: string[] = []
  page.on('dialog', (dialog) => {
    raised.push(dialog.message())
    void dialog.dismiss()
  })
  await choose(page, ['blocks.gltf', twoCubesGltf('<img src=x onerror=alert(1)>.bin').gltf])
  const sentence = 'It keeps its shapes in “<img src=x onerror=alert(1)>.bin”, which was not dropped with it: it is kept as a file. Drop the two together.'
  await expect.poll(async () => (await saidSoFar(page)).at(-1) ?? '', { timeout: 30_000 }).toContain(sentence)
  await expect(page.getByText(sentence, { exact: false })).toBeVisible()
  await expect(page.locator('img[src="x"]')).toHaveCount(0)
  expect(raised).toEqual([])
  expect(errors).toEqual([])
})

test('a long name of a file that a glTF asks for is said by its last sixty letters, where its ending shows', async ({ page }) => {
  const errors = await begin(page)
  await choose(page, ['blocks.gltf', twoCubesGltf(`${'n'.repeat(250)}.bin`).gltf])
  const sentence = `It keeps its shapes in “…${'n'.repeat(56)}.bin”, which was not dropped with it: it is kept as a file. Drop the two together.`
  await expect.poll(async () => (await saidSoFar(page)).at(-1) ?? '', { timeout: 30_000 }).toContain(sentence)
  expect(errors).toEqual([])
})
