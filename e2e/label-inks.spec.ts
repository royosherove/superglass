import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { WIREFRAME_COMMAND } from '../src/commands/defs/wireframeWords.ts'
import { openApp } from './helpers.ts'

/**
 * The words of a note in two inks: a file says `inks: "shell"` on the style of a note, and the stage draws each
 * command in the colour of the text with its sign in an accent ink and each answer in a softer ink, in the flat
 * view and in 3D alike. A note that says no such word is one ink, so is one that says a word of a later build,
 * and so is one whose label holds a tab. Every word here is of a made-up bakery.
 */

const LINES = '$ bakery status\ntwo ovens warm\n$ bakery bake rye\n12 loaves by noon'
const TABBED = '$ ls\nrye\twheat'
const look = { fill: '#1d1f24', font: 'mono', prompt: '$' }

/** A drawing written by hand: four dark notes in the monospace font, each with a prompt. */
const SHOP = JSON.stringify({
  format: 'superglass',
  version: 1,
  id: 'd_shop',
  name: 'Shop',
  layers: [{ id: 'l_floor', name: 'Floor', visible: true, locked: false, color: '#5b8cff' }],
  groundLayerId: 'l_floor',
  nodes: {
    inked: { layerId: 'l_floor', kind: 'note', label: LINES, position: { x: 0, z: 0 }, style: { ...look, inks: 'shell' } },
    plain: { layerId: 'l_floor', kind: 'note', label: LINES, position: { x: 460, z: 0 }, style: look },
    later: { layerId: 'l_floor', kind: 'note', label: LINES, position: { x: 0, z: 300 }, style: { ...look, inks: 'rainbow' } },
    tabbed: { layerId: 'l_floor', kind: 'note', label: TABBED, position: { x: 460, z: 300 }, style: { ...look, inks: 'shell' } },
  },
  edges: {},
  views: [],
})

