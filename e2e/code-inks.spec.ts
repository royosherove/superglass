import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { lastNodeIds, nodeCount, openApp } from './helpers.ts'

/**
 * A new Code block shows each comment, each quoted text and each number in an ink of its own, in the flat view
 * and in 3D, on its pale ground and on a dark one; a Code block of a drawing that was saved before is one ink,
 * and so is one whose label holds a tab; a saved SVG says the same inks. Every line is of a made-up bakery.
 */

const LINES = ['trays = 12 // warm', 'bread = "rye"']
const LABEL = LINES.join('\n')
/** Where the runs of `LABEL` start: its words, the number, the comment, the words of the second line, the quoted text. */
const STARTS = [0, LABEL.indexOf('12'), LABEL.indexOf(' //'), LABEL.indexOf('bread'), LABEL.indexOf('"')]
const TABBED = `loaves = 7${String.fromCodePoint(9)}// by noon`
const DARK = '#1d1f24'

/** Every text of the stage that the text renderer drew with these words: the runs of colour that it was handed, by the index where each starts; null for one ink. */
const wordsDrawn = (page: Page, words: string): Promise<Array<Record<string, number> | null>> =>
  page.evaluate((text) => {
    type Drawn = { text?: string; colorRanges?: Record<string, number> | null; textRenderInfo?: { glyphColors?: unknown } | null; traverse(visit: (one: Drawn) => void): void }
    const found: Array<Record<string, number> | null> = []
    ;(window.__app.bridge.root!.scene as unknown as Drawn).traverse((one) => {
      if (one.text === text && one.textRenderInfo) found.push(one.textRenderInfo.glyphColors ? (one.colorRanges ?? null) : null)
    })
    return found
  }, words)

/** The runs of the one text of the stage with the words of `LABEL` that wears runs; nothing until exactly `inked` of `count` drawn texts wear them. */
async function runsOf(page: Page, count = 1, inked = 1): Promise<Record<string, number> | undefined> {
  const drawn = await wordsDrawn(page, LABEL)
  const wearing = drawn.filter((ranges) => ranges !== null)
  return drawn.length === count && wearing.length === inked ? (wearing[0] ?? {}) : undefined
}

const bytes = (colour: number): [red: number, green: number, blue: number] => [(colour >> 16) & 255, (colour >> 8) & 255, colour & 255]

/** The four colours of the runs of `LABEL` are the words, an amber number, a grey comment and a green quoted text. */
function expectInksOfCode(ranges: Record<string, number>): void {
  expect(Object.keys(ranges).map(Number)).toEqual(STARTS)
  const [words, number, comment, wordsAgain, quoted] = STARTS.map((start) => ranges[start])
  expect(wordsAgain).toBe(words)
  expect(new Set([words, number, comment, quoted]).size).toBe(4)
  const [[numberRed, numberGreen, numberBlue], [commentRed, , commentBlue], [quotedRed, quotedGreen, quotedBlue]] = [bytes(number), bytes(comment), bytes(quoted)]
  expect(numberRed).toBeGreaterThan(numberGreen)
  expect(numberGreen).toBeGreaterThan(numberBlue)
  expect(quotedGreen).toBeGreaterThan(Math.max(quotedRed, quotedBlue))
  expect(Math.abs(commentRed - commentBlue)).toBeLessThan(numberRed - numberBlue)
}

for (const mode of ['2d', '3d']) {
  test(`a new Code block taken from the list after "/" wears the inks of code in the ${mode} view, on its pale ground and on a dark one`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=${mode}&shell=lean`)
    const before = await nodeCount(page)
    await page.keyboard.press('/')
    await page.keyboard.type('code block')
    await expect(page.locator('[role="dialog"] [role="option"][aria-selected="true"]')).toContainText('Code block')
    await page.keyboard.press('Enter')
    await expect.poll(() => nodeCount(page)).toBe(before + 1)
    await expect(page.locator('[data-testid="label-editor"] textarea')).toBeFocused()
    for (const [at, line] of LINES.entries()) {
      if (at > 0) await page.keyboard.press('Shift+Enter')
      await page.keyboard.type(line)
    }
    await page.keyboard.press('Enter')
    const [id] = await lastNodeIds(page, 1)
    await expect.poll(async () => typeof (await runsOf(page))).toBe('object')
    const onPale = (await runsOf(page))!
    expectInksOfCode(onPale)

    await page.evaluate(({ shape, fill }) => window.__app.useDoc.getState().updateNodes([shape], { style: { fill } }), { shape: id, fill: DARK })
    await expect.poll(async () => (await runsOf(page))?.[STARTS[1]] ?? onPale[STARTS[1]]).not.toBe(onPale[STARTS[1]])
    const onDark = (await runsOf(page))!
    expectInksOfCode(onDark)
    // An ink that reads on the dark ground is lighter than its like on the pale one.
    for (const start of STARTS.slice(1, 3)) expect(bytes(onDark[start])[0]).toBeGreaterThan(bytes(onPale[start])[0])
    expect(errors).toEqual([])
  })
}

const pale = { fill: '#dfe5ee', font: 'mono' }
const block = (label: string, x: number, style: Record<string, string>) => ({ layerId: 'l_floor', kind: 'note', concept: 'text-blocks-code-block', label, position: { x, z: 0 }, size: { width: 420, depth: 180 }, style })

/** A drawing written by hand: a Code block as it was saved before, one that says the inks of code, and one that says them over a label with a tab. */
const SHOP = JSON.stringify({
  format: 'superglass',
  version: 1,
  id: 'd_shop',
  name: 'Shop',
  layers: [{ id: 'l_floor', name: 'Floor', visible: true, locked: false, color: '#5b8cff' }],
  groundLayerId: 'l_floor',
  nodes: { before: block(LABEL, 0, pale), inked: block(LABEL, 460, { ...pale, inks: 'code' }), tabbed: block(TABBED, 920, { ...pale, inks: 'code' }) },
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

test('a Code block of a file saved before wears no inks, one whose label holds a tab is one colour, and the saved SVG says the inks of the one that wears them', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await openFile(page, SHOP)
  // Two blocks hold the same lines: the one that says the word wears runs, the one of before wears none.
  await expect.poll(async () => typeof (await runsOf(page, 2))).toBe('object')
  expectInksOfCode((await runsOf(page, 2))!)
  // The words with a tab are painted by the fonts of the system, in one colour: the text renderer draws none of them.
  expect(await wordsDrawn(page, TABBED)).toEqual([])
  const said = (): Promise<Array<string | null>> => page.evaluate(() => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ style: { inks?: string } }>).map((node) => node.style.inks ?? null))
  expect(await said()).toEqual([null, 'code', 'code'])

  const svg: string = await page.evaluate(async () => (await window.__app.exportApi.exportDiagram('svg')).blob.text())
  const stretches = Array.from(svg.matchAll(/<tspan fill="(#[0-9a-f]{6})">([^<]*)<\/tspan>/g), (found) => [found[1], found[2].replaceAll('&quot;', '"')])
  expect(stretches.map(([, words]) => words)).toEqual(['trays = ', '12 ', '// warm', 'bread = ', '"rye"'])
  const [words, number, comment, wordsAgain, quoted] = stretches.map(([fill]) => fill)
  expect([wordsAgain, number, comment, quoted]).toEqual([words, '#8a4a06', '#566170', '#12703f'])
  expect(errors).toEqual([])
})
