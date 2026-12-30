import { describe, expect, it } from 'vitest'
import { createFromOps } from '../api/ops'
import { applyBrand } from '../look/brand'
import { BRAND_LIMITS } from '../look/brandRead'
import { brandOf, CRUMB } from '../look/testing/brandsMadeUp'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { expectSound, full } from './testing/documents'
import type { Raw } from './testing/documents'

const settingsOf = (file: Raw): Raw => file.settings as Raw
const withBrand = (brand: unknown): Raw => {
  const file = full()
  settingsOf(file).brand = brand
  return file
}

/** The full fixture without its brand. */
const plain = (): ArchDocument => expectSound(withBrand(undefined)).doc

/** The full fixture in a brand, as a door that lays one leaves it. */
function branded(): ArchDocument {
  const { doc, kept } = applyBrand(plain(), brandOf(CRUMB))
  return { ...doc, settings: { ...doc.settings, brand: kept } }
}

/** What a reading keeps of a brand, and what it says of it. */
function read(brand: unknown) {
  const { doc, warnings, kept } = expectSound(withBrand(brand))
  return { brand: doc.settings.brand, said: warnings.filter((warning) => warning.includes('"brand"')), keptUnread: kept.includes('brand') }
}

describe('the brand that a drawing keeps, in a file', () => {
  it('is written after the look, and read back as it was laid', () => {
    const doc = branded()
    const file = serializeDocument(doc)
    const written = Object.keys(JSON.parse(file).settings)
    expect(written.indexOf('brand')).toBeLessThan(written.indexOf('sim'))
    const again = parseDocument(file)
    expect([again.warnings, again.doc.settings.brand]).toEqual([[], doc.settings.brand])
    expect(serializeDocument(again.doc)).toBe(file)
  })

  it('holds what its font file was read to, and a style may say a font that this copy does not know', () => {
    const file = JSON.parse(serializeDocument(branded()))
    const cut = { hash: 'a1'.repeat(32), widths: [[0x41, [600, 610]]] }
    file.settings.brand.font.cuts = { regular: cut }
    // A property of its own: a word of `font` that is not known would be left out, and this one passes through.
    const [shape] = Object.values(file.nodes) as Raw[]
    const [line] = Object.values(file.edges) as Raw[]
    for (const item of [shape, line]) (item.style as Raw).brandFont = 'brand-a1a1a1a1a1a1a1a1'
    const { doc, warnings } = expectSound(file)
    expect([warnings, doc.settings.brand?.font?.cuts]).toEqual([[], { regular: cut }])
    expect(JSON.parse(serializeDocument(doc))).toEqual(file)
  })

  it('no brand is no key', () => {
    expect(Object.keys(JSON.parse(serializeDocument(plain())).settings)).not.toContain('brand')
  })

  it('a copy of the app that knows no brand draws the same: the colours stand at the shapes', () => {
    const { doc } = createFromOps('Bakery', [
      { op: 'addShape', id: 'oven', kind: 'box' },
      { op: 'addShape', id: 'flour', concept: 'database' },
      { op: 'connect', id: 'fetch', from: 'flour', to: 'oven' },
      { op: 'setSettings', brand: CRUMB },
    ])
    const file = JSON.parse(serializeDocument(doc))
    // What such a copy makes of the file: it leaves the word out.
    const { brand, ...settings } = file.settings
    expect(brand.name).toBe('Crumb & Kettle')
    const older = expectSound({ ...file, settings }).doc
    expect(older).toEqual({ ...doc, settings: { ...doc.settings, brand: undefined } })
    expect([older.nodes.oven.style.fill, older.nodes.flour.style.fill, older.edges.fetch.style.color, older.settings.background]).toEqual(['#4a1d3f', '#b5482a', '#4a1d3f', '#f7f1e5'])
  })

  it('null is no brand, and nothing is said', () => {
    expect(read(null)).toEqual({ brand: undefined, said: [], keptUnread: false })
  })

  it.each([
    ['a word', 'crumb', '"brand" could not be read and was left out: A brand must be an object, not "crumb".'],
    ['no name', { connectors: { color: '#4a1d3f' } }, '"brand" could not be read and was left out: '],
    ['too long a text', { name: 'Crumb', colours: 'x'.repeat(BRAND_LIMITS.bytes) }, '"brand" could not be read and was left out: A brand holds 64 KB at most'],
  ])('%s is no brand: it is left out, in one warning', (_what, written, said) => {
    const { brand, said: warnings, keptUnread } = read(written)
    expect({ brand, keptUnread }).toEqual({ brand: undefined, keptUnread: false })
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain(said)
  })

  it('what cannot be read of a brand is left out in one warning, however much it is, and the rest stays', () => {
    const { brand, said } = read({ name: 'Crumb', shapes: [{ where: {}, style: { fill: '#4a1d3f', stroke: 'loud', prompt: 'x' } }], layers: { tilt: 4 }, pictures: { logo: '<svg/>' } })
    expect(brand).toEqual({ name: 'Crumb', shapes: [{ where: {}, style: { fill: '#4a1d3f' } }], layers: {} })
    expect(said).toHaveLength(1)
    expect(said[0]).toContain('"brand" could not be read whole, and what could not be read was left out: ')
  })

  it('a rule for a shape that this copy does not have is left out and named, and the other rules stay', () => {
    const red = { fill: '#b5482a' }
    const { brand, said } = read({ name: 'Crumb', shapes: [{ where: { concept: ['bread-slicer', 'database'] }, style: red }, { where: { concept: 'database' }, style: red }, { where: { not: { concept: 'dough-hook' } }, style: red }] })
    expect(brand).toEqual({ name: 'Crumb', shapes: [{ where: { concept: ['database'] }, style: red }] })
    expect(said).toEqual(['Settings: "brand": 2 rules of the brand are left out, for this copy has no such shape: rule 1 ("bread-slicer"), rule 3 ("dough-hook"). What wears the brand keeps its colours.'])
  })

  it('a rule for a shape of a pack of the workspace stays, whether the pack is there or not', () => {
    const shapes = [{ where: { concept: ['x-bakery.oven'] }, style: { fill: '#b5482a' } }]
    expect(read({ name: 'Crumb', shapes })).toEqual({ brand: { name: 'Crumb', shapes }, said: [], keptUnread: false })
  })
})