/** Opens a drawing's file as a person does: File, Open diagram, and the file in the chooser. */
async function openFile(page: Page, file: string): Promise<void> {
  await page.getByRole('menubar').getByRole('menuitem', { name: 'File', exact: true }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('menuitem', { name: /^Open diagram(?! in a new tab)/ }).click()
  await (await chooser).setFiles({ name: 'shop.superglass.json', mimeType: 'application/json', buffer: Buffer.from(file) })
}

interface WordsDrawn {
  /** The runs of colour that the text renderer was handed, by the index where each starts; null for one ink. */
  ranges: Record<string, number> | null
  /** Whether the renderer laid a colour for each sign that it drew. */
  coloured: boolean
}

/** Every text of the stage that the text renderer drew with these words. */
const wordsDrawn = (page: Page, words: string): Promise<WordsDrawn[]> =>
  page.evaluate((text) => {
    type Drawn = { text?: string; colorRanges?: Record<string, number> | null; textRenderInfo?: { glyphColors?: unknown } | null; traverse(visit: (one: Drawn) => void): void }
    const found: WordsDrawn[] = []
    ;(window.__app.bridge.root!.scene as unknown as Drawn).traverse((one) => {
      if (one.text === text && one.textRenderInfo) found.push({ ranges: one.colorRanges ?? null, coloured: !!one.textRenderInfo.glyphColors })
    })
    return found
  }, words)

/** How many of them wear runs of colour, once all `count` are drawn; -1 until then. */
const inked = async (page: Page, count: number): Promise<number> => {
  const drawn = await wordsDrawn(page, LINES)
  return drawn.length === count ? drawn.filter((one) => one.ranges !== null && one.coloured).length : -1
}

for (const mode of ['2d', '3d']) {
  test(`a note whose style says the inks of a shell wears them in the ${mode} view, and no other note does`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=${mode}`)
    await openFile(page, SHOP)
    await expect.poll(() => inked(page, 3)).toBe(1)
    // Two commands, each with its sign, and their answers: a run starts at each sign, behind it and at each answer.
    const ranges = (await wordsDrawn(page, LINES)).find((one) => one.ranges !== null)?.ranges ?? {}
    expect(Object.keys(ranges).map(Number)).toEqual([0, 1, 16, 31, 32, 49])
    const [sign, command, answer] = [ranges[0], ranges[1], ranges[16]]
    expect([ranges[31], ranges[32], ranges[49]]).toEqual([sign, command, answer])
    expect(new Set([sign, command, answer]).size).toBe(3)
    // The sign is green: its middle byte is the largest.
    expect((sign >> 8) & 255).toBeGreaterThan(Math.max((sign >> 16) & 255, sign & 255))
    // The words with a tab are painted by the fonts of the system: the text renderer draws none of them.
    expect(await wordsDrawn(page, TABBED)).toEqual([])
    // A word that this build does not draw gives the note one ink back.
    await page.evaluate(() => window.__app.useDoc.getState().updateNodes(['inked'], { style: { inks: 'rainbow' } }))
    await expect.poll(() => inked(page, 3)).toBe(0)
    await page.evaluate(() => window.__app.useDoc.getState().updateNodes(['inked'], { style: { inks: 'shell' } }))
    await expect.poll(() => inked(page, 3)).toBe(1)
    expect(errors).toEqual([])
  })
}

test('in a wireframe the answers on a dark box are inked for the white canvas behind its wash, and for its fill again when it is solid', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=3d')
  await page.evaluate(
    ({ label, style }) => {
      const store = window.__app.useDoc.getState()
      store.newDocument('Shop')
      const layerId = window.__app.useDoc.getState().doc.layers[0].id
      store.addNode({ id: 'crate', layerId, kind: 'box', x: 0, z: 0, label, style })
      store.apply((d: { settings: { background: string } }) => void (d.settings.background = '#ffffff'))
      store.setShapeTheme('hand-drawn')
      window.__app.bridge.camera.fit('all', { animate: false })
    },
    { label: LINES, style: { ...look, inks: 'shell' } },
  )
  /** The ink of the first answer, once the words are drawn in runs of colour. */
  const answer = async (): Promise<number | undefined> => (await wordsDrawn(page, LINES)).find((one) => one.ranges !== null)?.ranges?.[16]
  await expect.poll(async () => typeof (await answer())).toBe('number')
  const onFill = (await answer())!
  await page.evaluate((command) => window.__app.runCommand(command), WIREFRAME_COMMAND)
  // A grey that reads on white is darker than one that reads on the dark fill.
  await expect.poll(async () => (((await answer()) ?? onFill) >> 8) & 255).toBeLessThan((onFill >> 8) & 255)
  await page.evaluate((command) => window.__app.runCommand(command), WIREFRAME_COMMAND)
  await expect.poll(answer).toBe(onFill)
  expect(errors).toEqual([])
})

/** The SVG that the app saves of the open drawing. */
const savedSvg = (page: Page): Promise<string> => page.evaluate(async () => (await window.__app.exportApi.exportDiagram('svg')).blob.text())

/** The stretches of a saved SVG that say a fill of their own: the fill and the words of each, in the order of the file. */
const stretchesOf = (svg: string): [fill: string, words: string][] => Array.from(svg.matchAll(/<tspan fill="(#[0-9a-f]{6})">([^<]*)<\/tspan>/g), (found) => [found[1], found[2]])

/** How many pixels of each of these colours the browser paints when it draws the SVG at three times its size. */
const paintedIn = (page: Page, svg: string, colours: string[]): Promise<number[]> =>
  page.evaluate(
    async ({ file, inks }) => {
      const image = new Image()
      image.src = URL.createObjectURL(new Blob([file], { type: 'image/svg+xml' }))
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth * 3
      canvas.height = image.naturalHeight * 3
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
      const wanted = inks.map((ink) => [1, 3, 5].map((at) => parseInt(ink.slice(at, at + 2), 16)))
      const counts = inks.map(() => 0)
      for (let at = 0; at < data.length; at += 4) {
        const found = wanted.findIndex(([r, g, b]) => data[at] === r && data[at + 1] === g && data[at + 2] === b)
        if (found >= 0) counts[found]++
      }
      return counts
    },
    { file: svg, inks: colours },
  )

test('a saved SVG wears the inks of the stage: each stretch a span in the text of its line, painted by a browser in its ink', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await openFile(page, SHOP)
  await expect.poll(() => inked(page, 3)).toBe(1)
  const ranges = (await wordsDrawn(page, LINES)).find((one) => one.ranges !== null)?.ranges ?? {}

  const svg = await savedSvg(page)
  const stretches = stretchesOf(svg)
  // One note wears inks: the sign, the command and the answer, twice. The note is narrow and its lines wrap: the rest
  // of a command is a line in the colour of the text alone, and both pieces of the last answer wear its ink.
  expect(stretches.map(([, words]) => words)).toEqual(['$ ', 'bakery', 'two ovens warm', '$ ', 'bakery bake', '12 loaves by', 'noon'])
  const [sign, command, answer] = stretches.map(([fill]) => fill)
  expect(stretches.map(([fill]) => fill)).toEqual([sign, command, answer, sign, command, answer, answer])
  // They are the inks that the stage was handed at the same letters.
  const onStage = await page.evaluate(
    async (runs) => (await import('/src/look/labelInks.ts' as string)).asColorRanges(runs) as Record<string, number>,
    [sign, command, answer].map((colour, at) => ({ start: [0, 1, 16][at], colour })),
  )
  expect(onStage).toEqual({ 0: ranges[0], 1: ranges[1], 16: ranges[16] })
  // A line keeps its one text element and the width that the app reckoned for it.
  const lines = svg.match(/<text [^>]*textLength="[^"]*"[^>]*>(?:<tspan fill="#[0-9a-f]{6}">[^<]*<\/tspan>)+<\/text>/g) ?? []
  expect(lines).toHaveLength(5)
  // A browser that draws the file paints the sign and the answers in their inks.
  const [signs, answers] = await paintedIn(page, svg, [sign, answer])
  expect(signs).toBeGreaterThan(20)
  expect(answers).toBeGreaterThan(signs)

  // With a word that this build does not draw the file is one ink, as the stage is.
  await page.evaluate(() => window.__app.useDoc.getState().updateNodes(['inked'], { style: { inks: 'rainbow' } }))
  await expect.poll(() => inked(page, 3)).toBe(0)
  const plain = await savedSvg(page)
  expect(stretchesOf(plain)).toEqual([])
  expect(await paintedIn(page, plain, [sign, answer])).toEqual([0, 0])
  expect(errors).toEqual([])
})
