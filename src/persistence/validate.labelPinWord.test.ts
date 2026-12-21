import { describe, expect, it } from 'vitest'
import { keptOf, withKept } from '../look/kept'
import { applyLook } from '../look/palette'
import type { LookAsked } from '../look/palette'
import { DRAWING_LOOKS, LABEL_MODES } from '../model/choices'
import type { ArchDocument, LabelMode } from '../model/types'
import { knownNodeStyle, LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { readShape } from '../packs/shape'
import { expectSound, handwritten, nested, problems } from './testing/documents'
import type { Raw } from './testing/documents'

/** The word of a shape for its own name in a file: `labelMode` on its style, `flat` or `billboard`. */

const WORD = 'labelMode'
const OTHER: Record<LabelMode, LabelMode> = { flat: 'billboard', billboard: 'flat' }

/** A sound drawing of a rounded box `a` and a can `b`, as a file holds it; its names lie flat. */
function sound(more: Raw = {}): Raw {
  return JSON.parse(serializeDocument(parseDocument(handwritten(more)).doc)) as Raw
}

const shapeOf = (file: Raw, id: string): Raw => (file.nodes as Record<string, Raw>)[id]
const styleOf = (file: Raw, id: string): Raw => shapeOf(file, id).style as Raw

/** That drawing with these words on the style of one of its shapes. */
function saying(style: Raw, id = 'a'): Raw {
  const file = sound()
  Object.assign(styleOf(file, id), style)
  return file
}

/** That drawing as a drawing of this setting holds it. */
function inDrawingOf(mode: LabelMode, file: Raw): Raw {
  ;(file.settings as Raw).labelMode = mode
  return file
}

const read = (file: unknown, id = 'a'): unknown => (parseDocument(file).doc.nodes[id].style as unknown as Raw)[WORD]
const said = (file: unknown): string[] => parseDocument(file).warnings
const saved = (file: unknown): string => serializeDocument(parseDocument(file).doc)

describe('a file keeps the word of a shape for its own name', () => {
  it.each(LABEL_MODES)('gives "%s" back byte for byte, the last of the known words of the style', (mode) => {
    const file = saying({ [WORD]: mode, fill: '#2c3e50', fillFrom: '#1c2e40', fillTo: '#3c4e60', fillDirection: 'left', aWordOfLater: 4 })
    const text = saved(file)
    expect(saved(text)).toBe(text)
    const style = styleOf(JSON.parse(text) as Raw, 'a')
    expect(style[WORD]).toBe(mode)
    expect(Object.keys(style).slice(-3)).toEqual(['fillTo', WORD, 'aWordOfLater'])
  })

  it.each(LABEL_MODES)('knows "%s": a reading repairs nothing and notes no word as kept without being known', (mode) => {
    const whole = expectSound(saying({ [WORD]: mode }))
    expect(whole.warnings).toEqual([])
    expect(whole.repairs).toBe(0)
    expect(whole.kept).toEqual([])
  })

  it.each(LABEL_MODES)('keeps "%s" where the drawing says the same for all of its shapes, and where it says the other', (mode) => {
    for (const drawing of [mode, OTHER[mode]]) {
      const text = saved(inDrawingOf(drawing, saying({ [WORD]: mode })))
      expect(read(text)).toBe(mode)
      expect(read(text, 'b')).toBeUndefined()
      expect(parseDocument(text).doc.settings.labelMode).toBe(drawing)
    }
  })

  it('adds the word to no shape of a file that says none, whatever the drawing says', () => {
    for (const drawing of LABEL_MODES) {
      const text = saved(inDrawingOf(drawing, sound()))
      for (const id of ['a', 'b']) expect(Object.keys(styleOf(JSON.parse(text) as Raw, id))).not.toContain(WORD)
    }
  })

  it('keeps it on a style that is settled: an artwork shape drawn as its basic shape', () => {
    const file = saying({ [WORD]: 'billboard' })
    Object.assign(shapeOf(file, 'a'), { kind: 'art', art: 'no-such-theme/no-such-artwork', concept: 'service' })
    const whole = parseDocument(file)
    expect(whole.warnings).toHaveLength(1)
    expect(whole.warnings[0]).toContain('basic shape')
    expect(whole.doc.nodes.a.style.labelMode).toBe('billboard')
  })

  it.each(['zone', 'text', 'note', 'image'])('keeps it on a shape of the kind "%s"', (kind) => {
    const file = saying({ [WORD]: 'billboard' })
    shapeOf(file, 'a').kind = kind
    expect(read(file)).toBe('billboard')
    expect(problems(parseDocument(file).doc)).toEqual([])
  })

  it('keeps it on a shape of a diagram inside a shape', () => {
    const file = JSON.parse(serializeDocument(nested())) as Raw
    const [inner, diagram] = Object.entries(file.diagrams as Record<string, Raw>)[0]
    const [id, shape] = Object.entries(diagram.nodes as Record<string, Raw>)[0]
    ;(shape.style as Raw)[WORD] = 'flat'
    const whole = expectSound(file)
    expect(whole.warnings).toEqual([])
    expect(whole.doc.diagrams?.[inner].nodes[id].style.labelMode).toBe('flat')
  })

  it('reads it as a word that this build does not know on the style of a connector', () => {
    const file = sound({ edges: { e: { source: 'a', target: 'b' } } })
    ;((file.edges as Record<string, Raw>).e.style as Raw)[WORD] = 'billboard'
    const whole = parseDocument(file)
    expect(whole.kept).toEqual([WORD])
    expect(whole.warnings).toEqual([])
  })
})

describe('a word for the name of a shape that is neither of the two is left out and said', () => {
  const LINE_BREAK = String.fromCodePoint(10)
  const LONG = 'b'.repeat(100_000)
  const THIRD: [what: string, value: unknown][] = [
    ['no label at all', 'none'],
    ['as the drawing', 'document'],
    ['a word in capitals', 'FLAT'],
    ['a word with a capital', 'Billboard'],
    ['the name of what every object has', '__proto__'],
    ['the name of what makes an object', 'constructor'],
    ['a word with a line break behind it', `flat${LINE_BREAK}`],
    ['a word with a space before it', ' billboard'],
    ['a text of 100,000 letters', LONG],
    ['a number', 1],
    ['yes', true],
    ['a list', ['flat']],
    ['an object', { flat: true }],
  ]

  it.each(THIRD)('%s: the shape stays, without the word, and one short sentence names the place', (_what, value) => {
    const file = saying({ [WORD]: value })
    const whole = parseDocument(file)
    expect(Object.keys(whole.doc.nodes)).toEqual(['a', 'b'])
    expect(Object.hasOwn(whole.doc.nodes.a.style, WORD)).toBe(false)
    expect(whole.warnings).toHaveLength(1)
    expect(whole.warnings[0].startsWith(`Shape "a": "style.${WORD}" was `)).toBe(true)
    expect(whole.warnings[0].endsWith('which is not allowed; ignored.')).toBe(true)
    expect(whole.warnings[0].length).toBeLessThan(200)
    expect(whole.warnings[0]).not.toContain(LINE_BREAK)
    expect(Object.keys(styleOf(JSON.parse(serializeDocument(whole.doc)) as Raw, 'a'))).not.toContain(WORD)
    expect(problems(whole.doc)).toEqual([])
  })

  it('reads a word that is written as empty as a word that is not there', () => {
    const file = saying({ [WORD]: null })
    expect(said(file)).toEqual([])
    expect(Object.hasOwn(parseDocument(file).doc.nodes.a.style, WORD)).toBe(false)
    expect(Object.keys(styleOf(JSON.parse(saved(file)) as Raw, 'a'))).not.toContain(WORD)
  })

  it('says of 20,000 shapes with a third word no more sentences than a report holds, and keeps the word on none', () => {
    const file = sound()
    const first = shapeOf(file, 'a')
    file.nodes = Object.fromEntries(Array.from({ length: LIMITS.nodes }, (_, n) => [`s${n}`, { ...first, id: `s${n}`, style: { ...(first.style as Raw), [WORD]: 'none' } }]))
    const whole = parseDocument(file)
    expect(Object.keys(whole.doc.nodes)).toHaveLength(20_000)
    expect(whole.warnings.length).toBeLessThanOrEqual(LIMITS.warnings)
    expect(Object.values(whole.doc.nodes).filter((node) => Object.hasOwn(node.style, WORD))).toEqual([])
  })

  it('keeps on 20,000 shapes the word of each', () => {
    const file = sound()
    const first = shapeOf(file, 'a')
    file.nodes = Object.fromEntries(Array.from({ length: LIMITS.nodes }, (_, n) => [`s${n}`, { ...first, id: `s${n}`, style: { ...(first.style as Raw), [WORD]: LABEL_MODES[n % 2] } }]))
    const whole = parseDocument(file)
    expect(whole.repairs).toBe(0)
    expect(Object.values(whole.doc.nodes).filter((node, n) => node.style.labelMode === LABEL_MODES[n % 2])).toHaveLength(20_000)
  })
})

describe('the independent check of a document holds the two words', () => {
  it('names a shape whose style says a third word', () => {
    const doc = parseDocument(saying({ [WORD]: 'flat' })).doc
    expect(problems(doc)).toEqual([])
    ;(doc.nodes.a.style as unknown as Raw)[WORD] = 'none'
    expect(problems(doc).join(' ')).toContain('label mode')
  })
})

describe('the word for the name of a shape and the looks', () => {
  const pinned = () => parseDocument(saying({ [WORD]: 'billboard', fill: '#2c3e50' })).doc.nodes.a.style
  const plain = () => parseDocument(sound()).doc.nodes.b.style

  it('does not travel with a look that is copied, nor to a shape that is made like its source', () => {
    const look = knownNodeStyle(pinned())
    expect(look.fill).toBe('#2c3e50')
    expect(Object.hasOwn(look, WORD)).toBe(false)
  })

  it('does not come with a look that is pasted onto a shape without the word', () => {
    const taken = knownNodeStyle(pinned(), plain())
    expect(taken.fill).toBe('#2c3e50')
    expect(Object.hasOwn(taken, WORD)).toBe(false)
  })

  it('stays on the shape that takes a look, whatever the look came from says', () => {
    const own = { ...plain(), labelMode: 'flat' as const }
    expect(knownNodeStyle(pinned(), own).labelMode).toBe('flat')
    expect(knownNodeStyle(plain(), own).labelMode).toBe('flat')
  })
})

describe('the word for the name of a shape and the look of a drawing', () => {
  /** The drawing turned to a look, or back to as drawn, as everything that turns it lays it. */
  function turned(doc: ArchDocument, look: LookAsked): ArchDocument {
    const turn = applyLook(doc, look, keptOf(doc.settings))
    return { ...turn.doc, settings: withKept(turn.doc.settings, turn.kept) }
  }

  it.each(DRAWING_LOOKS)('stays on its shape under the look %s, through a save under it, and as drawn again; no other shape gains one', (look) => {
    const drawn = parseDocument(saying({ [WORD]: 'billboard', fill: '#dfe5ee' })).doc
    const under = turned(drawn, look)
    expect(under.nodes.a.style.fill).not.toBe('#dfe5ee')
    for (const doc of [under, parseDocument(serializeDocument(under)).doc, turned(under, 'none')]) {
      expect(doc.nodes.a.style.labelMode).toBe('billboard')
      expect(Object.hasOwn(doc.nodes.b.style, WORD)).toBe(false)
    }
  })
})

describe('the word for the name of a shape and the shapes of a pack', () => {
  it('is no word of the file of a shape of a pack: the file is read, the word is said and left out', () => {
    const file = { name: 'Sorter', hint: 'Sends each parcel to its gate', group: 'Gates', kind: 'box', style: { fill: '#8e47ff', [WORD]: 'billboard' } }
    const taken = readShape('sorter', JSON.stringify(file), { kinds: ['box'], groups: ['Gates'], hasGlyph: () => false })
    if (!taken.ok) throw new Error(`The file was refused: ${taken.faults.join(' ')}`)
    expect(taken.shape.style).toEqual({ fill: '#8e47ff' })
    expect(taken.left).toHaveLength(1)
    expect(taken.left[0]).toContain(`style.${WORD}`)
  })
})
