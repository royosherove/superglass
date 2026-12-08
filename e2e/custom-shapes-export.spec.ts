import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { LEGO_PERSON } from '../src/solid/testing/figures.ts'
import { openApp } from './helpers.ts'

/**
 * A 3D model of a person's own in what they export from the page: a small binary STL chosen with Insert, From a
 * file, Any file… stands beside a figure of parts, and the exported SVG shows the picture of its front on its
 * base while the exported GLB holds its real solid in the shape's fill. The file is made here (a house of
 * fourteen triangles); the exports are asked of the page as the Export dialog asks them.
 */

test.use({ viewport: { width: 1280, height: 720 } })

type Corner = [x: number, y: number, z: number]

/** A binary STL of a house, Z up as a printer's file is: walls and a floor of ten triangles under a roof of four. */
function houseStl(): Buffer {
  const [wide, deep, wall, top] = [20, 12, 14, 24]
  const low: Corner[] = [[0, 0, 0], [wide, 0, 0], [wide, deep, 0], [0, deep, 0]]
  const high = low.map(([x, y]): Corner => [x, y, wall])
  const peak: Corner = [wide / 2, deep / 2, top]
  const triangles: Corner[][] = [[low[0], low[2], low[1]], [low[0], low[3], low[2]]]
  for (let side = 0; side < 4; side++) {
    const next = (side + 1) % 4
    triangles.push([low[side], low[next], high[next]], [low[side], high[next], high[side]], [high[side], high[next], peak])
  }
  const file = Buffer.alloc(84 + 50 * triangles.length)
  file.write('made by a browser case', 0, 'latin1')
  file.writeUInt32LE(triangles.length, 80)
  triangles.forEach((triangle, index) => {
    // The normal is left empty, as many writers leave it: a reader reckons its own.
    triangle.flat().forEach((length, at) => file.writeFloatLE(length, 84 + 50 * index + 12 + 4 * at))
  })
  return file
}

interface Stood {
  id: string
  label: string
  fill: string
  width: number
  depth: number
  height: number
}

/** The shape that stands by a stored file, once there is one. */
const model = (page: Page): Promise<Stood | undefined> =>
  page.evaluate(() => {
    const { nodes } = (window.__arch3d.useDoc.getState() as { doc: { nodes: Record<string, { id: string; label: string; file?: string; style: { fill: string }; size: { width: number; depth: number; height: number } }> } }).doc
    const found = Object.values(nodes).find((node) => node.file !== undefined)
    return found && { id: found.id, label: found.label, fill: found.style.fill, ...found.size }
  })

/** True once the flat view shows a picture on the shape's base: the page then has the model's picture in hand. */
const pictureLies = (page: Page, id: string): Promise<boolean> =>
  page.evaluate((nodeId) => {
    let lies = false
    window.__arch3d.bridge.root!.scene.getObjectByName(`node:${nodeId}`)?.traverse((object: unknown) => {
      const mesh = object as { material?: { map?: unknown }; geometry?: { type: string } }
      if (mesh.material?.map && mesh.geometry?.type === 'PlaneGeometry') lies = true
    })
    return lies
  }, id)

