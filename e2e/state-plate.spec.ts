import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/*
 * The key "States" in a picture of the stage: a PNG of a drawing in which a shape has a state carries, at its
 * bottom left, the plate that says what the marks on the shapes mean, in the Basic interface too. A drawing
 * with no state gives the picture it gave before.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** What is read of the corner of a picture where the plate stands. */
interface Corner {
  /** How many of its pixels are as light as the words and the marks of the plate. */
  light: number
  /** Every pixel of it, as one number: two corners that are the same picture say the same. */
  sum: number
}

/** The lower left corner of a PNG of the stage as the page exports it: as wide as the plate may be, as tall as a key of three states. */
const cornerOfPicture = (page: Page): Promise<Corner> =>
  page.evaluate(async () => {
    const { blob } = await window.__app.exportApi.exportDiagram('png', { width: 1280, height: 720, scale: 1 })
    const bitmap = await createImageBitmap(blob)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const pen = canvas.getContext('2d', { willReadFrequently: true })!
    pen.drawImage(bitmap, 0, 0)
    const { data } = pen.getImageData(16, bitmap.height - 16 - 84, 240, 84)
    let light = 0
    let sum = 0
    for (let at = 0; at < data.length; at += 4) {
      if (data[at] > 235 && data[at + 1] > 235 && data[at + 2] > 235) light += 1
      sum += data[at] + data[at + 1] * 3 + data[at + 2] * 7
    }
    return { light, sum }
  })

/** Gives the first three shapes of the drawing a state in one step: two planned, one built. */
const stateThree = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const store = window.__app.useDoc.getState()
    const [first, second, third] = Object.values(store.doc.nodes as Record<string, { id: string; kind: string }>).filter((node) => node.kind !== 'zone')
    store.updateNodes([first.id, second.id], { state: 'planned' })
    store.updateNode(third.id, { state: 'built' })
  })

for (const [name, query] of [
  ['Basic', 'sample=layered-system&app=basic&mode=2d'],
  ['AI factory', 'sample=ai-software-factory&mode=2d'],
] as const) {
  test(`a PNG of a drawing with states carries the key States at its bottom left in ${name}, and a drawing with none the picture of before`, async ({ page }) => {
    const errors = await openApp(page, query)
    await viewAtRest(page)
    const bare = await cornerOfPicture(page)

    await stateThree(page)
    await viewAtRest(page)
    const keyed = await cornerOfPicture(page)
    // The name of the block, two words, two counts and the light plates of two marks, on a dark panel that covers what was there.
    expect(keyed.light).toBeGreaterThan(bare.light + 150)

    // Undo takes the states off: the corner is the picture it was.
    await page.evaluate(() => window.__app.runCommand('edit.undo'))
    await page.evaluate(() => window.__app.runCommand('edit.undo'))
    await viewAtRest(page)
    expect(await cornerOfPicture(page)).toEqual(bare)
    expect(errors).toEqual([])
  })
}
