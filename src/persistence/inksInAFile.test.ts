import { describe, expect, it } from 'vitest'
import { INKS_DRAWN } from '../look/labelInks'
import { knownNodeStyle, parseDocument, serializeDocument } from '../model/validate'
import { expectSound, handwritten } from './testing/documents'
import type { Raw } from './testing/documents'

/** The inks of the label of a shape in a file: `inks` on its style, a short word, kept as written whether this build draws it or not. */

const WORD = 'inks'
/** A character by its number: none that a person does not see is typed into this file. */
const mark = (code: number): string => String.fromCodePoint(code)

/** A sound drawing of a rounded box `a` and a can `b`, as a file holds it. */
function sound(): Raw {
  return JSON.parse(serializeDocument(parseDocument(handwritten()).doc)) as Raw
}

const styleOf = (file: Raw, id = 'a'): Raw => (file.nodes as Record<string, Raw>)[id].style as Raw

/** That drawing with these words on the style of its shape `a`. */
function saying(style: Raw): Raw {
  const file = sound()
  Object.assign(styleOf(file), style)
  return file
}

const saved = (file: unknown): string => serializeDocument(parseDocument(file).doc)

describe('a file keeps the inks of the label of a shape', () => {
  it.each(['shell', 'rainbow', 'by-kind', 'Code2'])('gives the word %j back byte for byte, with a word of a later build beside it', (inks) => {
    const text = saved(saying({ [WORD]: inks, fill: '#2c3e50', aWordOfLater: 4 }))
    expect(saved(text)).toBe(text)
    const style = styleOf(JSON.parse(text) as Raw)
    expect(style[WORD]).toBe(inks)
    expect(style.aWordOfLater).toBe(4)
  })

  it('knows the word: a reading repairs nothing and notes no word as kept without being known', () => {
    const whole = expectSound(saying({ [WORD]: 'shell' }))
    expect(whole.warnings).toEqual([])
    expect(whole.repairs).toBe(0)
    expect(whole.kept).toEqual([])
  })

  it('writes no such word into a file that says none', () => {
    const text = saved(sound())
    expect(saved(text)).toBe(text)
    expect(text).not.toContain(`"${WORD}"`)
  })

  it.each(['none', 'null', 'undefined', 'None', 'NULL'])('reads the word %j as a file that says no inks: nothing is said, and the file is written back without the word', (word) => {
    const whole = parseDocument(saying({ [WORD]: word, fill: '#2c3e50' }))
    expect(Object.hasOwn(whole.doc.nodes.a.style, WORD)).toBe(false)
    expect(whole.warnings).toEqual([])
    expect(serializeDocument(whole.doc)).toBe(saved(saying({ fill: '#2c3e50' })))
  })

  it('is written right behind the prompt, after the two words of a zone and before every word that nobody knows, wherever the file had it', () => {
    const text = saved(saying({ aWordOfLater: 4, [WORD]: 'shell', prompt: '$', titleAs: 'tab', frame: 'brackets' }))
    expect(Object.keys(styleOf(JSON.parse(text) as Raw)).slice(-5)).toEqual(['frame', 'titleAs', 'prompt', WORD, 'aWordOfLater'])
  })

  it.each<[string, unknown]>([
    ['no character', ''],
    ['41 characters', 'x'.repeat(41)],
    ['two lines', `shell${mark(10)}shell`],
    ['a blank inside', 'two words'],
    ['a direction override', `${mark(0x202e)}shell`],
    ['an escape', `${mark(27)}[31mshell`],
    ['100,000 characters', 'x'.repeat(100_000)],
    ['a name that every object has', 'constructor'],
    ['the name of the parent of every object', '__proto__'],
    ['a number', 7],
    ['true', true],
    ['a list', ['shell']],
  ])('leaves out a value with %s and says so in one short sentence that carries no mark, and mends nothing', (_what, value) => {
    const whole = parseDocument(saying({ [WORD]: value, fill: '#2c3e50' }))
    expect(Object.hasOwn(whole.doc.nodes.a.style, WORD)).toBe(false)
    expect(whole.doc.nodes.a.style.fill).toBe('#2c3e50')
    expect(whole.warnings).toHaveLength(1)
    expect(whole.warnings[0].startsWith(`Shape "a": "style.${WORD}" was `)).toBe(true)
    expect(whole.warnings[0]).toContain('not a word for the inks of a label like ')
    for (const word of INKS_DRAWN) expect(whole.warnings[0]).toContain(`"${word}"`)
    expect(whole.warnings[0].endsWith('; ignored.')).toBe(true)
    expect(whole.warnings[0].length).toBeLessThan(260)
    for (const code of [0x202e, 27, 10]) expect(whole.warnings[0]).not.toContain(mark(code))
  })

  it('stays with its shape: a look that another shape takes brings no inks, and the shape that takes a look keeps its own', () => {
    const doc = parseDocument(saying({ [WORD]: 'shell' })).doc
    expect(knownNodeStyle(doc.nodes.a.style, doc.nodes.b.style).inks).toBeUndefined()
    expect(knownNodeStyle(doc.nodes.b.style, doc.nodes.a.style).inks).toBe('shell')
  })
})
