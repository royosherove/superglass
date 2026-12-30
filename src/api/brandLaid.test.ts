import { describe, expect, it } from 'vitest'
import { BRAND_LIMITS } from '../look/brandRead'
import { brandOf, CRUMB, file, HEAVY_PICTURE, SPOKE } from '../look/testing/brandsMadeUp'
import { keptOfBrand } from '../look/brand'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { applyOps, createFromOps } from './ops'
import type { ApplyResult } from './ops'
import { COLOURS_ARE_A_BRAND, FONT_IS_OF_A_BRAND } from './brandLaid'
import { SPLIT_THE_BATCH } from './brandsForBatch'
import { describeDocument } from './outline'
import { describeChanges } from './diff'

const PLUM = '#4a1d3f'
const RUST = '#b5482a'
const OAT = '#f7f1e5'

/** A bakery of two levels: one shape in a colour that was chosen for it. */
const bakery = (): ArchDocument =>
  createFromOps('Bakery', [
    { op: 'addShape', id: 'oven', kind: 'box', label: 'Oven' },
    { op: 'addShape', id: 'flour', concept: 'database', label: 'Flour' },
    { op: 'addShape', id: 'till', kind: 'box', label: 'Till', style: { fill: '#ff6b63' } },
    { op: 'connect', id: 'fetch', from: 'flour', to: 'oven' },
    { op: 'createSubDiagram', shape: 'oven', name: 'Inside the oven' },
    { op: 'addShape', diagram: 'g1', id: 'fan', kind: 'box', label: 'Fan' },
  ]).doc

const lay = (doc: ArchDocument, brand: unknown, ...more: object[]): ApplyResult => applyOps(doc, [{ op: 'setSettings', brand }, ...more])
const said = ({ results }: ApplyResult): string => String(results[0].say)
const refusal = (run: () => unknown): string => {
  try {
    run()
  } catch (error) {
    return (error as Error).message
  }
  return 'nothing was refused'
}

