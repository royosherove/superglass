import { writeFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { openApp } from './helpers.ts'

/*
 * A drawing with a connector that says that no plate is drawn under its text, saved by the page itself as an
 * SVG, a PDF, a deck and a 3D model file. The picture of a label in the 3D model file is painted by the page,
 * so what it shows is read here.
 */

const WORDS = 'fires at dusk'

/**
 * Three connectors with the same words, each with a look of its own (two labels that say and look the same are
 * one picture in a 3D model file) and between two shapes of its own, whose names name its picture in that file.
 */
const LINES = [
  { id: 'line_plain', from: 'Quarry', to: 'Mill', style: {} },
  { id: 'line_bare', from: 'Kiln', to: 'Shelf', style: { textPlate: 'none' } },
  { id: 'line_tinted', from: 'Wheel', to: 'Rack', style: { textPlate: 'none', textBackground: '#203a43', textColor: '#b5651d' } },
]

/** A light page and a dark page. */
const PAGES = { light: '#ffffff', dark: '#10141c' }

/** How far from the left edge of the picture of a label the margin of its plate is read: inside the margin, clear of the round corner and of the letters. */
const IN_THE_MARGIN = 8

test('a drawing with a connector label that says no plate is saved with none: one rect under three labels in the SVG, and in the 3D model file a picture as large with nothing behind its words', async ({ page }, testInfo) => {
  const errors = await openApp(page)
  await page.evaluate(
    ({ lines, words }) => {
      const store = window.__app.useDoc.getState()
      const layerId = store.doc.layers[0].id
      lines.forEach((line, row) => {
        const z = 1400 + row * 220
        store.addNode({ id: `${line.id}_from`, layerId, x: 0, z, label: line.from })
        store.addNode({ id: `${line.id}_to`, layerId, x: 420, z, label: line.to })
        store.addEdge({ id: line.id, source: `${line.id}_from`, target: `${line.id}_to`, label: words, style: line.style })
      })
    },
    { lines: LINES, words: WORDS },
  )

  for (const [name, background] of Object.entries(PAGES)) {
    const svg = await page.evaluate(async (colour) => (await window.__app.exportApi.exportDiagram('svg', { background: colour })).blob.text(), background)
    const path = testInfo.outputPath(`saved-${name}.svg`)
    await writeFile(path, svg)
    await testInfo.attach(`saved-${name}.svg`, { path, contentType: 'image/svg+xml' })
    const drawn = await page.evaluate(
      ({ text, ids }) => {
        const file = new DOMParser().parseFromString(text, 'image/svg+xml')
        return ids.map((id) => {
          const group = file.querySelector(`g[data-label-for="${id}"]`)
          return { rects: group?.querySelectorAll('rect').length, words: group?.textContent?.trim() }
        })
      },
      { text: svg, ids: LINES.map(({ id }) => id) },
    )
    expect(drawn).toEqual([
      { rects: 1, words: WORDS },
      { rects: 0, words: WORDS },
      { rects: 0, words: WORDS },
    ])
  }

  for (const [format, signature] of [
    ['pdf', '%PDF'],
    ['pptx', 'PK'],
  ]) {
    const file = await page.evaluate(async (asked) => {
      const { blob } = await window.__app.exportApi.exportDiagram(asked, {})
      return { size: blob.size, head: new TextDecoder('latin1').decode(new Uint8Array(await blob.slice(0, 4).arrayBuffer())) }
    }, format)
    expect(file.size).toBeGreaterThan(200)
    expect(file.head.startsWith(signature)).toBe(true)
  }

  const pictures = await page.evaluate(
    async ({ names, inTheMargin }) => {
      const result = await window.__app.exportApi.exportDiagram('glb', {})
      const bytes = new Uint8Array(await result.blob.arrayBuffer())
      const jsonLength = new DataView(bytes.buffer).getUint32(12, true)
      const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength)))
      const binary = bytes.subarray(28 + jsonLength)

      /** The picture of the label that bears this name, with how strongly two of its points are painted. */
      const seen = async (name: string) => {
        const node = json.nodes.find((candidate: { name?: string; mesh?: number }) => candidate.name === name && candidate.mesh !== undefined)
        const [primitive] = json.meshes[node.mesh].primitives
        const material = json.materials[primitive.material]
        const image = json.images[json.textures[material.pbrMetallicRoughness.baseColorTexture.index].source]
        const held = json.bufferViews[image.bufferView]
        const start = held.byteOffset ?? 0
        const png = binary.slice(start, start + held.byteLength)
        const bitmap = await createImageBitmap(new Blob([png], { type: image.mimeType }))
        const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!
        context.drawImage(bitmap, 0, 0)
        const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height)
        let painted = 0
        for (let at = 3; at < data.length; at += 4) if (data[at] > 0) painted++
        const picture = await new Promise<string>((resolve) => {
          const reader = new FileReader()
          reader.onload = () => resolve(String(reader.result).split(',')[1])
          reader.readAsDataURL(new Blob([png]))
        })
        return {
          side: [bitmap.width, bitmap.height],
          margin: data[(Math.floor(bitmap.height / 2) * bitmap.width + inTheMargin) * 4 + 3],
          corner: data[3],
          painted,
          picture,
        }
      }
      const found = []
      for (const name of names) found.push(await seen(name))
      return found
    },
    { names: LINES.map(({ from, to }) => `${from} to ${to} label`), inTheMargin: IN_THE_MARGIN },
  )
  for (const [at, { picture }] of pictures.entries()) {
    const path = testInfo.outputPath(`${LINES[at].id}.png`)
    await writeFile(path, Buffer.from(picture, 'base64'))
    await testInfo.attach(`${LINES[at].id}.png`, { path, contentType: 'image/png' })
  }
  const [plain, bare, tinted] = pictures
  // The room of the plate stands under each label: the three pictures are as wide and as high.
  expect(IN_THE_MARGIN * 2).toBeLessThan(plain.side[0])
  expect([bare.side, tinted.side]).toEqual([plain.side, plain.side])
  // The margin of the plate is painted where a plate is drawn, and see-through where none is; the corner is see-through under a round plate too.
  expect(pictures.map(({ margin }) => margin)).toEqual([255, 0, 0])
  expect(pictures.map(({ corner }) => corner)).toEqual([0, 0, 0])
  // The words are painted in all three.
  expect(Math.min(bare.painted, tinted.painted)).toBeGreaterThan(0)
  expect(plain.painted).toBeGreaterThan(Math.max(bare.painted, tinted.painted))
  expect(errors).toEqual([])
})
