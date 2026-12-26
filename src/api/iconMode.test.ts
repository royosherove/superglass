import { describe, expect, it } from 'vitest'
import { ICON_MODES } from '../model/choices'
import { createDocument } from '../model/defaults'
import { subDiagramsOf } from '../model/diagrams'
import type { ArchDocument, IconMode, NodeItem } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { describeChanges } from './diff'
import { OpError } from './fields'
import { applyOps } from './ops'
import type { Op } from './ops'
import { describeDocument } from './outline'

/**
 * `"style": { "iconMode": … }` of an operation: an agent draws icons in one colour by the field that a person's
 * "Icons in one colour" writes (`style.iconMode`): "mono" for one colour, "none" for the icon as it was made, and
 * "outline" as "Icons as outlines" writes it (src/api/iconOutlineByOperation.test.ts): no other word.
 */

const MONO = { iconMode: 'mono' } as const
const AS_MADE = { iconMode: 'none' } as const
const INSIDE = 'g1'
const NOT_AN_ICON = '"iconMode" is for a shape that is drawn as an icon (a tile of the shape theme, a maker\'s picture, a picture of its own): it was not set on'

/** Two icon tiles, one of them a maker's picture, a box and a text; and one more tile in the diagram inside the box. */
const DRAWN: Op[] = [
  { op: 'setSettings', shapeTheme: 'tiles' },
  { op: 'addShape', id: 'tile', concept: 'database' },
  { op: 'addShape', id: 'lambda', concept: 'aws-lambda' },
  { op: 'addShape', id: 'box', kind: 'roundedBox', label: 'Box' },
  { op: 'addShape', id: 'title', kind: 'text', label: 'Title' },
  { op: 'createSubDiagram', shape: 'box', name: 'Inside' },
  { op: 'addShape', id: 'deep', concept: 'service', diagram: INSIDE },
]
const drawn = (): ArchDocument => applyOps(createDocument('Drawing'), DRAWN).doc

function after(...ops: Op[]): { doc: ArchDocument; warnings: string[] } {
  return applyOps(drawn(), ops)
}
const shape = (doc: ArchDocument, id: string): NodeItem => doc.nodes[id] ?? subDiagramsOf(doc)[INSIDE].nodes[id]
const modes = (doc: ArchDocument, ...ids: string[]): Array<IconMode | undefined> => ids.map((id) => shape(doc, id).style.iconMode)
const keyed = (doc: ArchDocument, ...ids: string[]): boolean[] => ids.map((id) => 'iconMode' in shape(doc, id).style)
/** The rule for every shape of every diagram of the drawing. */
const everywhere = (style: Record<string, unknown>): Op => ({ op: 'updateWhere', shapes: {}, everywhere: true, set: { style } }) as Op

function refusal(doc: ArchDocument, ops: Op[]): string {
  try {
    applyOps(doc, ops)
  } catch (error) {
    expect(error).toBeInstanceOf(OpError)
    return (error as OpError).message
  }
  return ''
}

