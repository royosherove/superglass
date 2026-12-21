import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { letGo, openByKeys, said, tabs } from './fileKit.ts'
import { openApp, viewAtRest } from './helpers.ts'

test.use({ viewport: { width: 1280, height: 720 } })

/*
 * A draw.io page that is drawn as a Sankey with wide filled connectors opens as a Sankey: let go on the drawing,
 * or picked in File, Open diagram. The same page with an arrowhead on one band opens as shapes and connectors, as
 * any page does. The message about the Sankey offers one command, which opens the page as shapes and connectors
 * in a tab beside it. The files are made here: a canteen whose till takes in two kinds of sales and pays three costs.
 */

/** The model's reader of the Sankeys of a diagram, which the development server serves as it serves the app. */
const MODEL = '/src/model/sankey.ts'

const cell = (attributes: string, inside: string): string => `<mxCell ${attributes}>${inside}</mxCell>`

/** A filled connector of a width: its body pale green, its rim darker, with the head that is said. */
const ribbon = (width: number, head: string): string => `shape=filledEdge;fillColor=#cfe8d8;strokeColor=#3f7f5a;endArrow=${head};edgeStyle=entityRelationEdgeStyle;strokeWidth=${width}`

/** A band that is tied to the till at one end, with its other end free at a point. */
const band = (id: string, label: string, tie: 'source' | 'target', x: number, y: number, width: number, head = 'none'): string =>
  cell(
    `id="${id}" value="${label}" style="${ribbon(width, head)}" edge="1" parent="1" ${tie}="till"`,
    `<mxGeometry relative="1" as="geometry"><mxPoint x="${x}" y="${y}" as="${tie === 'source' ? 'targetPoint' : 'sourcePoint'}"/></mxGeometry>`,
  )

/** The canteen: a thin bar 100 tall, 100 in from the left and 100 out to the right. `head`: the head of the band to Produce. */
const canteen = (head = 'none'): string =>
  [
    '<mxfile><diagram name="Page-1"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>',
    cell('id="till" value="Till" style="fillColor=#1f2933;strokeColor=none" vertex="1" parent="1"', '<mxGeometry x="300" y="100" width="6" height="100" as="geometry"/>'),
    band('l', 'Lunch', 'target', 100, 130, 60),
    band('c', 'Catering', 'target', 100, 180, 40),
    band('p', 'Produce', 'source', 500, 110, 45, head),
    band('w', 'Wages', 'source', 500, 150, 35),
    band('g', 'Gas', 'source', 500, 190, 20),
    '</root></mxGraphModel></diagram></mxfile>',
  ].join('')

const asSankey = (file: string): string =>
  `Opened “${file}” as a new diagram. Opened page 1 as a Sankey: 5 bands, 5 bars made at open ends. Its amounts are the widths as drawn, not figures from a table. The draw.io file stays as it is.`

const asAnyPage = (file: string): string => `Opened “${file}” as a new diagram. Left out: 5 connectors that end on no shape. The draw.io file stays as it is.`

/**
 * What the drawing in front holds, as the page tells it: its name, how many Sankeys and the style that the record
 * of each says, the shapes by their names in the order made, each band as from, to and amount, the connectors
 * that are no band, the fill of the bar that was made for Lunch, and whether the bar that carries the most is
 * longer than the one that carries the least.
 */
const onStage = (page: Page) =>
  page.evaluate(async (model) => {
    const { sankeysOf } = await import(model)
    interface Shape {
      label: string
      size: { depth: number }
      style: { fill: string }
    }
    interface Line {
      source: { nodeId: string }
      target: { nodeId: string }
      value?: number
      sankey?: string
    }
    const { doc } = window.__app.useDoc.getState()
    const nodes = doc.nodes as Record<string, Shape>
    const edges = Object.values(doc.edges as Record<string, Line>)
    const named = (label: string): Shape | undefined => Object.values(nodes).find((node) => node.label === label)
    return {
      name: doc.name as string,
      sankeys: sankeysOf(doc).length as number,
      styles: sankeysOf(doc).map((sankey: { style: string }) => sankey.style) as string[],
      bars: Object.values(nodes).map((node) => node.label),
      bands: edges.filter((edge) => edge.sankey !== undefined).map((edge) => [nodes[edge.source.nodeId].label, nodes[edge.target.nodeId].label, edge.value]),
      plainConnectors: edges.filter((edge) => edge.sankey === undefined).length,
      fillOfLunch: named('Lunch')?.style.fill,
      sizedByAmount: (named('Lunch')?.size.depth ?? 0) > (named('Gas')?.size.depth ?? 0),
    }
  }, MODEL)

