import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { catalogue } from './catalogue'
import { describeChanges } from './diff'
import { applyOps } from './ops'
import { describeDocument } from './outline'

/** A drawing of two shapes, "Orders" with a mark and "Billing" with none. */
function drawing(): ArchDocument {
  const blank = createDocument('Test')
  blank.layers[0].id = 'l1'
  blank.groundLayerId = 'l1'
  return applyOps(blank, [
    { op: 'addShape', label: 'Orders', mark: { color: '#cc79a7', glyph: 'rocket', form: 'diamond' } },
    { op: 'addShape', label: 'Billing' },
  ]).doc
}

const shape = (doc: ArchDocument, label: string) => Object.values(doc.nodes).find((node) => node.label === label)!
const refused = (doc: ArchDocument, op: object): string => {
  try {
    applyOps(doc, [op as never])
  } catch (error) {
    return String((error as Error).message)
  }
  return 'not refused'
}

describe('the mark of what leaves a shape, for a script and an agent', () => {
  it('is taken by addShape whole, and the file that holds it opens with no repair', () => {
    const doc = drawing()
    expect(shape(doc, 'Orders').mark).toEqual({ color: '#cc79a7', glyph: 'rocket', form: 'diamond' })
    expect('mark' in shape(doc, 'Billing')).toBe(false)
    const back = parseDocument(serializeDocument(doc))
    expect(back.repairs).toBe(0)
    expect(back.warnings).toEqual([])
  })

  it('is changed by updateShape part by part: what is given is set, null takes a part off, null for the mark takes it away', () => {
    let doc = applyOps(drawing(), [{ op: 'updateShape', shape: 'Orders', mark: { color: 'teal', form: null } }]).doc
    expect(shape(doc, 'Orders').mark).toEqual({ color: shape(doc, 'Orders').mark!.color, glyph: 'rocket' })
    expect(shape(doc, 'Orders').mark!.color).toMatch(/^#[0-9a-f]{6}$/)
    doc = applyOps(doc, [{ op: 'updateShape', shape: 'Orders', mark: { glyph: null } }]).doc
    expect(Object.keys(shape(doc, 'Orders').mark!)).toEqual(['color'])
    doc = applyOps(doc, [{ op: 'updateShape', shape: 'Orders', mark: null }]).doc
    expect('mark' in shape(doc, 'Orders')).toBe(false)
  })

  it('is set on every shape a rule finds by updateWhere', () => {
    const { doc } = applyOps(drawing(), [{ op: 'updateWhere', shapes: {}, set: { mark: { color: '#009e73', form: 'dot' } } }])
    expect(shape(doc, 'Orders').mark).toEqual({ color: '#009e73', glyph: 'rocket', form: 'dot' })
    expect(shape(doc, 'Billing').mark).toEqual({ color: '#009e73', form: 'dot' })
  })

  it('refuses a mark with no colour on a shape that has none, a glyph nobody draws and a form that is not one of the three, each in a sentence', () => {
    const doc = drawing()
    expect(refused(doc, { op: 'updateShape', shape: 'Billing', mark: { form: 'dot' } })).toContain('has no mark yet: a mark always has a colour')
    expect(refused(doc, { op: 'addShape', label: 'New', mark: { glyph: 'rocket' } })).toContain('"mark" says no "color"')
    expect(refused(doc, { op: 'updateShape', shape: 'Orders', mark: { glyph: 'rokket' } })).toContain('is not a glyph')
    // Named by its path, as the fields beside it are.
    expect(refused(doc, { op: 'updateShape', shape: 'Orders', mark: { glyph: 'rokket' } })).toContain('"mark.glyph" "rokket" is not a glyph. Did you mean "rocket"?')
    expect(refused(doc, { op: 'updateShape', shape: 'Orders', mark: { form: 'star' } })).toMatch(/dot.*diamond.*triangle/)
    // The square was a form once and was taken out: an operation that names it is told the three there are.
    expect(refused(doc, { op: 'updateShape', shape: 'Orders', mark: { form: 'square' } })).toMatch(/"mark.form" must be one of "dot", "diamond", "triangle", not "square"/)
  })

  it('refuses null for the colour, on a marked shape too, and says what takes a mark away: no patch is answered as done that changed nothing', () => {
    const doc = drawing()
    const before = JSON.stringify(doc.nodes)
    expect(refused(doc, { op: 'updateShape', shape: 'Orders', mark: { color: null } })).toContain('"mark.color" is null: a mark always has a colour. To take the mark away, give null for "mark".')
    expect(JSON.stringify(doc.nodes)).toBe(before)
  })

  it('has its forms in the catalogue of lists a script asks for, beside the ends of a connector and the like', () => {
    expect(catalogue().values.markForms).toEqual(['dot', 'diamond', 'triangle'])
  })

  it('is said by the outline on the shape’s line, and by the difference when it comes, changes and goes', () => {
    const doc = drawing()
    const lines = describeDocument(doc).split('\n')
    expect(lines.find((line) => line.includes('"Orders"'))).toContain('marks what leaves it (#cc79a7, icon rocket, form diamond)')
    expect(lines.find((line) => line.includes('"Billing"'))).not.toContain('marks')
    const marked = applyOps(doc, [{ op: 'updateShape', shape: 'Billing', mark: { color: '#009e73' } }]).doc
    expect(describeChanges(doc, marked).join('\n')).toContain('now marks what leaves it (#009e73)')
    const changed = applyOps(marked, [{ op: 'updateShape', shape: 'Billing', mark: { form: 'triangle' } }]).doc
    expect(describeChanges(marked, changed).join('\n')).toContain('now marks what leaves it (#009e73, form triangle)')
    const gone = applyOps(changed, [{ op: 'updateShape', shape: 'Billing', mark: null }]).doc
    expect(describeChanges(changed, gone).join('\n')).toContain('no longer marks what leaves it')
    expect(describeChanges(doc, gone)).toEqual([])
  })
})