test('a 3D model is in the exported SVG as the picture of its front, and in the exported GLB as its real solid', async ({ page }, testInfo) => {
  const errors = await openApp(page, 'mode=2d')
  await page.evaluate((lego) => {
    const store = window.__arch3d.useDoc.getState() as unknown as { doc: { layers: { id: string }[] }; newDocument(name: string): void; addNode(node: unknown): string }
    store.newDocument('Parts and a model')
    const fresh = window.__arch3d.useDoc.getState() as unknown as typeof store
    fresh.addNode({ id: 'lego', layerId: fresh.doc.layers[0].id, parts: { arch3d: 'shape/1', name: lego.name, parts: lego.parts }, x: -260, z: 0 })
  }, LEGO_PERSON)

  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.evaluate(() => window.__arch3d.runCommand('insert.file'))])
  await chooser.setFiles([{ name: 'house.stl', mimeType: 'model/stl', buffer: houseStl() }])
  await expect.poll(() => model(page), { timeout: 30_000 }).toBeDefined()
  const house = (await model(page))!
  expect(house.label).toBe('House')
  await expect.poll(() => pictureLies(page, house.id), { timeout: 30_000 }).toBe(true)

  // THE SVG: one picture on the base of the model shape, in the shape's fill, and no block under it.
  const svg = await page.evaluate(async () => (await window.__arch3d.exportApi.exportDiagram('svg', {})).blob.text())
  await testInfo.attach('parts-and-a-model.svg', { body: svg, contentType: 'image/svg+xml' })
  const group = svg.slice(svg.indexOf('data-name="House"'))
  const shape = group.slice(0, group.indexOf('</g>'))
  expect(shape.match(/<image /g)).toHaveLength(1)
  expect(shape).not.toContain('<path')
  const picture = shape.match(/<image [^>]*width="(\d+)" height="(\d+)"[^>]*xlink:href="(data:image\/png;base64,[^"]+)"/)
  expect(picture).not.toBeNull()
  expect([Number(picture![1]), Number(picture![2])]).toEqual([house.width, house.depth])
  const painted = await page.evaluate(async (href) => {
    const image = new Image()
    image.src = href
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
    let solid = 0
    let brightest = [0, 0, 0]
    for (let at = 0; at < data.length; at += 4) {
      if (data[at + 3] < 255) continue
      solid++
      if (data[at] + data[at + 1] + data[at + 2] > brightest[0] + brightest[1] + brightest[2]) brightest = [data[at], data[at + 1], data[at + 2]]
    }
    return { solid, brightest, pixels: data.length / 4 }
  }, picture![3])
  expect(painted.solid).toBeGreaterThan(1000)
  expect(painted.solid).toBeLessThan(painted.pixels)
  // A model with no colours of its own is painted in the shape's fill, and no part of it is lighter than the fill.
  const fill = [1, 3, 5].map((at) => parseInt(house.fill.slice(at, at + 2), 16))
  painted.brightest.forEach((byte, channel) => expect(byte).toBeLessThanOrEqual(fill[channel]))
  expect(painted.brightest[0] + painted.brightest[1] + painted.brightest[2]).toBeGreaterThan(0)
  expect(svg).toMatch(/data-name="Lego person"[^]*?<image [^>]*xlink:href="data:image\/png;base64,/)

  // THE GLB: one mesh of the model's own fourteen triangles in the fill, standing as large as its base; the figure beside it as large as its own.
  const gltf = await page.evaluate(async () => {
    const bytes = new Uint8Array(await (await window.__arch3d.exportApi.exportDiagram('glb', {})).blob.arrayBuffer())
    return { json: JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + new DataView(bytes.buffer).getUint32(12, true)))), bytes: bytes.length }
  })
  interface Gltf {
    nodes: Array<{ name?: string; mesh?: number; scale?: number[] }>
    meshes: Array<{ primitives: Array<{ attributes: Record<string, number>; material: number }> }>
    materials: Array<{ name?: string; pbrMetallicRoughness: { baseColorFactor?: number[] } }>
    accessors: Array<{ count: number }>
  }
  const { nodes, meshes, materials, accessors } = gltf.json as Gltf
  const solids = nodes.filter((node) => node.name === 'House shape')
  expect(solids).toHaveLength(1)
  const [primitive, ...more] = meshes[solids[0].mesh!].primitives
  expect(more).toEqual([])
  expect(accessors[primitive.attributes.POSITION].count).toBe(3 * 14)
  expect(primitive.attributes.COLOR_0).toBeUndefined()
  expect(materials[primitive.material].name).toBe(house.fill)
  expect(materials[primitive.material].pbrMetallicRoughness.baseColorFactor).toHaveLength(4)
  // The house is taller than wide, and a model's longest side is 1 in its own form: it stands as tall as its shape, in metres.
  expect(solids[0].scale![0]).toBeCloseTo(house.height / 100, 4)
  expect(nodes.find((node) => node.name === 'Lego person shape')!.scale![0]).toBeLessThan(0.1)
  await testInfo.attach('figures.txt', { body: `svg ${svg.length} characters; glb ${gltf.bytes} bytes`, contentType: 'text/plain' })
  expect(errors).toEqual([])
})