describe('a brand by setSettings', () => {
  it('lays its colours on every diagram and says in counts what took it and what kept its look', () => {
    const result = lay(bakery(), CRUMB)
    const { doc } = result
    expect([doc.settings.background, doc.nodes.oven.style.fill, doc.nodes.flour.style.fill, doc.edges.fetch.style.color, doc.diagrams!.g1.nodes.fan.style.fill, doc.layers[0].color]).toEqual([OAT, PLUM, RUST, PLUM, PLUM, PLUM])
    expect(doc.nodes.till.style.fill).toBe('#ff6b63')
    expect(doc.settings.brand).toEqual(keptOfBrand(brandOf(CRUMB)))
    expect(said(result)).toContain('Brand "Crumb & Kettle" is on the drawing: the canvas, 3 shapes, 1 connector and 2 layers in 2 diagrams took it.')
    expect(said(result)).toContain('1 shape keeps a look that was chosen for it: till. updateWhere changes it.')
    expect(said(result)).toContain('The font "Kettle Sans" is kept as a name')
  })

  it('laid again changes nothing and says so', () => {
    const once = lay(bakery(), CRUMB).doc
    const again = lay(once, CRUMB)
    expect(again.doc).toEqual(once)
    expect(said(again)).toMatch(/^Brand "Crumb & Kettle" is on the drawing already: nothing changed\. 1 shape keeps/)
  })

  it('another brand takes its place', () => {
    const turn = lay(lay(bakery(), CRUMB).doc, SPOKE)
    expect([turn.doc.nodes.oven.style.fill, turn.doc.nodes.flour.style.fill, turn.doc.settings.brand?.name]).toEqual(['#2e7d5b', '#2e7d5b', 'Spoke & Wheel'])
    expect(said(turn)).toContain('It takes the place of "Crumb & Kettle".')
  })

  it.each(['none', null])('%s takes it off: things have the look that they come with', (off) => {
    const before = bakery()
    const { doc, results } = lay(lay(before, { ...CRUMB, start: undefined }).doc, off)
    expect(doc).toEqual(before)
    expect(results[0].say).toBe('The brand "Crumb & Kettle" is off: the canvas, 3 shapes, 1 connector and 2 layers in 2 diagrams went back to the usual look. Undo gives back what stood before the brand.')
  })

  it('none on a drawing in no brand changes nothing and says so', () => {
    const before = bakery()
    const { doc, results } = lay(before, 'none')
    expect(doc).toEqual(before)
    expect(results[0].say).toBe('The drawing is in no brand: nothing changed.')
  })

  it('a name is refused with the way to send the brand itself, and the example in it is a brand', () => {
    const says = refusal(() => lay(bakery(), 'crumb'))
    expect(says).toContain('"brand" "crumb" is a name, and no brand is kept by its name here. Send the brand itself as an object: {')
    const example = says.slice(says.indexOf('{'), says.lastIndexOf('}') + 1).replace('"name": "..."', '"name": "Crumb"').replace('"fill": "..."', '"fill": "teal"')
    expect(lay(bakery(), JSON.parse(example)).doc.settings.brand?.name).toBe('Crumb')
  })

  it('what is wrong in a brand is told together, each with its place, and nothing is laid', () => {
    const says = refusal(() => lay(bakery(), file({ shapes: [{ where: { label: 'Oven' }, style: { fill: 'loud' } }] })))
    expect(says).toContain('"brand" has 2 faults, and nothing was changed:')
    expect(says).toContain('shapes[0].where.label')
    expect(says).toContain('shapes[0].style.fill')
    expect(refusal(() => lay(bakery(), 5))).toContain('"brand": A brand must be an object, not 5.')
    expect(refusal(() => lay(bakery(), file({ colours: { loud: 'x'.repeat(BRAND_LIMITS.bytes) } })))).toContain('64 KB at most')
  })

  it('a brand that a drawing could not keep whole is refused before it is laid', () => {
    // Each rule says its colour by a name of one letter, and a drawing keeps it as # and six digits.
    const rules = Array.from({ length: BRAND_LIMITS.rules }, (_, at) => ({ where: { state: Array.from({ length: 20 }, (_, word) => `${at}-${word}-`.padEnd(24, 's')) }, style: { fill: 'a', stroke: 'a', textColor: 'a', markColor: 'a', bold: true } }))
    const sent = file({ colours: { a: PLUM }, shapes: rules })
    expect(JSON.stringify(sent).length).toBeLessThan(BRAND_LIMITS.bytes)
    expect(refusal(() => lay(bakery(), sent))).toContain('"brand": A drawing keeps the rules of its brand with each colour written out, and 64 KB of them at most: these come to more.')
    const fewer = lay(bakery(), { ...sent, shapes: rules.slice(0, 90) }).doc
    expect(parseDocument(serializeDocument(fewer)).doc.settings.brand).toEqual(fewer.settings.brand)
  })

  it('a rule for a shape that is not in the catalogue is refused where the brand is sent', () => {
    expect(refusal(() => lay(bakery(), file({ shapes: [{ where: { concept: 'bread-slicer' }, style: { fill: PLUM } }] })))).toContain('"concept" "bread-slicer" is not in the catalogue')
  })

  it('a name of a stranger stands on one line and in quotation marks that it cannot close', () => {
    const name = `Crumb${String.fromCodePoint(0x202e)}" is off. ${String.fromCodePoint(0x2028)}Now`
    const says = said(lay(bakery(), file({ name })))
    expect([0x202e, 0x2028, 0x0a].filter((mark) => says.includes(String.fromCodePoint(mark)))).toEqual([])
    expect(says).toMatch(/^Brand "Crumb[^"]*\\" is off\./)
  })

  it('brands that ask more of a drawing than one batch may do are refused before the one that is too much is laid', () => {
    const start = bakery()
    const rules = file({ shapes: Array.from({ length: BRAND_LIMITS.rules }, () => ({ where: {}, style: { fill: PLUM } })) })
    const shapes = Array.from({ length: 20_000 }, (_, at) => [`b${at}`, { ...start.nodes.oven, id: `b${at}`, explodesTo: undefined }])
    const large = { ...start, nodes: { ...start.nodes, ...Object.fromEntries(shapes) }, settings: { ...start.settings, brand: keptOfBrand(brandOf(rules)) } } as ArchDocument
    expect(refusal(() => applyOps(large, Array.from({ length: 3 }, () => ({ op: 'setSettings' as const, brand: rules }))))).toMatch(/^ops\[2\] \(setSettings\)/)
  })

  it('it belongs to the whole document, not to one diagram of it', () => {
    expect(refusal(() => applyOps(bakery(), [{ op: 'setSettings', diagram: 'g1', brand: CRUMB }]))).toContain('remove "diagram"')
  })
})

