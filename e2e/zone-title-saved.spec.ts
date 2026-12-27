import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * The title of a zone in the files that a drawing is saved as: a zone whose style says the share of its title is
 * saved with the title at that share in an SVG and in the 3D model file, with no words of it at nought, and the
 * PDF and the deck of the same drawing are written. On a made-up drawing of five zones, saved through the door
 * that the Export dialog saves through; the SVG is read as this browser parses it, the model file from its own
 * list of nodes and materials.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** The zones of the drawing: three side by side with the title whole, fainter and at nought, and two with the title on a tab, one fainter and one that says no share. */
const ZONES = [
  { id: 'z_quay', label: 'Quay', x: 0, z: 0, style: { labelOpacity: 1 } },
  { id: 'z_jetty', label: 'Jetty', x: 420, z: 0, style: { labelOpacity: 0.4 } },
  { id: 'z_slip', label: 'Slip', x: 840, z: 0, style: { labelOpacity: 0 } },
  { id: 'z_dock', label: 'Dock', x: 210, z: 300, style: { titleAs: 'tab', labelOpacity: 0.4 } },
  { id: 'z_berth', label: 'Berth', x: 630, z: 300, style: { titleAs: 'tab' } },
] as const

/** The share at which each zone draws its title; null where it draws none. */
const SHARES = { Quay: 1, Jetty: 0.4, Slip: null, Dock: 0.4, Berth: 1 }

/** Lays the made-up drawing with the store's own steps; with `shares`, the three zones side by side say those shares for their titles. */
const layDrawing = (page: Page, shares?: readonly number[]) =>
  page.evaluate(
    ({ zones, shares }) => {
      const { useDoc, runCommand } = window.__app
      useDoc.getState().newDocument('Harbour')
      const store = useDoc.getState()
      const layerId = store.doc.layers[0].id
      zones.forEach(({ id, label, x, z, style }, at) => store.addNode({ id, layerId, kind: 'zone', x, z, label, size: { width: 360, depth: 240 }, style: shares?.[at] === undefined ? style : { ...style, labelOpacity: shares[at] } }))
      runCommand('view.fit')
    },
    { zones: ZONES, shares },
  )

test('a saved SVG says the share on the text of each title and has no words of a title at nought; the PDF and the deck of the drawing are written', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  await layDrawing(page)
  await viewAtRest(page)

  /** For each zone of the saved SVG, by its name: the words of its texts and the strength that each text says for its fill. */
  const titles = await page.evaluate(async () => {
    const file = await (await window.__app.exportApi.exportDiagram('svg', {})).blob.text()
    const drawing = new DOMParser().parseFromString(file, 'image/svg+xml')
    return Object.fromEntries(
      Array.from(drawing.querySelectorAll('g[data-kind="zone"]')).map((zone) => {
        const texts = Array.from(zone.querySelectorAll('text'))
        return [zone.getAttribute('data-name'), { words: texts.map((text) => text.textContent).join(' '), strengths: texts.map((text) => text.getAttribute('fill-opacity')) }]
      }),
    )
  })
  expect(titles).toEqual({
    Quay: { words: 'Quay', strengths: [null] },
    Jetty: { words: 'Jetty', strengths: ['0.4'] },
    Slip: { words: '', strengths: [] },
    Dock: { words: 'Dock', strengths: ['0.4'] },
    Berth: { words: 'Berth', strengths: [null] },
  })

  /** The first letters and the size of the PDF and of the deck of the drawing. */
  const files = await page.evaluate(async () => {
    const head = async (format: 'pdf' | 'pptx') => {
      const { blob } = await window.__app.exportApi.exportDiagram(format, {})
      return { begins: new TextDecoder('latin1').decode(new Uint8Array(await blob.arrayBuffer()).subarray(0, 4)), bytes: blob.size }
    }
    return { pdf: await head('pdf'), deck: await head('pptx') }
  })
  expect(files.pdf.begins).toBe('%PDF')
  expect(files.deck.begins.slice(0, 2)).toBe('PK')
  expect(files.pdf.bytes).toBeGreaterThan(2000)
  expect(files.deck.bytes).toBeGreaterThan(2000)
  expect(errors).toEqual([])
})

