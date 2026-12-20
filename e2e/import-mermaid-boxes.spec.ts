import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { letGo, openByKeys, said, tabs } from './fileKit.ts'
import { openApp, viewAtRest } from './helpers.ts'

test.use({ viewport: { width: 1280, height: 720 } })

/*
 * A Mermaid entity relationship diagram and a Mermaid class diagram open as a new diagram of boxes with their
 * lines: the first let go on the drawing, the second picked in File, Open diagram. Both files are made here.
 */

/** More attributes than a box keeps lines. */
const SLOTS = 23
/** The lines that a box keeps under its name. */
const KEPT = 20

/** Three entities, two of them with attributes, one with more attributes than a box keeps, and two relationships with words. */
const DEPOT = [
  'erDiagram',
  '  DEPOT ||--o{ CRATE : holds',
  '  CRATE }o..|| PIER : "leaves from"',
  '  DEPOT {',
  '    string name PK',
  '    int doors',
  '  }',
  '  CRATE {',
  ...Array.from({ length: SLOTS }, (_, at) => `    int slot${at + 1}`),
  '  }',
  '',
].join('\n')

/** Three classes with fields and methods, an inheritance, a composition, a dashed arrow and one note. */
const FLEET = [
  'classDiagram',
  '  class Vessel {',
  '    +String name',
  '    +sail() void',
  '  }',
  '  class Tug {',
  '    +int pull',
  '  }',
  '  class Hull {',
  '    -int plates',
  '  }',
  '  Vessel <|-- Tug',
  '  Vessel *-- Hull : has',
  '  Tug ..> Hull : checks',
  '  note for Tug "works the harbour"',
  '',
].join('\n')

/** An element of a page, written where a type stands: its angle signs are made here from their numbers. */
const ELEMENT = `${String.fromCodePoint(60)}img src=x onerror=alert(1)${String.fromCodePoint(62)}`

/** Two classes under the second header word: types between angle signs, an element written as a type, an annotation after a name, a name between backticks and numbers at the ends of both relations. */
const YARD = [
  'classDiagram-v2',
  '  class Rack <<interface>> {',
  '    +List<Crate> crates',
  '    +find(id) Optional<Crate>',
  `    +${ELEMENT} sign`,
  '  }',
  '  class `Crate Lift`',
  '  Rack "1" --> "*" `Crate Lift` : feeds',
  '  `Crate Lift` "0..1" ..> Rack',
  '',
].join('\n')

/** Two entities in a group, their relationship written in words, and an attribute whose type stands between angle signs. */
const PIERS = [
  'erDiagram',
  '  subgraph harbour',
  '    PIER only one to zero or more BERTH : has',
  '    BERTH {',
  '      array<string> tags',
  '    }',
  '  end',
  '',
].join('\n')

const OPENED = 'as a new diagram, laid out by Superglass in its own colours. Left out: '
const STAYS = 'The Mermaid file stays as it is.'

/**
 * What the drawing in front holds, as the page tells it: its name, its boxes by the lines of their labels in the
 * order of their names, the depth of each, the count of its connectors and of its kept files, and whether it has
 * unsaved changes.
 */
const onStage = (page: Page) =>
  page.evaluate(() => {
    interface Shape {
      label: string
      kind: string
      size: { depth: number }
    }
    const { doc, dirty } = window.__app.useDoc.getState()
    const shapes = Object.values(doc.nodes as Record<string, Shape>).sort((one, other) => (one.label < other.label ? -1 : 1))
    return {
      name: doc.name as string,
      kinds: [...new Set(shapes.map((one) => one.kind))],
      boxes: shapes.map((one) => one.label.split('\n')),
      depths: shapes.map((one) => one.size.depth),
      connectors: Object.keys(doc.edges).length,
      files: Object.keys(doc.files ?? {}).length,
      unsaved: dirty as boolean,
    }
  })

/** The drawing once what is read of it stands still: read twice with a frame between, the same both times. */
async function settled(page: Page): Promise<Awaited<ReturnType<typeof onStage>>> {
  let held = await onStage(page)
  await expect
    .poll(
      async () => {
        const before = held
        held = await onStage(page)
        return JSON.stringify(before) === JSON.stringify(held)
      },
      { timeout: 60_000 },
    )
    .toBe(true)
  return held
}