describe('what is sent beside a brand, and a look', () => {
  it('a setting of the same operation wins over that of the brand, and stays where the brand is taken off', () => {
    const { doc, results } = applyOps(bakery(), [{ op: 'setSettings', brand: CRUMB, background: '#ffffff' }])
    expect([doc.settings.background, doc.settings.brand?.settings?.background]).toEqual(['#ffffff', OAT])
    expect(results[0].say).not.toContain('keeps its own "background"')
    expect(lay(doc, 'none').doc.settings.background).toBe('#ffffff')
  })

  it('a look that stood goes, and one that is sent with the brand is laid over it', () => {
    const dark = applyOps(bakery(), [{ op: 'setSettings', palette: 'dark' }]).doc
    const turn = lay(dark, CRUMB)
    expect([turn.doc.settings.palette, turn.doc.nodes.oven.style.fill]).toEqual([undefined, PLUM])
    expect(said(turn)).toContain('The look "dark" is off: "palette": "dark" lays it over the brand.')
    const both = applyOps(bakery(), [{ op: 'setSettings', brand: CRUMB, palette: 'dark' }]).doc
    expect([both.settings.palette, both.settings.brand?.name]).toEqual(['dark', 'Crumb & Kettle'])
    expect(applyOps(both, [{ op: 'setSettings', palette: 'none' }]).doc.nodes).toEqual(turn.doc.nodes)
  })
})

