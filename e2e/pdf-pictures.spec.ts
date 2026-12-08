import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp } from './helpers.ts'

/*
 * What a PDF holds of an SVG picture (src/export/pdf.ts, src/export/flat/pictures.ts): a plain picture keeps its
 * outlines, and a picture that the PDF's converter draws otherwise than the stage goes in as the pixels that the
 * hidden frame drew and packed. The cases read the PDF's own bytes.
 *
 * A frame stands apart only where the browser gives it a process of its own: so this file starts the whole
 * Chromium, as e2e/picture-room.spec.ts does.
 */

test.use({ channel: 'chromium' })

/** The address that holds the text of an SVG picture: its bytes written as base64, as a drawing that is kept holds a picture. */
const addressOf = (text: string): string => `data:image/svg+xml;base64,${Buffer.from(text).toString('base64')}`

const ORANGE = [0xe8, 0x59, 0x0c]
/** A picture that colours its one part by a style sheet of its own: the PDF's converter would draw the part black. */
const BY_A_SHEET = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80" viewBox="0 0 120 80"><style>.mark{fill:#e8590c}</style><rect class="mark" width="120" height="80"/></svg>`
/** A picture with a word past ASCII: the PDF's converter would write other letters. */
const WITH_A_WORD = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80" viewBox="0 0 120 80"><rect width="120" height="80" fill="#1c7ed6"/><text x="10" y="52" font-size="28" fill="#ffffff">Zoë</text></svg>`
/** A plain picture: shapes under a root that names a view box. */
const PLAIN = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80" viewBox="0 0 120 80"><rect width="120" height="80" fill="#2f9e44"/><circle cx="60" cy="40" r="24" fill="#ffd43b"/></svg>`
/** A chart of bars that a sheet of its own colours, each one's own by its number. */
const chart = (number: number): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600"><style>.bar{fill:#1c7ed6}.line{stroke:#e8590c;fill:none}</style><title>Chart ${number}</title>${Array.from({ length: 12 }, (_, at) => `<rect class="bar" x="${40 + at * 45}" y="${520 - ((at * 37 + number * 11) % 400)}" width="30" height="${40 + ((at * 37 + number * 11) % 400)}" rx="4"/>`).join('')}<path class="line" d="M40 300C200 100 300 500 560 120" stroke-width="5"/></svg>`

/** Lays image shapes of so many units a side that hold the addresses, side by side on the open drawing. */
const layIn = (page: Page, side: number, ...addresses: string[]): Promise<void> =>
  page.evaluate(
    ({ pictures, units }) => {
      const state = window.__arch3d.useDoc.getState() as { doc: { layers: Array<{ id: string }> }; addNode: (input: object) => string }
      pictures.forEach((imageSrc, at) => state.addNode({ kind: 'image', layerId: state.doc.layers[0].id, x: at * (units + 30), z: 220, size: { width: units, depth: units }, imageSrc, label: `Mark ${at + 1}` }))
    },
    { pictures: addresses, units: side },
  )

/** What a PDF of the open drawing holds: how long it is, its images with their sizes, and the first pixel of each image, unpacked here in the case. */
interface Made {
  bytes: number
  images: Array<{ width: number; height: number; first: number[] }>
  /** The longest that the page's own thread stayed away from its turns while the PDF was made, in milliseconds. */
  away: number
  said: string[]
}

const madeAsPdf = (page: Page): Promise<Made> =>
  page.evaluate(async () => {
    let longest = 0
    let last = performance.now()
    let counting = true
    const turn = (): void => {
      const now = performance.now()
      longest = Math.max(longest, now - last)
      last = now
      if (counting) setTimeout(turn)
    }
    setTimeout(turn)
    const file = new Uint8Array(await (await window.__arch3d.exportApi.exportDiagram('pdf', {})).blob.arrayBuffer())
    counting = false
    const text = new TextDecoder('latin1').decode(file)
    const images: Made['images'] = []
    const colours = /\/Subtype \/Image\n\/Width (\d+)\n\/Height (\d+)\n\/ColorSpace \/DeviceRGB\n[^]*?\/Length (\d+)\n\/Filter \/FlateDecode\n>>\nstream\n/g
    for (let found = colours.exec(text); found !== null; found = colours.exec(text)) {
      const from = found.index + found[0].length
      const packed = file.slice(from, from + Number(found[3]))
      const pixels = new Uint8Array(await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer())
      images.push({ width: Number(found[1]), height: Number(found[2]), first: [...pixels.subarray(0, 3)] })
    }
    const said = (window.__arch3d.useUI.getState() as { toasts: Array<{ message: string }> }).toasts.map((toast) => toast.message)
    return { bytes: file.length, images, away: longest, said }
  })

/** The longest that a page may stay away from its turns where a case must hold a time at all, in milliseconds: far more than a busy machine takes for what the page does by rule. */
const AWAY_AT_THE_MOST = 5000

test('a picture that a sheet of its own colours and a picture with a word past ASCII are images in a PDF, in the colours of the stage; a plain picture beside them keeps its outlines', async ({ page }) => {
  await openApp(page)
  const without = await madeAsPdf(page)
  await layIn(page, 120, addressOf(BY_A_SHEET), addressOf(WITH_A_WORD), addressOf(PLAIN))

  const pdf = await madeAsPdf(page)
  expect(pdf.images).toHaveLength(without.images.length + 2)
  const [bySheet, withWord] = pdf.images.slice(-2)
  // Twice the picture's place: a picture of 120 by 80 stands 116 units wide on the slab of a shape of 120.
  expect(bySheet).toMatchObject({ width: 232, height: 155, first: ORANGE })
  expect(withWord).toMatchObject({ width: 232, height: 155, first: [0x1c, 0x7e, 0xd6] })
  expect(pdf.said).toEqual([])
})

test('a PDF of five pictures that go in as pixels holds all five, and the page keeps its turns while it is made', async ({ page }) => {
  await openApp(page)
  const without = await madeAsPdf(page)
  await layIn(page, 600, ...[1, 2, 3, 4, 5].map((number) => addressOf(chart(number))))

  const pdf = await madeAsPdf(page)
  expect(pdf.images).toHaveLength(without.images.length + 5)
  // Twice the picture's place: a square picture stands 596 units wide on the slab of a shape of 600.
  expect(pdf.images.slice(-5).map(({ width, height }) => `${width} by ${height}`)).toEqual(Array(5).fill('1192 by 1192'))
  console.log(`a PDF of five pictures as pixels: ${pdf.bytes} bytes; the page was away from its turns for ${Math.round(pdf.away)} ms at the most`)
  expect(pdf.away).toBeLessThan(AWAY_AT_THE_MOST)
  expect(pdf.said).toEqual([])
})
