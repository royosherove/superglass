import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import type { Object3D } from 'three'
import { openApp } from './helpers.ts'
import { TECH } from '../src/name.mjs'
import { wordsComingMark } from '../src/scene/nodes/wordsComing.ts'

/**
 * When a drawing opens, the names of its shapes come as soon as their font is read, and so do the names on its
 * layers' tabs and the texts on its connectors. React puts whatever replaces a shown place-holder on the stage
 * only once its clock has gone 300 ms past the place-holder's coming, and these words do not wait for that. The
 * page's clock is in the case's hand: it goes on by small steps while the app starts and stands still from the
 * moment the shapes are on the stage, so the words can only come if nothing waits for that clock. What is due at
 * once still runs: the text renderer draws a font's letters in a turn of the page that a timer of 0 ms asks for.
 * No span of real time is held: the case says the same on a busy machine.
 */

/** Where the browser keeps the drawing that is open. */
const KEPT_UNDER = `${TECH.browserPrefix.written}autosave.v1`
/** The mark of an object that stands where words are still to come. */
const [COMING] = Object.keys(wordsComingMark(0))
/** One step of the page's clock while the app starts, in ms. */
const STEP = 4
/** A shape whose name is set in the regular font: in the tiny example with it, nothing but that name asks for the font. */
const ARTWORK = 'aws-res-glue-crawler'
/** A text for a connector of the tiny example, which has none. */
const CONNECTOR_TEXT = 'asks for a review'

interface Named {
  label: string
}

interface OtherTexts {
  /** How many place-holders stand anywhere on the stage. */
  placeHolders: number
  /** The words on the layers' tabs. */
  tabs: string[]
  /** The words on connectors. */
  connectors: string[]
}

interface Names {
  /** How many names still stand as place-holders. */
  placeHolders: number
  /** The words that are on the stage under the shapes, laid out or not. */
  words: string[]
}

const shapesOnStage = (page: Page): Promise<number> =>
  page.evaluate(() => {
    let shapes = 0
    window.__app?.bridge?.root?.scene.traverse((object: Object3D) => {
      if (object.name.startsWith('node:')) shapes++
    })
    return shapes
  })

const namesOfTheDrawing = (page: Page): Promise<string[]> =>
  page.evaluate(() => (Object.values(window.__app.useDoc.getState().doc.nodes) as Named[]).map((node) => node.label).filter((label) => label !== '').sort())

const namesOnStage = (page: Page): Promise<Names> =>
  page.evaluate((coming) => {
    const names: Names = { placeHolders: 0, words: [] }
    const { bridge, useDoc } = window.__app
    for (const id of Object.keys(useDoc.getState().doc.nodes)) {
      bridge.root!.scene.getObjectByName(`node:${id}`)?.traverse((object: Object3D) => {
        if (typeof object.userData[coming] === 'number') names.placeHolders++
        const words = (object as Object3D & { text?: unknown }).text
        if (typeof words === 'string') names.words.push(words)
      })
    }
    names.words.sort()
    return names
  }, COMING)

/** The names that the stage has laid out and that are in sight. */
const namesInSight = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const names: string[] = []
    const { bridge, useDoc } = window.__app
    for (const id of Object.keys(useDoc.getState().doc.nodes)) {
      bridge.root!.scene.getObjectByName(`node:${id}`)?.traverse((object: Object3D) => {
        const words = object as Object3D & { text?: unknown; textRenderInfo?: { parameters: { text: string } } | null }
        if (typeof words.text !== 'string' || words.textRenderInfo?.parameters.text !== words.text) return
        let inSight = true
        for (let at: Object3D | null = object; at; at = at.parent) inSight &&= at.visible
        if (inSight) names.push(words.text)
      })
    }
    return names.sort()
  })

/** The texts of the stage that are no shape's name: on the layers' tabs and on connectors. With `whole`, those that are laid out. */
const otherTextsOnStage = (page: Page, whole = false): Promise<OtherTexts> =>
  page.evaluate(
    ([coming, laidOut]) => {
      const texts: OtherTexts = { placeHolders: 0, tabs: [], connectors: [] }
      window.__app.bridge.root!.scene.traverse((object: Object3D) => {
        if (typeof object.userData[coming] === 'number') texts.placeHolders++
        const words = object as Object3D & { text?: unknown; textRenderInfo?: { parameters: { text: string } } | null }
        if (typeof words.text !== 'string' || (laidOut && words.textRenderInfo?.parameters.text !== words.text)) return
        let onTab = false
        let underShape = false
        for (let at: Object3D | null = object; at; at = at.parent) {
          onTab ||= at.name === 'sheet-tab'
          underShape ||= at.name.startsWith('node:')
        }
        if (onTab) texts.tabs.push(words.text)
        else if (!underShape) texts.connectors.push(words.text)
      })
      texts.tabs.sort()
      texts.connectors.sort()
      return texts
    },
    [COMING, whole] as const,
  )

