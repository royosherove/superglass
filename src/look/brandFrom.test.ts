import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { applyOps, createFromOps } from '../api/ops'
import type { Op } from '../api/ops'
import { judgeSentArtwork } from '../api/sentArtwork'
import type { ArchDocument } from '../model/types'
import { parseDocument } from '../model/validate'
import { applyBrand } from './brand'
import type { BrandKept } from './brand'
import { brandFrom } from './brandFrom'
import type { BrandFrom } from './brandFrom'
import { readBrand } from './brandRead'
import { CRUMB, file } from './testing/brandsMadeUp'

const PLUM = '#4a1d3f'
const RUST = '#b5482a'
const OAT = '#f7f1e5'

const drawn = (ops: Op[]): ArchDocument => createFromOps('Bakery', ops).doc
/** Three ovens, two stores and a zone round them, joined. */
const BAKERY: Op[] = [
  { op: 'addShape', id: 'oven', kind: 'box' },
  { op: 'addShape', id: 'rack', kind: 'box' },
  { op: 'addShape', id: 'mixer', kind: 'box' },
  { op: 'addShape', id: 'flour', concept: 'database' },
  { op: 'addShape', id: 'sugar', concept: 'database' },
  { op: 'addShape', id: 'shop', kind: 'zone' },
  { op: 'connect', id: 'heat', from: 'oven', to: 'rack' },
  { op: 'connect', id: 'feed', from: 'flour', to: 'mixer' },
]
const STYLED: Op[] = [
  ...BAKERY,
  { op: 'updateWhere', shapes: { kind: 'box' }, set: { style: { fill: PLUM, textColor: '#ffffff', radius: 14 } } },
  { op: 'updateWhere', shapes: { concept: 'database' }, set: { style: { fill: RUST } } },
  { op: 'updateWhere', connectors: {}, set: { style: { color: RUST, width: 3 } } },
  { op: 'setSettings', background: OAT },
]
/** What a drawing keeps of a brand that was laid with its font file at hand. */
const FONT = { name: 'Kettle Sans', regular: 'crumb.regular.ttf', cuts: { regular: { hash: 'a1'.repeat(32), widths: [[0x41, [600]]] } } }
const taken = (doc: ArchDocument, name = 'Crumb'): BrandFrom => {
  const from = brandFrom(doc, name)
  if (!from) throw new Error('There was nothing to take.')
  return from
}
const read = (from: BrandFrom): ReturnType<typeof readBrand> => readBrand(from.file, judgeSentArtwork)

