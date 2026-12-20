import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { letGo, openByKeys, said, tabs } from './fileKit.ts'
import { openApp, viewAtRest } from './helpers.ts'

test.use({ viewport: { width: 1280, height: 720 } })

/*
 * A Mermaid state diagram opens as a new diagram: let go on the drawing, or picked in File, Open diagram. The
 * file is made here, a few lines.
 */

/** The model's geometry, which the development server serves as it serves the app. */
const GEOMETRY = '/src/model/geometry.ts'

/** A start, three states, one of them with a description, a state that holds two states and a start of its own, a choice, an end, transitions with words and one note. */
const VOYAGE = [
  'stateDiagram-v2',
  '  [*] --> Docked',
  '  Docked : Tied up at the pier',
  '  Docked --> Sailing : cast off',
  '  state Sailing {',
  '    [*] --> Tacking',
  '    Tacking --> Running',
  '  }',
  '  state Weather <<choice>>',
  '  Sailing --> Weather',
  '  Weather --> Anchored : storm',
  '  Weather --> Docked : calm',
  '  Anchored --> Drydock : hull leaks',
  '  Drydock --> [*]',
  '  note right of Anchored : waits for the wind',
  '',
].join('\n')

const opened = (file: string): string => `Opened “${file}” as a new diagram, laid out by Superglass in its own colours. Left out: 1 note. The Mermaid file stays as it is.`

/**
 * What the drawing in front holds, as the page tells it: its name, its shapes by their kinds and words in the
 * order of the letters, the count of its connectors and of its kept files, whether the two states of the zone
 * stand inside its outline, whether each sign is smaller than every state, and how many signs are a plain dot (no
 * outline: a start) and how many a ringed dot (an outline wider than a state's: an end).
 */
const onStage = (page: Page) =>
  page.evaluate(async (geometry) => {
    const { footprintBounds } = await import(geometry)
    interface Shape {
      label: string
      kind: string
      size: { width: number; depth: number }
      style: { strokeWidth: number }
    }
    interface Bounds {
      minX: number
      maxX: number
      minZ: number
      maxZ: number
    }
    const { doc, dirty } = window.__app.useDoc.getState()
    const shapes = Object.values(doc.nodes as Record<string, Shape>)
    const boundsOf = (label: string): Bounds => footprintBounds(shapes.find((one) => one.label === label))
    const within = (inner: Bounds, outer: Bounds): boolean => inner.minX >= outer.minX && inner.maxX <= outer.maxX && inner.minZ >= outer.minZ && inner.maxZ <= outer.maxZ
    const area = (one: Shape): number => one.size.width * one.size.depth
    const states = shapes.filter((one) => one.kind === 'roundedBox')
    const signs = shapes.filter((one) => one.kind === 'ellipse')
    return {
      name: doc.name as string,
      shapes: shapes.map((one) => `${one.kind} ${one.label}`.trim()).sort(),
      connectors: Object.keys(doc.edges).length,
      files: Object.keys(doc.files ?? {}).length,
      unsaved: dirty as boolean,
      insideTheZone: ['Tacking', 'Running'].map((label) => within(boundsOf(label), boundsOf('Sailing'))),
      signsAreSmaller: signs.every((sign) => states.every((state) => area(sign) < area(state))),
      plainDots: signs.filter((sign) => sign.style.strokeWidth === 0).length,
      ringedDots: signs.filter((sign) => states.every((state) => sign.style.strokeWidth > state.style.strokeWidth)).length,
    }
  }, GEOMETRY)

/** The diagram that the state diagram opens as, under the name of its file. */
const voyage = (name: string) => ({
  name,
  shapes: ['diamond', 'ellipse', 'ellipse', 'ellipse', 'roundedBox Anchored', 'roundedBox Drydock', 'roundedBox Running', 'roundedBox Tacking', 'roundedBox Tied up at the pier', 'zone Sailing'],
  connectors: 9,
  files: 0,
  unsaved: true,
  insideTheZone: [true, true],
  signsAreSmaller: true,
  plainDots: 2,
  ringedDots: 1,
})

for (const [ui, shell] of [
  ['the classic UI', 'full'],
  ['the simple UI', 'lean'],
] as const) {
  test(`in ${ui} a Mermaid state diagram that is let go on the drawing opens as a new diagram in a tab of its own, and File, Open diagram opens it too`, async ({ page }) => {
    const asked: string[] = []
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await viewAtRest(page)
    const first = await page.evaluate(() => window.__app.useDoc.getState().doc.name as string)
    page.on('request', (request) => void asked.push(request.url()))

    await letGo(page, [{ name: 'voyage.mmd', text: VOYAGE }])
    await expect(said(page, shell, 'voyage.mmd')).toContainText(opened('voyage.mmd'), { timeout: 60_000 })
    await viewAtRest(page)
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(voyage('voyage'))
    expect(await tabs(page)).toEqual([first, 'voyage*'])
    // Nothing was asked on the way: no dialog stands.
    await expect(page.locator('[role="dialog"], [role="alertdialog"]')).toHaveCount(0)

    // Picked in Open, the file under the other ending opens the same way.
    await openByKeys(page, 'second.mermaid', VOYAGE)
    await expect(said(page, shell, 'second.mermaid')).toContainText(opened('second.mermaid'), { timeout: 60_000 })
    await viewAtRest(page)
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(voyage('second'))
    expect(asked.filter((url) => !url.startsWith(new URL(page.url()).origin))).toEqual([])
    expect(errors).toEqual([])
  })
}