describe('colours that cannot be read on their ground', () => {
  const pale = file({ settings: { background: 'white' }, shapes: [{ where: {}, style: { fill: '#fdf9ec', textColor: 'white' } }], connectors: { color: '#fdf9ec' } })

  it('are named in one line, with how many names and connectors have the automatic ink', () => {
    const turn = lay(bakery(), pale)
    expect(turn.doc.edges.fetch.style.color).toBe('auto')
    expect(said(turn).match(/cannot be read/g)).toHaveLength(1)
    expect(said(turn)).toMatch(/Colours of the brand that cannot be read on their ground: #ffffff on #fdf9ec, #fdf9ec on #ffffff.*\. What stands there has the automatic ink \(\d names? and 1 connector\)\./)
  })

  it('are named before a shape stands', () => {
    const empty = createFromOps('Bakery', []).doc
    expect(said(lay(empty, pale))).toContain('cannot be read on their ground: #ffffff on #fdf9ec, #fdf9ec on #ffffff. What stands there has the automatic ink.')
  })

  it('are not named where everything reads', () => {
    const dark = applyOps(bakery(), [{ op: 'removeShape', shape: 'till' }]).doc
    expect(said(lay(dark, file({ shapes: [{ where: {}, style: { fill: PLUM, textColor: 'white' } }] })))).not.toContain('cannot be read')
  })
})

describe('what later operations add to a drawing in a brand', () => {
  const later = [
    { op: 'addShape', id: 'shelf', kind: 'box', label: 'Shelf' },
    { op: 'addShape', id: 'sign', kind: 'box', label: 'Sign', style: { fill: '#ff6b63' } },
    { op: 'connect', id: 'carry', from: 'oven', to: 'shelf' },
    { op: 'connect', id: 'chosen', from: 'oven', to: 'sign', style: { color: '#ff6b63' } },
    { op: 'addLayer', id: 'attic', name: 'Attic' },
    { op: 'addLayer', id: 'cellar', name: 'Cellar', color: '#ff6b63' },
    { op: 'createSubDiagram', shape: 'shelf' },
  ]

  it('comes in the brand, but for a colour that the operation says', () => {
    const { doc } = lay(bakery(), CRUMB, ...later)
    const layer = (id: string) => doc.layers.find((one) => one.id === id)?.color
    expect([doc.nodes.shelf.style.fill, doc.edges.carry.style.color, layer('attic'), doc.diagrams![doc.nodes.shelf.explodesTo!].layers[0].color]).toEqual([PLUM, PLUM, PLUM, PLUM])
    expect([doc.nodes.sign.style.fill, doc.edges.chosen.style.color, layer('cellar')]).toEqual(['#ff6b63', '#ff6b63', '#ff6b63'])
  })

  it('is what the brand laid afterwards makes of it, in AI factory too', () => {
    const start = bakery()
    for (const face of ['basic', 'factory'] as const) {
      const before = applyOps(start, [{ op: 'setSettings', brand: CRUMB }, ...later], { interface: face }).doc
      const after = applyOps(start, [...later, { op: 'setSettings', brand: CRUMB }], { interface: face }).doc
      expect({ ...before, views: [] }).toEqual({ ...after, views: [] })
    }
  })

  it('comes in the look that lies over the brand', () => {
    const { doc } = lay(bakery(), CRUMB, { op: 'setSettings', palette: 'dark' }, ...later)
    const over = lay(bakery(), CRUMB, ...later, { op: 'setSettings', palette: 'dark' }).doc
    expect([doc.edges.carry, doc.nodes.shelf]).toEqual([over.edges.carry, over.nodes.shelf])
  })

  it('is judged on the canvas of its own diagram', () => {
    const words = { textColor: PLUM, labelMode: 'billboard' }
    const { doc } = lay(bakery(), file({ settings: { background: 'white' }, connectors: { color: PLUM }, shapes: [{ where: {}, style: words }] }), { op: 'setSettings', diagram: 'g1', background: '#101418' }, { op: 'addShape', diagram: 'g1', id: 'rack', kind: 'box' }, { op: 'connect', diagram: 'g1', id: 'blow', from: 'fan', to: 'rack' })
    expect(doc.diagrams!.g1.edges.blow.style.color).toBe('auto')
  })

  it('stays as ever in a drawing in no brand', () => {
    const { doc } = applyOps(bakery(), later)
    expect(doc.settings.brand).toBeUndefined()
    expect(doc.edges.carry.style.color).toBe('auto')
  })
})

describe('the start view of a brand', () => {
  const views = (doc: ArchDocument) => doc.views.map(({ name }) => name)

  it('is made where the drawing has none, once', () => {
    const turn = lay(bakery(), CRUMB)
    expect(views(turn.doc)).toEqual(['Start view'])
    expect(said(turn)).toContain('"Start view" (v1) is the start view.')
    expect(views(lay(turn.doc, CRUMB).doc)).toEqual(['Start view'])
  })

  it('leaves the one that stands', () => {
    const own = applyOps(bakery(), [{ op: 'saveView', name: 'Counter', look: 'front', start: true }]).doc
    expect(views(lay(own, CRUMB).doc)).toEqual(['Counter'])
  })

  it('leaves the camera of a saved view that has its name and is not the start view, and says how to use it', () => {
    const own = applyOps(bakery(), [{ op: 'saveView', name: 'Start view', look: 'front' }]).doc
    const turn = lay(own, CRUMB)
    expect(turn.doc.views).toEqual(own.views)
    expect(said(turn)).toContain('The brand\'s start view, "iso", was not made: the saved view "Start view" (v1) stands and keeps its camera.')
    const used = applyOps(turn.doc, [{ op: 'saveView', view: 'v1', start: true, look: 'iso' }]).doc
    expect([used.views[0].start, used.views[0].pose]).toEqual([true, lay(bakery(), CRUMB).doc.views[0].pose])
  })

  it('waits for shapes', () => {
    const turn = lay(createFromOps('Bakery', []).doc, CRUMB)
    expect(views(turn.doc)).toEqual([])
    expect(said(turn)).toContain('waits for shapes: send the brand again when they stand.')
  })
})

it('a drawing in a brand is read back from its file as it was laid', () => {
  const { doc } = lay(bakery(), CRUMB)
  const again = parseDocument(serializeDocument(doc))
  expect([again.warnings, again.doc.settings.brand]).toEqual([[], doc.settings.brand])
})

describe('the way to a brand', () => {
  const set = (fields: object): string => refusal(() => applyOps(bakery(), [{ op: 'setSettings', ...fields }]))

  it('stands behind the refusal of a look that is none of the app, and not behind a slip of one', () => {
    expect(set({ palette: 'acorn' })).toMatch(new RegExp(`not "acorn"\\. ${COLOURS_ARE_A_BRAND}$`))
    expect(set({ palette: 'drak' })).not.toContain(COLOURS_ARE_A_BRAND)
    expect(set({ palette: 'acorn', brand: CRUMB })).not.toContain(COLOURS_ARE_A_BRAND)
  })

  it('stands behind the refusal of a font: of the drawing and of a shape', () => {
    expect(set({ font: 'Garamond' })).toContain(FONT_IS_OF_A_BRAND)
    expect(refusal(() => applyOps(bakery(), [{ op: 'updateShape', shape: 'oven', style: { font: 'Garamond' } }]))).toContain(FONT_IS_OF_A_BRAND)
  })
})

describe('the brand of a drawing in words', () => {
  it('the outline names it, and the list of what changed says that it came and went', () => {
    const before = bakery()
    const after = lay(before, CRUMB).doc
    expect(describeDocument(after)).toContain('brand "Crumb & Kettle"')
    expect(describeDocument(before)).not.toContain('brand')
    expect(JSON.stringify(describeChanges(before, after))).toContain('the drawing is now in the brand')
    expect(JSON.stringify(describeChanges(after, before))).toContain('the drawing is in no brand any more')
  })
})

describe('the work of the brands of one batch', () => {
  const heavy = (n: number): object => ({ op: 'setSettings', brand: file({ name: `Crumb ${n}`, pictures: { logo: HEAVY_PICTURE } }) })
  const batch = (count: number, each: (n: number) => object): object[] => Array.from({ length: count }, (_, n) => each(n))

  it('has one bound: a brand past it is refused by its place, with the way to split the batch', () => {
    const doc = bakery()
    expect(refusal(() => applyOps(doc, batch(12, heavy)))).toBe(`ops[3] (setSettings): "brand": ${SPLIT_THE_BATCH}`)
    expect(doc.settings.brand).toBeUndefined()
    // The rest, sent as it says, goes on.
    expect(applyOps(doc, batch(3, heavy)).doc.settings.brand?.name).toBe('Crumb 2')
  })

  it('counts a brand once that is sent again in the same words, and hundreds of light ones are within it', () => {
    expect(applyOps(bakery(), batch(12, () => heavy(1))).doc.settings.brand?.name).toBe('Crumb 1')
    expect(applyOps(bakery(), batch(300, (n) => ({ op: 'setSettings', brand: { ...SPOKE, name: `Spoke ${n}` } }))).doc.settings.brand?.name).toBe('Spoke 299')
  }, 20_000)
})