/** The Sankey style in which a page of wide connectors opens: the usual one, curved bands. */
const STYLE_OF_A_PAGE = 'ribbons'

/** The diagram that the canteen opens as, under the name of its file. */
const flows = (name: string) => ({
  name,
  sankeys: 1,
  styles: [STYLE_OF_A_PAGE],
  bars: ['Lunch', 'Till', 'Catering', 'Produce', 'Wages', 'Gas'],
  bands: [
    ['Lunch', 'Till', 60],
    ['Catering', 'Till', 40],
    ['Till', 'Produce', 45],
    ['Till', 'Wages', 35],
    ['Till', 'Gas', 20],
  ],
  plainConnectors: 0,
  fillOfLunch: '#cfe8d8',
  sizedByAmount: true,
})

for (const [ui, shell] of [
  ['the classic UI', 'full'],
  ['the simple UI', 'lean'],
] as const) {
  test(`in ${ui} a draw.io page of wide filled connectors opens as a Sankey when it is let go on the drawing, and the same page with an arrowhead opens as any page`, async ({ page }) => {
    const asked: string[] = []
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await viewAtRest(page)
    const first = await page.evaluate(() => window.__app.useDoc.getState().doc.name as string)
    page.on('request', (request) => void asked.push(request.url()))

    await letGo(page, [{ name: 'canteen.drawio', text: canteen() }])
    await expect(said(page, shell, 'canteen.drawio')).toContainText(asSankey('canteen.drawio'), { timeout: 60_000 })
    await viewAtRest(page)
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(flows('canteen'))
    expect(await tabs(page)).toEqual([first, 'canteen*'])
    await expect(page.locator('[role="dialog"], [role="alertdialog"]')).toHaveCount(0)

    // Picked in Open, the page whose band to Produce wears an arrowhead is drawn as any page: the till alone, and no Sankey.
    await openByKeys(page, 'arrows.drawio', canteen('classic'))
    await expect(said(page, shell, 'arrows.drawio')).toContainText(asAnyPage('arrows.drawio'), { timeout: 60_000 })
    await viewAtRest(page)
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toMatchObject({ name: 'arrows', sankeys: 0, bars: ['Till'], bands: [], plainConnectors: 0 })
    expect(asked.filter((url) => !url.startsWith(new URL(page.url()).origin))).toEqual([])
    expect(errors).toEqual([])
  })
}

/** The title of the command that the message about a Sankey offers. */
const AS_SHAPES = 'Open as shapes instead'

const WAYS: ReadonlyArray<readonly [way: string, shell: 'full' | 'lean', take: (page: Page) => Promise<void>]> = [
  [
    'the keys, through the list of commands',
    'full',
    async (page) => {
      await page.keyboard.press('ControlOrMeta+k')
      await page.keyboard.type(AS_SHAPES)
      await page.keyboard.press('Enter')
    },
  ],
  ['the pointer, on the button beside the pop-up', 'full', (page) => page.locator('.chrome-toast-offer').click()],
  ['the pointer, on the button in the place line of the simple interface', 'lean', (page) => page.locator('[data-testid="lean-said"] button').click()],
]

for (const [way, shell, take] of WAYS) {
  test(`the message of a draw.io page that opened as a Sankey offers to open it as shapes instead, taken by ${way}: the page opens as shapes in a tab beside the Sankey, which stays`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await viewAtRest(page)
    const first = await page.evaluate(() => window.__app.useDoc.getState().doc.name as string)

    await letGo(page, [{ name: 'canteen.drawio', text: canteen() }])
    await expect(said(page, shell, 'canteen.drawio')).toContainText(asSankey('canteen.drawio'), { timeout: 60_000 })
    await expect(page.getByRole('button', { name: AS_SHAPES })).toBeVisible()
    await viewAtRest(page)

    await take(page)
    await expect(said(page, shell, asAnyPage('canteen.drawio'))).toBeVisible({ timeout: 60_000 })
    await viewAtRest(page)
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toMatchObject({ name: 'canteen', sankeys: 0, bars: ['Till'], bands: [], plainConnectors: 0 })
    expect(await tabs(page)).toEqual([first, 'canteen', 'canteen 2*'])
    await expect(page.getByRole('button', { name: AS_SHAPES })).toHaveCount(0)

    // The Sankey stands in its own tab as it opened, and its other reading is not offered a second time.
    await page.getByRole('tab', { name: 'canteen', exact: true }).click()
    await viewAtRest(page)
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(flows('canteen'))
    await expect(page.getByRole('button', { name: AS_SHAPES })).toHaveCount(0)
    expect(errors).toEqual([])
  })
}

