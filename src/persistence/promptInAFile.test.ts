import { describe, expect, it } from 'vitest'
import { PROMPT_IS } from '../model/prompt'
import { PROMPTS_PARTLY_UNSEEN, PROMPTS_SEEN, PROMPTS_UNSEEN } from '../model/testing/promptsUnseen'
import { knownNodeStyle, parseDocument, serializeDocument } from '../model/validate'
import { expectSound, handwritten } from './testing/documents'
import type { Raw } from './testing/documents'

/** The prompt of a shape in a file: `prompt` on its style, one line of 1 to 12 characters that the monospace font draws. */

const WORD = 'prompt'
/** A character by its number: none that a person does not see is typed into this file. */
const mark = (code: number): string => String.fromCodePoint(code)

/** A sound drawing of a rounded box `a` and a can `b`, as a file holds it. */
function sound(): Raw {
  return JSON.parse(serializeDocument(parseDocument(handwritten()).doc)) as Raw
}

const shapeOf = (file: Raw, id = 'a'): Raw => (file.nodes as Record<string, Raw>)[id]
const styleOf = (file: Raw, id = 'a'): Raw => shapeOf(file, id).style as Raw

/** That drawing with these words on the style of its shape `a`, and with this label on it where one is given. */
function saying(style: Raw, label?: string): Raw {
  const file = sound()
  Object.assign(styleOf(file), style)
  if (label !== undefined) shapeOf(file).label = label
  return file
}

const saved = (file: unknown): string => serializeDocument(parseDocument(file).doc)

describe('a file keeps the prompt of a shape', () => {
  it.each(['$', '>', 'quay ~ $', mark(0x25b6)])('gives %j back byte for byte, with a word of a later build beside it', (prompt) => {
    const text = saved(saying({ [WORD]: prompt, fill: '#2c3e50', aWordOfLater: 4 }))
    expect(saved(text)).toBe(text)
    const style = styleOf(JSON.parse(text) as Raw)
    expect(style[WORD]).toBe(prompt)
    expect(style.aWordOfLater).toBe(4)
  })

  it('knows the word: a reading repairs nothing and notes no word as kept without being known', () => {
    const whole = expectSound(saying({ [WORD]: '$' }))
    expect(whole.warnings).toEqual([])
    expect(whole.repairs).toBe(0)
    expect(whole.kept).toEqual([])
  })

  it.each(['bakery status', '', 'A', '\n\nbakery status', '$ bakery status'])('lays no sign when a file opens: the label %j is read as a shape without a prompt reads it', (label) => {
    const plain = parseDocument(saying({}, label)).doc.nodes.a.label
    expect(parseDocument(saying({ [WORD]: '$' }, label)).doc.nodes.a.label).toBe(plain)
    expect(shapeOf(JSON.parse(saved(saying({ [WORD]: '$' }, label))) as Raw).label).toBe(shapeOf(JSON.parse(saved(saying({}, label))) as Raw).label)
  })

  it('writes no such word into a file that says none', () => {
    const text = saved(sound())
    expect(saved(text)).toBe(text)
    expect(text).not.toContain(`"${WORD}"`)
  })

  it.each<[string, unknown, string]>([
    ['no character', '', '""'],
    ['13 characters', 'x'.repeat(13), '"xxxxxxxxxxxxx"'],
    ['two lines', `$${mark(10)}>`, '"$ >"'],
    ['a letter that the font does not draw', mark(0x4e2d), `"${mark(0x4e2d)}"`],
    ['a number', 7, '7'],
    ['true', true, 'true'],
    ['a list', ['$'], 'a list'],
  ])('leaves out a value with %s and says so, and mends nothing', (_what, value, shown) => {
    const whole = parseDocument(saying({ [WORD]: value, fill: '#2c3e50' }, 'bakery status'))
    expect(Object.hasOwn(whole.doc.nodes.a.style, WORD)).toBe(false)
    expect(whole.doc.nodes.a.style.fill).toBe('#2c3e50')
    expect(whole.doc.nodes.a.label).toBe('bakery status')
    expect(whole.warnings).toEqual([`Shape "a": "style.${WORD}" was ${shown}, not a prompt of ${PROMPT_IS}, like "$"; ignored.`])
  })

  it.each<[string, string]>([
    ['a direction override', `${mark(0x202e)}$`],
    ['a right-to-left mark', `${mark(0x200f)}$`],
    ['an escape', `${mark(27)}[31m$`],
    ['a tab', `$${mark(9)}`],
    ['a space of no width', `$${mark(0x200b)}`],
    ['100,000 characters', 'x'.repeat(100_000)],
  ])('leaves out a value with %s, and its one sentence carries none of the marks and is short', (_what, value) => {
    const whole = parseDocument(saying({ [WORD]: value }))
    expect(Object.hasOwn(whole.doc.nodes.a.style, WORD)).toBe(false)
    expect(whole.warnings).toHaveLength(1)
    expect(whole.warnings[0].endsWith(`not a prompt of ${PROMPT_IS}, like "$"; ignored.`)).toBe(true)
    expect(whole.warnings[0].length).toBeLessThan(260)
    for (const code of [0x202e, 0x200f, 27, 9]) expect(whole.warnings[0]).not.toContain(mark(code))
  })

  it.each([...PROMPTS_UNSEEN, ...PROMPTS_PARTLY_UNSEEN])('leaves out a value that nobody sees whole, %s, with the one sentence, and the label stays as written', (_what, value) => {
    const whole = parseDocument(saying({ [WORD]: value, fill: '#2c3e50' }, 'bakery status'))
    expect(Object.hasOwn(whole.doc.nodes.a.style, WORD)).toBe(false)
    expect(whole.doc.nodes.a.style.fill).toBe('#2c3e50')
    expect(whole.doc.nodes.a.label).toBe('bakery status')
    expect(whole.warnings).toHaveLength(1)
    expect(whole.warnings[0].startsWith(`Shape "a": "style.${WORD}" was `)).toBe(true)
    expect(whole.warnings[0].endsWith(`not a prompt of ${PROMPT_IS}, like "$"; ignored.`)).toBe(true)
    expect(saved(saying({ [WORD]: value }, 'bakery status'))).toBe(saved(saying({}, 'bakery status')))
  })

  it.each([...PROMPTS_SEEN])('still keeps %j, and says nothing', (prompt) => {
    const whole = expectSound(saying({ [WORD]: prompt }))
    expect(whole.doc.nodes.a.style.prompt).toBe(prompt)
    expect(whole.warnings).toEqual([])
  })
})

describe('the prompt of a shape and the looks', () => {
  const shell = () => parseDocument(saying({ [WORD]: '$', fill: '#2c3e50' })).doc.nodes.a.style
  const plain = () => parseDocument(sound()).doc.nodes.b.style

  it('does not travel with a look that is copied, nor to a shape that is made like its source', () => {
    const look = knownNodeStyle(shell())
    expect(look.fill).toBe('#2c3e50')
    expect(Object.hasOwn(look, WORD)).toBe(false)
  })

  it('does not come with a look that is pasted onto a shape without one', () => {
    const taken = knownNodeStyle(shell(), plain())
    expect(taken.fill).toBe('#2c3e50')
    expect(Object.hasOwn(taken, WORD)).toBe(false)
  })

  it('stays on the shape that takes a look, whatever the look came from says', () => {
    const own = { ...plain(), prompt: '>' }
    expect(knownNodeStyle(shell(), own).prompt).toBe('>')
    expect(knownNodeStyle(plain(), own).prompt).toBe('>')
  })
})
