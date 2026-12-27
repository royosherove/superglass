import { writeFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { openApp } from './helpers.ts'

/*
 * A Code block on its pale fill, one on a dark fill, a Terminal, and a twin of the pale Code block that says no
 * inks, saved by the page itself as a 3D model file. The pictures of the four labels are read out of the file
 * and held by counts of pixels: each ink of a label is there beside the colour of its text, the twin holds none
 * of them, and the picture of the twin is as large as the picture of its Code block.
 */

const PALE = '#dfe5ee'
const DARK = '#1d1f24'

/** Each label holds words of its own, so that each picture bears a name of its own in the file; the twin has as many letters a line as the pale Code block. */
const BLOCKS = [
  { id: 'code_pale', label: '// two kilns fired\nglaze = "ash"\ncups = 48', depth: 180, style: { fill: PALE, font: 'mono', inks: 'code' } },
  { id: 'code_dark', label: '// one kiln cooling\nslip = "red"\nbowls = 12', depth: 180, style: { fill: DARK, font: 'mono', inks: 'code' } },
  { id: 'terminal', label: '$ fire kiln 2\nlit at dawn\n$ count cups\n48 dry', depth: 140, style: { fill: DARK, font: 'mono', prompt: '$', inks: 'shell' } },
  { id: 'code_twin', label: '// six jars turned\nclays = "tan"\njugs = 37', depth: 180, style: { fill: PALE, font: 'mono' } },
]

const nameInFile = (words: string): string => `${words.replace(/\s+/g, ' ').trim().slice(0, 60)} label`

/**
 * The colours that each picture is counted in, as the stage draws them on that fill: the colour of the text
 * first, then the grey of a comment or of an answer, the green of a quoted text or of the sign, and the amber
 * of a number.
 */
const CODE_ON_PALE = ['#16181d', '#566170', '#12703f', '#8a4a06']
const CODE_ON_DARK = ['#f5f7fb', '#a4aebb', '#6ee7a0', '#f2b56b']
const SHELL_ON_DARK = ['#f5f7fb', '#a4aebb', '#6ee7a0']

/** The least pixels of a colour that count as letters in it: the smallest ink of a label here is one digit or one sign. */
const LETTERS = 12

test('a 3D model file paints a Code block and a Terminal in their inks on a pale and on a dark fill, and a Code block that says none in one colour in a picture of the same sides', async ({ page }, testInfo) => {
  const errors = await openApp(page)
  await page.evaluate((blocks) => {
    const store = window.__app.useDoc.getState()
    const layerId = store.doc.layers[0].id
    blocks.forEach((block, row) => {
      store.addNode({ id: block.id, layerId, kind: 'note', x: 0, z: 1400 + row * 260, label: block.label, size: { width: 420, depth: block.depth, height: 8 }, style: block.style })
    })
  }, BLOCKS)

  const asked = [
    { name: nameInFile(BLOCKS[0].label), colours: CODE_ON_PALE },
    { name: nameInFile(BLOCKS[1].label), colours: CODE_ON_DARK },
    { name: nameInFile(BLOCKS[2].label), colours: SHELL_ON_DARK },
    { name: nameInFile(BLOCKS[3].label), colours: CODE_ON_PALE },
  ]

  const pictures = await page.evaluate(async (labels) => {
    const result = await window.__app.exportApi.exportDiagram('glb', {})
    const bytes = new Uint8Array(await result.blob.arrayBuffer())
    const jsonLength = new DataView(bytes.buffer).getUint32(12, true)
    const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength)))
    const binary = bytes.subarray(28 + jsonLength)

    /** The picture of the label that bears this name: its sides and, for each colour, the count of its solid pixels near that colour. */
    const seen = async (name: string, colours: string[]) => {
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
      const channels = colours.map((colour) => [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16)))
      const counts = colours.map(() => 0)
      let solid = 0
      for (let at = 0; at < data.length; at += 4) {
        if (data[at + 3] < 250) continue
        solid++
        const near = channels.findIndex((channel) => channel.every((value, part) => Math.abs(data[at + part] - value) <= 6))
        if (near >= 0) counts[near]++
      }
      const picture = await new Promise<string>((resolve) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result).split(',')[1])
        reader.readAsDataURL(new Blob([png]))
      })
      return { side: [bitmap.width, bitmap.height], counts, solid, picture }
    }
    const found = []
    for (const { name, colours } of labels) found.push(await seen(name, colours))
    return found
  }, asked)

  for (const [at, one] of pictures.entries()) {
    expect(one, asked[at].name).not.toBeNull()
    const path = testInfo.outputPath(`${BLOCKS[at].id}.png`)
    await writeFile(path, Buffer.from(one!.picture, 'base64'))
    await testInfo.attach(asked[at].name, { path, contentType: 'image/png' })
  }
  const [codePale, codeDark, terminal, twin] = pictures.map((one) => one!)

  // Each coloured label holds letters in the colour of its text and in each of its inks.
  for (const [picture, label] of [[codePale, asked[0]], [codeDark, asked[1]], [terminal, asked[2]]] as const) {
    for (const [at, count] of picture.counts.entries()) expect(count, `${label.name}: ${label.colours[at]}`).toBeGreaterThanOrEqual(LETTERS)
  }
  // The twin holds its letters in the colour of the text, and not a pixel in an ink of code.
  const [inText, ...inInks] = twin.counts
  expect(inText).toBeGreaterThanOrEqual(LETTERS)
  expect(inInks).toEqual([0, 0, 0])
  // The room of a label does not move with its inks.
  expect(twin.side).toEqual(codePale.side)
  expect(errors).toEqual([])
})