/** A shape of the cider house, and a wide connector with no head between two of them. */
const vat = (id: string, label: string, x: number, y: number): string => cell(`id="${id}" value="${label}" style="rounded=1;fillColor=#dae8fc;strokeColor=#6c8ebf" vertex="1" parent="1"`, `<mxGeometry x="${x}" y="${y}" width="120" height="60" as="geometry"/>`)
const pipe = (id: string, from: string, to: string, width: number): string =>
  cell(`id="${id}" value="" style="endArrow=none;strokeWidth=${width};strokeColor=#6c8ebf" edge="1" parent="1" source="${from}" target="${to}"`, '<mxGeometry relative="1" as="geometry"/>')

/** The cider house: every shape gives out what it takes in, and what the bottling sends back to the press closes a ring. */
const ciderHouse = (): string =>
  [
    '<mxfile><diagram name="Page-1"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>',
    vat('o', 'Orchard', 40, 40),
    vat('p', 'Press', 240, 40),
    vat('t', 'Tank', 440, 40),
    vat('b', 'Bottling', 640, 40),
    vat('s', 'Shop', 840, 40),
    pipe('e1', 'o', 'p', 8),
    pipe('e2', 'p', 't', 14),
    pipe('e3', 't', 'b', 14),
    pipe('e4', 'b', 's', 8),
    pipe('e5', 'b', 'p', 6),
    '</root></mxGraphModel></diagram></mxfile>',
  ].join('')

const turnedDown = (file: string): string => `Opened “${file}” as a new diagram. Page 1 opened as shapes and connectors, not as a Sankey: its wide connectors lead round in a circle. The draw.io file stays as it is.`

/** The title of the command that the message about a page that was turned down as a Sankey offers. */
const AS_SANKEY = 'Open as a Sankey instead'

for (const [ui, shell] of [
  ['the classic UI', 'full'],
  ['the simple UI', 'lean'],
] as const) {
  test(`in ${ui} a draw.io page whose wide connectors lead round in a circle opens as shapes and says why, and the button of its message opens it as a Sankey in a tab beside the shapes`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await viewAtRest(page)
    const first = await page.evaluate(() => window.__app.useDoc.getState().doc.name as string)

    await letGo(page, [{ name: 'cider.drawio', text: ciderHouse() }])
    await expect(said(page, shell, 'cider.drawio')).toContainText(turnedDown('cider.drawio'), { timeout: 60_000 })
    await viewAtRest(page)
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toMatchObject({ name: 'cider', sankeys: 0, bars: ['Orchard', 'Press', 'Tank', 'Bottling', 'Shop'], bands: [], plainConnectors: 5 })

    await page.getByRole('button', { name: AS_SANKEY }).click()
    await expect(said(page, shell, 'Opened page 1 as a Sankey: 5 bands.')).toBeVisible({ timeout: 60_000 })
    await viewAtRest(page)
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toMatchObject({ name: 'cider', sankeys: 1, styles: [STYLE_OF_A_PAGE], bars: ['Orchard', 'Press', 'Tank', 'Bottling', 'Shop'], plainConnectors: 0 })
    expect((await onStage(page)).bands).toHaveLength(5)
    expect(await tabs(page)).toEqual([first, 'cider', 'cider 2*'])
    await expect(page.getByRole('button', { name: AS_SANKEY })).toHaveCount(0)

    // The shapes stand in their own tab as they opened, and the Sankey is not offered a second time.
    await page.getByRole('tab', { name: 'cider', exact: true }).click()
    await viewAtRest(page)
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toMatchObject({ name: 'cider', sankeys: 0, plainConnectors: 5 })
    await expect(page.getByRole('button', { name: AS_SANKEY })).toHaveCount(0)
    expect(errors).toEqual([])
  })
}

test('the button beside the message of a draw.io file opens the page of that file while another diagram is in front, and the message of the file before it has no button', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  await viewAtRest(page)
  const first = await page.evaluate(() => window.__app.useDoc.getState().doc.name as string)

  await letGo(page, [{ name: 'canteen.drawio', text: canteen() }])
  await expect(page.getByRole('button', { name: AS_SHAPES })).toBeVisible({ timeout: 60_000 })
  await letGo(page, [{ name: 'cider.drawio', text: ciderHouse() }])
  await expect(page.getByRole('button', { name: AS_SANKEY })).toBeVisible({ timeout: 60_000 })
  await expect(page.getByRole('button', { name: AS_SHAPES })).toHaveCount(0)

  await page.getByRole('tab', { name: first, exact: true }).click()
  await page.locator('.chrome-toast-offer').click()
  await expect(said(page, 'full', 'Opened page 1 as a Sankey: 5 bands.')).toBeVisible({ timeout: 60_000 })
  await viewAtRest(page)
  await expect.poll(() => onStage(page), { timeout: 60_000 }).toMatchObject({ name: 'cider', sankeys: 1, plainConnectors: 0 })
  // The Sankey lands beside the tab in front, before the tabs of the two files.
  expect(await tabs(page)).toEqual([first, 'cider*', 'canteen', 'cider 2'])
  expect(errors).toEqual([])
})

