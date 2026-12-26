import { writeFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { MONO_ADVANCE } from '../src/look/mono.ts'
import { openApp } from './helpers.ts'

/*
 * A drawing with a text and a connector that say the monospace font, and a twin of each in the usual font, saved
 * by the page itself as a 3D model file. The pictures of the four labels are read out of the file and held by
 * counts of pixels: in the font every character is as wide as the next.
 */

/**
 * Two lines of eight letters that begin and end with the same letter, wide letters between the two of one line
 * and narrow ones between the two of the other. The twins hold other letters of the same kinds, so that each of
 * the four pictures bears a name of its own in the file.
 */
const TYPED = 'HWWWWWWH\nHiiiiiiH'
const USUAL = 'HMMMMMMH\nHllllllH'
const LETTERS = 8

/** The size of the text of the two connectors, in units of the drawing. */
const LINE_TEXT = 12
/** A label is painted at four pixels a unit, and the room of a connector's plate is four units at each side. */
const PIXELS_A_UNIT = 4
const PLATE_MARGIN = 4

const TEXTS = [
  { id: 'text_typed', label: TYPED, style: { font: 'mono', fontSize: 16 } },
  { id: 'text_usual', label: USUAL, style: { fontSize: 16 } },
]

/** Each connector between two shapes of its own, whose names name its picture in the file; no plate is drawn, so the picture holds the letters alone. */
const LINES = [
  { id: 'line_typed', from: 'Quay', to: 'Barge', label: TYPED, style: { font: 'mono', fontSize: LINE_TEXT, textPlate: 'none' } },
  { id: 'line_usual', from: 'Lock', to: 'Weir', label: USUAL, style: { fontSize: LINE_TEXT, textPlate: 'none' } },
]

const nameInFile = (words: string): string => `${words.replace('\n', ' ')} label`

test('a 3D model file paints a text and a connector label that say the monospace font in columns: both lines begin and end in the same pixels, which the lines of their twins in the usual font do not', async ({ page }, testInfo) => {
  const errors = await openApp(page)
  await page.evaluate(
    ({ texts, lines }) => {
      const store = window.__app.useDoc.getState()
      const layerId = store.doc.layers[0].id
      texts.forEach((text, row) => {
        store.addNode({ id: text.id, layerId, kind: 'text', x: 0, z: 1400 + row * 200, label: text.label, size: { width: 400, depth: 120, height: 0 }, style: text.style })
      })
      lines.forEach((line, row) => {
        const z = 1900 + row * 220
        store.addNode({ id: `${line.id}_from`, layerId, x: 0, z, label: line.from })
        store.addNode({ id: `${line.id}_to`, layerId, x: 520, z, label: line.to })
        store.addEdge({ id: line.id, source: `${line.id}_from`, target: `${line.id}_to`, label: line.label, style: line.style })
      })
    },
    { texts: TEXTS, lines: LINES },
  )

  const names = [...TEXTS.map(({ label }) => nameInFile(label)), ...LINES.map(({ from, to }) => `${from} to ${to} label`)]
  const pictures = await page.evaluate(async (asked) => {
    const result = await window.__app.exportApi.exportDiagram('glb', {})
    const bytes = new Uint8Array(await result.blob.arrayBuffer())
    const jsonLength = new DataView(bytes.buffer).getUint32(12, true)
    const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength)))
    const binary = bytes.subarray(28 + jsonLength)

    /** The picture of the label that bears this name: its sides and, for each line of letters, the first and the last column with ink. */
    const seen = async (name: string) => {
      const node = json.nodes.find((candidate: { name?: string; mesh?: number }) => candidate.name === name && candidate.mesh !== undefined)
      if (!node) return null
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
      const inked = (x: number, y: number): boolean => data[(y * bitmap.width + x) * 4 + 3] > 128
      const lines: Array<{ first: number; last: number }> = []
      let open: { first: number; last: number } | null = null
      for (let y = 0; y < bitmap.height; y++) {
        let first = -1
        let last = -1
        for (let x = 0; x < bitmap.width; x++) {
          if (!inked(x, y)) continue
          if (first < 0) first = x
          last = x
        }
        if (first < 0) {
          if (open) lines.push(open)
          open = null
        } else {
          open = open ? { first: Math.min(open.first, first), last: Math.max(open.last, last) } : { first, last }
        }
      }
      if (open) lines.push(open)
      const picture = await new Promise<string>((resolve) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result).split(',')[1])
        reader.readAsDataURL(new Blob([png]))
      })
      return { side: [bitmap.width, bitmap.height], lines, picture }
    }
    const found = []
    for (const name of asked) found.push(await seen(name))
    return { found, images: json.images.length }
  }, names)

  for (const [at, one] of pictures.found.entries()) {
    expect(one, names[at]).not.toBeNull()
    const path = testInfo.outputPath(`label-${at}.png`)
    await writeFile(path, Buffer.from(one!.picture, 'base64'))
    await testInfo.attach(names[at], { path, contentType: 'image/png' })
  }
  const [textTyped, textUsual, lineTyped, lineUsual] = pictures.found.map((one) => one!)
  /** How far apart the two lines of a picture begin, and how far apart they end, in pixels. */
  const apart = ({ lines }: typeof textTyped): number[] => [Math.abs(lines[0].first - lines[1].first), Math.abs(lines[0].last - lines[1].last)]

  for (const picture of [textTyped, textUsual, lineTyped, lineUsual]) expect(picture.lines).toHaveLength(2)
  // In the font the two lines stand in the same columns, wide letters or narrow.
  for (const typed of [textTyped, lineTyped]) for (const pixels of apart(typed)) expect(pixels).toBeLessThanOrEqual(2)
  // In the usual font the line of wide letters is the wider one, at both ends.
  for (const usual of [textUsual, lineUsual]) for (const pixels of apart(usual)) expect(pixels).toBeGreaterThan(8)
  // The picture of the connector's label is as wide as its letters by the one advance of the font, with the room of its plate.
  const reckoned = (LETTERS * MONO_ADVANCE * LINE_TEXT + 2 * PLATE_MARGIN) * PIXELS_A_UNIT
  expect(Math.abs(lineTyped.side[0] - reckoned)).toBeLessThanOrEqual(1)
  expect(errors).toEqual([])
})