describe('"style": { "iconMode": … }: an icon in one colour, by an operation', () => {
  it('the drawing it is tried on has three shapes that are drawn as an icon and two that are not', () => {
    const doc = drawn()
    expect(['tile', 'lambda', 'deep', 'box', 'title'].map((id) => shape(doc, id).kind)).toEqual(['art', 'art', 'art', 'roundedBox', 'text'])
  })

  it('is set on an icon tile and on a maker\'s picture that stand, and on a new one', () => {
    const { doc, warnings } = after(
      { op: 'updateShape', shape: 'tile', style: MONO },
      { op: 'updateShape', shape: 'lambda', style: MONO },
      { op: 'addShape', id: 'queue', concept: 'queue', style: MONO },
    )
    expect(modes(doc, 'tile', 'lambda', 'queue')).toEqual(['mono', 'mono', 'mono'])
    expect(warnings).toEqual([])
  })

  it('"mono" is kept as the file\'s reader keeps it: the file reads back with nothing said', () => {
    const read = parseDocument(JSON.parse(serializeDocument(after({ op: 'updateShape', shape: 'tile', style: MONO }).doc)))
    expect(read.warnings).toEqual([])
    expect(read.doc.nodes.tile.style.iconMode).toBe('mono')
  })

  it('"outline", which a file may hold and "Icons as outlines" offers a person, is taken as "mono" is; a file\'s own stays', () => {
    expect(ICON_MODES).toContain('outline')
    const held = drawn()
    held.nodes.tile.style.iconMode = 'outline'
    const { doc, warnings } = applyOps(held, [{ op: 'updateShape', shape: 'lambda', style: { iconMode: 'outline' } }, { op: 'updateShape', shape: 'tile', style: { bold: true } }])
    expect(modes(doc, 'tile', 'lambda')).toEqual(['outline', 'outline'])
    expect(warnings).toEqual([])
  })

  it('"none" draws the icon as it was made and leaves no key, on a shape that stands and on a new one', () => {
    const { doc } = after({ op: 'updateShape', shape: 'tile', style: MONO }, { op: 'updateShape', shape: 'tile', style: AS_MADE }, { op: 'addShape', id: 'queue', concept: 'queue', style: AS_MADE })
    expect(keyed(doc, 'tile', 'queue')).toEqual([false, false])
  })

  it('one rule sets every icon of every diagram of the drawing, and one takes it back', () => {
    const set = after(everywhere(MONO))
    expect(modes(set.doc, 'tile', 'lambda', 'deep')).toEqual(['mono', 'mono', 'mono'])
    expect(keyed(set.doc, 'box', 'title')).toEqual([false, false])
    const back = applyOps(set.doc, [everywhere(AS_MADE)])
    expect(keyed(back.doc, 'tile', 'lambda', 'deep', 'box', 'title')).toEqual([false, false, false, false, false])
    expect(back.warnings).toEqual([])
  })

  it('a rule for the shapes that are artwork names no other shape, and says nothing', () => {
    const { doc, warnings } = after({ op: 'updateWhere', shapes: { kind: 'art' }, everywhere: true, set: { style: MONO } })
    expect(modes(doc, 'tile', 'lambda', 'deep')).toEqual(['mono', 'mono', 'mono'])
    expect(warnings).toEqual([])
  })

  it('writes the file that a person\'s "Icons in one colour, whole drawing" writes', () => {
    const before = drawn()
    const byHand = structuredClone(before)
    for (const node of [byHand.nodes.tile, byHand.nodes.lambda, subDiagramsOf(byHand)[INSIDE].nodes.deep]) node.style.iconMode = 'mono'
    expect(serializeDocument(applyOps(before, [everywhere(MONO)]).doc)).toBe(serializeDocument(byHand))
  })

  it.each(['white', 'Mono', 'outlined', '', 7, true])('%j is no way to draw an icon: refused in words that name the three, and nothing changes', (wrong) => {
    const before = drawn()
    const kept = serializeDocument(before)
    const hint = wrong === 'Mono' ? ' Did you mean "mono" or "none"?' : wrong === 'outlined' ? ' Did you mean "outline"?' : ''
    const said = refusal(before, [{ op: 'updateShape', shape: 'tile', style: MONO }, everywhere({ iconMode: wrong })])
    expect(said).toBe(`ops[1] (updateWhere): "set.style.iconMode" must be one of "mono", "outline", "none", not ${JSON.stringify(wrong)}.${hint}`)
    expect(serializeDocument(before)).toBe(kept)
  })

  it('null leaves the icon as it is drawn, as it does in every field that an agent\'s tools send for what they do not change', () => {
    const { doc, warnings } = after({ op: 'updateShape', shape: 'tile', style: MONO }, { op: 'updateShape', shape: 'tile', style: { iconMode: null, bold: true } as never })
    expect(modes(doc, 'tile')).toEqual(['mono'])
    expect(warnings).toEqual([])
  })
})

