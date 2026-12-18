import { writeFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { openApp } from './helpers.ts'

/*
 * The 3D model file of a drawing whose shapes have states and that holds an AWS account zone, as the page
 * writes it: the marks and the sign are painted by the page, so what they look like is read here.
 */

test('the 3D model file carries the mark of each state as one painted square a form and the icon of an AWS account zone', async ({ page }, testInfo) => {
  const errors = await openApp(page, 'sample=kitchen&mode=3d')
  const file = await page.evaluate(async () => {
    const store = window.__app.useDoc.getState()
    type Shape = { id: string; kind: string; layerId: string; size: { width: number; depth: number } }
    // Three shapes that a file has room to mark.
    const shapes = Object.values(store.doc.nodes as Record<string, Shape>).filter((node) => node.kind !== 'zone' && node.kind !== 'text' && Math.min(node.size.width, node.size.depth) >= 60)
    store.updateNodes([shapes[0].id, shapes[1].id], { state: 'planned' })
    store.updateNodes([shapes[2].id], { state: 'tested' })
    store.addNode({ id: 'acct', concept: 'aws-account', layerId: shapes[0].layerId, x: 900, z: 0, label: 'Billing' })

    const result = await window.__app.exportApi.exportDiagram('glb', {})
    const bytes = new Uint8Array(await result.blob.arrayBuffer())
    const view = new DataView(bytes.buffer)
    const jsonLength = view.getUint32(12, true)
    const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength)))
    const binary = bytes.subarray(28 + jsonLength)
    const group = json.nodes.find((node: { name?: string }) => node.name === 'Marks')

    /** The picture of a mesh of the marks, read pixel by pixel. */
    const seen = async (child: number) => {
      const node = json.nodes[child]
      const [primitive] = json.meshes[node.mesh].primitives
      const material = json.materials[primitive.material]
      const image = json.images[json.textures[material.pbrMetallicRoughness.baseColorTexture.index].source]
      const held = json.bufferViews[image.bufferView]
      const start = held.byteOffset ?? 0
      const bitmap = await createImageBitmap(new Blob([binary.slice(start, start + held.byteLength)], { type: image.mimeType }))
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
      const context = canvas.getContext('2d')!
      context.drawImage(bitmap, 0, 0)
      const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height)
      const tones = new Map<string, number>()
      let shown = 0
      for (let at = 0; at < data.length; at += 4) {
        if (data[at + 3] < 250) continue
        shown++
        const tone = `${data[at]},${data[at + 1]},${data[at + 2]}`
        tones.set(tone, (tones.get(tone) ?? 0) + 1)
      }
      const most = [...tones].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([tone]) => tone)
      const ink = (tones.get('22,24,29') ?? 0) / shown
      const picture = await new Promise<string>((resolve) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result).split(',')[1])
        reader.readAsDataURL(new Blob([binary.slice(start, start + held.byteLength)]))
      })
      return {
        name: node.name as string,
        squares: json.accessors[primitive.attributes.POSITION].count / 4,
        side: [bitmap.width, bitmap.height],
        share: shown / (bitmap.width * bitmap.height),
        most,
        ink,
        corner: data[3],
        unlit: 'KHR_materials_unlit' in (material.extensions ?? {}),
        picture,
      }
    }
    const marks = []
    for (const child of group?.children ?? []) marks.push(await seen(child))
    return { marks, names: json.nodes.map((node: { name?: string }) => node.name ?? '') as string[] }
  })

  expect(file.marks.map(({ name, squares, unlit }) => [name, squares, unlit])).toEqual([
    ['State marks: planned', 2, true],
    ['State marks: tested', 1, true],
    ['Zone signs: AWS account', 1, true],
  ])
  const [planned, tested, sign] = file.marks
  for (const mark of file.marks) {
    const path = testInfo.outputPath(`${mark.name.replace(/\W+/g, '-')}.png`)
    await writeFile(path, Buffer.from(mark.picture, 'base64'))
    await testInfo.attach(mark.name, { path, contentType: 'image/png' })
  }
  // A mark is a round plate on a see-through square, in the light of a file and its ink: the two tones that it shows most.
  for (const mark of [planned, tested]) {
    expect(mark.side).toEqual([128, 128])
    expect(mark.corner).toBe(0)
    expect(mark.share).toBeGreaterThan(0.5)
    expect(mark.share).toBeLessThan(0.7)
    expect([...mark.most].sort()).toEqual(['22,24,29', '245,247,251'])
  }
  // The full disc with its tick is more ink than the ring in dashes.
  expect(planned.ink).toBeGreaterThan(0.1)
  expect(tested.ink).toBeGreaterThan(planned.ink * 1.3)
  // The icon of an account is AWS's own: its outline in AWS's colour on a see-through square, and no square in its place.
  expect(sign.side).toEqual([256, 256])
  expect(sign.corner).toBe(0)
  expect(sign.share).toBeGreaterThan(0.1)
  expect(sign.share).toBeLessThan(0.6)
  expect(sign.most[0]).toBe('231,21,123')
  // No name of the file says a state: the words stand in the names of the forms alone.
  expect(file.names.filter((name) => /planned|tested/.test(name))).toEqual(['State marks: planned', 'State marks: tested'])
  expect(errors).toEqual([])
})