describe('a brand out of a drawing', () => {
  it('has the colours, the lines, the corners and the background that its shapes show, and says each', () => {
    const { brand, took } = taken(drawn(STYLED))
    expect(brand.settings).toEqual({ background: OAT })
    expect(brand.connectors).toEqual({ color: RUST, width: 3 })
    expect(brand.shapes).toEqual([
      { where: { not: { kind: ['zone'] } }, style: { fill: PLUM, radius: 14, markColor: null } },
      { where: { kind: ['box'] }, style: { textColor: '#ffffff' } },
      { where: { concept: ['database'] }, style: { fill: RUST, markColor: null } },
    ])
    expect(took).toEqual([`background ${OAT}`, `all shapes but zones: fill ${PLUM}, radius 14`, '"box": textColor #ffffff', `"database": fill ${RUST}`, `connectors: color ${RUST}, width 3`])
  })

  it('names the shapes whose mark kept its ink on a new colour, and hands on the automatic one where it was given', () => {
    expect(taken(drawn(STYLED)).left).toEqual([expect.stringMatching(/^an ink for the mark on 2 shapes \("flour", "sugar"\)/)])
    const inked = taken(drawn([...STYLED, { op: 'updateWhere', shapes: { concept: 'database' }, set: { style: { markColor: 'auto' } } }]))
    expect(inked.left).toEqual([])
    expect(applyBrand(drawn(BAKERY), inked.brand).doc.nodes.flour.style.markColor).toBe('auto')
  })

  it('gives another drawing the same look', () => {
    const { brand } = taken(drawn(STYLED))
    const other = applyBrand(drawn(BAKERY), brand).doc
    const styled = drawn(STYLED)
    for (const id of Object.keys(styled.nodes)) expect(other.nodes[id].style, id).toEqual(styled.nodes[id].style)
    expect(other.edges.heat.style).toEqual(styled.edges.heat.style)
    expect(other.settings.background).toBe(OAT)
  })

  it('is a brand that its reader takes, and its file says the same', () => {
    const from = taken(drawn(STYLED))
    expect(read(from).faults).toEqual([])
    const bare = drawn(BAKERY)
    expect(applyBrand(bare, read(from).brand!).doc).toEqual(applyBrand(bare, from.brand).doc)
  })

  it('says a look that most wear, and leaves the one shape that wears another and names it', () => {
    const doc = drawn([...STYLED, { op: 'updateShape', shape: 'mixer', style: { fill: '#222222' } }])
    const { brand, left } = taken(doc)
    expect(brand.shapes?.find(({ where }) => where.kind)?.style.fill).toBe(PLUM)
    expect(left.join(' ')).toContain('what 1 shape and 0 connectors wear otherwise than most of their sort: "mixer".')
    expect(applyBrand(doc, brand).doc).toBe(doc)
  })

  it('makes no rule that would turn a shape of the drawing with the usual look, and says which', () => {
    const doc = drawn([...BAKERY, { op: 'updateShape', shape: 'oven', style: { fill: PLUM } }, { op: 'updateShape', shape: 'rack', style: { fill: PLUM } }, { op: 'setSettings', background: OAT }])
    const { brand, left } = taken(doc)
    expect(brand.shapes).toBeUndefined()
    expect(left[0]).toMatch(/^fill #4a1d3f of "box": 1 of 3 has the usual look there \("mixer"\)/)
  })

  it('there is none where the drawing wears the usual look', () => {
    expect(brandFrom(drawn(BAKERY), 'Crumb')).toBeNull()
  })

  it('hands on the rules of the brand that the drawing wears, with what was given since', () => {
    const worn = applyOps(drawn(BAKERY), [{ op: 'setSettings', brand: CRUMB }, { op: 'updateWhere', shapes: { kind: 'box' }, set: { style: { radius: 14 } } }]).doc
    const { brand, took } = taken(worn, 'Crumb two')
    expect(brand.shapes?.at(-1)).toEqual({ where: { not: { kind: ['zone'] } }, style: { radius: 14 } })
    expect(took.join(' ')).toContain('the 3 rules of "Crumb & Kettle", which it wears')
    expect(applyBrand(worn, brand, worn.settings.brand).doc).toEqual(worn)
  })

  it('of a dark drawing takes the colours under the look, and says so', () => {
    const dark = applyOps(drawn(STYLED), [{ op: 'setSettings', palette: 'dark' }]).doc
    const { brand, left } = taken(dark)
    expect(brand.shapes?.[0].style.fill).toBe(PLUM)
    expect(left.join(' ')).toContain('the look "dark"')
  })

  it('takes a start view that looks from a standard direction, and says one that does not', () => {
    const at = (view: Op): BrandFrom => taken(drawn([...STYLED, view]))
    expect(at({ op: 'saveView', name: 'Front', look: 'front', start: true }).brand.start).toEqual({ look: 'front' })
    const own = at({ op: 'saveView', name: 'Mine', start: true, position: [500, 40, 30], target: [0, 0, 0] })
    expect(own.brand.start).toBeUndefined()
    expect(own.left.join(' ')).toContain('the start view: it looks from a place of its own')
  })

  it('is taken from a drawing as it is, and the drawing is not changed', () => {
    const doc = drawn(STYLED)
    const before = structuredClone(doc)
    taken(doc)
    expect(doc).toEqual(before)
  })
})

describe('THE LAW: a brand laid on the drawing that it was taken from changes nothing', () => {
  const folder = new URL('../persistence/testing/old/', import.meta.url)
  const examples = readdirSync(folder).filter((name) => name.endsWith('.json'))
  const holds = (doc: ArchDocument): void => {
    const from = brandFrom(doc, 'Taken')
    if (!from) return
    expect(read(from).faults).toEqual([])
    const under = doc.settings.palette === undefined ? doc : applyOps(doc, [{ op: 'setSettings', palette: 'none' }]).doc
    const turn = applyBrand(under, read(from).brand!, under.settings.brand)
    expect([turn.count.shapes, turn.count.connectors, turn.count.layers]).toEqual([0, 0, 0])
    expect(turn.doc.settings.background).toBe(under.settings.background)
  }

  it('there are examples to try', () => expect(examples.length).toBeGreaterThan(2))
  it.each(examples)('%s', (name) => holds(parseDocument(JSON.parse(readFileSync(new URL(name, folder), 'utf8'))).doc))
  it('of drawings that are styled in every way that an operation has', () => {
    const words: object[] = [{ fill: 'auto' }, { fill: PLUM }, { fill: '#ffffff', textColor: '#ffffff' }, { fillFrom: PLUM, fillTo: RUST }, { stroke: RUST, strokeWidth: 4 }, { opacity: 0.4 }, { bold: true, italic: true, fontSize: 22 }, { markColor: RUST }, { radius: 0 }, { glow: 1 }]
    let tried = 0
    for (const style of words) for (const where of [{}, { kind: 'box' }, { concept: 'database' }, { kind: 'zone' }]) {
      const doc = drawn(BAKERY)
      let styled: ArchDocument
      try {
        styled = applyOps(doc, [{ op: 'updateWhere', shapes: where, set: { style } } as Op, { op: 'updateShape', shape: 'oven', style: { fill: '#222222' } }]).doc
      } catch {
        continue
      }
      tried += 1
      holds(styled)
    }
    expect(tried).toBeGreaterThan(20)
  })
})

it('a brand that was made by hand and laid is taken again as it was', () => {
  const doc = applyOps(drawn(BAKERY), [{ op: 'setSettings', brand: file({ settings: { background: OAT }, shapes: [{ where: { kind: 'box' }, style: { fill: PLUM } }] }) }]).doc
  const { brand } = taken(doc)
  expect(brand.shapes).toEqual([{ where: { kind: ['box'] }, style: { fill: PLUM } }])
})

it('takes the font of the brand that a drawing wears along, says so, and leaves the widths to its file', () => {
  const doc = drawn([...BAKERY, { op: 'setSettings', brand: CRUMB }])
  const { took, file: written } = taken({ ...doc, settings: { ...doc.settings, brand: { ...doc.settings.brand!, font: FONT as BrandKept['font'] } } })
  expect(took.at(-1)).toBe('the font "Kettle Sans"')
  expect(written.font).toEqual({ name: 'Kettle Sans', regular: 'crumb.regular.ttf' })
})