/**
 * Opens the app with the page's clock in the case's hand: the clock goes on by small steps until the shapes are
 * on the stage, and stands still from then on.
 */
async function openedWithTheClockHeld(page: Page, query: string): Promise<string[]> {
  // The page leaves what it showed: the stage that is looked at is this opening's.
  await page.goto('about:blank')
  await page.clock.install()
  await page.clock.pauseAt(Date.now() + 1000)
  let up = false
  const opening = openApp(page, query)
  const isUp = (): void => {
    up = true
  }
  opening.then(isUp, isUp)
  // A page on its way to another address has no stage to look at.
  const shapes = (): Promise<number> => shapesOnStage(page).catch(() => 0)
  while (!up && (await shapes()) === 0) await page.clock.runFor(STEP)
  return opening
}

const clockOfThePage = (page: Page): Promise<number> => page.evaluate(() => performance.now())

/** The names come with the clock standing still; then, with the clock going again, each is laid out and in sight. */
async function namesComeWithoutTheClock(page: Page): Promise<void> {
  const names = await namesOfTheDrawing(page)
  expect(names.length).toBeGreaterThan(0)
  const stoodAt = await clockOfThePage(page)
  const afterWhatIsDue = async (): Promise<Names> => {
    await page.clock.runFor(0)
    return namesOnStage(page)
  }
  await expect.poll(afterWhatIsDue, { message: 'with the clock standing still, the words of the names take the place of their place-holders' }).toEqual({ placeHolders: 0, words: names })
  expect(await clockOfThePage(page)).toBe(stoodAt)
  await page.clock.resume()
  await expect.poll(() => namesInSight(page)).toEqual(names)
}

test('when the tiny example opens, its names come as soon as their font is read: the page\'s clock stands still meanwhile', async ({ page }) => {
  const errors = await openedWithTheClockHeld(page, 'sample=tiny&mode=2d')
  await namesComeWithoutTheClock(page)
  expect(errors).toEqual([])
})

test('so do the names of a kept drawing in which one name alone is set in the regular font', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=2d')
  const example = await page.evaluate(() => window.__app.useDoc.getState().doc)
  // A page whose address names an example keeps nothing: the drawing goes to a page that does, with one artwork shape more.
  await openApp(page, 'mode=2d')
  const artwork = await page.evaluate(
    ([doc, concept]) => {
      const { useDoc } = window.__app
      useDoc.getState().setDocument(doc)
      const id = useDoc.getState().addNode({ concept, layerId: doc.layers[0].id, x: 0, z: 260 }) as string
      const node = useDoc.getState().doc.nodes[id]
      return { kind: node.kind, label: node.label, bold: node.style.bold }
    },
    [example, ARTWORK] as const,
  )
  expect(artwork).toMatchObject({ kind: 'art', bold: false })
  expect(artwork.label).not.toBe('')
  await expect.poll(() => page.evaluate(([key, label]) => window.localStorage.getItem(key)?.includes(label) ?? false, [KEPT_UNDER, artwork.label] as const)).toBe(true)

  const errors = await openedWithTheClockHeld(page, 'mode=2d')
  expect(await namesOfTheDrawing(page)).toContain(artwork.label)
  await namesComeWithoutTheClock(page)
  expect(errors).toEqual([])
})


test('so do the name on a layer\'s tab and the text on a connector of a kept drawing', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=2d')
  const example = await page.evaluate(() => window.__app.useDoc.getState().doc)
  // A page whose address names an example keeps nothing: the drawing goes to a page that does, with a text on one connector.
  await openApp(page, 'mode=2d')
  const tabs = await page.evaluate(
    ([doc, text]) => {
      const { useDoc } = window.__app
      useDoc.getState().setDocument(doc)
      useDoc.getState().updateEdge(Object.keys(doc.edges)[0], { label: text })
      return (useDoc.getState().doc.layers as { name: string }[]).map((layer) => layer.name).sort()
    },
    [example, CONNECTOR_TEXT] as const,
  )
  expect(tabs.length).toBeGreaterThan(0)
  await expect.poll(() => page.evaluate(([key, text]) => window.localStorage.getItem(key)?.includes(text) ?? false, [KEPT_UNDER, CONNECTOR_TEXT] as const)).toBe(true)

  const errors = await openedWithTheClockHeld(page, 'mode=2d')
  const whole: OtherTexts = { placeHolders: 0, tabs, connectors: [CONNECTOR_TEXT] }
  const stoodAt = await clockOfThePage(page)
  const afterWhatIsDue = async (): Promise<OtherTexts> => {
    await page.clock.runFor(0)
    return otherTextsOnStage(page)
  }
  await expect.poll(afterWhatIsDue, { message: 'with the clock standing still, the words of the tab and of the connector take the place of their place-holders' }).toEqual(whole)
  expect(await clockOfThePage(page)).toBe(stoodAt)
  await page.clock.resume()
  await expect.poll(() => otherTextsOnStage(page, true)).toEqual(whole)
  expect(errors).toEqual([])
})