/** A trunk of routers with a switch hung on one: the router takes in 8 and gives out 13, which is far from even. */
const trunk = (): string =>
  [
    '<mxfile><diagram name="Page-1"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>',
    vat('e', 'Edge', 40, 40),
    vat('c', 'Core', 240, 40),
    vat('h', 'Hall', 440, 40),
    vat('s', 'Switch', 240, 200),
    pipe('e1', 'e', 'c', 8),
    pipe('e2', 'c', 'h', 8),
    pipe('e3', 'c', 's', 5),
    '</root></mxGraphModel></diagram></mxfile>',
  ].join('')

test('a draw.io page of thick lines that is far from a Sankey opens as shapes with no word about a Sankey and no button', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  await viewAtRest(page)

  await letGo(page, [{ name: 'trunk.drawio', text: trunk() }])
  await expect(said(page, 'full', 'trunk.drawio')).toContainText('Opened “trunk.drawio” as a new diagram. The draw.io file stays as it is.', { timeout: 60_000 })
  await viewAtRest(page)
  await expect.poll(() => onStage(page), { timeout: 60_000 }).toMatchObject({ name: 'trunk', sankeys: 0, bars: ['Edge', 'Core', 'Hall', 'Switch'], bands: [], plainConnectors: 3 })
  await expect(page.getByRole('button', { name: AS_SANKEY })).toHaveCount(0)
  expect(errors).toEqual([])
})

/** A stretch of a filled pipe, whose top and bottom are off, and a bend as a part of a ring: the loose pieces that a drawing of a Sankey is made of. */
const PIPE = 'fillColor=#cfe3f0;strokeColor=#35607a'
const stretch = (id: string, label: string, x: number, y: number): string =>
  cell(`id="${id}" value="${label}" style="shape=partialRectangle;top=0;bottom=0;${PIPE}" vertex="1" parent="1"`, `<mxGeometry x="${x}" y="${y}" width="120" height="40" as="geometry"/>`)
const bend = (id: string, x: number, y: number): string =>
  cell(`id="${id}" value="" style="shape=mxgraph.basic.partConcEllipse;startAngle=0.25;endAngle=0.5;arcWidth=0.4;${PIPE}" vertex="1" parent="1"`, `<mxGeometry x="${x}" y="${y}" width="80" height="80" as="geometry"/>`)

/** A page of pipes that touch: two stretches round a bend, beside the vessel that they feed. No connector, and no amount anywhere. */
const pipes = (name: string, into: string, out: string): string =>
  [`<diagram name="${name}"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>`, stretch('a', into, 40, 40), bend('b', 160, 40), stretch('c', out, 200, 120), vat('v', name, 400, 40), '</root></mxGraphModel></diagram>'].join('')

/** The brewery: two pages, each a drawing of a Sankey made of loose pieces. */
const brewery = (): string => `<mxfile>${pipes('Mash', 'Malt', 'Wort')}${pipes('Boil', 'Wort', 'Steam')}</mxfile>`

const OF_LOOSE_PIECES = 'Opened the 2 pages of “brewery.drawio” as tabs. Pages 1 and 2 are drawings of a Sankey made of loose pieces. They hold no amounts, so they opened as drawings.'

for (const [ui, shell] of [
  ['the classic UI', 'full'],
  ['the simple UI', 'lean'],
] as const) {
  test(`in ${ui} a draw.io file of two pages that draw a Sankey of loose pieces opens as two tabs, says why they are no Sankey and offers none`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await viewAtRest(page)
    const first = await page.evaluate(() => window.__app.useDoc.getState().doc.name as string)

    await letGo(page, [{ name: 'brewery.drawio', text: brewery() }])
    await expect(said(page, shell, 'brewery.drawio')).toContainText(OF_LOOSE_PIECES, { timeout: 60_000 })
    await viewAtRest(page)
    expect(await tabs(page)).toEqual([first, 'Mash*', 'Boil'])
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toMatchObject({ name: 'Mash', sankeys: 0, bars: ['Malt', '', 'Wort', 'Mash'], bands: [], plainConnectors: 0 })
    await expect(page.getByRole('button', { name: AS_SANKEY })).toHaveCount(0)
    expect(errors).toEqual([])
  })
}