describe('an icon mode given to a shape that is not drawn as an icon', () => {
  it('is not set, and the batch says so in one line that counts the shapes', () => {
    const { doc, warnings } = after({ op: 'updateShape', shape: 'box', style: MONO }, { op: 'addShape', id: 'box2', label: 'Second box', style: { ...MONO, bold: true } }, everywhere(MONO))
    expect(keyed(doc, 'box', 'box2', 'title')).toEqual([false, false, false])
    expect(shape(doc, 'box2').style.bold).toBe(true)
    expect(modes(doc, 'tile', 'lambda', 'deep')).toEqual(['mono', 'mono', 'mono'])
    expect(warnings).toEqual([`ops[0] (updateShape): ${NOT_AN_ICON} 3 other shapes.`])
  })

  it('one such shape is said as one', () => {
    expect(after({ op: 'updateShape', shape: 'title', style: MONO }).warnings).toEqual([`ops[0] (updateShape): ${NOT_AN_ICON} 1 other shape.`])
  })

  it('is not set on a new shape either: a box that is added with it, alone in its batch, keeps no key and is counted', () => {
    const { doc, warnings } = after({ op: 'addShape', id: 'box2', label: 'Second box', style: MONO })
    expect(keyed(doc, 'box2')).toEqual([false])
    expect(warnings).toEqual([`ops[0] (addShape): ${NOT_AN_ICON} 1 other shape.`])
  })

  it('a shape that becomes an icon in the same operation takes it', () => {
    const { doc, warnings } = after({ op: 'updateShape', shape: 'box', concept: 'queue', style: MONO })
    expect(shape(doc, 'box').kind).toBe('art')
    expect(modes(doc, 'box')).toEqual(['mono'])
    expect(warnings).toEqual([])
  })

  it('a way that a file gave such a shape stays when an operation writes something else of it', () => {
    const read = drawn()
    read.nodes.box.style.iconMode = 'mono'
    const { doc, warnings } = applyOps(read, [{ op: 'updateShape', shape: 'box', style: { bold: true } }])
    expect(modes(doc, 'box')).toEqual(['mono'])
    expect(warnings).toEqual([])
  })

  it('a way that a file gave such a shape is taken off when an operation names one for it, and the answer says taken off', () => {
    const read = drawn()
    read.nodes.box.style.iconMode = 'outline'
    const { doc, warnings } = applyOps(read, [{ op: 'updateShape', shape: 'box', style: MONO }])
    expect(keyed(doc, 'box')).toEqual([false])
    expect(warnings).toEqual([`ops[0] (updateShape): ${NOT_AN_ICON} 1 other shape, and the icon mode that shape had was taken off.`])
  })

  it('the shapes that had one are counted in a line of their own, beside the line of those that had none', () => {
    const read = drawn()
    read.nodes.box.style.iconMode = 'outline'
    const one = applyOps(read, [everywhere(MONO)])
    expect(keyed(one.doc, 'box', 'title')).toEqual([false, false])
    expect(one.warnings).toEqual([
      `ops[0] (updateWhere): ${NOT_AN_ICON} 1 other shape, and the icon mode that shape had was taken off.`,
      `ops[0] (updateWhere): ${NOT_AN_ICON} 1 other shape.`,
    ])
    read.nodes.title.style.iconMode = 'mono'
    expect(applyOps(read, [everywhere(MONO)]).warnings).toEqual([`ops[0] (updateWhere): ${NOT_AN_ICON} 2 other shapes, and the icon mode those shapes had was taken off.`])
  })

  it('counts a shape once that had a way and is named twice in one batch: in the line that says taken off, and not again in the other', () => {
    const read = drawn()
    read.nodes.box.style.iconMode = 'outline'
    const twice = applyOps(read, [{ op: 'updateShape', shape: 'box', style: MONO }, { op: 'updateShape', shape: 'box', style: MONO }])
    expect(keyed(twice.doc, 'box')).toEqual([false])
    expect(twice.warnings).toEqual([`ops[0] (updateShape): ${NOT_AN_ICON} 1 other shape, and the icon mode that shape had was taken off.`])
    // A shape that had none and is named after it is still counted in the other line.
    const both = applyOps(read, [{ op: 'updateShape', shape: 'box', style: MONO }, everywhere(MONO)])
    expect(both.warnings).toEqual([
      `ops[0] (updateShape): ${NOT_AN_ICON} 1 other shape, and the icon mode that shape had was taken off.`,
      `ops[1] (updateWhere): ${NOT_AN_ICON} 1 other shape.`,
    ])
  })
})

describe('one of AWS\'s icons in one colour is painted in its fill', () => {
  const KEEPS_AWS_COLOURS = '"AWS Lambda" (lambda) is drawn with AWS\'s own icon, which keeps AWS\'s colours: the fill is kept and paints nothing (it shows in the shape theme "classic").'
  const INK = { fill: 'ink' } as const

  it('as it was made, a fill that an operation gives it paints nothing, and the answer says so', () => {
    expect(after({ op: 'updateShape', shape: 'lambda', style: INK }).warnings).toEqual([`ops[0] (updateShape): ${KEEPS_AWS_COLOURS}`])
  })

  it('in one colour, the fill it is given paints, in the same operation or a later one: nothing is said of AWS\'s colours', () => {
    expect(after({ op: 'updateShape', shape: 'lambda', style: { ...INK, ...MONO } }).warnings).toEqual([])
    expect(after({ op: 'updateShape', shape: 'lambda', style: MONO }, { op: 'updateShape', shape: 'lambda', style: INK }).warnings).toEqual([])
    expect(after({ op: 'addShape', id: 'second', concept: 'aws-lambda', label: 'Second', style: { ...INK, ...MONO } }).warnings).toEqual([])
  })

  it('given back as it was made with a fill in the same operation, the fill paints nothing again, and the answer says so', () => {
    const { warnings } = after({ op: 'updateShape', shape: 'lambda', style: MONO }, { op: 'updateShape', shape: 'lambda', style: { ...INK, ...AS_MADE } })
    expect(warnings).toEqual([`ops[1] (updateShape): ${KEEPS_AWS_COLOURS}`])
  })
})

describe('what is said of the way a shape\'s icon is drawn', () => {
  it('the outline names it where a shape has one, a file\'s "outline" too', () => {
    const doc = after({ op: 'updateShape', shape: 'tile', style: MONO }).doc
    subDiagramsOf(doc)[INSIDE].nodes.deep.style.iconMode = 'outline'
    const line = (id: string): string => describeDocument(doc).split('\n').find((one) => one.trimStart().startsWith(`${id} "`)) ?? ''
    expect(line('tile')).toContain(', icon mono')
    expect(line('deep')).toContain(', icon outline')
    expect(line('lambda')).not.toContain('icon ')
  })

  it('the list of changes names it, set and taken back', () => {
    const plain = drawn()
    const mono = applyOps(plain, [{ op: 'updateShape', shape: 'tile', style: MONO }]).doc
    expect(describeChanges(plain, mono)).toContain('changed the icon mode of tile "Database" to mono')
    expect(describeChanges(mono, plain)).toContain('changed the icon mode of tile "Database" to none')
  })
})