test('the saved 3D model file has a label for each zone but the one whose title is at nought, each painted at the share of its title', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  await layDrawing(page)
  await viewAtRest(page)

  /** For each name: how see-through the file says the material of that label is, as the last number of its base colour; null where the file has no such label. */
  const painted = await page.evaluate(async (names) => {
    const result = await window.__app.exportApi.exportDiagram('glb', {})
    const bytes = new Uint8Array(await result.blob.arrayBuffer())
    const jsonLength = new DataView(bytes.buffer).getUint32(12, true)
    const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength)))
    return Object.fromEntries(
      names.map((name) => {
        const label = json.nodes.find((node: { name?: string; mesh?: number }) => node.name === `${name} label` && node.mesh !== undefined)
        if (!label) return [name, null]
        const material = json.materials[json.meshes[label.mesh].primitives[0].material]
        return [name, material.pbrMetallicRoughness?.baseColorFactor?.[3] ?? 1]
      }),
    )
  }, Object.keys(SHARES))
  expect(Object.keys(painted).filter((name) => painted[name] !== null)).toHaveLength(4)
  for (const [name, share] of Object.entries(SHARES)) {
    if (share === null) expect(painted[name], name).toBeNull()
    else expect(painted[name], name).toBeCloseTo(share, 5)
  }
  expect(errors).toEqual([])
})

/** How far two pixels must lie apart, summed over red, green and blue, to count as letters and not as the grain of a frame. */
const INK = 48

/**
 * Keeps the saved PNG of the drawing as it stands under a name in the page, taken again until two takes one after
 * another show the same picture, and answers how many takes that was.
 */
const keepPicture = (page: Page, name: string): Promise<number> =>
  page.evaluate(
    async ({ name, ink }) => {
      const take = async (): Promise<ImageData> => {
        const { blob } = await window.__app.exportApi.exportDiagram('png', { width: 1280, height: 720, scale: 1, framing: 'whole' })
        const picture = await createImageBitmap(blob)
        const canvas = document.createElement('canvas')
        canvas.width = picture.width
        canvas.height = picture.height
        const context = canvas.getContext('2d')!
        context.drawImage(picture, 0, 0)
        return context.getImageData(0, 0, canvas.width, canvas.height)
      }
      const same = (one: ImageData, other: ImageData): boolean => {
        for (let at = 0; at < one.data.length; at += 4) {
          if (Math.abs(one.data[at] - other.data[at]) + Math.abs(one.data[at + 1] - other.data[at + 1]) + Math.abs(one.data[at + 2] - other.data[at + 2]) > ink) return false
        }
        return true
      }
      let [before, takes] = [await take(), 1]
      for (; takes < 6; takes++) {
        const after = await take()
        const still = same(before, after)
        before = after
        if (still) break
      }
      const kept = ((window as unknown as { titlePictures?: Record<string, ImageData> }).titlePictures ??= {})
      kept[name] = before
      return takes
    },
    { name, ink: INK },
  )

test('a saved PNG shows each title as the stage does: letters where the title is whole, fainter letters at a share, and the bare floor at nought', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  // The same drawing three times: every title whole, the titles as the drawing says them, and no title.
  for (const [name, shares] of [
    ['whole', [1, 1, 1]],
    ['said', [1, 0.4, 0]],
    ['bare', [0, 0, 0]],
  ] as const) {
    await layDrawing(page, shares)
    await viewAtRest(page)
    expect(await keepPicture(page, name), name).toBeLessThan(6)
  }

  /** The boxes of the three titles, west to east, found where the picture with every title whole differs from the bare one: in each, how many pixels of the said picture are letters and how far the strongest lies from the bare floor. */
  const titles = await page.evaluate((ink) => {
    const { whole, said, bare } = (window as unknown as { titlePictures: Record<string, ImageData> }).titlePictures
    const apart = (one: ImageData, other: ImageData, at: number): number => Math.abs(one.data[at] - other.data[at]) + Math.abs(one.data[at + 1] - other.data[at + 1]) + Math.abs(one.data[at + 2] - other.data[at + 2])
    const lettered = new Set<number>()
    let south = 0
    for (let y = 0; y < whole.height; y++) {
      for (let x = 0; x < whole.width; x++) {
        if (apart(whole, bare, (y * whole.width + x) * 4) <= ink) continue
        lettered.add(x)
        south = Math.max(south, y)
      }
    }
    const boxes: Array<[west: number, east: number]> = []
    for (const x of [...lettered].sort((a, b) => a - b)) {
      const last = boxes[boxes.length - 1]
      if (last && x - last[1] <= 40) last[1] = x
      else boxes.push([x, x])
    }
    return boxes.map(([west, east]) => {
      let [letters, strongest] = [0, 0]
      for (let y = 0; y <= south; y++) {
        for (let x = west; x <= east; x++) {
          const far = apart(said, bare, (y * said.width + x) * 4)
          if (far > ink) letters++
          strongest = Math.max(strongest, far)
        }
      }
      return { letters, strongest }
    })
  }, INK)
  expect(titles).toHaveLength(3)
  const [whole, faint, nought] = titles
  expect(whole.letters).toBeGreaterThan(20)
  expect(faint.letters).toBeGreaterThan(0)
  expect(faint.strongest).toBeLessThan(whole.strongest)
  expect(nought.letters).toBe(0)
  expect(errors).toEqual([])
})