for (const [ui, shell] of [
  ['the classic UI', 'full'],
  ['the simple UI', 'lean'],
] as const) {
  test(`in ${ui} a Mermaid entity relationship diagram that is let go on the drawing opens as a new diagram in a tab of its own with each entity one box of its lines, and File, Open diagram opens a class diagram the same way`, async ({ page }) => {
    const asked: string[] = []
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await viewAtRest(page)
    const first = await page.evaluate(() => window.__app.useDoc.getState().doc.name as string)
    page.on('request', (request) => void asked.push(request.url()))

    await letGo(page, [{ name: 'depot.mmd', text: DEPOT }])
    await expect(said(page, shell, 'depot.mmd')).toContainText(`Opened “depot.mmd” ${OPENED}`, { timeout: 60_000 })
    await expect(said(page, shell, 'depot.mmd')).toContainText('the lines of 1 box, cut short')
    await expect(said(page, shell, 'depot.mmd')).toContainText(STAYS)
    await viewAtRest(page)
    await expect.poll(async () => (await onStage(page)).name, { timeout: 60_000 }).toBe('depot')
    const depot = await settled(page)
    expect(depot).toMatchObject({ name: 'depot', kinds: ['box'], connectors: 2, files: 0, unsaved: true })
    expect(depot.boxes).toEqual([['CRATE', ...Array.from({ length: KEPT }, (_, at) => `int slot${at + 1}`)], ['DEPOT', 'string name PK', 'int doors'], ['PIER']])
    // Each box is deep enough for its lines: deeper than the box of a name alone, and the long one the deepest.
    const [crate, twoLines, bare] = depot.depths
    expect(twoLines).toBeGreaterThan(bare)
    expect(crate).toBeGreaterThan(twoLines)
    expect(await tabs(page)).toEqual([first, 'depot*'])
    // Nothing was asked on the way: no dialog stands.
    await expect(page.locator('[role="dialog"], [role="alertdialog"]')).toHaveCount(0)

    // Picked in Open, a class diagram under the other ending opens the same way.
    await openByKeys(page, 'fleet.mermaid', FLEET)
    await expect(said(page, shell, 'fleet.mermaid')).toContainText(`Opened “fleet.mermaid” ${OPENED}1 note. ${STAYS}`, { timeout: 60_000 })
    await viewAtRest(page)
    await expect.poll(async () => (await onStage(page)).name, { timeout: 60_000 }).toBe('fleet')
    const fleet = await settled(page)
    expect(fleet).toMatchObject({ name: 'fleet', kinds: ['box'], connectors: 3, files: 0 })
    expect(fleet.boxes).toEqual([['Hull', '-int plates'], ['Tug', '+int pull'], ['Vessel', '+String name', '+sail() void']])
    expect(asked.filter((url) => !url.startsWith(new URL(page.url()).origin))).toEqual([])
    expect(errors).toEqual([])
  })
}

test('a Mermaid class diagram with types between angle signs and numbers at the ends of its relations, and an entity diagram with a group and a relationship in words, open with the lines of their boxes as they are written', async ({ page }) => {
  const asked: string[] = []
  let dialogs = 0
  const errors = await openApp(page, 'sample=tiny&mode=2d&theme=dark')
  await viewAtRest(page)
  page.on('request', (request) => void asked.push(request.url()))
  page.on('dialog', (dialog) => {
    dialogs++
    void dialog.dismiss()
  })
  const elements = () => page.locator('img, script, iframe').count()
  const before = await elements()

  await letGo(page, [{ name: 'yard.mmd', text: YARD }])
  await expect(said(page, 'full', 'yard.mmd')).toContainText(`Opened “yard.mmd” ${OPENED}`, { timeout: 60_000 })
  await expect(said(page, 'full', 'yard.mmd')).toContainText('the numbers at the ends of 2 relations')
  await viewAtRest(page)
  await expect.poll(async () => (await onStage(page)).name, { timeout: 60_000 }).toBe('yard')
  const yard = await settled(page)
  expect(yard).toMatchObject({ name: 'yard', kinds: ['box'], connectors: 2, files: 0 })
  // Every line is the text of the file: a type keeps its angle signs, and an element written as one is letters.
  expect(yard.boxes).toEqual([['Crate Lift'], ['Rack', '<<interface>>', '+List<Crate> crates', '+find(id) Optional<Crate>', `+${ELEMENT} sign`]])

  await openByKeys(page, 'piers.mermaid', PIERS)
  await expect(said(page, 'full', 'piers.mermaid')).toContainText(`Opened “piers.mermaid” ${OPENED}`, { timeout: 60_000 })
  await viewAtRest(page)
  await expect.poll(async () => (await onStage(page)).name, { timeout: 60_000 }).toBe('piers')
  const piers = await settled(page)
  // The group draws nothing and the word that ends it is no box.
  expect(piers).toMatchObject({ name: 'piers', kinds: ['box'], connectors: 1, files: 0 })
  expect(piers.boxes).toEqual([['BERTH', 'array<string> tags'], ['PIER']])

  // No line became an element of the page, nothing was asked outside it and no dialog came.
  expect(await elements()).toBe(before)
  expect(dialogs).toBe(0)
  expect(asked.filter((url) => !url.startsWith(new URL(page.url()).origin))).toEqual([])
  expect(errors).toEqual([])
})
